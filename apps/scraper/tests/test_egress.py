"""SSRF pela rede (achado P1 da revisão): redirecionamentos e sub-recursos para destino interno
nunca saem do navegador."""

from __future__ import annotations

import http.server
import ipaddress
import socketserver
import threading
from collections.abc import Iterator

import pytest
from conftest import outbound_ip

from wwa_scraper.crawl import CrawlerPool, ScrapeFailed, scrape


def loopback_only(address: str) -> bool:
    """Bloqueia só loopback: a página "pública" do teste roda no IP da máquina, o serviço "interno" em 127.0.0.1."""
    return ipaddress.ip_address(address).is_loopback


class InternalLog:
    def __init__(self) -> None:
        self.hits: list[str] = []


@pytest.fixture(scope="module")
def internal() -> Iterator[tuple[int, InternalLog]]:
    log = InternalLog()

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802
            log.hits.append(self.path)
            body = b"<title>segredo interno</title>metadados"
            self.send_response(200)
            self.send_header("content-length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args: object) -> None:
            pass

    socketserver.ThreadingTCPServer.allow_reuse_address = True
    server = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield server.server_address[1], log
    server.shutdown()


@pytest.fixture(scope="module")
def public(internal: tuple[int, InternalLog]) -> Iterator[str]:
    port, _ = internal
    inner = f"http://127.0.0.1:{port}"

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802
            if self.path.startswith("/redir"):
                self.send_response(302)
                self.send_header("location", f"{inner}/via-redirect")
                self.send_header("content-length", "0")
                self.end_headers()
                return
            body = (
                '<html><head><meta charset="utf-8"><title>Página pública</title></head><body><main>'
                "<h1>Conteúdo público</h1><p>Texto suficiente para a página contar como conteúdo de verdade.</p>"
                f'<img src="{inner}/via-img"><script src="{inner}/via-script"></script>'
                f'<iframe src="/redir-iframe"></iframe></main></body></html>'
            ).encode()
            self.send_response(200)
            self.send_header("content-type", "text/html; charset=utf-8")
            self.send_header("content-length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args: object) -> None:
            pass

    socketserver.ThreadingTCPServer.allow_reuse_address = True
    server = socketserver.ThreadingTCPServer(("0.0.0.0", 0), Handler)  # noqa: S104 (teste local)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://{outbound_ip()}:{server.server_address[1]}"
    server.shutdown()


async def test_subresources_and_iframe_redirect_never_reach_internal(
    public: str, internal: tuple[int, InternalLog]
) -> None:
    _, log = internal
    pool = CrawlerPool(blocked=loopback_only)
    try:
        result = await scrape(pool, f"{public}/", None, 15_000)
        assert result["title"] == "Página pública"
        assert "Conteúdo público" in result["markdown"]
    finally:
        await pool.close()
    assert log.hits == []


async def test_redirect_to_internal_is_refused_on_the_network(public: str, internal: tuple[int, InternalLog]) -> None:
    _, log = internal
    pool = CrawlerPool(blocked=loopback_only)
    try:
        try:
            result = await scrape(pool, f"{public}/redir", None, 15_000)
        except ScrapeFailed:
            result = None
        assert result is None or "segredo" not in result["markdown"]
    finally:
        await pool.close()
    assert log.hits == []


async def test_direct_loopback_is_refused_even_if_url_check_was_skipped(internal: tuple[int, InternalLog]) -> None:
    port, log = internal
    pool = CrawlerPool(blocked=loopback_only)
    try:
        try:
            result = await scrape(pool, f"http://127.0.0.1:{port}/direto", None, 15_000)
        except ScrapeFailed:
            result = None
        assert result is None or "segredo" not in result["markdown"]
    finally:
        await pool.close()
    assert log.hits == []


class FakeCrawler:
    def __init__(self) -> None:
        self.closed = False

    async def close(self) -> None:
        self.closed = True


async def test_pool_never_closes_a_crawler_in_use() -> None:
    from wwa_scraper.crawl import Proxy

    made: list[FakeCrawler] = []

    async def factory(_: str) -> FakeCrawler:
        made.append(FakeCrawler())
        return made[-1]

    pool = CrawlerPool(size=1, factory=factory)
    a, b = Proxy("http://198.51.100.1:3128"), Proxy("http://198.51.100.2:3128")
    async with pool.lease(a) as first:
        async with pool.lease(b) as second:
            assert pool.open_count == 2  # acima do limite, mas os dois estão em uso
            assert not first.closed and not second.closed
        assert not first.closed  # o B devolvido pode fechar; o A segue em uso
    assert pool.open_count == 1
    assert sum(c.closed for c in made) == 1
    await pool.close()
