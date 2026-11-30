import { useState } from 'react';
import { Crosshair as CrosshairIcon, Settings2, Sparkles, Terminal, Activity, Eye, Sliders } from 'lucide-react';

export default function Header({
  crosshairConfig,
  setCrosshairConfig,
  telemetry
}) {
  const [showConfig, setShowConfig] = useState(false);

  const colors = [
    { name: 'White', value: '#ffffff' },
    { name: 'Cyan', value: '#38bdf8' },
    { name: 'Emerald', value: '#34d399' },
    { name: 'Amber', value: '#fbbf24' },
    { name: 'Rose', value: '#fb7185' },
  ];

  return (
    <header className="fixed top-0 left-0 right-0 z-40 bg-[#09090b]/80 backdrop-blur-md border-b border-zinc-800/80 px-4 lg:px-8 py-3">
      <div className="max-w-7xl mx-auto flex items-center justify-between">
        {/* Left: Branding */}
        <div className="flex items-center gap-3">
          <div className="relative flex items-center justify-center w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-700/80 text-zinc-100 shadow-inner" data-crosshair-target>
            <CrosshairIcon className="w-4 h-4 text-zinc-300" />
            <span className="absolute -top-1 -right-1 flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
          </div>

          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-semibold tracking-wider text-zinc-100">
                REACTBITS
              </span>
              <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-zinc-800/90 text-zinc-400 border border-zinc-700/60">
                Crosshair v2.4
              </span>
            </div>
            <p className="text-[11px] font-mono text-zinc-500 hidden sm:block">
              Minimal Dark Prompt Terminal // Global Animation
            </p>
          </div>
        </div>

        {/* Center: Live Telemetry */}
        <div className="hidden md:flex items-center gap-4 text-xs font-mono text-zinc-400 bg-zinc-900/60 px-3 py-1.5 rounded-full border border-zinc-800/80">
          <div className="flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            <span>SYS: ONLINE</span>
          </div>
          <span className="text-zinc-700">|</span>
          <div className="flex items-center gap-1.5">
            <span className="text-zinc-500">X:</span>
            <span className="text-zinc-200 tabular-nums w-8">{telemetry.x ?? 0}</span>
            <span className="text-zinc-500">Y:</span>
            <span className="text-zinc-200 tabular-nums w-8">{telemetry.y ?? 0}</span>
          </div>
          <span className="text-zinc-700">|</span>
          <div className="flex items-center gap-1.5">
            <span className="text-zinc-500">FPS:</span>
            <span className="text-emerald-400 tabular-nums">60</span>
          </div>
        </div>

        {/* Right: Crosshair Controls & Links */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowConfig(!showConfig)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 transition-colors"
            data-crosshair-target
            title="Configure Crosshair Settings"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Crosshair</span>
          </button>

          <a
            href="https://reactbits.dev/animations/crosshair"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 transition-colors"
            data-crosshair-target
          >
            <Sparkles className="w-3.5 h-3.5 text-zinc-400" />
            <span className="hidden sm:inline">Docs</span>
          </a>
        </div>
      </div>

      {/* Floating Configuration Popover */}
      {showConfig && (
        <div className="max-w-7xl mx-auto mt-3 pt-3 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-4 text-xs font-mono animate-in fade-in slide-in-from-top-1 duration-200">
          {/* Colors */}
          <div className="flex items-center gap-2">
            <span className="text-zinc-500">COLOR:</span>
            <div className="flex items-center gap-1.5">
              {colors.map((c) => (
                <button
                  key={c.name}
                  onClick={() => setCrosshairConfig({ ...crosshairConfig, color: c.value })}
                  className={`w-5 h-5 rounded-full border transition-all ${
                    crosshairConfig.color === c.value
                      ? 'scale-110 border-white ring-2 ring-white/20'
                      : 'border-zinc-700 opacity-60 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: c.value }}
                  title={c.name}
                  data-crosshair-target
                />
              ))}
            </div>
          </div>

          {/* Line Style */}
          <div className="flex items-center gap-2">
            <span className="text-zinc-500">STYLE:</span>
            {['solid', 'dashed', 'dotted'].map((style) => (
              <button
                key={style}
                onClick={() => setCrosshairConfig({ ...crosshairConfig, lineStyle: style })}
                className={`px-2 py-0.5 rounded text-[11px] uppercase transition-colors ${
                  crosshairConfig.lineStyle === style
                    ? 'bg-zinc-200 text-zinc-900 font-medium'
                    : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
                data-crosshair-target
              >
                {style}
              </button>
            ))}
          </div>

          {/* Target Mode */}
          <div className="flex items-center gap-2">
            <span className="text-zinc-500">TARGET:</span>
            {['lock', 'none'].map((mode) => (
              <button
                key={mode}
                onClick={() => setCrosshairConfig({ ...crosshairConfig, targetEffect: mode })}
                className={`px-2 py-0.5 rounded text-[11px] uppercase transition-colors ${
                  crosshairConfig.targetEffect === mode
                    ? 'bg-zinc-200 text-zinc-900 font-medium'
                    : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                }`}
                data-crosshair-target
              >
                {mode === 'lock' ? 'SNAP' : 'OFF'}
              </button>
            ))}
          </div>

          {/* Coordinates Toggle */}
          <div className="flex items-center gap-2">
            <button
              onClick={() =>
                setCrosshairConfig({
                  ...crosshairConfig,
                  showCoordinates: !crosshairConfig.showCoordinates,
                })
              }
              className={`px-2 py-0.5 rounded text-[11px] transition-colors flex items-center gap-1.5 ${
                crosshairConfig.showCoordinates
                  ? 'bg-zinc-800 text-emerald-400 border border-emerald-500/30'
                  : 'bg-zinc-900 text-zinc-500 border border-zinc-800'
              }`}
              data-crosshair-target
            >
              <Eye className="w-3 h-3" />
              <span>COORDS</span>
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
