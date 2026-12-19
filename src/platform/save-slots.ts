/**
 * Commercial 3-slot save profile manager with integrity checksums and zero-migration legacy safety.
 *
 * Slot 1 maps directly to the existing single-slot storage keys (`abyss_covenant_v1`, `:backup`,
 * `:run`), so existing players and tests upgrade seamlessly without moving a single byte.
 * Slots 2 & 3 live under `abyss_covenant_v1:slot2` / `:slot3` and are mirrored to native disk
 * & Steam Auto-Cloud alongside Slot 1.
 */
import type { ClassId, SaveData } from '../types.ts';
import { SAVE_STORAGE_KEY } from '../data/constants.ts';
import {
  PROFILE_STORAGE_KEY,
  RUN_STORAGE_KEY,
  SAVE_BACKUP_KEY,
  type StorageLike,
} from '../systems/meta-save.ts';
import { INPUT_BINDINGS_STORAGE_KEY } from './input-bindings.ts';
import { ACCESSIBILITY_STORAGE_KEY } from './accessibility.ts';
import { LOCALE_STORAGE_KEY } from './i18n.ts';
import { TELEMETRY_STORAGE_KEY } from './telemetry.ts';
import { ENGAGEMENT_STORAGE_KEY } from '../systems/engagement.ts';

export type SaveSlotId = 1 | 2 | 3;

export const SAVE_SLOTS: readonly SaveSlotId[] = [1, 2, 3];
export const ACTIVE_SLOT_KEY = `${SAVE_STORAGE_KEY}:active_slot`;
/** Matches `BATTLEPASS_STORAGE_KEY` in `src/systems/battlepass.ts` without introducing a circular import. */
export const BATTLEPASS_SLOT_BASE_KEY = `${SAVE_STORAGE_KEY}:battlepass`;

export function slotStorageKey(slot: SaveSlotId): string {
  return slot === 1 ? SAVE_STORAGE_KEY : `${SAVE_STORAGE_KEY}:slot${slot}`;
}

export function slotBackupKey(slot: SaveSlotId): string {
  return slot === 1 ? SAVE_BACKUP_KEY : `${SAVE_STORAGE_KEY}:slot${slot}:backup`;
}

export function slotRunKey(slot: SaveSlotId): string {
  return slot === 1 ? RUN_STORAGE_KEY : `${SAVE_STORAGE_KEY}:slot${slot}:run`;
}

export function slotEngagementKey(slot: SaveSlotId): string {
  return slot === 1 ? ENGAGEMENT_STORAGE_KEY : `${SAVE_STORAGE_KEY}:slot${slot}:engagement`;
}

export function slotBattlePassKey(slot: SaveSlotId): string {
  return slot === 1 ? BATTLEPASS_SLOT_BASE_KEY : `${SAVE_STORAGE_KEY}:slot${slot}:battlepass`;
}

/**
 * Every key that should be hydrated & mirrored to native desktop / mobile / Steam Auto-Cloud storage.
 */
export function getAllCommercialPersistentKeys(): string[] {
  const keys: string[] = [
    ACTIVE_SLOT_KEY,
    PROFILE_STORAGE_KEY,
    INPUT_BINDINGS_STORAGE_KEY,
    ACCESSIBILITY_STORAGE_KEY,
    LOCALE_STORAGE_KEY,
    TELEMETRY_STORAGE_KEY,
  ];
  for (const slot of SAVE_SLOTS) {
    keys.push(
      slotStorageKey(slot),
      slotBackupKey(slot),
      slotRunKey(slot),
      slotEngagementKey(slot),
      slotBattlePassKey(slot),
    );
  }
  return keys;
}

/** Deterministic FNV-1a 32-bit checksum (base36) for save integrity checks & cloud conflict envelopes. */
export function computeSaveChecksum(payload: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < payload.length; i += 1) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).padStart(7, '0');
}

export function isValidSlotId(v: unknown): v is SaveSlotId {
  return v === 1 || v === 2 || v === 3;
}

export function getActiveSlot(storage: StorageLike | null): SaveSlotId {
  try {
    const raw = storage?.getItem(ACTIVE_SLOT_KEY);
    const n = Number(raw);
    return isValidSlotId(n) ? n : 1;
  } catch {
    return 1;
  }
}

export function setActiveSlot(storage: StorageLike | null, slot: SaveSlotId): void {
  if (!storage || !isValidSlotId(slot)) return;
  try {
    storage.setItem(ACTIVE_SLOT_KEY, String(slot));
  } catch {
    /* ignore */
  }
}

export interface SaveSlotSummary {
  slot: SaveSlotId;
  isActive: boolean;
  empty: boolean;
  corrupted: boolean;
  selectedClass: ClassId | null;
  gold: number;
  abyssCrystals: number;
  runsStarted: number;
  runsCleared: number;
  endlessBestDepth: number;
  achievementsUnlocked: number;
  hasActiveRun: boolean;
  checksum: string | null;
}

