// Round-3 systems: covenants, event rooms, camp facilities, codex, weekly seed,
// elite affixes and save migration. Pure logic, runs under node --experimental-strip-types.
import assert from 'node:assert/strict';
import {
  COVENANTS,
  COVENANT_IDS,
  MAX_HEAT,
  computeCovenantEffect,
  covenantClearShards,
  mergeModifiers,
  sanitizeCovenants,
} from '../src/systems/covenants.ts';
import {
  MAP_EVENT_IDS,
  applyEventOutcome,
  describeEvent,
  pickEvent,
  resolveEvent,
} from '../src/systems/events.ts';
import {
  CAMP_COSTS,
  CAMP_FACILITY_IDS,
  applyWeeklyResult,
  codexEntries,
  codexProgress,
  computeCampBonuses,
  discountedPrice,
  getIsoWeekKey,
  mergeCodex,
  upgradeCampFacility,
  weeklyCovenants,
  weeklySeed,
} from '../src/systems/progression.ts';
import { ELITE_AFFIX_IDS, absorbWithShield, rollEliteAffixes } from '../src/systems/elite-affixes.ts';
import { createDefaultSave, normalizeSave } from '../src/systems/meta-save.ts';
import { createSeededRng, generateRunMap } from '../src/systems/map.ts';
import { ACHIEVEMENTS, evaluateAchievements, recordAchievementMedal } from '../src/systems/achievements.ts';
import { CombatWorld } from '../src/engine/world.ts';
import { createDefaultBoonMods, FIXED_DT } from '../src/data/constants.ts';

function testCovenants() {
  assert.equal(COVENANT_IDS.length, 8);
  assert.equal(MAX_HEAT, COVENANT_IDS.reduce((s, id) => s + COVENANTS[id].heat, 0));
  const none = computeCovenantEffect([]);
  assert.equal(none.heat, 0);
  assert.equal(none.goldMult, 1);
  assert.equal(none.bonusDropChance, 0);

  const eff = computeCovenantEffect(['fury', 'ironhide', 'swiftfoe', 'drought', 'no_revive', 'sluggish']);
  assert.equal(eff.heat, 2 + 2 + 1 + 1 + 3 + 1);
  assert.ok(Math.abs(eff.room.enemyAtkMult - 1.25) < 1e-9);
  assert.ok(Math.abs(eff.room.enemyHpMult - 1.35) < 1e-9);
  assert.ok(Math.abs(eff.room.enemySpeedMult - 1.25) < 1e-9);
  assert.equal(eff.room.cdrPct, -0.2);
  assert.equal(eff.potionDelta, -1);
  assert.equal(eff.campHealMult, 0.5);
  assert.equal(eff.noRevive, true);
  assert.ok(eff.goldMult > 1.7 && eff.crystalMult > 1.99);
  assert.ok(eff.bonusDropChance <= 0.6);

  // Camp shrine scales the reward, not the penalty.
  const boosted = computeCovenantEffect(['fury'], 0.3);
  assert.ok(boosted.goldMult > computeCovenantEffect(['fury']).goldMult);
  assert.equal(boosted.room.enemyAtkMult, 1.25);

  // Daily modifier and covenants stack.
  const merged = mergeModifiers(
    { enemyHpMult: 1.2, enemyAtkMult: 1, playerAtkPct: 0.3, playerHpMult: 1, chillChance: 0, cdrPct: 0.1, lifestealPct: 0 },
    { enemyHpMult: 1.35, cdrPct: -0.2, eliteAffixBonus: 1 },
  );
  assert.ok(Math.abs(merged.enemyHpMult - 1.62) < 1e-9);
  assert.ok(Math.abs(merged.cdrPct + 0.1) < 1e-9);
  assert.equal(merged.playerAtkPct, 0.3);
  assert.equal(merged.eliteAffixBonus, 1);

  assert.deepEqual(sanitizeCovenants(['fury', 'fury', 'bogus', 3, 'glass']), ['fury', 'glass']);
  assert.equal(covenantClearShards(0), 0);
  assert.ok(covenantClearShards(10) >= 20);
}

