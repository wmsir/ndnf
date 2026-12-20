/**
 * Hybrid Online Leaderboard & Cloud Save Sync Service (zero-404, offline-safe).
 *
 * - Supports 6 competitive boards: `'daily' | 'weekly' | 'iron_assault' | 'boss_rush' | 'time_trial' | 'endless'`.
 * - When `VITE_ONLINE_API_URL` is configured, fetches/submits JSON over HTTPS with a 4s timeout
 *   and transparent fallback to the hybrid local+seasonal leaderboard on any network failure.
 * - When offline/static (default), makes ZERO network requests and merges deterministic seasonal
 *   rivals with the player's locally submitted scores persisted in `ndnf_online_boards_v1`.
 * - Provides versioned, FNV-1a checksummed Cloud Save Snapshots (`encodeCloudSaveSnapshot` /
 *   `decodeCloudSaveSnapshot` / `syncCloudSave`) usable both offline and with live cloud endpoints.
 */
import type { ClassId, SaveData } from '../types.ts';
import { APP_VERSION } from '../data/constants.ts';
import { computeSaveChecksum } from '../platform/save-slots.ts';
import { normalizeSave, type StorageLike } from '../systems/meta-save.ts';
import { telemetry } from '../platform/telemetry.ts';

export const ONLINE_BOARDS_STORAGE_KEY = 'ndnf_online_boards_v1';
export const CLOUD_SNAPSHOT_STORAGE_KEY = 'ndnf_cloud_snapshot_v1';
export const CLOUD_SNAPSHOT_PREFIX = 'ACCLOUD3:';
export const CLOUD_SNAPSHOT_VERSION = 3;
export const ONLINE_FETCH_TIMEOUT_MS = 4000;

export type OnlineBoardId =
  | 'daily'
  | 'weekly'
  | 'iron_assault'
  | 'boss_rush'
  | 'time_trial'
  | 'endless';

export const ONLINE_BOARD_IDS: readonly OnlineBoardId[] = [
  'daily',
  'weekly',
  'iron_assault',
  'boss_rush',
  'time_trial',
  'endless',
];

export interface OnlineScoreSubmission {
  playerName: string;
  classId: ClassId;
  score: number;
  detail?: string;
  date?: string;
}

export interface OnlineLeaderboardEntry {
  id: string;
  playerName: string;
  classId: ClassId;
  score: number;
  metricLabel: string;
  detail?: string;
  date: string;
  isSelf: boolean;
  source: 'live' | 'local' | 'seasonal';
  rank?: number;
}

export interface OnlineLeaderboardResult {
  board: OnlineBoardId;
  mode: 'live' | 'hybrid_local';
  entries: OnlineLeaderboardEntry[];
  selfRank: number | null;
  updatedAt: string;
}

export interface OnlineServiceOptions {
  endpoint?: string;
  storage?: StorageLike | null;
  fetchImpl?: typeof fetch;
}

export interface CloudSyncResult {
  ok: boolean;
  mode: 'live' | 'local_snapshot';
  snapshot: string;
  checksum: string;
  syncedAt: string;
  message: string;
}

type StoredBoards = Partial<Record<OnlineBoardId, OnlineLeaderboardEntry[]>>;

const VALID_CLASSES = new Set<ClassId>([
  'berserker',
  'blademaster',
  'elementalist',
  'warden',
  'gunner',
  'assassin',
  'paladin',
  'brawler',
  'archer',
  'mecha',
]);

let customStorage: StorageLike | null | undefined = undefined;

export function setOnlineServiceStorage(storage: StorageLike | null): void {
  customStorage = storage;
}

function resolveStorage(override?: StorageLike | null): StorageLike | null {
  if (override !== undefined) return override;
  if (customStorage !== undefined) return customStorage;
  try {
    return typeof globalThis !== 'undefined' && 'localStorage' in globalThis
      ? (globalThis.localStorage ?? null)
      : null;
  } catch {
    return null;
  }
}

