/**
 * Render quality switch shared by the renderer, VFX and the app loop.
 *
 * - `high`: full 1280×720 canvas, glow (shadowBlur), every particle and afterimage.
 * - `low`:  960×540 canvas (≈44% fewer pixels), no shadowBlur glow, half the particles
 *           and afterimages. Gameplay simulation is untouched, only drawing changes.
 * - `auto`: starts high and drops to low if the first seconds of combat run below ~45 FPS.
 */
export type QualitySetting = 'auto' | 'high' | 'low';

export const renderQuality = {
  low: false,
};

export const LOW_QUALITY_SCALE = 0.75;

export function setLowQuality(low: boolean): void {
  renderQuality.low = low;
}

/** Glow helper: returns 0 in low quality so mobile GPUs skip expensive blur passes. */
export function glow(px: number): number {
  return renderQuality.low ? 0 : px;
}

export const DEFAULT_WARMUP_SEC = 2.5;

export interface PerfMetrics {
  fps: number;
  avgFrameMs: number;
  p95FrameMs: number;
  samples: number;
  inWarmup: boolean;
  qualityLow: boolean;
}

const LIVE_RING_SIZE = 60;
const liveFrameDeltas = new Float64Array(LIVE_RING_SIZE);
const liveSortScratch = new Float64Array(LIVE_RING_SIZE);
let liveRingHead = 0;
let liveRingCount = 0;
let liveRingSum = 0;

/** Records a frame delta (in seconds) into the zero-alloc global live perf ring buffer. */
export function recordFrameDelta(dtSec: number): void {
  if (!(dtSec > 0) || dtSec > 0.25) return;
  if (liveRingCount === LIVE_RING_SIZE) {
    liveRingSum -= liveFrameDeltas[liveRingHead];
  } else {
    liveRingCount += 1;
  }
  liveFrameDeltas[liveRingHead] = dtSec;
  liveRingSum += dtSec;
  liveRingHead = (liveRingHead + 1) % LIVE_RING_SIZE;
}

export function resetLivePerfMetrics(): void {
  liveRingHead = 0;
  liveRingCount = 0;
  liveRingSum = 0;
}

/** Lightweight rolling FPS / frame-ms snapshot for optional Perf HUD overlay (~4Hz polling). */
export function getLivePerfMetrics(inWarmup = false): PerfMetrics {
  if (liveRingCount === 0) {
    return {
      fps: 60,
      avgFrameMs: 16.7,
      p95FrameMs: 16.7,
      samples: 0,
      inWarmup,
      qualityLow: renderQuality.low,
    };
  }
  const avgSec = liveRingSum / liveRingCount;
  const avgFrameMs = avgSec * 1000;
  const fps = avgSec > 0 ? 1 / avgSec : 60;

  // Copy active ring into fixed scratch buffer & sort small slice (<= 60 items) for p95
  for (let i = 0; i < liveRingCount; i++) {
    liveSortScratch[i] = liveFrameDeltas[i];
  }
  // In-place insertion sort on <= 60 floats (zero allocations)
  for (let i = 1; i < liveRingCount; i++) {
    const key = liveSortScratch[i];
    let j = i - 1;
    while (j >= 0 && liveSortScratch[j] > key) {
      liveSortScratch[j + 1] = liveSortScratch[j];
      j -= 1;
    }
    liveSortScratch[j + 1] = key;
  }
  const p95Idx = Math.min(liveRingCount - 1, Math.floor(liveRingCount * 0.95));
  const p95FrameMs = liveSortScratch[p95Idx] * 1000;

  return {
    fps: Math.round(fps),
    avgFrameMs: Math.round(avgFrameMs * 10) / 10,
    p95FrameMs: Math.round(p95FrameMs * 10) / 10,
    samples: liveRingCount,
    inWarmup,
    qualityLow: renderQuality.low,
  };
}

/**
 * Rolling FPS sampler used by `auto` quality. Feed it frame deltas while combat is
 * running; `shouldDowngrade()` turns true once enough slow frames were observed
 * after the warmup grace period (both `warmupFrames` and `warmupSec`).
 */
export class FpsSampler {
  private readonly ring: Float64Array;
  private head = 0;
  private count = 0;
  private sum = 0;
  private skippedWarmup = 0;
  private warmupElapsedSec = 0;
  private readonly windowSize: number;
  private readonly thresholdFps: number;
  private readonly warmupFrames: number;
  private warmupSec: number;

  constructor(windowSize = 150, thresholdFps = 45, warmupFrames = 0, warmupSec = 0) {
    this.windowSize = Math.max(1, windowSize);
    this.ring = new Float64Array(this.windowSize);
    this.thresholdFps = thresholdFps;
    this.warmupFrames = Math.max(0, warmupFrames);
    this.warmupSec = Math.max(0, warmupSec);
  }

  reset(overrideWarmupSec?: number): void {
    this.head = 0;
    this.count = 0;
    this.sum = 0;
    this.skippedWarmup = 0;
    this.warmupElapsedSec = 0;
    if (overrideWarmupSec !== undefined && Number.isFinite(overrideWarmupSec)) {
      this.warmupSec = Math.max(0, overrideWarmupSec);
    }
  }

  isInWarmup(): boolean {
    return this.skippedWarmup < this.warmupFrames || this.warmupElapsedSec < this.warmupSec;
  }

  push(dtSec: number): void {
    if (!(dtSec > 0) || dtSec > 0.25) return; // ignore tab switches / hitches
    recordFrameDelta(dtSec);
    if (this.isInWarmup()) {
      this.skippedWarmup += 1;
      this.warmupElapsedSec += dtSec;
      return;
    }
    if (this.count === this.windowSize) {
      this.sum -= this.ring[this.head];
    } else {
      this.count += 1;
    }
    this.ring[this.head] = dtSec;
    this.sum += dtSec;
    this.head = (this.head + 1) % this.windowSize;
  }

  averageFps(): number {
    if (this.count === 0) return 60;
    const avg = this.sum / this.count;
    return avg > 0 ? 1 / avg : 60;
  }

  averageFrameMs(): number {
    if (this.count === 0) return 16.7;
    return (this.sum / this.count) * 1000;
  }

  getMetrics(): PerfMetrics {
    return getLivePerfMetrics(this.isInWarmup());
  }

  shouldDowngrade(): boolean {
    if (this.isInWarmup()) return false;
    return this.count >= this.windowSize && this.averageFps() < this.thresholdFps;
  }
}

/**
 * Creates an appropriately tolerant FPS sampler with a 2.5s warmup grace period
 * so room-entry image decoding / JIT compilation never falsely downgrades quality.
 */
export function createFpsSampler(isDesktop: boolean): FpsSampler {
  return isDesktop
    ? new FpsSampler(360, 28, 120, DEFAULT_WARMUP_SEC)
    : new FpsSampler(240, 36, 60, DEFAULT_WARMUP_SEC);
}
