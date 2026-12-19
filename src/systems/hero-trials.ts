import { HERO_TRIAL_FLOORS } from '../data/constants.ts';
import type { ClassId, EnemyId, SaveData } from '../types.ts';

export { HERO_TRIAL_FLOORS } from '../data/constants.ts';

/**
 * Hero Trial Tower (职业试炼塔 · v3.0.0)
 *
 * 10 Playable Heroes × 5 Escalating Floors = 50 Bespoke Trial Floors.
 * Each floor tests a signature facet of the class kit (combo pacing, burst blitz,
 * crowd control, elite gauntlet, and an apex nemesis boss duel).
 */

export type HeroTrialRuleTag =
  | 'combo_mastery'
  | 'speed_blitz'
  | 'horde_survival'
  | 'elite_gauntlet'
  | 'boss_duel';

export interface HeroTrialCondition {
  id: string;
  label: string;
  desc: string;
  ruleTag: HeroTrialRuleTag;
  timeLimitSec?: number;
  startHpRatio?: number;
  playerAtkPct?: number;
  playerCdrPct?: number;
  playerCritBonus?: number;
  enemyHpMult: number;
  enemyAtkMult: number;
}

export interface HeroTrialWaveSpec {
  enemies: Array<{ id: EnemyId; count: number; isElite?: boolean }>;
}

export interface HeroTrialFloorSpec {
  id: string;
  classId: ClassId;
  heroName: string;
  towerName: string;
  floor: number; // 1..5
  title: string;
  subtitle: string;
  objectiveDesc: string;
  bgKey: string;
  act: number; // 1..5
  seed: number;
  waves: HeroTrialWaveSpec[];
  bossId?: EnemyId;
  condition: HeroTrialCondition;
  rewards: {
    gold: number;
    crystals: number;
    shards: number;
    reforgeCores: number;
    firstClearBadge?: string;
  };
}

export interface HeroTrialTowerMeta {
  classId: ClassId;
  heroName: string;
  towerName: string;
  themeColor: string;
  signatureTag: string;
  nemesisBoss: EnemyId;
  nemesisTitle: string;
  floorTitles: [string, string, string, string, string];
  floorSubtitles: [string, string, string, string, string];
  floorObjectives: [string, string, string, string, string];
  f1Vanguard: EnemyId;
  f2Flanker: EnemyId;
  f3Swarm: EnemyId;
  f4Guard: EnemyId;
  synergyBonus: { playerAtkPct?: number; playerCdrPct?: number; playerCritBonus?: number };
}

const ALL_CLASS_IDS: readonly ClassId[] = [
  'berserker',
  'blademaster',
  'elementalist',
  'warden',
  'gunner',
  'assassin',
  'paladin',
  'brawler',
  'archer',
  'mecha',
];

