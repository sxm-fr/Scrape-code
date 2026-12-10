import { useState, useRef } from 'react';
import {
  ArrowRight,
  Link2,
  Globe,
  Cpu,
  Sparkles,
  ChevronDown,
  X,
  Bot,
  Zap,
  ClipboardPaste,
  AlertCircle,
} from 'lucide-react';

const MODELS = [
  { id: 'claude-3-7', name: 'Claude 3.7 Sonnet', badge: 'Hybrid', icon: Sparkles },
  { id: 'gpt-4o', name: 'GPT-4o', badge: 'Fast', icon: Zap },
  { id: 'deepseek-r1', name: 'DeepSeek R1', badge: 'Reasoning', icon: Cpu },
  { id: 'gemini-2-5', name: 'Gemini 2.5 Pro', badge: '1M Context', icon: Bot },
];

const SAMPLE_URLS = [
  'https://store.demo.org/items/42',
  'https://news.ycombinator.com',
  'https://docs.github.com',
];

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
  const [selectedModel, setSelectedModel] = useState(MODELS[0]);
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [webSearchEnabled, setWebSearchEnabled] = useState(true);
  const [deepReasoningEnabled, setDeepReasoningEnabled] = useState(false);
  const inputRef = useRef(null);

  const handleSubmit = (e) => {
    e?.preventDefault();
    if (isLoading) return;

    const result = normalizeAndValidateUrl(urlInput);
    if (!result.valid) {
      setError(result.error);
      inputRef.current?.focus();
      return;
    }

    setError('');
    onSubmit({
      prompt: result.url,
      url: result.url,
      model: selectedModel,
      webSearch: webSearchEnabled,
      deepReasoning: deepReasoningEnabled,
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
            {/* Engine Selector */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setModelDropdownOpen(!modelDropdownOpen)}
                className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 text-zinc-200 text-xs font-mono border border-zinc-700/60 transition-colors"
              >
                <selectedModel.icon className="w-3.5 h-3.5 text-zinc-300" />
                <span>{selectedModel.name}</span>
                <span className="text-[10px] px-1 rounded bg-zinc-800 text-zinc-400 font-sans">
                  {selectedModel.badge}
                </span>
                <ChevronDown className="w-3 h-3 text-zinc-400" />
              </button>

              {modelDropdownOpen && (
                <div className="absolute top-full left-0 mt-1.5 w-56 rounded-xl bg-zinc-900 border border-zinc-700/80 shadow-2xl py-1.5 z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-3 py-1 text-[10px] font-mono uppercase text-zinc-500 tracking-wider">
                    Select Engine
                  </div>
                  {MODELS.map((model) => {
                    const Icon = model.icon;
                    const isSelected = selectedModel.id === model.id;
                    return (
                      <button
                        type="button"
                        key={model.id}
                        onClick={() => {
                          setSelectedModel(model);
                          setModelDropdownOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 text-xs font-mono text-left transition-colors ${
                          isSelected
                            ? 'bg-zinc-800 text-white'
                            : 'text-zinc-300 hover:bg-zinc-800/60 hover:text-white'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <Icon className="w-3.5 h-3.5 text-zinc-400" />
                          <span>{model.name}</span>
                        </div>
                        <span className="text-[10px] px-1 rounded bg-zinc-800 text-zinc-400">
                          {model.badge}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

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

          {/* Bottom Bar: Paste, Sample URLs & Shortcut Hint */}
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
