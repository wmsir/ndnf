import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'public', 'assets');
// Source art lives outside public/ so it is not shipped in production builds
const RAW_DIR = path.join(ROOT, 'art-src', 'raw');
const BG_DIR = path.join(ASSETS_DIR, 'backgrounds');
const PORTRAIT_DIR = path.join(ASSETS_DIR, 'portraits');
const SPRITE_DIR = path.join(ASSETS_DIR, 'sprites');
const MANIFEST_PATH = path.join(ASSETS_DIR, 'manifest.json');
const AUDIO_MANIFEST_PATH = path.join(ASSETS_DIR, 'audio', 'manifest.json');

const NEW_BACKGROUNDS = ['bg-hub', 'bg-abyss'];
const NEW_PORTRAITS = [
  'portrait-elementalist',
  'boss-abyss-lord-portrait',
  'portrait-berserker',
  'portrait-warden',
];
const NEW_SPRITES = [
  { key: 'hero-elementalist-idle', keyColor: 'green', scaleH: 176 },
  { key: 'hero-elementalist-walk1', keyColor: 'green', scaleH: 176 },
  { key: 'hero-elementalist-walk2', keyColor: 'green', scaleH: 176 },
  { key: 'hero-elementalist-attack', keyColor: 'green', scaleH: 184 },
  { key: 'hero-elementalist-skill', keyColor: 'green', scaleH: 192 },
  { key: 'prop-abyss-pillar', keyColor: 'green', scaleH: 216 },
  { key: 'enemy-treasure-goblin', keyColor: 'magenta', scaleH: 136 },
  { key: 'enemy-abyss-demon-idle', keyColor: 'green', scaleH: 162 },
  { key: 'enemy-abyss-demon-attack', keyColor: 'green', scaleH: 170 },
  { key: 'boss-abyss-lord-idle', keyColor: 'green', scaleH: 264 },
  { key: 'boss-abyss-lord-attack', keyColor: 'green', scaleH: 276 },
];

const BASE_EXTRA_SPRITES = [
  { key: 'hero-berserker-idle', keyColor: 'green', scaleH: 176 },
  { key: 'hero-berserker-walk1', keyColor: 'green', scaleH: 176 },
  { key: 'hero-berserker-walk2', keyColor: 'green', scaleH: 176 },
  { key: 'hero-berserker-attack', keyColor: 'green', scaleH: 184 },
  { key: 'hero-berserker-skill', keyColor: 'green', scaleH: 196 },
  { key: 'hero-warden-idle', keyColor: 'green', scaleH: 176 },
  { key: 'hero-warden-walk1', keyColor: 'green', scaleH: 176 },
  { key: 'hero-warden-walk2', keyColor: 'green', scaleH: 176 },
  { key: 'hero-warden-attack', keyColor: 'green', scaleH: 186 },
  { key: 'hero-warden-skill', keyColor: 'green', scaleH: 194 },
  { key: 'hero-blademaster-walk1', keyColor: 'magenta', scaleH: 176 },
  { key: 'hero-blademaster-walk2', keyColor: 'magenta', scaleH: 176 },
  { key: 'enemy-goblin-walk', keyColor: 'magenta', scaleH: 132 },
  { key: 'enemy-cat-walk', keyColor: 'green', scaleH: 138 },
  { key: 'boss-tau-walk', keyColor: 'green', scaleH: 256 },
  { key: 'prop-crate', keyColor: 'green', scaleH: 74 },
  { key: 'prop-barrel', keyColor: 'green', scaleH: 78 },
  { key: 'loot-hp-potion', keyColor: 'green', scaleH: 42 },
  { key: 'loot-mp-potion', keyColor: 'magenta', scaleH: 42 },
  { key: 'loot-gold', keyColor: 'magenta', scaleH: 34 },
  { key: 'loot-equip', keyColor: 'green', scaleH: 46 },
];

const BASE_EXTRA_VFX = [
  'vfx-crimson-slash',
  'vfx-azure-slash',
  'vfx-impact-burst',
  'vfx-claw-slash',
];

