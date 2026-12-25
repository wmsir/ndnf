// Tests for the app (Android / iOS / desktop) platform layer and the offline service layer.
// Run: node --experimental-strip-types scripts/test-platform.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { diskContext, repoRoot } from './guards/lib.mjs';
import { FORBIDDEN_CN, formatViolations, runRules } from './guards/rules.mjs';

import {
  MemoryStorage,
  MirroredStorage,
  REV_PREFIX,
  decodeEnvelope,
  encodeEnvelope,
} from '../src/platform/durable-storage.ts';
import { decideBack, findBackTarget } from '../src/platform/back-nav.ts';
import {
  DEFAULT_KEY_BINDINGS,
  InputBindingsManager,
  getActionLabel,
  hasPrimaryBinding,
  inputBindings,
} from '../src/platform/input-bindings.ts';
import { TutorialTracker } from '../src/systems/tutorial.ts';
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
  TELEMETRY_EVENT_NAMES,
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
  computeSaveChecksum,
  getAllCommercialPersistentKeys,
  slotBattlePassKey,
  slotStorageKey,
} from '../src/platform/save-slots.ts';
import { resolveDemoStoreUrl } from '../src/ui/demo-ui.ts';
import {
  CLOUD_SNAPSHOT_PREFIX,
  CLOUD_SNAPSHOT_STORAGE_KEY,
  ONLINE_BOARDS_STORAGE_KEY,
  ONLINE_BOARD_IDS,
  decodeCloudSaveSnapshot,
  encodeCloudSaveSnapshot,
  getLeaderboard,
  getOnlineBoardOrder,
  setOnlineServiceStorage,
  submitLeaderboardScore,
  syncCloudSave,
} from '../src/services/online-service.ts';
import {
  CoopRoomBridge,
  createCoopRoomCode,
  isValidCoopRoomCode,
  normalizeCoopRoomCode,
} from '../src/services/coop-network.ts';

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
    assert.ok(zhKeys.length >= 600, `v3.3.0 dictionary covers core + expansion + UI/control polish surfaces (got ${zhKeys.length})`);
    assert.deepEqual([...enKeys].sort(), [...zhKeys].sort(), 'en-US and zh-CN have identical key sets');
    for (const k of zhKeys) {
      assert.ok(zh[k].trim().length > 0, `zh-CN key ${k} is non-empty`);
      assert.ok(en[k].trim().length > 0, `en-US key ${k} is non-empty`);
      // Brand hygiene: zero third-party titles in any localized value (term list lives in scripts/guards/rules.mjs)
      const forbidden = new RegExp(`${FORBIDDEN_CN.source}|\\bcontra\\b`, 'i');
      assert.equal(forbidden.test(zh[k]), false, `zh-CN value for "${k}" must not contain forbidden IP terms: ${zh[k]}`);
      assert.equal(forbidden.test(en[k]), false, `en-US value for "${k}" must not contain forbidden IP terms: ${en[k]}`);
    }

    // Spot-check v3.0.0 Iron Assault, Hero Trials, Relics, Reforge, Co-op & Online copy
    assert.equal(t('contra.modeTitle', undefined, 'zh-CN'), '铁壁突袭');
    assert.equal(t('contra.modeTitle', undefined, 'en-US'), 'Iron Assault');
    assert.ok(t('trials.title', undefined, 'zh-CN').includes('试炼'));
    assert.ok(t('trials.title', undefined, 'en-US').includes('Trial'));
    assert.ok(t('coop.title', undefined, 'en-US').includes('Co-op'));
    assert.ok(t('forge.reforge.btn', undefined, 'en-US').includes('Reforge'));
    assert.ok(t('relics.draftTitle', undefined, 'zh-CN').includes('遗物'));
    assert.ok(t('endless.mutator.title', undefined, 'en-US').includes('Mutator'));
    assert.ok(t('online.title', undefined, 'en-US').includes('Leaderboard'));
    assert.equal(t('set.xinghe', undefined, 'zh-CN'), '星火枪骑');
    assert.equal(t('set.ronghe', undefined, 'zh-CN'), '熔核破军');

    // Spot-check v3.2.0 Touch Customizer, Training Arena, Career, Pause Inspector, Boss HUD & Touch keys
    for (const key of [
      'settings.a11y.touchScale',
      'settings.a11y.touchOpacity',
      'settings.a11y.leftHandedOn',
      'settings.a11y.leftHandedOff',
      'settings.a11y.ultBanner',
      'settings.a11y.minimalPromptsOn',
      'training.btn',
      'training.title',
      'training.dps',
      'training.fillUlt',
      'training.resetCd',
      'training.moveDummyOn',
      'training.resetStats',
      'training.exit',
      'career.title',
      'career.runs',
      'career.winRate',
      'career.fastestClear',
      'career.assaultPeak',
      'career.trialClears',
      'pause.stats',
      'pause.relics',
      'pause.sets',
      'pause.gear',
      'pause.mutators',
      'pause.controlsTouch',
      'hud.bossPhase',
      'hud.bossIntro',
      'hud.roomBossRush',
      'hud.roomTimeTrial',
      'hud.roomTraining',
      'touch.joystick',
      'touch.cancelCast',
      'hub.assaultUnlocked',
      // v3.3.0 UI & Control polish keys
      'input.action.attack',
      'input.dpad.up',
      'input.hint.combat',
      'input.hint.gamepad',
      'tutorial.move.kb',
      'tutorial.evade.touch',
      'modal.dialog',
      'modal.choose',
      'modal.leave',
      'modal.victory.title',
      'map.node.combat',
      'map.campfire.title',
      'map.shop.title',
      'boon.rarity.duo',
      'boon.draftTitle',
      'challenge.cleared',
      'covenant.signed',
      'bp.trackPillFree',
      'bp.trackPillPremium',
      'store.tab.wardrobe',
      'touch.airSlam',
      'touch.portraitBossRush',
      'hub.slot.weapon',
      'hub.copied',
    ]) {
      const zhVal = t(key, { count: 2, phase: 2, heat: 3, unlocked: 5, total: 99, cur: 1, floor: 1, step: 1, sec: 1, bars: 5, hp: 100, maxHp: 100, max: 100, level: 1, title: 'T', next: 100, move: 'WASD', attack: 'J', jump: 'Space', dash: 'Shift', skills: '1~5', potions: 'Q/E', awakening: '5', diff: '1.2s', time: '45s', gold: 100, crystals: 5, found: 3, price: '$1' }, 'zh-CN');
      const enVal = t(key, { count: 2, phase: 2, heat: 3, unlocked: 5, total: 99, cur: 1, floor: 1, step: 1, sec: 1, bars: 5, hp: 100, maxHp: 100, max: 100, level: 1, title: 'T', next: 100, move: 'WASD', attack: 'J', jump: 'Space', dash: 'Shift', skills: '1~5', potions: 'Q/E', awakening: '5', diff: '1.2s', time: '45s', gold: 100, crystals: 5, found: 3, price: '$1' }, 'en-US');
      assert.notEqual(zhVal, key, `v3.3.0 zh-CN key "${key}" resolves`);
      assert.notEqual(enVal, key, `v3.3.0 en-US key "${key}" resolves`);
      assert.ok(zhVal.trim().length > 0 && enVal.trim().length > 0, `v3.3.0 key "${key}" non-empty in both locales`);
    }
  } finally {
    setLocale('zh-CN');
    setI18nStorage(null);
  }
  console.log('ok i18n bilingual localization, v3.3.0 keys & parity');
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
    // v3.0.0 new commercial & mode telemetry events
    telemetry.track('hero_trial_clear', { classId: 'warden', heroTrialFloor: 5 });
    telemetry.track('affix_reforge', { usedReforgeCore: true });
    telemetry.track('coop_run_start', { classId: 'gunner', partnerClassId: 'mecha', coopMode: 'ai_buddy' });
    telemetry.track('online_score_submit', { board: 'iron_assault', classId: 'gunner', contraScore: 32500 });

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
    assert.equal(TELEMETRY_EVENT_NAMES.length, 18, '18 commercial & v3.0.0 telemetry events defined');
    assert.equal(summary.heroTrialClears, 1);
    assert.equal(summary.affixReforges, 1);
    assert.equal(summary.coopRuns, 1);
    assert.equal(summary.onlineSubmissions, 1);
    assert.equal(summary.endpointConfigured, false);
    assert.ok(summary.recentEvents.length > 0 && summary.recentEvents.length <= 20);

    // JSON export validity
    const exported = JSON.parse(exportTelemetryJson(storage));
    assert.equal(exported.schema, 'abyss-covenant-telemetry-v1');
    assert.equal(exported.summary.totalRuns, 3);
    assert.ok(Array.isArray(exported.events) && exported.events.length === 22);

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

  // v3.2.0: Touch Customizer (touchButtonScale, touchOpacity, leftHandedTouch) clamping, persistence & document application
  assert.equal(DEFAULT_ACCESSIBILITY.touchButtonScale, 1, 'touchButtonScale defaults to 1');
  assert.equal(DEFAULT_ACCESSIBILITY.touchOpacity, 1, 'touchOpacity defaults to 1');
  assert.equal(DEFAULT_ACCESSIBILITY.leftHandedTouch, false, 'leftHandedTouch defaults to false');

  assert.equal(normalizeAccessibilityConfig({ touchButtonScale: 0.5 }).touchButtonScale, 0.9, 'scales <= 0.95 clamp to 0.9');
  assert.equal(normalizeAccessibilityConfig({ touchButtonScale: 0.9 }).touchButtonScale, 0.9);
  assert.equal(normalizeAccessibilityConfig({ touchButtonScale: 1.0 }).touchButtonScale, 1);
  assert.equal(normalizeAccessibilityConfig({ touchButtonScale: 1.06 }).touchButtonScale, 1.12, 'scales >= 1.06 clamp to 1.12');
  assert.equal(normalizeAccessibilityConfig({ touchButtonScale: 2.5 }).touchButtonScale, 1.12);
  assert.equal(normalizeAccessibilityConfig({ touchButtonScale: 'huge' }).touchButtonScale, 1, 'invalid scale falls back to 1');

  assert.equal(normalizeAccessibilityConfig({ touchOpacity: 0.2 }).touchOpacity, 0.55, 'opacity <= 0.65 clamps to 0.55');
  assert.equal(normalizeAccessibilityConfig({ touchOpacity: 0.75 }).touchOpacity, 0.75);
  assert.equal(normalizeAccessibilityConfig({ touchOpacity: 0.9 }).touchOpacity, 1, 'opacity >= 0.875 clamps to 1');
  assert.equal(normalizeAccessibilityConfig({ touchOpacity: 3 }).touchOpacity, 1);
  assert.equal(normalizeAccessibilityConfig({ touchOpacity: 'low' }).touchOpacity, 1, 'invalid opacity falls back to 1');

  assert.equal(normalizeAccessibilityConfig({ leftHandedTouch: true }).leftHandedTouch, true);
  assert.equal(normalizeAccessibilityConfig({ leftHandedTouch: 'yes' }).leftHandedTouch, false);

  const cssProps = {};
  const touchDoc = {
    documentElement: {
      style: { setProperty(k, v) { cssProps[k] = v; } },
      dataset: {},
    },
  };
  const touchStorage = new MemoryStorage();
  const touchStoreA = new AccessibilityStore();
  touchStoreA.load(touchStorage);
  touchStoreA.update({ touchButtonScale: 0.9, touchOpacity: 0.55, leftHandedTouch: true });
  touchStoreA.applyToDocument(touchDoc);
  assert.equal(touchDoc.documentElement.dataset.touchScale, '0.9');
  assert.equal(touchDoc.documentElement.dataset.leftHandedTouch, '1');
  assert.equal(cssProps['--touch-opacity'], '0.55');
  assert.equal(cssProps['--touch-scale'], '0.9');

  const touchStoreB = new AccessibilityStore();
  const touchReloaded = touchStoreB.load(touchStorage);
  assert.equal(touchReloaded.touchButtonScale, 0.9, 'touchButtonScale round-trips');
  assert.equal(touchReloaded.touchOpacity, 0.55, 'touchOpacity round-trips');
  assert.equal(touchReloaded.leftHandedTouch, true, 'leftHandedTouch round-trips');

  touchStoreB.update({ touchButtonScale: 1.12, touchOpacity: 0.75, leftHandedTouch: false });
  touchStoreB.applyToDocument(touchDoc);
  assert.equal(touchDoc.documentElement.dataset.touchScale, '1.12');
  assert.equal(touchDoc.documentElement.dataset.leftHandedTouch, '0');
  assert.equal(cssProps['--touch-opacity'], '0.75');
  console.log('ok showPerfHud + v3.2.0 touch customizer accessibility persistence & i18n');
}

