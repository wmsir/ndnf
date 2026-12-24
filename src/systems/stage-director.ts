import {
  ACT_COUNT,
  FLOOR_MAX_Y,
  FLOOR_MIN_Y,
  ROOM_LEFT_PAD,
  ROOM_RIGHT_PAD,
  STAGE_W,
  WORLD_ROOM_W,
} from '../data/constants.ts';
import { createSeededRng, getAvailableNodeIds } from './map.ts';
import type {
  CombatNavigationState,
  DifficultyId,
  EnemyId,
  RoomHazardEntity,
  RoomMode,
  RunMap,
} from '../types.ts';

export const PACING_TARGETS: Record<RoomMode, number> = {
  combat: 42,
  hell_pillar: 36,
  boss: 56,
  endless_abyss: 48,
  contra_assault: 110,
  hero_trial: 45,
  training: 999,
};

export const SESSION_PACING_SUMMARY = {
  roomSeconds: '35~65 秒',
  actMinutes: '4~5 分钟',
  fullRunMinutes: '16~22 分钟',
} as const;

export interface ActDirectorSpec {
  act: 1 | 2 | 3 | 4 | 5;
  name: string;
  subtitle: string;
  bgKey: 'bg-forest' | 'bg-ruins' | 'bg-volcano' | 'bg-citadel' | 'bg-abyss';
  bossId: EnemyId;
  bossName: string;
  bossVariant: 'projection' | 'finale' | null;
  bossTheme: 'tau' | 'projection' | 'fortress' | 'archon' | 'finale';
  accentColor: string;
}

/** Canonical 5-Act campaign metadata shared by map, world boss spawns, and UI headers. */
export const ACT_DIRECTOR_SPECS: Record<1 | 2 | 3 | 4 | 5, ActDirectorSpec> = {
  1: {
    act: 1,
    name: '幽影古林',
    subtitle: '暮光古林 · 裂隙外围',
    bgKey: 'bg-forest',
    bossId: 'boss_tau',
    bossName: '铁角督军·莫格罗斯',
    bossVariant: null,
    bossTheme: 'tau',
    accentColor: '#52e088',
  },
  2: {
    act: 2,
    name: '荒漠遗迹',
    subtitle: '灰烬遗迹 · 守卫高墙',
    bgKey: 'bg-ruins',
    bossId: 'boss_astral_phantom',
    bossName: '星陨秘影 · 裂隙领主',
    bossVariant: 'projection',
    bossTheme: 'projection',
    accentColor: '#5ce6ff',
  },
  3: {
    act: 3,
    name: '熔岩要塞',
    subtitle: '熔岩要塞 · 锻铁核心',
    bgKey: 'bg-volcano',
    bossId: 'boss_iron_fortress',
    bossName: '熔铁堡垒核心',
    bossVariant: null,
    bossTheme: 'fortress',
    accentColor: '#ff7b36',
  },
  4: {
    act: 4,
    name: '苍穹浮城',
    subtitle: '苍穹浮城 · 霜星圣殿',
    bgKey: 'bg-citadel',
    bossId: 'boss_frost_archon',
    bossName: '苍穹执政官 · 霜星圣影',
    bossVariant: null,
    bossTheme: 'archon',
    accentColor: '#7dd3fc',
  },
  5: {
    act: 5,
    name: '深渊王座',
    subtitle: '深渊王座 · 终焉回响',
    bgKey: 'bg-abyss',
    bossId: 'boss_abyss_lord',
    bossName: '深渊魔君 · 终焉',
    bossVariant: 'finale',
    bossTheme: 'finale',
    accentColor: '#c084fc',
  },
};

export function getActDirectorSpec(act: number): ActDirectorSpec {
  const clamped = Math.max(1, Math.min(ACT_COUNT, Math.round(act))) as 1 | 2 | 3 | 4 | 5;
  return ACT_DIRECTOR_SPECS[clamped] ?? ACT_DIRECTOR_SPECS[1];
}

export type DirectorFlowLabel = '护航减压' | '心流平衡' | '顺风施压';

export interface DirectorInput {
  act: number;
  layer: number;
  waveIndex: number;
  difficultyId: DifficultyId;
  roomMode: RoomMode;
  hpRatio: number;
  potionsHp: number;
  prevWaveSeconds?: number;
  waveDamageTakenPct?: number;
  maxCombo?: number;
  runFlowRating?: number;
}

export interface DirectorState {
  flowRating: number;
  hpMult: number;
  atkMult: number;
  aggroScale: number;
  maxAttackTokens: 1 | 2 | 3;
  potionDropBonus: number;
  label: DirectorFlowLabel;
  targetRoomSec: number;
}

