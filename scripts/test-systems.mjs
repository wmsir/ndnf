import assert from 'node:assert/strict';

import {
  BOONS,
  DUO_SYNERGIES,
  ELEMENT_BONDS,
} from '../src/data/boons.ts';
import {
  BOSS_VARIANT_META,
  ENEMIES,
  ENEMY_MOVES,
} from '../src/data/enemies.ts';
import { CLASSES } from '../src/data/classes.ts';
import { CLASS_ASPECTS } from '../src/data/aspects.ts';
import {
  MAP_EVENT_IDS,
  applyEventOutcome,
  describeEvent,
  pickEvent,
  resolveEvent,
} from '../src/systems/events.ts';
import {
  applyBleed,
  applyChillStack,
  getKillHasteAtkSpeedBonus,
  resolveAttackHit,
  tickActorStatuses,
  tickVoidRifts,
  triggerChainLightning,
  triggerDodgeLightningArc,
  triggerFrostShatter,
} from '../src/engine/combat.ts';
import { CombatWorld } from '../src/engine/world.ts';
import { getPlayerTrailLook, setPlayerLook } from '../src/render/renderer.ts';
import {
  EQUIPMENT_TEMPLATES,
  SET_BONUSES,
  computeEquipmentBonuses,
  createEquipmentFromTemplate,
  createStarterEquipment,
  generateEquipmentDrop,
  rollAffixes,
} from '../src/data/equipment.ts';
import {
  TALENT_NODES,
  canUpgradeTalent,
  computeTalentBonuses,
} from '../src/data/talents.ts';
import {
  createSeededRng,
  generateRunMap,
  getActNodesByLayer,
  getAvailableNodeIds,
  markNodeCleared,
  selectMapNode,
} from '../src/systems/map.ts';
import {
  aggregateBoonMods,
  countElementTags,
  getActiveElementBonds,
  getEligibleDuos,
  rollBoonDraft,
} from '../src/systems/boon-engine.ts';
import {
  composeWaveSpawns,
  computeCombatHint,
  computeCombatNavigation,
  computeDirectorState,
  getActDifficultyCurve,
  recommendNextNode,
  updateRunFlowRating,
} from '../src/systems/stage-director.ts';
import {
  attemptForge,
  generateShopInventory,
  getForgePreview,
  getWeaponAuraTier,
  salvageItem,
} from '../src/systems/loot-forge.ts';
import {
  applyRunResultsToSave,
  createDefaultSave,
  equipItem,
  loadSave,
  resetSave,
  saveGame,
  upgradeTalent,
} from '../src/systems/meta-save.ts';
import {
  BOUNTY_POOL,
  applyRunToEngagement,
  buildNextGoalNudge,
  buildRunHighlights,
  claimBountySlot,
  createDefaultEngagementState,
  getClassMasteryInfo,
  getComboFeverBonus,
} from '../src/systems/engagement.ts';
import {
  ACHIEVEMENTS,
  claimAchievementReward,
  claimAllAchievements,
  evaluateAchievements,
} from '../src/systems/achievements.ts';
import {
  ENDLESS_MUTATORS,
  aggregateEndlessMutatorMods,
  getEndlessMilestoneRewards,
  getEndlessMilestoneTwinBosses,
  getEndlessMutatorCountForDepth,
  isEndlessMilestoneDepth,
  recordEndlessMutatorDepth,
  rollEndlessMutators,
} from '../src/systems/endless.ts';
import {
  ALL_HERO_TRIAL_FLOORS,
  HERO_TRIAL_TOTAL_FLOORS,
  applyHeroTrialClear,
  getHeroTrialFloorsForClass,
  getHeroTrialMaxFloor,
  getHeroTrialSpec,
  isHeroTrialFloorUnlocked,
} from '../src/systems/hero-trials.ts';
import {
  RELICS,
  RELIC_MAP,
  aggregateRelicEffects,
  getRelicDef,
  rollRelicDraft,
} from '../src/data/relics.ts';
import { getReforgeCost, reforgeEquipmentAffixes } from '../src/systems/loot-forge.ts';
import { ACT_MAP_META } from '../src/systems/map.ts';
import { ACT_DIRECTOR_SPECS, generateRoomHazards } from '../src/systems/stage-director.ts';
import {
  CONTRA_MAX_BOMBS,
  CONTRA_SECTORS,
  CONTRA_SUB_MODES,
  getContraSectorForStage,
  getContraStagesBySector,
  getContraSubModeDef,
  CONTRA_MAX_LIVES,
  CONTRA_POWERUP_META,
  CONTRA_STAGE_COUNT,
  CONTRA_STAGES,
  CONTRA_WEAPON_DEFS,
  applyContraClearToSave,
  calcContraClearRewards,
  getContraStage,
} from '../src/systems/contra.ts';
import {
  ACT_COUNT,
  CONTRA_STAGE_W,
  FINAL_ACT,
  isFinalAct,
  FIXED_DT,
  FORGE_CONFIG,
  SAVE_STORAGE_KEY,
  createDefaultBoonMods,
} from '../src/data/constants.ts';

