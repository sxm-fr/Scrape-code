# ScrapeFlow Architecture

This document describes the verified runtime architecture of **ScrapeFlow** (API title: `ScrapeCode API` `v1.2.0`) across the React frontend, FastAPI backend, scraping engine, storage layer, and deployment boundary.

## High-Level System Flow

```mermaid
flowchart LR
    U[User Browser] -->|HTTPS| FE["React + Vite Frontend (Vercel)"]
    FE -->|localStorage| LS[(Browser-Local Session Cache)]
    FE -->|"REST JSON /api/v1"| MW["FastAPI Middleware (CORS + 256 KB Body Cap)"]
    MW --> RL["SlowAPI Rate Limiter (Trusted-Proxy IP Key)"]
    RL --> RT["API Routers (/scraper, /history, /export)"]
    RT --> ENG["Scraping Engine (scraper_engine.py)"]
    ENG -->|render_js = false| HX["HTTPX + _SSRFSafeNetworkBackend (IP-Pinned TCP)"]
    ENG -->|render_js = true & enabled| PW["Playwright Chromium (Route + Byte Guards)"]
    HX --> WEB["Public Target Website (HTTP/HTTPS)"]
    PW --> WEB
    HX --> EXT["BeautifulSoup4 Extractor & Resource Caps"]
    PW --> EXT
    EXT --> ENG
    ENG --> RT
    RT -->|PUBLIC_DEMO_MODE = false| DB[("SQLite WAL (history_store.py)")]
    RT -->|JSON / RFC 4180 CSV| FE
```

## Frontend Architecture (`src/`)

Built with React 19, Vite 6, Tailwind CSS 3, Lucide icons, Hugeicons, and Framer Motion. The app is a single-page application without a client-side URL router (`src/main.jsx` mounts `App.jsx` directly at `/`).

| File | Responsibility |
| :--- | :--- |
| [`src/App.jsx`](../src/App.jsx) | Top-level state for query messages, active item selection, sidebar open/collapsed state (defaults open at `>=1024px`, collapsed on mobile), `localStorage` sync (`prompt-terminal-history-v1`), `PUBLIC_DEMO_MODE` detection (`403` from history API), scrape submission, history hydration, clear flow, and export orchestration. |
| [`src/lib/api.js`](../src/lib/api.js) | Single API client reading `import.meta.env.VITE_API_BASE_URL \|\| '/api/v1'` (trailing slash stripped). Defines `ApiError` (carries HTTP `status`), `extractUrl`, `fetchHistory`, `fetchHistoryItem`, `clearBackendHistory`, and `downloadExport`. |
| [`src/components/PromptBar.jsx`](../src/components/PromptBar.jsx) | URL input with client-side validation, JS-render toggle, expandable CSS selector & pagination builder (`item_selector`, dynamic `fields` rows, `next_page_selector`, `max_pages` 1–10), duplicate-submit guard while loading, and paste/clear helpers. |
| [`src/components/PromptFeed.jsx`](../src/components/PromptFeed.jsx) | Session output log displaying execution status badges (`HTTP`, `JS RENDER`, `PAGES`, extracted item count), warnings banner, export error banner, copy button, CSV/JSON export triggers, and formatted JSON output. |
| [`src/components/HistorySidebar.jsx`](../src/components/HistorySidebar.jsx) | Collapsible history drawer with mobile backdrop, `BranchedMenu` navigation tree, saved query list, `New Prompt` action, `Clear` confirmation modal, and `PUBLIC DEMO • BROWSER ONLY` privacy notice when server history is disabled. |
| [`src/components/BranchedMenu.jsx`](../src/components/BranchedMenu.jsx) | Tree-style navigation component rendering recent URLs and workspace shortcuts. |
| [`src/components/PhotonKnotBackground.jsx`](../src/components/PhotonKnotBackground.jsx) | Interactive ambient background canvas. |

