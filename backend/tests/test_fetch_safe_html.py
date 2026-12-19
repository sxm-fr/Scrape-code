import asyncio
from unittest.mock import patch

import httpx
import pytest

from app.core.config import MAX_REDIRECTS, MAX_RESPONSE_BYTES
from app.core.exceptions import ResponseTooLargeError, UnsupportedContentTypeError
from app.services.scraper_engine import _fetch_safe_html
from app.utils.security import UnsafeUrlError


class _ChunkedStream(httpx.AsyncByteStream):
    def __init__(self, chunks: list[bytes]) -> None:
        self._chunks = chunks

    async def __aiter__(self):
        for chunk in self._chunks:
            yield chunk


def _run_fetch(handler, url: str = "https://books.toscrape.com/", validator=None):
    validator_fn = validator or (lambda u: u)

    async def _exercise():
        transport = httpx.MockTransport(handler)
        async with httpx.AsyncClient(transport=transport, follow_redirects=False) as client:
            return await _fetch_safe_html(client, url)

    with patch("app.services.scraper_engine.validate_public_url", side_effect=validator_fn):
        return asyncio.run(_exercise())


@pytest.mark.parametrize(
    "content_type",
    ["text/html; charset=utf-8", "application/xhtml+xml"],
)
def test_valid_html_response_returns_html_url_and_status(content_type: str):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            headers={"Content-Type": content_type},
            text="<html><body><h1>Hello</h1></body></html>",
        )

    html, final_url, status = _run_fetch(handler)
    assert status == 200
    assert final_url == "https://books.toscrape.com/"
    assert "<h1>Hello</h1>" in html


@pytest.mark.parametrize("content_type", ["application/json", "application/pdf", "image/png"])
def test_unsupported_content_type_raises_error(content_type: str):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            headers={"Content-Type": content_type},
            content=b"data",
        )

    with pytest.raises(UnsupportedContentTypeError):
        _run_fetch(handler)


def test_content_length_exceeding_2mb_raises_response_too_large():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            headers={
                "Content-Type": "text/html",
                "Content-Length": str(MAX_RESPONSE_BYTES + 1),
            },
            stream=_ChunkedStream([b"small"]),
        )

    with pytest.raises(ResponseTooLargeError):
        _run_fetch(handler)


def test_streaming_response_exceeding_2mb_raises_response_too_large():
    chunk = b"a" * (512 * 1024)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            headers={"Content-Type": "text/html"},
            stream=_ChunkedStream([chunk] * 5),  # 2.5 MB without Content-Length
        )

    with pytest.raises(ResponseTooLargeError):
        _run_fetch(handler)


@pytest.mark.parametrize("status_code", [404, 500, 503])
def test_http_error_status_raises_http_status_error(status_code: int):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            status_code,
            headers={"Content-Type": "text/html"},
            text="Error",
        )

    with pytest.raises(httpx.HTTPStatusError) as exc_info:
        _run_fetch(handler)
    assert exc_info.value.response.status_code == status_code


def test_redirect_without_location_raises_http_status_error():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(302)

    with pytest.raises(httpx.HTTPStatusError, match="missing Location"):
        _run_fetch(handler)


def test_redirect_limit_is_enforced():
    hops = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal hops
        hops += 1
        return httpx.Response(302, headers={"Location": f"https://books.toscrape.com/step-{hops}"})

    with pytest.raises(httpx.TooManyRedirects):
        _run_fetch(handler)
    assert hops == MAX_REDIRECTS + 1


def test_redirect_target_is_revalidated():
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(str(request.url))
        return httpx.Response(302, headers={"Location": "http://127.0.0.1/private"})

    def strict_validator(url: str) -> str:
        if "127.0.0.1" in url:
            raise UnsafeUrlError("Blocked private target")
        return url

    with pytest.raises(UnsafeUrlError):
        _run_fetch(handler, validator=strict_validator)

    assert seen == ["https://books.toscrape.com/"]


def test_empty_content_type_header_is_accepted():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"<html><body>No Content-Type</body></html>")

    html, final_url, status = _run_fetch(handler)
    assert status == 200
    assert final_url == "https://books.toscrape.com/"
    assert "No Content-Type" in html


def test_exact_2mb_response_is_accepted():
    exact_body = b"x" * MAX_RESPONSE_BYTES

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            headers={
                "Content-Type": "text/html",
                "Content-Length": str(MAX_RESPONSE_BYTES),
            },
            stream=_ChunkedStream([exact_body[: 1024 * 1024], exact_body[1024 * 1024 :]]),
        )

    html, _, status = _run_fetch(handler)
    assert status == 200
    assert len(html) == MAX_RESPONSE_BYTES


def test_default_user_agent_is_honest_and_includes_project_url():
    from app.core import config

    assert config.USER_AGENT.startswith("WebSift/")
    assert "https://github.com/sxm-fr/WebSift" in config.USER_AGENT
    assert "httpx/" in config.USER_AGENT
    for browser_token in ("Mozilla/", "Chrome/", "Safari/", "Firefox/"):
        assert browser_token not in config.USER_AGENT


def test_fetch_sends_standard_headers_and_respects_config_override(monkeypatch):
    from app.core import config

    seen_headers: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen_headers.update(dict(request.headers))
        return httpx.Response(
            200,
            headers={"Content-Type": "text/html; charset=utf-8"},
            text="<html><head><title>Wikipedia</title></head><body><h1>Main</h1></body></html>",
        )

    custom_ua = "WebSift/1.2.0 (https://github.com/sxm-fr/WebSift) custom-test/1.0"
    monkeypatch.setattr(config, "USER_AGENT", custom_ua)
    monkeypatch.setattr(config, "ACCEPT_LANGUAGE", "en-GB,en;q=0.8")

    html, final_url, status = _run_fetch(handler, url="https://en.wikipedia.org/wiki/Main_Page")
    assert status == 200
    assert final_url == "https://en.wikipedia.org/wiki/Main_Page"
    assert "Wikipedia" in html
    assert seen_headers["user-agent"] == custom_ua
    assert "text/html" in seen_headers["accept"]
    assert seen_headers["accept-language"] == "en-GB,en;q=0.8"


def test_persistent_403_is_not_retried():
    attempts = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal attempts
        attempts += 1
        return httpx.Response(
            403,
            headers={"Content-Type": "text/html"},
            text="Forbidden",
        )

    with pytest.raises(httpx.HTTPStatusError) as exc_info:
        _run_fetch(handler, url="https://en.wikipedia.org/wiki/Main_Page")

    assert exc_info.value.response.status_code == 403
    assert attempts == 1
