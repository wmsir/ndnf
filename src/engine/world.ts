import {
  COMBO_DECAY_SEC,
  DASH_CADENCE_PX,
  DIFFICULTIES,
  EXTRACT_CONFIG,
  FLOOR_MAX_Y,
  FLOOR_MIN_Y,
  GRAVITY,
  MAX_AFTERIMAGES,
  MAX_DECALS,
  MAX_FLOATING_TEXTS,
  MAX_PARTICLES,
  MAX_VFX_EVENTS,
  RARITY_META,
  ROOM_LEFT_PAD,
  ROOM_RIGHT_PAD,
  STAGE_W,
  WALK_CADENCE_PX,
  WORLD_ROOM_W,
  createDefaultBoonMods,
} from '../data/constants.ts';
import { getClassDef } from '../data/classes.ts';
import { getEnemyDef } from '../data/enemies.ts';
import { generateEquipmentDrop } from '../data/equipment.ts';
import { updateEnemiesAi } from './ai.ts';
import {
  ELITE_AFFIXES,
  SHIELD_PCT,
  VOLATILE_ATK_MULT,
  VOLATILE_DELAY,
  VOLATILE_RADIUS,
  rollEliteAffixes,
} from '../systems/elite-affixes.ts';
import { AudioEngine } from './audio.ts';
import {
  applyPullForce,
  checkHitboxOverlap,
  clamp,
  computeComboRank,
  getAnyMoveDef,
  resolveAttackHit,
  absorbWithManaBarrier,
  sanitizeNumber,
  spawnParticleInPool,
  spawnVoidRift,
  tickActorStatuses,
  tickVoidRifts,
} from './combat.ts';
import type { CombatContext } from './combat.ts';
import type {
  Actor,
  AfterimageGhost,
  BoonCombatMods,
  ClassId,
  CombatCallbacks,
  CombatRoomClearPayload,
  ComboRank,
  DestructibleProp,
  DifficultyId,
  EliteAffixId,
  ElementTag,
  EnemyId,
  EquipmentItem,
  FloorDecal,
  FloatingText,
  GameSnapshot,
  InputState,
  LootDrop,
  MoveDef,
  Particle,
  ProjectileEntity,
  Rarity,
  RoomModifier,
  RoomMode,
  SceneId,
  TelegraphZone,
  VfxEvent,
  VoidRiftZone,
} from '../types.ts';

export interface PlayerBuildBonuses {
  flatAtk?: number;
  flatHp?: number;
  flatMp?: number;
  critRate?: number;
  critDmg?: number;
  weaponEnhanceLevel?: number;
  potionMax?: number;
}

export interface CombatWorldOptions {
  classId: ClassId;
  difficultyId: DifficultyId;
  roomMode: RoomMode;
  act: number;
  layer: number;
  endlessDepth?: number;
  bgKey?: string;
  isDaily?: boolean;
  seed?: number;
  /** Boss room spawns both act bosses together (Boss Rush finale) */
  bossPair?: boolean;
  /** Daily-challenge rule tweaks (see systems/daily-modifiers.ts) */
  modifier?: RoomModifier;
  mods?: BoonCombatMods;
  playerBonuses?: PlayerBuildBonuses;
  initialHpRatio?: number;
  initialMpRatio?: number;
  initialAwakening?: number;
  initialPotions?: { hp: number; mp: number };
  boonIds?: string[];
  duoIds?: string[];
  elementCounts?: Record<ElementTag, number>;
  audio?: AudioEngine;
  callbacks: CombatCallbacks;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Boss Rush finale: each boss of the pair has this share of its solo HP. */
const PAIR_BOSS_HP_MULT = 0.7;
/** The Abyss Lord joins when the Minotaur King drops to this HP share… */
const PAIR_LORD_JOIN_HP = 0.5;
/** …or after this many seconds, whichever comes first. */
const PAIR_LORD_JOIN_SECONDS = 20;

export class CombatWorld {
  public readonly classId: ClassId;
  public readonly difficultyId: DifficultyId;
  public readonly roomMode: RoomMode;
  public readonly act: number;
  public readonly layer: number;
  public readonly endlessDepth: number;
  public readonly extractionMult: number;
  public readonly isDaily: boolean;
  public readonly bossPair: boolean;
  /** Boss Rush finale: the Abyss Lord has not arrived yet. */
  private pairLordPending = false;
  public readonly modifier: RoomModifier | null;
  public readonly bgKey: string;

  public player: Actor;
  public enemies: Actor[] = [];
  public props: DestructibleProp[] = [];
  public loots: LootDrop[] = [];
  public projectiles: ProjectileEntity[] = [];
  public telegraphs: TelegraphZone[] = [];
  public voidRifts: VoidRiftZone[] = [];
  public vfxEvents: VfxEvent[] = [];
  public particles: Particle[] = [];
  public decals: FloorDecal[] = [];
  public floatingTexts: FloatingText[] = [];
  public afterimages: AfterimageGhost[] = [];

  public mods: BoonCombatMods;
  public boonIds: string[];
  public duoIds: string[];
  public elementCounts: Record<ElementTag, number>;

  public roomCleared = false;
  public gameOverTriggered = false;
  public cameraX = 0;
  public shakeTimer = 0;
  public hitstopTimer = 0;
  /** Real-time seconds of slow motion left (final kill of a room, boss kills) */
  public slowmoTimer = 0;
  /** Red screen-edge flash after the player takes damage */
  public hurtFlashTimer = 0;
  private hurtHapticCooldown = 0;
  public awakeningCutInTimer = 0;
  public awakeningCutInMoveName = '';

  public waveIndex = 1;
  public totalWaves = 1;
  public waveBannerText = '';
  public waveBannerTimer = 0;
  private nextWaveDelayTimer = -1;

  public comboCount = 0;
  public comboTimer = 0;
  public comboRank: ComboRank = 'F';
  public maxCombo = 0;
  public stylePoints = 0;
  public runTime = 0;
  public simTime = 0;

  public potions: { hp: number; mp: number };
  public potionMax: number;
  public potionCooldown = 0;

  public kills = 0;
  public elitesKilled = 0;
  /** Kills per enemy type this room (feeds the bestiary) */
  public killsByEnemy: Partial<Record<EnemyId, number>> = {};
  /** Elites with affixes killed this room */
  public affixKills = 0;
  /** Distinct elite affixes defeated this room (feeds the codex) */
  public affixesDefeated: EliteAffixId[] = [];
  /** Pending blasts from volatile elites */
  public pendingBlasts: { x: number; y: number; timer: number; radius: number; dmg: number }[] = [];
  public goldEarned = 0;
  public crystalsEarned = 0;
  public soulsEarned = 0;
  public itemsLooted: EquipmentItem[] = [];
  public pillarCleared = false;

  private rng: () => number;
  private nextId = 1;
  private audio?: AudioEngine;
  private callbacks: CombatCallbacks;
  private prevInput: InputState = {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    attack: false,
    dash: false,
  };
  private dashTapTimer = 0;
  private lastDirTap: -1 | 0 | 1 = 0;
  private dashKeyBuffer = false;
  private comboBuffered = false;
  private pillarWaveSpawned = false;
  private clearDelayTimer = -1;
  private bonuses: PlayerBuildBonuses;

  constructor(opts: CombatWorldOptions) {
    this.classId = opts.classId;
    this.difficultyId = opts.difficultyId;
    this.roomMode = opts.roomMode;
    this.act = opts.act;
    this.layer = opts.layer;
    this.endlessDepth = opts.endlessDepth ?? 0;
    this.extractionMult =
      this.endlessDepth > 0
        ? Math.pow(EXTRACT_CONFIG.descendMultiplier, this.endlessDepth)
        : 1;
    this.isDaily = Boolean(opts.isDaily);
    this.bossPair = Boolean(opts.bossPair);
    this.modifier = opts.modifier ?? null;
    this.bgKey =
      opts.bgKey ??
      (this.roomMode === 'endless_abyss' || this.act >= 3
        ? 'bg-abyss'
        : this.act === 2
          ? 'bg-ruins'
          : 'bg-forest');

    const seed =
      opts.seed ??
      ((this.act * 9187 + this.layer * 1301 + this.endlessDepth * 547 + 424242) >>> 0);
    this.rng = createMulberry32(seed);
    this.mods = opts.mods ? { ...opts.mods, activeSets: { ...opts.mods.activeSets } } : createDefaultBoonMods();
    if (this.modifier) {
      this.mods.atkPct += this.modifier.playerAtkPct;
      this.mods.chillChance += this.modifier.chillChance;
      this.mods.cdrPct += this.modifier.cdrPct;
      this.mods.lifestealPct += this.modifier.lifestealPct;
    }
    this.boonIds = [...(opts.boonIds ?? [])];
    this.duoIds = [...(opts.duoIds ?? [])];
    this.elementCounts = opts.elementCounts
      ? { ...opts.elementCounts }
      : { blood: 0, thunder: 0, frost: 0, void: 0 };

    this.bonuses = opts.playerBonuses ?? {};
    this.potionMax = Math.max(2, this.bonuses.potionMax ?? 3);
    this.potions = opts.initialPotions
      ? { ...opts.initialPotions }
      : { hp: this.potionMax, mp: this.potionMax };

    this.audio = opts.audio;
    this.callbacks = opts.callbacks;

    this.player = this.createPlayer(
      opts.initialHpRatio ?? 1,
      opts.initialMpRatio ?? 1,
      opts.initialAwakening ?? 35,
    );

    this.setupRoomEntities();

    if (this.audio) {
      const track =
        this.roomMode === 'boss' || this.hasBossAlive() ? 'boss' : 'dungeon';
      this.audio.playBgm(track);
    }
  }

  private allocId(): number {
    return this.nextId++;
  }

