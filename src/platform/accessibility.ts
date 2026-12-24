/**
 * Steam-grade accessibility, comfort & visual feedback settings.
 *
 * Stored in its own persistent key (`ACCESSIBILITY_STORAGE_KEY`, mirrored to disk on desktop)
 * so it integrates cleanly with `CombatWorld`, `renderer.ts`, `settings-ui.ts`, and `gamepad.ts`
 * without altering the locked `SaveSettings` schema in `src/types.ts`.
 */
import type { StorageLike } from '../systems/meta-save.ts';

export type IntensityLevel = 0 | 0.5 | 1;
export type HudScaleLevel = 1 | 1.15 | 1.25 | 1.4 | 1.5;
export type GamepadGlyphPref = 'auto' | 'xbox' | 'playstation' | 'steamdeck';
/** Awakening cut-in banner: `auto` = full on desktop / slim ribbon on mobile, `compact` = slim everywhere, `off` = hidden. */
export type UltBannerStyle = 'auto' | 'compact' | 'off';
/** Mobile touch button scale preset (mapped safely in CSS to preserve >=44x44px hit targets). */
export type TouchButtonScale = 0.9 | 1 | 1.12;
/** Mobile touch controls opacity preset. */
export type TouchOpacityLevel = 0.55 | 0.75 | 1;

export interface AccessibilityConfig {
  /** Camera screen-shake multiplier: 0 = Off, 0.5 = Mild, 1 = Standard. */
  screenShake: IntensityLevel;
  /** Combat hitstop freeze multiplier: 0 = Off, 0.5 = Light, 1 = Standard. */
  hitstop: IntensityLevel;
  /** Show floating damage / crit numbers during combat. */
  showDamageNumbers: boolean;
  /** Photosensitivity mode: softens red damage flashes & bright full-screen blooms. */
  reduceFlash: boolean;
  /** High-contrast colorblind assist: adds geometric patterns & icons on telegraphs/elements. */
  colorblindMode: boolean;
  /** Assist mode: reduces incoming damage (-30%) and widens dodge i-frames (+0.10s). */
  assistMode: boolean;
  /** Controller dual-rumble multiplier (Xbox / DualSense / Steam Deck). */
  gamepadRumble: IntensityLevel;
  /** UI / HUD readability scale (supports up to 1.5× for handhelds & small screens). */
  hudScale: HudScaleLevel;
  /** Button prompt icon set (`auto` detects Xbox / DualSense / Steam Deck from controller id). */
  gamepadGlyph: GamepadGlyphPref;
  /** Ask before exiting the desktop app from title/map. */
  confirmBeforeQuit: boolean;
  /** Show compact live FPS / frame-time / quality performance overlay during combat. */
  showPerfHud: boolean;
  /** Awakening Ultimate cut-in banner style (never blocks the central playfield on mobile). */
  ultBannerStyle: UltBannerStyle;
  /** Start combat tutorial / coach prompts collapsed and hide low-priority combat pills. */
  minimalCombatPrompts: boolean;
  /** Mobile touch controls button scale preset (`0.9` | `1` | `1.12`). */
  touchButtonScale: TouchButtonScale;
  /** Mobile touch controls opacity preset (`0.55` | `0.75` | `1`). */
  touchOpacity: TouchOpacityLevel;
  /** Left-handed mobile touch layout (joystick right, skill cluster left). */
  leftHandedTouch: boolean;
}

export type AccessibilitySettings = AccessibilityConfig;

export interface AccessibilityWorldTarget {
  hitstopScale?: number;
  screenShakeScale?: number;
  showDamageNumbers?: boolean;
  reduceFlash?: boolean;
  colorblindMode?: boolean;
  assistMode?: boolean;
}

export const ACCESSIBILITY_STORAGE_KEY = 'abyss_covenant_v1:accessibility';

export const DEFAULT_ACCESSIBILITY: Readonly<AccessibilityConfig> = Object.freeze({
  screenShake: 1,
  hitstop: 1,
  showDamageNumbers: true,
  reduceFlash: false,
  colorblindMode: false,
  assistMode: false,
  gamepadRumble: 1,
  hudScale: 1,
  gamepadGlyph: 'auto',
  confirmBeforeQuit: true,
  showPerfHud: false,
  ultBannerStyle: 'auto',
  minimalCombatPrompts: false,
  touchButtonScale: 1,
  touchOpacity: 1,
  leftHandedTouch: false,
});

