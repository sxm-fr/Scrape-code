from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.main import app
from app.schemas.scraper import ScrapeRequest
from app.services import history_store


@pytest.fixture()
def isolated_history_db(tmp_path, monkeypatch):
    db_path = tmp_path / "test_history.db"
    monkeypatch.setattr(history_store, "HISTORY_DB_PATH", db_path)
    app.state.limiter.reset()
    return db_path


def test_export_csv_standard_nested_and_empty():
    with TestClient(app) as client:
        r_std = client.post(
            "/api/v1/export/csv",
            json={
                "filename": "books-export",
                "records": [
                    {"title": "Book A", "price": "£51.77"},
                    {"title": "Book B", "rating": "Three"},
                ],
            },
        )
        assert r_std.status_code == 200
        assert 'filename="books-export.csv"' in r_std.headers["content-disposition"]
        assert r_std.text.lstrip("\ufeff").splitlines() == [
            "title,price,rating",
            "Book A,£51.77,",
            "Book B,,Three",
        ]

        r_nested = client.post(
            "/api/v1/export/csv",
            json={
                "filename": "nested-test",
                "records": [
                    {"title": "Book A", "tags": ["fiction", "drama"]},
                    {"title": "Book B", "metadata": {"rating": 5}},
                ],
            },
        )
        assert r_nested.status_code == 200
        nested_lines = r_nested.text.lstrip("\ufeff").splitlines()
        assert nested_lines[0] == "title,tags,metadata"
        assert '"[""fiction"", ""drama""]"' in nested_lines[1]
        assert '"{""rating"": 5}"' in nested_lines[2]

        r_empty = client.post(
            "/api/v1/export/csv",
            json={"filename": "empty-fields", "records": [{}, {}]},
        )
        assert r_empty.status_code == 200
        assert r_empty.text == "\ufeff"


def test_export_json_preserves_unicode_and_headers():
    payload = {
        "filename": "unicode-test",
        "records": [
            {
                "title": "A Light in the Attic",
                "price": "£51.77",
                "author": "José",
                "tags": ["fiction", "drama"],
                "metadata": {"rating": 5},
            }
        ],
    }
    with TestClient(app) as client:
        response = client.post("/api/v1/export/json", json=payload)

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/json")
    assert 'filename="unicode-test.json"' in response.headers["content-disposition"]
    assert "José" in response.text
    assert "£51.77" in response.text
    assert response.json() == payload["records"]


def test_history_crud_and_entry_id_validation(isolated_history_db):
    mock_html = "<html><head><title>T</title></head><body><article class='pod'><h3>A</h3></article></body></html>"

    async def mock_fetch(*args, **kwargs):
        return mock_html, "https://books.toscrape.com/", 200

    with (
        patch("app.services.scraper_engine.validate_public_url", side_effect=lambda u: u),
        patch("app.services.scraper_engine._fetch_safe_html", side_effect=mock_fetch),
        TestClient(app) as client,
    ):
        r_extract = client.post(
            "/api/v1/scraper/extract",
            json={
                "url": "https://books.toscrape.com/",
                "item_selector": "article.pod",
                "fields": {"title": "h3"},
            },
        )
        assert r_extract.status_code == 200

        r_list = client.get("/api/v1/history")
        assert r_list.status_code == 200
        assert r_list.json()["count"] == 1
        entry_id = r_list.json()["items"][0]["id"]

        assert client.get(f"/api/v1/history/{entry_id}").status_code == 200
        assert client.get("/api/v1/history/0").status_code == 422
        assert client.get("/api/v1/history/-1").status_code == 422
        assert client.delete("/api/v1/history/0").status_code == 422

        r_del = client.delete(f"/api/v1/history/{entry_id}")
        assert r_del.status_code == 200 and r_del.json() == {"success": True, "deleted": 1}
        assert client.get(f"/api/v1/history/{entry_id}").status_code == 404


def test_rate_limit_enforces_10_per_minute(isolated_history_db):
    with TestClient(app) as client:
        statuses = [
            client.post(
                "/api/v1/scraper/extract",
                json={"url": "http://127.0.0.1/", "render_js": False},
            ).status_code
            for _ in range(11)
        ]
    assert statuses[:10] == [400] * 10
    assert statuses[10] == 429


def test_request_body_limit_middleware_rejects_oversized_payload():
    with TestClient(app) as client:
        r = client.post(
            "/api/v1/scraper/extract",
            json={"url": "https://example.com/", "item_selector": "a" * (260 * 1024)},
        )
    assert r.status_code == 413


def test_scrape_request_schema_constraints():
    for bad in (
        {"url": "https://example.com/", "item_selector": "a" * 513},
        {"url": "https://example.com/", "item_selector": "div", "fields": {f"f{i}": "p" for i in range(26)}},
        {"url": "https://example.com/", "item_selector": "div", "fields": {"a" * 65: "p"}},
        {"url": "https://example.com/", "item_selector": "   ", "fields": {"a": "p"}},
        {"url": "https://example.com/", "unexpected": True},
    ):
        with pytest.raises(ValidationError):
            ScrapeRequest(**bad)
