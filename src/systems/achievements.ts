import type { AchievementDef, ClassId, SaveData } from '../types.ts';

// ============================================================================
// 38 Achievements (23 Core + 6 v2.0 Iron Assault / 5-Act / 10-Hero + 9 v3.0.0)
// ============================================================================

export const V2_ACHIEVEMENT_MEDALS = {
  contraFlawless: 'contra_flawless',
  campaign5ActClear: 'campaign_5act_clear',
  heroUsedPrefix: 'hero_used_',
} as const;

export const V3_ACHIEVEMENT_MEDALS = {
  assaultHardcoreClear: 'contra_hardcore_clear',
  assaultArcade5Clear: 'contra_arcade_5_clear',
  heroTrialF5: 'hero_trial_f5',
  heroTrialMasterPrefix: 'hero_trial_master_',
  endlessMutator5: 'endless_mutator_5',
  cursedRelicClear: 'cursed_relic_clear',
  coopClear: 'coop_clear',
  bossRushMasterClear: 'boss_rush_master_clear',
  timeTrialMasterClear: 'time_trial_master_clear',
} as const;

const ALL_CLASS_IDS: readonly ClassId[] = [
  'berserker',
  'blademaster',
  'elementalist',
  'warden',
  'gunner',
  'assassin',
  'paladin',
  'brawler',
  'archer',
  'mecha',
];

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'ach_first_blood',
    name: '初入深渊',
    desc: '累计击杀 25 名深渊魔物。',
    icon: '⚔️',
    rewardCrystals: 15,
    target: 25,
    statKey: 'totalKills',
  },
  {
    id: 'ach_slayer_200',
    name: '深渊清道夫',
    desc: '累计击杀 200 名深渊魔物。',
    icon: '💀',
    rewardCrystals: 35,
    target: 200,
    statKey: 'totalKills',
  },
  {
    id: 'ach_elite_hunter',
    name: '精英猎手',
    desc: '累计击杀 10 名精英敌人。',
    icon: '🩸',
    rewardCrystals: 25,
    target: 10,
    statKey: 'elitesKilled',
  },
  {
    id: 'ach_boss_slayer',
    name: '领主终结者',
    desc: '累计击败 3 次关底 Boss。',
    icon: '👑',
    rewardCrystals: 40,
    target: 3,
    statKey: 'bossesKilled',
  },
  {
    id: 'ach_pillar_breaker',
    name: '狂宴征服者',
    desc: '累计击碎并通关 3 座裂隙魔碑。',
    icon: '🔮',
    rewardCrystals: 30,
    target: 3,
    statKey: 'pillarsCleared',
  },
  {
    id: 'ach_goblin_snatcher',
    name: '财宝截击',
    desc: '累计击杀 2 只逃跑的贪婪秘匣妖。',
    icon: '💰',
    rewardCrystals: 35,
    target: 2,
    statKey: 'treasureGoblinsKilled',
  },
  {
    id: 'ach_forge_7',
    name: '灵光初现',
    desc: '在破晓铁匠炉将任意装备强化至 +7 或以上。',
    icon: '🔨',
    rewardCrystals: 30,
    target: 7,
    statKey: 'maxEnhanceReached',
  },
  {
    id: 'ach_boon_collector',
    name: '众神眷顾',
    desc: '累计获得 20 次元素祝福。',
    icon: '✨',
    rewardCrystals: 25,
    target: 20,
    statKey: 'boonsCollectedTotal',
  },
  {
    id: 'ach_duo_master',
    name: '双神共鸣',
    desc: '累计激活 3 次跨元素双神协同祝福。',
    icon: '⚡',
    rewardCrystals: 45,
    target: 3,
    statKey: 'duosTriggeredTotal',
  },
  {
    id: 'ach_combo_sss',
    name: '极致连斩',
    desc: '单次连击数达到 60 连击以上。',
    icon: '🔥',
    rewardCrystals: 40,
    target: 60,
    statKey: 'highestCombo',
  },
  {
    id: 'ach_first_clear',
    name: '破晓之光',
    desc: '首次通关一整张深渊星图。',
    icon: '🌅',
    rewardCrystals: 30,
    target: 1,
    statKey: 'runsCleared',
  },
  {
    id: 'ach_clear_10',
    name: '深渊常客',
    desc: '累计通关 10 张深渊星图。',
    icon: '🗺️',
    rewardCrystals: 60,
    target: 10,
    statKey: 'runsCleared',
  },
  {
    id: 'ach_endless_10',
    name: '无尽回廊',
    desc: '无尽深渊抵达第 10 层。',
    icon: '🌀',
    rewardCrystals: 45,
    target: 10,
    statKey: 'endlessBestDepth',
  },
  {
    id: 'ach_daily_5',
    name: '日日精进',
    desc: '累计 5 天通关每日深渊挑战。',
    icon: '📅',
    rewardCrystals: 40,
    target: 5,
    statKey: 'dailyClearsTotal',
  },
  {
    id: 'ach_boss_rush_1',
    name: '王座踏破',
    desc: '通关一次首领连战。',
    icon: '👑',
    rewardCrystals: 35,
    target: 1,
    statKey: 'bossRushClears',
  },
  {
    id: 'ach_boss_rush_5',
    name: '弑王者',
    desc: '累计通关 5 次首领连战。',
    icon: '🗡️',
    rewardCrystals: 60,
    target: 5,
    statKey: 'bossRushClears',
  },
  {
    id: 'ach_trial_3',
    name: '疾风竞速',
    desc: '累计完成 3 次深渊竞速。',
    icon: '⏱️',
    rewardCrystals: 30,
    target: 3,
    statKey: 'trialClears',
  },
  {
    id: 'ach_streak_7',
    name: '风雨无阻',
    desc: '连续 7 天领取每日补给。',
    icon: '🎁',
    rewardCrystals: 50,
    target: 7,
    statKey: 'bestLoginStreak',
  },
  {
    id: 'ach_covenant_4',
    name: '立契者',
    desc: '在深渊契约热度 4 以上打通深渊全幕。',
    icon: '📜',
    rewardCrystals: 40,
    target: 4,
    statKey: 'bestCovenantHeat',
  },
  {
    id: 'ach_covenant_10',
    name: '深渊之主',
    desc: '在深渊契约热度 10 以上打通深渊全幕。',
    icon: '🔥',
    rewardCrystals: 80,
    target: 10,
    statKey: 'bestCovenantHeat',
  },
  {
    id: 'ach_events_10',
    name: '见多识广',
    desc: '处理 10 次未知事件。',
    icon: '❓',
    rewardCrystals: 25,
    target: 10,
    statKey: 'eventsResolved',
  },
  {
    id: 'ach_affix_30',
    name: '词缀克星',
    desc: '击败 30 只带词缀的精英。',
    icon: '★',
    rewardCrystals: 35,
    target: 30,
    statKey: 'affixElitesKilled',
  },
  {
    id: 'ach_weekly_1',
    name: '周赛选手',
    desc: '完成一次每周种子挑战。',
    icon: '🗓️',
    rewardCrystals: 30,
    target: 1,
    statKey: 'weeklyClears',
  },

  // ---------------- v2.0.0: Iron Assault, 5-Act Campaign & 10-Hero Roster ----------------
  {
    id: 'ach_contra_stage1',
    name: '丛林突袭先锋',
    desc: '在铁壁突袭模式中打通第 1 关「丛林突袭」。',
    icon: '🎯',
    rewardCrystals: 35,
    target: 1,
    statKey: 'runsCleared',
  },
  {
    id: 'ach_contra_all5',
    name: '钢铁防线征服者',
    desc: '打通铁壁突袭模式前 5 大先锋要塞关卡。',
    icon: '🏆',
    rewardCrystals: 80,
    target: 5,
    statKey: 'runsCleared',
  },
  {
    id: 'ach_contra_flawless',
    name: '一命通关大师',
    desc: '在铁壁突袭模式中以满 3 命无阵亡完美通关任意关卡。',
    icon: '🛡️',
    rewardCrystals: 60,
    target: 1,
    statKey: 'runsCleared',
  },
  {
    id: 'ach_campaign_5act',
    name: '五幕破晓征服者',
    desc: '完成完整五幕深渊主线征程并击败深渊王座终焉魔君。',
    icon: '👑',
    rewardCrystals: 70,
    target: 1,
    statKey: 'runsCleared',
  },
  {
    id: 'ach_roster_5_heroes',
    name: '群星集结',
    desc: '使用 5 位不同职业完成过征程、挑战或铁壁突袭关卡。',
    icon: '🌟',
    rewardCrystals: 45,
    target: 5,
    statKey: 'runsStarted',
  },
  {
    id: 'ach_roster_10_heroes',
    name: '十英全精通',
    desc: '使用全部 10 位职业完成过征程、挑战或铁壁突袭关卡。',
    icon: '⚔️',
    rewardCrystals: 100,
    target: 10,
    statKey: 'runsStarted',
  },

  // ---------------- v3.0.0: 99-Stage Iron Assault, Hero Trials, Mutators & Co-op ----------------
  {
    id: 'ach_assault_stage10',
    name: '幽影突破者',
    desc: '在铁壁突袭模式中突破第 10 关，攻克第一战区全部防线。',
    icon: '🎯',
    rewardCrystals: 55,
    target: 10,
    statKey: 'runsCleared',
  },
  {
    id: 'ach_assault_stage50',
    name: '半百要塞征服者',
    desc: '在铁壁突袭模式中突破第 50 关，跨越五大机械战区。',
    icon: '🏆',
    rewardCrystals: 100,
    target: 50,
    statKey: 'runsCleared',
  },
  {
    id: 'ach_assault_stage99',
    name: '铁壁终焉主宰',
    desc: '征服铁壁突袭全部 99 关，击毁苍穹轨道炮舰·终焉Ω。',
    icon: '👑',
    rewardCrystals: 200,
    target: 99,
    statKey: 'runsCleared',
  },
  {
    id: 'ach_assault_hardcore',
    name: '一命硬核传奇',
    desc: '在铁壁突袭「一命硬核」子模式中通关任意关卡。',
    icon: '🛡️',
    rewardCrystals: 75,
    target: 1,
    statKey: 'runsCleared',
  },
  {
    id: 'ach_assault_arcade5',
    name: '街机五连斩',
    desc: '在铁壁突袭「街机五连关」子模式中连续打通 5 关。',
    icon: '🔥',
    rewardCrystals: 90,
    target: 5,
    statKey: 'runsCleared',
  },
  {
    id: 'ach_hero_trial_f5',
    name: '职业试炼宗师',
    desc: '使用任意职业通关职业试炼塔第 5 层极限宿敌试炼。',
    icon: '🌟',
    rewardCrystals: 85,
    target: 5,
    statKey: 'runsCleared',
  },
  {
    id: 'ach_endless_mutator_5',
    name: '异变深渊行者',
    desc: '在启用无尽异变词条的情况下突破无尽深渊第 5 层。',
    icon: '🌀',
    rewardCrystals: 70,
    target: 5,
    statKey: 'endlessBestDepth',
  },
  {
    id: 'ach_cursed_relic_clear',
    name: '诅咒圣物驾驭者',
    desc: '携带至少一件诅咒圣物完成一整场深渊远征通关。',
    icon: '❖',
    rewardCrystals: 80,
    target: 1,
    statKey: 'runsCleared',
  },
  {
    id: 'ach_coop_clear',
    name: '并肩破晓',
    desc: '与 AI 搭档或本地双人伙伴协作完成任意关卡或征程通关。',
    icon: '⚔️',
    rewardCrystals: 65,
    target: 1,
    statKey: 'runsCleared',
  },
];

