import type {
  ActiveRunState,
  ChallengeRecords,
  ClassId,
  CoopModeConfig,
  CosmeticLoadout,
  EquipSlot,
  EquipmentItem,
  SaveData,
  SaveSettings,
  SaveStats,
} from '../types.ts';
import { createDefaultCamp, createDefaultCodex, createDefaultWeekly, normalizeProgression } from './progression.ts';
import {
  CONTRA_STAGE_COUNT,
  HERO_TRIAL_FLOORS,
  MAX_INVENTORY_SIZE,
  RARITY_META,
  SAVE_STORAGE_KEY,
  SAVE_VERSION,
} from '../data/constants.ts';
import { CLASSES } from '../data/classes.ts';
import {
  createEquipmentFromTemplate,
  createStarterEquipment,
} from '../data/equipment.ts';
import { canUpgradeTalent } from '../data/talents.ts';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

let storageBackend: StorageLike | null = null;

/**
 * Replaces the default `localStorage` backend. The packaged apps install a storage that also
 * mirrors every write to native app storage (see platform/durable-storage.ts).
 */
export function setStorageBackend(storage: StorageLike | null): void {
  storageBackend = storage;
}

/** Storage keys that hold player progress; the apps mirror these to native storage. */
export function getPersistentKeys(): string[] {
  return [SAVE_STORAGE_KEY, SAVE_BACKUP_KEY, RUN_STORAGE_KEY, PROFILE_STORAGE_KEY];
}

export function getBrowserStorage(): StorageLike | null {
  if (storageBackend) return storageBackend;
  try {
    if (
      typeof globalThis !== 'undefined' &&
      'localStorage' in globalThis &&
      globalThis.localStorage
    ) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function createDefaultStats(): SaveStats {
  return {
    runsStarted: 0,
    runsCleared: 0,
    endlessBestDepth: 0,
    totalKills: 0,
    elitesKilled: 0,
    bossesKilled: 0,
    pillarsCleared: 0,
    treasureGoblinsKilled: 0,
    maxEnhanceReached: 0,
    boonsCollectedTotal: 0,
    duosTriggeredTotal: 0,
    highestCombo: 0,
    dailyClearsTotal: 0,
    bossRushClears: 0,
    trialClears: 0,
    bestLoginStreak: 0,
    bestCovenantHeat: 0,
    eventsResolved: 0,
    weeklyClears: 0,
    affixElitesKilled: 0,
  };
}

export function createDefaultRecords(): ChallengeRecords {
  return {
    bossRushBest: {},
    trialBest: {},
    medals: [],
    contraUnlockedStage: 1,
    contraBestScores: {},
    contraHardcoreClears: [],
    contraArcadeBestStage: 0,
    heroTrialMaxFloor: {},
    bossRushMasterBest: {},
    timeTrialMasterBest: {},
    endlessBestMutatorDepth: 0,
  };
}

export function createDefaultCoopConfig(): CoopModeConfig {
  return {
    enabled: false,
    partnerClassId: 'gunner',
    controlMode: 'ai_buddy',
    roomCode: null,
  };
}

function normalizeBestTimes(v: unknown): Partial<Record<ClassId, number>> {
  const out: Partial<Record<ClassId, number>> = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, t] of Object.entries(v as Record<string, unknown>)) {
    if (k in CLASSES && typeof t === 'number' && Number.isFinite(t) && t > 0) {
      out[k as ClassId] = t;
    }
  }
  return out;
}

function normalizeContraBestScores(v: unknown): Record<number, number> {
  const out: Record<number, number> = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, s] of Object.entries(v as Record<string, unknown>)) {
    const stageIdx = Number(k);
    if (
      Number.isInteger(stageIdx) &&
      stageIdx >= 1 &&
      stageIdx <= CONTRA_STAGE_COUNT &&
      typeof s === 'number' &&
      Number.isFinite(s) &&
      s > 0
    ) {
      out[stageIdx] = Math.floor(s);
    }
  }
  return out;
}

