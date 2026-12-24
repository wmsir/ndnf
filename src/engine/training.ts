import type { Actor, TrainingStatsSnapshot } from '../types.ts';

export const TRAINING_DUMMY_HOME_X = 1080;
export const TRAINING_DUMMY_HOME_Y = 540;
export const TRAINING_ROLLING_WINDOW_SEC = 5.0;
export const TRAINING_IDLE_RESET_SEC = 3.0;

const DUMMY_MIN_X = 360;
const DUMMY_MAX_X = 1520;
const DUMMY_MIN_Y = 440;
const DUMMY_MAX_Y = 620;

interface DamageSample {
  t: number;
  dmg: number;
}

/**
 * Pure rolling-window DPS and hit tracker for the v3.2.0 Training Arena.
 * Keeps a compact sliding window over the last 5.0 simulation seconds.
 */
export class TrainingTracker {
  private samples: DamageSample[] = [];
  private head = 0;
  private totalDamage = 0;
  private lastHit = 0;
  private peakHit = 0;
  private maxCombo = 0;
  private firstHitTime: number | null = null;
  private lastHitTime: number | null = null;

  public recordHit(simTime: number, dmg: number, combo: number): void {
    if (!Number.isFinite(dmg) || dmg <= 0) return;
    const rounded = Math.max(1, Math.round(dmg));
    if (this.firstHitTime === null) {
      this.firstHitTime = simTime;
    }
    this.lastHitTime = simTime;
    this.samples.push({ t: simTime, dmg: rounded });
    this.totalDamage += rounded;
    this.lastHit = rounded;
    if (rounded > this.peakHit) this.peakHit = rounded;
    if (combo > this.maxCombo) this.maxCombo = combo;
    this.prune(simTime);
  }

  public getLastHitTime(): number | null {
    return this.lastHitTime;
  }

  public getSnapshot(simTime: number, dummyMoving: boolean): TrainingStatsSnapshot {
    this.prune(simTime);
    let windowSum = 0;
    for (let i = this.head; i < this.samples.length; i++) {
      windowSum += this.samples[i].dmg;
    }
    let rollingDps = 0;
    if (windowSum > 0 && this.firstHitTime !== null) {
      const span = Math.max(
        1.0,
        Math.min(TRAINING_ROLLING_WINDOW_SEC, Math.max(0, simTime - this.firstHitTime)),
      );
      rollingDps = Math.round(windowSum / span);
    }
    const elapsedSec =
      this.firstHitTime === null
        ? 0
        : Math.max(0, Math.round((simTime - this.firstHitTime) * 10) / 10);

    return {
      rollingDps,
      totalDamage: Math.round(this.totalDamage),
      lastHit: this.lastHit,
      peakHit: this.peakHit,
      maxCombo: this.maxCombo,
      dummyMoving,
      elapsedSec,
    };
  }

  public reset(): void {
    this.samples = [];
    this.head = 0;
    this.totalDamage = 0;
    this.lastHit = 0;
    this.peakHit = 0;
    this.maxCombo = 0;
    this.firstHitTime = null;
    this.lastHitTime = null;
  }

  private prune(simTime: number): void {
    const cutoff = simTime - TRAINING_ROLLING_WINDOW_SEC;
    while (this.head < this.samples.length && this.samples[this.head].t < cutoff) {
      this.head++;
    }
    if (this.head > 64 && this.head * 2 >= this.samples.length) {
      this.samples = this.samples.slice(this.head);
      this.head = 0;
    }
  }
}

/**
 * Steps the unkillable training dummy:
 * - Rebounds HP to full if killed, below 20% HP, or untouched for 3.0s.
 * - Supports full Stagger Break & Execute testing without dying permanently.
 * - Runs a smooth figure-8 strafe when `moving` is enabled, or drifts home when idle.
 */
export function stepTrainingDummy(
  dummy: Actor,
  simTime: number,
  dt: number,
  moving: boolean,
  lastHitTime: number | null,
): { rebounded: boolean } {
  let rebounded = false;

  if (dummy.state === 'dead' || dummy.hp <= 0) {
    dummy.hp = dummy.maxHp;
    dummy.state = 'idle';
    dummy.stateTimer = 0;
    dummy.flashTimer = Math.max(dummy.flashTimer, 0.16);
    rebounded = true;
  } else if (dummy.hp < dummy.maxHp * 0.2) {
    dummy.hp = dummy.maxHp;
    dummy.flashTimer = Math.max(dummy.flashTimer, 0.14);
    rebounded = true;
  } else if (
    dummy.hp < dummy.maxHp &&
    lastHitTime !== null &&
    simTime - lastHitTime >= TRAINING_IDLE_RESET_SEC
  ) {
    dummy.hp = dummy.maxHp;
    if ((dummy.staggerBreakTimer ?? 0) <= 0 && (dummy.toughnessMax ?? 0) > 0) {
      dummy.toughness = dummy.toughnessMax;
    }
    dummy.flashTimer = Math.max(dummy.flashTimer, 0.12);
    rebounded = true;
  }

  // Keep dummy comfortably inside the training room playfield
  if (dummy.x < DUMMY_MIN_X) dummy.x = DUMMY_MIN_X;
  else if (dummy.x > DUMMY_MAX_X) dummy.x = DUMMY_MAX_X;
  if (dummy.y < DUMMY_MIN_Y) dummy.y = DUMMY_MIN_Y;
  else if (dummy.y > DUMMY_MAX_Y) dummy.y = DUMMY_MAX_Y;

  const canLocomote =
    dummy.z <= 1 &&
    dummy.state !== 'hitstun' &&
    dummy.state !== 'knockdown' &&
    dummy.freezeTimer <= 0 &&
    (dummy.staggerBreakTimer ?? 0) <= 0;

  if (!canLocomote) {
    return { rebounded };
  }

  if (moving) {
    const targetX = TRAINING_DUMMY_HOME_X + Math.sin(simTime * 1.15) * 195;
    const targetY = TRAINING_DUMMY_HOME_Y + Math.sin(simTime * 2.3) * 62;
    const dx = targetX - dummy.x;
    const dy = targetY - dummy.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 3) {
      const speed = Math.max(120, dummy.moveSpeedX);
      const step = Math.min(dist, speed * dt);
      const nx = dx / dist;
      const ny = dy / dist;
      dummy.x += nx * step;
      dummy.y += ny * step;
      dummy.vx = nx * speed;
      dummy.vy = ny * speed;
      if (Math.abs(dx) > 4) dummy.facing = dx >= 0 ? 1 : -1;
      dummy.walkPhase += dt * 7.5;
      dummy.state = 'walk';
    } else {
      dummy.vx = 0;
      dummy.vy = 0;
      dummy.state = 'idle';
    }
  } else {
    const idleLongEnough = lastHitTime === null || simTime - lastHitTime >= 1.8;
    const dx = TRAINING_DUMMY_HOME_X - dummy.x;
    const dy = TRAINING_DUMMY_HOME_Y - dummy.y;
    const dist = Math.hypot(dx, dy);
    if (idleLongEnough && dist > 14) {
      const step = Math.min(dist, 150 * dt);
      dummy.x += (dx / dist) * step;
      dummy.y += (dy / dist) * step;
      dummy.walkPhase += dt * 5;
      dummy.state = 'walk';
      dummy.facing = -1;
    } else {
      dummy.vx *= 0.78;
      dummy.vy *= 0.78;
      dummy.state = 'idle';
      dummy.facing = -1;
    }
  }

  return { rebounded };
}
