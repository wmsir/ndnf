/**
 * Contra-Style Side-Scrolling Stage Assault ("魂斗罗横版闯关" / `contra_assault`)
 * Pure, deterministic definitions for S/L/M/F weapon pickups, [B] Barrier, 5x 5400px scrolling
 * stages (ambush zones, steel barricades, fortified bunkers, flying red power-up capsules, and
 * Fortress Boss encounters), plus score/reward settlement helpers.
 */
import { CONTRA_STAGE_W } from '../data/constants.ts';
import type {
  ContraPowerupKind,
  ContraWeaponId,
  EnemyId,
  SaveData,
  VfxEvent,
} from '../types.ts';

export const CONTRA_STAGE_COUNT = 5;
export const CONTRA_MAX_LIVES = 3;
export const CONTRA_BARRIER_DURATION = 8;

// ----------------------------------------------------------------------------
// Classic S / L / M / F Weapon Power-Ups & [B] Barrier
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
    desc: '五向扇形弹幕，横扫正面敌群与飞行胶囊',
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
    desc: '高伤穿透粒子光束，直线贯穿碉堡与重盾目标',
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
    desc: '高速双发交错弹流，持续火力压制移动目标',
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
    desc: '激活 8 秒绝对无敌护盾，冲破枪林弹雨',
    isWeapon: false,
    durationSec: CONTRA_BARRIER_DURATION,
  },
};

// ----------------------------------------------------------------------------
// 5 Side-Scrolling Assault Stages (5400px Each)
// ----------------------------------------------------------------------------

export interface ContraEnemySpawn {
  enemyId: EnemyId;
  x: number;
  y: number;
  isElite?: boolean;
}

export interface ContraAmbushZone {
  id: string;
  triggerX: number;
  /** Optional soft camera hold X while ambush wave spawns (`null` = free scrolling) */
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
  phase2Escorts?: readonly ContraEnemySpawn[];
}

export interface ContraStageDef {
  stageIndex: 1 | 2 | 3 | 4 | 5;
  id: string;
  name: string;
  shortName: string;
  subtitle: string;
  bgKey: 'bg-forest' | 'bg-ruins' | 'bg-volcano' | 'bg-citadel' | 'bg-abyss';
  stageLength: number;
  hpMult: number;
  atkMult: number;
  parScore: number;
  ambushZones: readonly ContraAmbushZone[];
  barricades: readonly ContraBarricadeSpawn[];
  turrets: readonly ContraEnemySpawn[];
  capsules: readonly ContraCapsuleSchedule[];
  boss: ContraBossSpec;
}

