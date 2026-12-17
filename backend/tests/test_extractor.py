import pytest
from bs4 import BeautifulSoup

from app.services.extractor import (
    InvalidSelectorError,
    extract_custom_fields,
    extract_items,
    extract_next_page_url,
    extract_standard_data,
)


def test_invalid_item_selector_raises_controlled_error():
    soup = BeautifulSoup("<html></html>", "html.parser")
    with pytest.raises(InvalidSelectorError):
        extract_items(soup, "div[", {}, "https://example.com")


def test_empty_item_selector_result_returns_empty_list():
    soup = BeautifulSoup("<html><body><p>Nothing</p></body></html>", "html.parser")
    warnings: list[str] = []
    result = extract_items(
        soup, ".product", {"name": ".name"}, "https://example.com", warnings
    )
    assert result == []
    assert any("No containers matched" in warning for warning in warnings)


def test_relative_next_page_url_is_resolved():
    soup = BeautifulSoup(
        '<a class="next" href="../page2.html">Next</a>', "html.parser"
    )
    warnings: list[str] = []
    next_url = extract_next_page_url(
        soup,
        "a.next",
        "https://books.toscrape.com/catalogue/sub/index.html",
        warnings,
    )
    assert next_url == "https://books.toscrape.com/catalogue/page2.html"
    assert warnings == []


def test_missing_next_page_element_adds_warning():
    soup = BeautifulSoup("<html><body><p>End</p></body></html>", "html.parser")
    warnings: list[str] = []
    assert extract_next_page_url(soup, "li.next a", "https://example.com/", warnings) is None
    assert any("Pagination stopped" in w for w in warnings)


def test_invalid_field_selector_raises_controlled_error():
    soup = BeautifulSoup("<div><span>Text</span></div>", "html.parser")
    with pytest.raises(InvalidSelectorError):
        extract_custom_fields(soup, {"title": "span[invalid"}, "https://example.com/", [])


def test_extract_custom_fields_with_attributes_and_missing_elements():
    soup = BeautifulSoup(
        '<div><a class="item" href="/docs/guide">Guide</a></div>',
        "html.parser",
    )
    warnings: list[str] = []
    data = extract_custom_fields(
        soup,
        {"link": "a.item @href", "missing": ".absent"},
        "https://example.com/start/",
        warnings,
    )
    assert data["link"] == ["https://example.com/docs/guide"]
    assert data["missing"] == []
    assert any("No elements matched selector '.absent'" in w for w in warnings)


def test_extract_standard_data_resolves_relative_links_and_images():
    soup = BeautifulSoup(
        """
        <html>
          <head>
            <title>Test Title</title>
            <meta name="description" content="Test Desc" />
          </head>
          <body>
            <h1>Main Heading</h1>
            <a href="/about">About</a>
            <img src="images/pic.png" alt="Pic" />
          </body>
        </html>
        """,
        "html.parser",
    )
    data = extract_standard_data(soup, "https://example.com/blog/post.html", [])
    assert data["title"] == "Test Title"
    assert data["description"] == "Test Desc"
    assert data["headings"]["h1"] == ["Main Heading"]
    assert data["links"] == [{"text": "About", "url": "https://example.com/about"}]
    assert data["images"] == [{"alt": "Pic", "url": "https://example.com/blog/images/pic.png"}]
