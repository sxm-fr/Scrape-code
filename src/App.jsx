import { useState, useEffect } from 'react';
import { ChevronDown } from 'lucide-react';
import PhotonKnotBackground from './components/PhotonKnotBackground';
import HistorySidebar from './components/HistorySidebar';
import PromptBar from './components/PromptBar';
import PromptFeed from './components/PromptFeed';
import {
  ApiError,
  clearBackendHistory,
  deleteHistoryItem,
  downloadExport,
  extractUrl,
  fetchHistory,
  fetchHistoryItem,
} from './lib/api';

const STORAGE_KEY = 'prompt-terminal-history-v1';

function normalizeMessage(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const id = typeof entry.id === 'string' && entry.id.trim() ? entry.id : null;
  if (!id) return null;
  return {
    ...entry,
    id,
    customTitle:
      typeof entry.customTitle === 'string' && entry.customTitle.trim()
        ? entry.customTitle.trim().slice(0, 80)
        : null,
    isPinned: Boolean(entry.isPinned),
    updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : null,
    isStreaming: false,
  };
}

function loadInitialMessages() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeMessage).filter(Boolean);
  } catch {
    return [];
  }
}

function mapHistorySummaryToMessage(entry) {
  return {
    id: `history-${entry.id}`,
    historyId: entry.id,
    prompt: entry.url,
    url: entry.url,
    title: entry.title || null,
    customTitle: null,
    isPinned: false,
    updatedAt: entry.created_at || new Date().toISOString(),
    renderJs: Boolean(entry.render_js),
    timestamp: new Date(entry.created_at).toLocaleTimeString(),
    isStreaming: false,
    isError: false,
    scrapeData: null,
    response: `Saved scrape (${entry.title || entry.url}) — click in History to load full JSON.`,
  };
}

