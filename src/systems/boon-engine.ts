import type {
  BoonCombatMods,
  BoonDef,
  BoonRarity,
  DuoSynergyDef,
  ElementTag,
  EquipmentItem,
} from '../types.ts';
import { createDefaultBoonMods } from '../data/constants.ts';
import {
  BOONS,
  BOON_MAP,
  DUO_MAP,
  DUO_SYNERGIES,
  ELEMENT_BONDS,
} from '../data/boons.ts';
import { computeEquipmentBonuses } from '../data/equipment.ts';
import { aggregateRelicEffects } from '../data/relics.ts';

// ============================================================================
// Element Tag Counting & Bond / Duo Evaluation
// ============================================================================

export function countElementTags(
  boonIds: string[],
): Record<ElementTag, number> {
  const counts: Record<ElementTag, number> = {
    blood: 0,
    thunder: 0,
    frost: 0,
    void: 0,
  };
  for (const id of boonIds) {
    const boon = BOON_MAP[id];
    if (boon) {
      counts[boon.element] += 1;
    }
  }
  return counts;
}

export interface ActiveElementBond {
  element: ElementTag;
  tier: 2 | 4;
  name: string;
  desc: string;
}

export function getActiveElementBonds(
  counts: Record<ElementTag, number>,
): ActiveElementBond[] {
  const active: ActiveElementBond[] = [];
  const elements: ElementTag[] = ['blood', 'thunder', 'frost', 'void'];

  for (const el of elements) {
    const count = counts[el];
    const def = ELEMENT_BONDS[el];
    if (count >= 2) {
      active.push({
        element: el,
        tier: 2,
        name: def.tier2Name,
        desc: def.tier2Desc,
      });
    }
    if (count >= 4) {
      active.push({
        element: el,
        tier: 4,
        name: def.tier4Name,
        desc: def.tier4Desc,
      });
    }
  }
  return active;
}

export function getEligibleDuos(
  boonIds: string[],
  ownedDuoIds: string[],
): DuoSynergyDef[] {
  const counts = countElementTags(boonIds);
  const ownedSet = new Set(ownedDuoIds);

  return DUO_SYNERGIES.filter((duo) => {
    if (ownedSet.has(duo.id)) return false;
    const minReq = duo.minPerElement ?? 1;
    return (
      counts[duo.elements[0]] >= minReq && counts[duo.elements[1]] >= minReq
    );
  });
}

// ============================================================================
// Combat Mod Aggregation (Boons + Elemental Bonds + Duos + Equipment Sets)
// ============================================================================

function applyPartialMods(
  target: BoonCombatMods,
  src: Partial<BoonCombatMods>,
): void {
  for (const [key, val] of Object.entries(src)) {
    if (val === undefined || key === 'activeSets') continue;
    if (typeof val === 'boolean') {
      if (val) {
        (target as unknown as Record<string, unknown>)[key] = true;
      }
    } else if (typeof val === 'number') {
      const curr = (target as unknown as Record<string, number>)[key] ?? 0;
      (target as unknown as Record<string, number>)[key] = curr + val;
    }
  }
}

export function aggregateBoonMods(params: {
  boonIds: string[];
  duoIds: string[];
  equippedItems?: EquipmentItem[];
  relicIds?: string[];
}): BoonCombatMods {
  const mods = createDefaultBoonMods();
  const counts = countElementTags(params.boonIds);

  // 1. Individual Boons
  for (const id of params.boonIds) {
    const boon = BOON_MAP[id];
    if (boon) {
      applyPartialMods(mods, boon.mods);
    }
  }

  // 2. Elemental Bond 2-piece & 4-piece Resonances
  const elements: ElementTag[] = ['blood', 'thunder', 'frost', 'void'];
  for (const el of elements) {
    const def = ELEMENT_BONDS[el];
    if (counts[el] >= 2) {
      applyPartialMods(mods, def.tier2Mods);
    }
    if (counts[el] >= 4) {
      applyPartialMods(mods, def.tier4Mods);
    }
  }

  // 3. Cross-Element Duo Synergies
  for (const duoId of params.duoIds) {
    const duo = DUO_MAP[duoId];
    if (duo) {
      applyPartialMods(mods, duo.mods);
    }
  }

  // 4. Equipment Percentage Affixes & Epic 2/3-Piece Set Bonuses
  if (params.equippedItems && params.equippedItems.length > 0) {
    const eqBonus = computeEquipmentBonuses(params.equippedItems);
    mods.atkPct += eqBonus.atkPct;
    mods.critRateBonus += eqBonus.critRate;
    mods.critDmgBonus += eqBonus.critDmg;
    mods.cdrPct += eqBonus.cdrPct;
    mods.atkSpeedPct += eqBonus.atkSpeedPct;
    mods.moveSpeedPct += eqBonus.moveSpeedPct;
    mods.activeSets = { ...eqBonus.activeSets };
    mods.elementDmgPct = {
      blood: mods.elementDmgPct.blood + eqBonus.elementDmgPct.blood,
      thunder: mods.elementDmgPct.thunder + eqBonus.elementDmgPct.thunder,
      frost: mods.elementDmgPct.frost + eqBonus.elementDmgPct.frost,
      void: mods.elementDmgPct.void + eqBonus.elementDmgPct.void,
    };
    applyPartialMods(mods, eqBonus.setMods);
  }

  // 4b. Cursed & Epic Relics (optional v3.0 run relics)
  if (params.relicIds && params.relicIds.length > 0) {
    const relicFx = aggregateRelicEffects(params.relicIds);
    applyPartialMods(mods, relicFx.mods);
  }

  // 5. Safety clamps for balance stability
  mods.freezeStacksThreshold = Math.max(3, Math.round(mods.freezeStacksThreshold));
  mods.cdrPct = Math.min(0.6, Math.max(0, mods.cdrPct));
  mods.dmgReductionPct = Math.min(0.65, Math.max(0, mods.dmgReductionPct));
  mods.armorPiercePct = Math.min(0.85, Math.max(0, mods.armorPiercePct));
  // Hard global lifesteal cap at 7.5% so berserker/blood builds keep low-HP risk-reward tension
  mods.lifestealPct = Math.min(0.075, Math.max(0, mods.lifestealPct));
  mods.chillSlowPct = Math.min(0.65, Math.max(0, mods.chillSlowPct));
  mods.frostShatterCdrSec = Math.min(3.0, Math.max(0, mods.frostShatterCdrSec ?? 0));
  mods.voidRiftImplodeMult = Math.min(3.2, Math.max(0, mods.voidRiftImplodeMult ?? 0));
  mods.overhealShieldPct = Math.min(1.2, Math.max(0, mods.overhealShieldPct ?? 0));
  mods.critBleedBurstPct = Math.min(0.65, Math.max(0, mods.critBleedBurstPct ?? 0));
  mods.killAttackSpeedStack = Math.min(0.14, Math.max(0, mods.killAttackSpeedStack ?? 0));

  return mods;
}

