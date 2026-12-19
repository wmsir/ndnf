import type {
  ChallengeKind,
  ChallengeRecords,
  ChallengeRunState,
  ClassId,
  EnemyId,
  RoomMode,
  SaveData,
} from '../types.ts';

/**
 * Challenge modes (v3.0.0): 5-Act All-Star Boss Rush & 5-Act Full Campaign Time Trial,
 * with Standard vs Master difficulty toggle and Bronze/Silver/Gold/Platinum medals.
 *
 * - Boss Rush (首领连战): all 5 campaign bosses back-to-back across Acts 1..5,
 *   ending on a Twin-Lord Abyss Throne finale (`bossPair: true`). HP carries over,
 *   a boon is picked at the start and between stages, and 35% HP + full MP are restored.
 * - Time Trial (深渊竞速): 5 fixed-seed combat rooms spanning Acts 1..5 against the clock.
 *   Same layout every time so times are comparable; Platinum/Gold/Silver/Bronze medals pay out once each.
 *
 * Rewards are purely in-game currencies (gold, crystals, reforge cores) — zero pay-to-win.
 */

export type ChallengeDifficulty = 'standard' | 'master';

export interface ChallengeDifficultyDef {
  id: ChallengeDifficulty;
  name: string;
  badge: string;
  hpMult: number;
  atkMult: number;
  rewardMult: number;
  bonusReforgeCores: number;
  desc: string;
}

export const CHALLENGE_DIFFICULTY_META: Record<ChallengeDifficulty, ChallengeDifficultyDef> = {
  standard: {
    id: 'standard',
    name: '标准难度',
    badge: 'STD',
    hpMult: 1.0,
    atkMult: 1.0,
    rewardMult: 1.0,
    bonusReforgeCores: 0,
    desc: '固定标准数值，公平记录并对比各职业个人最佳成绩。',
  },
  master: {
    id: 'master',
    name: '大师难度',
    badge: 'MASTER',
    hpMult: 1.55,
    atkMult: 1.42,
    rewardMult: 1.6,
    bonusReforgeCores: 1,
    desc: '首领与敌军全面强化（生命 1.55× / 攻击 1.42×），通关享 1.6× 收益并额外获赠词缀重铸核心。',
  },
};

export function getChallengeDifficultyDef(
  difficulty: ChallengeDifficulty = 'standard',
): ChallengeDifficultyDef {
  return CHALLENGE_DIFFICULTY_META[difficulty] ?? CHALLENGE_DIFFICULTY_META.standard;
}

