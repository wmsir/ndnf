import {
  FLOOR_MAX_Y,
  FLOOR_MIN_Y,
  ROOM_LEFT_PAD,
  ROOM_RIGHT_PAD,
  WORLD_ROOM_W,
} from '../data/constants.ts';
import { getEnemyDef } from '../data/enemies.ts';
import type { Actor, TelegraphZone } from '../types.ts';

export interface AiContext {
  player: Actor;
  enemies: Actor[];
  aggroMult: number;
  maxAttackTokens?: number;
  rng: () => number;
  startEnemyMove: (enemy: Actor, moveId: string) => void;
  spawnTelegraph: (zone: Omit<TelegraphZone, 'id' | 'triggered'>) => void;
  spawnCoinDrop: (x: number, y: number, amount: number) => void;
  spawnAfterimage: (actor: Actor, tint: string) => void;
  emitText: (x: number, y: number, z: number, text: string, color: string) => void;
  emitVfx: (kind: 'void_rift' | 'awakening' | 'impact', x: number, y: number, radius: number, color: string) => void;
  onBossPhaseChange?: (boss: Actor, phase: number, bannerText: string) => void;
}

const MAX_ATTACK_TOKENS = 2;

function isCustomAiEnemy(e: Actor): boolean {
  return (
    Boolean(e.isBoss) ||
    Boolean(e.isTreasure) ||
    e.enemyId === 'turret_bunker' ||
    e.enemyId === 'assault_trooper' ||
    e.enemyId === 'training_dummy'
  );
}

/**
 * Updates token budget and AI behavior for all active enemies.
 */
export function updateEnemiesAi(ctx: AiContext, dt: number): void {
  const { player, enemies } = ctx;
  if (player.state === 'dead' || player.hp <= 0) {
    for (const e of enemies) {
      if (e.state !== 'dead' && e.state !== 'attack') {
        e.vx = 0;
        e.vy = 0;
        e.state = 'idle';
      }
    }
    return;
  }

  // 1. Reclaim expired tokens and count currently active melee/ranged tokens
  let usedTokens = 0;
  for (const e of enemies) {
    if (e.state === 'dead' || e.hp <= 0) {
      e.hasToken = false;
      continue;
    }
    if (isCustomAiEnemy(e)) continue;
    if (e.state !== 'attack' && (e.aiCooldown ?? 0) > 0.2) {
      e.hasToken = false;
    }
    if (e.hasToken) usedTokens++;
  }

  const maxTokens = Math.max(1, Math.min(3, ctx.maxAttackTokens ?? MAX_ATTACK_TOKENS));
  // Assign available tokens to closest non-attacking, ready enemies
  if (usedTokens < maxTokens) {
    const candidates = enemies
      .filter(
        (e) =>
          e.state !== 'dead' &&
          e.hp > 0 &&
          !isCustomAiEnemy(e) &&
          !e.hasToken &&
          e.freezeTimer <= 0 &&
          e.hitstunTimer <= 0 &&
          (e.aiCooldown ?? 0) <= 0,
      )
      .sort(
        (a, b) =>
          Math.hypot(a.x - player.x, a.y - player.y) -
          Math.hypot(b.x - player.x, b.y - player.y),
      );

    for (const cand of candidates) {
      if (usedTokens >= maxTokens) break;
      cand.hasToken = true;
      usedTokens++;
    }
  }

  // 2. Step each enemy's AI
  for (const enemy of enemies) {
    if (enemy.state === 'dead' || enemy.hp <= 0) continue;

    enemy.aiCooldown = Math.max(0, (enemy.aiCooldown ?? 0) - dt);
    enemy.aiTimer = (enemy.aiTimer ?? 0) + dt;

    // Frozen or hitstunned enemies cannot act
    if (enemy.freezeTimer > 0 || enemy.state === 'hitstun' || enemy.state === 'knockdown') {
      continue;
    }

    if (enemy.enemyId === 'boss_tau') {
      checkTauPhaseTransition(ctx, enemy);
    } else if (enemy.enemyId === 'boss_abyss_lord') {
      checkAbyssLordPhaseTransition(ctx, enemy);
    }

    if (enemy.state === 'attack' || enemy.state === 'skill') {
      continue;
    }

    if (enemy.isTreasure || enemy.enemyId === 'treasure_goblin') {
      updateTreasureGoblinAi(ctx, enemy, dt);
      continue;
    }

    if (enemy.enemyId === 'boss_tau') {
      updateTauBossAi(ctx, enemy);
      continue;
    }

    if (enemy.enemyId === 'boss_abyss_lord') {
      updateAbyssLordBossAi(ctx, enemy);
      continue;
    }

    // Bespoke v2/v3 bosses & Iron Assault units are driven exclusively by CombatWorld.updateContraAndFortressAi
    if (isCustomAiEnemy(enemy)) {
      continue;
    }

    updateStandardEnemyAi(ctx, enemy);
  }
}

