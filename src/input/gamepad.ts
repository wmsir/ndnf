/**
 * Game controller support through the browser Gamepad API (works in the web build, the
 * Electron desktop app and Android/iOS WebViews with a Bluetooth controller).
 *
 * Uses the "standard" mapping (Xbox layout names; on PlayStation A=✕, B=○, X=□, Y=△).
 * The tracker turns raw pad state into held buttons, just-pressed buttons, a combat
 * InputState and a menu direction with key-repeat, so main.ts never touches raw indices.
 */
import type { InputState } from '../types.ts';

export type PadButton =
  | 'a'
  | 'b'
  | 'x'
  | 'y'
  | 'lb'
  | 'rb'
  | 'lt'
  | 'rt'
  | 'select'
  | 'start'
  | 'l3'
  | 'r3'
  | 'up'
  | 'down'
  | 'left'
  | 'right';

export type NavDir = 'up' | 'down' | 'left' | 'right';

/** Standard-mapping button index → name. */
const STANDARD_ORDER: PadButton[] = [
  'a',
  'b',
  'x',
  'y',
  'lb',
  'rb',
  'lt',
  'rt',
  'select',
  'start',
  'l3',
  'r3',
  'up',
  'down',
  'left',
  'right',
];

export const PAD_BUTTONS: readonly PadButton[] = STANDARD_ORDER;

/** Minimal shape of a Gamepad we read (keeps the logic testable without a browser). */
export interface RawPad {
  id: string;
  connected?: boolean;
  mapping?: string;
  buttons: ReadonlyArray<{ pressed: boolean; value?: number }>;
  axes: ReadonlyArray<number>;
}

export interface PadState {
  held: Record<PadButton, boolean>;
  stickX: number;
  stickY: number;
}

export const DEFAULT_DEADZONE = 0.3;
const TRIGGER_THRESHOLD = 0.4;

function emptyHeld(): Record<PadButton, boolean> {
  return Object.fromEntries(STANDARD_ORDER.map((b) => [b, false])) as Record<PadButton, boolean>;
}

/** Applies a radial deadzone and rescales so movement starts smoothly at the edge. */
export function applyDeadzone(x: number, y: number, dz: number): [number, number] {
  const fx = Number.isFinite(x) ? x : 0;
  const fy = Number.isFinite(y) ? y : 0;
  const mag = Math.hypot(fx, fy);
  if (mag <= dz) return [0, 0];
  const scaled = Math.min(1, (mag - dz) / (1 - dz));
  return [(fx / mag) * scaled, (fy / mag) * scaled];
}

/** Reads one pad into named buttons and a deadzoned left stick. */
export function readPad(pad: RawPad, deadzone = DEFAULT_DEADZONE): PadState {
  const held = emptyHeld();
  STANDARD_ORDER.forEach((name, i) => {
    const b = pad.buttons[i];
    if (!b) return;
    const isTrigger = name === 'lt' || name === 'rt';
    held[name] = isTrigger ? b.pressed || (b.value ?? 0) >= TRIGGER_THRESHOLD : b.pressed;
  });
  const [stickX, stickY] = applyDeadzone(pad.axes[0] ?? 0, pad.axes[1] ?? 0, deadzone);
  return { held, stickX, stickY };
}

/** Combat movement + action buttons from a pad. Face buttons: A jump, X attack, B dodge. */
export function padCombatInput(s: PadState, suppressed: ReadonlySet<PadButton> = new Set()): InputState {
  const on = (b: PadButton) => s.held[b] && !suppressed.has(b);
  return {
    left: on('left') || s.stickX < -0.35,
    right: on('right') || s.stickX > 0.35,
    up: on('up') || s.stickY < -0.35,
    down: on('down') || s.stickY > 0.35,
    jump: on('a'),
    attack: on('x'),
    dash: on('b'),
  };
}

/** Combat button → one-shot action. Skills: Y, LB, RB, LT, RT (awakening). */
export type PadCombatAction =
  | { kind: 'skill'; index: number }
  | { kind: 'potion'; which: 'hp' | 'mp' }
  | { kind: 'pause' };

