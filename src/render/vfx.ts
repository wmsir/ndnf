import type {
  AfterimageGhost,
  FloorDecal,
  FloatingText,
  Particle,
  TelegraphZone,
  VfxEvent,
  VoidRiftZone,
} from '../types.ts';
import { STAGE_H, STAGE_W } from '../data/constants.ts';
import { assets } from './assets.ts';
import { renderQuality } from './quality.ts';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

const ARC_STEPS = 16;
const arcOuterX = new Float32Array(ARC_STEPS + 1);
const arcOuterY = new Float32Array(ARC_STEPS + 1);
const arcInnerX = new Float32Array(ARC_STEPS + 1);
const arcInnerY = new Float32Array(ARC_STEPS + 1);
const lightningFallbackPts: [
  { x: number; y: number; z: number },
  { x: number; y: number; z: number },
] = [
  { x: 0, y: 0, z: 0 },
  { x: 0, y: 0, z: 0 },
];
const MAX_PLACED_TEXTS = 64;
const floatingPlacedX = new Float32Array(MAX_PLACED_TEXTS);
const floatingPlacedY = new Float32Array(MAX_PLACED_TEXTS);

/**
 * Draws a tapered crescent ribbon (thick mid-sweep, razor-sharp entry and tip)
 * using pre-allocated Float32Array scratch buffers (zero per-frame GC allocations).
 */
function drawTaperedArcRibbon(
  ctx: CanvasRenderingContext2D,
  radius: number,
  maxThickness: number,
  startAng: number,
  endAng: number,
  outerColor: string,
  coreColor: string,
  reverse = false,
): void {
  const steps = ARC_STEPS;
  const span = endAng - startAng;

  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const t = reverse ? 1 - u : u;
    const ang = startAng + span * t;
    const profile = Math.sin(u * Math.PI);
    const halfW = maxThickness * (0.12 + 0.88 * Math.pow(profile, 0.72));
    const rOut = radius + halfW * 0.55;
    const rIn = Math.max(4, radius - halfW * 0.55);
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    arcOuterX[i] = ca * rOut;
    arcOuterY[i] = sa * rOut;
    arcInnerX[i] = ca * rIn;
    arcInnerY[i] = sa * rIn;
  }

  ctx.fillStyle = outerColor;
  ctx.beginPath();
  ctx.moveTo(arcOuterX[0], arcOuterY[0]);
  for (let i = 1; i <= steps; i++) ctx.lineTo(arcOuterX[i], arcOuterY[i]);
  for (let i = steps; i >= 0; i--) ctx.lineTo(arcInnerX[i], arcInnerY[i]);
  ctx.closePath();
  ctx.fill();

  // Bright core spine
  ctx.strokeStyle = coreColor;
  ctx.lineWidth = Math.max(1.8, maxThickness * 0.24);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 1; i < steps; i++) {
    const u = i / steps;
    const t = reverse ? 1 - u : u;
    const ang = startAng + span * t;
    const px = Math.cos(ang) * radius;
    const py = Math.sin(ang) * radius;
    if (i === 1) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  // White-hot outer cutting edge gleam & tapered blade-tip sparks (zero shadowBlur, zero allocs)
  if (!renderQuality.low) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.4, maxThickness * 0.13);
    ctx.beginPath();
    for (let i = 2; i <= steps - 1; i++) {
      if (i === 2) ctx.moveTo(arcOuterX[i], arcOuterY[i]);
      else ctx.lineTo(arcOuterX[i], arcOuterY[i]);
    }
    ctx.stroke();

    // 3 tapered sparks flying tangentially off the blade tip
    const tipX = arcOuterX[steps - 1];
    const tipY = arcOuterY[steps - 1];
    const tipAng = reverse ? startAng : endAng;
    const tanAng = tipAng + (reverse ? -Math.PI * 0.5 : Math.PI * 0.5);
    const sparkLen = Math.max(14, maxThickness * 0.95);
    ctx.lineWidth = Math.max(1.5, maxThickness * 0.1);
    for (let k = -1; k <= 1; k++) {
      const a = tanAng + k * 0.24;
      const len = sparkLen * (k === 0 ? 1.15 : 0.72);
      ctx.strokeStyle = k === 0 ? '#ffffff' : outerColor;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX + Math.cos(a) * len, tipY + Math.sin(a) * len);
      ctx.stroke();
    }
  }
}

