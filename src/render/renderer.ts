import type { Actor, DestructibleProp, LootDrop, ProjectileEntity } from '../types.ts';
import { ELITE_AFFIXES } from '../systems/elite-affixes.ts';
import {
  FLOOR_MAX_Y,
  FLOOR_MIN_Y,
  FORGE_CONFIG,
  RARITY_META,
  STAGE_H,
  STAGE_W,
  WORLD_ROOM_W,
} from '../data/constants.ts';
import type { CombatWorld } from '../engine/world.ts';
import { getWeaponAuraTier } from '../systems/loot-forge.ts';
import { assets } from './assets.ts';
import { glow } from './quality.ts';
import { composeClassSkin, getTintedSprite, hslHex } from './skins.ts';
import { getClassDef } from '../data/classes.ts';
import type { SkinDef } from '../monetization/catalog.ts';

/** Player cosmetics chosen in the wardrobe (purely visual). */
const playerLook: { skin: SkinDef | null; auraColor: string | null; prism: boolean; title: { name: string; color: string } | null } = {
  skin: null,
  auraColor: null,
  prism: false,
  title: null,
};

export function setPlayerLook(look: {
  skin: SkinDef | null;
  auraColor: string | null;
  prism: boolean;
  title: { name: string; color: string } | null;
}): void {
  playerLook.skin = look.skin;
  playerLook.auraColor = look.auraColor;
  playerLook.prism = look.prism;
  playerLook.title = look.title;
}
import {
  renderAfterimages,
  renderFloatingTexts,
  renderFloorDecals,
  renderParticles,
  renderTelegraphs,
  renderVfxEvents,
  renderVoidRifts,
} from './vfx.ts';

type RenderableEntry =
  | { kind: 'actor'; y: number; actor: Actor }
  | { kind: 'prop'; y: number; prop: DestructibleProp }
  | { kind: 'loot'; y: number; loot: LootDrop }
  | { kind: 'proj'; y: number; proj: ProjectileEntity };

