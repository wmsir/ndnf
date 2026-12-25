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
import { AudioEngine } from '../src/engine/audio.ts';
import { CONTRA_STAGES } from '../src/systems/contra.ts';
import { getHeroTrialSpec } from '../src/systems/hero-trials.ts';
import { getEndlessMilestoneTwinBosses, rollEndlessMutators } from '../src/systems/endless.ts';
import { applyChillStack, isExecuteWindow, resolveAttackHit, triggerChainLightning } from '../src/engine/combat.ts';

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

  const classIds = ['berserker', 'blademaster', 'elementalist', 'warden'];
  for (const classId of classIds) {
    const def = CLASSES[classId];
    assert.ok(def, `Class ${classId} exists`);
    assert.equal(def.comboMoves.length, 4, `${classId} has 4-hit combo`);
    assert.equal(def.skills.length, 5, `${classId} has 4 active skills + 1 awakening`);
    assert.ok(def.sprites.idle && def.sprites.walk1 && def.sprites.walk2 && def.sprites.attack && def.sprites.skill, `${classId} has all pose keys`);

    for (const mId of [...def.comboMoves, def.dashMove, def.airMove, def.airSlamMove, def.evadeMove, ...def.skills.map((s) => s.moveId)]) {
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

    // Isolated jump arc & air dive slam check (heroic ~195–230px apex, clears z>=65 hazards, crisp landing)
    const jumpWorld = new CombatWorld({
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
    jumpWorld.enemies.length = 0;
    let maxJumpZ = 0;
    let minNormalVz = 0;
    let sawAttackDuringNormalJump = false;
    let airTicksAboveHazard = 0;
    jumpWorld.step(FIXED_DT, neutralInput({ jump: true }));
    for (let i = 0; i < 75; i++) {
      jumpWorld.step(FIXED_DT, neutralInput());
      if (jumpWorld.player.z > maxJumpZ) maxJumpZ = jumpWorld.player.z;
      if (jumpWorld.player.vz < minNormalVz) minNormalVz = jumpWorld.player.vz;
      if (jumpWorld.player.z > 4 && jumpWorld.player.spriteKey === def.sprites.attack) {
        sawAttackDuringNormalJump = true;
      }
      if (jumpWorld.player.z >= 65) airTicksAboveHazard += 1;
      if (i > 5 && jumpWorld.player.z === 0) break;
    }
    assert.ok(
      maxJumpZ >= 188 && maxJumpZ <= 235,
      `${classId}: jump apex ${maxJumpZ.toFixed(1)}px in heroic 188..235px range`,
    );
    assert.ok(
      minNormalVz > -1020,
      `${classId}: normal jump descent vz (${minNormalVz.toFixed(1)}) stays cleanly above -1020 dive threshold`,
    );
    assert.equal(
      sawAttackDuringNormalJump,
      false,
      `${classId}: normal jump never falsely flashes attack dive pose`,
    );
    assert.ok(
      airTicksAboveHazard >= 34,
      `${classId}: crisp hang-time above ground hazards (${airTicksAboveHazard} ticks)`,
    );
    assert.equal(jumpWorld.player.z, 0, `${classId}: lands cleanly back on ground`);

    // Air Dive Slam from near apex reaches vz <= -1120, uses attack dive pose, and lands crisply
    jumpWorld.step(FIXED_DT, neutralInput({ jump: true }));
    for (let i = 0; i < 24; i++) jumpWorld.step(FIXED_DT, neutralInput());
    assert.ok(jumpWorld.player.z >= 150, `${classId}: reaches high air before dive slam (${jumpWorld.player.z.toFixed(1)}px)`);
    jumpWorld.step(FIXED_DT, neutralInput({ airSlam: true }));
    assert.ok(
      jumpWorld.player.vz <= -1120,
      `${classId}: Air Dive Slam velocity (${jumpWorld.player.vz.toFixed(1)}) crosses -1020 dive threshold`,
    );
    assert.equal(
      jumpWorld.player.spriteKey,
      def.sprites.attack,
      `${classId}: Air Dive Slam uses attack dive pose`,
    );
    let landedSlam = false;
    for (let i = 0; i < 20; i++) {
      jumpWorld.step(FIXED_DT, neutralInput());
      if (jumpWorld.player.moveId === def.airSlamMove) {
        landedSlam = true;
        break;
      }
    }
    assert.ok(landedSlam, `${classId}: Air Dive Slam reaches ground crisply & executes ${def.airSlamMove}`);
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

  // 2a. Act 3 Iron Fortress Boss Phases 2 & 3
  const fortWorld = new CombatWorld({
    classId: 'gunner',
    difficultyId: 'normal',
    roomMode: 'boss',
    act: 3,
    layer: 5,
    seed: 504,
    callbacks: {
      onRoomCleared: () => {},
      onBossCleared: () => {},
      onGameOver: () => {},
      onToast: () => {},
    },
  });
  const fortressBoss = fortWorld.enemies.find((e) => e.enemyId === 'boss_iron_fortress');
  assert.ok(fortressBoss, 'Act 3 spawns boss_iron_fortress');
  fortressBoss.hp = Math.round(fortressBoss.maxHp * 0.6);
  fortWorld.step(FIXED_DT, neutralInput());
  assert.equal(fortressBoss.bossPhase, 2, 'Iron Fortress enters Phase 2 below 65% HP');
  fortressBoss.hp = Math.round(fortressBoss.maxHp * 0.25);
  fortWorld.step(FIXED_DT, neutralInput());
  assert.equal(fortressBoss.bossPhase, 3, 'Iron Fortress enters Phase 3 below 32% HP');

  // 2b. Act 5 Abyss Lord Finale Phases 2 & 3
  let lordCleared = false;
  const lordWorld = new CombatWorld({
    classId: 'elementalist',
    difficultyId: 'master',
    roomMode: 'boss',
    act: 5,
    layer: 5,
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
  assert.ok(lord, 'Act 5 spawns boss_abyss_lord');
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
  assert.ok(world.waveBannerText.includes('1 / 3'), 'Wave 1 banner announced');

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
  assert.ok(world.waveBannerText.includes('2 / 3'), 'Wave 2 banner announced');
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
  assert.ok(world.waveBannerText.includes('3 / 3'), 'Wave 3 banner announced');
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

function testComboBufferAirSlamAndCancels() {
  const world = new CombatWorld({
    classId: 'blademaster',
    difficultyId: 'normal',
    roomMode: 'combat',
    act: 1,
    layer: 0,
    seed: 616,
    callbacks: {
      onRoomCleared: () => {},
      onBossCleared: () => {},
      onGameOver: () => {},
      onToast: () => {},
    },
  });

  // Neutralize enemies away from player so hitstun never interrupts combo verification
  for (const e of world.enemies) {
    e.x = 1800;
    e.hp = 9999;
  }

  // 1. 4-hit combo chain with early buffered taps
  const moveIdsSeen = [];
  for (let hit = 0; hit < 4; hit++) {
    world.step(FIXED_DT, neutralInput({ attack: true }));
    if (world.player.moveId) moveIdsSeen.push(world.player.moveId);
    for (let i = 0; i < 11; i++) {
      world.step(FIXED_DT, neutralInput());
    }
  }
  assert.deepEqual(
    moveIdsSeen,
    ['bm_n1', 'bm_n2', 'bm_n3', 'bm_n4'],
    '4-hit combo cycles through bm_n1 -> bm_n2 -> bm_n3 -> bm_n4 cleanly',
  );

  // 2. Skill directional drag aim + chain-cancel cast_ring VFX
  for (let i = 0; i < 30; i++) world.step(FIXED_DT, neutralInput());
  world.step(FIXED_DT, neutralInput({ attack: true }));
  world.step(FIXED_DT, neutralInput());
  const castOk = world.triggerSkill(0, -1);
  assert.ok(castOk, 'triggerSkill cancels normal attack cleanly');
  assert.equal(world.player.facing, -1, 'triggerSkill(0, -1) aims facing left');
  assert.ok(world.vfxEvents.some((v) => v.kind === 'cast_ring'), 'cast_ring VFX emitted on skill trigger');
  assert.ok(
    world.floatingTexts.some((t) => t.text.includes('连携技')),
    'Chain cancel floating callout emitted when canceling basic attack into skill',
  );

  // 3. Dash cancel out of normal attack
  for (let i = 0; i < 45; i++) world.step(FIXED_DT, neutralInput());
  world.step(FIXED_DT, neutralInput({ attack: true }));
  assert.equal(world.player.state, 'attack');
  world.step(FIXED_DT, neutralInput({ dash: true, right: true }));
  assert.equal(world.player.state, 'dash', 'dash cancels normal attack immediately');

  // 4. Analog walk vs outer-rim sprint
  for (let i = 0; i < 15; i++) world.step(FIXED_DT, neutralInput());
  world.step(FIXED_DT, neutralInput({ right: true, moveX: 0.45, moveY: 0, sprint: false }));
  assert.equal(world.player.state, 'walk', 'mid-tilt joystick walks');
  world.step(FIXED_DT, neutralInput({ right: true, moveX: 1, moveY: 0, sprint: true }));
  assert.equal(world.player.state, 'dash', 'outer-rim joystick enters sprint dash');

  // 5. Air juggle 2-hit hover + Air Dive Slam -> air_slam VFX on landing
  for (let i = 0; i < 12; i++) world.step(FIXED_DT, neutralInput());
  world.step(FIXED_DT, neutralInput({ jump: true }));
  for (let i = 0; i < 10; i++) world.step(FIXED_DT, neutralInput());
  assert.ok(world.player.z > 40, 'player rose into air');
  world.step(FIXED_DT, neutralInput({ attack: true }));
  assert.equal(world.player.moveId, 'bm_air', 'first air attack triggered');
  for (let i = 0; i < 14; i++) world.step(FIXED_DT, neutralInput());
  world.step(FIXED_DT, neutralInput({ airSlam: true }));
  let sawAirSlam = false;
  for (let i = 0; i < 35; i++) {
    world.step(FIXED_DT, neutralInput());
    if (world.vfxEvents.some((v) => v.kind === 'air_slam')) sawAirSlam = true;
  }
  assert.equal(world.player.z, 0, 'air dive slam lands back on ground');
  assert.ok(sawAirSlam, 'air_slam VFX emitted upon dive slam landing');
}

function testCombatPolishAndNavigation() {
  // 1. Hit-confirm emits hit_spark (never clones entire ground_slam onto defender)
  const w1 = new CombatWorld({
    classId: 'berserker',
    difficultyId: 'normal',
    roomMode: 'combat',
    act: 1,
    layer: 0,
    seed: 707,
    callbacks: {
      onRoomCleared: () => {},
      onBossCleared: () => {},
      onGameOver: () => {},
      onToast: () => {},
    },
  });
  const e0 = w1.enemies[0];
  e0.x = w1.player.x + 85;
  e0.y = w1.player.y;
  w1.triggerSkill(0); // bsk_skill1 -> ground_slam
  for (let i = 0; i < 20; i++) w1.step(FIXED_DT, neutralInput());
  assert.ok(w1.vfxEvents.some((v) => v.kind === 'hit_spark'), 'Attack hit emits crisp hit_spark VFX');
  const slamCount = w1.vfxEvents.filter((v) => v.kind === 'ground_slam').length;
  assert.equal(slamCount, 1, 'Skill emits its centerpiece ground_slam once instead of repeating per target');

  // 2. Soft melee target assist turns player toward nearby enemy behind them when no X key held
  const w2 = new CombatWorld({
    classId: 'blademaster',
    difficultyId: 'normal',
    roomMode: 'combat',
    act: 1,
    layer: 0,
    seed: 708,
    callbacks: {
      onRoomCleared: () => {},
      onBossCleared: () => {},
      onGameOver: () => {},
      onToast: () => {},
    },
  });
  for (let i = 1; i < w2.enemies.length; i++) {
    w2.enemies[i].hp = 0;
    w2.enemies[i].state = 'dead';
  }
  w2.player.x = 600;
  w2.player.facing = 1;
  w2.enemies[0].x = 480;
  w2.enemies[0].y = w2.player.y;
  w2.step(FIXED_DT, neutralInput({ attack: true }));
  assert.equal(w2.player.facing, -1, 'Soft melee target assist faces nearby enemy when idle attacking');

  // 3. Elementalist ele_n3/ele_n4 projectiles inherit launchZ from MoveDef
  const w3 = new CombatWorld({
    classId: 'elementalist',
    difficultyId: 'normal',
    roomMode: 'combat',
    act: 1,
    layer: 0,
    seed: 709,
    callbacks: {
      onRoomCleared: () => {},
      onBossCleared: () => {},
      onGameOver: () => {},
      onToast: () => {},
    },
  });
  w3.player.comboStep = 2; // ele_n3 has launchZ: 220
  w3.player.comboWindowTimer = 0.8;
  w3.enemies[0].x = w3.player.x + 180;
  w3.enemies[0].y = w3.player.y;
  w3.step(FIXED_DT, neutralInput({ attack: true }));
  for (let i = 0; i < 6; i++) w3.step(FIXED_DT, neutralInput());
  assert.ok(w3.projectiles.length >= 1, 'Elementalist spawned projectile');
  assert.equal(w3.projectiles[0].sourceMoveId, 'ele_n3');
  assert.equal(w3.projectiles[0].launchZ, 220);

  // 4. Navigation off-screen state check
  w2.cameraX = 0;
  w2.enemies[0].x = 1650;
  const nav = w2.getNavigationState();
  assert.equal(nav.phase, 'advance');
  assert.equal(nav.goDirection, 'right');
  assert.equal(nav.offscreenRight, 1);

  // 5. Multi-frame attack choreography (n4 finisher snaps to skill pose) + sloped dash afterimage
  const w4 = new CombatWorld({
    classId: 'berserker',
    difficultyId: 'normal',
    roomMode: 'combat',
    act: 1,
    layer: 0,
    seed: 710,
    callbacks: {
      onRoomCleared: () => {},
      onBossCleared: () => {},
      onGameOver: () => {},
      onToast: () => {},
    },
  });
  w4.player.comboStep = 3; // bsk_n4
  w4.player.comboWindowTimer = 0.8;
  w4.step(FIXED_DT, neutralInput({ attack: true }));
  const windupKey = w4.player.spriteKey;
  for (let i = 0; i < 12; i++) w4.step(FIXED_DT, neutralInput());
  assert.equal(windupKey, CLASSES.berserker.sprites.walk1, 'n4 windup uses coiled preparation frame');
  assert.equal(w4.player.spriteKey, CLASSES.berserker.sprites.skill, 'n4 active finisher switches to skill pose');
  assert.ok(w4.afterimages.some((g) => Math.abs(g.skewX ?? 0) > 0.05), 'Afterimage records dynamic pose shear');
}

function testAddictiveCombatLoops() {
  // 1. Stagger Execute triggers on low-HP stagger-broken elite, refunds 30% skill CD & grants awakening + loot
  const w = new CombatWorld({
    classId: 'berserker',
    difficultyId: 'normal',
    roomMode: 'combat',
    act: 1,
    layer: 1,
    seed: 901,
    callbacks: {
      onRoomCleared: () => {},
      onBossCleared: () => {},
      onGameOver: () => {},
      onToast: () => {},
    },
  });
  const elite = w.spawnEnemy('elite_lugaru', w.player.x + 70, w.player.y);
  elite.hp = Math.max(10, Math.round(elite.maxHp * 0.2));
  elite.staggerBreakTimer = 2.5;
  assert.equal(isExecuteWindow(elite), true, 'Low-HP stagger-broken elite enters Stagger Execute window');

  w.player.skillCooldowns.bsk_skill1 = 10;
  w.player.awakeningCharge = 20;
  w.player.facing = 1;
  w.step(FIXED_DT, neutralInput({ attack: true }));
  for (let i = 0; i < 16; i++) w.step(FIXED_DT, neutralInput());

  assert.equal(elite.hp, 0, 'Stagger Execute instantly finishes elite');
  assert.ok(w.executes >= 1, 'World executes counter incremented');
  assert.ok(
    (w.player.skillCooldowns.bsk_skill1 ?? 0) < 7.5,
    'Stagger Execute refunded ~30% active skill cooldown',
  );
  assert.ok(w.player.awakeningCharge >= 40, 'Stagger Execute granted +20 awakening charge');

  // 2. Mystery Chest prop spawns & bursts into coins + crystals when broken
  const chest = w.spawnProp('mystery_chest', w.player.x + 65, w.player.y);
  chest.hp = 10;
  const lootsBefore = w.loots.length;
  const goldBefore = w.goldEarned;
  const crystalsBefore = w.crystalsEarned;
  w.player.moveId = null;
  w.player.state = 'idle';
  w.step(FIXED_DT, neutralInput({ attack: true }));
  for (let i = 0; i < 14; i++) w.step(FIXED_DT, neutralInput());
  assert.equal(chest.hp, 0, 'Mystery chest broken by player attack');
  assert.equal(w.chestsOpened, 1, 'chestsOpened counter incremented');
  assert.ok(
    w.loots.length > lootsBefore + 2 || w.goldEarned > goldBefore || w.crystalsEarned > crystalsBefore,
    'Mystery chest erupted with coins and crystals',
  );

  // 3. Loot Magnet non-drift invariant: far-away drops NEVER move while enemies remain, close drops pull in
  const farDrop = w.spawnLoot('gold', w.player.x + 600, w.player.y, 15);
  farDrop.z = 0;
  farDrop.vz = 0;
  farDrop.vx = 0;
  farDrop.age = 0.5;
  const farStartX = farDrop.x;
  const nearDrop = w.spawnLoot('gold', w.player.x + 160, w.player.y, 15);
  nearDrop.z = 0;
  nearDrop.vz = 0;
  nearDrop.vx = 0;
  nearDrop.age = 0.5;
  const nearStartX = nearDrop.x;

  w.step(FIXED_DT, neutralInput());
  w.step(FIXED_DT, neutralInput());
  assert.equal(farDrop.x, farStartX, 'Far idle coin stays completely stationary during combat');
  assert.ok(nearDrop.x < nearStartX - 5, 'Nearby landed coin smoothly pulls toward player');
}

function testContraAssaultModeAndTenHeroes() {
  // 1. All 10 heroes have valid moves, archetype, and stable combat instantiation
  const allIds = Object.keys(CLASSES);
  assert.equal(allIds.length, 10, '10 playable hero classes registered');
  for (const id of allIds) {
    const def = CLASSES[id];
    assert.ok(def.archetype === 'melee' || def.archetype === 'ranged', `${id}: has melee/ranged archetype`);
    assert.equal(def.comboMoves.length, 4, `${id}: 4 combo moves`);
    assert.equal(def.skills.length, 5, `${id}: 5 skill slots`);
    for (const mId of [...def.comboMoves, def.dashMove, def.airMove, def.airSlamMove, def.evadeMove, ...def.skills.map((s) => s.moveId)]) {
      assert.ok(MOVES[mId], `${id}: move ${mId} exists`);
    }
  }

  // 2. Contra Assault Mode: 5400px scrolling, capsules, [S]/[L]/[B] powerups, 3-life respawn & Fortress Boss clear
  let clearPayload = null;
  let gameOverCount = 0;
  const cw = new CombatWorld({
    classId: 'gunner',
    difficultyId: 'normal',
    roomMode: 'contra_assault',
    act: 1,
    layer: 0,
    contraStageIndex: 1,
    seed: 20201,
    callbacks: {
      onRoomCleared: (p) => { clearPayload = p; },
      onBossCleared: (p) => { clearPayload = p; },
      onGameOver: () => { gameOverCount += 1; },
      onToast: () => {},
    },
  });

  assert.equal(cw.roomWidth, 5400, 'Contra Stage 1 roomWidth is 5400px');
  assert.ok(cw.props.some((p) => p.kind === 'barricade'), 'Contra stage spawns steel barricades');
  assert.ok(cw.enemies.some((e) => e.enemyId === 'turret_bunker'), 'Contra stage spawns turret bunkers');
  const initSnap = cw.getSnapshot('combat');
  assert.ok(initSnap.contra, 'Snapshot includes contra block');
  assert.equal(initSnap.contra.lives, 3, 'Contra starts with 3 lives');
  assert.equal(initSnap.contra.stageWidth, 5400, 'Contra snapshot stageWidth=5400');

  // Scroll past x > 2000 (clearing ambush locks along the way)
  cw.player.x = 600;
  cw.step(FIXED_DT, neutralInput());
  assert.ok(cw.contraCapsules.length >= 1, 'Crossing capsule triggerX spawns flying red weapon capsule');

  // Pop capsule by shooting / attacking near it -> emits capsule_burst & drops bouncing ContraPowerupDrop
  const cap = cw.contraCapsules[0];
  cw.player.x = cap.x - 40;
  cw.player.y = cap.y;
  cw.player.facing = 1;
  cw.step(FIXED_DT, neutralInput({ attack: true }));
  for (let i = 0; i < 8; i++) cw.step(FIXED_DT, neutralInput());
  assert.ok(
    cw.contraDrops.length >= 1 || cw.contraWeapon !== null,
    'Hitting flying red capsule pops it into a powerup drop (or immediate pickup)',
  );

  // Explicit [S] Spread pickup & 5-way fire check (clear the ambush squad first so the fan stays airborne)
  clearNearbyEnemies(cw, 1100);
  cw.contraDrops.push({
    id: 9991,
    x: cw.player.x,
    y: cw.player.y,
    z: 0,
    vz: 0,
    vx: 0,
    kind: 'spread',
    age: 0.2,
    pickedUp: false,
  });
  cw.step(FIXED_DT, neutralInput());
  assert.equal(cw.contraWeapon, 'spread', 'Picking up [S] equips spread weapon');
  cw.player.moveId = null;
  cw.player.state = 'idle';
  cw.projectiles.length = 0;
  cw.step(FIXED_DT, neutralInput({ attack: true }));
  for (let i = 0; i < 12 && cw.projectiles.length === 0; i++) cw.step(FIXED_DT, neutralInput());
  assert.ok(cw.projectiles.length >= 5, `[S] spread fires 5-way fan (got ${cw.projectiles.length})`);

  // Explicit [L] Laser pickup & piercing beam VFX check
  cw.player.invulnTimer = 3;
  cw.player.hitstunTimer = 0;
  clearNearbyEnemies(cw, 1100);
  cw.contraDrops.length = 0;
  cw.contraDrops.push({
    id: 9992,
    x: cw.player.x,
    y: cw.player.y,
    z: 0,
    vz: 0,
    vx: 0,
    kind: 'laser',
    age: 0.2,
    pickedUp: false,
  });
  cw.step(FIXED_DT, neutralInput());
  assert.equal(cw.contraWeapon, 'laser', 'Picking up [L] equips piercing laser weapon');
  cw.player.moveId = null;
  cw.player.state = 'idle';
  cw.projectiles.length = 0;
  for (let i = 0; i < 20; i++) cw.step(FIXED_DT, neutralInput());
  let sawLaserVfx = false;
  let sawPiercingLaser = false;
  cw.step(FIXED_DT, neutralInput({ attack: true }));
  for (let i = 0; i < 15; i++) {
    cw.step(FIXED_DT, neutralInput());
    if (cw.vfxEvents.some((v) => v.kind === 'laser_beam')) sawLaserVfx = true;
    if (cw.projectiles.some((p) => p.sourceMoveId === 'contra_laser' && p.pierce)) sawPiercingLaser = true;
  }
  assert.ok(sawLaserVfx, '[L] laser emits laser_beam VFX');
  assert.ok(sawPiercingLaser, '[L] laser spawns piercing laser projectile');

  // Explicit [B] Barrier pickup
  cw.contraDrops.push({
    id: 9993,
    x: cw.player.x,
    y: cw.player.y,
    z: 0,
    vz: 0,
    vx: 0,
    kind: 'barrier',
    age: 0.2,
    pickedUp: false,
  });
  cw.step(FIXED_DT, neutralInput());
  assert.ok(cw.contraBarrierTimer > 7, '[B] barrier grants ~8s invulnerability');

  // Advance across corridor past x > 2200 -> verify camera scrolls smoothly > 800
  cw.player.x = 2400;
  for (let i = 0; i < 40; i++) cw.step(FIXED_DT, neutralInput());
  assert.ok(cw.cameraX > 800, `Contra camera scrolls past 800px (camX=${cw.cameraX.toFixed(1)})`);

  // Classic 3-Lives Respawn: lethal damage decrements lives 3 -> 2, respawns from z=240 with invuln, NO GameOver
  cw.hitstopTimer = 0;
  cw.projectiles.length = 0;
  cw.player.hp = 0;
  cw.step(FIXED_DT, neutralInput());
  assert.equal(gameOverCount, 0, 'First death in Contra uses 1 life without Game Over');
  assert.equal(cw.contraLives, 2, 'Contra lives decremented from 3 to 2');
  assert.equal(cw.player.hp, cw.player.maxHp, 'Respawn restores full HP');
  assert.ok(cw.player.z > 200, `Respawn drops in from upper sky (z=${cw.player.z.toFixed(1)})`);
  assert.ok(cw.player.invulnTimer > 2.0, 'Respawn grants 2.6s invulnerability');
  assert.equal(cw.contraWeapon, null, 'Respawn resets special weapon cleanly');

  // Advance to Boss trigger (x >= 4450) -> spawns Iron Fortress Boss, defeating it clears stage with score & lives
  cw.player.x = 4520;
  cw.player.z = 0;
  cw.player.vz = 0;
  cw.step(FIXED_DT, neutralInput());
  const fortress = cw.enemies.find((e) => e.enemyId === 'boss_iron_fortress' && e.hp > 0);
  assert.ok(fortress, 'Crossing boss triggerX spawns boss_iron_fortress');
  assert.ok(cw.getSnapshot('combat').contra?.bossActive, 'Contra snapshot marks bossActive=true');

  // Defeat Fortress Boss & step through clear delay
  fortress.hp = 0;
  fortress.state = 'dead';
  for (let i = 0; i < 65 && !clearPayload; i++) cw.step(FIXED_DT, neutralInput());
  assert.ok(clearPayload, 'Defeating Iron Fortress invokes onRoomCleared');
  assert.equal(clearPayload.roomMode, 'contra_assault');
  assert.equal(clearPayload.contraStageIndex, 1);
  assert.equal(clearPayload.contraLivesLeft, 2);
  assert.ok(clearPayload.contraScore >= 2000, `Contra clear includes remaining-lives score bonus (${clearPayload.contraScore})`);
  assertFiniteSnapshot(cw.getSnapshot('combat'), 'Contra clear snapshot');
}

function clearNearbyEnemies(w, radius) {
  for (let i = w.enemies.length - 1; i >= 0; i--) {
    const e = w.enemies[i];
    if (!e.isBoss && Math.abs(e.x - w.player.x) < radius) w.enemies.splice(i, 1);
  }
}

function stepN(w, n, input = neutralInput(), p2Input) {
  for (let i = 0; i < n; i++) w.step(FIXED_DT, input, p2Input);
}

/** Keeps the hero alive & invulnerable while a scenario runs for many ticks (stability soak). */
function soak(w, n, input = neutralInput(), p2Input) {
  for (let i = 0; i < n; i++) {
    w.player.hp = w.player.maxHp;
    w.player.invulnTimer = Math.max(w.player.invulnTimer, 1);
    w.step(FIXED_DT, input, p2Input);
  }
}

const noopCallbacks = {
  onRoomCleared: () => {},
  onBossCleared: () => {},
  onGameOver: () => {},
  onToast: () => {},
};

function makeAssaultWorld(stageIndex, extra = {}) {
  return new CombatWorld({
    classId: 'gunner',
    difficultyId: 'normal',
    roomMode: 'contra_assault',
    act: 1,
    layer: 0,
    contraStageIndex: stageIndex,
    seed: 30000 + stageIndex,
    callbacks: noopCallbacks,
    ...extra,
  });
}

function testIronAssaultV3Mechanics() {
  // 1. Stage 1 & Stage 99 boot with platforms, hazards, rescue pods & snapshot fields
  for (const idx of [1, 99]) {
    const w = makeAssaultWorld(idx);
    assert.equal(w.roomWidth, 5400, `Stage ${idx} is 5400px`);
    assert.equal(w.contraStageIndex, idx);
    assert.ok(w.contraPlatforms.length >= 3, `Stage ${idx} has elevated platforms`);
    assert.ok(w.contraHazards.length >= 1, `Stage ${idx} has arena hazards`);
    assert.ok(w.contraRescuePods.length >= 1, `Stage ${idx} has rescue pods`);
    assert.ok(w.contraNovaBombs >= 2, 'Nova Bombs start stocked');
    const snap = w.getSnapshot('combat');
    assert.equal(snap.contra.stageIndex, idx);
    assert.ok(snap.contra.novaBombs >= 2 && snap.contra.maxNovaBombs >= 3);
    assert.ok(Array.isArray(snap.contraPlatforms) && snap.contraPlatforms.length >= 3, 'snapshot exposes platforms');
    assertFiniteSnapshot(snap, `Iron Assault stage ${idx} boot`);
  }

  // 2. Elevated platform landing
  {
    const w = makeAssaultWorld(1);
    clearNearbyEnemies(w, 5400);
    const plat = w.contraPlatforms[0];
    w.player.x = plat.x + plat.width * 0.5;
    w.player.y = (plat.yMin + plat.yMax) * 0.5;
    w.player.z = plat.z + 70;
    w.player.vz = 0;
    w.player.invulnTimer = 5;
    stepN(w, 50);
    assert.ok(
      Math.abs(w.player.z - plat.z) < 8,
      `Hero lands on the elevated steel catwalk (z=${w.player.z.toFixed(1)} vs ${plat.z})`,
    );
    // Dropping off the platform edge returns to ground level
    w.player.x = plat.x + plat.width + 160;
    stepN(w, 80);
    assert.ok(w.player.z < 8, `Hero falls back to ground beyond the platform (z=${w.player.z.toFixed(1)})`);
  }

  // 3. Crouch + 8-way aim
  {
    const w = makeAssaultWorld(1);
    clearNearbyEnemies(w, 5400);
    w.step(FIXED_DT, neutralInput({ down: true }));
    assert.equal(w.contraCrouching, true, 'Holding Down on the ground crouches');
    assert.equal(w.getSnapshot('combat').contra.crouching, true, 'snapshot reports crouching');
    w.step(FIXED_DT, neutralInput({ crouch: true }));
    assert.equal(w.contraCrouching, true, 'explicit crouch input also crouches');
    w.step(FIXED_DT, neutralInput());
    assert.equal(w.contraCrouching, false, 'releasing Down stands back up');
    w.step(FIXED_DT, neutralInput({ up: true }));
    assert.equal(w.contraAimAngleDeg, -90, 'Up aims straight up');
    w.step(FIXED_DT, neutralInput({ up: true, right: true }));
    assert.equal(w.contraAimAngleDeg, -45, 'Up+Right aims 45 degrees upward');
    w.step(FIXED_DT, neutralInput({ right: true }));
    assert.equal(w.contraAimAngleDeg, 0, 'Right alone aims forward');
  }

  // 4. Reserve weapon swap (edge-triggered) & Nova Bomb (clears enemy fire, damages screen, spends a bomb)
  {
    const w = makeAssaultWorld(1);
    assert.equal(w.swapContraWeapon(), false, 'swap is a no-op without a reserve weapon');
    w.contraWeapon = 'spread';
    w.contraReserveWeapon = 'laser';
    w.step(FIXED_DT, neutralInput({ swapWeapon: true }));
    assert.equal(w.contraWeapon, 'laser', 'swapWeapon input promotes the reserve weapon');
    assert.equal(w.contraReserveWeapon, 'spread', 'previous weapon becomes the reserve');
    w.step(FIXED_DT, neutralInput({ swapWeapon: true }));
    assert.equal(w.contraWeapon, 'laser', 'holding swap does not re-trigger (edge only)');
    w.step(FIXED_DT, neutralInput());
    w.step(FIXED_DT, neutralInput({ swapWeapon: true }));
    assert.equal(w.contraWeapon, 'spread', 'second press swaps back');
    const snapSwap = w.getSnapshot('combat').contra;
    assert.equal(snapSwap.weapon, 'spread');
    assert.equal(snapSwap.reserveWeapon, 'laser');

    // Nova Bomb
    const target = w.spawnEnemy('assault_trooper', w.player.x + 260, w.player.y);
    target.hp = target.maxHp = 40;
    const bombsBefore = w.contraNovaBombs;
    w.player.invulnTimer = 0;
    w.step(FIXED_DT, neutralInput({ novaBomb: true }));
    assert.equal(w.contraNovaBombs, bombsBefore - 1, 'Nova Bomb spends one bomb');
    assert.ok(w.vfxEvents.some((v) => v.kind === 'nova_bomb'), 'Nova Bomb emits nova_bomb VFX');
    assert.ok(w.player.invulnTimer > 1, 'Nova Bomb grants brief invulnerability');
    stepN(w, 6);
    assert.ok(target.hp <= 0 || target.state === 'dead', 'Nova Bomb wipes weak on-screen enemies');
    assert.equal(w.projectiles.filter((p) => !p.isPlayerOwned).length, 0, 'enemy projectiles are cleared');
    w.contraNovaBombs = 0;
    assert.equal(w.triggerNovaBomb(), false, 'no bombs -> no detonation');
    assert.equal(w.contraNovaBombs, 0);
  }

  // 5. Rescue pods: shoot one open, bomb another (Stage 5 has 2 pods: score + bomb supply)
  {
    const w = makeAssaultWorld(5);
    clearNearbyEnemies(w, 5400);
    assert.ok(w.contraRescuePods.length >= 2);
    const podA = w.contraRescuePods[0];
    podA.hp = podA.maxHp = 5;
    w.player.x = podA.x - 70;
    w.player.y = podA.y;
    w.player.facing = 1;
    w.player.invulnTimer = 9;
    const scoreBefore = w.contraScore;
    w.step(FIXED_DT, neutralInput({ attack: true }));
    for (let i = 0; i < 40 && !podA.rescued; i++) w.step(FIXED_DT, neutralInput());
    assert.equal(podA.rescued, true, 'Shooting a rescue pod cracks it open');
    assert.ok(w.contraRescues >= 1);
    assert.ok(w.contraScore >= scoreBefore + 500, 'Rescue grants score');

    const podB = w.contraRescuePods[1];
    w.player.x = podB.x - 90;
    w.player.y = podB.y;
    stepN(w, 30);
    const bombsBefore = w.contraNovaBombs;
    w.player.invulnTimer = 9;
    w.step(FIXED_DT, neutralInput({ novaBomb: true }));
    assert.equal(podB.rescued, true, 'Nova Bomb also cracks on-screen rescue pods');
    assert.ok(w.contraRescues >= 2);
    assert.ok(
      w.contraNovaBombs >= bombsBefore - 1 && w.contraNovaBombs <= 3,
      'bomb-supply pod refunds a bomb (bounded by the 3-bomb cap)',
    );
  }

  // 6. Boss armor shield + break across all 5 mech bosses (Stages 1..5) and the Stage 99 finale
  for (const idx of [1, 2, 3, 4, 5, 99]) {
    const stageDef = CONTRA_STAGES[idx - 1];
    const w = makeAssaultWorld(idx);
    clearNearbyEnemies(w, 6000);
    w.player.x = 4520;
    w.player.z = 0;
    w.player.invulnTimer = 5;
    stepN(w, 4);
    const boss = w.enemies.find((e) => e.isBoss && e.hp > 0);
    assert.ok(boss, `Stage ${idx}: boss spawns at triggerX`);
    assert.equal(boss.enemyId, stageDef.boss.enemyId, `Stage ${idx}: boss is ${stageDef.boss.enemyId}`);
    assert.ok((boss.shieldMax ?? 0) > 0 && (boss.shieldHp ?? 0) === boss.shieldMax, `Stage ${idx}: boss spawns with armor shield`);
    assert.equal(w.contraBossArmorBroken, false);
    assert.equal(w.getSnapshot('combat').contra.bossActive, true);

    const scoreBefore = w.contraScore;
    boss.shieldHp = 0;
    w.player.invulnTimer = 5;
    w.step(FIXED_DT, neutralInput());
    assert.equal(w.contraBossArmorBroken, true, `Stage ${idx}: armor break detected`);
    assert.ok(w.contraScore >= scoreBefore + 1000, `Stage ${idx}: armor break awards +1000`);
    assert.ok(w.vfxEvents.some((v) => v.kind === 'shield_break'), `Stage ${idx}: shield_break VFX`);

    soak(w, 420);
    assertFiniteSnapshot(w.getSnapshot('combat'), `Stage ${idx} boss soak`);
    for (const a of [w.player, ...w.enemies]) {
      assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.z) && Number.isFinite(a.hp), `Stage ${idx}: finite actors (0 NaN)`);
    }
  }

  // 7. Stage hazards cycle; sub-mode lives
  {
    const w = makeAssaultWorld(1);
    clearNearbyEnemies(w, 5400);
    const hz = w.contraHazards[0];
    let sawActive = false;
    let sawIdle = false;
    for (let i = 0; i < 60 * 9; i++) {
      w.player.invulnTimer = 5;
      w.step(FIXED_DT, neutralInput());
      if (hz.active) sawActive = true;
      else sawIdle = true;
    }
    assert.ok(sawActive && sawIdle, 'Iron Assault hazards cycle between active and idle phases');

    let overs = 0;
    const hard = makeAssaultWorld(1, {
      contraSubMode: 'hardcore_1life',
      callbacks: { ...noopCallbacks, onGameOver: () => { overs += 1; } },
    });
    assert.equal(hard.contraLives, 1, 'Hardcore starts with a single life');
    assert.equal(hard.contraMaxLives, 1);
    assert.equal(hard.getSnapshot('combat').contra.subMode, 'hardcore_1life');
    hard.player.hp = 0;
    stepN(hard, 6);
    assert.ok(overs >= 1 || hard.contraLives === 0, 'Hardcore: first death ends the run (no respawn)');

    const arcade = makeAssaultWorld(1, { contraSubMode: 'arcade_5stage' });
    assert.equal(arcade.contraLives, 3);
    assert.equal(arcade.getSnapshot('combat').contra.subMode, 'arcade_5stage');
    const carry = makeAssaultWorld(2, {
      contraSubMode: 'arcade_5stage',
      arcadeStageOffset: 1,
      initialContraLives: 2,
      initialContraWeapon: 'laser',
      initialContraReserveWeapon: 'spread',
      initialContraBombs: 3,
      initialContraScore: 4200,
    });
    assert.equal(carry.contraLives, 2, 'Arcade carries lives into the next stage');
    assert.equal(carry.contraWeapon, 'laser');
    assert.equal(carry.contraReserveWeapon, 'spread');
    assert.equal(carry.contraNovaBombs, 3);
    assert.equal(carry.contraScore, 4200);
  }
}

function testBiomeRoomHazards() {
  const expected = { 1: ['poison_pool'], 2: ['lava_geyser'], 3: ['lava_geyser'], 4: ['ice_patch', 'arc_pylon'], 5: ['void_well', 'void_well'] };
  for (let act = 1; act <= 5; act++) {
    const w = new CombatWorld({
      classId: 'berserker',
      difficultyId: 'normal',
      roomMode: 'combat',
      act,
      layer: 2,
      seed: 700 + act,
      callbacks: noopCallbacks,
    });
    assert.deepEqual(w.roomHazards.map((h) => h.kind), expected[act], `Act ${act} biome hazards`);
    assert.deepEqual(w.getSnapshot('combat').roomHazards?.map((h) => h.kind), expected[act], 'snapshot exposes hazards');
    soak(w, 400);
    assertFiniteSnapshot(w.getSnapshot('combat'), `Act ${act} hazard soak`);
  }

  // Standing in the Act 1 poison pool hurts; leaving it does not
  const w = new CombatWorld({
    classId: 'berserker',
    difficultyId: 'normal',
    roomMode: 'combat',
    act: 1,
    layer: 2,
    seed: 701,
    callbacks: noopCallbacks,
  });
  clearNearbyEnemies(w, 5400);
  const pool = w.roomHazards[0];
  w.player.x = pool.x;
  w.player.y = pool.y;
  w.player.z = 0;
  w.player.invulnTimer = 0;
  w.roomHazardTickCd = 0;
  const hpBefore = w.player.hp;
  stepN(w, 20);
  assert.ok(w.player.hp < hpBefore, 'Poison pool ticks damage on a standing hero');

  // Boss rooms stay hazard-free
  const boss = new CombatWorld({ classId: 'berserker', difficultyId: 'normal', roomMode: 'boss', act: 2, layer: 5, seed: 5, callbacks: noopCallbacks });
  assert.equal(boss.roomHazards.length, 0, 'boss rooms carry no extra hazards');
  assert.equal(boss.enemies.some((e) => e.enemyId === 'boss_astral_phantom'), true, 'Act 2 boss is the Astral Phantom');
  const act4 = new CombatWorld({ classId: 'berserker', difficultyId: 'normal', roomMode: 'boss', act: 4, layer: 5, seed: 5, callbacks: noopCallbacks });
  assert.equal(act4.enemies.some((e) => e.enemyId === 'boss_frost_archon'), true, 'Act 4 boss is the Frost Archon');
  for (const b of [boss, act4]) {
    soak(b, 500);
    assertFiniteSnapshot(b.getSnapshot('combat'), 'new campaign boss soak');
  }
}

function testHeroTrialMode() {
  for (const [classId, floor] of [['gunner', 1], ['warden', 2], ['berserker', 5], ['mecha', 5]]) {
    const spec = getHeroTrialSpec(classId, floor);
    let payload = null;
    const w = new CombatWorld({
      classId,
      difficultyId: 'normal',
      roomMode: 'hero_trial',
      act: spec.act,
      layer: spec.floor,
      seed: spec.seed,
      heroTrialSpec: spec,
      callbacks: {
        ...noopCallbacks,
        onRoomCleared: (p) => { payload = p; },
        onBossCleared: (p) => { payload = p; },
      },
    });
    assert.equal(w.roomMode, 'hero_trial');
    assert.equal(w.heroTrialSpec.id, spec.id);
    assert.equal(w.totalWaves, spec.waves.length, `${classId} F${floor} wave count`);
    assert.ok(w.enemies.length > 0, `${classId} F${floor} spawns its first wave`);
    if (spec.bossId) {
      assert.ok(w.enemies.some((e) => e.enemyId === spec.bossId && e.isBoss), `${classId} F${floor} spawns nemesis ${spec.bossId}`);
    }
    if (spec.condition.timeLimitSec) {
      assert.ok(w.roomTrialState && w.roomTrialState.kind === 'speed', 'timed trial floors arm a speed challenge');
    }
    // Fight a few seconds first for NaN safety, then end waves by force
    soak(w, 180);
    for (let i = 0; i < 2400 && !payload; i++) {
      w.player.hp = w.player.maxHp;
      w.player.invulnTimer = Math.max(w.player.invulnTimer, 1);
      for (const e of w.enemies) { e.hp = 0; }
      w.step(FIXED_DT, neutralInput());
    }
    assert.ok(payload, `${classId} F${floor} trial clears once all waves fall`);
    assert.equal(payload.roomMode, 'hero_trial');
    assert.equal(payload.heroTrialClass, classId);
    assert.equal(payload.heroTrialFloor, floor);
    assertFiniteSnapshot(w.getSnapshot('combat'), `${classId} F${floor} trial clear`);
  }
}

function testEndlessMutatorsAndTwinBosses() {
  // Depth 5: milestone twin-boss with 2 rolled mutators
  const mutators = rollEndlessMutators(2026, 5);
  assert.equal(mutators.length, 2);
  let payload = null;
  const w = new CombatWorld({
    classId: 'warden',
    difficultyId: 'normal',
    roomMode: 'endless_abyss',
    act: 5,
    layer: 0,
    endlessDepth: 5,
    seed: 5105,
    endlessMutators: mutators,
    callbacks: { ...noopCallbacks, onRoomCleared: (p) => { payload = p; }, onBossCleared: (p) => { payload = p; } },
  });
  const [idA, idB] = getEndlessMilestoneTwinBosses(5);
  const bosses = w.enemies.filter((e) => e.isBoss);
  assert.equal(bosses.length, 2, 'Milestone depth spawns two bosses');
  assert.deepEqual(new Set(bosses.map((b) => b.enemyId)), new Set([idA, idB]));
  for (const b of bosses) {
    assert.ok(b.maxHp > 0 && b.hp === b.maxHp);
  }
  assert.equal(w.activeMutators.length, 2, 'mutators are active on the world');
  assert.ok(w.mutatorMods.enemyHpMult > 0 && w.mutatorMods.enemyAtkMult > 0);
  soak(w, 500);
  assertFiniteSnapshot(w.getSnapshot('combat'), 'endless depth 5 twin-boss soak');

  for (let i = 0; i < 2400 && !payload; i++) {
    w.player.hp = w.player.maxHp;
    w.player.invulnTimer = Math.max(w.player.invulnTimer, 1);
    for (const e of w.enemies) e.hp = 0;
    w.step(FIXED_DT, neutralInput());
  }
  assert.ok(payload, 'Milestone twin-boss room clears');
  assert.equal(payload.roomMode, 'endless_abyss');
  assert.equal(payload.endlessDepth, 5);
  assert.deepEqual((payload.endlessMutators ?? []).slice().sort(), mutators.map((m) => m.id).sort(), 'clear payload reports active mutators');

  // Mutators scale enemies: titan shell (+35% HP) beats an unmutated room at depth 4
  const titan = rollEndlessMutators(1, 1);
  const base = new CombatWorld({ classId: 'warden', difficultyId: 'normal', roomMode: 'endless_abyss', act: 5, layer: 0, endlessDepth: 4, seed: 9, callbacks: noopCallbacks });
  const mut = new CombatWorld({ classId: 'warden', difficultyId: 'normal', roomMode: 'endless_abyss', act: 5, layer: 0, endlessDepth: 4, seed: 9, endlessMutators: titan, callbacks: noopCallbacks });
  assert.equal(base.activeMutators.length, 0);
  assert.equal(mut.activeMutators.length, titan.length);
  const m = mut.mutatorMods;
  assert.ok(m.enemyHpMult !== 1 || m.enemyAtkMult !== 1 || m.extraElites || m.meteorStorm || m.deathExplode, 'rolled mutator changes the room rules');
  soak(mut, 300);
  assertFiniteSnapshot(mut.getSnapshot('combat'), 'mutated endless soak');

  // Meteor storm mutator drops telegraphed blasts without destabilising the sim
  const storm = new CombatWorld({
    classId: 'warden',
    difficultyId: 'normal',
    roomMode: 'endless_abyss',
    act: 5,
    layer: 0,
    endlessDepth: 4,
    seed: 11,
    endlessMutators: [{ id: 'mut_meteor_storm', name: 'storm', icon: '*', desc: '', color: '#f70', meteorStorm: true, lootMultBonus: 0.25 }],
    callbacks: noopCallbacks,
  });
  soak(storm, 400);
  assertFiniteSnapshot(storm.getSnapshot('combat'), 'meteor storm soak');
}

function testRelicEffectsOnWorld() {
  const mk = (relicIds) =>
    new CombatWorld({ classId: 'berserker', difficultyId: 'normal', roomMode: 'combat', act: 1, layer: 1, seed: 33, relicIds, callbacks: noopCallbacks });
  const plain = mk([]);
  const gear = mk(['relic_chrono_gear']);
  assert.deepEqual(gear.relicIds, ['relic_chrono_gear']);
  assert.ok(gear.player.maxHp < plain.player.maxHp, 'Runaway Gear curse lowers max HP');
  const potions = mk(['relic_greed_chalice', 'relic_vampire_fang']);
  assert.ok(potions.potionMax < plain.potionMax, 'potion-cap curses reduce carried potions');
  soak(gear, 300);
  assertFiniteSnapshot(gear.getSnapshot('combat'), 'relic world soak');
}

function testCoopPartner() {
  // AI Buddy: spawns, acts, deals damage with zero NaN
  const ai = new CombatWorld({
    classId: 'berserker',
    difficultyId: 'normal',
    roomMode: 'combat',
    act: 1,
    layer: 1,
    seed: 44,
    coopConfig: { enabled: true, partnerClassId: 'mecha', controlMode: 'ai_buddy' },
    callbacks: noopCallbacks,
  });
  assert.ok(ai.coopPartner, 'AI buddy partner spawns');
  assert.equal(ai.coopPartner.classId, 'mecha');
  assert.equal(ai.coopPartner.isPlayer, true);
  assert.equal(ai.getSnapshot('combat').coopPartner?.classId, 'mecha', 'snapshot exposes the partner');
  const partnerStart = { x: ai.coopPartner.x, y: ai.coopPartner.y };
  let totalDamage = 0;
  const enemyHpStart = ai.enemies.reduce((a, e) => a + e.hp, 0);
  soak(ai, 900);
  totalDamage = enemyHpStart - ai.enemies.reduce((a, e) => a + Math.max(0, e.hp), 0);
  assert.ok(
    Math.hypot(ai.coopPartner.x - partnerStart.x, ai.coopPartner.y - partnerStart.y) > 20 || totalDamage > 0 || ai.kills > 0,
    'AI buddy moves or fights',
  );
  for (const k of ['x', 'y', 'z', 'hp', 'mp']) assert.ok(Number.isFinite(ai.coopPartner[k]), `partner.${k} finite`);
  assertFiniteSnapshot(ai.getSnapshot('combat'), 'AI buddy soak');

  // Auto-revive after being downed
  const rev = new CombatWorld({
    classId: 'berserker', difficultyId: 'normal', roomMode: 'combat', act: 1, layer: 1, seed: 45,
    coopConfig: { enabled: true, partnerClassId: 'archer', controlMode: 'ai_buddy' }, callbacks: noopCallbacks,
  });
  rev.coopPartner.hp = 0;
  soak(rev, 60 * 9);
  assert.ok(rev.coopPartner.hp > 0 && rev.coopPartner.state !== 'dead', 'downed partner auto-revives after ~8s');

  // Local 2P: P2 input drives the partner
  const local = new CombatWorld({
    classId: 'berserker', difficultyId: 'normal', roomMode: 'combat', act: 1, layer: 1, seed: 46,
    coopConfig: { enabled: true, partnerClassId: 'gunner', controlMode: 'local_2p' }, callbacks: noopCallbacks,
  });
  const x0 = local.coopPartner.x;
  soak(local, 90, neutralInput(), neutralInput({ right: true }));
  assert.ok(local.coopPartner.x > x0 + 20, `P2 input walks the partner right (dx=${(local.coopPartner.x - x0).toFixed(1)})`);
  soak(local, 120, neutralInput(), neutralInput({ attack: true }));
  assertFiniteSnapshot(local.getSnapshot('combat'), 'local 2P soak');

  // Disabled co-op config never spawns a partner; Iron Assault supports co-op too
  const off = new CombatWorld({
    classId: 'berserker', difficultyId: 'normal', roomMode: 'combat', act: 1, layer: 1, seed: 47,
    coopConfig: { enabled: false, partnerClassId: 'gunner', controlMode: 'ai_buddy' }, callbacks: noopCallbacks,
  });
  assert.equal(off.coopPartner, null);
  assert.equal(off.getSnapshot('combat').coopPartner ?? null, null);

  const assault = makeAssaultWorld(1, { coopConfig: { enabled: true, partnerClassId: 'paladin', controlMode: 'ai_buddy' } });
  assert.ok(assault.coopPartner, 'Iron Assault co-op partner spawns');
  soak(assault, 600, neutralInput({ right: true, attack: true }));
  assertFiniteSnapshot(assault.getSnapshot('combat'), 'Iron Assault + co-op soak');
}

// ---------------------------------------------------------------------------------------------
// v3.1.0 regressions (each guards a real bug found by the v3.0.0 audit; see AGENTS.md rule table)
// ---------------------------------------------------------------------------------------------
const REGRESSION_HIT = {
  id: 'bsk_n1',
  name: 'regression hit',
  kind: 'normal',
  duration: 0.3,
  activeStart: 0.05,
  activeEnd: 0.2,
  dmgMult: 80,
  rangeX: 140,
  rangeY: 80,
  offsetX: 60,
  knockbackX: 0,
  launchZ: 0,
  hitstun: 0.2,
  hitstop: 0,
  element: 'blood',
  spritePose: 'attack',
};

function makeCoopWorld(seed, controlMode = 'ai_buddy', extra = {}) {
  return new CombatWorld({
    classId: 'berserker',
    difficultyId: 'normal',
    roomMode: 'combat',
    act: 1,
    layer: 1,
    seed,
    coopConfig: { enabled: true, partnerClassId: 'gunner', controlMode },
    callbacks: noopCallbacks,
    ...extra,
  });
}

function testHeroDeathsAreNotEnemyKills() {
  // P0: a downed 2P partner or hero must never run through the enemy kill/loot/score pipeline.
  const w = makeCoopWorld(501);
  const ctx = w['buildCombatContext']();
  const attacker = w.enemies.find((e) => !e.isBoss);
  const partner = w.coopPartner;
  partner.hp = 5;
  partner.invulnTimer = 0;
  partner.state = 'idle';
  partner.x = attacker.x - 40;
  partner.y = attacker.y;
  const before = { kills: w.kills, gold: w.goldEarned, crystals: w.crystalsEarned, loots: w.loots.length, elites: w.elitesKilled };
  resolveAttackHit(ctx, attacker, partner, REGRESSION_HIT);
  assert.equal(partner.hp, 0, 'partner is downed by a lethal hit');
  assert.equal(w.kills, before.kills, 'partner death does not count as a kill');
  assert.equal(w.goldEarned, before.gold, 'partner death drops no gold');
  assert.equal(w.crystalsEarned, before.crystals, 'partner death drops no crystals');
  assert.equal(w.loots.length, before.loots, 'partner death drops no loot');
  assert.equal(w.elitesKilled, before.elites);

  // Iron Assault: losing a life must not award the +150 enemy-kill score nor a kill.
  const a = makeAssaultWorld(1);
  clearNearbyEnemies(a, 5400);
  const trooper = a.spawnEnemy('assault_trooper', a.player.x + 60, a.player.y);
  const actx = a['buildCombatContext']();
  a.player.hp = 5;
  a.player.invulnTimer = 0;
  a.player.state = 'idle';
  const aBefore = { kills: a.kills, score: a.contraScore, gold: a.goldEarned };
  resolveAttackHit(actx, trooper, a.player, REGRESSION_HIT);
  assert.equal(a.player.hp, 0);
  assert.equal(a.kills, aBefore.kills, 'hero death is not a kill');
  assert.equal(a.contraScore, aBefore.score, 'hero death awards no Iron Assault score');
  assert.equal(a.goldEarned, aBefore.gold, 'hero death awards no gold');

  // Control: a real enemy kill still pays out.
  const victim = w.enemies.find((e) => !e.isBoss && e.hp > 0);
  victim.hp = 1;
  victim.shieldHp = 0;
  victim.invulnTimer = 0;
  const kills = w.kills;
  resolveAttackHit(ctx, w.player, victim, REGRESSION_HIT);
  assert.equal(w.kills, kills + 1, 'killing an enemy still counts');
}

function testRoomHazardEnemyTickIsThrottled() {
  // P1: hazards used to damage every enemy standing in them on EVERY tick (60x/s).
  const w = new CombatWorld({ classId: 'berserker', difficultyId: 'normal', roomMode: 'combat', act: 1, layer: 2, seed: 601, callbacks: noopCallbacks });
  const pool = w.roomHazards[0];
  assert.equal(pool.kind, 'poison_pool');
  w.player.x = 300;
  w.player.y = pool.y;
  w.player.invulnTimer = 99;
  const ctx = w['buildCombatContext']();
  const e = w.spawnEnemy('goblin', pool.x, pool.y);
  e.z = 0;
  e.hp = e.maxHp = 100000;
  const hp0 = e.hp;
  for (let i = 0; i < 60; i++) w['updateRoomHazards'](FIXED_DT, ctx);
  const lost = hp0 - e.hp;
  const perTick = 16 + w.act * 6;
  assert.ok(lost > 0, 'hazard still hurts enemies standing in it');
  assert.ok(lost <= perTick * 3 * 1.6, `hazard ticks enemies at most ~1.5x/s, not 60x/s (lost ${Math.round(lost)} HP in 1s)`);
}

function countEnemyShots(kind, { roomMode = 'combat', stage = 1 } = {}) {
  const w =
    roomMode === 'contra_assault'
      ? makeAssaultWorld(stage)
      : new CombatWorld({ classId: 'berserker', difficultyId: 'normal', roomMode: 'combat', act: 3, layer: 2, seed: 602, callbacks: noopCallbacks });
  clearNearbyEnemies(w, 99999);
  w.player.x = Math.min(w.player.x, 900);
  const e = w.spawnEnemy(kind, w.player.x + 330, w.player.y);
  e.hp = e.maxHp = 1e9;
  const seen = new Set();
  let attackTicks = 0;
  for (let i = 0; i < 60 * 20; i++) {
    w.player.hp = w.player.maxHp;
    w.player.invulnTimer = 5;
    w.player.x = Math.min(w.player.x, 900);
    w.step(FIXED_DT, neutralInput());
    for (const p of w.projectiles) if (!p.isPlayerOwned && p.ownerId === e.id) seen.add(p.id);
    if (e.state === 'attack') attackTicks += 1;
  }
  return { shots: seen.size, attackTicks, x: e.x };
}

function testBespokeEnemiesStillFire() {
  // Bosses, turrets and assault troopers use CombatWorld.updateContraAndFortressAi. Excluding them from the
  // standard token pass (v3.1.0) must not leave that bespoke AI waiting for a token that never comes:
  // the first cut made assault_trooper inert in every room (0 shots in 20 s).
  for (const mode of ['combat', 'contra_assault']) {
    const turret = countEnemyShots('turret_bunker', { roomMode: mode });
    assert.ok(turret.shots >= 8, `turret_bunker keeps firing in ${mode} rooms (${turret.shots} shots / 20 s)`);
    const trooper = countEnemyShots('assault_trooper', { roomMode: mode });
    assert.ok(trooper.shots >= 6, `assault_trooper keeps firing in ${mode} rooms (${trooper.shots} shots / 20 s, ${trooper.attackTicks} attack ticks)`);
  }
  // Control: standard melee enemies still receive attack tokens.
  const ctl = new CombatWorld({ classId: 'berserker', difficultyId: 'normal', roomMode: 'combat', act: 3, layer: 2, seed: 602, callbacks: noopCallbacks });
  clearNearbyEnemies(ctl, 99999);
  const grunt = ctl.spawnEnemy('goblin', ctl.player.x + 260, ctl.player.y);
  let gotToken = false;
  for (let i = 0; i < 60 && !gotToken; i++) {
    ctl.player.hp = ctl.player.maxHp;
    ctl.player.invulnTimer = 5;
    ctl.step(FIXED_DT, neutralInput());
    gotToken = grunt.hasToken === true;
  }
  assert.ok(gotToken, 'ordinary enemies still receive attack tokens');
  // Bosses never take standard tokens
  const boss = new CombatWorld({ classId: 'berserker', difficultyId: 'normal', roomMode: 'boss', act: 4, layer: 5, seed: 603, callbacks: noopCallbacks });
  for (let i = 0; i < 180; i++) {
    boss.player.hp = boss.player.maxHp;
    boss.player.invulnTimer = 5;
    boss.step(FIXED_DT, neutralInput());
    for (const e of boss.enemies) if (e.isBoss) assert.notEqual(e.hasToken, true, 'bosses never take standard attack tokens');
  }
}

function testLocalP2DashAndSharedComboState() {
  // P2: the local-2P dash lasted one frame, and P2 landings/moves reset P1's air combo & chain-cancel.
  const w = makeCoopWorld(604, 'local_2p');
  clearNearbyEnemies(w, 6000);
  const x0 = w.coopPartner.x;
  w.step(FIXED_DT, neutralInput(), neutralInput({ dash: true, right: true }));
  for (let i = 0; i < 4; i++) w.step(FIXED_DT, neutralInput(), neutralInput({ right: true }));
  assert.equal(w.coopPartner.state, 'dash', 'P2 dash persists beyond one frame');
  assert.ok(w.coopPartner.x > x0 + 20, `P2 dash travels (dx=${(w.coopPartner.x - x0).toFixed(1)})`);

  const v = makeCoopWorld(605, 'local_2p');
  clearNearbyEnemies(v, 6000);
  v.player.z = 220;
  v.player.vz = 0;
  v.player.invulnTimer = 9;
  v['airComboCount'] = 3;
  v.step(FIXED_DT, neutralInput(), neutralInput({ attack: true }));
  for (let i = 0; i < 3; i++) v.step(FIXED_DT, neutralInput(), neutralInput());
  assert.equal(v['airComboCount'], 3, "P2 activity must not reset P1's air-combo counter");
  v['activeChainCancelMult'] = 1.15;
  v.player.z = 220;
  v.player.vz = 0;
  for (let i = 0; i < 24; i++) {
    v.player.z = 220;
    v.player.vz = 0;
    v.step(FIXED_DT, neutralInput(), neutralInput());
  }
  assert.equal(v['activeChainCancelMult'], 1.15, "P2 finishing a move must not reset P1's chain-cancel bonus");
}

function testRegressionsV310() {
  testHeroDeathsAreNotEnemyKills();
  testRoomHazardEnemyTickIsThrottled();
  testBespokeEnemiesStillFire();
  testLocalP2DashAndSharedComboState();
}

function testV320Polish() {
  // 1. Training Arena: dummy spawns, unkillable HP rebound (<20%), rolling DPS/peak/maxCombo, toggles & 600-tick stability
  const w = new CombatWorld({
    classId: 'berserker',
    difficultyId: 'normal',
    roomMode: 'training',
    act: 1,
    layer: 0,
    seed: 720,
    callbacks: noopCallbacks,
  });
  const dummy = w.enemies.find((e) => e.enemyId === 'training_dummy');
  assert.ok(dummy, 'Training Arena spawns training_dummy');
  assert.equal(w.roomHazards.length, 0, 'Training Arena has no room hazards');
  const snap0 = w.getSnapshot('combat');
  assert.equal(snap0.roomMode, 'training', 'snapshot exposes roomMode=training');
  assert.ok(snap0.training, 'snapshot exposes training stats');
  assert.equal(snap0.training.rollingDps, 0);
  assert.equal(snap0.training.totalDamage, 0);
  assert.equal(snap0.training.dummyMoving, false);

  // Deal hits to dummy and verify live DPS / lastHit / peakHit / maxCombo tracking
  w.player.x = dummy.x - 55;
  w.player.y = dummy.y;
  w.player.facing = 1;
  const ctx = w['buildCombatContext']();
  resolveAttackHit(ctx, w.player, dummy, REGRESSION_HIT);
  w.step(FIXED_DT, neutralInput({ attack: true }));
  for (let i = 0; i < 20; i++) w.step(FIXED_DT, neutralInput({ attack: true }));
  const snapHit = w.getSnapshot('combat');
  assert.ok(snapHit.training.totalDamage > 0, `Training tracks totalDamage (${snapHit.training.totalDamage})`);
  assert.ok(snapHit.training.rollingDps > 0, `Training tracks rollingDps (${snapHit.training.rollingDps})`);
  assert.ok(snapHit.training.lastHit > 0, `Training tracks lastHit (${snapHit.training.lastHit})`);
  assert.ok(snapHit.training.peakHit >= snapHit.training.lastHit, 'peakHit >= lastHit');
  assert.ok(snapHit.training.maxCombo >= 1, `Training tracks maxCombo (${snapHit.training.maxCombo})`);

  // Unkillable HP rebound (<20% HP restores dummy cleanly and never clears room)
  dummy.hp = Math.max(1, Math.floor(dummy.maxHp * 0.1));
  for (let i = 0; i < 15; i++) w.step(FIXED_DT, neutralInput());
  assert.equal(dummy.state === 'dead', false, 'training_dummy never dies');
  assert.equal(w.roomCleared, false, 'Training Arena never marks roomCleared');
  assert.ok(dummy.hp >= dummy.maxHp * 0.9, `training_dummy rebounds HP when <20% (${dummy.hp}/${dummy.maxHp})`);

  // trainingFillUlt & trainingResetCooldowns
  w.player.awakeningCharge = 0;
  w.player.mp = 10;
  w.trainingFillUlt();
  assert.equal(w.player.awakeningCharge, 100, 'trainingFillUlt fills awakening to 100');
  assert.equal(w.player.mp, w.player.maxMp, 'trainingFillUlt tops off MP');

  const skillMove = CLASSES.berserker.skills[0].moveId;
  w.player.skillCooldowns[skillMove] = 15;
  w.trainingResetCooldowns();
  assert.equal(w.player.skillCooldowns[skillMove] ?? 0, 0, 'trainingResetCooldowns clears skill CDs');

  // trainingToggleMovingDummy moves the dummy and toggles cleanly back
  const startX = dummy.x;
  const startY = dummy.y;
  assert.equal(w.trainingToggleMovingDummy(), true, 'trainingToggleMovingDummy enables motion');
  assert.equal(w.getSnapshot('combat').training?.dummyMoving, true);
  soak(w, 180);
  const movedDist = Math.hypot(dummy.x - startX, dummy.y - startY);
  assert.ok(movedDist > 12, `moving training_dummy strafes cleanly (dist=${movedDist.toFixed(1)})`);
  assert.equal(w.trainingToggleMovingDummy(), false, 'trainingToggleMovingDummy disables motion');

  // trainingResetStats zeroes telemetry
  w.trainingResetStats();
  const snapReset = w.getSnapshot('combat');
  assert.equal(snapReset.training.totalDamage, 0);
  assert.equal(snapReset.training.rollingDps, 0);
  assert.equal(snapReset.training.lastHit, 0);
  assert.equal(snapReset.training.peakHit, 0);
  assert.equal(snapReset.training.maxCombo, 0);

  // 600-tick zero-NaN stability in Training Arena
  w.trainingToggleMovingDummy();
  soak(w, 600, neutralInput({ attack: true }));
  const snapSoak = w.getSnapshot('combat');
  assertFiniteSnapshot(snapSoak, 'Training Arena 600-tick soak');
  assert.equal(w.roomCleared, false, 'Training Arena stays open after 600 ticks');
  assert.ok(Number.isFinite(snapSoak.training.rollingDps) && Number.isFinite(snapSoak.training.elapsedSec));

  // 2. Boss Phase 2 & Phase 3 enrage transitions (triggers boss_enrage SFX/VFX)
  const bossSfx = [];
  const bossWorld = new CombatWorld({
    classId: 'berserker',
    difficultyId: 'normal',
    roomMode: 'boss',
    act: 5,
    layer: 5,
    seed: 721,
    callbacks: {
      ...noopCallbacks,
      onPlaySfx: (name) => bossSfx.push(name),
    },
  });
  const lord = bossWorld.enemies.find((e) => e.isBoss);
  assert.ok(lord, 'Act 5 Boss room spawns boss');
  assert.ok(bossSfx.includes('boss_warning'), 'Boss spawn triggers boss_warning SFX');
  lord.hp = Math.floor(lord.maxHp * 0.45);
  bossWorld.player.invulnTimer = 5;
  for (let i = 0; i < 60 && (lord.bossPhase ?? 1) < 2; i++) bossWorld.step(FIXED_DT, neutralInput());
  assert.ok((lord.bossPhase ?? 1) >= 2, `Boss transitions to Phase 2 below 50% HP (got ${lord.bossPhase})`);
  assert.ok(bossSfx.includes('boss_enrage'), 'Boss Phase 2 triggers boss_enrage SFX');

  lord.hp = Math.floor(lord.maxHp * 0.2);
  bossWorld.player.invulnTimer = 5;
  for (let i = 0; i < 60 && (lord.bossPhase ?? 1) < 3; i++) bossWorld.step(FIXED_DT, neutralInput());
  assert.ok((lord.bossPhase ?? 1) >= 3, `Final Boss transitions to Phase 3 below 25% HP (got ${lord.bossPhase})`);
  assertFiniteSnapshot(bossWorld.getSnapshot('combat'), 'Boss Phase 3 enrage snapshot');

  // 3. AudioEngine.playSfx headless safety + pitchMult scaling & all new v3.2.0 cues
  const audio = new AudioEngine();
  const newCues = [
    'chain_cancel',
    'skill_ready',
    'awakening_ready',
    'boss_warning',
    'boss_enrage',
    'ui_hover',
    'ui_click',
    'ui_tab',
    'ui_equip',
    'ui_upgrade_ok',
    'ui_upgrade_fail',
  ];
  for (const cue of newCues) {
    audio.playSfx(cue);
    audio.playSfx(cue, { pitchMult: 1.2, volume: 0.9 });
  }
  audio.playSfx('hit_light', { pitchMult: 1.28 });
  audio.playSfx('hit_crit', { pitchMult: 1.18, volume: 1.0 });
  audio.duck(0.45, 0.45);
  audio.update(FIXED_DT);

  // Exercise real synth switch branches & verify pitchMult increases oscillator frequencies
  const freqs = [];
  let fakeTime = 1.0;
  const noopParam = () => ({
    setValueAtTime(v) {
      freqs.push(v);
    },
    exponentialRampToValueAtTime() {},
    linearRampToValueAtTime() {},
    setTargetAtTime() {},
    cancelScheduledValues() {},
    value: 0,
  });
  const fakeCtx = {
    state: 'running',
    get currentTime() {
      return fakeTime;
    },
    sampleRate: 44100,
    destination: {},
    createOscillator: () => ({
      type: 'sine',
      frequency: noopParam(),
      connect() {},
      start() {},
      stop() {},
      onended: null,
    }),
    createGain: () => ({
      gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {}, value: 1 },
      connect() {},
    }),
    createBiquadFilter: () => ({
      type: 'bandpass',
      frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {}, value: 1000 },
      Q: { value: 1 },
      connect() {},
    }),
    createBuffer: (ch, len) => ({ getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => ({ buffer: null, connect() {}, start() {}, stop() {}, onended: null }),
  };
  const prevWin = globalThis.window;
  globalThis.window = {};
  try {
    audio['ctx'] = fakeCtx;
    audio['masterGain'] = fakeCtx.createGain();
    audio['sfxGain'] = fakeCtx.createGain();
    audio['bgmGain'] = fakeCtx.createGain();
    freqs.length = 0;
    audio.playSfx('hit_light', { pitchMult: 1.0 });
    const baseMaxFreq = Math.max(...freqs);
    fakeTime += 0.2;
    freqs.length = 0;
    audio.playSfx('hit_light', { pitchMult: 1.25 });
    const scaledMaxFreq = Math.max(...freqs);
    assert.ok(scaledMaxFreq > baseMaxFreq * 1.15, `pitchMult=1.25 scales hit frequencies (${baseMaxFreq} -> ${scaledMaxFreq})`);
    for (const cue of newCues) {
      fakeTime += 0.2;
      freqs.length = 0;
      audio.playSfx(cue);
      assert.ok(freqs.length > 0, `new SFX cue "${cue}" schedules procedural audio`);
    }
  } finally {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
  }
}

function testV330Controls() {
  // 1. Iron Assault touch analog crouch & 8-way aim cones (fixes thumbstick ±12.7° cone lock)
  const a = makeAssaultWorld(1);
  clearNearbyEnemies(a, 5400);
  a.player.z = 0;
  a.player.vz = 0;
  a.player.facing = 1;
  // Slight horizontal thumb drift (moveX=0.25 < 0.42, moveY=0.72 >= 0.52) MUST still crouch cleanly
  for (let i = 0; i < 6; i++) {
    a.step(FIXED_DT, neutralInput({ moveX: 0.25, moveY: 0.72, down: true, right: true }));
  }
  assert.equal(a.player.crouching, true, 'touch analog down with slight X drift (0.25) crouches cleanly in Iron Assault');

  // Straight-up aim (-90 deg) with slight X drift (moveX=0.2 < 0.42, moveY=-0.78 <= -0.52)
  for (let i = 0; i < 4; i++) {
    a.step(FIXED_DT, neutralInput({ moveX: 0.2, moveY: -0.78, up: true, right: true }));
  }
  const upAngle = a.player.aimAngle ?? 0;
  assert.ok(Math.abs(upAngle - -Math.PI / 2) < 0.15, `touch analog up aims straight up (-90deg), got ${(upAngle * 180 / Math.PI).toFixed(1)}deg`);

  // Diagonal up-right aim (-45 deg) when |moveX| >= 0.42 && moveY <= -0.35
  for (let i = 0; i < 4; i++) {
    a.step(FIXED_DT, neutralInput({ moveX: 0.72, moveY: -0.68, up: true, right: true }));
  }
  const diagAngle = a.player.aimAngle ?? 0;
  assert.ok(Math.abs(diagAngle - -Math.PI / 4) < 0.15, `touch analog up-right aims -45deg, got ${(diagAngle * 180 / Math.PI).toFixed(1)}deg`);

  // 2. Local 2P Co-op: p2Input.skill triggers skill cleanly & diagonal movement is normalized
  const coop = makeCoopWorld(730, 'local_2p');
  clearNearbyEnemies(coop, 6000);
  const p2 = coop.coopPartner;
  assert.ok(p2, 'local_2p partner spawns');
  const mp0 = p2.mp;
  coop.step(FIXED_DT, neutralInput(), neutralInput({ skill: true }));
  let sawSkillState = p2.state === 'skill' || p2.mp < mp0 || Object.keys(p2.skillCooldowns).length > 0;
  for (let i = 0; i < 8 && !sawSkillState; i++) {
    coop.step(FIXED_DT, neutralInput(), neutralInput());
    if (p2.state === 'skill' || p2.mp < mp0 || Object.keys(p2.skillCooldowns).length > 0) sawSkillState = true;
  }
  assert.ok(sawSkillState, 'Local 2P p2Input.skill triggers partner skill cleanly');

  // Diagonal speed normalization (diagonal travel <= 1.06x straight horizontal speed)
  const normA = makeCoopWorld(731, 'local_2p');
  clearNearbyEnemies(normA, 6000);
  normA.coopPartner.x = 500;
  normA.coopPartner.y = 500;
  for (let i = 0; i < 15; i++) normA.step(FIXED_DT, neutralInput(), neutralInput({ right: true }));
  const straightDist = Math.hypot(normA.coopPartner.x - 500, normA.coopPartner.y - 500);

  const normB = makeCoopWorld(731, 'local_2p');
  clearNearbyEnemies(normB, 6000);
  normB.coopPartner.x = 500;
  normB.coopPartner.y = 500;
  for (let i = 0; i < 15; i++) normB.step(FIXED_DT, neutralInput(), neutralInput({ right: true, down: true }));
  const diagDist = Math.hypot(normB.coopPartner.x - 500, normB.coopPartner.y - 500);
  assert.ok(straightDist > 20, `P2 straight walk moves (${straightDist.toFixed(1)}px)`);
  assert.ok(diagDist <= straightDist * 1.06, `P2 diagonal speed is normalized (diag=${diagDist.toFixed(1)}px vs straight=${straightDist.toFixed(1)}px)`);
}

function runAll() {
  testClassesAndCadence();
  testComboBufferAirSlamAndCancels();
  testCombatPolishAndNavigation();
  testElementalProcs();
  testHellPillarAndTreasureGoblin();
  testBossPhasesAndEndless();
  test600TickZeroNanStability();
  testMultiWaveAndBossPhases();
  testAddictiveCombatLoops();
  testContraAssaultModeAndTenHeroes();
  testIronAssaultV3Mechanics();
  testBiomeRoomHazards();
  testHeroTrialMode();
  testEndlessMutatorsAndTwinBosses();
  testRelicEffectsOnWorld();
  testCoopPartner();
  testRegressionsV310();
  testV320Polish();
  testV330Controls();
  console.log(
    '[test-combat] ALL PASS: 10 classes + walk/jump cadence, Frost Shatter & Chain Lightning procs, Hell Pillar & Treasure Goblin, Tau/IronFortress/AbyssLord Bosses, Iron Assault 5400px mode (capsules, S/L/B, 3-lives, platforms, crouch, 8-way aim, reserve swap, Nova Bomb, rescue pods, boss armor break across all 5 mech bosses + Stage 99), 5 biome room hazards, Astral Phantom / Frost Archon campaign bosses, 50F Hero Trial rooms, Endless mutators & milestone twin-bosses, relic curses, 2P Co-op (AI buddy / local 2P / auto-revive), Stagger Execute / Mystery Chest / Magnet Loot, 600-tick zero-NaN stability, v3.1.0 regressions, v3.2.0 polish (Training Arena, Boss Phase 2/3 enrage, Audio pitchMult & new cues), and v3.3.0 controls (touch analog crouch/8-way aim, Local 2P skill & diagonal normalization) verified.',
  );
}

runAll();