function safeApiUrl(raw: string | undefined | null): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.hostname === 'localhost' || u.hostname === '127.0.0.1'
      ? trimmed
      : '';
  } catch {
    return '';
  }
}

export function getOnlineApiEndpoint(override?: string): string {
  if (override !== undefined) return safeApiUrl(override);
  const env = (import.meta as unknown as { env?: { VITE_ONLINE_API_URL?: string } }).env;
  return safeApiUrl(env?.VITE_ONLINE_API_URL);
}

/** `'asc'` = faster clear time wins; `'desc'` = higher score/depth wins. */
export function getOnlineBoardOrder(board: OnlineBoardId): 'asc' | 'desc' {
  return board === 'iron_assault' || board === 'endless' ? 'desc' : 'asc';
}

export function formatBoardMetric(board: OnlineBoardId, score: number): string {
  const clean = Math.max(0, Math.round(Number.isFinite(score) ? score : 0));
  if (board === 'endless') return `Depth ${clean}`;
  if (board === 'iron_assault') return clean.toLocaleString('en-US');
  const mins = Math.floor(clean / 60);
  const secs = clean % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function sanitizePlayerName(raw: string): string {
  const cleaned = String(raw || '')
    .replace(/[<>"'\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 16);
  return cleaned || '破晓旅人';
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Deterministic seasonal benchmark rivals per board (100% original names, all 10 heroes represented). */
function getSeasonalBenchmarks(board: OnlineBoardId): OnlineLeaderboardEntry[] {
  const seasonDate = '2026-S3';
  const rows: Record<OnlineBoardId, Array<{ name: string; cls: ClassId; score: number; detail: string }>> = {
    daily: [
      { name: '星轨游侠', cls: 'archer', score: 268, detail: 'Act 5 清剿' },
      { name: '影刃织月', cls: 'assassin', score: 294, detail: 'Act 5 清剿' },
      { name: '流光逐雷', cls: 'blademaster', score: 318, detail: 'Act 5 清剿' },
      { name: '赤星先驱', cls: 'gunner', score: 342, detail: 'Act 5 清剿' },
      { name: '虚空学者', cls: 'elementalist', score: 365, detail: 'Act 5 清剿' },
      { name: '熔核重拳', cls: 'brawler', score: 392, detail: 'Act 5 清剿' },
      { name: '圣辉骑士', cls: 'paladin', score: 428, detail: 'Act 5 清剿' },
    ],
    weekly: [
      { name: '破晓剑圣', cls: 'blademaster', score: 245, detail: '周榜种子' },
      { name: '翠风狙魂', cls: 'archer', score: 262, detail: '周榜种子' },
      { name: '泰坦机师', cls: 'mecha', score: 289, detail: '周榜种子' },
      { name: '猩红断刃', cls: 'berserker', score: 312, detail: '周榜种子' },
      { name: '霜戟守望', cls: 'warden', score: 334, detail: '周榜种子' },
      { name: '影煞孤星', cls: 'assassin', score: 358, detail: '周榜种子' },
      { name: '星火枪骑', cls: 'gunner', score: 384, detail: '周榜种子' },
    ],
    iron_assault: [
      { name: '铁壁先驱', cls: 'gunner', score: 48600, detail: 'Stage 99 · 极限一命' },
      { name: '苍穹机师', cls: 'mecha', score: 42150, detail: 'Stage 80 · 3命无伤' },
      { name: '疾风箭影', cls: 'archer', score: 36400, detail: 'Stage 60 · S评价' },
      { name: '晨曦壁垒', cls: 'paladin', score: 29800, detail: 'Stage 40 · S评价' },
      { name: '流光突击', cls: 'blademaster', score: 23500, detail: 'Stage 25 · S评价' },
      { name: '烈拳破城', cls: 'brawler', score: 17900, detail: 'Stage 10 · 3命' },
      { name: '赤刃新兵', cls: 'berserker', score: 12800, detail: 'Stage 1 · 3命' },
    ],
    boss_rush: [
      { name: '斩首大师', cls: 'assassin', score: 118, detail: '5首领连战 · 白金' },
      { name: '雷刃无双', cls: 'blademaster', score: 126, detail: '5首领连战 · 白金' },
      { name: '赤星猎手', cls: 'gunner', score: 138, detail: '5首领连战 · 金牌' },
      { name: '熔拳霸主', cls: 'brawler', score: 149, detail: '5首领连战 · 金牌' },
      { name: '星湮术士', cls: 'elementalist', score: 164, detail: '5首领连战 · 金牌' },
      { name: '霜星戟卫', cls: 'warden', score: 179, detail: '5首领连战 · 银牌' },
      { name: '晨曦圣盾', cls: 'paladin', score: 196, detail: '5首领连战 · 银牌' },
    ],
    time_trial: [
      { name: '极速游隼', cls: 'archer', score: 102, detail: '5幕竞速 · 白金' },
      { name: '苍雷闪影', cls: 'blademaster', score: 112, detail: '5幕竞速 · 白金' },
      { name: '夜刃行者', cls: 'assassin', score: 124, detail: '5幕竞速 · 金牌' },
      { name: '轨道炮手', cls: 'mecha', score: 136, detail: '5幕竞速 · 金牌' },
      { name: '血焰狂徒', cls: 'berserker', score: 148, detail: '5幕竞速 · 银牌' },
      { name: '虚空裂隙', cls: 'elementalist', score: 162, detail: '5幕竞速 · 银牌' },
      { name: '圣辉远征', cls: 'paladin', score: 178, detail: '5幕竞速 · 铜牌' },
    ],
    endless: [
      { name: '深渊观测者', cls: 'elementalist', score: 42, detail: '词缀无尽 · 42层' },
      { name: '泰坦炮火', cls: 'mecha', score: 36, detail: '词缀无尽 · 36层' },
      { name: '霜冻穹顶', cls: 'warden', score: 31, detail: '词缀无尽 · 31层' },
      { name: '圣光不朽', cls: 'paladin', score: 26, detail: '词缀无尽 · 26层' },
      { name: '翠风逐影', cls: 'archer', score: 22, detail: '词缀无尽 · 22层' },
      { name: '血怒战魂', cls: 'berserker', score: 17, detail: '词缀无尽 · 17层' },
      { name: '燃拳试炼', cls: 'brawler', score: 12, detail: '词缀无尽 · 12层' },
    ],
  };

  return rows[board].map((r, idx) => ({
    id: `seasonal_${board}_${idx + 1}`,
    playerName: r.name,
    classId: r.cls,
    score: r.score,
    metricLabel: formatBoardMetric(board, r.score),
    detail: r.detail,
    date: seasonDate,
    isSelf: false,
    source: 'seasonal',
  }));
}

function readLocalBoards(storage?: StorageLike | null): StoredBoards {
  const store = resolveStorage(storage);
  if (!store) return {};
  try {
    const raw = store.getItem(ONLINE_BOARDS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as StoredBoards)
      : {};
  } catch {
    return {};
  }
}

function writeLocalBoards(boards: StoredBoards, storage?: StorageLike | null): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.setItem(ONLINE_BOARDS_STORAGE_KEY, JSON.stringify(boards));
  } catch {
    /* ignore storage quota errors */
  }
}

function sortEntries(board: OnlineBoardId, entries: OnlineLeaderboardEntry[]): OnlineLeaderboardEntry[] {
  const order = getOnlineBoardOrder(board);
  const sorted = [...entries].sort((a, b) =>
    order === 'asc' ? a.score - b.score : b.score - a.score,
  );
  return sorted.map((e, idx) => ({ ...e, rank: idx + 1 }));
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  fetchImpl: typeof fetch,
  timeoutMs = ONLINE_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  if (controller) {
    timer = setTimeout(() => controller.abort(), timeoutMs);
    const unref = (timer as unknown as { unref?: () => void }).unref;
    if (typeof unref === 'function') unref.call(timer);
  }
  try {
    return await fetchImpl(url, { ...init, signal: controller?.signal });
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

/**
 * Submits a player's score locally (always persisted in `ndnf_online_boards_v1`) and forwards to
 * `VITE_ONLINE_API_URL` when configured. Never throws on network/offline failure.
 */
export async function submitLeaderboardScore(
  board: OnlineBoardId,
  submission: OnlineScoreSubmission,
  opts: OnlineServiceOptions = {},
): Promise<{
  ok: boolean;
  mode: 'live' | 'hybrid_local';
  entry: OnlineLeaderboardEntry;
  rank: number | null;
}> {
  const cleanClass: ClassId = VALID_CLASSES.has(submission.classId) ? submission.classId : 'berserker';
  const order = getOnlineBoardOrder(board);
  const rawScore = Number.isFinite(submission.score) ? submission.score : 0;
  const cleanScore = Math.max(0, Math.round(rawScore));
  const entry: OnlineLeaderboardEntry = {
    id: `local_${board}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    playerName: sanitizePlayerName(submission.playerName),
    classId: cleanClass,
    score: cleanScore,
    metricLabel: formatBoardMetric(board, cleanScore),
    detail: submission.detail?.slice(0, 64),
    date: submission.date || todayIso(),
    isSelf: true,
    source: 'local',
  };

  // Ascending time boards (lower = better) must reject <= 0 scores so malformed 0s runs never lock #1 forever.
  if (order === 'asc' && (!Number.isFinite(submission.score) || rawScore <= 0 || cleanScore <= 0)) {
    return { ok: false, mode: 'hybrid_local', entry, rank: null };
  }

  // Persist locally first so offline/hybrid boards always reflect player's best runs
  const stored = readLocalBoards(opts.storage);
  const prev = Array.isArray(stored[board]) ? stored[board]! : [];
  const nextLocal = sortEntries(board, [...prev, entry]).slice(0, 20);
  stored[board] = nextLocal;
  writeLocalBoards(stored, opts.storage);

  telemetry.track('online_score_submit', {
    board,
    classId: cleanClass,
    contraScore: board === 'iron_assault' ? cleanScore : undefined,
  });

  const api = getOnlineApiEndpoint(opts.endpoint);
  const fetcher = opts.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
  let mode: 'live' | 'hybrid_local' = 'hybrid_local';
  let liveRank: number | null = null;
  if (api && fetcher) {
    try {
      const res = await fetchJsonWithTimeout(
        `${api}/leaderboards/${encodeURIComponent(board)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            appVersion: APP_VERSION,
            board,
            playerName: entry.playerName,
            classId: entry.classId,
            score: entry.score,
            detail: entry.detail,
            date: entry.date,
          }),
        },
        fetcher,
      );
      if (res.ok) {
        mode = 'live';
        if (typeof res.json === 'function') {
          try {
            const body = (await res.json()) as { rank?: unknown } | null;
            if (body && typeof body.rank === 'number' && Number.isFinite(body.rank) && body.rank >= 1) {
              liveRank = Math.floor(body.rank);
            }
          } catch {
            /* optional JSON rank payload */
          }
        }
      }
    } catch {
      /* graceful offline fallback */
    }
  }

  const merged = sortEntries(board, [...getSeasonalBenchmarks(board), ...nextLocal]);
  const selfIdx = merged.findIndex((e) => e.id === entry.id);
  const resolvedRank = mode === 'live' && liveRank !== null ? liveRank : selfIdx >= 0 ? selfIdx + 1 : null;
  return {
    ok: true,
    mode,
    entry: { ...entry, source: mode === 'live' ? 'live' : 'local', rank: resolvedRank ?? undefined },
    rank: resolvedRank,
  };
}

