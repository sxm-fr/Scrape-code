"""Centralized configuration for the ScrapeCode FastAPI backend."""

from pathlib import Path

APP_TITLE = "ScrapeCode API"
APP_DESCRIPTION = (
    "A modular, SSRF-protected web scraping platform supporting static HTTPX "
    "extraction, Playwright dynamic rendering, custom CSS selectors, pagination, "
    "scrape history, and JSON/CSV export."
)
APP_VERSION = "1.2.0"

CORS_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]

OPENAPI_TAGS = [
    {
        "name": "Health",
        "description": "Service, database, and dependency readiness checks.",
    },
    {
        "name": "Scraper",
        "description": "Extract structured metadata, links, images, and custom CSS-selector fields from public URLs.",
    },
    {
        "name": "History",
        "description": "Inspect and manage locally persisted scrape runs.",
    },
    {
        "name": "Export",
        "description": "Download scraped records as formatted JSON or CSV files.",
    },
]

HISTORY_DB_PATH = Path(__file__).resolve().parents[2] / "scrape_history.db"

USER_AGENT = "ScrapeCode/1.0 (+respects-robots-txt)"
REQUEST_TIMEOUT_SECONDS = 15.0
PLAYWRIGHT_TIMEOUT_MS = 20_000
MAX_RESPONSE_BYTES = 2 * 1024 * 1024  # 2 MB cap per page
MAX_REDIRECTS = 3
MAX_PAGINATION_PAGES = 10
ALLOWED_CONTENT_TYPES = ("text/html", "application/xhtml+xml")