for (const dir of [RAW_DIR, BG_DIR, PORTRAIT_DIR, SPRITE_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

function findRawFile(key) {
  const exts = ['.png', '.jpg', '.jpeg', '.webp'];
  for (const ext of exts) {
    const p = path.join(RAW_DIR, `${key}${ext}`);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function runFfmpeg(args) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'pipe' });
}

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePngRgba(buffer) {
  const sig = buffer.subarray(0, 8);
  const expected = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!sig.equals(expected)) throw new Error('Invalid PNG signature');

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];

  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (bitDepth !== 8 || colorType !== 6) {
    throw new Error(`Expected 8-bit RGBA PNG, got bitDepth=${bitDepth}, colorType=${colorType}`);
  }

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const bpp = 4;
  const stride = width * bpp;
  const rgba = new Uint8Array(width * height * bpp);

  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    const outRow = y * stride;
    const prevRow = (y - 1) * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[rowStart + 1 + x];
      const a = x >= bpp ? rgba[outRow + x - bpp] : 0;
      const b = y > 0 ? rgba[prevRow + x] : 0;
      const c = (x >= bpp && y > 0) ? rgba[prevRow + x - bpp] : 0;
      let recon = val;
      if (filter === 1) recon = (val + a) & 0xff;
      else if (filter === 2) recon = (val + b) & 0xff;
      else if (filter === 3) recon = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) recon = (val + paethPredictor(a, b, c)) & 0xff;
      rgba[outRow + x] = recon;
    }
  }
  return { width, height, rgba };
}

function makeChunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRgba(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * (stride + 1);
    raw[rowOff] = 0;
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowOff + 1);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function detectCornerKey(width, height, rgba) {
  const rs = [];
  const gs = [];
  const bs = [];
  const patches = [
    [0, 0],
    [Math.max(0, width - 5), 0],
    [0, Math.max(0, height - 5)],
    [Math.max(0, width - 5), Math.max(0, height - 5)],
  ];
  for (const [px, py] of patches) {
    for (let dy = 0; dy < 4; dy++) {
      for (let dx = 0; dx < 4; dx++) {
        const x = Math.min(width - 1, px + dx);
        const y = Math.min(height - 1, py + dy);
        const idx = (y * width + x) * 4;
        rs.push(rgba[idx]);
        gs.push(rgba[idx + 1]);
        bs.push(rgba[idx + 2]);
      }
    }
  }
  return [median(rs), median(gs), median(bs)];
}

function chromaStrength(r, g, b, mode) {
  if (mode === 'green') {
    return g - Math.max(r, b);
  }
  return Math.min(r, b) - g;
}

