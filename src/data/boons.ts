import type {
  BoonDef,
  DuoSynergyDef,
  ElementBondDef,
  ElementTag,
} from '../types.ts';

// ============================================================================
// 20 Elemental Boons (5 per element across Blood / Thunder / Frost / Void)
// ============================================================================

export const BOONS: BoonDef[] = [
  // --- Blood (猩红血气) ---
  {
    id: 'blood_crimson_edge',
    name: '猩红撕裂',
    element: 'blood',
    rarity: 'common',
    icon: '🩸',
    desc: '攻击有 40% 概率施加流血（每秒 24 点持续伤害），并提升 12% 攻击力。',
    mods: {
      bleedChance: 0.4,
      bleedDps: 24,
      atkPct: 0.12,
    },
  },
  {
    id: 'blood_thirst_pact',
    name: '嗜血契约',
    element: 'blood',
    rarity: 'common',
    icon: '🦇',
    desc: '造成伤害恢复 2.5% 生命值（全局吸血上限 7.5%），最大生命值 +120。',
    mods: {
      lifestealPct: 0.025,
      maxHpBonus: 120,
    },
  },
  {
    id: 'blood_frenzy_wake',
    name: '沸血本能',
    element: 'blood',
    rarity: 'rare',
    icon: '🔥',
    desc: '生命值越低攻击越狂暴（最高 +38% 攻击力），并提升 10% 攻速。',
    mods: {
      lowHpAtkPct: 0.38,
      atkSpeedPct: 0.1,
    },
  },
  {
    id: 'blood_crimson_nova',
    name: '鲜血爆裂',
    element: 'blood',
    rarity: 'rare',
    icon: '💥',
    desc: '击杀敌人触发血气新星爆炸，对周围敌人造成 150% 范围伤害并附加流血。',
    mods: {
      bloodNovaOnKill: true,
      bloodNovaRadius: 40,
      bloodNovaDmgMult: 0.35,
      bleedChance: 0.25,
    },
  },
  {
    id: 'blood_moon_wave',
    name: '血月剑波',
    element: 'blood',
    rarity: 'rare',
    icon: '🌙',
    desc: '【质变】普攻第 4 段终结技额外挥出一道穿透血月剑波（135% 攻击力 + 流血），攻击力 +10%。',
    mods: {
      bloodWaveOnFinisher: true,
      bleedChance: 0.2,
      atkPct: 0.1,
    },
  },
  {
    id: 'blood_demon_heart',
    name: '赤渊血君之心',
    element: 'blood',
    rarity: 'epic',
    icon: '🔥',
    desc: '攻击力 +24%，生命汲取 +3%，流血伤害额外 +32/秒且持续延长。',
    mods: {
      atkPct: 0.24,
      lifestealPct: 0.03,
      bleedDps: 32,
      bleedDuration: 1.5,
      bleedChance: 0.35,
    },
  },

  // --- Thunder (苍穹雷霆) ---
  {
    id: 'thunder_arc_spark',
    name: '连锁电弧',
    element: 'thunder',
    rarity: 'common',
    icon: '⚡',
    desc: '命中时 35% 概率触发连锁闪电弹射 2 个目标，攻速 +10%。',
    mods: {
      chainLightningChance: 0.35,
      atkSpeedPct: 0.1,
    },
  },
  {
    id: 'thunder_overload_strike',
    name: '高压感电',
    element: 'thunder',
    rarity: 'common',
    icon: '🌩️',
    desc: '暴击率 +9%，破招伤害 +25%，感电目标受到伤害额外提高。',
    mods: {
      critRateBonus: 0.09,
      counterBonus: 0.25,
      shockDmgAmp: 0.1,
    },
  },
  {
    id: 'thunder_tempest_step',
    name: '疾风骤雷',
    element: 'thunder',
    rarity: 'rare',
    icon: '💨',
    desc: '【质变】触发极限闪避时自动释放大范围瞬雷反击斩并高额削韧；移速 +14%，攻速 +14%，觉醒充能 +25%。',
    mods: {
      perfectDodgeCounter: true,
      moveSpeedPct: 0.14,
      atkSpeedPct: 0.14,
      awakeningGainMult: 0.25,
    },
  },
  {
    id: 'thunder_afterimage_clone',
    name: '雷暴残影',
    element: 'thunder',
    rarity: 'rare',
    icon: '⚡',
    desc: '【质变】每次闪避在原地留下雷暴残影，0.55 秒后延迟引爆范围雷击并弹射连锁闪电，移速 +8%。',
    mods: {
      thunderCloneOnDodge: true,
      chainLightningChance: 0.18,
      moveSpeedPct: 0.08,
    },
  },
  {
    id: 'thunder_sky_judgment',
    name: '天雷制裁',
    element: 'thunder',
    rarity: 'rare',
    icon: '🔱',
    desc: '连锁闪电弹射次数 +2、伤害倍率 +18%，感电增伤 +10%。',
    mods: {
      chainLightningChance: 0.22,
      chainLightningBounces: 2,
      chainLightningDmgMult: 0.18,
      shockDmgAmp: 0.1,
    },
  },
  {
    id: 'thunder_emperor_wrath',
    name: '苍穹雷皇降临',
    element: 'thunder',
    rarity: 'epic',
    icon: '👑',
    desc: '暴击率 +10%、暴击伤害 +28%，连锁闪电触发率 +30% 且技能伤害 +18%。',
    mods: {
      critRateBonus: 0.1,
      critDmgBonus: 0.28,
      chainLightningChance: 0.3,
      skillDmgPct: 0.18,
    },
  },

  // --- Frost (极寒冰霜) ---
  {
    id: 'frost_biting_chill',
    name: '刺骨寒意',
    element: 'frost',
    rarity: 'common',
    icon: '❄️',
    desc: '攻击有 45% 概率施加寒意减速 25%，对受控目标增伤 +15%。',
    mods: {
      chillChance: 0.45,
      chillSlowPct: 0.08,
      bonusDmgVsFrozen: 0.15,
    },
  },
  {
    id: 'frost_glacial_armor',
    name: '极冰护体',
    element: 'frost',
    rarity: 'common',
    icon: '🛡️',
    desc: '受到伤害降低 10%，最大生命值 +100，最大魔法值 +60。',
    mods: {
      dmgReductionPct: 0.1,
      maxHpBonus: 100,
      maxMpBonus: 60,
    },
  },
  {
    id: 'frost_shatter_core',
    name: '碎冰震荡',
    element: 'frost',
    rarity: 'rare',
    icon: '💎',
    desc: '叠满寒意冻结敌人并触发碎冰爆裂，碎冰范围 +45、伤害倍率 +36%。',
    mods: {
      chillChance: 0.3,
      shatterRadius: 45,
      shatterDmgMult: 0.36,
      freezeDuration: 0.5,
    },
  },
  {
    id: 'frost_permafrost_field',
    name: '永冻领域',
    element: 'frost',
    rarity: 'rare',
    icon: '🧊',
    desc: '冻结所需寒意层数 -1（更快冻结），对冻结敌人暴击伤害 +25%。',
    mods: {
      freezeStacksThreshold: -1,
      bonusDmgVsFrozen: 0.2,
      critDmgBonus: 0.25,
    },
  },
  {
    id: 'frost_shatter_refresh',
    name: '冰碎回响',
    element: 'frost',
    rarity: 'rare',
    icon: '⏱️',
    desc: '【质变】每次触发碎冰爆破立即缩减全部主动技能 1.2 秒冷却，寒意触发率 +25%，技能伤害 +12%。',
    mods: {
      frostShatterCdrSec: 1.2,
      chillChance: 0.25,
      skillDmgPct: 0.12,
    },
  },
  {
    id: 'frost_absolute_zero',
    name: '绝对零度加护',
    element: 'frost',
    rarity: 'epic',
    icon: '💠',
    desc: '寒意触发率 +35%，冻结时间 +0.8 秒，碎冰伤害 +48% 且减伤 +8%。',
    mods: {
      chillChance: 0.35,
      freezeDuration: 0.8,
      shatterDmgMult: 0.48,
      dmgReductionPct: 0.08,
    },
  },

  // --- Void (深渊虚空) ---
  {
    id: 'void_gravity_well',
    name: '虚空引力',
    element: 'void',
    rarity: 'common',
    icon: '🕳️',
    desc: '释放技能有 40% 概率生成黑洞裂隙牵引聚怪，技能冷却缩减 +10%。',
    mods: {
      voidRiftOnSkillChance: 0.4,
      cdrPct: 0.1,
    },
  },
  {
    id: 'void_abyss_siphon',
    name: '深渊虹吸',
    element: 'void',
    rarity: 'common',
    icon: '🔮',
    desc: '每秒自动回复 2.5 点 MP，施放技能返还 15% 魔法消耗。',
    mods: {
      mpRegenPerSec: 2.5,
      mpRefundOnSkillPct: 0.15,
      maxMpBonus: 70,
    },
  },
  {
    id: 'void_armor_rend',
    name: '湮灭穿甲',
    element: 'void',
    rarity: 'rare',
    icon: '🗡️',
    desc: '无视目标 22% 防御力，背击额外伤害 +25%。',
    mods: {
      armorPiercePct: 0.22,
      backAttackBonus: 0.25,
    },
  },
  {
    id: 'void_dimension_collapse',
    name: '维度坍缩',
    element: 'void',
    rarity: 'rare',
    icon: '🌀',
    desc: '虚空裂隙触发率 +35%，黑洞牵引半径 +50，持续伤害大幅提高。',
    mods: {
      voidRiftOnSkillChance: 0.35,
      voidPullRadius: 50,
      voidRiftDpsMult: 0.35,
      voidRiftDuration: 0.8,
    },
  },
  {
    id: 'void_rift_implosion',
    name: '奇点聚爆',
    element: 'void',
    rarity: 'rare',
    icon: '✴️',
    desc: '【质变】虚空裂隙结束时向心坍缩聚爆，强力拉扯并造成 145% 攻击力范围伤害与削韧，冷却缩减 +8%。',
    mods: {
      voidRiftImplodeMult: 1.45,
      voidRiftOnSkillChance: 0.15,
      cdrPct: 0.08,
    },
  },
  {
    id: 'void_nihil_sovereign',
    name: '虚空主宰契约',
    element: 'void',
    rarity: 'epic',
    icon: '🌌',
    desc: '技能伤害 +28%，冷却缩减 +15%，无视防御 +20%，技能 100% 召唤强化黑洞。',
    mods: {
      skillDmgPct: 0.28,
      cdrPct: 0.15,
      armorPiercePct: 0.2,
      voidRiftOnSkillChance: 0.5,
    },
  },
];