export function renderFloorDecals(
  ctx: CanvasRenderingContext2D,
  decals: readonly FloorDecal[],
  camX: number
): void {
  for (let i = 0; i < decals.length; i++) {
    const d = decals[i];
    const sx = d.x - camX;
    if (sx < -d.radius - 16 || sx > STAGE_W + d.radius + 16) continue;
    const lifeRatio = 1 - clamp01(d.age / Math.max(0.01, d.maxAge));
    const sy = d.y;

    ctx.save();
    ctx.globalAlpha = d.alpha * lifeRatio;
    ctx.translate(sx, sy);
    ctx.scale(1, 0.45);

    if (d.kind === 'blood') {
      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, d.radius);
      grad.addColorStop(0, d.color);
      grad.addColorStop(0.7, 'rgba(110, 10, 24, 0.72)');
      grad.addColorStop(1, 'rgba(80, 5, 16, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, d.radius, 0, Math.PI * 2);
      ctx.fill();
    } else if (d.kind === 'frost') {
      ctx.fillStyle = 'rgba(140, 233, 255, 0.34)';
      ctx.strokeStyle = 'rgba(210, 248, 255, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const ang = (k * Math.PI) / 3;
        const r = k % 2 === 0 ? d.radius : d.radius * 0.72;
        const px = Math.cos(ang) * r;
        const py = Math.sin(ang) * r;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (d.kind === 'void_crack') {
      ctx.strokeStyle = d.color || '#b46bff';
      ctx.lineWidth = 2.5;
      for (let b = 0; b < 4; b++) {
        const a = (b * Math.PI) / 2 + 0.3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * d.radius * 0.55, Math.sin(a) * d.radius * 0.55);
        ctx.lineTo(Math.cos(a + 0.25) * d.radius, Math.sin(a + 0.25) * d.radius);
        ctx.stroke();
      }
    } else {
      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, d.radius);
      grad.addColorStop(0, 'rgba(15, 12, 18, 0.8)');
      grad.addColorStop(0.65, d.color || 'rgba(60, 42, 30, 0.45)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, d.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

export function renderTelegraphs(
  ctx: CanvasRenderingContext2D,
  zones: readonly TelegraphZone[],
  camX: number,
  colorblindMode = false,
): void {
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    // z.timer counts down from z.duration -> 0, so fillRatio expands outward 0 -> 1 until detonation
    const fillRatio = clamp01(1 - z.timer / Math.max(0.01, z.duration));
    const dodgeWindow = z.timer > 0 && z.timer <= 0.45;
    const sx = z.x - camX;
    const sy = z.y;

    ctx.save();
    ctx.translate(sx, sy);

    if (z.kind === 'circle') {
      ctx.scale(1, 0.48);
      if (colorblindMode) ctx.setLineDash([10, 6]);
      ctx.fillStyle = colorblindMode ? 'rgba(255, 200, 32, 0.18)' : 'rgba(255, 42, 72, 0.14)';
      ctx.strokeStyle = colorblindMode
        ? dodgeWindow
          ? '#ffffff'
          : '#ffcf24'
        : dodgeWindow
          ? '#ffe07d'
          : z.color || '#ff425e';
      ctx.lineWidth = dodgeWindow ? 3.8 : 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, z.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const fillR = z.radius * fillRatio;
      ctx.fillStyle = colorblindMode
        ? dodgeWindow
          ? 'rgba(255, 232, 92, 0.48)'
          : 'rgba(255, 190, 40, 0.34)'
        : dodgeWindow
          ? 'rgba(255, 118, 72, 0.42)'
          : 'rgba(255, 58, 86, 0.30)';
      ctx.beginPath();
      ctx.arc(0, 0, fillR, 0, Math.PI * 2);
      ctx.fill();

      if (fillR > 4) {
        ctx.strokeStyle = dodgeWindow ? '#ffffff' : 'rgba(255, 192, 160, 0.85)';
        ctx.lineWidth = dodgeWindow ? 2.6 : 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, fillR, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (colorblindMode) {
        ctx.setLineDash([]);
        ctx.scale(1, 1 / 0.48);
        ctx.font = '900 18px Inter, "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,0.9)';
        ctx.strokeText('⚠', 0, -4);
        ctx.fillStyle = dodgeWindow ? '#ffffff' : '#ffe04a';
        ctx.fillText('⚠', 0, -4);
      }
    } else {
      const hw = z.width * 0.5;
      const hh = z.height * 0.5;
      ctx.fillStyle = 'rgba(255, 42, 72, 0.16)';
      ctx.strokeStyle = dodgeWindow ? '#ffe07d' : z.color || '#ff425e';
      ctx.lineWidth = dodgeWindow ? 3 : 2;
      ctx.fillRect(-hw, -hh, z.width, z.height);
      ctx.strokeRect(-hw, -hh, z.width, z.height);

      const fillW = z.width * fillRatio;
      ctx.fillStyle = dodgeWindow ? 'rgba(255, 118, 72, 0.44)' : 'rgba(255, 58, 86, 0.34)';
      ctx.fillRect(-hw, -hh, fillW, z.height);

      if (fillW > 3) {
        ctx.fillStyle = dodgeWindow ? '#ffffff' : 'rgba(255, 206, 170, 0.85)';
        ctx.fillRect(-hw + fillW - 3, -hh, 3, z.height);
      }
    }

    ctx.restore();
  }
}

export function renderVoidRifts(
  ctx: CanvasRenderingContext2D,
  rifts: readonly VoidRiftZone[],
  camX: number,
  simTime: number
): void {
  for (let i = 0; i < rifts.length; i++) {
    const r = rifts[i];
    const sx = r.x - camX;
    const sy = r.y;
    const fade = Math.min(1, r.timer * 3, (r.duration - r.timer) * 3 + 0.25);

    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(1, 0.48);
    ctx.globalAlpha = clamp01(fade);

    ctx.globalCompositeOperation = 'lighter';
    const grad = ctx.createRadialGradient(0, 0, 6, 0, 0, r.radius);
    grad.addColorStop(0, 'rgba(20, 4, 40, 0.95)');
    grad.addColorStop(0.45, 'rgba(130, 52, 235, 0.65)');
    grad.addColorStop(0.82, 'rgba(180, 107, 255, 0.32)');
    grad.addColorStop(1, 'rgba(180, 107, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r.radius, 0, Math.PI * 2);
    ctx.fill();

    // Orbiting void rings
    ctx.strokeStyle = '#d39bff';
    ctx.lineWidth = 2.5;
    for (let ring = 0; ring < 2; ring++) {
      const rot = simTime * (ring === 0 ? 3.2 : -2.4) + ring * 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, r.radius * (0.42 + ring * 0.28), rot, rot + Math.PI * 1.35);
      ctx.stroke();
    }

    ctx.restore();
  }
}

export function renderAfterimages(
  ctx: CanvasRenderingContext2D,
  ghosts: readonly AfterimageGhost[],
  camX: number
): void {
  const step = renderQuality.low ? 2 : 1;
  for (let i = 0; i < ghosts.length; i += step) {
    const g = ghosts[i];
    const sx = g.x - camX;
    if (sx < -180 || sx > STAGE_W + 180) continue;
    const asset = assets.get(g.spriteKey);
    if (!asset) continue;
    const t = clamp01(g.age / Math.max(0.01, g.maxAge));
    const alpha = g.alpha * (1 - t);
    if (alpha <= 0.02) continue;

    const targetH = asset.meta.targetHeight ?? 176;
    const scale = targetH / asset.img.naturalHeight;
    const drawW = asset.img.naturalWidth * scale;
    const drawH = asset.img.naturalHeight * scale;
    const ax = asset.meta.anchorX ?? 0.5;
    const ay = asset.meta.anchorY ?? 0.96;

    ctx.save();
    ctx.translate(sx, g.y - g.z + (g.bobY ?? 0));
    if (g.tiltRad) ctx.rotate(g.tiltRad);
    if (g.skewX) ctx.transform(1, 0, g.skewX, 1, 0, 0);
    ctx.scale(g.facing * (g.scaleX ?? 1), g.scaleY ?? 1);
    ctx.globalCompositeOperation = 'lighter';
    // Fast additive afterimage pass (avoids costly per-sprite software shadowBlur buffer)
    if (!renderQuality.low) {
      ctx.globalAlpha = alpha * 0.24;
      ctx.drawImage(asset.img, -drawW * ax - 3, -drawH * ay, drawW, drawH);
    }
    ctx.globalAlpha = alpha * 0.64;
    ctx.drawImage(asset.img, -drawW * ax, -drawH * ay, drawW, drawH);
    ctx.restore();
  }
}

export function renderVfxEvents(
  ctx: CanvasRenderingContext2D,
  events: readonly VfxEvent[],
  camX: number,
  simTime: number,
  reduceFlash = false,
): void {
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const sx = ev.x - camX;
    if (
      ev.kind !== 'chain_lightning' &&
      ev.kind !== 'arcane_beam' &&
      ev.kind !== 'laser_beam' &&
      ev.kind !== 'awakening_meteor'
    ) {
      const margin = (ev.radius ?? 180) + 140;
      if (sx < -margin || sx > STAGE_W + margin) continue;
    }
    const p = clamp01(ev.age / Math.max(0.01, ev.duration));
    const fade = 1 - p;
    const sy = ev.y - ev.z;

    ctx.save();

    if (ev.kind === 'footstep') {
      ctx.globalAlpha = fade * 0.45;
      ctx.fillStyle = ev.color || 'rgba(215, 200, 175, 0.6)';
      ctx.beginPath();
      ctx.ellipse(sx, ev.y, 12 + p * 16, 5 + p * 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      continue;
    }

    if (ev.kind === 'jump_dust' || ev.kind === 'land_dust') {
      const r = (ev.radius ?? 46) * (0.38 + p * 0.85);
      ctx.globalAlpha = fade * 0.58;
      ctx.strokeStyle = ev.color || 'rgba(220, 205, 180, 0.72)';
      ctx.lineWidth = (ev.kind === 'land_dust' ? 4 : 2.8) * fade;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y, r, r * 0.36, 0, 0, Math.PI * 2);
      ctx.stroke();

      for (let k = -1; k <= 1; k++) {
        const px = sx + k * r * (0.55 + p * 0.25);
        const py = ev.y - p * (ev.kind === 'land_dust' ? 16 : 22) + Math.abs(k) * 4;
        ctx.fillStyle = 'rgba(215, 200, 175, 0.45)';
        ctx.beginPath();
        ctx.arc(px, py, (7 - Math.abs(k) * 1.5) * (0.7 + fade * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      continue;
    }

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade;

    if (ev.kind === 'hit_spark') {
      const sc = ev.scale ?? 1;
      const r = (ev.radius ?? 58) * sc * (0.45 + p * 0.8);
      const col = ev.color || '#ffd84c';
      const heavy = (ev.variant ?? 1) >= 2;
      const crit = (ev.variant ?? 1) >= 3;
      const f = ev.facing ?? 1;

      ctx.translate(sx, sy);
      // Directional velocity-stretched impact ring (angled along strike vector)
      const impactTilt = f < 0 ? -0.26 : 0.26;
      ctx.strokeStyle = col;
      ctx.lineWidth = (crit ? 4.5 : heavy ? 3.5 : 2.6) * fade;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.72, r * (heavy ? 0.56 : 0.65), impactTilt, 0, Math.PI * 2);
      ctx.stroke();

      if (heavy) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = (crit ? 2.8 : 1.8) * fade;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * (crit ? 0.96 : 0.82), r * (crit ? 0.52 : 0.42), impactTilt, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Crisp anime slash cross flash + angled cleave streak for heavy/crit hits
      const crossLen = r * (crit ? 1.32 : heavy ? 1.08 : 0.86);
      const rot = (ev.id % 5) * 0.28 + (f < 0 ? 0.4 : 0);
      ctx.rotate(rot);
      for (let arm = 0; arm < (heavy ? 2 : 1); arm++) {
        const len = arm === 0 ? crossLen : crossLen * 0.74;
        const w = (crit ? 6.8 : heavy ? 5.2 : 3.8) * fade;
        ctx.fillStyle = arm === 0 ? '#ffffff' : col;
        ctx.beginPath();
        ctx.moveTo(-len, 0);
        ctx.lineTo(0, -w);
        ctx.lineTo(len, 0);
        ctx.lineTo(0, w);
        ctx.closePath();
        ctx.fill();
        ctx.rotate(Math.PI * 0.48);
      }

      // Directional ember needles flying along hit direction
      const rays = crit ? 7 : heavy ? 6 : 4;
      for (let k = 0; k < rays; k++) {
        const ang = (k / rays - 0.5) * 1.65 + (f < 0 ? Math.PI : 0);
        const r1 = r * (0.35 + p * 0.45);
        const r2 = r * (0.85 + p * 0.65);
        ctx.strokeStyle = k % 2 === 0 ? '#ffffff' : col;
        ctx.lineWidth = (crit ? 2.6 : 2.1) * fade;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
        ctx.lineTo(Math.cos(ang) * r2, Math.sin(ang) * r2);
        ctx.stroke();
      }
    } else if (ev.kind === 'cast_burst') {
      const r = (ev.radius ?? 36) * (0.45 + p * 0.72);
      const col = ev.color || '#b46bff';
      const isFinisher = (ev.variant ?? 1) >= 4;
      ctx.translate(sx, sy);
      ctx.rotate(simTime * 5.2);
      ctx.strokeStyle = col;
      ctx.lineWidth = (isFinisher ? 4 : 2.8) * fade;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.45, r, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 * fade;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.28, r * 0.65, 0, 0, Math.PI * 2);
      ctx.stroke();
      const sLen = r * (isFinisher ? 1.45 : 1.05);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-sLen, 0);
      ctx.lineTo(0, -4 * fade);
      ctx.lineTo(sLen, 0);
      ctx.lineTo(0, 4 * fade);
      ctx.closePath();
      ctx.fill();
    } else if (ev.kind === 'evade_burst') {
      const r = (ev.radius ?? 56) * (0.45 + p * 0.75);
      const facing = ev.facing ?? 1;
      ctx.strokeStyle = ev.color || '#8ce9ff';
      ctx.lineWidth = 4 * fade;
      ctx.beginPath();
      ctx.ellipse(sx, sy, r * 0.5, r * 0.9, 0, 0, Math.PI * 2);
      ctx.stroke();
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        ctx.moveTo(sx, sy + k * 14);
        ctx.lineTo(sx - facing * (34 + p * 54), sy + k * 14);
        ctx.stroke();
      }
    } else if (ev.kind === 'slash') {
      const spriteAsset = ev.spriteKey ? assets.get(ev.spriteKey) : undefined;
      const sc = ev.scale ?? 1;
      const ang = ev.angle ?? 0;
      const variant = ev.variant ?? 1;
      const reverse = variant === 2;
      const radius = (ev.radius ?? 95) * sc * (0.82 + p * 0.34);
      const sweepGrow = Math.min(1, 0.42 + p * 1.45);
      // Distinct per-step arc silhouettes: N1 downward cut, N2 upward rip, N3 rising hop crescent, N4 heavy arc
      const arcStart = (variant === 1 ? -1.12 : variant === 2 ? -0.92 : variant === 3 ? -1.2 : -1.15) * sweepGrow;
      const arcEnd = (variant === 1 ? 0.94 : variant === 2 ? 1.15 : variant === 3 ? 1.2 : 1.15) * sweepGrow;
      if (spriteAsset) {
        const w = (ev.radius ?? 140) * 1.45 * sc;
        const h = w * (spriteAsset.img.naturalHeight / Math.max(1, spriteAsset.img.naturalWidth));
        ctx.save();
        ctx.translate(sx, sy - 64);
        ctx.scale(ev.facing ?? 1, reverse ? -1 : 1);
        ctx.rotate(ang);
        ctx.drawImage(spriteAsset.img, -w * 0.4, -h * 0.5, w, h);
        ctx.restore();
      }
      ctx.save();
      ctx.translate(sx, sy - 66);
      ctx.scale(ev.facing ?? 1, 1);
      ctx.rotate(ang);
      drawTaperedArcRibbon(
        ctx,
        radius,
        (variant >= 3 ? 25 : 22) * sc * (0.35 + 0.65 * fade),
        arcStart,
        arcEnd,
        ev.color || '#ff5268',
        '#ffffff',
        reverse,
      );

      if (sc > 1.15 || variant >= 3) {
        ctx.strokeStyle = ev.color || '#ff5268';
        ctx.lineWidth = 3 * fade;
        ctx.beginPath();
        ctx.arc(0, 0, radius * (1.14 + p * 0.22), arcStart * 0.72, arcEnd * 0.72);
        ctx.stroke();
      }
      ctx.restore();
    } else if (ev.kind === 'thrust') {
      const reach = (ev.radius ?? 120) * (1.1 + p * 0.78);
      const facing = ev.facing ?? 1;
      const pitch =
        (ev.variant ?? 1) === 2 ? -0.11 : (ev.variant ?? 1) === 3 ? 0.11 : 0;
      ctx.translate(sx - facing * 28, sy - 58);
      ctx.scale(facing, 1);
      ctx.rotate(pitch);

      const g = ctx.createLinearGradient(0, 0, reach, 0);
      g.addColorStop(0, 'rgba(140, 233, 255, 0.08)');
      g.addColorStop(0.55, ev.color || '#8ce9ff');
      g.addColorStop(1, '#ffffff');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -16 * fade);
      ctx.lineTo(reach, 0);
      ctx.lineTo(0, 16 * fade);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(reach * 0.22, -5 * fade);
      ctx.lineTo(reach * 1.04, 0);
      ctx.lineTo(reach * 0.22, 5 * fade);
      ctx.closePath();
      ctx.fill();

      // Three staggered sonic shock rings along the lance path
      ctx.strokeStyle = '#d4f7ff';
      ctx.lineWidth = 2.6 * fade;
      for (let r = 0; r < 3; r++) {
        const rx = reach * (0.28 + r * 0.26);
        ctx.beginPath();
        ctx.ellipse(rx, 0, 7 + p * 6, 18 + r * 6, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (ev.kind === 'ground_slam') {
      const r = (ev.radius ?? 125) * (0.35 + p * 0.9);
      const col = ev.color || '#ff3b56';
      // Shockwave ellipse & radial ground fractures
      ctx.strokeStyle = col;
      ctx.lineWidth = 6 * fade;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y - 6, r, r * 0.44, 0, 0, Math.PI * 2);
      ctx.stroke();

      const colH = 190 * (0.4 + p * 0.75);
      const colGrad = ctx.createLinearGradient(0, ev.y, 0, ev.y - colH);
      colGrad.addColorStop(0, col);
      colGrad.addColorStop(0.6, 'rgba(255, 168, 92, 0.55)');
      colGrad.addColorStop(1, 'rgba(255, 60, 86, 0)');
      ctx.fillStyle = colGrad;
      ctx.beginPath();
      ctx.moveTo(sx - r * 0.48, ev.y);
      ctx.lineTo(sx - r * 0.16, ev.y - colH);
      ctx.lineTo(sx + r * 0.16, ev.y - colH);
      ctx.lineTo(sx + r * 0.48, ev.y);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#ffe5b0';
      ctx.lineWidth = 3 * fade;
      for (let k = 0; k < 6; k++) {
        const ang = (k * Math.PI) / 3 + 0.2;
        ctx.beginPath();
        ctx.moveTo(sx, ev.y - 6);
        ctx.lineTo(sx + Math.cos(ang) * r * 0.95, ev.y - 6 + Math.sin(ang) * r * 0.42);
        ctx.stroke();
      }
    } else if (ev.kind === 'vortex_slash') {
      const r = (ev.radius ?? 135) * (1.05 - p * 0.45);
      const dir = ev.facing ?? 1;
      for (let arm = 0; arm < 3; arm++) {
        const baseA = simTime * 11 * dir + (arm * Math.PI * 2) / 3;
        ctx.strokeStyle = arm === 0 ? '#ffffff' : ev.color || '#ff3b56';
        ctx.lineWidth = (arm === 0 ? 4 : 7) * fade;
        ctx.beginPath();
        ctx.ellipse(sx, sy - 46, r, r * 0.52, baseA * 0.25, baseA, baseA + Math.PI * 0.85);
        ctx.stroke();
      }
      if ((ev.variant ?? 1) >= 2) {
        ctx.strokeStyle = '#ff6b81';
        ctx.lineWidth = 7 * fade;
        ctx.beginPath();
        ctx.moveTo(sx - r * 0.7, sy - 95);
        ctx.lineTo(sx + r * 0.7, sy - 5);
        ctx.moveTo(sx - r * 0.7, sy - 5);
        ctx.lineTo(sx + r * 0.7, sy - 95);
        ctx.stroke();
      }
    } else if (ev.kind === 'blood_eruption') {
      const maxR = ev.radius ?? 130;
      const r = maxR * (0.35 + p * 0.75);
      for (let k = -2; k <= 2; k++) {
        const px = sx + k * (maxR * 0.34);
        const h = (150 - Math.abs(k) * 18) * (0.4 + p * 0.7);
        const g = ctx.createLinearGradient(0, ev.y, 0, ev.y - h);
        g.addColorStop(0, '#ff2d4c');
        g.addColorStop(0.5, '#ff7d6b');
        g.addColorStop(1, 'rgba(255, 45, 76, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(px - 10, ev.y - h, 20, h);
      }
      ctx.strokeStyle = '#ff6b81';
      ctx.lineWidth = 4.5 * fade;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y - 6, r, r * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (ev.kind === 'cross_slash') {
      const v = (ev.variant ?? 1) % 3;
      const r = (ev.radius ?? 130) * (0.85 + p * 0.42);
      const facing = ev.facing ?? 1;
      ctx.translate(sx, sy - 64);
      ctx.scale(facing, 1);
      if (v === 1) ctx.rotate(-0.65);
      else if (v === 2) ctx.rotate(0.65);

      ctx.strokeStyle = ev.color || '#ff3b56';
      ctx.lineWidth = (v === 0 ? 15 : 11) * fade;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, r * (v === 0 ? 1.18 : 1), -1.1, 1.1);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4 * fade;
      ctx.beginPath();
      ctx.arc(6, 0, r * (v === 0 ? 1.12 : 0.94), -0.9, 0.9);
      ctx.stroke();
    } else if (ev.kind === 'rising_dragon') {
      const facing = ev.facing ?? 1;
      const r = (ev.radius ?? 95) * (0.65 + p * 0.45);
      const topZ = 210 * p + 45;
      ctx.strokeStyle = ev.color || '#4fd2ff';
      ctx.lineWidth = 6 * fade;
      for (let h = 0; h < 2; h++) {
        ctx.beginPath();
        for (let s = 0; s <= 12; s++) {
          const t = s / 12;
          const a = t * Math.PI * 3.2 + h * Math.PI + p * 6;
          const hx = sx + facing * t * 40 + Math.cos(a) * r * (0.55 * (1 - t * 0.35));
          const hy = sy - 20 - t * topZ + Math.sin(a) * 14;
          if (s === 0) ctx.moveTo(hx, hy);
          else ctx.lineTo(hx, hy);
        }
        ctx.strokeStyle = h === 0 ? '#4fd2ff' : '#ffe596';
        ctx.stroke();
      }
    } else if (ev.kind === 'iaido_flash') {
      const reach = (ev.radius ?? 165) * 1.95;
      const facing = ev.facing ?? 1;
      ctx.translate(sx - facing * 40, sy - 64);
      ctx.scale(facing, 1);

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 9 * fade;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.lineTo(reach, -10);
      ctx.stroke();

      ctx.strokeStyle = ev.color || '#4fd2ff';
      ctx.lineWidth = 18 * fade;
      ctx.globalAlpha = fade * 0.55;
      ctx.stroke();

      ctx.globalAlpha = fade;
      ctx.lineWidth = 4 * fade;
      for (let k = -1; k <= 1; k += 2) {
        ctx.beginPath();
        ctx.arc(reach * 0.55, 0, reach * 0.42, k * 0.35 - 0.55, k * 0.35 + 0.55);
        ctx.stroke();
      }
    } else if (ev.kind === 'thunder_pierce') {
      const facing = ev.facing ?? 1;
      const len = (ev.radius ?? 110) * 1.9;
      ctx.translate(sx, sy - 60);
      ctx.scale(facing, 1);
      ctx.strokeStyle = '#73e5ff';
      ctx.lineWidth = 5 * fade;
      for (let b = -1; b <= 1; b++) {
        ctx.beginPath();
        ctx.moveTo(-len * 0.45, b * 14);
        for (let s = 1; s <= 5; s++) {
          const t = s / 5;
          const jitter = Math.sin(simTime * 50 + s * 11 + b * 5) * 14;
          ctx.lineTo(-len * 0.45 + len * t, b * 10 + jitter);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3 * fade;
      ctx.beginPath();
      ctx.moveTo(-len * 0.4, 0);
      ctx.lineTo(len * 0.65, 0);
      ctx.stroke();
    } else if (ev.kind === 'phantom_flurry') {
      const r = (ev.radius ?? 125) * (0.7 + p * 0.35);
      const seed = (ev.variant ?? 1) * 1.7;
      for (let k = 0; k < 4; k++) {
        const a = seed + k * 0.85;
        const ox = Math.cos(a * 2.1) * 32;
        const oy = Math.sin(a * 1.7) * 20;
        ctx.strokeStyle = k % 2 === 0 ? '#ffffff' : ev.color || '#4fd2ff';
        ctx.lineWidth = (k % 2 === 0 ? 3.2 : 6.5) * fade;
        ctx.beginPath();
        ctx.moveTo(sx + ox - Math.cos(a) * r, sy - 64 + oy - Math.sin(a) * r * 0.65);
        ctx.lineTo(sx + ox + Math.cos(a) * r, sy - 64 + oy + Math.sin(a) * r * 0.65);
        ctx.stroke();
      }
    } else if (ev.kind === 'ice_bloom') {
      const r = (ev.radius ?? 140) * (0.4 + p * 0.72);
      // Ground 6-point frost rune circle
      ctx.save();
      ctx.translate(sx, ev.y - 6);
      ctx.scale(1, 0.45);
      ctx.rotate(simTime * 2.2);
      ctx.strokeStyle = '#8ce9ff';
      ctx.lineWidth = 3 * fade;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.lineTo(Math.cos(a + Math.PI * 2 / 3) * r, Math.sin(a + Math.PI * 2 / 3) * r);
        ctx.stroke();
      }
      ctx.restore();

      // Erupting jagged ice crystals
      ctx.fillStyle = 'rgba(165, 240, 255, 0.55)';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2 * fade;
      for (let k = -2; k <= 2; k++) {
        const px = sx + k * (r * 0.35);
        const h = (115 - Math.abs(k) * 16) * (0.45 + p * 0.7);
        ctx.beginPath();
        ctx.moveTo(px - 11, ev.y - 4);
        ctx.lineTo(px + k * 5, ev.y - h);
        ctx.lineTo(px + 11, ev.y - 4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (ev.kind === 'sky_thunder') {
      const r = (ev.radius ?? 130) * (0.35 + p * 0.8);
      for (let b = -1; b <= 1; b++) {
        const topX = sx + b * 36;
        const botX = sx + b * 22;
        ctx.beginPath();
        ctx.moveTo(topX, 0);
        for (let s = 1; s <= 6; s++) {
          const t = s / 6;
          const j = Math.sin(simTime * 55 + s * 13 + b * 9) * 20;
          ctx.lineTo(topX + (botX - topX) * t + j, ev.y * t);
        }
        // Double-stroke additive electric glow (avoids costly full-canvas shadowBlur)
        if (!renderQuality.low) {
          ctx.strokeStyle = '#4fd2ff';
          ctx.globalAlpha = fade * 0.34;
          ctx.lineWidth = (b === 0 ? 15 : 9) * fade;
          ctx.stroke();
          ctx.globalAlpha = fade;
        }
        ctx.strokeStyle = b === 0 ? '#ffffff' : '#57d8ff';
        ctx.lineWidth = (b === 0 ? 6 : 3.5) * fade;
        ctx.stroke();
      }
      ctx.strokeStyle = '#9beaff';
      ctx.lineWidth = 4 * fade;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y - 6, r, r * 0.44, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (ev.kind === 'void_singularity') {
      const r = (ev.radius ?? 150) * (1.08 - p * 0.38);
      const grad = ctx.createRadialGradient(sx, sy - 38, 6, sx, sy - 38, r);
      grad.addColorStop(0, 'rgba(18, 4, 36, 0.95)');
      grad.addColorStop(0.42, 'rgba(148, 68, 255, 0.75)');
      grad.addColorStop(1, 'rgba(180, 107, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(sx, sy - 38, r, r * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#e2b8ff';
      ctx.lineWidth = 3 * fade;
      for (let arm = 0; arm < 3; arm++) {
        const a = -simTime * 8 + (arm * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.ellipse(sx, sy - 38, r * 0.78, r * 0.45, a * 0.2, a, a + Math.PI * 0.9);
        ctx.stroke();
      }
    } else if (ev.kind === 'arcane_beam') {
      const facing = ev.facing ?? 1;
      const len = 430;
      const beamH = 34 * fade;
      ctx.translate(sx - facing * 80, sy - 68);
      ctx.scale(facing, 1);

      const g = ctx.createLinearGradient(0, 0, len, 0);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.55, '#c97dff');
      g.addColorStop(1, 'rgba(180, 107, 255, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, -beamH, len, beamH * 2);

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, -beamH * 0.35, len * 0.92, beamH * 0.7);

      ctx.strokeStyle = '#f1d4ff';
      ctx.lineWidth = 3 * fade;
      for (let r = 0; r < 3; r++) {
        ctx.beginPath();
        ctx.ellipse(30 + r * 120, 0, 14, beamH * (1.25 - r * 0.15), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (ev.kind === 'frost_whirlwind') {
      const r = (ev.radius ?? 140) * (0.78 + p * 0.3);
      for (let ring = 0; ring < 3; ring++) {
        const spin = simTime * (ring % 2 === 0 ? 12 : -10) + ring * 2.1;
        ctx.strokeStyle = ring === 1 ? '#ffffff' : '#8ce9ff';
        ctx.lineWidth = (ring === 1 ? 5 : 8) * fade;
        ctx.beginPath();
        ctx.ellipse(sx, sy - 50 + ring * 10, r * (0.72 + ring * 0.14), r * 0.38, 0, spin, spin + Math.PI * 1.25);
        ctx.stroke();
      }
    } else if (ev.kind === 'glacier_fissure') {
      const spireScale = 0.78 + Math.min(4, Math.max(0, (ev.variant ?? 1) - 1)) * 0.13;
      const h = 158 * spireScale * Math.sin(Math.min(1, p * 1.4) * Math.PI * 0.5);
      const w = 36 * spireScale;
      ctx.fillStyle = 'rgba(140, 233, 255, 0.72)';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5 * fade;
      ctx.beginPath();
      ctx.moveTo(sx - w, ev.y);
      ctx.lineTo(sx - w * 0.45, ev.y - h * 0.72);
      ctx.lineTo(sx, ev.y - h);
      ctx.lineTo(sx + w * 0.55, ev.y - h * 0.68);
      ctx.lineTo(sx + w, ev.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#bff4ff';
      ctx.lineWidth = 3 * fade;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y, w * 1.6 * (0.5 + p * 0.6), w * 0.65, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (ev.kind === 'awakening_blood') {
      const r = (ev.radius ?? 260) * (0.4 + p * 0.8);
      // Giant Crimson Blood Moon + sweeping shock rings
      const moonGrad = ctx.createRadialGradient(sx, 180, 12, sx, 180, 145);
      moonGrad.addColorStop(0, '#ffe3e8');
      moonGrad.addColorStop(0.4, 'rgba(255, 48, 76, 0.82)');
      moonGrad.addColorStop(1, 'rgba(160, 0, 28, 0)');
      ctx.fillStyle = moonGrad;
      ctx.beginPath();
      ctx.arc(sx, 180, 145, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#ff425e';
      ctx.lineWidth = 10 * fade;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y - 10, r, r * 0.46, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (ev.kind === 'awakening_sword') {
      const r = (ev.radius ?? 260) * (0.35 + p * 0.85);
      for (let k = 0; k < 10; k++) {
        const a = (k * Math.PI) / 5 + p * 2.2;
        const px = sx + Math.cos(a) * r * (0.95 - p * 0.45);
        const py = sy - 70 + Math.sin(a) * r * 0.45;
        ctx.strokeStyle = k % 2 === 0 ? '#ffffff' : '#4fd2ff';
        ctx.lineWidth = 4.5 * fade;
        ctx.beginPath();
        ctx.moveTo(px - Math.cos(a) * 58, py - Math.sin(a) * 58);
        ctx.lineTo(px + Math.cos(a) * 32, py + Math.sin(a) * 32);
        ctx.stroke();
      }
      ctx.strokeStyle = '#ffd56b';
      ctx.lineWidth = 6 * fade;
      ctx.beginPath();
      ctx.arc(sx, sy - 65, r * 0.72, 0, Math.PI * 2);
      ctx.stroke();
    } else if (ev.kind === 'awakening_meteor') {
      const r = (ev.radius ?? 280) * (0.4 + p * 0.8);
      for (let m = -2; m <= 2; m++) {
        const mx = sx + m * 85 + (1 - p) * 180;
        const my = ev.y - 20 - (1 - p) * 380 + Math.abs(m) * 28;
        ctx.strokeStyle = m % 2 === 0 ? '#ffd56b' : '#c97dff';
        ctx.lineWidth = 12 * fade;
        ctx.beginPath();
        ctx.moveTo(mx + 120, my - 220);
        ctx.lineTo(mx, my);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(mx, my, 18 * fade, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#b46bff';
      ctx.lineWidth = 6 * fade;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y - 10, r, r * 0.46, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (ev.kind === 'awakening_frost') {
      const r = (ev.radius ?? 260) * (0.4 + p * 0.82);
      ctx.strokeStyle = '#bdf4ff';
      ctx.lineWidth = 6 * fade;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y - 10, r, r * 0.46, 0, 0, Math.PI * 2);
      ctx.stroke();
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4 + p * 0.8;
        const px = sx + Math.cos(a) * r * 0.7;
        const py = ev.y - 10 + Math.sin(a) * r * 0.32;
        ctx.fillStyle = 'rgba(165, 240, 255, 0.55)';
        ctx.beginPath();
        ctx.moveTo(px - 14, py);
        ctx.lineTo(px, py - 110 * (1 - p * 0.3));
        ctx.lineTo(px + 14, py);
        ctx.closePath();
        ctx.fill();
      }
    } else if (ev.kind === 'impact') {
      const r = (ev.radius ?? 68) * (0.35 + p * 0.9);
      const impactTex =
        (ev.spriteKey ? assets.get(ev.spriteKey) : undefined) ??
        assets.get('vfx-impact-burst');
      if (impactTex) {
        ctx.drawImage(impactTex.img, sx - r, sy - 58 - r * 0.6, r * 2, r * 1.2);
      } else {
        ctx.strokeStyle = ev.color || '#ffd26b';
        ctx.lineWidth = 5 * fade;
        ctx.beginPath();
        ctx.arc(sx, sy - 58, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (ev.kind === 'blood_nova') {
      const maxR = ev.radius ?? 140;
      const r = maxR * (0.25 + p * 0.85);
      const grad = ctx.createRadialGradient(sx, sy - 40, r * 0.2, sx, sy - 40, r);
      grad.addColorStop(0, 'rgba(255, 59, 86, 0.05)');
      grad.addColorStop(0.75, 'rgba(255, 45, 76, 0.7)');
      grad.addColorStop(1, 'rgba(255, 45, 76, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(sx, sy - 20, r, r * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ff6b81';
      ctx.lineWidth = 4 * fade;
      ctx.stroke();
    } else if (ev.kind === 'chain_lightning') {
      let pts = ev.points;
      if (!pts || pts.length < 2) {
        lightningFallbackPts[0].x = ev.x;
        lightningFallbackPts[0].y = ev.y;
        lightningFallbackPts[0].z = ev.z;
        lightningFallbackPts[1].x = ev.targetX ?? ev.x + 120;
        lightningFallbackPts[1].y = ev.targetY ?? ev.y;
        lightningFallbackPts[1].z = ev.targetZ ?? ev.z;
        pts = lightningFallbackPts;
      }

      ctx.beginPath();
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k];
        const b = pts[k + 1];
        const ax = a.x - camX;
        const ay = a.y - a.z - 55;
        const bx = b.x - camX;
        const by = b.y - b.z - 55;
        ctx.moveTo(ax, ay);
        const segments = 5;
        for (let s = 1; s < segments; s++) {
          const t = s / segments;
          const jitter = Math.sin((simTime * 45 + s * 17 + k * 7) * 1.7) * 18;
          ctx.lineTo(ax + (bx - ax) * t + jitter * 0.4, ay + (by - ay) * t + jitter);
        }
        ctx.lineTo(bx, by);
      }
      // Double-stroke additive lightning glow (zero software shadowBlur overhead)
      if (!renderQuality.low) {
        ctx.strokeStyle = ev.color || '#4fd2ff';
        ctx.globalAlpha = fade * 0.34;
        ctx.lineWidth = 11 * fade + 2;
        ctx.stroke();
        ctx.globalAlpha = fade;
      }
      ctx.strokeStyle = ev.color || '#57d8ff';
      ctx.lineWidth = 4.5 * fade + 1;
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8 * fade;
      ctx.stroke();
    } else if (ev.kind === 'frost_shatter') {
      const r = (ev.radius ?? 150) * (0.3 + p * 0.75);
      ctx.translate(sx, sy - 42);
      ctx.strokeStyle = '#b8f3ff';
      ctx.fillStyle = 'rgba(140, 233, 255, 0.35)';
      ctx.lineWidth = 2.5;
      for (let k = 0; k < 8; k++) {
        const ang = (k * Math.PI) / 4 + p * 0.5;
        ctx.save();
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(r * 0.3, 0);
        ctx.lineTo(r * 0.72, -10);
        ctx.lineTo(r, 0);
        ctx.lineTo(r * 0.72, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    } else if (ev.kind === 'void_rift' || ev.kind === 'pillar_burst') {
      const r = (ev.radius ?? 160) * (0.2 + p * 0.85);
      ctx.strokeStyle = ev.color || '#c47dff';
      ctx.lineWidth = 6 * fade;
      ctx.beginPath();
      ctx.ellipse(sx, sy - 20, r, r * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(180, 107, 255, 0.25)';
      ctx.fill();
    } else if (ev.kind === 'wave_portal') {
      const r = (ev.radius ?? 76) * (0.35 + p * 0.75);
      // Expanding violet-gold ground summoning circle
      ctx.strokeStyle = ev.color || '#c98aff';
      ctx.lineWidth = 3.5 * fade + 1;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y, r, r * 0.44, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#ffd35c';
      ctx.lineWidth = 2 * fade;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y, r * 0.65, r * 0.28, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Rising light column
      const colW = r * 0.58;
      const colH = 260 * (1 - p * 0.3);
      const colGrad = ctx.createLinearGradient(sx - colW, 0, sx + colW, 0);
      colGrad.addColorStop(0, 'rgba(180, 107, 255, 0)');
      colGrad.addColorStop(0.5, ev.color || 'rgba(196, 125, 255, 0.78)');
      colGrad.addColorStop(1, 'rgba(180, 107, 255, 0)');
      ctx.fillStyle = colGrad;
      ctx.fillRect(sx - colW, ev.y - colH, colW * 2, colH);
    } else if (ev.kind === 'level_beam') {
      const beamW = (ev.radius ?? 34) * (1 - p * 0.35);
      const grad = ctx.createLinearGradient(sx - beamW, 0, sx + beamW, 0);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
      grad.addColorStop(0.5, ev.color || '#ffb038');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(sx - beamW, sy - 460, beamW * 2, 460);
    } else if (ev.kind === 'cast_ring') {
      // Layered elemental magic sigil ring on the floor (zero shadowBlur, zero per-frame allocs)
      const baseR = ev.radius ?? 76;
      const isAwakening = baseR >= 95;
      const easeOut = 1 - (1 - p) * (1 - p);
      const r = baseR * (0.5 + easeOut * 0.54);
      const pulseR = baseR * (0.56 + p * 0.78);
      const col = ev.color || '#ffd56b';
      const alphaScale = reduceFlash ? 0.55 : 1;

      ctx.save();
      ctx.translate(sx, ev.y);
      ctx.scale(1, 0.4);

      // Soft translucent elemental energy pool inside sigil
      ctx.globalAlpha = fade * 0.16 * alphaScale;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2);
      ctx.fill();

      // Expanding outer energy pulse shockwave
      ctx.globalAlpha = fade * fade * 0.82 * alphaScale;
      ctx.strokeStyle = col;
      ctx.lineWidth = (isAwakening ? 4.2 : 3.2) * fade + 0.8;
      ctx.beginPath();
      ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
      ctx.stroke();

      // Primary rotating dashed sigil rim
      ctx.save();
      ctx.rotate(simTime * 3.2);
      ctx.globalAlpha = fade * 0.92 * alphaScale;
      ctx.strokeStyle = col;
      ctx.lineWidth = (isAwakening ? 4.0 : 3.2) * fade + 1;
      ctx.setLineDash(isAwakening ? [16, 8] : [12, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 1.6 * fade + 0.6;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Counter-rotating inner rune ticks & geometric star polygon
      ctx.save();
      ctx.rotate(-simTime * 3.8);
      const tickCount = renderQuality.low ? 6 : isAwakening ? 12 : 8;
      const tickIn = r * 0.66;
      const tickOut = r * 0.86;
      for (let tIdx = 0; tIdx < tickCount; tIdx++) {
        const a = (tIdx * Math.PI * 2) / tickCount;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        ctx.strokeStyle = tIdx % 2 === 0 ? '#ffffff' : col;
        ctx.globalAlpha = fade * (tIdx % 2 === 0 ? 0.88 : 0.72) * alphaScale;
        ctx.lineWidth = (tIdx % 2 === 0 ? 2.4 : 1.8) * fade + 0.5;
        ctx.beginPath();
        ctx.moveTo(ca * tickIn, sa * tickIn);
        ctx.lineTo(ca * tickOut, sa * tickOut);
        ctx.stroke();
      }

      if (!renderQuality.low) {
        const polyR = r * 0.64;
        ctx.strokeStyle = col;
        ctx.globalAlpha = fade * 0.78 * alphaScale;
        ctx.lineWidth = 2.0 * fade + 0.6;
        if (isAwakening) {
          // 6-point hexagram sigil (two counter-oriented triangles) for Awakening casts
          for (let tri = 0; tri < 2; tri++) {
            const baseA = tri * (Math.PI / 3);
            ctx.beginPath();
            for (let v = 0; v < 3; v++) {
              const va = baseA + (v * Math.PI * 2) / 3;
              const vx = Math.cos(va) * polyR;
              const vy = Math.sin(va) * polyR;
              if (v === 0) ctx.moveTo(vx, vy);
              else ctx.lineTo(vx, vy);
            }
            ctx.closePath();
            ctx.stroke();
          }
        } else {
          // Crisp 4-point arcane diamond sigil for Skills 1-4
          ctx.beginPath();
          ctx.moveTo(polyR, 0);
          ctx.lineTo(0, polyR);
          ctx.lineTo(-polyR, 0);
          ctx.lineTo(0, -polyR);
          ctx.closePath();
          ctx.stroke();
        }
      }

      // Razor-bright white core inner ring
      ctx.globalAlpha = fade * (p < 0.35 ? 0.96 : 0.74) * alphaScale;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = (isAwakening ? 2.6 : 2.1) * fade + 0.5;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ctx.restore();

      // Rising elemental rune filaments ascending off the sigil perimeter
      const streakCount = renderQuality.low ? 4 : isAwakening ? 8 : 6;
      const stepAng = (Math.PI * 2) / streakCount;
      for (let s = 0; s < streakCount; s++) {
        const ang = s * stepAng + p * 1.45;
        const rx = sx + Math.cos(ang) * r * 0.78;
        const ry = ev.y + Math.sin(ang) * r * 0.31;
        const hStreak = (isAwakening ? 74 : 56) * (1 - p * 0.42);
        const topY = ry - hStreak - p * (isAwakening ? 54 : 40);
        ctx.globalAlpha = fade * 0.85 * alphaScale;
        ctx.strokeStyle = col;
        ctx.lineWidth = (isAwakening ? 2.8 : 2.3) * fade + 0.5;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx, topY);
        ctx.stroke();
        if (!renderQuality.low && s % 2 === 0) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.5 * fade + 0.4;
          ctx.beginPath();
          ctx.moveTo(rx, topY + 14);
          ctx.lineTo(rx, topY - 4);
          ctx.stroke();
        }
      }
    } else if (ev.kind === 'combo_finisher') {
      const f = ev.facing ?? 1;
      const r = (ev.radius ?? 110) * 1.38 * (0.65 + p * 0.45);
      ctx.translate(sx + f * 24, sy - 58);
      ctx.scale(f, 1);

      // Twin intersecting tapered mega-crescents
      ctx.save();
      ctx.rotate(-0.24);
      drawTaperedArcRibbon(
        ctx,
        r,
        26 * (0.35 + 0.65 * fade),
        -1.0,
        1.0,
        ev.color || '#ffd56b',
        '#ffffff',
        false,
      );
      ctx.restore();

      ctx.save();
      ctx.rotate(0.28);
      drawTaperedArcRibbon(
        ctx,
        r * 0.88,
        16 * (0.35 + 0.65 * fade),
        -0.85,
        0.85,
        '#ffffff',
        ev.color || '#ffd56b',
        true,
      );
      ctx.restore();

      // Expanding impact shock halo & central X-gleam on heavy N4 combo finisher
      ctx.strokeStyle = ev.color || '#ffd56b';
      ctx.lineWidth = 3.2 * fade;
      ctx.beginPath();
      ctx.ellipse(0, 8, r * (0.95 + p * 0.28), r * (0.42 + p * 0.14), 0, 0, Math.PI * 2);
      ctx.stroke();

      for (let ray = 0; ray < 7; ray++) {
        const a = -0.9 + (ray / 6) * 1.8;
        ctx.strokeStyle = ray % 2 === 0 ? '#ffffff' : ev.color || '#ffd56b';
        ctx.lineWidth = 2.8 * fade;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.52, Math.sin(a) * r * 0.52);
        ctx.lineTo(Math.cos(a) * r * (1.26 + p * 0.25), Math.sin(a) * r * (1.26 + p * 0.25));
        ctx.stroke();
      }
    } else if (ev.kind === 'air_slam') {
      const r = (ev.radius ?? 130) * (0.35 + p * 0.82);
      // Ground dome flash
      const dome = ctx.createRadialGradient(sx, ev.y - 8, 6, sx, ev.y - 8, r * 0.8);
      dome.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
      dome.addColorStop(0.45, ev.color || '#ff9d3b');
      dome.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = dome;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y - 4, r * 0.85, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();

      // Double expanding shockwave ellipses
      for (let ring = 0; ring < 2; ring++) {
        const rr = r * (0.65 + ring * 0.35);
        ctx.strokeStyle = ring === 0 ? '#ffffff' : ev.color || '#ffd56b';
        ctx.lineWidth = (5 - ring * 2) * fade + 1;
        ctx.beginPath();
        ctx.ellipse(sx, ev.y, rr, rr * 0.38, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 8 radial shard streaks
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        const x1 = sx + Math.cos(ang) * r * 0.32;
        const y1 = ev.y + Math.sin(ang) * r * 0.14;
        const x2 = sx + Math.cos(ang) * r * (0.78 + p * 0.35);
        const y2 = y1 - 36 * (1 - p * 0.2) + Math.sin(ang) * r * 0.18;
        ctx.strokeStyle = ev.color || '#ffd56b';
        ctx.lineWidth = 3 * fade;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    } else if (ev.kind === 'perfect_dodge') {
      const r = (ev.radius ?? 115) * (0.32 + p * 0.92);
      const cy = sy - 64;
      const flashScale = reduceFlash ? 0.32 : 1;

      // Subtle chrono-golden distortion dome
      const dome = ctx.createRadialGradient(sx, cy, r * 0.12, sx, cy, r);
      dome.addColorStop(0, `rgba(255, 246, 200, ${(0.45 * fade * flashScale).toFixed(3)})`);
      dome.addColorStop(0.5, `rgba(92, 236, 255, ${(0.34 * fade * flashScale).toFixed(3)})`);
      dome.addColorStop(0.85, `rgba(255, 208, 92, ${(0.22 * fade * flashScale).toFixed(3)})`);
      dome.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = dome;
      ctx.beginPath();
      ctx.arc(sx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      // Outer golden wave ring + inner electric cyan ring
      ctx.strokeStyle = '#ffd86b';
      ctx.lineWidth = 5.5 * fade + 1;
      ctx.beginPath();
      ctx.arc(sx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#66f0ff';
      ctx.lineWidth = 3.5 * fade + 0.8;
      ctx.beginPath();
      ctx.arc(sx, cy, r * 0.72, 0, Math.PI * 2);
      ctx.stroke();

      // Ground perspective ripple
      ctx.strokeStyle = '#8ef5ff';
      ctx.lineWidth = 3 * fade;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y - 4, r * 1.05, r * 0.38, 0, 0, Math.PI * 2);
      ctx.stroke();

      // 8 cardinal chrono-flash needles
      for (let k = 0; k < 8; k++) {
        const ang = (k * Math.PI) / 4 + p * 0.65;
        const inner = r * (k % 2 === 0 ? 0.42 : 0.6);
        const outer = r * (k % 2 === 0 ? 1.24 : 1.02);
        ctx.strokeStyle = k % 2 === 0 ? '#ffffff' : '#66f0ff';
        ctx.lineWidth = (k % 2 === 0 ? 3 : 2) * fade;
        ctx.beginPath();
        ctx.moveTo(sx + Math.cos(ang) * inner, cy + Math.sin(ang) * inner);
        ctx.lineTo(sx + Math.cos(ang) * outer, cy + Math.sin(ang) * outer);
        ctx.stroke();
      }
    } else if (ev.kind === 'stagger_break') {
      const r = (ev.radius ?? 140) * (0.28 + p * 0.96);
      const cy = sy - 70;
      const flashScale = reduceFlash ? 0.35 : 1;

      // Golden core shatter flare
      const flare = ctx.createRadialGradient(sx, cy, 4, sx, cy, r * 0.88);
      flare.addColorStop(0, `rgba(255, 255, 255, ${(0.85 * fade * flashScale).toFixed(3)})`);
      flare.addColorStop(0.45, `rgba(255, 210, 76, ${(0.58 * fade * flashScale).toFixed(3)})`);
      flare.addColorStop(1, 'rgba(255, 145, 32, 0)');
      ctx.fillStyle = flare;
      ctx.beginPath();
      ctx.arc(sx, cy, r * 0.88, 0, Math.PI * 2);
      ctx.fill();

      // Double shock rings
      ctx.strokeStyle = '#ffd24c';
      ctx.lineWidth = 6 * fade + 1;
      ctx.beginPath();
      ctx.arc(sx, cy, r * 0.92, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3 * fade;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y - 6, r * 1.05, r * 0.4, 0, 0, Math.PI * 2);
      ctx.stroke();

      // 8 tumbling shattered golden armor plates
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2 + 0.25;
        const dist = r * (0.35 + p * 0.85);
        const px = sx + Math.cos(ang) * dist;
        const py = cy + Math.sin(ang) * dist * 0.8 + p * p * 26;
        const sz = (11 + (k % 3) * 3) * (0.5 + fade * 0.65);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(ang + p * 5 * (k % 2 === 0 ? 1 : -1));
        ctx.fillStyle = k % 2 === 0 ? '#ffe484' : '#ff9d3b';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6 * fade;
        ctx.beginPath();
        ctx.moveTo(0, -sz);
        ctx.lineTo(sz * 0.72, 0);
        ctx.lineTo(0, sz * 0.85);
        ctx.lineTo(-sz * 0.72, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    } else if (ev.kind === 'stagger_execute') {
      const r = (ev.radius ?? 175) * (0.3 + p * 0.92);
      const cy = sy - 76;
      const flashScale = reduceFlash ? 0.35 : 1;

      // Supernova crimson-gold core burst
      const core = ctx.createRadialGradient(sx, cy, 4, sx, cy, r * 0.95);
      core.addColorStop(0, `rgba(255, 255, 255, ${(0.95 * fade * flashScale).toFixed(3)})`);
      core.addColorStop(0.35, `rgba(255, 214, 84, ${(0.76 * fade * flashScale).toFixed(3)})`);
      core.addColorStop(0.7, `rgba(255, 54, 88, ${(0.45 * fade).toFixed(3)})`);
      core.addColorStop(1, 'rgba(120, 10, 28, 0)');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(sx, cy, r * 0.95, 0, Math.PI * 2);
      ctx.fill();

      // Dramatic anime X-execute cross blades slicing across target
      const bladeLen = r * (1.2 + p * 0.35);
      const bladeW = 14 * fade + 2;
      for (const ang of [-Math.PI * 0.24, Math.PI * 0.24]) {
        ctx.save();
        ctx.translate(sx, cy);
        ctx.rotate(ang);
        ctx.fillStyle = '#ff3658';
        ctx.beginPath();
        ctx.moveTo(-bladeLen, 0);
        ctx.lineTo(0, -bladeW);
        ctx.lineTo(bladeLen, 0);
        ctx.lineTo(0, bladeW);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#fff7d6';
        ctx.beginPath();
        ctx.moveTo(-bladeLen * 0.92, 0);
        ctx.lineTo(0, -bladeW * 0.44);
        ctx.lineTo(bladeLen * 0.92, 0);
        ctx.lineTo(0, bladeW * 0.44);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Double expanding concentric shockwave rings
      ctx.strokeStyle = '#ffd24c';
      ctx.lineWidth = 6.5 * fade + 1;
      ctx.beginPath();
      ctx.arc(sx, cy, r * 0.88, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.2 * fade;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y - 6, r * 1.12, r * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();

      // 12 golden finisher needle rays
      for (let k = 0; k < 12; k++) {
        const ang = (k / 12) * Math.PI * 2 + p * 0.3;
        const r1 = r * (0.28 + p * 0.25);
        const r2 = r * (0.95 + p * 0.42);
        ctx.strokeStyle = k % 2 === 0 ? '#ffffff' : '#ffd24c';
        ctx.lineWidth = (k % 2 === 0 ? 3.5 : 2.2) * fade;
        ctx.beginPath();
        ctx.moveTo(sx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1 * 0.85);
        ctx.lineTo(sx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2 * 0.85);
        ctx.stroke();
      }
    } else if (ev.kind === 'barrel_blast') {
      const r = (ev.radius ?? 220) * (0.28 + p * 0.86);
      const cy = ev.y - 46;
      const flashScale = reduceFlash ? 0.35 : 1;

      // Fiery expanding blast dome
      const blast = ctx.createRadialGradient(sx, cy, 8, sx, cy, r * 0.9);
      blast.addColorStop(0, `rgba(255, 252, 224, ${(0.92 * fade * flashScale).toFixed(3)})`);
      blast.addColorStop(0.32, `rgba(255, 178, 56, ${(0.78 * fade * flashScale).toFixed(3)})`);
      blast.addColorStop(0.68, `rgba(255, 58, 42, ${(0.52 * fade).toFixed(3)})`);
      blast.addColorStop(1, 'rgba(120, 12, 10, 0)');
      ctx.fillStyle = blast;
      ctx.beginPath();
      ctx.arc(sx, cy, r * 0.9, 0, Math.PI * 2);
      ctx.fill();

      // Ground shockwave ellipse
      ctx.strokeStyle = '#ff6b3d';
      ctx.lineWidth = 8 * fade + 1;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y - 4, r, r * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#ffe596';
      ctx.lineWidth = 3.5 * fade;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y - 4, r * 0.68, r * 0.28, 0, 0, Math.PI * 2);
      ctx.stroke();

      // 10 radial flame ember spikes shooting outward
      for (let k = 0; k < 10; k++) {
        const ang = (k / 10) * Math.PI * 2 + p * 0.2;
        const r1 = r * (0.22 + p * 0.3);
        const r2 = r * (0.72 + p * 0.45);
        ctx.strokeStyle = k % 2 === 0 ? '#fff0b3' : '#ff5636';
        ctx.lineWidth = (k % 2 === 0 ? 4 : 2.8) * fade;
        ctx.beginPath();
        ctx.moveTo(sx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1 * 0.65);
        ctx.lineTo(sx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2 * 0.65 - p * 34);
        ctx.stroke();
      }
    } else if (ev.kind === 'awakening') {
      const r = 80 + p * 360;
      ctx.strokeStyle = ev.color || '#ffd56b';
      ctx.lineWidth = 8 * fade;
      ctx.beginPath();
      ctx.arc(sx, sy - 70, r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (ev.kind === 'laser_beam') {
      // Piercing horizontal orbital / railgun / Iron Assault [L] energy beam (zero shadowBlur)
      const f = ev.facing ?? 1;
      const len = Math.max(260, (ev.radius ?? 360) * 1.45);
      const beamH = (26 + 18 * (1 - p)) * fade;
      const col = ev.color || '#38e8ff';
      const by = sy - 42;
      const fxScale = reduceFlash ? 0.58 : 1;
      ctx.globalAlpha = fade * 0.92 * fxScale;
      const outerGrad = ctx.createLinearGradient(sx, by - beamH, sx, by + beamH);
      outerGrad.addColorStop(0, 'rgba(0,0,0,0)');
      outerGrad.addColorStop(0.5, col);
      outerGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = outerGrad;
      ctx.fillRect(f > 0 ? sx : sx - len, by - beamH, len, beamH * 2);

      // Razor-hot white plasma core
      ctx.globalAlpha = fade * fxScale;
      ctx.fillStyle = '#ffffff';
      const coreH = Math.max(2, beamH * 0.34);
      ctx.fillRect(f > 0 ? sx : sx - len, by - coreH, len, coreH * 2);

      // Muzzle flare ring
      ctx.strokeStyle = col;
      ctx.lineWidth = 3 * fade;
      ctx.beginPath();
      ctx.ellipse(sx, by, 14 + p * 18, 28 + p * 22, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (ev.kind === 'missile_blast') {
      // High-impact artillery / grenade / Contra [F] detonation dome + shockwave ring
      const r = (ev.radius ?? 110) * (0.35 + p * 0.85);
      const col = ev.color || '#ff7a2e';
      const cy = sy - 28;
      ctx.globalAlpha = fade * 0.92 * (reduceFlash ? 0.58 : 1);
      const fireGrad = ctx.createRadialGradient(sx, cy, 4, sx, cy, r);
      fireGrad.addColorStop(0, '#fff7d6');
      fireGrad.addColorStop(0.35, col);
      fireGrad.addColorStop(0.75, 'rgba(220, 42, 32, 0.45)');
      fireGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = fireGrad;
      ctx.beginPath();
      ctx.arc(sx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#ffe082';
      ctx.lineWidth = (4.2 - p * 2.5) * fade;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y - 6, r * 1.05, r * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();

      if (!renderQuality.low) {
        const rays = 8;
        ctx.strokeStyle = '#fff0b3';
        ctx.lineWidth = 2.2 * fade;
        for (let k = 0; k < rays; k++) {
          const a = (k / rays) * Math.PI * 2 + p * 0.7;
          ctx.beginPath();
          ctx.moveTo(sx + Math.cos(a) * r * 0.35, cy + Math.sin(a) * r * 0.35);
          ctx.lineTo(sx + Math.cos(a) * r * 1.15, cy + Math.sin(a) * r * 1.15);
          ctx.stroke();
        }
      }
    } else if (ev.kind === 'holy_pillar') {
      // Paladin radiant golden column descending from heaven + floor sanctuary ring
      const r = (ev.radius ?? 115) * (0.5 + p * 0.55);
      const col = ev.color || '#ffd966';
      ctx.globalAlpha = fade * 0.9 * (reduceFlash ? 0.58 : 1);
      const colW = r * (0.55 + (1 - p) * 0.35);
      const beamGrad = ctx.createLinearGradient(sx - colW, 0, sx + colW, 0);
      beamGrad.addColorStop(0, 'rgba(255, 217, 102, 0)');
      beamGrad.addColorStop(0.35, col);
      beamGrad.addColorStop(0.5, '#ffffff');
      beamGrad.addColorStop(0.65, col);
      beamGrad.addColorStop(1, 'rgba(255, 217, 102, 0)');
      ctx.fillStyle = beamGrad;
      ctx.fillRect(sx - colW, Math.max(0, ev.y - 420), colW * 2, 420);

      // Floor golden sanctuary halo
      ctx.strokeStyle = '#fff3b8';
      ctx.lineWidth = 3.2 * fade;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y, r * 1.05, r * 0.38, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2 * fade;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y, r * 0.65, r * 0.24, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (ev.kind === 'arrow_rain') {
      // Gale Hunter emerald-cyan storm of angled descending wind arrows
      const r = ev.radius ?? 140;
      const col = ev.color || '#63f2c2';
      const count = renderQuality.low ? 6 : 12;
      ctx.globalAlpha = fade * 0.92 * (reduceFlash ? 0.58 : 1);
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      for (let k = 0; k < count; k++) {
        const seed = (k * 73 + ev.id * 17) % 100;
        const ox = ((seed / 100) - 0.5) * r * 1.9;
        const oy = (((k * 37) % 100) / 100 - 0.5) * 68;
        const dropFrac = (p * 1.35 + (k % 4) * 0.16) % 1;
        const tipX = sx + ox + (1 - dropFrac) * 26;
        const tipY = ev.y + oy - (1 - dropFrac) * 240;
        ctx.strokeStyle = k % 3 === 0 ? '#ffffff' : col;
        ctx.beginPath();
        ctx.moveTo(tipX + 18, tipY - 46);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();
      }
      // Wind vortex floor ring
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.4 * fade;
      ctx.beginPath();
      ctx.ellipse(sx, ev.y, r * (0.65 + p * 0.45), r * 0.32, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (ev.kind === 'capsule_burst') {
      // Crisp arcade red-gold shrapnel ring when shooting a flying Iron Assault capsule
      const r = (ev.radius ?? 76) * (0.35 + p * 0.95);
      const col = ev.color || '#ff5a36';
      ctx.globalAlpha = fade * (reduceFlash ? 0.58 : 1);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.6 * fade;
      ctx.beginPath();
      ctx.arc(sx, sy, r * 0.72, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = col;
      ctx.lineWidth = 2.8 * fade;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.stroke();

      const shards = renderQuality.low ? 6 : 10;
      ctx.fillStyle = '#ffe082';
      for (let s = 0; s < shards; s++) {
        const a = (s / shards) * Math.PI * 2 + p * 1.2;
        const dx = sx + Math.cos(a) * r * 0.92;
        const dy = sy + Math.sin(a) * r * 0.92;
        ctx.beginPath();
        ctx.arc(dx, dy, Math.max(1.5, 4 * fade), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (ev.kind === 'nova_bomb') {
      // Full-screen cyan-gold plasma shockwave for Iron Assault Nova Screen Bomb (zero shadowBlur)
      const r = (ev.radius ?? 740) * (0.12 + p * 1.08);
      const col = ev.color || '#38e8ff';
      const flashAlpha = (reduceFlash ? 0.16 : 0.42) * fade * fade;
      if (flashAlpha > 0.01) {
        ctx.fillStyle = `rgba(180, 244, 255, ${flashAlpha.toFixed(3)})`;
        ctx.fillRect(0, 0, STAGE_W, STAGE_H);
      }
      ctx.globalAlpha = fade * (reduceFlash ? 0.55 : 0.96);
      const coreGrad = ctx.createRadialGradient(sx, sy, r * 0.06, sx, sy, Math.max(24, r * 0.72));
      coreGrad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
      coreGrad.addColorStop(0.4, col);
      coreGrad.addColorStop(1, 'rgba(56, 232, 255, 0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(24, r * 0.72), 0, Math.PI * 2);
      ctx.fill();

      for (let ring = 0; ring < 3; ring++) {
        const rr = r * (0.55 + ring * 0.24);
        ctx.strokeStyle = ring === 0 ? '#ffffff' : ring === 1 ? col : '#ffd24c';
        ctx.lineWidth = Math.max(1.5, (9 - ring * 2.5) * fade);
        ctx.beginPath();
        ctx.arc(sx, sy, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (!renderQuality.low) {
        const rays = 12;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1.2, 3.2 * fade);
        for (let k = 0; k < rays; k++) {
          const a = (k / rays) * Math.PI * 2 + p * 0.5;
          ctx.beginPath();
          ctx.moveTo(sx + Math.cos(a) * r * 0.22, sy + Math.sin(a) * r * 0.22);
          ctx.lineTo(sx + Math.cos(a) * r * 1.05, sy + Math.sin(a) * r * 1.05);
          ctx.stroke();
        }
      }
    } else if (ev.kind === 'hazard_eruption') {
      // Biome/arena hazard eruption pillar + floor blast shockwave
      const r = (ev.radius ?? 86) * (0.45 + p * 0.75);
      const col = ev.color || '#ff6b3d';
      ctx.globalAlpha = fade * (reduceFlash ? 0.55 : 0.92);
      const colW = r * 0.42 * (1 - p * 0.35);
      const colH = 190 * (0.45 + Math.sin(Math.min(1, p * 1.4) * Math.PI * 0.5) * 0.55);
      const grad = ctx.createLinearGradient(sx, ev.y, sx, ev.y - colH);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.35, col);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(sx - colW, ev.y - colH, colW * 2, colH);

      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1.5, 4.2 * fade);
      ctx.beginPath();
      ctx.ellipse(sx, ev.y, r, r * 0.36, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, 2.2 * fade);
      ctx.beginPath();
      ctx.ellipse(sx, ev.y, r * 0.62, r * 0.22, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (ev.kind === 'shield_break') {
      // Shattering cyan armor-barrier shards when cracking Boss Armor Shield
      const r = (ev.radius ?? 170) * (0.28 + p * 0.95);
      const col = ev.color || '#38e8ff';
      ctx.globalAlpha = fade * (reduceFlash ? 0.58 : 0.96);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.5, 5.5 * fade);
      ctx.beginPath();
      ctx.arc(sx, sy, r * 0.78, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1.2, 3.6 * fade);
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      const shardCount = renderQuality.low ? 6 : 10;
      ctx.fillStyle = '#c8f8ff';
      for (let s = 0; s < shardCount; s++) {
        const a = (s / shardCount) * Math.PI * 2 + p * 0.9;
        const dist = r * (0.55 + p * 0.55);
        const fx = sx + Math.cos(a) * dist;
        const fy = sy + Math.sin(a) * dist;
        const sz = Math.max(3, 10 * fade);
        ctx.beginPath();
        ctx.moveTo(fx, fy - sz);
        ctx.lineTo(fx + sz * 0.7, fy);
        ctx.lineTo(fx, fy + sz);
        ctx.lineTo(fx - sz * 0.7, fy);
        ctx.closePath();
        ctx.fill();
      }
    } else if (ev.kind === 'rescue_beam') {
      // Rising cyan supply/revive extraction beam
      const r = (ev.radius ?? 92) * (0.5 + p * 0.55);
      const col = ev.color || '#5ef2ff';
      ctx.globalAlpha = fade * (reduceFlash ? 0.55 : 0.92);
      const bw = 34 * (1 - p * 0.35);
      const beam = ctx.createLinearGradient(sx - bw, 0, sx + bw, 0);
      beam.addColorStop(0, 'rgba(94, 242, 255, 0)');
      beam.addColorStop(0.5, '#ffffff');
      beam.addColorStop(1, 'rgba(94, 242, 255, 0)');
      ctx.fillStyle = beam;
      ctx.fillRect(sx - bw, Math.max(0, ev.y - 360), bw * 2, 360);

      for (let k = 0; k < 2; k++) {
        const rr = r * (0.55 + k * 0.35);
        ctx.strokeStyle = k === 0 ? '#ffffff' : col;
        ctx.lineWidth = Math.max(1.2, (3.2 - k) * fade);
        ctx.beginPath();
        ctx.ellipse(sx, ev.y - p * 48 * (k + 1), rr, rr * 0.32, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}

export function renderParticles(
  ctx: CanvasRenderingContext2D,
  particles: readonly Particle[],
  camX: number
): void {
  if (particles.length === 0) return;
  const step = renderQuality.low ? 2 : 1;
  // Normal pass first, additive glow pass second
  for (let pass = 0; pass < 2; pass++) {
    const wantAdditive = pass === 1;
    ctx.save();
    if (wantAdditive) ctx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < particles.length; i += step) {
      const pt = particles[i];
      if (!pt.active || pt.additive !== wantAdditive) continue;
      const sx = pt.x - camX;
      if (sx < -24 || sx > STAGE_W + 24) continue;
      const lifeRatio = clamp01(pt.life / Math.max(0.01, pt.maxLife));
      ctx.globalAlpha = pt.alpha * lifeRatio;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(sx, pt.y - pt.z, Math.max(1, pt.size * (0.45 + 0.55 * lifeRatio)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

const PURE_DAMAGE_NUMBER_RE = /^\s*[+-]?\d+[\s!！]*$/;

export function renderFloatingTexts(
  ctx: CanvasRenderingContext2D,
  texts: readonly FloatingText[],
  camX: number,
  showDamageNumbers = true,
): void {
  if (texts.length === 0) return;
  let placedCount = 0;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';

  for (let i = 0; i < texts.length; i++) {
    const ft = texts[i];
    if (!showDamageNumbers && PURE_DAMAGE_NUMBER_RE.test(ft.text)) {
      continue;
    }
    const t = clamp01(ft.age / Math.max(0.01, ft.maxAge));
    const alpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;

    // Gentle deterministic per-hit fan + same-frame overlap avoidance to prevent unreadable blobs
    const laneX = (((ft.id * 37) % 5) - 2) * 11;
    const laneY = ((ft.id * 19) % 4) * -9;
    let sx = ft.x - camX + laneX * (0.55 + t * 0.55);
    if (sx < -120 || sx > STAGE_W + 120) continue;
    let sy = ft.y - ft.z + laneY;

    const scanStart = placedCount > 12 ? placedCount - 12 : 0;
    for (let j = placedCount - 1; j >= scanStart; j--) {
      if (Math.abs(sx - floatingPlacedX[j]) < 38 && Math.abs(sy - floatingPlacedY[j]) < 19) {
        sy -= 19;
        sx += (ft.id % 2 === 0 ? 1 : -1) * 14;
      }
    }
    if (placedCount < MAX_PLACED_TEXTS) {
      floatingPlacedX[placedCount] = sx;
      floatingPlacedY[placedCount] = sy;
      placedCount += 1;
    }

    const pop = ft.age < 0.09 ? 1.42 - (ft.age / 0.09) * 0.42 : 1;
    const px = Math.round(18 * ft.scale * pop * (ft.isCrit ? 1.24 : 1));
    const clampedAlpha = clamp01(alpha);

    ctx.globalAlpha = clampedAlpha;
    ctx.font = `900 ${px}px Inter, "PingFang SC", sans-serif`;

    // Crisp zero-blur crit outer halo stroke instead of costly software shadowBlur
    if (ft.isCrit && !renderQuality.low) {
      ctx.lineWidth = 8;
      ctx.strokeStyle = 'rgba(255, 210, 76, 0.38)';
      ctx.strokeText(ft.text, sx, sy);
    }

    ctx.lineWidth = ft.isCrit ? 5 : 4;
    ctx.strokeStyle = 'rgba(8, 6, 14, 0.94)';
    ctx.strokeText(ft.text, sx, sy);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, sx, sy);
  }

  ctx.restore();
}
