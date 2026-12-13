import { useState } from 'react';
import {
  Check,
  Copy,
  Clock,
  Terminal,
  FileJson,
  Cpu,
  ChevronRight,
  ExternalLink,
  Sparkles
} from 'lucide-react';

export default function PromptFeed({ messages, activeMessageId }) {
  const [copiedId, setCopiedId] = useState(null);

  const copyToClipboard = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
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

      <div className="space-y-6">
        {messages.map((item) => (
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
                <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                <span className="text-xs font-semibold text-zinc-200">
                  URL Fetch
                </span>
                {item.webSearch && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-950 text-sky-400 border border-sky-800/60">
                    JS RENDER
                  </span>
                )}
                {item.deepReasoning && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-950 text-purple-400 border border-purple-800/60">
                    DEEP CRAWL
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3 text-xs text-zinc-500">
                <div className="flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>{item.timestamp}</span>
                </div>
                <button
                  onClick={() => copyToClipboard(item.response || item.prompt, item.id)}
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
              {item.extractOptions && item.extractOptions.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-mono uppercase text-zinc-500 mr-0.5">
                    Extract:
                  </span>
                  {item.extractOptions.map((opt) => (
                    <span
                      key={opt}
                      className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800/90 text-zinc-300 border border-zinc-700/60"
                    >
                      {opt}
                    </span>
                  ))}
                  {item.customSelector && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-950/60 text-sky-300 border border-sky-800/50">
                      {item.customSelector}
                    </span>
                  )}
                </div>
              )}
              {item.attachments && item.attachments.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {item.attachments.map((file, i) => (
                    <span
                      key={i}
                      className="text-[11px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-400"
                    >
                      📎 {file}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Simulated Response */}
            <div className="space-y-3 pt-1">
              <div className="text-[11px] text-zinc-500 flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-zinc-400" />
                <span>EXECUTION RESULT</span>
              </div>

              {item.isStreaming ? (
                <div className="flex items-center gap-2 text-zinc-400 text-xs py-2">
                  <div className="w-3 h-3 rounded-full border-2 border-zinc-400 border-t-transparent animate-spin" />
                  <span>Synthesizing response & extracting data...</span>
                </div>
              ) : (
                <div className="rounded-lg bg-zinc-950/80 p-4 border border-zinc-800 text-xs leading-relaxed text-zinc-300 overflow-x-auto">
                  <pre className="font-mono whitespace-pre-wrap">{item.response}</pre>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
