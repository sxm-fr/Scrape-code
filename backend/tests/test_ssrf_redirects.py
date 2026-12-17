import asyncio
from unittest.mock import AsyncMock, MagicMock, patch
from urllib.parse import urlparse

import httpx
import pytest

from app.core.config import MAX_REDIRECTS
from app.services.scraper_engine import _SSRFSafeNetworkBackend, _fetch_safe_html
from app.utils.security import UnsafeUrlError


def run_fetch(client, url):
    return asyncio.run(_fetch_safe_html(client, url))


def safe_url_for_test(url: str) -> str:
    """Stub public URL validation while still blocking internal targets."""
    parsed = urlparse(url)
    hostname = (parsed.hostname or "").lower()
    if (
        hostname == "localhost"
        or hostname.endswith(".internal")
        or hostname.endswith(".local")
        or hostname in {"127.0.0.1", "192.168.1.1"}
    ):
        raise UnsafeUrlError("Access to private or internal targets is blocked.")
    return url


def make_client(handler):
    transport = httpx.MockTransport(handler)
    return httpx.AsyncClient(transport=transport, follow_redirects=False)


def test_relative_redirect_resolution():
    seen_urls = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_urls.append(str(request.url))
        if request.url.path == "/start":
            return httpx.Response(302, headers={"Location": "/catalogue/page-2.html"})
        return httpx.Response(
            200,
            headers={"Content-Type": "text/html"},
            text="<html><body>Reached</body></html>",
        )

    async def exercise():
        async with make_client(handler) as client:
            return await _fetch_safe_html(client, "https://books.toscrape.com/start")

    with patch("app.services.scraper_engine.validate_public_url", side_effect=safe_url_for_test):
        html, final_url, status = asyncio.run(exercise())

    assert status == 200
    assert final_url == "https://books.toscrape.com/catalogue/page-2.html"
    assert "Reached" in html
    assert seen_urls == [
        "https://books.toscrape.com/start",
        "https://books.toscrape.com/catalogue/page-2.html",
    ]


def test_redirect_to_internal_hostname_blocked_before_next_request():
    seen_urls = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_urls.append(str(request.url))
        return httpx.Response(302, headers={"Location": "http://metadata.internal/secret"})

    async def exercise():
        async with make_client(handler) as client:
            await _fetch_safe_html(client, "https://books.toscrape.com/")

    with patch("app.services.scraper_engine.validate_public_url", side_effect=safe_url_for_test):
        with pytest.raises(UnsafeUrlError):
            asyncio.run(exercise())

    assert seen_urls == ["https://books.toscrape.com/"]


@pytest.mark.parametrize("target", ["http://127.0.0.1/admin", "http://192.168.1.1/"])
def test_redirect_to_private_ip_blocked_before_next_request(target: str):
    seen_urls = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_urls.append(str(request.url))
        return httpx.Response(302, headers={"Location": target})

    async def exercise():
        async with make_client(handler) as client:
            await _fetch_safe_html(client, "https://books.toscrape.com/")

    with patch("app.services.scraper_engine.validate_public_url", side_effect=safe_url_for_test):
        with pytest.raises(UnsafeUrlError):
            asyncio.run(exercise())

    assert seen_urls == ["https://books.toscrape.com/"]


def test_missing_location_header_raises_http_status_error():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(302)

    async def exercise():
        async with make_client(handler) as client:
            await _fetch_safe_html(client, "https://books.toscrape.com/")

    with patch("app.services.scraper_engine.validate_public_url", side_effect=safe_url_for_test):
        with pytest.raises(httpx.HTTPStatusError, match="missing Location"):
            asyncio.run(exercise())


def test_redirect_limit_enforced():
    def handler(request: httpx.Request) -> httpx.Response:
        hop_num = int(request.url.path.strip("/") or "0")
        return httpx.Response(302, headers={"Location": f"/{hop_num + 1}"})

    async def exercise():
        async with make_client(handler) as client:
            await _fetch_safe_html(client, "https://books.toscrape.com/0")

    with patch("app.services.scraper_engine.validate_public_url", side_effect=safe_url_for_test):
        with pytest.raises(httpx.TooManyRedirects):
            asyncio.run(exercise())


def test_public_redirect_chain_validates_every_hop():
    validated_hops = []

    def tracking_validator(url: str) -> str:
        validated_hops.append(url)
        return safe_url_for_test(url)

    def handler(request: httpx.Request) -> httpx.Response:
        if str(request.url) == "https://books.toscrape.com/":
            return httpx.Response(301, headers={"Location": "https://cdn.example.com/step1"})
        if str(request.url) == "https://cdn.example.com/step1":
            return httpx.Response(302, headers={"Location": "https://final.example.org/done"})
        return httpx.Response(
            200,
            headers={"Content-Type": "text/html"},
            text="<html><body>Done</body></html>",
        )

    async def exercise():
        async with make_client(handler) as client:
            return await _fetch_safe_html(client, "https://books.toscrape.com/")

    with patch("app.services.scraper_engine.validate_public_url", side_effect=tracking_validator):
        html, final_url, status = asyncio.run(exercise())

    assert MAX_REDIRECTS >= 2
    assert status == 200
    assert final_url == "https://final.example.org/done"
    assert "Done" in html
    assert validated_hops == [
        "https://books.toscrape.com/",
        "https://cdn.example.com/step1",
        "https://final.example.org/done",
    ]


def test_network_backend_pins_validated_ip_and_blocks_unix_sockets():
    backend = _SSRFSafeNetworkBackend()
    fake_stream = MagicMock()
    backend._inner.connect_tcp = AsyncMock(return_value=fake_stream)

    with patch(
        "app.services.scraper_engine.resolve_and_validate_ips",
        return_value=["35.211.122.109"],
    ) as mock_resolve:
        stream = asyncio.run(backend.connect_tcp("books.toscrape.com", 443, timeout=5.0))

    assert stream is fake_stream
    mock_resolve.assert_called_once_with("books.toscrape.com", 443)
    backend._inner.connect_tcp.assert_awaited_once_with(
        "35.211.122.109",
        443,
        timeout=5.0,
        local_address=None,
        socket_options=None,
    )

    with pytest.raises(ValueError, match="Unix socket connections are not allowed"):
        asyncio.run(backend.connect_unix_socket("/var/run/docker.sock"))
