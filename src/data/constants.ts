import type {
  BoonCombatMods,
  ComboRank,
  DifficultyDef,
  DifficultyId,
  ElementTag,
  Rarity,
  SetId,
} from '../types.ts';

declare const __APP_VERSION__: string | undefined;

export const APP_VERSION: string =
  typeof __APP_VERSION__ === 'string' && __APP_VERSION__.length > 0 ? __APP_VERSION__ : '3.2.0';

// ----------------------------------------------------------------------------
// 2.5D Belt-Scroller Stage & Physics Constants
// ----------------------------------------------------------------------------

export const STAGE_W = 1280;
export const STAGE_H = 720;
export const WORLD_ROOM_W = 1920;
export const CONTRA_STAGE_W = 5400;
export const FLOOR_MIN_Y = 468;
export const FLOOR_MAX_Y = 642;
export const ROOM_LEFT_PAD = 72;
export const ROOM_RIGHT_PAD = 72;
export const GRAVITY = 1950;
export const FIXED_DT = 1 / 60;

// Distance-driven walk / dash animation cadence
export const WALK_CADENCE_PX = 64;
export const DASH_CADENCE_PX = 96;
export const COMBO_DECAY_SEC = 3.4;

// Pool caps for deterministic 60fps performance
export const MAX_PARTICLES = 240;
export const MAX_DECALS = 36;
export const MAX_AFTERIMAGES = 24;
export const MAX_FLOATING_TEXTS = 44;
export const MAX_VFX_EVENTS = 64;

// ----------------------------------------------------------------------------
// Persistence & Progression Constants
// ----------------------------------------------------------------------------

export const SAVE_STORAGE_KEY = 'abyss_covenant_v1';
export const SAVE_VERSION = 2;
export const MAX_INVENTORY_SIZE = 60;
export const ACT_COUNT = 5;
/** Last act of the campaign; use `isFinalAct` instead of hard-coded `act >= 3` comparisons. */
export const FINAL_ACT = ACT_COUNT;
export function isFinalAct(act: number, endlessDepth = 0): boolean {
  return act >= FINAL_ACT || endlessDepth > 0;
}
export const LAYERS_PER_ACT = 6;
export const CONTRA_STAGE_COUNT = 99;
export const HERO_TRIAL_FLOORS = 5;

export const EXTRACT_CONFIG = {
  descendMultiplier: 2.2,
  endlessHpScalePerDepth: 0.38,
  endlessAtkScalePerDepth: 0.26,
  baseReviveCoins: 2,
  /** Cap for the compounding extraction multiplier so endless dives cannot break the economy */
  maxMultiplier: 12,
} as const;

// ----------------------------------------------------------------------------
// Difficulties
// ----------------------------------------------------------------------------

export const DIFFICULTIES: Record<DifficultyId, DifficultyDef> = {
  normal: {
    id: 'normal',
    name: '晨曦',
    badge: '初探',
    hpMult: 1.0,
    atkMult: 0.85,
    aggroMult: 0.9,
    epicChance: 0.18,
    goldMult: 1.0,
    crystalMult: 1.0,
    color: '#6ec8ff',
  },
  expert: {
    id: 'expert',
    name: '暮色',
    badge: '进阶',
    hpMult: 1.32,
    atkMult: 1.22,
    aggroMult: 1.12,
    epicChance: 0.32,
    goldMult: 1.25,
    crystalMult: 1.25,
    color: '#52e088',
  },
  master: {
    id: 'master',
    name: '永夜',
    badge: '高危',
    hpMult: 1.72,
    atkMult: 1.62,
    aggroMult: 1.34,
    epicChance: 0.5,
    goldMult: 1.55,
    crystalMult: 1.6,
    color: '#ff9640',
  },
  king: {
    id: 'king',
    name: '深渊',
    badge: '绝境',
    hpMult: 2.55,
    atkMult: 2.52,
    aggroMult: 1.66,
    epicChance: 0.75,
    goldMult: 2.0,
    crystalMult: 2.2,
    color: '#ff4256',
  },
};

// ----------------------------------------------------------------------------
// Elements, Rarities, Sets & Forge Config
// ----------------------------------------------------------------------------

export const ELEMENT_META: Record<
  ElementTag,
  { name: string; en: string; color: string; glow: string; icon: string }
> = {
  blood: {
    name: '猩红血气',
    en: 'Blood',
    color: '#ff3b56',
    glow: 'rgba(255, 59, 86, 0.45)',
    icon: '🩸',
  },
  thunder: {
    name: '苍穹雷霆',
    en: 'Thunder',
    color: '#4fd2ff',
    glow: 'rgba(79, 210, 255, 0.45)',
    icon: '⚡',
  },
  frost: {
    name: '极寒冰霜',
    en: 'Frost',
    color: '#8ce9ff',
    glow: 'rgba(140, 233, 255, 0.45)',
    icon: '❄️',
  },
  void: {
    name: '深渊虚空',
    en: 'Void',
    color: '#b46bff',
    glow: 'rgba(180, 107, 255, 0.45)',
    icon: '❖',
  },
};

export const RARITY_META: Record<
  Rarity,
  {
    name: string;
    color: string;
    bg: string;
    affixCount: number;
    salvageSouls: number;
    sellGold: number;
  }
