/**
 * One place for everything that differs between the browser, the mobile apps and the desktop
 * app: back button, background/foreground, fullscreen, vibration, opening links, quitting and
 * where saves are kept. Game code calls `platform.*` and never imports Capacitor or Electron.
 *
 * Capacitor plugins are imported lazily so the web build does not pay for them.
 */
import {
  detectRuntime,
  getDesktopBridge,
  isMobileApp,
  isNativeApp,
  type DesktopBridge,
  type RuntimeKind,
} from './runtime.ts';
import type { DurableStore } from './durable-storage.ts';

export interface PlatformHooks {
  /** Android back button / gesture. */
  onBack: () => void;
  /** The app went to the background (home button, phone call, screen off…). */
  onBackground: () => void;
  onForeground: () => void;
  /** Desktop window entered or left fullscreen. */
  onFullscreenChange?: (on: boolean) => void;
}

export type HapticPattern = number | number[];

export interface Platform {
  readonly kind: RuntimeKind;
  /** Packaged app (no browser UI, no address bar). */
  readonly isApp: boolean;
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
  openExternal(url: string): void;
  exitApp(): void;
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
  readonly touchLayout = null;
  readonly canExit = false;
  readonly canToggleFullscreen = true;
  async init(): Promise<void> {
    /* the page's own visibilitychange / pagehide handlers cover the browser */
  }
  vibrate(pattern: HapticPattern): void {
    browserVibrate(pattern);
  }
  async toggleFullscreen(): Promise<boolean> {
    return false;
  }
  isFullscreen(): boolean {
    return Boolean(document.fullscreenElement);
  }
  openExternal(url: string): void {
    webOpen(url);
  }
  exitApp(): void {
    /* a web page cannot close its tab */
  }
  createDurableStore(): DurableStore | null {
    return null;
  }
}

class CapacitorPlatform implements Platform {
  readonly isApp = true;
  readonly touchLayout = true;
  readonly canToggleFullscreen = false;
  readonly canExit: boolean;
  private haptics: typeof import('@capacitor/haptics') | null = null;

  readonly kind: 'android' | 'ios';

  constructor(kind: 'android' | 'ios') {
    this.kind = kind;
    // iOS apps must not quit themselves (App Store guideline 2.5.x)
    this.canExit = kind === 'android';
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

  openExternal(url: string): void {
    // Capacitor hands off-app URLs to the system browser on both Android and iOS.
    webOpen(url);
  }

  exitApp(): void {
    if (!this.canExit) return;
    void import('@capacitor/app').then(({ App }) => App.exitApp()).catch(() => undefined);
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
  readonly touchLayout = false;
  readonly canExit = true;
  readonly canToggleFullscreen = true;
  private fullscreen = false;

  private readonly bridge: DesktopBridge;

  constructor(bridge: DesktopBridge) {
    this.bridge = bridge;
  }

  async init(hooks: PlatformHooks): Promise<void> {
    this.fullscreen = await this.bridge.isFullscreen().catch(() => false);
    this.bridge.onFullscreenChange((on) => {
      this.fullscreen = on;
      hooks.onFullscreenChange?.(on);
    });
    // Minimising the window hides the page, which the game's visibilitychange handler already
    // treats as "background"; nothing else to wire here.
  }

  vibrate(): void {
    /* no vibration motor on desktops */
  }

  async toggleFullscreen(): Promise<boolean> {
    this.fullscreen = await this.bridge.setFullscreen(!this.fullscreen).catch(() => this.fullscreen);
    return true;
  }

  isFullscreen(): boolean {
    return this.fullscreen;
  }

  openExternal(url: string): void {
    if (!isSafeExternalUrl(url)) return;
    void this.bridge.openExternal(url).catch(() => false);
  }

  exitApp(): void {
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

export { isNativeApp };
