import type { EndlessMutatorDef, EnemyId, SaveData } from '../types.ts';

/**
 * Endless Abyss Mutators & Milestone Twin-Boss System (v3.0.0)
 *
 * Deterministic risk-reward mutators that stack as the player dives deeper:
 * - Depth 1..2: 1 mutator
 * - Depth 3..7: 2 mutators
 * - Depth 8+:   3 mutators
 * Every 5th depth (5, 10, 15, ...) triggers a Milestone Twin-Boss encounter
 * with bonus Abyss Crystals, Abyss Shards, and Affix Reforge Cores.
 */

export const ENDLESS_MUTATORS: readonly EndlessMutatorDef[] = [
  {
    id: 'mut_blood_frenzy',
    name: '血月狂潮',
    icon: '🔥',
    desc: '敌军攻击 +28%，英雄暴击率 +14%，战利品收益 +20%。',
    color: '#ff4256',
    enemyAtkMult: 1.28,
    playerCritBonus: 0.14,
    lootMultBonus: 0.2,
  },
  {
    id: 'mut_titan_shell',
    name: '泰坦重甲',
    icon: '🛡️',
    desc: '敌军生命 +35%，击败后战利品与结晶收益 +25%。',
    color: '#7b96b8',
    enemyHpMult: 1.35,
    lootMultBonus: 0.25,
  },
  {
    id: 'mut_elite_vanguard',
    name: '精英督战队',
    icon: '★',
    desc: '每波额外增派精英魔物且敌军生命 +12%，战利品收益 +30%。',
    color: '#ffb038',
    extraElites: true,
    enemyHpMult: 1.12,
    lootMultBonus: 0.3,
  },
  {
    id: 'mut_meteor_storm',
    name: '星陨天灾',
    icon: '💥',
    desc: '战场周期落下高危陨石预警区，英雄冷却缩减 +12%，战利品收益 +25%。',
    color: '#ff7a33',
    meteorStorm: true,
    playerCdrBonus: 0.12,
    lootMultBonus: 0.25,
  },
  {
    id: 'mut_volatile_corpse',
    name: '裂变自爆',
    icon: '⚡',
    desc: '敌人阵亡时引发延时能量爆裂，英雄暴击率 +10%，战利品收益 +22%。',
    color: '#ffd24c',
    deathExplode: true,
    playerCritBonus: 0.1,
    lootMultBonus: 0.22,
  },
  {
    id: 'mut_glass_cannon',
    name: '极限对攻',
    icon: '⚔️',
    desc: '敌军攻击 +40% 且生命 -15%，英雄暴击 +18%、冷却缩减 +10%，战利品 +28%。',
    color: '#ff5e7e',
    enemyHpMult: 0.85,
    enemyAtkMult: 1.4,
    playerCritBonus: 0.18,
    playerCdrBonus: 0.1,
    lootMultBonus: 0.28,
  },
  {
    id: 'mut_overclock_rift',
    name: '超频裂隙',
    icon: '🌀',
    desc: '敌军生命 +22%、攻击 +18%，英雄技能冷却缩减 +22%，战利品收益 +25%。',
    color: '#4fd2ff',
    enemyHpMult: 1.22,
    enemyAtkMult: 1.18,
    playerCdrBonus: 0.22,
    lootMultBonus: 0.25,
  },
  {
    id: 'mut_abyss_swarm',
    name: '深渊增援',
    icon: '❖',
    desc: '额外精英参战且敌军攻击 +20%，战利品收益 +35%。',
    color: '#b46bff',
    extraElites: true,
    enemyAtkMult: 1.2,
    lootMultBonus: 0.35,
  },
  {
    id: 'mut_cataclysm_core',
    name: '灾厄核心',
    icon: '🌟',
    desc: '星陨天灾与裂变自爆同时激活，敌军生命 +18%，战利品收益 +40%。',
    color: '#ff9d3b',
    meteorStorm: true,
    deathExplode: true,
    enemyHpMult: 1.18,
    lootMultBonus: 0.4,
  },
  {
    id: 'mut_sovereign_decree',
    name: '王座敕令',
    icon: '👑',
    desc: '全敌生命 +30%、攻击 +25% 并增派精英；英雄暴击 +15%、冷却 +15%，战利品 +50%。',
    color: '#ffe066',
    enemyHpMult: 1.3,
    enemyAtkMult: 1.25,
    extraElites: true,
    playerCritBonus: 0.15,
    playerCdrBonus: 0.15,
    lootMultBonus: 0.5,
  },
];

