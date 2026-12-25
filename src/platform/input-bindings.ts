/**
 * Rebindable keyboard + gamepad action mapping for commercial Steam & desktop play.
 *
 * Defaults:
 * - Move: WASD + Arrow keys
 * - Attack: J / Z (plus Mouse Left in combat)
 * - Jump: Space / K / X  (no awakening conflict on Space!)
 * - Dodge / Dash: Shift / L / C (plus Mouse Right in combat)
 * - Skills 1-4: Digit1 - Digit4  |  Awakening (Skill 5): Digit5  (no fake A/S/D/F/G hints)
 * - Potions: Q (HP) / E (MP)     |  Pause: Escape / P
 */
import type { StorageLike } from '../systems/meta-save.ts';
import { t, type Locale } from './i18n.ts';

export type ActionId =
  | 'moveLeft'
  | 'moveRight'
  | 'moveUp'
  | 'moveDown'
  | 'attack'
  | 'jump'
  | 'dash'
  | 'skill1'
  | 'skill2'
  | 'skill3'
  | 'skill4'
  | 'awakening'
  | 'potionHp'
  | 'potionMp'
  | 'pause';

export type BindableAction = ActionId;

export type ActionGroup = 'move' | 'combat' | 'skill' | 'system';
export type GamepadGlyphStyle = 'xbox' | 'playstation' | 'steamdeck';
export type InputDeviceKind = 'kb' | 'gamepad' | 'touch';

export const INPUT_BINDINGS_STORAGE_KEY = 'abyss_covenant_v1:bindings';

export const ACTION_IDS: readonly ActionId[] = [
  'moveUp',
  'moveDown',
  'moveLeft',
  'moveRight',
  'attack',
  'jump',
  'dash',
  'skill1',
  'skill2',
  'skill3',
  'skill4',
  'awakening',
  'potionHp',
  'potionMp',
  'pause',
];

export function getActionLabel(action: ActionId, locale?: Locale): string {
  return t(`input.action.${action}`, undefined, locale);
}

function makeActionMeta(
  action: ActionId,
  group: ActionGroup,
  rebindable: boolean,
): { readonly label: string; group: ActionGroup; rebindable: boolean } {
  return {
    get label(): string {
      return getActionLabel(action);
    },
    group,
    rebindable,
  };
}

export const ACTION_META: Record<ActionId, { readonly label: string; group: ActionGroup; rebindable: boolean }> = {
  moveUp: makeActionMeta('moveUp', 'move', true),
  moveDown: makeActionMeta('moveDown', 'move', true),
  moveLeft: makeActionMeta('moveLeft', 'move', true),
  moveRight: makeActionMeta('moveRight', 'move', true),
  attack: makeActionMeta('attack', 'combat', true),
  jump: makeActionMeta('jump', 'combat', true),
  dash: makeActionMeta('dash', 'combat', true),
  skill1: makeActionMeta('skill1', 'skill', true),
  skill2: makeActionMeta('skill2', 'skill', true),
  skill3: makeActionMeta('skill3', 'skill', true),
  skill4: makeActionMeta('skill4', 'skill', true),
  awakening: makeActionMeta('awakening', 'skill', true),
  potionHp: makeActionMeta('potionHp', 'skill', true),
  potionMp: makeActionMeta('potionMp', 'skill', true),
  pause: makeActionMeta('pause', 'system', false),
};

export const DEFAULT_KEY_BINDINGS: Record<ActionId, readonly string[]> = {
  moveLeft: ['KeyA', 'ArrowLeft'],
  moveRight: ['KeyD', 'ArrowRight'],
  moveUp: ['KeyW', 'ArrowUp'],
  moveDown: ['KeyS', 'ArrowDown'],
  attack: ['KeyJ', 'KeyZ'],
  jump: ['Space', 'KeyK', 'KeyX'],
  dash: ['ShiftLeft', 'ShiftRight', 'KeyL'],
  skill1: ['Digit1'],
  skill2: ['Digit2'],
  skill3: ['Digit3'],
  skill4: ['Digit4'],
  awakening: ['Digit5'],
  potionHp: ['KeyQ'],
  potionMp: ['KeyE'],
  pause: ['Escape', 'KeyP'],
};

const RESERVED_KEYS = new Set([
  'Escape',
  'F11',
  'F12',
  'MetaLeft',
  'MetaRight',
  'Tab',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'PrintScreen',
  'ContextMenu',
]);

function makeGamepadLabelMap(
  base: Omit<Record<ActionId, string>, 'potionHp' | 'potionMp'>,
): Record<ActionId, string> {
  return {
    ...base,
    get potionHp(): string {
      return t('input.dpad.up');
    },
    get potionMp(): string {
      return t('input.dpad.down');
    },
  };
}

