"""API interna do worker: GET /health, POST /scrape, POST /proxy-test (token obrigatório, exceto /health)."""

from __future__ import annotations

import hmac
import json
import logging
import os
import re
from urllib.parse import urlsplit

from aiohttp import web
from pydantic import BaseModel, Field, ValidationError, field_validator

from .crawl import CrawlerPool, Proxy, ScrapeFailed, scrape
from .egress import nothing_blocked, production_blocked
from .ssrf import BlockedUrl, check_url

log = logging.getLogger("wwa_scraper")
PROXY_SERVER = re.compile(r"^(http|https|socks5)://[A-Za-z0-9.\-\[\]:]+:\d{1,5}$")


class ProxyIn(BaseModel):
    server: str = Field(max_length=300)
    username: str | None = Field(default=None, max_length=300)
    password: str | None = Field(default=None, max_length=300)

    @field_validator("server")
    @classmethod
    def server_format(cls, value: str) -> str:
        if not PROXY_SERVER.match(value):
            raise ValueError("servidor de proxy inválido")
        return value

    def to_proxy(self) -> Proxy:
        if self.server.startswith("socks5://") and self.username:
            # O Chromium não autentica em SOCKS5: falhar cedo e claro.
            raise ValueError("SOCKS5_AUTH_UNSUPPORTED")
        return Proxy(self.server, self.username, self.password)


class ScrapeIn(BaseModel):
    url: str = Field(min_length=1, max_length=2048)
    proxy: ProxyIn | None = None
    timeoutMs: int = Field(default=30_000, ge=1_000, le=60_000)  # noqa: N815 (nome do contrato)


class ProxyTestIn(BaseModel):
    proxy: ProxyIn
    url: str | None = Field(default=None, max_length=2048)


def problem(status: int, code: str) -> web.Response:
    return web.json_response({"code": code}, status=status)


def create_app(*, token: str, allow_internal: bool, test_url: str, pool: CrawlerPool | None = None) -> web.Application:
    owns_pool = pool is None
    crawlers = pool or CrawlerPool(blocked=nothing_blocked if allow_internal else production_blocked)

    @web.middleware
    async def auth(request: web.Request, handler):  # type: ignore[no-untyped-def]
        if request.path == "/health":
            return await handler(request)
        given = request.headers.get("authorization", "")
        if not hmac.compare_digest(given.encode(), f"Bearer {token}".encode()):
            return problem(401, "UNAUTHORIZED")
        return await handler(request)

    async def body_of(request: web.Request, model: type[BaseModel]) -> BaseModel:
        try:
            return model.model_validate(await request.json())
        except (ValidationError, json.JSONDecodeError, ValueError) as error:
            raise web.HTTPBadRequest(
                text=json.dumps({"code": "BAD_REQUEST"}), content_type="application/json"
            ) from error

    async def run(url: str, proxy_in: ProxyIn | None, timeout_ms: int) -> web.Response:
        try:
            await check_url(url, allow_internal=allow_internal)
            proxy = proxy_in.to_proxy() if proxy_in else None
        except BlockedUrl as error:
            log.info("url recusada host=%s motivo=%s", urlsplit(url).hostname, error.reason)
            return problem(422, "BLOCKED_URL")
        except ValueError as error:
            return problem(400, str(error) if str(error) == "SOCKS5_AUTH_UNSUPPORTED" else "BAD_REQUEST")
        try:
            result = await scrape(crawlers, url, proxy, timeout_ms)
        except ScrapeFailed as error:
            log.info(
                "falha host=%s proxy=%s codigo=%s detalhe=%s",
                urlsplit(url).hostname,
                proxy.server if proxy else "-",
                error.code,
                error.detail,
            )
            return problem(504 if error.code == "TIMEOUT" else 502, error.code)
        # Redirecionamento para destino interno: descarta o conteúdo.
        if result["finalUrl"] != url:
            try:
                await check_url(result["finalUrl"], allow_internal=allow_internal)
            except BlockedUrl:
                return problem(422, "BLOCKED_URL")
        log.info(
            "raspado host=%s proxy=%s ms=%s",
            urlsplit(url).hostname,
            proxy.server if proxy else "-",
            result["durationMs"],
        )
        return web.json_response(result)

    async def health(_: web.Request) -> web.Response:
        return web.json_response({"ok": True})

    async def scrape_route(request: web.Request) -> web.Response:
        body = await body_of(request, ScrapeIn)
        assert isinstance(body, ScrapeIn)
        return await run(body.url, body.proxy, body.timeoutMs)

    async def proxy_test(request: web.Request) -> web.Response:
        body = await body_of(request, ProxyTestIn)
        assert isinstance(body, ProxyTestIn)
        response = await run(body.url or test_url, body.proxy, 20_000)
        if response.status != 200:
            return response
        data = json.loads(response.text or "{}")
        sample = " ".join(data.get("markdown", "").split())[:200]
        return web.json_response(
            {"ok": True, "status": data["status"], "durationMs": data["durationMs"], "sample": sample}
        )

    async def on_cleanup(_: web.Application) -> None:
        await crawlers.close()

    app = web.Application(middlewares=[auth], client_max_size=64 * 1024)
    app.router.add_get("/health", health)
    app.router.add_post("/scrape", scrape_route)
    app.router.add_post("/proxy-test", proxy_test)
    if owns_pool:
        app.on_cleanup.append(on_cleanup)
    return app


def main() -> None:
    logging.basicConfig(level=logging.INFO, format='{"level":"%(levelname)s","msg":"%(message)s"}')
    token = os.environ.get("WWA_SCRAPER_TOKEN", "")
    if len(token) < 16:
        raise SystemExit("WWA_SCRAPER_TOKEN ausente ou curto demais (mínimo 16 caracteres)")
    production = os.environ.get("WWA_ENV") == "production"
    allow_internal = os.environ.get("WWA_SCRAPER_ALLOW_INTERNAL") == "true" and not production
    test_url = os.environ.get("WWA_PROXY_TEST_URL", "https://api.ipify.org/?format=json")
    app = create_app(token=token, allow_internal=allow_internal, test_url=test_url)
    web.run_app(
        app,
        host=os.environ.get("WWA_SCRAPER_HOST", "127.0.0.1"),
        port=int(os.environ.get("WWA_SCRAPER_PORT", "4320")),
        print=None,
    )


if __name__ == "__main__":
    main()
