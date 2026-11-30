import { Shield, Target, Cpu, Terminal, Eye, Layers } from 'lucide-react';

const HIGHLIGHTS = [
  {
    icon: Target,
    title: 'Precision Targeting',
    description: 'Hardware-accelerated 2D canvas crosshair with dynamic element snapping and bounding-box lock brackets.',
    tag: 'REACT BITS'
  },
  {
    icon: Terminal,
    title: 'Prompt Engineering',
    description: 'Custom command presets, multiline input expansion, token analytics, and direct engine switching.',
    tag: 'AI READY'
  },
  {
    icon: Layers,
    title: 'Minimal Dark Matrix',
    description: 'OLED-optimized obsidian palette with subtle grid texture, telemetry HUD readouts, and zero clutter.',
    tag: 'AESTHETIC'
  }
];

export default function FeaturesGrid({ onSelectPreset }) {
  return (
    <div className="w-full max-w-4xl mx-auto mt-16 pt-8 border-t border-zinc-800/60">
      <div className="text-center mb-8">
        <h3 className="font-mono text-xs uppercase tracking-widest text-zinc-500">
          SYSTEM CAPABILITIES & ARCHITECTURE
        </h3>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {HIGHLIGHTS.map((item, index) => {
          const Icon = item.icon;
          return (
            <div
              key={index}
              className="group relative p-5 rounded-xl bg-zinc-900/40 hover:bg-zinc-900/80 border border-zinc-800/80 hover:border-zinc-700 transition-all duration-200 corner-brackets"
              data-crosshair-target
            >
              <div className="flex items-center justify-between mb-3">
                <div className="w-8 h-8 rounded-lg bg-zinc-800/80 flex items-center justify-center text-zinc-200 group-hover:text-white group-hover:scale-105 transition-all">
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-800/90 text-zinc-400 border border-zinc-700/50">
                  {item.tag}
                </span>
              </div>
              <h4 className="font-mono text-sm font-medium text-zinc-200 mb-1.5">
                {item.title}
              </h4>
              <p className="text-xs text-zinc-400 font-sans leading-relaxed">
                {item.description}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
