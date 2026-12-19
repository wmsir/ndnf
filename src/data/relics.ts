import type { BoonCombatMods, RelicDef } from '../types.ts';

// ============================================================================
// 12 High-Risk / High-Reward Cursed & Epic Relics (v3.0.0)
// ============================================================================

export const RELICS: readonly RelicDef[] = [
  {
    id: 'relic_blood_oath',
    name: '嗜血契约印',
    icon: '🩸',
    rarity: 'cursed',
    desc: '全攻击力 +38%，流血触发率 +20%。',
    curseDesc: '代价：受到的伤害 +20%。',
    mods: {
      atkPct: 0.38,
      bleedChance: 0.2,
    },
    curseDamageTakenPct: 0.2,
  },
  {
    id: 'relic_chrono_gear',
    name: '暴走齿轮',
    icon: '⚙️',
    rarity: 'cursed',
    desc: '技能冷却缩减 +28%，攻速 +12%。',
    curseDesc: '代价：最大生命值 -15%。',
    mods: {
      cdrPct: 0.28,
      atkSpeedPct: 0.12,
    },
    curseMaxHpPct: 0.15,
  },
  {
    id: 'relic_greed_chalice',
    name: '贪婪金杯',
    icon: '🏆',
    rarity: 'epic',
    desc: '金币与深渊结晶获取 +60%，全攻击力 +12%。',
    curseDesc: '代价：药水携带上限 -1。',
    mods: {
      atkPct: 0.12,
    },
    cursePotionDelta: -1,
    goldMultBonus: 0.6,
    crystalMultBonus: 0.6,
  },
  {
    id: 'relic_glass_core',
    name: '玻璃炮核',
    icon: '💎',
    rarity: 'cursed',
    desc: '暴击伤害 +75%，暴击率 +8%。',
    curseDesc: '代价：自身防御力 -30%。',
    mods: {
      critDmgBonus: 0.75,
      critRateBonus: 0.08,
    },
    curseDefPct: 0.3,
  },
  {
    id: 'relic_phantom_boots',
    name: '残影踏云靴',
    icon: '💨',
    rarity: 'rare',
    desc: '移动速度 +22%，攻击速度 +22%。',
    curseDesc: '代价：受到的伤害 +12%。',
    mods: {
      moveSpeedPct: 0.22,
      atkSpeedPct: 0.22,
    },
    curseDamageTakenPct: 0.12,
  },
  {
    id: 'relic_breaker_anvil',
    name: '碎韧重砧',
    icon: '🔨',
    rarity: 'epic',
    desc: '破韧效率 +45%，破招增伤 +35%，无视防御 +20%。',
    curseDesc: '代价：移动速度 -8%。',
    mods: {
      counterBonus: 0.35,
      armorPiercePct: 0.2,
      moveSpeedPct: -0.08,
    },
  },
  {
    id: 'relic_thunder_capacitor',
    name: '超载雷容',
    icon: '⚡',
    rarity: 'epic',
    desc: '连锁闪电触发 +32%、弹射 +2，技能伤害 +18%。',
    curseDesc: '代价：最大生命值 -10%。',
    mods: {
      chainLightningChance: 0.32,
      chainLightningBounces: 2,
      skillDmgPct: 0.18,
    },
    curseMaxHpPct: 0.1,
  },
  {
    id: 'relic_glacial_crown',
    name: '霜星王冠',
    icon: '❄️',
    rarity: 'epic',
    desc: '寒意触发 +35%，碎冰伤害 +45%，碎冰缩减冷却 0.8 秒。',
    curseDesc: '代价：自身防御力 -18%。',
    mods: {
      chillChance: 0.35,
      shatterDmgMult: 0.45,
      frostShatterCdrSec: 0.8,
    },
    curseDefPct: 0.18,
  },
  {
    id: 'relic_void_prism',
    name: '虚渊棱镜',
    icon: '🔮',
    rarity: 'cursed',
    desc: '技能触发虚空裂隙 +40%、坍缩倍率 +125%，每秒回蓝 +4。',
    curseDesc: '代价：受到的伤害 +15%。',
    mods: {
      voidRiftOnSkillChance: 0.4,
      voidRiftImplodeMult: 1.25,
      mpRegenPerSec: 4,
    },
    curseDamageTakenPct: 0.15,
  },
  {
    id: 'relic_vampire_fang',
    name: '猩红獠牙',
    icon: '🦇',
    rarity: 'cursed',
    desc: '生命偷取 +3%，流血 +40%，暴击引爆流血追加 +28% 撕裂伤。',
    curseDesc: '代价：药水携带上限 -1。',
    mods: {
      lifestealPct: 0.03,
      bleedChance: 0.4,
      critBleedBurstPct: 0.28,
    },
    cursePotionDelta: -1,
  },
  {
    id: 'relic_titan_core',
    name: '泰坦壁垒核',
    icon: '🛡️',
    rarity: 'rare',
    desc: '所受伤害减免 +16%，最大生命 +180，溢疗转化血盾 +55%。',
    curseDesc: '代价：攻击速度 -8%。',
    mods: {
      dmgReductionPct: 0.16,
      maxHpBonus: 180,
      overhealShieldPct: 0.55,
      atkSpeedPct: -0.08,
    },
  },
  {
    id: 'relic_awakening_bell',
    name: '破晓鸣钟',
    icon: '🔔',
    rarity: 'epic',
    desc: '觉醒充能效率 +55%，技能伤害 +24%，暴击率 +6%。',
    curseDesc: '代价：最大生命值 -12%。',
    mods: {
      awakeningGainMult: 0.55,
      skillDmgPct: 0.24,
      critRateBonus: 0.06,
    },
    curseMaxHpPct: 0.12,
  },
];