async function runTests() {
  // 1. Boons (40 total, 10 per element), Bonds & 8 Duo Synergies (6 Core + 2 Apex)
  assert.equal(BOONS.length, 40, `Expected 40 boons, got ${BOONS.length}`);
  assert.equal(new Set(BOONS.map((b) => b.id)).size, 40, 'All 40 boon IDs are unique');
  const elements = ['blood', 'thunder', 'frost', 'void'];
  for (const el of elements) {
    assert.equal(
      BOONS.filter((b) => b.element === el).length,
      10,
      `Expected 10 boons for ${el}`,
    );
    assert.ok(ELEMENT_BONDS[el], `Missing element bond for ${el}`);
  }
  const expectedDuoNames = [
    '血雷狂潮',
    '绝对零度裂隙',
    '冻血爆裂',
    '雷霆虚空',
    '血影穿心',
    '极寒雷暴',
    '天渊过载',
    '赤冬蚀月',
  ];
  assert.equal(DUO_SYNERGIES.length, 8);
  for (const name of expectedDuoNames) {
    assert.ok(
      DUO_SYNERGIES.some((d) => d.name === name),
      `Missing Duo Synergy: ${name}`,
    );
  }
  // Verify Apex Duos require 2+2 elements (not unlocked by 1+1)
  const onePlusOne = ['thunder_arc_spark', 'void_gravity_well', 'blood_crimson_edge', 'frost_biting_chill'];
  const eligible11 = getEligibleDuos(onePlusOne, []);
  assert.equal(eligible11.some((d) => d.id === 'duo_apex_overload'), false, 'Apex Overload requires 2+2');
  assert.equal(eligible11.some((d) => d.id === 'duo_apex_eclipse'), false, 'Apex Eclipse requires 2+2');
  const twoPlusTwo = [
    ...onePlusOne,
    'thunder_flash_step',
    'void_execute_collapse',
    'blood_overheal_aegis',
    'frost_winter_spread',
  ];
  const eligible22 = getEligibleDuos(twoPlusTwo, []);
  assert.equal(eligible22.some((d) => d.id === 'duo_apex_overload'), true, 'Apex Overload unlocks at Thunder 2 + Void 2');
  assert.equal(eligible22.some((d) => d.id === 'duo_apex_eclipse'), true, 'Apex Eclipse unlocks at Blood 2 + Frost 2');

  // 2. Equipment, Affixes & 3 Epic Sets
  assert.equal(Object.keys(SET_BONUSES).length, 7, 'v3.0.0 ships 7 epic sets');
  assert.equal(SET_BONUSES.mazhan.name, '战魂不灭');
  assert.equal(SET_BONUSES.youhun.name, '夜魇幽影');
  assert.equal(SET_BONUSES.tianyu.name, '天穹灾厄');
  assert.equal(SET_BONUSES.xinghe.name, '星火枪骑');
  assert.equal(SET_BONUSES.shenghui.name, '圣辉壁垒');
  assert.equal(SET_BONUSES.yingsha.name, '影煞绝命');
  assert.equal(SET_BONUSES.ronghe.name, '熔核破军');
  assert.equal(EQUIPMENT_TEMPLATES.length, 61, 'v3.0.0 has 61 equipment templates');
  for (const sid of Object.keys(SET_BONUSES)) {
    const pieces = EQUIPMENT_TEMPLATES.filter((t) => t.setId === sid);
    assert.ok(pieces.length >= 3, `${sid} set has >= 3 pieces`);
    assert.deepEqual(new Set(pieces.map((p) => p.slot)), new Set(['weapon', 'armor', 'accessory']), `${sid} covers weapon + armor + accessory`);
    assert.ok(Object.keys(SET_BONUSES[sid].twoPieceMods).length > 0, `${sid} has 2-piece mods`);
    assert.ok(Object.keys(SET_BONUSES[sid].threePieceMods).length > 0, `${sid} has 3-piece mods`);
  }
  for (const rarity of ['rare', 'unique', 'epic', 'mythic']) {
    assert.ok(
      EQUIPMENT_TEMPLATES.some((t) => t.rarity === rarity),
      `Missing template rarity: ${rarity}`,
    );
  }
  const rngEq = createSeededRng(42);
  const epicAffixes = rollAffixes('epic', rngEq);
  assert.equal(epicAffixes.length, 3);
  assert.equal(new Set(epicAffixes.map((a) => a.stat)).size, 3);

  const mazhanSet = [
    createEquipmentFromTemplate('epic_mazhan_weapon', { enhanceLevel: 7, rng: rngEq }),
    createEquipmentFromTemplate('epic_mazhan_armor', { enhanceLevel: 0, rng: rngEq }),
    createEquipmentFromTemplate('epic_mazhan_acc', { enhanceLevel: 0, rng: rngEq }),
  ];
  const eqBonuses = computeEquipmentBonuses(mazhanSet);
  assert.equal(eqBonuses.activeSets.mazhan, 3);
  assert.equal(eqBonuses.weaponEnhanceLevel, 7);
  assert.ok((eqBonuses.setMods.cdrPct ?? 0) >= 0.36);

  const drop = generateEquipmentDrop({ act: 3, classId: 'elementalist', rng: rngEq });
  assert.ok(drop.uid && drop.name);

  // 3. Talents
  assert.equal(TALENT_NODES.length, 8);
  const lockedCheck = canUpgradeTalent('talent_warlord_might', {}, 100);
  assert.equal(lockedCheck.ok, false);
  const rootCheck = canUpgradeTalent('talent_crimson_vitality', {}, 100);
  assert.equal(rootCheck.ok, true);
  const talentBonuses = computeTalentBonuses({
    talent_crimson_vitality: 2,
    talent_warlord_might: 3,
    talent_fate_dice: 1,
  });
  assert.equal(talentBonuses.hp, 120);
  assert.equal(talentBonuses.atk, 36);
  assert.equal(talentBonuses.rerolls, 1);

  // 4. Branching 5-Act Star-Map & Daily Challenge Seed
  assert.equal(ACT_COUNT, 5, 'v2.0.0 campaign expands to 5 Acts');
  const daily1 = generateRunMap({ isDaily: true, dailyDate: '2026-12-12' });
  const daily2 = generateRunMap({ isDaily: true, dailyDate: '2026-12-12' });
  assert.equal(daily1.acts, ACT_COUNT, 'Generated run map has 5 acts');
  assert.equal(daily1.seed, daily2.seed);
  assert.deepEqual(
    Object.keys(daily1.nodes).sort(),
    Object.keys(daily2.nodes).sort(),
  );
  for (let act = 1; act <= ACT_COUNT; act++) {
    const layers = getActNodesByLayer(daily1, act);
    assert.equal(layers.length, 6);
    assert.equal(layers[5].length, 1);
    assert.equal(layers[5][0].type, 'boss');
    // Reachability check from layer 0 to layer 5
    const reachable = new Set(daily1.actEntryNodeIds[act]);
    for (let l = 0; l < 5; l++) {
      for (const n of layers[l]) {
        if (reachable.has(n.id)) {
          for (const nextId of n.nextIds) reachable.add(nextId);
        }
      }
    }
    assert.ok(reachable.has(layers[5][0].id), `Boss unreachable in act ${act}`);
  }

  let walked = daily1;
  const entry = getAvailableNodeIds(walked);
  assert.equal(entry.length, 3);
  walked = selectMapNode(walked, entry[0]);
  assert.equal(getAvailableNodeIds(walked).length, 0);
  walked = markNodeCleared(walked);
  assert.ok(getAvailableNodeIds(walked).length >= 1);

  // Act 1..4 Boss clear transitions sequentially to Acts 2..5 entries
  for (let act = 1; act < ACT_COUNT; act++) {
    const bossId = getActNodesByLayer(walked, act)[5][0].id;
    walked = selectMapNode(walked, bossId);
    walked = markNodeCleared(walked);
    assert.deepEqual(
      getAvailableNodeIds(walked),
      walked.actEntryNodeIds[act + 1],
      `Act ${act} Boss transitions cleanly to Act ${act + 1} entries`,
    );
  }

  // 5. Boon Engine: Tags, Bonds, Duos, Mods, Draft
  const boonIds = [
    'blood_crimson_edge',
    'blood_thirst_pact',
    'blood_frenzy_wake',
    'blood_crimson_nova',
    'thunder_arc_spark',
  ];
  const counts = countElementTags(boonIds);
  assert.equal(counts.blood, 4);
  assert.equal(counts.thunder, 1);
  const bonds = getActiveElementBonds(counts);
  assert.equal(bonds.length, 2); // blood tier 2 + blood tier 4
  const eligibleDuos = getEligibleDuos(boonIds, []);
  assert.ok(eligibleDuos.some((d) => d.id === 'duo_blood_thunder'));

  const mods = aggregateBoonMods({
    boonIds,
    duoIds: ['duo_blood_thunder'],
    equippedItems: mazhanSet,
  });
  assert.equal(mods.duoBloodThunder, true);
  assert.equal(mods.bloodNovaOnKill, true);
  assert.equal(mods.activeSets.mazhan, 3);
  assert.ok(mods.atkPct > 0.5);

  const draft = rollBoonDraft({
    ownedBoonIds: boonIds,
    ownedDuoIds: [],
    count: 3,
    rng: createSeededRng(77),
  });
  assert.equal(draft.length, 3);
  assert.equal(new Set(draft.map((c) => c.id)).size, 3);

  // 6. Loot-Forge: +0->+4 100%, Pity Bar, Zero Downgrade, Aura Tiers, Salvage, Shop
  assert.equal(getWeaponAuraTier(6), 0);
  assert.equal(getWeaponAuraTier(7), 7);
  assert.equal(getWeaponAuraTier(10), 10);
  assert.equal(getWeaponAuraTier(12), 12);

  let save = createDefaultSave();
  save = {
    ...save,
    gold: 50000,
    abyssCrystals: 500,
    abyssSouls: 500,
  };
  const targetUid = save.equipped.weapon;
  assert.ok(targetUid);
  // +0 -> +4 guaranteed 100%
  for (let i = 0; i < 4; i++) {
    const res = attemptForge({
      itemUid: targetUid,
      save,
      rng: () => 0.99, // even worst roll passes +0..+4
    });
    assert.equal(res.ok, true);
    assert.equal(res.outcome.success, true);
    assert.equal(res.outcome.newLevel, i + 1);
    save = res.save;
  }
  // Force 4 failures at +4 -> zero downgrade, pity reaches pityMax (4), 5th attempt guaranteed
  for (let f = 0; f < FORGE_CONFIG.pityMax; f++) {
    const res = attemptForge({
      itemUid: targetUid,
      save,
      rng: () => 0.999,
    });
    assert.equal(res.ok, true);
    assert.equal(res.outcome.success, false);
    assert.equal(res.outcome.newLevel, 4); // zero downgrade
    assert.equal(res.outcome.pityAfter, f + 1);
    save = res.save;
  }
  const previewPity = getForgePreview(
    save.inventory.find((i) => i.uid === targetUid),
    save.forgePity,
  );
  assert.equal(previewPity.guaranteedByPity, true);
  assert.equal(previewPity.successRate, 1.0);

  const pityWin = attemptForge({
    itemUid: targetUid,
    save,
    rng: () => 0.999,
  });
  assert.equal(pityWin.outcome.success, true);
  assert.equal(pityWin.outcome.usedPity, true);
  assert.equal(pityWin.outcome.newLevel, 5);
  assert.equal(pityWin.outcome.pityAfter, 0);
  save = pityWin.save;

  // Salvage check (refuse equipped, allow unequipped)
  const equippedSalvage = salvageItem(save, targetUid);
  assert.equal(equippedSalvage.ok, false);
  const unequippedItem = save.inventory.find(
    (it) => !Object.values(save.equipped).includes(it.uid),
  );
  assert.ok(unequippedItem);
  const salvagedRes = salvageItem(save, unequippedItem.uid);
  assert.equal(salvagedRes.ok, true);
  assert.ok(salvagedRes.soulsGained > 0);
  save = salvagedRes.save;

  const shop = generateShopInventory({
    act: 2,
    classId: 'blademaster',
    rng: createSeededRng(123),
  });
  assert.equal(shop.length, 5);
  assert.ok(shop.some((s) => s.kind === 'boon'));
  assert.ok(shop.some((s) => s.kind === 'revive_coin'));

  // 7. Meta-Save & Achievements
  const mem = new Map();
  const mockStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, v),
    removeItem: (k) => mem.delete(k),
  };
  let loaded = loadSave(mockStorage);
  assert.ok(mem.has(SAVE_STORAGE_KEY));
  loaded = { ...loaded, abyssCrystals: 100 };
  const talRes = upgradeTalent(loaded, 'talent_crimson_vitality');
  assert.equal(talRes.ok, true);
  assert.equal(talRes.save.talents.talent_crimson_vitality, 1);
  loaded = talRes.save;

  const extraEq = createEquipmentFromTemplate('epic_youhun_weapon', {
    uid: 'test_youhun_wpn',
    rng: createSeededRng(9),
  });
  loaded = applyRunResultsToSave(loaded, {
    goldGained: 500,
    crystalsGained: 25,
    soulsGained: 10,
    itemsLooted: [extraEq],
    kills: 40,
    elitesKilled: 12,
    bossesKilled: 3,
    pillarsCleared: 3,
    treasureGoblinsKilled: 2,
    boonsCollected: 22,
    duosTriggered: 3,
    highestCombo: 72,
    cleared: true,
  });
  loaded = equipItem(loaded, 'test_youhun_wpn');
  assert.equal(loaded.equipped.weapon, 'test_youhun_wpn');

  saveGame(loaded, mockStorage);
  const reloaded = loadSave(mockStorage);
  assert.equal(reloaded.equipped.weapon, 'test_youhun_wpn');

  assert.equal(ACHIEVEMENTS.length, 38, `Expected 38 v3.0.0 achievements, got ${ACHIEVEMENTS.length}`);
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, 38, 'All 38 achievement ids are unique');
  const evalRes = evaluateAchievements(reloaded);
  assert.ok(evalRes.newlyUnlocked.length >= 8);
  const claimOne = claimAchievementReward(evalRes.save, 'ach_first_blood');
  assert.equal(claimOne.claimed, true);
  assert.equal(claimOne.crystalsGained, 15);
  const claimAll = claimAllAchievements(claimOne.save);
  assert.ok(claimAll.totalCrystalsGained > 0);
  const claimAgain = claimAllAchievements(claimAll.save);
  assert.equal(claimAgain.totalCrystalsGained, 0);

  resetSave(mockStorage);
  const afterReset = loadSave(mockStorage);
  assert.equal(afterReset.stats.totalKills, 0);

  // 8. Stage Director, Wave Composer, Route Advisor & Combat Coach
  const lowHpDir = computeDirectorState({
    act: 1,
    layer: 1,
    waveIndex: 2,
    difficultyId: 'normal',
    roomMode: 'combat',
    hpRatio: 0.25,
    potionsHp: 0,
    waveDamageTakenPct: 0.45,
    runFlowRating: -0.2,
  });
  assert.equal(lowHpDir.label, '护航减压');
  assert.equal(lowHpDir.maxAttackTokens, 1);
  assert.ok(lowHpDir.hpMult >= 0.84 && lowHpDir.hpMult < 1.0);
  assert.ok(lowHpDir.atkMult >= 0.8 && lowHpDir.atkMult < 1.0);
  assert.ok(lowHpDir.potionDropBonus >= 0.3);

  const highDomDir = computeDirectorState({
    act: 3,
    layer: 3,
    waveIndex: 3,
    difficultyId: 'king',
    roomMode: 'combat',
    hpRatio: 0.92,
    potionsHp: 3,
    prevWaveSeconds: 6,
    maxCombo: 35,
    runFlowRating: 0.5,
  });
  assert.equal(highDomDir.label, '顺风施压');
  assert.equal(highDomDir.maxAttackTokens, 3);
  assert.ok(highDomDir.hpMult <= 1.22 && highDomDir.hpMult > 1.05);
  assert.ok(highDomDir.atkMult <= 1.12);

  const emaFlow = updateRunFlowRating(0, {
    clearSeconds: 20,
    targetSeconds: 42,
    hpLeftRatio: 0.9,
    maxCombo: 32,
  });
  assert.ok(emaFlow > 0 && emaFlow <= 1);

  const act2BossCurve = getActDifficultyCurve(2, 5, 'boss', 'boss_abyss_lord');
  const act3BossCurve = getActDifficultyCurve(3, 5, 'boss', 'boss_abyss_lord');
  assert.ok(act3BossCurve.hpScale > act2BossCurve.hpScale, 'Act 3 boss scales higher than Act 2 Projection');

  const waveSpawns = composeWaveSpawns({
    act: 2,
    wave: 2,
    isEndless: false,
    endlessDepth: 0,
    playerX: 400,
    flowRating: 0,
    rng: createSeededRng(42),
  });
  assert.ok(waveSpawns.length >= 5, 'Wave 2 spawns at least 5 enemies');
  assert.ok(
    waveSpawns.filter((s) => s.enemyId === 'goblin_thrower').length <= 2,
    'Wave caps goblin_thrower at <= 2',
  );
  assert.ok(
    waveSpawns.every((s) => Math.abs(s.x - 400) >= 240),
    'Wave spawns keep clearance from playerX',
  );

  const recMap = generateRunMap({ seed: 2026 });
  const l0 = getAvailableNodeIds(recMap)[0];
  let advMap = markNodeCleared(selectMapNode(recMap, l0));
  const l1Ids = getAvailableNodeIds(advMap);
  // Step into layer 2/3 to test campfire / shop / hell_pillar prioritization cleanly
  const campParent = l1Ids.find((id) =>
    advMap.nodes[id].nextIds.some((nid) => advMap.nodes[nid].type === 'shop'),
  );
  if (campParent) {
    advMap = markNodeCleared(selectMapNode(advMap, campParent));
    const shopRec = recommendNextNode(advMap, {
      hpRatio: 0.85,
      potionsHp: 3,
      gold: 320,
      flowRating: 0,
    });
    assert.ok(shopRec && shopRec.badge.includes('补强'));
  }

  const hintTelegraph = computeCombatHint({
    touchLayout: true,
    urgentTelegraph: true,
    hpRatio: 0.2,
    potionsHp: 2,
    potionCooldown: 0,
    awakeningCharge: 100,
    awakeningOnCd: false,
    roomMode: 'combat',
    pillarAlive: false,
    pillarActivated: false,
    bossPhase: 1,
    waveBannerTimer: 0,
  });
  assert.equal(hintTelegraph?.target, 'dash', 'Urgent telegraph has top hint priority');

  const hintPot = computeCombatHint({
    touchLayout: true,
    urgentTelegraph: false,
    hpRatio: 0.2,
    potionsHp: 2,
    potionCooldown: 0,
    awakeningCharge: 100,
    awakeningOnCd: false,
    roomMode: 'combat',
    pillarAlive: false,
    pillarActivated: false,
    bossPhase: 1,
    waveBannerTimer: 0,
  });
  assert.equal(hintPot?.target, 'pot-hp', 'Low HP potion warning beats awakening hint');

  // Navigation state checks
  const navFight = computeCombatNavigation({
    enemies: [
      { x: 520, y: 520, hp: 100, state: 'idle' },
      { x: 1620, y: 520, hp: 100, state: 'idle', isElite: true },
    ],
    cameraX: 0,
    waveIndex: 1,
    totalWaves: 3,
    roomMode: 'combat',
    nextWaveDelayTimer: -1,
    clearDelayTimer: -1,
    roomCleared: false,
  });
  assert.equal(navFight.phase, 'fight');
  assert.equal(navFight.offscreenRight, 1);
  assert.equal(navFight.rightBadge, '精英');
  assert.equal(navFight.showGoBanner, false);

  const navAdvance = computeCombatNavigation({
    enemies: [{ x: 1580, y: 510, hp: 100, state: 'idle' }],
    cameraX: 0,
    waveIndex: 2,
    totalWaves: 3,
    roomMode: 'combat',
    nextWaveDelayTimer: -1,
    clearDelayTimer: -1,
    roomCleared: false,
  });
  assert.equal(navAdvance.phase, 'advance');
  assert.equal(navAdvance.showGoBanner, true);
  assert.equal(navAdvance.goDirection, 'right');

  const navWaveIncoming = computeCombatNavigation({
    enemies: [],
    cameraX: 0,
    waveIndex: 1,
    totalWaves: 3,
    roomMode: 'combat',
    nextWaveDelayTimer: 0.5,
    clearDelayTimer: -1,
    roomCleared: false,
  });
  assert.equal(navWaveIncoming.phase, 'wave_incoming');
  assert.equal(navWaveIncoming.goDirection, 'right');

  const navPillar = computeCombatNavigation({
    enemies: [],
    pillar: { x: 960, y: 520, hp: 900, activated: false, cleared: false },
    cameraX: 0,
    waveIndex: 1,
    totalWaves: 2,
    roomMode: 'hell_pillar',
    nextWaveDelayTimer: -1,
    clearDelayTimer: -1,
    roomCleared: false,
  });
  assert.equal(navPillar.phase, 'pillar');
  assert.equal(navPillar.showGoBanner, true);

  const navCleared = computeCombatNavigation({
    enemies: [],
    cameraX: 640,
    waveIndex: 3,
    totalWaves: 3,
    roomMode: 'combat',
    nextWaveDelayTimer: -1,
    clearDelayTimer: -1,
    roomCleared: true,
  });
  assert.equal(navCleared.phase, 'cleared');
  assert.equal(navCleared.showExitPortal, true);

  // 9. Engagement Loops: Combo Fever, Class Mastery Lv.1-10 & Rolling 3-Slot Bounties
  assert.equal(getComboFeverBonus('B').tier, 0);
  assert.equal(getComboFeverBonus('S').tier, 2);
  assert.equal(getComboFeverBonus('SSS').tier, 4);
  assert.equal(getComboFeverBonus('SSS').atkSpeedPct, 0.16);
  assert.equal(getComboFeverBonus('SSS').rewardMult, 1.25);

  const lv1 = getClassMasteryInfo('berserker', 0);
  assert.equal(lv1.level, 1);
  assert.equal(lv1.flatAtk, 0);
  assert.equal(lv1.flatHp, 0);
  const lv3 = getClassMasteryInfo('berserker', 300);
  assert.equal(lv3.level, 3);
  assert.equal(lv3.flatAtk, 4);
  assert.equal(lv3.flatHp, 28);

  let eng = createDefaultEngagementState();
  assert.equal(eng.activeBounties.length, 3);
  assert.ok(BOUNTY_POOL.length >= 12);
  const runEngInput = {
    classId: 'berserker',
    cleared: true,
    kills: 40,
    elitesKilled: 5,
    bossesKilled: 1,
    maxCombo: 42,
    duosTriggered: 1,
    perfectDodges: 5,
    executes: 3,
    staggerBreaks: 4,
    multiKills: 3,
    chestsOpened: 2,
    sRankRooms: 3,
    highestRank: 'SSS',
  };
  const settled = applyRunToEngagement(eng, runEngInput);
  eng = settled.state;
  assert.ok(settled.settlement.xpGained >= 200);
  assert.ok(settled.settlement.levelsGained >= 1);
  assert.ok(settled.settlement.bonusCrystals >= 25);
  assert.ok(settled.settlement.newlyCompletedBounties.length >= 1);

  const doneSlotId = settled.settlement.newlyCompletedBounties[0].id;
  const claimed = claimBountySlot(eng, doneSlotId);
  assert.ok(claimed.claimed);
  assert.ok(claimed.replacement && claimed.replacement.id !== doneSlotId);
  assert.equal(claimed.state.activeBounties.length, 3);
  assert.equal(claimed.state.bountiesCompleted, 1);
  assert.equal(new Set(claimed.state.activeBounties.map((b) => b.id)).size, 3);
  assert.equal(buildRunHighlights(runEngInput).length, 4);
  assert.ok(buildNextGoalNudge(claimed.state, 'berserker', '猩红断刃').length > 8);

  // 10. Expanded 10 Branching Roguelite Events
  assert.equal(MAP_EVENT_IDS.length, 14, `Expected 14 events, got ${MAP_EVENT_IDS.length}`);
  const evCtx = {
    act: 2,
    gold: 300,
    crystals: 40,
    hpRatio: 0.9,
    potions: { hp: 2, mp: 2 },
    potionMax: 3,
    shopDiscount: 0.1,
  };
  const newEvents = ['black_market_box', 'blood_trial_stele', 'shattered_star_forge', 'chrono_traveler'];
  for (const eid of newEvents) {
    assert.ok(MAP_EVENT_IDS.includes(eid), `Missing new event ${eid}`);
    const view = describeEvent(eid, evCtx);
    assert.ok(view.name && view.text && view.options.length >= 3, `${eid} renders cleanly`);
    for (const opt of view.options) {
      if (opt.disabled) continue;
      const o1 = resolveEvent(eid, opt.id, evCtx, 2026, 'a2_l3_c1');
      const o2 = resolveEvent(eid, opt.id, evCtx, 2026, 'a2_l3_c1');
      assert.deepEqual(o1, o2, `${eid}/${opt.id} is deterministic`);
      const afterRun = applyEventOutcome(
        {
          gold: 300,
          crystalsEarned: 40,
          shardsEarned: 0,
          hpRatio: 0.9,
          potions: { hp: 2, mp: 2 },
          potionMax: 3,
          reviveCoins: 1,
          rerollsLeft: 1,
          campBonusAtkPct: 0,
        },
        o1,
      );
      assert.ok(afterRun.hpRatio >= 0.05 && afterRun.hpRatio <= 1, `${eid}/${opt.id} clamps HP safely`);
    }
  }
  // Verify Chrono Traveler crystal trade + noRevive covenant guard + Star Forge ATK buff
  const chronoRes = resolveEvent('chrono_traveler', 'fate_bundle', evCtx, 7, 'n1');
  assert.ok(chronoRes && chronoRes.crystals < 0 && chronoRes.rerolls === 3 && chronoRes.reviveCoins === 1);
  const chronoNoRev = resolveEvent('chrono_traveler', 'fate_bundle', { ...evCtx, noRevive: true }, 7, 'n1');
  assert.ok(chronoNoRev && chronoNoRev.reviveCoins === 0 && chronoNoRev.rerolls === 3 && chronoNoRev.shards >= 5);
  const steleLowHp = resolveEvent('blood_trial_stele', 'sacrifice', { ...evCtx, hpRatio: 0.25 }, 7, 'n1');
  assert.equal(steleLowHp, null, 'blood_trial_stele refuses lethal sacrifice');
  // Verify all 14 events reachable across seeds
  const seenEvents = new Set();
  for (let s = 0; s < 800; s++) seenEvents.add(pickEvent(s, 'a2_l2_c0'));
  assert.equal(seenEvents.size, 14, 'All 14 events appear across seeds');

  // 10b. v3.0.0 Multi-Act Event Chains + Cursed Relic Altar
  {
    const chainCtx = { ...evCtx, gold: 500, crystals: 60, hpRatio: 1, eventFlags: [] };
    const lateCtx = (flags) => ({ ...chainCtx, act: 3, eventFlags: flags });
    const baseRun = {
      gold: 500, crystalsEarned: 0, shardsEarned: 0, hpRatio: 1,
      potions: { hp: 2, mp: 2 }, potionMax: 3, reviveCoins: 0, rerollsLeft: 0, campBonusAtkPct: 0,
    };

    // Forge Oath: sign (Act 1-2) -> claim mythic + 2 Reforge Cores (Act 3+)
    const sign = resolveEvent('chain_forge_oath', 'sign_oath', chainCtx, 11, 'a2_l2_c1');
    assert.ok(sign);
    assert.equal(sign.setFlag, 'oath_forge_signed');
    assert.equal(sign.gold, -100);
    assert.equal(sign.reforgeCores, 1);
    assert.equal(sign.campBonusAtkPct, 0.1);
    const afterSign = applyEventOutcome(baseRun, sign);
    assert.equal(afterSign.gold, 400);
    assert.ok(Math.abs(afterSign.campBonusAtkPct - 0.1) < 1e-9);
    const oathLate = describeEvent('chain_forge_oath', lateCtx(['oath_forge_signed']));
    assert.deepEqual(oathLate.options.map((o) => o.id), ['claim_oath', 'leave'], 'signed oath on Act 3 shows payoff option');
    const claim = resolveEvent('chain_forge_oath', 'claim_oath', lateCtx(['oath_forge_signed']), 11, 'a3_l2_c1');
    assert.equal(claim.setFlag, 'oath_forge_done');
    assert.equal(claim.reforgeCores, 2);
    assert.equal(claim.followUp, 'equipment');
    assert.equal(claim.equipmentRarity, 'mythic');
    assert.equal(resolveEvent('chain_forge_oath', 'sign_oath', { ...chainCtx, gold: 10 }, 1, 'n'), null, 'oath requires 100 gold');

    // Star Atlas: decode (+rerolls, flag) -> open vault grants relic + boon draft
    const decode = resolveEvent('chain_star_atlas', 'decode_atlas', chainCtx, 5, 'a2_l2_c0');
    assert.equal(decode.setFlag, 'atlas_decoded');
    assert.equal(decode.rerolls, 2);
    assert.ok(decode.hpRatio < 0);
    const atlasLate = describeEvent('chain_star_atlas', lateCtx(['atlas_decoded']));
    assert.deepEqual(atlasLate.options.map((o) => o.id), ['open_atlas_vault', 'leave']);
    const vault = resolveEvent('chain_star_atlas', 'open_atlas_vault', lateCtx(['atlas_decoded']), 5, 'a3_l2_c0');
    assert.equal(vault.setFlag, 'atlas_done');
    assert.equal(vault.grantRelic, true);
    assert.equal(vault.followUp, 'boon_draft');
    assert.equal(vault.gold, 220);

    // Cursed Vault: take key & relic -> plunder
    const key = resolveEvent('chain_cursed_vault', 'take_key_and_relic', chainCtx, 9, 'a1_l2_c2');
    assert.equal(key.setFlag, 'vault_key_taken');
    assert.equal(key.grantRelic, true);
    assert.ok(Math.abs(key.hpRatio + 0.12) < 1e-9);
    assert.equal(resolveEvent('chain_cursed_vault', 'take_key_and_relic', { ...chainCtx, hpRatio: 0.1 }, 9, 'n'), null, 'key grab refuses lethal backlash');
    const plunder = resolveEvent('chain_cursed_vault', 'plunder_vault', lateCtx(['vault_key_taken']), 9, 'a3_l2_c2');
    assert.equal(plunder.setFlag, 'vault_done');
    assert.equal(plunder.gold, 350);
    assert.equal(plunder.crystals, 30);
    assert.equal(plunder.grantRelic, true);

    // Cursed Relic Altar: relic contract vs. reforge-core cleanse
    const altarClaim = resolveEvent('cursed_relic_altar', 'claim_cursed_relic', chainCtx, 3, 'n');
    assert.equal(altarClaim.grantRelic, true);
    assert.ok(Math.abs(altarClaim.hpRatio + 0.18) < 1e-9);
    assert.equal(resolveEvent('cursed_relic_altar', 'claim_cursed_relic', { ...chainCtx, hpRatio: 0.2 }, 3, 'n'), null);
    const altarClean = resolveEvent('cursed_relic_altar', 'cleanse_altar', chainCtx, 3, 'n');
    assert.equal(altarClean.reforgeCores, 1);
    assert.equal(altarClean.gold, -120);

    // pickEvent routes players with an open chain flag to its payoff on Act 3+
    let routedChains = 0;
    for (let s = 0; s < 400; s++) {
      if (pickEvent(s, 'a3_l2_c1', { act: 3, eventFlags: ['oath_forge_signed'] }) === 'chain_forge_oath') routedChains += 1;
    }
    assert.ok(routedChains > 120, `open oath flag steers Act 3 events to the payoff (${routedChains}/400)`);
    assert.notEqual(
      pickEvent(1, 'a1_l1_c0', { act: 1, eventFlags: ['oath_forge_signed'] }),
      undefined,
      'pickEvent stays safe with act-1 flags',
    );

    for (const eid of ['chain_forge_oath', 'chain_star_atlas', 'chain_cursed_vault', 'cursed_relic_altar']) {
      assert.ok(MAP_EVENT_IDS.includes(eid), `${eid} registered`);
      const v = describeEvent(eid, chainCtx);
      assert.ok(v.name && v.text && v.options.length >= 2, `${eid} renders`);
    }
  }

  // 11. Act 2 Boss Distinct Identity & Trail Look API
  assert.equal(BOSS_VARIANT_META.projection.name, '星陨秘影 · 裂隙化身');
  assert.ok(ENEMY_MOVES.boss_projection_astral_slash, 'Act 2 projection astral slash move exists');
  setPlayerLook({ skin: null, auraColor: null, prism: false, title: null });
  assert.equal(getPlayerTrailLook(), null, 'setPlayerLook remains backward-compatible without trail');
  setPlayerLook({
    skin: null,
    auraColor: null,
    prism: false,
    title: null,
    trail: { id: 'trail_meteor', primaryColor: '#ff7b36', secondaryColor: '#ffe066' },
  });
  assert.equal(getPlayerTrailLook()?.id, 'trail_meteor', 'setPlayerLook stores optional cosmetic trail');
  setPlayerLook({ skin: null, auraColor: null, prism: false, title: null, trail: null });

  // 12. New v1.4.0 Boon & Apex Duo Combat Procs
  {
    const procMods = aggregateBoonMods({
      boonIds: [
        'blood_thirst_pact',
        'blood_overheal_aegis',
        'blood_artery_burst',
        'thunder_flash_step',
        'thunder_hunter_tempo',
        'frost_winter_spread',
        'void_execute_collapse',
      ],
      duoIds: ['duo_apex_overload', 'duo_apex_eclipse'],
    });
    assert.ok((procMods.overhealShieldPct ?? 0) > 0);
    assert.ok((procMods.critBleedBurstPct ?? 0) > 0);
    assert.equal(procMods.dodgeLightningArc, true);
    assert.equal(procMods.shatterSpreadChill, true);
    assert.equal(procMods.executeVoidNova, true);
    assert.ok((procMods.killAttackSpeedStack ?? 0) > 0);
    assert.equal(procMods.duoApexOverload, true);
    assert.equal(procMods.duoApexEclipse, true);

    const w = new CombatWorld({
      classId: 'berserker',
      difficultyId: 'normal',
      roomMode: 'combat',
      act: 1,
      layer: 0,
      seed: 1400,
      mods: procMods,
      callbacks: {
        onRoomCleared: () => {},
        onBossCleared: () => {},
        onGameOver: () => {},
        onToast: () => {},
      },
    });
    const ctx = w['buildCombatContext']();
    ctx.rng = () => 0.01; // deterministic guaranteed crit & procs

    const e0 = w.enemies[0];
    const e1 = w.enemies[1];
    const e2 = w.enemies[2];
    e0.x = w.player.x + 80; e0.y = w.player.y; e0.hp = 1500; e0.maxHp = 1500;
    e1.x = w.player.x + 135; e1.y = w.player.y; e1.hp = 1500; e1.maxHp = 1500;
    e2.x = w.player.x + 190; e2.y = w.player.y; e2.hp = 1500; e2.maxHp = 1500;

    // 12a. Overheal Shield + Crit Bleed Burst
    w.player.hp = w.player.maxHp;
    w.player.shieldHp = 0;
    applyBleed(e0, 24, 3.0);
    const dummyMove = {
      id: 'bsk_n1',
      name: '测试斩',
      kind: 'normal',
      duration: 0.3,
      activeStart: 0.05,
      activeEnd: 0.2,
      dmgMult: 1.2,
      rangeX: 120,
      rangeY: 60,
      offsetX: 60,
      knockbackX: 40,
      launchZ: 0,
      hitstun: 0.2,
      hitstop: 0,
      element: 'blood',
      spritePose: 'attack',
    };
    resolveAttackHit(ctx, w.player, e0, dummyMove);
    assert.ok((w.player.shieldHp ?? 0) > 0, 'Overheal lifesteal charges Blood Shield');
    assert.ok(
      w.floatingTexts.some((t) => t.text.includes('裂脉暴涌')),
      'Crit against bleeding foe triggers critBleedBurstPct',
    );

    // 12b. Shatter Spread Chill + Apex Eclipse Barrier & Bleed
    e1.chillStacks = 0;
    e1.freezeTimer = 0;
    e1.bleedTimer = 0;
    triggerFrostShatter(ctx, w.player, e0.x, e0.y);
    assert.ok(e1.chillStacks >= 2 && e1.chillTimer > 0, 'shatterSpreadChill spreads chill to nearby enemy without infinite loop');
    assert.ok(e1.bleedTimer > 0, 'duoApexEclipse applies bleed on frost shatter');
    assert.ok(
      w.floatingTexts.some((t) => t.text.includes('永冬蔓延')),
      'shatterSpreadChill emits callout',
    );

    // 12c. Dodge Lightning Arc + Apex Overload + Rift Shock
    const e1HpBeforeArc = e1.hp;
    const arced = triggerDodgeLightningArc(ctx, w.player, w.player.x, w.player.y);
    assert.equal(arced, true, 'triggerDodgeLightningArc zaps nearby foe');
    assert.ok(e1.hp < e1HpBeforeArc, 'Dodge lightning arc + Apex Overload damages nearby enemies');
    assert.ok(
      w.floatingTexts.some((t) => t.text.includes('天渊过载')),
      'duoApexOverload triggers secondary shockwave',
    );
    w.voidRifts.push({ id: 999, x: e2.x, y: e2.y, radius: 160, timer: 1.5, duration: 1.5, dps: 40, tickTimer: 0.01 });
    e2.shockTimer = 0;
    tickVoidRifts(ctx, w.player, 0.05);
    assert.ok(e2.shockTimer > 0, 'duoApexOverload void rift ticks apply shock');

    // 12d. Kill Attack Speed Stack + Execute Void Nova
    e0.hp = 1;
    const e2HpBeforeKill = e2.hp;
    const e2XBeforeKill = e2.x;
    resolveAttackHit(ctx, w.player, e0, dummyMove);
    assert.equal(w.player.killHasteStacks, 1, 'Kill grants killAttackSpeedStack stack');
    assert.ok(getKillHasteAtkSpeedBonus(w.player, procMods) > 0, 'Kill haste computes active atkSpeed bonus');
    assert.ok(e2.hp < e2HpBeforeKill, 'executeVoidNova deals AoE damage on kill');
    assert.ok(e2.x < e2XBeforeKill, 'executeVoidNova pulls nearby enemy inward');
    // Decay kill haste timer cleanly
    for (let i = 0; i < 320; i++) {
      tickActorStatuses(ctx, w.player, w.player, FIXED_DT);
    }
    assert.equal(w.player.killHasteStacks, 0, 'Kill haste stacks reset cleanly after duration');
  }

  // 13. v2.0.0 10-Hero Roster, 30 Weapon Core Aspects & Starter Weapons
  {
    const allClassIds = Object.keys(CLASSES);
    assert.equal(allClassIds.length, 10, `Expected 10 classes, got ${allClassIds.length}`);
    let totalAspects = 0;
    for (const cid of allClassIds) {
      const def = CLASSES[cid];
      assert.ok(def.archetype === 'melee' || def.archetype === 'ranged', `${cid} has valid archetype`);
      assert.equal(def.skills.length, 5, `${cid} has 5 skills`);
      const aspects = CLASS_ASPECTS[cid];
      assert.ok(Array.isArray(aspects) && aspects.length === 3, `${cid} has 3 Weapon Core Aspects`);
      totalAspects += aspects.length;
      const starter = createStarterEquipment(cid);
      assert.ok(starter.length >= 1, `${cid} receives starter equipment`);
      assert.ok(
        starter.some((it) => it.slot === 'weapon'),
        `${cid} starter equipment includes a usable weapon`,
      );
    }
    assert.equal(totalAspects, 30, `Expected 30 total aspects across 10 heroes, got ${totalAspects}`);
  }

  // 14. v2.0.0 Contra Assault Mode (`src/systems/contra.ts`)
  {
    assert.equal(CONTRA_STAGE_COUNT, 99, 'Iron Assault ships 99 stages');
    assert.equal(CONTRA_STAGES.length, 99, 'Expected 99 Iron Assault stages');
    assert.equal(CONTRA_SECTORS.length, 10, 'Expected 10 tactical sectors');
    assert.equal(CONTRA_STAGE_W, 5400);
    assert.equal(CONTRA_MAX_BOMBS, 3);

    // Sector tiling: 10 contiguous ranges covering stages 1..99 exactly once
    let expectedStart = 1;
    for (const sec of CONTRA_SECTORS) {
      assert.equal(sec.startStage, expectedStart, `sector ${sec.sector} starts contiguously`);
      assert.ok(sec.endStage >= sec.startStage);
      assert.equal(getContraStagesBySector(sec.sector).length, sec.endStage - sec.startStage + 1);
      expectedStart = sec.endStage + 1;
    }
    assert.equal(expectedStart, 100, 'sectors end exactly at stage 99');
    assert.equal(getContraSectorForStage(99).sector, 10);
    assert.equal(getContraSectorForStage(1).sector, 1);

    // 3 Sub-Modes: Standard / Hardcore 1-Life / 5-Stage Arcade
    assert.deepEqual(Object.keys(CONTRA_SUB_MODES).sort(), ['arcade_5stage', 'hardcore_1life', 'standard']);
    assert.equal(getContraSubModeDef('standard').startingLives, 3);
    assert.equal(getContraSubModeDef('hardcore_1life').startingLives, 1);
    assert.equal(getContraSubModeDef('hardcore_1life').scoreMult, 1.5);
    assert.equal(getContraSubModeDef('arcade_5stage').consecutiveStages, 5);
    assert.equal(getContraSubModeDef(undefined).id, 'standard');

    // All 5 distinct mechanical bosses are used; stages 1..5 showcase each once; Stage 99 is the finale
    const mechBosses = ['boss_iron_fortress', 'boss_wall_gate', 'boss_sky_gunship', 'boss_magma_scorpion', 'boss_orbital_dreadnought'];
    assert.deepEqual(new Set(CONTRA_STAGES.map((s) => s.boss.enemyId)), new Set(mechBosses));
    assert.deepEqual(CONTRA_STAGES.slice(0, 5).map((s) => s.boss.enemyId), mechBosses, 'stages 1..5 use the 5 mech bosses in order');
    assert.equal(CONTRA_STAGES[98].boss.enemyId, 'boss_orbital_dreadnought');
    assert.equal(CONTRA_STAGES[98].isMilestone, true);
    assert.ok(CONTRA_STAGES[98].boss.name.includes('终焉'));
    assert.ok(CONTRA_STAGES[98].hpMult > CONTRA_STAGES[0].hpMult * 3, 'Stage 99 is much tougher than Stage 1');
    let prevHp = 0;
    for (const st of CONTRA_STAGES) {
      assert.ok(st.hpMult >= prevHp, `stage ${st.stageIndex} hpMult is monotonic`);
      prevHp = st.hpMult;
    }

    // Weapon definitions (S/L/M/F) & Power-up metadata (S/L/M/F/B)
    for (const wid of ['spread', 'laser', 'machine', 'fire']) {
      const wdef = CONTRA_WEAPON_DEFS[wid];
      assert.ok(wdef && wdef.anglesDeg.length >= 1 && wdef.damageMult > 0 && wdef.speed > 0, `Contra weapon ${wid} valid`);
    }
    for (const pid of ['spread', 'laser', 'machine', 'fire', 'barrier']) {
      const meta = CONTRA_POWERUP_META[pid];
      assert.ok(meta && meta.shortBadge && meta.color && meta.label, `Contra powerup ${pid} valid`);
    }
    assert.equal(CONTRA_POWERUP_META.barrier.isWeapon, false);
    assert.equal(CONTRA_POWERUP_META.barrier.durationSec, 8);

    // Stage integrity: 5400px width, monotonic stageIndex 1..5, valid EnemyIds
    for (let i = 0; i < CONTRA_STAGES.length; i++) {
      const st = CONTRA_STAGES[i];
      assert.equal(st.stageIndex, i + 1);
      assert.equal(st.stageLength, CONTRA_STAGE_W, `Stage ${st.stageIndex} length is 5400px`);
      assert.equal(getContraStage(st.stageIndex).id, st.id);
      assert.ok(st.ambushZones.length >= 5, `Stage ${st.stageIndex} has >= 5 ambush zones`);
      assert.ok(st.barricades.length >= 2, `Stage ${st.stageIndex} has barricades`);
      assert.ok(st.turrets.length >= 2, `Stage ${st.stageIndex} has turrets`);
      assert.ok(st.capsules.length >= 4, `Stage ${st.stageIndex} has flying capsules`);
      assert.ok(st.platforms.length >= 3, `Stage ${st.stageIndex} has elevated platforms`);
      assert.ok(st.hazards.length >= 1, `Stage ${st.stageIndex} has arena hazards`);
      assert.ok(st.rescuePods.length >= 1, `Stage ${st.stageIndex} has rescue pods`);
      assert.ok(st.boss.armorRatio > 0 && st.boss.armorRatio < 1, `Stage ${st.stageIndex} boss armor ratio valid`);
      assert.equal(st.sector, getContraSectorForStage(st.stageIndex).sector);
      assert.equal(st.isMilestone, st.stageIndex % 5 === 0 || st.stageIndex === 99);
      for (const pl of st.platforms) {
        assert.ok(pl.width > 100 && pl.z > 0 && pl.yMax > pl.yMin, `Stage ${st.stageIndex} platform ${pl.id} geometry valid`);
      }
      for (const hz of st.hazards) {
        assert.ok(hz.period > hz.activeDuration && hz.damage > 0, `Stage ${st.stageIndex} hazard ${hz.id} timings valid`);
      }
      for (const pod of st.rescuePods) {
        assert.ok(['bomb', 'heal', 'score'].includes(pod.reward) && pod.hp > 0 && pod.rescued === false);
      }
      assert.ok(ENEMIES[st.boss.enemyId], `Stage ${st.stageIndex} boss ${st.boss.enemyId} exists in ENEMIES`);
      for (const z of st.ambushZones) {
        for (const sp of z.spawns) {
          assert.ok(ENEMIES[sp.enemyId], `Stage ${st.stageIndex} ambush enemy ${sp.enemyId} exists in ENEMIES`);
        }
      }
      for (const tu of st.turrets) {
        assert.ok(ENEMIES[tu.enemyId], `Stage ${st.stageIndex} turret ${tu.enemyId} exists in ENEMIES`);
      }
      for (const esc of st.boss.phase2Escorts ?? []) {
        assert.ok(ENEMIES[esc.enemyId], `Stage ${st.stageIndex} escort ${esc.enemyId} exists in ENEMIES`);
      }
    }

    // Rewards math: S flawless + firstClear bonus vs lower rank, stage 5 clamps nextUnlockedStage
    const flawlessS = calcContraClearRewards(1, CONTRA_MAX_LIVES, 14000, true);
    assert.equal(flawlessS.rank, 'S');
    assert.equal(flawlessS.flawless, true);
    assert.ok(flawlessS.firstClearBonusCrystals > 0);
    assert.equal(flawlessS.nextUnlockedStage, 2);

    const lowRankB = calcContraClearRewards(2, 1, 2000, false);
    assert.equal(lowRankB.rank, 'B');
    assert.equal(lowRankB.flawless, false);
    assert.equal(lowRankB.firstClearBonusCrystals, 0);
    assert.equal(lowRankB.nextUnlockedStage, 3);

    assert.equal(calcContraClearRewards(5, 2, 30000, true).nextUnlockedStage, 6, 'Stage 5 unlocks Stage 6');
    assert.equal(calcContraClearRewards(99, 2, 90000, true).nextUnlockedStage, 99, 'Stage 99 clamps nextUnlockedStage at 99');
    assert.equal(getContraStage(0).stageIndex, 1, 'stage lookup clamps low');
    assert.equal(getContraStage(500).stageIndex, 99, 'stage lookup clamps high');

    // Milestone Reforge Core rewards + Hardcore bonus
    assert.equal(calcContraClearRewards(3, 3, 14000, true).reforgeCores, 0, 'non-milestone stages grant no cores');
    assert.equal(calcContraClearRewards(5, 3, 20000, true).reforgeCores, 2, 'milestone first clear grants 2 cores');
    assert.equal(calcContraClearRewards(10, 3, 20000, false).reforgeCores, 1, 'milestone repeat grants 1 core');
    assert.equal(calcContraClearRewards(99, 3, 90000, true).reforgeCores, 5, 'Stage 99 grants 5 cores');
    const std1 = calcContraClearRewards(1, 3, 14000, true, 'standard');
    const hc1 = calcContraClearRewards(1, 1, 14000, true, 'hardcore_1life');
    assert.equal(hc1.flawless, true, 'Hardcore 1-life clear with the life intact is flawless');
    assert.equal(hc1.reforgeCores, 1, 'Hardcore adds +1 Reforge Core');
    assert.ok(hc1.crystals > std1.crystals && hc1.gold > std1.gold, 'Hardcore pays more crystals & gold');

    // Backward-compatible legacy SaveData progression via applyContraClearToSave
    const legacySave = createDefaultSave();
    delete legacySave.records.contraUnlockedStage;
    delete legacySave.records.contraBestScores;
    const clear1 = applyContraClearToSave(legacySave, 1, CONTRA_MAX_LIVES, 13500);
    assert.equal(clear1.firstClear, true);
    assert.equal(clear1.isNewBest, true);
    assert.equal(clear1.save.records.contraUnlockedStage, 2);
    assert.equal(clear1.save.records.contraBestScores[1], 13500);
    assert.ok(clear1.save.records.medals.includes('contra_clear_1'));
    assert.ok(clear1.save.records.medals.includes('contra_flawless'));
    assert.ok(clear1.save.gold > legacySave.gold && clear1.save.abyssCrystals > legacySave.abyssCrystals);

    // Replay with lower score keeps higher best score and marks firstClear=false
    const replayLower = applyContraClearToSave(clear1.save, 1, 1, 9000);
    assert.equal(replayLower.firstClear, false);
    assert.equal(replayLower.isNewBest, false);
    assert.equal(replayLower.save.records.contraBestScores[1], 13500);
    assert.equal(replayLower.save.records.contraUnlockedStage, 2);

    // Sub-mode persistence: Hardcore clears & Arcade best stage + milestone cores
    const baseSave = createDefaultSave();
    const hc = applyContraClearToSave(baseSave, 5, 1, 20000, 'hardcore_1life');
    assert.deepEqual(hc.save.records.contraHardcoreClears, [5]);
    assert.ok(hc.save.records.medals.includes('contra_hardcore_clear'));
    assert.equal((hc.save.reforgeCores ?? 0) - (baseSave.reforgeCores ?? 0), 3, 'Stage 5 hardcore first clear = 2 milestone + 1 hardcore cores');
    const arc = applyContraClearToSave(baseSave, 5, 3, 20000, 'arcade_5stage', 5);
    assert.equal(arc.save.records.contraArcadeBestStage, 5);
    assert.ok(arc.save.records.medals.includes('contra_arcade_5_clear'));
    const arcLow = applyContraClearToSave(arc.save, 2, 3, 10000, 'arcade_5stage', 2);
    assert.equal(arcLow.save.records.contraArcadeBestStage, 5, 'arcade best stage never regresses');
    const deep = applyContraClearToSave(baseSave, 99, 3, 99999);
    assert.equal(deep.save.records.contraUnlockedStage, 99);
    assert.equal((deep.save.reforgeCores ?? 0) - (baseSave.reforgeCores ?? 0), 5);
  }

  // 15. v3.0.0 Affix Reforge (Reforge Core vs Crystals + Gold)
  {
    const rng = createSeededRng(5);
    const epicItem = createEquipmentFromTemplate('epic_mazhan_weapon', { uid: 'rf_epic', rng });
    const baseRf = { ...createDefaultSave(), gold: 5000, abyssCrystals: 200, reforgeCores: 0 };
    baseRf.inventory = [...baseRf.inventory, epicItem];

    const crystalCost = getReforgeCost(epicItem, baseRf);
    assert.equal(crystalCost.canReforge, true);
    assert.equal(crystalCost.useCore, false);
    assert.ok(crystalCost.crystalCost > 0 && crystalCost.goldCost > 0);
    const r1 = reforgeEquipmentAffixes(epicItem, baseRf, createSeededRng(11));
    assert.equal(r1.ok, true);
    assert.equal(r1.usedCore, false);
    assert.equal(r1.save.abyssCrystals, 200 - crystalCost.crystalCost);
    assert.equal(r1.save.gold, 5000 - crystalCost.goldCost);
    assert.equal(r1.item.affixes.length, 3, 'epic keeps 3 affixes after reforge');

    const coreSave = { ...baseRf, reforgeCores: 2 };
    const coreCost = getReforgeCost(epicItem, coreSave);
    assert.equal(coreCost.useCore, true);
    assert.equal(coreCost.reforgeCoresCost, 1);
    assert.equal(coreCost.crystalCost, 0);
    assert.equal(coreCost.floorBoostPct, 0.1);
    const r2 = reforgeEquipmentAffixes(epicItem, coreSave, createSeededRng(11));
    assert.equal(r2.ok, true);
    assert.equal(r2.usedCore, true);
    assert.equal(r2.save.reforgeCores, 1, 'one Reforge Core consumed');
    assert.equal(r2.save.abyssCrystals, 200, 'crystals untouched when a core is used');
    assert.ok(r2.save.inventory.find((i) => i.uid === 'rf_epic').affixes.length === 3, 'inventory copy updated');

    // Common gear cannot be reforged; broke players are rejected without side effects
    const commonItem = createStarterEquipment('berserker')[0];
    const cc = getReforgeCost(commonItem, baseRf);
    assert.equal(cc.canReforge, false);
    const commonTry = reforgeEquipmentAffixes(commonItem, baseRf);
    assert.equal(commonTry.ok, false);
    assert.equal(commonTry.save.gold, 5000);
    const broke = reforgeEquipmentAffixes(epicItem, { ...baseRf, gold: 0 });
    assert.equal(broke.ok, false);
    const noCrystals = reforgeEquipmentAffixes(epicItem, { ...baseRf, abyssCrystals: 0, reforgeCores: 0 });
    assert.equal(noCrystals.ok, false);
  }

  // 16. v3.0.0 Twelve Cursed & Epic Relics
  {
    assert.equal(RELICS.length, 12, 'Expected 12 relics');
    assert.equal(new Set(RELICS.map((r) => r.id)).size, 12);
    for (const r of RELICS) {
      assert.ok(['rare', 'epic', 'cursed'].includes(r.rarity), `${r.id} has valid rarity`);
      assert.ok(r.name && r.desc && r.curseDesc && r.mods && typeof r.mods === 'object', `${r.id} fully described`);
      assert.equal(RELIC_MAP[r.id], r);
    }
    assert.equal(getRelicDef('relic_blood_oath').name, '嗜血契约印');
    assert.equal(getRelicDef(null), undefined);
    assert.equal(getRelicDef('nope'), undefined);

    const draft1 = rollRelicDraft(77, [], 3);
    const draft2 = rollRelicDraft(77, [], 3);
    assert.equal(draft1.length, 3);
    assert.equal(new Set(draft1.map((r) => r.id)).size, 3, 'draft picks are unique');
    assert.deepEqual(draft1.map((r) => r.id), draft2.map((r) => r.id), 'draft is deterministic per seed');
    const owned = RELICS.slice(0, 10).map((r) => r.id);
    const small = rollRelicDraft(5, owned, 3);
    assert.equal(small.length, 2, 'only unowned relics are offered');
    assert.ok(small.every((r) => !owned.includes(r.id)));
    assert.deepEqual(rollRelicDraft(1, RELICS.map((r) => r.id), 3), []);

    const neutral = aggregateRelicEffects();
    assert.equal(neutral.damageTakenMult, 1);
    assert.equal(neutral.maxHpMult, 1);
    assert.equal(neutral.defMult, 1);
    const fx = aggregateRelicEffects(['relic_blood_oath', 'relic_glass_core', 'relic_greed_chalice', 'relic_blood_oath', 'bogus']);
    assert.ok(Math.abs(fx.damageTakenMult - 1.2) < 1e-9, 'Blood Oath curse +20% damage taken (duplicates ignored)');
    assert.ok(Math.abs(fx.defMult - 0.7) < 1e-9, 'Glass Core curse -30% defense');
    assert.equal(fx.potionDelta, -1, 'Greed Chalice curse -1 potion');
    assert.ok(Math.abs(fx.goldMultBonus - 0.6) < 1e-9 && Math.abs(fx.crystalMultBonus - 0.6) < 1e-9);
    assert.ok(Math.abs((fx.mods.atkPct ?? 0) - 0.5) < 1e-9, 'Blood Oath +38% and Greed Chalice +12% ATK stack');
    assert.ok(Math.abs(aggregateRelicEffects(['relic_chrono_gear']).maxHpMult - 0.85) < 1e-9);
    assert.ok(Math.abs(aggregateRelicEffects(['relic_breaker_anvil']).toughnessShredBonus - 0.45) < 1e-9);

    const plainMods = aggregateBoonMods({ boonIds: [], duoIds: [] });
    const relicMods = aggregateBoonMods({ boonIds: [], duoIds: [], relicIds: ['relic_blood_oath', 'relic_thunder_capacitor'] });
    assert.ok(relicMods.atkPct > plainMods.atkPct + 0.3, 'relics feed atkPct into aggregated boon mods');
    assert.ok((relicMods.chainLightningBounces ?? 0) >= 2, 'Thunder Capacitor adds chain-lightning bounces');
  }

  // 17. v3.0.0 Hero Trial Tower (10 Heroes x 5 Floors = 50)
  {
    assert.equal(HERO_TRIAL_TOTAL_FLOORS, 50);
    assert.equal(ALL_HERO_TRIAL_FLOORS.length, 50);
    assert.equal(new Set(ALL_HERO_TRIAL_FLOORS.map((f) => f.id)).size, 50, 'all trial floor ids unique');
    for (const cid of Object.keys(CLASSES)) {
      const floors = getHeroTrialFloorsForClass(cid);
      assert.equal(floors.length, 5, `${cid} has 5 trial floors`);
      floors.forEach((f, i) => {
        assert.equal(f.floor, i + 1);
        assert.equal(f.classId, cid);
        assert.ok(f.waves.length >= 1);
        for (const w of f.waves) for (const e of w.enemies) assert.ok(ENEMIES[e.id], `${cid} F${f.floor} enemy ${e.id} exists`);
        assert.ok(f.rewards.gold > 0 && f.rewards.crystals > 0);
      });
      assert.equal(floors[4].condition.ruleTag, 'boss_duel');
      assert.ok(floors[4].bossId && ENEMIES[floors[4].bossId], `${cid} F5 nemesis boss exists`);
      assert.ok(floors[4].rewards.firstClearBadge, `${cid} F5 has a master badge`);
      assert.ok(floors[4].condition.enemyHpMult > floors[0].condition.enemyHpMult, 'floors escalate');
    }
    assert.equal(getHeroTrialSpec('warden', 3).floor, 3);
    assert.equal(getHeroTrialSpec('warden', 99).floor, 5, 'floor lookup clamps high');
    assert.equal(getHeroTrialSpec('warden', -4).floor, 1, 'floor lookup clamps low');

    let tsave = createDefaultSave();
    assert.equal(isHeroTrialFloorUnlocked(tsave, 'warden', 1), true);
    assert.equal(isHeroTrialFloorUnlocked(tsave, 'warden', 2), false);
    const first = applyHeroTrialClear(tsave, 'warden', 1);
    assert.equal(first.result.isFirstClear, true);
    assert.equal(first.result.gold, getHeroTrialSpec('warden', 1).rewards.gold);
    assert.equal(first.save.gold - tsave.gold, first.result.gold);
    assert.equal(getHeroTrialMaxFloor(first.save, 'warden'), 1);
    assert.equal(isHeroTrialFloorUnlocked(first.save, 'warden', 2), true);
    assert.equal(isHeroTrialFloorUnlocked(first.save, 'berserker', 2), false, 'progress is per hero');
    const repeat = applyHeroTrialClear(first.save, 'warden', 1);
    assert.equal(repeat.result.isFirstClear, false);
    assert.equal(repeat.result.gold, Math.round(getHeroTrialSpec('warden', 1).rewards.gold * 0.35), 'repeat clears pay 35%');
    assert.equal(repeat.result.reforgeCores, 0);
    tsave = first.save;
    let sawMaster = null;
    for (let f = 2; f <= 5; f++) {
      const step = applyHeroTrialClear(tsave, 'warden', f);
      assert.equal(step.result.isFirstClear, true);
      tsave = step.save;
      if (f === 4) assert.equal(step.result.reforgeCores, 2);
      if (f === 5) sawMaster = step.result;
    }
    assert.equal(sawMaster.isMasterClear, true);
    assert.equal(sawMaster.reforgeCores, 3);
    assert.ok(tsave.records.medals.includes('hero_trial_f5'));
    assert.ok(tsave.records.medals.includes('hero_trial_master_warden'));
    assert.ok(tsave.records.medals.includes('hero_used_warden'));
    assert.equal(getHeroTrialMaxFloor(tsave, 'warden'), 5);
  }

  // 18. v3.0.0 Endless Mutators & Milestone Twin-Bosses
  {
    assert.equal(ENDLESS_MUTATORS.length, 10);
    assert.equal(new Set(ENDLESS_MUTATORS.map((m) => m.id)).size, 10);
    assert.equal(getEndlessMutatorCountForDepth(0), 0);
    assert.equal(getEndlessMutatorCountForDepth(1), 1);
    assert.equal(getEndlessMutatorCountForDepth(2), 1);
    assert.equal(getEndlessMutatorCountForDepth(3), 2);
    assert.equal(getEndlessMutatorCountForDepth(7), 2);
    assert.equal(getEndlessMutatorCountForDepth(8), 3);
    assert.deepEqual(rollEndlessMutators(42, 0), []);
    for (const depth of [1, 2, 3, 5, 7, 8, 15, 40]) {
      const a = rollEndlessMutators(42, depth);
      const b = rollEndlessMutators(42, depth);
      assert.equal(a.length, getEndlessMutatorCountForDepth(depth));
      assert.equal(new Set(a.map((m) => m.id)).size, a.length, `depth ${depth} mutators unique`);
      assert.deepEqual(a.map((m) => m.id), b.map((m) => m.id), `depth ${depth} roll deterministic`);
    }
    const earlyPool = ENDLESS_MUTATORS.slice(0, 8).map((m) => m.id);
    for (let seed = 1; seed <= 60; seed++) {
      for (const m of rollEndlessMutators(seed, 1)) assert.ok(earlyPool.includes(m.id), 'apex mutators are held back at depth 1-2');
    }

    const glass = ENDLESS_MUTATORS.find((m) => m.id === 'mut_glass_cannon');
    const titan = ENDLESS_MUTATORS.find((m) => m.id === 'mut_titan_shell');
    const agg = aggregateEndlessMutatorMods([glass, titan]);
    assert.ok(Math.abs(agg.enemyHpMult - 0.85 * 1.35) < 0.002);
    assert.ok(Math.abs(agg.enemyAtkMult - 1.4) < 1e-9);
    assert.ok(Math.abs(agg.playerCritBonus - 0.18) < 1e-9);
    assert.ok(Math.abs(agg.lootMultBonus - 0.53) < 1e-9);
    assert.equal(aggregateEndlessMutatorMods([]).enemyHpMult, 1);
    const everything = aggregateEndlessMutatorMods(ENDLESS_MUTATORS);
    assert.ok(everything.enemyHpMult <= 2.8 && everything.enemyAtkMult <= 2.6, 'stacked mutators are clamped');
    assert.ok(everything.playerCritBonus <= 0.4 && everything.playerCdrBonus <= 0.35 && everything.lootMultBonus <= 1.5);
    assert.equal(everything.meteorStorm && everything.deathExplode && everything.extraElites, true);

    assert.equal(isEndlessMilestoneDepth(5), true);
    assert.equal(isEndlessMilestoneDepth(10), true);
    assert.equal(isEndlessMilestoneDepth(4), false);
    assert.equal(isEndlessMilestoneDepth(0), false);
    assert.deepEqual(getEndlessMilestoneTwinBosses(5), ['boss_tau', 'boss_astral_phantom']);
    for (const d of [5, 10, 15, 20, 25, 30, 60]) {
      for (const bid of getEndlessMilestoneTwinBosses(d)) assert.ok(ENEMIES[bid], `milestone ${d} boss ${bid} exists`);
    }
    const m5 = getEndlessMilestoneRewards(5);
    assert.deepEqual([m5.crystals, m5.shards, m5.reforgeCores], [65, 12, 1]);
    const m10 = getEndlessMilestoneRewards(10);
    assert.deepEqual([m10.crystals, m10.shards, m10.reforgeCores], [85, 16, 2]);
    assert.equal(getEndlessMilestoneRewards(6).crystals, 0);
    assert.ok(getEndlessMilestoneRewards(200).reforgeCores <= 5);

    const es = recordEndlessMutatorDepth(createDefaultSave(), 5, 2);
    assert.equal(es.stats.endlessBestDepth, 5);
    assert.equal(es.records.endlessBestMutatorDepth, 5);
    assert.ok(es.records.medals.includes('endless_mutator_5'));
    const noMut = recordEndlessMutatorDepth(createDefaultSave(), 9, 0);
    assert.equal(noMut.records.endlessBestMutatorDepth ?? 0, 0);
    assert.equal(noMut.records.medals.includes('endless_mutator_5'), false);
  }

  // 19. v3.0.0 Five Independent Campaign Bosses + Biome Room Hazards
  {
    const newBosses = ['boss_astral_phantom', 'boss_frost_archon', 'boss_wall_gate', 'boss_sky_gunship', 'boss_magma_scorpion', 'boss_orbital_dreadnought'];
    for (const b of newBosses) {
      assert.ok(ENEMIES[b], `${b} exists in ENEMIES`);
      assert.ok(ENEMIES[b].maxHp > 0 || ENEMIES[b].hp > 0 || ENEMIES[b].baseHp > 0, `${b} has HP`);
    }
    assert.equal(Object.keys(ENEMIES).length, 20, 'v3.2.0 roster has 20 enemy ids (incl. training_dummy)');
    assert.ok(ENEMIES.training_dummy, 'training_dummy enemy def exists');
    assert.ok(ENEMIES.training_dummy.maxHp >= 10000, 'training_dummy has large practice HP pool');
    assert.ok((ENEMIES.training_dummy.toughnessMax ?? 0) > 0, 'training_dummy supports stagger/toughness');
    const actBosses = [1, 2, 3, 4, 5].map((a) => ACT_MAP_META[a].bossId);
    assert.equal(new Set(actBosses).size, 5, 'each Act has an independent boss');
    assert.deepEqual(actBosses, ['boss_tau', 'boss_astral_phantom', 'boss_iron_fortress', 'boss_frost_archon', 'boss_abyss_lord']);
    for (let a = 1; a <= 5; a++) {
      assert.equal(ACT_DIRECTOR_SPECS[a].bossId, ACT_MAP_META[a].bossId, `Act ${a} director & map agree on boss`);
      assert.ok(ENEMIES[ACT_MAP_META[a].bossId]);
    }

    // Deterministic biome hazards: Act 1 poison, Act 2/3 lava, Act 4 ice + pylon, Act 5 void; none in boss / Iron Assault
    const h1 = generateRoomHazards(1, 42, 'combat');
    assert.equal(h1.length, 1);
    assert.equal(h1[0].kind, 'poison_pool');
    assert.deepEqual(generateRoomHazards(1, 42, 'combat'), h1, 'hazards are deterministic');
    assert.equal(generateRoomHazards(2, 42, 'combat')[0].kind, 'lava_geyser');
    assert.equal(generateRoomHazards(3, 42, 'combat')[0].kind, 'lava_geyser');
    const h4 = generateRoomHazards(4, 42, 'combat');
    assert.deepEqual(h4.map((h) => h.kind), ['ice_patch', 'arc_pylon']);
    assert.equal(generateRoomHazards(5, 42, 'combat')[0].kind, 'void_well');
    assert.equal(generateRoomHazards(1, 42, 'endless_abyss').length, 2, 'endless rooms carry two hazards');
    assert.deepEqual(generateRoomHazards(3, 42, 'boss'), []);
    assert.deepEqual(generateRoomHazards(3, 42, 'contra_assault'), []);
    assert.deepEqual(generateRoomHazards(1, 42, 'training'), [], 'training arena has no room hazards');
    for (const hz of [...h1, ...h4]) {
      assert.ok(Number.isFinite(hz.x) && Number.isFinite(hz.y) && hz.radius > 0 && hz.period > 0);
    }
  }

  // 20. v3.1.0 regression: "last act" has ONE owner (hud.ts used `opts.act >= 3` in a 5-act game)
  {
    assert.equal(FINAL_ACT, ACT_COUNT, 'FINAL_ACT tracks ACT_COUNT');
    for (let act = 1; act < ACT_COUNT; act++) assert.equal(isFinalAct(act), false, `Act ${act} is not the final act`);
    assert.equal(isFinalAct(ACT_COUNT), true);
    assert.equal(isFinalAct(ACT_COUNT + 1), true, 'beyond the campaign still counts as final');
    assert.equal(isFinalAct(1, 1), true, 'any Endless depth is "final"');
    assert.equal(isFinalAct(3, 0), false, 'Act 3 of 5 is NOT final (the v3.0.0 extract modal said it was)');

    // The extract-decision modal must narrate Acts 3 and 4 as "continue to the next act", only Act 5 / Endless as final.
    const { mountExtractDecisionModal } = await import('../src/ui/hud.ts');
    const render = (act, endlessDepth) => {
      const box = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {} };
      mountExtractDecisionModal(box, {
        act, endlessDepth, currentMult: 1, nextMult: 1.5, goldEarned: 1, crystalsEarned: 1, soulsEarned: 1, itemsCount: 1, onExtract() {}, onDescend() {},
      });
      return box.innerHTML;
    };
    const finalCopy = '\u9b54\u541b\u9668\u843d';
    for (const act of [1, 2, 3, 4]) {
      const html = render(act, 0);
      assert.ok(!html.includes(finalCopy), `Act ${act} clear must not claim the Abyss Lord fell`);
      assert.ok(html.includes(`\u7b2c ${act + 1} \u5e55`), `Act ${act} clear offers to advance to Act ${act + 1}`);
    }
    assert.ok(render(ACT_COUNT, 0).includes(finalCopy), 'Act 5 clear is the final decision');
    assert.ok(render(2, 3).includes(finalCopy), 'Endless clears use the final-act copy');
  }

  console.log(
    `[test-systems] ALL PASS: ${BOONS.length} boons, ${DUO_SYNERGIES.length} duos, ${MAP_EVENT_IDS.length} events (+3 chains), ${Object.keys(CLASSES).length} heroes, 30 aspects, ${EQUIPMENT_TEMPLATES.length} templates / 7 sets, ${RELICS.length} relics, affix reforge, ${TALENT_NODES.length} talents, ${ACT_COUNT}-act map w/ 5 unique bosses, ${CONTRA_STAGES.length} Iron Assault stages / ${CONTRA_SECTORS.length} sectors, ${HERO_TRIAL_TOTAL_FLOORS} hero trial floors, ${ENDLESS_MUTATORS.length} endless mutators, ${ACHIEVEMENTS.length} achievements, engagement loops, stage director & combat procs verified.`,
  );
}

await runTests();
