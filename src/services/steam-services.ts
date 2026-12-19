/**
 * Steam commercial desktop service implementation + unified `createGameServices` factory.
 *
 * Talks exclusively to `DesktopBridge.steam` (IPC exposed by `electron/preload.cjs` and backed by
 * `electron/steam.cjs`). When running outside Steam (web, mobile, standalone desktop), every method
 * degrades safely to `local-services.ts` with zero errors.
 */
import type { ClassId, SaveData } from '../types.ts';
import type { StorageLike } from '../systems/meta-save.ts';
import { getDesktopBridge, type DesktopBridge, type SteamRuntimeInfo } from '../platform/runtime.ts';
import { PRODUCT_MAP } from '../monetization/catalog.ts';
import { ownsProduct } from '../monetization/entitlements.ts';
import {
  LocalAccountService,
  LocalLeaderboardService,
  createLocalServices,
  localRedeemGateway,
  mergeSaveConflict,
  sanitizeDisplayName,
} from './local-services.ts';
import type {
  AccountService,
  AchievementSyncService,
  ConflictResolution,
  EntitlementService,
  GameServices,
  PlayerProfile,
  PresenceService,
  PresenceState,
  SaveConflict,
  SaveSyncService,
  SyncResult,
} from './types.ts';

/**
 * Placeholder Steam DLC AppID mapping (fill real Steamworks Partner DLC AppIDs before launch).
 * Keeping IDs = 0 skips DLC queries until configured.
 */
export const STEAM_DLC_MAP: Record<string, { dlcAppId: number; entitlementIds: readonly string[] }> = {
  supporter_pack: { dlcAppId: 0, entitlementIds: ['skin_dawn', 'aura_dawn', 'title_dawn', 'ad_free'] },
  frost_pack: { dlcAppId: 0, entitlementIds: ['skin_frost'] },
  venom_pack: { dlcAppId: 0, entitlementIds: ['skin_venom'] },
  aura_pack: { dlcAppId: 0, entitlementIds: ['aura_frost', 'aura_venom', 'aura_prism'] },
  collector_bundle: {
    dlcAppId: 0,
    entitlementIds: ['skin_dawn', 'skin_frost', 'skin_venom', 'aura_dawn', 'aura_frost', 'aura_venom', 'aura_prism', 'title_dawn', 'ad_free'],
  },
};

const CLASS_LABEL: Record<ClassId, string> = {
  berserker: '狂战士',
  blademaster: '流光剑客',
  elementalist: '虚咒术士',
  warden: '霜戟守望',
  gunner: '赤星游侠',
  assassin: '影刃织夜',
  paladin: '圣辉裁决',
  brawler: '烈拳破军',
  archer: '翠风游隼',
  mecha: '机甲炮师',
};

/** Formats a concise localized Rich Presence status string for Steam Friends & Overlay. */
export function formatPresenceStatus(state: PresenceState): string {
  const cls = state.classId ? CLASS_LABEL[state.classId] ?? state.classId : '';
  if (state.detail) return state.detail;
  switch (state.scene) {
    case 'title':
      return '深渊契约 · 标题界面';
    case 'hub':
      return cls ? `破晓营地整备 · ${cls}` : '破晓营地整备中';
    case 'map':
      return state.act ? `第 ${state.act} 幕星图探索${cls ? ` · ${cls}` : ''}` : '深渊星图探索中';
    case 'combat':
      if (state.endlessDepth && state.endlessDepth > 0) {
        return `无尽深渊第 ${state.endlessDepth} 层${cls ? ` · ${cls}` : ''}`;
      }
      return `第 ${state.act ?? 1} 幕激战${cls ? ` · ${cls}` : ''}`;
    case 'boon_draft':
      return '元素祝福抉择中';
    case 'victory_cards':
      return '凯旋翻牌领奖';
    default:
      return '探索深渊契约';
  }
}

class SteamAccountService implements AccountService {
  readonly mode = 'steam' as const;
  private readonly fallback: LocalAccountService;
  private readonly bridge: DesktopBridge;
  private steamProfile: Partial<PlayerProfile> | null = null;

  constructor(storage: StorageLike | null, bridge: DesktopBridge) {
    this.fallback = new LocalAccountService(storage);
    this.bridge = bridge;
  }

  getProfile(): PlayerProfile {
    const base = this.fallback.getProfile();
    if (!this.steamProfile) return base;
    return { ...base, ...this.steamProfile };
  }

  setDisplayName(name: string): PlayerProfile {
    return this.fallback.setDisplayName(name);
  }

  async refreshProfile(): Promise<PlayerProfile> {
    const info = await this.bridge.steam?.getInfo().catch(() => null);
    if (info?.available && info.steamId) {
      this.steamProfile = {
        kind: 'account',
        provider: 'steam',
        externalId: info.steamId,
        displayName: info.personaName ? sanitizeDisplayName(info.personaName) : this.fallback.getProfile().displayName,
      };
    }
    return this.getProfile();
  }
}

class SteamAchievementSyncService implements AchievementSyncService {
  private readonly bridge: DesktopBridge;
  private sdkAvailable = false;

