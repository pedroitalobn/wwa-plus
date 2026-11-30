"""Fixtures: página local, proxy de teste com autenticação que registra os pedidos, e o app do worker."""

from __future__ import annotations

import base64
import http.server
import socket
import socketserver
import threading
import urllib.parse
import urllib.request
from collections.abc import AsyncIterator, Iterator

import pytest
from aiohttp import ClientSession
from aiohttp.test_utils import TestServer

from wwa_scraper.crawl import CrawlerPool
from wwa_scraper.egress import nothing_blocked
from wwa_scraper.server import create_app

TOKEN = "token-de-teste-1234567890"  # noqa: S105 (token falso de teste)
PAGE = (
    '<html><head><meta charset="utf-8"><title>Loja Teste</title></head><body>'
    "<header><nav>Menu Início Contato</nav></header><main><header><h1>Catálogo</h1></header>"
    "<p>Produto A custa <b>R$ 10</b>.</p>"
    '<a href="/b.html">Produto B</a> <a href="https://exemplo.org/x">Fora</a></main>'
    "<footer>Rodapé da loja</footer></body></html>"
)


def outbound_ip() -> str:
    """IP da máquina (não loopback): o Chromium não usa proxy para localhost."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.connect(("192.0.2.123", 9))  # não envia nada; só escolhe a interface de saída
        return s.getsockname()[0]


class _Site(http.server.BaseHTTPRequestHandler):
    def do_GET(self) -> None:  # noqa: N802
        path = urllib.parse.urlsplit(self.path).path
        body = PAGE.encode() if path in ("/", "/index.html") else b"<html><title>B</title>ok</html>"
        self.send_response(200)
        self.send_header("content-type", "text/html; charset=utf-8")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args: object) -> None:
        pass


class ProxyLog:
    def __init__(self) -> None:
        self.requests: list[str] = []
        self.denied = 0


def _proxy_handler(log: ProxyLog, user: str, password: str) -> type[http.server.BaseHTTPRequestHandler]:
    expected = "Basic " + base64.b64encode(f"{user}:{password}".encode()).decode()

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self) -> None:  # noqa: N802
            if self.headers.get("proxy-authorization") != expected:
                log.denied += 1
                self.send_response(407)
                self.send_header("proxy-authenticate", 'Basic realm="teste"')
                self.send_header("content-length", "0")
                self.end_headers()
                return
            log.requests.append(self.path)
            try:
                with urllib.request.urlopen(self.path, timeout=10) as upstream:  # noqa: S310 (proxy de teste)
                    body = upstream.read()
                    status = upstream.status
                    ctype = upstream.headers.get("content-type", "text/html")
            except urllib.error.HTTPError as error:
                body, status, ctype = b"", error.code, "text/plain"
            self.send_response(status)
            self.send_header("content-type", ctype)
            self.send_header("content-length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args: object) -> None:
            pass

    return Handler


def _serve(handler: type[http.server.BaseHTTPRequestHandler]) -> tuple[socketserver.ThreadingTCPServer, int]:
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    server = socketserver.ThreadingTCPServer(("0.0.0.0", 0), handler)  # noqa: S104 (teste local)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, server.server_address[1]


@pytest.fixture(scope="session")
def site() -> Iterator[str]:
    server, port = _serve(_Site)
    yield f"http://{outbound_ip()}:{port}"
    server.shutdown()


@pytest.fixture(scope="session")
def proxy() -> Iterator[tuple[str, ProxyLog]]:
    log = ProxyLog()
    server, port = _serve(_proxy_handler(log, "cliente", "segredo-do-proxy"))
    yield f"http://127.0.0.1:{port}", log
    server.shutdown()


@pytest.fixture(scope="session")
async def pool() -> AsyncIterator[CrawlerPool]:
    # o servidor de teste roda nesta máquina: a guarda deixa passar endereços internos
    # (os testes de SSRF usam outro pool)
    crawlers = CrawlerPool(blocked=nothing_blocked)
    yield crawlers
    await crawlers.close()


async def _client(allow_internal: bool, pool: CrawlerPool, test_url: str) -> AsyncIterator[ClientSession]:
    server = TestServer(create_app(token=TOKEN, allow_internal=allow_internal, test_url=test_url, pool=pool))
    await server.start_server()
    async with ClientSession(base_url=str(server.make_url(""))) as session:
        yield session
    await server.close()


@pytest.fixture
async def client(pool: CrawlerPool, site: str) -> AsyncIterator[ClientSession]:
    """Worker que aceita destinos internos (a página de teste roda nesta máquina)."""
    async for session in _client(True, pool, f"{site}/"):
        yield session


@pytest.fixture
async def strict_client(pool: CrawlerPool, site: str) -> AsyncIterator[ClientSession]:
    """Worker como em produção: recusa destinos internos."""
    async for session in _client(False, pool, f"{site}/"):
        yield session


AUTH = {"authorization": f"Bearer {TOKEN}"}
