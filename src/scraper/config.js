/**
 * Centralized configuration & safety limits for the scraping engine.
 */
export const SCRAPER_CONFIG = {
  userAgent: 'DropAndScrapeBot/1.0 (+respects-robots-txt)',
  allowedProtocols: ['http:', 'https:'],
  allowedContentTypes: ['text/html', 'application/xhtml+xml'],
  timeoutMs: 10_000,
  robotsTimeoutMs: 4_000,
  maxResponseBytes: 2 * 1024 * 1024, // 2 MB cap to prevent large downloads
  maxRedirects: 3,
  robotsCacheTtlMs: 15 * 60 * 1000, // 15 minutes
  minHostIntervalMs: 1_000, // 1 req/sec default polite crawl interval
  rateLimitWindowMs: 60_000,
  rateLimitMaxPerWindow: 20,
};
