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
import {
  LOCALE_STORAGE_KEY,
  getI18nDictionary,
  getI18nKeys,
  getLocale,
  initLocale,
  onLocaleChange,
  setI18nStorage,
  setLocale,
  t,
} from '../src/platform/i18n.ts';
import {
  TELEMETRY_FLUSH_DEBOUNCE_MS,
  TELEMETRY_MAX_EVENTS,
  TELEMETRY_STORAGE_KEY,
  clearTelemetry,
  configureTelemetry,
  exportTelemetryJson,
  flushTelemetry,
  getTelemetryEvents,
  getTelemetrySummary,
  setTelemetryStorage,
  telemetry,
  trackTelemetry,
} from '../src/platform/telemetry.ts';
import {
  ACCESSIBILITY_STORAGE_KEY,
  AccessibilityStore,
  DEFAULT_ACCESSIBILITY,
  normalizeAccessibilityConfig,
} from '../src/platform/accessibility.ts';
import {
  BATTLEPASS_SLOT_BASE_KEY,
  SlotAwareStorage,
  copySaveSlot,
  deleteSaveSlot,
  getAllCommercialPersistentKeys,
  slotBattlePassKey,
  slotStorageKey,
} from '../src/platform/save-slots.ts';
import { resolveDemoStoreUrl } from '../src/ui/demo-ui.ts';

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
  assert.ok(gradle.includes('installAppLabel'), 'Android build.gradle embeds visible version label for installer');
  const manifest = fs.readFileSync(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  assert.ok(manifest.includes('${installAppLabel}'), 'AndroidManifest uses versioned installer label');
  const pbx = fs.readFileSync(path.join(root, 'ios/App/App.xcodeproj/project.pbxproj'), 'utf8');
  assert.ok(pbx.includes(`MARKETING_VERSION = ${pkg.version};`), 'iOS MARKETING_VERSION matches package.json');
  assert.ok(pkg.build?.nsis?.uninstallDisplayName?.includes('${version}'), 'Windows NSIS uninstallDisplayName includes version');
  assert.ok(pkg.build?.dmg?.title?.includes('${version}'), 'macOS DMG title includes version');
  console.log('ok android release pipeline & version consistency config');
}

function testI18n() {
  const storage = new MemoryStorage();
  setI18nStorage(storage);
  try {
    assert.equal(LOCALE_STORAGE_KEY, 'abyss_covenant_v1:locale');
    assert.equal(initLocale(storage), 'zh-CN', 'defaults to zh-CN when storage is empty');
    assert.equal(getLocale(), 'zh-CN');
    assert.equal(t('app.title'), '深渊契约：破晓回响');
    assert.equal(t('title.stats', { clears: 4, depth: 18 }), '已通关 4 次 · 无尽最高 18 层');

    const observed = [];
    const unsub = onLocaleChange((loc) => observed.push(loc));
    assert.equal(setLocale('en-US'), 'en-US');
    assert.equal(storage.getItem(LOCALE_STORAGE_KEY), 'en-US');
    assert.deepEqual(observed, ['en-US']);

    // Spot-check required natural English game copy
    assert.equal(t('app.title'), 'Abyss Covenant: Echoes of Dawn');
    assert.ok(t('hub.nav.expedition').includes('Expedition'));
    assert.ok(t('hub.nav.battlepass').includes('Dawn Pass'));
    assert.ok(t('hub.nav.forge').includes('Blacksmith'));
    assert.ok(t('hub.nav.camp').includes('Camp'));
    assert.ok(t('hub.nav.chronicle').includes('Chronicle'));
    assert.ok(t('hub.nav.wardrobe').includes('Wardrobe'));
    assert.equal(t('title.stats', { clears: 4, depth: 18 }), '4 Clears · Endless Depth 18');

    // Safe fallback for missing key & missing interpolation parameter
    assert.equal(t('nonexistent.i18n.key'), 'nonexistent.i18n.key');
    assert.equal(t('title.stats', { clears: 2 }), '2 Clears · Endless Depth {depth}');

    // Invalid locale is ignored
    assert.equal(setLocale('fr-FR'), 'en-US');

    // Persistence round-trip + unsubscribe behavior
    unsub();
    assert.equal(initLocale(storage), 'en-US');
    setLocale('zh-CN');
    assert.deepEqual(observed, ['en-US'], 'unsubscribed listener does not fire again');

    // Full key parity between zh-CN and en-US dictionaries
    const zh = getI18nDictionary('zh-CN');
    const en = getI18nDictionary('en-US');
    const zhKeys = getI18nKeys();
    const enKeys = Object.keys(en);
    assert.ok(zhKeys.length >= 90, 'dictionary covers core UI surfaces');
    assert.deepEqual([...enKeys].sort(), [...zhKeys].sort(), 'en-US and zh-CN have identical key sets');
    for (const k of zhKeys) {
      assert.ok(zh[k].trim().length > 0, `zh-CN key ${k} is non-empty`);
      assert.ok(en[k].trim().length > 0, `en-US key ${k} is non-empty`);
    }
  } finally {
    setLocale('zh-CN');
    setI18nStorage(null);
  }
  console.log('ok i18n bilingual localization & parity');
}