function pickIntensity(v: unknown, fallback: IntensityLevel): IntensityLevel {
  return v === 0 || v === 0.5 || v === 1 ? v : fallback;
}

function pickHudScale(v: unknown, fallback: HudScaleLevel): HudScaleLevel {
  return v === 1 || v === 1.15 || v === 1.25 || v === 1.4 || v === 1.5 ? v : fallback;
}

function pickUltBanner(v: unknown, fallback: UltBannerStyle): UltBannerStyle {
  return v === 'auto' || v === 'compact' || v === 'off' ? v : fallback;
}

function pickTouchScale(v: unknown, fallback: TouchButtonScale): TouchButtonScale {
  if (v === 0.9 || v === 1 || v === 1.12) return v;
  if (typeof v === 'number' && Number.isFinite(v)) {
    if (v <= 0.95) return 0.9;
    if (v >= 1.06) return 1.12;
    return 1;
  }
  return fallback;
}

function pickTouchOpacity(v: unknown, fallback: TouchOpacityLevel): TouchOpacityLevel {
  if (v === 0.55 || v === 0.75 || v === 1) return v;
  if (typeof v === 'number' && Number.isFinite(v)) {
    if (v <= 0.65) return 0.55;
    if (v >= 0.875) return 1;
    return 0.75;
  }
  return fallback;
}

function pickGlyphPref(v: unknown, fallback: GamepadGlyphPref): GamepadGlyphPref {
  return v === 'auto' || v === 'xbox' || v === 'playstation' || v === 'steamdeck' ? v : fallback;
}

export function normalizeAccessibilityConfig(
  raw: unknown,
  opts?: { isSteamDeck?: boolean },
): AccessibilityConfig {
  const defaultScale: HudScaleLevel = opts?.isSteamDeck ? 1.15 : 1;
  const src = raw && typeof raw === 'object' ? (raw as Partial<AccessibilityConfig>) : {};
  return {
    screenShake: pickIntensity(src.screenShake, DEFAULT_ACCESSIBILITY.screenShake),
    hitstop: pickIntensity(src.hitstop, DEFAULT_ACCESSIBILITY.hitstop),
    showDamageNumbers:
      typeof src.showDamageNumbers === 'boolean'
        ? src.showDamageNumbers
        : DEFAULT_ACCESSIBILITY.showDamageNumbers,
    reduceFlash:
      typeof src.reduceFlash === 'boolean' ? src.reduceFlash : DEFAULT_ACCESSIBILITY.reduceFlash,
    colorblindMode:
      typeof src.colorblindMode === 'boolean'
        ? src.colorblindMode
        : DEFAULT_ACCESSIBILITY.colorblindMode,
    assistMode:
      typeof src.assistMode === 'boolean'
        ? src.assistMode
        : DEFAULT_ACCESSIBILITY.assistMode,
    gamepadRumble: pickIntensity(src.gamepadRumble, DEFAULT_ACCESSIBILITY.gamepadRumble),
    hudScale: pickHudScale(src.hudScale, defaultScale),
    gamepadGlyph: pickGlyphPref(src.gamepadGlyph, DEFAULT_ACCESSIBILITY.gamepadGlyph),
    confirmBeforeQuit:
      typeof src.confirmBeforeQuit === 'boolean'
        ? src.confirmBeforeQuit
        : DEFAULT_ACCESSIBILITY.confirmBeforeQuit,
    showPerfHud:
      typeof src.showPerfHud === 'boolean'
        ? src.showPerfHud
        : DEFAULT_ACCESSIBILITY.showPerfHud,
    ultBannerStyle: pickUltBanner(src.ultBannerStyle, DEFAULT_ACCESSIBILITY.ultBannerStyle),
    minimalCombatPrompts:
      typeof src.minimalCombatPrompts === 'boolean'
        ? src.minimalCombatPrompts
        : DEFAULT_ACCESSIBILITY.minimalCombatPrompts,
    touchButtonScale: pickTouchScale(
      src.touchButtonScale,
      DEFAULT_ACCESSIBILITY.touchButtonScale,
    ),
    touchOpacity: pickTouchOpacity(src.touchOpacity, DEFAULT_ACCESSIBILITY.touchOpacity),
    leftHandedTouch:
      typeof src.leftHandedTouch === 'boolean'
        ? src.leftHandedTouch
        : DEFAULT_ACCESSIBILITY.leftHandedTouch,
  };
}

