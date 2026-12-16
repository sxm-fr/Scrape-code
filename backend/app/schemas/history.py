"""Pydantic schemas for scrape history endpoints."""

from typing import Any

from pydantic import BaseModel, ConfigDict


class HistorySummary(BaseModel):
    model_config = ConfigDict(
        json_schema_extra={
            "examples": [
                {
                    "id": 1,
                    "url": "https://books.toscrape.com/",
                    "title": "All products | Books to Scrape - Sandbox",
                    "status_code": 200,
                    "pages_scraped": 1,
                    "total_links": 94,
                    "render_js": False,
                    "created_at": "2026-12-17T01:08:00+00:00",
                }
            ]
        }
    )

    id: int
    url: str
    title: str | None
    status_code: int
    pages_scraped: int
    total_links: int
    render_js: bool
    created_at: str


class HistoryDetail(HistorySummary):
    data: dict[str, Any]


class HistoryListResponse(BaseModel):
    success: bool
    count: int
    items: list[HistorySummary]


class HistoryDeleteResponse(BaseModel):
    success: bool
    deleted: int