export const ACHIEVEMENT_MAP: Record<string, AchievementDef> = Object.fromEntries(
  ACHIEVEMENTS.map((a) => [a.id, a]),
);

/** Returns the highest Iron Assault stage cleared (0..99) from scores, unlocks, or medals. */
export function getHighestAssaultStageCleared(save: SaveData): number {
  let highest = Math.max(0, (save.records.contraUnlockedStage ?? 1) - 1);
  const scores = save.records.contraBestScores ?? {};
  for (const [k, v] of Object.entries(scores)) {
    const idx = Number(k);
    if (Number.isFinite(idx) && idx > 0 && (Number(v) || 0) > 0 && idx > highest) {
      highest = idx;
    }
  }
  for (const m of save.records.medals ?? []) {
    if (m.startsWith('contra_clear_')) {
      const idx = Number(m.slice('contra_clear_'.length));
      if (Number.isFinite(idx) && idx > highest) highest = idx;
    }
  }
  return Math.min(99, highest);
}

/** Counts distinct hero classes recorded across challenge bests, hero trials & roster medals. */
export function countRosterHeroesCleared(save: SaveData): number {
  const seen = new Set<ClassId>();
  const classSet = new Set<string>(ALL_CLASS_IDS);

  for (const cid of Object.keys(save.records.bossRushBest ?? {})) {
    if (classSet.has(cid)) seen.add(cid as ClassId);
  }
  for (const cid of Object.keys(save.records.trialBest ?? {})) {
    if (classSet.has(cid)) seen.add(cid as ClassId);
  }
  for (const cid of Object.keys(save.records.bossRushMasterBest ?? {})) {
    if (classSet.has(cid)) seen.add(cid as ClassId);
  }
  for (const cid of Object.keys(save.records.timeTrialMasterBest ?? {})) {
    if (classSet.has(cid)) seen.add(cid as ClassId);
  }
  for (const [cid, floor] of Object.entries(save.records.heroTrialMaxFloor ?? {})) {
    if (classSet.has(cid) && (Number(floor) || 0) >= 1) seen.add(cid as ClassId);
  }
  for (const m of save.records.medals ?? []) {
    if (m.startsWith(V2_ACHIEVEMENT_MEDALS.heroUsedPrefix)) {
      const cid = m.slice(V2_ACHIEVEMENT_MEDALS.heroUsedPrefix.length);
      if (classSet.has(cid)) seen.add(cid as ClassId);
    }
  }
  return seen.size;
}

