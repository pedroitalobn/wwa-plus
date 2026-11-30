"""Guarda contra SSRF: só destinos públicos, conferidos depois de resolver o DNS."""

from __future__ import annotations

import asyncio
import ipaddress
import socket
from urllib.parse import urlsplit

MAX_URL_LENGTH = 2048


class BlockedUrl(Exception):
    """URL recusada (motivo em `reason`, nunca mostrado cru para a pessoa)."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


def is_internal(address: str) -> bool:
    """Loopback, rede privada, link-local (metadados de nuvem), multicast, reservado ou não especificado."""
    ip = ipaddress.ip_address(address)
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
        or not ip.is_global
    )


def parse(url: str) -> tuple[str, int]:
    """Valida a forma da URL e devolve (host, porta)."""
    if len(url) > MAX_URL_LENGTH:
        raise BlockedUrl("url longa demais")
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https"):
        raise BlockedUrl("esquema não permitido")
    if parts.username is not None or parts.password is not None:
        raise BlockedUrl("credenciais embutidas na url")
    host = parts.hostname
    if not host:
        raise BlockedUrl("url sem host")
    try:
        port = parts.port or (443 if parts.scheme == "https" else 80)
    except ValueError as error:
        raise BlockedUrl("porta inválida") from error
    return host, port


async def check_url(url: str, *, allow_internal: bool = False) -> None:
    """Recusa a URL se a forma for inválida ou se algum endereço do host for interno."""
    host, port = parse(url)
    if allow_internal:
        return
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as error:
        raise BlockedUrl("host não resolvido") from error
    addresses = {info[4][0] for info in infos}
    if not addresses or any(is_internal(address) for address in addresses):
        raise BlockedUrl("destino interno")
