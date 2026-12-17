import asyncio
from contextlib import asynccontextmanager
from unittest.mock import patch

from app.services.scraper_engine import scrape_website


def _two_page_fetcher(pages: dict[str, tuple[str, str, int]]):
    async def mock_fetch(client, url):
        return pages[url]

    return mock_fetch


def test_custom_fields_merge_across_pages_and_preserve_first_page_metadata():
    pages = {
        "https://example.com/p1": (
            """
            <html>
              <head>
                <title>First Page Title</title>
                <meta name="description" content="First Page Description" />
              </head>
              <body>
                <span class="tag">python</span>
                <span class="tag">fastapi</span>
                <a class="next" href="/p2">Next</a>
              </body>
            </html>
            """,
            "https://example.com/p1",
            200,
        ),
        "https://example.com/p2": (
            """
            <html>
              <head>
                <title>Second Page Title</title>
                <meta name="description" content="Second Page Description" />
              </head>
              <body>
                <span class="tag">playwright</span>
              </body>
            </html>
            """,
            "https://example.com/p2",
            201,
        ),
    }

    with (
        patch("app.services.scraper_engine.validate_public_url", side_effect=lambda u: u),
        patch("app.services.scraper_engine._fetch_safe_html", side_effect=_two_page_fetcher(pages)),
    ):
        result = asyncio.run(
            scrape_website(
                "https://example.com/p1",
                None,
                {"tags": "span.tag"},
                next_page_selector="a.next",
                max_pages=2,
            )
        )

    assert result["pages_scraped"] == 2
    assert result["url"] == "https://example.com/p1"
    assert result["status_code"] == 200
    assert result["title"] == "First Page Title"
    assert result["description"] == "First Page Description"
    assert result["custom_fields"] == {"tags": ["python", "fastapi", "playwright"]}
    assert result["items"] == []


def test_total_item_cap_across_pages(monkeypatch):
    monkeypatch.setattr("app.services.scraper_engine.MAX_TOTAL_ITEMS", 3)
    pages = {
        "https://example.com/p1": (
            "<html><body><div class='pod'>A</div><div class='pod'>B</div>"
            "<a class='next' href='/p2'>Next</a></body></html>",
            "https://example.com/p1",
            200,
        ),
        "https://example.com/p2": (
            "<html><body><div class='pod'>C</div><div class='pod'>D</div></body></html>",
            "https://example.com/p2",
            200,
        ),
    }

    with (
        patch("app.services.scraper_engine.validate_public_url", side_effect=lambda u: u),
        patch("app.services.scraper_engine._fetch_safe_html", side_effect=_two_page_fetcher(pages)),
    ):
        result = asyncio.run(
            scrape_website(
                "https://example.com/p1",
                "div.pod",
                {"name": "div.pod"},
                next_page_selector="a.next",
                max_pages=2,
            )
        )

    # Note: extract_items runs on container elements; pass inner span or extract text cleanly
    assert len(result["items"]) == 3
    assert len(result["custom_items"]) == 3
    assert any("Total extracted items capped at 3" in w for w in result["warnings"])


def test_total_links_images_and_headings_caps_across_pages(monkeypatch):
    monkeypatch.setattr("app.services.scraper_engine.MAX_TOTAL_LINKS", 3)
    monkeypatch.setattr("app.services.scraper_engine.MAX_TOTAL_IMAGES", 3)
    monkeypatch.setattr("app.services.scraper_engine.MAX_TOTAL_HEADINGS_PER_TYPE", 3)

    page1_html = """
    <html><body>
      <h1>H1-1</h1><h1>H1-2</h1>
      <h2>H2-1</h2><h2>H2-2</h2>
      <h3>H3-1</h3><h3>H3-2</h3>
      <a href="/l1">L1</a><a href="/l2">L2</a>
      <img src="/i1.png" alt="1" /><img src="/i2.png" alt="2" />
      <a class="next" href="/p2">Next</a>
    </body></html>
    """
    page2_html = """
    <html><body>
      <h1>H1-3</h1><h1>H1-4</h1>
      <h2>H2-3</h2><h2>H2-4</h2>
      <h3>H3-3</h3><h3>H3-4</h3>
      <a href="/l3">L3</a><a href="/l4">L4</a>
      <img src="/i3.png" alt="3" /><img src="/i4.png" alt="4" />
    </body></html>
    """
    pages = {
        "https://example.com/p1": (page1_html, "https://example.com/p1", 200),
        "https://example.com/p2": (page2_html, "https://example.com/p2", 200),
    }

    with (
        patch("app.services.scraper_engine.validate_public_url", side_effect=lambda u: u),
        patch("app.services.scraper_engine._fetch_safe_html", side_effect=_two_page_fetcher(pages)),
    ):
        result = asyncio.run(
            scrape_website(
                "https://example.com/p1",
                next_page_selector="a.next",
                max_pages=2,
            )
        )

    assert len(result["links"]) == 3
    assert result["total_links"] == 3
    assert len(result["images"]) == 3
    assert result["headings"]["h1"] == ["H1-1", "H1-2", "H1-3"]
    assert result["headings"]["h2"] == ["H2-1", "H2-2", "H2-3"]
    assert result["headings"]["h3"] == ["H3-1", "H3-2", "H3-3"]
    assert any("Total links capped at 3" in w for w in result["warnings"])
    assert any("Total images capped at 3" in w for w in result["warnings"])
    assert any("Total <h1> headings capped at 3" in w for w in result["warnings"])
    assert any("Total <h2> headings capped at 3" in w for w in result["warnings"])
    assert any("Total <h3> headings capped at 3" in w for w in result["warnings"])


