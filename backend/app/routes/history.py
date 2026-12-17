"""History router for viewing and managing persisted scrape runs."""

from fastapi import APIRouter, HTTPException, Path, Query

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


@router.get(
    "",
    response_model=HistoryListResponse,
    summary="List scrape history",
    description="Return recent saved scrape runs ordered from newest to oldest.",
)
async def get_history(
    limit: int = Query(default=25, ge=1, le=100, description="Maximum history items to return."),
):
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
    responses={404: {"description": "History entry not found."}},
)
async def get_history_item(
    entry_id: int = Path(..., ge=1, description="Positive history entry ID."),
):
    entry = history_store.get_history_entry(entry_id)
    if entry is None:
        raise HTTPException(status_code=404, detail=f"History entry {entry_id} not found.")
    return entry


@router.delete(
    "/{entry_id}",
    response_model=HistoryDeleteResponse,
    summary="Delete scrape history item",
    description="Remove a single scrape entry from local history.",
    responses={404: {"description": "History entry not found."}},
)
async def delete_history_item(
    entry_id: int = Path(..., ge=1, description="Positive history entry ID."),
):
    deleted = history_store.delete_history_entry(entry_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"History entry {entry_id} not found.")
    return {"success": True, "deleted": 1}


@router.delete(
    "",
    response_model=HistoryDeleteResponse,
    summary="Clear scrape history",
    description="Delete all locally persisted scrape history entries.",
)
async def clear_all_history():
    deleted_count = history_store.clear_history()
    return {"success": True, "deleted": deleted_count}
