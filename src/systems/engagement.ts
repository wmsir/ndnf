import type { ClassId, ComboRank } from '../types.ts';
import { getBrowserStorage } from './meta-save.ts';

export const ENGAGEMENT_STORAGE_KEY = 'abyss_covenant_v1:engagement';

// ----------------------------------------------------------------------------
// 1. Combo Fever Tiers (华丽度狂热)
// ----------------------------------------------------------------------------

export interface ComboFeverBonus {
  tier: 0 | 1 | 2 | 3 | 4;
  rank: ComboRank;
  label: string;
  shortLabel: string;
  color: string;
  atkSpeedPct: number;
  critRateBonus: number;
  moveSpeedPct: number;
  cdrSpeedPct: number;
  rewardMult: number;
}

const FEVER_TABLE: Record<ComboRank, ComboFeverBonus> = {
  F: {
    tier: 0,
    rank: 'F',
    label: '',
    shortLabel: '',
    color: '#6b7280',
    atkSpeedPct: 0,
    critRateBonus: 0,
    moveSpeedPct: 0,
    cdrSpeedPct: 0,
    rewardMult: 1,
  },
  D: {
    tier: 0,
    rank: 'D',
    label: '',
    shortLabel: '',
    color: '#9eb0c7',
    atkSpeedPct: 0,
    critRateBonus: 0,
    moveSpeedPct: 0,
    cdrSpeedPct: 0,
    rewardMult: 1,
  },
  C: {
    tier: 0,
    rank: 'C',
    label: '',
    shortLabel: '',
    color: '#52e088',
    atkSpeedPct: 0,
    critRateBonus: 0,
    moveSpeedPct: 0,
    cdrSpeedPct: 0,
    rewardMult: 1,
  },
  B: {
    tier: 0,
    rank: 'B',
    label: '',
    shortLabel: '',
    color: '#4fd2ff',
    atkSpeedPct: 0,
    critRateBonus: 0,
    moveSpeedPct: 0,
    cdrSpeedPct: 0,
    rewardMult: 1,
  },
  A: {
    tier: 1,
    rank: 'A',
    label: '战意渐燃',
    shortLabel: '攻速+4%',
    color: '#b46bff',
    atkSpeedPct: 0.04,
    critRateBonus: 0.02,
    moveSpeedPct: 0.02,
    cdrSpeedPct: 0.03,
    rewardMult: 1.04,
  },
  S: {
    tier: 2,
    rank: 'S',
    label: '破晓炽热',
    shortLabel: '攻速+8% · 暴击+5%',
    color: '#ff9d3b',
    atkSpeedPct: 0.08,
    critRateBonus: 0.05,
    moveSpeedPct: 0.04,
    cdrSpeedPct: 0.06,
    rewardMult: 1.08,
  },
  SS: {
    tier: 3,
    rank: 'SS',
    label: '裂隙狂潮',
    shortLabel: '攻速+12% · 暴击+8%',
    color: '#ff425e',
    atkSpeedPct: 0.12,
    critRateBonus: 0.08,
    moveSpeedPct: 0.07,
    cdrSpeedPct: 0.09,
    rewardMult: 1.16,
  },
  SSS: {
    tier: 4,
    rank: 'SSS',
    label: '无双狂热',
    shortLabel: '攻速+16% · 暴击+12% · 收益+25%',
    color: '#ffd24c',
    atkSpeedPct: 0.16,
    critRateBonus: 0.12,
    moveSpeedPct: 0.1,
    cdrSpeedPct: 0.12,
    rewardMult: 1.25,
  },
};

export function getComboFeverBonus(rank: ComboRank): ComboFeverBonus {
  return FEVER_TABLE[rank] ?? FEVER_TABLE.F;
}

const RANK_ORDER: ComboRank[] = ['F', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];

export function pickHigherComboRank(a: ComboRank, b: ComboRank): ComboRank {
  return RANK_ORDER.indexOf(a) >= RANK_ORDER.indexOf(b) ? a : b;
}

// ----------------------------------------------------------------------------
// 2. Class Mastery Lv.1 -> Lv.10 (职业精通)
// ----------------------------------------------------------------------------

export const MAX_MASTERY_LEVEL = 10;

/** Cumulative XP needed to reach each level (index 0 = Lv.1 = 0 XP, index 9 = Lv.10). */
export const MASTERY_XP_TABLE: readonly number[] = [
  0,     // Lv.1
  100,   // Lv.2
  260,   // Lv.3
  480,   // Lv.4
  780,   // Lv.5
  1160,  // Lv.6
  1640,  // Lv.7
  2220,  // Lv.8
  2920,  // Lv.9
  3760,  // Lv.10
];

