import type {
  ClassId,
  DifficultyId,
  EquipmentItem,
  ForgeOutcome,
  ForgePreview,
  Rarity,
  SaveData,
  ShopListing,
} from '../types.ts';
import { FORGE_CONFIG, RARITY_META } from '../data/constants.ts';
import { BOONS } from '../data/boons.ts';
import { generateEquipmentDrop, rollAffixes } from '../data/equipment.ts';

// ============================================================================
// Weapon Aura Tiers & Item Stat Scaling
// ============================================================================

export function getWeaponAuraTier(enhanceLevel: number): 0 | 7 | 10 | 12 {
  if (enhanceLevel >= 12) return 12;
  if (enhanceLevel >= 10) return 10;
  if (enhanceLevel >= 7) return 7;
  return 0;
}

export function getItemEffectiveStats(item: EquipmentItem): {
  atk: number;
  hp: number;
  mp: number;
  critRate: number;
} {
  const atk = Math.round(
    item.baseAtk * (1 + item.enhanceLevel * FORGE_CONFIG.atkBonusPerLevel),
  );
  const hp = Math.round(
    item.baseHp * (1 + item.enhanceLevel * FORGE_CONFIG.hpBonusPerLevel),
  );
  return {
    atk,
    hp,
    mp: item.baseMp,
    critRate: item.baseCrit,
  };
}

// ============================================================================
// +0 -> +12 Safe Reinforcement Engine (Pity Bar, Zero Destruction)
// ============================================================================

export function getForgePreview(
  item: EquipmentItem,
  currentPity: number,
  talentDiscountPct = 0,
): ForgePreview {
  const currentLevel = Math.max(
    0,
    Math.min(FORGE_CONFIG.maxLevel, item.enhanceLevel),
  );
  const canForge = currentLevel < FORGE_CONFIG.maxLevel;
  const nextLevel = canForge ? currentLevel + 1 : currentLevel;

  const discountMult = Math.max(0.5, 1 - Math.max(0, talentDiscountPct));
  const rawGold = canForge ? FORGE_CONFIG.goldCosts[currentLevel] : 0;
  const rawCrystal = canForge ? FORGE_CONFIG.crystalCosts[currentLevel] : 0;
  const rawSoul = canForge ? FORGE_CONFIG.soulCosts[currentLevel] : 0;

  const goldCost = Math.round(rawGold * discountMult);
  const crystalCost = Math.floor(rawCrystal * discountMult);
  const soulCost = Math.floor(rawSoul * discountMult);

  const pityCurrent = Math.max(0, Math.min(FORGE_CONFIG.pityMax, currentPity));
  const guaranteedByPity = canForge && pityCurrent >= FORGE_CONFIG.pityMax;
  const baseRate = canForge ? FORGE_CONFIG.successRates[currentLevel] : 0;
  const successRate = guaranteedByPity ? 1.0 : baseRate;

  const curStats = getItemEffectiveStats(item);
  const nextStats = getItemEffectiveStats({
    ...item,
    enhanceLevel: nextLevel,
  });

  return {
    currentLevel,
    nextLevel,
    canForge,
    successRate,
    pityCurrent,
    pityMax: FORGE_CONFIG.pityMax,
    guaranteedByPity,
    goldCost,
    crystalCost,
    soulCost,
    atkGain: nextStats.atk - curStats.atk,
    hpGain: nextStats.hp - curStats.hp,
    auraTier: getWeaponAuraTier(nextLevel),
  };
}

