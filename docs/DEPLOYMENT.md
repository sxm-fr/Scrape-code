# ScrapeFlow Deployment Guide (₹0 Free-Tier Architecture)

ScrapeFlow uses a split hosting setup that stays completely free (**₹0/month**):

- **Frontend**: **Vercel** (static Vite SPA build) — live at https://scrape-code-ebon.vercel.app/
- **Backend**: **Render Free** (Docker web service running FastAPI + single-worker Uvicorn)

> **Why not deploy the FastAPI backend on Vercel Serverless?**  
> ScrapeFlow includes Playwright Chromium support and SQLite history storage (for local/non-demo mode), which require a container runtime rather than serverless functions with strict OS library/bundle limits.

## 1. Frontend Deployment (Vercel)

Configured from the repository root (`sxm-fr/Scrape-code`, branch `main`):

| Setting | Value |
| :--- | :--- |
| **Framework Preset** | `Vite` |
| **Root Directory** | `.` |
| **Build Command** | `npm run build` |
| **Output Directory** | `dist` |
| **SPA Rewrites (`vercel.json`)** | Not required (no client-side URL router) |

### Frontend Environment Variable

| Name | Example Value | Notes |
| :--- | :--- | :--- |
| `VITE_API_BASE_URL` | `https://<your-render-service>.onrender.com/api/v1` | **Public build-time Config variable** (baked into `dist/` JS by Vite). Never put secrets here. No trailing slash needed (trailing slashes are also stripped by `src/lib/api.js`). |

After changing `VITE_API_BASE_URL` in Vercel (**Settings → Environment Variables**), trigger a **Redeploy** so Vite rebuilds the static bundle with the updated value.

> **Misconfiguration guard**: If `VITE_API_BASE_URL` is unset on a `*.vercel.app` domain and `/api/v1/*` returns `404`, `src/lib/api.js` surfaces `"Backend API is not configured. Set VITE_API_BASE_URL in Vercel and redeploy."` instead of a generic error.

## 2. Backend Deployment (Render Free — Docker)

The repository includes [`render.yaml`](../render.yaml), [`backend/Dockerfile`](../backend/Dockerfile), and [`backend/.dockerignore`](../backend/.dockerignore).

### Blueprint Configuration (`render.yaml`)

- **Type / Runtime**: `web` / `docker`
- **Dockerfile Path**: `./backend/Dockerfile`
- **Docker Context**: `./backend`
- **Health Check Path**: `/health`

### Key `backend/Dockerfile` Details

- **Base image**: `python:3.12-slim-bookworm`
- **Slim runtime deps**: installs [`backend/requirements.txt`](../backend/requirements.txt) (dev/test packages live separately in [`backend/requirements-dev.txt`](../backend/requirements-dev.txt)).
- **`libatomic1` layer before Playwright**: installs Debian `libatomic1` before invoking `python -m playwright install --with-deps chromium` so Playwright's bundled `driver/node` binary does not fail with `libatomic.so.1: cannot open shared object file` (fixed in commit `ea4f2b4`), and cleans `/var/lib/apt/lists/*` afterward.
- **Optional build arg**: `INSTALL_PLAYWRIGHT=true` (default).
- **Non-root execution**: runs as `appuser` with `/ms-playwright` world-readable (`chmod -R a+rX`).
- **Health check**: uses Python stdlib `urllib.request` against `http://127.0.0.1:${PORT:-8000}/health`.
- **Startup command**:
  ```sh
  exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1 --proxy-headers
  ```
  Single worker (`--workers 1`) keeps SQLite and in-memory SlowAPI rate limits consistent.

### Backend Environment Variables

| Variable | Public Demo Value (`render.yaml`) | Local Default | Purpose |
| :--- | :--- | :--- | :--- |
| `CORS_ORIGINS` | `https://scrape-code-ebon.vercel.app` | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated explicit allowed origins (no `*` wildcards) |
| `PUBLIC_DEMO_MODE` | `"true"` | `false` | Disables shared server-side history reads, writes, and deletes (`403`) |
| `ENABLE_DYNAMIC_RENDERING` | `"false"` | `true` | Kill switch for Playwright rendering (`503` when disabled) |
| `HISTORY_DB_PATH` | `/tmp/scrape_history.db` | `backend/scrape_history.db` | SQLite path (ephemeral on Render Free `/tmp`; mount a persistent disk only in non-demo deployments) |
| `MAX_HISTORY_ENTRIES` | *(default `100`)* | `100` | Maximum retained rows in SQLite |
| `TRUSTED_PROXY_IPS` | `""` *(configure if known)* | *(empty)* | Comma-separated trusted proxy IPs/CIDRs allowed to supply `X-Forwarded-For` |

## 3. Production Notes & Free-Tier Trade-Offs

- **Cold starts**: Render Free web services spin down after inactivity; the first request after sleep may take noticeably longer to respond.
- **Ephemeral `/tmp` storage**: Render Free does not provide persistent disks. Because `PUBLIC_DEMO_MODE=true` disables shared history persistence anyway, `/tmp/scrape_history.db` only needs to be writable so `/health` passes.
- **Dynamic rendering disabled**: `ENABLE_DYNAMIC_RENDERING` stays `"false"` on Render Free because Chromium increases memory pressure (≥1 GB recommended) and requires network egress firewalling blocking private/metadata IPs to eliminate DNS-rebinding risk.
- **Trusted proxy configuration**: Leaving `TRUSTED_PROXY_IPS` empty protects against `X-Forwarded-For` spoofing, though all requests behind Render's proxy will share the proxy peer IP for SlowAPI quotas. Set `TRUSTED_PROXY_IPS` only to verified platform proxy CIDRs—never `0.0.0.0/0`.
- **Docker context note**: Building locally with `docker build -t scrapeflow-api backend/` works with `backend/.dockerignore` excluding `.venv/`, `tests/`, `.env*`, and `*.db*`.

## 4. Post-Deployment Verification Checklist

1. `GET https://<your-render-service>.onrender.com/health` returns HTTP `200` with `"status": "healthy"`.
2. Opening `https://scrape-code-ebon.vercel.app/` displays `PUBLIC DEMO • BROWSER ONLY` in the History sidebar with zero console errors.
3. Scraping `https://books.toscrape.com/` succeeds and renders extracted results.
4. Exporting JSON and CSV downloads valid files.
5. Submitting `http://127.0.0.1/` is blocked cleanly with the SSRF error message.
6. Submitting with `render_js=true` returns the HTTP `503` disabled-rendering message cleanly while `ENABLE_DYNAMIC_RENDERING=false`.
