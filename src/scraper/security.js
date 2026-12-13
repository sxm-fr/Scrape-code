import { SCRAPER_CONFIG } from './config.js';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

const BLOCKED_SUFFIXES = ['.local', '.internal', '.localhost', '.arpa'];

/**
 * Checks whether an IPv4 address belongs to a private, loopback, link-local,
 * CGNAT, multicast, or reserved range (SSRF protection).
 */
export function isPrivateOrReservedIPv4(ip) {
  const parts = ip.split('.');
  if (parts.length !== 4) return false;

  const octets = parts.map((part) => {
    if (!/^\d+$/.test(part)) return NaN;
    return Number(part);
  });

  if (octets.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return false;

  const [a, b] = octets;

  if (a === 0) return true; // 0.0.0.0/8 (current network)
  if (a === 10) return true; // 10.0.0.0/8 (RFC 1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC 1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC 1918)
  if (a === 192 && b === 0 && octets[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && octets[2] === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmarking)
  if (a === 198 && b === 51 && octets[2] === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
  if (a === 203 && b === 0 && octets[2] === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
  if (a >= 224) return true; // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved

  return false;
}

/**
 * Checks whether an IPv6 address (with or without brackets) is loopback,
 * unspecified, link-local, unique-local, or an IPv4-mapped private address.
 */
export function isPrivateOrReservedIPv6(rawIp) {
  const ip = rawIp.replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  if (!ip.includes(':')) return false;

  if (ip === '::' || ip === '::1') return true;
  if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // fc00::/7 ULA
  if (/^fe[89ab]/.test(ip)) return true; // fe80::/10 link-local

  if (ip.startsWith('::ffff:')) {
    const mapped = ip.slice('::ffff:'.length);
    if (mapped.includes('.')) {
      return isPrivateOrReservedIPv4(mapped);
    }
  }

  return false;
}

/**
 * Blocks bare integer, octal, or hex IP literals (e.g. 2130706433 or 0x7f000001)
 * often used to bypass naive hostname checks in SSRF attacks.
 */
function isObfuscatedIpLiteral(hostname) {
  return /^(0x[0-9a-f]+|\d+|0[0-7]+)$/i.test(hostname);
}

/**
 * Returns true if the hostname points to a local, internal, or private address.
 */
export function isBlockedHostname(rawHostname) {
  const hostname = rawHostname.toLowerCase().replace(/\.+$/, '');
  if (!hostname) return true;

  if (BLOCKED_HOSTNAMES.has(hostname)) return true;
  if (BLOCKED_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) return true;
  if (isObfuscatedIpLiteral(hostname)) return true;
  if (isPrivateOrReservedIPv4(hostname)) return true;
  if (isPrivateOrReservedIPv6(hostname)) return true;

  return false;
}

/**
 * Normalizes and validates a target URL against syntax and SSRF rules.
 * Returns { valid: true, url, parsed } or { valid: false, code, error }.
 */
export function validateTargetUrl(rawUrl) {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) {
    return { valid: false, code: 'INVALID_URL', error: 'Please enter a URL.' };
  }

  if (/\s/.test(trimmed)) {
    return { valid: false, code: 'INVALID_URL', error: 'URLs cannot contain spaces.' };
  }

  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const candidate = hasExplicitScheme ? trimmed : `https://${trimmed}`;

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      valid: false,
      code: 'INVALID_URL',
      error: 'Enter a valid URL (e.g. https://example.com).',
    };
  }

  if (!SCRAPER_CONFIG.allowedProtocols.includes(parsed.protocol)) {
    return {
      valid: false,
      code: 'INVALID_URL',
      error: 'Only http:// and https:// URLs are supported.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      code: 'SSRF_BLOCKED',
      error: 'URLs with embedded credentials are not allowed.',
    };
  }

  if (isBlockedHostname(parsed.hostname)) {
    return {
      valid: false,
      code: 'SSRF_BLOCKED',
      error: 'Private, internal, or local network addresses are blocked.',
    };
  }

  if (!parsed.hostname.includes('.')) {
    return {
      valid: false,
      code: 'INVALID_URL',
      error: 'Enter a valid public domain (e.g. https://example.com).',
    };
  }

  return { valid: true, url: parsed.href, parsed };
}

/**
 * Server-side DNS resolution guard to prevent DNS rebinding and indirect SSRF.
 * Pass Node's `dns.promises.lookup` (with `{ all: true }`) as `lookupFn`.
 */
export async function assertPublicDnsResolution(hostname, lookupFn) {
  if (typeof lookupFn !== 'function') return;

  const records = await lookupFn(hostname, { all: true });
  const list = Array.isArray(records) ? records : [records];

  if (list.length === 0) {
    throw new Error(`DNS resolution returned no addresses for ${hostname}`);
  }

  for (const record of list) {
    const address = typeof record === 'string' ? record : record?.address;
    if (!address || isPrivateOrReservedIPv4(address) || isPrivateOrReservedIPv6(address)) {
      const err = new Error(`Blocked resolved private/reserved IP (${address}) for ${hostname}`);
      err.code = 'SSRF_BLOCKED';
      throw err;
    }
  }
}
