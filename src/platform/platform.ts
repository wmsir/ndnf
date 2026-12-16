/**
 * One place for everything that differs between the browser, the mobile apps and the desktop
 * app: back button, background/foreground, fullscreen/windowMode, vibration (touch + gamepad),
 * opening links, graceful save-flush on close, and durable storage.
 *
 * Game code calls `platform.*` and never imports Capacitor or Electron.
 */
import {
  detectRuntime,
  getDesktopBridge,
  isMobileApp,
  isSteamDeckRuntime,
  isSteamRuntime,
  type DesktopBridge,
  type RuntimeKind,
  type WindowMode,
} from './runtime.ts';
import { flushActiveMirroredStorage, type DurableStore } from './durable-storage.ts';

export interface PlatformHooks {
  /** Android back button / gesture. */
  onBack: () => void;
  /** The app went to the background (home button, phone call, screen off…). */
  onBackground: () => void;
  onForeground: () => void;
  /** Desktop window entered or left fullscreen. */
  onFullscreenChange?: (on: boolean) => void;
  /** Desktop window display mode changed (`windowed` / `borderless` / `fullscreen`). */
  onWindowModeChange?: (mode: WindowMode) => void;
  /** Fired right before the desktop window closes so the game can persist/flush cleanly. */
  onBeforeClose?: () => void | Promise<void>;
}

export type HapticPattern = number | number[];
export type RumbleSink = (pattern: HapticPattern) => void;

let gamepadRumbleSink: RumbleSink | null = null;

/**
 * Registers the active Gamepad dual-rumble handler (wired by `src/ui/gamepad.ts` or `main.ts`)
 * so `platform.vibrate()` drives Xbox / DualSense / Steam Deck motors on desktop & web.
 */
export function registerRumbleSink(sink: RumbleSink | null): void {
  gamepadRumbleSink = sink;
}

export interface Platform {
  readonly kind: RuntimeKind;
  /** Packaged app (no browser UI, no address bar). */
  readonly isApp: boolean;
  /** Running under Steam / Steamworks build. */
  readonly isSteam: boolean;
  /** Running on Steam Deck (1280×800 handheld). */
  readonly isSteamDeck: boolean;
  /** True on platforms where external virtual-item store links must be hidden (iOS / Steam). */
  readonly suppressExternalStore: boolean;
  /** `true` = always touch layout, `false` = never, `null` = decide from the screen. */
  readonly touchLayout: boolean | null;
  /** Whether a quit / exit action makes sense (Android, desktop; never iOS or web). */
  readonly canExit: boolean;
  /** Whether the in-game fullscreen button should be shown. */
  readonly canToggleFullscreen: boolean;
  init(hooks: PlatformHooks): Promise<void>;
  vibrate(pattern: HapticPattern): void;
  /** Returns true when the platform handled it; false means "use the browser Fullscreen API". */
  toggleFullscreen(): Promise<boolean>;
  isFullscreen(): boolean;
  getWindowMode(): WindowMode;
  setWindowMode(mode: WindowMode): Promise<WindowMode>;
  openSavesFolder(): Promise<boolean>;
  openExternal(url: string): void;
  exitApp(): void;
  /** Flushes queued disk writes before quitting the app cleanly. */
  flushAndExit(): Promise<void>;
  createDurableStore(): DurableStore | null;
}

export function isSafeExternalUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Maps a vibration pattern to a haptic impact strength (iOS ignores durations). */
export function hapticStrength(pattern: HapticPattern): 'LIGHT' | 'MEDIUM' | 'HEAVY' {
  const total = Array.isArray(pattern) ? pattern.reduce((a, b) => a + b, 0) : pattern;
  if (Array.isArray(pattern) || total >= 50) return 'HEAVY';
  return total >= 25 ? 'MEDIUM' : 'LIGHT';
}

function browserVibrate(pattern: HapticPattern): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* unsupported */
  }
}

function emitGamepadRumble(pattern: HapticPattern): void {
  try {
    gamepadRumbleSink?.(pattern);
  } catch {
    /* ignore */
  }
}

function webOpen(url: string): void {
  if (!isSafeExternalUrl(url)) return;
  try {
    window.open(url, '_blank', 'noopener');
  } catch {
    /* popup blocked */
  }
}

