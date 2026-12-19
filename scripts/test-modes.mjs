// Tests for the new class, challenge modes, daily modifiers, login streak,
// tutorial and save migration. Run: node --experimental-strip-types scripts/test-modes.mjs
import assert from 'node:assert/strict';

import { CLASSES, MOVES } from '../src/data/classes.ts';
import { EQUIPMENT_TEMPLATES } from '../src/data/equipment.ts';
import { FIXED_DT } from '../src/data/constants.ts';
import { CombatWorld } from '../src/engine/world.ts';
import {
  CHALLENGES,
  CHALLENGE_DIFFICULTY_META,
  TRIAL_MEDALS,
  advanceChallenge,
  applyChallengeResult,
  createChallengeRun,
  formatSeconds,
  getChallengeDifficultyDef,
  getChallengeStageModifier,
  getStagePlan,
  getTrialMedal,
} from '../src/systems/challenge.ts';
import {
  DAILY_MODIFIERS,
  STREAK_CAP,
  getDailyModifier,
  getDailySupply,
  nextLoginStreak,
} from '../src/systems/daily-modifiers.ts';
import { createDefaultSave, normalizeSave } from '../src/systems/meta-save.ts';
import { ACHIEVEMENTS, evaluateAchievements } from '../src/systems/achievements.ts';
import { TutorialTracker, TUTORIAL_STEPS } from '../src/systems/tutorial.ts';
import { botInput, makeLoadout, playRoom } from './playtest-lib.mjs';

const neutral = { left: false, right: false, up: false, down: false, jump: false, attack: false, dash: false };
const noop = { onToast() {}, onRoomCleared() {}, onBossCleared() {}, onGameOver() {} };

function testWardenClass() {
  const w = CLASSES.warden;
  assert.ok(w, 'warden exists');
  assert.equal(w.id, 'warden');
  for (const id of [...w.comboMoves, w.dashMove, w.airMove, w.evadeMove, ...w.skills.map((s) => s.moveId)]) {
    assert.ok(MOVES[id], `warden move ${id} defined`);
    assert.ok(id.startsWith('wd_'), `warden move ${id} uses its own prefix`);
  }
  assert.equal(w.skills.length, 5, 'four skills plus awakening');
  assert.equal(w.skills.filter((s) => s.requiresAwakening).length, 1, 'one awakening');
  assert.equal(w.portrait, 'portrait-warden', 'warden uses dedicated portrait');
  assert.equal(w.sprites.idle, 'hero-warden-idle', 'warden uses dedicated halberd sprite');
  // Balance sanity: tankiest class, but not the hardest hitter.
  const others = ['berserker', 'blademaster', 'elementalist'].map((id) => CLASSES[id]);
  assert.ok(others.every((c) => w.maxHp >= c.maxHp), 'warden has the most HP');
  assert.ok(w.baseAtk < CLASSES.berserker.baseAtk, 'warden hits softer than berserker');
  assert.ok(
    EQUIPMENT_TEMPLATES.some((t) => t.classRestriction === 'warden'),
    'warden has a class weapon',
  );
}

function testWardenPlaysThroughRooms() {
  for (const [roomMode, act] of [['combat', 1], ['combat', 3], ['boss', 1]]) {
    const r = playRoom({ classId: 'warden', difficultyId: 'normal', roomMode, act, layer: roomMode === 'boss' ? 5 : 2, seed: 7, ...makeLoadout('warden', act) });
    assert.equal(r.nonFinite, null, `warden ${roomMode} ${act}: finite state`);
    assert.ok(r.cleared, `warden clears ${roomMode} act ${act}`);
    assert.ok(r.skillsCast > 0, `warden casts skills in ${roomMode} ${act}`);
  }
}

function testEveryClassBotSmoke() {
  for (const classId of Object.keys(CLASSES)) {
    const r = playRoom({ classId, difficultyId: 'normal', roomMode: 'combat', act: 1, layer: 2, seed: 3, ...makeLoadout(classId, 1) });
    assert.equal(r.nonFinite, null, `${classId}: finite`);
    assert.ok(r.cleared, `${classId} clears a first-act room`);
  }
}