function testTelemetry() {
  const storage = new MemoryStorage();
  const sent = [];
  let fakeNow = Date.UTC(2026, 11, 19, 12, 0, 0);
  configureTelemetry({
    storage,
    endpoint: null,
    transport: (ep, ev) => sent.push([ep, ev.event]),
    now: () => (fakeNow += 1000),
  });

  try {
    assert.equal(TELEMETRY_STORAGE_KEY, 'abyss_covenant_v1:telemetry');
    clearTelemetry(storage);

    // Track full commercial funnel with NO endpoint configured (zero network leak)
    telemetry.track('session_start', { runtime: 'desktop', locale: 'zh-CN' });
    telemetry.track('run_start', { classId: 'blademaster', difficultyId: 'normal' });
    telemetry.track('room_clear', { act: 1, layer: 0 });
    telemetry.track('boss_kill', { act: 1, bossId: 'boss_tau' });
    telemetry.track('run_end', { classId: 'blademaster', victory: true, durationSec: 120 });
    telemetry.track('run_start', { classId: 'blademaster', difficultyId: 'expert' });
    telemetry.track('run_end', { classId: 'blademaster', victory: false, durationSec: 180 });
    telemetry.track('run_start', { classId: 'berserker', difficultyId: 'normal' });
    telemetry.track('run_end', { classId: 'berserker', victory: true, durationSec: 150 });
    telemetry.track('bounty_claim', { bountyId: 'b1' });
    telemetry.track('battlepass_claim', { tier: 1, track: 'free' });
    telemetry.track('battlepass_claim', { tier: 2, track: 'all', claimedCount: 2 });
    telemetry.track('store_view', { tab: 'wardrobe' });
    telemetry.track('store_view', { tab: 'battlepass' });
    telemetry.track('cosmetic_equip', { cosmeticKind: 'trail', cosmeticId: 'trail_meteor' });
    telemetry.track('demo_complete', { classId: 'blademaster', act: 1, demoMode: true });
    telemetry.track('demo_cta_click', { classId: 'blademaster', ctaTarget: 'store_url', demoMode: true });
    telemetry.track('iap_intent', { productId: 'battlepass_premium' });

    assert.equal(sent.length, 0, 'zero outbound network calls when endpoint is unset');

    const summary = getTelemetrySummary(storage);
    assert.equal(summary.totalSessions, 1);
    assert.equal(summary.totalRuns, 3);
    assert.equal(summary.runsCleared, 2);
    assert.equal(summary.clearRatePct, 66.7);
    assert.equal(summary.avgRunDurationSec, 150);
    assert.equal(summary.favoriteClass, 'blademaster');
    assert.equal(summary.bountiesClaimed, 1);
    assert.equal(summary.battlePassClaims, 3);
    assert.equal(summary.storeViews, 2);
    assert.equal(summary.cosmeticsEquipped, 1);
    assert.equal(summary.demoCompletions, 1);
    assert.equal(summary.demoCtaClicks, 1);
    assert.equal(summary.demoConversionPct, 100);
    assert.equal(summary.iapIntents, 1);
    assert.equal(summary.endpointConfigured, false);
    assert.ok(summary.recentEvents.length > 0 && summary.recentEvents.length <= 20);

    // JSON export validity
    const exported = JSON.parse(exportTelemetryJson(storage));
    assert.equal(exported.schema, 'abyss-covenant-telemetry-v1');
    assert.equal(exported.summary.totalRuns, 3);
    assert.ok(Array.isArray(exported.events) && exported.events.length === 18);

    // Ring buffer eviction at TELEMETRY_MAX_EVENTS (250) while preserving lifetime KPIs
    for (let i = 0; i < 270; i += 1) {
      trackTelemetry('room_clear', { act: 1, layer: i % 5 });
    }
    const buffered = getTelemetryEvents(storage);
    assert.equal(buffered.length, TELEMETRY_MAX_EVENTS, 'ring buffer strictly caps at 250 events');
    const afterBurst = getTelemetrySummary(storage);
    assert.equal(afterBurst.totalSessions, 1, 'lifetime session counter survives ring buffer rollover');
    assert.equal(afterBurst.roomsCleared, 271);

    // Explicit endpoint activates optional transport and isolates transport failures
    configureTelemetry({
      endpoint: 'https://telemetry.example.com/v1/events',
      transport: (ep, ev) => {
        sent.push([ep, ev.event]);
        if (ev.event === 'iap_intent') throw new Error('network down');
      },
    });
    trackTelemetry('store_view', { tab: 'store' });
    trackTelemetry('iap_intent', { productId: 'supporter_pack' });
    assert.deepEqual(sent, [
      ['https://telemetry.example.com/v1/events', 'store_view'],
      ['https://telemetry.example.com/v1/events', 'iap_intent'],
    ]);

    // Clearing telemetry wipes both storage and KPI summary
    clearTelemetry(storage);
    const cleared = getTelemetrySummary(storage);
    assert.equal(cleared.totalSessions, 0);
    assert.equal(cleared.totalRuns, 0);
    assert.equal(cleared.totalEventsBuffered, 0);
  } finally {
    configureTelemetry({ storage: null, endpoint: null, transport: null });
  }
  console.log('ok telemetry funnel KPIs, ring buffer & optional transport');
}