function updateTreasureGoblinAi(ctx: AiContext, enemy: Actor, dt: number): void {
  const { player } = ctx;
  const def = getEnemyDef('treasure_goblin');
  const slowMult =
    (enemy.staggerBreakTimer ?? 0) > 0
      ? 0.4
      : enemy.chillTimer > 0
        ? 0.58
        : 1;

  // Periodic coin drops while fleeing
  enemy.dropCoinsTimer = (enemy.dropCoinsTimer ?? 0.7) - dt;
  if (enemy.dropCoinsTimer <= 0) {
    enemy.dropCoinsTimer = 0.85;
    ctx.spawnCoinDrop(enemy.x, enemy.y, 18 + Math.floor(ctx.rng() * 14));
  }

  // Keep fleeing loop anchored within +/-460px around the central pillar arena (980px)
  // so players aren't forced into 1400px chases across empty edges.
  const tetherCenterX = 980;
  const minTetherX = Math.max(ROOM_LEFT_PAD + 110, tetherCenterX - 460);
  const maxTetherX = Math.min(WORLD_ROOM_W - ROOM_RIGHT_PAD - 110, tetherCenterX + 460);
  const awayDir: 1 | -1 = enemy.x >= player.x ? 1 : -1;
  let dir = enemy.fleeDir ?? awayDir;
  if (enemy.x <= minTetherX) dir = 1;
  else if (enemy.x >= maxTetherX) dir = -1;
  else if (Math.abs(enemy.x - player.x) < 210) dir = awayDir;
  enemy.fleeDir = dir;
  enemy.facing = dir;

  const targetLaneY =
    player.y > (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5 ? FLOOR_MIN_Y + 28 : FLOOR_MAX_Y - 28;
  const dy = targetLaneY - enemy.y;

  enemy.vx = dir * def.moveSpeedX * slowMult;
  enemy.vy = Math.abs(dy) > 12 ? Math.sign(dy) * def.moveSpeedY * slowMult : 0;
  enemy.state = 'walk';
}

function updateStandardEnemyAi(ctx: AiContext, enemy: Actor): void {
  const { player } = ctx;
  const def = getEnemyDef(enemy.enemyId ?? 'goblin');
  const slowMult = enemy.chillTimer > 0 ? 0.76 : 1;

  const dx = player.x - enemy.x;
  const dy = player.y - enemy.y;
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);
  const dist = Math.hypot(dx, dy);

  const effectiveAggro = Math.max(1760, def.aggroRange * ctx.aggroMult);
  if (dist > effectiveAggro) {
    enemy.vx = 0;
    enemy.vy = 0;
    enemy.state = 'idle';
    return;
  }

  enemy.facing = dx >= 0 ? 1 : -1;

  const isRanged =
    enemy.enemyId === 'goblin_thrower' || enemy.enemyId === 'abyss_caller';
  const idealX =
    enemy.enemyId === 'abyss_caller'
      ? 320
      : isRanged
        ? def.attackRange * 0.72
        : def.attackRange * 0.78;
  const inLane =
    enemy.enemyId === 'abyss_caller' ? absDy <= 120 : absDy <= (isRanged ? 34 : 30);

  if (enemy.hasToken && (enemy.aiCooldown ?? 0) <= 0 && absDx <= def.attackRange && inLane) {
    // Abyss Caller channels a 1.1s telegraphed thunder strike at the player's position
    if (enemy.enemyId === 'abyss_caller') {
      enemy.vx = 0;
      enemy.vy = 0;
      ctx.spawnTelegraph({
        kind: 'circle',
        x: player.x,
        y: player.y,
        radius: 108,
        width: 0,
        height: 0,
        timer: 1.1,
        duration: 1.1,
        color: '#a855f7',
        dmgMult: 1.35,
        sourceId: enemy.id,
      });
      ctx.emitText(enemy.x, enemy.y, enemy.height + 16, '⚡ 蓄力咏唱!', '#c084fc');
      ctx.startEnemyMove(enemy, 'e_caller_thunder');
      enemy.aiCooldown = 2.4 / Math.max(0.75, ctx.aggroMult);
      enemy.hasToken = false;
      return;
    }

    // Pick move
    const moveId =
      def.moves.length > 1 && ctx.rng() < 0.38 ? def.moves[1] : def.moves[0];
    if (moveId) {
      enemy.vx = 0;
      enemy.vy = 0;
      ctx.startEnemyMove(enemy, moveId);
      enemy.aiCooldown = (isRanged ? 1.85 : 1.35) / Math.max(0.75, ctx.aggroMult);
      enemy.hasToken = false;
      return;
    }
  }

  // Reposition or flank if waiting on token
  let desiredX = player.x - Math.sign(dx || 1) * idealX;
  if (!enemy.hasToken && absDx < idealX + 95) {
    // Circle outside melee crowd so enemies look natural
    desiredX = player.x - Math.sign(dx || 1) * (idealX + 125);
  }

  const moveDx = desiredX - enemy.x;
  const moveDy = player.y - enemy.y;

  enemy.vx =
    Math.abs(moveDx) > 14 ? Math.sign(moveDx) * def.moveSpeedX * slowMult : 0;
  enemy.vy =
    Math.abs(moveDy) > 12 ? Math.sign(moveDy) * def.moveSpeedY * slowMult : 0;
  enemy.state = enemy.vx !== 0 || enemy.vy !== 0 ? 'walk' : 'idle';
}

