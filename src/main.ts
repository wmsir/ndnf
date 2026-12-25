import './styles.css';
import type {
  ActiveRunState,
  BoonCombatMods,
  ChallengeKind,
  ClassAspectDef,
  ClassId,
  CombatRoomClearPayload,
  ContraSubMode,
  ContraWeaponId,
  CoopModeConfig,
  DifficultyId,
  EndlessMutatorDef,
  EnemyId,
  EquipSlot,
  EquipmentItem,
  ForgeOutcome,
  GameSnapshot,
  InputState,
  QualitySetting,
  RelicDef,
  RewardCard,
  RunMap,
  SaveData,
  SceneId,
  SetId,
  ShopListing,
} from './types.ts';
import {
  ACT_COUNT,
  DIFFICULTIES,
  ELEMENT_META,
  EXTRACT_CONFIG,
  FIXED_DT,
  LAYERS_PER_ACT,
  SET_META,
  STAGE_H,
  STAGE_W,
} from './data/constants.ts';
import { CLASSES, getClassDef } from './data/classes.ts';
import { BOON_MAP, DUO_MAP } from './data/boons.ts';
import { CLASS_ASPECTS, getAspectDef } from './data/aspects.ts';
import { RELIC_MAP, rollRelicDraft } from './data/relics.ts';
import { SET_BONUSES, computeEquipmentBonuses, generateEquipmentDrop } from './data/equipment.ts';
import { computeTalentBonuses } from './data/talents.ts';
import {
  aggregateBoonMods,
  countElementTags,
  rollBoonDraft,
  type BoonDraftOption,
} from './systems/boon-engine.ts';
import {
  generateRunMap,
  getDailyDateString,
  markNodeCleared,
  selectMapNode,
} from './systems/map.ts';
import {
  attemptForge,
  generateShopInventory,
  reforgeEquipmentAffixes,
  salvageItem,
} from './systems/loot-forge.ts';
import {
  applyRunResultsToSaveDetailed,
  autoEquipUsableWeapon,
  clearRunSnapshot,
  equipItem,
  exportSaveCode,
  getActiveEquippedItems,
  importSaveCode,
  isItemUsableByClass,
  loadRunSnapshot,
  loadSave,
  saveGame,
  saveRunSnapshot,
  upgradeTalent,
} from './systems/meta-save.ts';
import { AURAS, PRODUCT_MAP, SKINS, TITLES, type EntitlementId } from './monetization/catalog.ts';
import {
  equipCosmetic,
  grantEntitlement,
  grantProduct,
  hasAdFreePerk,
  resolveActiveCosmetics,
} from './monetization/entitlements.ts';
import {
  detectDistributionChannel,
  getChannelPolicy,
  isClassAllowedInChannel,
  type DistributionChannel,
} from './monetization/channel.ts';
import {
  BATTLEPASS_XP_REWARDS,
  addBattlePassXp,
  applyBattlePassRewardsToSave,
  claimAllBattlePassRewards,
  claimBattlePassReward,
  hasBattlePassPremium,
  loadBattlePassState,
  saveBattlePassState,
  spendStarlightTokens,
  type BattlePassState,
  type BattlePassTrack,
} from './systems/battlepass.ts';
import {
  getLocale,
  initLocale,
  onLocaleChange,
  setLocale,
  t,
  type Locale,
} from './platform/i18n.ts';
import {
  clearTelemetry,
  exportTelemetryJson,
  telemetry,
} from './platform/telemetry.ts';
import { mountDemoCompleteModal } from './ui/demo-ui.ts';
import { enhanceModalA11y } from './ui/a11y-modal.ts';
import { getOnlinePaymentProviders, PAYMENT_PROVIDERS } from './monetization/payment.ts';
import { createAdProvider, type RewardedPlacement } from './monetization/ads.ts';
import { monetizationConfig } from './monetization/config.ts';
import {
  FpsSampler,
  LOW_QUALITY_SCALE,
  createFpsSampler,
  getLivePerfMetrics,
  recordFrameDelta,
  renderQuality,
  resetLivePerfMetrics,
  setLowQuality,
} from './render/quality.ts';
import { mountConfirmModal, mountLegalModal, mountPauseModal, mountSettingsModal } from './ui/settings-ui.ts';
import { COSMETIC_UNLOCK_RULES, type StoreView } from './ui/store-ui.ts';
import {
  STREAK_CAP,
  getDailyModifier,
  getDailySupply,
  nextLoginStreak,
} from './systems/daily-modifiers.ts';
import {
  CHALLENGES,
  advanceChallenge,
  applyChallengeResult,
  createChallengeRun,
  formatSeconds,
  getChallengeStageModifier,
  getStagePlan,
  type ChallengeDifficulty,
} from './systems/challenge.ts';
import { TutorialTracker } from './systems/tutorial.ts';
import { computeCovenantEffect, covenantClearShards, mergeModifiers, COVENANTS } from './systems/covenants.ts';
import {
  SHARDS_PER_AFFIX_ELITE,
  SHARDS_PER_BOSS,
  applyWeeklyResult,
  computeCampBonuses,
  discountedPrice,
  getIsoWeekKey,
  mergeCodex,
  upgradeCampFacility,
  weeklyCovenants,
  weeklySeed,
  type CodexCategory,
} from './systems/progression.ts';
import { applyEventOutcome, describeEvent, pickEvent, resolveEvent, type EventContext } from './systems/events.ts';
import { mountEventModal } from './ui/event-ui.ts';
import type { CovenantId, RoomModifier } from './types.ts';
import { mountChallengeResultModal } from './ui/challenge-ui.ts';
import {
  V2_ACHIEVEMENT_MEDALS,
  V3_ACHIEVEMENT_MEDALS,
  claimAchievementReward,
  claimAllAchievements,
  evaluateAchievements,
  recordAchievementMedal,
  recordHeroRosterProgress,
} from './systems/achievements.ts';
import {
  CONTRA_MAX_BOMBS,
  CONTRA_STAGE_COUNT,
  applyContraClearToSave,
  getContraStage,
  getContraSubModeDef,
} from './systems/contra.ts';
import {
  HERO_TRIAL_FLOORS,
  applyHeroTrialClear,
  getHeroTrialSpec,
  isHeroTrialFloorUnlocked,
  type HeroTrialFloorSpec,
} from './systems/hero-trials.ts';
import {
  ENDLESS_MUTATORS,
  getEndlessMilestoneRewards,
  isEndlessMilestoneDepth,
  recordEndlessMutatorDepth,
  rollEndlessMutators,
} from './systems/endless.ts';
import {
  decodeCloudSaveSnapshot,
  submitLeaderboardScore,
} from './services/online-service.ts';
import { AudioEngine } from './engine/audio.ts';
import { CombatWorld, type PlayerBuildBonuses } from './engine/world.ts';
import { assets } from './render/assets.ts';
import { renderCombatWorld, setPlayerLook } from './render/renderer.ts';
import { mountAspectDraftModal, mountBoonDraftModal } from './ui/boon-ui.ts';
import {
  CombatHudView,
  mountExtractDecisionModal,
  mountGameOverModal,
  mountVictoryCardsModal,
} from './ui/hud.ts';
import {
  mountHubScreen,
  mountTitleScreen,
  type HubTabId,
} from './ui/hub-ui.ts';
import {
  mountAltarModal,
  mountCampfireModal,
  mountGoblinShopModal,
  mountMapScreen,
} from './ui/map-ui.ts';
import {
  TouchControlsView,
  detectTouchLayout,
} from './ui/touch-controls.ts';
import { EMPTY_GAMEPAD_INPUT, GamepadManager, applyRadialDeadzone } from './ui/gamepad.ts';
import { createPlatform, type Platform, type PlatformHooks } from './platform/platform.ts';
import { decideBackExtended, findBackTarget } from './platform/back-nav.ts';
import {
  MirroredStorage,
  flushActiveMirroredStorage,
  getLocalStorageOrMemory,
  setActiveMirroredStorage,
} from './platform/durable-storage.ts';
import {
  formatKeyCode,
  getActionLabel,
  inputBindings,
  type ActionId,
} from './platform/input-bindings.ts';
import { accessibilityConfig, type AccessibilityConfig } from './platform/accessibility.ts';
import {
  SlotAwareStorage,
  deleteSaveSlot,
  getAllCommercialPersistentKeys,
  listSaveSlots,
  type SaveSlotId,
} from './platform/save-slots.ts';
import { getBrowserStorage, setStorageBackend } from './systems/meta-save.ts';
import { createGameServices } from './services/steam-services.ts';
import type { GameServices, ScoreEntry } from './services/types.ts';
import {
  applyRunToEngagement,
  buildNextGoalNudge,
  buildRunHighlights,
  claimBountySlot,
  getClassMasteryInfo,
  loadEngagementState,
  pickHigherComboRank,
  saveEngagementState,
  type EngagementState,
  type RunEngagementInput,
} from './systems/engagement.ts';


type BoonOrigin = 'combat' | 'altar' | 'endless' | 'challenge' | 'start' | 'event';

function scoreEquipmentItem(item: EquipmentItem): number {
  const b = computeEquipmentBonuses([item]);
  const elemSum =
    b.elementDmgPct.blood +
    b.elementDmgPct.thunder +
    b.elementDmgPct.frost +
    b.elementDmgPct.void;
  return (
    b.flatAtk * 4.0 +
    b.flatHp * 0.45 +
    b.flatMp * 0.35 +
    b.atkPct * 420 +
    b.critRate * 550 +
    b.critDmg * 180 +
    b.cdrPct * 320 +
    b.atkSpeedPct * 280 +
    b.moveSpeedPct * 120 +
    elemSum * 260 +
    (item.setId ? 35 : 0)
  );
}

/** Scores a full 3-slot loadout including active 2-piece / 3-piece set bonuses so loose drops never break an active set. */
function scoreLoadout(items: EquipmentItem[]): number {
  let total = 0;
  for (const it of items) total += scoreEquipmentItem(it);
  const b = computeEquipmentBonuses(items);
  for (const sid of ['mazhan', 'youhun', 'tianyu'] as SetId[]) {
    const cnt = b.activeSets[sid];
    if (cnt >= 3) total += 740;
    else if (cnt >= 2) total += 260;
  }
  return total;
}

class AbyssApp {
  private appRoot: HTMLElement;
  private stageShell!: HTMLElement;
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private uiLayer!: HTMLElement;
  private touchDeck!: HTMLElement;
  private modalLayer!: HTMLElement;
  private toastStack!: HTMLElement;

  private audio = new AudioEngine();
  private save: SaveData = loadSave();
  private engagement: EngagementState = loadEngagementState();
  private battlePass: BattlePassState = loadBattlePassState();
  private channel: DistributionChannel = 'desktop_buyout';
  private scene: SceneId = 'title';
  private hubTab: HubTabId = 'expedition';
  private isDailySelected = false;
  private isWeeklySelected = false;
  private codexCategory: CodexCategory = 'enemies';
  /** Training-yard drafts still to pick before the first map node */
  private startDraftsLeft = 0;
  private selectedForgeUid: string | null = null;
  private lastForgeOutcome: ForgeOutcome | null = null;
  private selectedTalentId = 'talent_crimson_vitality';

  private run: ActiveRunState | null = null;
  private world: CombatWorld | null = null;
  private hud: CombatHudView | null = null;
  private touchControls: TouchControlsView | null = null;

  private draftOptions: BoonDraftOption[] = [];
  private shopListings: ShopListing[] = [];
  private victoryCards: RewardCard[] = [];
  private victoryFlipsLeft = 2;
  private gameOverReason = '';
  private boonOrigin: BoonOrigin = 'combat';
  private tutorial: TutorialTracker | null = null;

  private keyInput: InputState = {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    attack: false,
    dash: false,
  };
  private mouseInput = { attack: false, dash: false };
  private touchInput: InputState = {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    attack: false,
    dash: false,
  };
  private gamepadInput: InputState = { ...EMPTY_GAMEPAD_INPUT };
  private p2KeyInput: InputState = {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    attack: false,
    dash: false,
  };
  private activeChallengeDifficulty: ChallengeDifficulty = 'standard';
  private activeHeroTrial: HeroTrialFloorSpec | null = null;
  private activeContraSubMode: ContraSubMode = 'standard';
  private activeArcadeStreak: {
    startStage: number;
    offset: number;
    lives: number;
    weapon: ContraWeaponId | null;
    reserveWeapon: ContraWeaponId | null;
    bombs: number;
    score: number;
  } | null = null;
  /** Frame-to-frame edge latch so rapid taps between fixed simulation steps never drop. */
  private inputLatch = { attack: false, jump: false, dash: false };
  /** Anti-misclick unlock timestamp (ms) after opening boon_draft. */
  private boonDraftUnlockAt = 0;
  /** Daedalus-style Weapon Core Aspect 3-choice draft state (1x after Act 1 first combat). */
  private pendingAspectOffer = false;
  private aspectDraftOptions: ClassAspectDef[] = [];
  private aspectDraftUnlockAt = 0;
  /** Stronger gear acquired during the current run that auto-equips immediately for this run. */
  private runEquippedOverrides: Partial<Record<EquipSlot, EquipmentItem>> = {};
  private weeklyBoardCache: ScoreEntry[] | null = null;
  private lastFrameMs = 0;
  private accumSec = 0;

  /** Combat simulation is frozen while true (pause menu, app in background). */
  private paused = false;
  private pausedBackdropDirty = true;
  private hudFrameCounter = 0;
  private lastHudCombo = -1;
  private lastHudEnemies = -1;
  private lastHudBossHp = -1;
  private lastPerfHudMs = 0;
  private lastSnapParticles = 0;
  private fpsSamplerDesktop = true;
  private fpsSampler: FpsSampler = createFpsSampler(true);
  private adProvider = createAdProvider();
  private redeemBusy = false;
  private redeemMessage: StoreView['redeemMessage'] = null;
  private restoreBusy = false;
  private restoreMessage: StoreView['restoreMessage'] = null;
  private wardrobeClass: ClassId = this.save.selectedClass;
  private storagePersisted: boolean | null = null;
  private saveFailureWarned = false;
  private purchaseBusy = false;
  private readonly platform: Platform;
  private readonly slotStorage: SlotAwareStorage;
  private readonly services: GameServices;
  private readonly gamepad: GamepadManager;

  constructor(root: HTMLElement, platform: Platform, slotStorage: SlotAwareStorage) {
    this.appRoot = root;
    this.platform = platform;
    this.slotStorage = slotStorage;
    this.channel = detectDistributionChannel(this.platform.kind, undefined, undefined, {
      isSteam: this.platform.isSteam,
    });
    if (!isClassAllowedInChannel(this.channel, this.save.selectedClass)) {
      const allowed = getChannelPolicy(this.channel).demoAllowedClasses?.[0] ?? 'berserker';
      this.save = autoEquipUsableWeapon({ ...this.save, selectedClass: allowed }, allowed);
      this.wardrobeClass = allowed;
    }
    this.services = createGameServices(getBrowserStorage(), () => this.save);
    this.syncDocumentTitle();
    onLocaleChange(() => {
      this.syncDocumentTitle();
      this.rerenderCurrentUi();
      this.syncHudControlHints();
    });
    this.buildDom();
    this.gamepad = new GamepadManager({
      isInLiveCombat: () => this.scene === 'combat' && Boolean(this.world) && !this.paused,
      onSkill: (slotIndex) => {
        if (this.scene === 'combat' && !this.paused) {
          const k = String(slotIndex + 1) as '1' | '2' | '3' | '4' | '5';
          this.hud?.triggerButtonPress(k);
          this.world?.triggerSkill(slotIndex);
        }
      },
      onPotion: (kind) => {
        if (this.scene === 'combat' && !this.paused) {
          this.hud?.triggerButtonPress(kind === 'hp' ? 'pot-hp' : 'pot-mp');
          this.world?.usePotion(kind);
        }
      },
      onSwapWeapon: () => {
        if (this.scene === 'combat' && !this.paused && this.world?.roomMode === 'contra_assault') {
          this.world.swapContraWeapon();
        }
      },
      onNovaBomb: () => {
        if (this.scene === 'combat' && !this.paused && this.world?.roomMode === 'contra_assault') {
          this.world.triggerNovaBomb();
        }
      },
      onPause: () => {
        if (this.scene === 'combat' && this.world) {
          if (this.paused) {
            const backTarget = findBackTarget(this.modalLayer);
            if (backTarget && backTarget.id !== 'pause-resume') backTarget.click();
            else this.resumeFromPause();
          } else {
            this.openPauseMenu();
          }
        }
      },
      onBack: () => this.handleBack(),
      onDeviceChange: () => this.syncHudControlHints(),
      onAudioUnlock: () => this.audio.unlock(),
      getUiRoot: () => this.stageShell,
    });
    inputBindings.onChange(() => this.syncHudControlHints());
    accessibilityConfig.onChange(() => {
      if (this.world) accessibilityConfig.applyToWorld(this.world);
      this.gamepad.syncDocumentFlags();
      if (!accessibilityConfig.get().showPerfHud) {
        this.hud?.setPerfHud(null);
      } else {
        this.lastPerfHudMs = 0;
      }
      this.syncHudControlHints();
    });
    this.bindInputs();
    this.syncViewportMode();
    window.addEventListener('resize', () => this.syncViewportMode(), { passive: true });
    window.addEventListener('orientationchange', () => this.syncViewportMode(), { passive: true });
    this.installDebugBridge();
  }

  private buildDom(): void {
    this.appRoot.innerHTML = `
      <div class="stage-shell">
        <div class="stage-viewport">
          <canvas id="game-canvas" width="${STAGE_W}" height="${STAGE_H}"></canvas>
          <div id="ui-layer"></div>
        </div>
        <div id="touch-deck" class="touch-deck ui-hidden"></div>
        <div id="portrait-combat-guard" class="portrait-combat-guard" role="dialog" aria-label="${t('hub.rotateTitle')}">
          <div class="gothic-panel portrait-guard-card">
            <div class="portrait-guard-ico">📱↻</div>
            <div style="font-size:18px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">${t('hub.rotateTitle')}</div>
            <div style="font-size:12px;color:#d6cee6;line-height:1.6">${t('hub.rotateSub')}</div>
            <button class="iron-btn" id="portrait-guard-continue" type="button" style="font-size:12px">${t('pause.resume')}</button>
          </div>
        </div>
        <div id="modal-layer"></div>
        <div id="toast-stack" class="toast-stack" role="status" aria-live="polite" aria-atomic="false"></div>
      </div>
    `;
    this.stageShell = this.appRoot.querySelector<HTMLElement>('.stage-shell')!;
    this.stageShell.querySelector('#portrait-guard-continue')?.addEventListener('click', () => {
      this.stageShell.classList.add('portrait-override');
    });
    this.canvas = this.appRoot.querySelector<HTMLCanvasElement>('#game-canvas')!;
    this.ctx = this.canvas.getContext('2d')!;
    this.uiLayer = this.appRoot.querySelector<HTMLElement>('#ui-layer')!;
    this.touchDeck = this.appRoot.querySelector<HTMLElement>('#touch-deck')!;
    this.modalLayer = this.appRoot.querySelector<HTMLElement>('#modal-layer')!;
    this.toastStack = this.appRoot.querySelector<HTMLElement>('#toast-stack')!;
  }

  private getEffectiveInput(): InputState {
    const keyMove = this.keyInput.left || this.keyInput.right || this.keyInput.up || this.keyInput.down;
    const touchMove =
      this.touchInput.left ||
      this.touchInput.right ||
      this.touchInput.up ||
      this.touchInput.down ||
      Math.abs(this.touchInput.moveX ?? 0) > 0.05 ||
      Math.abs(this.touchInput.moveY ?? 0) > 0.05;
    const gp = this.gamepadInput;
    const gpMove =
      gp.left ||
      gp.right ||
      gp.up ||
      gp.down ||
      Math.abs(gp.moveX ?? 0) > 0.05 ||
      Math.abs(gp.moveY ?? 0) > 0.05;

    return {
      left: this.keyInput.left || this.touchInput.left || gp.left,
      right: this.keyInput.right || this.touchInput.right || gp.right,
      up: this.keyInput.up || this.touchInput.up || gp.up,
      down: this.keyInput.down || this.touchInput.down || gp.down,
      jump: this.keyInput.jump || this.touchInput.jump || gp.jump,
      attack: this.keyInput.attack || this.mouseInput.attack || this.touchInput.attack || gp.attack,
      dash: this.keyInput.dash || this.mouseInput.dash || this.touchInput.dash || gp.dash,
      moveX: keyMove ? undefined : touchMove ? this.touchInput.moveX : gpMove ? gp.moveX : undefined,
      moveY: keyMove ? undefined : touchMove ? this.touchInput.moveY : gpMove ? gp.moveY : undefined,
      sprint: keyMove ? false : Boolean(this.touchInput.sprint || gp.sprint),
      airSlam: Boolean(this.touchInput.airSlam || gp.airSlam),
      crouch: Boolean(this.keyInput.crouch),
    };
  }

  /** True when no key / touch / gamepad direction or action is held (QA invariant for pointer-cancel tests). */
  private isInputNeutral(): boolean {
    const i = this.getEffectiveInput();
    return (
      !i.left && !i.right && !i.up && !i.down && !i.jump && !i.attack && !i.dash &&
      !i.sprint && !i.airSlam && !i.crouch &&
      Math.abs(i.moveX ?? 0) < 0.05 && Math.abs(i.moveY ?? 0) < 0.05
    );
  }

  private getEffectiveP2Input(): InputState | undefined {
    const coop = this.save.coopConfig;
    if (!coop?.enabled || coop.controlMode !== 'local_2p') return undefined;
    let gpLeft = false;
    let gpRight = false;
    let gpUp = false;
    let gpDown = false;
    let gpJump = false;
    let gpAttack = false;
    let gpDash = false;
    let gpSkill = false;
    try {
      const pads = navigator.getGamepads?.();
      const pad2 = pads?.[1];
      if (pad2 && pad2.connected) {
        const stick = applyRadialDeadzone(pad2.axes[0] ?? 0, pad2.axes[1] ?? 0, 0.22);
        gpLeft = stick.x < -0.25 || Boolean(pad2.buttons[14]?.pressed);
        gpRight = stick.x > 0.25 || Boolean(pad2.buttons[15]?.pressed);
        gpUp = stick.y < -0.25 || Boolean(pad2.buttons[12]?.pressed);
        gpDown = stick.y > 0.25 || Boolean(pad2.buttons[13]?.pressed);
        // Align P2 gamepad layout with P1: X(2)=Attack, A(0)=Jump, B(1)=Dash, Y(3)=Skill
        gpAttack = Boolean(pad2.buttons[2]?.pressed);
        gpJump = Boolean(pad2.buttons[0]?.pressed);
        gpDash = Boolean(pad2.buttons[1]?.pressed);
        gpSkill = Boolean(pad2.buttons[3]?.pressed);
      }
    } catch {
      /* ignore browser gamepad permission quirks */
    }
    return {
      left: this.p2KeyInput.left || gpLeft,
      right: this.p2KeyInput.right || gpRight,
      up: this.p2KeyInput.up || gpUp,
      down: this.p2KeyInput.down || gpDown,
      jump: this.p2KeyInput.jump || gpJump,
      attack: this.p2KeyInput.attack || gpAttack,
      dash: this.p2KeyInput.dash || gpDash,
      skill: Boolean(this.p2KeyInput.skill || gpSkill),
    };
  }

  private resetAllInputs(): void {
    const empty: InputState = {
      left: false,
      right: false,
      up: false,
      down: false,
      jump: false,
      attack: false,
      dash: false,
      crouch: false,
      skill: false,
    };
    this.keyInput = { ...empty };
    this.mouseInput = { attack: false, dash: false };
    this.p2KeyInput = { ...empty };
    this.touchInput = { ...empty };
    this.gamepadInput = { ...EMPTY_GAMEPAD_INPUT };
    this.inputLatch = { attack: false, jump: false, dash: false };
    this.touchControls?.resetInput();
  }

  private syncViewportMode(): void {
    if (!this.stageShell) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const useTouch = detectTouchLayout(this.platform.touchLayout);
    const isMobile = w <= 960 || h <= 540 || useTouch;
    const isPortrait = h > w;
    const inCombat = this.scene === 'combat';

    this.stageShell.classList.toggle('is-mobile', isMobile);
    this.stageShell.classList.toggle('is-portrait', isPortrait);
    this.stageShell.classList.toggle('is-landscape', !isPortrait);
    this.stageShell.classList.toggle('touch-active', useTouch);
    this.stageShell.classList.toggle('scene-combat', inCombat);

    const nextDesktopSampler = this.isDesktopBuyoutMode();
    if (nextDesktopSampler !== this.fpsSamplerDesktop) {
      this.fpsSamplerDesktop = nextDesktopSampler;
      this.fpsSampler = createFpsSampler(nextDesktopSampler);
    }

    const showTouchDeck = inCombat && useTouch;
    this.touchDeck.classList.toggle('ui-hidden', !showTouchDeck);
    if (!showTouchDeck) {
      this.touchInput = {
        left: false,
        right: false,
        up: false,
        down: false,
        jump: false,
        attack: false,
        dash: false,
      };
    }
  }