/**
 * Widened structural gates shared with scripts/test-guards.mjs (rules live in scripts/guards/rules.mjs):
 * - ip-scrub:     no third-party game titles anywhere (src, scripts, docs, electron, public, native res, dist when built);
 *                 no user-facing "Contra" in src string literals / HTML / JSON / dist.
 * - act-count:    no hard-coded 3-act assumptions in UI/channel code; FINAL_ACT/isFinalAct own the last-act decision.
 * - render-perf:  no ctx.shadowBlur in src/render.
 * - version-sync: every version literal derives from package.json (node scripts/sync-version.mjs).
 */
function testStructuralGuards() {
  const baselinePath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'guards', 'baseline.json');
  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  const res = runRules(diskContext(repoRoot()), {
    baseline,
    only: ['ip-scrub', 'act-count', 'render-perf', 'version-sync'],
  });
  assert.deepEqual(res.violations, [], `structural guards failed:\n${formatViolations(res.violations)}`);
  console.log(`ok structural guards: IP scrub (${res.metrics.ipFilesScanned} files, dist included when built), act-count, render-perf, version-sync`);
}

async function testOnlineService() {
  const storage = new MemoryStorage();
  const telemetryStorage = new MemoryStorage();
  setOnlineServiceStorage(storage);
  configureTelemetry({ storage: telemetryStorage, endpoint: null, transport: null });
  clearTelemetry(telemetryStorage);

  try {
    assert.equal(ONLINE_BOARD_IDS.length, 6, '6 competitive leaderboards registered');
    assert.equal(getOnlineBoardOrder('iron_assault'), 'desc');
    assert.equal(getOnlineBoardOrder('endless'), 'desc');
    assert.equal(getOnlineBoardOrder('time_trial'), 'asc');
    assert.equal(getOnlineBoardOrder('boss_rush'), 'asc');

    let fetchCalls = 0;
    const spyFetch = async () => {
      fetchCalls += 1;
      throw new Error('should not fetch when offline');
    };

    // Offline hybrid boards return deterministic seasonal rivals with zero network requests
    for (const board of ONLINE_BOARD_IDS) {
      const res = await getLeaderboard(board, 10, { endpoint: '', storage, fetchImpl: spyFetch });
      assert.equal(res.mode, 'hybrid_local');
      assert.equal(res.board, board);
      assert.ok(res.entries.length >= 5, `${board} has seasonal rivals`);
      // Verify sort monotonicity
      const order = getOnlineBoardOrder(board);
      for (let i = 1; i < res.entries.length; i += 1) {
        if (order === 'desc') {
          assert.ok(res.entries[i - 1].score >= res.entries[i].score, `${board} sorted descending`);
        } else {
          assert.ok(res.entries[i - 1].score <= res.entries[i].score, `${board} sorted ascending`);
        }
      }
    }
    assert.equal(fetchCalls, 0, 'zero network calls when VITE_ONLINE_API_URL is unset');

    // Submit a top score to iron_assault & fastest time to time_trial -> persists & ranks #1
    const sub1 = await submitLeaderboardScore(
      'iron_assault',
      { playerName: '测试指挥官', classId: 'gunner', score: 99999, detail: 'Stage 99 · 极限一命' },
      { endpoint: '', storage, fetchImpl: spyFetch },
    );
    assert.equal(sub1.ok, true);
    assert.equal(sub1.mode, 'hybrid_local');
    assert.equal(sub1.rank, 1);
    assert.ok(storage.getItem(ONLINE_BOARDS_STORAGE_KEY), 'scores persisted in local storage');

    const topAssault = await getLeaderboard('iron_assault', 10, { endpoint: '', storage });
    assert.equal(topAssault.selfRank, 1);
    assert.equal(topAssault.entries[0].isSelf, true);
    assert.equal(topAssault.entries[0].score, 99999);

    const sub2 = await submitLeaderboardScore(
      'time_trial',
      { playerName: '极速测试', classId: 'archer', score: 85, detail: '5幕白金' },
      { endpoint: '', storage },
    );
    assert.equal(sub2.rank, 1);
    assert.equal(getTelemetrySummary(telemetryStorage).onlineSubmissions, 2);

    // v3.1.0: ascending (time) boards reject 0 / negative / NaN so a malformed run can never own #1 forever
    const boardsBefore = storage.getItem(ONLINE_BOARDS_STORAGE_KEY);
    for (const bad of [0, -5, Number.NaN]) {
      const rejected = await submitLeaderboardScore('time_trial', { playerName: 'cheat', classId: 'archer', score: bad }, { endpoint: '', storage });
      assert.equal(rejected.ok, false, `time_trial rejects score ${bad}`);
      assert.equal(rejected.rank, null);
    }
    const bossRejected = await submitLeaderboardScore('boss_rush', { playerName: 'cheat', classId: 'archer', score: 0 }, { endpoint: '', storage });
    assert.equal(bossRejected.ok, false, 'boss_rush (ascending) rejects 0');
    assert.equal(storage.getItem(ONLINE_BOARDS_STORAGE_KEY), boardsBefore, 'rejected scores are never persisted');
    const zeroEndless = await submitLeaderboardScore('endless', { playerName: 'fresh', classId: 'archer', score: 0 }, { endpoint: '', storage });
    assert.equal(zeroEndless.ok, true, 'descending boards still accept 0');

    // v3.1.0: in live mode the server-reported rank wins over the local estimate
    const liveRes = await submitLeaderboardScore(
      'iron_assault',
      { playerName: 'live', classId: 'gunner', score: 5 },
      { endpoint: 'https://api.example.com', storage, fetchImpl: async () => ({ ok: true, json: async () => ({ rank: 7 }) }) },
    );
    assert.equal(liveRes.mode, 'live');
    assert.equal(liveRes.rank, 7, 'live submissions report the server rank');
    assert.equal(getTelemetrySummary(telemetryStorage).onlineSubmissions, 4, 'only accepted submissions are tracked');

    // Live endpoint fallback when remote errors out
    const failingFetch = async () => {
      throw new Error('offline timeout');
    };
    const fallbackBoard = await getLeaderboard('endless', 10, {
      endpoint: 'https://api.example.com',
      storage,
      fetchImpl: failingFetch,
    });
    assert.equal(fallbackBoard.mode, 'hybrid_local');

    // Versioned FNV-1a checksummed Cloud Save Snapshot round-trip
    const save = createDefaultSave();
    save.gold = 7777;
    save.reforgeCores = 9;
    save.records.contraUnlockedStage = 42;
    save.records.contraHardcoreClears = [1, 5, 10];
    save.records.heroTrialMaxFloor = { gunner: 5, warden: 3 };

    const encoded = encodeCloudSaveSnapshot(save);
    assert.ok(encoded.startsWith(CLOUD_SNAPSHOT_PREFIX), 'cloud snapshot starts with ACCLOUD3:');
    const decoded = decodeCloudSaveSnapshot(encoded);
    assert.equal(decoded.ok, true);
    if (decoded.ok) {
      assert.equal(decoded.save.gold, 7777);
      assert.equal(decoded.save.reforgeCores, 9);
      assert.equal(decoded.save.records.contraUnlockedStage, 42);
      assert.deepEqual(decoded.save.records.contraHardcoreClears, [1, 5, 10]);
      assert.equal(decoded.save.records.heroTrialMaxFloor?.gunner, 5);
    }

    // v3.1.0: cloud snapshots never carry paid entitlements, so a forged code cannot grant them
    // and an import cannot wipe the purchases that live on this device.
    const paid = createDefaultSave();
    paid.entitlements = ['supporter_pack'];
    paid.redeemedCodeIds = ['CODE-1'];
    const paidCode = encodeCloudSaveSnapshot(paid);
    const paidPayload = JSON.parse(Buffer.from(paidCode.split(':')[2].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    assert.equal('entitlements' in paidPayload.save, false, 'export strips entitlements');
    assert.equal('redeemedCodeIds' in paidPayload.save, false, 'export strips redeemed codes');
    const forgedPayload = JSON.stringify({
      v: 3,
      appVersion: 'forged',
      exportedAt: new Date().toISOString(),
      save: { ...createDefaultSave(), entitlements: ['battlepass_premium', 'supporter_pack'], redeemedCodeIds: ['FORGED'] },
    });
    const forgedCode = `ACCLOUD3:${computeSaveChecksum(forgedPayload)}:${Buffer.from(forgedPayload, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')}`;
    const forgedFresh = decodeCloudSaveSnapshot(forgedCode);
    assert.equal(forgedFresh.ok, true);
    if (forgedFresh.ok) {
      assert.deepEqual(forgedFresh.save.entitlements, [], 'forged entitlements are ignored');
      assert.deepEqual(forgedFresh.save.redeemedCodeIds, []);
    }
    const forgedOnDevice = decodeCloudSaveSnapshot(forgedCode, { entitlements: ['device_pack'], redeemedCodeIds: ['DEVICE-1'] });
    assert.equal(forgedOnDevice.ok, true);
    if (forgedOnDevice.ok) {
      assert.deepEqual(forgedOnDevice.save.entitlements, ['device_pack'], 'import keeps this device\'s purchases');
      assert.deepEqual(forgedOnDevice.save.redeemedCodeIds, ['DEVICE-1']);
    }

    // Tampered checksum & bad prefix are cleanly rejected
    const tampered = encoded.slice(0, -4) + 'AAAA';
    assert.equal(decodeCloudSaveSnapshot(tampered).ok, false, 'tampered cloud snapshot fails checksum');
    assert.equal(decodeCloudSaveSnapshot('WRONG:1234:abc').ok, false, 'invalid prefix rejected');

    // syncCloudSave writes local snapshot fallback when offline
    const syncRes = await syncCloudSave(save, '', { storage });
    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.mode, 'local_snapshot');
    assert.equal(storage.getItem(CLOUD_SNAPSHOT_STORAGE_KEY), syncRes.snapshot);
  } finally {
    setOnlineServiceStorage(null);
    clearTelemetry(telemetryStorage);
    configureTelemetry({ storage: null, endpoint: null, transport: null });
  }
  console.log('ok hybrid online leaderboards (6 boards) & checksummed cloud snapshots');
}

function testCoopNetwork() {
  // Deterministic room code generation & validation
  const codeA = createCoopRoomCode(2026);
  const codeB = createCoopRoomCode(2026);
  const codeC = createCoopRoomCode(2027);
  assert.equal(codeA, codeB, 'createCoopRoomCode is deterministic for a fixed seed');
  assert.notEqual(codeA, codeC);
  assert.equal(codeA.length, 6);
  assert.equal(isValidCoopRoomCode(codeA), true);
  assert.equal(normalizeCoopRoomCode(`  ${codeA.toLowerCase()}! `), codeA);
  assert.equal(isValidCoopRoomCode('IO01'), false, 'short / ambiguous characters rejected');

  // Offline local fallback (zero unhandled socket errors)
  const bridge = new CoopRoomBridge();
  bridge.configure({ relayUrl: '' });
  const hosted = bridge.hostRoom({
    hostClassId: 'berserker',
    partnerClassId: 'gunner',
    controlMode: 'ai_buddy',
    seed: 300,
  });
  assert.equal(hosted.state, 'offline_local');
  assert.equal(hosted.connectedPeers, 2);
  assert.equal(isValidCoopRoomCode(hosted.roomCode ?? ''), true);

  const badJoin = bridge.joinRoom('BAD');
  assert.equal(badJoin.ok, false);

  const goodJoin = bridge.joinRoom(codeA, { partnerClassId: 'mecha', controlMode: 'local_2p' });
  assert.equal(goodJoin.ok, true);
  assert.equal(goodJoin.snapshot.state, 'offline_local');
  assert.equal(goodJoin.snapshot.roomCode, codeA);
  assert.equal(goodJoin.snapshot.partnerClassId, 'mecha');
  assert.equal(goodJoin.snapshot.controlMode, 'local_2p');

  // Mocked relay WebSocket: handshake open, peer join packet, and error -> offline_local fallback
  let fakeWs = null;
  const sentPackets = [];
  bridge.configure({
    relayUrl: 'wss://relay.example.com/coop',
    wsFactory: () => {
      fakeWs = {
        readyState: 1,
        onopen: null,
        onmessage: null,
        onerror: null,
        onclose: null,
        send(data) {
          sentPackets.push(JSON.parse(data));
        },
        close() {
          this.readyState = 3;
        },
      };
      return fakeWs;
    },
  });
  const liveHost = bridge.hostRoom({ hostClassId: 'warden', partnerClassId: 'archer', seed: 99 });
  assert.equal(liveHost.state, 'hosting');
  assert.equal(liveHost.connectedPeers, 1, 'a host is alone until a partner actually joins');
  assert.ok(fakeWs, 'wsFactory created socket when relayUrl configured');
  fakeWs.onopen?.({});
  assert.equal(sentPackets[0]?.type, 'room_host');
  fakeWs.onmessage?.({
    data: JSON.stringify({ type: 'room_join', roomCode: liveHost.roomCode, partnerClassId: 'paladin', ts: Date.now() }),
  });
  assert.equal(bridge.getSnapshot().partnerClassId, 'paladin');
  assert.equal(bridge.getSnapshot().connectedPeers, 2);

  // v3.1.0: wire data is validated - an unknown partner class is ignored, a valid one is applied
  fakeWs.onmessage?.({ data: JSON.stringify({ type: 'room_join', roomCode: liveHost.roomCode, partnerClassId: 'hacker', ts: Date.now() }) });
  assert.equal(bridge.getSnapshot().partnerClassId, 'paladin', 'unknown partnerClassId from the relay is ignored');
  fakeWs.onmessage?.({ data: JSON.stringify({ type: 'room_join', roomCode: liveHost.roomCode, partnerClassId: 123, ts: Date.now() }) });
  assert.equal(bridge.getSnapshot().partnerClassId, 'paladin', 'non-string partnerClassId is ignored');

  // Relay error gracefully degrades to offline_local without throwing
  fakeWs.onerror?.(new Error('relay dropped'));
  assert.equal(bridge.getSnapshot().state, 'offline_local');

  const left = bridge.leaveRoom();
  assert.equal(left.state, 'idle');
  assert.equal(left.roomCode, null);
  console.log('ok 2P co-op room protocol & offline/relay fallback');
}

function testV330InputBindingsBackNavAndTutorial() {
  // 1. inputBindings: default dash excludes KeyC, bilingual labels, dynamic custom keybind hints & hasPrimaryBinding
  assert.equal(DEFAULT_KEY_BINDINGS.dash.includes('KeyC'), false, 'default dash excludes KeyC so Iron Assault crouch does not collide');
  const zhAtk = getActionLabel('attack', 'zh-CN');
  const enAtk = getActionLabel('attack', 'en-US');
  assert.ok(zhAtk.length > 0 && enAtk.length > 0);
  assert.equal(/[\u4e00-\u9fff]/.test(enAtk), false, `en-US action label must not contain CJK: "${enAtk}"`);

  const mgr = new InputBindingsManager();
  mgr.load(new MemoryStorage());
  assert.equal(mgr.hasPrimaryBinding('KeyJ'), true);
  assert.equal(mgr.hasPrimaryBinding('KeyC'), false);
  assert.equal(hasPrimaryBinding('KeyJ'), true);

  assert.equal(mgr.rebind('moveUp', 'KeyI').ok, true);
  assert.equal(mgr.rebind('skill1', 'KeyU').ok, true);
  assert.equal(mgr.rebind('potionHp', 'KeyH').ok, true);
  assert.equal(mgr.rebind('dash', 'KeyC').ok, true);
  assert.equal(mgr.hasPrimaryBinding('KeyC'), true, 'rebound KeyC reports hasPrimaryBinding=true');

  const zhHint = mgr.buildCombatHintLine('zh-CN');
  const enHint = mgr.buildCombatHintLine('en-US');
  for (const needle of ['IASD', 'U/2/3/4/5', 'H/E', 'C']) {
    assert.ok(zhHint.includes(needle), `zh-CN combat hint includes rebound "${needle}": ${zhHint}`);
    assert.ok(enHint.includes(needle), `en-US combat hint includes rebound "${needle}": ${enHint}`);
  }
  assert.equal(/[\u4e00-\u9fff]/.test(enHint), false, `en-US combat hint has zero CJK: "${enHint}"`);
  const gpEnHint = mgr.buildCombatHintLine('gamepad', 'xbox', 'en-US');
  assert.equal(/[\u4e00-\u9fff]/.test(gpEnHint), false, `en-US gamepad hint has zero CJK: "${gpEnHint}"`);

  // 2. findBackTarget: nested priority (3 > 2 > 1 > "") and disabled/hidden skipping
  const mkBtn = (id, priority, { disabled = false, hidden = false } = {}) => ({
    id,
    dataset: { back: priority },
    disabled,
    offsetParent: hidden ? null : {},
    closest: (sel) => (hidden && sel.includes('ui-hidden') ? {} : null),
    getClientRects: () => (hidden ? [] : [{}]),
  });
  let buttons = [
    mkBtn('b-hidden', '5', { hidden: true }),
    mkBtn('b-disabled', '4', { disabled: true }),
    mkBtn('b-p1', '1'),
    mkBtn('b-p3', '3'),
    mkBtn('b-p2', '2'),
    mkBtn('b-p0', ''),
  ];
  const root = { querySelectorAll: () => buttons };
  assert.equal(findBackTarget(root)?.id, 'b-p3', 'highest visible enabled priority (3) wins');
  buttons = buttons.filter((b) => b.id !== 'b-p3');
  assert.equal(findBackTarget(root)?.id, 'b-p2', 'priority 2 beats 1 and ""');
  buttons = buttons.filter((b) => b.id !== 'b-p2');
  assert.equal(findBackTarget(root)?.id, 'b-p1', 'priority 1 beats ""');
  buttons = buttons.filter((b) => b.id !== 'b-p1');
  assert.equal(findBackTarget(root)?.id, 'b-p0', 'default "" (0) still matches when alone');
  buttons = buttons.filter((b) => b.id !== 'b-p0');
  assert.equal(findBackTarget(root), null, 'hidden/disabled targets are ignored');

  // 3. TutorialTracker dynamic keybind + EN-US reflection
  const prevStorage = new MemoryStorage();
  inputBindings.load(prevStorage);
  setI18nStorage(prevStorage);
  try {
    inputBindings.rebind('dash', 'KeyV');
    const tracker = new TutorialTracker(false);
    const neutral = { left: false, right: false, up: false, down: false, jump: false, attack: false, dash: false };
    setLocale('zh-CN');
    const zhStep = tracker.update({ player: { skillCooldowns: {} } }, neutral, 0);
    assert.ok(typeof zhStep === 'object' && zhStep.text.includes('V'), `zh-CN tutorial reflects rebound dash V: "${zhStep?.text}"`);
    setLocale('en-US');
    const enStep = tracker.update({ player: { skillCooldowns: {} } }, neutral, 0);
    assert.ok(typeof enStep === 'object' && enStep.text.includes('V'), `en-US tutorial reflects rebound dash V: "${enStep?.text}"`);
    assert.equal(/[\u4e00-\u9fff]/.test(enStep.text), false, `en-US tutorial step has zero CJK: "${enStep.text}"`);
  } finally {
    inputBindings.reset();
    setLocale('zh-CN');
    setI18nStorage(null);
  }
  console.log('ok v3.3.0 inputBindings dynamic hints, findBackTarget priority & tutorial localization');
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
await testOnlineService();
testCoopNetwork();
testV330InputBindingsBackNavAndTutorial();
testStructuralGuards();
console.log('platform tests passed');
