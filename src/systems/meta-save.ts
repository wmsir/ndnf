import type {
  EquipSlot,
  EquipmentItem,
  SaveData,
  SaveStats,
} from '../types.ts';
import {
  MAX_INVENTORY_SIZE,
  SAVE_STORAGE_KEY,
  SAVE_VERSION,
} from '../data/constants.ts';
import {
  createEquipmentFromTemplate,
  createStarterEquipment,
} from '../data/equipment.ts';
import { canUpgradeTalent } from '../data/talents.ts';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

function getBrowserStorage(): StorageLike | null {
  try {
    if (
      typeof globalThis !== 'undefined' &&
      'localStorage' in globalThis &&
      globalThis.localStorage
    ) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function createDefaultStats(): SaveStats {
  return {
    runsStarted: 0,
    runsCleared: 0,
    endlessBestDepth: 0,
    totalKills: 0,
    elitesKilled: 0,
    bossesKilled: 0,
    pillarsCleared: 0,
    treasureGoblinsKilled: 0,
    maxEnhanceReached: 0,
    boonsCollectedTotal: 0,
    duosTriggeredTotal: 0,
    highestCombo: 0,
  };
}

export function createDefaultSave(): SaveData {
  const starterKit = createStarterEquipment('berserker');
  const starterKatana = createEquipmentFromTemplate('wpn_storm_katana', {
    uid: 'starter_katana',
  });
  const starterStaff = createEquipmentFromTemplate('wpn_arcane_scepter', {
    uid: 'starter_scepter',
  });

  return {
    version: SAVE_VERSION,
    gold: 400,
    abyssCrystals: 20,
    abyssSouls: 8,
    forgePity: 0,
    selectedClass: 'berserker',
    selectedDifficulty: 'normal',
    equipped: {
      weapon: starterKit[0].uid,
      armor: starterKit[1].uid,
      accessory: starterKit[2].uid,
    },
    inventory: [...starterKit, starterKatana, starterStaff],
    talents: {},
    unlockedAchievements: [],
    claimedAchievements: [],
    dailyClearedDate: null,
    audioMode: 'flow',
    bgmVolume: 0.55,
    sfxVolume: 0.75,
    stats: createDefaultStats(),
  };
}

export function loadSave(storage?: StorageLike | null): SaveData {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return createDefaultSave();

  try {
    const raw = store.getItem(SAVE_STORAGE_KEY);
    if (!raw) {
      const fresh = createDefaultSave();
      saveGame(fresh, store);
      return fresh;
    }
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const base = createDefaultSave();
    return {
      ...base,
      ...parsed,
      version: SAVE_VERSION,
      equipped: {
        ...base.equipped,
        ...(parsed.equipped ?? {}),
      },
      inventory: Array.isArray(parsed.inventory)
        ? parsed.inventory
        : base.inventory,
      talents:
        parsed.talents && typeof parsed.talents === 'object'
          ? parsed.talents
          : {},
      unlockedAchievements: Array.isArray(parsed.unlockedAchievements)
        ? parsed.unlockedAchievements
        : [],
      claimedAchievements: Array.isArray(parsed.claimedAchievements)
        ? parsed.claimedAchievements
        : [],
      stats: {
        ...base.stats,
        ...(parsed.stats ?? {}),
      },
    };
  } catch {
    return createDefaultSave();
  }
}

export function saveGame(data: SaveData, storage?: StorageLike | null): void {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return;
  try {
    store.setItem(SAVE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function resetSave(storage?: StorageLike | null): SaveData {
  const fresh = createDefaultSave();
  saveGame(fresh, storage);
  return fresh;
}

export function getEquippedItems(save: SaveData): EquipmentItem[] {
  const byId = new Map(save.inventory.map((it) => [it.uid, it]));
  const slots: EquipSlot[] = ['weapon', 'armor', 'accessory'];
  const items: EquipmentItem[] = [];
  for (const slot of slots) {
    const uid = save.equipped[slot];
    if (uid) {
      const found = byId.get(uid);
      if (found) items.push(found);
    }
  }
  return items;
}

export function equipItem(save: SaveData, uid: string): SaveData {
  const item = save.inventory.find((it) => it.uid === uid);
  if (!item) return save;
  return {
    ...save,
    equipped: {
      ...save.equipped,
      [item.slot]: item.uid,
    },
  };
}

export function unequipSlot(save: SaveData, slot: EquipSlot): SaveData {
  return {
    ...save,
    equipped: {
      ...save.equipped,
      [slot]: null,
    },
  };
}

export function addItemToInventory(
  save: SaveData,
  item: EquipmentItem,
): { save: SaveData; added: boolean } {
  if (save.inventory.length >= MAX_INVENTORY_SIZE) {
    return { save, added: false };
  }
  if (save.inventory.some((it) => it.uid === item.uid)) {
    return { save, added: false };
  }
  return {
    added: true,
    save: {
      ...save,
      inventory: [...save.inventory, item],
    },
  };
}

export function upgradeTalent(
  save: SaveData,
  nodeId: string,
): { ok: boolean; save: SaveData; error?: string } {
  const check = canUpgradeTalent(nodeId, save.talents, save.abyssCrystals);
  if (!check.ok) {
    return { ok: false, save, error: check.reason };
  }

  const nextRank = (save.talents[nodeId] ?? 0) + 1;
  return {
    ok: true,
    save: {
      ...save,
      abyssCrystals: save.abyssCrystals - check.cost,
      talents: {
        ...save.talents,
        [nodeId]: nextRank,
      },
    },
  };
}

export interface RunSummaryForSave {
  goldGained: number;
  crystalsGained: number;
  soulsGained: number;
  itemsLooted?: EquipmentItem[];
  kills?: number;
  elitesKilled?: number;
  bossesKilled?: number;
  pillarsCleared?: number;
  treasureGoblinsKilled?: number;
  boonsCollected?: number;
  duosTriggered?: number;
  highestCombo?: number;
  endlessDepth?: number;
  cleared?: boolean;
  dailyClearedDate?: string | null;
}

export function applyRunResultsToSave(
  save: SaveData,
  summary: RunSummaryForSave,
): SaveData {
  let nextSave: SaveData = {
    ...save,
    gold: Math.max(0, save.gold + Math.round(summary.goldGained)),
    abyssCrystals: Math.max(
      0,
      save.abyssCrystals + Math.round(summary.crystalsGained),
    ),
    abyssSouls: Math.max(
      0,
      save.abyssSouls + Math.round(summary.soulsGained),
    ),
    dailyClearedDate:
      summary.dailyClearedDate ?? save.dailyClearedDate,
    stats: {
      ...save.stats,
      runsCleared: save.stats.runsCleared + (summary.cleared ? 1 : 0),
      endlessBestDepth: Math.max(
        save.stats.endlessBestDepth,
        summary.endlessDepth ?? 0,
      ),
      totalKills: save.stats.totalKills + (summary.kills ?? 0),
      elitesKilled: save.stats.elitesKilled + (summary.elitesKilled ?? 0),
      bossesKilled: save.stats.bossesKilled + (summary.bossesKilled ?? 0),
      pillarsCleared:
        save.stats.pillarsCleared + (summary.pillarsCleared ?? 0),
      treasureGoblinsKilled:
        save.stats.treasureGoblinsKilled +
        (summary.treasureGoblinsKilled ?? 0),
      boonsCollectedTotal:
        save.stats.boonsCollectedTotal + (summary.boonsCollected ?? 0),
      duosTriggeredTotal:
        save.stats.duosTriggeredTotal + (summary.duosTriggered ?? 0),
      highestCombo: Math.max(
        save.stats.highestCombo,
        summary.highestCombo ?? 0,
      ),
    },
  };

  if (summary.itemsLooted && summary.itemsLooted.length > 0) {
    for (const item of summary.itemsLooted) {
      const res = addItemToInventory(nextSave, item);
      nextSave = res.save;
    }
  }

  return nextSave;
}
