# WebSift Testing Guide

WebSift uses deterministic, offline-safe tests across both backend and frontend layers so routine verification never depends on third-party websites.

## Latest Verified Results

| Suite | Command | Result |
| :--- | :--- | :--- |
| **Backend `pytest`** | `cd backend && source .venv/bin/activate && python -m pytest -q` | **`150 passed, 8 warnings in 3.33s`** |
| **Frontend Build** | `npm run build` | **`✓ built in 2.23s`** (`7659 modules transformed`) |
| **Playwright E2E** | `npm run test:e2e` | **`17 passed (10.7s)`** |

> **Known benign warnings (`pytest`):**
> - `DeprecationWarning` from `slowapi/extension.py:720` (`asyncio.iscoroutinefunction` deprecated in Python 3.14+).
> - `StarletteDeprecationWarning` from `fastapi/testclient.py:1` (`httpx` with `starlette.testclient`).

## 1. Backend Test Suite (`backend/tests/`)

Shared fixture [`conftest.py`](../backend/tests/conftest.py) automatically resets SlowAPI limiter state before and after every test so rate-limit tests never leak into other cases.

| Area | Test File(s) |
| :--- | :--- |
| **SSRF & IP/NAT64 validation** | `test_security.py`, `test_security_ssrf.py`, `test_ssrf_redirects.py` |
| **HTTP fetching & guards** | `test_fetch_safe_html.py` |
| **Dynamic renderer (Playwright mocks)** | `dynamic_cleanup_test.py`, `dynamic_content_type_test.py`, `dynamic_size_test.py`, `dynamic_status_test.py`, `test_dynamic_renderer_guards.py` |
| **CSS extraction, pagination & aggregation** | `test_extractor.py`, `test_extractor_and_pagination.py`, `test_extractor_limits.py`, `test_empty_item_selector.py`, `test_pagination_and_extraction.py`, `test_scraper_engine_pagination.py`, `test_scraper_engine_aggregation.py` |
| **API contract, export & resource limits** | `test_api_routes_and_export.py`, `test_scraper_api.py`, `test_resource_limits.py` |
| **Rate limiting & production hardening** | `test_rate_limiter.py`, `test_production_hardening.py` |

Run a single file during development:

```bash
cd backend && source .venv/bin/activate
python -m pytest tests/test_production_hardening.py -v
```

## 2. Frontend Playwright E2E Suite (`tests/e2e/`)

[`playwright.config.js`](../playwright.config.js) launches two isolated temporary servers automatically:

- **E2E FastAPI backend** (`tests/e2e/e2e_backend.py`) on `http://127.0.0.1:8001` with a temp SQLite database, `/__e2e__/reset` helper, and deterministic HTML fixtures (`fixture.books.test`, `fixture.empty.test`, `fixture.warnings.test`, `fixture.js.test`) while still enforcing real SSRF validation for non-`.test` URLs (such as `http://127.0.0.1/`).
- **Vite dev server** on `http://127.0.0.1:3001` with `VITE_API_TARGET=http://127.0.0.1:8001`.

The spec aborts external `fonts.googleapis.com` / `fonts.gstatic.com` requests and syncs page reloads against `/api/v1/history` responses so runs stay fast and deterministic.

### Covered Scenarios (`tests/e2e/websift.spec.js` — 17 tests)

1. Successful scraping and rendering of extracted items
2. Invalid URL validation without hitting backend
3. Missing or mismatched CSS selectors inline error
4. Loading state and duplicate-submit prevention
5. Backend unavailable / network failure clean error
6. HTTP `429` rate-limit error display (exhausts real `10/minute` SlowAPI bucket)
7. Scraping warnings display
8. CSV and JSON export downloads (verifies filenames and file contents)
9. History persistence after reload and item hydration on select (combined in one test: `9 & 10`)
10. Clear-history confirmation modal (`Cancel` + confirm) and backend cleanup
11. SSRF rejection (`http://127.0.0.1/`) without uncaught JS errors
12. JS-render toggle and pagination options submitted accurately
13. Empty extraction results render cleanly
14. Export failure handling (`500` error banner + recovery on subsequent export)
15. Mobile collapsed-sidebar toggle (`390 × 844` accessibility and usability)
16. Public Demo Mode (`403` on `/api/v1/history**`, `PUBLIC DEMO • BROWSER ONLY` banner, browser-local history clear)
17. History sidebar displays readable website titles, clean domains, and safe fallbacks (`www.` stripping, subdomain preservation, legacy entries, long-title truncation)

## 3. Production Build Verification

```bash
npm run build
```

Confirms Vite transforms all modules and outputs the static deployment bundle to `dist/` (`dist/index.html` and `dist/assets/*`).
