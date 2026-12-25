// ============================================================================
// 《深渊契约：破晓回响》 (Abyss Covenant) — Locked Shared Type Contracts
// Owned by architect. Do not modify without coordinator approval.
// ============================================================================

export type ClassId =
  | 'berserker'
  | 'blademaster'
  | 'elementalist'
  | 'warden'
  | 'gunner'
  | 'assassin'
  | 'paladin'
  | 'brawler'
  | 'archer'
  | 'mecha';

export type ElementTag = 'blood' | 'thunder' | 'frost' | 'void';

export type DifficultyId = 'normal' | 'expert' | 'master' | 'king';

export type Rarity = 'common' | 'rare' | 'unique' | 'epic' | 'mythic';

export type EquipSlot = 'weapon' | 'armor' | 'accessory';

export type SetId =
  | 'mazhan'
  | 'youhun'
  | 'tianyu'
  | 'xinghe'
  | 'shenghui'
  | 'yingsha'
  | 'ronghe';

export type BoonRarity = 'common' | 'rare' | 'epic' | 'duo';

export type ComboRank = 'SSS' | 'SS' | 'S' | 'A' | 'B' | 'C' | 'D' | 'F';

export type MapNodeType =
  | 'combat'
  | 'hell_pillar'
  | 'campfire'
  | 'altar'
  | 'shop'
  | 'event'
  | 'boss';

export type RoomMode =
  | 'combat'
  | 'hell_pillar'
  | 'boss'
  | 'endless_abyss'
  | 'contra_assault'
  | 'hero_trial'
  | 'training';

export type EnemyId =
  | 'goblin'
  | 'goblin_thrower'
  | 'lugaru'
  | 'elite_lugaru'
  | 'treasure_goblin'
  | 'abyss_demon'
  | 'shield_warden'
  | 'abyss_caller'
  | 'turret_bunker'
  | 'assault_trooper'
  | 'boss_tau'
  | 'boss_astral_phantom'
  | 'boss_iron_fortress'
  | 'boss_frost_archon'
  | 'boss_abyss_lord'
  | 'boss_wall_gate'
  | 'boss_sky_gunship'
  | 'boss_magma_scorpion'
  | 'boss_orbital_dreadnought'
  | 'training_dummy';

export type SceneId =
  | 'title'
  | 'hub'
  | 'map'
  | 'combat'
  | 'boon_draft'
  | 'campfire'
  | 'altar'
  | 'shop'
  | 'extract_decision'
  | 'victory_cards'
  | 'gameover';

export type BgmTrackId = 'title' | 'dungeon' | 'boss';

export type AudioMode = 'flow' | 'synth';

// ----------------------------------------------------------------------------
// Boons, Elemental Bonds & Duo Synergies
// ----------------------------------------------------------------------------

export interface BoonDef {
  id: string;
  name: string;
  element: ElementTag;
  rarity: Exclude<BoonRarity, 'duo'>;
  icon: string;
  desc: string;
  /** Partial combat modifier deltas applied when acquired */
  mods: Partial<BoonCombatMods>;
}

export interface DuoSynergyDef {
  id: string;
  name: string;
  elements: [ElementTag, ElementTag];
  icon: string;
  desc: string;
  /** Minimum count of each required element tag (usually 1 + 1 or 2 + 1) */
  minPerElement?: number;
  mods: Partial<BoonCombatMods>;
}

export interface ElementBondDef {
  element: ElementTag;
  tier2Name: string;
  tier2Desc: string;
  tier2Mods: Partial<BoonCombatMods>;
  tier4Name: string;
  tier4Desc: string;
  tier4Mods: Partial<BoonCombatMods>;
}

export interface BoonCombatMods {
  // Global offensive/defensive modifiers
  atkPct: number;
  critRateBonus: number;
  critDmgBonus: number;
  skillDmgPct: number;
  atkSpeedPct: number;
  moveSpeedPct: number;
  cdrPct: number;
  maxHpBonus: number;
  maxMpBonus: number;
  mpRegenPerSec: number;
  dmgReductionPct: number;
  backAttackBonus: number;
  counterBonus: number;

  // Blood element
  bleedChance: number;
  bleedDps: number;
  bleedDuration: number;
  lifestealPct: number;
  lowHpAtkPct: number;
  bloodNovaOnKill: boolean;
  bloodNovaRadius: number;
  bloodNovaDmgMult: number;

  // Thunder element
  chainLightningChance: number;
  chainLightningDmgMult: number;
  chainLightningBounces: number;
  shockDuration: number;
  shockDmgAmp: number;
  awakeningGainMult: number;

  // Frost element
  chillChance: number;
  chillSlowPct: number;
  chillDuration: number;
  freezeStacksThreshold: number;
  freezeDuration: number;
  shatterRadius: number;
  shatterDmgMult: number;
  bonusDmgVsFrozen: number;

  // Void element
  voidRiftOnSkillChance: number;
  voidPullRadius: number;
  voidRiftDuration: number;
  voidRiftDpsMult: number;
  armorPiercePct: number;
  mpRefundOnSkillPct: number;

