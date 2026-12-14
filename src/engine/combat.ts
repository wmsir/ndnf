import {
  COMBO_RANK_THRESHOLDS,
  ELEMENT_META,
} from '../data/constants.ts';
import { VAMPIRIC_HEAL_PCT, absorbWithShield } from '../systems/elite-affixes.ts';
import { CLASSES, MOVES } from '../data/classes.ts';
import { ENEMY_MOVES } from '../data/enemies.ts';
import type {
  Actor,
  BoonCombatMods,
  ComboRank,
  ElementTag,
  FloorDecal,
  FloatingText,
  MoveDef,
  Particle,
  ProjectileEntity,
  VfxEvent,
  VoidRiftZone,
} from '../types.ts';

export interface CombatContext {
  actors: Actor[];
  mods: BoonCombatMods;
  voidRifts: VoidRiftZone[];
  projectiles: ProjectileEntity[];
  rng: () => number;
  emitVfx: (vfx: Omit<VfxEvent, 'id' | 'age'>) => void;
  emitParticles: (
    x: number,
    y: number,
    z: number,
    color: string,
    count: number,
    speed?: number,
    additive?: boolean,
  ) => void;
  emitDecal: (
    kind: FloorDecal['kind'],
    x: number,
    y: number,
    radius: number,
    color: string,
  ) => void;
  emitText: (
    x: number,
    y: number,
    z: number,
    text: string,
    color: string,
    isCrit?: boolean,
  ) => void;
  playSfx: (name: string) => void;
  addShake: (duration: number) => void;
  addCombo: (hits: number, styleGain: number) => void;
  onActorKilled: (victim: Actor, killer: Actor) => void;
}

export interface HitResult {
  damage: number;
  isCrit: boolean;
  isCounter: boolean;
  isBackAttack: boolean;
  killed: boolean;
  triggeredShatter: boolean;
  triggeredLightning: boolean;
  triggeredBleed: boolean;
}

export function getAnyMoveDef(moveId: string | null | undefined): MoveDef | undefined {
  if (!moveId) return undefined;
  return MOVES[moveId] ?? ENEMY_MOVES[moveId];
}

export function computeComboRank(stylePoints: number): ComboRank {
  for (const entry of COMBO_RANK_THRESHOLDS) {
    if (stylePoints >= entry.minScore) return entry.rank;
  }
  return 'F';
}

export function sanitizeNumber(val: number, fallback = 0): number {
  return Number.isFinite(val) ? val : fallback;
}

export function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

/**
 * 2.5D belt-scroller AABB + lane-depth + vertical Z-bounds check.
 */
export function checkHitboxOverlap(
  attacker: Actor,
  defender: Actor,
  move: MoveDef,
): boolean {
  if (defender.state === 'dead' || defender.hp <= 0) return false;
  if (defender.invulnTimer > 0) return false;

  const hitCenterX = attacker.x + attacker.facing * move.offsetX;
  const halfSpanX = move.rangeX * 0.5 + defender.width * 0.5;
  if (Math.abs(defender.x - hitCenterX) > halfSpanX) return false;

  const halfSpanY = move.rangeY * 0.5 + defender.depth * 0.5;
  if (Math.abs(defender.y - attacker.y) > halfSpanY) return false;

  const dz = defender.z - attacker.z;
  const zMin = move.offsetZMin ?? -85;
  const zMax = (move.offsetZMax ?? 195) + defender.height * 0.5;
  if (dz < zMin || dz > zMax) return false;

  return true;
}

/**
 * Applies pull effect toward either attacker front or a specific anchor point.
 */
export function applyPullForce(
  target: Actor,
  centerX: number,
  centerY: number,
  radius: number,
  strength: number,
  dt: number,
): void {
  if (target.state === 'dead' || target.isBoss) return;
  const dx = centerX - target.x;
  const dy = centerY - target.y;
  const dist = Math.hypot(dx, dy);
  if (dist > 4 && dist <= radius) {
    const factor = (strength * (1 - dist / (radius * 1.25)) * dt) / dist;
    target.x += dx * factor;
    target.y += dy * factor * 0.72;
  }
}

