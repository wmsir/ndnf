/**
 * Full Gamepad subsystem for Steam, Steam Deck, Xbox, and DualSense controllers.
 *
 * Covers:
 * - 60Hz `navigator.getGamepads()` polling with radial deadzone & button edge detection.
 * - Automatic controller glyph detection (Xbox / PlayStation / Steam Deck) & input-device switching.
 * - Full combat controls (Left Stick analog + outer-ring sprint, X attack, A jump, B dodge,
 *   Y/LB/RB/LT skills 1-4, RT awakening, D-Pad Up/Down potions, Start pause).
 * - Mouse-free 2D spatial DOM navigation across every screen & modal (Title, Hub 9 tabs via LB/RB,
 *   Star-Map nodes, Boon Draft + Y reroll, Shop, Campfire, Altar, Event, Settings sliders, Pause,
 *   Extract, Victory Cards, Game Over).
 * - Dual-rumble haptics registered into `src/platform/platform.ts`.
 */
import type { InputState } from '../types.ts';
import type { GamepadGlyphStyle, InputDeviceKind } from '../platform/input-bindings.ts';
import { accessibilityConfig } from '../platform/accessibility.ts';
import { registerRumbleSink, type HapticPattern } from '../platform/platform.ts';

export type NavDirection = 'up' | 'down' | 'left' | 'right';

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface IndexedRect {
  index: number;
  rect: RectLike;
}

export interface RumbleParams {
  duration: number;
  weakMagnitude: number;
  strongMagnitude: number;
}

export interface GamepadCallbacks {
  /** Return true only when live combat is running and NOT paused. */
  isInLiveCombat: () => boolean;
  /** Trigger active skill slot (0..3 = skills 1-4, 4 = awakening). */
  onSkill: (slotIndex: number) => void;
  /** Drink an HP or MP potion. */
  onPotion: (kind: 'hp' | 'mp') => void;
  /** Iron Assault: swap active / reserve special weapon (D-Pad Left). */
  onSwapWeapon?: () => void;
  /** Iron Assault: trigger Nova Screen Bomb (D-Pad Right). */
  onNovaBomb?: () => void;
  /** Toggle pause in combat (or resume from pause modal). */
  onPause: () => void;
  /** Back/cancel navigation (dismiss modal, hub->title, title->exit prompt). */
  onBack: () => void;
  /** Called whenever active input device or controller glyph style changes. */
  onDeviceChange?: (device: InputDeviceKind, glyph: GamepadGlyphStyle) => void;
  /** Unlocks WebAudio on first controller press. */
  onAudioUnlock?: () => void;
  /** Optional root container for spatial menu focus (defaults to `.stage-shell` or `document.body`). */
  getUiRoot?: () => HTMLElement | null;
}

export const EMPTY_GAMEPAD_INPUT: Readonly<InputState> = Object.freeze({
  left: false,
  right: false,
  up: false,
  down: false,
  jump: false,
  attack: false,
  dash: false,
});

// Standard W3C Gamepad button indices
const BTN_A = 0; // Cross (PS) / A (Xbox/Deck)
const BTN_B = 1; // Circle / B
const BTN_X = 2; // Square / X
const BTN_Y = 3; // Triangle / Y
const BTN_LB = 4; // L1 / LB
const BTN_RB = 5; // R1 / RB
const BTN_LT = 6; // L2 / LT
const BTN_RT = 7; // R2 / RT
const BTN_START = 9; // Options / Menu
const BTN_DPAD_UP = 12;
const BTN_DPAD_DOWN = 13;
const BTN_DPAD_LEFT = 14;
const BTN_DPAD_RIGHT = 15;

const STICK_DEADZONE = 0.22;
const STICK_DIGITAL_THRESHOLD = 0.36;
const STICK_SPRINT_THRESHOLD = 0.88;
const TRIGGER_THRESHOLD = 0.42;
const NAV_INITIAL_REPEAT_SEC = 0.32;
const NAV_REPEAT_SEC = 0.11;

/** Pure helper: identifies button prompt glyphs from a Web Gamepad `id` string. */
export function detectGamepadGlyphStyle(id: string): GamepadGlyphStyle {
  const s = (id || '').toLowerCase();
  if (
    s.includes('steam deck') ||
    s.includes('valve') ||
    s.includes('28de') ||
    s.includes('neptune') ||
    s.includes('steam virtual gamepad')
  ) {
    return 'steamdeck';
  }
  if (s.includes('xbox') || s.includes('xinput') || s.includes('045e')) {
    return 'xbox';
  }
  if (
    s.includes('dualsense') ||
    s.includes('dualshock') ||
    s.includes('playstation') ||
    s.includes('054c') ||
    s.includes('ps4') ||
    s.includes('ps5') ||
    s.startsWith('wireless controller')
  ) {
    return 'playstation';
  }
  return 'xbox';
}