export function attemptForge(params: {
  itemUid?: string;
  item?: EquipmentItem;
  save: SaveData;
  talentDiscountPct?: number;
  rng?: () => number;
}): {
  ok: boolean;
  error?: string;
  outcome: ForgeOutcome;
  save: SaveData;
} {
  const rng = params.rng ?? Math.random;
  const { save } = params;
  const targetUid = params.itemUid ?? params.item?.uid;
  const invIndex = targetUid
    ? save.inventory.findIndex((it) => it.uid === targetUid)
    : -1;
  const targetItem =
    invIndex >= 0 ? save.inventory[invIndex] : params.item;

  if (!targetItem) {
    throw new Error('attemptForge: missing target item');
  }

  const preview = getForgePreview(
    targetItem,
    save.forgePity,
    params.talentDiscountPct ?? 0,
  );

  if (!preview.canForge) {
    return {
      ok: false,
      error: '该装备已达最高强化等级 +12',
      outcome: {
        success: false,
        usedPity: false,
        oldLevel: targetItem.enhanceLevel,
        newLevel: targetItem.enhanceLevel,
        pityAfter: save.forgePity,
        item: targetItem,
      },
      save,
    };
  }

  if (save.gold < preview.goldCost) {
    return {
      ok: false,
      error: `金币不足（需要 ${preview.goldCost}）`,
      outcome: {
        success: false,
        usedPity: false,
        oldLevel: targetItem.enhanceLevel,
        newLevel: targetItem.enhanceLevel,
        pityAfter: save.forgePity,
        item: targetItem,
      },
      save,
    };
  }
  if (save.abyssCrystals < preview.crystalCost) {
    return {
      ok: false,
      error: `深渊结晶不足（需要 ${preview.crystalCost}）`,
      outcome: {
        success: false,
        usedPity: false,
        oldLevel: targetItem.enhanceLevel,
        newLevel: targetItem.enhanceLevel,
        pityAfter: save.forgePity,
        item: targetItem,
      },
      save,
    };
  }
  if (save.abyssSouls < preview.soulCost) {
    return {
      ok: false,
      error: `深渊之魂不足（需要 ${preview.soulCost}）`,
      outcome: {
        success: false,
        usedPity: false,
        oldLevel: targetItem.enhanceLevel,
        newLevel: targetItem.enhanceLevel,
        pityAfter: save.forgePity,
        item: targetItem,
      },
      save,
    };
  }

  const usedPity = preview.guaranteedByPity;
  const success = usedPity || rng() < preview.successRate;
  const oldLevel = targetItem.enhanceLevel;
  // Zero destruction & zero downgrade guarantee
  const newLevel = success ? oldLevel + 1 : oldLevel;
  const pityAfter = success
    ? 0
    : Math.min(FORGE_CONFIG.pityMax, save.forgePity + 1);

  const updatedItem: EquipmentItem = {
    ...targetItem,
    enhanceLevel: newLevel,
  };

  const nextInventory = [...save.inventory];
  if (invIndex >= 0) {
    nextInventory[invIndex] = updatedItem;
  }

  const nextSave: SaveData = {
    ...save,
    gold: save.gold - preview.goldCost,
    abyssCrystals: save.abyssCrystals - preview.crystalCost,
    abyssSouls: save.abyssSouls - preview.soulCost,
    forgePity: pityAfter,
    inventory: nextInventory,
    stats: {
      ...save.stats,
      maxEnhanceReached: Math.max(save.stats.maxEnhanceReached, newLevel),
    },
  };

  return {
    ok: true,
    outcome: {
      success,
      usedPity,
      oldLevel,
      newLevel,
      pityAfter,
      item: updatedItem,
    },
    save: nextSave,
  };
}

// ============================================================================
// Equipment Salvage -> Abyss Souls
// ============================================================================

export function getSalvageSoulsValue(item: EquipmentItem): number {
  return RARITY_META[item.rarity].salvageSouls + item.enhanceLevel * 2;
}

export function salvageItem(
  save: SaveData,
  itemUid: string,
): {
  ok: boolean;
  soulsGained: number;
  save: SaveData;
  salvaged: EquipmentItem | null;
  error?: string;
} {
  const isEquipped = Object.values(save.equipped).includes(itemUid);
  if (isEquipped) {
    return {
      ok: false,
      soulsGained: 0,
      save,
      salvaged: null,
      error: '无法分解已穿戴的装备，请先卸下',
    };
  }

  const idx = save.inventory.findIndex((it) => it.uid === itemUid);
  if (idx < 0) {
    return {
      ok: false,
      soulsGained: 0,
      save,
      salvaged: null,
      error: '背包中未找到该装备',
    };
  }

  const target = save.inventory[idx];
  const soulsGained = getSalvageSoulsValue(target);
  const nextInventory = save.inventory.filter((it) => it.uid !== itemUid);

  return {
    ok: true,
    soulsGained,
    salvaged: target,
    save: {
      ...save,
      abyssSouls: save.abyssSouls + soulsGained,
      inventory: nextInventory,
    },
  };
}

