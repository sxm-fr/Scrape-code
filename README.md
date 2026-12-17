# ScrapeFlow (ScrapeCode)

Full-stack, SSRF-hardened web scraping platform built with **React + Vite + Tailwind CSS** on the frontend and **FastAPI + HTTPX + BeautifulSoup4 + Playwright + SQLite** on the backend.

## Capabilities

- **Static & Dynamic Extraction**: Static HTML fetching via HTTPX with IP-pinned SSRF protection, plus optional headless Chromium rendering via Playwright (`render_js=true`) with route, request-count, and response-byte caps.
- **Custom CSS Selectors & Pagination**: Extract repeating item containers (`item_selector` + `fields`), single-field lists, headings, links, images, and multi-page pagination (`next_page_selector`, `max_pages` up to 10).
- **Exports & History**: RFC 4180 CSV (with UTF-8 BOM and JSON-serialized nested cells) and Unicode-preserving JSON downloads; SQLite WAL history locally, plus `PUBLIC_DEMO_MODE` for public deployments.
- **Hardening**: SlowAPI rate limiting with trusted-proxy-only `X-Forwarded-For` handling, 256 KB request body limit middleware, strict Pydantic input bounds, and explicit CORS configuration.

## Local Development

### 1. Backend (FastAPI)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
playwright install chromium
cp .env.example .env
uvicorn app.main:app --reload --port 8000
```

API docs are served at `http://127.0.0.1:8000/docs` and health checks at `http://127.0.0.1:8000/health`.

### 2. Frontend (Vite)

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Vite proxies `/api/*` requests to `http://127.0.0.1:8000` (`VITE_API_TARGET` can override this in `vite.config.js`).

## Testing

```bash
# Backend unit & API hardening suite
cd backend && source .venv/bin/activate && python -m pytest -q

# Frontend production build
npm run build

# Playwright end-to-end suite (uses isolated E2E FastAPI server on port 8001)
npm run test:e2e
```

## Production Deployment Architecture

Do **not** deploy the FastAPI backend to Vercel Serverless—Playwright Chromium and persistent SQLite require a container host.

### 1. Deploy Backend (Docker — Render / Railway / Fly.io)

Build from [`backend/Dockerfile`](backend/Dockerfile) (or use [`render.yaml`](render.yaml) on Render):

- **Port**: respects `$PORT` (default `8000`), runs single-worker Uvicorn (`--workers 1 --proxy-headers`) for SQLite and in-memory SlowAPI consistency.
- **Health check**: `GET /health`
- **Recommended public-demo environment variables**:
  - `CORS_ORIGINS=https://scrape-code-ebon.vercel.app`
  - `PUBLIC_DEMO_MODE=true` *(disables shared global history endpoints/writes)*
  - `ENABLE_DYNAMIC_RENDERING=false` *(enable `true` only with ≥1 GB RAM and container/VPC egress isolation blocking private & metadata IPs)*
  - `HISTORY_DB_PATH=/data/scrape_history.db` *(attach a persistent volume at `/data` when `PUBLIC_DEMO_MODE=false`)*
  - `TRUSTED_PROXY_IPS=<proxy-cidr>` *(only your platform reverse proxy CIDR/IP; never `0.0.0.0/0`)*

### 2. Connect Frontend on Vercel

- **Framework Preset**: `Vite`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variable**:
  - `VITE_API_BASE_URL=https://<your-backend-domain>/api/v1` *(public build-time variable; never put secrets here)*
- Trigger a **Redeploy** in Vercel after setting `VITE_API_BASE_URL` so Vite embeds it into `dist/`.