  // 6 Cross-Element Duo Synergy flags
  duoBloodThunder: boolean;   // 血雷狂潮
  duoFrostVoid: boolean;      // 绝对零度裂隙
  duoBloodFrost: boolean;     // 冻血爆裂
  duoThunderVoid: boolean;    // 雷霆虚空
  duoBloodVoid: boolean;      // 血影穿心
  duoFrostThunder: boolean;   // 极寒雷暴

  // Active Epic Set piece counts (0..3)
  activeSets: Record<SetId, number>;

  /** Equipment affixes: extra damage for hits of that element (skills by their element, basics by class) */
  elementDmgPct: Record<ElementTag, number>;

  // Transformative gameplay mechanic boon flags
  bloodWaveOnFinisher?: boolean;
  thunderCloneOnDodge?: boolean;
  frostShatterCdrSec?: number;
  voidRiftImplodeMult?: number;
  perfectDodgeCounter?: boolean;

  // v1.4.0 Expanded Boon & Apex Duo Synergy flags (strictly optional for backward compatibility)
  overhealShieldPct?: number;
  critBleedBurstPct?: number;
  dodgeLightningArc?: boolean;
  shatterSpreadChill?: boolean;
  executeVoidNova?: boolean;
  killAttackSpeedStack?: number;
  duoApexOverload?: boolean;
  duoApexEclipse?: boolean;
}

// ----------------------------------------------------------------------------
// Equipment, Affixes, Sets & Forge
// ----------------------------------------------------------------------------

export type AffixStat =
  | 'atk'
  | 'atkPct'
  | 'hp'
  | 'mp'
  | 'critRate'
  | 'critDmg'
  | 'cdrPct'
  | 'atkSpeedPct'
  | 'moveSpeedPct'
  | 'bloodDmgPct'
  | 'thunderDmgPct'
  | 'frostDmgPct'
  | 'voidDmgPct';

export interface Affix {
  stat: AffixStat;
  label: string;
  value: number;
  isPercent?: boolean;
}

export interface EquipmentItem {
  uid: string;
  templateId: string;
  name: string;
  slot: EquipSlot;
  rarity: Rarity;
  setId?: SetId;
  classRestriction?: ClassId;
  baseAtk: number;
  baseHp: number;
  baseMp: number;
  baseCrit: number;
  enhanceLevel: number; // 0..12
  affixes: Affix[];
  desc: string;
  obtainedAt?: number;
}

export interface SetBonusDef {
  id: SetId;
  name: string;
  tagColor: string;
  twoPieceDesc: string;
  threePieceDesc: string;
  twoPieceMods: Partial<BoonCombatMods>;
  threePieceMods: Partial<BoonCombatMods>;
}

export interface ForgePreview {
  currentLevel: number;
  nextLevel: number;
  canForge: boolean;
  successRate: number;
  pityCurrent: number;
  pityMax: number;
  guaranteedByPity: boolean;
  goldCost: number;
  crystalCost: number;
  soulCost: number;
  atkGain: number;
  hpGain: number;
  auraTier: 0 | 7 | 10 | 12;
}

export interface ForgeOutcome {
  success: boolean;
  usedPity: boolean;
  oldLevel: number;
  newLevel: number;
  pityAfter: number;
  item: EquipmentItem;
}

export interface ShopListing {
  id: string;
  kind: 'equipment' | 'boon' | 'potion_pack' | 'revive_coin' | 'crystals';
  title: string;
  desc: string;
  goldCost: number;
  item?: EquipmentItem;
  boonId?: string;
  purchased: boolean;
}

// ----------------------------------------------------------------------------
// Meta Progression: Talents, Achievements & SaveData
// ----------------------------------------------------------------------------

export interface TalentNode {
  id: string;
  name: string;
  icon: string;
  maxRank: number;
  baseCost: number;
  costStep: number;
  x: number; // Normalized constellation position 0..100
  y: number;
  requires?: string[];
  desc: string;
  effectPerRank: {
    atk?: number;
    hp?: number;
    mp?: number;
    critRate?: number;
    goldMult?: number;
    crystalMult?: number;
    startGold?: number;
    rerolls?: number;
    reviveCoins?: number;
    potionMax?: number;
    boonRarityBonus?: number;
    forgeDiscountPct?: number;
  };
}

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  icon: string;
  rewardCrystals: number;
  target: number;
  statKey: keyof SaveStats;
}

export interface SaveStats {
  runsStarted: number;
  runsCleared: number;
  endlessBestDepth: number;
  totalKills: number;
  elitesKilled: number;
  bossesKilled: number;
  pillarsCleared: number;
  treasureGoblinsKilled: number;
  maxEnhanceReached: number;
  boonsCollectedTotal: number;
  duosTriggeredTotal: number;
  highestCombo: number;
  dailyClearsTotal: number;
  bossRushClears: number;
  trialClears: number;
  bestLoginStreak: number;
  /** Highest covenant heat with a full three-act clear */
  bestCovenantHeat: number;
  eventsResolved: number;
  weeklyClears: number;
  affixElitesKilled: number;
}

export type QualitySetting = 'auto' | 'high' | 'low';

export interface SaveSettings {
  quality: QualitySetting;
  /** Vibration feedback on touch devices (hits taken, boss kills) */
  haptics: boolean;
}

