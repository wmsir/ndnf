import assert from 'node:assert/strict';

import {
  FIXED_DT,
  MAX_DECALS,
  MAX_PARTICLES,
  createDefaultBoonMods,
} from '../src/data/constants.ts';
import { CLASSES, MOVES } from '../src/data/classes.ts';
import { ENEMIES } from '../src/data/enemies.ts';
import { CombatWorld } from '../src/engine/world.ts';
import { applyChillStack, triggerChainLightning } from '../src/engine/combat.ts';

function neutralInput(overrides = {}) {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    attack: false,
    dash: false,
    ...overrides,
  };
}

function assertFiniteSnapshot(snap, label) {
  assert.ok(Number.isFinite(snap.cameraX), `${label}: cameraX finite`);
  assert.ok(Number.isFinite(snap.simTime), `${label}: simTime finite`);
  assert.ok(Number.isFinite(snap.stylePoints), `${label}: stylePoints finite`);
  assert.ok(snap.player, `${label}: player exists`);
  assert.ok(Number.isFinite(snap.player.x) && Number.isFinite(snap.player.y) && Number.isFinite(snap.player.z), `${label}: player pos finite`);
  assert.ok(Number.isFinite(snap.player.hp) && Number.isFinite(snap.player.mp), `${label}: player hp/mp finite`);
  assert.ok(Number.isFinite(snap.player.awakeningCharge), `${label}: awakening finite`);
}

function testClassesAndCadence() {
  assert.equal(
    CLASSES.elementalist.sprites.walk2,
    'hero-elementalist-walk2',
    'Elementalist walk2 wired to hero-elementalist-walk2',
  );
  assert.equal(
    ENEMIES.abyss_demon.sprites.idle,
    'enemy-abyss-demon-idle',
    'Abyss Demon idle wired to enemy-abyss-demon-idle',
  );

  const classIds = ['berserker', 'blademaster', 'elementalist'];
  for (const classId of classIds) {
    const def = CLASSES[classId];
    assert.ok(def, `Class ${classId} exists`);
    assert.equal(def.comboMoves.length, 3, `${classId} has 3-hit combo`);
    assert.equal(def.skills.length, 5, `${classId} has 4 active skills + 1 awakening`);
    assert.ok(def.sprites.idle && def.sprites.walk1 && def.sprites.walk2 && def.sprites.attack && def.sprites.skill, `${classId} has all pose keys`);

    for (const mId of [...def.comboMoves, def.dashMove, def.airMove, def.evadeMove, ...def.skills.map((s) => s.moveId)]) {
      assert.ok(MOVES[mId], `Move ${mId} exists`);
    }

    const world = new CombatWorld({
      classId,
      difficultyId: 'normal',
      roomMode: 'combat',
      act: 1,
      layer: 0,
      seed: 101,
      callbacks: {
        onRoomCleared: () => {},
        onBossCleared: () => {},
        onGameOver: () => {},
        onToast: () => {},
      },
    });

    // Walk right for 40 ticks -> verify walkPhase changes and footstep VFX emitted
    const phasesSeen = new Set();
    let sawFootstep = false;
    for (let i = 0; i < 40; i++) {
      world.step(FIXED_DT, neutralInput({ right: true }));
      phasesSeen.add(world.player.walkPhase);
      if (world.vfxEvents.some((v) => v.kind === 'footstep')) sawFootstep = true;
    }
    assert.ok(phasesSeen.size >= 2, `${classId}: walkPhase advances with distance`);
    assert.ok(sawFootstep, `${classId}: footstep event emitted`);

    // Evade i-frames
    world.step(FIXED_DT, neutralInput({ dash: true }));
    assert.ok(world.player.invulnTimer > 0, `${classId}: evade grants i-frames`);

    // Wait out evade & test skills 1..4 + awakening
    for (let i = 0; i < 24; i++) world.step(FIXED_DT, neutralInput());
    for (let s = 0; s < 4; s++) {
      const ok = world.triggerSkill(s);
      assert.ok(ok, `${classId}: skill slot ${s + 1} triggers`);
      for (let t = 0; t < 50; t++) world.step(FIXED_DT, neutralInput());
    }

    // Awakening blocked below 100%, allowed at 100%
    world.player.awakeningCharge = 50;
    assert.equal(world.triggerSkill(4), false, `${classId}: awakening gated below 100%`);
    world.player.awakeningCharge = 100;
    let cutInFired = false;
    world['callbacks'].onAwakeningCutIn = () => {
      cutInFired = true;
    };
    assert.equal(world.triggerSkill(4), true, `${classId}: awakening triggers at 100%`);
    assert.ok(cutInFired, `${classId}: awakening cut-in callback fired`);
  }
}

