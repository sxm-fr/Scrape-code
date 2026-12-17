import asyncio
from unittest.mock import patch

import pytest
from bs4 import BeautifulSoup

from app.services.extractor import (
    InvalidSelectorError,
    add_warning,
    extract_custom_fields,
    extract_items,
    extract_standard_data,
)
from app.services.scraper_engine import scrape_website


def test_extract_items_handles_title_rating_and_relative_urls():
    html = """
    <article class="product_pod">
      <h3><a href="catalogue/book-1/index.html" title="A Light in the Attic">A Light in...</a></h3>
      <p class="price_color">£51.77</p>
      <p class="star-rating Three"></p>
      <img src="../media/cover.jpg" alt="Cover" />
    </article>
    """
    soup = BeautifulSoup(html, "html.parser")
    warnings: list[str] = []

    items = extract_items(
        soup,
        "article.product_pod",
        {
            "title": "h3 a",
            "rating": ".star-rating",
            "price": ".price_color",
            "link": "h3 a @href",
            "cover": "img @src",
            "missing": ".does-not-exist",
        },
        "https://books.toscrape.com/catalogue/",
        warnings,
    )

    assert len(items) == 1
    assert items[0]["title"] == "A Light in the Attic"
    assert items[0]["rating"] == "Three"
    assert items[0]["price"] == "£51.77"
    assert items[0]["link"] == "https://books.toscrape.com/catalogue/catalogue/book-1/index.html"
    assert items[0]["cover"] == "https://books.toscrape.com/media/cover.jpg"
    assert items[0]["missing"] is None


def test_invalid_css_selector_raises_error():
    soup = BeautifulSoup("<div><p>hi</p></div>", "html.parser")
    with pytest.raises(InvalidSelectorError):
        extract_custom_fields(soup, {"bad": "div[unclosed"}, "https://example.com/", [])


def test_per_page_extraction_and_warning_limits():
    big_text = "X" * 10_500
    html = (
        "<html><head><title>T</title></head><body>"
        + "".join(f"<h1>H{i}</h1>" for i in range(120))
        + "".join(f"<a href='/p{i}'>L{i}</a>" for i in range(520))
        + "".join(f"<img src='/i{i}.png' alt='A{i}'/>" for i in range(270))
        + "".join(
            f"<article class='pod'><p>{big_text if i == 0 else i}</p></article>"
            for i in range(520)
        )
        + "</body></html>"
    )
    soup = BeautifulSoup(html, "html.parser")
    warnings: list[str] = []

    std = extract_standard_data(soup, "https://example.com/", warnings)
    assert len(std["headings"]["h1"]) == 100
    assert len(std["links"]) == 500
    assert len(std["images"]) == 250

    items = extract_items(soup, "article.pod", {"body": "p"}, "https://example.com/", warnings)
    assert len(items) == 500
    assert len(items[0]["body"]) == 10_000
    assert any("limited to 500 per page" in w for w in warnings)
    assert any("truncated to 10000 characters" in w for w in warnings)

    capped_warnings: list[str] = []
    for i in range(150):
        add_warning(capped_warnings, f"Warning #{i}")
    assert len(capped_warnings) == 100
    assert "limit of 100 reached" in capped_warnings[-1]


def test_pagination_collects_multiple_pages_and_stops_on_loop():
    pages = {
        "https://example.com/p1": (
            "<html><body><article class='pod'><h3>One</h3></article>"
            "<li class='next'><a href='/p2'>next</a></li></body></html>"
        ),
        "https://example.com/p2": (
            "<html><body><article class='pod'><h3>Two</h3></article>"
            "<li class='next'><a href='/p1'>back to p1</a></li></body></html>"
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
                "https://example.com/p1",
                "article.pod",
                {"title": "h3"},
                next_page_selector="li.next a",
                max_pages=5,
            )
        )

    assert result["pages_scraped"] == 2
    assert result["custom_items"] == [{"title": "One"}, {"title": "Two"}]
    assert any("already visited" in w for w in result["warnings"])