  constructor(bridge: DesktopBridge) {
    this.bridge = bridge;
    void bridge.steam
      ?.getInfo()
      .then((info) => {
        this.sdkAvailable = Boolean(info?.available);
      })
      .catch(() => undefined);
  }

  get available(): boolean {
    return this.sdkAvailable || Boolean(this.bridge.isSteam);
  }

  async unlock(achievementId: string): Promise<boolean> {
    const res = await this.bridge.steam?.unlockAchievement(achievementId).catch(() => null);
    return Boolean(res?.ok);
  }

  async syncAll(unlockedIds: readonly string[]): Promise<number> {
    let synced = 0;
    for (const id of unlockedIds) {
      const ok = await this.unlock(id);
      if (ok) synced += 1;
    }
    return synced;
  }
}

class SteamPresenceService implements PresenceService {
  private readonly bridge: DesktopBridge;
  private lastStatus = '';

  constructor(bridge: DesktopBridge) {
    this.bridge = bridge;
  }

  get available(): boolean {
    return Boolean(this.bridge.steam);
  }

  async update(state: PresenceState): Promise<void> {
    const status = formatPresenceStatus(state);
    if (status === this.lastStatus) return;
    this.lastStatus = status;
    await this.bridge.steam?.setRichPresence('status', status).catch(() => false);
  }

  async clear(): Promise<void> {
    this.lastStatus = '';
    await this.bridge.steam?.clearRichPresence().catch(() => false);
  }
}

class SteamEntitlementService implements EntitlementService {
  readonly source = 'steam' as const;
  private readonly bridge: DesktopBridge;

  constructor(bridge: DesktopBridge) {
    this.bridge = bridge;
  }

  owns(productId: string, save: SaveData): boolean {
    const product = PRODUCT_MAP[productId];
    return product ? ownsProduct(save, product) : save.entitlements.includes(productId);
  }

  async syncExternalEntitlements(save: SaveData): Promise<string[]> {
    const granted = new Set<string>(save.entitlements);
    const newlyFound: string[] = [];
    for (const spec of Object.values(STEAM_DLC_MAP)) {
      if (spec.dlcAppId <= 0) continue;
      const owned = await this.bridge.steam?.isDlcInstalled(spec.dlcAppId).catch(() => false);
      if (!owned) continue;
      for (const ent of spec.entitlementIds) {
        if (!granted.has(ent)) {
          granted.add(ent);
          newlyFound.push(ent);
        }
      }
    }
    return newlyFound;
  }
}

class SteamAutoCloudSaveSync implements SaveSyncService {
  readonly providerLabel = 'steam_auto_cloud';
  private info: SteamRuntimeInfo | null = null;
  private readonly bridge: DesktopBridge;

  constructor(bridge: DesktopBridge) {
    this.bridge = bridge;
    void bridge.steam
      ?.getInfo()
      .then((i) => {
        this.info = i;
      })
      .catch(() => undefined);
  }

  get available(): boolean {
    return Boolean(this.info?.cloudEnabled);
  }

  async push(): Promise<SyncResult> {
    // Steam Auto-Cloud automatically synchronizes `%APPDATA%/AbyssCovenant/saves/` on exit & launch.
    if (!this.available) {
      return {
        ok: false,
        reason: 'offline',
        message: 'Steam Auto-Cloud 未启用，进度已安全写入本地原子存档与 .bak 备份',
      };
    }
    return { ok: true, at: new Date().toISOString() };
  }

  async pull(): Promise<SaveData | null> {
    return null;
  }

  async resolveConflict(conflict: SaveConflict, strategy: ConflictResolution): Promise<SaveData> {
    if (strategy === 'keep_remote') return conflict.remote.save;
    if (strategy === 'merge_progress') return mergeSaveConflict(conflict.local.save, conflict.remote.save);
    return conflict.local.save;
  }
}

export function createSteamServices(
  storage: StorageLike | null,
  getSave: () => SaveData,
  bridge: DesktopBridge,
): GameServices {
  const account = new SteamAccountService(storage, bridge);
  void account.refreshProfile().catch(() => undefined);
  return {
    mode: 'steam',
    account,
    leaderboard: new LocalLeaderboardService(getSave, account),
    saveSync: new SteamAutoCloudSaveSync(bridge),
    redeem: localRedeemGateway,
    achievements: new SteamAchievementSyncService(bridge),
    presence: new SteamPresenceService(bridge),
    entitlements: new SteamEntitlementService(bridge),
  };
}

/**
 * Recommended service factory for `src/main.ts`:
 * automatically selects Steam-integrated services on Electron desktop when `bridge.steam` is
 * present (degrading cleanly outside Steam) and pure local services on web/mobile.
 */
export function createGameServices(
  storage: StorageLike | null,
  getSave: () => SaveData,
  bridge: DesktopBridge | null = getDesktopBridge(),
): GameServices {
  if (bridge?.steam) {
    return createSteamServices(storage, getSave, bridge);
  }
  return createLocalServices(storage, getSave);
}
