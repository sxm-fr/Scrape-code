import { useState, useRef } from 'react';
import {
  ArrowRight,
  Link2,
  Globe,
  Cpu,
  X,
  ClipboardPaste,
  AlertCircle,
  Type,
  Heading,
  Image,
  Table2,
  Code2,
} from 'lucide-react';
import { validateTargetUrl } from '../scraper/security';

const EXTRACTION_OPTIONS = [
  { id: 'titles', label: 'Titles', icon: Type },
  { id: 'headings', label: 'Headings', icon: Heading },
  { id: 'links', label: 'Links', icon: Link2 },
  { id: 'images', label: 'Images', icon: Image },
  { id: 'tables', label: 'Tables', icon: Table2 },
  { id: 'custom', label: 'Custom CSS', icon: Code2 },
];

const SAMPLE_URLS = [
  'https://store.demo.org/items/42',
  'https://news.ycombinator.com',
  'https://docs.github.com',
];

export default function PromptBar({ onSubmit, isLoading }) {
  const [urlInput, setUrlInput] = useState('');
  const [error, setError] = useState('');
  const [webSearchEnabled, setWebSearchEnabled] = useState(true);
  const [deepReasoningEnabled, setDeepReasoningEnabled] = useState(false);
  const [selectedOptions, setSelectedOptions] = useState(['titles', 'headings', 'links']);
  const [customSelector, setCustomSelector] = useState('');
  const inputRef = useRef(null);

  const toggleOption = (id) => {
    setError('');
    setSelectedOptions((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = (e) => {
    e?.preventDefault();
    if (isLoading) return;

    const result = validateTargetUrl(urlInput);
    if (!result.valid) {
      setError(result.error);
      inputRef.current?.focus();
      return;
    }

    if (selectedOptions.length === 0) {
      setError('Select at least one extraction option.');
      return;
    }

    if (selectedOptions.includes('custom') && !customSelector.trim()) {
      setError('Enter a custom CSS selector (e.g. .price, #main h2).');
      return;
    }

    setError('');
    onSubmit({
      prompt: result.url,
      url: result.url,
      webSearch: webSearchEnabled,
      deepReasoning: deepReasoningEnabled,
      extractOptions: selectedOptions,
      customSelector: selectedOptions.includes('custom') ? customSelector.trim() : '',
      attachments: [],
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
                onClick={() => setWebSearchEnabled(!webSearchEnabled)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono transition-all ${
                  webSearchEnabled
                    ? 'bg-sky-500/10 text-sky-400 border border-sky-500/30'
                    : 'bg-zinc-900/60 text-zinc-500 border border-zinc-800 hover:text-zinc-300'
                }`}
                title="Toggle Headless JS Rendering"
              >
                <Globe className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">JS Render</span>
              </button>

              <button
                type="button"
                onClick={() => setDeepReasoningEnabled(!deepReasoningEnabled)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono transition-all ${
                  deepReasoningEnabled
                    ? 'bg-purple-500/10 text-purple-400 border border-purple-500/30'
                    : 'bg-zinc-900/60 text-zinc-500 border border-zinc-800 hover:text-zinc-300'
                }`}
                title="Toggle Deep Link Traversal"
              >
                <Cpu className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Deep Crawl</span>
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
                title="Analyze URL"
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

          {/* Extraction Options Bar */}
          <div className="px-4 pb-3 pt-0.5 space-y-2 border-b border-zinc-800/50">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 mr-1">
                Extract:
              </span>
              {EXTRACTION_OPTIONS.map((option) => {
                const Icon = option.icon;
                const active = selectedOptions.includes(option.id);
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => toggleOption(option.id)}
                    aria-pressed={active}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono transition-all border ${
                      active
                        ? 'bg-sky-500/15 text-sky-300 border-sky-500/40 shadow-[0_0_12px_rgba(56,189,248,0.08)]'
                        : 'bg-zinc-900/60 text-zinc-500 border-zinc-800 hover:text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{option.label}</span>
                  </button>
                );
              })}
            </div>

            {selectedOptions.includes('custom') && (
              <div className="flex items-center gap-2 rounded-lg bg-zinc-950/70 border border-zinc-800 focus-within:border-sky-500/50 px-3 py-1.5 transition-colors">
                <Code2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <input
                  type="text"
                  value={customSelector}
                  onChange={(e) => {
                    setCustomSelector(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Custom CSS selector (e.g. .product-price, #main h2, article > p)"
                  aria-label="Custom CSS selector"
                  spellCheck={false}
                  className="w-full bg-transparent text-zinc-100 placeholder-zinc-500 font-mono text-xs focus:outline-none"
                />
                {customSelector && (
                  <button
                    type="button"
                    onClick={() => setCustomSelector('')}
                    className="p-0.5 rounded text-zinc-500 hover:text-zinc-200"
                    title="Clear selector"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Bottom Bar: Paste, Sample URLs & Shortcut Hint */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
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

              <span className="hidden sm:inline text-zinc-700 text-xs">|</span>

              <div className="hidden sm:flex items-center gap-1.5">
                {SAMPLE_URLS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => {
                      setUrlInput(sample);
                      setError('');
                      inputRef.current?.focus();
                    }}
                    className="px-2 py-1 rounded-md bg-zinc-900/70 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800/80 text-[11px] font-mono transition-colors"
                  >
                    {sample.replace(/^https?:\/\//, '')}
                  </button>
                ))}
              </div>
            </div>

            <div className="hidden sm:flex items-center gap-1 text-[11px] font-mono text-zinc-500">
              <kbd className="px-1.5 py-0.5 rounded bg-zinc-800/80 border border-zinc-700/60 text-zinc-400 text-[10px]">
                Enter ↵
              </kbd>
              <span>to fetch</span>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