export const ENDLESS_MUTATOR_MAP: Record<string, EndlessMutatorDef> = Object.fromEntries(
  ENDLESS_MUTATORS.map((m) => [m.id, m]),
);

const MILESTONE_TWIN_BOSS_PAIRS: readonly [EnemyId, EnemyId][] = [
  ['boss_tau', 'boss_astral_phantom'],
  ['boss_iron_fortress', 'boss_frost_archon'],
  ['boss_frost_archon', 'boss_abyss_lord'],
  ['boss_sky_gunship', 'boss_magma_scorpion'],
  ['boss_orbital_dreadnought', 'boss_abyss_lord'],
];

function createEndlessRng(seed: number, depth: number): () => number {
  let state = ((Math.imul(seed | 0, 2654435761) ^ Math.imul((depth | 0) + 17, 2246822519)) >>> 0) || 0x6d2b79f5;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getEndlessMutatorCountForDepth(depth: number): number {
  const safe = Math.floor(Number.isFinite(depth) ? depth : 0);
  if (safe <= 0) return 0;
  if (safe <= 2) return 1;
  if (safe <= 7) return 2;
  return 3;
}

/** Deterministically rolls 1..3 unique Endless Mutators based on seed and depth. */
export function rollEndlessMutators(seed: number, depth: number): EndlessMutatorDef[] {
  const count = getEndlessMutatorCountForDepth(depth);
  if (count <= 0) return [];

  // Early depths exclude the apex mutator(s) so escalation feels fair and readable.
  const poolLimit = depth <= 2 ? 8 : depth <= 7 ? 9 : ENDLESS_MUTATORS.length;
  const pool = ENDLESS_MUTATORS.slice(0, Math.min(poolLimit, ENDLESS_MUTATORS.length));
  const rng = createEndlessRng(seed, depth);

  // Fisher-Yates partial shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  return pool.slice(0, Math.min(count, pool.length));
}

export function getEndlessMutatorsByIds(ids: readonly string[] | undefined): EndlessMutatorDef[] {
  if (!ids || ids.length === 0) return [];
  const out: EndlessMutatorDef[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    const def = ENDLESS_MUTATOR_MAP[id];
    if (def) {
      seen.add(id);
      out.push(def);
    }
  }
  return out;
}

export interface AggregatedEndlessMutatorMods {
  enemyHpMult: number;
  enemyAtkMult: number;
  extraElites: boolean;
  meteorStorm: boolean;
  deathExplode: boolean;
  playerCritBonus: number;
  playerCdrBonus: number;
  lootMultBonus: number;
}

/** Safely combines multiple Endless Mutators with balanced upper/lower clamps. */
export function aggregateEndlessMutatorMods(
  mutators: readonly EndlessMutatorDef[],
): AggregatedEndlessMutatorMods {
  let enemyHpMult = 1;
  let enemyAtkMult = 1;
  let extraElites = false;
  let meteorStorm = false;
  let deathExplode = false;
  let playerCritBonus = 0;
  let playerCdrBonus = 0;
  let lootMultBonus = 0;

  for (const m of mutators) {
    if (typeof m.enemyHpMult === 'number' && Number.isFinite(m.enemyHpMult)) {
      enemyHpMult *= m.enemyHpMult;
    }
    if (typeof m.enemyAtkMult === 'number' && Number.isFinite(m.enemyAtkMult)) {
      enemyAtkMult *= m.enemyAtkMult;
    }
    if (m.extraElites) extraElites = true;
    if (m.meteorStorm) meteorStorm = true;
    if (m.deathExplode) deathExplode = true;
    if (typeof m.playerCritBonus === 'number' && Number.isFinite(m.playerCritBonus)) {
      playerCritBonus += m.playerCritBonus;
    }
    if (typeof m.playerCdrBonus === 'number' && Number.isFinite(m.playerCdrBonus)) {
      playerCdrBonus += m.playerCdrBonus;
    }
    if (typeof m.lootMultBonus === 'number' && Number.isFinite(m.lootMultBonus)) {
      lootMultBonus += m.lootMultBonus;
    }
  }

  return {
    enemyHpMult: Number(Math.max(0.65, Math.min(2.8, enemyHpMult)).toFixed(3)),
    enemyAtkMult: Number(Math.max(0.75, Math.min(2.6, enemyAtkMult)).toFixed(3)),
    extraElites,
    meteorStorm,
    deathExplode,
    playerCritBonus: Number(Math.min(0.4, Math.max(0, playerCritBonus)).toFixed(3)),
    playerCdrBonus: Number(Math.min(0.35, Math.max(0, playerCdrBonus)).toFixed(3)),
    lootMultBonus: Number(Math.min(1.5, Math.max(0, lootMultBonus)).toFixed(3)),
  };
}

export function isEndlessMilestoneDepth(depth: number): boolean {
  const safe = Math.floor(Number.isFinite(depth) ? depth : 0);
  return safe >= 5 && safe % 5 === 0;
}

export function getEndlessMilestoneTwinBosses(depth: number): [EnemyId, EnemyId] {
  const tier = Math.max(1, Math.floor(Math.max(5, depth) / 5));
  const pair = MILESTONE_TWIN_BOSS_PAIRS[(tier - 1) % MILESTONE_TWIN_BOSS_PAIRS.length];
  return [pair[0], pair[1]];
}

export interface EndlessMilestoneReward {
  depth: number;
  crystals: number;
  shards: number;
  reforgeCores: number;
  label: string;
}

export function getEndlessMilestoneRewards(depth: number): EndlessMilestoneReward {
  const safe = Math.floor(Number.isFinite(depth) ? depth : 0);
  if (!isEndlessMilestoneDepth(safe)) {
    return { depth: safe, crystals: 0, shards: 0, reforgeCores: 0, label: '' };
  }
  const tier = Math.floor(safe / 5);
  const crystals = 45 + tier * 20;
  const shards = 8 + tier * 4;
  const reforgeCores = Math.min(5, 1 + Math.floor(tier / 2));
  return {
    depth: safe,
    crystals,
    shards,
    reforgeCores,
    label: `无尽第 ${safe} 层双王里程碑 +${crystals} 结晶、+${shards} 残片、+${reforgeCores} 重铸核心`,
  };
}

/** Records deepest Endless depth cleared (including mutator-active tracking & milestone medal). */
export function recordEndlessMutatorDepth(
  save: SaveData,
  depth: number,
  mutatorCount: number,
): SaveData {
  const safeDepth = Math.max(0, Math.floor(Number.isFinite(depth) ? depth : 0));
  const prevDepth = save.stats.endlessBestDepth ?? 0;
  const prevMutDepth = save.records.endlessBestMutatorDepth ?? 0;
  const nextMutDepth = mutatorCount > 0 ? Math.max(prevMutDepth, safeDepth) : prevMutDepth;

  const medals = new Set(save.records.medals);
  if (mutatorCount > 0 && safeDepth >= 5) {
    medals.add('endless_mutator_5');
  }

  return {
    ...save,
    stats: {
      ...save.stats,
      endlessBestDepth: Math.max(prevDepth, safeDepth),
    },
    records: {
      ...save.records,
      endlessBestMutatorDepth: nextMutDepth,
      medals: [...medals],
    },
  };
}
