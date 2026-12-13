/**
 * Pure HTML extraction module, decoupled from HTTP transport and API layers.
 * Accepts any DOM Document-like object (e.g. browser DOMParser or server-side JSDOM).
 */

function defaultParseHtml(html) {
  if (typeof DOMParser !== 'undefined') {
    return new DOMParser().parseFromString(html, 'text/html');
  }
  throw new Error('No HTML parser available. Pass a `parseHtml` adapter in server environments.');
}

function cleanText(value) {
  return (value || '').replace(/\s+/g, ' ').trim();
}

function resolveUrl(raw, baseUrl) {
  if (!raw) return '';
  try {
    return new URL(raw, baseUrl).href;
  } catch {
    return raw;
  }
}

export function extractFromDocument(doc, { baseUrl, extractOptions = ['titles'], customSelector = '' } = {}) {
  const targets = new Set(extractOptions);
  const output = {};

  if (targets.has('titles')) {
    const titleEl = doc.querySelector('title');
    const ogTitle = doc.querySelector('meta[property="og:title"]')?.getAttribute('content');
    output.titles = {
      documentTitle: cleanText(titleEl?.textContent),
      ogTitle: cleanText(ogTitle),
    };
  }

  if (targets.has('headings')) {
    output.headings = Array.from(doc.querySelectorAll('h1, h2, h3, h4, h5, h6'))
      .map((el) => ({
        level: el.tagName.toLowerCase(),
        text: cleanText(el.textContent),
      }))
      .filter((item) => item.text.length > 0);
  }

  if (targets.has('links')) {
    output.links = Array.from(doc.querySelectorAll('a[href]'))
      .map((el) => ({
        text: cleanText(el.textContent),
        href: resolveUrl(el.getAttribute('href'), baseUrl),
      }))
      .filter((item) => item.href);
  }

  if (targets.has('images')) {
    output.images = Array.from(doc.querySelectorAll('img[src]'))
      .map((el) => ({
        alt: cleanText(el.getAttribute('alt')),
        src: resolveUrl(el.getAttribute('src'), baseUrl),
      }))
      .filter((item) => item.src);
  }

  if (targets.has('tables')) {
    output.tables = Array.from(doc.querySelectorAll('table')).map((table) => {
      const headers = Array.from(table.querySelectorAll('thead th, tr:first-child th')).map((th) =>
        cleanText(th.textContent)
      );
      const rows = Array.from(table.querySelectorAll('tbody tr, tr'))
        .map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => cleanText(td.textContent)))
        .filter((cells) => cells.length > 0);
      return { headers, rows };
    });
  }

  if (targets.has('custom') && customSelector.trim()) {
    output.custom = Array.from(doc.querySelectorAll(customSelector.trim())).map((el) => ({
      tag: el.tagName.toLowerCase(),
      text: cleanText(el.textContent),
    }));
  }

  return output;
}

export function extractFromHtml(html, options = {}, parseHtml = defaultParseHtml) {
  const doc = parseHtml(html);
  return extractFromDocument(doc, options);
}