/**
 * Fetches leaderboard entries for `board`. Uses live API if `VITE_ONLINE_API_URL` is configured
 * and reachable within 4s; otherwise seamlessly returns sorted seasonal benchmarks + local scores.
 */
export async function getLeaderboard(
  board: OnlineBoardId,
  limit = 12,
  opts: OnlineServiceOptions = {},
): Promise<OnlineLeaderboardResult> {
  const maxRows = Math.max(1, Math.min(50, Math.floor(limit)));
  const api = getOnlineApiEndpoint(opts.endpoint);
  const fetcher = opts.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);

  if (api && fetcher) {
    try {
      const res = await fetchJsonWithTimeout(
        `${api}/leaderboards/${encodeURIComponent(board)}?limit=${maxRows}`,
        { method: 'GET', headers: { accept: 'application/json' } },
        fetcher,
      );
      if (res.ok) {
        const json = (await res.json()) as { entries?: Partial<OnlineLeaderboardEntry>[] };
        if (Array.isArray(json.entries) && json.entries.length > 0) {
          const normalized: OnlineLeaderboardEntry[] = json.entries.map((raw, i) => {
            const cls = VALID_CLASSES.has(raw.classId as ClassId)
              ? (raw.classId as ClassId)
              : 'berserker';
            const sc = typeof raw.score === 'number' && Number.isFinite(raw.score) ? raw.score : 0;
            return {
              id: typeof raw.id === 'string' ? raw.id : `live_${board}_${i}`,
              playerName: sanitizePlayerName(raw.playerName ?? '破晓旅人'),
              classId: cls,
              score: sc,
              metricLabel: raw.metricLabel || formatBoardMetric(board, sc),
              detail: raw.detail,
              date: raw.date || todayIso(),
              isSelf: Boolean(raw.isSelf),
              source: 'live',
            };
          });
          const sorted = sortEntries(board, normalized).slice(0, maxRows);
          const self = sorted.find((e) => e.isSelf);
          return {
            board,
            mode: 'live',
            entries: sorted,
            selfRank: self?.rank ?? null,
            updatedAt: new Date().toISOString(),
          };
        }
      }
    } catch {
      /* fallback cleanly to hybrid_local */
    }
  }

  const stored = readLocalBoards(opts.storage);
  const local = Array.isArray(stored[board]) ? stored[board]! : [];
  const merged = sortEntries(board, [...getSeasonalBenchmarks(board), ...local]);
  const selfEntry = merged.find((e) => e.isSelf);
  return {
    board,
    mode: 'hybrid_local',
    entries: merged.slice(0, maxRows),
    selfRank: selfEntry?.rank ?? null,
    updatedAt: new Date().toISOString(),
  };
}

