import socket
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app
from app.utils.security import _is_disallowed_ip, validate_public_url


def test_blocks_private_and_reserved_ips():
    for ip in (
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
    ):
        assert _is_disallowed_ip(ip) is True, f"Expected {ip} to be blocked"


def test_allows_public_and_nat64_global_ips():
    assert _is_disallowed_ip("35.211.122.109") is False
    assert _is_disallowed_ip("64:ff9b::23d3:7a6d") is False


def test_validate_public_url_rejects_local_and_credential_urls():
    for bad_url in (
        "http://localhost/",
        "http://service.internal/",
        "http://printer.local/",
        "http://user:password@example.com/",
    ):
        try:
            validate_public_url(bad_url)
            raise AssertionError(f"Expected UnsafeUrlError for {bad_url}")
        except ValueError:
            pass


def test_dns_rebinding_blocked_at_tcp_connect():
    calls = 0

    def rebinding_getaddrinfo(host, port, *args, **kwargs):
        nonlocal calls
        calls += 1
        if calls <= 2:
            return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", port or 0))]
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", port or 0))]

    app.state.limiter.reset()
    with (
        patch("app.utils.security.socket.getaddrinfo", side_effect=rebinding_getaddrinfo),
        TestClient(app) as client,
    ):
        response = client.post(
            "/api/v1/scraper/extract",
            json={"url": "https://rebind.example.com/", "render_js": False},
        )

    assert response.status_code == 400
    assert "private or reserved" in response.json()["detail"].lower()
