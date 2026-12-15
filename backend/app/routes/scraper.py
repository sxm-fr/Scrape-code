"""Scraper API endpoints."""

import httpx
from fastapi import APIRouter, HTTPException

from app.schemas.scraper import ScrapeRequest, ScrapeResponse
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


@router.post("/extract", response_model=ScrapeResponse)
async def extract_data(request: ScrapeRequest):
    if bool(request.item_selector) != bool(request.fields):
        raise HTTPException(
            status_code=400,
            detail="Provide both item_selector and fields.",
        )

    try:
        result = await scrape_website(
            str(request.url),
            request.item_selector,
            request.fields,
            next_page_selector=request.next_page_selector,
            max_pages=request.max_pages,
            render_js=request.render_js,
        )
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
    except DynamicRenderUnavailableError as error:
        raise HTTPException(status_code=501, detail=str(error)) from error
    except (httpx.TimeoutException, TimeoutError) as error:
        raise HTTPException(status_code=504, detail="Target website timed out.") from error
    except httpx.HTTPError as error:
        raise HTTPException(
            status_code=502,
            detail=f"Website request failed: {error}",
        ) from error
