"""Optional Playwright-based dynamic renderer for JavaScript-heavy websites."""

from app.core.config import PLAYWRIGHT_TIMEOUT_MS, USER_AGENT
from app.utils.security import UnsafeUrlError, validate_public_url


class DynamicRenderUnavailableError(RuntimeError):
    """Raised when Playwright or its Chromium binary is not installed."""


async def fetch_rendered_html(url: str) -> tuple[str, str, int]:
    """
    Render a webpage with headless Chromium via Playwright and return
    (html, final_url, status_code).
    """
    safe_url = validate_public_url(url)

    try:
        from playwright.async_api import TimeoutError as PlaywrightTimeoutError
        from playwright.async_api import async_playwright
    except ImportError as exc:
        raise DynamicRenderUnavailableError(
            "Playwright is not installed. Run `pip install playwright && playwright install chromium`."
        ) from exc

    async with async_playwright() as playwright:
        try:
            browser = await playwright.chromium.launch(headless=True)
        except Exception as exc:
            raise DynamicRenderUnavailableError(
                f"Failed to launch Chromium browser: {exc}. Run `playwright install chromium`."
            ) from exc

        context = await browser.new_context(user_agent=USER_AGENT)
        page = await context.new_page()

        async def _guard_route(route):
            req_url = route.request.url
            try:
                validate_public_url(req_url)
                await route.continue_()
            except (UnsafeUrlError, ValueError):
                await route.abort()

        await page.route("**/*", _guard_route)

        try:
            response = await page.goto(
                safe_url,
                wait_until="domcontentloaded",
                timeout=PLAYWRIGHT_TIMEOUT_MS,
            )
            try:
                await page.wait_for_load_state("networkidle", timeout=5_000)
            except PlaywrightTimeoutError:
                pass

            final_url = validate_public_url(page.url)
            html = await page.content()
            status_code = response.status if response else 200
            return html, final_url, status_code
        except PlaywrightTimeoutError as exc:
            raise TimeoutError(
                f"Dynamic rendering timed out after {PLAYWRIGHT_TIMEOUT_MS}ms."
            ) from exc
        finally:
            await context.close()
            await browser.close()
