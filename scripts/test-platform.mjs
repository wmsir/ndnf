// Tests for the app (Android / iOS / desktop) platform layer and the offline service layer.
// Run: node --experimental-strip-types scripts/test-platform.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MemoryStorage,
  MirroredStorage,
  REV_PREFIX,
  decodeEnvelope,
  encodeEnvelope,
} from '../src/platform/durable-storage.ts';
import { decideBack } from '../src/platform/back-nav.ts';
import { detectRuntime, isMobileApp, isNativeApp } from '../src/platform/runtime.ts';
import { hapticStrength, isSafeExternalUrl } from '../src/platform/platform.ts';
import {
  DEFAULT_DISPLAY_NAME,
  LocalAccountService,
  LocalLeaderboardService,
  createLocalServices,
  offlineSaveSync,
  sanitizeDisplayName,
} from '../src/services/local-services.ts';
import { boardKey, boardOrder } from '../src/services/types.ts';
import { SAVE_STORAGE_KEY } from '../src/data/constants.ts';
import {
  PROFILE_STORAGE_KEY,
  createDefaultSave,
  getPersistentKeys,
  loadSave,
  saveGame,
  setStorageBackend,
} from '../src/systems/meta-save.ts';

/** In-memory native store that records calls and can be told to fail. */
class FakeDurable {
  label = 'fake';
  map = new Map();
  calls = [];
  failGet = false;
  failSet = false;
  async get(key) {
    this.calls.push(['get', key]);
    if (this.failGet) throw new Error('get failed');
    return this.map.has(key) ? this.map.get(key) : null;
  }
  async set(key, value) {
    this.calls.push(['set', key]);
    if (this.failSet) throw new Error('set failed');
    this.map.set(key, value);
  }
  async remove(key) {
    this.calls.push(['remove', key]);
    this.map.delete(key);
  }
}

function testEnvelope() {
  const raw = encodeEnvelope(3, '{"a":1}');
  assert.deepEqual(decodeEnvelope(raw), { r: 3, v: '{"a":1}' });
  // Values written before revisions existed decode as revision 0
  assert.deepEqual(decodeEnvelope('{"a":1}'), { r: 0, v: '{"a":1}' });
  assert.deepEqual(decodeEnvelope('plain'), { r: 0, v: 'plain' });
  assert.equal(decodeEnvelope(null), null);
  console.log('ok envelope');
}

async function testMirrorWrites() {
  const local = new MemoryStorage();
  const durable = new FakeDurable();
  const s = new MirroredStorage(local, durable);
  s.setItem('k', 'one');
  s.setItem('k', 'two');
  assert.equal(s.getItem('k'), 'two', 'reads are synchronous from the local copy');
  await s.flush();
  assert.deepEqual(decodeEnvelope(durable.map.get('k')), { r: 2, v: 'two' }, 'native copy has the newest value and revision');
  assert.equal(local.getItem(REV_PREFIX + 'k'), '2');

  s.removeItem('k');
  await s.flush();
  assert.equal(s.getItem('k'), null);
  assert.equal(durable.map.has('k'), false);
  assert.equal(local.getItem(REV_PREFIX + 'k'), null);

  // A failed native write does not throw into the game, is reported, and later writes still go through
  durable.failSet = true;
  s.setItem('x', '1');
  await s.flush();
  assert.ok(s.getLastError() instanceof Error);
  assert.equal(s.getItem('x'), '1', 'local copy still written');
  durable.failSet = false;
  s.setItem('x', '2');
  await s.flush();
  assert.deepEqual(decodeEnvelope(durable.map.get('x')), { r: 2, v: '2' });
  console.log('ok mirrored writes');
}

