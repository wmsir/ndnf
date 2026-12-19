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
  FIXED_DT,
  FORGE_CONFIG,
  SAVE_STORAGE_KEY,
  createDefaultBoonMods,
} from '../src/data/constants.ts';

function runTests() {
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
  assert.equal(Object.keys(SET_BONUSES).length, 3);
  assert.equal(SET_BONUSES.mazhan.name, '战魂不灭');
  assert.equal(SET_BONUSES.youhun.name, '夜魇幽影');
  assert.equal(SET_BONUSES.tianyu.name, '天穹灾厄');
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

  assert.equal(ACHIEVEMENTS.length, 29, `Expected 29 v2.0.0 achievements, got ${ACHIEVEMENTS.length}`);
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
  assert.equal(MAP_EVENT_IDS.length, 10, `Expected 10 events, got ${MAP_EVENT_IDS.length}`);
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
  // Verify all 10 events reachable across seeds
  const seenEvents = new Set();
  for (let s = 0; s < 500; s++) seenEvents.add(pickEvent(s, 'a2_l2_c0'));
  assert.equal(seenEvents.size, 10, 'All 10 events appear across seeds');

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
    assert.equal(CONTRA_STAGE_COUNT, 5);
    assert.equal(CONTRA_STAGES.length, 5, 'Expected 5 Contra Assault stages');
    assert.equal(CONTRA_STAGE_W, 5400);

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

    const finalStageReward = calcContraClearRewards(5, 2, 30000, true);
    assert.equal(finalStageReward.nextUnlockedStage, 5, 'Stage 5 clamps nextUnlockedStage at 5');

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
  }

  console.log(
    `[test-systems] ALL PASS: ${BOONS.length} boons, ${DUO_SYNERGIES.length} duos, ${MAP_EVENT_IDS.length} events, ${Object.keys(CLASSES).length} heroes, 30 aspects, ${EQUIPMENT_TEMPLATES.length} equipment templates, ${TALENT_NODES.length} talents, ${ACT_COUNT}-act map, ${CONTRA_STAGES.length} Contra stages, +12 pity forge, ${ACHIEVEMENTS.length} achievements, engagement loops, stage director, and v1.4.0 combat procs verified.`,
  );
}

runTests();