function checkTauPhaseTransition(ctx: AiContext, boss: Actor): void {
  const hpRatio = boss.hp / Math.max(1, boss.maxHp);
  if ((boss.bossPhase ?? 1) === 1 && hpRatio <= 0.62) {
    boss.bossPhase = 2;
    if ((boss.staggerBreakTimer ?? 0) <= 0) {
      boss.superArmorTimer = Math.max(boss.superArmorTimer, 2.5);
    }
    const banner = 'PHASE 2 · 铁角督军狂暴增援!';
    ctx.emitText(boss.x, boss.y, boss.height + 26, banner, '#ff9640');
    ctx.emitVfx('impact', boss.x, boss.y, 200, '#ff9640');
    ctx.onBossPhaseChange?.(boss, 2, banner);
  }
  if ((boss.bossPhase ?? 1) === 2 && hpRatio <= 0.3) {
    boss.bossPhase = 3;
    if ((boss.staggerBreakTimer ?? 0) <= 0) {
      boss.superArmorTimer = Math.max(boss.superArmorTimer, 3.2);
    }
    const banner = 'PHASE 3 · 机械霸体决战!';
    ctx.emitText(boss.x, boss.y, boss.height + 28, banner, '#ff4256');
    ctx.emitVfx('awakening', boss.x, boss.y, 240, '#ff4256');
    ctx.onBossPhaseChange?.(boss, 3, banner);
  }
}

function updateTauBossAi(ctx: AiContext, boss: Actor): void {
  const { player } = ctx;
  const def = getEnemyDef('boss_tau');
  const slowMult = boss.chillTimer > 0 ? 0.85 : 1;

  const phase = boss.bossPhase ?? 1;
  const dx = player.x - boss.x;
  const dy = player.y - boss.y;
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);
  boss.facing = dx >= 0 ? 1 : -1;

  if ((boss.aiCooldown ?? 0) <= 0) {
    // Phase 2 Quake when close/mid
    if (phase >= 2 && absDx < 245 && absDy < 85 && ctx.rng() < 0.45) {
      boss.vx = 0;
      boss.vy = 0;
      ctx.spawnTelegraph({
        kind: 'circle',
        x: boss.x,
        y: boss.y,
        radius: 255,
        width: 0,
        height: 0,
        timer: 0.56,
        duration: 0.56,
        color: '#ff4256',
        dmgMult: 1.45,
        sourceId: boss.id,
      });
      ctx.startEnemyMove(boss, 'boss_tau_quake');
      boss.aiCooldown = 1.65;
      return;
    }

    // Charge across lane
    if (absDx > 210 && absDx < 640 && absDy < 64) {
      boss.vx = 0;
      boss.vy = 0;
      ctx.spawnTelegraph({
        kind: 'rect',
        x: boss.x + boss.facing * 240,
        y: boss.y,
        radius: 0,
        width: 480,
        height: 82,
        timer: 0.35,
        duration: 0.35,
        color: '#ff9640',
        dmgMult: 1.25,
        sourceId: boss.id,
      });
      ctx.startEnemyMove(boss, 'boss_tau_charge');
      boss.aiCooldown = phase >= 2 ? 1.5 : 2.0;
      return;
    }

    // Heavy Axe Cleave
    if (absDx <= def.attackRange && absDy <= 52) {
      boss.vx = 0;
      boss.vy = 0;
      ctx.startEnemyMove(boss, 'boss_tau_axe');
      boss.aiCooldown = phase >= 2 ? 1.15 : 1.55;
      return;
    }
  }

  const speedScale = (phase >= 2 ? 1.22 : 1) * slowMult;
  boss.vx = absDx > 120 ? Math.sign(dx) * def.moveSpeedX * speedScale : 0;
  boss.vy = absDy > 20 ? Math.sign(dy) * def.moveSpeedY * speedScale : 0;
  boss.state = boss.vx !== 0 || boss.vy !== 0 ? 'walk' : 'idle';
}