  private createPlayer(
    hpRatio: number,
    mpRatio: number,
    awakeningCharge: number,
  ): Actor {
    const def = getClassDef(this.classId);
    const maxHp = Math.max(
      120,
      Math.round(
        (def.maxHp + (this.bonuses.flatHp ?? 0) + this.mods.maxHpBonus) *
          (this.modifier?.playerHpMult ?? 1),
      ),
    );
    const maxMp = Math.max(
      80,
      Math.round(def.maxMp + (this.bonuses.flatMp ?? 0) + this.mods.maxMpBonus),
    );
    const atk = Math.max(15, Math.round(def.baseAtk + (this.bonuses.flatAtk ?? 0)));
    const critRate = clamp(def.critRate + (this.bonuses.critRate ?? 0), 0.05, 0.9);
    const critDmg = def.critDmg + (this.bonuses.critDmg ?? 0);

    return {
      id: this.allocId(),
      isPlayer: true,
      classId: this.classId,
      name: def.name,
      x: 240,
      y: (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      facing: 1,
      width: 62,
      depth: 38,
      height: 152,
      hp: Math.max(1, Math.round(maxHp * clamp(hpRatio, 0.05, 1))),
      maxHp,
      mp: Math.max(0, Math.round(maxMp * clamp(mpRatio, 0, 1))),
      maxMp,
      atk,
      def: def.baseDef,
      critRate,
      critDmg,
      moveSpeedX: def.moveSpeedX,
      moveSpeedY: def.moveSpeedY,
      state: 'idle',
      stateTimer: 0,
      moveId: null,
      moveTimer: 0,
      moveHitTick: 0,
      moveHitTargets: [],
      comboStep: 0,
      comboWindowTimer: 0,
      hitstunTimer: 0,
      invulnTimer: 0.4,
      superArmorTimer: 0,
      superArmor: false,
      awakeningCharge: clamp(awakeningCharge, 0, 100),
      skillCooldowns: {},
      walkDistAccum: 0,
      walkPhase: 0,
      animTime: 0,
      spriteKey: def.sprites.idle,
      flashTimer: 0,
      weaponEnhanceLevel: this.bonuses.weaponEnhanceLevel ?? 0,
      bleedTimer: 0,
      bleedDps: 0,
      bleedStacks: 0,
      shockTimer: 0,
      chillStacks: 0,
      chillTimer: 0,
      freezeTimer: 0,
      voidMarkTimer: 0,
    };
  }

  public announceWave(text: string, duration = 2.1): void {
    this.waveBannerText = text;
    this.waveBannerTimer = duration;
  }

  public spawnWaveEnemy(enemyId: EnemyId, x: number, y: number): Actor {
    const enemy = this.spawnEnemy(enemyId, x, y);
    enemy.aiCooldown = 0.75 + this.rng() * 0.45;
    this.emitVfx({
      kind: 'wave_portal',
      x: enemy.x,
      y: enemy.y,
      z: 10,
      radius: 78,
      color: '#b46bff',
      duration: 0.68,
    });
    return enemy;
  }

  private setupRoomEntities(): void {
    // Decorative & lootable props across 1920px arena
    this.spawnProp('crate', 560, FLOOR_MIN_Y + 34);
    this.spawnProp('barrel', 1340, FLOOR_MAX_Y - 30);
    if (this.rng() < 0.75) {
      this.spawnProp('crate', 960, FLOOR_MIN_Y + 26);
    }

    if (this.roomMode === 'hell_pillar') {
      this.totalWaves = 2;
      this.waveIndex = 1;
      const pillarHp = Math.round(680 * (1 + (this.act - 1) * 0.5));
      this.props.push({
        id: this.allocId(),
        kind: 'abyss_pillar',
        name: '深渊狂宴柱',
        x: 980,
        y: (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5,
        width: 96,
        depth: 52,
        hp: pillarHp,
        maxHp: pillarHp,
        spriteKey: 'prop-abyss-pillar',
        activated: false,
        cleared: false,
        flashTimer: 0,
      });
      this.spawnEnemy('goblin', 760, FLOOR_MIN_Y + 52);
      this.spawnEnemy('lugaru', 1120, (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5);
      this.spawnEnemy('goblin_thrower', 1240, FLOOR_MAX_Y - 46);
      this.announceWave('WAVE 1 / 2 · 摧毁深渊狂宴柱!', 2.0);
      return;
    }

    if (this.roomMode === 'boss' && this.bossPair) {
      // Boss Rush finale: both act bosses at once, each a little less durable.
      this.totalWaves = 1;
      this.waveIndex = 1;
      // The Abyss Lord joins once the first king is worn down (or after a while),
      // so the two bosses overlap for the second half instead of the whole fight.
      // Light classes were being pinned between both bosses from the first second.
      this.spawnPairBoss('boss_tau');
      this.pairLordPending = true;
      this.announceWave('终章 · 牛头王先行降临，魔君随后赶到!', 2.6);
      return;
    }

    if (this.roomMode === 'boss') {
      this.totalWaves = 1;
      this.waveIndex = 1;
      const bossId: EnemyId = this.act <= 1 ? 'boss_tau' : 'boss_abyss_lord';
      const bossDef = getEnemyDef(bossId);
      this.spawnEnemy(bossId, 1320, (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5);
      if (bossId === 'boss_tau') {
        this.spawnEnemy('goblin', 1060, FLOOR_MIN_Y + 42);
        this.spawnEnemy('goblin_thrower', 1480, FLOOR_MAX_Y - 38);
      } else {
        this.spawnEnemy('abyss_demon', 1080, FLOOR_MIN_Y + 44);
        this.spawnEnemy('lugaru', 1460, FLOOR_MAX_Y - 42);
      }
      this.announceWave(`BOSS · ${bossDef.name} 降临!`, 2.4);
      return;
    }

    if (this.roomMode === 'endless_abyss') {
      if (this.endlessDepth > 0 && this.endlessDepth % 3 === 0) {
        this.totalWaves = 1;
        this.waveIndex = 1;
        const lordDef = getEnemyDef('boss_abyss_lord');
        this.spawnEnemy('boss_abyss_lord', 1320, (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5);
        this.spawnEnemy('abyss_demon', 1020, FLOOR_MIN_Y + 45);
        this.spawnEnemy('abyss_demon', 1480, FLOOR_MAX_Y - 45);
        this.announceWave(`无尽深渊 ${this.endlessDepth} 层 · ${lordDef.name} 降临!`, 2.4);
      } else {
        this.totalWaves = 3;
        this.waveIndex = 1;
        this.spawnCombatWave(1);
      }
      return;
    }

    // Standard combat room: 3-wave encounter
    this.totalWaves = 3;
    this.waveIndex = 1;
    this.spawnCombatWave(1);
  }

  /** Boss Rush finale boss: each of the pair is a little less durable than solo. */
  private spawnPairBoss(id: 'boss_tau' | 'boss_abyss_lord'): Actor {
    const midY = (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5;
    const x = id === 'boss_tau' ? 1040 : Math.min(WORLD_ROOM_W - 160, Math.max(this.player.x + 420, 1440));
    const boss = this.spawnEnemy(id, x, id === 'boss_tau' ? midY - 40 : midY + 40);
    boss.maxHp = Math.round(boss.maxHp * PAIR_BOSS_HP_MULT);
    boss.hp = boss.maxHp;
    return boss;
  }

  /** Brings in the second Boss Rush finale boss when its cue is met. */
  private updatePairBossArrival(): void {
    if (!this.pairLordPending) return;
    const tau = this.enemies.find((e) => e.enemyId === 'boss_tau');
    const worn = !tau || tau.hp <= 0 || tau.hp / tau.maxHp <= PAIR_LORD_JOIN_HP;
    if (!worn && this.runTime < PAIR_LORD_JOIN_SECONDS) return;
    this.pairLordPending = false;
    this.spawnPairBoss('boss_abyss_lord');
    this.announceWave('深渊魔君·阿撒托斯 加入战场!', 2.2);
    this.shakeTimer = Math.max(this.shakeTimer, 0.35);
  }

  private spawnCombatWave(wave: number): void {
    const laneSpan = Math.max(40, FLOOR_MAX_Y - FLOOR_MIN_Y - 52);
    const isEndless = this.roomMode === 'endless_abyss';

    if (wave === 1) {
      const count = isEndless ? 5 : Math.min(5, 4 + Math.floor(this.act / 3));
      const pool: EnemyId[] = isEndless
        ? ['lugaru', 'goblin_thrower', 'abyss_demon']
        : this.act === 1
          ? ['goblin', 'goblin_thrower', 'lugaru']
          : ['goblin', 'goblin_thrower', 'lugaru', 'elite_lugaru'];

      for (let i = 0; i < count; i++) {
        const eid = pool[Math.floor(this.rng() * pool.length)] ?? 'goblin';
        const ex = 740 + i * 165 + (this.rng() - 0.5) * 65;
        const ey = FLOOR_MIN_Y + 26 + ((i * 53) % laneSpan);
        this.spawnEnemy(eid, ex, ey);
      }
      this.announceWave(
        isEndless
          ? `无尽 ${this.endlessDepth} 层 · WAVE 1 / 3`
          : 'WAVE 1 / 3 · 先锋遭遇战',
        1.8,
      );
      return;
    }

    if (wave === 2) {
      const count = isEndless ? 6 : 5 + (this.act >= 2 ? 1 : 0);
      const pool: EnemyId[] = isEndless
        ? ['lugaru', 'goblin_thrower', 'elite_lugaru', 'abyss_demon']
        : this.act === 1
          ? ['goblin', 'goblin_thrower', 'lugaru']
          : ['goblin_thrower', 'lugaru', 'elite_lugaru', 'abyss_demon'];

      for (let i = 0; i < count; i++) {
        const eid = pool[Math.floor(this.rng() * pool.length)] ?? 'lugaru';
        const flankLeft = i % 2 === 0;
        const ex = flankLeft
          ? 160 + (i * 55) + (this.rng() - 0.5) * 40
          : WORLD_ROOM_W - 220 - (i * 55) + (this.rng() - 0.5) * 40;
        const ey = FLOOR_MIN_Y + 26 + ((i * 61) % laneSpan);
        this.spawnWaveEnemy(eid, ex, ey);
      }
      this.announceWave('WAVE 2 / 3 · 侧翼增援来袭!', 2.1);
      return;
    }

    // Wave 3 (Final Wave): 1-2 Elites + 3-4 escorts + 25% Treasure Goblin (or odd endless depth)
    const eliteCount = isEndless || this.act >= 2 ? 2 : 1;
    const eliteId: EnemyId = isEndless || this.act >= 2 ? 'abyss_demon' : 'elite_lugaru';
    for (let i = 0; i < eliteCount; i++) {
      const ex = i === 0 ? 1420 : 320;
      const ey = FLOOR_MIN_Y + 42 + i * 84;
      this.spawnWaveEnemy(eliteId, ex, ey);
    }

    const escortCount = isEndless ? 4 : 3 + (this.act >= 3 ? 1 : 0);
    const escortPool: EnemyId[] =
      this.act === 1 ? ['goblin', 'goblin_thrower', 'lugaru'] : ['lugaru', 'goblin_thrower', 'elite_lugaru'];
    for (let i = 0; i < escortCount; i++) {
      const eid = escortPool[Math.floor(this.rng() * escortPool.length)] ?? 'lugaru';
      const ex = i % 2 === 0 ? 1560 - i * 70 : 240 + i * 75;
      const ey = FLOOR_MIN_Y + 28 + ((i * 49) % laneSpan);
      this.spawnWaveEnemy(eid, ex, ey);
    }

    if ((isEndless && this.endlessDepth % 2 === 1) || this.rng() < 0.25) {
      this.spawnWaveEnemy('treasure_goblin', 1260, (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5);
    }
    this.announceWave('FINAL WAVE 3 / 3 · 精英首领降临!', 2.3);
  }

  public spawnProp(kind: DestructibleProp['kind'], x: number, y: number): DestructibleProp {
    const prop: DestructibleProp = {
      id: this.allocId(),
      kind,
      name: kind === 'crate' ? '木箱' : kind === 'barrel' ? '补给桶' : '深渊狂宴柱',
      x: clamp(x, ROOM_LEFT_PAD + 40, WORLD_ROOM_W - ROOM_RIGHT_PAD - 40),
      y: clamp(y, FLOOR_MIN_Y + 12, FLOOR_MAX_Y - 12),
      width: kind === 'abyss_pillar' ? 96 : 56,
      depth: 38,
      hp: kind === 'abyss_pillar' ? 320 : 40,
      maxHp: kind === 'abyss_pillar' ? 320 : 40,
      spriteKey:
        kind === 'crate'
          ? 'prop-crate'
          : kind === 'barrel'
            ? 'prop-barrel'
            : 'prop-abyss-pillar',
      flashTimer: 0,
    };
    this.props.push(prop);
    return prop;
  }

  public spawnEnemy(enemyId: EnemyId, x: number, y: number): Actor {
    const def = getEnemyDef(enemyId);
    const diff = DIFFICULTIES[this.difficultyId] ?? DIFFICULTIES.normal;

    const actHpScale = 1 + (this.act - 1) * 0.35;
    const layerHpScale = 1 + this.layer * 0.08;
    const endlessHpScale =
      this.endlessDepth > 0
        ? 1 + this.endlessDepth * EXTRACT_CONFIG.endlessHpScalePerDepth
        : 1;

    const actAtkScale = 1 + (this.act - 1) * 0.25;
    const endlessAtkScale =
      this.endlessDepth > 0
        ? 1 + this.endlessDepth * EXTRACT_CONFIG.endlessAtkScalePerDepth
        : 1;

    const maxHp = Math.max(
      40,
      Math.round(
        def.maxHp * diff.hpMult * actHpScale * layerHpScale * endlessHpScale *
          (this.modifier?.enemyHpMult ?? 1),
      ),
    );
    const atk = Math.max(
      5,
      Math.round(
        def.atk * diff.atkMult * actAtkScale * endlessAtkScale * (this.modifier?.enemyAtkMult ?? 1),
      ),
    );

    const enemy: Actor = {
      id: this.allocId(),
      isPlayer: false,
      enemyId,
      name: def.name,
      isBoss: def.isBoss,
      isElite: def.isElite,
      isTreasure: def.isTreasure,
      hpBars: def.hpBars,
      x: clamp(x, ROOM_LEFT_PAD + 50, WORLD_ROOM_W - ROOM_RIGHT_PAD - 50),
      y: clamp(y, FLOOR_MIN_Y + 14, FLOOR_MAX_Y - 14),
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      facing: -1,
      width: def.width,
      depth: def.depth,
      height: def.height,
      hp: maxHp,
      maxHp,
      mp: 0,
      maxMp: 0,
      atk,
      def: def.def,
      critRate: def.isBoss ? 0.12 : 0.05,
      critDmg: 1.45,
      moveSpeedX: def.moveSpeedX * (this.modifier?.enemySpeedMult ?? 1),
      moveSpeedY: def.moveSpeedY * (this.modifier?.enemySpeedMult ?? 1),
      state: 'idle',
      stateTimer: 0,
      moveId: null,
      moveTimer: 0,
      moveHitTick: 0,
      moveHitTargets: [],
      comboStep: 0,
      comboWindowTimer: 0,
      hitstunTimer: 0,
      invulnTimer: 0,
      superArmorTimer: 0,
      superArmor: Boolean(def.superArmorAlways),
      awakeningCharge: 0,
      skillCooldowns: {},
      walkDistAccum: 0,
      walkPhase: 0,
      animTime: 0,
      spriteKey: def.sprites.idle,
      flashTimer: 0,
      weaponEnhanceLevel: 0,
      bleedTimer: 0,
      bleedDps: 0,
      bleedStacks: 0,
      shockTimer: 0,
      chillStacks: 0,
      chillTimer: 0,
      freezeTimer: 0,
      voidMarkTimer: 0,
      aiState: 'idle',
      aiTimer: 0,
      aiCooldown: 0.45 + this.rng() * 0.45,
      bossPhase: 1,
      juggleHits: 0,
      hasToken: false,
    };

    // Boss rooms keep plain adds so the boss stays the focus of the fight.
    if (def.isElite && !def.isBoss && !def.isTreasure && this.roomMode !== 'boss') {
      const affixes = rollEliteAffixes(this.rng, this.act, this.modifier?.eliteAffixBonus ?? 0);
      if (affixes.length > 0) {
        enemy.eliteAffixes = affixes;
        enemy.name = `${affixes.map((a) => ELITE_AFFIXES[a].name).join('·')} ${def.name}`;
        if (affixes.includes('swift')) {
          enemy.moveSpeedX *= 1.35;
          enemy.moveSpeedY *= 1.35;
        }
        if (affixes.includes('shielded')) {
          enemy.shieldMax = Math.round(maxHp * SHIELD_PCT);
          enemy.shieldHp = enemy.shieldMax;
        }
      }
    }

    this.enemies.push(enemy);
    return enemy;
  }

  private updatePendingBlasts(dt: number): void {
    for (let i = this.pendingBlasts.length - 1; i >= 0; i--) {
      const b = this.pendingBlasts[i];
      b.timer -= dt;
      if (b.timer > 0) continue;
      this.pendingBlasts.splice(i, 1);
      this.emitVfx({ kind: 'blood_nova', x: b.x, y: b.y, z: 18, radius: b.radius, color: '#ff8a3d', duration: 0.4 });
      this.emitDecal('scorch', b.x, b.y, b.radius * 0.7, '#ff8a3d');
      this.shakeTimer = Math.max(this.shakeTimer, 0.25);
      const p = this.player;
      // Once the last enemy is down the room is won, so a leftover blast only shows.
      if (this.clearDelayTimer >= 0 || this.roomCleared) continue;
      if (p.hp <= 0 || p.invulnTimer > 0 || p.z >= 65) continue;
      if (Math.hypot(p.x - b.x, (p.y - b.y) * 1.4) > b.radius) continue;
      const mitigation = 100 / (100 + p.def * 2.2);
      const classReduction = p.classId === 'warden' ? 0.12 : 0;
      const reduction = Math.max(0.25, 1 - this.mods.dmgReductionPct - classReduction);
      const dmg = Math.max(1, Math.round(b.dmg * mitigation * reduction));
      p.hp = Math.max(0, p.hp - absorbWithManaBarrier(p, dmg));
      p.flashTimer = 0.11;
      this.emitText(p.x, p.y, p.height + 20, `${dmg}`, '#ff8a3d', true);
    }
  }

  public updateBoonMods(
    mods: BoonCombatMods,
    meta?: {
      boonIds?: string[];
      duoIds?: string[];
      elementCounts?: Record<ElementTag, number>;
    },
  ): void {
    const prevMaxHp = this.player.maxHp;
    const prevMaxMp = this.player.maxMp;
    const hpDiffBonus = mods.maxHpBonus - this.mods.maxHpBonus;
    const mpDiffBonus = mods.maxMpBonus - this.mods.maxMpBonus;

    this.mods = { ...mods, activeSets: { ...mods.activeSets } };
    if (meta?.boonIds) this.boonIds = [...meta.boonIds];
    if (meta?.duoIds) this.duoIds = [...meta.duoIds];
    if (meta?.elementCounts) this.elementCounts = { ...meta.elementCounts };

    if (hpDiffBonus !== 0) {
      this.player.maxHp = Math.max(120, prevMaxHp + hpDiffBonus);
      if (hpDiffBonus > 0) {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + hpDiffBonus);
      } else {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp);
      }
    }
    if (mpDiffBonus !== 0) {
      this.player.maxMp = Math.max(80, prevMaxMp + mpDiffBonus);
      if (mpDiffBonus > 0) {
        this.player.mp = Math.min(this.player.maxMp, this.player.mp + mpDiffBonus);
      } else {
        this.player.mp = Math.min(this.player.maxMp, this.player.mp);
      }
    }
  }

  public usePotion(kind: 'hp' | 'mp'): boolean {
    if (this.player.state === 'dead' || this.player.hp <= 0) return false;
    if (this.potionCooldown > 0 || this.potions[kind] <= 0) return false;

    if (kind === 'hp') {
      if (this.player.hp >= this.player.maxHp) return false;
      const heal = Math.round(this.player.maxHp * 0.42);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
      this.emitText(this.player.x, this.player.y, this.player.height + 16, `+${heal} HP`, '#52e088', false);
    } else {
      if (this.player.mp >= this.player.maxMp) return false;
      const restore = Math.round(this.player.maxMp * 0.5);
      this.player.mp = Math.min(this.player.maxMp, this.player.mp + restore);
      this.emitText(this.player.x, this.player.y, this.player.height + 16, `+${restore} MP`, '#4fd2ff', false);
    }

    this.potions[kind] -= 1;
    this.potionCooldown = 2.0;
    this.audio?.playSfx('potion');
    return true;
  }

  public revivePlayer(): void {
    this.gameOverTriggered = false;
    this.player.state = 'idle';
    this.player.hp = this.player.maxHp;
    this.player.mp = this.player.maxMp;
    this.player.invulnTimer = 2.6;
    this.player.hitstunTimer = 0;
    this.player.moveId = null;
    this.player.z = 0;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.vz = 0;

    this.emitVfx({
      kind: 'awakening',
      x: this.player.x,
      y: this.player.y,
      z: 30,
      radius: 260,
      color: '#ffd24c',
      duration: 0.7,
    });
    this.emitText(this.player.x, this.player.y, this.player.height + 24, '复活神光!', '#ffd24c', true);
    this.audio?.playSfx('epic_fanfare');

    // Push nearby enemies back safely
    for (const enemy of this.enemies) {
      if (enemy.state === 'dead' || enemy.hp <= 0) continue;
      const dx = enemy.x - this.player.x;
      if (Math.abs(dx) < 260) {
        enemy.vx = (dx >= 0 ? 1 : -1) * 320;
      }
    }
  }

  public triggerSkill(slotIndex: number): boolean {
    if (this.player.state === 'dead' || this.player.hp <= 0) return false;
    if (this.player.freezeTimer > 0) return false;

    const classDef = getClassDef(this.classId);
    const slot = classDef.skills[slotIndex];
    if (!slot) return false;

    const cdLeft = this.player.skillCooldowns[slot.moveId] ?? 0;
    if (cdLeft > 0) return false;

    if (slot.requiresAwakening && this.player.awakeningCharge < 100) {
      this.callbacks.onToast('觉醒能量尚未蓄满 (需 100%)', 'warn');
      return false;
    }

    if (this.player.mp < slot.mp) {
      this.callbacks.onToast('魔力不足!', 'warn');
      return false;
    }

    // Allow canceling normal/walk/idle/dash/combo into skills cleanly
    const move = getAnyMoveDef(slot.moveId);
    if (!move) return false;

    this.player.mp -= slot.mp;
    if (this.mods.mpRefundOnSkillPct > 0 && slot.mp > 0) {
      const refund = Math.round(slot.mp * this.mods.mpRefundOnSkillPct);
      this.player.mp = Math.min(this.player.maxMp, this.player.mp + refund);
    }

    const cdrScale = clamp(1 - this.mods.cdrPct, 0.35, 1.5);
    this.player.skillCooldowns[slot.moveId] = Number((slot.cd * cdrScale).toFixed(2));

    if (slot.requiresAwakening) {
      this.player.awakeningCharge = 0;
      this.awakeningCutInTimer = 1.05;
      this.awakeningCutInMoveName = slot.name;
      this.callbacks.onAwakeningCutIn?.(this.classId, slot.name);
      this.audio?.duck(1.0, 0.25);
    }

    this.startActorMove(this.player, move);

    // Duo Thunder + Void: Extra tracking void-lightning orb + MP refund
    if (this.mods.duoThunderVoid && move.kind === 'skill') {
      const refund = Math.round(slot.mp * 0.25);
      this.player.mp = Math.min(this.player.maxMp, this.player.mp + refund);
      this.spawnProjectile(this.player, {
        speed: 620,
        radius: 26,
        color: '#8f9bff',
        life: 1.2,
        pierce: true,
        dmgMult: 1.15,
        element: 'thunder',
      });
    }

    // Elementalist Void Singularity skill spawns an actual VoidRiftZone
    if (move.id === 'ele_skill3') {
      spawnVoidRift(
        this.buildCombatContext(),
        clamp(
          this.player.x + this.player.facing * 155,
          ROOM_LEFT_PAD + 60,
          WORLD_ROOM_W - ROOM_RIGHT_PAD - 60,
        ),
        this.player.y,
        Math.max(220, this.mods.voidPullRadius),
        2.6,
        this.player.atk * (0.75 + this.mods.voidRiftDpsMult),
      );
    }

    return true;
  }

  public step(rawDt: number, input: InputState): void {
    const realDt = clamp(sanitizeNumber(rawDt, 0), 0, 0.05);
    if (realDt <= 0) return;
    let dt = realDt;
    if (this.slowmoTimer > 0) {
      this.slowmoTimer = Math.max(0, this.slowmoTimer - realDt);
      dt = realDt * 0.35;
    }
    if (this.hurtFlashTimer > 0) this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - realDt);
    if (this.hurtHapticCooldown > 0) this.hurtHapticCooldown = Math.max(0, this.hurtHapticCooldown - realDt);
    const hpBefore = this.player.hp;
    this.stepInner(dt, input);
    const lost = hpBefore - this.player.hp;
    if (lost > 0) {
      const heavy = lost >= this.player.maxHp * 0.08 || this.player.hp < this.player.maxHp * 0.3;
      this.hurtFlashTimer = Math.max(this.hurtFlashTimer, heavy ? 0.32 : 0.2);
      if (this.hurtHapticCooldown <= 0) {
        this.hurtHapticCooldown = 0.3;
        this.callbacks.onPlayerHurt?.(heavy);
      }
    }
  }

  /** Starts a short slow-motion beat (no-op while one is already longer). */
  public triggerSlowmo(seconds: number): void {
    this.slowmoTimer = Math.max(this.slowmoTimer, seconds);
  }

  private stepInner(dt: number, input: InputState): void {

    this.simTime += dt;
    if (!this.roomCleared && !this.gameOverTriggered) {
      this.runTime += dt;
    }

    this.audio?.update(dt);

    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.waveBannerTimer > 0) {
      this.waveBannerTimer = Math.max(0, this.waveBannerTimer - dt);
    }
    if (this.awakeningCutInTimer > 0) {
      this.awakeningCutInTimer = Math.max(0, this.awakeningCutInTimer - dt);
    }
    if (this.potionCooldown > 0) {
      this.potionCooldown = Math.max(0, this.potionCooldown - dt);
    }
    if (this.dashTapTimer > 0) {
      this.dashTapTimer = Math.max(0, this.dashTapTimer - dt);
    }

    // Combo decay
    if (this.comboCount > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboCount = 0;
        this.stylePoints = Math.max(0, this.stylePoints * 0.5);
        this.comboRank = computeComboRank(this.stylePoints);
      }
    }

    // Hitstop pauses gameplay kinematics briefly while decaying timers
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateTransientVisuals(dt);
      this.prevInput = { ...input };
      return;
    }

    const combatCtx = this.buildCombatContext();

    // Update Player
    this.updatePlayer(dt, input, combatCtx);

    // Update Enemies AI & Kinematics
    const diff = DIFFICULTIES[this.difficultyId] ?? DIFFICULTIES.normal;
    updateEnemiesAi(
      {
        player: this.player,
        enemies: this.enemies,
        aggroMult: diff.aggroMult,
        rng: this.rng,
        startEnemyMove: (enemy, moveId) => {
          const m = getAnyMoveDef(moveId);
          if (m) this.startActorMove(enemy, m);
        },
        spawnTelegraph: (zone) => {
          this.telegraphs.push({
            ...zone,
            id: this.allocId(),
            triggered: false,
          });
        },
        spawnCoinDrop: (x, y, amount) => {
          this.spawnLoot('gold', x, y, amount);
        },
        spawnAfterimage: (actor, tint) => {
          this.emitAfterimage(actor, tint);
        },
        emitText: (x, y, z, text, color) => {
          this.emitText(x, y, z, text, color, false);
        },
        emitVfx: (kind, x, y, radius, color) => {
          this.emitVfx({
            kind,
            x,
            y,
            z: 24,
            radius,
            color,
            duration: 0.45,
          });
        },
        onBossPhaseChange: (boss, phase, bannerText) => {
          this.announceWave(bannerText, 2.3);
          this.shakeTimer = Math.max(this.shakeTimer, 0.35);
          if (boss.enemyId === 'boss_tau') {
            if (phase === 2) {
              this.spawnWaveEnemy('lugaru', 260, FLOOR_MIN_Y + 42);
              this.spawnWaveEnemy('lugaru', WORLD_ROOM_W - 260, FLOOR_MAX_Y - 42);
            } else if (phase === 3) {
              this.spawnWaveEnemy('elite_lugaru', 320, (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5);
              this.spawnWaveEnemy('goblin_thrower', WORLD_ROOM_W - 220, FLOOR_MIN_Y + 40);
              this.spawnWaveEnemy('goblin_thrower', WORLD_ROOM_W - 240, FLOOR_MAX_Y - 40);
            }
          } else if (boss.enemyId === 'boss_abyss_lord') {
            if (phase === 2) {
              this.spawnWaveEnemy('abyss_demon', 280, FLOOR_MIN_Y + 46);
              this.spawnWaveEnemy('lugaru', WORLD_ROOM_W - 260, FLOOR_MAX_Y - 44);
            } else if (phase === 3) {
              this.spawnWaveEnemy('abyss_demon', 260, FLOOR_MIN_Y + 44);
              this.spawnWaveEnemy('abyss_demon', WORLD_ROOM_W - 260, FLOOR_MAX_Y - 44);
            }
          }
        },
      },
      dt,
    );

    const allActors: Actor[] = [this.player, ...this.enemies];
    for (const actor of allActors) {
      if (!actor.isPlayer) {
        this.stepActorMotionAndMove(actor, dt, combatCtx);
      }
      tickActorStatuses(combatCtx, actor, this.player, dt);
      this.updateActorSpriteKey(actor);
    }

    // Update Telegraphs, Void Rifts, Projectiles, Props, Loots
    this.updateTelegraphs(dt, combatCtx);
    this.updatePendingBlasts(dt);
    tickVoidRifts(combatCtx, this.player, dt);
    this.updateProjectiles(dt, combatCtx);
    this.updateProps(dt);
    this.updateLoots(dt);
    this.updateTransientVisuals(dt);

    // Smooth camera tracking
    const targetCamX = clamp(this.player.x - STAGE_W * 0.42, 0, WORLD_ROOM_W - STAGE_W);
    this.cameraX += (targetCamX - this.cameraX) * Math.min(1, dt * 8);

    // Check player death -> GameOver
    if (this.player.hp <= 0 && !this.gameOverTriggered) {
      this.player.state = 'dead';
      this.gameOverTriggered = true;
      this.callbacks.onGameOver('你在深渊交锋中倒下了');
    }

    // Check room clear condition
    this.checkRoomClear(dt);

    this.prevInput = { ...input };
  }

  private updatePlayer(dt: number, input: InputState, combatCtx: CombatContext): void {
    const p = this.player;
    const classDef = getClassDef(this.classId);

    // Passive MP regeneration & cooldowns
    if (p.state !== 'dead') {
      p.mp = Math.min(p.maxMp, p.mp + this.mods.mpRegenPerSec * dt);
      for (const key of Object.keys(p.skillCooldowns)) {
        const next = p.skillCooldowns[key] - dt;
        if (next <= 0) delete p.skillCooldowns[key];
        else p.skillCooldowns[key] = next;
      }
      if (p.comboWindowTimer > 0) {
        p.comboWindowTimer = Math.max(0, p.comboWindowTimer - dt);
        if (p.comboWindowTimer === 0) p.comboStep = 0;
      }
    }

    const attackPressed = input.attack && !this.prevInput.attack;
    const jumpPressed = input.jump && !this.prevInput.jump;
    const dashPressed = input.dash && !this.prevInput.dash;
    const leftPressed = input.left && !this.prevInput.left;
    const rightPressed = input.right && !this.prevInput.right;

    // Double-tap left/right dash detection
    let triggeredDash = dashPressed;
    if (leftPressed) {
      if (this.dashTapTimer > 0 && this.lastDirTap === -1) {
        triggeredDash = true;
      }
      this.lastDirTap = -1;
      this.dashTapTimer = 0.25;
    } else if (rightPressed) {
      if (this.dashTapTimer > 0 && this.lastDirTap === 1) {
        triggeredDash = true;
      }
      this.lastDirTap = 1;
      this.dashTapTimer = 0.25;
    }
    if (triggeredDash) this.dashKeyBuffer = true;

    const canAct =
      p.state !== 'dead' &&
      p.freezeTimer <= 0 &&
      p.hitstunTimer <= 0 &&
      p.state !== 'hitstun' &&
      p.state !== 'knockdown';

    if (canAct) {
      // Check move cancel window
      let inMove = p.state === 'attack' || p.state === 'skill';
      if (inMove && p.moveId) {
        const currMove = getAnyMoveDef(p.moveId);
        const atkSpeedScale = 1 + clamp(this.mods.atkSpeedPct, 0, 1.2);
        const scaledCancel = currMove?.cancelAfter
          ? currMove.cancelAfter / atkSpeedScale
          : undefined;
        if (
          currMove &&
          currMove.kind === 'normal' &&
          scaledCancel !== undefined &&
          p.moveTimer >= scaledCancel &&
          (attackPressed || input.attack)
        ) {
          this.comboBuffered = true;
        }
        if (
          currMove &&
          currMove.kind === 'normal' &&
          this.comboBuffered &&
          scaledCancel !== undefined &&
          p.moveTimer >= scaledCancel
        ) {
          this.comboBuffered = false;
          inMove = false;
          p.moveId = null;
          this.startComboAttack();
        }
      }

      if (!inMove && p.state !== 'attack' && p.state !== 'skill') {
        // Evade / Backstep (dash key while neutral or pressing down+dash, or explicit dash)
        if (dashPressed && !input.left && !input.right) {
          const evadeMove = getAnyMoveDef(classDef.evadeMove);
          if (evadeMove) {
            this.startActorMove(p, evadeMove);
            // Youhun 2pc+ shadow explosion on evade
            if ((this.mods.activeSets.youhun ?? 0) >= 2) {
              this.emitAfterimage(p, '#b46bff');
              spawnVoidRift(combatCtx, p.x, p.y, 130, 1.4, p.atk * 0.7);
            }
          }
          this.dashKeyBuffer = false;
        } else if (attackPressed) {
          if (p.z > 6) {
            const airMove = getAnyMoveDef(classDef.airMove);
            if (airMove) this.startActorMove(p, airMove);
          } else if (p.state === 'dash') {
            const dashMove = getAnyMoveDef(classDef.dashMove);
            if (dashMove) this.startActorMove(p, dashMove);
          } else {
            this.startComboAttack();
          }
        } else if (input.attack && p.z <= 6 && p.state !== 'dash') {
          this.startComboAttack();
        } else {
          // Jump
          if (jumpPressed && p.z <= 2) {
            p.vz = classDef.jumpVz;
            p.state = 'jump';
            p.jumpTakeoffTimer = 0.14;
            this.emitVfx({
              kind: 'jump_dust',
              x: p.x,
              y: p.y,
              z: 0,
              radius: 44,
              color: 'rgba(220, 206, 182, 0.72)',
              duration: 0.28,
            });
            this.emitParticles(p.x, p.y, 4, 'rgba(215, 200, 175, 0.85)', 5, 110, false);
            this.audio?.playSfx('jump');
          }

          // Horizontal & Lane movement
          const dirX = (input.right ? 1 : 0) - (input.left ? 1 : 0);
          const dirY = (input.down ? 1 : 0) - (input.up ? 1 : 0);
          const speedMult = 1 + clamp(this.mods.moveSpeedPct, -0.3, 1.0);

          if (dirX !== 0) p.facing = dirX > 0 ? 1 : -1;

          const wantsDash =
            (this.dashKeyBuffer || p.state === 'dash') && dirX !== 0;
          if (wantsDash) {
            this.dashKeyBuffer = false;
            p.vx = dirX * classDef.dashSpeed * speedMult;
            p.vy = dirY * classDef.moveSpeedY * speedMult;
            if (p.z <= 2) p.state = 'dash';
            if (Math.floor(this.simTime * 20) !== Math.floor((this.simTime - dt) * 20)) {
              this.emitAfterimage(p, classDef.accent);
            }
          } else {
            this.dashKeyBuffer = false;
            p.vx = dirX * classDef.moveSpeedX * speedMult;
            p.vy = dirY * classDef.moveSpeedY * speedMult;
            if (p.z > 2) {
              p.state = 'jump';
            } else {
              p.state = dirX !== 0 || dirY !== 0 ? 'walk' : 'idle';
            }
          }
        }
      }
    }

    this.stepActorMotionAndMove(p, dt, combatCtx);
  }

  private startComboAttack(): void {
    const classDef = getClassDef(this.classId);
    const stepIdx = this.player.comboStep % classDef.comboMoves.length;
    const moveId = classDef.comboMoves[stepIdx];
    const move = getAnyMoveDef(moveId);
    if (!move) return;
    this.player.comboStep = (stepIdx + 1) % classDef.comboMoves.length;
    this.player.comboWindowTimer = 0.72;
    this.startActorMove(this.player, move);
  }

  private startActorMove(actor: Actor, move: MoveDef): void {
    actor.moveId = move.id;
    actor.moveTimer = 0;
    actor.moveHitTick = 0;
    actor.moveHitTargets = [];
    actor.state =
      move.kind === 'skill' || move.kind === 'awakening' ? 'skill' : 'attack';
    actor.superArmor = Boolean(move.superArmor);
    if (move.invuln) {
      actor.invulnTimer = Math.max(actor.invulnTimer, move.duration);
    }
    if (move.lungeVx) {
      actor.vx = actor.facing * move.lungeVx;
    } else if (actor.isPlayer) {
      actor.vx = 0;
      actor.vy = 0;
    }
    if (move.sfx && actor.isPlayer) {
      this.audio?.playSfx(move.sfx);
    }
    const moveColor = !actor.isPlayer
      ? '#ff5c40'
      : move.element === 'blood'
        ? '#ff3b56'
        : move.element === 'thunder'
          ? '#4fd2ff'
          : move.element === 'frost'
            ? '#8ce9ff'
            : move.element === 'void'
              ? '#b46bff'
              : '#ffd24c';

    if (move.kind === 'evade' && actor.isPlayer) {
      this.emitAfterimage(actor, moveColor);
      this.emitVfx({
        kind: 'evade_burst',
        x: actor.x,
        y: actor.y,
        z: actor.z + 44,
        facing: actor.facing,
        radius: 56,
        color: moveColor,
        duration: 0.28,
      });
    } else if (move.kind === 'awakening') {
      this.emitAfterimage(actor, moveColor);
      this.emitVfx({
        kind: (move.vfxKind as VfxEvent['kind']) ?? 'awakening',
        x: actor.x,
        y: actor.y,
        z: 30,
        facing: actor.facing,
        radius: move.rangeX,
        color: moveColor,
        duration: 1.05,
      });
    } else if (actor.isPlayer && move.kind === 'skill' && (move.lungeVx || move.vfxKind === 'phantom_flurry' || move.vfxKind === 'frost_whirlwind')) {
      this.emitAfterimage(actor, moveColor);
    }
  }

  private stepActorMotionAndMove(
    actor: Actor,
    dt: number,
    combatCtx: CombatContext,
  ): void {
    if (actor.state === 'dead') {
      actor.vx = 0;
      actor.vy = 0;
      return;
    }

    // Freeze stops movement & move progression
    if (actor.freezeTimer > 0) {
      actor.vx = 0;
      actor.vy = 0;
      return;
    }

    // Recover from hitstun
    if (actor.state === 'hitstun' && actor.hitstunTimer <= 0 && actor.z <= 2) {
      actor.state = 'idle';
      actor.vx = 0;
      actor.vy = 0;
    }

    // Active move execution
    if ((actor.state === 'attack' || actor.state === 'skill') && actor.moveId) {
      const move = getAnyMoveDef(actor.moveId);
      if (move) {
        const atkSpeedScale = actor.isPlayer
          ? 1 + clamp(this.mods.atkSpeedPct, 0, 1.2)
          : 1;
        const prevT = actor.moveTimer;
        actor.moveTimer += dt * atkSpeedScale;

        // Pull effect during active frames
        if (
          move.pullRadius &&
          actor.moveTimer >= move.activeStart &&
          actor.moveTimer <= move.activeEnd
        ) {
          const pullCenterX = actor.x + actor.facing * (move.offsetX * 0.85);
          for (const target of this.enemies) {
            if (target.state === 'dead' || target.hp <= 0) continue;
            applyPullForce(target, pullCenterX, actor.y, move.pullRadius, 460, dt);
          }
        }

        // Hit pulses
        const totalHits = Math.max(1, move.hits ?? 1);
        const interval = move.hitInterval ?? 0.14;
        if (
          actor.moveTimer >= move.activeStart &&
          actor.moveTimer <= move.activeEnd &&
          actor.moveHitTick < totalHits
        ) {
          const nextHitTime = move.activeStart + actor.moveHitTick * interval;
          if (actor.moveTimer >= nextHitTime || prevT < move.activeStart) {
            actor.moveHitTick++;
            actor.moveHitTargets = [];
            this.executeMoveHitPulse(actor, move, combatCtx);
          }
        }

        // Lunge friction
        if (move.lungeVx) {
          actor.vx *= Math.pow(0.08, dt);
        } else {
          actor.vx = 0;
          actor.vy = 0;
        }

        if (actor.moveTimer >= move.duration) {
          actor.moveId = null;
          actor.moveTimer = 0;
          actor.superArmor = Boolean(
            !actor.isPlayer && actor.enemyId && getEnemyDef(actor.enemyId).superArmorAlways,
          );
          actor.state = actor.z > 2 ? 'jump' : 'idle';
          actor.vx = 0;
          actor.vy = 0;
        }
      } else {
        actor.moveId = null;
        actor.state = 'idle';
      }
    }

    // Apply hitstun damping
    if (actor.state === 'hitstun') {
      actor.vx *= Math.pow(0.03, dt);
      actor.vy = 0;
    }

    // Position integration + distance-driven walk/dash cadence
    const prevX = actor.x;
    const prevY = actor.y;
    actor.x = clamp(
      sanitizeNumber(actor.x + actor.vx * dt, prevX),
      ROOM_LEFT_PAD,
      WORLD_ROOM_W - ROOM_RIGHT_PAD,
    );
    actor.y = clamp(
      sanitizeNumber(actor.y + actor.vy * dt, prevY),
      FLOOR_MIN_Y,
      FLOOR_MAX_Y,
    );

    // Decay transient squash/stretch timers
    if ((actor.jumpTakeoffTimer ?? 0) > 0) {
      actor.jumpTakeoffTimer = Math.max(0, (actor.jumpTakeoffTimer ?? 0) - dt);
    }
    if ((actor.landSquashTimer ?? 0) > 0) {
      actor.landSquashTimer = Math.max(0, (actor.landSquashTimer ?? 0) - dt);
    }

    // Z vertical gravity
    if (actor.z > 0 || actor.vz !== 0) {
      const prevZ = actor.z;
      actor.z += actor.vz * dt;
      actor.vz -= GRAVITY * dt;
      if (actor.z <= 0) {
        actor.z = 0;
        actor.vz = 0;
        actor.juggleHits = 0;
        if (prevZ > 8) {
          actor.landSquashTimer = 0.16;
          this.emitVfx({
            kind: 'land_dust',
            x: actor.x,
            y: actor.y,
            z: 0,
            radius: actor.isBoss ? 86 : 52,
            color: 'rgba(215, 200, 175, 0.72)',
            duration: 0.3,
          });
          this.emitParticles(actor.x, actor.y, 4, 'rgba(215, 200, 175, 0.85)', 6, 130, false);
          if (actor.isPlayer) {
            this.audio?.playSfx('land');
          }
        }
        if (actor.state === 'jump') actor.state = 'idle';
      }
    }

    // Distance-driven walk/dash cadence + footstep events
    if (actor.z <= 2 && (actor.state === 'walk' || actor.state === 'dash')) {
      const movedDist = Math.hypot(actor.x - prevX, actor.y - prevY);
      actor.walkDistAccum += movedDist;
      const stepPx = actor.state === 'dash' ? DASH_CADENCE_PX : WALK_CADENCE_PX;
      if (actor.walkDistAccum >= stepPx) {
        actor.walkDistAccum -= stepPx;
        actor.walkPhase = ((actor.walkPhase + 1) % 4) as 0 | 1 | 2 | 3;
        this.emitVfx({
          kind: 'footstep',
          x: actor.x,
          y: actor.y,
          z: 0,
          color: 'rgba(215, 200, 175, 0.55)',
          duration: 0.25,
        });
        if (actor.isPlayer) {
          this.audio?.playSfx('footstep');
        }
      }
    } else if (actor.state === 'idle') {
      actor.walkPhase = 0;
    }

    actor.animTime += dt;
  }

  private executeMoveHitPulse(
    actor: Actor,
    move: MoveDef,
    combatCtx: CombatContext,
  ): void {
    const vfxColor = !actor.isPlayer
      ? '#ff5c40'
      : move.element === 'blood'
        ? '#ff3b56'
        : move.element === 'thunder'
          ? '#4fd2ff'
          : move.element === 'frost'
            ? '#8ce9ff'
            : move.element === 'void'
              ? '#b46bff'
              : '#ffd24c';

    // Emit signature attack / skill VFX (also fire muzzle flash or beam on projectile skills)
    if (!move.projectile || move.kind !== 'normal') {
      const slashSprite = !actor.isPlayer
        ? 'vfx-claw-slash'
        : actor.classId === 'berserker'
          ? 'vfx-crimson-slash'
          : actor.classId === 'blademaster' || actor.classId === 'warden'
            ? 'vfx-azure-slash'
            : undefined;
      const isFissure = move.vfxKind === 'glacier_fissure';
      const vfxX = isFissure
        ? actor.x + actor.facing * (70 + (actor.moveHitTick - 1) * 58)
        : actor.x + actor.facing * (move.offsetX * 0.65);

      let angle = 0;
      let scale = 1;
      if (move.id.endsWith('_n1')) angle = -0.28;
      else if (move.id.endsWith('_n2')) angle = 0.34;
      else if (move.id.endsWith('_n3')) scale = 1.32;
      else if (move.kind === 'air') angle = 0.55;

      const evKind: VfxEvent['kind'] = (move.vfxKind as VfxEvent['kind']) ?? 'slash';
      const evDur =
        move.kind === 'awakening'
          ? 0.48
          : move.kind === 'skill'
            ? 0.36
            : 0.24;

      this.emitVfx({
        kind: evKind,
        x: vfxX,
        y: actor.y,
        z: isFissure ? 0 : actor.z + actor.height * 0.3,
        facing: actor.facing,
        radius: Math.max(70, move.rangeX * 0.55),
        angle,
        variant: actor.moveHitTick,
        scale,
        spriteKey: evKind === 'slash' ? slashSprite : undefined,
        color: vfxColor,
        duration: evDur,
      });

      if (evKind === 'ground_slam') {
        this.emitDecal(move.element === 'blood' ? 'blood' : 'scorch', vfxX, actor.y, 110, vfxColor);
        this.emitParticles(vfxX, actor.y, 12, vfxColor, 10, 260, true);
      } else if (isFissure) {
        this.emitDecal('frost', vfxX, actor.y, 64, '#8ce9ff');
        this.emitParticles(vfxX, actor.y, 16, '#bff4ff', 8, 220, true);
      } else if (move.kind === 'skill' || move.kind === 'awakening') {
        this.emitParticles(vfxX, actor.y, actor.z + 45, vfxColor, 6, 210, true);
        if (actor.isPlayer && (move.lungeVx || evKind === 'phantom_flurry' || evKind === 'cross_slash')) {
          this.emitAfterimage(actor, vfxColor);
        }
      }
    } else {
      // Elementalist normal wand cast muzzle burst
      this.emitVfx({
        kind: 'impact',
        x: actor.x + actor.facing * 42,
        y: actor.y,
        z: actor.z + actor.height * 0.45,
        radius: 34,
        color: vfxColor,
        duration: 0.16,
      });
    }

    // Spawn projectile if move has one
    if (move.projectile) {
      this.spawnProjectile(actor, {
        speed: move.projectile.speed,
        radius: move.projectile.radius,
        color: move.projectile.color,
        life: move.projectile.life,
        pierce: move.projectile.pierce,
        dmgMult: move.dmgMult,
        element: move.element,
      });
      // For pure ranged projectiles without wide melee hitbox, still let close hits connect
      if (move.kind === 'normal' && actor.classId === 'elementalist') {
        return;
      }
    }

    const targets = actor.isPlayer ? this.enemies : [this.player];
    for (const target of targets) {
      if (actor.moveHitTargets.includes(target.id)) continue;
      if (checkHitboxOverlap(actor, target, move)) {
        actor.moveHitTargets.push(target.id);
        const res = resolveAttackHit(combatCtx, actor, target, move);
        if (res && move.hitstop > 0 && actor.isPlayer) {
          // Crits freeze a touch longer so they read as heavier.
          const stop = res.isCrit ? move.hitstop * 1.5 + 0.015 : move.hitstop;
          this.hitstopTimer = Math.max(this.hitstopTimer, Math.min(0.16, stop));
        }
      }
    }

    // Player attacks also hit destructible props & Abyss Pillar
    if (actor.isPlayer) {
      const hitCenterX = actor.x + actor.facing * move.offsetX;
      for (const prop of this.props) {
        if (prop.hp <= 0) continue;
        const overlapX =
          Math.abs(prop.x - hitCenterX) <= move.rangeX * 0.5 + prop.width * 0.5;
        const overlapY =
          Math.abs(prop.y - actor.y) <= move.rangeY * 0.5 + prop.depth * 0.5;
        if (overlapX && overlapY) {
          const propDmg = Math.max(12, Math.round(actor.atk * move.dmgMult));
          this.damageProp(prop, propDmg);
        }
      }
    }
  }

  private damageProp(prop: DestructibleProp, dmg: number): void {
    prop.hp = Math.max(0, prop.hp - dmg);
    prop.flashTimer = 0.1;
    this.emitText(prop.x, prop.y, 75, `${dmg}`, '#ffd26b', false);
    this.emitParticles(prop.x, prop.y, 40, '#ffd26b', 6, 160, false);

    if (prop.hp <= 0) {
      if (prop.kind === 'abyss_pillar' && !prop.activated) {
        this.activateHellPillar(prop);
      } else if (prop.kind === 'crate' || prop.kind === 'barrel') {
        const roll = this.rng();
        if (roll < 0.38) {
          this.spawnLoot('hp_potion', prop.x, prop.y, 1);
        } else if (roll < 0.68) {
          this.spawnLoot('mp_potion', prop.x, prop.y, 1);
        } else {
          this.spawnLoot('gold', prop.x, prop.y, 28 + Math.floor(this.rng() * 20));
        }
      }
    }
  }

  private activateHellPillar(prop: DestructibleProp): void {
    prop.activated = true;
    this.pillarWaveSpawned = true;
    this.waveIndex = 2;
    this.announceWave('WAVE 2 / 2 · 深渊狂宴恶魔狂潮!', 2.3);
    this.shakeTimer = Math.max(this.shakeTimer, 0.45);
    this.audio?.playSfx('awakening');
    this.emitVfx({
      kind: 'pillar_burst',
      x: prop.x,
      y: prop.y,
      z: 30,
      radius: 280,
      color: '#b46bff',
      duration: 0.75,
    });
    this.emitDecal('void_crack', prop.x, prop.y, 140, '#b46bff');
    this.emitText(prop.x, prop.y, 150, '深渊狂宴降临!', '#d68fff', true);
    this.callbacks.onToast('深渊狂宴柱碎裂！恶魔狂潮与宝藏哥布林降临！', 'epic');
    this.callbacks.onPillarActivated?.();

    // Summon Hell Wave (2 abyss_demon + 1 elite_lugaru + 2 goblin_thrower + 1 treasure_goblin)
    this.spawnWaveEnemy('abyss_demon', prop.x - 220, FLOOR_MIN_Y + 42);
    this.spawnWaveEnemy('abyss_demon', prop.x + 220, FLOOR_MAX_Y - 42);
    this.spawnWaveEnemy('elite_lugaru', prop.x + 180, FLOOR_MIN_Y + 55);
    this.spawnWaveEnemy('goblin_thrower', prop.x - 320, FLOOR_MAX_Y - 46);
    this.spawnWaveEnemy('goblin_thrower', prop.x + 340, FLOOR_MIN_Y + 62);
    this.spawnWaveEnemy('treasure_goblin', prop.x + 90, (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5);
  }

  private spawnProjectile(
    owner: Actor,
    cfg: {
      speed: number;
      radius: number;
      color: string;
      life: number;
      pierce?: boolean;
      dmgMult: number;
      element?: ElementTag;
    },
  ): void {
    const dmg = Math.max(
      8,
      Math.round(
        owner.atk *
          cfg.dmgMult *
          (owner.isPlayer ? 1 + this.mods.atkPct : 1),
      ),
    );
    this.projectiles.push({
      id: this.allocId(),
      ownerId: owner.id,
      isPlayerOwned: owner.isPlayer,
      x: owner.x + owner.facing * 42,
      y: owner.y,
      z: owner.z + owner.height * 0.48,
      vx: owner.facing * cfg.speed,
      vy: 0,
      radius: cfg.radius,
      dmg,
      element: cfg.element,
      color: cfg.color,
      life: cfg.life,
      maxLife: cfg.life,
      pierce: Boolean(cfg.pierce),
      hitIds: [],
    });
  }

  private updateProjectiles(dt: number, combatCtx: CombatContext): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      proj.life -= dt;
      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;

      if (
        proj.life <= 0 ||
        proj.x < 0 ||
        proj.x > WORLD_ROOM_W
      ) {
        this.projectiles.splice(i, 1);
        continue;
      }

      const targets = proj.isPlayerOwned ? this.enemies : [this.player];
      const owner = proj.isPlayerOwned
        ? this.player
        : this.enemies.find((e) => e.id === proj.ownerId) ?? this.player;

      let remove = false;
      for (const target of targets) {
        if (target.state === 'dead' || target.hp <= 0) continue;
        if (target.invulnTimer > 0) continue;
        if (proj.hitIds.includes(target.id)) continue;

        const dx = Math.abs(target.x - proj.x);
        const dy = Math.abs(target.y - proj.y);
        if (dx <= proj.radius + target.width * 0.45 && dy <= proj.radius * 0.8 + target.depth * 0.5) {
          proj.hitIds.push(target.id);
          const syntheticMove: MoveDef = {
            id: 'projectile',
            name: '法球',
            kind: proj.isPlayerOwned ? 'normal' : 'enemy',
            duration: 0.1,
            activeStart: 0,
            activeEnd: 0.1,
            dmgMult: proj.dmg / Math.max(1, owner.atk),
            rangeX: proj.radius * 2,
            rangeY: proj.radius,
            offsetX: 0,
            knockbackX: 85,
            launchZ: 0,
            hitstun: 0.24,
            hitstop: 0.02,
            element: proj.element,
            vfxKind: 'impact',
            spritePose: 'attack',
          };
          resolveAttackHit(combatCtx, owner, target, syntheticMove);
          if (!proj.pierce) {
            remove = true;
            break;
          }
        }
      }

      // Player projectiles can also break crates/pillars
      if (!remove && proj.isPlayerOwned) {
        for (const prop of this.props) {
          if (prop.hp <= 0) continue;
          if (
            Math.abs(prop.x - proj.x) <= proj.radius + prop.width * 0.45 &&
            Math.abs(prop.y - proj.y) <= proj.radius + prop.depth * 0.5
          ) {
            this.damageProp(prop, proj.dmg);
            if (!proj.pierce) {
              remove = true;
              break;
            }
          }
        }
      }

      if (remove) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateTelegraphs(dt: number, combatCtx: CombatContext): void {
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const z = this.telegraphs[i];
      z.timer -= dt;
      if (z.timer <= 0 && !z.triggered) {
        z.triggered = true;
        const source = this.enemies.find((e) => e.id === z.sourceId);
        if (source && source.hp > 0 && source.state !== 'dead') {
          this.emitVfx({
            kind: z.color === '#b46bff' ? 'void_rift' : 'blood_nova',
            x: z.x,
            y: z.y,
            z: 18,
            radius: z.kind === 'circle' ? z.radius : z.width * 0.45,
            color: z.color,
            duration: 0.4,
          });
          this.emitDecal(
            z.color === '#b46bff' ? 'void_crack' : 'scorch',
            z.x,
            z.y,
            z.kind === 'circle' ? z.radius * 0.7 : 90,
            z.color,
          );
          this.shakeTimer = Math.max(this.shakeTimer, 0.22);

          // Check player hit inside telegraph zone
          if (this.player.invulnTimer <= 0 && this.player.z < 65) {
            const hit =
              z.kind === 'circle'
                ? Math.hypot(this.player.x - z.x, (this.player.y - z.y) * 1.4) <= z.radius
                : Math.abs(this.player.x - z.x) <= z.width * 0.5 &&
                  Math.abs(this.player.y - z.y) <= z.height * 0.5;
            if (hit) {
              const tMove: MoveDef = {
                id: 'telegraph_burst',
                name: '领主重击',
                kind: 'enemy',
                duration: 0.2,
                activeStart: 0,
                activeEnd: 0.2,
                dmgMult: z.dmgMult,
                rangeX: 100,
                rangeY: 80,
                offsetX: 0,
                knockbackX: 240,
                launchZ: 240,
                hitstun: 0.36,
                hitstop: 0.04,
                vfxKind: 'impact',
                spritePose: 'attack',
              };
              resolveAttackHit(combatCtx, source, this.player, tMove, z.dmgMult);
            }
          }
        }
        this.telegraphs.splice(i, 1);
      }
    }
  }

  private updateProps(dt: number): void {
    for (let i = this.props.length - 1; i >= 0; i--) {
      const prop = this.props[i];
      if (prop.flashTimer > 0) prop.flashTimer = Math.max(0, prop.flashTimer - dt);
      if (prop.hp <= 0 && prop.kind !== 'abyss_pillar') {
        this.props.splice(i, 1);
      }
    }
  }

  private updateLoots(dt: number): void {
    for (let i = this.loots.length - 1; i >= 0; i--) {
      const loot = this.loots[i];
      loot.age += dt;
      if (loot.z > 0 || loot.vz !== 0) {
        loot.x = clamp(loot.x + loot.vx * dt, ROOM_LEFT_PAD, WORLD_ROOM_W - ROOM_RIGHT_PAD);
        loot.z += loot.vz * dt;
        loot.vz -= GRAVITY * dt;
        if (loot.z <= 0) {
          loot.z = 0;
          loot.vz = 0;
          loot.vx = 0;
        }
      }

      if (!loot.pickedUp && loot.age > 0.25 && this.player.hp > 0) {
        const dist = Math.hypot(this.player.x - loot.x, (this.player.y - loot.y) * 1.3);
        if (dist <= 78) {
          this.collectLoot(loot);
          this.loots.splice(i, 1);
        }
      }
    }
  }

  private collectLoot(loot: LootDrop): void {
    loot.pickedUp = true;
    switch (loot.kind) {
      case 'gold':
        this.goldEarned += loot.amount;
        this.emitText(loot.x, loot.y, 48, `+${loot.amount} 金币`, '#ffd84c', false);
        this.audio?.playSfx('coin_pickup');
        break;
      case 'crystals':
        this.crystalsEarned += loot.amount;
        this.emitText(loot.x, loot.y, 58, `+${loot.amount} 结晶`, '#b46bff', false);
        this.audio?.playSfx('coin_pickup');
        break;
      case 'souls':
        this.soulsEarned += loot.amount;
        this.emitText(loot.x, loot.y, 58, `+${loot.amount} 灵魂`, '#5ec8ff', false);
        this.audio?.playSfx('coin_pickup');
        break;
      case 'hp_potion':
        if (this.potions.hp < this.potionMax) {
          this.potions.hp += 1;
          this.emitText(loot.x, loot.y, 52, '+1 HP药剂', '#ff5b76', false);
        } else {
          const heal = Math.round(this.player.maxHp * 0.2);
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
          this.emitText(loot.x, loot.y, 52, `+${heal} HP`, '#52e088', false);
        }
        this.audio?.playSfx('potion');
        break;
      case 'mp_potion':
        if (this.potions.mp < this.potionMax) {
          this.potions.mp += 1;
          this.emitText(loot.x, loot.y, 52, '+1 MP药剂', '#4fd2ff', false);
        } else {
          const mp = Math.round(this.player.maxMp * 0.25);
          this.player.mp = Math.min(this.player.maxMp, this.player.mp + mp);
          this.emitText(loot.x, loot.y, 52, `+${mp} MP`, '#4fd2ff', false);
        }
        this.audio?.playSfx('potion');
        break;
      case 'equipment':
        if (loot.item) {
          this.itemsLooted.push(loot.item);
          const color = RARITY_META[loot.item.rarity].color;
          this.emitText(loot.x, loot.y, 70, `[${loot.item.name}]`, color, loot.item.rarity === 'epic' || loot.item.rarity === 'mythic');
          this.callbacks.onLootItem?.(loot.item);
          if (loot.item.rarity === 'epic' || loot.item.rarity === 'mythic' || loot.item.rarity === 'unique') {
            this.audio?.playSfx('epic_fanfare');
            this.callbacks.onToast(`获得 ${RARITY_META[loot.item.rarity].name} 装备：${loot.item.name}`, 'epic');
          } else {
            this.audio?.playSfx('coin_pickup');
          }
        }
        break;
    }
  }

  public spawnLoot(
    kind: LootDrop['kind'],
    x: number,
    y: number,
    amount: number,
    item?: EquipmentItem,
  ): LootDrop {
    const spriteKey =
      kind === 'gold' || kind === 'crystals' || kind === 'souls'
        ? 'loot-gold'
        : kind === 'hp_potion'
          ? 'loot-hp-potion'
          : kind === 'mp_potion'
            ? 'loot-mp-potion'
            : 'loot-equip';

    const isEquipment = kind === 'equipment';
    const drop: LootDrop = {
      id: this.allocId(),
      kind,
      x: clamp(x, ROOM_LEFT_PAD + 20, WORLD_ROOM_W - ROOM_RIGHT_PAD - 20),
      y: clamp(y, FLOOR_MIN_Y + 12, FLOOR_MAX_Y - 12),
      z: 24,
      vz: isEquipment ? 320 + this.rng() * 80 : 250 + this.rng() * 70,
      vx: (this.rng() - 0.5) * (isEquipment ? 90 : 64),
      amount,
      rarity: item?.rarity,
      item,
      spriteKey,
      age: 0,
      pickedUp: false,
    };
    this.loots.push(drop);

    if (kind === 'equipment' && item && (item.rarity === 'unique' || item.rarity === 'epic' || item.rarity === 'mythic')) {
      this.emitVfx({
        kind: 'level_beam',
        x: drop.x,
        y: drop.y,
        z: 0,
        radius: item.rarity === 'epic' || item.rarity === 'mythic' ? 44 : 30,
        color: RARITY_META[item.rarity].color,
        duration: 3.2,
      });
    }

    return drop;
  }

  private handleEnemyKilled(victim: Actor): void {
    const def = getEnemyDef(victim.enemyId ?? 'goblin');
    const diff = DIFFICULTIES[this.difficultyId] ?? DIFFICULTIES.normal;

    this.kills += 1;
    if (victim.isElite || victim.isBoss) this.elitesKilled += 1;
    if (victim.enemyId) {
      this.killsByEnemy[victim.enemyId] = (this.killsByEnemy[victim.enemyId] ?? 0) + 1;
    }
    const affixes = victim.eliteAffixes ?? [];
    if (affixes.length > 0) this.affixKills += 1;
    for (const a of affixes) if (!this.affixesDefeated.includes(a)) this.affixesDefeated.push(a);
    if (affixes.includes('splitting') && !victim.isSplitChild) {
      for (const side of [-1, 1]) {
        const child = this.spawnWaveEnemy('goblin', victim.x + side * 60, victim.y + side * 20);
        child.isSplitChild = true;
        child.name = '分裂魔物';
        child.maxHp = Math.max(40, Math.round(victim.maxHp * 0.22));
        child.hp = child.maxHp;
      }
    }
    if (affixes.includes('volatile')) {
      const blast = {
        x: victim.x,
        y: victim.y,
        timer: VOLATILE_DELAY,
        radius: VOLATILE_RADIUS,
        dmg: victim.atk * VOLATILE_ATK_MULT,
      };
      this.pendingBlasts.push(blast);
      // Drawn as a warning circle; sourceId -1 matches no enemy, so the telegraph itself deals nothing.
      this.telegraphs.push({
        id: this.allocId(),
        kind: 'circle',
        x: blast.x,
        y: blast.y,
        radius: blast.radius,
        width: 0,
        height: 0,
        timer: VOLATILE_DELAY,
        duration: VOLATILE_DELAY,
        color: '#ff8a3d',
        dmgMult: 0,
        sourceId: -1,
        triggered: false,
      });
    }

    const gold = Math.round(def.goldReward * diff.goldMult * this.extractionMult);
    const crystals = Math.max(1, Math.round(def.crystalReward * diff.crystalMult * this.extractionMult));
    this.spawnLoot('gold', victim.x, victim.y, gold);
    this.spawnLoot('crystals', victim.x + 18, victim.y, crystals);

    // Guaranteed Unique/Epic beam on Treasure Goblin or Boss or Hell Pillar Wave completion
    if (victim.isTreasure) {
      const guaranteedRarity: Rarity = this.rng() < diff.epicChance + 0.25 ? 'epic' : 'unique';
      const item = generateEquipmentDrop({
        rarity: guaranteedRarity,
        act: this.act,
        classId: this.classId,
        rng: this.rng,
      });
      this.spawnLoot('equipment', victim.x, victim.y, 1, item);
      this.emitText(victim.x, victim.y, 120, '宝藏哥布林爆落!', '#ffb038', true);
    } else if (victim.isBoss) {
      const item = generateEquipmentDrop({
        rarity: this.rng() < 0.72 ? 'epic' : 'mythic',
        act: Math.max(2, this.act),
        classId: this.classId,
        rng: this.rng,
      });
      this.spawnLoot('equipment', victim.x, victim.y, 1, item);
      this.soulsEarned += 15 + this.act * 8;
    } else if ((victim.isElite && this.rng() < 0.55) || this.rng() < 0.14) {
      const item = generateEquipmentDrop({
        act: this.act,
        classId: this.classId,
        rng: this.rng,
      });
      this.spawnLoot('equipment', victim.x, victim.y, 1, item);
    }
  }

  private checkRoomClear(dt: number): void {
    if (this.roomCleared || this.gameOverTriggered) return;
    this.updatePairBossArrival();

    const aliveEnemies = this.enemies.filter((e) => e.state !== 'dead' && e.hp > 0);
    if (aliveEnemies.length > 0) return;

    if (this.roomMode === 'hell_pillar') {
      const pillar = this.props.find((p) => p.kind === 'abyss_pillar');
      if (pillar && !pillar.activated) {
        return; // Wait for player to break the Abyss Pillar
      }
      if (pillar && pillar.activated && !pillar.cleared) {
        pillar.cleared = true;
        this.pillarCleared = true;
        // Drop guaranteed Unique/Epic beam upon clearing the Hell Pillar wave
        const guaranteed = generateEquipmentDrop({
          rarity: this.rng() < 0.65 ? 'epic' : 'unique',
          act: Math.max(2, this.act),
          classId: this.classId,
          rng: this.rng,
        });
        this.spawnLoot('equipment', pillar.x, pillar.y, 1, guaranteed);
      }
    } else if (this.waveIndex < this.totalWaves) {
      if (this.nextWaveDelayTimer < 0) {
        this.nextWaveDelayTimer = 0.85;
        return;
      }
      this.nextWaveDelayTimer -= dt;
      if (this.nextWaveDelayTimer <= 0) {
        this.nextWaveDelayTimer = -1;
        const mpRestore = Math.round(this.player.maxMp * 0.12);
        this.player.mp = Math.min(this.player.maxMp, this.player.mp + mpRestore);
        if (mpRestore > 0) {
          this.emitText(
            this.player.x,
            this.player.y,
            this.player.height + 16,
            `+${mpRestore} MP`,
            '#4fd2ff',
            false,
          );
        }
        this.waveIndex += 1;
        this.spawnCombatWave(this.waveIndex);
      }
      return;
    }

    if (this.clearDelayTimer < 0) {
      // Final kill of the room: brief slow motion so the last hit lands with weight.
      // The delay is shortened so the total pause stays about as long as before (~0.7s).
      this.clearDelayTimer = 0.5;
      this.triggerSlowmo(0.35);
      this.shakeTimer = Math.max(this.shakeTimer, 0.3);
      return;
    }

    this.clearDelayTimer -= dt;
    if (this.clearDelayTimer <= 0) {
      this.roomCleared = true;

      // Auto-collect any remaining loot drops before invoking callbacks
      while (this.loots.length > 0) {
        const drop = this.loots.pop();
        if (drop && !drop.pickedUp) {
          this.collectLoot(drop);
        }
      }

      const payload: CombatRoomClearPayload = {
        roomMode: this.roomMode,
        act: this.act,
        layer: this.layer,
        endlessDepth: this.endlessDepth,
        kills: this.kills,
        elitesKilled: this.elitesKilled,
        maxCombo: this.maxCombo,
        rank: computeComboRank(Math.max(this.stylePoints, this.maxCombo * 1.6)),
        clearTimeSec: Number(this.runTime.toFixed(2)),
        goldEarned: this.goldEarned,
        crystalsEarned: this.crystalsEarned,
        soulsEarned: this.soulsEarned,
        itemsLooted: [...this.itemsLooted],
        pillarCleared: this.pillarCleared,
      };

      if (this.roomMode === 'boss') {
        this.audio?.playSfx('epic_fanfare');
        this.callbacks.onBossCleared(payload);
      } else {
        this.callbacks.onRoomCleared(payload);
      }
    }
  }

  private updateTransientVisuals(dt: number): void {
    // Particles (capped pool)
    for (let i = 0; i < this.particles.length; i++) {
      const pt = this.particles[i];
      if (!pt.active) continue;
      pt.life -= dt;
      if (pt.life <= 0) {
        pt.active = false;
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z = Math.max(0, pt.z + pt.vz * dt);
      pt.vz -= pt.gravity * dt;
    }

    // VFX Events
    for (let i = this.vfxEvents.length - 1; i >= 0; i--) {
      const ev = this.vfxEvents[i];
      ev.age += dt;
      if (ev.age >= ev.duration) this.vfxEvents.splice(i, 1);
    }

    // Floor Decals
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i];
      d.age += dt;
      if (d.age >= d.maxAge) this.decals.splice(i, 1);
    }

    // Floating Texts
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.age += dt;
      ft.z += ft.vy * dt;
      if (ft.age >= ft.maxAge) this.floatingTexts.splice(i, 1);
    }

    // Afterimages
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      const g = this.afterimages[i];
      g.age += dt;
      if (g.age >= g.maxAge) this.afterimages.splice(i, 1);
    }
  }

