"""Optional Playwright-based dynamic renderer for JavaScript-heavy websites."""

import asyncio
from contextlib import asynccontextmanager

import httpx

from app.core import config
from app.core.config import (
    ALLOWED_CONTENT_TYPES,
    MAX_BROWSER_REQUESTS,
    MAX_BROWSER_TOTAL_BYTES,
    MAX_RESPONSE_BYTES,
    PLAYWRIGHT_TIMEOUT_MS,
    USER_AGENT,
)
from app.core.exceptions import (
    DynamicRenderDisabledError,
    ResponseTooLargeError,
    UnsupportedContentTypeError,
)
from app.utils.security import UnsafeUrlError, validate_public_url


class DynamicRenderUnavailableError(RuntimeError):
    """Raised when Playwright or its Chromium binary is not installed."""


class DynamicBrowserSession:
    """Reusable single-browser Playwright session for multi-page scraping jobs."""

    def __init__(self, context, timeout_error_cls):
        self._context = context
        self._timeout_error_cls = timeout_error_cls
        self._request_count = 0
        self._total_browser_bytes = 0

    async def fetch_page(self, url: str) -> tuple[str, str, int]:
        """Render one URL in a fresh page on the shared browser context."""
        safe_url = await asyncio.to_thread(validate_public_url, url)
        page = None
        oversized_error: ResponseTooLargeError | None = None
        blocked_resource_types = {"media", "font"}

        async def _guard_route(route):
            req = route.request
            if not req.is_navigation_request() and req.resource_type in blocked_resource_types:
                await route.abort()
                return

            self._request_count += 1
            if self._request_count > MAX_BROWSER_REQUESTS:
                await route.abort()
                return

            try:
                await asyncio.to_thread(validate_public_url, req.url)
                await route.continue_()
            except (UnsafeUrlError, ValueError):
                await route.abort()

        async def _check_response_size(res):
            nonlocal oversized_error
            if oversized_error is not None:
                return

            content_length = res.headers.get("content-length")
            size: int | None = None
            if content_length and content_length.isdigit():
                size = int(content_length)
                if size > MAX_RESPONSE_BYTES and res.request.is_navigation_request():
                    oversized_error = ResponseTooLargeError(
                        f"Rendered page size ({size} bytes) exceeds {MAX_RESPONSE_BYTES} byte limit."
                    )
                    return

            if size is None:
                try:
                    size = len(await res.body())
                except Exception:
                    size = 0

            self._total_browser_bytes += size
            if res.request.is_navigation_request() and size > MAX_RESPONSE_BYTES:
                oversized_error = ResponseTooLargeError(
                    f"Rendered page size ({size} bytes) exceeds {MAX_RESPONSE_BYTES} byte limit."
                )
            elif self._total_browser_bytes > MAX_BROWSER_TOTAL_BYTES:
                oversized_error = ResponseTooLargeError(
                    f"Total browser network traffic ({self._total_browser_bytes} bytes) exceeds {MAX_BROWSER_TOTAL_BYTES} byte limit."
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

            if oversized_error is not None:
                raise oversized_error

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

    Note: Unlike the static HTTPX transport (which pins TCP connections to
    validated IPs), Playwright's internal network stack resolves DNS
    independently. Application-level route interception alone is NOT a complete
    SSRF/DNS-rebinding defense—production deployments must run Playwright inside
    an egress-filtered network/container blocking private and metadata IPs
    (RFC 1918, 169.254.0.0/16, ::1).
    """
    try:
        if not config.ENABLE_DYNAMIC_RENDERING:
            raise DynamicRenderDisabledError(
                "Dynamic JavaScript rendering is disabled in this environment."
            )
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
