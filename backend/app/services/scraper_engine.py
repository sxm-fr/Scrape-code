"""Web scraping service orchestrating fetching, pagination, and extraction."""

import asyncio
from contextlib import AsyncExitStack
from urllib.parse import urljoin

import httpcore
import httpx
from bs4 import BeautifulSoup
from httpcore._backends.auto import AutoBackend

from app.core import config
from app.core.config import (
    ALLOWED_CONTENT_TYPES,
    MAX_PAGINATION_PAGES,
    MAX_REDIRECTS,
    MAX_RESPONSE_BYTES,
    MAX_TOTAL_FIELD_VALUES,
    MAX_TOTAL_HEADINGS_PER_TYPE,
    MAX_TOTAL_IMAGES,
    MAX_TOTAL_ITEMS,
    MAX_TOTAL_LINKS,
    REQUEST_TIMEOUT_SECONDS,
)
from app.core.exceptions import ResponseTooLargeError, UnsupportedContentTypeError
from app.services.dynamic_renderer import open_browser_session
from app.services.extractor import (
    add_warning,
    extract_custom_fields,
    extract_items,
    extract_next_page_url,
    extract_standard_data,
)
from app.utils.security import resolve_and_validate_ips, validate_public_url


class _SSRFSafeNetworkBackend(httpcore.AsyncNetworkBackend):
    """
    Pin TCP connections to DNS-validated public IPs at connect time,
    eliminating TOCTOU / DNS-rebinding windows between validation and connect.
    """

    def __init__(self) -> None:
        self._inner = AutoBackend()

    async def connect_tcp(
        self,
        host: str,
        port: int,
        timeout: float | None = None,
        local_address: str | None = None,
        socket_options=None,
    ):
        validated_ips = await asyncio.to_thread(resolve_and_validate_ips, host, port)
        last_exc: Exception | None = None
        for ip in validated_ips:
            try:
                return await self._inner.connect_tcp(
                    ip,
                    port,
                    timeout=timeout,
                    local_address=local_address,
                    socket_options=socket_options,
                )
            except OSError as exc:
                last_exc = exc
        if last_exc is not None:
            raise last_exc
        raise ValueError(f"No reachable public IP for '{host}'.")

    async def connect_unix_socket(self, path: str, timeout: float | None = None, socket_options=None):
        raise ValueError("Unix socket connections are not allowed.")

    async def sleep(self, seconds: float) -> None:
        await self._inner.sleep(seconds)


class _SSRFSafeAsyncTransport(httpx.AsyncHTTPTransport):
    """HTTPX async transport backed by _SSRFSafeNetworkBackend."""

    def __init__(self, **kwargs) -> None:
        super().__init__(**kwargs)
        self._pool._network_backend = _SSRFSafeNetworkBackend()


def build_request_headers() -> dict[str, str]:
    """Build honest, standards-compliant HTTP headers for static requests."""
    return {
        "User-Agent": config.USER_AGENT,
        "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "Accept-Language": config.ACCEPT_LANGUAGE,
    }


async def _fetch_safe_html(client: httpx.AsyncClient, initial_url: str) -> tuple[str, str, int]:
    """Fetch a URL with SSRF-checked manual redirect handling and size/type guards."""
    current_url = initial_url
    headers = build_request_headers()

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
                    transport=_SSRFSafeAsyncTransport(),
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
            standard = extract_standard_data(soup, resolved_url, warnings)

            if pages_scraped == 0:
                first_url = resolved_url
                first_status = status_code
                first_title = standard["title"]
                first_description = standard["description"]

            for level in ("h1", "h2", "h3"):
                incoming_h = standard["headings"][level]
                remaining_h = MAX_TOTAL_HEADINGS_PER_TYPE - len(all_headings[level])
                if len(incoming_h) > remaining_h:
                    add_warning(
                        warnings,
                        f"Total <{level}> headings capped at {MAX_TOTAL_HEADINGS_PER_TYPE} across pages.",
                    )
                if remaining_h > 0:
                    all_headings[level].extend(incoming_h[:remaining_h])

            remaining_links = MAX_TOTAL_LINKS - len(all_links)
            if len(standard["links"]) > remaining_links:
                add_warning(
                    warnings,
                    f"Total links capped at {MAX_TOTAL_LINKS} across pages.",
                )
            if remaining_links > 0:
                all_links.extend(standard["links"][:remaining_links])

            remaining_images = MAX_TOTAL_IMAGES - len(all_images)
            if len(standard["images"]) > remaining_images:
                add_warning(
                    warnings,
                    f"Total images capped at {MAX_TOTAL_IMAGES} across pages.",
                )
            if remaining_images > 0:
                all_images.extend(standard["images"][:remaining_images])

            if fields:
                if item_selector and item_selector.strip():
                    remaining_items = MAX_TOTAL_ITEMS - len(all_items)
                    page_items = extract_items(
                        soup, item_selector, fields, resolved_url, warnings
                    )
                    if len(page_items) > remaining_items:
                        add_warning(
                            warnings,
                            f"Total extracted items capped at {MAX_TOTAL_ITEMS} across pages.",
                        )
                    if remaining_items > 0:
                        all_items.extend(page_items[:remaining_items])
                else:
                    page_fields = extract_custom_fields(soup, fields, resolved_url, warnings)
                    for key, vals in page_fields.items():
                        if isinstance(vals, list):
                            remaining_vals = MAX_TOTAL_FIELD_VALUES - len(merged_custom_fields[key])
                            if len(vals) > remaining_vals:
                                add_warning(
                                    warnings,
                                    f"Total values for field '{key}' capped at {MAX_TOTAL_FIELD_VALUES} across pages.",
                                )
                            if remaining_vals > 0:
                                merged_custom_fields[key].extend(vals[:remaining_vals])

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
