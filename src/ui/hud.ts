import type {
  ClassDef,
  ComboRank,
  EquipmentItem,
  GameSnapshot,
  RewardCard,
} from '../types.ts';
import type { RunHighlightItem } from '../systems/engagement.ts';
import {
  COMBO_RANK_THRESHOLDS,
  LAYERS_PER_ACT,
  RARITY_META,
  isFinalAct,
} from '../data/constants.ts';
import { getAspectDef } from '../data/aspects.ts';
import { getRelicDef } from '../data/relics.ts';
import { CONTRA_POWERUP_META, CONTRA_WEAPON_DEFS } from '../systems/contra.ts';
import { assets } from '../render/assets.ts';
import { renderElementalBondBar } from './boon-ui.ts';
import { getSkillIconSvg } from './skill-icons.ts';
import { HudOverlayManager } from './hud-overlays.ts';
import { enhanceModalA11y } from './a11y-modal.ts';
import {
  ICON_CRYSTAL,
  ICON_GOLD,
  ICON_HP_POT,
  ICON_MP_POT,
  ICON_REVIVE,
  ICON_SOUL,
} from './icons.ts';
import { getLocale, t } from '../platform/i18n.ts';

const ROOM_THEME_TAG: Record<NonNullable<GameSnapshot['roomTheme']>, string> = {
  explosive: '🧨爆破阵地',
  frost: '❄️霜晶祭坛',
  blitz: '⚡疾风突袭',
  trial: '🏆连击试炼',
};

const BOSS_BAR_COLORS = [
  '#ff3658',
  '#ff8a36',
  '#ffd24c',
  '#52e088',
  '#4fd2ff',
  '#b46bff',
  '#ff66d9',
];

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getRankColor(rank: ComboRank): string {
  return COMBO_RANK_THRESHOLDS.find((r) => r.rank === rank)?.color ?? '#9eb0c7';
}

export type TrainingHudAction = 'fill_ult' | 'reset_cd' | 'toggle_move' | 'reset_stats' | 'exit';

export interface CombatHudHandlers {
  onSkillClick: (slotKey: '1' | '2' | '3' | '4' | '5') => void;
  onUsePotion: (kind: 'hp' | 'mp') => void;
  onToggleAudio: () => void;
  /** Opens the pause menu (resume / settings / abandon with confirm). */
  onPause: () => void;
  onToggleFullscreen?: () => void;
  onSkipTutorial?: () => void;
  /** Swaps active & reserve Iron Assault weapon (key R / HUD click). */
  onSwapWeapon?: () => void;
  /** Fires Iron Assault Nova Screen Bomb (key B / HUD click). */
  onNovaBomb?: () => void;
  /** Training Arena quick actions (fill ult, reset CDs, moving dummy toggle, reset stats, exit). */
  onTrainingAction?: (action: TrainingHudAction) => void;
}

interface CachedSkillSlot {
  key: '1' | '2' | '3' | '4' | '5';
  moveId: string;
  cd: number;
  mp: number;
  isAwk: boolean;
  btn: HTMLButtonElement | null;
  keyTag: HTMLElement | null;
  sweepEl: HTMLElement | null;
  overlay: HTMLElement | null;
  costEl: HTMLElement | null;
  lastOnCd: boolean;
  lastLowMp: boolean;
  lastAwkReady: boolean;
  lastCdPct: number;
  lastAwkPct: string;
  lastCostText: string;
  lastCdVisible: boolean;
  lastCdText: string;
  pressTimer: number | null;
  castTimer: number | null;
  rejectTimer: number | null;
  readyTimer: number | null;
}

interface CachedBossDom {
  card: HTMLElement;
  nameText: HTMLElement;
  phaseBadge: HTMLElement;
  hpText: HTMLElement;
  hpUnder: HTMLElement;
  hpTop: HTMLElement;
  totalHpFill: HTMLElement | null;
  tick50: HTMLElement | null;
  tick25: HTMLElement | null;
  toughTrack: HTMLElement | null;
  toughFill: HTMLElement | null;
  toughLabel: HTMLElement | null;
  armorTrack: HTMLElement | null;
  armorFill: HTMLElement | null;
  lastBroken: boolean;
  lastPhase: number;
  lastHpText: string;
  lastTopColor: string;
  lastUnderColor: string;
  lastTopPct: string;
  lastTotalPctInt: number;
  lastToughPct: string;
  lastToughLabel: string;
  lastToughBroken: boolean;
  lastArmorVisible: boolean;
  lastArmorPct: string;
}

interface CachedPillarDom {
  titleEl: HTMLElement;
  hpText: HTMLElement;
  fillEl: HTMLElement;
  lastActivated: boolean;
  lastHpText: string;
  lastPct: string;
}

export class CombatHudView {
  private root: HTMLElement;
  private classDef: ClassDef;
  private handlers: CombatHudHandlers;
  private cutInMoveName = '';
  private lastBondSig = '';
  private lastObjSig = '';
  private tutorialActive = false;
  private isDemo = false;
  private overlays = new HudOverlayManager();
  private stageShell: HTMLElement | null = null;
  private challengeTextRaw: string | null = null;

  // Cached static DOM references (populated once in renderShell -> ZERO querySelector in update)
  private elHpFill: HTMLElement | null = null;
  private elMpFill: HTMLElement | null = null;
  private elHpText: HTMLElement | null = null;
  private elMpText: HTMLElement | null = null;
  private elMHpFill: HTMLElement | null = null;
  private elMMpFill: HTMLElement | null = null;
  private elMHpText: HTMLElement | null = null;
  private elMMpText: HTMLElement | null = null;
  private elEnhBadge: HTMLElement | null = null;
  private elAtkLine: HTMLElement | null = null;
  private elAwkFill: HTMLElement | null = null;
  private elDodgeChip: HTMLElement | null = null;
  private elPdodgeChip: HTMLElement | null = null;
  private elRoomBadge: HTMLElement | null = null;
  private elWaveBadge: HTMLElement | null = null;
  private elEnemyBadge: HTMLElement | null = null;
  private elWaveBanner: HTMLElement | null = null;
  private elObjPill: HTMLElement | null = null;
  private elGoBanner: HTMLElement | null = null;
  private elGoTitle: HTMLElement | null = null;
  private elGoSub: HTMLElement | null = null;
  private elCoachPill: HTMLElement | null = null;
  private elCoachText: HTMLElement | null = null;
  private elCoachDismiss: HTMLButtonElement | null = null;
  private elChallenge: HTMLElement | null = null;
  private elTutorialBox: HTMLElement | null = null;
  private elTutorialToggle: HTMLButtonElement | null = null;
  private elTutorialStep: HTMLElement | null = null;
  private elTutorialText: HTMLElement | null = null;
  private elPotHpBtn: HTMLElement | null = null;
  private elPotMpBtn: HTMLElement | null = null;
  private elPotHpKey: HTMLElement | null = null;
  private elPotMpKey: HTMLElement | null = null;
  private potHpPressTimer: number | null = null;
  private potMpPressTimer: number | null = null;
  private elPotHpCnt: HTMLElement | null = null;
  private elPotMpCnt: HTMLElement | null = null;
  private elKbHint: HTMLElement | null = null;
  private elMultBadge: HTMLElement | null = null;
  private elAudioBtn: HTMLButtonElement | null = null;
  private elAudioIco: HTMLElement | null = null;
  private elAudioLbl: HTMLElement | null = null;
  private elPauseBtn: HTMLButtonElement | null = null;
  private elPauseLbl: HTMLElement | null = null;
  private elFsBtn: HTMLButtonElement | null = null;
  private elFsLbl: HTMLElement | null = null;
  private elComboBox: HTMLElement | null = null;
  private elRankLetter: HTMLElement | null = null;
  private elComboCount: HTMLElement | null = null;
  private elFeverPill: HTMLElement | null = null;
  private elMkPill: HTMLElement | null = null;
  private elBossWrap: HTMLElement | null = null;
  private elBossIntro: HTMLElement | null = null;
  private elBossIntroName: HTMLElement | null = null;
  private elBossIntroSub: HTMLElement | null = null;
  private elTrainingBar: HTMLElement | null = null;
  private elTrDps: HTMLElement | null = null;
  private elTrLast: HTMLElement | null = null;
  private elTrPeak: HTMLElement | null = null;
  private elTrCombo: HTMLElement | null = null;
  private elTrMoveBtn: HTMLButtonElement | null = null;
  private elBondWrap: HTMLElement | null = null;
  private elMobileBondWrap: HTMLElement | null = null;
  private elCutin: HTMLElement | null = null;
  private elCutinTitle: HTMLElement | null = null;
  private elCutinDismiss: HTMLButtonElement | null = null;
  private elPerfBadge: HTMLElement | null = null;
  private elSkillDock: HTMLElement | null = null;
  private elContraBar: HTMLElement | null = null;
  private elContraLives: HTMLElement | null = null;
  private elContraWeapon: HTMLElement | null = null;
  private elContraBarrier: HTMLElement | null = null;
  private elContraProgFill: HTMLElement | null = null;
  private elContraCheckpoint: HTMLElement | null = null;
  private elContraScore: HTMLElement | null = null;
  private elContraSwapBtn: HTMLButtonElement | null = null;
  private elContraBombBtn: HTMLButtonElement | null = null;
  private elP2Pill: HTMLElement | null = null;
  private elModStrip: HTMLElement | null = null;
  private skillSlots: CachedSkillSlot[] = [];

  // Persistent Boss/Pillar DOM skeleton cache (never rebuilds innerHTML per frame!)
  private bossMountKey = '';
  private bossDom: CachedBossDom | null = null;
  private pillarDom: CachedPillarDom | null = null;

  // Last-written dirty-check values (prevents redundant DOM attribute/style/text mutations)
  private lastHpPct = '';
  private lastMpPct = '';
  private lastHpInt = -1;
  private lastMpInt = -1;
  private lastEnh = -1;
  private lastAtkLine = '';
  private lastAwkPct = '';
  private lastDodgeOnCd: boolean | null = null;
  private lastDodgeText = '';
  private lastPdVisible: boolean | null = null;
  private lastPdText = '';
  private lastRoomBadge = '';
  private lastWaveBadge = '';
  private lastEnemyBadge = '';
  private lastWaveBannerVisible = false;
  private lastWaveBannerText = '';
  private lastObjVisible = false;
  private lastObjHasBoss = false;
  private lastObjCleared = false;
  private lastGoVisible = false;
  private lastGoDirLeft = false;
  private lastGoClear = false;
  private lastGoTitle = '';
  private lastGoSub = '';
  private lastCoachClass = 'hud-coach-pill ui-hidden';
  private lastCoachText = '';
  private lastPotHpPulse = false;
  private lastMultText = '';
  private lastAudioMode = '';
  private lastAudioText = '';
  private lastPauseText = '';
  private lastFsText = '';
  private lastRank = '';
  private lastComboCount = -1;
  private lastComboLocale = '';
  private lastFeverTier = -1;
  private lastFeverVisible = false;
  private lastFeverText = '';
  private lastFeverColor = '';
  private lastMkVisible = false;
  private lastMkText = '';
  private lastPotHp = -1;
  private lastPotMp = -1;
  private lastCutinVisible = false;
  private lastCutinTitle = '';
  private lastChallengeVisible = false;
  private lastChallengeAllowed = true;
  private lastChallengeText = '';
  private lastBossIntroVisible = false;
  private lastBossIntroName = '';
  private lastBossIntroSub = '';
  private lastTrainingVisible = false;
  private lastTrDps = -1;
  private lastTrLast = -1;
  private lastTrPeak = -1;
  private lastTrCombo = -1;
  private lastTrMoving: boolean | null = null;
  private lastPerfVisible = false;
  private lastPerfText = '';
  private lastInComboChain = false;
  private lastContraVisible = false;
  private lastContraLives = '';
  private lastContraWeapon = '';
  private lastContraWeaponColor = '';
  private lastContraBarrierVisible = false;
  private lastContraBarrierText = '';
  private lastContraProgPct = -1;
  private lastContraCheckpoint = '';
  private lastContraScore = -1;
  private lastContraSwapText = '';
  private lastContraSwapDisabled = true;
  private lastContraBombText = '';
  private lastContraBombEmpty = false;
  private lastP2Visible = false;
  private lastP2Down = false;
  private lastP2Text = '';
  private lastModSig = '';
  private lastModVisible = false;
  private contraModeActive = false;
  private lastTutorialCollapsed = false;

  constructor(
    root: HTMLElement,
    classDef: ClassDef,
    handlers: CombatHudHandlers,
    opts?: { isDemo?: boolean },
  ) {
    this.root = root;
    this.classDef = classDef;
    this.handlers = handlers;
    this.isDemo = Boolean(opts?.isDemo);
    this.renderShell();
  }

  setClassDef(classDef: ClassDef): void {
    this.clearTimers();
    this.classDef = classDef;
    this.renderShell();
  }

  triggerCutIn(moveName: string): void {
    this.cutInMoveName = moveName;
  }

