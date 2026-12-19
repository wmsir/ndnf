/**
 * Iron Assault Mode ("铁壁突袭" / `contra_assault`) — 99 Progressive 5400px Side-Scrolling Stages.
 *
 * - 10 Tactical Sectors (Stages 1..99), cycling all 5 biomes & all 5 distinct Mechanical Bosses.
 * - Elevated steel catwalk platforms (`ContraPlatform`), periodic arena traps (`ContraHazardZone`),
 *   and destructible scout/supply rescue pods (`ContraRescuePod`).
 * - Classic S / L / M / F weapon pickups + [B] 8s Barrier + Reserve Weapon swap + Nova Screen Bombs.
 * - 3 Sub-Modes: Standard (3 lives), Hardcore 1-Life (1.5x score & extra rewards), 5-Stage Arcade Run.
 *
 * Internal symbol names preserve v2.0 backward compatibility; all user-facing strings use
 * our original brand name 「铁壁突袭」 / "Iron Assault".
 */
import { CONTRA_STAGE_COUNT, CONTRA_STAGE_W } from '../data/constants.ts';
import type {
  ContraHazardZone,
  ContraPlatform,
  ContraPowerupKind,
  ContraRescuePod,
  ContraSubMode,
  ContraWeaponId,
  EnemyId,
  SaveData,
  VfxEvent,
} from '../types.ts';

export { CONTRA_STAGE_COUNT };
export const CONTRA_MAX_LIVES = 3;
export const CONTRA_BARRIER_DURATION = 8;
export const CONTRA_MAX_BOMBS = 3;
export const CONTRA_START_BOMBS = 1;

// ----------------------------------------------------------------------------
// Sub-Modes (Standard 3-Life / Hardcore 1-Life / 5-Stage Arcade)
// ----------------------------------------------------------------------------

export interface ContraSubModeDef {
  id: ContraSubMode;
  name: string;
  shortBadge: string;
  desc: string;
  startingLives: number;
  scoreMult: number;
  crystalMult: number;
  consecutiveStages: number;
}

export const CONTRA_SUB_MODES: Record<ContraSubMode, ContraSubModeDef> = {
  standard: {
    id: 'standard',
    name: '标准突袭',
    shortBadge: '3命',
    desc: '经典 3 命横版推进，支持双武器切换、蹲伏 8 向射击与清屏轰炸。',
    startingLives: 3,
    scoreMult: 1.0,
    crystalMult: 1.0,
    consecutiveStages: 1,
  },
  hardcore_1life: {
    id: 'hardcore_1life',
    name: '极限一命',
    shortBadge: '1命 · 1.5×',
    desc: '仅 1 条生命零容错突袭，最终得分 ×1.5，额外奖励深渊结晶与重铸核心！',
    startingLives: 1,
    scoreMult: 1.5,
    crystalMult: 1.5,
    consecutiveStages: 1,
  },
  arcade_5stage: {
    id: 'arcade_5stage',
    name: '五关街机连打',
    shortBadge: '5关连打',
    desc: '连续强攻 5 座机械要塞，生命与火力跨关继承，冲击街机连打纪录！',
    startingLives: 3,
    scoreMult: 1.35,
    crystalMult: 1.4,
    consecutiveStages: 5,
  },
};

export function getContraSubModeDef(subMode: ContraSubMode = 'standard'): ContraSubModeDef {
  return CONTRA_SUB_MODES[subMode] ?? CONTRA_SUB_MODES.standard;
}

// ----------------------------------------------------------------------------
// S / L / M / F Weapon Power-Ups & [B] Barrier
// ----------------------------------------------------------------------------

export interface ContraWeaponDef {
  id: ContraWeaponId;
  label: string;
  shortBadge: 'S' | 'L' | 'M' | 'F';
  color: string;
  secondaryColor: string;
  desc: string;
  anglesDeg: readonly number[];
  damageMult: number;
  speed: number;
  pierce: number;
  fireInterval: number;
  projectileRadius: number;
  projectileLife: number;
  splashRadius?: number;
  vfx?: VfxEvent['kind'];
}

