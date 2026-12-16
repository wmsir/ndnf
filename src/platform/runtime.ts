/**
 * Which shell the game is running in. The same `dist/` bundle runs in all of them:
 *
 * - `web`     — a normal browser tab (demo site, WeChat in-app browser…)
 * - `android` / `ios` — the Capacitor app (see capacitor.config.ts, android/, ios/)
 * - `desktop` — the Electron app for Windows / macOS / Linux / Steam / Steam Deck (see electron/)
 */
export type RuntimeKind = 'web' | 'android' | 'ios' | 'desktop';

export type WindowMode = 'windowed' | 'borderless' | 'fullscreen';

export interface SteamRuntimeInfo {
  /** True when the native Steamworks SDK (`steamworks.js`) initialized against a live Steam client. */
  available: boolean;
  /** True when launched as a Steam build / under Steam (`SteamAppId` / Steam Deck / SDK). */
  isSteam: boolean;
  appId: number;
  steamId: string;
  personaName: string;
  isSteamDeck: boolean;
  isBigPicture: boolean;
  cloudEnabled: boolean;
  savesDir: string;
  /** True on Steam builds where external digital-goods links must stay hidden. */
  suppressExternalStore: boolean;
}

export interface DesktopSteamBridge {
  getInfo(): Promise<SteamRuntimeInfo>;
  unlockAchievement(id: string): Promise<{ ok: boolean; synced: boolean; apiName: string }>;
  setRichPresence(key: string, value: string): Promise<boolean>;
  clearRichPresence(): Promise<boolean>;
  isDlcInstalled(dlcAppId: number): Promise<boolean>;
  activateOverlay(dialog?: string): Promise<boolean>;
}

/** API the Electron preload script exposes as `window.abyssDesktop` (electron/preload.cjs). */
export interface DesktopBridge {
  readonly platform: string;
  readonly appVersion: string;
  readonly isSteam?: boolean;
  readonly isSteamDeck?: boolean;
  isFullscreen(): Promise<boolean>;
  setFullscreen(on: boolean): Promise<boolean>;
  onFullscreenChange(cb: (on: boolean) => void): void;
  getWindowMode?(): Promise<WindowMode>;
  setWindowMode?(mode: WindowMode): Promise<WindowMode>;
  onWindowModeChange?(cb: (mode: WindowMode) => void): () => void;
  onBeforeClose?(cb: () => void | Promise<void>): () => void;
  openSavesFolder?(): Promise<boolean>;
  openExternal(url: string): Promise<boolean>;
  quit(): void;
  storage: {
    get(key: string): Promise<string | null>;
    set(key: string, value: string): Promise<void>;
    remove(key: string): Promise<void>;
    list?(): Promise<string[]>;
  };
  steam?: DesktopSteamBridge;
}

/** Minimal shape of the global Capacitor injects into native WebViews before any page script runs. */
interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
}

export interface RuntimeGlobals {
  abyssDesktop?: DesktopBridge;
  Capacitor?: CapacitorGlobal;
  navigator?: { userAgent?: string };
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

export function isSteamRuntime(g: RuntimeGlobals = globalThis as RuntimeGlobals): boolean {
  if (g.abyssDesktop?.isSteam) return true;
  const ua = g.navigator?.userAgent ?? '';
  return /\bSteam\b|\bValve Steam\b/i.test(ua);
}

export function isSteamDeckRuntime(g: RuntimeGlobals = globalThis as RuntimeGlobals): boolean {
  if (g.abyssDesktop?.isSteamDeck) return true;
  const ua = g.navigator?.userAgent ?? '';
  return /\bSteamDeck\b|\bValve Steam Gamepad\b/i.test(ua);
}