function drawSpriteCentered(
  ctx: CanvasRenderingContext2D,
  spriteKey: string,
  screenX: number,
  screenY: number,
  facing: 1 | -1,
  fallbackW: number,
  fallbackH: number,
  fallbackColor: string,
  opts?: {
    tiltRad?: number;
    bobY?: number;
    flash?: boolean;
    auraColor?: string;
    auraTier?: 0 | 7 | 10 | 12;
    superArmor?: boolean;
    frozen?: boolean;
    simTime?: number;
    skin?: SkinDef | null;
  },
): void {
  const asset = assets.get(spriteKey);
  const simTime = opts?.simTime ?? 0;

  // Hero +7/+10/+12 weapon aura behind sprite
  if (opts?.auraTier && opts.auraTier > 0 && opts.auraColor) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 1 + Math.sin(simTime * 6) * 0.1;
    const rad = (opts.auraTier === 12 ? 84 : opts.auraTier === 10 ? 70 : 58) * pulse;
    const grad = ctx.createRadialGradient(screenX, screenY - 76, 10, screenX, screenY - 76, rad);
    grad.addColorStop(0, opts.auraColor);
    grad.addColorStop(0.55, opts.auraColor + '55');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(screenX, screenY - 76, rad, 0, Math.PI * 2);
    ctx.fill();

    if (opts.auraTier >= 10) {
      ctx.strokeStyle = opts.auraColor;
      ctx.lineWidth = opts.auraTier === 12 ? 2.6 : 1.8;
      ctx.beginPath();
      ctx.ellipse(screenX, screenY - 12, 48 * pulse, 18 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.save();
  ctx.translate(screenX, screenY + (opts?.bobY ?? 0));
  if (opts?.tiltRad) ctx.rotate(opts.tiltRad);

  if (asset) {
    const targetH = asset.meta.targetHeight ?? fallbackH;
    const scale = targetH / Math.max(1, asset.img.naturalHeight);
    const drawW = asset.img.naturalWidth * scale;
    const drawH = asset.img.naturalHeight * scale;
    const ax = asset.meta.anchorX ?? 0.5;
    const ay = asset.meta.anchorY ?? 0.96;

    const flipFactor = asset.meta.flipDefault ? -facing : facing;
    ctx.scale(flipFactor, 1);

    if (opts?.superArmor) {
      ctx.shadowColor = '#ffb038';
      ctx.shadowBlur = glow(16);
    }

    const source = opts?.skin ? getTintedSprite(asset.img, opts.skin) : asset.img;
    ctx.drawImage(source, -drawW * ax, -drawH * ay, drawW, drawH);

    if (opts?.flash) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55;
      ctx.drawImage(source, -drawW * ax, -drawH * ay, drawW, drawH);
    }
  } else {
    ctx.fillStyle = opts?.flash ? '#ffffff' : fallbackColor;
    ctx.fillRect(-fallbackW * 0.5, -fallbackH, fallbackW, fallbackH);
  }
  ctx.restore();

  // Frost ice crystal overlay when frozen
  if (opts?.frozen) {
    ctx.save();
    ctx.translate(screenX, screenY - fallbackH * 0.45);
    ctx.fillStyle = 'rgba(140, 233, 255, 0.32)';
    ctx.strokeStyle = '#d4f7ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -fallbackH * 0.52);
    ctx.lineTo(fallbackW * 0.52, -fallbackH * 0.12);
    ctx.lineTo(fallbackW * 0.36, fallbackH * 0.48);
    ctx.lineTo(-fallbackW * 0.36, fallbackH * 0.48);
    ctx.lineTo(-fallbackW * 0.52, -fallbackH * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawGroundShadow(
  ctx: CanvasRenderingContext2D,
  screenX: number,
  groundY: number,
  z: number,
  radiusX: number,
): void {
  const heightScale = Math.max(0.4, 1 - z / 320);
  ctx.save();
  ctx.fillStyle = 'rgba(4, 3, 8, 0.55)';
  ctx.beginPath();
  ctx.ellipse(screenX, groundY, radiusX * heightScale, radiusX * 0.32 * heightScale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  bgKey: string,
  camX: number,
): void {
  const bg = assets.get(bgKey) ?? assets.get('bg-forest') ?? assets.get('bg-ruins');
  const horizonY = FLOOR_MIN_Y - 24;
  if (bg) {
    const imgW = bg.img.naturalWidth || STAGE_W;
    const imgH = bg.img.naturalHeight || STAGE_H;

    // 1) Upper sky/ruins backdrop keeps subtle atmospheric parallax
    const maxCam = Math.max(1, WORLD_ROOM_W - STAGE_W);
    const scrollRatio = Math.max(0, Math.min(1, camX / maxCam));
    const overhang = 180;
    const drawW = STAGE_W + overhang;
    const offsetX = -scrollRatio * overhang;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, STAGE_W, horizonY + 6);
    ctx.clip();
    ctx.drawImage(bg.img, offsetX, 0, drawW, STAGE_H);
    ctx.restore();

    // 2) Playable cobblestone floor locked 1:1 to world camera so props/loot never slide
    const srcY = Math.floor(imgH * (horizonY / STAGE_H));
    const srcH = Math.max(1, imgH - srcY);
    const dstH = STAGE_H - horizonY;
    const floorX = -Math.round(camX);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, horizonY, STAGE_W, dstH);
    ctx.clip();
    ctx.drawImage(bg.img, 0, srcY, imgW, srcH, floorX, horizonY, STAGE_W, dstH);
    ctx.save();
    ctx.translate(floorX + STAGE_W * 2, horizonY);
    ctx.scale(-1, 1);
    ctx.drawImage(bg.img, 0, srcY, imgW, srcH, 0, 0, STAGE_W, dstH);
    ctx.restore();
    ctx.restore();

    // Soft atmospheric blend across the horizon split
    ctx.save();
    const seamGrad = ctx.createLinearGradient(0, horizonY - 14, 0, horizonY + 14);
    seamGrad.addColorStop(0, 'rgba(10, 8, 16, 0)');
    seamGrad.addColorStop(0.5, 'rgba(10, 8, 16, 0.38)');
    seamGrad.addColorStop(1, 'rgba(10, 8, 16, 0)');
    ctx.fillStyle = seamGrad;
    ctx.fillRect(0, horizonY - 14, STAGE_W, 28);
    ctx.restore();
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, STAGE_H);
    grad.addColorStop(0, '#160f24');
    grad.addColorStop(0.6, '#23162d');
    grad.addColorStop(1, '#0d0a12');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  }

  // Subtle floor boundary depth vignette
  ctx.save();
  const floorGrad = ctx.createLinearGradient(0, FLOOR_MIN_Y - 12, 0, STAGE_H);
  floorGrad.addColorStop(0, 'rgba(10, 8, 16, 0.18)');
  floorGrad.addColorStop(0.2, 'rgba(10, 8, 16, 0)');
  floorGrad.addColorStop(1, 'rgba(5, 4, 9, 0.42)');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, FLOOR_MIN_Y - 12, STAGE_W, STAGE_H - FLOOR_MIN_Y + 12);

  // Subtle lane horizon highlight
  ctx.strokeStyle = 'rgba(217, 167, 74, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, FLOOR_MIN_Y);
  ctx.lineTo(STAGE_W, FLOOR_MIN_Y);
  ctx.moveTo(0, FLOOR_MAX_Y + 6);
  ctx.lineTo(STAGE_W, FLOOR_MAX_Y + 6);
  ctx.stroke();
  ctx.restore();
}

function renderActor(
  ctx: CanvasRenderingContext2D,
  actor: Actor,
  camX: number,
  simTime: number,
): void {
  if (actor.state === 'dead' && actor.hp <= 0) return;

  const sx = actor.x - camX;
  const groundY = actor.y;
  const sy = actor.y - actor.z;

  drawGroundShadow(ctx, sx, groundY, actor.z, actor.isBoss ? 68 : 34);

  // 4-phase alternating walk stride modulation
  let bobY = 0;
  let tiltRad = 0;
  if (actor.state === 'walk' || actor.state === 'dash') {
    if (actor.walkPhase === 1) {
      bobY = -4;
      tiltRad = actor.facing * 0.035;
    } else if (actor.walkPhase === 3) {
      bobY = -4;
      tiltRad = actor.facing * -0.035;
    }
  } else if (actor.state === 'idle') {
    bobY = Math.sin(simTime * 3.2 + actor.id) * 1.5;
  }

  let auraTier: 0 | 7 | 10 | 12 = actor.isPlayer ? getWeaponAuraTier(actor.weaponEnhanceLevel) : 0;
  let auraColor: string | undefined = auraTier > 0 ? FORGE_CONFIG.auraColors[auraTier] : undefined;
  if (actor.isPlayer && (playerLook.auraColor || playerLook.prism)) {
    // Cosmetic aura: recolours the forge aura, and shows a soft one even without +7.
    if (auraTier === 0) auraTier = 7;
    auraColor = playerLook.prism ? hslHex((simTime * 90) % 360, 0.9, 0.6) : (playerLook.auraColor ?? undefined);
  }

  if (!actor.isPlayer && actor.enemyId === 'abyss_demon') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 1 + Math.sin(simTime * 4.5 + actor.id) * 0.1;
    const rad = 64 * pulse;
    const grad = ctx.createRadialGradient(sx, sy - 74, 8, sx, sy - 74, rad);
    grad.addColorStop(0, 'rgba(180, 107, 255, 0.42)');
    grad.addColorStop(0.6, 'rgba(104, 34, 178, 0.2)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sx, sy - 74, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawSpriteCentered(
    ctx,
    actor.spriteKey,
    sx,
    sy,
    actor.facing,
    actor.width,
    actor.height,
    actor.isPlayer ? '#4fd2ff' : actor.isBoss ? '#ff3b56' : '#85c46c',
    {
      bobY,
      tiltRad,
      flash: actor.flashTimer > 0,
      auraTier,
      auraColor,
      superArmor: actor.superArmor || actor.superArmorTimer > 0,
      frozen: actor.freezeTimer > 0,
      simTime,
      skin:
        actor.isPlayer && actor.classId
          ? composeClassSkin(getClassDef(actor.classId), playerLook.skin)
          : null,
    },
  );

  if (actor.isPlayer && playerLook.title && actor.hp > 0) {
    ctx.save();
    ctx.font = 'bold 13px "Noto Sans SC", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    const ty = sy - actor.height - 18;
    ctx.strokeText(`【${playerLook.title.name}】`, sx, ty);
    ctx.fillStyle = playerLook.title.color;
    ctx.fillText(`【${playerLook.title.name}】`, sx, ty);
    ctx.restore();
  }

  // Status badges & Enemy overhead HP bar (non-boss)
  if (!actor.isPlayer && !actor.isBoss && actor.hp > 0) {
    const barW = actor.isElite ? 82 : 56;
    const barH = 6;
    const bx = sx - barW * 0.5;
    const by = sy - actor.height - 16;
    const pct = Math.max(0, Math.min(1, actor.hp / Math.max(1, actor.maxHp)));

    ctx.save();
    ctx.fillStyle = 'rgba(8, 6, 12, 0.85)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = actor.isTreasure
      ? '#ffd24c'
      : actor.isElite
        ? '#b46bff'
        : '#ff425e';
    ctx.fillRect(bx, by, barW * pct, barH);
    if ((actor.shieldHp ?? 0) > 0 && (actor.shieldMax ?? 0) > 0) {
      const spct = Math.min(1, (actor.shieldHp ?? 0) / (actor.shieldMax ?? 1));
      ctx.fillStyle = '#7fd4ff';
      ctx.fillRect(bx, by - 4, barW * spct, 3);
    }

    // Status pills
    const tags: string[] = [];
    if (actor.freezeTimer > 0) tags.push('❄冻');
    else if (actor.chillStacks > 0) tags.push(`寒${actor.chillStacks}`);
    if (actor.bleedTimer > 0) tags.push('●血');
    if (actor.shockTimer > 0) tags.push('⚡电');
    if (actor.voidMarkTimer > 0) tags.push('❖虚');

    if (tags.length > 0 || actor.isTreasure || actor.isElite) {
      ctx.font = '700 11px Inter, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = actor.isTreasure ? '#ffe484' : '#f5efe6';
      const affixTags = (actor.eliteAffixes ?? []).map((a) => ELITE_AFFIXES[a].tag).join('');
      const prefix = actor.isTreasure
        ? '★宝藏哥布林 '
        : actor.isElite
          ? affixTags
            ? `★精英【${affixTags}】 `
            : '★精英 '
          : '';
      ctx.fillText(`${prefix}${tags.join(' ')}`, sx, by - 5);
    }
    ctx.restore();
  }
}

function renderProp(
  ctx: CanvasRenderingContext2D,
  prop: DestructibleProp,
  camX: number,
  simTime: number,
): void {
  if (prop.hp <= 0 && prop.kind !== 'abyss_pillar') return;
  if (prop.kind === 'abyss_pillar' && prop.cleared) return;

  const sx = prop.x - camX;
  const sy = prop.y;
  drawGroundShadow(ctx, sx, sy, 0, prop.kind === 'abyss_pillar' ? 48 : 28);

  if (prop.kind === 'abyss_pillar') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 1 + Math.sin(simTime * 4) * 0.12;
    const grad = ctx.createRadialGradient(sx, sy - 95, 10, sx, sy - 95, 120 * pulse);
    grad.addColorStop(0, prop.activated ? 'rgba(255, 176, 56, 0.55)' : 'rgba(180, 107, 255, 0.55)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sx, sy - 95, 120 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawSpriteCentered(
    ctx,
    prop.spriteKey,
    sx,
    sy,
    1,
    prop.width,
    prop.kind === 'abyss_pillar' ? 216 : 76,
    prop.kind === 'abyss_pillar' ? '#b46bff' : '#9c6e3d',
    { flash: prop.flashTimer > 0, simTime },
  );

  if (prop.hp > 0 && prop.hp < prop.maxHp) {
    const w = prop.kind === 'abyss_pillar' ? 92 : 48;
    const h = 6;
    const pct = Math.max(0, Math.min(1, prop.hp / Math.max(1, prop.maxHp)));
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.8)';
    ctx.fillRect(sx - w * 0.5, sy - (prop.kind === 'abyss_pillar' ? 225 : 88), w, h);
    ctx.fillStyle = prop.kind === 'abyss_pillar' ? '#c27dff' : '#e0a952';
    ctx.fillRect(sx - w * 0.5, sy - (prop.kind === 'abyss_pillar' ? 225 : 88), w * pct, h);
    ctx.restore();
  }
}