export const CONTRA_WEAPON_DEFS: Record<ContraWeaponId, ContraWeaponDef> = {
  spread: {
    id: 'spread',
    label: '散弹 [S]',
    shortBadge: 'S',
    color: '#ff5a36',
    secondaryColor: '#ffd24c',
    desc: '五向扇形弹幕，横扫正面敌群、高台炮塔与飞行胶囊',
    anglesDeg: [-24, -12, 0, 12, 24],
    damageMult: 0.58,
    speed: 760,
    pierce: 0,
    fireInterval: 0.24,
    projectileRadius: 11,
    projectileLife: 1.15,
  },
  laser: {
    id: 'laser',
    label: '激光 [L]',
    shortBadge: 'L',
    color: '#38e8ff',
    secondaryColor: '#d9fbff',
    desc: '高伤穿透粒子光束，直线贯穿碉堡、护甲门与重盾目标',
    anglesDeg: [0],
    damageMult: 1.45,
    speed: 1180,
    pierce: 99,
    fireInterval: 0.30,
    projectileRadius: 14,
    projectileLife: 1.25,
    vfx: 'laser_beam',
  },
  machine: {
    id: 'machine',
    label: '连发 [M]',
    shortBadge: 'M',
    color: '#ffd147',
    secondaryColor: '#fff5b8',
    desc: '高速双发交错弹流，持续火力压制移动目标与空艇',
    anglesDeg: [-2, 2],
    damageMult: 0.62,
    speed: 880,
    pierce: 0,
    fireInterval: 0.11,
    projectileRadius: 9,
    projectileLife: 1.1,
  },
  fire: {
    id: 'fire',
    label: '爆炎 [F]',
    shortBadge: 'F',
    color: '#ff8a24',
    secondaryColor: '#ff4256',
    desc: '螺旋爆燃火球，命中炸裂 92px 烈焰冲击波',
    anglesDeg: [0],
    damageMult: 1.25,
    speed: 650,
    pierce: 0,
    fireInterval: 0.28,
    projectileRadius: 15,
    projectileLife: 1.35,
    splashRadius: 92,
    vfx: 'missile_blast',
  },
};

export interface ContraPowerupMeta {
  kind: ContraPowerupKind;
  shortBadge: 'S' | 'L' | 'M' | 'F' | 'B';
  label: string;
  color: string;
  glowColor: string;
  desc: string;
  isWeapon: boolean;
  durationSec?: number;
}

export const CONTRA_POWERUP_META: Record<ContraPowerupKind, ContraPowerupMeta> = {
  spread: {
    kind: 'spread',
    shortBadge: 'S',
    label: '散弹 [S]',
    color: '#ff5a36',
    glowColor: 'rgba(255, 90, 54, 0.55)',
    desc: CONTRA_WEAPON_DEFS.spread.desc,
    isWeapon: true,
  },
  laser: {
    kind: 'laser',
    shortBadge: 'L',
    label: '激光 [L]',
    color: '#38e8ff',
    glowColor: 'rgba(56, 232, 255, 0.55)',
    desc: CONTRA_WEAPON_DEFS.laser.desc,
    isWeapon: true,
  },
  machine: {
    kind: 'machine',
    shortBadge: 'M',
    label: '连发 [M]',
    color: '#ffd147',
    glowColor: 'rgba(255, 209, 71, 0.55)',
    desc: CONTRA_WEAPON_DEFS.machine.desc,
    isWeapon: true,
  },
  fire: {
    kind: 'fire',
    shortBadge: 'F',
    label: '爆炎 [F]',
    color: '#ff8a24',
    glowColor: 'rgba(255, 138, 36, 0.55)',
    desc: CONTRA_WEAPON_DEFS.fire.desc,
    isWeapon: true,
  },
  barrier: {
    kind: 'barrier',
    shortBadge: 'B',
    label: '无敌护盾 [B]',
    color: '#63ff9e',
    glowColor: 'rgba(99, 255, 158, 0.55)',
    desc: '激活 8 秒绝对无敌护盾，冲破枪林弹雨与激光闸门',
    isWeapon: false,
    durationSec: CONTRA_BARRIER_DURATION,
  },
};

// ----------------------------------------------------------------------------
// 10 Tactical Sectors & 99 Progressive 5400px Assault Stages
// ----------------------------------------------------------------------------

export type IronAssaultBgKey = 'bg-forest' | 'bg-ruins' | 'bg-volcano' | 'bg-citadel' | 'bg-abyss';

