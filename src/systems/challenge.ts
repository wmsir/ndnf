import type {
  ChallengeKind,
  ChallengeRecords,
  ChallengeRunState,
  ClassId,
  RoomMode,
  SaveData,
} from '../types.ts';

/**
 * Challenge modes: short, replayable runs that skip the star map.
 *
 * - Boss Rush (首领连战): the bosses back to back. HP carries over, a boon is picked at
 *   the start and between bosses, and 30% HP is restored between bosses. No revive coins.
 * - Time Trial (深渊竞速): three fixed-seed combat rooms (acts 1→3) against the clock.
 *   Same layout every time, so times are comparable; medals pay out once each.
 *
 * Both record a personal best per class. Rewards are crystals/gold only, never power
 * that can't also be earned in normal expeditions.
 */

export interface ChallengeStagePlan {
  roomMode: RoomMode;
  act: number;
  layer: number;
  bgKey: string;
  /** Fixed seed for time-trial rooms so every attempt is the same course */
  seed?: number;
  /** Both bosses at once (Boss Rush finale) */
  bossPair?: boolean;
  /** Optional stage-specific enemy HP multiplier (e.g. Time Trial zero-boon pacing) */
  enemyHpMult?: number;
}

export interface ChallengeDef {
  kind: ChallengeKind;
  name: string;
  icon: string;
  desc: string;
  stages: ChallengeStagePlan[];
  /** Heal applied between stages, as a share of max HP */
  healBetween: number;
  /** Offer a boon draft between stages */
  boonBetween: boolean;
  /** Offer one boon draft before the first stage */
  boonAtStart?: boolean;
  clearReward: { gold: number; crystals: number };
  /** First clear of the day pays extra */
  firstClearBonusCrystals: number;
}

export const CHALLENGES: Record<ChallengeKind, ChallengeDef> = {
  boss_rush: {
    kind: 'boss_rush',
    name: '首领连战',
    icon: '👑',
    desc: '固定普通难度，连续挑战首领，终章牛头王先登场、魔君随后赶到，中途无法复活。开局和每击败一关各选一个祝福，过关恢复 30% 生命并回满魔力。',
    stages: [
      { roomMode: 'boss', act: 1, layer: 5, bgKey: 'bg-ruins' },
      { roomMode: 'boss', act: 2, layer: 5, bgKey: 'bg-abyss' },
      // The finale fields two bosses, so they use second-act strength; at third-act
      // strength light classes with only a few boons could not survive it.
      { roomMode: 'boss', act: 2, layer: 5, bgKey: 'bg-abyss', bossPair: true },
    ],
    healBetween: 0.3,
    boonBetween: true,
    boonAtStart: true,
    clearReward: { gold: 360, crystals: 30 },
    firstClearBonusCrystals: 20,
  },
  time_trial: {
    kind: 'time_trial',
    name: '深渊竞速',
    icon: '⏱️',
    desc: '固定普通难度，三个固定布局的战斗房间连续计时，越快越好。按用时获得铜、银、金牌，每块奖牌首次达成额外奖励。',
    stages: [
      { roomMode: 'combat', act: 1, layer: 2, bgKey: 'bg-forest', seed: 71001, enemyHpMult: 0.9 },
      { roomMode: 'combat', act: 2, layer: 2, bgKey: 'bg-ruins', seed: 71002, enemyHpMult: 0.76 },
      { roomMode: 'combat', act: 3, layer: 2, bgKey: 'bg-abyss', seed: 71003, enemyHpMult: 0.48 },
    ],
    healBetween: 0,
    boonBetween: false,
    clearReward: { gold: 240, crystals: 15 },
    firstClearBonusCrystals: 10,
  },
};

export type MedalId = 'bronze' | 'silver' | 'gold';

/** Total-time thresholds in seconds (any clear earns bronze). */
export const TRIAL_MEDALS: { id: MedalId; name: string; maxSeconds: number; crystals: number }[] = [
  { id: 'gold', name: '金牌', maxSeconds: 125, crystals: 60 },
  { id: 'silver', name: '银牌', maxSeconds: 165, crystals: 35 },
  { id: 'bronze', name: '铜牌', maxSeconds: Infinity, crystals: 20 },
];

export function createChallengeRun(kind: ChallengeKind): ChallengeRunState {
  return { kind, stage: 0, stages: CHALLENGES[kind].stages.length, elapsed: 0 };
}