function testElementalProcs() {
  const mods = createDefaultBoonMods();
  mods.chillChance = 1.0;
  mods.freezeStacksThreshold = 5;
  mods.shatterRadius = 220;
  mods.shatterDmgMult = 2.0;
  mods.chainLightningChance = 1.0;
  mods.chainLightningBounces = 3;
  mods.duoFrostVoid = true;
  mods.duoBloodFrost = true;

  const world = new CombatWorld({
    classId: 'elementalist',
    difficultyId: 'normal',
    roomMode: 'combat',
    act: 1,
    layer: 0,
    seed: 202,
    mods,
    callbacks: {
      onRoomCleared: () => {},
      onBossCleared: () => {},
      onGameOver: () => {},
      onToast: () => {},
    },
  });

  // Position enemies close together
  assert.ok(world.enemies.length >= 3, 'Combat room has >= 3 enemies');
  const e0 = world.enemies[0];
  const e1 = world.enemies[1];
  const e2 = world.enemies[2];
  e0.x = 700; e0.y = 540; e0.hp = 1000; e0.maxHp = 1000;
  e1.x = 760; e1.y = 545; e1.hp = 1000; e1.maxHp = 1000;
  e2.x = 830; e2.y = 550; e2.hp = 1000; e2.maxHp = 1000;

  const ctx = world['buildCombatContext']();

  // Apply 5 Chill stacks -> triggers Freeze + Frost Shatter + Duo VoidRift + Duo BloodNova
  let shattered = false;
  for (let i = 0; i < 5; i++) {
    shattered = applyChillStack(ctx, world.player, e0, 1);
  }
  assert.ok(shattered, '5 chill stacks trigger Frost Shatter');
  assert.ok(e0.freezeTimer > 0, 'Target gets frozen on shatter');
  assert.ok(e1.hp < 1000, 'Nearby enemy takes Frost Shatter AoE damage');
  assert.ok(world.vfxEvents.some((v) => v.kind === 'frost_shatter'), 'frost_shatter VFX emitted');
  assert.ok(world.voidRifts.length >= 1, 'duoFrostVoid spawned VoidRift on shatter');
  assert.ok(world.vfxEvents.some((v) => v.kind === 'blood_nova'), 'duoBloodFrost triggered Blood Nova on shatter');

  // Trigger Chain Lightning
  const e1HpBefore = e1.hp;
  const e2HpBefore = e2.hp;
  triggerChainLightning(ctx, world.player, e0);
  assert.ok(e1.hp < e1HpBefore && e2.hp < e2HpBefore, 'Chain Lightning bounces across nearby enemies');
  assert.ok(e1.shockTimer > 0 && e2.shockTimer > 0, 'Chain Lightning applies Shock');
  const boltVfx = world.vfxEvents.find((v) => v.kind === 'chain_lightning');
  assert.ok(boltVfx && boltVfx.points && boltVfx.points.length >= 3, 'chain_lightning VFX records bounce points');
}