  /** Immediately hides the Awakening cut-in ribbon (e.g. pause, modal open, room end, or user ✕). */
  dismissCutIn(): void {
    this.overlays.dismissCutIn();
    if (this.elCutin && this.lastCutinVisible) {
      this.lastCutinVisible = false;
      this.elCutin.classList.add('ui-hidden');
    } else if (this.elCutin && !this.elCutin.classList.contains('ui-hidden')) {
      this.elCutin.classList.add('ui-hidden');
    }
  }

  private clearTimers(): void {
    if (this.potHpPressTimer !== null) {
      window.clearTimeout(this.potHpPressTimer);
      this.potHpPressTimer = null;
    }
    if (this.potMpPressTimer !== null) {
      window.clearTimeout(this.potMpPressTimer);
      this.potMpPressTimer = null;
    }
    for (const slot of this.skillSlots) {
      if (slot.pressTimer !== null) {
        window.clearTimeout(slot.pressTimer);
        slot.pressTimer = null;
      }
      if (slot.castTimer !== null) {
        window.clearTimeout(slot.castTimer);
        slot.castTimer = null;
      }
      if (slot.rejectTimer !== null) {
        window.clearTimeout(slot.rejectTimer);
        slot.rejectTimer = null;
      }
      if (slot.readyTimer !== null) {
        window.clearTimeout(slot.readyTimer);
        slot.readyTimer = null;
      }
    }
  }

  /** Cleans up all active HUD timers and DOM on combat exit/restart. */
  destroy(): void {
    this.clearTimers();
    this.dismissCutIn();
    this.overlays.reset(false);
    this.resetDirtyCaches();
    this.root.textContent = '';
  }

  private applyTutorialCollapse(): void {
    const collapsed = this.overlays.isTutorialCollapsed();
    if (collapsed === this.lastTutorialCollapsed && this.elTutorialBox) {
      return;
    }
    this.lastTutorialCollapsed = collapsed;
    this.elTutorialBox?.classList.toggle('is-collapsed', collapsed);
    if (this.elTutorialToggle) {
      this.elTutorialToggle.textContent = collapsed ? t('hud.tutorialToggle') : '−';
      this.elTutorialToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    }
  }

  /** Tactile press pulse when keyboard/gamepad/click triggers a skill or potion slot. */
  triggerButtonPress(target: '1' | '2' | '3' | '4' | '5' | 'pot-hp' | 'pot-mp'): void {
    if (target === 'pot-hp') {
      const btn = this.elPotHpBtn;
      if (!btn) return;
      if (this.potHpPressTimer !== null) window.clearTimeout(this.potHpPressTimer);
      btn.classList.add('is-pressed');
      this.potHpPressTimer = window.setTimeout(() => {
        btn.classList.remove('is-pressed');
        this.potHpPressTimer = null;
      }, 160);
      return;
    }
    if (target === 'pot-mp') {
      const btn = this.elPotMpBtn;
      if (!btn) return;
      if (this.potMpPressTimer !== null) window.clearTimeout(this.potMpPressTimer);
      btn.classList.add('is-pressed');
      this.potMpPressTimer = window.setTimeout(() => {
        btn.classList.remove('is-pressed');
        this.potMpPressTimer = null;
      }, 160);
      return;
    }
    const slot = this.skillSlots[Number(target) - 1];
    if (!slot?.btn) return;
    if (slot.pressTimer !== null) window.clearTimeout(slot.pressTimer);
    slot.btn.classList.add('is-pressed');
    slot.pressTimer = window.setTimeout(() => {
      slot.btn?.classList.remove('is-pressed');
      slot.pressTimer = null;
    }, 160);
  }

  /** Crisp golden cast-launch flash on a desktop skill slot. */
  triggerButtonCast(slotKey: '1' | '2' | '3' | '4' | '5'): void {
    const slot = this.skillSlots[Number(slotKey) - 1];
    if (!slot?.btn) return;
    const btn = slot.btn;
    if (slot.castTimer !== null) window.clearTimeout(slot.castTimer);
    btn.classList.remove('is-casting');
    requestAnimationFrame(() => btn.classList.add('is-casting'));
    slot.castTimer = window.setTimeout(() => {
      btn.classList.remove('is-casting');
      slot.castTimer = null;
    }, 280);
  }

  /** Micro-shake & color feedback when a skill is pressed while on CD / low MP / Awakening < 100%. */
  triggerButtonReject(
    slotKey: '1' | '2' | '3' | '4' | '5',
    reason: 'cd' | 'mp' | 'awakening',
  ): void {
    const slot = this.skillSlots[Number(slotKey) - 1];
    if (!slot?.btn) return;
    const btn = slot.btn;
    if (slot.rejectTimer !== null) window.clearTimeout(slot.rejectTimer);
    btn.classList.remove('is-reject', 'reject-cd', 'reject-mp', 'reject-awakening');
    requestAnimationFrame(() => btn.classList.add('is-reject', `reject-${reason}`));
    slot.rejectTimer = window.setTimeout(() => {
      btn.classList.remove('is-reject', 'reject-cd', 'reject-mp', 'reject-awakening');
      slot.rejectTimer = null;
    }, 240);
  }

  /** Optional performance HUD badge (`FPS · ms · quality · particles`); null hides it. */
  setPerfHud(text: string | null): void {
    const el = this.elPerfBadge;
    if (!el) return;
    if (!text) {
      if (this.lastPerfVisible) {
        this.lastPerfVisible = false;
        el.classList.add('ui-hidden');
      }
      return;
    }
    if (!this.lastPerfVisible) {
      this.lastPerfVisible = true;
      el.classList.remove('ui-hidden');
    }
    if (text !== this.lastPerfText) {
      this.lastPerfText = text;
      el.textContent = text;
    }
  }

  /** Dynamically updates displayed keybind/gamepad hints without rebuilding the HUD DOM. */
  setControlHints(opts: {
    skillKeys?: string[];
    potHpKey?: string;
    potMpKey?: string;
    kbHint?: string;
  }): void {
    if (opts.skillKeys) {
      for (let i = 0; i < opts.skillKeys.length; i++) {
        const slot = this.skillSlots[i];
        const tag = slot?.keyTag;
        const label = opts.skillKeys[i];
        if (tag && tag.textContent !== label) tag.textContent = label;
        const sk = this.classDef.skills[i];
        if (slot?.btn && sk && label) {
          const costLbl = slot.isAwk ? t('input.action.awakening') : `${sk.mp} MP`;
          slot.btn.setAttribute('aria-label', `${sk.name} [${label}] (${costLbl})`);
        }
      }
    }
    if (opts.potHpKey) {
      if (this.elPotHpKey && this.elPotHpKey.textContent !== opts.potHpKey) {
        this.elPotHpKey.textContent = opts.potHpKey;
      }
      this.elPotHpBtn?.setAttribute('aria-label', `${t('input.action.potionHp')} [${opts.potHpKey}]`);
    }
    if (opts.potMpKey) {
      if (this.elPotMpKey && this.elPotMpKey.textContent !== opts.potMpKey) {
        this.elPotMpKey.textContent = opts.potMpKey;
      }
      this.elPotMpBtn?.setAttribute('aria-label', `${t('input.action.potionMp')} [${opts.potMpKey}]`);
    }
    if (opts.kbHint && this.elKbHint && this.elKbHint.textContent !== opts.kbHint) {
      this.elKbHint.textContent = opts.kbHint;
    }
  }

  private resetDirtyCaches(): void {
    this.lastObjSig = '';
    this.lastBondSig = '';
    this.bossMountKey = '';
    this.bossDom = null;
    this.pillarDom = null;
    this.lastHpPct = '';
    this.lastMpPct = '';
    this.lastHpInt = -1;
    this.lastMpInt = -1;
    this.lastEnh = -1;
    this.lastAtkLine = '';
    this.lastAwkPct = '';
    this.lastDodgeOnCd = null;
    this.lastDodgeText = '';
    this.lastPdVisible = null;
    this.lastPdText = '';
    this.lastRoomBadge = '';
    this.lastWaveBadge = '';
    this.lastEnemyBadge = '';
    this.lastWaveBannerVisible = false;
    this.lastWaveBannerText = '';
    this.lastObjVisible = false;
    this.lastObjHasBoss = false;
    this.lastObjCleared = false;
    this.lastGoVisible = false;
    this.lastGoDirLeft = false;
    this.lastGoClear = false;
    this.lastGoTitle = '';
    this.lastGoSub = '';
    this.lastCoachClass = 'hud-coach-pill ui-hidden';
    this.lastCoachText = '';
    this.lastPotHpPulse = false;
    this.lastMultText = '';
    this.lastAudioMode = '';
    this.lastAudioText = '';
    this.lastPauseText = '';
    this.lastFsText = '';
    this.lastRank = '';
    this.lastComboCount = -1;
    this.lastComboLocale = '';
    this.lastFeverTier = -1;
    this.lastFeverVisible = false;
    this.lastFeverText = '';
    this.lastFeverColor = '';
    this.lastMkVisible = false;
    this.lastMkText = '';
    this.lastPotHp = -1;
    this.lastPotMp = -1;
    this.lastCutinVisible = false;
    this.lastCutinTitle = '';
    this.lastChallengeVisible = false;
    this.lastChallengeAllowed = true;
    this.lastChallengeText = '';
    this.lastBossIntroVisible = false;
    this.lastBossIntroName = '';
    this.lastBossIntroSub = '';
    this.lastTrainingVisible = false;
    this.lastTrDps = -1;
    this.lastTrLast = -1;
    this.lastTrPeak = -1;
    this.lastTrCombo = -1;
    this.lastTrMoving = null;
    this.lastPerfVisible = false;
    this.lastPerfText = '';
    this.lastInComboChain = false;
    this.lastContraVisible = false;
    this.lastContraLives = '';
    this.lastContraWeapon = '';
    this.lastContraWeaponColor = '';
    this.lastContraBarrierVisible = false;
    this.lastContraBarrierText = '';
    this.lastContraProgPct = -1;
    this.lastContraCheckpoint = '';
    this.lastContraScore = -1;
    this.lastContraSwapText = '';
    this.lastContraSwapDisabled = true;
    this.lastContraBombText = '';
    this.lastContraBombEmpty = false;
    this.lastP2Visible = false;
    this.lastP2Down = false;
    this.lastP2Text = '';
    this.lastModSig = '';
    this.lastModVisible = false;
    this.contraModeActive = false;
    this.lastTutorialCollapsed = false;
    this.challengeTextRaw = null;
  }

