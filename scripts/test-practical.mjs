// Round-5 practical features: key bindings, controller input, menu focus, run history,
// comfort settings, error log, version. Pure logic, runs under node --experimental-strip-types.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  BIND_ACTIONS,
  MAX_KEYS_PER_ACTION,
  actionForCode,
  bindingLabel,
  createDefaultBindings,
  keyLabel,
  keyboardHint,
  normalizeBindings,
  rebindKey,
  unbindKey,
} from '../src/input/bindings.ts';
import {
  GamepadTracker,
  PAD_BUTTONS,
  applyDeadzone,
  padCombatAction,
  padCombatInput,
  readPad,
} from '../src/input/gamepad.ts';
import { pickInDirection } from '../src/ui/focus-nav.ts';
import {
  HISTORY_LIMIT,
  appendRunRecord,
  buildRunRecord,
  normalizeHistory,
  runModeOf,
  summarizeHistory,
} from '../src/systems/run-history.ts';
import { createDefaultSave, exportSaveCode, importSaveCode, normalizeSave } from '../src/systems/meta-save.ts';
import {
  ERROR_LOG_KEY,
  ERROR_LOG_LIMIT,
  clearErrors,
  formatErrorReport,
  isIgnorableError,
  loadErrors,
  recordError,
} from '../src/platform/diagnostics.ts';
import { GAME_VERSION } from '../src/data/constants.ts';
import { createLocalServices } from '../src/services/local-services.ts';
import { showFloatingText } from '../src/render/vfx.ts';
import { TutorialTracker } from '../src/systems/tutorial.ts';

let checks = 0;
const ok = (cond, msg) => {
  assert.ok(cond, msg);
  checks += 1;
};

// ---------------------------------------------------------------- bindings
{
  const d = createDefaultBindings();
  const all = Object.values(d).flat();
  ok(new Set(all).size === all.length, 'default bindings have no duplicate keys');
  ok(BIND_ACTIONS.every((a) => d[a.id].length >= 1 && d[a.id].length <= MAX_KEYS_PER_ACTION), 'every action has 1..3 keys');
  ok(actionForCode(d, 'KeyJ') === 'attack' && actionForCode(d, 'Space') === 'skill5', 'default lookups');
  ok(actionForCode(d, 'Escape') === null, 'Escape is not bindable');

  // Old saves (no bindings) and junk fall back to defaults.
  assert.deepEqual(normalizeBindings(undefined), d);
  assert.deepEqual(normalizeBindings('x'), d);
  const junk = normalizeBindings({ attack: ['KeyJ', 'KeyJ', 'Escape', 42, 'Bad Code!'], jump: [], pause: ['KeyJ'], ghost: ['KeyQ'] });
  ok(junk.attack.length === 1 && junk.attack[0] === 'KeyJ', 'dupes, reserved and invalid codes dropped');
  ok(junk.pause.includes('KeyP') && !junk.pause.includes('KeyJ'), 'code used twice stays on the first action; emptied action gets free defaults');
  ok(junk.jump.includes('KeyK'), 'empty action restored from defaults');
  ok(!('ghost' in junk), 'unknown actions dropped');

  // Rebind into a fresh slot steals the key from another action that keeps a key.
  let r = rebindKey(d, 'attack', 2, 'KeyQ');
  ok(!r.ok, 'cannot take the only key of another action');
  r = rebindKey(d, 'attack', 0, 'KeyQ');
  ok(r.ok && r.bindings.attack[0] === 'KeyQ' && r.bindings.potionHp[0] === 'KeyJ' && r.movedFrom === 'potionHp', 'replacing swaps keys');
  r = rebindKey(d, 'jump', 2, 'KeyZ');
  ok(r.ok && r.bindings.jump.includes('KeyZ') && !r.bindings.attack.includes('KeyZ') && r.bindings.attack.includes('KeyJ'), 'adding takes a spare key');
  r = rebindKey(d, 'attack', 1, 'KeyJ');
  ok(r.ok && r.bindings.attack[0] === 'KeyZ' && r.bindings.attack[1] === 'KeyJ', 'same action swaps its own slots');
  r = rebindKey(d, 'attack', 2, 'KeyJ');
  ok(r.ok && r.bindings.attack.length === 2, 'adding a key the action already has changes nothing');
  ok(!rebindKey(d, 'attack', 0, 'F11').ok, 'F11 reserved');
  ok(!rebindKey(d, 'dash', 3, 'KeyV').ok, 'max keys per action');
  ok(!unbindKey(d, 'pause', 0).ok, 'last key cannot be removed');
  const u = unbindKey(d, 'left', 1);
  ok(u.ok && u.bindings.left.length === 1, 'unbind removes a key');
  ok(d.attack.length === 2, 'rebind never mutates its input');
  const bound = normalizeBindings(rebindKey(d, 'attack', 0, 'KeyQ').bindings);
  ok(actionForCode(bound, 'KeyQ') === 'attack', 'rebound bindings survive normalize');

  ok(keyLabel('KeyA') === 'A' && keyLabel('Digit3') === '3' && keyLabel('ArrowLeft') === '←' && keyLabel('Space') === '空格', 'key labels');
  ok(bindingLabel(d, 'attack') === 'J/Z', 'binding label');
  ok(keyboardHint(d).startsWith('WASD 移动') && keyboardHint(d).includes('12345 技能'), 'keyboard hint');
}

