import type {
  CampFacilityId,
  ClassId,
  CodexSave,
  CovenantId,
  CovenantSave,
  EnemyId,
  SaveData,
  WeeklyEntry,
  WeeklySave,
} from '../types.ts';
import { ENEMIES } from '../data/enemies.ts';
import { BOONS, DUO_SYNERGIES } from '../data/boons.ts';
import { EQUIPMENT_TEMPLATES } from '../data/equipment.ts';
import { CLASSES } from '../data/classes.ts';
import { ELITE_AFFIX_IDS } from './elite-affixes.ts';
import { sanitizeCovenants } from './covenants.ts';
import { hashDateSeed } from './map.ts';

// ============================================================================
// 营地 · Camp facilities (upgraded with 深渊残片, earned only by playing)
// ============================================================================

export const CAMP_MAX_LEVEL = 3;
export const CAMP_COSTS = [20, 45, 80] as const;

export interface CampFacilityDef {
  id: CampFacilityId;
  name: string;
  icon: string;
  /** What each level adds, index 0 = level 1 */
  levels: [string, string, string];
}

export const CAMP_FACILITIES: Record<CampFacilityId, CampFacilityDef> = {
  supply_tent: {
    id: 'supply_tent',
    name: '补给帐篷',
    icon: '⛺',
    levels: ['开局多带 1 瓶生命药剂', '开局多带 1 瓶魔力药剂', '篝火休整多回复 15% 生命'],
  },
  training_yard: {
    id: 'training_yard',
    name: '训练场',
    icon: '🎯',
    levels: ['出发前先选 1 个祝福', '每局多 1 次命运重骰', '出发前再多选 1 个祝福'],
  },
  merchant_hall: {
    id: 'merchant_hall',
    name: '商人会所',
    icon: '🏪',
    levels: ['黑市和流浪商人打 9 折', '打 85 折', '打 8 折'],
  },
  covenant_shrine: {
    id: 'covenant_shrine',
    name: '契约祭坛',
    icon: '🕯️',
    levels: ['深渊契约的奖励加成 +10%', '奖励加成 +20%', '奖励加成 +30%'],
  },
  watchtower: {
    id: 'watchtower',
    name: '瞭望塔',
    icon: '🗼',
    levels: ['开局觉醒能量 +20', '开局觉醒能量 +40', '开局觉醒能量 +65'],
  },
};

export const CAMP_FACILITY_IDS = Object.keys(CAMP_FACILITIES) as CampFacilityId[];

export function createDefaultCamp(): Record<CampFacilityId, number> {
  return { supply_tent: 0, training_yard: 0, merchant_hall: 0, covenant_shrine: 0, watchtower: 0 };
}

export function campUpgradeCost(level: number): number | null {
  return level >= CAMP_MAX_LEVEL ? null : CAMP_COSTS[level];
}

export function upgradeCampFacility(
  save: SaveData,
  id: CampFacilityId,
): { ok: boolean; save: SaveData; error?: string } {
  if (!(id in CAMP_FACILITIES)) return { ok: false, save, error: '没有这个设施' };
  const level = save.camp[id] ?? 0;
  const cost = campUpgradeCost(level);
  if (cost === null) return { ok: false, save, error: '已经升到满级' };
  if (save.abyssShards < cost) return { ok: false, save, error: `深渊残片不足，需要 ${cost}` };
  return {
    ok: true,
    save: { ...save, abyssShards: save.abyssShards - cost, camp: { ...save.camp, [id]: level + 1 } },
  };
}

export interface CampBonuses {
  extraHpPotions: number;
  extraMpPotions: number;
  campRestBonus: number;
  startDrafts: number;
  extraRerolls: number;
  shopDiscount: number;
  covenantRewardPct: number;
  startAwakening: number;
}

export function computeCampBonuses(camp: Partial<Record<CampFacilityId, number>>): CampBonuses {
  const lv = (id: CampFacilityId): number => Math.max(0, Math.min(CAMP_MAX_LEVEL, camp[id] ?? 0));
  const tent = lv('supply_tent');
  const yard = lv('training_yard');
  return {
    extraHpPotions: tent >= 1 ? 1 : 0,
    extraMpPotions: tent >= 2 ? 1 : 0,
    campRestBonus: tent >= 3 ? 0.15 : 0,
    startDrafts: (yard >= 1 ? 1 : 0) + (yard >= 3 ? 1 : 0),
    extraRerolls: yard >= 2 ? 1 : 0,
    shopDiscount: [0, 0.1, 0.15, 0.2][lv('merchant_hall')],
    covenantRewardPct: [0, 0.1, 0.2, 0.3][lv('covenant_shrine')],
    startAwakening: [0, 20, 40, 65][lv('watchtower')],
  };
}

export function discountedPrice(price: number, discount: number): number {
  return Math.max(1, Math.round(price * (1 - discount)));
}

// ============================================================================
// 深渊残片 · Shard income
// ============================================================================

