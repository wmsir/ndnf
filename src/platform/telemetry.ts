/**
 * Commercial studio funnel & gameplay KPI telemetry (privacy-first, offline-first).
 *
 * - Maintains a synchronous in-memory ring buffer (max 250 events) + lifetime aggregate counters
 *   so `getTelemetrySummary()`, `getTelemetryEvents()`, and `exportTelemetryJson()` are always
 *   immediately up-to-date in O(1) with zero per-event `JSON.parse` overhead.
 * - Debounces `localStorage.setItem` / mirrored storage writes (`1.5s` default + immediate flush
 *   on `pagehide` / `visibilitychange` + explicit `flushTelemetry()`) to eliminate main-thread
 *   serialization and disk I/O stalls during combat transitions.
 * - Optional beacon transport activates ONLY when `VITE_TELEMETRY_ENDPOINT` (or `configure()`)
 *   supplies an explicit safe HTTPS / localhost endpoint.
 */
import type { ClassId, DifficultyId } from '../types.ts';
import type { StorageLike } from '../systems/meta-save.ts';
import { APP_VERSION, SAVE_STORAGE_KEY } from '../data/constants.ts';

export const TELEMETRY_STORAGE_KEY = `${SAVE_STORAGE_KEY}:telemetry`;
export const TELEMETRY_MAX_EVENTS = 250;
export const TELEMETRY_FLUSH_DEBOUNCE_MS = 1500;

export type TelemetryEventName =
  | 'session_start'
  | 'run_start'
  | 'room_clear'
  | 'boss_kill'
  | 'run_end'
  | 'bounty_claim'
  | 'battlepass_claim'
  | 'store_view'
  | 'cosmetic_equip'
  | 'demo_complete'
  | 'demo_cta_click'
  | 'iap_intent'
  | 'contra_stage_start'
  | 'contra_stage_clear'
  | 'hero_trial_clear'
  | 'affix_reforge'
  | 'coop_run_start'
  | 'online_score_submit';

export const TELEMETRY_EVENT_NAMES: readonly TelemetryEventName[] = [
  'session_start',
  'run_start',
  'room_clear',
  'boss_kill',
  'run_end',
  'bounty_claim',
  'battlepass_claim',
  'store_view',
  'cosmetic_equip',
  'demo_complete',
  'demo_cta_click',
  'iap_intent',
  'contra_stage_start',
  'contra_stage_clear',
  'hero_trial_clear',
  'affix_reforge',
  'coop_run_start',
  'online_score_submit',
];

export interface TelemetryEventPayload {
  classId?: ClassId | string;
  difficultyId?: DifficultyId | string;
  act?: number;
  layer?: number;
  roomMode?: string;
  bossId?: string;
  victory?: boolean;
  fullClear?: boolean;
  durationSec?: number;
  maxCombo?: number;
  kills?: number;
  bountyId?: string;
  tier?: number;
  track?: string;
  claimedCount?: number;
  tab?: string;
  cosmeticKind?: string;
  cosmeticId?: string;
  channel?: string;
  demoMode?: boolean;
  ctaTarget?: string;
  productId?: string;
  locale?: string;
  runtime?: string;
  contraStage?: number;
  contraScore?: number;
  contraWeapon?: string;
  trialFloor?: number;
  coopMode?: string;
  board?: string;
  [key: string]: string | number | boolean | null | undefined;
}

export interface TelemetryEvent {
  id: string;
  event: TelemetryEventName;
  ts: number;
  iso: string;
  sessionId: string;
  version: string;
  payload: TelemetryEventPayload;
}

interface TelemetryCounters {
  sessions: number;
  runsStarted: number;
  runsEnded: number;
  runsCleared: number;
  totalRunDurationSec: number;
  runDurationSamples: number;
  classStarts: Record<string, number>;
  classEnds: Record<string, number>;
  roomsCleared: number;
  bossKills: number;
  bountiesClaimed: number;
  battlePassClaims: number;
  storeViews: number;
  cosmeticsEquipped: number;
  demoCompletions: number;
  demoCtaClicks: number;
  iapIntents: number;
  contraStarts: number;
  contraClears: number;
  heroTrialClears: number;
  affixReforges: number;
  coopRuns: number;
  onlineSubmissions: number;
}

