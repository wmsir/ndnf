/**
 * Season 1 Battle Pass ("第一赛季 · 破晓远征 / Dawn Expedition") — 20 Tiers, Dual Track, Zero Pay-to-Win.
 *
 * Design principles:
 * - Free Track (Lv.1..20): Gameplay currencies (Gold, Abyss Crystals, Abyss Shards), Starlight Tokens,
 *   plus signature free cosmetics (`title_walker`, `skin_ember`, `aura_crimson_eclipse`).
 * - Premium Track (Lv.1..20): 100% pure cosmetics & Starlight Tokens (exclusive skins `eclipse` & `seraph`,
 *   aura `celestial`, VFX trails `trail_frost` / `trail_meteor` / `trail_void`, titles `title_conqueror` &
 *   `title_sovereign`, plus 815 Starlight Tokens). ZERO Gold, ZERO Crystals, ZERO Shards -> strictly Zero-P2W!
 * - Pure buyout / web-free channels unlock the Premium track automatically via gameplay milestone (1 clear
 *   or 3 bosses defeated) or ownership of `pass_premium` / `supporter_pack` / `collector_bundle`.
 */
import type { SaveData } from '../types.ts';
import type { EntitlementId } from '../monetization/catalog.ts';
import { grantEntitlements, hasPremiumPassEntitlement } from '../monetization/entitlements.ts';
import { getBrowserStorage, type StorageLike } from './meta-save.ts';

export const BATTLEPASS_STORAGE_KEY = 'abyss_covenant_v1:battlepass';
export const BATTLEPASS_SEASON_ID = 's1_dawn_expedition';
export const BATTLEPASS_SEASON_NAME = '第一赛季 · 破晓远征';
export const BATTLEPASS_SEASON_SUBTITLE = 'Dawn Expedition · 20 阶赛季通行证（零数值付费）';
export const BATTLEPASS_MAX_TIER = 20;

/** Recommended XP awards wired by the game loop. */
export const BATTLEPASS_XP_REWARDS = {
  roomClear: 25,
  bossKill: 75,
  bountyClaim: 60,
  runClearBonus: 120,
  dailyClearBonus: 90,
} as const;

/** Cumulative XP required to unlock each tier (index 0 = Lv.1 = 0 XP, index 19 = Lv.20 = 3500 XP). */
export const BATTLEPASS_TIER_XP: readonly number[] = [
  0,    // Lv.1 (unlocked immediately so new players can claim Tier 1 welcome gift!)
  100,  // Lv.2
  200,  // Lv.3
  320,  // Lv.4
  440,  // Lv.5
  580,  // Lv.6
  720,  // Lv.7
  880,  // Lv.8
  1040, // Lv.9
  1220, // Lv.10
  1400, // Lv.11
  1600, // Lv.12
  1800, // Lv.13
  2020, // Lv.14
  2240, // Lv.15
  2480, // Lv.16
  2720, // Lv.17
  2980, // Lv.18
  3240, // Lv.19
  3500, // Lv.20
];

export type BattlePassTrack = 'free' | 'premium';

export type BattlePassRewardKind =
  | 'gold'
  | 'crystals'
  | 'shards'
  | 'starlight'
  | 'cosmetic';

export interface BattlePassRewardDef {
  kind: BattlePassRewardKind;
  amount?: number;
  entitlementId?: EntitlementId;
  label: string;
  icon: string;
  rarity: 'common' | 'rare' | 'epic' | 'mythic';
}

export interface BattlePassTierDef {
  tier: number;
  requiredXp: number;
  milestone?: boolean;
  free: BattlePassRewardDef;
  premium: BattlePassRewardDef;
}

