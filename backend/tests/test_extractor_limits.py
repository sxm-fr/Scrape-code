from bs4 import BeautifulSoup

from app.core.config import (
    MAX_EXTRACTED_VALUE_LENGTH,
    MAX_FIELD_VALUES_PER_PAGE,
    MAX_HEADINGS_PER_TYPE,
    MAX_IMAGES_PER_PAGE,
    MAX_ITEMS_PER_PAGE,
    MAX_LINKS_PER_PAGE,
    MAX_WARNINGS_PER_SCRAPE,
)
from app.services.extractor import (
    add_warning,
    extract_custom_fields,
    extract_items,
    extract_standard_data,
)


def test_items_per_page_limit():
    html = "".join(
        f'<div class="item"><span>Item {i}</span></div>'
        for i in range(MAX_ITEMS_PER_PAGE + 25)
    )
    soup = BeautifulSoup(html, "html.parser")
    warnings: list[str] = []

    items = extract_items(soup, "div.item", {"name": "span"}, "https://example.com/", warnings)

    assert len(items) == MAX_ITEMS_PER_PAGE
    assert any(f"limited to {MAX_ITEMS_PER_PAGE} per page" in w for w in warnings)


def test_field_values_per_page_limit():
    html = "".join(
        f'<span class="tag">Tag {i}</span>'
        for i in range(MAX_FIELD_VALUES_PER_PAGE + 30)
    )
    soup = BeautifulSoup(html, "html.parser")
    warnings: list[str] = []

    data = extract_custom_fields(soup, {"tags": "span.tag"}, "https://example.com/", warnings)

    assert len(data["tags"]) == MAX_FIELD_VALUES_PER_PAGE
    assert any(f"limited to {MAX_FIELD_VALUES_PER_PAGE} per page" in w for w in warnings)


def test_headings_per_page_limit():
    html = (
        "".join(f"<h1>H1-{i}</h1>" for i in range(MAX_HEADINGS_PER_TYPE + 15))
        + "".join(f"<h2>H2-{i}</h2>" for i in range(MAX_HEADINGS_PER_TYPE + 10))
        + "".join(f"<h3>H3-{i}</h3>" for i in range(MAX_HEADINGS_PER_TYPE + 5))
    )
    soup = BeautifulSoup(html, "html.parser")
    warnings: list[str] = []

    data = extract_standard_data(soup, "https://example.com/", warnings)

    assert len(data["headings"]["h1"]) == MAX_HEADINGS_PER_TYPE
    assert len(data["headings"]["h2"]) == MAX_HEADINGS_PER_TYPE
    assert len(data["headings"]["h3"]) == MAX_HEADINGS_PER_TYPE
    assert any("<h1>" in w for w in warnings)
    assert any("<h2>" in w for w in warnings)
    assert any("<h3>" in w for w in warnings)


def test_links_per_page_limit():
    html = "".join(
        f'<a href="/page/{i}">Link {i}</a>'
        for i in range(MAX_LINKS_PER_PAGE + 40)
    )
    soup = BeautifulSoup(html, "html.parser")
    warnings: list[str] = []

    data = extract_standard_data(soup, "https://example.com/", warnings)

    assert len(data["links"]) == MAX_LINKS_PER_PAGE
    assert any(f"limited to {MAX_LINKS_PER_PAGE} links" in w for w in warnings)


def test_images_per_page_limit():
    html = "".join(
        f'<img src="/img/{i}.png" alt="Img {i}" />'
        for i in range(MAX_IMAGES_PER_PAGE + 20)
    )
    soup = BeautifulSoup(html, "html.parser")
    warnings: list[str] = []

    data = extract_standard_data(soup, "https://example.com/", warnings)

    assert len(data["images"]) == MAX_IMAGES_PER_PAGE
    assert any(f"limited to {MAX_IMAGES_PER_PAGE} images" in w for w in warnings)


def test_extracted_value_length_limit():
    oversized = "Z" * (MAX_EXTRACTED_VALUE_LENGTH + 500)
    soup = BeautifulSoup(
        f"<html><head><title>{oversized}</title></head>"
        f"<body><div class='card'><p>{oversized}</p></div></body></html>",
        "html.parser",
    )
    warnings: list[str] = []

    std = extract_standard_data(soup, "https://example.com/", warnings)
    items = extract_items(soup, "div.card", {"desc": "p"}, "https://example.com/", warnings)

    assert len(std["title"]) == MAX_EXTRACTED_VALUE_LENGTH
    assert len(items[0]["desc"]) == MAX_EXTRACTED_VALUE_LENGTH
    assert any(f"truncated to {MAX_EXTRACTED_VALUE_LENGTH} characters" in w for w in warnings)


def test_warning_count_limit_and_deduplication():
    warnings: list[str] = []
    add_warning(warnings, "Duplicate warning")
    add_warning(warnings, "Duplicate warning")
    assert len(warnings) == 1

    for i in range(MAX_WARNINGS_PER_SCRAPE + 40):
        add_warning(warnings, f"Unique warning {i}")

    assert len(warnings) == MAX_WARNINGS_PER_SCRAPE
    assert f"limit of {MAX_WARNINGS_PER_SCRAPE} reached" in warnings[-1]
