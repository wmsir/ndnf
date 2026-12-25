import {
  COMBO_DECAY_SEC,
  CONTRA_STAGE_COUNT,
  CONTRA_STAGE_W,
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
import { BOSS_VARIANT_META, getEnemyDef } from '../data/enemies.ts';
import { generateEquipmentDrop } from '../data/equipment.ts';
import { updateEnemiesAi, type AiContext } from './ai.ts';
import {
  ELITE_AFFIXES,
  SHIELD_PCT,
  VOLATILE_ATK_MULT,
  VOLATILE_DELAY,
  VOLATILE_RADIUS,
  rollEliteAffixes,
} from '../systems/elite-affixes.ts';
import {
  type DirectorState,
  composeWaveSpawns,
  computeCombatHint,
  computeCombatNavigation,
  computeDirectorState,
  generateRoomHazards,
  getActDifficultyCurve,
  getActDirectorSpec,
  updateRunFlowRating,
} from '../systems/stage-director.ts';
import {
  CONTRA_BARRIER_DURATION,
  CONTRA_MAX_BOMBS,
  CONTRA_MAX_LIVES,
  CONTRA_POWERUP_META,
  CONTRA_START_BOMBS,
  CONTRA_WEAPON_DEFS,
  getContraStage,
  getContraSubModeDef,
  type ContraStageDef,
} from '../systems/contra.ts';
import { aggregateRelicEffects, type AggregatedRelicEffects } from '../data/relics.ts';
import {
  aggregateEndlessMutatorMods,
  getEndlessMilestoneTwinBosses,
  isEndlessMilestoneDepth,
  type AggregatedEndlessMutatorMods,
} from '../systems/endless.ts';
import type { HeroTrialFloorSpec } from '../systems/hero-trials.ts';
import {
  getComboFeverBonus,
  pickHigherComboRank,
} from '../systems/engagement.ts';
import type { CombatNavigationState } from '../types.ts';
import { AudioEngine } from './audio.ts';
import {
  GLOBAL_LIFESTEAL_CAP,
  applyChillStack,
  applyPullForce,
  applyRawElementDamage,
  applyToughnessDamage,
  checkHitboxOverlap,
  clamp,
  computeComboRank,
  getAnyMoveDef,
  getKillHasteAtkSpeedBonus,
  resolveAttackHit,
  absorbWithManaBarrier,
  sanitizeNumber,
  spawnParticleInPool,
  spawnVoidRift,
  tickActorStatuses,
  tickVoidRifts,
  triggerChainLightning,
  triggerDodgeLightningArc,
} from './combat.ts';
import type { CombatContext } from './combat.ts';
import {
  TRAINING_DUMMY_HOME_X,
  TRAINING_DUMMY_HOME_Y,
  TrainingTracker,
  stepTrainingDummy,
} from './training.ts';
import type {
  Actor,
  AfterimageGhost,
  BoonCombatMods,
  ClassId,
  CombatCallbacks,
  CombatRoomClearPayload,
  ComboRank,
  ContraCapsuleEntity,
  ContraHazardZone,
  ContraPlatform,
  ContraPowerupDrop,
  ContraPowerupKind,
  ContraRescuePod,
  ContraRunSnapshot,
  ContraSubMode,
  ContraWeaponId,
  CoopModeConfig,
  CoopPartnerSnapshot,
  DestructibleProp,
  DifficultyId,
  EliteAffixId,
  ElementTag,
  EndlessMutatorDef,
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
  RoomHazardEntity,
  RoomModifier,
  RoomMode,
  SceneId,
  SetId,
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

const BOSS_SUBTITLES: Partial<Record<EnemyId, string>> = {
  boss_tau: '焚林狂角 · 远古蛮牛督军',
  boss_astral_phantom: '星陨秘影 · 裂隙投影',
  boss_iron_fortress: '熔铁重甲 · 攻城霸主',
  boss_frost_archon: '极寒王座 · 永冬支配者',
  boss_abyss_lord: '深渊终焉 · 灭世魔君',
  boss_wall_gate: '外环要塞 · 钢铁防线',
  boss_sky_gunship: '苍穹突袭 · 重装武装舰',
  boss_magma_scorpion: '炼狱熔核 · 机械魔蝎',
  boss_orbital_dreadnought: '终焉轨道 · 灭世炮舰',
};

export type WorldCombatCallbacks = CombatCallbacks & {
  onSkillCast?: (slotKey: '1' | '2' | '3' | '4' | '5') => void;
  onSkillRejected?: (
    slotKey: '1' | '2' | '3' | '4' | '5',
    reason: 'cd' | 'mp' | 'awakening',
  ) => void;
  onPlaySfx?: (name: string, opts?: { pitchMult?: number; volume?: number }) => void;
};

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
  initialFlowRating?: number;
  touchLayout?: boolean;
  boonIds?: string[];
  duoIds?: string[];
  elementCounts?: Record<ElementTag, number>;
  /** Daedalus-style chosen class weapon evolution aspect */
  aspectId?: string | null;
  /** Marks a zero-boon Time Trial stage for calibrated enemy HP pacing */
  timeTrial?: boolean;
  /** Optional explicit enemy HP multiplier override for challenge stages */
  enemyHpMult?: number;
  /** Optional explicit enemy ATK multiplier override for Master challenges / Hero Trials */
  enemyAtkMult?: number;
  /** Optional explicit Boss EnemyId override (e.g. Boss Rush 5-boss sequence) */
  bossIdOverride?: EnemyId;
  /** Equipped cosmetic dash/kill VFX trail colors (purely visual). */
  cosmeticTrail?: { id: string; primaryColor: string; secondaryColor: string } | null;
  /** Iron Assault stage index (1..99), used when roomMode === 'contra_assault' */
  contraStageIndex?: number;
  /** Iron Assault sub-mode: standard (3 lives), hardcore_1life (1 life, 1.5x), arcade_5stage */
  contraSubMode?: ContraSubMode;
  /** Current 0..4 offset inside a 5-stage Arcade streak */
  arcadeStageOffset?: number;
  /** Optional carryover state for 5-stage Arcade streak */
  initialContraLives?: number;
  initialContraWeapon?: ContraWeaponId | null;
  initialContraReserveWeapon?: ContraWeaponId | null;
  initialContraBombs?: number;
  initialContraScore?: number;
  /** Owned Cursed / Epic Relic IDs for this run */
  relicIds?: string[];
  /** Active Endless Abyss mutators */
  endlessMutators?: EndlessMutatorDef[];
  /** Bespoke Hero Trial Tower floor specification */
  heroTrialSpec?: HeroTrialFloorSpec;
  /** Optional 2P Co-op configuration (AI Buddy or Local 2P) */
  coopConfig?: CoopModeConfig;
  audio?: AudioEngine;
  callbacks: WorldCombatCallbacks;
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
  public readonly roomWidth: number;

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

  // Iron Assault Mode live state (publicly readable by renderer & tests)
  public contraStage: ContraStageDef | null = null;
  public contraStageIndex = 1;
  public contraSubMode: ContraSubMode = 'standard';
  public contraMaxLives = CONTRA_MAX_LIVES;
  public contraArcadeStageOffset = 0;
  public contraCapsules: ContraCapsuleEntity[] = [];
  public contraDrops: ContraPowerupDrop[] = [];
  public contraPlatforms: ContraPlatform[] = [];
  public contraHazards: ContraHazardZone[] = [];
  public contraRescuePods: ContraRescuePod[] = [];
  public contraLives = CONTRA_MAX_LIVES;
  public contraScore = 0;
  public contraWeapon: ContraWeaponId | null = null;
  public contraReserveWeapon: ContraWeaponId | null = null;
  public contraWeaponLevel = 1;
  public contraBarrierTimer = 0;
  public contraNovaBombs = Math.max(2, CONTRA_START_BOMBS);
  public contraAimAngleDeg = 0;
  public contraCrouching = false;
  public contraRescues = 0;
  public contraBossArmorBroken = false;
  private contraFireCooldown = 0;
  private contraDropThroughTimer = 0;
  private contraHazardDamageCd = 0;
  private contraInitialCarryover: {
    lives?: number;
    weapon?: ContraWeaponId | null;
    reserveWeapon?: ContraWeaponId | null;
    bombs?: number;
    score?: number;
  } = {};
  private contraTriggeredZones = new Set<string>();
  private contraTriggeredCapsules = new Set<string>();
  private contraBossSpawned = false;
  private contraBossPhase2EscortsSpawned = false;
  private contraActiveLockZoneId: string | null = null;
  private contraCameraLockX: number | null = null;
  private contraCheckpointLabel = '';

  // v3.0.0 Relics, Biome Room Hazards, Endless Mutators, Hero Trials & 2P Co-op
  public relicIds: string[] = [];
  public roomHazards: RoomHazardEntity[] = [];
  public activeMutators: EndlessMutatorDef[] = [];
  public heroTrialSpec: HeroTrialFloorSpec | null = null;
  public coopConfig: CoopModeConfig | null = null;
  public coopPartner: Actor | null = null;
  private coopPartnerReviveTimer = 0;
  private coopPartnerWeapon: ContraWeaponId | null = null;
  private coopPartnerAiCd = 0;
  private coopPartnerSkillCd = 0;
  private coopPartnerDashTimer = 0;
  private coopPartnerPrevInput: InputState = {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    attack: false,
    dash: false,
  };
  private mutatorMods: AggregatedEndlessMutatorMods = aggregateEndlessMutatorMods([]);
  private endlessMeteorTimer = 4.2;
  private roomHazardTickCd = 0;
  private roomHazardEnemyTickCd = 0;
  private heroTrialTimeLimitSec = 0;
  private enemyAtkMultOverride = 1;
  private bossIdOverride: EnemyId | null = null;
  private cachedRelicFx: AggregatedRelicEffects | null = null;
  private relicMaxHpMult = 1;
  private relicGoldMult = 1;
  private relicCrystalMult = 1;
  private roomSeed = 424242;
  private projVzMap = new Map<number, number>();

  public mods: BoonCombatMods;
  public boonIds: string[];
  public duoIds: string[];
  public elementCounts: Record<ElementTag, number>;
  public aspectId: string | null = null;
  public roomTheme: 'explosive' | 'frost' | 'blitz' | 'trial' = 'explosive';
  public cosmeticTrail: { id: string; primaryColor: string; secondaryColor: string } | null = null;
  private timeTrialHpMult = 1;

  public roomCleared = false;
  public gameOverTriggered = false;
  public cameraX = 0;
  public shakeTimer = 0;
  public hitstopTimer = 0;
  /** Accessibility & feel multipliers driven externally by settings / main.ts */
  public hitstopScale = 1;
  public screenShakeScale = 1;
  public showDamageNumbers = true;
  public reduceFlash = false;
  public colorblindMode = false;
  public assistMode = false;
  /** Real-time seconds of slow motion left (final kill of a room, boss kills) */
  public slowmoTimer = 0;
  /** Red screen-edge flash after the player takes damage */
  public hurtFlashTimer = 0;
  private hurtHapticCooldown = 0;
  private hitSfxCooldown = 0;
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
  public highestRank: ComboRank = 'F';
  public maxCombo = 0;
  public stylePoints = 0;
  public runTime = 0;
  public simTime = 0;
  public perfectDodges = 0;
  public executes = 0;
  public staggerBreaks = 0;
  public multiKills = 0;
  public chestsOpened = 0;
  private lastFeverTier = 0;
  private multiKillCount = 0;
  private multiKillTimer = 0;
  private multiKillBannerLabel = '';
  private multiKillBannerTimer = 0;
  private coinChainCount = 0;
  private coinChainTimer = 0;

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
  /** Dedicated PRNG for purely visual particles so VFX never perturbs gameplay/seed determinism. */
  private vfxRng: () => number;
  private nextId = 1;
  private audio?: AudioEngine;
  private callbacks: WorldCombatCallbacks;
  private trainingTracker = new TrainingTracker();
  private trainingDummyMoving = false;
  private prevAwakeningReady = false;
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
  private attackBufferTimer = 0;
  private skillBufferSlot: number | null = null;
  private skillBufferAim: 1 | -1 | undefined = undefined;
  private skillBufferTimer = 0;
  private jumpBufferTimer = 0;
  private coyoteTimer = 0;
  private dashBufferTimer = 0;
  private airComboCount = 0;
  private airSlamActive = false;
  private prevMoveDirX = 0;
  private activeChainCancelMult = 1;
  private runFlowRating = 0;
  private directorState: DirectorState;
  private touchLayout = false;
  private waveStartTime = 0;
  private waveStartHpRatio = 1;
  private pillarWaveSpawned = false;
  private clearDelayTimer = -1;
  private bonuses: PlayerBuildBonuses;
  private pendingThunderClones: Array<{ x: number; y: number; timer: number }> = [];
  private pendingAftershocks: Array<{
    kind: 'quake' | 'iaido' | 'lightning';
    x: number;
    y: number;
    timer: number;
    radius: number;
    dmgMult: number;
    toughness: number;
    facing: 1 | -1;
  }> = [];
  private roomTrialState: {
    kind: 'speed' | 'combo';
    target: number;
    label: string;
    rewardCrystals: number;
    rewardGold: number;
    completed: boolean;
    failed: boolean;
    rewarded: boolean;
  } | null = null;
  private sweepingBossAdds = false;
  /** Tracks non-boss enemies that already performed their 1-time airborne juggle bounce. */
  private bouncedActorIds = new Set<number>();
  /** Reusable buffers & context objects so 60Hz ticks allocate zero closures/arrays. */
  private allActorsBuf: Actor[] = [];
  private combatCtxCache: CombatContext | null = null;
  private aiCtxCache: AiContext | null = null;
  private playerOnlyTargetBuf: [Actor] | null = null;
  private playerAndCoopTargetBuf: [Actor, Actor] | null = null;
  private readonly syntheticProjMoveBuf: MoveDef = {
    id: 'projectile',
    name: '法球',
    kind: 'normal',
    duration: 0.1,
    activeStart: 0,
    activeEnd: 0.1,
    dmgMult: 1,
    rangeX: 20,
    rangeY: 10,
    offsetX: 0,
    knockbackX: 85,
    launchZ: 0,
    hitstun: 0.24,
    hitstop: 0.02,
    vfxKind: 'impact',
    spritePose: 'attack',
  };

  private copyInputToPrev(input: InputState): void {
    const p = this.prevInput;
    p.left = input.left;
    p.right = input.right;
    p.up = input.up;
    p.down = input.down;
    p.jump = input.jump;
    p.attack = input.attack;
    p.dash = input.dash;
    p.moveX = input.moveX;
    p.moveY = input.moveY;
    p.sprint = input.sprint;
    p.airSlam = input.airSlam;
    p.swapWeapon = input.swapWeapon;
    p.novaBomb = input.novaBomb;
    p.crouch = input.crouch;
    p.skill = input.skill;
  }

  private findEnemyById(id: number): Actor | undefined {
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return undefined;
  }

  private findAbyssPillar(): DestructibleProp | null {
    const props = this.props;
    for (let i = 0; i < props.length; i++) {
      if (props[i].kind === 'abyss_pillar') return props[i];
    }
    return null;
  }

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
    this.heroTrialSpec = opts.heroTrialSpec ?? null;
    this.bossIdOverride = opts.bossIdOverride ?? null;
    this.contraSubMode = opts.contraSubMode ?? 'standard';
    this.contraMaxLives = getContraSubModeDef(this.contraSubMode).startingLives;
    this.contraArcadeStageOffset = Math.max(0, Math.floor(opts.arcadeStageOffset ?? 0));
    this.contraInitialCarryover = {
      lives: opts.initialContraLives,
      weapon: opts.initialContraWeapon,
      reserveWeapon: opts.initialContraReserveWeapon,
      bombs: opts.initialContraBombs,
      score: opts.initialContraScore,
    };
    if (this.roomMode === 'contra_assault') {
      this.contraStageIndex = Math.max(
        1,
        Math.min(CONTRA_STAGE_COUNT, Math.round(opts.contraStageIndex ?? this.act ?? 1)),
      );
      this.contraStage = getContraStage(this.contraStageIndex);
      this.roomWidth = this.contraStage.stageLength || CONTRA_STAGE_W;
    } else {
      this.roomWidth = WORLD_ROOM_W;
    }
    this.bgKey =
      opts.bgKey ??
      (this.heroTrialSpec
        ? this.heroTrialSpec.bgKey
        : this.contraStage
          ? this.contraStage.bgKey
          : this.roomMode === 'training'
            ? 'bg-ruins'
            : this.roomMode === 'endless_abyss'
              ? 'bg-abyss'
              : getActDirectorSpec(this.act).bgKey);

    const seed =
      opts.seed ??
      (this.heroTrialSpec?.seed ??
        ((this.act * 9187 + this.layer * 1301 + this.endlessDepth * 547 + 424242) >>> 0));
    this.roomSeed = seed;
    this.rng = createMulberry32(seed);
    this.vfxRng = createMulberry32((seed ^ 0x9e3779b9) >>> 0);
    this.mods = opts.mods ? { ...opts.mods, activeSets: { ...opts.mods.activeSets } } : createDefaultBoonMods();

    // Relics, Endless Mutators & Hero Trial condition modifiers
    this.relicIds = [...(opts.relicIds ?? [])];
    const relicFx = aggregateRelicEffects(this.relicIds);
    this.cachedRelicFx = this.relicIds.length > 0 ? relicFx : null;
    this.relicMaxHpMult = relicFx.maxHpMult;
    this.relicGoldMult = 1 + relicFx.goldMultBonus;
    this.relicCrystalMult = 1 + relicFx.crystalMultBonus;

    this.activeMutators = [...(opts.endlessMutators ?? [])];
    this.mutatorMods = aggregateEndlessMutatorMods(this.activeMutators);
    if (this.mutatorMods.playerCritBonus > 0) {
      this.mods.critRateBonus += this.mutatorMods.playerCritBonus;
    }
    if (this.mutatorMods.playerCdrBonus > 0) {
      this.mods.cdrPct += this.mutatorMods.playerCdrBonus;
    }

    if (this.heroTrialSpec) {
      const cond = this.heroTrialSpec.condition;
      if (cond.playerAtkPct) this.mods.atkPct += cond.playerAtkPct;
      if (cond.playerCdrPct) this.mods.cdrPct += cond.playerCdrPct;
      if (cond.playerCritBonus) this.mods.critRateBonus += cond.playerCritBonus;
      this.heroTrialTimeLimitSec = cond.timeLimitSec ?? 0;
    }

    if (this.modifier) {
      this.mods.atkPct += this.modifier.playerAtkPct;
      this.mods.chillChance += this.modifier.chillChance;
      this.mods.cdrPct += this.modifier.cdrPct;
      this.mods.lifestealPct += this.modifier.lifestealPct;
    }
    this.mods.lifestealPct = Math.min(GLOBAL_LIFESTEAL_CAP, Math.max(0, this.mods.lifestealPct));
    this.boonIds = [...(opts.boonIds ?? [])];
    this.duoIds = [...(opts.duoIds ?? [])];
    this.elementCounts = opts.elementCounts
      ? { ...opts.elementCounts }
      : { blood: 0, thunder: 0, frost: 0, void: 0 };
    this.aspectId = opts.aspectId ?? null;
    this.cosmeticTrail = opts.cosmeticTrail ?? null;

    // Calibrate zero-boon Time Trial & Challenge / Hero Trial multipliers cleanly
    const inferredTimeTrial =
      Boolean(opts.timeTrial) ||
      (this.roomMode === 'combat' &&
        this.boonIds.length === 0 &&
        (opts.seed === 71001 || opts.seed === 71002 || opts.seed === 71003 || opts.seed === 71004 || opts.seed === 71005));
    if (opts.enemyHpMult !== undefined && Number.isFinite(opts.enemyHpMult)) {
      this.timeTrialHpMult = clamp(opts.enemyHpMult, 0.25, 3);
    } else if (this.heroTrialSpec) {
      this.timeTrialHpMult = clamp(this.heroTrialSpec.condition.enemyHpMult, 0.5, 3);
    } else if (inferredTimeTrial) {
      this.timeTrialHpMult = this.act <= 1 ? 0.9 : this.act === 2 ? 0.76 : 0.48;
    }
    if (opts.enemyAtkMult !== undefined && Number.isFinite(opts.enemyAtkMult)) {
      this.enemyAtkMultOverride = clamp(opts.enemyAtkMult, 0.5, 3);
    } else if (this.heroTrialSpec) {
      this.enemyAtkMultOverride = clamp(this.heroTrialSpec.condition.enemyAtkMult, 0.5, 3);
    }

    this.bonuses = opts.playerBonuses ?? {};
    const diffPotionDelta =
      this.difficultyId === 'king' ? -2 : this.difficultyId === 'master' ? -1 : 0;
    const minPots = this.difficultyId === 'king' || relicFx.potionDelta < 0 ? 1 : 2;
    this.potionMax = Math.max(
      minPots,
      (this.bonuses.potionMax ?? 3) + diffPotionDelta + relicFx.potionDelta,
    );
    const mpBonusPots = this.classId === 'elementalist' ? 1 : 0;
    this.potions = opts.initialPotions
      ? {
          hp: Math.min(this.potionMax, opts.initialPotions.hp),
          mp: Math.min(this.potionMax + mpBonusPots, opts.initialPotions.mp),
        }
      : { hp: this.potionMax, mp: this.potionMax + mpBonusPots };

    this.audio = opts.audio;
    this.callbacks = opts.callbacks;
    this.runFlowRating = opts.initialFlowRating ?? 0;
    this.touchLayout = Boolean(opts.touchLayout);

    const startHpRatio = this.heroTrialSpec?.condition.startHpRatio ?? opts.initialHpRatio ?? 1;
    this.player = this.createPlayer(
      startHpRatio,
      opts.initialMpRatio ?? 1,
      opts.initialAwakening ?? 35,
    );

    // Optional 2P Co-op Partner Hero (AI Buddy or Local 2P)
    this.coopConfig = opts.coopConfig?.enabled ? { ...opts.coopConfig } : null;
    if (this.coopConfig?.enabled) {
      this.coopPartner = this.createCoopPartner(this.coopConfig.partnerClassId);
    }
    this.waveStartHpRatio = this.player.hp / Math.max(1, this.player.maxHp);
    this.directorState = computeDirectorState({
      act: this.act,
      layer: this.layer,
      waveIndex: 1,
      difficultyId: this.difficultyId,
      roomMode: this.roomMode,
      hpRatio: this.waveStartHpRatio,
      potionsHp: this.potions.hp,
      runFlowRating: this.runFlowRating,
    });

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
          (this.modifier?.playerHpMult ?? 1) *
          this.relicMaxHpMult,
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
      dodgeCooldown: 0,
      perfectDodgeBuffTimer: 0,
    };
  }

  public setAspect(aspectId: string | null): void {
    this.aspectId = aspectId;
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

  private playSfxCue(
    name: string,
    opts?: { pitchMult?: number; volume?: number },
  ): void {
    this.audio?.playSfx(name, opts);
    this.callbacks.onPlaySfx?.(name, opts);
  }

  private setupRoomEntities(): void {
    if (this.roomMode === 'contra_assault') {
      this.setupContraStage();
      return;
    }

    if (this.roomMode === 'training') {
      this.totalWaves = 1;
      this.waveIndex = 1;
      this.roomHazards = [];
      this.trainingTracker.reset();
      this.spawnEnemy('training_dummy', TRAINING_DUMMY_HOME_X, TRAINING_DUMMY_HOME_Y);
      this.announceWave('🎯 演武场 · 自由试炼连招与构筑 DPS!', 2.2);
      return;
    }

    // Generate interactive biome hazards for campaign / endless / hero trial rooms
    this.roomHazards = generateRoomHazards(this.act, this.roomSeed, this.roomMode);

    const midY = (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5;
    if (this.roomMode === 'hero_trial' && this.heroTrialSpec) {
      const spec = this.heroTrialSpec;
      this.totalWaves = Math.max(1, spec.waves.length);
      this.waveIndex = 1;
      if (spec.condition.timeLimitSec && spec.condition.timeLimitSec > 0) {
        this.roomTrialState = {
          kind: 'speed',
          target: spec.condition.timeLimitSec,
          label: `${spec.towerName} · ${spec.condition.label}`,
          rewardCrystals: 0,
          rewardGold: 0,
          completed: false,
          failed: false,
          rewarded: false,
        };
      }
      this.spawnProp('crate', 560, FLOOR_MIN_Y + 32);
      this.spawnProp('explosive_barrel', 1020, midY);
      this.spawnHeroTrialWave(1);
      return;
    }
    const themes: ReadonlyArray<'explosive' | 'frost' | 'blitz' | 'trial'> = [
      'explosive',
      'frost',
      'blitz',
      'trial',
    ];
    this.roomTheme = themes[Math.floor(this.rng() * themes.length)] ?? 'explosive';

    // Decorative & lootable supply props with slight organic scatter
    this.spawnProp('crate', 520 + (this.rng() - 0.5) * 90, FLOOR_MIN_Y + 28 + this.rng() * 18);
    this.spawnProp('barrel', 1360 + (this.rng() - 0.5) * 110, FLOOR_MAX_Y - 26 - this.rng() * 18);
    if (this.rng() < 0.7) {
      this.spawnProp('crate', 940 + (this.rng() - 0.5) * 140, FLOOR_MIN_Y + 22 + this.rng() * 20);
    }

    // 4 randomized interactive room themes for combat / hell_pillar / endless
    if (
      this.roomMode === 'combat' ||
      this.roomMode === 'hell_pillar' ||
      this.roomMode === 'endless_abyss'
    ) {
      const jitterX = (base: number, span = 120) =>
        clamp(base + (this.rng() - 0.5) * span, 620, this.roomWidth - 260);
      const jitterY = (base: number, span = 44) =>
        clamp(base + (this.rng() - 0.5) * span, FLOOR_MIN_Y + 26, FLOOR_MAX_Y - 26);

      if (this.roomMode === 'hell_pillar') {
        this.spawnProp('explosive_barrel', jitterX(740, 80), jitterY(FLOOR_MIN_Y + 56, 30));
        this.spawnProp('frost_crystal', jitterX(1230, 80), jitterY(FLOOR_MAX_Y - 50, 30));
      } else if (this.roomTheme === 'explosive') {
        // 爆破阵地: 3 staggered barrels ready for chain detonations
        this.spawnProp('explosive_barrel', jitterX(700, 90), jitterY(FLOOR_MIN_Y + 56));
        this.spawnProp('explosive_barrel', jitterX(1040, 110), jitterY(midY));
        this.spawnProp('explosive_barrel', jitterX(1420, 100), jitterY(FLOOR_MAX_Y - 50));
      } else if (this.roomTheme === 'frost') {
        // 冰晶祭坛: twin frost crystals + central detonator
        this.spawnProp('frost_crystal', jitterX(820, 100), jitterY(FLOOR_MIN_Y + 52));
        this.spawnProp('explosive_barrel', jitterX(1120, 90), jitterY(midY));
        this.spawnProp('frost_crystal', jitterX(1410, 100), jitterY(FLOOR_MAX_Y - 50));
      } else if (this.roomTheme === 'blitz') {
        // 疾风突袭: open arena + mid-line hazards + Wave 2 Treasure Goblin ambush
        this.spawnProp('explosive_barrel', jitterX(880, 130), jitterY(midY - 28));
        this.spawnProp('frost_crystal', jitterX(1280, 130), jitterY(midY + 28));
      } else {
        // 精英试炼: flanking barrels + central crystal
        this.spawnProp('explosive_barrel', jitterX(760, 90), jitterY(FLOOR_MAX_Y - 48));
        this.spawnProp('frost_crystal', jitterX(1080, 90), jitterY(midY));
        this.spawnProp('explosive_barrel', jitterX(1440, 90), jitterY(FLOOR_MIN_Y + 48));
      }

      // 35% chance to spawn an ornate Sealed Mystery Chest on Layer >= 1 or Act 2+
      if (
        (this.roomMode === 'combat' || this.roomMode === 'endless_abyss') &&
        (this.act >= 2 || this.layer >= 1) &&
        this.rng() < 0.35
      ) {
        this.spawnProp('mystery_chest', jitterX(1180, 260), jitterY(midY, 64));
      }
    }

    if (this.roomMode === 'hell_pillar') {
      this.totalWaves = 2;
      this.waveIndex = 1;
      const pillarHp = Math.round(
        2650 * (1 + (this.act - 1) * 1.25) * this.directorState.hpMult,
      );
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
      this.announceWave('第 1 / 2 波 · 击碎裂隙魔碑!', 2.0);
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
      this.playSfxCue('boss_warning');
      this.announceWave('终章 · 铁角督军先行降临，深渊魔君随后赶到!', 2.6);
      return;
    }

    if (this.roomMode === 'boss') {
      this.totalWaves = 1;
      this.waveIndex = 1;
      const actSpec = getActDirectorSpec(this.act);
      const bossId: EnemyId = this.bossIdOverride ?? actSpec.bossId;
      const spawnedBoss = this.spawnEnemy(bossId, 1320, (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5);
      if (!this.bossIdOverride) {
        spawnedBoss.name = actSpec.bossName;
        if (actSpec.bossVariant) {
          spawnedBoss.bossVariant = actSpec.bossVariant;
        }
      }
      this.playSfxCue('boss_warning');
      if (bossId === 'boss_tau') {
        this.spawnEnemy('goblin', 1060, FLOOR_MIN_Y + 42);
        this.spawnEnemy('goblin_thrower', 1480, FLOOR_MAX_Y - 38);
      } else if (bossId === 'boss_astral_phantom') {
        this.spawnEnemy('lugaru', 1080, FLOOR_MIN_Y + 44);
        this.spawnEnemy('goblin_thrower', 1480, FLOOR_MAX_Y - 40);
      } else if (bossId === 'boss_iron_fortress' || bossId === 'boss_wall_gate') {
        this.spawnEnemy('assault_trooper', 1060, FLOOR_MIN_Y + 42);
        this.spawnEnemy('turret_bunker', 1520, FLOOR_MAX_Y - 38);
      } else if (bossId === 'boss_frost_archon') {
        this.spawnEnemy('shield_warden', 1080, FLOOR_MIN_Y + 44);
        this.spawnEnemy('abyss_caller', 1480, FLOOR_MAX_Y - 40);
      } else {
        this.spawnEnemy('abyss_demon', 1080, FLOOR_MIN_Y + 44);
        this.spawnEnemy('lugaru', 1460, FLOOR_MAX_Y - 42);
      }
      this.announceWave(`领主降临 · ${spawnedBoss.name}!`, 2.4);
      return;
    }

    if (this.roomMode === 'endless_abyss') {
      if (isEndlessMilestoneDepth(this.endlessDepth)) {
        this.totalWaves = 1;
        this.waveIndex = 1;
        const [bossAId, bossBId] = getEndlessMilestoneTwinBosses(this.endlessDepth);
        const bossA = this.spawnEnemy(bossAId, 1180, FLOOR_MIN_Y + 62);
        const bossB = this.spawnEnemy(bossBId, 1460, FLOOR_MAX_Y - 62);
        bossA.maxHp = Math.round(bossA.maxHp * 0.68);
        bossA.hp = bossA.maxHp;
        bossB.maxHp = Math.round(bossB.maxHp * 0.68);
        bossB.hp = bossB.maxHp;
        this.playSfxCue('boss_warning');
        this.announceWave(
          `无尽深渊 ${this.endlessDepth} 层 · 双王里程碑 [${bossA.name} & ${bossB.name}]!`,
          2.6,
        );
      } else if (this.endlessDepth > 0 && this.endlessDepth % 3 === 0) {
        this.totalWaves = 1;
        this.waveIndex = 1;
        const lordDef = getEnemyDef('boss_abyss_lord');
        this.spawnEnemy('boss_abyss_lord', 1320, (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5);
        this.spawnEnemy('abyss_demon', 1020, FLOOR_MIN_Y + 45);
        this.spawnEnemy('abyss_demon', 1480, FLOOR_MAX_Y - 45);
        this.playSfxCue('boss_warning');
        this.announceWave(`无尽深渊 ${this.endlessDepth} 层 · ${lordDef.name} 降临!`, 2.4);
      } else {
        this.totalWaves = 3;
        this.waveIndex = 1;
        this.spawnCombatWave(1);
      }
      return;
    }

    // Standard combat room: 3-wave encounter + theme-matched room trial challenge
    // Keep Act 1 Layer 0 completely calm (no countdown trial during onboarding) and avoid timed speed trials on Layer 1.
    this.totalWaves = 3;
    this.waveIndex = 1;
    const speedTarget = this.act <= 1 ? 36 : this.act === 2 ? 44 : 52;
    if (this.act === 1 && this.layer === 0) {
      this.roomTrialState = null;
    } else if (this.roomTheme === 'trial') {
      this.roomTrialState = {
        kind: 'combo',
        target: 24,
        label: '精英试炼：达成 24 连击',
        rewardCrystals: 35,
        rewardGold: 160,
        completed: false,
        failed: false,
        rewarded: false,
      };
    } else if (!(this.act === 1 && this.layer <= 1) && (this.roomTheme === 'blitz' || this.rng() < 0.5)) {
      this.roomTrialState = {
        kind: 'speed',
        target: speedTarget,
        label: `极速试炼：${speedTarget}s 内肃清`,
        rewardCrystals: 25,
        rewardGold: 120,
        completed: false,
        failed: false,
        rewarded: false,
      };
    } else {
      this.roomTrialState = {
        kind: 'combo',
        target: 22,
        label: '连击试炼：达成 22 连击',
        rewardCrystals: 25,
        rewardGold: 120,
        completed: false,
        failed: false,
        rewarded: false,
      };
    }
    this.spawnCombatWave(1);
  }

  /** Boss Rush finale boss: each of the pair is a little less durable than solo. */
  private spawnPairBoss(id: 'boss_tau' | 'boss_abyss_lord'): Actor {
    const midY = (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5;
    const x = id === 'boss_tau' ? 1040 : Math.min(this.roomWidth - 160, Math.max(this.player.x + 420, 1440));
    const boss = this.spawnEnemy(id, x, id === 'boss_tau' ? midY - 40 : midY + 40);
    boss.maxHp = Math.round(boss.maxHp * PAIR_BOSS_HP_MULT);
    boss.hp = boss.maxHp;
    return boss;
  }

  /** Brings in the second Boss Rush finale boss when its cue is met. */
  private updatePairBossArrival(): void {
    if (!this.pairLordPending) return;
    let tau: Actor | undefined;
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].enemyId === 'boss_tau') {
        tau = this.enemies[i];
        break;
      }
    }
    const worn = !tau || tau.hp <= 0 || tau.hp / tau.maxHp <= PAIR_LORD_JOIN_HP;
    if (!worn && this.runTime < PAIR_LORD_JOIN_SECONDS) return;
    this.pairLordPending = false;
    this.spawnPairBoss('boss_abyss_lord');
    this.announceWave('深渊魔君·阿撒托斯 加入战场!', 2.2);
    this.shakeTimer = Math.max(this.shakeTimer, 0.35);
  }

  private spawnCombatWave(wave: number): void {
    const isEndless = this.roomMode === 'endless_abyss';
    const plans = composeWaveSpawns({
      act: this.act,
      wave,
      isEndless,
      endlessDepth: this.endlessDepth,
      playerX: this.player.x,
      flowRating: this.directorState.flowRating,
      rng: this.rng,
    });

    for (const plan of plans) {
      if (wave === 1) this.spawnEnemy(plan.enemyId, plan.x, plan.y);
      else this.spawnWaveEnemy(plan.enemyId, plan.x, plan.y);
    }

    // Endless Mutator: Extra Elites Vanguard adds 1 elite per wave
    if (isEndless && this.mutatorMods.extraElites) {
      const extraX = clamp(this.player.x + 380, ROOM_LEFT_PAD + 140, this.roomWidth - ROOM_RIGHT_PAD - 140);
      const extraY = FLOOR_MIN_Y + 42 + this.rng() * Math.max(20, FLOOR_MAX_Y - FLOOR_MIN_Y - 84);
      const extra = wave === 1 ? this.spawnEnemy('elite_lugaru', extraX, extraY) : this.spawnWaveEnemy('elite_lugaru', extraX, extraY);
      extra.isElite = true;
    }

    // Blitz room theme: guarantee a Treasure Goblin rush in Wave 2
    if (!isEndless && wave === 2 && this.roomTheme === 'blitz') {
      this.spawnWaveEnemy(
        'treasure_goblin',
        clamp(this.player.x + 360, ROOM_LEFT_PAD + 160, this.roomWidth - ROOM_RIGHT_PAD - 160),
        (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5,
      );
    }

    const themeNames: Record<typeof this.roomTheme, string> = {
      explosive: '爆破阵地',
      frost: '冰晶祭坛',
      blitz: '疾风突袭',
      trial: '精英试炼',
    };
    if (wave === 1) {
      this.announceWave(
        isEndless
          ? `无尽 ${this.endlessDepth} 层 · 第 1 / 3 波`
          : `第 1 / 3 波 · ${themeNames[this.roomTheme]}`,
        1.8,
      );
    } else if (wave === 2) {
      this.announceWave(
        !isEndless && this.roomTheme === 'blitz'
          ? '第 2 / 3 波 · 金匣窃贼突袭现身!'
          : '第 2 / 3 波 · 侧翼增援来袭!',
        2.1,
      );
    } else {
      this.announceWave('终极第 3 / 3 波 · 精英强敌降临!', 2.3);
    }
  }

  public spawnProp(kind: DestructibleProp['kind'], x: number, y: number): DestructibleProp {
    const meta: Record<
      DestructibleProp['kind'],
      { name: string; width: number; depth: number; hp: number; spriteKey: string }
    > = {
      crate: { name: '木箱', width: 56, depth: 38, hp: 40, spriteKey: 'prop-crate' },
      barrel: { name: '补给桶', width: 56, depth: 38, hp: 40, spriteKey: 'prop-barrel' },
      abyss_pillar: {
        name: '深渊狂宴柱',
        width: 96,
        depth: 52,
        hp: 320,
        spriteKey: 'prop-abyss-pillar',
      },
      explosive_barrel: {
        name: '烈焰炸药桶',
        width: 58,
        depth: 40,
        hp: 35,
        spriteKey: 'prop-barrel',
      },
      frost_crystal: {
        name: '霜晶共鸣柱',
        width: 64,
        depth: 42,
        hp: 45,
        spriteKey: 'prop-abyss-pillar',
      },
      boss_pylon: {
        name: '虚空充能柱',
        width: 74,
        depth: 46,
        hp: Math.round(280 + this.act * 140),
        spriteKey: 'prop-abyss-pillar',
      },
      mystery_chest: {
        name: '封印秘宝箱',
        width: 64,
        depth: 44,
        hp: 50,
        spriteKey: 'loot-equip',
      },
      barricade: {
        name: '钢铁拒马',
        width: 96,
        depth: 64,
        hp: 420,
        spriteKey: '',
      },
    };
    const cfg = meta[kind];
    const prop: DestructibleProp = {
      id: this.allocId(),
      kind,
      name: cfg.name,
      x: clamp(x, ROOM_LEFT_PAD + 40, this.roomWidth - ROOM_RIGHT_PAD - 40),
      y: clamp(y, FLOOR_MIN_Y + 12, FLOOR_MAX_Y - 12),
      width: cfg.width,
      depth: cfg.depth,
      hp: cfg.hp,
      maxHp: cfg.hp,
      spriteKey: cfg.spriteKey,
      flashTimer: 0,
    };
    this.props.push(prop);
    return prop;
  }

  public spawnEnemy(enemyId: EnemyId, x: number, y: number): Actor {
    const def = getEnemyDef(enemyId);
    const diff = DIFFICULTIES[this.difficultyId] ?? DIFFICULTIES.normal;

    const curve = getActDifficultyCurve(this.act, this.layer, this.roomMode, enemyId);
    const endlessHpScale =
      this.endlessDepth > 0
        ? 1 + this.endlessDepth * EXTRACT_CONFIG.endlessHpScalePerDepth
        : 1;
    const endlessAtkScale =
      this.endlessDepth > 0
        ? 1 + this.endlessDepth * EXTRACT_CONFIG.endlessAtkScalePerDepth
        : 1;

    const isDummy = enemyId === 'training_dummy';
    const maxHp = isDummy
      ? def.maxHp
      : Math.max(
          40,
          Math.round(
            def.maxHp *
              diff.hpMult *
              curve.hpScale *
              endlessHpScale *
              this.directorState.hpMult *
              this.timeTrialHpMult *
              this.mutatorMods.enemyHpMult *
              (this.modifier?.enemyHpMult ?? 1),
          ),
        );
    const atk = isDummy
      ? 0
      : Math.max(
          5,
          Math.round(
            def.atk *
              diff.atkMult *
              curve.atkScale *
              endlessAtkScale *
              this.directorState.atkMult *
              this.enemyAtkMultOverride *
              this.mutatorMods.enemyAtkMult *
              (this.modifier?.enemyAtkMult ?? 1),
          ),
        );

    const bossVariant: Actor['bossVariant'] =
      enemyId === 'boss_abyss_lord'
        ? this.endlessDepth > 0 || this.act >= 5
          ? 'finale'
          : 'projection'
        : undefined;
    const displayName =
      enemyId === 'boss_abyss_lord'
        ? this.act === 4 && this.endlessDepth === 0
          ? getActDirectorSpec(4).bossName
          : BOSS_VARIANT_META[bossVariant ?? 'finale'].name
        : def.name;
    const initToughness =
      def.toughnessMax !== undefined
        ? def.toughnessMax
        : def.isBoss
          ? 180 + this.act * 55
          : def.isElite && !def.isTreasure
            ? 100
            : enemyId === 'shield_warden'
              ? 80
              : enemyId === 'abyss_caller'
                ? 65
                : enemyId === 'treasure_goblin'
                  ? 70
                  : undefined;

    const enemy: Actor = {
      id: this.allocId(),
      isPlayer: false,
      enemyId,
      name: displayName,
      isBoss: def.isBoss,
      isElite: def.isElite,
      isTreasure: def.isTreasure,
      hpBars: def.hpBars,
      x: clamp(x, ROOM_LEFT_PAD + 50, this.roomWidth - ROOM_RIGHT_PAD - 50),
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
      toughness: initToughness,
      toughnessMax: initToughness,
      staggerBreakTimer: initToughness !== undefined ? 0 : undefined,
      freezeResistStacks: def.isBoss ? 0 : undefined,
      bossVariant,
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
    this.mods.lifestealPct = Math.min(GLOBAL_LIFESTEAL_CAP, Math.max(0, this.mods.lifestealPct));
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

  public triggerSkill(slotIndex: number, aimFacing?: 1 | -1): boolean {
    if (this.player.state === 'dead' || this.player.hp <= 0) return false;

    const classDef = getClassDef(this.classId);
    const slot = classDef.skills[slotIndex];
    if (!slot) return false;

    const cdLeft = this.player.skillCooldowns[slot.moveId] ?? 0;
    if (cdLeft > 0) {
      this.callbacks.onSkillRejected?.(slot.key, 'cd');
      return false;
    }

    if (slot.requiresAwakening && this.player.awakeningCharge < 100) {
      this.callbacks.onSkillRejected?.(slot.key, 'awakening');
      this.callbacks.onToast('觉醒能量尚未蓄满 (需 100%)', 'warn');
      return false;
    }

    if (this.player.mp < slot.mp) {
      this.callbacks.onSkillRejected?.(slot.key, 'mp');
      this.callbacks.onToast('魔力不足!', 'warn');
      return false;
    }

    const currMove = getAnyMoveDef(this.player.moveId);
    const inLockedSkillWindow =
      this.player.state === 'skill' &&
      currMove !== null &&
      currMove !== undefined &&
      (currMove.kind === 'awakening' ||
        (!slot.requiresAwakening &&
          currMove.cancelAfter !== undefined &&
          this.player.moveTimer < currMove.cancelAfter));
    const blockedByState =
      this.player.freezeTimer > 0 ||
      this.player.state === 'knockdown' ||
      inLockedSkillWindow;
    if (blockedByState) {
      if (this.player.freezeTimer <= 0) {
        this.skillBufferSlot = slotIndex;
        this.skillBufferAim = aimFacing;
        this.skillBufferTimer = 0.24;
      }
      return false;
    }

    // Allow canceling hitstop/hitstun/normal/walk/idle/dash/combo into skills cleanly
    const move = getAnyMoveDef(slot.moveId);
    if (!move) return false;

    this.hitstopTimer = 0;
    this.player.hitstunTimer = 0;
    this.skillBufferSlot = null;
    this.skillBufferTimer = 0;
    this.airSlamActive = false;

    // Facing lock at cast start: explicit aimDir > held horizontal input > soft-face nearest enemy (<=260px)
    if (aimFacing === 1 || aimFacing === -1) {
      this.player.facing = aimFacing;
    } else {
      const heldX =
        this.prevInput.moveX !== undefined && Number.isFinite(this.prevInput.moveX)
          ? this.prevInput.moveX
          : (this.prevInput.right ? 1 : 0) - (this.prevInput.left ? 1 : 0);
      if (Math.abs(heldX) > 0.15) {
        this.player.facing = heldX > 0 ? 1 : -1;
      } else {
        let bestDist = 260;
        let bestDx = 0;
        for (let i = 0; i < this.enemies.length; i++) {
          const e = this.enemies[i];
          if (e.state === 'dead' || e.hp <= 0) continue;
          const dx = e.x - this.player.x;
          const d = Math.hypot(dx, (e.y - this.player.y) * 1.4);
          if (d < bestDist && Math.abs(dx) > 8) {
            bestDist = d;
            bestDx = dx;
          }
        }
        if (bestDx !== 0) {
          this.player.facing = bestDx > 0 ? 1 : -1;
        }
      }
    }

    const chainCancelled =
      this.player.state === 'attack' ||
      (this.player.comboWindowTimer > 0 && this.player.comboStep > 0);
    if (chainCancelled) {
      this.activeChainCancelMult = 1.15;
      this.stylePoints += 3;
      this.comboRank = computeComboRank(this.stylePoints);
      this.emitText(
        this.player.x,
        this.player.y,
        this.player.z + this.player.height + 24,
        '连携技! +15%',
        '#ffd56b',
        false,
      );
      this.emitAfterimage(this.player, classDef.accent);
      this.playSfxCue('chain_cancel', {
        pitchMult: 1 + Math.min(0.22, this.comboCount * 0.008),
      });
    } else {
      this.activeChainCancelMult = 1;
    }

    this.player.mp -= slot.mp;
    if (this.mods.mpRefundOnSkillPct > 0 && slot.mp > 0) {
      const refund = Math.round(slot.mp * this.mods.mpRefundOnSkillPct);
      this.player.mp = Math.min(this.player.maxMp, this.player.mp + refund);
    }

    const cdrScale = clamp(1 - this.mods.cdrPct, 0.35, 1.5);
    let aspectCdMult = 1;
    if (this.aspectId === 'bsk_mobile_vortex' && slot.moveId === 'bsk_skill2') aspectCdMult = 0.75;
    else if (this.aspectId === 'bm_double_iaido' && slot.moveId === 'bm_skill2') aspectCdMult = 0.8;
    else if (this.aspectId === 'wd_glacial_lance' && slot.moveId === 'wd_skill3') aspectCdMult = 0.78;
    this.player.skillCooldowns[slot.moveId] = Math.round(slot.cd * cdrScale * aspectCdMult * 100) / 100;

    if (slot.requiresAwakening) {
      this.player.awakeningCharge = 0;
      this.awakeningCutInTimer = 1.05;
      this.awakeningCutInMoveName = slot.name;
      this.callbacks.onAwakeningCutIn?.(this.classId, slot.name);
      this.audio?.duck(1.0, 0.25);
    } else if (this.player.z > 6) {
      this.player.vz = Math.max(this.player.vz, 160);
    }

    const elHint = slot.elementHint ?? move.element;
    const ringColor =
      elHint === 'blood'
        ? '#ff3b56'
        : elHint === 'thunder'
          ? '#4fd2ff'
          : elHint === 'frost'
            ? '#8ce9ff'
            : elHint === 'void'
              ? '#b46bff'
              : classDef.accent;
    this.emitVfx({
      kind: 'cast_ring',
      x: this.player.x,
      y: this.player.y,
      z: 2,
      facing: this.player.facing,
      radius: slot.requiresAwakening ? 105 : 78,
      color: ringColor,
      duration: 0.42,
    });
    if (!slot.requiresAwakening) {
      this.emitText(
        this.player.x,
        this.player.y,
        this.player.z + this.player.height + (chainCancelled ? 44 : 26),
        `「${slot.shortName ?? slot.name}」`,
        ringColor,
        false,
      );
    }
    if (!slot.requiresAwakening && move.activeStart >= 0.14) {
      this.audio?.playSfx('skill_charge');
    }
    this.callbacks.onHaptic?.(slot.requiresAwakening ? [20, 28, 42] : 16);
    this.callbacks.onSkillCast?.(slot.key);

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
          this.roomWidth - ROOM_RIGHT_PAD - 60,
        ),
        this.player.y,
        Math.max(220, this.mods.voidPullRadius),
        2.6,
        this.player.atk * (0.75 + this.mods.voidRiftDpsMult),
      );
    }

    return true;
  }

  public step(rawDt: number, input: InputState, p2Input?: InputState): void {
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
    this.stepInner(dt, input, p2Input);
    const lost = hpBefore - this.player.hp;
    if (lost > 0) {
      const heavy = lost >= this.player.maxHp * 0.08 || this.player.hp < this.player.maxHp * 0.3;
      this.hurtFlashTimer = Math.max(this.hurtFlashTimer, heavy ? 0.32 : 0.2);
      // Taking damage drops Style Rank & Fever, making clean dodging & rhythm high-stakes!
      this.stylePoints = Math.max(0, this.stylePoints * (heavy ? 0.55 : 0.72));
      this.comboRank = computeComboRank(this.stylePoints);
      this.lastFeverTier = getComboFeverBonus(this.comboRank).tier;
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

  private stepInner(dt: number, input: InputState, p2Input?: InputState): void {

    this.simTime += dt;
    if (!this.roomCleared && !this.gameOverTriggered) {
      this.runTime += dt;
    }

    this.audio?.update(dt);

    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    if (this.hitSfxCooldown > 0) this.hitSfxCooldown = Math.max(0, this.hitSfxCooldown - dt);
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
    if (this.multiKillTimer > 0) {
      this.multiKillTimer = Math.max(0, this.multiKillTimer - dt);
      if (this.multiKillTimer === 0) this.multiKillCount = 0;
    }
    if (this.multiKillBannerTimer > 0) {
      this.multiKillBannerTimer = Math.max(0, this.multiKillBannerTimer - dt);
      if (this.multiKillBannerTimer === 0) this.multiKillBannerLabel = '';
    }
    if (this.coinChainTimer > 0) {
      this.coinChainTimer = Math.max(0, this.coinChainTimer - dt);
      if (this.coinChainTimer === 0) this.coinChainCount = 0;
    }

    // Combo decay
    if (this.comboCount > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboCount = 0;
        this.stylePoints = Math.max(0, this.stylePoints * 0.5);
        this.comboRank = computeComboRank(this.stylePoints);
        this.lastFeverTier = getComboFeverBonus(this.comboRank).tier;
      }
    }

    if (this.attackBufferTimer > 0) {
      this.attackBufferTimer = Math.max(0, this.attackBufferTimer - dt);
    }
    if (this.skillBufferTimer > 0) {
      this.skillBufferTimer = Math.max(0, this.skillBufferTimer - dt);
      if (this.skillBufferTimer === 0) this.skillBufferSlot = null;
    }
    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    }
    if (this.dashBufferTimer > 0) {
      this.dashBufferTimer = Math.max(0, this.dashBufferTimer - dt);
    }

    // Hitstop pauses gameplay kinematics briefly while decaying timers
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      if (input.attack && !this.prevInput.attack) this.attackBufferTimer = 0.18;
      if (input.jump && !this.prevInput.jump) this.jumpBufferTimer = 0.2;
      if (input.dash && !this.prevInput.dash) this.dashBufferTimer = 0.16;
      this.updateTransientVisuals(dt);
      this.copyInputToPrev(input);
      return;
    }

    const combatCtx = this.buildCombatContext();

    // Update Player & optional 2P Co-op Partner
    this.updatePlayer(dt, input, combatCtx);
    if (this.coopPartner) {
      this.updateCoopPartner(dt, p2Input, combatCtx);
    }

    // Update Enemies AI & Kinematics (refresh live director pacing twice a second)
    if (Math.floor(this.simTime * 2) !== Math.floor((this.simTime - dt) * 2)) {
      this.directorState = computeDirectorState({
        act: this.act,
        layer: this.layer,
        waveIndex: this.waveIndex,
        difficultyId: this.difficultyId,
        roomMode: this.roomMode,
        hpRatio: this.player.hp / Math.max(1, this.player.maxHp),
        potionsHp: this.potions.hp,
        maxCombo: this.maxCombo,
        runFlowRating: this.runFlowRating,
      });
    }
    const diff = DIFFICULTIES[this.difficultyId] ?? DIFFICULTIES.normal;
    const aiCtx = this.getAiContext(
      diff.aggroMult * this.directorState.aggroScale,
      this.directorState.maxAttackTokens,
    );
    updateEnemiesAi(aiCtx, dt);
    this.updateContraAndFortressAi(dt);

    // Keep reusable combatCtx actors synced if boss phase spawned adds
    const expectedActorCount = this.enemies.length + 1 + (this.coopPartner ? 1 : 0);
    if (this.allActorsBuf.length !== expectedActorCount) {
      this.syncAllActorsBuf();
    }

    // Step player status + sprite, then all enemies without allocating a merged array
    tickActorStatuses(combatCtx, this.player, this.player, dt);
    this.updateActorSpriteKey(this.player);
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      this.stepActorMotionAndMove(enemy, dt, combatCtx);
      tickActorStatuses(combatCtx, enemy, this.player, dt);
      this.updateActorSpriteKey(enemy);
    }

    // Update Telegraphs, Void Rifts, Thunder Clones, Aspect Aftershocks, Projectiles, Props, Boss Pylons, Loots
    this.updateTelegraphs(dt, combatCtx);
    this.updatePendingBlasts(dt);
    this.updateThunderClones(dt, combatCtx);
    this.updatePendingAftershocks(dt, combatCtx);
    tickVoidRifts(combatCtx, this.player, dt);
    this.updateProjectiles(dt, combatCtx);
    this.updateProps(dt);
    this.updateBossPylons(dt);
    this.updateLoots(dt);
    if (this.roomHazards.length > 0) {
      this.updateRoomHazards(dt, combatCtx);
    }
    if (this.activeMutators.length > 0) {
      this.updateEndlessMutators(dt);
    }
    if (this.roomMode === 'contra_assault') {
      this.updateContraStage(dt, combatCtx);
    }
    if (this.roomMode === 'training') {
      if (this.player.hp < this.player.maxHp) {
        this.player.hp = this.player.maxHp;
      }
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (e.enemyId === 'training_dummy') {
          stepTrainingDummy(
            e,
            this.simTime,
            dt,
            this.trainingDummyMoving,
            this.trainingTracker.getLastHitTime(),
          );
        }
      }
    }
    const awkReadyNow = this.player.awakeningCharge >= 100 && this.player.state !== 'dead';
    if (awkReadyNow && !this.prevAwakeningReady) {
      this.playSfxCue('awakening_ready');
    }
    this.prevAwakeningReady = awkReadyNow;
    this.updateRoomTrial();
    if (
      this.roomMode === 'hero_trial' &&
      this.heroTrialTimeLimitSec > 0 &&
      this.runTime > this.heroTrialTimeLimitSec &&
      !this.roomCleared &&
      !this.gameOverTriggered
    ) {
      this.gameOverTriggered = true;
      this.callbacks.onGameOver('试炼超时，未能在规定时间内肃清战场！');
    }
    this.updateTransientVisuals(dt);

    // Smooth camera tracking (supports Iron Assault 5400px scrolling + ambush/boss arena locks)
    const maxCamX = Math.max(0, this.roomWidth - STAGE_W);
    if (this.roomMode === 'contra_assault') {
      const desiredCamX =
        this.contraCameraLockX !== null
          ? clamp(this.contraCameraLockX, 0, maxCamX)
          : clamp(this.player.x - STAGE_W * 0.36, 0, maxCamX);
      this.cameraX += (desiredCamX - this.cameraX) * Math.min(1, dt * 7.5);
      if (this.contraCameraLockX !== null) {
        const minPlayX = Math.max(ROOM_LEFT_PAD, this.cameraX + 42);
        const maxPlayX = Math.min(this.roomWidth - ROOM_RIGHT_PAD, this.cameraX + STAGE_W - 42);
        this.player.x = clamp(this.player.x, minPlayX, maxPlayX);
      }
    } else {
      const targetCamX = clamp(this.player.x - STAGE_W * 0.42, 0, maxCamX);
      this.cameraX += (targetCamX - this.cameraX) * Math.min(1, dt * 8);
    }

    // Check player death -> Iron Assault Respawn or GameOver
    if (this.player.hp <= 0 && !this.gameOverTriggered) {
      if (this.roomMode === 'contra_assault' && this.contraLives > 1) {
        this.contraLives -= 1;
        this.contraWeapon = null;
        this.contraWeaponLevel = 1;
        this.contraBarrierTimer = 0;
        const p = this.player;
        p.hp = p.maxHp;
        p.mp = p.maxMp;
        p.state = 'jump';
        p.moveId = null;
        p.moveTimer = 0;
        p.superArmor = false;
        p.hitstunTimer = 0;
        p.freezeTimer = 0;
        p.bleedTimer = 0;
        p.x = clamp(p.x, this.cameraX + 90, this.cameraX + STAGE_W - 90);
        p.z = 240;
        p.vz = 0;
        p.vx = 0;
        p.vy = 0;
        p.invulnTimer = 2.6;
        this.emitVfx({
          kind: 'cast_ring',
          x: p.x,
          y: p.y,
          z: 4,
          radius: 96,
          color: '#ffd24c',
          duration: 0.48,
        });
        this.emitText(p.x, p.y, 175, `❤️ 剩余生命 ×${this.contraLives}`, '#ffd24c', true);
        this.callbacks.onToast(`重新空降战场！剩余生命 ×${this.contraLives}（2.6秒无敌保护）`, 'warn');
        this.audio?.playSfx('coin_pickup');
      } else {
        this.player.state = 'dead';
        this.gameOverTriggered = true;
        this.callbacks.onGameOver(
          this.roomMode === 'contra_assault'
            ? '生命耗尽，突袭行动失败！'
            : '你在深渊交锋中倒下了',
        );
      }
    }

    // Check room clear condition
    this.checkRoomClear(dt);

    this.copyInputToPrev(input);
  }

  private updatePlayer(dt: number, input: InputState, combatCtx: CombatContext): void {
    const p = this.player;
    const classDef = getClassDef(this.classId);

    // Passive MP regeneration, dodge timers & cooldowns
    if (p.state !== 'dead') {
      p.mp = Math.min(p.maxMp, p.mp + this.mods.mpRegenPerSec * dt);
      if ((p.dodgeCooldown ?? 0) > 0) {
        p.dodgeCooldown = Math.max(0, (p.dodgeCooldown ?? 0) - dt);
      }
      if ((p.perfectDodgeBuffTimer ?? 0) > 0) {
        p.perfectDodgeBuffTimer = Math.max(0, (p.perfectDodgeBuffTimer ?? 0) - dt);
      }
      const feverCdRate = 1 + getComboFeverBonus(this.comboRank).cdrSpeedPct;
      let anySkillReady = false;
      for (const key of Object.keys(p.skillCooldowns)) {
        const prevCd = p.skillCooldowns[key];
        const next = prevCd - dt * feverCdRate;
        if (next <= 0) {
          delete p.skillCooldowns[key];
          if (prevCd > 0) anySkillReady = true;
        } else {
          p.skillCooldowns[key] = next;
        }
      }
      if (anySkillReady) {
        this.playSfxCue('skill_ready');
      }
      if (p.comboWindowTimer > 0) {
        p.comboWindowTimer = Math.max(0, p.comboWindowTimer - dt);
        if (p.comboWindowTimer === 0) p.comboStep = 0;
      }
    }

    const attackPressed = input.attack && !this.prevInput.attack;
    const jumpPressed = input.jump && !this.prevInput.jump;
    const dashPressed = input.dash && !this.prevInput.dash;
    const airSlamPressed = Boolean(input.airSlam && !this.prevInput.airSlam);
    const swapWeaponPressed = Boolean(input.swapWeapon && !this.prevInput.swapWeapon);
    const novaBombPressed = Boolean(input.novaBomb && !this.prevInput.novaBomb);
    const leftPressed = input.left && !this.prevInput.left;
    const rightPressed = input.right && !this.prevInput.right;

    if (this.contraDropThroughTimer > 0) {
      this.contraDropThroughTimer = Math.max(0, this.contraDropThroughTimer - dt);
    }
    if (this.roomMode === 'contra_assault') {
      if (swapWeaponPressed) this.swapContraWeapon();
      if (novaBombPressed) this.triggerNovaBomb();
    }

    const supportZ = this.roomMode === 'contra_assault' ? this.getSupportingPlatformZ(p) : 0;
    const isGrounded = p.z <= supportZ + 3;

    if (this.roomMode === 'contra_assault') {
      const rawMoveX =
        input.moveX !== undefined && Number.isFinite(input.moveX) ? clamp(input.moveX, -1, 1) : 0;
      const rawMoveY =
        input.moveY !== undefined && Number.isFinite(input.moveY) ? clamp(input.moveY, -1, 1) : 0;
      const hasAnalog =
        (input.moveX !== undefined || input.moveY !== undefined) &&
        (Math.abs(rawMoveX) > 0.05 || Math.abs(rawMoveY) > 0.05);
      const analogCrouch = hasAnalog && Math.abs(rawMoveX) < 0.42 && rawMoveY >= 0.52;
      const digitalCrouch = !hasAnalog && input.down && !input.left && !input.right;
      const wantsCrouch =
        isGrounded &&
        p.state !== 'dead' &&
        p.state !== 'dash' &&
        (Boolean(input.crouch) || analogCrouch || digitalCrouch);
      this.contraCrouching = wantsCrouch;
      // 8-way tactical aim angle for Iron Assault (wide analog cones so touch/stick aiming stays rock-solid)
      if (hasAnalog) {
        if (Math.abs(rawMoveX) < 0.42 && rawMoveY <= -0.52) {
          this.contraAimAngleDeg = -90;
        } else if (Math.abs(rawMoveX) >= 0.42 && rawMoveY <= -0.35) {
          this.contraAimAngleDeg = -45;
        } else if (Math.abs(rawMoveX) >= 0.42 && rawMoveY >= 0.35) {
          this.contraAimAngleDeg = 45;
        } else if (!isGrounded && Math.abs(rawMoveX) < 0.42 && rawMoveY >= 0.52) {
          this.contraAimAngleDeg = 90;
        } else {
          this.contraAimAngleDeg = 0;
        }
      } else if (input.up && !input.left && !input.right) {
        this.contraAimAngleDeg = -90;
      } else if (input.up && (input.left || input.right)) {
        this.contraAimAngleDeg = -45;
      } else if (input.down && !isGrounded && (input.left || input.right)) {
        this.contraAimAngleDeg = 45;
      } else if (input.down && !isGrounded) {
        this.contraAimAngleDeg = 90;
      } else {
        this.contraAimAngleDeg = 0;
      }
    } else {
      this.contraCrouching = false;
      this.contraAimAngleDeg = 0;
    }
    p.crouching = this.contraCrouching;
    p.aimAngle = (this.contraAimAngleDeg * Math.PI) / 180;

    let rawX =
      input.moveX !== undefined && Number.isFinite(input.moveX)
        ? clamp(input.moveX, -1, 1)
        : (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let rawY =
      input.moveY !== undefined && Number.isFinite(input.moveY)
        ? clamp(input.moveY, -1, 1)
        : (input.down ? 1 : 0) - (input.up ? 1 : 0);
    // Normalize diagonal keyboard vector so diagonal speed matches cardinal/analog envelope (no 1.414x spike)
    const rawMag = Math.hypot(rawX, rawY);
    if (rawMag > 1) {
      rawX /= rawMag;
      rawY /= rawMag;
    }
    const dirX = Math.abs(rawX) > 0.08 ? Math.sign(rawX) : 0;
    const dirY = Math.abs(rawY) > 0.08 ? Math.sign(rawY) : 0;

    if (isGrounded) {
      this.coyoteTimer = 0.09;
    } else if (this.coyoteTimer > 0) {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    if (attackPressed) this.attackBufferTimer = 0.18;
    if (jumpPressed) this.jumpBufferTimer = 0.2;

    // Double-tap left/right triggers sprint (never blocked by dodgeCooldown);
    // explicit Shift / Right-click / Touch Dodge triggers omnidirectional invulnerable dodge.
    let doubleTapSprint = false;
    if (leftPressed) {
      if (this.dashTapTimer > 0 && this.lastDirTap === -1) {
        doubleTapSprint = true;
      }
      this.lastDirTap = -1;
      this.dashTapTimer = 0.25;
    } else if (rightPressed) {
      if (this.dashTapTimer > 0 && this.lastDirTap === 1) {
        doubleTapSprint = true;
      }
      this.lastDirTap = 1;
      this.dashTapTimer = 0.25;
    }
    if (doubleTapSprint) {
      this.dashKeyBuffer = true;
    }
    if (dashPressed) {
      this.dashBufferTimer = 0.16;
    }

    const canAct =
      p.state !== 'dead' &&
      p.freezeTimer <= 0 &&
      p.hitstunTimer <= 0 &&
      p.state !== 'hitstun' &&
      p.state !== 'knockdown';

    if (canAct && this.skillBufferSlot !== null && this.skillBufferTimer > 0) {
      const slot = this.skillBufferSlot;
      const aim = this.skillBufferAim;
      const bufferedDef = classDef.skills[slot];
      const curMove = getAnyMoveDef(p.moveId);
      const lockedInSkill =
        p.state === 'skill' &&
        curMove !== null &&
        curMove !== undefined &&
        (curMove.kind === 'awakening' ||
          (!bufferedDef?.requiresAwakening &&
            curMove.cancelAfter !== undefined &&
            p.moveTimer < curMove.cancelAfter));
      if (!lockedInSkill) {
        this.skillBufferSlot = null;
        this.skillBufferTimer = 0;
        this.triggerSkill(slot, aim);
      }
    }

    if (canAct) {
      let dodgedThisTick = false;
      // Check move cancel window
      let inMove = p.state === 'attack' || p.state === 'skill';
      if (inMove && p.moveId) {
        const currMove = getAnyMoveDef(p.moveId);
        const feverAtkSpd = getComboFeverBonus(this.comboRank).atkSpeedPct;
        const killHasteSpd = getKillHasteAtkSpeedBonus(p, this.mods);
        const atkSpeedScale = 1 + clamp(this.mods.atkSpeedPct + feverAtkSpd + killHasteSpd, 0, 1.35);
        const scaledCancel = currMove?.cancelAfter
          ? currMove.cancelAfter / atkSpeedScale
          : undefined;

        // Air dive slam shortcut during airborne move
        if (
          p.z > 14 &&
          !this.airSlamActive &&
          (airSlamPressed || (currMove?.kind === 'air' && scaledCancel !== undefined && p.moveTimer >= scaledCancel && this.attackBufferTimer > 0 && (rawY > 0.35 || this.airComboCount >= 2)))
        ) {
          this.attackBufferTimer = 0;
          inMove = false;
          this.startAirDiveSlam();
        } else if (
          // Unified omnidirectional invulnerable dodge cancel out of normal attack anytime,
          // or post-cancelAfter out of regular skills (gated by 0.62s dodgeCooldown).
          this.dashBufferTimer > 0 &&
          (p.dodgeCooldown ?? 0) <= 0 &&
          currMove &&
          currMove.kind !== 'awakening' &&
          currMove.kind !== 'evade' &&
          (currMove.kind === 'normal' || (scaledCancel !== undefined && p.moveTimer >= scaledCancel))
        ) {
          if (this.executePlayerDodge(dirX, dirY, rawX, rawY, combatCtx)) {
            dodgedThisTick = true;
          }
          inMove = p.state === 'attack' || p.state === 'skill';
        } else if (
          // Jump cancel out of finishers / launchers
          this.jumpBufferTimer > 0 &&
          p.z <= 4 &&
          currMove &&
          (currMove.kind === 'normal' || currMove.launchZ >= 240) &&
          scaledCancel !== undefined &&
          p.moveTimer >= scaledCancel
        ) {
          this.jumpBufferTimer = 0;
          this.coyoteTimer = 0;
          p.moveId = null;
          p.superArmor = false;
          this.activeChainCancelMult = 1;
          p.vz = classDef.jumpVz * 1.04;
          p.state = 'jump';
          p.jumpTakeoffTimer = 0.14;
          this.emitJumpDust(p);
          inMove = false;
        } else {
          if (
            currMove &&
            currMove.kind === 'normal' &&
            scaledCancel !== undefined &&
            p.moveTimer >= scaledCancel &&
            (attackPressed || this.attackBufferTimer > 0 || input.attack)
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
            this.attackBufferTimer = 0;
            inMove = false;
            p.moveId = null;
            this.startComboAttack(rawX);
          } else if (
            p.z > 6 &&
            currMove &&
            currMove.kind === 'air' &&
            !this.airSlamActive &&
            scaledCancel !== undefined &&
            p.moveTimer >= scaledCancel &&
            this.attackBufferTimer > 0 &&
            this.airComboCount < 2
          ) {
            this.attackBufferTimer = 0;
            inMove = false;
            p.moveId = null;
            this.startAirAttack(dirX);
          } else if (
            // Clean post-skill tail recovery cancel into movement (never truncates active frames)
            currMove &&
            currMove.kind === 'skill' &&
            (dirX !== 0 || dirY !== 0) &&
            p.moveTimer >= currMove.activeEnd &&
            p.moveTimer >=
              Math.max(
                scaledCancel ?? currMove.activeEnd,
                currMove.duration * 0.82,
              )
          ) {
            p.moveId = null;
            p.moveTimer = 0;
            p.superArmor = false;
            this.activeChainCancelMult = 1;
            p.state = p.z > 2 ? 'jump' : 'walk';
            inMove = false;
          }
        }
      }

      if (!inMove && !dodgedThisTick && p.state !== 'attack' && p.state !== 'skill') {
        // Air Dive Slam trigger during free-fall or jump
        if (
          p.z > 14 &&
          !this.airSlamActive &&
          (airSlamPressed || ((attackPressed || this.attackBufferTimer > 0) && (rawY > 0.35 || this.airComboCount >= 2)))
        ) {
          this.attackBufferTimer = 0;
          this.startAirDiveSlam();
        } else if ((dashPressed || this.dashBufferTimer > 0) && (p.dodgeCooldown ?? 0) <= 0) {
          this.executePlayerDodge(dirX, dirY, rawX, rawY, combatCtx);
        } else if ((attackPressed || this.attackBufferTimer > 0) && !this.airSlamActive) {
          this.attackBufferTimer = 0;
          if (p.z > 6) {
            this.startAirAttack(dirX);
          } else if (p.state === 'dash') {
            if (dirX !== 0) p.facing = dirX > 0 ? 1 : -1;
            const dashMove = getAnyMoveDef(classDef.dashMove);
            if (dashMove) this.startActorMove(p, dashMove);
          } else {
            this.startComboAttack(rawX);
          }
        } else if (input.attack && p.z <= 6 && p.state !== 'dash' && !this.airSlamActive) {
          this.startComboAttack(rawX);
        } else if (!this.airSlamActive) {
          // Jump (with input buffer + coyote window + Iron Assault 1-way platform drop-through)
          if (this.jumpBufferTimer > 0 && (isGrounded || this.coyoteTimer > 0)) {
            this.jumpBufferTimer = 0;
            this.coyoteTimer = 0;
            if (this.roomMode === 'contra_assault' && supportZ > 2 && input.down) {
              // Drop cleanly through 1-way catwalk platform
              this.contraDropThroughTimer = 0.24;
              this.contraCrouching = false;
              p.z = Math.max(0, p.z - 6);
              p.vz = -140;
              p.state = 'jump';
            } else {
              this.contraCrouching = false;
              p.vz = classDef.jumpVz;
              p.state = 'jump';
              p.jumpTakeoffTimer = 0.14;
              this.emitJumpDust(p);
            }
          }

          // Horizontal & Lane movement (supports continuous analog stick & outer-rim sprint)
          const feverMoveSpd = getComboFeverBonus(this.comboRank).moveSpeedPct;
          const speedMult = 1 + clamp(this.mods.moveSpeedPct + feverMoveSpd, -0.3, 1.15);
          if (dirX !== 0 && this.prevMoveDirX !== 0 && dirX === -this.prevMoveDirX && Math.abs(p.vx) > 220 && isGrounded) {
            this.emitVfx({
              kind: 'footstep',
              x: p.x,
              y: p.y,
              z: supportZ,
              color: 'rgba(235, 222, 198, 0.72)',
              duration: 0.25,
            });
            this.emitParticles(p.x, p.y, supportZ + 2, 'rgba(220, 206, 182, 0.78)', 4, 95, false);
          }
          this.prevMoveDirX = dirX;

          if (dirX !== 0) p.facing = dirX > 0 ? 1 : -1;

          const wantsDash =
            !this.contraCrouching &&
            (this.dashKeyBuffer || Boolean(input.sprint) || p.state === 'dash') &&
            Math.abs(rawX) > 0.15;
          const hasMoveInput = !this.contraCrouching && (dirX !== 0 || dirY !== 0);
          const targetVx = this.contraCrouching
            ? 0
            : wantsDash
              ? rawX * classDef.dashSpeed * speedMult
              : rawX * classDef.moveSpeedX * speedMult;
          const targetVy = this.contraCrouching ? 0 : rawY * classDef.moveSpeedY * speedMult;
          // Crisp ~60ms accel / ~70ms decel ramp so starting/stopping feels cohesive, never snappy or muddy
          const blendRate = !isGrounded ? 16 : hasMoveInput ? 24 : 22;
          const blend = Math.min(1, dt * blendRate);
          p.vx += (targetVx - p.vx) * blend;
          p.vy += (targetVy - p.vy) * blend;
          if (!hasMoveInput) {
            if (Math.abs(p.vx) < 8) p.vx = 0;
            if (Math.abs(p.vy) < 6) p.vy = 0;
          }
          this.dashKeyBuffer = false;
          if (wantsDash) {
            if (isGrounded) p.state = 'dash';
            if (Math.floor(this.simTime * 20) !== Math.floor((this.simTime - dt) * 20)) {
              const dashTint =
                this.cosmeticTrail && this.cosmeticTrail.id !== 'default'
                  ? this.cosmeticTrail.primaryColor
                  : classDef.accent;
              this.emitAfterimage(p, dashTint);
            }
          } else if (!isGrounded) {
            p.state = 'jump';
          } else {
            p.state = hasMoveInput && !this.contraCrouching ? 'walk' : 'idle';
          }
        } else {
          p.vz = Math.min(p.vz, -820);
        }
      }
    }

    this.stepActorMotionAndMove(p, dt, combatCtx);
  }

  /**
   * Checks whether an enemy melee windup/active hitbox, nearby enemy projectile,
   * or imminent danger telegraph/blast overlaps the player for a Perfect Dodge.
   */
  private isPerfectDodgeWindow(): boolean {
    const p = this.player;

    // 1. Imminent untriggered telegraph (timer <= 0.45s)
    for (const z of this.telegraphs) {
      if (z.triggered || z.timer > 0.45) continue;
      const inZone =
        z.kind === 'circle'
          ? Math.hypot(p.x - z.x, (p.y - z.y) * 1.4) <= z.radius + 26
          : Math.abs(p.x - z.x) <= z.width * 0.5 + 26 &&
            Math.abs(p.y - z.y) <= z.height * 0.5 + 18;
      if (inZone) return true;
    }

    // 2. Volatile elite pending blast (timer <= 0.45s)
    for (const b of this.pendingBlasts) {
      if (b.timer > 0.45) continue;
      if (Math.hypot(p.x - b.x, (p.y - b.y) * 1.4) <= b.radius + 26) return true;
    }

    // 3. Nearby enemy in late attack windup or active frames (<= 240px)
    for (const e of this.enemies) {
      if (e.state === 'dead' || e.hp <= 0) continue;
      if (e.state !== 'attack' && e.state !== 'skill') continue;
      const dist = Math.hypot(e.x - p.x, (e.y - p.y) * 1.35);
      if (dist > 240) continue;
      const m = getAnyMoveDef(e.moveId);
      if (!m) continue;
      const windupStart = Math.max(0, m.activeStart - 0.22);
      if (e.moveTimer >= windupStart && e.moveTimer <= m.activeEnd) {
        return true;
      }
    }

    // 4. Incoming enemy projectile close to player
    for (const proj of this.projectiles) {
      if (proj.isPlayerOwned) continue;
      if (Math.hypot(proj.x - p.x, (proj.y - p.y) * 1.4) <= 130 + proj.radius) {
        return true;
      }
    }

    return false;
  }

  /**
   * Unified omnidirectional invulnerable dodge (0.24s i-frames + 0.62s cooldown)
   * with Perfect Dodge bullet-time counter & dodge-triggered boon/set procs.
   */
  private executePlayerDodge(
    dirX: number,
    dirY: number,
    rawX: number,
    rawY: number,
    combatCtx: CombatContext,
  ): boolean {
    const p = this.player;
    if ((p.dodgeCooldown ?? 0) > 0) return false;

    const classDef = getClassDef(this.classId);
    const originX = p.x;
    const originY = p.y;
    const isPerfect = this.isPerfectDodgeWindow();

    this.dashBufferTimer = 0;
    this.dashKeyBuffer = false;
    this.comboBuffered = false;
    p.moveId = null;
    p.superArmor = false;
    this.activeChainCancelMult = 1;

    const baseDodgeCd =
      p.classId === 'elementalist'
        ? 0.48
        : this.aspectId === 'bm_aerial_tempest'
          ? 0.48
          : 0.62;
    const extraIFrames =
      (p.classId === 'elementalist' ? 0.08 : 0) + (this.assistMode ? 0.1 : 0);
    p.dodgeCooldown = baseDodgeCd;
    p.invulnTimer = Math.max(p.invulnTimer, (isPerfect ? 0.34 : 0.24) + extraIFrames);
    if (p.classId === 'elementalist') {
      p.mp = Math.min(p.maxMp, p.mp + 18);
    }

    if (isPerfect) {
      this.perfectDodges += 1;
      this.triggerSlowmo(0.28);
      p.awakeningCharge = clamp(p.awakeningCharge + 18, 0, 100);
      p.perfectDodgeBuffTimer = 3.2;
      this.stylePoints += 8;
      this.comboRank = computeComboRank(this.stylePoints);
      this.highestRank = pickHigherComboRank(this.highestRank, this.comboRank);
      this.emitVfx({
        kind: 'perfect_dodge',
        x: originX,
        y: originY,
        z: p.z + 52,
        facing: p.facing,
        radius: 118,
        color: '#5ef2ff',
        duration: 0.42,
      });
      this.emitParticles(originX, originY, p.z + 48, '#5ef2ff', 16, 260, true);
      this.emitAfterimage(p, '#5ef2ff');
      this.audio?.playSfx('perfect_dodge');
      this.emitText(
        originX,
        originY,
        p.z + p.height + 26,
        '极限闪避! 暴击+45%',
        '#6ef7ff',
        true,
      );
      this.callbacks.onHaptic?.([16, 28]);

      // Transformative boon: automatic wide counter-slash on Perfect Dodge
      if (this.mods.perfectDodgeCounter) {
        const counterRadius = 240;
        const counterDmg = Math.max(
          24,
          Math.round(p.atk * (1 + this.mods.atkPct) * 2.1),
        );
        this.emitVfx({
          kind: 'iaido_flash',
          x: originX,
          y: originY,
          z: p.z + 44,
          facing: p.facing,
          radius: counterRadius,
          color: '#ffd84c',
          duration: 0.36,
        });
        this.emitParticles(originX, originY, p.z + 48, '#ffd84c', 18, 300, true);
        this.audio?.playSfx('combo_finisher');
        this.emitText(originX, originY, p.z + p.height + 52, '瞬雷反击斩!', '#ffd84c', true);
        for (const enemy of this.enemies) {
          if (enemy.state === 'dead' || enemy.hp <= 0) continue;
          const d = Math.hypot(enemy.x - originX, (enemy.y - originY) * 1.35);
          if (d <= counterRadius + enemy.width * 0.4) {
            applyRawElementDamage(combatCtx, p, enemy, counterDmg, '#ffd84c');
            applyToughnessDamage(combatCtx, enemy, 36);
            combatCtx.addCombo(1, 3.5);
          }
        }
      }
      // Transformative Warden Aspect: Perfect Dodge unleashes a 230px Frost Shatter counter-burst
      if (this.aspectId === 'wd_aegis_counter') {
        const counterRadius = 230;
        const counterDmg = Math.max(
          22,
          Math.round(p.atk * (1 + this.mods.atkPct) * 1.85),
        );
        this.emitVfx({
          kind: 'frost_shatter',
          x: originX,
          y: originY,
          z: p.z + 28,
          radius: counterRadius,
          color: '#8ce9ff',
          duration: 0.42,
        });
        this.audio?.playSfx('frost_shatter');
        this.emitText(originX, originY, p.z + p.height + 52, '🛡️ 凛冬碎冰反击!', '#8ce9ff', true);
        for (const enemy of this.enemies) {
          if (enemy.state === 'dead' || enemy.hp <= 0) continue;
          const d = Math.hypot(enemy.x - originX, (enemy.y - originY) * 1.35);
          if (d <= counterRadius + enemy.width * 0.4) {
            applyRawElementDamage(combatCtx, p, enemy, counterDmg, '#8ce9ff');
            applyToughnessDamage(combatCtx, enemy, 32);
            applyChillStack(combatCtx, p, enemy, 2);
          }
        }
      }
    }

    const activeTrail = this.cosmeticTrail && this.cosmeticTrail.id !== 'default' ? this.cosmeticTrail : null;
    const dodgePrimaryTint = isPerfect ? '#5ef2ff' : (activeTrail ? activeTrail.primaryColor : classDef.accent);
    const dodgeSecondaryTint = isPerfect ? '#ffd84c' : (activeTrail ? activeTrail.secondaryColor : classDef.accent);

    if (dirX !== 0 || dirY !== 0) {
      if (dirX !== 0) p.facing = dirX > 0 ? 1 : -1;
      const speedMult = 1 + clamp(this.mods.moveSpeedPct, -0.3, 1.0);
      p.vx = dirX !== 0 ? dirX * classDef.dashSpeed * 1.12 * speedMult : 0;
      p.vy =
        dirY !== 0
          ? (dirX === 0 ? dirY * classDef.moveSpeedY * 2.1 : rawY * classDef.moveSpeedY * 1.25) * speedMult
          : rawY * classDef.moveSpeedY * speedMult;
      p.state = p.z > 2 ? 'jump' : 'dash';
      // 3-step smooth dodge afterimage trajectory ribbon
      const stepDx = clamp(p.vx * 0.085, -72, 72);
      const stepDy = clamp(p.vy * 0.085, -24, 24);
      this.emitAfterimageAt(p, dodgeSecondaryTint, originX, originY, p.z, p.facing * 0.06, 0.44, 0.18);
      this.emitAfterimageAt(p, dodgePrimaryTint, originX + stepDx * 0.48, originY + stepDy * 0.48, p.z + 2, p.facing * 0.12, 0.64, 0.24);
      this.emitAfterimageAt(p, dodgePrimaryTint, originX + stepDx * 0.92, originY + stepDy * 0.92, p.z + 3, p.facing * 0.16, 0.82, 0.3);
      this.emitVfx({
        kind: 'evade_burst',
        x: originX,
        y: originY,
        z: p.z + 44,
        facing: p.facing,
        radius: 62,
        color: dodgePrimaryTint,
        duration: 0.28,
      });
      if (!isPerfect) {
        this.audio?.playSfx('dash');
      }
    } else {
      const evadeMove = getAnyMoveDef(classDef.evadeMove);
      if (evadeMove) {
        this.startActorMove(p, evadeMove);
        p.invulnTimer = Math.max(p.invulnTimer, isPerfect ? 0.34 : 0.24);
        const stepDx = -p.facing * 52;
        this.emitAfterimageAt(p, dodgeSecondaryTint, originX, originY, p.z, -p.facing * 0.06, 0.44, 0.18);
        this.emitAfterimageAt(p, dodgePrimaryTint, originX + stepDx * 0.48, originY, p.z + 2, -p.facing * 0.12, 0.64, 0.24);
        this.emitAfterimageAt(p, dodgePrimaryTint, originX + stepDx * 0.92, originY, p.z + 3, -p.facing * 0.16, 0.8, 0.3);
      }
    }

    // Equipped cosmetic trail dash burst particles (purely visual)
    if (this.cosmeticTrail && this.cosmeticTrail.id !== 'default') {
      this.emitParticles(originX, originY, p.z + 44, this.cosmeticTrail.primaryColor, 10, 210, true);
      this.emitParticles(originX, originY, p.z + 36, this.cosmeticTrail.secondaryColor, 6, 150, true);
    }

    // Thunder boon (踏雷瞬步): shock arc toward nearest foe on dodge
    triggerDodgeLightningArc(combatCtx, p, originX, originY);

    // Youhun 2pc+ shadow explosion on any dodge
    if ((this.mods.activeSets.youhun ?? 0) >= 2) {
      this.emitAfterimage(p, '#b46bff');
      spawnVoidRift(combatCtx, originX, originY, 130, 1.4, p.atk * 0.7);
    }

    // Transformative Thunder boon: leave delayed Thunder Clone at dodge origin
    if (this.mods.thunderCloneOnDodge) {
      this.pendingThunderClones.push({ x: originX, y: originY, timer: 0.55 });
      this.afterimages.push({
        x: originX,
        y: originY,
        z: p.z,
        facing: p.facing,
        spriteKey: p.spriteKey,
        tint: '#4fd2ff',
        alpha: 0.9,
        age: 0,
        maxAge: 0.58,
      });
      this.emitVfx({
        kind: 'cast_ring',
        x: originX,
        y: originY,
        z: 4,
        radius: 74,
        color: '#4fd2ff',
        duration: 0.55,
      });
    }

    if (!isPerfect) {
      this.callbacks.onHaptic?.(14);
    }
    return true;
  }

  private updateThunderClones(dt: number, combatCtx: CombatContext): void {
    for (let i = this.pendingThunderClones.length - 1; i >= 0; i--) {
      const clone = this.pendingThunderClones[i];
      clone.timer -= dt;
      if (clone.timer > 0) continue;
      this.pendingThunderClones.splice(i, 1);

      const radius = 215;
      const dmg = Math.max(18, Math.round(this.player.atk * (1 + this.mods.atkPct) * 1.45));
      this.emitVfx({
        kind: 'sky_thunder',
        x: clone.x,
        y: clone.y,
        z: 20,
        radius,
        color: '#4fd2ff',
        duration: 0.36,
      });
      this.emitParticles(clone.x, clone.y, 44, '#4fd2ff', 16, 260, true);
      this.audio?.playSfx('lightning');
      this.emitText(clone.x, clone.y, 120, '⚡ 雷暴残影!', '#4fd2ff', true);

      let nearest: Actor | null = null;
      let nearestDist = Infinity;
      for (const enemy of this.enemies) {
        if (enemy.state === 'dead' || enemy.hp <= 0) continue;
        const d = Math.hypot(enemy.x - clone.x, (enemy.y - clone.y) * 1.35);
        if (d <= radius + enemy.width * 0.4) {
          applyRawElementDamage(combatCtx, this.player, enemy, dmg, '#4fd2ff');
          applyToughnessDamage(combatCtx, enemy, 18);
          if (d < nearestDist && enemy.hp > 0) {
            nearestDist = d;
            nearest = enemy;
          }
        }
      }
      if (nearest) {
        triggerChainLightning(combatCtx, this.player, nearest);
      }
    }
  }

  private updatePendingAftershocks(dt: number, combatCtx: CombatContext): void {
    for (let i = this.pendingAftershocks.length - 1; i >= 0; i--) {
      const ev = this.pendingAftershocks[i];
      ev.timer -= dt;
      if (ev.timer > 0) continue;
      this.pendingAftershocks.splice(i, 1);

      const dmg = Math.max(
        18,
        Math.round(this.player.atk * (1 + this.mods.atkPct) * ev.dmgMult),
      );
      if (ev.kind === 'quake') {
        this.emitVfx({
          kind: 'ground_slam',
          x: ev.x,
          y: ev.y,
          z: 8,
          facing: ev.facing,
          radius: ev.radius,
          color: '#ff5238',
          duration: 0.42,
        });
        this.emitDecal('scorch', ev.x, ev.y, ev.radius * 0.65, '#ff5238');
        this.emitParticles(ev.x, ev.y, 24, '#ff6b2b', 18, 280, true);
        this.audio?.playSfx('impact_heavy');
        this.shakeTimer = Math.max(this.shakeTimer, 0.16);
        this.emitText(ev.x, ev.y, 128, '🌋 熔岩余震!', '#ff7a33', true);
      } else if (ev.kind === 'iaido') {
        this.emitVfx({
          kind: 'iaido_flash',
          x: ev.x,
          y: ev.y,
          z: 42,
          facing: (ev.facing * -1) as 1 | -1,
          radius: ev.radius,
          color: '#4fd2ff',
          duration: 0.36,
        });
        this.emitParticles(ev.x, ev.y, 44, '#4fd2ff', 16, 290, true);
        this.audio?.playSfx('lightning');
        this.emitText(ev.x, ev.y, 134, '⚡ 二段居合!', '#4fd2ff', true);
      } else {
        this.emitVfx({
          kind: 'sky_thunder',
          x: ev.x,
          y: ev.y,
          z: 20,
          radius: ev.radius,
          color: '#60a5fa',
          duration: 0.34,
        });
        this.emitParticles(ev.x, ev.y, 40, '#60a5fa', 14, 240, true);
        this.audio?.playSfx('lightning');
      }

      for (const enemy of this.enemies) {
        if (enemy.state === 'dead' || enemy.hp <= 0) continue;
        const d = Math.hypot(enemy.x - ev.x, (enemy.y - ev.y) * 1.35);
        if (d <= ev.radius + enemy.width * 0.4) {
          applyRawElementDamage(
            combatCtx,
            this.player,
            enemy,
            dmg,
            ev.kind === 'quake' ? '#ff7a33' : '#4fd2ff',
          );
          if (ev.toughness > 0) applyToughnessDamage(combatCtx, enemy, ev.toughness);
        }
      }
    }
  }

  private updateBossPylons(dt: number): void {
    let alivePylons = 0;
    for (let i = 0; i < this.props.length; i++) {
      const pr = this.props[i];
      if (pr.kind === 'boss_pylon' && pr.hp > 0) alivePylons++;
    }
    if (alivePylons === 0) return;
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      if (!enemy.isBoss || enemy.state === 'dead' || enemy.hp <= 0) continue;
      if ((enemy.staggerBreakTimer ?? 0) > 0) continue;
      if (enemy.toughnessMax && enemy.toughness !== undefined && enemy.toughness < enemy.toughnessMax) {
        enemy.toughness = Math.min(enemy.toughnessMax, enemy.toughness + alivePylons * 4 * dt);
      }
    }
  }

  private updateRoomTrial(): void {
    const trial = this.roomTrialState;
    if (!trial || trial.completed || trial.failed) return;
    if (trial.kind === 'combo') {
      if (this.maxCombo >= trial.target) {
        trial.completed = true;
        this.emitText(
          this.player.x,
          this.player.y,
          this.player.z + this.player.height + 36,
          `🏆 试炼达成! +${trial.rewardCrystals}💎 +${trial.rewardGold}金币`,
          '#ffd84c',
          true,
        );
        this.callbacks.onToast(
          `🏆 ${trial.label} 达成！通关额外奖励 +${trial.rewardCrystals} 💎 与 +${trial.rewardGold} 金币！`,
          'epic',
        );
      }
    } else if (trial.kind === 'speed') {
      if (this.runTime > trial.target) {
        trial.failed = true;
      }
    }
  }

  private emitJumpDust(p: Actor): void {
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
    this.callbacks.onHaptic?.(10);
  }

  private startAirAttack(dirX: number): void {
    const classDef = getClassDef(this.classId);
    if (dirX !== 0) this.player.facing = dirX > 0 ? 1 : -1;
    const airMove = getAnyMoveDef(classDef.airMove);
    if (!airMove) return;
    this.airComboCount += 1;
    this.player.vz = Math.max(this.player.vz, 240);
    this.emitAfterimage(this.player, classDef.accent);
    this.emitVfx({
      kind: 'jump_dust',
      x: this.player.x,
      y: this.player.y,
      z: Math.max(8, this.player.z - 12),
      radius: 36,
      color: classDef.accent,
      duration: 0.22,
    });
    this.startActorMove(this.player, airMove);
  }

  private startAirDiveSlam(): void {
    const p = this.player;
    const classDef = getClassDef(this.classId);
    this.airSlamActive = true;
    p.moveId = null;
    p.moveTimer = 0;
    p.superArmor = false;
    p.state = 'jump';
    p.vz = -1120;
    p.vx = p.facing * 125;
    p.vy = 0;
    this.emitAfterimage(p, classDef.accent);
    this.emitVfx({
      kind: 'slash',
      x: p.x + p.facing * 18,
      y: p.y,
      z: Math.max(20, p.z),
      facing: p.facing,
      angle: 1.35,
      radius: 84,
      color: classDef.accent,
      duration: 0.22,
    });
    this.audio?.playSfx('dash');
    this.callbacks.onHaptic?.(12);
  }

  private startComboAttack(rawX = 0): void {
    const classDef = getClassDef(this.classId);
    let nearestEnemyDist = Infinity;
    let nearestEnemy: Actor | null = null;
    for (const enemy of this.enemies) {
      if (enemy.state === 'dead' || enemy.hp <= 0) continue;
      const dx = Math.abs(enemy.x - this.player.x);
      const dy = Math.abs(enemy.y - this.player.y);
      if (dx <= 240 && dy <= 95 && dx < nearestEnemyDist) {
        nearestEnemyDist = dx;
        nearestEnemy = enemy;
      }
    }
    if (Math.abs(rawX) > 0.2) {
      this.player.facing = rawX > 0 ? 1 : -1;
    } else if (nearestEnemy && Math.abs(nearestEnemy.x - this.player.x) > 12) {
      this.player.facing = nearestEnemy.x >= this.player.x ? 1 : -1;
    }
    const stepIdx = this.player.comboStep % classDef.comboMoves.length;
    const moveId = classDef.comboMoves[stepIdx];
    const move = getAnyMoveDef(moveId);
    if (!move) return;
    this.player.comboStep = (stepIdx + 1) % classDef.comboMoves.length;
    this.player.comboWindowTimer = 0.85;
    this.startActorMove(this.player, move);
    if (
      nearestEnemy &&
      move.lungeVx &&
      (nearestEnemy.x - this.player.x) * this.player.facing > 72
    ) {
      this.player.vx *= 1.15;
    }
  }

  private startActorMove(actor: Actor, move: MoveDef): void {
    if (actor.isPlayer && move.kind !== 'skill' && move.kind !== 'awakening') {
      this.activeChainCancelMult = 1;
    }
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
    const aspectLunge =
      actor.isPlayer && this.aspectId === 'bsk_mobile_vortex' && move.id === 'bsk_skill2'
        ? 290
        : actor.isPlayer && this.aspectId === 'bm_double_iaido' && move.id === 'bm_skill2'
          ? 520
          : move.lungeVx;
    if (aspectLunge) {
      actor.vx = actor.facing * aspectLunge;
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
        const lowHpAspectBoost =
          actor.isPlayer &&
          this.aspectId === 'bsk_crimson_cleaver' &&
          actor.hp / Math.max(1, actor.maxHp) < 0.65
            ? 0.22
            : 0;
        const feverAtkBoost = actor.isPlayer ? getComboFeverBonus(this.comboRank).atkSpeedPct : 0;
        const killHasteBoost = actor.isPlayer ? getKillHasteAtkSpeedBonus(actor, this.mods) : 0;
        const atkSpeedScale = actor.isPlayer
          ? 1 + clamp(this.mods.atkSpeedPct + lowHpAspectBoost + feverAtkBoost + killHasteBoost, 0, 1.45)
          : 1;
        const prevT = actor.moveTimer;
        actor.moveTimer += dt * atkSpeedScale;

        // Pull effect during active frames (with bsk_mobile_vortex +70px pull radius)
        const effectivePull =
          move.pullRadius &&
          actor.isPlayer &&
          this.aspectId === 'bsk_mobile_vortex' &&
          move.id === 'bsk_skill2'
            ? move.pullRadius + 70
            : move.pullRadius;
        if (
          effectivePull &&
          actor.moveTimer >= move.activeStart &&
          actor.moveTimer <= move.activeEnd
        ) {
          const pullCenterX = actor.x + actor.facing * (move.offsetX * 0.85);
          for (const target of this.enemies) {
            if (target.state === 'dead' || target.hp <= 0) continue;
            applyPullForce(target, pullCenterX, actor.y, effectivePull, 460, dt);
          }
        }

        // Hit pulses (with bsk_mobile_vortex & wd_fissure_surge +2 extra pulses)
        const extraHits =
          actor.isPlayer &&
          ((this.aspectId === 'bsk_mobile_vortex' && move.id === 'bsk_skill2') ||
            (this.aspectId === 'wd_fissure_surge' && move.id === 'wd_skill4'))
            ? 2
            : 0;
        const totalHits = Math.max(1, (move.hits ?? 1) + extraHits);
        const rawInterval = move.hitInterval ?? 0.14;
        const interval =
          extraHits > 0
            ? Math.max(0.075, (move.activeEnd - move.activeStart) / totalHits)
            : rawInterval;
        if (
          actor.moveTimer >= move.activeStart &&
          actor.moveTimer <= move.activeEnd &&
          actor.moveHitTick < totalHits
        ) {
          const nextHitTime = move.activeStart + actor.moveHitTick * interval;
          if (actor.moveTimer >= nextHitTime || prevT < move.activeStart) {
            // Crisp Anticipation -> Impact blade/cast release flash on _n4 finishers & skills
            if (
              actor.isPlayer &&
              prevT < move.activeStart &&
              !move.projectile &&
              (move.id.endsWith('_n4') || move.kind === 'skill' || move.kind === 'awakening')
            ) {
              const flashColor =
                move.element === 'blood'
                  ? '#ff3b56'
                  : move.element === 'thunder'
                    ? '#4fd2ff'
                    : move.element === 'frost'
                      ? '#8ce9ff'
                      : move.element === 'void'
                        ? '#b46bff'
                        : '#ffd86b';
              const reachX = clamp(move.offsetX * 0.55, 36, 84);
              this.emitVfx({
                kind: 'cast_burst',
                x: actor.x + actor.facing * reachX,
                y: actor.y,
                z: actor.z + actor.height * 0.48,
                facing: actor.facing,
                radius: move.kind === 'awakening' ? 76 : move.id.endsWith('_n4') ? 56 : 44,
                variant: move.id.endsWith('_n4') ? 4 : 3,
                color: flashColor,
                duration: 0.2,
              });
            }
            actor.moveHitTick++;
            actor.moveHitTargets = [];
            this.executeMoveHitPulse(actor, move, combatCtx);
          }
        }

        // Lunge friction (preserve movement for bsk_mobile_vortex & bm_double_iaido)
        const hasLunge =
          Boolean(move.lungeVx) ||
          (actor.isPlayer &&
            ((this.aspectId === 'bsk_mobile_vortex' && move.id === 'bsk_skill2') ||
              (this.aspectId === 'bm_double_iaido' && move.id === 'bm_skill2')));
        if (hasLunge) {
          actor.vx *= Math.pow(0.08, dt);
        } else {
          actor.vx = 0;
          actor.vy = 0;
        }

        if (actor.moveTimer >= move.duration) {
          actor.moveId = null;
          actor.moveTimer = 0;
          if (actor.id === this.player.id) this.activeChainCancelMult = 1;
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
      this.roomWidth - ROOM_RIGHT_PAD,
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

    // Z vertical gravity (+ 1-way elevated steel catwalk platform landing in Iron Assault)
    const platFloorZ =
      actor.isPlayer && this.roomMode === 'contra_assault' && this.contraDropThroughTimer <= 0
        ? this.getPlatformLandingZ(actor)
        : 0;
    if (actor.z > platFloorZ || actor.vz !== 0) {
      if (actor.isPlayer && actor.id === this.player.id && this.airSlamActive && actor.z > 10) {
        if (Math.floor(this.simTime * 25) !== Math.floor((this.simTime - dt) * 25)) {
          this.emitAfterimage(actor, getClassDef(this.classId).accent);
        }
      }
      const prevZ = actor.z;
      actor.z += actor.vz * dt;
      actor.vz -= GRAVITY * dt;
      // One-way platform landing when descending onto an elevated catwalk
      let landedPlatformZ = 0;
      if (
        actor.isPlayer &&
        this.roomMode === 'contra_assault' &&
        this.contraDropThroughTimer <= 0 &&
        actor.vz <= 0
      ) {
        for (let pi = 0; pi < this.contraPlatforms.length; pi++) {
          const plat = this.contraPlatforms[pi];
          if (
            actor.x >= plat.x - 14 &&
            actor.x <= plat.x + plat.width + 14 &&
            actor.y >= plat.yMin - 18 &&
            actor.y <= plat.yMax + 18 &&
            prevZ >= plat.z - 8 &&
            actor.z <= plat.z + 6 &&
            plat.z > landedPlatformZ
          ) {
            landedPlatformZ = plat.z;
          }
        }
      }
      if (landedPlatformZ > 0) {
        actor.z = landedPlatformZ;
        actor.vz = 0;
        if (actor.id === this.player.id) {
          this.airComboCount = 0;
          if (this.airSlamActive) this.airSlamActive = false;
        }
        if (prevZ > landedPlatformZ + 10) {
          actor.landSquashTimer = 0.14;
          if (actor.id === this.player.id) this.audio?.playSfx('land');
        }
        if (actor.state === 'jump') actor.state = 'idle';
      } else if (actor.z <= 0) {
        // Classic DNF/arcade 1-time juggle ground-bounce for launched non-boss enemies
        if (
          !actor.isPlayer &&
          !actor.isBoss &&
          actor.state === 'hitstun' &&
          actor.vz < -280 &&
          !this.bouncedActorIds.has(actor.id)
        ) {
          this.bouncedActorIds.add(actor.id);
          actor.z = 1;
          actor.vz = 155;
          actor.vx *= 0.62;
          actor.landSquashTimer = 0.16;
          this.emitVfx({
            kind: 'land_dust',
            x: actor.x,
            y: actor.y,
            z: 0,
            radius: 58,
            color: 'rgba(228, 214, 186, 0.78)',
            duration: 0.28,
          });
          this.emitParticles(actor.x, actor.y, 4, 'rgba(224, 210, 182, 0.85)', 5, 125, false);
        } else {
          this.bouncedActorIds.delete(actor.id);
          actor.z = 0;
          actor.vz = 0;
          actor.juggleHits = 0;
          if (actor.id === this.player.id) {
            this.airComboCount = 0;
          }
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
          if (actor.isPlayer && this.airSlamActive) {
            this.airSlamActive = false;
            const slamMove = getAnyMoveDef(getClassDef(this.classId).airSlamMove);
            if (slamMove) {
              this.startActorMove(actor, slamMove);
              this.shakeTimer = Math.max(this.shakeTimer, 0.16);
              this.callbacks.onHaptic?.([18, 28]);
            }
          } else if (actor.state === 'jump') {
            actor.state = 'idle';
          }
        }
      }
    }

    // Distance-driven walk/dash cadence + footstep events (Y-lane weighted so vertical walk cadence matches X)
    if (actor.z <= 2 && (actor.state === 'walk' || actor.state === 'dash')) {
      const movedDist = Math.hypot(actor.x - prevX, (actor.y - prevY) * 1.4);
      actor.walkDistAccum += movedDist;
      const stepPx = actor.state === 'dash' ? DASH_CADENCE_PX : WALK_CADENCE_PX;
      if (actor.walkDistAccum >= stepPx) {
        actor.walkDistAccum -= stepPx;
        actor.walkPhase = ((actor.walkPhase + 1) % 4) as 0 | 1 | 2 | 3;
        if (actor.walkPhase === 1 || actor.walkPhase === 3) {
          this.emitVfx({
            kind: 'footstep',
            x: actor.x,
            y: actor.y,
            z: 0,
            color: actor.state === 'dash' ? 'rgba(232, 220, 194, 0.68)' : 'rgba(215, 200, 175, 0.55)',
            duration: 0.24,
          });
          if (actor.isPlayer) {
            this.emitParticles(
              actor.x - actor.facing * 8,
              actor.y,
              2,
              'rgba(220, 206, 182, 0.72)',
              actor.state === 'dash' ? 3 : 2,
              actor.state === 'dash' ? 95 : 62,
              false,
            );
            this.audio?.playSfx('footstep');
          }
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

    // Multi-hit cadence sound on follow-up pulses
    if (actor.isPlayer && actor.moveHitTick > 1 && move.sfx) {
      this.audio?.playSfx(move.sfx);
    }

    // Emit signature attack / skill VFX (also fire muzzle rune burst on projectile skills)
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
      let variant = actor.moveHitTick;
      if (move.id.endsWith('_n1')) {
        angle = -0.34;
        variant = 1;
      } else if (move.id.endsWith('_n2')) {
        angle = 0.4;
        variant = 2;
      } else if (move.id.endsWith('_n3')) {
        angle = -0.56;
        scale = 1.28;
        variant = 3;
      } else if (move.id.endsWith('_n4')) {
        scale = 1.48;
        variant = 4;
      } else if (move.kind === 'air') {
        angle = 0.55;
      }

      const signatureVfxOverride: VfxEvent['kind'] | undefined =
        move.id === 'gun_orbital_laser' || move.id === 'mec_railgun_beam'
          ? 'laser_beam'
          : move.id === 'gun_grenade_arc' ||
              move.id === 'mec_homing_missiles' ||
              move.id === 'mec_titan_orbital'
            ? 'missile_blast'
            : move.id === 'pal_sanctuary_nova' || move.id === 'pal_solar_cataclysm'
              ? 'holy_pillar'
              : move.id === 'arc_gale_rain' || move.id === 'arc_tempest_barrage'
                ? 'arrow_rain'
                : undefined;
      const evKind: VfxEvent['kind'] =
        signatureVfxOverride ?? (move.vfxKind as VfxEvent['kind']) ?? 'slash';
      const evDur =
        move.kind === 'awakening'
          ? 0.48
          : move.kind === 'skill' || evKind === 'air_slam' || evKind === 'combo_finisher'
            ? 0.36
            : 0.25;

      this.emitVfx({
        kind: evKind,
        x: vfxX,
        y: actor.y,
        z: isFissure ? 0 : actor.z + actor.height * 0.3,
        facing: actor.facing,
        radius: Math.max(70, move.rangeX * 0.55),
        angle,
        variant,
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
      } else if (evKind === 'combo_finisher' && actor.isPlayer) {
        this.emitDecal(
          move.element === 'blood' ? 'blood' : move.element === 'frost' ? 'frost' : 'scorch',
          vfxX + actor.facing * 24,
          actor.y,
          72,
          vfxColor,
        );
        this.emitParticles(vfxX, actor.y, actor.z + 45, vfxColor, 9, 230, true);
        this.emitAfterimage(actor, vfxColor);
      } else if (actor.isPlayer && move.id.endsWith('_n3')) {
        this.emitAfterimage(actor, vfxColor);
      } else if (move.kind === 'skill' || move.kind === 'awakening') {
        this.emitParticles(vfxX, actor.y, actor.z + 45, vfxColor, 6, 210, true);
        if (actor.isPlayer && (move.lungeVx || evKind === 'phantom_flurry' || evKind === 'cross_slash')) {
          this.emitAfterimage(actor, vfxColor);
        }
      }
    } else {
      // Elementalist normal wand cast rune muzzle burst (+ finisher flare on _n4)
      const castX = actor.x + actor.facing * 44;
      const comboIdx = move.id.endsWith('_n4')
        ? 4
        : move.id.endsWith('_n3')
          ? 3
          : move.id.endsWith('_n2')
            ? 2
            : 1;
      this.emitVfx({
        kind: 'cast_burst',
        x: castX,
        y: actor.y,
        z: actor.z + actor.height * 0.45,
        facing: actor.facing,
        radius: comboIdx === 4 ? 54 : 36,
        variant: comboIdx,
        color: vfxColor,
        duration: comboIdx === 4 ? 0.28 : 0.2,
      });
      if (comboIdx === 4) {
        this.emitVfx({
          kind: 'combo_finisher',
          x: castX + actor.facing * 18,
          y: actor.y,
          z: actor.z + actor.height * 0.42,
          facing: actor.facing,
          radius: 76,
          color: vfxColor,
          duration: 0.3,
        });
      }
      this.emitParticles(castX, actor.y, actor.z + actor.height * 0.45, vfxColor, comboIdx >= 3 ? 8 : 5, 160, true);
    }

    // Transformative Blood boon: 4th combo finisher unleashes a piercing Blood Moon Wave
    if (
      actor.isPlayer &&
      move.kind === 'normal' &&
      move.id.endsWith('_n4') &&
      actor.moveHitTick === 1 &&
      this.mods.bloodWaveOnFinisher
    ) {
      this.spawnProjectile(actor, {
        speed: 860,
        radius: 46,
        color: '#ff3b56',
        life: 1.05,
        pierce: true,
        dmgMult: 1.35,
        element: 'blood',
        sourceMoveId: 'blood_moon_wave',
        sourceMoveKind: 'normal',
        knockbackX: 165,
        launchZ: 120,
        hitstun: 0.34,
        hitstop: 0.028,
        isFinisher: true,
      });
      this.emitVfx({
        kind: 'slash',
        x: actor.x + actor.facing * 72,
        y: actor.y,
        z: actor.z + 48,
        facing: actor.facing,
        radius: 112,
        spriteKey: 'vfx-crimson-slash',
        color: '#ff3b56',
        duration: 0.3,
      });
      this.audio?.playSfx('blood_burst');
      this.emitText(actor.x, actor.y, actor.z + actor.height + 22, '🌙 血月剑波!', '#ff4256', false);
    }

    // Class Weapon Core Aspects triggered on hit pulse
    if (actor.isPlayer && this.aspectId) {
      // 1. Berserker: 大地余震 (bsk_skill1 / bsk_slam delayed lava aftershock)
      if (
        this.aspectId === 'bsk_quake_aftershock' &&
        actor.moveHitTick === 1 &&
        (move.id === 'bsk_skill1' || move.id === 'bsk_slam')
      ) {
        this.pendingAftershocks.push({
          kind: 'quake',
          x: clamp(actor.x + actor.facing * 85, ROOM_LEFT_PAD + 50, this.roomWidth - ROOM_RIGHT_PAD - 50),
          y: actor.y,
          timer: 0.32,
          radius: 245,
          dmgMult: 1.45,
          toughness: 28,
          facing: actor.facing,
        });
      }
      // 2. Berserker: 血怒裂空 (bsk_n3 / bsk_n4 piercing blood wave)
      if (
        this.aspectId === 'bsk_crimson_cleaver' &&
        actor.moveHitTick === 1 &&
        (move.id === 'bsk_n3' || move.id === 'bsk_n4')
      ) {
        this.spawnProjectile(actor, {
          speed: 820,
          radius: 40,
          color: '#ff3b56',
          life: 0.85,
          pierce: true,
          dmgMult: 1.1,
          element: 'blood',
          sourceMoveId: 'aspect_blood_cleave',
          sourceMoveKind: 'normal',
          knockbackX: 130,
          launchZ: 80,
          hitstun: 0.28,
          hitstop: 0.02,
        });
      }
      // 3. Blademaster: 双影居合 (bm_skill2 delayed return flash-cut)
      if (
        this.aspectId === 'bm_double_iaido' &&
        actor.moveHitTick === 1 &&
        move.id === 'bm_skill2'
      ) {
        this.pendingAftershocks.push({
          kind: 'iaido',
          x: clamp(actor.x + actor.facing * 120, ROOM_LEFT_PAD + 50, this.roomWidth - ROOM_RIGHT_PAD - 50),
          y: actor.y,
          timer: 0.24,
          radius: 280,
          dmgMult: 1.35,
          toughness: 26,
          facing: actor.facing,
        });
      }
      // 4. Blademaster: 万剑飞刃 (bm_n2 / bm_n4 piercing azure flying sword)
      if (
        this.aspectId === 'bm_phantom_blades' &&
        actor.moveHitTick === 1 &&
        (move.id === 'bm_n2' || move.id === 'bm_n4')
      ) {
        this.spawnProjectile(actor, {
          speed: 920,
          radius: 30,
          color: '#4fd2ff',
          life: 0.8,
          pierce: true,
          dmgMult: 0.88,
          element: 'thunder',
          sourceMoveId: 'aspect_phantom_blade',
          sourceMoveKind: 'normal',
          knockbackX: 90,
          launchZ: 0,
          hitstun: 0.22,
          hitstop: 0.015,
        });
      }
      // 5. Elementalist: 极冰雷涌 (ele_skill2 spawns 2 follow-up targeted lightning strikes)
      if (
        this.aspectId === 'ele_frost_overload' &&
        actor.moveHitTick === 1 &&
        move.id === 'ele_skill2'
      ) {
        const candidates = this.enemies
          .filter((e) => e.state !== 'dead' && e.hp > 0)
          .sort(
            (a, b) =>
              Math.hypot(a.x - actor.x, a.y - actor.y) -
              Math.hypot(b.x - actor.x, b.y - actor.y),
          );
        for (let k = 0; k < 2; k++) {
          const tgt = candidates[k] ?? candidates[0];
          const tx = tgt
            ? tgt.x
            : clamp(actor.x + actor.facing * (180 + k * 95), ROOM_LEFT_PAD + 60, this.roomWidth - ROOM_RIGHT_PAD - 60);
          const ty = tgt ? tgt.y : actor.y;
          this.pendingAftershocks.push({
            kind: 'lightning',
            x: tx,
            y: ty,
            timer: 0.18 + k * 0.18,
            radius: 155,
            dmgMult: 0.95,
            toughness: 14,
            facing: actor.facing,
          });
        }
      }
      // 6. Warden: 冰河连涌 (wd_n4 spawns extra glacier fissure shockwave)
      if (
        this.aspectId === 'wd_fissure_surge' &&
        actor.moveHitTick === 1 &&
        move.id === 'wd_n4'
      ) {
        const fx = clamp(actor.x + actor.facing * 155, ROOM_LEFT_PAD + 50, this.roomWidth - ROOM_RIGHT_PAD - 50);
        const dmg = Math.max(18, Math.round(actor.atk * (1 + this.mods.atkPct) * 1.15));
        this.emitVfx({
          kind: 'glacier_fissure',
          x: fx,
          y: actor.y,
          z: 0,
          facing: actor.facing,
          radius: 190,
          color: '#8ce9ff',
          duration: 0.36,
        });
        for (const enemy of this.enemies) {
          if (enemy.state === 'dead' || enemy.hp <= 0) continue;
          if (Math.hypot(enemy.x - fx, (enemy.y - actor.y) * 1.35) <= 190 + enemy.width * 0.4) {
            applyRawElementDamage(combatCtx, actor, enemy, dmg, '#8ce9ff');
            applyChillStack(combatCtx, actor, enemy, 2);
          }
        }
      }
      // 7. Warden: 凛冬反震 (wd_skill2 emits wide frost pulses on ticks 1, 3, 5)
      if (
        this.aspectId === 'wd_aegis_counter' &&
        move.id === 'wd_skill2' &&
        actor.moveHitTick % 2 === 1
      ) {
        const dmg = Math.max(14, Math.round(actor.atk * (1 + this.mods.atkPct) * 0.72));
        this.emitVfx({
          kind: 'frost_shatter',
          x: actor.x,
          y: actor.y,
          z: 22,
          radius: 235,
          color: '#8ce9ff',
          duration: 0.28,
        });
        for (const enemy of this.enemies) {
          if (enemy.state === 'dead' || enemy.hp <= 0) continue;
          if (Math.hypot(enemy.x - actor.x, (enemy.y - actor.y) * 1.35) <= 235 + enemy.width * 0.4) {
            applyRawElementDamage(combatCtx, actor, enemy, dmg, '#8ce9ff');
          }
        }
      }
    }

    // Iron Assault equipped special weapon overrides basic attacks (normal / air / dash)
    if (
      this.roomMode === 'contra_assault' &&
      actor.id === this.player.id &&
      this.contraWeapon &&
      (move.kind === 'normal' || move.kind === 'air' || move.kind === 'dash')
    ) {
      if (this.contraFireCooldown <= 0) {
        this.fireContraWeapon(actor, this.contraWeapon);
      }
      // Keep ranged heroes from double-hitting with base projectiles while melee can still cleave point-blank
      if (actor.classId && getClassDef(actor.classId).archetype === 'ranged') {
        return;
      }
    }

    // Spawn projectile if move has one
    if (move.projectile) {
      const aimRad =
        actor.id === this.player.id && this.roomMode === 'contra_assault' && move.kind === 'normal'
          ? (this.contraAimAngleDeg * Math.PI) / 180
          : 0;
      const baseProjCfg = {
        speed: aimRad !== 0 ? Math.cos(aimRad) * move.projectile.speed : move.projectile.speed,
        vz: aimRad !== 0 ? -Math.sin(aimRad) * move.projectile.speed * 0.8 : 0,
        radius: move.projectile.radius,
        color: move.projectile.color,
        life: move.projectile.life,
        pierce: move.projectile.pierce,
        dmgMult: move.dmgMult,
        element: move.element,
        sourceMoveId: move.id,
        sourceMoveKind: move.kind,
        knockbackX: move.knockbackX,
        launchZ: move.launchZ,
        hitstun: move.hitstun,
        hitstop: move.hitstop,
        chainCancelMult:
          actor.isPlayer && (move.kind === 'skill' || move.kind === 'awakening')
            ? this.activeChainCancelMult
            : 1,
        isFinisher: move.vfxKind === 'combo_finisher',
      };
      this.spawnProjectile(actor, baseProjCfg);
      // Elementalist Aspect: 三叉星弹 spawns twin angled wing orbs on normal attacks
      if (
        actor.isPlayer &&
        this.aspectId === 'ele_trishot_fan' &&
        move.kind === 'normal' &&
        actor.classId === 'elementalist'
      ) {
        for (const vy of [-155, 155]) {
          this.spawnProjectile(actor, {
            ...baseProjCfg,
            vy,
            radius: Math.max(16, Math.round(move.projectile.radius * 0.78)),
            dmgMult: move.dmgMult * 0.55,
            isFinisher: false,
          });
        }
      }
      // Pure ranged heroes fire their projectile stream without also stacking a melee duplicate hit
      if (move.kind === 'normal' && actor.classId && getClassDef(actor.classId).archetype === 'ranged') {
        return;
      }
    }

    // Aspect hitbox expansions (ele_frost_overload +35% on ele_skill1, wd_fissure_surge +30% on wd_skill4)
    let hitMove = move;
    if (actor.isPlayer && this.aspectId === 'ele_frost_overload' && move.id === 'ele_skill1') {
      hitMove = { ...move, rangeX: Math.round(move.rangeX * 1.35), rangeY: Math.round(move.rangeY * 1.35) };
    } else if (actor.isPlayer && this.aspectId === 'wd_fissure_surge' && move.id === 'wd_skill4') {
      hitMove = { ...move, rangeX: Math.round(move.rangeX * 1.3), offsetX: Math.round(move.offsetX * 1.2) };
    }

    const targets = actor.isPlayer ? this.enemies : [this.player];
    const overrideMult =
      actor.isPlayer &&
      (move.kind === 'skill' || move.kind === 'awakening') &&
      this.activeChainCancelMult > 1
        ? move.dmgMult * this.activeChainCancelMult
        : undefined;
    for (const target of targets) {
      if (actor.moveHitTargets.includes(target.id)) continue;
      if (checkHitboxOverlap(actor, target, hitMove)) {
        actor.moveHitTargets.push(target.id);
        const res = resolveAttackHit(combatCtx, actor, target, hitMove, overrideMult);
        if (res && actor.isPlayer) {
          if (move.vfxKind === 'combo_finisher' || move.vfxKind === 'air_slam') {
            this.callbacks.onHaptic?.(22);
          }
          if (move.hitstop > 0) {
            // Crits freeze a touch longer so they read as heavier; scaled by accessibility setting.
            const stop =
              (res.isCrit ? move.hitstop * 1.5 + 0.015 : move.hitstop) *
              clamp(this.hitstopScale, 0, 2);
            if (stop > 0) {
              this.hitstopTimer = Math.max(this.hitstopTimer, Math.min(0.16, stop));
            }
          }
        }
      }
    }

    // Player attacks also hit destructible props, Rescue Pods & Abyss Pillar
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
      if (this.contraRescuePods.length > 0) {
        for (let ri = 0; ri < this.contraRescuePods.length; ri++) {
          const pod = this.contraRescuePods[ri];
          if (pod.rescued || pod.hp <= 0) continue;
          if (
            Math.abs(pod.x - hitCenterX) <= move.rangeX * 0.5 + 48 &&
            Math.abs(pod.y - actor.y) <= move.rangeY * 0.5 + 52
          ) {
            pod.hp = Math.max(0, pod.hp - Math.max(14, Math.round(actor.atk * move.dmgMult)));
            this.emitParticles(pod.x, pod.y, 44, '#5ef2ff', 6, 170, true);
            if (pod.hp <= 0) this.rescueContraPod(pod);
          }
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
      } else if (prop.kind === 'explosive_barrel') {
        this.detonateExplosiveBarrel(prop);
      } else if (prop.kind === 'frost_crystal') {
        this.shatterFrostCrystal(prop);
      } else if (prop.kind === 'boss_pylon') {
        this.shatterBossPylon(prop);
      } else if (prop.kind === 'mystery_chest') {
        this.openMysteryChest(prop);
      } else if (prop.kind === 'barricade') {
        this.emitVfx({
          kind: 'missile_blast',
          x: prop.x,
          y: prop.y,
          z: 36,
          radius: 130,
          color: '#ff9642',
          duration: 0.42,
        });
        this.emitParticles(prop.x, prop.y, 38, '#ffb86c', 18, 260, true);
        this.emitParticles(prop.x, prop.y, 28, '#9aa5b8', 12, 220, false);
        this.shakeTimer = Math.max(this.shakeTimer, 0.22);
        this.audio?.playSfx('impact_heavy');
        if (this.roomMode === 'contra_assault') {
          this.contraScore += 300;
          this.emitText(prop.x, prop.y, 125, '+300 拒马击破!', '#ffd24c', true);
        }
        if (this.rng() < 0.45) {
          this.spawnLoot(this.rng() < 0.55 ? 'hp_potion' : 'gold', prop.x, prop.y, 45);
        }
      } else if (prop.kind === 'crate' || prop.kind === 'barrel') {
        const roll = this.rng();
        const hpThreshold = 0.38 + this.directorState.potionDropBonus;
        if (roll < hpThreshold) {
          this.spawnLoot('hp_potion', prop.x, prop.y, 1);
        } else if (roll < Math.max(hpThreshold + 0.24, 0.72)) {
          this.spawnLoot('mp_potion', prop.x, prop.y, 1);
        } else {
          this.spawnLoot('gold', prop.x, prop.y, 28 + Math.floor(this.rng() * 20));
        }
      }
    }
  }

  private openMysteryChest(prop: DestructibleProp): void {
    this.chestsOpened += 1;
    this.emitVfx({
      kind: 'pillar_burst',
      x: prop.x,
      y: prop.y,
      z: 24,
      radius: 150,
      color: '#ffd24c',
      duration: 0.55,
    });
    this.emitParticles(prop.x, prop.y, 44, '#ffd24c', 26, 290, true);
    this.emitParticles(prop.x, prop.y, 40, '#c47dff', 14, 240, true);
    this.shakeTimer = Math.max(this.shakeTimer, 0.2);
    this.audio?.playSfx('chest_open');
    this.emitText(prop.x, prop.y, 130, '🧰 秘宝箱开启!', '#ffd24c', true);
    this.callbacks.onHaptic?.([14, 24, 34]);

    // Gold coin fountain + guaranteed crystal bundle
    const coinCount = 4;
    for (let k = 0; k < coinCount; k++) {
      this.spawnLoot(
        'gold',
        prop.x + (k - 1.5) * 24,
        prop.y + (this.rng() - 0.5) * 18,
        24 + this.act * 10 + Math.floor(this.rng() * 14),
      );
    }
    this.spawnLoot('crystals', prop.x, prop.y - 8, 8 + this.act * 4);

    // 45% high-rarity gear jackpot (Unique / Epic)
    if (this.rng() < 0.45) {
      const rarity: Rarity = this.rng() < 0.35 + this.act * 0.12 ? 'epic' : 'unique';
      const item = generateEquipmentDrop({
        rarity,
        act: this.act,
        classId: this.classId,
        rng: this.rng,
      });
      this.spawnLoot('equipment', prop.x, prop.y + 6, 1, item);
      this.callbacks.onToast(`🧰 封印秘宝箱喷出 ${RARITY_META[item.rarity].name} 装备：【${item.name}】！`, 'epic');
    } else {
      this.callbacks.onToast('🧰 击破封印秘宝箱，收获满地金币与深渊结晶！', 'boon');
    }
  }

  private detonateExplosiveBarrel(prop: DestructibleProp): void {
    const combatCtx = this.buildCombatContext();
    const radius = 240;
    const blastDmg = Math.max(110, Math.round(this.player.atk * (1 + this.mods.atkPct) * 2.6));
    this.emitVfx({
      kind: 'barrel_blast',
      x: prop.x,
      y: prop.y,
      z: 28,
      radius,
      color: '#ff6b2b',
      duration: 0.48,
    });
    this.emitDecal('scorch', prop.x, prop.y, 160, '#ff6b2b');
    this.emitParticles(prop.x, prop.y, 40, '#ff7a33', 24, 300, true);
    this.shakeTimer = Math.max(this.shakeTimer, 0.26);
    this.audio?.playSfx('barrel_explode');
    this.emitText(prop.x, prop.y, 130, '💥 烈焰爆破!', '#ff7a33', true);
    this.callbacks.onHaptic?.([20, 32]);

    for (const enemy of this.enemies) {
      if (enemy.state === 'dead' || enemy.hp <= 0) continue;
      const dist = Math.hypot(enemy.x - prop.x, (enemy.y - prop.y) * 1.35);
      if (dist <= radius + enemy.width * 0.4) {
        applyRawElementDamage(combatCtx, this.player, enemy, blastDmg, '#ff7a33');
        applyToughnessDamage(combatCtx, enemy, 48);
        if (enemy.hp > 0 && !enemy.isBoss && !enemy.superArmor) {
          enemy.hitstunTimer = Math.max(enemy.hitstunTimer, 0.45);
          enemy.state = 'hitstun';
          enemy.vz = Math.max(enemy.vz, 240);
          enemy.vx = (enemy.x >= prop.x ? 1 : -1) * 240;
        }
      }
    }

    // Chain-detonate nearby explosive barrels
    for (const other of this.props) {
      if (other.id === prop.id || other.hp <= 0 || other.kind !== 'explosive_barrel') continue;
      if (Math.hypot(other.x - prop.x, (other.y - prop.y) * 1.35) <= 220) {
        this.damageProp(other, other.hp);
      }
    }
  }

  private shatterFrostCrystal(prop: DestructibleProp): void {
    const combatCtx = this.buildCombatContext();
    const radius = 240;
    const shatterDmg = Math.max(85, Math.round(this.player.atk * (1 + this.mods.atkPct) * 2.0));
    this.emitVfx({
      kind: 'frost_shatter',
      x: prop.x,
      y: prop.y,
      z: 30,
      radius,
      color: '#8ce9ff',
      duration: 0.5,
    });
    this.emitDecal('frost', prop.x, prop.y, 165, '#8ce9ff');
    this.emitParticles(prop.x, prop.y, 44, '#bff4ff', 22, 270, true);
    this.shakeTimer = Math.max(this.shakeTimer, 0.2);
    this.audio?.playSfx('frost_shatter');
    this.emitText(prop.x, prop.y, 130, '❄️ 霜晶碎裂 · 冻结!', '#8ce9ff', true);
    this.callbacks.onHaptic?.(18);

    for (const enemy of this.enemies) {
      if (enemy.state === 'dead' || enemy.hp <= 0) continue;
      const dist = Math.hypot(enemy.x - prop.x, (enemy.y - prop.y) * 1.35);
      if (dist <= radius + enemy.width * 0.4) {
        if (enemy.isBoss) {
          const r = enemy.freezeResistStacks ?? 0;
          const bossDur = r === 0 ? 1.35 : r === 1 ? 0.88 : 0.55;
          enemy.freezeTimer = Math.max(enemy.freezeTimer, bossDur);
          enemy.freezeResistStacks = r + 1;
        } else {
          enemy.freezeTimer = Math.max(enemy.freezeTimer, 2.2);
        }
        applyRawElementDamage(combatCtx, this.player, enemy, shatterDmg, '#8ce9ff');
        applyToughnessDamage(combatCtx, enemy, 34);
      }
    }

    const cdrSec = this.mods.frostShatterCdrSec ?? 0;
    if (cdrSec > 0) {
      for (const key of Object.keys(this.player.skillCooldowns)) {
        if (key.endsWith('_awk')) continue;
        const next = this.player.skillCooldowns[key] - cdrSec;
        if (next <= 0) delete this.player.skillCooldowns[key];
        else this.player.skillCooldowns[key] = Number(next.toFixed(2));
      }
    }
  }

  private shatterBossPylon(prop: DestructibleProp): void {
    const combatCtx = this.buildCombatContext();
    this.emitVfx({
      kind: 'barrel_blast',
      x: prop.x,
      y: prop.y,
      z: 32,
      radius: 170,
      color: '#b46bff',
      duration: 0.46,
    });
    this.emitParticles(prop.x, prop.y, 50, '#ffd84c', 22, 290, true);
    this.audio?.playSfx('barrel_explode');
    this.shakeTimer = Math.max(this.shakeTimer, 0.28);
    this.emitText(prop.x, prop.y, 145, '⚡ 能量柱瓦解! 领主破韧!', '#ffd84c', true);
    this.callbacks.onToast('击碎虚空充能柱！领主强化中断并遭受巨额破韧！', 'epic');

    for (const boss of this.enemies) {
      if (!boss.isBoss || boss.state === 'dead' || boss.hp <= 0) continue;
      boss.superArmorTimer = 0;
      const resonanceDmg = Math.max(180, Math.round(boss.maxHp * 0.06));
      this.emitVfx({
        kind: 'chain_lightning',
        x: prop.x,
        y: prop.y,
        z: 65,
        points: [
          { x: prop.x, y: prop.y, z: 65 },
          { x: boss.x, y: boss.y, z: boss.height * 0.55 },
        ],
        color: '#ffd84c',
        duration: 0.38,
      });
      applyRawElementDamage(combatCtx, this.player, boss, resonanceDmg, '#ffd84c');
      applyToughnessDamage(combatCtx, boss, 125);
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
      vy?: number;
      vz?: number;
      radius: number;
      color: string;
      life: number;
      pierce?: boolean;
      dmgMult: number;
      element?: ElementTag;
      sourceMoveId?: string;
      sourceMoveKind?: MoveDef['kind'];
      knockbackX?: number;
      launchZ?: number;
      hitstun?: number;
      hitstop?: number;
      chainCancelMult?: number;
      isFinisher?: boolean;
      contraSplashRadius?: number;
      contraVfx?: VfxEvent['kind'];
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
    const crouching = owner.id === this.player.id && this.contraCrouching;
    const projId = this.allocId();
    if (cfg.vz && Math.abs(cfg.vz) > 1) {
      this.projVzMap.set(projId, cfg.vz);
    }
    this.projectiles.push({
      id: projId,
      ownerId: owner.id,
      isPlayerOwned: owner.isPlayer,
      x: owner.x + owner.facing * 42,
      y: owner.y,
      z: owner.z + owner.height * (crouching ? 0.28 : 0.48),
      vx: owner.facing * cfg.speed,
      vy: cfg.vy ?? 0,
      radius: cfg.radius,
      dmg,
      element: cfg.element,
      color: cfg.color,
      life: cfg.life,
      maxLife: cfg.life,
      pierce: Boolean(cfg.pierce),
      hitIds: [],
      sourceMoveId: cfg.sourceMoveId,
      sourceMoveKind: cfg.sourceMoveKind,
      knockbackX: cfg.knockbackX,
      launchZ: cfg.launchZ,
      hitstun: cfg.hitstun,
      hitstop: cfg.hitstop,
      chainCancelMult: cfg.chainCancelMult,
      isFinisher: cfg.isFinisher,
      trailTimer: 0,
      contraSplashRadius: cfg.contraSplashRadius,
      contraVfx: cfg.contraVfx,
    });
  }

  private updateProjectiles(dt: number, combatCtx: CombatContext): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      if (!proj) continue;
      proj.life -= dt;
      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;
      const pvz = this.projVzMap.get(proj.id);
      if (pvz) {
        proj.z = Math.max(4, proj.z + pvz * dt);
      }
      proj.trailTimer = (proj.trailTimer ?? 0) + dt;
      if (proj.trailTimer >= 0.04) {
        proj.trailTimer = 0;
        this.emitParticles(proj.x, proj.y, proj.z, proj.color, proj.isFinisher || proj.pierce ? 2 : 1, 70, true);
      }

      if (
        proj.life <= 0 ||
        proj.x < 0 ||
        proj.x > this.roomWidth ||
        proj.z > 420
      ) {
        this.projVzMap.delete(proj.id);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (!this.playerOnlyTargetBuf) {
        this.playerOnlyTargetBuf = [this.player];
      } else {
        this.playerOnlyTargetBuf[0] = this.player;
      }
      let targets: Actor[];
      if (proj.isPlayerOwned) {
        targets = this.enemies;
      } else if (this.coopPartner && this.coopPartner.hp > 0 && this.coopPartner.state !== 'dead') {
        if (!this.playerAndCoopTargetBuf) {
          this.playerAndCoopTargetBuf = [this.player, this.coopPartner];
        } else {
          this.playerAndCoopTargetBuf[0] = this.player;
          this.playerAndCoopTargetBuf[1] = this.coopPartner;
        }
        targets = this.playerAndCoopTargetBuf;
      } else {
        targets = this.playerOnlyTargetBuf;
      }
      const owner = proj.isPlayerOwned
        ? this.coopPartner && proj.ownerId === this.coopPartner.id
          ? this.coopPartner
          : this.player
        : this.findEnemyById(proj.ownerId) ?? this.player;

      let remove = false;
      for (const target of targets) {
        if (target.state === 'dead' || target.hp <= 0) continue;
        if (target.invulnTimer > 0) continue;
        if (proj.hitIds.includes(target.id)) continue;
        // Crouching in Iron Assault ducks cleanly under high horizontal enemy projectiles!
        if (
          !proj.isPlayerOwned &&
          target.id === this.player.id &&
          this.contraCrouching &&
          proj.z > target.z + 58
        ) {
          continue;
        }

        const dx = Math.abs(target.x - proj.x);
        const dy = Math.abs(target.y - proj.y);
        if (dx <= proj.radius + target.width * 0.45 && dy <= proj.radius * 0.8 + target.depth * 0.5) {
          proj.hitIds.push(target.id);
          const baseMult = proj.dmg / Math.max(1, owner.atk);
          const syntheticMove = this.syntheticProjMoveBuf;
          syntheticMove.id = proj.sourceMoveId ?? 'projectile';
          syntheticMove.kind = proj.sourceMoveKind ?? (proj.isPlayerOwned ? 'normal' : 'enemy');
          syntheticMove.dmgMult = baseMult;
          syntheticMove.rangeX = proj.radius * 2;
          syntheticMove.rangeY = proj.radius;
          syntheticMove.knockbackX = proj.knockbackX ?? 85;
          syntheticMove.launchZ = proj.launchZ ?? 0;
          syntheticMove.hitstun = proj.hitstun ?? 0.24;
          syntheticMove.hitstop = proj.hitstop ?? 0.02;
          syntheticMove.element = proj.element;
          syntheticMove.vfxKind = proj.isFinisher ? 'combo_finisher' : 'impact';
          const cancelOverride =
            proj.isPlayerOwned &&
            (syntheticMove.kind === 'skill' || syntheticMove.kind === 'awakening') &&
            (proj.chainCancelMult ?? 1) > 1
              ? baseMult * (proj.chainCancelMult ?? 1)
              : undefined;
          const hitRes = resolveAttackHit(combatCtx, owner, target, syntheticMove, cancelOverride);
          if (proj.isPlayerOwned) {
            if (proj.isFinisher) {
              this.emitVfx({
                kind: 'combo_finisher',
                x: target.x,
                y: target.y,
                z: target.z + target.height * 0.4,
                facing: proj.vx >= 0 ? 1 : -1,
                radius: 82,
                color: proj.color,
                duration: 0.28,
              });
              this.callbacks.onHaptic?.(20);
            } else if (proj.sourceMoveId === 'wd_skill3') {
              this.emitVfx({
                kind: 'frost_shatter',
                x: target.x,
                y: target.y,
                z: target.z + target.height * 0.35,
                radius: 78,
                color: '#bff4ff',
                duration: 0.26,
              });
              // Warden Aspect: 冰爆投枪 detonates a 220px glacial explosion on first hit
              if (this.aspectId === 'wd_glacial_lance' && proj.hitIds.length === 1) {
                const novaRadius = 220;
                const novaDmg = Math.max(
                  24,
                  Math.round(this.player.atk * (1 + this.mods.atkPct) * 1.45),
                );
                this.emitVfx({
                  kind: 'frost_shatter',
                  x: target.x,
                  y: target.y,
                  z: 24,
                  radius: novaRadius,
                  color: '#8ce9ff',
                  duration: 0.44,
                });
                this.audio?.playSfx('frost_shatter');
                this.emitText(target.x, target.y, 130, '🐺 冰爆投枪!', '#8ce9ff', true);
                for (const enemy of this.enemies) {
                  if (enemy.state === 'dead' || enemy.hp <= 0) continue;
                  if (Math.hypot(enemy.x - target.x, (enemy.y - target.y) * 1.35) <= novaRadius + enemy.width * 0.4) {
                    applyRawElementDamage(combatCtx, this.player, enemy, novaDmg, '#8ce9ff');
                    applyToughnessDamage(combatCtx, enemy, 28);
                    applyChillStack(combatCtx, this.player, enemy, 2);
                  }
                }
              }
            }
            if (proj.contraSplashRadius && proj.contraSplashRadius > 0) {
              const splashR = proj.contraSplashRadius;
              const splashDmg = Math.max(14, Math.round(proj.dmg * 0.65));
              this.emitVfx({
                kind: proj.contraVfx ?? 'missile_blast',
                x: target.x,
                y: target.y,
                z: target.z + 36,
                radius: splashR,
                color: proj.color,
                duration: 0.34,
              });
              for (const other of this.enemies) {
                if (other.id === target.id || other.state === 'dead' || other.hp <= 0) continue;
                if (Math.hypot(other.x - target.x, (other.y - target.y) * 1.35) <= splashR + other.width * 0.4) {
                  applyRawElementDamage(combatCtx, this.player, other, splashDmg, proj.color);
                }
              }
            }
            if (syntheticMove.hitstop > 0) {
              const stop =
                (hitRes.isCrit ? syntheticMove.hitstop * 1.45 + 0.012 : syntheticMove.hitstop) *
                clamp(this.hitstopScale, 0, 2);
              if (stop > 0) {
                this.hitstopTimer = Math.max(this.hitstopTimer, Math.min(0.14, stop));
              }
            }
          }
          if (!proj.pierce) {
            remove = true;
            break;
          }
        }
      }

      // Player projectiles can also shoot flying Iron Assault capsules, rescue pods & break crates/pillars/barricades
      if (!remove && proj.isPlayerOwned && this.contraCapsules.length > 0) {
        for (let ci = this.contraCapsules.length - 1; ci >= 0; ci--) {
          const cap = this.contraCapsules[ci];
          if (
            Math.abs(cap.x - proj.x) <= proj.radius + 46 &&
            Math.abs(cap.y - proj.y) <= proj.radius + 88
          ) {
            cap.hp -= 1;
            if (cap.hp <= 0) {
              this.popContraCapsule(ci);
            }
            if (!proj.pierce) {
              remove = true;
              break;
            }
          }
        }
      }

      if (!remove && proj.isPlayerOwned && this.contraRescuePods.length > 0) {
        for (let ri = 0; ri < this.contraRescuePods.length; ri++) {
          const pod = this.contraRescuePods[ri];
          if (pod.rescued || pod.hp <= 0) continue;
          if (
            Math.abs(pod.x - proj.x) <= proj.radius + 44 &&
            Math.abs(pod.y - proj.y) <= proj.radius + 54
          ) {
            pod.hp = Math.max(0, pod.hp - proj.dmg);
            this.emitParticles(pod.x, pod.y, 42, '#5ef2ff', 5, 160, true);
            if (pod.hp <= 0) {
              this.rescueContraPod(pod);
            }
            if (!proj.pierce) {
              remove = true;
              break;
            }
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
        this.projVzMap.delete(proj.id);
        const idx = this.projectiles.indexOf(proj);
        if (idx >= 0) this.projectiles.splice(idx, 1);
      }
    }
  }

  private updateTelegraphs(dt: number, combatCtx: CombatContext): void {
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const z = this.telegraphs[i];
      z.timer -= dt;
      if (z.timer <= 0 && !z.triggered) {
        z.triggered = true;
        const source = this.findEnemyById(z.sourceId);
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
        loot.x = clamp(loot.x + loot.vx * dt, ROOM_LEFT_PAD, this.roomWidth - ROOM_RIGHT_PAD);
        loot.z += loot.vz * dt;
        loot.vz -= GRAVITY * dt;
        if (loot.z <= 0) {
          loot.z = 0;
          loot.vz = 0;
          loot.vx = 0;
        }
      }

      if (!loot.pickedUp && loot.age > 0.25 && this.player.hp > 0) {
        const dx = this.player.x - loot.x;
        const dy = this.player.y - loot.y;
        const dist = Math.hypot(dx, dy * 1.3);

        // Magnetic loot pull strictly when landed (z === 0 && age >= 0.35):
        // Currency pulls generously within 220px (or room-wide on clear); potions stay within 115px
        // so players never accidentally waste an HP/MP drop from across the arena.
        const isCurrency =
          loot.kind === 'gold' || loot.kind === 'crystals' || loot.kind === 'souls';
        const magnetRange = isCurrency ? 220 : 115;
        const canMagnet =
          loot.z === 0 &&
          loot.age >= 0.35 &&
          (this.roomCleared || this.clearDelayTimer >= 0 || dist <= magnetRange);
        if (canMagnet && dist > 1) {
          const pullSpeed =
            this.roomCleared || this.clearDelayTimer >= 0
              ? 820
              : 480 + (1 - clamp(dist / 220, 0, 1)) * 280;
          const stepDist = Math.min(dist, pullSpeed * dt);
          loot.x = clamp(loot.x + (dx / dist) * stepDist, ROOM_LEFT_PAD, this.roomWidth - ROOM_RIGHT_PAD);
          loot.y = clamp(loot.y + (dy / dist) * stepDist, FLOOR_MIN_Y + 8, FLOOR_MAX_Y - 8);
        }

        const newDist = Math.hypot(this.player.x - loot.x, (this.player.y - loot.y) * 1.3);
        if (newDist <= 78) {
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
        this.audio?.playCoinPickup(this.coinChainCount);
        this.coinChainCount = Math.min(7, this.coinChainCount + 1);
        this.coinChainTimer = 0.55;
        break;
      case 'crystals':
        this.crystalsEarned += loot.amount;
        this.emitText(loot.x, loot.y, 58, `+${loot.amount} 结晶`, '#b46bff', false);
        this.audio?.playCoinPickup(this.coinChainCount);
        this.coinChainCount = Math.min(7, this.coinChainCount + 1);
        this.coinChainTimer = 0.55;
        break;
      case 'souls':
        this.soulsEarned += loot.amount;
        this.emitText(loot.x, loot.y, 58, `+${loot.amount} 灵魂`, '#5ec8ff', false);
        this.audio?.playCoinPickup(this.coinChainCount);
        this.coinChainCount = Math.min(7, this.coinChainCount + 1);
        this.coinChainTimer = 0.55;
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
      x: clamp(x, ROOM_LEFT_PAD + 20, this.roomWidth - ROOM_RIGHT_PAD - 20),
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
    // Player & 2P Co-op Partner deaths are handled by respawn/gameover/auto-revive, NEVER enemy kill/loot pipelines.
    if (victim.isPlayer) return;
    const def = getEnemyDef(victim.enemyId ?? 'goblin');
    const diff = DIFFICULTIES[this.difficultyId] ?? DIFFICULTIES.normal;

    this.kills += 1;
    this.bouncedActorIds.delete(victim.id);
    if (victim.isElite || victim.isBoss) this.elitesKilled += 1;
    if (this.roomMode === 'contra_assault' && !this.sweepingBossAdds) {
      const pts = victim.isBoss
        ? 3000
        : victim.isElite
          ? 500
          : victim.enemyId === 'turret_bunker'
            ? 350
            : 150;
      this.contraScore += pts;
    }
    if (!this.sweepingBossAdds) {
      // Directional knockback death ghost follow-through + elemental shatter burst
      const awayDir: 1 | -1 = victim.x >= this.player.x ? 1 : -1;
      const deathTint =
        victim.freezeTimer > 0 || victim.chillStacks > 0
          ? '#8ce9ff'
          : victim.shockTimer > 0
            ? '#4fd2ff'
            : victim.voidMarkTimer > 0
              ? '#b46bff'
              : victim.bleedTimer > 0
                ? '#ff3b56'
                : this.cosmeticTrail && this.cosmeticTrail.id !== 'default'
                  ? this.cosmeticTrail.primaryColor
                  : '#ffb86c';
      this.emitAfterimageAt(
        victim,
        deathTint,
        victim.x + awayDir * 14,
        victim.y,
        victim.z + 10,
        awayDir * 0.42,
        0.74,
        0.26,
      );
      this.emitAfterimageAt(
        victim,
        deathTint,
        victim.x + awayDir * 36,
        victim.y,
        victim.z + 24,
        awayDir * 0.82,
        0.54,
        0.34,
      );
      this.emitVfx({
        kind: 'impact',
        x: victim.x + awayDir * 8,
        y: victim.y,
        z: victim.z + 44,
        facing: awayDir,
        radius: victim.isBoss ? 120 : victim.isElite ? 76 : 50,
        color: deathTint,
        duration: 0.26,
      });
      this.emitParticles(
        victim.x,
        victim.y,
        victim.z + 46,
        deathTint,
        victim.isBoss ? 16 : victim.isElite ? 11 : 7,
        victim.isBoss ? 260 : 205,
        true,
      );
    }
    if (this.cosmeticTrail && this.cosmeticTrail.id !== 'default' && !this.sweepingBossAdds) {
      this.emitParticles(victim.x, victim.y, victim.z + 48, this.cosmeticTrail.primaryColor, 10, 225, true);
      this.emitParticles(victim.x, victim.y, victim.z + 40, this.cosmeticTrail.secondaryColor, 6, 160, true);
    }
    if (!this.sweepingBossAdds) {
      this.multiKillCount = this.multiKillTimer > 0 ? this.multiKillCount + 1 : 1;
      this.multiKillTimer = 3.2;
      if (this.multiKillCount === 3) {
        this.multiKills += 1;
        this.multiKillBannerLabel = '⚡ 三连斩!';
        this.multiKillBannerTimer = 2.0;
        this.audio?.playSfx('multikill_3');
        this.emitText(this.player.x, this.player.y, this.player.height + 44, '⚡ 三连斩!', '#66f0ff', true);
      } else if (this.multiKillCount === 5) {
        this.multiKills += 1;
        this.crystalsEarned += 5;
        this.multiKillBannerLabel = '🔥 五连屠戮! +5💎';
        this.multiKillBannerTimer = 2.3;
        this.audio?.playSfx('multikill_5');
        this.emitText(this.player.x, this.player.y, this.player.height + 48, '🔥 五连屠戮! +5💎', '#ff9d3b', true);
      } else if (this.multiKillCount >= 8 && (this.multiKillCount - 8) % 3 === 0) {
        this.multiKills += 1;
        this.crystalsEarned += 10;
        this.multiKillBannerLabel = `👑 ${this.multiKillCount} 连无双! +10💎`;
        this.multiKillBannerTimer = 2.6;
        this.audio?.playSfx('epic_fanfare');
        this.emitText(
          this.player.x,
          this.player.y,
          this.player.height + 52,
          `👑 ${this.multiKillCount} 连无双! +10💎`,
          '#ffd24c',
          true,
        );
      }
    }
    if (victim.enemyId) {
      this.killsByEnemy[victim.enemyId] = (this.killsByEnemy[victim.enemyId] ?? 0) + 1;
    }
    const affixes = victim.eliteAffixes ?? [];
    if (affixes.length > 0) this.affixKills += 1;
    for (const a of affixes) if (!this.affixesDefeated.includes(a)) this.affixesDefeated.push(a);
    if (affixes.includes('splitting') && !victim.isSplitChild && !this.sweepingBossAdds) {
      for (const side of [-1, 1]) {
        const child = this.spawnWaveEnemy('goblin', victim.x + side * 60, victim.y + side * 20);
        child.isSplitChild = true;
        child.name = '分裂魔物';
        child.maxHp = Math.max(40, Math.round(victim.maxHp * 0.22));
        child.hp = child.maxHp;
      }
    }
    if (
      (affixes.includes('volatile') || (this.mutatorMods.deathExplode && !victim.isBoss)) &&
      !this.sweepingBossAdds
    ) {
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

    const mutLootMult = 1 + this.mutatorMods.lootMultBonus;
    const gold = Math.round(def.goldReward * diff.goldMult * this.extractionMult * this.relicGoldMult * mutLootMult);
    const crystals = Math.max(
      1,
      Math.round(def.crystalReward * diff.crystalMult * this.extractionMult * this.relicCrystalMult * mutLootMult),
    );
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

      // Immediately sweep leftover boss adds & hazards once all bosses in the room fall
      if (this.roomMode === 'contra_assault') {
      if (!this.contraBossSpawned) return;
      if (this.hasBossAlive()) return;
      // Fortress Boss defeated: sweep leftover escorts cleanly before final clear fanfare
      let leftoverAdds = false;
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (!e.isBoss && e.state !== 'dead' && e.hp > 0) {
          leftoverAdds = true;
          break;
        }
      }
      if (leftoverAdds) {
        this.sweepRemainingBossAdds(this.player.x, this.player.y);
      }
    } else if (this.roomMode === 'boss' && !this.pairLordPending && !this.hasBossAlive()) {
        this.sweepRemainingBossAdds(victim.x, victim.y);
      }
    } else if ((victim.isElite && this.rng() < 0.55) || this.rng() < 0.14) {
      const item = generateEquipmentDrop({
        act: this.act,
        classId: this.classId,
        rng: this.rng,
      });
      this.spawnLoot('equipment', victim.x, victim.y, 1, item);
    }
  }

  private sweepRemainingBossAdds(originX: number, originY: number): void {
    if (this.sweepingBossAdds) return;
    this.sweepingBossAdds = true;
    try {
      // Clear active hazards & boss pylons immediately (mutate life instead of replacing array mid-iteration)
      this.telegraphs = [];
      this.pendingBlasts = [];
      for (const proj of this.projectiles) {
        if (!proj.isPlayerOwned) proj.life = 0;
      }
      for (const prop of this.props) {
        if (prop.kind === 'boss_pylon' && prop.hp > 0) {
          prop.hp = 0;
          this.emitVfx({
            kind: 'impact',
            x: prop.x,
            y: prop.y,
            z: 36,
            radius: 100,
            color: '#ffd84c',
            duration: 0.32,
          });
        }
      }

      let swept = 0;
      for (const minion of [...this.enemies]) {
        if (minion.isBoss || minion.state === 'dead' || minion.hp <= 0) continue;
        minion.hp = 0;
        minion.state = 'dead';
        swept += 1;
        this.emitVfx({
          kind: 'blood_nova',
          x: minion.x,
          y: minion.y,
          z: 24,
          radius: 95,
          color: '#ffd84c',
          duration: 0.34,
        });
        this.emitParticles(minion.x, minion.y, 32, '#ffd84c', 10, 220, true);
        this.handleEnemyKilled(minion);
      }
      if (swept > 0) {
        this.emitText(originX, originY, 185, '首领陨落 · 残敌震散!', '#ffd84c', true);
      }
    } finally {
      this.sweepingBossAdds = false;
    }
  }

  private checkRoomClear(dt: number): void {
    if (this.roomMode === 'training') return;
    if (this.roomCleared || this.gameOverTriggered) return;
    this.updatePairBossArrival();

    if (this.roomMode === 'contra_assault') {
      if (!this.contraBossSpawned) return;
      if (this.hasBossAlive()) return;
      // Fortress Boss defeated: sweep leftover escorts cleanly before final clear fanfare
      let leftoverAdds = false;
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (!e.isBoss && e.state !== 'dead' && e.hp > 0) {
          leftoverAdds = true;
          break;
        }
      }
      if (leftoverAdds) {
        this.sweepRemainingBossAdds(this.player.x, this.player.y);
      }
    } else if (this.roomMode === 'boss' && !this.pairLordPending && !this.hasBossAlive()) {
      let leftoverAdds = false;
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (!e.isBoss && e.state !== 'dead' && e.hp > 0) {
          leftoverAdds = true;
          break;
        }
      }
      if (leftoverAdds) {
        this.sweepRemainingBossAdds(this.player.x, this.player.y);
      }
    }

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.state !== 'dead' && e.hp > 0) return;
    }

    if (this.roomMode === 'hell_pillar') {
      const pillar = this.findAbyssPillar();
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
    } else if (this.roomMode !== 'contra_assault' && this.waveIndex < this.totalWaves) {
      if (this.nextWaveDelayTimer < 0) {
        this.nextWaveDelayTimer = 0.42;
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
        const hpNow = this.player.hp / Math.max(1, this.player.maxHp);
        const waveSecs = Math.max(1, this.runTime - this.waveStartTime);
        const waveDmg = Math.max(0, this.waveStartHpRatio - hpNow);
        this.directorState = computeDirectorState({
          act: this.act,
          layer: this.layer,
          waveIndex: this.waveIndex,
          difficultyId: this.difficultyId,
          roomMode: this.roomMode,
          hpRatio: hpNow,
          potionsHp: this.potions.hp,
          prevWaveSeconds: waveSecs,
          waveDamageTakenPct: waveDmg,
          maxCombo: this.maxCombo,
          runFlowRating: this.runFlowRating,
        });
        this.waveStartTime = this.runTime;
        this.waveStartHpRatio = hpNow;
        if (this.roomMode === 'hero_trial' && this.heroTrialSpec) {
          this.spawnHeroTrialWave(this.waveIndex);
        } else {
          this.spawnCombatWave(this.waveIndex);
        }
      }
      return;
    }

    if (this.clearDelayTimer < 0) {
      // Final kill of the room: brief slow motion so the last hit lands with weight.
      this.clearDelayTimer = 0.65;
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

      // Finalize & reward room trial if achieved
      if (this.roomTrialState && !this.roomTrialState.rewarded) {
        if (
          this.roomTrialState.kind === 'speed' &&
          !this.roomTrialState.failed &&
          this.runTime <= this.roomTrialState.target
        ) {
          this.roomTrialState.completed = true;
        }
        if (this.roomTrialState.completed) {
          this.roomTrialState.rewarded = true;
          this.crystalsEarned += this.roomTrialState.rewardCrystals;
          this.goldEarned += this.roomTrialState.rewardGold;
          this.callbacks.onToast(
            `🏆 ${this.roomTrialState.label} 完成！额外奖励 +${this.roomTrialState.rewardCrystals} 💎 与 +${this.roomTrialState.rewardGold} 金币！`,
            'epic',
          );
          this.audio?.playSfx('coin_pickup');
        }
      }

      const nextFlow = updateRunFlowRating(this.runFlowRating, {
        clearSeconds: this.runTime,
        targetSeconds: this.directorState.targetRoomSec,
        hpLeftRatio: this.player.hp / Math.max(1, this.player.maxHp),
        maxCombo: this.maxCombo,
      });

      const finalRank = pickHigherComboRank(
        this.highestRank,
        computeComboRank(Math.max(this.stylePoints, this.maxCombo * 1.6)),
      );
      const feverClearMult = getComboFeverBonus(finalRank).rewardMult;
      if (feverClearMult > 1.01) {
        const bonusGold = Math.round(this.goldEarned * (feverClearMult - 1));
        const bonusCrystals = Math.round(this.crystalsEarned * (feverClearMult - 1));
        this.goldEarned += bonusGold;
        this.crystalsEarned += bonusCrystals;
        if (bonusGold > 0 || bonusCrystals > 0) {
          this.callbacks.onToast(
            `🔥 ${finalRank} 级华丽度狂热结算：额外奖励 +${bonusGold} 金币${bonusCrystals > 0 ? ` · +${bonusCrystals} 💎` : ''}！`,
            'boon',
          );
        }
      }

      if (this.roomMode === 'contra_assault') {
        const modeDef = getContraSubModeDef(this.contraSubMode);
        this.contraScore = Math.round((this.contraScore + this.contraLives * 1000) * modeDef.scoreMult);
        this.audio?.playSfx('epic_fanfare');
      }

      const payload: CombatRoomClearPayload = {
        roomMode: this.roomMode,
        act: this.act,
        layer: this.layer,
        endlessDepth: this.endlessDepth,
        kills: this.kills,
        elitesKilled: this.elitesKilled,
        maxCombo: this.maxCombo,
        rank: finalRank,
        clearTimeSec: Number(this.runTime.toFixed(2)),
        goldEarned: this.goldEarned,
        crystalsEarned: this.crystalsEarned,
        soulsEarned: this.soulsEarned,
        itemsLooted: [...this.itemsLooted],
        pillarCleared: this.pillarCleared,
        nextFlowRating: nextFlow,
        perfectDodges: this.perfectDodges,
        executes: this.executes,
        staggerBreaks: this.staggerBreaks,
        multiKills: this.multiKills,
        chestsOpened: this.chestsOpened,
        highestRank: finalRank,
        ...(this.roomMode === 'contra_assault'
          ? {
              contraStageIndex: this.contraStageIndex,
              contraScore: this.contraScore,
              contraLivesLeft: this.contraLives,
              contraSubMode: this.contraSubMode,
            }
          : {}),
        ...(this.roomMode === 'hero_trial' && this.heroTrialSpec
          ? {
              heroTrialClass: this.heroTrialSpec.classId,
              heroTrialFloor: this.heroTrialSpec.floor,
            }
          : {}),
        ...(this.activeMutators.length > 0
          ? { endlessMutators: this.activeMutators.map((m) => m.id) }
          : {}),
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
    const particles = this.particles;
    for (let i = 0; i < particles.length; i++) {
      const pt = particles[i];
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

    // Single-pass order-preserving in-place compaction (avoids O(n^2) splice shifts)
    const vfx = this.vfxEvents;
    let w = 0;
    for (let i = 0; i < vfx.length; i++) {
      const ev = vfx[i];
      ev.age += dt;
      if (ev.age < ev.duration) {
        if (w !== i) vfx[w] = ev;
        w++;
      }
    }
    vfx.length = w;

    const decals = this.decals;
    w = 0;
    for (let i = 0; i < decals.length; i++) {
      const d = decals[i];
      d.age += dt;
      if (d.age < d.maxAge) {
        if (w !== i) decals[w] = d;
        w++;
      }
    }
    decals.length = w;

    const texts = this.floatingTexts;
    w = 0;
    for (let i = 0; i < texts.length; i++) {
      const ft = texts[i];
      ft.age += dt;
      ft.z += ft.vy * dt;
      if (ft.age < ft.maxAge) {
        if (w !== i) texts[w] = ft;
        w++;
      }
    }
    texts.length = w;

    const ghosts = this.afterimages;
    w = 0;
    for (let i = 0; i < ghosts.length; i++) {
      const g = ghosts[i];
      g.age += dt;
      if (g.age < g.maxAge) {
        if (w !== i) ghosts[w] = g;
        w++;
      }
    }
    ghosts.length = w;
  }

  private updateActorSpriteKey(actor: Actor): void {
    if (actor.isPlayer && actor.classId) {
      const sprites = getClassDef(actor.classId).sprites;
      if (actor.state === 'attack') {
        const move = getAnyMoveDef(actor.moveId);
        const inWindup = move ? actor.moveTimer < move.activeStart * 0.85 : false;
        if (move?.id.endsWith('_n4') && !inWindup) {
          // 4th combo finisher snaps dramatically into the signature skill silhouette
          actor.spriteKey = sprites.skill;
        } else if (inWindup && move?.kind === 'normal') {
          actor.spriteKey = move.id.endsWith('_n2') ? sprites.walk2 : sprites.walk1;
        } else {
          actor.spriteKey = sprites.attack;
        }
      } else if (actor.state === 'skill') {
        const move = getAnyMoveDef(actor.moveId);
        const inSkillCoil =
          move && move.kind !== 'awakening' && move.activeStart >= 0.12 && actor.moveTimer < move.activeStart * 0.65;
        actor.spriteKey = inSkillCoil ? sprites.attack : sprites.skill;
      } else if (actor.state === 'jump' || actor.z > 4) {
        actor.spriteKey = this.airSlamActive ? sprites.attack : actor.vz > 120 ? sprites.walk1 : sprites.walk2;
      } else if (actor.state === 'walk' || actor.state === 'dash') {
        // Alternate walk1 <-> walk2 smoothly mid-stride without blinking back to idle
        actor.spriteKey = actor.walkPhase % 2 === 0 ? sprites.walk1 : sprites.walk2;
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

  private syncAllActorsBuf(): Actor[] {
    const buf = this.allActorsBuf;
    buf.length = 0;
    buf.push(this.player);
    if (this.coopPartner) {
      buf.push(this.coopPartner);
    }
    for (let i = 0; i < this.enemies.length; i++) {
      buf.push(this.enemies[i]);
    }
    return buf;
  }

  private getAiContext(aggroMult: number, maxAttackTokens: number): AiContext {
    if (!this.aiCtxCache) {
      this.aiCtxCache = {
        player: this.player,
        enemies: this.enemies,
        aggroMult,
        maxAttackTokens,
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
          const resolvedBanner =
            boss.enemyId === 'boss_abyss_lord' && boss.bossVariant === 'projection'
              ? phase === 2
                ? BOSS_VARIANT_META.projection.phase2Banner
                : phase === 3
                  ? BOSS_VARIANT_META.projection.phase3Banner
                  : bannerText
              : bannerText;
          this.announceWave(resolvedBanner, 2.3);
          this.shakeTimer = Math.max(this.shakeTimer, 0.35);
          this.playSfxCue('boss_enrage');
          this.emitVfx({
            kind: 'boss_enrage',
            x: boss.x,
            y: boss.y,
            z: 48,
            radius: phase >= 3 ? 250 : 195,
            color:
              boss.bossVariant === 'projection'
                ? '#5ce6ff'
                : phase >= 3
                  ? '#ff2a55'
                  : '#ff8a2b',
            duration: 0.62,
          });
          const leftAnchor = clamp(boss.x - 280, ROOM_LEFT_PAD + 160, this.roomWidth - ROOM_RIGHT_PAD - 360);
          const rightAnchor = clamp(boss.x + 280, ROOM_LEFT_PAD + 360, this.roomWidth - ROOM_RIGHT_PAD - 160);
          if (boss.enemyId === 'boss_tau') {
            if (phase === 2) {
              this.spawnWaveEnemy('lugaru', leftAnchor, FLOOR_MIN_Y + 42);
              this.spawnWaveEnemy('lugaru', rightAnchor, FLOOR_MAX_Y - 42);
            } else if (phase === 3) {
              this.spawnWaveEnemy('elite_lugaru', leftAnchor, (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5);
              this.spawnWaveEnemy('goblin_thrower', rightAnchor, FLOOR_MIN_Y + 40);
              this.spawnWaveEnemy('goblin_thrower', rightAnchor, FLOOR_MAX_Y - 40);
            }
          } else if (boss.enemyId === 'boss_abyss_lord') {
            if (phase === 2) {
              this.spawnWaveEnemy('abyss_demon', leftAnchor, FLOOR_MIN_Y + 46);
              this.spawnWaveEnemy('lugaru', rightAnchor, FLOOR_MAX_Y - 44);
              if (this.act >= 2) {
                const pylonX = clamp(
                  boss.x + (boss.x > this.roomWidth * 0.5 ? -260 : 260),
                  320,
                  this.roomWidth - 320,
                );
                this.spawnProp('boss_pylon', pylonX, (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5);
                this.emitVfx({
                  kind: 'void_rift',
                  x: pylonX,
                  y: (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5,
                  z: 20,
                  radius: 120,
                  color: '#b46bff',
                  duration: 0.6,
                });
                this.callbacks.onToast('虚空充能柱降临！击碎可重创领主韧性并打断强化！', 'epic');
              }
            } else if (phase === 3) {
              this.spawnWaveEnemy('abyss_demon', leftAnchor, FLOOR_MIN_Y + 44);
              this.spawnWaveEnemy('abyss_demon', rightAnchor, FLOOR_MAX_Y - 44);
              if (this.act >= 2) {
                const midY = (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5;
                this.spawnProp('boss_pylon', 680, midY - 36);
                this.spawnProp('boss_pylon', 1280, midY + 36);
                this.callbacks.onToast('双生虚空充能柱现世！优先击碎瓦解领主霸体！', 'epic');
              }
            }
          }
        },
      };
    }
    this.aiCtxCache.player = this.player;
    this.aiCtxCache.enemies = this.enemies;
    this.aiCtxCache.aggroMult = aggroMult;
    this.aiCtxCache.maxAttackTokens = maxAttackTokens;
    return this.aiCtxCache;
  }

  private buildCombatContext(): CombatContext {
    this.syncAllActorsBuf();
    if (!this.combatCtxCache) {
      const cancelSourceTelegraphs = (victim: Actor) => {
        for (let i = this.telegraphs.length - 1; i >= 0; i--) {
          if (this.telegraphs[i].sourceId === victim.id && !this.telegraphs[i].triggered) {
            this.telegraphs.splice(i, 1);
          }
        }
      };
      this.combatCtxCache = {
        actors: this.allActorsBuf,
        mods: this.mods,
        aspectId: this.aspectId,
        assistMode: this.assistMode,
        feverCritBonus: getComboFeverBonus(this.comboRank).critRateBonus,
        relicIds: this.relicIds,
        relicFx: this.cachedRelicFx,
        bossArmorExposed: this.contraBossArmorBroken,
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
        playSfx: (name) => {
          if (
            name === 'hit_light' ||
            name === 'hit_heavy' ||
            name === 'hit_crit' ||
            name === 'combo_finisher'
          ) {
            if (this.hitSfxCooldown > 0) return;
            this.hitSfxCooldown = 0.045;
            const pitchMult = 1 + Math.min(0.28, this.comboCount * 0.009);
            this.playSfxCue(name, { pitchMult });
            return;
          }
          this.playSfxCue(name);
        },
        addShake: (dur) => {
          this.shakeTimer = Math.max(this.shakeTimer, dur);
        },
        addCombo: (hits, styleGain) => {
          this.comboCount += hits;
          this.comboTimer = COMBO_DECAY_SEC;
          this.maxCombo = Math.max(this.maxCombo, this.comboCount);
          this.stylePoints += styleGain;
          this.comboRank = computeComboRank(this.stylePoints);
          this.highestRank = pickHigherComboRank(this.highestRank, this.comboRank);
          const fever = getComboFeverBonus(this.comboRank);
          if (fever.tier > this.lastFeverTier) {
            this.lastFeverTier = fever.tier;
            if (fever.tier >= 2) {
              this.audio?.playSfx('combo_fever');
              this.emitParticles(this.player.x, this.player.y, this.player.z + 60, fever.color, 16, 250, true);
              this.emitText(
                this.player.x,
                this.player.y,
                this.player.height + 36,
                `🔥 ${fever.rank} · ${fever.label}!`,
                fever.color,
                true,
              );
            }
          }
        },
        onActorKilled: (victim) => this.handleEnemyKilled(victim),
        onDamageDealt: (dmg, defender) => {
          if (this.roomMode === 'training' && !defender.isPlayer) {
            this.trainingTracker.recordHit(this.simTime, dmg, this.comboCount);
          }
        },
        onStaggerBreak: (victim) => {
          this.staggerBreaks += 1;
          cancelSourceTelegraphs(victim);
        },
        onStaggerExecute: (victim) => {
          this.executes += 1;
          cancelSourceTelegraphs(victim);
          this.triggerSlowmo(0.24);
          // Refund 30% of every active skill cooldown & +20% awakening gauge!
          for (const key of Object.keys(this.player.skillCooldowns)) {
            const next = this.player.skillCooldowns[key] * 0.7;
            if (next <= 0.05) delete this.player.skillCooldowns[key];
            else this.player.skillCooldowns[key] = Math.round(next * 100) / 100;
          }
          this.player.awakeningCharge = clamp(this.player.awakeningCharge + 20, 0, 100);
          this.spawnLoot('gold', victim.x - 16, victim.y, 26 + this.act * 10);
          this.spawnLoot('crystals', victim.x + 16, victim.y, victim.isBoss ? 8 : 4);
          this.callbacks.onHaptic?.([24, 30, 48]);
        },
        onChannelInterrupt: cancelSourceTelegraphs,
      };
    }
    this.combatCtxCache.mods = this.mods;
    this.combatCtxCache.aspectId = this.aspectId;
    this.combatCtxCache.assistMode = this.assistMode;
    this.combatCtxCache.feverCritBonus = getComboFeverBonus(this.comboRank).critRateBonus;
    this.combatCtxCache.relicIds = this.relicIds;
    this.combatCtxCache.relicFx = this.cachedRelicFx;
    this.combatCtxCache.bossArmorExposed = this.contraBossArmorBroken;
    return this.combatCtxCache;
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
      const ang = this.vfxRng() * Math.PI * 2;
      const spd = (0.35 + this.vfxRng() * 0.85) * speed;
      spawnParticleInPool(this.particles, MAX_PARTICLES, {
        x,
        y,
        z,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.45,
        vz: 80 + this.vfxRng() * speed * 0.9,
        size: 3 + this.vfxRng() * 4,
        color,
        alpha: 0.92,
        life: 0.28 + this.vfxRng() * 0.25,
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

  private emitAfterimageAt(
    actor: Actor,
    tint: string,
    x: number,
    y: number,
    z: number,
    tiltRad: number,
    alpha: number,
    maxAge: number,
  ): void {
    if (this.afterimages.length >= MAX_AFTERIMAGES) {
      this.afterimages.shift();
    }
    this.afterimages.push({
      x,
      y,
      z,
      facing: actor.facing,
      spriteKey: actor.spriteKey,
      tint,
      alpha,
      age: 0,
      maxAge,
      tiltRad,
      skewX: -actor.facing * 0.14,
      scaleX: 1.06,
      scaleY: 0.94,
    });
  }

  private emitAfterimage(actor: Actor, tint: string): void {
    if (this.afterimages.length >= MAX_AFTERIMAGES) {
      this.afterimages.shift();
    }
    const isDiving = actor.isPlayer && this.airSlamActive && actor.z > 6;
    const isDash = actor.state === 'dash';
    const isStrike = actor.state === 'attack' || actor.state === 'skill';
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
      tiltRad: isDiving
        ? actor.facing * 0.26
        : isDash
          ? actor.facing * 0.12
          : isStrike
            ? actor.facing * 0.14
            : 0,
      skewX: isDiving
        ? -actor.facing * 0.14
        : isDash
          ? -actor.facing * 0.17
          : isStrike
            ? -actor.facing * 0.18
            : 0,
      scaleX: isDiving ? 0.84 : isDash ? 1.1 : isStrike ? 1.14 : 1,
      scaleY: isDiving ? 1.2 : isDash ? 0.92 : isStrike ? 0.9 : 1,
    });
  }

  private hasBossAlive(): boolean {
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.isBoss && e.hp > 0 && e.state !== 'dead') return true;
    }
    return false;
  }

  public getNavigationState(preResolvedPillar?: DestructibleProp | null): CombatNavigationState {
    const pillar = preResolvedPillar !== undefined ? preResolvedPillar : this.findAbyssPillar();
    if (this.roomMode === 'contra_assault' && !this.roomCleared && this.clearDelayTimer < 0) {
      let inViewEnemies = 0;
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (e.state === 'dead' || e.hp <= 0) continue;
        if (e.x >= this.cameraX - 40 && e.x <= this.cameraX + STAGE_W + 40) {
          inViewEnemies++;
        }
      }
      if (!this.contraBossSpawned && this.contraActiveLockZoneId === null && inViewEnemies === 0) {
        return {
          phase: 'advance',
          objectiveText: `🔥 ${this.contraCheckpointLabel || this.contraStage?.shortName || '突袭推进'} · 向右推进强攻要塞 ▶`,
          showGoBanner: true,
          goDirection: 'right',
          goTitle: 'GO ❯❯',
          goSubtitle: '向右推进突破防线 · 击落红胶囊获取强化武器',
          showExitPortal: false,
          offscreenLeft: 0,
          offscreenRight: 0,
          pillarTarget: null,
        };
      }
    }
    return computeCombatNavigation({
      enemies: this.enemies,
      pillar,
      cameraX: this.cameraX,
      viewportW: STAGE_W,
      waveIndex: this.waveIndex,
      totalWaves: this.totalWaves,
      roomMode: this.roomMode,
      nextWaveDelayTimer: this.nextWaveDelayTimer,
      clearDelayTimer: this.clearDelayTimer,
      roomCleared: this.roomCleared,
    });
  }

  public getSnapshot(scene: SceneId = 'combat'): GameSnapshot {
    let bossActor: Actor | null = null;
    let fallbackBoss: Actor | null = null;
    let enemiesAlive = 0;
    const enemies = this.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const alive = e.hp > 0 && e.state !== 'dead';
      if (alive) enemiesAlive++;
      if (e.isBoss) {
        if (alive && !bossActor) bossActor = e;
        else if (!fallbackBoss) fallbackBoss = e;
      }
    }
    if (!bossActor) bossActor = fallbackBoss;

    const pillar = this.findAbyssPillar();

    let particlesActive = 0;
    const particles = this.particles;
    for (let i = 0; i < particles.length; i++) {
      if (particles[i].active) particlesActive++;
    }

    let urgentTelegraph = false;
    const telegraphs = this.telegraphs;
    const px = this.player.x;
    const py = this.player.y;
    for (let i = 0; i < telegraphs.length; i++) {
      const z = telegraphs[i];
      if (z.triggered || z.timer > 0.72) continue;
      if (z.kind === 'circle') {
        const dx = px - z.x;
        const dy = (py - z.y) * 1.4;
        const r = z.radius + 36;
        if (dx * dx + dy * dy <= r * r) {
          urgentTelegraph = true;
          break;
        }
      } else if (
        Math.abs(px - z.x) <= z.width * 0.5 + 32 &&
        Math.abs(py - z.y) <= z.height * 0.5 + 24
      ) {
        urgentTelegraph = true;
        break;
      }
    }

    const classDef = getClassDef(this.classId);
    const f = getComboFeverBonus(this.comboRank);
    const awkMoveId = classDef.skills[4]?.moveId ?? '';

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
      stylePoints: Math.round(this.stylePoints * 10) / 10,
      runTime: Math.round(this.runTime * 100) / 100,
      simTime: Math.round(this.simTime * 100) / 100,
      waveIndex: this.waveIndex,
      totalWaves: this.totalWaves,
      waveBannerText: this.waveBannerText,
      waveBannerTimer: Math.round(this.waveBannerTimer * 100) / 100,
      potions: { hp: this.potions.hp, mp: this.potions.mp },
      potionCooldown: Math.round(this.potionCooldown * 100) / 100,
      player: {
        id: this.player.id,
        classId: this.classId,
        name: this.player.name,
        x: Math.round(this.player.x * 10) / 10,
        y: Math.round(this.player.y * 10) / 10,
        z: Math.round(this.player.z * 10) / 10,
        facing: this.player.facing,
        hp: this.player.hp,
        maxHp: this.player.maxHp,
        mp: Math.round(this.player.mp),
        maxMp: this.player.maxMp,
        atk: Math.round(this.player.atk * (1 + this.mods.atkPct)),
        critRate:
          Math.round(
            clamp(
              this.player.critRate + this.mods.critRateBonus + f.critRateBonus,
              0,
              0.95,
            ) * 1000,
          ) / 1000,
        state: this.player.state,
        spriteKey: this.player.spriteKey,
        walkPhase: this.player.walkPhase,
        awakeningCharge: Math.round(this.player.awakeningCharge * 10) / 10,
        weaponEnhanceLevel: this.player.weaponEnhanceLevel,
        comboStep: this.player.comboStep,
        comboMax: classDef.comboMoves.length,
        airComboCount: this.airComboCount,
        dodgeCooldown: Math.round((this.player.dodgeCooldown ?? 0) * 100) / 100,
        perfectDodgeBuffTimer: Math.round((this.player.perfectDodgeBuffTimer ?? 0) * 100) / 100,
        skillCooldowns: { ...this.player.skillCooldowns },
        activeSets: {
          mazhan: this.mods.activeSets.mazhan ?? 0,
          youhun: this.mods.activeSets.youhun ?? 0,
          tianyu: this.mods.activeSets.tianyu ?? 0,
          xinghe: this.mods.activeSets.xinghe ?? 0,
          shenghui: this.mods.activeSets.shenghui ?? 0,
          yingsha: this.mods.activeSets.yingsha ?? 0,
          ronghe: this.mods.activeSets.ronghe ?? 0,
        },
      },
      boss: bossActor
        ? {
            id: bossActor.id,
            enemyId: bossActor.enemyId ?? 'boss_tau',
            name: bossActor.name,
            subtitle: this.resolveBossSubtitle(bossActor),
            hp: bossActor.hp,
            maxHp: bossActor.maxHp,
            hpBars: bossActor.hpBars ?? 5,
            phase: bossActor.bossPhase ?? 1,
            portrait: getEnemyDef(bossActor.enemyId ?? 'boss_tau').portrait,
            toughness: Math.round(bossActor.toughness ?? 0),
            toughnessMax: Math.round(bossActor.toughnessMax ?? 0),
            staggerBreakTimer: Math.round((bossActor.staggerBreakTimer ?? 0) * 100) / 100,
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
      enemiesAlive,
      boonIds: this.boonIds.slice(),
      duoIds: this.duoIds.slice(),
      elementCounts: {
        blood: this.elementCounts.blood,
        thunder: this.elementCounts.thunder,
        frost: this.elementCounts.frost,
        void: this.elementCounts.void,
      },
      counts: {
        particlesActive,
        decals: this.decals.length,
        loots: this.loots.length,
        projectiles: this.projectiles.length,
      },
      director: {
        label: this.directorState.label,
        hpMult: this.directorState.hpMult,
        atkMult: this.directorState.atkMult,
        maxTokens: this.directorState.maxAttackTokens,
        targetRoomSec: this.directorState.targetRoomSec,
      },
      coachHint: computeCombatHint({
        touchLayout: this.touchLayout,
        urgentTelegraph,
        hpRatio: this.player.hp / Math.max(1, this.player.maxHp),
        potionsHp: this.potions.hp,
        potionCooldown: this.potionCooldown,
        awakeningCharge: this.player.awakeningCharge,
        awakeningOnCd: (this.player.skillCooldowns[awkMoveId] ?? 0) > 0,
        roomMode: this.roomMode,
        pillarAlive: Boolean(pillar && pillar.hp > 0),
        pillarActivated: Boolean(pillar?.activated),
        bossPhase: bossActor?.bossPhase ?? 1,
        waveBannerTimer: this.waveBannerTimer,
      }),
      navigation: this.getNavigationState(pillar),
      roomTrial: this.roomTrialState
        ? {
            label: this.roomTrialState.label,
            progress:
              this.roomTrialState.completed
                ? '达成!'
                : this.roomTrialState.failed
                  ? '已超时'
                  : this.roomTrialState.kind === 'speed'
                    ? `${Math.max(0, this.roomTrialState.target - this.runTime).toFixed(1)}s`
                    : `${Math.min(this.roomTrialState.target, this.maxCombo)}/${this.roomTrialState.target}`,
            completed: this.roomTrialState.completed,
            failed: this.roomTrialState.failed,
          }
        : null,
      aspectId: this.aspectId,
      roomTheme: this.roomTheme,
      fever: {
        tier: f.tier,
        label: f.label,
        shortLabel: f.shortLabel,
        color: f.color,
        atkSpeedPct: f.atkSpeedPct,
        critRateBonus: f.critRateBonus,
        rewardMult: f.rewardMult,
      },
      multiKill:
        this.multiKillBannerTimer > 0 && this.multiKillBannerLabel
          ? {
              count: this.multiKillCount,
              label: this.multiKillBannerLabel,
              timer: Math.round(this.multiKillBannerTimer * 100) / 100,
            }
          : null,
      contra:
        this.roomMode === 'contra_assault' && this.contraStage
          ? {
              stageIndex: this.contraStageIndex,
              stageName: this.contraStage.name,
              lives: this.contraLives,
              maxLives: this.contraMaxLives,
              score: this.contraScore,
              weapon: this.contraWeapon,
              weaponLevel: this.contraWeaponLevel,
              barrierTimer: Math.round(this.contraBarrierTimer * 10) / 10,
              progressPct: clamp(
                Math.round(
                  (this.player.x / Math.max(1, this.contraStage.boss.triggerX)) * 100,
                ),
                0,
                100,
              ),
              stageWidth: this.roomWidth,
              bossActive: this.contraBossSpawned && this.hasBossAlive(),
              checkpointLabel: this.contraCheckpointLabel,
              subMode: this.contraSubMode,
              reserveWeapon: this.contraReserveWeapon,
              novaBombs: this.contraNovaBombs,
              maxNovaBombs: CONTRA_MAX_BOMBS,
              aimAngleDeg: this.contraAimAngleDeg,
              crouching: this.contraCrouching,
              rescues: this.contraRescues,
              bossArmorPct:
                bossActor && (bossActor.shieldMax ?? 0) > 0
                  ? Math.max(0, Math.min(100, Math.round(((bossActor.shieldHp ?? 0) / Math.max(1, bossActor.shieldMax ?? 1)) * 100)))
                  : 0,
              arcadeStageOffset: this.contraArcadeStageOffset,
            }
          : null,
      contraPlatforms: this.contraPlatforms.length > 0 ? this.contraPlatforms : undefined,
      contraHazards: this.contraHazards.length > 0 ? this.contraHazards : undefined,
      contraRescuePods: this.contraRescuePods.length > 0 ? this.contraRescuePods : undefined,
      roomHazards: this.roomHazards.length > 0 ? this.roomHazards : undefined,
      activeMutators: this.activeMutators.length > 0 ? this.activeMutators : undefined,
      activeRelicIds: this.relicIds.length > 0 ? this.relicIds : undefined,
      coopPartner: this.coopPartner
        ? {
            classId: this.coopPartner.classId ?? 'gunner',
            name: this.coopPartner.name,
            hp: Math.max(0, Math.round(this.coopPartner.hp)),
            maxHp: Math.max(1, Math.round(this.coopPartner.maxHp)),
            mp: Math.max(0, Math.round(this.coopPartner.mp)),
            maxMp: Math.max(1, Math.round(this.coopPartner.maxMp)),
            alive: this.coopPartner.hp > 0 && this.coopPartner.state !== 'dead',
            reviveTimer: Math.round(this.coopPartnerReviveTimer * 10) / 10,
            weapon: this.coopPartnerWeapon,
            controlMode: this.coopConfig?.controlMode ?? 'ai_buddy',
          }
        : null,
      training:
        this.roomMode === 'training'
          ? this.trainingTracker.getSnapshot(this.simTime, this.trainingDummyMoving)
          : null,
    };
  }

  private resolveBossSubtitle(boss: Actor): string {
    const eid = boss.enemyId ?? 'boss_tau';
    if (eid === 'boss_abyss_lord' && boss.bossVariant === 'projection') {
      return BOSS_VARIANT_META.projection.title;
    }
    return BOSS_SUBTITLES[eid] ?? '深渊领主';
  }

  // ==========================================================================
  // Training Arena (演武场) Interactive Controls (v3.2.0)
  // ==========================================================================

  public trainingFillUlt(): void {
    this.player.awakeningCharge = 100;
    this.player.mp = this.player.maxMp;
    this.prevAwakeningReady = true;
    this.audio?.playSfx('awakening_ready');
    this.emitVfx({
      kind: 'cast_ring',
      x: this.player.x,
      y: this.player.y,
      z: 6,
      radius: 108,
      color: '#ffd84c',
      duration: 0.45,
    });
    this.emitText(this.player.x, this.player.y, this.player.height + 28, '⚡ 觉醒满能!', '#ffd84c', true);
  }

  public trainingResetCooldowns(): void {
    this.player.skillCooldowns = {};
    this.player.dodgeCooldown = 0;
    this.player.mp = this.player.maxMp;
    this.audio?.playSfx('skill_ready');
    this.emitText(this.player.x, this.player.y, this.player.height + 24, '✨ 冷却已重置', '#6ef7ff', false);
  }

  public trainingToggleMovingDummy(): boolean {
    this.trainingDummyMoving = !this.trainingDummyMoving;
    this.audio?.playSfx('ui_click');
    this.emitText(
      this.player.x,
      this.player.y,
      this.player.height + 24,
      this.trainingDummyMoving ? '🎯 木桩移动：开启' : '🎯 木桩移动：静止',
      '#e2e8f0',
      false,
    );
    return this.trainingDummyMoving;
  }

  public trainingResetStats(): void {
    this.trainingTracker.reset();
    this.comboCount = 0;
    this.maxCombo = 0;
    this.stylePoints = 0;
    this.comboRank = 'D';
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.enemyId === 'training_dummy') {
        e.hp = e.maxHp;
        if ((e.toughnessMax ?? 0) > 0) e.toughness = e.toughnessMax;
        e.staggerBreakTimer = 0;
      }
    }
    this.audio?.playSfx('ui_click');
  }

  // ==========================================================================
  // Iron Assault (99-Stage Tactical Side-Scroller), Boss AI, Hazards & 2P Co-op
  // ==========================================================================

  private getSupportingPlatformZ(actor: Actor): number {
    if (this.contraPlatforms.length === 0 || this.contraDropThroughTimer > 0) return 0;
    let bestZ = 0;
    for (let i = 0; i < this.contraPlatforms.length; i++) {
      const plat = this.contraPlatforms[i];
      if (
        actor.x >= plat.x - 14 &&
        actor.x <= plat.x + plat.width + 14 &&
        actor.y >= plat.yMin - 18 &&
        actor.y <= plat.yMax + 18 &&
        Math.abs(actor.z - plat.z) <= 8 &&
        plat.z > bestZ
      ) {
        bestZ = plat.z;
      }
    }
    return bestZ;
  }

  private getPlatformLandingZ(actor: Actor): number {
    if (this.contraPlatforms.length === 0 || this.contraDropThroughTimer > 0) return 0;
    let bestZ = 0;
    for (let i = 0; i < this.contraPlatforms.length; i++) {
      const plat = this.contraPlatforms[i];
      if (
        actor.x >= plat.x - 14 &&
        actor.x <= plat.x + plat.width + 14 &&
        actor.y >= plat.yMin - 18 &&
        actor.y <= plat.yMax + 18 &&
        actor.z >= plat.z - 6 &&
        plat.z > bestZ
      ) {
        bestZ = plat.z;
      }
    }
    return bestZ;
  }

  public swapContraWeapon(): boolean {
    if (this.roomMode !== 'contra_assault') return false;
    if (!this.contraReserveWeapon) return false;
    const prev = this.contraWeapon;
    this.contraWeapon = this.contraReserveWeapon;
    this.contraReserveWeapon = prev;
    this.contraWeaponLevel = 1;
    const meta = CONTRA_POWERUP_META[this.contraWeapon];
    this.emitVfx({
      kind: 'cast_ring',
      x: this.player.x,
      y: this.player.y,
      z: this.player.z + 6,
      radius: 72,
      color: meta.color,
      duration: 0.34,
    });
    this.emitText(this.player.x, this.player.y, this.player.z + 150, `🔁 切换 ${meta.label}`, meta.color, true);
    this.audio?.playSfx('coin_pickup');
    return true;
  }

  public triggerNovaBomb(): boolean {
    if (
      this.roomMode !== 'contra_assault' ||
      this.contraNovaBombs <= 0 ||
      this.player.hp <= 0 ||
      this.roomCleared
    ) {
      return false;
    }
    this.contraNovaBombs = Math.max(0, this.contraNovaBombs - 1);
    const combatCtx = this.buildCombatContext();
    const midY = (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5;
    const centerX = this.cameraX + STAGE_W * 0.5;

    // Clear all enemy projectiles & pending telegraphs
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      if (!pr.isPlayerOwned) {
        this.projVzMap.delete(pr.id);
        this.projectiles.splice(i, 1);
      }
    }
    this.telegraphs = [];
    this.player.invulnTimer = Math.max(this.player.invulnTimer, 1.25);

    this.emitVfx({
      kind: 'nova_bomb',
      x: centerX,
      y: midY,
      z: 80,
      radius: 760,
      color: '#38e8ff',
      duration: 0.65,
    });
    this.emitParticles(this.player.x, this.player.y, this.player.z + 70, '#38e8ff', 28, 340, true);
    this.shakeTimer = Math.max(this.shakeTimer, 0.38);
    this.audio?.playSfx('barrel_explode');
    this.emitText(this.player.x, this.player.y, this.player.z + 175, '💥 破晓清屏轰炸!', '#38e8ff', true);
    this.callbacks.onToast(`💥 破晓清屏轰炸！剩余核弹 ×${this.contraNovaBombs}`, 'epic');
    this.callbacks.onHaptic?.([22, 34, 48]);

    const bombDmg = Math.max(260, Math.round(this.player.atk * (1 + this.mods.atkPct) * 6.5));
    const minX = this.cameraX - 80;
    const maxX = this.cameraX + STAGE_W + 160;
    for (const enemy of [...this.enemies]) {
      if (enemy.state === 'dead' || enemy.hp <= 0) continue;
      if (enemy.x < minX || enemy.x > maxX) continue;
      applyRawElementDamage(combatCtx, this.player, enemy, bombDmg, '#38e8ff');
      if (enemy.toughness !== undefined) {
        applyToughnessDamage(combatCtx, enemy, 85);
      }
    }
    for (let ci = this.contraCapsules.length - 1; ci >= 0; ci--) {
      const cap = this.contraCapsules[ci];
      if (cap.x >= minX && cap.x <= maxX) {
        this.popContraCapsule(ci);
      }
    }
    for (let ri = 0; ri < this.contraRescuePods.length; ri++) {
      const pod = this.contraRescuePods[ri];
      if (!pod.rescued && pod.x >= minX && pod.x <= maxX) {
        pod.hp = 0;
        this.rescueContraPod(pod);
      }
    }
    return true;
  }

  private rescueContraPod(pod: ContraRescuePod): void {
    if (pod.rescued) return;
    pod.rescued = true;
    pod.hp = 0;
    this.contraRescues += 1;
    this.contraScore += 500;
    this.emitVfx({
      kind: 'rescue_beam',
      x: pod.x,
      y: pod.y,
      z: 20,
      radius: 96,
      color: '#5ef2ff',
      duration: 0.56,
    });
    this.emitParticles(pod.x, pod.y, 60, '#5ef2ff', 16, 230, true);
    this.audio?.playSfx('coin_pickup');

    if (pod.reward === 'bomb') {
      if (this.contraNovaBombs < CONTRA_MAX_BOMBS) {
        this.contraNovaBombs += 1;
        this.emitText(pod.x, pod.y, 140, '📦 救援补给 · 清屏核弹 +1!', '#38e8ff', true);
        this.callbacks.onToast(`📦 破舱救援成功！获得清屏核弹 +1（当前 ×${this.contraNovaBombs}）`, 'boon');
      } else {
        this.contraScore += 800;
        this.emitText(pod.x, pod.y, 140, '📦 救援补给 · +1300 分!', '#ffd24c', true);
      }
    } else if (pod.reward === 'heal') {
      const heal = Math.max(40, Math.round(this.player.maxHp * 0.35));
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
      this.emitText(pod.x, pod.y, 140, `📦 救援医疗 +${heal} HP!`, '#52e088', true);
      this.callbacks.onToast(`📦 破舱救援成功！恢复 ${heal} 点生命与 +500 分！`, 'boon');
    } else {
      this.contraScore += 1000;
      this.emitText(pod.x, pod.y, 140, '📦 战术情报 +1500 分!', '#ffd24c', true);
      this.callbacks.onToast('📦 破舱救援成功！夺取战术情报 +1500 分！', 'epic');
    }
  }

  private setupContraStage(): void {
    const stage = this.contraStage ?? getContraStage(this.contraStageIndex);
    this.contraStage = stage;
    const modeDef = getContraSubModeDef(this.contraSubMode);
    this.contraMaxLives = modeDef.startingLives;
    this.totalWaves = stage.ambushZones.length + 1;
    this.waveIndex = 1;
    this.contraLives = clamp(
      this.contraInitialCarryover.lives ?? this.contraMaxLives,
      1,
      this.contraMaxLives,
    );
    this.contraScore = Math.max(0, this.contraInitialCarryover.score ?? 0);
    this.contraWeapon = this.contraInitialCarryover.weapon ?? null;
    this.contraReserveWeapon = this.contraInitialCarryover.reserveWeapon ?? null;
    this.contraWeaponLevel = 1;
    this.contraBarrierTimer = 0;
    this.contraNovaBombs = clamp(
      this.contraInitialCarryover.bombs ?? Math.max(2, CONTRA_START_BOMBS),
      0,
      CONTRA_MAX_BOMBS,
    );
    this.contraAimAngleDeg = 0;
    this.contraCrouching = false;
    this.contraRescues = 0;
    this.contraBossArmorBroken = false;
    this.contraDropThroughTimer = 0;
    this.contraHazardDamageCd = 0;
    this.contraFireCooldown = 0;
    this.contraCapsules = [];
    this.contraDrops = [];
    this.contraPlatforms = stage.platforms.map((p) => ({ ...p }));
    this.contraHazards = stage.hazards.map((h) => ({ ...h }));
    this.contraRescuePods = stage.rescuePods.map((r) => ({ ...r }));
    this.contraTriggeredZones.clear();
    this.contraTriggeredCapsules.clear();
    this.contraBossSpawned = false;
    this.contraBossPhase2EscortsSpawned = false;
    this.contraActiveLockZoneId = null;
    this.contraCameraLockX = null;
    this.contraCheckpointLabel = stage.shortName;

    // Place destructible armored barricades along the 5400px advance corridor
    for (const bar of stage.barricades) {
      const prop = this.spawnProp('barricade', bar.x, bar.y);
      prop.hp = bar.hp;
      prop.maxHp = bar.hp;
      if (bar.label) prop.name = bar.label;
    }

    // Place fortified immobile bunkers / turrets along the stage
    for (const tur of stage.turrets) {
      const e = this.spawnEnemy(tur.enemyId, tur.x, tur.y);
      e.hp = Math.max(80, Math.round(e.hp * stage.hpMult));
      e.maxHp = e.hp;
      e.atk = Math.max(8, Math.round(e.atk * stage.atkMult));
    }

    // Scatter supply crates along the corridor so melee & ranged heroes can stay topped off
    const crateSpots = [720, 1860, 3120, 4120];
    for (const cx of crateSpots) {
      this.spawnProp('crate', cx, FLOOR_MIN_Y + 26 + this.rng() * 120);
    }

    // Spawn an opening patrol right ahead so combat kicks off within 1 second
    const opening = this.spawnEnemy('assault_trooper', 840, (FLOOR_MIN_Y + FLOOR_MAX_Y) * 0.5);
    opening.hp = Math.max(60, Math.round(opening.hp * stage.hpMult));
    opening.maxHp = opening.hp;
    opening.atk = Math.max(6, Math.round(opening.atk * stage.atkMult));

    const modeTag = this.contraSubMode === 'standard' ? '' : ` [${modeDef.name}]`;
    this.announceWave(`🔥 ${stage.name}${modeTag} · ${stage.subtitle}`, 2.5);
  }

  private updateContraStage(dt: number, _combatCtx: CombatContext): void {
    const stage = this.contraStage;
    if (!stage) return;

    if (this.contraFireCooldown > 0) {
      this.contraFireCooldown = Math.max(0, this.contraFireCooldown - dt);
    }
    if (this.contraHazardDamageCd > 0) {
      this.contraHazardDamageCd = Math.max(0, this.contraHazardDamageCd - dt);
    }
    if (this.contraBarrierTimer > 0) {
      this.contraBarrierTimer = Math.max(0, this.contraBarrierTimer - dt);
      this.player.invulnTimer = Math.max(this.player.invulnTimer, 0.12);
    }

    const px = this.player.x;
    const py = this.player.y;
    const pz = this.player.z;

    // 0. Tick stage hazards (laser_gate / bombardment / hover_mine)
    for (let hi = 0; hi < this.contraHazards.length; hi++) {
      const hz = this.contraHazards[hi];
      const wasActive = hz.active;
      hz.timer = (hz.timer + dt) % Math.max(0.5, hz.period);
      hz.active = hz.timer < hz.activeDuration;
      if (!wasActive && hz.active && hz.x >= this.cameraX - 120 && hz.x <= this.cameraX + STAGE_W + 120) {
        this.emitVfx({
          kind: 'hazard_eruption',
          x: hz.x,
          y: hz.y,
          z: hz.kind === 'hover_mine' ? 38 : 14,
          radius: Math.max(56, hz.width * 0.6),
          color: hz.kind === 'laser_gate' ? '#ff3b56' : hz.kind === 'hover_mine' ? '#ffd24c' : '#ff6b3d',
          duration: 0.36,
        });
      }
      if (hz.active && this.contraHazardDamageCd <= 0 && this.player.invulnTimer <= 0 && this.player.hp > 0) {
        const hit =
          hz.kind === 'laser_gate'
            ? Math.abs(px - hz.x) <= hz.width * 0.5 + 16 && pz < 115
            : hz.kind === 'hover_mine'
              ? Math.abs(px - hz.x) <= hz.width * 0.5 + 24 && Math.abs(py - hz.y) <= 64 && pz < 92
              : Math.abs(px - hz.x) <= hz.width * 0.5 + 22 && Math.abs(py - hz.y) <= 74 && pz < 70;
        if (hit) {
          this.contraHazardDamageCd = 0.68;
          const mitigation = 100 / (100 + this.player.def * 2.2);
          const reduction = Math.max(0.25, 1 - this.mods.dmgReductionPct - (this.assistMode ? 0.3 : 0));
          const dmg = Math.max(6, Math.round(hz.damage * mitigation * reduction));
          this.player.hp = Math.max(0, this.player.hp - absorbWithManaBarrier(this.player, dmg));
          this.player.flashTimer = 0.14;
          this.hurtFlashTimer = 0.25;
          this.shakeTimer = Math.max(this.shakeTimer, 0.18);
          this.emitText(px, py, pz + this.player.height + 16, `-${dmg}`, '#ff4d6d', true);
          this.audio?.playSfx('hit_heavy');
        }
      }
    }

    // 1. Trigger ambush zones as player advances rightward
    for (const zone of stage.ambushZones) {
      if (this.contraTriggeredZones.has(zone.id)) continue;
      if (px >= zone.triggerX) {
        this.contraTriggeredZones.add(zone.id);
        this.contraCheckpointLabel = zone.checkpointLabel;
        this.waveIndex = Math.min(this.totalWaves, this.contraTriggeredZones.size + 1);
        for (const sp of zone.spawns) {
          const e = this.spawnWaveEnemy(sp.enemyId, sp.x, sp.y);
          e.hp = Math.max(60, Math.round(e.hp * stage.hpMult));
          e.maxHp = e.hp;
          e.atk = Math.max(6, Math.round(e.atk * stage.atkMult));
          if (sp.isElite) e.isElite = true;
        }
        if (zone.lockCameraX != null) {
          this.contraActiveLockZoneId = zone.id;
          this.contraCameraLockX = zone.lockCameraX;
          this.announceWave(`⚔️ ${zone.checkpointLabel} · 歼灭伏兵突破防线!`, 2.0);
        } else {
          this.emitText(this.player.x, this.player.y, 165, `▶ ${zone.checkpointLabel}`, '#ffd24c', false);
        }
      }
    }

    // 2. Release ambush camera lock once all enemies in the active zone are cleared
    if (this.contraActiveLockZoneId !== null && !this.contraBossSpawned) {
      const lockX = this.contraCameraLockX ?? this.cameraX;
      let localAlive = 0;
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (e.state === 'dead' || e.hp <= 0) continue;
        if (e.x >= lockX - 120 && e.x <= lockX + STAGE_W + 240) {
          localAlive++;
        }
      }
      if (localAlive === 0) {
        this.contraActiveLockZoneId = null;
        this.contraCameraLockX = null;
        this.contraScore += 400;
        this.announceWave('突破成功！继续向右 ❯❯', 1.8);
        this.emitText(this.player.x, this.player.y, 165, '+400 突破防线!', '#52e088', true);
        this.audio?.playSfx('coin_pickup');
      }
    }

    // 3. Trigger Stage Mech Boss (+ Boss Armor Shield!)
    if (!this.contraBossSpawned && px >= stage.boss.triggerX) {
      this.contraBossSpawned = true;
      this.contraActiveLockZoneId = 'boss';
      this.contraCameraLockX = stage.boss.arenaLockX;
      this.contraCheckpointLabel = stage.boss.name;
      this.waveIndex = this.totalWaves;
      const boss = this.spawnEnemy(stage.boss.enemyId, stage.boss.spawnX, stage.boss.spawnY);
      boss.name = stage.boss.name;
      boss.hp = Math.max(300, Math.round(boss.hp * stage.boss.hpMult));
      boss.maxHp = boss.hp;
      boss.atk = Math.max(12, Math.round(boss.atk * stage.boss.atkMult));
      if (stage.boss.armorRatio > 0) {
        boss.shieldMax = Math.max(120, Math.round(boss.maxHp * stage.boss.armorRatio));
        boss.shieldHp = boss.shieldMax;
        this.contraBossArmorBroken = false;
      }
      this.audio?.playBgm('boss');
      this.playSfxCue('boss_warning');
      this.shakeTimer = Math.max(this.shakeTimer, 0.32);
      this.announceWave(`🚨 WARNING · ${stage.boss.name} 出现!`, 2.6);
    }

    // 4. Boss Armor Shield Break & Phase-2 Escorts
    if (this.contraBossSpawned) {
      let bossActor: Actor | null = null;
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (e.isBoss && e.hp > 0 && e.state !== 'dead') {
          bossActor = e;
          break;
        }
      }
      if (
        bossActor &&
        !this.contraBossArmorBroken &&
        (bossActor.shieldMax ?? 0) > 0 &&
        (bossActor.shieldHp ?? 0) <= 0
      ) {
        this.contraBossArmorBroken = true;
        this.contraScore += 1000;
        this.emitVfx({
          kind: 'shield_break',
          x: bossActor.x,
          y: bossActor.y,
          z: bossActor.height * 0.45,
          radius: 190,
          color: '#38e8ff',
          duration: 0.54,
        });
        this.emitParticles(bossActor.x, bossActor.y, bossActor.height * 0.45, '#38e8ff', 22, 300, true);
        this.shakeTimer = Math.max(this.shakeTimer, 0.28);
        this.audio?.playSfx('stagger_break');
        this.emitText(bossActor.x, bossActor.y, bossActor.height + 24, '🛡️ 装甲击破! +1000', '#38e8ff', true);
        this.callbacks.onToast('🛡️ 破甲成功！首领核心暴露（承受 +30% 伤害）！', 'epic');
      }
      if (
        !this.contraBossPhase2EscortsSpawned &&
        stage.boss.phase2Escorts &&
        stage.boss.phase2Escorts.length > 0 &&
        bossActor &&
        bossActor.hp <= bossActor.maxHp * 0.55
      ) {
        this.contraBossPhase2EscortsSpawned = true;
        for (const esc of stage.boss.phase2Escorts) {
          const e = this.spawnWaveEnemy(esc.enemyId, esc.x, esc.y);
          e.hp = Math.max(60, Math.round(e.hp * stage.hpMult));
          e.maxHp = e.hp;
          e.atk = Math.max(6, Math.round(e.atk * stage.atkMult));
          if (esc.isElite) e.isElite = true;
        }
        this.callbacks.onToast('⚠️ 要塞警报！堡垒增援部队空降介入！', 'warn');
      }
    }

    // 5. Spawn & step Flying Red Weapon Capsules
    for (const capDef of stage.capsules) {
      if (this.contraTriggeredCapsules.has(capDef.id)) continue;
      if (px >= capDef.triggerX) {
        this.contraTriggeredCapsules.add(capDef.id);
        this.contraCapsules.push({
          id: this.allocId(),
          x: Math.max(capDef.spawnX, this.cameraX + STAGE_W - 30),
          y: capDef.baseY,
          baseY: capDef.baseY,
          z: capDef.z,
          vx: capDef.vx,
          age: 0,
          hp: Math.max(1, capDef.hp),
          powerup: capDef.powerup,
        });
      }
    }

    const playerActiveMelee =
      (this.player.state === 'attack' || this.player.state === 'skill') &&
      this.player.hp > 0;
    for (let i = this.contraCapsules.length - 1; i >= 0; i--) {
      const cap = this.contraCapsules[i];
      cap.age += dt;
      cap.x += cap.vx * dt;
      cap.y = clamp(cap.baseY + Math.sin(cap.age * 4.2) * 34, FLOOR_MIN_Y + 12, FLOOR_MAX_Y - 12);
      cap.z = 148 + Math.sin(cap.age * 5.6) * 24;

      if (cap.x < this.cameraX - 240 || cap.age > 18) {
        this.contraCapsules.splice(i, 1);
        continue;
      }

      // Allow melee swings / jump slashes / skills to also pop capsules in reach
      if (
        playerActiveMelee &&
        Math.abs(cap.x - (this.player.x + this.player.facing * 56)) <= 125 &&
        Math.abs(cap.y - this.player.y) <= 84
      ) {
        cap.hp -= 1;
        if (cap.hp <= 0) {
          this.popContraCapsule(i);
        }
      }
    }

    // 6. Step bouncing Power-Up Drops & pickup checks
    for (let i = this.contraDrops.length - 1; i >= 0; i--) {
      const drop = this.contraDrops[i];
      drop.age += dt;
      if (drop.z > 0 || drop.vz !== 0) {
        drop.x = clamp(drop.x + drop.vx * dt, ROOM_LEFT_PAD + 20, this.roomWidth - ROOM_RIGHT_PAD - 20);
        drop.z += drop.vz * dt;
        drop.vz -= GRAVITY * dt;
        if (drop.z <= 0) {
          drop.z = 0;
          if (Math.abs(drop.vz) > 260) {
            drop.vz = 185;
            drop.vx *= 0.45;
          } else {
            drop.vz = 0;
            drop.vx = 0;
          }
        }
      }

      if (
        !drop.pickedUp &&
        this.player.hp > 0 &&
        Math.abs(this.player.x - drop.x) <= 68 &&
        Math.abs(this.player.y - drop.y) <= 52 &&
        Math.abs(this.player.z - drop.z) <= 105
      ) {
        this.pickupContraDrop(drop);
        this.contraDrops.splice(i, 1);
        continue;
      }

      if (drop.age > 20) {
        this.contraDrops.splice(i, 1);
      }
    }
  }

  private popContraCapsule(index: number): void {
    const cap = this.contraCapsules[index];
    if (!cap) return;
    this.contraCapsules.splice(index, 1);
    this.contraScore += 250;
    const meta = CONTRA_POWERUP_META[cap.powerup];
    this.emitVfx({
      kind: 'capsule_burst',
      x: cap.x,
      y: cap.y,
      z: cap.z,
      radius: 78,
      color: meta.color,
      duration: 0.38,
    });
    this.emitParticles(cap.x, cap.y, cap.z, meta.color, 14, 240, true);
    this.emitText(cap.x, cap.y, cap.z + 30, `+250 [${meta.shortBadge}]!`, meta.color, true);
    this.audio?.playSfx('impact_heavy');
    this.contraDrops.push({
      id: this.allocId(),
      x: cap.x,
      y: cap.y,
      z: Math.max(40, cap.z),
      vz: 280,
      vx: 36,
      kind: cap.powerup,
      age: 0,
      pickedUp: false,
    });
  }

  private pickupContraDrop(drop: ContraPowerupDrop): void {
    drop.pickedUp = true;
    const meta = CONTRA_POWERUP_META[drop.kind];
    if (drop.kind === 'barrier') {
      this.contraBarrierTimer = CONTRA_BARRIER_DURATION;
      this.player.invulnTimer = Math.max(this.player.invulnTimer, CONTRA_BARRIER_DURATION);
      this.contraScore += 350;
      this.emitText(this.player.x, this.player.y, 160, '🛡️ [B] 无敌护盾 8秒!', meta.color, true);
      this.callbacks.onToast('🛡️ 拾取 [B] 无敌护盾（8秒绝对无敌）！', 'boon');
    } else {
      if (this.contraWeapon === drop.kind) {
        this.contraWeaponLevel = Math.min(2, this.contraWeaponLevel + 1);
      } else {
        if (this.contraWeapon) {
          this.contraReserveWeapon = this.contraWeapon;
        }
        this.contraWeapon = drop.kind;
        this.contraWeaponLevel = 1;
      }
      this.contraScore += 300;
      const lvTag = this.contraWeaponLevel >= 2 ? ' Lv.2 (+25%)' : '';
      const swapHint = this.contraReserveWeapon ? `（[R] 切备用 ${CONTRA_POWERUP_META[this.contraReserveWeapon].shortBadge}）` : '';
      this.emitText(this.player.x, this.player.y, 160, `🔥 ${meta.label}${lvTag}!`, meta.color, true);
      this.callbacks.onToast(`🔥 装备强化武器：${meta.label}${lvTag}${swapHint}！`, 'epic');
    }
    this.emitVfx({
      kind: 'cast_ring',
      x: this.player.x,
      y: this.player.y,
      z: 4,
      radius: 86,
      color: meta.color,
      duration: 0.4,
    });
    this.emitParticles(this.player.x, this.player.y, 60, meta.color, 12, 220, true);
    this.audio?.playSfx('coin_pickup');
  }

  private fireContraWeapon(actor: Actor, weaponId: ContraWeaponId): void {
    const def = CONTRA_WEAPON_DEFS[weaponId];
    const lvlMult = this.contraWeaponLevel >= 2 ? 1.25 : 1;
    this.contraFireCooldown = Math.max(0.08, def.fireInterval * 0.72);
    const element: ElementTag =
      weaponId === 'laser' ? 'thunder' : weaponId === 'fire' || weaponId === 'spread' ? 'blood' : 'thunder';
    const aimDeg = actor.id === this.player.id ? this.contraAimAngleDeg : 0;
    const aimRad = (aimDeg * Math.PI) / 180;

    for (let i = 0; i < def.anglesDeg.length; i++) {
      const fanRad = (def.anglesDeg[i] * Math.PI) / 180;
      const horizSpeed = Math.cos(aimRad) * def.speed;
      const speedX = Math.cos(fanRad) * horizSpeed;
      const speedY = Math.sin(fanRad) * def.speed * 0.65;
      const speedZ = -Math.sin(aimRad) * def.speed * 0.85;
      this.spawnProjectile(actor, {
        speed: Math.abs(speedX) < 35 && aimDeg !== 0 ? 45 : speedX,
        vy: speedY,
        vz: speedZ,
        radius: def.projectileRadius,
        color: def.color,
        life: def.projectileLife,
        pierce: def.pierce > 0,
        dmgMult: def.damageMult * lvlMult,
        element,
        sourceMoveId: `contra_${weaponId}`,
        sourceMoveKind: 'normal',
        knockbackX: weaponId === 'fire' ? 140 : 65,
        launchZ: weaponId === 'fire' ? 90 : 0,
        hitstun: 0.2,
        hitstop: weaponId === 'laser' ? 0.018 : 0.01,
        contraSplashRadius: def.splashRadius,
        contraVfx: def.vfx,
      });
    }

    if (weaponId === 'laser') {
      this.emitVfx({
        kind: 'laser_beam',
        x: actor.x + actor.facing * 48,
        y: actor.y,
        z: actor.z + actor.height * (this.contraCrouching ? 0.28 : 0.48),
        facing: actor.facing,
        angle: aimRad,
        radius: 360,
        color: def.color,
        duration: 0.24,
      });
      this.audio?.playSfx('lightning');
    } else if (weaponId === 'fire') {
      this.audio?.playSfx('magic_cast');
    } else {
      this.audio?.playSfx('slash_light');
    }
  }

  // --------------------------------------------------------------------------
  // Hero Trial Waves, Biome Room Hazards, Endless Mutators & 2P Co-op Partner
  // --------------------------------------------------------------------------

  private spawnHeroTrialWave(waveNum: number): void {
    const spec = this.heroTrialSpec;
    if (!spec) return;
    const waveDef = spec.waves[Math.max(0, Math.min(spec.waves.length - 1, waveNum - 1))];
    if (!waveDef) return;
    let idx = 0;
    const spanY = Math.max(40, FLOOR_MAX_Y - FLOOR_MIN_Y - 64);
    for (const entry of waveDef.enemies) {
      for (let c = 0; c < entry.count; c++) {
        const spawnX = clamp(
          940 + (idx % 4) * 145 + (this.rng() - 0.5) * 60,
          ROOM_LEFT_PAD + 140,
          this.roomWidth - ROOM_RIGHT_PAD - 100,
        );
        const spawnY = clamp(
          FLOOR_MIN_Y + 32 + ((idx * 0.37) % 1) * spanY,
          FLOOR_MIN_Y + 18,
          FLOOR_MAX_Y - 18,
        );
        const enemy =
          waveNum === 1
            ? this.spawnEnemy(entry.id, spawnX, spawnY)
            : this.spawnWaveEnemy(entry.id, spawnX, spawnY);
        if (entry.isElite) enemy.isElite = true;
        idx++;
      }
    }
    this.announceWave(
      `🏛️ ${spec.towerName} ${spec.title} · 第 ${waveNum}/${this.totalWaves} 波`,
      2.2,
    );
  }

  private updateRoomHazards(dt: number, combatCtx: CombatContext): void {
    if (this.roomHazardTickCd > 0) {
      this.roomHazardTickCd = Math.max(0, this.roomHazardTickCd - dt);
    }
    if (this.roomHazardEnemyTickCd > 0) {
      this.roomHazardEnemyTickCd = Math.max(0, this.roomHazardEnemyTickCd - dt);
    }
    let hitAnyEnemyThisTick = false;
    const p = this.player;
    for (let i = 0; i < this.roomHazards.length; i++) {
      const hz = this.roomHazards[i];
      const isPool = hz.kind === 'poison_pool' || hz.kind === 'ice_patch';
      if (!isPool) {
        const wasActive = hz.active;
        hz.timer = (hz.timer + dt) % Math.max(1.5, hz.period);
        hz.active = hz.timer >= hz.period - 1.25;
        if (!wasActive && hz.active) {
          this.emitVfx({
            kind: 'hazard_eruption',
            x: hz.x,
            y: hz.y,
            z: 14,
            radius: hz.radius * 1.15,
            color:
              hz.kind === 'lava_geyser'
                ? '#ff6b3d'
                : hz.kind === 'arc_pylon'
                  ? '#4fd2ff'
                  : '#b46bff',
            duration: 0.45,
          });
        }
      } else {
        hz.active = true;
      }

      if (!hz.active || this.roomCleared || this.clearDelayTimer >= 0) continue;

      if (hz.kind === 'void_well' && p.hp > 0 && p.z < 50) {
        const dist = Math.hypot(p.x - hz.x, (p.y - hz.y) * 1.35);
        if (dist <= hz.radius * 1.45 && dist > 14) {
          applyPullForce(p, hz.x, hz.y, hz.radius * 1.45, 95, dt);
        }
      }

      if (this.roomHazardTickCd <= 0 && p.hp > 0 && p.invulnTimer <= 0 && p.z < (isPool ? 22 : 55)) {
        const dist = Math.hypot(p.x - hz.x, (p.y - hz.y) * 1.35);
        if (dist <= hz.radius) {
          this.roomHazardTickCd = isPool ? 0.9 : 0.72;
          if (hz.kind === 'ice_patch') {
            p.chillTimer = Math.max(p.chillTimer, 1.4);
          } else {
            const baseDmg = hz.kind === 'poison_pool' ? 14 + this.act * 5 : 22 + this.act * 8;
            const dmg = Math.max(4, Math.round(baseDmg * (this.assistMode ? 0.6 : 1)));
            p.hp = Math.max(0, p.hp - absorbWithManaBarrier(p, dmg));
            p.flashTimer = 0.1;
            this.emitText(p.x, p.y, p.height + 14, `-${dmg}`, hz.kind === 'poison_pool' ? '#52e088' : '#ff7a33', false);
          }
        }
      }

      // Environmental hazards also chip enemies standing inside (throttled by dedicated cooldown)
      if (this.roomHazardEnemyTickCd <= 0 && hz.kind !== 'ice_patch') {
        for (let ei = 0; ei < this.enemies.length; ei++) {
          const e = this.enemies[ei];
          if (e.state === 'dead' || e.hp <= 0 || e.isBoss || e.z > 40) continue;
          if (Math.hypot(e.x - hz.x, (e.y - hz.y) * 1.35) <= hz.radius) {
            applyRawElementDamage(combatCtx, this.player, e, 16 + this.act * 6, '#ff9d3b');
            hitAnyEnemyThisTick = true;
          }
        }
      }
    }
    if (hitAnyEnemyThisTick) {
      this.roomHazardEnemyTickCd = 0.65;
    }
  }

  private updateEndlessMutators(dt: number): void {
    if (!this.mutatorMods.meteorStorm || this.roomCleared || this.clearDelayTimer >= 0) return;
    let aliveCount = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].hp > 0 && this.enemies[i].state !== 'dead') {
        aliveCount++;
        break;
      }
    }
    if (aliveCount === 0) return;
    this.endlessMeteorTimer -= dt;
    if (this.endlessMeteorTimer <= 0) {
      this.endlessMeteorTimer = 4.4;
      const mx = clamp(
        this.player.x + (this.rng() - 0.5) * 180,
        ROOM_LEFT_PAD + 70,
        this.roomWidth - ROOM_RIGHT_PAD - 70,
      );
      const my = clamp(
        this.player.y + (this.rng() - 0.5) * 80,
        FLOOR_MIN_Y + 20,
        FLOOR_MAX_Y - 20,
      );
      const meteorDmg = Math.round(32 + this.endlessDepth * 5);
      this.pendingBlasts.push({ x: mx, y: my, timer: 1.05, radius: 92, dmg: meteorDmg });
      this.telegraphs.push({
        id: this.allocId(),
        kind: 'circle',
        x: mx,
        y: my,
        radius: 92,
        width: 184,
        height: 184,
        timer: 1.05,
        duration: 1.05,
        color: '#ff7a33',
        dmgMult: 0,
        sourceId: -1,
        triggered: false,
      });
    }
  }

  private createCoopPartner(classId: ClassId): Actor {
    const def = getClassDef(classId);
    const maxHp = Math.max(120, Math.round(this.player.maxHp * 0.85));
    const maxMp = Math.max(80, Math.round(def.maxMp));
    const atk = Math.max(14, Math.round(this.player.atk * 0.85));
    return {
      id: this.allocId(),
      isPlayer: true,
      isCoopPartner: true,
      classId,
      name: `${def.name} (P2)`,
      x: clamp(this.player.x - 68, ROOM_LEFT_PAD + 30, this.roomWidth - ROOM_RIGHT_PAD - 30),
      y: clamp(this.player.y + 28, FLOOR_MIN_Y + 12, FLOOR_MAX_Y - 12),
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      facing: 1,
      width: 62,
      depth: 38,
      height: 152,
      hp: maxHp,
      maxHp,
      mp: maxMp,
      maxMp,
      atk,
      def: def.baseDef,
      critRate: def.critRate,
      critDmg: def.critDmg,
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
      invulnTimer: 0.6,
      superArmorTimer: 0,
      superArmor: false,
      awakeningCharge: 0,
      skillCooldowns: {},
      walkDistAccum: 0,
      walkPhase: 0,
      animTime: 0,
      spriteKey: def.sprites.idle,
      flashTimer: 0,
      weaponEnhanceLevel: this.player.weaponEnhanceLevel,
      bleedTimer: 0,
      bleedDps: 0,
      bleedStacks: 0,
      shockTimer: 0,
      chillStacks: 0,
      chillTimer: 0,
      freezeTimer: 0,
      voidMarkTimer: 0,
      dodgeCooldown: 0,
      perfectDodgeBuffTimer: 0,
    };
  }

  private updateCoopPartner(
    dt: number,
    p2Input: InputState | undefined,
    combatCtx: CombatContext,
  ): void {
    const partner = this.coopPartner;
    if (!partner || !partner.classId) return;
    const classDef = getClassDef(partner.classId);

    // Handle downed auto-revive timer (8s)
    if (partner.hp <= 0) {
      partner.state = 'dead';
      partner.vx = 0;
      partner.vy = 0;
      if (this.coopPartnerReviveTimer <= 0) {
        this.coopPartnerReviveTimer = 8.0;
        this.emitText(partner.x, partner.y, 130, 'P2 倒下 · 8s 后自动复苏', '#7dd3fc', true);
      } else {
        this.coopPartnerReviveTimer = Math.max(0, this.coopPartnerReviveTimer - dt);
        if (this.coopPartnerReviveTimer <= 0) {
          partner.hp = Math.round(partner.maxHp * 0.65);
          partner.mp = partner.maxMp;
          partner.state = 'idle';
          partner.x = clamp(this.player.x - 56, ROOM_LEFT_PAD + 30, this.roomWidth - ROOM_RIGHT_PAD - 30);
          partner.y = this.player.y;
          partner.z = 0;
          partner.invulnTimer = 2.0;
          this.emitVfx({
            kind: 'rescue_beam',
            x: partner.x,
            y: partner.y,
            z: 10,
            radius: 88,
            color: '#38e8ff',
            duration: 0.48,
          });
          this.emitText(partner.x, partner.y, 150, 'P2 重返战场!', '#38e8ff', true);
        }
      }
      return;
    }

    partner.mp = Math.min(partner.maxMp, partner.mp + 6 * dt);
    if (this.coopPartnerAiCd > 0) this.coopPartnerAiCd = Math.max(0, this.coopPartnerAiCd - dt);
    if (this.coopPartnerSkillCd > 0) this.coopPartnerSkillCd = Math.max(0, this.coopPartnerSkillCd - dt);
    if (this.coopPartnerDashTimer > 0) {
      this.coopPartnerDashTimer = Math.max(0, this.coopPartnerDashTimer - dt);
    }
    if ((partner.dodgeCooldown ?? 0) > 0) {
      partner.dodgeCooldown = Math.max(0, (partner.dodgeCooldown ?? 0) - dt);
    }

    const canAct =
      partner.freezeTimer <= 0 &&
      partner.hitstunTimer <= 0 &&
      partner.state !== 'hitstun' &&
      partner.state !== 'knockdown';

    if (canAct && this.coopConfig?.controlMode === 'local_2p' && p2Input) {
      const atkEdge = p2Input.attack && !this.coopPartnerPrevInput.attack;
      const jumpEdge = p2Input.jump && !this.coopPartnerPrevInput.jump;
      const dashEdge = p2Input.dash && !this.coopPartnerPrevInput.dash;
      const skillEdge = Boolean(p2Input.skill) && !Boolean(this.coopPartnerPrevInput.skill);
      const inMove = partner.state === 'attack' || partner.state === 'skill';
      if (!inMove) {
        if (this.coopPartnerDashTimer > 0) {
          partner.state = 'dash';
          partner.vx *= Math.pow(0.45, dt);
          partner.vy *= Math.pow(0.45, dt);
        } else if (skillEdge && this.coopPartnerSkillCd <= 0) {
          const sk = getAnyMoveDef(classDef.skills[0]?.moveId);
          if (sk) {
            const rx = (p2Input.right ? 1 : 0) - (p2Input.left ? 1 : 0);
            if (rx !== 0) partner.facing = rx > 0 ? 1 : -1;
            this.startActorMove(partner, sk);
            this.coopPartnerSkillCd = 4.5;
          }
        } else if (dashEdge && (partner.dodgeCooldown ?? 0) <= 0) {
          let rx = (p2Input.right ? 1 : 0) - (p2Input.left ? 1 : 0);
          let ry = (p2Input.down ? 1 : 0) - (p2Input.up ? 1 : 0);
          const mag = Math.hypot(rx, ry);
          if (mag > 1) {
            rx /= mag;
            ry /= mag;
          }
          if (rx !== 0) partner.facing = rx > 0 ? 1 : -1;
          this.coopPartnerDashTimer = 0.24;
          partner.dodgeCooldown = 0.7;
          partner.invulnTimer = Math.max(partner.invulnTimer, 0.25);
          partner.vx = (rx !== 0 ? rx : partner.facing) * classDef.dashSpeed * 1.1;
          partner.vy = ry * classDef.moveSpeedY * 1.15;
          partner.state = 'dash';
          this.emitAfterimage(partner, '#38e8ff');
        } else if (atkEdge || p2Input.attack) {
          if (this.coopPartnerSkillCd <= 0 && p2Input.dash) {
            const sk = getAnyMoveDef(classDef.skills[0]?.moveId);
            if (sk) {
              this.startActorMove(partner, sk);
              this.coopPartnerSkillCd = 4.5;
            }
          } else {
            const stepIdx = partner.comboStep % classDef.comboMoves.length;
            const mv = getAnyMoveDef(classDef.comboMoves[stepIdx]);
            if (mv) {
              partner.comboStep = (stepIdx + 1) % classDef.comboMoves.length;
              this.startActorMove(partner, mv);
            }
          }
        } else {
          if (jumpEdge && partner.z <= 2) {
            partner.vz = classDef.jumpVz;
            partner.state = 'jump';
          }
          let rx = (p2Input.right ? 1 : 0) - (p2Input.left ? 1 : 0);
          let ry = (p2Input.down ? 1 : 0) - (p2Input.up ? 1 : 0);
          const rawMag = Math.hypot(rx, ry);
          if (rawMag > 1) {
            rx /= rawMag;
            ry /= rawMag;
          }
          if (rx !== 0) partner.facing = rx > 0 ? 1 : -1;
          partner.vx = rx * classDef.moveSpeedX;
          partner.vy = ry * classDef.moveSpeedY;
          if (partner.z <= 2) partner.state = rx !== 0 || ry !== 0 ? 'walk' : 'idle';
        }
      }
      this.coopPartnerPrevInput.left = p2Input.left;
      this.coopPartnerPrevInput.right = p2Input.right;
      this.coopPartnerPrevInput.up = p2Input.up;
      this.coopPartnerPrevInput.down = p2Input.down;
      this.coopPartnerPrevInput.jump = p2Input.jump;
      this.coopPartnerPrevInput.attack = p2Input.attack;
      this.coopPartnerPrevInput.dash = p2Input.dash;
      this.coopPartnerPrevInput.skill = Boolean(p2Input.skill);
    } else if (canAct && partner.state !== 'attack' && partner.state !== 'skill') {
      // Smart AI Buddy: leash near P1, engage nearest alive enemy, weave class skills
      let target: Actor | null = null;
      let bestDist = 760;
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (e.state === 'dead' || e.hp <= 0) continue;
        const d = Math.hypot(e.x - partner.x, (e.y - partner.y) * 1.35);
        if (d < bestDist) {
          bestDist = d;
          target = e;
        }
      }
      const distToP1 = Math.hypot(this.player.x - partner.x, this.player.y - partner.y);
      if (distToP1 > 440 || !target) {
        const goalX = this.player.x - this.player.facing * 72;
        const goalY = clamp(this.player.y + 24, FLOOR_MIN_Y + 14, FLOOR_MAX_Y - 14);
        const dx = goalX - partner.x;
        const dy = goalY - partner.y;
        if (Math.hypot(dx, dy) > 46) {
          partner.facing = dx >= 0 ? 1 : -1;
          partner.vx = Math.sign(dx) * classDef.moveSpeedX * (distToP1 > 340 ? 1.15 : 0.88);
          partner.vy = Math.abs(dy) > 14 ? Math.sign(dy) * classDef.moveSpeedY * 0.85 : 0;
          partner.state = 'walk';
        } else {
          partner.vx = 0;
          partner.vy = 0;
          partner.state = 'idle';
        }
      } else {
        const isRanged = classDef.archetype === 'ranged';
        const engageX = isRanged ? 320 : 108;
        const dx = target.x - partner.x;
        const dy = target.y - partner.y;
        partner.facing = dx >= 0 ? 1 : -1;
        if (Math.abs(dx) <= engageX && Math.abs(dy) <= 68 && this.coopPartnerAiCd <= 0) {
          partner.vx = 0;
          partner.vy = 0;
          if (this.coopPartnerSkillCd <= 0 && classDef.skills.length > 0) {
            const slotIdx = this.rng() < 0.5 ? 0 : Math.min(1, classDef.skills.length - 1);
            const sk = getAnyMoveDef(classDef.skills[slotIdx]?.moveId);
            if (sk) {
              this.startActorMove(partner, sk);
              this.coopPartnerSkillCd = 4.8 + this.rng() * 1.6;
              this.coopPartnerAiCd = 0.45;
            }
          } else {
            const stepIdx = partner.comboStep % classDef.comboMoves.length;
            const mv = getAnyMoveDef(classDef.comboMoves[stepIdx]);
            if (mv) {
              partner.comboStep = (stepIdx + 1) % classDef.comboMoves.length;
              this.startActorMove(partner, mv);
              this.coopPartnerAiCd = isRanged ? 0.34 : 0.24;
            }
          }
        } else {
          const desiredX = Math.abs(dx) > engageX ? Math.sign(dx) : 0;
          partner.vx = desiredX * classDef.moveSpeedX * 0.94;
          partner.vy = Math.abs(dy) > 22 ? Math.sign(dy) * classDef.moveSpeedY * 0.9 : 0;
          partner.state = desiredX !== 0 || partner.vy !== 0 ? 'walk' : 'idle';
        }
      }
    }

    // Keep P2 inside camera viewport during Iron Assault arena locks
    if (this.roomMode === 'contra_assault' && this.contraCameraLockX !== null) {
      partner.x = clamp(partner.x, this.cameraX + 42, this.cameraX + STAGE_W - 42);
    }

    this.stepActorMotionAndMove(partner, dt, combatCtx);
    tickActorStatuses(combatCtx, partner, this.player, dt);
    this.updateActorSpriteKey(partner);
  }

  private updateContraAndFortressAi(_dt: number): void {
    const player = this.player;
    if (player.state === 'dead' || player.hp <= 0) return;

    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      if (enemy.state === 'dead' || enemy.hp <= 0) continue;
      if (enemy.freezeTimer > 0 || enemy.state === 'hitstun' || enemy.state === 'knockdown') {
        continue;
      }

      if (enemy.enemyId === 'turret_bunker') {
        enemy.vx = 0;
        enemy.vy = 0;
        if (enemy.state === 'walk') enemy.state = 'idle';
        const dx = player.x - enemy.x;
        const dy = player.y - enemy.y;
        enemy.facing = dx >= 0 ? 1 : -1;
        if (
          enemy.state !== 'attack' &&
          enemy.state !== 'skill' &&
          (enemy.aiCooldown ?? 0) <= 0 &&
          Math.abs(dx) <= 760 &&
          Math.abs(dy) <= 165
        ) {
          const moveId = this.rng() < 0.65 ? 'e_turret_burst' : 'e_turret_salvo';
          const m = getAnyMoveDef(moveId);
          if (m) {
            this.startActorMove(enemy, m);
            enemy.aiCooldown = 1.65 + this.rng() * 0.65;
          }
        }
        continue;
      }

      if (enemy.enemyId === 'assault_trooper') {
        if (enemy.state === 'attack' || enemy.state === 'skill') continue;
        const dx = player.x - enemy.x;
        const dy = player.y - enemy.y;
        const absDx = Math.abs(dx);
        const absDy = Math.abs(dy);
        enemy.facing = dx >= 0 ? 1 : -1;
        if (
          (enemy.aiCooldown ?? 0) <= 0 &&
          absDx <= 540 &&
          absDy <= 76
        ) {
          enemy.vx = 0;
          enemy.vy = 0;
          const moveId = absDx < 230 && this.rng() < 0.45 ? 'e_trooper_dash_shot' : 'e_trooper_rifle';
          const m = getAnyMoveDef(moveId);
          if (m) {
            this.startActorMove(enemy, m);
            enemy.aiCooldown = 1.25 + this.rng() * 0.55;
          }
        } else if (absDx <= 1760) {
          const def = getEnemyDef('assault_trooper');
          const slowMult = enemy.chillTimer > 0 ? 0.76 : 1;
          enemy.vx =
            absDx > 420
              ? Math.sign(dx) * def.moveSpeedX * slowMult
              : absDx < 170
                ? -Math.sign(dx || 1) * def.moveSpeedX * 0.65 * slowMult
                : 0;
          enemy.vy = absDy > 26 ? Math.sign(dy) * def.moveSpeedY * slowMult : 0;
          enemy.state = enemy.vx !== 0 || enemy.vy !== 0 ? 'walk' : 'idle';
        } else {
          enemy.vx = 0;
          enemy.vy = 0;
          enemy.state = 'idle';
        }
        continue;
      }

      const eid = enemy.enemyId;
      if (
        eid !== 'boss_iron_fortress' &&
        eid !== 'boss_astral_phantom' &&
        eid !== 'boss_frost_archon' &&
        eid !== 'boss_wall_gate' &&
        eid !== 'boss_sky_gunship' &&
        eid !== 'boss_magma_scorpion' &&
        eid !== 'boss_orbital_dreadnought'
      ) {
        continue;
      }

      // Unified 3-Phase Boss Transition for all 7 bespoke Campaign & Iron Assault Bosses
      const hpRatio = enemy.hp / Math.max(1, enemy.maxHp);
      const prevPhase = enemy.bossPhase ?? 1;
      const nextPhase: 1 | 2 | 3 = hpRatio <= 0.32 ? 3 : hpRatio <= 0.65 ? 2 : 1;
      if (nextPhase > prevPhase) {
        enemy.bossPhase = nextPhase;
        const phaseColor =
          eid === 'boss_astral_phantom'
            ? '#5ce6ff'
            : eid === 'boss_frost_archon'
              ? '#7dd3fc'
              : eid === 'boss_orbital_dreadnought'
                ? '#a855f7'
                : '#ff6b3d';
        this.announceWave(
          nextPhase === 2
            ? `PHASE 2 · ${enemy.name} 狂暴觉醒 · 高能武装展开!`
            : `PHASE 3 · ${enemy.name} 终极饱和歼灭模式!`,
          2.3,
        );
        this.shakeTimer = Math.max(this.shakeTimer, 0.34);
        this.playSfxCue('boss_enrage');
        this.emitVfx({
          kind: 'boss_enrage',
          x: enemy.x,
          y: enemy.y,
          z: 56,
          radius: nextPhase >= 3 ? 255 : 195,
          color: phaseColor,
          duration: 0.62,
        });
        this.emitVfx({
          kind: eid === 'boss_frost_archon' ? 'frost_shatter' : eid === 'boss_astral_phantom' ? 'void_rift' : 'missile_blast',
          x: enemy.x,
          y: enemy.y,
          z: 60,
          radius: 175,
          color: phaseColor,
          duration: 0.48,
        });
      }

      if (enemy.state === 'attack' || enemy.state === 'skill') continue;

      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;
      const absDx = Math.abs(dx);
      enemy.facing = dx >= 0 ? 1 : -1;

      const spawnBossTelegraphs = (count: number, radius: number, color: string, dmgMult: number) => {
        for (let s = 0; s < count; s++) {
          this.telegraphs.push({
            id: this.allocId(),
            kind: 'circle',
            x: clamp(player.x + (s === 0 ? 0 : (this.rng() - 0.5) * 240), ROOM_LEFT_PAD + 60, this.roomWidth - ROOM_RIGHT_PAD - 60),
            y: clamp(player.y + (s === 0 ? 0 : (this.rng() - 0.5) * 100), FLOOR_MIN_Y + 20, FLOOR_MAX_Y - 20),
            radius,
            width: radius * 2,
            height: radius * 2,
            timer: 0.92 + s * 0.24,
            duration: 0.92 + s * 0.24,
            color,
            dmgMult,
            sourceId: enemy.id,
            triggered: false,
          });
        }
      };

      if (eid === 'boss_wall_gate') {
        // Immobile Twin-Cannon Armored Wall Gate
        enemy.vx = 0;
        enemy.vy = 0;
        enemy.state = 'idle';
        if ((enemy.aiCooldown ?? 0) <= 0 && absDx <= 920) {
          const roll = this.rng();
          const moveId =
            absDx < 240 && roll < 0.45
              ? 'boss_gate_shockwave'
              : nextPhase >= 2 && roll < 0.52
                ? 'boss_gate_core_laser'
                : 'boss_gate_crossfire';
          const m = getAnyMoveDef(moveId);
          if (m) {
            this.startActorMove(enemy, m);
            enemy.aiCooldown = nextPhase === 3 ? 1.05 : nextPhase === 2 ? 1.35 : 1.65;
          }
        }
      } else if (eid === 'boss_astral_phantom') {
        // Act 2 Boss: agile blink-striker
        if (absDx > 290) {
          enemy.vx = Math.sign(dx) * 185;
          enemy.state = 'walk';
        } else if (absDx < 120) {
          enemy.vx = -Math.sign(dx || -1) * 110;
          enemy.state = 'walk';
        } else {
          enemy.vx = 0;
          enemy.state = 'idle';
        }
        enemy.vy = Math.abs(dy) > 22 ? Math.sign(dy) * 115 : 0;
        if ((enemy.aiCooldown ?? 0) <= 0 && absDx <= 780) {
          const roll = this.rng();
          let moveId = 'boss_astral_scythe';
          if (roll < 0.36 && absDx > 160) {
            moveId = 'boss_astral_blink';
            this.emitAfterimage(enemy, '#5ce6ff');
            enemy.x = clamp(player.x + (player.facing > 0 ? -130 : 130), ROOM_LEFT_PAD + 80, this.roomWidth - ROOM_RIGHT_PAD - 80);
            enemy.y = clamp(player.y, FLOOR_MIN_Y + 18, FLOOR_MAX_Y - 18);
            enemy.facing = player.x >= enemy.x ? 1 : -1;
          } else if (nextPhase >= 2 && roll > 0.62) {
            moveId = 'boss_astral_meteors';
            spawnBossTelegraphs(nextPhase >= 3 ? 3 : 2, 86, '#b46bff', 1.15);
          }
          const m = getAnyMoveDef(moveId);
          if (m) {
            this.startActorMove(enemy, m);
            enemy.aiCooldown = nextPhase === 3 ? 1.1 : nextPhase === 2 ? 1.4 : 1.7;
          }
        }
      } else if (eid === 'boss_frost_archon') {
        // Act 4 Boss: floating glacial archon
        if (absDx > 340) {
          enemy.vx = Math.sign(dx) * 140;
          enemy.state = 'walk';
        } else if (absDx < 160) {
          enemy.vx = -Math.sign(dx || -1) * 90;
          enemy.state = 'walk';
        } else {
          enemy.vx = 0;
          enemy.state = 'idle';
        }
        enemy.vy = Math.abs(dy) > 24 ? Math.sign(dy) * 98 : 0;
        if ((enemy.aiCooldown ?? 0) <= 0 && absDx <= 820) {
          const roll = this.rng();
          let moveId = 'boss_archon_spear';
          if (absDx < 250 && roll < 0.42) {
            moveId = 'boss_archon_nova';
            spawnBossTelegraphs(nextPhase >= 3 ? 2 : 1, 96, '#7dd3fc', 1.2);
          } else if (nextPhase >= 2 && roll > 0.52) {
            moveId = 'boss_archon_salvo';
          }
          const m = getAnyMoveDef(moveId);
          if (m) {
            this.startActorMove(enemy, m);
            enemy.aiCooldown = nextPhase === 3 ? 1.12 : nextPhase === 2 ? 1.42 : 1.72;
          }
        }
      } else if (eid === 'boss_sky_gunship') {
        // Iron Assault Boss 3: agile low-altitude strafing gunship
        if (absDx > 440) {
          enemy.vx = Math.sign(dx) * 165;
          enemy.state = 'walk';
        } else if (absDx < 200) {
          enemy.vx = -Math.sign(dx || -1) * 115;
          enemy.state = 'walk';
        } else {
          enemy.vx = 0;
          enemy.state = 'idle';
        }
        enemy.vy = Math.abs(dy) > 20 ? Math.sign(dy) * 125 : 0;
        if ((enemy.aiCooldown ?? 0) <= 0 && absDx <= 900) {
          const roll = this.rng();
          let moveId = 'boss_gunship_vulcan';
          if (absDx < 320 && Math.abs(dy) < 88 && roll < 0.36) {
            moveId = 'boss_gunship_dive';
          } else if (roll > 0.52) {
            moveId = 'boss_gunship_carpet';
            spawnBossTelegraphs(nextPhase >= 3 ? 3 : 2, 88, '#ff523b', 1.18);
          }
          const m = getAnyMoveDef(moveId);
          if (m) {
            this.startActorMove(enemy, m);
            enemy.aiCooldown = nextPhase === 3 ? 1.05 : nextPhase === 2 ? 1.35 : 1.65;
          }
        }
      } else if (eid === 'boss_magma_scorpion') {
        // Iron Assault Boss 4: armored brawler + tail laser
        if (absDx > 240) {
          enemy.vx = Math.sign(dx) * 130;
          enemy.state = 'walk';
        } else {
          enemy.vx = 0;
          enemy.state = 'idle';
        }
        enemy.vy = Math.abs(dy) > 24 ? Math.sign(dy) * 85 : 0;
        if ((enemy.aiCooldown ?? 0) <= 0 && absDx <= 860) {
          const roll = this.rng();
          let moveId = 'boss_scorpion_claws';
          if (absDx > 260 && roll < 0.56) {
            moveId = 'boss_scorpion_tail_laser';
          } else if (nextPhase >= 2 && roll > 0.55) {
            moveId = 'boss_scorpion_tremor';
            spawnBossTelegraphs(nextPhase >= 3 ? 3 : 2, 92, '#ff6a3d', 1.24);
          }
          const m = getAnyMoveDef(moveId);
          if (m) {
            this.startActorMove(enemy, m);
            enemy.aiCooldown = nextPhase === 3 ? 1.1 : nextPhase === 2 ? 1.38 : 1.68;
          }
        }
      } else if (eid === 'boss_orbital_dreadnought') {
        // Iron Assault Boss 5 / Stage 99 Final Dreadnought
        if (absDx > 430) {
          enemy.vx = Math.sign(dx) * 105;
          enemy.state = 'walk';
        } else if (absDx < 220) {
          enemy.vx = -Math.sign(dx || -1) * 65;
          enemy.state = 'walk';
        } else {
          enemy.vx = 0;
          enemy.state = 'idle';
        }
        enemy.vy = Math.abs(dy) > 26 ? Math.sign(dy) * 76 : 0;
        if ((enemy.aiCooldown ?? 0) <= 0 && absDx <= 940) {
          const roll = this.rng();
          let moveId = 'boss_dread_pylon_pulse';
          if (absDx > 230 && roll < 0.46) {
            moveId = 'boss_dread_railgun';
          } else if (roll >= 0.46) {
            moveId = 'boss_dread_orbital_barrage';
            spawnBossTelegraphs(nextPhase >= 3 ? 3 : 2, 94, '#a855f7', 1.28);
          }
          const m = getAnyMoveDef(moveId);
          if (m) {
            this.startActorMove(enemy, m);
            enemy.aiCooldown = nextPhase === 3 ? 1.0 : nextPhase === 2 ? 1.3 : 1.6;
          }
        }
      } else if (eid === 'boss_iron_fortress') {
        // Iron Fortress repositions slowly along its defense line
        const idealDist = 360;
        if (absDx > idealDist + 90) {
          enemy.vx = Math.sign(dx) * 72;
          enemy.state = 'walk';
        } else if (absDx < 190) {
          enemy.vx = -Math.sign(dx || -1) * 48;
          enemy.state = 'walk';
        } else {
          enemy.vx = 0;
          enemy.state = 'idle';
        }
        enemy.vy = Math.abs(dy) > 28 ? Math.sign(dy) * 58 : 0;

        if ((enemy.aiCooldown ?? 0) <= 0 && absDx <= 860) {
          const roll = this.rng();
          let moveId = 'boss_fortress_vulcan';
          if (absDx < 225 && Math.abs(dy) < 96 && roll < 0.45) {
            moveId = 'boss_fortress_stomp';
          } else if (nextPhase >= 2 && roll < 0.36) {
            moveId = 'boss_fortress_laser';
          } else if (roll < 0.68) {
            moveId = 'boss_fortress_mortar';
            spawnBossTelegraphs(nextPhase >= 3 ? 2 : 1, 86, '#ff523b', 1.2);
          }
          const m = getAnyMoveDef(moveId);
          if (m) {
            this.startActorMove(enemy, m);
            enemy.aiCooldown = nextPhase === 3 ? 1.15 : nextPhase === 2 ? 1.45 : 1.75;
          }
        }
      }
    }
  }
}
