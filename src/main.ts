import './styles.css';
import type {
  BoonCombatMods,
  ClassId,
  CombatRoomClearPayload,
  DifficultyId,
  EquipmentItem,
  ForgeOutcome,
  GameSnapshot,
  InputState,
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
  applyRunResultsToSave,
  equipItem,
  loadSave,
  saveGame,
  getEquippedItems,
  upgradeTalent,
} from './systems/meta-save.ts';
import {
  claimAchievementReward,
  claimAllAchievements,
  evaluateAchievements,
} from './systems/achievements.ts';
import { AudioEngine } from './engine/audio.ts';
import { CombatWorld, type PlayerBuildBonuses } from './engine/world.ts';
import { assets } from './render/assets.ts';
import { renderCombatWorld } from './render/renderer.ts';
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

interface ActiveRunState {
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
  private scene: SceneId = 'title';
  private hubTab: HubTabId = 'expedition';
  private isDailySelected = false;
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
  private boonOrigin: 'combat' | 'altar' = 'combat';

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
  private lastFrameMs = 0;
  private accumSec = 0;

  constructor(root: HTMLElement) {
    this.appRoot = root;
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
  }

  private getEffectiveInput(): InputState {
    return {
      left: this.keyInput.left || this.touchInput.left,
      right: this.keyInput.right || this.touchInput.right,
      up: this.keyInput.up || this.touchInput.up,
      down: this.keyInput.down || this.touchInput.down,
      jump: this.keyInput.jump || this.touchInput.jump,
      attack: this.keyInput.attack || this.touchInput.attack,
      dash: this.keyInput.dash || this.touchInput.dash,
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
    this.touchControls?.resetInput();
  }

  private syncViewportMode(): void {
    if (!this.stageShell) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const useTouch = detectTouchLayout();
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
    await Promise.all([
      assets.loadAll('assets/manifest.json').catch(() => undefined),
      this.audio.init('./assets/audio/manifest.json').catch(() => undefined),
    ]);
    this.enterTitle();
    this.lastFrameMs = performance.now();
    requestAnimationFrame(this.loop);
  }

  private loop = (nowMs: number): void => {
    const dt = Math.min(0.1, Math.max(0, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;

    this.audio.update(dt);

    if (this.scene === 'combat' && this.world) {
      this.accumSec += dt;
      const effectiveInput = this.getEffectiveInput();
      while (this.accumSec >= FIXED_DT) {
        this.world.step(FIXED_DT, effectiveInput);
        this.accumSec -= FIXED_DT;
      }
      renderCombatWorld(this.ctx, this.world);
      const snap = this.world.getSnapshot('combat');
      this.hud?.update(snap);
      this.touchControls?.update(snap);
    } else if (this.world && (this.scene === 'boon_draft' || this.scene === 'extract_decision' || this.scene === 'gameover')) {
      renderCombatWorld(this.ctx, this.world);
    }

    requestAnimationFrame(this.loop);
  };

  // --------------------------------------------------------------------------
  // Audio & Toast Helpers
  // --------------------------------------------------------------------------

  private toggleAudioMode = (): void => {
    this.audio.unlock();
    const next = this.audio.getMode() === 'flow' ? 'synth' : 'flow';
    this.audio.setMode(next);
    this.save = { ...this.save, audioMode: next };
    saveGame(this.save);
    this.showToast(
      next === 'flow' ? '已切换至 Google Flow Music 实录原声' : '已切换至 Web Audio 复古合成音轨',
      'info',
    );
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
    this.world = null;
    this.hud = null;
    this.destroyCombatUi();
    this.modalLayer.innerHTML = '';
    this.syncViewportMode();
    this.audio.playBgm('title');
    this.renderTitle();
  }

  private renderTitle(): void {
    mountTitleScreen(this.uiLayer, this.save, {
      onEnterHub: () => {
        this.audio.unlock();
        this.enterHub();
      },
      onQuickDaily: () => {
        this.audio.unlock();
        this.isDailySelected = true;
        this.startNewRun();
      },
      onToggleAudio: this.toggleAudioMode,
    });
  }

  private enterHub(): void {
    this.scene = 'hub';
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
        selectedForgeUid: this.selectedForgeUid,
        lastForgeOutcome: this.lastForgeOutcome,
        selectedTalentId: this.selectedTalentId,
      },
      {
        onSelectTab: (tab) => {
          this.hubTab = tab;
          this.lastForgeOutcome = null;
          this.renderHub();
        },
        onSelectClass: (classId) => {
          this.save = { ...this.save, selectedClass: classId };
          saveGame(this.save);
          this.renderHub();
        },
        onSelectDifficulty: (diffId) => {
          this.save = { ...this.save, selectedDifficulty: diffId };
          saveGame(this.save);
          this.renderHub();
        },
        onToggleDaily: () => {
          this.isDailySelected = !this.isDailySelected;
          this.renderHub();
        },
        onStartRun: () => {
          this.audio.unlock();
          this.startNewRun();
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
          saveGame(this.save);
          this.audio.playSfx(res.outcome.success ? 'epic_fanfare' : 'forge_hammer');
          this.renderHub();
        },
        onEquipItem: (uid) => {
          this.save = equipItem(this.save, uid);
          saveGame(this.save);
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
          saveGame(this.save);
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
          saveGame(this.save);
          this.audio.playSfx('boon_pick');
          this.showToast('深渊星盘节点已点亮！', 'epic');
          this.renderHub();
        },
        onClaimAchievement: (id) => {
          const res = claimAchievementReward(this.save, id);
          if (res.claimed) {
            this.save = res.save;
            saveGame(this.save);
            this.audio.playSfx('epic_fanfare');
            this.showToast(`领取成就奖励 +${res.crystalsGained} 💎`, 'epic');
            this.renderHub();
          }
        },
        onClaimAllAchievements: () => {
          const res = claimAllAchievements(this.save);
          if (res.totalCrystalsGained > 0) {
            this.save = res.save;
            saveGame(this.save);
            this.audio.playSfx('epic_fanfare');
            this.showToast(`一键领取 +${res.totalCrystalsGained} 💎`, 'epic');
            this.renderHub();
          }
        },
        onToggleAudio: this.toggleAudioMode,
        onBackToTitle: () => this.enterTitle(),
      },
    );
  }

  // --------------------------------------------------------------------------
  // Run Initialization & Star-Map
  // --------------------------------------------------------------------------

  private startNewRun(): void {
    const talents = computeTalentBonuses(this.save.talents);
    const map = generateRunMap({
      isDaily: this.isDailySelected,
      dailyDate: this.isDailySelected ? getDailyDateString() : undefined,
    });

    this.save = {
      ...this.save,
      stats: {
        ...this.save.stats,
        runsStarted: this.save.stats.runsStarted + 1,
      },
    };
    saveGame(this.save);

    const potionMax = 3 + talents.potionMaxBonus;
    this.run = {
      map,
      classId: this.save.selectedClass,
      difficultyId: this.save.selectedDifficulty,
      isDaily: this.isDailySelected,
      hpRatio: 1,
      mpRatio: 1,
      awakeningCharge: 35,
      potions: { hp: potionMax, mp: potionMax },
      potionMax,
      rerollsLeft: 1 + talents.rerolls,
      reviveCoins: EXTRACT_CONFIG.baseReviveCoins + talents.reviveCoins,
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
    };

    this.enterMap();
  }

  private computeCurrentMods(): BoonCombatMods {
    const equipped = getEquippedItems(this.save);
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
    const equipped = getEquippedItems(this.save);
    const eq = computeEquipmentBonuses(equipped);
    const tal = computeTalentBonuses(this.save.talents);
    return {
      flatAtk: eq.flatAtk + tal.atk,
      flatHp: eq.flatHp + tal.hp,
      flatMp: eq.flatMp + tal.mp,
      critRate: eq.critRate + tal.critRate,
      critDmg: eq.critDmg,
      weaponEnhanceLevel: eq.weaponEnhanceLevel,
      potionMax: this.run?.potionMax ?? 3 + tal.potionMaxBonus,
    };
  }

  private enterMap(): void {
    if (!this.run) return;
    this.scene = 'map';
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
    const equipped = getEquippedItems(this.save);
    const mods = this.computeCurrentMods();
    const bonuses = this.computeBuildBonuses();
    const maxHp = Math.round(classDef.maxHp + (bonuses.flatHp ?? 0) + mods.maxHpBonus);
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
      },
      {
        onSelectNode: (nodeId) => this.handleSelectMapNode(nodeId),
        onToggleAudio: this.toggleAudioMode,
        onAbandonRun: () => {
          this.showToast('已放弃本次深渊探索，返回艾尔文城镇', 'info');
          this.enterHub();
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
    const maxHp = Math.round(classDef.maxHp + (bonuses.flatHp ?? 0) + mods.maxHpBonus);
    const maxMp = Math.round(classDef.maxMp + (bonuses.flatMp ?? 0) + mods.maxMpBonus);

    mountCampfireModal(this.modalLayer, {
      hp: maxHp * this.run.hpRatio,
      maxHp,
      mp: maxMp * this.run.mpRatio,
      maxMp,
      onRest: () => {
        if (!this.run) return;
        this.run.hpRatio = Math.min(1, this.run.hpRatio + 0.45);
        this.run.mpRatio = Math.min(1, this.run.mpRatio + 0.55);
        this.run.potions.hp = Math.min(this.run.potionMax, this.run.potions.hp + 1);
        this.run.map = markNodeCleared(this.run.map);
        this.audio.playSfx('potion');
        this.showToast('营地休整完成：恢复生命/魔力并补充 +1 生命药剂', 'boon');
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
    const maxHp = Math.round(classDef.maxHp + (bonuses.flatHp ?? 0) + mods.maxHpBonus);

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
    this.shopListings = generateShopInventory({
      act: this.run.map.currentAct,
      difficulty: this.run.difficultyId,
      classId: this.run.classId,
    });
    this.renderShopModal();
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
  }): void {
    if (!this.run) return;
    this.scene = 'combat';
    this.destroyCombatUi();
    this.modalLayer.innerHTML = '';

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
      },
    });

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
      onBackToHub: () => {
        this.enterHub();
      },
      onToggleFullscreen: this.toggleFullscreen,
    });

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
      this.run.gold += Math.round(payload.goldEarned * diff.goldMult * (1 + tal.goldMult));
      this.run.crystalsEarned += Math.round(
        payload.crystalsEarned * diff.crystalMult * (1 + tal.crystalMult) * mult,
      );
      this.run.soulsEarned += Math.round(payload.soulsEarned * mult);
      this.run.itemsLooted.push(...payload.itemsLooted);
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