export const GAMEPAD_ACTION_LABELS: Record<GamepadGlyphStyle, Record<ActionId, string>> = {
  xbox: makeGamepadLabelMap({
    moveUp: 'LS ↑',
    moveDown: 'LS ↓',
    moveLeft: 'LS ←',
    moveRight: 'LS →',
    attack: 'X',
    jump: 'A',
    dash: 'B',
    skill1: 'Y',
    skill2: 'LB',
    skill3: 'RB',
    skill4: 'LT',
    awakening: 'RT',
    pause: 'Menu',
  }),
  playstation: makeGamepadLabelMap({
    moveUp: 'L ↑',
    moveDown: 'L ↓',
    moveLeft: 'L ←',
    moveRight: 'L →',
    attack: '□',
    jump: '✕',
    dash: '○',
    skill1: '△',
    skill2: 'L1',
    skill3: 'R1',
    skill4: 'L2',
    awakening: 'R2',
    pause: 'Options',
  }),
  steamdeck: makeGamepadLabelMap({
    moveUp: 'L ↑',
    moveDown: 'L ↓',
    moveLeft: 'L ←',
    moveRight: 'L →',
    attack: 'X',
    jump: 'A',
    dash: 'B',
    skill1: 'Y',
    skill2: 'L1',
    skill3: 'R1',
    skill4: 'L2',
    awakening: 'R2',
    pause: '☰',
  }),
};

const KEY_CODE_LABEL: Record<string, string> = {
  Space: 'Space',
  Escape: 'Esc',
  ShiftLeft: 'Shift',
  ShiftRight: 'R-Shift',
  ControlLeft: 'Ctrl',
  ControlRight: 'R-Ctrl',
  AltLeft: 'Alt',
  AltRight: 'R-Alt',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Enter: 'Enter',
  Backspace: 'Bksp',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
};