export const BATTLEPASS_TIERS: readonly BattlePassTierDef[] = [
  {
    tier: 1,
    requiredXp: BATTLEPASS_TIER_XP[0],
    free: { kind: 'gold', amount: 180, label: '180 金币', icon: '◆', rarity: 'common' },
    premium: { kind: 'starlight', amount: 40, label: '40 星辉币', icon: '✦', rarity: 'rare' },
  },
  {
    tier: 2,
    requiredXp: BATTLEPASS_TIER_XP[1],
    free: { kind: 'crystals', amount: 20, label: '20 深渊结晶', icon: '💎', rarity: 'common' },
    premium: { kind: 'cosmetic', entitlementId: 'trail_frost', label: '拖尾 · 冰晶碎影', icon: '❄️', rarity: 'epic' },
  },
  {
    tier: 3,
    requiredXp: BATTLEPASS_TIER_XP[2],
    free: { kind: 'starlight', amount: 25, label: '25 星辉币', icon: '✦', rarity: 'rare' },
    premium: { kind: 'starlight', amount: 45, label: '45 星辉币', icon: '✦', rarity: 'rare' },
  },
  {
    tier: 4,
    requiredXp: BATTLEPASS_TIER_XP[3],
    free: { kind: 'shards', amount: 4, label: '4 深渊残片', icon: '🔷', rarity: 'common' },
    premium: { kind: 'starlight', amount: 50, label: '50 星辉币', icon: '✦', rarity: 'rare' },
  },
  {
    tier: 5,
    requiredXp: BATTLEPASS_TIER_XP[4],
    milestone: true,
    free: { kind: 'cosmetic', entitlementId: 'title_walker', label: '称号【破晓行者】', icon: '★', rarity: 'epic' },
    premium: { kind: 'cosmetic', entitlementId: 'skin_eclipse', label: '配色 · 永夜星穹', icon: '🌌', rarity: 'epic' },
  },
  {
    tier: 6,
    requiredXp: BATTLEPASS_TIER_XP[5],
    free: { kind: 'gold', amount: 260, label: '260 金币', icon: '◆', rarity: 'common' },
    premium: { kind: 'starlight', amount: 55, label: '55 星辉币', icon: '✦', rarity: 'rare' },
  },
  {
    tier: 7,
    requiredXp: BATTLEPASS_TIER_XP[6],
    free: { kind: 'starlight', amount: 30, label: '30 星辉币', icon: '✦', rarity: 'rare' },
    premium: { kind: 'starlight', amount: 60, label: '60 星辉币', icon: '✦', rarity: 'rare' },
  },
  {
    tier: 8,
    requiredXp: BATTLEPASS_TIER_XP[7],
    free: { kind: 'crystals', amount: 30, label: '30 深渊结晶', icon: '💎', rarity: 'rare' },
    premium: { kind: 'cosmetic', entitlementId: 'trail_meteor', label: '拖尾 · 烈焰星陨', icon: '☄️', rarity: 'epic' },
  },
  {
    tier: 9,
    requiredXp: BATTLEPASS_TIER_XP[8],
    free: { kind: 'shards', amount: 5, label: '5 深渊残片', icon: '🔷', rarity: 'rare' },
    premium: { kind: 'starlight', amount: 65, label: '65 星辉币', icon: '✦', rarity: 'rare' },
  },
  {
    tier: 10,
    requiredXp: BATTLEPASS_TIER_XP[9],
    milestone: true,
    free: { kind: 'cosmetic', entitlementId: 'skin_ember', label: '配色 · 炽炎余烬', icon: '🔥', rarity: 'epic' },
    premium: { kind: 'cosmetic', entitlementId: 'title_conqueror', label: '称号【苍穹征服者】', icon: '👑', rarity: 'epic' },
  },
  {
    tier: 11,
    requiredXp: BATTLEPASS_TIER_XP[10],
    free: { kind: 'starlight', amount: 35, label: '35 星辉币', icon: '✦', rarity: 'rare' },
    premium: { kind: 'starlight', amount: 70, label: '70 星辉币', icon: '✦', rarity: 'rare' },
  },
  {
    tier: 12,
    requiredXp: BATTLEPASS_TIER_XP[11],
    free: { kind: 'gold', amount: 360, label: '360 金币', icon: '◆', rarity: 'common' },
    premium: { kind: 'starlight', amount: 75, label: '75 星辉币', icon: '✦', rarity: 'rare' },
  },
  {
    tier: 13,
    requiredXp: BATTLEPASS_TIER_XP[12],
    free: { kind: 'crystals', amount: 40, label: '40 深渊结晶', icon: '💎', rarity: 'rare' },
    premium: { kind: 'starlight', amount: 80, label: '80 星辉币', icon: '✦', rarity: 'rare' },
  },
  {
    tier: 14,
    requiredXp: BATTLEPASS_TIER_XP[13],
    free: { kind: 'starlight', amount: 40, label: '40 星辉币', icon: '✦', rarity: 'rare' },
    premium: { kind: 'cosmetic', entitlementId: 'aura_celestial', label: '光环 · 星穹圣辉', icon: '✨', rarity: 'epic' },
  },
  {
    tier: 15,
    requiredXp: BATTLEPASS_TIER_XP[14],
    milestone: true,
    free: { kind: 'cosmetic', entitlementId: 'aura_crimson_eclipse', label: '光环 · 绯红蚀月', icon: '🌑', rarity: 'epic' },
    premium: { kind: 'cosmetic', entitlementId: 'trail_void', label: '拖尾 · 虚空雷鸣', icon: '⚡', rarity: 'mythic' },
  },
  {
    tier: 16,
    requiredXp: BATTLEPASS_TIER_XP[15],
    free: { kind: 'shards', amount: 7, label: '7 深渊残片', icon: '🔷', rarity: 'rare' },
    premium: { kind: 'starlight', amount: 85, label: '85 星辉币', icon: '✦', rarity: 'epic' },
  },
  {
    tier: 17,
    requiredXp: BATTLEPASS_TIER_XP[16],
    free: { kind: 'gold', amount: 500, label: '500 金币', icon: '◆', rarity: 'rare' },
    premium: { kind: 'starlight', amount: 90, label: '90 星辉币', icon: '✦', rarity: 'epic' },
  },
  {
    tier: 18,
    requiredXp: BATTLEPASS_TIER_XP[17],
    free: { kind: 'starlight', amount: 50, label: '50 星辉币', icon: '✦', rarity: 'epic' },
    premium: { kind: 'cosmetic', entitlementId: 'title_sovereign', label: '称号【破晓之主】', icon: '🏆', rarity: 'mythic' },
  },
  {
    tier: 19,
    requiredXp: BATTLEPASS_TIER_XP[18],
    free: { kind: 'crystals', amount: 55, label: '55 深渊结晶', icon: '💎', rarity: 'epic' },
    premium: { kind: 'starlight', amount: 100, label: '100 星辉币', icon: '✦', rarity: 'epic' },
  },
  {
    tier: 20,
    requiredXp: BATTLEPASS_TIER_XP[19],
    milestone: true,
    free: { kind: 'starlight', amount: 100, label: '100 星辉币', icon: '✦', rarity: 'mythic' },
    premium: { kind: 'cosmetic', entitlementId: 'skin_seraph', label: '配色 · 破晓炽天使', icon: '🌟', rarity: 'mythic' },
  },
];