export interface WaveSpawnPlan {
  enemyId: EnemyId;
  x: number;
  y: number;
}

export interface RouteRecommendation {
  nodeId: string;
  badge: string;
  reason: string;
}

export interface CombatHint {
  tone: 'warn' | 'epic' | 'info';
  text: string;
  target?: 'pot-hp' | 'awk' | 'dash' | 'pillar';
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

/**
 * Computes adaptive flow-channel difficulty modifiers from recent wave & HP telemetry.
 * Struggling players receive subtle breathing room and higher potion drop chance;
 * dominating players get slightly tighter pace and extra pressure within safe bounds.
 */
export function computeDirectorState(input: DirectorInput): DirectorState {
  const targetRoomSec = PACING_TARGETS[input.roomMode] ?? 42;
  const targetWaveSec = Math.max(10, targetRoomSec / 3);
  const baseFlow = clamp(input.runFlowRating ?? 0, -1, 1);

  let liveDelta = 0;
  if (input.hpRatio < 0.34) {
    liveDelta -= 0.55;
  } else if (input.hpRatio < 0.5) {
    liveDelta -= 0.3;
  }
  if (input.potionsHp <= 1 && input.hpRatio < 0.62) {
    liveDelta -= 0.2;
  }
  if ((input.waveDamageTakenPct ?? 0) > 0.36) {
    liveDelta -= 0.25;
  }

  if (
    input.hpRatio >= 0.82 &&
    input.prevWaveSeconds !== undefined &&
    input.prevWaveSeconds > 0 &&
    input.prevWaveSeconds < targetWaveSec * 0.72
  ) {
    liveDelta += 0.35;
  }
  if ((input.maxCombo ?? 0) >= 24 && input.hpRatio >= 0.75) {
    liveDelta += 0.22;
  }

  const flow = clamp(baseFlow * 0.6 + liveDelta * 0.65, -1, 1);

  const hpMult = Number(clamp(1 + flow * 0.18, 0.84, 1.22).toFixed(3));
  const atkMult = Number(
    clamp(1 + flow * 0.12 - (input.hpRatio < 0.35 ? 0.08 : 0), 0.8, 1.12).toFixed(3),
  );
  const aggroScale = Number(clamp(1 + flow * 0.12, 0.85, 1.14).toFixed(3));

  let maxAttackTokens: 1 | 2 | 3 = 2;
  if (
    input.hpRatio < 0.32 &&
    (input.difficultyId === 'normal' || input.difficultyId === 'expert')
  ) {
    maxAttackTokens = 1;
  } else if (
    (input.difficultyId === 'master' || input.difficultyId === 'king') &&
    input.waveIndex >= 3 &&
    flow > 0.35 &&
    input.hpRatio > 0.72
  ) {
    maxAttackTokens = 3;
  }

  let potionDropBonus = 0;
  if (input.hpRatio < 0.45) potionDropBonus = 0.32;
  else if (input.hpRatio < 0.65 && input.potionsHp <= 1) potionDropBonus = 0.2;

  const label: DirectorFlowLabel =
    flow <= -0.25 ? '护航减压' : flow >= 0.25 ? '顺风施压' : '心流平衡';

  return {
    flowRating: Number(flow.toFixed(3)),
    hpMult,
    atkMult,
    aggroScale,
    maxAttackTokens,
    potionDropBonus,
    label,
    targetRoomSec,
  };
}

/**
 * Exponential moving average of run-level skill flow across cleared rooms [-1, 1].
 */
export function updateRunFlowRating(
  prevRating: number,
  roomStats: {
    clearSeconds: number;
    targetSeconds: number;
    hpLeftRatio: number;
    maxCombo: number;
  },
): number {
  const safeTarget = Math.max(12, roomStats.targetSeconds);
  const paceRatio = roomStats.clearSeconds / safeTarget;

  let roomScore = 0;
  if (roomStats.hpLeftRatio >= 0.8 && paceRatio < 0.8) roomScore += 0.55;
  else if (roomStats.hpLeftRatio >= 0.65 && paceRatio <= 1.05) roomScore += 0.2;
  else if (roomStats.hpLeftRatio < 0.35 || paceRatio > 1.45) roomScore -= 0.55;
  else if (roomStats.hpLeftRatio < 0.52) roomScore -= 0.25;

  if (roomStats.maxCombo >= 28) roomScore += 0.2;

  const next = clamp(prevRating * 0.65 + clamp(roomScore, -1, 1) * 0.35, -1, 1);
  return Number(next.toFixed(3));
}

/**
 * Calibrated 5-Act & Layer progression curve.
 * Preserves verified Act 1–3 combat curves (keeping playtest benchmarks & challenge modes intact)
 * while adding Act 3 Iron Fortress, Act 4 Sky Citadel Archon, and Act 5 Final Abyss Lord scaling.
 */
export function getActDifficultyCurve(
  act: number,
  layer: number,
  _roomMode: RoomMode,
  enemyId?: EnemyId,
): { hpScale: number; atkScale: number } {
  const safeAct = Math.max(1, Math.min(ACT_COUNT, Math.round(act)));
  const safeLayer = Math.max(0, layer);

  if (enemyId === 'boss_tau') {
    return {
      hpScale: safeAct <= 1 ? 2.75 : 3.1,
      atkScale: safeAct <= 1 ? 0.92 : 1.0,
    };
  }

  if (enemyId === 'boss_astral_phantom') {
    return {
      hpScale: safeAct <= 2 ? 3.1 : 3.6,
      atkScale: safeAct <= 2 ? 0.8 : 0.88,
    };
  }

  if (enemyId === 'boss_frost_archon') {
    if (safeAct <= 3) return { hpScale: 3.65, atkScale: 0.8 };
    if (safeAct === 4) return { hpScale: 4.35, atkScale: 0.84 };
    return { hpScale: 4.9, atkScale: 0.9 };
  }

  if (enemyId === 'boss_wall_gate') {
    return { hpScale: 3.25, atkScale: 0.78 };
  }

  if (enemyId === 'boss_sky_gunship') {
    return { hpScale: 3.35, atkScale: 0.79 };
  }

  if (enemyId === 'boss_magma_scorpion') {
    return { hpScale: 3.55, atkScale: 0.82 };
  }

  if (enemyId === 'boss_orbital_dreadnought') {
    return { hpScale: 3.85, atkScale: 0.85 };
  }

  if (enemyId === 'boss_iron_fortress') {
    if (safeAct <= 2) return { hpScale: 2.85, atkScale: 0.74 };
    if (safeAct === 3) return { hpScale: 3.45, atkScale: 0.78 };
    if (safeAct === 4) return { hpScale: 4.15, atkScale: 0.84 };
    return { hpScale: 4.85, atkScale: 0.9 };
  }

  if (enemyId === 'boss_abyss_lord') {
    if (safeAct <= 2) {
      // Act 2: 星陨秘影 · 裂隙化身
      return { hpScale: 3.05, atkScale: 0.78 };
    }
    if (safeAct === 3) {
      // Act 3 legacy / Boss Rush parity
      return { hpScale: 6.15, atkScale: 0.75 };
    }
    if (safeAct === 4) {
      // Act 4: 苍穹执政官 · 霜星圣影
      return { hpScale: 6.55, atkScale: 0.82 };
    }
    // Act 5: 深渊魔君 · 终焉
    return { hpScale: 7.45, atkScale: 0.88 };
  }

  const hpTable = [2.2, 2.48, 5.65, 6.65, 7.8];
  const atkTable = [0.88, 0.94, 0.98, 1.04, 1.1];
  const hpBase = hpTable[safeAct - 1] ?? 2.2;
  const atkBase = atkTable[safeAct - 1] ?? 0.94;

  return {
    hpScale: Number((hpBase * (1 + safeLayer * 0.06)).toFixed(3)),
    atkScale: Number((atkBase * (1 + safeLayer * 0.02)).toFixed(3)),
  };
}

function pickSafeWaveX(
  preferredX: number,
  playerX: number,
  rng: () => number,
): number {
  const minX = ROOM_LEFT_PAD + 75;
  const maxX = WORLD_ROOM_W - ROOM_RIGHT_PAD - 75;
  let x = clamp(preferredX, minX, maxX);
  if (Math.abs(x - playerX) < 260) {
    const goRight = playerX <= WORLD_ROOM_W * 0.55;
    if (goRight) {
      x = clamp(playerX + 300 + rng() * 240, minX, maxX);
    } else {
      x = clamp(playerX - 300 - rng() * 240, minX, maxX);
    }
    if (Math.abs(x - playerX) < 240) {
      x = playerX > WORLD_ROOM_W * 0.5 ? minX + rng() * 140 : maxX - rng() * 140;
    }
  }
  return Math.round(clamp(x, minX, maxX));
}

/**
 * Generates role-balanced, anti-face-spawn wave rosters for combat & endless rooms across Acts 1–5.
 * Acts 3–4 tastefully blend `assault_trooper` and `turret_bunker` (capped to avoid bullet clutter).
 */
export function composeWaveSpawns(opts: {
  act: number;
  wave: number;
  isEndless: boolean;
  endlessDepth: number;
  playerX: number;
  flowRating: number;
  rng: () => number;
}): WaveSpawnPlan[] {
  const { act, wave, isEndless, endlessDepth, playerX, flowRating, rng } = opts;
  const laneSpan = Math.max(40, FLOOR_MAX_Y - FLOOR_MIN_Y - 52);
  const spawns: WaveSpawnPlan[] = [];
  let rangedCount = 0;
  let turretCount = 0;

  const chooseEnemy = (pool: EnemyId[], fallback: EnemyId): EnemyId => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = pool[Math.floor(rng() * pool.length)] ?? fallback;
      const isTurret = candidate === 'turret_bunker';
      const isRangedRole =
        candidate === 'goblin_thrower' ||
        candidate === 'abyss_caller' ||
        candidate === 'turret_bunker' ||
        candidate === 'assault_trooper';
      if (isTurret && turretCount >= 1) continue;
      if (isRangedRole && rangedCount >= 2) continue;
      if (isTurret) turretCount += 1;
      if (isRangedRole) rangedCount += 1;
      return candidate;
    }
    return fallback;
  };

  if (wave === 1) {
    const count = isEndless ? 5 : Math.min(6, 4 + Math.floor(act / 2));
    const pool: EnemyId[] = isEndless
      ? ['lugaru', 'shield_warden', 'abyss_caller', 'assault_trooper', 'abyss_demon']
      : act === 1
        ? ['goblin', 'goblin_thrower', 'lugaru']
        : act === 2
          ? ['goblin', 'shield_warden', 'lugaru', 'abyss_caller', 'elite_lugaru']
          : act === 3
            ? ['assault_trooper', 'shield_warden', 'lugaru', 'turret_bunker', 'elite_lugaru']
            : act === 4
              ? ['assault_trooper', 'abyss_caller', 'shield_warden', 'turret_bunker', 'abyss_demon']
              : ['assault_trooper', 'shield_warden', 'abyss_caller', 'elite_lugaru', 'abyss_demon'];

    for (let i = 0; i < count; i++) {
      const eid = chooseEnemy(pool, 'goblin');
      const rawX = 680 + i * 150 + (rng() - 0.5) * 60;
      const x = pickSafeWaveX(rawX, playerX, rng);
      const y = FLOOR_MIN_Y + 26 + ((i * 53) % laneSpan);
      spawns.push({ enemyId: eid, x, y });
    }
    return spawns;
  }

  if (wave === 2) {
    const extraHard = flowRating >= 0.35 && act >= 2 ? 1 : 0;
    const count = isEndless ? 6 : Math.min(7, 5 + (act >= 2 ? 1 : 0) + extraHard);
    const pool: EnemyId[] = isEndless
      ? ['lugaru', 'shield_warden', 'abyss_caller', 'assault_trooper', 'elite_lugaru', 'abyss_demon']
      : act === 1
        ? ['goblin', 'goblin_thrower', 'lugaru', 'shield_warden']
        : act === 2
          ? ['shield_warden', 'lugaru', 'abyss_caller', 'elite_lugaru', 'abyss_demon']
          : act === 3
            ? ['assault_trooper', 'shield_warden', 'turret_bunker', 'elite_lugaru', 'abyss_demon']
            : act === 4
              ? ['assault_trooper', 'abyss_caller', 'shield_warden', 'turret_bunker', 'abyss_demon']
              : ['assault_trooper', 'shield_warden', 'abyss_caller', 'elite_lugaru', 'abyss_demon'];

    for (let i = 0; i < count; i++) {
      const eid =
        i === 0 && act >= 2
          ? 'shield_warden'
          : i === 1 && (act === 3 || act === 4) && turretCount < 1 && rangedCount < 2
            ? ((turretCount += 1), (rangedCount += 1), 'turret_bunker')
            : i === 1 && act >= 2 && rangedCount < 2
              ? ((rangedCount += 1), 'abyss_caller')
              : chooseEnemy(pool, 'lugaru');
      const flankLeft = i === count - 1 && playerX > 560 && eid !== 'turret_bunker';
      const anchorX = clamp(playerX + 340, 740, 1260);
      const rawX = flankLeft
        ? Math.max(ROOM_LEFT_PAD + 110, playerX - 340)
        : anchorX + (i * 420) / Math.max(1, count - 1) + (rng() - 0.5) * 40;
      const x = pickSafeWaveX(rawX, playerX, rng);
      const y = FLOOR_MIN_Y + 26 + ((i * 61) % laneSpan);
      spawns.push({ enemyId: eid, x, y });
    }
    return spawns;
  }

  // Wave 3 (Final Wave): 1-2 Elites + 3-4 escorts (with Shield Warden / Abyss Caller / Assault Trooper tactical roles)
  const eliteCount =
    flowRating <= -0.4 && act <= 2 ? 1 : isEndless || act >= 2 ? 2 : 1;
  const eliteId: EnemyId = isEndless || act >= 2 ? 'abyss_demon' : 'elite_lugaru';
  const wave3Anchor = clamp(playerX + 380, 760, 1380);
  for (let i = 0; i < eliteCount; i++) {
    const rawX = wave3Anchor + i * 165;
    const x = pickSafeWaveX(rawX, playerX, rng);
    const y = FLOOR_MIN_Y + 42 + i * 84;
    spawns.push({ enemyId: eliteId, x, y });
  }

  const escortCount = isEndless ? 4 : 3 + (act >= 3 ? 1 : 0);
  const escortPool: EnemyId[] =
    act === 1
      ? ['goblin', 'goblin_thrower', 'lugaru', 'shield_warden']
      : act === 2
        ? ['lugaru', 'shield_warden', 'abyss_caller', 'elite_lugaru']
        : act === 3 || act === 4
          ? ['assault_trooper', 'shield_warden', 'abyss_caller', 'elite_lugaru']
          : ['assault_trooper', 'shield_warden', 'abyss_caller', 'abyss_demon'];

  for (let i = 0; i < escortCount; i++) {
    const eid =
      i === 0
        ? 'shield_warden'
        : i === 1 && act >= 2 && rangedCount < 2
          ? ((rangedCount += 1), 'abyss_caller')
          : chooseEnemy(escortPool, 'lugaru');
    const rawX = i === escortCount - 1 && playerX > 660
      ? Math.max(ROOM_LEFT_PAD + 120, playerX - 350)
      : wave3Anchor - 60 + i * 135 + (rng() - 0.5) * 35;
    const x = pickSafeWaveX(rawX, playerX, rng);
    const y = FLOOR_MIN_Y + 28 + ((i * 49) % laneSpan);
    spawns.push({ enemyId: eid, x, y });
  }

  if ((isEndless && endlessDepth % 2 === 1) || rng() < 0.25) {
    spawns.push({
      enemyId: 'treasure_goblin',
      x: pickSafeWaveX(wave3Anchor + 120, playerX, rng),
      y: (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5,
    });
  }

  return spawns;
}