/** Combat rule tweaks applied to one room (daily-challenge modifiers). */
export interface RoomModifier {
  enemyHpMult: number;
  enemyAtkMult: number;
  /** Added to the player's attack bonus (0.3 = +30%) */
  playerAtkPct: number;
  playerHpMult: number;
  chillChance: number;
  cdrPct: number;
  lifestealPct: number;
  /** Enemy move speed multiplier (covenants) */
  enemySpeedMult?: number;
  /** Extra elite affixes rolled per elite (covenants) */
  eliteAffixBonus?: number;
}

export type EliteAffixId = 'shielded' | 'splitting' | 'volatile' | 'swift' | 'vampiric';

export type CovenantId =
  | 'fury'
  | 'ironhide'
  | 'swiftfoe'
  | 'drought'
  | 'elite_horde'
  | 'sluggish'
  | 'glass'
  | 'no_revive';

export type CampFacilityId = 'supply_tent' | 'training_yard' | 'merchant_hall' | 'covenant_shrine' | 'watchtower';

/** Covenants the player has signed for the next expedition, and the best heat cleared. */
export interface CovenantSave {
  selected: CovenantId[];
  bestHeatCleared: number;
}

/** Collection progress. Counts and ids only; nothing here changes combat. */
export interface CodexSave {
  /** Kills per enemy id */
  enemies: Record<string, number>;
  affixes: string[];
  /** Equipment template ids ever looted */
  items: string[];
  boons: string[];
  /** Milestone reward ids already granted, e.g. `enemies_50` */
  claimed: string[];
}

export interface WeeklyEntry {
  seconds: number;
  classId: ClassId;
  date: string;
}

/** Local records for the weekly seed challenge, keyed by ISO week (e.g. `2026-W50`). */
export interface WeeklySave {
  records: Record<string, WeeklyEntry[]>;
  /** Weeks whose first-clear reward was granted */
  rewarded: string[];
}

export type ChallengeKind = 'boss_rush' | 'time_trial';

/** Personal bests for the challenge modes (seconds, lower is better) & Iron Assault progress. */
export interface ChallengeRecords {
  bossRushBest: Partial<Record<ClassId, number>>;
  trialBest: Partial<Record<ClassId, number>>;
  /** One-time medal rewards already granted, e.g. `trial_gold` */
  medals: string[];
  /** Highest unlocked Iron Assault stage (1..99), default 1 */
  contraUnlockedStage?: number;
  /** Personal best score per Iron Assault stage index (1..99) */
  contraBestScores?: Record<number, number>;
  /** Iron Assault stage indices cleared in Hardcore 1-Life sub-mode */
  contraHardcoreClears?: number[];
  /** Furthest Iron Assault stage reached in 5-Stage Arcade continuous run */
  contraArcadeBestStage?: number;
  /** Highest Hero Trial Tower floor cleared (1..5) per class */
  heroTrialMaxFloor?: Partial<Record<ClassId, number>>;
  /** Master-difficulty Boss Rush personal bests (seconds) per class */
  bossRushMasterBest?: Partial<Record<ClassId, number>>;
  /** Master-difficulty Time Trial personal bests (seconds) per class */
  timeTrialMasterBest?: Partial<Record<ClassId, number>>;
  /** Deepest Endless Abyss depth cleared with mutators active */
  endlessBestMutatorDepth?: number;
}

/** Progress of a challenge-mode run (Boss Rush / Time Trial). Challenge runs skip the star map. */
export interface ChallengeRunState {
  kind: ChallengeKind;
  /** Index of the stage being played (0-based) */
  stage: number;
  stages: number;
  /** Combat time of the stages already cleared, in seconds */
  elapsed: number;
}

/** Cosmetic choices. Only items backed by an owned entitlement are applied at runtime. */
export interface CosmeticLoadout {
  /** Skin id per class (`default` or a skin id from the cosmetics catalog) */
  skins: Partial<Record<ClassId, string>>;
  /** Weapon aura style id (`default` keeps the enhance-tier colours) */
  aura: string;
  /** Player title id shown in hub/HUD, or null */
  title: string | null;
  /** Dash / kill VFX trail id (`default` or a trail id from the cosmetics catalog) */
  trail?: string | null;
}

export interface SaveData {
  version: number;
  gold: number;
  abyssCrystals: number;
  abyssSouls: number;
  forgePity: number;
  selectedClass: ClassId;
  selectedDifficulty: DifficultyId;
  equipped: Record<EquipSlot, string | null>; // EquipmentItem.uid
  inventory: EquipmentItem[];
  talents: Record<string, number>; // TalentNode.id -> rank
  unlockedAchievements: string[];
  claimedAchievements: string[];
  dailyClearedDate: string | null; // YYYY-MM-DD
  audioMode: AudioMode;
  bgmVolume: number;
  sfxVolume: number;
  stats: SaveStats;
  settings: SaveSettings;
  /** Owned monetization entitlements (cosmetics / supporter perks). Never affects combat stats. */
  entitlements: string[];
  /** Ids of redemption codes already used on this device (prevents double-redeeming) */
  redeemedCodeIds: string[];
  cosmetics: CosmeticLoadout;
  /** Rewarded-perk bookkeeping (daily supply claim date, consecutive-day streak) */
  perks: { dailySupplyDate: string | null; loginStreak: number };
  records: ChallengeRecords;
  /** First-run guidance already completed or skipped */
  tutorial: { combatDone: boolean };
  /** 深渊残片: camp-upgrade material earned from bosses, affix elites, events and covenants */
  abyssShards: number;
  covenant: CovenantSave;
  /** Camp facility levels (0..3) */
  camp: Record<CampFacilityId, number>;
  codex: CodexSave;
  weekly: WeeklySave;
  /** Affix Reforge Cores earned from salvaging, trials & Iron Assault */
  reforgeCores?: number;
  /** 2P Co-op companion / local 2P configuration */
  coopConfig?: CoopModeConfig;
  /** Display name used on Online Leaderboard submissions */
  onlineProfileName?: string;
}

