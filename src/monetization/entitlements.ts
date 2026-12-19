import type { ClassId, CosmeticLoadout, SaveData } from '../types.ts';
import {
  AURAS,
  PRODUCT_MAP,
  SKINS,
  TITLES,
  TRAILS,
  type EntitlementId,
  type ProductDef,
  type TrailDef,
} from './catalog.ts';

export type CosmeticKind = 'skin' | 'aura' | 'title' | 'trail';

export function hasEntitlement(save: SaveData, id: EntitlementId): boolean {
  return save.entitlements.includes(id);
}

export function ownsProduct(save: SaveData, product: ProductDef): boolean {
  return product.grants.every((g) => save.entitlements.includes(g));
}

/** Adds one entitlement to the save (idempotent). */
export function grantEntitlement(save: SaveData, id: EntitlementId): SaveData {
  if (save.entitlements.includes(id)) return save;
  return { ...save, entitlements: [...save.entitlements, id] };
}

/** Adds multiple entitlements to the save (idempotent). */
export function grantEntitlements(save: SaveData, ids: readonly EntitlementId[]): SaveData {
  if (ids.length === 0) return save;
  const set = new Set(save.entitlements);
  let changed = false;
  for (const id of ids) {
    if (!set.has(id)) {
      set.add(id);
      changed = true;
    }
  }
  return changed ? { ...save, entitlements: [...set] } : save;
}

/** Adds every entitlement of the product (idempotent). */
export function grantProduct(save: SaveData, productId: string): SaveData {
  const product = PRODUCT_MAP[productId];
  if (!product) return save;
  return grantEntitlements(save, product.grants);
}

/**
 * True if the player owns the Season 1 Premium Battle Pass entitlement directly,
 * via supporter_pack / collector_bundle (including legacy pre-v1.4 saves), or
 * via buyout progression unlock when `buyoutMilestoneEligible` is true.
 */
export function hasPremiumPassEntitlement(
  save: SaveData,
  buyoutMilestoneEligible = false,
): boolean {
  if (hasEntitlement(save, 'pass_premium')) return true;
  // Backward compatibility: players who redeemed supporter_pack/collector_bundle prior to v1.4.0
  if (
    hasEntitlement(save, 'skin_dawn') &&
    hasEntitlement(save, 'aura_dawn') &&
    hasEntitlement(save, 'title_pioneer')
  ) {
    return true;
  }
  if (
    buyoutMilestoneEligible &&
    (save.stats.runsCleared >= 1 || save.stats.bossesKilled >= 3 || save.covenant.bestHeatCleared >= 1)
  ) {
    return true;
  }
  return false;
}

export function isSkinUnlocked(save: SaveData, skinId: string): boolean {
  const skin = SKINS.find((s) => s.id === skinId);
  if (!skin) return false;
  return skin.requires === null || hasEntitlement(save, skin.requires);
}

export function isAuraUnlocked(save: SaveData, auraId: string): boolean {
  const aura = AURAS.find((a) => a.id === auraId);
  if (!aura) return false;
  return aura.requires === null || hasEntitlement(save, aura.requires);
}

export function isTrailUnlocked(save: SaveData, trailId: string): boolean {
  const trail = TRAILS.find((t) => t.id === trailId);
  if (!trail) return false;
  return trail.requires === null || hasEntitlement(save, trail.requires);
}

export function isTitleUnlocked(save: SaveData, titleId: string): boolean {
  const t = TITLES.find((x) => x.id === titleId);
  return Boolean(t && hasEntitlement(save, t.requires));
}

export interface ActiveCosmetics {
  skinId: string;
  auraId: string;
  titleId: string | null;
  trailId: string;
  /** Resolved non-default VFX trail definition, or `null` when using default trail. */
  trail: TrailDef | null;
}

/** Cosmetics that are actually applied: anything not owned falls back to default. */
export function resolveActiveCosmetics(
  save: SaveData,
  classId: ClassId,
): ActiveCosmetics {
  const wantedSkin = save.cosmetics.skins[classId] ?? 'default';
  const wantedAura = save.cosmetics.aura;
  const wantedTitle = save.cosmetics.title;
  const wantedTrail = save.cosmetics.trail ?? 'default';

  const resolvedTrailId =
    wantedTrail && isTrailUnlocked(save, wantedTrail) ? wantedTrail : 'default';
  const resolvedTrailDef =
    resolvedTrailId !== 'default'
      ? (TRAILS.find((t) => t.id === resolvedTrailId) ?? null)
      : null;

  return {
    skinId: isSkinUnlocked(save, wantedSkin) ? wantedSkin : 'default',
    auraId: isAuraUnlocked(save, wantedAura) ? wantedAura : 'default',
    titleId: wantedTitle && isTitleUnlocked(save, wantedTitle) ? wantedTitle : null,
    trailId: resolvedTrailId,
    trail: resolvedTrailDef,
  };
}

export function equipCosmetic(
  save: SaveData,
  kind: CosmeticKind,
  id: string | null,
  classId: ClassId,
): SaveData {
  const cos: CosmeticLoadout = {
    skins: { ...save.cosmetics.skins },
    aura: save.cosmetics.aura,
    title: save.cosmetics.title,
    trail: save.cosmetics.trail ?? 'default',
  };
  if (kind === 'skin' && id && isSkinUnlocked(save, id)) {
    cos.skins[classId] = id;
  } else if (kind === 'aura' && id && isAuraUnlocked(save, id)) {
    cos.aura = id;
  } else if (kind === 'title') {
    cos.title = id && isTitleUnlocked(save, id) ? id : null;
  } else if (kind === 'trail') {
    const target = id || 'default';
    if (!isTrailUnlocked(save, target)) return save;
    cos.trail = target;
  } else {
    return save;
  }
  return { ...save, cosmetics: cos };
}

/** Rewarded perks are granted without watching an ad for ad-free supporters. */
export function hasAdFreePerk(save: SaveData): boolean {
  return hasEntitlement(save, 'perk_ad_free');
}