export function padCombatAction(button: PadButton): PadCombatAction | null {
  switch (button) {
    case 'y':
      return { kind: 'skill', index: 0 };
    case 'lb':
      return { kind: 'skill', index: 1 };
    case 'rb':
      return { kind: 'skill', index: 2 };
    case 'lt':
      return { kind: 'skill', index: 3 };
    case 'rt':
      return { kind: 'skill', index: 4 };
    case 'select':
    case 'l3':
      return { kind: 'potion', which: 'hp' };
    case 'r3':
      return { kind: 'potion', which: 'mp' };
    case 'start':
      return { kind: 'pause' };
    default:
      return null;
  }
}

/** Short layout text shown in settings and the combat HUD while a pad is in use. */
export const PAD_HINT = '左摇杆/十字键 移动 · X 普攻 · A 跳 · B 闪避 · Y/LB/RB/LT 技能 · RT 觉醒 · Start 暂停';

export const PAD_LAYOUT: ReadonlyArray<[string, string]> = [
  ['左摇杆 / 十字键', '移动（菜单里切换选项）'],
  ['X（□）', '普攻'],
  ['A（✕）', '跳跃（菜单里确认）'],
  ['B（○）', '闪避（菜单里返回）'],
  ['Y（△）/ LB / RB / LT', '技能 1~4'],
  ['RT', '觉醒奥义'],
  ['Back / L3', '生命药水'],
  ['R3', '魔力药水'],
  ['Start', '暂停 / 继续'],
];

export interface PadFrame {
  /** A pad is connected and has been used */
  active: boolean;
  id: string;
  state: PadState;
  justPressed: PadButton[];
  /** Menu direction this frame (first press, then repeats while held) */
  nav: NavDir | null;
}

const REPEAT_DELAY = 0.38;
const REPEAT_RATE = 0.11;

/**
 * Polls the first usable pad each frame. `suppress` marks buttons a menu consumed so the
 * same press doesn't also jump or attack once combat resumes; they unlock on release.
 */
export class GamepadTracker {
  private prev = emptyHeld();
  private navHeld: NavDir | null = null;
  private navTimer = 0;
  private suppressed = new Set<PadButton>();
  private used = false;
  deadzone = DEFAULT_DEADZONE;
  enabled = true;

  poll(pads: ReadonlyArray<RawPad | null | undefined>, dt: number): PadFrame {
    const pad = this.enabled ? pads.find((p): p is RawPad => Boolean(p && p.connected !== false && p.buttons?.length)) : undefined;
    if (!pad) {
      this.prev = emptyHeld();
      this.navHeld = null;
      this.suppressed.clear();
      return { active: false, id: '', state: { held: emptyHeld(), stickX: 0, stickY: 0 }, justPressed: [], nav: null };
    }
    const state = readPad(pad, this.deadzone);
    const justPressed: PadButton[] = [];
    for (const b of STANDARD_ORDER) {
      if (state.held[b] && !this.prev[b]) justPressed.push(b);
      if (!state.held[b]) this.suppressed.delete(b);
    }
    this.prev = state.held;
    if (justPressed.length || Math.abs(state.stickX) > 0.5 || Math.abs(state.stickY) > 0.5) this.used = true;

    const dir = this.dirOf(state);
    let nav: NavDir | null = null;
    if (dir !== this.navHeld) {
      this.navHeld = dir;
      this.navTimer = REPEAT_DELAY;
      nav = dir;
    } else if (dir) {
      this.navTimer -= Math.max(0, dt);
      if (this.navTimer <= 0) {
        this.navTimer = REPEAT_RATE;
        nav = dir;
      }
    }
    return { active: this.used, id: pad.id, state, justPressed, nav };
  }

  suppress(b: PadButton): void {
    if (this.prev[b]) this.suppressed.add(b);
  }

  /** Suppress everything currently held (e.g. when combat resumes from a menu). */
  suppressHeld(): void {
    for (const b of STANDARD_ORDER) if (this.prev[b]) this.suppressed.add(b);
  }

  get suppressedButtons(): ReadonlySet<PadButton> {
    return this.suppressed;
  }

  private dirOf(s: PadState): NavDir | null {
    if (s.held.up || s.stickY < -0.55) return 'up';
    if (s.held.down || s.stickY > 0.55) return 'down';
    if (s.held.left || s.stickX < -0.55) return 'left';
    if (s.held.right || s.stickX > 0.55) return 'right';
    return null;
  }
}