/** In-progress run, persisted between rooms so a refresh/crash can resume from the map. */
export interface ActiveRunState {
  map: RunMap;
  classId: ClassId;
  difficultyId: DifficultyId;
  isDaily: boolean;
  hpRatio: number;
  mpRatio: number;
  awakeningCharge: number;
  potions: { hp: number; mp: number };
  potionMax: number;
  rerollsLeft: number;
  reviveCoins: number;
  /** Rewarded "second wind" revive already used this run */
  adReviveUsed: boolean;
  gold: number;
  crystalsEarned: number;
  soulsEarned: number;
  itemsLooted: EquipmentItem[];
  boonIds: string[];
  duoIds: string[];
  campBonusAtkPct: number;
  endlessDepth: number;
  extractionMult: number;
  kills: number;
  elitesKilled: number;
  bossesKilled: number;
  pillarsCleared: number;
  treasureGoblinsKilled: number;
  maxCombo: number;
  duosTriggered: number;
  /** Set for Boss Rush / Time Trial runs; absent for normal expeditions */
  challenge?: ChallengeRunState | null;
  /** Covenants signed for this run (empty for none) */
  covenants?: CovenantId[];
  /** Shards earned this run (kept on failure, like souls) */
  shardsEarned?: number;
  /** Weekly seed challenge run */
  weekKey?: string | null;
  /** Total combat time across rooms, for the weekly race */
  combatSeconds?: number;
  /** Codex discoveries made this run */
  killsByEnemy?: Record<string, number>;
  affixesSeen?: string[];
  affixKills?: number;
  eventsResolved?: number;
  /** Combat seconds when the final-act boss fell (weekly race time) */
  weeklySeconds?: number | null;
  /** All campaign act bosses defeated */
  fullClear?: boolean;
  /** Running exponential flow rating [-1, 1] used by the adaptive stage director */
  flowRating?: number;
  /** Chosen Daedalus-style class weapon/skill evolution aspect for this run */
  aspectId?: string | null;
  aspectOffered?: boolean;
  /** Engagement & highlight counters tracked across rooms */
  perfectDodges?: number;
  executes?: number;
  staggerBreaks?: number;
  multiKills?: number;
  chestsOpened?: number;
  sRankRooms?: number;
  highestRank?: ComboRank;
  /** Cursed / rare relics collected during this run */
  relicIds?: string[];
  /** Multi-act event chain flags persisted across acts & reloads */
  eventFlags?: string[];
  /** Active Endless Abyss mutator IDs for current depth */
  endlessMutatorIds?: string[];
}

// ----------------------------------------------------------------------------
// Star-Map & Run State
// ----------------------------------------------------------------------------

export interface MapNode {
  id: string;
  act: number;        // 1..3
  layer: number;      // 0..4 (4 is boss)
  col: number;        // column index within layer
  type: MapNodeType;
  label: string;
  nextIds: string[];
  visited: boolean;
  cleared: boolean;
  roomBgKey?: string;
  /** Optional elemental or relic reward bias advertised on combat nodes */
  rewardFocus?: ElementTag | 'relic';
}

export interface RunMap {
  seed: number;
  isDaily: boolean;
  /** Set for the weekly seed challenge */
  weekKey?: string;
  dailyDate?: string;
  acts: number;
  layersPerAct: number;
  nodes: Record<string, MapNode>;
  actEntryNodeIds: Record<number, string[]>;
  currentAct: number;
  currentNodeId: string | null;
}

export interface RewardCard {
  index: number;
  kind: 'gold' | 'crystals' | 'souls' | 'equipment';
  label: string;
  amount?: number;
  item?: EquipmentItem;
  flipped: boolean;
}

export interface DifficultyDef {
  id: DifficultyId;
  name: string;
  badge: string;
  hpMult: number;
  atkMult: number;
  aggroMult: number;
  epicChance: number;
  goldMult: number;
  crystalMult: number;
  color: string;
}

// ----------------------------------------------------------------------------
// Combat Classes, Moves, Enemies & World Entities
// ----------------------------------------------------------------------------

export interface SkillSlotDef {
  key: '1' | '2' | '3' | '4' | '5';
  altKey: string;
  moveId: string;
  name: string;
  /** Compact 2-4 char label without middots for desktop/mobile HUD skill circles */
  shortName?: string;
  cd: number;
  mp: number;
  requiresAwakening?: boolean;
  elementHint?: ElementTag;
  desc: string;
}

export interface ClassAspectDef {
  id: string;
  classId: ClassId;
  name: string;
  tag: string;
  icon: string;
  desc: string;
}