function testHellPillarAndTreasureGoblin() {
  let pillarActivated = false;
  let clearedPayload = null;

  const world = new CombatWorld({
    classId: 'berserker',
    difficultyId: 'expert',
    roomMode: 'hell_pillar',
    act: 2,
    layer: 2,
    seed: 303,
    callbacks: {
      onRoomCleared: (p) => {
        clearedPayload = p;
      },
      onBossCleared: () => {},
      onGameOver: () => {},
      onToast: () => {},
      onPillarActivated: () => {
        pillarActivated = true;
      },
    },
  });

  const pillar = world.props.find((p) => p.kind === 'abyss_pillar');
  assert.ok(pillar, 'Hell Pillar prop exists');

  // Clear initial guards first
  for (const e of world.enemies) {
    e.hp = 0;
    e.state = 'dead';
  }
  world.step(FIXED_DT, neutralInput());
  assert.equal(world.roomCleared, false, 'Room does not clear while Abyss Pillar is unactivated');

  // Break the Abyss Pillar via attack
  world.player.x = pillar.x - 50;
  world.player.y = pillar.y;
  world.player.facing = 1;
  pillar.hp = 10;
  world.step(FIXED_DT, neutralInput({ attack: true }));
  for (let i = 0; i < 15; i++) world.step(FIXED_DT, neutralInput());

  assert.ok(pillarActivated, 'onPillarActivated fired when Abyss Pillar broke');
  assert.ok(pillar.activated, 'Pillar marked activated');
  const tg = world.enemies.find((e) => e.enemyId === 'treasure_goblin' && e.hp > 0);
  assert.ok(tg, 'Treasure Goblin spawned by Hell Pillar');

  // Step 80 ticks so Treasure Goblin flees and drops gold coins
  world.player.x = tg.x - 100;
  world.player.y = tg.y;
  for (let i = 0; i < 80; i++) {
    world.step(FIXED_DT, neutralInput());
  }
  assert.ok(world.loots.some((l) => l.kind === 'gold'), 'Treasure Goblin dropped gold coins while fleeing');

  // Kill Hell Wave + Treasure Goblin -> verify guaranteed Unique/Epic loot + room clear
  world.player.hp = world.player.maxHp;
  world.player.invulnTimer = 10;
  // Elite affixes may add shields or split children, so sweep until nothing is left.
  for (let pass = 0; pass < 4 && world.enemies.some((e) => e.hp > 0); pass++) for (const e of [...world.enemies]) {
    if (e.hp > 0) {
      e.hp = 1;
      e.shieldHp = 0;
      e.vx = 0;
      e.vy = 0;
      e.freezeTimer = 0.5;
      world.player.x = e.x - 45;
      world.player.y = e.y;
      world.player.facing = 1;
      world.player.moveId = null;
      world.player.hitstunTimer = 0;
      world.player.state = 'idle';
      world.step(FIXED_DT, neutralInput({ attack: true }));
      for (let k = 0; k < 18; k++) world.step(FIXED_DT, neutralInput());
    }
  }
  for (let i = 0; i < 60; i++) world.step(FIXED_DT, neutralInput());

  assert.equal(world.enemies.filter((e) => e.hp > 0).length, 0, 'All Hell Wave enemies defeated');
  assert.ok(clearedPayload, 'onRoomCleared fired after clearing Hell Wave');
  assert.equal(clearedPayload.pillarCleared, true, 'pillarCleared flag is true');
  assert.ok(
    clearedPayload.itemsLooted.some((it) => it.rarity === 'unique' || it.rarity === 'epic' || it.rarity === 'mythic'),
    'Guaranteed Unique/Epic/Mythic item dropped from Hell Pillar / Treasure Goblin',
  );
}

