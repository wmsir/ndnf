import type { ClassAspectDef, ClassId } from '../types.ts';

// ============================================================================
// 12 Daedalus-Style Class Weapon / Skill Core Evolutions (4 Classes x 3 Picks)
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
};

export const ALL_ASPECTS: ClassAspectDef[] = Object.values(CLASS_ASPECTS).flat();

export const ASPECT_MAP: Record<string, ClassAspectDef> = Object.fromEntries(
  ALL_ASPECTS.map((a) => [a.id, a]),
);

export function getAspectDef(id?: string | null): ClassAspectDef | undefined {
  if (!id) return undefined;
  return ASPECT_MAP[id];
}