  private renderShell(): void {
    const portraitUrl =
      assets.getUrl(this.classDef.portrait) ||
      `./assets/portraits/${this.classDef.portrait}.png`;

    const skillBtns = this.classDef.skills
      .map((sk) => {
        const isAwk = Boolean(sk.requiresAwakening) || sk.key === '5';
        const elClass = sk.elementHint ? `el-${sk.elementHint}` : '';
        const shortName = sk.shortName ?? sk.name.replace(/[·•\s]/g, '').slice(0, 4);
        return `
      <button class="skill-slot-btn ${isAwk ? 'is-awakening' : ''} ${elClass}" data-skill-key="${sk.key}" aria-label="${esc(sk.name)} [${sk.key}] (${esc(isAwk ? t('input.action.awakening') : `${sk.mp} MP`)})" type="button">
        <span class="skill-key-tag" data-skill-key-label="${sk.key}">${sk.key}</span>
        <span class="skill-medallion-core">
          <span class="skill-medallion-svg">${getSkillIconSvg(sk.moveId)}</span>
          <span class="skill-cd-sweep" data-cd-sweep="${sk.key}"></span>
          <span class="skill-cd-overlay ui-hidden" data-cd-overlay="${sk.key}"></span>
        </span>
        <span class="skill-slot-name">${esc(shortName)}</span>
        <span class="skill-slot-cost" data-skill-cost="${sk.key}">${isAwk ? '0%' : `${sk.mp}MP`}</span>
      </button>
    `;
      })
      .join('');

    this.resetDirtyCaches();
    const minimalInit =
      typeof document !== 'undefined' && document.documentElement.dataset.minimalPrompts === '1';
    this.overlays.reset(minimalInit);

    this.root.innerHTML = `
      <div class="combat-hud" id="combat-hud-root">
        <div class="combat-hud-top-region">
          <div class="combat-hud-top">
            <div class="hud-left-col">
              <div class="hud-player-box">
                <img src="${esc(portraitUrl)}" alt="" style="${this.classDef.portraitFilter ? `filter:${esc(this.classDef.portraitFilter)};` : ''}width:48px;height:48px;border-radius:8px;border:1px solid var(--border-gold);object-fit:cover;" />
                <div class="orb-pair">
                  <div class="liquid-orb" aria-label="${esc(t('pause.statHp'))}">
                    <div class="liquid-orb-fill hp" id="hud-hp-fill" style="height:100%"></div>
                    <span class="liquid-orb-text" id="hud-hp-text">100%</span>
                  </div>
                  <div class="liquid-orb" aria-label="MP">
                    <div class="liquid-orb-fill mp" id="hud-mp-fill" style="height:100%"></div>
                    <span class="liquid-orb-text" id="hud-mp-text">100%</span>
                  </div>
                </div>
                <div class="hud-mobile-bars">
                  <div class="hud-m-row">
                    <span class="hud-m-tag hp">HP</span>
                    <div class="hud-m-track"><div class="hud-m-fill hp" id="hud-m-hp-fill" style="width:100%"></div></div>
                    <span class="hud-m-val" id="hud-m-hp-text">100</span>
                  </div>
                  <div class="hud-m-row">
                    <span class="hud-m-tag mp">MP</span>
                    <div class="hud-m-track"><div class="hud-m-fill mp" id="hud-m-mp-fill" style="width:100%"></div></div>
                    <span class="hud-m-val" id="hud-m-mp-text">100</span>
                  </div>
                </div>
                <div style="flex:1;min-width:0">
                  <div style="display:flex;align-items:center;gap:6px;">
                    <span id="hud-player-name" style="font-size:13px;font-weight:800;color:#ffe6aa;white-space:nowrap">${esc(getLocale() === 'en-US' ? t(`class.${this.classDef.id}`) : this.classDef.name)}</span>
                    <span id="hud-enhance-badge" class="badge-pill" style="padding:1px 6px;font-size:10px">+0</span>
                  </div>
                  <div style="font-size:10px;color:var(--text-secondary);margin-top:2px" id="hud-atk-line">ATK 0 · 暴击 0%</div>
                  <div style="margin-top:4px;height:6px;background:#161221;border-radius:999px;overflow:hidden;border:1px solid #593b52">
                    <div id="hud-awakening-fill" style="height:100%;width:0%;background:linear-gradient(90deg,#ff9d3b,#ff3658);transition:width 0.1s linear"></div>
                  </div>
                  <div class="hud-dodge-row">
                    <span class="hud-dodge-chip is-ready" id="hud-dodge-chip">${esc(t('hud.dodgeReady'))}</span>
                    <span class="hud-pdodge-chip ui-hidden" id="hud-pdodge-chip">${esc(t('hud.pdodge'))}</span>
                  </div>
                </div>
              </div>
              <div class="hud-p2-pill is-hidden" id="hud-p2-pill" aria-live="off"></div>
              <div class="hud-bond-mobile" id="hud-bond-mobile"></div>
            </div>

            <div class="hud-top-center">
              <div class="hud-contra-bar is-hidden" id="hud-contra-bar" aria-live="off">
                <span class="hud-contra-lives" id="hud-contra-lives">❤️ ×3</span>
                <span class="hud-contra-weapon" id="hud-contra-weapon">基础武器</span>
                <button class="hud-contra-btn" id="hud-contra-swap-btn" type="button" aria-label="切换备用武器 [R]" disabled>🔁 R</button>
                <button class="hud-contra-btn is-bomb" id="hud-contra-bomb-btn" type="button" aria-label="破晓清屏轰炸 [B]">💣×2</button>
                <span class="hud-contra-barrier is-hidden" id="hud-contra-barrier">🛡️ 0.0s</span>
                <div class="hud-contra-progress">
                  <div class="hud-contra-progress-track">
                    <div class="hud-contra-progress-fill" id="hud-contra-prog-fill"></div>
                  </div>
                  <span class="hud-contra-checkpoint" id="hud-contra-checkpoint">💀 0%</span>
                </div>
                <span class="hud-contra-score" id="hud-contra-score">SCORE 0</span>
              </div>
              <div class="hud-boss-wrap" id="hud-boss-wrap"></div>
              <div class="hud-mod-strip is-hidden" id="hud-mod-strip" aria-live="off"></div>
            </div>

            <div class="hud-right-col">
              <div class="hud-minimap-bar">
                ${this.isDemo ? `<span class="badge-pill" id="hud-demo-badge" style="border-color:#ffd24c;color:#ffe69b;font-size:10px;padding:1px 6px">${esc(t('hud.demoTag'))}</span>` : ''}
                <span id="hud-room-badge" style="font-weight:800;color:#ffe4a6">${esc(t('hud.actRoom', { act: 1, layer: 1 }))}</span>
                <span id="hud-wave-badge" style="color:#c9a6ff;font-weight:800">${esc(t('hud.wave', { current: 1, total: 1 }))}</span>
                <span id="hud-enemy-badge" style="color:#ff8699;font-weight:800">${esc(t('hud.enemiesLeft', { count: 0 }))}</span>
                <span id="hud-mult-badge" style="color:#ff9d3b;font-weight:700">×1.0</span>
                <button class="audio-toggle-btn" id="hud-audio-btn" type="button" aria-label="${esc(t('title.audioFlow'))}"><span class="hud-btn-ico" id="hud-audio-ico" aria-hidden="true">🎵</span><span class="hud-btn-label" id="hud-audio-lbl">${esc(t('title.audioFlow').replace(/^[^\s]+\s*/, ''))}</span></button>
                <button class="iron-btn mobile-only-btn hud-top-btn" id="hud-fullscreen-btn" type="button" aria-label="${esc(t('hud.fullscreen'))}"><span class="hud-btn-ico" aria-hidden="true">⛶</span><span class="hud-btn-label" id="hud-fs-lbl">${esc(t('hud.fullscreen'))}</span></button>
                <button class="iron-btn hud-top-btn" id="hud-pause-btn" type="button" aria-label="${esc(t('hud.pause'))}"><span class="hud-btn-ico" aria-hidden="true">⏸</span><span class="hud-btn-label" id="hud-pause-lbl">${esc(t('hud.pause'))}</span></button>
              </div>
              <div class="combo-badge-box" id="hud-combo-box" data-fever-tier="0">
                <div class="combo-rank-letter" id="hud-rank-letter" style="color:#6b7280">F</div>
                <div id="hud-combo-count" style="font-size:12px;font-weight:800;color:#ffe8b8">${esc(t('hud.combo', { count: 0 }))}</div>
                <div class="hud-fever-pill ui-hidden" id="hud-fever-pill"></div>
              </div>
              <div class="hud-perf-badge ui-hidden" id="hud-perf-badge" aria-live="off"></div>
            </div>
          </div>

          <div class="hud-center-stack" id="hud-center-stack">
            <div class="hud-objective-pill ui-hidden" id="hud-objective-pill" data-hud-slot="dock-bottom"></div>
            <div class="hud-wave-banner ui-hidden" id="hud-wave-banner" data-hud-slot="dock-bottom" role="status" aria-live="polite"></div>
            <div class="hud-multikill-pill ui-hidden" id="hud-multikill-pill" data-hud-slot="dock-bottom"></div>
            <div class="hud-coach-pill ui-hidden" id="hud-coach-pill" data-hud-slot="dock-bottom" role="status" aria-live="polite">
              <span class="hud-coach-text" id="hud-coach-text"></span>
              <button class="hud-coach-dismiss" id="hud-coach-dismiss" type="button" aria-label="${esc(t('modal.close'))}">✕</button>
            </div>
            <div class="hud-challenge-timer ui-hidden" id="hud-challenge" data-hud-slot="dock-bottom"></div>
          </div>
        </div>

        <div class="hud-go-banner ui-hidden" id="hud-go-banner" data-hud-slot="rail-r">
          <div class="hud-go-title" id="hud-go-title">推进 ❯❯</div>
          <div class="hud-go-sub" id="hud-go-sub">向右推进</div>
        </div>
        <div class="hud-tutorial ui-hidden ${minimalInit ? 'is-collapsed' : ''}" id="hud-tutorial" data-hud-slot="dock-bottom" role="status" aria-live="polite">
          <button class="iron-btn hud-tutorial-toggle" id="hud-tutorial-toggle" type="button" aria-label="${esc(t('hud.tutorialToggle'))}" aria-expanded="${minimalInit ? 'false' : 'true'}">${minimalInit ? esc(t('hud.tutorialToggle')) : '−'}</button>
          <div class="hud-tutorial-body">
            <div class="hud-tutorial-step" id="hud-tutorial-step"></div>
            <div class="hud-tutorial-text" id="hud-tutorial-text"></div>
          </div>
          <button class="iron-btn hud-tutorial-skip" id="hud-tutorial-skip" type="button" aria-label="${esc(t('hud.tutorialSkip'))}">${esc(t('hud.tutorialSkip'))}</button>
        </div>

        <div class="hud-training-bar ui-hidden" id="hud-training-bar" data-hud-slot="dock-bottom">
          <div class="hud-training-stats">
            <span class="hud-training-dps" id="hud-tr-dps">${esc(t('training.dps'))} 0</span>
            <span class="hud-training-desktop-only" id="hud-tr-last">${esc(t('training.lastHit'))} 0</span>
            <span id="hud-tr-peak">${esc(t('training.peakHit'))} 0</span>
            <span class="hud-training-desktop-only" id="hud-tr-combo">${esc(t('training.maxCombo'))} 0</span>
          </div>
          <div class="hud-training-actions">
            <button class="hud-training-btn" type="button" data-training-action="fill_ult">${esc(t('training.fillUlt'))}</button>
            <button class="hud-training-btn" type="button" data-training-action="reset_cd">${esc(t('training.resetCd'))}</button>
            <button class="hud-training-btn" id="hud-tr-move-btn" type="button" data-training-action="toggle_move">${esc(t('training.moveDummyOff'))}</button>
            <button class="hud-training-btn hud-training-desktop-only" type="button" data-training-action="reset_stats">${esc(t('training.resetStats'))}</button>
            <button class="hud-training-btn is-exit" type="button" data-training-action="exit">${esc(t('training.exit'))}</button>
          </div>
        </div>

        <div class="combat-hud-bottom">
          <div id="hud-bond-wrap" class="hud-bond-desktop" style="pointer-events:auto;"></div>

          <div class="skill-dock" id="hud-skill-dock">
            ${skillBtns}
            <div class="skill-dock-divider"></div>
            <button class="skill-slot-btn pot-slot" id="hud-pot-hp" type="button" aria-label="${esc(t('input.action.potionHp'))} [Q]">
              <span class="skill-key-tag" id="hud-pot-hp-key">Q</span>
              <span class="skill-medallion-core pot-core hp">${ICON_HP_POT}</span>
              <span id="hud-pot-hp-cnt" class="skill-slot-cost" style="color:#ff8699">×3</span>
            </button>
            <button class="skill-slot-btn pot-slot" id="hud-pot-mp" type="button" aria-label="${esc(t('input.action.potionMp'))} [E]">
              <span class="skill-key-tag" id="hud-pot-mp-key">E</span>
              <span class="skill-medallion-core pot-core mp">${ICON_MP_POT}</span>
              <span id="hud-pot-mp-cnt" class="skill-slot-cost" style="color:#7ec8ff">×3</span>
            </button>
          </div>

          <div class="badge-pill hud-kb-hint" id="hud-kb-hint" style="color:#c9c1d9;pointer-events:auto;">
            ${esc(t('hud.kbHint'))}
          </div>
        </div>

        <div class="hud-boss-intro ui-hidden" id="hud-boss-intro" data-hud-slot="ribbon-top" aria-live="polite">
          <span class="hud-boss-intro-ico" aria-hidden="true">👑</span>
          <span class="hud-boss-intro-name" id="hud-boss-intro-name"></span>
          <span class="hud-boss-intro-sub" id="hud-boss-intro-sub"></span>
        </div>

        <div class="awakening-cutin ui-hidden" id="hud-cutin" data-hud-slot="ribbon-top" aria-hidden="true">
          <div class="awakening-cutin-strip">
            <img class="awakening-cutin-portrait" src="${esc(portraitUrl)}" alt=""${this.classDef.portraitFilter ? ` style="filter:${esc(this.classDef.portraitFilter)}"` : ''} />
            <div class="awakening-cutin-copy">
              <div class="awakening-cutin-eyebrow">${esc(t('hud.cutinEyebrow'))}</div>
              <div id="hud-cutin-title" class="awakening-cutin-title">${esc(this.classDef.skills[4]?.name ?? t('hud.cutinFallback'))}</div>
            </div>
            <button class="awakening-cutin-dismiss" id="hud-cutin-dismiss" type="button" aria-label="${esc(t('hud.cutinDismiss'))}">✕</button>
          </div>
        </div>
      </div>
    `;

    // Cache every single HUD element ref ONCE so update() performs ZERO querySelector calls
    const q = <T extends HTMLElement>(sel: string): T | null => this.root.querySelector<T>(sel);
    this.stageShell = this.root.closest<HTMLElement>('.stage-shell');
    this.lastTutorialCollapsed = minimalInit;
    this.elHpFill = q('#hud-hp-fill');
    this.elMpFill = q('#hud-mp-fill');
    this.elHpText = q('#hud-hp-text');
    this.elMpText = q('#hud-mp-text');
    this.elMHpFill = q('#hud-m-hp-fill');
    this.elMMpFill = q('#hud-m-mp-fill');
    this.elMHpText = q('#hud-m-hp-text');
    this.elMMpText = q('#hud-m-mp-text');
    this.elEnhBadge = q('#hud-enhance-badge');
    this.elAtkLine = q('#hud-atk-line');
    this.elAwkFill = q('#hud-awakening-fill');
    this.elDodgeChip = q('#hud-dodge-chip');
    this.elPdodgeChip = q('#hud-pdodge-chip');
    this.elRoomBadge = q('#hud-room-badge');
    this.elWaveBadge = q('#hud-wave-badge');
    this.elEnemyBadge = q('#hud-enemy-badge');
    this.elWaveBanner = q('#hud-wave-banner');
    this.elObjPill = q('#hud-objective-pill');
    this.elGoBanner = q('#hud-go-banner');
    this.elGoTitle = q('#hud-go-title');
    this.elGoSub = q('#hud-go-sub');
    this.elCoachPill = q('#hud-coach-pill');
    this.elCoachText = q('#hud-coach-text');
    this.elCoachDismiss = q<HTMLButtonElement>('#hud-coach-dismiss');
    this.elChallenge = q('#hud-challenge');
    this.elTutorialBox = q('#hud-tutorial');
    this.elTutorialToggle = q<HTMLButtonElement>('#hud-tutorial-toggle');
    this.elTutorialStep = q('#hud-tutorial-step');
    this.elTutorialText = q('#hud-tutorial-text');
    this.elPotHpBtn = q('#hud-pot-hp');
    this.elPotMpBtn = q('#hud-pot-mp');
    this.elPotHpKey = q('#hud-pot-hp-key');
    this.elPotMpKey = q('#hud-pot-mp-key');
    this.elPotHpCnt = q('#hud-pot-hp-cnt');
    this.elPotMpCnt = q('#hud-pot-mp-cnt');
    this.elKbHint = q('#hud-kb-hint');
    this.elMultBadge = q('#hud-mult-badge');
    this.elAudioBtn = q<HTMLButtonElement>('#hud-audio-btn');
    this.elAudioIco = q('#hud-audio-ico');
    this.elAudioLbl = q('#hud-audio-lbl');
    this.elPauseBtn = q<HTMLButtonElement>('#hud-pause-btn');
    this.elPauseLbl = q('#hud-pause-lbl');
    this.elFsBtn = q<HTMLButtonElement>('#hud-fullscreen-btn');
    this.elFsLbl = q('#hud-fs-lbl');
    this.elComboBox = q('#hud-combo-box');
    this.elRankLetter = q('#hud-rank-letter');
    this.elComboCount = q('#hud-combo-count');
    this.elFeverPill = q('#hud-fever-pill');
    this.elMkPill = q('#hud-multikill-pill');
    this.elBossWrap = q('#hud-boss-wrap');
    this.elBossIntro = q('#hud-boss-intro');
    this.elBossIntroName = q('#hud-boss-intro-name');
    this.elBossIntroSub = q('#hud-boss-intro-sub');
    this.elTrainingBar = q('#hud-training-bar');
    this.elTrDps = q('#hud-tr-dps');
    this.elTrLast = q('#hud-tr-last');
    this.elTrPeak = q('#hud-tr-peak');
    this.elTrCombo = q('#hud-tr-combo');
    this.elTrMoveBtn = q<HTMLButtonElement>('#hud-tr-move-btn');
    this.elBondWrap = q('#hud-bond-wrap');
    this.elMobileBondWrap = q('#hud-bond-mobile');
    this.elCutin = q('#hud-cutin');
    this.elCutinTitle = q('#hud-cutin-title');
    this.elCutinDismiss = q<HTMLButtonElement>('#hud-cutin-dismiss');
    this.elPerfBadge = q('#hud-perf-badge');
    this.elSkillDock = q('#hud-skill-dock');
    this.elContraBar = q('#hud-contra-bar');
    this.elContraLives = q('#hud-contra-lives');
    this.elContraWeapon = q('#hud-contra-weapon');
    this.elContraBarrier = q('#hud-contra-barrier');
    this.elContraProgFill = q('#hud-contra-prog-fill');
    this.elContraCheckpoint = q('#hud-contra-checkpoint');
    this.elContraScore = q('#hud-contra-score');
    this.elContraSwapBtn = q<HTMLButtonElement>('#hud-contra-swap-btn');
    this.elContraBombBtn = q<HTMLButtonElement>('#hud-contra-bomb-btn');
    this.elP2Pill = q('#hud-p2-pill');
    this.elModStrip = q('#hud-mod-strip');

    this.skillSlots = this.classDef.skills.map((sk) => {
      const btn = q<HTMLButtonElement>(`[data-skill-key="${sk.key}"]`);
      const isAwk = Boolean(sk.requiresAwakening) || sk.key === '5';
      return {
        key: sk.key,
        moveId: sk.moveId,
        cd: sk.cd,
        mp: sk.mp,
        isAwk,
        btn,
        keyTag: q(`[data-skill-key-label="${sk.key}"]`),
        sweepEl: q(`[data-cd-sweep="${sk.key}"]`),
        overlay: q(`[data-cd-overlay="${sk.key}"]`),
        costEl: q(`[data-skill-cost="${sk.key}"]`),
        lastOnCd: false,
        lastLowMp: false,
        lastAwkReady: false,
        lastCdPct: 0,
        lastAwkPct: '',
        lastCostText: isAwk ? '0%' : `${sk.mp}MP`,
        lastCdVisible: false,
        lastCdText: '',
        pressTimer: null,
        castTimer: null,
        rejectTimer: null,
        readyTimer: null,
      };
    });

    for (const slot of this.skillSlots) {
      slot.btn?.addEventListener('click', () => {
        this.triggerButtonPress(slot.key);
        this.handlers.onSkillClick(slot.key);
      });
    }
    this.elPotHpBtn?.addEventListener('click', () => {
      this.triggerButtonPress('pot-hp');
      this.handlers.onUsePotion('hp');
    });
    this.elPotMpBtn?.addEventListener('click', () => {
      this.triggerButtonPress('pot-mp');
      this.handlers.onUsePotion('mp');
    });
    this.elAudioBtn?.addEventListener('click', () => {
      this.handlers.onToggleAudio();
    });
    this.elPauseBtn?.addEventListener('click', () => {
      this.handlers.onPause();
    });
    this.elFsBtn?.addEventListener('click', () => {
      this.handlers.onToggleFullscreen?.();
    });
    q('#hud-tutorial-skip')?.addEventListener('click', () => {
      this.handlers.onSkipTutorial?.();
    });
    this.elTutorialToggle?.addEventListener('click', () => {
      this.overlays.toggleTutorialCollapsed();
      this.applyTutorialCollapse();
    });
    this.elCutinDismiss?.addEventListener('click', () => {
      this.dismissCutIn();
    });
    this.elCoachDismiss?.addEventListener('click', () => {
      if (this.lastCoachText) {
        this.overlays.dismissCoach(this.lastCoachText);
      }
      if (this.elCoachPill) {
        this.lastCoachClass = 'hud-coach-pill ui-hidden';
        this.elCoachPill.className = this.lastCoachClass;
      }
    });
    this.elContraSwapBtn?.addEventListener('click', () => {
      this.handlers.onSwapWeapon?.();
    });
    this.elContraBombBtn?.addEventListener('click', () => {
      this.handlers.onNovaBomb?.();
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-training-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.trainingAction as TrainingHudAction | undefined;
        if (action) this.handlers.onTrainingAction?.(action);
      });
    });
  }

  /** Challenge-mode stopwatch / stage label; null hides it (respects HudOverlayManager single-slot gate). */
  setChallengeText(text: string | null): void {
    this.challengeTextRaw = text;
    const el = this.elChallenge;
    if (!el) return;
    if (!text) {
      if (this.lastChallengeText !== '') {
        this.lastChallengeText = '';
        el.textContent = '';
      }
      if (this.lastChallengeVisible) {
        this.lastChallengeVisible = false;
        el.classList.add('ui-hidden');
      }
      return;
    }
    if (text !== this.lastChallengeText) {
      this.lastChallengeText = text;
      el.textContent = text;
    }
    const wantShow = this.lastChallengeAllowed;
    if (wantShow !== this.lastChallengeVisible) {
      this.lastChallengeVisible = wantShow;
      el.classList.toggle('ui-hidden', !wantShow);
    }
  }

  /** First-run guidance card; null hides it (also suppressed during Iron Assault mode). */
  setTutorial(step: { index: number; total: number; text: string } | null): void {
    const effective = this.contraModeActive ? null : step;
    this.tutorialActive = Boolean(effective);
    const box = this.elTutorialBox;
    if (!box) return;
    if (!effective) {
      if (!box.classList.contains('ui-hidden')) box.classList.add('ui-hidden');
      return;
    }
    const minimalPrompts =
      typeof document !== 'undefined' && document.documentElement.dataset.minimalPrompts === '1';
    this.overlays.syncMinimalPrompts(minimalPrompts);
    this.applyTutorialCollapse();
    const label = t('hud.tutorialStep', { step: effective.index + 1, total: effective.total });
    if (this.elTutorialStep && this.elTutorialStep.textContent !== label) {
      this.elTutorialStep.textContent = label;
    }
    if (this.elTutorialText && this.elTutorialText.textContent !== effective.text) {
      this.elTutorialText.textContent = effective.text;
    }
    if (box.classList.contains('ui-hidden')) box.classList.remove('ui-hidden');
  }

  private mountBossSkeleton(
    bossWrap: HTMLElement,
    name: string,
    portraitUrl: string,
    hasToughness: boolean,
  ): CachedBossDom {
    bossWrap.innerHTML = `
      <div class="boss-bar-card">
        <img class="boss-portrait-mini" src="${esc(portraitUrl)}" alt="" />
        <div class="boss-bar-body">
          <div class="boss-bar-head">
            <span class="boss-name-wrap"><span data-boss-name>${esc(name)}</span><span class="badge-pill boss-phase-badge ui-hidden" data-boss-phase></span></span>
            <span class="boss-hp-text" data-boss-hp-text></span>
          </div>
          <div class="boss-hp-track">
            <div class="boss-hp-under" style="opacity:0.65"></div>
            <div class="boss-hp-top"></div>
          </div>
          <div class="boss-total-hp-track" aria-hidden="true">
            <div class="boss-total-hp-fill" data-boss-total-fill></div>
            <span class="boss-phase-tick t50" data-boss-tick-50></span>
            <span class="boss-phase-tick t25" data-boss-tick-25></span>
          </div>
          <div class="hud-boss-armor is-hidden" id="hud-boss-armor" aria-label="${esc(t('assault.hud.armorCore'))}">
            <div class="hud-boss-armor-fill" data-boss-armor-fill></div>
          </div>
          ${
            hasToughness
              ? `<div class="boss-toughness-track" data-boss-tough-track>
                  <div class="boss-toughness-fill" data-boss-tough-fill></div>
                  <span class="boss-toughness-label" data-boss-tough-label></span>
                </div>`
              : ''
          }
        </div>
      </div>
    `;
    return {
      card: bossWrap.querySelector<HTMLElement>('.boss-bar-card')!,
      nameText: bossWrap.querySelector<HTMLElement>('[data-boss-name]')!,
      phaseBadge: bossWrap.querySelector<HTMLElement>('[data-boss-phase]')!,
      hpText: bossWrap.querySelector<HTMLElement>('[data-boss-hp-text]')!,
      hpUnder: bossWrap.querySelector<HTMLElement>('.boss-hp-under')!,
      hpTop: bossWrap.querySelector<HTMLElement>('.boss-hp-top')!,
      totalHpFill: bossWrap.querySelector<HTMLElement>('[data-boss-total-fill]'),
      tick50: bossWrap.querySelector<HTMLElement>('[data-boss-tick-50]'),
      tick25: bossWrap.querySelector<HTMLElement>('[data-boss-tick-25]'),
      toughTrack: bossWrap.querySelector<HTMLElement>('[data-boss-tough-track]'),
      toughFill: bossWrap.querySelector<HTMLElement>('[data-boss-tough-fill]'),
      toughLabel: bossWrap.querySelector<HTMLElement>('[data-boss-tough-label]'),
      armorTrack: bossWrap.querySelector<HTMLElement>('#hud-boss-armor'),
      armorFill: bossWrap.querySelector<HTMLElement>('[data-boss-armor-fill]'),
      lastBroken: false,
      lastPhase: 1,
      lastHpText: '',
      lastTopColor: '',
      lastUnderColor: '',
      lastTopPct: '',
      lastTotalPctInt: -1,
      lastToughPct: '',
      lastToughLabel: '',
      lastToughBroken: false,
      lastArmorVisible: false,
      lastArmorPct: '',
    };
  }

  private mountPillarSkeleton(bossWrap: HTMLElement): CachedPillarDom {
    bossWrap.innerHTML = `
      <div class="boss-bar-card" style="border-color:#b46bff">
        <div style="font-size:24px">🔮</div>
        <div style="flex:1">
          <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
            <span data-pillar-title style="font-weight:900;color:#e5c8ff">裂隙魔碑 · 击碎以召唤异界秘藏</span>
            <span data-pillar-hp style="color:#d1a6ff"></span>
          </div>
          <div class="boss-hp-track">
            <div class="boss-hp-top" data-pillar-fill style="width:100%;background:linear-gradient(90deg,#8f3fff,#ffd24c)"></div>
          </div>
        </div>
      </div>
    `;
    return {
      titleEl: bossWrap.querySelector<HTMLElement>('[data-pillar-title]')!,
      hpText: bossWrap.querySelector<HTMLElement>('[data-pillar-hp]')!,
      fillEl: bossWrap.querySelector<HTMLElement>('[data-pillar-fill]')!,
      lastActivated: false,
      lastHpText: '',
      lastPct: '',
    };
  }

  update(snap: GameSnapshot): void {
    const p = snap.player;
    if (!p) return;

    const hpPct = `${Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100)).toFixed(1)}%`;
    const mpPct = `${Math.max(0, Math.min(100, (p.mp / Math.max(1, p.maxMp)) * 100)).toFixed(1)}%`;
    const hpInt = Math.ceil(p.hp);
    const mpInt = Math.ceil(p.mp);

    if (hpPct !== this.lastHpPct) {
      this.lastHpPct = hpPct;
      if (this.elHpFill) this.elHpFill.style.height = hpPct;
      if (this.elMHpFill) this.elMHpFill.style.width = hpPct;
    }
    if (mpPct !== this.lastMpPct) {
      this.lastMpPct = mpPct;
      if (this.elMpFill) this.elMpFill.style.height = mpPct;
      if (this.elMMpFill) this.elMMpFill.style.width = mpPct;
    }
    if (hpInt !== this.lastHpInt) {
      this.lastHpInt = hpInt;
      const s = String(hpInt);
      if (this.elHpText) this.elHpText.textContent = s;
      if (this.elMHpText) this.elMHpText.textContent = s;
    }
    if (mpInt !== this.lastMpInt) {
      this.lastMpInt = mpInt;
      const s = String(mpInt);
      if (this.elMpText) this.elMpText.textContent = s;
      if (this.elMMpText) this.elMMpText.textContent = s;
    }

    if (p.weaponEnhanceLevel !== this.lastEnh) {
      this.lastEnh = p.weaponEnhanceLevel;
      if (this.elEnhBadge) this.elEnhBadge.textContent = `+${p.weaponEnhanceLevel}`;
    }

    if (this.elAtkLine) {
      const asp = getAspectDef(snap.aspectId);
      const aspSuffix = asp ? ` · ⚒️${asp.name}` : '';
      const want = `ATK ${Math.round(p.atk)} · 暴击 ${Math.round(p.critRate * 100)}%${aspSuffix}`;
      if (want !== this.lastAtkLine) {
        this.lastAtkLine = want;
        this.elAtkLine.textContent = want;
      }
    }

    const awkInt = Math.max(0, Math.min(100, Math.floor(p.awakeningCharge)));
    const awkPct = `${awkInt}%`;
    if (awkPct !== this.lastAwkPct) {
      this.lastAwkPct = awkPct;
      if (this.elAwkFill) this.elAwkFill.style.width = awkPct;
    }

    if (this.elDodgeChip) {
      const dodgeCd = p.dodgeCooldown ?? 0;
      const onCd = dodgeCd > 0.05;
      if (onCd !== this.lastDodgeOnCd) {
        this.lastDodgeOnCd = onCd;
        this.elDodgeChip.classList.toggle('on-cd', onCd);
        this.elDodgeChip.classList.toggle('is-ready', !onCd);
      }
      const want = onCd ? t('hud.dodgeCd', { sec: dodgeCd.toFixed(1) }) : t('hud.dodgeReady');
      if (want !== this.lastDodgeText) {
        this.lastDodgeText = want;
        this.elDodgeChip.textContent = want;
      }
    }

    if (this.elPdodgeChip) {
      const pdTimer = p.perfectDodgeBuffTimer ?? 0;
      const visible = pdTimer > 0.05;
      if (visible !== this.lastPdVisible) {
        this.lastPdVisible = visible;
        this.elPdodgeChip.classList.toggle('ui-hidden', !visible);
      }
      if (visible) {
        const want = `${t('hud.pdodge')} (${pdTimer.toFixed(1)}s)`;
        if (want !== this.lastPdText) {
          this.lastPdText = want;
          this.elPdodgeChip.textContent = want;
        }
      }
    }

    // Room, wave, enemies & audio toggle
    const loc = getLocale();
    const isEn = loc === 'en-US';
    const isTraining = Boolean(snap.training) || snap.roomMode === 'training';
    if (this.elRoomBadge) {
      const chal = this.challengeTextRaw ?? '';
      const isBossRush = chal.includes('👑') || chal.includes('Boss Rush') || chal.includes('首领连战');
      const isTimeTrial = !isBossRush && (Boolean(chal) || snap.layer >= LAYERS_PER_ACT);
      const base = isTraining
        ? t('hud.roomTraining')
        : snap.contra
          ? isEn
            ? `Iron Assault S${snap.contra.stageIndex}`
            : `铁壁突袭 第 ${snap.contra.stageIndex} 关`
          : snap.roomMode === 'hero_trial'
            ? t('hud.roomTrialTower', { floor: Math.max(1, snap.layer + 1) })
            : isBossRush
              ? t('hud.roomBossRush')
              : isTimeTrial && Boolean(chal)
                ? t('hud.roomTimeTrial')
                : snap.endlessDepth > 0
                  ? t('hud.endlessDepth', { depth: snap.endlessDepth })
                  : isEn
                    ? t('hud.actRoom', { act: snap.act, layer: Math.min(snap.layer + 1, LAYERS_PER_ACT) })
                    : `第 ${snap.act} 幕 · ${Math.min(snap.layer + 1, LAYERS_PER_ACT)}/${LAYERS_PER_ACT}`;
      const themeSuffix =
        !isTraining && !snap.contra && snap.roomMode !== 'hero_trial' && !chal && snap.roomTheme
          ? ` · ${ROOM_THEME_TAG[snap.roomTheme]}`
          : '';
      const want = `${base}${themeSuffix}`;
      if (want !== this.lastRoomBadge) {
        this.lastRoomBadge = want;
        this.elRoomBadge.textContent = want;
      }
    }

    // Iron Assault Arcade HUD Strip (strictly cached & dirty-checked; single-line top center row)
    const isContra = Boolean(snap.contra);
    if (isContra !== this.contraModeActive) {
      this.contraModeActive = isContra;
      if (isContra && this.elTutorialBox && !this.elTutorialBox.classList.contains('ui-hidden')) {
        this.tutorialActive = false;
        this.elTutorialBox.classList.add('ui-hidden');
      }
    }
    if (this.elContraBar) {
      const c = snap.contra ?? null;
      const showContra = Boolean(c);
      if (showContra !== this.lastContraVisible) {
        this.lastContraVisible = showContra;
        this.elContraBar.classList.toggle('is-hidden', !showContra);
      }
      if (c) {
        const livesText = `❤️ ×${c.lives}`;
        if (this.elContraLives && livesText !== this.lastContraLives) {
          this.lastContraLives = livesText;
          this.elContraLives.textContent = livesText;
        }
        const wDef = c.weapon ? CONTRA_WEAPON_DEFS[c.weapon] : null;
        const wText = wDef
          ? `${wDef.label}${c.weaponLevel >= 2 ? ' Lv.2' : ''}`
          : isEn
            ? 'Base'
            : '基础武器';
        const wColor = wDef ? wDef.color : '#ffd966';
        if (this.elContraWeapon) {
          if (wText !== this.lastContraWeapon) {
            this.lastContraWeapon = wText;
            this.elContraWeapon.textContent = wText;
          }
          if (wColor !== this.lastContraWeaponColor) {
            this.lastContraWeaponColor = wColor;
            this.elContraWeapon.style.borderColor = wColor;
            this.elContraWeapon.style.color = wColor;
          }
        }
        if (this.elContraBarrier) {
          const hasBarrier = c.barrierTimer > 0.05;
          if (hasBarrier !== this.lastContraBarrierVisible) {
            this.lastContraBarrierVisible = hasBarrier;
            this.elContraBarrier.classList.toggle('is-hidden', !hasBarrier);
          }
          if (hasBarrier) {
            const bText = `🛡️ ${c.barrierTimer.toFixed(1)}s`;
            if (bText !== this.lastContraBarrierText) {
              this.lastContraBarrierText = bText;
              this.elContraBarrier.textContent = bText;
            }
          }
        }
        const quantPct = Math.min(100, Math.max(0, Math.round(c.progressPct / 2) * 2));
        if (this.elContraProgFill && quantPct !== this.lastContraProgPct) {
          this.lastContraProgPct = quantPct;
          this.elContraProgFill.style.width = `${quantPct}%`;
        }
        const cpText = c.bossActive ? '🚨 BOSS' : `💀 ${c.progressPct}%`;
        if (this.elContraCheckpoint && cpText !== this.lastContraCheckpoint) {
          this.lastContraCheckpoint = cpText;
          this.elContraCheckpoint.textContent = cpText;
        }
        if (this.elContraScore && c.score !== this.lastContraScore) {
          this.lastContraScore = c.score;
          this.elContraScore.textContent = `SCORE ${c.score.toLocaleString()}`;
        }
        if (this.elContraSwapBtn) {
          const resMeta = c.reserveWeapon ? CONTRA_POWERUP_META[c.reserveWeapon] : null;
          const swapText = resMeta ? `备:${resMeta.shortBadge}[R]` : '备:--';
          const swapDis = !resMeta;
          if (swapText !== this.lastContraSwapText) {
            this.lastContraSwapText = swapText;
            this.elContraSwapBtn.textContent = swapText;
          }
          if (swapDis !== this.lastContraSwapDisabled) {
            this.lastContraSwapDisabled = swapDis;
            this.elContraSwapBtn.disabled = swapDis;
            this.elContraSwapBtn.classList.toggle('is-empty', swapDis);
          }
        }
        if (this.elContraBombBtn) {
          const bombs = c.novaBombs ?? 0;
          const bombText = `💣×${bombs}[B]`;
          const bombEmpty = bombs <= 0;
          if (bombText !== this.lastContraBombText) {
            this.lastContraBombText = bombText;
            this.elContraBombBtn.textContent = bombText;
          }
          if (bombEmpty !== this.lastContraBombEmpty) {
            this.lastContraBombEmpty = bombEmpty;
            this.elContraBombBtn.disabled = bombEmpty;
            this.elContraBombBtn.classList.toggle('is-empty', bombEmpty);
          }
        }
      }
    }

    // 2P Co-op Partner Compact Pill (zero querySelector, dirty-checked)
    if (this.elP2Pill) {
      const p2 = snap.coopPartner ?? null;
      const showP2 = Boolean(p2);
      if (showP2 !== this.lastP2Visible) {
        this.lastP2Visible = showP2;
        this.elP2Pill.classList.toggle('is-hidden', !showP2);
      }
      if (p2) {
        const isDown = !p2.alive;
        if (isDown !== this.lastP2Down) {
          this.lastP2Down = isDown;
          this.elP2Pill.classList.toggle('is-down', isDown);
        }
        const hpPctP2 = Math.max(0, Math.min(100, Math.round((p2.hp / Math.max(1, p2.maxHp)) * 100)));
        const modeIcon = p2.controlMode === 'local_2p' ? '🎮' : '🤖';
        const p2Text = isDown
          ? `${modeIcon} P2 复苏 ${p2.reviveTimer.toFixed(0)}s`
          : `${modeIcon} P2 HP ${hpPctP2}%`;
        if (p2Text !== this.lastP2Text) {
          this.lastP2Text = p2Text;
          this.elP2Pill.textContent = p2Text;
        }
      }
    }

    // Active Relics & Endless Mutators Mod Strip (rebuilt ONLY on signature change; hidden on mobile during Boss/Assault)
    const isMobileViewport = Boolean(this.stageShell?.classList.contains('is-mobile'));
    if (this.elModStrip) {
      const relics = snap.activeRelicIds ?? [];
      const muts = snap.activeMutators ?? [];
      const showMod =
        (relics.length > 0 || muts.length > 0) &&
        !(isMobileViewport && (Boolean(snap.boss) || isContra));
      if (showMod !== this.lastModVisible) {
        this.lastModVisible = showMod;
        this.elModStrip.classList.toggle('is-hidden', !showMod);
      }
      if (showMod) {
        const sig = `${relics.join(',')}|${muts.map((m) => m.id).join(',')}`;
        if (sig !== this.lastModSig) {
          this.lastModSig = sig;
          const chips: string[] = [];
          for (const rid of relics.slice(0, 4)) {
            const def = getRelicDef(rid);
            if (def) chips.push(`<span class="hud-mod-chip" aria-label="${esc(def.name)}">${def.icon} ${esc(def.name)}</span>`);
          }
          for (const m of muts.slice(0, 3)) {
            chips.push(`<span class="hud-mod-chip" style="border-color:${m.color}" aria-label="${esc(m.name)}">${m.icon} ${esc(m.name)}</span>`);
          }
          this.elModStrip.innerHTML = chips.join('');
        }
      }
    }
    if (this.elWaveBadge) {
      const wantWave = isEn
        ? t('hud.wave', { current: snap.waveIndex, total: snap.totalWaves })
        : `第 ${snap.waveIndex}/${snap.totalWaves} 波`;
      if (wantWave !== this.lastWaveBadge) {
        this.lastWaveBadge = wantWave;
        this.elWaveBadge.textContent = wantWave;
      }
    }
    if (this.elEnemyBadge) {
      const wantEnemy = isEn
        ? t('hud.enemiesLeft', { count: snap.enemiesAlive })
        : `魔物 ${snap.enemiesAlive}`;
      if (wantEnemy !== this.lastEnemyBadge) {
        this.lastEnemyBadge = wantEnemy;
        this.elEnemyBadge.textContent = wantEnemy;
      }
    }

    // Centralized overlay arbitration (Ult auto-collapse + single-slot mobile banners)
    const ultBannerPref =
      typeof document !== 'undefined' ? (document.documentElement.dataset.ultBanner ?? 'auto') : 'auto';
    const minimalPrompts =
      typeof document !== 'undefined' && document.documentElement.dataset.minimalPrompts === '1';
    this.overlays.syncMinimalPrompts(minimalPrompts);

    const cutinTimerActive = snap.awakeningCutInTimer > 0 && ultBannerPref !== 'off';
    const { shouldAutoCollapse } = this.overlays.syncCutInTimer(cutinTimerActive);
    if (shouldAutoCollapse) {
      this.applyTutorialCollapse();
      if (this.lastCoachText) {
        this.overlays.dismissCoach(this.lastCoachText);
      }
    } else if (this.tutorialActive) {
      this.applyTutorialCollapse();
    }
    const showCutin = cutinTimerActive && !this.overlays.isCutInDismissed();
    const bossKey = snap.boss ? `${snap.boss.id}:${snap.boss.name}` : null;
    const showBossIntro = this.overlays.syncBossIntro(bossKey, showCutin);

    const nav = snap.navigation;
    const trial = snap.roomTrial ?? null;
    const objText = nav?.objectiveText ?? '';
    const waveWant = snap.waveBannerTimer > 0 && Boolean(snap.waveBannerText) && !(isMobileViewport && showBossIntro);
    const mkWant = Boolean(snap.multiKill && snap.multiKill.timer > 0);
    const rawCoachHint = snap.coachHint ?? null;
    if (rawCoachHint) {
      this.overlays.clearCoachDismissIfChanged(rawCoachHint.text);
    }
    const coachCandidate =
      rawCoachHint &&
      (!minimalPrompts || rawCoachHint.tone === 'warn') &&
      !this.overlays.isCoachDismissed(rawCoachHint.text) &&
      (!waveWant || rawCoachHint.tone === 'warn')
        ? rawCoachHint
        : null;

    const slots = this.overlays.resolveCenterStack({
      isMobile: isMobileViewport,
      cutinVisible: showCutin,
      bossIntroVisible: showBossIntro,
      tutorialVisible: this.tutorialActive,
      tutorialCollapsed: this.overlays.isTutorialCollapsed(),
      minimalPrompts,
      suppressObjective: isContra || Boolean(snap.boss) || isTraining,
      trainingActive: isTraining,
      want: {
        multikill: mkWant,
        'wave-banner': waveWant,
        coach: Boolean(coachCandidate),
        challenge: Boolean(this.challengeTextRaw),
        objective: Boolean(objText || trial),
      },
    });

    if (this.elWaveBanner) {
      const showBanner = slots['wave-banner'];
      if (showBanner !== this.lastWaveBannerVisible) {
        this.lastWaveBannerVisible = showBanner;
        this.elWaveBanner.classList.toggle('ui-hidden', !showBanner);
      }
      if (showBanner && snap.waveBannerText !== this.lastWaveBannerText) {
        this.lastWaveBannerText = snap.waveBannerText;
        this.elWaveBanner.textContent = snap.waveBannerText;
      }
    }

    if (this.elObjPill) {
      const showObj = slots.objective;
      if (showObj) {
        const sig = `${objText}|${trial ? `${trial.label}:${trial.progress}:${trial.completed ? 1 : 0}:${trial.failed ? 1 : 0}` : ''}`;
        if (sig !== this.lastObjSig) {
          this.lastObjSig = sig;
          const trialHtml = trial
            ? `<span class="hud-trial-chip ${trial.completed ? 'is-done' : trial.failed ? 'is-fail' : 'is-active'}">${
                trial.completed
                  ? `✓ 试炼达成 · ${esc(trial.label)}`
                  : trial.failed
                    ? `✕ ${esc(trial.label)}`
                    : `🎯 ${esc(trial.label)}${trial.progress ? ` (${esc(trial.progress)})` : ''}`
              }</span>`
            : '';
          this.elObjPill.innerHTML = `${objText ? `<span class="hud-obj-text">${esc(objText)}</span>` : ''}${trialHtml}`;
        }
        const hasBoss = Boolean(snap.boss || (snap.pillar && !snap.pillar.cleared));
        const isCleared = nav?.phase === 'cleared';
        if (hasBoss !== this.lastObjHasBoss) {
          this.lastObjHasBoss = hasBoss;
          this.elObjPill.classList.toggle('has-boss', hasBoss);
        }
        if (isCleared !== this.lastObjCleared) {
          this.lastObjCleared = isCleared;
          this.elObjPill.classList.toggle('is-cleared', isCleared);
        }
        if (!this.lastObjVisible) {
          this.lastObjVisible = true;
          this.elObjPill.classList.remove('ui-hidden');
        }
      } else if (this.lastObjVisible) {
        this.lastObjVisible = false;
        this.lastObjSig = '';
        this.elObjPill.classList.add('ui-hidden');
      }
    }

    if (this.elChallenge) {
      const showChal = slots.challenge;
      this.lastChallengeAllowed = showChal;
      if (showChal !== this.lastChallengeVisible) {
        this.lastChallengeVisible = showChal;
        this.elChallenge.classList.toggle('ui-hidden', !showChal);
      }
    }

    // Non-occluding Boss Intro Top Nameplate (<=40px, ribbon-top slot, yields to Ult cut-in)
    if (this.elBossIntro) {
      const showIntro = showBossIntro;
      if (showIntro !== this.lastBossIntroVisible) {
        this.lastBossIntroVisible = showIntro;
        this.elBossIntro.classList.toggle('ui-hidden', !showIntro);
      }
      if (showIntro && snap.boss) {
        const bName = snap.boss.name;
        const bSub = snap.boss.subtitle || t('hud.bossIntro');
        if (this.elBossIntroName && bName !== this.lastBossIntroName) {
          this.lastBossIntroName = bName;
          this.elBossIntroName.textContent = bName;
        }
        if (this.elBossIntroSub && bSub !== this.lastBossIntroSub) {
          this.lastBossIntroSub = bSub;
          this.elBossIntroSub.textContent = bSub;
        }
      }
    }

    // Training Arena live DPS & dummy control dock (0% playfield overlap)
    if (this.elTrainingBar) {
      const tr = snap.training ?? null;
      const showTr = Boolean(tr);
      if (showTr !== this.lastTrainingVisible) {
        this.lastTrainingVisible = showTr;
        this.elTrainingBar.classList.toggle('ui-hidden', !showTr);
      }
      if (tr) {
        const dpsInt = Math.round(tr.rollingDps);
        const lastInt = Math.round(tr.lastHit);
        const peakInt = Math.round(tr.peakHit);
        const comboInt = Math.round(tr.maxCombo);
        if (this.elTrDps && dpsInt !== this.lastTrDps) {
          this.lastTrDps = dpsInt;
          this.elTrDps.textContent = `${t('training.dps')} ${dpsInt}`;
        }
        if (this.elTrLast && lastInt !== this.lastTrLast) {
          this.lastTrLast = lastInt;
          this.elTrLast.textContent = `${t('training.lastHit')} ${lastInt}`;
        }
        if (this.elTrPeak && peakInt !== this.lastTrPeak) {
          this.lastTrPeak = peakInt;
          this.elTrPeak.textContent = `${t('training.peakHit')} ${peakInt}`;
        }
        if (this.elTrCombo && comboInt !== this.lastTrCombo) {
          this.lastTrCombo = comboInt;
          this.elTrCombo.textContent = `${t('training.maxCombo')} ${comboInt}`;
        }
        if (this.elTrMoveBtn && tr.dummyMoving !== this.lastTrMoving) {
          this.lastTrMoving = tr.dummyMoving;
          this.elTrMoveBtn.classList.toggle('is-active', tr.dummyMoving);
          this.elTrMoveBtn.textContent = tr.dummyMoving
            ? t('training.moveDummyOn')
            : t('training.moveDummyOff');
        }
      }
    }

    if (this.elGoBanner) {
      const showGo = Boolean(nav?.showGoBanner) && !(isMobileViewport && showCutin);
      if (showGo !== this.lastGoVisible) {
        this.lastGoVisible = showGo;
        this.elGoBanner.classList.toggle('ui-hidden', !showGo);
      }
      if (showGo && nav) {
        const dirLeft = nav.goDirection === 'left';
        const isClear = nav.phase === 'cleared';
        if (dirLeft !== this.lastGoDirLeft) {
          this.lastGoDirLeft = dirLeft;
          this.elGoBanner.classList.toggle('dir-left', dirLeft);
          this.elGoBanner.dataset.hudSlot = dirLeft ? 'rail-l' : 'rail-r';
        }
        if (isClear !== this.lastGoClear) {
          this.lastGoClear = isClear;
          this.elGoBanner.classList.toggle('is-clear', isClear);
        }
        if (this.elGoTitle && nav.goTitle !== this.lastGoTitle) {
          this.lastGoTitle = nav.goTitle;
          this.elGoTitle.textContent = nav.goTitle;
        }
        if (this.elGoSub && nav.goSubtitle !== this.lastGoSub) {
          this.lastGoSub = nav.goSubtitle;
          this.elGoSub.textContent = nav.goSubtitle;
        }
      }
    }

    if (this.elCoachPill) {
      const hint = slots.coach ? coachCandidate : null;
      const wantClass = hint ? `hud-coach-pill tone-${hint.tone}` : 'hud-coach-pill ui-hidden';
      if (wantClass !== this.lastCoachClass) {
        this.lastCoachClass = wantClass;
        this.elCoachPill.className = wantClass;
      }
      if (hint && hint.text !== this.lastCoachText) {
        this.lastCoachText = hint.text;
        if (this.elCoachText) this.elCoachText.textContent = hint.text;
      }
    }

    const potHpPulse = Boolean(!this.tutorialActive && snap.coachHint?.target === 'pot-hp');
    if (potHpPulse !== this.lastPotHpPulse) {
      this.lastPotHpPulse = potHpPulse;
      this.elPotHpBtn?.classList.toggle('guide-pulse', potHpPulse);
    }

    const multText = `×${snap.extractionMult.toFixed(1)}`;
    if (multText !== this.lastMultText) {
      this.lastMultText = multText;
      if (this.elMultBadge) this.elMultBadge.textContent = multText;
    }

    if (this.elAudioBtn) {
      const wantAudioText = snap.audioMode === 'flow' ? t('title.audioFlow') : t('title.audioSynth');
      if (wantAudioText !== this.lastAudioText) {
        this.lastAudioText = wantAudioText;
        this.elAudioBtn.setAttribute('aria-label', wantAudioText);
        if (this.elAudioIco) this.elAudioIco.textContent = snap.audioMode === 'flow' ? '🎵' : '🎹';
        if (this.elAudioLbl) this.elAudioLbl.textContent = wantAudioText.replace(/^[^\s]+\s*/, '');
      }
      if (snap.audioMode !== this.lastAudioMode) {
        this.lastAudioMode = snap.audioMode;
        this.elAudioBtn.classList.toggle('is-synth', snap.audioMode === 'synth');
      }
    }
    if (this.elPauseBtn) {
      const wantPause = t('hud.pause');
      if (wantPause !== this.lastPauseText) {
        this.lastPauseText = wantPause;
        this.elPauseBtn.setAttribute('aria-label', wantPause);
        if (this.elPauseLbl) this.elPauseLbl.textContent = wantPause;
      }
    }
    if (this.elFsBtn) {
      const wantFs = t('hud.fullscreen');
      if (wantFs !== this.lastFsText) {
        this.lastFsText = wantFs;
        this.elFsBtn.setAttribute('aria-label', wantFs);
        if (this.elFsLbl) this.elFsLbl.textContent = wantFs;
      }
    }

    // Combo, Rank & Live Fever Indicator
    if (this.elRankLetter && snap.comboRank !== this.lastRank) {
      this.lastRank = snap.comboRank;
      this.elRankLetter.textContent = snap.comboRank;
      this.elRankLetter.style.color = getRankColor(snap.comboRank);
    }
    if (this.elComboCount && (snap.comboCount !== this.lastComboCount || loc !== this.lastComboLocale)) {
      this.lastComboCount = snap.comboCount;
      this.lastComboLocale = loc;
      this.elComboCount.textContent = t('hud.combo', { count: snap.comboCount });
    }
    const fever = snap.fever;
    const feverTier = fever?.tier ?? 0;
    if (this.elComboBox && feverTier !== this.lastFeverTier) {
      this.lastFeverTier = feverTier;
      this.elComboBox.dataset.feverTier = String(feverTier);
    }
    if (this.elFeverPill) {
      const showFever = Boolean(fever && fever.tier >= 1);
      if (showFever !== this.lastFeverVisible) {
        this.lastFeverVisible = showFever;
        this.elFeverPill.classList.toggle('ui-hidden', !showFever);
      }
      if (showFever && fever) {
        const txt = `🔥 ${fever.label} · ${fever.shortLabel}`;
        if (txt !== this.lastFeverText) {
          this.lastFeverText = txt;
          this.elFeverPill.textContent = txt;
        }
        if (fever.color !== this.lastFeverColor) {
          this.lastFeverColor = fever.color;
          this.elFeverPill.style.color = fever.color;
          this.elFeverPill.style.borderColor = fever.color;
        }
      }
    }

    // Multi-kill streak callout pill (governed by single-slot overlay manager)
    if (this.elMkPill) {
      const showMk = slots.multikill;
      if (showMk !== this.lastMkVisible) {
        this.lastMkVisible = showMk;
        this.elMkPill.classList.toggle('ui-hidden', !showMk);
      }
      if (showMk && snap.multiKill && snap.multiKill.label !== this.lastMkText) {
        this.lastMkText = snap.multiKill.label;
        this.elMkPill.textContent = snap.multiKill.label;
      }
    }

    // Boss or Pillar Multi-Bar (mount skeleton ONCE, patch only changed values in place!)
    if (this.elBossWrap) {
      if (snap.boss) {
        const b = snap.boss;
        const tMax = b.toughnessMax ?? 0;
        const mountKey = `boss:${b.id}:${b.name}:${b.portrait ?? ''}:${tMax > 0 ? 1 : 0}`;
        if (this.bossMountKey !== mountKey || !this.bossDom) {
          this.bossMountKey = mountKey;
          this.pillarDom = null;
          const bossPortrait =
            (b.portrait ? assets.getUrl(b.portrait) : '') ||
            `./assets/portraits/${b.portrait ?? 'boss-tau-portrait'}.png`;
          this.bossDom = this.mountBossSkeleton(this.elBossWrap, b.name, bossPortrait, tMax > 0);
        }
        const dom = this.bossDom;
        const bars = Math.max(1, b.hpBars || 5);
        const perBar = Math.max(1, b.maxHp / bars);
        const barsLeft = Math.max(0, Math.ceil(b.hp / perBar));
        const rem = b.hp <= 0 ? 0 : b.hp - (barsLeft - 1) * perBar;
        const topPct = `${Math.max(0, Math.min(100, (rem / perBar) * 100)).toFixed(1)}%`;
        const topColor = BOSS_BAR_COLORS[(barsLeft - 1) % BOSS_BAR_COLORS.length];
        const underColor =
          barsLeft > 1
            ? BOSS_BAR_COLORS[(barsLeft - 2) % BOSS_BAR_COLORS.length]
            : '#221426';
        const breakTimer = b.staggerBreakTimer ?? 0;
        const isBroken = breakTimer > 0;

        if (isBroken !== dom.lastBroken) {
          dom.lastBroken = isBroken;
          dom.card.classList.toggle('is-stagger-broken', isBroken);
        }
        if (b.phase !== dom.lastPhase) {
          dom.lastPhase = b.phase;
          dom.card.classList.toggle('is-enraged', b.phase > 1);
          if (b.phase > 1) {
            dom.phaseBadge.textContent = t('hud.bossPhase', { phase: b.phase });
            dom.phaseBadge.classList.remove('ui-hidden');
          } else {
            dom.phaseBadge.classList.add('ui-hidden');
          }
        }
        const hpStr = t('hud.bossBars', {
          bars: barsLeft,
          hp: Math.ceil(b.hp),
          maxHp: Math.ceil(b.maxHp),
        });
        if (hpStr !== dom.lastHpText) {
          dom.lastHpText = hpStr;
          dom.hpText.textContent = hpStr;
        }
        if (topColor !== dom.lastTopColor) {
          dom.lastTopColor = topColor;
          dom.hpText.style.color = topColor;
          dom.hpTop.style.background = topColor;
        }
        if (underColor !== dom.lastUnderColor) {
          dom.lastUnderColor = underColor;
          dom.hpUnder.style.background = underColor;
        }
        if (topPct !== dom.lastTopPct) {
          dom.lastTopPct = topPct;
          dom.hpTop.style.width = topPct;
        }
        const totalPctInt = Math.max(0, Math.min(100, Math.round((b.hp / Math.max(1, b.maxHp)) * 100)));
        if (totalPctInt !== dom.lastTotalPctInt) {
          dom.lastTotalPctInt = totalPctInt;
          if (dom.totalHpFill) dom.totalHpFill.style.width = `${totalPctInt}%`;
          if (dom.tick50) dom.tick50.classList.toggle('is-crossed', totalPctInt <= 50);
          if (dom.tick25) dom.tick25.classList.toggle('is-crossed', totalPctInt <= 25);
        }
        if (tMax > 0 && dom.toughTrack && dom.toughFill && dom.toughLabel) {
          if (isBroken !== dom.lastToughBroken) {
            dom.lastToughBroken = isBroken;
            dom.toughTrack.classList.toggle('is-broken', isBroken);
            dom.toughFill.classList.toggle('broken', isBroken);
            dom.toughLabel.classList.toggle('broken', isBroken);
          }
          const tCur = b.toughness ?? tMax;
          const tPct = isBroken
            ? `${Math.max(0, Math.min(100, (breakTimer / 3.2) * 100)).toFixed(1)}%`
            : `${Math.max(0, Math.min(100, (tCur / tMax) * 100)).toFixed(1)}%`;
          if (tPct !== dom.lastToughPct) {
            dom.lastToughPct = tPct;
            dom.toughFill.style.width = tPct;
          }
          const tLabel = isBroken
            ? t('hud.bossBroken', { sec: breakTimer.toFixed(1) })
            : t('hud.bossToughness', { cur: Math.ceil(tCur), max: Math.ceil(tMax) });
          if (tLabel !== dom.lastToughLabel) {
            dom.lastToughLabel = tLabel;
            dom.toughLabel.textContent = tLabel;
          }
        }
        if (dom.armorTrack && dom.armorFill) {
          const armorPct = snap.contra?.bossArmorPct ?? 0;
          const showArmor = armorPct > 0;
          if (showArmor !== dom.lastArmorVisible) {
            dom.lastArmorVisible = showArmor;
            dom.armorTrack.classList.toggle('is-hidden', !showArmor);
          }
          if (showArmor) {
            const wStr = `${Math.max(0, Math.min(100, armorPct))}%`;
            if (wStr !== dom.lastArmorPct) {
              dom.lastArmorPct = wStr;
              dom.armorFill.style.width = wStr;
            }
          }
        }
      } else if (snap.pillar && !snap.pillar.cleared) {
        const pil = snap.pillar;
        if (this.bossMountKey !== 'pillar' || !this.pillarDom) {
          this.bossMountKey = 'pillar';
          this.bossDom = null;
          this.pillarDom = this.mountPillarSkeleton(this.elBossWrap);
        }
        const pdom = this.pillarDom;
        if (pil.activated !== pdom.lastActivated) {
          pdom.lastActivated = pil.activated;
          pdom.titleEl.textContent = pil.activated
            ? '裂隙魔潮降临 · 清剿魔物群！'
            : '裂隙魔碑 · 击碎以召唤异界秘藏';
        }
        const hpStr = `${Math.ceil(pil.hp)}/${Math.ceil(pil.maxHp)}`;
        if (hpStr !== pdom.lastHpText) {
          pdom.lastHpText = hpStr;
          pdom.hpText.textContent = hpStr;
        }
        const pct = `${Math.max(0, Math.min(100, (pil.hp / Math.max(1, pil.maxHp)) * 100)).toFixed(1)}%`;
        if (pct !== pdom.lastPct) {
          pdom.lastPct = pct;
          pdom.fillEl.style.width = pct;
        }
      } else if (this.bossMountKey !== '') {
        this.bossMountKey = '';
        this.bossDom = null;
        this.pillarDom = null;
        this.elBossWrap.textContent = '';
      }
    }

    // Potions
    if (snap.potions.hp !== this.lastPotHp) {
      this.lastPotHp = snap.potions.hp;
      if (this.elPotHpCnt) this.elPotHpCnt.textContent = `×${snap.potions.hp}`;
    }
    if (snap.potions.mp !== this.lastPotMp) {
      this.lastPotMp = snap.potions.mp;
      if (this.elPotMpCnt) this.elPotMpCnt.textContent = `×${snap.potions.mp}`;
    }

    // Skill cooldowns, radial sweeps, just-ready shimmer, combo-cancel rim & awakening progress
    const inComboChain = p.comboStep >= 1;
    if (inComboChain !== this.lastInComboChain) {
      this.lastInComboChain = inComboChain;
      this.elSkillDock?.classList.toggle('in-combo-chain', inComboChain);
    }
    for (let i = 0; i < this.skillSlots.length; i++) {
      const slot = this.skillSlots[i];
      const cd = p.skillCooldowns[slot.moveId] ?? 0;
      const onCd = cd > 0.05;
      const lowMp = !slot.isAwk && p.mp < slot.mp && !onCd;
      const awkReady = slot.isAwk && p.awakeningCharge >= 100 && !onCd;
      // Quantize radial sweep to 5% steps to keep DOM mutations strictly <50/s
      const cdPct = onCd
        ? Math.min(100, Math.max(0, Math.round(((cd / Math.max(0.5, slot.cd)) * 100) / 5) * 5))
        : 0;

      if (slot.btn) {
        if (slot.lastOnCd && !onCd) {
          const btnRef = slot.btn;
          if (slot.readyTimer !== null) window.clearTimeout(slot.readyTimer);
          btnRef.classList.remove('just-ready');
          requestAnimationFrame(() => btnRef.classList.add('just-ready'));
          slot.readyTimer = window.setTimeout(() => {
            btnRef.classList.remove('just-ready');
            slot.readyTimer = null;
          }, 440);
        }
        if (onCd !== slot.lastOnCd) {
          slot.lastOnCd = onCd;
          slot.btn.classList.toggle('on-cd', onCd);
        }
        if (lowMp !== slot.lastLowMp) {
          slot.lastLowMp = lowMp;
          slot.btn.classList.toggle('insufficient-mp', lowMp);
        }
        if (awkReady !== slot.lastAwkReady) {
          slot.lastAwkReady = awkReady;
          slot.btn.classList.toggle('awakening-ready', awkReady);
        }
        if (slot.isAwk && awkPct !== slot.lastAwkPct) {
          slot.lastAwkPct = awkPct;
          slot.btn.style.setProperty('--awk-pct', awkPct);
        }
      }
      if (slot.sweepEl && cdPct !== slot.lastCdPct) {
        slot.lastCdPct = cdPct;
        slot.sweepEl.style.setProperty('--cd-pct', `${cdPct}%`);
      }
      if (slot.costEl && slot.isAwk) {
        const wantCost = onCd
          ? t('hud.awakeningCd', { sec: Math.ceil(cd) })
          : p.awakeningCharge >= 100
            ? t('hud.awakeningReady')
            : `${Math.floor(p.awakeningCharge)}%`;
        if (wantCost !== slot.lastCostText) {
          slot.lastCostText = wantCost;
          slot.costEl.textContent = wantCost;
        }
      }
      if (slot.overlay) {
        if (onCd !== slot.lastCdVisible) {
          slot.lastCdVisible = onCd;
          slot.overlay.classList.toggle('ui-hidden', !onCd);
        }
        if (onCd) {
          const cdText = cd >= 10 ? `${Math.ceil(cd)}` : cd.toFixed(1);
          if (cdText !== slot.lastCdText) {
            slot.lastCdText = cdText;
            slot.overlay.textContent = cdText;
          }
        }
      }
    }

    // Elemental Bond Strip (desktop bottom-left + compact mobile top-left corner badge)
    const bondSig = `${snap.boonIds.join(',')}|${snap.duoIds.join(',')}`;
    if (bondSig !== this.lastBondSig) {
      this.lastBondSig = bondSig;
      const html = renderElementalBondBar(snap.boonIds, snap.duoIds);
      if (this.elBondWrap) this.elBondWrap.innerHTML = html;
      if (this.elMobileBondWrap) {
        this.elMobileBondWrap.innerHTML =
          snap.boonIds.length > 0 || snap.duoIds.length > 0 ? html : '';
      }
    }

    // Awakening Cut-In Banner (top compact ribbon on mobile / compact mode; off when disabled)
    if (this.elCutin) {
      if (showCutin !== this.lastCutinVisible) {
        this.lastCutinVisible = showCutin;
        this.elCutin.classList.toggle('ui-hidden', !showCutin);
      }
      if (showCutin && this.elCutinTitle && this.cutInMoveName && this.cutInMoveName !== this.lastCutinTitle) {
        this.lastCutinTitle = this.cutInMoveName;
        this.elCutinTitle.textContent = this.cutInMoveName;
      }
    }
  }
}