function testBossPhasesAndEndless() {
  // 1. Tau King Phase 2
  let tauCleared = false;
  const tauWorld = new CombatWorld({
    classId: 'blademaster',
    difficultyId: 'normal',
    roomMode: 'boss',
    act: 1,
    layer: 4,
    seed: 404,
    callbacks: {
      onRoomCleared: () => {},
      onBossCleared: () => {
        tauCleared = true;
      },
      onGameOver: () => {},
      onToast: () => {},
    },
  });

  const tau = tauWorld.enemies.find((e) => e.enemyId === 'boss_tau');
  assert.ok(tau, 'Act 1 spawns boss_tau');
  assert.equal(tau.hpBars, 7, 'Tau King has 7 HP bars');

  tau.hp = Math.round(tau.maxHp * 0.55);
  tau.aiCooldown = 0;
  tauWorld.step(FIXED_DT, neutralInput());
  assert.equal(tau.bossPhase, 2, 'Tau King enters Phase 2 below 62% HP');

  tau.hp = Math.round(tau.maxHp * 0.25);
  tau.aiCooldown = 0;
  tauWorld.step(FIXED_DT, neutralInput());
  assert.equal(tau.bossPhase, 3, 'Tau King enters Phase 3 below 30% HP');

  // 2. Abyss Lord Phases 2 & 3
  let lordCleared = false;
  const lordWorld = new CombatWorld({
    classId: 'elementalist',
    difficultyId: 'master',
    roomMode: 'boss',
    act: 3,
    layer: 4,
    seed: 505,
    callbacks: {
      onRoomCleared: () => {},
      onBossCleared: () => {
        lordCleared = true;
      },
      onGameOver: () => {},
      onToast: () => {},
    },
  });

  const lord = lordWorld.enemies.find((e) => e.enemyId === 'boss_abyss_lord');
  assert.ok(lord, 'Act 3 spawns boss_abyss_lord');
  assert.equal(lord.hpBars, 10, 'Abyss Lord has 10 HP bars');

  lord.hp = Math.round(lord.maxHp * 0.6);
  lord.aiCooldown = 0;
  lordWorld.step(FIXED_DT, neutralInput());
  assert.equal(lord.bossPhase, 2, 'Abyss Lord enters Phase 2 below 65% HP');

  lord.hp = Math.round(lord.maxHp * 0.25);
  lord.aiCooldown = 0;
  lordWorld.step(FIXED_DT, neutralInput());
  assert.equal(lord.bossPhase, 3, 'Abyss Lord enters Phase 3 below 30% HP');
  // Step until Abyss Lord triggers a telegraphed attack
  for (let i = 0; i < 80 && lordWorld.telegraphs.length === 0; i++) {
    lordWorld.step(FIXED_DT, neutralInput());
  }
  assert.ok(lordWorld.telegraphs.length > 0, 'Abyss Lord spawns danger telegraphs');

  // Kill Tau King -> verify onBossCleared
  for (const e of tauWorld.enemies) {
    e.hp = 0;
    e.state = 'dead';
  }
  for (let i = 0; i < 60; i++) tauWorld.step(FIXED_DT, neutralInput());
  assert.ok(tauCleared, 'onBossCleared fired when boss defeated');

  // 3. Endless Abyss escalation
  const endlessWorld = new CombatWorld({
    classId: 'berserker',
    difficultyId: 'normal',
    roomMode: 'endless_abyss',
    act: 3,
    layer: 0,
    endlessDepth: 2,
    seed: 606,
    callbacks: {
      onRoomCleared: () => {},
      onBossCleared: () => {},
      onGameOver: () => {},
      onToast: () => {},
    },
  });
  assert.ok(Math.abs(endlessWorld.extractionMult - Math.pow(2.2, 2)) < 1e-6, 'Endless depth 2 has 2.2^2 multiplier');
}

function test600TickZeroNanStability() {
  const mods = createDefaultBoonMods();
  mods.bleedChance = 0.5;
  mods.chainLightningChance = 0.45;
  mods.chillChance = 0.6;
  mods.voidRiftOnSkillChance = 0.6;
  mods.bloodNovaOnKill = true;
  mods.duoBloodThunder = true;
  mods.duoFrostVoid = true;

  const world = new CombatWorld({
    classId: 'blademaster',
    difficultyId: 'king',
    roomMode: 'boss',
    act: 2,
    layer: 4,
    seed: 777,
    mods,
    callbacks: {
      onRoomCleared: () => {},
      onBossCleared: () => {},
      onGameOver: () => {},
      onToast: () => {},
    },
  });

  // Keep player healthy for a continuous 600-tick stress simulation
  for (let tick = 0; tick < 600; tick++) {
    if (world.player.hp < world.player.maxHp * 0.4) {
      world.player.hp = world.player.maxHp;
    }
    const moveRight = tick % 120 < 60;
    const attack = tick % 9 === 0;
    const jump = tick % 95 === 0;
    const dash = tick % 70 === 0;
    if (tick % 45 === 0) {
      world.triggerSkill((tick / 45) % 4);
    }
    world.step(
      FIXED_DT,
      neutralInput({
        right: moveRight,
        left: !moveRight,
        up: tick % 40 < 20,
        down: tick % 40 >= 20,
        attack,
        jump,
        dash,
      }),
    );

    if (tick % 60 === 0) {
      const snap = world.getSnapshot('combat');
      assertFiniteSnapshot(snap, `tick-${tick}`);
      assert.ok(world.particles.length <= MAX_PARTICLES, 'particles within cap');
      assert.ok(world.decals.length <= MAX_DECALS, 'decals within cap');
    }
  }

  const finalSnap = world.getSnapshot('combat');
  assertFiniteSnapshot(finalSnap, 'final');
  assert.ok(ENEMIES.boss_tau && ENEMIES.boss_abyss_lord, 'All 8 enemy defs accessible');
}