export interface ContraSectorDef {
  sector: number; // 1..10
  name: string;
  theme: string;
  startStage: number;
  endStage: number;
  bgKey: IronAssaultBgKey;
  accentColor: string;
}

export const CONTRA_SECTORS: readonly ContraSectorDef[] = [
  { sector: 1, name: '幽影林海', theme: '前哨突袭', startStage: 1, endStage: 10, bgKey: 'bg-forest', accentColor: '#52e088' },
  { sector: 2, name: '荒漠哨线', theme: '沙壁防线', startStage: 11, endStage: 20, bgKey: 'bg-ruins', accentColor: '#f5b841' },
  { sector: 3, name: '熔铁外堡', theme: '锻铁高炉', startStage: 21, endStage: 30, bgKey: 'bg-volcano', accentColor: '#ff6b3d' },
  { sector: 4, name: '苍穹防线', theme: '云端战舰', startStage: 31, endStage: 40, bgKey: 'bg-citadel', accentColor: '#4fd8ff' },
  { sector: 5, name: '深渊前哨', theme: '裂隙总攻', startStage: 41, endStage: 50, bgKey: 'bg-abyss', accentColor: '#c084fc' },
  { sector: 6, name: '裂隙矿脉', theme: '深层矿坑', startStage: 51, endStage: 60, bgKey: 'bg-ruins', accentColor: '#fb923c' },
  { sector: 7, name: '极寒轨道', theme: '冰霜高轨', startStage: 61, endStage: 70, bgKey: 'bg-citadel', accentColor: '#7dd3fc' },
  { sector: 8, name: '炽核炉心', theme: '熔核深渊', startStage: 71, endStage: 80, bgKey: 'bg-volcano', accentColor: '#ff4757' },
  { sector: 9, name: '终焉要塞', theme: '黑铁堡垒', startStage: 81, endStage: 90, bgKey: 'bg-abyss', accentColor: '#d946ef' },
  { sector: 10, name: '破晓决战', theme: '轨道终局', startStage: 91, endStage: 99, bgKey: 'bg-abyss', accentColor: '#ffd24c' },
];

export interface ContraEnemySpawn {
  enemyId: EnemyId;
  x: number;
  y: number;
  isElite?: boolean;
}

export interface ContraAmbushZone {
  id: string;
  triggerX: number;
  lockCameraX?: number | null;
  checkpointLabel: string;
  spawns: readonly ContraEnemySpawn[];
}

export interface ContraBarricadeSpawn {
  id: string;
  x: number;
  y: number;
  hp: number;
  label?: string;
}

export interface ContraCapsuleSchedule {
  id: string;
  triggerX: number;
  spawnX: number;
  baseY: number;
  z: number;
  vx: number;
  hp: number;
  powerup: ContraPowerupKind;
}

export interface ContraBossSpec {
  enemyId: EnemyId;
  name: string;
  subtitle: string;
  triggerX: number;
  arenaLockX: number;
  spawnX: number;
  spawnY: number;
  hpMult: number;
  atkMult: number;
  armorRatio: number;
  phase2Escorts?: readonly ContraEnemySpawn[];
}

export interface ContraStageDef {
  stageIndex: number; // 1..99
  sector: number; // 1..10
  sectorName: string;
  isMilestone: boolean;
  id: string;
  name: string;
  shortName: string;
  subtitle: string;
  bgKey: IronAssaultBgKey;
  stageLength: number;
  hpMult: number;
  atkMult: number;
  parScore: number;
  bossArmorRatio: number;
  platforms: readonly ContraPlatform[];
  hazards: readonly ContraHazardZone[];
  rescuePods: readonly ContraRescuePod[];
  ambushZones: readonly ContraAmbushZone[];
  barricades: readonly ContraBarricadeSpawn[];
  turrets: readonly ContraEnemySpawn[];
  capsules: readonly ContraCapsuleSchedule[];
  boss: ContraBossSpec;
}

// ----------------------------------------------------------------------------
// Deterministic 99-Stage Procedural Generator
// ----------------------------------------------------------------------------