// ============================================================================
// Elemental Bond Resonances (2-piece & 4-piece)
// ============================================================================

export const ELEMENT_BONDS: Record<ElementTag, ElementBondDef> = {
  blood: {
    element: 'blood',
    tier2Name: '血气共鸣 (2)',
    tier2Desc: '攻击力 +12%，吸血 +2%，击杀触发鲜血新星。',
    tier2Mods: {
      atkPct: 0.12,
      lifestealPct: 0.02,
      bloodNovaOnKill: true,
    },
    tier4Name: '血海狂魔 (4)',
    tier4Desc: '攻击力 +25%，吸血 +2.5%，低血额外增伤 +30%。',
    tier4Mods: {
      atkPct: 0.25,
      lifestealPct: 0.025,
      lowHpAtkPct: 0.3,
    },
  },
  thunder: {
    element: 'thunder',
    tier2Name: '雷鸣共鸣 (2)',
    tier2Desc: '暴击率 +8%，攻速 +12%，连锁闪电弹射 +1。',
    tier2Mods: {
      critRateBonus: 0.08,
      atkSpeedPct: 0.12,
      chainLightningBounces: 1,
    },
    tier4Name: '苍穹审判 (4)',
    tier4Desc: '暴击伤害 +30%，连锁闪电伤害 +24%，觉醒充能 +30%。',
    tier4Mods: {
      critDmgBonus: 0.3,
      chainLightningDmgMult: 0.24,
      awakeningGainMult: 0.3,
    },
  },
  frost: {
    element: 'frost',
    tier2Name: '冰霜共鸣 (2)',
    tier2Desc: '减伤 +8%，寒意减速强化，冻结增伤 +20%。',
    tier2Mods: {
      dmgReductionPct: 0.08,
      chillSlowPct: 0.1,
      bonusDmgVsFrozen: 0.2,
    },
    tier4Name: '永冬降临 (4)',
    tier4Desc: '冻结所需层数 -1，碎冰伤害倍率 +45%，碎冰范围 +45。',
    tier4Mods: {
      freezeStacksThreshold: -1,
      shatterDmgMult: 0.45,
      shatterRadius: 45,
    },
  },
  void: {
    element: 'void',
    tier2Name: '虚空共鸣 (2)',
    tier2Desc: '冷却缩减 +10%，穿甲 +15%，每秒回蓝 +2。',
    tier2Mods: {
      cdrPct: 0.1,
      armorPiercePct: 0.15,
      mpRegenPerSec: 2,
    },
    tier4Name: '终焉深渊 (4)',
    tier4Desc: '技能伤害 +30%，冷却缩减 +14%，裂隙持续伤害 +50%。',
    tier4Mods: {
      skillDmgPct: 0.3,
      cdrPct: 0.14,
      voidRiftDpsMult: 0.5,
    },
  },
};

