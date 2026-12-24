/**
 * Zero-allocation VFX & Renderer glow/gradient stamp cache (v3.2.0).
 * Replaces hot per-frame `createRadialGradient` / `createLinearGradient` calls
 * with tiny LRU-cached offscreen canvases blitted via `ctx.drawImage`.
 * Zero canvas shadow-blur. Safe in headless Node environments.
 */

const GLOW_STAMP_SIZE = 64;
const MAX_RADIAL_CACHE = 24;
const MAX_LINEAR_CACHE = 16;

type GlowStyle = 'soft' | 'core';
type LinearDir = 'vertical_up' | 'vertical_down' | 'horizontal_lr';

const radialCache = new Map<string, HTMLCanvasElement>();
const linearCache = new Map<string, HTMLCanvasElement>();
let bottomFadeCanvas: HTMLCanvasElement | null = null;
let dangerVignetteCanvas: HTMLCanvasElement | null = null;
let dangerVignetteKey = '';

function createOffscreenCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function parseColorRgb(color: string): [number, number, number] {
  const s = color.trim();
  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16) || 0,
        parseInt(hex[1] + hex[1], 16) || 0,
        parseInt(hex[2] + hex[2], 16) || 0,
      ];
    }
    if (hex.length >= 6) {
      return [
        parseInt(hex.slice(0, 2), 16) || 0,
        parseInt(hex.slice(2, 4), 16) || 0,
        parseInt(hex.slice(4, 6), 16) || 0,
      ];
    }
  }
  const m = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (m) {
    return [Number(m[1]) || 0, Number(m[2]) || 0, Number(m[3]) || 0];
  }
  return [255, 255, 255];
}