// ----------------------------------------------------------------------------
// Versioned Checksummed Cloud Save Snapshots (UTF-8 Safe in Browser & Node)
// ----------------------------------------------------------------------------

function utf8ToBase64Url(str: string): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(str, 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/g, '');
  }
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToUtf8(b64u: string): string {
  const padded = b64u.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64u.length + 3) % 4);
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(padded, 'base64').toString('utf8');
  }
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/**
 * Encodes a `SaveData` into a versioned, FNV-1a checksummed portable cloud snapshot string.
 * Paid purchases (`entitlements`, `redeemedCodeIds`) are stripped so cloud snapshots cannot
 * forge entitlements or overwrite local device purchases (matching `exportSaveCode`).
 */
export function encodeCloudSaveSnapshot(save: SaveData): string {
  const { entitlements: _e, redeemedCodeIds: _r, ...progress } = save;
  const envelope = {
    v: CLOUD_SNAPSHOT_VERSION,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    save: progress,
  };
  const payload = JSON.stringify(envelope);
  const checksum = computeSaveChecksum(payload);
  return `${CLOUD_SNAPSHOT_PREFIX}${checksum}:${utf8ToBase64Url(payload)}`;
}

/**
 * Decodes & validates a cloud snapshot string (verifies prefix, FNV-1a checksum & normalizes save).
 * Never trusts `entitlements`/`redeemedCodeIds` from the cloud payload; preserves `current`'s
 * local device entitlements when supplied, otherwise leaves them empty.
 */
