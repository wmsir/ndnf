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
// 7 Classic & v3.0 Epic Set Bonuses
// (战魂不灭 / 夜魇幽影 / 天穹灾厄 / 星火枪骑 / 圣辉壁垒 / 影煞绝命 / 熔核破军)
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
  xinghe: {
    id: 'xinghe',
    name: SET_META.xinghe.name,
    tagColor: SET_META.xinghe.color,
    twoPieceDesc: '攻击速度 +18%，暴击率 +12%，连锁闪电触发 +18%。',
    threePieceDesc: '星火弹幕解放：连锁闪电触发 +35%、弹射 +2，暴击伤害 +42%，技能伤害 +24%。',
    twoPieceMods: {
      atkSpeedPct: 0.18,
      critRateBonus: 0.12,
      chainLightningChance: 0.18,
    },
    threePieceMods: {
      chainLightningChance: 0.35,
      chainLightningBounces: 2,
      critDmgBonus: 0.42,
      skillDmgPct: 0.24,
      atkPct: 0.14,
    },
  },
  shenghui: {
    id: 'shenghui',
    name: SET_META.shenghui.name,
    tagColor: SET_META.shenghui.color,
    twoPieceDesc: '所受伤害减免 +14%，最大生命 +220，溢疗转化护盾 +55%。',
    threePieceDesc: '圣辉不朽壁垒：减伤额外 +12%，反震破招增伤 +35%，技能命中凝聚圣光护盾。',
    twoPieceMods: {
      dmgReductionPct: 0.14,
      maxHpBonus: 220,
      overhealShieldPct: 0.55,
    },
    threePieceMods: {
      dmgReductionPct: 0.12,
      counterBonus: 0.35,
      atkPct: 0.16,
      skillDmgPct: 0.2,
    },
  },
  yingsha: {
    id: 'yingsha',
    name: SET_META.yingsha.name,
    tagColor: SET_META.yingsha.color,
    twoPieceDesc: '移动速度 +14%，背击增伤 +32%，流血触发 +28%。',
    threePieceDesc: '影煞绝命：闪避触发反击斩，暴击引爆流血追加 +32% 撕裂伤，无视防御 +28%。',
    twoPieceMods: {
      moveSpeedPct: 0.14,
      backAttackBonus: 0.32,
      bleedChance: 0.28,
    },
    threePieceMods: {
      perfectDodgeCounter: true,
      critBleedBurstPct: 0.32,
      armorPiercePct: 0.28,
      critDmgBonus: 0.35,
    },
  },
  ronghe: {
    id: 'ronghe',
    name: SET_META.ronghe.name,
    tagColor: SET_META.ronghe.color,
    twoPieceDesc: '破招增伤 +28%，全攻击力 +16%，击杀引爆血焰新星。',
    threePieceDesc: '熔核破军：连击暴击率 +14%，处决/击杀引爆虚空坍缩，技能伤害 +32% 且强化破韧。',
    twoPieceMods: {
      counterBonus: 0.28,
      atkPct: 0.16,
      bloodNovaOnKill: true,
    },
    threePieceMods: {
      critRateBonus: 0.14,
      executeVoidNova: true,
      skillDmgPct: 0.32,
      lowHpAtkPct: 0.24,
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
  // --- Common Class Starter Weapons (v2.0 6 New Heroes) ---
  {
    templateId: 'wpn_starter_carbines',
    name: '赤星制式双枪',
    slot: 'weapon',
    rarity: 'common',
    classRestriction: 'gunner',
    baseAtk: 30,
    baseHp: 20,
    baseMp: 15,
    baseCrit: 0.04,
    desc: '赤星突击队标配脉冲双枪，射速稳定、换弹迅捷。',
  },
  {
    templateId: 'wpn_starter_daggers',
    name: '影钢双匕',
    slot: 'weapon',
    rarity: 'common',
    classRestriction: 'assassin',
    baseAtk: 30,
    baseHp: 15,
    baseMp: 10,
    baseCrit: 0.06,
    desc: '轻巧锋利的暗钢双匕，专为疾速近身背刺打造。',
  },
  {
    templateId: 'wpn_starter_warhammer',
    name: '破晓铁锤',
    slot: 'weapon',
    rarity: 'common',
    classRestriction: 'paladin',
    baseAtk: 29,
    baseHp: 45,
    baseMp: 10,
    baseCrit: 0.02,
    desc: '铭刻圣辉徽记的制式战锤，沉稳厚重。',
  },
  {
    templateId: 'wpn_starter_gauntlets',
    name: '黑铁活塞拳套',
    slot: 'weapon',
    rarity: 'common',
    classRestriction: 'brawler',
    baseAtk: 31,
    baseHp: 30,
    baseMp: 5,
    baseCrit: 0.04,
    desc: '装有蓄力弹簧活塞的格斗护手，出拳刚猛有力。',
  },
  {
    templateId: 'wpn_starter_recurve',
    name: '翠林反曲弓',
    slot: 'weapon',
    rarity: 'common',
    classRestriction: 'archer',
    baseAtk: 29,
    baseHp: 20,
    baseMp: 20,
    baseCrit: 0.05,
    desc: '以韧木与风羽弓弦制成的轻盈长弓，箭矢疾如流星。',
  },
  {
    templateId: 'wpn_starter_cannon',
    name: '轻型离子肩炮',
    slot: 'weapon',
    rarity: 'common',
    classRestriction: 'mecha',
    baseAtk: 31,
    baseHp: 35,
    baseMp: 20,
    baseCrit: 0.03,
    desc: '外骨骼制式等离子肩炮，兼具火力压制与稳定后坐。',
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
  // --- Rare Class Weapons (v2.0 6 New Heroes) ---
  {
    templateId: 'wpn_rare_pulse_twins',
    name: '雷鸣脉冲双枪',
    slot: 'weapon',
    rarity: 'rare',
    classRestriction: 'gunner',
    baseAtk: 46,
    baseHp: 30,
    baseMp: 25,
    baseCrit: 0.07,
    desc: '加装超频电弧枪管的双持脉冲卡宾枪，火力猛烈。',
  },
  {
    templateId: 'wpn_rare_night_fangs',
    name: '幽影毒牙双刃',
    slot: 'weapon',
    rarity: 'rare',
    classRestriction: 'assassin',
    baseAtk: 47,
    baseHp: 25,
    baseMp: 20,
    baseCrit: 0.09,
    desc: '刃身涂覆虚空秘银，专克敌人破绽。',
  },
  {
    templateId: 'wpn_rare_dawn_mace',
    name: '晨光宣誓战锤',
    slot: 'weapon',
    rarity: 'rare',
    classRestriction: 'paladin',
    baseAtk: 45,
    baseHp: 80,
    baseMp: 25,
    baseCrit: 0.04,
    desc: '圣殿骑士的黄金战锤，挥击间散播护盾圣光。',
  },
  {
    templateId: 'wpn_rare_magma_fists',
    name: '赤铜熔核拳套',
    slot: 'weapon',
    rarity: 'rare',
    classRestriction: 'brawler',
    baseAtk: 48,
    baseHp: 55,
    baseMp: 15,
    baseCrit: 0.06,
    desc: '内置熔岩蓄能环的重型拳铠，爆发惊人。',
  },
  {
    templateId: 'wpn_rare_gale_longbow',
    name: '青岚疾风长弓',
    slot: 'weapon',
    rarity: 'rare',
    classRestriction: 'archer',
    baseAtk: 46,
    baseHp: 30,
    baseMp: 35,
    baseCrit: 0.08,
    desc: '拉满弓弦即卷起霜风箭流，射程与精准兼备。',
  },
  {
    templateId: 'wpn_rare_arc_launcher',
    name: '苍穹磁暴炮',
    slot: 'weapon',
    rarity: 'rare',
    classRestriction: 'mecha',
    baseAtk: 48,
    baseHp: 70,
    baseMp: 35,
    baseCrit: 0.05,
    desc: '配备双联聚能电容的重装肩部等离子炮。',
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
    templateId: 'wpn_unique_star_carbines',
    name: '赤星超频·双子猎手',
    slot: 'weapon',
    rarity: 'unique',
    classRestriction: 'gunner',
    baseAtk: 72,
    baseHp: 55,
    baseMp: 45,
    baseCrit: 0.1,
    desc: '神器级脉冲双枪，连射电弧撕裂一切防线。',
  },
  {
    templateId: 'wpn_unique_eclipse_daggers',
    name: '织夜·永暗双牙',
    slot: 'weapon',
    rarity: 'unique',
    classRestriction: 'assassin',
    baseAtk: 73,
    baseHp: 45,
    baseMp: 35,
    baseCrit: 0.13,
    desc: '以虚空星铁锻造的影刃双匕，刀光落处无影无踪。',
  },
  {
    templateId: 'wpn_unique_solar_hammer',
    name: '圣辉·天启战锤',
    slot: 'weapon',
    rarity: 'unique',
    classRestriction: 'paladin',
    baseAtk: 71,
    baseHp: 135,
    baseMp: 45,
    baseCrit: 0.06,
    desc: '承载烈阳圣印的神器战锤，重击粉碎深渊重甲。',
  },
  {
    templateId: 'wpn_unique_volcano_gauntlets',
    name: '破军·熔核巨拳',
    slot: 'weapon',
    rarity: 'unique',
    classRestriction: 'brawler',
    baseAtk: 75,
    baseHp: 95,
    baseMp: 25,
    baseCrit: 0.09,
    desc: '以火山魔钢驱动的液压重拳套，每一击皆如雷霆炸裂。',
  },
  {
    templateId: 'wpn_unique_falcon_bow',
    name: '翠风·穿云猎弓',
    slot: 'weapon',
    rarity: 'unique',
    classRestriction: 'archer',
    baseAtk: 72,
    baseHp: 50,
    baseMp: 55,
    baseCrit: 0.12,
    desc: '游隼羽饰装点的风霜神弓，百步穿云必碎寒冰。',
  },
  {
    templateId: 'wpn_unique_titan_railcannon',
    name: '泰坦·超导磁轨炮',
    slot: 'weapon',
    rarity: 'unique',
    classRestriction: 'mecha',
    baseAtk: 74,
    baseHp: 115,
    baseMp: 60,
    baseCrit: 0.08,
    desc: '军工级外骨骼超电磁主炮，轨道轰击势不可挡。',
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
  // --- Epic Class Signature Weapons (v2.0 6 New Heroes) ---
  {
    templateId: 'epic_gunner_nova_twins',
    name: '赤星天幕·超新星双枪',
    slot: 'weapon',
    rarity: 'epic',
    setId: 'tianyu',
    classRestriction: 'gunner',
    baseAtk: 103,
    baseHp: 80,
    baseMp: 65,
    baseCrit: 0.13,
    desc: '【天穹灾厄套装】星轨能源驱动的终极双枪，弹幕如暴雨倾泻。',
  },
  {
    templateId: 'epic_assassin_night_edge',
    name: '永夜织影·噬星双刃',
    slot: 'weapon',
    rarity: 'epic',
    setId: 'youhun',
    classRestriction: 'assassin',
    baseAtk: 104,
    baseHp: 65,
    baseMp: 55,
    baseCrit: 0.16,
    desc: '【夜魇幽影套装】暗影维度铸成的绝杀双匕，暴击与背刺登峰造极。',
  },
  {
    templateId: 'epic_paladin_dawn_judgment',
    name: '烈阳圣域·裁决之锤',
    slot: 'weapon',
    rarity: 'epic',
    setId: 'mazhan',
    classRestriction: 'paladin',
    baseAtk: 102,
    baseHp: 170,
    baseMp: 65,
    baseCrit: 0.09,
    desc: '【战魂不灭套装】破晓军团圣物战锤，攻守一体无懈可击。',
  },
  {
    templateId: 'epic_brawler_core_breakers',
    name: '熔核破军·碎星拳铠',
    slot: 'weapon',
    rarity: 'epic',
    setId: 'mazhan',
    classRestriction: 'brawler',
    baseAtk: 107,
    baseHp: 120,
    baseMp: 40,
    baseCrit: 0.12,
    desc: '【战魂不灭套装】搭载过载熔炉的传说拳铠，铁拳轰碎万钧重甲。',
  },
  {
    templateId: 'epic_archer_tempest_bow',
    name: '苍穹游隼·飓风神弓',
    slot: 'weapon',
    rarity: 'epic',
    setId: 'tianyu',
    classRestriction: 'archer',
    baseAtk: 103,
    baseHp: 75,
    baseMp: 80,
    baseCrit: 0.15,
    desc: '【天穹灾厄套装】引动凛风与寒星的传说战弓，箭出万里冰封。',
  },
  {
    templateId: 'epic_mecha_omega_cannon',
    name: '泰坦纪元·终焉电磁炮',
    slot: 'weapon',
    rarity: 'epic',
    setId: 'tianyu',
    classRestriction: 'mecha',
    baseAtk: 106,
    baseHp: 150,
    baseMp: 85,
    baseCrit: 0.11,
    desc: '【天穹灾厄套装】巅峰机甲重炮系统，聚能一击贯穿战场。',
  },
  // --- Epic Set 4: 星火枪骑 (xinghe) ---
  {
    templateId: 'epic_xinghe_weapon',
    name: '星火枪骑·脉冲星轨炮',
    slot: 'weapon',
    rarity: 'epic',
    setId: 'xinghe',
    baseAtk: 104,
    baseHp: 80,
    baseMp: 70,
    baseCrit: 0.13,
    desc: '【星火枪骑套装】为高速弹幕与远程暴击打造的星轨军工武装。',
  },
  {
    templateId: 'epic_xinghe_armor',
    name: '星火枪骑·战术外甲',
    slot: 'armor',
    rarity: 'epic',
    setId: 'xinghe',
    baseAtk: 30,
    baseHp: 325,
    baseMp: 85,
    baseCrit: 0.06,
    desc: '【星火枪骑套装】轻量高机动星航战术胸甲，提升射击节奏。',
  },
  {
    templateId: 'epic_xinghe_acc',
    name: '星火枪骑·弹道核心镜',
    slot: 'accessory',
    rarity: 'epic',
    setId: 'xinghe',
    baseAtk: 37,
    baseHp: 95,
    baseMp: 85,
    baseCrit: 0.11,
    desc: '【星火枪骑套装】自动校准弱点与雷弧弹射的光学瞄准核心。',
  },

  // --- Epic Set 5: 圣辉壁垒 (shenghui) ---
  {
    templateId: 'epic_shenghui_weapon',
    name: '圣辉壁垒·晨曦圣锤',
    slot: 'weapon',
    rarity: 'epic',
    setId: 'shenghui',
    baseAtk: 100,
    baseHp: 155,
    baseMp: 60,
    baseCrit: 0.08,
    desc: '【圣辉壁垒套装】凝聚破晓圣光的重型裁决武器，稳固如山。',
  },
  {
    templateId: 'epic_shenghui_armor',
    name: '圣辉壁垒·不朽圣铠',
    slot: 'armor',
    rarity: 'epic',
    setId: 'shenghui',
    baseAtk: 26,
    baseHp: 420,
    baseMp: 75,
    baseCrit: 0.03,
    desc: '【圣辉壁垒套装】铭刻守护圣印的重型板甲，大幅提升生存与护盾。',
  },
  {
    templateId: 'epic_shenghui_acc',
    name: '圣辉壁垒·黎明圣徽',
    slot: 'accessory',
    rarity: 'epic',
    setId: 'shenghui',
    baseAtk: 32,
    baseHp: 160,
    baseMp: 80,
    baseCrit: 0.07,
    desc: '【圣辉壁垒套装】将过量治愈与斗志化为金色庇护的圣殿徽记。',
  },

  // --- Epic Set 6: 影煞绝命 (yingsha) ---
  {
    templateId: 'epic_yingsha_weapon',
    name: '影煞绝命·噬夜双锋',
    slot: 'weapon',
    rarity: 'epic',
    setId: 'yingsha',
    baseAtk: 103,
    baseHp: 65,
    baseMp: 65,
    baseCrit: 0.15,
    desc: '【影煞绝命套装】专为极限闪避反击与背刺撕裂锻造的暗影利刃。',
  },
  {
    templateId: 'epic_yingsha_armor',
    name: '影煞绝命·夜行织衣',
    slot: 'armor',
    rarity: 'epic',
    setId: 'yingsha',
    baseAtk: 34,
    baseHp: 300,
    baseMp: 95,
    baseCrit: 0.08,
    desc: '【影煞绝命套装】轻若无物的暗影斗篷，强化机动与致命一击。',
  },
  {
    templateId: 'epic_yingsha_acc',
    name: '影煞绝命·血影吊坠',
    slot: 'accessory',
    rarity: 'epic',
    setId: 'yingsha',
    baseAtk: 40,
    baseHp: 85,
    baseMp: 85,
    baseCrit: 0.13,
    desc: '【影煞绝命套装】引爆流血与虚空裂伤的暗夜刺客秘宝。',
  },

  // --- Epic Set 7: 熔核破军 (ronghe) ---
  {
    templateId: 'epic_ronghe_weapon',
    name: '熔核破军·炽核重刃',
    slot: 'weapon',
    rarity: 'epic',
    setId: 'ronghe',
    baseAtk: 108,
    baseHp: 115,
    baseMp: 45,
    baseCrit: 0.11,
    desc: '【熔核破军套装】沸腾着地心熔岩的重型破甲武装，专碎首领韧性。',
  },
  {
    templateId: 'epic_ronghe_armor',
    name: '熔核破军·锻铁战甲',
    slot: 'armor',
    rarity: 'epic',
    setId: 'ronghe',
    baseAtk: 32,
    baseHp: 375,
    baseMp: 55,
    baseCrit: 0.05,
    desc: '【熔核破军套装】越战越勇的高温核心战铠，逆境爆发惊人。',
  },
  {
    templateId: 'epic_ronghe_acc',
    name: '熔核破军·炎心护符',
    slot: 'accessory',
    rarity: 'epic',
    setId: 'ronghe',
    baseAtk: 38,
    baseHp: 130,
    baseMp: 70,
    baseCrit: 0.1,
    desc: '【熔核破军套装】将破招与处决化为毁灭冲击波的熔核印记。',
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
  const starterWeapons: Record<ClassId, string> = {
    berserker: 'wpn_iron_greatsword',
    blademaster: 'wpn_storm_katana',
    elementalist: 'wpn_arcane_scepter',
    warden: 'wpn_iron_greatsword',
    gunner: 'wpn_starter_carbines',
    assassin: 'wpn_starter_daggers',
    paladin: 'wpn_starter_warhammer',
    brawler: 'wpn_starter_gauntlets',
    archer: 'wpn_starter_recurve',
    mecha: 'wpn_starter_cannon',
  };
  const weaponId = starterWeapons[classId] ?? 'wpn_iron_greatsword';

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
    xinghe: 0,
    shenghui: 0,
    yingsha: 0,
    ronghe: 0,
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
  const setIds: SetId[] = ['mazhan', 'youhun', 'tianyu', 'xinghe', 'shenghui', 'yingsha', 'ronghe'];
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