function testEvents() {
  const ctx = { act: 2, gold: 300, hpRatio: 0.9, potions: { hp: 2, mp: 2 }, potionMax: 3, shopDiscount: 0 };
  // Deterministic per seed + node.
  assert.equal(pickEvent(1234, 'a1_l2_c1'), pickEvent(1234, 'a1_l2_c1'));
  const seen = new Set();
  for (let i = 0; i < 400; i++) seen.add(pickEvent(i, 'a1_l2_c0'));
  assert.equal(MAP_EVENT_IDS.length, 14, 'v3.0.0 ships 14 events');
  assert.equal(seen.size, MAP_EVENT_IDS.length, 'all events can appear');

  for (const id of MAP_EVENT_IDS) {
    const view = describeEvent(id, ctx);
    assert.ok(view.options.length >= 2, `${id} has choices`);
    assert.ok(view.options.some((o) => o.id === 'leave'));
    for (const o of view.options) {
      if (o.disabled) continue;
      const a = resolveEvent(id, o.id, ctx, 99, 'a2_l2_c1');
      const b = resolveEvent(id, o.id, ctx, 99, 'a2_l2_c1');
      assert.deepEqual(a, b, `${id}/${o.id} outcome is seeded`);
    }
  }

  // Costs are enforced.
  const broke = { ...ctx, gold: 10, hpRatio: 0.1, potions: { hp: 0, mp: 0 } };
  assert.equal(resolveEvent('wandering_merchant', 'revive', broke, 1, 'n'), null);
  assert.equal(resolveEvent('blood_pact', 'relic', broke, 1, 'n'), null);
  assert.equal(resolveEvent('lost_adventurer', 'heal', broke, 1, 'n'), null);
  assert.ok(resolveEvent('abyss_spring', 'drink', broke, 1, 'n'));
  assert.equal(resolveEvent('wandering_merchant', 'revive', { ...ctx, noRevive: true }, 1, 'n'), null);

  // Nothing is sold or offered that can't be used: full potions and full HP grey options out.
  const stocked = { ...ctx, hpRatio: 1, potions: { hp: 5, mp: 5 }, potionMax: 3 };
  assert.equal(resolveEvent('wandering_merchant', 'potions', stocked, 1, 'n'), null, 'no potion sale when full');
  assert.equal(resolveEvent('abyss_spring', 'fill', stocked, 1, 'n'), null, 'no refill when both full');
  assert.equal(resolveEvent('abyss_spring', 'drink', stocked, 1, 'n'), null, 'no drink at full HP');
  assert.ok(resolveEvent('abyss_spring', 'fill', { ...stocked, potions: { hp: 5, mp: 2 } }, 1, 'n'), 'refill allowed if one kind has room');

  // Merchant hall discount reaches the event merchant.
  const disc = resolveEvent('wandering_merchant', 'potions', { ...ctx, shopDiscount: 0.2 }, 1, 'n');
  assert.equal(disc.gold, -discountedPrice(120, 0.2));

  // Applying an outcome keeps the run in range.
  const run = { gold: 50, crystalsEarned: 0, shardsEarned: 0, hpRatio: 0.2, potions: { hp: 0, mp: 4 }, potionMax: 3, reviveCoins: 0 };
  const after = applyEventOutcome(run, { gold: -100, crystals: 5, shards: 3, hpRatio: -0.5, potions: { hp: -1, mp: 3 }, reviveCoins: 1, followUp: null, message: '', tone: 'info' });
  assert.equal(after.gold, 0);
  assert.equal(after.hpRatio, 0.05);
  assert.equal(after.potions.hp, 0);
  assert.equal(after.potions.mp, 5);
  assert.equal(after.shardsEarned, 3);

  // Chest: both branches happen across seeds, trap never kills.
  let gold = 0;
  let trap = 0;
  for (let i = 0; i < 200; i++) {
    const o = resolveEvent('chest', 'open', ctx, i, 'x');
    if (o.gold > 0) gold++;
    else trap++;
    assert.ok(o.hpRatio >= -0.2);
  }
  assert.ok(gold > trap && trap > 20, `chest odds look right (${gold}/${trap})`);
}