function stageRng(stageIndex: number): () => number {
  let state = (stageIndex * 2654435761 + 0x9e3779b9) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MECH_BOSS_ROTATION: readonly {
  enemyId: EnemyId;
  baseName: string;
  subtitle: string;
}[] = [
  { enemyId: 'boss_iron_fortress', baseName: '熔铁堡垒核心', subtitle: '重装火炮要塞核心' },
  { enemyId: 'boss_wall_gate', baseName: '双炮装甲城墙门', subtitle: '双联碉堡封锁壁垒' },
  { enemyId: 'boss_sky_gunship', baseName: '武装空艇·绯红鹰隼', subtitle: '低空地毯轰炸炮艇' },
  { enemyId: 'boss_magma_scorpion', baseName: '熔岩机械巨蝎', subtitle: '重甲钳刃高热魔蝎' },
  { enemyId: 'boss_orbital_dreadnought', baseName: '苍穹轨道炮舰', subtitle: '轨道磁轨饱和主力舰' },
];

const FIRST_FIVE_META: Record<
  number,
  { shortName: string; bgKey: IronAssaultBgKey; subtitle: string }
> = {
  1: { shortName: '丛林突袭', bgKey: 'bg-forest', subtitle: '突破林海哨卡，摧毁前哨熔铁堡垒 Mk-I' },
  2: { shortName: '遗迹防线', bgKey: 'bg-ruins', subtitle: '强攻荒漠重装碉堡带，击碎双炮装甲城墙门' },
  3: { shortName: '熔岩要塞', bgKey: 'bg-volcano', subtitle: '突入炽热锻铁高炉，击落武装空艇·绯红鹰隼' },
  4: { shortName: '苍穹空堡', bgKey: 'bg-citadel', subtitle: '强登浮空战舰甲板，猎杀熔岩机械巨蝎' },
  5: { shortName: '深渊总攻', bgKey: 'bg-abyss', subtitle: '直捣深渊裂隙核心，瘫痪苍穹轨道炮舰' },
};

const STAGE_SUFFIX_NAMES = [
  '外围哨卡',
  '钢铁掩体',
  '火力长廊',
  '重炮防线',
  '要塞突击',
  '装甲闸口',
  '高轨平台',
  '核心通道',
  '决战前哨',
  '战区总攻',
];

const CHECKPOINT_LABELS = [
  '外围哨卡',
  '钢索防线',
  '交叉火力带',
  '装甲封锁廊',
  '补给中枢',
  '重炮前庭',
  '核心闸门',
  '要塞终局区',
];

const CAPSULE_SEQUENCES: readonly (readonly ContraPowerupKind[])[] = [
  ['machine', 'spread', 'barrier', 'fire'],
  ['spread', 'laser', 'barrier', 'machine', 'fire'],
  ['laser', 'fire', 'spread', 'barrier', 'laser'],
  ['spread', 'laser', 'barrier', 'fire', 'machine', 'barrier'],
  ['machine', 'laser', 'spread', 'barrier', 'fire', 'barrier'],
];

const HAZARD_KINDS: readonly ContraHazardZone['kind'][] = [
  'laser_gate',
  'bombardment',
  'hover_mine',
];

const RESCUE_REWARDS: readonly ContraRescuePod['reward'][] = ['bomb', 'heal', 'score'];

export function getContraSectorForStage(stageIndex: number): ContraSectorDef {
  const safe = Math.max(1, Math.min(CONTRA_STAGE_COUNT, Math.round(stageIndex)));
  for (const sec of CONTRA_SECTORS) {
    if (safe >= sec.startStage && safe <= sec.endStage) return sec;
  }
  return CONTRA_SECTORS[0];
}

function buildContraStage(stageIndex: number): ContraStageDef {
  const rng = stageRng(stageIndex);
  const sectorDef = getContraSectorForStage(stageIndex);
  const t = (stageIndex - 1) / Math.max(1, CONTRA_STAGE_COUNT - 1); // 0..1
  const isMilestone = stageIndex % 5 === 0 || stageIndex === CONTRA_STAGE_COUNT;

  const firstFive = FIRST_FIVE_META[stageIndex];
  const bgKey: IronAssaultBgKey = firstFive ? firstFive.bgKey : sectorDef.bgKey;
  const localIdx = (stageIndex - sectorDef.startStage) % STAGE_SUFFIX_NAMES.length;
  const shortName =
    stageIndex === CONTRA_STAGE_COUNT
      ? '轨道终焉决战'
      : firstFive
        ? firstFive.shortName
        : `${sectorDef.name}·${STAGE_SUFFIX_NAMES[localIdx]}`;
  const name = `第 ${stageIndex} 关 · ${shortName}`;

  // Smooth logarithmic curve: Stage 1 (0.90 / 0.84) -> Stage 99 (4.10 / 1.80)
  const hpMult = Number((0.9 + 1.45 * Math.pow(t, 0.72) + 1.75 * t).toFixed(3));
  const atkMult = Number((0.84 + 0.44 * Math.pow(t, 0.78) + 0.52 * t).toFixed(3));
  const bossArmorRatio = Number((0.28 + 0.07 * t).toFixed(2));
  const parScore = Math.round(12000 + (stageIndex - 1) * 850 + (isMilestone ? 2500 : 0));

  // Boss assignment: Stages 1..5 showcase all 5 distinct mechanical bosses; Stage 99 is Dreadnought Omega
  const bossTemplate =
    stageIndex === CONTRA_STAGE_COUNT
      ? MECH_BOSS_ROTATION[4]
      : MECH_BOSS_ROTATION[(stageIndex - 1) % MECH_BOSS_ROTATION.length];
  const mkNum = Math.floor((stageIndex - 1) / 5) + 1;
  const bossName =
    stageIndex === CONTRA_STAGE_COUNT
      ? '苍穹轨道炮舰 · 终焉Ω'
      : `${bossTemplate.baseName} Mk-${mkNum}`;
  const subtitle = firstFive
    ? firstFive.subtitle
    : `${sectorDef.name}（${sectorDef.theme}）· 击破 ${bossName}`;

  // Ambush, barricade, turret, capsule counts (exact preservation on Stages 1..5)
  const ambushCount =
    stageIndex === 1
      ? 5
      : stageIndex <= 3
        ? 6
        : stageIndex <= 5
          ? 7
          : Math.min(8, 6 + Math.floor(sectorDef.sector / 3));
  const barricadeCount =
    stageIndex === 1
      ? 2
      : stageIndex === 2
        ? 3
        : stageIndex <= 4
          ? 4
          : stageIndex === 5
            ? 5
            : Math.min(5, 3 + Math.floor((stageIndex % 10) / 3));
  const turretCount = barricadeCount;

  // Build ambush zones spanning x = 720..4020
  const ambushZones: ContraAmbushZone[] = [];
  const basePool: EnemyId[] =
    stageIndex <= 2
      ? ['assault_trooper', 'goblin', 'goblin_thrower', 'lugaru', 'shield_warden']
      : stageIndex <= 10
        ? ['assault_trooper', 'shield_warden', 'abyss_caller', 'lugaru', 'elite_lugaru']
        : ['assault_trooper', 'shield_warden', 'abyss_caller', 'elite_lugaru', 'abyss_demon'];

  for (let i = 0; i < ambushCount; i++) {
    const frac = i / Math.max(1, ambushCount - 1);
    const triggerX = Math.round(740 + frac * 3240);
    const shouldLock = i === Math.floor(ambushCount / 2) || i === ambushCount - 1;
    const lockCameraX = shouldLock ? Math.max(600, triggerX - 150) : null;
    const squadSize = stageIndex === 1 && i === 0 ? 3 : Math.min(5, 3 + (i % 2) + (stageIndex >= 20 ? 1 : 0));
    const spawns: ContraEnemySpawn[] = [];
    for (let j = 0; j < squadSize; j++) {
      const pick =
        j === 0 && i >= 1
          ? 'assault_trooper'
          : j === 1 && i === ambushCount - 1 && stageIndex >= 3
            ? 'abyss_demon'
            : basePool[Math.floor(rng() * basePool.length)] ?? 'assault_trooper';
      const isElite = pick === 'elite_lugaru' || pick === 'abyss_demon';
      spawns.push({
        enemyId: pick,
        x: Math.min(4540, triggerX + 440 + j * 82),
        y: 505 + ((i * 31 + j * 43) % 96),
        ...(isElite ? { isElite: true } : {}),
      });
    }
    ambushZones.push({
      id: `s${stageIndex}_z${i + 1}`,
      triggerX,
      lockCameraX,
      checkpointLabel: CHECKPOINT_LABELS[i % CHECKPOINT_LABELS.length],
      spawns,
    });
  }

  // Barricades & paired turrets
  const barricades: ContraBarricadeSpawn[] = [];
  const turrets: ContraEnemySpawn[] = [];
  for (let i = 0; i < barricadeCount; i++) {
    const frac = (i + 1) / (barricadeCount + 1);
    const bx = Math.round(980 + frac * 2960);
    const bhp = Math.round((520 + i * 90) * (0.88 + hpMult * 0.35));
    barricades.push({
      id: `s${stageIndex}_bar_${i + 1}`,
      x: bx,
      y: 552,
      hp: bhp,
      label: i === barricadeCount - 1 ? '核心封锁钢壁' : '重装钢铁掩体',
    });
    turrets.push({
      enemyId: 'turret_bunker',
      x: Math.min(4180, bx + 160),
      y: i % 2 === 0 ? 516 : 586,
    });
  }

  // Flying red capsules
  const capSeq = CAPSULE_SEQUENCES[(stageIndex - 1) % CAPSULE_SEQUENCES.length];
  const capsules: ContraCapsuleSchedule[] = capSeq.map((powerup, idx) => {
    const frac = idx / Math.max(1, capSeq.length - 1);
    const triggerX = Math.round(440 + frac * 3500);
    return {
      id: `s${stageIndex}_cap_${idx + 1}`,
      triggerX,
      spawnX: triggerX + 700,
      baseY: 530 + (idx % 2) * 16,
      z: 166 + (idx % 3) * 5,
      vx: -(158 + Math.min(32, Math.floor(stageIndex / 4)) + (idx % 2) * 8),
      hp: 1,
      powerup,
    };
  });

  // Elevated steel catwalk platforms (3..5 per stage)
  const platCount = 3 + (stageIndex % 3); // 3, 4, or 5
  const platforms: ContraPlatform[] = [];
  for (let i = 0; i < platCount; i++) {
    const frac = (i + 0.5) / platCount;
    const px = Math.round(620 + frac * 3160);
    const width = 250 + ((stageIndex + i * 29) % 90); // 250..339
    const z = 96 + ((stageIndex + i * 11) % 23); // 96..118
    platforms.push({
      id: `s${stageIndex}_plat_${i + 1}`,
      x: px,
      width,
      yMin: 492,
      yMax: 586,
      z,
      label: i % 2 === 0 ? '高架钢桥' : '战术后备台',
    });
  }

  // Periodic hazards (1 in stages 1..5, scaling gently up to 4 in late sectors)
  const hazardCount = stageIndex <= 5 ? 1 : stageIndex <= 25 ? 2 : stageIndex <= 60 ? 3 : 4;
  const hazards: ContraHazardZone[] = [];
  for (let i = 0; i < hazardCount; i++) {
    const kind = HAZARD_KINDS[(stageIndex + i) % HAZARD_KINDS.length];
    const frac = (i + 1) / (hazardCount + 1);
    const hx = Math.round(1150 + frac * 2650);
    const period = Number(Math.max(2.9, 4.4 - t * 1.2 + (i % 2) * 0.35).toFixed(2));
    const activeDuration = Number((1.15 + t * 0.45).toFixed(2));
    const damage = Math.round(28 + t * 44);
    hazards.push({
      id: `s${stageIndex}_haz_${i + 1}`,
      kind,
      x: hx,
      y: 520 + ((i * 47 + stageIndex * 13) % 72),
      width: kind === 'laser_gate' ? 68 : kind === 'bombardment' ? 140 : 76,
      period,
      activeDuration,
      timer: Number(((i * 0.9) % period).toFixed(2)),
      active: false,
      damage,
    });
  }

  // Destructible Rescue / Supply Pods (1..3 per stage)
  const podCount = stageIndex <= 3 ? 1 : stageIndex <= 15 ? 2 : 3;
  const rescuePods: ContraRescuePod[] = [];
  for (let i = 0; i < podCount; i++) {
    const frac = (i + 1) / (podCount + 1);
    const podHp = Math.round(180 + t * 240);
    rescuePods.push({
      id: `s${stageIndex}_pod_${i + 1}`,
      x: Math.round(1080 + frac * 2680),
      y: i % 2 === 0 ? 506 : 596,
      hp: podHp,
      maxHp: podHp,
      reward: RESCUE_REWARDS[(stageIndex + i) % RESCUE_REWARDS.length],
      rescued: false,
    });
  }

  // Phase 2 escorts for the stage Boss
  const phase2Escorts: ContraEnemySpawn[] =
    stageIndex === 1
      ? [
          { enemyId: 'assault_trooper', x: 4860, y: 505 },
          { enemyId: 'assault_trooper', x: 4880, y: 600 },
        ]
      : stageIndex % 2 === 0
        ? [
            { enemyId: 'turret_bunker', x: 4700, y: 505 },
            { enemyId: 'assault_trooper', x: 4880, y: 595 },
          ]
        : [
            { enemyId: 'turret_bunker', x: 4680, y: 505 },
            { enemyId: 'abyss_caller', x: 4840, y: 600 },
            { enemyId: 'assault_trooper', x: 4920, y: 530 },
          ];

  return {
    stageIndex,
    sector: sectorDef.sector,
    sectorName: sectorDef.name,
    isMilestone,
    id: `contra_stage_${stageIndex}`,
    name,
    shortName,
    subtitle,
    bgKey,
    stageLength: CONTRA_STAGE_W,
    hpMult,
    atkMult,
    parScore,
    bossArmorRatio,
    platforms,
    hazards,
    rescuePods,
    ambushZones,
    barricades,
    turrets,
    capsules,
    boss: {
      enemyId: bossTemplate.enemyId,
      name: bossName,
      subtitle: bossTemplate.subtitle,
      triggerX: 4450,
      arenaLockX: 4080,
      spawnX: 5060,
      spawnY: 555,
      hpMult,
      atkMult,
      armorRatio: bossArmorRatio,
      phase2Escorts,
    },
  };
}

export const CONTRA_STAGES: readonly ContraStageDef[] = Array.from(
  { length: CONTRA_STAGE_COUNT },
  (_, i) => buildContraStage(i + 1),
);

// ----------------------------------------------------------------------------
// Stage Lookup & Reward Settlement Helpers
// ----------------------------------------------------------------------------

export function getContraStages(): readonly ContraStageDef[] {
  return CONTRA_STAGES;
}

export function getContraStage(stageIndex: number): ContraStageDef {
  const clamped = Math.max(1, Math.min(CONTRA_STAGE_COUNT, Math.round(stageIndex)));
  return CONTRA_STAGES[clamped - 1] ?? CONTRA_STAGES[0];
}

export function getContraStagesBySector(sector: number): ContraStageDef[] {
  const clamped = Math.max(1, Math.min(CONTRA_SECTORS.length, Math.round(sector)));
  return CONTRA_STAGES.filter((s) => s.sector === clamped);
}

export function getContraWeaponDef(id: ContraWeaponId): ContraWeaponDef {
  return CONTRA_WEAPON_DEFS[id] ?? CONTRA_WEAPON_DEFS.machine;
}

export function getContraPowerupMeta(kind: ContraPowerupKind): ContraPowerupMeta {
  return CONTRA_POWERUP_META[kind] ?? CONTRA_POWERUP_META.machine;
}

export interface ContraClearReward {
  stageIndex: number;
  subMode: ContraSubMode;
  gold: number;
  crystals: number;
  shards: number;
  reforgeCores: number;
  battlePassXp: number;
  firstClearBonusCrystals: number;
  rank: 'S' | 'A' | 'B';
  flawless: boolean;
  nextUnlockedStage: number;
}

export function calcContraClearRewards(
  stageIndex: number,
  livesLeft: number,
  score: number,
  firstClear: boolean,
  subMode: ContraSubMode = 'standard',
): ContraClearReward {
  const stage = getContraStage(stageIndex);
  const modeDef = getContraSubModeDef(subMode);
  const maxLives = modeDef.startingLives;
  const safeLives = Math.max(
    0,
    Math.min(CONTRA_MAX_LIVES, Math.floor(Number.isFinite(livesLeft) ? livesLeft : 0)),
  );
  const safeScore = Math.max(0, Math.floor(Number.isFinite(score) ? score : 0));
  const flawless = safeLives >= maxLives && safeLives > 0;

  const rank: 'S' | 'A' | 'B' =
    flawless || safeScore >= stage.parScore
      ? 'S'
      : safeLives >= Math.max(1, maxLives - 1) || safeScore >= Math.floor(stage.parScore * 0.72)
        ? 'A'
        : 'B';

  const idx = stage.stageIndex;
  const tierFactor = Math.min(20, idx); // keeps currency economy balanced through Stage 99
  const firstClearBonusCrystals = firstClear ? Math.round((16 + Math.min(10, idx) * 6) * modeDef.crystalMult) : 0;
  const rankBonusGold = rank === 'S' ? 140 : rank === 'A' ? 70 : 0;
  const rankBonusCrystals = rank === 'S' ? 10 : rank === 'A' ? 5 : 0;

  const gold = Math.round((220 + tierFactor * 65 + safeLives * 50 + rankBonusGold) * modeDef.scoreMult);
  const crystals = Math.round((14 + tierFactor * 4 + rankBonusCrystals) * modeDef.crystalMult) + firstClearBonusCrystals;
  const shards = 3 + Math.min(12, Math.floor(idx / 2) + 1) + (flawless ? 2 : 0);
  const isMilestone = idx % 5 === 0 || idx === CONTRA_STAGE_COUNT;
  const reforgeCores =
    (isMilestone ? (idx === CONTRA_STAGE_COUNT ? 5 : firstClear ? 2 : 1) : 0) +
    (subMode === 'hardcore_1life' ? 1 : 0);
  const battlePassXp = 85 + Math.min(160, idx * 8) + (flawless ? 35 : 0) + (firstClear ? 40 : 0);
  const nextUnlockedStage = Math.min(CONTRA_STAGE_COUNT, idx + 1);

  return {
    stageIndex: idx,
    subMode,
    gold,
    crystals,
    shards,
    reforgeCores,
    battlePassXp,
    firstClearBonusCrystals,
    rank,
    flawless,
    nextUnlockedStage,
  };
}

/**
 * Pure SaveData updater for Iron Assault clear settlement (Stages 1..99 + Sub-Modes).
 */
export function applyContraClearToSave(
  save: SaveData,
  stageIndex: number,
  livesLeft: number,
  score: number,
  subMode: ContraSubMode = 'standard',
  arcadeProgressStage?: number,
): {
  save: SaveData;
  reward: ContraClearReward;
  firstClear: boolean;
  isNewBest: boolean;
} {
  const stage = getContraStage(stageIndex);
  const idx = stage.stageIndex;
  const prevScores = save.records.contraBestScores ?? {};
  const prevBest = prevScores[idx] ?? 0;
  const firstClear = prevBest <= 0;
  const cleanScore = Math.max(1, Math.floor(Number.isFinite(score) ? score : 0));
  const isNewBest = cleanScore > prevBest;
  const reward = calcContraClearRewards(idx, livesLeft, cleanScore, firstClear, subMode);

  const prevUnlocked = save.records.contraUnlockedStage ?? 1;
  const nextUnlocked = Math.max(prevUnlocked, reward.nextUnlockedStage);

  const hardcoreSet = new Set(save.records.contraHardcoreClears ?? []);
  if (subMode === 'hardcore_1life') hardcoreSet.add(idx);

  const prevArcadeBest = save.records.contraArcadeBestStage ?? 0;
  const nextArcadeBest =
    subMode === 'arcade_5stage'
      ? Math.max(prevArcadeBest, arcadeProgressStage ?? idx)
      : prevArcadeBest;

  const medals = new Set(save.records.medals);
  if (reward.flawless && subMode !== 'hardcore_1life' && livesLeft >= CONTRA_MAX_LIVES) {
    medals.add('contra_flawless');
  } else if (subMode === 'hardcore_1life') {
    medals.add('contra_flawless');
    medals.add('contra_hardcore_clear');
  }
  if (subMode === 'arcade_5stage' && (arcadeProgressStage ?? 0) >= 5) {
    medals.add('contra_arcade_5_clear');
  }
  medals.add(`contra_clear_${idx}`);

  const nextSave: SaveData = {
    ...save,
    gold: save.gold + reward.gold,
    abyssCrystals: save.abyssCrystals + reward.crystals,
    abyssShards: save.abyssShards + reward.shards,
    reforgeCores: (save.reforgeCores ?? 0) + reward.reforgeCores,
    records: {
      ...save.records,
      contraUnlockedStage: nextUnlocked,
      contraBestScores: {
        ...prevScores,
        [idx]: Math.max(prevBest, cleanScore),
      },
      contraHardcoreClears: [...hardcoreSet].sort((a, b) => a - b),
      contraArcadeBestStage: nextArcadeBest,
      medals: [...medals],
    },
  };

  return { save: nextSave, reward, firstClear, isNewBest };
}
