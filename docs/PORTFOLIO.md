# ScrapeFlow Portfolio & Resume Assets

All statements below are strictly verified against the repository and deployment state (no fabricated metrics, user counts, or benchmarks).

---

## Portfolio Project Description

**Project Name:** ScrapeFlow  
**Live Demo:** https://scrape-code-ebon.vercel.app/  
**GitHub Repository:** https://github.com/sxm-fr/Scrape-code  

**Short Summary:**  
ScrapeFlow is a full-stack, SSRF-hardened web scraping application that turns any public URL into structured JSON or Excel-ready CSV through an interactive dark-mode interface. Users can run zero-config metadata/link extraction or define custom CSS selectors, `@attr` extractions, and multi-page pagination—with explicit warnings, resource limits, and browser-local privacy in public demo mode.

**Tech Stack:**  
React 19, Vite 6, Tailwind CSS 3, JavaScript, FastAPI, Python, HTTPX, BeautifulSoup4, Playwright, Pydantic v2, SlowAPI, SQLite (WAL), Docker, Vercel, Render

**Key Features:**
- Static HTML extraction and optional Playwright headless Chromium rendering (gated via feature flag in public demo).
- Custom CSS-selector builder (`item_selector`, up to 25 custom `fields`, `@attr` extraction, and pagination up to 10 pages).
- Formatted UTF-8 JSON and RFC 4180 CSV (with UTF-8 BOM and JSON-encoded nested values) exports.
- Dual history model: SQLite WAL persistence with retention cap locally, and `PUBLIC_DEMO_MODE` (`PUBLIC DEMO • BROWSER ONLY`) keeping queries strictly in browser `localStorage`.

**Security Engineering Highlights:**
- Multi-layer SSRF protection blocking local/private/link-local/reserved IPs, IPv4-mapped IPv6, and NAT64 (`64:ff9b::/96`) private translations.
- TCP IP-pinned static transport (`_SSRFSafeNetworkBackend`) to prevent DNS-rebinding TOCTOU windows, plus manual redirect validation (max 3 hops).
- Trusted-proxy-aware SlowAPI rate limiting (ignores spoofed `X-Forwarded-For` headers unless peer matches configured `TRUSTED_PROXY_IPS`), `256 KB` ASGI request body cap, strict CORS, and per-page/scrape-wide extraction caps.

---

## Resume Project Entry

**ScrapeFlow | React, FastAPI, Python, Playwright, SQLite**  
[Live Demo](https://scrape-code-ebon.vercel.app/) | [GitHub](https://github.com/sxm-fr/Scrape-code)

- Engineered a full-stack web scraping platform with a React 19/Vite frontend on Vercel and a Dockerized FastAPI backend on Render, supporting CSS-selector item extraction, `@attr` parsing, multi-page pagination, and UTF-8 JSON/CSV exports.
- Hardened against SSRF and DNS rebinding by validating all DNS records (including IPv4-mapped IPv6 and NAT64 `64:ff9b::/96` ranges), pinning static HTTPX TCP connections to validated public IPs, manually validating redirects (max 3 hops), and enforcing explicit per-page/scrape-wide resource caps and a 256 KB ASGI body limit.
- Implemented trusted-proxy-only SlowAPI rate limiting, strict CORS, a `PUBLIC_DEMO_MODE` privacy boundary that disables shared server-side history in favor of browser-local `localStorage`, and an `ENABLE_DYNAMIC_RENDERING` kill switch for Playwright.
- Built deterministic test coverage with 150 backend `pytest` tests (security, SSRF redirects, extractor limits, pagination, dynamic renderer guards, CORS, rate limiting, SQLite WAL/retention) and 16 Playwright E2E tests against an isolated fixture backend.

---

## Suggested GitHub Repository Metadata

**Repository Description:**
> Full-stack, SSRF-hardened web scraping app built with React, Vite, FastAPI, Playwright, and SQLite — supporting CSS-selector extraction, pagination, CSV/JSON export, and public demo mode.

**Suggested Topics:**
`web-scraping` `fastapi` `react` `vite` `python` `playwright` `beautifulsoup` `sqlite` `ssrf-protection` `docker` `tailwindcss` `full-stack` `portfolio-project`