function rgbaOf(color: string, alpha: number): string {
  const [r, g, b] = parseColorRgb(color);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r},${g},${b},${a})`;
}

function getRadialGlowStamp(color: string, style: GlowStyle): HTMLCanvasElement | null {
  const key = `${style}:${color}`;
  const hit = radialCache.get(key);
  if (hit) {
    // LRU touch
    radialCache.delete(key);
    radialCache.set(key, hit);
    return hit;
  }

  const canvas = createOffscreenCanvas(GLOW_STAMP_SIZE, GLOW_STAMP_SIZE);
  if (!canvas) return null;
  const gctx = canvas.getContext('2d');
  if (!gctx) return null;

  const half = GLOW_STAMP_SIZE * 0.5;
  const grad = gctx.createRadialGradient(half, half, 0, half, half, half);
  if (style === 'core') {
    grad.addColorStop(0, 'rgba(255,255,255,0.98)');
    grad.addColorStop(0.28, rgbaOf(color, 0.88));
    grad.addColorStop(0.65, rgbaOf(color, 0.28));
    grad.addColorStop(1, rgbaOf(color, 0));
  } else {
    grad.addColorStop(0, rgbaOf(color, 1));
    grad.addColorStop(0.36, rgbaOf(color, 0.52));
    grad.addColorStop(0.72, rgbaOf(color, 0.14));
    grad.addColorStop(1, rgbaOf(color, 0));
  }
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, GLOW_STAMP_SIZE, GLOW_STAMP_SIZE);

  if (radialCache.size >= MAX_RADIAL_CACHE) {
    const oldest = radialCache.keys().next().value;
    if (oldest !== undefined) radialCache.delete(oldest);
  }
  radialCache.set(key, canvas);
  return canvas;
}

/**
 * Draws a cached 64x64 radial glow stamp scaled cleanly to `(radiusX*2, radiusY*2)`.
 * Multiplies cleanly with the caller's existing `ctx.globalAlpha`.
 */
export function drawRadialGlowStamp(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  color: string,
  alpha = 1,
  style: GlowStyle = 'soft',
): void {
  if (alpha <= 0.004 || radiusX <= 0.5 || radiusY <= 0.5) return;
  const stamp = getRadialGlowStamp(color, style);
  const prevAlpha = ctx.globalAlpha;
  ctx.globalAlpha = prevAlpha * Math.min(1, alpha);
  if (stamp) {
    ctx.drawImage(stamp, x - radiusX, y - radiusY, radiusX * 2, radiusY * 2);
  } else {
    // Headless fallback with zero gradient allocation
    ctx.fillStyle = rgbaOf(color, 0.45);
    ctx.beginPath();
    ctx.ellipse(x, y, radiusX, radiusY, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = prevAlpha;
}

function getLinearRampStamp(color: string, dir: LinearDir): HTMLCanvasElement | null {
  const key = `${dir}:${color}`;
  const hit = linearCache.get(key);
  if (hit) {
    linearCache.delete(key);
    linearCache.set(key, hit);
    return hit;
  }

  const horiz = dir === 'horizontal_lr';
  const w = horiz ? 64 : 1;
  const h = horiz ? 1 : 64;
  const canvas = createOffscreenCanvas(w, h);
  if (!canvas) return null;
  const gctx = canvas.getContext('2d');
  if (!gctx) return null;

  const grad = horiz
    ? gctx.createLinearGradient(0, 0, w, 0)
    : dir === 'vertical_up'
      ? gctx.createLinearGradient(0, h, 0, 0)
      : gctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, rgbaOf(color, 0.92));
  grad.addColorStop(0.55, rgbaOf(color, 0.35));
  grad.addColorStop(1, rgbaOf(color, 0));
  gctx.fillStyle = grad;
  gctx.fillRect(0, 0, w, h);

  if (linearCache.size >= MAX_LINEAR_CACHE) {
    const oldest = linearCache.keys().next().value;
    if (oldest !== undefined) linearCache.delete(oldest);
  }
  linearCache.set(key, canvas);
  return canvas;
}

/**
 * Draws a cached linear ramp beam (loot beams, portal rays, barrier glow)
 * without allocating a per-frame `CanvasGradient`.
 */
export function drawLinearRampStamp(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  alpha = 1,
  dir: LinearDir = 'vertical_up',
): void {
  if (alpha <= 0.004 || w <= 0.5 || h <= 0.5) return;
  const stamp = getLinearRampStamp(color, dir);
  const prevAlpha = ctx.globalAlpha;
  ctx.globalAlpha = prevAlpha * Math.min(1, alpha);
  if (stamp) {
    ctx.drawImage(stamp, x, y, w, h);
  } else {
    ctx.fillStyle = rgbaOf(color, 0.4);
    ctx.fillRect(x, y, w, h);
  }
  ctx.globalAlpha = prevAlpha;
}

/**
 * Cached 1x160 bottom stage vignette strip (replaces 60Hz `createLinearGradient` in renderer.ts).
 */
export function drawBottomStageFade(
  ctx: CanvasRenderingContext2D,
  stageW: number,
  stageH: number,
): void {
  if (!bottomFadeCanvas) {
    const c = createOffscreenCanvas(1, 160);
    if (c) {
      const gctx = c.getContext('2d');
      if (gctx) {
        const g = gctx.createLinearGradient(0, 0, 0, 160);
        g.addColorStop(0, 'rgba(6, 5, 11, 0)');
        g.addColorStop(1, 'rgba(6, 5, 11, 0.45)');
        gctx.fillStyle = g;
        gctx.fillRect(0, 0, 1, 160);
      }
      bottomFadeCanvas = c;
    }
  }
  if (bottomFadeCanvas) {
    ctx.drawImage(bottomFadeCanvas, 0, stageH - 160, stageW, 160);
  } else {
    ctx.fillStyle = 'rgba(6, 5, 11, 0.25)';
    ctx.fillRect(0, stageH - 160, stageW, 160);
  }
}

/**
 * Cached half-res crimson low-HP danger vignette (replaces 60Hz full-screen `createRadialGradient`).
 */
export function drawDangerVignette(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  alpha: number,
): void {
  if (alpha <= 0.004) return;
  const cw = Math.max(64, Math.round(w * 0.5));
  const ch = Math.max(64, Math.round(h * 0.5));
  const key = `${cw}x${ch}`;
  if (!dangerVignetteCanvas || dangerVignetteKey !== key) {
    const c = createOffscreenCanvas(cw, ch);
    if (c) {
      const gctx = c.getContext('2d');
      if (gctx) {
        const g = gctx.createRadialGradient(
          cw * 0.5,
          ch * 0.5,
          cw * 0.22,
          cw * 0.5,
          ch * 0.5,
          cw * 0.65,
        );
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, 'rgba(220, 20, 45, 1)');
        gctx.fillStyle = g;
        gctx.fillRect(0, 0, cw, ch);
      }
      dangerVignetteCanvas = c;
      dangerVignetteKey = key;
    }
  }
  const prevAlpha = ctx.globalAlpha;
  ctx.globalAlpha = prevAlpha * Math.min(1, alpha);
  if (dangerVignetteCanvas) {
    ctx.drawImage(dangerVignetteCanvas, 0, 0, w, h);
  } else {
    ctx.fillStyle = 'rgba(220, 20, 45, 0.35)';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.globalAlpha = prevAlpha;
}

/**
 * Clears all cached glow/vignette offscreen canvases (invoked from `clearPanoramaCache`).
 */
export function clearGlowCache(): void {
  radialCache.clear();
  linearCache.clear();
  bottomFadeCanvas = null;
  dangerVignetteCanvas = null;
  dangerVignetteKey = '';
}
