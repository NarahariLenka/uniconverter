"""Server-side request forgery protection for user-supplied URLs.

Every URL (and every redirect hop) must:
  * use http or https on the default port,
  * carry no credentials,
  * resolve only to public, globally routable IP addresses.
"""
from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlsplit, urlunsplit

import httpx

MAX_URL_LENGTH = 2048
MAX_REDIRECTS = 5


class UnsafeURLError(ValueError):
    pass


def _ip_is_public(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return not (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
        or not ip.is_global
    )


def normalize_url(raw: str) -> str:
    raw = (raw or "").strip()
    if not raw or len(raw) > MAX_URL_LENGTH:
        raise UnsafeURLError("Enter a valid link (up to 2048 characters).")
    if "://" not in raw:
        raw = "https://" + raw
    try:
        parts = urlsplit(raw)
    except ValueError as exc:
        raise UnsafeURLError("Enter a valid web link.") from exc
    if parts.scheme not in ("http", "https"):
        raise UnsafeURLError("Only http and https links are supported.")
    if parts.username is not None or parts.password is not None:
        raise UnsafeURLError("Links containing credentials are not allowed.")
    host = (parts.hostname or "").rstrip(".").lower()
    if not host or "." not in host:
        raise UnsafeURLError("This link has no valid host name.")
    try:
        port = parts.port
    except ValueError as exc:
        raise UnsafeURLError("This link has an invalid port.") from exc
    if port not in (None, 443 if parts.scheme == "https" else 80):
        raise UnsafeURLError("Links to non-standard ports are not allowed.")
    try:
        host.encode("idna")
    except UnicodeError as exc:
        raise UnsafeURLError("This link has an invalid host name.") from exc
    netloc = host if port is None else f"{host}:{port}"
    return urlunsplit((parts.scheme, netloc, parts.path or "/", parts.query, ""))


def resolve_public(host: str) -> list[str]:
    """Resolves a host and ensures *every* address is public."""
    try:
        literal = ipaddress.ip_address(host.strip("[]"))
    except ValueError:
        literal = None
    if literal is not None:
        if not _ip_is_public(literal):
            raise UnsafeURLError("Links to private or local network addresses are not allowed.")
        return [str(literal)]
    try:
        infos = socket.getaddrinfo(host, None, proto=socket.IPPROTO_TCP)
    except socket.gaierror as exc:
        raise UnsafeURLError("This website could not be found.") from exc
    addrs = sorted({info[4][0] for info in infos})
    if not addrs:
        raise UnsafeURLError("This website could not be found.")
    for a in addrs:
        if not _ip_is_public(ipaddress.ip_address(a.split("%")[0])):
            raise UnsafeURLError("Links to private or local network addresses are not allowed.")
    return addrs


def validate_url(raw: str) -> str:
    url = normalize_url(raw)
    resolve_public(urlsplit(url).hostname or "")
    return url


def open_stream(client: httpx.Client, url: str, method: str = "GET", *, probe_range: bool = False) -> httpx.Response:
    """Follows redirects manually, validating each hop. Caller must close the response."""
    current = normalize_url(url)
    for _ in range(MAX_REDIRECTS + 1):
        origin = httpx.URL(current)
        addresses = resolve_public(origin.host)
        headers = {"Host": origin.netloc.decode("ascii"), "Connection": "close"}
        if probe_range:
            headers.update({"Range": "bytes=0-0", "Accept-Encoding": "identity"})
        for index, address in enumerate(addresses):
            req = client.build_request(
                method,
                origin.copy_with(host=address),
                headers=headers,
                extensions={"sni_hostname": origin.host},
            )
            try:
                resp = client.send(req, stream=True, follow_redirects=False)
                break
            except (httpx.ConnectError, httpx.ConnectTimeout):
                if index == len(addresses) - 1:
                    raise
        resp.request.url = origin
        if resp.is_redirect:
            location = resp.headers.get("location")
            resp.close()
            if not location:
                raise UnsafeURLError("The link redirected without a destination.")
            current = normalize_url(str(origin.join(location)))
            continue
        return resp
    raise UnsafeURLError("The link redirected too many times.")