const CUSTOM_ACHIEVEMENT_EVALUATORS: Record<string, (save: SaveData) => number> = {
  ach_contra_stage1: (save) => {
    const unlocked = save.records.contraUnlockedStage ?? 1;
    const s1 = save.records.contraBestScores?.[1] ?? 0;
    return unlocked >= 2 || s1 > 0 || save.records.medals.includes('contra_clear_1') ? 1 : 0;
  },
  ach_contra_all5: (save) => {
    const scores = save.records.contraBestScores ?? {};
    let cleared = 0;
    for (let i = 1; i <= 5; i++) {
      if ((scores[i] ?? 0) > 0 || save.records.medals.includes(`contra_clear_${i}`)) {
        cleared += 1;
      }
    }
    return cleared;
  },
  ach_contra_flawless: (save) =>
    save.records.medals.includes(V2_ACHIEVEMENT_MEDALS.contraFlawless) ? 1 : 0,
  ach_campaign_5act: (save) =>
    save.records.medals.includes(V2_ACHIEVEMENT_MEDALS.campaign5ActClear) ||
    (save.stats.runsCleared >= 1 && save.stats.bossesKilled >= 5)
      ? 1
      : 0,
  ach_roster_5_heroes: (save) => countRosterHeroesCleared(save),
  ach_roster_10_heroes: (save) => countRosterHeroesCleared(save),

  // v3.0.0 custom evaluators
  ach_assault_stage10: (save) => getHighestAssaultStageCleared(save),
  ach_assault_stage50: (save) => getHighestAssaultStageCleared(save),
  ach_assault_stage99: (save) => getHighestAssaultStageCleared(save),
  ach_assault_hardcore: (save) =>
    (save.records.contraHardcoreClears?.length ?? 0) > 0 ||
    save.records.medals.includes(V3_ACHIEVEMENT_MEDALS.assaultHardcoreClear)
      ? 1
      : 0,
  ach_assault_arcade5: (save) =>
    Math.max(
      save.records.contraArcadeBestStage ?? 0,
      save.records.medals.includes(V3_ACHIEVEMENT_MEDALS.assaultArcade5Clear) ? 5 : 0,
    ),
  ach_hero_trial_f5: (save) => {
    const floorVals = Object.values(save.records.heroTrialMaxFloor ?? {}).map((v) => Number(v) || 0);
    return Math.max(
      0,
      ...floorVals,
      save.records.medals.includes(V3_ACHIEVEMENT_MEDALS.heroTrialF5) ? 5 : 0,
    );
  },
  ach_endless_mutator_5: (save) =>
    Math.max(
      save.records.endlessBestMutatorDepth ?? 0,
      save.records.medals.includes(V3_ACHIEVEMENT_MEDALS.endlessMutator5) ? 5 : 0,
    ),
  ach_cursed_relic_clear: (save) =>
    save.records.medals.includes(V3_ACHIEVEMENT_MEDALS.cursedRelicClear) ? 1 : 0,
  ach_coop_clear: (save) =>
    save.records.medals.includes(V3_ACHIEVEMENT_MEDALS.coopClear) ? 1 : 0,
};