  private updateActorSpriteKey(actor: Actor): void {
    if (actor.isPlayer && actor.classId) {
      const sprites = getClassDef(actor.classId).sprites;
      if (actor.state === 'attack') {
        actor.spriteKey = sprites.attack;
      } else if (actor.state === 'skill') {
        actor.spriteKey = sprites.skill;
      } else if (actor.state === 'jump' || actor.z > 4) {
        actor.spriteKey = actor.vz > 120 ? sprites.walk1 : sprites.walk2;
      } else if (actor.state === 'walk' || actor.state === 'dash') {
        if (actor.walkPhase === 1) actor.spriteKey = sprites.walk1;
        else if (actor.walkPhase === 3) actor.spriteKey = sprites.walk2;
        else actor.spriteKey = sprites.idle;
      } else {
        actor.spriteKey = sprites.idle;
      }
      return;
    }

    if (!actor.isPlayer && actor.enemyId) {
      const sprites = getEnemyDef(actor.enemyId).sprites;
      if (actor.state === 'attack' || actor.state === 'skill') {
        actor.spriteKey = sprites.attack;
      } else if (actor.state === 'walk' && (actor.walkPhase === 1 || actor.walkPhase === 3)) {
        actor.spriteKey = sprites.walk ?? sprites.idle;
      } else {
        actor.spriteKey = sprites.idle;
      }
    }
  }