/**
 * Resolves a single hit from attacker to defender with crit / counter / back-attack and boon modifiers.
 */
let moveElementCache: Map<string, ElementTag> | null = null;

/** Element of a player move: skills use their slot's element, basic attacks the class's main element. */
export function getPlayerMoveElement(moveId: string): ElementTag | null {
  if (!moveElementCache) {
    moveElementCache = new Map();
    for (const cls of Object.values(CLASSES)) {
      for (const sk of cls.skills) {
        if (sk.elementHint) moveElementCache.set(sk.moveId, sk.elementHint);
      }
    }
  }
  const hit = moveElementCache.get(moveId);
  if (hit) return hit;
  if (moveId.startsWith('bsk_')) return 'blood';
  if (moveId.startsWith('bm_')) return 'thunder';
  if (moveId.startsWith('ele_')) return 'frost';
  if (moveId.startsWith('wd_')) return 'frost';
  return null;
}

export function resolveAttackHit(
  ctx: CombatContext,
  attacker: Actor,
  defender: Actor,
  move: MoveDef,
  overrideDmgMult?: number,
): HitResult {
  const mods = ctx.mods;
  const isPlayerAttack = attacker.isPlayer;

  const isCounter =
    defender.state === 'attack' || defender.state === 'skill';
  const isBackAttack =
    (attacker.x - defender.x) * defender.facing < 0;

  let baseAtk = attacker.atk;
  if (isPlayerAttack) {
    baseAtk = baseAtk * (1 + mods.atkPct);

    // Berserker passive + Blood low-HP scaling
    const missingHpRatio = clamp(1 - attacker.hp / Math.max(1, attacker.maxHp), 0, 1);
    if (attacker.classId === 'berserker') {
      baseAtk *= 1 + missingHpRatio * 0.4;
    }
    if (mods.lowHpAtkPct > 0) {
      baseAtk *= 1 + missingHpRatio * mods.lowHpAtkPct;
    }
    // Warden passive: shatter-ready strikes against frozen targets
    if (attacker.classId === 'warden' && defender.freezeTimer > 0) {
      baseAtk *= 1.3;
    }
  }

  let dmgMult = overrideDmgMult ?? move.dmgMult;
  if (isPlayerAttack && (move.kind === 'skill' || move.kind === 'awakening')) {
    dmgMult *= 1 + mods.skillDmgPct;
  }
  if (isPlayerAttack && mods.elementDmgPct) {
    const el = getPlayerMoveElement(move.id);
    if (el) dmgMult *= 1 + (mods.elementDmgPct[el] ?? 0);
  }

  // Juggle scaling for airborne targets
  let juggleScale = 1;
  if (defender.z > 4) {
    const jHits = defender.juggleHits ?? 0;
    juggleScale = Math.max(0.55, 1 - jHits * 0.04);
    defender.juggleHits = jHits + 1;
  }

  // Crit calculation
  const effectiveCritRate = isPlayerAttack
    ? clamp(attacker.critRate + mods.critRateBonus, 0, 0.95)
    : clamp(attacker.critRate, 0, 0.5);
  const isCrit = ctx.rng() < effectiveCritRate;
  const effectiveCritDmg = isPlayerAttack
    ? attacker.critDmg + mods.critDmgBonus
    : attacker.critDmg;

  // Armor mitigation & pierce
  let pierce = isPlayerAttack ? mods.armorPiercePct : 0;
  if (isPlayerAttack && mods.duoBloodVoid && (isBackAttack || isCounter)) {
    pierce = clamp(pierce + 0.35, 0, 1);
  }
  const effectiveDef = Math.max(0, defender.def * (1 - clamp(pierce, 0, 1)));
  const defMitigation = 100 / (100 + effectiveDef * 2.2);

  let rawDmg = baseAtk * dmgMult * juggleScale * defMitigation;
  if (isCrit) rawDmg *= effectiveCritDmg;
  if (isCounter) rawDmg *= 1 + (isPlayerAttack ? mods.counterBonus : 0.15);
  if (isBackAttack) rawDmg *= 1 + (isPlayerAttack ? mods.backAttackBonus : 0.15);

  // Status damage amps
  if (defender.shockTimer > 0 && isPlayerAttack) {
    rawDmg *= 1 + mods.shockDmgAmp;
  }
  if (defender.freezeTimer > 0 && isPlayerAttack) {
    rawDmg *= 1 + mods.bonusDmgVsFrozen;
  }

  // Player defensive reduction
  if (defender.isPlayer) {
    const classReduction = defender.classId === 'warden' ? 0.12 : 0;
    rawDmg *= Math.max(0.25, 1 - mods.dmgReductionPct - classReduction);
  }

  const finalDmg = Math.max(1, Math.round(sanitizeNumber(rawDmg, 1)));
  const hpDmg = absorbWithManaBarrier(defender, absorbWithShield(defender, finalDmg));
  defender.hp = Math.max(0, defender.hp - hpDmg);
  defender.flashTimer = 0.11;
  if (defender.isPlayer && attacker.eliteAffixes?.includes('vampiric') && attacker.hp > 0) {
    attacker.hp = Math.min(attacker.maxHp, attacker.hp + Math.round(finalDmg * VAMPIRIC_HEAL_PCT));
  }

  // Hitstun / knockback / juggle if not super-armored
  const hasSuperArmor =
    defender.superArmor || defender.superArmorTimer > 0 || defender.freezeTimer > 0;
  if (!hasSuperArmor && defender.hp > 0) {
    defender.hitstunTimer = Math.max(defender.hitstunTimer, move.hitstun);
    defender.state = 'hitstun';
    defender.moveId = null;
    const kbSign = attacker.x <= defender.x ? 1 : -1;
    defender.vx = kbSign * move.knockbackX;
    if (move.launchZ !== 0) {
      const jMult = Math.max(0.35, 1 - (defender.juggleHits ?? 0) * 0.08);
      if (move.launchZ > 0) {
        defender.vz = Math.max(defender.vz, move.launchZ * jMult);
      } else {
        defender.vz = move.launchZ;
      }
    }
  }

  // Awakening gauge & lifesteal for player
  if (isPlayerAttack) {
    const awkGain =
      (move.kind === 'awakening' ? 0 : isCrit ? 4.2 : 2.6) * mods.awakeningGainMult;
    attacker.awakeningCharge = clamp(attacker.awakeningCharge + awkGain, 0, 100);

    if (mods.lifestealPct > 0) {
      const heal = Math.max(1, Math.round(finalDmg * mods.lifestealPct));
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
    }

    ctx.addCombo(1, isCrit ? 2.4 : 1.4);
  }

  // Floating damage numbers + tag callout
  const textColor = isPlayerAttack
    ? isCrit
      ? '#ffd84c'
      : move.element
        ? ELEMENT_META[move.element].color
        : '#ffffff'
    : '#ff4256';
  const suffix = isCrit ? '!' : '';
  ctx.emitText(
    defender.x + (ctx.rng() - 0.5) * 24,
    defender.y,
    defender.z + defender.height * 0.72,
    `${finalDmg}${suffix}`,
    textColor,
    isCrit,
  );

  if (isPlayerAttack && isCounter) {
    ctx.emitText(defender.x, defender.y, defender.z + defender.height + 16, '破招!', '#ff9d3b', false);
  } else if (isPlayerAttack && isBackAttack) {
    ctx.emitText(defender.x, defender.y, defender.z + defender.height + 16, '背击!', '#b46bff', false);
  }

  // Impact VFX & hit particles
  ctx.emitVfx({
    kind: (move.vfxKind as VfxEvent['kind']) ?? 'impact',
    x: defender.x,
    y: defender.y,
    z: defender.z + defender.height * 0.45,
    facing: attacker.facing,
    radius: Math.max(52, move.rangeX * 0.45),
    color: textColor,
    duration: 0.24,
  });
  ctx.emitParticles(
    defender.x,
    defender.y,
    defender.z + defender.height * 0.45,
    textColor,
    isCrit ? 12 : 7,
    isCrit ? 260 : 180,
    true,
  );

  if (move.hitstop > 0) {
    ctx.addShake(isCrit ? move.hitstop * 1.5 : move.hitstop);
  }

  // Elemental Procs (Player -> Enemy)
  let triggeredShatter = false;
  let triggeredLightning = false;
  let triggeredBleed = false;

  if (isPlayerAttack && !defender.isPlayer) {
    const elem = move.element;

    // 1. Blood Bleed
    const innateBleed =
      elem === 'blood' && attacker.classId === 'berserker' ? 0.35 : 0;
    const duoBleed = mods.duoBloodVoid && (isBackAttack || isCounter) ? 1.0 : 0;
    const bleedProb = clamp(mods.bleedChance + innateBleed + duoBleed, 0, 1);
    if (bleedProb > 0 && ctx.rng() < bleedProb) {
      applyBleed(defender, mods.bleedDps, mods.bleedDuration);
      triggeredBleed = true;
    }

    // 2. Frost Chill -> Freeze -> Shatter
    const innateChill = elem === 'frost' ? 0.55 : 0;
    const chillProb = clamp(mods.chillChance + innateChill, 0, 1);
    if (chillProb > 0 && ctx.rng() < chillProb) {
      const shatterRes = applyChillStack(ctx, attacker, defender, 1);
      if (shatterRes) triggeredShatter = true;
    }

    // 3. Thunder Shock & Chain Lightning
    const innateThunder = elem === 'thunder' ? 0.16 : 0;
    const lightningProb = clamp(
      mods.chainLightningChance + innateThunder + (mods.duoBloodThunder && isCrit ? 1 : 0),
      0,
      1,
    );
    if (lightningProb > 0 && ctx.rng() < lightningProb) {
      triggerChainLightning(ctx, attacker, defender);
      triggeredLightning = true;
    }

    // 4. Void Rift on skill hit
    if (
      (move.kind === 'skill' || elem === 'void') &&
      mods.voidRiftOnSkillChance > 0 &&
      ctx.rng() < mods.voidRiftOnSkillChance
    ) {
      spawnVoidRift(
        ctx,
        defender.x,
        defender.y,
        mods.voidPullRadius,
        mods.voidRiftDuration,
        attacker.atk * mods.voidRiftDpsMult,
      );
    }

    // 5. Epic Set Tianyu (天穹灾厄) meteor/elemental proc
    const tianyuPieces = mods.activeSets.tianyu ?? 0;
    if (tianyuPieces >= 2) {
      const tianyuChance = tianyuPieces >= 3 ? 0.38 : 0.22;
      if (ctx.rng() < tianyuChance) {
        triggerTianyuStrike(ctx, attacker, defender, tianyuPieces >= 3);
      }
    }

    // 6. Epic Set Mazhan (战魂不灭) 3pc shockwave on skill
    if ((mods.activeSets.mazhan ?? 0) >= 3 && move.kind === 'skill' && ctx.rng() < 0.45) {
      ctx.emitVfx({
        kind: 'slash',
        x: attacker.x + attacker.facing * 90,
        y: attacker.y,
        z: 40,
        facing: attacker.facing,
        radius: 130,
        color: '#ff9d3b',
        duration: 0.28,
      });
      ctx.emitText(attacker.x, attacker.y, attacker.height + 24, '魔战冲击!', '#ff9d3b', false);
    }
  }

  let killed = false;
  if (defender.hp <= 0 && defender.state !== 'dead') {
    killed = true;
    defender.state = 'dead';
    defender.hp = 0;

    // Blood Nova on kill
    if (isPlayerAttack && mods.bloodNovaOnKill) {
      triggerBloodNova(
        ctx,
        attacker,
        defender.x,
        defender.y,
        mods.bloodNovaRadius,
        attacker.atk * mods.bloodNovaDmgMult,
      );
    }

    // Duo Blood + Thunder on kill
    if (isPlayerAttack && mods.duoBloodThunder) {
      triggerChainLightning(ctx, attacker, defender);
    }

    ctx.onActorKilled(defender, attacker);
  }

  return {
    damage: finalDmg,
    isCrit,
    isCounter,
    isBackAttack,
    killed,
    triggeredShatter,
    triggeredLightning,
    triggeredBleed,
  };
}