export interface ClassDef {
  id: ClassId;
  name: string;
  title: string;
  roleTag: string;
  portrait: string;
  sprites: {
    idle: string;
    walk1: string;
    walk2: string;
    attack: string;
    skill: string;
  };
  maxHp: number;
  maxMp: number;
  baseAtk: number;
  baseDef: number;
  critRate: number;
  critDmg: number;
  moveSpeedX: number;
  moveSpeedY: number;
  dashSpeed: number;
  jumpVz: number;
  accent: string;
  vfxHue: string;
  passiveName: string;
  passiveDesc: string;
  statsGauge: { power: number; speed: number; range: number; surv: number };
  comboMoves: string[];
  dashMove: string;
  airMove: string;
  airSlamMove: string;
  evadeMove: string;
  skills: SkillSlotDef[];
  /** Optional combat range archetype for 10-hero roster filtering ('melee' | 'ranged') */
  archetype?: 'melee' | 'ranged';
  /**
   * Placeholder recolour for classes that borrow another class's sprites until their own
   * art exists. Applied under any cosmetic skin; the portrait gets the CSS filter below.
   */
  spriteTint?: { hueDeg: number; saturation: number; brightness: number };
  portraitFilter?: string;
}

export interface MoveDef {
  id: string;
  name: string;
  kind: 'normal' | 'dash' | 'air' | 'evade' | 'skill' | 'awakening' | 'enemy';
  duration: number;
  activeStart: number;
  activeEnd: number;
  cancelAfter?: number;
  dmgMult: number;
  hits?: number;
  hitInterval?: number;
  rangeX: number;
  rangeY: number;
  offsetX: number;
  offsetZMin?: number;
  offsetZMax?: number;
  knockbackX: number;
  launchZ: number;
  hitstun: number;
  hitstop: number;
  superArmor?: boolean;
  invuln?: boolean;
  lungeVx?: number;
  pullRadius?: number;
  element?: ElementTag;
  projectile?: {
    speed: number;
    radius: number;
    color: string;
    life: number;
    pierce?: boolean;
  };
  vfxKind?: string;
  sfx?: string;
  spritePose: 'attack' | 'skill' | 'idle';
}

export interface EnemyDef {
  id: EnemyId;
  name: string;
  isBoss?: boolean;
  isElite?: boolean;
  isTreasure?: boolean;
  hpBars?: number;
  maxHp: number;
  atk: number;
  def: number;
  moveSpeedX: number;
  moveSpeedY: number;
  width: number;
  depth: number;
  height: number;
  sprites: {
    idle: string;
    walk?: string;
    attack: string;
  };
  portrait?: string;
  moves: string[];
  aggroRange: number;
  attackRange: number;
  /** Optional frontal damage reduction (0..0.75) bypassed by back-attack or stagger break */
  frontArmorPct?: number;
  goldReward: number;
  crystalReward: number;
  superArmorAlways?: boolean;
  toughnessMax?: number;
}

export interface Actor {
  id: number;
  isPlayer: boolean;
  /** True for the 2P Co-op Partner hero (AI Buddy or Local 2P), distinguishing it from P1. */
  isCoopPartner?: boolean;
  classId?: ClassId;
  enemyId?: EnemyId;
  name: string;
  isBoss?: boolean;
  isElite?: boolean;
  isTreasure?: boolean;
  hpBars?: number;
  /** Random elite modifiers (see systems/elite-affixes.ts) */
  eliteAffixes?: EliteAffixId[];
  /** Damage absorbed before HP while > 0 (shielded affix) */
  shieldHp?: number;
  shieldMax?: number;
  /** Spawned by a splitting elite; never splits again */
  isSplitChild?: boolean;

  // 2.5D Position & Velocity
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facing: 1 | -1;
  width: number;
  depth: number;
  height: number;

  // Combat Stats & Resources
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  atk: number;
  def: number;
  critRate: number;
  critDmg: number;
  moveSpeedX: number;
  moveSpeedY: number;

  // State Machine
  state:
    | 'idle'
    | 'walk'
    | 'dash'
    | 'jump'
    | 'attack'
    | 'skill'
    | 'hitstun'
    | 'knockdown'
    | 'dead';
  stateTimer: number;
  moveId: string | null;
  moveTimer: number;
  moveHitTick: number;
  moveHitTargets: number[];
  comboStep: number;
  comboWindowTimer: number;
  hitstunTimer: number;
  invulnTimer: number;
  superArmorTimer: number;
  superArmor: boolean;
  awakeningCharge: number; // 0..100
  skillCooldowns: Record<string, number>;

  // Walk cadence & visual state
  walkDistAccum: number;
  walkPhase: 0 | 1 | 2 | 3;
  animTime: number;
  jumpTakeoffTimer?: number;
  landSquashTimer?: number;
  spriteKey: string;
  flashTimer: number;
  weaponEnhanceLevel: number;

  // Elemental Statuses
  bleedTimer: number;
  bleedDps: number;
  bleedStacks: number;
  shockTimer: number;
  chillStacks: number;
  chillTimer: number;
  freezeTimer: number;
  voidMarkTimer: number;

  // AI State (for enemies)
  aiState?: string;
  aiTimer?: number;
  aiCooldown?: number;
  bossPhase?: 1 | 2 | 3;
  fleeDir?: 1 | -1;
  dropCoinsTimer?: number;
  juggleHits?: number;
  hasToken?: boolean;

