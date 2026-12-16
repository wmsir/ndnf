/**
 * Future-ready online & co-op protocol contracts (zero runtime network dependency in single-player).
 *
 * When 《深渊契约》 expands into an online / co-op edition:
 * 1. Implement `OnlineAccountService`, `OnlineLeaderboardService`, `OnlineSaveSyncService` using
 *    these exact DTOs and swap `createGameServices` in `src/main.ts`.
 * 2. Wire `OnlineTransport` over WebSocket (`wss:` is already whitelisted in `electron/policy.cjs`).
 * 3. Use `OfflineActionQueue` so Steam Deck / offline-mode achievements & scores flush automatically
 *    once connectivity returns.
 */
import type { ClassId, CovenantId, DifficultyId, SaveData } from '../types.ts';
import type { StorageLike } from '../systems/meta-save.ts';
import type { BoardId, CloudSaveEnvelope, ScoreEntry } from './types.ts';

export const ONLINE_PROTOCOL_VERSION = 1;
export const OFFLINE_QUEUE_STORAGE_KEY = 'abyss_covenant_v1:offline_queue';

// ----------------------------------------------------------------------------
// 1. Authentication & Session Handshake (Steam Ticket / Guest Upgrade -> JWT)
// ----------------------------------------------------------------------------

export type AuthProvider = 'steam_ticket' | 'device_guest' | 'account_password' | 'oauth';

export interface AuthSession {
  userId: string;
  displayName: string;
  provider: AuthProvider;
  accessToken: string;
  refreshToken?: string;
  expiresAtIso: string;
}

export interface AuthHandshakeRequest {
  protocolVersion: number;
  provider: AuthProvider;
  clientVersion: string;
  /** Hex-encoded Steam `GetAuthSessionTicket` when signing in via Steam. */
  steamSessionTicket?: string;
  localGuestId?: string;
}

export interface AuthHandshakeResponse {
  ok: boolean;
  session?: AuthSession;
  errorCode?: 'INVALID_TICKET' | 'VERSION_MISMATCH' | 'MAINTENANCE' | 'RATE_LIMITED';
  message?: string;
}

// ----------------------------------------------------------------------------
// 2. Cloud Save Sync & Conflict Resolution DTOs
// ----------------------------------------------------------------------------

export interface CloudSavePushRequest {
  protocolVersion: number;
  slotId: 1 | 2 | 3;
  baseRevision: number;
  envelope: CloudSaveEnvelope;
}

export interface CloudSavePushResponse {
  status: 'accepted' | 'conflict' | 'rejected';
  serverRevision: number;
  acceptedAtIso?: string;
  remoteEnvelope?: CloudSaveEnvelope;
  error?: string;
}

export interface CloudSavePullResponse {
  found: boolean;
  envelope?: CloudSaveEnvelope;
}

// ----------------------------------------------------------------------------
// 3. Global Leaderboards & Anti-Tamper Run Digest (Weekly / Challenges / Endless)
// ----------------------------------------------------------------------------

export interface RunVerificationDigest {
  seed: number;
  classId: ClassId;
  difficultyId: DifficultyId;
  covenants: readonly CovenantId[];
  roomsCleared: number;
  bossesKilled: number;
  durationSec: number;
  buildVersion: string;
  /** Deterministic SHA-256 / FNV digest of the room-by-room clear log. */
  checksum: string;
}

export interface LeaderboardSubmitRequest {
  protocolVersion: number;
  board: BoardId;
  value: number;
  classId?: ClassId;
  date: string;
  digest: RunVerificationDigest;
}

export interface LeaderboardTopResponse {
  boardKey: string;
  totalEntries: number;
  entries: ScoreEntry[];
  selfRank?: number;
}

// ----------------------------------------------------------------------------
// 4. Co-op Room & Deterministic Session Messages (WebSocket `wss://`)
// ----------------------------------------------------------------------------

export interface CoopRoomConfig {
  roomId: string;
  hostUserId: string;
  seed: number;
  difficultyId: DifficultyId;
  covenants: CovenantId[];
  maxPlayers: 2 | 3 | 4;
}

export interface CoopMemberState {
  userId: string;
  displayName: string;
  classId: ClassId;
  ready: boolean;
  pingMs: number;
}

export interface CoopPlayerFrameDelta {
  userId: string;
  tick: number;
  x: number;
  y: number;
  z: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  state: string;
}