const TOWER_DEFINITIONS: Record<ClassId, HeroTrialTowerMeta> = {
  berserker: {
    classId: 'berserker',
    heroName: '猩红断刃',
    towerName: '熔铁血战塔',
    themeColor: '#ff6b3d',
    signatureTag: '重剑霸体 · 残血狂斩',
    nemesisBoss: 'boss_tau',
    nemesisTitle: '铁角督军·熔铁对决',
    floorTitles: ['血气初燃', '裂地破阵', '熔炉血海', '重盾碾碎', '铁角宿命战'],
    floorSubtitles: ['重刃压制基础连段', '限时破甲速杀', '四波魔潮以血养战', '双波重甲精英车轮战', '与铁角督军的正面死斗'],
    floorObjectives: [
      '善用裂地重劈与血涡吸附，干净利落击溃前哨魔物。',
      '55 秒内用赤刃爆发清场，感受重剑高额破甲收益。',
      '顶住连续四波突袭，借血气续航越战越勇。',
      '绕背或破韧撕裂重盾卫戍精英防线。',
      '在熔铁竞技场正面击溃铁角督军，夺取猩红宗师徽章。',
    ],
    f1Vanguard: 'goblin',
    f2Flanker: 'lugaru',
    f3Swarm: 'abyss_demon',
    f4Guard: 'shield_warden',
    synergyBonus: { playerAtkPct: 0.14 },
  },
  blademaster: {
    classId: 'blademaster',
    heroName: '流光剑客',
    towerName: '断空剑阁',
    themeColor: '#66d9ff',
    signatureTag: '居合断影 · 极速连斩',
    nemesisBoss: 'boss_astral_phantom',
    nemesisTitle: '星陨秘影·镜剑终试',
    floorTitles: ['拔剑式', '流光疾斩', '千刃剑雨', '破法剑阵', '断空斩星影'],
    floorSubtitles: ['居合起手连击节奏', '55 秒极速剑道冲刺', '浮空千刃压制群敌', '击穿秘法召唤与重盾', '与星陨秘影争夺瞬斩先机'],
    floorObjectives: [
      '用升龙与居合保持高连击评价，斩尽林海斥候。',
      '55 秒内以雷光贯阵极速收割所有波次。',
      '在密集攻势中利用残影千刃舞稳控战场。',
      '优先瞬杀深渊唤魔者，逐一瓦解精英护卫。',
      '识破星陨秘影的分身瞬移，以万刃归一终结试炼。',
    ],
    f1Vanguard: 'lugaru',
    f2Flanker: 'goblin_thrower',
    f3Swarm: 'assault_trooper',
    f4Guard: 'abyss_caller',
    synergyBonus: { playerCritBonus: 0.12 },
  },
  elementalist: {
    classId: 'elementalist',
    heroName: '虚咒术士',
    towerName: '星渊秘术塔',
    themeColor: '#b46bff',
    signatureTag: '元素聚怪 · 黑洞湮灭',
    nemesisBoss: 'boss_abyss_lord',
    nemesisTitle: '深渊魔君·虚空共振',
    floorTitles: ['星火引咒', '苍雷速裁', '奇点风暴', '秘法围剿', '星渊吞噬王座'],
    floorSubtitles: ['寒晶与苍雷连锁控场', '55 秒法术倾泻速清', '虚空黑洞聚杀海量魔军', '高压炮台与精英法阵', '与深渊魔君正面对轰奥术'],
    floorObjectives: [
      '利用寒晶绽放控场，保持安全距离施放湮灭星束。',
      '55 秒内以高频技能循环清空废墟敌群。',
      '用虚空黑洞将四波魔潮聚拢后一次性轰灭。',
      '优先拔除炮台碉堡与唤魔精英，稳住施法空间。',
      '用星渊陨灭之雨击溃深渊魔君，登顶秘术之巅。',
    ],
    f1Vanguard: 'goblin_thrower',
    f2Flanker: 'abyss_demon',
    f3Swarm: 'lugaru',
    f4Guard: 'turret_bunker',
    synergyBonus: { playerCdrPct: 0.16 },
  },
  warden: {
    classId: 'warden',
    heroName: '霜戟守望',
    towerName: '凛冬卫戍塔',
    themeColor: '#8ce9ff',
    signatureTag: '冰枪破阵 · 极寒碎冰',
    nemesisBoss: 'boss_frost_archon',
    nemesisTitle: '苍穹执政官·极夜冰封',
    floorTitles: ['寒枪初鸣', '旋戟疾突', '永冬防线', '冰河裂阵', '霜星执政终战'],
    floorSubtitles: ['长戟距离压制与叠寒', '55 秒寒霜碎冰速通', '四波突袭稳守霜域', '冰封重甲与精英突击队', '与苍穹执政官决战冰穹'],
    floorObjectives: [
      '发挥长戟纵深优势，叠加寒霜后引爆碎冰清场。',
      '55 秒内以霜狼投枪与凛风旋戟迅捷破关。',
      '在四波敌群围攻下稳固冰控节奏，寸步不让。',
      '打断精英护卫攻势，击溃双波高塔守卫。',
      '以永冬极夜冰封正面击败苍穹执政官。',
    ],
    f1Vanguard: 'goblin',
    f2Flanker: 'shield_warden',
    f3Swarm: 'abyss_demon',
    f4Guard: 'assault_trooper',
    synergyBonus: { playerCdrPct: 0.12, playerAtkPct: 0.08 },
  },
  gunner: {
    classId: 'gunner',
    heroName: '赤星游侠',
    towerName: '赤星火力塔',
    themeColor: '#ff9a3c',
    signatureTag: '滑铲扫射 · 轨道压制',
    nemesisBoss: 'boss_sky_gunship',
    nemesisTitle: '武装空艇·制空火力战',
    floorTitles: ['双枪校射', '滑铲急袭', '弹幕防线', '炮火反制', '绯红鹰隼击坠'],
    floorSubtitles: ['移动射击与手雷控场', '55 秒高机动清剿', '四波火力倾泻不间断', '对决敌军碉堡与突击兵', '正面击落武装空艇绯红鹰隼'],
    floorObjectives: [
      '保持走位拉扯，用双星连射与震撼弹掌控距离。',
      '55 秒内借滑铲扫射与轨道粒子束快速清关。',
      '在火网掩护下压制四波突击魔物。',
      '击毁装甲碉堡与重装精英，夺取火力制高点。',
      '躲避空艇轰炸并倾泻赤星天幕火网将其击坠。',
    ],
    f1Vanguard: 'assault_trooper',
    f2Flanker: 'goblin_thrower',
    f3Swarm: 'turret_bunker',
    f4Guard: 'shield_warden',
    synergyBonus: { playerCritBonus: 0.12, playerCdrPct: 0.08 },
  },
  assassin: {
    classId: 'assassin',
    heroName: '影刃织夜',
    towerName: '永夜暗影塔',
    themeColor: '#c066ff',
    signatureTag: '影步背刺 · 暴击处决',
    nemesisBoss: 'boss_astral_phantom',
    nemesisTitle: '星陨秘影·暗影猎杀',
    floorTitles: ['暗影突袭', '瞬影斩首', '镜影杀阵', '猎杀精英队', '永夜双影对决'],
    floorSubtitles: ['背击暴杀基础试炼', '55 秒极限爆发清场', '分身阵中穿梭收割', '逐个斩首高危精英', '于暗影裂隙猎杀星陨秘影'],
    floorObjectives: [
      '善用影步瞬斩绕背输出，触发高额背击暴击。',
      '55 秒内依靠镜影分身与手里剑完成极速斩首。',
      '灵巧闪避四波围剿，以高频爆发压制群敌。',
      '优先击杀深渊唤魔者与重装精英，避免陷入缠斗。',
      '在同等高速的生死对决中击杀星陨秘影。',
    ],
    f1Vanguard: 'lugaru',
    f2Flanker: 'abyss_caller',
    f3Swarm: 'assault_trooper',
    f4Guard: 'shield_warden',
    synergyBonus: { playerCritBonus: 0.16 },
  },
  paladin: {
    classId: 'paladin',
    heroName: '圣辉裁决',
    towerName: '破晓圣殿塔',
    themeColor: '#ffe066',
    signatureTag: '圣盾冲锋 · 烈阳天罚',
    nemesisBoss: 'boss_abyss_lord',
    nemesisTitle: '深渊魔君·破晓圣裁',
    floorTitles: ['圣盾立誓', '晨曦突进', '庇护圣域', '异端清算', '王座最终裁决'],
    floorSubtitles: ['盾击破防与圣光续航', '55 秒圣枪疾冲破敌', '圣光庇护环稳抗四波魔潮', '击碎精英重盾与暗影法师', '以烈阳天罚净化深渊魔君'],
    floorObjectives: [
      '用圣盾冲锋打破敌阵并接晨曦裁决锤重击。',
      '55 秒内贯穿废墟防线，速清所有魔物。',
      '开启圣光庇护环稳扎稳打，净化四波深渊狂潮。',
      '以圣枪击破精英护盾，不给唤魔者喘息之机。',
      '直面深渊王座终焉魔君，宣告破晓圣裁降临。',
    ],
    f1Vanguard: 'goblin',
    f2Flanker: 'abyss_demon',
    f3Swarm: 'shield_warden',
    f4Guard: 'abyss_caller',
    synergyBonus: { playerAtkPct: 0.1, playerCdrPct: 0.1 },
  },
  brawler: {
    classId: 'brawler',
    heroName: '烈拳破军',
    towerName: '熔核武道塔',
    themeColor: '#ff4757',
    signatureTag: '百裂连打 · 刚体反震',
    nemesisBoss: 'boss_iron_fortress',
    nemesisTitle: '铁穹堡垒·赤手破铁',
    floorTitles: ['起手破军', '疾风百裂', '刚体镇群魔', '铁壁碎甲', '赤拳轰碎要塞'],
    floorSubtitles: ['升龙浮空接百裂连击', '55 秒近身猛攻速清', '以刚体反震硬撼四波围攻', '近身碎盾瓦解重装精英', '用熔核铁拳轰塌铁穹堡垒'],
    floorObjectives: [
      '用炎陨升龙拳挑空敌军，无缝衔接爆燃百裂拳。',
      '55 秒内贴身压制，用裂地震击迅速终结敌群。',
      '借助刚体反震硬抗冲击，在混战中打满连击。',
      '近身破除重盾卫戍防御并粉碎碉堡火力网。',
      '以血肉铁拳正面轰碎熔铁堡垒核心。',
    ],
    f1Vanguard: 'goblin',
    f2Flanker: 'lugaru',
    f3Swarm: 'shield_warden',
    f4Guard: 'turret_bunker',
    synergyBonus: { playerAtkPct: 0.12, playerCritBonus: 0.08 },
  },
  archer: {
    classId: 'archer',
    heroName: '翠风游隼',
    towerName: '苍穹猎场塔',
    themeColor: '#52e088',
    signatureTag: '翻跃风筝 · 穿云狙杀',
    nemesisBoss: 'boss_magma_scorpion',
    nemesisTitle: '熔岩巨蝎·穿甲狙猎',
    floorTitles: ['林海试弓', '穿云速猎', '翠风箭幕', '远距点杀', '巨蝎弱点猎杀'],
    floorSubtitles: ['冰霜翻跃与疾风连射', '55 秒穿透箭雨速清', '四波猛兽猎场游击战', '远程狙杀精英与重炮', '击破熔岩机械巨蝎甲壳'],
    floorObjectives: [
      '利用翻跃冰霜箭拉开距离，稳健射杀追击魔物。',
      '55 秒内用穿云狙击贯穿直线敌群，抢占先机。',
      '以翠风箭雨覆盖全场，掌控四波围猎节奏。',
      '远距离精准点杀唤魔者与炮台碉堡。',
      '规避巨蝎钳击与熔岩射线，以苍穹飓风万矢斩获猎王称号。',
    ],
    f1Vanguard: 'lugaru',
    f2Flanker: 'goblin_thrower',
    f3Swarm: 'abyss_demon',
    f4Guard: 'turret_bunker',
    synergyBonus: { playerCritBonus: 0.14 },
  },
  mecha: {
    classId: 'mecha',
    heroName: '机甲炮师',
    towerName: '泰坦工坊塔',
    themeColor: '#4fd2ff',
    signatureTag: '浮游支援 · 饱和轰炸',
    nemesisBoss: 'boss_orbital_dreadnought',
    nemesisTitle: '轨道炮舰·泰坦炮战',
    floorTitles: ['重炮试射', '磁轨速清', '蜂群火力网', '重装攻防战', '轨道主力舰炮决'],
    floorSubtitles: ['等离子重炮与浮游炮协同', '55 秒超电磁磁轨扫荡', '四波饱和轰炸守阵', '硬撼装甲碉堡与突击精英', '与苍穹轨道炮舰展开旗舰炮战'],
    floorObjectives: [
      '展开浮游炮支援，配合等离子重炮轰碎前沿敌阵。',
      '55 秒内用磁轨炮与追踪导弹迅猛清空废墟。',
      '持续倾泻饱和火力，粉碎四波重装增援。',
      '正面压制敌军炮台与盾卫精英，夺取火力主导权。',
      '以泰坦饱和轰炸击沉苍穹轨道炮舰。',
    ],
    f1Vanguard: 'assault_trooper',
    f2Flanker: 'turret_bunker',
    f3Swarm: 'shield_warden',
    f4Guard: 'abyss_caller',
    synergyBonus: { playerAtkPct: 0.1, playerCdrPct: 0.12 },
  },
};