/** Converts a KeyboardEvent.code (`KeyJ`, `Digit1`, `Space`) into a compact player-facing badge. */
export function formatKeyCode(code: string): string {
  if (KEY_CODE_LABEL[code]) return KEY_CODE_LABEL[code];
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num${code.slice(6)}`;
  return code;
}

export interface RebindResult {
  ok: boolean;
  reason?: 'not_rebindable' | 'reserved' | 'invalid';
  swappedWith?: ActionId;
}

function cloneDefaults(): Record<ActionId, string[]> {
  const out = {} as Record<ActionId, string[]>;
  for (const id of ACTION_IDS) {
    out[id] = [...DEFAULT_KEY_BINDINGS[id]];
  }
  return out;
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

export class InputBindingsManager {
  private bindings: Record<ActionId, string[]> = cloneDefaults();
  private storage: StorageLike | null = null;
  private listeners = new Set<() => void>();

  load(storage?: StorageLike | null): Record<ActionId, string[]> {
    this.storage = storage === undefined ? resolveDefaultStorage() : storage;
    this.bindings = cloneDefaults();
    try {
      const raw = this.storage?.getItem(INPUT_BINDINGS_STORAGE_KEY);
      if (!raw) return this.getAllBindings();
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== 'object') return this.getAllBindings();
      for (const id of ACTION_IDS) {
        if (!ACTION_META[id].rebindable) continue;
        const val = (parsed as Record<string, unknown>)[id];
        if (Array.isArray(val)) {
          const valid = val.filter(
            (c): c is string => typeof c === 'string' && c.length > 0 && c.length <= 24 && !RESERVED_KEYS.has(c),
          );
          if (valid.length > 0) this.bindings[id] = Array.from(new Set(valid));
        }
      }
    } catch {
      this.bindings = cloneDefaults();
    }
    return this.getAllBindings();
  }

  save(storage?: StorageLike | null): void {
    const store = storage === undefined ? (this.storage ?? resolveDefaultStorage()) : storage;
    if (!store) return;
    try {
      store.setItem(INPUT_BINDINGS_STORAGE_KEY, JSON.stringify(this.bindings));
    } catch {
      /* ignore quota errors */
    }
  }

  reset(): Record<ActionId, string[]> {
    this.bindings = cloneDefaults();
    this.save();
    this.emit();
    return this.getAllBindings();
  }

  getAllBindings(): Record<ActionId, string[]> {
    const out = {} as Record<ActionId, string[]>;
    for (const id of ACTION_IDS) out[id] = [...this.bindings[id]];
    return out;
  }

  getCodes(action: ActionId): readonly string[] {
    return this.bindings[action];
  }

  getPrimaryCode(action: ActionId): string {
    return this.bindings[action][0] ?? DEFAULT_KEY_BINDINGS[action][0];
  }

  matches(action: ActionId, code: string): boolean {
    return this.bindings[action].includes(code);
  }

  findActionForCode(code: string): ActionId | null {
    for (const id of ACTION_IDS) {
      if (this.bindings[id].includes(code)) return id;
    }
    return null;
  }

  /** True when `code` is currently assigned as the primary binding of any action. */
  hasPrimaryBinding(code: string): boolean {
    for (const id of ACTION_IDS) {
      if (this.getPrimaryCode(id) === code) return true;
    }
    return false;
  }

  /**
   * Sets the primary key for `action`, automatically swapping or deduplicating any conflict
   * so no two rebindable actions ever collide on the same key.
   */
  rebind(action: ActionId, code: string): RebindResult {
    if (!ACTION_META[action]?.rebindable) return { ok: false, reason: 'not_rebindable' };
    if (typeof code !== 'string' || !code.trim() || code.length > 24) {
      return { ok: false, reason: 'invalid' };
    }
    if (RESERVED_KEYS.has(code)) return { ok: false, reason: 'reserved' };

    const prevPrimary = this.bindings[action][0];
    let swappedWith: ActionId | undefined;

    for (const other of ACTION_IDS) {
      if (other === action || !ACTION_META[other].rebindable) continue;
      const idx = this.bindings[other].indexOf(code);
      if (idx === -1) continue;
      swappedWith = other;
      if (idx === 0 && prevPrimary) {
        // Swap primaries cleanly so the displaced action never ends up unbound.
        const rest = this.bindings[other].slice(1).filter((c) => c !== prevPrimary);
        this.bindings[other] = [prevPrimary, ...rest];
      } else {
        this.bindings[other] = this.bindings[other].filter((c) => c !== code);
        if (this.bindings[other].length === 0 && prevPrimary) {
          this.bindings[other] = [prevPrimary];
        }
      }
    }

    const tail = this.bindings[action].slice(1).filter((c) => c !== code);
    this.bindings[action] = [code, ...tail];
    this.save();
    this.emit();
    return { ok: true, swappedWith };
  }

  /** Returns a concise key/button glyph for HUD badges or settings rows. */
  formatActionHint(
    action: ActionId,
    device: InputDeviceKind = 'kb',
    glyph: GamepadGlyphStyle = 'xbox',
    locale?: Locale,
  ): string {
    if (device === 'gamepad') {
      if (action === 'potionHp') return t('input.dpad.up', undefined, locale);
      if (action === 'potionMp') return t('input.dpad.down', undefined, locale);
      return GAMEPAD_ACTION_LABELS[glyph][action];
    }
    return formatKeyCode(this.getPrimaryCode(action));
  }

  /** Formats the active 4-way movement keys cleanly (`WASD`, `IJKL`, or `↑/←/↓/→`). */
  formatMoveKeysHint(): string {
    const keys = [
      this.formatActionHint('moveUp'),
      this.formatActionHint('moveLeft'),
      this.formatActionHint('moveDown'),
      this.formatActionHint('moveRight'),
    ];
    return keys.every((k) => k.length === 1) ? keys.join('') : keys.join('/');
  }

  /** Formats skill 1..4 + awakening keys (`1~5` when contiguous default, else `U/2/3/4/5`). */
  formatSkillKeysHint(
    device: InputDeviceKind = 'kb',
    glyph: GamepadGlyphStyle = 'xbox',
    locale?: Locale,
  ): string {
    const keys = (['skill1', 'skill2', 'skill3', 'skill4', 'awakening'] as const).map((a) =>
      this.formatActionHint(a, device, glyph, locale),
    );
    if (device === 'kb' && keys.join(',') === '1,2,3,4,5') {
      return '1~5';
    }
    return keys.join('/');
  }

  /** Builds an accurate bottom HUD / title control-hint bar reflecting real bindings, locale & gamepad glyphs. */
  buildCombatHintLine(
    deviceOrLocale: InputDeviceKind | Locale = 'kb',
    glyph: GamepadGlyphStyle = 'xbox',
    locale?: Locale,
  ): string {
    const isLocaleArg = deviceOrLocale === 'zh-CN' || deviceOrLocale === 'en-US';
    const device: InputDeviceKind = isLocaleArg ? 'kb' : deviceOrLocale;
    const resolvedLocale: Locale | undefined = isLocaleArg ? deviceOrLocale : locale;
    const atk = this.formatActionHint('attack', device, glyph, resolvedLocale);
    const jmp = this.formatActionHint('jump', device, glyph, resolvedLocale);
    const dsh = this.formatActionHint('dash', device, glyph, resolvedLocale);
    const skills = this.formatSkillKeysHint(device, glyph, resolvedLocale);
    const hp = this.formatActionHint('potionHp', device, glyph, resolvedLocale);
    const mp = this.formatActionHint('potionMp', device, glyph, resolvedLocale);
    const potions = `${hp}/${mp}`;

    if (device === 'gamepad') {
      return t(
        'input.hint.gamepad',
        { attack: atk, jump: jmp, dash: dsh, skills, potions },
        resolvedLocale,
      );
    }
    return t(
      'input.hint.combat',
      {
        move: this.formatMoveKeysHint(),
        attack: atk,
        jump: jmp,
        dash: dsh,
        skills,
        potions,
      },
      resolvedLocale,
    );
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private emit(): void {
    for (const cb of this.listeners) {
      try {
        cb();
      } catch {
        /* ignore listener errors */
      }
    }
  }
}

export const inputBindings = new InputBindingsManager();

/** True when `code` is currently bound as the primary key of any action on `inputBindings`. */
export function hasPrimaryBinding(code: string): boolean {
  return inputBindings.hasPrimaryBinding(code);
}