export interface ChallengeStagePlan {
  roomMode: RoomMode;
  act: number;
  layer: number;
  bgKey: string;
  /** Fixed seed for time-trial rooms so every attempt is the same course */
  seed?: number;
  /** Featured boss enemyId for Boss Rush stages */
  bossId?: EnemyId;
  /** Both finale bosses at once (Boss Rush Stage 5) */
  bossPair?: boolean;
  /** Optional stage-specific enemy HP multiplier (e.g. Time Trial zero-boon pacing) */
  enemyHpMult?: number;
  /** Optional human-readable stage caption */
  label?: string;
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
    desc: '连续挑战五幕全明星首领（铁角督军 → 星陨秘影 → 铁穹堡垒 → 苍穹执政官 → 终焉双王），中途无法复活。开局与每过一关各选祝福，并恢复 35% 生命与全额魔力，支持大师难度冲榜。',
    stages: [
      {
        roomMode: 'boss',
        act: 1,
        layer: 6,
        bgKey: 'bg-forest',
        bossId: 'boss_tau',
        label: '第一战 · 铁角督军',
      },
      {
        roomMode: 'boss',
        act: 2,
        layer: 6,
        bgKey: 'bg-ruins',
        bossId: 'boss_astral_phantom',
        label: '第二战 · 星陨秘影',
      },
      {
        roomMode: 'boss',
        act: 3,
        layer: 6,
        bgKey: 'bg-volcano',
        bossId: 'boss_iron_fortress',
        label: '第三战 · 铁穹堡垒',
      },
      {
        roomMode: 'boss',
        act: 4,
        layer: 6,
        bgKey: 'bg-citadel',
        bossId: 'boss_frost_archon',
        label: '第四战 · 苍穹执政官',
      },
      {
        roomMode: 'boss',
        act: 5,
        layer: 6,
        bgKey: 'bg-abyss',
        bossId: 'boss_abyss_lord',
        bossPair: true,
        enemyHpMult: 0.78,
        label: '终战 · 深渊王座双王',
      },
    ],
    healBetween: 0.35,
    boonBetween: true,
    boonAtStart: true,
    clearReward: { gold: 520, crystals: 45 },
    firstClearBonusCrystals: 25,
  },
  time_trial: {
    kind: 'time_trial',
    name: '深渊竞速',
    icon: '⏱️',
    desc: '横跨五幕的固定布局极速冲刺，连续计时决胜。按总用时评定铜、银、金与白金奖牌，每枚奖牌首次达成额外奖励结晶，支持大师难度挑战。',
    stages: [
      {
        roomMode: 'combat',
        act: 1,
        layer: 2,
        bgKey: 'bg-forest',
        seed: 71001,
        enemyHpMult: 0.9,
        label: '第一幕 · 幽影林海',
      },
      {
        roomMode: 'combat',
        act: 2,
        layer: 2,
        bgKey: 'bg-ruins',
        seed: 71002,
        enemyHpMult: 0.78,
        label: '第二幕 · 星陨废墟',
      },
      {
        roomMode: 'combat',
        act: 3,
        layer: 2,
        bgKey: 'bg-volcano',
        seed: 71003,
        enemyHpMult: 0.56,
        label: '第三幕 · 熔核火山',
      },
      {
        roomMode: 'combat',
        act: 4,
        layer: 2,
        bgKey: 'bg-citadel',
        seed: 71004,
        enemyHpMult: 0.48,
        label: '第四幕 · 苍穹高塔',
      },
      {
        roomMode: 'combat',
        act: 5,
        layer: 2,
        bgKey: 'bg-abyss',
        seed: 71005,
        enemyHpMult: 0.44,
        label: '第五幕 · 深渊王座',
      },
    ],
    healBetween: 0,
    boonBetween: false,
    clearReward: { gold: 340, crystals: 25 },
    firstClearBonusCrystals: 15,
  },
};

export type MedalId = 'bronze' | 'silver' | 'gold' | 'platinum';

/** Total-time thresholds in seconds across the 5-stage course (any clear earns bronze). */
export const TRIAL_MEDALS: { id: MedalId; name: string; maxSeconds: number; crystals: number }[] = [
  { id: 'platinum', name: '白金奖牌', maxSeconds: 135, crystals: 100 },
  { id: 'gold', name: '金牌', maxSeconds: 185, crystals: 60 },
  { id: 'silver', name: '银牌', maxSeconds: 245, crystals: 35 },
  { id: 'bronze', name: '铜牌', maxSeconds: Infinity, crystals: 20 },
];

export function createChallengeRun(kind: ChallengeKind): ChallengeRunState {
  return { kind, stage: 0, stages: CHALLENGES[kind].stages.length, elapsed: 0 };
}

export function getStagePlan(state: ChallengeRunState): ChallengeStagePlan | null {
  return CHALLENGES[state.kind].stages[state.stage] ?? null;
}

/** Combines stage-specific HP pacing with Standard/Master difficulty scaling. */
export function getChallengeStageModifier(
  plan: ChallengeStagePlan,
  difficulty: ChallengeDifficulty = 'standard',
): { enemyHpMult: number; enemyAtkMult: number } {
  const diff = getChallengeDifficultyDef(difficulty);
  return {
    enemyHpMult: Number(((plan.enemyHpMult ?? 1) * diff.hpMult).toFixed(3)),
    enemyAtkMult: diff.atkMult,
  };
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
  difficulty: ChallengeDifficulty;
  classId: ClassId;
  seconds: number;
  isNewBest: boolean;
  previousBest: number | null;
  medal: MedalId | null;
  goldReward: number;
  crystalReward: number;
  reforgeCoreReward: number;
  /** Lines for the result screen, e.g. "首次获得白金奖牌 +100 结晶" */
  rewardLines: string[];
}

