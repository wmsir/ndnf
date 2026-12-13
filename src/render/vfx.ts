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
    ctx.globalAlpha = alpha * 0.65;
    ctx.globalCompositeOperation = 'lighter';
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

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade;

    if (ev.kind === 'slash') {
      const spriteAsset = ev.spriteKey ? assets.get(ev.spriteKey) : undefined;
      if (spriteAsset) {
        const w = (ev.radius ?? 140) * 1.4;
        const h = w * (spriteAsset.img.naturalHeight / Math.max(1, spriteAsset.img.naturalWidth));
        ctx.translate(sx, sy - 64);
        ctx.scale(ev.facing ?? 1, 1);
        ctx.drawImage(spriteAsset.img, -w * 0.4, -h * 0.5, w, h);
      } else {
        const radius = (ev.radius ?? 95) * (0.85 + p * 0.35);
        ctx.translate(sx, sy - 68);
        ctx.scale(ev.facing ?? 1, 1);
        ctx.strokeStyle = ev.color || '#ff5268';
        ctx.lineWidth = 10 * fade;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, radius, -0.95, 0.95);
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3 * fade;
        ctx.beginPath();
        ctx.arc(4, 0, radius * 0.94, -0.8, 0.8);
        ctx.stroke();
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

export function renderFloatingTexts(
  ctx: CanvasRenderingContext2D,
  texts: readonly FloatingText[],
  camX: number
): void {
  for (let i = 0; i < texts.length; i++) {
    const ft = texts[i];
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