export function applyBleed(target: Actor, dps: number, duration: number): void {
  target.bleedStacks = Math.min(5, (target.bleedStacks || 0) + 1);
  target.bleedDps = Math.max(target.bleedDps || 0, dps * (1 + (target.bleedStacks - 1) * 0.25));
  target.bleedTimer = Math.max(target.bleedTimer || 0, duration);
}

export function applyChillStack(
  ctx: CombatContext,
  attacker: Actor,
  target: Actor,
  stacksToAdd: number,
): boolean {
  if (target.hp <= 0 || target.state === 'dead') return false;
  const mods = ctx.mods;

  target.chillStacks = (target.chillStacks || 0) + stacksToAdd;
  target.chillTimer = mods.chillDuration;

  const threshold = Math.max(2, mods.freezeStacksThreshold || 5);
  if (target.chillStacks >= threshold) {
    target.chillStacks = 0;
    target.freezeTimer = Math.max(target.freezeTimer, target.isBoss ? mods.freezeDuration * 0.55 : mods.freezeDuration);
    triggerFrostShatter(ctx, attacker, target.x, target.y);
    return true;
  }
  return false;
}

export function triggerFrostShatter(
  ctx: CombatContext,
  attacker: Actor,
  centerX: number,
  centerY: number,
): void {
  const mods = ctx.mods;
  const radius = mods.shatterRadius || 150;
  const shatterDmg = Math.max(12, Math.round(attacker.atk * (1 + mods.atkPct) * mods.shatterDmgMult));

  ctx.emitVfx({
    kind: 'frost_shatter',
    x: centerX,
    y: centerY,
    z: 24,
    radius,
    color: '#8ce9ff',
    duration: 0.42,
  });
  ctx.emitDecal('frost', centerX, centerY, radius * 0.72, '#8ce9ff');
  ctx.emitParticles(centerX, centerY, 36, '#8ce9ff', 18, 280, true);
  ctx.emitText(centerX, centerY, 125, '❄️ 碎冰爆破!', '#8ce9ff', true);
  ctx.playSfx('frost_shatter');
  ctx.addShake(0.08);

  for (const enemy of ctx.actors) {
    if (enemy.isPlayer || enemy.state === 'dead' || enemy.hp <= 0) continue;
    const dist = Math.hypot(enemy.x - centerX, (enemy.y - centerY) * 1.4);
    if (dist <= radius + enemy.width * 0.4) {
      applyRawElementDamage(ctx, attacker, enemy, shatterDmg, '#8ce9ff');
    }
  }

  // Duo: Frost + Void -> Void Rift at Shatter
  if (mods.duoFrostVoid) {
    spawnVoidRift(
      ctx,
      centerX,
      centerY,
      mods.voidPullRadius,
      mods.voidRiftDuration,
      attacker.atk * mods.voidRiftDpsMult,
    );
  }

  // Duo: Blood + Frost -> Blood Nova + Heal
  if (mods.duoBloodFrost) {
    triggerBloodNova(
      ctx,
      attacker,
      centerX,
      centerY,
      mods.bloodNovaRadius,
      attacker.atk * mods.bloodNovaDmgMult,
    );
    const heal = Math.round(attacker.maxHp * 0.04);
    attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
    ctx.emitText(attacker.x, attacker.y, attacker.height + 10, `+${heal} HP`, '#52e088', false);
  }
}

