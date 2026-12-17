import asyncio
import sqlite3
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from app.core import config
from app.core.exceptions import DynamicRenderDisabledError
from app.main import app
from app.services import history_store
from app.services.dynamic_renderer import open_browser_session


def _sample_result(url: str = "https://books.toscrape.com/") -> dict:
    return {
        "url": url,
        "status_code": 200,
        "pages_scraped": 1,
        "title": "Sample Page",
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


@pytest.fixture()
def isolated_db(tmp_path, monkeypatch):
    db_path = tmp_path / "hardening_test.db"
    monkeypatch.setattr(history_store, "HISTORY_DB_PATH", db_path)
    history_store._initialized_paths.discard(db_path)
    app.state.limiter.reset()
    return db_path


def test_public_demo_mode_blocks_shared_history_and_skips_persistence(isolated_db, monkeypatch):
    monkeypatch.setattr(config, "PUBLIC_DEMO_MODE", True)

    with (
        patch("app.routes.scraper.scrape_website", new=AsyncMock(return_value=_sample_result())),
        TestClient(app) as client,
    ):
        scrape_res = client.post(
            "/api/v1/scraper/extract",
            json={"url": "https://books.toscrape.com/", "render_js": False},
        )
        assert scrape_res.status_code == 200
        assert scrape_res.json()["success"] is True

        for method, path in (
            ("get", "/api/v1/history"),
            ("get", "/api/v1/history/1"),
            ("delete", "/api/v1/history/1"),
            ("delete", "/api/v1/history"),
        ):
            res = getattr(client, method)(path)
            assert res.status_code == 403
            assert res.json() == {
                "detail": "Shared scrape history is disabled in public demo mode."
            }

        export_res = client.post(
            "/api/v1/export/json",
            json={"filename": "demo", "records": [{"title": "Book A"}]},
        )
        assert export_res.status_code == 200

    # Ensure nothing was stored in SQLite during public demo mode
    assert history_store.list_history(db_path=isolated_db) == []


def test_local_mode_preserves_history_persistence(isolated_db, monkeypatch):
    monkeypatch.setattr(config, "PUBLIC_DEMO_MODE", False)

    with (
        patch("app.routes.scraper.scrape_website", new=AsyncMock(return_value=_sample_result())),
        TestClient(app) as client,
    ):
        assert (
            client.post(
                "/api/v1/scraper/extract",
                json={"url": "https://books.toscrape.com/", "render_js": False},
            ).status_code
            == 200
        )
        list_res = client.get("/api/v1/history")
        assert list_res.status_code == 200
        assert list_res.json()["count"] == 1


def test_dynamic_rendering_kill_switch_blocks_session_when_disabled(monkeypatch):
    monkeypatch.setattr(config, "ENABLE_DYNAMIC_RENDERING", False)

    async def _attempt():
        async with open_browser_session():
            pass

    with pytest.raises(DynamicRenderDisabledError, match="disabled"):
        asyncio.run(_attempt())


def test_dynamic_rendering_feature_flag_api_enabled_and_disabled(isolated_db, monkeypatch):
    monkeypatch.setattr(config, "ENABLE_DYNAMIC_RENDERING", False)
    with (
        patch("app.routes.scraper.scrape_website", new=AsyncMock(return_value=_sample_result())),
        TestClient(app) as client,
    ):
        blocked = client.post(
            "/api/v1/scraper/extract",
            json={"url": "https://books.toscrape.com/", "render_js": True},
        )
        assert blocked.status_code == 503
        assert "disabled" in blocked.json()["detail"].lower()

        static_ok = client.post(
            "/api/v1/scraper/extract",
            json={"url": "https://books.toscrape.com/", "render_js": False},
        )
        assert static_ok.status_code == 200

    monkeypatch.setattr(config, "ENABLE_DYNAMIC_RENDERING", True)
    with (
        patch("app.routes.scraper.scrape_website", new=AsyncMock(return_value=_sample_result())),
        TestClient(app) as client,
    ):
        dynamic_ok = client.post(
            "/api/v1/scraper/extract",
            json={"url": "https://books.toscrape.com/", "render_js": True},
        )
        assert dynamic_ok.status_code == 200


def test_cors_allows_configured_origin_without_credentials_and_blocks_unknown():
    with TestClient(app) as client:
        allowed = client.options(
            "/api/v1/scraper/extract",
            headers={
                "Origin": "http://localhost:3000",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "Content-Type",
            },
        )
        assert allowed.status_code == 200
        assert allowed.headers.get("access-control-allow-origin") == "http://localhost:3000"
        assert allowed.headers.get("access-control-allow-credentials") is None
        allowed_methods = allowed.headers.get("access-control-allow-methods", "")
        for method in ("GET", "POST", "DELETE", "OPTIONS"):
            assert method in allowed_methods

        disallowed_origin = client.options(
            "/api/v1/scraper/extract",
            headers={
                "Origin": "https://evil.example",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "Content-Type",
            },
        )
        assert disallowed_origin.headers.get("access-control-allow-origin") is None

        disallowed_header = client.options(
            "/api/v1/scraper/extract",
            headers={
                "Origin": "http://localhost:3000",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "X-Untrusted-Header",
            },
        )
        assert disallowed_header.status_code == 400


def test_rate_limiter_ignores_spoofed_xff_when_no_trusted_proxy(monkeypatch):
    monkeypatch.setattr(config, "TRUSTED_PROXY_NETWORKS", ())

    with (
        patch("app.routes.scraper.scrape_website", new=AsyncMock(return_value=_sample_result())),
        patch("app.routes.scraper.history_store.save_history_entry", MagicMock(return_value=1)),
        TestClient(app, client=("198.51.100.5", 50000)) as client,
    ):
        for i in range(10):
            res = client.post(
                "/api/v1/scraper/extract",
                json={"url": "https://books.toscrape.com/"},
                headers={"X-Forwarded-For": f"203.0.113.{i + 1}"},
            )
            assert res.status_code == 200

        blocked = client.post(
            "/api/v1/scraper/extract",
            json={"url": "https://books.toscrape.com/"},
            headers={"X-Forwarded-For": "203.0.113.99"},
        )
        assert blocked.status_code == 429


def test_rate_limiter_uses_rightmost_untrusted_xff_only_from_trusted_proxy(monkeypatch):
    monkeypatch.setattr(
        config,
        "TRUSTED_PROXY_NETWORKS",
        config.parse_trusted_proxy_networks("10.0.0.0/8"),
    )

    with (
        patch("app.routes.scraper.scrape_website", new=AsyncMock(return_value=_sample_result())),
        patch("app.routes.scraper.history_store.save_history_entry", MagicMock(return_value=1)),
        TestClient(app, client=("10.1.2.3", 50000)) as proxy_client,
    ):
        # Client spoofs leftmost IP while true client IP is 198.51.100.10 before trusted hop 10.0.0.5
        for i in range(10):
            res = proxy_client.post(
                "/api/v1/scraper/extract",
                json={"url": "https://books.toscrape.com/"},
                headers={"X-Forwarded-For": f"1.1.1.{i + 1}, 198.51.100.10, 10.0.0.5"},
            )
            assert res.status_code == 200

        blocked = proxy_client.post(
            "/api/v1/scraper/extract",
            json={"url": "https://books.toscrape.com/"},
            headers={"X-Forwarded-For": "9.9.9.9, 198.51.100.10"},
        )
        assert blocked.status_code == 429

        # Distinct real client IP through same trusted proxy retains quota
        other_user = proxy_client.post(
            "/api/v1/scraper/extract",
            json={"url": "https://books.toscrape.com/"},
            headers={"X-Forwarded-For": "198.51.100.20"},
        )
        assert other_user.status_code == 200


def test_export_and_history_endpoints_enforce_rate_limits(isolated_db):
    with TestClient(app) as client:
        for _ in range(30):
            res = client.post(
                "/api/v1/export/json",
                json={"filename": "rate-test", "records": [{"a": 1}]},
            )
            assert res.status_code == 200
        assert (
            client.post(
                "/api/v1/export/json",
                json={"filename": "rate-test", "records": [{"a": 1}]},
            ).status_code
            == 429
        )

        for _ in range(20):
            assert client.delete("/api/v1/history").status_code == 200
        assert client.delete("/api/v1/history").status_code == 429

        for _ in range(60):
            assert client.get("/api/v1/history").status_code == 200
        assert client.get("/api/v1/history").status_code == 429


def test_sqlite_lifespan_wal_mode_no_repeated_init_and_retention_cap(isolated_db, monkeypatch):
    monkeypatch.setattr(config, "MAX_HISTORY_ENTRIES", 3)

    with TestClient(app) as client:
        # Lifespan initialized the DB once; verify WAL mode is active
        with sqlite3.connect(str(isolated_db)) as conn:
            mode = conn.execute("PRAGMA journal_mode").fetchone()[0]
        assert str(mode).lower() == "wal"

        # Subsequent operations should not re-run init_db()
        with patch("app.services.history_store.init_db") as init_spy:
            assert client.get("/api/v1/history").status_code == 200
            for idx in range(5):
                history_store.save_history_entry(_sample_result(f"https://example.com/{idx}"))
            entries = history_store.list_history(limit=10)
            init_spy.assert_not_called()

    # Retention cap keeps only the 3 newest entries
    assert len(entries) == 3
    assert [e["url"] for e in entries] == [
        "https://example.com/4",
        "https://example.com/3",
        "https://example.com/2",
    ]