/** Pure helper: applies circular deadzone and remaps remaining travel cleanly to 0..1. */
export function applyRadialDeadzone(
  rawX: number,
  rawY: number,
  deadzone = STICK_DEADZONE,
): { x: number; y: number; magnitude: number } {
  const x0 = Number.isFinite(rawX) ? rawX : 0;
  const y0 = Number.isFinite(rawY) ? rawY : 0;
  const rawMag = Math.hypot(x0, y0);
  if (rawMag <= deadzone || deadzone >= 0.99) {
    return { x: 0, y: 0, magnitude: 0 };
  }
  const clampedMag = Math.min(1, rawMag);
  const rescaled = (clampedMag - deadzone) / (1 - deadzone);
  const scale = rescaled / rawMag;
  return {
    x: x0 * scale,
    y: y0 * scale,
    magnitude: rescaled,
  };
}

/** Pure helper: converts a haptic pattern + intensity scale into dual-rumble parameters. */
export function computeRumbleParams(
  pattern: HapticPattern,
  intensityScale = 1,
): RumbleParams | null {
  const scale = Math.max(0, Math.min(1, intensityScale));
  if (scale <= 0) return null;
  const isPattern = Array.isArray(pattern);
  const totalMs = isPattern ? pattern.reduce((a, b) => a + Math.max(0, b), 0) : Math.max(0, pattern);
  if (totalMs <= 0) return null;

  const duration = Math.max(45, Math.min(320, Math.round(totalMs * (isPattern ? 1.4 : 2.1))));
  const heavy = isPattern || totalMs >= 45;
  const medium = !heavy && totalMs >= 22;
  const strongMagnitude = (heavy ? 0.85 : medium ? 0.45 : 0.18) * scale;
  const weakMagnitude = (heavy ? 0.95 : medium ? 0.65 : 0.35) * scale;
  return {
    duration,
    weakMagnitude: Math.round(weakMagnitude * 100) / 100,
    strongMagnitude: Math.round(strongMagnitude * 100) / 100,
  };
}

/**
 * Pure 2D spatial navigation solver: picks the candidate whose center lies best in `dir`
 * relative to `origin`, favoring primary-axis alignment and penalizing orthogonal drift.
 * Returns candidate `.index` or `-1` when no candidate sits in that direction.
 */
export function pickSpatialNeighbor(
  origin: RectLike,
  candidates: readonly IndexedRect[],
  dir: NavDirection,
): number {
  const ox = origin.left + origin.width * 0.5;
  const oy = origin.top + origin.height * 0.5;
  let bestIdx = -1;
  let bestScore = Infinity;

  for (const cand of candidates) {
    const cx = cand.rect.left + cand.rect.width * 0.5;
    const cy = cand.rect.top + cand.rect.height * 0.5;
    const dx = cx - ox;
    const dy = cy - oy;

    let primary = 0;
    let ortho = 0;
    if (dir === 'right') {
      primary = dx;
      ortho = Math.abs(dy);
    } else if (dir === 'left') {
      primary = -dx;
      ortho = Math.abs(dy);
    } else if (dir === 'down') {
      primary = dy;
      ortho = Math.abs(dx);
    } else {
      primary = -dy;
      ortho = Math.abs(dx);
    }

    if (primary <= 6) continue;
    // Slight cone bias keeps grid movement predictable without refusing staggered Star-Map nodes.
    const score = primary + ortho * 2.35;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = cand.index;
    }
  }
  return bestIdx;
}

const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled]):not([type="hidden"])',
  'textarea:not([disabled])',
  'select:not([disabled])',
  '[role="button"]:not([disabled]):not([aria-disabled="true"])',
  '.daily-toggle-card',
  '[data-focusable]:not([disabled])',
].join(', ');