  // Toughness / Stagger Break & Perfect Dodge state
  toughness?: number;
  toughnessMax?: number;
  staggerBreakTimer?: number;
  dodgeCooldown?: number;
  perfectDodgeBuffTimer?: number;
  freezeResistStacks?: number;
  bossVariant?: 'projection' | 'finale';
  /** Temporary stacking kill-haste buff (from killAttackSpeedStack boons) */
  killHasteStacks?: number;
  killHasteTimer?: number;
  /** Iron Assault live crouch state & aim angle in radians (mirrored from world). */
  crouching?: boolean;
  aimAngle?: number;
}

export interface DestructibleProp {
  id: number;
  kind:
    | 'crate'
    | 'barrel'
    | 'abyss_pillar'
    | 'explosive_barrel'
    | 'frost_crystal'
    | 'boss_pylon'
    | 'mystery_chest'
    | 'barricade';
  name: string;
  x: number;
  y: number;
  width: number;
  depth: number;
  hp: number;
  maxHp: number;
  spriteKey: string;
  activated?: boolean;
  cleared?: boolean;
  flashTimer: number;
}

export interface LootDrop {
  id: number;
  kind: 'gold' | 'crystals' | 'souls' | 'hp_potion' | 'mp_potion' | 'equipment';
  x: number;
  y: number;
  z: number;
  vz: number;
  vx: number;
  amount: number;
  rarity?: Rarity;
  item?: EquipmentItem;
  spriteKey: string;
  age: number;
  pickedUp: boolean;
}

export interface ProjectileEntity {
  id: number;
  ownerId: number;
  isPlayerOwned: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  radius: number;
  dmg: number;
  element?: ElementTag;
  color: string;
  life: number;
  maxLife: number;
  pierce: boolean;
  hitIds: number[];
  sourceMoveId?: string;
  sourceMoveKind?: MoveDef['kind'];
  knockbackX?: number;
  launchZ?: number;
  hitstun?: number;
  hitstop?: number;
  chainCancelMult?: number;
  isFinisher?: boolean;
  trailTimer?: number;
  contraSplashRadius?: number;
  contraVfx?: VfxEvent['kind'];
}

export interface TelegraphZone {
  id: number;
  kind: 'circle' | 'rect';
  x: number;
  y: number;
  radius: number;
  width: number;
  height: number;
  timer: number;
  duration: number;
  color: string;
  dmgMult: number;
  sourceId: number;
  triggered: boolean;
}

export interface VoidRiftZone {
  id: number;
  x: number;
  y: number;
  radius: number;
  timer: number;
  duration: number;
  dps: number;
  tickTimer: number;
}

// ----------------------------------------------------------------------------
// Iron Assault Mode, Relics, Room Hazards, Endless Mutators & 2P Co-op (v3.0.0)
// ----------------------------------------------------------------------------

export type ContraWeaponId = 'spread' | 'laser' | 'machine' | 'fire';

export type ContraPowerupKind = ContraWeaponId | 'barrier';

export type ContraSubMode = 'standard' | 'hardcore_1life' | 'arcade_5stage';

export interface ContraPlatform {
  id: string;
  x: number;
  width: number;
  yMin: number;
  yMax: number;
  z: number;
  label?: string;
}

export interface ContraHazardZone {
  id: string;
  kind: 'laser_gate' | 'bombardment' | 'hover_mine';
  x: number;
  y: number;
  width: number;
  period: number;
  activeDuration: number;
  timer: number;
  active: boolean;
  damage: number;
}

export interface ContraRescuePod {
  id: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  reward: 'bomb' | 'heal' | 'score';
  rescued: boolean;
}

export interface ContraCapsuleEntity {
  id: number;
  x: number;
  y: number;
  baseY: number;
  z: number;
  vx: number;
  age: number;
  hp: number;
  powerup: ContraPowerupKind;
}

export interface ContraPowerupDrop {
  id: number;
  x: number;
  y: number;
  z: number;
  vz: number;
  vx: number;
  kind: ContraPowerupKind;
  age: number;
  pickedUp: boolean;
}

export interface ContraRunSnapshot {
  stageIndex: number;
  stageName: string;
  lives: number;
  maxLives: number;
  score: number;
  weapon: ContraWeaponId | null;
  weaponLevel: number;
  barrierTimer: number;
  progressPct: number;
  stageWidth: number;
  bossActive: boolean;
  checkpointLabel: string;
  subMode?: ContraSubMode;
  reserveWeapon?: ContraWeaponId | null;
  novaBombs?: number;
  maxNovaBombs?: number;
  aimAngleDeg?: number;
  crouching?: boolean;
  rescues?: number;
  bossArmorPct?: number;
  arcadeStageOffset?: number;
}

export interface RelicDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  curseDesc: string;
  rarity: 'rare' | 'epic' | 'cursed';
  mods: Partial<BoonCombatMods>;
  curseDamageTakenPct?: number;
  curseMaxHpPct?: number;
  cursePotionDelta?: number;
  curseDefPct?: number;
  goldMultBonus?: number;
  crystalMultBonus?: number;
}

export interface RoomHazardEntity {
  id: string;
  kind: 'poison_pool' | 'lava_geyser' | 'ice_patch' | 'arc_pylon' | 'void_well';
  x: number;
  y: number;
  radius: number;
  timer: number;
  period: number;
  active: boolean;
}