/**
 * Recommends the highest-value next Star-Map node given current player vitals & resources.
 */
export function recommendNextNode(
  map: RunMap,
  state: {
    hpRatio: number;
    potionsHp: number;
    gold: number;
    flowRating: number;
  },
): RouteRecommendation | null {
  const availIds = getAvailableNodeIds(map);
  if (availIds.length === 0) return null;

  const nodes = availIds
    .map((id) => map.nodes[id])
    .filter((n): n is NonNullable<typeof n> => Boolean(n));
  if (nodes.length === 0) return null;

  const byType = (t: string) => nodes.find((n) => n.type === t);

  const boss = byType('boss');
  if (boss) {
    return {
      nodeId: boss.id,
      badge: '决战领主',
      reason: '前方即为本幕领主殿堂，进场记得先躲红圈再交爆发连招！',
    };
  }

  if (state.hpRatio < 0.58) {
    const camp = byType('campfire');
    if (camp) {
      return {
        nodeId: camp.id,
        badge: '推荐休整',
        reason: '当前生命偏低，建议先去篝火回血并补充药剂，稳健推进。',
      };
    }
    const shop = byType('shop');
    if (shop && state.gold >= 120) {
      return {
        nodeId: shop.id,
        badge: '推荐补给',
        reason: '可在黑市补购药水与装备，恢复状态迎接后续战斗。',
      };
    }
  }

  if (state.gold >= 240) {
    const shop = byType('shop');
    if (shop) {
      return {
        nodeId: shop.id,
        badge: '推荐补强',
        reason: '金币充裕，进哥布林黑市可快速购入高阶装备或元素祝福。',
      };
    }
  }

  if (state.hpRatio >= 0.72) {
    const pillar = byType('hell_pillar');
    if (pillar) {
      return {
        nodeId: pillar.id,
        badge: '高收益',
        reason: '状态良好！击碎深渊狂宴柱必掉神器/史诗光柱与宝藏哥布林。',
      };
    }
  }

  const altar = byType('altar');
  if (altar && state.hpRatio >= 0.65) {
    return {
      nodeId: altar.id,
      badge: '祝福契约',
      reason: '可用少量生命或祈愿直接换取额外祝福或大量资源。',
    };
  }

  const event = byType('event');
  if (event) {
    return {
      nodeId: event.id,
      badge: '奇遇探索',
      reason: '触发随机深渊奇遇，有机会低成本获得遗物与祝福。',
    };
  }

  const fallback = byType('combat') ?? nodes[0];
  return {
    nodeId: fallback.id,
    badge: state.flowRating < -0.25 ? '稳步积累' : '正面推进',
    reason: '清剿魔物获取元素祝福与金币，持续叠加元素羁绊。',
  };
}