function testCommercialPersistentKeysAndSlots() {
  const keys = getAllCommercialPersistentKeys();
  assert.equal(BATTLEPASS_SLOT_BASE_KEY, 'abyss_covenant_v1:battlepass');
  assert.ok(keys.includes(LOCALE_STORAGE_KEY), 'persistent keys include locale');
  assert.ok(keys.includes(TELEMETRY_STORAGE_KEY), 'persistent keys include telemetry');
  assert.ok(keys.includes('abyss_covenant_v1:battlepass'), 'persistent keys include slot 1 battlepass');
  assert.ok(keys.includes(slotBattlePassKey(2)), 'persistent keys include slot 2 battlepass');
  assert.ok(keys.includes(slotBattlePassKey(3)), 'persistent keys include slot 3 battlepass');

  const backing = new MemoryStorage();
  const slotted = new SlotAwareStorage(backing, 1);
  slotted.setItem(SAVE_STORAGE_KEY, JSON.stringify({ gold: 500 }));
  slotted.setItem(BATTLEPASS_SLOT_BASE_KEY, '{"xp":400}');
  slotted.setItem(LOCALE_STORAGE_KEY, 'en-US');
  slotted.setItem(TELEMETRY_STORAGE_KEY, '{"version":1,"events":[]}');

  slotted.switchSlot(2);
  assert.equal(slotted.getItem(BATTLEPASS_SLOT_BASE_KEY), null, 'slot 2 has independent battlepass storage');
  assert.equal(slotted.getItem(LOCALE_STORAGE_KEY), 'en-US', 'locale stays global across slots');
  assert.equal(slotted.getItem(TELEMETRY_STORAGE_KEY), '{"version":1,"events":[]}', 'telemetry stays global across slots');

  slotted.setItem(BATTLEPASS_SLOT_BASE_KEY, '{"xp":950}');
  assert.equal(backing.getItem(slotBattlePassKey(1)), '{"xp":400}');
  assert.equal(backing.getItem(slotBattlePassKey(2)), '{"xp":950}');

  // Copy slot 1 -> slot 3 preserves battlepass progress
  assert.equal(copySaveSlot(backing, 1, 3), true);
  assert.equal(backing.getItem(slotBattlePassKey(3)), '{"xp":400}');
  assert.equal(backing.getItem(slotStorageKey(3)), JSON.stringify({ gold: 500 }));

  // Delete slot 3 clears slot 3 battlepass without affecting slot 1
  deleteSaveSlot(backing, 3);
  assert.equal(backing.getItem(slotBattlePassKey(3)), null);
  assert.equal(backing.getItem(slotBattlePassKey(1)), '{"xp":400}');

  // Demo store URL sanitizer
  assert.equal(resolveDemoStoreUrl('https://store.steampowered.com/app/123456'), 'https://store.steampowered.com/app/123456');
  assert.equal(resolveDemoStoreUrl('javascript:alert(1)'), '');
  console.log('ok commercial persistent keys, per-slot battlepass & demo URL validation');
}