export interface EndlessMutatorDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  color: string;
  enemyHpMult?: number;
  enemyAtkMult?: number;
  extraElites?: boolean;
  meteorStorm?: boolean;
  deathExplode?: boolean;
  playerCritBonus?: number;
  playerCdrBonus?: number;
  lootMultBonus?: number;
}

export interface CoopModeConfig {
  enabled: boolean;
  partnerClassId: ClassId;
  controlMode: 'ai_buddy' | 'local_2p';
  roomCode?: string | null;
}

export interface CoopPartnerSnapshot {
  classId: ClassId;
  name: string;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  alive: boolean;
  reviveTimer: number;
  weapon: ContraWeaponId | null;
  controlMode: 'ai_buddy' | 'local_2p';
}

// ----------------------------------------------------------------------------
// VFX, Particles, Decals & Audio Events
// ----------------------------------------------------------------------------

export interface VfxEvent {
  id: number;
  kind:
    | 'slash'
    | 'impact'
    | 'blood_nova'
    | 'chain_lightning'
    | 'frost_shatter'
    | 'void_rift'
    | 'pillar_burst'
    | 'level_beam'
    | 'awakening'
    | 'footstep'
    | 'wave_portal'
    | 'jump_dust'
    | 'land_dust'
    | 'evade_burst'
    | 'thrust'
    | 'ground_slam'
    | 'vortex_slash'
    | 'blood_eruption'
    | 'cross_slash'
    | 'rising_dragon'
    | 'iaido_flash'
    | 'thunder_pierce'
    | 'phantom_flurry'
    | 'ice_bloom'
    | 'sky_thunder'
    | 'void_singularity'
    | 'arcane_beam'
    | 'frost_whirlwind'
    | 'glacier_fissure'
    | 'awakening_blood'
    | 'awakening_sword'
    | 'awakening_meteor'
    | 'awakening_frost'
    | 'cast_ring'
    | 'combo_finisher'
    | 'air_slam'
    | 'hit_spark'
    | 'cast_burst'
    | 'perfect_dodge'
    | 'stagger_break'
    | 'stagger_execute'
    | 'barrel_blast'
    | 'laser_beam'
    | 'missile_blast'
    | 'holy_pillar'
    | 'arrow_rain'
    | 'capsule_burst'
    | 'nova_bomb'
    | 'hazard_eruption'
    | 'shield_break'
    | 'rescue_beam'
    | 'boss_enrage';
  x: number;
  y: number;
  z: number;
  targetX?: number;
  targetY?: number;
  targetZ?: number;
  points?: Array<{ x: number; y: number; z: number }>;
  radius?: number;
  facing?: 1 | -1;
  angle?: number;
  variant?: number;
  scale?: number;
  color: string;
  spriteKey?: string;
  duration: number;
  age: number;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  additive: boolean;
}

export interface FloorDecal {
  id: number;
  kind: 'blood' | 'scorch' | 'frost' | 'void_crack';
  x: number;
  y: number;
  radius: number;
  color: string;
  alpha: number;
  age: number;
  maxAge: number;
}

export interface FloatingText {
  id: number;
  x: number;
  y: number;
  z: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  isCrit?: boolean;
  age: number;
  maxAge: number;
}

export interface AfterimageGhost {
  x: number;
  y: number;
  z: number;
  facing: 1 | -1;
  spriteKey: string;
  tint: string;
  alpha: number;
  age: number;
  maxAge: number;
  tiltRad?: number;
  skewX?: number;
  scaleX?: number;
  scaleY?: number;
  bobY?: number;
}

export interface InputState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jump: boolean;
  attack: boolean;
  dash: boolean;
  moveX?: number;
  moveY?: number;
  sprint?: boolean;
  airSlam?: boolean;
  swapWeapon?: boolean;
  novaBomb?: boolean;
  crouch?: boolean;
  skill?: boolean;
}

// ----------------------------------------------------------------------------
// Combat Callbacks & Game Snapshot (HUD + Debug Bridge)
// ----------------------------------------------------------------------------

export interface CombatRoomClearPayload {
  roomMode: RoomMode;
  act: number;
  layer: number;
  endlessDepth: number;
  kills: number;
  elitesKilled: number;
  maxCombo: number;
  rank: ComboRank;
  clearTimeSec: number;
  goldEarned: number;
  crystalsEarned: number;
  soulsEarned: number;
  itemsLooted: EquipmentItem[];
  pillarCleared: boolean;
  nextFlowRating?: number;
  perfectDodges?: number;
  executes?: number;
  staggerBreaks?: number;
  multiKills?: number;
  chestsOpened?: number;
  highestRank?: ComboRank;
  contraStageIndex?: number;
  contraScore?: number;
  contraLivesLeft?: number;
  contraSubMode?: ContraSubMode;
  heroTrialClass?: ClassId;
  heroTrialFloor?: number;
  endlessMutators?: string[];
}

export interface TrainingStatsSnapshot {
  rollingDps: number;
  totalDamage: number;
  lastHit: number;
  peakHit: number;
  maxCombo: number;
  dummyMoving: boolean;
  elapsedSec: number;
}

