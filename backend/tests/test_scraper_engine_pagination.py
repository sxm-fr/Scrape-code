import asyncio
from unittest.mock import patch

from app.core.config import MAX_PAGINATION_PAGES
from app.services.scraper_engine import scrape_website


def make_html(page_number: int, next_url: str | None = None, product_name: str | None = None) -> str:
    next_link = f'<a class="next" href="{next_url}">Next</a>' if next_url else ""
    label = product_name or f"Product {page_number}"
    return f"""
    <html>
        <head><title>Page {page_number}</title></head>
        <body>
            <h1>Heading {page_number}</h1>
            <div class="product">
                <span class="name">{label}</span>
            </div>
            {next_link}
        </body>
    </html>
    """


def test_pagination_scrapes_multiple_pages():
    pages = {
        "https://example.com/page1": (make_html(1, "/page2"), "https://example.com/page1", 200),
        "https://example.com/page2": (make_html(2, "/page3"), "https://example.com/page2", 200),
        "https://example.com/page3": (make_html(3, None), "https://example.com/page3", 200),
    }

    async def mock_fetch(client, url):
        return pages[url]

    with (
        patch("app.services.scraper_engine.validate_public_url", side_effect=lambda u: u),
        patch("app.services.scraper_engine._fetch_safe_html", side_effect=mock_fetch),
    ):
        result = asyncio.run(
            scrape_website(
                "https://example.com/page1",
                "div.product",
                {"name": "span.name"},
                next_page_selector="a.next",
                max_pages=5,
            )
        )

    assert result["pages_scraped"] == 3
    assert result["title"] == "Page 1"
    assert result["headings"]["h1"] == ["Heading 1", "Heading 2", "Heading 3"]
    assert result["custom_items"] == [
        {"name": "Product 1"},
        {"name": "Product 2"},
        {"name": "Product 3"},
    ]


def test_pagination_stops_when_next_link_is_missing():
    pages = {
        "https://example.com/page1": (make_html(1, "/page2"), "https://example.com/page1", 200),
        "https://example.com/page2": (make_html(2, None), "https://example.com/page2", 200),
    }

    async def mock_fetch(client, url):
        return pages[url]

    with (
        patch("app.services.scraper_engine.validate_public_url", side_effect=lambda u: u),
        patch("app.services.scraper_engine._fetch_safe_html", side_effect=mock_fetch),
    ):
        result = asyncio.run(
            scrape_website(
                "https://example.com/page1",
                "div.product",
                {"name": "span.name"},
                next_page_selector="a.next",
                max_pages=5,
            )
        )

    assert result["pages_scraped"] == 2
    assert any("Pagination stopped: no element matched" in w for w in result["warnings"])


def test_pagination_stops_on_visited_url_loop():
    pages = {
        "https://example.com/page1": (make_html(1, "/page2"), "https://example.com/page1", 200),
        "https://example.com/page2": (make_html(2, "/page1"), "https://example.com/page2", 200),
    }

    async def mock_fetch(client, url):
        return pages[url]

    with (
        patch("app.services.scraper_engine.validate_public_url", side_effect=lambda u: u),
        patch("app.services.scraper_engine._fetch_safe_html", side_effect=mock_fetch),
    ):
        result = asyncio.run(
            scrape_website(
                "https://example.com/page1",
                "div.product",
                {"name": "span.name"},
                next_page_selector="a.next",
                max_pages=5,
            )
        )

    assert result["pages_scraped"] == 2
    assert any("already visited" in w for w in result["warnings"])


def test_pagination_respects_max_pagination_pages_cap():
    pages = {
        f"https://example.com/page{i}": (
            make_html(i, f"/page{i + 1}"),
            f"https://example.com/page{i}",
            200,
        )
        for i in range(1, MAX_PAGINATION_PAGES + 5)
    }

    async def mock_fetch(client, url):
        return pages[url]

    with (
        patch("app.services.scraper_engine.validate_public_url", side_effect=lambda u: u),
        patch("app.services.scraper_engine._fetch_safe_html", side_effect=mock_fetch),
    ):
        result = asyncio.run(
            scrape_website(
                "https://example.com/page1",
                "div.product",
                {"name": "span.name"},
                next_page_selector="a.next",
                max_pages=MAX_PAGINATION_PAGES + 5,
            )
        )

    assert result["pages_scraped"] == MAX_PAGINATION_PAGES
    assert len(result["custom_items"]) == MAX_PAGINATION_PAGES


def test_pagination_preserves_duplicate_items_across_pages():
    pages = {
        "https://example.com/page1": (
            make_html(1, "/page2", product_name="Duplicate Item"),
            "https://example.com/page1",
            200,
        ),
        "https://example.com/page2": (
            make_html(2, None, product_name="Duplicate Item"),
            "https://example.com/page2",
            200,
        ),
    }

    async def mock_fetch(client, url):
        return pages[url]

    with (
        patch("app.services.scraper_engine.validate_public_url", side_effect=lambda u: u),
        patch("app.services.scraper_engine._fetch_safe_html", side_effect=mock_fetch),
    ):
        result = asyncio.run(
            scrape_website(
                "https://example.com/page1",
                "div.product",
                {"name": "span.name"},
                next_page_selector="a.next",
                max_pages=2,
            )
        )

    assert result["custom_items"] == [
        {"name": "Duplicate Item"},
        {"name": "Duplicate Item"},
    ]
