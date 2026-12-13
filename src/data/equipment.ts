import type {
  Affix,
  AffixStat,
  BoonCombatMods,
  ClassId,
  EquipSlot,
  EquipmentItem,
  Rarity,
  SetBonusDef,
  SetId,
} from '../types.ts';
import { FORGE_CONFIG, RARITY_META, SET_META } from './constants.ts';

// ============================================================================
// 3 Classic Epic Set Bonuses (战魂不灭 / 夜魇幽影 / 天穹灾厄)
// ============================================================================

export const SET_BONUSES: Record<SetId, SetBonusDef> = {
  mazhan: {
    id: 'mazhan',
    name: SET_META.mazhan.name,
    tagColor: SET_META.mazhan.color,
    twoPieceDesc: '技能冷却缩减 +18%，攻击速度 +15%，技能伤害 +18%。',
    threePieceDesc: '冷却缩减额外 +18%，普攻与技能连携触发战神冲击波（技能伤害 +35%，觉醒充能 +30%）。',
    twoPieceMods: {
      cdrPct: 0.18,
      atkSpeedPct: 0.15,
      skillDmgPct: 0.18,
    },
    threePieceMods: {
      cdrPct: 0.18,
      skillDmgPct: 0.35,
      awakeningGainMult: 0.3,
      atkPct: 0.18,
    },
  },
  youhun: {
    id: 'youhun',
    name: SET_META.youhun.name,
    tagColor: SET_META.youhun.color,
    twoPieceDesc: '暴击率 +14%，暴击伤害 +45%，暗影虚空裂隙触发率 +35%。',
    threePieceDesc: '暗影鬼影全面解放：无视防御 +30%，背击增伤 +45%，技能自动释放引力黑洞。',
    twoPieceMods: {
      critRateBonus: 0.14,
      critDmgBonus: 0.45,
      voidRiftOnSkillChance: 0.35,
    },
    threePieceMods: {
      armorPiercePct: 0.3,
      backAttackBonus: 0.45,
      voidRiftOnSkillChance: 0.45,
      voidRiftDpsMult: 0.4,
    },
  },
  tianyu: {
    id: 'tianyu',
    name: SET_META.tianyu.name,
    tagColor: SET_META.tianyu.color,
    twoPieceDesc: '攻击同时引发冰霜寒意与连锁闪电（各 +30% 触发率），全攻击力 +15%。',
    threePieceDesc: '自然天劫降临：连锁闪电弹射 +3、碎冰伤害 +65%、流血与破招增伤全面激活。',
    twoPieceMods: {
      atkPct: 0.15,
      chillChance: 0.3,
      chainLightningChance: 0.3,
    },
    threePieceMods: {
      chainLightningBounces: 3,
      shatterDmgMult: 0.65,
      bleedChance: 0.35,
      counterBonus: 0.35,
      critDmgBonus: 0.3,
    },
  },
};

// ============================================================================
// Equipment Templates across Common / Rare / Unique / Epic / Mythic
// ============================================================================

export interface EquipmentTemplate {
  templateId: string;
  name: string;
  slot: EquipSlot;
  rarity: Rarity;
  setId?: SetId;
  classRestriction?: ClassId;
  baseAtk: number;
  baseHp: number;
  baseMp: number;
  baseCrit: number;
  desc: string;
}

