import {
  COMBO_RANK_THRESHOLDS,
  ELEMENT_META,
} from '../data/constants.ts';
import { VAMPIRIC_HEAL_PCT, absorbWithShield } from '../systems/elite-affixes.ts';
import { CLASSES, MOVES } from '../data/classes.ts';
import { ENEMY_MOVES, getEnemyDef } from '../data/enemies.ts';
import { aggregateRelicEffects, type AggregatedRelicEffects } from '../data/relics.ts';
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
  aspectId?: string | null;
  assistMode?: boolean;
  /** Additional live crit rate granted by active Combo Fever rank (A/S/SS/SSS). */
  feverCritBonus?: number;
  /** Optional v3.0 owned relic IDs for curse defense/damage-taken & shred modifiers. */
  relicIds?: string[];
  /** Optional pre-aggregated relic effects cache (avoids per-hit aggregation overhead). */
  relicFx?: AggregatedRelicEffects | null;
  /** Optional v3.0 Iron Assault boss armor-broken exposed-core flag (+30% burst). */
  bossArmorExposed?: boolean;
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
  onDamageDealt?: (dmg: number, defender: Actor, isCrit: boolean) => void;
  onStaggerBreak?: (victim: Actor) => void;
  onStaggerExecute?: (victim: Actor) => void;
  onChannelInterrupt?: (victim: Actor) => void;
}

/** Brief stagger-shred resistance window after recovering from Stagger Break (seconds). */
const staggerResistTimers = new WeakMap<Actor, number>();
/** Short internal cooldown per attacker for Chain Lightning procs to prevent multi-hit runaway. */
const lightningIcdTimers = new WeakMap<Actor, number>();
/** Internal cooldown for Frost Shatter CDR refresh so high-chill builds stay rhythmic. */
const frostCdrIcdTimers = new WeakMap<Actor, number>();
/** Rolling 0.45s lifesteal budget (<= 3.5% maxHp) so multi-target AoEs keep berserker low-HP tension. */
const lifestealBudgets = new WeakMap<Actor, { timer: number; healed: number }>();
/** Short ICD for Elementalist skill/finisher MP flow recovery. */
const eleMpFlowIcds = new WeakMap<Actor, number>();
/** Internal cooldown for Blood crit-bleed burst procs (seconds). */
const critBleedBurstIcdTimers = new WeakMap<Actor, number>();
/** Internal cooldown for Thunder dodge lightning arc procs (seconds). */
const dodgeArcIcdTimers = new WeakMap<Actor, number>();
/** Internal cooldown for Void kill/execute void nova procs (seconds). */
const voidNovaIcdTimers = new WeakMap<Actor, number>();
/** Internal cooldown for Apex Duo: Overload (Thunder + Void) shockwaves (seconds). */
const apexOverloadIcdTimers = new WeakMap<Actor, number>();
/** Internal cooldown for Apex Duo: Eclipse (Blood + Frost) barrier procs (seconds). */
const apexEclipseShieldIcdTimers = new WeakMap<Actor, number>();
/** Internal cooldown for Paladin / Mecha skill shield generation (seconds). */
const classShieldIcdTimers = new WeakMap<Actor, number>();
/** Internal cooldown for Paladin Sanctuary heal aspect (seconds). */
const classHealIcdTimers = new WeakMap<Actor, number>();
/** Re-entrancy guards so AoE kill/chain procs never recurse infinitely. */
let inExecuteVoidNova = false;
let inApexOverload = false;

export const GLOBAL_LIFESTEAL_CAP = 0.045;
export const OVERHEAL_SHIELD_MAX_HP_RATIO = 0.22;

/** Converts excess healing into a bounded protective shield on the player (capped at 22% maxHp). */
export function grantOverhealShield(
  ctx: CombatContext,
  actor: Actor,
  overhealAmount: number,
  callout?: string,
): number {
  const pct = clamp(ctx.mods.overhealShieldPct ?? 0, 0, 1.2);
  if (!actor.isPlayer || pct <= 0 || overhealAmount <= 0 || actor.hp <= 0) return 0;
  const maxShield = Math.max(20, Math.round(actor.maxHp * OVERHEAL_SHIELD_MAX_HP_RATIO));
  const gain = Math.max(1, Math.round(overhealAmount * pct));
  const prev = actor.shieldHp ?? 0;
  const next = Math.min(maxShield, prev + gain);
  actor.shieldMax = maxShield;
  actor.shieldHp = next;
  const added = next - prev;
  if (added > 0 && callout) {
    ctx.emitText(
      actor.x,
      actor.y,
      actor.z + actor.height + 24,
      `${callout} +${added}`,
      '#ff7a90',
      false,
    );
  }
  return added;
}

/** Returns current active attack speed bonus from Thunder Kill Haste stacks (0..0.45). */
export function getKillHasteAtkSpeedBonus(actor: Actor, mods: BoonCombatMods): number {
  if ((actor.killHasteTimer ?? 0) <= 0 || (actor.killHasteStacks ?? 0) <= 0) return 0;
  const perStack = clamp(mods.killAttackSpeedStack ?? 0, 0, 0.14);
  if (perStack <= 0) return 0;
  return clamp((actor.killHasteStacks ?? 0) * perStack, 0, 0.45);
}

/** Grants/refreshes a Thunder Kill Haste stack on kill (max 5 stacks, 5.0s duration). */
export function grantKillHasteStack(ctx: CombatContext, attacker: Actor): number {
  if (!attacker.isPlayer || (ctx.mods.killAttackSpeedStack ?? 0) <= 0) return 0;
  const prev = attacker.killHasteStacks ?? 0;
  const next = Math.min(5, prev + 1);
  attacker.killHasteStacks = next;
  attacker.killHasteTimer = 5.0;
  if (next > prev) {
    ctx.emitText(
      attacker.x,
      attacker.y,
      attacker.z + attacker.height + 22,
      `⚡ 猎杀疾速 ×${next}`,
      '#4fd2ff',
      next === 5,
    );
  }
  return next;
}

/** Thunder boon (踏雷瞬步): unleashes a shock lightning arc toward the nearest foe on dodge. */
export function triggerDodgeLightningArc(
  ctx: CombatContext,
  attacker: Actor,
  originX: number,
  originY: number,
): boolean {
  if (!attacker.isPlayer || !ctx.mods.dodgeLightningArc) return false;
  if ((dodgeArcIcdTimers.get(attacker) ?? 0) > 0) return false;

  let nearest: Actor | null = null;
  let nearestDist = 320;
  for (const enemy of ctx.actors) {
    if (enemy.isPlayer || enemy.state === 'dead' || enemy.hp <= 0) continue;
    const d = Math.hypot(enemy.x - originX, (enemy.y - originY) * 1.35);
    if (d < nearestDist) {
      nearestDist = d;
      nearest = enemy;
    }
  }
  if (!nearest) return false;

  dodgeArcIcdTimers.set(attacker, 0.45);
  triggerChainLightning(ctx, attacker, nearest);
  applyToughnessDamage(ctx, nearest, 18);
  ctx.emitText(
    originX,
    originY,
    attacker.z + attacker.height + 24,
    '⚡ 踏雷瞬步!',
    '#4fd2ff',
    true,
  );
  return true;
}