  private buildCombatContext(): CombatContext {
    return {
      actors: [this.player, ...this.enemies],
      mods: this.mods,
      voidRifts: this.voidRifts,
      projectiles: this.projectiles,
      rng: this.rng,
      emitVfx: (vfx) => this.emitVfx(vfx),
      emitParticles: (x, y, z, color, count, speed, additive) =>
        this.emitParticles(x, y, z, color, count, speed, additive),
      emitDecal: (kind, x, y, radius, color) =>
        this.emitDecal(kind, x, y, radius, color),
      emitText: (x, y, z, text, color, isCrit) =>
        this.emitText(x, y, z, text, color, isCrit),
      playSfx: (name) => this.audio?.playSfx(name),
      addShake: (dur) => {
        this.shakeTimer = Math.max(this.shakeTimer, dur);
      },
      addCombo: (hits, styleGain) => {
        this.comboCount += hits;
        this.comboTimer = COMBO_DECAY_SEC;
        this.maxCombo = Math.max(this.maxCombo, this.comboCount);
        this.stylePoints += styleGain;
        this.comboRank = computeComboRank(this.stylePoints);
      },
      onActorKilled: (victim) => this.handleEnemyKilled(victim),
    };
  }

  private emitVfx(vfx: Omit<VfxEvent, 'id' | 'age'>): void {
    if (this.vfxEvents.length >= MAX_VFX_EVENTS) {
      this.vfxEvents.shift();
    }
    this.vfxEvents.push({
      ...vfx,
      id: this.allocId(),
      age: 0,
    });
  }

