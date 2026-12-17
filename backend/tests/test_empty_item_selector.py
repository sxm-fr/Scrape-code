from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app


def test_empty_item_selector_returns_empty_items():
    mock_html = """<html>
        <head><title>Empty Test Page</title></head>
        <body>
            <h1>Welcome</h1>
            <p>No products available.</p>
        </body>
    </html>"""

    async def mock_fetch(*args, **kwargs):
        return mock_html, "https://books.toscrape.com/", 200

    with (
        patch(
            "app.services.scraper_engine.validate_public_url",
            side_effect=lambda url: url,
        ),
        patch(
            "app.services.scraper_engine._fetch_safe_html",
            side_effect=mock_fetch,
        ),
        patch("app.routes.scraper.history_store.save_history_entry", return_value=1),
    ):
        with TestClient(app) as client:
            response = client.post(
                "/api/v1/scraper/extract",
                json={
                    "url": "https://books.toscrape.com/",
                    "item_selector": "article.product_pod",
                    "fields": {
                        "title": "h3 a",
                        "price": ".price_color",
                    },
                },
            )

    assert response.status_code == 200
    body = response.json()
    assert body["data"]["title"] == "Empty Test Page"
    assert body["data"]["custom_items"] == []
    assert any("No containers matched" in w for w in body["data"]["warnings"])