> **Note:** `src/components/Header.jsx` and `src/components/FeaturesGrid.jsx` remain in the repository from an earlier UI draft and are not currently imported by `src/App.jsx`.

## Backend Architecture (`backend/app/`)

The backend follows a modular layered layout under FastAPI:

| Layer | File(s) | Responsibility |
| :--- | :--- | :--- |
| **Entrypoint & Lifespan** | [`app/main.py`](../backend/app/main.py) | Creates `FastAPI` with a `lifespan` hook calling `history_store.init_db()` once on startup, wires SlowAPI exception handling, registers `CORSMiddleware` and `RequestBodyLimitMiddleware`, mounts `/api/v1` routers (plus hidden legacy `/api` aliases with `include_in_schema=False`), and exposes `/` and `/health`. |
| **Configuration** | [`app/core/config.py`](../backend/app/core/config.py) | Loads `backend/.env` via `python-dotenv`, parses boolean/integer flags and `TRUSTED_PROXY_IPS` CIDRs, configures `CORS_ORIGINS` (explicit origins only, strips `*`), and centralizes all timeout, response-size, browser, pagination, and extraction constants. |
| **Rate Limiting** | [`app/core/limiter.py`](../backend/app/core/limiter.py) | Shared SlowAPI `Limiter` using `get_client_ip`, which ignores `X-Forwarded-For` unless the TCP peer matches `TRUSTED_PROXY_NETWORKS` (walks right-to-left to stop at the first untrusted hop). |
| **Middleware** | [`app/middleware/request_size_limit.py`](../backend/app/middleware/request_size_limit.py) | ASGI middleware rejecting request bodies over `256 KB` (`262,144` bytes) with HTTP `413` for both `Content-Length` and chunked/streamed requests. |
| **Exceptions** | [`app/core/exceptions.py`](../backend/app/core/exceptions.py) | Domain errors: `ResponseTooLargeError`, `UnsupportedContentTypeError`, and `DynamicRenderDisabledError`. |
| **Schemas** | [`app/schemas/scraper.py`](../backend/app/schemas/scraper.py), [`history.py`](../backend/app/schemas/history.py), [`export.py`](../backend/app/schemas/export.py) | Strict Pydantic v2 models (`extra="forbid"` on request schemas) enforcing URL type (`HttpUrl`), selector length, field count, field name length, `max_pages` bounds, and export record structure. |
| **Routers** | [`app/routes/scraper.py`](../backend/app/routes/scraper.py), [`history.py`](../backend/app/routes/history.py), [`export.py`](../backend/app/routes/export.py) | Route handlers, per-route rate limits, `ENABLE_DYNAMIC_RENDERING` and `PUBLIC_DEMO_MODE` guards, selector pairing validation, and HTTP status-code mapping. |
| **Security Utility** | [`app/utils/security.py`](../backend/app/utils/security.py) | URL scheme/credential checks, blocked hostnames/suffixes, DNS resolution, IP classification (`_is_disallowed_ip` including IPv4-mapped IPv6 and NAT64 `64:ff9b::/96`), and `resolve_and_validate_ips`. |
| **Scraping Orchestrator** | [`app/services/scraper_engine.py`](../backend/app/services/scraper_engine.py) | Coordinates static vs. dynamic fetch sessions via `AsyncExitStack`, enforces manual redirect hopping (`MAX_REDIRECTS = 3`), loop detection via `visited_urls`, pagination (`MAX_PAGINATION_PAGES = 10`), and scrape-wide aggregation caps. |
| **Dynamic Renderer** | [`app/services/dynamic_renderer.py`](../backend/app/services/dynamic_renderer.py) | Optional headless Chromium session (`DynamicBrowserSession`) with `--disable-features=AsyncDns`, media/font blocking, route SSRF checks, session-wide request and byte caps, content-type/status checks, and guaranteed browser/context/page cleanup. |
| **Extractor** | [`app/services/extractor.py`](../backend/app/services/extractor.py) | Pure BeautifulSoup4 parsing helpers for metadata, headings, resolved links/images, `item_selector` container items, custom CSS field lists with `@attr` extraction, `next_page_selector`, and capped/deduplicated warnings. |
| **History Store** | [`app/services/history_store.py`](../backend/app/services/history_store.py) | SQLite storage using WAL mode (`PRAGMA journal_mode = WAL`, `synchronous = NORMAL`, `busy_timeout = 5000`), path-level initialization tracking to avoid repeating DDL/PRAGMA on every query, and automatic retention pruning (`MAX_HISTORY_ENTRIES`). |