export type ClientNetMessage =
  | { type: 'hello'; protocolVersion: number; accessToken: string }
  | { type: 'room_create'; difficultyId: DifficultyId; covenants: CovenantId[]; maxPlayers: 2 | 3 | 4 }
  | { type: 'room_join'; roomId: string; classId: ClassId }
  | { type: 'room_ready'; ready: boolean; classId: ClassId }
  | { type: 'frame_delta'; delta: CoopPlayerFrameDelta }
  | { type: 'skill_cast'; tick: number; slotIndex: number; aimFacing: 1 | -1 }
  | { type: 'ping'; clientMs: number };

export type ServerNetMessage =
  | { type: 'welcome'; serverTimeMs: number; userId: string }
  | { type: 'room_state'; room: CoopRoomConfig; members: CoopMemberState[] }
  | { type: 'run_start'; seed: number; startTick: number }
  | { type: 'peer_delta'; delta: CoopPlayerFrameDelta }
  | { type: 'peer_skill'; userId: string; tick: number; slotIndex: number; aimFacing: 1 | -1 }
  | { type: 'pong'; clientMs: number; serverMs: number }
  | { type: 'error'; code: string; message: string };

export interface OnlineTransport {
  readonly connected: boolean;
  connect(url: string, token: string): Promise<void>;
  disconnect(): void;
  send(msg: ClientNetMessage): void;
  onMessage(cb: (msg: ServerNetMessage) => void): () => void;
  onClose(cb: (reason: string) => void): () => void;
}

// ----------------------------------------------------------------------------
// 5. Persistent Offline Action Queue (Steam Deck / Intermittent Connectivity)
// ----------------------------------------------------------------------------

export interface QueuedAction<TPayload = unknown> {
  id: string;
  kind: 'achievement' | 'leaderboard' | 'cloud_push';
  createdAt: string;
  attempts: number;
  payload: TPayload;
}

/**
 * Persists failed/offline online mutations locally so Steam Deck players earn achievements &
 * weekly scores offline and automatically flush them next time a connection is available.
 */
export class OfflineActionQueue<TPayload = unknown> {
  private readonly storage: StorageLike | null;
  private readonly key: string;
  private readonly maxItems: number;
  private items: QueuedAction<TPayload>[] = [];

  constructor(storage: StorageLike | null, key = OFFLINE_QUEUE_STORAGE_KEY, maxItems = 50) {
    this.storage = storage;
    this.key = key;
    this.maxItems = maxItems;
    this.load();
  }

  size(): number {
    return this.items.length;
  }

  list(): readonly QueuedAction<TPayload>[] {
    return this.items;
  }

  enqueue(kind: QueuedAction['kind'], payload: TPayload, now = new Date()): QueuedAction<TPayload> {
    const entry: QueuedAction<TPayload> = {
      id: `${kind}_${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`,
      kind,
      createdAt: now.toISOString(),
      attempts: 0,
      payload,
    };
    this.items.push(entry);
    if (this.items.length > this.maxItems) {
      this.items.splice(0, this.items.length - this.maxItems);
    }
    this.save();
    return entry;
  }

  /** Drains queued entries in FIFO order; failed items remain queued with incremented attempts. */
  async drain(
    handler: (item: QueuedAction<TPayload>) => Promise<boolean>,
    maxAttempts = 5,
  ): Promise<{ succeeded: number; remaining: number; dropped: number }> {
    let succeeded = 0;
    let dropped = 0;
    const keep: QueuedAction<TPayload>[] = [];
    for (const item of this.items) {
      let ok = false;
      try {
        ok = await handler(item);
      } catch {
        ok = false;
      }
      if (ok) {
        succeeded += 1;
      } else {
        item.attempts += 1;
        if (item.attempts >= maxAttempts) dropped += 1;
        else keep.push(item);
      }
    }
    this.items = keep;
    this.save();
    return { succeeded, remaining: keep.length, dropped };
  }

  clear(): void {
    this.items = [];
    this.save();
  }

  private load(): void {
    try {
      const raw = this.storage?.getItem(this.key);
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        this.items = parsed.filter(
          (x): x is QueuedAction<TPayload> =>
            Boolean(x) && typeof x === 'object' && typeof (x as QueuedAction).id === 'string',
        );
      }
    } catch {
      this.items = [];
    }
  }

  private save(): void {
    try {
      this.storage?.setItem(this.key, JSON.stringify(this.items));
    } catch {
      /* ignore */
    }
  }
}

/** Ensures future online SaveData sync payloads can always be constructed with a stable interface. */
export function buildCloudSaveEnvelope(
  save: SaveData,
  opts: { revision: number; deviceId: string; checksum: string; now?: Date },
): CloudSaveEnvelope {
  return {
    revision: opts.revision,
    updatedAt: (opts.now ?? new Date()).toISOString(),
    deviceId: opts.deviceId,
    checksum: opts.checksum,
    save,
  };
}