export const MASTERY_TITLES: readonly string[] = [
  '初试锋芒',
  '破晓新锐',
  '裂隙猎手',
  '百战精锐',
  '暗域行者',
  '破防大师',
  '深渊支配者',
  '苍穹裁决',
  '传奇宗师',
  '不朽破晓',
];

export interface ClassMasteryInfo {
  classId: ClassId;
  level: number;
  title: string;
  xp: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  pct: number;
  isMax: boolean;
  flatAtk: number;
  flatHp: number;
  critRate: number;
}

export function getMasteryLevelFromXp(xp: number): number {
  const cleanXp = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  let level = 1;
  for (let i = 1; i < MASTERY_XP_TABLE.length; i++) {
    if (cleanXp >= MASTERY_XP_TABLE[i]) level = i + 1;
  }
  return Math.min(MAX_MASTERY_LEVEL, level);
}

export function getClassMasteryInfo(classId: ClassId, xp: number): ClassMasteryInfo {
  const cleanXp = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  const level = getMasteryLevelFromXp(cleanXp);
  const isMax = level >= MAX_MASTERY_LEVEL;
  const floorXp = MASTERY_XP_TABLE[level - 1] ?? 0;
  const nextXp = isMax ? floorXp : (MASTERY_XP_TABLE[level] ?? floorXp + 500);
  const span = Math.max(1, nextXp - floorXp);
  const xpIntoLevel = isMax ? span : Math.max(0, cleanXp - floorXp);
  const levelsAboveOne = Math.max(0, level - 1);

  return {
    classId,
    level,
    title: MASTERY_TITLES[level - 1] ?? MASTERY_TITLES[0],
    xp: cleanXp,
    xpIntoLevel,
    xpForNextLevel: span,
    pct: isMax ? 100 : Math.min(100, Math.round((xpIntoLevel / span) * 100)),
    isMax,
    flatAtk: levelsAboveOne * 2,
    flatHp: levelsAboveOne * 14,
    critRate: Number((levelsAboveOne * 0.008).toFixed(4)),
  };
}

// ----------------------------------------------------------------------------
// 3. Rolling Dynamic Bounties (破晓悬赏栏 · 3 Active Slots)
// ----------------------------------------------------------------------------

export type BountyMetric =
  | 'kills'
  | 'elites'
  | 'perfectDodges'
  | 'executes'
  | 'staggerBreaks'
  | 'multiKills'
  | 'chestsOpened'
  | 'highCombo'
  | 'bosses'
  | 'duos'
  | 'sRankRooms'
  | 'runsCleared';

export interface BountyDef {
  id: string;
  title: string;
  desc: string;
  icon: string;
  metric: BountyMetric;
  target: number;
  rewardGold: number;
  rewardCrystals: number;
  rewardShards: number;
}

