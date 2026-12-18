import { useMemo, useState, useEffect } from 'react';
import {
  History,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Terminal,
  Sparkles,
  Trash2,
  MessageSquare,
  AlertTriangle,
} from 'lucide-react';
import BranchedMenu from './BranchedMenu';

const formatDomain = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProtocol);
    return parsed.hostname.replace(/^www\./i, '').replace(/\/+$/, '');
  } catch {
    return trimmed
      .replace(/^https?:\/\//i, '')
      .replace(/[/?#].*$/, '')
      .replace(/^www\./i, '')
      .replace(/\/+$/, '');
  }
};

const getHistoryDisplay = (msg) => {
  const rawUrl = msg?.url || msg?.prompt || '';
  const domain = formatDomain(rawUrl);
  const rawTitle =
    (typeof msg?.title === 'string' && msg.title.trim()) ||
    (typeof msg?.scrapeData?.title === 'string' && msg.scrapeData.title.trim()) ||
    '';
  const cleanTitle = rawTitle.replace(/\s+/g, ' ').trim();
  const label = cleanTitle || domain || 'Untitled query';
  const subtitle = domain && domain.toLowerCase() !== label.toLowerCase() ? domain : '';
  const tooltip = cleanTitle && rawUrl ? `${cleanTitle} — ${rawUrl}` : rawUrl || label;

  return { label, subtitle, tooltip };
};

export default function HistorySidebar({
  isOpen,
  onToggle,
  messages,
  activeMessageId,
  onSelectMessage,
  onNewPrompt,
  onClearHistory,
  sharedHistoryDisabled = false,
}) {
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  useEffect(() => {
    if (!confirmClearOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setConfirmClearOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmClearOpen]);

  // Build BranchedMenu sections from prompt history and workspace views
  const menuItems = useMemo(() => {
    const historyChildren =
      messages.length > 0
        ? messages.map((msg) => {
            const { label, subtitle, tooltip } = getHistoryDisplay(msg);
            return {
              value: msg.id,
              label,
              subtitle,
              title: tooltip,
              icon: <MessageSquare className="w-3.5 h-3.5 text-sky-400/90" />,
              meta: msg,
            };
          })
        : [
            {
              value: 'empty-history',
              label: 'No queries yet',
              icon: <Terminal className="w-3.5 h-3.5 text-zinc-500" />,
            },
          ];

    return [
      {
        label: `Recent URLs (${messages.length})`,
        children: historyChildren,
      },
      {
        label: 'Workspace',
        children: [
          {
            value: 'nav-terminal',
            label: 'URL Terminal',
            icon: <Sparkles className="w-3.5 h-3.5 text-purple-400/90" />,
          },
          {
            value: 'nav-feed',
            label: 'Session Output',
            icon: <Terminal className="w-3.5 h-3.5 text-zinc-400" />,
          },
        ],
      },
    ];
  }, [messages]);

  const handleSelect = (value) => {
    if (value === 'empty-history') return;

    if (value === 'nav-terminal') {
      onNewPrompt?.();
      return;
    }
    if (value === 'nav-feed') {
      document.getElementById('session-feed')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    onSelectMessage?.(value);
  };

  // Remount BranchedMenu only when the newest query ID changes so new prompts auto-select
  const latestMsgId = messages[0]?.id ?? 'empty';

  return (
    <>
      {/* Floating Open Pill (visible when sidebar is collapsed) */}
      {!isOpen && (
        <div className="fixed top-5 left-5 z-40 group rounded-full">
          {/* Outer blurred edge glow (only visible on hover) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-[2px] rounded-full overflow-hidden blur-md opacity-0 group-hover:opacity-100 transition-opacity duration-300"
          >
            <div className="edge-glow-sweep edge-glow-sweep-loop" />
          </div>

          {/* Crisp 1.5px illuminated edge border ring (only visible on hover) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-[1.5px] rounded-full overflow-hidden opacity-0 group-hover:opacity-100 transition-opacity duration-300"
          >
            <div className="edge-glow-sweep edge-glow-sweep-loop" />
          </div>

          <button
            type="button"
            onClick={onToggle}
            className="relative flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#121217]/95 hover:bg-zinc-900/95 backdrop-blur-xl border border-zinc-800/80 text-xs font-mono text-zinc-200 hover:text-white shadow-lg group-hover:shadow-[0_0_24px_rgba(56,189,248,0.22)] transition-all"
            title="Open History Sidebar"
          >
            <PanelLeftOpen className="w-4 h-4 text-sky-400" />
            <span className="hidden sm:inline">History</span>
            {messages.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-zinc-800 text-[10px] text-zinc-300">
                {messages.length}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          onClick={onToggle}
          className="fixed inset-0 z-30 bg-black/50 backdrop-blur-xs lg:hidden"
          aria-hidden="true"
        />
      )}

      {/* Side Menu Bar */}
      <aside
        aria-label="Prompt history sidebar"
        className={`fixed top-0 left-0 bottom-0 z-40 w-72 bg-[#0c0c10]/92 backdrop-blur-xl border-r border-zinc-800/80 flex flex-col transition-transform duration-300 ease-out ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Sidebar Header */}
        <div className="flex items-center justify-between px-4 py-4 border-b border-zinc-800/70">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-sky-400">
              <History className="w-3.5 h-3.5" />
            </div>
            <div>
              <h2 className="text-xs font-mono font-semibold tracking-wider text-zinc-100 uppercase">
                History
              </h2>
              <p className="text-[10px] font-mono text-zinc-500">
                {messages.length} {messages.length === 1 ? 'query' : 'queries'} saved
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggle}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 transition-colors"
            title="Collapse History Sidebar"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>

        {/* New Prompt CTA */}
        <div className="px-4 pt-3 pb-2 space-y-2">
          <button
            type="button"
            onClick={onNewPrompt}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 text-xs font-mono text-zinc-200 transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-sky-400" />
            <span>New Prompt</span>
          </button>

          {sharedHistoryDisabled && (
            <div
              role="status"
              className="rounded-lg bg-zinc-900/70 border border-zinc-800/80 px-2.5 py-2 text-[10px] font-mono text-zinc-400 leading-relaxed"
            >
              Shared server history is disabled in public demo mode. Queries stay private to this browser.
            </div>
          )}
        </div>

        {/* React Bits BranchedMenu */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          <BranchedMenu
            key={`${latestMsgId}-${messages.length}`}
            items={menuItems}
            defaultOpen={[0, 1]}
            defaultActive={activeMessageId || messages[0]?.id || 'nav-terminal'}
            onSelect={handleSelect}
            color="#e4e4e7"
            accentColor="#38bdf8"
            lineColor="#27272a"
            width={244}
            rowHeight={34}
            indent={36}
            fontSize={13}
            className="w-full font-mono"
          />
        </div>

        {/* Sidebar Footer */}
        <div className="px-4 py-3 border-t border-zinc-800/70 flex items-center justify-between">
          <span className="text-[10px] font-mono text-zinc-600">
            {sharedHistoryDisabled ? 'PUBLIC DEMO • BROWSER ONLY' : 'LOCAL SESSION'}
          </span>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono text-zinc-500 hover:text-red-400 hover:bg-red-950/30 transition-colors"
              title="Clear history"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </aside>

      {/* Clear History Confirmation Popup */}
      {confirmClearOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm px-4"
          onClick={() => setConfirmClearOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="clear-history-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[#121217] border border-zinc-800 shadow-2xl p-5 corner-brackets"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400 shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <h3
                  id="clear-history-title"
                  className="text-sm font-mono font-semibold text-zinc-100"
                >
                  Clear history?
                </h3>
                <p className="mt-1 text-xs font-sans text-zinc-400 leading-relaxed">
                  This will permanently remove all {messages.length}{' '}
                  {messages.length === 1 ? 'query' : 'queries'} from your local session.
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 text-xs font-mono transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearHistory?.();
                  setConfirmClearOpen(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-red-500/90 hover:bg-red-500 text-white text-xs font-mono font-medium transition-colors"
              >
                Clear History
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
