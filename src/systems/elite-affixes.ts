import type { EliteAffixId } from '../types.ts';

export interface EliteAffixDef {
  id: EliteAffixId;
  name: string;
  /** Short tag shown over the enemy */
  tag: string;
  desc: string;
  color: string;
}

export const ELITE_AFFIXES: Record<EliteAffixId, EliteAffixDef> = {
  shielded: { id: 'shielded', name: '护盾', tag: '盾', desc: '额外获得相当于 40% 生命的护盾，先打碎护盾才会掉血。', color: '#7fd4ff' },
  splitting: { id: 'splitting', name: '分裂', tag: '裂', desc: '被击败时分裂出两只小魔物。', color: '#9cff7a' },
  volatile: { id: 'volatile', name: '自爆', tag: '爆', desc: '被击败一秒后原地爆炸，记得走开。', color: '#ff8a3d' },
  swift: { id: 'swift', name: '迅捷', tag: '速', desc: '移动速度提高 35%。', color: '#ffe066' },
  vampiric: { id: 'vampiric', name: '嗜血', tag: '血', desc: '攻击命中时回复造成伤害的 50%。', color: '#ff4f6d' },
};

export const ELITE_AFFIX_IDS = Object.keys(ELITE_AFFIXES) as EliteAffixId[];

/** Shield size for the shielded affix, as a share of max HP */
export const SHIELD_PCT = 0.4;
/** Share of damage dealt that a vampiric elite heals */
export const VAMPIRIC_HEAL_PCT = 0.5;
/** Seconds between a volatile elite dying and its blast */
export const VOLATILE_DELAY = 1.0;
export const VOLATILE_RADIUS = 125;
export const VOLATILE_ATK_MULT = 1.8;

/**
 * Rolls affixes for one elite. Act 1 elites get one affix half the time, later acts always
 * get one, and covenants can add more. Never returns duplicates.
 */
export function rollEliteAffixes(rng: () => number, act: number, bonus = 0): EliteAffixId[] {
  let count = act >= 2 ? 1 : rng() < 0.5 ? 1 : 0;
  count += Math.max(0, Math.floor(bonus));
  count = Math.min(count, ELITE_AFFIX_IDS.length);
  const pool = [...ELITE_AFFIX_IDS];
  const out: EliteAffixId[] = [];
  for (let i = 0; i < count; i++) {
    const idx = Math.floor(rng() * pool.length);
    out.push(pool.splice(idx, 1)[0]);
  }
  return out;
}

/** Applies damage to a shield first; returns what is left over for HP. */
export function absorbWithShield(target: { shieldHp?: number }, dmg: number): number {
  const shield = target.shieldHp ?? 0;
  if (shield <= 0 || dmg <= 0) return dmg;
  const absorbed = Math.min(shield, dmg);
  target.shieldHp = shield - absorbed;
  return dmg - absorbed;
}