export const HERO_TRIAL_TOWERS: Record<
  ClassId,
  { classId: ClassId; heroName: string; towerName: string; themeColor: string; signatureTag: string }
> = Object.fromEntries(
  ALL_CLASS_IDS.map((cid) => {
    const t = TOWER_DEFINITIONS[cid];
    return [
      cid,
      {
        classId: cid,
        heroName: t.heroName,
        towerName: t.towerName,
        themeColor: t.themeColor,
        signatureTag: t.signatureTag,
      },
    ];
  }),
) as Record<
  ClassId,
  { classId: ClassId; heroName: string; towerName: string; themeColor: string; signatureTag: string }
>;

const FLOOR_BG_KEYS = ['bg-forest', 'bg-ruins', 'bg-volcano', 'bg-citadel', 'bg-abyss'] as const;

function buildFloorsForClass(classId: ClassId, classIndex: number): HeroTrialFloorSpec[] {
  const meta = TOWER_DEFINITIONS[classId];
  const baseSeed = 90000 + classIndex * 100;

  const floorSpecs: HeroTrialFloorSpec[] = [
    // Floor 1 — Combo & Kit Mastery
    {
      id: `trial_${classId}_f1`,
      classId,
      heroName: meta.heroName,
      towerName: meta.towerName,
      floor: 1,
      title: `第 1 层 · ${meta.floorTitles[0]}`,
      subtitle: meta.floorSubtitles[0],
      objectiveDesc: meta.floorObjectives[0],
      bgKey: FLOOR_BG_KEYS[0],
      act: 1,
      seed: baseSeed + 1,
      waves: [
        { enemies: [{ id: meta.f1Vanguard, count: 4 }, { id: meta.f2Flanker, count: 2 }] },
        { enemies: [{ id: meta.f1Vanguard, count: 3 }, { id: 'elite_lugaru', count: 1, isElite: true }] },
      ],
      condition: {
        id: `${classId}_f1_combo`,
        label: '职业节奏试炼',
        desc: '敌军生命 1.00× / 攻击 0.95×，熟悉职业核心连招与技能衔接。',
        ruleTag: 'combo_mastery',
        enemyHpMult: 1.0,
        enemyAtkMult: 0.95,
      },
      rewards: { gold: 180, crystals: 20, shards: 3, reforgeCores: 0 },
    },

    // Floor 2 — Speed Blitz with Class Synergy Boost
    {
      id: `trial_${classId}_f2`,
      classId,
      heroName: meta.heroName,
      towerName: meta.towerName,
      floor: 2,
      title: `第 2 层 · ${meta.floorTitles[1]}`,
      subtitle: meta.floorSubtitles[1],
      objectiveDesc: meta.floorObjectives[1],
      bgKey: FLOOR_BG_KEYS[1],
      act: 2,
      seed: baseSeed + 2,
      waves: [
        { enemies: [{ id: meta.f2Flanker, count: 4 }, { id: meta.f1Vanguard, count: 2 }] },
        { enemies: [{ id: meta.f2Flanker, count: 3 }, { id: meta.f3Swarm, count: 2 }, { id: 'elite_lugaru', count: 1, isElite: true }] },
      ],
      condition: {
        id: `${classId}_f2_blitz`,
        label: '55 秒极速突击',
        desc: '激活职业专精增益（攻/暴/冷却强化），在 55 秒时限内极速清场！',
        ruleTag: 'speed_blitz',
        timeLimitSec: 55,
        ...meta.synergyBonus,
        enemyHpMult: 1.15,
        enemyAtkMult: 1.08,
      },
      rewards: { gold: 260, crystals: 30, shards: 5, reforgeCores: 1 },
    },

    // Floor 3 — Multi-Wave Horde Survival
    {
      id: `trial_${classId}_f3`,
      classId,
      heroName: meta.heroName,
      towerName: meta.towerName,
      floor: 3,
      title: `第 3 层 · ${meta.floorTitles[2]}`,
      subtitle: meta.floorSubtitles[2],
      objectiveDesc: meta.floorObjectives[2],
      bgKey: FLOOR_BG_KEYS[2],
      act: 3,
      seed: baseSeed + 3,
      waves: [
        { enemies: [{ id: meta.f3Swarm, count: 4 }, { id: meta.f1Vanguard, count: 2 }] },
        { enemies: [{ id: meta.f3Swarm, count: 3 }, { id: meta.f4Guard, count: 2 }] },
        { enemies: [{ id: meta.f2Flanker, count: 3 }, { id: meta.f3Swarm, count: 2 }, { id: 'elite_lugaru', count: 1, isElite: true }] },
      ],
      condition: {
        id: `${classId}_f3_horde`,
        label: '狂潮生存试炼',
        desc: '三波连环高密攻势（敌军生命 1.32× / 攻击 1.22×），考验控场与续航。',
        ruleTag: 'horde_survival',
        enemyHpMult: 1.32,
        enemyAtkMult: 1.22,
      },
      rewards: { gold: 360, crystals: 45, shards: 8, reforgeCores: 1 },
    },

    // Floor 4 — Elite Gauntlet
    {
      id: `trial_${classId}_f4`,
      classId,
      heroName: meta.heroName,
      towerName: meta.towerName,
      floor: 4,
      title: `第 4 层 · ${meta.floorTitles[3]}`,
      subtitle: meta.floorSubtitles[3],
      objectiveDesc: meta.floorObjectives[3],
      bgKey: FLOOR_BG_KEYS[3],
      act: 4,
      seed: baseSeed + 4,
      waves: [
        {
          enemies: [
            { id: meta.f4Guard, count: 2, isElite: true },
            { id: meta.f3Swarm, count: 3 },
          ],
        },
        {
          enemies: [
            { id: 'shield_warden', count: 1, isElite: true },
            { id: 'abyss_caller', count: 1, isElite: true },
            { id: 'assault_trooper', count: 3 },
          ],
        },
      ],
      condition: {
        id: `${classId}_f4_elites`,
        label: '精英护卫车轮战',
        desc: '双波双精英精锐编队（生命 1.52× / 攻击 1.38×），75 秒内全歼晋级顶层！',
        ruleTag: 'elite_gauntlet',
        timeLimitSec: 75,
        ...meta.synergyBonus,
        enemyHpMult: 1.52,
        enemyAtkMult: 1.38,
      },
      rewards: { gold: 480, crystals: 65, shards: 12, reforgeCores: 2 },
    },

    // Floor 5 — Apex Nemesis Boss Duel
    {
      id: `trial_${classId}_f5`,
      classId,
      heroName: meta.heroName,
      towerName: meta.towerName,
      floor: 5,
      title: `第 5 层 · ${meta.floorTitles[4]}`,
      subtitle: meta.nemesisTitle,
      objectiveDesc: meta.floorObjectives[4],
      bgKey: FLOOR_BG_KEYS[4],
      act: 5,
      seed: baseSeed + 5,
      waves: [{ enemies: [{ id: meta.nemesisBoss, count: 1 }] }],
      bossId: meta.nemesisBoss,
      condition: {
        id: `${classId}_f5_boss`,
        label: '顶层宿敌首领终试',
        desc: `单挑职业宿敌首领「${meta.nemesisTitle}」（生命 1.75× / 攻击 1.52×），通关授予职业试炼宗师徽章！`,
        ruleTag: 'boss_duel',
        ...meta.synergyBonus,
        enemyHpMult: 1.75,
        enemyAtkMult: 1.52,
      },
      rewards: {
        gold: 700,
        crystals: 110,
        shards: 20,
        reforgeCores: 3,
        firstClearBadge: `${meta.heroName}·试炼宗师`,
      },
    },
  ];

  return floorSpecs;
}

