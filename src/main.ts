import './styles.css';
import type {
  ActiveRunState,
  BoonCombatMods,
  ChallengeKind,
  ClassId,
  CombatRoomClearPayload,
  DifficultyId,
  EquipmentItem,
  ForgeOutcome,
  GameSnapshot,
  InputState,
  QualitySetting,
  RewardCard,
  RunMap,
  SaveData,
  SceneId,
  ShopListing,
} from './types.ts';
import {
  DIFFICULTIES,
  EXTRACT_CONFIG,
  FIXED_DT,
  LAYERS_PER_ACT,
  STAGE_H,
  STAGE_W,
} from './data/constants.ts';
import { CLASSES, getClassDef } from './data/classes.ts';
import { computeEquipmentBonuses, generateEquipmentDrop } from './data/equipment.ts';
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
import { AURAS, PRODUCT_MAP, SKINS, TITLES } from './monetization/catalog.ts';
import { equipCosmetic, grantProduct, hasAdFreePerk, resolveActiveCosmetics } from './monetization/entitlements.ts';
import { getOnlinePaymentProviders, PAYMENT_PROVIDERS } from './monetization/payment.ts';
import { createAdProvider, type RewardedPlacement } from './monetization/ads.ts';
import { monetizationConfig } from './monetization/config.ts';
import { FpsSampler, LOW_QUALITY_SCALE, renderQuality, setLowQuality } from './render/quality.ts';
import {
  actionForCode,
  bindingLabel,
  createDefaultBindings,
  keyboardHint,
  keyLabel,
  rebindKey,
  unbindKey,
  type BindAction,
  type KeyBindings,
} from './input/bindings.ts';
import { GamepadTracker, PAD_HINT, padCombatAction, padCombatInput, type PadFrame, type RawPad } from './input/gamepad.ts';
import { activateFocus, clearFocus, moveFocus } from './ui/focus-nav.ts';
import { appendRunRecord, buildRunRecord } from './systems/run-history.ts';
import type { RunResult } from './types.ts';
import { mountHistoryModal } from './ui/history-ui.ts';
import { clearErrors, formatErrorReport, loadErrors, recordError } from './platform/diagnostics.ts';
import { setDisplayOptions } from './render/renderer.ts';
import { BIND_ACTIONS } from './input/bindings.ts';

const BIND_LABELS = Object.fromEntries(BIND_ACTIONS.map((a) => [a.id, a.label])) as Record<BindAction, string>;
import { stopKeyCapture, type SettingsTab } from './ui/settings-ui.ts';
import { getBrowserStorage as getStorageForDiagnostics } from './systems/meta-save.ts';
import { mountConfirmModal, mountPauseModal, mountSettingsModal } from './ui/settings-ui.ts';
import type { StoreView } from './ui/store-ui.ts';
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
  getStagePlan,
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
  claimAchievementReward,
  claimAllAchievements,
  evaluateAchievements,
} from './systems/achievements.ts';
import { AudioEngine } from './engine/audio.ts';
import { CombatWorld, type PlayerBuildBonuses } from './engine/world.ts';
import { assets } from './render/assets.ts';
import { renderCombatWorld, setPlayerLook } from './render/renderer.ts';
import { mountBoonDraftModal } from './ui/boon-ui.ts';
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
import { createPlatform, type Platform, type PlatformHooks } from './platform/platform.ts';
import { decideBack, findBackTarget } from './platform/back-nav.ts';
import { MirroredStorage, getLocalStorageOrMemory } from './platform/durable-storage.ts';
import { getBrowserStorage, getPersistentKeys, setStorageBackend } from './systems/meta-save.ts';
import { createLocalServices } from './services/local-services.ts';
import type { GameServices } from './services/types.ts';