export function triggerChainLightning(
  ctx: CombatContext,
  attacker: Actor,
  firstTarget: Actor,
): void {
  const mods = ctx.mods;
  const maxBounces = Math.max(1, mods.chainLightningBounces || 2);
  const boltDmg = Math.max(
    8,
    Math.round(attacker.atk * (1 + mods.atkPct) * mods.chainLightningDmgMult),
  );

  const visited = new Set<number>([firstTarget.id]);
  const points: Array<{ x: number; y: number; z: number }> = [
    { x: attacker.x, y: attacker.y, z: attacker.height * 0.6 },
    { x: firstTarget.x, y: firstTarget.y, z: firstTarget.height * 0.55 },
  ];

  // Apply shock + bolt damage to first target
  firstTarget.shockTimer = Math.max(firstTarget.shockTimer, mods.shockDuration);
  if (mods.duoBloodThunder) {
    applyBleed(firstTarget, mods.bleedDps, mods.bleedDuration);
  }
  if (mods.duoFrostThunder) {
    applyChillStack(ctx, attacker, firstTarget, 1);
  }
  applyRawElementDamage(ctx, attacker, firstTarget, boltDmg, '#4fd2ff');

  let curr = firstTarget;
  for (let b = 0; b < maxBounces; b++) {
    let best: Actor | null = null;
    let bestDist = 310;
    for (const candidate of ctx.actors) {
      if (
        candidate.isPlayer ||
        candidate.state === 'dead' ||
        candidate.hp <= 0 ||
        visited.has(candidate.id)
      ) {
        continue;
      }
      const d = Math.hypot(candidate.x - curr.x, (candidate.y - curr.y) * 1.4);
      if (d < bestDist) {
        bestDist = d;
        best = candidate;
      }
    }
    if (!best) break;
    visited.add(best.id);
    points.push({ x: best.x, y: best.y, z: best.height * 0.55 });

    best.shockTimer = Math.max(best.shockTimer, mods.shockDuration);
    if (mods.duoBloodThunder) {
      applyBleed(best, mods.bleedDps, mods.bleedDuration);
    }
    if (mods.duoFrostThunder) {
      applyChillStack(ctx, attacker, best, 1);
    }
    applyRawElementDamage(ctx, attacker, best, boltDmg, '#4fd2ff');
    curr = best;
  }

  ctx.emitVfx({
    kind: 'chain_lightning',
    x: firstTarget.x,
    y: firstTarget.y,
    z: firstTarget.height * 0.55,
    points,
    color: mods.duoBloodThunder ? '#ff62d9' : '#4fd2ff',
    duration: 0.28,
  });
  ctx.playSfx('lightning');
}

