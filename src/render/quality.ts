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

/**
 * Rolling FPS sampler used by `auto` quality. Feed it frame deltas while combat is
 * running; `shouldDowngrade()` turns true once enough slow frames were observed.
 */
export class FpsSampler {
  private samples: number[] = [];
  private readonly windowSize: number;
  private readonly thresholdFps: number;

  constructor(windowSize = 150, thresholdFps = 45) {
    this.windowSize = windowSize;
    this.thresholdFps = thresholdFps;
  }

  reset(): void {
    this.samples = [];
  }

  push(dtSec: number): void {
    if (!(dtSec > 0) || dtSec > 0.25) return; // ignore tab switches / hitches
    this.samples.push(dtSec);
    if (this.samples.length > this.windowSize) this.samples.shift();
  }

  averageFps(): number {
    if (this.samples.length === 0) return 60;
    const avg = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
    return 1 / avg;
  }

  shouldDowngrade(): boolean {
    return this.samples.length >= this.windowSize && this.averageFps() < this.thresholdFps;
  }
}