function chromaKeySprite(width, height, rgba, expectedColor) {
  const [kr, kg, kb] = detectCornerKey(width, height, rgba);
  const detectedMode = kg - Math.max(kr, kb) >= Math.min(kr, kb) - kg ? 'green' : 'magenta';
  const mode = detectedMode === expectedColor ? expectedColor : detectedMode;
  const total = width * height;
  const visited = new Uint8Array(total);
  const bgMask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isBgStrong = (idx4) => {
    const r = rgba[idx4];
    const g = rgba[idx4 + 1];
    const b = rgba[idx4 + 2];
    const a = rgba[idx4 + 3];
    if (a < 25) return true;
    const dist = Math.hypot(r - kr, g - kg, b - kb);
    const chroma = chromaStrength(r, g, b, mode);
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    if (dist <= 95) return true;
    if (chroma > 46 && luma > 40) return true;
    return false;
  };

  const pushBorder = (x, y) => {
    const p = y * width + x;
    if (!visited[p] && isBgStrong(p * 4)) {
      visited[p] = 1;
      bgMask[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < width; x++) {
    pushBorder(x, 0);
    pushBorder(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    pushBorder(0, y);
    pushBorder(width - 1, y);
  }

  // Seed enclosed pure-chroma holes (armpits, leg gaps, weapon loops)
  for (let p = 0; p < total; p++) {
    if (visited[p]) continue;
    const idx4 = p * 4;
    const r = rgba[idx4];
    const g = rgba[idx4 + 1];
    const b = rgba[idx4 + 2];
    const dist = Math.hypot(r - kr, g - kg, b - kb);
    const chroma = chromaStrength(r, g, b, mode);
    if (dist <= 62 || chroma > 68) {
      visited[p] = 1;
      bgMask[p] = 1;
      queue[tail++] = p;
    }
  }

  while (head < tail) {
    const p = queue[head++];
    const x = p % width;
    const y = (p - x) / width;
    if (x > 0) {
      const np = p - 1;
      if (!visited[np] && isBgStrong(np * 4)) {
        visited[np] = 1;
        bgMask[np] = 1;
        queue[tail++] = np;
      }
    }
    if (x < width - 1) {
      const np = p + 1;
      if (!visited[np] && isBgStrong(np * 4)) {
        visited[np] = 1;
        bgMask[np] = 1;
        queue[tail++] = np;
      }
    }
    if (y > 0) {
      const np = p - width;
      if (!visited[np] && isBgStrong(np * 4)) {
        visited[np] = 1;
        bgMask[np] = 1;
        queue[tail++] = np;
      }
    }
    if (y < height - 1) {
      const np = p + width;
      if (!visited[np] && isBgStrong(np * 4)) {
        visited[np] = 1;
        bgMask[np] = 1;
        queue[tail++] = np;
      }
    }
  }

  // Apply bgMask transparency + feather & despill 2px edge fringe
  for (let p = 0; p < total; p++) {
    const idx4 = p * 4;
    if (bgMask[p]) {
      rgba[idx4 + 3] = 0;
      continue;
    }
    const x = p % width;
    const y = (p - x) / width;
    let nearBg = false;
    for (let dy = -2; dy <= 2 && !nearBg; dy++) {
      const ny = y + dy;
      if (ny < 0 || ny >= height) continue;
      for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx;
        if (nx < 0 || nx >= width) continue;
        if (bgMask[ny * width + nx]) {
          nearBg = true;
          break;
        }
      }
    }
    if (nearBg) {
      const r = rgba[idx4];
      const g = rgba[idx4 + 1];
      const b = rgba[idx4 + 2];
      const chroma = chromaStrength(r, g, b, mode);
      const dist = Math.hypot(r - kr, g - kg, b - kb);
      if (dist <= 145 || chroma > 20) {
        const factor = Math.max(0, Math.min(1, (dist - 88) / 62));
        const chromaFactor = chroma > 20 ? Math.max(0, Math.min(1, 1 - (chroma - 16) / 48)) : 1;
        rgba[idx4 + 3] = Math.round(rgba[idx4 + 3] * Math.min(factor, chromaFactor));
      }
      if (mode === 'green') {
        const cap = Math.max(rgba[idx4], rgba[idx4 + 2]);
        if (rgba[idx4 + 1] > cap) rgba[idx4 + 1] = cap;
      } else {
        const cap = rgba[idx4 + 1] + 18;
        if (rgba[idx4] > cap && rgba[idx4 + 2] > cap) {
          rgba[idx4] = Math.min(rgba[idx4], cap);
          rgba[idx4 + 2] = Math.min(rgba[idx4 + 2], cap);
        }
      }
    }
  }

  // Remove tiny detached opaque speckles
  const compVisited = new Uint8Array(total);
  const compQueue = new Int32Array(total);
  const components = [];
  let totalOpaque = 0;

  for (let p = 0; p < total; p++) {
    if (rgba[p * 4 + 3] >= 24) totalOpaque++;
  }

  for (let p = 0; p < total; p++) {
    if (compVisited[p] || rgba[p * 4 + 3] < 24) continue;
    let cHead = 0;
    let cTail = 0;
    compVisited[p] = 1;
    compQueue[cTail++] = p;
    while (cHead < cTail) {
      const cur = compQueue[cHead++];
      const cx = cur % width;
      const cy = (cur - cx) / width;
      if (cx > 0 && !compVisited[cur - 1] && rgba[(cur - 1) * 4 + 3] >= 24) {
        compVisited[cur - 1] = 1;
        compQueue[cTail++] = cur - 1;
      }
      if (cx < width - 1 && !compVisited[cur + 1] && rgba[(cur + 1) * 4 + 3] >= 24) {
        compVisited[cur + 1] = 1;
        compQueue[cTail++] = cur + 1;
      }
      if (cy > 0 && !compVisited[cur - width] && rgba[(cur - width) * 4 + 3] >= 24) {
        compVisited[cur - width] = 1;
        compQueue[cTail++] = cur - width;
      }
      if (cy < height - 1 && !compVisited[cur + width] && rgba[(cur + width) * 4 + 3] >= 24) {
        compVisited[cur + width] = 1;
        compQueue[cTail++] = cur + width;
      }
    }
    components.push(Array.from(compQueue.subarray(0, cTail)));
  }

  const minKeep = Math.max(36, Math.floor(totalOpaque * 0.004));
  let largestLen = 0;
  for (const c of components) {
    if (c.length > largestLen) largestLen = c.length;
  }
  for (const c of components) {
    if (c.length < minKeep && c.length < largestLen * 0.2) {
      for (const p of c) rgba[p * 4 + 3] = 0;
    }
  }

  // Tight crop to opaque bounding box (alpha >= 20) + 2px padding
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  let remainingOpaque = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = rgba[(y * width + x) * 4 + 3];
      if (a >= 20) {
        remainingOpaque++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    throw new Error('Sprite became completely transparent after chroma keying');
  }

  const pad = 2;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);

  const outW = maxX - minX + 1;
  const outH = maxY - minY + 1;
  const cropped = new Uint8Array(outW * outH * 4);
  for (let y = 0; y < outH; y++) {
    const srcStart = ((minY + y) * width + minX) * 4;
    cropped.set(rgba.subarray(srcStart, srcStart + outW * 4), y * outW * 4);
  }

  const transparentRatio = Number((1 - remainingOpaque / total).toFixed(3));
  return {
    width: outW,
    height: outH,
    rgba: cropped,
    transparentRatio,
    detectedKey: [kr, kg, kb],
    mode,
  };
}

function verifyAudioManifest() {
  if (!fs.existsSync(AUDIO_MANIFEST_PATH)) {
    throw new Error(`Missing audio manifest: ${AUDIO_MANIFEST_PATH}`);
  }
  const audioManifest = JSON.parse(fs.readFileSync(AUDIO_MANIFEST_PATH, 'utf8'));
  const tracks = audioManifest?.tracks || {};
  const requiredTracks = ['title', 'dungeon', 'boss'];
  for (const t of requiredTracks) {
    if (!tracks[t] || !tracks[t].path) {
      throw new Error(`Audio manifest missing track "${t}"`);
    }
    const rel = tracks[t].path.replace(/^assets\//, '');
    const fullPath = path.join(ASSETS_DIR, rel);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Audio file missing on disk: ${fullPath}`);
    }
  }
  console.log(`Audio manifest OK (${requiredTracks.length} Google Flow Music MP3 tracks verified)`);
}

function processSprites(specs, manifest, prevFlipOverrides, tmpPng, optional = false) {
  let failures = 0;
  for (const spec of specs) {
    const rawPath = findRawFile(spec.key);
    if (!rawPath) {
      if (!optional) {
        console.error(`MISSING raw asset: ${spec.key}`);
        failures++;
      }
      continue;
    }
    runFfmpeg([
      '-i', rawPath,
      '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,format=rgba',
      tmpPng,
    ]);
    const decoded = decodePngRgba(fs.readFileSync(tmpPng));
    const keyed = chromaKeySprite(decoded.width, decoded.height, decoded.rgba, spec.keyColor);
    const outPath = path.join(SPRITE_DIR, `${spec.key}.png`);
    fs.writeFileSync(outPath, encodePngRgba(keyed.width, keyed.height, keyed.rgba));

    const ratioOk = keyed.transparentRatio >= 0.18 && keyed.transparentRatio <= 0.90;
    const status = ratioOk ? 'OK' : 'WARN_RATIO';
    if (!ratioOk) failures++;
    console.log(
      `${status} ${spec.key}: ${keyed.width}x${keyed.height} | transparentRatio=${keyed.transparentRatio} | key=${keyed.mode}(${keyed.detectedKey.join(',')})`
    );

    manifest[spec.key] = {
      path: `assets/sprites/${spec.key}.png`,
      width: keyed.width,
      height: keyed.height,
      targetHeight: spec.scaleH,
      anchorX: 0.5,
      anchorY: 0.96,
      flipDefault: typeof prevFlipOverrides[spec.key] === 'boolean' ? prevFlipOverrides[spec.key] : false,
      transparentRatio: keyed.transparentRatio,
      kind: 'sprite',
    };
  }
  return failures;
}

function processAdditiveVfx(keys, manifest, tmpPng) {
  for (const key of keys) {
    const rawPath = findRawFile(key);
    if (!rawPath) continue;
    runFfmpeg([
      '-i', rawPath,
      '-vf', 'scale=384:384:force_original_aspect_ratio=decrease,format=rgba',
      tmpPng,
    ]);
    const decoded = decodePngRgba(fs.readFileSync(tmpPng));
    const { width, height, rgba } = decoded;
    const borderFade = 16;
    for (let y = 0; y < height; y++) {
      const fy = Math.min(1, y / borderFade, (height - 1 - y) / borderFade);
      for (let x = 0; x < width; x++) {
        const fx = Math.min(1, x / borderFade, (width - 1 - x) / borderFade);
        const edgeScale = Math.max(0, Math.min(1, fx * fy));
        const idx4 = (y * width + x) * 4;
        const r = rgba[idx4];
        const g = rgba[idx4 + 1];
        const b = rgba[idx4 + 2];
        const maxC = Math.max(r, g, b);
        if (maxC <= 20) {
          rgba[idx4] = 0;
          rgba[idx4 + 1] = 0;
          rgba[idx4 + 2] = 0;
        } else {
          const floorScale = Math.min(1, (maxC - 20) / 28);
          const s = edgeScale * floorScale;
          rgba[idx4] = Math.round(r * s);
          rgba[idx4 + 1] = Math.round(g * s);
          rgba[idx4 + 2] = Math.round(b * s);
        }
        rgba[idx4 + 3] = 255;
      }
    }
    const outPath = path.join(SPRITE_DIR, `${key}.png`);
    fs.writeFileSync(outPath, encodePngRgba(width, height, rgba));
    manifest[key] = {
      path: `assets/sprites/${key}.png`,
      width,
      height,
      kind: 'vfx',
    };
    console.log(`OK ${key}: ${width}x${height} (additive-black crushed)`);
  }
}

function main() {
  const baseExtrasOnly = process.argv.includes('--base-extras-only');
  let manifest = {};
  if (fs.existsSync(MANIFEST_PATH)) {
    manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  }
  const prevFlipOverrides = {};
  for (const [k, v] of Object.entries(manifest)) {
    if (v && typeof v.flipDefault === 'boolean') {
      prevFlipOverrides[k] = v.flipDefault;
    }
  }

  const tmpPng = path.join(RAW_DIR, '_tmp_rgba.png');
  let failures = 0;

  verifyAudioManifest();

  if (!baseExtrasOnly) {
    console.log('=== Processing New Backgrounds ===');
    for (const key of NEW_BACKGROUNDS) {
      const rawPath = findRawFile(key);
      if (!rawPath) {
        console.error(`MISSING raw asset: ${key}`);
        failures++;
        continue;
      }
      const outPath = path.join(BG_DIR, `${key}.png`);
      runFfmpeg([
        '-i', rawPath,
        '-vf', 'scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720',
        outPath,
      ]);
      manifest[key] = {
        path: `assets/backgrounds/${key}.png`,
        width: 1280,
        height: 720,
        kind: 'background',
      };
      console.log(`OK ${key} -> 1280x720`);
    }

    console.log('=== Processing New Portraits ===');
    for (const key of NEW_PORTRAITS) {
      const rawPath = findRawFile(key);
      if (!rawPath) {
        console.error(`MISSING raw asset: ${key}`);
        failures++;
        continue;
      }
      const outPath = path.join(PORTRAIT_DIR, `${key}.png`);
      runFfmpeg([
        '-i', rawPath,
        '-vf', 'scale=256:256:force_original_aspect_ratio=increase,crop=256:256',
        outPath,
      ]);
      manifest[key] = {
        path: `assets/portraits/${key}.png`,
        width: 256,
        height: 256,
        kind: 'portrait',
      };
      console.log(`OK ${key} -> 256x256`);
    }

    console.log('=== Processing New Chroma-Keyed Sprites ===');
    failures += processSprites(NEW_SPRITES, manifest, prevFlipOverrides, tmpPng, false);
  }

  console.log('=== Processing Base Extra Sprites & Additive VFX (if present in raw/) ===');
  failures += processSprites(BASE_EXTRA_SPRITES, manifest, prevFlipOverrides, tmpPng, true);
  processAdditiveVfx(BASE_EXTRA_VFX, manifest, tmpPng);

  if (fs.existsSync(tmpPng)) fs.unlinkSync(tmpPng);

  for (const [key, entry] of Object.entries(manifest)) {
    const rel = entry.path.replace(/^assets\//, '');
    const full = path.join(ASSETS_DIR, rel);
    if (!fs.existsSync(full)) {
      console.error(`MISSING manifest target for ${key}: ${full}`);
      failures++;
    }
  }

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
  console.log(`Manifest merged to ${MANIFEST_PATH} (${Object.keys(manifest).length} total assets)`);
  if (failures > 0) {
    console.error(`Completed with ${failures} issue(s).`);
    process.exit(1);
  }
}

main();
