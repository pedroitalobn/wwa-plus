import pytest

from wwa_scraper.ssrf import BlockedUrl, check_url, is_internal, parse


@pytest.mark.parametrize(
    "address",
    [
        "127.0.0.1",
        "10.0.0.5",
        "172.16.0.1",
        "192.168.1.10",
        "169.254.169.254",
        "0.0.0.0",  # noqa: S104 (endereço testado, não um bind)
        "::1",
        "fd00::1",
        "::ffff:10.0.0.1",
    ],
)
def test_internal_addresses(address: str) -> None:
    assert is_internal(address)


@pytest.mark.parametrize("address", ["93.184.216.34", "8.8.8.8", "2606:4700:4700::1111"])
def test_public_addresses(address: str) -> None:
    assert not is_internal(address)


@pytest.mark.parametrize(
    "url",
    [
        "ftp://exemplo.com/a",
        "http://user:senha@exemplo.com/",
        "http:///sem-host",
        "javascript:alert(1)",
        "http://x/" + "a" * 2100,
    ],
)
def test_bad_shapes(url: str) -> None:
    with pytest.raises(BlockedUrl):
        parse(url)


@pytest.mark.parametrize(
    "url", ["http://127.0.0.1/", "http://localhost:8080/", "http://169.254.169.254/latest/meta-data/", "http://[::1]/"]
)
async def test_blocks_internal_after_resolving(url: str) -> None:
    with pytest.raises(BlockedUrl):
        await check_url(url)


async def test_allow_internal_only_skips_the_address_check() -> None:
    await check_url("http://127.0.0.1/", allow_internal=True)
    with pytest.raises(BlockedUrl):
        await check_url("ftp://127.0.0.1/", allow_internal=True)


async def test_public_literal_passes() -> None:
    await check_url("http://93.184.216.34/")
