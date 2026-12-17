import { useState, useRef } from 'react';
import {
  ArrowRight,
  Link2,
  Globe,
  SlidersHorizontal,
  X,
  ClipboardPaste,
  AlertCircle,
  Plus,
} from 'lucide-react';

function normalizeAndValidateUrl(raw) {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Please enter a URL.' };
  }
  if (/\s/.test(trimmed)) {
    return { valid: false, error: 'URLs cannot contain spaces.' };
  }
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (!parsed.hostname || (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost')) {
      return { valid: false, error: 'Enter a valid domain (e.g. https://example.com).' };
    }
    return { valid: true, url: parsed.href };
  } catch {
    return { valid: false, error: 'Enter a valid URL (e.g. https://example.com).' };
  }
}

export default function PromptBar({ onSubmit, isLoading }) {
  const [urlInput, setUrlInput] = useState('');
  const [error, setError] = useState('');
  const [renderJs, setRenderJs] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [itemSelector, setItemSelector] = useState('');
  const [fieldRows, setFieldRows] = useState([{ name: '', selector: '' }]);
  const [nextPageSelector, setNextPageSelector] = useState('');
  const [maxPages, setMaxPages] = useState(1);
  const inputRef = useRef(null);

  const buildFieldsMap = () => {
    const map = {};
    for (const row of fieldRows) {
      const name = row.name.trim();
      const selector = row.selector.trim();
      if (name || selector) {
        if (!name || !selector) {
          return { error: 'Each custom field row needs both a field name and a CSS selector.' };
        }
        map[name] = selector;
      }
    }
    return { fields: Object.keys(map).length > 0 ? map : null };
  };

  const handleSubmit = (e) => {
    e?.preventDefault();
    if (isLoading) return;

    const result = normalizeAndValidateUrl(urlInput);
    if (!result.valid) {
      setError(result.error);
      inputRef.current?.focus();
      return;
    }

    const cleanItemSelector = itemSelector.trim() || null;
    const cleanNextPage = nextPageSelector.trim() || null;
    const parsedFields = buildFieldsMap();
    if (parsedFields.error) {
      setError(parsedFields.error);
      setOptionsOpen(true);
      return;
    }

    if (Boolean(cleanItemSelector) !== Boolean(parsedFields.fields)) {
      setError('Provide both an Item Selector and at least one Custom Field (or leave both empty).');
      setOptionsOpen(true);
      return;
    }

    setError('');
    onSubmit({
      prompt: result.url,
      url: result.url,
      renderJs,
      itemSelector: cleanItemSelector,
      fields: parsedFields.fields,
      nextPageSelector: cleanNextPage,
      maxPages: cleanNextPage ? Math.min(Math.max(Number(maxPages) || 1, 1), 10) : 1,
      timestamp: new Date().toLocaleTimeString(),
    });
    setUrlInput('');
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrlInput(text.trim());
        setError('');
        inputRef.current?.focus();
      }
    } catch {
      inputRef.current?.focus();
    }
  };

  const handleClear = () => {
    setUrlInput('');
    setError('');
    inputRef.current?.focus();
  };

  const updateFieldRow = (index, key, value) => {
    setFieldRows((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [key]: value } : row))
    );
    if (error) setError('');
  };

  const removeFieldRow = (index) => {
    setFieldRows((prev) => (prev.length > 1 ? prev.filter((_, idx) => idx !== index) : [{ name: '', selector: '' }]));
  };

  return (
    <div className="w-full max-w-4xl mx-auto">
      {/* Outer Glow Wrapper (animates on page load / refresh) */}
      <div className="relative rounded-2xl">
        {/* Ambient blurred edge bloom */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[2px] rounded-2xl overflow-hidden blur-md edge-glow-halo"
        >
          <div className="edge-glow-sweep" />
        </div>

        {/* Crisp 1.5px illuminated edge border ring */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-[1.5px] rounded-2xl overflow-hidden edge-glow-border"
        >
          <div className="edge-glow-sweep" />
        </div>

        {/* Main Container */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="relative rounded-2xl bg-[#121217]/95 backdrop-blur-xl border border-zinc-800/90 shadow-2xl transition-all duration-300 focus-within:border-zinc-600 focus-within:shadow-[0_0_35px_rgba(255,255,255,0.06)] corner-brackets"
        >
          {/* Top Controls Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 pb-2 border-b border-zinc-800/50">
            <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">
              HTTP / HTTPS Target
            </span>

            {/* URL Scraping Mode Toggles */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setRenderJs(!renderJs)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono transition-all ${
                  renderJs
                    ? 'bg-sky-500/10 text-sky-400 border border-sky-500/30'
                    : 'bg-zinc-900/60 text-zinc-500 border border-zinc-800 hover:text-zinc-300'
                }`}
                title="Toggle Playwright Headless JS Rendering"
              >
                <Globe className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">JS Render</span>
              </button>

              <button
                type="button"
                onClick={() => setOptionsOpen(!optionsOpen)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono transition-all ${
                  optionsOpen || itemSelector.trim() || nextPageSelector.trim()
                    ? 'bg-purple-500/10 text-purple-400 border border-purple-500/30'
                    : 'bg-zinc-900/60 text-zinc-500 border border-zinc-800 hover:text-zinc-300'
                }`}
                title="Configure CSS Selectors & Pagination"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Selectors</span>
              </button>
            </div>
          </div>

          {/* URL Input Row */}
          <div className="px-4 py-3.5">
            <div
              className={`flex items-center gap-2.5 rounded-xl bg-zinc-950/70 border px-3.5 py-2.5 transition-colors ${
                error
                  ? 'border-red-500/60 focus-within:border-red-400'
                  : 'border-zinc-800/80 focus-within:border-sky-500/50'
              }`}
            >
              <Link2
                className={`w-4 h-4 shrink-0 transition-colors ${
                  error ? 'text-red-400' : urlInput.trim() ? 'text-sky-400' : 'text-zinc-500'
                }`}
              />

              <input
                ref={inputRef}
                type="text"
                inputMode="url"
                autoComplete="url"
                spellCheck={false}
                data-url-input="true"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  if (error) setError('');
                }}
                placeholder="https://example.com/page"
                aria-label="Target URL"
                className="w-full bg-transparent text-zinc-100 placeholder-zinc-500 font-mono text-sm md:text-base focus:outline-none focus:ring-0"
              />

              {urlInput && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="p-1 rounded-md text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800/80 transition-colors"
                  title="Clear URL"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="submit"
                disabled={isLoading || !urlInput.trim()}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono text-xs font-medium shrink-0 transition-all duration-200 ${
                  urlInput.trim() && !isLoading
                    ? 'bg-zinc-100 hover:bg-white text-zinc-950 shadow-lg shadow-white/10 active:scale-95'
                    : 'bg-zinc-800/60 text-zinc-600 cursor-not-allowed border border-zinc-800'
                }`}
                title="Scrape URL"
              >
                {isLoading ? (
                  <div className="w-3.5 h-3.5 border-2 border-zinc-950 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <span>Fetch</span>
                    <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
                  </>
                )}
              </button>
            </div>

            {error && (
              <div className="mt-2 flex items-center gap-1.5 text-xs font-mono text-red-400 pl-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>

          {/* Optional CSS Selectors & Pagination Panel */}
          {optionsOpen && (
            <div className="px-4 pb-3 pt-1 space-y-2.5 border-t border-zinc-800/50">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                <input
                  type="text"
                  value={itemSelector}
                  onChange={(e) => {
                    setItemSelector(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Item selector (e.g. article.product_pod)"
                  aria-label="Item CSS selector"
                  spellCheck={false}
                  className="sm:col-span-2 rounded-lg bg-zinc-950/70 border border-zinc-800 focus:border-sky-500/50 px-3 py-1.5 text-xs font-mono text-zinc-100 placeholder-zinc-500 focus:outline-none"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={nextPageSelector}
                    onChange={(e) => setNextPageSelector(e.target.value)}
                    placeholder="Next link (e.g. li.next a)"
                    aria-label="Next page CSS selector"
                    spellCheck={false}
                    className="w-full rounded-lg bg-zinc-950/70 border border-zinc-800 focus:border-sky-500/50 px-3 py-1.5 text-xs font-mono text-zinc-100 placeholder-zinc-500 focus:outline-none"
                  />
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={maxPages}
                    onChange={(e) => setMaxPages(e.target.value)}
                    aria-label="Max pages"
                    title="Max pages (1-10)"
                    className="w-14 shrink-0 rounded-lg bg-zinc-950/70 border border-zinc-800 focus:border-sky-500/50 px-2 py-1.5 text-xs font-mono text-zinc-100 text-center focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                {fieldRows.map((row, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={row.name}
                      onChange={(e) => updateFieldRow(index, 'name', e.target.value)}
                      placeholder="Field name (e.g. title)"
                      aria-label={`Field name ${index + 1}`}
                      spellCheck={false}
                      className="w-1/3 rounded-lg bg-zinc-950/70 border border-zinc-800 focus:border-sky-500/50 px-3 py-1.5 text-xs font-mono text-zinc-100 placeholder-zinc-500 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={row.selector}
                      onChange={(e) => updateFieldRow(index, 'selector', e.target.value)}
                      placeholder="CSS selector (e.g. h3 a or h3 a @href)"
                      aria-label={`Field CSS selector ${index + 1}`}
                      spellCheck={false}
                      className="flex-1 rounded-lg bg-zinc-950/70 border border-zinc-800 focus:border-sky-500/50 px-3 py-1.5 text-xs font-mono text-zinc-100 placeholder-zinc-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => removeFieldRow(index)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800/80 transition-colors"
                      title="Remove field"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setFieldRows((prev) => [...prev, { name: '', selector: '' }])}
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-zinc-400 hover:text-sky-300 transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add field</span>
                </button>
              </div>
            </div>
          )}

          {/* Bottom Bar: Paste */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3 pt-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handlePaste}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800 text-xs font-mono transition-colors"
                title="Paste URL from clipboard"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Paste</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
