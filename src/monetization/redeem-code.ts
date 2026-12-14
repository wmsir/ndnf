/**
 * 离线兑换码：ECDSA P-256 签名，游戏里只内置公钥。
 *
 * 码内容（10 字节）= 版本(1) + 商品编号(1) + 随机码 ID(6) + 签发日(2，自 2026-01-01 起的天数)
 * 后面跟 64 字节签名，整体用 Crockford Base32 编码（不区分大小写，自动忽略空格和横杠，
 * 把易混的 O/I/L 视为 0/1/1）。
 *
 * 因为私钥只在发码者电脑上，任何人都无法伪造新码；但离线模式无法阻止同一个码在多台设备
 * 上使用。需要"一码一次"时，配置 VITE_REDEEM_API 改走服务器核销即可（见 MONETIZATION.md）。
 */

export const REDEEM_CODE_VERSION = 1;
const PAYLOAD_LEN = 10;
const SIG_LEN = 64;
const EPOCH_MS = Date.UTC(2026, 0, 1);
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export interface RedeemPayload {
  version: number;
  productIndex: number;
  codeId: string; // 12 hex chars
  issuedDay: number;
}

export function base32Encode(bytes: Uint8Array): string {
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < bytes.length; i++) {
    buffer = (buffer << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(buffer >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(buffer << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Uint8Array<ArrayBuffer> | null {
  const normalized = text
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of normalized) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) return null;
    buffer = ((buffer << 5) | v) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      out.push((buffer >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out) as Uint8Array<ArrayBuffer>;
}

export function encodePayload(p: RedeemPayload): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(PAYLOAD_LEN));
  bytes[0] = p.version & 0xff;
  bytes[1] = p.productIndex & 0xff;
  for (let i = 0; i < 6; i++) {
    bytes[2 + i] = parseInt(p.codeId.slice(i * 2, i * 2 + 2), 16) & 0xff;
  }
  bytes[8] = (p.issuedDay >>> 8) & 0xff;
  bytes[9] = p.issuedDay & 0xff;
  return bytes;
}

export function decodePayload(bytes: Uint8Array): RedeemPayload {
  let codeId = '';
  for (let i = 0; i < 6; i++) codeId += bytes[2 + i].toString(16).padStart(2, '0');
  return {
    version: bytes[0],
    productIndex: bytes[1],
    codeId,
    issuedDay: (bytes[8] << 8) | bytes[9],
  };
}

export function issuedDayFromDate(d: Date): number {
  return Math.max(0, Math.floor((d.getTime() - EPOCH_MS) / 86_400_000));
}

/** Groups a raw Base32 code for display: XXXXXX-XXXXXX-… */
export function formatCode(raw: string): string {
  return raw.replace(/(.{6})(?=.)/g, '$1-');
}

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export type VerifyResult =
  | { ok: true; payload: RedeemPayload }
  | { ok: false; error: string };

function getSubtle(): SubtleCrypto | null {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  return c && c.subtle ? c.subtle : null;
}

/**
 * Verifies an offline redemption code against the base64 raw (uncompressed, 65-byte)
 * P-256 public key. Works in browsers (secure context) and Node 18+.
 */
export async function verifyRedeemCode(
  code: string,
  publicKeyB64: string,
): Promise<VerifyResult> {
  if (!publicKeyB64) return { ok: false, error: '兑换功能暂未开放' };
  const subtle = getSubtle();
  if (!subtle) {
    return { ok: false, error: '当前环境不支持安全校验，请使用 https 地址打开游戏后再兑换' };
  }
  const bytes = base32Decode(code);
  if (!bytes || bytes.length < PAYLOAD_LEN + SIG_LEN) {
    return { ok: false, error: '兑换码格式不正确，请检查是否复制完整' };
  }
  const payloadBytes = new Uint8Array(bytes.slice(0, PAYLOAD_LEN));
  const sig = new Uint8Array(bytes.slice(PAYLOAD_LEN, PAYLOAD_LEN + SIG_LEN));
  const payload = decodePayload(payloadBytes);
  if (payload.version !== REDEEM_CODE_VERSION) {
    return { ok: false, error: '兑换码版本不受支持，请更新游戏' };
  }
  try {
    const key = await subtle.importKey(
      'raw',
      b64ToBytes(publicKeyB64),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    );
    const valid = await subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      sig,
      payloadBytes,
    );
    if (!valid) return { ok: false, error: '兑换码无效' };
  } catch {
    return { ok: false, error: '兑换码校验失败' };
  }
  return { ok: true, payload };
}

/**
 * Signs a payload with a private key (used by scripts/redeem-codes.mjs, never in the game).
 */
export async function signRedeemCode(
  payload: RedeemPayload,
  privateKey: CryptoKey,
): Promise<string> {
  const subtle = getSubtle();
  if (!subtle) throw new Error('WebCrypto unavailable');
  const payloadBytes = encodePayload(payload);
  const sig = new Uint8Array(
    await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, payloadBytes),
  );
  const all = new Uint8Array(PAYLOAD_LEN + SIG_LEN);
  all.set(payloadBytes, 0);
  all.set(sig, PAYLOAD_LEN);
  return base32Encode(all);
}