export const CONTRA_STAGES: readonly ContraStageDef[] = [
  // ==========================================================================
  // STAGE 1: 丛林突袭 (Jungle Raid) — 5 ambushes, 2 barricades, 2 turrets, 4 capsules
  // ==========================================================================
  {
    stageIndex: 1,
    id: 'contra_stage_1',
    name: '第一关 · 丛林突袭',
    shortName: '丛林突袭',
    subtitle: '突破林海哨卡，摧毁前哨熔铁堡垒 Mk-I',
    bgKey: 'bg-forest',
    stageLength: CONTRA_STAGE_W,
    hpMult: 0.92,
    atkMult: 0.85,
    parScore: 12000,
    ambushZones: [
      {
        id: 's1_z1',
        triggerX: 850,
        lockCameraX: null,
        checkpointLabel: '林海前哨线',
        spawns: [
          { enemyId: 'assault_trooper', x: 1320, y: 520 },
          { enemyId: 'goblin', x: 1410, y: 585 },
          { enemyId: 'assault_trooper', x: 1520, y: 540 },
        ],
      },
      {
        id: 's1_z2',
        triggerX: 1580,
        lockCameraX: null,
        checkpointLabel: '断桥伏击点',
        spawns: [
          { enemyId: 'assault_trooper', x: 2050, y: 505 },
          { enemyId: 'goblin_thrower', x: 2140, y: 590 },
          { enemyId: 'lugaru', x: 2220, y: 545 },
          { enemyId: 'assault_trooper', x: 2300, y: 515 },
        ],
      },
      {
        id: 's1_z3',
        triggerX: 2320,
        lockCameraX: 2180,
        checkpointLabel: '钢索防线',
        spawns: [
          { enemyId: 'shield_warden', x: 2820, y: 545 },
          { enemyId: 'assault_trooper', x: 2920, y: 505 },
          { enemyId: 'assault_trooper', x: 2980, y: 595 },
          { enemyId: 'goblin_thrower', x: 3060, y: 540 },
        ],
      },
      {
        id: 's1_z4',
        triggerX: 3060,
        lockCameraX: null,
        checkpointLabel: '密林火力网',
        spawns: [
          { enemyId: 'assault_trooper', x: 3520, y: 510 },
          { enemyId: 'lugaru', x: 3610, y: 585 },
          { enemyId: 'elite_lugaru', x: 3720, y: 545, isElite: true },
        ],
      },
      {
        id: 's1_z5',
        triggerX: 3800,
        lockCameraX: 3680,
        checkpointLabel: '要塞大门前哨',
        spawns: [
          { enemyId: 'shield_warden', x: 4240, y: 525 },
          { enemyId: 'assault_trooper', x: 4320, y: 590 },
          { enemyId: 'assault_trooper', x: 4380, y: 505 },
          { enemyId: 'abyss_caller', x: 4440, y: 560 },
        ],
      },
    ],
    barricades: [
      { id: 's1_bar_1', x: 1960, y: 552, hp: 520, label: '前哨钢铁掩体' },
      { id: 's1_bar_2', x: 3440, y: 552, hp: 640, label: '要塞外墙路障' },
    ],
    turrets: [
      { enemyId: 'turret_bunker', x: 2120, y: 520 },
      { enemyId: 'turret_bunker', x: 3620, y: 585 },
    ],
    capsules: [
      { id: 's1_cap_1', triggerX: 520, spawnX: 1180, baseY: 540, z: 165, vx: -155, hp: 1, powerup: 'machine' },
      { id: 's1_cap_2', triggerX: 1720, spawnX: 2440, baseY: 530, z: 172, vx: -165, hp: 1, powerup: 'spread' },
      { id: 's1_cap_3', triggerX: 2880, spawnX: 3620, baseY: 545, z: 168, vx: -170, hp: 1, powerup: 'barrier' },
      { id: 's1_cap_4', triggerX: 3880, spawnX: 4600, baseY: 535, z: 175, vx: -160, hp: 1, powerup: 'fire' },
    ],
    boss: {
      enemyId: 'boss_iron_fortress',
      name: '熔铁堡垒 Mk-I',
      subtitle: '丛林前哨防卫核心',
      triggerX: 4450,
      arenaLockX: 4080,
      spawnX: 5060,
      spawnY: 555,
      hpMult: 0.92,
      atkMult: 0.85,
      phase2Escorts: [
        { enemyId: 'assault_trooper', x: 4860, y: 505 },
        { enemyId: 'assault_trooper', x: 4880, y: 600 },
      ],
    },
  },

  // ==========================================================================
  // STAGE 2: 遗迹防线 (Desert Base) — 6 ambushes, 3 barricades, 3 turrets, 5 capsules
  // ==========================================================================
  {
    stageIndex: 2,
    id: 'contra_stage_2',
    name: '第二关 · 遗迹防线',
    shortName: '遗迹防线',
    subtitle: '强攻荒漠重装碉堡带，击碎铁壁要塞 Mk-II',
    bgKey: 'bg-ruins',
    stageLength: CONTRA_STAGE_W,
    hpMult: 1.08,
    atkMult: 0.96,
    parScore: 15500,
    ambushZones: [
      {
        id: 's2_z1',
        triggerX: 780,
        lockCameraX: null,
        checkpointLabel: '荒漠哨塔群',
        spawns: [
          { enemyId: 'assault_trooper', x: 1260, y: 510 },
          { enemyId: 'assault_trooper', x: 1360, y: 590 },
          { enemyId: 'goblin_thrower', x: 1450, y: 545 },
        ],
      },
      {
        id: 's2_z2',
        triggerX: 1420,
        lockCameraX: null,
        checkpointLabel: '沙壁壕沟',
        spawns: [
          { enemyId: 'shield_warden', x: 1920, y: 550 },
          { enemyId: 'assault_trooper', x: 2040, y: 510 },
          { enemyId: 'lugaru', x: 2120, y: 595 },
          { enemyId: 'assault_trooper', x: 2200, y: 540 },
        ],
      },
      {
        id: 's2_z3',
        triggerX: 2080,
        lockCameraX: 1940,
        checkpointLabel: '中段机枪阵',
        spawns: [
          { enemyId: 'assault_trooper', x: 2560, y: 515 },
          { enemyId: 'abyss_caller', x: 2660, y: 590 },
          { enemyId: 'shield_warden', x: 2740, y: 545 },
          { enemyId: 'assault_trooper', x: 2820, y: 505 },
        ],
      },
      {
        id: 's2_z4',
        triggerX: 2740,
        lockCameraX: null,
        checkpointLabel: '断壁突击区',
        spawns: [
          { enemyId: 'elite_lugaru', x: 3220, y: 540, isElite: true },
          { enemyId: 'assault_trooper', x: 3320, y: 505 },
          { enemyId: 'assault_trooper', x: 3380, y: 595 },
        ],
      },
      {
        id: 's2_z5',
        triggerX: 3340,
        lockCameraX: null,
        checkpointLabel: '遗迹弹药库',
        spawns: [
          { enemyId: 'shield_warden', x: 3820, y: 525 },
          { enemyId: 'abyss_demon', x: 3920, y: 575, isElite: true },
          { enemyId: 'assault_trooper', x: 4000, y: 510 },
        ],
      },
      {
        id: 's2_z6',
        triggerX: 3900,
        lockCameraX: 3760,
        checkpointLabel: '铁壁闸门',
        spawns: [
          { enemyId: 'shield_warden', x: 4300, y: 520 },
          { enemyId: 'assault_trooper', x: 4380, y: 595 },
          { enemyId: 'abyss_caller', x: 4440, y: 545 },
          { enemyId: 'assault_trooper', x: 4480, y: 505 },
        ],
      },
    ],
    barricades: [
      { id: 's2_bar_1', x: 1620, y: 552, hp: 620, label: '沙袋钢板墙' },
      { id: 's2_bar_2', x: 2920, y: 552, hp: 740, label: '重装掩体壁' },
      { id: 's2_bar_3', x: 3720, y: 552, hp: 820, label: '遗迹铁闸' },
    ],
    turrets: [
      { enemyId: 'turret_bunker', x: 1780, y: 515 },
      { enemyId: 'turret_bunker', x: 3080, y: 585 },
      { enemyId: 'turret_bunker', x: 3880, y: 535 },
    ],
    capsules: [
      { id: 's2_cap_1', triggerX: 480, spawnX: 1140, baseY: 535, z: 168, vx: -160, hp: 1, powerup: 'spread' },
      { id: 's2_cap_2', triggerX: 1380, spawnX: 2100, baseY: 545, z: 172, vx: -170, hp: 1, powerup: 'laser' },
      { id: 's2_cap_3', triggerX: 2300, spawnX: 3040, baseY: 530, z: 170, vx: -165, hp: 1, powerup: 'barrier' },
      { id: 's2_cap_4', triggerX: 3180, spawnX: 3920, baseY: 545, z: 174, vx: -170, hp: 1, powerup: 'machine' },
      { id: 's2_cap_5', triggerX: 3940, spawnX: 4640, baseY: 535, z: 176, vx: -165, hp: 1, powerup: 'fire' },
    ],
    boss: {
      enemyId: 'boss_iron_fortress',
      name: '遗迹要塞 · 铁壁 Mk-II',
      subtitle: '荒漠防线重装堡垒',
      triggerX: 4450,
      arenaLockX: 4080,
      spawnX: 5060,
      spawnY: 555,
      hpMult: 1.08,
      atkMult: 0.96,
      phase2Escorts: [
        { enemyId: 'turret_bunker', x: 4720, y: 505 },
        { enemyId: 'assault_trooper', x: 4880, y: 595 },
      ],
    },
  },

  // ==========================================================================
  // STAGE 3: 熔岩要塞 (Lava Fortress) — 6 ambushes, 4 barricades, 4 turrets, 5 capsules
  // ==========================================================================
  {
    stageIndex: 3,
    id: 'contra_stage_3',
    name: '第三关 · 熔岩要塞',
    shortName: '熔岩要塞',
    subtitle: '突入炽热锻铁高炉，瘫痪熔铁堡垒核心 Mk-III',
    bgKey: 'bg-volcano',
    stageLength: CONTRA_STAGE_W,
    hpMult: 1.24,
    atkMult: 1.06,
    parScore: 19000,
    ambushZones: [
      {
        id: 's3_z1',
        triggerX: 760,
        lockCameraX: null,
        checkpointLabel: '熔渣桥头堡',
        spawns: [
          { enemyId: 'assault_trooper', x: 1240, y: 515 },
          { enemyId: 'shield_warden', x: 1340, y: 575 },
          { enemyId: 'assault_trooper', x: 1440, y: 535 },
          { enemyId: 'goblin_thrower', x: 1520, y: 590 },
        ],
      },
      {
        id: 's3_z2',
        triggerX: 1460,
        lockCameraX: null,
        checkpointLabel: '高炉传输带',
        spawns: [
          { enemyId: 'assault_trooper', x: 1960, y: 505 },
          { enemyId: 'abyss_caller', x: 2050, y: 585 },
          { enemyId: 'elite_lugaru', x: 2150, y: 545, isElite: true },
          { enemyId: 'assault_trooper', x: 2240, y: 520 },
        ],
      },
      {
        id: 's3_z3',
        triggerX: 2140,
        lockCameraX: 2000,
        checkpointLabel: '双联碉堡口',
        spawns: [
          { enemyId: 'shield_warden', x: 2620, y: 520 },
          { enemyId: 'shield_warden', x: 2680, y: 590 },
          { enemyId: 'assault_trooper', x: 2780, y: 550 },
          { enemyId: 'abyss_caller', x: 2860, y: 510 },
        ],
      },
      {
        id: 's3_z4',
        triggerX: 2780,
        lockCameraX: null,
        checkpointLabel: '锻铁熔池',
        spawns: [
          { enemyId: 'abyss_demon', x: 3260, y: 545, isElite: true },
          { enemyId: 'assault_trooper', x: 3360, y: 505 },
          { enemyId: 'assault_trooper', x: 3420, y: 595 },
          { enemyId: 'lugaru', x: 3500, y: 540 },
        ],
      },
      {
        id: 's3_z5',
        triggerX: 3380,
        lockCameraX: null,
        checkpointLabel: '黑铁弹幕廊',
        spawns: [
          { enemyId: 'shield_warden', x: 3860, y: 545 },
          { enemyId: 'abyss_caller', x: 3950, y: 505 },
          { enemyId: 'assault_trooper', x: 4020, y: 590 },
          { enemyId: 'elite_lugaru', x: 4090, y: 540, isElite: true },
        ],
      },
      {
        id: 's3_z6',
        triggerX: 3920,
        lockCameraX: 3780,
        checkpointLabel: '熔铁核心闸口',
        spawns: [
          { enemyId: 'abyss_demon', x: 4320, y: 535, isElite: true },
          { enemyId: 'shield_warden', x: 4380, y: 590 },
          { enemyId: 'assault_trooper', x: 4450, y: 505 },
          { enemyId: 'assault_trooper', x: 4490, y: 565 },
        ],
      },
    ],
    barricades: [
      { id: 's3_bar_1', x: 1320, y: 552, hp: 720, label: '熔钢防爆盾墙' },
      { id: 's3_bar_2', x: 2360, y: 552, hp: 820, label: '双联碉堡铁壁' },
      { id: 's3_bar_3', x: 3180, y: 552, hp: 880, label: '高炉装甲路障' },
      { id: 's3_bar_4', x: 3820, y: 552, hp: 960, label: '核心封锁钢门' },
    ],
    turrets: [
      { enemyId: 'turret_bunker', x: 1490, y: 515 },
      { enemyId: 'turret_bunker', x: 2520, y: 585 },
      { enemyId: 'turret_bunker', x: 3340, y: 520 },
      { enemyId: 'turret_bunker', x: 3980, y: 585 },
    ],
    capsules: [
      { id: 's3_cap_1', triggerX: 460, spawnX: 1120, baseY: 535, z: 170, vx: -165, hp: 1, powerup: 'laser' },
      { id: 's3_cap_2', triggerX: 1360, spawnX: 2080, baseY: 545, z: 174, vx: -170, hp: 1, powerup: 'fire' },
      { id: 's3_cap_3', triggerX: 2240, spawnX: 2980, baseY: 530, z: 170, vx: -175, hp: 1, powerup: 'spread' },
      { id: 's3_cap_4', triggerX: 3140, spawnX: 3880, baseY: 545, z: 172, vx: -175, hp: 1, powerup: 'barrier' },
      { id: 's3_cap_5', triggerX: 3940, spawnX: 4640, baseY: 535, z: 176, vx: -165, hp: 1, powerup: 'laser' },
    ],
    boss: {
      enemyId: 'boss_iron_fortress',
      name: '熔铁堡垒核心 Mk-III',
      subtitle: '炽焰高炉主战要塞',
      triggerX: 4450,
      arenaLockX: 4080,
      spawnX: 5060,
      spawnY: 555,
      hpMult: 1.24,
      atkMult: 1.06,
      phase2Escorts: [
        { enemyId: 'turret_bunker', x: 4700, y: 505 },
        { enemyId: 'assault_trooper', x: 4860, y: 595 },
        { enemyId: 'assault_trooper', x: 4920, y: 525 },
      ],
    },
  },

  // ==========================================================================
  // STAGE 4: 苍穹空堡 (Sky Battleship) — 7 ambushes, 4 barricades, 4 turrets, 6 capsules
  // ==========================================================================
  {
    stageIndex: 4,
    id: 'contra_stage_4',
    name: '第四关 · 苍穹空堡',
    shortName: '苍穹空堡',
    subtitle: '强登浮空战舰甲板，击溃天穹空堡主炮群',
    bgKey: 'bg-citadel',
    stageLength: CONTRA_STAGE_W,
    hpMult: 1.42,
    atkMult: 1.15,
    parScore: 23000,
    ambushZones: [
      {
        id: 's4_z1',
        triggerX: 720,
        lockCameraX: null,
        checkpointLabel: '空堡登陆甲板',
        spawns: [
          { enemyId: 'assault_trooper', x: 1200, y: 510 },
          { enemyId: 'assault_trooper', x: 1300, y: 590 },
          { enemyId: 'abyss_caller', x: 1410, y: 545 },
          { enemyId: 'shield_warden', x: 1490, y: 525 },
        ],
      },
      {
        id: 's4_z2',
        triggerX: 1320,
        lockCameraX: null,
        checkpointLabel: '副炮走廊',
        spawns: [
          { enemyId: 'shield_warden', x: 1820, y: 550 },
          { enemyId: 'assault_trooper', x: 1920, y: 505 },
          { enemyId: 'assault_trooper', x: 2000, y: 595 },
          { enemyId: 'abyss_caller', x: 2080, y: 540 },
        ],
      },
      {
        id: 's4_z3',
        triggerX: 1900,
        lockCameraX: 1760,
        checkpointLabel: '能源护盾塔',
        spawns: [
          { enemyId: 'abyss_demon', x: 2400, y: 540, isElite: true },
          { enemyId: 'assault_trooper', x: 2490, y: 505 },
          { enemyId: 'assault_trooper', x: 2560, y: 595 },
          { enemyId: 'shield_warden', x: 2630, y: 545 },
        ],
      },
      {
        id: 's4_z4',
        triggerX: 2460,
        lockCameraX: null,
        checkpointLabel: '舰桥狙击线',
        spawns: [
          { enemyId: 'assault_trooper', x: 2960, y: 510 },
          { enemyId: 'abyss_caller', x: 3060, y: 585 },
          { enemyId: 'elite_lugaru', x: 3140, y: 540, isElite: true },
          { enemyId: 'assault_trooper', x: 3220, y: 515 },
        ],
      },
      {
        id: 's4_z5',
        triggerX: 3000,
        lockCameraX: 2880,
        checkpointLabel: '磁轨炮舱',
        spawns: [
          { enemyId: 'shield_warden', x: 3500, y: 520 },
          { enemyId: 'abyss_demon', x: 3600, y: 580, isElite: true },
          { enemyId: 'assault_trooper', x: 3680, y: 505 },
          { enemyId: 'abyss_caller', x: 3740, y: 555 },
        ],
      },
      {
        id: 's4_z6',
        triggerX: 3520,
        lockCameraX: null,
        checkpointLabel: '高空引擎室',
        spawns: [
          { enemyId: 'assault_trooper', x: 3980, y: 510 },
          { enemyId: 'assault_trooper', x: 4060, y: 590 },
          { enemyId: 'elite_lugaru', x: 4140, y: 545, isElite: true },
        ],
      },
      {
        id: 's4_z7',
        triggerX: 3980,
        lockCameraX: 3820,
        checkpointLabel: '主舰桥闸门',
        spawns: [
          { enemyId: 'abyss_demon', x: 4340, y: 530, isElite: true },
          { enemyId: 'shield_warden', x: 4410, y: 585 },
          { enemyId: 'abyss_caller', x: 4470, y: 510 },
          { enemyId: 'assault_trooper', x: 4510, y: 560 },
        ],
      },
    ],
    barricades: [
      { id: 's4_bar_1', x: 1440, y: 552, hp: 820, label: '苍穹能量壁垒' },
      { id: 's4_bar_2', x: 2340, y: 552, hp: 920, label: '舰桥装甲闸' },
      { id: 's4_bar_3', x: 3260, y: 552, hp: 980, label: '磁轨防线掩体' },
      { id: 's4_bar_4', x: 3860, y: 552, hp: 1080, label: '主炮防御钢壁' },
    ],
    turrets: [
      { enemyId: 'turret_bunker', x: 1600, y: 515 },
      { enemyId: 'turret_bunker', x: 2500, y: 585 },
      { enemyId: 'turret_bunker', x: 3420, y: 520 },
      { enemyId: 'turret_bunker', x: 4010, y: 585 },
    ],
    capsules: [
      { id: 's4_cap_1', triggerX: 440, spawnX: 1100, baseY: 535, z: 168, vx: -170, hp: 1, powerup: 'spread' },
      { id: 's4_cap_2', triggerX: 1180, spawnX: 1900, baseY: 545, z: 174, vx: -175, hp: 1, powerup: 'laser' },
      { id: 's4_cap_3', triggerX: 1920, spawnX: 2660, baseY: 530, z: 170, vx: -175, hp: 1, powerup: 'barrier' },
      { id: 's4_cap_4', triggerX: 2680, spawnX: 3420, baseY: 545, z: 176, vx: -175, hp: 1, powerup: 'fire' },
      { id: 's4_cap_5', triggerX: 3360, spawnX: 4100, baseY: 535, z: 172, vx: -180, hp: 1, powerup: 'machine' },
      { id: 's4_cap_6', triggerX: 3980, spawnX: 4680, baseY: 540, z: 178, vx: -170, hp: 1, powerup: 'barrier' },
    ],
    boss: {
      enemyId: 'boss_iron_fortress',
      name: '苍穹空堡 · 天穹核心',
      subtitle: '浮空战舰旗舰主脑',
      triggerX: 4450,
      arenaLockX: 4080,
      spawnX: 5060,
      spawnY: 555,
      hpMult: 1.42,
      atkMult: 1.15,
      phase2Escorts: [
        { enemyId: 'turret_bunker', x: 4680, y: 505 },
        { enemyId: 'abyss_caller', x: 4840, y: 600 },
        { enemyId: 'assault_trooper', x: 4910, y: 535 },
      ],
    },
  },

  // ==========================================================================
  // STAGE 5: 深渊总攻 (Abyss Core Fortress) — 7 ambushes, 5 barricades, 5 turrets, 6 capsules
  // ==========================================================================
  {
    stageIndex: 5,
    id: 'contra_stage_5',
    name: '第五关 · 深渊总攻',
    shortName: '深渊核心要塞',
    subtitle: '直捣深渊裂隙核心，彻底粉碎终极灭世堡垒',
    bgKey: 'bg-abyss',
    stageLength: CONTRA_STAGE_W,
    hpMult: 1.62,
    atkMult: 1.25,
    parScore: 28000,
    ambushZones: [
      {
        id: 's5_z1',
        triggerX: 700,
        lockCameraX: null,
        checkpointLabel: '裂隙外防阵',
        spawns: [
          { enemyId: 'assault_trooper', x: 1180, y: 505 },
          { enemyId: 'shield_warden', x: 1280, y: 575 },
          { enemyId: 'assault_trooper', x: 1380, y: 535 },
          { enemyId: 'abyss_caller', x: 1470, y: 590 },
        ],
      },
      {
        id: 's5_z2',
        triggerX: 1280,
        lockCameraX: null,
        checkpointLabel: '虚空火力带',
        spawns: [
          { enemyId: 'abyss_demon', x: 1780, y: 540, isElite: true },
          { enemyId: 'assault_trooper', x: 1880, y: 505 },
          { enemyId: 'assault_trooper', x: 1960, y: 595 },
          { enemyId: 'shield_warden', x: 2040, y: 545 },
        ],
      },
      {
        id: 's5_z3',
        triggerX: 1860,
        lockCameraX: 1720,
        checkpointLabel: '黑铁封锁线',
        spawns: [
          { enemyId: 'shield_warden', x: 2360, y: 515 },
          { enemyId: 'abyss_caller', x: 2450, y: 590 },
          { enemyId: 'elite_lugaru', x: 2540, y: 545, isElite: true },
          { enemyId: 'assault_trooper', x: 2620, y: 510 },
        ],
      },
      {
        id: 's5_z4',
        triggerX: 2440,
        lockCameraX: null,
        checkpointLabel: '深渊重炮廊',
        spawns: [
          { enemyId: 'abyss_demon', x: 2940, y: 525, isElite: true },
          { enemyId: 'assault_trooper', x: 3040, y: 585 },
          { enemyId: 'assault_trooper', x: 3120, y: 510 },
          { enemyId: 'abyss_caller', x: 3200, y: 555 },
        ],
      },
      {
        id: 's5_z5',
        triggerX: 3020,
        lockCameraX: 2900,
        checkpointLabel: '反应堆前庭',
        spawns: [
          { enemyId: 'abyss_demon', x: 3500, y: 520, isElite: true },
          { enemyId: 'abyss_demon', x: 3580, y: 590, isElite: true },
          { enemyId: 'assault_trooper', x: 3670, y: 540 },
          { enemyId: 'shield_warden', x: 3740, y: 510 },
        ],
      },
      {
        id: 's5_z6',
        triggerX: 3560,
        lockCameraX: null,
        checkpointLabel: '终极警戒带',
        spawns: [
          { enemyId: 'shield_warden', x: 4020, y: 530 },
          { enemyId: 'abyss_caller', x: 4100, y: 585 },
          { enemyId: 'assault_trooper', x: 4170, y: 505 },
          { enemyId: 'elite_lugaru', x: 4240, y: 555, isElite: true },
        ],
      },
      {
        id: 's5_z7',
        triggerX: 4020,
        lockCameraX: 3860,
        checkpointLabel: '灭世核心大门',
        spawns: [
          { enemyId: 'abyss_demon', x: 4360, y: 525, isElite: true },
          { enemyId: 'shield_warden', x: 4430, y: 585 },
          { enemyId: 'abyss_caller', x: 4490, y: 505 },
          { enemyId: 'assault_trooper', x: 4530, y: 560 },
        ],
      },
    ],
    barricades: [
      { id: 's5_bar_1', x: 1120, y: 552, hp: 920, label: '深渊合金障壁' },
      { id: 's5_bar_2', x: 1940, y: 552, hp: 1020, label: '虚空电磁铁壁' },
      { id: 's5_bar_3', x: 2740, y: 552, hp: 1120, label: '反应堆护甲墙' },
      { id: 's5_bar_4', x: 3440, y: 552, hp: 1200, label: '核心内环钢闸' },
      { id: 's5_bar_5', x: 3940, y: 552, hp: 1280, label: '终极防线壁垒' },
    ],
    turrets: [
      { enemyId: 'turret_bunker', x: 1280, y: 515 },
      { enemyId: 'turret_bunker', x: 2100, y: 585 },
      { enemyId: 'turret_bunker', x: 2900, y: 520 },
      { enemyId: 'turret_bunker', x: 3600, y: 585 },
      { enemyId: 'turret_bunker', x: 4060, y: 530 },
    ],
    capsules: [
      { id: 's5_cap_1', triggerX: 420, spawnX: 1080, baseY: 535, z: 170, vx: -175, hp: 1, powerup: 'machine' },
      { id: 's5_cap_2', triggerX: 1120, spawnX: 1840, baseY: 545, z: 174, vx: -180, hp: 1, powerup: 'laser' },
      { id: 's5_cap_3', triggerX: 1860, spawnX: 2600, baseY: 530, z: 172, vx: -180, hp: 1, powerup: 'spread' },
      { id: 's5_cap_4', triggerX: 2620, spawnX: 3360, baseY: 545, z: 176, vx: -180, hp: 1, powerup: 'barrier' },
      { id: 's5_cap_5', triggerX: 3340, spawnX: 4080, baseY: 535, z: 174, vx: -185, hp: 1, powerup: 'fire' },
      { id: 's5_cap_6', triggerX: 3980, spawnX: 4680, baseY: 540, z: 178, vx: -175, hp: 1, powerup: 'barrier' },
    ],
    boss: {
      enemyId: 'boss_iron_fortress',
      name: '深渊终极要塞 · 灭世核心',
      subtitle: '最终决战机械魔堡',
      triggerX: 4450,
      arenaLockX: 4080,
      spawnX: 5060,
      spawnY: 555,
      hpMult: 1.62,
      atkMult: 1.25,
      phase2Escorts: [
        { enemyId: 'turret_bunker', x: 4660, y: 505 },
        { enemyId: 'turret_bunker', x: 4660, y: 605 },
        { enemyId: 'abyss_demon', x: 4880, y: 555, isElite: true },
      ],
    },
  },
];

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