function normalizeStageNumberArray(v: unknown): number[] {
  if (!Array.isArray(v)) return [];
  const unique = new Set<number>();
  for (const item of v) {
    if (typeof item === 'number' && Number.isInteger(item) && item >= 1 && item <= CONTRA_STAGE_COUNT) {
      unique.add(item);
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

function normalizeHeroTrialFloors(v: unknown): Partial<Record<ClassId, number>> {
  const out: Partial<Record<ClassId, number>> = {};
  if (!v || typeof v !== 'object') return out;
  for (const [k, f] of Object.entries(v as Record<string, unknown>)) {
    if (k in CLASSES && typeof f === 'number' && Number.isFinite(f) && f >= 0) {
      out[k as ClassId] = Math.max(0, Math.min(HERO_TRIAL_FLOORS, Math.floor(f)));
    }
  }
  return out;
}

function normalizeCoopConfig(v: unknown): CoopModeConfig {
  const base = createDefaultCoopConfig();
  if (!v || typeof v !== 'object') return base;
  const raw = v as Partial<CoopModeConfig>;
  const partnerClassId: ClassId =
    raw.partnerClassId && raw.partnerClassId in CLASSES ? raw.partnerClassId : base.partnerClassId;
  const controlMode: CoopModeConfig['controlMode'] =
    raw.controlMode === 'local_2p' ? 'local_2p' : 'ai_buddy';
  const roomCode =
    typeof raw.roomCode === 'string' && raw.roomCode.trim().length > 0
      ? raw.roomCode.trim().slice(0, 12).toUpperCase()
      : null;
  return {
    enabled: Boolean(raw.enabled),
    partnerClassId,
    controlMode,
    roomCode,
  };
}

export const SAVE_BACKUP_KEY = `${SAVE_STORAGE_KEY}:backup`;
export const SAVE_CORRUPT_KEY = `${SAVE_STORAGE_KEY}:corrupt`;
export const RUN_STORAGE_KEY = `${SAVE_STORAGE_KEY}:run`;
/** Local player profile (guest id), see services/local-services.ts */
export const PROFILE_STORAGE_KEY = `${SAVE_STORAGE_KEY}:profile`;

export function createDefaultSettings(): SaveSettings {
  return { quality: 'auto', haptics: true };
}

export function createDefaultCosmetics(): CosmeticLoadout {
  return { skins: {}, aura: 'default', title: null, trail: 'default' };
}

function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

function asFiniteNumber(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function createDefaultSave(): SaveData {
  const starterKit = createStarterEquipment('berserker');
  const starterKatana = createEquipmentFromTemplate('wpn_storm_katana', {
    uid: 'starter_katana',
  });
  const starterStaff = createEquipmentFromTemplate('wpn_arcane_scepter', {
    uid: 'starter_scepter',
  });

  return {
    version: SAVE_VERSION,
    gold: 400,
    abyssCrystals: 20,
    abyssSouls: 8,
    forgePity: 0,
    selectedClass: 'berserker',
    selectedDifficulty: 'normal',
    equipped: {
      weapon: starterKit[0].uid,
      armor: starterKit[1].uid,
      accessory: starterKit[2].uid,
    },
    inventory: [...starterKit, starterKatana, starterStaff],
    talents: {},
    unlockedAchievements: [],
    claimedAchievements: [],
    dailyClearedDate: null,
    audioMode: 'flow',
    bgmVolume: 0.55,
    sfxVolume: 0.75,
    stats: createDefaultStats(),
    settings: createDefaultSettings(),
    entitlements: [],
    redeemedCodeIds: [],
    cosmetics: createDefaultCosmetics(),
    perks: { dailySupplyDate: null, loginStreak: 0 },
    records: createDefaultRecords(),
    tutorial: { combatDone: false },
    abyssShards: 0,
    covenant: { selected: [], bestHeatCleared: 0 },
    camp: createDefaultCamp(),
    codex: createDefaultCodex(),
    weekly: createDefaultWeekly(),
    reforgeCores: 0,
    coopConfig: createDefaultCoopConfig(),
    onlineProfileName: '破晓旅人',
  };
}

/**
 * Normalises any parsed save object (older versions, partially written or hand-edited data)
 * into a complete, type-safe SaveData. Unknown or broken fields fall back to defaults.
 */
export function normalizeSave(parsed: Partial<SaveData>): SaveData {
  const base = createDefaultSave();
  const inventory = Array.isArray(parsed.inventory)
    ? parsed.inventory.filter(
        (it): it is EquipmentItem =>
          Boolean(it) && typeof it === 'object' && typeof (it as EquipmentItem).uid === 'string',
      )
    : base.inventory;
  const selectedClass: ClassId =
    parsed.selectedClass && parsed.selectedClass in CLASSES ? parsed.selectedClass : base.selectedClass;
  const settings: SaveSettings = {
    ...createDefaultSettings(),
    ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}),
  };
  if (!['auto', 'high', 'low'].includes(settings.quality)) settings.quality = 'auto';
  settings.haptics = settings.haptics !== false;
  const stats: SaveStats = { ...base.stats };
  if (parsed.stats && typeof parsed.stats === 'object') {
    for (const key of Object.keys(stats) as (keyof SaveStats)[]) {
      stats[key] = Math.max(0, asFiniteNumber((parsed.stats as Partial<SaveStats>)[key], 0));
    }
  }
  const rawRecords = (parsed.records && typeof parsed.records === 'object'
    ? parsed.records
    : {}) as Partial<ChallengeRecords>;
  const records: ChallengeRecords = {
    bossRushBest: normalizeBestTimes(rawRecords.bossRushBest),
    trialBest: normalizeBestTimes(rawRecords.trialBest),
    medals: asStringArray(rawRecords.medals),
    contraUnlockedStage: Math.max(
      1,
      Math.min(CONTRA_STAGE_COUNT, Math.floor(asFiniteNumber(rawRecords.contraUnlockedStage, 1))),
    ),
    contraBestScores: normalizeContraBestScores(rawRecords.contraBestScores),
    contraHardcoreClears: normalizeStageNumberArray(rawRecords.contraHardcoreClears),
    contraArcadeBestStage: Math.max(
      0,
      Math.min(CONTRA_STAGE_COUNT, Math.floor(asFiniteNumber(rawRecords.contraArcadeBestStage, 0))),
    ),
    heroTrialMaxFloor: normalizeHeroTrialFloors(rawRecords.heroTrialMaxFloor),
    bossRushMasterBest: normalizeBestTimes(rawRecords.bossRushMasterBest),
    timeTrialMasterBest: normalizeBestTimes(rawRecords.timeTrialMasterBest),
    endlessBestMutatorDepth: Math.max(
      0,
      Math.floor(asFiniteNumber(rawRecords.endlessBestMutatorDepth, 0)),
    ),
  };
  const onlineProfileName =
    typeof parsed.onlineProfileName === 'string' && parsed.onlineProfileName.trim().length > 0
      ? parsed.onlineProfileName.trim().slice(0, 20)
      : '破晓旅人';
  // Players from before the tutorial existed already know the controls.
  const tutorialDone =
    parsed.tutorial && typeof parsed.tutorial === 'object'
      ? Boolean(parsed.tutorial.combatDone)
      : stats.runsStarted > 0;
  const rawCos = (parsed.cosmetics && typeof parsed.cosmetics === 'object'
    ? parsed.cosmetics
    : {}) as Partial<CosmeticLoadout>;
  const cosmetics: CosmeticLoadout = {
    skins: rawCos.skins && typeof rawCos.skins === 'object' ? { ...rawCos.skins } : {},
    aura: typeof rawCos.aura === 'string' ? rawCos.aura : 'default',
    title: typeof rawCos.title === 'string' ? rawCos.title : null,
    trail: typeof rawCos.trail === 'string' ? rawCos.trail : 'default',
  };

  return {
    ...base,
    ...parsed,
    version: SAVE_VERSION,
    gold: Math.max(0, asFiniteNumber(parsed.gold, base.gold)),
    abyssCrystals: Math.max(0, asFiniteNumber(parsed.abyssCrystals, base.abyssCrystals)),
    abyssSouls: Math.max(0, asFiniteNumber(parsed.abyssSouls, base.abyssSouls)),
    forgePity: Math.max(0, asFiniteNumber(parsed.forgePity, 0)),
    selectedClass,
    equipped: {
      ...base.equipped,
      ...(parsed.equipped ?? {}),
    },
    inventory,
    talents:
      parsed.talents && typeof parsed.talents === 'object'
        ? parsed.talents
        : {},
    unlockedAchievements: asStringArray(parsed.unlockedAchievements),
    claimedAchievements: asStringArray(parsed.claimedAchievements),
    stats,
    settings,
    entitlements: asStringArray(parsed.entitlements),
    redeemedCodeIds: asStringArray(parsed.redeemedCodeIds),
    cosmetics,
    perks: {
      dailySupplyDate:
        parsed.perks && typeof parsed.perks.dailySupplyDate === 'string'
          ? parsed.perks.dailySupplyDate
          : null,
      loginStreak: Math.max(
        0,
        Math.floor(asFiniteNumber(parsed.perks?.loginStreak, 0)),
      ),
    },
    records,
    tutorial: { combatDone: tutorialDone },
    ...normalizeProgression(parsed),
    reforgeCores: Math.max(0, Math.floor(asFiniteNumber(parsed.reforgeCores, 0))),
    coopConfig: normalizeCoopConfig(parsed.coopConfig),
    onlineProfileName,
  };
}

function tryParse(raw: string | null): Partial<SaveData> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Partial<SaveData>;
  } catch {
    return null;
  }
}