/** Syncs CSS custom properties and data flags onto `document.documentElement` (no-op headless). */
export function applyAccessibilityToDocument(
  cfg: Pick<
    AccessibilityConfig,
    | 'hudScale'
    | 'reduceFlash'
    | 'colorblindMode'
    | 'showPerfHud'
    | 'ultBannerStyle'
    | 'minimalCombatPrompts'
    | 'touchButtonScale'
    | 'touchOpacity'
    | 'leftHandedTouch'
  >,
  doc?: Document | null,
): void {
  const targetDoc = doc === undefined ? (typeof document !== 'undefined' ? document : null) : doc;
  const root = targetDoc?.documentElement;
  if (!root) return;
  root.style.setProperty('--hud-scale', String(cfg.hudScale));
  root.style.setProperty('--touch-scale', String(cfg.touchButtonScale));
  root.style.setProperty('--touch-opacity', String(cfg.touchOpacity));
  root.dataset.reduceFlash = cfg.reduceFlash ? '1' : '0';
  root.dataset.colorblind = cfg.colorblindMode ? '1' : '0';
  root.dataset.hudScale = String(cfg.hudScale);
  root.dataset.perfHud = cfg.showPerfHud ? '1' : '0';
  root.dataset.ultBanner = cfg.ultBannerStyle;
  root.dataset.minimalPrompts = cfg.minimalCombatPrompts ? '1' : '0';
  root.dataset.touchScale = String(cfg.touchButtonScale);
  root.dataset.leftHandedTouch = cfg.leftHandedTouch ? '1' : '0';
}

function resolveDefaultStorage(): StorageLike | null {
  try {
    return typeof globalThis !== 'undefined' && 'localStorage' in globalThis
      ? (globalThis.localStorage ?? null)
      : null;
  } catch {
    return null;
  }
}

export class AccessibilityStore {
  private config: AccessibilityConfig = { ...DEFAULT_ACCESSIBILITY };
  private storage: StorageLike | null = null;
  private listeners = new Set<(cfg: AccessibilityConfig) => void>();

  load(storage?: StorageLike | null, opts?: { isSteamDeck?: boolean }): AccessibilityConfig {
    this.storage = storage === undefined ? resolveDefaultStorage() : storage;
    try {
      const raw = this.storage?.getItem(ACCESSIBILITY_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      this.config = normalizeAccessibilityConfig(parsed, opts);
    } catch {
      this.config = normalizeAccessibilityConfig(null, opts);
    }
    this.applyToDocument();
    return this.get();
  }

  get(): AccessibilityConfig {
    return { ...this.config };
  }

  update(patch: Partial<AccessibilityConfig>): AccessibilityConfig {
    this.config = normalizeAccessibilityConfig({ ...this.config, ...patch });
    this.persist();
    this.applyToDocument();
    this.emit();
    return this.get();
  }

  reset(opts?: { isSteamDeck?: boolean }): AccessibilityConfig {
    this.config = normalizeAccessibilityConfig(null, opts);
    this.persist();
    this.applyToDocument();
    this.emit();
    return this.get();
  }

  /** Syncs CSS custom properties and data flags onto `document.documentElement` (no-op headless). */
  applyToDocument(doc?: Document | null): void {
    applyAccessibilityToDocument(this.config, doc);
  }

  /** Pushes all combat/render accessibility switches onto a live `CombatWorld`. */
  applyToWorld(world: AccessibilityWorldTarget | null | undefined): void {
    if (!world) return;
    world.screenShakeScale = this.config.screenShake;
    world.hitstopScale = this.config.hitstop;
    world.showDamageNumbers = this.config.showDamageNumbers;
    world.reduceFlash = this.config.reduceFlash;
    world.colorblindMode = this.config.colorblindMode;
    world.assistMode = this.config.assistMode;
  }

  onChange(cb: (cfg: AccessibilityConfig) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private persist(): void {
    const store = this.storage ?? resolveDefaultStorage();
    if (!store) return;
    try {
      store.setItem(ACCESSIBILITY_STORAGE_KEY, JSON.stringify(this.config));
    } catch {
      /* ignore quota errors */
    }
  }

  private emit(): void {
    const snap = this.get();
    for (const cb of this.listeners) {
      try {
        cb(snap);
      } catch {
        /* ignore */
      }
    }
  }
}

export const accessibilityConfig = new AccessibilityStore();