interface TelemetryStoreData {
  version: 1;
  counters: TelemetryCounters;
  events: TelemetryEvent[];
}

export interface TelemetrySummary {
  totalSessions: number;
  totalRuns: number;
  runsCompleted: number;
  runsCleared: number;
  clearRatePct: number;
  avgRunDurationSec: number;
  favoriteClass: ClassId | null;
  roomsCleared: number;
  bossKills: number;
  bountiesClaimed: number;
  battlePassClaims: number;
  storeViews: number;
  cosmeticsEquipped: number;
  demoCompletions: number;
  demoCtaClicks: number;
  demoConversionPct: number;
  iapIntents: number;
  contraStarts: number;
  contraClears: number;
  heroTrialClears: number;
  affixReforges: number;
  coopRuns: number;
  onlineSubmissions: number;
  totalEventsBuffered: number;
  endpointConfigured: boolean;
  recentEvents: TelemetryEvent[];
}

export type TelemetryTransport = (endpoint: string, event: TelemetryEvent) => void;

export interface TelemetryConfigureOptions {
  storage?: StorageLike | null;
  endpoint?: string | null;
  transport?: TelemetryTransport | null;
  now?: () => number;
  /** Persistence debounce window in ms (default 1500ms; 0 flushes synchronously). */
  debounceMs?: number;
}

const VALID_CLASSES = new Set<string>([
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
const VALID_EVENTS = new Set<string>(TELEMETRY_EVENT_NAMES);

function createEmptyCounters(): TelemetryCounters {
  return {
    sessions: 0,
    runsStarted: 0,
    runsEnded: 0,
    runsCleared: 0,
    totalRunDurationSec: 0,
    runDurationSamples: 0,
    classStarts: {},
    classEnds: {},
    roomsCleared: 0,
    bossKills: 0,
    bountiesClaimed: 0,
    battlePassClaims: 0,
    storeViews: 0,
    cosmeticsEquipped: 0,
    demoCompletions: 0,
    demoCtaClicks: 0,
    iapIntents: 0,
    contraStarts: 0,
    contraClears: 0,
    heroTrialClears: 0,
    affixReforges: 0,
    coopRuns: 0,
    onlineSubmissions: 0,
  };
}

function createEmptyStore(): TelemetryStoreData {
  return {
    version: 1,
    counters: createEmptyCounters(),
    events: [],
  };
}

function safeEndpointUrl(raw: string | undefined | null): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.hostname === 'localhost' || u.hostname === '127.0.0.1'
      ? u.toString()
      : '';
  } catch {
    return '';
  }
}

function envTelemetryEndpoint(): string {
  const env = (import.meta as unknown as { env?: { VITE_TELEMETRY_ENDPOINT?: string } }).env;
  return safeEndpointUrl(env?.VITE_TELEMETRY_ENDPOINT);
}

function makeSessionId(): string {
  return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

let customStorage: StorageLike | null | undefined = undefined;
let configuredEndpoint: string | null | undefined = undefined;
let customTransport: TelemetryTransport | null = null;
let clockFn: () => number = () => Date.now();
let flushDebounceMs = TELEMETRY_FLUSH_DEBOUNCE_MS;
let eventSeq = 0;
const sessionId = makeSessionId();

// Authoritative in-memory cache + debounce state (eliminates hot-path JSON parse/stringify I/O).
let cachedStore: TelemetryStoreData | null = null;
let cachedStorage: StorageLike | null | undefined = undefined;
let isDirty = false;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let lifecycleHooksInstalled = false;

function cancelScheduledFlush(): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
}