async function testHydrate() {
  // 1) WebView data was cleared: the native copy restores the save
  {
    const local = new MemoryStorage();
    const durable = new FakeDurable();
    durable.map.set('save', encodeEnvelope(7, 'native-save'));
    const s = new MirroredStorage(local, durable);
    const report = await s.hydrate(['save', 'missing']);
    assert.deepEqual(report.restored, ['save']);
    assert.equal(local.getItem('save'), 'native-save');
    assert.equal(local.getItem(REV_PREFIX + 'save'), '7');
    // the next write continues from the restored revision
    s.setItem('save', 'next');
    await s.flush();
    assert.equal(decodeEnvelope(durable.map.get('save')).r, 8);
  }
  // 2) First launch of the app on a device that already had a browser save: local is pushed
  {
    const local = new MemoryStorage();
    local.setItem('save', 'browser-save');
    const durable = new FakeDurable();
    const s = new MirroredStorage(local, durable);
    const report = await s.hydrate(['save']);
    assert.deepEqual(report.pushed, ['save']);
    assert.deepEqual(decodeEnvelope(durable.map.get('save')), { r: 1, v: 'browser-save' });
    assert.equal(local.getItem(REV_PREFIX + 'save'), '1');
  }
  // 3) Native copy is newer (local write was lost) -> native wins; older -> local wins
  {
    const local = new MemoryStorage();
    local.setItem('a', 'old-local');
    local.setItem(REV_PREFIX + 'a', '2');
    local.setItem('b', 'new-local');
    local.setItem(REV_PREFIX + 'b', '9');
    const durable = new FakeDurable();
    durable.map.set('a', encodeEnvelope(5, 'newer-native'));
    durable.map.set('b', encodeEnvelope(4, 'older-native'));
    const s = new MirroredStorage(local, durable);
    const report = await s.hydrate(['a', 'b']);
    assert.deepEqual(report.restored, ['a']);
    assert.deepEqual(report.pushed, ['b']);
    assert.equal(local.getItem('a'), 'newer-native');
    assert.deepEqual(decodeEnvelope(durable.map.get('b')), { r: 9, v: 'new-local' });
  }
  // 4) In sync: nothing to do
  {
    const local = new MemoryStorage();
    local.setItem('a', 'v');
    local.setItem(REV_PREFIX + 'a', '3');
    const durable = new FakeDurable();
    durable.map.set('a', encodeEnvelope(3, 'v'));
    const s = new MirroredStorage(local, durable);
    const report = await s.hydrate(['a']);
    assert.deepEqual(report, { restored: [], pushed: [], failed: [] });
    assert.equal(durable.calls.filter((c) => c[0] === 'set').length, 0);
  }
  // 5) Native store unreadable: the game still starts from the local copy
  {
    const local = new MemoryStorage();
    local.setItem('a', 'v');
    const durable = new FakeDurable();
    durable.failGet = true;
    const s = new MirroredStorage(local, durable);
    const report = await s.hydrate(['a']);
    assert.deepEqual(report.failed, ['a']);
    assert.equal(s.getItem('a'), 'v');
  }
  console.log('ok hydrate');
}

async function testSaveRoundTripThroughMirror() {
  // The real save code, writing through the mirror, then a "cleared WebView" restoring it.
  const durable = new FakeDurable();
  const first = new MirroredStorage(new MemoryStorage(), durable);
  setStorageBackend(first);
  try {
    const save = createDefaultSave();
    save.stats.runsStarted = 5;
    save.gold = 1234;
    assert.equal(saveGame(save), true);
    await first.flush();
    assert.ok(durable.map.has(SAVE_STORAGE_KEY), 'save reached the native store');

    const second = new MirroredStorage(new MemoryStorage(), durable);
    const report = await second.hydrate(getPersistentKeys());
    assert.ok(report.restored.includes(SAVE_STORAGE_KEY));
    setStorageBackend(second);
    const loaded = loadSave();
    assert.equal(loaded.stats.runsStarted, 5);
    assert.equal(loaded.gold, 1234);
  } finally {
    setStorageBackend(null);
  }
  assert.ok(getPersistentKeys().includes(PROFILE_STORAGE_KEY));
  console.log('ok save round trip through native mirror');
}

