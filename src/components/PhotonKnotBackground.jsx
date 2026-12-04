import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

/**
 * Custom 3D luminous ribbon knot canvas background inspired by Photon Knot.
 * Renders a translucent, dual-tone glowing torus knot ribbon with pointer parallax,
 * interactive twist pulses, and momentum spin.
 */
const PhotonKnotBackground = forwardRef(function PhotonKnotBackground(
  {
    colorA = '#38bdf8',
    colorB = '#a855f7',
    accentColor = '#e0f2fe',
    ribbonWidth = 26,
    knotP = 2,
    knotQ = 3,
    speed = 0.24,
    opacity = 0.72,
    className = '',
  },
  ref
) {
  const canvasRef = useRef(null);
  const controlsRef = useRef({
    flip: () => {},
    spin: () => {},
    replay: () => {},
  });

  useImperativeHandle(ref, () => ({
    flip: (pos = 0.5, strength = 1) => controlsRef.current.flip(pos, strength),
    spin: (vel = 1.6) => controlsRef.current.spin(vel),
    replay: () => controlsRef.current.replay(),
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return undefined;

    const reduceMotion =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    const parseHex = (hex) => {
      const clean = hex.replace('#', '');
      const full =
        clean.length === 3
          ? clean
              .split('')
              .map((c) => c + c)
              .join('')
          : clean;
      const num = parseInt(full, 16);
      return {
        r: (num >> 16) & 255,
        g: (num >> 8) & 255,
        b: num & 255,
      };
    };

    const cA = parseHex(colorA);
    const cB = parseHex(colorB);
    const cAccent = parseHex(accentColor);

    const lerp = (a, b, t) => a + (b - a) * t;
    const lerpColor = (ca, cb, t) => ({
      r: Math.round(lerp(ca.r, cb.r, t)),
      g: Math.round(lerp(ca.g, cb.g, t)),
      b: Math.round(lerp(ca.b, cb.b, t)),
    });

    const state = {
      w: 0,
      h: 0,
      dpr: 1,
      rotX: 0.45,
      rotY: 0.2,
      rotZ: 0.1,
      velY: 0,
      velX: 0,
      targetPointerX: 0,
      targetPointerY: 0,
      pointerX: 0,
      pointerY: 0,
      time: 0,
      introProgress: reduceMotion ? 1 : 0,
      waves: [], // { origin: 0..1, age: seconds, strength }
    };

    controlsRef.current = {
      flip: (position = 0.5, strength = 1) => {
        state.waves.push({
          origin: ((position % 1) + 1) % 1,
          age: 0,
          strength,
        });
      },
      spin: (velocity = 1.6) => {
        state.velY += velocity;
        state.velX += velocity * 0.25;
      },
      replay: () => {
        state.introProgress = reduceMotion ? 1 : 0;
        state.waves = [];
      },
    };

    const resize = () => {
      state.dpr = Math.min(window.devicePixelRatio || 1, 2);
      state.w = window.innerWidth;
      state.h = window.innerHeight;
      canvas.width = Math.max(1, Math.round(state.w * state.dpr));
      canvas.height = Math.max(1, Math.round(state.h * state.dpr));
      if (reduceMotion) {
        requestAnimationFrame(renderFrame);
      }
    };

    // Torus knot parametric curve
    const knotPoint = (u, R, rTube) => {
      const pu = knotP * u;
      const qu = knotQ * u;
      const cosQ = Math.cos(qu);
      const sinQ = Math.sin(qu);
      const cosP = Math.cos(pu);
      const sinP = Math.sin(pu);
      const rad = R + rTube * cosQ;
      return {
        x: rad * cosP,
        y: rad * sinP,
        z: rTube * sinQ * 1.35,
      };
    };

    const rotate3D = (pt, rx, ry, rz) => {
      // Rotate around X
      const cosX = Math.cos(rx);
      const sinX = Math.sin(rx);
      const y1 = pt.y * cosX - pt.z * sinX;
      const z1 = pt.y * sinX + pt.z * cosX;

      // Rotate around Y
      const cosY = Math.cos(ry);
      const sinY = Math.sin(ry);
      const x2 = pt.x * cosY + z1 * sinY;
      const z2 = -pt.x * sinY + z1 * cosY;

      // Rotate around Z
      const cosZ = Math.cos(rz);
      const sinZ = Math.sin(rz);
      return {
        x: x2 * cosZ - y1 * sinZ,
        y: x2 * sinZ + y1 * cosZ,
        z: z2,
      };
    };

    const normalize = (v) => {
      const len = Math.hypot(v.x, v.y, v.z) || 1;
      return { x: v.x / len, y: v.y / len, z: v.z / len };
    };

    const cross = (a, b) => ({
      x: a.y * b.z - a.z * b.y,
      y: a.z * b.x - a.x * b.z,
      z: a.x * b.y - a.y * b.x,
    });

    const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

    let rafId = 0;
    let lastTime = performance.now();

    const SEGMENTS = 220;
    const TWO_PI = Math.PI * 2;

    const renderFrame = (now) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
      lastTime = now;

      if (!reduceMotion) {
        state.time += dt;
        state.introProgress = Math.min(1, state.introProgress + dt * 0.65);

        // Smooth pointer tracking
        state.pointerX += (state.targetPointerX - state.pointerX) * Math.min(1, dt * 4);
        state.pointerY += (state.targetPointerY - state.pointerY) * Math.min(1, dt * 4);

        // Continuous slow knot turn + momentum decay
        state.rotY += (speed * 0.7 + state.velY) * dt;
        state.rotX += (speed * 0.32 + state.velX) * dt;
        state.rotZ += speed * 0.14 * dt;

        state.velY *= Math.exp(-dt * 2.4);
        state.velX *= Math.exp(-dt * 2.4);

        // Advance twist waves
        state.waves = state.waves
          .map((w) => ({ ...w, age: w.age + dt }))
          .filter((w) => w.age < 2.2);
      }

      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
      ctx.clearRect(0, 0, state.w, state.h);

      const minDim = Math.min(state.w, state.h);
      const scale = minDim * 0.255;
      const R = 1.05;
      const rTube = 0.44;
      const cameraDist = 4.6;
      const fov = minDim * 0.92;
      const centerX = state.w * 0.5 + state.pointerX * 18;
      const centerY = state.h * 0.5 + state.pointerY * 14;

      const rx = state.rotX + state.pointerY * 0.28;
      const ry = state.rotY + state.pointerX * 0.35;
      const rz = state.rotZ;

      // Light direction influenced by pointer
      const lightDir = normalize({
        x: 0.45 + state.pointerX * 0.65,
        y: -0.55 + state.pointerY * 0.65,
        z: 0.85,
      });

      // Eased intro draw reveal
      const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
      const activeSegments = Math.max(
        2,
        Math.floor(SEGMENTS * easeOutCubic(state.introProgress))
      );

      // Precompute ring vertices in 3D
      const samples = [];
      for (let i = 0; i <= SEGMENTS; i++) {
        const uNorm = i / SEGMENTS;
        const u = uNorm * TWO_PI;
        const eps = 0.002;
        const p0 = knotPoint(u, R, rTube);
        const pNext = knotPoint(u + eps, R, rTube);

        const pos3 = rotate3D(p0, rx, ry, rz);
        const next3 = rotate3D(pNext, rx, ry, rz);
        const tangent = normalize({
          x: next3.x - pos3.x,
          y: next3.y - pos3.y,
          z: next3.z - pos3.z,
        });

        // Base radial normal + organic ribbon twist + wave pulses
        const radial = normalize({ x: pos3.x, y: pos3.y, z: pos3.z });
        const binorm = normalize(cross(tangent, radial));
        const norm = normalize(cross(binorm, tangent));

        let twistAngle = u * 2 + state.time * 0.45;
        for (const wave of state.waves) {
          let dist = Math.abs(uNorm - wave.origin);
          if (dist > 0.5) dist = 1 - dist;
          const wavefront = wave.age * 0.55;
          const envelope = Math.exp(-Math.pow((dist - wavefront) * 10, 2)) * (1 - wave.age / 2.2);
          twistAngle += envelope * Math.PI * 1.8 * wave.strength;
        }

        const cosT = Math.cos(twistAngle);
        const sinT = Math.sin(twistAngle);
        const ribbonDir = {
          x: norm.x * cosT + binorm.x * sinT,
          y: norm.y * cosT + binorm.y * sinT,
          z: norm.z * cosT + binorm.z * sinT,
        };
        const surfaceNormal = normalize(cross(tangent, ribbonDir));

        const halfW = (ribbonWidth / 220) * (0.85 + 0.15 * Math.sin(u * 3 + state.time));

        const edge1 = {
          x: (pos3.x + ribbonDir.x * halfW) * scale,
          y: (pos3.y + ribbonDir.y * halfW) * scale,
          z: (pos3.z + ribbonDir.z * halfW) * scale,
        };
        const edge2 = {
          x: (pos3.x - ribbonDir.x * halfW) * scale,
          y: (pos3.y - ribbonDir.y * halfW) * scale,
          z: (pos3.z - ribbonDir.z * halfW) * scale,
        };

        const project = (pt) => {
          const zCam = cameraDist * scale - pt.z;
          const persp = fov / Math.max(80, zCam);
          return {
            x: centerX + pt.x * persp,
            y: centerY + pt.y * persp,
            z: pt.z,
            persp,
          };
        };

        samples.push({
          uNorm,
          centerZ: pos3.z * scale,
          p1: project(edge1),
          p2: project(edge2),
          pMid: project({ x: pos3.x * scale, y: pos3.y * scale, z: pos3.z * scale }),
          normal: surfaceNormal,
          tangent,
        });
      }

      // Build quads and depth-sort back-to-front
      const quads = [];
      for (let i = 0; i < activeSegments; i++) {
        const a = samples[i];
        const b = samples[(i + 1) % SEGMENTS];
        const depth = (a.centerZ + b.centerZ) * 0.5;
        quads.push({ i, a, b, depth });
      }
      quads.sort((q1, q2) => q1.depth - q2.depth);

      // Subtle ambient core glow behind the knot
      const ambientGrad = ctx.createRadialGradient(
        centerX,
        centerY,
        minDim * 0.04,
        centerX,
        centerY,
        minDim * 0.45
      );
      ambientGrad.addColorStop(0, `rgba(${cA.r}, ${cA.g}, ${cA.b}, ${0.09 * opacity})`);
      ambientGrad.addColorStop(0.45, `rgba(${cB.r}, ${cB.g}, ${cB.b}, ${0.06 * opacity})`);
      ambientGrad.addColorStop(1, 'rgba(8, 8, 10, 0)');
      ctx.fillStyle = ambientGrad;
      ctx.fillRect(0, 0, state.w, state.h);

      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      for (const q of quads) {
        const { a, b } = q;
        // Blend cleanly between colorA and colorB cyclically along the knot
        const colorMix = 0.5 + 0.5 * Math.sin(a.uNorm * TWO_PI + state.time * 0.35);
        const base = lerpColor(cA, cB, colorMix);

        // Lighting: diffuse + specular rim highlight
        const ndotl = Math.abs(dot(a.normal, lightDir));
        const viewDir = { x: 0, y: 0, z: 1 };
        const fresnel = Math.pow(1 - Math.abs(dot(a.normal, viewDir)), 2.2);
        const depthNorm = Math.max(0.22, Math.min(1, (q.depth / (scale * 1.4) + 1) * 0.55));

        const litColor = lerpColor(base, cAccent, Math.min(0.85, ndotl * 0.42 + fresnel * 0.45));

        const fillAlpha =
          opacity * depthNorm * (0.2 + ndotl * 0.3 + fresnel * 0.26);

        // Draw translucent glowing ribbon quad
        ctx.beginPath();
        ctx.moveTo(a.p1.x, a.p1.y);
        ctx.lineTo(b.p1.x, b.p1.y);
        ctx.lineTo(b.p2.x, b.p2.y);
        ctx.lineTo(a.p2.x, a.p2.y);
        ctx.closePath();

        ctx.fillStyle = `rgba(${litColor.r}, ${litColor.g}, ${litColor.b}, ${fillAlpha.toFixed(3)})`;
        ctx.fill();

        // Luminous edge filaments along both ribbon borders
        const edgeAlpha = opacity * depthNorm * (0.38 + fresnel * 0.5);
        ctx.strokeStyle = `rgba(${litColor.r}, ${litColor.g}, ${litColor.b}, ${edgeAlpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(0.9, 1.35 * a.pMid.persp * 0.0028);

        ctx.beginPath();
        ctx.moveTo(a.p1.x, a.p1.y);
        ctx.lineTo(b.p1.x, b.p1.y);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(a.p2.x, a.p2.y);
        ctx.lineTo(b.p2.x, b.p2.y);
        ctx.stroke();

        // Soft photon core spine
        if (ndotl > 0.55) {
          const coreAlpha = opacity * depthNorm * (ndotl - 0.55) * 0.75;
          ctx.strokeStyle = `rgba(${cAccent.r}, ${cAccent.g}, ${cAccent.b}, ${coreAlpha.toFixed(3)})`;
          ctx.lineWidth = Math.max(1.2, 2.4 * a.pMid.persp * 0.0028);
          ctx.beginPath();
          ctx.moveTo(a.pMid.x, a.pMid.y);
          ctx.lineTo(b.pMid.x, b.pMid.y);
          ctx.stroke();
        }
      }

      ctx.restore();

      if (!reduceMotion) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const handlePointerMove = (e) => {
      state.targetPointerX = (e.clientX / Math.max(1, state.w) - 0.5) * 2;
      state.targetPointerY = (e.clientY / Math.max(1, state.h) - 0.5) * 2;
    };

    const handlePointerDown = (e) => {
      // Trigger a subtle ribbon twist pulse when clicking empty background
      const interactive = e.target?.closest?.('button, a, input, textarea, [role="button"]');
      if (!interactive) {
        const normPos = e.clientX / Math.max(1, state.w);
        controlsRef.current.flip(normPos, 1.1);
        controlsRef.current.spin(0.55);
      }
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerdown', handlePointerDown, { passive: true });

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [colorA, colorB, accentColor, ribbonWidth, knotP, knotQ, speed, opacity]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`fixed inset-0 h-full w-full pointer-events-none z-0 ${className}`}
    />
  );
});

export default PhotonKnotBackground;