export const SHARDS_PER_BOSS: Record<number, number> = { 1: 3, 2: 5, 3: 7 };
export const SHARDS_PER_AFFIX_ELITE = 1;

// ============================================================================
// 图鉴 · Codex
// ============================================================================

export type CodexCategory = 'enemies' | 'affixes' | 'items' | 'boons';

export const CODEX_CATEGORY_META: Record<CodexCategory, { name: string; icon: string }> = {
  enemies: { name: '怪物', icon: '👾' },
  affixes: { name: '精英词缀', icon: '★' },
  items: { name: '装备', icon: '⚔️' },
  boons: { name: '祝福', icon: '✨' },
};

export const CODEX_MILESTONES = [
  { pct: 25, crystals: 10, shards: 4 },
  { pct: 50, crystals: 20, shards: 8 },
  { pct: 75, crystals: 30, shards: 12 },
  { pct: 100, crystals: 60, shards: 20 },
] as const;

export function codexEntries(cat: CodexCategory): { id: string; name: string }[] {
  switch (cat) {
    case 'enemies':
      return (Object.keys(ENEMIES) as EnemyId[]).map((id) => ({ id, name: ENEMIES[id].name }));
    case 'affixes':
      return ELITE_AFFIX_IDS.map((id) => ({ id, name: id }));
    case 'items':
      return EQUIPMENT_TEMPLATES.map((t) => ({ id: t.templateId, name: t.name }));
    case 'boons':
      return [
        ...BOONS.map((b) => ({ id: b.id, name: b.name })),
        ...DUO_SYNERGIES.map((d) => ({ id: d.id, name: d.name })),
      ];
  }
}

export function createDefaultCodex(): CodexSave {
  return { enemies: {}, affixes: [], items: [], boons: [], claimed: [] };
}

export function codexFound(codex: CodexSave, cat: CodexCategory): Set<string> {
  if (cat === 'enemies') {
    return new Set(Object.entries(codex.enemies).filter(([, n]) => n > 0).map(([k]) => k));
  }
  return new Set(codex[cat]);
}

export function codexProgress(codex: CodexSave, cat: CodexCategory): { found: number; total: number; pct: number } {
  const all = codexEntries(cat);
  const found = codexFound(codex, cat);
  const n = all.filter((e) => found.has(e.id)).length;
  return { found: n, total: all.length, pct: all.length ? Math.floor((n / all.length) * 100) : 0 };
}

export interface CodexDiscoveries {
  killsByEnemy?: Record<string, number>;
  affixes?: string[];
  itemTemplateIds?: string[];
  boonIds?: string[];
}

function addUnique(list: string[], ids: string[] | undefined): string[] {
  if (!ids || ids.length === 0) return list;
  const set = new Set(list);
  for (const id of ids) if (typeof id === 'string' && id) set.add(id);
  return [...set];
}

/**
 * Merges a run's discoveries into the codex and grants any milestone rewards
 * that are now reached. Returns the rewards granted so the UI can announce them.
 */
export function mergeCodex(
  save: SaveData,
  found: CodexDiscoveries,
): { save: SaveData; granted: { id: string; label: string; crystals: number; shards: number }[] } {
  const enemies = { ...save.codex.enemies };
  for (const [id, n] of Object.entries(found.killsByEnemy ?? {})) {
    if (typeof n === 'number' && n > 0) enemies[id] = (enemies[id] ?? 0) + n;
  }
  const codex: CodexSave = {
    enemies,
    affixes: addUnique(save.codex.affixes, found.affixes),
    items: addUnique(save.codex.items, found.itemTemplateIds),
    boons: addUnique(save.codex.boons, found.boonIds),
    claimed: [...save.codex.claimed],
  };
  const granted: { id: string; label: string; crystals: number; shards: number }[] = [];
  let crystals = 0;
  let shards = 0;
  for (const cat of Object.keys(CODEX_CATEGORY_META) as CodexCategory[]) {
    const { pct } = codexProgress(codex, cat);
    for (const m of CODEX_MILESTONES) {
      const id = `${cat}_${m.pct}`;
      if (pct >= m.pct && !codex.claimed.includes(id)) {
        codex.claimed.push(id);
        crystals += m.crystals;
        shards += m.shards;
        granted.push({ id, label: `${CODEX_CATEGORY_META[cat].name}图鉴 ${m.pct}%`, crystals: m.crystals, shards: m.shards });
      }
    }
  }
  return {
    save: {
      ...save,
      codex,
      abyssCrystals: save.abyssCrystals + crystals,
      abyssShards: save.abyssShards + shards,
    },
    granted,
  };
}

// ============================================================================
// 每周种子挑战 · Weekly seed challenge (local records; a shared board needs a server)
// ============================================================================