function renderLoot(
  ctx: CanvasRenderingContext2D,
  loot: LootDrop,
  camX: number,
  simTime: number,
): void {
  if (loot.pickedUp) return;
  const sx = loot.x - camX;
  const groundY = loot.y;
  const bob =
    loot.kind === 'equipment' && loot.z <= 0
      ? Math.sin(simTime * 4 + loot.id) * 2.5
      : 0;
  const sy = loot.y - loot.z + bob;

  drawGroundShadow(ctx, sx, groundY, loot.z, 18);

  // Epic / Unique / Mythic drop beam!
  if (loot.kind === 'equipment' && loot.rarity && loot.rarity !== 'common') {
    const color = RARITY_META[loot.rarity].color;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const grad = ctx.createLinearGradient(sx - 24, 0, sx + 24, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = loot.rarity === 'epic' || loot.rarity === 'mythic' ? 0.58 : 0.35;
    ctx.fillStyle = grad;
    ctx.fillRect(sx - 24, groundY - 340, 48, 340);
    ctx.restore();
  }

  const asset = assets.get(loot.spriteKey);
  if (asset) {
    const targetH = asset.meta.targetHeight ?? 38;
    const scale = targetH / Math.max(1, asset.img.naturalHeight);
    const drawW = asset.img.naturalWidth * scale;
    const drawH = asset.img.naturalHeight * scale;
    ctx.drawImage(asset.img, sx - drawW * 0.5, sy - drawH * 0.96, drawW, drawH);
  } else {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const color =
      loot.kind === 'crystals'
        ? '#b46bff'
        : loot.kind === 'souls'
          ? '#4fd2ff'
          : '#ffd24c';
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(sx, sy - 16, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (loot.item) {
    ctx.save();
    ctx.font = '800 11px Inter, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = RARITY_META[loot.item.rarity].color;
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    ctx.lineWidth = 3;
    ctx.strokeText(loot.item.name, sx, sy - 50);
    ctx.fillText(loot.item.name, sx, sy - 50);
    ctx.restore();
  }
}

function renderProjectile(
  ctx: CanvasRenderingContext2D,
  proj: ProjectileEntity,
  camX: number,
): void {
  const sx = proj.x - camX;
  const sy = proj.y - proj.z - 42;
  const speed = Math.hypot(proj.vx, proj.vy);
  const dirX = speed > 1 ? proj.vx / speed : proj.vx >= 0 ? 1 : -1;
  const dirY = speed > 1 ? proj.vy / speed : 0;
  const tailLen = Math.max(proj.radius * 2.2, 34);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Directional comet energy trail
  const tailGrad = ctx.createLinearGradient(
    sx,
    sy,
    sx - dirX * tailLen,
    sy - dirY * tailLen,
  );
  tailGrad.addColorStop(0, proj.color);
  tailGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.strokeStyle = tailGrad;
  ctx.lineWidth = proj.radius * 1.15;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx - dirX * tailLen, sy - dirY * tailLen);
  ctx.stroke();

  // Outer flare
  const grad = ctx.createRadialGradient(sx, sy, 2, sx, sy, proj.radius * 1.6);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.35, proj.color);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(sx, sy, proj.radius * 1.6, 0, Math.PI * 2);
  ctx.fill();

  // Bright star core
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(sx, sy, proj.radius * 0.72, proj.radius * 0.24, Math.atan2(dirY, dirX), 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(sx, sy, proj.radius * 0.24, proj.radius * 0.72, Math.atan2(dirY, dirX), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function renderAwakeningSpeedLines(
  ctx: CanvasRenderingContext2D,
  timer: number,
  simTime: number,
): void {
  if (timer <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.min(0.65, timer * 0.9);
  ctx.strokeStyle = '#ffd56b';
  ctx.lineWidth = 3;
  for (let i = 0; i < 22; i++) {
    const y = ((i * 37 + simTime * 900) % STAGE_H);
    const len = 140 + ((i * 73) % 240);
    const x = i % 2 === 0 ? 0 : STAGE_W - len;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y);
    ctx.stroke();
  }
  ctx.restore();
}

export function renderCombatWorld(
  ctx: CanvasRenderingContext2D,
  world: CombatWorld,
): void {
  ctx.save();

  // Camera shake
  const shakeAmt = world.shakeTimer > 0 ? Math.min(10, world.shakeTimer * 36) : 0;
  const shakeX = shakeAmt > 0 ? Math.sin(world.simTime * 95) * shakeAmt : 0;
  const shakeY = shakeAmt > 0 ? Math.cos(world.simTime * 82) * shakeAmt * 0.6 : 0;
  ctx.translate(shakeX, shakeY);

  const camX = Math.round(world.cameraX);
  drawBackground(ctx, world.bgKey, camX);

  renderFloorDecals(ctx, world.decals, camX);
  renderTelegraphs(ctx, world.telegraphs, camX);
  renderVoidRifts(ctx, world.voidRifts, camX, world.simTime);

  // Depth-sorted entities
  const list: RenderableEntry[] = [];
  for (const p of world.props) list.push({ kind: 'prop', y: p.y, prop: p });
  for (const l of world.loots) list.push({ kind: 'loot', y: l.y, loot: l });
  for (const e of world.enemies) list.push({ kind: 'actor', y: e.y, actor: e });
  list.push({ kind: 'actor', y: world.player.y, actor: world.player });
  for (const pr of world.projectiles) list.push({ kind: 'proj', y: pr.y, proj: pr });

  list.sort((a, b) => a.y - b.y);

  for (let i = 0; i < list.length; i++) {
    const entry = list[i];
    if (entry.kind === 'prop') renderProp(ctx, entry.prop, camX, world.simTime);
    else if (entry.kind === 'loot') renderLoot(ctx, entry.loot, camX, world.simTime);
    else if (entry.kind === 'actor') renderActor(ctx, entry.actor, camX, world.simTime);
    else renderProjectile(ctx, entry.proj, camX);
  }

  renderAfterimages(ctx, world.afterimages, camX);
  renderVfxEvents(ctx, world.vfxEvents, camX, world.simTime);
  renderParticles(ctx, world.particles, camX);
  renderFloatingTexts(ctx, world.floatingTexts, camX);
  renderAwakeningSpeedLines(ctx, world.awakeningCutInTimer, world.simTime);

  ctx.restore();

  renderDangerOverlay(ctx, world);
}

/** Red edge flash on taking damage, plus a slow pulsing vignette while HP is low. */
function renderDangerOverlay(ctx: CanvasRenderingContext2D, world: CombatWorld): void {
  const p = world.player;
  const hpPct = p.maxHp > 0 ? p.hp / p.maxHp : 1;
  let alpha = 0;
  if (world.hurtFlashTimer > 0) alpha = Math.max(alpha, Math.min(0.55, world.hurtFlashTimer * 1.7));
  if (p.hp > 0 && hpPct < 0.3) {
    const pulse = 0.5 + 0.5 * Math.sin(world.simTime * 5);
    alpha = Math.max(alpha, (0.3 - hpPct) / 0.3 * 0.28 + pulse * 0.1);
  }
  if (alpha <= 0.01) return;
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32, w / 2, h / 2, Math.max(w, h) * 0.72);
  g.addColorStop(0, 'rgba(180,0,20,0)');
  g.addColorStop(1, `rgba(200,10,30,${alpha.toFixed(3)})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}