// ---------------------------------------------------------------- gamepad
function pad(pressed = [], axes = [0, 0], extra = {}) {
  const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 }));
  if (extra.lt != null) buttons[6] = { pressed: false, value: extra.lt };
  return { id: 'Test Pad (STANDARD GAMEPAD)', connected: true, mapping: 'standard', buttons, axes };
}
{
  ok(PAD_BUTTONS.length === 16, '16 standard buttons');
  assert.deepEqual(applyDeadzone(0.2, 0.1, 0.3), [0, 0]);
  const [x] = applyDeadzone(1, 0, 0.3);
  ok(Math.abs(x - 1) < 1e-9, 'full tilt stays 1');
  ok(applyDeadzone(NaN, 0, 0.3)[0] === 0, 'NaN axes are ignored');

  const s = readPad(pad([0, 2], [-0.9, 0]));
  ok(s.held.a && s.held.x && !s.held.b, 'face buttons');
  const inp = padCombatInput(s);
  ok(inp.left && !inp.right && inp.jump && inp.attack && !inp.dash, 'combat input from stick + buttons');
  ok(readPad(pad([], [0, 0], { lt: 0.6 })).held.lt, 'analog trigger past threshold counts');
  ok(!readPad(pad([], [0, 0], { lt: 0.2 })).held.lt, 'light trigger touch ignored');
  ok(readPad(pad([14])).held.left && padCombatInput(readPad(pad([14]))).left, 'd-pad moves');

  assert.deepEqual(padCombatAction('y'), { kind: 'skill', index: 0 });
  assert.deepEqual(padCombatAction('rt'), { kind: 'skill', index: 4 });
  assert.deepEqual(padCombatAction('select'), { kind: 'potion', which: 'hp' });
  assert.deepEqual(padCombatAction('r3'), { kind: 'potion', which: 'mp' });
  assert.deepEqual(padCombatAction('start'), { kind: 'pause' });
  ok(padCombatAction('a') === null, 'A is held input, not a one-shot');

  const t = new GamepadTracker();
  let f = t.poll([null, undefined], 0.016);
  ok(!f.active, 'no pad → inactive');
  f = t.poll([pad()], 0.016);
  ok(!f.active, 'idle pad is not active until used');
  f = t.poll([pad([0])], 0.016);
  ok(f.active && f.justPressed.includes('a'), 'press registers');
  f = t.poll([pad([0])], 0.016);
  ok(f.justPressed.length === 0, 'held button is not pressed again');
  t.suppress('a');
  ok(!padCombatInput(f.state, t.suppressedButtons).jump, 'suppressed button ignored while held');
  f = t.poll([pad([])], 0.016);
  ok(!t.suppressedButtons.has('a'), 'suppression ends on release');

  // Menu direction: first press, nothing during the delay, then repeats.
  f = t.poll([pad([13])], 0.016);
  ok(f.nav === 'down', 'nav first press');
  f = t.poll([pad([13])], 0.2);
  ok(f.nav === null, 'nav waits before repeating');
  f = t.poll([pad([13])], 0.25);
  ok(f.nav === 'down', 'nav repeats when held');
  f = t.poll([pad([], [0.9, 0])], 0.016);
  ok(f.nav === 'right', 'stick navigates');

  t.enabled = false;
  ok(!t.poll([pad([0])], 0.016).active, 'disabled tracker ignores pads');
}

// ---------------------------------------------------------------- focus navigation
{
  const from = { cx: 100, cy: 100 };
  const boxes = [
    { cx: 300, cy: 100 }, // right
    { cx: 100, cy: 300 }, // down
    { cx: 160, cy: 260 }, // down-right
    { cx: 20, cy: 100 }, // left
  ];
  ok(pickInDirection(from, boxes, 'right') === 0, 'right');
  ok(pickInDirection(from, boxes, 'down') === 1, 'down prefers straight below');
  ok(pickInDirection(from, boxes, 'left') === 3, 'left');
  ok(pickInDirection(from, boxes, 'up') === -1, 'nothing above');
}