class WebPlatform implements Platform {
  readonly kind: RuntimeKind = 'web';
  readonly isApp = false;
  readonly isSteam = isSteamRuntime();
  readonly isSteamDeck = isSteamDeckRuntime();
  readonly suppressExternalStore = this.isSteam;
  readonly touchLayout = null;
  readonly canExit = false;
  readonly canToggleFullscreen = true;
  async init(): Promise<void> {
    /* the page's own visibilitychange / pagehide handlers cover the browser */
  }
  vibrate(pattern: HapticPattern): void {
    browserVibrate(pattern);
    emitGamepadRumble(pattern);
  }
  async toggleFullscreen(): Promise<boolean> {
    return false;
  }
  isFullscreen(): boolean {
    return typeof document !== 'undefined' && Boolean(document.fullscreenElement);
  }
  getWindowMode(): WindowMode {
    return this.isFullscreen() ? 'fullscreen' : 'windowed';
  }
  async setWindowMode(mode: WindowMode): Promise<WindowMode> {
    return mode;
  }
  async openSavesFolder(): Promise<boolean> {
    return false;
  }
  openExternal(url: string): void {
    webOpen(url);
  }
  exitApp(): void {
    /* a web page cannot close its tab */
  }
  async flushAndExit(): Promise<void> {
    await flushActiveMirroredStorage();
  }
  createDurableStore(): DurableStore | null {
    return null;
  }
}

class CapacitorPlatform implements Platform {
  readonly isApp = true;
  readonly isSteam = false;
  readonly isSteamDeck = false;
  readonly touchLayout = true;
  readonly canToggleFullscreen = false;
  readonly canExit: boolean;
  readonly suppressExternalStore: boolean;
  private haptics: typeof import('@capacitor/haptics') | null = null;

  readonly kind: 'android' | 'ios';

  constructor(kind: 'android' | 'ios') {
    this.kind = kind;
    // iOS apps must not quit themselves (App Store guideline 2.5.x) or link out to buy items.
    this.canExit = kind === 'android';
    this.suppressExternalStore = kind === 'ios';
  }

  async init(hooks: PlatformHooks): Promise<void> {
    const [{ App }, haptics] = await Promise.all([
      import('@capacitor/app'),
      import('@capacitor/haptics').catch(() => null),
    ]);
    this.haptics = haptics;
    await Promise.all([
      App.addListener('backButton', () => hooks.onBack()),
      App.addListener('pause', () => hooks.onBackground()),
      App.addListener('resume', () => hooks.onForeground()),
    ]);
  }

  vibrate(pattern: HapticPattern): void {
    emitGamepadRumble(pattern);
    const h = this.haptics;
    if (!h) return;
    void h.Haptics.impact({ style: h.ImpactStyle[capitalize(hapticStrength(pattern))] }).catch(() => undefined);
  }

  async toggleFullscreen(): Promise<boolean> {
    return true; // the app is always fullscreen (system bars hidden in capacitor.config.ts)
  }

  isFullscreen(): boolean {
    return true;
  }

  getWindowMode(): WindowMode {
    return 'fullscreen';
  }

  async setWindowMode(): Promise<WindowMode> {
    return 'fullscreen';
  }

  async openSavesFolder(): Promise<boolean> {
    return false;
  }

  openExternal(url: string): void {
    // Capacitor hands off-app URLs to the system browser on both Android and iOS.
    webOpen(url);
  }

  exitApp(): void {
    if (!this.canExit) return;
    void import('@capacitor/app').then(({ App }) => App.exitApp()).catch(() => undefined);
  }

  async flushAndExit(): Promise<void> {
    await flushActiveMirroredStorage();
    this.exitApp();
  }

  createDurableStore(): DurableStore | null {
    return {
      label: this.kind === 'ios' ? 'UserDefaults' : 'SharedPreferences',
      async get(key) {
        const { Preferences } = await import('@capacitor/preferences');
        return (await Preferences.get({ key })).value;
      },
      async set(key, value) {
        const { Preferences } = await import('@capacitor/preferences');
        await Preferences.set({ key, value });
      },
      async remove(key) {
        const { Preferences } = await import('@capacitor/preferences');
        await Preferences.remove({ key });
      },
    };
  }
}