function installLifecycleFlushHooks(): void {
  if (lifecycleHooksInstalled) return;
  lifecycleHooksInstalled = true;
  try {
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', () => {
        flushTelemetry();
      });
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          flushTelemetry();
        }
      });
    }
  } catch {
    /* headless / non-browser */
  }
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

function resolveEndpoint(): string {
  if (configuredEndpoint !== undefined) return safeEndpointUrl(configuredEndpoint);
  return envTelemetryEndpoint();
}

function sanitizePayload(payload?: TelemetryEventPayload): TelemetryEventPayload {
  if (!payload || typeof payload !== 'object') return {};
  const clean: TelemetryEventPayload = {};
  for (const [k, v] of Object.entries(payload)) {
    if (v === undefined) continue;
    if (typeof v === 'number') {
      if (Number.isFinite(v)) clean[k] = v;
    } else if (typeof v === 'string') {
      clean[k] = v.length > 160 ? v.slice(0, 160) : v;
    } else if (typeof v === 'boolean' || v === null) {
      clean[k] = v;
    }
  }
  return clean;
}

function applyEventToCounters(c: TelemetryCounters, ev: TelemetryEvent): void {
  const p = ev.payload;
  switch (ev.event) {
    case 'session_start':
      c.sessions += 1;
      break;
    case 'run_start':
      c.runsStarted += 1;
      if (typeof p.classId === 'string' && VALID_CLASSES.has(p.classId as ClassId)) {
        c.classStarts[p.classId] = (c.classStarts[p.classId] ?? 0) + 1;
      }
      break;
    case 'room_clear':
      c.roomsCleared += 1;
      break;
    case 'boss_kill':
      c.bossKills += 1;
      break;
    case 'run_end':
      c.runsEnded += 1;
      if (p.victory === true || p.fullClear === true) {
        c.runsCleared += 1;
      }
      if (typeof p.durationSec === 'number' && Number.isFinite(p.durationSec) && p.durationSec >= 0) {
        c.totalRunDurationSec += p.durationSec;
        c.runDurationSamples += 1;
      }
      if (typeof p.classId === 'string' && VALID_CLASSES.has(p.classId as ClassId)) {
        c.classEnds[p.classId] = (c.classEnds[p.classId] ?? 0) + 1;
      }
      break;
    case 'bounty_claim':
      c.bountiesClaimed += 1;
      break;
    case 'battlepass_claim': {
      const count =
        typeof p.claimedCount === 'number' && Number.isFinite(p.claimedCount) && p.claimedCount >= 1
          ? Math.floor(p.claimedCount)
          : 1;
      c.battlePassClaims += count;
      break;
    }
    case 'store_view':
      c.storeViews += 1;
      break;
    case 'cosmetic_equip':
      c.cosmeticsEquipped += 1;
      break;
    case 'demo_complete':
      c.demoCompletions += 1;
      break;
    case 'demo_cta_click':
      c.demoCtaClicks += 1;
      break;
    case 'iap_intent':
      c.iapIntents += 1;
      break;
    case 'contra_stage_start':
      c.contraStarts += 1;
      break;
    case 'contra_stage_clear':
      c.contraClears += 1;
      break;
    case 'hero_trial_clear':
      c.heroTrialClears += 1;
      break;
    case 'affix_reforge':
      c.affixReforges += 1;
      break;
    case 'coop_run_start':
      c.coopRuns += 1;
      break;
    case 'online_score_submit':
      c.onlineSubmissions += 1;
      break;
  }
}

