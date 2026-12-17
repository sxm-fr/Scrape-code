import asyncio
import builtins
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from app.core.exceptions import ResponseTooLargeError
from app.services.dynamic_renderer import (
    DynamicBrowserSession,
    DynamicRenderUnavailableError,
    open_browser_session,
)
from app.utils.security import UnsafeUrlError


class _FakeTimeoutError(Exception):
    pass


def _make_fake_page(
    *,
    routes_to_fire: list[SimpleNamespace] | None = None,
    responses_to_fire: list[SimpleNamespace] | None = None,
    html_content: str = "<html><body>OK</body></html>",
    final_url: str = "https://books.toscrape.com/",
    status: int = 200,
):
    captured = {"route_handler": None, "response_handler": None}

    async def register_route(pattern, handler):
        captured["route_handler"] = handler

    def register_on(event, handler):
        if event == "response":
            captured["response_handler"] = handler

    async def fake_goto(url, wait_until=None, timeout=None):
        if captured["route_handler"] and routes_to_fire:
            for r in routes_to_fire:
                await captured["route_handler"](r)
        if captured["response_handler"] and responses_to_fire:
            for res in responses_to_fire:
                await captured["response_handler"](res)
        return SimpleNamespace(status=status, url=final_url, headers={"content-type": "text/html"})

    page = SimpleNamespace(
        route=AsyncMock(side_effect=register_route),
        on=register_on,
        goto=AsyncMock(side_effect=fake_goto),
        wait_for_load_state=AsyncMock(),
        content=AsyncMock(return_value=html_content),
        close=AsyncMock(),
        url=final_url,
    )
    return page


def _make_route(url: str, resource_type: str = "script", is_nav: bool = False):
    req = SimpleNamespace(
        url=url,
        resource_type=resource_type,
        is_navigation_request=lambda: is_nav,
    )
    return SimpleNamespace(
        request=req,
        abort=AsyncMock(),
        continue_=AsyncMock(),
    )


def _make_response(headers: dict[str, str], body: bytes = b"", is_nav: bool = False):
    req = SimpleNamespace(is_navigation_request=lambda: is_nav)
    return SimpleNamespace(
        headers=headers,
        request=req,
        body=AsyncMock(return_value=body),
    )


# 1. Browser startup failures
def test_playwright_import_unavailable_raises_error(monkeypatch):
    real_import = builtins.__import__

    def fake_import(name, *args, **kwargs):
        if name.startswith("playwright"):
            raise ImportError("No module named 'playwright'")
        return real_import(name, *args, **kwargs)

    monkeypatch.setattr(builtins, "__import__", fake_import)

    async def exercise():
        async with open_browser_session():
            pass

    with pytest.raises(DynamicRenderUnavailableError, match="Playwright is not installed"):
        asyncio.run(exercise())


def test_browser_launch_failure_raises_error():
    class FakePlaywrightManager:
        async def __aenter__(self):
            return SimpleNamespace(
                chromium=SimpleNamespace(
                    launch=AsyncMock(side_effect=RuntimeError("Chromium binary missing"))
                )
            )

        async def __aexit__(self, *args):
            pass

    async def exercise():
        async with open_browser_session():
            pass

    with patch("playwright.async_api.async_playwright", return_value=FakePlaywrightManager()):
        with pytest.raises(DynamicRenderUnavailableError, match="Failed to launch Chromium"):
            asyncio.run(exercise())


# 2. Route guards
def test_route_guards_abort_media_font_and_ssrf_and_allow_safe_requests():
    media_route = _make_route("https://cdn.example.com/video.mp4", resource_type="media")
    font_route = _make_route("https://cdn.example.com/font.woff2", resource_type="font")
    ssrf_route = _make_route("http://127.0.0.1/secret", resource_type="xhr")
    safe_route = _make_route("https://books.toscrape.com/app.js", resource_type="script")

    page = _make_fake_page(routes_to_fire=[media_route, font_route, ssrf_route, safe_route])
    context = SimpleNamespace(new_page=AsyncMock(return_value=page))
    session = DynamicBrowserSession(context, _FakeTimeoutError)

    def mock_validator(url: str) -> str:
        if "127.0.0.1" in url:
            raise UnsafeUrlError("Blocked local target")
        return url

    with patch("app.services.dynamic_renderer.validate_public_url", side_effect=mock_validator):
        html, final_url, status = asyncio.run(session.fetch_page("https://books.toscrape.com/"))

    assert status == 200
    assert final_url == "https://books.toscrape.com/"
    assert "OK" in html

    media_route.abort.assert_awaited_once()
    font_route.abort.assert_awaited_once()
    ssrf_route.abort.assert_awaited_once()
    safe_route.continue_.assert_awaited_once()
    # media/font were aborted before incrementing _request_count; ssrf + safe incremented it to 2
    assert session._request_count == 2