export function readSaveSlotSummary(
  storage: StorageLike | null,
  slot: SaveSlotId,
  activeSlot: SaveSlotId = getActiveSlot(storage),
): SaveSlotSummary {
  const emptySummary: SaveSlotSummary = {
    slot,
    isActive: slot === activeSlot,
    empty: true,
    corrupted: false,
    selectedClass: null,
    gold: 0,
    abyssCrystals: 0,
    runsStarted: 0,
    runsCleared: 0,
    endlessBestDepth: 0,
    achievementsUnlocked: 0,
    hasActiveRun: false,
    checksum: null,
  };
  if (!storage) return emptySummary;

  const primaryRaw = storage.getItem(slotStorageKey(slot));
  const backupRaw = storage.getItem(slotBackupKey(slot));
  const raw = primaryRaw ?? backupRaw;
  if (!raw) return emptySummary;

  let parsed: Partial<SaveData> | null = null;
  try {
    const obj = JSON.parse(raw) as unknown;
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      parsed = obj as Partial<SaveData>;
    }
  } catch {
    parsed = null;
  }

  if (!parsed && primaryRaw && backupRaw) {
    try {
      const obj = JSON.parse(backupRaw) as unknown;
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        parsed = obj as Partial<SaveData>;
      }
    } catch {
      parsed = null;
    }
  }

  if (!parsed) {
    return { ...emptySummary, empty: false, corrupted: true };
  }

  const runRaw = storage.getItem(slotRunKey(slot));
  return {
    slot,
    isActive: slot === activeSlot,
    empty: false,
    corrupted: false,
    selectedClass: (parsed.selectedClass as ClassId | undefined) ?? 'berserker',
    gold: typeof parsed.gold === 'number' ? parsed.gold : 0,
    abyssCrystals: typeof parsed.abyssCrystals === 'number' ? parsed.abyssCrystals : 0,
    runsStarted: typeof parsed.stats?.runsStarted === 'number' ? parsed.stats.runsStarted : 0,
    runsCleared: typeof parsed.stats?.runsCleared === 'number' ? parsed.stats.runsCleared : 0,
    endlessBestDepth: typeof parsed.stats?.endlessBestDepth === 'number' ? parsed.stats.endlessBestDepth : 0,
    achievementsUnlocked: Array.isArray(parsed.unlockedAchievements) ? parsed.unlockedAchievements.length : 0,
    hasActiveRun: Boolean(runRaw && runRaw.trim().length > 2),
    checksum: computeSaveChecksum(raw),
  };
}

export function listSaveSlots(storage: StorageLike | null): SaveSlotSummary[] {
  const active = getActiveSlot(storage);
  return SAVE_SLOTS.map((slot) => readSaveSlotSummary(storage, slot, active));
}

export function deleteSaveSlot(storage: StorageLike | null, slot: SaveSlotId): void {
  if (!storage || !isValidSlotId(slot)) return;
  const keys = [
    slotStorageKey(slot),
    slotBackupKey(slot),
    slotRunKey(slot),
    slotEngagementKey(slot),
    slotBattlePassKey(slot),
  ];
  for (const k of keys) {
    if (storage.removeItem) storage.removeItem(k);
    else storage.setItem(k, '');
  }
}

export function copySaveSlot(storage: StorageLike | null, from: SaveSlotId, to: SaveSlotId): boolean {
  if (!storage || !isValidSlotId(from) || !isValidSlotId(to) || from === to) return false;
  const primary = storage.getItem(slotStorageKey(from)) ?? storage.getItem(slotBackupKey(from));
  if (!primary) return false;
  storage.setItem(slotBackupKey(to), primary);
  storage.setItem(slotStorageKey(to), primary);
  const run = storage.getItem(slotRunKey(from));
  if (run) storage.setItem(slotRunKey(to), run);
  else if (storage.removeItem) storage.removeItem(slotRunKey(to));
  const eng = storage.getItem(slotEngagementKey(from));
  if (eng) storage.setItem(slotEngagementKey(to), eng);
  else if (storage.removeItem) storage.removeItem(slotEngagementKey(to));
  const bp = storage.getItem(slotBattlePassKey(from));
  if (bp) storage.setItem(slotBattlePassKey(to), bp);
  else if (storage.removeItem) storage.removeItem(slotBattlePassKey(to));
  return true;
}

/**
 * Storage proxy that transparently routes `SAVE_STORAGE_KEY`, `SAVE_BACKUP_KEY` and
 * `RUN_STORAGE_KEY` to the currently active save slot, letting `systems/meta-save.ts`
 * support 3 commercial save slots without any edits.
 */
export class SlotAwareStorage implements StorageLike {
  private readonly inner: StorageLike;
  private activeSlot: SaveSlotId;

  constructor(inner: StorageLike, initialSlot?: SaveSlotId) {
    this.inner = inner;
    this.activeSlot = initialSlot && isValidSlotId(initialSlot) ? initialSlot : getActiveSlot(inner);
  }

  getSlot(): SaveSlotId {
    return this.activeSlot;
  }

  switchSlot(slot: SaveSlotId): SaveSlotId {
    if (!isValidSlotId(slot)) return this.activeSlot;
    this.activeSlot = slot;
    setActiveSlot(this.inner, slot);
    return this.activeSlot;
  }

  getUnderlyingStorage(): StorageLike {
    return this.inner;
  }

  private mapKey(key: string): string {
    if (this.activeSlot === 1) return key;
    if (key === SAVE_STORAGE_KEY) return slotStorageKey(this.activeSlot);
    if (key === SAVE_BACKUP_KEY) return slotBackupKey(this.activeSlot);
    if (key === RUN_STORAGE_KEY) return slotRunKey(this.activeSlot);
    if (key === ENGAGEMENT_STORAGE_KEY) return slotEngagementKey(this.activeSlot);
    if (key === BATTLEPASS_SLOT_BASE_KEY) return slotBattlePassKey(this.activeSlot);
    return key;
  }

  getItem(key: string): string | null {
    return this.inner.getItem(this.mapKey(key));
  }

  setItem(key: string, value: string): void {
    this.inner.setItem(this.mapKey(key), value);
  }

  removeItem(key: string): void {
    const mapped = this.mapKey(key);
    if (this.inner.removeItem) this.inner.removeItem(mapped);
    else this.inner.setItem(mapped, '');
  }
}
