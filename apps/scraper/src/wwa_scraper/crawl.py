"""Raspagem com o Crawl4AI: um crawler por proxy, reaproveitado entre pedidos."""

from __future__ import annotations

import asyncio
import contextlib
import time
from collections import OrderedDict
from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlsplit

from crawl4ai import AsyncWebCrawler, BrowserConfig, CacheMode, CrawlerRunConfig

from .egress import EgressGuard, Upstream, production_blocked

MAX_MARKDOWN = 200_000
MAX_LINKS = 500
# Partes da página que não são conteúdo (menu, rodapé, barras laterais). `header` fica: muitos sites
# põem o título do artigo dentro dele; o menu do topo sai por estar num `nav`.
BOILERPLATE_TAGS = ["nav", "footer", "aside", "script", "style", "noscript"]


@dataclass(frozen=True)
class Proxy:
    server: str
    username: str | None = None
    password: str | None = None

    def key(self) -> tuple[str, str | None]:
        # A senha não entra na chave do cache nem em logs; trocar a senha cria um crawler novo pelo usuário + servidor.
        return (self.server, self.username)

    def config(self) -> dict[str, str]:
        result = {"server": self.server}
        if self.username:
            result["username"] = self.username
        if self.password:
            result["password"] = self.password
        return result


class ScrapeFailed(Exception):
    def __init__(self, code: str, detail: str = "") -> None:
        super().__init__(code)
        self.code = code
        # Só para o log do worker (primeira linha, sem URL de proxy); nunca vai na resposta.
        self.detail = detail.strip().splitlines()[0][:200] if detail.strip() else ""


class CrawlerPool:
    """Navegadores abertos por proxy, cada um atrás da sua guarda de saída (egress.py).

    `lease()` empresta um navegador; o pool só fecha navegadores ociosos, então uma raspagem em andamento
    nunca perde o navegador por
    causa de outra (acima de `size`, o excedente fecha quando devolvido).
    """

    def __init__(
        self,
        size: int = 4,
        blocked: Callable[[str], bool] = production_blocked,
        factory: Callable[[str], Awaitable[Any]] | None = None,
    ) -> None:
        self._size = size
        self._blocked = blocked
        self._factory = factory or _launch_browser
        self._entries: OrderedDict[tuple[str | None, str | None, str | None], _Entry] = OrderedDict()
        self._lock = asyncio.Lock()

    @contextlib.asynccontextmanager
    async def lease(self, proxy: Proxy | None) -> AsyncIterator[Any]:
        # a senha entra na chave só em memória (nunca em log): trocar a senha abre um navegador novo
        key = (proxy.server, proxy.username, proxy.password) if proxy else (None, None, None)
        async with self._lock:
            entry = self._entries.get(key)
            if entry is None:
                guard = EgressGuard(upstream=_upstream(proxy), blocked=self._blocked)
                await guard.start()
                entry = _Entry(crawler=await self._factory(guard.url), guard=guard)
                self._entries[key] = entry
            self._entries.move_to_end(key)
            entry.active += 1
        try:
            yield entry.crawler
        finally:
            async with self._lock:
                entry.active -= 1
                await self._evict_idle()

    async def _evict_idle(self) -> None:
        for key in list(self._entries):
            if len(self._entries) <= self._size:
                return
            entry = self._entries[key]
            if entry.active == 0:
                del self._entries[key]
                await entry.close()

    @property
    def open_count(self) -> int:
        return len(self._entries)

    async def close(self) -> None:
        async with self._lock:
            for entry in self._entries.values():
                await entry.close()
            self._entries.clear()


@dataclass
class _Entry:
    crawler: Any
    guard: EgressGuard
    active: int = 0

    async def close(self) -> None:
        with contextlib.suppress(Exception):
            await self.crawler.close()
        await self.guard.close()


# Todo pedido do Chromium passa pela guarda: inclusive loopback (por padrão o Chromium não usa proxy
# para ele) e WebRTC (UDP).
BROWSER_ARGS = [
    "--proxy-bypass-list=<-loopback>",
    "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    "--dns-prefetch-disable",
]


async def _launch_browser(guard_url: str) -> AsyncWebCrawler:
    config = BrowserConfig(headless=True, verbose=False, proxy_config={"server": guard_url}, extra_args=BROWSER_ARGS)
    crawler = AsyncWebCrawler(config=config)
    await crawler.start()
    return crawler


def _upstream(proxy: Proxy | None) -> Upstream | None:
    if proxy is None:
        return None
    parts = urlsplit(proxy.server)
    if parts.hostname is None or parts.port is None:
        raise ValueError("servidor de proxy inválido")
    return Upstream(parts.scheme, parts.hostname, parts.port, proxy.username, proxy.password)


def _error_code(message: str) -> str:
    text = message.upper()
    if "ERR_PROXY" in text or "ERR_TUNNEL" in text or "PROXY" in text and "AUTH" in text:
        return "PROXY_FAILED"
    if "TIMEOUT" in text:
        return "TIMEOUT"
    return "FETCH_FAILED"


def _hrefs(links: list[dict], limit: int) -> list[str]:
    seen: list[str] = []
    for link in links:
        href = link.get("href")
        if href and href not in seen:
            seen.append(href)
        if len(seen) >= limit:
            break
    return seen


async def scrape(pool: CrawlerPool, url: str, proxy: Proxy | None, timeout_ms: int) -> dict:
    """Abre a URL e devolve título, Markdown sem menu nem rodapé, links e a URL final."""
    started = time.monotonic()
    config = CrawlerRunConfig(
        cache_mode=CacheMode.BYPASS,
        page_timeout=timeout_ms,
        excluded_tags=BOILERPLATE_TAGS,
        verbose=False,
    )
    try:
        async with pool.lease(proxy) as crawler:
            result = await asyncio.wait_for(crawler.arun(url, config=config), timeout=timeout_ms / 1000 + 5)
    except TimeoutError as error:
        raise ScrapeFailed("TIMEOUT") from error
    if not result.success:
        raise ScrapeFailed(_error_code(result.error_message or ""), result.error_message or "")
    markdown = result.markdown.raw_markdown if result.markdown else ""
    links = result.links or {}
    return {
        "url": url,
        "finalUrl": result.redirected_url or url,
        "status": result.status_code,
        "title": (result.metadata or {}).get("title") or "",
        "markdown": markdown[:MAX_MARKDOWN],
        "truncated": len(markdown) > MAX_MARKDOWN,
        "links": {
            "internal": _hrefs(links.get("internal", []), MAX_LINKS),
            "external": _hrefs(links.get("external", []), MAX_LINKS),
        },
        "durationMs": int((time.monotonic() - started) * 1000),
    }