  private emitParticles(
    x: number,
    y: number,
    z: number,
    color: string,
    count: number,
    speed = 200,
    additive = true,
  ): void {
    for (let i = 0; i < count; i++) {
      const ang = this.rng() * Math.PI * 2;
      const spd = (0.35 + this.rng() * 0.85) * speed;
      spawnParticleInPool(this.particles, MAX_PARTICLES, {
        x,
        y,
        z,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.45,
        vz: 80 + this.rng() * speed * 0.9,
        size: 3 + this.rng() * 4,
        color,
        alpha: 0.92,
        life: 0.28 + this.rng() * 0.25,
        maxLife: 0.52,
        gravity: 680,
        additive,
      });
    }
  }

  private emitDecal(
    kind: FloorDecal['kind'],
    x: number,
    y: number,
    radius: number,
    color: string,
  ): void {
    if (this.decals.length >= MAX_DECALS) {
      this.decals.shift();
    }
    this.decals.push({
      id: this.allocId(),
      kind,
      x,
      y,
      radius,
      color,
      alpha: 0.65,
      age: 0,
      maxAge: 8.5,
    });
  }

  private emitText(
    x: number,
    y: number,
    z: number,
    text: string,
    color: string,
    isCrit = false,
  ): void {
    if (this.floatingTexts.length >= MAX_FLOATING_TEXTS) {
      this.floatingTexts.shift();
    }
    this.floatingTexts.push({
      id: this.allocId(),
      x,
      y,
      z,
      vy: isCrit ? 68 : 52,
      text,
      color,
      scale: isCrit ? 1.25 : 1.0,
      isCrit,
      age: 0,
      maxAge: 0.78,
    });
  }