/**
 * Applies a finished challenge to the save: best time (per difficulty & class),
 * clear counters, cascading medal rewards, and Master reforge cores. Pure: returns a new save.
 */
export function applyChallengeResult(
  save: SaveData,
  kind: ChallengeKind,
  classId: ClassId,
  seconds: number,
  today: string,
  difficulty: ChallengeDifficulty = 'standard',
): { save: SaveData; result: ChallengeResult } {
  const def = CHALLENGES[kind];
  const diffMeta = getChallengeDifficultyDef(difficulty);
  const secs = Math.max(0.1, Math.round(seconds * 10) / 10);

  const isMaster = difficulty === 'master';
  const prevStandardBestMap = kind === 'boss_rush' ? save.records.bossRushBest : save.records.trialBest;
  const prevMasterBestMap =
    kind === 'boss_rush'
      ? (save.records.bossRushMasterBest ?? {})
      : (save.records.timeTrialMasterBest ?? {});

  const activeBestMap = isMaster ? prevMasterBestMap : prevStandardBestMap;
  const previousBest = activeBestMap[classId] ?? null;
  const isNewBest = previousBest === null || secs < previousBest;

  const rewardLines: string[] = [];
  const gold = Math.round(def.clearReward.gold * diffMeta.rewardMult);
  let crystals = Math.round(def.clearReward.crystals * diffMeta.rewardMult);
  const reforgeCoreReward = diffMeta.bonusReforgeCores;
  rewardLines.push(
    `${isMaster ? '大师' : ''}通关奖励 +${gold} 金币、+${crystals} 结晶${
      reforgeCoreReward > 0 ? `、+${reforgeCoreReward} 重铸核心` : ''
    }`,
  );

  const medals = [...save.records.medals];
  const dailyPrefix = isMaster ? `${kind}_master_day_` : `${kind}_day_`;
  const dailyKey = `${dailyPrefix}${today}`;
  if (!medals.includes(dailyKey)) {
    const dailyBonus = Math.round(def.firstClearBonusCrystals * diffMeta.rewardMult);
    crystals += dailyBonus;
    rewardLines.push(`今日首次${isMaster ? '大师' : ''}通关 +${dailyBonus} 结晶`);
  }
  // Keep only today's daily marker for this kind+difficulty bucket so the list stays compact.
  const kept = medals.filter((m) => !m.startsWith(dailyPrefix));
  kept.push(dailyKey);

  if (isMaster) {
    const masterMedal = kind === 'boss_rush' ? 'boss_rush_master_clear' : 'time_trial_master_clear';
    if (!kept.includes(masterMedal)) {
      kept.push(masterMedal);
    }
  }

  let medal: MedalId | null = null;
  if (kind === 'time_trial') {
    medal = getTrialMedal(secs);
    // Reaching a faster tier cascades all lower uncollected medal rewards as well.
    const order: MedalId[] = ['bronze', 'silver', 'gold', 'platinum'];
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

  const nextBestValue = isNewBest ? secs : (previousBest ?? secs);
  const records: ChallengeRecords = {
    ...save.records,
    medals: kept,
    ...(isMaster
      ? kind === 'boss_rush'
        ? { bossRushMasterBest: { ...prevMasterBestMap, [classId]: nextBestValue } }
        : { timeTrialMasterBest: { ...prevMasterBestMap, [classId]: nextBestValue } }
      : kind === 'boss_rush'
        ? { bossRushBest: { ...prevStandardBestMap, [classId]: nextBestValue } }
        : { trialBest: { ...prevStandardBestMap, [classId]: nextBestValue } }),
  };

  const next: SaveData = {
    ...save,
    gold: save.gold + gold,
    abyssCrystals: save.abyssCrystals + crystals,
    reforgeCores: (save.reforgeCores ?? 0) + reforgeCoreReward,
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
      difficulty,
      classId,
      seconds: secs,
      isNewBest,
      previousBest,
      medal,
      goldReward: gold,
      crystalReward: crystals,
      reforgeCoreReward,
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