function normalizeStore(raw: unknown): TelemetryStoreData {
  if (!raw || typeof raw !== 'object') return createEmptyStore();
  const obj = raw as Partial<TelemetryStoreData>;
  const rawEvents = Array.isArray(obj.events) ? obj.events : [];
  const validEvents: TelemetryEvent[] = [];
  for (const item of rawEvents) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<TelemetryEvent>;
    if (typeof e.event !== 'string' || !VALID_EVENTS.has(e.event)) continue;
    const ts = typeof e.ts === 'number' && Number.isFinite(e.ts) ? e.ts : 0;
    validEvents.push({
      id: typeof e.id === 'string' ? e.id : `ev_${validEvents.length}`,
      event: e.event as TelemetryEventName,
      ts,
      iso: typeof e.iso === 'string' ? e.iso : new Date(ts).toISOString(),
      sessionId: typeof e.sessionId === 'string' ? e.sessionId : 'legacy',
      version: typeof e.version === 'string' ? e.version : APP_VERSION,
      payload: sanitizePayload(e.payload),
    });
  }
  const boundedEvents =
    validEvents.length > TELEMETRY_MAX_EVENTS
      ? validEvents.slice(validEvents.length - TELEMETRY_MAX_EVENTS)
      : validEvents;

  const baseCounters = createEmptyCounters();
  if (obj.counters && typeof obj.counters === 'object') {
    const src = obj.counters as Partial<TelemetryCounters>;
    const num = (v: unknown): number =>
      typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0;
    baseCounters.sessions = num(src.sessions);
    baseCounters.runsStarted = num(src.runsStarted);
    baseCounters.runsEnded = num(src.runsEnded);
    baseCounters.runsCleared = num(src.runsCleared);
    baseCounters.totalRunDurationSec = num(src.totalRunDurationSec);
    baseCounters.runDurationSamples = num(src.runDurationSamples);
    baseCounters.roomsCleared = num(src.roomsCleared);
    baseCounters.bossKills = num(src.bossKills);
    baseCounters.bountiesClaimed = num(src.bountiesClaimed);
    baseCounters.battlePassClaims = num(src.battlePassClaims);
    baseCounters.storeViews = num(src.storeViews);
    baseCounters.cosmeticsEquipped = num(src.cosmeticsEquipped);
    baseCounters.demoCompletions = num(src.demoCompletions);
    baseCounters.demoCtaClicks = num(src.demoCtaClicks);
    baseCounters.iapIntents = num(src.iapIntents);
    baseCounters.contraStarts = num(src.contraStarts);
    baseCounters.contraClears = num(src.contraClears);
    baseCounters.heroTrialClears = num(src.heroTrialClears);
    baseCounters.affixReforges = num(src.affixReforges);
    baseCounters.coopRuns = num(src.coopRuns);
    baseCounters.onlineSubmissions = num(src.onlineSubmissions);
    if (src.classStarts && typeof src.classStarts === 'object') {
      for (const [k, v] of Object.entries(src.classStarts)) {
        if (VALID_CLASSES.has(k as ClassId) && typeof v === 'number' && v > 0) {
          baseCounters.classStarts[k] = v;
        }
      }
    }
    if (src.classEnds && typeof src.classEnds === 'object') {
      for (const [k, v] of Object.entries(src.classEnds)) {
        if (VALID_CLASSES.has(k as ClassId) && typeof v === 'number' && v > 0) {
          baseCounters.classEnds[k] = v;
        }
      }
    }
  } else {
    for (const ev of boundedEvents) applyEventToCounters(baseCounters, ev);
  }

  return {
    version: 1,
    counters: baseCounters,
    events: boundedEvents,
  };
}