  private emitAfterimage(actor: Actor, tint: string): void {
    if (this.afterimages.length >= MAX_AFTERIMAGES) {
      this.afterimages.shift();
    }
    this.afterimages.push({
      x: actor.x,
      y: actor.y,
      z: actor.z,
      facing: actor.facing,
      spriteKey: actor.spriteKey,
      tint,
      alpha: 0.72,
      age: 0,
      maxAge: 0.24,
    });
  }

  private hasBossAlive(): boolean {
    return this.enemies.some((e) => e.isBoss && e.hp > 0 && e.state !== 'dead');
  }

  public getSnapshot(scene: SceneId = 'combat'): GameSnapshot {
    const bossActor =
      this.enemies.find((e) => e.isBoss && e.hp > 0 && e.state !== 'dead') ??
      this.enemies.find((e) => e.isBoss) ??
      null;
    const pillar = this.props.find((p) => p.kind === 'abyss_pillar') ?? null;

    let particlesActive = 0;
    for (let i = 0; i < this.particles.length; i++) {
      if (this.particles[i].active) particlesActive++;
    }

    return {
      scene,
      roomMode: this.roomMode,
      act: this.act,
      layer: this.layer,
      endlessDepth: this.endlessDepth,
      extractionMult: this.extractionMult,
      roomCleared: this.roomCleared,
      isDaily: this.isDaily,
      bgKey: this.bgKey,
      cameraX: this.cameraX,
      shakeTimer: this.shakeTimer,
      awakeningCutInTimer: this.awakeningCutInTimer,
      audioMode: this.audio?.getMode() ?? 'flow',
      comboCount: this.comboCount,
      comboRank: this.comboRank,
      maxCombo: this.maxCombo,
      stylePoints: Number(this.stylePoints.toFixed(1)),
      runTime: Number(this.runTime.toFixed(2)),
      simTime: Number(this.simTime.toFixed(2)),
      waveIndex: this.waveIndex,
      totalWaves: this.totalWaves,
      waveBannerText: this.waveBannerText,
      waveBannerTimer: Number(this.waveBannerTimer.toFixed(2)),
      potions: { ...this.potions },
      potionCooldown: Number(this.potionCooldown.toFixed(2)),
      player: {
        id: this.player.id,
        classId: this.classId,
        name: this.player.name,
        x: Number(this.player.x.toFixed(1)),
        y: Number(this.player.y.toFixed(1)),
        z: Number(this.player.z.toFixed(1)),
        facing: this.player.facing,
        hp: this.player.hp,
        maxHp: this.player.maxHp,
        mp: Math.round(this.player.mp),
        maxMp: this.player.maxMp,
        atk: Math.round(this.player.atk * (1 + this.mods.atkPct)),
        critRate: Number(clamp(this.player.critRate + this.mods.critRateBonus, 0, 1).toFixed(3)),
        state: this.player.state,
        spriteKey: this.player.spriteKey,
        walkPhase: this.player.walkPhase,
        awakeningCharge: Number(this.player.awakeningCharge.toFixed(1)),
        weaponEnhanceLevel: this.player.weaponEnhanceLevel,
        skillCooldowns: { ...this.player.skillCooldowns },
        activeSets: { ...this.mods.activeSets },
      },
      boss: bossActor
        ? {
            id: bossActor.id,
            enemyId: bossActor.enemyId ?? 'boss_tau',
            name: bossActor.name,
            hp: bossActor.hp,
            maxHp: bossActor.maxHp,
            hpBars: bossActor.hpBars ?? 5,
            phase: bossActor.bossPhase ?? 1,
            portrait: getEnemyDef(bossActor.enemyId ?? 'boss_tau').portrait,
          }
        : null,
      pillar: pillar
        ? {
            hp: pillar.hp,
            maxHp: pillar.maxHp,
            activated: Boolean(pillar.activated),
            cleared: Boolean(pillar.cleared),
          }
        : null,
      enemiesAlive: this.enemies.filter((e) => e.hp > 0 && e.state !== 'dead').length,
      boonIds: [...this.boonIds],
      duoIds: [...this.duoIds],
      elementCounts: { ...this.elementCounts },
      counts: {
        particlesActive,
        decals: this.decals.length,
        loots: this.loots.length,
        projectiles: this.projectiles.length,
      },
    };
  }
}