export const EQUIPMENT_TEMPLATES: EquipmentTemplate[] = [
  // --- Common Starter Equipment ---
  {
    templateId: 'wpn_iron_greatsword',
    name: '精钢重刃',
    slot: 'weapon',
    rarity: 'common',
    baseAtk: 28,
    baseHp: 20,
    baseMp: 0,
    baseCrit: 0.02,
    desc: '破晓营地冒险者标配的厚重长刃，坚实可靠。',
  },
  {
    templateId: 'arm_leather_coat',
    name: '冒险者战甲',
    slot: 'armor',
    rarity: 'common',
    baseAtk: 6,
    baseHp: 90,
    baseMp: 20,
    baseCrit: 0,
    desc: '轻便耐用的深渊巡逻护甲。',
  },
  {
    templateId: 'acc_bronze_ring',
    name: '青铜誓约戒',
    slot: 'accessory',
    rarity: 'common',
    baseAtk: 8,
    baseHp: 30,
    baseMp: 25,
    baseCrit: 0.03,
    desc: '刻有最初冒险誓言的旧式青铜指环。',
  },

  // --- Rare Equipment ---
  {
    templateId: 'wpn_blood_blade',
    name: '赤血断罪剑',
    slot: 'weapon',
    rarity: 'rare',
    baseAtk: 46,
    baseHp: 40,
    baseMp: 0,
    baseCrit: 0.04,
    desc: '刀身浸染远古魔血，挥砍时带起猩红残光。',
  },
  {
    templateId: 'wpn_storm_katana',
    name: '疾风逐月太刀',
    slot: 'weapon',
    rarity: 'rare',
    baseAtk: 44,
    baseHp: 25,
    baseMp: 15,
    baseCrit: 0.07,
    desc: '剑身修长轻灵，专为极速拔刀与连续斩击锻造。',
  },
  {
    templateId: 'wpn_arcane_scepter',
    name: '星辉秘法杖',
    slot: 'weapon',
    rarity: 'rare',
    baseAtk: 45,
    baseHp: 20,
    baseMp: 45,
    baseCrit: 0.05,
    desc: '镶嵌共鸣紫晶的魔导法杖，显著提升魔力循环。',
  },
  {
    templateId: 'arm_crimson_plate',
    name: '血铁重铠',
    slot: 'armor',
    rarity: 'rare',
    baseAtk: 10,
    baseHp: 160,
    baseMp: 25,
    baseCrit: 0.01,
    desc: '能够抵御铁角督军冲撞的重型合金胸甲。',
  },
  {
    templateId: 'acc_thunder_amulet',
    name: '雷鸣护符',
    slot: 'accessory',
    rarity: 'rare',
    baseAtk: 14,
    baseHp: 50,
    baseMp: 40,
    baseCrit: 0.05,
    desc: '封存着一丝苍穹电弧的古老符石吊坠。',
  },

  // --- Unique Equipment (神器) ---
  {
    templateId: 'wpn_unique_berserk_axe',
    name: '赤渊裂魂巨剑',
    slot: 'weapon',
    rarity: 'unique',
    classRestriction: 'berserker',
    baseAtk: 74,
    baseHp: 90,
    baseMp: 0,
    baseCrit: 0.06,
    desc: '神器级重剑，每次劈砍皆携带着血气狂澜的毁灭冲击。',
  },
  {
    templateId: 'wpn_unique_lightsaber',
    name: '无痕光刃·破晓',
    slot: 'weapon',
    rarity: 'unique',
    classRestriction: 'blademaster',
    baseAtk: 70,
    baseHp: 40,
    baseMp: 30,
    baseCrit: 0.11,
    desc: '传说中剑豪所用的纯白光刃，出鞘即夺人魂魄。',
  },
  {
    templateId: 'wpn_unique_element_rod',
    name: '元素谐振魔杖',
    slot: 'weapon',
    rarity: 'unique',
    classRestriction: 'elementalist',
    baseAtk: 72,
    baseHp: 35,
    baseMp: 80,
    baseCrit: 0.08,
    desc: '凝聚冰雷暗三系魔力的秘宝法杖。',
  },
  {
    templateId: 'wpn_unique_frost_halberd',
    name: '霜誓长戟',
    slot: 'weapon',
    rarity: 'unique',
    classRestriction: 'warden',
    baseAtk: 70,
    baseHp: 120,
    baseMp: 20,
    baseCrit: 0.05,
    desc: '戟刃上凝着永不融化的寒霜，守望者以它立下不退的誓言。',
  },
  {
    templateId: 'arm_unique_titan_mail',
    name: '泰坦深渊战袍',
    slot: 'armor',
    rarity: 'unique',
    baseAtk: 18,
    baseHp: 260,
    baseMp: 50,
    baseCrit: 0.02,
    desc: '深渊巨兽遗骨打造的防具，大幅提升生存容量。',
  },
  {
    templateId: 'acc_unique_frost_heart',
    name: '冰霜女王之泪',
    slot: 'accessory',
    rarity: 'unique',
    baseAtk: 24,
    baseHp: 85,
    baseMp: 65,
    baseCrit: 0.08,
    desc: '永不融化的极寒结晶项链，闪烁着清冷蓝辉。',
  },

  // --- Epic Set 1: 战魂不灭 (mazhan) ---
  {
    templateId: 'epic_mazhan_weapon',
    name: '战魂不灭·断空战刃',
    slot: 'weapon',
    rarity: 'epic',
    setId: 'mazhan',
    baseAtk: 102,
    baseHp: 95,
    baseMp: 35,
    baseCrit: 0.1,
    desc: '【战魂不灭套装】以极高攻速与冷却缩减著称的战神武器。',
  },
  {
    templateId: 'epic_mazhan_armor',
    name: '战魂不灭·不屈胸铠',
    slot: 'armor',
    rarity: 'epic',
    setId: 'mazhan',
    baseAtk: 28,
    baseHp: 360,
    baseMp: 60,
    baseCrit: 0.04,
    desc: '【战魂不灭套装】大幅缩短技能冷却的巅峰重甲。',
  },
  {
    templateId: 'epic_mazhan_acc',
    name: '战魂不灭·时间怀表',
    slot: 'accessory',
    rarity: 'epic',
    setId: 'mazhan',
    baseAtk: 34,
    baseHp: 120,
    baseMp: 80,
    baseCrit: 0.09,
    desc: '【战魂不灭套装】拨动战斗节拍、令连招永不停歇的怀表。',
  },

  // --- Epic Set 2: 夜魇幽影 (youhun) ---
  {
    templateId: 'epic_youhun_weapon',
    name: '夜魇幽影·暗蚀之刃',
    slot: 'weapon',
    rarity: 'epic',
    setId: 'youhun',
    baseAtk: 98,
    baseHp: 60,
    baseMp: 75,
    baseCrit: 0.14,
    desc: '【夜魇幽影套装】萦绕深渊紫焰、暴击致命的魔刃。',
  },
  {
    templateId: 'epic_youhun_armor',
    name: '夜魇幽影·夜幕长袍',
    slot: 'armor',
    rarity: 'epic',
    setId: 'youhun',
    baseAtk: 32,
    baseHp: 310,
    baseMp: 110,
    baseCrit: 0.07,
    desc: '【夜魇幽影套装】以黑暗吞噬伤害的深渊轻甲。',
  },
  {
    templateId: 'epic_youhun_acc',
    name: '夜魇幽影·魂殇指环',
    slot: 'accessory',
    rarity: 'epic',
    setId: 'youhun',
    baseAtk: 38,
    baseHp: 90,
    baseMp: 95,
    baseCrit: 0.12,
    desc: '【夜魇幽影套装】放大暗影穿甲与背击爆发的秘戒。',
  },

  // --- Epic Set 3: 天穹灾厄 (tianyu) ---
  {
    templateId: 'epic_tianyu_weapon',
    name: '天穹灾厄·苍穹神兵',
    slot: 'weapon',
    rarity: 'epic',
    setId: 'tianyu',
    baseAtk: 105,
    baseHp: 85,
    baseMp: 60,
    baseCrit: 0.11,
    desc: '【天穹灾厄套装】引动雷电、寒霜与烈焰天劫的神兵。',
  },
  {
    templateId: 'epic_tianyu_armor',
    name: '天穹灾厄·雷霆法衣',
    slot: 'armor',
    rarity: 'epic',
    setId: 'tianyu',
    baseAtk: 30,
    baseHp: 340,
    baseMp: 90,
    baseCrit: 0.05,
    desc: '【天穹灾厄套装】铭刻四象自然符文的战衣。',
  },
  {
    templateId: 'epic_tianyu_acc',
    name: '天穹灾厄·天劫之眼',
    slot: 'accessory',
    rarity: 'epic',
    setId: 'tianyu',
    baseAtk: 36,
    baseHp: 110,
    baseMp: 85,
    baseCrit: 0.1,
    desc: '【天穹灾厄套装】共鸣所有元素反应的天界秘宝。',
  },

  // --- Mythic (太初神话) ---
  {
    templateId: 'mythic_dawn_breaker',
    name: '太初·破晓终焉之刃',
    slot: 'weapon',
    rarity: 'mythic',
    baseAtk: 145,
    baseHp: 140,
    baseMp: 90,
    baseCrit: 0.16,
    desc: '太初神话武器，蕴含劈开深渊黑夜的第一缕破晓神光。',
  },
  {
    templateId: 'mythic_abyss_heart',
    name: '太初·深渊契约核心',
    slot: 'accessory',
    rarity: 'mythic',
    baseAtk: 56,
    baseHp: 190,
    baseMp: 140,
    baseCrit: 0.14,
    desc: '太初神话秘宝，承载深渊本源之力的无瑕晶核。',
  },
];