function persistSnapshotTo(store: StorageLike | null, data: TelemetryStoreData): boolean {
  if (!store) return false;
  try {
    store.setItem(TELEMETRY_STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    /* ignore storage quota / private mode errors */
    return false;
  }
}

function readStore(storage?: StorageLike | null): TelemetryStoreData {
  const store = resolveStorage(storage);
  if (cachedStore !== null && cachedStorage === store) {
    return cachedStore;
  }
  // Flush any pending dirty writes to the previous backend before switching cache target.
  if (isDirty && cachedStore && cachedStorage) {
    cancelScheduledFlush();
    persistSnapshotTo(cachedStorage, cachedStore);
    isDirty = false;
  }
  let loaded: TelemetryStoreData;
  if (!store) {
    loaded = createEmptyStore();
  } else {
    try {
      const raw = store.getItem(TELEMETRY_STORAGE_KEY);
      loaded = raw ? normalizeStore(JSON.parse(raw) as unknown) : createEmptyStore();
    } catch {
      loaded = createEmptyStore();
    }
  }
  cachedStore = loaded;
  cachedStorage = store;
  isDirty = false;
  return loaded;
}

function scheduleDebouncedFlush(store: StorageLike | null): void {
  if (!store) {
    isDirty = false;
    return;
  }
  installLifecycleFlushHooks();
  if (flushDebounceMs <= 0) {
    flushTelemetry(store);
    return;
  }
  cancelScheduledFlush();
  const handle = setTimeout(() => {
    flushTimer = null;
    flushTelemetry(store);
  }, flushDebounceMs);
  // Prevent dangling timers from holding Node test runners open on process exit.
  const unref = (handle as unknown as { unref?: () => void }).unref;
  if (typeof unref === 'function') unref.call(handle);
  flushTimer = handle;
}

function sendBeaconDefault(endpoint: string, ev: TelemetryEvent): void {
  const body = JSON.stringify(ev);
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob =
        typeof Blob !== 'undefined'
          ? new Blob([body], { type: 'application/json' })
          : body;
      if (navigator.sendBeacon(endpoint, blob)) return;
    }
    if (typeof fetch === 'function') {
      void fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => undefined);
    }
  } catch {
    /* telemetry transport never throws into gameplay */
  }
}

function pickFavoriteClass(counts: Record<string, number>): ClassId | null {
  let best: ClassId | null = null;
  let bestCount = 0;
  for (const [cid, count] of Object.entries(counts)) {
    if (VALID_CLASSES.has(cid as ClassId) && count > bestCount) {
      bestCount = count;
      best = cid as ClassId;
    }
  }
  return best;
}

/**
 * Immediately persists any buffered telemetry mutations to storage (cancelling any pending debounce
 * timer). Returns `true` when dirty data was written, `false` when already clean or no storage.
 */
export function flushTelemetry(storage?: StorageLike | null): boolean {
  cancelScheduledFlush();
  if (!isDirty || !cachedStore) return false;
  const target = storage !== undefined ? storage : (cachedStorage ?? resolveStorage());
  if (!target) {
    isDirty = false;
    return false;
  }
  const wrote = persistSnapshotTo(target, cachedStore);
  isDirty = false;
  return wrote;
}

/** Configures storage, optional endpoint, custom transport, debounce window, or clock. */
export function configureTelemetry(opts: TelemetryConfigureOptions): void {
  if ('storage' in opts) {
    cancelScheduledFlush();
    customStorage = opts.storage;
    cachedStore = null;
    cachedStorage = undefined;
    isDirty = false;
  }
  if ('endpoint' in opts) configuredEndpoint = opts.endpoint;
  if ('transport' in opts) customTransport = opts.transport ?? null;
  if (opts.now) clockFn = opts.now;
  if (typeof opts.debounceMs === 'number' && Number.isFinite(opts.debounceMs)) {
    flushDebounceMs = Math.max(0, opts.debounceMs);
  }
}

export function setTelemetryStorage(storage: StorageLike | null): void {
  cancelScheduledFlush();
  customStorage = storage;
  cachedStore = null;
  cachedStorage = undefined;
  isDirty = false;
}

/** Records a typed commercial funnel event into the in-memory ring buffer (debounced disk write). */
export function trackTelemetry(
  event: TelemetryEventName,
  payload?: TelemetryEventPayload,
  storage?: StorageLike | null,
): TelemetryEvent {
  const ts = clockFn();
  eventSeq += 1;
  const entry: TelemetryEvent = {
    id: `${ts.toString(36)}_${eventSeq.toString(36)}`,
    event,
    ts,
    iso: new Date(ts).toISOString(),
    sessionId,
    version: APP_VERSION,
    payload: sanitizePayload(payload),
  };

  const data = readStore(storage);
  applyEventToCounters(data.counters, entry);
  data.events.push(entry);
  if (data.events.length > TELEMETRY_MAX_EVENTS) {
    data.events = data.events.slice(data.events.length - TELEMETRY_MAX_EVENTS);
  }
  isDirty = true;
  scheduleDebouncedFlush(cachedStorage ?? resolveStorage(storage));

  const endpoint = resolveEndpoint();
  if (endpoint) {
    try {
      (customTransport ?? sendBeaconDefault)(endpoint, entry);
    } catch {
      /* never propagate transport errors */
    }
  }

  return entry;
}