function testBossPair() {
  const w = new CombatWorld({ seed: 5, classId: 'warden', difficultyId: 'normal', roomMode: 'boss', act: 3, layer: 5, bossPair: true, callbacks: noop });
  const firstBosses = w.enemies.filter((e) => e.isBoss);
  assert.deepEqual(firstBosses.map((b) => b.enemyId), ['boss_tau'], 'the Minotaur King opens the finale alone');
  // The Abyss Lord joins once the King drops to half HP.
  const tau = firstBosses[0];
  tau.hp = Math.floor(tau.maxHp * 0.5);
  w.step(FIXED_DT, neutral);
  const bosses = w.enemies.filter((e) => e.isBoss && e.hp > 0);
  assert.equal(bosses.length, 2, 'both bosses fight together in the second half');
  assert.deepEqual(new Set(bosses.map((b) => b.enemyId)), new Set(['boss_tau', 'boss_abyss_lord']));
  // Killing the King before the Lord arrives must not end the room early.
  const early = new CombatWorld({ seed: 6, classId: 'warden', difficultyId: 'normal', roomMode: 'boss', act: 3, layer: 5, bossPair: true, callbacks: noop });
  for (const e of early.enemies) e.hp = 0;
  for (let i = 0; i < 5; i++) early.step(FIXED_DT, neutral);
  assert.ok(early.enemies.some((e) => e.enemyId === 'boss_abyss_lord' && e.hp > 0), 'the Lord still arrives');
  assert.equal(early.roomCleared, false, 'room not cleared before the Lord falls');
  // And it comes on a timer even if the King is never touched.
  const timed = new CombatWorld({ seed: 7, classId: 'warden', difficultyId: 'normal', roomMode: 'boss', act: 3, layer: 5, bossPair: true, callbacks: noop });
  for (let i = 0; i < Math.ceil(21 / FIXED_DT); i++) {
    timed.player.hp = timed.player.maxHp;
    timed.step(FIXED_DT, neutral);
  }
  assert.ok(timed.enemies.some((e) => e.enemyId === 'boss_abyss_lord'), 'the Lord arrives after 20 seconds');
  const soloAct3 = new CombatWorld({ seed: 5, classId: 'warden', difficultyId: 'normal', roomMode: 'boss', act: 3, layer: 5, callbacks: noop });
  assert.ok(soloAct3.enemies.some((e) => e.enemyId === 'boss_iron_fortress'), 'Act 3 boss is Iron Fortress');
  const solo = new CombatWorld({ seed: 5, classId: 'warden', difficultyId: 'normal', roomMode: 'boss', act: 5, layer: 5, callbacks: noop });
  const soloLord = solo.enemies.find((e) => e.enemyId === 'boss_abyss_lord');
  const pairLord = bosses.find((e) => e.enemyId === 'boss_abyss_lord');
  assert.ok(pairLord.maxHp < soloLord.maxHp, 'paired bosses have reduced HP');
  for (let i = 0; i < 600; i++) w.step(FIXED_DT, neutral);
  assert.ok(Number.isFinite(w.player.hp), 'pair fight stays finite');
}

