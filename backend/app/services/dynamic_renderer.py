"""Optional Playwright-based dynamic renderer for JavaScript-heavy websites."""

import asyncio
from contextlib import asynccontextmanager

import httpx

from app.core.config import (
    ALLOWED_CONTENT_TYPES,
    MAX_RESPONSE_BYTES,
    PLAYWRIGHT_TIMEOUT_MS,
    USER_AGENT,
)
from app.core.exceptions import ResponseTooLargeError, UnsupportedContentTypeError
from app.utils.security import UnsafeUrlError, validate_public_url


class DynamicRenderUnavailableError(RuntimeError):
    """Raised when Playwright or its Chromium binary is not installed."""


class DynamicBrowserSession:
    """Reusable single-browser Playwright session for multi-page scraping jobs."""

    def __init__(self, context, timeout_error_cls):
        self._context = context
        self._timeout_error_cls = timeout_error_cls

    async def fetch_page(self, url: str) -> tuple[str, str, int]:
        """Render one URL in a fresh page on the shared browser context."""
        safe_url = await asyncio.to_thread(validate_public_url, url)
        page = None
        oversized_error: ResponseTooLargeError | None = None

        async def _guard_route(route):
            req_url = route.request.url
            try:
                await asyncio.to_thread(validate_public_url, req_url)
                await route.continue_()
            except (UnsafeUrlError, ValueError):
                await route.abort()

        def _check_response_size(res):
            nonlocal oversized_error
            content_length = res.headers.get("content-length")
            if (
                content_length
                and content_length.isdigit()
                and int(content_length) > MAX_RESPONSE_BYTES
                and res.request.is_navigation_request()
            ):
                oversized_error = ResponseTooLargeError(
                    f"Rendered page size ({content_length} bytes) exceeds {MAX_RESPONSE_BYTES} byte limit."
                )

        try:
            page = await self._context.new_page()
            await page.route("**/*", _guard_route)
            page.on("response", _check_response_size)

            response = await page.goto(
                safe_url,
                wait_until="domcontentloaded",
                timeout=PLAYWRIGHT_TIMEOUT_MS,
            )
            if oversized_error is not None:
                raise oversized_error

            if response is not None and response.status >= 400:
                target_url = response.url or safe_url
                req = httpx.Request("GET", target_url)
                res = httpx.Response(response.status, request=req)
                raise httpx.HTTPStatusError(
                    f"HTTP error '{response.status}' while rendering '{target_url}'",
                    request=req,
                    response=res,
                )

            if response is not None:
                content_type = (response.headers.get("content-type") or "").lower()
                if content_type and not any(ct in content_type for ct in ALLOWED_CONTENT_TYPES):
                    raise UnsupportedContentTypeError(
                        f"Unsupported Content-Type '{content_type}'. Expected HTML."
                    )

            try:
                await page.wait_for_load_state("networkidle", timeout=5_000)
            except self._timeout_error_cls:
                pass

            final_url = await asyncio.to_thread(validate_public_url, page.url)
            html = await page.content()
            if len(html.encode("utf-8")) > MAX_RESPONSE_BYTES:
                raise ResponseTooLargeError(
                    f"Rendered HTML exceeded {MAX_RESPONSE_BYTES} byte limit."
                )

            status_code = response.status if response else 200
            return html, final_url, status_code
        except self._timeout_error_cls as exc:
            raise TimeoutError(
                f"Dynamic rendering timed out after {PLAYWRIGHT_TIMEOUT_MS}ms."
            ) from exc
        finally:
            if page is not None:
                try:
                    await page.close()
                except Exception:
                    pass


@asynccontextmanager
async def open_browser_session():
    """
    Launch a single headless Chromium browser and context for the duration of a
    scraping job, guaranteeing cleanup even if navigation or extraction fails.

    Note: Application-level DNS validation and route interception mitigate
    basic SSRF, but production deployments should run Playwright inside an
    egress-filtered network/container that blocks private and metadata IPs
    (RFC 1918, 169.254.0.0/16, ::1) to prevent browser DNS-rebinding attacks.
    """
    try:
        from playwright.async_api import TimeoutError as PlaywrightTimeoutError
        from playwright.async_api import async_playwright
    except ImportError as exc:
        raise DynamicRenderUnavailableError(
            "Playwright is not installed. Run `pip install playwright && playwright install chromium`."
        ) from exc

    async with async_playwright() as playwright:
        browser = None
        context = None
        try:
            try:
                browser = await playwright.chromium.launch(
                    headless=True,
                    args=["--disable-features=AsyncDns"],
                )
            except Exception as exc:
                raise DynamicRenderUnavailableError(
                    f"Failed to launch Chromium browser: {exc}. Run `playwright install chromium`."
                ) from exc

            context = await browser.new_context(user_agent=USER_AGENT)
            yield DynamicBrowserSession(context, PlaywrightTimeoutError)
        finally:
            if context is not None:
                try:
                    await context.close()
                except Exception:
                    pass
            if browser is not None:
                try:
                    await browser.close()
                except Exception:
                    pass


async def fetch_rendered_html(url: str) -> tuple[str, str, int]:
    """Convenience single-page wrapper around open_browser_session()."""
    async with open_browser_session() as session:
        return await session.fetch_page(url)
