/**
 * Run history: a short log of finished runs (newest first) and a career summary.
 * Kept inside the save so it travels with save codes.
 */
import type {
  ActiveRunState,
  ClassId,
  DifficultyId,
  RunMode,
  RunRecord,
  RunResult,
  SaveData,
} from '../types.ts';

export const HISTORY_LIMIT = 30;

const CLASS_IDS: readonly ClassId[] = ['berserker', 'blademaster', 'elementalist', 'warden'];
const DIFF_IDS: readonly DifficultyId[] = ['normal', 'expert', 'master', 'king'];
const MODES: readonly RunMode[] = ['normal', 'daily', 'weekly', 'boss_rush', 'time_trial'];
const RESULTS: readonly RunResult[] = ['clear', 'extract', 'fail', 'abandon'];

export const MODE_LABEL: Record<RunMode, string> = {
  normal: '星图远征',
  daily: '每日深渊',
  weekly: '每周挑战',
  boss_rush: '首领连战',
  time_trial: '深渊竞速',
};

export const RESULT_LABEL: Record<RunResult, string> = {
  clear: '通关',
  extract: '撤离',
  fail: '倒下',
  abandon: '放弃',
};

function num(v: unknown, min = 0, max = 1e9): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : min;
}

function pick<T extends string>(v: unknown, list: readonly T[], fallback: T): T {
  return typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback;
}

/** Cleans a history array read from a save; drops entries without a valid date. */
export function normalizeHistory(raw: unknown): RunRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: RunRecord[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Partial<RunRecord>;
    if (typeof o.at !== 'string' || Number.isNaN(Date.parse(o.at))) continue;
    out.push({
      at: o.at,
      classId: pick(o.classId, CLASS_IDS, 'berserker'),
      mode: pick(o.mode, MODES, 'normal'),
      difficultyId: pick(o.difficultyId, DIFF_IDS, 'normal'),
      result: pick(o.result, RESULTS, 'fail'),
      act: Math.round(num(o.act, 1, 3)),
      endlessDepth: Math.round(num(o.endlessDepth)),
      kills: Math.round(num(o.kills)),
      bossesKilled: Math.round(num(o.bossesKilled)),
      maxCombo: Math.round(num(o.maxCombo)),
      gold: Math.round(num(o.gold)),
      crystals: Math.round(num(o.crystals)),
      seconds: Math.round(num(o.seconds) * 10) / 10,
      heat: Math.round(num(o.heat, 0, 99)),
      boons: Math.round(num(o.boons)),
    });
    if (out.length >= HISTORY_LIMIT) break;
  }
  return out;
}

export function runModeOf(run: ActiveRunState): RunMode {
  if (run.challenge) return run.challenge.kind;
  if (run.weekKey) return 'weekly';
  if (run.isDaily) return 'daily';
  return 'normal';
}

/** Furthest act the run reached on its star map. */
export function runActReached(run: ActiveRunState): number {
  const id = run.map?.currentNodeId;
  const node = id ? run.map.nodes[id] : undefined;
  let act = node?.act ?? 1;
  if (run.fullClear || run.endlessDepth > 0) act = 3;
  return Math.max(1, Math.min(3, act));
}

export function buildRunRecord(
  run: ActiveRunState,
  opts: { result: RunResult; heat: number; at?: Date },
): RunRecord {
  return normalizeHistory([
    {
      at: (opts.at ?? new Date()).toISOString(),
      classId: run.classId,
      mode: runModeOf(run),
      difficultyId: run.difficultyId,
      result: opts.result,
      act: run.challenge ? 1 : runActReached(run),
      endlessDepth: run.endlessDepth,
      kills: run.kills,
      bossesKilled: run.bossesKilled,
      maxCombo: run.maxCombo,
      gold: run.gold,
      crystals: run.crystalsEarned,
      seconds: run.challenge ? run.challenge.elapsed : run.combatSeconds ?? 0,
      heat: opts.heat,
      boons: run.boonIds.length + run.duoIds.length,
    },
  ])[0];
}

export function appendRunRecord(save: SaveData, record: RunRecord): SaveData {
  return { ...save, history: [record, ...(save.history ?? [])].slice(0, HISTORY_LIMIT) };
}

export interface HistorySummary {
  runs: number;
  clears: number;
  clearRate: number;
  totalSeconds: number;
  /** Class with the most runs in the log, if any */
  favoriteClass: ClassId | null;
  perClass: Record<ClassId, { runs: number; clears: number }>;
  bestCombo: number;
  bestDepth: number;
}

/** Summary of the logged runs (only the last HISTORY_LIMIT, unlike lifetime stats). */
export function summarizeHistory(history: readonly RunRecord[]): HistorySummary {
  const perClass = Object.fromEntries(CLASS_IDS.map((c) => [c, { runs: 0, clears: 0 }])) as HistorySummary['perClass'];
  let clears = 0;
  let totalSeconds = 0;
  let bestCombo = 0;
  let bestDepth = 0;
  for (const r of history) {
    const won = r.result === 'clear' || r.result === 'extract';
    if (won) clears += 1;
    perClass[r.classId].runs += 1;
    if (won) perClass[r.classId].clears += 1;
    totalSeconds += r.seconds;
    bestCombo = Math.max(bestCombo, r.maxCombo);
    bestDepth = Math.max(bestDepth, r.endlessDepth);
  }
  let favoriteClass: ClassId | null = null;
  for (const c of CLASS_IDS) {
    if (perClass[c].runs > 0 && (!favoriteClass || perClass[c].runs > perClass[favoriteClass].runs)) favoriteClass = c;
  }
  return {
    runs: history.length,
    clears,
    clearRate: history.length ? clears / history.length : 0,
    totalSeconds,
    favoriteClass,
    perClass,
    bestCombo,
    bestDepth,
  };
}