// ============================================================================
// Weighted 3-Card Boon Draft Generator (Supports Reroll Dice)
// ============================================================================

export type BoonDraftOption =
  | {
      kind: 'boon';
      id: string;
      name: string;
      icon: string;
      desc: string;
      element: ElementTag;
      rarity: BoonRarity;
      boon: BoonDef;
    }
  | {
      kind: 'duo';
      id: string;
      name: string;
      icon: string;
      desc: string;
      element: ElementTag;
      secondaryElement: ElementTag;
      rarity: 'duo';
      duo: DuoSynergyDef;
    };

export interface RollBoonDraftOptions {
  ownedBoonIds: string[];
  ownedDuoIds: string[];
  count?: number;
  rarityBonus?: number;
  excludeIds?: string[];
  /** Optional directional focus element from the cleared combat node */
  focusElement?: ElementTag;
  rng?: () => number;
}

export function rollBoonDraft(opts: RollBoonDraftOptions): BoonDraftOption[] {
  const rng = opts.rng ?? Math.random;
  const count = opts.count ?? 3;
  const rarityBonus = opts.rarityBonus ?? 0;

  const ownedBoons = new Set(opts.ownedBoonIds);
  const excluded = new Set(opts.excludeIds ?? []);
  const tagCounts = countElementTags(opts.ownedBoonIds);

  const candidates: Array<{ weight: number; option: BoonDraftOption }> = [];

  // Eligible Duo Synergies
  const eligibleDuos = getEligibleDuos(opts.ownedBoonIds, opts.ownedDuoIds);
  for (const duo of eligibleDuos) {
    if (excluded.has(duo.id)) continue;
    const synergyDepth =
      tagCounts[duo.elements[0]] + tagCounts[duo.elements[1]];
    let weight = 44 + synergyDepth * 6 + rarityBonus * 60;
    if ((duo.minPerElement ?? 1) >= 2) {
      // Apex 2+2 Duos earn an exciting late-run priority boost once requirements are met
      weight *= 1.35;
    }
    if (opts.focusElement && duo.elements.includes(opts.focusElement)) {
      weight *= 1.8;
    }
    candidates.push({
      weight,
      option: {
        kind: 'duo',
        id: duo.id,
        name: duo.name,
        icon: duo.icon,
        desc: duo.desc,
        element: duo.elements[0],
        secondaryElement: duo.elements[1],
        rarity: 'duo',
        duo,
      },
    });
  }

  // Remaining unowned Boons
  for (const boon of BOONS) {
    if (ownedBoons.has(boon.id) || excluded.has(boon.id)) continue;
    let weight =
      boon.rarity === 'common'
        ? 60
        : boon.rarity === 'rare'
          ? 34 + rarityBonus * 120
          : 14 + rarityBonus * 85;

    // Slight affinity bias toward elements the player has already started building
    if (tagCounts[boon.element] > 0) {
      weight *= 1.25;
    }

    // Strong directional bias when clearing a focused elemental combat node
    if (opts.focusElement && boon.element === opts.focusElement) {
      weight *= 3.2;
    }

    candidates.push({
      weight,
      option: {
        kind: 'boon',
        id: boon.id,
        name: boon.name,
        icon: boon.icon,
        desc: boon.desc,
        element: boon.element,
        rarity: boon.rarity,
        boon,
      },
    });
  }

  // Fallback if player owns nearly everything: allow excluded pool
  if (candidates.length === 0 && excluded.size > 0) {
    return rollBoonDraft({
      ...opts,
      excludeIds: [],
    });
  }

  const picked: BoonDraftOption[] = [];
  const pool = [...candidates];

  while (picked.length < count && pool.length > 0) {
    const totalWeight = pool.reduce((sum, entry) => sum + entry.weight, 0);
    let roll = rng() * totalWeight;
    let chosenIdx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      roll -= pool[i].weight;
      if (roll <= 0) {
        chosenIdx = i;
        break;
      }
    }
    picked.push(pool[chosenIdx].option);
    pool.splice(chosenIdx, 1);
  }

  return picked;
}