function getAchievementCurrentValue(save: SaveData, ach: AchievementDef): number {
  const custom = CUSTOM_ACHIEVEMENT_EVALUATORS[ach.id];
  if (custom) return custom(save);
  return save.stats[ach.statKey] ?? 0;
}

/** Idempotently records a v2.0/v3.0 achievement medal (e.g. `contra_flawless`, `coop_clear`). */
export function recordAchievementMedal(save: SaveData, medal: string): SaveData {
  if (!medal || save.records.medals.includes(medal)) return save;
  return {
    ...save,
    records: {
      ...save.records,
      medals: [...save.records.medals, medal],
    },
  };
}

/** Idempotently records that the player completed a run/stage with a given hero for 10-hero roster milestones. */
export function recordHeroRosterProgress(save: SaveData, classId: ClassId): SaveData {
  return recordAchievementMedal(save, `${V2_ACHIEVEMENT_MEDALS.heroUsedPrefix}${classId}`);
}

export function evaluateAchievements(save: SaveData): {
  save: SaveData;
  newlyUnlocked: AchievementDef[];
} {
  const unlockedSet = new Set(save.unlockedAchievements);
  const newlyUnlocked: AchievementDef[] = [];

  for (const ach of ACHIEVEMENTS) {
    if (unlockedSet.has(ach.id)) continue;
    const val = getAchievementCurrentValue(save, ach);
    if (val >= ach.target) {
      unlockedSet.add(ach.id);
      newlyUnlocked.push(ach);
    }
  }

  if (newlyUnlocked.length === 0) {
    return { save, newlyUnlocked };
  }

  return {
    newlyUnlocked,
    save: {
      ...save,
      unlockedAchievements: Array.from(unlockedSet),
    },
  };
}

