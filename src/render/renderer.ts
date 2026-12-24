import type {
  Actor,
  ContraCapsuleEntity,
  ContraHazardZone,
  ContraPlatform,
  ContraPowerupDrop,
  ContraRescuePod,
  DestructibleProp,
  LootDrop,
  ProjectileEntity,
  RoomHazardEntity,
} from '../types.ts';
import { CONTRA_POWERUP_META } from '../systems/contra.ts';
import { ELITE_AFFIXES } from '../systems/elite-affixes.ts';
import {
  DASH_CADENCE_PX,
  FLOOR_MAX_Y,
  FLOOR_MIN_Y,
  FORGE_CONFIG,
  RARITY_META,
  STAGE_H,
  STAGE_W,
  WALK_CADENCE_PX,
  WORLD_ROOM_W,
} from '../data/constants.ts';
import type { CombatWorld } from '../engine/world.ts';
import { getAnyMoveDef, isExecuteWindow } from '../engine/combat.ts';
import { getComboFeverBonus } from '../systems/engagement.ts';
import { getWeaponAuraTier } from '../systems/loot-forge.ts';
import { assets } from './assets.ts';
import {
  clearGlowCache,
  drawBottomStageFade,
  drawDangerVignette,
  drawLinearRampStamp,
  drawRadialGlowStamp,
} from './glow-cache.ts';
import { renderQuality } from './quality.ts';
import { composeClassSkin, getTintedSprite, hslHex } from './skins.ts';
import { getClassDef } from '../data/classes.ts';
import type { SkinDef } from '../monetization/catalog.ts';

export interface PlayerTrailLook {
  id: string;
  primaryColor: string;
  secondaryColor: string;
}

/** Player cosmetics chosen in the wardrobe (purely visual). */
const playerLook: {
  skin: SkinDef | null;
  auraColor: string | null;
  prism: boolean;
  title: { name: string; color: string } | null;
  trail: PlayerTrailLook | null;
} = {
  skin: null,
  auraColor: null,
  prism: false,
  title: null,
  trail: null,
};

export function setPlayerLook(look: {
  skin: SkinDef | null;
  auraColor: string | null;
  prism: boolean;
  title: { name: string; color: string } | null;
  trail?: PlayerTrailLook | null;
}): void {
  playerLook.skin = look.skin;
  playerLook.auraColor = look.auraColor;
  playerLook.prism = look.prism;
  playerLook.title = look.title;
  playerLook.trail = look.trail ?? null;
}

export function getPlayerTrailLook(): PlayerTrailLook | null {
  return playerLook.trail;
}

interface TrailSample {
  x: number;
  y: number;
  z: number;
  time: number;
  intensity: number;
}

const MAX_TRAIL_SAMPLES = 14;
const TRAIL_SAMPLE_LIFE = 0.36;
let playerTrailSamples: TrailSample[] = [];
let lastTrailSimTime = -1;

function updatePlayerTrailSamples(
  player: Actor,
  simTime: number,
  comboCount: number,
  feverTier: number,
): void {
  const trail = playerLook.trail;
  if (!trail || trail.id === 'default' || player.hp <= 0 || player.state === 'dead') {
    if (playerTrailSamples.length > 0) playerTrailSamples = [];
    lastTrailSimTime = simTime;
    return;
  }

  if (simTime < lastTrailSimTime || simTime - lastTrailSimTime > 0.35) {
    playerTrailSamples = [];
  }
  lastTrailSimTime = simTime;

  // Prune expired points
  while (
    playerTrailSamples.length > 0 &&
    simTime - playerTrailSamples[0].time > TRAIL_SAMPLE_LIFE
  ) {
    playerTrailSamples.shift();
  }

  const speed = Math.hypot(player.vx, player.vy);
  const isDashOrAir = player.state === 'dash' || player.z > 10 || player.state === 'jump';
  const isLunge = (player.state === 'attack' || player.state === 'skill') && speed > 165;
  const isHighCombo = (comboCount >= 10 || feverTier >= 2) && speed > 65;

  if (!isDashOrAir && !isLunge && !isHighCombo) {
    return;
  }

  const last = playerTrailSamples[playerTrailSamples.length - 1];
  if (last) {
    const jumpDist = Math.hypot(player.x - last.x, player.y - last.y);
    if (jumpDist > 260) {
      playerTrailSamples = [];
    } else if (jumpDist < 10 && Math.abs(player.z - last.z) < 8 && simTime - last.time < 0.025) {
      return;
    }
  }

  const intensity = isDashOrAir ? 1 : isLunge ? 0.9 : 0.72;
  playerTrailSamples.push({
    x: player.x,
    y: player.y,
    z: player.z,
    time: simTime,
    intensity,
  });
  if (playerTrailSamples.length > MAX_TRAIL_SAMPLES) {
    playerTrailSamples.shift();
  }
}

