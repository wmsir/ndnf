/**
 * 资源瘦身脚本：把 public/assets 下的 PNG 另存一份 WebP，并去掉 BGM 里内嵌的封面图。
 *
 * - PNG 原文件保留，作为不支持 WebP 的老浏览器的回退资源（只有 WebP 加载失败时才会去下载）。
 * - manifest.json 中为每个图片资源写入 `webp` 字段，运行时优先加载 WebP。
 * - 依赖 ffmpeg（与 process-assets.mjs 相同），需带 libwebp 编码器。
 *
 * 用法：node scripts/optimize-assets.mjs [--skip-audio]
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const ASSETS_DIR = path.join(PUBLIC_DIR, 'assets');
const MANIFEST_PATH = path.join(ASSETS_DIR, 'manifest.json');
const AUDIO_DIR = path.join(ASSETS_DIR, 'audio');
const skipAudio = process.argv.includes('--skip-audio');

function ffmpeg(args) {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    stdio: 'inherit',
  });
}

function kb(bytes) {
  return `${(bytes / 1024).toFixed(0)}KB`;
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
let pngTotal = 0;
let webpTotal = 0;

for (const [key, meta] of Object.entries(manifest)) {
  if (!meta.path || !meta.path.endsWith('.png')) continue;
  const src = path.join(PUBLIC_DIR, meta.path);
  if (!fs.existsSync(src)) {
    console.warn(`[optimize] 缺少资源 ${key}: ${meta.path}`);
    continue;
  }
  const webpRel = meta.path.replace(/\.png$/, '.webp');
  const dst = path.join(PUBLIC_DIR, webpRel);
  const isSprite = meta.kind === 'sprite';
  // 带透明通道的精灵图用稍高质量，避免描边出现色块
  const quality = isSprite ? '84' : '80';
  ffmpeg([
    '-i', src,
    '-c:v', 'libwebp',
    '-quality', quality,
    '-compression_level', '6',
    ...(isSprite ? ['-pix_fmt', 'yuva420p'] : []),
    dst,
  ]);
  const a = fs.statSync(src).size;
  const b = fs.statSync(dst).size;
  pngTotal += a;
  webpTotal += b;
  meta.webp = webpRel;
  console.log(`[optimize] ${key}: ${kb(a)} -> ${kb(b)}`);
}

fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`[optimize] 图片合计 ${kb(pngTotal)} -> ${kb(webpTotal)}`);

if (!skipAudio) {
  for (const file of fs.readdirSync(AUDIO_DIR)) {
    if (!file.endsWith('.mp3')) continue;
    const src = path.join(AUDIO_DIR, file);
    const tmp = path.join(AUDIO_DIR, `${file}.tmp.mp3`);
    const before = fs.statSync(src).size;
    // 去掉内嵌封面图（会让文件大一倍以上），音频流本身已是 128kbps，直接拷贝不重新编码
    ffmpeg(['-i', src, '-map', '0:a', '-map_metadata', '-1', '-c:a', 'copy', tmp]);
    const after = fs.statSync(tmp).size;
    if (after < before * 0.95) {
      fs.renameSync(tmp, src);
      console.log(`[optimize] ${file}: ${kb(before)} -> ${kb(after)}`);
    } else {
      fs.unlinkSync(tmp);
      console.log(`[optimize] ${file}: 无可瘦身内容，跳过`);
    }
  }
}