  private toggleFullscreen = (): void => {
    this.audio.unlock();
    if (this.platform.kind !== 'web') {
      // Desktop: native window fullscreen. Mobile apps are always fullscreen.
      void this.platform.toggleFullscreen();
      return;
    }
    try {
      if (!document.fullscreenElement) {
        const req = document.documentElement.requestFullscreen?.();
        if (req && typeof req.then === 'function') {
          void req
            .then(() => {
              const orient = screen.orientation as ScreenOrientation & {
                lock?: (orientation: string) => Promise<void>;
              };
              return orient?.lock?.('landscape').catch(() => undefined);
            })
            .catch(() => undefined);
        }
      } else {
        void document.exitFullscreen?.().catch(() => undefined);
      }
    } catch {
      // Fullscreen API is unavailable on some mobile browsers (e.g. iOS Safari)
    }
  };

  async start(): Promise<void> {
    this.audio.setMode(this.save.audioMode);
    this.audio.setVolumes(this.save.bgmVolume, this.save.sfxVolume);
    this.applyQualitySetting(this.save.settings.quality);
    this.requestPersistentStorage();
    this.installLifecycleHandlers();
    this.syncProgressionCosmetics(false);
    void this.services.achievements.syncAll(this.save.unlockedAchievements).catch(() => undefined);
    void this.services.entitlements
      .syncExternalEntitlements(this.save)
      .then((added) => {
        if (added.length > 0) {
          this.save = {
            ...this.save,
            entitlements: Array.from(new Set([...this.save.entitlements, ...added])),
          };
          this.persist();
        }
      })
      .catch(() => undefined);

    const bootFill = document.getElementById('boot-fill');
    const bootMsg = document.getElementById('boot-msg');
    await Promise.all([
      assets
        .loadAll('assets/manifest.json', (done, total) => {
          const pct = total > 0 ? Math.round((done / total) * 100) : 100;
          if (bootFill) bootFill.style.width = `${pct}%`;
          if (bootMsg) bootMsg.textContent = `正在载入美术资源… ${pct}%`;
        })
        .catch(() => undefined),
      this.audio.init('./assets/audio/manifest.json').catch(() => undefined),
    ]);
    this.enterTitle();
    this.finishBoot();
    this.lastFrameMs = performance.now();
    requestAnimationFrame(this.loop);
  }

  private finishBoot(): void {
    (window as unknown as { __ABYSS_BOOTED__?: boolean }).__ABYSS_BOOTED__ = true;
    const boot = document.getElementById('boot-screen');
    if (!boot) return;
    boot.classList.add('is-done');
    window.setTimeout(() => boot.remove(), 450);
  }

  private requestPersistentStorage(): void {
    const storage = navigator.storage as (StorageManager & { persist?: () => Promise<boolean> }) | undefined;
    if (!storage?.persist) return;
    storage
      .persist()
      .then((ok) => {
        this.storagePersisted = ok;
      })
      .catch(() => {
        this.storagePersisted = false;
      });
  }

