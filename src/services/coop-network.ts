/**
 * 2P Co-op Room Protocol & Local/Relay Sync Bridge (zero failed-socket spam when offline).
 *
 * - Provides deterministic 6-char room codes (`createCoopRoomCode`), room lifecycle
 *   (`idle | hosting | joined | offline_local`), and typed co-op packets.
 * - Connects to a live WebSocket relay ONLY when `VITE_COOP_WS_URL` (or an explicit safe
 *   `wss://` / `ws://localhost` URL) is configured; otherwise falls back cleanly to
 *   `offline_local` for instant AI Buddy or Local 2P same-screen play.
 */
import type { ClassId } from '../types.ts';
import { CLASSES } from '../data/classes.ts';

export type CoopRoomState = 'idle' | 'hosting' | 'joined' | 'offline_local';
export type CoopControlMode = 'ai_buddy' | 'local_2p';

export interface CoopRoomSnapshot {
  state: CoopRoomState;
  roomCode: string | null;
  hostClassId: ClassId;
  partnerClassId: ClassId;
  controlMode: CoopControlMode;
  relayConfigured: boolean;
  connectedPeers: number;
  lastPingMs: number | null;
  lastMessage: string;
}

export type CoopPacket =
  | { type: 'room_host'; roomCode: string; hostClassId: ClassId; partnerClassId: ClassId; ts: number }
  | { type: 'room_join'; roomCode: string; partnerClassId: ClassId; ts: number }
  | { type: 'ready'; roomCode: string; ready: boolean; ts: number }
  | {
      type: 'input_sync';
      roomCode: string;
      tick: number;
      left: boolean;
      right: boolean;
      up: boolean;
      down: boolean;
      jump: boolean;
      attack: boolean;
      dash: boolean;
    }
  | { type: 'state_ping'; roomCode: string; ts: number }
  | { type: 'leave'; roomCode: string; ts: number };

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_REGEX = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;

/** Generates a readable, unambiguous 6-character room code (deterministic when `seed` is provided). */
export function createCoopRoomCode(seed?: number): string {
  let state =
    typeof seed === 'number' && Number.isFinite(seed)
      ? (Math.imul(seed | 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0
      : ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0);
  if (state === 0) state = 0x6d2b79f5;
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    out += ROOM_ALPHABET[(state >>> 0) % ROOM_ALPHABET.length];
  }
  return out;
}

export function normalizeCoopRoomCode(raw: string): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export function isValidCoopRoomCode(code: string): boolean {
  return ROOM_CODE_REGEX.test(normalizeCoopRoomCode(code));
}

function safeWsUrl(raw: string | undefined | null): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'wss:') return u.toString();
    if (u.protocol === 'ws:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) {
      return u.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function getCoopRelayUrl(override?: string): string {
  if (override !== undefined) return safeWsUrl(override);
  const env = (import.meta as unknown as { env?: { VITE_COOP_WS_URL?: string } }).env;
  return safeWsUrl(env?.VITE_COOP_WS_URL);
}

interface MinimalWebSocket {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data?: unknown }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onclose: ((ev: unknown) => void) | null;
}

export type WebSocketFactory = (url: string) => MinimalWebSocket;

export class CoopRoomBridge {
  private snapshot: CoopRoomSnapshot = {
    state: 'idle',
    roomCode: null,
    hostClassId: 'berserker',
    partnerClassId: 'gunner',
    controlMode: 'ai_buddy',
    relayConfigured: getCoopRelayUrl().length > 0,
    connectedPeers: 1,
    lastPingMs: null,
    lastMessage: '',
  };

  private socket: MinimalWebSocket | null = null;
  private relayOverride: string | undefined = undefined;
  private wsFactory: WebSocketFactory | null = null;
  private stateListeners = new Set<(snap: CoopRoomSnapshot) => void>();
  private packetListeners = new Set<(pkt: CoopPacket) => void>();

