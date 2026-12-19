/**
 * Cosmetic recolours for the player sprite. Tints are baked once per (sprite, skin) into an
 * offscreen canvas with a hue-rotate colour matrix, so there is no per-frame cost and no
 * dependency on ctx.filter (unsupported on older Safari).
 */
import type { SkinDef } from '../monetization/catalog.ts';
import type { ClassDef } from '../types.ts';

const MAX_TINT_CACHE_ENTRIES = 64;
const MAX_COMPOSED_CACHE_ENTRIES = 48;
const cache = new Map<string, HTMLCanvasElement | null>();

function evictOldestTintedCanvas(): void {
  const firstKey = cache.keys().next().value;
  if (firstKey === undefined) return;
  const old = cache.get(firstKey);
  if (old) {
    // Release backing GPU/bitmap memory promptly when evicting offscreen canvases
    old.width = 0;
    old.height = 0;
  }
  cache.delete(firstKey);
}

export function getTintCacheSize(): number {
  return cache.size;
}

export function clearTintCache(): void {
  for (const canvas of cache.values()) {
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
  cache.clear();
}

function hueRotateMatrix(deg: number): number[] {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [
    0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928,
    0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283,
    0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072,
  ];
}

/** Applies hue/saturation/brightness to RGBA pixels in place (exported for tests). */
export function tintPixels(data: Uint8ClampedArray, skin: Pick<SkinDef, 'hueDeg' | 'saturation' | 'brightness'>): void {
  const m = hueRotateMatrix(skin.hueDeg);
  const m0 = m[0], m1 = m[1], m2 = m[2];
  const m3 = m[3], m4 = m[4], m5 = m[5];
  const m6 = m[6], m7 = m[7], m8 = m[8];
  const sat = skin.saturation;
  const bri = skin.brightness;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    let nr = r * m0 + g * m1 + b * m2;
    let ng = r * m3 + g * m4 + b * m5;
    let nb = r * m6 + g * m7 + b * m8;
    const lum = 0.2126 * nr + 0.7152 * ng + 0.0722 * nb;
    nr = (lum + (nr - lum) * sat) * bri;
    ng = (lum + (ng - lum) * sat) * bri;
    nb = (lum + (nb - lum) * sat) * bri;
    data[i] = nr;
    data[i + 1] = ng;
    data[i + 2] = nb;
  }
}

const composed = new Map<string, SkinDef | null>();

/**
 * Combines a class's placeholder recolour (classes that borrow another class's sprites)
 * with the cosmetic skin chosen in the wardrobe. Returns null when no tint applies.
 */
export function composeClassSkin(
  classDef: Pick<ClassDef, 'id' | 'spriteTint'>,
  skin: SkinDef | null,
): SkinDef | null {
  const base = classDef.spriteTint;
  const hasSkin = Boolean(skin && skin.id !== 'default');
  if (!base) return hasSkin ? skin : null;
  const key = `${classDef.id}|${hasSkin && skin ? skin.id : 'default'}`;
  const hit = composed.get(key);
  if (hit !== undefined) return hit;
  const out: SkinDef = {
    id: `class_${classDef.id}${hasSkin && skin ? `_${skin.id}` : ''}`,
    name: skin?.name ?? '',
    hueDeg: base.hueDeg + (hasSkin && skin ? skin.hueDeg : 0),
    saturation: base.saturation * (hasSkin && skin ? skin.saturation : 1),
    brightness: base.brightness * (hasSkin && skin ? skin.brightness : 1),
    requires: null,
    swatch: skin?.swatch ?? '#ffffff',
  };
  if (composed.size >= MAX_COMPOSED_CACHE_ENTRIES) {
    const oldest = composed.keys().next().value;
    if (oldest !== undefined) composed.delete(oldest);
  }
  composed.set(key, out);
  return out;
}

export function getTintedSprite(
  img: HTMLImageElement,
  skin: SkinDef | null,
): CanvasImageSource {
  if (!skin || skin.id === 'default' || !img.complete || img.naturalWidth === 0) return img;
  const key = `${img.src}|${skin.id}`;
  const hit = cache.get(key);
  if (hit) {
    // Refresh LRU recency
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  if (hit === null) return img; // previously failed (e.g. tainted canvas)
  try {
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const c = canvas.getContext('2d');
    if (!c) throw new Error('no 2d context');
    c.drawImage(img, 0, 0);
    const data = c.getImageData(0, 0, canvas.width, canvas.height);
    tintPixels(data.data, skin);
    c.putImageData(data, 0, 0);
    if (cache.size >= MAX_TINT_CACHE_ENTRIES) {
      evictOldestTintedCanvas();
    }
    cache.set(key, canvas);
    return canvas;
  } catch {
    if (cache.size >= MAX_TINT_CACHE_ENTRIES) {
      evictOldestTintedCanvas();
    }
    cache.set(key, null);
    return img;
  }
}

/** HSL → #rrggbb, used for the animated prism aura. */
export function hslHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const v = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(v * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}