type BoonOrigin = 'combat' | 'altar' | 'endless' | 'challenge' | 'start' | 'event';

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
  private touchInput: InputState = {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    attack: false,
    dash: false,
  };
  private padInput: InputState = {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    attack: false,
    dash: false,
  };
  private readonly gamepad = new GamepadTracker();
  private padName: string | null = null;
  /** Last input device the player used, for button prompts */
  private lastDevice: 'keyboard' | 'pad' = 'keyboard';
  private settingsTab: SettingsTab = 'general';
  private bindListening: { action: BindAction; slot: number } | null = null;
  private bindMessage: string | null = null;
  private fpsEl: HTMLElement | null = null;
  private fpsFrames = 0;
  private fpsTime = 0;
  /** Game-loop errors in a row; a crash dialog shows instead of a frozen screen */
  private loopErrors = 0;
  private crashShown = false;
  private errorToastShown = false;
  private lastFrameMs = 0;
  private accumSec = 0;

  /** Combat simulation is frozen while true (pause menu, app in background). */
  private paused = false;
  private fpsSampler = new FpsSampler();
  private adProvider = createAdProvider();
  private redeemBusy = false;
  private redeemMessage: StoreView['redeemMessage'] = null;
  private wardrobeClass: ClassId = this.save.selectedClass;
  private storagePersisted: boolean | null = null;
  private saveFailureWarned = false;
  private purchaseBusy = false;
  private readonly platform: Platform;
  private readonly services: GameServices;

  constructor(root: HTMLElement, platform: Platform) {
    this.appRoot = root;
    this.platform = platform;
    this.services = createLocalServices(getBrowserStorage(), () => this.save);
    this.buildDom();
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
        <div id="modal-layer"></div>
        <div id="toast-stack" class="toast-stack"></div>
      </div>
    `;
    this.stageShell = this.appRoot.querySelector<HTMLElement>('.stage-shell')!;
    this.canvas = this.appRoot.querySelector<HTMLCanvasElement>('#game-canvas')!;
    this.ctx = this.canvas.getContext('2d')!;
    this.uiLayer = this.appRoot.querySelector<HTMLElement>('#ui-layer')!;
    this.touchDeck = this.appRoot.querySelector<HTMLElement>('#touch-deck')!;
    this.modalLayer = this.appRoot.querySelector<HTMLElement>('#modal-layer')!;
    this.toastStack = this.appRoot.querySelector<HTMLElement>('#toast-stack')!;
    this.fpsEl = document.createElement('div');
    this.fpsEl.className = 'fps-counter ui-hidden';
    this.appRoot.querySelector('.stage-viewport')?.appendChild(this.fpsEl);
  }

  private getEffectiveInput(): InputState {
    return {
      left: this.keyInput.left || this.touchInput.left || this.padInput.left,
      right: this.keyInput.right || this.touchInput.right || this.padInput.right,
      up: this.keyInput.up || this.touchInput.up || this.padInput.up,
      down: this.keyInput.down || this.touchInput.down || this.padInput.down,
      jump: this.keyInput.jump || this.touchInput.jump || this.padInput.jump,
      attack: this.keyInput.attack || this.touchInput.attack || this.padInput.attack,
      dash: this.keyInput.dash || this.touchInput.dash || this.padInput.dash,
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
    };
    this.keyInput = { ...empty };
    this.touchInput = { ...empty };
    this.padInput = { ...empty };
    this.gamepad.suppressHeld();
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
    this.applyComfortSettings();
    this.requestPersistentStorage();
    this.installLifecycleHandlers();
    this.installErrorHandlers();
    this.installGamepadEvents();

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

  /** Android back button; also Esc outside combat. */
  private handleBack(): void {
    const modal = this.stageShell.querySelector('.modal-overlay');
    const target = modal ? findBackTarget(this.stageShell) : null;
    const decision = decideBack({
      scene: this.scene,
      paused: this.paused,
      hasModal: Boolean(modal),
      hasDismissTarget: Boolean(target),
      canExit: this.platform.canExit,
    });
    switch (decision) {
      case 'dismiss':
        target?.click();
        break;
      case 'pause':
        this.openPauseMenu();
        break;
      case 'to-title':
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
        this.persist();
        this.platform.exitApp();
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
    // Schedule the next frame first so one bad frame can never stop the game loop.
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, Math.max(0, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    try {
      this.frame(dt);
      this.loopErrors = 0;
    } catch (err) {
      this.handleLoopError(err);
    }
    this.updateFpsCounter(dt);
  };

  private frame(dt: number): void {
    this.audio.update(dt);
    this.pollGamepad(dt);

    if (this.scene === 'combat' && this.world && !this.paused) {
      this.accumSec += dt;
      const effectiveInput = this.getEffectiveInput();
      while (this.accumSec >= FIXED_DT) {
        this.world.step(FIXED_DT, effectiveInput);
        this.accumSec -= FIXED_DT;
      }
      this.renderWorldFrame(this.world);
      const snap = this.world.getSnapshot('combat');
      this.hud?.update(snap);
      this.hud?.setChallengeText(this.challengeHudText());
      if (this.tutorial) {
        const step = this.tutorial.update(this.world, effectiveInput, dt);
        if (step === 'done') this.finishTutorial(false);
        else this.hud?.setTutorial(step);
      }
      this.touchControls?.update(snap);
      this.sampleFps(dt);
    } else if (this.world && (this.paused || this.scene === 'boon_draft' || this.scene === 'extract_decision' || this.scene === 'gameover')) {
      this.renderWorldFrame(this.world);
    }
  }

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
    this.resetAllInputs();
    const retained = this.retainedOnFailure();
    const node = this.run.map.currentNodeId ? this.run.map.nodes[this.run.map.currentNodeId] : undefined;
    const roomLabel =
      this.run.endlessDepth > 0
        ? `无尽深渊第 ${this.run.endlessDepth} 层`
        : node
          ? `第 ${node.act} 幕 · 第 ${node.layer + 1} 层`
          : '深渊探索中';
    mountPauseModal(
      this.modalLayer,
      { roomLabel, goldRetained: retained.gold, crystalsRetained: retained.crystals, itemsCount: this.run.itemsLooted.length },
      {
        onResume: () => this.resumeFromPause(),
        onSettings: () => this.openSettings(() => this.openPauseMenu()),
        onAbandon: () => this.abandonRun(),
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
    if (!this.run) {
      this.enterHub();
      return;
    }
    const retained = this.retainedOnFailure();
    this.run.gold = retained.gold;
    this.run.crystalsEarned = retained.crystals;
    this.run.itemsLooted = [];
    this.commitRunToSave(false, 'abandon');
    this.paused = false;
    this.showToast('已放弃本次探索，返回破晓营地', 'info');
    this.enterHub();
  }

  private openSettings(onClose: () => void): void {
    const inRun = this.run !== null;
    this.bindListening = null;
    this.bindMessage = null;
    const close = (): void => {
      stopKeyCapture();
      this.bindListening = null;
      onClose();
    };
    const setSettings = (patch: Partial<SaveData['settings']>): void => {
      this.save = { ...this.save, settings: { ...this.save.settings, ...patch } };
      this.persist();
      this.applyComfortSettings();
    };
    const applyBindResult = (res: ReturnType<typeof rebindKey>): void => {
      this.bindListening = null;
      if (!res.ok) {
        this.bindMessage = res.reason;
      } else {
        this.bindMessage = res.movedFrom ? `已与「${BIND_LABELS[res.movedFrom]}」互换按键` : null;
        setSettings({ keyBindings: res.bindings });
      }
      render();
    };
    const render = (): void => {
      const errors = loadErrors(getStorageForDiagnostics());
      mountSettingsModal(
        this.modalLayer,
        {
          tab: this.settingsTab,
          quality: this.save.settings.quality,
          effectiveLow: renderQuality.low,
          bgmVolume: this.save.bgmVolume,
          sfxVolume: this.save.sfxVolume,
          audioMode: this.audio.getMode(),
          storagePersisted: this.storagePersisted,
          allowSaveTransfer: !inRun,
          haptics: this.save.settings.haptics,
          saveLocationHint: this.platform.isApp
            ? '存档保存在本机的游戏数据里，并自动多存一份备份；卸载游戏会删除存档。换设备或卸载前，先复制存档码保存好，到新设备粘贴导入即可。'
            : undefined,
          fullscreen: this.platform.kind === 'desktop' ? this.platform.isFullscreen() : undefined,
          shake: this.save.settings.shake,
          damageNumbers: this.save.settings.damageNumbers,
          flashes: this.save.settings.flashes,
          showFps: this.save.settings.showFps,
          gamepadEnabled: this.save.settings.gamepad,
          gamepadName: this.padName,
          bindings: this.bindings(),
          listening: this.bindListening,
          bindMessage: this.bindMessage,
          canExportFile: this.platform.kind === 'web' || this.platform.kind === 'desktop',
          errorReport: formatErrorReport(errors, {
            platform: this.platform.kind,
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
          }),
          errorCount: errors.length,
        },
        {
          onTab: (tab) => {
            this.settingsTab = tab;
            this.bindListening = null;
            this.bindMessage = null;
            render();
          },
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
            setSettings({ haptics });
            if (haptics) this.vibrate(30);
            render();
          },
          onToggleFullscreen:
            this.platform.kind === 'desktop' ? () => this.toggleFullscreen() : undefined,
          onShake: (v) => {
            setSettings({ shake: v });
            render();
          },
          onDamageNumbers: (m) => {
            setSettings({ damageNumbers: m });
            render();
          },
          onToggleFlashes: () => {
            setSettings({ flashes: !this.save.settings.flashes });
            render();
          },
          onToggleFps: () => {
            setSettings({ showFps: !this.save.settings.showFps });
            render();
          },
          onToggleGamepad: () => {
            setSettings({ gamepad: !this.save.settings.gamepad });
            render();
          },
          onListen: (action, slot) => {
            this.bindListening = { action, slot };
            this.bindMessage = null;
            render();
          },
          onCaptureKey: (code) => {
            const target = this.bindListening;
            if (!target) return;
            applyBindResult(rebindKey(this.bindings(), target.action, target.slot, code));
          },
          onUnbindListening: () => {
            const target = this.bindListening;
            if (!target) return;
            if (target.slot >= this.bindings()[target.action].length) {
              this.bindListening = null;
              render();
              return;
            }
            applyBindResult(unbindKey(this.bindings(), target.action, target.slot));
          },
          onCancelListen: () => {
            this.bindListening = null;
            render();
          },
          onResetBindings: () => {
            this.bindListening = null;
            this.bindMessage = '已恢复默认按键';
            setSettings({ keyBindings: createDefaultBindings() });
            render();
          },
          onExportSave: () => exportSaveCode(this.save),
          onExportFile: () => this.downloadSaveFile(),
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
            this.applyComfortSettings();
            this.audio.setVolumes(this.save.bgmVolume, this.save.sfxVolume);
            this.showToast('存档导入成功', 'epic');
            close();
            this.rerenderCurrentUi();
          },
          onClearErrors: () => {
            clearErrors(getStorageForDiagnostics());
            render();
          },
          onClose: close,
        },
      );
    };
    render();
  }

  /** Saves the transfer code as a .txt file (web download / desktop save dialog). */
  private downloadSaveFile(): void {
    try {
      const code = exportSaveCode(this.save);
      const d = new Date();
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
      const blob = new Blob([`${code}\n`], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `深渊契约存档-${stamp}.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      this.showToast('存档文件已生成，请留意下载提示', 'info');
    } catch {
      this.showToast('无法保存文件，请改用「生成存档码」并复制', 'warn');
    }
  }

  private openHistory(onClose: () => void): void {
    mountHistoryModal(
      this.modalLayer,
      { history: this.save.history, stats: this.save.stats },
      { onClose },
    );
  }

  /** Applies shake / damage numbers / flashes / fps / controller settings. */
  private applyComfortSettings(): void {
    const st = this.save.settings;
    setDisplayOptions({ shake: st.shake, damageNumbers: st.damageNumbers, flashes: st.flashes });
    this.fpsEl?.classList.toggle('ui-hidden', !st.showFps);
    this.gamepad.enabled = st.gamepad;
    if (!st.gamepad) {
      this.padInput = { left: false, right: false, up: false, down: false, jump: false, attack: false, dash: false };
      clearFocus();
    }
    this.refreshControlPrompts();
  }

  private updateFpsCounter(dt: number): void {
    if (!this.fpsEl || !this.save.settings.showFps) return;
    this.fpsFrames += 1;
    this.fpsTime += dt;
    if (this.fpsTime >= 0.5) {
      this.fpsEl.textContent = `${Math.round(this.fpsFrames / this.fpsTime)} FPS${renderQuality.low ? ' · 流畅' : ''}`;
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }
  }

  // --------------------------------------------------------------------------
  // Controller
  // --------------------------------------------------------------------------

  private installGamepadEvents(): void {
    window.addEventListener('gamepadconnected', (e) => {
      const pad = (e as GamepadEvent).gamepad;
      if (!this.save.settings.gamepad || !pad) return;
      this.showToast(`已连接手柄：${pad.id.replace(/\s*\(.*$/, '').slice(0, 40) || '标准手柄'}`, 'info');
    });
    window.addEventListener('gamepaddisconnected', () => {
      this.padInput = { left: false, right: false, up: false, down: false, jump: false, attack: false, dash: false };
      if (this.padName) this.showToast('手柄已断开', 'info');
      this.padName = null;
      if (this.lastDevice === 'pad') {
        this.lastDevice = 'keyboard';
        this.refreshControlPrompts();
      }
      // Losing the controller mid-fight pauses, like a phone going to the background.
      if (this.scene === 'combat' && this.world && !this.paused) this.openPauseMenu();
    });
  }

  private readPads(): ReadonlyArray<RawPad | null> {
    const nav = navigator as Navigator & { getGamepads?: () => ReadonlyArray<Gamepad | null> };
    if (!nav.getGamepads) return [];
    try {
      return nav.getGamepads() as unknown as ReadonlyArray<RawPad | null>;
    } catch {
      return [];
    }
  }

  private pollGamepad(dt: number): void {
    if (!this.save.settings.gamepad) return;
    const frame = this.gamepad.poll(this.readPads(), dt);
    if (!frame.active) {
      if (this.padName && !frame.id) this.padName = null;
      return;
    }
    this.padName = frame.id.replace(/\s*\(.*$/, '').slice(0, 40) || '标准手柄';
    if (frame.justPressed.length && this.lastDevice !== 'pad') {
      this.lastDevice = 'pad';
      this.audio.unlock();
      this.refreshControlPrompts();
    }
    const modal = this.topModal();
    const inLiveCombat = this.scene === 'combat' && this.world && !this.paused && !modal;
    if (inLiveCombat) {
      clearFocus();
      this.padInput = padCombatInput(frame.state, this.gamepad.suppressedButtons);
      for (const b of frame.justPressed) {
        const act = padCombatAction(b);
        if (!act || !this.world) continue;
        if (act.kind === 'skill') this.world.triggerSkill(act.index);
        else if (act.kind === 'potion') this.world.usePotion(act.which);
        else if (act.kind === 'pause') {
          this.gamepad.suppress('start');
          this.openPauseMenu();
        }
      }
      return;
    }
    this.padInput = { left: false, right: false, up: false, down: false, jump: false, attack: false, dash: false };
    this.handlePadMenu(frame, modal);
  }

  /** The dialog on top, if any (pause, settings, boon draft, …). */
  private topModal(): HTMLElement | null {
    const all = this.stageShell.querySelectorAll<HTMLElement>('.modal-overlay');
    return all.length ? all[all.length - 1] : null;
  }

  private handlePadMenu(frame: PadFrame, modal: HTMLElement | null): void {
    // Settings is waiting for a keyboard key: the pad only cancels.
    const root: ParentNode | null = modal ?? (this.scene === 'combat' ? null : this.uiLayer);
    if (!root) return;
    if (frame.nav) moveFocus(root, frame.nav);
    for (const b of frame.justPressed) {
      if (b === 'a') {
        this.gamepad.suppress('a');
        activateFocus(root);
      } else if (b === 'b') {
        this.gamepad.suppress('b');
        clearFocus();
        this.handleBack();
      } else if (b === 'start') {
        this.gamepad.suppress('start');
        if (this.scene === 'combat' && this.paused) this.resumeFromPause();
        else if (this.scene === 'combat') this.handleBack();
      } else if (b === 'lb' || b === 'rb') {
        // Bumpers flip through the hub / settings tabs.
        this.cycleTabs(root, b === 'rb' ? 1 : -1);
      }
    }
  }

  private cycleTabs(root: ParentNode, dir: 1 | -1): void {
    const tabs = Array.from(root.querySelectorAll<HTMLElement>('[data-hub-tab], [data-settings-tab]'));
    if (tabs.length < 2) return;
    const cur = tabs.findIndex((t) => t.classList.contains('active'));
    const next = tabs[(cur + dir + tabs.length) % tabs.length];
    next?.click();
  }

  /** Key / button prompts in the HUD and tutorial follow the bindings and the last device. */
  private refreshControlPrompts(): void {
    const b = this.bindings();
    const pad = this.lastDevice === 'pad';
    this.hud?.setControlLabels(
      pad
        ? { skills: ['Y', 'LB', 'RB', 'LT', 'RT'], hp: 'Back', mp: 'R3', hint: PAD_HINT }
        : {
            skills: (['skill1', 'skill2', 'skill3', 'skill4', 'skill5'] as const).map((a) => bindingLabel(b, a)),
            hp: bindingLabel(b, 'potionHp', 1),
            mp: bindingLabel(b, 'potionMp', 1),
            hint: keyboardHint(b),
          },
    );
    this.tutorial?.setPrompts(this.tutorialPrompts());
  }

  private tutorialPrompts(): Record<'move' | 'attack' | 'skill' | 'evade', string> {
    if (this.lastDevice === 'pad') {
      return {
        move: '用左摇杆或十字键移动角色',
        attack: '按 X 普攻，连按打出连段',
        skill: '按 Y / LB / RB / LT 释放技能',
        evade: '按 B 闪避，闪避中无敌',
      };
    }
    const b = this.bindings();
    const moveKeys = (['up', 'left', 'down', 'right'] as const).map((a) => keyLabel(b[a].find((c) => /^Key[A-Z]$/.test(c)) ?? b[a][0])).join('');
    return {
      move: `用 ${moveKeys} 或方向键移动角色`,
      attack: `按 ${bindingLabel(b, 'attack', 1)} 或鼠标左键普攻，连按打出连段`,
      skill: `按 ${(['skill1', 'skill2', 'skill3', 'skill4'] as const).map((a) => bindingLabel(b, a, 1)).join(' / ')} 释放技能`,
      evade: `按 ${bindingLabel(b, 'dash', 1)} 或鼠标右键闪避，闪避中无敌`,
    };
  }

  // --------------------------------------------------------------------------
  // Error guard
  // --------------------------------------------------------------------------

  private installErrorHandlers(): void {
    window.addEventListener('error', (e) => {
      // Resource load failures (images, audio) arrive without an Error; the asset loader handles them.
      if (!(e instanceof ErrorEvent) || (!e.error && !e.message)) return;
      this.noteError(e.error ?? e.message, 'window');
    });
    window.addEventListener('unhandledrejection', (e) => {
      this.noteError(e.reason, 'promise');
    });
  }

  private noteError(err: unknown, source: string): void {
    const entry = recordError(getStorageForDiagnostics(), err, { source, scene: this.scene });
    if (!entry) return;
    void this.services.diagnostics.report(entry).catch(() => undefined);
    if (!this.errorToastShown) {
      this.errorToastShown = true;
      this.showToast('游戏遇到一个错误，已记录在「设置 → 反馈」里，可复制发给客服', 'warn');
    }
  }

  private handleLoopError(err: unknown): void {
    this.noteError(err, 'game-loop');
    this.loopErrors += 1;
    if (this.scene === 'combat' && this.world && this.run && !this.crashShown) {
      // Stop simulating and let the player choose, instead of freezing or spamming errors.
      this.crashShown = true;
      this.paused = true;
      this.resetAllInputs();
      const canRetry = this.loopErrors < 3;
      mountConfirmModal(this.modalLayer, {
        title: '战斗出现异常',
        body: canRetry
          ? '游戏刚才出了一个错误，已自动暂停。可以试着继续；如果再出错，回到标题后可从本局上一个房间继续探索。'
          : '错误反复出现。回到标题后可以从本局上一个房间继续探索，进度不会丢。',
        confirmLabel: canRetry ? '继续战斗' : '回到标题',
        cancelLabel: canRetry ? '回到标题' : '关闭',
        onConfirm: () => {
          this.crashShown = false;
          if (canRetry) this.resumeFromPause();
          else this.recoverToTitle();
        },
        onCancel: () => {
          this.crashShown = false;
          this.recoverToTitle();
        },
      });
    }
  }

  /** Leaves a broken fight without settling the run; the snapshot from the last room stays resumable. */
  private recoverToTitle(): void {
    this.run = null;
    this.loopErrors = 0;
    this.enterTitle();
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
    });
  }

  // --------------------------------------------------------------------------
  // Store, wardrobe, rewarded perks
  // --------------------------------------------------------------------------

  /** Rewarded perks exist only when an ad network is live; supporters skip the ad. */
  private rewardedMode(): 'none' | 'ad' | 'free' {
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
    return {
      save: this.save,
      wardrobeClass: this.wardrobeClass,
      redeemEnabled: this.services.redeem.isEnabled(),
      redeemBusy: this.redeemBusy,
      redeemMessage: this.redeemMessage,
      // App Store rules do not allow linking out to buy digital items from an iOS app, so the
      // iOS build keeps code redemption but hides the "buy codes" link.
      storeUrl: this.platform.kind === 'ios' ? '' : monetizationConfig.storeUrl,
      onlineChannels: getOnlinePaymentProviders().map((p) => ({ channel: p.channel, label: p.label })),
      daily: this.buildDailySupplyView(),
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
    this.save = evaluateAchievements(this.save).save;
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

  private enterTitle(): void {
    this.scene = 'title';
    this.paused = false;
    this.world = null;
    this.hud = null;
    this.destroyCombatUi();
    this.modalLayer.innerHTML = '';
    this.syncViewportMode();
    this.audio.playBgm('title');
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
          this.renderTitle();
        }),
        onOpenHistory: () => this.openHistory(() => {
          this.modalLayer.innerHTML = '';
        }),
        onResumeRun: pending
          ? () => {
              this.audio.unlock();
              this.resumePendingRun();
            }
          : undefined,
        onExit: this.platform.canExit ? () => this.confirmExit() : undefined,
      },
      resumeLabel,
      keyboardHint(this.bindings()),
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
        this.commitRunToSave(false, 'abandon');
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
    this.hud = null;
    this.run = null;
    this.destroyCombatUi();
    this.modalLayer.innerHTML = '';
    this.syncViewportMode();
    this.audio.playBgm('title');
    this.renderHub();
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
      },
      {
        onSelectTab: (tab) => {
          this.hubTab = tab;
          this.lastForgeOutcome = null;
          this.renderHub();
        },
        onSelectClass: (classId) => {
          this.save = autoEquipUsableWeapon({ ...this.save, selectedClass: classId }, classId);
          this.wardrobeClass = classId;
          this.persist();
          this.renderHub();
        },
        onSelectDifficulty: (diffId) => {
          this.save = { ...this.save, selectedDifficulty: diffId };
          this.persist();
          this.renderHub();
        },
        onToggleDaily: () => {
          this.isDailySelected = !this.isDailySelected;
          if (this.isDailySelected) this.isWeeklySelected = false;
          this.renderHub();
        },
        onStartRun: () => {
          this.audio.unlock();
          this.confirmDiscardPendingRun(() => this.startNewRun());
        },
        onStartChallenge: (kind) => {
          this.audio.unlock();
          this.startChallenge(kind);
        },
        onSelectForgeItem: (uid) => {
          this.selectedForgeUid = uid;
          this.lastForgeOutcome = null;
          this.renderHub();
        },
        onAttemptForge: (uid) => {
          const talentBonuses = computeTalentBonuses(this.save.talents);
          const res = attemptForge({
            itemUid: uid,
            save: this.save,
            talentDiscountPct: talentBonuses.forgeDiscountPct,
          });
          if (!res.ok) {
            this.showToast(res.error ?? '无法强化', 'warn');
            return;
          }
          this.save = evaluateAchievements(res.save).save;
          this.lastForgeOutcome = res.outcome;
          this.selectedForgeUid = res.outcome.item.uid;
          this.persist();
          this.audio.playSfx(res.outcome.success ? 'epic_fanfare' : 'forge_hammer');
          this.renderHub();
        },
        onEquipItem: (uid) => {
          const item = this.save.inventory.find((it) => it.uid === uid);
          if (item && !isItemUsableByClass(item, this.save.selectedClass)) {
            this.showToast('这件装备是其他职业专用的', 'warn');
            return;
          }
          this.save = equipItem(this.save, uid);
          this.persist();
          this.showToast('装备已穿戴', 'info');
          this.renderHub();
        },
        onSalvageItem: (uid) => {
          const res = salvageItem(this.save, uid);
          if (!res.ok) {
            this.showToast(res.error ?? '无法分解', 'warn');
            return;
          }
          this.save = res.save;
          if (this.selectedForgeUid === uid) this.selectedForgeUid = null;
          this.persist();
          this.showToast(`已分解，获得 +${res.soulsGained} 深渊之魂`, 'boon');
          this.renderHub();
        },
        onSelectTalent: (nodeId) => {
          this.selectedTalentId = nodeId;
          this.renderHub();
        },
        onUpgradeTalent: (nodeId) => {
          const res = upgradeTalent(this.save, nodeId);
          if (!res.ok) {
            this.showToast(res.error ?? '升级失败', 'warn');
            return;
          }
          this.save = res.save;
          this.persist();
          this.audio.playSfx('boon_pick');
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
        onToggleAudio: this.toggleAudioMode,
        onBackToTitle: () => this.enterTitle(),
        onOpenSettings: () => this.openSettings(() => {
          this.modalLayer.innerHTML = '';
          this.renderHub();
        }),
        onOpenHistory: () => this.openHistory(() => {
          this.modalLayer.innerHTML = '';
        }),
        store: {
          onRedeem: (code) => void this.handleRedeem(code),
          onBuyOnline: (pid, ch) => void this.handleBuyOnline(pid, ch),
          onEquipCosmetic: (kind, id) => {
            this.save = equipCosmetic(this.save, kind, id, this.wardrobeClass);
            this.persist();
            this.renderHub();
          },
          onWardrobeClass: (cid) => {
            this.wardrobeClass = cid;
            this.renderHub();
          },
          onClaimDaily: (double) => void this.claimDailySupply(double),
        },
        abyss: {
          onToggleCovenant: (id) => {
            const sel = this.save.covenant.selected;
            const next = sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id];
            this.save = { ...this.save, covenant: { ...this.save.covenant, selected: next } };
            this.persist();
            this.renderHub();
          },
          onClearCovenants: () => {
            this.save = { ...this.save, covenant: { ...this.save.covenant, selected: [] } };
            this.persist();
            this.renderHub();
          },
          onToggleWeekly: () => {
            this.isWeeklySelected = !this.isWeeklySelected;
            if (this.isWeeklySelected) this.isDailySelected = false;
            this.renderHub();
          },
          onUpgradeCamp: (id) => {
            const res = upgradeCampFacility(this.save, id);
            if (!res.ok) {
              this.showToast(res.error ?? '无法升级', 'warn');
              return;
            }
            this.save = res.save;
            this.persist();
            this.audio.playSfx('forge_hammer');
            this.showToast('营地设施升级完成', 'epic');
            this.renderHub();
          },
          onSelectCodexCategory: (cat) => {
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

  private activeEquipped() {
    return getActiveEquippedItems(this.save, this.run?.classId ?? this.save.selectedClass);
  }

  private computeCurrentMods(): BoonCombatMods {
    const equipped = this.activeEquipped();
    const mods = aggregateBoonMods({
      boonIds: this.run?.boonIds ?? [],
      duoIds: this.run?.duoIds ?? [],
      equippedItems: equipped,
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
    // Equipment crit rate / crit damage already reach combat through aggregateBoonMods
    // (critRateBonus / critDmgBonus); adding them here as well counted them twice.
    return {
      flatAtk: eq.flatAtk + tal.atk,
      flatHp: eq.flatHp + tal.hp,
      flatMp: eq.flatMp + tal.mp,
      critRate: tal.critRate,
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
    this.hud = null;
    this.destroyCombatUi();
    this.modalLayer.innerHTML = '';
    this.syncViewportMode();
    this.audio.playBgm('title');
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
        equippedItems: equipped,
        mods,
        audioMode: this.audio.getMode(),
        covenantNames: (this.run.covenants ?? []).map((id) => COVENANTS[id].name),
        covenantHeat: this.runCovenantEffect().heat,
        shardsEarned: this.run.shardsEarned ?? 0,
      },
      {
        onSelectNode: (nodeId) => this.handleSelectMapNode(nodeId),
        onToggleAudio: this.toggleAudioMode,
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
      hpRatio: this.run.hpRatio,
      potions: { ...this.run.potions },
      potionMax: this.run.potionMax,
      shopDiscount: computeCampBonuses(this.save.camp).shopDiscount,
      noRevive: this.runCovenantEffect().noRevive,
    };
  }

  private openEvent(nodeId: string): void {
    const ctx = this.eventContext();
    if (!this.run || !ctx) return;
    this.scene = 'shop';
    this.syncViewportMode();
    const eventId = pickEvent(this.run.map.seed, nodeId);
    mountEventModal(this.modalLayer, {
      view: describeEvent(eventId, ctx),
      onChoose: (optionId) => {
        const c = this.eventContext();
        if (!this.run || !c) return;
        const out = resolveEvent(eventId, optionId, c, this.run.map.seed, nodeId);
        if (!out) return;
        this.run = applyEventOutcome(this.run, out);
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
          this.showToast(`获得遗物：${item.name}`, 'epic');
        }
        if (out.followUp === 'boon_draft') {
          // Not saved until the draft is picked: a reload re-opens this event, and
          // the seeded roll gives the same result, so nothing is lost or re-rolled.
          this.openBoonDraft('event');
        } else {
          this.enterMap();
        }
      },
    });
  }

  private renderShopModal(): void {
    if (!this.run) return;
    mountGoblinShopModal(this.modalLayer, {
      gold: this.run.gold,
      listings: this.shopListings,
      onBuy: (listingId) => {
        if (!this.run) return;
        const item = this.shopListings.find((l) => l.id === listingId);
        if (!item || item.purchased || this.run.gold < item.goldCost) return;

        this.run.gold -= item.goldCost;
        item.purchased = true;

        if (item.kind === 'equipment' && item.item) {
          this.run.itemsLooted.push(item.item);
          this.showToast(`购入装备：${item.item.name}`, 'epic');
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
  }): void {
    if (!this.run) return;
    this.scene = 'combat';
    this.paused = false;
    this.accumSec = 0;
    this.destroyCombatUi();
    this.modalLayer.innerHTML = '';
    this.syncPlayerLook(this.run.classId);

    const mods = this.computeCurrentMods();
    const bonuses = this.computeBuildBonuses();
    const elementCounts = countElementTags(this.run.boonIds);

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
      modifier: this.run.challenge ? undefined : this.currentRoomModifier(),
      mods,
      playerBonuses: bonuses,
      initialHpRatio: this.run.hpRatio,
      initialMpRatio: this.run.mpRatio,
      initialAwakening: this.run.awakeningCharge,
      initialPotions: { ...this.run.potions },
      boonIds: this.run.boonIds,
      duoIds: this.run.duoIds,
      elementCounts,
      audio: this.audio,
      callbacks: {
        onRoomCleared: (payload) => this.handleRoomCleared(payload, false),
        onBossCleared: (payload) => this.handleRoomCleared(payload, true),
        onGameOver: (reason) => this.handleGameOver(reason),
        onToast: (msg, tone) => this.showToast(msg, tone),
        onAwakeningCutIn: (_cls, moveName) => {
          this.hud?.triggerCutIn(moveName);
        },
        onPlayerHurt: (heavy) => this.vibrate(heavy ? 40 : 18),
      },
    });
    this.tutorial = this.save.tutorial.combatDone || this.run.challenge
      ? null
      : new TutorialTracker(this.touchLayoutActive(), this.tutorialPrompts());

    const classDef = getClassDef(this.run.classId);
    this.hud = new CombatHudView(this.uiLayer, classDef, {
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
    });

    this.refreshControlPrompts();

    this.touchControls = new TouchControlsView(this.touchDeck, classDef, {
      onTouchInputChange: (next) => {
        this.touchInput = { ...next };
      },
      onSkillTrigger: (slotIdx) => {
        this.audio.unlock();
        this.world?.triggerSkill(slotIdx);
      },
      onUsePotion: (kind) => {
        this.audio.unlock();
        this.world?.usePotion(kind);
      },
      onToggleFullscreen: this.toggleFullscreen,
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
      if (cov && cov.bonusDropChance > 0 && Math.random() < cov.bonusDropChance) {
        const bonus = generateEquipmentDrop({ act: payload.act, classId: this.run.classId });
        this.run.itemsLooted.push(bonus);
        this.showToast(`契约馈赠：额外获得 ${bonus.name}`, 'epic');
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
      if (payload.pillarCleared) this.run.pillarsCleared += 1;
      this.run.treasureGoblinsKilled += this.world.enemies.filter(
        (e) => e.isTreasure && e.hp <= 0,
      ).length;
    }
  }

  private handleRoomCleared(payload: CombatRoomClearPayload, isBoss: boolean): void {
    if (!this.run) return;
    this.syncRunFromWorld(payload);
    if (isBoss) this.vibrate([30, 40, 60]);

    if (this.run.challenge) {
      if (isBoss) this.run.bossesKilled += 1;
      this.handleChallengeStageCleared();
      return;
    }

    if (this.world?.roomMode === 'endless_abyss') {
      // Endless floors have no star-map node to return to: pick a boon, then the
      // extract / descend decision again. (Previously this returned to an empty map.)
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
      this.openExtractDecision();
    } else {
      this.run.map = markNodeCleared(this.run.map);
      this.openBoonDraft('combat');
    }
  }

  // --------------------------------------------------------------------------
  // Boon Draft, Extract Decision, Victory Cards & Game Over
  // --------------------------------------------------------------------------

  private openBoonDraft(origin: BoonOrigin, excludeIds: string[] = []): void {
    if (!this.run) return;
    this.scene = 'boon_draft';
    this.resetAllInputs();
    this.syncViewportMode();
    this.boonOrigin = origin;
    const tal = computeTalentBonuses(this.save.talents);
    this.draftOptions = rollBoonDraft({
      ownedBoonIds: this.run.boonIds,
      ownedDuoIds: this.run.duoIds,
      count: 3,
      rarityBonus: tal.boonRarityBonus,
      excludeIds,
    });
    this.renderBoonDraft();
  }

  private renderBoonDraft(): void {
    if (!this.run) return;
    if (this.draftOptions.length === 0) {
      this.afterBoonDraft();
      return;
    }

    mountBoonDraftModal(this.modalLayer, {
      options: this.draftOptions,
      rerollsLeft: this.run.rerollsLeft,
      ownedBoonIds: this.run.boonIds,
      ownedDuoIds: this.run.duoIds,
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
    if (this.boonOrigin === 'endless') this.openExtractDecision();
    else if (this.boonOrigin === 'challenge') this.startChallengeStage();
    else this.enterMap();
  }

  // --------------------------------------------------------------------------
  // Challenge modes (Boss Rush / Time Trial)
  // --------------------------------------------------------------------------

  private currentDailyModifier() {
    return getDailyModifier(this.run?.map.dailyDate ?? getDailyDateString());
  }

  private startChallenge(kind: ChallengeKind): void {
    this.confirmDiscardPendingRun(() => {
      clearRunSnapshot();
      const talents = computeTalentBonuses(this.save.talents);
      const potionMax = 3 + talents.potionMaxBonus;
      this.save = {
        ...this.save,
        stats: { ...this.save.stats, runsStarted: this.save.stats.runsStarted + 1 },
      };
      this.persist();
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
    this.startCombatRoom({
      roomMode: plan.roomMode,
      act: plan.act,
      layer: plan.layer,
      bgKey: plan.bgKey,
      seed: plan.seed,
      bossPair: plan.bossPair,
    });
    this.showToast(`${def.name} · 第 ${ch.stage + 1}/${ch.stages} 关`, 'epic');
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
    this.scene = 'victory_cards';
    this.resetAllInputs();
    this.syncViewportMode();
    this.commitRunToSave(true);
    const applied = applyChallengeResult(this.save, kind, classId, seconds, getDailyDateString());
    void this.services.leaderboard
      .submit({ kind, classId }, { value: seconds, classId, date: getDailyDateString() })
      .catch(() => undefined);
    this.save = evaluateAchievements(applied.save).save;
    this.persist();
    this.audio.playSfx('epic_fanfare');
    mountChallengeResultModal(this.modalLayer, {
      result: applied.result,
      def: CHALLENGES[kind],
      className: getClassDef(classId).name,
      onDone: () => this.enterHub(),
      onRetry: () => this.startChallenge(kind),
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
    if (!this.touchLayoutActive()) return;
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
          this.showToast(
            `撕裂无尽深渊第 ${this.run.endlessDepth} 层 · 收益倍率 ×${nextMult.toFixed(1)}`,
            'epic',
          );
          this.startCombatRoom({
            roomMode: 'endless_abyss',
            act: 3,
            layer: LAYERS_PER_ACT - 1,
            endlessDepth: this.run.endlessDepth,
            bgKey: 'bg-abyss',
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

  private renderVictoryCards(): void {
    if (!this.run) return;
    mountVictoryCardsModal(this.modalLayer, {
      cards: this.victoryCards,
      flipsRemaining: this.victoryFlipsLeft,
      summaryText: `累计金币 +${this.run.gold} · 深渊结晶 +${this.run.crystalsEarned} · 装备 ${this.run.itemsLooted.length} 件`,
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
    });
  }

  private handleGameOver(reason: string): void {
    if (!this.run) return;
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

    mountGameOverModal(this.modalLayer, {
      reason: this.gameOverReason,
      reviveCoins: this.run.reviveCoins,
      goldRetained,
      crystalsRetained,
      itemsLostCount: this.run.itemsLooted.length,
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

  private commitRunToSave(cleared: boolean, outcome?: RunResult): void {
    if (!this.run) return;
    const result: RunResult = outcome ?? (cleared ? (this.run.endlessDepth > 0 ? 'extract' : 'clear') : 'fail');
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
    next = appendRunRecord(next, buildRunRecord(run, { result, heat }));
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

    const evalRes = evaluateAchievements(next);
    this.save = evalRes.save;
    this.persist();
    clearRunSnapshot();
    this.run = null;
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
      this.audio.unlock();
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (
        this.platform.canToggleFullscreen &&
        this.platform.kind === 'desktop' &&
        (e.code === 'F11' || (e.code === 'Enter' && e.altKey))
      ) {
        e.preventDefault();
        if (!e.repeat) this.toggleFullscreen();
        return;
      }
      const isPauseKey = e.code === 'Escape' || actionForCode(this.bindings(), e.code) === 'pause';
      if (isPauseKey) {
        if (this.scene === 'combat' && this.world) {
          if (this.paused) {
            // Esc inside a sub-dialog of the pause menu (settings, abandon confirm) backs out of it first.
            const target = findBackTarget(this.modalLayer);
            if (target && target.id !== 'pause-resume') target.click();
            else this.resumeFromPause();
          } else this.openPauseMenu();
        } else if (e.code === 'Escape') {
          const modal = this.stageShell.querySelector('.modal-overlay');
          const target = modal ? findBackTarget(this.stageShell) : null;
          target?.click();
        }
        return;
      }
      if (this.paused) return;

      if (this.scene === 'boon_draft') {
        if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
          const idx = Number(e.code.replace('Digit', '')) - 1;
          const opt = this.draftOptions[idx];
          if (opt) this.pickBoonOption(opt);
        }
        return;
      }

      this.lastDevice = 'keyboard';
      this.setKeyInput(e.code, true);

      if (this.scene === 'combat' && this.world) {
        const action = actionForCode(this.bindings(), e.code);
        if (action === 'skill1') this.world.triggerSkill(0);
        else if (action === 'skill2') this.world.triggerSkill(1);
        else if (action === 'skill3') this.world.triggerSkill(2);
        else if (action === 'skill4') this.world.triggerSkill(3);
        else if (action === 'skill5') this.world.triggerSkill(4);
        else if (action === 'potionHp') this.world.usePotion('hp');
        else if (action === 'potionMp') this.world.usePotion('mp');
        // Keep the page from scrolling or clicking a focused button with game keys.
        if (action && (e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.setKeyInput(e.code, false);
    });

    this.bindMouseCombat();
  }

  /**
   * Keyboard + mouse play on desktop: left button attacks (hold for combos), right button
   * dodges. Only in combat with the keyboard layout, never when the click lands on a HUD button.
   */
  private bindMouseCombat(): void {
    const viewport = this.appRoot.querySelector<HTMLElement>('.stage-viewport');
    if (!viewport) return;
    const mouseActive = (e: MouseEvent): boolean => {
      if (this.scene !== 'combat' || !this.world || this.paused) return false;
      if (this.touchLayoutActive()) return false;
      const t = e.target as HTMLElement | null;
      if (t?.closest('button, a, input, select, textarea, [role="button"], .modal-overlay')) return false;
      return true;
    };
    // Mouse events (not pointer events) so each button reports its own press and release.
    viewport.addEventListener('mousedown', (e) => {
      if (!mouseActive(e)) return;
      if (e.button === 0) this.keyInput.attack = true;
      else if (e.button === 2) this.keyInput.dash = true;
      else return;
      e.preventDefault();
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.keyInput.attack = false;
      else if (e.button === 2) this.keyInput.dash = false;
    });
    viewport.addEventListener('contextmenu', (e) => {
      if (this.scene === 'combat') e.preventDefault();
    });
  }

  private bindings(): KeyBindings {
    return this.save.settings.keyBindings as KeyBindings;
  }

  private setKeyInput(code: string, down: boolean): void {
    const action = actionForCode(this.bindings(), code);
    if (
      action === 'left' ||
      action === 'right' ||
      action === 'up' ||
      action === 'down' ||
      action === 'attack' ||
      action === 'jump' ||
      action === 'dash'
    ) {
      this.keyInput[action] = down;
    }
  }

  private installDebugBridge(): void {
    const self = this;
    const bridge = Object.freeze({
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
    });
    Object.defineProperty(window, '__ABYSS_DEBUG__', {
      value: bridge,
      writable: false,
      configurable: true,
    });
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

  // In the apps, saves are mirrored to native app storage and restored from it before the
  // first loadSave() (which runs when AbyssApp is constructed).
  const durable = platform.createDurableStore();
  if (durable) {
    const mirrored = new MirroredStorage(getLocalStorageOrMemory(), durable);
    try {
      await withTimeout(mirrored.hydrate(getPersistentKeys()), 4000);
    } catch {
      /* keep going with whatever the local copy has */
    }
    setStorageBackend(mirrored);
  }

  const app = new AbyssApp(root, platform);
  try {
    await withTimeout(platform.init(app.platformHooks()), 3000);
  } catch {
    /* native extras are optional; the game runs without them */
  }
  await app.start();
}

const root = document.getElementById('app');
if (root) void boot(root);
