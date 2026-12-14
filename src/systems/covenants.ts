import type { CovenantId, RoomModifier } from '../types.ts';

export type { CovenantId };

// ============================================================================
// 深渊契约 · Covenants
// Before a run the player may sign any number of covenants. Each makes the run
// harder and adds "heat"; heat raises gold / crystal / soul / shard rewards and
// the chance of an extra equipment drop after each room.
// ============================================================================

export interface CovenantDef {
  id: CovenantId;
  name: string;
  icon: string;
  desc: string;
  heat: number;
  room?: Partial<RoomModifier>;
  /** Fewer starting potions (each kind) */
  potionDelta?: number;
  /** Campfire rest heals this share of its normal amount */
  campHealMult?: number;
  noRevive?: boolean;
}

export const COVENANTS: Record<CovenantId, CovenantDef> = {
  fury: { id: 'fury', name: '狂怒之契', icon: '😡', desc: '敌人攻击力 +25%', heat: 2, room: { enemyAtkMult: 1.25 } },
  ironhide: { id: 'ironhide', name: '铁躯之契', icon: '🛡️', desc: '敌人生命 +35%', heat: 2, room: { enemyHpMult: 1.35 } },
  swiftfoe: { id: 'swiftfoe', name: '疾影之契', icon: '💨', desc: '敌人移动速度 +25%', heat: 1, room: { enemySpeedMult: 1.25 } },
  drought: { id: 'drought', name: '枯泉之契', icon: '🏜️', desc: '开局生命、魔力药剂各少 1 瓶，篝火休整回复减半', heat: 1, potionDelta: -1, campHealMult: 0.5 },
  elite_horde: { id: 'elite_horde', name: '群魔之契', icon: '👹', desc: '每只精英多带 1 个词缀', heat: 2, room: { eliteAffixBonus: 1 } },
  sluggish: { id: 'sluggish', name: '迟滞之契', icon: '⏳', desc: '技能冷却时间 +20%', heat: 1, room: { cdrPct: -0.2 } },
  glass: { id: 'glass', name: '脆骨之契', icon: '🦴', desc: '最大生命 -20%', heat: 2, room: { playerHpMult: 0.8 } },
  no_revive: { id: 'no_revive', name: '绝路之契', icon: '⚰️', desc: '本局没有复活币，也不能续命', heat: 3, noRevive: true },
};

export const COVENANT_IDS = Object.keys(COVENANTS) as CovenantId[];
export const MAX_HEAT = COVENANT_IDS.reduce((sum, id) => sum + COVENANTS[id].heat, 0);

export const NEUTRAL_MODIFIER: RoomModifier = {
  enemyHpMult: 1,
  enemyAtkMult: 1,
  playerAtkPct: 0,
  playerHpMult: 1,
  chillChance: 0,
  cdrPct: 0,
  lifestealPct: 0,
  enemySpeedMult: 1,
  eliteAffixBonus: 0,
};

/** Combines two modifiers: multipliers multiply, percentages and counts add. */
export function mergeModifiers(a: RoomModifier | null | undefined, b: Partial<RoomModifier> | null | undefined): RoomModifier {
  const x = { ...NEUTRAL_MODIFIER, ...(a ?? {}) };
  if (!b) return x;
  return {
    enemyHpMult: x.enemyHpMult * (b.enemyHpMult ?? 1),
    enemyAtkMult: x.enemyAtkMult * (b.enemyAtkMult ?? 1),
    playerAtkPct: x.playerAtkPct + (b.playerAtkPct ?? 0),
    playerHpMult: x.playerHpMult * (b.playerHpMult ?? 1),
    chillChance: Math.min(1, x.chillChance + (b.chillChance ?? 0)),
    cdrPct: x.cdrPct + (b.cdrPct ?? 0),
    lifestealPct: x.lifestealPct + (b.lifestealPct ?? 0),
    enemySpeedMult: (x.enemySpeedMult ?? 1) * (b.enemySpeedMult ?? 1),
    eliteAffixBonus: (x.eliteAffixBonus ?? 0) + (b.eliteAffixBonus ?? 0),
  };
}

export function sanitizeCovenants(ids: unknown): CovenantId[] {
  if (!Array.isArray(ids)) return [];
  const out: CovenantId[] = [];
  for (const id of ids) {
    if (typeof id === 'string' && id in COVENANTS && !out.includes(id as CovenantId)) out.push(id as CovenantId);
  }
  return out;
}

export interface CovenantEffect {
  heat: number;
  room: RoomModifier;
  potionDelta: number;
  campHealMult: number;
  noRevive: boolean;
  /** Reward multipliers for the run */
  goldMult: number;
  crystalMult: number;
  soulMult: number;
  /** Chance per cleared room of one extra equipment drop */
  bonusDropChance: number;
}

/**
 * Totals the selected covenants. `rewardBonusPct` comes from the camp's covenant
 * shrine and scales the heat-based reward bonus.
 */
export function computeCovenantEffect(ids: CovenantId[], rewardBonusPct = 0): CovenantEffect {
  const list = sanitizeCovenants(ids);
  let room = { ...NEUTRAL_MODIFIER };
  let heat = 0;
  let potionDelta = 0;
  let campHealMult = 1;
  let noRevive = false;
  for (const id of list) {
    const def = COVENANTS[id];
    heat += def.heat;
    room = mergeModifiers(room, def.room);
    potionDelta += def.potionDelta ?? 0;
    campHealMult *= def.campHealMult ?? 1;
    noRevive = noRevive || Boolean(def.noRevive);
  }
  const scale = 1 + Math.max(0, rewardBonusPct);
  return {
    heat,
    room,
    potionDelta,
    campHealMult,
    noRevive,
    goldMult: 1 + heat * 0.08 * scale,
    crystalMult: 1 + heat * 0.1 * scale,
    soulMult: 1 + heat * 0.1 * scale,
    bonusDropChance: Math.min(0.6, heat * 0.04 * scale),
  };
}

/** Shards granted for clearing a full run at this heat */
export function covenantClearShards(heat: number): number {
  return Math.max(0, Math.round(heat * 2.5));
}