// ============================================================================
// Goblin Black-Market Shop Inventory Generator
// ============================================================================

const SHOP_RARITY_GOLD: Record<Rarity, number> = {
  common: 90,
  rare: 170,
  unique: 320,
  epic: 580,
  mythic: 950,
};

export function generateShopInventory(opts: {
  act: number;
  difficulty?: DifficultyId;
  classId?: ClassId;
  rng?: () => number;
}): ShopListing[] {
  const rng = opts.rng ?? Math.random;
  const act = Math.max(1, opts.act);

  const item1Rarity: Rarity = act >= 3 ? 'epic' : act === 2 ? 'unique' : 'rare';
  const item2Rarity: Rarity =
    act >= 2 && rng() < 0.45 ? 'epic' : rng() < 0.6 ? 'unique' : 'rare';

  const eq1 = generateEquipmentDrop({
    rarity: item1Rarity,
    slot: rng() < 0.5 ? 'weapon' : 'armor',
    act,
    classId: opts.classId,
    rng,
  });

  const eq2 = generateEquipmentDrop({
    rarity: item2Rarity,
    slot: 'accessory',
    act,
    classId: opts.classId,
    rng,
  });

  const boon = BOONS[Math.floor(rng() * BOONS.length)];

  return [
    {
      id: `shop_eq1_${act}_${Math.floor(rng() * 10000)}`,
      kind: 'equipment',
      title: eq1.name,
      desc: `[${RARITY_META[eq1.rarity].name}] ${eq1.desc}`,
      goldCost: SHOP_RARITY_GOLD[eq1.rarity] + act * 25,
      item: eq1,
      purchased: false,
    },
    {
      id: `shop_eq2_${act}_${Math.floor(rng() * 10000)}`,
      kind: 'equipment',
      title: eq2.name,
      desc: `[${RARITY_META[eq2.rarity].name}] ${eq2.desc}`,
      goldCost: SHOP_RARITY_GOLD[eq2.rarity] + act * 25,
      item: eq2,
      purchased: false,
    },
    {
      id: `shop_boon_${boon.id}`,
      kind: 'boon',
      title: `祝福卷轴：${boon.name}`,
      desc: boon.desc,
      goldCost: 175 + act * 35,
      boonId: boon.id,
      purchased: false,
    },
    {
      id: `shop_potions_${act}`,
      kind: 'potion_pack',
      title: '炼金补给包',
      desc: '立即恢复 45% HP/MP，并补充 +2 生命药剂与 +2 魔力药剂。',
      goldCost: 110 + act * 20,
      purchased: false,
    },
    {
      id: `shop_revive_${act}`,
      kind: 'revive_coin',
      title: '深渊复活币 ×1',
      desc: '本局额外获得 1 枚复活币（死亡时可原地半血复苏）。',
      goldCost: 230 + act * 45,
      purchased: false,
    },
  ];
}

// ============================================================================
// v3.0.0 Equipment Affix Reforge (Reforge Core +10% Floor or Crystals + Gold)
// ============================================================================

export interface ReforgeCost {
  canReforge: boolean;
  useCore: boolean;
  reforgeCoresCost: number;
  crystalCost: number;
  goldCost: number;
  floorBoostPct: number;
  reason?: string;
}

export interface ReforgeOutcome {
  ok: boolean;
  usedCore: boolean;
  message: string;
  error?: string;
  item: EquipmentItem;
  save: SaveData;
}