  configure(opts: { relayUrl?: string; wsFactory?: WebSocketFactory | null }): void {
    if ('relayUrl' in opts) this.relayOverride = opts.relayUrl;
    if ('wsFactory' in opts) this.wsFactory = opts.wsFactory ?? null;
    this.snapshot = {
      ...this.snapshot,
      relayConfigured: getCoopRelayUrl(this.relayOverride).length > 0,
    };
  }

  getSnapshot(): CoopRoomSnapshot {
    return { ...this.snapshot };
  }

  onStateChange(fn: (snap: CoopRoomSnapshot) => void): () => void {
    this.stateListeners.add(fn);
    return () => {
      this.stateListeners.delete(fn);
    };
  }

  onPacket(fn: (pkt: CoopPacket) => void): () => void {
    this.packetListeners.add(fn);
    return () => {
      this.packetListeners.delete(fn);
    };
  }

  hostRoom(opts?: {
    hostClassId?: ClassId;
    partnerClassId?: ClassId;
    controlMode?: CoopControlMode;
    seed?: number;
  }): CoopRoomSnapshot {
    this.closeSocket();
    const roomCode = createCoopRoomCode(opts?.seed);
    const hostClassId = opts?.hostClassId ?? this.snapshot.hostClassId;
    const partnerClassId = opts?.partnerClassId ?? this.snapshot.partnerClassId;
    const controlMode = opts?.controlMode ?? this.snapshot.controlMode;
    const relayUrl = getCoopRelayUrl(this.relayOverride);

    if (!relayUrl) {
      this.updateSnapshot({
        state: 'offline_local',
        roomCode,
        hostClassId,
        partnerClassId,
        controlMode,
        relayConfigured: false,
        connectedPeers: 2,
        lastPingMs: 0,
        lastMessage: `房间 ${roomCode} 已就绪（本地双打 / AI 搭档模式）`,
      });
      return this.getSnapshot();
    }

    this.updateSnapshot({
      state: 'hosting',
      roomCode,
      hostClassId,
      partnerClassId,
      controlMode,
      relayConfigured: true,
      connectedPeers: 1,
      lastPingMs: null,
      lastMessage: `正在连接联机中继创建房间 ${roomCode}…`,
    });

    this.connectRelay(relayUrl, {
      type: 'room_host',
      roomCode,
      hostClassId,
      partnerClassId,
      ts: Date.now(),
    });
    return this.getSnapshot();
  }

  joinRoom(
    rawCode: string,
    opts?: { partnerClassId?: ClassId; controlMode?: CoopControlMode },
  ): { ok: boolean; snapshot: CoopRoomSnapshot; error?: string } {
    const code = normalizeCoopRoomCode(rawCode);
    if (!isValidCoopRoomCode(code)) {
      return {
        ok: false,
        snapshot: this.getSnapshot(),
        error: '房间码须为 6 位字母/数字组合',
      };
    }

    this.closeSocket();
    const partnerClassId = opts?.partnerClassId ?? this.snapshot.partnerClassId;
    const controlMode = opts?.controlMode ?? this.snapshot.controlMode;
    const relayUrl = getCoopRelayUrl(this.relayOverride);

    if (!relayUrl) {
      this.updateSnapshot({
        state: 'offline_local',
        roomCode: code,
        partnerClassId,
        controlMode,
        relayConfigured: false,
        connectedPeers: 2,
        lastPingMs: 0,
        lastMessage: `已载入房间码 ${code}（当前未配置远程中继，自动切换本地合作）`,
      });
      return { ok: true, snapshot: this.getSnapshot() };
    }

    this.updateSnapshot({
      state: 'joined',
      roomCode: code,
      partnerClassId,
      controlMode,
      relayConfigured: true,
      connectedPeers: 1,
      lastPingMs: null,
      lastMessage: `正在加入房间 ${code}…`,
    });

    this.connectRelay(relayUrl, {
      type: 'room_join',
      roomCode: code,
      partnerClassId,
      ts: Date.now(),
    });
    return { ok: true, snapshot: this.getSnapshot() };
  }

  sendPacket(pkt: CoopPacket): boolean {
    if (!this.socket || this.socket.readyState !== 1) return false;
    try {
      this.socket.send(JSON.stringify(pkt));
      return true;
    } catch {
      return false;
    }
  }