/** Void boon (寂灭坍缩): triggers a compact pulling void implosion on stagger execute or kill. */
export function triggerExecuteVoidNova(
  ctx: CombatContext,
  attacker: Actor,
  centerX: number,
  centerY: number,
  isExecute = false,
): boolean {
  if (!attacker.isPlayer || !ctx.mods.executeVoidNova || inExecuteVoidNova) return false;
  if (!isExecute && (voidNovaIcdTimers.get(attacker) ?? 0) > 0) return false;

  voidNovaIcdTimers.set(attacker, 0.6);
  inExecuteVoidNova = true;
  try {
    const radius = isExecute ? 210 : 165;
    const dmgMult = isExecute ? 1.45 : 1.05;
    const dmg = Math.max(16, Math.round(attacker.atk * (1 + ctx.mods.atkPct) * dmgMult));
    const shred = isExecute ? 26 : 16;

    ctx.emitVfx({
      kind: 'void_singularity',
      x: centerX,
      y: centerY,
      z: 24,
      radius,
      color: '#c97dff',
      duration: 0.38,
    });
    ctx.emitParticles(centerX, centerY, 28, '#c97dff', isExecute ? 20 : 14, 250, true);
    ctx.playSfx('void_pull');
    ctx.addShake(isExecute ? 0.14 : 0.08);
    ctx.emitText(centerX, centerY, 124, '🌀 寂灭坍缩!', '#d88aff', true);

    for (const enemy of ctx.actors) {
      if (enemy.isPlayer || enemy.state === 'dead' || enemy.hp <= 0) continue;
      const dist = Math.hypot(enemy.x - centerX, (enemy.y - centerY) * 1.35);
      if (dist <= radius + enemy.width * 0.4) {
        applyPullForce(enemy, centerX, centerY, radius * 1.15, 950, 0.14);
        applyRawElementDamage(ctx, attacker, enemy, dmg, '#d88aff');
        applyToughnessDamage(ctx, enemy, shred);
      }
    }
    return true;
  } finally {
    inExecuteVoidNova = false;
  }
}

/**
 * Returns true when an elite or boss is currently Stagger-Broken and within
 * lethal Stagger Execute threshold (<=24% HP for elites, <=12% HP for bosses).
 */
export function isExecuteWindow(target: Actor): boolean {
  if (target.isPlayer || target.state === 'dead' || target.hp <= 0) return false;
  if ((target.staggerBreakTimer ?? 0) <= 0) return false;
  if (!target.isElite && !target.isBoss && (target.toughnessMax ?? 0) <= 0) return false;
  const threshold = target.isBoss ? 0.12 : 0.24;
  return target.hp / Math.max(1, target.maxHp) <= threshold;
}

/**
 * Reduces an elite/boss actor's toughness bar. When depleted, triggers a 3.2s
 * Stagger Break (strips super armor, +50% incoming damage, launchable).
 */