function checkAbyssLordPhaseTransition(ctx: AiContext, boss: Actor): void {
  const hpRatio = boss.hp / Math.max(1, boss.maxHp);
  const isProjection = boss.bossVariant === 'projection';
  if ((boss.bossPhase ?? 1) === 1 && hpRatio <= 0.65) {
    boss.bossPhase = 2;
    if ((boss.staggerBreakTimer ?? 0) <= 0) {
      boss.superArmorTimer = Math.max(boss.superArmorTimer, 2.5);
    }
    const banner = isProjection
      ? 'PHASE 2 · 寒渊投影分身连斩!'
      : 'PHASE 2 · 深渊魔君虚空觉醒!';
    const tint = isProjection ? '#4fd2ff' : '#b46bff';
    ctx.emitText(boss.x, boss.y, boss.height + 28, banner, tint);
    ctx.emitVfx('void_rift', boss.x, boss.y, 240, tint);
    ctx.onBossPhaseChange?.(boss, 2, banner);
  }
  if ((boss.bossPhase ?? 1) === 2 && hpRatio <= 0.32) {
    boss.bossPhase = 3;
    if ((boss.staggerBreakTimer ?? 0) <= 0) {
      boss.superArmorTimer = Math.max(boss.superArmorTimer, 3.0);
    }
    const banner = isProjection
      ? 'PHASE 3 · 镜像残影狂潮!'
      : 'PHASE 3 · 深渊终焉降临!';
    const tint = isProjection ? '#38bdf8' : '#ff3b56';
    ctx.emitText(boss.x, boss.y, boss.height + 28, banner, tint);
    ctx.emitVfx('awakening', boss.x, boss.y, 280, tint);
    ctx.onBossPhaseChange?.(boss, 3, banner);
  }
}