function testBackNavigation() {
  const base = { scene: 'title', paused: false, hasModal: false, hasDismissTarget: false, canExit: true };
  assert.equal(decideBack({ ...base, hasModal: true, hasDismissTarget: true }), 'dismiss');
  assert.equal(decideBack({ ...base, hasModal: true, hasDismissTarget: false }), 'ignore', 'required choices are not dismissed');
  assert.equal(decideBack({ ...base, scene: 'combat' }), 'pause');
  assert.equal(decideBack({ ...base, scene: 'combat', paused: true }), 'ignore');
  assert.equal(decideBack({ ...base, scene: 'combat', paused: true, hasModal: true, hasDismissTarget: true }), 'dismiss', 'back on the pause menu resumes');
  assert.equal(decideBack({ ...base, scene: 'hub' }), 'to-title');
  assert.equal(decideBack({ ...base, scene: 'title' }), 'exit-prompt');
  assert.equal(decideBack({ ...base, scene: 'map' }), 'exit-prompt');
  assert.equal(decideBack({ ...base, scene: 'title', canExit: false }), 'ignore', 'iOS has no exit');
  console.log('ok back navigation');
}

function testRuntime() {
  assert.equal(detectRuntime({}), 'web');
  assert.equal(detectRuntime({ Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' } }), 'web');
  assert.equal(detectRuntime({ Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' } }), 'android');
  assert.equal(detectRuntime({ Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' } }), 'ios');
  assert.equal(detectRuntime({ abyssDesktop: { isFullscreen: () => false } }), 'desktop');
  assert.equal(detectRuntime({ abyssDesktop: {} }), 'web', 'a half-defined bridge is ignored');
  assert.equal(detectRuntime({ Capacitor: { isNativePlatform: () => { throw new Error('x'); } } }), 'web');
  assert.equal(isNativeApp('web'), false);
  assert.equal(isNativeApp('desktop'), true);
  assert.equal(isMobileApp('desktop'), false);
  assert.equal(isMobileApp('ios'), true);
  console.log('ok runtime detection');
}

function testPlatformHelpers() {
  assert.equal(isSafeExternalUrl('https://fwpt.cn/ndnf/'), true);
  assert.equal(isSafeExternalUrl('http://fwpt.cn/'), false);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('file:///etc/passwd'), false);
  assert.equal(isSafeExternalUrl('not a url'), false);
  assert.equal(hapticStrength(10), 'LIGHT');
  assert.equal(hapticStrength(30), 'MEDIUM');
  assert.equal(hapticStrength(80), 'HEAVY');
  assert.equal(hapticStrength([20, 40, 20]), 'HEAVY');
  console.log('ok platform helpers');
}

async function testLocalServices() {
  assert.equal(sanitizeDisplayName('  <b>勇者</b>  '), 'b勇者/b');
  assert.equal(sanitizeDisplayName('一二三四五六七八九十十一十二十三'), '一二三四五六七八九十十一');
  assert.equal(sanitizeDisplayName(' \u0000 '), DEFAULT_DISPLAY_NAME);

  const storage = new MemoryStorage();
  const a = new LocalAccountService(storage, () => new Date('2026-12-14T00:00:00Z'));
  const p = a.getProfile();
  assert.equal(p.kind, 'guest');
  assert.equal(p.displayName, DEFAULT_DISPLAY_NAME);
  assert.ok(p.playerId.length >= 16);
  a.setDisplayName('夜行者');
  const again = new LocalAccountService(storage);
  assert.equal(again.getProfile().playerId, p.playerId, 'player id survives restarts');
  assert.equal(again.getProfile().displayName, '夜行者');
  storage.setItem(PROFILE_STORAGE_KEY, '{broken');
  assert.notEqual(new LocalAccountService(storage).getProfile().playerId, p.playerId, 'a broken profile is replaced');

  const save = createDefaultSave();
  save.weekly.records['2026-W50'] = [
    { seconds: 320, classId: 'blademaster', date: '2026-12-10' },
    { seconds: 290, classId: 'blademaster', date: '2026-12-11' },
  ];
  save.records.bossRushBest.blademaster = 410;
  save.stats.endlessBestDepth = 12;
  const lb = new LocalLeaderboardService(() => save, a);
  const weekly = await lb.top({ kind: 'weekly', week: '2026-W50' });
  assert.deepEqual(weekly.map((e) => e.value), [290, 320], 'times sort fastest first');
  assert.ok(weekly.every((e) => e.isSelf && e.displayName === '夜行者'));
  assert.deepEqual((await lb.top({ kind: 'weekly', week: '2026-W50' }, 1)).length, 1);
  assert.equal((await lb.top({ kind: 'boss_rush', classId: 'blademaster' }))[0].value, 410);
  assert.deepEqual(await lb.top({ kind: 'time_trial', classId: 'blademaster' }), []);
  assert.equal((await lb.top({ kind: 'endless_depth' }))[0].value, 12);
  assert.equal(boardOrder({ kind: 'endless_depth' }), 'desc');
  assert.equal(boardOrder({ kind: 'time_trial', classId: 'blademaster' }), 'asc');
  assert.equal(boardKey({ kind: 'boss_rush', classId: 'blademaster' }), 'boss_rush:blademaster');

  const sync = await offlineSaveSync.push(save);
  assert.equal(sync.ok, false);
  assert.equal(offlineSaveSync.available, false);

  const services = createLocalServices(new MemoryStorage(), () => save);
  assert.equal(services.mode, 'offline');
  assert.equal(services.leaderboard.scope, 'device');
  assert.equal(typeof services.redeem.isEnabled(), 'boolean');
  console.log('ok local services');
}

function testAndroidReleasePipelineConfig() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.ok(pkg.scripts['android:keystore'], 'package.json defines android:keystore');
  assert.ok(pkg.scripts['android:release'], 'package.json defines android:release');
  assert.ok(pkg.scripts['android:all'], 'package.json defines android:all');

  const gradle = fs.readFileSync(path.join(root, 'android/app/build.gradle'), 'utf8');
  assert.ok(gradle.includes('ANDROID_KEYSTORE_PATH'), 'build.gradle supports CI env signing');
  assert.ok(gradle.includes('debuggable false'), 'release buildType enforces debuggable false');
  assert.ok(gradle.includes('minifyEnabled true'), 'release buildType enables R8 minification');

  const androidGitignore = fs.readFileSync(path.join(root, 'android/.gitignore'), 'utf8');
  assert.ok(androidGitignore.includes('keystore.properties'), 'android/.gitignore protects keystore.properties');
  assert.ok(androidGitignore.includes('*.p12'), 'android/.gitignore protects .p12 keystores');

  const proguard = fs.readFileSync(path.join(root, 'android/app/proguard-rules.pro'), 'utf8');
  assert.ok(proguard.includes('com.getcapacitor'), 'proguard keeps Capacitor runtime');
  assert.ok(proguard.includes('cn.fwpt.abyss'), 'proguard keeps MainActivity package');

  const workflow = fs.readFileSync(path.join(root, '.github/workflows/clients.yml'), 'utf8');
  assert.ok(workflow.includes('assembleRelease bundleRelease'), 'CI workflow builds non-debug APK & AAB');
  assert.ok(workflow.includes('apksigner'), 'CI workflow verifies signed release APK');

  // Version & installer label consistency across web, desktop, Android and iOS
  const lockPkg = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  assert.equal(lockPkg.version, pkg.version, 'package-lock.json version matches package.json');
  assert.ok(gradle.includes('install_app_label'), 'Android build.gradle embeds visible version label for installer');
  const manifest = fs.readFileSync(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  assert.ok(manifest.includes('@string/install_app_label'), 'AndroidManifest uses versioned installer label');
  const pbx = fs.readFileSync(path.join(root, 'ios/App/App.xcodeproj/project.pbxproj'), 'utf8');
  assert.ok(pbx.includes(`MARKETING_VERSION = ${pkg.version};`), 'iOS MARKETING_VERSION matches package.json');
  assert.ok(pkg.build?.nsis?.uninstallDisplayName?.includes('${version}'), 'Windows NSIS uninstallDisplayName includes version');
  assert.ok(pkg.build?.dmg?.title?.includes('${version}'), 'macOS DMG title includes version');
  console.log('ok android release pipeline & version consistency config');
}

testEnvelope();
await testMirrorWrites();
await testHydrate();
await testSaveRoundTripThroughMirror();
testBackNavigation();
testRuntime();
testPlatformHelpers();
await testLocalServices();
testAndroidReleasePipelineConfig();
console.log('platform tests passed');