    if (isBoss) {
      this.run.bossesKilled += 1;
      if (this.run.endlessDepth === 0) {
        this.run.map = markNodeCleared(this.run.map);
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

  private openBoonDraft(origin: 'combat' | 'altar', excludeIds: string[] = []): void {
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
      this.enterMap();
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
    this.enterMap();
  }

  private openExtractDecision(): void {
    if (!this.run) return;
    this.scene = 'extract_decision';
    this.resetAllInputs();
    this.syncViewportMode();
    const nextMult =
      this.run.extractionMult * EXTRACT_CONFIG.descendMultiplier;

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
    const goldRetained = Math.round(this.run.gold * 0.45);
    const crystalsRetained = Math.round(this.run.crystalsEarned * 0.5 + 4);

    mountGameOverModal(this.modalLayer, {
      reason: this.gameOverReason,
      reviveCoins: this.run.reviveCoins,
      goldRetained,
      crystalsRetained,
      itemsLostCount: this.run.itemsLooted.length,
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

    let updated = applyRunResultsToSave(this.save, {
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
      cleared,
      dailyClearedDate: dailyDate ?? null,
    });

    const evalRes = evaluateAchievements(updated);
    updated = evalRes.save;
    this.save = updated;
    saveGame(this.save);

    if (dailyBonusCrystals > 0) {
      this.showToast(`每日深渊首通成功！额外获得 +${dailyBonusCrystals} 💎`, 'epic');
    } else if (cleared) {
      this.showToast('凯旋归来！所有战利品已存入艾尔文仓库', 'epic');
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

      if (this.scene === 'boon_draft') {
        if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') {
          const idx = Number(e.code.replace('Digit', '')) - 1;
          const opt = this.draftOptions[idx];
          if (opt) this.pickBoonOption(opt);
        }
        return;
      }

      this.setKeyInput(e.code, true);

      if (this.scene === 'combat' && this.world) {
        if (e.code === 'Digit1') this.world.triggerSkill(0);
        else if (e.code === 'Digit2') this.world.triggerSkill(1);
        else if (e.code === 'Digit3') this.world.triggerSkill(2);
        else if (e.code === 'Digit4') this.world.triggerSkill(3);
        else if (e.code === 'Digit5' || e.code === 'Space') {
          e.preventDefault();
          this.world.triggerSkill(4);
        } else if (e.code === 'KeyQ') this.world.usePotion('hp');
        else if (e.code === 'KeyE') this.world.usePotion('mp');
      }
    });

    window.addEventListener('keyup', (e) => {
      this.setKeyInput(e.code, false);
    });
  }

  private setKeyInput(code: string, down: boolean): void {
    if (code === 'ArrowLeft' || code === 'KeyA') this.keyInput.left = down;
    else if (code === 'ArrowRight' || code === 'KeyD') this.keyInput.right = down;
    else if (code === 'ArrowUp' || code === 'KeyW') this.keyInput.up = down;
    else if (code === 'ArrowDown' || code === 'KeyS') this.keyInput.down = down;
    else if (code === 'KeyJ' || code === 'KeyZ') this.keyInput.attack = down;
    else if (code === 'KeyK' || code === 'KeyX') this.keyInput.jump = down;
    else if (
      code === 'ShiftLeft' ||
      code === 'ShiftRight' ||
      code === 'KeyL' ||
      code === 'KeyC'
    ) {
      this.keyInput.dash = down;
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

const root = document.getElementById('app');
if (root) {
  const app = new AbyssApp(root);
  void app.start();
}
