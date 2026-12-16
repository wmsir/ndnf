/**
 * Save persistence for the packaged apps.
 *
 * The game's save code (systems/meta-save.ts) is synchronous and talks to a `StorageLike`.
 * In a browser that is `localStorage`. Inside an app WebView `localStorage` usually survives,
 * but the OS may clear web data (low storage on iOS, "clear cache" cleaners on Android), and
 * that would wipe a player's progress. So in the apps every write also goes to a native store
 * that the OS treats as app data:
 *
 * - Android / iOS: Capacitor Preferences (SharedPreferences / UserDefaults)
 * - Desktop / Steam: JSON files in userData/saves, written atomically with `.bak` rollback
 *
 * Reads stay synchronous (from the local copy). At start-up `hydrate()` reconciles the two: each
 * key carries a revision number, and the copy with the higher revision wins.
 */
import type { StorageLike } from '../systems/meta-save.ts';

export interface DurableStore {
  readonly label: string;
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

interface Envelope {
  r: number;
  v: string;
}

export const REV_PREFIX = '__rev__:';

export class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

export function encodeEnvelope(rev: number, value: string): string {
  return JSON.stringify({ r: rev, v: value } satisfies Envelope);
}

/** Accepts an envelope, or a bare value written by an older build (revision 0). */
export function decodeEnvelope(raw: string | null): Envelope | null {
  if (raw === null || raw === undefined) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof (parsed as Envelope).v === 'string' &&
      typeof (parsed as Envelope).r === 'number' &&
      Number.isFinite((parsed as Envelope).r)
    ) {
      return parsed as Envelope;
    }
  } catch {
    /* bare value */
  }
  return { r: 0, v: raw };
}

export interface HydrateReport {
  /** Keys copied from the native store into the local copy (local was missing or older) */
  restored: string[];
  /** Keys copied from the local copy into the native store */
  pushed: string[];
  /** Keys the native store could not be read for */
  failed: string[];
}

export class MirroredStorage implements StorageLike {
  private chain: Promise<void> = Promise.resolve();
  private pendingWrites = 0;
  private lastError: unknown = null;

  private readonly local: StorageLike;
  private readonly durable: DurableStore;

  constructor(local: StorageLike, durable: DurableStore) {
    this.local = local;
    this.durable = durable;
  }

  getItem(key: string): string | null {
    return this.local.getItem(key);
  }

  setItem(key: string, value: string): void {
    // Local write first and synchronously: if it throws (quota), the caller sees the failure
    // exactly as it would with plain localStorage.
    this.local.setItem(key, value);
    const rev = this.bumpRev(key);
    this.enqueue(() => this.durable.set(key, encodeEnvelope(rev, value)));
  }

  removeItem(key: string): void {
    this.local.removeItem?.(key);
    this.local.removeItem?.(REV_PREFIX + key);
    this.enqueue(() => this.durable.remove(key));
  }

  /** Number of native disk/preference writes currently queued or in flight. */
  getPendingCount(): number {
    return this.pendingWrites;
  }

  /** Resolves once every queued native write has finished. */
  flush(): Promise<void> {
    return this.chain;
  }

  /** The last native write error, if any (writes keep going after a failure). */
  getLastError(): unknown {
    return this.lastError;
  }

  async hydrate(keys: readonly string[]): Promise<HydrateReport> {
    const report: HydrateReport = { restored: [], pushed: [], failed: [] };
    for (const key of keys) {
      let durable: Envelope | null;
      try {
        durable = decodeEnvelope(await this.durable.get(key));
      } catch (err) {
        this.lastError = err;
        report.failed.push(key);
        continue;
      }
      const localValue = this.local.getItem(key);
      const localRev = this.readRev(key);
      if (durable && (localValue === null || durable.r > localRev)) {
        try {
          this.local.setItem(key, durable.v);
          this.local.setItem(REV_PREFIX + key, String(durable.r));
          report.restored.push(key);
        } catch (err) {
          this.lastError = err;
          report.failed.push(key);
        }
        continue;
      }
      if (localValue !== null && (!durable || durable.v !== localValue || durable.r !== localRev)) {
        // Saves written before the app had a native mirror have no revision yet.
        const rev = localRev > 0 ? localRev : 1;
        if (localRev <= 0) {
          try {
            this.local.setItem(REV_PREFIX + key, String(rev));
          } catch {
            /* the native copy still gets it */
          }
        }
        this.enqueue(() => this.durable.set(key, encodeEnvelope(rev, localValue)));
        report.pushed.push(key);
      }
    }
    await this.flush();
    return report;
  }

  private readRev(key: string): number {
    const n = Number(this.local.getItem(REV_PREFIX + key));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  private bumpRev(key: string): number {
    const rev = this.readRev(key) + 1;
    try {
      this.local.setItem(REV_PREFIX + key, String(rev));
    } catch {
      /* revision is best-effort; the value itself was written */
    }
    return rev;
  }

  private enqueue(task: () => Promise<void>): void {
    this.pendingWrites += 1;
    this.chain = this.chain
      .then(task)
      .catch((err: unknown) => {
        this.lastError = err;
      })
      .finally(() => {
        this.pendingWrites = Math.max(0, this.pendingWrites - 1);
      });
  }
}

let activeMirroredStorage: MirroredStorage | null = null;

/** Registers the live MirroredStorage so exit / before-close hooks can flush pending disk writes. */
export function setActiveMirroredStorage(storage: MirroredStorage | null): void {
  activeMirroredStorage = storage;
}

/** Waits for any queued native writes to hit disk (no-op on web). */
export async function flushActiveMirroredStorage(): Promise<void> {
  if (activeMirroredStorage) {
    await activeMirroredStorage.flush();
  }
}

/** Returns `localStorage` when the WebView allows it, otherwise an in-memory stand-in. */
export function getLocalStorageOrMemory(): StorageLike {
  try {
    const ls = globalThis.localStorage;
    if (ls) {
      const probe = '__abyss_probe__';
      ls.setItem(probe, '1');
      ls.removeItem(probe);
      return ls;
    }
  } catch {
    /* blocked */
  }
  return new MemoryStorage();
}
