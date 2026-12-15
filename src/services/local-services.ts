/**
 * Single-player implementations of the service seams in types.ts. Everything stays on the
 * device: the profile is a random guest id, leaderboards read the records already kept in the
 * save, cloud sync is unavailable, and redeem codes use the existing offline/online logic.
 */
import type { ClassId, SaveData } from '../types.ts';
import { PROFILE_STORAGE_KEY, type StorageLike } from '../systems/meta-save.ts';
import { isRedeemEnabled, redeemCode } from '../monetization/redeem-service.ts';
import { monetizationConfig } from '../monetization/config.ts';
import {
  boardOrder,
  type AccountService,
  type BoardId,
  type DiagnosticsService,
  type GameServices,
  type LeaderboardService,
  type PlayerProfile,
  type RedeemGateway,
  type SaveSyncService,
  type ScoreEntry,
} from './types.ts';

export const DEFAULT_DISPLAY_NAME = '破晓旅人';
const MAX_NAME_LEN = 12;

function randomId(): string {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function sanitizeDisplayName(name: string): string {
  // Strip control characters and markup-ish brackets; the name is shown in HTML.
  const cleaned = Array.from(name.replace(/[\u0000-\u001f\u007f<>&"']/g, '').trim())
    .slice(0, MAX_NAME_LEN)
    .join('');
  return cleaned || DEFAULT_DISPLAY_NAME;
}

function isProfile(v: unknown): v is PlayerProfile {
  const p = v as PlayerProfile;
  return Boolean(p) && typeof p.playerId === 'string' && p.playerId.length >= 8 && typeof p.displayName === 'string';
}

export class LocalAccountService implements AccountService {
  readonly mode = 'offline' as const;
  private profile: PlayerProfile;
  private readonly storage: StorageLike | null;

  constructor(storage: StorageLike | null, now: () => Date = () => new Date()) {
    this.storage = storage;
    let loaded: PlayerProfile | null = null;
    try {
      const raw = storage?.getItem(PROFILE_STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      if (isProfile(parsed)) {
        loaded = { ...parsed, kind: 'guest', displayName: sanitizeDisplayName(parsed.displayName) };
      }
    } catch {
      loaded = null;
    }
    this.profile = loaded ?? {
      playerId: randomId(),
      displayName: DEFAULT_DISPLAY_NAME,
      kind: 'guest',
      createdAt: now().toISOString(),
    };
    if (!loaded) this.persist();
  }

  getProfile(): PlayerProfile {
    return { ...this.profile };
  }

  setDisplayName(name: string): PlayerProfile {
    this.profile = { ...this.profile, displayName: sanitizeDisplayName(name) };
    this.persist();
    return this.getProfile();
  }

  private persist(): void {
    try {
      this.storage?.setItem(PROFILE_STORAGE_KEY, JSON.stringify(this.profile));
    } catch {
      /* profile is regenerated next launch; nothing depends on it offline */
    }
  }
}

/**
 * Device leaderboard. The game already records results in the save (weekly top list,
 * challenge personal bests, endless depth), so `submit` has nothing extra to store and `top`
 * reads straight from the save. An online implementation would POST in `submit`.
 */
export class LocalLeaderboardService implements LeaderboardService {
  readonly scope = 'device' as const;

  private readonly getSave: () => SaveData;
  private readonly account: AccountService;

  constructor(getSave: () => SaveData, account: AccountService) {
    this.getSave = getSave;
    this.account = account;
  }

  async submit(): Promise<void> {
    /* recorded in the save by the game itself */
  }

  async top(board: BoardId, limit = 10): Promise<ScoreEntry[]> {
    const save = this.getSave();
    const me = this.account.getProfile();
    const self = (value: number, date: string, classId?: ClassId): ScoreEntry => ({
      playerId: me.playerId,
      displayName: me.displayName,
      value,
      classId,
      date,
      isSelf: true,
    });
    let rows: ScoreEntry[] = [];
    switch (board.kind) {
      case 'weekly':
        rows = (save.weekly.records[board.week] ?? []).map((e) => self(e.seconds, e.date, e.classId));
        break;
      case 'boss_rush': {
        const t = save.records.bossRushBest[board.classId];
        if (t) rows = [self(t, '', board.classId)];
        break;
      }
      case 'time_trial': {
        const t = save.records.trialBest[board.classId];
        if (t) rows = [self(t, '', board.classId)];
        break;
      }
      case 'endless_depth':
        if (save.stats.endlessBestDepth > 0) rows = [self(save.stats.endlessBestDepth, '')];
        break;
    }
    const dir = boardOrder(board) === 'asc' ? 1 : -1;
    return rows.sort((a, b) => (a.value - b.value) * dir).slice(0, Math.max(0, limit));
  }
}

export const offlineSaveSync: SaveSyncService = {
  available: false,
  async push() {
    return { ok: false, reason: 'offline', message: '单机版没有云存档，请用设置里的存档码转移进度' };
  },
  async pull() {
    return null;
  },
};

export const localRedeemGateway: RedeemGateway = {
  get mode() {
    return monetizationConfig.redeemApi ? ('online' as const) : ('offline' as const);
  },
  isEnabled: () => isRedeemEnabled(),
  redeem: (save, code) => redeemCode(save, code),
};

/** Errors stay in the on-device log (see platform/diagnostics.ts). */
export const localDiagnostics: DiagnosticsService = {
  remote: false,
  async report() {
    // nothing to upload in the single-player build
  },
};

export function createLocalServices(storage: StorageLike | null, getSave: () => SaveData): GameServices {
  const account = new LocalAccountService(storage);
  return {
    mode: 'offline',
    account,
    leaderboard: new LocalLeaderboardService(getSave, account),
    saveSync: offlineSaveSync,
    redeem: localRedeemGateway,
    diagnostics: localDiagnostics,
  };
}