// ---------------------------------------------------------------- run history
{
  const run = {
    classId: 'warden',
    difficultyId: 'expert',
    isDaily: false,
    weekKey: null,
    challenge: null,
    map: { currentNodeId: 'n', nodes: { n: { act: 2 } } },
    endlessDepth: 0,
    kills: 120,
    bossesKilled: 1,
    maxCombo: 77,
    gold: 900,
    crystalsEarned: 30,
    combatSeconds: 412.34,
    boonIds: ['a', 'b'],
    duoIds: ['c'],
    fullClear: false,
  };
  const rec = buildRunRecord(run, { result: 'fail', heat: 4, at: new Date('2026-12-15T10:00:00Z') });
  ok(rec.mode === 'normal' && rec.act === 2 && rec.boons === 3 && rec.seconds === 412.3 && rec.heat === 4, 'record from run');
  ok(runModeOf({ ...run, isDaily: true }) === 'daily', 'daily mode');
  ok(runModeOf({ ...run, weekKey: '2026-W51' }) === 'weekly', 'weekly mode');
  ok(runModeOf({ ...run, challenge: { kind: 'boss_rush', stage: 2, stages: 3, elapsed: 99 } }) === 'boss_rush', 'challenge mode');
  const chRec = buildRunRecord({ ...run, challenge: { kind: 'time_trial', stage: 2, stages: 3, elapsed: 88.8 } }, { result: 'clear', heat: 0 });
  ok(chRec.seconds === 88.8 && chRec.act === 1, 'challenge record uses challenge time');
  ok(buildRunRecord({ ...run, fullClear: true }, { result: 'clear', heat: 0 }).act === 3, 'full clear counts as act 3');

  let save = createDefaultSave();
  ok(Array.isArray(save.history) && save.history.length === 0, 'new save has empty history');
  for (let i = 0; i < HISTORY_LIMIT + 5; i++) save = appendRunRecord(save, { ...rec, kills: i });
  ok(save.history.length === HISTORY_LIMIT && save.history[0].kills === HISTORY_LIMIT + 4, 'history capped, newest first');

  const cleaned = normalizeHistory([rec, null, { at: 'not a date' }, { ...rec, classId: 'nobody', result: 'weird', kills: -5, act: 9 }]);
  ok(cleaned.length === 2 && cleaned[1].classId === 'berserker' && cleaned[1].result === 'fail' && cleaned[1].kills === 0 && cleaned[1].act === 3, 'normalize history');

  const sum = summarizeHistory([
    { ...rec, result: 'clear', classId: 'warden' },
    { ...rec, result: 'extract', classId: 'warden', endlessDepth: 7 },
    { ...rec, result: 'fail', classId: 'berserker', maxCombo: 200 },
  ]);
  ok(sum.runs === 3 && sum.clears === 2 && Math.abs(sum.clearRate - 2 / 3) < 1e-9, 'summary counts');
  ok(sum.favoriteClass === 'warden' && sum.perClass.warden.clears === 2 && sum.bestCombo === 200 && sum.bestDepth === 7, 'summary details');
  ok(summarizeHistory([]).favoriteClass === null, 'empty summary');
}

// ---------------------------------------------------------------- settings migration & save code
{
  const old = normalizeSave({ settings: { quality: 'low', haptics: false } });
  ok(old.settings.quality === 'low' && old.settings.haptics === false, 'old settings kept');
  ok(old.settings.shake === 1 && old.settings.damageNumbers === 'all' && old.settings.flashes && !old.settings.showFps && old.settings.gamepad, 'new settings default');
  assert.deepEqual(old.settings.keyBindings, createDefaultBindings());
  ok(Array.isArray(old.history) && old.history.length === 0, 'old save gets empty history');
  const bad = normalizeSave({ settings: { shake: 7, damageNumbers: 'loud', showFps: 'yes', gamepad: 0 } });
  ok(bad.settings.shake === 1 && bad.settings.damageNumbers === 'all' && bad.settings.showFps === false && bad.settings.gamepad === true, 'invalid settings repaired');

  let save = createDefaultSave();
  save = {
    ...save,
    settings: { ...save.settings, shake: 0.5, keyBindings: rebindKey(save.settings.keyBindings, 'attack', 0, 'KeyU').bindings },
  };
  save = appendRunRecord(save, normalizeHistory([{ at: '2026-12-15T00:00:00Z', classId: 'elementalist', result: 'clear' }])[0]);
  const back = importSaveCode(exportSaveCode(save), createDefaultSave());
  ok(back.ok, 'save code round trip');
  ok(back.save.history.length === 1 && back.save.history[0].classId === 'elementalist', 'history travels with the save code');
  ok(back.save.settings.shake === 0.5 && back.save.settings.keyBindings.attack[0] === 'KeyU', 'settings travel with the save code');
}

