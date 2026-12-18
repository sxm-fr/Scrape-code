# ScrapeFlow Screenshots

These screenshots are genuine captures of the running ScrapeFlow React + FastAPI application taken at `1440 × 900` via headless Playwright Chromium against the isolated local fixture backend (`tests/e2e/e2e_backend.py`) so no third-party site data or secrets are included.

| File | Description |
| :--- | :--- |
| [`01-main-interface.png`](01-main-interface.png) | Landing interface in Public Demo Mode (`PUBLIC DEMO • BROWSER ONLY` banner and privacy notice in sidebar). |
| [`02-selector-config.png`](02-selector-config.png) | Expanded CSS selector & pagination builder with `item_selector`, custom `fields` (`title`, `price`), `next_page_selector`, and `max_pages`. |
| [`03-scraping-results.png`](03-scraping-results.png) | Multi-page extraction results (`2 PAGES`, `HTTP 200`, `3 extracted items`) with `CSV`, `JSON`, and `Copy` actions and formatted JSON output. |
| [`04-history-and-warnings.png`](04-history-and-warnings.png) | Local History mode (`LOCAL SESSION`, `2 queries saved`) showing amber extraction warnings for unmatched selectors and stopped pagination. |

## Optional Manual Captures

If you want to showcase the live production deployment and downloaded export files as well:

1. **Live `books.toscrape.com` run** on `https://scrape-code-ebon.vercel.app/` (showing real live extracted books in `PUBLIC DEMO • BROWSER ONLY` mode).
2. **Downloaded CSV export** opened in Excel, Numbers, or VS Code (showing UTF-8 BOM handling and clean columns).
3. **Downloaded JSON export** previewed in an editor (showing Unicode preservation such as `£` prices and indentation).
