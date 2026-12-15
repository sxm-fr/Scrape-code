"""Pydantic request and response schemas for the scraper API."""

from typing import Any

from pydantic import BaseModel, Field, HttpUrl

from app.core.config import MAX_PAGINATION_PAGES


class ScrapeRequest(BaseModel):
    url: HttpUrl
    fields: dict[str, str] | None = Field(
        default=None,
        description="Map of field_name -> CSS selector (optionally 'selector @attr').",
    )
    item_selector: str | None = Field(
        default=None,
        description="Optional repeating container CSS selector for structured item extraction.",
    )
    next_page_selector: str | None = Field(
        default=None,
        description="Optional CSS selector for the next-page link to paginate.",
    )
    max_pages: int = Field(
        default=1,
        ge=1,
        le=MAX_PAGINATION_PAGES,
        description="Maximum number of pages to scrape when next_page_selector is set.",
    )
    render_js: bool = Field(
        default=False,
        description="Render JavaScript-heavy pages using headless Playwright Chromium.",
    )


class HeadingsData(BaseModel):
    h1: list[str]
    h2: list[str]
    h3: list[str]


class LinkItem(BaseModel):
    text: str
    url: str


class ImageItem(BaseModel):
    alt: str
    url: str


class ScrapedData(BaseModel):
    url: str
    status_code: int
    pages_scraped: int = 1
    title: str | None
    description: str | None
    headings: HeadingsData
    links: list[LinkItem]
    total_links: int
    images: list[ImageItem] = Field(default_factory=list)
    items: list[dict[str, Any]] = Field(default_factory=list)
    custom_items: list[dict[str, Any]] = Field(default_factory=list)
    custom_fields: dict[str, list[str]] = Field(default_factory=dict)
    warnings: list[str] = Field(default_factory=list)


class ScrapeResponse(BaseModel):
    success: bool
    data: ScrapedData
