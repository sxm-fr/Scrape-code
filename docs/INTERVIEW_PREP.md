# ScrapeFlow Interview Preparation

Technical talking points and sample answers grounded strictly in the actual ScrapeFlow implementation.

---

## 1. Why did you build ScrapeFlow?
**Answer:** I wanted a portfolio project that goes beyond basic CRUD and demonstrates real full-stack engineering concerns: input validation, SSRF mitigation, resource limits, external I/O failure handling, structured exports, automated testing, and free-tier deployment. ScrapeFlow lets users enter a public URL, optionally define CSS selectors (`item_selector`, `fields` with `@attr` extraction) and pagination, inspect warnings/output in a clean interface, and export structured JSON or CSV.

## 2. Why React + Vite on the frontend and FastAPI on the backend?
**Answer:**
- **React + Vite** provides fast local HMR, component modularity (`PromptBar`, `PromptFeed`, `HistorySidebar`, `api.js`), and a static `dist/` output that deploys effortlessly to Vercel's CDN at zero cost.
- **FastAPI** gives native `async`/`await` I/O for HTTPX and Playwright, strict request/response validation via Pydantic v2 (`extra="forbid"`), automatic OpenAPI/Swagger docs at `/docs`, dependency/middleware composition (`RequestBodyLimitMiddleware`, `CORSMiddleware`, SlowAPI), and clean HTTP status-code mapping.

## 3. Walk me through how the scraper works end to end.
**Answer:**
1. The frontend sends `POST /api/v1/scraper/extract` with `url`, optional `item_selector` + `fields`, optional `next_page_selector` + `max_pages`, and `render_js`.
2. FastAPI enforces the `256 KB` body cap, CORS policy, `10/minute` SlowAPI limit, Pydantic bounds, selector pairing (`item_selector` and `fields` must both be set or both omitted), and the `ENABLE_DYNAMIC_RENDERING` kill switch.
3. `scraper_engine.scrape_website()` validates the URL, loops up to `max_pages` (capped at `10`) with `visited_urls` loop detection, and fetches HTML via either IP-pinned HTTPX (static) or Playwright Chromium (dynamic, when enabled).
4. `extractor.py` parses the HTML with BeautifulSoup4, extracts metadata, headings, resolved links/images, and custom CSS-selector fields (supporting `selector @attr` syntax plus special `title` attribute / `star-rating` class handling), capping per-page and scrape-wide counts and recording deduplicated warnings.
5. In local mode (`PUBLIC_DEMO_MODE=false`), the backend saves the run in SQLite (WAL mode, capped at `MAX_HISTORY_ENTRIES`). In public demo mode, shared persistence is skipped and results return directly to the user's browser `localStorage`.

## 4. How do you prevent SSRF (including DNS rebinding)?
**Answer:** Defense in depth across four layers:
1. **URL parsing (`validate_public_url`)**: allows only `http`/`https`, rejects embedded credentials (`user:pass@host`), and blocks known local/metadata hostnames and suffixes (`.local`, `.internal`, `.localhost`, `.arpa`).
2. **DNS & IP validation (`resolve_and_validate_ips` / `_is_disallowed_ip`)**: resolves every A/AAAA record and rejects if *any* IP is non-global, private, loopback, link-local, multicast, reserved, unspecified, IPv4-mapped IPv6 (`::ffff:127.0.0.1`), or translates inside the **NAT64 prefix (`64:ff9b::/96`)** to a non-global IPv4 address.
3. **TCP IP pinning (`_SSRFSafeNetworkBackend`)**: for static HTTPX fetches, I wrapped `httpcore`'s `AutoBackend` so TCP connects directly to the validated IP string instead of re-resolving DNS—eliminating the TOCTOU / DNS-rebinding window. Unix sockets are blocked.
4. **Manual redirects**: `follow_redirects=False` with at most `3` manual hops, re-validating every `Location` target before requesting it.

*Follow-up honesty:* For Playwright (`render_js=true`), Chromium resolves DNS independently, so route interception alone cannot fully eliminate DNS rebinding. That is why production needs network egress isolation blocking private/metadata IPs, and why `ENABLE_DYNAMIC_RENDERING` defaults to `false` on Render Free.

