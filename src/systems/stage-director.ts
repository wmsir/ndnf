import {
  FLOOR_MAX_Y,
  FLOOR_MIN_Y,
  ROOM_LEFT_PAD,
  ROOM_RIGHT_PAD,
  STAGE_W,
  WORLD_ROOM_W,
} from '../data/constants.ts';
import { getAvailableNodeIds } from './map.ts';
import type {
  CombatNavigationState,
  DifficultyId,
  EnemyId,
  RoomMode,
  RunMap,
} from '../types.ts';

export const PACING_TARGETS: Record<RoomMode, number> = {
  combat: 42,
  hell_pillar: 36,
  boss: 56,
  endless_abyss: 48,
};

export const SESSION_PACING_SUMMARY = {
  roomSeconds: '35~65 秒',
  actMinutes: '4~5 分钟',
  fullRunMinutes: '12~15 分钟',
} as const;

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
 * Calibrated Act & Layer progression curve.
 * Keeps Act 1 snappy yet meaty (~35s rooms), makes Act 2 Boss ("Projection") a fair
 * bridge instead of a sudden spike, and crowns Act 3 Boss ("True Form") as the climax.
 */
export function getActDifficultyCurve(
  act: number,
  layer: number,
  _roomMode: RoomMode,
  enemyId?: EnemyId,
): { hpScale: number; atkScale: number } {
  const safeAct = Math.max(1, Math.min(3, Math.round(act)));
  const safeLayer = Math.max(0, layer);

  if (enemyId === 'boss_tau') {
    return {
      hpScale: safeAct <= 1 ? 2.75 : 3.1,
      atkScale: safeAct <= 1 ? 0.92 : 1.0,
    };
  }

  if (enemyId === 'boss_abyss_lord') {
    if (safeAct <= 2) {
      // Act 2: 深渊魔君·投影 — stepped clearly between Act 1 Tau and Act 3 Finale
      return { hpScale: 3.05, atkScale: 0.78 };
    }
    // Act 3: 深渊魔君·终焉 — true climactic finale scaling against late-run boon stacks
    return { hpScale: 6.15, atkScale: 0.75 };
  }

  const hpTable = [2.2, 2.48, 5.65];
  const atkTable = [0.88, 0.94, 0.98];
  const hpBase = hpTable[safeAct - 1] ?? 1.48;
  const atkBase = atkTable[safeAct - 1] ?? 1.14;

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
    // If still clipped against a wall, spawn cleanly across the opposite corridor
    if (Math.abs(x - playerX) < 240) {
      x = playerX > WORLD_ROOM_W * 0.5 ? minX + rng() * 140 : maxX - rng() * 140;
    }
  }
  return Math.round(clamp(x, minX, maxX));
}

/**
 * Generates role-balanced, anti-face-spawn wave rosters for combat & endless rooms.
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

  const chooseEnemy = (pool: EnemyId[], fallback: EnemyId): EnemyId => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const candidate = pool[Math.floor(rng() * pool.length)] ?? fallback;
      const isRangedRole = candidate === 'goblin_thrower' || candidate === 'abyss_caller';
      if (isRangedRole && rangedCount >= 2) {
        continue;
      }
      if (isRangedRole) rangedCount += 1;
      return candidate;
    }
    return fallback;
  };

  if (wave === 1) {
    const count = isEndless ? 5 : Math.min(5, 4 + Math.floor(act / 2));
    const pool: EnemyId[] = isEndless
      ? ['lugaru', 'shield_warden', 'abyss_caller', 'abyss_demon']
      : act === 1
        ? ['goblin', 'goblin_thrower', 'lugaru']
        : ['goblin', 'shield_warden', 'lugaru', 'abyss_caller', 'elite_lugaru'];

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
    const count = isEndless ? 6 : 5 + (act >= 2 ? 1 : 0) + extraHard;
    const pool: EnemyId[] = isEndless
      ? ['lugaru', 'shield_warden', 'abyss_caller', 'elite_lugaru', 'abyss_demon']
      : act === 1
        ? ['goblin', 'goblin_thrower', 'lugaru', 'shield_warden']
        : ['shield_warden', 'lugaru', 'abyss_caller', 'elite_lugaru', 'abyss_demon'];

    for (let i = 0; i < count; i++) {
      const eid =
        i === 0 && act >= 2
          ? 'shield_warden'
          : i === 1 && act >= 2 && rangedCount < 2
            ? ((rangedCount += 1), 'abyss_caller')
            : chooseEnemy(pool, 'lugaru');
      // Keep tight combat staging near the player without face-spawning
      const flankLeft = i === count - 1 && playerX > 560;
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

  // Wave 3 (Final Wave): 1-2 Elites + 3-4 escorts (with Shield Warden / Abyss Caller tactical roles)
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
      : ['lugaru', 'shield_warden', 'abyss_caller', 'elite_lugaru'];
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
    input.roomMode === 'boss'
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