function testChallengeFlow() {
  for (const kind of ['boss_rush', 'time_trial']) {
    let st = createChallengeRun(kind);
    assert.equal(st.stages, CHALLENGES[kind].stages.length);
    let finished = false;
    let n = 0;
    while (!finished) {
      assert.ok(getStagePlan(st), `${kind} stage ${n} has a plan`);
      ({ state: st, finished } = advanceChallenge(st, 30.25));
      n += 1;
    }
    assert.equal(n, CHALLENGES[kind].stages.length);
    assert.equal(getStagePlan(st), null);
    assert.ok(Math.abs(st.elapsed - 30.25 * n) < 0.01);
  }
  // Bad stage time doesn't poison the total.
  assert.equal(advanceChallenge(createChallengeRun('time_trial'), NaN).state.elapsed, 0);
  // Time trial stages are fixed layouts.
  assert.ok(CHALLENGES.time_trial.stages.every((s) => Number.isFinite(s.seed)));
  assert.ok(CHALLENGES.boss_rush.stages.at(-1).bossPair, 'boss rush ends on the pair');
  assert.ok(CHALLENGES.boss_rush.boonAtStart, 'boss rush opens with a boon pick');
  assert.ok(!CHALLENGES.time_trial.boonAtStart, 'time trial has no boons');

  // v3.0.0: 5-Act All-Star Boss Rush & 5-Act Campaign Time Trial with 4-tier medals
  assert.equal(CHALLENGES.boss_rush.stages.length, 5, 'boss rush spans 5 acts');
  assert.equal(CHALLENGES.time_trial.stages.length, 5, 'time trial spans 5 acts');
  assert.deepEqual(
    CHALLENGES.boss_rush.stages.map((s) => s.bossId),
    ['boss_tau', 'boss_astral_phantom', 'boss_iron_fortress', 'boss_frost_archon', 'boss_abyss_lord'],
    'boss rush features each Act boss in order',
  );
  assert.deepEqual(CHALLENGES.boss_rush.stages.map((s) => s.act), [1, 2, 3, 4, 5]);
  assert.deepEqual(CHALLENGES.time_trial.stages.map((s) => s.act), [1, 2, 3, 4, 5]);
  assert.equal(new Set(CHALLENGES.time_trial.stages.map((s) => s.seed)).size, 5, 'time trial seeds are unique');
  assert.equal(CHALLENGES.boss_rush.stages.filter((s) => s.bossPair).length, 1, 'only the finale is a twin-lord pair');
  assert.deepEqual(TRIAL_MEDALS.map((m) => m.id), ['platinum', 'gold', 'silver', 'bronze'], '4-tier medals');
  for (let i = 1; i < TRIAL_MEDALS.length; i++) {
    assert.ok(TRIAL_MEDALS[i].maxSeconds > TRIAL_MEDALS[i - 1].maxSeconds, 'medal thresholds ascend');
    assert.ok(TRIAL_MEDALS[i].crystals < TRIAL_MEDALS[i - 1].crystals, 'faster medals pay more');
  }

  assert.equal(getTrialMedal(60), 'platinum');
  assert.equal(getTrialMedal(TRIAL_MEDALS[0].maxSeconds), 'platinum');
  assert.equal(getTrialMedal(150), 'gold');
  assert.equal(getTrialMedal(TRIAL_MEDALS[1].maxSeconds), 'gold');
  assert.equal(getTrialMedal(200), 'silver');
  assert.equal(getTrialMedal(TRIAL_MEDALS[2].maxSeconds), 'silver');
  assert.equal(getTrialMedal(9999), 'bronze');
  assert.equal(formatSeconds(83.4), '1:23.4');
}

function testChallengeRewards() {
  const save = createDefaultSave();
  const first = applyChallengeResult(save, 'time_trial', 'warden', 80, '2026-12-13');
  assert.equal(first.result.medal, 'platinum');
  assert.ok(first.result.isNewBest);
  assert.equal(first.save.records.trialBest.warden, 80);
  assert.equal(first.save.stats.trialClears, 1);
  // Platinum on the first try cascades bronze + silver + gold + platinum medal bonuses once each.
  const medalCrystals = TRIAL_MEDALS.reduce((a, m) => a + m.crystals, 0);
  const expected = CHALLENGES.time_trial.clearReward.crystals + CHALLENGES.time_trial.firstClearBonusCrystals + medalCrystals;
  assert.equal(first.result.crystalReward, expected);
  assert.equal(first.save.abyssCrystals - save.abyssCrystals, expected);

  // Same day, slower run: no daily bonus, no repeat medals, best kept.
  const again = applyChallengeResult(first.save, 'time_trial', 'warden', 120, '2026-12-13');
  assert.equal(again.result.crystalReward, CHALLENGES.time_trial.clearReward.crystals);
  assert.equal(again.result.isNewBest, false);
  assert.equal(again.save.records.trialBest.warden, 80);

  // Next day pays the daily bonus again and prunes the old marker.
  const nextDay = applyChallengeResult(again.save, 'time_trial', 'warden', 120, '2026-12-14');
  assert.ok(nextDay.result.crystalReward > CHALLENGES.time_trial.clearReward.crystals);
  assert.equal(nextDay.save.records.medals.filter((m) => m.startsWith('time_trial_day_')).length, 1);

  // Best times are per class.
  const br = applyChallengeResult(nextDay.save, 'boss_rush', 'elementalist', 200, '2026-12-14');
  assert.equal(br.save.records.bossRushBest.elementalist, 200);
  assert.equal(br.save.records.bossRushBest.warden, undefined);
  assert.equal(br.save.stats.bossRushClears, 1);
  assert.ok(evaluateAchievements(br.save).save.unlockedAchievements.includes('ach_boss_rush_1'));
}

