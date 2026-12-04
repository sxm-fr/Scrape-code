import { useState, useRef, useEffect } from 'react';
import {
  ArrowUp,
  Paperclip,
  Mic,
  Globe,
  Cpu,
  Sparkles,
  Command,
  ChevronDown,
  X,
  Bot,
  Zap,
  Code2,
  FileCode,
  SlidersHorizontal
} from 'lucide-react';

const MODELS = [
  { id: 'claude-3-7', name: 'Claude 3.7 Sonnet', badge: 'Hybrid', icon: Sparkles },
  { id: 'gpt-4o', name: 'GPT-4o', badge: 'Fast', icon: Zap },
  { id: 'deepseek-r1', name: 'DeepSeek R1', badge: 'Reasoning', icon: Cpu },
  { id: 'gemini-2-5', name: 'Gemini 2.5 Pro', badge: '1M Context', icon: Bot },
];

const PRESETS = [
  { prefix: '/scrape', label: 'Extract Tables & Text', prompt: 'Scrape product title, price, in-stock status and rating from https://example.com/store into clean JSON.' },
  { prefix: '/crawler', label: 'Recursive Pagination', prompt: 'Write a resilient Node.js / Playwright script to crawl pagination links (page=1..N) with polite rate-limiting.' },
  { prefix: '/selectors', label: 'CSS / XPath Selectors', prompt: 'Inspect the provided HTML and generate resilient CSS and XPath selectors that survive DOM mutations.' },
  { prefix: '/markdown', label: 'HTML to Clean Markdown', prompt: 'Convert raw web page DOM article content into clean GFM Markdown, preserving headers and code blocks.' },
];

