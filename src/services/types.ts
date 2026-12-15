/**
 * Service seams between the game and anything that could later live on a server.
 *
 * The single-player build wires the local implementations in local-services.ts. An online
 * build only has to provide other implementations of these interfaces (e.g. talking to an
 * HTTP API) and pass them to `createGameServices`; game code calls the interfaces and does
 * not care which one it gets. See docs/CLIENTS.md for the plan.
 */
import type { ClassId, SaveData } from '../types.ts';
import type { RedeemOutcome } from '../monetization/redeem-service.ts';
import type { ErrorEntry } from '../platform/diagnostics.ts';

export type ServiceMode = 'offline' | 'online';

export interface PlayerProfile {
  /** Stable random id created on first launch. An online build links it to an account. */
  playerId: string;
  displayName: string;
  /** `guest` = local only; `account` = signed in to an online account */
  kind: 'guest' | 'account';
  createdAt: string;
}

export interface AccountService {
  readonly mode: ServiceMode;
  getProfile(): PlayerProfile;
  setDisplayName(name: string): PlayerProfile;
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
}

export interface LeaderboardService {
  /** `device` = only this device's results; `global` = everyone's (online build) */
  readonly scope: 'device' | 'global';
  submit(board: BoardId, entry: ScoreSubmission): Promise<void>;
  top(board: BoardId, limit?: number): Promise<ScoreEntry[]>;
}

export type SyncResult = { ok: true; at: string } | { ok: false; reason: 'offline' | 'conflict' | 'error'; message: string };

export interface SaveSyncService {
  /** False in the single-player build: the UI hides cloud-save actions. */
  readonly available: boolean;
  push(save: SaveData): Promise<SyncResult>;
  pull(): Promise<SaveData | null>;
}

export interface RedeemGateway {
  /** `offline` = signed codes checked on the device; `online` = server marks codes as used */
  readonly mode: ServiceMode;
  isEnabled(): boolean;
  redeem(save: SaveData, code: string): Promise<RedeemOutcome>;
}

/**
 * Where game errors go besides the on-device log. The single-player build keeps them local
 * (players copy the report from Settings); an online build can upload them here.
 */
export interface DiagnosticsService {
  readonly remote: boolean;
  report(entry: ErrorEntry): Promise<void>;
}

export interface GameServices {
  readonly mode: ServiceMode;
  account: AccountService;
  leaderboard: LeaderboardService;
  saveSync: SaveSyncService;
  redeem: RedeemGateway;
  diagnostics: DiagnosticsService;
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
