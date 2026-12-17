import ipaddress
import socket
from unittest.mock import patch

import pytest

from app.utils.security import (
    UnsafeUrlError,
    _is_disallowed_ip,
    resolve_and_validate_ips,
    validate_public_url,
)


def make_dns_entry(ip: str, port: int = 80):
    """Create a mocked socket.getaddrinfo result."""
    ip_obj = ipaddress.ip_address(ip)
    if isinstance(ip_obj, ipaddress.IPv4Address):
        return (
            socket.AF_INET,
            socket.SOCK_STREAM,
            6,
            "",
            (ip, port),
        )
    return (
        socket.AF_INET6,
        socket.SOCK_STREAM,
        6,
        "",
        (ip, port, 0, 0),
    )


@pytest.mark.parametrize(
    "ip",
    [
        "127.0.0.1",
        "10.0.0.1",
        "172.16.0.1",
        "192.168.1.1",
        "169.254.169.254",
        "192.0.2.1",
        "198.18.0.1",
        "::1",
        "fc00::1",
        "fe80::1",
        "::ffff:127.0.0.1",
        "64:ff9b::7f00:1",
        "64:ff9b::a9fe:a9fe",
        "not-an-ip",
    ],
)
def test_disallowed_ips_are_blocked(ip: str):
    assert _is_disallowed_ip(ip) is True


@pytest.mark.parametrize("ip", ["35.211.122.109", "93.184.216.34", "64:ff9b::23d3:7a6d"])
def test_public_and_global_nat64_ips_are_allowed(ip: str):
    assert _is_disallowed_ip(ip) is False


def test_resolve_and_validate_ips_deduplicates_public_ips():
    mocked = [
        make_dns_entry("35.211.122.109"),
        make_dns_entry("64:ff9b::23d3:7a6d"),
        make_dns_entry("35.211.122.109"),
    ]
    with patch("app.utils.security.socket.getaddrinfo", return_value=mocked):
        ips = resolve_and_validate_ips("books.toscrape.com", 443)
    assert ips == ["35.211.122.109", "64:ff9b::23d3:7a6d"]


def test_resolve_and_validate_ips_blocks_mixed_private_record():
    mocked = [make_dns_entry("35.211.122.109"), make_dns_entry("127.0.0.1")]
    with patch("app.utils.security.socket.getaddrinfo", return_value=mocked):
        with pytest.raises(UnsafeUrlError):
            resolve_and_validate_ips("dual.example.com", 80)


def test_resolve_and_validate_ips_handles_dns_errors_and_empty_records():
    with patch("app.utils.security.socket.getaddrinfo", side_effect=socket.gaierror("NXDOMAIN")):
        with pytest.raises(ValueError, match="Could not resolve hostname"):
            resolve_and_validate_ips("missing.example.com")

    with patch("app.utils.security.socket.getaddrinfo", return_value=[]):
        with pytest.raises(ValueError, match="No DNS records found"):
            resolve_and_validate_ips("empty.example.com")


@pytest.mark.parametrize(
    "bad_url",
    [
        "ftp://example.com/",
        "http://user:password@example.com/",
        "http://localhost/",
        "http://service.internal/",
        "http://printer.local/",
    ],
)
def test_validate_public_url_rejects_unsafe_urls(bad_url: str):
    with pytest.raises(UnsafeUrlError):
        validate_public_url(bad_url)


def test_validate_public_url_accepts_public_https_url():
    mocked = [make_dns_entry("35.211.122.109", 443)]
    with patch("app.utils.security.socket.getaddrinfo", return_value=mocked):
        assert validate_public_url("https://books.toscrape.com/") == "https://books.toscrape.com/"
