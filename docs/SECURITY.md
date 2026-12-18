# ScrapeFlow Security Model

This document details the implemented security controls, verified resource limits, threat model, and honest deployment limitations of ScrapeFlow.

## Threat Model

Because ScrapeFlow accepts user-supplied URLs and CSS selectors and fetches arbitrary external HTML on behalf of users, its primary risks are:

1. **Server-Side Request Forgery (SSRF)** — attempting to reach `localhost`, RFC 1918 private networks, link-local cloud metadata services (`169.254.169.254`), IPv6 internal ranges, or DNS-rebinding targets.
2. **Resource Exhaustion / DoS** — oversized request bodies, huge HTML downloads, redirect loops, runaway pagination, excessive DOM nodes/values, or abusive request bursts.
3. **Cross-Visitor Privacy Exposure** — exposing or allowing deletion of other users' scrape history on an unauthenticated public deployment.
4. **Rate-Limit Bypass via Header Spoofing** — forging `X-Forwarded-For` headers when no trusted reverse proxy is configured.
5. **Cross-Origin Misconfiguration** — overly permissive CORS policies or credentialed wildcards.

## Implemented Controls

### 1. URL Validation & SSRF Prevention (`backend/app/utils/security.py`)

Every target URL (and every redirect target) passes through `validate_public_url()`:

- **Allowed schemes**: strictly `http` and `https`; requires a hostname.
- **Embedded credentials rejected**: URLs containing `username` or `password` raise `UnsafeUrlError` (HTTP `400`).
- **Blocked hostnames & suffixes**: rejects `localhost`, `localhost.localdomain`, `ip6-localhost`, `ip6-loopback`, `metadata.google.internal`, `metadata`, and any hostname ending in `.local`, `.internal`, `.localhost`, or `.arpa`.
- **DNS resolution & IP validation (`resolve_and_validate_ips`)**: resolves all TCP `getaddrinfo` records (stripping IPv6 zone IDs) and rejects the host if **any** returned IP fails `_is_disallowed_ip()`.
- **IP classification (`_is_disallowed_ip`)**:
  - Blocks any non-global, private, loopback, link-local, multicast, reserved, or unspecified IPv4/IPv6 address (covers `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `192.0.2.0/24`, `198.18.0.0/15`, `::1`, `fc00::/7`, `fe80::/10`, and IPv4-mapped IPv6 such as `::ffff:127.0.0.1` via Python's `ipaddress` properties).
  - Explicitly inspects the well-known **NAT64 prefix (`64:ff9b::/96`)**, extracts the embedded IPv4 address, and blocks it if not global (e.g., `64:ff9b::7f00:1`, `64:ff9b::a9fe:a9fe`).
  - Unparseable IP strings fail closed (`return True`).

### 2. DNS-Rebinding Protection on Static Fetches (`backend/app/services/scraper_engine.py`)

Static scraping (`render_js=false`) eliminates the TOCTOU window between DNS validation and TCP connection:

- `_SSRFSafeNetworkBackend` wraps `httpcore`'s `AutoBackend`, resolves and validates IPs inside `connect_tcp`, and connects directly to the validated IP string rather than re-resolving the hostname.
- Unix socket connections are explicitly rejected (`connect_unix_socket` raises `ValueError`).
- Automatic redirects are disabled (`follow_redirects=False`). `_fetch_safe_html` follows redirects manually up to `MAX_REDIRECTS = 3`, validating every `Location` target via `validate_public_url()`.
- Only `text/html` and `application/xhtml+xml` responses are accepted (`415` otherwise when `Content-Type` is present).
- Response size is checked via `Content-Length` **and** enforced incrementally during streaming (`aiter_bytes()`), raising `ResponseTooLargeError` (`413`) above `2 MB`.

### 3. Dynamic Rendering Controls & Honest Limitation (`backend/app/services/dynamic_renderer.py`)

- **Kill switch (`ENABLE_DYNAMIC_RENDERING`)**: defaults to `true` locally and is set to `"false"` in [`render.yaml`](../render.yaml) for the public Render Free deployment. When disabled, any `render_js=true` request fails closed with HTTP `503` before Playwright launches.
- **When enabled**, `DynamicBrowserSession` applies:
  - `--disable-features=AsyncDns` launch flag
  - `media` and `font` subresource abortion
  - Per-request `validate_public_url()` check inside `page.route("**/*", ...)`
  - Session-wide caps across paginated pages: `MAX_BROWSER_REQUESTS = 100` and `MAX_BROWSER_TOTAL_BYTES = 10 MB` (with `res.body()` fallback when `Content-Length` is omitted)
  - Final rendered HTML size cap (`MAX_RESPONSE_BYTES = 2 MB`)
  - Navigation timeout (`20,000 ms`) and `networkidle` wait cap (`5,000 ms`)
  - Guaranteed `page` / `context` / `browser` cleanup in `finally` blocks
- **Critical caveat**: Because Chromium resolves DNS inside its own networking stack, application-level route interception is **not** a complete DNS-rebinding/SSRF defense. Production deployments enabling `ENABLE_DYNAMIC_RENDERING=true` must enforce container/VPC egress firewalling blocking RFC 1918, `127.0.0.0/8`, `169.254.0.0/16`, and `::1`—in addition to sufficient memory (≥1 GB recommended).

### 4. Verified Input & Resource Limits

Values verified directly against [`app/core/config.py`](../backend/app/core/config.py), [`app/schemas/scraper.py`](../backend/app/schemas/scraper.py), [`app/schemas/export.py`](../backend/app/schemas/export.py), and [`app/middleware/request_size_limit.py`](../backend/app/middleware/request_size_limit.py):

| Limit | Value | Where Enforced |
| :--- | :--- | :--- |
| Max HTTP request body | `256 KB` (`262,144` bytes) | `RequestBodyLimitMiddleware` (returns `413` for both `Content-Length` and streamed bodies) |
| Request fields | `extra="forbid"` | `ScrapeRequest`, `ExportRequest` |
| Max `item_selector` / `next_page_selector` / field selector length | `512` characters | `ScrapeRequest` (`MAX_SELECTOR_LENGTH`) |
| Max custom extraction fields | `25` fields | `ScrapeRequest` (`MAX_CUSTOM_FIELDS`) |
| Max field name length | `64` characters | `ScrapeRequest` (`MAX_FIELD_NAME_LENGTH`) |
| Max export filename length | `64` chars (sanitized to `[a-zA-Z0-9._-]+`) | `ExportRequest` + `_safe_filename()` |
| Max pagination pages | `10` pages | `ScrapeRequest` + `scraper_engine.py` (`MAX_PAGINATION_PAGES`) |
| Max HTTP redirects | `3` hops | `_fetch_safe_html` (`MAX_REDIRECTS`) |
| Static HTTP timeout | `15.0 s` | `httpx.AsyncClient` (`REQUEST_TIMEOUT_SECONDS`) |
| Playwright navigation timeout | `20,000 ms` | `page.goto` (`PLAYWRIGHT_TIMEOUT_MS`) |
| Max response / rendered HTML size | `2 MB` (`2,097,152` bytes) | `scraper_engine.py` & `dynamic_renderer.py` |
| Max browser requests per session | `100` requests | `DynamicBrowserSession` (`MAX_BROWSER_REQUESTS`) |
| Max browser transfer per session | `10 MB` (`10,485,760` bytes) | `DynamicBrowserSession` (`MAX_BROWSER_TOTAL_BYTES`) |
| Max items per page / total | `500` / `2,000` | `extractor.py` / `scraper_engine.py` |
| Max custom field values per page / total | `500` / `2,000` | `extractor.py` / `scraper_engine.py` |
| Max links per page / total | `500` / `2,000` | `extractor.py` / `scraper_engine.py` |
| Max images per page / total | `250` / `1,000` | `extractor.py` / `scraper_engine.py` |
| Max headings per level (`h1`–`h3`) per page / total | `100` / `500` | `extractor.py` / `scraper_engine.py` |
| Max extracted value length | `10,000` characters | `extractor.py` (`MAX_EXTRACTED_VALUE_LENGTH`) |
| Max warnings per scrape | `100` warnings (deduplicated) | `extractor.py` (`MAX_WARNINGS_PER_SCRAPE`) |
| Max persisted SQLite history entries | `100` (configurable via `MAX_HISTORY_ENTRIES`) | `history_store.py` |

### 5. Rate Limiting & Trusted-Proxy IP Handling (`backend/app/core/limiter.py`)

- `POST /api/v1/scraper/extract`: `10/minute`
- `GET /api/v1/history` & `GET /api/v1/history/{entry_id}`: `60/minute`
- `DELETE /api/v1/history` & `DELETE /api/v1/history/{entry_id}`: `20/minute`
- `POST /api/v1/export/json` & `POST /api/v1/export/csv`: `30/minute`

`get_client_ip()` never trusts arbitrary `X-Forwarded-For` headers:

- When `TRUSTED_PROXY_IPS` is empty (default), `X-Forwarded-For` is ignored completely and `request.client.host` is used.
- When `TRUSTED_PROXY_IPS` is configured **and** the TCP peer falls inside a trusted CIDR/IP, `X-Forwarded-For` is scanned **right-to-left**, stopping at the first valid non-proxy IP (blocking leftmost client spoofing).
- **Important deployment note**: SlowAPI currently uses in-memory storage, so the container runs with `--workers 1`. Without `TRUSTED_PROXY_IPS` configured to match your platform's reverse proxy CIDR/IP (or Uvicorn `--forwarded-allow-ips`), visitors behind the proxy share a single `10/minute` bucket. Never set `TRUSTED_PROXY_IPS` or `--forwarded-allow-ips` to `0.0.0.0/0` or `*`.

### 6. CORS Tightening (`backend/app/main.py`)

- Explicit origins only via `CORS_ORIGINS` (default `http://localhost:3000,http://127.0.0.1:3000`; wildcard `*` entries are stripped in `config.py`).
- `allow_credentials=False` (no cookie authentication flow exists).
- Explicit methods: `GET`, `POST`, `DELETE`, `OPTIONS`.
- Explicit headers: `Content-Type`, `Accept`.

### 7. Public Demo Mode (`PUBLIC_DEMO_MODE=true`)

On the public portfolio deployment:

- `POST /api/v1/scraper/extract` does **not** persist scraped results into the shared SQLite database.
- All `/api/v1/history*` endpoints return HTTP `403` (`"Shared scrape history is disabled in public demo mode."`).
- The React frontend detects the `403` via `ApiError`, displays `PUBLIC DEMO • BROWSER ONLY`, skips server history calls, and keeps query history exclusively inside each visitor's browser `localStorage`.
- **Honest privacy note**: Users do not see one another's history through the app, and clearing browser storage removes local history. However, submitted URLs are still sent to the backend to perform scraping, and standard hosting/network infrastructure logs may still exist. Public demo mode is a privacy-protective UX safeguard, not an anonymity tool.

### 8. Secrets & Git Hygiene

- `.gitignore` excludes `.env`, `.env.*` (preserving `!.env.example`), `*.pem`, `*.key`, `*.db`, `*.db-wal`, `*.db-shm`, `*.sqlite`, `*.sqlite3*`, `.venv/`, `node_modules/`, `dist/`, `test-results/`, `playwright-report/`, and `.playwright/`.
- No secret patterns were found in tracked files during repository review.
- `VITE_API_BASE_URL` is a public build-time variable embedded into the client bundle and must never hold secrets.

## Known Security & Compliance Limitations

1. **No authentication / API keys**: ScrapeFlow is intentionally an open portfolio demo bounded by rate limits and resource caps.
2. **Playwright egress isolation**: Enabling `ENABLE_DYNAMIC_RENDERING=true` in a cloud VPC requires network-level egress blocking against private/metadata IPs.
3. **CSV formula injection not sanitized**: Exported CSV cells preserve raw scraped strings (nested objects/lists are JSON-encoded), so opening untrusted scraped content in spreadsheet apps should be done with caution.
4. **No automated `robots.txt` enforcement**: `USER_AGENT` currently reads `ScrapeCode/1.0 (+respects-robots-txt)` as a legacy label, but the engine does not fetch or enforce `robots.txt` rules yet.
5. **In-memory rate limiting**: Counters reset on container restart/sleep and are single-process only.
6. **Public demo `DELETE /api/v1/history` / `GET /api/v1/history`**: Disabled via `403` in public demo mode; local mode remains intentionally unauthenticated for single-user development.
