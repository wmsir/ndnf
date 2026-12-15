/**
 * Keyboard bindings the player can change in Settings.
 *
 * Each action keeps up to MAX_KEYS_PER_ACTION key codes (KeyboardEvent.code, so bindings
 * follow the physical key and work the same on any keyboard layout). Escape always pauses /
 * goes back and F11 / Alt+Enter always toggle fullscreen, so those can't be bound.
 */

export type BindAction =
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'attack'
  | 'jump'
  | 'dash'
  | 'skill1'
  | 'skill2'
  | 'skill3'
  | 'skill4'
  | 'skill5'
  | 'potionHp'
  | 'potionMp'
  | 'pause';

export type KeyBindings = Record<BindAction, string[]>;

export const MAX_KEYS_PER_ACTION = 3;

export const BIND_ACTIONS: ReadonlyArray<{ id: BindAction; label: string }> = [
  { id: 'left', label: '向左' },
  { id: 'right', label: '向右' },
  { id: 'up', label: '向上（纵深）' },
  { id: 'down', label: '向下（纵深）' },
  { id: 'attack', label: '普攻' },
  { id: 'jump', label: '跳跃' },
  { id: 'dash', label: '闪避' },
  { id: 'skill1', label: '技能 1' },
  { id: 'skill2', label: '技能 2' },
  { id: 'skill3', label: '技能 3' },
  { id: 'skill4', label: '技能 4' },
  { id: 'skill5', label: '觉醒奥义' },
  { id: 'potionHp', label: '生命药水' },
  { id: 'potionMp', label: '魔力药水' },
  { id: 'pause', label: '暂停' },
];

const ACTION_IDS = BIND_ACTIONS.map((a) => a.id);

/** Keys that keep a fixed job and can't be bound to an action. */
export const RESERVED_CODES: ReadonlySet<string> = new Set([
  'Escape',
  'F11',
  'Tab',
  'MetaLeft',
  'MetaRight',
  'ContextMenu',
]);

export function createDefaultBindings(): KeyBindings {
  return {
    left: ['ArrowLeft', 'KeyA'],
    right: ['ArrowRight', 'KeyD'],
    up: ['ArrowUp', 'KeyW'],
    down: ['ArrowDown', 'KeyS'],
    attack: ['KeyJ', 'KeyZ'],
    jump: ['KeyK', 'KeyX'],
    dash: ['ShiftLeft', 'KeyL', 'KeyC'],
    skill1: ['Digit1'],
    skill2: ['Digit2'],
    skill3: ['Digit3'],
    skill4: ['Digit4'],
    skill5: ['Digit5', 'Space'],
    potionHp: ['KeyQ'],
    potionMp: ['KeyE'],
    pause: ['KeyP'],
  };
}

function isBindableCode(code: unknown): code is string {
  return typeof code === 'string' && /^[A-Za-z0-9]{2,24}$/.test(code) && !RESERVED_CODES.has(code);
}

/**
 * Cleans bindings read from a save: unknown actions dropped, invalid or reserved codes
 * removed, a code used twice kept only on the first action, and any action left with no key
 * falls back to its defaults that are still free.
 */
export function normalizeBindings(raw: unknown): KeyBindings {
  const defaults = createDefaultBindings();
  if (!raw || typeof raw !== 'object') return defaults;
  const src = raw as Partial<Record<string, unknown>>;
  const out = {} as KeyBindings;
  const used = new Set<string>();
  for (const id of ACTION_IDS) {
    const list = Array.isArray(src[id]) ? (src[id] as unknown[]) : null;
    const codes: string[] = [];
    if (list) {
      for (const c of list) {
        if (!isBindableCode(c) || used.has(c) || codes.length >= MAX_KEYS_PER_ACTION) continue;
        codes.push(c);
        used.add(c);
      }
    }
    out[id] = codes;
  }
  for (const id of ACTION_IDS) {
    if (out[id].length > 0) continue;
    for (const c of defaults[id]) {
      if (!used.has(c)) {
        out[id].push(c);
        used.add(c);
      }
    }
  }
  return out;
}

/** Which action a key belongs to, or null. */
export function actionForCode(b: KeyBindings, code: string): BindAction | null {
  for (const id of ACTION_IDS) {
    if (b[id].includes(code)) return id;
  }
  return null;
}