export const BATTLEPASS_TIER_MAP: Record<number, BattlePassTierDef> = Object.fromEntries(
  BATTLEPASS_TIERS.map((t) => [t.tier, t]),
);

export interface BattlePassState {
  version: 1;
  seasonId: string;
  xp: number;
  claimedFree: number[];
  claimedPremium: number[];
  /** Pure cosmetic workshop currency earned from Battle Pass tiers. */
  starlightTokens: number;
}

export interface BattlePassLevelInfo {
  tier: number;
  maxTier: number;
  xp: number;
  xpIntoTier: number;
  xpForNextTier: number;
  pct: number;
  isMax: boolean;
}

export interface BattlePassClaimGrant {
  tier: number;
  track: BattlePassTrack;
  reward: BattlePassRewardDef;
}

export interface BattlePassClaimOutcome {
  state: BattlePassState;
  claimed: BattlePassClaimGrant[];
  goldGained: number;
  crystalsGained: number;
  shardsGained: number;
  starlightGained: number;
  entitlementsGained: EntitlementId[];
}

export function createDefaultBattlePassState(): BattlePassState {
  return {
    version: 1,
    seasonId: BATTLEPASS_SEASON_ID,
    xp: 0,
    claimedFree: [],
    claimedPremium: [],
    starlightTokens: 0,
  };
}

function normalizeTierList(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  for (const v of raw) {
    const n = Math.floor(Number(v));
    if (Number.isFinite(n) && n >= 1 && n <= BATTLEPASS_MAX_TIER) {
      seen.add(n);
    }
  }
  return [...seen].sort((a, b) => a - b);
}

export function normalizeBattlePassState(raw: Partial<BattlePassState> | null | undefined): BattlePassState {
  const base = createDefaultBattlePassState();
  if (!raw || typeof raw !== 'object') return base;
  const cleanXp = typeof raw.xp === 'number' && Number.isFinite(raw.xp) ? Math.max(0, Math.floor(raw.xp)) : 0;
  const cleanTokens =
    typeof raw.starlightTokens === 'number' && Number.isFinite(raw.starlightTokens)
      ? Math.max(0, Math.floor(raw.starlightTokens))
      : 0;
  return {
    version: 1,
    seasonId: typeof raw.seasonId === 'string' && raw.seasonId.trim() ? raw.seasonId : BATTLEPASS_SEASON_ID,
    xp: cleanXp,
    claimedFree: normalizeTierList(raw.claimedFree),
    claimedPremium: normalizeTierList(raw.claimedPremium),
    starlightTokens: cleanTokens,
  };
}