export const HERO_TRIAL_FLOORS_BY_CLASS: Record<ClassId, readonly HeroTrialFloorSpec[]> = Object.fromEntries(
  ALL_CLASS_IDS.map((cid, idx) => [cid, buildFloorsForClass(cid, idx)]),
) as unknown as Record<ClassId, readonly HeroTrialFloorSpec[]>;

export const ALL_HERO_TRIAL_FLOORS: readonly HeroTrialFloorSpec[] = ALL_CLASS_IDS.flatMap(
  (cid) => HERO_TRIAL_FLOORS_BY_CLASS[cid],
);

export const HERO_TRIAL_TOTAL_FLOORS = ALL_HERO_TRIAL_FLOORS.length; // 50

export function getHeroTrialFloorsForClass(classId: ClassId): readonly HeroTrialFloorSpec[] {
  return HERO_TRIAL_FLOORS_BY_CLASS[classId] ?? HERO_TRIAL_FLOORS_BY_CLASS.berserker;
}

export function getHeroTrialSpec(classId: ClassId, floor: number): HeroTrialFloorSpec {
  const floors = getHeroTrialFloorsForClass(classId);
  const clamped = Math.max(1, Math.min(HERO_TRIAL_FLOORS, Math.round(floor || 1)));
  return floors[clamped - 1] ?? floors[0];
}