/**
 * Computes the single highest-priority real-time coaching hint during combat.
 */
export function computeCombatHint(input: {
  touchLayout: boolean;
  urgentTelegraph: boolean;
  hpRatio: number;
  potionsHp: number;
  potionCooldown: number;
  awakeningCharge: number;
  awakeningOnCd: boolean;
  roomMode: RoomMode;
  pillarAlive: boolean;
  pillarActivated: boolean;
  bossPhase: number;
  waveBannerTimer: number;
}): CombatHint | null {
  if (input.urgentTelegraph) {
    return {
      tone: 'warn',
      text: input.touchLayout
        ? '⚠️ 红圈预警！点右下「闪避」触发极限闪避或「跳跃」躲招'
        : '⚠️ 红圈预警！按 Shift/右键 极限闪避或 Space/K 跳离危险区',
      target: 'dash',
    };
  }

  if (input.hpRatio < 0.36 && input.potionsHp > 0 && input.potionCooldown <= 0) {
    return {
      tone: 'warn',
      text: input.touchLayout
        ? '❤️ 生命危急！点击右侧红色 HP 药瓶立即回血'
        : '❤️ 生命危急！按 Q 使用生命药水回血',
      target: 'pot-hp',
    };
  }

  if (input.awakeningCharge >= 100 && !input.awakeningOnCd) {
    return {
      tone: 'epic',
      text: input.touchLayout
        ? '🔥 觉醒能量已满！点击最上方紫色「觉醒」释放无敌奥义'
        : '🔥 觉醒能量已满！按 5 释放无敌觉醒奥义',
      target: 'awk',
    };
  }

  if (
    input.roomMode === 'hell_pillar' &&
    input.pillarAlive &&
    !input.pillarActivated
  ) {
    return {
      tone: 'info',
      text: '🔮 先击碎中央「深渊狂宴柱」，召唤宝藏哥布林与史诗光柱！',
      target: 'pillar',
    };
  }

  if (input.bossPhase >= 2 && input.waveBannerTimer > 0) {
    return {
      tone: 'epic',
      text: '👑 领主进入狂暴阶段！观察红圈前摇，普攻 4 连直接接技能触发 +15% 连携',
    };
  }

  return null;
}

