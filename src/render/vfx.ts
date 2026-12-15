import type {
  AfterimageGhost,
  FloorDecal,
  FloatingText,
  Particle,
  TelegraphZone,
  VfxEvent,
  VoidRiftZone,
} from '../types.ts';
import { assets } from './assets.ts';
import { glow, renderQuality } from './quality.ts';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function renderFloorDecals(
  ctx: CanvasRenderingContext2D,
  decals: readonly FloorDecal[],
  camX: number
): void {
  for (let i = 0; i < decals.length; i++) {
    const d = decals[i];
    const lifeRatio = 1 - clamp01(d.age / Math.max(0.01, d.maxAge));
    const sx = d.x - camX;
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
  camX: number
): void {
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i];
    const progress = clamp01(z.timer / Math.max(0.01, z.duration));
    const sx = z.x - camX;
    const sy = z.y;

    ctx.save();
    ctx.translate(sx, sy);

    if (z.kind === 'circle') {
      ctx.scale(1, 0.48);
      ctx.fillStyle = 'rgba(255, 42, 72, 0.14)';
      ctx.strokeStyle = z.color || '#ff425e';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, z.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 58, 86, 0.32)';
      ctx.beginPath();
      ctx.arc(0, 0, z.radius * progress, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const hw = z.width * 0.5;
      const hh = z.height * 0.5;
      ctx.fillStyle = 'rgba(255, 42, 72, 0.16)';
      ctx.strokeStyle = z.color || '#ff425e';
      ctx.lineWidth = 2;
      ctx.fillRect(-hw, -hh, z.width, z.height);
      ctx.strokeRect(-hw, -hh, z.width, z.height);

      ctx.fillStyle = 'rgba(255, 58, 86, 0.34)';
      ctx.fillRect(-hw, -hh, z.width * progress, z.height);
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
    ctx.translate(g.x - camX, g.y - g.z);
    ctx.scale(g.facing, 1);
    ctx.globalCompositeOperation = 'lighter';
    if (!renderQuality.low) {
      ctx.globalAlpha = alpha * 0.42;
      ctx.shadowColor = g.tint || '#4fd2ff';
      ctx.shadowBlur = glow(14);
      ctx.drawImage(asset.img, -drawW * ax, -drawH * ay, drawW, drawH);
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = alpha * 0.62;
    ctx.drawImage(asset.img, -drawW * ax, -drawH * ay, drawW, drawH);
    ctx.restore();
  }
}

export function renderVfxEvents(
  ctx: CanvasRenderingContext2D,
  events: readonly VfxEvent[],
  camX: number,
  simTime: number
): void {
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const p = clamp01(ev.age / Math.max(0.01, ev.duration));
    const fade = 1 - p;
    const sx = ev.x - camX;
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

    if (ev.kind === 'evade_burst') {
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
      const radius = (ev.radius ?? 95) * sc * (0.82 + p * 0.34);
      if (spriteAsset) {
        const w = (ev.radius ?? 140) * 1.45 * sc;
        const h = w * (spriteAsset.img.naturalHeight / Math.max(1, spriteAsset.img.naturalWidth));
        ctx.save();
        ctx.translate(sx, sy - 64);
        ctx.scale(ev.facing ?? 1, 1);
        ctx.rotate(ang);
        ctx.drawImage(spriteAsset.img, -w * 0.4, -h * 0.5, w, h);
        ctx.restore();
      }
      ctx.save();
      ctx.translate(sx, sy - 66);
      ctx.scale(ev.facing ?? 1, 1);
      ctx.rotate(ang);
      ctx.strokeStyle = ev.color || '#ff5268';
      ctx.lineWidth = 11 * sc * fade;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, radius, -1.02, 1.02);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.5 * sc * fade;
      ctx.beginPath();
      ctx.arc(5, 0, radius * 0.94, -0.84, 0.84);
      ctx.stroke();

      if (sc > 1.15) {
        ctx.strokeStyle = ev.color || '#ff5268';
        ctx.lineWidth = 3 * fade;
        ctx.beginPath();
        ctx.arc(0, 0, radius * (1.05 + p * 0.25), -0.65, 0.65);
        ctx.stroke();
      }
      ctx.restore();
    } else if (ev.kind === 'thrust') {
      const reach = (ev.radius ?? 120) * (1.1 + p * 0.75);
      const facing = ev.facing ?? 1;
      ctx.translate(sx - facing * 28, sy - 58);
      ctx.scale(facing, 1);

      const g = ctx.createLinearGradient(0, 0, reach, 0);
      g.addColorStop(0, 'rgba(140, 233, 255, 0.08)');
      g.addColorStop(0.55, ev.color || '#8ce9ff');
      g.addColorStop(1, '#ffffff');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -14 * fade);
      ctx.lineTo(reach, 0);
      ctx.lineTo(0, 14 * fade);
      ctx.closePath();
      ctx.fill();

      // Sonic shock rings along the lance path
      ctx.strokeStyle = '#d4f7ff';
      ctx.lineWidth = 2.5 * fade;
      for (let r = 0; r < 2; r++) {
        const rx = reach * (0.35 + r * 0.35);
        ctx.beginPath();
        ctx.ellipse(rx, 0, 7 + p * 6, 22 + r * 6, 0, 0, Math.PI * 2);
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
      ctx.shadowColor = '#4fd2ff';
      ctx.shadowBlur = glow(16);
      for (let b = -1; b <= 1; b++) {
        const topX = sx + b * 36;
        const botX = sx + b * 22;
        ctx.strokeStyle = b === 0 ? '#ffffff' : '#57d8ff';
        ctx.lineWidth = (b === 0 ? 6 : 3.5) * fade;
        ctx.beginPath();
        ctx.moveTo(topX, 0);
        for (let s = 1; s <= 6; s++) {
          const t = s / 6;
          const j = Math.sin(simTime * 55 + s * 13 + b * 9) * 20;
          ctx.lineTo(topX + (botX - topX) * t + j, ev.y * t);
        }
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
      const h = 155 * Math.sin(Math.min(1, p * 1.4) * Math.PI * 0.5);
      const w = 34;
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
      const pts =
        ev.points && ev.points.length >= 2
          ? ev.points
          : [
              { x: ev.x, y: ev.y, z: ev.z },
              {
                x: ev.targetX ?? ev.x + 120,
                y: ev.targetY ?? ev.y,
                z: ev.targetZ ?? ev.z,
              },
            ];

      ctx.strokeStyle = ev.color || '#57d8ff';
      ctx.lineWidth = 4.5 * fade + 1;
      ctx.shadowColor = '#4fd2ff';
      ctx.shadowBlur = glow(14);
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
    } else if (ev.kind === 'awakening') {
      const r = 80 + p * 360;
      ctx.strokeStyle = ev.color || '#ffd56b';
      ctx.lineWidth = 8 * fade;
      ctx.beginPath();
      ctx.arc(sx, sy - 70, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }
}

export function renderParticles(
  ctx: CanvasRenderingContext2D,
  particles: readonly Particle[],
  camX: number
): void {
  // Normal pass first
  for (let pass = 0; pass < 2; pass++) {
    const wantAdditive = pass === 1;
    ctx.save();
    if (wantAdditive) ctx.globalCompositeOperation = 'lighter';

    const step = renderQuality.low ? 2 : 1;
    for (let i = 0; i < particles.length; i += step) {
      const pt = particles[i];
      if (!pt.active || pt.additive !== wantAdditive) continue;
      const lifeRatio = clamp01(pt.life / Math.max(0.01, pt.maxLife));
      ctx.globalAlpha = pt.alpha * lifeRatio;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x - camX, pt.y - pt.z, Math.max(1, pt.size * (0.45 + 0.55 * lifeRatio)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/** Plain damage numbers look like "123" or "123!" (crit). Everything else is a callout. */
const DAMAGE_TEXT = /^\d+!?$/;
/** Colour the combat code uses for damage the player takes. */
const DAMAGE_TAKEN_COLOR = '#ff4256';

/** Whether a floating text is shown under the chosen damage-number mode. */
export function showFloatingText(ft: Pick<FloatingText, 'text' | 'color' | 'isCrit'>, mode: 'all' | 'important' | 'off'): boolean {
  if (mode === 'all' || !DAMAGE_TEXT.test(ft.text)) return true;
  if (mode === 'off') return false;
  return Boolean(ft.isCrit) || ft.color === DAMAGE_TAKEN_COLOR;
}

export function renderFloatingTexts(
  ctx: CanvasRenderingContext2D,
  texts: readonly FloatingText[],
  camX: number,
  mode: 'all' | 'important' | 'off' = 'all',
): void {
  for (let i = 0; i < texts.length; i++) {
    const ft = texts[i];
    if (!showFloatingText(ft, mode)) continue;
    const t = clamp01(ft.age / Math.max(0.01, ft.maxAge));
    const alpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
    const sx = ft.x - camX;
    const sy = ft.y - ft.z;
    const px = Math.round(18 * ft.scale * (ft.isCrit ? 1.2 : 1));

    ctx.save();
    ctx.globalAlpha = clamp01(alpha);
    ctx.font = `900 ${px}px Inter, "PingFang SC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(8, 6, 14, 0.92)';
    ctx.strokeText(ft.text, sx, sy);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, sx, sy);
    ctx.restore();
  }
}