function testMapHasEvents() {
  let events = 0;
  for (let i = 1; i <= 20; i++) {
    const map = generateRunMap({ seed: i });
    events += Object.values(map.nodes).filter((n) => n.type === 'event').length;
    for (const n of Object.values(map.nodes)) assert.ok(n.label, 'every node has a label');
  }
  assert.ok(events >= 20 * 3, `event nodes appear (${events})`);
}

function testCamp() {
  let save = createDefaultSave();
  assert.equal(save.abyssShards, 0);
  assert.equal(upgradeCampFacility(save, 'watchtower').ok, false);
  save = { ...save, abyssShards: 1000 };
  for (const id of CAMP_FACILITY_IDS) {
    for (let i = 0; i < 3; i++) {
      const r = upgradeCampFacility(save, id);
      assert.ok(r.ok, `${id} level ${i + 1}`);
      save = r.save;
    }
    assert.equal(upgradeCampFacility(save, id).ok, false, 'max level');
  }
  const spent = CAMP_FACILITY_IDS.length * CAMP_COSTS.reduce((a, b) => a + b, 0);
  assert.equal(save.abyssShards, 1000 - spent);
  const b = computeCampBonuses(save.camp);
  assert.deepEqual(
    [b.extraHpPotions, b.extraMpPotions, b.startDrafts, b.extraRerolls, b.shopDiscount, b.covenantRewardPct, b.startAwakening],
    [1, 1, 2, 1, 0.2, 0.3, 65],
  );
  assert.ok(b.campRestBonus > 0);
  const zero = computeCampBonuses(createDefaultSave().camp);
  assert.equal(zero.startDrafts + zero.extraHpPotions + zero.startAwakening, 0);
}

function testCodex() {
  let save = createDefaultSave();
  const enemies = codexEntries('enemies');
  const half = Object.fromEntries(enemies.slice(0, Math.ceil(enemies.length / 2)).map((e) => [e.id, 2]));
  const res = mergeCodex(save, { killsByEnemy: half, affixes: ['shielded'], itemTemplateIds: [], boonIds: [] });
  save = res.save;
  assert.ok(codexProgress(save.codex, 'enemies').pct >= 50);
  assert.ok(res.granted.some((g) => g.id === 'enemies_25'));
  assert.ok(res.granted.some((g) => g.id === 'enemies_50'));
  assert.ok(save.abyssShards > 0 && save.abyssCrystals > createDefaultSave().abyssCrystals);
  // Milestones are granted once.
  const again = mergeCodex(save, { killsByEnemy: half });
  assert.equal(again.granted.length, 0);
  assert.equal(again.save.codex.enemies[enemies[0].id], 4, 'kill counts accumulate');
  // Every affix id is in the codex.
  assert.equal(codexEntries('affixes').length, ELITE_AFFIX_IDS.length);
}