// ============================================================================
// Procedural Affix Pool & Roller
// ============================================================================

interface AffixDef {
  stat: AffixStat;
  label: string;
  min: number;
  max: number;
  isPercent: boolean;
}

const AFFIX_POOL: AffixDef[] = [
  { stat: 'atk', label: '物理/魔法攻击', min: 8, max: 22, isPercent: false },
  { stat: 'atkPct', label: '全攻击力', min: 0.05, max: 0.14, isPercent: true },
  { stat: 'hp', label: '最大生命值', min: 45, max: 140, isPercent: false },
  { stat: 'mp', label: '最大魔法值', min: 25, max: 75, isPercent: false },
  { stat: 'critRate', label: '暴击率', min: 0.03, max: 0.09, isPercent: true },
  { stat: 'critDmg', label: '暴击伤害', min: 0.12, max: 0.32, isPercent: true },
  { stat: 'cdrPct', label: '冷却缩减', min: 0.04, max: 0.11, isPercent: true },
  { stat: 'atkSpeedPct', label: '攻击速度', min: 0.05, max: 0.14, isPercent: true },
  { stat: 'moveSpeedPct', label: '移动速度', min: 0.04, max: 0.12, isPercent: true },
  { stat: 'bloodDmgPct', label: '血气伤害', min: 0.08, max: 0.2, isPercent: true },
  { stat: 'thunderDmgPct', label: '雷霆伤害', min: 0.08, max: 0.2, isPercent: true },
  { stat: 'frostDmgPct', label: '冰霜伤害', min: 0.08, max: 0.2, isPercent: true },
  { stat: 'voidDmgPct', label: '虚空伤害', min: 0.08, max: 0.2, isPercent: true },
];

