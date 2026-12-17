"""URL validation and SSRF protection utilities."""

import ipaddress
import socket
from urllib.parse import urlparse


class UnsafeUrlError(ValueError):
    """Raised when a URL fails validation or targets a private/internal network."""


BLOCKED_HOSTNAMES = {
    "localhost",
    "localhost.localdomain",
    "ip6-localhost",
    "ip6-loopback",
    "metadata.google.internal",
    "metadata",
}

BLOCKED_SUFFIXES = (".local", ".internal", ".localhost", ".arpa")


NAT64_PREFIX = ipaddress.IPv6Network("64:ff9b::/96")


def _is_disallowed_ip(ip_str: str) -> bool:
    try:
        ip_obj = ipaddress.ip_address(ip_str)
    except ValueError:
        return True

    # Handle the well-known NAT64 IPv6 translation prefix.
    if isinstance(ip_obj, ipaddress.IPv6Address) and ip_obj in NAT64_PREFIX:
        embedded_ipv4 = ipaddress.IPv4Address(int(ip_obj) & 0xFFFFFFFF)
        return not embedded_ipv4.is_global

    return (
        not ip_obj.is_global
        or ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    )


def resolve_and_validate_ips(hostname: str, port: int | None = None) -> list[str]:
    """
    Resolve a hostname via DNS and verify every returned IP is public/global.
    Returns the deduplicated list of validated IP strings.
    """
    clean_host = hostname.lower().rstrip(".")
    if clean_host in BLOCKED_HOSTNAMES or clean_host.endswith(BLOCKED_SUFFIXES):
        raise UnsafeUrlError("Access to local or internal hostnames is blocked.")

    try:
        addr_info = socket.getaddrinfo(clean_host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise ValueError(f"Could not resolve hostname '{clean_host}'.") from exc

    if not addr_info:
        raise ValueError(f"No DNS records found for '{clean_host}'.")

    validated_ips: list[str] = []
    seen: set[str] = set()
    for entry in addr_info:
        ip_str = entry[4][0].split("%")[0]
        if _is_disallowed_ip(ip_str):
            raise UnsafeUrlError("Access to private or reserved network addresses is blocked.")
        if ip_str not in seen:
            seen.add(ip_str)
            validated_ips.append(ip_str)

    return validated_ips


def validate_public_url(url: str) -> str:
    """Validate HTTP(S) URL syntax and block private/internal SSRF targets."""
    parsed = urlparse(url.strip())

    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise UnsafeUrlError("Please provide a valid HTTP or HTTPS URL.")

    if parsed.username or parsed.password:
        raise UnsafeUrlError("URLs with embedded credentials are not allowed.")

    resolve_and_validate_ips(parsed.hostname, parsed.port)
    return parsed.geturl()