export function triggerBloodNova(
  ctx: CombatContext,
  attacker: Actor,
  centerX: number,
  centerY: number,
  radius: number,
  dmg: number,
): void {
  const finalDmg = Math.max(10, Math.round(dmg));
  ctx.emitVfx({
    kind: 'blood_nova',
    x: centerX,
    y: centerY,
    z: 18,
    radius,
    color: '#ff3b56',
    duration: 0.36,
  });
  ctx.emitDecal('blood', centerX, centerY, radius * 0.6, '#ff3b56');
  ctx.emitParticles(centerX, centerY, 22, '#ff3b56', 14, 240, true);
  ctx.playSfx('blood_burst');

  for (const enemy of ctx.actors) {
    if (enemy.isPlayer || enemy.state === 'dead' || enemy.hp <= 0) continue;
    const d = Math.hypot(enemy.x - centerX, (enemy.y - centerY) * 1.4);
    if (d <= radius + enemy.width * 0.4) {
      applyRawElementDamage(ctx, attacker, enemy, finalDmg, '#ff3b56');
      applyBleed(enemy, ctx.mods.bleedDps, ctx.mods.bleedDuration);
    }
  }
}

export function spawnVoidRift(
  ctx: CombatContext,
  x: number,
  y: number,
  radius: number,
  duration: number,
  dps: number,
): void {
  const id = Math.floor(ctx.rng() * 1e9) + ctx.voidRifts.length + 1;
  ctx.voidRifts.push({
    id,
    x,
    y,
    radius,
    timer: duration,
    duration,
    dps: Math.max(12, dps),
    tickTimer: 0.2,
  });
  ctx.emitVfx({
    kind: 'void_rift',
    x,
    y,
    z: 10,
    radius,
    color: '#b46bff',
    duration: Math.min(duration, 1.2),
  });
  ctx.emitDecal('void_crack', x, y, radius * 0.65, '#b46bff');
  ctx.playSfx('void_pull');
}