export const BOUNTY_POOL: readonly BountyDef[] = [
  {
    id: 'bnt_kills_35',
    title: '裂隙清剿',
    desc: '累计击败 35 只深渊魔物',
    icon: '⚔️',
    metric: 'kills',
    target: 35,
    rewardGold: 220,
    rewardCrystals: 22,
    rewardShards: 4,
  },
  {
    id: 'bnt_dodge_4',
    title: '踏影瞬闪',
    desc: '累计触发 4 次极限闪避反击',
    icon: '⚡',
    metric: 'perfectDodges',
    target: 4,
    rewardGold: 180,
    rewardCrystals: 28,
    rewardShards: 5,
  },
  {
    id: 'bnt_exec_2',
    title: '绝命处决',
    desc: '对破防虚弱目标发动 2 次破防处决',
    icon: '☠️',
    metric: 'executes',
    target: 2,
    rewardGold: 240,
    rewardCrystals: 34,
    rewardShards: 6,
  },
  {
    id: 'bnt_stagger_4',
    title: '碎甲破防',
    desc: '累计击破 4 次精英或首领韧性条',
    icon: '💥',
    metric: 'staggerBreaks',
    target: 4,
    rewardGold: 200,
    rewardCrystals: 26,
    rewardShards: 5,
  },
  {
    id: 'bnt_multikill_3',
    title: '无双收割',
    desc: '累计达成 3 次三连斩及以上连杀',
    icon: '🔥',
    metric: 'multiKills',
    target: 3,
    rewardGold: 210,
    rewardCrystals: 28,
    rewardShards: 5,
  },
  {
    id: 'bnt_chest_2',
    title: '秘宝寻踪',
    desc: '在战斗房间击破 2 座封印秘宝箱',
    icon: '🧰',
    metric: 'chestsOpened',
    target: 2,
    rewardGold: 260,
    rewardCrystals: 30,
    rewardShards: 6,
  },
  {
    id: 'bnt_combo_35',
    title: '连招狂潮',
    desc: '单局达成 35 连击以上',
    icon: '🌪️',
    metric: 'highCombo',
    target: 35,
    rewardGold: 220,
    rewardCrystals: 30,
    rewardShards: 5,
  },
  {
    id: 'bnt_srank_3',
    title: '华丽战舞',
    desc: '累计在 3 个房间达到 S 级及以上华丽度',
    icon: '👑',
    metric: 'sRankRooms',
    target: 3,
    rewardGold: 240,
    rewardCrystals: 32,
    rewardShards: 6,
  },
  {
    id: 'bnt_elites_6',
    title: '猎杀精锐',
    desc: '累计击败 6 名精英魔物',
    icon: '🛡️',
    metric: 'elites',
    target: 6,
    rewardGold: 260,
    rewardCrystals: 32,
    rewardShards: 6,
  },
  {
    id: 'bnt_duo_1',
    title: '双生共鸣',
    desc: '在一局探索中缔结 1 项双生元素协同',
    icon: '✦',
    metric: 'duos',
    target: 1,
    rewardGold: 250,
    rewardCrystals: 35,
    rewardShards: 7,
  },
  {
    id: 'bnt_boss_2',
    title: '弑君讨伐',
    desc: '累计击败 2 名深渊领主首领',
    icon: '🐉',
    metric: 'bosses',
    target: 2,
    rewardGold: 320,
    rewardCrystals: 40,
    rewardShards: 8,
  },
  {
    id: 'bnt_clear_1',
    title: '破晓凯旋',
    desc: '成功完成 1 次安全撤离通关',
    icon: '🏆',
    metric: 'runsCleared',
    target: 1,
    rewardGold: 340,
    rewardCrystals: 42,
    rewardShards: 8,
  },
];

export const BOUNTY_MAP: Record<string, BountyDef> = Object.fromEntries(
  BOUNTY_POOL.map((b) => [b.id, b]),
);

export interface ActiveBountySlot {
  id: string;
  progress: number;
}

export interface EngagementState {
  version: 1;
  masteryXp: Record<ClassId, number>;
  activeBounties: ActiveBountySlot[];
  bountiesCompleted: number;
  nextPoolCursor: number;
}

export interface RunEngagementInput {
  classId: ClassId;
  cleared: boolean;
  kills: number;
  elitesKilled: number;
  bossesKilled: number;
  maxCombo: number;
  duosTriggered: number;
  perfectDodges: number;
  executes: number;
  staggerBreaks: number;
  multiKills: number;
  chestsOpened: number;
  sRankRooms: number;
  highestRank: ComboRank;
}

export interface RunMasterySettlement {
  xpGained: number;
  before: ClassMasteryInfo;
  after: ClassMasteryInfo;
  levelsGained: number;
  bonusCrystals: number;
  bonusShards: number;
  newlyCompletedBounties: BountyDef[];
}

export function createDefaultEngagementState(): EngagementState {
  return {
    version: 1,
    masteryXp: {
      berserker: 0,
      blademaster: 0,
      elementalist: 0,
      warden: 0,
      gunner: 0,
      assassin: 0,
      paladin: 0,
      brawler: 0,
      archer: 0,
      mecha: 0,
    },
    activeBounties: [
      { id: BOUNTY_POOL[0].id, progress: 0 },
      { id: BOUNTY_POOL[1].id, progress: 0 },
      { id: BOUNTY_POOL[2].id, progress: 0 },
    ],
    bountiesCompleted: 0,
    nextPoolCursor: 3,
  };
}

function refillBountySlots(state: EngagementState): EngagementState {
  const existing = new Set(state.activeBounties.map((b) => b.id));
  const nextSlots = state.activeBounties.filter((b) => Boolean(BOUNTY_MAP[b.id]));
  let cursor = state.nextPoolCursor % BOUNTY_POOL.length;
  let guard = 0;
  while (nextSlots.length < 3 && guard < BOUNTY_POOL.length * 2) {
    const candidate = BOUNTY_POOL[cursor % BOUNTY_POOL.length];
    cursor = (cursor + 1) % BOUNTY_POOL.length;
    guard++;
    if (!existing.has(candidate.id)) {
      existing.add(candidate.id);
      nextSlots.push({ id: candidate.id, progress: 0 });
    }
  }
  return {
    ...state,
    activeBounties: nextSlots,
    nextPoolCursor: cursor,
  };
}

