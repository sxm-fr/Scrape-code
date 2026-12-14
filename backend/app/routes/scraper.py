"""Scraper API endpoints."""

import httpx
from fastapi import APIRouter, HTTPException

from app.schemas.scraper import ScrapeRequest, ScrapeResponse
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
    try:
        result = await scrape_website(str(request.url))
        return {
            "success": True,
            "data": result,
        }
    except UnsafeUrlError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    except ResponseTooLargeError as error:
        raise HTTPException(status_code=413, detail=str(error)) from error
    except UnsupportedContentTypeError as error:
        raise HTTPException(status_code=415, detail=str(error)) from error
    except httpx.TimeoutException as error:
        raise HTTPException(status_code=504, detail="Target website timed out.") from error
    except httpx.HTTPError as error:
        raise HTTPException(
            status_code=502,
            detail=f"Website request failed: {error}",
        ) from error