export function decodeCloudSaveSnapshot(
  code: string,
  current?: Pick<SaveData, 'entitlements' | 'redeemedCodeIds'>,
):
  | { ok: true; save: SaveData; checksum: string; version: number; exportedAt: string }
  | { ok: false; error: string } {
  if (typeof code !== 'string') return { ok: false, error: '无效的云端快照格式' };
  const trimmed = code.trim();
  if (!trimmed.startsWith(CLOUD_SNAPSHOT_PREFIX)) {
    return { ok: false, error: '云端同步码前缀不匹配（需以 ACCLOUD3: 开头）' };
  }
  const rest = trimmed.slice(CLOUD_SNAPSHOT_PREFIX.length);
  const sep = rest.indexOf(':');
  if (sep <= 0) return { ok: false, error: '云端同步码缺少校验段' };
  const expectedChecksum = rest.slice(0, sep);
  const encodedPayload = rest.slice(sep + 1);
  if (!encodedPayload) return { ok: false, error: '云端同步码内容为空' };

  try {
    const payload = base64UrlToUtf8(encodedPayload);
    const actualChecksum = computeSaveChecksum(payload);
    if (actualChecksum !== expectedChecksum) {
      return { ok: false, error: '云端同步码校验失败（数据已损坏或被截断）' };
    }
    const parsed = JSON.parse(payload) as {
      v?: number;
      exportedAt?: string;
      save?: unknown;
    };
    if (!parsed || typeof parsed !== 'object' || !parsed.save || typeof parsed.save !== 'object') {
      return { ok: false, error: '云端同步码缺少存档载荷' };
    }
    const rawSave = parsed.save as Partial<SaveData>;
    const sanitizedSave: Partial<SaveData> = {
      ...rawSave,
      entitlements: current ? [...current.entitlements] : [],
      redeemedCodeIds: current ? [...current.redeemedCodeIds] : [],
    };
    return {
      ok: true,
      save: normalizeSave(sanitizedSave),
      checksum: actualChecksum,
      version: typeof parsed.v === 'number' ? parsed.v : CLOUD_SNAPSHOT_VERSION,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    };
  } catch {
    return { ok: false, error: '云端同步码解码失败' };
  }
}