export function loadSave(storage?: StorageLike | null): SaveData {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return createDefaultSave();

  let primaryRaw: string | null = null;
  try {
    primaryRaw = store.getItem(SAVE_STORAGE_KEY);
  } catch {
    return createDefaultSave();
  }
  const primary = tryParse(primaryRaw);
  if (primary) return normalizeSave(primary);

  // Primary missing or unreadable: fall back to the mirrored backup copy
  let backupRaw: string | null = null;
  try {
    backupRaw = store.getItem(SAVE_BACKUP_KEY);
  } catch {
    backupRaw = null;
  }
  const backup = tryParse(backupRaw);

  if (primaryRaw) {
    // Keep the unreadable data aside instead of silently overwriting it
    try {
      store.setItem(SAVE_CORRUPT_KEY, primaryRaw);
    } catch {
      // ignore quota errors
    }
  }

  if (backup) {
    const restored = normalizeSave(backup);
    saveGame(restored, store);
    return restored;
  }

  const fresh = createDefaultSave();
  saveGame(fresh, store);
  return fresh;
}

/**
 * Persists the save. The same payload is written to a backup key first and then to the
 * primary key, so an interrupted write (tab killed, low storage) always leaves one
 * readable copy. Returns false when storage is unavailable or full.
 */
export function saveGame(data: SaveData, storage?: StorageLike | null): boolean {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return false;
  try {
    const payload = JSON.stringify(data);
    store.setItem(SAVE_BACKUP_KEY, payload);
    store.setItem(SAVE_STORAGE_KEY, payload);
    return true;
  } catch {
    return false;
  }
}