export function getContraWeaponDef(id: ContraWeaponId): ContraWeaponDef {
  return CONTRA_WEAPON_DEFS[id] ?? CONTRA_WEAPON_DEFS.machine;
}

export function getContraPowerupMeta(kind: ContraPowerupKind): ContraPowerupMeta {
  return CONTRA_POWERUP_META[kind] ?? CONTRA_POWERUP_META.machine;
}

export interface ContraClearReward {
  stageIndex: number;
  gold: number;
  crystals: number;
  shards: number;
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
): ContraClearReward {
  const stage = getContraStage(stageIndex);
  const safeLives = Math.max(0, Math.min(CONTRA_MAX_LIVES, Math.floor(Number.isFinite(livesLeft) ? livesLeft : 0)));
  const safeScore = Math.max(0, Math.floor(Number.isFinite(score) ? score : 0));
  const flawless = safeLives >= CONTRA_MAX_LIVES;

  const rank: 'S' | 'A' | 'B' =
    flawless || safeScore >= stage.parScore
      ? 'S'
      : safeLives >= 2 || safeScore >= Math.floor(stage.parScore * 0.72)
        ? 'A'
        : 'B';

  const idx = stage.stageIndex;
  const firstClearBonusCrystals = firstClear ? 18 + idx * 8 : 0;
  const rankBonusGold = rank === 'S' ? 140 : rank === 'A' ? 70 : 0;
  const rankBonusCrystals = rank === 'S' ? 10 : rank === 'A' ? 5 : 0;

  const gold = 220 + idx * 95 + safeLives * 50 + rankBonusGold;
  const crystals = 14 + idx * 6 + rankBonusCrystals + firstClearBonusCrystals;
  const shards = 3 + idx * 2 + (flawless ? 2 : 0);
  const battlePassXp = 85 + idx * 20 + (flawless ? 35 : 0) + (firstClear ? 40 : 0);
  const nextUnlockedStage = Math.min(CONTRA_STAGE_COUNT, idx + 1);

  return {
    stageIndex: idx,
    gold,
    crystals,
    shards,
    battlePassXp,
    firstClearBonusCrystals,
    rank,
    flawless,
    nextUnlockedStage,
  };
}

/**
 * Pure SaveData updater for Contra Assault clear settlement.
 * Updates unlocked stage (1..5), best scores per stage, currencies, and flawless medal.
 */
export function applyContraClearToSave(
  save: SaveData,
  stageIndex: number,
  livesLeft: number,
  score: number,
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
  const reward = calcContraClearRewards(idx, livesLeft, cleanScore, firstClear);

  const prevUnlocked = save.records.contraUnlockedStage ?? 1;
  const nextUnlocked = Math.max(prevUnlocked, reward.nextUnlockedStage);

  const medals = new Set(save.records.medals);
  if (reward.flawless) medals.add('contra_flawless');
  medals.add(`contra_clear_${idx}`);

  const nextSave: SaveData = {
    ...save,
    gold: save.gold + reward.gold,
    abyssCrystals: save.abyssCrystals + reward.crystals,
    abyssShards: save.abyssShards + reward.shards,
    records: {
      ...save.records,
      contraUnlockedStage: nextUnlocked,
      contraBestScores: {
        ...prevScores,
        [idx]: Math.max(prevBest, cleanScore),
      },
      medals: [...medals],
    },
  };

  return { save: nextSave, reward, firstClear, isNewBest };
}
