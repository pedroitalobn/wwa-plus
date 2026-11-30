"""Guarda de saída: proxy HTTP local por onde passa TODO pedido do Chromium
(navegação, redirecionamentos, sub-recursos).

Resolve o DNS, recusa destinos internos e conecta no IP já conferido (sem DNS rebinding). Quando o perfil
tem proxy do cliente, encadeia para ele (HTTP/HTTPS com usuário e senha, ou SOCKS5 sem senha) depois de
conferir que o próprio proxy não aponta para dentro.
"""

from __future__ import annotations

import asyncio
import base64
import contextlib
import ipaddress
import socket
import ssl
from collections.abc import Callable
from dataclasses import dataclass
from urllib.parse import urlsplit

from .ssrf import is_internal

MAX_HEADER = 64 * 1024


@dataclass(frozen=True)
class Upstream:
    """Proxy do cliente para onde a guarda encadeia."""

    scheme: str  # http | https | socks5
    host: str
    port: int
    username: str | None = None
    password: str | None = None


class Refused(Exception):
    pass


async def _resolve_allowed(host: str, port: int, blocked: Callable[[str], bool]) -> str:
    """Primeiro IP permitido do host; recusa se QUALQUER endereço for bloqueado
    (um host não pode misturar público e interno)."""
    try:
        ipaddress.ip_address(host)
        addresses = [host]
    except ValueError:
        try:
            infos = await asyncio.get_running_loop().getaddrinfo(host, port, type=socket.SOCK_STREAM)
        except socket.gaierror as error:
            raise Refused("host não resolvido") from error
        addresses = list(dict.fromkeys(info[4][0] for info in infos))
    if not addresses or any(blocked(a) for a in addresses):
        raise Refused("destino interno")
    return addresses[0]


async def _read_head(reader: asyncio.StreamReader) -> bytes:
    head = await reader.readuntil(b"\r\n\r\n")
    if len(head) > MAX_HEADER:
        raise Refused("cabeçalho grande demais")
    return head


async def _socks5_connect(reader: asyncio.StreamReader, writer: asyncio.StreamWriter, host: str, port: int) -> None:
    writer.write(b"\x05\x01\x00")
    await writer.drain()
    if await reader.readexactly(2) != b"\x05\x00":
        raise Refused("socks5 recusou")
    name = host.encode("idna")
    writer.write(b"\x05\x01\x00\x03" + bytes([len(name)]) + name + port.to_bytes(2, "big"))
    await writer.drain()
    reply = await reader.readexactly(4)
    if reply[1] != 0:
        raise Refused("socks5 falhou")
    skip = {1: 4, 4: 16}.get(reply[3])
    if skip is None:
        skip = (await reader.readexactly(1))[0]
    await reader.readexactly(skip + 2)