export const RELIC_MAP: Record<string, RelicDef> = Object.fromEntries(
  RELICS.map((r) => [r.id, r]),
);

export function getRelicDef(id?: string | null): RelicDef | undefined {
  if (!id) return undefined;
  return RELIC_MAP[id];
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic relic draft selector excluding already owned relics. */
export function rollRelicDraft(
  seed: number,
  excludeIds: readonly string[] = [],
  count = 3,
): RelicDef[] {
  const excluded = new Set(excludeIds);
  const pool = RELICS.filter((r) => !excluded.has(r.id));
  if (pool.length === 0) return [];
  const rng = createMulberry32((seed ^ 0x51a7b3c9) >>> 0);
  const copy = [...pool];
  const picked: RelicDef[] = [];
  const target = Math.max(0, Math.min(count, copy.length));
  while (picked.length < target && copy.length > 0) {
    const idx = Math.floor(rng() * copy.length);
    picked.push(copy.splice(idx, 1)[0]);
  }
  return picked;
}

export interface AggregatedRelicEffects {
  mods: Partial<BoonCombatMods>;
  damageTakenMult: number;
  maxHpMult: number;
  potionDelta: number;
  defMult: number;
  goldMultBonus: number;
  crystalMultBonus: number;
  toughnessShredBonus: number;
}

/** Aggregates all owned relics' positive combat mods & bounded curse multipliers. */
export function aggregateRelicEffects(
  relicIds?: readonly string[],
): AggregatedRelicEffects {
  const mods: Partial<BoonCombatMods> = {};
  let damageTakenPct = 0;
  let maxHpPenalty = 0;
  let potionDelta = 0;
  let defPenalty = 0;
  let goldMultBonus = 0;
  let crystalMultBonus = 0;
  let toughnessShredBonus = 0;

  if (relicIds && relicIds.length > 0) {
    const seen = new Set<string>();
    for (const id of relicIds) {
      if (seen.has(id)) continue;
      seen.add(id);
      const relic = RELIC_MAP[id];
      if (!relic) continue;

      for (const [k, v] of Object.entries(relic.mods)) {
        if (v === undefined || k === 'activeSets' || k === 'elementDmgPct') continue;
        const rec = mods as Record<string, unknown>;
        if (typeof v === 'boolean') {
          if (v) rec[k] = true;
        } else if (typeof v === 'number') {
          rec[k] = ((rec[k] as number | undefined) ?? 0) + v;
        }
      }

      damageTakenPct += relic.curseDamageTakenPct ?? 0;
      maxHpPenalty += relic.curseMaxHpPct ?? 0;
      potionDelta += relic.cursePotionDelta ?? 0;
      defPenalty += relic.curseDefPct ?? 0;
      goldMultBonus += relic.goldMultBonus ?? 0;
      crystalMultBonus += relic.crystalMultBonus ?? 0;
      if (relic.id === 'relic_breaker_anvil') {
        toughnessShredBonus += 0.45;
      }
    }
  }

  return {
    mods,
    damageTakenMult: Math.min(1.85, Math.max(0.5, 1 + damageTakenPct)),
    maxHpMult: Math.max(0.55, 1 - maxHpPenalty),
    potionDelta,
    defMult: Math.max(0.35, 1 - defPenalty),
    goldMultBonus,
    crystalMultBonus,
    toughnessShredBonus,
  };
}