/**
 * Computes room traversal & off-screen threat guidance (left-to-right flow, "GO >>", exit beacon).
 */
export function computeCombatNavigation(input: {
  enemies: ReadonlyArray<{
    x: number;
    y: number;
    hp: number;
    state: string;
    isBoss?: boolean;
    isElite?: boolean;
    isTreasure?: boolean;
  }>;
  pillar?: { x: number; y: number; hp: number; activated?: boolean; cleared?: boolean } | null;
  cameraX: number;
  viewportW?: number;
  waveIndex: number;
  totalWaves: number;
  roomMode: RoomMode;
  nextWaveDelayTimer: number;
  clearDelayTimer: number;
  roomCleared: boolean;
}): CombatNavigationState {
  const vw = input.viewportW ?? STAGE_W;
  const viewLeft = input.cameraX + 18;
  const viewRight = input.cameraX + vw - 18;
  const alive = input.enemies.filter((e) => e.hp > 0 && e.state !== 'dead');

  let offscreenLeft = 0;
  let offscreenRight = 0;
  let inViewCount = 0;
  let nearestLeftDist = Infinity;
  let nearestRightDist = Infinity;
  let leftTargetY: number | undefined;
  let rightTargetY: number | undefined;
  let leftBadge: string | undefined;
  let rightBadge: string | undefined;
  let leftPriority = false;
  let rightPriority = false;

  for (const e of alive) {
    if (e.x < viewLeft) {
      offscreenLeft += 1;
      const dist = viewLeft - e.x;
      const priority = Boolean(e.isBoss || e.isTreasure || e.isElite);
      if (dist < nearestLeftDist || (priority && !leftPriority)) {
        nearestLeftDist = dist;
        leftTargetY = e.y;
        leftBadge = e.isBoss ? 'BOSS' : e.isTreasure ? '宝藏' : e.isElite ? '精英' : undefined;
      }
      if (priority) leftPriority = true;
    } else if (e.x > viewRight) {
      offscreenRight += 1;
      const dist = e.x - viewRight;
      const priority = Boolean(e.isBoss || e.isTreasure || e.isElite);
      if (dist < nearestRightDist || (priority && !rightPriority)) {
        nearestRightDist = dist;
        rightTargetY = e.y;
        rightBadge = e.isBoss ? 'BOSS' : e.isTreasure ? '宝藏' : e.isElite ? '精英' : undefined;
      }
      if (priority) rightPriority = true;
    } else {
      inViewCount += 1;
    }
  }

  const unactivatedPillar =
    input.roomMode === 'hell_pillar' &&
    input.pillar &&
    input.pillar.hp > 0 &&
    !input.pillar.activated &&
    !input.pillar.cleared
      ? { x: input.pillar.x, y: input.pillar.y }
      : null;

  if (unactivatedPillar && alive.length === 0) {
    if (unactivatedPillar.x < viewLeft) {
      offscreenLeft += 1;
      leftTargetY = unactivatedPillar.y;
      leftBadge = '深渊柱';
      leftPriority = true;
    } else if (unactivatedPillar.x > viewRight) {
      offscreenRight += 1;
      rightTargetY = unactivatedPillar.y;
      rightBadge = '深渊柱';
      rightPriority = true;
    }
  }

  // 1. Cleared / slowmo finishing transition -> show right exit portal
  if (input.roomCleared || input.clearDelayTimer >= 0) {
    return {
      phase: 'cleared',
      objectiveText: '✓ 本区已肃清 · 正在前往下一关 ▶',
      showGoBanner: true,
      goDirection: 'right',
      goTitle: 'STAGE CLEAR!',
      goSubtitle: '区域肃清 · 前往右侧深渊传送门 ▶',
      showExitPortal: true,
      offscreenLeft: 0,
      offscreenRight: 0,
      pillarTarget: null,
    };
  }

  // 2. Between waves -> urge player right
  if (alive.length === 0 && input.nextWaveDelayTimer > 0) {
    return {
      phase: 'wave_incoming',
      objectiveText: `▶ 第 ${input.waveIndex}/${input.totalWaves} 波已肃清 · 向右推进迎击下一波`,
      showGoBanner: true,
      goDirection: 'right',
      goTitle: 'GO ❯❯',
      goSubtitle: `第 ${input.waveIndex}/${input.totalWaves} 波肃清 · 向右推进准备迎战`,
      showExitPortal: false,
      offscreenLeft: 0,
      offscreenRight: 0,
      pillarTarget: null,
    };
  }

  // 3. Hell pillar waiting to be shattered
  if (unactivatedPillar && alive.length === 0) {
    const dir: 'left' | 'right' = unactivatedPillar.x < input.cameraX + vw * 0.45 ? 'left' : 'right';
    return {
      phase: 'pillar',
      objectiveText:
        dir === 'right'
          ? '🔮 前方发现深渊狂宴柱 · 击碎开启宝藏狂潮 ▶'
          : '🔮 击碎左侧深渊狂宴柱 · 唤醒宝藏狂潮 ◀',
      showGoBanner: true,
      goDirection: dir,
      goTitle: dir === 'right' ? 'GO ❯❯' : '❮❮ 深渊柱',
      goSubtitle: '普攻或技能击碎「深渊狂宴柱」召唤魔物与史诗装备',
      showExitPortal: false,
      offscreenLeft,
      offscreenRight,
      leftTargetY,
      rightTargetY,
      leftBadge,
      rightBadge,
      leftPriority,
      rightPriority,
      pillarTarget: unactivatedPillar,
    };
  }

  // 4. Screen clear locally, remaining enemies off-screen
  if (inViewCount === 0 && alive.length > 0) {
    const goLeft = offscreenRight === 0 || (leftPriority && !rightPriority);
    const dir: 'left' | 'right' = goLeft ? 'left' : 'right';
    const targetCount = dir === 'right' ? offscreenRight : offscreenLeft;
    return {
      phase: 'advance',
      objectiveText:
        dir === 'right'
          ? `▶ 当前视野已清空 · 向右追击剩余 ${targetCount} 只魔物`
          : `◀ 后方还有 ${targetCount} 只魔物 · 向左折返清剿`,
      showGoBanner: true,
      goDirection: dir,
      goTitle: dir === 'right' ? 'GO ❯❯' : '❮❮ 折返',
      goSubtitle:
        dir === 'right'
          ? `向右推进 · 前方还有 ${targetCount} 只魔物`
          : `向左折返 · 左侧还有 ${targetCount} 只魔物`,
      showExitPortal: false,
      offscreenLeft,
      offscreenRight,
      leftTargetY,
      rightTargetY,
      leftBadge,
      rightBadge,
      leftPriority,
      rightPriority,
      pillarTarget: unactivatedPillar,
    };
  }

  // 5. Active brawl in viewport
  let extra = '';
  if (offscreenRight > 0 && offscreenLeft > 0) {
    extra = ` · 左右两侧还有 ${offscreenLeft + offscreenRight} 只`;
  } else if (offscreenRight > 0) {
    extra = ` · 右侧还有 ${offscreenRight} 只 ▶`;
  } else if (offscreenLeft > 0) {
    extra = ` · 左侧还有 ${offscreenLeft} 只 ◀`;
  } else if (unactivatedPillar) {
    extra = ' · 击碎中央深渊柱 🔮';
  }

  const wavePrefix =
    input.roomMode === 'training'
      ? '🎯 演武场'
      : input.roomMode === 'contra_assault'
      ? '🔥 铁壁突袭'
      : input.roomMode === 'hero_trial'
        ? '🏛️ 英雄试炼'
        : input.roomMode === 'boss'
          ? '⚔️ 首领战'
          : input.roomMode === 'hell_pillar'
            ? `🔮 狂宴柱 ${input.waveIndex}/${input.totalWaves}`
            : `⚔️ 第 ${input.waveIndex}/${input.totalWaves} 波`;

  return {
    phase: 'fight',
    objectiveText: `${wavePrefix} · 肃清区域魔物 (${alive.length})${extra}`,
    showGoBanner: false,
    goDirection: 'right',
    goTitle: '',
    goSubtitle: '',
    showExitPortal: false,
    offscreenLeft,
    offscreenRight,
    leftTargetY,
    rightTargetY,
    leftBadge,
    rightBadge,
    leftPriority,
    rightPriority,
    pillarTarget: unactivatedPillar,
  };
}

