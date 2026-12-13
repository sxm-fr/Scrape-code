import { SCRAPER_CONFIG } from './config.js';
import { validateTargetUrl, assertPublicDnsResolution } from './security.js';
import { checkRobotsPolicy, HostRateLimiter, detectAccessRestrictions } from './ethics.js';
import { safeFetchHtml, ScrapeError } from './fetcher.js';
import { extractFromHtml } from './extractor.js';

const defaultRateLimiter = new HostRateLimiter();

/**
 * Standalone scraping engine decoupled from any API or UI framework.
 * Coordinates SSRF validation, DNS checks, robots.txt compliance, rate limiting,
 * bounded fetching, access-restriction detection, and structured extraction.
 */
export async function scrapeUrl(
  rawUrl,
  {
    extractOptions = ['titles', 'headings', 'links'],
    customSelector = '',
    respectRobots = true,
  } = {},
  {
    fetchFn = globalThis.fetch,
    dnsLookup = null,
    parseHtml = undefined,
    rateLimiter = defaultRateLimiter,
  } = {}
) {
  const startedAt = Date.now();

  try {
    const validation = validateTargetUrl(rawUrl);
    if (!validation.valid) {
      throw new ScrapeError(validation.code, validation.error);
    }

    const { url, parsed } = validation;

    if (dnsLookup) {
      await assertPublicDnsResolution(parsed.hostname, dnsLookup);
    }

    let crawlDelayMs = 0;
    if (respectRobots) {
      const robots = await checkRobotsPolicy(
        parsed.origin,
        parsed.pathname,
        fetchFn,
        SCRAPER_CONFIG.userAgent
      );
      if (!robots.allowed) {
        throw new ScrapeError(
          'ROBOTS_DISALLOWED',
          `Blocked by ${parsed.origin}/robots.txt policy.`
        );
      }
      crawlDelayMs = robots.crawlDelayMs;
    }

    const rate = rateLimiter.checkAndRecord(parsed.hostname, crawlDelayMs);
    if (!rate.allowed) {
      throw new ScrapeError(
        'RATE_LIMITED',
        `Rate limit active for ${parsed.hostname}. Retry in ${Math.ceil(rate.retryAfterMs / 1000)}s.`
      );
    }

    const response = await safeFetchHtml(url, { fetchFn, dnsLookup });

    const restriction = detectAccessRestrictions(response.status, response.html);
    if (restriction.restricted) {
      throw new ScrapeError(restriction.code, restriction.reason, response.status);
    }

    if (response.status >= 400) {
      throw new ScrapeError(
        'SITE_UNAVAILABLE',
        `Target returned HTTP ${response.status}.`,
        response.status
      );
    }

    const data = extractFromHtml(
      response.html,
      { baseUrl: response.url, extractOptions, customSelector },
      parseHtml
    );

    return {
      ok: true,
      url: response.url,
      status: response.status,
      timingMs: Date.now() - startedAt,
      data,
    };
  } catch (err) {
    return {
      ok: false,
      url: rawUrl,
      status: err?.status ?? null,
      timingMs: Date.now() - startedAt,
      error: {
        code: err?.code || 'SCRAPE_FAILED',
        message: err?.message || 'Unexpected scraping error.',
      },
    };
  }
}