# 3. Session-wide request cap
def test_session_wide_request_cap_exact_boundary_and_overflow(monkeypatch):
    monkeypatch.setattr("app.services.dynamic_renderer.MAX_BROWSER_REQUESTS", 3)

    p1_r1 = _make_route("https://books.toscrape.com/p1", resource_type="document", is_nav=True)
    p1_r2 = _make_route("https://books.toscrape.com/a.js", resource_type="script")
    p2_r3 = _make_route("https://books.toscrape.com/p2", resource_type="document", is_nav=True)
    p2_r4 = _make_route("https://books.toscrape.com/b.js", resource_type="script")

    page1 = _make_fake_page(routes_to_fire=[p1_r1, p1_r2], final_url="https://books.toscrape.com/p1")
    page2 = _make_fake_page(routes_to_fire=[p2_r3, p2_r4], final_url="https://books.toscrape.com/p2")
    context = SimpleNamespace(new_page=AsyncMock(side_effect=[page1, page2]))
    session = DynamicBrowserSession(context, _FakeTimeoutError)

    with patch("app.services.dynamic_renderer.validate_public_url", side_effect=lambda u: u):
        asyncio.run(session.fetch_page("https://books.toscrape.com/p1"))
        asyncio.run(session.fetch_page("https://books.toscrape.com/p2"))

    # Requests 1, 2, 3 (exact limit) continued; request 4 (limit + 1) aborted
    p1_r1.continue_.assert_awaited_once()
    p1_r2.continue_.assert_awaited_once()
    p2_r3.continue_.assert_awaited_once()
    p2_r4.abort.assert_awaited_once()
    p2_r4.continue_.assert_not_awaited()
    assert session._request_count == 4


# 4. Session-wide byte caps & final page.content() limit
def test_session_wide_total_bytes_cap_and_missing_content_length_fallback(monkeypatch):
    monkeypatch.setattr("app.services.dynamic_renderer.MAX_BROWSER_TOTAL_BYTES", 100)

    # Page 1: 50 bytes via Content-Length header
    page1 = _make_fake_page(responses_to_fire=[_make_response({"content-length": "50"})])
    # Page 2: 50 bytes via res.body() fallback (no Content-Length) -> exact 100 bytes total
    page2 = _make_fake_page(responses_to_fire=[_make_response({}, body=b"x" * 50)])
    # Page 3: 1 byte over limit -> 101 bytes total -> ResponseTooLargeError
    page3 = _make_fake_page(responses_to_fire=[_make_response({}, body=b"y")])

    context = SimpleNamespace(new_page=AsyncMock(side_effect=[page1, page2, page3]))
    session = DynamicBrowserSession(context, _FakeTimeoutError)

    with patch("app.services.dynamic_renderer.validate_public_url", side_effect=lambda u: u):
        asyncio.run(session.fetch_page("https://books.toscrape.com/p1"))
        asyncio.run(session.fetch_page("https://books.toscrape.com/p2"))
        assert session._total_browser_bytes == 100

        with pytest.raises(ResponseTooLargeError, match="Total browser network traffic"):
            asyncio.run(session.fetch_page("https://books.toscrape.com/p3"))


def test_final_rendered_html_content_size_boundary(monkeypatch):
    monkeypatch.setattr("app.services.dynamic_renderer.MAX_RESPONSE_BYTES", 50)
    monkeypatch.setattr("app.services.dynamic_renderer.MAX_BROWSER_TOTAL_BYTES", 1_000)

    exact_html = "a" * 50
    over_html = "a" * 51

    page_exact = _make_fake_page(html_content=exact_html)
    page_over = _make_fake_page(html_content=over_html)

    context = SimpleNamespace(new_page=AsyncMock(side_effect=[page_exact, page_over]))
    session = DynamicBrowserSession(context, _FakeTimeoutError)

    with patch("app.services.dynamic_renderer.validate_public_url", side_effect=lambda u: u):
        html, _, _ = asyncio.run(session.fetch_page("https://books.toscrape.com/ok"))
        assert len(html.encode("utf-8")) == 50

        with pytest.raises(ResponseTooLargeError, match="Rendered HTML exceeded"):
            asyncio.run(session.fetch_page("https://books.toscrape.com/too-big"))