export function getHeroTrialMaxFloor(save: SaveData, classId: ClassId): number {
  const raw = save.records.heroTrialMaxFloor?.[classId] ?? 0;
  if (!Number.isFinite(raw) || raw < 0) return 0;
  return Math.min(HERO_TRIAL_FLOORS, Math.floor(raw));
}

export function isHeroTrialFloorUnlocked(save: SaveData, classId: ClassId, floor: number): boolean {
  const clamped = Math.max(1, Math.min(HERO_TRIAL_FLOORS, Math.round(floor || 1)));
  if (clamped <= 1) return true;
  return getHeroTrialMaxFloor(save, classId) >= clamped - 1;
}

export function getTotalHeroTrialClears(save: SaveData): number {
  let total = 0;
  for (const cid of ALL_CLASS_IDS) {
    total += getHeroTrialMaxFloor(save, cid);
  }
  return total;
}

export function countHeroTrialMasters(save: SaveData): number {
  let masters = 0;
  for (const cid of ALL_CLASS_IDS) {
    if (getHeroTrialMaxFloor(save, cid) >= HERO_TRIAL_FLOORS) masters += 1;
  }
  return masters;
}

export interface HeroTrialClearResult {
  classId: ClassId;
  floor: number;
  spec: HeroTrialFloorSpec;
  isFirstClear: boolean;
  isMasterClear: boolean;
  gold: number;
  crystals: number;
  shards: number;
  reforgeCores: number;
  rewardLines: string[];
}

