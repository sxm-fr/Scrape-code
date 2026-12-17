"""Isolated FastAPI test server with deterministic HTML fixtures for Playwright E2E."""

import os
import sys
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlparse

import uvicorn

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"
sys.path.insert(0, str(BACKEND_DIR))

TMP_DB_DIR = tempfile.TemporaryDirectory(prefix="scrapeflow-e2e-")
os.environ["HISTORY_DB_PATH"] = str(Path(TMP_DB_DIR.name) / "e2e_history.db")
os.environ["CORS_ORIGINS"] = "http://127.0.0.1:3001,http://localhost:3001"

from app.main import app  # noqa: E402
from app.services import history_store, scraper_engine  # noqa: E402
from app.utils.security import validate_public_url as real_validate_public_url  # noqa: E402

FIXTURE_PAGES = {
    "https://fixture.books.test/": (
        """
        <html>
          <head><title>Fixture Books</title><meta name="description" content="Book catalog" /></head>
          <body>
            <h1>All Books</h1>
            <article class="product_pod">
              <h3><a href="/book/1" title="A Light in the Attic">A Light in...</a></h3>
              <p class="price_color">£51.77</p>
            </article>
            <article class="product_pod">
              <h3><a href="/book/2" title="Tipping the Velvet">Tipping...</a></h3>
              <p class="price_color">£53.74</p>
            </article>
            <li class="next"><a href="/page-2.html">Next</a></li>
          </body>
        </html>
        """,
        "https://fixture.books.test/",
        200,
    ),
    "https://fixture.books.test/page-2.html": (
        """
        <html>
          <head><title>Fixture Books - Page 2</title></head>
          <body>
            <h1>Page 2</h1>
            <article class="product_pod">
              <h3><a href="/book/3" title="Soumission">Soumission</a></h3>
              <p class="price_color">£50.10</p>
            </article>
          </body>
        </html>
        """,
        "https://fixture.books.test/page-2.html",
        200,
    ),
    "https://fixture.empty.test/": (
        """
        <html>
          <head><title>Empty Fixture</title></head>
          <body><h1>Nothing Found</h1><p>No items available.</p></body>
        </html>
        """,
        "https://fixture.empty.test/",
        200,
    ),
    "https://fixture.warnings.test/": (
        """
        <html>
          <head><title>Warning Fixture</title></head>
          <body>
            <article class="product_pod"><h3><a title="Only Title">Only Title</a></h3></article>
          </body>
        </html>
        """,
        "https://fixture.warnings.test/",
        200,
    ),
    "https://fixture.js.test/": (
        """
        <html>
          <head><title>JS Fixture P1</title></head>
          <body>
            <article class="product_pod"><h3><a title="Dynamic Item 1">Dynamic Item 1</a></h3></article>
            <li class="next"><a href="/p2">Next</a></li>
          </body>
        </html>
        """,
        "https://fixture.js.test/",
        200,
    ),
    "https://fixture.js.test/p2": (
        """
        <html>
          <head><title>JS Fixture P2</title></head>
          <body>
            <article class="product_pod"><h3><a title="Dynamic Item 2">Dynamic Item 2</a></h3></article>
          </body>
        </html>
        """,
        "https://fixture.js.test/p2",
        200,
    ),
}


def _e2e_validate_public_url(url: str) -> str:
    parsed = urlparse(url.strip())
    if parsed.scheme in ("http", "https") and (parsed.hostname or "").endswith(".test"):
        return parsed.geturl()
    return real_validate_public_url(url)


async def _e2e_fetch_safe_html(client, url: str):
    if url in FIXTURE_PAGES:
        return FIXTURE_PAGES[url]
    raise RuntimeError(f"Unexpected external URL in E2E suite: {url}")


@asynccontextmanager
async def _e2e_open_browser_session():
    class _StubBrowserSession:
        async def fetch_page(self, url: str):
            if url in FIXTURE_PAGES:
                return FIXTURE_PAGES[url]
            raise RuntimeError(f"Unexpected dynamic URL in E2E suite: {url}")

    yield _StubBrowserSession()


scraper_engine.validate_public_url = _e2e_validate_public_url
scraper_engine._fetch_safe_html = _e2e_fetch_safe_html
scraper_engine.open_browser_session = _e2e_open_browser_session


@app.post("/__e2e__/reset", include_in_schema=False)
async def e2e_reset():
    history_store.clear_history()
    app.state.limiter.reset()
    return {"ok": True}


if __name__ == "__main__":
    try:
        uvicorn.run(app, host="127.0.0.1", port=8001, log_level="warning")
    finally:
        TMP_DB_DIR.cleanup()
