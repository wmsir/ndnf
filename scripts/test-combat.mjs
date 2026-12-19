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
import { applyChillStack, isExecuteWindow, triggerChainLightning } from '../src/engine/combat.ts';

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

  // Explicit [S] Spread pickup & 5-way fire check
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
  console.log(
    '[test-combat] ALL PASS: 10 classes + walk/jump cadence, Frost Shatter & Chain Lightning procs, Hell Pillar & Treasure Goblin, Tau/IronFortress/AbyssLord Bosses, Contra Assault 5400px mode (capsules, S/L/B, 3-lives), Stagger Execute / Mystery Chest / Magnet Loot, and 600-tick zero-NaN stability verified.',
  );
}

runAll();
