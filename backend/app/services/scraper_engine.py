"""Web scraping service decoupled from FastAPI route handlers."""

from urllib.parse import urljoin

import httpx
from bs4 import BeautifulSoup

from app.core.config import (
    ALLOWED_CONTENT_TYPES,
    MAX_REDIRECTS,
    MAX_RESPONSE_BYTES,
    REQUEST_TIMEOUT_SECONDS,
    USER_AGENT,
)
from app.utils.security import validate_public_url


class ResponseTooLargeError(Exception):
    """Raised when an upstream response exceeds MAX_RESPONSE_BYTES."""


class UnsupportedContentTypeError(Exception):
    """Raised when an upstream response is not HTML."""


async def _fetch_safe_html(client: httpx.AsyncClient, initial_url: str) -> httpx.Response:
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

            response._content = b"".join(chunks)
            return response

    raise httpx.TooManyRedirects("Exceeded maximum redirect limit.")


def _parse_html(html: str, base_url: str, status_code: int) -> dict:
    """Parse HTML content into structured metadata, headings, and resolved links."""
    soup = BeautifulSoup(html, "html.parser")

    title = soup.title.get_text(strip=True) if soup.title else None
    meta = soup.find("meta", attrs={"name": "description"})
    description = meta.get("content") if meta else None

    headings = {
        "h1": [tag.get_text(strip=True) for tag in soup.find_all("h1")],
        "h2": [tag.get_text(strip=True) for tag in soup.find_all("h2")],
        "h3": [tag.get_text(strip=True) for tag in soup.find_all("h3")],
    }

    links = []
    for tag in soup.find_all("a", href=True):
        href = tag["href"].strip()
        if not href:
            continue
        links.append({
            "text": tag.get_text(strip=True),
            "url": urljoin(base_url, href),
        })

    return {
        "url": base_url,
        "status_code": status_code,
        "title": title,
        "description": description,
        "headings": headings,
        "links": links,
        "total_links": len(links),
    }


async def scrape_website(url: str) -> dict:
    """Validate, fetch, and extract structured data from a public webpage."""
    async with httpx.AsyncClient(
        timeout=REQUEST_TIMEOUT_SECONDS,
        follow_redirects=False,
    ) as client:
        response = await _fetch_safe_html(client, url)

    return _parse_html(response.text, str(response.url), response.status_code)