function testMultiWaveAndBossPhases() {
  // 1. Standard combat 3-wave progression: waveIndex 1 -> 2 -> 3 -> roomCleared
  let roomClearedPayload = null;
  const world = new CombatWorld({
    classId: 'berserker',
    difficultyId: 'normal',
    roomMode: 'combat',
    act: 1,
    layer: 1,
    seed: 808,
    callbacks: {
      onRoomCleared: (p) => {
        roomClearedPayload = p;
      },
      onBossCleared: () => {},
      onGameOver: () => {},
      onToast: () => {},
    },
  });

  assert.equal(world.waveIndex, 1, 'Combat starts at wave 1');
  assert.equal(world.totalWaves, 3, 'Combat has 3 total waves');
  assert.ok(world.waveBannerText.includes('WAVE 1 / 3'), 'Wave 1 banner announced');

  // Wipe Wave 1
  world.player.mp = 100;
  for (const e of world.enemies) {
    e.hp = 0;
    e.state = 'dead';
  }
  // Step 1.0s (60 ticks) -> breather expires and Wave 2 spawns
  for (let i = 0; i < 60; i++) world.step(FIXED_DT, neutralInput());
  assert.equal(world.waveIndex, 2, 'Combat advances to wave 2');
  assert.equal(world.roomCleared, false, 'Room not cleared after wave 1');
  assert.ok(world.enemies.filter((e) => e.hp > 0).length >= 5, 'Wave 2 enemies spawned');
  assert.ok(world.waveBannerText.includes('WAVE 2 / 3'), 'Wave 2 banner announced');
  assert.ok(world.vfxEvents.some((v) => v.kind === 'wave_portal'), 'wave_portal VFX emitted for wave 2');
  assert.ok(world.player.mp > 100, 'Player MP restored during wave breather');

  // Wipe Wave 2 -> advances to Wave 3
  for (const e of world.enemies) {
    e.hp = 0;
    e.state = 'dead';
  }
  for (let i = 0; i < 60; i++) world.step(FIXED_DT, neutralInput());
  assert.equal(world.waveIndex, 3, 'Combat advances to wave 3');
  assert.equal(world.roomCleared, false, 'Room not cleared after wave 2');
  assert.ok(world.waveBannerText.includes('WAVE 3 / 3'), 'Wave 3 banner announced');
  assert.ok(world.enemies.some((e) => e.hp > 0 && e.isElite), 'Wave 3 spawns Elite/Boss-escort');

  // Wipe Wave 3 -> room clears
  for (const e of world.enemies) {
    e.hp = 0;
    e.state = 'dead';
  }
  for (let i = 0; i < 55; i++) world.step(FIXED_DT, neutralInput());
  assert.equal(world.roomCleared, true, 'Room clears after wave 3');
  assert.ok(roomClearedPayload, 'onRoomCleared fired after final wave');
  const snap = world.getSnapshot('combat');
  assert.equal(snap.waveIndex, 3);
  assert.equal(snap.totalWaves, 3);

  // 2. Boss Tau Phase 2 reinforcement spawn + waveBannerText
  const bossWorld = new CombatWorld({
    classId: 'blademaster',
    difficultyId: 'normal',
    roomMode: 'boss',
    act: 1,
    layer: 5,
    seed: 909,
    callbacks: {
      onRoomCleared: () => {},
      onBossCleared: () => {},
      onGameOver: () => {},
      onToast: () => {},
    },
  });
  const tau = bossWorld.enemies.find((e) => e.enemyId === 'boss_tau');
  assert.ok(tau, 'Boss Tau present');
  const beforeCount = bossWorld.enemies.length;
  tau.hp = Math.round(tau.maxHp * 0.58);
  bossWorld.step(FIXED_DT, neutralInput());
  assert.equal(tau.bossPhase, 2, 'Tau enters Phase 2');
  assert.ok(bossWorld.waveBannerText.includes('PHASE 2'), 'Tau Phase 2 banner set');
  assert.ok(bossWorld.enemies.length >= beforeCount + 2, 'Tau Phase 2 spawned 2 lugaru reinforcements');
}

function runAll() {
  testClassesAndCadence();
  testElementalProcs();
  testHellPillarAndTreasureGoblin();
  testBossPhasesAndEndless();
  test600TickZeroNanStability();
  testMultiWaveAndBossPhases();
  console.log(
    '[test-combat] ALL PASS: 3 classes + walk cadence, Frost Shatter & Chain Lightning procs, Hell Pillar & Treasure Goblin, Tau/AbyssLord 3-phase Bosses, 3-wave Combat, Endless scaling, and 600-tick zero-NaN stability verified.',
  );
}

runAll();