export function getTelemetryEvents(storage?: StorageLike | null): TelemetryEvent[] {
  return readStore(storage).events.slice();
}

export function getTelemetrySummary(storage?: StorageLike | null): TelemetrySummary {
  const data = readStore(storage);
  const c = data.counters;
  const totalRuns = Math.max(c.runsStarted, c.runsEnded);
  const clearDenom = c.runsEnded > 0 ? c.runsEnded : totalRuns;
  const clearRatePct =
    clearDenom > 0 ? Math.round((c.runsCleared / clearDenom) * 1000) / 10 : 0;
  const avgRunDurationSec =
    c.runDurationSamples > 0
      ? Math.round((c.totalRunDurationSec / c.runDurationSamples) * 10) / 10
      : 0;
  const favoriteClass = pickFavoriteClass(c.classStarts) ?? pickFavoriteClass(c.classEnds);
  const demoConversionPct =
    c.demoCompletions > 0
      ? Math.round((c.demoCtaClicks / c.demoCompletions) * 1000) / 10
      : 0;

  return {
    totalSessions: c.sessions,
    totalRuns,
    runsCompleted: c.runsEnded,
    runsCleared: c.runsCleared,
    clearRatePct,
    avgRunDurationSec,
    favoriteClass,
    roomsCleared: c.roomsCleared,
    bossKills: c.bossKills,
    bountiesClaimed: c.bountiesClaimed,
    battlePassClaims: c.battlePassClaims,
    storeViews: c.storeViews,
    cosmeticsEquipped: c.cosmeticsEquipped,
    demoCompletions: c.demoCompletions,
    demoCtaClicks: c.demoCtaClicks,
    demoConversionPct,
    iapIntents: c.iapIntents,
    contraStarts: c.contraStarts,
    contraClears: c.contraClears,
    heroTrialClears: c.heroTrialClears,
    affixReforges: c.affixReforges,
    coopRuns: c.coopRuns,
    onlineSubmissions: c.onlineSubmissions,
    totalEventsBuffered: data.events.length,
    endpointConfigured: resolveEndpoint().length > 0,
    recentEvents: data.events.slice(-20),
  };
}

export function exportTelemetryJson(storage?: StorageLike | null): string {
  const data = readStore(storage);
  const summary = getTelemetrySummary(storage);
  return JSON.stringify(
    {
      schema: 'abyss-covenant-telemetry-v1',
      appVersion: APP_VERSION,
      exportedAt: new Date(clockFn()).toISOString(),
      summary,
      events: data.events,
    },
    null,
    2,
  );
}

export function clearTelemetry(storage?: StorageLike | null): void {
  cancelScheduledFlush();
  const store = resolveStorage(storage);
  cachedStore = createEmptyStore();
  cachedStorage = store;
  isDirty = false;
  if (!store) return;
  try {
    if (store.removeItem) store.removeItem(TELEMETRY_STORAGE_KEY);
    else store.setItem(TELEMETRY_STORAGE_KEY, JSON.stringify(cachedStore));
  } catch {
    /* ignore */
  }
}

/** Ergonomic facade object for call sites (`telemetry.track(...)`, `telemetry.flush()`). */
export const telemetry = {
  track: trackTelemetry,
  flush: flushTelemetry,
  getEvents: getTelemetryEvents,
  getSummary: getTelemetrySummary,
  exportJson: exportTelemetryJson,
  clear: clearTelemetry,
  configure: configureTelemetry,
  setStorage: setTelemetryStorage,
};
