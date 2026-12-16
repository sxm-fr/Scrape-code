"""Web scraping service orchestrating fetching, pagination, and extraction."""

from contextlib import AsyncExitStack
from urllib.parse import urljoin

import httpx
from bs4 import BeautifulSoup

from app.core.config import (
    ALLOWED_CONTENT_TYPES,
    MAX_PAGINATION_PAGES,
    MAX_REDIRECTS,
    MAX_RESPONSE_BYTES,
    REQUEST_TIMEOUT_SECONDS,
    USER_AGENT,
)
from app.core.exceptions import ResponseTooLargeError, UnsupportedContentTypeError
from app.services.dynamic_renderer import open_browser_session
from app.services.extractor import (
    extract_custom_fields,
    extract_items,
    extract_next_page_url,
    extract_standard_data,
)
from app.utils.security import validate_public_url


async def _fetch_safe_html(client: httpx.AsyncClient, initial_url: str) -> tuple[str, str, int]:
    """Fetch a URL with SSRF-checked manual redirect handling and size/type guards."""
    current_url = initial_url
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
    }

    for hop in range(MAX_REDIRECTS + 1):
        safe_url = validate_public_url(current_url)

        async with client.stream("GET", safe_url, headers=headers) as response:
            if 300 <= response.status_code < 400:
                location = response.headers.get("location")
                if not location:
                    raise httpx.HTTPStatusError(
                        "Redirect response missing Location header.",
                        request=response.request,
                        response=response,
                    )
                if hop == MAX_REDIRECTS:
                    raise httpx.TooManyRedirects(
                        f"Exceeded maximum redirect limit ({MAX_REDIRECTS}).",
                        request=response.request,
                    )
                current_url = urljoin(str(response.url), location)
                continue

            response.raise_for_status()

            content_type = response.headers.get("content-type", "").lower()
            if content_type and not any(ct in content_type for ct in ALLOWED_CONTENT_TYPES):
                raise UnsupportedContentTypeError(
                    f"Unsupported Content-Type '{content_type}'. Expected HTML."
                )

            content_length = response.headers.get("content-length")
            if content_length and content_length.isdigit() and int(content_length) > MAX_RESPONSE_BYTES:
                raise ResponseTooLargeError(
                    f"Response size exceeds {MAX_RESPONSE_BYTES} byte limit."
                )

            chunks = []
            total_bytes = 0
            async for chunk in response.aiter_bytes():
                total_bytes += len(chunk)
                if total_bytes > MAX_RESPONSE_BYTES:
                    raise ResponseTooLargeError(
                        f"Response exceeded {MAX_RESPONSE_BYTES} byte download limit."
                    )
                chunks.append(chunk)

            encoding = response.encoding or "utf-8"
            html = b"".join(chunks).decode(encoding, errors="replace")
            return html, str(response.url), response.status_code

    raise httpx.TooManyRedirects("Exceeded maximum redirect limit.")


async def scrape_website(
    url: str,
    item_selector: str | None = None,
    fields: dict[str, str] | None = None,
    *,
    next_page_selector: str | None = None,
    max_pages: int = 1,
    render_js: bool = False,
) -> dict:
    """
    Validate, fetch (statically or via Playwright), optionally paginate,
    and extract standard + custom CSS-selector data from a public website.
    """
    page_limit = max(1, min(max_pages, MAX_PAGINATION_PAGES))
    if not next_page_selector:
        page_limit = 1

    current_url: str | None = url
    visited_urls: set[str] = set()
    warnings: list[str] = []

    all_headings = {"h1": [], "h2": [], "h3": []}
    all_links: list[dict] = []
    all_images: list[dict] = []
    all_items: list[dict] = []
    merged_custom_fields: dict[str, list[str]] = {k: [] for k in (fields or {})}

    first_url = url
    first_status = 200
    first_title = None
    first_description = None
    pages_scraped = 0

    async with AsyncExitStack() as stack:
        browser_session = None
        client = None

        if render_js:
            browser_session = await stack.enter_async_context(open_browser_session())
        else:
            client = await stack.enter_async_context(
                httpx.AsyncClient(
                    timeout=REQUEST_TIMEOUT_SECONDS,
                    follow_redirects=False,
                )
            )

        while current_url and pages_scraped < page_limit:
            normalized = validate_public_url(current_url)
            if normalized in visited_urls:
                warnings.append(f"Pagination stopped: already visited {normalized}.")
                break
            visited_urls.add(normalized)

            if render_js:
                html, resolved_url, status_code = await browser_session.fetch_page(normalized)
            else:
                html, resolved_url, status_code = await _fetch_safe_html(client, normalized)

            soup = BeautifulSoup(html, "html.parser")
            standard = extract_standard_data(soup, resolved_url)

            if pages_scraped == 0:
                first_url = resolved_url
                first_status = status_code
                first_title = standard["title"]
                first_description = standard["description"]

            for level in ("h1", "h2", "h3"):
                all_headings[level].extend(standard["headings"][level])
            all_links.extend(standard["links"])
            all_images.extend(standard["images"])

            if fields:
                if item_selector and item_selector.strip():
                    all_items.extend(
                        extract_items(soup, item_selector, fields, resolved_url, warnings)
                    )
                else:
                    page_fields = extract_custom_fields(soup, fields, resolved_url, warnings)
                    for key, vals in page_fields.items():
                        if isinstance(vals, list):
                            merged_custom_fields[key].extend(vals)

            pages_scraped += 1

            if next_page_selector and pages_scraped < page_limit:
                current_url = extract_next_page_url(
                    soup, next_page_selector, resolved_url, warnings
                )
            else:
                current_url = None

    return {
        "url": first_url,
        "status_code": first_status,
        "pages_scraped": pages_scraped,
        "title": first_title,
        "description": first_description,
        "headings": all_headings,
        "links": all_links,
        "total_links": len(all_links),
        "images": all_images,
        "items": all_items,
        "custom_items": all_items,
        "custom_fields": merged_custom_fields if (fields and not item_selector) else {},
        "warnings": list(dict.fromkeys(warnings)),
    }