/** ISO-8601 week key such as `2026-W50`, in the player's local calendar. */
export function getIsoWeekKey(date: Date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function weeklySeed(weekKey: string): number {
  return hashDateSeed(`abyss_weekly_${weekKey}`);
}

/** Two covenants every player faces this week (same for everyone, so times compare). */
export function weeklyCovenants(weekKey: string): CovenantId[] {
  const pool: CovenantId[] = ['fury', 'ironhide', 'swiftfoe', 'drought', 'elite_horde', 'sluggish', 'glass'];
  let h = hashDateSeed(`abyss_weekly_cov_${weekKey}`);
  const first = pool.splice(h % pool.length, 1)[0];
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
  const second = pool[h % pool.length];
  return [first, second];
}

export const WEEKLY_FIRST_CLEAR_CRYSTALS = 50;
export const WEEKLY_KEEP_WEEKS = 8;
export const WEEKLY_TOP_N = 5;

export function createDefaultWeekly(): WeeklySave {
  return { records: {}, rewarded: [] };
}

export function applyWeeklyResult(
  save: SaveData,
  weekKey: string,
  entry: WeeklyEntry,
): { save: SaveData; rank: number; newBest: boolean; firstClear: boolean; crystals: number } {
  const prev = save.weekly.records[weekKey] ?? [];
  const best = prev[0]?.seconds ?? Infinity;
  const list = [...prev, entry].sort((a, b) => a.seconds - b.seconds).slice(0, WEEKLY_TOP_N);
  const rank = list.indexOf(entry) + 1;
  const firstClear = !save.weekly.rewarded.includes(weekKey);
  const records: Record<string, WeeklyEntry[]> = { ...save.weekly.records, [weekKey]: list };
  // Keep only the most recent weeks.
  const keys = Object.keys(records).sort().reverse();
  for (const k of keys.slice(WEEKLY_KEEP_WEEKS)) delete records[k];
  const crystals = firstClear ? WEEKLY_FIRST_CLEAR_CRYSTALS : 0;
  return {
    save: {
      ...save,
      abyssCrystals: save.abyssCrystals + crystals,
      weekly: {
        records,
        rewarded: firstClear ? [...save.weekly.rewarded, weekKey].slice(-WEEKLY_KEEP_WEEKS) : save.weekly.rewarded,
      },
      stats: { ...save.stats, weeklyClears: save.stats.weeklyClears + 1 },
    },
    rank: rank || 0,
    newBest: entry.seconds < best,
    firstClear,
    crystals,
  };
}

// ============================================================================
// Save normalisation for the round-3 fields
// ============================================================================

function num(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function strList(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

export function normalizeProgression(parsed: Partial<SaveData>): Pick<
  SaveData,
  'abyssShards' | 'covenant' | 'camp' | 'codex' | 'weekly'
> {
  const rawCov = (parsed.covenant && typeof parsed.covenant === 'object' ? parsed.covenant : {}) as Partial<CovenantSave>;
  const camp = createDefaultCamp();
  if (parsed.camp && typeof parsed.camp === 'object') {
    for (const id of CAMP_FACILITY_IDS) {
      camp[id] = Math.max(0, Math.min(CAMP_MAX_LEVEL, Math.floor(num((parsed.camp as Record<string, unknown>)[id]))));
    }
  }
  const rawCodex = (parsed.codex && typeof parsed.codex === 'object' ? parsed.codex : {}) as Partial<CodexSave>;
  const enemies: Record<string, number> = {};
  if (rawCodex.enemies && typeof rawCodex.enemies === 'object') {
    for (const [k, v] of Object.entries(rawCodex.enemies)) {
      const n = Math.floor(num(v));
      if (n > 0) enemies[k] = n;
    }
  }
  const rawWeekly = (parsed.weekly && typeof parsed.weekly === 'object' ? parsed.weekly : {}) as Partial<WeeklySave>;
  const records: Record<string, WeeklyEntry[]> = {};
  if (rawWeekly.records && typeof rawWeekly.records === 'object') {
    for (const [week, list] of Object.entries(rawWeekly.records)) {
      if (!/^\d{4}-W\d{2}$/.test(week) || !Array.isArray(list)) continue;
      const clean = list
        .filter(
          (e): e is WeeklyEntry =>
            Boolean(e) &&
            typeof e === 'object' &&
            num((e as WeeklyEntry).seconds, -1) > 0 &&
            (e as WeeklyEntry).classId in CLASSES,
        )
        .map((e) => ({ seconds: e.seconds, classId: e.classId as ClassId, date: typeof e.date === 'string' ? e.date : '' }))
        .sort((a, b) => a.seconds - b.seconds)
        .slice(0, WEEKLY_TOP_N);
      if (clean.length) records[week] = clean;
    }
  }
  return {
    abyssShards: Math.max(0, Math.floor(num(parsed.abyssShards))),
    covenant: {
      selected: sanitizeCovenants(rawCov.selected),
      bestHeatCleared: Math.max(0, Math.floor(num(rawCov.bestHeatCleared))),
    },
    camp,
    codex: {
      enemies,
      affixes: strList(rawCodex.affixes),
      items: strList(rawCodex.items),
      boons: strList(rawCodex.boons),
      claimed: strList(rawCodex.claimed),
    },
    weekly: { records, rewarded: strList(rawWeekly.rewarded) },
  };
}
