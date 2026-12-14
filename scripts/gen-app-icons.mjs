#!/usr/bin/env node
/**
 * Generates the app icons and launch images for the Android, iOS and desktop apps from the
 * same artwork as public/icon.svg (dark rounded tile, violet diamond with amber outline, red
 * core). Uses ImageMagick (`convert`), which draws the shapes directly, so no SVG renderer is
 * needed. Run once after changing the artwork and commit the results:
 *
 *   node scripts/gen-app-icons.mjs
 *
 * Replace the generated files by hand if you get proper artwork from a designer.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TILE = '#120e1c';
const SPLASH_BG = '#09080e';

/**
 * Draw commands for the logo in the icon.svg coordinate space (64×64), mapped to a canvas of
 * `size` px where the 64-unit box covers `box` px centred at (cx, cy).
 */
function logoDraw(box, cx, cy) {
  const s = box / 64;
  const X = (v) => (cx + (v - 32) * s).toFixed(2);
  const Y = (v) => (cy + (v - 32) * s).toFixed(2);
  return [
    '-fill', '#b46bff', '-stroke', '#ffb038', '-strokewidth', (3 * s).toFixed(2),
    '-draw', `polygon ${X(32)},${Y(8)} ${X(48)},${Y(32)} ${X(32)},${Y(56)} ${X(16)},${Y(32)}`,
    '-stroke', 'none', '-fill', '#ff3b56',
    '-draw', `circle ${X(32)},${Y(32)} ${X(39)},${Y(32)}`,
  ];
}

function render(out, size, { bg = 'none', shape = 'square', logoBox = size, canvas = 'none' } = {}) {
  mkdirSync(dirname(out), { recursive: true });
  const c = size / 2;
  const args = ['-size', `${size}x${size}`, `xc:${canvas}`];
  if (shape === 'rounded') args.push('-fill', bg, '-draw', `roundrectangle 0,0 ${size - 1},${size - 1} ${size * 0.1875},${size * 0.1875}`);
  else if (shape === 'circle') args.push('-fill', bg, '-draw', `circle ${c},${c} ${c},0`);
  else if (shape === 'square' && bg !== 'none') args.push('-fill', bg, '-draw', `rectangle 0,0 ${size},${size}`);
  args.push(...logoDraw(logoBox, c, c));
  if (canvas !== 'none') args.push('-alpha', 'off');
  args.push(`PNG32:${out}`);
  if (canvas !== 'none') args[args.length - 1] = `PNG24:${out}`;
  execFileSync('convert', args, { stdio: 'inherit' });
  console.log('wrote', out.replace(ROOT + '/', ''));
}

// Desktop (electron-builder turns this into .ico / .icns)
render(join(ROOT, 'electron/icon.png'), 1024, { bg: TILE, shape: 'rounded', logoBox: 1024 });

// Android launcher icons
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const res = join(ROOT, 'android/app/src/main/res');
for (const [d, m] of Object.entries(densities)) {
  const legacy = Math.round(48 * m);
  render(join(res, `mipmap-${d}/ic_launcher.png`), legacy, { bg: TILE, shape: 'rounded', logoBox: legacy * 0.92 });
  render(join(res, `mipmap-${d}/ic_launcher_round.png`), legacy, { bg: TILE, shape: 'circle', logoBox: legacy * 0.86 });
  // Adaptive icon foreground: 108dp canvas, keep the logo inside the 66dp safe zone
  const fg = Math.round(108 * m);
  render(join(res, `mipmap-${d}/ic_launcher_foreground.png`), fg, { logoBox: fg * (72 / 108) });
}
// Launch screen logo (Android < 12 background, Android 12+ splash icon)
render(join(res, 'drawable-nodpi/splash_logo.png'), 432, { logoBox: 432 * (72 / 108) });
writeFileSync(
  join(res, 'values/ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${TILE.toUpperCase()}</color>\n    <color name="splash_background">${SPLASH_BG.toUpperCase()}</color>\n</resources>\n`,
);

// iOS: App Store icon must be opaque and square (iOS rounds it)
const xc = join(ROOT, 'ios/App/App/Assets.xcassets');
render(join(xc, 'AppIcon.appiconset/AppIcon-512@2x.png'), 1024, { canvas: TILE, logoBox: 1024 * 0.92 });
for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
  render(join(xc, `Splash.imageset/${name}`), 2732, { canvas: SPLASH_BG, logoBox: 520 });
}