// ============================================================================
// 6 Cross-Element Duo Synergies
// ============================================================================

export const DUO_SYNERGIES: DuoSynergyDef[] = [
  {
    id: 'duo_blood_thunder',
    name: '血雷狂潮',
    elements: ['blood', 'thunder'],
    icon: '🩸⚡',
    desc: '暴击或处决敌人触发猩红雷链，同时附加流血与感电，并提升 18% 攻击力与 10% 暴击率。',
    minPerElement: 1,
    mods: {
      duoBloodThunder: true,
      atkPct: 0.18,
      critRateBonus: 0.1,
      chainLightningChance: 0.25,
      bleedChance: 0.25,
    },
  },
  {
    id: 'duo_frost_void',
    name: '绝对零度裂隙',
    elements: ['frost', 'void'],
    icon: '❄️🕳️',
    desc: '碎冰爆裂会在原地撕开虚空引力黑洞（持续 2.5 秒），持续聚怪并造成寒霜穿甲伤害。',
    minPerElement: 1,
    mods: {
      duoFrostVoid: true,
      voidPullRadius: 45,
      shatterDmgMult: 0.45,
      armorPiercePct: 0.15,
    },
  },
  {
    id: 'duo_blood_frost',
    name: '冻血爆裂',
    elements: ['blood', 'frost'],
    icon: '🩸❄️',
    desc: '攻击冻结目标或触发碎冰时立即引爆高额血气新星并恢复生命值，对冻结目标伤害 +35%。',
    minPerElement: 1,
    mods: {
      duoBloodFrost: true,
      bloodNovaOnKill: true,
      bonusDmgVsFrozen: 0.35,
      lifestealPct: 0.025,
    },
  },
  {
    id: 'duo_thunder_void',
    name: '雷霆虚空',
    elements: ['thunder', 'void'],
    icon: '⚡🕳️',
    desc: '每次施放技能额外生成虚空电弧并发射追踪雷球，冷却缩减 +12%，技能伤害 +24%。',
    minPerElement: 1,
    mods: {
      duoThunderVoid: true,
      cdrPct: 0.12,
      skillDmgPct: 0.24,
      mpRefundOnSkillPct: 0.18,
    },
  },
  {
    id: 'duo_blood_void',
    name: '血影穿心',
    elements: ['blood', 'void'],
    icon: '🩸🕳️',
    desc: '背击与破招必定造成深渊穿甲流血暴击，背击增伤 +35%，破招增伤 +35%，穿甲 +20%。',
    minPerElement: 1,
    mods: {
      duoBloodVoid: true,
      backAttackBonus: 0.35,
      counterBonus: 0.35,
      armorPiercePct: 0.2,
    },
  },
  {
    id: 'duo_frost_thunder',
    name: '极寒雷暴',
    elements: ['frost', 'thunder'],
    icon: '❄️⚡',
    desc: '连锁闪电命中目标时自动叠加寒意，并触发超导冰雷震荡，暴击伤害 +45%，弹射 +2。',
    minPerElement: 1,
    mods: {
      duoFrostThunder: true,
      critDmgBonus: 0.45,
      chainLightningBounces: 2,
      chillChance: 0.35,
    },
  },
];

export const BOON_MAP: Record<string, BoonDef> = Object.fromEntries(
  BOONS.map((b) => [b.id, b]),
);

export const DUO_MAP: Record<string, DuoSynergyDef> = Object.fromEntries(
  DUO_SYNERGIES.map((d) => [d.id, d]),
);

export function getBoonById(id: string): BoonDef | undefined {
  return BOON_MAP[id];
}

export function getDuoById(id: string): DuoSynergyDef | undefined {
  return DUO_MAP[id];
}
