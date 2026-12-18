const rawApiBase = import.meta.env.VITE_API_BASE_URL || '/api/v1';
const API_BASE = rawApiBase.replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function parseErrorDetail(response) {
  try {
    const data = await response.json();
    if (typeof data?.detail === 'string') return data.detail;
    if (Array.isArray(data?.detail)) {
      return data.detail
        .map((err) => `${err.loc?.slice(1).join('.') || 'field'}: ${err.msg}`)
        .join('; ');
    }
    if (typeof data?.error === 'string') return data.error;
  } catch {
    // Ignore non-JSON error body
  }
  if (
    response.status === 404 &&
    API_BASE === '/api/v1' &&
    typeof window !== 'undefined' &&
    window.location.hostname.endsWith('.vercel.app')
  ) {
    return 'Backend API is not configured. Set VITE_API_BASE_URL in Vercel and redeploy.';
  }
  return `Request failed with HTTP ${response.status}`;
}

export async function extractUrl({
  url,
  itemSelector = null,
  fields = null,
  nextPageSelector = null,
  maxPages = 1,
  renderJs = false,
}) {
  const body = {
    url,
    max_pages: maxPages,
    render_js: renderJs,
  };

  if (itemSelector) body.item_selector = itemSelector;
  if (fields) body.fields = fields;
  if (nextPageSelector) body.next_page_selector = nextPageSelector;

  const response = await fetch(`${API_BASE}/scraper/extract`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new ApiError(await parseErrorDetail(response), response.status);
  }

  return response.json();
}

export async function fetchHistory(limit = 25) {
  const response = await fetch(`${API_BASE}/history?limit=${limit}`);
  if (!response.ok) {
    throw new ApiError(await parseErrorDetail(response), response.status);
  }
  return response.json();
}

export async function fetchHistoryItem(entryId) {
  const response = await fetch(`${API_BASE}/history/${entryId}`);
  if (!response.ok) {
    throw new ApiError(await parseErrorDetail(response), response.status);
  }
  return response.json();
}

export async function deleteHistoryItem(entryId) {
  const response = await fetch(`${API_BASE}/history/${entryId}`, { method: 'DELETE' });
  if (!response.ok) {
    throw new ApiError(await parseErrorDetail(response), response.status);
  }
  return response.json();
}

export async function clearBackendHistory() {
  const response = await fetch(`${API_BASE}/history`, { method: 'DELETE' });
  if (!response.ok) {
    throw new ApiError(await parseErrorDetail(response), response.status);
  }
  return response.json();
}

export async function downloadExport(format, filename, records) {
  const response = await fetch(`${API_BASE}/export/${format}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename, records }),
  });

  if (!response.ok) {
    throw new ApiError(await parseErrorDetail(response), response.status);
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `${filename}.${format}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}
