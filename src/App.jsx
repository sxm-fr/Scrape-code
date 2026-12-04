import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import Crosshair from './components/reactbits/Crosshair';
import PhotonKnotBackground from './components/PhotonKnotBackground';
import PromptBar from './components/PromptBar';
import PromptFeed from './components/PromptFeed';
import FeaturesGrid from './components/FeaturesGrid';

export default function App() {
  // Crosshair configuration
  const crosshairConfig = {
    color: '#ffffff',
    thickness: 1,
    opacity: 0.75,
    lineStyle: 'solid',
    gap: 8,
    fade: 0.2,
    smoothing: 0.2,
    showCoordinates: true,
    targetEffect: 'lock',
    clickPulse: true,
  };

  // Prompt feed messages
  const [messages, setMessages] = useState([
    {
      id: 'demo-1',
      prompt: 'Extract structured product metadata and customer reviews from https://store.demo.org/items/42',
      model: { id: 'claude-3-7', name: 'Claude 3.7 Sonnet' },
      webSearch: true,
      deepReasoning: false,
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
}`
    }
  ]);

  const [isLoading, setIsLoading] = useState(false);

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
    setIsLoading(true);
    document.getElementById('session-feed')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

    // Simulate realistic AI streaming response
    setTimeout(() => {
      const generatedResponse = `[EXECUTION COMPLETED in 340ms]
Engine: ${payload.model?.name || 'Default Engine'}
Mode: ${payload.deepReasoning ? 'Extended Chain-of-Thought' : 'Standard Fast'}

Prompt: "${payload.prompt}"

Analysis & Output:
• Detected target pattern & keywords
• Cleaned token inputs (${payload.prompt.length} bytes processed)
• Generated optimized operational schema:

{
  "success": true,
  "query": "${payload.prompt.replace(/"/g, '\\"')}",
  "confidence": 0.984,
  "extractedEntities": [
    {"type": "instruction", "value": "Data Pipeline Setup"},
    {"type": "telemetry", "active_crosshair": true}
  ],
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

  return (
    <div className="relative min-h-screen bg-[#08080a] text-zinc-100 flex flex-col selection:bg-zinc-800 selection:text-white font-sans antialiased overflow-x-hidden">
      
      {/* React Bits Crosshair Global Animation */}
      <Crosshair
        color={crosshairConfig.color}
        thickness={crosshairConfig.thickness}
        opacity={crosshairConfig.opacity}
        lineStyle={crosshairConfig.lineStyle}
        gap={crosshairConfig.gap}
        fade={crosshairConfig.fade}
        smoothing={crosshairConfig.smoothing}
        showCoordinates={crosshairConfig.showCoordinates}
        targetEffect={crosshairConfig.targetEffect}
        clickPulse={crosshairConfig.clickPulse}
      />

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

      {/* Main Content Area */}
      <main className="relative z-10 flex-1 w-full">
        {/* First Viewport: Vertically Centered Prompt Bar */}
        <section className="relative min-h-screen flex flex-col items-center justify-center px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto w-full py-12">
          {/* Hero Section */}
          <div className="text-center mb-7">
            {/* Heading */}
            <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white font-sans">
              Minimal Dark <span className="text-transparent bg-clip-text bg-gradient-to-r from-zinc-100 via-zinc-400 to-zinc-600">Prompt Terminal</span>
            </h1>
          </div>

          {/* Central Prompt Entering Bar */}
          <PromptBar onSubmit={handlePromptSubmit} isLoading={isLoading} />

          {/* Subtle scroll indicator to session feed & features below */}
          <button
            type="button"
            onClick={() => document.getElementById('session-feed')?.scrollIntoView({ behavior: 'smooth' })}
            className="mt-10 flex items-center gap-1.5 text-[11px] font-mono text-zinc-500 hover:text-zinc-300 transition-colors"
            data-crosshair-target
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
          <PromptFeed messages={messages} />
          <FeaturesGrid />
        </section>
      </main>

      {/* Footer */}
      <footer className="relative z-10 border-t border-zinc-900 bg-[#08080a]/90 py-6 px-4 text-center text-xs font-mono text-zinc-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span>TERMINAL V2.4.0</span>
            <span>•</span>
            <span>CROSSHAIR ACTIVE</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-zinc-400">Try hovering buttons & inputs to test target lock</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