export function mountExtractDecisionModal(
  container: HTMLElement,
  opts: {
    act: number;
    endlessDepth: number;
    currentMult: number;
    nextMult: number;
    goldEarned: number;
    crystalsEarned: number;
    soulsEarned: number;
    itemsCount: number;
    onExtract: () => void;
    onDescend: () => void;
  },
): void {
  const finalAct = isFinalAct(opts.act, opts.endlessDepth);
  const isEn = getLocale() === 'en-US';
  const headerTitle = finalAct
    ? (isEn ? t('modal.extract.endlessTitle') : '魔君陨落 · 撤离或撕裂无尽深渊')
    : (isEn ? t('modal.extract.title') : `第 ${opts.act} 幕领主已败 · ${t('modal.extract.title')}`);
  const deepTitle = finalAct ? t('modal.extract.endlessTitle') : t('modal.extract.deepTitle');
  const deepDesc = finalAct
    ? t('modal.extract.endlessDesc')
    : t('modal.extract.deepDesc', { act: opts.act + 1 });
  container.innerHTML = `
    <div class="modal-overlay" data-modal="extract-decision">
      <div class="gothic-panel" style="width:740px;max-width:100%;padding:26px;display:flex;flex-direction:column;gap:18px;">
        <div style="text-align:center">
          <div style="font-size:12px;letter-spacing:0.25em;color:var(--gold)">${opts.endlessDepth > 0 ? esc(t('hud.endlessDepth', { depth: opts.endlessDepth })) : `ACT ${opts.act}`}</div>
          <div style="font-size:26px;font-weight:900;color:#ffe6ab;font-family:var(--font-display);margin-top:4px">
            ${esc(headerTitle)}
          </div>
          <div style="font-size:13px;color:var(--text-secondary);margin-top:6px">
            ${ICON_GOLD} ${opts.goldEarned} · ${ICON_CRYSTAL} ${opts.crystalsEarned} · ${ICON_SOUL} ${opts.soulsEarned} · ${isEn ? `Loot ${opts.itemsCount}` : `装备 ${opts.itemsCount} 件`} (×${opts.currentMult.toFixed(1)})
          </div>
        </div>

        <div class="modal-two-col" style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
          <button class="boon-card" id="btn-safe-extract" data-hotkey="1" style="min-height:170px;border-color:#52e088" type="button">
            <div>
              <div style="font-size:20px;font-weight:900;color:#8effb5">🛡️ ${esc(t('modal.extract.safeTitle'))}</div>
              <div style="font-size:13px;color:#d6cee3;margin-top:8px;line-height:1.55">
                ${esc(t('modal.extract.safeDesc'))}
              </div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:13px;font-weight:800;color:#8effb5"><span class="hotkey-badge">[1]</span><span>${esc(t('modal.choose'))}</span></div>
          </button>

          <button class="boon-card" id="btn-tear-descend" data-hotkey="2" style="min-height:170px;border-color:#ff425e;box-shadow:0 0 24px rgba(255,66,94,0.22)" type="button">
            <div>
              <div style="font-size:20px;font-weight:900;color:#ff8ea0">⚡ ${esc(deepTitle)} (×${opts.nextMult.toFixed(1)})</div>
              <div style="font-size:13px;color:#d6cee3;margin-top:8px;line-height:1.55">
                ${esc(deepDesc)}
              </div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:13px;font-weight:800;color:#ff8ea0"><span class="hotkey-badge">[2]</span><span>${esc(t('modal.choose'))}</span></div>
          </button>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-safe-extract')?.addEventListener('click', opts.onExtract);
  container.querySelector('#btn-tear-descend')?.addEventListener('click', opts.onDescend);
  enhanceModalA11y(container);
}

export interface RunMasteryPreviewView {
  className: string;
  level: number;
  title: string;
  xpGained: number;
  levelsGained: number;
  pct: number;
  isMax: boolean;
  bonusCrystals: number;
  bonusShards: number;
}

function renderRunEngagementBlock(
  highlights?: RunHighlightItem[],
  mastery?: RunMasteryPreviewView,
  nextGoalText?: string,
): string {
  const hlHtml =
    highlights && highlights.length > 0
      ? `<div class="run-highlights-strip">
          ${highlights
            .map(
              (h) => `
                <div class="run-hl-chip">
                  <span class="run-hl-lbl">${h.icon} ${esc(h.label)}</span>
                  <strong class="run-hl-val" style="color:${h.accent ?? '#ffe4a6'}">${esc(h.value)}</strong>
                </div>
              `,
            )
            .join('')}
        </div>`
      : '';

  const masteryHtml = mastery
    ? `<div class="run-mastery-card ${mastery.levelsGained > 0 ? 'is-levelup' : ''}">
        <div class="run-mastery-head">
          <span>🎖️ ${esc(mastery.className)} 精通 <strong>Lv.${mastery.level}</strong> · ${esc(mastery.title)}</span>
          <span class="run-mastery-xp">+${mastery.xpGained} 精通经验${mastery.levelsGained > 0 ? ` · 🎉 晋升 +${mastery.levelsGained} 级 (+${mastery.bonusCrystals}💎 +${mastery.bonusShards}残片)` : ''}</span>
        </div>
        <div class="run-mastery-track">
          <div class="run-mastery-fill" style="width:${mastery.pct}%"></div>
        </div>
      </div>`
    : '';

  const nudgeHtml = nextGoalText
    ? `<div class="run-next-goal">${esc(nextGoalText)}</div>`
    : '';

  return `${hlHtml}${masteryHtml}${nudgeHtml}`;
}

export function mountVictoryCardsModal(
  container: HTMLElement,
  opts: {
    cards: RewardCard[];
    flipsRemaining: number;
    summaryText: string;
    highlights?: RunHighlightItem[];
    masterySummary?: RunMasteryPreviewView;
    nextGoalText?: string;
    onFlipCard: (index: number) => void;
    onFinish: () => void;
    onPlayAgain?: () => void;
  },
): void {
  const isEn = getLocale() === 'en-US';
  const cardsHtml = opts.cards
    .map((c) => {
      let body = `<div style="font-size:32px">🎴</div><div style="font-size:13px;font-weight:700;color:#ffe4a6">${isEn ? 'Flip Card' : '点击翻牌领奖'}</div><span class="hotkey-badge reward-card-hotkey">[${c.index + 1}]</span>`;
      if (c.flipped) {
        const icon =
          c.kind === 'gold'
            ? ICON_GOLD
            : c.kind === 'crystals'
              ? ICON_CRYSTAL
              : c.kind === 'souls'
                ? ICON_SOUL
                : '⚔️';
        const color = c.item ? RARITY_META[c.item.rarity].color : '#ffe4a6';
        body = `
          <div style="font-size:30px">${icon}</div>
          <div style="font-size:14px;font-weight:800;color:${color}">${esc(c.label)}</div>
          ${c.amount ? `<div style="font-size:13px;color:#8effb5;font-weight:700">+${c.amount}</div>` : ''}
        `;
      }
      const canFlip = !c.flipped && opts.flipsRemaining > 0;
      return `
        <button class="reward-flip-card ${c.flipped ? 'flipped' : ''}" data-card-idx="${c.index}" ${canFlip && c.index < 4 ? `data-hotkey="${c.index + 1}"` : ''} ${canFlip ? '' : 'disabled'} type="button">
          ${body}
        </button>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="modal-overlay" data-modal="victory-cards">
      <div class="gothic-panel" style="width:820px;max-width:100%;padding:22px;display:flex;flex-direction:column;gap:14px;">
        <div style="text-align:center">
          <div style="font-size:26px;font-weight:900;color:#ffd35c;font-family:var(--font-display)">${esc(t('modal.victory.title'))}</div>
          <div style="font-size:13px;color:var(--text-secondary);margin-top:4px">${esc(opts.summaryText)} · ${esc(t('modal.victory.sub', { left: opts.flipsRemaining }))}</div>
        </div>
        <div class="clear-cards-row">
          ${cardsHtml}
        </div>
        ${renderRunEngagementBlock(opts.highlights, opts.masterySummary, opts.nextGoalText)}
        <div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap;">
          ${opts.onPlayAgain ? `<button class="bronze-btn primary" id="victory-play-again" type="button">⚡ ${esc(t('modal.victory.playAgain'))}</button>` : ''}
          <button class="bronze-btn ${opts.onPlayAgain ? '' : 'primary'}" id="victory-return-hub" type="button" data-back="1" data-hotkey="Enter">
            ${esc(t('modal.victory.finish'))}
          </button>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>('[data-card-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.cardIdx);
      if (!Number.isNaN(idx)) opts.onFlipCard(idx);
    });
  });
  container.querySelector('#victory-return-hub')?.addEventListener('click', opts.onFinish);
  if (opts.onPlayAgain) {
    container.querySelector('#victory-play-again')?.addEventListener('click', opts.onPlayAgain);
  }
  enhanceModalA11y(container, { onEscape: opts.onFinish });
}