// ----------------------------------------------------------------------------
// Save transfer code (export on one device, import on another)
// ----------------------------------------------------------------------------

const TRANSFER_PREFIX = 'ABYSS2';

function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToUtf8(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/**
 * Builds a copy-paste code of the progress. Purchases are intentionally NOT included:
 * they are restored by re-entering the original redemption code on the new device.
 */
export function exportSaveCode(save: SaveData): string {
  const { entitlements: _e, redeemedCodeIds: _r, ...progress } = save;
  const json = JSON.stringify(progress);
  return `${TRANSFER_PREFIX}.${fnv1a(json)}.${utf8ToBase64(json)}`;
}

export function importSaveCode(
  code: string,
  current: SaveData,
): { ok: true; save: SaveData } | { ok: false; error: string } {
  const trimmed = code.replace(/\s+/g, '');
  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts[0] !== TRANSFER_PREFIX) {
    return { ok: false, error: '存档码格式不正确' };
  }
  let json = '';
  try {
    json = base64ToUtf8(parts[2]);
  } catch {
    return { ok: false, error: '存档码内容损坏' };
  }
  if (fnv1a(json) !== parts[1]) {
    return { ok: false, error: '存档码校验失败，可能复制不完整' };
  }
  const parsed = tryParse(json);
  if (!parsed) return { ok: false, error: '存档码内容损坏' };
  const next = normalizeSave({
    ...parsed,
    // Purchases on this device are kept; they are never transferred via save codes
    entitlements: current.entitlements,
    redeemedCodeIds: current.redeemedCodeIds,
  });
  return { ok: true, save: next };
}

