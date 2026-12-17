from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest
from fastapi.testclient import TestClient

from app.core.config import MAX_PAGINATION_PAGES
from app.core.exceptions import ResponseTooLargeError, UnsupportedContentTypeError
from app.main import app
from app.services.dynamic_renderer import DynamicRenderUnavailableError
from app.services.extractor import InvalidSelectorError
from app.utils.security import UnsafeUrlError


def _sample_scrape_result() -> dict:
    return {
        "url": "https://books.toscrape.com/",
        "status_code": 200,
        "pages_scraped": 1,
        "title": "All products | Books to Scrape",
        "description": "Book catalog",
        "headings": {"h1": ["All products"], "h2": [], "h3": []},
        "links": [{"text": "Home", "url": "https://books.toscrape.com/index.html"}],
        "total_links": 1,
        "images": [{"alt": "Book", "url": "https://books.toscrape.com/cover.jpg"}],
        "items": [{"title": "A Light in the Attic", "price": "£51.77"}],
        "custom_items": [{"title": "A Light in the Attic", "price": "£51.77"}],
        "custom_fields": {},
        "warnings": [],
    }


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"url": "not-a-valid-url"},
        {"url": "ftp://example.com/"},
        {"url": "https://books.toscrape.com/", "unknown_field": "unexpected"},
    ],
)
def test_request_validation_rejects_invalid_payloads(payload: dict):
    with TestClient(app) as client:
        response = client.post("/api/v1/scraper/extract", json=payload)
    assert response.status_code == 422


@pytest.mark.parametrize(
    "payload",
    [
        {"url": "https://books.toscrape.com/", "max_pages": 0},
        {"url": "https://books.toscrape.com/", "max_pages": MAX_PAGINATION_PAGES + 1},
        {"url": "https://books.toscrape.com/", "item_selector": "article", "fields": {}},
        {"url": "https://books.toscrape.com/", "item_selector": "a" * 513, "fields": {"t": "h1"}},
        {"url": "https://books.toscrape.com/", "next_page_selector": "a" * 513},
        {
            "url": "https://books.toscrape.com/",
            "item_selector": "article",
            "fields": {f"field_{i}": "p" for i in range(26)},
        },
        {
            "url": "https://books.toscrape.com/",
            "item_selector": "article",
            "fields": {"x" * 65: "p"},
        },
    ],
)
def test_schema_constraints_reject_oversized_or_out_of_bounds_inputs(payload: dict):
    with TestClient(app) as client:
        response = client.post("/api/v1/scraper/extract", json=payload)
    assert response.status_code == 422


@pytest.mark.parametrize(
    "payload",
    [
        {"url": "https://books.toscrape.com/", "item_selector": "article.product_pod"},
        {"url": "https://books.toscrape.com/", "fields": {"title": "h3 a"}},
    ],
)
def test_selector_pairing_requires_both_item_selector_and_fields(payload: dict):
    with TestClient(app) as client:
        response = client.post("/api/v1/scraper/extract", json=payload)
    assert response.status_code == 400
    assert response.json()["detail"] == "Provide both item_selector and fields."


def test_success_path_returns_200_and_saves_history():
    expected = _sample_scrape_result()
    save_mock = MagicMock(return_value=1)

    with (
        patch("app.routes.scraper.scrape_website", new=AsyncMock(return_value=expected)),
        patch("app.routes.scraper.history_store.save_history_entry", save_mock),
        TestClient(app) as client,
    ):
        response = client.post(
            "/api/v1/scraper/extract",
            json={
                "url": "https://books.toscrape.com/",
                "item_selector": "article.product_pod",
                "fields": {"title": "h3 a", "price": ".price_color"},
                "render_js": False,
            },
        )

    assert response.status_code == 200
    body = response.json()
    assert body["success"] is True
    assert body["data"] == expected
    save_mock.assert_called_once_with(expected, render_js=False)


@pytest.mark.parametrize(
    ("exc", "expected_status", "detail_fragment"),
    [
        (UnsafeUrlError("Blocked internal target"), 400, "Blocked internal target"),
        (InvalidSelectorError("Invalid CSS selector"), 400, "Invalid CSS selector"),
        (ResponseTooLargeError("Response exceeded 2 MB"), 413, "exceeded"),
        (UnsupportedContentTypeError("Unsupported Content-Type"), 415, "Unsupported Content-Type"),
        (DynamicRenderUnavailableError("Playwright missing"), 501, "Playwright missing"),
        (httpx.ReadTimeout("timed out"), 504, "timed out"),
        (TimeoutError("Playwright timed out"), 504, "timed out"),
        (httpx.ConnectError("connection refused"), 502, "Website request failed"),
    ],
)
def test_error_mapping_and_history_not_saved_on_failure(
    exc: Exception, expected_status: int, detail_fragment: str
):
    save_mock = MagicMock()

    with (
        patch("app.routes.scraper.scrape_website", new=AsyncMock(side_effect=exc)),
        patch("app.routes.scraper.history_store.save_history_entry", save_mock),
        TestClient(app) as client,
    ):
        response = client.post(
            "/api/v1/scraper/extract",
            json={"url": "https://books.toscrape.com/", "render_js": False},
        )

    assert response.status_code == expected_status
    assert detail_fragment.lower() in response.json()["detail"].lower()
    save_mock.assert_not_called()