export function mountGameOverModal(
  container: HTMLElement,
  opts: {
    reason: string;
    reviveCoins: number;
    goldRetained: number;
    crystalsRetained: number;
    itemsLostCount: number;
    highlights?: RunHighlightItem[];
    masterySummary?: RunMasteryPreviewView;
    nextGoalText?: string;
    onRevive: () => void;
    onReturnHub: () => void;
    onPlayAgain?: () => void;
    /** Once-per-run free revive at half HP (rewarded ad, or free for supporters). */
    secondWind?: { label: string; onClick: () => void } | null;
  },
): void {
  const isEn = getLocale() === 'en-US';
  const retainNote = isEn
    ? `On retreat: keep +${opts.crystalsRetained} ${ICON_CRYSTAL} / +${opts.goldRetained} ${ICON_GOLD} & all Class Mastery XP (${opts.itemsLostCount} unextracted items lost).`
    : `若放弃复活：将保留部分探索结晶（+${opts.crystalsRetained} ${ICON_CRYSTAL} / +${opts.goldRetained} ${ICON_GOLD}）与全部职业精通经验，本局未撤离装备（${opts.itemsLostCount} 件）将遗落深渊。`;
  container.innerHTML = `
    <div class="modal-overlay" data-modal="gameover">
      <div class="gothic-panel" style="width:620px;max-width:100%;padding:24px;display:flex;flex-direction:column;gap:14px;text-align:center;">
        <div style="font-size:34px">💀</div>
        <div style="font-size:25px;font-weight:900;color:#ff5268;font-family:var(--font-display)">${esc(t('modal.gameover.title'))}</div>
        <div style="font-size:13px;color:var(--text-secondary)">${esc(opts.reason)}</div>
        <div style="font-size:12px;color:#d8cfe6;background:rgba(25,18,32,0.8);padding:10px;border-radius:6px;border:1px solid #453554">
          ${retainNote}
        </div>
        ${renderRunEngagementBlock(opts.highlights, opts.masterySummary, opts.nextGoalText)}
        <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
          <button class="bronze-btn primary" id="btn-revive-coin" data-hotkey="1" ${opts.reviveCoins <= 0 ? 'disabled' : ''} type="button">
            ${ICON_REVIVE} ${esc(t('modal.gameover.revive', { count: opts.reviveCoins }))}
          </button>
          ${opts.secondWind ? `<button class="bronze-btn" id="btn-second-wind" data-hotkey="2" type="button">${esc(opts.secondWind.label)}</button>` : ''}
          ${opts.onPlayAgain ? `<button class="bronze-btn violet" id="btn-gameover-again" data-hotkey="Enter" type="button">⚡ ${esc(t('modal.gameover.playAgain'))}</button>` : ''}
          <button class="iron-btn" id="btn-gameover-hub" type="button" data-back="1">${esc(t('modal.gameover.returnHub'))}</button>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-revive-coin')?.addEventListener('click', opts.onRevive);
  container.querySelector('#btn-gameover-hub')?.addEventListener('click', opts.onReturnHub);
  if (opts.onPlayAgain) {
    container.querySelector('#btn-gameover-again')?.addEventListener('click', opts.onPlayAgain);
  }
  const sw = opts.secondWind;
  if (sw) {
    container.querySelector<HTMLButtonElement>('#btn-second-wind')?.addEventListener('click', (e) => {
      (e.currentTarget as HTMLButtonElement).disabled = true;
      sw.onClick();
    });
  }
  enhanceModalA11y(container, { onEscape: opts.onReturnHub });
}

export function describeEquipmentLine(item: EquipmentItem): string {
  return `+${item.enhanceLevel} ${item.name} [${RARITY_META[item.rarity].name}]`;
}