## 5. How does rate limiting work, and what happens behind a reverse proxy?
**Answer:** I use SlowAPI with endpoint-specific quotas: `10/minute` on `/api/v1/scraper/extract`, `30/minute` on `/api/v1/export/*`, `60/minute` on history reads, and `20/minute` on history deletes. The custom `get_client_ip()` key function ignores `X-Forwarded-For` by default so attackers cannot spoof arbitrary IPs to bypass limits. Only when the direct TCP peer matches an explicitly configured `TRUSTED_PROXY_IPS` CIDR does it walk `X-Forwarded-For` right-to-left and pick the first untrusted IP. Because storage is in-memory, the Docker container runs `--workers 1`.

## 6. How are resource limits enforced to avoid DoS or runaway memory?
**Answer:** At every boundary:
- **Ingress**: `RequestBodyLimitMiddleware` caps request bodies at `256 KB` (both `Content-Length` and streamed chunks return `413`).
- **Schema**: `ScrapeRequest` enforces `512`-char selectors, `25` custom fields, `64`-char field names, and `max_pages` 1–10.
- **Network**: `15s` static timeout, `20s` Playwright timeout, `3` max redirects, `2 MB` streamed HTML cap, `100` browser requests/session, `10 MB` browser transfer/session, media/font aborting, and HTML content-type filtering (`415`).
- **Extraction**: per-page caps (`500` items/fields/links, `250` images, `100` headings/type), scrape-wide caps (`2,000` items/fields/links, `1,000` images, `500` headings/type), `10,000`-char value cap, and `100` deduplicated warnings.
- **Storage**: SQLite prunes to `MAX_HISTORY_ENTRIES` (`100` default) on every insert.

## 7. Why does Public Demo Mode exist?
**Answer:** Initially, SQLite history was global and unauthenticated—great for local single-user dev, unsafe on a public URL because anyone could read or wipe someone else's scrape runs. Rather than building fake user isolation from an arbitrary client-supplied header, I added `PUBLIC_DEMO_MODE=true`. It skips shared DB writes, returns HTTP `403` on `/api/v1/history*`, and signals the React UI to fall back gracefully to browser-only `localStorage` with an explicit `PUBLIC DEMO • BROWSER ONLY` banner.

## 8. How do JSON and CSV exports work?
**Answer:** The frontend posts the currently displayed records to `POST /api/v1/export/json` or `/csv`. Filenames are sanitized to `[a-zA-Z0-9._-]+` and returned with `Content-Disposition: attachment`. JSON uses `indent=2, ensure_ascii=False` to preserve Unicode (e.g., `£`, accented names). CSV uses `io.StringIO(newline="")`, collects ordered union fieldnames across records, skips blank headers for empty objects, JSON-serializes nested dicts/lists via `_normalize_csv_value()`, and prepends a UTF-8 BOM (`\ufeff`) for clean Excel opening.

## 9. How is ScrapeFlow deployed, and why not put everything on Vercel?
**Answer:** The Vite frontend builds to static assets on Vercel (`https://scrape-code-ebon.vercel.app/`), reading `VITE_API_BASE_URL` at build time. The FastAPI backend runs in Docker on Render Free (`python:3.12-slim-bookworm`, non-root `appuser`, `libatomic1` installed before Playwright, `--workers 1 --proxy-headers`, `/health` check) because Playwright Chromium OS dependencies and persistent SQLite (in non-demo mode) do not fit Vercel's serverless function model. Strict CORS connects only the Vercel origin with `allow_credentials=False`.

## 10. What are the honest limitations and next improvements?
**Answer:**
- **Limitations**: No authentication; Render Free sleeps when idle and has ephemeral `/tmp` storage; dynamic rendering is disabled in public demo mode (memory + egress-isolation constraints); in-memory rate limits are single-worker; automatic `robots.txt` enforcement and CSV formula-injection neutralization are not implemented yet.
- **Next steps**: Authentication with per-user persistent database (e.g., Postgres), Redis-backed distributed rate limiting, isolated egress proxy/worker for Playwright, `robots.txt` compliance check, CSV formula neutralization, extraction presets, and background job queues for larger multi-page scrapes.