/**
 * Syncs `save` to a live cloud endpoint if configured (`endpoint` or `VITE_ONLINE_API_URL`),
 * always saving a verified local cloud snapshot fallback under `CLOUD_SNAPSHOT_STORAGE_KEY`.
 */
export async function syncCloudSave(
  save: SaveData,
  endpoint?: string,
  opts: Omit<OnlineServiceOptions, 'endpoint'> = {},
): Promise<CloudSyncResult> {
  const snapshot = encodeCloudSaveSnapshot(save);
  const checksum = snapshot.slice(CLOUD_SNAPSHOT_PREFIX.length, snapshot.indexOf(':', CLOUD_SNAPSHOT_PREFIX.length));
  const syncedAt = new Date().toISOString();

  const store = resolveStorage(opts.storage);
  try {
    store?.setItem(CLOUD_SNAPSHOT_STORAGE_KEY, snapshot);
  } catch {
    /* ignore quota errors */
  }

  const api = getOnlineApiEndpoint(endpoint);
  const fetcher = opts.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
  if (api && fetcher) {
    try {
      const res = await fetchJsonWithTimeout(
        `${api}/cloud-save`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            appVersion: APP_VERSION,
            checksum,
            syncedAt,
            snapshot,
          }),
        },
        fetcher,
      );
      if (res.ok) {
        return {
          ok: true,
          mode: 'live',
          snapshot,
          checksum,
          syncedAt,
          message: '云端存档同步成功',
        };
      }
    } catch {
      /* graceful offline fallback */
    }
  }

  return {
    ok: true,
    mode: 'local_snapshot',
    snapshot,
    checksum,
    syncedAt,
    message: '已生成校验云快照并保存至本地（可复制同步码跨设备恢复）',
  };
}