export default function App() {
  const [messages, setMessages] = useState(loadInitialMessages);
  const [activeMessageId, setActiveMessageId] = useState(() => messages[0]?.id ?? '');
  const [historyOpen, setHistoryOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [isLoading, setIsLoading] = useState(false);
  const [sharedHistoryDisabled, setSharedHistoryDisabled] = useState(false);

  // Sync persisted history from FastAPI backend on mount
  useEffect(() => {
    let cancelled = false;
    fetchHistory(25)
      .then((res) => {
        if (cancelled) return;
        setSharedHistoryDisabled(false);
        if (!Array.isArray(res?.items) || res.items.length === 0) return;
        setMessages((prev) => {
          const existingByHistoryId = new Map(
            prev.filter((m) => m.historyId).map((m) => [m.historyId, m])
          );
          const merged = res.items.map(
            (item) => existingByHistoryId.get(item.id) || mapHistorySummaryToMessage(item)
          );
          return merged;
        });
        setActiveMessageId((prev) => prev || `history-${res.items[0].id}`);
      })
      .catch((err) => {
        if (!cancelled && err instanceof ApiError && err.status === 403) {
          setSharedHistoryDisabled(true);
        }
        // Keep local cache if backend is temporarily offline or in public demo mode
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    } catch {
      // Ignore storage quota errors
    }
  }, [messages]);

  const handlePromptSubmit = async (payload) => {
    const newMsgId = `query-${Date.now()}`;
    const pendingMsg = {
      id: newMsgId,
      ...payload,
      customTitle: null,
      isPinned: false,
      updatedAt: new Date().toISOString(),
      isStreaming: true,
      isError: false,
      errorMessage: '',
      scrapeData: null,
      response: '',
    };

    setMessages((prev) => [pendingMsg, ...prev]);
    setActiveMessageId(newMsgId);
    setIsLoading(true);
    document.getElementById('session-feed')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

    try {
      const apiRes = await extractUrl({
        url: payload.url,
        itemSelector: payload.itemSelector,
        fields: payload.fields,
        nextPageSelector: payload.nextPageSelector,
        maxPages: payload.maxPages,
        renderJs: payload.renderJs,
      });

      const scrapeData = apiRes.data;
      let latestHistoryId = null;
      if (!sharedHistoryDisabled) {
        try {
          const hist = await fetchHistory(1);
          latestHistoryId = hist?.items?.[0]?.id ?? null;
        } catch (err) {
          if (err instanceof ApiError && err.status === 403) {
            setSharedHistoryDisabled(true);
          }
          // Non-fatal if history list refresh fails
        }
      }

      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === newMsgId
            ? {
                ...msg,
                historyId: latestHistoryId,
                title: scrapeData?.title || msg.title || null,
                isStreaming: false,
                isError: false,
                scrapeData,
                response: JSON.stringify(scrapeData, null, 2),
              }
            : msg
        )
      );
    } catch (err) {
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === newMsgId
            ? {
                ...msg,
                isStreaming: false,
                isError: true,
                errorMessage: err?.message || 'Unexpected error while scraping URL.',
              }
            : msg
        )
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectHistory = async (msgId) => {
    setActiveMessageId(msgId);
    document.getElementById(`msg-${msgId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });

    const target = messages.find((m) => m.id === msgId);
    if (target?.historyId && !target.scrapeData && !target.isError) {
      try {
        const detail = await fetchHistoryItem(target.historyId);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? {
                  ...m,
                  title: detail.title || detail.data?.title || m.title || null,
                  scrapeData: detail.data,
                  response: JSON.stringify(detail.data, null, 2),
                }
              : m
          )
        );
      } catch {
        // Keep existing summary message if fetch fails
      }
    }
  };

  const handleNewPrompt = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => {
      document.querySelector('input[data-url-input="true"]')?.focus();
    }, 250);
  };

  const handleRenameMessage = (msgId, rawTitle) => {
    const cleaned = typeof rawTitle === 'string' ? rawTitle.trim().slice(0, 80) : '';
    if (!cleaned) return false;
    setMessages((prev) =>
      prev.map((msg) =>
        msg.id === msgId
          ? {
              ...msg,
              customTitle: cleaned,
              updatedAt: new Date().toISOString(),
            }
          : msg
      )
    );
    return true;
  };

  const handleTogglePinMessage = (msgId) => {
    setMessages((prev) =>
      prev.map((msg) =>
        msg.id === msgId
          ? {
              ...msg,
              isPinned: !msg.isPinned,
            }
          : msg
      )
    );
  };

  const handleDeleteMessage = async (msgId) => {
    const target = messages.find((m) => m.id === msgId);
    if (!target) return;

    if (!sharedHistoryDisabled && target.historyId) {
      try {
        await deleteHistoryItem(target.historyId);
      } catch (err) {
        if (err instanceof ApiError && err.status === 403) {
          setSharedHistoryDisabled(true);
        }
        // Proceed with local deletion even if backend is offline or in public demo mode
      }
    }

    const remaining = messages.filter((m) => m.id !== msgId);
    setMessages(remaining);
    if (activeMessageId === msgId) {
      setActiveMessageId(remaining[0]?.id ?? '');
    }
  };

  const handleClearHistory = async () => {
    if (!sharedHistoryDisabled) {
      try {
        await clearBackendHistory();
      } catch (err) {
        if (err instanceof ApiError && err.status === 403) {
          setSharedHistoryDisabled(true);
        }
        // Clear local UI state even if backend is offline or in public demo mode
      }
    }
    setMessages([]);
    setActiveMessageId('');
  };

  const handleExport = async (item, format) => {
    const data = item.scrapeData;
    if (!data) return;

    const records =
      data.custom_items?.length > 0
        ? data.custom_items
        : data.links?.length > 0
          ? data.links
          : [
              {
                url: data.url,
                title: data.title,
                description: data.description,
                status_code: data.status_code,
              },
            ];

    let hostname = 'scrape-export';
    try {
      hostname = new URL(data.url).hostname.replace(/[^a-zA-Z0-9.-]+/g, '-');
    } catch {
      // Keep default filename
    }

    await downloadExport(format, hostname, records);
  };

  return (
    <div className="relative min-h-screen bg-[#08080a] text-zinc-100 flex flex-col selection:bg-zinc-800 selection:text-white font-sans antialiased overflow-x-hidden">
      {/* Subtle Ambient Background Grid & Photon Knot Effect */}
      <div className="fixed inset-0 pointer-events-none z-0">
        <div className="absolute inset-0 bg-grid-pattern opacity-20" />
      </div>
      <PhotonKnotBackground
        colorA="#38bdf8"
        colorB="#a855f7"
        accentColor="#e0f2fe"
        opacity={0.75}
      />

      {/* History Side Menu Bar (React Bits BranchedMenu) */}
      <HistorySidebar
        isOpen={historyOpen}
        onToggle={() => setHistoryOpen((prev) => !prev)}
        messages={messages}
        activeMessageId={activeMessageId}
        onSelectMessage={handleSelectHistory}
        onRenameMessage={handleRenameMessage}
        onTogglePinMessage={handleTogglePinMessage}
        onDeleteMessage={handleDeleteMessage}
        onNewPrompt={handleNewPrompt}
        onClearHistory={handleClearHistory}
        sharedHistoryDisabled={sharedHistoryDisabled}
      />

      {/* Main Content Area */}
      <main className={`relative z-10 flex-1 w-full transition-[padding] duration-300 ease-out ${historyOpen ? 'lg:pl-72' : ''}`}>
        {/* First Viewport: Hero Title + Bottom-Centered URL Bar */}
        <section className="relative min-h-screen flex flex-col items-center justify-end px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto w-full pt-24 pb-8">
          {/* Hero Section */}
          <div className="flex-1 flex items-center justify-center text-center pb-6">
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white font-sans">
              Browse less. <span className="text-transparent bg-clip-text bg-gradient-to-r from-zinc-100 via-zinc-400 to-zinc-600">Extract more</span>
            </h1>
          </div>

          {/* Bottom-Centered URL Entering Bar */}
          <div className="w-full flex flex-col items-center">
            <PromptBar onSubmit={handlePromptSubmit} isLoading={isLoading} />

            {/* Subtle scroll indicator to session feed below */}
            <button
              type="button"
              onClick={() => document.getElementById('session-feed')?.scrollIntoView({ behavior: 'smooth' })}
              className="mt-5 flex items-center gap-1.5 text-[11px] font-mono text-zinc-500 hover:text-zinc-300 transition-colors"
            >
              <span>SESSION OUTPUT</span>
              <ChevronDown className="w-3.5 h-3.5 animate-bounce" />
            </button>
          </div>
        </section>

        {/* Below the Fold: Session Output Feed */}
        <section
          id="session-feed"
          className="px-4 sm:px-6 lg:px-8 pb-20 max-w-5xl mx-auto w-full scroll-mt-8"
        >
          <PromptFeed
            messages={messages}
            activeMessageId={activeMessageId}
            onExport={handleExport}
          />
        </section>
      </main>
    </div>
  );
}
