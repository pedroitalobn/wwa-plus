"""API do worker: token, validação, SSRF e raspagens reais com o Chromium (direto e por proxy com autenticação)."""

from aiohttp import ClientSession
from conftest import AUTH, ProxyLog


async def test_health_without_token(client: ClientSession) -> None:
    response = await client.get("/health")
    assert response.status == 200
    assert await response.json() == {"ok": True}


async def test_requires_token(client: ClientSession, site: str) -> None:
    for headers in ({}, {"authorization": "Bearer errado"}):
        response = await client.post("/scrape", json={"url": site}, headers=headers)
        assert response.status == 401


async def test_rejects_bad_bodies(client: ClientSession) -> None:
    for body in (
        {},
        {"url": ""},
        {"url": "http://x", "timeoutMs": 999_999},
        {"url": "http://x", "proxy": {"server": "x"}},
    ):
        response = await client.post("/scrape", json=body, headers=AUTH)
        assert response.status == 400, body
        assert await response.json() == {"code": "BAD_REQUEST"}


async def test_socks5_with_auth_is_refused_clearly(client: ClientSession, site: str) -> None:
    proxy = {"server": "socks5://1.2.3.4:1080", "username": "u", "password": "p"}
    response = await client.post("/scrape", json={"url": site, "proxy": proxy}, headers=AUTH)
    assert response.status == 400
    assert await response.json() == {"code": "SOCKS5_AUTH_UNSUPPORTED"}


async def test_blocks_internal_destinations_in_production_mode(strict_client: ClientSession, site: str) -> None:
    for url in (site, "http://169.254.169.254/latest/meta-data/", "http://localhost:4310/health"):
        response = await strict_client.post("/scrape", json={"url": url}, headers=AUTH)
        assert response.status == 422, url
        assert await response.json() == {"code": "BLOCKED_URL"}


async def test_scrapes_page_as_markdown(client: ClientSession, site: str) -> None:
    response = await client.post("/scrape", json={"url": f"{site}/"}, headers=AUTH)
    assert response.status == 200
    data = await response.json()
    assert data["status"] == 200
    assert data["title"] == "Loja Teste"
    assert "# Catálogo" in data["markdown"]
    assert "**R$ 10**" in data["markdown"]
    assert "Menu Início" not in data["markdown"]
    assert "Rodapé" not in data["markdown"]
    assert f"{site}/b.html" in data["links"]["internal"]
    assert "https://exemplo.org/x" in data["links"]["external"]
    assert data["truncated"] is False


async def test_scrapes_through_authenticated_proxy(
    client: ClientSession, site: str, proxy: tuple[str, ProxyLog]
) -> None:
    server, log = proxy
    before = len(log.requests)
    body = {
        "url": f"{site}/?via=proxy",
        "proxy": {"server": server, "username": "cliente", "password": "segredo-do-proxy"},
    }
    response = await client.post("/scrape", json=body, headers=AUTH)
    assert response.status == 200, await response.text()
    assert (await response.json())["title"] == "Loja Teste"
    assert f"{site}/?via=proxy" in log.requests[before:]


async def test_wrong_proxy_password_fails_as_proxy_error(
    client: ClientSession, site: str, proxy: tuple[str, ProxyLog]
) -> None:
    server, log = proxy
    body = {"url": f"{site}/?via=errado", "proxy": {"server": server, "username": "cliente", "password": "errada"}}
    response = await client.post("/scrape", json=body, headers=AUTH)
    assert f"{site}/?via=errado" not in log.requests
    assert response.status in (200, 502)
    if response.status == 502:
        assert (await response.json())["code"] in ("PROXY_FAILED", "FETCH_FAILED")
    else:  # o Chromium pode devolver a própria página 407 como conteúdo
        assert (await response.json())["status"] == 407


async def test_proxy_test_reports_sample(client: ClientSession, proxy: tuple[str, ProxyLog]) -> None:
    server, _ = proxy
    body = {"proxy": {"server": server, "username": "cliente", "password": "segredo-do-proxy"}}
    response = await client.post("/proxy-test", json=body, headers=AUTH)
    assert response.status == 200
    data = await response.json()
    assert data["ok"] is True
    assert "Catálogo" in data["sample"]


async def test_unreachable_proxy_fails(client: ClientSession, site: str) -> None:
    body = {"url": f"{site}/?via=morto", "proxy": {"server": "http://127.0.0.1:9"}, "timeoutMs": 5000}
    response = await client.post("/scrape", json=body, headers=AUTH)
    assert response.status == 502
    assert (await response.json())["code"] in ("PROXY_FAILED", "FETCH_FAILED")