export function loadEngagementState(): EngagementState {
  const fallback = createDefaultEngagementState();
  try {
    const raw = getBrowserStorage()?.getItem(ENGAGEMENT_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<EngagementState>;
    const merged: EngagementState = {
      version: 1,
      masteryXp: {
        berserker: Math.max(0, Math.floor(parsed.masteryXp?.berserker ?? 0)),
        blademaster: Math.max(0, Math.floor(parsed.masteryXp?.blademaster ?? 0)),
        elementalist: Math.max(0, Math.floor(parsed.masteryXp?.elementalist ?? 0)),
        warden: Math.max(0, Math.floor(parsed.masteryXp?.warden ?? 0)),
        gunner: Math.max(0, Math.floor(parsed.masteryXp?.gunner ?? 0)),
        assassin: Math.max(0, Math.floor(parsed.masteryXp?.assassin ?? 0)),
        paladin: Math.max(0, Math.floor(parsed.masteryXp?.paladin ?? 0)),
        brawler: Math.max(0, Math.floor(parsed.masteryXp?.brawler ?? 0)),
        archer: Math.max(0, Math.floor(parsed.masteryXp?.archer ?? 0)),
        mecha: Math.max(0, Math.floor(parsed.masteryXp?.mecha ?? 0)),
      },
      activeBounties: Array.isArray(parsed.activeBounties)
        ? parsed.activeBounties
            .filter(
              (s): s is ActiveBountySlot =>
                Boolean(s && typeof s.id === 'string' && BOUNTY_MAP[s.id]),
            )
            .slice(0, 3)
            .map((s) => ({
              id: s.id,
              progress: Math.max(0, Math.floor(Number(s.progress) || 0)),
            }))
        : fallback.activeBounties,
      bountiesCompleted: Math.max(0, Math.floor(parsed.bountiesCompleted ?? 0)),
      nextPoolCursor: Math.max(0, Math.floor(parsed.nextPoolCursor ?? 3)),
    };
    return refillBountySlots(merged);
  } catch {
    return fallback;
  }
}

export function saveEngagementState(state: EngagementState): void {
  try {
    getBrowserStorage()?.setItem(ENGAGEMENT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues cleanly
  }
}

export function computeRunMasteryXp(input: RunEngagementInput): number {
  const base =
    20 +
    input.kills * 3 +
    input.elitesKilled * 12 +
    input.bossesKilled * 45 +
    input.executes * 14 +
    input.perfectDodges * 8 +
    input.staggerBreaks * 6 +
    input.multiKills * 8 +
    input.chestsOpened * 12 +
    input.sRankRooms * 14 +
    (input.cleared ? 65 : 0);
  return Math.max(20, Math.round(base));
}

export function applyRunToEngagement(
  state: EngagementState,
  input: RunEngagementInput,
): { state: EngagementState; settlement: RunMasterySettlement } {
  const prevXp = state.masteryXp[input.classId] ?? 0;
  const before = getClassMasteryInfo(input.classId, prevXp);
  const xpGained = computeRunMasteryXp(input);
  const nextXp = prevXp + xpGained;
  const after = getClassMasteryInfo(input.classId, nextXp);
  const levelsGained = Math.max(0, after.level - before.level);
  const bonusCrystals = levelsGained * 25;
  const bonusShards = levelsGained * 8;

  const newlyCompletedBounties: BountyDef[] = [];
  const nextBounties = state.activeBounties.map((slot) => {
    const def = BOUNTY_MAP[slot.id];
    if (!def) return slot;
    const wasDone = slot.progress >= def.target;
    let nextProg = slot.progress;
    switch (def.metric) {
      case 'kills':
        nextProg += input.kills;
        break;
      case 'elites':
        nextProg += input.elitesKilled;
        break;
      case 'perfectDodges':
        nextProg += input.perfectDodges;
        break;
      case 'executes':
        nextProg += input.executes;
        break;
      case 'staggerBreaks':
        nextProg += input.staggerBreaks;
        break;
      case 'multiKills':
        nextProg += input.multiKills;
        break;
      case 'chestsOpened':
        nextProg += input.chestsOpened;
        break;
      case 'highCombo':
        nextProg = Math.max(nextProg, input.maxCombo);
        break;
      case 'bosses':
        nextProg += input.bossesKilled;
        break;
      case 'duos':
        nextProg += input.duosTriggered;
        break;
      case 'sRankRooms':
        nextProg += input.sRankRooms;
        break;
      case 'runsCleared':
        if (input.cleared) nextProg += 1;
        break;
    }
    const clamped = Math.min(def.target, nextProg);
    if (!wasDone && clamped >= def.target) {
      newlyCompletedBounties.push(def);
    }
    return { ...slot, progress: clamped };
  });

  const nextState = refillBountySlots({
    ...state,
    masteryXp: {
      ...state.masteryXp,
      [input.classId]: nextXp,
    },
    activeBounties: nextBounties,
  });

  return {
    state: nextState,
    settlement: {
      xpGained,
      before,
      after,
      levelsGained,
      bonusCrystals,
      bonusShards,
      newlyCompletedBounties,
    },
  };
}

export function claimBountySlot(
  state: EngagementState,
  bountyId: string,
): {
  state: EngagementState;
  claimed: BountyDef | null;
  replacement: BountyDef | null;
} {
  const idx = state.activeBounties.findIndex((b) => b.id === bountyId);
  if (idx < 0) return { state, claimed: null, replacement: null };
  const slot = state.activeBounties[idx];
  const def = BOUNTY_MAP[slot.id];
  if (!def || slot.progress < def.target) {
    return { state, claimed: null, replacement: null };
  }

  const remaining = state.activeBounties.filter((b) => b.id !== bountyId);
  const existingIds = new Set([...remaining.map((b) => b.id), bountyId]);
  let cursor = state.nextPoolCursor % BOUNTY_POOL.length;
  let picked: BountyDef | null = null;
  for (let i = 0; i < BOUNTY_POOL.length; i++) {
    const cand = BOUNTY_POOL[(cursor + i) % BOUNTY_POOL.length];
    if (!existingIds.has(cand.id)) {
      picked = cand;
      cursor = (cursor + i + 1) % BOUNTY_POOL.length;
      break;
    }
  }
  const nextSlots = [...remaining];
  if (picked) {
    nextSlots.splice(idx, 0, { id: picked.id, progress: 0 });
  }
  const nextState = refillBountySlots({
    ...state,
    activeBounties: nextSlots,
    bountiesCompleted: state.bountiesCompleted + 1,
    nextPoolCursor: cursor,
  });
  return { state: nextState, claimed: def, replacement: picked };
}

export interface RunHighlightItem {
  icon: string;
  label: string;
  value: string;
  accent?: string;
}

export function buildRunHighlights(input: RunEngagementInput): RunHighlightItem[] {
  const items: RunHighlightItem[] = [
    {
      icon: '🔥',
      label: '最高华丽度',
      value: `${input.highestRank} · ${input.maxCombo}连击`,
      accent: getComboFeverBonus(input.highestRank).color,
    },
    {
      icon: '☠️',
      label: '破防处决',
      value: `${input.executes} 次`,
      accent: input.executes > 0 ? '#ffd24c' : '#9eb0c7',
    },
    {
      icon: '⚡',
      label: '极限闪避',
      value: `${input.perfectDodges} 次`,
      accent: input.perfectDodges > 0 ? '#66f0ff' : '#9eb0c7',
    },
    {
      icon: '🧰',
      label: '封印秘宝',
      value: `${input.chestsOpened} 座`,
      accent: input.chestsOpened > 0 ? '#d8a6ff' : '#9eb0c7',
    },
  ];
  return items;
}

export function buildNextGoalNudge(
  state: EngagementState,
  classId: ClassId,
  className: string,
): string {
  const claimable = state.activeBounties.find((s) => {
    const d = BOUNTY_MAP[s.id];
    return Boolean(d && s.progress >= d.target);
  });
  if (claimable) {
    const def = BOUNTY_MAP[claimable.id];
    return `🎯 悬赏「${def.title}」已达成！回营地可立即领取 +${def.rewardCrystals} 💎 +${def.rewardShards} 残片！`;
  }

  const info = getClassMasteryInfo(classId, state.masteryXp[classId] ?? 0);
  if (!info.isMax) {
    const rem = Math.max(1, info.xpForNextLevel - info.xpIntoLevel);
    return `✨ 距离【${className} 精通 Lv.${info.level + 1}】仅差 ${rem} 经验（升级永久 +2 攻 +14 血，并赠 25 💎 + 8 残片）`;
  }

  const nearest = state.activeBounties
    .map((s) => ({ slot: s, def: BOUNTY_MAP[s.id] }))
    .filter((x) => Boolean(x.def))
    .sort((a, b) => b.slot.progress / b.def.target - a.slot.progress / a.def.target)[0];
  if (nearest) {
    return `🎯 下一步悬赏：「${nearest.def.title}」(${nearest.slot.progress}/${nearest.def.target}) → 奖 +${nearest.def.rewardCrystals} 💎`;
  }
  return '⚔️ 尝试切换武器核心蜕变或点亮契约热度，冲击更高无尽层数！';
}