function updateAbyssLordBossAi(ctx: AiContext, boss: Actor): void {
  const { player } = ctx;
  const def = getEnemyDef('boss_abyss_lord');
  const slowMult = boss.chillTimer > 0 ? 0.86 : 1;
  const isProjection = boss.bossVariant === 'projection';

  const phase = boss.bossPhase ?? 1;
  const dx = player.x - boss.x;
  const dy = player.y - boss.y;
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);
  boss.facing = dx >= 0 ? 1 : -1;

  if ((boss.aiCooldown ?? 0) <= 0) {
    const roll = ctx.rng();

    // Act 2 Projection Boss: agile mirage phantom dashes & twin frost-blue rift bursts
    if (isProjection && phase >= 2 && roll < 0.44) {
      boss.vx = 0;
      boss.vy = 0;
      ctx.spawnAfterimage(boss, '#38bdf8');
      const offsetBehind = player.facing * -105;
      boss.x = Math.max(
        ROOM_LEFT_PAD + 70,
        Math.min(WORLD_ROOM_W - ROOM_RIGHT_PAD - 70, player.x + offsetBehind),
      );
      boss.y = Math.max(FLOOR_MIN_Y + 12, Math.min(FLOOR_MAX_Y - 12, player.y));
      boss.facing = player.x >= boss.x ? 1 : -1;
      ctx.spawnTelegraph({
        kind: 'rect',
        x: boss.x + boss.facing * 105,
        y: boss.y,
        radius: 0,
        width: 230,
        height: 86,
        timer: 0.45,
        duration: 0.45,
        color: '#38bdf8',
        dmgMult: 1.38,
        sourceId: boss.id,
      });
      if (phase >= 3) {
        ctx.spawnTelegraph({
          kind: 'circle',
          x: player.x,
          y: player.y,
          radius: 108,
          width: 0,
          height: 0,
          timer: 0.82,
          duration: 0.82,
          color: '#38bdf8',
          dmgMult: 1.28,
          sourceId: boss.id,
        });
      }
      ctx.startEnemyMove(boss, 'boss_lord_teleport');
      boss.aiCooldown = phase >= 3 ? 1.55 : 1.85;
      return;
    }

    // Act 3 Finale Boss Phase 3: Abyss Meteor Rain telegraphs (measured rhythm for fair dodging)
    if (!isProjection && phase >= 3 && roll < 0.3) {
      boss.vx = 0;
      boss.vy = 0;
      for (let i = 0; i < 3; i++) {
        const mx = Math.max(
          ROOM_LEFT_PAD + 80,
          Math.min(WORLD_ROOM_W - ROOM_RIGHT_PAD - 80, player.x + (i - 1) * 165 + (ctx.rng() - 0.5) * 55),
        );
        const my = Math.max(
          FLOOR_MIN_Y + 18,
          Math.min(FLOOR_MAX_Y - 18, player.y + (ctx.rng() - 0.5) * 68),
        );
        ctx.spawnTelegraph({
          kind: 'circle',
          x: mx,
          y: my,
          radius: 98,
          width: 0,
          height: 0,
          timer: 0.82 + i * 0.26,
          duration: 0.82 + i * 0.26,
          color: '#ff3b56',
          dmgMult: 1.32,
          sourceId: boss.id,
        });
      }
      ctx.startEnemyMove(boss, 'boss_lord_meteors');
      boss.aiCooldown = 2.25;
      return;
    }

    // Phase 2+: Teleport Cleave behind player
    if (phase >= 2 && (absDx > 240 || roll < 0.36)) {
      boss.vx = 0;
      boss.vy = 0;
      ctx.spawnAfterimage(boss, isProjection ? '#38bdf8' : '#b46bff');
      const offsetBehind = player.facing * -110;
      boss.x = Math.max(
        ROOM_LEFT_PAD + 70,
        Math.min(WORLD_ROOM_W - ROOM_RIGHT_PAD - 70, player.x + offsetBehind),
      );
      boss.y = Math.max(FLOOR_MIN_Y + 12, Math.min(FLOOR_MAX_Y - 12, player.y));
      boss.facing = player.x >= boss.x ? 1 : -1;
      ctx.spawnTelegraph({
        kind: 'rect',
        x: boss.x + boss.facing * 100,
        y: boss.y,
        radius: 0,
        width: 220,
        height: 92,
        timer: 0.46,
        duration: 0.46,
        color: isProjection ? '#38bdf8' : '#b46bff',
        dmgMult: 1.42,
        sourceId: boss.id,
      });
      ctx.startEnemyMove(boss, 'boss_lord_teleport');
      boss.aiCooldown = phase >= 3 ? 1.55 : 1.85;
      return;
    }

    // Void Rifts under player
    if (roll < 0.52) {
      boss.vx = 0;
      boss.vy = 0;
      ctx.spawnTelegraph({
        kind: 'circle',
        x: player.x,
        y: player.y,
        radius: 128,
        width: 0,
        height: 0,
        timer: 0.66,
        duration: 0.66,
        color: isProjection ? '#38bdf8' : '#b46bff',
        dmgMult: 1.28,
        sourceId: boss.id,
      });
      ctx.startEnemyMove(boss, 'boss_lord_rifts');
      boss.aiCooldown = 1.75;
      return;
    }

    // Standard Abyssal Cleave
    if (absDx <= def.attackRange && absDy <= 58) {
      boss.vx = 0;
      boss.vy = 0;
      ctx.startEnemyMove(boss, 'boss_lord_cleave');
      boss.aiCooldown = phase >= 3 ? 1.18 : 1.45;
      return;
    }
  }

  const speedScale = (phase >= 3 ? 1.25 : phase >= 2 ? 1.12 : 1) * slowMult;
  boss.vx = absDx > 130 ? Math.sign(dx) * def.moveSpeedX * speedScale : 0;
  boss.vy = absDy > 20 ? Math.sign(dy) * def.moveSpeedY * speedScale : 0;
  boss.state = boss.vx !== 0 || boss.vy !== 0 ? 'walk' : 'idle';
}
