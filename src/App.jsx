import { useState, useEffect } from 'react';
import Crosshair from './components/reactbits/Crosshair';
import Header from './components/Header';
import PromptBar from './components/PromptBar';
import PromptFeed from './components/PromptFeed';
import FeaturesGrid from './components/FeaturesGrid';

export default function App() {
  // Crosshair customization state
  const [crosshairConfig, setCrosshairConfig] = useState({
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
  });

  // Telemetry for cursor position
  const [telemetry, setTelemetry] = useState({ x: 0, y: 0 });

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

  // Global mousemove tracker for telemetry display
  useEffect(() => {
    const handlePointerMove = (e) => {
      setTelemetry({
        x: Math.round(e.clientX),
        y: Math.round(e.clientY),
      });
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', handlePointerMove);
  }, []);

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

      {/* Subtle Ambient Background Grids */}
      <div className="fixed inset-0 pointer-events-none z-0">
        <div className="absolute inset-0 bg-grid-pattern opacity-30" />
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[350px] bg-blue-500/[0.03] blur-[120px] rounded-full pointer-events-none" />
        <div className="absolute top-3/4 left-1/3 w-[500px] h-[300px] bg-purple-500/[0.02] blur-[140px] rounded-full pointer-events-none" />
      </div>

      {/* Navigation Header */}
      <Header
        crosshairConfig={crosshairConfig}
        setCrosshairConfig={setCrosshairConfig}
        telemetry={telemetry}
      />

      {/* Main Content Area */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center pt-28 pb-20 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto w-full">
        
        {/* Hero Section */}
        <div className="text-center space-y-4 mb-8">
          {/* Badge */}
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-900/90 border border-zinc-800 text-xs font-mono text-zinc-300 shadow-sm" data-crosshair-target>
            <span className="flex h-1.5 w-1.5 rounded-full bg-emerald-400"></span>
            <span>REACT BITS COMPONENT READY</span>
            <span className="text-zinc-600">•</span>
            <span className="text-zinc-400">MINIMAL DARK THEME</span>
          </div>

          {/* Heading */}
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white font-sans">
            Minimal Dark <span className="text-transparent bg-clip-text bg-gradient-to-r from-zinc-100 via-zinc-400 to-zinc-600">Prompt Terminal</span>
          </h1>

          {/* Subtitle */}
          <p className="max-w-xl mx-auto text-sm sm:text-base text-zinc-400 font-sans leading-relaxed">
            Powered by React Bits global crosshair cursor animation. Move your mouse or click anywhere to experience precision tracking, element snap locks, and real-time coordinates.
          </p>
        </div>

        {/* Central Prompt Entering Bar */}
        <PromptBar onSubmit={handlePromptSubmit} isLoading={isLoading} />

        {/* Session Output Feed */}
        <PromptFeed messages={messages} />

        {/* Feature Highlights Grid */}
        <FeaturesGrid />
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