export function loadBattlePassState(storage?: StorageLike | null): BattlePassState {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return createDefaultBattlePassState();
  try {
    const raw = store.getItem(BATTLEPASS_STORAGE_KEY);
    if (!raw) return createDefaultBattlePassState();
    const parsed = JSON.parse(raw) as Partial<BattlePassState>;
    return normalizeBattlePassState(parsed);
  } catch {
    return createDefaultBattlePassState();
  }
}

export function saveBattlePassState(state: BattlePassState, storage?: StorageLike | null): boolean {
  const store = storage === undefined ? getBrowserStorage() : storage;
  if (!store) return false;
  try {
    store.setItem(BATTLEPASS_STORAGE_KEY, JSON.stringify(normalizeBattlePassState(state)));
    return true;
  } catch {
    return false;
  }
}

export function getBattlePassLevelInfo(state: Pick<BattlePassState, 'xp'>): BattlePassLevelInfo {
  const cleanXp = Math.max(0, Math.floor(Number.isFinite(state.xp) ? state.xp : 0));
  let tier = 1;
  for (let i = 1; i < BATTLEPASS_TIER_XP.length; i++) {
    if (cleanXp >= BATTLEPASS_TIER_XP[i]) tier = i + 1;
  }
  tier = Math.min(BATTLEPASS_MAX_TIER, tier);
  const isMax = tier >= BATTLEPASS_MAX_TIER;
  const floorXp = BATTLEPASS_TIER_XP[tier - 1] ?? 0;
  const nextXp = isMax ? floorXp : (BATTLEPASS_TIER_XP[tier] ?? floorXp + 260);
  const span = Math.max(1, nextXp - floorXp);
  const xpIntoTier = isMax ? span : Math.max(0, cleanXp - floorXp);
  return {
    tier,
    maxTier: BATTLEPASS_MAX_TIER,
    xp: cleanXp,
    xpIntoTier,
    xpForNextTier: span,
    pct: isMax ? 100 : Math.min(100, Math.round((xpIntoTier / span) * 100)),
    isMax,
  };
}

export function addBattlePassXp(
  state: BattlePassState,
  xp: number,
): {
  state: BattlePassState;
  before: BattlePassLevelInfo;
  after: BattlePassLevelInfo;
  tiersGained: number;
  xpAdded: number;
} {
  const xpAdded = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
  const before = getBattlePassLevelInfo(state);
  if (xpAdded <= 0) {
    return { state, before, after: before, tiersGained: 0, xpAdded: 0 };
  }
  const nextState: BattlePassState = {
    ...state,
    xp: state.xp + xpAdded,
  };
  const after = getBattlePassLevelInfo(nextState);
  return {
    state: nextState,
    before,
    after,
    tiersGained: Math.max(0, after.tier - before.tier),
    xpAdded,
  };
}

export function hasBattlePassPremium(save: SaveData, buyoutMilestoneEligible = false): boolean {
  return hasPremiumPassEntitlement(save, buyoutMilestoneEligible);
}

export function isBattlePassRewardClaimable(
  state: BattlePassState,
  tier: number,
  track: BattlePassTrack,
  hasPremium: boolean,
): boolean {
  if (!Number.isInteger(tier) || tier < 1 || tier > BATTLEPASS_MAX_TIER) return false;
  if (track === 'premium' && !hasPremium) return false;
  const info = getBattlePassLevelInfo(state);
  if (tier > info.tier) return false;
  const claimedList = track === 'free' ? state.claimedFree : state.claimedPremium;
  return !claimedList.includes(tier);
}

export function countClaimableBattlePassRewards(
  state: BattlePassState,
  hasPremium: boolean,
): number {
  const info = getBattlePassLevelInfo(state);
  let count = 0;
  for (let tier = 1; tier <= info.tier; tier++) {
    if (!state.claimedFree.includes(tier)) count += 1;
    if (hasPremium && !state.claimedPremium.includes(tier)) count += 1;
  }
  return count;
}

function emptyClaimOutcome(state: BattlePassState): BattlePassClaimOutcome {
  return {
    state,
    claimed: [],
    goldGained: 0,
    crystalsGained: 0,
    shardsGained: 0,
    starlightGained: 0,
    entitlementsGained: [],
  };
}