function testMasterDifficulty() {
  assert.deepEqual(Object.keys(CHALLENGE_DIFFICULTY_META).sort(), ['master', 'standard']);
  assert.equal(getChallengeDifficultyDef('standard').hpMult, 1);
  assert.equal(getChallengeDifficultyDef('master').hpMult, 1.55);
  assert.equal(getChallengeDifficultyDef('master').atkMult, 1.42);
  assert.equal(getChallengeDifficultyDef('master').rewardMult, 1.6);
  assert.equal(getChallengeDifficultyDef('master').bonusReforgeCores, 1);
  assert.equal(getChallengeDifficultyDef(undefined).id, 'standard');

  const finale = CHALLENGES.boss_rush.stages[4];
  const std = getChallengeStageModifier(finale, 'standard');
  const mst = getChallengeStageModifier(finale, 'master');
  assert.equal(std.enemyHpMult, 0.78);
  assert.equal(std.enemyAtkMult, 1);
  assert.ok(Math.abs(mst.enemyHpMult - 0.78 * 1.55) < 0.001);
  assert.equal(mst.enemyAtkMult, 1.42);

  const save = createDefaultSave();
  const stdRun = applyChallengeResult(save, 'boss_rush', 'warden', 300, '2026-12-13');
  assert.equal(stdRun.result.difficulty, 'standard');
  assert.equal(stdRun.result.reforgeCoreReward, 0);
  assert.equal(stdRun.result.medal, null, 'boss rush has no time medals');

  const masterBr = applyChallengeResult(save, 'boss_rush', 'warden', 300, '2026-12-13', 'master');
  assert.equal(masterBr.result.difficulty, 'master');
  assert.equal(masterBr.result.reforgeCoreReward, 1);
  assert.equal(masterBr.result.goldReward, Math.round(CHALLENGES.boss_rush.clearReward.gold * 1.6));
  assert.equal(
    masterBr.result.crystalReward,
    Math.round(CHALLENGES.boss_rush.clearReward.crystals * 1.6) + Math.round(CHALLENGES.boss_rush.firstClearBonusCrystals * 1.6),
    'master pays 1.6x clear + 1.6x daily bonus',
  );
  assert.ok(masterBr.result.crystalReward > stdRun.result.crystalReward);
  assert.equal((masterBr.save.reforgeCores ?? 0) - (save.reforgeCores ?? 0), 1);
  assert.equal(masterBr.save.records.bossRushMasterBest.warden, 300);
  assert.equal(masterBr.save.records.bossRushBest.warden, undefined, 'master time never pollutes the standard board');
  assert.ok(masterBr.save.records.medals.includes('boss_rush_master_clear'));
  assert.ok(masterBr.save.records.medals.includes('boss_rush_master_day_2026-12-13'));

  const masterTt = applyChallengeResult(save, 'time_trial', 'archer', 120, '2026-12-13', 'master');
  assert.equal(masterTt.save.records.timeTrialMasterBest.archer, 120);
  assert.equal(masterTt.save.records.trialBest.archer, undefined);
  assert.equal(masterTt.result.medal, 'platinum');
  assert.ok(masterTt.save.records.medals.includes('time_trial_master_clear'));
  assert.ok(masterTt.save.records.medals.includes('trial_platinum'));
  assert.equal(masterTt.save.stats.trialClears, 1);
  // Master best is its own record: a slower master run keeps the best
  const slower = applyChallengeResult(masterTt.save, 'time_trial', 'archer', 200, '2026-12-13', 'master');
  assert.equal(slower.result.isNewBest, false);
  assert.equal(slower.save.records.timeTrialMasterBest.archer, 120);
  assert.equal(slower.result.previousBest, 120);
  const ev = evaluateAchievements(masterTt.save);
  assert.ok(Array.isArray(ev.save.unlockedAchievements));
}