  private installLifecycleHandlers(): void {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.goBackground();
      else this.comeToForeground();
    });
    window.addEventListener('pagehide', () => this.goBackground());
    window.addEventListener('blur', () => this.resetAllInputs());
  }

  private goBackground(): void {
    this.resetAllInputs();
    if (this.scene === 'combat' && this.world && !this.paused) this.openPauseMenu();
    telemetry.flush();
    this.audio.suspendForBackground();
  }

  private comeToForeground(): void {
    this.audio.resumeFromBackground();
    this.lastFrameMs = performance.now();
    this.fpsSampler.reset();
  }

  /** Callbacks the platform layer (Capacitor / Electron) calls into. */
  platformHooks(): PlatformHooks {
    return {
      onBack: () => this.handleBack(),
      onBackground: () => this.goBackground(),
      onForeground: () => this.comeToForeground(),
      onFullscreenChange: () => {
        if (this.modalLayer.querySelector('[data-modal="settings"]')) {
          this.modalLayer.querySelector<HTMLElement>('#settings-fullscreen')?.replaceWith(
            ...this.fullscreenButtonFragment(),
          );
        }
      },
      onWindowModeChange: (mode) => {
        if (this.modalLayer.querySelector('[data-modal="settings"]')) {
          this.modalLayer.querySelectorAll<HTMLButtonElement>('[data-window-mode]').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.windowMode === mode);
          });
        }
      },
      onBeforeClose: async () => {
        if (this.run) saveRunSnapshot(this.run);
        this.persist();
        telemetry.flush();
        await flushActiveMirroredStorage();
      },
    };
  }

  private fullscreenButtonFragment(): Node[] {
    // Re-render only the fullscreen button so the rest of the settings dialog keeps its state.
    const tmp = document.createElement('div');
    tmp.innerHTML = `<button class="audio-toggle-btn" id="settings-fullscreen" type="button">${
      this.platform.isFullscreen()
        ? '🖥️ 当前：全屏（点此切换为窗口，快捷键 F11 / Alt+Enter）'
        : '🪟 当前：窗口（点此切换为全屏，快捷键 F11 / Alt+Enter）'
    }</button>`;
    tmp.querySelector('#settings-fullscreen')?.addEventListener('click', () => this.toggleFullscreen());
    return Array.from(tmp.childNodes);
  }

  /** Android back button, Desktop Esc, and Gamepad B unified navigation stack. */
  private handleBack(): void {
    const modal = this.stageShell.querySelector('.modal-overlay');
    const target = modal ? findBackTarget(this.stageShell) : null;
    const decision = decideBackExtended({
      scene: this.scene,
      paused: this.paused,
      hasModal: Boolean(modal),
      hasDismissTarget: Boolean(target),
      canExit: this.platform.canExit,
      preferTitleFromMap: true,
    });
    switch (decision) {
      case 'dismiss':
        target?.click();
        break;
      case 'pause':
        this.openPauseMenu();
        break;
      case 'to-title':
        if (this.scene === 'map' && this.run) {
          saveRunSnapshot(this.run);
          this.persist();
          this.showToast('探索进度已自动保存', 'info');
        }
        this.enterTitle();
        break;
      case 'exit-prompt':
        this.confirmExit();
        break;
      default:
        break;
    }
  }

  private confirmExit(): void {
    if (!this.platform.canExit) return;
    if (!accessibilityConfig.get().confirmBeforeQuit) {
      if (this.run) saveRunSnapshot(this.run);
      this.persist();
      void this.platform.flushAndExit();
      return;
    }
    mountConfirmModal(this.modalLayer, {
      title: '退出游戏？',
      body:
        this.scene === 'map'
          ? '本局进度已自动保存，下次打开可以从标题界面继续探索。'
          : '进度已自动保存。',
      confirmLabel: '退出',
      cancelLabel: '再玩一会',
      onConfirm: () => {
        this.modalLayer.innerHTML = '';
        if (this.run) saveRunSnapshot(this.run);
        this.persist();
        void this.platform.flushAndExit();
      },
      onCancel: () => {
        this.modalLayer.innerHTML = '';
      },
    });
  }

  // --------------------------------------------------------------------------
  // Render quality
  // --------------------------------------------------------------------------

  private applyQualitySetting(q: QualitySetting): void {
    if (q === 'high') this.setCanvasLowQuality(false);
    else if (q === 'low') this.setCanvasLowQuality(true);
    else this.setCanvasLowQuality(this.guessLowEndDevice());
    this.fpsSampler.reset();
  }

  /** Initial guess for "auto": few CPU cores or little memory start in low quality. */
  private guessLowEndDevice(): boolean {
    const nav = navigator as Navigator & { deviceMemory?: number };
    const cores = nav.hardwareConcurrency ?? 8;
    const mem = nav.deviceMemory ?? 8;
    return cores <= 4 || mem <= 3;
  }

  private setCanvasLowQuality(low: boolean): void {
    setLowQuality(low);
    const w = low ? Math.round(STAGE_W * LOW_QUALITY_SCALE) : STAGE_W;
    const h = low ? Math.round(STAGE_H * LOW_QUALITY_SCALE) : STAGE_H;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.pausedBackdropDirty = true;
    }
  }

  private renderWorldFrame(world: CombatWorld): void {
    const scale = renderQuality.low ? LOW_QUALITY_SCALE : 1;
    this.ctx.setTransform(scale, 0, 0, scale, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
    renderCombatWorld(this.ctx, world);
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private loop = (nowMs: number): void => {
    const dt = Math.min(0.1, Math.max(0, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    this.audio.update(dt);
    const prevGp = this.gamepadInput;
    const nextGp = this.gamepad.poll(dt);
    if (nextGp.attack && !prevGp.attack) this.inputLatch.attack = true;
    if (nextGp.jump && !prevGp.jump) this.inputLatch.jump = true;
    if (nextGp.dash && !prevGp.dash) this.inputLatch.dash = true;
    this.gamepadInput = nextGp;

    if (this.scene === 'combat' && this.world && !this.paused) {
      this.pausedBackdropDirty = true;
      this.accumSec += dt;
      const baseInput = this.getEffectiveInput();
      const p2Input = this.getEffectiveP2Input();
      let consumedLatch = false;
      while (this.accumSec >= FIXED_DT) {
        const stepInput: InputState =
          !consumedLatch && (this.inputLatch.attack || this.inputLatch.jump || this.inputLatch.dash)
            ? {
                ...baseInput,
                attack: baseInput.attack || this.inputLatch.attack,
                jump: baseInput.jump || this.inputLatch.jump,
                dash: baseInput.dash || this.inputLatch.dash,
              }
            : baseInput;
        this.world.step(FIXED_DT, stepInput, p2Input);
        if (!consumedLatch) {
          this.inputLatch.attack = false;
          this.inputLatch.jump = false;
          this.inputLatch.dash = false;
          consumedLatch = true;
        }
        this.accumSec -= FIXED_DT;
      }
      this.renderWorldFrame(this.world);
      recordFrameDelta(dt);

      // Update HUD at ~30Hz (every 2nd frame) or immediately on critical state transitions;
      // combined with cached DOM refs + dirty checking this eliminates >95% of combat DOM churn.
      let aliveCount = 0;
      let liveBossHp = -1;
      const enemies = this.world.enemies;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (e.hp > 0 && e.state !== 'dead') {
          aliveCount++;
          if (e.isBoss && liveBossHp < 0) liveBossHp = e.hp;
        }
      }
      const urgentHud =
        this.hudFrameCounter === 0 ||
        (this.hudFrameCounter & 1) === 0 ||
        this.world.comboCount !== this.lastHudCombo ||
        aliveCount !== this.lastHudEnemies ||
        liveBossHp !== this.lastHudBossHp ||
        this.world.awakeningCutInTimer > 0 ||
        this.world.roomCleared;
      this.hudFrameCounter++;

      if (urgentHud) {
        this.lastHudCombo = this.world.comboCount;
        this.lastHudEnemies = aliveCount;
        this.lastHudBossHp = liveBossHp;
        const snap = this.world.getSnapshot('combat');
        this.lastSnapParticles = snap.counts.particlesActive;
        this.hud?.update(snap);
        this.hud?.setChallengeText(this.challengeHudText());
        if (this.tutorial) {
          const step = this.tutorial.update(this.world, baseInput, dt);
          if (step === 'done') {
            this.finishTutorial(false);
            this.touchControls?.setGuideTarget(snap.coachHint?.target ?? null);
          } else {
            this.hud?.setTutorial(step);
            this.touchControls?.setGuideTarget(step.highlightTarget);
          }
        } else {
          this.touchControls?.setGuideTarget(snap.coachHint?.target ?? null);
        }
        this.touchControls?.update(snap);
      }

      if (accessibilityConfig.get().showPerfHud) {
        if (nowMs - this.lastPerfHudMs >= 250) {
          this.lastPerfHudMs = nowMs;
          const pm = getLivePerfMetrics(this.fpsSampler.isInWarmup());
          const isEn = getLocale() === 'en-US';
          const qTag = pm.qualityLow ? (isEn ? 'LOW' : '流畅') : isEn ? 'HIGH' : '高画质';
          this.hud?.setPerfHud(
            `${Math.round(pm.fps)} FPS · ${pm.avgFrameMs.toFixed(1)}ms · ${qTag} · P${this.lastSnapParticles}`,
          );
        }
      } else if (this.lastPerfHudMs !== 0) {
        this.lastPerfHudMs = 0;
        this.hud?.setPerfHud(null);
      }

      this.sampleFps(dt);
    } else if (
      this.world &&
      this.pausedBackdropDirty &&
      (this.paused ||
        this.scene === 'boon_draft' ||
        this.scene === 'extract_decision' ||
        this.scene === 'gameover')
    ) {
      // Frozen backdrop renders ONCE instead of spinning GPU at 60Hz while paused/in modal
      this.renderWorldFrame(this.world);
      this.pausedBackdropDirty = false;
    }

    requestAnimationFrame(this.loop);
  };

  private sampleFps(dt: number): void {
    if (this.save.settings.quality !== 'auto' || renderQuality.low) return;
    this.fpsSampler.push(dt);
    if (this.fpsSampler.shouldDowngrade()) {
      this.setCanvasLowQuality(true);
      this.fpsSampler.reset();
      this.showToast('检测到帧率偏低，已自动切换为流畅画质（可在设置中修改）', 'info');
    }
  }

  // --------------------------------------------------------------------------
  // Pause, settings & persistence helpers
  // --------------------------------------------------------------------------

  private persist(): void {
    if (saveGame(this.save) || this.saveFailureWarned) return;
    this.saveFailureWarned = true;
    this.showToast('存档写入失败（可能是无痕模式或存储空间已满），请在设置中导出存档码备份', 'warn');
  }

  private openPauseMenu(): void {
    if (!this.run || !this.world || this.scene !== 'combat') return;
    this.paused = true;
    this.clearCutInOverlay();
    this.resetAllInputs();
    const isTraining = this.world.roomMode === 'training';
    const retained = isTraining ? { gold: 0, crystals: 0 } : this.retainedOnFailure();
    const node = this.run.map.currentNodeId ? this.run.map.nodes[this.run.map.currentNodeId] : undefined;
    const ch = this.run.challenge;
    const roomLabel = isTraining
      ? t('training.title')
      : ch?.kind === 'boss_rush'
        ? t('hud.roomBossRushProgress', { cur: ch.stage + 1, total: ch.stages })
        : ch?.kind === 'time_trial'
          ? t('hud.roomTimeTrial')
          : this.run.endlessDepth > 0
            ? t('hud.endlessDepth', { depth: this.run.endlessDepth })
            : node
              ? t('hud.actRoom', { act: node.act, layer: node.layer + 1 })
              : t('app.logo');
    const aspectName = this.run.aspectId ? (getAspectDef(this.run.aspectId)?.name ?? null) : null;
    const boonNames = this.run.boonIds.map((id) => BOON_MAP[id]?.name ?? id);
    const duoNames = this.run.duoIds.map((id) => DUO_MAP[id]?.name ?? id);
    const relics = (this.run.relicIds ?? [])
      .map((id) => RELIC_MAP[id])
      .filter((r): r is RelicDef => Boolean(r))
      .map((r) => ({
        name: r.name,
        icon: r.icon,
        desc: r.desc,
        curseDesc: r.curseDesc,
        rarity: r.rarity,
      }));
    const equipped = this.activeEquipped();
    const eqBonuses = computeEquipmentBonuses(equipped);
    const equippedItems = equipped.map((it) => ({
      name: it.name,
      slot: it.slot,
      rarity: it.rarity,
      enhanceLevel: it.enhanceLevel,
      setName: it.setId ? SET_META[it.setId]?.name : undefined,
    }));
    const activeSets = (Object.entries(eqBonuses.activeSets) as Array<[SetId, number]>)
      .filter(([, count]) => count >= 2)
      .map(([sid, count]) => {
        const def = SET_BONUSES[sid];
        return {
          name: def?.name ?? SET_META[sid]?.name ?? sid,
          count,
          desc: def
            ? count >= 3
              ? `${def.twoPieceDesc} ${def.threePieceDesc}`
              : def.twoPieceDesc
            : '',
        };
      });
    const covIds = this.run.covenants ?? [];
    const covenantHeat = covIds.length > 0 ? this.runCovenantEffect().heat : 0;
    const covenantNames = covIds.map((id) =>
      COVENANTS[id] ? `${COVENANTS[id].icon} ${COVENANTS[id].name}` : id,
    );
    const mutators = (this.run.endlessMutatorIds ?? [])
      .map((id) => ENDLESS_MUTATORS.find((m) => m.id === id))
      .filter((m): m is EndlessMutatorDef => Boolean(m))
      .map((m) => ({
        icon: m.icon,
        name: m.name,
        desc: m.desc,
        color: m.color,
      }));
    const p = this.world.player;
    const mods = this.world.mods;
    const cls = getClassDef(this.run.classId);
    const heroStats = {
      hp: Math.max(0, Math.ceil(p.hp)),
      maxHp: Math.max(1, Math.ceil(p.maxHp)),
      atk: Math.round(p.atk * (1 + mods.atkPct)),
      critPct: Math.round(Math.min(1, p.critRate + mods.critRateBonus) * 100),
      spdPct: Math.round((1 + mods.moveSpeedPct) * 100),
      drPct: Math.round(Math.min(0.75, Math.max(0, mods.dmgReductionPct)) * 100),
      className: getLocale() === 'en-US' ? t(`class.${cls.id}`) : cls.name,
    };
    const isTouchMode = this.touchLayoutActive();
    const controlsHint = inputBindings.buildCombatHintLine(
      this.gamepad.getActiveDevice(),
      this.gamepad.getGlyphStyle(),
    );
    mountPauseModal(
      this.modalLayer,
      {
        roomLabel,
        goldRetained: retained.gold,
        crystalsRetained: retained.crystals,
        itemsCount: isTraining ? 0 : this.run.itemsLooted.length,
        aspectName,
        boonNames,
        controlsHint,
        isTouchMode,
        isTraining,
        heroStats,
        duoNames,
        relics,
        equippedItems,
        activeSets,
        covenantHeat,
        covenantNames,
        mutators,
      },
      {
        onResume: () => {
          this.audio.playSfx('ui_click');
          this.resumeFromPause();
        },
        onSettings: () => {
          this.audio.playSfx('ui_click');
          this.openSettings(() => this.openPauseMenu());
        },
        onAbandon: () => {
          this.audio.playSfx('ui_click');
          if (isTraining) this.exitTrainingArena();
          else this.abandonRun();
        },
      },
    );
  }

  private resumeFromPause(): void {
    this.modalLayer.innerHTML = '';
    this.paused = false;
    this.accumSec = 0;
    this.lastFrameMs = performance.now();
    this.audio.unlock();
  }

  private retainedOnFailure(): { gold: number; crystals: number } {
    if (!this.run) return { gold: 0, crystals: 0 };
    return {
      gold: Math.round(this.run.gold * 0.45),
      crystals: Math.round(this.run.crystalsEarned * 0.5 + 4),
    };
  }

  /** Ends the run as a failure (same payout as dying and not reviving). */
  private abandonRun(): void {
    if (this.world?.roomMode === 'training') {
      this.exitTrainingArena();
      return;
    }
    if (!this.run) {
      this.enterHub();
      return;
    }
    const retained = this.retainedOnFailure();
    this.run.gold = retained.gold;
    this.run.crystalsEarned = retained.crystals;
    this.run.itemsLooted = [];
    this.commitRunToSave(false);
    this.paused = false;
    this.showToast('已放弃本次探索，返回破晓营地', 'info');
    this.enterHub();
  }

  private openSettings(onClose: () => void): void {
    const inRun = this.run !== null;
    const render = (): void => {
      const underlying = this.slotStorage.getUnderlyingStorage();
      mountSettingsModal(
        this.modalLayer,
        {
          quality: this.save.settings.quality,
          effectiveLow: renderQuality.low,
          bgmVolume: this.save.bgmVolume,
          sfxVolume: this.save.sfxVolume,
          audioMode: this.audio.getMode(),
          storagePersisted: this.storagePersisted,
          allowSaveTransfer: !inRun,
          haptics: this.save.settings.haptics,
          saveLocationHint: this.platform.isApp
            ? '存档保存在本机游戏数据目录，并自动维护原子写入与 .bak 滚动备份；支持 Steam Auto-Cloud 同步。'
            : undefined,
          fullscreen: this.platform.kind === 'desktop' ? this.platform.isFullscreen() : undefined,
          windowMode: this.platform.kind === 'desktop' ? this.platform.getWindowMode() : undefined,
          isDesktop: this.isDesktopBuyoutMode(),
          accessibility: accessibilityConfig.get(),
          keyBindings: inputBindings.getAllBindings(),
          gamepadGlyphStyle: this.gamepad.getGlyphStyle(),
          saveSlots: !inRun ? listSaveSlots(underlying) : undefined,
          canOpenSavesFolder: this.platform.kind === 'desktop',
          locale: getLocale(),
          telemetrySummary: telemetry.getSummary(),
        },
        {
          onQuality: (q) => {
            this.save = { ...this.save, settings: { ...this.save.settings, quality: q } };
            this.applyQualitySetting(q);
            this.persist();
            render();
          },
          onVolumes: (bgm, sfx) => {
            this.audio.setVolumes(bgm, sfx);
            this.save = { ...this.save, bgmVolume: bgm, sfxVolume: sfx };
            this.persist();
          },
          onToggleAudioMode: () => {
            this.toggleAudioMode();
            render();
          },
          onToggleHaptics: () => {
            const haptics = !this.save.settings.haptics;
            this.save = { ...this.save, settings: { ...this.save.settings, haptics } };
            this.persist();
            if (haptics) this.vibrate(30);
            render();
          },
          onLocaleChange: (loc: Locale) => {
            setLocale(loc, underlying);
            render();
          },
          onToggleFullscreen:
            this.platform.kind === 'desktop' ? () => this.toggleFullscreen() : undefined,
          onWindowMode:
            this.platform.kind === 'desktop'
              ? (mode) => {
                  void this.platform.setWindowMode(mode).then(() => render());
                }
              : undefined,
          onUpdateAccessibility: (patch) => {
            accessibilityConfig.update(patch);
            if (this.world) accessibilityConfig.applyToWorld(this.world);
            this.gamepad.syncDocumentFlags();
            if (patch.gamepadRumble !== undefined && patch.gamepadRumble > 0) {
              if (this.gamepad.isConnected()) this.platform.vibrate(30);
              else this.vibrate(30);
            }
            render();
          },
          onRebindKey: (action: ActionId, code: string) => {
            const res = inputBindings.rebind(action, code);
            const loc = getLocale();
            if (!res.ok) {
              this.showToast(
                res.reason === 'reserved'
                  ? loc === 'en-US'
                    ? 'That key is system-reserved and cannot be bound'
                    : '该按键为系统保留键，无法改绑'
                  : loc === 'en-US'
                    ? 'Unable to bind that key'
                    : '无法绑定该按键',
                'warn',
              );
            } else {
              const swapped = res.swappedWith
                ? loc === 'en-US'
                  ? ` (swapped with ${getActionLabel(res.swappedWith, loc)})`
                  : `（已与「${getActionLabel(res.swappedWith, loc)}」互换）`
                : '';
              this.showToast(
                loc === 'en-US'
                  ? `Bound ${getActionLabel(action, loc)} to [${formatKeyCode(code)}]${swapped}`
                  : `已将「${getActionLabel(action, loc)}」设为 [${formatKeyCode(code)}]${swapped}`,
                'info',
              );
            }
            render();
          },
          onResetBindings: () => {
            inputBindings.reset();
            this.showToast('已恢复默认键位设置', 'info');
            render();
          },
          onSwitchSlot: !inRun
            ? (slot: SaveSlotId) => {
                this.slotStorage.switchSlot(slot);
                this.save = loadSave();
                this.engagement = loadEngagementState();
                this.battlePass = loadBattlePassState();
                this.run = null;
                this.runEquippedOverrides = {};
                this.applyQualitySetting(this.save.settings.quality);
                this.audio.setMode(this.save.audioMode);
                this.audio.setVolumes(this.save.bgmVolume, this.save.sfxVolume);
                void this.services.achievements.syncAll(this.save.unlockedAchievements).catch(() => undefined);
                this.showToast(`已切换至存档位 ${slot}`, 'epic');
                render();
                this.rerenderCurrentUi();
              }
            : undefined,
          onDeleteSlot: !inRun
            ? (slot: SaveSlotId) => {
                deleteSaveSlot(underlying, slot);
                if (this.slotStorage.getSlot() === slot) {
                  this.save = loadSave();
                  this.engagement = loadEngagementState();
                  this.battlePass = loadBattlePassState();
                  this.persist();
                }
                this.showToast(`已清空存档位 ${slot}`, 'info');
                render();
                this.rerenderCurrentUi();
              }
            : undefined,
          onOpenSavesFolder:
            this.platform.kind === 'desktop'
              ? () => {
                  void this.platform.openSavesFolder().then((ok) => {
                    if (!ok) this.showToast('无法打开存档文件夹', 'warn');
                  });
                }
              : undefined,
          onExportSave: () => exportSaveCode(this.save),
          onImportSave: (code) => {
            const res = importSaveCode(code, this.save);
            if (!res.ok) {
              this.showToast(res.error, 'warn');
              return;
            }
            this.save = res.save;
            this.persist();
            clearRunSnapshot();
            this.applyQualitySetting(this.save.settings.quality);
            this.audio.setVolumes(this.save.bgmVolume, this.save.sfxVolume);
            this.showToast('存档导入成功', 'epic');
            onClose();
            this.rerenderCurrentUi();
          },
          onExportTelemetry: () => exportTelemetryJson(),
          onClearTelemetry: () => {
            clearTelemetry();
            this.showToast(
              getLocale() === 'en-US' ? 'Local telemetry cleared' : '已清空本地运行统计',
              'info',
            );
            render();
          },
          onOpenLegal: () => {
            mountLegalModal(this.modalLayer, () => render());
          },
          onClose,
        },
      );
    };
    render();
  }

  private syncDocumentTitle(): void {
    if (typeof document === 'undefined') return;
    const base = t('app.title');
    document.title = this.channel === 'demo' ? `${base} (Demo)` : base;
  }

  private syncPlayerLook(classId: ClassId): void {
    const active = resolveActiveCosmetics(this.save, classId);
    const skin = SKINS.find((s) => s.id === active.skinId) ?? null;
    const aura = AURAS.find((a) => a.id === active.auraId);
    const title = active.titleId ? TITLES.find((t) => t.id === active.titleId) : undefined;
    setPlayerLook({
      skin: skin && skin.id !== 'default' ? skin : null,
      auraColor: aura && aura.id !== 'default' ? aura.color : null,
      prism: aura?.id === 'prism',
      title: title ? { name: title.name, color: title.color } : null,
      trail: active.trail,
    });
    if (this.world) {
      this.world.cosmeticTrail = active.trail;
    }
  }

  // --------------------------------------------------------------------------
  // Store, wardrobe, Battle Pass, channel policy & rewarded perks
  // --------------------------------------------------------------------------

  private isDesktopBuyoutMode(): boolean {
    return getChannelPolicy(this.channel).useWardrobeGallery;
  }

  private hasBattlePassPremiumAccess(): boolean {
    return hasBattlePassPremium(
      this.save,
      getChannelPolicy(this.channel).battlePassBuyoutMilestone,
    );
  }

  private awardBattlePassXp(xp: number, notify = true): { tiersGained: number; tier: number; xpAdded: number } {
    const res = addBattlePassXp(this.battlePass, xp);
    if (res.xpAdded <= 0) {
      return { tiersGained: 0, tier: res.after.tier, xpAdded: 0 };
    }
    this.battlePass = res.state;
    saveBattlePassState(this.battlePass);
    if (notify && res.tiersGained > 0) {
      this.showToast(
        `🎖️ 破晓战令升至 Lv.${res.after.tier}！前往「破晓战令」领取赛季奖励`,
        'epic',
      );
    }
    return { tiersGained: res.tiersGained, tier: res.after.tier, xpAdded: res.xpAdded };
  }

  private handleClaimBattlePassTier(tier: number, track: BattlePassTrack): void {
    const res = claimBattlePassReward(this.battlePass, tier, track, this.hasBattlePassPremiumAccess());
    if (res.claimed.length === 0) return;
    this.battlePass = res.state;
    saveBattlePassState(this.battlePass);
    this.save = applyBattlePassRewardsToSave(this.save, res);
    this.persist();
    this.audio.playSfx(res.entitlementsGained.length > 0 ? 'epic_fanfare' : 'boon_pick');
    telemetry.track('battlepass_claim', {
      tier,
      track,
      claimedCount: res.claimed.length,
      channel: this.channel,
    });
    const labels = res.claimed.map((c) => c.reward.label).join('、');
    this.showToast(`🎖️ 已领取战令 Lv.${tier} 奖励：${labels}`, 'epic');
    if (this.scene === 'hub') this.renderHub();
  }

  private handleClaimAllBattlePass(): void {
    const res = claimAllBattlePassRewards(this.battlePass, this.hasBattlePassPremiumAccess());
    if (res.claimed.length === 0) return;
    this.battlePass = res.state;
    saveBattlePassState(this.battlePass);
    this.save = applyBattlePassRewardsToSave(this.save, res);
    this.persist();
    this.audio.playSfx('epic_fanfare');
    telemetry.track('battlepass_claim', {
      claimedCount: res.claimed.length,
      channel: this.channel,
    });
    const parts: string[] = [];
    if (res.goldGained > 0) parts.push(`+${res.goldGained} 金币`);
    if (res.crystalsGained > 0) parts.push(`+${res.crystalsGained} 💎`);
    if (res.shardsGained > 0) parts.push(`+${res.shardsGained} 残片`);
    if (res.starlightGained > 0) parts.push(`+${res.starlightGained} ✦星辉币`);
    if (res.entitlementsGained.length > 0) parts.push(`解锁 ${res.entitlementsGained.length} 项外观`);
    this.showToast(`✨ 一键领取 ${res.claimed.length} 项战令奖励：${parts.join(' · ')}`, 'epic');
    if (this.scene === 'hub') this.renderHub();
  }

  private handleUpgradeBattlePassPremium(): void {
    const policy = getChannelPolicy(this.channel);
    if (!policy.showPrices) {
      this.showToast('通关 1 次或累计击败 3 名首领即可免费激活破晓战令尊享轨！', 'info');
      return;
    }
    const providers = getOnlinePaymentProviders();
    if (providers.length > 0) {
      void this.handleBuyOnline('battlepass_premium', providers[0].channel);
    } else {
      telemetry.track('iap_intent', { productId: 'battlepass_premium', channel: this.channel });
      this.showToast('当前环境未配置支付渠道，可通过游玩里程碑或兑换码激活尊享轨', 'info');
    }
  }

  private unlockCosmeticWithStarlight(entitlement: EntitlementId, cost: number, label: string): void {
    if (this.save.entitlements.includes(entitlement)) {
      this.showToast(`已拥有【${label}】`, 'info');
      return;
    }
    const spend = spendStarlightTokens(this.battlePass, cost);
    if (!spend.ok) {
      this.showToast(`星辉币不足（需要 ${cost} ✦，提升破晓战令等级可大量获取）`, 'warn');
      return;
    }
    this.battlePass = spend.state;
    saveBattlePassState(this.battlePass);
    this.save = grantEntitlement(this.save, entitlement);
    this.persist();
    this.audio.playSfx('epic_fanfare');
    this.showToast(`✦ 已用 ${cost} 星辉币在外观工坊解锁：【${label}】！`, 'epic');
    if (this.scene === 'hub') this.renderHub();
  }

  private async handleRestorePurchases(): Promise<void> {
    if (this.restoreBusy) return;
    this.restoreBusy = true;
    this.restoreMessage = null;
    if (this.scene === 'hub') this.renderHub();
    try {
      const added = await this.services.entitlements.syncExternalEntitlements(this.save);
      if (added.length > 0) {
        this.save = {
          ...this.save,
          entitlements: Array.from(new Set([...this.save.entitlements, ...added])),
        };
        this.persist();
        this.audio.playSfx('epic_fanfare');
        this.restoreMessage = { tone: 'ok', text: `已恢复 ${added.length} 项已购外观权益。` };
      } else {
        this.restoreMessage = { tone: 'ok', text: '当前账号权益已是最新状态，无需恢复。' };
      }
    } catch {
      this.restoreMessage = { tone: 'err', text: '恢复购买失败，请检查网络或商店账号登录状态后重试。' };
    } finally {
      this.restoreBusy = false;
      if (this.scene === 'hub') this.renderHub();
    }
  }

  /** Grants any single-player milestone cosmetics satisfied by the player's current save stats. */
  private syncProgressionCosmetics(notify = false): void {
    if (!this.isDesktopBuyoutMode()) return;
    const owned = new Set(this.save.entitlements);
    const newlyUnlocked: EntitlementId[] = [];
    for (const rule of Object.values(COSMETIC_UNLOCK_RULES)) {
      if (owned.has(rule.entitlement)) continue;
      if (rule.checkMilestone(this.save)) {
        owned.add(rule.entitlement);
        newlyUnlocked.push(rule.entitlement);
      }
    }
    if (newlyUnlocked.length === 0) return;
    this.save = {
      ...this.save,
      entitlements: Array.from(owned),
    };
    this.persist();
    if (notify) {
      const cosmeticIds = newlyUnlocked.filter((id) => id !== 'perk_ad_free');
      if (cosmeticIds.length > 0) {
        this.showToast(`👘 衣橱里程碑达成：解锁 ${cosmeticIds.length} 项全新外观收藏！`, 'epic');
      }
    }
  }

  /** Unlocks a cosmetic entitlement directly with Abyss Shards in single-player buyout mode. */
  private unlockCosmeticWithShards(entitlement: EntitlementId, cost: number, label: string): void {
    if (this.save.entitlements.includes(entitlement)) {
      this.showToast(`已拥有【${label}】`, 'info');
      return;
    }
    if (this.save.abyssShards < cost) {
      this.showToast(`深渊残片不足（需要 ${cost} 残片，击败首领与词缀精英可获取）`, 'warn');
      return;
    }
    this.save = {
      ...this.save,
      abyssShards: this.save.abyssShards - cost,
      entitlements: Array.from(new Set([...this.save.entitlements, entitlement])),
    };
    this.persist();
    this.audio.playSfx('epic_fanfare');
    this.showToast(`✨ 已用 ${cost} 残片解锁衣橱收藏：【${label}】！`, 'epic');
    if (this.scene === 'hub') this.renderHub();
  }

  private syncHudControlHints(): void {
    if (!this.hud) return;
    const device = this.gamepad.getActiveDevice();
    const glyph = this.gamepad.getGlyphStyle();
    this.hud.setControlHints({
      skillKeys: [
        inputBindings.formatActionHint('skill1', device, glyph),
        inputBindings.formatActionHint('skill2', device, glyph),
        inputBindings.formatActionHint('skill3', device, glyph),
        inputBindings.formatActionHint('skill4', device, glyph),
        inputBindings.formatActionHint('awakening', device, glyph),
      ],
      potHpKey: inputBindings.formatActionHint('potionHp', device, glyph),
      potMpKey: inputBindings.formatActionHint('potionMp', device, glyph),
      kbHint: inputBindings.buildCombatHintLine(device, glyph),
    });
  }

  private updatePresence(): void {
    void this.services.presence
      .update({
        scene: this.scene,
        classId: this.run?.classId ?? this.save.selectedClass,
        act: this.run?.map.currentAct,
        endlessDepth: this.run?.endlessDepth,
      })
      .catch(() => undefined);
  }

  private evaluateAndSyncAchievements(baseSave: SaveData): SaveData {
    const res = evaluateAchievements(baseSave);
    for (const ach of res.newlyUnlocked) {
      void this.services.achievements.unlock(ach.id).catch(() => undefined);
    }
    return res.save;
  }

  /** Rewarded perks exist only when an ad network is live; disabled on desktop/Steam builds. */
  private rewardedMode(): 'none' | 'ad' | 'free' {
    if (this.isDesktopBuyoutMode() || this.platform.suppressExternalStore) return 'none';
    if (!this.adProvider.isReady()) return 'none';
    return hasAdFreePerk(this.save) ? 'free' : 'ad';
  }

  private async earnReward(placement: RewardedPlacement): Promise<boolean> {
    const mode = this.rewardedMode();
    if (mode === 'free') return true;
    if (mode === 'none') return false;
    const wasMuted = this.audio.getVolumes();
    this.audio.setVolumes(0, 0);
    const res = await this.adProvider.showRewarded(placement);
    this.audio.setVolumes(wasMuted.bgm, wasMuted.sfx);
    if (res === 'skipped') this.showToast('广告未看完，未发放奖励', 'warn');
    else if (res === 'error') this.showToast('广告暂时无法播放，请稍后再试', 'warn');
    return res === 'rewarded';
  }

  private buildStoreView(): StoreView {
    const policy = getChannelPolicy(this.channel);
    const buyout = policy.useWardrobeGallery;
    return {
      save: this.save,
      wardrobeClass: this.wardrobeClass,
      redeemEnabled: policy.allowExternalRedeem && this.services.redeem.isEnabled(),
      redeemBusy: this.redeemBusy,
      redeemMessage: this.redeemMessage,
      // App Store, Steam, and Demo rules prohibit linking out to buy digital items externally.
      storeUrl:
        !policy.allowExternalRedeem || this.platform.suppressExternalStore
          ? ''
          : monetizationConfig.storeUrl,
      onlineChannels: policy.showPrices
        ? getOnlinePaymentProviders().map((p) => ({ channel: p.channel, label: p.label }))
        : [],
      daily: this.buildDailySupplyView(),
      isDesktopBuyout: buyout,
      channel: this.channel,
      starlightTokens: this.battlePass.starlightTokens,
      restoreBusy: this.restoreBusy,
      restoreMessage: this.restoreMessage,
      showBattlePassLink: true,
    };
  }

  private async handleRedeem(code: string): Promise<void> {
    if (this.redeemBusy) return;
    this.redeemBusy = true;
    this.redeemMessage = null;
    this.renderHub();
    const res = await this.services.redeem.redeem(this.save, code);
    this.redeemBusy = false;
    if (res.ok) {
      this.save = res.save;
      this.persist();
      this.redeemMessage = { tone: 'ok', text: `兑换成功：${res.product.name}，外观已解锁，可在右侧衣橱中使用` };
      this.audio.playSfx('epic_fanfare');
    } else {
      this.redeemMessage = { tone: 'err', text: res.error };
    }
    if (this.scene === 'hub') this.renderHub();
  }

  private async handleBuyOnline(productId: string, channel: string): Promise<void> {
    if (this.purchaseBusy) return;
    const provider = PAYMENT_PROVIDERS.find((p) => p.channel === channel);
    const product = PRODUCT_MAP[productId];
    if (!provider?.purchase || !product) return;
    telemetry.track('iap_intent', { productId, channel });
    this.purchaseBusy = true;
    this.showToast(`正在打开${provider.label}…`, 'info');
    const res = await provider.purchase(productId);
    this.purchaseBusy = false;
    if (res.ok) {
      this.save = grantProduct(this.save, res.productId);
      this.persist();
      this.showToast(`购买成功：${product.name}`, 'epic');
    } else if (!res.cancelled) {
      this.showToast(res.error, 'warn');
    }
    if (this.scene === 'hub') this.renderHub();
  }

  private buildDailySupplyView(): StoreView['daily'] {
    const today = getDailyDateString();
    const claimedToday = this.save.perks.dailySupplyDate === today;
    const streak = claimedToday
      ? Math.max(1, this.save.perks.loginStreak)
      : nextLoginStreak(this.save.perks.dailySupplyDate, today, this.save.perks.loginStreak);
    const supply = getDailySupply(streak);
    return {
      claimedToday,
      gold: supply.gold,
      crystals: supply.crystals,
      streak: Math.min(STREAK_CAP, streak),
      doubleMode: this.rewardedMode(),
    };
  }

  private async claimDailySupply(double: boolean): Promise<void> {
    const today = getDailyDateString();
    if (this.save.perks.dailySupplyDate === today) return;
    let mult = 1;
    if (double) {
      const ok = await this.earnReward('daily_supply');
      if (ok) mult = 2;
      else {
        if (this.scene === 'hub') this.renderHub();
        return;
      }
    }
    if (this.save.perks.dailySupplyDate === today) return;
    const streak = nextLoginStreak(this.save.perks.dailySupplyDate, today, this.save.perks.loginStreak);
    const supply = getDailySupply(streak);
    this.save = {
      ...this.save,
      gold: this.save.gold + supply.gold * mult,
      abyssCrystals: this.save.abyssCrystals + supply.crystals * mult,
      perks: { ...this.save.perks, dailySupplyDate: today, loginStreak: streak },
      stats: { ...this.save.stats, bestLoginStreak: Math.max(this.save.stats.bestLoginStreak, streak) },
    };
    this.save = this.evaluateAndSyncAchievements(this.save);
    this.persist();
    this.audio.playSfx('boon_pick');
    this.showToast(
      `连续第 ${Math.min(STREAK_CAP, streak)} 天补给：+${supply.gold * mult} 金币、+${supply.crystals * mult} 结晶`,
      'boon',
    );
    if (this.scene === 'hub') this.renderHub();
  }

  // --------------------------------------------------------------------------
  // Audio & Toast Helpers
  // --------------------------------------------------------------------------

  private toggleAudioMode = (): void => {
    this.audio.unlock();
    const next = this.audio.getMode() === 'flow' ? 'synth' : 'flow';
    this.audio.setMode(next);
    this.save = { ...this.save, audioMode: next };
    this.persist();
    this.showToast(next === 'flow' ? '已切换为录制原声音乐' : '已切换为复古合成音轨', 'info');
    this.rerenderCurrentUi();
  };

  private showToast(
    message: string,
    tone: 'info' | 'epic' | 'warn' | 'boon' = 'info',
  ): void {
    const el = document.createElement('div');
    el.className = `toast-item ${tone}`;
    el.textContent = message;
    this.toastStack.appendChild(el);
    window.setTimeout(() => {
      el.remove();
    }, 2800);
  }

  private rerenderCurrentUi(): void {
    if (this.scene === 'title') this.renderTitle();
    else if (this.scene === 'hub') this.renderHub();
    else if (this.scene === 'map') this.renderMap();
  }

  // --------------------------------------------------------------------------
  // Scene: Title & Hub
  // --------------------------------------------------------------------------

  private destroyCombatUi(): void {
    this.touchControls?.destroy();
    this.touchControls = null;
    this.resetAllInputs();
  }

  /** Tears down the combat HUD (timers, listeners, Ult cut-in) before it is replaced or dropped. */
  private disposeHud(): void {
    if (this.hud) {
      this.hud.dismissCutIn();
      this.hud.destroy();
      this.hud = null;
    }
  }

  /** Hides the Awakening cut-in and zeroes its world timer so it can never freeze over a modal. */
  private clearCutInOverlay(): void {
    this.hud?.dismissCutIn();
    if (this.world) this.world.awakeningCutInTimer = 0;
  }

  private enterTitle(): void {
    this.scene = 'title';
    this.paused = false;
    this.world = null;
    this.disposeHud();
    this.runEquippedOverrides = {};
    this.pendingAspectOffer = false;
    this.aspectDraftOptions = [];
    this.destroyCombatUi();
    this.modalLayer.innerHTML = '';
    this.syncViewportMode();
    this.audio.playBgm('title');
    this.updatePresence();
    this.renderTitle();
  }

  private renderTitle(): void {
    const pending = loadRunSnapshot();
    const resumeLabel = pending
      ? `${getClassDef(pending.classId).name} · ${pending.endlessDepth > 0 ? `无尽 ${pending.endlessDepth} 层` : `第 ${pending.map.currentAct} 幕`}`
      : null;
    mountTitleScreen(
      this.uiLayer,
      this.save,
      {
        onEnterHub: () => {
          this.audio.unlock();
          this.enterHub();
        },
        onQuickDaily: () => {
          this.audio.unlock();
          this.confirmDiscardPendingRun(() => {
            this.isDailySelected = true;
            this.isWeeklySelected = false;
            this.startNewRun();
          });
        },
        onToggleAudio: this.toggleAudioMode,
        onOpenSettings: () => this.openSettings(() => {
          this.modalLayer.innerHTML = '';
        }),
        onOpenLegal: () => {
          mountLegalModal(this.modalLayer, () => {
            this.modalLayer.innerHTML = '';
          });
        },
        onResumeRun: pending
          ? () => {
              this.audio.unlock();
              this.resumePendingRun();
            }
          : undefined,
        onExit: this.platform.canExit ? () => this.confirmExit() : undefined,
        isDemo: this.channel === 'demo',
      },
      resumeLabel,
    );
  }

  private resumePendingRun(): void {
    const pending = loadRunSnapshot();
    if (!pending) {
      this.showToast('没有可继续的探索', 'warn');
      this.renderTitle();
      return;
    }
    this.run = pending;
    this.runEquippedOverrides = {};
    for (const looted of pending.itemsLooted) {
      this.tryAutoEquipInRun(looted, true);
    }
    this.isDailySelected = pending.isDaily;
    this.isWeeklySelected = Boolean(pending.weekKey);
    this.showToast('已恢复上次的探索进度', 'boon');
    this.enterMap();
  }

  /** Starting a new run abandons a resumable one; ask first. */
  private confirmDiscardPendingRun(proceed: () => void): void {
    const pending = loadRunSnapshot();
    if (!pending) {
      proceed();
      return;
    }
    mountConfirmModal(this.modalLayer, {
      title: '放弃未完成的探索？',
      body: '你还有一局没打完的探索。开始新的一局会按失败结算旧的那局（保留部分金币与结晶，未带出的装备丢失）。',
      confirmLabel: '放弃旧局，开始新局',
      cancelLabel: '先不了',
      onConfirm: () => {
        this.modalLayer.innerHTML = '';
        this.run = pending;
        const retained = this.retainedOnFailure();
        this.run.gold = retained.gold;
        this.run.crystalsEarned = retained.crystals;
        this.run.itemsLooted = [];
        this.commitRunToSave(false);
        this.run = null;
        proceed();
      },
      onCancel: () => {
        this.modalLayer.innerHTML = '';
      },
    });
  }

  private enterHub(): void {
    this.scene = 'hub';
    this.paused = false;
    this.world = null;
    this.disposeHud();
    this.run = null;
    this.runEquippedOverrides = {};
    this.pendingAspectOffer = false;
    this.aspectDraftOptions = [];
    this.destroyCombatUi();
    this.modalLayer.innerHTML = '';
    this.syncViewportMode();
    this.syncProgressionCosmetics(false);
    this.audio.playBgm('title');
    this.updatePresence();
    this.refreshWeeklyBoard();
    this.renderHub();
  }

  private refreshWeeklyBoard(): void {
    const week = getIsoWeekKey();
    void this.services.leaderboard
      .top({ kind: 'weekly', week }, 5)
      .then((entries) => {
        this.weeklyBoardCache = entries;
        if (this.scene === 'hub' && this.hubTab === 'covenant') {
          this.renderHub();
        }
      })
      .catch(() => undefined);
  }

  private renderHub(): void {
    mountHubScreen(
      this.uiLayer,
      {
        save: this.save,
        activeTab: this.hubTab,
        isDailySelected: this.isDailySelected,
        isWeeklySelected: this.isWeeklySelected,
        codexCategory: this.codexCategory,
        selectedForgeUid: this.selectedForgeUid,
        lastForgeOutcome: this.lastForgeOutcome,
        selectedTalentId: this.selectedTalentId,
        store: this.buildStoreView(),
        isDesktop: this.isDesktopBuyoutMode(),
        weeklyEntries: this.weeklyBoardCache,
        engagement: this.engagement,
        channel: this.channel,
        battlePass: {
          save: this.save,
          battlePass: this.battlePass,
          hasPremium: this.hasBattlePassPremiumAccess(),
          channel: this.channel,
          showWardrobeLink: true,
        },
      },
      {
        onSelectTab: (tab) => {
          this.audio.unlock();
          this.audio.playSfx('ui_tab');
          this.hubTab = tab;
          this.lastForgeOutcome = null;
          if (tab === 'covenant') this.refreshWeeklyBoard();
          if (tab === 'store' || tab === 'battlepass') {
            telemetry.track('store_view', {
              tab,
              channel: this.channel,
              demoMode: this.channel === 'demo',
            });
          }
          this.renderHub();
        },
        onSelectClass: (classId) => {
          this.audio.unlock();
          if (!isClassAllowedInChannel(this.channel, classId)) {
            this.audio.playSfx('ui_upgrade_fail');
            this.showToast(
              getLocale() === 'en-US'
                ? '🔒 Free Demo includes Crimson Blade & Gale Blademaster. Unlock all 10 classes in the Full Version (100% save carry-over)!'
                : '🔒 免费试玩版开放前 2 职业（猩红断刃 / 流光剑客），完整版解锁全 10 职业且 100% 继承存档！',
              'warn',
            );
            return;
          }
          this.audio.playSfx('ui_click');
          this.save = autoEquipUsableWeapon({ ...this.save, selectedClass: classId }, classId);
          this.wardrobeClass = classId;
          const nextDef = getClassDef(classId);
          this.hud?.setClassDef(nextDef);
          this.persist();
          this.renderHub();
        },
        onSelectDifficulty: (diffId) => {
          this.audio.unlock();
          this.audio.playSfx('ui_click');
          this.save = { ...this.save, selectedDifficulty: diffId };
          this.persist();
          this.renderHub();
        },
        onToggleDaily: () => {
          this.audio.unlock();
          this.audio.playSfx('ui_click');
          this.isDailySelected = !this.isDailySelected;
          if (this.isDailySelected) this.isWeeklySelected = false;
          this.renderHub();
        },
        onStartRun: () => {
          this.audio.unlock();
          this.audio.playSfx('ui_click');
          this.confirmDiscardPendingRun(() => this.startNewRun());
        },
        onStartTraining: (classId) => {
          this.audio.unlock();
          this.audio.playSfx('ui_click');
          this.startTrainingArena(classId);
        },
        onStartChallenge: (kind, difficulty = 'standard') => {
          this.audio.unlock();
          this.audio.playSfx('ui_click');
          this.startChallenge(kind, difficulty);
        },
        onStartContraStage: (stageIndex, subMode = 'standard') => {
          this.audio.unlock();
          this.audio.playSfx('ui_click');
          this.startContraStage(stageIndex, subMode);
        },
        onStartHeroTrial: (classId, floor) => {
          this.audio.unlock();
          this.audio.playSfx('ui_click');
          this.startHeroTrial(classId, floor);
        },
        onReforgeItem: (uid) => {
          this.audio.unlock();
          const item = this.save.inventory.find((it) => it.uid === uid);
          if (!item) return;
          const res = reforgeEquipmentAffixes(item, this.save);
          if (!res.ok) {
            this.audio.playSfx('ui_upgrade_fail');
            this.showToast(res.error ?? res.message, 'warn');
            return;
          }
          this.save = this.evaluateAndSyncAchievements(res.save);
          this.selectedForgeUid = res.item.uid;
          this.persist();
          this.audio.playSfx('ui_upgrade_ok');
          telemetry.track('affix_reforge', {
            classId: this.save.selectedClass,
          });
          this.showToast(res.message, 'epic');
          this.renderHub();
        },
        onUpdateCoopConfig: (config: CoopModeConfig) => {
          this.save = { ...this.save, coopConfig: { ...config } };
          this.persist();
          this.renderHub();
        },
        onUpdateProfileName: (name: string) => {
          const clean = String(name || '').replace(/[<>"']/g, '').trim().slice(0, 16) || '破晓旅人';
          this.save = { ...this.save, onlineProfileName: clean };
          this.persist();
          this.showToast(`排行榜昵称已保存：${clean}`, 'boon');
          this.renderHub();
        },
        onImportCloudSave: (code: string) => {
          const res = decodeCloudSaveSnapshot(code);
          if (!res.ok) {
            this.showToast(res.error, 'warn');
            return;
          }
          // Cloud snapshots must never grant or wipe paid entitlements: keep this device's own.
          this.save = this.evaluateAndSyncAchievements({
            ...res.save,
            entitlements: [...this.save.entitlements],
            redeemedCodeIds: [...this.save.redeemedCodeIds],
          });
          this.persist();
          this.syncProgressionCosmetics(false);
          this.audio.playSfx('epic_fanfare');
          this.showToast('☁️ 云端存档快照导入成功！', 'epic');
          this.renderHub();
        },
        onSelectForgeItem: (uid) => {
          this.audio.unlock();
          this.audio.playSfx('ui_click');
          this.selectedForgeUid = uid;
          this.lastForgeOutcome = null;
          this.renderHub();
        },
        onAttemptForge: (uid) => {
          this.audio.unlock();
          const talentBonuses = computeTalentBonuses(this.save.talents);
          const res = attemptForge({
            itemUid: uid,
            save: this.save,
            talentDiscountPct: talentBonuses.forgeDiscountPct,
          });
          if (!res.ok) {
            this.audio.playSfx('ui_upgrade_fail');
            this.showToast(res.error ?? '无法强化', 'warn');
            return;
          }
          this.save = this.evaluateAndSyncAchievements(res.save);
          this.lastForgeOutcome = res.outcome;
          this.selectedForgeUid = res.outcome.item.uid;
          this.persist();
          this.audio.playSfx(res.outcome.success ? 'ui_upgrade_ok' : 'ui_upgrade_fail');
          this.renderHub();
        },
        onEquipItem: (uid) => {
          this.audio.unlock();
          const item = this.save.inventory.find((it) => it.uid === uid);
          if (item && !isItemUsableByClass(item, this.save.selectedClass)) {
            this.audio.playSfx('ui_upgrade_fail');
            this.showToast('这件装备是其他职业专用的', 'warn');
            return;
          }
          this.save = equipItem(this.save, uid);
          this.persist();
          this.audio.playSfx('ui_equip');
          this.showToast('装备已穿戴', 'info');
          this.renderHub();
        },
        onSalvageItem: (uid) => {
          this.audio.unlock();
          const res = salvageItem(this.save, uid);
          if (!res.ok) {
            this.audio.playSfx('ui_upgrade_fail');
            this.showToast(res.error ?? '无法分解', 'warn');
            return;
          }
          this.save = res.save;
          if (this.selectedForgeUid === uid) this.selectedForgeUid = null;
          this.persist();
          this.audio.playSfx('ui_click');
          this.showToast(`已分解，获得 +${res.soulsGained} 深渊之魂`, 'boon');
          this.renderHub();
        },
        onSelectTalent: (nodeId) => {
          this.audio.unlock();
          this.audio.playSfx('ui_click');
          this.selectedTalentId = nodeId;
          this.renderHub();
        },
        onUpgradeTalent: (nodeId) => {
          this.audio.unlock();
          const res = upgradeTalent(this.save, nodeId);
          if (!res.ok) {
            this.audio.playSfx('ui_upgrade_fail');
            this.showToast(res.error ?? '升级失败', 'warn');
            return;
          }
          this.save = res.save;
          this.persist();
          this.audio.playSfx('ui_upgrade_ok');
          this.showToast('深渊星盘节点已点亮！', 'epic');
          this.renderHub();
        },
        onClaimAchievement: (id) => {
          const res = claimAchievementReward(this.save, id);
          if (res.claimed) {
            this.save = res.save;
            this.persist();
            this.audio.playSfx('epic_fanfare');
            this.showToast(`领取成就奖励 +${res.crystalsGained} 💎`, 'epic');
            this.renderHub();
          }
        },
        onClaimAllAchievements: () => {
          const res = claimAllAchievements(this.save);
          if (res.totalCrystalsGained > 0) {
            this.save = res.save;
            this.persist();
            this.audio.playSfx('epic_fanfare');
            this.showToast(`一键领取 +${res.totalCrystalsGained} 💎`, 'epic');
            this.renderHub();
          }
        },
        onClaimBounty: (bountyId) => {
          const res = claimBountySlot(this.engagement, bountyId);
          if (!res.claimed) return;
          this.engagement = res.state;
          saveEngagementState(this.engagement);
          this.save = {
            ...this.save,
            gold: this.save.gold + res.claimed.rewardGold,
            abyssCrystals: this.save.abyssCrystals + res.claimed.rewardCrystals,
            abyssShards: this.save.abyssShards + res.claimed.rewardShards,
          };
          this.persist();
          this.audio.playSfx('bounty_claim');
          this.awardBattlePassXp(BATTLEPASS_XP_REWARDS.bountyClaim, true);
          telemetry.track('bounty_claim', { bountyId });
          const nextMsg = res.replacement ? ` · 已刷新新悬赏「${res.replacement.title}」` : '';
          this.showToast(
            `🎯 悬赏「${res.claimed.title}」领奖：+${res.claimed.rewardGold} 金币 · +${res.claimed.rewardCrystals} 💎 · +${res.claimed.rewardShards} 残片 · +${BATTLEPASS_XP_REWARDS.bountyClaim} 战令XP${nextMsg}`,
            'epic',
          );
          this.renderHub();
        },
        onToggleAudio: this.toggleAudioMode,
        onBackToTitle: () => {
          this.audio.playSfx('ui_click');
          this.enterTitle();
        },
        onOpenSettings: () => {
          this.audio.playSfx('ui_click');
          this.openSettings(() => {
            this.modalLayer.innerHTML = '';
            this.renderHub();
          });
        },
        store: {
          onRedeem: (code) => void this.handleRedeem(code),
          onBuyOnline: (pid, ch) => void this.handleBuyOnline(pid, ch),
          onEquipCosmetic: (kind, id) => {
            this.audio.unlock();
            this.save = equipCosmetic(this.save, kind, id, this.wardrobeClass);
            this.syncPlayerLook(this.wardrobeClass);
            this.persist();
            this.audio.playSfx('ui_equip');
            telemetry.track('cosmetic_equip', {
              cosmeticKind: kind,
              cosmeticId: id ?? 'default',
              classId: this.wardrobeClass,
            });
            this.renderHub();
          },
          onWardrobeClass: (cid) => {
            this.audio.unlock();
            this.audio.playSfx('ui_click');
            this.wardrobeClass = cid;
            this.renderHub();
          },
          onClaimDaily: (double) => void this.claimDailySupply(double),
          onUnlockCosmeticShard: (ent, cost, label) => this.unlockCosmeticWithShards(ent, cost, label),
          onUnlockCosmeticStarlight: (ent, cost, label) => this.unlockCosmeticWithStarlight(ent, cost, label),
          onRestorePurchases: () => void this.handleRestorePurchases(),
          onOpenBattlePass: () => {
            this.audio.unlock();
            this.audio.playSfx('ui_tab');
            this.hubTab = 'battlepass';
            telemetry.track('store_view', {
              tab: 'battlepass',
              channel: this.channel,
              demoMode: this.channel === 'demo',
            });
            this.renderHub();
          },
        },
        battlePass: {
          onClaimTier: (tier, track) => this.handleClaimBattlePassTier(tier, track),
          onClaimAll: () => this.handleClaimAllBattlePass(),
          onUpgradePremium: () => this.handleUpgradeBattlePassPremium(),
          onOpenWardrobe: () => {
            this.audio.unlock();
            this.audio.playSfx('ui_tab');
            this.hubTab = 'store';
            telemetry.track('store_view', {
              tab: 'store',
              channel: this.channel,
              demoMode: this.channel === 'demo',
            });
            this.renderHub();
          },
        },
        abyss: {
          onToggleCovenant: (id) => {
            this.audio.unlock();
            this.audio.playSfx('ui_click');
            const sel = this.save.covenant.selected;
            const next = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
            this.save = { ...this.save, covenant: { ...this.save.covenant, selected: next } };
            this.persist();
            this.renderHub();
          },
          onClearCovenants: () => {
            this.audio.unlock();
            this.audio.playSfx('ui_click');
            this.save = { ...this.save, covenant: { ...this.save.covenant, selected: [] } };
            this.persist();
            this.renderHub();
          },
          onToggleWeekly: () => {
            this.audio.unlock();
            this.audio.playSfx('ui_click');
            this.isWeeklySelected = !this.isWeeklySelected;
            if (this.isWeeklySelected) this.isDailySelected = false;
            this.renderHub();
          },
          onUpgradeCamp: (id) => {
            this.audio.unlock();
            const res = upgradeCampFacility(this.save, id);
            if (!res.ok) {
              this.audio.playSfx('ui_upgrade_fail');
              this.showToast(res.error ?? '无法升级', 'warn');
              return;
            }
            this.save = res.save;
            this.persist();
            this.audio.playSfx('ui_upgrade_ok');
            this.showToast('营地设施升级完成', 'epic');
            this.renderHub();
          },
          onSelectCodexCategory: (cat) => {
            this.audio.unlock();
            this.audio.playSfx('ui_tab');
            this.codexCategory = cat;
            this.renderHub();
          },
        },
      },
    );
  }

  /** Covenants in force for the current run (weekly runs use the week's fixed pair). */
  /** Max HP as combat will see it, so map, campfire and altar numbers match the fight. */
  private runMaxHp(base: number): number {
    return Math.round(base * (this.currentRoomModifier()?.playerHpMult ?? 1));
  }

  private runCovenantEffect() {
    const camp = computeCampBonuses(this.save.camp);
    return computeCovenantEffect(this.run?.covenants ?? [], camp.covenantRewardPct);
  }

  /** Room rule changes from the daily modifier and the run's covenants combined. */
  private currentRoomModifier(): RoomModifier | undefined {
    if (!this.run) return undefined;
    const daily = this.run.isDaily ? this.currentDailyModifier().room : null;
    const cov = (this.run.covenants ?? []).length ? this.runCovenantEffect().room : null;
    if (!daily && !cov) return undefined;
    return mergeModifiers(daily, cov);
  }

  // --------------------------------------------------------------------------
  // Run Initialization & Star-Map
  // --------------------------------------------------------------------------

  private startNewRun(): void {
    if (!isClassAllowedInChannel(this.channel, this.save.selectedClass)) {
      const allowed = getChannelPolicy(this.channel).demoAllowedClasses?.[0] ?? 'berserker';
      this.save = autoEquipUsableWeapon({ ...this.save, selectedClass: allowed }, allowed);
    }
    const talents = computeTalentBonuses(this.save.talents);
    const camp = computeCampBonuses(this.save.camp);
    const weekKey = this.isWeeklySelected && !this.isDailySelected ? getIsoWeekKey() : null;
    const map = weekKey
      ? { ...generateRunMap({ seed: weeklySeed(weekKey) }), weekKey }
      : generateRunMap({
          isDaily: this.isDailySelected,
          dailyDate: this.isDailySelected ? getDailyDateString() : undefined,
        });
    // Weekly runs use the week's covenants so every player faces the same rules;
    // challenge runs and the daily seed keep their own rules plus any signed covenants.
    const covenants: CovenantId[] = weekKey ? weeklyCovenants(weekKey) : [...this.save.covenant.selected];
    const cov = computeCovenantEffect(covenants, camp.covenantRewardPct);

    this.save = {
      ...this.save,
      stats: {
        ...this.save.stats,
        runsStarted: this.save.stats.runsStarted + 1,
      },
    };
    this.persist();
    telemetry.track('run_start', {
      classId: this.save.selectedClass,
      difficultyId: weekKey ? 'normal' : this.save.selectedDifficulty,
      roomMode: weekKey ? 'weekly' : this.isDailySelected ? 'daily' : 'standard',
      channel: this.channel,
      demoMode: this.channel === 'demo',
      locale: getLocale(),
    });

    this.runEquippedOverrides = {};
    this.pendingAspectOffer = false;
    this.aspectDraftOptions = [];
    const potionMax = 3 + talents.potionMaxBonus;
    this.run = {
      map,
      classId: this.save.selectedClass,
      // The weekly race is always on normal so times compare.
      difficultyId: weekKey ? 'normal' : this.save.selectedDifficulty,
      isDaily: this.isDailySelected && !weekKey,
      hpRatio: 1,
      mpRatio: 1,
      awakeningCharge: Math.min(100, 35 + camp.startAwakening),
      potions: {
        hp: Math.max(0, potionMax + camp.extraHpPotions + cov.potionDelta),
        mp: Math.max(0, potionMax + camp.extraMpPotions + cov.potionDelta),
      },
      potionMax: potionMax + Math.max(camp.extraHpPotions, camp.extraMpPotions),
      rerollsLeft: 1 + talents.rerolls + camp.extraRerolls,
      reviveCoins: cov.noRevive ? 0 : EXTRACT_CONFIG.baseReviveCoins + talents.reviveCoins,
      gold: talents.startGold,
      crystalsEarned: 0,
      soulsEarned: 0,
      itemsLooted: [],
      boonIds: [],
      duoIds: [],
      campBonusAtkPct: 0,
      endlessDepth: 0,
      extractionMult: 1,
      kills: 0,
      elitesKilled: 0,
      bossesKilled: 0,
      pillarsCleared: 0,
      treasureGoblinsKilled: 0,
      maxCombo: 0,
      duosTriggered: 0,
      adReviveUsed: cov.noRevive,
      covenants,
      shardsEarned: 0,
      weekKey,
      combatSeconds: 0,
      killsByEnemy: {},
      affixesSeen: [],
      eventsResolved: 0,
      flowRating: 0,
      aspectId: null,
      aspectOffered: false,
      perfectDodges: 0,
      executes: 0,
      staggerBreaks: 0,
      multiKills: 0,
      chestsOpened: 0,
      sRankRooms: 0,
      highestRank: 'F',
    };

    if (cov.heat > 0) {
      this.showToast(
        `${weekKey ? '本周契约' : '深渊契约'}生效：${covenants.map((id) => COVENANTS[id].name).join('、')} · 热度 🔥${cov.heat}`,
        'epic',
      );
    }

    this.startDraftsLeft = camp.startDrafts;
    if (this.startDraftsLeft > 0) {
      // Show the map behind the opening drafts so the player sees where the run starts.
      this.enterMap();
      this.openBoonDraft('start');
      return;
    }
    this.enterMap();
  }

  private activeEquipped(): EquipmentItem[] {
    const classId = this.run?.classId ?? this.save.selectedClass;
    const base = getActiveEquippedItems(this.save, classId);
    if (!this.run) return base;
    const bySlot = new Map<EquipSlot, EquipmentItem>();
    for (const it of base) bySlot.set(it.slot, it);
    for (const slot of ['weapon', 'armor', 'accessory'] as EquipSlot[]) {
      const ov = this.runEquippedOverrides[slot];
      if (ov && isItemUsableByClass(ov, classId)) {
        bySlot.set(slot, ov);
      }
    }
    return Array.from(bySlot.values());
  }

  /** Evaluates a newly obtained in-run item; equips immediately only if total loadout score (incl. set bonuses) improves. */
  private tryAutoEquipInRun(item: EquipmentItem, silent = false): boolean {
    if (!this.run) return false;
    if (!isItemUsableByClass(item, this.run.classId)) return false;
    const currentList = this.activeEquipped();
    const current = currentList.find((it) => it.slot === item.slot);
    if (current && current.uid === item.uid) return false;
    const simulatedList = [...currentList.filter((it) => it.slot !== item.slot), item];
    if (scoreLoadout(simulatedList) <= scoreLoadout(currentList)) return false;

    const beforeBonuses = computeEquipmentBonuses(currentList);
    this.runEquippedOverrides[item.slot] = item;
    const afterList = this.activeEquipped();
    const afterBonuses = computeEquipmentBonuses(afterList);

    this.refreshLiveWorldEquipment();

    if (!silent) {
      const dAtk = afterBonuses.flatAtk - beforeBonuses.flatAtk;
      const dHp = afterBonuses.flatHp - beforeBonuses.flatHp;
      const parts: string[] = [];
      if (dAtk !== 0) parts.push(`${dAtk > 0 ? '+' : ''}${dAtk} ATK`);
      if (dHp !== 0) parts.push(`${dHp > 0 ? '+' : ''}${dHp} HP`);
      for (const sid of ['mazhan', 'youhun', 'tianyu', 'xinghe', 'shenghui', 'yingsha', 'ronghe'] as SetId[]) {
        const prevCnt = beforeBonuses.activeSets[sid] ?? 0;
        const nextCnt = afterBonuses.activeSets[sid] ?? 0;
        if (nextCnt >= 3 && prevCnt < 3) parts.push(`${SET_META[sid].name}3件激活`);
        else if (nextCnt >= 2 && prevCnt < 2) parts.push(`${SET_META[sid].name}2件激活`);
      }
      const statSuffix = parts.length > 0 ? ` (${parts.join(' / ')})` : '';
      this.showToast(`⬆️ 即时穿戴生效: ${item.name}${statSuffix}`, 'epic');
    }
    return true;
  }

  /** Re-applies equipment bonuses, weapon enhance aura, and active set mods into an active CombatWorld. */
  private refreshLiveWorldEquipment(): void {
    if (!this.run || !this.world) return;
    const classDef = getClassDef(this.run.classId);
    const nextMods = this.computeCurrentMods();
    if (this.world.modifier) {
      nextMods.atkPct += this.world.modifier.playerAtkPct;
      nextMods.chillChance += this.world.modifier.chillChance;
      nextMods.cdrPct += this.world.modifier.cdrPct;
      nextMods.lifestealPct += this.world.modifier.lifestealPct;
    }
    const bonuses = this.computeBuildBonuses();
    const p = this.world.player;
    const oldMaxHp = p.maxHp;
    const oldMaxMp = p.maxMp;
    const newMaxHp = Math.max(
      120,
      Math.round(
        (classDef.maxHp + (bonuses.flatHp ?? 0) + nextMods.maxHpBonus) *
          (this.world.modifier?.playerHpMult ?? 1),
      ),
    );
    const newMaxMp = Math.max(
      80,
      Math.round(classDef.maxMp + (bonuses.flatMp ?? 0) + nextMods.maxMpBonus),
    );
    const newAtk = Math.max(15, Math.round(classDef.baseAtk + (bonuses.flatAtk ?? 0)));
    const newCritRate = Math.max(0.05, Math.min(0.9, classDef.critRate + (bonuses.critRate ?? 0)));
    const newCritDmg = classDef.critDmg + (bonuses.critDmg ?? 0);

    this.world.mods = nextMods;
    p.maxHp = newMaxHp;
    if (newMaxHp > oldMaxHp) p.hp = Math.min(newMaxHp, p.hp + (newMaxHp - oldMaxHp));
    else p.hp = Math.min(newMaxHp, p.hp);
    p.maxMp = newMaxMp;
    if (newMaxMp > oldMaxMp) p.mp = Math.min(newMaxMp, p.mp + (newMaxMp - oldMaxMp));
    else p.mp = Math.min(newMaxMp, p.mp);
    p.atk = newAtk;
    p.critRate = newCritRate;
    p.critDmg = newCritDmg;
    p.weaponEnhanceLevel = bonuses.weaponEnhanceLevel ?? 0;
  }

  private getShopUpgradeBadge(item: EquipmentItem): string | null {
    if (!this.run || !isItemUsableByClass(item, this.run.classId)) return null;
    const currentList = this.activeEquipped();
    const simulated = [...currentList.filter((it) => it.slot !== item.slot), item];
    if (scoreLoadout(simulated) <= scoreLoadout(currentList)) return null;
    const before = computeEquipmentBonuses(currentList);
    const after = computeEquipmentBonuses(simulated);
    const dAtk = after.flatAtk - before.flatAtk;
    const dHp = after.flatHp - before.flatHp;
    const parts: string[] = [];
    if (dAtk > 0) parts.push(`+${dAtk} ATK`);
    if (dHp > 0) parts.push(`+${dHp} HP`);
    for (const sid of ['mazhan', 'youhun', 'tianyu', 'xinghe', 'shenghui', 'yingsha', 'ronghe'] as SetId[]) {
      const prevCnt = before.activeSets[sid] ?? 0;
      const nextCnt = after.activeSets[sid] ?? 0;
      if (nextCnt >= 3 && prevCnt < 3) parts.push(`${SET_META[sid].name}3件`);
      else if (nextCnt >= 2 && prevCnt < 2) parts.push(`${SET_META[sid].name}2件`);
    }
    return `⬆️ 购入即穿戴${parts.length ? ` ${parts.join(' / ')}` : ''}`;
  }

  private computeCurrentMods(): BoonCombatMods {
    const equipped = this.activeEquipped();
    const mods = aggregateBoonMods({
      boonIds: this.run?.boonIds ?? [],
      duoIds: this.run?.duoIds ?? [],
      equippedItems: equipped,
      relicIds: this.run?.relicIds ?? [],
    });
    if (this.run && this.run.campBonusAtkPct > 0) {
      mods.atkPct += this.run.campBonusAtkPct;
    }
    return mods;
  }

  private computeBuildBonuses(): PlayerBuildBonuses {
    const equipped = this.activeEquipped();
    const eq = computeEquipmentBonuses(equipped);
    const tal = computeTalentBonuses(this.save.talents);
    const activeClass = this.run?.classId ?? this.save.selectedClass;
    const mastery = getClassMasteryInfo(activeClass, this.engagement.masteryXp[activeClass] ?? 0);
    // Equipment crit rate / crit damage already reach combat through aggregateBoonMods
    // (critRateBonus / critDmgBonus); adding them here as well counted them twice.
    return {
      flatAtk: eq.flatAtk + tal.atk + mastery.flatAtk,
      flatHp: eq.flatHp + tal.hp + mastery.flatHp,
      flatMp: eq.flatMp + tal.mp,
      critRate: tal.critRate + mastery.critRate,
      critDmg: 0,
      weaponEnhanceLevel: eq.weaponEnhanceLevel,
      potionMax: this.run?.potionMax ?? 3 + tal.potionMaxBonus,
    };
  }

  private enterMap(): void {
    if (!this.run) return;
    saveRunSnapshot(this.run);
    this.scene = 'map';
    this.paused = false;
    this.world = null;
    this.disposeHud();
    this.destroyCombatUi();
    this.modalLayer.innerHTML = '';
    this.syncViewportMode();
    this.audio.playBgm('title');
    this.updatePresence();
    this.renderMap();
  }

  private renderMap(): void {
    if (!this.run) return;
    const classDef = getClassDef(this.run.classId);
    const equipped = this.activeEquipped();
    const mods = this.computeCurrentMods();
    const bonuses = this.computeBuildBonuses();
    const maxHp = this.runMaxHp(classDef.maxHp + (bonuses.flatHp ?? 0) + mods.maxHpBonus);
    const maxMp = Math.round(classDef.maxMp + (bonuses.flatMp ?? 0) + mods.maxMpBonus);

    mountMapScreen(
      this.uiLayer,
      {
        runMap: this.run.map,
        classDef,
        hp: maxHp * this.run.hpRatio,
        maxHp,
        mp: maxMp * this.run.mpRatio,
        maxMp,
        gold: this.run.gold,
        crystalsEarned: this.run.crystalsEarned,
        soulsEarned: this.run.soulsEarned,
        reviveCoins: this.run.reviveCoins,
        rerollsLeft: this.run.rerollsLeft,
        potions: this.run.potions,
        extractionMult: this.run.extractionMult,
        endlessDepth: this.run.endlessDepth,
        ownedBoonIds: this.run.boonIds,
        ownedDuoIds: this.run.duoIds,
        ownedRelicIds: this.run.relicIds ?? [],
        equippedItems: equipped,
        mods,
        audioMode: this.audio.getMode(),
        covenantNames: (this.run.covenants ?? []).map((id) => COVENANTS[id].name),
        covenantHeat: this.runCovenantEffect().heat,
        shardsEarned: this.run.shardsEarned ?? 0,
        flowRating: this.run.flowRating ?? 0,
        inRunEquippedUids: new Set(
          Object.values(this.runEquippedOverrides)
            .filter((it): it is EquipmentItem => Boolean(it))
            .map((it) => it.uid),
        ),
        activeAspect: getAspectDef(this.run.aspectId) ?? null,
      },
      {
        onSelectNode: (nodeId) => this.handleSelectMapNode(nodeId),
        onToggleAudio: this.toggleAudioMode,
        onOpenSettings: () =>
          this.openSettings(() => {
            this.modalLayer.innerHTML = '';
            this.renderMap();
          }),
        onSaveToTitle: () => {
          if (this.run) saveRunSnapshot(this.run);
          this.persist();
          this.showToast('探索进度已自动保存', 'info');
          this.enterTitle();
        },
        onRevertRunEquip: (slot) => {
          if (!this.runEquippedOverrides[slot]) return;
          delete this.runEquippedOverrides[slot];
          this.showToast('已切回局外原装装备', 'info');
          this.renderMap();
        },
        onAbandonRun: () => {
          const retained = this.retainedOnFailure();
          mountConfirmModal(this.modalLayer, {
            title: '放弃本次探索？',
            body: `放弃后按失败结算：保留 ${retained.gold} 金币、${retained.crystals} 结晶，本局拾取的 ${this.run?.itemsLooted.length ?? 0} 件装备会丢失。`,
            confirmLabel: '确认放弃',
            cancelLabel: '继续探索',
            onConfirm: () => this.abandonRun(),
            onCancel: () => {
              this.modalLayer.innerHTML = '';
            },
          });
        },
      },
    );
  }

  private handleSelectMapNode(nodeId: string): void {
    if (!this.run) return;
    this.run.map = selectMapNode(this.run.map, nodeId);
    const node = this.run.map.nodes[nodeId];
    if (!node) return;

    if (node.type === 'campfire') {
      this.openCampfire();
    } else if (node.type === 'altar') {
      this.openAltar();
    } else if (node.type === 'shop') {
      this.openShop();
    } else if (node.type === 'event') {
      this.openEvent(nodeId);
    } else {
      const roomMode =
        node.type === 'boss'
          ? 'boss'
          : node.type === 'hell_pillar'
            ? 'hell_pillar'
            : 'combat';
      this.startCombatRoom({
        roomMode,
        act: node.act,
        layer: node.layer,
        bgKey: node.roomBgKey,
      });
    }
  }

  // --------------------------------------------------------------------------
  // Non-Combat Star-Map Node Modals
  // --------------------------------------------------------------------------

  private openCampfire(): void {
    if (!this.run) return;
    this.scene = 'campfire';
    this.syncViewportMode();
    const classDef = getClassDef(this.run.classId);
    const mods = this.computeCurrentMods();
    const bonuses = this.computeBuildBonuses();
    const maxHp = this.runMaxHp(classDef.maxHp + (bonuses.flatHp ?? 0) + mods.maxHpBonus);
    const maxMp = Math.round(classDef.maxMp + (bonuses.flatMp ?? 0) + mods.maxMpBonus);

    const restHeal = 0.45 * this.runCovenantEffect().campHealMult + computeCampBonuses(this.save.camp).campRestBonus;
    mountCampfireModal(this.modalLayer, {
      restHealPct: restHeal,
      hp: maxHp * this.run.hpRatio,
      maxHp,
      mp: maxMp * this.run.mpRatio,
      maxMp,
      onRest: () => {
        if (!this.run) return;
        const heal = restHeal;
        this.run.hpRatio = Math.min(1, this.run.hpRatio + heal);
        this.run.mpRatio = Math.min(1, this.run.mpRatio + 0.55);
        this.run.potions.hp = Math.min(this.run.potionMax, this.run.potions.hp + 1);
        this.run.map = markNodeCleared(this.run.map);
        this.audio.playSfx('potion');
        this.showToast(`营地休整完成：恢复 ${Math.round(heal * 100)}% 生命、魔力并补充 +1 生命药剂`, 'boon');
        this.enterMap();
      },
      onTemper: () => {
        if (!this.run) return;
        this.run.campBonusAtkPct += 0.15;
        this.run.rerollsLeft += 1;
        this.run.map = markNodeCleared(this.run.map);
        this.audio.playSfx('forge_hammer');
        this.showToast('战魂淬火：攻击力 +15%，获得 +1 命运重骰骰子', 'epic');
        this.enterMap();
      },
    });
  }

  private openAltar(): void {
    if (!this.run) return;
    this.scene = 'altar';
    this.syncViewportMode();
    const classDef = getClassDef(this.run.classId);
    const mods = this.computeCurrentMods();
    const bonuses = this.computeBuildBonuses();
    const maxHp = this.runMaxHp(classDef.maxHp + (bonuses.flatHp ?? 0) + mods.maxHpBonus);

    mountAltarModal(this.modalLayer, {
      hp: maxHp * this.run.hpRatio,
      maxHp,
      onSacrificeForBoon: () => {
        if (!this.run) return;
        this.run.hpRatio = Math.max(0.12, this.run.hpRatio * 0.8);
        this.run.map = markNodeCleared(this.run.map);
        this.openBoonDraft('altar');
      },
      onPrayForWealth: () => {
        if (!this.run) return;
        this.run.gold += 160;
        this.run.crystalsEarned += 10;
        this.run.map = markNodeCleared(this.run.map);
        this.audio.playSfx('epic_fanfare');
        this.showToast('深渊赐财：获得 +160 金币与 +10 深渊结晶', 'epic');
        this.enterMap();
      },
      onLeave: () => {
        if (!this.run) return;
        this.run.map = markNodeCleared(this.run.map);
        this.enterMap();
      },
    });
  }

  private openShop(): void {
    if (!this.run) return;
    this.scene = 'shop';
    this.syncViewportMode();
    const discount = computeCampBonuses(this.save.camp).shopDiscount;
    const noRevive = this.runCovenantEffect().noRevive;
    this.shopListings = generateShopInventory({
      act: this.run.map.currentAct,
      difficulty: this.run.difficultyId,
      classId: this.run.classId,
    })
      .filter((l) => !(noRevive && l.kind === 'revive_coin'))
      .map((l) => (discount > 0 ? { ...l, goldCost: discountedPrice(l.goldCost, discount) } : l));
    this.renderShopModal();
  }

  private eventContext(): EventContext | null {
    if (!this.run) return null;
    return {
      act: this.run.map.currentAct,
      gold: this.run.gold,
      crystals: this.run.crystalsEarned,
      hpRatio: this.run.hpRatio,
      potions: { ...this.run.potions },
      potionMax: this.run.potionMax,
      shopDiscount: computeCampBonuses(this.save.camp).shopDiscount,
      noRevive: this.runCovenantEffect().noRevive,
      eventFlags: [...(this.run.eventFlags ?? [])],
    };
  }

  private openEvent(nodeId: string): void {
    const ctx = this.eventContext();
    if (!this.run || !ctx) return;
    this.scene = 'shop';
    this.syncViewportMode();
    const eventId = pickEvent(this.run.map.seed, nodeId, {
      act: this.run.map.currentAct,
      eventFlags: [...(this.run.eventFlags ?? [])],
    });
    mountEventModal(this.modalLayer, {
      view: describeEvent(eventId, ctx),
      onChoose: (optionId) => {
        const c = this.eventContext();
        if (!this.run || !c) return;
        const out = resolveEvent(eventId, optionId, c, this.run.map.seed, nodeId);
        if (!out) return;
        this.run = applyEventOutcome(this.run, out);
        if (out.setFlag) {
          const flags = new Set(this.run.eventFlags ?? []);
          flags.add(out.setFlag);
          this.run.eventFlags = [...flags];
        }
        if (out.reforgeCores && out.reforgeCores > 0) {
          this.save = { ...this.save, reforgeCores: (this.save.reforgeCores ?? 0) + out.reforgeCores };
          this.persist();
          this.showToast(`✨ 获得 +${out.reforgeCores} 枚词缀重铸核心！`, 'epic');
        }
        this.run.map = markNodeCleared(this.run.map);
        if (optionId !== 'leave') this.run.eventsResolved = (this.run.eventsResolved ?? 0) + 1;
        if (out.message && optionId !== 'leave') this.showToast(out.message, out.tone);
        if (out.tone === 'epic') this.audio.playSfx('epic_fanfare');
        else if (optionId !== 'leave') this.audio.playSfx('boon_pick');
        if (out.followUp === 'equipment') {
          const item = generateEquipmentDrop({
            rarity: out.equipmentRarity,
            act: this.run.map.currentAct,
            classId: this.run.classId,
          });
          this.run.itemsLooted.push(item);
          if (!this.tryAutoEquipInRun(item)) {
            this.showToast(`获得遗物：${item.name}`, 'epic');
          }
        }
        if (out.grantRelic) {
          this.openRelicDraft(() => {
            if (out.followUp === 'boon_draft') {
              this.openBoonDraft('event', [], out.boonRarityBonus ?? 0);
            } else {
              this.enterMap();
            }
          });
          return;
        }
        if (out.followUp === 'boon_draft') {
          // Not saved until the draft is picked: a reload re-opens this event, and
          // the seeded roll gives the same result, so nothing is lost or re-rolled.
          this.openBoonDraft('event', [], out.boonRarityBonus ?? 0);
        } else {
          this.enterMap();
        }
      },
    });
  }

  private openRelicDraft(onDone: () => void): void {
    if (!this.run) {
      onDone();
      return;
    }
    const owned = this.run.relicIds ?? [];
    const options: RelicDef[] = rollRelicDraft(
      (this.run.map.seed ^ (owned.length * 7919) ^ (this.run.map.currentAct * 1013)) >>> 0,
      owned,
      3,
    );
    if (options.length === 0) {
      onDone();
      return;
    }
    this.scene = 'boon_draft';
    this.draftOptions = [];
    this.aspectDraftOptions = [];
    this.resetAllInputs();
    this.syncViewportMode();
    const cardsHtml = options
      .map(
        (r, i) => `
          <button class="boon-card" data-relic-idx="${i}" data-hotkey="${i + 1}" type="button" style="border-color:${
            r.rarity === 'cursed' ? '#ff4d6d' : r.rarity === 'epic' ? '#ffb038' : '#5ce6ff'
          }">
            <span class="hotkey-badge">[${i + 1}]</span>
            <div style="font-size:28px">${r.icon}</div>
            <div style="font-size:16px;font-weight:900;color:#ffe6aa">${r.name}</div>
            <div class="badge-pill" style="font-size:10px;border-color:${
              r.rarity === 'cursed' ? '#ff4d6d' : '#ffd35c'
            };color:${r.rarity === 'cursed' ? '#ff9eb0' : '#ffe6aa'}">${t(
              r.rarity === 'cursed'
                ? 'modal.relic.rarity.cursed'
                : r.rarity === 'epic'
                  ? 'modal.relic.rarity.epic'
                  : 'modal.relic.rarity.rare',
            )}</div>
            <div style="font-size:12px;color:#e8dff5;line-height:1.5">${r.desc}</div>
            <div style="font-size:11px;color:#ff8ea0;font-weight:700">${r.curseDesc}</div>
          </button>
        `,
      )
      .join('');
    this.modalLayer.innerHTML = `
      <div class="modal-overlay" data-modal="relic-draft">
        <div class="gothic-panel" style="width:820px;max-width:100%;padding:22px;display:flex;flex-direction:column;gap:14px;">
          <div style="text-align:center">
            <div style="font-size:12px;letter-spacing:0.22em;color:#ff8ea0">${t('modal.relic.eyebrow')}</div>
            <div style="font-size:24px;font-weight:900;color:#ffe6aa;margin-top:4px">${t('modal.relic.title')}</div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;">
            ${cardsHtml}
          </div>
          <div style="text-align:center">
            <button class="iron-btn" id="relic-skip-btn" type="button" data-back="1">${t('modal.relic.skip')}</button>
          </div>
        </div>
      </div>
    `;
    enhanceModalA11y(this.modalLayer, { onEscape: () => { this.modalLayer.innerHTML = ''; onDone(); } });
    this.modalLayer.querySelectorAll<HTMLButtonElement>('[data-relic-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.relicIdx);
        const picked = options[idx];
        if (picked && this.run) {
          this.run.relicIds = [...(this.run.relicIds ?? []), picked.id];
          this.audio.playSfx('epic_fanfare');
          this.showToast(`${picked.icon} 铭刻遗物：【${picked.name}】！`, 'epic');
        }
        this.modalLayer.innerHTML = '';
        onDone();
      });
    });
    this.modalLayer.querySelector('#relic-skip-btn')?.addEventListener('click', () => {
      this.modalLayer.innerHTML = '';
      onDone();
    });
  }

  private renderShopModal(): void {
    if (!this.run) return;
    mountGoblinShopModal(this.modalLayer, {
      gold: this.run.gold,
      listings: this.shopListings,
      getUpgradeBadge: (eq) => this.getShopUpgradeBadge(eq),
      onBuy: (listingId) => {
        if (!this.run) return;
        const item = this.shopListings.find((l) => l.id === listingId);
        if (!item || item.purchased || this.run.gold < item.goldCost) return;

        this.run.gold -= item.goldCost;
        item.purchased = true;

        if (item.kind === 'equipment' && item.item) {
          this.run.itemsLooted.push(item.item);
          if (!this.tryAutoEquipInRun(item.item)) {
            this.showToast(`购入装备：${item.item.name}`, 'epic');
          }
        } else if (item.kind === 'boon' && item.boonId) {
          if (!this.run.boonIds.includes(item.boonId)) {
            this.run.boonIds.push(item.boonId);
          }
          this.showToast(`习得祝福：${item.title}`, 'boon');
        } else if (item.kind === 'potion_pack') {
          this.run.hpRatio = Math.min(1, this.run.hpRatio + 0.45);
          this.run.mpRatio = Math.min(1, this.run.mpRatio + 0.45);
          this.run.potions.hp = Math.min(this.run.potionMax + 2, this.run.potions.hp + 2);
          this.run.potions.mp = Math.min(this.run.potionMax + 2, this.run.potions.mp + 2);
          this.showToast('炼金补给已生效', 'info');
        } else if (item.kind === 'revive_coin') {
          this.run.reviveCoins += 1;
          this.showToast('获得 +1 深渊复活币', 'epic');
        }

        this.audio.playSfx('boon_pick');
        this.renderShopModal();
      },
      onLeave: () => {
        if (!this.run) return;
        this.run.map = markNodeCleared(this.run.map);
        this.enterMap();
      },
    });
  }

  // --------------------------------------------------------------------------
  // Live Combat Room
  // --------------------------------------------------------------------------

  private startCombatRoom(opts: {
    roomMode: CombatWorld['roomMode'];
    act: number;
    layer: number;
    bgKey?: string;
    endlessDepth?: number;
    seed?: number;
    bossPair?: boolean;
    bossIdOverride?: EnemyId;
    timeTrial?: boolean;
    enemyHpMult?: number;
    enemyAtkMult?: number;
    contraStageIndex?: number;
    contraSubMode?: ContraSubMode;
    arcadeStageOffset?: number;
    initialContraLives?: number;
    initialContraWeapon?: ContraWeaponId | null;
    initialContraReserveWeapon?: ContraWeaponId | null;
    initialContraBombs?: number;
    initialContraScore?: number;
    endlessMutators?: EndlessMutatorDef[];
    heroTrialSpec?: HeroTrialFloorSpec;
  }): void {
    if (!this.run) return;
    this.scene = 'combat';
    this.paused = false;
    this.pausedBackdropDirty = true;
    this.hudFrameCounter = 0;
    this.lastHudCombo = -1;
    this.lastHudEnemies = -1;
    this.lastHudBossHp = -1;
    this.lastPerfHudMs = 0;
    this.accumSec = 0;
    this.fpsSampler.reset();
    resetLivePerfMetrics();
    this.destroyCombatUi();
    this.modalLayer.innerHTML = '';
    this.syncPlayerLook(this.run.classId);

    const mods = this.computeCurrentMods();
    const bonuses = this.computeBuildBonuses();
    const elementCounts = countElementTags(this.run.boonIds);
    const activeCosmetics = resolveActiveCosmetics(this.save, this.run.classId);
    const isTraining = opts.roomMode === 'training';
    const coopConfig = !isTraining && this.save.coopConfig?.enabled ? this.save.coopConfig : undefined;
    if (coopConfig?.enabled) {
      telemetry.track('coop_run_start', {
        classId: this.run.classId,
        roomMode: opts.roomMode,
        channel: this.channel,
      });
    }

    this.world = new CombatWorld({
      classId: this.run.classId,
      difficultyId: this.run.difficultyId,
      roomMode: opts.roomMode,
      act: opts.act,
      layer: opts.layer,
      endlessDepth: opts.endlessDepth ?? this.run.endlessDepth,
      bgKey: opts.bgKey,
      isDaily: this.run.isDaily,
      seed: opts.seed,
      bossPair: opts.bossPair,
      bossIdOverride: opts.bossIdOverride,
      aspectId: this.run.aspectId ?? undefined,
      timeTrial: opts.timeTrial,
      enemyHpMult: opts.enemyHpMult,
      enemyAtkMult: opts.enemyAtkMult,
      contraStageIndex: opts.contraStageIndex,
      contraSubMode: opts.contraSubMode,
      arcadeStageOffset: opts.arcadeStageOffset,
      initialContraLives: opts.initialContraLives,
      initialContraWeapon: opts.initialContraWeapon,
      initialContraReserveWeapon: opts.initialContraReserveWeapon,
      initialContraBombs: opts.initialContraBombs,
      initialContraScore: opts.initialContraScore,
      relicIds: this.run.relicIds,
      endlessMutators: opts.endlessMutators,
      heroTrialSpec: opts.heroTrialSpec,
      coopConfig,
      cosmeticTrail: activeCosmetics.trail,
      modifier: this.run.challenge || isTraining ? undefined : this.currentRoomModifier(),
      mods,
      playerBonuses: bonuses,
      initialHpRatio: this.run.hpRatio,
      initialMpRatio: this.run.mpRatio,
      initialAwakening: this.run.awakeningCharge,
      initialPotions: { ...this.run.potions },
      initialFlowRating: this.run.flowRating ?? 0,
      touchLayout: this.touchLayoutActive(),
      boonIds: this.run.boonIds,
      duoIds: this.run.duoIds,
      elementCounts,
      audio: this.audio,
      callbacks: {
        onRoomCleared: (payload) => this.handleRoomCleared(payload, false),
        onBossCleared: (payload) => this.handleRoomCleared(payload, true),
        onGameOver: (reason) => this.handleGameOver(reason),
        onToast: (msg, tone) => this.showToast(msg, tone),
        onLootItem: (item) => {
          this.tryAutoEquipInRun(item);
        },
        onAwakeningCutIn: (_cls, moveName) => {
          this.hud?.triggerCutIn(moveName);
        },
        onPlayerHurt: (heavy) => this.vibrate(heavy ? 40 : 18),
        onHaptic: (pattern) => this.vibrate(pattern),
        onSkillCast: (slotKey) => {
          this.hud?.triggerButtonCast(slotKey);
          this.touchControls?.triggerSkillCast(Number(slotKey) - 1);
        },
        onSkillRejected: (slotKey, reason) => {
          this.hud?.triggerButtonReject(slotKey, reason);
          this.touchControls?.triggerSkillReject(Number(slotKey) - 1, reason);
        },
      },
    });
    accessibilityConfig.applyToWorld(this.world);
    this.updatePresence();
    const tutorialRoom = opts.roomMode === 'combat' || opts.roomMode === 'hell_pillar';
    this.tutorial =
      this.save.tutorial.combatDone || this.run.challenge || !tutorialRoom
        ? null
        : new TutorialTracker(this.touchLayoutActive());

    const classDef = getClassDef(this.run.classId);
    this.disposeHud();
    this.hud = new CombatHudView(
      this.uiLayer,
      classDef,
      {
        onSkillClick: (key) => {
          const idx = Number(key) - 1;
          this.world?.triggerSkill(idx);
        },
        onUsePotion: (kind) => {
          this.world?.usePotion(kind);
        },
        onToggleAudio: this.toggleAudioMode,
        onPause: () => this.openPauseMenu(),
        onToggleFullscreen: this.toggleFullscreen,
        onSkipTutorial: () => this.finishTutorial(true),
        onSwapWeapon: () => {
          this.world?.swapContraWeapon();
        },
        onNovaBomb: () => {
          this.world?.triggerNovaBomb();
        },
        onTrainingAction: (action) => {
          this.audio.unlock();
          if (!this.world || this.world.roomMode !== 'training') return;
          if (action === 'fill_ult') {
            this.world.trainingFillUlt();
            this.audio.playSfx('awakening_ready');
          } else if (action === 'reset_cd') {
            this.world.trainingResetCooldowns();
            this.audio.playSfx('skill_ready');
          } else if (action === 'toggle_move') {
            this.world.trainingToggleMovingDummy();
            this.audio.playSfx('ui_click');
          } else if (action === 'reset_stats') {
            this.world.trainingResetStats();
            this.audio.playSfx('ui_click');
          } else if (action === 'exit') {
            this.audio.playSfx('ui_click');
            this.exitTrainingArena();
          }
        },
      },
      { isDemo: this.channel === 'demo' },
    );
    this.syncHudControlHints();

    this.touchControls = new TouchControlsView(this.touchDeck, classDef, {
      onTouchInputChange: (next) => {
        if (next.attack && !this.touchInput.attack) this.inputLatch.attack = true;
        if (next.jump && !this.touchInput.jump) this.inputLatch.jump = true;
        if (next.dash && !this.touchInput.dash) this.inputLatch.dash = true;
        this.touchInput = { ...next };
      },
      onSkillTrigger: (slotIdx, aimFacing) => {
        this.audio.unlock();
        this.world?.triggerSkill(slotIdx, aimFacing);
      },
      onUsePotion: (kind) => {
        this.audio.unlock();
        this.world?.usePotion(kind);
      },
      onToggleFullscreen: this.toggleFullscreen,
      onHaptic: (pattern) => this.vibrate(pattern),
      onSwapWeapon: () => {
        this.audio.unlock();
        this.world?.swapContraWeapon();
      },
      onNovaBomb: () => {
        this.audio.unlock();
        this.world?.triggerNovaBomb();
      },
    });

    this.syncViewportMode();
  }

  private syncRunFromWorld(payload?: CombatRoomClearPayload): void {
    if (!this.run || !this.world) return;
    this.run.hpRatio = Math.max(0.05, this.world.player.hp / Math.max(1, this.world.player.maxHp));
    this.run.mpRatio = Math.max(0, this.world.player.mp / Math.max(1, this.world.player.maxMp));
    this.run.awakeningCharge = this.world.player.awakeningCharge;
    this.run.potions = { ...this.world.potions };

    if (payload) {
      const diff = DIFFICULTIES[this.run.difficultyId] ?? DIFFICULTIES.normal;
      const tal = computeTalentBonuses(this.save.talents);
      const mult = this.run.extractionMult;
      const daily = this.run.isDaily ? this.currentDailyModifier().rewards : null;
      const cov = this.run.challenge ? null : this.runCovenantEffect();
      this.run.gold += Math.round(
        payload.goldEarned * diff.goldMult * (1 + tal.goldMult) * (daily?.goldMult ?? 1) * (cov?.goldMult ?? 1),
      );
      this.run.crystalsEarned += Math.round(
        payload.crystalsEarned * diff.crystalMult * (1 + tal.crystalMult) * mult * (daily?.crystalMult ?? 1) * (cov?.crystalMult ?? 1),
      );
      this.run.soulsEarned += Math.round(payload.soulsEarned * mult * (daily?.soulMult ?? 1) * (cov?.soulMult ?? 1));
      this.run.itemsLooted.push(...payload.itemsLooted);
      for (const looted of payload.itemsLooted) {
        this.tryAutoEquipInRun(looted);
      }
      if (cov && cov.bonusDropChance > 0 && Math.random() < cov.bonusDropChance) {
        const bonus = generateEquipmentDrop({ act: payload.act, classId: this.run.classId });
        this.run.itemsLooted.push(bonus);
        if (!this.tryAutoEquipInRun(bonus)) {
          this.showToast(`契约馈赠：额外获得 ${bonus.name}`, 'epic');
        }
      }
      // Shards: bosses and affix elites. Codex: what was met this room.
      let shards = this.world.affixKills * SHARDS_PER_AFFIX_ELITE;
      if (payload.roomMode === 'boss') shards += SHARDS_PER_BOSS[payload.act] ?? 3;
      this.run.shardsEarned = (this.run.shardsEarned ?? 0) + shards;
      this.run.affixKills = (this.run.affixKills ?? 0) + this.world.affixKills;
      const seen = new Set(this.run.affixesSeen ?? []);
      for (const a of this.world.affixesDefeated) seen.add(a);
      this.run.affixesSeen = [...seen];
      const kbe = { ...(this.run.killsByEnemy ?? {}) };
      for (const [id, n] of Object.entries(this.world.killsByEnemy)) kbe[id] = (kbe[id] ?? 0) + (n ?? 0);
      this.run.killsByEnemy = kbe;
      this.run.combatSeconds = (this.run.combatSeconds ?? 0) + payload.clearTimeSec;
      this.run.kills += payload.kills;
      this.run.elitesKilled += payload.elitesKilled;
      this.run.maxCombo = Math.max(this.run.maxCombo, payload.maxCombo);
      this.run.perfectDodges = (this.run.perfectDodges ?? 0) + (payload.perfectDodges ?? 0);
      this.run.executes = (this.run.executes ?? 0) + (payload.executes ?? 0);
      this.run.staggerBreaks = (this.run.staggerBreaks ?? 0) + (payload.staggerBreaks ?? 0);
      this.run.multiKills = (this.run.multiKills ?? 0) + (payload.multiKills ?? 0);
      this.run.chestsOpened = (this.run.chestsOpened ?? 0) + (payload.chestsOpened ?? 0);
      const roomPeak = payload.highestRank ?? payload.rank;
      this.run.highestRank = pickHigherComboRank(this.run.highestRank ?? 'F', roomPeak);
      if (roomPeak === 'S' || roomPeak === 'SS' || roomPeak === 'SSS') {
        this.run.sRankRooms = (this.run.sRankRooms ?? 0) + 1;
      }
      if (payload.pillarCleared) this.run.pillarsCleared += 1;
      this.run.treasureGoblinsKilled += this.world.enemies.filter(
        (e) => e.isTreasure && e.hp <= 0,
      ).length;
      if (payload.nextFlowRating !== undefined) {
        this.run.flowRating = payload.nextFlowRating;
      }
    }
  }

  private handleRoomCleared(payload: CombatRoomClearPayload, isBoss: boolean): void {
    if (!this.run) return;
    if (payload.roomMode === 'training') return;
    this.clearCutInOverlay();
    this.syncRunFromWorld(payload);
    if (isBoss) {
      this.vibrate([30, 40, 60]);
      this.awardBattlePassXp(BATTLEPASS_XP_REWARDS.bossKill, true);
      telemetry.track('boss_kill', {
        classId: this.run.classId,
        difficultyId: this.run.difficultyId,
        act: payload.act,
        layer: payload.layer,
        roomMode: payload.roomMode,
        durationSec: Math.round(payload.clearTimeSec),
        maxCombo: payload.maxCombo,
        kills: payload.kills,
        demoMode: this.channel === 'demo',
      });
    } else {
      this.awardBattlePassXp(BATTLEPASS_XP_REWARDS.roomClear, true);
      telemetry.track('room_clear', {
        classId: this.run.classId,
        difficultyId: this.run.difficultyId,
        act: payload.act,
        layer: payload.layer,
        roomMode: payload.roomMode,
        durationSec: Math.round(payload.clearTimeSec),
        maxCombo: payload.maxCombo,
        kills: payload.kills,
        demoMode: this.channel === 'demo',
      });
    }

    if (payload.roomMode === 'contra_assault') {
      this.handleContraStageCleared(payload);
      return;
    }

    if (payload.roomMode === 'hero_trial') {
      this.handleHeroTrialCleared(payload);
      return;
    }

    if (this.run.challenge) {
      if (isBoss) this.run.bossesKilled += 1;
      this.handleChallengeStageCleared();
      return;
    }

    if (this.world?.roomMode === 'endless_abyss') {
      // Award Endless Milestone Twin-Boss rewards on every 5th depth (5, 10, 15...)
      const depth = this.run.endlessDepth;
      const mutCount = this.world.activeMutators.length;
      this.save = recordEndlessMutatorDepth(this.save, depth, mutCount);
      if (isEndlessMilestoneDepth(depth)) {
        const ms = getEndlessMilestoneRewards(depth);
        this.run.crystalsEarned += ms.crystals;
        this.run.shardsEarned = (this.run.shardsEarned ?? 0) + ms.shards;
        this.save = {
          ...this.save,
          reforgeCores: (this.save.reforgeCores ?? 0) + ms.reforgeCores,
        };
        this.persist();
        this.showToast(`👑 ${ms.label}`, 'epic');
      } else {
        this.persist();
      }
      this.openBoonDraft('endless');
      return;
    }

    if (isBoss) {
      this.run.bossesKilled += 1;
      if (this.run.endlessDepth === 0) {
        this.run.map = markNodeCleared(this.run.map);
        if (this.run.map.currentAct >= this.run.map.acts && this.run.weeklySeconds == null) {
          this.run.weeklySeconds = this.run.combatSeconds ?? 0;
          this.run.fullClear = true;
        }
      }
      const demoMaxAct = getChannelPolicy(this.channel).demoMaxAct;
      if (demoMaxAct !== null && this.run.map.currentAct >= demoMaxAct) {
        const recap = {
          classId: this.run.classId,
          durationSec: Math.round(this.run.combatSeconds ?? payload.clearTimeSec),
          maxCombo: this.run.maxCombo,
          goldEarned: this.run.gold,
          crystalsEarned: this.run.crystalsEarned,
          itemsCount: this.run.itemsLooted.length,
          kills: this.run.kills,
          highestRank: this.run.highestRank ?? payload.rank,
        };
        this.scene = 'victory_cards';
        this.resetAllInputs();
        this.syncViewportMode();
        this.updatePresence();
        this.commitRunToSave(true);
        this.audio.playSfx('epic_fanfare');
        mountDemoCompleteModal(this.modalLayer, {
          ...recap,
          locale: getLocale(),
          openExternal: (url) => void this.platform.openExternal(url),
          onReplayAct1: () => {
            this.modalLayer.innerHTML = '';
            this.enterHub();
          },
        });
        return;
      }
      this.openExtractDecision();
    } else {
      this.run.map = markNodeCleared(this.run.map);
      if (this.run.endlessDepth === 0 && !this.run.aspectOffered && !this.run.aspectId) {
        this.pendingAspectOffer = true;
      }
      this.openBoonDraft('combat');
    }
  }

  // --------------------------------------------------------------------------
  // Boon Draft, Extract Decision, Victory Cards & Game Over
  // --------------------------------------------------------------------------

  private openBoonDraft(
    origin: BoonOrigin,
    excludeIds: string[] = [],
    bonusRarity = 0,
    lockMsOverride?: number,
  ): void {
    if (!this.run) return;
    this.scene = 'boon_draft';
    this.aspectDraftOptions = [];
    const lockMs = lockMsOverride === undefined ? 450 : Math.max(0, lockMsOverride);
    this.boonDraftUnlockAt = lockMs > 0 ? performance.now() + lockMs : 0;
    this.resetAllInputs();
    this.syncViewportMode();
    this.updatePresence();
    this.boonOrigin = origin;
    const tal = computeTalentBonuses(this.save.talents);
    const currentNode = this.run.map.currentNodeId
      ? this.run.map.nodes[this.run.map.currentNodeId]
      : undefined;
    const focusElement =
      origin === 'combat' && currentNode?.rewardFocus && currentNode.rewardFocus !== 'relic'
        ? currentNode.rewardFocus
        : undefined;
    this.draftOptions = rollBoonDraft({
      ownedBoonIds: this.run.boonIds,
      ownedDuoIds: this.run.duoIds,
      count: 3,
      rarityBonus: tal.boonRarityBonus + bonusRarity,
      excludeIds,
      focusElement,
    });
    this.renderBoonDraft(focusElement);
  }

  private renderBoonDraft(focusElement?: keyof typeof ELEMENT_META): void {
    if (!this.run) return;
    if (this.draftOptions.length === 0) {
      this.afterBoonDraft();
      return;
    }

    const focusSub = focusElement
      ? `定向共鸣节点：本轮大幅提高【${ELEMENT_META[focusElement].name}】祝福权重！`
      : undefined;

    mountBoonDraftModal(this.modalLayer, {
      options: this.draftOptions,
      rerollsLeft: this.run.rerollsLeft,
      ownedBoonIds: this.run.boonIds,
      ownedDuoIds: this.run.duoIds,
      subtitle: focusSub,
      lockMs: Math.max(0, Math.round(this.boonDraftUnlockAt - performance.now())),
      onPick: (opt) => this.pickBoonOption(opt),
      onReroll: () => {
        if (!this.run || this.run.rerollsLeft <= 0) return;
        this.run.rerollsLeft -= 1;
        const exclude = this.draftOptions.map((o) => o.id);
        this.openBoonDraft(this.boonOrigin, exclude);
      },
    });
  }

  private pickBoonOption(opt: BoonDraftOption): void {
    if (!this.run) return;
    if (performance.now() < this.boonDraftUnlockAt) return;
    if (opt.kind === 'duo') {
      if (!this.run.duoIds.includes(opt.id)) {
        this.run.duoIds.push(opt.id);
        this.run.duosTriggered += 1;
      }
      this.showToast(`双神协同缔结：【${opt.name}】！`, 'epic');
    } else {
      if (!this.run.boonIds.includes(opt.id)) {
        this.run.boonIds.push(opt.id);
      }
      this.showToast(`获得元素祝福：【${opt.name}】`, 'boon');
    }
    this.audio.playSfx('boon_pick');
    this.afterBoonDraft();
  }

  private afterBoonDraft(): void {
    if (this.boonOrigin === 'start') {
      this.startDraftsLeft -= 1;
      if (this.startDraftsLeft > 0) {
        this.openBoonDraft('start');
        return;
      }
      this.enterMap();
      return;
    }
    if (
      this.boonOrigin === 'combat' &&
      this.pendingAspectOffer &&
      this.run &&
      !this.run.aspectOffered &&
      !this.run.aspectId
    ) {
      this.pendingAspectOffer = false;
      this.openAspectDraft();
      return;
    }
    if (this.boonOrigin === 'endless') this.openExtractDecision();
    else if (this.boonOrigin === 'challenge') this.startChallengeStage();
    else this.enterMap();
  }

  private openAspectDraft(): void {
    if (!this.run) return;
    const options = CLASS_ASPECTS[this.run.classId] ?? [];
    if (options.length === 0) {
      this.run.aspectOffered = true;
      this.enterMap();
      return;
    }
    this.scene = 'boon_draft';
    this.draftOptions = [];
    this.aspectDraftOptions = options;
    this.aspectDraftUnlockAt = performance.now() + 450;
    this.resetAllInputs();
    this.syncViewportMode();
    const classDef = getClassDef(this.run.classId);
    mountAspectDraftModal(this.modalLayer, {
      className: classDef.name,
      classAccent: classDef.accent,
      options,
      lockMs: 450,
      onPick: (asp) => this.pickAspectOption(asp),
    });
  }

  private pickAspectOption(asp: ClassAspectDef): void {
    if (!this.run) return;
    if (performance.now() < this.aspectDraftUnlockAt) return;
    this.run.aspectId = asp.id;
    this.run.aspectOffered = true;
    this.aspectDraftOptions = [];
    this.audio.playSfx('epic_fanfare');
    this.showToast(`⚒️ 武器核心蜕变激活：【${asp.name}】！`, 'epic');
    this.enterMap();
  }

  // --------------------------------------------------------------------------
  // Challenge modes (Boss Rush / Time Trial)
  // --------------------------------------------------------------------------

  private currentDailyModifier() {
    return getDailyModifier(this.run?.map.dailyDate ?? getDailyDateString());
  }

  private startChallenge(kind: ChallengeKind, difficulty: ChallengeDifficulty = 'standard'): void {
    this.activeChallengeDifficulty = difficulty;
    this.confirmDiscardPendingRun(() => {
      clearRunSnapshot();
      this.runEquippedOverrides = {};
      this.pendingAspectOffer = false;
      this.aspectDraftOptions = [];
      const talents = computeTalentBonuses(this.save.talents);
      const potionMax = 3 + talents.potionMaxBonus;
      this.save = {
        ...this.save,
        stats: { ...this.save.stats, runsStarted: this.save.stats.runsStarted + 1 },
      };
      this.persist();
      telemetry.track('run_start', {
        classId: this.save.selectedClass,
        difficultyId: difficulty === 'master' ? 'master' : 'normal',
        roomMode: kind,
        channel: this.channel,
        demoMode: this.channel === 'demo',
        locale: getLocale(),
      });
      this.run = {
        map: generateRunMap({ seed: 1 }),
        classId: this.save.selectedClass,
        // Fixed difficulty so best times compare fairly between players.
        difficultyId: 'normal',
        isDaily: false,
        hpRatio: 1,
        mpRatio: 1,
        awakeningCharge: 35,
        potions: { hp: potionMax, mp: potionMax },
        potionMax,
        rerollsLeft: 1 + talents.rerolls,
        // No revives in challenges: times and clears stay comparable.
        reviveCoins: 0,
        adReviveUsed: true,
        gold: 0,
        crystalsEarned: 0,
        soulsEarned: 0,
        itemsLooted: [],
        boonIds: [],
        duoIds: [],
        campBonusAtkPct: 0,
        endlessDepth: 0,
        extractionMult: 1,
        kills: 0,
        elitesKilled: 0,
        bossesKilled: 0,
        pillarsCleared: 0,
        treasureGoblinsKilled: 0,
        maxCombo: 0,
        duosTriggered: 0,
        challenge: createChallengeRun(kind),
      };
      if (CHALLENGES[kind].boonAtStart) {
        this.openBoonDraft('challenge');
        return;
      }
      this.startChallengeStage();
    });
  }

  private startChallengeStage(): void {
    const ch = this.run?.challenge;
    if (!this.run || !ch) return;
    const plan = getStagePlan(ch);
    if (!plan) {
      this.finishChallenge();
      return;
    }
    const def = CHALLENGES[ch.kind];
    const scaled = getChallengeStageModifier(plan, this.activeChallengeDifficulty);
    this.startCombatRoom({
      roomMode: plan.roomMode,
      act: plan.act,
      layer: plan.layer,
      bgKey: plan.bgKey,
      seed: plan.seed,
      bossPair: plan.bossPair,
      bossIdOverride: plan.bossId,
      timeTrial: ch.kind === 'time_trial',
      enemyHpMult: scaled.enemyHpMult,
      enemyAtkMult: scaled.enemyAtkMult,
    });
    const diffTag = this.activeChallengeDifficulty === 'master' ? ' [大师]' : '';
    this.showToast(`${def.name}${diffTag} · 第 ${ch.stage + 1}/${ch.stages} 关${plan.label ? ` · ${plan.label}` : ''}`, 'epic');
  }

  private handleChallengeStageCleared(): void {
    const ch = this.run?.challenge;
    if (!this.run || !ch || !this.world) return;
    const def = CHALLENGES[ch.kind];
    const res = advanceChallenge(ch, this.world.runTime);
    this.run.challenge = res.state;
    if (res.finished) {
      this.finishChallenge();
      return;
    }
    if (def.healBetween > 0) {
      this.run.hpRatio = Math.min(1, this.run.hpRatio + def.healBetween);
      // MP refills between bosses: the caster's mana shield shouldn't start the next fight empty.
      this.run.mpRatio = 1;
    }
    this.showToast(`第 ${ch.stage + 1} 关完成 · 累计 ${formatSeconds(res.state.elapsed)}`, 'boon');
    if (def.boonBetween) this.openBoonDraft('challenge');
    else this.startChallengeStage();
  }

  private finishChallenge(): void {
    const run = this.run;
    const ch = run?.challenge;
    if (!run || !ch) return;
    const classId = run.classId;
    const kind = ch.kind;
    const seconds = ch.elapsed;
    const diff = this.activeChallengeDifficulty;
    this.scene = 'victory_cards';
    this.resetAllInputs();
    this.syncViewportMode();
    this.updatePresence();
    this.commitRunToSave(true);
    const applied = applyChallengeResult(this.save, kind, classId, seconds, getDailyDateString(), diff);
    void this.services.leaderboard
      .submit({ kind, classId }, { value: seconds, classId, date: getDailyDateString() })
      .catch(() => undefined);
    void submitLeaderboardScore(kind === 'boss_rush' ? 'boss_rush' : 'time_trial', {
      playerName: this.save.onlineProfileName || '破晓旅人',
      classId,
      score: Math.round(seconds),
      detail: `${diff === 'master' ? '大师 · ' : ''}${CHALLENGES[kind].name}`,
    }).catch(() => undefined);
    this.save = this.evaluateAndSyncAchievements(applied.save);
    this.persist();
    this.audio.playSfx('epic_fanfare');
    mountChallengeResultModal(this.modalLayer, {
      result: applied.result,
      def: CHALLENGES[kind],
      className: getClassDef(classId).name,
      onDone: () => this.enterHub(),
      onRetry: () => this.startChallenge(kind, diff),
    });
  }

  private startTrainingArena(classId?: ClassId): void {
    const targetClass = classId ?? this.save.selectedClass;
    const chosenClass = isClassAllowedInChannel(this.channel, targetClass)
      ? targetClass
      : (getChannelPolicy(this.channel).demoAllowedClasses?.[0] ?? 'berserker');
    if (chosenClass !== this.save.selectedClass) {
      this.save = autoEquipUsableWeapon({ ...this.save, selectedClass: chosenClass }, chosenClass);
      this.wardrobeClass = chosenClass;
      this.persist();
    }
    const talents = computeTalentBonuses(this.save.talents);
    const potionMax = 3 + talents.potionMaxBonus;
    this.runEquippedOverrides = {};
    this.pendingAspectOffer = false;
    this.aspectDraftOptions = [];
    // Ephemeral practice session: never clears/writes run snapshots or mutates career run stats.
    this.run = {
      map: generateRunMap({ seed: 2026 }),
      classId: chosenClass,
      difficultyId: 'normal',
      isDaily: false,
      hpRatio: 1,
      mpRatio: 1,
      awakeningCharge: 100,
      potions: { hp: potionMax, mp: potionMax },
      potionMax,
      rerollsLeft: 0,
      reviveCoins: 0,
      adReviveUsed: true,
      gold: 0,
      crystalsEarned: 0,
      soulsEarned: 0,
      itemsLooted: [],
      boonIds: [],
      duoIds: [],
      campBonusAtkPct: 0,
      endlessDepth: 0,
      extractionMult: 1,
      kills: 0,
      elitesKilled: 0,
      bossesKilled: 0,
      pillarsCleared: 0,
      treasureGoblinsKilled: 0,
      maxCombo: 0,
      duosTriggered: 0,
      challenge: null,
    };
    this.startCombatRoom({
      roomMode: 'training',
      act: 1,
      layer: 0,
      bgKey: 'forest_1',
      seed: 2026,
    });
    this.showToast(`🥋 ${t('training.title')}`, 'info');
  }

  private exitTrainingArena(): void {
    this.paused = false;
    this.clearCutInOverlay();
    this.resetAllInputs();
    this.enterHub();
  }

  private startHeroTrial(classId: ClassId, floor: number): void {
    if (!isHeroTrialFloorUnlocked(this.save, classId, floor)) {
      this.showToast(`请先通关该职业试炼塔第 ${Math.max(1, floor - 1)} 层！`, 'warn');
      return;
    }
    const spec = getHeroTrialSpec(classId, floor);
    this.activeHeroTrial = spec;
    this.save = autoEquipUsableWeapon({ ...this.save, selectedClass: classId }, classId);
    this.persist();
    this.confirmDiscardPendingRun(() => {
      const talents = computeTalentBonuses(this.save.talents);
      const potionMax = 3 + talents.potionMaxBonus;
      this.runEquippedOverrides = {};
      this.pendingAspectOffer = false;
      this.aspectDraftOptions = [];
      this.run = {
        map: generateRunMap({ seed: spec.seed }),
        classId,
        difficultyId: 'normal',
        isDaily: false,
        hpRatio: spec.condition.startHpRatio ?? 1,
        mpRatio: 1,
        awakeningCharge: 35,
        potions: { hp: potionMax, mp: potionMax },
        potionMax,
        rerollsLeft: 0,
        reviveCoins: 0,
        adReviveUsed: true,
        gold: 0,
        crystalsEarned: 0,
        soulsEarned: 0,
        itemsLooted: [],
        boonIds: [],
        duoIds: [],
        campBonusAtkPct: 0,
        endlessDepth: 0,
        extractionMult: 1,
        kills: 0,
        elitesKilled: 0,
        bossesKilled: 0,
        pillarsCleared: 0,
        treasureGoblinsKilled: 0,
        maxCombo: 0,
        duosTriggered: 0,
        challenge: null,
      };
      this.startCombatRoom({
        roomMode: 'hero_trial',
        act: spec.act,
        layer: spec.floor - 1,
        bgKey: spec.bgKey,
        seed: spec.seed,
        heroTrialSpec: spec,
      });
      this.showToast(`🏛️ ${spec.towerName} · ${spec.title} — ${spec.subtitle}`, 'epic');
    });
  }

  private handleHeroTrialCleared(payload: CombatRoomClearPayload): void {
    const spec = this.activeHeroTrial ?? (
      payload.heroTrialClass && payload.heroTrialFloor
        ? getHeroTrialSpec(payload.heroTrialClass, payload.heroTrialFloor)
        : null
    );
    if (!spec) {
      this.enterHub();
      return;
    }
    this.scene = 'victory_cards';
    this.resetAllInputs();
    this.syncViewportMode();
    this.updatePresence();
    this.audio.playSfx('epic_fanfare');

    const settled = applyHeroTrialClear(this.save, spec.classId, spec.floor);
    let nextSave = recordHeroRosterProgress(settled.save, spec.classId);
    if (this.save.coopConfig?.enabled) {
      nextSave = recordAchievementMedal(nextSave, V3_ACHIEVEMENT_MEDALS.coopClear);
    }
    this.awardBattlePassXp(90 + spec.floor * 25, false);
    telemetry.track('hero_trial_clear', {
      classId: spec.classId,
      act: spec.floor,
      durationSec: Math.round(payload.clearTimeSec),
      kills: payload.kills,
      maxCombo: payload.maxCombo,
      channel: this.channel,
    });
    this.save = this.evaluateAndSyncAchievements(nextSave);
    this.persist();
    this.syncProgressionCosmetics(true);
    clearRunSnapshot();
    this.run = null;
    this.activeHeroTrial = null;

    const r = settled.result;
    const hasNext = spec.floor < HERO_TRIAL_FLOORS;
    const linesHtml = r.rewardLines.map((l) => `<div style="font-size:13px;color:#ffe6aa">${l}</div>`).join('');
    this.modalLayer.innerHTML = `
      <div class="modal-overlay contra-clear-modal" id="hero-trial-clear-modal" data-modal="hero-trial-clear" role="dialog" aria-modal="true">
        <div class="gothic-panel contra-clear-card">
          <div class="badge-pill" style="align-self:center;border-color:#5ce6ff;color:#b8f4ff">🏛️ ${spec.towerName} · ${spec.title}</div>
          <h2 style="margin:0;color:#ffe69b;font-size:24px">${r.isMasterClear ? t('trials.mastered') : t('modal.trial.repeat')}</h2>
          <div style="font-size:12px;color:#d6c7e6">${spec.heroName} · ${payload.clearTimeSec.toFixed(1)}s · ${t('hud.combo', { count: payload.maxCombo })}</div>
          <div style="display:flex;flex-direction:column;gap:6px;padding:10px;background:rgba(16,12,26,0.75);border-radius:8px;border:1px solid rgba(255,210,76,0.35)">
            ${linesHtml}
          </div>
          <div class="contra-clear-actions">
            ${hasNext ? `<button class="bronze-btn primary" id="trial-next-btn" type="button" data-hotkey="Enter">${t('modal.trial.nextFloor', { floor: spec.floor + 1 })} ▶</button>` : ''}
            <button class="iron-btn" id="trial-replay-btn" type="button">${t('modal.trial.replay')}</button>
            <button class="iron-btn" id="trial-hub-btn" type="button" data-back="1">${t('modal.trial.returnHub')}</button>
          </div>
        </div>
      </div>
    `;
    enhanceModalA11y(this.modalLayer, { onEscape: () => { this.modalLayer.innerHTML = ''; this.enterHub(); } });
    this.modalLayer.querySelector('#trial-next-btn')?.addEventListener('click', () => {
      this.modalLayer.innerHTML = '';
      this.startHeroTrial(spec.classId, spec.floor + 1);
    });
    this.modalLayer.querySelector('#trial-replay-btn')?.addEventListener('click', () => {
      this.modalLayer.innerHTML = '';
      this.startHeroTrial(spec.classId, spec.floor);
    });
    this.modalLayer.querySelector('#trial-hub-btn')?.addEventListener('click', () => {
      this.modalLayer.innerHTML = '';
      this.enterHub();
    });
  }

  private startContraStage(
    stageIndex: number,
    subMode: ContraSubMode = 'standard',
    arcadeCarry?: {
      startStage: number;
      offset: number;
      lives: number;
      weapon: ContraWeaponId | null;
      reserveWeapon: ContraWeaponId | null;
      bombs: number;
      score: number;
    },
  ): void {
    const unlocked = Math.max(1, this.save.records.contraUnlockedStage ?? 1);
    const requested = Math.max(1, Math.min(CONTRA_STAGE_COUNT, Math.round(stageIndex)));
    if (!arcadeCarry && requested > unlocked) {
      this.showToast(`请先通关第 ${requested - 1} 关解锁该关卡！`, 'warn');
      return;
    }
    const stage = getContraStage(requested);
    const modeDef = getContraSubModeDef(subMode);
    this.activeContraSubMode = subMode;
    this.activeArcadeStreak =
      subMode === 'arcade_5stage'
        ? arcadeCarry ?? {
            startStage: requested,
            offset: 0,
            lives: modeDef.startingLives,
            weapon: null,
            reserveWeapon: null,
            bombs: Math.min(CONTRA_MAX_BOMBS, 2),
            score: 0,
          }
        : null;

    const launch = () => {
      const talents = computeTalentBonuses(this.save.talents);
      const potionMax = 3 + talents.potionMaxBonus;
      this.runEquippedOverrides = {};
      this.pendingAspectOffer = false;
      this.aspectDraftOptions = [];
      const nextRun: ActiveRunState = {
        map: generateRunMap({ seed: 20200 + stage.stageIndex }),
        classId: this.save.selectedClass,
        difficultyId: this.save.selectedDifficulty,
        isDaily: false,
        hpRatio: 1,
        mpRatio: 1,
        awakeningCharge: 35,
        potions: { hp: potionMax, mp: potionMax },
        potionMax,
        rerollsLeft: 0,
        // Iron Assault lives live inside CombatWorld; no external revive coins
        reviveCoins: 0,
        adReviveUsed: true,
        gold: 0,
        crystalsEarned: 0,
        soulsEarned: 0,
        itemsLooted: [],
        boonIds: [],
        duoIds: [],
        campBonusAtkPct: 0,
        endlessDepth: 0,
        extractionMult: 1,
        kills: 0,
        elitesKilled: 0,
        bossesKilled: 0,
        pillarsCleared: 0,
        treasureGoblinsKilled: 0,
        maxCombo: 0,
        duosTriggered: 0,
        challenge: null,
      };
      this.run = nextRun;
      telemetry.track('contra_stage_start', {
        classId: nextRun.classId,
        difficultyId: nextRun.difficultyId,
        contraStage: stage.stageIndex,
        channel: this.channel,
        demoMode: this.channel === 'demo',
      });
      this.startCombatRoom({
        roomMode: 'contra_assault',
        act: ((stage.stageIndex - 1) % ACT_COUNT) + 1,
        layer: 0,
        bgKey: stage.bgKey,
        contraStageIndex: stage.stageIndex,
        contraSubMode: subMode,
        arcadeStageOffset: this.activeArcadeStreak?.offset ?? 0,
        initialContraLives: this.activeArcadeStreak?.lives,
        initialContraWeapon: this.activeArcadeStreak?.weapon,
        initialContraReserveWeapon: this.activeArcadeStreak?.reserveWeapon,
        initialContraBombs: this.activeArcadeStreak?.bombs,
        initialContraScore: this.activeArcadeStreak?.score,
      });
      const subTag = subMode === 'arcade_5stage'
        ? ` · 街机连打 ${(this.activeArcadeStreak?.offset ?? 0) + 1}/5`
        : subMode === 'hardcore_1life'
          ? ' · 极限一命'
          : '';
      this.showToast(`🔥 ${stage.name}${subTag} · ${stage.subtitle}`, 'epic');
    };

    if (arcadeCarry) {
      launch();
    } else {
      this.confirmDiscardPendingRun(launch);
    }
  }

  private handleContraStageCleared(payload: CombatRoomClearPayload): void {
    const run = this.run;
    if (!run) return;
    const stageIndex = payload.contraStageIndex ?? this.world?.contraStageIndex ?? 1;
    const subMode = payload.contraSubMode ?? this.activeContraSubMode ?? 'standard';
    const livesLeft = payload.contraLivesLeft ?? this.world?.contraLives ?? 1;
    const score = payload.contraScore ?? this.world?.contraScore ?? 0;
    const stage = getContraStage(stageIndex);
    const classId = run.classId;
    const isEn = getLocale() === 'en-US';

    // 5-Stage Arcade Streak: carry over lives/weapons/bombs/score across stages 1..4
    if (subMode === 'arcade_5stage' && this.activeArcadeStreak) {
      const nextOffset = this.activeArcadeStreak.offset + 1;
      if (nextOffset < 5 && stageIndex < CONTRA_STAGE_COUNT) {
        const carry = {
          startStage: this.activeArcadeStreak.startStage,
          offset: nextOffset,
          lives: livesLeft,
          weapon: this.world?.contraWeapon ?? null,
          reserveWeapon: this.world?.contraReserveWeapon ?? null,
          bombs: this.world?.contraNovaBombs ?? 1,
          score,
        };
        const stepSettled = applyContraClearToSave(this.save, stageIndex, livesLeft, score, subMode, nextOffset);
        this.save = this.evaluateAndSyncAchievements(stepSettled.save);
        this.persist();
        this.showToast(`🔥 街机连打 ${nextOffset}/5 突破！战利品与火力继承进入第 ${stageIndex + 1} 关！`, 'epic');
        this.startContraStage(stageIndex + 1, 'arcade_5stage', carry);
        return;
      }
    }

    const arcadeProgressStage =
      subMode === 'arcade_5stage' ? (this.activeArcadeStreak?.offset ?? 0) + 1 : undefined;
    this.activeArcadeStreak = null;

    this.scene = 'victory_cards';
    this.resetAllInputs();
    this.syncViewportMode();
    this.updatePresence();
    this.audio.playSfx('epic_fanfare');

    // Apply Iron Assault stage rewards, best score, unlock next stage & 10-hero roster progress
    const settled = applyContraClearToSave(
      this.save,
      stageIndex,
      livesLeft,
      score,
      subMode,
      arcadeProgressStage,
    );
    let nextSave = recordHeroRosterProgress(settled.save, classId);
    if (this.save.coopConfig?.enabled) {
      nextSave = recordAchievementMedal(nextSave, V3_ACHIEVEMENT_MEDALS.coopClear);
    }
    nextSave = {
      ...nextSave,
      stats: {
        ...nextSave.stats,
        totalKills: nextSave.stats.totalKills + payload.kills,
        bossesKilled: nextSave.stats.bossesKilled + 1,
        highestCombo: Math.max(nextSave.stats.highestCombo, payload.maxCombo),
      },
    };

    // Settle Class Mastery XP, Rolling Bounties & Battle Pass XP
    const engRes = applyRunToEngagement(this.engagement, this.buildRunEngagementInput(true));
    this.engagement = engRes.state;
    saveEngagementState(this.engagement);
    if (engRes.settlement.levelsGained > 0) {
      nextSave = {
        ...nextSave,
        abyssCrystals: nextSave.abyssCrystals + engRes.settlement.bonusCrystals,
        abyssShards: nextSave.abyssShards + engRes.settlement.bonusShards,
      };
    }

    this.awardBattlePassXp(settled.reward.battlePassXp, false);
    void submitLeaderboardScore('iron_assault', {
      playerName: this.save.onlineProfileName || '破晓旅人',
      classId,
      score,
      detail: `Stage ${stageIndex} · ${getContraSubModeDef(subMode).name}`,
    }).catch(() => undefined);
    telemetry.track('contra_stage_clear', {
      classId,
      difficultyId: run.difficultyId,
      contraStage: stageIndex,
      contraScore: score,
      durationSec: Math.round(payload.clearTimeSec),
      kills: payload.kills,
      maxCombo: payload.maxCombo,
      channel: this.channel,
      demoMode: this.channel === 'demo',
    });

    this.save = this.evaluateAndSyncAchievements(nextSave);
    this.persist();
    this.syncProgressionCosmetics(true);
    clearRunSnapshot();
    this.run = null;
    this.runEquippedOverrides = {};

    const hasNext = stageIndex < CONTRA_STAGE_COUNT;
    const titleText = hasNext ? t('contra.clear.title') : t('contra.clear.allClearTitle');
    const stageTitle = isEn
      ? `Iron Assault Stage ${stageIndex} · ${stage.shortName}`
      : stage.name;
    const bestScore = this.save.records.contraBestScores?.[stageIndex] ?? score;
    const r = settled.reward;
    const coreLine = r.reforgeCores > 0 ? ` · +${r.reforgeCores} 重铸核心` : '';

    this.modalLayer.innerHTML = `
      <div class="modal-overlay contra-clear-modal" id="contra-clear-modal" data-modal="contra-clear" role="dialog" aria-modal="true">
        <div class="gothic-panel contra-clear-card">
          <div class="badge-pill" style="align-self:center;border-color:#ff7b4a;color:#ffd994">${stageTitle} · ${getContraSubModeDef(subMode).name}</div>
          <h2 style="margin:0;color:#ffe69b;font-size:24px">${titleText}</h2>
          <div class="contra-clear-rank" title="Rank ${r.rank}">${r.rank}</div>
          <div style="font-size:12px;color:#d6c7e6">
            ${getClassDef(classId).name} · ${payload.clearTimeSec.toFixed(1)}s · ❤️ ×${livesLeft}${r.flawless ? ' (无伤完美通关!)' : ''}${settled.isNewBest ? ' · 🏆 新纪录!' : ''}
          </div>
          <div class="contra-clear-stats">
            <div class="contra-clear-stat">
              <span style="font-size:11px;color:#b8abc8">${t('contra.clear.score')}</span>
              <strong style="font-size:16px;color:#ffe380">${score.toLocaleString()}</strong>
            </div>
            <div class="contra-clear-stat">
              <span style="font-size:11px;color:#b8abc8">${t('contra.clear.bestScore')}</span>
              <strong style="font-size:16px;color:#9ef7c8">${bestScore.toLocaleString()}</strong>
            </div>
            <div class="contra-clear-stat">
              <span style="font-size:11px;color:#b8abc8">${t('demo.recapLoot')}</span>
              <strong style="font-size:13px;color:#ffd24c">+${r.gold} 🪙 · +${r.crystals} 💎 · +${r.shards} 🔷${coreLine}</strong>
            </div>
            <div class="contra-clear-stat">
              <span style="font-size:11px;color:#b8abc8">${t('bp.title')}</span>
              <strong style="font-size:13px;color:#8ce9ff">+${r.battlePassXp} BP XP · +${engRes.settlement.xpGained} Mastery XP</strong>
            </div>
          </div>
          <div class="contra-clear-actions">
            ${
              hasNext
                ? `<button class="bronze-btn primary" id="contra-next-btn" type="button" data-hotkey="Enter">${t('contra.clear.nextStage')} ▶</button>`
                : ''
            }
            <button class="iron-btn" id="contra-replay-btn" type="button">${t('contra.clear.replay')}</button>
            <button class="iron-btn" id="contra-hub-btn" type="button" data-back="1">${t('contra.clear.returnHub')}</button>
          </div>
        </div>
      </div>
    `;

    enhanceModalA11y(this.modalLayer, { onEscape: () => { this.modalLayer.innerHTML = ''; this.enterHub(); } });
    this.modalLayer.querySelector('#contra-next-btn')?.addEventListener('click', () => {
      this.modalLayer.innerHTML = '';
      this.startContraStage(stageIndex + 1, subMode);
    });
    this.modalLayer.querySelector('#contra-replay-btn')?.addEventListener('click', () => {
      this.modalLayer.innerHTML = '';
      this.startContraStage(stageIndex, subMode);
    });
    this.modalLayer.querySelector('#contra-hub-btn')?.addEventListener('click', () => {
      this.modalLayer.innerHTML = '';
      this.enterHub();
    });
  }

  private challengeHudText(): string | null {
    const ch = this.run?.challenge;
    if (!ch || !this.world) return null;
    const total = ch.elapsed + this.world.runTime;
    return `${CHALLENGES[ch.kind].icon} ${ch.stage + 1}/${ch.stages} · ${formatSeconds(total)}`;
  }

  // --------------------------------------------------------------------------
  // First-run tutorial & haptics
  // --------------------------------------------------------------------------

  private touchLayoutActive(): boolean {
    return this.stageShell.classList.contains('touch-active');
  }

  private finishTutorial(skipped: boolean): void {
    this.tutorial = null;
    this.hud?.setTutorial(null);
    if (this.save.tutorial.combatDone) return;
    this.save = { ...this.save, tutorial: { combatDone: true } };
    this.persist();
    if (!skipped) this.showToast('引导完成！祝你在深渊里好运', 'boon');
  }

  private vibrate(pattern: number | number[]): void {
    if (!this.save.settings.haptics) return;
    if (!this.touchLayoutActive() && !this.gamepad.isConnected()) return;
    this.platform.vibrate(pattern);
  }

  private openExtractDecision(): void {
    if (!this.run) return;
    this.scene = 'extract_decision';
    this.resetAllInputs();
    this.syncViewportMode();
    // Capped so deep endless runs can't overflow the economy.
    const nextMult = Math.min(
      EXTRACT_CONFIG.maxMultiplier,
      this.run.extractionMult * EXTRACT_CONFIG.descendMultiplier,
    );

    mountExtractDecisionModal(this.modalLayer, {
      act: this.run.map.currentAct,
      endlessDepth: this.run.endlessDepth,
      currentMult: this.run.extractionMult,
      nextMult,
      goldEarned: this.run.gold,
      crystalsEarned: this.run.crystalsEarned,
      soulsEarned: this.run.soulsEarned,
      itemsCount: this.run.itemsLooted.length,
      onExtract: () => {
        this.openVictoryCards();
      },
      onDescend: () => {
        if (!this.run) return;
        this.run.extractionMult = nextMult;
        if (this.run.map.currentAct < this.run.map.acts && this.run.endlessDepth === 0) {
          this.run.map = {
            ...this.run.map,
            currentAct: this.run.map.currentAct + 1,
          };
          this.showToast(
            `踏入第 ${this.run.map.currentAct} 幕深渊 · 收益倍率 ×${nextMult.toFixed(1)}`,
            'epic',
          );
          this.enterMap();
        } else {
          this.run.endlessDepth += 1;
          const mutators = rollEndlessMutators(this.run.map.seed, this.run.endlessDepth);
          this.run.endlessMutatorIds = mutators.map((m) => m.id);
          const mutLabel = mutators.length > 0 ? ` · 词缀：${mutators.map((m) => m.name).join(' / ')}` : '';
          this.showToast(
            `撕裂无尽深渊第 ${this.run.endlessDepth} 层 · 收益倍率 ×${nextMult.toFixed(1)}${mutLabel}`,
            'epic',
          );
          this.startCombatRoom({
            roomMode: 'endless_abyss',
            act: ACT_COUNT,
            layer: LAYERS_PER_ACT - 1,
            endlessDepth: this.run.endlessDepth,
            bgKey: 'bg-abyss',
            endlessMutators: mutators,
          });
        }
      },
    });
  }

  private openVictoryCards(): void {
    if (!this.run) return;
    this.scene = 'victory_cards';
    this.resetAllInputs();
    this.syncViewportMode();
    this.updatePresence();
    const act = this.run.map.currentAct;
    const eq1 = generateEquipmentDrop({
      rarity: act >= 2 ? 'epic' : 'unique',
      act,
      classId: this.run.classId,
    });
    const eq2 = generateEquipmentDrop({
      rarity: this.run.endlessDepth > 0 ? 'mythic' : 'epic',
      act,
      classId: this.run.classId,
    });

    this.victoryCards = [
      {
        index: 0,
        kind: 'gold',
        label: '帝国赏金宝箱',
        amount: Math.round(280 * this.run.extractionMult),
        flipped: false,
      },
      {
        index: 1,
        kind: 'crystals',
        label: '深渊破晓结晶',
        amount: Math.round(18 * this.run.extractionMult),
        flipped: false,
      },
      {
        index: 2,
        kind: 'equipment',
        label: eq1.name,
        item: eq1,
        flipped: false,
      },
      {
        index: 3,
        kind: 'equipment',
        label: eq2.name,
        item: eq2,
        flipped: false,
      },
    ];
    this.victoryFlipsLeft = 2;
    this.renderVictoryCards();
  }

  private buildRunEngagementInput(cleared: boolean): RunEngagementInput {
    const run = this.run!;
    const includeLiveWorld = !cleared && Boolean(this.world && !this.world.roomCleared);
    const live = includeLiveWorld ? this.world : null;
    const peakRank = pickHigherComboRank(run.highestRank ?? 'F', live?.highestRank ?? 'F');
    return {
      classId: run.classId,
      cleared: cleared && !run.challenge,
      kills: run.kills + (live?.kills ?? 0),
      elitesKilled: run.elitesKilled + (live?.elitesKilled ?? 0),
      bossesKilled: run.bossesKilled,
      maxCombo: Math.max(run.maxCombo, live?.maxCombo ?? 0),
      duosTriggered: run.duosTriggered,
      perfectDodges: (run.perfectDodges ?? 0) + (live?.perfectDodges ?? 0),
      executes: (run.executes ?? 0) + (live?.executes ?? 0),
      staggerBreaks: (run.staggerBreaks ?? 0) + (live?.staggerBreaks ?? 0),
      multiKills: (run.multiKills ?? 0) + (live?.multiKills ?? 0),
      chestsOpened: (run.chestsOpened ?? 0) + (live?.chestsOpened ?? 0),
      sRankRooms: run.sRankRooms ?? 0,
      highestRank: peakRank,
    };
  }

  private renderVictoryCards(): void {
    if (!this.run) return;
    const engInput = this.buildRunEngagementInput(true);
    const preview = applyRunToEngagement(this.engagement, engInput);
    const clsName = getClassDef(this.run.classId).name;
    mountVictoryCardsModal(this.modalLayer, {
      cards: this.victoryCards,
      flipsRemaining: this.victoryFlipsLeft,
      summaryText: `累计金币 +${this.run.gold} · 深渊结晶 +${this.run.crystalsEarned} · 装备 ${this.run.itemsLooted.length} 件`,
      highlights: buildRunHighlights(engInput),
      masterySummary: {
        className: clsName,
        level: preview.settlement.after.level,
        title: preview.settlement.after.title,
        xpGained: preview.settlement.xpGained,
        levelsGained: preview.settlement.levelsGained,
        pct: preview.settlement.after.pct,
        isMax: preview.settlement.after.isMax,
        bonusCrystals: preview.settlement.bonusCrystals,
        bonusShards: preview.settlement.bonusShards,
      },
      nextGoalText: buildNextGoalNudge(preview.state, this.run.classId, clsName),
      onFlipCard: (index) => {
        if (!this.run || this.victoryFlipsLeft <= 0) return;
        const card = this.victoryCards[index];
        if (!card || card.flipped) return;
        card.flipped = true;
        this.victoryFlipsLeft -= 1;

        if (card.kind === 'gold' && card.amount) this.run.gold += card.amount;
        else if (card.kind === 'crystals' && card.amount)
          this.run.crystalsEarned += card.amount;
        else if (card.kind === 'souls' && card.amount)
          this.run.soulsEarned += card.amount;
        else if (card.kind === 'equipment' && card.item) {
          this.run.itemsLooted.push(card.item);
        }

        this.audio.playSfx('epic_fanfare');
        this.renderVictoryCards();
      },
      onFinish: () => {
        this.commitRunToSave(true);
        this.enterHub();
      },
      onPlayAgain: () => {
        this.commitRunToSave(true);
        this.startNewRun();
      },
    });
  }

  private handleGameOver(reason: string): void {
    if (!this.run) return;
    if (this.world?.roomMode === 'training') {
      this.world.revivePlayer();
      return;
    }
    this.clearCutInOverlay();
    this.scene = 'gameover';
    this.resetAllInputs();
    this.syncViewportMode();
    this.gameOverReason = reason;
    // A refresh on this screen must not roll back to the pre-room snapshot.
    clearRunSnapshot();
    const { gold: goldRetained, crystals: crystalsRetained } = this.retainedOnFailure();
    const swMode = this.rewardedMode();
    const secondWind =
      !this.run.adReviveUsed && swMode !== 'none'
        ? {
            label: swMode === 'free' ? '💪 再战一次（支持者特权）' : '📺 看广告再战一次（半血复活）',
            onClick: () => void this.useSecondWind(),
          }
        : null;

    const engInput = this.buildRunEngagementInput(false);
    const preview = applyRunToEngagement(this.engagement, engInput);
    const clsName = getClassDef(this.run.classId).name;

    mountGameOverModal(this.modalLayer, {
      reason: this.gameOverReason,
      reviveCoins: this.run.reviveCoins,
      goldRetained,
      crystalsRetained,
      itemsLostCount: this.run.itemsLooted.length,
      highlights: buildRunHighlights(engInput),
      masterySummary: {
        className: clsName,
        level: preview.settlement.after.level,
        title: preview.settlement.after.title,
        xpGained: preview.settlement.xpGained,
        levelsGained: preview.settlement.levelsGained,
        pct: preview.settlement.after.pct,
        isMax: preview.settlement.after.isMax,
        bonusCrystals: preview.settlement.bonusCrystals,
        bonusShards: preview.settlement.bonusShards,
      },
      nextGoalText: buildNextGoalNudge(preview.state, this.run.classId, clsName),
      secondWind,
      onRevive: () => {
        if (!this.run || !this.world || this.run.reviveCoins <= 0) return;
        this.run.reviveCoins -= 1;
        this.world.revivePlayer();
        this.scene = 'combat';
        this.modalLayer.innerHTML = '';
        this.syncViewportMode();
        this.showToast(`消耗 1 枚复活币原地满血复苏（剩余 ${this.run.reviveCoins}）`, 'epic');
      },
      onReturnHub: () => {
        if (this.run) {
          this.run.gold = goldRetained;
          this.run.crystalsEarned = crystalsRetained;
          this.run.itemsLooted = [];
        }
        this.commitRunToSave(false);
        this.enterHub();
      },
      onPlayAgain: !this.run.challenge
        ? () => {
            const wasContra = this.world?.roomMode === 'contra_assault';
            const contraIdx = this.world?.contraStageIndex ?? 1;
            const contraSubMode = this.world?.contraSubMode ?? this.activeContraSubMode;
            const arcadeStart = this.activeArcadeStreak?.startStage ?? contraIdx;
            const trialSpec = this.world?.roomMode === 'hero_trial' ? this.activeHeroTrial : null;
            if (this.run) {
              this.run.gold = goldRetained;
              this.run.crystalsEarned = crystalsRetained;
              this.run.itemsLooted = [];
            }
            this.commitRunToSave(false);
            if (wasContra) {
              this.activeArcadeStreak = null;
              this.startContraStage(contraSubMode === 'arcade_5stage' ? arcadeStart : contraIdx, contraSubMode);
            } else if (trialSpec) {
              this.startHeroTrial(trialSpec.classId, trialSpec.floor);
            } else {
              this.startNewRun();
            }
          }
        : undefined,
    });
  }

  private async useSecondWind(): Promise<void> {
    if (!this.run || !this.world || this.run.adReviveUsed) return;
    const ok = await this.earnReward('second_wind');
    if (!ok || !this.run || !this.world || this.scene !== 'gameover') {
      if (this.scene === 'gameover') this.handleGameOver(this.gameOverReason);
      return;
    }
    this.run.adReviveUsed = true;
    this.world.revivePlayer();
    // Second wind is weaker than a revive coin: half HP.
    this.world.player.hp = Math.max(1, Math.round(this.world.player.maxHp * 0.5));
    this.scene = 'combat';
    this.modalLayer.innerHTML = '';
    this.syncViewportMode();
    this.showToast('再战一次！生命恢复一半', 'epic');
  }

  private commitRunToSave(cleared: boolean): void {
    if (!this.run) return;
    const dailyDate =
      cleared && this.run.isDaily ? getDailyDateString() : undefined;
    const dailyBonusCrystals =
      cleared &&
      this.run.isDaily &&
      this.save.dailyClearedDate !== dailyDate
        ? 35
        : 0;

    const detailed = applyRunResultsToSaveDetailed(this.save, {
      goldGained: this.run.gold,
      crystalsGained: this.run.crystalsEarned + dailyBonusCrystals,
      soulsGained: this.run.soulsEarned,
      itemsLooted: this.run.itemsLooted,
      kills: this.run.kills,
      elitesKilled: this.run.elitesKilled,
      bossesKilled: this.run.bossesKilled,
      pillarsCleared: this.run.pillarsCleared,
      treasureGoblinsKilled: this.run.treasureGoblinsKilled,
      boonsCollected: this.run.boonIds.length,
      duosTriggered: this.run.duosTriggered,
      highestCombo: this.run.maxCombo,
      endlessDepth: this.run.endlessDepth,
      // Challenge clears are tracked separately and don't count as map clears.
      cleared: cleared && !this.run.challenge,
      dailyClearedDate: dailyDate ?? null,
    });

    // Round-3 progression: shards, codex, covenant heat, weekly board.
    const run = this.run;
    let next = detailed.save;
    const notes: Array<[string, 'info' | 'boon' | 'epic']> = [];
    const heat = run.challenge ? 0 : this.runCovenantEffect().heat;
    // Beating the act-3 boss counts even if the player later dies in the endless abyss.
    const fullClear = !run.challenge && Boolean(run.fullClear);
    const clearShards = fullClear ? covenantClearShards(heat) : 0;
    const shards = (run.shardsEarned ?? 0) + clearShards;
    next = {
      ...next,
      abyssShards: next.abyssShards + shards,
      stats: {
        ...next.stats,
        eventsResolved: next.stats.eventsResolved + (run.eventsResolved ?? 0),
        affixElitesKilled: next.stats.affixElitesKilled + (run.affixKills ?? 0),
        bestCovenantHeat:
          fullClear && !run.weekKey ? Math.max(next.stats.bestCovenantHeat, heat) : next.stats.bestCovenantHeat,
      },
      covenant:
        fullClear && !run.weekKey
          ? { ...next.covenant, bestHeatCleared: Math.max(next.covenant.bestHeatCleared, heat) }
          : next.covenant,
    };
    if (shards > 0) notes.push([`本局获得 ${shards} 个深渊残片${clearShards ? `（含契约通关 ${clearShards}）` : ''}`, 'boon']);
    const codex = mergeCodex(next, {
      killsByEnemy: run.killsByEnemy,
      affixes: run.affixesSeen,
      itemTemplateIds: run.itemsLooted.map((it) => it.templateId),
      boonIds: [...run.boonIds, ...run.duoIds],
    });
    next = codex.save;
    for (const g of codex.granted) notes.push([`图鉴里程碑「${g.label}」：+${g.crystals} 💎 +${g.shards} 残片`, 'epic']);
    if (fullClear && run.weekKey && run.weeklySeconds != null) {
      const w = applyWeeklyResult(next, run.weekKey, {
        seconds: Math.round(run.weeklySeconds * 10) / 10,
        classId: run.classId,
        date: getDailyDateString(),
      });
      next = w.save;
      void this.services.leaderboard
        .submit(
          { kind: 'weekly', week: run.weekKey },
          { value: Math.round(run.weeklySeconds * 10) / 10, classId: run.classId, date: getDailyDateString() },
        )
        .catch(() => undefined);
      notes.push([
        `每周挑战用时 ${formatSeconds(run.weeklySeconds)}，本机周榜第 ${w.rank || '-'} 名${w.newBest ? '（新纪录）' : ''}${w.crystals ? ` · 本周首通 +${w.crystals} 💎` : ''}`,
        'epic',
      ]);
    }

    // Settle Class Mastery XP & Rolling Bounties (every run contributes — zero wasted runs!)
    const engRes = applyRunToEngagement(this.engagement, this.buildRunEngagementInput(cleared));
    this.engagement = engRes.state;
    saveEngagementState(this.engagement);
    if (engRes.settlement.levelsGained > 0) {
      next = {
        ...next,
        abyssCrystals: next.abyssCrystals + engRes.settlement.bonusCrystals,
        abyssShards: next.abyssShards + engRes.settlement.bonusShards,
      };
      notes.push([
        `🎖️ ${getClassDef(run.classId).name} 精通晋升至 Lv.${engRes.settlement.after.level}【${engRes.settlement.after.title}】！赠 +${engRes.settlement.bonusCrystals} 💎 +${engRes.settlement.bonusShards} 残片`,
        'epic',
      ]);
    }
    for (const doneBounty of engRes.settlement.newlyCompletedBounties) {
      notes.push([`🎯 破晓悬赏「${doneBounty.title}」已达成！回营地可领 +${doneBounty.rewardCrystals} 💎`, 'epic']);
    }

    // Settle Battle Pass XP for the expedition
    const bpXpGain = cleared
      ? BATTLEPASS_XP_REWARDS.runClearBonus +
        (dailyBonusCrystals > 0 ? BATTLEPASS_XP_REWARDS.dailyClearBonus : 0)
      : Math.min(40, Math.max(0, run.kills * 2));
    if (bpXpGain > 0) {
      const bpRes = this.awardBattlePassXp(bpXpGain, false);
      if (bpRes.tiersGained > 0) {
        notes.push([
          `🎖️ 破晓战令获得 +${bpRes.xpAdded} XP，晋升至 Lv.${bpRes.tier}！`,
          'epic',
        ]);
      }
    }

    telemetry.track('run_end', {
      classId: run.classId,
      difficultyId: run.difficultyId,
      act: run.map.currentAct,
      roomMode: run.challenge ? run.challenge.kind : run.isDaily ? 'daily' : 'standard',
      victory: cleared,
      fullClear,
      durationSec: Math.round(run.combatSeconds ?? 0),
      maxCombo: run.maxCombo,
      kills: run.kills,
      channel: this.channel,
      demoMode: this.channel === 'demo',
    });

    if (cleared) {
      next = recordHeroRosterProgress(next, run.classId);
      if ((run.relicIds?.length ?? 0) > 0) {
        next = recordAchievementMedal(next, V3_ACHIEVEMENT_MEDALS.cursedRelicClear);
      }
      if (this.save.coopConfig?.enabled) {
        next = recordAchievementMedal(next, V3_ACHIEVEMENT_MEDALS.coopClear);
      }
    }
    if (fullClear && run.map.currentAct >= ACT_COUNT) {
      next = recordAchievementMedal(next, V2_ACHIEVEMENT_MEDALS.campaign5ActClear);
    }
    const profileName = next.onlineProfileName || '破晓旅人';
    if (cleared && run.isDaily && (run.combatSeconds ?? 0) > 0) {
      void submitLeaderboardScore('daily', {
        playerName: profileName,
        classId: run.classId,
        score: Math.round(run.combatSeconds ?? 0),
        detail: `Act ${run.map.currentAct} · 每日深渊`,
      }).catch(() => undefined);
    }
    if (fullClear && run.weekKey && run.weeklySeconds != null) {
      void submitLeaderboardScore('weekly', {
        playerName: profileName,
        classId: run.classId,
        score: Math.round(run.weeklySeconds),
        detail: `周榜 ${run.weekKey}`,
      }).catch(() => undefined);
    }
    if (run.endlessDepth > 0) {
      next = recordEndlessMutatorDepth(next, run.endlessDepth, run.endlessMutatorIds?.length ?? 0);
      void submitLeaderboardScore('endless', {
        playerName: profileName,
        classId: run.classId,
        score: run.endlessDepth,
        detail: `无尽深潜 ${run.endlessDepth} 层`,
      }).catch(() => undefined);
    }

    this.save = this.evaluateAndSyncAchievements(next);
    this.persist();
    this.syncProgressionCosmetics(true);
    clearRunSnapshot();
    this.run = null;
    this.runEquippedOverrides = {};
    this.pendingAspectOffer = false;
    this.aspectDraftOptions = [];
    for (const [msg, tone] of notes) this.showToast(msg, tone);

    if (detailed.overflowCount > 0) {
      this.showToast(
        `仓库已满，${detailed.overflowCount} 件低品质装备已自动分解为 +${detailed.overflowSouls} 深渊之魂`,
        'info',
      );
    }

    if (dailyBonusCrystals > 0) {
      this.showToast(`每日深渊首通成功！额外获得 +${dailyBonusCrystals} 💎`, 'epic');
    } else if (cleared) {
      this.showToast('凯旋归来！所有战利品已存入营地仓库', 'epic');
    }
  }

  // --------------------------------------------------------------------------
  // Keyboard Input & Debug Bridge
  // --------------------------------------------------------------------------

  private bindInputs(): void {
    const unlockOnce = (): void => {
      this.audio.unlock();
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      this.audio.unlock();
      if (document.querySelector('.keybind-btn.is-listening')) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        if (e.code === 'Escape') {
          target.blur();
        }
        return;
      }

      if (
        this.platform.canToggleFullscreen &&
        this.platform.kind === 'desktop' &&
        (e.code === 'F11' || (e.code === 'Enter' && e.altKey))
      ) {
        e.preventDefault();
        if (!e.repeat) this.toggleFullscreen();
        return;
      }
      if (inputBindings.matches('pause', e.code)) {
        if (e.repeat) return;
        if (this.scene === 'combat' && this.world) {
          if (this.paused) {
            // Esc inside a sub-dialog of the pause menu (settings, abandon confirm) backs out of it first.
            const backTarget = findBackTarget(this.modalLayer);
            if (backTarget && backTarget.id !== 'pause-resume') backTarget.click();
            else this.resumeFromPause();
          } else this.openPauseMenu();
        } else if (e.code === 'Escape') {
          this.handleBack();
        }
        return;
      }
      if (this.paused) return;

      if (this.scene === 'boon_draft') {
        if (e.repeat) return;
        if (this.aspectDraftOptions.length > 0) {
          if (performance.now() < this.aspectDraftUnlockAt) {
            if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
              e.preventDefault();
            }
            return;
          }
          if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
            const idx = Number(e.code.replace('Digit', '')) - 1;
            const asp = this.aspectDraftOptions[idx];
            if (asp) this.pickAspectOption(asp);
          }
          return;
        }
        if (this.draftOptions.length === 0) return;
        if (performance.now() < this.boonDraftUnlockAt) {
          if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
            e.preventDefault();
          }
          return;
        }
        if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
          const idx = Number(e.code.replace('Digit', '')) - 1;
          const opt = this.draftOptions[idx];
          if (opt) this.pickBoonOption(opt);
        }
        return;
      }

      if (this.scene === 'combat' && e.code === 'Space') {
        e.preventDefault();
      }
      this.setKeyInput(e.code, true);

      if (this.scene === 'combat' && this.world && !e.repeat) {
        if (inputBindings.matches('skill1', e.code)) {
          this.hud?.triggerButtonPress('1');
          this.world.triggerSkill(0);
        } else if (inputBindings.matches('skill2', e.code)) {
          this.hud?.triggerButtonPress('2');
          this.world.triggerSkill(1);
        } else if (inputBindings.matches('skill3', e.code)) {
          this.hud?.triggerButtonPress('3');
          this.world.triggerSkill(2);
        } else if (inputBindings.matches('skill4', e.code)) {
          this.hud?.triggerButtonPress('4');
          this.world.triggerSkill(3);
        } else if (inputBindings.matches('awakening', e.code)) {
          e.preventDefault();
          this.hud?.triggerButtonPress('5');
          this.world.triggerSkill(4);
        } else if (inputBindings.matches('potionHp', e.code)) {
          this.hud?.triggerButtonPress('pot-hp');
          this.world.usePotion('hp');
        } else if (inputBindings.matches('potionMp', e.code)) {
          this.hud?.triggerButtonPress('pot-mp');
          this.world.usePotion('mp');
        } else if (
          this.world.roomMode === 'contra_assault' &&
          e.code === 'KeyR' &&
          !inputBindings.hasPrimaryBinding('KeyR')
        ) {
          this.world.swapContraWeapon();
        } else if (
          this.world.roomMode === 'contra_assault' &&
          e.code === 'KeyB' &&
          !inputBindings.hasPrimaryBinding('KeyB')
        ) {
          this.world.triggerNovaBomb();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.setKeyInput(e.code, false);
    });

    this.bindMouseCombat();
  }

  /**
   * Keyboard + mouse play on desktop: left button attacks (hold for combos), right button
   * dodges. Only triggers when clicking directly on the live combat canvas with zero open modals.
   */
  private bindMouseCombat(): void {
    const viewport = this.appRoot.querySelector<HTMLElement>('.stage-viewport');
    if (!viewport) return;
    const mouseActive = (e: MouseEvent): boolean => {
      if (this.scene !== 'combat' || !this.world || this.paused) return false;
      if (this.touchLayoutActive()) return false;
      if (this.modalLayer.childElementCount > 0) return false;
      return e.target === this.canvas;
    };
    // Mouse events (not pointer events) so each button reports its own press and release.
    viewport.addEventListener('mousedown', (e) => {
      if (!mouseActive(e)) return;
      if (e.button === 0) {
        if (
          !this.keyInput.left &&
          !this.keyInput.right &&
          this.world &&
          (this.world.player.state === 'idle' || this.world.player.state === 'walk')
        ) {
          const rect = this.canvas.getBoundingClientRect();
          if (rect.width > 0) {
            const stageX = ((e.clientX - rect.left) / rect.width) * STAGE_W;
            const heroScreenX = this.world.player.x - this.world.cameraX;
            if (Math.abs(stageX - heroScreenX) > 28) {
              this.world.player.facing = stageX >= heroScreenX ? 1 : -1;
            }
          }
        }
        this.mouseInput.attack = true;
        this.inputLatch.attack = true;
      } else if (e.button === 2) {
        this.mouseInput.dash = true;
        this.inputLatch.dash = true;
      } else return;
      e.preventDefault();
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseInput.attack = false;
      else if (e.button === 2) this.mouseInput.dash = false;
    });
    viewport.addEventListener('contextmenu', (e) => {
      if (this.scene === 'combat') e.preventDefault();
    });
  }

  private setKeyInput(code: string, down: boolean): void {
    // Local 2P same-screen controls (Arrow keys + Numpad 1/2/3/4/0, plus TKL Comma/Period/Slash/Semicolon)
    const local2p = Boolean(
      this.save.coopConfig?.enabled && this.save.coopConfig.controlMode === 'local_2p',
    );
    if (local2p) {
      if (code === 'ArrowLeft') { this.p2KeyInput.left = down; return; }
      if (code === 'ArrowRight') { this.p2KeyInput.right = down; return; }
      if (code === 'ArrowUp') { this.p2KeyInput.up = down; return; }
      if (code === 'ArrowDown') { this.p2KeyInput.down = down; return; }
      if (code === 'Numpad1' || code === 'Numpad0' || (code === 'Comma' && !inputBindings.hasPrimaryBinding('Comma'))) {
        this.p2KeyInput.attack = down;
        return;
      }
      if (code === 'Numpad2' || (code === 'Period' && !inputBindings.hasPrimaryBinding('Period'))) {
        this.p2KeyInput.jump = down;
        return;
      }
      if (code === 'Numpad3' || (code === 'Slash' && !inputBindings.hasPrimaryBinding('Slash'))) {
        this.p2KeyInput.dash = down;
        return;
      }
      if (code === 'Numpad4' || (code === 'Semicolon' && !inputBindings.hasPrimaryBinding('Semicolon'))) {
        this.p2KeyInput.skill = down;
        return;
      }
    }
    if (code === 'KeyC' && !inputBindings.hasPrimaryBinding('KeyC')) {
      if (!down || this.world?.roomMode === 'contra_assault') {
        this.keyInput.crouch = down;
      }
      if (this.world?.roomMode === 'contra_assault') return;
    }
    if (inputBindings.matches('moveLeft', code)) this.keyInput.left = down;
    else if (inputBindings.matches('moveRight', code)) this.keyInput.right = down;
    else if (inputBindings.matches('moveUp', code)) this.keyInput.up = down;
    else if (inputBindings.matches('moveDown', code)) this.keyInput.down = down;
    else if (inputBindings.matches('attack', code)) {
      if (down && !this.keyInput.attack) this.inputLatch.attack = true;
      this.keyInput.attack = down;
    } else if (inputBindings.matches('jump', code)) {
      if (down && !this.keyInput.jump) this.inputLatch.jump = true;
      this.keyInput.jump = down;
    } else if (inputBindings.matches('dash', code)) {
      if (down && !this.keyInput.dash) this.inputLatch.dash = true;
      this.keyInput.dash = down;
    }
  }

  private installDebugBridge(): void {
    const self = this;
    const qaEnabled = isQaHooksEnabled();
    const bridgeBase = {
      get scene(): SceneId {
        return self.scene;
      },
      get audioMode() {
        return self.audio.getMode();
      },
      get hasFlowManifest() {
        return self.audio.hasFlowManifest();
      },
      get assetsStats() {
        return assets.getStats();
      },
      get snapshot(): GameSnapshot | null {
        return self.world ? self.world.getSnapshot(self.scene) : null;
      },
      get worldEntities() {
        if (!self.world) return null;
        return {
          cameraX: Number(self.world.cameraX.toFixed(2)),
          props: self.world.props.map((p) => ({
            id: p.id,
            kind: p.kind,
            x: p.x,
            y: p.y,
            hp: p.hp,
          })),
          loots: self.world.loots.map((l) => ({
            id: l.id,
            kind: l.kind,
            x: Number(l.x.toFixed(2)),
            y: Number(l.y.toFixed(2)),
            z: Number(l.z.toFixed(2)),
            vx: Number(l.vx.toFixed(2)),
            vz: Number(l.vz.toFixed(2)),
          })),
        };
      },
      get save(): Readonly<SaveData> {
        return self.save;
      },
      get classesAvailable() {
        return Object.keys(CLASSES);
      },
      get channel() {
        return self.channel;
      },
      get locale() {
        return getLocale();
      },
      get battlePass() {
        return self.battlePass;
      },
      get telemetrySummary() {
        return telemetry.getSummary();
      },
      get perfMetrics() {
        return getLivePerfMetrics(self.fpsSampler.isInWarmup());
      },
    };
    if (qaEnabled) {
      Object.defineProperties(
        bridgeBase,
        Object.getOwnPropertyDescriptors({
        /** True when every key / touch / gamepad direction & action input is released. */
        get inputNeutral(): boolean {
          return self.isInputNeutral();
        },
        getInputState(): InputState {
          return self.getEffectiveInput();
        },
        qa: Object.freeze({
          /** Charges Awakening to 100 and casts the Ultimate through the normal skill pipeline. */
          castAwakening(): boolean {
            const w = self.world;
            if (!w || self.scene !== 'combat' || w.roomCleared) return false;
            w.player.awakeningCharge = 100;
            w.player.mp = w.player.maxMp;
            const awkMove = getClassDef(w.classId).skills[4]?.moveId;
            if (awkMove) delete w.player.skillCooldowns[awkMove];
            return w.triggerSkill(4);
          },
          /** Enters Training Arena directly without mutating saved run state. */
          startTraining(classId?: ClassId): boolean {
            self.startTrainingArena(classId);
            return self.scene === 'combat' && self.world?.roomMode === 'training';
          },
          /** Enters Boss Rush Stage 1 directly in combat (skips modal drafts for live QA). */
          startBossRush(difficulty: ChallengeDifficulty = 'standard'): boolean {
            self.activeChallengeDifficulty = difficulty;
            self.runEquippedOverrides = {};
            self.pendingAspectOffer = false;
            self.aspectDraftOptions = [];
            const talents = computeTalentBonuses(self.save.talents);
            const potionMax = 3 + talents.potionMaxBonus;
            self.run = {
              map: generateRunMap({ seed: 1 }),
              classId: self.save.selectedClass,
              difficultyId: 'normal',
              isDaily: false,
              hpRatio: 1,
              mpRatio: 1,
              awakeningCharge: 100,
              potions: { hp: potionMax, mp: potionMax },
              potionMax,
              rerollsLeft: 0,
              reviveCoins: 0,
              adReviveUsed: true,
              gold: 0,
              crystalsEarned: 0,
              soulsEarned: 0,
              itemsLooted: [],
              boonIds: [],
              duoIds: [],
              campBonusAtkPct: 0,
              endlessDepth: 0,
              extractionMult: 1,
              kills: 0,
              elitesKilled: 0,
              bossesKilled: 0,
              pillarsCleared: 0,
              treasureGoblinsKilled: 0,
              maxCombo: 0,
              duosTriggered: 0,
              challenge: createChallengeRun('boss_rush'),
            };
            self.startChallengeStage();
            return self.scene === 'combat' && Boolean(self.world);
          },
          /** Updates AccessibilityConfig (incl. touch customizer) live for deterministic QA. */
          setAccessibility(patch: Partial<AccessibilityConfig>): AccessibilityConfig {
            const next = accessibilityConfig.update(patch);
            if (self.world) accessibilityConfig.applyToWorld(self.world);
            self.gamepad.syncDocumentFlags();
            self.syncHudControlHints();
            return next;
          },
          /** Opens Star Map directly (creating a clean ephemeral run if needed). */
          openStarMap(): boolean {
            if (!self.run) {
              const talents = computeTalentBonuses(self.save.talents);
              const potionMax = 3 + talents.potionMaxBonus;
              self.run = {
                map: generateRunMap({ seed: 3300 }),
                classId: self.save.selectedClass,
                difficultyId: 'normal',
                isDaily: false,
                hpRatio: 1,
                mpRatio: 1,
                awakeningCharge: 35,
                potions: { hp: potionMax, mp: potionMax },
                potionMax,
                rerollsLeft: 1 + talents.rerolls,
                reviveCoins: 0,
                adReviveUsed: true,
                gold: 120,
                crystalsEarned: 0,
                soulsEarned: 0,
                itemsLooted: [],
                boonIds: [],
                duoIds: [],
                campBonusAtkPct: 0,
                endlessDepth: 0,
                extractionMult: 1,
                kills: 0,
                elitesKilled: 0,
                bossesKilled: 0,
                pillarsCleared: 0,
                treasureGoblinsKilled: 0,
                maxCombo: 0,
                duosTriggered: 0,
                challenge: null,
              };
            }
            self.enterMap();
            return self.scene === 'map';
          },
          /** Opens Boon Draft modal directly for deterministic keyboard/layout QA. */
          openBoonDraft(lockMs = 0): boolean {
            if (!self.run) {
              const talents = computeTalentBonuses(self.save.talents);
              const potionMax = 3 + talents.potionMaxBonus;
              self.run = {
                map: generateRunMap({ seed: 3301 }),
                classId: self.save.selectedClass,
                difficultyId: 'normal',
                isDaily: false,
                hpRatio: 1,
                mpRatio: 1,
                awakeningCharge: 35,
                potions: { hp: potionMax, mp: potionMax },
                potionMax,
                rerollsLeft: 2,
                reviveCoins: 0,
                adReviveUsed: true,
                gold: 120,
                crystalsEarned: 0,
                soulsEarned: 0,
                itemsLooted: [],
                boonIds: [],
                duoIds: [],
                campBonusAtkPct: 0,
                endlessDepth: 0,
                extractionMult: 1,
                kills: 0,
                elitesKilled: 0,
                bossesKilled: 0,
                pillarsCleared: 0,
                treasureGoblinsKilled: 0,
                maxCombo: 0,
                duosTriggered: 0,
                challenge: null,
              };
            }
            self.openBoonDraft('combat', [], 0, lockMs);
            return self.scene === 'boon_draft';
          },
          /** Opens Settings modal directly and optionally selects a tab (`av`|`a11y`|`controls`|`saves`). */
          openSettings(tab?: 'av' | 'a11y' | 'controls' | 'saves'): boolean {
            const onClose = () => {
              if (self.scene === 'combat' && self.paused) self.openPauseMenu();
              else self.modalLayer.innerHTML = '';
            };
            self.openSettings(onClose);
            if (tab) {
              self.modalLayer.querySelector<HTMLButtonElement>(`[data-settings-tab="${tab}"]`)?.click();
            }
            return Boolean(self.modalLayer.querySelector('[data-modal="settings"]'));
          },
          /** Rebinds an action key programmatically and refreshes combat HUD labels. */
          rebindAction(action: ActionId, code: string) {
            const res = inputBindings.rebind(action, code);
            self.syncHudControlHints();
            return res;
          },
          /** Resets all key bindings to defaults and refreshes combat HUD labels. */
          resetBindings(): boolean {
            inputBindings.reset();
            self.syncHudControlHints();
            return true;
          },
          /** Returns current player combat state snapshot for live input/click-through/crouch verification. */
          getPlayerState() {
            const p = self.world?.player;
            if (!p) return null;
            return {
              x: p.x,
              y: p.y,
              z: p.z,
              state: p.state,
              facing: p.facing,
              hp: p.hp,
              maxHp: p.maxHp,
              mp: p.mp,
              awakeningCharge: p.awakeningCharge,
              crouching: Boolean(p.crouching),
              aimAngle: p.aimAngle ?? 0,
            };
          },
        }),
        }),
      );
    }
    const bridge = Object.freeze(bridgeBase);
    Object.defineProperty(window, '__ABYSS_DEBUG__', {
      value: bridge,
      writable: false,
      configurable: true,
    });
  }
}