export function getStagePlan(state: ChallengeRunState): ChallengeStagePlan | null {
  return CHALLENGES[state.kind].stages[state.stage] ?? null;
}

/** Records a cleared stage. Returns the new state and whether the whole challenge is done. */
export function advanceChallenge(
  state: ChallengeRunState,
  stageSeconds: number,
): { state: ChallengeRunState; finished: boolean } {
  const secs = Number.isFinite(stageSeconds) && stageSeconds > 0 ? stageSeconds : 0;
  const next: ChallengeRunState = {
    ...state,
    stage: state.stage + 1,
    elapsed: Math.round((state.elapsed + secs) * 100) / 100,
  };
  return { state: next, finished: next.stage >= next.stages };
}

export function getTrialMedal(totalSeconds: number): MedalId {
  for (const m of TRIAL_MEDALS) {
    if (totalSeconds <= m.maxSeconds) return m.id;
  }
  return 'bronze';
}

export interface ChallengeResult {
  kind: ChallengeKind;
  classId: ClassId;
  seconds: number;
  isNewBest: boolean;
  previousBest: number | null;
  medal: MedalId | null;
  goldReward: number;
  crystalReward: number;
  /** Lines for the result screen, e.g. "首次获得金牌 +60 结晶" */
  rewardLines: string[];
}

/**
 * Applies a finished challenge to the save: best time, clear counters, medal and clear
 * rewards. Pure: returns a new save.
 */
export function applyChallengeResult(
  save: SaveData,
  kind: ChallengeKind,
  classId: ClassId,
  seconds: number,
  today: string,
): { save: SaveData; result: ChallengeResult } {
  const def = CHALLENGES[kind];
  const secs = Math.max(0.1, Math.round(seconds * 10) / 10);
  const bestKey = kind === 'boss_rush' ? 'bossRushBest' : 'trialBest';
  const previousBest = save.records[bestKey][classId] ?? null;
  const isNewBest = previousBest === null || secs < previousBest;

  const rewardLines: string[] = [];
  const gold = def.clearReward.gold;
  let crystals = def.clearReward.crystals;
  rewardLines.push(`通关奖励 +${def.clearReward.gold} 金币、+${def.clearReward.crystals} 结晶`);

  const medals = [...save.records.medals];
  const dailyKey = `${kind}_day_${today}`;
  if (!medals.includes(dailyKey)) {
    crystals += def.firstClearBonusCrystals;
    rewardLines.push(`今日首次通关 +${def.firstClearBonusCrystals} 结晶`);
  }
  // Keep only today's daily markers so the list stays small.
  const kept = medals.filter((m) => !m.startsWith(`${kind}_day_`));
  kept.push(dailyKey);

  let medal: MedalId | null = null;
  if (kind === 'time_trial') {
    medal = getTrialMedal(secs);
    // Earning gold also grants silver and bronze rewards not yet collected.
    const order: MedalId[] = ['bronze', 'silver', 'gold'];
    const reached = order.slice(0, order.indexOf(medal) + 1);
    for (const id of reached) {
      const key = `trial_${id}`;
      if (kept.includes(key)) continue;
      const m = TRIAL_MEDALS.find((x) => x.id === id);
      if (!m) continue;
      kept.push(key);
      crystals += m.crystals;
      rewardLines.push(`首次获得${m.name} +${m.crystals} 结晶`);
    }
  }

  const records: ChallengeRecords = {
    ...save.records,
    [bestKey]: {
      ...save.records[bestKey],
      [classId]: isNewBest ? secs : previousBest,
    },
    medals: kept,
  };

  const next: SaveData = {
    ...save,
    gold: save.gold + gold,
    abyssCrystals: save.abyssCrystals + crystals,
    records,
    stats: {
      ...save.stats,
      bossRushClears: save.stats.bossRushClears + (kind === 'boss_rush' ? 1 : 0),
      trialClears: save.stats.trialClears + (kind === 'time_trial' ? 1 : 0),
    },
  };

  return {
    save: next,
    result: {
      kind,
      classId,
      seconds: secs,
      isNewBest,
      previousBest,
      medal,
      goldReward: gold,
      crystalReward: crystals,
      rewardLines,
    },
  };
}

export function formatSeconds(total: number): string {
  if (!Number.isFinite(total) || total < 0) return '--:--';
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}
