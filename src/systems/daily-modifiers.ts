import type { RoomModifier } from '../types.ts';

/**
 * Daily challenge modifiers (今日词缀). Every date maps to one modifier, the same for
 * every player, so the daily run is a shared puzzle. Each one trades difficulty for a
 * reward boost, or changes how the run plays.
 */
export interface DailyModifierDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  room: RoomModifier;
  rewards: { goldMult: number; crystalMult: number; soulMult: number };
}

const NEUTRAL: RoomModifier = {
  enemyHpMult: 1,
  enemyAtkMult: 1,
  playerAtkPct: 0,
  playerHpMult: 1,
  chillChance: 0,
  cdrPct: 0,
  lifestealPct: 0,
};

export const DAILY_MODIFIERS: DailyModifierDef[] = [
  {
    id: 'frenzy_tide',
    name: '狂暴潮汐',
    icon: '😡',
    desc: '敌人攻击 +30%，金币收益 +50%。',
    room: { ...NEUTRAL, enemyAtkMult: 1.3 },
    rewards: { goldMult: 1.5, crystalMult: 1, soulMult: 1 },
  },
  {
    id: 'iron_hide',
    name: '铁甲之日',
    icon: '🛡️',
    desc: '敌人生命 +35%，深渊之魂收益 +60%。',
    room: { ...NEUTRAL, enemyHpMult: 1.35 },
    rewards: { goldMult: 1, crystalMult: 1, soulMult: 1.6 },
  },
  {
    id: 'glass_cannon',
    name: '玻璃大炮',
    icon: '💥',
    desc: '你的攻击 +40%，生命上限 -30%。',
    room: { ...NEUTRAL, playerAtkPct: 0.4, playerHpMult: 0.7 },
    rewards: { goldMult: 1, crystalMult: 1.2, soulMult: 1 },
  },
  {
    id: 'cold_snap',
    name: '寒潮',
    icon: '❄️',
    desc: '你的每次攻击都有额外 25% 几率叠加冻伤，敌人生命 +15%。',
    room: { ...NEUTRAL, chillChance: 0.25, enemyHpMult: 1.15 },
    rewards: { goldMult: 1.15, crystalMult: 1.1, soulMult: 1 },
  },
  {
    id: 'mana_surge',
    name: '魔力涌动',
    icon: '🔮',
    desc: '技能冷却 -25%，敌人攻击 +15%。',
    room: { ...NEUTRAL, cdrPct: 0.25, enemyAtkMult: 1.15 },
    rewards: { goldMult: 1.15, crystalMult: 1.1, soulMult: 1 },
  },
  {
    id: 'blood_moon',
    name: '血月',
    icon: '🌕',
    desc: '攻击吸血 +6%，敌人生命与攻击 +20%，结晶收益 +30%。',
    room: { ...NEUTRAL, lifestealPct: 0.06, enemyHpMult: 1.2, enemyAtkMult: 1.2 },
    rewards: { goldMult: 1, crystalMult: 1.3, soulMult: 1 },
  },
];

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Raw shuffle of all modifiers for one block of N consecutive days. */
function blockOrder(block: number): number[] {
  const order = DAILY_MODIFIERS.map((_, i) => i);
  let h = hashString(`abyss_mod_block_${block}`);
  for (let i = order.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    const j = h % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/** Shuffle for a block, adjusted so it never starts with the previous block's last modifier. */
function blockOrderNoSeam(block: number): number[] {
  const order = blockOrder(block);
  const prevLast = blockOrder(block - 1).at(-1);
  if (order[0] === prevLast) [order[0], order[1]] = [order[1], order[0]];
  return order;
}

/**
 * The modifier for a YYYY-MM-DD date. Days are grouped in blocks of N (one per modifier)
 * and each block is a fresh shuffle, so every modifier shows up regularly and two
 * consecutive days never repeat.
 */
export function getDailyModifier(date: string): DailyModifierDef {
  const n = DAILY_MODIFIERS.length;
  const t = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(t)) return DAILY_MODIFIERS[hashString(date) % n];
  const day = Math.floor(t / 86_400_000);
  const block = Math.floor(day / n);
  return DAILY_MODIFIERS[blockOrderNoSeam(block)[day - block * n]];
}

// ----------------------------------------------------------------------------
// Daily supply login streak (连续签到)
// ----------------------------------------------------------------------------

export const STREAK_CAP = 7;

/** Days between two YYYY-MM-DD dates (b - a), or null when either is invalid. */
export function daysBetween(a: string, b: string): number | null {
  const ta = Date.parse(`${a}T00:00:00Z`);
  const tb = Date.parse(`${b}T00:00:00Z`);
  if (Number.isNaN(ta) || Number.isNaN(tb)) return null;
  return Math.round((tb - ta) / 86_400_000);
}

/** Cumulative claim days: never resets when a player misses days, avoiding FOMO pressure. */
export function nextLoginStreak(lastClaimDate: string | null, today: string, streak: number): number {
  if (!lastClaimDate) return 1;
  const gap = daysBetween(lastClaimDate, today);
  if (gap === 0) return Math.max(1, streak);
  if (gap !== null && gap >= 1) return Math.max(0, streak) + 1;
  return Math.max(1, streak);
}

/**
 * Supply for a given streak day. Grows for a week, then holds; day 7 adds a crystal bonus.
 * Missing a day only resets the streak, nothing is taken away.
 */
export function getDailySupply(streak: number): { gold: number; crystals: number } {
  const day = Math.min(STREAK_CAP, Math.max(1, streak));
  return {
    gold: 120 + (day - 1) * 20,
    crystals: 5 + (day >= STREAK_CAP ? 10 : Math.floor((day - 1) / 2)),
  };
}