export function applyToughnessDamage(
  ctx: CombatContext,
  target: Actor,
  amount: number,
): boolean {
  if (
    target.isPlayer ||
    target.state === 'dead' ||
    target.hp <= 0 ||
    !target.toughnessMax ||
    target.toughnessMax <= 0 ||
    (target.staggerBreakTimer ?? 0) > 0 ||
    amount <= 0
  ) {
    return false;
  }

  const resist = staggerResistTimers.get(target) ?? 0;
  const effectiveShred = resist > 0 ? amount * 0.25 : amount;
  const curr = target.toughness ?? target.toughnessMax;
  const next = Math.max(0, curr - effectiveShred);
  target.toughness = next;

  if (next <= 0) {
    target.toughness = 0;
    target.staggerBreakTimer = 3.2;
    target.superArmor = false;
    target.superArmorTimer = 0;
    target.moveId = null;
    target.moveTimer = 0;
    target.hitstunTimer = Math.max(target.hitstunTimer, 0.9);
    target.state = 'hitstun';
    target.vz = Math.max(target.vz, target.isBoss ? 145 : 220);

    ctx.emitVfx({
      kind: 'stagger_break',
      x: target.x,
      y: target.y,
      z: target.z + target.height * 0.5,
      radius: target.isBoss ? 170 : 120,
      color: '#ffd84c',
      duration: 0.52,
    });
    ctx.emitDecal('void_crack', target.x, target.y, target.isBoss ? 118 : 86, '#ffd84c');
    ctx.emitParticles(
      target.x,
      target.y,
      target.z + target.height * 0.5,
      '#ffd84c',
      20,
      290,
      true,
    );
    ctx.playSfx('stagger_break');
    ctx.addShake(0.22);
    ctx.addCombo(1, 10);
    ctx.emitText(
      target.x,
      target.y,
      target.z + target.height + 30,
      '破防虚弱! 伤害+50%',
      '#ffd84c',
      true,
    );
    ctx.onStaggerBreak?.(target);
    return true;
  }

  return false;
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
  if (moveId.startsWith('gun_')) return 'thunder';
  if (moveId.startsWith('asn_')) return 'void';
  if (moveId.startsWith('pal_')) return 'blood';
  if (moveId.startsWith('brw_')) return 'blood';
  if (moveId.startsWith('arc_')) return 'frost';
  if (moveId.startsWith('mec_')) return 'thunder';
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
  const relicFx =
    ctx.relicFx !== undefined
      ? ctx.relicFx
      : ctx.relicIds && ctx.relicIds.length > 0
        ? aggregateRelicEffects(ctx.relicIds)
        : null;

  const isCounter =
    defender.state === 'attack' || defender.state === 'skill';
  const isBackAttack =
    (attacker.x - defender.x) * defender.facing < 0;

  let baseAtk = attacker.atk;
  if (isPlayerAttack) {
    baseAtk = baseAtk * (1 + mods.atkPct);

    // Crimson Cleaver passive + Blood low-HP scaling (capped so high difficulties remain tense)
    const missingHpRatio = clamp(1 - attacker.hp / Math.max(1, attacker.maxHp), 0, 1);
    if (attacker.classId === 'berserker') {
      baseAtk *= 1 + missingHpRatio * 0.24;
    }
    if (mods.lowHpAtkPct > 0) {
      baseAtk *= 1 + missingHpRatio * mods.lowHpAtkPct;
    }
    // Warden passive: bonus damage against Chilled (+15%) and Frozen (+30%) targets
    if (attacker.classId === 'warden') {
      if (defender.freezeTimer > 0) baseAtk *= 1.3;
      else if (defender.chillTimer > 0) baseAtk *= 1.15;
    }
    // v2.0 Hero Passives (strictly isolated to the 6 new heroes)
    const targetDist = Math.hypot(defender.x - attacker.x, (defender.y - attacker.y) * 1.25);
    if (attacker.classId === 'gunner') {
      baseAtk *= targetDist >= 150 ? 1.14 : 1.08;
    } else if (attacker.classId === 'assassin') {
      if (isBackAttack || isCounter) {
        baseAtk *= ctx.aspectId === 'asn_lethal_backstab' ? 1.6 : 1.25;
      }
    } else if (attacker.classId === 'brawler') {
      if (isCounter) {
        baseAtk *= ctx.aspectId === 'brw_dragon_combo' ? 1.55 : 1.25;
      }
      if (ctx.aspectId === 'brw_iron_will') {
        baseAtk *= 1 + missingHpRatio * 0.26;
      }
    } else if (attacker.classId === 'archer') {
      const maxRangeAmp = ctx.aspectId === 'arc_gale_snipe' ? 0.38 : 0.22;
      const distRatio = clamp(targetDist / 280, 0, 1);
      baseAtk *= 1 + 0.06 + distRatio * (maxRangeAmp - 0.06);
      if (ctx.aspectId === 'arc_frost_volley' && (defender.chillTimer > 0 || defender.freezeTimer > 0)) {
        baseAtk *= 1.25;
      }
    }
  }

  let dmgMult = overrideDmgMult ?? move.dmgMult;
  if (isPlayerAttack && (move.kind === 'skill' || move.kind === 'awakening')) {
    dmgMult *= 1 + mods.skillDmgPct;
  }
  if (isPlayerAttack && ctx.aspectId) {
    if (ctx.aspectId === 'bsk_quake_aftershock' && move.id === 'bsk_skill1') {
      dmgMult *= 1.25;
    } else if (ctx.aspectId === 'bm_phantom_blades' && move.kind === 'normal') {
      dmgMult *= 1.14;
    } else if (
      ctx.aspectId === 'bm_aerial_tempest' &&
      (move.kind === 'air' || move.vfxKind === 'air_slam')
    ) {
      dmgMult *= 1.4;
    } else if (ctx.aspectId === 'gun_hyper_spread' && move.kind === 'normal') {
      dmgMult *= 1.18;
    } else if (
      ctx.aspectId === 'gun_napalm_shells' &&
      (move.id === 'gun_grenade_arc' || move.id === 'gun_starfall_barrage')
    ) {
      dmgMult *= 1.28;
    } else if (ctx.aspectId === 'gun_orbital_overclock' && move.id === 'gun_orbital_laser') {
      dmgMult *= 1.35;
    } else if (
      ctx.aspectId === 'asn_void_shuriken' &&
      (move.id === 'asn_shuriken_fan' || move.kind === 'normal')
    ) {
      dmgMult *= 1.2;
    } else if (ctx.aspectId === 'asn_phantom_dance') {
      if (move.id === 'asn_phantom_clone' || move.id === 'asn_crescent_kick') dmgMult *= 1.3;
      else if (move.kind === 'air' || move.vfxKind === 'air_slam') dmgMult *= 1.32;
    } else if (
      ctx.aspectId === 'pal_solar_hammer' &&
      (move.id === 'pal_dawn_hammer' || move.id === 'pal_n4')
    ) {
      dmgMult *= 1.32;
    } else if (
      ctx.aspectId === 'pal_judgment_storm' &&
      (move.id === 'pal_judgment_lance' || move.id === 'pal_shield_charge')
    ) {
      dmgMult *= 1.26;
    } else if (
      ctx.aspectId === 'brw_dragon_combo' &&
      (move.id === 'brw_meteor_upper' || move.id === 'brw_gatling_fists')
    ) {
      dmgMult *= 1.28;
    } else if (
      ctx.aspectId === 'brw_magma_quake' &&
      (move.id === 'brw_seismic_slam' || move.id === 'brw_slam')
    ) {
      dmgMult *= 1.35;
    } else if (ctx.aspectId === 'arc_gale_snipe' && move.id === 'arc_pierce_snipe') {
      dmgMult *= 1.35;
    } else if (
      ctx.aspectId === 'arc_hurricane_rain' &&
      (move.id === 'arc_gale_rain' || move.id === 'arc_tempest_barrage')
    ) {
      dmgMult *= 1.3;
    } else if (ctx.aspectId === 'mec_heavy_ordnance') {
      if (move.id === 'mec_plasma_burst' || move.id === 'mec_homing_missiles') dmgMult *= 1.3;
      else if (move.kind === 'normal') dmgMult *= 1.16;
    } else if (
      ctx.aspectId === 'mec_railgun_overload' &&
      (move.id === 'mec_railgun_beam' || move.id === 'mec_drone_deploy')
    ) {
      dmgMult *= 1.36;
    }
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

  // Crit calculation & Perfect Dodge counter buff
  const usedPerfectDodgeBuff =
    isPlayerAttack && (attacker.perfectDodgeBuffTimer ?? 0) > 0;
  const killHasteCrit =
    isPlayerAttack && (attacker.killHasteTimer ?? 0) > 0
      ? Math.min(0.075, (attacker.killHasteStacks ?? 0) * 0.015)
      : 0;
  let classCritBonus = 0;
  let forcedAspectCrit = false;
  if (isPlayerAttack) {
    if (attacker.classId === 'archer') {
      const d = Math.hypot(defender.x - attacker.x, (defender.y - attacker.y) * 1.25);
      classCritBonus += clamp(d / 280, 0, 1) * 0.1;
    }
    if (
      ctx.aspectId === 'gun_hyper_spread' &&
      (move.id === 'gun_twin_volley' || move.id === 'gun_n4')
    ) {
      classCritBonus += 0.14;
    }
    if (ctx.aspectId === 'asn_lethal_backstab' && move.id === 'asn_shadow_blink') {
      forcedAspectCrit = true;
    }
  }
  const isBossArmorBroken = Boolean(
    isPlayerAttack &&
      !defender.isPlayer &&
      defender.isBoss &&
      ((defender.staggerBreakTimer ?? 0) > 0 || ctx.bossArmorExposed),
  );
  const effectiveCritRate = isPlayerAttack
    ? clamp(
        attacker.critRate +
          mods.critRateBonus +
          (ctx.feverCritBonus ?? 0) +
          killHasteCrit +
          classCritBonus +
          (isBossArmorBroken ? 0.15 : 0),
        0,
        0.95,
      )
    : clamp(attacker.critRate, 0, 0.5);
  const isCrit = usedPerfectDodgeBuff || forcedAspectCrit || ctx.rng() < effectiveCritRate;
  const aspectCritDmg =
    isPlayerAttack && ctx.aspectId === 'asn_lethal_backstab' ? 0.3 : 0;
  const effectiveCritDmg = isPlayerAttack
    ? attacker.critDmg + mods.critDmgBonus + aspectCritDmg + (isBossArmorBroken ? 0.3 : 0)
    : attacker.critDmg;

  // Armor mitigation & pierce (includes optional Relic defense curse on player)
  let pierce = isPlayerAttack ? mods.armorPiercePct : 0;
  if (isPlayerAttack && mods.duoBloodVoid && (isBackAttack || isCounter)) {
    pierce = clamp(pierce + 0.35, 0, 1);
  }
  if (isPlayerAttack && ctx.aspectId) {
    if (ctx.aspectId === 'gun_orbital_overclock' && move.id === 'gun_orbital_laser') {
      pierce = clamp(pierce + 0.3, 0, 1);
    } else if (ctx.aspectId === 'asn_lethal_backstab' && move.id === 'asn_shadow_blink') {
      pierce = clamp(pierce + 0.25, 0, 1);
    } else if (ctx.aspectId === 'arc_gale_snipe' && move.id === 'arc_pierce_snipe') {
      pierce = clamp(pierce + 0.35, 0, 1);
    } else if (
      ctx.aspectId === 'mec_railgun_overload' &&
      (move.id === 'mec_railgun_beam' || move.id === 'mec_drone_deploy')
    ) {
      pierce = clamp(pierce + 0.35, 0, 1);
    }
  }
  const baseDefenderDef =
    defender.isPlayer && relicFx ? defender.def * relicFx.defMult : defender.def;
  const effectiveDef = Math.max(0, baseDefenderDef * (1 - clamp(pierce, 0, 1)));
  const defMitigation = 100 / (100 + effectiveDef * 2.2);

  let rawDmg = baseAtk * dmgMult * juggleScale * defMitigation;
  if (isCrit) rawDmg *= effectiveCritDmg;
  if (usedPerfectDodgeBuff) {
    rawDmg *= 1.45;
    attacker.perfectDodgeBuffTimer = 0;
  }
  if (isCounter) rawDmg *= 1 + (isPlayerAttack ? mods.counterBonus : 0.15);
  if (isBackAttack) rawDmg *= 1 + (isPlayerAttack ? mods.backAttackBonus : 0.15);

  // Status & Stagger Break damage amps
  if (defender.shockTimer > 0 && isPlayerAttack) {
    rawDmg *= 1 + mods.shockDmgAmp;
  }
  if (defender.freezeTimer > 0 && isPlayerAttack) {
    rawDmg *= 1 + mods.bonusDmgVsFrozen;
  }
  if ((defender.staggerBreakTimer ?? 0) > 0 && isPlayerAttack) {
    rawDmg *= 1.5;
  } else if (ctx.bossArmorExposed && defender.isBoss && isPlayerAttack) {
    rawDmg *= 1.3;
  }
  if (
    isPlayerAttack &&
    mods.duoApexEclipse &&
    defender.bleedTimer > 0 &&
    (defender.chillTimer > 0 || defender.freezeTimer > 0)
  ) {
    rawDmg *= 1.28;
  }

  // Frontal shield armor (e.g. Shield Warden): reduced from front, bypassed by back-attack or stagger break
  const defEnemy = !defender.isPlayer && defender.enemyId ? getEnemyDef(defender.enemyId) : null;
  const frontalBlocked = Boolean(
    isPlayerAttack &&
      defEnemy?.frontArmorPct &&
      !isBackAttack &&
      (defender.staggerBreakTimer ?? 0) <= 0 &&
      defender.freezeTimer <= 0,
  );
  if (frontalBlocked && defEnemy?.frontArmorPct) {
    rawDmg *= 1 - clamp(defEnemy.frontArmorPct, 0, 0.75);
  }

  // Player defensive reduction (includes optional Assist Mode -30% damage)
  if (defender.isPlayer) {
    const classReduction =
      defender.classId === 'warden'
        ? 0.12
        : defender.classId === 'paladin'
          ? 0.16
          : defender.classId === 'mecha'
            ? ctx.aspectId === 'mec_reactive_armor'
              ? 0.24
              : 0.18
            : defender.classId === 'gunner' || defender.classId === 'archer'
              ? 0.14
              : defender.classId === 'brawler'
                ? defender.state === 'skill'
                  ? 0.26
                  : 0.12
                : defender.classId === 'assassin'
                  ? 0.1
                  : 0;
    const aspectReduction =
      (ctx.aspectId === 'wd_aegis_counter' && defender.moveId === 'wd_skill2')
        ? 0.25
        : ctx.aspectId === 'brw_iron_will' &&
            (defender.state === 'skill' || defender.state === 'attack')
          ? 0.14
          : 0;
    const assistReduction = ctx.assistMode ? 0.3 : 0;
    rawDmg *= Math.max(0.2, 1 - mods.dmgReductionPct - classReduction - aspectReduction - assistReduction);
    if (relicFx && relicFx.damageTakenMult !== 1) {
      rawDmg *= relicFx.damageTakenMult;
    }
  }

  const finalDmg = Math.max(1, Math.round(sanitizeNumber(rawDmg, 1)));
  const hpDmg = absorbWithManaBarrier(defender, absorbWithShield(defender, finalDmg));
  defender.hp = Math.max(0, defender.hp - hpDmg);
  defender.flashTimer = 0.11;
  if (isPlayerAttack && !defender.isPlayer) {
    ctx.onDamageDealt?.(finalDmg, defender, isCrit);
  }

  // Stagger Execute (破防处决): hitting a low-HP stagger-broken elite/boss finishes them dramatically!
  let executed = false;
  if (isPlayerAttack && !defender.isPlayer && defender.hp > 0 && isExecuteWindow(defender)) {
    executed = true;
    defender.hp = 0;
    ctx.emitVfx({
      kind: 'stagger_execute',
      x: defender.x,
      y: defender.y,
      z: defender.z + defender.height * 0.5,
      radius: defender.isBoss ? 210 : 155,
      facing: attacker.facing,
      color: '#ffd24c',
      duration: 0.56,
    });
    ctx.emitParticles(
      defender.x,
      defender.y,
      defender.z + defender.height * 0.5,
      '#ffd24c',
      28,
      360,
      true,
    );
    ctx.emitParticles(
      defender.x,
      defender.y,
      defender.z + defender.height * 0.45,
      '#ff3658',
      18,
      280,
      true,
    );
    ctx.playSfx('execute_finish');
    ctx.addShake(0.32);
    ctx.addCombo(3, 18);
    ctx.emitText(
      defender.x,
      defender.y,
      defender.z + defender.height + 38,
      '☠ 破防处决!',
      '#ffd24c',
      true,
    );
    ctx.onStaggerExecute?.(defender);
  }
  if (defender.isPlayer && attacker.eliteAffixes?.includes('vampiric') && attacker.hp > 0) {
    attacker.hp = Math.min(attacker.maxHp, attacker.hp + Math.round(finalDmg * VAMPIRIC_HEAL_PCT));
  }

  // Interrupt Abyss Caller's 1.1s thunder channel on hit (triggers counter stagger shred & cancels telegraph)
  const interruptedChannel =
    isPlayerAttack &&
    !defender.isPlayer &&
    defender.hp > 0 &&
    defender.moveId === 'e_caller_thunder';
  if (interruptedChannel) {
    defender.moveId = null;
    defender.moveTimer = 0;
    defender.superArmor = false;
    defender.superArmorTimer = 0;
    defender.hitstunTimer = Math.max(defender.hitstunTimer, 0.55);
    defender.state = 'hitstun';
    ctx.onChannelInterrupt?.(defender);
    ctx.emitText(defender.x, defender.y, defender.z + defender.height + 28, '⚡ 打断咏唱!', '#ffd84c', true);
    applyToughnessDamage(ctx, defender, 38);
  }

  // Toughness shred against Elites, Bosses & Mechanism Enemies
  if (
    isPlayerAttack &&
    !defender.isPlayer &&
    defender.hp > 0 &&
    (defender.toughnessMax ?? 0) > 0 &&
    (defender.staggerBreakTimer ?? 0) <= 0
  ) {
    let shred = 6;
    if (move.vfxKind === 'air_slam') {
      shred = 28;
    } else if (move.id.endsWith('_n4') || move.vfxKind === 'combo_finisher') {
      shred = 24;
    } else if (move.kind === 'awakening') {
      shred = 15;
    } else if (move.kind === 'skill') {
      shred = Math.max(9, Math.round(24 / Math.max(1, (move.hits ?? 1) * 0.58)));
    } else if (move.kind === 'dash' || move.kind === 'air') {
      shred = 12;
    }
    if (overrideDmgMult !== undefined && overrideDmgMult > move.dmgMult * 1.02) {
      shred = Math.round(shred * 1.35);
    }
    if (isCounter) shred += 14;
    if (isBackAttack) shred += 8;
    if (usedPerfectDodgeBuff) shred += 28;
    if (frontalBlocked && (move.kind === 'skill' || move.vfxKind === 'combo_finisher')) {
      shred += 8;
    }
    if (attacker.classId === 'paladin') {
      shred = Math.round(shred * 1.22);
    } else if (attacker.classId === 'mecha' && (move.kind === 'skill' || move.kind === 'awakening')) {
      shred = Math.round(shred * 1.2);
    }
    if (ctx.aspectId === 'gun_napalm_shells' && (move.id === 'gun_grenade_arc' || move.id === 'gun_starfall_barrage')) {
      shred += 24;
    } else if (ctx.aspectId === 'asn_void_shuriken' && (move.id === 'asn_shuriken_fan' || move.kind === 'normal')) {
      shred += 18;
    } else if (ctx.aspectId === 'pal_solar_hammer' && (move.id === 'pal_dawn_hammer' || move.id === 'pal_n4')) {
      shred += 26;
    } else if (ctx.aspectId === 'brw_magma_quake' && (move.id === 'brw_seismic_slam' || move.id === 'brw_slam')) {
      shred += 26;
    } else if (ctx.aspectId === 'mec_heavy_ordnance' && (move.id === 'mec_plasma_burst' || move.id === 'mec_homing_missiles')) {
      shred += 24;
    }
    if ((mods.activeSets.ronghe ?? 0) >= 3) {
      shred = Math.round(shred * 1.25);
    }
    if (relicFx && relicFx.toughnessShredBonus > 0) {
      shred = Math.round(shred * (1 + relicFx.toughnessShredBonus));
    }
    applyToughnessDamage(ctx, defender, shred);
  }

  // Hitstun / knockback / juggle if not super-armored (Stagger Break strips super armor!)
  const isStaggerBroken = (defender.staggerBreakTimer ?? 0) > 0;
  const hasSuperArmor =
    defender.freezeTimer > 0 ||
    (!isStaggerBroken && (frontalBlocked || defender.superArmor || defender.superArmorTimer > 0));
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

  // Awakening gauge, soft-capped lifesteal (<=3.5% maxHp / 0.45s window) & Elementalist MP flow
  if (isPlayerAttack) {
    const awkGain =
      (move.kind === 'awakening' ? 0 : isCrit ? 4.2 : 2.6) * mods.awakeningGainMult;
    attacker.awakeningCharge = clamp(attacker.awakeningCharge + awkGain, 0, 100);

    const effectiveLifesteal = Math.min(GLOBAL_LIFESTEAL_CAP, Math.max(0, mods.lifestealPct));
    if (effectiveLifesteal > 0) {
      const maxWindowHeal = Math.max(4, Math.round(attacker.maxHp * 0.008));
      const budget = lifestealBudgets.get(attacker) ?? { timer: 1.2, healed: 0 };
      const roomLeft = Math.max(0, maxWindowHeal - budget.healed);
      if (roomLeft > 0) {
        const rawHeal = Math.max(1, Math.round(finalDmg * effectiveLifesteal));
        const heal = Math.min(roomLeft, rawHeal);
        const missingHp = Math.max(0, attacker.maxHp - attacker.hp);
        const actualHpHeal = Math.min(missingHp, heal);
        const overheal = Math.max(0, heal - actualHpHeal);
        if (actualHpHeal > 0) {
          attacker.hp = Math.min(attacker.maxHp, attacker.hp + actualHpHeal);
        }
        if (overheal > 0 && (mods.overhealShieldPct ?? 0) > 0) {
          grantOverhealShield(ctx, attacker, overheal);
        }
        budget.healed += heal;
        if (budget.timer <= 0) budget.timer = 1.2;
        lifestealBudgets.set(attacker, budget);
      }
    }

    if (
      attacker.classId === 'elementalist' &&
      (move.kind === 'skill' || move.id === 'ele_n4') &&
      (eleMpFlowIcds.get(attacker) ?? 0) <= 0
    ) {
      const mpGain =
        ctx.aspectId === 'ele_twin_singularity' && move.kind === 'skill' ? 18 : 11;
      attacker.mp = Math.min(attacker.maxMp, attacker.mp + mpGain);
      eleMpFlowIcds.set(attacker, 0.72);
    }

    // v2.0 Class MP flow & bounded Paladin/Mecha skill shield passives
    if (
      (attacker.classId === 'gunner' ||
        attacker.classId === 'archer' ||
        attacker.classId === 'mecha') &&
      (move.kind === 'skill' || move.id.endsWith('_n4')) &&
      (eleMpFlowIcds.get(attacker) ?? 0) <= 0
    ) {
      const extraMp =
        ctx.aspectId === 'gun_orbital_overclock' && move.kind === 'skill' ? 10 : 0;
      attacker.mp = Math.min(attacker.maxMp, attacker.mp + 10 + extraMp);
      eleMpFlowIcds.set(attacker, 0.72);
    } else if (
      (attacker.classId === 'assassin' || ctx.aspectId === 'arc_hurricane_rain') &&
      isCrit &&
      (eleMpFlowIcds.get(attacker) ?? 0) <= 0
    ) {
      attacker.mp = Math.min(attacker.maxMp, attacker.mp + (attacker.classId === 'assassin' ? 10 : 8));
      eleMpFlowIcds.set(attacker, 0.65);
    }

    if (
      ((attacker.classId === 'paladin' && (move.kind === 'skill' || move.kind === 'awakening')) ||
        (ctx.aspectId === 'mec_reactive_armor' && (move.kind === 'skill' || move.kind === 'awakening')) ||
        ((mods.activeSets.shenghui ?? 0) >= 3 && (move.kind === 'skill' || move.kind === 'awakening'))) &&
      (classShieldIcdTimers.get(attacker) ?? 0) <= 0
    ) {
      const isRadiant = ctx.aspectId === 'pal_aegis_radiance';
      const maxRatio = isRadiant ? 0.28 : 0.22;
      const gainRatio = isRadiant ? 0.08 : 0.055;
      const maxShield = Math.max(24, Math.round(attacker.maxHp * maxRatio));
      const gain = Math.max(8, Math.round(attacker.maxHp * gainRatio));
      const prev = attacker.shieldHp ?? 0;
      const next = Math.min(maxShield, prev + gain);
      attacker.shieldMax = Math.max(attacker.shieldMax ?? 0, maxShield);
      attacker.shieldHp = next;
      classShieldIcdTimers.set(attacker, 1.1);
      if (next > prev) {
        ctx.emitText(
          attacker.x,
          attacker.y,
          attacker.z + attacker.height + 22,
          `${attacker.classId === 'paladin' ? '🛡️ 圣辉护盾' : '🛡️ 反应装甲'} +${next - prev}`,
          attacker.classId === 'paladin' ? '#ffd15c' : '#38bdf8',
          false,
        );
      }
    }
    if (
      ctx.aspectId === 'pal_aegis_radiance' &&
      move.id === 'pal_sanctuary_nova' &&
      (classHealIcdTimers.get(attacker) ?? 0) <= 0
    ) {
      const heal = Math.max(12, Math.round(attacker.maxHp * 0.06));
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
      classHealIcdTimers.set(attacker, 1.5);
      ctx.emitText(attacker.x, attacker.y, attacker.z + attacker.height + 10, `+${heal} HP`, '#ffd15c', false);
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

  if (frontalBlocked) {
    ctx.emitText(defender.x, defender.y, defender.z + defender.height + 16, '🛡️ 格挡!', '#7dd3fc', false);
  } else if (usedPerfectDodgeBuff) {
    ctx.emitText(defender.x, defender.y, defender.z + defender.height + 24, '闪避反击! 必暴', '#6ef7ff', true);
  } else if (isPlayerAttack && isCounter) {
    ctx.emitText(defender.x, defender.y, defender.z + defender.height + 16, '破招!', '#ff9d3b', false);
  } else if (isPlayerAttack && isBackAttack) {
    ctx.emitText(defender.x, defender.y, defender.z + defender.height + 16, '背击!', '#b46bff', false);
  }

  // Impact VFX, guard-block visual brace, hit-confirm audio & directional spark particles
  if (frontalBlocked) {
    // Crisp cyan-gold shield deflect burst & purely visual brace squash (zero velocity/DPS/range change)
    const shieldX = defender.x + defender.facing * 26;
    const shieldZ = defender.z + defender.height * 0.48;
    ctx.emitVfx({
      kind: 'hit_spark',
      x: shieldX,
      y: defender.y,
      z: shieldZ,
      facing: (-attacker.facing) as 1 | -1,
      radius: 64,
      variant: 2,
      scale: 1.08,
      color: '#7dd3fc',
      duration: 0.22,
    });
    ctx.emitParticles(shieldX, defender.y, shieldZ, '#7dd3fc', 6, 225, true);
    ctx.emitParticles(shieldX, defender.y, shieldZ, '#ffe494', 5, 250, true);
    if (defender.z <= 2) {
      defender.landSquashTimer = Math.max(defender.landSquashTimer ?? 0, 0.08);
    }
    ctx.addShake(0.03);
  } else {
    const isFinisherHit =
      move.vfxKind === 'combo_finisher' ||
      move.vfxKind === 'air_slam' ||
      move.kind === 'awakening' ||
      move.id.endsWith('_n4');
    const isHeavyHit = move.hitstop >= 0.04 || move.kind === 'skill';
    const sparkVariant = isCrit || isFinisherHit ? 3 : isHeavyHit ? 2 : 1;
    const sparkRadius = isCrit ? 82 : isFinisherHit ? 76 : isHeavyHit ? 64 : 48;
    const sparkScale = isCrit ? 1.35 : isFinisherHit ? 1.24 : isHeavyHit ? 1.1 : 0.88;
    const particleCount = isCrit ? 13 : isFinisherHit ? 11 : isHeavyHit ? 9 : 5;
    const particleSpeed = isCrit ? 275 : isFinisherHit ? 245 : isHeavyHit ? 215 : 160;
    ctx.emitVfx({
      kind: 'hit_spark',
      x: defender.x,
      y: defender.y,
      z: defender.z + defender.height * 0.45,
      facing: attacker.facing,
      radius: sparkRadius,
      variant: sparkVariant,
      scale: sparkScale,
      color: textColor,
      duration: isCrit || isFinisherHit ? 0.26 : isHeavyHit ? 0.22 : 0.18,
    });
    ctx.emitParticles(
      defender.x + attacker.facing * 12,
      defender.y,
      defender.z + defender.height * 0.45,
      textColor,
      particleCount,
      particleSpeed,
      true,
    );
    if (isPlayerAttack && (isCrit || isFinisherHit)) {
      ctx.emitParticles(
        defender.x + attacker.facing * 10,
        defender.y,
        defender.z + defender.height * 0.48,
        '#fff3c4',
        4,
        290,
        true,
      );
    }
  }

  if (isPlayerAttack && !executed) {
    if (frontalBlocked) {
      ctx.playSfx('shield_block');
    } else if (isCrit) {
      ctx.playSfx('hit_crit');
    } else if (move.vfxKind === 'combo_finisher' || move.vfxKind === 'air_slam') {
      ctx.playSfx('combo_finisher');
    } else if (move.hitstop >= 0.045) {
      ctx.playSfx('hit_heavy');
    } else {
      ctx.playSfx('hit_light');
    }
  }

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
      elem === 'blood' && attacker.classId === 'berserker'
        ? 0.35
        : elem === 'blood' && attacker.classId === 'brawler'
          ? 0.22
          : 0;
    const aspectBleed =
      (ctx.aspectId === 'gun_napalm_shells' &&
        (move.id === 'gun_grenade_arc' || move.id === 'gun_starfall_barrage')) ||
      (ctx.aspectId === 'pal_solar_hammer' &&
        (move.id === 'pal_dawn_hammer' || move.id === 'pal_n4')) ||
      (ctx.aspectId === 'brw_magma_quake' &&
        (move.id === 'brw_seismic_slam' || move.id === 'brw_slam'))
        ? 1.0
        : 0;
    const duoBleed = mods.duoBloodVoid && (isBackAttack || isCounter) ? 1.0 : 0;
    const bleedProb = clamp(mods.bleedChance + innateBleed + aspectBleed + duoBleed, 0, 1);
    if (bleedProb > 0 && ctx.rng() < bleedProb) {
      applyBleed(defender, mods.bleedDps, mods.bleedDuration);
      triggeredBleed = true;
    }

    if (
      ctx.aspectId === 'asn_void_shuriken' &&
      (move.id === 'asn_shuriken_fan' || move.kind === 'normal')
    ) {
      defender.voidMarkTimer = Math.max(defender.voidMarkTimer, 4.0);
    }

    // 1b. Blood Crit-Bleed Burst (裂脉暴涌): crits on bleeding targets detonate bonus rend burst
    const critBleedPct = clamp(mods.critBleedBurstPct ?? 0, 0, 0.65);
    if (
      isCrit &&
      critBleedPct > 0 &&
      defender.bleedTimer > 0 &&
      defender.hp > 0 &&
      (critBleedBurstIcdTimers.get(attacker) ?? 0) <= 0
    ) {
      critBleedBurstIcdTimers.set(attacker, 0.45);
      const burstDmg = Math.max(8, Math.round(finalDmg * critBleedPct));
      ctx.emitVfx({
        kind: 'blood_nova',
        x: defender.x,
        y: defender.y,
        z: defender.z + defender.height * 0.45,
        radius: 78,
        color: '#ff3b56',
        duration: 0.26,
      });
      ctx.emitParticles(defender.x, defender.y, defender.z + 40, '#ff3b56', 10, 220, true);
      ctx.emitText(
        defender.x,
        defender.y,
        defender.z + defender.height + 26,
        '💢 裂脉暴涌!',
        '#ff4f6d',
        true,
      );
      applyRawElementDamage(ctx, attacker, defender, burstDmg, '#ff3b56');
    }

    // 1c. Thunder Dodge Arc counter bonus when attacking out of Perfect Dodge
    if (usedPerfectDodgeBuff && mods.dodgeLightningArc && defender.hp > 0) {
      triggerDodgeLightningArc(ctx, attacker, attacker.x, attacker.y);
    }

    // 2. Frost Chill -> Freeze -> Shatter (plus ele_frost_overload & arc_frost_volley extra chill)
    const innateChill = elem === 'frost' ? 0.55 : 0;
    const aspectChillForce =
      ctx.aspectId === 'arc_frost_volley' &&
      (move.id === 'arc_triple_arrow' || move.id === 'arc_backflip_shot');
    const chillProb = aspectChillForce ? 1 : clamp(mods.chillChance + innateChill, 0, 1);
    const chillStacksToAdd =
      (ctx.aspectId === 'ele_frost_overload' && move.id === 'ele_skill1') || aspectChillForce
        ? 2
        : 1;
    if (chillProb > 0 && ctx.rng() < chillProb) {
      const shatterRes = applyChillStack(ctx, attacker, defender, chillStacksToAdd);
      if (shatterRes) triggeredShatter = true;
    }

    // 3. Thunder Shock & Chain Lightning (short 0.28s ICD; guaranteed on bm_aerial_tempest & signature thunder aspects)
    const forcedAerialBolt =
      ctx.aspectId === 'bm_aerial_tempest' &&
      (move.kind === 'air' || move.vfxKind === 'air_slam');
    const forcedAspectBolt =
      (ctx.aspectId === 'gun_hyper_spread' &&
        (move.id === 'gun_twin_volley' || move.id === 'gun_n4')) ||
      (ctx.aspectId === 'pal_judgment_storm' &&
        (move.id === 'pal_judgment_lance' || move.id === 'pal_shield_charge')) ||
      (ctx.aspectId === 'mec_railgun_overload' &&
        (move.id === 'mec_railgun_beam' || move.id === 'mec_drone_deploy'));
    const innateThunder = elem === 'thunder' ? 0.16 : 0;
    const lightningProb = clamp(
      mods.chainLightningChance + innateThunder + (mods.duoBloodThunder && isCrit ? 1 : 0),
      0,
      1,
    );
    if (
      forcedAerialBolt ||
      (forcedAspectBolt && (lightningIcdTimers.get(attacker) ?? 0) <= 0) ||
      (lightningProb > 0 &&
        (lightningIcdTimers.get(attacker) ?? 0) <= 0 &&
        ctx.rng() < lightningProb)
    ) {
      lightningIcdTimers.set(attacker, 0.28);
      triggerChainLightning(ctx, attacker, defender);
      triggeredLightning = true;
    }

    // 4. Void Rift on skill/awakening hit (never spam on basic attacks!)
    if (
      (move.kind === 'skill' || move.kind === 'awakening') &&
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

    // 6. Epic Set Mazhan (战魂不灭) 3pc shockwave on skill — real AoE damage & toughness shred
    if ((mods.activeSets.mazhan ?? 0) >= 3 && move.kind === 'skill' && ctx.rng() < 0.45) {
      const shockX = attacker.x + attacker.facing * 95;
      const shockY = attacker.y;
      const shockRadius = 185;
      const shockDmg = Math.max(15, Math.round(attacker.atk * 1.85));
      ctx.emitVfx({
        kind: 'slash',
        x: shockX,
        y: shockY,
        z: 40,
        facing: attacker.facing,
        radius: shockRadius,
        color: '#ff9d3b',
        duration: 0.3,
      });
      ctx.emitParticles(shockX, shockY, 36, '#ff9d3b', 14, 260, true);
      ctx.playSfx('impact_heavy');
      ctx.emitText(attacker.x, attacker.y, attacker.height + 24, '战魂冲击!', '#ff9d3b', true);
      for (const enemy of ctx.actors) {
        if (enemy.isPlayer || enemy.state === 'dead' || enemy.hp <= 0) continue;
        const d = Math.hypot(enemy.x - shockX, (enemy.y - shockY) * 1.35);
        if (d <= shockRadius + enemy.width * 0.45) {
          applyRawElementDamage(ctx, attacker, enemy, shockDmg, '#ff9d3b');
          applyToughnessDamage(ctx, enemy, 22);
        }
      }
    }
  }

  let killed = false;
  if (defender.hp <= 0 && defender.enemyId === 'training_dummy') {
    // Training dummy is unkillable: rebound cleanly after Execute/lethal bursts
    defender.hp = defender.maxHp;
    defender.state = 'hitstun';
    defender.hitstunTimer = Math.max(defender.hitstunTimer, 0.22);
  } else if (defender.hp <= 0 && defender.state !== 'dead') {
    killed = true;
    defender.state = 'dead';
    defender.hp = 0;

    if (!defender.isPlayer) {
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

      // Thunder Kill Haste stack (雷鸣猎杀)
      if (isPlayerAttack && (mods.killAttackSpeedStack ?? 0) > 0) {
        grantKillHasteStack(ctx, attacker);
      }

      // Void Execute / Kill Mini Collapse (寂灭坍缩)
      if (isPlayerAttack && mods.executeVoidNova) {
        triggerExecuteVoidNova(ctx, attacker, defender.x, defender.y, executed);
      }

      ctx.onActorKilled(defender, attacker);
    }
  } else if (defender.hp <= 0 && defender.state === 'dead') {
    killed = true;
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

  const bossResist = target.isBoss ? (target.freezeResistStacks ?? 0) : 0;
  const threshold = Math.max(
    2,
    (mods.freezeStacksThreshold || 5) + (target.isBoss ? Math.min(4, bossResist) : 0),
  );
  if (target.chillStacks >= threshold) {
    target.chillStacks = 0;
    if (target.isBoss) {
      const durFactor =
        bossResist === 0 ? 0.55 : bossResist === 1 ? 0.55 * 0.65 : 0.55 * 0.4;
      target.freezeTimer = Math.max(target.freezeTimer, mods.freezeDuration * durFactor);
      target.freezeResistStacks = bossResist + 1;
      if (bossResist >= 1) {
        ctx.emitText(
          target.x,
          target.y,
          target.z + target.height + 16,
          '❄️ 冰抗提升',
          '#93c5fd',
          false,
        );
      }
    } else {
      target.freezeTimer = Math.max(target.freezeTimer, mods.freezeDuration);
    }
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

  let spreadCount = 0;
  for (const enemy of ctx.actors) {
    if (enemy.isPlayer || enemy.state === 'dead' || enemy.hp <= 0) continue;
    const dist = Math.hypot(enemy.x - centerX, (enemy.y - centerY) * 1.4);
    if (dist <= radius + enemy.width * 0.4) {
      applyRawElementDamage(ctx, attacker, enemy, shatterDmg, '#8ce9ff');
      applyToughnessDamage(ctx, enemy, 14);
      if (mods.duoApexEclipse && enemy.hp > 0) {
        applyBleed(enemy, mods.bleedDps, mods.bleedDuration);
      }
      // Transformative Frost boon (永冬蔓延): spread chill stacks to nearby foes without recursive shatter loops
      if (mods.shatterSpreadChill && enemy.hp > 0 && enemy.freezeTimer <= 0) {
        const bossResist = enemy.isBoss ? (enemy.freezeResistStacks ?? 0) : 0;
        const threshold = Math.max(
          3,
          (mods.freezeStacksThreshold || 5) + (enemy.isBoss ? Math.min(4, bossResist) : 0),
        );
        const maxSpreadStacks = Math.max(2, threshold - 1);
        enemy.chillStacks = Math.min(maxSpreadStacks, (enemy.chillStacks || 0) + 2);
        enemy.chillTimer = Math.max(enemy.chillTimer || 0, mods.chillDuration);
        spreadCount += 1;
      }
    }
  }
  if (spreadCount > 0) {
    ctx.emitParticles(centerX, centerY, 28, '#bff4ff', 10, 230, true);
    ctx.emitText(centerX, centerY, 148, '🌨️ 永冬蔓延!', '#a8f0ff', false);
  }

  // Transformative Frost boon: shatter reduces all active skill cooldowns (1.5s ICD)
  const cdrSec = mods.frostShatterCdrSec ?? 0;
  if (attacker.isPlayer && cdrSec > 0 && (frostCdrIcdTimers.get(attacker) ?? 0) <= 0) {
    let reducedAny = false;
    for (const key of Object.keys(attacker.skillCooldowns)) {
      if (key.endsWith('_awk')) continue;
      const next = attacker.skillCooldowns[key] - cdrSec;
      if (next <= 0) delete attacker.skillCooldowns[key];
      else attacker.skillCooldowns[key] = Number(next.toFixed(2));
      reducedAny = true;
    }
    if (reducedAny) {
      frostCdrIcdTimers.set(attacker, 1.5);
      ctx.emitText(
        attacker.x,
        attacker.y,
        attacker.z + attacker.height + 22,
        `❄️ 冷却 -${cdrSec.toFixed(1)}s`,
        '#8ce9ff',
        false,
      );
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

  // Duo: Blood + Frost -> Blood Nova + Heal (with Overheal Shield overflow)
  if (mods.duoBloodFrost) {
    triggerBloodNova(
      ctx,
      attacker,
      centerX,
      centerY,
      mods.bloodNovaRadius,
      attacker.atk * mods.bloodNovaDmgMult,
    );
    const heal = Math.round(attacker.maxHp * 0.022);
    const missingHp = Math.max(0, attacker.maxHp - attacker.hp);
    const actualHeal = Math.min(missingHp, heal);
    const overheal = Math.max(0, heal - actualHeal);
    if (actualHeal > 0) {
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + actualHeal);
      ctx.emitText(attacker.x, attacker.y, attacker.height + 10, `+${actualHeal} HP`, '#52e088', false);
    }
    if (overheal > 0 && (mods.overhealShieldPct ?? 0) > 0) {
      grantOverhealShield(ctx, attacker, overheal, '🛡️ 血盾');
    }
  }

  // Apex Duo: Eclipse (Blood 2 + Frost 2) -> bounded eclipse barrier on shatter (2.0s ICD)
  if (
    mods.duoApexEclipse &&
    attacker.isPlayer &&
    (apexEclipseShieldIcdTimers.get(attacker) ?? 0) <= 0
  ) {
    apexEclipseShieldIcdTimers.set(attacker, 2.0);
    grantOverhealShield(ctx, attacker, Math.max(12, Math.round(attacker.maxHp * 0.05)), '🌘 蚀月护体');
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
    color: mods.duoApexOverload ? '#c084fc' : mods.duoBloodThunder ? '#ff62d9' : '#4fd2ff',
    duration: 0.28,
  });
  ctx.playSfx('lightning');

  // Apex Duo: Overload (Thunder 2 + Void 2) -> secondary void-thunder shockwave (0.55s ICD)
  if (
    mods.duoApexOverload &&
    !inApexOverload &&
    attacker.isPlayer &&
    (apexOverloadIcdTimers.get(attacker) ?? 0) <= 0
  ) {
    apexOverloadIcdTimers.set(attacker, 0.55);
    inApexOverload = true;
    try {
      const ovRadius = 145;
      const ovDmg = Math.max(14, Math.round(attacker.atk * (1 + mods.atkPct) * 0.85));
      ctx.emitVfx({
        kind: 'sky_thunder',
        x: firstTarget.x,
        y: firstTarget.y,
        z: 22,
        radius: ovRadius,
        color: '#c084fc',
        duration: 0.34,
      });
      ctx.emitParticles(firstTarget.x, firstTarget.y, 40, '#c084fc', 14, 240, true);
      ctx.emitText(firstTarget.x, firstTarget.y, firstTarget.height + 30, '⚡ 天渊过载!', '#d8a6ff', true);
      for (const enemy of ctx.actors) {
        if (enemy.isPlayer || enemy.state === 'dead' || enemy.hp <= 0) continue;
        const d = Math.hypot(enemy.x - firstTarget.x, (enemy.y - firstTarget.y) * 1.35);
        if (d <= ovRadius + enemy.width * 0.4) {
          applyRawElementDamage(ctx, attacker, enemy, ovDmg, '#c084fc');
          applyToughnessDamage(ctx, enemy, 14);
        }
      }
    } finally {
      inApexOverload = false;
    }
  }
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
  // Cap concurrent active Void Rifts to 2 so multi-hit Void builds stay readable & balanced
  if (ctx.voidRifts.length >= 2) {
    const oldest = ctx.voidRifts[0];
    oldest.x = x;
    oldest.y = y;
    oldest.radius = Math.max(oldest.radius, radius);
    oldest.timer = Math.max(oldest.timer, duration);
    oldest.dps = Math.max(oldest.dps, Math.max(12, dps));
    return;
  }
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

/** 法力护盾: the elementalist absorbs 66% of incoming damage with low MP conversion (0.14 MP / dmg, capped 14 MP/hit). */
export const MANA_BARRIER_PCT = 0.66;
export const MANA_BARRIER_MP_PER_DMG = 0.14;

export function absorbWithManaBarrier(defender: Actor, dmg: number): number {
  if (!defender.isPlayer || defender.classId !== 'elementalist' || dmg <= 0) return dmg;
  const targetAbsorb = Math.round(dmg * MANA_BARRIER_PCT);
  if (targetAbsorb <= 0 || defender.mp < 1) return dmg;
  const maxAbsorbByMp = Math.floor(defender.mp / MANA_BARRIER_MP_PER_DMG);
  const absorbed = Math.min(targetAbsorb, maxAbsorbByMp);
  if (absorbed <= 0) return dmg;
  const mpCost = Math.min(
    defender.mp,
    14,
    Math.max(1, Math.round(absorbed * MANA_BARRIER_MP_PER_DMG)),
  );
  defender.mp = Math.max(0, defender.mp - mpCost);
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
  const staggerAmp = !defender.isPlayer && (defender.staggerBreakTimer ?? 0) > 0 ? 1.5 : 1;
  const safeDmg = Math.max(1, Math.round(sanitizeNumber(dmg * staggerAmp, 1)));
  defender.hp = Math.max(0, defender.hp - absorbWithShield(defender, safeDmg));
  defender.flashTimer = 0.08;
  if (attacker.isPlayer && !defender.isPlayer) {
    ctx.onDamageDealt?.(safeDmg, defender, false);
  }
  ctx.emitText(
    defender.x + (ctx.rng() - 0.5) * 18,
    defender.y,
    defender.z + defender.height * 0.6,
    `${safeDmg}`,
    color,
    false,
  );
  if (defender.hp <= 0) {
    if (defender.enemyId === 'training_dummy') {
      defender.hp = defender.maxHp;
      return;
    }
    defender.state = 'dead';
    defender.hp = 0;
    if (attacker.isPlayer && !defender.isPlayer) {
      if ((ctx.mods.killAttackSpeedStack ?? 0) > 0) {
        grantKillHasteStack(ctx, attacker);
      }
      if (ctx.mods.executeVoidNova) {
        triggerExecuteVoidNova(ctx, attacker, defender.x, defender.y, false);
      }
    }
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

  if ((actor.staggerBreakTimer ?? 0) > 0) {
    actor.superArmor = false;
    actor.superArmorTimer = 0;
    const nextBreak = Math.max(0, (actor.staggerBreakTimer ?? 0) - dt);
    actor.staggerBreakTimer = nextBreak;
    if (nextBreak === 0 && (actor.toughnessMax ?? 0) > 0) {
      actor.toughness = actor.toughnessMax;
      staggerResistTimers.set(actor, 3.0);
    }
  } else {
    const resist = staggerResistTimers.get(actor) ?? 0;
    if (resist > 0) {
      const nextResist = Math.max(0, resist - dt);
      if (nextResist === 0) staggerResistTimers.delete(actor);
      else staggerResistTimers.set(actor, nextResist);
    }
  }

  const ltIcd = lightningIcdTimers.get(actor) ?? 0;
  if (ltIcd > 0) {
    const nextLt = Math.max(0, ltIcd - dt);
    if (nextLt === 0) lightningIcdTimers.delete(actor);
    else lightningIcdTimers.set(actor, nextLt);
  }
  const frostCdrIcd = frostCdrIcdTimers.get(actor) ?? 0;
  if (frostCdrIcd > 0) {
    const nextFc = Math.max(0, frostCdrIcd - dt);
    if (nextFc === 0) frostCdrIcdTimers.delete(actor);
    else frostCdrIcdTimers.set(actor, nextFc);
  }
  const lsBudget = lifestealBudgets.get(actor);
  if (lsBudget) {
    lsBudget.timer -= dt;
    if (lsBudget.timer <= 0) lifestealBudgets.delete(actor);
  }
  const mpFlow = eleMpFlowIcds.get(actor) ?? 0;
  if (mpFlow > 0) {
    const nextMp = Math.max(0, mpFlow - dt);
    if (nextMp === 0) eleMpFlowIcds.delete(actor);
    else eleMpFlowIcds.set(actor, nextMp);
  }
  const decayIcd = (map: WeakMap<Actor, number>) => {
    const v = map.get(actor) ?? 0;
    if (v > 0) {
      const next = Math.max(0, v - dt);
      if (next === 0) map.delete(actor);
      else map.set(actor, next);
    }
  };
  decayIcd(critBleedBurstIcdTimers);
  decayIcd(dodgeArcIcdTimers);
  decayIcd(voidNovaIcdTimers);
  decayIcd(apexOverloadIcdTimers);
  decayIcd(apexEclipseShieldIcdTimers);
  decayIcd(classShieldIcdTimers);
  decayIcd(classHealIcdTimers);

  if ((actor.killHasteTimer ?? 0) > 0) {
    actor.killHasteTimer = Math.max(0, (actor.killHasteTimer ?? 0) - dt);
    if (actor.killHasteTimer === 0) {
      actor.killHasteStacks = 0;
    }
  }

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
          if (ctx.mods.duoApexOverload) {
            enemy.shockTimer = Math.max(enemy.shockTimer, 2.2);
          }
          applyRawElementDamage(ctx, playerOwner, enemy, tickDmg, '#b46bff');
        }
      }
    }

    if (rift.timer <= 0) {
      const implodeMult = Math.max(
        ctx.mods.voidRiftImplodeMult ?? 0,
        ctx.aspectId === 'ele_twin_singularity' ? 1.65 : 0,
      );
      if (playerOwner && implodeMult > 0) {
        const implodeRadius = rift.radius * 1.15;
        const implodeDmg = Math.max(
          20,
          Math.round(playerOwner.atk * (1 + ctx.mods.atkPct) * implodeMult),
        );
        const implodeToughness = ctx.aspectId === 'ele_twin_singularity' ? 30 : 24;
        ctx.emitVfx({
          kind: 'void_singularity',
          x: rift.x,
          y: rift.y,
          z: 24,
          radius: implodeRadius,
          color: '#c97dff',
          duration: 0.42,
        });
        ctx.emitParticles(rift.x, rift.y, 28, '#c97dff', 18, 270, true);
        ctx.playSfx('void_pull');
        ctx.addShake(0.12);
        ctx.emitText(rift.x, rift.y, 120, '✴️ 虚空坍缩!', '#d88aff', true);
        for (const enemy of ctx.actors) {
          if (enemy.isPlayer || enemy.state === 'dead' || enemy.hp <= 0) continue;
          const dist = Math.hypot(enemy.x - rift.x, (enemy.y - rift.y) * 1.35);
          if (dist <= implodeRadius + enemy.width * 0.4) {
            applyPullForce(enemy, rift.x, rift.y, implodeRadius * 1.2, 1100, 0.14);
            applyRawElementDamage(ctx, playerOwner, enemy, implodeDmg, '#d88aff');
            applyToughnessDamage(ctx, enemy, implodeToughness);
          }
        }
      }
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
