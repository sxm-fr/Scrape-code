"""Pydantic request and response schemas for the scraper API."""

from pydantic import BaseModel, HttpUrl


class ScrapeRequest(BaseModel):
    url: HttpUrl


class HeadingsData(BaseModel):
    h1: list[str]
    h2: list[str]
    h3: list[str]


class LinkItem(BaseModel):
    text: str
    url: str


class ScrapedData(BaseModel):
    url: str
    status_code: int
    title: str | None
    description: str | None
    headings: HeadingsData
    links: list[LinkItem]
    total_links: int


class ScrapeResponse(BaseModel):
    success: bool
    data: ScrapedData