function testWeekly() {
  assert.equal(getIsoWeekKey(new Date(2026, 11, 14)), '2026-W51');
  assert.equal(getIsoWeekKey(new Date(2021, 0, 3)), '2020-W53');
  assert.equal(getIsoWeekKey(new Date(2026, 0, 1)), '2026-W01');
  const wk = '2026-W51';
  assert.equal(weeklySeed(wk), weeklySeed(wk));
  assert.notEqual(weeklySeed(wk), weeklySeed('2026-W52'));
  const cov = weeklyCovenants(wk);
  assert.equal(cov.length, 2);
  assert.notEqual(cov[0], cov[1]);
  assert.ok(!cov.includes('no_revive'));
  const m1 = generateRunMap({ seed: weeklySeed(wk) });
  const m2 = generateRunMap({ seed: weeklySeed(wk) });
  assert.deepEqual(Object.values(m1.nodes).map((n) => n.type), Object.values(m2.nodes).map((n) => n.type));

  let save = createDefaultSave();
  const c0 = save.abyssCrystals;
  let r = applyWeeklyResult(save, wk, { seconds: 300, classId: 'warden', date: '2026-12-14' });
  assert.ok(r.firstClear && r.newBest && r.rank === 1);
  assert.equal(r.save.abyssCrystals, c0 + 50);
  save = r.save;
  r = applyWeeklyResult(save, wk, { seconds: 250, classId: 'berserker', date: '2026-12-15' });
  assert.ok(!r.firstClear && r.newBest && r.rank === 1);
  save = r.save;
  for (let i = 0; i < 6; i++) save = applyWeeklyResult(save, wk, { seconds: 400 + i, classId: 'blademaster', date: 'x' }).save;
  assert.equal(save.weekly.records[wk].length, 5);
  assert.equal(save.weekly.records[wk][0].seconds, 250);
  assert.equal(save.stats.weeklyClears, 8);
  // Old weeks are trimmed.
  for (let w = 1; w <= 12; w++) save = applyWeeklyResult(save, `2025-W${String(w).padStart(2, '0')}`, { seconds: 100, classId: 'warden', date: 'x' }).save;
  assert.ok(Object.keys(save.weekly.records).length <= 8);
  assert.ok(save.weekly.records[wk], 'current week kept');
}

function testAffixes() {
  const rng = createSeededRng(7);
  let act1None = 0;
  for (let i = 0; i < 200; i++) {
    const a1 = rollEliteAffixes(rng, 1, 0);
    if (a1.length === 0) act1None++;
    const a3 = rollEliteAffixes(rng, 3, 2);
    assert.equal(new Set(a3).size, a3.length, 'no duplicate affixes');
    assert.ok(a3.length >= 3);
  }
  assert.ok(act1None > 40 && act1None < 160, 'act 1 elites sometimes have no affix');
  const target = { shieldHp: 30, shieldMax: 30 };
  assert.equal(absorbWithShield(target, 20), 0);
  assert.equal(target.shieldHp, 10);
  assert.equal(absorbWithShield(target, 25), 15);
  assert.equal(target.shieldHp, 0);
  assert.equal(absorbWithShield({}, 12), 12);
}

function testCovenantWorld() {
  // Glass + swift foes reach the combat world through the room modifier.
  const base = { classId: 'berserker', difficultyId: 'normal', roomMode: 'combat', act: 2, layer: 1, seed: 42, mods: createDefaultBoonMods(), audio: null, callbacks: { onRoomCleared() {}, onBossCleared() {}, onGameOver() {}, onToast() {}, onAwakeningCutIn() {} } };
  const plain = new CombatWorld({ ...base });
  const cov = computeCovenantEffect(['glass', 'swiftfoe', 'elite_horde']);
  const hard = new CombatWorld({ ...base, modifier: cov.room });
  assert.ok(hard.player.maxHp < plain.player.maxHp, 'glass lowers max HP');
  for (let i = 0; i < 30; i++) {
    plain.step(FIXED_DT, { left: false, right: false, up: false, down: false, jump: false, attack: false, dash: false });
    hard.step(FIXED_DT, { left: false, right: false, up: false, down: false, jump: false, attack: false, dash: false });
  }
  const pe = plain.enemies.find((e) => !e.isBoss);
  const he = hard.enemies.find((e) => e.enemyId === pe?.enemyId && !e.isElite);
  if (pe && he && !pe.isElite) assert.ok(he.moveSpeedX > pe.moveSpeedX, 'swift foes are faster');
  const elites = hard.enemies.filter((e) => e.isElite && !e.isBoss && !e.isTreasure);
  for (const e of elites) assert.ok((e.eliteAffixes ?? []).length >= 2, 'elite horde adds an affix');
}

