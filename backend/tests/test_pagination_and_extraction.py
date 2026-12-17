import asyncio
from unittest.mock import patch

import pytest
from bs4 import BeautifulSoup
from fastapi.testclient import TestClient

from app.core.config import MAX_PAGINATION_PAGES
from app.main import app
from app.services.extractor import (
    InvalidSelectorError,
    extract_custom_fields,
    extract_items,
    extract_next_page_url,
    extract_standard_data,
)
from app.services.scraper_engine import scrape_website


def test_relative_next_page_url_resolves_against_current_page():
    soup = BeautifulSoup(
        '<li class="next"><a href="page-2.html">Next</a></li>',
        "html.parser",
    )
    warnings: list[str] = []
    resolved = extract_next_page_url(
        soup,
        "li.next a",
        "https://books.toscrape.com/catalogue/category/books_1/index.html",
        warnings,
    )
    assert resolved == "https://books.toscrape.com/catalogue/category/books_1/page-2.html"
    assert warnings == []


def test_missing_next_page_element_or_href_ends_pagination_gracefully():
    pages = {
        "https://books.toscrape.com/p1": (
            "<html><body><article class='pod'><h3>Book 1</h3></article>"
            "<li class='next'><span>No link here</span></li></body></html>"
        ),
    }

    async def mock_fetch(client, url):
        return pages[url], url, 200

    with (
        patch("app.services.scraper_engine.validate_public_url", side_effect=lambda u: u),
        patch("app.services.scraper_engine._fetch_safe_html", side_effect=mock_fetch),
    ):
        result = asyncio.run(
            scrape_website(
                "https://books.toscrape.com/p1",
                "article.pod",
                {"title": "h3"},
                next_page_selector="li.next a",
                max_pages=3,
            )
        )

    assert result["pages_scraped"] == 1
    assert result["custom_items"] == [{"title": "Book 1"}]
    assert any("Pagination stopped" in w for w in result["warnings"])

    # Element exists but lacks href
    warnings_no_href: list[str] = []
    soup_no_href = BeautifulSoup('<li class="next"><a>Next</a></li>', "html.parser")
    assert extract_next_page_url(soup_no_href, "li.next a", "https://example.com/", warnings_no_href) is None
    assert any("has no href attribute" in w for w in warnings_no_href)


def test_malformed_next_page_selector_raises_controlled_error_and_returns_400():
    soup = BeautifulSoup("<html><body></body></html>", "html.parser")
    with pytest.raises(InvalidSelectorError):
        extract_next_page_url(soup, "li.next[unclosed", "https://example.com/", [])

    html = "<html><body><article class='pod'><h3>Book</h3></article></body></html>"

    async def mock_fetch(client, url):
        return html, url, 200

    with (
        patch("app.services.scraper_engine.validate_public_url", side_effect=lambda u: u),
        patch("app.services.scraper_engine._fetch_safe_html", side_effect=mock_fetch),
        TestClient(app) as client,
    ):
        response = client.post(
            "/api/v1/scraper/extract",
            json={
                "url": "https://books.toscrape.com/",
                "item_selector": "article.pod",
                "fields": {"title": "h3"},
                "next_page_selector": "li.next[unclosed",
                "max_pages": 2,
            },
        )

    assert response.status_code == 400
    assert "Invalid CSS selector" in response.json()["detail"]


def test_duplicate_items_across_pages_are_preserved():
    pages = {
        "https://books.toscrape.com/p1": (
            "<html><body><article class='pod'><h3>Shared Book</h3></article>"
            "<li class='next'><a href='/p2'>next</a></li></body></html>"
        ),
        "https://books.toscrape.com/p2": (
            "<html><body><article class='pod'><h3>Shared Book</h3></article></body></html>"
        ),
    }

    async def mock_fetch(client, url):
        return pages[url], url, 200

    with (
        patch("app.services.scraper_engine.validate_public_url", side_effect=lambda u: u),
        patch("app.services.scraper_engine._fetch_safe_html", side_effect=mock_fetch),
    ):
        result = asyncio.run(
            scrape_website(
                "https://books.toscrape.com/p1",
                "article.pod",
                {"title": "h3"},
                next_page_selector="li.next a",
                max_pages=2,
            )
        )

    assert result["pages_scraped"] == 2
    assert result["custom_items"] == [
        {"title": "Shared Book"},
        {"title": "Shared Book"},
    ]


def test_empty_item_selector_result_returns_empty_without_crashing():
    soup = BeautifulSoup("<html><body><p>Nothing here</p></body></html>", "html.parser")
    warnings: list[str] = []
    items = extract_items(
        soup,
        "article.product_pod",
        {"title": "h3 a"},
        "https://books.toscrape.com/",
        warnings,
    )
    assert items == []
    assert any("No containers matched" in w for w in warnings)


def test_pagination_clamps_to_max_pagination_pages():
    pages = {
        f"https://books.toscrape.com/p{i}": (
            f"<html><body><article class='pod'><h3>Book {i}</h3></article>"
            f"<li class='next'><a href='/p{i + 1}'>next</a></li></body></html>"
        )
        for i in range(1, MAX_PAGINATION_PAGES + 5)
    }

    async def mock_fetch(client, url):
        return pages[url], url, 200

    with (
        patch("app.services.scraper_engine.validate_public_url", side_effect=lambda u: u),
        patch("app.services.scraper_engine._fetch_safe_html", side_effect=mock_fetch),
    ):
        result = asyncio.run(
            scrape_website(
                "https://books.toscrape.com/p1",
                "article.pod",
                {"title": "h3"},
                next_page_selector="li.next a",
                max_pages=MAX_PAGINATION_PAGES + 4,
            )
        )

    assert result["pages_scraped"] == MAX_PAGINATION_PAGES
    assert len(result["custom_items"]) == MAX_PAGINATION_PAGES


def test_invalid_field_selector_raises_controlled_error():
    soup = BeautifulSoup("<div><p>hi</p></div>", "html.parser")
    with pytest.raises(InvalidSelectorError):
        extract_custom_fields(soup, {"bad": "div >> p"}, "https://example.com/", [])

    with pytest.raises(InvalidSelectorError):
        extract_custom_fields(soup, {"bad_attr": " @href"}, "https://example.com/", [])


def test_relative_links_and_images_resolve_to_absolute_urls():
    html = """
    <html>
      <body>
        <a href="/catalogue/page-2.html">Root relative</a>
        <a href="../about.html">Parent relative</a>
        <a href="details.html">Current dir relative</a>
        <a href="https://external.example.org/doc">Already absolute</a>
        <img src="../media/book.jpg" alt="Book cover" />
        <img src="/static/logo.png" alt="Logo" />
      </body>
    </html>
    """
    soup = BeautifulSoup(html, "html.parser")
    data = extract_standard_data(
        soup,
        "https://books.toscrape.com/catalogue/index.html",
        [],
    )

    assert [link["url"] for link in data["links"]] == [
        "https://books.toscrape.com/catalogue/page-2.html",
        "https://books.toscrape.com/about.html",
        "https://books.toscrape.com/catalogue/details.html",
        "https://external.example.org/doc",
    ]
    assert [img["url"] for img in data["images"]] == [
        "https://books.toscrape.com/media/book.jpg",
        "https://books.toscrape.com/static/logo.png",
    ]
