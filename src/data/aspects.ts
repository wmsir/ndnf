import type { ClassAspectDef, ClassId } from '../types.ts';

// ============================================================================
// 30 Daedalus-Style Class Weapon / Skill Core Evolutions (10 Classes x 3 Picks)
// ============================================================================

export const CLASS_ASPECTS: Record<ClassId, ClassAspectDef[]> = {
  berserker: [
    {
      id: 'bsk_quake_aftershock',
      classId: 'berserker',
      name: '大地余震',
      tag: '重劈蜕变',
      icon: '🌋',
      desc: '「裂地重劈」伤害 +25%，与「血狱坠击」落地后 0.32s 额外引爆 245px 熔岩余震波（145% 攻击力 + 28 破韧）。',
    },
    {
      id: 'bsk_mobile_vortex',
      classId: 'berserker',
      name: '狂澜血涡',
      tag: '旋风流',
      icon: '🌀',
      desc: '「血涡吞噬斩」施放时高速突进撕裂敌阵，打击次数 +2、吸附范围 +70px，冷却缩减 25%。',
    },
    {
      id: 'bsk_crimson_cleaver',
      classId: 'berserker',
      name: '血怒裂空',
      tag: '普攻蜕变',
      icon: '🪓',
      desc: '普攻第 3、4 段额外挥出穿透猩红血刃波（110% 攻击力 + 必附流血）；生命低于 65% 时攻速 +22%。',
    },
  ],

  blademaster: [
    {
      id: 'bm_double_iaido',
      classId: 'blademaster',
      name: '双影居合',
      tag: '居合流',
      icon: '⚡',
      desc: '「居合·断影」追加瞬移穿身与 0.24s 二段返身剑闪（135% 范围斩击 + 26 破韧），冷却缩减 20%。',
    },
    {
      id: 'bm_phantom_blades',
      classId: 'blademaster',
      name: '万剑飞刃',
      tag: '普攻蜕变',
      icon: '🗡️',
      desc: '普攻第 2、4 段自动发射穿透流光飞剑（88% 攻击力并附加感电），普通连击伤害 +14%。',
    },
    {
      id: 'bm_aerial_tempest',
      classId: 'blademaster',
      name: '苍穹疾影',
      tag: '空战流',
      icon: '🌪️',
      desc: '空中连斩与「雷刃天降」伤害 +40% 且必触发连锁闪电；全方向闪避冷却缩短 0.14 秒。',
    },
  ],

  elementalist: [
    {
      id: 'ele_trishot_fan',
      classId: 'elementalist',
      name: '三叉星弹',
      tag: '普攻蜕变',
      icon: '✨',
      desc: '普攻元素法球蜕变为三叉扇形齐射（主弹全额伤害 + 上下双翼 55% 副弹），大幅强化清群与压制力。',
    },
    {
      id: 'ele_twin_singularity',
      classId: 'elementalist',
      name: '双星坍缩',
      tag: '黑洞流',
      icon: '🕳️',
      desc: '虚空裂隙结束时必定触发 165% 攻击力向心坍缩与 30 破韧；技能命中敌人额外回复 8 点魔力。',
    },
    {
      id: 'ele_frost_overload',
      classId: 'elementalist',
      name: '极冰雷涌',
      tag: '元素爆发',
      icon: '🌩️',
      desc: '「寒晶绽放」范围 +35% 并加速冻结；「苍雷审判」额外召唤 2 道追踪落雷轰击附近目标（每道 95% 攻击力）。',
    },
  ],

  warden: [
    {
      id: 'wd_glacial_lance',
      classId: 'warden',
      name: '冰爆投枪',
      tag: '投枪流',
      icon: '🐺',
      desc: '「霜狼投枪」穿透命中时引爆 220px 极寒冰爆阵（145% 攻击力 + 28 破韧 + 2 层寒意），冷却缩减 22%。',
    },
    {
      id: 'wd_fissure_surge',
      classId: 'warden',
      name: '冰河连涌',
      tag: '重击流',
      icon: '🏔️',
      desc: '「冰河裂地」冲击段数 +2、延伸距离 +30%；普攻第 4 段额外唤起前方冰河震荡波（115% 攻击力）。',
    },
    {
      id: 'wd_aegis_counter',
      classId: 'warden',
      name: '凛冬反震',
      tag: '壁垒流',
      icon: '🛡️',
      desc: '「凛风旋戟」期间额外获得 25% 减伤并释放寒霜冲击波；极限闪避自动触发 230px 碎冰反击。',
    },
  ],

  gunner: [
    {
      id: 'gun_hyper_spread',
      classId: 'gunner',
      name: '超频散射',
      tag: '弹幕流',
      icon: '🔫',
      desc: '普攻脉冲突袭伤害 +18%；「双星连射」与普攻第 4 段暴击率 +14% 并必定激发连锁感电。',
    },
    {
      id: 'gun_napalm_shells',
      classId: 'gunner',
      name: '高爆燃烧弹',
      tag: '爆破流',
      icon: '💥',
      desc: '「破片震撼弹」与「觉醒·赤星天幕火网」伤害 +28%，命中必附撕裂流血并额外造成 +24 破韧。',
    },
    {
      id: 'gun_orbital_overclock',
      classId: 'gunner',
      name: '轨道充能',
      tag: '激光流',
      icon: '🛰️',
      desc: '「轨道粒子束」伤害 +35% 并无视目标 30% 防御；技能命中敌人额外回复 10 点魔力。',
    },
  ],

  assassin: [
    {
      id: 'asn_lethal_backstab',
      classId: 'assassin',
      name: '致命背刺',
      tag: '背击流',
      icon: '🗡️',
      desc: '背击与破招伤害额外 +35%，暴击伤害 +30%，「影步瞬斩」触发必暴击与高额穿甲。',
    },
    {
      id: 'asn_void_shuriken',
      classId: 'assassin',
      name: '虚空暗星',
      tag: '暗器流',
      icon: '✴️',
      desc: '「暗星手里剑」与普攻连斩伤害 +20%，命中额外施加虚空印记并造成 +18 破韧。',
    },
    {
      id: 'asn_phantom_dance',
      classId: 'assassin',
      name: '影舞连环',
      tag: '影袭流',
      icon: '🌑',
      desc: '「镜影分身阵」与「弧月升龙踢」伤害 +30%，空中连击与坠击伤害 +32% 并附带虚空余震。',
    },
  ],

  paladin: [
    {
      id: 'pal_aegis_radiance',
      classId: 'paladin',
      name: '光辉壁垒',
      tag: '圣盾流',
      icon: '🛡️',
      desc: '技能凝聚的圣光护盾量提升 50%（上限 28% 最大生命），「圣光庇护环」命中额外回复 6% 最大生命。',
    },
    {
      id: 'pal_solar_hammer',
      classId: 'paladin',
      name: '烈阳重锤',
      tag: '裁决流',
      icon: '🔨',
      desc: '「晨曦裁决锤」与普攻第 4 段伤害 +32%、额外 +26 破韧，并必定点燃烈阳撕裂。',
    },
    {
      id: 'pal_judgment_storm',
      classId: 'paladin',
      name: '天罚圣雷',
      tag: '圣雷流',
      icon: '⚡',
      desc: '「裁决圣枪」与「圣盾冲锋」伤害 +26%，命中必定激发天罚连锁闪电弹射周围目标。',
    },
  ],

  brawler: [
    {
      id: 'brw_dragon_combo',
      classId: 'brawler',
      name: '炎龙连打',
      tag: '连拳流',
      icon: '🥊',
      desc: '「炎陨升龙拳」与「爆燃百裂拳」伤害 +28%，破招命中时额外造成 +30% 压制重击。',
    },
    {
      id: 'brw_magma_quake',
      classId: 'brawler',
      name: '熔岩震荡',
      tag: '震击流',
      icon: '🌋',
      desc: '「裂地震击」与空中坠击伤害 +35% 并附加 +26 破韧与熔岩出血。',
    },
    {
      id: 'brw_iron_will',
      classId: 'brawler',
      name: '不屈铁躯',
      tag: '刚体流',
      icon: '🔥',
      desc: '「刚体反震」与技能硬刚期间额外 +14% 减伤；生命越低拳击伤害越高（最高额外 +26%）。',
    },
  ],

  archer: [
    {
      id: 'arc_gale_snipe',
      classId: 'archer',
      name: '穿云鹰眼',
      tag: '狙击流',
      icon: '🎯',
      desc: '远距鹰眼增伤上限提升至 +38%；「穿云狙击」伤害 +35% 并无视目标 35% 防御。',
    },
    {
      id: 'arc_frost_volley',
      classId: 'archer',
      name: '极寒箭幕',
      tag: '冰矢流',
      icon: '❄️',
      desc: '「疾风三连矢」与「翻跃冰霜箭」必附加双层极寒，碎冰爆破伤害额外提升 +25%。',
    },
    {
      id: 'arc_hurricane_rain',
      classId: 'archer',
      name: '飓风箭雨',
      tag: '箭雨流',
      icon: '🏹',
      desc: '「翠风箭雨」与「觉醒·苍穹飓风万矢」伤害 +30%，暴击命中额外回复 8 点魔力。',
    },
  ],

  mecha: [
    {
      id: 'mec_heavy_ordnance',
      classId: 'mecha',
      name: '重装炮火',
      tag: '重炮流',
      icon: '🚀',
      desc: '「等离子重炮」与「追踪蜂群导弹」伤害 +30% 且额外 +24 破韧；普攻炮弹伤害 +16%。',
    },
    {
      id: 'mec_railgun_overload',
      classId: 'mecha',
      name: '磁轨过载',
      tag: '电磁流',
      icon: '⚡',
      desc: '「超电磁磁轨炮」与「浮游炮支援」伤害 +36%、无视 35% 防御并必激发连锁感电。',
    },
    {
      id: 'mec_reactive_armor',
      classId: 'mecha',
      name: '反应装甲',
      tag: '堡垒流',
      icon: '🤖',
      desc: '外骨骼减伤提升至 24%，施放重型技能命中时凝聚能量护盾（上限 22% 最大生命）。',
    },
  ],
};

export const ALL_ASPECTS: ClassAspectDef[] = Object.values(CLASS_ASPECTS).flat();

export const ASPECT_MAP: Record<string, ClassAspectDef> = Object.fromEntries(
  ALL_ASPECTS.map((a) => [a.id, a]),
);

export function getAspectDef(id?: string | null): ClassAspectDef | undefined {
  if (!id) return undefined;
  return ASPECT_MAP[id];
}
