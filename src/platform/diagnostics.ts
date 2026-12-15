/**
 * Error log for support. Uncaught errors (and errors caught by the game loop's guard) are
 * kept on the device, newest first, so a player can copy them from Settings and send them
 * to support. Nothing is uploaded: an online build can forward entries through
 * services.diagnostics.
 */
import { GAME_VERSION, SAVE_STORAGE_KEY } from '../data/constants.ts';
import type { StorageLike } from '../systems/meta-save.ts';

export const ERROR_LOG_KEY = `${SAVE_STORAGE_KEY}:errors`;
export const ERROR_LOG_LIMIT = 20;
const MAX_STACK = 1200;
const MAX_MESSAGE = 300;

export interface ErrorEntry {
  /** Last time it happened, ISO 8601 */
  at: string;
  message: string;
  stack?: string;
  /** Where it happened: game-loop, window, promise, … */
  source: string;
  /** Scene at the time (title, hub, combat, …) */
  scene?: string;
  version: string;
  /** Same error seen again right after: counted instead of logged twice */
  count: number;
}

/** Errors that are browser noise rather than game bugs. */
const IGNORED = [/ResizeObserver loop/i, /^Script error\.?$/i];

export function describeError(err: unknown): { message: string; stack?: string } {
  if (err instanceof Error) {
    return {
      message: `${err.name}: ${err.message}`.slice(0, MAX_MESSAGE),
      stack: err.stack ? err.stack.slice(0, MAX_STACK) : undefined,
    };
  }
  if (typeof err === 'string') return { message: err.slice(0, MAX_MESSAGE) };
  try {
    return { message: JSON.stringify(err).slice(0, MAX_MESSAGE) };
  } catch {
    return { message: String(err).slice(0, MAX_MESSAGE) };
  }
}

export function isIgnorableError(message: string): boolean {
  return IGNORED.some((re) => re.test(message));
}

export function loadErrors(storage: StorageLike | null): ErrorEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(ERROR_LOG_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((e): e is ErrorEntry => Boolean(e) && typeof e === 'object' && typeof (e as ErrorEntry).message === 'string')
      .slice(0, ERROR_LOG_LIMIT);
  } catch {
    return [];
  }
}

/** Adds an entry (or bumps the count of the identical newest one). Returns the stored entry. */
export function recordError(
  storage: StorageLike | null,
  err: unknown,
  ctx: { source: string; scene?: string; now?: Date },
): ErrorEntry | null {
  const { message, stack } = describeError(err);
  if (isIgnorableError(message)) return null;
  const at = (ctx.now ?? new Date()).toISOString();
  const list = loadErrors(storage);
  const top = list[0];
  let entry: ErrorEntry;
  if (top && top.message === message && top.source === ctx.source) {
    entry = { ...top, at, count: (top.count || 1) + 1, scene: ctx.scene ?? top.scene };
    list[0] = entry;
  } else {
    entry = { at, message, stack, source: ctx.source, scene: ctx.scene, version: GAME_VERSION, count: 1 };
    list.unshift(entry);
  }
  if (storage) {
    try {
      storage.setItem(ERROR_LOG_KEY, JSON.stringify(list.slice(0, ERROR_LOG_LIMIT)));
    } catch {
      // storage full: the in-memory entry is still shown
    }
  }
  return entry;
}

export function clearErrors(storage: StorageLike | null): void {
  try {
    storage?.removeItem?.(ERROR_LOG_KEY);
  } catch {
    // ignore
  }
}

/** Plain-text report a player can paste to support. Holds no save data or personal info. */
export function formatErrorReport(
  entries: readonly ErrorEntry[],
  info: { platform: string; userAgent?: string; now?: Date },
): string {
  const lines = [
    `深渊契约 问题报告`,
    `版本 ${GAME_VERSION} · 平台 ${info.platform} · 生成于 ${(info.now ?? new Date()).toISOString()}`,
  ];
  if (info.userAgent) lines.push(`浏览器 ${info.userAgent.slice(0, 200)}`);
  if (entries.length === 0) {
    lines.push('', '没有记录到错误。');
    return lines.join('\n');
  }
  entries.forEach((e, i) => {
    lines.push(
      '',
      `#${i + 1} ${e.at} · ${e.source}${e.scene ? ` · 场景 ${e.scene}` : ''} · v${e.version}${e.count > 1 ? ` · ${e.count} 次` : ''}`,
      e.message,
    );
    if (e.stack) lines.push(e.stack.split('\n').slice(0, 8).join('\n'));
  });
  return lines.join('\n');
}
