"""Centralized configuration for the ScrapeCode FastAPI backend."""

APP_TITLE = "ScrapeCode API"
APP_DESCRIPTION = "A developer-friendly web scraping platform."
APP_VERSION = "1.0.0"

CORS_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]

USER_AGENT = "ScrapeCode/1.0 (+respects-robots-txt)"
REQUEST_TIMEOUT_SECONDS = 15.0
MAX_RESPONSE_BYTES = 2 * 1024 * 1024  # 2 MB cap
MAX_REDIRECTS = 3
ALLOWED_CONTENT_TYPES = ("text/html", "application/xhtml+xml")
