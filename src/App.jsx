import { useState, useEffect } from 'react';
import { ChevronDown } from 'lucide-react';
import PhotonKnotBackground from './components/PhotonKnotBackground';
import HistorySidebar from './components/HistorySidebar';
import PromptBar from './components/PromptBar';
import PromptFeed from './components/PromptFeed';
import FeaturesGrid from './components/FeaturesGrid';

const STORAGE_KEY = 'prompt-terminal-history-v1';

const DEFAULT_MESSAGES = [
  {
    id: 'demo-1',
    prompt: 'https://store.demo.org/items/42',
    url: 'https://store.demo.org/items/42',
    webSearch: true,
    deepReasoning: false,
    extractOptions: ['titles', 'headings', 'links'],
    timestamp: 'Just now',
    isStreaming: false,
    response: `✓ Target verified: https://store.demo.org/items/42
✓ Parsed DOM tree (depth: 8, elements: 412)
✓ Extracted schema data:

{
  "status": 200,
  "sku": "NEO-9402",
  "title": "Quantum Precision Optical Sensor",
  "pricing": {
    "currency": "USD",
    "amount": 149.99,
    "inStock": true
  },
  "rating": {
    "score": 4.9,
    "reviewCount": 184
  },
  "specifications": [
    "Resolution: 26,000 DPI",
    "Polling Rate: 8,000 Hz",
    "Latency: <0.12ms"
  ]
}`,
  },
];

function loadInitialMessages() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return DEFAULT_MESSAGES;
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return DEFAULT_MESSAGES;
    return parsed.map((m) => ({ ...m, isStreaming: false }));
  } catch {
    return DEFAULT_MESSAGES;
  }
}

export default function App() {
  // Prompt feed messages (persisted locally for history sidebar)
  const [messages, setMessages] = useState(loadInitialMessages);
  const [activeMessageId, setActiveMessageId] = useState(() => loadInitialMessages()[0]?.id ?? '');
  const [historyOpen, setHistoryOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    try {
      const serializable = messages.map(({ model, ...rest }) => ({
        ...rest,
        model: model ? { id: model.id, name: model.name, badge: model.badge } : undefined,
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
    } catch {
      // Ignore storage quota errors
    }
  }, [messages]);

  // Handle prompt submit
  const handlePromptSubmit = (payload) => {
    const newMsgId = `query-${Date.now()}`;
    const newMsg = {
      id: newMsgId,
      ...payload,
      isStreaming: true,
      response: '',
    };

    setMessages((prev) => [newMsg, ...prev]);
    setActiveMessageId(newMsgId);
    setIsLoading(true);
    document.getElementById('session-feed')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

    // Simulate realistic URL scrape & analysis response
    setTimeout(() => {
      const targetUrl = payload.url || payload.prompt;
      const targets = payload.extractOptions?.length ? payload.extractOptions : ['titles'];
      const selectorLine = payload.customSelector
        ? `\nCustom Selector: "${payload.customSelector}"`
        : '';
      const generatedResponse = `[EXECUTION COMPLETED in 340ms]
Mode: ${payload.webSearch ? 'Headless JS Render' : 'Static Fetch'}${payload.deepReasoning ? ' + Deep Crawl' : ''}
Extract: ${targets.join(', ')}${selectorLine}

Target URL: ${targetUrl}

Analysis & Output:
• Resolved DNS & verified TLS handshake
• Fetched document payload (${targetUrl.length} chars URI)
• Extracted structured endpoint metadata:

{
  "status": 200,
  "url": "${targetUrl.replace(/"/g, '\\"')}",
  "jsRendered": ${Boolean(payload.webSearch)},
  "deepCrawl": ${Boolean(payload.deepReasoning)},
  "extractOptions": ${JSON.stringify(targets)},${
    payload.customSelector
      ? `\n  "customSelector": "${payload.customSelector.replace(/"/g, '\\"')}",`
      : ''
  }
  "confidence": 0.984,
  "recommendation": "Execute headless browser worker with concurrent proxy rotation."
}`;

      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === newMsgId
            ? { ...msg, isStreaming: false, response: generatedResponse }
            : msg
        )
      );
      setIsLoading(false);
    }, 1200);
  };

  const handleSelectHistory = (msgId) => {
    setActiveMessageId(msgId);
    document.getElementById(`msg-${msgId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleNewPrompt = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => {
      document.querySelector('input[data-url-input="true"]')?.focus();
    }, 250);
  };

  const handleClearHistory = () => {
    setMessages([]);
    setActiveMessageId('');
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
        onNewPrompt={handleNewPrompt}
        onClearHistory={handleClearHistory}
      />

      {/* Main Content Area */}
      <main className={`relative z-10 flex-1 w-full transition-[padding] duration-300 ease-out ${historyOpen ? 'lg:pl-72' : ''}`}>
        {/* First Viewport: Vertically Centered Prompt Bar */}
        <section className="relative min-h-screen flex flex-col items-center justify-center px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto w-full py-12">
          {/* Hero Section */}
          <div className="text-center mb-7">
            {/* Heading */}
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white font-sans">
              Drop &amp; <span className="text-transparent bg-clip-text bg-gradient-to-r from-zinc-100 via-zinc-400 to-zinc-600">Scrape</span>
            </h1>
          </div>

          {/* Central URL Entering Bar */}
          <PromptBar onSubmit={handlePromptSubmit} isLoading={isLoading} />

          {/* Subtle scroll indicator to session feed & features below */}
          <button
            type="button"
            onClick={() => document.getElementById('session-feed')?.scrollIntoView({ behavior: 'smooth' })}
            className="mt-10 flex items-center gap-1.5 text-[11px] font-mono text-zinc-500 hover:text-zinc-300 transition-colors"
          >
            <span>SESSION OUTPUT & ARCHITECTURE</span>
            <ChevronDown className="w-3.5 h-3.5 animate-bounce" />
          </button>
        </section>

        {/* Below the Fold: Session Output Feed & Feature Highlights */}
        <section
          id="session-feed"
          className="px-4 sm:px-6 lg:px-8 pb-20 max-w-5xl mx-auto w-full scroll-mt-8"
        >
          <PromptFeed messages={messages} activeMessageId={activeMessageId} />
          <FeaturesGrid />
        </section>
      </main>

      {/* Footer */}
      <footer className={`relative z-10 border-t border-zinc-900 bg-[#08080a]/90 py-6 px-4 text-center text-xs font-mono text-zinc-500 transition-[padding] duration-300 ease-out ${historyOpen ? 'lg:pl-72' : ''}`}>
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span>TERMINAL V2.4.0</span>
            <span>•</span>
            <span>PHOTON KNOT ACTIVE</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-zinc-400">Move pointer or click backdrop to interact</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
