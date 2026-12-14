/**
 * Which shell the game is running in. The same `dist/` bundle runs in all of them:
 *
 * - `web`     — a normal browser tab (demo site, WeChat in-app browser…)
 * - `android` / `ios` — the Capacitor app (see capacitor.config.ts, android/, ios/)
 * - `desktop` — the Electron app for Windows / macOS / Linux (see electron/)
 */
export type RuntimeKind = 'web' | 'android' | 'ios' | 'desktop';

/** API the Electron preload script exposes as `window.abyssDesktop` (electron/preload.cjs). */
export interface DesktopBridge {
  readonly platform: string;
  readonly appVersion: string;
  isFullscreen(): Promise<boolean>;
  setFullscreen(on: boolean): Promise<boolean>;
  onFullscreenChange(cb: (on: boolean) => void): void;
  openExternal(url: string): Promise<boolean>;
  quit(): void;
  storage: {
    get(key: string): Promise<string | null>;
    set(key: string, value: string): Promise<void>;
    remove(key: string): Promise<void>;
  };
}

/** Minimal shape of the global Capacitor injects into native WebViews before any page script runs. */
interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
}

export interface RuntimeGlobals {
  abyssDesktop?: DesktopBridge;
  Capacitor?: CapacitorGlobal;
}

export function detectRuntime(g: RuntimeGlobals = globalThis as RuntimeGlobals): RuntimeKind {
  if (g.abyssDesktop && typeof g.abyssDesktop.isFullscreen === 'function') return 'desktop';
  const cap = g.Capacitor;
  try {
    if (cap?.isNativePlatform?.()) {
      const p = cap.getPlatform?.();
      if (p === 'android' || p === 'ios') return p;
    }
  } catch {
    /* not native */
  }
  return 'web';
}

export function isNativeApp(kind: RuntimeKind): boolean {
  return kind !== 'web';
}

export function isMobileApp(kind: RuntimeKind): boolean {
  return kind === 'android' || kind === 'ios';
}

export function getDesktopBridge(g: RuntimeGlobals = globalThis as RuntimeGlobals): DesktopBridge | null {
  return g.abyssDesktop ?? null;
}