function testSaveMigration() {
  const old = { ...createDefaultSave() };
  delete old.abyssShards;
  delete old.covenant;
  delete old.camp;
  delete old.codex;
  delete old.weekly;
  const n = normalizeSave(old);
  assert.equal(n.abyssShards, 0);
  assert.deepEqual(n.covenant, { selected: [], bestHeatCleared: 0 });
  assert.equal(n.camp.watchtower, 0);
  assert.deepEqual(n.codex.items, []);
  assert.deepEqual(n.weekly.records, {});

  const junk = normalizeSave({
    abyssShards: -5,
    covenant: { selected: ['fury', 'nope'], bestHeatCleared: 'x' },
    camp: { watchtower: 9, supply_tent: -1, bogus: 3 },
    codex: { enemies: { goblin: 3, lugaru: -2 }, affixes: ['shielded', 4], items: null, boons: ['b'], claimed: [] },
    weekly: { records: { '2026-W51': [{ seconds: 120, classId: 'warden', date: 'd' }, { seconds: -1, classId: 'warden' }, { seconds: 50, classId: 'nobody' }], junk: [] }, rewarded: ['2026-W51'] },
  });
  assert.equal(junk.abyssShards, 0);
  assert.deepEqual(junk.covenant.selected, ['fury']);
  assert.equal(junk.camp.watchtower, 3);
  assert.equal(junk.camp.supply_tent, 0);
  assert.ok(!('bogus' in junk.camp));
  assert.deepEqual(junk.codex.enemies, { goblin: 3 });
  assert.deepEqual(junk.codex.affixes, ['shielded']);
  assert.equal(junk.weekly.records['2026-W51'].length, 1);
  assert.ok(!('junk' in junk.weekly.records));

  // New stats drive the new achievements.
  const s = createDefaultSave();
  const ev = evaluateAchievements({ ...s, stats: { ...s.stats, bestCovenantHeat: 10, eventsResolved: 10, affixElitesKilled: 30, weeklyClears: 1 } });
  for (const id of ['ach_covenant_4', 'ach_covenant_10', 'ach_events_10', 'ach_affix_30', 'ach_weekly_1']) {
    assert.ok(ev.save.unlockedAchievements.includes(id), id);
  }
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, ACHIEVEMENTS.length);
}