def test_total_custom_field_values_cap_across_pages(monkeypatch):
    monkeypatch.setattr("app.services.scraper_engine.MAX_TOTAL_FIELD_VALUES", 3)
    pages = {
        "https://example.com/p1": (
            "<html><body><span class='t'>1</span><span class='t'>2</span>"
            "<a class='next' href='/p2'>Next</a></body></html>",
            "https://example.com/p1",
            200,
        ),
        "https://example.com/p2": (
            "<html><body><span class='t'>3</span><span class='t'>4</span></body></html>",
            "https://example.com/p2",
            200,
        ),
    }

    with (
        patch("app.services.scraper_engine.validate_public_url", side_effect=lambda u: u),
        patch("app.services.scraper_engine._fetch_safe_html", side_effect=_two_page_fetcher(pages)),
    ):
        result = asyncio.run(
            scrape_website(
                "https://example.com/p1",
                None,
                {"tags": "span.t"},
                next_page_selector="a.next",
                max_pages=2,
            )
        )

    assert result["custom_fields"] == {"tags": ["1", "2", "3"]}
    assert any("Total values for field 'tags' capped at 3" in w for w in result["warnings"])


def test_no_fields_supplied_returns_standard_data_only():
    html = """
    <html>
      <head><title>Only Standard</title></head>
      <body>
        <h1>Welcome</h1>
        <a href="/docs">Docs</a>
        <img src="/logo.png" alt="Logo" />
      </body>
    </html>
    """
    pages = {"https://example.com/": (html, "https://example.com/", 200)}

    with (
        patch("app.services.scraper_engine.validate_public_url", side_effect=lambda u: u),
        patch("app.services.scraper_engine._fetch_safe_html", side_effect=_two_page_fetcher(pages)),
    ):
        result = asyncio.run(scrape_website("https://example.com/"))

    assert result["title"] == "Only Standard"
    assert result["headings"]["h1"] == ["Welcome"]
    assert result["links"] == [{"text": "Docs", "url": "https://example.com/docs"}]
    assert result["images"] == [{"alt": "Logo", "url": "https://example.com/logo.png"}]
    assert result["items"] == []
    assert result["custom_items"] == []
    assert result["custom_fields"] == {}


def test_render_js_true_reuses_browser_session_across_pages():
    pages = {
        "https://example.com/p1": (
            "<html><head><title>JS Page 1</title></head><body>"
            "<div class='card'><span>Item 1</span></div>"
            "<a class='next' href='/p2'>Next</a></body></html>",
            "https://example.com/p1",
            200,
        ),
        "https://example.com/p2": (
            "<html><head><title>JS Page 2</title></head><body>"
            "<div class='card'><span>Item 2</span></div></body></html>",
            "https://example.com/p2",
            200,
        ),
    }
    session_opens = 0
    fetched_urls = []

    class FakeBrowserSession:
        async def fetch_page(self, url: str):
            fetched_urls.append(url)
            return pages[url]

    @asynccontextmanager
    async def fake_open_browser_session():
        nonlocal session_opens
        session_opens += 1
        yield FakeBrowserSession()

    with (
        patch("app.services.scraper_engine.validate_public_url", side_effect=lambda u: u),
        patch("app.services.scraper_engine.open_browser_session", side_effect=fake_open_browser_session),
    ):
        result = asyncio.run(
            scrape_website(
                "https://example.com/p1",
                "div.card",
                {"label": "span"},
                next_page_selector="a.next",
                max_pages=2,
                render_js=True,
            )
        )

    assert session_opens == 1
    assert fetched_urls == ["https://example.com/p1", "https://example.com/p2"]
    assert result["pages_scraped"] == 2
    assert result["title"] == "JS Page 1"
    assert result["custom_items"] == [{"label": "Item 1"}, {"label": "Item 2"}]