function triggerTianyuStrike(
  ctx: CombatContext,
  attacker: Actor,
  target: Actor,
  isThreePiece: boolean,
): void {
  const elems: ElementTag[] = ['frost', 'thunder', 'void', 'blood'];
  const picked = elems[Math.floor(ctx.rng() * elems.length)] ?? 'thunder';
  const color = ELEMENT_META[picked].color;
  const dmg = Math.round(attacker.atk * (isThreePiece ? 1.55 : 1.05));

  ctx.emitVfx({
    kind: picked === 'frost' ? 'frost_shatter' : picked === 'thunder' ? 'chain_lightning' : 'impact',
    x: target.x,
    y: target.y,
    z: 24,
    points: [
      { x: target.x, y: target.y, z: 340 },
      { x: target.x, y: target.y, z: 20 },
    ],
    radius: 110,
    color,
    duration: 0.34,
  });
  ctx.emitText(target.x, target.y, target.height + 28, '天御劫雷!', color, false);
  applyRawElementDamage(ctx, attacker, target, dmg, color);
  if (picked === 'frost') applyChillStack(ctx, attacker, target, 2);
  if (picked === 'thunder') target.shockTimer = Math.max(target.shockTimer, 3.0);
  if (picked === 'blood') applyBleed(target, ctx.mods.bleedDps, 3.0);
}