function testV3SaveMigrationAndAchievements() {
  // A v2.0.0 save (no v3 fields at all) boots with safe v3.0.0 defaults and keeps legacy progress
  const v2 = normalizeSave({
    gold: 2400,
    abyssCrystals: 90,
    stats: { runsStarted: 12, runsCleared: 3, totalKills: 900 },
    records: { contraUnlockedStage: 4, contraBestScores: { 1: 12000, 2: 9000 }, medals: ['contra_clear_1'] },
  });
  assert.equal(v2.gold, 2400);
  assert.equal(v2.records.contraUnlockedStage, 4, 'legacy Iron Assault unlocks survive');
  assert.equal(v2.records.contraBestScores[1], 12000);
  assert.equal(v2.reforgeCores, 0);
  assert.deepEqual(v2.records.contraHardcoreClears, []);
  assert.equal(v2.records.contraArcadeBestStage, 0);
  assert.deepEqual(v2.records.heroTrialMaxFloor, {});
  assert.deepEqual(v2.records.bossRushMasterBest, {});
  assert.deepEqual(v2.records.timeTrialMasterBest, {});
  assert.equal(v2.records.endlessBestMutatorDepth, 0);
  assert.deepEqual(v2.coopConfig, { enabled: false, partnerClassId: 'gunner', controlMode: 'ai_buddy', roomCode: null });

  // Junk v3 data is sanitized and clamped
  const junk = normalizeSave({
    reforgeCores: -3,
    coopConfig: { enabled: 1, partnerClassId: 'nobody', controlMode: 'warp', roomCode: '  abc123xyz9999 ' },
    records: {
      contraUnlockedStage: 500,
      contraArcadeBestStage: 999,
      heroTrialMaxFloor: { warden: 9, ghost: 3, archer: 'x' },
      bossRushMasterBest: { warden: 321, ghost: 5, mecha: -1 },
    },
  });
  assert.equal(junk.reforgeCores, 0);
  assert.equal(junk.coopConfig.enabled, true);
  assert.equal(junk.coopConfig.partnerClassId, 'gunner');
  assert.equal(junk.coopConfig.controlMode, 'ai_buddy');
  assert.equal(junk.coopConfig.roomCode, 'ABC123XYZ999');
  assert.ok(junk.records.contraUnlockedStage <= 99);
  assert.ok(junk.records.contraArcadeBestStage <= 99);
  assert.equal(junk.records.heroTrialMaxFloor.warden, 5, 'trial floors clamp to 5');
  assert.equal(junk.records.heroTrialMaxFloor.ghost, undefined);
  assert.equal(junk.records.heroTrialMaxFloor.archer, undefined);
  assert.deepEqual(junk.records.bossRushMasterBest, { warden: 321 });

  // 9 new v3.0.0 achievements are driven by their records & medals
  const base = createDefaultSave();
  const before = evaluateAchievements(base).save.unlockedAchievements;
  for (const id of ['ach_assault_stage10', 'ach_assault_stage50', 'ach_assault_stage99', 'ach_assault_hardcore', 'ach_assault_arcade5', 'ach_hero_trial_f5', 'ach_endless_mutator_5', 'ach_cursed_relic_clear', 'ach_coop_clear']) {
    assert.ok(ACHIEVEMENTS.some((a) => a.id === id), `${id} registered`);
    assert.ok(!before.includes(id), `${id} locked on a fresh save`);
  }
  let s = { ...base, records: { ...base.records, contraUnlockedStage: 11 } };
  let ev = evaluateAchievements(s).save.unlockedAchievements;
  assert.ok(ev.includes('ach_assault_stage10') && !ev.includes('ach_assault_stage50'), 'Stage 10 clear unlocks only the first milestone');
  s = { ...base, records: { ...base.records, contraBestScores: { 99: 40000 } } };
  ev = evaluateAchievements(s).save.unlockedAchievements;
  assert.ok(ev.includes('ach_assault_stage99') && ev.includes('ach_assault_stage50'), 'Stage 99 score unlocks every Iron Assault milestone');
  s = { ...base, records: { ...base.records, contraHardcoreClears: [3], contraArcadeBestStage: 5, heroTrialMaxFloor: { mecha: 5 }, endlessBestMutatorDepth: 6 } };
  ev = evaluateAchievements(s).save.unlockedAchievements;
  for (const id of ['ach_assault_hardcore', 'ach_assault_arcade5', 'ach_hero_trial_f5', 'ach_endless_mutator_5']) assert.ok(ev.includes(id), `${id} unlocks from records`);
  s = recordAchievementMedal(recordAchievementMedal(base, 'cursed_relic_clear'), 'coop_clear');
  ev = evaluateAchievements(s).save.unlockedAchievements;
  assert.ok(ev.includes('ach_cursed_relic_clear') && ev.includes('ach_coop_clear'));
  assert.equal(recordAchievementMedal(s, 'coop_clear'), s, 'medal recording is idempotent');
}

testCovenants();
testEvents();
testMapHasEvents();
testCamp();
testCodex();
testWeekly();
testAffixes();
testCovenantWorld();
testSaveMigration();
testV3SaveMigrationAndAchievements();