function capitalize(s: 'LIGHT' | 'MEDIUM' | 'HEAVY'): 'Light' | 'Medium' | 'Heavy' {
  return (s.charAt(0) + s.slice(1).toLowerCase()) as 'Light' | 'Medium' | 'Heavy';
}

class DesktopPlatform implements Platform {
  readonly kind: RuntimeKind = 'desktop';
  readonly isApp = true;
  readonly isSteam: boolean;
  readonly isSteamDeck: boolean;
  readonly suppressExternalStore: boolean;
  readonly touchLayout = false;
  readonly canExit = true;
  readonly canToggleFullscreen = true;
  private fullscreen = false;
  private windowMode: WindowMode = 'windowed';

  private readonly bridge: DesktopBridge;

  constructor(bridge: DesktopBridge) {
    this.bridge = bridge;
    this.isSteam = Boolean(bridge.isSteam) || isSteamRuntime();
    this.isSteamDeck = Boolean(bridge.isSteamDeck) || isSteamDeckRuntime();
    this.suppressExternalStore = this.isSteam;
  }

  async init(hooks: PlatformHooks): Promise<void> {
    this.fullscreen = await this.bridge.isFullscreen().catch(() => false);
    this.windowMode =
      (await this.bridge.getWindowMode?.().catch(() => null)) ??
      (this.fullscreen ? 'fullscreen' : 'windowed');

    this.bridge.onFullscreenChange((on) => {
      this.fullscreen = on;
      if (!on) this.windowMode = 'windowed';
      hooks.onFullscreenChange?.(on);
    });
    this.bridge.onWindowModeChange?.((mode) => {
      this.windowMode = mode;
      this.fullscreen = mode !== 'windowed';
      hooks.onWindowModeChange?.(mode);
    });
    this.bridge.onBeforeClose?.(async () => {
      try {
        await hooks.onBeforeClose?.();
      } finally {
        await flushActiveMirroredStorage();
      }
    });
  }

  vibrate(pattern: HapticPattern): void {
    // Desktop motors live on connected Xbox / DualSense / Steam Deck controllers.
    emitGamepadRumble(pattern);
  }

  async toggleFullscreen(): Promise<boolean> {
    const next: WindowMode = this.windowMode === 'windowed' ? 'fullscreen' : 'windowed';
    await this.setWindowMode(next);
    return true;
  }

  isFullscreen(): boolean {
    return this.fullscreen;
  }

  getWindowMode(): WindowMode {
    return this.windowMode;
  }

  async setWindowMode(mode: WindowMode): Promise<WindowMode> {
    if (this.bridge.setWindowMode) {
      this.windowMode = await this.bridge.setWindowMode(mode).catch(() => this.windowMode);
      this.fullscreen = this.windowMode !== 'windowed';
      return this.windowMode;
    }
    const wantFs = mode !== 'windowed';
    this.fullscreen = await this.bridge.setFullscreen(wantFs).catch(() => this.fullscreen);
    this.windowMode = this.fullscreen ? mode : 'windowed';
    return this.windowMode;
  }

  async openSavesFolder(): Promise<boolean> {
    if (!this.bridge.openSavesFolder) return false;
    return this.bridge.openSavesFolder().catch(() => false);
  }

  openExternal(url: string): void {
    if (!isSafeExternalUrl(url)) return;
    void this.bridge.openExternal(url).catch(() => false);
  }

  exitApp(): void {
    this.bridge.quit();
  }

  async flushAndExit(): Promise<void> {
    await flushActiveMirroredStorage();
    this.bridge.quit();
  }

  createDurableStore(): DurableStore | null {
    const storage = this.bridge.storage;
    return {
      label: 'userData',
      get: (key) => storage.get(key),
      set: (key, value) => storage.set(key, value),
      remove: (key) => storage.remove(key),
    };
  }
}

export function createPlatform(kind: RuntimeKind = detectRuntime()): Platform {
  if (kind === 'desktop') {
    const bridge = getDesktopBridge();
    if (bridge) return new DesktopPlatform(bridge);
  }
  if (isMobileApp(kind)) return new CapacitorPlatform(kind as 'android' | 'ios');
  return new WebPlatform();
}
