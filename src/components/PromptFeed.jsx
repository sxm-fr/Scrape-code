import { useState } from 'react';
import {
  Check,
  Copy,
  Clock,
  Terminal,
  FileJson,
  FileSpreadsheet,
  ChevronRight,
  AlertCircle,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';

export default function PromptFeed({ messages, activeMessageId, onExport }) {
  const [copiedId, setCopiedId] = useState(null);
  const [exportError, setExportError] = useState('');

  const copyToClipboard = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleExportClick = async (item, format) => {
    if (!onExport) return;
    setExportError('');
    try {
      await onExport(item, format);
    } catch (err) {
      setExportError(err?.message || `Failed to export ${format.toUpperCase()}.`);
    }
  };

  if (messages.length === 0) {
    return null;
  }

  return (
    <div className="w-full max-w-4xl mx-auto space-y-6 mt-10">
      <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
        <div className="flex items-center gap-2 font-mono text-xs text-zinc-400">
          <Terminal className="w-3.5 h-3.5 text-zinc-500" />
          <span>SESSION OUTPUT LOG</span>
          <span className="px-1.5 py-0.2 rounded bg-zinc-800 text-[10px] text-zinc-300">
            {messages.length} queries
          </span>
        </div>
      </div>

      {exportError && (
        <div className="flex items-center gap-2 rounded-xl bg-red-950/30 border border-red-800/60 px-4 py-2.5 text-xs font-mono text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{exportError}</span>
        </div>
      )}

      <div className="space-y-6">
        {messages.map((item) => {
          const data = item.scrapeData;
          const statusDotClass = item.isStreaming
            ? 'bg-amber-400 animate-pulse'
            : item.isError
              ? 'bg-red-400'
              : 'bg-emerald-400';

          return (
            <div
              key={item.id}
              id={`msg-${item.id}`}
              className={`rounded-xl bg-[#101014] border p-5 shadow-lg space-y-4 font-mono text-sm corner-brackets transition-colors scroll-mt-8 ${
                activeMessageId === item.id
                  ? 'border-sky-500/60 shadow-[0_0_25px_rgba(56,189,248,0.12)]'
                  : 'border-zinc-800/80'
              }`}
            >
              {/* Header info */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/60 pb-3">
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${statusDotClass}`} />
                  <span className="text-xs font-semibold text-zinc-200">URL Fetch</span>
                  {item.renderJs && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-950 text-sky-400 border border-sky-800/60">
                      JS RENDER
                    </span>
                  )}
                  {data?.pages_scraped > 1 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-950 text-purple-300 border border-purple-800/60">
                      {data.pages_scraped} PAGES
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-500">
                  <div className="flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    <span>{item.timestamp}</span>
                  </div>

                  {data && onExport && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleExportClick(item, 'csv')}
                        className="flex items-center gap-1 hover:text-emerald-300 transition-colors"
                        title="Export CSV"
                      >
                        <FileSpreadsheet className="w-3 h-3" />
                        <span>CSV</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleExportClick(item, 'json')}
                        className="flex items-center gap-1 hover:text-sky-300 transition-colors"
                        title="Export JSON"
                      >
                        <FileJson className="w-3 h-3" />
                        <span>JSON</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(
                        data ? JSON.stringify(data, null, 2) : item.response || item.prompt,
                        item.id
                      )
                    }
                    className="flex items-center gap-1 hover:text-zinc-300 transition-colors"
                    title="Copy payload"
                  >
                    {copiedId === item.id ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedId === item.id ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {/* Target URL echoed */}
              <div className="bg-zinc-900/60 rounded-lg p-3 border border-zinc-800/50">
                <div className="text-[11px] text-zinc-500 mb-1 flex items-center gap-1">
                  <ChevronRight className="w-3 h-3 text-zinc-600" />
                  <span>TARGET URL</span>
                </div>
                <p className="font-mono text-sm text-sky-300 break-all whitespace-pre-wrap">
                  {item.url || item.prompt}
                </p>
              </div>

              {/* Execution Result */}
              <div className="space-y-3 pt-1">
                <div className="text-[11px] text-zinc-500 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-zinc-400" />
                  <span>EXECUTION RESULT</span>
                </div>

                {item.isStreaming ? (
                  <div className="flex items-center gap-2 text-zinc-400 text-xs py-2">
                    <div className="w-3 h-3 rounded-full border-2 border-zinc-400 border-t-transparent animate-spin" />
                    <span>Fetching &amp; extracting data...</span>
                  </div>
                ) : item.isError ? (
                  <div className="rounded-lg bg-red-950/30 p-4 border border-red-800/60 text-xs text-red-300 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                    <span className="font-sans leading-relaxed">{item.errorMessage}</span>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {data && (
                      <div className="flex flex-wrap gap-2 text-[11px]">
                        <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-emerald-400">
                          HTTP {data.status_code}
                        </span>
                        {data.title && (
                          <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-200 max-w-md truncate">
                            {data.title}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400">
                          {data.total_links ?? 0} links
                        </span>
                        <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-400">
                          {data.images?.length ?? 0} images
                        </span>
                        {data.custom_items?.length > 0 && (
                          <span className="px-2 py-0.5 rounded bg-sky-950/60 border border-sky-800/50 text-sky-300">
                            {data.custom_items.length} extracted items
                          </span>
                        )}
                      </div>
                    )}

                    {data?.warnings?.length > 0 && (
                      <div className="rounded-lg bg-amber-950/20 border border-amber-800/50 p-3 text-xs text-amber-300 space-y-1">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>Warnings</span>
                        </div>
                        {data.warnings.map((w, idx) => (
                          <p key={idx} className="text-[11px] text-amber-200/90">
                            • {w}
                          </p>
                        ))}
                      </div>
                    )}

                    <div className="rounded-lg bg-zinc-950/80 p-4 border border-zinc-800 text-xs leading-relaxed text-zinc-300 overflow-x-auto max-h-96 overflow-y-auto">
                      <pre className="font-mono whitespace-pre-wrap">
                        {data ? JSON.stringify(data, null, 2) : item.response}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
