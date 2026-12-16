#!/usr/bin/env node
/**
 * Plays the desktop app automatically and checks it works: title → camp → star map → combat
 * with keyboard and mouse, pause, fullscreen; a phone-sized touch run; and a save restore after
 * the WebView data is wiped. Screenshots and reports go to the output folder.
 *
 *   npm run build && npm run smoke:desktop                 # runs the unpackaged app (electron .)
 *   node scripts/run-desktop-smoke.mjs --app release/linux-unpacked/AbyssCovenant   # a packaged build
 *   node scripts/run-desktop-smoke.mjs --out smoke-output --modes desktop,restore
 *
 * On Linux without a display it wraps itself in xvfb-run.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

if (process.platform === 'linux' && !process.env.DISPLAY && !process.env.ABYSS_SMOKE_NO_XVFB) {
  const r = spawnSync('xvfb-run', ['-a', '-s', '-screen 0 1920x1080x24', process.execPath, ...process.argv.slice(1)], {
    stdio: 'inherit',
    env: { ...process.env, ABYSS_SMOKE_NO_XVFB: '1' },
  });
  if (r.error) {
    console.error('xvfb-run is needed to run the smoke test without a display:', r.error.message);
    process.exit(1);
  }
  process.exit(r.status ?? 1);
}

const outDir = resolve(opt('out', join(ROOT, 'smoke-output')));
const modes = opt('modes', 'desktop,mobile,restore').split(',');
const packaged = opt('app', '');
const require = createRequire(import.meta.url);
const [command, baseArgs] = packaged ? [resolve(packaged), []] : [require('electron'), [ROOT]];
if (!packaged && !existsSync(join(ROOT, 'dist/index.html'))) {
  console.error('dist/ is missing: run `npm run build` first');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });
const userData = mkdtempSync(join(tmpdir(), 'abyss-smoke-'));

let failed = false;
for (const mode of modes) {
  const extra = process.platform === 'linux' ? ['--no-sandbox', '--disable-gpu-sandbox'] : [];
  console.log(`\n== ${mode} ==`);
  const r = spawnSync(command, [...baseArgs, ...extra], {
    stdio: 'inherit',
    timeout: 180_000,
    env: {
      ...process.env,
      ABYSS_SMOKE: outDir,
      ABYSS_SMOKE_MODE: mode,
      // restore reuses the save files the desktop run wrote; other modes get isolated profiles
      ABYSS_USER_DATA: mode === 'desktop' || mode === 'restore' ? userData : `${userData}-${mode}`,
      ELECTRON_ENABLE_LOGGING: '1',
    },
  });
  const reportFile = join(outDir, `${mode}-report.json`);
  const report = existsSync(reportFile) ? JSON.parse(readFileSync(reportFile, 'utf8')) : null;
  const ok = r.status === 0 && report?.ok === true;
  console.log(`${mode}: ${ok ? 'PASS' : 'FAIL'}${report?.failures?.length ? ' — ' + report.failures.join('; ') : ''}`);
  if (!ok) failed = true;
}
console.log(`\nscreenshots and reports: ${outDir}`);
process.exit(failed ? 1 : 0);
