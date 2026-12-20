#!/usr/bin/env node
// Single source of truth for the app version: package.json `version`.
//
//   node scripts/sync-version.mjs            rewrite every derived file so it matches package.json
//   node scripts/sync-version.mjs --check    exit 1 naming each drifted file (used by npm test + CI)
//   node scripts/sync-version.mjs --set 3.1.0   set package.json, then sync everything
//
// Derived targets (hand-editing these is what caused version drift in v1.2.x / v2.0 / v3.0):
//   package-lock.json                       "version" (top level + packages[""])
//   src/data/constants.ts                   APP_VERSION fallback literal (node tests / non-Vite runs)
//   index.html                              <title> "... vX.Y.Z"
//   android/app/build.gradle                `pkgJson.version ?: 'X.Y.Z'` fallback (versionCode formula is verified)
//   ios/App/App.xcodeproj/project.pbxproj   MARKETING_VERSION + CURRENT_PROJECT_VERSION (= major*10000+minor*100+patch)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
const FIX_CMD = 'node scripts/sync-version.mjs';

export function defaultRoot() {
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
}

export function parseVersion(version) {
  const m = SEMVER.exec(String(version ?? '').trim());
  if (!m) throw new Error(`package.json version "${version}" is not plain MAJOR.MINOR.PATCH`);
  const [major, minor, patch] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return { version: `${major}.${minor}.${patch}`, major, minor, patch, code: major * 10000 + minor * 100 + patch };
}

function read(root, rel) {
  const full = path.join(root, rel);
  return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : null;
}

/**
 * Each target maps one file to `{ pattern, replace, expect }` edits. `edits(version, code)` returns
 * `[{ label, re, to }]`; every `re` must match at least once or the file is reported as "unrecognised"
 * (so a refactor that removes the literal cannot silently disable the guard).
 */
export const TARGETS = [
  {
    file: 'package-lock.json',
    edits: (v) => [
      { label: 'lockfile "version" (top level)', re: /^(\{\s*"name":\s*"[^"]+",\s*"version":\s*")\d+\.\d+\.\d+(")/, to: `$1${v}$2` },
      { label: 'lockfile packages[""].version', re: /("packages":\s*\{\s*"":\s*\{\s*"name":\s*"[^"]+",\s*"version":\s*")\d+\.\d+\.\d+(")/, to: `$1${v}$2` },
    ],
  },
  {
    file: 'src/data/constants.ts',
    edits: (v) => [
      { label: 'APP_VERSION fallback literal', re: /(__APP_VERSION__\.length > 0 \? __APP_VERSION__ : ')\d+\.\d+\.\d+(')/, to: `$1${v}$2` },
    ],
  },
  {
    file: 'index.html',
    edits: (v) => [{ label: '<title> version', re: /(<title>[^<]*?\sv)\d+\.\d+\.\d+(<\/title>)/, to: `$1${v}$2` }],
  },
  {
    file: 'android/app/build.gradle',
    edits: (v) => [
      { label: "appVersionName fallback literal", re: /(pkgJson\.version \?: ')\d+\.\d+\.\d+(')/, to: `$1${v}$2` },
    ],
    // The derived versionCode formula must stay major*10000+minor*100+patch (x1000 build sequence).
    mustContain: [/verMajor \* 10000 \+ verMinor \* 100 \+ verPatch/],
  },
  {
    file: 'ios/App/App.xcodeproj/project.pbxproj',
    edits: (v, code) => [
      { label: 'MARKETING_VERSION', re: /(MARKETING_VERSION = )\d+\.\d+\.\d+(;)/g, to: `$1${v}$2` },
      { label: 'CURRENT_PROJECT_VERSION', re: /(CURRENT_PROJECT_VERSION = )\d+(;)/g, to: `$1${code}$2` },
    ],
  },
];

function applyEdits(text, edits) {
  let out = text;
  const unrecognised = [];
  for (const e of edits) {
    if (!e.re.test(out)) {
      unrecognised.push(e.label);
      continue;
    }
    e.re.lastIndex = 0;
    out = out.replace(e.re, e.to);
  }
  return { out, unrecognised };
}

/**
 * Compares every derived file with package.json. Pure (no writes unless `write: true`).
 * Returns `{ version, code, problems: [{ file, problem }] }`.
 */
export function syncVersion({ root = defaultRoot(), write = false, targets = TARGETS } = {}) {
  const pkgText = read(root, 'package.json');
  if (pkgText === null) throw new Error(`package.json not found under ${root}`);
  const pkg = JSON.parse(pkgText);
  const { version, code } = parseVersion(pkg.version);
  const problems = [];

  for (const t of targets) {
    const text = read(root, t.file);
    if (text === null) {
      problems.push({ file: t.file, problem: 'file is missing' });
      continue;
    }
    const { out, unrecognised } = applyEdits(text, t.edits(version, code));
    for (const label of unrecognised) {
      problems.push({ file: t.file, problem: `cannot find ${label} (format changed? update TARGETS in scripts/sync-version.mjs)` });
    }
    for (const re of t.mustContain ?? []) {
      if (!re.test(text)) problems.push({ file: t.file, problem: `expected ${re} (versionCode formula changed)` });
    }
    if (out !== text) {
      if (write) fs.writeFileSync(path.join(root, t.file), out);
      else problems.push({ file: t.file, problem: `drifted from package.json ${version} (iOS build ${code})` });
    }
  }
  return { version, code, problems };
}

function main(argv) {
  const root = defaultRoot();
  const setIdx = argv.indexOf('--set');
  if (setIdx >= 0) {
    const next = parseVersion(argv[setIdx + 1]);
    const pkgPath = path.join(root, 'package.json');
    const text = fs.readFileSync(pkgPath, 'utf8');
    fs.writeFileSync(pkgPath, text.replace(/("version":\s*")\d+\.\d+\.\d+(")/, `$1${next.version}$2`));
  }
  const check = argv.includes('--check');
  const res = syncVersion({ root, write: !check });
  if (check) {
    if (res.problems.length > 0) {
      console.error(`[sync-version] ${res.problems.length} file(s) disagree with package.json ${res.version}:`);
      for (const p of res.problems) console.error(`  - ${p.file}: ${p.problem}`);
      console.error(`Fix: ${FIX_CMD}   (package.json is the only place you edit a version; or: ${FIX_CMD} --set X.Y.Z)`);
      process.exit(1);
    }
    console.log(`[sync-version] OK: ${res.version} (iOS build ${res.code}) consistent across ${TARGETS.length} derived files`);
    return;
  }
  if (res.problems.length > 0) {
    console.error('[sync-version] could not update:');
    for (const p of res.problems) console.error(`  - ${p.file}: ${p.problem}`);
    process.exit(1);
  }
  console.log(`[sync-version] synced ${TARGETS.length} files to ${res.version} (iOS build ${res.code})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2));
}