/** 法力护盾: the elementalist pays this share of incoming damage with MP while MP lasts. */
export const MANA_BARRIER_PCT = 0.4;

export function absorbWithManaBarrier(defender: Actor, dmg: number): number {
  if (!defender.isPlayer || defender.classId !== 'elementalist' || dmg <= 0) return dmg;
  const absorbed = Math.min(Math.round(dmg * MANA_BARRIER_PCT), Math.floor(defender.mp));
  if (absorbed <= 0) return dmg;
  defender.mp -= absorbed;
  return dmg - absorbed;
}

export function applyRawElementDamage(
  ctx: CombatContext,
  attacker: Actor,
  defender: Actor,
  dmg: number,
  color: string,
): void {
  if (defender.state === 'dead' || defender.hp <= 0) return;
  const safeDmg = Math.max(1, Math.round(sanitizeNumber(dmg, 1)));
  defender.hp = Math.max(0, defender.hp - absorbWithShield(defender, safeDmg));
  defender.flashTimer = 0.08;
  ctx.emitText(
    defender.x + (ctx.rng() - 0.5) * 18,
    defender.y,
    defender.z + defender.height * 0.6,
    `${safeDmg}`,
    color,
    false,
  );
  if (defender.hp <= 0) {
    defender.state = 'dead';
    defender.hp = 0;
    ctx.onActorKilled(defender, attacker);
  }
}

/**
 * Updates periodic DoTs & elemental status timers on an Actor.
 */
