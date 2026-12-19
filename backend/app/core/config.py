"""Centralized configuration for the WebSift FastAPI backend."""

import ipaddress
import os
from importlib.metadata import PackageNotFoundError, version as pkg_version
from pathlib import Path

from dotenv import load_dotenv

BACKEND_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(BACKEND_ROOT / ".env")


def _parse_bool_env(name: str, *, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    normalized = raw.strip().lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off"}:
        return False
    return default


def _parse_int_env(name: str, *, default: int, minimum: int = 1) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        return max(minimum, int(raw.strip()))
    except ValueError:
        return default


def parse_trusted_proxy_networks(
    raw: str,
) -> tuple[ipaddress.IPv4Network | ipaddress.IPv6Network, ...]:
    """Parse comma-separated IP addresses or CIDRs into immutable network objects."""
    networks: list[ipaddress.IPv4Network | ipaddress.IPv6Network] = []
    for item in raw.split(","):
        token = item.strip()
        if not token:
            continue
        try:
            networks.append(ipaddress.ip_network(token, strict=False))
        except ValueError:
            continue
    return tuple(networks)


APP_TITLE = "WebSift API"
APP_DESCRIPTION = (
    "A modular, SSRF-protected web scraping platform supporting static HTTPX "
    "extraction, Playwright dynamic rendering, custom CSS selectors, pagination, "
    "scrape history, and JSON/CSV export."
)
APP_VERSION = "1.2.0"

# Deployment feature flags (local defaults preserve full development workflow)
PUBLIC_DEMO_MODE = _parse_bool_env("PUBLIC_DEMO_MODE", default=False)
ENABLE_DYNAMIC_RENDERING = _parse_bool_env("ENABLE_DYNAMIC_RENDERING", default=True)

_DEFAULT_CORS_ORIGINS = "http://localhost:3000,http://127.0.0.1:3000"
CORS_ORIGINS = [
    origin.strip().rstrip("/")
    for origin in os.getenv("CORS_ORIGINS", _DEFAULT_CORS_ORIGINS).split(",")
    if origin.strip() and origin.strip() != "*"
]
CORS_ALLOWED_METHODS = ["GET", "POST", "DELETE", "OPTIONS"]
CORS_ALLOWED_HEADERS = ["Content-Type", "Accept"]

TRUSTED_PROXY_NETWORKS = parse_trusted_proxy_networks(os.getenv("TRUSTED_PROXY_IPS", ""))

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

HISTORY_DB_PATH = Path(
    os.getenv("HISTORY_DB_PATH", str(BACKEND_ROOT / "scrape_history.db"))
)
MAX_HISTORY_ENTRIES = _parse_int_env("MAX_HISTORY_ENTRIES", default=100, minimum=1)

def _detect_httpx_version() -> str:
    try:
        return pkg_version("httpx")
    except PackageNotFoundError:
        return "unknown"


PROJECT_URL = "https://github.com/sxm-fr/WebSift"
_DEFAULT_USER_AGENT = (
    f"WebSift/{APP_VERSION} ({PROJECT_URL}) httpx/{_detect_httpx_version()}"
)
USER_AGENT = os.getenv("SCRAPER_USER_AGENT", "").strip() or _DEFAULT_USER_AGENT
ACCEPT_LANGUAGE = os.getenv("SCRAPER_ACCEPT_LANGUAGE", "").strip() or "en-US,en;q=0.9"
REQUEST_TIMEOUT_SECONDS = 15.0
PLAYWRIGHT_TIMEOUT_MS = 20_000
MAX_RESPONSE_BYTES = 2 * 1024 * 1024  # 2 MB cap per page
MAX_BROWSER_TOTAL_BYTES = 10 * 1024 * 1024  # 10 MB total traffic cap per rendered page
MAX_BROWSER_REQUESTS = 100  # Max subresource requests per rendered page
MAX_REDIRECTS = 3
MAX_PAGINATION_PAGES = 10
ALLOWED_CONTENT_TYPES = ("text/html", "application/xhtml+xml")

# Per-page extraction resource limits
MAX_ITEMS_PER_PAGE = 500
MAX_FIELD_VALUES_PER_PAGE = 500
MAX_LINKS_PER_PAGE = 500
MAX_IMAGES_PER_PAGE = 250
MAX_HEADINGS_PER_TYPE = 100
MAX_EXTRACTED_VALUE_LENGTH = 10_000
MAX_WARNINGS_PER_SCRAPE = 100

# Scrape-wide caps across paginated runs
MAX_TOTAL_ITEMS = 2_000
MAX_TOTAL_FIELD_VALUES = 2_000
MAX_TOTAL_LINKS = 2_000
MAX_TOTAL_IMAGES = 1_000
MAX_TOTAL_HEADINGS_PER_TYPE = 500