> = {
  common: {
    name: '凡铁',
    color: '#c8cdd6',
    bg: 'rgba(200,205,214,0.12)',
    affixCount: 0,
    salvageSouls: 2,
    sellGold: 35,
  },
  rare: {
    name: '精良',
    color: '#5ec8ff',
    bg: 'rgba(94,200,255,0.14)',
    affixCount: 1,
    salvageSouls: 6,
    sellGold: 85,
  },
  unique: {
    name: '圣遗',
    color: '#ff66d9',
    bg: 'rgba(255,102,217,0.16)',
    affixCount: 2,
    salvageSouls: 15,
    sellGold: 180,
  },
  epic: {
    name: '秘典',
    color: '#ffb038',
    bg: 'rgba(255,176,56,0.18)',
    affixCount: 3,
    salvageSouls: 35,
    sellGold: 360,
  },
  mythic: {
    name: '太初',
    color: '#ff425e',
    bg: 'rgba(255,66,94,0.22)',
    affixCount: 4,
    salvageSouls: 80,
    sellGold: 720,
  },
};

export const SET_META: Record<SetId, { name: string; color: string }> = {
  mazhan: { name: '战魂不灭', color: '#ff9d3b' },
  youhun: { name: '夜魇幽影', color: '#b46bff' },
  tianyu: { name: '天穹灾厄', color: '#4fd2ff' },
  xinghe: { name: '星火枪骑', color: '#ff9a3c' },
  shenghui: { name: '圣辉壁垒', color: '#ffe066' },
  yingsha: { name: '影煞绝命', color: '#c066ff' },
  ronghe: { name: '熔核破军', color: '#ff4757' },
};

export const FORGE_CONFIG = {
  maxLevel: 12,
  pityMax: 4,
  // Success probability when attempting level i -> i+1 (index = current level 0..11)
  successRates: [
    1.0, 1.0, 1.0, 1.0, // +0->+4: 100%
    0.85, 0.72, 0.6, 0.5, // +4->+8
    0.42, 0.34, 0.26, 0.2, // +8->+12
  ],
  goldCosts: [
    80, 120, 180, 260,
    380, 520, 720, 960,
    1300, 1750, 2300, 3000,
  ],
  crystalCosts: [
    0, 0, 1, 2,
    3, 5, 8, 12,
    16, 22, 30, 40,
  ],
  soulCosts: [
    0, 0, 0, 0,
    2, 4, 6, 10,
    14, 20, 28, 38,
  ],
  atkBonusPerLevel: 0.11, // +11% weapon baseAtk per enhance level (compounded smoothly)
  hpBonusPerLevel: 0.09,
  auraColors: {
    0: 'transparent',
    7: '#4fd2ff',
    10: '#ffd24c',
    12: '#ff3658',
  },
} as const;

export const COMBO_RANK_THRESHOLDS: Array<{ rank: ComboRank; minScore: number; color: string }> = [
  { rank: 'SSS', minScore: 65, color: '#ff425e' },
  { rank: 'SS', minScore: 46, color: '#ffb038' },
  { rank: 'S', minScore: 30, color: '#ffd95e' },
  { rank: 'A', minScore: 18, color: '#b46bff' },
  { rank: 'B', minScore: 10, color: '#4fd2ff' },
  { rank: 'C', minScore: 5, color: '#52e088' },
  { rank: 'D', minScore: 2, color: '#9eb0c7' },
  { rank: 'F', minScore: 0, color: '#6b7280' },
];

export function createDefaultBoonMods(): BoonCombatMods {
  return {
    atkPct: 0,
    critRateBonus: 0,
    critDmgBonus: 0,
    skillDmgPct: 0,
    atkSpeedPct: 0,
    moveSpeedPct: 0,
    cdrPct: 0,
    maxHpBonus: 0,
    maxMpBonus: 0,
    mpRegenPerSec: 1.5,
    dmgReductionPct: 0,
    backAttackBonus: 0.2,
    counterBonus: 0.25,

    bleedChance: 0,
    bleedDps: 18,
    bleedDuration: 3.0,
    lifestealPct: 0,
    lowHpAtkPct: 0,
    bloodNovaOnKill: false,
    bloodNovaRadius: 130,
    bloodNovaDmgMult: 1.35,

    chainLightningChance: 0,
    chainLightningDmgMult: 0.36,
    chainLightningBounces: 2,
    shockDuration: 3.5,
    shockDmgAmp: 0.14,
    awakeningGainMult: 1.0,

    chillChance: 0,
    chillSlowPct: 0.22,
    chillDuration: 3.0,
    freezeStacksThreshold: 5,
    freezeDuration: 2.0,
    shatterRadius: 150,
    shatterDmgMult: 1.18,
    bonusDmgVsFrozen: 0.22,

    voidRiftOnSkillChance: 0,
    voidPullRadius: 165,
    voidRiftDuration: 2.5,
    voidRiftDpsMult: 0.5,
    armorPiercePct: 0,
    mpRefundOnSkillPct: 0,

    duoBloodThunder: false,
    duoFrostVoid: false,
    duoBloodFrost: false,
    duoThunderVoid: false,
    duoBloodVoid: false,
    duoFrostThunder: false,

    activeSets: {
      mazhan: 0,
      youhun: 0,
      tianyu: 0,
      xinghe: 0,
      shenghui: 0,
      yingsha: 0,
      ronghe: 0,
    },

    elementDmgPct: { blood: 0, thunder: 0, frost: 0, void: 0 },

    bloodWaveOnFinisher: false,
    thunderCloneOnDodge: false,
    frostShatterCdrSec: 0,
    voidRiftImplodeMult: 0,
    perfectDodgeCounter: false,
  };
}
