import { useEffect, useRef } from 'react';

const LINE_STYLES = ['solid', 'dashed', 'dotted'];
const EFFECTS = ['lock', 'glitch', 'none'];
const FONT = '500 10px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
const HIDDEN = 'crosshair-cursor-hidden';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const toRgb = (ctx, color) => {
  ctx.fillStyle = '#000';
  ctx.fillStyle = color;
  const value = String(ctx.fillStyle);
  if (value.startsWith('#')) {
    const hex = parseInt(value.slice(1, 7), 16);
    return { r: (hex >> 16) & 255, g: (hex >> 8) & 255, b: hex & 255, a: 1 };
  }
  const parts = value.match(/[\d.]+/g)?.map(Number) ?? [255, 255, 255, 1];
  return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 };
};

const Crosshair = ({
  color = '#ffffff',
  containerRef = null,
  thickness = 1,
  opacity = 0.75,
  lineStyle = 'solid',
  gap = 6,
  fade = 0.15,
  smoothing = 0.25,
  showCoordinates = true,
  targetEffect = 'lock',
  targetSelector = 'a, button, input, textarea, [data-crosshair-target], [role="button"]',
  clickPulse = true,
  hideCursor = false,
  blendMode = 'normal',
  className = '',
  style
}) => {
  const canvasRef = useRef(null);
  const wakeRef = useRef(null);

  const settings = {
    color,
    thickness: clamp(thickness, 0.5, 8),
    opacity: clamp(opacity, 0, 1),
    lineStyle: LINE_STYLES.includes(lineStyle) ? lineStyle : 'solid',
    gap: Math.max(0, gap),
    fade: clamp(fade, 0, 1),
    smoothing: clamp(smoothing, 0, 1),
    showCoordinates,
    targetEffect: EFFECTS.includes(targetEffect) ? targetEffect : 'lock',
    targetSelector,
    clickPulse,
    hideCursor
  };
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    wakeRef.current?.();
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return undefined;

    const host = containerRef?.current ?? null;
    const scope = host ?? window;
    const cursorOwner = host ?? document.documentElement;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    const state = {
      x: 0,
      y: 0,
      tx: 0,
      ty: 0,
      clientX: 0,
      clientY: 0,
      inside: false,
      seen: false,
      presence: 0,
      glitch: 0,
      target: null,
      lock: { x: 0, y: 0, w: 0, h: 0, alpha: 0 },
      pulses: []
    };

    const size = { w: 0, h: 0, dpr: 1 };
    let ink = toRgb(ctx, settingsRef.current.color);
    let inkSource = settingsRef.current.color;
    let raf = 0;
    let last = 0;
    let alive = true;

    const applyResize = () => {
      const rect = host ? host.getBoundingClientRect() : { width: window.innerWidth, height: window.innerHeight, left: 0, top: 0 };
      size.dpr = Math.min(window.devicePixelRatio || 1, 2);
      size.w = rect.width;
      size.h = rect.height;
      canvas.width = Math.max(1, Math.round(rect.width * size.dpr));
      canvas.height = Math.max(1, Math.round(rect.height * size.dpr));
    };

    const resize = () => {
      applyResize();
      wake();
    };

    const rgba = alpha => `rgba(${ink.r}, ${ink.g}, ${ink.b}, ${clamp(alpha * ink.a, 0, 1)})`;
    const crisp = (value, width) => {
      const device = Math.round(width * size.dpr);
      return (Math.round(value * size.dpr) + (device % 2 ? 0.5 : 0)) / size.dpr;
    };

    const tag = (text, x, y, align) => {
      ctx.font = FONT;
      const width = ctx.measureText(text).width + 10;
      const height = 16;
      let left = align === 'center' ? x - width / 2 : x;
      let top = align === 'middle' ? y - height / 2 : y;
      left = clamp(left, 4, size.w - width - 4);
      top = clamp(top, 4, size.h - height - 4);

      const light = ink.r * 0.2126 + ink.g * 0.7152 + ink.b * 0.0722 > 150;
      ctx.fillStyle = rgba(0.85);
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(left, top, width, height, 3);
      } else {
        ctx.rect(left, top, width, height);
      }
      ctx.fill();

      ctx.fillStyle = light ? '#0a0a0a' : '#ffffff';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText(text, left + width / 2, top + height / 2 + 0.5);
    };

    const segment = (x1, y1, x2, y2, horizontal, s) => {
      const length = horizontal ? x2 - x1 : y2 - y1;
      if (length <= 0) return;

      if (s.fade > 0) {
        const gradient = horizontal
          ? ctx.createLinearGradient(0, 0, size.w, 0)
          : ctx.createLinearGradient(0, 0, 0, size.h);
        const at = clamp(horizontal ? state.x / size.w : state.y / size.h, 0.001, 0.999);
        gradient.addColorStop(0, rgba(1 - s.fade));
        gradient.addColorStop(at, rgba(1));
        gradient.addColorStop(1, rgba(1 - s.fade));
        ctx.strokeStyle = gradient;
      } else {
        ctx.strokeStyle = rgba(1);
      }

      ctx.beginPath();
      ctx.moveTo(crisp(x1, s.thickness), crisp(y1, s.thickness));
      ctx.lineTo(crisp(x2, s.thickness), crisp(y2, s.thickness));
      ctx.stroke();
    };

    const draw = () => {
      ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
      ctx.clearRect(0, 0, size.w, size.h);

      if (state.presence <= 0.001) return;

      const s = settingsRef.current;
      if (inkSource !== s.color) {
        ink = toRgb(ctx, s.color);
        inkSource = s.color;
      }

      ctx.save();
      ctx.globalAlpha = state.presence * s.opacity;
      ctx.lineWidth = s.thickness;

      if (s.lineStyle === 'dashed') {
        ctx.setLineDash([6, 6]);
      } else if (s.lineStyle === 'dotted') {
        ctx.setLineDash([2, 4]);
      } else {
        ctx.setLineDash([]);
      }

      const locked = s.targetEffect === 'lock' && state.lock.alpha > 0.001;
      const b = state.lock;

      // Draw horizontal crosshair line
      if (locked) {
        segment(0, state.y, Math.max(0, b.x), state.y, true, s);
        segment(Math.min(size.w, b.x + b.w), state.y, size.w, state.y, true, s);
      } else {
        const leftEnd = Math.max(0, state.x - s.gap);
        const rightStart = Math.min(size.w, state.x + s.gap);
        segment(0, state.y, leftEnd, state.y, true, s);
        segment(rightStart, state.y, size.w, state.y, true, s);
      }

      // Draw vertical crosshair line
      if (locked) {
        segment(state.x, 0, state.x, Math.max(0, b.y), false, s);
        segment(state.x, Math.min(size.h, b.y + b.h), state.x, size.h, false, s);
      } else {
        const topEnd = Math.max(0, state.y - s.gap);
        const bottomStart = Math.min(size.h, state.y + s.gap);
        segment(state.x, 0, state.x, topEnd, false, s);
        segment(state.x, bottomStart, state.x, size.h, false, s);
      }

      // Draw target lock bracket box
      if (s.targetEffect === 'lock' && state.lock.alpha > 0.001) {
        ctx.save();
        ctx.globalAlpha = state.presence * s.opacity * state.lock.alpha;
        ctx.strokeStyle = rgba(1);
        ctx.lineWidth = Math.max(1, s.thickness);
        ctx.setLineDash([]);

        const pad = 4;
        const lx = b.x - pad;
        const ly = b.y - pad;
        const lw = b.w + pad * 2;
        const lh = b.h + pad * 2;
        const cornerLen = Math.min(12, Math.min(lw, lh) / 3);

        // Corner brackets
        ctx.beginPath();
        // Top-left
        ctx.moveTo(lx, ly + cornerLen);
        ctx.lineTo(lx, ly);
        ctx.lineTo(lx + cornerLen, ly);
        // Top-right
        ctx.moveTo(lx + lw - cornerLen, ly);
        ctx.lineTo(lx + lw, ly);
        ctx.lineTo(lx + lw, ly + cornerLen);
        // Bottom-right
        ctx.moveTo(lx + lw, ly + lh - cornerLen);
        ctx.lineTo(lx + lw, ly + lh);
        ctx.lineTo(lx + lw - cornerLen, ly + lh);
        // Bottom-left
        ctx.moveTo(lx + cornerLen, ly + lh);
        ctx.lineTo(lx, ly + lh);
        ctx.lineTo(lx, ly + lh - cornerLen);
        ctx.stroke();

        // Lock dimension indicators
        if (s.showCoordinates && state.lock.alpha > 0.5) {
          const dimText = `${Math.round(b.w)}×${Math.round(b.h)}`;
          tag(dimText, lx + lw, ly - 8, 'center');
        }

        ctx.restore();
      }

      // Draw click pulses
      if (state.pulses.length > 0) {
        ctx.save();
        ctx.setLineDash([]);
        state.pulses.forEach(pulse => {
          const progress = pulse.age / 0.55;
          const radius = progress * 40;
          const alpha = (1 - progress) * 0.7;
          ctx.strokeStyle = rgba(alpha);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(pulse.x, pulse.y, radius, 0, Math.PI * 2);
          ctx.stroke();
        });
        ctx.restore();
      }

      // Draw coordinate tags
      if (s.showCoordinates && (!locked || state.lock.alpha < 0.3)) {
        tag(`X:${Math.round(state.x)}`, state.x + 12, state.y + 12, 'left');
        tag(`Y:${Math.round(state.y)}`, state.x + 12, state.y + 30, 'left');
      }

      ctx.restore();
    };

    const relative = () => {
      const rect = host ? host.getBoundingClientRect() : { left: 0, top: 0 };
      state.tx = clamp(state.clientX - rect.left, 0, size.w);
      state.ty = clamp(state.clientY - rect.top, 0, size.h);
    };

    const tick = now => {
      if (!alive) return;
      const dt = Math.min(0.1, (now - last) / 1000 || 0.016);
      last = now;

      relative();
      const s = settingsRef.current;
      const smooth = reduce ? 1 : 1 - Math.exp(-dt / (s.smoothing * 0.08 + 0.01));
      state.x += (state.tx - state.x) * smooth;
      state.y += (state.ty - state.y) * smooth;

      const wanted = state.inside ? 1 : 0;
      const fadeSpeed = dt / 0.2;
      state.presence += clamp(wanted - state.presence, -fadeSpeed, fadeSpeed);

      // Smooth target lock box interpolation
      let goal = { x: state.x - 12, y: state.y - 12, w: 24, h: 24 };
      let locked = false;

      if (state.target && s.targetEffect === 'lock') {
        const tRect = state.target.getBoundingClientRect();
        const cRect = host ? host.getBoundingClientRect() : { left: 0, top: 0 };
        goal = {
          x: tRect.left - cRect.left,
          y: tRect.top - cRect.top,
          w: tRect.width,
          h: tRect.height
        };
        locked = true;
      }

      const snap = reduce ? 1 : 1 - Math.exp(-dt / 0.08);
      state.lock.x += (goal.x - state.lock.x) * snap;
      state.lock.y += (goal.y - state.lock.y) * snap;
      state.lock.w += (goal.w - state.lock.w) * snap;
      state.lock.h += (goal.h - state.lock.h) * snap;

      const shown = locked ? 1 : 0;
      state.lock.alpha += (shown - state.lock.alpha) * (reduce ? 1 : 1 - Math.exp(-dt / 0.12));

      state.pulses = state.pulses.filter(pulse => (pulse.age += dt) < 0.55);

      draw();

      const settling =
        Math.abs(state.tx - state.x) > 0.05 ||
        Math.abs(state.ty - state.y) > 0.05 ||
        Math.abs(state.presence - wanted) > 0.005 ||
        Math.abs(state.lock.alpha - shown) > 0.005 ||
        state.pulses.length > 0;

      if (settling || state.inside) {
        raf = requestAnimationFrame(tick);
      } else {
        raf = 0;
      }
    };

    const wake = () => {
      if (raf || !alive) return;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };

    const setCursorHidden = hidden => {
      cursorOwner.classList.toggle(HIDDEN, hidden);
    };

    wakeRef.current = () => {
      setCursorHidden(state.inside && settingsRef.current.hideCursor);
      wake();
    };

    const pick = element => {
      const s = settingsRef.current;
      if (s.targetEffect === 'none' || !(element instanceof Element)) return null;
      let found = null;
      try {
        found = element.closest(s.targetSelector);
      } catch {
        found = null;
      }
      if (found && host && !host.contains(found)) return null;
      return found;
    };

    const retarget = element => {
      const next = pick(element);
      if (next === state.target) return;
      state.target = next;
    };

    const enter = () => {
      if (!state.seen) {
        state.seen = true;
        relative();
        state.x = state.tx;
        state.y = state.ty;
        state.lock.x = state.x - 10;
        state.lock.y = state.y - 10;
        state.lock.w = 20;
        state.lock.h = 20;
      }
      state.inside = true;
      setCursorHidden(settingsRef.current.hideCursor);
      wake();
    };

    const leave = () => {
      state.inside = false;
      state.target = null;
      setCursorHidden(false);
      wake();
    };

    const onMove = event => {
      state.clientX = event.clientX;
      state.clientY = event.clientY;
      if (event.pointerType === 'touch' && event.buttons === 0) return;
      enter();
      retarget(event.target);
      wake();
    };

    const onDown = event => {
      onMove(event);
      if (!settingsRef.current.clickPulse || reduce) return;
      relative();
      state.pulses.push({ x: state.tx, y: state.ty, age: 0 });
      wake();
    };

    const onUp = event => {
      if (event.pointerType !== 'mouse') leave();
    };

    const onWindowOut = event => {
      if (!event.relatedTarget) leave();
    };

    const onScroll = () => {
      if (!state.inside) return;
      retarget(document.elementFromPoint(state.clientX, state.clientY));
      wake();
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener('resize', resize);
    scope.addEventListener('pointermove', onMove);
    scope.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    if (host) host.addEventListener('pointerleave', leave);
    else document.addEventListener('pointerout', onWindowOut);

    resize();

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener('resize', resize);
      scope.removeEventListener('pointermove', onMove);
      scope.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('scroll', onScroll, { capture: true });
      if (host) host.removeEventListener('pointerleave', leave);
      else document.removeEventListener('pointerout', onWindowOut);
      setCursorHidden(false);
      wakeRef.current = null;
    };
  }, [containerRef]);

  return (
    <>
      <style>{`.${HIDDEN}, .${HIDDEN} * { cursor: crosshair !important; }`}</style>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={[
          containerRef ? 'absolute' : 'fixed',
          'inset-0 h-full w-full pointer-events-none z-50',
          className
        ]
          .filter(Boolean)
          .join(' ')}
        style={{ mixBlendMode: blendMode, ...style }}
      />
    </>
  );
};

export default Crosshair;