export interface CombatCallbacks {
  onRoomCleared: (payload: CombatRoomClearPayload) => void;
  onBossCleared: (payload: CombatRoomClearPayload) => void;
  onGameOver: (reason: string) => void;
  onToast: (message: string, tone?: 'info' | 'epic' | 'warn' | 'boon') => void;
  onLootItem?: (item: EquipmentItem) => void;
  onPillarActivated?: () => void;
  onAwakeningCutIn?: (classId: ClassId, moveName: string) => void;
  /** Player took damage (heavy = big hit or below 30% HP), used for haptics */
  onPlayerHurt?: (heavy: boolean) => void;
  /** General tactile feedback trigger for combo finishers, slams, skill casts and touch wheel */
  onHaptic?: (pattern: number | number[]) => void;
}

export interface GameSnapshot {
  scene: SceneId;
  roomMode: RoomMode;
  act: number;
  layer: number;
  endlessDepth: number;
  extractionMult: number;
  roomCleared: boolean;
  isDaily: boolean;
  bgKey: string;
  cameraX: number;
  shakeTimer: number;
  awakeningCutInTimer: number;
  audioMode: AudioMode;
  comboCount: number;
  comboRank: ComboRank;
  maxCombo: number;
  stylePoints: number;
  runTime: number;
  simTime: number;
  waveIndex: number;
  totalWaves: number;
  waveBannerText: string;
  waveBannerTimer: number;
  potions: { hp: number; mp: number };
  potionCooldown: number;
  player: {
    id: number;
    classId: ClassId;
    name: string;
    x: number;
    y: number;
    z: number;
    facing: 1 | -1;
    hp: number;
    maxHp: number;
    mp: number;
    maxMp: number;
    atk: number;
    critRate: number;
    state: Actor['state'];
    spriteKey: string;
    walkPhase: number;
    awakeningCharge: number;
    weaponEnhanceLevel: number;
    comboStep: number;
    comboMax: number;
    airComboCount: number;
    dodgeCooldown?: number;
    perfectDodgeBuffTimer?: number;
    skillCooldowns: Record<string, number>;
    activeSets: Record<SetId, number>;
  } | null;
  boss: {
    id: number;
    enemyId: EnemyId;
    name: string;
    subtitle?: string;
    hp: number;
    maxHp: number;
    hpBars: number;
    phase: number;
    portrait?: string;
    toughness?: number;
    toughnessMax?: number;
    staggerBreakTimer?: number;
  } | null;
  pillar: {
    hp: number;
    maxHp: number;
    activated: boolean;
    cleared: boolean;
  } | null;
  enemiesAlive: number;
  boonIds: string[];
  duoIds: string[];
  elementCounts: Record<ElementTag, number>;
  counts: {
    particlesActive: number;
    decals: number;
    loots: number;
    projectiles: number;
  };
  director?: {
    label: string;
    hpMult: number;
    atkMult: number;
    maxTokens: number;
    targetRoomSec: number;
  };
  coachHint?: {
    tone: 'warn' | 'epic' | 'info';
    text: string;
    target?: 'pot-hp' | 'awk' | 'dash' | 'pillar';
  } | null;
  navigation?: CombatNavigationState;
  roomTrial?: {
    label: string;
    progress: string;
    completed: boolean;
    failed: boolean;
  } | null;
  aspectId?: string | null;
  roomTheme?: 'explosive' | 'frost' | 'blitz' | 'trial';
  fever?: {
    tier: number;
    label: string;
    shortLabel: string;
    color: string;
    atkSpeedPct: number;
    critRateBonus: number;
    rewardMult: number;
  };
  multiKill?: {
    count: number;
    label: string;
    timer: number;
  } | null;
  contra?: ContraRunSnapshot | null;
  contraPlatforms?: ContraPlatform[];
  contraHazards?: ContraHazardZone[];
  contraRescuePods?: ContraRescuePod[];
  roomHazards?: RoomHazardEntity[];
  activeMutators?: EndlessMutatorDef[];
  activeRelicIds?: string[];
  coopPartner?: CoopPartnerSnapshot | null;
  training?: TrainingStatsSnapshot | null;
}

export interface CombatNavigationState {
  phase: 'fight' | 'advance' | 'pillar' | 'wave_incoming' | 'cleared';
  objectiveText: string;
  showGoBanner: boolean;
  goDirection: 'left' | 'right';
  goTitle: string;
  goSubtitle: string;
  showExitPortal: boolean;
  offscreenLeft: number;
  offscreenRight: number;
  leftTargetY?: number;
  rightTargetY?: number;
  leftBadge?: string;
  rightBadge?: string;
  leftPriority?: boolean;
  rightPriority?: boolean;
  pillarTarget?: { x: number; y: number } | null;
}

// ----------------------------------------------------------------------------
// Asset Manifest Types
// ----------------------------------------------------------------------------

export interface AssetMeta {
  path: string;
  /** Optional WebP variant (generated by scripts/optimize-assets.mjs); PNG path stays as fallback */
  webp?: string;
  width: number;
  height: number;
  kind: 'background' | 'portrait' | 'sprite' | 'vfx';
  targetHeight?: number;
  anchorX?: number;
  anchorY?: number;
  flipDefault?: boolean;
  transparentRatio?: number;
}

export interface AudioManifest {
  source: string;
  tracks: Record<BgmTrackId, { path: string; duration: number }>;
}
