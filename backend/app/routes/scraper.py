"""Scraper API endpoints."""

import httpx
from fastapi import APIRouter, HTTPException, Request

from app.core import config
from app.core.exceptions import DynamicRenderDisabledError
from app.core.limiter import limiter
from app.schemas.scraper import ScrapeRequest, ScrapeResponse
from app.services import history_store
from app.services.dynamic_renderer import DynamicRenderUnavailableError
from app.services.extractor import InvalidSelectorError
from app.services.scraper_engine import (
    ResponseTooLargeError,
    UnsupportedContentTypeError,
    scrape_website,
)
from app.utils.security import UnsafeUrlError

router = APIRouter(
    prefix="/scraper",
    tags=["Scraper"],
)


def _format_http_status_error(error: httpx.HTTPStatusError) -> str:
    """Map upstream HTTP errors to clear, user-friendly messages without tracebacks."""
    status = error.response.status_code if error.response is not None else None
    if status == 403:
        return (
            "The website denied this request (HTTP 403 Forbidden). "
            "It may restrict automated access or require a different access method."
        )
    if status == 429:
        return (
            "The website is temporarily limiting requests (HTTP 429 Too Many Requests). "
            "Please wait before trying again."
        )
    if status == 503:
        return "The website is temporarily unavailable (HTTP 503 Service Unavailable)."
    if status is not None and 300 <= status < 400:
        return f"Website request failed: {error}"
    if status is not None:
        return f"The website returned an HTTP error (HTTP {status})."
    return "Website request failed."


@router.post(
    "/extract",
    response_model=ScrapeResponse,
    summary="Extract structured data from a URL",
    description=(
        "Validate a public HTTP(S) URL against SSRF rules, fetch static HTML via HTTPX "
        "or render JavaScript via Playwright, optionally follow pagination links, and "
        "return metadata, headings, resolved links/images, and custom CSS-selector items."
    ),
    responses={
        400: {"description": "Invalid/SSRF-blocked URL, mismatched selectors, or invalid CSS syntax."},
        413: {"description": "Upstream webpage exceeded the 2 MB response size cap."},
        415: {"description": "Upstream response Content-Type is not HTML."},
        429: {"description": "Rate limit exceeded (10 requests per minute)."},
        501: {"description": "Playwright dynamic rendering requested but unavailable."},
        502: {"description": "Target website returned an HTTP error or network failure."},
        503: {"description": "Playwright dynamic rendering is disabled by configuration."},
        504: {"description": "Target website timed out."},
    },
)
@limiter.limit("10/minute")
async def extract_data(request: Request, scrape_request: ScrapeRequest):
    if bool(scrape_request.item_selector) != bool(scrape_request.fields):
        raise HTTPException(
            status_code=400,
            detail="Provide both item_selector and fields.",
        )

    if scrape_request.render_js and not config.ENABLE_DYNAMIC_RENDERING:
        raise HTTPException(
            status_code=503,
            detail="Dynamic JavaScript rendering is disabled in this environment.",
        )

    try:
        result = await scrape_website(
            str(scrape_request.url),
            scrape_request.item_selector,
            scrape_request.fields,
            next_page_selector=scrape_request.next_page_selector,
            max_pages=scrape_request.max_pages,
            render_js=scrape_request.render_js,
        )
        if not config.PUBLIC_DEMO_MODE:
            history_store.save_history_entry(result, render_js=scrape_request.render_js)
        return {
            "success": True,
            "data": result,
        }
    except (UnsafeUrlError, InvalidSelectorError, ValueError) as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    except ResponseTooLargeError as error:
        raise HTTPException(status_code=413, detail=str(error)) from error
    except UnsupportedContentTypeError as error:
        raise HTTPException(status_code=415, detail=str(error)) from error
    except DynamicRenderDisabledError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except DynamicRenderUnavailableError as error:
        raise HTTPException(status_code=501, detail=str(error)) from error
    except (httpx.TimeoutException, TimeoutError) as error:
        raise HTTPException(status_code=504, detail="Target website timed out.") from error
    except httpx.HTTPStatusError as error:
        raise HTTPException(
            status_code=502,
            detail=_format_http_status_error(error),
        ) from error
    except httpx.HTTPError as error:
        raise HTTPException(
            status_code=502,
            detail=f"Website request failed: {error}",
        ) from error
