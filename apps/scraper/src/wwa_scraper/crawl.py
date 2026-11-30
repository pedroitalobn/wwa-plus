"""Raspagem com o Crawl4AI: um crawler por proxy, reaproveitado entre pedidos."""

from __future__ import annotations

import asyncio
import time
from collections import OrderedDict
from dataclasses import dataclass

from crawl4ai import AsyncWebCrawler, BrowserConfig, CacheMode, CrawlerRunConfig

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
    """Crawlers abertos por proxy (no máximo `size`); o menos usado fecha quando o limite estoura."""

    def __init__(self, size: int = 4) -> None:
        self._size = size
        self._crawlers: OrderedDict[tuple[str | None, str | None], tuple[AsyncWebCrawler, str | None]] = OrderedDict()
        self._lock = asyncio.Lock()

    async def get(self, proxy: Proxy | None) -> AsyncWebCrawler:
        key = proxy.key() if proxy else (None, None)
        async with self._lock:
            cached = self._crawlers.get(key)
            if cached is not None and (proxy is None or cached[1] == proxy.password):
                self._crawlers.move_to_end(key)
                return cached[0]
            if cached is not None:
                await cached[0].close()
                del self._crawlers[key]
            config = BrowserConfig(headless=True, verbose=False, proxy_config=proxy.config() if proxy else None)
            crawler = AsyncWebCrawler(config=config)
            await crawler.start()
            self._crawlers[key] = (crawler, proxy.password if proxy else None)
            while len(self._crawlers) > self._size:
                _, (old, _) = self._crawlers.popitem(last=False)
                await old.close()
            return crawler

    async def close(self) -> None:
        async with self._lock:
            for crawler, _ in self._crawlers.values():
                await crawler.close()
            self._crawlers.clear()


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
    crawler = await pool.get(proxy)
    started = time.monotonic()
    config = CrawlerRunConfig(
        cache_mode=CacheMode.BYPASS,
        page_timeout=timeout_ms,
        excluded_tags=BOILERPLATE_TAGS,
        verbose=False,
    )
    try:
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