function testDailyModifiers() {
  assert.ok(DAILY_MODIFIERS.length >= 5);
  const seen = new Set();
  let prev = null;
  const d = new Date('2026-01-01T00:00:00Z');
  for (let i = 0; i < 120; i++) {
    const date = d.toISOString().slice(0, 10);
    const m = getDailyModifier(date);
    assert.equal(getDailyModifier(date).id, m.id, 'deterministic');
    if (prev) assert.notEqual(m.id, prev, `${date} repeats yesterday`);
    prev = m.id;
    seen.add(m.id);
    d.setUTCDate(d.getUTCDate() + 1);
  }
  assert.equal(seen.size, DAILY_MODIFIERS.length, 'every modifier shows up over four months');
  assert.ok(getDailyModifier('not-a-date'), 'bad date still returns a modifier');

  // The modifier actually changes the room.
  const tough = DAILY_MODIFIERS.find((m) => m.room.enemyHpMult > 1);
  assert.ok(tough, 'a modifier raises enemy HP');
  const base = new CombatWorld({ seed: 9, classId: 'warden', difficultyId: 'normal', roomMode: 'combat', act: 1, layer: 2, callbacks: noop });
  const mod = new CombatWorld({ seed: 9, classId: 'warden', difficultyId: 'normal', roomMode: 'combat', act: 1, layer: 2, modifier: tough.room, callbacks: noop });
  assert.ok(mod.enemies[0].maxHp > base.enemies[0].maxHp, 'enemy HP scaled');
}

function testLoginStreak() {
  assert.equal(nextLoginStreak(null, '2026-12-13', 0), 1);
  assert.equal(nextLoginStreak('2026-12-12', '2026-12-13', 3), 4);
  assert.equal(nextLoginStreak('2026-12-13', '2026-12-13', 3), 3);
  assert.equal(nextLoginStreak('2026-12-10', '2026-12-13', 6), 7, 'missed days keep cumulative progress');
  assert.equal(nextLoginStreak('2026-12-31', '2027-01-01', 2), 3, 'year boundary');
  assert.ok(getDailySupply(2).gold > getDailySupply(1).gold);
  assert.deepEqual(getDailySupply(STREAK_CAP + 20), getDailySupply(STREAK_CAP), 'caps at a week');
  assert.ok(getDailySupply(STREAK_CAP).crystals > getDailySupply(STREAK_CAP - 1).crystals, 'day 7 bonus');
}

function testSaveMigration() {
  // A save from before this update: no records, tutorial, haptics or streak.
  const legacy = normalizeSave({
    stats: { runsStarted: 4, totalKills: 50 },
    perks: { dailySupplyDate: '2026-12-01' },
    settings: { quality: 'low' },
  });
  assert.equal(legacy.tutorial.combatDone, true, 'existing players skip the tutorial');
  assert.equal(legacy.settings.haptics, true);
  assert.equal(legacy.settings.quality, 'low');
  assert.equal(legacy.perks.loginStreak, 0);
  assert.deepEqual(legacy.records.medals, []);
  assert.equal(legacy.stats.bossRushClears, 0);
  assert.equal(legacy.stats.totalKills, 50);
  assert.equal(legacy.records.contraUnlockedStage, 1, 'legacy saves default Contra stage unlock to 1');
  assert.deepEqual(legacy.records.contraBestScores, {}, 'legacy saves default Contra scores cleanly');

  const fresh = normalizeSave({});
  assert.equal(fresh.tutorial.combatDone, false, 'new players get the tutorial');

  const junk = normalizeSave({
    stats: { totalKills: 'lots', trialClears: -3 },
    records: { trialBest: { warden: 'fast', berserker: 90 }, bossRushBest: null, medals: [1, 'trial_gold'] },
    perks: { loginStreak: Infinity },
  });
  assert.equal(junk.stats.totalKills, 0);
  assert.equal(junk.stats.trialClears, 0);
  assert.equal(junk.records.trialBest.warden, undefined);
  assert.equal(junk.records.trialBest.berserker, 90);
  assert.deepEqual(junk.records.medals, ['trial_gold']);
  assert.ok(Number.isFinite(junk.perks.loginStreak));
}

