import { SCRAPER_CONFIG } from './config.js';
import { validateTargetUrl, assertPublicDnsResolution } from './security.js';

export class ScrapeError extends Error {
  constructor(code, message, status = null) {
    super(message);
    this.name = 'ScrapeError';
    this.code = code;
    this.status = status;
  }
}

/**
 * Reads a fetch Response body up to `maxBytes` to avoid large downloads or OOM.
 */
async function readBoundedText(response, maxBytes) {
  const contentLength = Number(response.headers.get('content-length') || 0);
  if (contentLength > maxBytes) {
    throw new ScrapeError(
      'RESPONSE_TOO_LARGE',
      `Response size (${contentLength} bytes) exceeds ${maxBytes} byte limit.`
    );
  }

  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    if (text.length > maxBytes) {
      throw new ScrapeError(
        'RESPONSE_TOO_LARGE',
        `Response exceeds ${maxBytes} byte limit.`
      );
    }
    return text;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let result = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new ScrapeError(
        'RESPONSE_TOO_LARGE',
        `Response exceeded ${maxBytes} byte download limit.`
      );
    }
    result += decoder.decode(value, { stream: true });
  }

  return result + decoder.decode();
}

/**
 * Fetches an HTML document with timeout protection, bounded body size,
 * Content-Type enforcement, and SSRF-checked manual redirect following.
 */
export async function safeFetchHtml(
  initialUrl,
  {
    fetchFn = globalThis.fetch,
    dnsLookup = null,
    timeoutMs = SCRAPER_CONFIG.timeoutMs,
    maxBytes = SCRAPER_CONFIG.maxResponseBytes,
    maxRedirects = SCRAPER_CONFIG.maxRedirects,
    userAgent = SCRAPER_CONFIG.userAgent,
  } = {}
) {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const validation = validateTargetUrl(currentUrl);
    if (!validation.valid) {
      throw new ScrapeError(validation.code, validation.error);
    }

    if (dnsLookup) {
      await assertPublicDnsResolution(validation.parsed.hostname, dnsLookup);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response;
    try {
      response = await fetchFn(validation.url, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': userAgent,
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
        },
        signal: controller.signal,
      });
    } catch (err) {
      if (err?.name === 'AbortError') {
        throw new ScrapeError('TIMEOUT', `Request timed out after ${timeoutMs}ms.`);
      }
      throw new ScrapeError(
        'SITE_UNAVAILABLE',
        `Unable to reach ${validation.parsed.hostname}: ${err?.message || 'Network error'}`
      );
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        throw new ScrapeError('SITE_UNAVAILABLE', 'Redirect response missing Location header.', response.status);
      }
      if (hop === maxRedirects) {
        throw new ScrapeError('SITE_UNAVAILABLE', `Exceeded maximum redirect limit (${maxRedirects}).`);
      }
      currentUrl = new URL(location, validation.url).href;
      continue;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const isHtml = SCRAPER_CONFIG.allowedContentTypes.some((type) => contentType.includes(type));
    if (contentType && !isHtml && response.ok) {
      throw new ScrapeError(
        'UNSUPPORTED_CONTENT_TYPE',
        `Unsupported Content-Type "${contentType}". Expected HTML.`
      );
    }

    const html = await readBoundedText(response, maxBytes);
    return {
      url: validation.url,
      status: response.status,
      headers: response.headers,
      html,
    };
  }

  throw new ScrapeError('SITE_UNAVAILABLE', 'Too many redirects.');
}