function renderPlayerCosmeticTrail(
  ctx: CanvasRenderingContext2D,
  camX: number,
  simTime: number,
  reduceFlash: boolean,
): void {
  const trail = playerLook.trail;
  if (!trail || trail.id === 'default' || playerTrailSamples.length < 2) return;

  const alphaCap = reduceFlash ? 0.32 : 0.85;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (renderQuality.low) {
    // Low quality mode: single lightweight tapered ribbon with zero shadows or particles
    ctx.strokeStyle = trail.primaryColor;
    ctx.globalAlpha = Math.min(alphaCap, 0.45);
    ctx.lineWidth = 7;
    ctx.beginPath();
    for (let i = 0; i < playerTrailSamples.length; i++) {
      const pt = playerTrailSamples[i];
      const sx = pt.x - camX;
      const sy = pt.y - pt.z - 64;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Dual-tone tapered energy ribbons (upper shoulder ribbon + lower waist ribbon)
  for (let i = 1; i < playerTrailSamples.length; i++) {
    const p0 = playerTrailSamples[i - 1];
    const p1 = playerTrailSamples[i];
    const ageRatio = 1 - Math.min(1, (simTime - p1.time) / TRAIL_SAMPLE_LIFE);
    const prog = i / (playerTrailSamples.length - 1);
    const segAlpha = Math.min(alphaCap, ageRatio * prog * p1.intensity * 0.78);
    if (segAlpha <= 0.02) continue;

    const x0 = p0.x - camX;
    const y0 = p0.y - p0.z - 66;
    const x1 = p1.x - camX;
    const y1 = p1.y - p1.z - 66;

    // Outer primary glow ribbon
    ctx.strokeStyle = trail.primaryColor;
    ctx.globalAlpha = segAlpha * 0.62;
    ctx.lineWidth = 4 + prog * 16;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // Inner bright secondary ribbon
    ctx.strokeStyle = trail.secondaryColor;
    ctx.globalAlpha = segAlpha * 0.88;
    ctx.lineWidth = 1.6 + prog * 6;
    ctx.beginPath();
    ctx.moveTo(x0, y0 + 12);
    ctx.lineTo(x1, y1 + 12);
    ctx.stroke();

    // Motif accents per trail style
    if (i % 2 === 0 && !reduceFlash) {
      const wave = Math.sin(simTime * 18 + i * 1.9);
      if (trail.id === 'trail_meteor') {
        ctx.fillStyle = i % 4 === 0 ? '#ffffff' : trail.secondaryColor;
        ctx.globalAlpha = segAlpha;
        const r = 2.4 + prog * 3.2;
        ctx.beginPath();
        ctx.arc(x1, y1 - 8 + wave * 9, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (trail.id === 'trail_frost') {
        ctx.strokeStyle = '#e8fcff';
        ctx.fillStyle = trail.secondaryColor;
        ctx.globalAlpha = segAlpha * 0.92;
        ctx.lineWidth = 1.4;
        const r = 4 + prog * 3.5;
        const cy = y1 + wave * 10;
        ctx.beginPath();
        ctx.moveTo(x1, cy - r);
        ctx.lineTo(x1 + r * 0.7, cy);
        ctx.lineTo(x1, cy + r);
        ctx.lineTo(x1 - r * 0.7, cy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (trail.id === 'trail_void') {
        ctx.strokeStyle = trail.secondaryColor;
        ctx.globalAlpha = segAlpha * 0.9;
        ctx.lineWidth = 2;
        const mx = (x0 + x1) * 0.5;
        const my = (y0 + y1) * 0.5 + wave * 14;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(mx, my);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      } else {
        ctx.fillStyle = trail.secondaryColor;
        ctx.globalAlpha = segAlpha * 0.85;
        ctx.beginPath();
        ctx.arc(x1, y1 + wave * 7, 2.2 + prog * 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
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

interface RenderableSlot {
  kind: 'actor' | 'prop' | 'loot' | 'proj';
  y: number;
  actor?: Actor;
  prop?: DestructibleProp;
  loot?: LootDrop;
  proj?: ProjectileEntity;
}

const renderList: RenderableSlot[] = [];
const bossAnchorScratch = { x: 0, y: 0, z: 0 };
const enemyTagScratch: string[] = [];

interface DrawSpriteOpts {
  tiltRad?: number;
  skewX?: number;
  offsetX?: number;
  bobY?: number;
  scaleX?: number;
  scaleY?: number;
  smearOffsetX?: number;
  smearAlpha?: number;
  smearTint?: string;
  rimColor?: string;
  flash?: boolean;
  auraColor?: string;
  auraTier?: 0 | 7 | 10 | 12;
  superArmor?: boolean;
  staggerBroken?: boolean;
  reduceFlash?: boolean;
  frozen?: boolean;
  simTime?: number;
  skin?: SkinDef | null;
}

const actorSpriteOpts: DrawSpriteOpts = {};

function pushRenderSlot(
  len: number,
  kind: RenderableSlot['kind'],
  y: number,
  actor?: Actor,
  prop?: DestructibleProp,
  loot?: LootDrop,
  proj?: ProjectileEntity,
): number {
  let slot = renderList[len];
  if (!slot) {
    slot = { kind, y, actor, prop, loot, proj };
    renderList[len] = slot;
  } else {
    slot.kind = kind;
    slot.y = y;
    slot.actor = actor;
    slot.prop = prop;
    slot.loot = loot;
    slot.proj = proj;
  }
  return len + 1;
}

/** Optional accessibility controls exposed on CombatWorld (read safely even before engine patch). */
interface WorldAccessibilityFields {
  hitstopScale?: number;
  screenShakeScale?: number;
  showDamageNumbers?: boolean;
  reduceFlash?: boolean;
}

/** Spectral cool-blue tint for Act 2 Abyss Lord Projection to separate it cleanly from Act 3 Finale. */
const PROJECTION_BOSS_SKIN: SkinDef = {
  id: 'boss_projection',
  name: 'projection',
  hueDeg: 185,
  saturation: 1.12,
  brightness: 1.15,
  requires: null,
  swatch: '#66d9ff',
};

/** Deep cobalt-gold tint for Shield Warden & storm-violet tint for Abyss Caller when sharing base frames. */
const SHIELD_WARDEN_SKIN: SkinDef = {
  id: 'shield_warden_tint',
  name: 'shield_warden',
  hueDeg: 175,
  saturation: 0.95,
  brightness: 1.05,
  requires: null,
  swatch: '#5ec8ff',
};

const ABYSS_CALLER_SKIN: SkinDef = {
  id: 'abyss_caller_tint',
  name: 'abyss_caller',
  hueDeg: 255,
  saturation: 1.2,
  brightness: 1.08,
  requires: null,
  swatch: '#c27dff',
};

const MAX_PANORAMA_CACHE = 4;
const panoramaCache = new Map<string, HTMLCanvasElement>();
const assaultTileCache = new Map<
  string,
  { normal: HTMLCanvasElement; mirrored: HTMLCanvasElement }
>();

export function clearPanoramaCache(): void {
  for (const pano of panoramaCache.values()) {
    pano.width = 0;
    pano.height = 0;
  }
  panoramaCache.clear();
  for (const pair of assaultTileCache.values()) {
    pair.normal.width = 0;
    pair.normal.height = 0;
    pair.mirrored.width = 0;
    pair.mirrored.height = 0;
  }
  assaultTileCache.clear();
  clearGlowCache();
}

function getAssaultBgTiles(
  bgKey: string,
  img: HTMLImageElement,
): { normal: HTMLCanvasElement; mirrored: HTMLCanvasElement } | null {
  if (typeof document === 'undefined' || !img.naturalWidth || !img.naturalHeight) {
    return null;
  }
  const cacheKey = `${bgKey}:${img.currentSrc || img.src}`;
  const cached = assaultTileCache.get(cacheKey);
  if (cached) {
    assaultTileCache.delete(cacheKey);
    assaultTileCache.set(cacheKey, cached);
    return cached;
  }

  const normal = document.createElement('canvas');
  normal.width = STAGE_W;
  normal.height = STAGE_H;
  const nCtx = normal.getContext('2d');
  if (!nCtx) return null;
  nCtx.drawImage(img, 0, 0, STAGE_W, STAGE_H);

  const mirrored = document.createElement('canvas');
  mirrored.width = STAGE_W;
  mirrored.height = STAGE_H;
  const mCtx = mirrored.getContext('2d');
  if (!mCtx) {
    normal.width = 0;
    normal.height = 0;
    return null;
  }
  mCtx.translate(STAGE_W, 0);
  mCtx.scale(-1, 1);
  mCtx.drawImage(normal, 0, 0);

  if (assaultTileCache.size >= MAX_PANORAMA_CACHE) {
    const oldestKey = assaultTileCache.keys().next().value;
    if (oldestKey !== undefined) {
      const old = assaultTileCache.get(oldestKey);
      if (old) {
        old.normal.width = 0;
        old.normal.height = 0;
        old.mirrored.width = 0;
        old.mirrored.height = 0;
      }
      assaultTileCache.delete(oldestKey);
    }
  }
  const pair = { normal, mirrored };
  assaultTileCache.set(cacheKey, pair);
  return pair;
}

function getRoomPanorama(
  bgKey: string,
  img: HTMLImageElement,
): HTMLCanvasElement | null {
  if (typeof document === 'undefined' || !img.naturalWidth || !img.naturalHeight) {
    return null;
  }
  const cacheKey = `${bgKey}:${img.currentSrc || img.src}`;
  const cached = panoramaCache.get(cacheKey);
  if (cached) {
    // Refresh LRU recency
    panoramaCache.delete(cacheKey);
    panoramaCache.set(cacheKey, cached);
    return cached;
  }

  const pano = document.createElement('canvas');
  pano.width = WORLD_ROOM_W;
  pano.height = STAGE_H;
  const pCtx = pano.getContext('2d');
  if (!pCtx) return null;

  // Base tile covers 0..STAGE_W seamlessly
  pCtx.drawImage(img, 0, 0, STAGE_W, STAGE_H);

  // Feathered second tile covers 1020..1920 with uniform lighting direction and zero cut seam
  const overlap = 260;
  const extStart = STAGE_W - overlap;
  const extCanvas = document.createElement('canvas');
  extCanvas.width = STAGE_W;
  extCanvas.height = STAGE_H;
  const eCtx = extCanvas.getContext('2d');
  if (eCtx) {
    eCtx.drawImage(img, 0, 0, STAGE_W, STAGE_H);
    eCtx.globalCompositeOperation = 'destination-in';
    const mask = eCtx.createLinearGradient(0, 0, overlap, 0);
    mask.addColorStop(0, 'rgba(0, 0, 0, 0)');
    mask.addColorStop(0.5, 'rgba(0, 0, 0, 0.52)');
    mask.addColorStop(1, 'rgba(0, 0, 0, 1)');
    eCtx.fillStyle = mask;
    eCtx.fillRect(0, 0, STAGE_W, STAGE_H);
    pCtx.drawImage(extCanvas, extStart, 0);
  } else {
    pCtx.drawImage(img, extStart, 0, STAGE_W, STAGE_H);
  }
  // Free temporary scratch canvas backing texture immediately
  extCanvas.width = 0;
  extCanvas.height = 0;

  if (panoramaCache.size >= MAX_PANORAMA_CACHE) {
    const oldestKey = panoramaCache.keys().next().value;
    if (oldestKey !== undefined) {
      const old = panoramaCache.get(oldestKey);
      if (old) {
        old.width = 0;
        old.height = 0;
      }
      panoramaCache.delete(oldestKey);
    }
  }
  panoramaCache.set(cacheKey, pano);
  return pano;
}

function drawSpriteCentered(
  ctx: CanvasRenderingContext2D,
  spriteKey: string,
  screenX: number,
  screenY: number,
  facing: 1 | -1,
  fallbackW: number,
  fallbackH: number,
  fallbackColor: string,
  opts?: DrawSpriteOpts,
): void {
  const asset = assets.get(spriteKey);
  const simTime = opts?.simTime ?? 0;
  const drawX = screenX + (opts?.offsetX ?? 0);

  // Hero +7/+10/+12 weapon aura behind sprite
  if (opts?.auraTier && opts.auraTier > 0 && opts.auraColor) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 1 + Math.sin(simTime * 6) * 0.1;
    const rad = (opts.auraTier === 12 ? 84 : opts.auraTier === 10 ? 70 : 58) * pulse;
    drawRadialGlowStamp(ctx, drawX, screenY - 76, rad, rad, opts.auraColor, 0.72, 'soft');

    if (opts.auraTier >= 10) {
      ctx.strokeStyle = opts.auraColor;
      ctx.lineWidth = opts.auraTier === 12 ? 2.6 : 1.8;
      ctx.beginPath();
      ctx.ellipse(drawX, screenY - 12, 48 * pulse, 18 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Trailing phantom motion-smear behind fast strikes / skills / sprints (zero shadowBlur)
  if (asset && opts?.smearOffsetX && (opts.smearAlpha ?? 0) > 0.02 && !renderQuality.low) {
    const targetH = asset.meta.targetHeight ?? fallbackH;
    const scale = targetH / Math.max(1, asset.img.naturalHeight);
    const drawW = asset.img.naturalWidth * scale;
    const drawH = asset.img.naturalHeight * scale;
    const ax = asset.meta.anchorX ?? 0.5;
    const ay = asset.meta.anchorY ?? 0.96;
    const flipFactor = asset.meta.flipDefault ? -facing : facing;
    const source = opts.skin ? getTintedSprite(asset.img, opts.skin) : asset.img;
    ctx.save();
    ctx.translate(drawX + opts.smearOffsetX, screenY + (opts.bobY ?? 0));
    if (opts.tiltRad) ctx.rotate(opts.tiltRad);
    if (opts.skewX) ctx.transform(1, 0, opts.skewX, 1, 0, 0);
    ctx.scale(flipFactor * (opts.scaleX ?? 1), opts.scaleY ?? 1);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = opts.smearAlpha ?? 0.32;
    ctx.drawImage(source, -drawW * ax, -drawH * ay, drawW, drawH);
    ctx.restore();
  }

  // Zero-blur additive silhouette halo for Super Armor (replaces costly per-sprite shadowBlur)
  if (!renderQuality.low && opts?.superArmor && !opts.staggerBroken) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const rX = Math.max(36, fallbackW * 0.65);
    const rY = Math.max(48, fallbackH * 0.48);
    ctx.strokeStyle = 'rgba(255, 184, 64, 0.72)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(drawX, screenY - fallbackH * 0.46 + (opts.bobY ?? 0), rX, rY, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(drawX, screenY + (opts?.bobY ?? 0));
  if (opts?.tiltRad) ctx.rotate(opts.tiltRad);
  if (opts?.skewX) ctx.transform(1, 0, opts.skewX, 1, 0, 0);

  if (asset) {
    const targetH = asset.meta.targetHeight ?? fallbackH;
    const scale = targetH / Math.max(1, asset.img.naturalHeight);
    const drawW = asset.img.naturalWidth * scale;
    const drawH = asset.img.naturalHeight * scale;
    const ax = asset.meta.anchorX ?? 0.5;
    const ay = asset.meta.anchorY ?? 0.96;

    const flipFactor = asset.meta.flipDefault ? -facing : facing;
    ctx.scale(flipFactor * (opts?.scaleX ?? 1), opts?.scaleY ?? 1);

    const source = opts?.skin ? getTintedSprite(asset.img, opts.skin) : asset.img;
    ctx.drawImage(source, -drawW * ax, -drawH * ay, drawW, drawH);

    if (opts?.flash) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = opts.reduceFlash ? 0.2 : 0.55;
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
  const heightScale = Math.max(0.36, 1 - z / 380);
  ctx.save();
  ctx.fillStyle = 'rgba(4, 3, 8, 0.55)';
  ctx.beginPath();
  ctx.ellipse(screenX, groundY, radiusX * heightScale, radiusX * 0.32 * heightScale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Zero-asset procedural gothic rune-armored Training Dummy (练功机关傀儡)
 * with spring hit-tilt wobble, calibrated target ring, and stagger/hit flash cues.
 */
function drawTrainingDummy(
  ctx: CanvasRenderingContext2D,
  actor: Actor,
  sx: number,
  sy: number,
  groundY: number,
  simTime: number,
  isStaggerBroken: boolean,
  reduceFlash: boolean,
): void {
  const flash = actor.flashTimer > 0;
  const hitWobble = flash
    ? Math.sin(simTime * 72) * 0.17
    : actor.hitstunTimer > 0
      ? Math.sin(simTime * 40) * 0.11
      : actor.state === 'walk'
        ? Math.sin(actor.walkPhase) * 0.05
        : Math.sin(simTime * 2.4) * 0.015;
  const coreColor = isStaggerBroken ? '#ffd24c' : flash ? '#ffffff' : '#4fd2ff';
  const pulse = 0.5 + 0.5 * Math.sin(simTime * 5.2);

  // Calibrated floor target ring
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = isStaggerBroken ? '#ffd24c' : '#58d8ff';
  ctx.globalAlpha = (reduceFlash ? 0.36 : 0.62) + pulse * 0.16;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(sx, groundY - 2, 50, 17, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#ffd24c';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.ellipse(sx, groundY - 2, 34, 11.5, 0, simTime * 1.4, simTime * 1.4 + Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // Construct body pivoted from base pedestal for responsive spring wobble
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(hitWobble);

  // Obsidian-iron pedestal & central forged shaft
  ctx.fillStyle = '#232836';
  ctx.strokeStyle = '#7c8aa3';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, -5, 28, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#333b4d';
  ctx.fillRect(-7, -56, 14, 52);
  ctx.strokeStyle = '#62708a';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-7, -56, 14, 52);

  // Crossbar training arms (wood-banded iron)
  ctx.fillStyle = '#5c3c28';
  ctx.strokeStyle = '#c49a56';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-44, -98, 88, 13, 5);
  ctx.fill();
  ctx.stroke();

  // Weighted end caps on arms
  ctx.fillStyle = '#3c4558';
  ctx.strokeStyle = '#b4c2d8';
  ctx.fillRect(-46, -101, 10, 19);
  ctx.strokeRect(-46, -101, 10, 19);
  ctx.fillRect(36, -101, 10, 19);
  ctx.strokeRect(36, -101, 10, 19);

  // Rune-armored torso cuirass
  ctx.fillStyle = flash && !reduceFlash ? '#fff2d6' : '#2d3446';
  ctx.strokeStyle = isStaggerBroken ? '#ffd24c' : '#d6a64c';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-24, -108);
  ctx.lineTo(24, -108);
  ctx.lineTo(18, -50);
  ctx.lineTo(-18, -50);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Layered shoulder pauldrons
  ctx.fillStyle = '#3a4359';
  ctx.strokeStyle = '#d6a64c';
  ctx.lineWidth = 2;
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(dir * 26, -102, 13, 10, dir * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Chest bullseye rune core
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawRadialGlowStamp(ctx, 0, -80, 26, 26, coreColor, flash ? 0.92 : 0.56, 'core');
  ctx.restore();
  ctx.strokeStyle = '#ffd24c';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, -80, 12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = coreColor;
  ctx.beginPath();
  ctx.arc(0, -80, 6.2, 0, Math.PI * 2);
  ctx.fill();

  // Iron sentinel helm + crest
  ctx.fillStyle = flash && !reduceFlash ? '#ffffff' : '#353f54';
  ctx.strokeStyle = '#d6a64c';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.roundRect(-15, -138, 30, 28, [12, 12, 6, 6]);
  ctx.fill();
  ctx.stroke();

  // Glowing visor slit
  ctx.fillStyle = coreColor;
  ctx.fillRect(-10, -126, 20, 4);

  // Brass crest fin
  ctx.fillStyle = '#d6a64c';
  ctx.beginPath();
  ctx.moveTo(0, -150);
  ctx.lineTo(6, -137);
  ctx.lineTo(-6, -137);
  ctx.closePath();
  ctx.fill();

  ctx.restore();

  // Frost ice crystal overlay when frozen
  if (actor.freezeTimer > 0) {
    ctx.save();
    ctx.translate(sx, sy - actor.height * 0.48);
    ctx.fillStyle = 'rgba(140, 233, 255, 0.32)';
    ctx.strokeStyle = '#d4f7ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -actor.height * 0.52);
    ctx.lineTo(actor.width * 0.52, -actor.height * 0.12);
    ctx.lineTo(actor.width * 0.36, actor.height * 0.48);
    ctx.lineTo(-actor.width * 0.36, actor.height * 0.48);
    ctx.lineTo(-actor.width * 0.52, -actor.height * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  bgKey: string,
  camX: number,
  simTime: number,
  roomWidth = WORLD_ROOM_W,
): void {
  const bg = assets.get(bgKey) ?? assets.get('bg-forest') ?? assets.get('bg-ruins');
  const floorX = -Math.round(camX);
  if (bg) {
    if (roomWidth > WORLD_ROOM_W) {
      // Blit pre-scaled & pre-mirrored 1280x720 cached tiles across 5400px Iron Assault stages (zero per-frame scaling!)
      const tileW = STAGE_W;
      const startTile = Math.max(0, Math.floor(camX / tileW));
      const endTile = Math.ceil((camX + STAGE_W) / tileW);
      const cachedTiles = getAssaultBgTiles(bgKey, bg.img);
      for (let t = startTile; t <= endTile; t++) {
        const dx = t * tileW - Math.round(camX);
        if (dx > STAGE_W || dx + tileW < 0) continue;
        if (cachedTiles) {
          ctx.drawImage(t % 2 === 1 ? cachedTiles.mirrored : cachedTiles.normal, dx, 0);
        } else if (t % 2 === 1) {
          ctx.save();
          ctx.translate(dx + tileW, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(bg.img, 0, 0, tileW, STAGE_H);
          ctx.restore();
        } else {
          ctx.drawImage(bg.img, dx, 0, tileW, STAGE_H);
        }
      }
    } else {
      const pano = getRoomPanorama(bgKey, bg.img);
      if (pano) {
        ctx.drawImage(pano, floorX, 0);
      } else {
        ctx.drawImage(bg.img, floorX, 0, STAGE_W, STAGE_H);
      }
    }
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, STAGE_H);
    grad.addColorStop(0, '#160f24');
    grad.addColorStop(0.6, '#23162d');
    grad.addColorStop(1, '#0d0a12');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  }

  // Subtle ambient atmosphere motes strictly in upper air (never over ground tiles)
  ctx.save();
  drawBottomStageFade(ctx, STAGE_W, STAGE_H);

  if (!renderQuality.low) {
    // Upper drifting atmosphere motes (above foliage/floor transition band)
    const isAbyss = bgKey === 'bg-abyss';
    const isRuins = bgKey === 'bg-ruins';
    const isVolcano = bgKey === 'bg-volcano';
    const isCitadel = bgKey === 'bg-citadel';
    const moteSpan = Math.max(WORLD_ROOM_W, roomWidth);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 14; i++) {
      const worldX = ((i * 211 + simTime * (14 + (i % 4) * 5)) % moteSpan);
      const sx = worldX - Math.round(camX);
      if (sx < -20 || sx > STAGE_W + 20) continue;
      const sy = 64 + ((i * 89 + Math.sin(simTime * 1.1 + i) * 16) % 240);
      const pulse = 0.22 + 0.25 * (0.5 + 0.5 * Math.sin(simTime * 2.2 + i * 1.7));
      ctx.globalAlpha = pulse;
      ctx.fillStyle = isAbyss
        ? '#c98aff'
        : isVolcano
          ? '#ff8f48'
          : isCitadel
            ? '#9fe8ff'
            : isRuins
              ? '#ffe094'
              : '#9ee5a6';
      ctx.beginPath();
      ctx.arc(sx, sy, 1.5 + (i % 3) * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

interface ActorPoseState {
  tiltRad: number;
  skewX: number;
  bobY: number;
  scaleX: number;
  scaleY: number;
  offsetX: number;
  flipVisual: number;
  lastSimTime: number;
}

/** Per-actor damped locomotion & cast pose state (WeakMap avoids retention & zero per-frame allocs). */
const actorPoseStates = new WeakMap<Actor, ActorPoseState>();

function resolveElementAccent(element: string | undefined, fallback: string): string {
  if (element === 'blood') return '#ff3b56';
  if (element === 'thunder') return '#4fd2ff';
  if (element === 'frost') return '#8ce9ff';
  if (element === 'void') return '#b46bff';
  return fallback;
}

function renderActor(
  ctx: CanvasRenderingContext2D,
  actor: Actor,
  camX: number,
  simTime: number,
  hitstopActive = false,
  reduceFlash = false,
  feverTier = 0,
  feverColor = '#ffd24c',
  colorblindMode = false,
): void {
  if (actor.state === 'dead' && actor.hp <= 0) return;

  const sx = actor.x - camX;
  if (!actor.isPlayer && (sx < -220 || sx > STAGE_W + 220)) return;
  const groundY = actor.y;
  const sy = actor.y - actor.z;
  const clsAccent = actor.isPlayer ? getClassDef(actor.classId ?? 'berserker').accent : '#ff5c40';

  drawGroundShadow(ctx, sx, groundY, actor.z, actor.isBoss ? 68 : 34);

  // Ground landing ring indicator when airborne player jumps
  if (actor.isPlayer && actor.z > 18) {
    ctx.save();
    const ringScale = Math.max(0.38, 1 - actor.z / 380);
    ctx.strokeStyle = actor.vz < -1020 ? clsAccent : 'rgba(255, 224, 138, 0.52)';
    ctx.lineWidth = actor.vz < -1020 ? 2.6 : 1.8;
    ctx.beginPath();
    ctx.ellipse(sx, groundY, 34 * ringScale, 11 * ringScale, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Continuous walk/dash stride + jump/land squash-and-stretch + per-archetype attack/skill kinematics
  let offsetX = 0;
  let shudderX = 0;
  let bobY = 0;
  let tiltRad = 0;
  let skewX = 0;
  let scaleX = 1;
  let scaleY = 1;
  let smearOffsetX = 0;
  let smearAlpha = 0;
  let smearTint: string | undefined;
  let rimColor: string | undefined;
  let windupGlintRatio = -1;
  let inActiveStrikeWindow = false;

  if (actor.state === 'knockdown') {
    // Expressive horizontal ground-sprawl with subtle squash & flash shudder
    tiltRad = -actor.facing * 1.15;
    skewX = actor.facing * 0.12;
    scaleX = 1.12;
    scaleY = 0.84;
    bobY = 12;
    if (actor.flashTimer > 0 || hitstopActive) {
      shudderX += Math.sin(simTime * 165) * 3.5;
    }
  } else if (actor.state === 'hitstun') {
    const recoil = Math.min(1, Math.max(0.25, actor.hitstunTimer / 0.32));
    const kbDir = actor.vx !== 0 ? Math.sign(actor.vx) : -actor.facing;
    if (actor.z > 8) {
      // Airborne juggle tumble: dynamic pitch/arc driven by vertical & horizontal velocity
      const vzNorm = Math.max(-1, Math.min(1, actor.vz / 480));
      const spinWave = Math.sin(actor.animTime * 11 + (actor.juggleHits ?? 0) * 1.15) * 0.16;
      tiltRad = kbDir * Math.max(0.28, Math.min(1.26, 0.72 + vzNorm * 0.38 + spinWave));
      skewX = -kbDir * 0.14;
      scaleX = vzNorm > 0.2 ? 0.9 : 1.07;
      scaleY = vzNorm > 0.2 ? 1.12 : 0.93;
      if (actor.flashTimer > 0 || hitstopActive) {
        shudderX += Math.sin(simTime * 165) * 4.5;
      }
    } else {
      // Ground hitstun backward recoil tilt, impact compression & high-frequency micro-jitter
      tiltRad = -actor.facing * 0.24 * recoil;
      skewX = actor.facing * 0.16 * recoil;
      scaleX = 0.88 + 0.12 * (1 - recoil);
      scaleY = 1.12 - 0.12 * (1 - recoil);
      offsetX = -actor.facing * 9 * recoil;
      if (actor.flashTimer > 0 || actor.hitstunTimer > 0.16 || hitstopActive) {
        shudderX += Math.sin(simTime * 165) * 4.5;
      }
    }
  } else if (actor.z > 2) {
    if (actor.state === 'attack' || actor.state === 'skill') {
      const move = getAnyMoveDef(actor.moveId);
      const dur = Math.max(0.08, move?.duration ?? 0.3);
      const t = Math.min(dur, actor.moveTimer);
      const actStart = move?.activeStart ?? dur * 0.25;
      const actEnd = move?.activeEnd ?? dur * 0.72;
      const airAccent = actor.isPlayer ? resolveElementAccent(move?.element, clsAccent) : clsAccent;
      if (t < actStart) {
        const u = t / Math.max(0.01, actStart);
        tiltRad = -actor.facing * 0.2 * u;
        skewX = actor.facing * 0.12 * u;
        scaleX = 1 - 0.09 * u;
        scaleY = 1 + 0.1 * u;
      } else if (t <= actEnd) {
        inActiveStrikeWindow = true;
        const s = (t - actStart) / Math.max(0.01, actEnd - actStart);
        tiltRad = actor.facing * (0.26 - s * 0.08);
        skewX = -actor.facing * (0.18 - s * 0.06);
        offsetX = actor.facing * (12 * (1 - s * 0.4));
        scaleX = 1.15 - s * 0.06;
        scaleY = 0.88 + s * 0.05;
        smearOffsetX = -actor.facing * 16;
        smearAlpha = 0.34 * (1 - s * 0.5);
        smearTint = airAccent;
        rimColor = airAccent;
        // Mid-air foothold shock ring during aerial combo
        if (actor.isPlayer) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = airAccent;
          ctx.globalAlpha = 0.55 * (1 - s * 0.5);
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.ellipse(sx, sy - 6, 36 + s * 14, 10 + s * 4, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      } else {
        const r = Math.min(1, (t - actEnd) / Math.max(0.01, dur - actEnd));
        const easeR = r * r * (3 - 2 * r);
        tiltRad = actor.facing * 0.14 * (1 - easeR);
        skewX = -actor.facing * 0.08 * (1 - easeR);
        scaleX = 1.05 - 0.05 * easeR;
        scaleY = 0.95 + 0.05 * easeR;
      }
    } else if (actor.vz < -1020) {
      // Air Dive Slam blazing descent cone + speed lines
      scaleX = 0.8;
      scaleY = 1.24;
      tiltRad = actor.facing * 0.28;
      skewX = -actor.facing * 0.14;
      smearOffsetX = -actor.facing * 12;
      smearAlpha = 0.4;
      smearTint = clsAccent;
      rimColor = clsAccent;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      drawLinearRampStamp(ctx, sx - 30, sy - 170, 60, 164, clsAccent, 0.48, 'vertical_up');
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.72;
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath();
        ctx.moveTo(sx + k * 14, sy - 28);
        ctx.lineTo(sx + k * 18 - actor.facing * 22, sy - 155 - Math.abs(k) * 20);
        ctx.stroke();
      }
      ctx.restore();
    } else if (actor.vz > 160) {
      // Rising takeoff stretch + upward wind-lift ribbons
      scaleX = 0.86;
      scaleY = 1.18;
      tiltRad = actor.facing * 0.11;
      skewX = -actor.facing * 0.08;
      if (actor.isPlayer) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = 'rgba(235, 245, 255, 0.55)';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(sx + side * 24, sy - 6);
          ctx.quadraticCurveTo(sx + side * 32, sy + 18, sx + side * 16, sy + 44);
          ctx.stroke();
        }
        ctx.restore();
      }
    } else if (actor.vz > -160) {
      // Apex mid-air nimble tuck + subtle hover air-ring
      scaleX = 1.07;
      scaleY = 0.92;
      tiltRad = actor.facing * (Math.abs(actor.vx) > 20 ? 0.15 : 0.05);
      skewX = -actor.facing * (Math.abs(actor.vx) > 20 ? 0.11 : 0.03);
      if (actor.isPlayer) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 238, 184, 0.36)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(sx, sy + 4, 24, 7, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      // Descending brace
      scaleX = 0.92;
      scaleY = 1.09;
      tiltRad = actor.facing * -0.07;
      skewX = actor.facing * 0.05;
    }
  } else if (actor.state === 'walk' || actor.state === 'dash') {
    const strideStep = actor.state === 'dash' ? DASH_CADENCE_PX : WALK_CADENCE_PX;
    const phaseFrac = Math.min(0.999, Math.max(0, actor.walkDistAccum / strideStep));
    // Continuous stride angle synced so |cos(stride)| hits 0 on exact footstep contacts (walkPhase 1 & 3)
    const stride = (actor.walkPhase + phaseFrac) * (Math.PI * 0.5);
    const stepArc = Math.abs(Math.cos(stride));
    const normVx = actor.vx / Math.max(1, actor.moveSpeedX);
    const normVy = actor.vy / Math.max(1, actor.moveSpeedY);
    const spdRatio = Math.max(0.35, Math.min(1.65, Math.hypot(normVx, normVy)));
    if (actor.state === 'dash') {
      bobY = -stepArc * 8.5;
      tiltRad = actor.facing * (0.11 + 0.03 * Math.max(0, spdRatio - 1));
      skewX = -actor.facing * 0.14;
      scaleX = 1.08;
      scaleY = 0.93;
      smearOffsetX = -actor.facing * 14;
      smearAlpha = 0.24;
      smearTint =
        actor.isPlayer && playerLook.trail && playerLook.trail.id !== 'default'
          ? playerLook.trail.primaryColor
          : clsAccent;
      // Streaming sprint wind-ribbons off hero shoulders & feet
      if (actor.isPlayer && !renderQuality.low) {
        const hasTrail = Boolean(playerLook.trail && playerLook.trail.id !== 'default');
        const ribbonPrimary = hasTrail ? playerLook.trail!.primaryColor : clsAccent;
        const ribbonSecondary = hasTrail ? playerLook.trail!.secondaryColor : clsAccent;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineWidth = hasTrail ? 3.0 : 2.4;
        ctx.lineCap = 'round';
        for (let k = 0; k < 3; k++) {
          ctx.strokeStyle = k === 1 ? ribbonSecondary : ribbonPrimary;
          const ly = sy - 26 - k * 34 + Math.sin(simTime * 22 + k * 2.1) * 5;
          const len = (hasTrail ? 46 : 34) + ((k * 17) % 24);
          ctx.globalAlpha = (reduceFlash ? 0.24 : hasTrail ? 0.56 : 0.42) - k * 0.08;
          ctx.beginPath();
          ctx.moveTo(sx - actor.facing * 18, ly);
          ctx.lineTo(sx - actor.facing * (18 + len), ly + 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    } else {
      // Consistent grounded walk stride across X, Y-lane, and diagonal movement (cohesive silhouette, no rubber distortion)
      const walkSpeedScale = Math.min(1.05, spdRatio);
      const horizFactor = Math.min(1, Math.abs(normVx));
      const leanMag = 0.55 + 0.45 * horizFactor;
      bobY = -stepArc * (4.6 + 2.4 * walkSpeedScale);
      tiltRad = actor.facing * (0.032 * leanMag + Math.sin(stride) * 0.022) * walkSpeedScale;
      skewX = -actor.facing * (0.03 * leanMag + Math.sin(stride) * 0.02) * walkSpeedScale;
      scaleY = 1 + (stepArc - 0.5) * 0.028;
      scaleX = 1 - (stepArc - 0.5) * 0.024;
    }
  } else if (actor.state === 'attack' || actor.state === 'skill') {
    const move = getAnyMoveDef(actor.moveId);
    const dur = Math.max(0.08, move?.duration ?? 0.3);
    const t = Math.min(dur, actor.moveTimer);
    const actStart = move?.activeStart ?? dur * 0.25;
    const actEnd = move?.activeEnd ?? dur * 0.72;
    const vfx = move?.vfxKind ?? '';
    const moveId = move?.id ?? '';
    const skillAccent = actor.isPlayer ? resolveElementAccent(move?.element, clsAccent) : clsAccent;
    const isLauncher = (move?.launchZ ?? 0) > 220;
    const isN2 = Boolean(moveId.endsWith('_n2'));
    const isN3 = Boolean(moveId.endsWith('_n3'));
    const isN4 = Boolean(moveId.endsWith('_n4'));
    const isRangedHero =
      actor.isPlayer &&
      (actor.classId === 'gunner' || actor.classId === 'archer' || actor.classId === 'mecha');
    const isSlamSkill =
      vfx === 'ground_slam' ||
      vfx === 'glacier_fissure' ||
      vfx === 'air_slam' ||
      moveId === 'pal_dawn_hammer' ||
      moveId === 'brw_seismic_slam' ||
      moveId === 'brw_volcano_overdrive';
    const isRisingSkill =
      vfx === 'rising_dragon' ||
      vfx === 'blood_eruption' ||
      moveId === 'brw_meteor_upper' ||
      moveId === 'asn_crescent_kick' ||
      moveId === 'arc_backflip_shot';
    const isDashSkill =
      vfx === 'thunder_pierce' ||
      vfx === 'iaido_flash' ||
      vfx === 'cross_slash' ||
      moveId === 'asn_shadow_blink' ||
      moveId === 'asn_eclipse_execute' ||
      moveId === 'pal_shield_charge' ||
      moveId === 'pal_judgment_lance' ||
      moveId === 'gun_slide_spray';
    const isWhirlSkill =
      vfx === 'frost_whirlwind' ||
      vfx === 'phantom_flurry' ||
      vfx === 'vortex_slash' ||
      moveId === 'brw_gatling_fists' ||
      moveId === 'asn_phantom_clone';
    const isCasterSkill =
      vfx === 'ice_bloom' ||
      vfx === 'sky_thunder' ||
      vfx === 'void_singularity' ||
      vfx === 'arcane_beam' ||
      vfx === 'awakening_meteor' ||
      vfx === 'awakening_frost' ||
      vfx === 'holy_pillar' ||
      vfx === 'arrow_rain' ||
      vfx === 'laser_beam' ||
      moveId === 'pal_sanctuary_nova' ||
      moveId === 'pal_solar_cataclysm' ||
      moveId === 'gun_orbital_laser' ||
      moveId === 'gun_starfall_barrage' ||
      moveId === 'arc_gale_rain' ||
      moveId === 'arc_tempest_barrage' ||
      moveId === 'mec_drone_deploy' ||
      moveId === 'mec_railgun_beam' ||
      moveId === 'mec_titan_orbital';
    const isRangedRecoil =
      isRangedHero &&
      !isDashSkill &&
      !isRisingSkill &&
      !isCasterSkill &&
      (actor.state === 'attack' ||
        moveId === 'gun_twin_volley' ||
        moveId === 'gun_grenade_arc' ||
        moveId === 'arc_triple_arrow' ||
        moveId === 'arc_pierce_snipe' ||
        moveId === 'mec_plasma_burst' ||
        moveId === 'mec_homing_missiles');

    if (t < actStart) {
      // Windup coil anticipation (smooth ease-out into cast release)
      const u = t / Math.max(0.01, actStart);
      const easeU = 1 - (1 - u) * (1 - u);
      tiltRad = -actor.facing * (0.16 * easeU);
      skewX = actor.facing * (0.14 * easeU);
      scaleX = 1 - 0.1 * easeU;
      scaleY = 1 + 0.11 * easeU;
      offsetX = -actor.facing * (7 * easeU);
      if (isSlamSkill) {
        bobY = -26 * Math.sin(easeU * Math.PI * 0.65);
      } else if (move?.kind === 'awakening') {
        bobY = -20 * easeU;
      }

      // Skill / N4 finisher windup convergence streaks + elemental core flash
      if (actor.isPlayer && ((actor.state === 'skill' && actStart >= 0.08) || isN4)) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = (reduceFlash ? 0.26 : 0.45) + (reduceFlash ? 0.24 : 0.45) * easeU;
        const chargeR = (move?.kind === 'awakening' ? 74 : 56) * (1 - easeU * 0.55);
        ctx.strokeStyle = skillAccent;
        ctx.lineWidth = move?.kind === 'awakening' ? 3.2 : 2.6;
        ctx.beginPath();
        ctx.ellipse(sx, groundY, 54 * (1 - easeU * 0.36), 19 * (1 - easeU * 0.36), 0, 0, Math.PI * 2);
        ctx.stroke();
        const rayCount = move?.kind === 'awakening' ? 8 : 6;
        for (let k = 0; k < rayCount; k++) {
          const a = simTime * 7 + (k * Math.PI * 2) / rayCount;
          ctx.beginPath();
          ctx.moveTo(sx + Math.cos(a) * chargeR, sy - 66 + bobY + Math.sin(a) * chargeR * 0.72);
          ctx.lineTo(sx + actor.facing * 18, sy - 66 + bobY);
          ctx.stroke();
        }
        ctx.fillStyle = u > 0.72 ? '#ffffff' : skillAccent;
        ctx.beginPath();
        ctx.arc(sx + actor.facing * 18, sy - 66 + bobY, (isN4 ? 5 : 7) + 10 * easeU, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        if (u > 0.7) rimColor = '#ffffff';
      } else if (!actor.isPlayer && actStart >= 0.14 && u >= 0.55) {
        // Enemy attack windup danger glint cue (last 45% before strike release)
        windupGlintRatio = (u - 0.55) / 0.45;
      }
    } else if (t <= actEnd) {
      // Strike release peak — tailored per combo step & skill archetype
      inActiveStrikeWindow = true;
      const s = (t - actStart) / Math.max(0.01, actEnd - actStart);
      rimColor = skillAccent;
      if (isWhirlSkill) {
        const spin = Math.cos(t * 36);
        scaleX = 0.76 + 0.38 * Math.abs(spin);
        scaleY = 0.94 + 0.06 * Math.sin(t * 28);
        tiltRad = actor.facing * 0.14 * spin;
        skewX = -actor.facing * 0.12 * spin;
        smearOffsetX = -actor.facing * 14 * Math.sign(spin || 1);
        smearAlpha = 0.34;
        smearTint = skillAccent;
        // Orbiting horizontal tornado bands around torso
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = skillAccent;
        ctx.lineWidth = 3;
        ctx.globalAlpha = 0.65;
        for (let ring = 0; ring < 2; ring++) {
          const a = simTime * 14 + ring * Math.PI;
          ctx.beginPath();
          ctx.ellipse(sx, sy - 54 - ring * 26, 56, 15, 0, a, a + Math.PI * 1.2);
          ctx.stroke();
        }
        ctx.restore();
      } else if (isDashSkill) {
        tiltRad = actor.facing * 0.24;
        skewX = -actor.facing * 0.26;
        offsetX = actor.facing * (18 * (1 - s * 0.35));
        scaleX = 1.22 - s * 0.06;
        scaleY = 0.86 + s * 0.05;
        smearOffsetX = -actor.facing * 24;
        smearAlpha = 0.42 * (1 - s * 0.45);
        smearTint = skillAccent;
      } else if (isSlamSkill) {
        bobY = s < 0.22 ? -18 * (1 - s / 0.22) : 4 * (1 - s);
        tiltRad = actor.facing * (0.24 - s * 0.08);
        skewX = -actor.facing * (0.16 - s * 0.06);
        scaleX = s < 0.22 ? 0.94 : 1.22 - s * 0.1;
        scaleY = s < 0.22 ? 1.12 : 0.82 + s * 0.1;
        smearOffsetX = -actor.facing * 12;
        smearAlpha = 0.32 * (1 - s * 0.6);
        smearTint = skillAccent;
      } else if (isRisingSkill) {
        bobY = -34 * Math.sin(s * Math.PI);
        tiltRad = -actor.facing * 0.12;
        skewX = -actor.facing * 0.1;
        scaleX = 0.92 + s * 0.08;
        scaleY = 1.16 - s * 0.08;
        smearOffsetX = -actor.facing * 10;
        smearAlpha = 0.35 * (1 - s * 0.5);
        smearTint = skillAccent;
      } else if (isCasterSkill || move?.kind === 'awakening') {
        bobY = (move?.kind === 'awakening' ? -22 : -15) - Math.sin(simTime * 12) * 4;
        tiltRad = -actor.facing * 0.06;
        skewX = -actor.facing * 0.08;
        scaleX = 1.08;
        scaleY = 1.04;
        // Counter-rotating arcane halo ring behind caster's back
        if (actor.isPlayer) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.translate(sx - actor.facing * 8, sy - 82 + bobY);
          ctx.rotate(simTime * 4.5);
          ctx.strokeStyle = skillAccent;
          ctx.lineWidth = 2.6;
          ctx.globalAlpha = 0.68;
          ctx.setLineDash([12, 8]);
          ctx.beginPath();
          ctx.arc(0, 0, 44, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, 32, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      } else if (isRangedRecoil) {
        // Crisp ranged recoil snap for Gunner / Archer / Mecha (backward kick + muzzle glint)
        const snap = Math.max(0, 1 - s * 1.35);
        const kick = isN4 || actor.state === 'skill' ? 14 : 8.5;
        offsetX = -actor.facing * kick * snap;
        tiltRad = -actor.facing * (isN4 ? 0.13 : 0.08) * snap;
        skewX = actor.facing * 0.09 * snap;
        scaleX = 0.92 + 0.08 * (1 - snap);
        scaleY = 1.07 - 0.07 * (1 - snap);
        smearOffsetX = actor.facing * (isN4 ? 12 : 7);
        smearAlpha = (isN4 ? 0.28 : 0.16) * snap;
        smearTint = skillAccent;
        if (snap > 0.2 && !renderQuality.low) {
          const mx = sx + actor.facing * 42;
          const my = sy - 76;
          drawRadialGlowStamp(ctx, mx, my, (isN4 ? 30 : 20) * snap, (isN4 ? 22 : 15) * snap, skillAccent, 0.78 * snap, 'core');
        }
      } else {
        // Normal 4-hit combo differentiation (_n1 downward cut / _n2 upward rip / _n3 rising hop / _n4 heavy lunge finisher)
        const isN1 = Boolean(moveId.endsWith('_n1'));
        const comboTilt = isN1
          ? 0.04
          : isN2
            ? -0.14 + 0.18 * s
            : isN3
              ? -0.09
              : isN4
                ? 0.14
                : 0;
        tiltRad = actor.facing * ((isLauncher ? -0.06 : 0.2 - s * 0.05) + comboTilt);
        skewX = -actor.facing * (isN4 ? 0.26 : isN2 ? 0.08 : isN3 ? 0.2 : 0.18) * (1 - s * 0.35);
        offsetX = actor.facing * (isN4 ? 22 : isN3 ? 14 : isN1 ? 11 : 9) * (1 - s * 0.38);
        scaleX = (isN4 ? 1.24 : isN1 ? 1.16 : 1.14) - s * 0.07;
        scaleY = (isN2 ? 1.07 : isN3 ? 1.06 : 0.87) + s * 0.05;
        bobY = isN3
          ? -20 * Math.sin(s * Math.PI)
          : isN4
            ? -14 * (1 - s)
            : isN2
              ? -9 * (1 - s * 0.5)
              : isN1
                ? 3 * s
                : 0;
        if (isN1 || isN2 || isN3 || isN4 || actor.state === 'skill') {
          smearOffsetX = -actor.facing * (isN4 ? 24 : isN3 ? 16 : isN2 ? 11 : 8);
          smearAlpha = (isN4 ? 0.44 : isN3 ? 0.3 : isN2 ? 0.2 : 0.16) * (1 - s * 0.55);
          smearTint = skillAccent;
        }
      }

      // Hit-confirm impact crunch micro-vibration during hitstop
      if (hitstopActive && actor.isPlayer) {
        shudderX += Math.sin(simTime * 190) * 2.5;
        rimColor = '#ffffff';
      }
    } else {
      // Smoothstep recovery follow-through easing cleanly back into grounded idle/walk
      const r = Math.min(1, (t - actEnd) / Math.max(0.01, dur - actEnd));
      const easeR = r * r * (3 - 2 * r);
      const settle = (actor.state === 'skill' || isN4) ? Math.sin(easeR * Math.PI) * 0.045 : 0;
      tiltRad = actor.facing * (0.12 * (1 - easeR) - settle);
      skewX = -actor.facing * 0.1 * (1 - easeR);
      offsetX = actor.facing * ((isN4 ? 10 : 6) * (1 - easeR));
      scaleX = 1.06 - 0.06 * easeR - settle * 0.45;
      scaleY = 0.94 + 0.06 * easeR + settle * 0.45;
      if (r < 0.45 && actor.state === 'skill') rimColor = skillAccent;
    }

    // Awakening divine pillar & skill/N4 casting aura ring beneath player feet
    if (actor.isPlayer && (actor.state === 'skill' || isN4) && t <= actEnd + 0.08) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (move?.kind === 'awakening') {
        const beamTop = Math.max(0, groundY - 480);
        drawLinearRampStamp(ctx, sx - 68, beamTop, 136, 480, skillAccent, reduceFlash ? 0.28 : 0.52, 'vertical_up');
        drawLinearRampStamp(ctx, sx - 24, beamTop, 48, 480, '#ffffff', reduceFlash ? 0.18 : 0.35, 'vertical_up');
      }
      const pulse = 1 + Math.sin(simTime * 16) * 0.08;
      ctx.strokeStyle = skillAccent;
      ctx.lineWidth = move?.kind === 'awakening' ? 3.2 : 2.4;
      ctx.globalAlpha = (reduceFlash ? 0.38 : 1) * (isN4 ? 0.52 : 0.72);
      ctx.beginPath();
      ctx.ellipse(sx, groundY, (move?.kind === 'awakening' ? 58 : 46) * pulse, 16 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  } else if (actor.state === 'idle') {
    // Keep feet planted cleanly on shadow while breathing gently
    scaleY = 1 + Math.sin(simTime * 3.0 + actor.id) * 0.022;
    scaleX = 1 / scaleY;
  }

  // Smooth exponential pose damping across idle <-> walk <-> dash <-> attack/skill (~72ms locomotion ease, zero per-frame allocs)
  let pose = actorPoseStates.get(actor);
  if (!pose) {
    pose = {
      tiltRad,
      skewX,
      bobY,
      scaleX,
      scaleY,
      offsetX,
      flipVisual: actor.facing,
      lastSimTime: simTime,
    };
    actorPoseStates.set(actor, pose);
  } else {
    const dtPose = simTime - pose.lastSimTime;
    const snapImmediate =
      dtPose < 0 ||
      dtPose > 0.25 ||
      actor.state === 'hitstun' ||
      actor.state === 'knockdown' ||
      hitstopActive;
    if (snapImmediate) {
      pose.tiltRad = tiltRad;
      pose.skewX = skewX;
      pose.bobY = bobY;
      pose.scaleX = scaleX;
      pose.scaleY = scaleY;
      pose.offsetX = offsetX;
      pose.flipVisual = actor.facing;
    } else if (dtPose > 0) {
      const tau = inActiveStrikeWindow ? 0.022 : actor.z > 2 ? 0.042 : 0.072;
      const k = 1 - Math.exp(-dtPose / tau);
      pose.tiltRad += (tiltRad - pose.tiltRad) * k;
      pose.skewX += (skewX - pose.skewX) * k;
      pose.bobY += (bobY - pose.bobY) * k;
      pose.scaleX += (scaleX - pose.scaleX) * k;
      pose.scaleY += (scaleY - pose.scaleY) * k;
      pose.offsetX += (offsetX - pose.offsetX) * k;
      const flipK = 1 - Math.exp(-dtPose / 0.032);
      pose.flipVisual += (actor.facing - pose.flipVisual) * flipK;
    }
    pose.lastSimTime = simTime;
  }

  const groundedLocomotion =
    actor.z <= 2 && (actor.state === 'idle' || actor.state === 'walk' || actor.state === 'dash');
  const turnPivotScale = groundedLocomotion
    ? 0.88 + 0.12 * Math.min(1, Math.abs(pose.flipVisual))
    : 1;
  tiltRad = pose.tiltRad;
  skewX = pose.skewX;
  bobY = pose.bobY;
  scaleX = pose.scaleX * turnPivotScale;
  scaleY = pose.scaleY;
  offsetX = pose.offsetX + shudderX;

  // Subtle impact shudder when super-armored enemies/bosses absorb a hit
  if (!actor.isPlayer && actor.state !== 'hitstun' && actor.state !== 'knockdown' && actor.flashTimer > 0) {
    offsetX += Math.sin(simTime * 175) * 3.0;
  }

  if ((actor.landSquashTimer ?? 0) > 0 && actor.z <= 2) {
    const k = Math.min(1, (actor.landSquashTimer ?? 0) / 0.16);
    const bounce = Math.sin(k * Math.PI * 0.85);
    scaleX *= 1 + 0.22 * bounce;
    scaleY *= 1 - 0.19 * bounce;
  } else if ((actor.jumpTakeoffTimer ?? 0) > 0 && actor.z <= 18) {
    const k = Math.min(1, (actor.jumpTakeoffTimer ?? 0) / 0.14);
    scaleX *= 1 - 0.1 * k;
    scaleY *= 1 + 0.12 * k;
  }

  const isPrimaryPlayer = actor.isPlayer && !actor.isCoopPartner;
  let auraTier: 0 | 7 | 10 | 12 = isPrimaryPlayer ? getWeaponAuraTier(actor.weaponEnhanceLevel) : 0;
  let auraColor: string | undefined = auraTier > 0 ? FORGE_CONFIG.auraColors[auraTier] : undefined;
  if (isPrimaryPlayer && (playerLook.auraColor || playerLook.prism)) {
    // Cosmetic aura: recolours the forge aura, and shows a soft one even without +7.
    if (auraTier === 0) auraTier = 7;
    auraColor = playerLook.prism ? hslHex((simTime * 90) % 360, 0.9, 0.6) : (playerLook.auraColor ?? undefined);
  }

  if (!actor.isPlayer && actor.enemyId === 'abyss_demon') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 1 + Math.sin(simTime * 4.5 + actor.id) * 0.1;
    const rad = 64 * pulse;
    drawRadialGlowStamp(ctx, sx, sy - 74, rad, rad, '#b46bff', 0.46, 'soft');
    ctx.restore();
  }

  const isStaggerBroken = !actor.isPlayer && (actor.staggerBreakTimer ?? 0) > 0;
  const hasPerfectDodgeBuff = actor.isPlayer && (actor.perfectDodgeBuffTimer ?? 0) > 0;
  const isProjectionBoss = !actor.isPlayer && actor.isBoss && actor.bossVariant === 'projection';
  const isFinaleBoss = !actor.isPlayer && actor.isBoss && actor.bossVariant === 'finale';
  const isShieldWarden = !actor.isPlayer && actor.enemyId === 'shield_warden';
  const isAbyssCaller = !actor.isPlayer && actor.enemyId === 'abyss_caller';
  const isCallerCasting = isAbyssCaller && (actor.state === 'attack' || actor.state === 'skill');

  // Act 2 Boss (星陨秘影 · 裂隙化身): floating rotating Astral Ring Halo & celestial rift silhouette
  if (isProjectionBoss) {
    rimColor = '#66e6ff';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 1 + Math.sin(simTime * 4.8) * 0.08;
    const alphaScale = reduceFlash ? 0.55 : 1;

    // Ground dual counter-rotating astral compass rings
    ctx.globalAlpha = 0.72 * alphaScale;
    ctx.strokeStyle = '#66e6ff';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([14, 8]);
    ctx.beginPath();
    ctx.ellipse(sx, groundY - 4, 84 * pulse, 25 * pulse, 0, simTime * 1.4, simTime * 1.4 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (!renderQuality.low) {
      ctx.strokeStyle = '#c4b5fd';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(sx, groundY - 4, 64 * pulse, 18 * pulse, 0, -simTime * 2.1, -simTime * 2.1 + Math.PI * 1.5);
      ctx.stroke();

      // Luminous celestial rift backdrop behind upper torso
      const rad = 118 * pulse;
      drawRadialGlowStamp(ctx, sx, sy - 122, rad, rad, '#6eecff', 0.4 * alphaScale, 'soft');
    }

    // Floating Astral Ring Halo behind boss shoulders/crown (distinct silhouette vs Act 3 Finale!)
    const haloX = sx;
    const haloY = sy - actor.height * 0.78 + Math.sin(simTime * 3.2) * 5;
    const haloTilt = -0.2 + Math.sin(simTime * 1.5) * 0.07;
    ctx.save();
    ctx.translate(haloX, haloY);
    ctx.rotate(haloTilt);

    // Outer astral astrolabe ring
    ctx.globalAlpha = 0.82 * alphaScale;
    ctx.strokeStyle = '#66e6ff';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, 92 * pulse, 32 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Inner counter-rotating starlight violet arc
    ctx.strokeStyle = '#c4b5fd';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([12, 7]);
    ctx.beginPath();
    ctx.ellipse(0, 0, 74 * pulse, 23 * pulse, 0, -simTime * 2.6, -simTime * 2.6 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 4 orbiting starlight diamond nodes along the halo ring
    const orbCount = renderQuality.low ? 2 : 4;
    for (let k = 0; k < orbCount; k++) {
      const a = simTime * 2.4 + (k * Math.PI * 2) / orbCount;
      const ox = Math.cos(a) * 92 * pulse;
      const oy = Math.sin(a) * 32 * pulse;
      ctx.fillStyle = k % 2 === 0 ? '#ffffff' : '#7ae8ff';
      ctx.beginPath();
      ctx.moveTo(ox, oy - 7);
      ctx.lineTo(ox + 5, oy);
      ctx.lineTo(ox, oy + 7);
      ctx.lineTo(ox - 5, oy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Translucent constellation crown shards floating above head
    if (!renderQuality.low) {
      const crownY = sy - actor.height - 6 + Math.sin(simTime * 4) * 3;
      ctx.globalAlpha = 0.76 * alphaScale;
      ctx.fillStyle = '#9ceeff';
      for (const side of [-1, 0, 1]) {
        const cx = sx + side * 24;
        const cy = crownY + Math.abs(side) * 8;
        const h = side === 0 ? 18 : 13;
        ctx.beginPath();
        ctx.moveTo(cx, cy - h);
        ctx.lineTo(cx + 5, cy);
        ctx.lineTo(cx, cy + 5);
        ctx.lineTo(cx - 5, cy);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  } else if (isFinaleBoss && !renderQuality.low) {
    // Act 3 Finale Boss (深渊魔君 · 终焉): crimson-violet abyssal throne ground aura contrast
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 1 + Math.sin(simTime * 3.8) * 0.08;
    ctx.globalAlpha = reduceFlash ? 0.35 : 0.62;
    ctx.strokeStyle = '#ff3b56';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(sx, groundY - 4, 86 * pulse, 25 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#b46bff';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.ellipse(sx, groundY - 4, 100 * pulse, 30 * pulse, 0, -simTime * 1.4, -simTime * 1.4 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Universal Boss Phase 2/3 pulsing zero-blur enrage ring aura (all 9 bosses!)
  if (!actor.isPlayer && actor.isBoss && (actor.bossPhase ?? 1) >= 2 && actor.hp > 0) {
    const phase = actor.bossPhase ?? 2;
    const isP3 = phase >= 3;
    const enrageColor =
      actor.enemyId === 'boss_astral_phantom' || isProjectionBoss
        ? '#5ce6ff'
        : actor.enemyId === 'boss_frost_archon'
          ? '#7dd3fc'
          : isP3
            ? '#ff2a55'
            : '#ff7a2e';
    const pulse = 1 + Math.sin(simTime * (isP3 ? 9 : 6)) * 0.1;
    const alphaScale = reduceFlash ? 0.42 : 1;
    const baseRx = Math.max(76, actor.width * 0.72) * pulse;
    const baseRy = baseRx * 0.3;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (!renderQuality.low) {
      drawRadialGlowStamp(
        ctx,
        sx,
        sy - actor.height * 0.48,
        Math.max(88, actor.width * 0.85) * pulse,
        Math.max(88, actor.height * 0.54) * pulse,
        enrageColor,
        (isP3 ? 0.4 : 0.25) * alphaScale,
        'soft',
      );
    }
    ctx.globalAlpha = (isP3 ? 0.88 : 0.68) * alphaScale;
    ctx.strokeStyle = enrageColor;
    ctx.lineWidth = isP3 ? 3.2 : 2.4;
    ctx.beginPath();
    ctx.ellipse(sx, groundY - 4, baseRx, baseRy, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (isP3) {
      ctx.strokeStyle = '#ffd24c';
      ctx.lineWidth = 2.0;
      ctx.setLineDash([14, 8]);
      ctx.beginPath();
      ctx.ellipse(
        sx,
        groundY - 4,
        baseRx * 1.22,
        baseRy * 1.22,
        0,
        -simTime * 2.6,
        -simTime * 2.6 + Math.PI * 2,
      );
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
    if (!rimColor) rimColor = enrageColor;
  }

  // Violet-electric summoning rune circle for Abyss Caller
  if (isAbyssCaller) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 1 + Math.sin(simTime * (isCallerCasting ? 16 : 5) + actor.id) * 0.12;
    ctx.strokeStyle = isCallerCasting ? '#66f0ff' : '#c27dff';
    ctx.lineWidth = isCallerCasting ? 3 : 1.8;
    ctx.beginPath();
    ctx.ellipse(sx, groundY - 3, (isCallerCasting ? 52 : 34) * pulse, (isCallerCasting ? 18 : 12) * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (isCallerCasting) {
      // Rising crackling lightning focus beams warning the player to interrupt!
      const beamH = 145;
      drawLinearRampStamp(ctx, sx - 22, groundY - beamH, 44, beamH, '#c27dff', 0.56, 'vertical_up');
      drawLinearRampStamp(ctx, sx - 10, groundY - beamH * 0.85, 20, beamH * 0.85, '#66f0ff', 0.48, 'vertical_up');
      rimColor = '#c27dff';
    }
    ctx.restore();
  }

  // Golden vulnerability aura on stagger-broken Elites & Bosses
  if (isStaggerBroken) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 1 + Math.sin(simTime * 14) * 0.12;
    const rad = (actor.isBoss ? 105 : 70) * pulse;
    drawRadialGlowStamp(
      ctx,
      sx,
      sy - actor.height * 0.5,
      rad,
      rad,
      '#ffe870',
      reduceFlash ? 0.24 : 0.48,
      'soft',
    );

    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.ellipse(sx, groundY - 4, (actor.isBoss ? 72 : 46) * pulse, (actor.isBoss ? 24 : 15) * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Cyan-gold chrono counter aura when player has Perfect Dodge buff
  if (hasPerfectDodgeBuff) {
    rimColor = '#66f0ff';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 1 + Math.sin(simTime * 16) * 0.08;
    ctx.strokeStyle = '#66f0ff';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(sx, groundY - 4, 42 * pulse, 14 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffd86b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(sx, groundY - 4, 52 * pulse, 18 * pulse, 0, simTime * 5, simTime * 5 + Math.PI * 1.3);
    ctx.stroke();
    ctx.restore();
  }

  // Blazing Combo Fever aura around primary player at S / SS / SSS rank (never duplicated on 2P partner)
  if (isPrimaryPlayer && feverTier >= 2 && actor.hp > 0 && !renderQuality.low) {
    if (!rimColor) rimColor = feverColor;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 1 + Math.sin(simTime * (8 + feverTier * 2)) * 0.1;
    const rad = (54 + feverTier * 11) * pulse;
    drawRadialGlowStamp(ctx, sx, sy - 68, rad, rad, feverColor, reduceFlash ? 0.18 : 0.36, 'soft');

    ctx.strokeStyle = feverColor;
    ctx.lineWidth = feverTier >= 4 ? 2.8 : 2.0;
    ctx.globalAlpha = reduceFlash ? 0.35 : 0.72;
    ctx.beginPath();
    ctx.ellipse(sx, groundY - 3, (38 + feverTier * 5) * pulse, (12 + feverTier * 1.6) * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (feverTier >= 3) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.ellipse(sx, groundY - 3, (48 + feverTier * 5) * pulse, (16 + feverTier * 2) * pulse, 0, simTime * 4, simTime * 4 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  // Render equipped cosmetic Kill/Dash trail ribbon right behind the primary player sprite only
  if (isPrimaryPlayer) {
    renderPlayerCosmeticTrail(ctx, camX, simTime, reduceFlash);
  }

  actorSpriteOpts.offsetX = offsetX;
  actorSpriteOpts.bobY = bobY;
  actorSpriteOpts.tiltRad = tiltRad;
  actorSpriteOpts.skewX = skewX;
  actorSpriteOpts.scaleX = scaleX;
  actorSpriteOpts.scaleY = scaleY;
  actorSpriteOpts.smearOffsetX = smearOffsetX;
  actorSpriteOpts.smearAlpha = smearAlpha;
  actorSpriteOpts.smearTint = smearTint;
  actorSpriteOpts.rimColor = rimColor;
  actorSpriteOpts.flash = actor.flashTimer > 0;
  actorSpriteOpts.auraTier = auraTier;
  actorSpriteOpts.auraColor = auraColor;
  actorSpriteOpts.superArmor = !isStaggerBroken && (actor.superArmor || actor.superArmorTimer > 0);
  actorSpriteOpts.staggerBroken = isStaggerBroken;
  actorSpriteOpts.reduceFlash = reduceFlash;
  actorSpriteOpts.frozen = actor.freezeTimer > 0;
  actorSpriteOpts.simTime = simTime;
  actorSpriteOpts.skin =
    actor.isPlayer && actor.classId
      ? composeClassSkin(getClassDef(actor.classId), isPrimaryPlayer ? playerLook.skin : null)
      : isProjectionBoss
        ? PROJECTION_BOSS_SKIN
        : isShieldWarden
          ? SHIELD_WARDEN_SKIN
          : isAbyssCaller
            ? ABYSS_CALLER_SKIN
            : null;

  if (actor.enemyId === 'training_dummy') {
    drawTrainingDummy(ctx, actor, sx, sy, groundY, simTime, isStaggerBroken, reduceFlash);
  } else {
    drawSpriteCentered(
      ctx,
      actor.spriteKey,
      sx,
      sy,
      actor.facing,
      actor.width,
      actor.height,
      actor.isPlayer ? '#4fd2ff' : actor.isBoss ? '#ff3b56' : '#85c46c',
      actorSpriteOpts,
    );
  }

  // Enemy attack windup danger glint (✦) drawn over strike side so players read Perfect Dodge timing!
  if (windupGlintRatio >= 0 && actor.hp > 0) {
    const g = windupGlintRatio;
    const peak = Math.sin(g * Math.PI * 0.85);
    const scaleBoost = actor.isBoss ? 1.35 : actor.isElite ? 1.15 : 1;
    const gx = sx + actor.facing * (actor.width * 0.46) + offsetX;
    const gy = sy - actor.height * 0.62 + bobY;
    const alphaCap = reduceFlash ? 0.46 : 0.96;
    const outerCol = colorblindMode ? '#ffcf24' : '#ff3b56';
    const midCol = colorblindMode ? '#fff3a1' : '#ffd84c';

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(gx, gy);

    // Converging high-contrast timing ring
    const ringR = (26 - g * 13) * scaleBoost;
    ctx.globalAlpha = alphaCap * (0.45 + 0.45 * peak);
    ctx.strokeStyle = outerCol;
    ctx.lineWidth = (2.2 + g * 1.4) * scaleBoost;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(4, ringR), 0, Math.PI * 2);
    ctx.stroke();

    // 4-point danger star glint (✦)
    ctx.rotate(g * 0.65);
    const longArm = (16 + peak * 20) * scaleBoost;
    const shortW = (3.4 + peak * 2.4) * scaleBoost;
    ctx.globalAlpha = alphaCap * (0.65 + 0.35 * peak);
    ctx.fillStyle = midCol;
    ctx.beginPath();
    ctx.moveTo(0, -longArm);
    ctx.lineTo(shortW, -shortW);
    ctx.lineTo(longArm, 0);
    ctx.lineTo(shortW, shortW);
    ctx.lineTo(0, longArm);
    ctx.lineTo(-shortW, shortW);
    ctx.lineTo(-longArm, 0);
    ctx.lineTo(-shortW, -shortW);
    ctx.closePath();
    ctx.fill();

    // Razor-bright white core star
    const coreArm = longArm * 0.62;
    const coreW = shortW * 0.48;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -coreArm);
    ctx.lineTo(coreW, -coreW);
    ctx.lineTo(coreArm, 0);
    ctx.lineTo(coreW, coreW);
    ctx.lineTo(0, coreArm);
    ctx.lineTo(-coreW, coreW);
    ctx.lineTo(-coreArm, 0);
    ctx.lineTo(-coreW, -coreW);
    ctx.closePath();
    ctx.fill();

    if (!renderQuality.low && !reduceFlash) {
      // Crisp secondary diagonal star cross
      ctx.strokeStyle = outerCol;
      ctx.lineWidth = 1.6;
      const diag = longArm * 0.52;
      ctx.beginPath();
      ctx.moveTo(-diag, -diag);
      ctx.lineTo(diag, diag);
      ctx.moveTo(diag, -diag);
      ctx.lineTo(-diag, diag);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Directional golden-cyan tower energy shield in front of Shield Warden (bypassed when stagger-broken!)
  if (isShieldWarden && !isStaggerBroken && actor.hp > 0) {
    const shX = sx + actor.facing * 36;
    const shY = sy - actor.height * 0.48;
    const pulse = 0.5 + 0.5 * Math.sin(simTime * 8 + actor.id);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(shX, shY);
    ctx.scale(actor.facing, 1);

    ctx.fillStyle = 'rgba(92, 218, 255, 0.58)';
    ctx.strokeStyle = '#ffe494';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-6, -52);
    ctx.quadraticCurveTo(18 + pulse * 3, -36, 18 + pulse * 3, 0);
    ctx.quadraticCurveTo(18 + pulse * 3, 36, -6, 52);
    ctx.quadraticCurveTo(4, 0, -6, -52);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner energy chevron gleam
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(2, -26);
    ctx.lineTo(11, 0);
    ctx.lineTo(2, 26);
    ctx.stroke();
    ctx.restore();
  }

  // Orbiting golden dizzy stars on stagger-broken enemies + lethal Stagger Execute prompt!
  if (isStaggerBroken && actor.hp > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const crownY = sy - actor.height - (actor.isBoss ? 12 : 28);
    const orbitR = actor.isBoss ? 46 : 28;
    for (let k = 0; k < 3; k++) {
      const a = simTime * 6 + (k * Math.PI * 2) / 3;
      const ox = sx + Math.cos(a) * orbitR;
      const oy = crownY + Math.sin(a) * 8;
      ctx.fillStyle = k === 0 ? '#ffffff' : '#ffd84c';
      ctx.beginPath();
      ctx.moveTo(ox, oy - 6);
      ctx.lineTo(ox + 5, oy);
      ctx.lineTo(ox, oy + 6);
      ctx.lineTo(ox - 5, oy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    if (isExecuteWindow(actor)) {
      const pulse = 0.5 + 0.5 * Math.sin(simTime * 18);
      const ey = sy - actor.height * 0.55;
      const retR = (actor.isBoss ? 36 : 24) + pulse * 5;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = pulse > 0.5 ? '#ffd24c' : '#ff3658';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(sx, ey - retR);
      ctx.lineTo(sx + retR, ey);
      ctx.lineTo(sx, ey + retR);
      ctx.lineTo(sx - retR, ey);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();

      ctx.save();
      const labelY = sy - actor.height - (actor.isBoss ? 36 : 44) - pulse * 5;
      ctx.font = '900 14px Inter, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(8, 4, 12, 0.94)';
      ctx.strokeText('☠ 处决!', sx, labelY);
      ctx.fillStyle = pulse > 0.5 ? '#ffe47a' : '#ff5e78';
      ctx.fillText('☠ 处决!', sx, labelY);
      ctx.restore();
    }
  }

  if (actor.isPlayer && (actor.shieldHp ?? 0) > 0 && (actor.shieldMax ?? 0) > 0 && actor.hp > 0) {
    // Translucent Overheal Blood / Frost Barrier around player
    const spct = Math.max(0.15, Math.min(1, (actor.shieldHp ?? 0) / Math.max(1, actor.shieldMax ?? 1)));
    const pulse = 1 + Math.sin(simTime * 7) * 0.04;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = (reduceFlash ? 0.28 : 0.55) * (0.55 + 0.45 * spct);
    ctx.strokeStyle = '#ff7a90';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(sx, sy - actor.height * 0.48, 44 * pulse, 64 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (!renderQuality.low) {
      ctx.strokeStyle = '#ffe0b5';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(sx, sy - actor.height * 0.48, 48 * pulse, 68 * pulse, 0, simTime * 3, simTime * 3 + Math.PI * 1.1);
      ctx.stroke();
    }
    ctx.restore();
  }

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

    // Elite overhead toughness / stagger-break thin gold bar
    const tMax = actor.toughnessMax ?? 0;
    if (tMax > 0) {
      const ty = by + barH + 2;
      const th = 4;
      ctx.fillStyle = 'rgba(8, 6, 12, 0.85)';
      ctx.fillRect(bx - 1, ty - 1, barW + 2, th + 2);
      if ((actor.staggerBreakTimer ?? 0) > 0) {
        const bpct = Math.max(0, Math.min(1, (actor.staggerBreakTimer ?? 0) / 3.2));
        const flashOn = Math.sin(simTime * 22) > 0;
        ctx.fillStyle = flashOn ? '#fff2a6' : '#ff9d3b';
        ctx.fillRect(bx, ty, barW * bpct, th);
      } else {
        const tpct = Math.max(0, Math.min(1, (actor.toughness ?? tMax) / tMax));
        ctx.fillStyle = '#ffd24c';
        ctx.fillRect(bx, ty, barW * tpct, th);
      }
    }

    // Status pills (zero-alloc scratch buffer)
    enemyTagScratch.length = 0;
    if ((actor.staggerBreakTimer ?? 0) > 0) enemyTagScratch.push('⚡破防');
    else if (isShieldWarden) enemyTagScratch.push('🛡正面减伤');
    if (isCallerCasting) enemyTagScratch.push('⚡蓄力打断!');
    if (actor.freezeTimer > 0) enemyTagScratch.push('❄冻');
    else if (actor.chillStacks > 0) enemyTagScratch.push(`寒${actor.chillStacks}`);
    if (actor.bleedTimer > 0) enemyTagScratch.push('●血');
    if (actor.shockTimer > 0) enemyTagScratch.push('⚡电');
    if (actor.voidMarkTimer > 0) enemyTagScratch.push('❖虚');

    if (enemyTagScratch.length > 0 || actor.isTreasure || actor.isElite) {
      ctx.font = '700 11px Inter, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle =
        (actor.staggerBreakTimer ?? 0) > 0
          ? '#ffe46b'
          : actor.isTreasure
            ? '#ffe484'
            : '#f5efe6';
      let affixTags = '';
      const affixes = actor.eliteAffixes;
      if (affixes && affixes.length > 0) {
        for (let a = 0; a < affixes.length; a++) {
          affixTags += ELITE_AFFIXES[affixes[a]].tag;
        }
      }
      const prefix = actor.isTreasure
        ? '★宝藏哥布林 '
        : actor.isElite
          ? affixTags
            ? `★精英【${affixTags}】 `
            : '★精英 '
          : '';
      ctx.fillText(`${prefix}${enemyTagScratch.join(' ')}`, sx, by - 5);
    }
    ctx.restore();
  }
}

function renderProp(
  ctx: CanvasRenderingContext2D,
  prop: DestructibleProp,
  camX: number,
  simTime: number,
  bossAnchor: { x: number; y: number; z: number } | null = null,
): void {
  if (prop.hp <= 0 && prop.kind !== 'abyss_pillar') return;
  if (prop.kind === 'abyss_pillar' && prop.cleared) return;

  const sx = prop.x - camX;
  if (prop.kind !== 'boss_pylon' && (sx < -180 || sx > STAGE_W + 180)) return;
  const sy = prop.y;
  const isTall = prop.kind === 'abyss_pillar' || prop.kind === 'boss_pylon';
  drawGroundShadow(ctx, sx, sy, 0, isTall ? 46 : 30);

  // Interactive prop: Iron Assault Armored Steel Barricade (钢铁拒马)
  if (prop.kind === 'barricade') {
    const w = 88;
    const h = 76;
    const bx = sx - w * 0.5;
    const by = sy - h;
    ctx.save();
    // Base armored steel plate
    ctx.fillStyle = prop.flashTimer > 0 ? '#ffffff' : '#353e4d';
    ctx.strokeStyle = '#9aa8bd';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(bx, by + 10, w, h - 10, 7);
    ctx.fill();
    ctx.stroke();
    if (prop.flashTimer <= 0) {
      ctx.fillStyle = 'rgba(130, 148, 174, 0.28)';
      ctx.fillRect(bx + 3, by + 12, w - 6, 10);
    }

    // Diagonal amber & dark hazard warning stripe band across chest plate
    ctx.save();
    ctx.beginPath();
    ctx.rect(bx + 5, by + 24, w - 10, 18);
    ctx.clip();
    ctx.fillStyle = '#181a22';
    ctx.fillRect(bx + 5, by + 24, w - 10, 18);
    ctx.fillStyle = prop.flashTimer > 0 ? '#fff6cf' : '#ffae2b';
    for (let sxOff = -18; sxOff < w + 18; sxOff += 18) {
      ctx.beginPath();
      ctx.moveTo(bx + sxOff, by + 42);
      ctx.lineTo(bx + sxOff + 9, by + 42);
      ctx.lineTo(bx + sxOff + 19, by + 24);
      ctx.lineTo(bx + sxOff + 10, by + 24);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Top barbed steel spikes & rivets
    ctx.fillStyle = '#bcc8db';
    for (let s = 0; s < 4; s++) {
      const spx = bx + 11 + s * 22;
      ctx.beginPath();
      ctx.moveTo(spx - 6, by + 11);
      ctx.lineTo(spx, by - 4);
      ctx.lineTo(spx + 6, by + 11);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#1e2430';
    ctx.fillRect(bx + 10, by + 50, w - 20, 16);
    ctx.strokeStyle = '#758399';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx + 10, by + 50, w - 20, 16);

    // Label + HP bar when damaged
    ctx.font = '800 11px Inter, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.9)';
    ctx.strokeText(`🛡️ ${prop.name}`, sx, by - 12);
    ctx.fillStyle = '#ffd26b';
    ctx.fillText(`🛡️ ${prop.name}`, sx, by - 12);
    if (prop.hp > 0 && prop.hp < prop.maxHp) {
      const pct = Math.max(0, Math.min(1, prop.hp / Math.max(1, prop.maxHp)));
      ctx.fillStyle = 'rgba(0,0,0,0.85)';
      ctx.fillRect(sx - 34, by - 6, 68, 6);
      ctx.fillStyle = pct > 0.4 ? '#ffae2b' : '#ff4256';
      ctx.fillRect(sx - 34, by - 6, 68 * pct, 6);
    }
    ctx.restore();
    return;
  }

  // Interactive prop: Sealed Mystery Treasure Chest (封印秘宝箱)
  if (prop.kind === 'mystery_chest') {
    const pulse = 0.5 + 0.5 * Math.sin(simTime * 6 + prop.id);
    const chestH = 74;

    // Rotating golden-violet rune circle on floor + warm treasure radiance
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(255, 210, 76, ${(0.5 + 0.35 * pulse).toFixed(3)})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 44 + pulse * 4, 15 + pulse * 1.8, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(196, 125, 255, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.ellipse(sx, sy, 54 + pulse * 3, 19 + pulse * 1.5, 0, simTime * 2.2, simTime * 2.2 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const auraR = 66 + pulse * 12;
    drawRadialGlowStamp(ctx, sx, sy - 34, auraR, auraR, '#ffe070', 0.56 + 0.18 * pulse, 'soft');
    ctx.restore();

    // Render authentic ornate fantasy treasure chest sprite (loot-equip) scaled up with golden rim
    const chestAsset = assets.get('loot-equip');
    if (chestAsset) {
      const scale = chestH / Math.max(1, chestAsset.img.naturalHeight);
      const drawW = chestAsset.img.naturalWidth * scale;
      const drawH = chestH;
      const breath = 1 + Math.sin(simTime * 4.5 + prop.id) * 0.03;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(breath, 1 / breath);
      ctx.drawImage(chestAsset.img, -drawW * 0.5, -drawH * 0.94, drawW, drawH);
      if (prop.flashTimer > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.65;
        ctx.drawImage(chestAsset.img, -drawW * 0.5, -drawH * 0.94, drawW, drawH);
      }
      ctx.restore();
    } else {
      drawSpriteCentered(ctx, prop.spriteKey, sx, sy, 1, prop.width, chestH, '#ffd24c', {
        flash: prop.flashTimer > 0,
        simTime,
      });
    }

    // Orbiting golden treasure sparkles
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 3; k++) {
      const a = simTime * 3.4 + (k * Math.PI * 2) / 3;
      const px = sx + Math.cos(a) * 34;
      const py = sy - 38 + Math.sin(a * 2) * 14;
      ctx.fillStyle = k === 0 ? '#ffffff' : '#ffe47a';
      ctx.beginPath();
      ctx.arc(px, py, 2.4 + pulse * 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Overhead beacon & HP bar
    ctx.save();
    const labelX = Math.max(66, Math.min(STAGE_W - 66, sx));
    const bobLabelY = sy - chestH - 14 - Math.sin(simTime * 6) * 3;
    ctx.font = '900 12px Inter, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(8, 5, 14, 0.92)';
    ctx.strokeText('✨ 封印秘宝箱', labelX, bobLabelY);
    ctx.fillStyle = '#ffe47a';
    ctx.fillText('✨ 封印秘宝箱', labelX, bobLabelY);
    if (prop.hp > 0 && prop.hp < prop.maxHp) {
      const pct = Math.max(0, Math.min(1, prop.hp / Math.max(1, prop.maxHp)));
      ctx.fillStyle = 'rgba(0,0,0,0.84)';
      ctx.fillRect(sx - 26, sy - chestH - 8, 52, 5);
      ctx.fillStyle = '#ffd24c';
      ctx.fillRect(sx - 26, sy - chestH - 8, 52 * pct, 5);
    }
    ctx.restore();
    return;
  }

  // Interactive prop: Explosive Barrel (红焰危险桶)
  if (prop.kind === 'explosive_barrel') {
    const pulse = 0.5 + 0.5 * Math.sin(simTime * 7.5 + prop.id);
    // Floor warning ring
    ctx.save();
    ctx.strokeStyle = `rgba(255, 86, 48, ${(0.45 + 0.35 * pulse).toFixed(3)})`;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.ellipse(sx, sy, 42 + pulse * 4, 15 + pulse * 2, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Glowing fiery barrel body (procedural high-craft vector barrel)
    ctx.save();
    const w = 44;
    const h = 64;
    const bx = sx - w * 0.5;
    const by = sy - h;
    ctx.fillStyle = prop.flashTimer > 0 ? '#ffffff' : '#c62436';
    ctx.strokeStyle = '#ffae52';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(bx, by, w, h, [12, 12, 8, 8]);
    ctx.fill();
    ctx.stroke();
    if (prop.flashTimer <= 0) {
      ctx.fillStyle = 'rgba(255, 112, 68, 0.55)';
      ctx.fillRect(bx + 12, by + 3, 14, h - 6);
    }

    // Iron hoops
    ctx.fillStyle = '#2b2029';
    ctx.fillRect(bx - 2, by + 11, w + 4, 6);
    ctx.fillRect(bx - 2, by + h - 17, w + 4, 6);

    // Center glowing magma flame emblem
    ctx.fillStyle = '#ffe58f';
    ctx.beginPath();
    ctx.moveTo(sx, by + 20);
    ctx.quadraticCurveTo(sx + 12, by + 33, sx + 6, by + 44);
    ctx.quadraticCurveTo(sx, by + 47, sx - 6, by + 44);
    ctx.quadraticCurveTo(sx - 12, by + 33, sx, by + 20);
    ctx.fill();

    // Outer glow & label
    ctx.globalCompositeOperation = 'lighter';
    const glowR = 48 + pulse * 10;
    drawRadialGlowStamp(ctx, sx, by + 30, glowR, glowR, '#ff7a36', 0.44 + 0.18 * pulse, 'soft');
    ctx.restore();

    // Mini label & HP bar
    ctx.save();
    ctx.font = '800 11px Inter, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.88)';
    ctx.strokeText('🔥 烈焰桶', sx, sy - h - 12);
    ctx.fillStyle = '#ffb86b';
    ctx.fillText('🔥 烈焰桶', sx, sy - h - 12);
    if (prop.hp > 0 && prop.hp < prop.maxHp) {
      const pct = Math.max(0, Math.min(1, prop.hp / Math.max(1, prop.maxHp)));
      ctx.fillStyle = 'rgba(0,0,0,0.82)';
      ctx.fillRect(sx - 24, sy - h - 8, 48, 5);
      ctx.fillStyle = '#ff5a36';
      ctx.fillRect(sx - 24, sy - h - 8, 48 * pct, 5);
    }
    ctx.restore();
    return;
  }

  // Interactive prop: Frost Crystal (冰蓝晶柱)
  if (prop.kind === 'frost_crystal') {
    const pulse = 0.5 + 0.5 * Math.sin(simTime * 5.2 + prop.id);
    // Floor frost rune ellipse
    ctx.save();
    ctx.strokeStyle = `rgba(140, 233, 255, ${(0.45 + 0.3 * pulse).toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 40 + pulse * 3, 14, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Faceted crystal obelisk
    const h = 92;
    ctx.fillStyle = prop.flashTimer > 0 ? '#ffffff' : '#58d8f8';
    ctx.strokeStyle = '#d9fbff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy - h);
    ctx.lineTo(sx + 20, sy - h * 0.62);
    ctx.lineTo(sx + 16, sy - 4);
    ctx.lineTo(sx, sy + 2);
    ctx.lineTo(sx - 16, sy - 4);
    ctx.lineTo(sx - 20, sy - h * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Side crystal shards
    ctx.fillStyle = 'rgba(130, 228, 255, 0.72)';
    ctx.beginPath();
    ctx.moveTo(sx - 26, sy - 42);
    ctx.lineTo(sx - 12, sy - 28);
    ctx.lineTo(sx - 14, sy - 4);
    ctx.lineTo(sx - 26, sy - 10);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(sx + 26, sy - 38);
    ctx.lineTo(sx + 12, sy - 24);
    ctx.lineTo(sx + 14, sy - 4);
    ctx.lineTo(sx + 25, sy - 8);
    ctx.closePath();
    ctx.fill();

    // Inner bright vertical spine + glow
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(sx, sy - h + 6);
    ctx.lineTo(sx, sy - 8);
    ctx.stroke();

    ctx.globalCompositeOperation = 'lighter';
    const cryGlowR = 54 + pulse * 10;
    drawRadialGlowStamp(ctx, sx, sy - 48, cryGlowR, cryGlowR, '#8cecff', 0.46 + 0.18 * pulse, 'soft');
    ctx.restore();

    ctx.save();
    const labelX = Math.max(52, Math.min(STAGE_W - 52, sx));
    ctx.font = '800 11px Inter, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.88)';
    ctx.strokeText('❄ 霜晶柱', labelX, sy - h - 12);
    ctx.fillStyle = '#a8f0ff';
    ctx.fillText('❄ 霜晶柱', labelX, sy - h - 12);
    if (prop.hp > 0 && prop.hp < prop.maxHp) {
      const pct = Math.max(0, Math.min(1, prop.hp / Math.max(1, prop.maxHp)));
      ctx.fillStyle = 'rgba(0,0,0,0.82)';
      ctx.fillRect(sx - 24, sy - h - 8, 48, 5);
      ctx.fillStyle = '#7ce8ff';
      ctx.fillRect(sx - 24, sy - h - 8, 48 * pct, 5);
    }
    ctx.restore();
    return;
  }

  // Boss Interactive Mechanic: Hand-drawn Abyss Pillar scaled as Void Pylon with live purple tether to Boss
  if (prop.kind === 'boss_pylon') {
    const pulse = 0.5 + 0.5 * Math.sin(simTime * 8 + prop.id);
    const h = 148;
    const tipX = sx;
    const tipY = sy - h + 26;

    // Spinning violet-gold ground rune ring beneath the pylon
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#c47dff';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 48 + pulse * 5, 16 + pulse * 2, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#ffd86b';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([10, 7]);
    ctx.beginPath();
    ctx.ellipse(sx, sy, 60 + pulse * 4, 21 + pulse * 2, 0, simTime * 2, simTime * 2 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const pAuraR = 86 + pulse * 14;
    drawRadialGlowStamp(ctx, sx, sy - 76, pAuraR, pAuraR, '#ca80ff', 0.62, 'soft');
    ctx.restore();

    // Purple crackling energy tether linking pylon -> Boss
    if (bossAnchor) {
      const bx = bossAnchor.x - camX;
      const by = bossAnchor.y - bossAnchor.z - 96;
      const midX = (tipX + bx) * 0.5;
      const midY = Math.min(tipY, by) - 44 - Math.sin(simTime * 6) * 10;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(180, 107, 255, 0.55)';
      ctx.lineWidth = 9 + pulse * 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.quadraticCurveTo(midX, midY, bx, by);
      ctx.stroke();

      ctx.strokeStyle = '#f0d4ff';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      const segs = 10;
      for (let s = 0; s <= segs; s++) {
        const u = s / segs;
        const inv = 1 - u;
        const lx = inv * inv * tipX + 2 * inv * u * midX + u * u * bx;
        const ly = inv * inv * tipY + 2 * inv * u * midY + u * u * by;
        const jitter = s === 0 || s === segs ? 0 : Math.sin(simTime * 42 + s * 9 + prop.id) * 6;
        if (s === 0) ctx.moveTo(lx, ly);
        else ctx.lineTo(lx, ly + jitter);
      }
      ctx.stroke();

      // Animated energy beads streaming from pylon -> Boss
      for (let k = 0; k < 3; k++) {
        const u = (simTime * 0.95 + k / 3) % 1;
        const inv = 1 - u;
        const px = inv * inv * tipX + 2 * inv * u * midX + u * u * bx;
        const py = inv * inv * tipY + 2 * inv * u * midY + u * u * by;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Authentic hand-drawn gothic pillar sprite (scaled to 148px) for 100% art consistency
    const pillarAsset = assets.get('prop-abyss-pillar');
    if (pillarAsset) {
      const scale = h / Math.max(1, pillarAsset.img.naturalHeight);
      const drawW = pillarAsset.img.naturalWidth * scale;
      const drawH = h;
      const ax = pillarAsset.meta.anchorX ?? 0.5;
      const ay = pillarAsset.meta.anchorY ?? 0.96;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.drawImage(pillarAsset.img, -drawW * ax, -drawH * ay, drawW, drawH);
      if (prop.flashTimer > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.65;
        ctx.drawImage(pillarAsset.img, -drawW * ax, -drawH * ay, drawW, drawH);
      }
      ctx.restore();
    } else {
      drawSpriteCentered(ctx, prop.spriteKey, sx, sy, 1, prop.width, h, '#8f3fff', {
        flash: prop.flashTimer > 0,
        simTime,
      });
    }

    // Floating energy crown orb at spire tip
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const orbR = 28 + pulse * 7;
    drawRadialGlowStamp(ctx, tipX, tipY, orbR, orbR, '#ca80ff', 0.92, 'core');
    ctx.restore();

    // Overhead priority prompt + HP bar
    const pct = Math.max(0, Math.min(1, prop.hp / Math.max(1, prop.maxHp)));
    const barW = 74;
    ctx.save();
    ctx.fillStyle = 'rgba(8, 6, 14, 0.88)';
    ctx.fillRect(sx - barW * 0.5 - 1, sy - h - 14, barW + 2, 8);
    ctx.fillStyle = '#c47dff';
    ctx.fillRect(sx - barW * 0.5, sy - h - 13, barW * pct, 6);

    const bounceY = sy - h - 22 - Math.sin(simTime * 7) * 4;
    const pylonLabelX = Math.max(76, Math.min(STAGE_W - 76, sx));
    ctx.font = '900 12px Inter, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = 'rgba(8, 6, 14, 0.92)';
    ctx.strokeText('▼ 优先击碎充能柱!', pylonLabelX, bounceY);
    ctx.fillStyle = '#ffe082';
    ctx.fillText('▼ 优先击碎充能柱!', pylonLabelX, bounceY);
    ctx.restore();
    return;
  }

  if (prop.kind === 'abyss_pillar') {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 1 + Math.sin(simTime * 4) * 0.12;
    const pilR = 120 * pulse;
    drawRadialGlowStamp(ctx, sx, sy - 95, pilR, pilR, prop.activated ? '#ffb038' : '#b46bff', 0.56, 'soft');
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
  if (sx < -100 || sx > STAGE_W + 100) return;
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
    const alpha = loot.rarity === 'epic' || loot.rarity === 'mythic' ? 0.58 : 0.35;
    drawLinearRampStamp(ctx, sx - 20, groundY - 340, 40, 340, color, alpha, 'vertical_up');
    drawLinearRampStamp(ctx, sx - 7, groundY - 310, 14, 310, '#ffffff', alpha * 0.65, 'vertical_up');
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
  simTime: number,
): void {
  const sx = proj.x - camX;
  if (sx < -160 || sx > STAGE_W + 160) return;
  const sy = proj.y - proj.z - 42;
  const speed = Math.hypot(proj.vx, proj.vy);
  const dirX = speed > 1 ? proj.vx / speed : proj.vx >= 0 ? 1 : -1;
  const dirY = speed > 1 ? proj.vy / speed : 0;
  const ang = Math.atan2(dirY, dirX);
  const tailLen = Math.max(proj.radius * 2.5, 42);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Piercing Frost Lance (霜狼投枪) renders as sculpted ice spear with zero-gradient frost wake
  if (proj.element === 'frost' && proj.pierce) {
    ctx.translate(sx, sy);
    ctx.rotate(ang);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(140, 233, 255, 0.36)';
    ctx.lineWidth = proj.radius * 0.78;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-tailLen * 1.6, 0);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(205, 248, 255, 0.85)';
    ctx.lineWidth = proj.radius * 0.38;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-tailLen * 0.95, 0);
    ctx.stroke();

    // Lance head & frost fins
    const L = proj.radius * 1.75;
    const W = proj.radius * 0.48;
    ctx.fillStyle = '#bff4ff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(L, 0);
    ctx.lineTo(-L * 0.2, -W);
    ctx.lineTo(-L * 0.8, 0);
    ctx.lineTo(-L * 0.2, W);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(L * 0.85, 0);
    ctx.lineTo(-L * 0.35, -W * 0.4);
    ctx.lineTo(-L * 0.35, W * 0.4);
    ctx.closePath();
    ctx.fill();

    // Spectral frost-wolf Aura rings around piercing lance
    ctx.strokeStyle = 'rgba(205, 248, 255, 0.78)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(-L * 0.1, 0, W * 0.45, W * 1.15, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Zero-gradient directional comet energy trail (two layered alpha passes avoid per-projectile CanvasGradient churn)
  ctx.lineCap = 'round';
  ctx.strokeStyle = proj.color;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = proj.radius * 1.15;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx - dirX * tailLen, sy - dirY * tailLen);
  ctx.stroke();

  ctx.globalAlpha = 0.62;
  ctx.lineWidth = proj.radius * 0.62;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx - dirX * tailLen * 0.52, sy - dirY * tailLen * 0.52);
  ctx.stroke();

  // Zero-gradient concentric additive flare (replaces per-projectile createRadialGradient)
  ctx.fillStyle = proj.color;
  ctx.globalAlpha = 0.26;
  ctx.beginPath();
  ctx.arc(sx, sy, proj.radius * 1.65, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 0.68;
  ctx.beginPath();
  ctx.arc(sx, sy, proj.radius * 1.02, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Void orb orbiting halo / Frost 6-point crystal star core
  if (proj.element === 'void') {
    ctx.strokeStyle = '#e7b8ff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(sx, sy, proj.radius * 1.25, proj.radius * 0.55, simTime * 7, 0, Math.PI * 2);
    ctx.stroke();
    if (proj.isFinisher || proj.radius >= 34) {
      ctx.strokeStyle = '#ffd56b';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(sx, sy, proj.radius * 1.42, proj.radius * 0.46, -simTime * 5.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (proj.element === 'frost') {
    ctx.strokeStyle = '#d6f8ff';
    ctx.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      const a = simTime * 4 + (k * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(sx - Math.cos(a) * proj.radius * 0.9, sy - Math.sin(a) * proj.radius * 0.9);
      ctx.lineTo(sx + Math.cos(a) * proj.radius * 0.9, sy + Math.sin(a) * proj.radius * 0.9);
      ctx.stroke();
    }
  }

  // Bright star core
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(sx, sy, proj.radius * 0.72, proj.radius * 0.24, ang, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(sx, sy, proj.radius * 0.24, proj.radius * 0.72, ang, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function renderAwakeningSpeedLines(
  ctx: CanvasRenderingContext2D,
  timer: number,
  simTime: number,
  reduceFlash = false,
): void {
  if (timer <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = Math.min(reduceFlash ? 0.22 : 0.65, timer * (reduceFlash ? 0.35 : 0.9));
  ctx.strokeStyle = '#ffd56b';
  ctx.lineWidth = reduceFlash ? 2 : 3;
  const count = reduceFlash ? 10 : 22;
  for (let i = 0; i < count; i++) {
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
  const a11y = world as CombatWorld & WorldAccessibilityFields;
  const shakeScale = a11y.screenShakeScale ?? 1;
  const showDamageNumbers = a11y.showDamageNumbers ?? true;
  const reduceFlash = Boolean(a11y.reduceFlash);

  ctx.save();

  // Camera shake (respecting accessibility screenShakeScale)
  const shakeAmt = world.shakeTimer > 0 ? Math.min(10, world.shakeTimer * 36) * shakeScale : 0;
  const shakeX = shakeAmt > 0 ? Math.sin(world.simTime * 95) * shakeAmt : 0;
  const shakeY = shakeAmt > 0 ? Math.cos(world.simTime * 82) * shakeAmt * 0.6 : 0;
  ctx.translate(shakeX, shakeY);

  const camX = Math.round(world.cameraX);
  drawBackground(ctx, world.bgKey, camX, world.simTime, world.roomWidth);

  renderFloorDecals(ctx, world.decals, camX);
  if (world.roomHazards.length > 0) {
    renderRoomHazards(ctx, world.roomHazards, camX, world.simTime, reduceFlash);
  }
  if (world.contraPlatforms.length > 0) {
    renderContraPlatforms(ctx, world.contraPlatforms, camX);
  }
  if (world.contraHazards.length > 0) {
    renderContraHazards(ctx, world.contraHazards, camX, world.simTime, reduceFlash);
  }
  renderTelegraphs(ctx, world.telegraphs, camX, world.colorblindMode);
  renderVoidRifts(ctx, world.voidRifts, camX, world.simTime);

  let bossAnchor: { x: number; y: number; z: number } | null = null;
  for (let i = 0; i < world.enemies.length; i++) {
    const e = world.enemies[i];
    if (e.isBoss && e.hp > 0 && e.state !== 'dead') {
      bossAnchorScratch.x = e.x;
      bossAnchorScratch.y = e.y;
      bossAnchorScratch.z = e.z;
      bossAnchor = bossAnchorScratch;
      break;
    }
  }

  // Depth-sorted entities using pooled zero-alloc scratch array + in-place insertion sort
  let listLen = 0;
  for (let i = 0; i < world.props.length; i++) {
    const p = world.props[i];
    listLen = pushRenderSlot(listLen, 'prop', p.y, undefined, p);
  }
  for (let i = 0; i < world.loots.length; i++) {
    const l = world.loots[i];
    listLen = pushRenderSlot(listLen, 'loot', l.y, undefined, undefined, l);
  }
  for (let i = 0; i < world.enemies.length; i++) {
    const e = world.enemies[i];
    listLen = pushRenderSlot(listLen, 'actor', e.y, e);
  }
  listLen = pushRenderSlot(listLen, 'actor', world.player.y, world.player);
  if (world.coopPartner) {
    listLen = pushRenderSlot(listLen, 'actor', world.coopPartner.y, world.coopPartner);
  }
  for (let i = 0; i < world.projectiles.length; i++) {
    const pr = world.projectiles[i];
    listLen = pushRenderSlot(listLen, 'proj', pr.y, undefined, undefined, undefined, pr);
  }

  for (let i = 1; i < listLen; i++) {
    const cur = renderList[i];
    const curY = cur.y;
    let j = i - 1;
    while (j >= 0 && renderList[j].y > curY) {
      renderList[j + 1] = renderList[j];
      j -= 1;
    }
    renderList[j + 1] = cur;
  }

  const fever = getComboFeverBonus(world.comboRank);
  updatePlayerTrailSamples(world.player, world.simTime, world.comboCount, fever.tier);
  for (let i = 0; i < listLen; i++) {
    const entry = renderList[i];
    if (entry.kind === 'prop') renderProp(ctx, entry.prop!, camX, world.simTime, bossAnchor);
    else if (entry.kind === 'loot') renderLoot(ctx, entry.loot!, camX, world.simTime);
    else if (entry.kind === 'actor')
      renderActor(
        ctx,
        entry.actor!,
        camX,
        world.simTime,
        world.hitstopTimer > 0,
        reduceFlash,
        fever.tier,
        fever.color,
        world.colorblindMode,
      );
    else renderProjectile(ctx, entry.proj!, camX, world.simTime);
    // Clear references immediately so completed rooms are never retained by the module pool
    entry.actor = undefined;
    entry.prop = undefined;
    entry.loot = undefined;
    entry.proj = undefined;
  }

  renderAfterimages(ctx, world.afterimages, camX);
  if (world.contraRescuePods.length > 0) {
    renderContraRescuePods(ctx, world.contraRescuePods, camX, world.simTime);
  }
  if (world.roomMode === 'contra_assault' && world.player.hp > 0) {
    renderAssaultPlayerOverlays(ctx, world, camX);
  }
  if (world.coopPartner && world.coopPartner.hp > 0) {
    renderCoopPartnerBadge(ctx, world.coopPartner, camX);
  }
  if (world.contraBossArmorBroken === false && world.roomMode === 'contra_assault') {
    for (let i = 0; i < world.enemies.length; i++) {
      const e = world.enemies[i];
      if (e.isBoss && e.hp > 0 && (e.shieldHp ?? 0) > 0) {
        renderBossArmorHalo(ctx, e, camX, world.simTime, reduceFlash);
      }
    }
  }
  if (world.contraBarrierTimer > 0 && world.player.hp > 0) {
    renderContraBarrier(ctx, world.player, camX, world.simTime, world.contraBarrierTimer, reduceFlash);
  }
  if (world.contraDrops.length > 0) {
    renderContraDrops(ctx, world.contraDrops, camX, world.simTime);
  }
  if (world.contraCapsules.length > 0) {
    renderContraCapsules(ctx, world.contraCapsules, camX, world.simTime);
  }
  if (
    playerLook.trail &&
    playerLook.trail.id !== 'default' &&
    !renderQuality.low &&
    world.afterimages.length > 0
  ) {
    // Themed cosmetic afterimage shimmer accents on fresh hero ghosts
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < world.afterimages.length; i++) {
      const g = world.afterimages[i];
      if (!g.spriteKey.startsWith('hero-')) continue;
      const ratio = 1 - Math.min(1, g.age / Math.max(0.01, g.maxAge));
      if (ratio <= 0.1) continue;
      const gx = g.x - camX;
      const gy = g.y - g.z - 68;
      ctx.strokeStyle = playerLook.trail.primaryColor;
      ctx.globalAlpha = ratio * (reduceFlash ? 0.18 : 0.42);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(gx, gy, 24 * ratio + 12, 42 * ratio + 18, (g.tiltRad ?? 0) * 0.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
  renderVfxEvents(ctx, world.vfxEvents, camX, world.simTime, reduceFlash);
  renderParticles(ctx, world.particles, camX);
  renderFloatingTexts(ctx, world.floatingTexts, camX, showDamageNumbers);
  renderAwakeningSpeedLines(ctx, world.awakeningCutInTimer, world.simTime, reduceFlash);

  ctx.restore();

  renderCombatNavigationOverlay(ctx, world, camX);
  renderDangerOverlay(ctx, world, reduceFlash);
}

/** Floor traversal arrows, exit portal beacon, and off-screen threat edge pointers. */
function renderCombatNavigationOverlay(
  ctx: CanvasRenderingContext2D,
  world: CombatWorld,
  camX: number,
): void {
  const nav = world.getNavigationState();
  const simTime = world.simTime;
  const pulse = 0.5 + 0.5 * Math.sin(simTime * 7.5);

  // 1. Right-edge Abyss Exit Portal when room is cleared
  if (nav.showExitPortal) {
    const px = Math.min(STAGE_W - 44, Math.max(STAGE_W - 140, world.roomWidth - camX - 42));
    const py = (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    drawRadialGlowStamp(ctx, px, py - 52, 58, 96, '#62e39a', 0.85, 'core');

    ctx.strokeStyle = '#9effc8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(px, py - 52, 34 + pulse * 4, 72 + pulse * 4, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalCompositeOperation = 'source-over';
    ctx.font = '900 14px Inter, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe694';
    ctx.strokeStyle = 'rgba(0,0,0,0.88)';
    ctx.lineWidth = 3.5;
    ctx.strokeText('下一关 ▶', px, py - 134);
    ctx.fillText('下一关 ▶', px, py - 134);
    ctx.restore();
  }

  // 2. Floating marker above visible unactivated Abyss Pillar
  if (nav.pillarTarget) {
    const sx = nav.pillarTarget.x - camX;
    if (sx >= 30 && sx <= STAGE_W - 30) {
      const py = nav.pillarTarget.y - 236 - Math.sin(simTime * 5) * 6;
      ctx.save();
      ctx.font = '900 13px Inter, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(8, 6, 14, 0.9)';
      ctx.strokeText('▼ 击碎深渊柱', sx, py);
      ctx.fillStyle = '#e7b8ff';
      ctx.fillText('▼ 击碎深渊柱', sx, py);
      ctx.restore();
    }
  }

  // 3. Floor directional chevrons when advancing or far from enemies
  let nearestEnemyDist = Infinity;
  let nearestDir: 1 | -1 = 1;
  for (const e of world.enemies) {
    if (e.hp <= 0 || e.state === 'dead') continue;
    const dx = e.x - world.player.x;
    if (Math.abs(dx) < nearestEnemyDist) {
      nearestEnemyDist = Math.abs(dx);
      nearestDir = dx >= 0 ? 1 : -1;
    }
  }
  const showFloorGuide =
    nav.phase !== 'fight' || (Number.isFinite(nearestEnemyDist) && nearestEnemyDist > 340);
  if (showFloorGuide && world.player.hp > 0) {
    const dir: 1 | -1 =
      nav.phase !== 'fight' ? (nav.goDirection === 'left' ? -1 : 1) : nearestDir;
    const startX = world.player.x - camX + dir * 74;
    const floorY = world.player.y - 10;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const shift = ((simTime * 120 + i * 26) % 78) * dir;
      const cx = startX + shift;
      if (cx < 20 || cx > STAGE_W - 20) continue;
      ctx.strokeStyle = nav.phase === 'cleared' ? '#8cf5b8' : '#ffd56b';
      ctx.globalAlpha = (1 - Math.abs(shift) / 86) * (0.45 + 0.4 * pulse);
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - dir * 10, floorY - 12);
      ctx.lineTo(cx + dir * 8, floorY);
      ctx.lineTo(cx - dir * 10, floorY + 12);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4. Screen-edge threat badges when enemies remain off-screen left/right
  const drawEdgePointer = (
    side: 'left' | 'right',
    count: number,
    targetY: number | undefined,
    badge: string | undefined,
    priority: boolean | undefined,
  ) => {
    if (count <= 0) return;
    const dir = side === 'right' ? 1 : -1;
    const edgeX = side === 'right' ? STAGE_W - 34 - pulse * 5 : 34 + pulse * 5;
    const y = Math.max(FLOOR_MIN_Y - 40, Math.min(FLOOR_MAX_Y - 30, targetY ?? (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5)) - 46;
    const label = badge ? `${badge}` : `×${count}`;
    const col = priority ? '#ffd56b' : '#ff6b81';

    ctx.save();
    ctx.fillStyle = 'rgba(14, 10, 22, 0.88)';
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(edgeX - 24, y - 16, 48, 32, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(edgeX + dir * 32, y);
    ctx.lineTo(edgeX + dir * 19, y - 9);
    ctx.lineTo(edgeX + dir * 19, y + 9);
    ctx.closePath();
    ctx.fill();

    ctx.font = '900 12px Inter, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff3d6';
    ctx.fillText(label, edgeX - dir * 3, y + 1);
    ctx.restore();
  };

  drawEdgePointer('left', nav.offscreenLeft, nav.leftTargetY, nav.leftBadge, nav.leftPriority);
  drawEdgePointer('right', nav.offscreenRight, nav.rightTargetY, nav.rightBadge, nav.rightPriority);
}

/** Red edge flash on taking damage, plus a slow pulsing vignette while HP is low. */
function renderDangerOverlay(
  ctx: CanvasRenderingContext2D,
  world: CombatWorld,
  reduceFlash = false,
): void {
  const p = world.player;
  const hpPct = p.maxHp > 0 ? p.hp / p.maxHp : 1;
  let alpha = 0;
  if (world.hurtFlashTimer > 0) alpha = Math.max(alpha, Math.min(0.55, world.hurtFlashTimer * 1.7));
  if (p.hp > 0 && hpPct < 0.3) {
    const pulse = 0.5 + 0.5 * Math.sin(world.simTime * 5);
    alpha = Math.max(alpha, ((0.3 - hpPct) / 0.3) * 0.28 + pulse * 0.1);
  }
  if (reduceFlash) {
    alpha = Math.min(0.16, alpha * 0.28);
  }
  if (alpha <= 0.01) return;
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawDangerVignette(ctx, w, h, alpha);
  ctx.restore();
}

/** Flying red metallic weapon capsules in Iron Assault (zero shadowBlur). */
function renderContraCapsules(
  ctx: CanvasRenderingContext2D,
  capsules: readonly ContraCapsuleEntity[],
  camX: number,
  simTime: number,
): void {
  for (let i = 0; i < capsules.length; i++) {
    const cap = capsules[i];
    const sx = cap.x - camX;
    if (sx < -80 || sx > STAGE_W + 80) continue;
    const sy = cap.y - cap.z;
    const pulse = 0.5 + 0.5 * Math.sin(simTime * 11 + cap.id);
    const meta = CONTRA_POWERUP_META[cap.powerup];

    drawGroundShadow(ctx, sx, cap.y, cap.z, 22);

    ctx.save();
    ctx.translate(sx, sy);

    // Additive beacon ring behind pod
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const podGlowR = 36 + pulse * 8;
    drawRadialGlowStamp(ctx, 0, 0, podGlowR, podGlowR, '#ff563e', 0.72, 'soft');
    ctx.restore();

    // Swept metallic wings
    const wingFlap = Math.sin(simTime * 14 + cap.id) * 4;
    ctx.fillStyle = '#c8d4e6';
    ctx.strokeStyle = '#382230';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-26, -3);
    ctx.lineTo(-42, -13 + wingFlap);
    ctx.lineTo(-34, 6 + wingFlap * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(26, -3);
    ctx.lineTo(42, -13 + wingFlap);
    ctx.lineTo(34, 6 + wingFlap * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crimson metallic capsule hull
    ctx.fillStyle = '#cc1d34';
    ctx.strokeStyle = '#ffe08a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 27, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Specular highlight & glowing powerup core badge
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.beginPath();
    ctx.ellipse(-7, -6, 12, 3.6, -0.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#120b18';
    ctx.strokeStyle = meta.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 1, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.font = '900 11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(meta.shortBadge, 0, 1.5);
    ctx.restore();
  }
}

/** Bouncing Iron Assault emblem power-up pickups ([S][L][M][F][B], zero shadowBlur). */
function renderContraDrops(
  ctx: CanvasRenderingContext2D,
  drops: readonly ContraPowerupDrop[],
  camX: number,
  simTime: number,
): void {
  for (let i = 0; i < drops.length; i++) {
    const drop = drops[i];
    const sx = drop.x - camX;
    if (sx < -64 || sx > STAGE_W + 64) continue;
    const hover = drop.z <= 1 ? Math.sin(simTime * 7 + drop.id) * 4 : 0;
    const sy = drop.y - drop.z - 22 + hover;
    const pulse = 0.5 + 0.5 * Math.sin(simTime * 9 + drop.id);
    const meta = CONTRA_POWERUP_META[drop.kind];

    drawGroundShadow(ctx, sx, drop.y, drop.z, 19);

    ctx.save();
    ctx.translate(sx, sy);

    // Outer halo ring
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = meta.color;
    ctx.globalAlpha = 0.5 + pulse * 0.4;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, 22 + pulse * 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Falcon badge wings + hexagon medallion
    ctx.fillStyle = '#f5c249';
    ctx.strokeStyle = '#4a141c';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-24, -4);
    ctx.lineTo(-14, -12);
    ctx.lineTo(14, -12);
    ctx.lineTo(24, -4);
    ctx.lineTo(18, 9);
    ctx.lineTo(-18, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = meta.color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-13, -11, 26, 22, 6);
    ctx.fill();
    ctx.stroke();

    ctx.font = '900 15px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#120816';
    ctx.fillText(meta.shortBadge, 0.8, 1.4);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(meta.shortBadge, 0, 0.5);
    ctx.restore();
  }
}

/** Active [B] Invulnerable Barrier dome around player in Iron Assault (zero shadowBlur). */
function renderContraBarrier(
  ctx: CanvasRenderingContext2D,
  player: Actor,
  camX: number,
  simTime: number,
  remaining: number,
  reduceFlash: boolean,
): void {
  const sx = player.x - camX;
  const sy = player.y - player.z - 76;
  const blinkRate = remaining <= 2 ? 18 : 6;
  const pulse = 0.5 + 0.5 * Math.sin(simTime * blinkRate);
  const alphaMult = reduceFlash ? 0.45 : 1;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawRadialGlowStamp(ctx, sx, sy, 58, 76, '#4fe2ff', (0.3 + pulse * 0.14) * alphaMult, 'soft');

  ctx.strokeStyle = remaining <= 2 ? '#ffe066' : '#63ff9e';
  ctx.globalAlpha = (0.58 + pulse * 0.34) * alphaMult;
  ctx.lineWidth = 2.6;
  ctx.setLineDash([12, 6]);
  ctx.lineDashOffset = -simTime * 48;
  ctx.beginPath();
  ctx.ellipse(sx, sy, 54, 72, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/** Elevated 1-way steel catwalk platforms in Iron Assault (zero shadowBlur). */
function renderContraPlatforms(
  ctx: CanvasRenderingContext2D,
  platforms: readonly ContraPlatform[],
  camX: number,
): void {
  for (let i = 0; i < platforms.length; i++) {
    const plat = platforms[i];
    const sx = plat.x - camX;
    if (sx + plat.width < -60 || sx > STAGE_W + 60) continue;
    const midY = (plat.yMin + plat.yMax) * 0.5;
    const topY = midY - plat.z;

    ctx.save();
    // Ground drop shadow under catwalk
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.roundRect(sx + 6, midY - 12, plat.width - 12, 22, 8);
    ctx.fill();

    // Twin steel girder support pillars
    ctx.fillStyle = '#252d3c';
    ctx.strokeStyle = '#5a6c87';
    ctx.lineWidth = 1.5;
    for (const px of [sx + 18, sx + plat.width - 28]) {
      ctx.fillRect(px, topY + 12, 10, Math.max(12, plat.z - 8));
      ctx.strokeRect(px, topY + 12, 10, Math.max(12, plat.z - 8));
    }

    // Steel deck beam (zero per-frame gradient allocation)
    ctx.fillStyle = '#39475e';
    ctx.strokeStyle = '#ffd24c';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(sx, topY, plat.width, 16, 4);
    ctx.fill();
    ctx.fillStyle = '#7c92b0';
    ctx.fillRect(sx + 2, topY + 1, plat.width - 4, 4);
    ctx.fillStyle = '#1b2230';
    ctx.fillRect(sx + 2, topY + 12, plat.width - 4, 3);
    ctx.stroke();

    // Caution stripe accents along catwalk edge
    ctx.fillStyle = '#ffd24c';
    for (let x = sx + 10; x < sx + plat.width - 18; x += 26) {
      ctx.fillRect(x, topY + 11, 12, 3);
    }
    ctx.restore();
  }
}

/** Periodic Iron Assault stage traps: laser_gate, bombardment, hover_mine (zero shadowBlur). */
function renderContraHazards(
  ctx: CanvasRenderingContext2D,
  hazards: readonly ContraHazardZone[],
  camX: number,
  simTime: number,
  reduceFlash: boolean,
): void {
  const pulse = 0.5 + 0.5 * Math.sin(simTime * 12);
  for (let i = 0; i < hazards.length; i++) {
    const hz = hazards[i];
    const sx = hz.x - camX;
    if (sx < -120 || sx > STAGE_W + 120) continue;
    const warnRatio = hz.active ? 1 : Math.max(0, 1 - (hz.period - hz.timer) / 1.1);

    ctx.save();
    if (hz.kind === 'laser_gate') {
      // Floor emitter pylon
      ctx.fillStyle = '#2d1c2b';
      ctx.strokeStyle = hz.active ? '#ff4256' : '#ff9d3b';
      ctx.lineWidth = 2;
      ctx.fillRect(sx - 14, hz.y - 10, 28, 16);
      ctx.strokeRect(sx - 14, hz.y - 10, 28, 16);

      if (hz.active) {
        ctx.globalCompositeOperation = 'lighter';
        const w = Math.max(12, hz.width * 0.4);
        ctx.fillStyle = reduceFlash ? 'rgba(255, 66, 86, 0.35)' : 'rgba(255, 59, 86, 0.65)';
        ctx.fillRect(sx - w * 0.5, hz.y - 155, w, 155);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(sx - 3, hz.y - 155, 6, 155);
      } else if (warnRatio > 0.1) {
        ctx.strokeStyle = `rgba(255, 180, 66, ${(0.25 + warnRatio * 0.6).toFixed(2)})`;
        ctx.setLineDash([8, 6]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx, hz.y - 155);
        ctx.lineTo(sx, hz.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else if (hz.kind === 'hover_mine') {
      const my = hz.y - 44 + Math.sin(simTime * 5 + i) * 7;
      drawGroundShadow(ctx, sx, hz.y, 44, 16);
      ctx.fillStyle = '#2a2234';
      ctx.strokeStyle = hz.active ? '#ff4256' : '#ffd24c';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(sx, my, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = hz.active ? '#ff4256' : `rgba(255, 210, 76, ${(0.45 + pulse * 0.5).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, my, 6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // bombardment target reticle
      const r = Math.max(42, hz.width * 0.55);
      ctx.strokeStyle = hz.active ? '#ff4256' : 'rgba(255, 168, 66, 0.72)';
      ctx.lineWidth = hz.active ? 3 : 1.8;
      ctx.beginPath();
      ctx.ellipse(sx, hz.y, r, r * 0.36, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (hz.active) {
        ctx.fillStyle = reduceFlash ? 'rgba(255, 92, 48, 0.2)' : 'rgba(255, 92, 48, 0.38)';
        ctx.fill();
      }
    }
    ctx.restore();
  }
}

/** Destructible cyan scout/supply rescue pods in Iron Assault (zero shadowBlur). */
function renderContraRescuePods(
  ctx: CanvasRenderingContext2D,
  pods: readonly ContraRescuePod[],
  camX: number,
  simTime: number,
): void {
  for (let i = 0; i < pods.length; i++) {
    const pod = pods[i];
    if (pod.rescued) continue;
    const sx = pod.x - camX;
    if (sx < -80 || sx > STAGE_W + 80) continue;
    const pulse = 0.5 + 0.5 * Math.sin(simTime * 7 + i);

    drawGroundShadow(ctx, sx, pod.y, 0, 26);
    ctx.save();
    ctx.translate(sx, pod.y - 34);

    // Armored hexagonal rescue capsule
    ctx.fillStyle = '#18334a';
    ctx.strokeStyle = '#5ef2ff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-22, -30, 44, 56, 12);
    ctx.fill();
    ctx.stroke();

    // Glowing cyan visor window
    ctx.fillStyle = `rgba(94, 242, 255, ${(0.45 + pulse * 0.35).toFixed(2)})`;
    ctx.beginPath();
    ctx.roundRect(-13, -20, 26, 20, 6);
    ctx.fill();

    // Reward icon
    ctx.font = '900 13px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(pod.reward === 'bomb' ? '💣' : pod.reward === 'heal' ? '✚' : '★', 0, -10);

    // Mini HP bar above pod
    const ratio = Math.max(0, Math.min(1, pod.hp / Math.max(1, pod.maxHp)));
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(-20, -39, 40, 5);
    ctx.fillStyle = '#5ef2ff';
    ctx.fillRect(-20, -39, 40 * ratio, 5);
    ctx.restore();
  }
}

/** Interactive Biome Room Hazards for Campaign / Endless / Hero Trial rooms (zero shadowBlur). */
function renderRoomHazards(
  ctx: CanvasRenderingContext2D,
  hazards: readonly RoomHazardEntity[],
  camX: number,
  simTime: number,
  reduceFlash: boolean,
): void {
  const pulse = 0.5 + 0.5 * Math.sin(simTime * 6);
  for (let i = 0; i < hazards.length; i++) {
    const hz = hazards[i];
    const sx = hz.x - camX;
    if (sx < -140 || sx > STAGE_W + 140) continue;
    const col =
      hz.kind === 'poison_pool'
        ? '#52e088'
        : hz.kind === 'ice_patch'
          ? '#8ce9ff'
          : hz.kind === 'arc_pylon'
            ? '#4fd2ff'
            : hz.kind === 'void_well'
              ? '#b46bff'
              : '#ff6b3d';
    ctx.save();
    ctx.fillStyle = col;
    ctx.globalAlpha = hz.active ? (reduceFlash ? 0.16 : 0.28 + pulse * 0.08) : 0.12;
    ctx.beginPath();
    ctx.ellipse(sx, hz.y, hz.radius, hz.radius * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = col;
    ctx.globalAlpha = hz.active ? 0.8 : 0.36;
    ctx.lineWidth = hz.active ? 2.4 : 1.4;
    ctx.beginPath();
    ctx.ellipse(sx, hz.y, hz.radius, hz.radius * 0.36, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

/** Crouch posture ring & 8-way aim sightline in Iron Assault (zero shadowBlur). */
function renderAssaultPlayerOverlays(
  ctx: CanvasRenderingContext2D,
  world: CombatWorld,
  camX: number,
): void {
  const p = world.player;
  const sx = p.x - camX;
  const sy = p.y - p.z;
  ctx.save();
  if (world.contraCrouching) {
    ctx.strokeStyle = 'rgba(94, 242, 255, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(sx, p.y - p.z + 2, 34, 10, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (world.contraAimAngleDeg !== 0) {
    const rad = (world.contraAimAngleDeg * Math.PI) / 180;
    const muzzleX = sx + p.facing * 26;
    const muzzleY = sy - p.height * (world.contraCrouching ? 0.28 : 0.48);
    const len = 135;
    const endX = muzzleX + p.facing * Math.cos(rad) * len;
    const endY = muzzleY + Math.sin(rad) * len;
    ctx.strokeStyle = 'rgba(255, 224, 102, 0.65)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(muzzleX, muzzleY);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

/** Boss Armor Shield energy halo for Iron Assault mechanical bosses (zero shadowBlur). */
function renderBossArmorHalo(
  ctx: CanvasRenderingContext2D,
  boss: Actor,
  camX: number,
  simTime: number,
  reduceFlash: boolean,
): void {
  const sx = boss.x - camX;
  if (sx < -180 || sx > STAGE_W + 180) return;
  const sy = boss.y - boss.z - boss.height * 0.46;
  const pct = Math.max(0, Math.min(1, (boss.shieldHp ?? 0) / Math.max(1, boss.shieldMax ?? 1)));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = '#38e8ff';
  ctx.globalAlpha = (reduceFlash ? 0.35 : 0.75) * (0.55 + 0.45 * pct);
  ctx.lineWidth = 3.2;
  ctx.setLineDash([16, 8]);
  ctx.lineDashOffset = -simTime * 54;
  ctx.beginPath();
  ctx.ellipse(sx, sy, boss.width * 0.62, boss.height * 0.52, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/** Cyan P2 tag & mini HP bar above 2P Co-op Partner Hero (zero shadowBlur). */
function renderCoopPartnerBadge(
  ctx: CanvasRenderingContext2D,
  partner: Actor,
  camX: number,
): void {
  const sx = partner.x - camX;
  if (sx < -80 || sx > STAGE_W + 80) return;
  const sy = partner.y - partner.z - partner.height - 20;
  const ratio = Math.max(0, Math.min(1, partner.hp / Math.max(1, partner.maxHp)));
  ctx.save();
  ctx.fillStyle = 'rgba(10, 22, 38, 0.88)';
  ctx.strokeStyle = '#38e8ff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(sx - 28, sy - 14, 56, 20, 6);
  ctx.fill();
  ctx.stroke();

  ctx.font = '900 10px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#c8f6ff';
  ctx.fillText('P2', sx, sy - 6);

  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(sx - 22, sy + 1, 44, 4);
  ctx.fillStyle = '#52e088';
  ctx.fillRect(sx - 22, sy + 1, 44 * ratio, 4);
  ctx.restore();
}
