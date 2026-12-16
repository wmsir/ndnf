/**
 * Service seams between the game and anything that lives in Steamworks or a future online server.
 *
 * - Single-player web/mobile: `createLocalServices()` in `local-services.ts`
 * - Steam commercial desktop: `createSteamServices()` / `createGameServices()` in `steam-services.ts`
 * - Future online / co-op: implement these exact interfaces against `online-protocol.ts`
 */
import type { ClassId, SaveData, SceneId } from '../types.ts';
import type { RedeemOutcome } from '../monetization/redeem-service.ts';

export type ServiceMode = 'offline' | 'steam' | 'online';
export type AccountProviderKind = 'local' | 'steam' | 'online';

export interface PlayerProfile {
  /** Stable random id created on first launch. Steam/online builds link it to an external id. */
  playerId: string;
  displayName: string;
  /** `guest` = local only; `account` = backed by Steam or an online account */
  kind: 'guest' | 'account';
  createdAt: string;
  provider?: AccountProviderKind;
  /** External platform account id (e.g. SteamID64 or backend user id). */
  externalId?: string;
}

export interface AccountService {
  readonly mode: ServiceMode;
  getProfile(): PlayerProfile;
  setDisplayName(name: string): PlayerProfile;
  /** Optional async hydrate for Steam persona / online session refresh. */
  refreshProfile?(): Promise<PlayerProfile>;
}

export type BoardId =
  | { kind: 'weekly'; week: string }
  | { kind: 'boss_rush'; classId: ClassId }
  | { kind: 'time_trial'; classId: ClassId }
  | { kind: 'endless_depth' };

/** Lower is better for times, higher is better for depth; see `boardOrder`. */
export interface ScoreEntry {
  playerId: string;
  displayName: string;
  value: number;
  classId?: ClassId;
  date: string;
  isSelf: boolean;
}

export interface ScoreSubmission {
  value: number;
  classId?: ClassId;
  date: string;
  /** Optional deterministic run digest for online leaderboard verification. */
  runDigest?: string;
}

export interface LeaderboardService {
  /** `device` = only this device's results; `global` = everyone's (online build) */
  readonly scope: 'device' | 'global';
  submit(board: BoardId, entry: ScoreSubmission): Promise<void>;
  top(board: BoardId, limit?: number): Promise<ScoreEntry[]>;
}

export interface CloudSaveEnvelope {
  revision: number;
  updatedAt: string;
  deviceId: string;
  checksum: string;
  save: SaveData;
}

export interface SaveConflict {
  local: CloudSaveEnvelope;
  remote: CloudSaveEnvelope;
}

export type ConflictResolution = 'keep_local' | 'keep_remote' | 'merge_progress';

export type SyncResult =
  | { ok: true; at: string; revision?: number }
  | {
      ok: false;
      reason: 'offline' | 'conflict' | 'error';
      message: string;
      conflict?: SaveConflict;
    };

export interface SaveSyncService {
  /** False in pure offline builds; true when Steam Auto-Cloud or online cloud save is live. */
  readonly available: boolean;
  /** Human-readable provider badge (`local`, `steam_auto_cloud`, `online_cloud`). */
  readonly providerLabel?: string;
  push(save: SaveData): Promise<SyncResult>;
  pull(): Promise<SaveData | null>;
  pullEnvelope?(): Promise<CloudSaveEnvelope | null>;
  resolveConflict?(conflict: SaveConflict, strategy: ConflictResolution): Promise<SaveData>;
}

export interface AchievementSyncService {
  readonly available: boolean;
  unlock(achievementId: string): Promise<boolean>;
  syncAll(unlockedIds: readonly string[]): Promise<number>;
}

export interface PresenceState {
  scene: SceneId;
  classId?: ClassId;
  act?: number;
  endlessDepth?: number;
  detail?: string;
}

export interface PresenceService {
  readonly available: boolean;
  update(state: PresenceState): Promise<void>;
  clear(): Promise<void>;
}

export interface EntitlementService {
  readonly source: AccountProviderKind;
  owns(productId: string, save: SaveData): boolean;
  /** Fetches platform-owned entitlements (e.g. Steam DLCs or server inventory) to merge into SaveData. */
  syncExternalEntitlements(save: SaveData): Promise<string[]>;
}

export interface RedeemGateway {
  /** `offline` = signed codes checked on the device; `online` = server marks codes as used */
  readonly mode: 'offline' | 'online';
  isEnabled(): boolean;
  redeem(save: SaveData, code: string): Promise<RedeemOutcome>;
}

export interface GameServices {
  readonly mode: ServiceMode;
  account: AccountService;
  leaderboard: LeaderboardService;
  saveSync: SaveSyncService;
  redeem: RedeemGateway;
  achievements: AchievementSyncService;
  presence: PresenceService;
  entitlements: EntitlementService;
}

export function boardOrder(board: BoardId): 'asc' | 'desc' {
  return board.kind === 'endless_depth' ? 'desc' : 'asc';
}

export function boardKey(board: BoardId): string {
  switch (board.kind) {
    case 'weekly':
      return `weekly:${board.week}`;
    case 'boss_rush':
    case 'time_trial':
      return `${board.kind}:${board.classId}`;
    default:
      return board.kind;
  }
}
