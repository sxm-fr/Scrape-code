import time
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi.testclient import TestClient

from app.main import app


def _sample_result() -> dict:
    return {
        "url": "https://books.toscrape.com/",
        "status_code": 200,
        "pages_scraped": 1,
        "title": "Books",
        "description": None,
        "headings": {"h1": [], "h2": [], "h3": []},
        "links": [],
        "total_links": 0,
        "images": [],
        "items": [],
        "custom_items": [],
        "custom_fields": {},
        "warnings": [],
    }


def _post_extract(client: TestClient):
    return client.post(
        "/api/v1/scraper/extract",
        json={"url": "https://books.toscrape.com/", "render_js": False},
    )


def test_first_10_requests_accepted_and_11th_returns_429():
    with (
        patch("app.routes.scraper.scrape_website", new=AsyncMock(return_value=_sample_result())),
        patch("app.routes.scraper.history_store.save_history_entry", MagicMock(return_value=1)),
        TestClient(app) as client,
    ):
        responses = [_post_extract(client) for _ in range(10)]
        assert all(r.status_code == 200 for r in responses)

        eleventh = _post_extract(client)

    assert eleventh.status_code == 429
    assert eleventh.json() == {"error": "Rate limit exceeded: 10 per 1 minute"}


def test_rate_limit_resets_after_time_window(monkeypatch):
    clock = {"now": time.time()}
    monkeypatch.setattr("limits.storage.memory.time.time", lambda: clock["now"])

    with (
        patch("app.routes.scraper.scrape_website", new=AsyncMock(return_value=_sample_result())),
        patch("app.routes.scraper.history_store.save_history_entry", MagicMock(return_value=1)),
        TestClient(app) as client,
    ):
        for _ in range(10):
            assert _post_extract(client).status_code == 200
        assert _post_extract(client).status_code == 429

        # Advance clock past the 60-second window
        clock["now"] += 61.0
        after_reset = _post_extract(client)

    assert after_reset.status_code == 200


def test_different_client_ips_have_independent_limits():
    with (
        patch("app.routes.scraper.scrape_website", new=AsyncMock(return_value=_sample_result())),
        patch("app.routes.scraper.history_store.save_history_entry", MagicMock(return_value=1)),
        TestClient(app, client=("198.51.100.10", 50000)) as client_a,
        TestClient(app, client=("198.51.100.20", 50001)) as client_b,
    ):
        for _ in range(10):
            assert _post_extract(client_a).status_code == 200
        assert _post_extract(client_a).status_code == 429

        # Second IP still has its full 10-request quota
        assert _post_extract(client_b).status_code == 200


def test_rate_limit_state_does_not_leak_between_tests():
    with (
        patch("app.routes.scraper.scrape_website", new=AsyncMock(return_value=_sample_result())),
        patch("app.routes.scraper.history_store.save_history_entry", MagicMock(return_value=1)),
        TestClient(app) as client,
    ):
        assert _post_extract(client).status_code == 200