export function tickActorStatuses(
  ctx: CombatContext,
  actor: Actor,
  playerOwner: Actor | null,
  dt: number,
): void {
  if (actor.state === 'dead' || actor.hp <= 0) return;

  if (actor.flashTimer > 0) actor.flashTimer = Math.max(0, actor.flashTimer - dt);
  if (actor.hitstunTimer > 0) actor.hitstunTimer = Math.max(0, actor.hitstunTimer - dt);
  if (actor.invulnTimer > 0) actor.invulnTimer = Math.max(0, actor.invulnTimer - dt);
  if (actor.superArmorTimer > 0) actor.superArmorTimer = Math.max(0, actor.superArmorTimer - dt);
  if (actor.shockTimer > 0) actor.shockTimer = Math.max(0, actor.shockTimer - dt);
  if (actor.voidMarkTimer > 0) actor.voidMarkTimer = Math.max(0, actor.voidMarkTimer - dt);

  if (actor.freezeTimer > 0) {
    actor.freezeTimer = Math.max(0, actor.freezeTimer - dt);
  }
  if (actor.chillTimer > 0) {
    actor.chillTimer = Math.max(0, actor.chillTimer - dt);
    if (actor.chillTimer === 0) actor.chillStacks = 0;
  }

  // Bleed DoT ticks every ~0.5s smoothly via fractional accumulator or continuous safe integer drain
  if (actor.bleedTimer > 0) {
    const prevBucket = Math.floor(actor.bleedTimer * 2);
    actor.bleedTimer = Math.max(0, actor.bleedTimer - dt);
    const nextBucket = Math.floor(actor.bleedTimer * 2);
    if (nextBucket < prevBucket && playerOwner) {
      const tickDmg = Math.max(2, Math.round(actor.bleedDps * 0.5));
      applyRawElementDamage(ctx, playerOwner, actor, tickDmg, '#ff3b56');
    }
    if (actor.bleedTimer === 0) {
      actor.bleedStacks = 0;
      actor.bleedDps = 0;
    }
  }
}

/**
 * Updates active VoidRiftZones: pulls enemies & deals periodic void AoE damage.
 */
export function tickVoidRifts(
  ctx: CombatContext,
  playerOwner: Actor | null,
  dt: number,
): void {
  for (let i = ctx.voidRifts.length - 1; i >= 0; i--) {
    const rift = ctx.voidRifts[i];
    rift.timer -= dt;
    rift.tickTimer -= dt;

    for (const enemy of ctx.actors) {
      if (enemy.isPlayer || enemy.state === 'dead' || enemy.hp <= 0) continue;
      applyPullForce(enemy, rift.x, rift.y, rift.radius, 240, dt);
    }

    if (rift.tickTimer <= 0 && playerOwner) {
      rift.tickTimer += 0.35;
      const tickDmg = Math.max(6, Math.round(rift.dps * 0.35));
      for (const enemy of ctx.actors) {
        if (enemy.isPlayer || enemy.state === 'dead' || enemy.hp <= 0) continue;
        const dist = Math.hypot(enemy.x - rift.x, (enemy.y - rift.y) * 1.35);
        if (dist <= rift.radius + enemy.width * 0.35) {
          applyRawElementDamage(ctx, playerOwner, enemy, tickDmg, '#b46bff');
        }
      }
    }

    if (rift.timer <= 0) {
      ctx.voidRifts.splice(i, 1);
    }
  }
}

export function spawnParticleInPool(
  pool: Particle[],
  maxParticles: number,
  p: Omit<Particle, 'active'>,
): void {
  for (let i = 0; i < pool.length; i++) {
    if (!pool[i].active) {
      pool[i] = { ...p, active: true };
      return;
    }
  }
  if (pool.length < maxParticles) {
    pool.push({ ...p, active: true });
    return;
  }
  // Overwrite oldest slot
  if (pool.length > 0) {
    pool[0] = { ...p, active: true };
  }
}
