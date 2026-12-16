#!/usr/bin/env node
/**
 * Cross-platform Android packager for debug APK + non-debug release APK/AAB.
 * Usage:
 *   node scripts/build-android.mjs [debug|release|all]
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = pkg.version || '1.1.1';
const mode = (process.argv[2] || 'release').toLowerCase();

if (!['debug', 'release', 'all'].includes(mode)) {
  console.error(`[build-android] Invalid mode "${mode}". Expected debug | release | all.`);
  process.exit(1);
}

const androidDir = path.join(ROOT, 'android');
const gradleCmd = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function runStep(cmd, args, cwd = ROOT) {
  const res = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

function collectFirstMatch(dir, candidates) {
  if (!fs.existsSync(dir)) return null;
  for (const name of candidates) {
    const p = path.join(dir, name);
    if (fs.existsSync(p)) return p;
  }
  const entries = fs.readdirSync(dir).filter((f) => candidates.some((c) => f.endsWith(path.extname(c))));
  return entries.length > 0 ? path.join(dir, entries[0]) : null;
}

runStep(npmCmd, ['run', 'cap:sync'], ROOT);

const gradleTasks = ['--no-daemon'];
if (mode === 'debug' || mode === 'all') gradleTasks.push('assembleDebug');
if (mode === 'release' || mode === 'all') gradleTasks.push('assembleRelease', 'bundleRelease');

runStep(gradleCmd, gradleTasks, androidDir);

const outDir = path.join(ROOT, 'release', `v${VERSION}`, 'android');
fs.mkdirSync(outDir, { recursive: true });
const copied = [];

if (mode === 'debug' || mode === 'all') {
  const dbgApk = collectFirstMatch(path.join(androidDir, 'app/build/outputs/apk/debug'), ['app-debug.apk']);
  if (dbgApk) {
    const dest = path.join(outDir, `AbyssCovenant-${VERSION}-android-debug.apk`);
    fs.copyFileSync(dbgApk, dest);
    copied.push(dest);
  }
}

if (mode === 'release' || mode === 'all') {
  const relApkDir = path.join(androidDir, 'app/build/outputs/apk/release');
  const signedApk = collectFirstMatch(relApkDir, ['app-release.apk']);
  const unsignedApk = collectFirstMatch(relApkDir, ['app-release-unsigned.apk']);
  const apkSrc = signedApk || unsignedApk;
  if (apkSrc) {
    const suffix = apkSrc.endsWith('unsigned.apk') ? 'android-release-unsigned.apk' : 'android-release.apk';
    const dest = path.join(outDir, `AbyssCovenant-${VERSION}-${suffix}`);
    fs.copyFileSync(apkSrc, dest);
    copied.push(dest);
  }

  const relAabDir = path.join(androidDir, 'app/build/outputs/bundle/release');
  const aabSrc = collectFirstMatch(relAabDir, ['app-release.aab']);
  if (aabSrc) {
    const isSigned = Boolean(signedApk);
    const suffix = isSigned ? 'android-release.aab' : 'android-release-unsigned.aab';
    const dest = path.join(outDir, `AbyssCovenant-${VERSION}-${suffix}`);
    fs.copyFileSync(aabSrc, dest);
    copied.push(dest);
  }
}

console.log('[build-android] Artifacts staged:');
for (const file of copied) {
  const sizeMb = (fs.statSync(file).size / (1024 * 1024)).toFixed(2);
  console.log(`  - ${file} (${sizeMb} MB)`);
}
