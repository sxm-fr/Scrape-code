"""History router for viewing and managing persisted scrape runs."""

from fastapi import APIRouter, HTTPException, Path, Query, Request

from app.core import config
from app.core.limiter import limiter
from app.schemas.history import (
    HistoryDeleteResponse,
    HistoryDetail,
    HistoryListResponse,
)
from app.services import history_store

router = APIRouter(
    prefix="/history",
    tags=["History"],
)


def _ensure_history_enabled() -> None:
    if config.PUBLIC_DEMO_MODE:
        raise HTTPException(
            status_code=403,
            detail="Shared scrape history is disabled in public demo mode.",
        )


@router.get(
    "",
    response_model=HistoryListResponse,
    summary="List scrape history",
    description="Return recent saved scrape runs ordered from newest to oldest.",
    responses={
        403: {"description": "Shared scrape history is disabled in public demo mode."},
        429: {"description": "Rate limit exceeded (60 requests per minute)."},
    },
)
@limiter.limit("60/minute")
async def get_history(
    request: Request,
    limit: int = Query(default=25, ge=1, le=100, description="Maximum history items to return."),
):
    _ensure_history_enabled()
    items = history_store.list_history(limit=limit)
    return {
        "success": True,
        "count": len(items),
        "items": items,
    }


@router.get(
    "/{entry_id}",
    response_model=HistoryDetail,
    summary="Get scrape history item",
    description="Fetch the full saved scrape payload for a single history entry.",
    responses={
        403: {"description": "Shared scrape history is disabled in public demo mode."},
        404: {"description": "History entry not found."},
        429: {"description": "Rate limit exceeded (60 requests per minute)."},
    },
)
@limiter.limit("60/minute")
async def get_history_item(
    request: Request,
    entry_id: int = Path(..., ge=1, description="Positive history entry ID."),
):
    _ensure_history_enabled()
    entry = history_store.get_history_entry(entry_id)
    if entry is None:
        raise HTTPException(status_code=404, detail=f"History entry {entry_id} not found.")
    return entry


@router.delete(
    "/{entry_id}",
    response_model=HistoryDeleteResponse,
    summary="Delete scrape history item",
    description="Remove a single scrape entry from local history.",
    responses={
        403: {"description": "Shared scrape history is disabled in public demo mode."},
        404: {"description": "History entry not found."},
        429: {"description": "Rate limit exceeded (20 requests per minute)."},
    },
)
@limiter.limit("20/minute")
async def delete_history_item(
    request: Request,
    entry_id: int = Path(..., ge=1, description="Positive history entry ID."),
):
    _ensure_history_enabled()
    deleted = history_store.delete_history_entry(entry_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"History entry {entry_id} not found.")
    return {"success": True, "deleted": 1}


@router.delete(
    "",
    response_model=HistoryDeleteResponse,
    summary="Clear scrape history",
    description="Delete all locally persisted scrape history entries.",
    responses={
        403: {"description": "Shared scrape history is disabled in public demo mode."},
        429: {"description": "Rate limit exceeded (20 requests per minute)."},
    },
)
@limiter.limit("20/minute")
async def clear_all_history(request: Request):
    _ensure_history_enabled()
    deleted_count = history_store.clear_history()
    return {"success": True, "deleted": deleted_count}