function testAchievements() {
  assert.equal(Object.keys(CLASSES).length, 10, 'v2.0 has 10 playable classes');
  assert.equal(ACHIEVEMENTS.length, 38, 'v3.0.0 has 38 achievements');
  const ids = new Set(ACHIEVEMENTS.map((a) => a.id));
  assert.equal(ids.size, ACHIEVEMENTS.length, 'unique ids');
  const stats = createDefaultSave().stats;
  for (const a of ACHIEVEMENTS) assert.ok(a.statKey in stats, `${a.id} reads a real stat`);
}

function testTutorial() {
  const world = { player: { skillCooldowns: {} } };
  const t = new TutorialTracker(false);
  let view = t.update(world, neutral, FIXED_DT);
  assert.equal(view.index, 0);
  assert.equal(view.total, TUTORIAL_STEPS.length);
  for (let i = 0; i < 60; i++) view = t.update(world, { ...neutral, right: true }, FIXED_DT);
  assert.equal(view.index, 1, 'moving completes step 1');
  for (let i = 0; i < 40; i++) view = t.update(world, { ...neutral, attack: i % 2 === 0 }, FIXED_DT);
  assert.equal(view.index, 2, 'three attacks complete step 2');
  world.player.skillCooldowns = { wd_skill1: 3 };
  for (let i = 0; i < 20; i++) view = t.update(world, neutral, FIXED_DT);
  assert.equal(view.index, 3, 'casting a skill completes step 3');
  let res = view;
  for (let i = 0; i < 30 && res !== 'done'; i++) res = t.update(world, { ...neutral, dash: i === 0 }, FIXED_DT);
  assert.equal(res, 'done', 'evading finishes the tutorial');
  assert.notEqual(new TutorialTracker(true).update(world, neutral, 0).text, TUTORIAL_STEPS[0].keyboard, 'touch text differs');
}

function testFeelHooks() {
  let hurts = 0;
  const w = new CombatWorld({
    seed: 2,
    classId: 'elementalist',
    difficultyId: 'normal',
    roomMode: 'combat',
    act: 3,
    layer: 2,
    callbacks: { ...noop, onPlayerHurt: () => { hurts += 1; } },
  });
  const st = { skillsCast: 0, potionsUsed: 0 };
  for (let i = 0; i < 60 * 30 && hurts === 0; i++) w.step(FIXED_DT, botInput(w, i, st));
  assert.ok(hurts > 0, 'fighting in act 3 gets the player hit');
  assert.ok(w.hurtFlashTimer > 0, 'hurt flash set');
  w.triggerSlowmo(0.5);
  const before = w.simTime;
  w.step(FIXED_DT, neutral);
  assert.ok(w.simTime - before < FIXED_DT * 0.5, 'slow motion slows simulation time');
}

testWardenClass();
testWardenPlaysThroughRooms();
testEveryClassBotSmoke();
testBossPair();
testChallengeFlow();
testChallengeRewards();
testMasterDifficulty();
testDailyModifiers();
testLoginStreak();
testSaveMigration();
testAchievements();
testTutorial();
testFeelHooks();
console.log(`[test-modes] ALL PASS: ${Object.keys(CLASSES).length} classes, ${Object.keys(CHALLENGES).length} challenge modes, ${DAILY_MODIFIERS.length} daily modifiers, ${ACHIEVEMENTS.length} achievements.`);
