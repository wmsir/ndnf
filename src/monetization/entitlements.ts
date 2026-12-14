import type { ClassId, CosmeticLoadout, SaveData } from '../types.ts';
import {
  AURAS,
  PRODUCT_MAP,
  SKINS,
  TITLES,
  type EntitlementId,
  type ProductDef,
} from './catalog.ts';

export function hasEntitlement(save: SaveData, id: EntitlementId): boolean {
  return save.entitlements.includes(id);
}

export function ownsProduct(save: SaveData, product: ProductDef): boolean {
  return product.grants.every((g) => save.entitlements.includes(g));
}

/** Adds every entitlement of the product (idempotent). */
export function grantProduct(save: SaveData, productId: string): SaveData {
  const product = PRODUCT_MAP[productId];
  if (!product) return save;
  const set = new Set(save.entitlements);
  for (const g of product.grants) set.add(g);
  return { ...save, entitlements: [...set] };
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

export function isTitleUnlocked(save: SaveData, titleId: string): boolean {
  const t = TITLES.find((x) => x.id === titleId);
  return Boolean(t && hasEntitlement(save, t.requires));
}

/** Cosmetics that are actually applied: anything not owned falls back to default. */
export function resolveActiveCosmetics(
  save: SaveData,
  classId: ClassId,
): { skinId: string; auraId: string; titleId: string | null } {
  const wantedSkin = save.cosmetics.skins[classId] ?? 'default';
  const wantedAura = save.cosmetics.aura;
  const wantedTitle = save.cosmetics.title;
  return {
    skinId: isSkinUnlocked(save, wantedSkin) ? wantedSkin : 'default',
    auraId: isAuraUnlocked(save, wantedAura) ? wantedAura : 'default',
    titleId: wantedTitle && isTitleUnlocked(save, wantedTitle) ? wantedTitle : null,
  };
}

export function equipCosmetic(
  save: SaveData,
  kind: 'skin' | 'aura' | 'title',
  id: string | null,
  classId: ClassId,
): SaveData {
  const cos: CosmeticLoadout = {
    skins: { ...save.cosmetics.skins },
    aura: save.cosmetics.aura,
    title: save.cosmetics.title,
  };
  if (kind === 'skin' && id && isSkinUnlocked(save, id)) cos.skins[classId] = id;
  else if (kind === 'aura' && id && isAuraUnlocked(save, id)) cos.aura = id;
  else if (kind === 'title') cos.title = id && isTitleUnlocked(save, id) ? id : null;
  else return save;
  return { ...save, cosmetics: cos };
}

/** Rewarded perks are granted without watching an ad for ad-free supporters. */
export function hasAdFreePerk(save: SaveData): boolean {
  return hasEntitlement(save, 'perk_ad_free');
}
