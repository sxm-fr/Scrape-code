# WebSift

**Full-stack, SSRF-hardened web scraping platform** that turns public URLs into structured JSON or Excel-ready CSV through an interactive dark-mode interface.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Vercel-000000?style=flat&logo=vercel&logoColor=white)](https://scrape-code-ebon.vercel.app/)
[![Backend](https://img.shields.io/badge/API-FastAPI-009688?style=flat&logo=fastapi&logoColor=white)](https://github.com/sxm-fr/Scrape-code)
[![Frontend](https://img.shields.io/badge/Frontend-React%2019%20%2B%20Vite%206-61DAFB?style=flat&logo=react&logoColor=black)](https://github.com/sxm-fr/Scrape-code)
[![Backend Container](https://img.shields.io/badge/Deploy-Docker%20%2B%20Render-2496ED?style=flat&logo=docker&logoColor=white)](https://github.com/sxm-fr/Scrape-code)
[![Tests](https://img.shields.io/badge/Tests-150%20pytest%20%7C%2017%20E2E-16a34a?style=flat)](docs/TESTING.md)

**Live Demo:** https://scrape-code-ebon.vercel.app/ · **Repository:** https://github.com/sxm-fr/Scrape-code

*(Previously referred to as **ScrapeFlow** / **ScrapeCode**; live deployment and repository URLs remain on `scrape-code` until renamed.)*

---

## Project Overview

Extracting clean, structured data from web pages usually requires writing one-off scripts, debugging CSS selectors, and handling edge cases like relative URLs, Unicode CSV encoding, pagination loops, and unsafe targets.

**WebSift** solves this with a reusable full-stack web application:
- Paste any public HTTP/HTTPS URL for immediate metadata, heading, link, and image extraction.
- Optionally configure repeating container selectors (`item_selector`), custom CSS fields (including `@attr` extraction), and pagination.
- Inspect transparent extraction warnings and download clean JSON or CSV output directly from the browser.

Built as an internship-ready full-stack engineering portfolio project emphasizing **API design, SSRF security engineering, resource bounds, automated testing, and zero-cost cloud deployment**.

---

## Live Demo

Visit **https://scrape-code-ebon.vercel.app/**

Manual live verification confirmed working in production:
- Scraping `https://books.toscrape.com/`
- JSON export download
- CSV export download

> **Public Demo Mode (`PUBLIC_DEMO_MODE=true`):**  
> The live deployment runs in Public Demo Mode. Shared server-side history is disabled (`HTTP 403` on `/api/v1/history*`), and the UI displays **`PUBLIC DEMO • BROWSER ONLY`** (`"Shared server history is disabled in public demo mode. Queries stay private to this browser."`). Each visitor's query history stays in their own browser's `localStorage` and disappears if cleared—visitors cannot view each other's history through the app. Submitted URLs are still sent to the backend to perform scraping, so standard hosting/network logs may still apply.  
> **Free-tier notes:** The backend runs on Render Free (cold starts after inactivity, ephemeral `/tmp` storage, and `ENABLE_DYNAMIC_RENDERING=false`).

---

## Features

- **Zero-Config & Custom Extraction**: Fetches page title, meta description, `h1`–`h3` headings, resolved links, and resolved images—or extracts structured item records with `item_selector` and up to `25` custom CSS fields (`selector @attr` syntax supported, with special handling for `title` attributes and `star-rating` classes).
- **Multi-Page Pagination & Aggregation**: Follows `next_page_selector` links across up to `10` pages with `visited_urls` loop detection and scrape-wide aggregation caps.
- **Optional Dynamic Rendering (Local / Egress-Isolated)**: Supports Playwright headless Chromium rendering (`render_js=true`) with route SSRF checks, media/font blocking, and session-wide request/byte limits. Disabled in public demo mode via `ENABLE_DYNAMIC_RENDERING=false`.
- **JSON & CSV Exports**:
  - **JSON**: Indented UTF-8 download preserving Unicode (`ensure_ascii=False`).
  - **CSV**: RFC 4180 CSV with UTF-8 BOM (`\ufeff`) for Excel compatibility, ordered union columns across records, no blank header line for empty objects, and JSON-serialized nested dicts/lists.
- **Dual History Workflow**: Persisted SQLite history (WAL mode + retention cap) for local development, and graceful browser-only `localStorage` fallback when `PUBLIC_DEMO_MODE=true`.
- **Transparent Error & Warning Handling**: Surfaces inline validation, SSRF blocks (`400`), oversized responses (`413`), unsupported content types (`415`), rate-limit errors (`429`), disabled dynamic rendering (`503`), and selector/pagination warnings cleanly without crashing the UI.
- **Responsive UI**: Dark-mode interface with collapsible History sidebar (`>=1024px` desktop expanded, mobile drawer toggle).

---

## Screenshots

Genuine captures taken via headless Playwright against the isolated local fixture backend (`tests/e2e/e2e_backend.py`) — see [`docs/screenshots/README.md`](docs/screenshots/README.md) for details and optional manual live-site captures.

| Main Interface (Public Demo Mode) | CSS Selector & Pagination Config |
| :---: | :---: |
| ![WebSift main interface in public demo mode](docs/screenshots/01-main-interface.png) | ![WebSift CSS selector and pagination builder](docs/screenshots/02-selector-config.png) |

| Structured Multi-Page Results | Local History & Extraction Warnings |
| :---: | :---: |
| ![WebSift multi-page scraping results](docs/screenshots/03-scraping-results.png) | ![WebSift local history sidebar and warning banner](docs/screenshots/04-history-and-warnings.png) |

---

## Architecture

```mermaid
flowchart LR
    U[User Browser] -->|HTTPS| FE["React + Vite Frontend (Vercel)"]
    FE -->|localStorage| LS[(Browser-Local Cache)]
    FE -->|"REST JSON /api/v1"| MW["FastAPI Middleware (CORS + 256 KB Body Cap)"]
    MW --> RL["SlowAPI Rate Limiter (Trusted-Proxy IP)"]
    RL --> RT["API Routers (/scraper, /history, /export)"]
    RT --> ENG["Scraping Engine (scraper_engine.py)"]
    ENG -->|render_js = false| HX["HTTPX + IP-Pinned TCP Transport"]
    ENG -->|render_js = true & enabled| PW["Playwright Chromium (Route + Byte Guards)"]
    HX --> WEB["Public Website (HTTP/HTTPS)"]
    PW --> WEB
    HX --> EXT["BeautifulSoup4 Extractor & Resource Caps"]
    PW --> EXT
    EXT --> ENG
    ENG --> RT
    RT -->|PUBLIC_DEMO_MODE = false| DB[("SQLite WAL (history_store.py)")]
    RT -->|JSON / RFC 4180 CSV| FE
```

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the full module breakdown and request lifecycle sequence diagram.

---

## Technology Stack

Verified directly against [`package.json`](package.json), [`backend/requirements.txt`](backend/requirements.txt), [`backend/requirements-dev.txt`](backend/requirements-dev.txt), and [`backend/Dockerfile`](backend/Dockerfile):

| Layer | Technologies & Key Versions |
| :--- | :--- |
| **Frontend** | React `19`, Vite `6.1` (`6.4.6` resolved), Tailwind CSS `3.4`, Framer Motion `12.4`, `lucide-react` `0.475`, `@hugeicons/react` `1.1` |
| **Backend** | Python `3.12` (Docker) / `3.14` (local dev), FastAPI `0.168.0`, Uvicorn `0.57.0` (`uvloop`, `httptools`), Pydantic `2.14.4`, Starlette `1.10.0`, `python-dotenv` `1.2.4` |
| **Scraping & Export** | HTTPX `0.29.0` (`httpcore` `1.0.9`), BeautifulSoup4 `4.15.0` (`soupsieve` `4.1.5`), Playwright `1.66.0`, stdlib `csv` / `json` |
| **Security & Storage** | SlowAPI `0.1.10`, SQLite 3 (stdlib, WAL mode), custom ASGI body-limit middleware & IP-pinned network backend |
| **Testing** | `pytest` `9.2.0` (backend), `@playwright/test` `1.66.0` (E2E) |
| **Hosting** | Vercel (static Vite frontend), Render Free Docker (FastAPI backend), GitHub |

---

## Security Highlights

- **SSRF & DNS-Rebinding Defense**: Validates `http`/`https` schemes, rejects embedded URL credentials, blocks local/metadata hostnames & suffixes (`.local`, `.internal`, `.localhost`, `.arpa`), blocks non-global/private/loopback/link-local/reserved IPs, IPv4-mapped IPv6, and private **NAT64 (`64:ff9b::/96`)** translations. Static HTTPX fetches **pin TCP connections to validated public IPs** and follow redirects manually (max `3` hops).
- **Resource Limits**: `256 KB` request body cap (`413`), `512`-char selectors, `25` custom fields, `64`-char field names, `10` max pagination pages, `2 MB` streamed HTML cap, `15 s` HTTPX timeout, `20 s` Playwright timeout, `100` browser requests & `10 MB` transfer per Playwright session, plus per-page/scrape-wide extraction caps (`500`/`2,000` items/links/fields, `250`/`1,000` images, `100`/`500` headings/level, `10,000`-char values, `100` warnings).
- **Rate Limiting & CORS**: `10/min` on `/extract`, `30/min` on `/export/*`, `60/min` on history reads, `20/min` on history deletes; ignores spoofed `X-Forwarded-For` headers unless TCP peer matches `TRUSTED_PROXY_IPS`. Explicit `CORS_ORIGINS` only (no wildcards), `allow_credentials=False`.
- **Public Demo Isolation**: `PUBLIC_DEMO_MODE=true` skips shared SQLite persistence and returns `403` on `/api/v1/history*`.

> Read [`docs/SECURITY.md`](docs/SECURITY.md) for the complete threat model and honest caveats (including why Playwright requires egress isolation before enabling it in cloud deployments and why automatic `robots.txt` enforcement is not yet implemented).

---

## Installation and Local Setup (macOS)

### Prerequisites
- **Node.js** & **npm** (verified on Node `v26.7.0` / npm `11.19.0`)
- **Python 3.12+** (verified on Python `3.14.7`)
- **Git**

### 1. Clone the repository

```bash
git clone https://github.com/sxm-fr/Scrape-code.git
cd Scrape-code
```

### 2. Backend setup (FastAPI)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
playwright install chromium   # Required only if using render_js=true locally
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

- Backend API root: `http://127.0.0.1:8000/`
- Interactive Swagger docs: `http://127.0.0.1:8000/docs`
- Health check: `http://127.0.0.1:8000/health`

### 3. Frontend setup (Vite)

In a second terminal from the repository root:

```bash
npm install
cp .env.example .env.local   # Optional: leave VITE_API_BASE_URL empty to use Vite's dev proxy
npm run dev
```

- Frontend app: `http://localhost:3000` (proxies `/api/*` to `http://127.0.0.1:8000`; overridable via `VITE_API_TARGET`).

### Environment Variables

| Scope | Variable | Default | Purpose |
| :--- | :--- | :--- | :--- |
| Frontend | `VITE_API_BASE_URL` | `/api/v1` | Public build-time API base URL (never put secrets here) |
| Backend | `CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Explicit allowed origins |
| Backend | `PUBLIC_DEMO_MODE` | `false` | Disables shared server history when `true` |
| Backend | `ENABLE_DYNAMIC_RENDERING` | `true` | Kill switch for Playwright (`503` when `false`) |
| Backend | `HISTORY_DB_PATH` | `backend/scrape_history.db` | SQLite database file path |
| Backend | `MAX_HISTORY_ENTRIES` | `100` | Maximum retained SQLite rows |
| Backend | `TRUSTED_PROXY_IPS` | *(empty)* | Trusted proxy CIDRs allowed to send `X-Forwarded-For` |

---

## API Documentation

All versioned endpoints live under **`/api/v1`** (legacy unversioned `/api/*` aliases remain mounted hidden from OpenAPI).

- Interactive Swagger UI: `/docs` (local: `http://127.0.0.1:8000/docs`)
- ReDoc: `/redoc`
- Health Check: `GET /health`

| Method | Endpoint | Purpose | Rate Limit |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/scraper/extract` | Scrape a public URL (static or optional Playwright) | `10/minute` |
| `GET` | `/api/v1/history` | List saved history summaries (`403` in public demo) | `60/minute` |
| `GET` | `/api/v1/history/{entry_id}` | Fetch full history payload (`entry_id >= 1`) | `60/minute` |
| `DELETE` | `/api/v1/history/{entry_id}` | Delete single history entry | `20/minute` |
| `DELETE` | `/api/v1/history` | Clear all history entries | `20/minute` |
| `POST` | `/api/v1/export/json` | Download records as UTF-8 JSON | `30/minute` |
| `POST` | `/api/v1/export/csv` | Download records as RFC 4180 CSV (UTF-8 BOM) | `30/minute` |

---

## Testing

```bash
# Backend unit, security, API & hardening suite
cd backend && source .venv/bin/activate && python -m pytest -q

# Frontend production build
npm run build

# Playwright end-to-end suite (isolated fixture backend on :8001, Vite on :3001)
npm run test:e2e
```

**Latest verified results:**
- Backend `pytest`: **`150 passed, 8 warnings in 3.33s`** (benign deprecation warnings from `slowapi` and `fastapi/testclient.py`)
- Frontend build: **`✓ built in 2.23s`** (`7659 modules transformed`)
- Playwright E2E: **`17 passed (10.7s)`**

Full inventory in [`docs/TESTING.md`](docs/TESTING.md).

---

## Deployment

Hosted at **₹0/month** using Vercel (frontend) + Render Free Docker (backend):

- **Frontend (Vercel)**: Framework `Vite`, Build Command `npm run build`, Output Directory `dist`, Public Config env var `VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api/v1`. Redeploy after changing `VITE_API_BASE_URL`.
- **Backend (Render Free Docker)**: Built from [`backend/Dockerfile`](backend/Dockerfile) via [`render.yaml`](render.yaml) (`libatomic1` installed before Playwright Chromium, non-root `appuser`, `--workers 1 --proxy-headers`, `/health` check, `CORS_ORIGINS=https://scrape-code-ebon.vercel.app`, `PUBLIC_DEMO_MODE="true"`, `ENABLE_DYNAMIC_RENDERING="false"`, `HISTORY_DB_PATH=/tmp/scrape_history.db`).

See [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) for the complete deployment walkthrough and checklist.

---

## Limitations

- **Public Demo Mode**: Shared server history is disabled (`403`); query history lives only in each visitor's browser `localStorage`.
- **Dynamic Rendering Disabled in Public Demo**: `ENABLE_DYNAMIC_RENDERING=false` on Render Free due to memory limits and the need for container/VPC egress isolation around Chromium's DNS stack.
- **Render Free Tier Constraints**: Backend may spin down when idle (cold-start latency), and `/tmp` SQLite storage is ephemeral.
- **No Authentication or Distributed Rate Limiting**: In-memory SlowAPI limits require `--workers 1` and reset on restart.
- **No Automatic `robots.txt` Enforcement or CSV Formula Sanitization**: Listed as future improvements in [`docs/SECURITY.md`](docs/SECURITY.md).

---

## Future Improvements

*(Not yet implemented)*

- User authentication with per-user persistent database history
- Redis-backed distributed rate limiting for horizontal scaling
- Network-egress-isolated Playwright worker for safe public JS rendering
- Automatic `robots.txt` checking and CSV formula-injection neutralization
- Reusable extraction presets, better visual result tables/charts, and background job management
- Additional export formats (e.g., NDJSON, Markdown tables)

---

## Documentation Index

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — System design, component map, request sequence diagram
- [`docs/SECURITY.md`](docs/SECURITY.md) — Threat model, SSRF/IP-pinning details, full limit matrix, caveats
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — Zero-cost Vercel + Render Docker deployment guide
- [`docs/TESTING.md`](docs/TESTING.md) — Test suite inventory, E2E fixture harness, verified results
- [`docs/INTERVIEW_PREP.md`](docs/INTERVIEW_PREP.md) — Architecture & security Q&A for technical interviews
- [`docs/PORTFOLIO.md`](docs/PORTFOLIO.md) — Copy-ready portfolio summary, resume entry, and GitHub topics

---

## License

No `LICENSE` file is currently present in this repository. All rights remain reserved until the repository owner selects and adds a license (e.g., MIT).