/** QA-only debug hooks (?qa=1 or dev server); never enabled in a plain release URL. */
function isQaHooksEnabled(): boolean {
  try {
    const env = (import.meta as unknown as { env?: { DEV?: boolean } }).env;
    return Boolean(env?.DEV) || /[?&]qa=1(?:&|$)/.test(window.location.search);
  } catch {
    return false;
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))]);
}

async function boot(root: HTMLElement): Promise<void> {
  const platform = createPlatform();
  const html = document.documentElement;
  html.classList.add(`runtime-${platform.kind}`);
  if (platform.isApp) html.classList.add('runtime-app');
  if (platform.isSteam) html.classList.add('runtime-steam');
  if (platform.isSteamDeck) html.classList.add('runtime-steamdeck');

  // In the apps, saves, slots, bindings and accessibility are mirrored to native app storage
  // and restored from it before the first loadSave().
  let backing = getLocalStorageOrMemory();
  const durable = platform.createDurableStore();
  if (durable) {
    const mirrored = new MirroredStorage(backing, durable);
    setActiveMirroredStorage(mirrored);
    try {
      await withTimeout(mirrored.hydrate(getAllCommercialPersistentKeys()), 4000);
    } catch {
      /* keep going with whatever the local copy has */
    }
    backing = mirrored;
  }

  const slotted = new SlotAwareStorage(backing);
  setStorageBackend(slotted);
  inputBindings.load(backing);
  accessibilityConfig.load(backing, { isSteamDeck: platform.isSteamDeck });
  initLocale(backing);
  telemetry.setStorage(backing);
  const bootChannel = detectDistributionChannel(platform.kind, undefined, undefined, {
    isSteam: platform.isSteam,
  });
  telemetry.track('session_start', {
    runtime: platform.kind,
    channel: bootChannel,
    demoMode: bootChannel === 'demo',
    locale: getLocale(),
  });

  const app = new AbyssApp(root, platform, slotted);
  try {
    await withTimeout(platform.init(app.platformHooks()), 3000);
  } catch {
    /* native extras are optional; the game runs without them */
  }
  await app.start();
}

const root = document.getElementById('app');
if (root) void boot(root);