const RARITY_AFFIX_MULT: Record<Rarity, number> = {
  common: 0.7,
  rare: 0.9,
  unique: 1.1,
  epic: 1.35,
  mythic: 1.65,
};

let uidCounter = 1;

export function makeItemUid(prefix = 'eq'): string {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter.toString(36)}`;
}

export function rollAffixes(
  rarity: Rarity,
  rng: () => number = Math.random,
): Affix[] {
  const count = RARITY_META[rarity].affixCount;
  if (count <= 0) return [];

  const scale = RARITY_AFFIX_MULT[rarity];
  const pool = [...AFFIX_POOL];
  const result: Affix[] = [];

  for (let i = 0; i < count && pool.length > 0; i++) {
    const idx = Math.floor(rng() * pool.length);
    const def = pool.splice(idx, 1)[0];
    const raw = (def.min + rng() * (def.max - def.min)) * scale;
    const value = def.isPercent
      ? Math.round(raw * 1000) / 1000
      : Math.max(1, Math.round(raw));

    result.push({
      stat: def.stat,
      label: def.label,
      value,
      isPercent: def.isPercent,
    });
  }

  return result;
}

export function createEquipmentFromTemplate(
  templateId: string,
  opts?: {
    enhanceLevel?: number;
    rng?: () => number;
    uid?: string;
  },
): EquipmentItem {
  const tpl =
    EQUIPMENT_TEMPLATES.find((t) => t.templateId === templateId) ??
    EQUIPMENT_TEMPLATES[0];
  const rng = opts?.rng ?? Math.random;
  return {
    uid: opts?.uid ?? makeItemUid('eq'),
    templateId: tpl.templateId,
    name: tpl.name,
    slot: tpl.slot,
    rarity: tpl.rarity,
    setId: tpl.setId,
    classRestriction: tpl.classRestriction,
    baseAtk: tpl.baseAtk,
    baseHp: tpl.baseHp,
    baseMp: tpl.baseMp,
    baseCrit: tpl.baseCrit,
    enhanceLevel: Math.max(0, Math.min(FORGE_CONFIG.maxLevel, opts?.enhanceLevel ?? 0)),
    affixes: rollAffixes(tpl.rarity, rng),
    desc: tpl.desc,
    obtainedAt: Date.now(),
  };
}

export function generateEquipmentDrop(opts?: {
  rarity?: Rarity;
  slot?: EquipSlot;
  act?: number;
  classId?: ClassId;
  forceSet?: SetId;
  rng?: () => number;
}): EquipmentItem {
  const rng = opts?.rng ?? Math.random;
  const act = opts?.act ?? 1;

  let rarity: Rarity = opts?.rarity ?? 'rare';
  if (!opts?.rarity) {
    const roll = rng();
    const epicThreshold = act >= 3 ? 0.28 : act === 2 ? 0.18 : 0.1;
    const mythicThreshold = act >= 3 ? 0.06 : 0.02;
    const uniqueThreshold = act >= 2 ? 0.48 : 0.34;
    if (roll < mythicThreshold) rarity = 'mythic';
    else if (roll < mythicThreshold + epicThreshold) rarity = 'epic';
    else if (roll < mythicThreshold + epicThreshold + uniqueThreshold) rarity = 'unique';
    else rarity = 'rare';
  }

  let candidates = EQUIPMENT_TEMPLATES.filter((t) => {
    if (t.rarity !== rarity) return false;
    if (opts?.slot && t.slot !== opts.slot) return false;
    if (opts?.forceSet && t.setId !== opts.forceSet) return false;
    if (
      opts?.classId &&
      t.classRestriction &&
      t.classRestriction !== opts.classId
    ) {
      return false;
    }
    return true;
  });

  if (candidates.length === 0) {
    candidates = EQUIPMENT_TEMPLATES.filter((t) => t.rarity === rarity);
  }
  if (candidates.length === 0) {
    candidates = EQUIPMENT_TEMPLATES;
  }

  const chosen = candidates[Math.floor(rng() * candidates.length)];
  return createEquipmentFromTemplate(chosen.templateId, { rng });
}

export function createStarterEquipment(classId: ClassId): EquipmentItem[] {
  const weaponId =
    classId === 'blademaster'
      ? 'wpn_storm_katana'
      : classId === 'elementalist'
        ? 'wpn_arcane_scepter'
        : 'wpn_iron_greatsword';

  return [
    createEquipmentFromTemplate(weaponId, { uid: `starter_wpn_${classId}` }),
    createEquipmentFromTemplate('arm_leather_coat', { uid: 'starter_arm' }),
    createEquipmentFromTemplate('acc_bronze_ring', { uid: 'starter_acc' }),
  ];
}

export interface ComputedEquipmentBonuses {
  flatAtk: number;
  flatHp: number;
  flatMp: number;
  critRate: number;
  critDmg: number;
  atkPct: number;
  cdrPct: number;
  atkSpeedPct: number;
  moveSpeedPct: number;
  elementDmgPct: Record<'blood' | 'thunder' | 'frost' | 'void', number>;
  weaponEnhanceLevel: number;
  activeSets: Record<SetId, number>;
  setMods: Partial<BoonCombatMods>;
}

export function computeEquipmentBonuses(
  items: EquipmentItem[],
): ComputedEquipmentBonuses {
  let flatAtk = 0;
  let flatHp = 0;
  let flatMp = 0;
  let critRate = 0;
  let critDmg = 0;
  let atkPct = 0;
  let cdrPct = 0;
  let atkSpeedPct = 0;
  let moveSpeedPct = 0;
  let weaponEnhanceLevel = 0;

  const elementDmgPct = {
    blood: 0,
    thunder: 0,
    frost: 0,
    void: 0,
  };

  const activeSets: Record<SetId, number> = {
    mazhan: 0,
    youhun: 0,
    tianyu: 0,
  };

  for (const item of items) {
    const atkMult = 1 + item.enhanceLevel * FORGE_CONFIG.atkBonusPerLevel;
    const hpMult = 1 + item.enhanceLevel * FORGE_CONFIG.hpBonusPerLevel;

    flatAtk += Math.round(item.baseAtk * atkMult);
    flatHp += Math.round(item.baseHp * hpMult);
    flatMp += item.baseMp;
    critRate += item.baseCrit;

    if (item.slot === 'weapon') {
      weaponEnhanceLevel = Math.max(weaponEnhanceLevel, item.enhanceLevel);
    }

    if (item.setId) {
      activeSets[item.setId] += 1;
    }

    for (const affix of item.affixes) {
      switch (affix.stat) {
        case 'atk':
          flatAtk += affix.value;
          break;
        case 'atkPct':
          atkPct += affix.value;
          break;
        case 'hp':
          flatHp += affix.value;
          break;
        case 'mp':
          flatMp += affix.value;
          break;
        case 'critRate':
          critRate += affix.value;
          break;
        case 'critDmg':
          critDmg += affix.value;
          break;
        case 'cdrPct':
          cdrPct += affix.value;
          break;
        case 'atkSpeedPct':
          atkSpeedPct += affix.value;
          break;
        case 'moveSpeedPct':
          moveSpeedPct += affix.value;
          break;
        case 'bloodDmgPct':
          elementDmgPct.blood += affix.value;
          break;
        case 'thunderDmgPct':
          elementDmgPct.thunder += affix.value;
          break;
        case 'frostDmgPct':
          elementDmgPct.frost += affix.value;
          break;
        case 'voidDmgPct':
          elementDmgPct.void += affix.value;
          break;
      }
    }
  }

  const setMods: Partial<BoonCombatMods> = {};
  const setIds: SetId[] = ['mazhan', 'youhun', 'tianyu'];
  for (const sid of setIds) {
    const count = activeSets[sid];
    const def = SET_BONUSES[sid];
    if (count >= 2) {
      mergePartialMods(setMods, def.twoPieceMods);
    }
    if (count >= 3) {
      mergePartialMods(setMods, def.threePieceMods);
    }
  }

  return {
    flatAtk,
    flatHp,
    flatMp,
    critRate,
    critDmg,
    atkPct,
    cdrPct,
    atkSpeedPct,
    moveSpeedPct,
    elementDmgPct,
    weaponEnhanceLevel,
    activeSets,
    setMods,
  };
}

function mergePartialMods(
  target: Partial<BoonCombatMods>,
  src: Partial<BoonCombatMods>,
): void {
  for (const [k, v] of Object.entries(src)) {
    if (v === undefined || k === 'activeSets') continue;
    const key = k as keyof Omit<BoonCombatMods, 'activeSets'>;
    if (typeof v === 'boolean') {
      (target as Record<string, unknown>)[key] = Boolean(
        (target as Record<string, unknown>)[key] || v,
      );
    } else if (typeof v === 'number') {
      const prev = ((target as Record<string, unknown>)[key] as number | undefined) ?? 0;
      (target as Record<string, unknown>)[key] = prev + v;
    }
  }
}
