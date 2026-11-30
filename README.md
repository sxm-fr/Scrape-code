# React Bits // Minimal Dark Prompt Terminal

A minimal dark web application featuring **React Bits' global Crosshair animation** and an AI prompt entering bar with hardware-accelerated targeting, real-time coordinate readouts, and smart interactive element lock-on.

## Features

- **Global Crosshair Animation ([React Bits](https://reactbits.dev/animations/crosshair))**:
  - Live cursor tracking with real-time `(X, Y)` coordinate display tags.
  - Smart interactive targeting that locks onto buttons, chips, and the prompt input box with dynamic bounding bracket indicators.
  - Smooth physics-based spring interpolation with customizable line style (`solid`, `dashed`, `dotted`), color themes (White, Cyan, Emerald, Amber, Rose), thickness, and click pulse ripple effects.
- **AI Prompt Entering Bar**:
  - Auto-expanding multi-line textarea with keyboard shortcut support (`Cmd + Enter` / `Ctrl + Enter`).
  - Model engine selector (`Claude 3.7 Sonnet`, `GPT-4o`, `DeepSeek R1`, `Gemini 2.5 Pro`).
  - Live feature toggles for **Web Search** and **Deep Reasoning**.
  - Attachment upload support for datasets and files.
  - Slash command pre-fills (`/scrape`, `/crawler`, `/selectors`, `/markdown`).
- **Interactive Output Feed & Simulated Streaming**:
  - Real-time simulated execution logs with response formatting, latency metrics, and copy-to-clipboard functionality.
- **Minimal Dark Matrix Theme**:
  - OLED-optimized obsidian palette (`#08080a`), subtle radial grid matrix, and corner brackets.

## Getting Started

### Development Server
```bash
npm install
npm run dev
```

Visit [http://localhost:5173/](http://localhost:5173/) in your browser.

### Production Build
```bash
npm run build
npm run preview
```