export function claimAchievementReward(
  save: SaveData,
  achievementId: string,
): {
  save: SaveData;
  claimed: boolean;
  crystalsGained: number;
} {
  const evaluated = evaluateAchievements(save).save;
  const def = ACHIEVEMENT_MAP[achievementId];
  if (!def) {
    return { save: evaluated, claimed: false, crystalsGained: 0 };
  }
  if (!evaluated.unlockedAchievements.includes(achievementId)) {
    return { save: evaluated, claimed: false, crystalsGained: 0 };
  }
  if (evaluated.claimedAchievements.includes(achievementId)) {
    return { save: evaluated, claimed: false, crystalsGained: 0 };
  }

  return {
    claimed: true,
    crystalsGained: def.rewardCrystals,
    save: {
      ...evaluated,
      abyssCrystals: evaluated.abyssCrystals + def.rewardCrystals,
      claimedAchievements: [...evaluated.claimedAchievements, achievementId],
    },
  };
}

export function claimAllAchievements(save: SaveData): {
  save: SaveData;
  totalCrystalsGained: number;
  claimedIds: string[];
} {
  let current = evaluateAchievements(save).save;
  let totalCrystalsGained = 0;
  const claimedIds: string[] = [];

  for (const ach of ACHIEVEMENTS) {
    const res = claimAchievementReward(current, ach.id);
    if (res.claimed) {
      current = res.save;
      totalCrystalsGained += res.crystalsGained;
      claimedIds.push(ach.id);
    }
  }

  return {
    save: current,
    totalCrystalsGained,
    claimedIds,
  };
}

export interface AchievementView {
  def: AchievementDef;
  current: number;
  unlocked: boolean;
  claimed: boolean;
}

export function getAchievementProgress(save: SaveData): AchievementView[] {
  const unlockedSet = new Set(save.unlockedAchievements);
  const claimedSet = new Set(save.claimedAchievements);

  return ACHIEVEMENTS.map((def) => {
    const current = getAchievementCurrentValue(save, def);
    const unlocked = unlockedSet.has(def.id) || current >= def.target;
    const claimed = claimedSet.has(def.id);
    return { def, current, unlocked, claimed };
  });
}
