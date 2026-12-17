"""Export router for downloading scraped records as JSON or CSV."""

import csv
import io
import json
import re
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import Response

from app.core.limiter import limiter
from app.schemas.export import ExportRequest

router = APIRouter(
    prefix="/export",
    tags=["Export"],
)


def _safe_filename(raw: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9._-]+", "-", raw.strip()).strip("-.")
    return cleaned or "scrape-export"


def _normalize_csv_value(value: Any) -> Any:
    """Convert nested values into JSON strings for readable CSV cells."""
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False)
    return value


@router.post(
    "/json",
    summary="Export records as JSON",
    description="Format scraped records as an indented JSON attachment.",
    responses={429: {"description": "Rate limit exceeded (30 requests per minute)."}},
)
@limiter.limit("30/minute")
async def export_json(request: Request, export_request: ExportRequest) -> Response:
    filename = f"{_safe_filename(export_request.filename)}.json"
    payload = json.dumps(export_request.records, indent=2, ensure_ascii=False)
    return Response(
        content=payload,
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post(
    "/csv",
    summary="Export records as CSV",
    description="Convert scraped JSON records into an RFC 4180 CSV file download.",
    responses={429: {"description": "Rate limit exceeded (30 requests per minute)."}},
)
@limiter.limit("30/minute")
async def export_csv(request: Request, export_request: ExportRequest) -> Response:
    filename = f"{_safe_filename(export_request.filename)}.csv"
    fieldnames: list[str] = []
    seen: set[str] = set()
    for record in export_request.records:
        for key in record.keys():
            if key not in seen:
                seen.add(key)
                fieldnames.append(key)

    buffer = io.StringIO(newline="")
    if fieldnames:
        writer = csv.DictWriter(
            buffer,
            fieldnames=fieldnames,
            extrasaction="ignore",
        )
        writer.writeheader()
        for record in export_request.records:
            writer.writerow({k: _normalize_csv_value(v) for k, v in record.items()})

    return Response(
        content="\ufeff" + buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