/**
 * Pure SaveData updater for clearing a Hero Trial Tower floor.
 * First clears grant 100% rewards + full Reforge Cores; repeat clears grant 35% currency practice payouts.
 */
export function applyHeroTrialClear(
  save: SaveData,
  classId: ClassId,
  floor: number,
): { save: SaveData; result: HeroTrialClearResult } {
  const spec = getHeroTrialSpec(classId, floor);
  const clampedFloor = spec.floor;
  const prevMax = getHeroTrialMaxFloor(save, classId);
  const isFirstClear = clampedFloor > prevMax;
  const isMasterClear = clampedFloor >= HERO_TRIAL_FLOORS;

  const gold = isFirstClear ? spec.rewards.gold : Math.round(spec.rewards.gold * 0.35);
  const crystals = isFirstClear ? spec.rewards.crystals : Math.round(spec.rewards.crystals * 0.35);
  const shards = isFirstClear ? spec.rewards.shards : Math.max(1, Math.round(spec.rewards.shards * 0.35));
  const reforgeCores = isFirstClear ? spec.rewards.reforgeCores : 0;

  const rewardLines: string[] = [
    `${isFirstClear ? '首通奖励' : '复战奖励'} +${gold} 金币、+${crystals} 结晶、+${shards} 残片${
      reforgeCores > 0 ? `、+${reforgeCores} 重铸核心` : ''
    }`,
  ];
  if (isFirstClear && isMasterClear && spec.rewards.firstClearBadge) {
    rewardLines.push(`达成职业试炼顶层！授予称号徽章「${spec.rewards.firstClearBadge}」`);
  }

  const medals = new Set(save.records.medals);
  medals.add(`hero_used_${classId}`);
  if (isMasterClear) {
    medals.add('hero_trial_f5');
    medals.add(`hero_trial_master_${classId}`);
  }

  const nextSave: SaveData = {
    ...save,
    gold: save.gold + gold,
    abyssCrystals: save.abyssCrystals + crystals,
    abyssShards: save.abyssShards + shards,
    reforgeCores: (save.reforgeCores ?? 0) + reforgeCores,
    records: {
      ...save.records,
      heroTrialMaxFloor: {
        ...(save.records.heroTrialMaxFloor ?? {}),
        [classId]: Math.max(prevMax, clampedFloor),
      },
      medals: [...medals],
    },
  };

  return {
    save: nextSave,
    result: {
      classId,
      floor: clampedFloor,
      spec,
      isFirstClear,
      isMasterClear,
      gold,
      crystals,
      shards,
      reforgeCores,
      rewardLines,
    },
  };
}