export default function PromptBar({ onSubmit, isLoading }) {
  const [prompt, setPrompt] = useState('');
  const [selectedModel, setSelectedModel] = useState(MODELS[0]);
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [webSearchEnabled, setWebSearchEnabled] = useState(true);
  const [deepReasoningEnabled, setDeepReasoningEnabled] = useState(false);
  const [attachedFiles, setAttachedFiles] = useState([]);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      const scrollHeight = textareaRef.current.scrollHeight;
      textareaRef.current.style.height = `${Math.min(Math.max(scrollHeight, 48), 220)}px`;
    }
  }, [prompt]);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleSubmit = () => {
    if ((!prompt.trim() && attachedFiles.length === 0) || isLoading) return;
    onSubmit({
      prompt: prompt.trim(),
      model: selectedModel,
      webSearch: webSearchEnabled,
      deepReasoning: deepReasoningEnabled,
      attachments: attachedFiles,
      timestamp: new Date().toLocaleTimeString(),
    });
    setPrompt('');
    setAttachedFiles([]);
    if (textareaRef.current) {
      textareaRef.current.style.height = '48px';
    }
  };

  const handleFileUpload = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      setAttachedFiles(prev => [...prev, ...files.map(f => f.name)]);
    }
  };

  const removeAttachment = (index) => {
    setAttachedFiles(prev => prev.filter((_, i) => i !== index));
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
        <div className="relative rounded-2xl bg-[#121217]/95 backdrop-blur-xl border border-zinc-800/90 shadow-2xl transition-all duration-300 focus-within:border-zinc-600 focus-within:shadow-[0_0_35px_rgba(255,255,255,0.06)] corner-brackets">
        
        {/* Top Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 pb-2 border-b border-zinc-800/50">
          
          {/* Model Selector */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setModelDropdownOpen(!modelDropdownOpen)}
              className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 text-zinc-200 text-xs font-mono border border-zinc-700/60 transition-colors"
              data-crosshair-target
            >
              <selectedModel.icon className="w-3.5 h-3.5 text-zinc-300" />
              <span>{selectedModel.name}</span>
              <span className="text-[10px] px-1 rounded bg-zinc-800 text-zinc-400 font-sans">
                {selectedModel.badge}
              </span>
              <ChevronDown className="w-3 h-3 text-zinc-400" />
            </button>

            {/* Model Dropdown */}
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
                      data-crosshair-target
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

          {/* Feature Toggles */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setWebSearchEnabled(!webSearchEnabled)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono transition-all ${
                webSearchEnabled
                  ? 'bg-sky-500/10 text-sky-400 border border-sky-500/30'
                  : 'bg-zinc-900/60 text-zinc-500 border border-zinc-800 hover:text-zinc-300'
              }`}
              data-crosshair-target
              title="Toggle Live Web Retrieval"
            >
              <Globe className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Search</span>
            </button>

            <button
              type="button"
              onClick={() => setDeepReasoningEnabled(!deepReasoningEnabled)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono transition-all ${
                deepReasoningEnabled
                  ? 'bg-purple-500/10 text-purple-400 border border-purple-500/30'
                  : 'bg-zinc-900/60 text-zinc-500 border border-zinc-800 hover:text-zinc-300'
              }`}
              data-crosshair-target
              title="Toggle Deep Thought / Chain of Thought"
            >
              <Cpu className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Deep Think</span>
            </button>
          </div>
        </div>

        {/* Attached Files Chips */}
        {attachedFiles.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 px-4 pt-2">
            {attachedFiles.map((file, idx) => (
              <div
                key={idx}
                className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-zinc-800/80 border border-zinc-700 text-xs font-mono text-zinc-300"
              >
                <FileCode className="w-3 h-3 text-zinc-400" />
                <span className="max-w-[140px] truncate">{file}</span>
                <button
                  onClick={() => removeAttachment(idx)}
                  className="hover:text-red-400 p-0.5"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Textarea Input */}
        <div className="px-4 py-3">
          <textarea
            ref={textareaRef}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask anything, enter scraping instructions, URL to analyze, or type '/' for commands..."
            rows={1}
            className="w-full bg-transparent text-zinc-100 placeholder-zinc-500 font-sans text-sm md:text-base resize-none focus:outline-none focus:ring-0 leading-relaxed min-h-[48px]"
            data-crosshair-target
          />
        </div>

        {/* Bottom Bar: Action Buttons & Send */}
        <div className="flex items-center justify-between px-4 pb-3 pt-1">
          
          {/* Left Action Buttons */}
          <div className="flex items-center gap-1.5">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              className="hidden"
              multiple
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800 transition-colors"
              title="Attach files or datasets"
              data-crosshair-target
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setPrompt(p => p ? `${p}\n/scrape ` : '/scrape ');
                textareaRef.current?.focus();
              }}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800 text-xs font-mono transition-colors"
              title="Slash command shortcuts"
              data-crosshair-target
            >
              <Command className="w-3 h-3" />
              <span>/</span>
            </button>

            <span className="text-[11px] font-mono text-zinc-600 pl-2 hidden sm:inline">
              {prompt.length} chars
            </span>
          </div>

          {/* Right: Submit Button & Shortcut hint */}
          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-1 text-[11px] font-mono text-zinc-500">
              <kbd className="px-1.5 py-0.5 rounded bg-zinc-800/80 border border-zinc-700/60 text-zinc-400 text-[10px]">
                ⌘
              </kbd>
              <kbd className="px-1.5 py-0.5 rounded bg-zinc-800/80 border border-zinc-700/60 text-zinc-400 text-[10px]">
                Enter
              </kbd>
            </div>

            <button
              type="button"
              onClick={handleSubmit}
              disabled={isLoading || (!prompt.trim() && attachedFiles.length === 0)}
              className={`flex items-center justify-center w-9 h-9 rounded-xl font-mono text-sm transition-all duration-200 ${
                prompt.trim() || attachedFiles.length > 0
                  ? 'bg-zinc-100 hover:bg-white text-zinc-950 shadow-lg shadow-white/10 active:scale-95'
                  : 'bg-zinc-800/60 text-zinc-600 cursor-not-allowed border border-zinc-800'
              }`}
              data-crosshair-target
              title="Send Prompt"
            >
              {isLoading ? (
                <div className="w-4 h-4 border-2 border-zinc-950 border-t-transparent rounded-full animate-spin" />
              ) : (
                <ArrowUp className="w-4 h-4 stroke-[2.5]" />
              )}
            </button>
          </div>
        </div>
        </div>
      </div>

      {/* Quick Prompt Chips */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <span className="text-[11px] font-mono text-zinc-500 mr-1 flex items-center gap-1">
          <Code2 className="w-3 h-3" /> PRESETS:
        </span>
        {PRESETS.map((preset, index) => (
          <button
            key={index}
            onClick={() => {
              setPrompt(preset.prompt);
              textareaRef.current?.focus();
            }}
            className="group flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-900/80 hover:bg-zinc-800/90 text-zinc-400 hover:text-zinc-200 border border-zinc-800 hover:border-zinc-700 text-xs font-mono transition-all duration-150"
            data-crosshair-target
          >
            <span className="text-zinc-300 font-medium">{preset.prefix}</span>
            <span className="text-zinc-500 group-hover:text-zinc-400 text-[11px]">
              {preset.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
