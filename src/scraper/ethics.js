import { SCRAPER_CONFIG } from './config.js';

const robotsCache = new Map();

/**
 * Parses a robots.txt file into Allow, Disallow, and Crawl-delay rules
 * matching either our bot's user-agent or the wildcard `*` group.
 */
export function parseRobotsTxt(content, userAgent = SCRAPER_CONFIG.userAgent) {
  const botToken = userAgent.split('/')[0].toLowerCase();
  const lines = content.split(/\r?\n/);

  const groups = [];
  let currentGroup = null;

  for (const rawLine of lines) {
    const line = rawLine.split('#')[0].trim();
    if (!line) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const field = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (field === 'user-agent') {
      if (!currentGroup || currentGroup.hasDirectives) {
        currentGroup = { agents: [], allow: [], disallow: [], crawlDelayMs: 0, hasDirectives: false };
        groups.push(currentGroup);
      }
      currentGroup.agents.push(value.toLowerCase());
      continue;
    }

    if (!currentGroup) continue;
    currentGroup.hasDirectives = true;

    if (field === 'disallow' && value) {
      currentGroup.disallow.push(value);
    } else if (field === 'allow' && value) {
      currentGroup.allow.push(value);
    } else if (field === 'crawl-delay') {
      const seconds = Number(value);
      if (Number.isFinite(seconds) && seconds > 0) {
        currentGroup.crawlDelayMs = Math.min(seconds * 1000, 30_000);
      }
    }
  }

  const specific = groups.filter((g) => g.agents.some((a) => a !== '*' && botToken.includes(a)));
  const wildcard = groups.filter((g) => g.agents.includes('*'));
  const activeGroups = specific.length > 0 ? specific : wildcard;

  return {
    allow: activeGroups.flatMap((g) => g.allow),
    disallow: activeGroups.flatMap((g) => g.disallow),
    crawlDelayMs: activeGroups.reduce((max, g) => Math.max(max, g.crawlDelayMs), 0),
  };
}

function matchesRule(pathname, pattern) {
  if (!pattern) return false;
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*');
  const anchored = pattern.endsWith('$') ? `^${escaped.slice(0, -2)}$` : `^${escaped}`;
  return new RegExp(anchored).test(pathname);
}

/**
 * Evaluates whether a pathname is permitted by parsed robots.txt rules.
 * Longest-match wins; Allow takes precedence on ties.
 */
export function isPathAllowed(rules, pathname = '/') {
  if (!rules) return true;

  let bestAllow = -1;
  for (const rule of rules.allow || []) {
    if (matchesRule(pathname, rule)) {
      bestAllow = Math.max(bestAllow, rule.length);
    }
  }

  let bestDisallow = -1;
  for (const rule of rules.disallow || []) {
    if (matchesRule(pathname, rule)) {
      bestDisallow = Math.max(bestDisallow, rule.length);
    }
  }

  if (bestDisallow === -1) return true;
  return bestAllow >= bestDisallow;
}

/**
 * Fetches and caches /robots.txt for an origin, returning { allowed, crawlDelayMs }.
 */
export async function checkRobotsPolicy(
  origin,
  pathname,
  fetchFn = globalThis.fetch,
  userAgent = SCRAPER_CONFIG.userAgent
) {
  const now = Date.now();
  const cached = robotsCache.get(origin);
  if (cached && now - cached.fetchedAt < SCRAPER_CONFIG.robotsCacheTtlMs) {
    return {
      allowed: isPathAllowed(cached.rules, pathname),
      crawlDelayMs: cached.rules.crawlDelayMs,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SCRAPER_CONFIG.robotsTimeoutMs);

  try {
    const res = await fetchFn(`${origin}/robots.txt`, {
      method: 'GET',
      headers: { 'User-Agent': userAgent },
      signal: controller.signal,
    });

    if (!res.ok) {
      const emptyRules = { allow: [], disallow: [], crawlDelayMs: 0 };
      robotsCache.set(origin, { rules: emptyRules, fetchedAt: now });
      return { allowed: true, crawlDelayMs: 0 };
    }

    const text = (await res.text()).slice(0, 128 * 1024);
    const rules = parseRobotsTxt(text, userAgent);
    robotsCache.set(origin, { rules, fetchedAt: now });

    return {
      allowed: isPathAllowed(rules, pathname),
      crawlDelayMs: rules.crawlDelayMs,
    };
  } catch {
    return { allowed: true, crawlDelayMs: 0 };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Per-host rate limiter that enforces polite crawl delays and window caps.
 */
export class HostRateLimiter {
  constructor({
    minIntervalMs = SCRAPER_CONFIG.minHostIntervalMs,
    windowMs = SCRAPER_CONFIG.rateLimitWindowMs,
    maxPerWindow = SCRAPER_CONFIG.rateLimitMaxPerWindow,
  } = {}) {
    this.minIntervalMs = minIntervalMs;
    this.windowMs = windowMs;
    this.maxPerWindow = maxPerWindow;
    this.hosts = new Map();
  }

  checkAndRecord(hostname, crawlDelayMs = 0) {
    const now = Date.now();
    const entry = this.hosts.get(hostname) || { lastRequestAt: 0, timestamps: [] };

    entry.timestamps = entry.timestamps.filter((ts) => now - ts < this.windowMs);
    if (entry.timestamps.length >= this.maxPerWindow) {
      return {
        allowed: false,
        retryAfterMs: this.windowMs - (now - entry.timestamps[0]),
      };
    }

    const requiredGap = Math.max(this.minIntervalMs, crawlDelayMs);
    const elapsed = now - entry.lastRequestAt;
    if (entry.lastRequestAt > 0 && elapsed < requiredGap) {
      return {
        allowed: false,
        retryAfterMs: requiredGap - elapsed,
      };
    }

    entry.lastRequestAt = now;
    entry.timestamps.push(now);
    this.hosts.set(hostname, entry);
    return { allowed: true, retryAfterMs: 0 };
  }
}

const CAPTCHA_OR_AUTH_PATTERNS = [
  /g-recaptcha/i,
  /h-captcha|hcaptcha/i,
  /cf-turnstile|challenges\.cloudflare\.com/i,
  /verify you are human/i,
  /please enable cookies/i,
];

/**
 * Detects HTTP access restrictions, rate limits, authentication walls, or CAPTCHAs.
 * Ethical policy: report the restriction and stop; never attempt to bypass it.
 */
export function detectAccessRestrictions(status, htmlSnippet = '') {
  if (status === 401 || status === 403) {
    return {
      restricted: true,
      code: 'ACCESS_RESTRICTED',
      reason: `Target returned HTTP ${status} (authentication or access restriction).`,
    };
  }

  if (status === 429) {
    return {
      restricted: true,
      code: 'RATE_LIMITED',
      reason: 'Target returned HTTP 429 (Too Many Requests).',
    };
  }

  const sample = htmlSnippet.slice(0, 16_384);
  if (CAPTCHA_OR_AUTH_PATTERNS.some((pattern) => pattern.test(sample))) {
    return {
      restricted: true,
      code: 'ACCESS_RESTRICTED',
      reason: 'Target page is gated by a CAPTCHA or anti-bot challenge.',
    };
  }

  return { restricted: false };
}