async function testTelemetryDebouncedPersistence() {
  class CountingStorage extends MemoryStorage {
    writes = 0;
    setItem(key, value) {
      this.writes += 1;
      super.setItem(key, value);
    }
  }

  const storage = new CountingStorage();
  let fakeNow = Date.UTC(2026, 11, 19, 13, 0, 0);
  assert.equal(TELEMETRY_FLUSH_DEBOUNCE_MS, 1500);
  configureTelemetry({
    storage,
    endpoint: null,
    transport: null,
    debounceMs: TELEMETRY_FLUSH_DEBOUNCE_MS,
    now: () => (fakeNow += 100),
  });

  try {
    // 1) Burst of 12 combat events: 0 synchronous storage writes, yet 100% synchronous memory reads
    for (let i = 0; i < 10; i += 1) {
      telemetry.track('room_clear', { act: 1, layer: i % 5 });
    }
    telemetry.track('boss_kill', { act: 1, bossId: 'boss_tau' });
    telemetry.track('run_end', { classId: 'warden', victory: true, durationSec: 95 });

    assert.equal(storage.writes, 0, 'debounced telemetry avoids synchronous storage writes on hot path');
    const liveSummary = getTelemetrySummary(storage);
    assert.equal(liveSummary.roomsCleared, 10);
    assert.equal(liveSummary.bossKills, 1);
    assert.equal(liveSummary.runsCleared, 1);
    assert.equal(liveSummary.favoriteClass, 'warden');
    assert.equal(getTelemetryEvents(storage).length, 12);
    const liveExport = JSON.parse(exportTelemetryJson(storage));
    assert.equal(liveExport.events.length, 12);

    // 2) Explicit flushTelemetry() coalesces all 12 events into a single JSON write
    assert.equal(flushTelemetry(), true, 'flushTelemetry writes pending dirty batch');
    assert.equal(storage.writes, 1, 'entire burst persisted in a single storage.setItem call');
    assert.equal(flushTelemetry(), false, 'subsequent flush is a no-op when clean');

    // 3) Reload from storage confirms flushed data survives cold restart
    setTelemetryStorage(storage);
    const reloaded = getTelemetrySummary(storage);
    assert.equal(reloaded.roomsCleared, 10);
    assert.equal(reloaded.bossKills, 1);
    assert.equal(reloaded.totalEventsBuffered, 12);

    // 4) Automatic debounced timer flushes cleanly when window elapses
    configureTelemetry({ storage, debounceMs: 25 });
    telemetry.track('store_view', { tab: 'wardrobe' });
    assert.equal(storage.writes, 1, 'not yet flushed before timer fires');
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(storage.writes, 2, 'debounced timer persisted pending batch automatically');
    assert.equal(flushTelemetry(), false, 'store is clean after timer flush');
  } finally {
    clearTelemetry(storage);
    configureTelemetry({
      storage: null,
      endpoint: null,
      transport: null,
      debounceMs: TELEMETRY_FLUSH_DEBOUNCE_MS,
    });
  }
  console.log('ok debounced telemetry persistence & synchronous summary');
}

function testAccessibilityPerfHudPersistence() {
  assert.equal(DEFAULT_ACCESSIBILITY.showPerfHud, false, 'showPerfHud defaults to false');
  assert.equal(normalizeAccessibilityConfig({}).showPerfHud, false);
  assert.equal(normalizeAccessibilityConfig({ showPerfHud: true }).showPerfHud, true);
  assert.equal(normalizeAccessibilityConfig({ showPerfHud: 'yes' }).showPerfHud, false);

  const storage = new MemoryStorage();
  const storeA = new AccessibilityStore();
  const initial = storeA.load(storage);
  assert.equal(initial.showPerfHud, false);

  const updated = storeA.update({ showPerfHud: true });
  assert.equal(updated.showPerfHud, true);
  const raw = JSON.parse(storage.getItem(ACCESSIBILITY_STORAGE_KEY));
  assert.equal(raw.showPerfHud, true, 'showPerfHud persists in ACCESSIBILITY_STORAGE_KEY');

  const fakeDoc = {
    documentElement: {
      style: { setProperty() {} },
      dataset: {},
    },
  };
  storeA.applyToDocument(fakeDoc);
  assert.equal(fakeDoc.documentElement.dataset.perfHud, '1');

  const storeB = new AccessibilityStore();
  const reloaded = storeB.load(storage);
  assert.equal(reloaded.showPerfHud, true, 'showPerfHud reloads cleanly on next launch');

  storeB.update({ showPerfHud: false });
  storeB.applyToDocument(fakeDoc);
  assert.equal(fakeDoc.documentElement.dataset.perfHud, '0');

  // Verify bilingual i18n keys for Performance Overlay
  assert.ok(t('settings.a11y.perfHudOn', undefined, 'zh-CN').includes('FPS'));
  assert.ok(t('settings.a11y.perfHudOff', undefined, 'en-US').includes('FPS'));
  console.log('ok showPerfHud accessibility persistence & i18n');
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
testI18n();
testTelemetry();
await testTelemetryDebouncedPersistence();
testAccessibilityPerfHudPersistence();
testCommercialPersistentKeysAndSlots();
console.log('platform tests passed');
