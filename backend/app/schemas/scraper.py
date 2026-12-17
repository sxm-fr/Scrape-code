"""Pydantic request and response schemas for the scraper API."""

from typing import Any

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, field_validator

from app.core.config import MAX_PAGINATION_PAGES

MAX_SELECTOR_LENGTH = 512
MAX_CUSTOM_FIELDS = 25
MAX_FIELD_NAME_LENGTH = 64


class ScrapeRequest(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "examples": [
                {
                    "url": "https://books.toscrape.com/",
                    "item_selector": "article.product_pod",
                    "fields": {
                        "title": "h3 a",
                        "price": ".price_color",
                        "rating": ".star-rating",
                        "link": "h3 a @href",
                    },
                    "next_page_selector": "li.next a",
                    "max_pages": 2,
                    "render_js": False,
                }
            ]
        },
    )

    url: HttpUrl
    fields: dict[str, str] | None = Field(
        default=None,
        max_length=MAX_CUSTOM_FIELDS,
        description="Map of field_name -> CSS selector (optionally 'selector @attr').",
    )
    item_selector: str | None = Field(
        default=None,
        max_length=MAX_SELECTOR_LENGTH,
        description="Optional repeating container CSS selector for structured item extraction.",
    )
    next_page_selector: str | None = Field(
        default=None,
        max_length=MAX_SELECTOR_LENGTH,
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

    @field_validator("item_selector", "next_page_selector")
    @classmethod
    def validate_non_empty_selector(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Selector cannot be empty or whitespace-only.")
        if len(cleaned) > MAX_SELECTOR_LENGTH:
            raise ValueError(
                f"Selector cannot exceed {MAX_SELECTOR_LENGTH} characters."
            )
        return cleaned

    @field_validator("fields")
    @classmethod
    def validate_fields_map(cls, value: dict[str, str] | None) -> dict[str, str] | None:
        if value is None:
            return None
        if not value:
            raise ValueError("fields cannot be empty.")
        if len(value) > MAX_CUSTOM_FIELDS:
            raise ValueError(
                f"Cannot specify more than {MAX_CUSTOM_FIELDS} custom fields."
            )

        cleaned: dict[str, str] = {}
        for raw_name, raw_selector in value.items():
            name = raw_name.strip()
            selector = raw_selector.strip()
            if not name:
                raise ValueError("Field name cannot be empty or whitespace-only.")
            if len(name) > MAX_FIELD_NAME_LENGTH:
                raise ValueError(
                    f"Field name '{name[:20]}...' cannot exceed {MAX_FIELD_NAME_LENGTH} characters."
                )
            if not selector:
                raise ValueError(f"Selector for field '{name}' cannot be empty or whitespace-only.")
            if len(selector) > MAX_SELECTOR_LENGTH:
                raise ValueError(
                    f"Selector for field '{name}' cannot exceed {MAX_SELECTOR_LENGTH} characters."
                )
            cleaned[name] = selector
        return cleaned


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