export type RebindResult =
  | { ok: true; bindings: KeyBindings; movedFrom: BindAction | null }
  | { ok: false; reason: string };

/**
 * Puts `code` in `slot` of `action` (slot === length appends). If another action used the
 * key, the two swap: that action gets the key this slot had (or simply loses the key when
 * this was a new slot, as long as it keeps at least one).
 */
export function rebindKey(b: KeyBindings, action: BindAction, slot: number, code: string): RebindResult {
  if (!isBindableCode(code)) return { ok: false, reason: '这个键有固定用途，不能绑定' };
  const next: KeyBindings = Object.fromEntries(ACTION_IDS.map((id) => [id, [...b[id]]])) as KeyBindings;
  const list = next[action];
  const s = Math.max(0, Math.min(slot, list.length));
  if (s >= MAX_KEYS_PER_ACTION) return { ok: false, reason: `每个动作最多 ${MAX_KEYS_PER_ACTION} 个键` };
  if (list[s] === code) return { ok: true, bindings: next, movedFrom: null };
  const old = s < list.length ? list[s] : null;
  const owner = actionForCode(next, code);
  if (owner === action) {
    // Same action, other slot: swap the two slots.
    if (!old) return { ok: true, bindings: next, movedFrom: null };
    list[list.indexOf(code)] = old;
    list[s] = code;
    return { ok: true, bindings: next, movedFrom: null };
  }
  if (owner) {
    const other = next[owner];
    const i = other.indexOf(code);
    if (old) other[i] = old;
    else if (other.length > 1) other.splice(i, 1);
    else return { ok: false, reason: `「${actionLabel(owner)}」只有这一个键，先给它换个键` };
  }
  if (s < list.length) list[s] = code;
  else list.push(code);
  return { ok: true, bindings: next, movedFrom: owner };
}

/** Removes one key from an action; an action keeps at least one key. */
export function unbindKey(b: KeyBindings, action: BindAction, slot: number): RebindResult {
  if (b[action].length <= 1) return { ok: false, reason: '每个动作至少保留一个键' };
  const next: KeyBindings = Object.fromEntries(ACTION_IDS.map((id) => [id, [...b[id]]])) as KeyBindings;
  next[action].splice(slot, 1);
  return { ok: true, bindings: next, movedFrom: null };
}

export function actionLabel(id: BindAction): string {
  return BIND_ACTIONS.find((a) => a.id === id)?.label ?? id;
}

const NAMED: Record<string, string> = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Space: '空格',
  ShiftLeft: '左Shift',
  ShiftRight: '右Shift',
  ControlLeft: '左Ctrl',
  ControlRight: '右Ctrl',
  AltLeft: '左Alt',
  AltRight: '右Alt',
  Enter: '回车',
  NumpadEnter: '小键盘回车',
  Backspace: '退格',
  CapsLock: 'CapsLock',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
};

/** Short display name of a key code: KeyA → A, Digit1 → 1, Numpad4 → 小键盘4. */
export function keyLabel(code: string): string {
  if (NAMED[code]) return NAMED[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad/.test(code)) return `小键盘${code.slice(6)}`;
  if (/^F[0-9]{1,2}$/.test(code)) return code;
  return code;
}

/** Keys of one action joined with "/", e.g. "J/Z". */
export function bindingLabel(b: KeyBindings, action: BindAction, max = 2): string {
  const keys = b[action].slice(0, max).map(keyLabel);
  return keys.length ? keys.join('/') : '未设置';
}

/** One-line control hint for the title screen and the combat HUD. */
export function keyboardHint(b: KeyBindings): string {
  const move = ['up', 'left', 'down', 'right'] as const;
  const moveKeys = move.map((a) => b[a].find((c) => /^Key[A-Z]$/.test(c)) ?? b[a][0]);
  const moveLabel = moveKeys.every(Boolean) ? moveKeys.map((c) => keyLabel(c)).join('') : '方向键';
  const skills = (['skill1', 'skill2', 'skill3', 'skill4', 'skill5'] as const).map((a) => keyLabel(b[a][0] ?? '')).join('');
  return `${moveLabel} 移动 · ${bindingLabel(b, 'attack', 1)}/左键 普攻 · ${bindingLabel(b, 'jump', 1)} 跳 · ${bindingLabel(b, 'dash', 1)}/右键 闪避 · ${skills} 技能`;
}