  leaveRoom(): CoopRoomSnapshot {
    if (this.snapshot.roomCode) {
      this.sendPacket({ type: 'leave', roomCode: this.snapshot.roomCode, ts: Date.now() });
    }
    this.closeSocket();
    this.updateSnapshot({
      state: 'idle',
      roomCode: null,
      connectedPeers: 1,
      lastPingMs: null,
      lastMessage: '',
    });
    return this.getSnapshot();
  }

  private connectRelay(relayUrl: string, handshake: CoopPacket): void {
    const factory: WebSocketFactory | null =
      this.wsFactory ??
      (typeof WebSocket !== 'undefined'
        ? (url: string) => new WebSocket(url) as unknown as MinimalWebSocket
        : null);

    if (!factory) {
      this.updateSnapshot({
        state: 'offline_local',
        connectedPeers: 2,
        lastPingMs: 0,
        lastMessage: '当前环境无 WebSocket，已自动切至本地合作模式',
      });
      return;
    }

    try {
      const ws = factory(relayUrl);
      this.socket = ws;
      ws.onopen = () => {
        if (this.socket !== ws) return;
        this.sendPacket(handshake);
        this.updateSnapshot({
          connectedPeers: this.snapshot.state === 'joined' ? 2 : this.snapshot.connectedPeers,
          lastMessage: `已连入联机房间 ${this.snapshot.roomCode ?? ''}`,
        });
      };
      ws.onmessage = (ev) => {
        if (this.socket !== ws || typeof ev.data !== 'string') return;
        try {
          const pkt = JSON.parse(ev.data) as CoopPacket;
          if (!pkt || typeof pkt !== 'object' || typeof pkt.type !== 'string') return;
          if (pkt.type === 'room_join') {
            const validPartnerClass: ClassId =
              typeof pkt.partnerClassId === 'string' && pkt.partnerClassId in CLASSES
                ? (pkt.partnerClassId as ClassId)
                : this.snapshot.partnerClassId;
            this.updateSnapshot({
              partnerClassId: validPartnerClass,
              connectedPeers: 2,
              lastMessage: '搭档已加入房间！',
            });
          } else if (pkt.type === 'state_ping' && typeof pkt.ts === 'number') {
            this.updateSnapshot({ lastPingMs: Math.max(0, Date.now() - pkt.ts) });
          }
          for (const fn of this.packetListeners) {
            try {
              fn(pkt);
            } catch {
              /* isolate listener errors */
            }
          }
        } catch {
          /* ignore malformed relay payload */
        }
      };
      ws.onerror = () => {
        if (this.socket !== ws) return;
        this.closeSocket();
        this.updateSnapshot({
          state: 'offline_local',
          connectedPeers: 2,
          lastPingMs: 0,
          lastMessage: '联机中继暂不可用，已无缝切换为本地合作模式',
        });
      };
      ws.onclose = () => {
        if (this.socket !== ws) return;
        this.socket = null;
        if (this.snapshot.state === 'hosting' || this.snapshot.state === 'joined') {
          this.updateSnapshot({
            state: 'offline_local',
            connectedPeers: 2,
            lastMessage: '联机连接已断开，已保留本地合作状态',
          });
        }
      };
    } catch {
      this.closeSocket();
      this.updateSnapshot({
        state: 'offline_local',
        connectedPeers: 2,
        lastPingMs: 0,
        lastMessage: '已切换本地合作模式',
      });
    }
  }

  private closeSocket(): void {
    if (!this.socket) return;
    const ws = this.socket;
    this.socket = null;
    try {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      ws.close();
    } catch {
      /* ignore close errors */
    }
  }

  private updateSnapshot(patch: Partial<CoopRoomSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    const snap = this.getSnapshot();
    for (const fn of this.stateListeners) {
      try {
        fn(snap);
      } catch {
        /* isolate subscriber errors */
      }
    }
  }
}

export const coopNetwork = new CoopRoomBridge();