function isElementVisible(el: HTMLElement): boolean {
  if (el.closest('.ui-hidden')) return false;
  if ((el as HTMLButtonElement).disabled) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function readButtonPressed(gp: Gamepad, idx: number, threshold = 0.5): boolean {
  const btn = gp.buttons[idx];
  if (!btn) return false;
  return btn.pressed || btn.value >= threshold;
}

interface GamepadActuatorLike {
  playEffect?: (
    type: string,
    params: { startDelay: number; duration: number; weakMagnitude: number; strongMagnitude: number },
  ) => Promise<string>;
  pulse?: (value: number, duration: number) => Promise<boolean>;
}

export class GamepadManager {
  private readonly callbacks: GamepadCallbacks;
  private prevButtons = new Map<number, boolean>();
  private connected = false;
  private activeGamepadIndex: number | null = null;
  private detectedGlyph: GamepadGlyphStyle = 'xbox';
  private activeDevice: InputDeviceKind = 'kb';
  private focusedEl: HTMLElement | null = null;
  private lastScopeEl: HTMLElement | null = null;
  private navDirHeld: NavDirection | null = null;
  private navRepeatTimer = 0;
  private lastInput: InputState = { ...EMPTY_GAMEPAD_INPUT };
  private domCleanup: (() => void) | null = null;

  constructor(callbacks: GamepadCallbacks) {
    this.callbacks = callbacks;
    registerRumbleSink((pattern) => this.rumble(pattern));
    this.attachDomListeners();
  }

  destroy(): void {
    registerRumbleSink(null);
    this.clearFocusHighlight();
    this.domCleanup?.();
    this.domCleanup = null;
  }

  isConnected(): boolean {
    return this.connected;
  }

  getActiveDevice(): InputDeviceKind {
    return this.activeDevice;
  }

  getGlyphStyle(): GamepadGlyphStyle {
    const pref = accessibilityConfig.get().gamepadGlyph;
    return pref === 'auto' ? this.detectedGlyph : pref;
  }

  getCombatInput(): InputState {
    return { ...this.lastInput };
  }

  /** Triggers dual-rumble feedback on the active controller, respecting accessibility settings. */
  rumble(pattern: HapticPattern): void {
    const gp = this.findActiveGamepad();
    if (!gp) return;
    const params = computeRumbleParams(pattern, accessibilityConfig.get().gamepadRumble);
    if (!params) return;
    const ext = gp as Gamepad & {
      vibrationActuator?: GamepadActuatorLike;
      hapticActuators?: GamepadActuatorLike[];
    };
    try {
      if (ext.vibrationActuator?.playEffect) {
        void ext.vibrationActuator
          .playEffect('dual-rumble', {
            startDelay: 0,
            duration: params.duration,
            weakMagnitude: params.weakMagnitude,
            strongMagnitude: params.strongMagnitude,
          })
          .catch(() => undefined);
      } else if (ext.hapticActuators?.[0]?.pulse) {
        void ext.hapticActuators[0]
          .pulse(Math.max(params.weakMagnitude, params.strongMagnitude), params.duration)
          .catch(() => undefined);
      }
    } catch {
      /* unsupported motor */
    }
  }

  /**
   * Call once per animation frame from `main.ts`. Returns the combat `InputState` contributed
   * by the controller (empty when paused or inside menus, where spatial focus runs instead).
   */
  poll(dtSec: number): InputState {
    const gp = this.findActiveGamepad();
    if (!gp) {
      if (this.connected) {
        this.connected = false;
        this.activeGamepadIndex = null;
        this.prevButtons.clear();
      }
      this.lastInput = { ...EMPTY_GAMEPAD_INPUT };
      return this.lastInput;
    }

    this.connected = true;
    this.activeGamepadIndex = gp.index;
    const nextGlyph = detectGamepadGlyphStyle(gp.id);
    if (nextGlyph !== this.detectedGlyph) {
      this.detectedGlyph = nextGlyph;
      this.syncDocumentFlags();
    }

    const stick = applyRadialDeadzone(gp.axes[0] ?? 0, gp.axes[1] ?? 0);
    const cur = (idx: number, threshold = 0.5): boolean => readButtonPressed(gp, idx, threshold);
    const justPressed = (idx: number, threshold = 0.5): boolean => {
      const now = cur(idx, threshold);
      const prev = this.prevButtons.get(idx) === true;
      return now && !prev;
    };

    const anyActivity =
      stick.magnitude > 0 ||
      cur(BTN_A) ||
      cur(BTN_B) ||
      cur(BTN_X) ||
      cur(BTN_Y) ||
      cur(BTN_LB) ||
      cur(BTN_RB) ||
      cur(BTN_LT, TRIGGER_THRESHOLD) ||
      cur(BTN_RT, TRIGGER_THRESHOLD) ||
      cur(BTN_START) ||
      cur(BTN_DPAD_UP) ||
      cur(BTN_DPAD_DOWN) ||
      cur(BTN_DPAD_LEFT) ||
      cur(BTN_DPAD_RIGHT);

    if (anyActivity) {
      this.callbacks.onAudioUnlock?.();
      this.setActiveDevice('gamepad');
    }

    const inCombat = this.callbacks.isInLiveCombat();
    if (inCombat) {
      this.clearFocusHighlight();
      this.navDirHeld = null;
      this.lastInput = {
        left: stick.x < -STICK_DIGITAL_THRESHOLD,
        right: stick.x > STICK_DIGITAL_THRESHOLD,
        up: stick.y < -STICK_DIGITAL_THRESHOLD,
        down: stick.y > STICK_DIGITAL_THRESHOLD,
        moveX: stick.magnitude > 0 ? stick.x : undefined,
        moveY: stick.magnitude > 0 ? stick.y : undefined,
        sprint: stick.magnitude >= STICK_SPRINT_THRESHOLD,
        attack: cur(BTN_X),
        jump: cur(BTN_A),
        dash: cur(BTN_B),
      };

      if (justPressed(BTN_Y)) this.callbacks.onSkill(0);
      if (justPressed(BTN_LB)) this.callbacks.onSkill(1);
      if (justPressed(BTN_RB)) this.callbacks.onSkill(2);
      if (justPressed(BTN_LT, TRIGGER_THRESHOLD)) this.callbacks.onSkill(3);
      if (justPressed(BTN_RT, TRIGGER_THRESHOLD)) this.callbacks.onSkill(4);
      if (justPressed(BTN_DPAD_UP)) this.callbacks.onPotion('hp');
      if (justPressed(BTN_DPAD_DOWN)) this.callbacks.onPotion('mp');
      if (justPressed(BTN_DPAD_LEFT)) this.callbacks.onSwapWeapon?.();
      if (justPressed(BTN_DPAD_RIGHT)) this.callbacks.onNovaBomb?.();
      if (justPressed(BTN_START)) this.callbacks.onPause();
    } else {
      this.lastInput = { ...EMPTY_GAMEPAD_INPUT };
      this.updateMenuNavigation(dtSec, stick, cur, justPressed);
    }

    // Snapshot button states for next frame's edge detection.
    const tracked = [
      BTN_A,
      BTN_B,
      BTN_X,
      BTN_Y,
      BTN_LB,
      BTN_RB,
      BTN_LT,
      BTN_RT,
      BTN_START,
      BTN_DPAD_UP,
      BTN_DPAD_DOWN,
      BTN_DPAD_LEFT,
      BTN_DPAD_RIGHT,
    ];
    for (const idx of tracked) {
      const th = idx === BTN_LT || idx === BTN_RT ? TRIGGER_THRESHOLD : 0.5;
      this.prevButtons.set(idx, cur(idx, th));
    }

    return this.lastInput;
  }

  private findActiveGamepad(): Gamepad | null {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return null;
    let list: (Gamepad | null)[];
    try {
      list = Array.from(navigator.getGamepads() ?? []);
    } catch {
      return null;
    }
    if (this.activeGamepadIndex !== null) {
      const existing = list[this.activeGamepadIndex];
      if (existing && existing.connected) return existing;
    }
    const standard = list.find((g): g is Gamepad => Boolean(g && g.connected && g.mapping === 'standard'));
    if (standard) return standard;
    return list.find((g): g is Gamepad => Boolean(g && g.connected)) ?? null;
  }

  private updateMenuNavigation(
    dtSec: number,
    stick: { x: number; y: number; magnitude: number },
    cur: (idx: number, th?: number) => boolean,
    justPressed: (idx: number, th?: number) => boolean,
  ): void {
    const scope = this.resolveActiveMenuScope();
    if (!scope) return;

    if (this.activeDevice === 'gamepad') {
      if (scope !== this.lastScopeEl || !this.focusedEl || !scope.contains(this.focusedEl) || !isElementVisible(this.focusedEl)) {
        this.lastScopeEl = scope;
        this.focusDefaultInScope(scope);
      }
    }

    // Directional input (D-Pad OR Left Stick)
    let dir: NavDirection | null = null;
    if (cur(BTN_DPAD_UP) || stick.y < -0.55) dir = 'up';
    else if (cur(BTN_DPAD_DOWN) || stick.y > 0.55) dir = 'down';
    else if (cur(BTN_DPAD_LEFT) || stick.x < -0.55) dir = 'left';
    else if (cur(BTN_DPAD_RIGHT) || stick.x > 0.55) dir = 'right';

    if (dir) {
      if (dir !== this.navDirHeld) {
        this.navDirHeld = dir;
        this.navRepeatTimer = NAV_INITIAL_REPEAT_SEC;
        this.stepFocus(scope, dir);
      } else {
        this.navRepeatTimer -= Math.max(0, Math.min(0.1, dtSec));
        if (this.navRepeatTimer <= 0) {
          this.navRepeatTimer = NAV_REPEAT_SEC;
          this.stepFocus(scope, dir);
        }
      }
    } else {
      this.navDirHeld = null;
      this.navRepeatTimer = 0;
    }

    if (justPressed(BTN_A)) {
      if (!this.focusedEl || !scope.contains(this.focusedEl) || !isElementVisible(this.focusedEl)) {
        this.focusDefaultInScope(scope);
      }
      if (this.focusedEl && isElementVisible(this.focusedEl)) {
        this.focusedEl.click();
      }
      return;
    }

    if (justPressed(BTN_B)) {
      this.callbacks.onBack();
      return;
    }

    if (justPressed(BTN_START)) {
      this.callbacks.onPause();
      return;
    }

    // Y in Boon Draft triggers命运重骰 (reroll)
    if (justPressed(BTN_Y)) {
      const rerollBtn = scope.querySelector<HTMLButtonElement>('#boon-reroll-btn:not([disabled])');
      if (rerollBtn && isElementVisible(rerollBtn)) {
        rerollBtn.click();
        return;
      }
    }

    // LB / RB cycles Hub main tabs (or active tab strips inside current scope)
    if (justPressed(BTN_LB)) {
      this.cycleTabBar(scope, -1);
    } else if (justPressed(BTN_RB)) {
      this.cycleTabBar(scope, 1);
    }
  }

  private resolveActiveMenuScope(): HTMLElement | null {
    if (typeof document === 'undefined') return null;
    const root =
      this.callbacks.getUiRoot?.() ??
      document.querySelector<HTMLElement>('.stage-shell') ??
      document.body;
    if (!root) return null;
    const modals = Array.from(root.querySelectorAll<HTMLElement>('.modal-overlay')).filter(isElementVisible);
    if (modals.length > 0) return modals[modals.length - 1];
    return root.querySelector<HTMLElement>('#ui-layer') ?? root;
  }

  private listFocusables(scope: HTMLElement): HTMLElement[] {
    return Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isElementVisible);
  }

  private focusDefaultInScope(scope: HTMLElement): void {
    const candidates = this.listFocusables(scope);
    if (candidates.length === 0) {
      this.clearFocusHighlight();
      return;
    }
    const preferred =
      candidates.find((el) => el.hasAttribute('data-gp-default')) ??
      candidates.find((el) => el.classList.contains('primary')) ??
      candidates.find((el) => el.classList.contains('boon-card')) ??
      candidates.find((el) => el.hasAttribute('data-node-id')) ??
      candidates[0];
    this.applyFocus(preferred);
  }

  private stepFocus(scope: HTMLElement, dir: NavDirection): void {
    const candidates = this.listFocusables(scope);
    if (candidates.length === 0) return;

    if (!this.focusedEl || !scope.contains(this.focusedEl) || !isElementVisible(this.focusedEl)) {
      this.focusDefaultInScope(scope);
      return;
    }

    // Range sliders adjust directly on Left / Right
    if (
      this.focusedEl instanceof HTMLInputElement &&
      this.focusedEl.type === 'range' &&
      (dir === 'left' || dir === 'right')
    ) {
      const step = Number(this.focusedEl.step) || 5;
      const min = Number(this.focusedEl.min) || 0;
      const max = Number(this.focusedEl.max) || 100;
      const curVal = Number(this.focusedEl.value) || 0;
      const nextVal = Math.max(min, Math.min(max, curVal + (dir === 'right' ? step : -step)));
      if (nextVal !== curVal) {
        this.focusedEl.value = String(nextVal);
        this.focusedEl.dispatchEvent(new Event('input', { bubbles: true }));
        this.focusedEl.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return;
    }

    const originRect = this.focusedEl.getBoundingClientRect();
    const indexed: IndexedRect[] = [];
    for (let i = 0; i < candidates.length; i += 1) {
      if (candidates[i] === this.focusedEl) continue;
      indexed.push({ index: i, rect: candidates[i].getBoundingClientRect() });
    }

    const picked = pickSpatialNeighbor(originRect, indexed, dir);
    if (picked >= 0 && candidates[picked]) {
      this.applyFocus(candidates[picked]);
      return;
    }

    // Graceful linear wraparound when reaching the edge of a row/list.
    const curIdx = candidates.indexOf(this.focusedEl);
    if (curIdx >= 0 && candidates.length > 1) {
      const delta = dir === 'right' || dir === 'down' ? 1 : -1;
      const nextIdx = (curIdx + delta + candidates.length) % candidates.length;
      this.applyFocus(candidates[nextIdx]);
    }
  }

  private cycleTabBar(scope: HTMLElement, delta: -1 | 1): void {
    const barSelectors = [
      { bar: '.settings-tabs', tab: '.settings-tab-btn:not([disabled])' },
      { bar: '.store-tabs', tab: '.store-tab-btn:not([disabled])' },
      { bar: '.codex-tabs', tab: '.codex-tab-btn:not([disabled])' },
      { bar: '.hub-subnav', tab: '.hub-subtab-btn:not([disabled])' },
      { bar: '.hub-nav', tab: '.hub-tab-btn:not([disabled])' },
    ];
    for (const pair of barSelectors) {
      const bars = Array.from(scope.querySelectorAll<HTMLElement>(pair.bar));
      const bar = bars.find(isElementVisible);
      if (!bar) continue;
      const tabs = Array.from(bar.querySelectorAll<HTMLButtonElement>(pair.tab)).filter(isElementVisible);
      if (tabs.length < 2) continue;
      const activeIdx = Math.max(
        0,
        tabs.findIndex(
          (tab) => tab.classList.contains('active') || tab.getAttribute('aria-selected') === 'true',
        ),
      );
      const next = tabs[(activeIdx + delta + tabs.length) % tabs.length];
      if (next) {
        next.click();
        this.lastScopeEl = null;
      }
      return;
    }
  }

  private applyFocus(el: HTMLElement): void {
    if (this.focusedEl && this.focusedEl !== el) {
      this.focusedEl.classList.remove('gp-focus');
    }
    this.focusedEl = el;
    el.classList.add('gp-focus');
    try {
      el.focus({ preventScroll: false });
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } catch {
      /* ignore focus failures in detached DOM */
    }
  }

  private clearFocusHighlight(): void {
    if (this.focusedEl) {
      this.focusedEl.classList.remove('gp-focus');
      this.focusedEl = null;
    }
    this.lastScopeEl = null;
  }

  private setActiveDevice(next: InputDeviceKind): void {
    if (this.activeDevice === next) return;
    this.activeDevice = next;
    if (next !== 'gamepad') this.clearFocusHighlight();
    this.syncDocumentFlags();
    this.callbacks.onDeviceChange?.(next, this.getGlyphStyle());
  }

  public syncDocumentFlags(): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.dataset.inputDevice = this.activeDevice;
    root.dataset.gamepadGlyph = this.getGlyphStyle();
  }

  private attachDomListeners(): void {
    if (typeof window === 'undefined') return;
    const onKey = (): void => this.setActiveDevice('kb');
    const onPointer = (e: PointerEvent): void => {
      if (e.pointerType === 'touch') this.setActiveDevice('touch');
      else this.setActiveDevice('kb');
    };
    const onConnected = (e: GamepadEvent): void => {
      this.connected = true;
      this.activeGamepadIndex = e.gamepad.index;
      this.detectedGlyph = detectGamepadGlyphStyle(e.gamepad.id);
      this.setActiveDevice('gamepad');
    };
    const onDisconnected = (e: GamepadEvent): void => {
      if (this.activeGamepadIndex === e.gamepad.index) {
        this.activeGamepadIndex = null;
        this.connected = false;
        this.prevButtons.clear();
        this.setActiveDevice('kb');
      }
    };
    window.addEventListener('keydown', onKey, { passive: true });
    window.addEventListener('pointerdown', onPointer, { passive: true });
    window.addEventListener('gamepadconnected', onConnected);
    window.addEventListener('gamepaddisconnected', onDisconnected);
    this.syncDocumentFlags();
    this.domCleanup = () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('gamepadconnected', onConnected);
      window.removeEventListener('gamepaddisconnected', onDisconnected);
    };
  }
}