## Scrape Request Lifecycle

```mermaid
sequenceDiagram
    participant B as Browser (React)
    participant API as FastAPI /api/v1/scraper/extract
    participant SE as scraper_engine.py
    participant SEC as security.py
    participant T as Target Site
    participant DB as SQLite / Demo Gate

    B->>API: POST ScrapeRequest (<= 256 KB)
    API->>API: Body cap + CORS + SlowAPI (10/min) + Pydantic validation
    API->>API: Check selector pairing & ENABLE_DYNAMIC_RENDERING
    API->>SE: scrape_website(...)
    loop Page 1..max_pages (<= 10)
        SE->>SEC: validate_public_url(current_url)
        SEC-->>SE: Validated public URL (or UnsafeUrlError -> 400)
        alt render_js = false (static)
            SE->>SEC: resolve_and_validate_ips(host, port) at TCP connect
            SE->>T: HTTPX GET (pinned IP, manual redirects <= 3, <= 2 MB)
        else render_js = true (dynamic)
            SE->>T: Playwright Chromium (route guard, <= 100 reqs, <= 10 MB)
        end
        T-->>SE: HTML + resolved URL + status
        SE->>SE: BeautifulSoup4 extract + per-page & total caps
    end
    SE-->>API: Aggregated result + warnings
    alt PUBLIC_DEMO_MODE = false
        API->>DB: save_history_entry + prune to MAX_HISTORY_ENTRIES
    else PUBLIC_DEMO_MODE = true
        API->>DB: Skip shared persistence
    end
    API-->>B: 200 ScrapeResponse
```

## API Versioning & Contract

All documented routes are mounted under `/api/v1`:

| Method | Path | Rate Limit | Notes |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | — | Service metadata and `/docs` pointer |
| `GET` | `/health` | — | SQLite `SELECT 1` + core dependency check (`httpx`, `bs4`, `playwright`); returns `200` or `503` |
| `POST` | `/api/v1/scraper/extract` | `10/minute` | Static or optional Playwright extraction; `503` if `render_js=true` while disabled; `501` if Playwright binary unavailable |
| `GET` | `/api/v1/history` | `60/minute` | Lists recent entries (`limit` 1–100); returns `403` in `PUBLIC_DEMO_MODE` |
| `GET` | `/api/v1/history/{entry_id}` | `60/minute` | Full entry payload (`entry_id >= 1`); returns `403` in `PUBLIC_DEMO_MODE`, `404` if missing |
| `DELETE` | `/api/v1/history/{entry_id}` | `20/minute` | Deletes one entry (`entry_id >= 1`); returns `403` in `PUBLIC_DEMO_MODE` |
| `DELETE` | `/api/v1/history` | `20/minute` | Clears all entries; returns `403` in `PUBLIC_DEMO_MODE` |
| `POST` | `/api/v1/export/json` | `30/minute` | Pretty-printed UTF-8 JSON file attachment (`ensure_ascii=False`) |
| `POST` | `/api/v1/export/csv` | `30/minute` | RFC 4180 CSV with UTF-8 BOM (`\ufeff`); nested dicts/lists serialized as JSON strings |

Legacy unversioned aliases under `/api/*` remain mounted with `include_in_schema=False` for backwards compatibility.