const REFORGE_GOLD_BY_RARITY: Record<Rarity, number> = {
  common: 0,
  rare: 120,
  unique: 200,
  epic: 300,
  mythic: 420,
};

const REFORGE_CRYSTALS_BY_RARITY: Record<Rarity, number> = {
  common: 0,
  rare: 10,
  unique: 18,
  epic: 28,
  mythic: 40,
};

export function getReforgeCost(item: EquipmentItem, save: SaveData): ReforgeCost {
  const affixCount = RARITY_META[item.rarity]?.affixCount ?? 0;
  if (affixCount <= 0) {
    return {
      canReforge: false,
      useCore: false,
      reforgeCoresCost: 0,
      crystalCost: 0,
      goldCost: 0,
      floorBoostPct: 0,
      reason: '普通品质装备没有可重铸词条',
    };
  }
  const hasCore = (save.reforgeCores ?? 0) >= 1;
  const baseGold = REFORGE_GOLD_BY_RARITY[item.rarity] ?? 200;
  if (hasCore) {
    return {
      canReforge: true,
      useCore: true,
      reforgeCoresCost: 1,
      crystalCost: 0,
      goldCost: baseGold,
      floorBoostPct: 0.1,
    };
  }
  return {
    canReforge: true,
    useCore: false,
    reforgeCoresCost: 0,
    crystalCost: REFORGE_CRYSTALS_BY_RARITY[item.rarity] ?? 18,
    goldCost: Math.round(baseGold * 1.25),
    floorBoostPct: 0,
  };
}

export function reforgeEquipmentAffixes(
  item: EquipmentItem,
  save: SaveData,
  rng: () => number = Math.random,
): ReforgeOutcome {
  const cost = getReforgeCost(item, save);
  if (!cost.canReforge) {
    return {
      ok: false,
      usedCore: false,
      message: cost.reason ?? '该装备无法重铸词条',
      error: cost.reason ?? '该装备无法重铸词条',
      item,
      save,
    };
  }

  if (save.gold < cost.goldCost) {
    const err = `金币不足（重铸需要 ${cost.goldCost} 金币）`;
    return { ok: false, usedCore: cost.useCore, message: err, error: err, item, save };
  }
  if (cost.useCore) {
    if ((save.reforgeCores ?? 0) < cost.reforgeCoresCost) {
      const err = `重铸核心不足（需要 ${cost.reforgeCoresCost} 枚）`;
      return { ok: false, usedCore: true, message: err, error: err, item, save };
    }
  } else if (save.abyssCrystals < cost.crystalCost) {
    const err = `深渊结晶不足（需要 ${cost.crystalCost} 枚结晶或 1 枚重铸核心）`;
    return { ok: false, usedCore: false, message: err, error: err, item, save };
  }

  const rolled = rollAffixes(item.rarity, rng);
  const nextAffixes = cost.useCore
    ? rolled.map((aff) => ({
        ...aff,
        value: aff.isPercent
          ? Math.round(aff.value * (1 + cost.floorBoostPct) * 1000) / 1000
          : Math.max(1, Math.round(aff.value * (1 + cost.floorBoostPct))),
      }))
    : rolled;

  // Mutate target item affixes cleanly AND return updated inventory copy
  item.affixes = nextAffixes;
  const nextInventory = save.inventory.map((it) =>
    it.uid === item.uid ? { ...it, affixes: nextAffixes } : it,
  );
  const nextSave: SaveData = {
    ...save,
    gold: save.gold - cost.goldCost,
    abyssCrystals: save.abyssCrystals - cost.crystalCost,
    reforgeCores: Math.max(0, (save.reforgeCores ?? 0) - cost.reforgeCoresCost),
    inventory: nextInventory,
  };

  const message = cost.useCore
    ? `✨ 消耗重铸核心，${item.name} 词条重铸完成（+10% 精炼保底）！`
    : `🔨 ${item.name} 词条重铸完成！`;

  return {
    ok: true,
    usedCore: cost.useCore,
    message,
    item,
    save: nextSave,
  };
}
