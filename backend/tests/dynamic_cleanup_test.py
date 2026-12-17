import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from playwright.async_api import TimeoutError as PlaywrightTimeoutError

from app.services.dynamic_renderer import fetch_rendered_html


def create_mock_browser(context_close_error=None):
    page = SimpleNamespace(
        route=AsyncMock(),
        on=MagicMock(),
        goto=AsyncMock(
            side_effect=PlaywrightTimeoutError("Simulated timeout")
        ),
        close=AsyncMock(),
    )
    context = SimpleNamespace(
        new_page=AsyncMock(return_value=page),
        close=AsyncMock(side_effect=context_close_error),
    )
    browser = SimpleNamespace(
        new_context=AsyncMock(return_value=context),
        close=AsyncMock(),
    )

    class FakePlaywrightManager:
        async def __aenter__(self):
            return SimpleNamespace(
                chromium=SimpleNamespace(
                    launch=AsyncMock(return_value=browser)
                )
            )

        async def __aexit__(self, *args):
            pass

    return page, context, browser, FakePlaywrightManager()


def test_cleanup_on_timeout():
    page, context, browser, fake_manager = create_mock_browser()

    with (
        patch(
            "app.services.dynamic_renderer.validate_public_url",
            side_effect=lambda u: u,
        ),
        patch(
            "playwright.async_api.async_playwright",
            return_value=fake_manager,
        ),
    ):
        with pytest.raises(TimeoutError):
            asyncio.run(fetch_rendered_html("https://books.toscrape.com/"))

    assert page.close.await_count == 1
    assert context.close.await_count == 1
    assert browser.close.await_count == 1


def test_browser_closes_even_if_context_close_fails():
    page, context, browser, fake_manager = create_mock_browser(
        context_close_error=RuntimeError("context.close failed")
    )

    with (
        patch(
            "app.services.dynamic_renderer.validate_public_url",
            side_effect=lambda u: u,
        ),
        patch(
            "playwright.async_api.async_playwright",
            return_value=fake_manager,
        ),
    ):
        with pytest.raises(TimeoutError):
            asyncio.run(fetch_rendered_html("https://books.toscrape.com/"))

    assert page.close.await_count == 1
    assert context.close.await_count == 1
    assert browser.close.await_count == 1