// ---------------------------------------------------------------- damage-number filter
{
  const crit = { text: '1234!', color: '#ffd84c', isCrit: true };
  const normal = { text: '88', color: '#ffffff', isCrit: false };
  const taken = { text: '45', color: '#ff4256', isCrit: false };
  const callout = { text: '+30 金币', color: '#ffd84c', isCrit: false };
  ok([crit, normal, taken, callout].every((t) => showFloatingText(t, 'all')), 'all shows everything');
  ok(showFloatingText(crit, 'important') && showFloatingText(taken, 'important') && !showFloatingText(normal, 'important'), 'important keeps crits and damage taken');
  ok(!showFloatingText(crit, 'off') && !showFloatingText(taken, 'off') && showFloatingText(callout, 'off'), 'off hides numbers, keeps callouts');
}

// ---------------------------------------------------------------- tutorial prompts
{
  const tt = new TutorialTracker(false, { move: '用左摇杆移动' });
  const view = tt.update({ player: { skillCooldowns: {} } }, { left: false, right: false, up: false, down: false, jump: false, attack: false, dash: false }, 0.016);
  ok(view !== 'done' && view.text === '用左摇杆移动', 'custom tutorial prompt');
  tt.setPrompts({ move: '用 ESDF 移动' });
  const v2 = tt.update({ player: { skillCooldowns: {} } }, { left: false, right: false, up: false, down: false, jump: false, attack: false, dash: false }, 0.016);
  ok(v2 !== 'done' && v2.text === '用 ESDF 移动', 'prompts can change mid-tutorial');
  const touch = new TutorialTracker(true, { move: 'keyboard text' });
  const v3 = touch.update({ player: { skillCooldowns: {} } }, { left: false, right: false, up: false, down: false, jump: false, attack: false, dash: false }, 0.016);
  ok(v3 !== 'done' && v3.text.includes('摇杆'), 'touch keeps touch prompts');
}

// ---------------------------------------------------------------- error log
{
  const mem = new Map();
  const store = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };
  ok(loadErrors(store).length === 0, 'empty log');
  recordError(store, new TypeError('x is undefined'), { source: 'game-loop', scene: 'combat' });
  recordError(store, new TypeError('x is undefined'), { source: 'game-loop', scene: 'combat' });
  let list = loadErrors(store);
  ok(list.length === 1 && list[0].count === 2 && list[0].message === 'TypeError: x is undefined', 'repeats are counted');
  ok(list[0].version === GAME_VERSION, 'entry carries version');
  ok(recordError(store, 'ResizeObserver loop limit exceeded', { source: 'window' }) === null && isIgnorableError('Script error.'), 'browser noise ignored');
  for (let i = 0; i < ERROR_LOG_LIMIT + 5; i++) recordError(store, `err ${i}`, { source: 'promise' });
  list = loadErrors(store);
  ok(list.length === ERROR_LOG_LIMIT && list[0].message === `err ${ERROR_LOG_LIMIT + 4}`, 'log capped, newest first');
  const report = formatErrorReport(list.slice(0, 2), { platform: 'web', userAgent: 'UA', now: new Date('2026-12-15T00:00:00Z') });
  ok(report.includes(`版本 ${GAME_VERSION}`) && report.includes('#1') && report.includes('#2') && !report.includes('#3'), 'report text');
  ok(formatErrorReport([], { platform: 'web' }).includes('没有记录到错误'), 'empty report');
  mem.set(ERROR_LOG_KEY, '{broken');
  ok(loadErrors(store).length === 0, 'broken log tolerated');
  clearErrors(store);
  ok(!mem.has(ERROR_LOG_KEY), 'clear');
  ok(recordError(null, new Error('no storage'), { source: 'window' })?.count === 1, 'works without storage');

  const services = createLocalServices(store, () => createDefaultSave());
  ok(services.diagnostics && services.diagnostics.remote === false, 'local diagnostics service');
  await services.diagnostics.report(list[0]);
}

// ---------------------------------------------------------------- version
{
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  ok(pkg.version === GAME_VERSION, `GAME_VERSION ${GAME_VERSION} matches package.json ${pkg.version}`);
  const gradle = readFileSync(new URL('../android/app/build.gradle', import.meta.url), 'utf8');
  ok(gradle.includes(`versionName "${GAME_VERSION}"`), 'android versionName in step');
}

console.log(`[test-practical] ALL PASS: ${checks} checks (key bindings, controller, menu focus, run history, comfort settings, error log, version).`);