/**
 * Deterministically generates 1–2 interactive biome hazards for campaign & endless combat rooms.
 * Iron Assault uses its own `ContraHazardZone`s and returns `[]` here.
 */
export function generateRoomHazards(
  act: number,
  seed: number,
  roomMode: RoomMode,
): RoomHazardEntity[] {
  if (roomMode === 'contra_assault' || roomMode === 'boss' || roomMode === 'training') {
    return [];
  }
  const safeAct = Math.max(1, Math.min(ACT_COUNT, Math.round(act)));
  const rng = createSeededRng(((seed >>> 0) ^ (safeAct * 0x517cc1b7)) >>> 0);
  const count = roomMode === 'endless_abyss' || safeAct >= 4 ? 2 : 1;

  const kindsForAct = (a: number, idx: number): RoomHazardEntity['kind'] => {
    if (a === 1) return 'poison_pool';
    if (a === 2) return 'lava_geyser';
    if (a === 3) return 'lava_geyser';
    if (a === 4) return idx % 2 === 0 ? 'ice_patch' : 'arc_pylon';
    return 'void_well';
  };

  const hazards: RoomHazardEntity[] = [];
  for (let i = 0; i < count; i++) {
    const kind = kindsForAct(safeAct, i);
    const x = Math.round(
      count === 1 ? 760 + rng() * 520 : i === 0 ? 580 + rng() * 280 : 1120 + rng() * 340,
    );
    const y = Math.round(FLOOR_MIN_Y + 34 + rng() * Math.max(40, FLOOR_MAX_Y - FLOOR_MIN_Y - 68));
    const radius = kind === 'void_well' ? 84 : kind === 'lava_geyser' ? 78 : 74;
    const period = Number((kind === 'poison_pool' || kind === 'ice_patch' ? 5.2 : 4.4 + i * 0.6).toFixed(2));
    hazards.push({
      id: `hz_a${safeAct}_${i}`,
      kind,
      x,
      y,
      radius,
      timer: Number((i * 1.4).toFixed(2)),
      period,
      active: kind === 'poison_pool' || kind === 'ice_patch',
    });
  }
  return hazards;
}