class EgressGuard:
    """Proxy local da guarda. Um por crawler (cada um com o seu proxy do cliente, ou nenhum)."""

    def __init__(self, *, upstream: Upstream | None, blocked: Callable[[str], bool]) -> None:
        self.upstream = upstream
        self.blocked = blocked
        self._server: asyncio.Server | None = None
        self.refused: list[str] = []

    @property
    def url(self) -> str:
        assert self._server is not None
        port = self._server.sockets[0].getsockname()[1]
        return f"http://127.0.0.1:{port}"

    async def start(self) -> None:
        self._server = await asyncio.start_server(self._handle, "127.0.0.1", 0)

    async def close(self) -> None:
        if self._server is not None:
            self._server.close()
            with contextlib.suppress(Exception):
                await self._server.wait_closed()

    def _proxy_auth(self) -> bytes:
        up = self.upstream
        if up is None or not up.username:
            return b""
        token = base64.b64encode(f"{up.username}:{up.password or ''}".encode()).decode()
        return f"Proxy-Authorization: Basic {token}\r\n".encode()

    async def _open(self, host: str, port: int) -> tuple[asyncio.StreamReader, asyncio.StreamWriter, bool]:
        """Conexão até o destino: direta no IP conferido, ou pelo proxy do cliente. Devolve se é por proxy HTTP."""
        if self.upstream is None:
            ip = await _resolve_allowed(host, port, self.blocked)
            reader, writer = await asyncio.open_connection(ip, port)
            return reader, writer, False
        await _resolve_allowed(host, port, self.blocked)  # o destino também não pode ser interno
        up = self.upstream
        up_ip = await _resolve_allowed(up.host, up.port, self.blocked)  # nem o proxy do cliente
        if up.scheme == "https":
            reader, writer = await asyncio.open_connection(
                up_ip, up.port, ssl=ssl.create_default_context(), server_hostname=up.host
            )
        else:
            reader, writer = await asyncio.open_connection(up_ip, up.port)
        if up.scheme == "socks5":
            await _socks5_connect(reader, writer, host, port)
            return reader, writer, False
        return reader, writer, True

    async def _handle(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        target = ""
        try:
            head = await _read_head(reader)
            request_line, _, rest = head.partition(b"\r\n")
            method, uri, version = request_line.decode("latin-1").split(" ", 2)
            if method == "CONNECT":
                host, _, port_text = uri.rpartition(":")
                host = host.strip("[]")
                target = host
                up_reader, up_writer, via_http = await self._open(host, int(port_text))
                if via_http:
                    up_writer.write(
                        f"CONNECT {uri} HTTP/1.1\r\nHost: {uri}\r\n".encode() + self._proxy_auth() + b"\r\n"
                    )
                    await up_writer.drain()
                    reply = await _read_head(up_reader)
                    if not reply.split(b" ", 2)[1].startswith(b"2"):
                        raise Refused("proxy do cliente recusou o túnel")
                writer.write(b"HTTP/1.1 200 Connection Established\r\n\r\n")
                await writer.drain()
                await self._pipe(reader, writer, up_reader, up_writer)
                return
            parts = urlsplit(uri)
            if parts.scheme != "http" or not parts.hostname:
                raise Refused("pedido inválido")
            target = parts.hostname
            port = parts.port or 80
            up_reader, up_writer, via_http = await self._open(parts.hostname, port)
            headers = [
                line
                for line in rest.split(b"\r\n")
                if line and not line.lower().startswith((b"proxy-", b"connection:", b"keep-alive:"))
            ]
            path = uri if via_http else (parts.path or "/") + (f"?{parts.query}" if parts.query else "")
            out = f"{method} {path} {version}\r\n".encode() + b"\r\n".join(headers) + b"\r\nConnection: close\r\n"
            up_writer.write(out + (self._proxy_auth() if via_http else b"") + b"\r\n")
            await up_writer.drain()
            await self._pipe(reader, writer, up_reader, up_writer)
        except (Refused, asyncio.IncompleteReadError, ValueError, OSError) as error:
            if isinstance(error, Refused):
                self.refused.append(target)
            with contextlib.suppress(Exception):
                writer.write(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                await writer.drain()
        finally:
            with contextlib.suppress(Exception):
                writer.close()

    @staticmethod
    async def _pipe(
        reader: asyncio.StreamReader,
        writer: asyncio.StreamWriter,
        up_reader: asyncio.StreamReader,
        up_writer: asyncio.StreamWriter,
    ) -> None:
        async def copy(src: asyncio.StreamReader, dst: asyncio.StreamWriter) -> None:
            try:
                while chunk := await src.read(65536):
                    dst.write(chunk)
                    await dst.drain()
            except (OSError, asyncio.IncompleteReadError):
                pass
            finally:
                with contextlib.suppress(Exception):
                    dst.close()

        await asyncio.gather(copy(reader, up_writer), copy(up_reader, writer))


def production_blocked(address: str) -> bool:
    return is_internal(address)


def nothing_blocked(_: str) -> bool:
    return False