// ----------------------------------------------------------------------------
// In-progress run snapshot (resume after refresh / app kill)
// ----------------------------------------------------------------------------

export function saveRunSnapshot(run: ActiveRunState, storage?: StorageLike | null): void {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return;
  try {
    store.setItem(RUN_STORAGE_KEY, JSON.stringify({ v: 1, savedAt: Date.now(), run }));
  } catch {
    // ignore quota errors: the run simply will not be resumable
  }
}

export function loadRunSnapshot(storage?: StorageLike | null): ActiveRunState | null {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return null;
  try {
    const raw = store.getItem(RUN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { v?: number; run?: ActiveRunState };
    const run = parsed?.run;
    if (
      parsed?.v !== 1 ||
      !run ||
      !run.map ||
      typeof run.map.nodes !== 'object' ||
      !(run.classId in CLASSES) ||
      !Array.isArray(run.boonIds) ||
      !Array.isArray(run.itemsLooted)
    ) {
      return null;
    }
    const rawEventFlags = (run as { eventFlags?: unknown }).eventFlags;
    const normalizedEventFlags: string[] = Array.isArray(rawEventFlags)
      ? Array.from(new Set(rawEventFlags.filter((x): x is string => typeof x === 'string' && x.length > 0)))
      : rawEventFlags && typeof rawEventFlags === 'object'
        ? Object.entries(rawEventFlags as Record<string, unknown>)
            .filter(([, v]) => Boolean(v))
            .map(([k]) => k)
        : [];
    return {
      ...run,
      adReviveUsed: Boolean(run.adReviveUsed),
      challenge: null,
      duoIds: Array.isArray(run.duoIds) ? run.duoIds.filter((x): x is string => typeof x === 'string') : [],
      relicIds: Array.isArray(run.relicIds) ? run.relicIds.filter((x): x is string => typeof x === 'string') : [],
      eventFlags: normalizedEventFlags,
      endlessMutatorIds: Array.isArray(run.endlessMutatorIds)
        ? run.endlessMutatorIds.filter((x): x is string => typeof x === 'string')
        : [],
    };
  } catch {
    return null;
  }
}

export function clearRunSnapshot(storage?: StorageLike | null): void {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return;
  try {
    if (store.removeItem) store.removeItem(RUN_STORAGE_KEY);
    else store.setItem(RUN_STORAGE_KEY, '');
  } catch {
    // ignore
  }
}

export function resetSave(storage?: StorageLike | null): SaveData {
  const fresh = createDefaultSave();
  saveGame(fresh, storage);
  return fresh;
}

/** Whether a piece of gear can be used by the given class (weapons can be class-locked). */
export function isItemUsableByClass(item: EquipmentItem, classId: ClassId): boolean {
  return !item.classRestriction || item.classRestriction === classId;
}

/**
 * Equipped items that actually apply for `classId`. A weapon locked to another class stays
 * equipped in the save but grants nothing until the player switches back to that class.
 */
export function getActiveEquippedItems(save: SaveData, classId: ClassId = save.selectedClass): EquipmentItem[] {
  return getEquippedItems(save).filter((it) => isItemUsableByClass(it, classId));
}

/**
 * When switching class, swap a weapon locked to another class for the best usable one in the
 * inventory (highest base ATK × enhance). If no usable weapon exists in inventory yet,
 * grants & equips the class's starter weapon cleanly (when inventory has room) so all 10
 * classes can switch and deploy seamlessly.
 */
export function autoEquipUsableWeapon(save: SaveData, classId: ClassId): SaveData {
  const currentUid = save.equipped.weapon;
  const current = currentUid ? save.inventory.find((it) => it.uid === currentUid) : undefined;
  if (current && isItemUsableByClass(current, classId)) return save;
  const candidates = save.inventory.filter(
    (it) => it.slot === 'weapon' && isItemUsableByClass(it, classId),
  );
  if (candidates.length === 0) {
    if (save.inventory.length >= MAX_INVENTORY_SIZE) return save;
    const starterWeapon = createStarterEquipment(classId)[0];
    if (!starterWeapon) return save;
    const uniqueUid = save.inventory.some((it) => it.uid === starterWeapon.uid)
      ? `${starterWeapon.uid}_${Date.now()}`
      : starterWeapon.uid;
    const granted = { ...starterWeapon, uid: uniqueUid };
    return {
      ...save,
      inventory: [...save.inventory, granted],
      equipped: { ...save.equipped, weapon: granted.uid },
    };
  }
  const score = (it: EquipmentItem): number => it.baseAtk * (1 + it.enhanceLevel * 0.1);
  candidates.sort((a, b) => score(b) - score(a));
  return {
    ...save,
    equipped: { ...save.equipped, weapon: candidates[0].uid },
  };
}

export function getEquippedItems(save: SaveData): EquipmentItem[] {
  const byId = new Map(save.inventory.map((it) => [it.uid, it]));
  const slots: EquipSlot[] = ['weapon', 'armor', 'accessory'];
  const items: EquipmentItem[] = [];
  for (const slot of slots) {
    const uid = save.equipped[slot];
    if (uid) {
      const found = byId.get(uid);
      if (found) items.push(found);
    }
  }
  return items;
}

export function equipItem(save: SaveData, uid: string): SaveData {
  const item = save.inventory.find((it) => it.uid === uid);
  if (!item) return save;
  return {
    ...save,
    equipped: {
      ...save.equipped,
      [item.slot]: item.uid,
    },
  };
}

export function unequipSlot(save: SaveData, slot: EquipSlot): SaveData {
  return {
    ...save,
    equipped: {
      ...save.equipped,
      [slot]: null,
    },
  };
}

export function addItemToInventory(
  save: SaveData,
  item: EquipmentItem,
): { save: SaveData; added: boolean } {
  if (save.inventory.length >= MAX_INVENTORY_SIZE) {
    return { save, added: false };
  }
  if (save.inventory.some((it) => it.uid === item.uid)) {
    return { save, added: false };
  }
  return {
    added: true,
    save: {
      ...save,
      inventory: [...save.inventory, item],
    },
  };
}

export function upgradeTalent(
  save: SaveData,
  nodeId: string,
): { ok: boolean; save: SaveData; error?: string } {
  const check = canUpgradeTalent(nodeId, save.talents, save.abyssCrystals);
  if (!check.ok) {
    return { ok: false, save, error: check.reason };
  }

  const nextRank = (save.talents[nodeId] ?? 0) + 1;
  return {
    ok: true,
    save: {
      ...save,
      abyssCrystals: save.abyssCrystals - check.cost,
      talents: {
        ...save.talents,
        [nodeId]: nextRank,
      },
    },
  };
}

export interface RunSummaryForSave {
  goldGained: number;
  crystalsGained: number;
  soulsGained: number;
  itemsLooted?: EquipmentItem[];
  kills?: number;
  elitesKilled?: number;
  bossesKilled?: number;
  pillarsCleared?: number;
  treasureGoblinsKilled?: number;
  boonsCollected?: number;
  duosTriggered?: number;
  highestCombo?: number;
  endlessDepth?: number;
  cleared?: boolean;
  dailyClearedDate?: string | null;
}

export function applyRunResultsToSave(
  save: SaveData,
  summary: RunSummaryForSave,
): SaveData {
  return applyRunResultsToSaveDetailed(save, summary).save;
}

/**
 * Same as applyRunResultsToSave, but also reports loot that did not fit in the inventory.
 * Overflow items are automatically salvaged into Abyss Souls instead of being lost.
 */
export function applyRunResultsToSaveDetailed(
  save: SaveData,
  summary: RunSummaryForSave,
): { save: SaveData; overflowCount: number; overflowSouls: number } {
  let nextSave: SaveData = {
    ...save,
    gold: Math.max(0, save.gold + Math.round(summary.goldGained)),
    abyssCrystals: Math.max(
      0,
      save.abyssCrystals + Math.round(summary.crystalsGained),
    ),
    abyssSouls: Math.max(
      0,
      save.abyssSouls + Math.round(summary.soulsGained),
    ),
    dailyClearedDate:
      summary.dailyClearedDate ?? save.dailyClearedDate,
    stats: {
      ...save.stats,
      runsCleared: save.stats.runsCleared + (summary.cleared ? 1 : 0),
      endlessBestDepth: Math.max(
        save.stats.endlessBestDepth,
        summary.endlessDepth ?? 0,
      ),
      totalKills: save.stats.totalKills + (summary.kills ?? 0),
      elitesKilled: save.stats.elitesKilled + (summary.elitesKilled ?? 0),
      bossesKilled: save.stats.bossesKilled + (summary.bossesKilled ?? 0),
      pillarsCleared:
        save.stats.pillarsCleared + (summary.pillarsCleared ?? 0),
      treasureGoblinsKilled:
        save.stats.treasureGoblinsKilled +
        (summary.treasureGoblinsKilled ?? 0),
      boonsCollectedTotal:
        save.stats.boonsCollectedTotal + (summary.boonsCollected ?? 0),
      duosTriggeredTotal:
        save.stats.duosTriggeredTotal + (summary.duosTriggered ?? 0),
      highestCombo: Math.max(
        save.stats.highestCombo,
        summary.highestCombo ?? 0,
      ),
      dailyClearsTotal:
        save.stats.dailyClearsTotal +
        (summary.dailyClearedDate && summary.dailyClearedDate !== save.dailyClearedDate ? 1 : 0),
    },
  };

  let overflowCount = 0;
  let overflowSouls = 0;
  if (summary.itemsLooted && summary.itemsLooted.length > 0) {
    for (const item of summary.itemsLooted) {
      const res = addItemToInventory(nextSave, item);
      nextSave = res.save;
      if (!res.added && nextSave.inventory.length >= MAX_INVENTORY_SIZE) {
        overflowCount += 1;
        overflowSouls += (RARITY_META[item.rarity]?.salvageSouls ?? 1) + item.enhanceLevel * 2;
      }
    }
  }
  if (overflowSouls > 0) {
    nextSave = { ...nextSave, abyssSouls: nextSave.abyssSouls + overflowSouls };
  }

  return { save: nextSave, overflowCount, overflowSouls };
}
