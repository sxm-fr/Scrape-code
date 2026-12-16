"""Optional Playwright-based dynamic renderer for JavaScript-heavy websites."""

import asyncio

from app.core.config import MAX_RESPONSE_BYTES, PLAYWRIGHT_TIMEOUT_MS, USER_AGENT
from app.core.exceptions import ResponseTooLargeError
from app.utils.security import UnsafeUrlError, validate_public_url


class DynamicRenderUnavailableError(RuntimeError):
    """Raised when Playwright or its Chromium binary is not installed."""


async def fetch_rendered_html(url: str) -> tuple[str, str, int]:
    """
    Render a webpage with headless Chromium via Playwright and return
    (html, final_url, status_code).

    Note: Application-level DNS validation and route interception mitigate
    basic SSRF, but production deployments should run Playwright inside an
    egress-filtered network/container that blocks private and metadata IPs
    (RFC 1918, 169.254.0.0/16, ::1) to prevent browser DNS-rebinding attacks.
    """
    safe_url = await asyncio.to_thread(validate_public_url, url)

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
        oversized_error: ResponseTooLargeError | None = None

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
            page = await context.new_page()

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
                if content_length and content_length.isdigit() and int(content_length) > MAX_RESPONSE_BYTES:
                    if res.request.is_navigation_request():
                        oversized_error = ResponseTooLargeError(
                            f"Rendered page size ({content_length} bytes) exceeds {MAX_RESPONSE_BYTES} byte limit."
                        )

            await page.route("**/*", _guard_route)
            page.on("response", _check_response_size)

            response = await page.goto(
                safe_url,
                wait_until="domcontentloaded",
                timeout=PLAYWRIGHT_TIMEOUT_MS,
            )
            if oversized_error is not None:
                raise oversized_error

            try:
                await page.wait_for_load_state("networkidle", timeout=5_000)
            except PlaywrightTimeoutError:
                pass

            final_url = await asyncio.to_thread(validate_public_url, page.url)
            html = await page.content()
            if len(html.encode("utf-8")) > MAX_RESPONSE_BYTES:
                raise ResponseTooLargeError(
                    f"Rendered HTML exceeded {MAX_RESPONSE_BYTES} byte limit."
                )

            status_code = response.status if response else 200
            return html, final_url, status_code
        except PlaywrightTimeoutError as exc:
            raise TimeoutError(
                f"Dynamic rendering timed out after {PLAYWRIGHT_TIMEOUT_MS}ms."
            ) from exc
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