// UI renderers are plain string builders: make sure every tab renders with an empty and a full save.
const { renderCovenantTab, renderCampTab, renderCodexTab } = await import('../src/ui/abyss-ui.ts');
const { describeEvent: dEv } = await import('../src/systems/events.ts');
{
  const empty = createDefaultSave();
  let full = { ...empty, abyssShards: 999, covenant: { selected: [...COVENANT_IDS], bestHeatCleared: 7 } };
  full = applyWeeklyResult(full, getIsoWeekKey(), { seconds: 321.5, classId: 'warden', date: '2026-12-14' }).save;
  full = mergeCodex(full, { killsByEnemy: { goblin: 3 }, affixes: ['shielded'], itemTemplateIds: ['wpn_iron_greatsword'], boonIds: [] }).save;
  for (const sv of [empty, full]) {
    for (const html of [renderCovenantTab(sv, true), renderCovenantTab(sv, false), renderCampTab(sv), renderCodexTab(sv, 'enemies'), renderCodexTab(sv, 'affixes'), renderCodexTab(sv, 'items'), renderCodexTab(sv, 'boons')]) {
      assert.ok(html.length > 200 && !html.includes('undefined') && !html.includes('NaN'), 'tab renders cleanly');
    }
  }
  assert.ok(renderCovenantTab(full, true).includes('5:21') || renderCovenantTab(full, true).includes('321'), 'weekly board shows the time');
  for (const id of MAP_EVENT_IDS) assert.ok(!JSON.stringify(dEv(id, { act: 1, gold: 0, hpRatio: 1, potions: { hp: 0, mp: 0 }, potionMax: 3, shopDiscount: 0 })).includes('undefined'));
}
// The campfire card states the heal the player will actually get.
{
  const { mountCampfireModal } = await import('../src/ui/map-ui.ts');
  const box = { innerHTML: '', querySelector: () => null };
  mountCampfireModal(box, { restHealPct: 0.225, hp: 10, maxHp: 100, mp: 10, maxMp: 100, onRest() {}, onTemper() {} });
  assert.ok(box.innerHTML.includes('恢复 23% 最大生命'), 'campfire text follows the real heal');
  mountCampfireModal(box, { hp: 10, maxHp: 100, mp: 10, maxMp: 100, onRest() {}, onTemper() {} });
  assert.ok(box.innerHTML.includes('恢复 45% 最大生命'), 'default heal text');
}

// A volatile elite's blast can't hurt the player once the room is already won.
{
  const { CombatWorld } = await import('../src/engine/world.ts');
  const { FIXED_DT } = await import('../src/data/constants.ts');
  const idle = { left: false, right: false, up: false, down: false, jump: false, attack: false, dash: false };
  const w = new CombatWorld({ seed: 3, classId: 'warden', difficultyId: 'normal', roomMode: 'combat', act: 1, layer: 2, callbacks: { onRoomCleared() {}, onBossCleared() {}, onGameOver() {}, onToast() {} } });
  w.totalWaves = 1;
  for (const e of w.enemies) e.hp = 0;
  w.pendingBlasts.push({ x: w.player.x, y: w.player.y, timer: 0.05, radius: 400, dmg: 99999 });
  w.player.invulnTimer = 0;
  const hp = w.player.hp;
  for (let i = 0; i < 10; i++) w.step(FIXED_DT, idle);
  assert.equal(w.player.hp, hp, 'leftover blast after the last kill deals no damage');
}

console.log(
  `[test-progression] ALL PASS: ${COVENANT_IDS.length} covenants, ${MAP_EVENT_IDS.length} events (4 chain/relic), ${CAMP_FACILITY_IDS.length} camp facilities, codex milestones, weekly seed board, ${ELITE_AFFIX_IDS.length} elite affixes, v2.0/v3.0 save migration, ${ACHIEVEMENTS.length} achievements.`,
);
