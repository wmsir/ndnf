import type { TalentNode } from '../types.ts';

// ============================================================================
// 8 Permanent Abyss Talent Constellation Nodes
// ============================================================================

export const TALENT_NODES: TalentNode[] = [
  {
    id: 'talent_crimson_vitality',
    name: '深渊血脉',
    icon: '❤️',
    maxRank: 5,
    baseCost: 10,
    costStep: 8,
    x: 50,
    y: 78,
    desc: '每级永久提升最大生命值 +60 与最大魔法值 +15。',
    effectPerRank: {
      hp: 60,
      mp: 15,
    },
  },
  {
    id: 'talent_warlord_might',
    name: '破晓战意',
    icon: '⚔️',
    maxRank: 5,
    baseCost: 12,
    costStep: 10,
    x: 28,
    y: 62,
    requires: ['talent_crimson_vitality'],
    desc: '每级永久提升基础攻击力 +12。',
    effectPerRank: {
      atk: 12,
    },
  },
  {
    id: 'talent_keen_edge',
    name: '极意洞察',
    icon: '🎯',
    maxRank: 4,
    baseCost: 15,
    costStep: 12,
    x: 72,
    y: 62,
    requires: ['talent_crimson_vitality'],
    desc: '每级永久提升暴击率 +2.5%。',
    effectPerRank: {
      critRate: 0.025,
    },
  },
  {
    id: 'talent_merchant_pact',
    name: '哥布林密约',
    icon: '🪙',
    maxRank: 4,
    baseCost: 14,
    costStep: 10,
    x: 18,
    y: 38,
    requires: ['talent_warlord_might'],
    desc: '每级入局初始携带 +120 金币，并提升 +12% 金币获取倍率。',
    effectPerRank: {
      startGold: 120,
      goldMult: 0.12,
    },
  },
  {
    id: 'talent_forge_mastery',
    name: '破晓铁匠魂',
    icon: '🔨',
    maxRank: 4,
    baseCost: 18,
    costStep: 14,
    x: 42,
    y: 36,
    requires: ['talent_warlord_might'],
    desc: '每级降低铁匠炉强化消耗 6%（最高 24%）。',
    effectPerRank: {
      forgeDiscountPct: 0.06,
    },
  },
  {
    id: 'talent_fate_dice',
    name: '命运重骰',
    icon: '🎲',
    maxRank: 3,
    baseCost: 22,
    costStep: 18,
    x: 60,
    y: 36,
    requires: ['talent_keen_edge'],
    desc: '每级增加 1 次祝福选秀重骰骰子，并提高高阶祝福出现概率 +6%。',
    effectPerRank: {
      rerolls: 1,
      boonRarityBonus: 0.06,
    },
  },
  {
    id: 'talent_alchemy_belt',
    name: '炼金腰带',
    icon: '🧪',
    maxRank: 3,
    baseCost: 16,
    costStep: 12,
    x: 82,
    y: 38,
    requires: ['talent_keen_edge'],
    desc: '每级增加生命/魔法药剂上限 +1，并提升 +10% 深渊结晶获取。',
    effectPerRank: {
      potionMax: 1,
      crystalMult: 0.1,
    },
  },
  {
    id: 'talent_dawn_revive',
    name: '不灭复苏契约',
    icon: '🌟',
    maxRank: 2,
    baseCost: 40,
    costStep: 35,
    x: 50,
    y: 14,
    requires: ['talent_forge_mastery', 'talent_fate_dice'],
    desc: '每级增加 1 枚局内复活币，并额外提升攻击力 +18、最大生命 +90。',
    effectPerRank: {
      reviveCoins: 1,
      atk: 18,
      hp: 90,
    },
  },
];

export const TALENT_MAP: Record<string, TalentNode> = Object.fromEntries(
  TALENT_NODES.map((n) => [n.id, n]),
);

export function getTalentNode(id: string): TalentNode | undefined {
  return TALENT_MAP[id];
}

export function getTalentUpgradeCost(
  node: TalentNode,
  currentRank: number,
): number {
  if (currentRank >= node.maxRank) return Infinity;
  return node.baseCost + currentRank * node.costStep;
}

export function isTalentUnlocked(
  node: TalentNode,
  ranks: Record<string, number>,
): boolean {
  if (!node.requires || node.requires.length === 0) return true;
  return node.requires.every((reqId) => (ranks[reqId] ?? 0) >= 1);
}

export function canUpgradeTalent(
  nodeId: string,
  ranks: Record<string, number>,
  crystals: number,
): { ok: boolean; cost: number; reason?: string } {
  const node = TALENT_MAP[nodeId];
  if (!node) return { ok: false, cost: Infinity, reason: '未知天赋节点' };
  const rank = ranks[nodeId] ?? 0;
  if (rank >= node.maxRank) {
    return { ok: false, cost: Infinity, reason: '已达最高等级' };
  }
  if (!isTalentUnlocked(node, ranks)) {
    return { ok: false, cost: Infinity, reason: '需先点亮前置星盘节点' };
  }
  const cost = getTalentUpgradeCost(node, rank);
  if (crystals < cost) {
    return { ok: false, cost, reason: '深渊结晶不足' };
  }
  return { ok: true, cost };
}

export interface ComputedTalentBonuses {
  atk: number;
  hp: number;
  mp: number;
  critRate: number;
  goldMult: number;
  crystalMult: number;
  startGold: number;
  rerolls: number;
  reviveCoins: number;
  potionMaxBonus: number;
  boonRarityBonus: number;
  forgeDiscountPct: number;
}

export function computeTalentBonuses(
  ranks: Record<string, number>,
): ComputedTalentBonuses {
  const totals: ComputedTalentBonuses = {
    atk: 0,
    hp: 0,
    mp: 0,
    critRate: 0,
    goldMult: 0,
    crystalMult: 0,
    startGold: 0,
    rerolls: 0,
    reviveCoins: 0,
    potionMaxBonus: 0,
    boonRarityBonus: 0,
    forgeDiscountPct: 0,
  };

  for (const node of TALENT_NODES) {
    const rank = Math.max(0, Math.min(node.maxRank, ranks[node.id] ?? 0));
    if (rank === 0) continue;
    const e = node.effectPerRank;
    if (e.atk) totals.atk += e.atk * rank;
    if (e.hp) totals.hp += e.hp * rank;
    if (e.mp) totals.mp += e.mp * rank;
    if (e.critRate) totals.critRate += e.critRate * rank;
    if (e.goldMult) totals.goldMult += e.goldMult * rank;
    if (e.crystalMult) totals.crystalMult += e.crystalMult * rank;
    if (e.startGold) totals.startGold += e.startGold * rank;
    if (e.rerolls) totals.rerolls += e.rerolls * rank;
    if (e.reviveCoins) totals.reviveCoins += e.reviveCoins * rank;
    if (e.potionMax) totals.potionMaxBonus += e.potionMax * rank;
    if (e.boonRarityBonus) totals.boonRarityBonus += e.boonRarityBonus * rank;
    if (e.forgeDiscountPct) totals.forgeDiscountPct += e.forgeDiscountPct * rank;
  }

  return totals;
}