export function claimBattlePassReward(
  state: BattlePassState,
  tier: number,
  track: BattlePassTrack,
  hasPremium: boolean,
): BattlePassClaimOutcome {
  if (!isBattlePassRewardClaimable(state, tier, track, hasPremium)) {
    return emptyClaimOutcome(state);
  }
  const tierDef = BATTLEPASS_TIER_MAP[tier];
  if (!tierDef) return emptyClaimOutcome(state);

  const reward = track === 'free' ? tierDef.free : tierDef.premium;
  const claimedFree =
    track === 'free' ? [...state.claimedFree, tier].sort((a, b) => a - b) : state.claimedFree;
  const claimedPremium =
    track === 'premium' ? [...state.claimedPremium, tier].sort((a, b) => a - b) : state.claimedPremium;

  let goldGained = 0;
  let crystalsGained = 0;
  let shardsGained = 0;
  let starlightGained = 0;
  const entitlementsGained: EntitlementId[] = [];

  switch (reward.kind) {
    case 'gold':
      goldGained = reward.amount ?? 0;
      break;
    case 'crystals':
      crystalsGained = reward.amount ?? 0;
      break;
    case 'shards':
      shardsGained = reward.amount ?? 0;
      break;
    case 'starlight':
      starlightGained = reward.amount ?? 0;
      break;
    case 'cosmetic':
      if (reward.entitlementId) entitlementsGained.push(reward.entitlementId);
      break;
  }

  const nextState: BattlePassState = {
    ...state,
    claimedFree,
    claimedPremium,
    starlightTokens: state.starlightTokens + starlightGained,
  };

  return {
    state: nextState,
    claimed: [{ tier, track, reward }],
    goldGained,
    crystalsGained,
    shardsGained,
    starlightGained,
    entitlementsGained,
  };
}

export function claimAllBattlePassRewards(
  state: BattlePassState,
  hasPremium: boolean,
): BattlePassClaimOutcome {
  const info = getBattlePassLevelInfo(state);
  let cur = state;
  const claimed: BattlePassClaimGrant[] = [];
  let goldGained = 0;
  let crystalsGained = 0;
  let shardsGained = 0;
  let starlightGained = 0;
  const entSet = new Set<EntitlementId>();

  for (let tier = 1; tier <= info.tier; tier++) {
    const tracks: BattlePassTrack[] = hasPremium ? ['free', 'premium'] : ['free'];
    for (const track of tracks) {
      if (!isBattlePassRewardClaimable(cur, tier, track, hasPremium)) continue;
      const res = claimBattlePassReward(cur, tier, track, hasPremium);
      cur = res.state;
      claimed.push(...res.claimed);
      goldGained += res.goldGained;
      crystalsGained += res.crystalsGained;
      shardsGained += res.shardsGained;
      starlightGained += res.starlightGained;
      for (const ent of res.entitlementsGained) entSet.add(ent);
    }
  }

  return {
    state: cur,
    claimed,
    goldGained,
    crystalsGained,
    shardsGained,
    starlightGained,
    entitlementsGained: [...entSet],
  };
}

export function spendStarlightTokens(
  state: BattlePassState,
  cost: number,
): { ok: true; state: BattlePassState } | { ok: false; state: BattlePassState; error: string } {
  const cleanCost = Math.floor(Number(cost));
  if (!Number.isFinite(cleanCost) || cleanCost <= 0) {
    return { ok: false, state, error: '无效的星辉币消耗数量' };
  }
  if (state.starlightTokens < cleanCost) {
    return {
      ok: false,
      state,
      error: `星辉币不足（需要 ${cleanCost}，当前 ${state.starlightTokens}）`,
    };
  }
  return {
    ok: true,
    state: {
      ...state,
      starlightTokens: state.starlightTokens - cleanCost,
    },
  };
}

/** Applies claimed Battle Pass gameplay resources & cosmetic entitlements onto SaveData immutably. */
export function applyBattlePassRewardsToSave(
  save: SaveData,
  outcome: BattlePassClaimOutcome,
): SaveData {
  if (outcome.claimed.length === 0) return save;
  const withEnts = grantEntitlements(save, outcome.entitlementsGained);
  return {
    ...withEnts,
    gold: withEnts.gold + outcome.goldGained,
    abyssCrystals: withEnts.abyssCrystals + outcome.crystalsGained,
    abyssShards: withEnts.abyssShards + outcome.shardsGained,
  };
}
