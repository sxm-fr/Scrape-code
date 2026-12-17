"""Export router for downloading scraped records as JSON or CSV."""

import csv
import io
import json
import re
from typing import Any

from fastapi import APIRouter
from fastapi.responses import Response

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
)
async def export_json(request: ExportRequest) -> Response:
    filename = f"{_safe_filename(request.filename)}.json"
    payload = json.dumps(request.records, indent=2, ensure_ascii=False)
    return Response(
        content=payload,
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post(
    "/csv",
    summary="Export records as CSV",
    description="Convert scraped JSON records into an RFC 4180 CSV file download.",
)
async def export_csv(request: ExportRequest) -> Response:
    filename = f"{_safe_filename(request.filename)}.csv"
    fieldnames: list[str] = []
    seen: set[str] = set()
    for record in request.records:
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
        for record in request.records:
            writer.writerow({k: _normalize_csv_value(v) for k, v in record.items()})

    return Response(
        content="\ufeff" + buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
