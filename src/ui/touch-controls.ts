import type { ClassDef, GameSnapshot, InputState } from '../types.ts';
import { LAYERS_PER_ACT } from '../data/constants.ts';
import { getLocale, t } from '../platform/i18n.ts';
import { ICON_HP_POT, ICON_MP_POT } from './icons.ts';
import {
  ATTACK_ICONS,
  ICON_TOUCH_DASH,
  ICON_TOUCH_JUMP,
  ICON_TOUCH_SLAM,
  getSkillIconSvg,
} from './skill-icons.ts';

export interface TouchControlsHandlers {
  onTouchInputChange: (next: InputState) => void;
  onSkillTrigger: (slotIndex: number, aimFacing?: 1 | -1) => void;
  onUsePotion: (kind: 'hp' | 'mp') => void;
  onToggleFullscreen: () => void;
  onAirSlam?: () => void;
  onSwapWeapon?: () => void;
  onNovaBomb?: () => void;
  onHaptic?: (pattern: number | number[]) => void;
}

/**
 * @param forced the platform's preference: the mobile apps always use the touch layout and the
 *   desktop app never does (even in a small window). `null` = decide from the screen (browser).
 */
export function detectTouchLayout(forced: boolean | null = null): boolean {
  if (typeof window === 'undefined') return false;
  const search = window.location.search;
  if (search.includes('touch=1')) return true;
  if (search.includes('touch=0')) return false;
  if (forced !== null) return forced;
  const coarse = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
  const fine = Boolean(window.matchMedia?.('(pointer: fine)').matches);
  if (coarse && !fine) return true;
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/Android|iPhone|iPad|iPod|Mobile|HarmonyOS|MicroMessenger/i.test(ua)) {
    return true;
  }
  return false;
}

function emptyInput(): InputState {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    jump: false,
    attack: false,
    dash: false,
    moveX: 0,
    moveY: 0,
    sprint: false,
    airSlam: false,
  };
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface SkillDragState {
  pointerId: number;
  idx: number;
  originX: number;
  originY: number;
  aimFacing: 1 | -1 | undefined;
  cancelled: boolean;
}

interface CachedTouchSkill {
  moveId: string;
  cd: number;
  mp: number;
  isAwk: boolean;
  btn: HTMLButtonElement | null;
  cdEl: HTMLElement | null;
  sweepEl: HTMLElement | null;
  costEl: HTMLElement | null;
  lastOnCd: boolean;
  lastLowMp: boolean;
  lastReadyAwk: boolean;
  lastAwkPct: string;
  lastCdPct: number;
  lastCostText: string;
  lastCdVisible: boolean;
  lastCdText: string;
  castTimer: number | null;
  rejectTimer: number | null;
  justReadyTimer: number | null;
}

export class TouchControlsView {
  private root: HTMLElement;
  private classDef: ClassDef;
  private handlers: TouchControlsHandlers;

  private touchInput: InputState = emptyInput();
  private joyPointerId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;

  private buttonPointers = new Map<number, { field: 'attack' | 'jump' | 'dash' | 'airSlam'; defaultField: 'attack' | 'jump' | 'dash'; btn: HTMLButtonElement }>();
  private skillDrag: (SkillDragState & { btn: HTMLButtonElement }) | null = null;
  private lastSkillPointerUpTs = 0;
  private lastTapBtnTs: Record<'potHp' | 'potMp' | 'swap' | 'bomb', number> = {
    potHp: 0,
    potMp: 0,
    swap: 0,
    bomb: 0,
  };
  private isAirborne = false;
  private lastJumpAirborne = false;
  private prevOnCd: boolean[] = [false, false, false, false, false];
  private lastGuideTarget: string | null = null;

  private joyZone: HTMLElement | null = null;
  private joyBase: HTMLElement | null = null;
  private joyKnob: HTMLElement | null = null;
  private joyDir: HTMLElement | null = null;
  private cancelZone: HTMLElement | null = null;
  private aimBubble: HTMLElement | null = null;
  private aimArrow: HTMLElement | null = null;
  private aimLabel: HTMLElement | null = null;

  // Cached per-frame touch HUD element refs (ZERO querySelector inside update())
  private elPotHpCnt: HTMLElement | null = null;
  private elPotMpCnt: HTMLElement | null = null;
  private elJumpBtn: HTMLButtonElement | null = null;
  private elJumpLabel: HTMLElement | null = null;
  private elJumpIcon: HTMLElement | null = null;
  private elAtkBadge: HTMLElement | null = null;
  private elDashBtn: HTMLButtonElement | null = null;
  private elDashLabel: HTMLElement | null = null;
  private elDashSweep: HTMLElement | null = null;
  private elActionCluster: HTMLElement | null = null;
  private elAssaultBtns: HTMLElement | null = null;
  private elSwapBtn: HTMLButtonElement | null = null;
  private elSwapBadge: HTMLElement | null = null;
  private elBombBtn: HTMLButtonElement | null = null;
  private elBombCnt: HTMLElement | null = null;
  private elPortraitStatus: HTMLElement | null = null;
  private elHudChallenge: HTMLElement | null = null;
  private elComboPips: HTMLElement[] = [];
  private touchSkills: CachedTouchSkill[] = [];
  private lastPortraitStatus = '';
  private lastLeftHandedSlot: boolean | null = null;
  private lastPotHp = -1;
  private lastPotMp = -1;
  private lastAssaultVisible: boolean | null = null;
  private lastSwapText = '';
  private lastSwapDisabled: boolean | null = null;
  private lastBombCount = -1;
  private lastAtkBadge = '';
  private lastDashOnCd: boolean | null = null;
  private lastDashPdBuff: boolean | null = null;
  private lastDashLabel = '';
  private lastDashCdPct = 0;
  private lastActivePips = -1;
  private lastInComboChain = false;
  private lastJoyTransform = '';
  private lastJoySprint: boolean | null = null;
  private lastJoyDirOpacity = '';
  private lastJoyDirTransform = '';

  constructor(
    root: HTMLElement,
    classDef: ClassDef,
    handlers: TouchControlsHandlers,
  ) {
    this.root = root;
    this.classDef = classDef;
    this.handlers = handlers;
    this.render();
    this.bindEvents();
  }

  private render(): void {
    const skillArcButtons = this.classDef.skills
      .map((sk, idx) => {
        const isAwk = idx === 4 || Boolean(sk.requiresAwakening);
        const posClass = isAwk ? 'touch-skill-awk' : `touch-skill-${idx}`;
        const elClass = sk.elementHint ? `el-${sk.elementHint}` : '';
        const label = isAwk
          ? t('touch.awakening')
          : (sk.shortName ?? sk.name.replace(/[·•\s]/g, '')).slice(0, 3);
        return `
          <button
            class="touch-skill-btn ${posClass} ${elClass}"
            data-touch-skill="${idx}"
            type="button"
            aria-label="${esc(sk.name)}"
          >
            <span class="touch-skill-core">
              <span class="touch-skill-art">${getSkillIconSvg(sk.moveId)}</span>
              <span class="touch-skill-sweep" data-touch-sweep="${idx}"></span>
              <span class="touch-skill-cd ui-hidden" data-touch-cd="${idx}"></span>
            </span>
            <span class="touch-skill-label">${esc(label)}</span>
            <span class="touch-skill-cost">${isAwk ? '0%' : sk.mp}</span>
          </button>
        `;
      })
      .join('');

    const isLeftHanded =
      typeof document !== 'undefined' && document.documentElement.dataset.leftHandedTouch === '1';
    const railSlot = isLeftHanded ? 'rail-l' : 'rail-r';
    this.lastLeftHandedSlot = isLeftHanded;

    this.root.innerHTML = `
      <div class="touch-joy-zone" id="touch-joy-zone" aria-label="${esc(t('touch.joystick'))}">
        <div class="touch-joy-base" id="touch-joy-base">
          <div class="touch-joy-sprint-ring" id="touch-joy-sprint-ring"></div>
          <div class="touch-joy-dir" id="touch-joy-dir"></div>
          <div class="touch-joy-knob" id="touch-joy-knob"></div>
        </div>
      </div>

      <div class="touch-deck-center">
        <span class="touch-portrait-status" id="touch-portrait-status" aria-live="off"></span>
        <button class="iron-btn touch-fs-btn" id="touch-fullscreen-btn" type="button">${esc(t('touch.fullscreen'))}</button>
      </div>

      <div class="touch-action-cluster" id="touch-action-cluster">
        <div class="touch-skill-cancel ui-hidden" id="touch-skill-cancel" data-hud-slot="${railSlot}">
          <span class="touch-cancel-x" aria-hidden="true">✕</span>
          <span>${esc(t('touch.cancelCast'))}</span>
        </div>
        <div class="touch-skill-aim ui-hidden" id="touch-skill-aim" data-hud-slot="${railSlot}">
          <span class="touch-aim-arrow" id="touch-aim-arrow"></span>
          <span class="touch-aim-label" id="touch-aim-label"></span>
        </div>
        <div class="touch-assault-btns ui-hidden" id="touch-assault-btns">
          <button class="touch-assault-btn touch-assault-swap" id="touch-btn-swap" type="button" aria-label="${esc(t('assault.hud.reserveWeapon'))}">
            <span class="touch-assault-ico">⇄</span>
            <span class="touch-assault-badge" id="touch-swap-badge">${esc(t('touch.swap'))}</span>
          </button>
          <button class="touch-assault-btn touch-assault-bomb" id="touch-btn-bomb" type="button" aria-label="${esc(t('assault.hud.novaBomb'))}">
            <span class="touch-assault-ico">💥</span>
            <span class="touch-assault-badge" id="touch-bomb-cnt">×1</span>
          </button>
        </div>
        ${skillArcButtons}
        <button class="touch-pot-btn touch-pot-hp" id="touch-pot-hp" type="button" aria-label="HP">
          <span class="touch-pot-core">${ICON_HP_POT}</span>
          <span class="touch-pot-cnt" id="touch-pot-hp-cnt">×3</span>
        </button>
        <button class="touch-pot-btn touch-pot-mp" id="touch-pot-mp" type="button" aria-label="MP">
          <span class="touch-pot-core">${ICON_MP_POT}</span>
          <span class="touch-pot-cnt" id="touch-pot-mp-cnt">×3</span>
        </button>
        <button class="touch-btn-round touch-btn-dash" id="touch-btn-dash" type="button" aria-label="${esc(t('touch.dash'))}">
          <span class="touch-round-core">
            ${ICON_TOUCH_DASH}
            <span class="touch-dash-sweep" id="touch-dash-sweep"></span>
          </span>
          <span class="touch-round-label">${esc(t('touch.dash'))}</span>
        </button>
        <button class="touch-btn-round touch-btn-jump" id="touch-btn-jump" type="button" aria-label="${esc(t('touch.jump'))}">
          <span class="touch-round-core" id="touch-jump-icon">${ICON_TOUCH_JUMP}</span>
          <span class="touch-round-label" id="touch-jump-label">${esc(t('touch.jump'))}</span>
        </button>
        <button class="touch-btn-attack class-${this.classDef.id}" id="touch-btn-attack" type="button" aria-label="${esc(t('touch.attack'))}">
          <span class="touch-attack-core">
            <span class="touch-attack-pips" aria-hidden="true">
              <i data-combo-pip="0"></i><i data-combo-pip="1"></i><i data-combo-pip="2"></i><i data-combo-pip="3"></i>
            </span>
            <span class="touch-attack-art">${ATTACK_ICONS[this.classDef.id]}</span>
          </span>
          <span class="touch-attack-badge" id="touch-attack-badge">${esc(t('touch.attack'))}</span>
        </button>
      </div>
    `;

    this.joyZone = this.root.querySelector<HTMLElement>('#touch-joy-zone');
    this.joyBase = this.root.querySelector<HTMLElement>('#touch-joy-base');
    this.joyKnob = this.root.querySelector<HTMLElement>('#touch-joy-knob');
    this.joyDir = this.root.querySelector<HTMLElement>('#touch-joy-dir');
    this.cancelZone = this.root.querySelector<HTMLElement>('#touch-skill-cancel');
    this.aimBubble = this.root.querySelector<HTMLElement>('#touch-skill-aim');
    this.aimArrow = this.root.querySelector<HTMLElement>('#touch-aim-arrow');
    this.aimLabel = this.root.querySelector<HTMLElement>('#touch-aim-label');

    this.elPotHpCnt = this.root.querySelector<HTMLElement>('#touch-pot-hp-cnt');
    this.elPotMpCnt = this.root.querySelector<HTMLElement>('#touch-pot-mp-cnt');
    this.elJumpBtn = this.root.querySelector<HTMLButtonElement>('#touch-btn-jump');
    this.elJumpLabel = this.root.querySelector<HTMLElement>('#touch-jump-label');
    this.elJumpIcon = this.root.querySelector<HTMLElement>('#touch-jump-icon');
    this.elAtkBadge = this.root.querySelector<HTMLElement>('#touch-attack-badge');
    this.elDashBtn = this.root.querySelector<HTMLButtonElement>('#touch-btn-dash');
    this.elDashLabel = this.elDashBtn?.querySelector<HTMLElement>('.touch-round-label') ?? null;
    this.elDashSweep = this.root.querySelector<HTMLElement>('#touch-dash-sweep');
    this.elActionCluster = this.root.querySelector<HTMLElement>('#touch-action-cluster');
    this.elAssaultBtns = this.root.querySelector<HTMLElement>('#touch-assault-btns');
    this.elSwapBtn = this.root.querySelector<HTMLButtonElement>('#touch-btn-swap');
    this.elSwapBadge = this.root.querySelector<HTMLElement>('#touch-swap-badge');
    this.elBombBtn = this.root.querySelector<HTMLButtonElement>('#touch-btn-bomb');
    this.elBombCnt = this.root.querySelector<HTMLElement>('#touch-bomb-cnt');
    this.elPortraitStatus = this.root.querySelector<HTMLElement>('#touch-portrait-status');
    this.lastAssaultVisible = false;
    this.lastSwapText = t('touch.swap');
    this.lastSwapDisabled = null;
    this.lastBombCount = -1;
    this.lastInComboChain = false;
    this.elComboPips = Array.from(this.root.querySelectorAll<HTMLElement>('[data-combo-pip]'));
    this.touchSkills = this.classDef.skills.map((sk, idx) => {
      const btn = this.root.querySelector<HTMLButtonElement>(`[data-touch-skill="${idx}"]`);
      const isAwk = idx === 4 || Boolean(sk.requiresAwakening);
      return {
        moveId: sk.moveId,
        cd: sk.cd,
        mp: sk.mp,
        isAwk,
        btn,
        cdEl: this.root.querySelector<HTMLElement>(`[data-touch-cd="${idx}"]`),
        sweepEl: this.root.querySelector<HTMLElement>(`[data-touch-sweep="${idx}"]`),
        costEl: btn?.querySelector<HTMLElement>('.touch-skill-cost') ?? null,
        lastOnCd: false,
        lastLowMp: false,
        lastReadyAwk: false,
        lastAwkPct: '',
        lastCdPct: 0,
        lastCostText: isAwk ? '0%' : String(sk.mp),
        lastCdVisible: false,
        lastCdText: '',
        castTimer: null,
        rejectTimer: null,
        justReadyTimer: null,
      };
    });
  }

  private emitInput(): void {
    this.handlers.onTouchInputChange({ ...this.touchInput });
  }

  private bindEvents(): void {
    const zone = this.joyZone;
    if (zone) {
      zone.addEventListener('pointerdown', (e) => {
        if (this.joyPointerId !== null) return;
        e.preventDefault();
        this.joyPointerId = e.pointerId;
        try {
          zone.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic pointer events in tests may not support pointer capture
        }
        const rect = zone.getBoundingClientRect();
        const padX = Math.min(54, rect.width * 0.32);
        const padY = Math.min(54, rect.height * 0.36);
        const relX = Math.max(padX, Math.min(rect.width - padX, e.clientX - rect.left));
        const relY = Math.max(padY, Math.min(rect.height - padY, e.clientY - rect.top));
        this.joyOriginX = rect.left + relX;
        this.joyOriginY = rect.top + relY;
        if (this.joyBase) {
          this.joyBase.style.left = `${relX}px`;
          this.joyBase.style.top = `${relY}px`;
          this.joyBase.style.bottom = 'auto';
          this.joyBase.classList.add('active');
        }
        this.updateJoyVector(e.clientX, e.clientY);
      });

      zone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.joyPointerId) return;
        e.preventDefault();
        this.updateJoyVector(e.clientX, e.clientY);
      });

      const releaseJoy = (e: PointerEvent): void => {
        if (e.pointerId !== this.joyPointerId) return;
        e.preventDefault();
        this.resetJoystickVisual();
      };
      zone.addEventListener('pointerup', releaseJoy);
      zone.addEventListener('pointercancel', releaseJoy);
      zone.addEventListener('lostpointercapture', releaseJoy);
    }

    this.bindHoldButton('#touch-btn-attack', 'attack');
    this.bindHoldButton('#touch-btn-jump', 'jump');
    this.bindHoldButton('#touch-btn-dash', 'dash');

    this.root.querySelectorAll<HTMLButtonElement>('[data-touch-skill]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const idx = Number(btn.dataset.touchSkill);
        if (Number.isNaN(idx) || this.skillDrag !== null) return;
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if capture is unavailable in synthetic tests
        }
        this.skillDrag = {
          pointerId: e.pointerId,
          idx,
          originX: e.clientX,
          originY: e.clientY,
          aimFacing: undefined,
          cancelled: false,
          btn,
        };
        btn.classList.add('pressed');
        this.handlers.onHaptic?.(8);
      });

      btn.addEventListener('pointermove', (e) => {
        if (!this.skillDrag || e.pointerId !== this.skillDrag.pointerId) return;
        e.preventDefault();
        this.updateSkillDrag(e.clientX, e.clientY);
      });

      const onSkillEnd = (e: PointerEvent): void => {
        if (!this.skillDrag || e.pointerId !== this.skillDrag.pointerId) return;
        e.preventDefault();
        this.finishSkillDrag(e.type === 'pointerup');
      };

      btn.addEventListener('pointerup', onSkillEnd);
      btn.addEventListener('pointercancel', onSkillEnd);
      btn.addEventListener('lostpointercapture', onSkillEnd);

      btn.addEventListener('click', () => {
        if (performance.now() - this.lastSkillPointerUpTs < 350) return;
        const idx = Number(btn.dataset.touchSkill);
        if (!Number.isNaN(idx)) {
          this.handlers.onSkillTrigger(idx);
        }
      });
    });

    const bindTapAction = (
      el: Element | null,
      key: 'potHp' | 'potMp' | 'swap' | 'bomb',
      fn: () => void,
      hapticMs: number,
    ): void => {
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.lastTapBtnTs[key] = performance.now();
        fn();
        this.handlers.onHaptic?.(hapticMs);
      });
      el.addEventListener('click', () => {
        if (performance.now() - this.lastTapBtnTs[key] < 350) return;
        fn();
      });
    };

    bindTapAction(this.root.querySelector('#touch-pot-hp'), 'potHp', () => this.handlers.onUsePotion('hp'), 10);
    bindTapAction(this.root.querySelector('#touch-pot-mp'), 'potMp', () => this.handlers.onUsePotion('mp'), 10);
    this.root.querySelector('#touch-fullscreen-btn')?.addEventListener('click', () => {
      this.handlers.onToggleFullscreen();
    });
    bindTapAction(this.elSwapBtn, 'swap', () => this.handlers.onSwapWeapon?.(), 12);
    bindTapAction(this.elBombBtn, 'bomb', () => this.handlers.onNovaBomb?.(), 18);

    window.addEventListener('pointermove', this.onWindowPointerMove);
    window.addEventListener('pointerup', this.onWindowPointerEnd);
    window.addEventListener('pointercancel', this.onWindowPointerEnd);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private updateSkillDrag(clientX: number, clientY: number): void {
    const drag = this.skillDrag;
    if (!drag) return;
    const dx = clientX - drag.originX;
    const dy = clientY - drag.originY;
    const dist = Math.hypot(dx, dy);

    if (dist > 10) {
      this.cancelZone?.classList.remove('ui-hidden');
    }

    let insideCancel = false;
    if (this.cancelZone && dist > 10) {
      const r = this.cancelZone.getBoundingClientRect();
      const pad = 16;
      insideCancel =
        clientX >= r.left - pad &&
        clientX <= r.right + pad &&
        clientY >= r.top - pad &&
        clientY <= r.bottom + pad;
      this.cancelZone.classList.toggle('armed', insideCancel);
    }
    drag.cancelled = insideCancel;

    if (!insideCancel && dist > 18 && Math.abs(dx) > 10) {
      const facing: 1 | -1 = dx < 0 ? -1 : 1;
      drag.aimFacing = facing;
      if (this.aimBubble && this.aimArrow && this.aimLabel) {
        this.aimBubble.classList.remove('ui-hidden');
        this.aimArrow.textContent = facing < 0 ? '←' : '→';
        this.aimLabel.textContent = facing < 0 ? t('touch.aimLeft') : t('touch.aimRight');
      }
    } else {
      drag.aimFacing = undefined;
      this.aimBubble?.classList.add('ui-hidden');
    }
  }

  private finishSkillDrag(trigger: boolean): void {
    const drag = this.skillDrag;
    if (!drag) return;
    drag.btn.classList.remove('pressed');
    this.cancelZone?.classList.add('ui-hidden');
    this.cancelZone?.classList.remove('armed');
    this.aimBubble?.classList.add('ui-hidden');
    this.skillDrag = null;
    this.lastSkillPointerUpTs = performance.now();

    if (trigger && !drag.cancelled) {
      this.handlers.onSkillTrigger(drag.idx, drag.aimFacing);
    } else if (drag.cancelled) {
      this.handlers.onHaptic?.(10);
    }
  }

  private releaseHoldPointer(pointerId: number, fallbackField?: 'attack' | 'jump' | 'dash', fallbackBtn?: HTMLButtonElement): void {
    const entry = this.buttonPointers.get(pointerId);
    const activeField = entry?.field ?? fallbackField;
    const defaultField = entry?.defaultField ?? fallbackField;
    const btn = entry?.btn ?? fallbackBtn;
    if (!entry && (!activeField || !this.touchInput[activeField])) return;
    this.buttonPointers.delete(pointerId);
    if (activeField) {
      let stillHeld = false;
      for (const v of this.buttonPointers.values()) {
        if (v.field === activeField) {
          stillHeld = true;
          break;
        }
      }
      this.touchInput[activeField] = stillHeld;
      if (!stillHeld) btn?.classList.remove('pressed');
    }
    if (defaultField === 'jump') {
      this.touchInput.jump = false;
      this.touchInput.airSlam = false;
      btn?.classList.remove('pressed');
    }
    this.emitInput();
  }

  private onWindowPointerMove = (e: PointerEvent): void => {
    if (this.joyPointerId === e.pointerId) {
      this.updateJoyVector(e.clientX, e.clientY);
    }
    if (this.skillDrag && this.skillDrag.pointerId === e.pointerId) {
      this.updateSkillDrag(e.clientX, e.clientY);
    }
  };

  private onWindowPointerEnd = (e: PointerEvent): void => {
    if (this.joyPointerId === e.pointerId) {
      this.resetJoystickVisual();
    }
    if (this.skillDrag && this.skillDrag.pointerId === e.pointerId) {
      this.finishSkillDrag(e.type === 'pointerup');
    }
    if (this.buttonPointers.has(e.pointerId)) {
      this.releaseHoldPointer(e.pointerId);
    }
  };

  private bindHoldButton(selector: string, defaultField: 'attack' | 'jump' | 'dash'): void {
    const btn = this.root.querySelector<HTMLButtonElement>(selector);
    if (!btn) return;

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        // Ignore in headless environments without active pointer stream
      }
      const field: 'attack' | 'jump' | 'dash' | 'airSlam' =
        defaultField === 'jump' && this.isAirborne ? 'airSlam' : defaultField;
      this.buttonPointers.set(e.pointerId, { field, defaultField, btn });
      this.touchInput[field] = true;
      btn.classList.add('pressed');
      this.handlers.onHaptic?.(field === 'attack' ? 8 : 10);
      if (field === 'airSlam') {
        this.handlers.onAirSlam?.();
      }
      this.emitInput();
    });

    const release = (e: PointerEvent): void => {
      this.releaseHoldPointer(e.pointerId, defaultField, btn);
    };

    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
  }

  private updateJoyVector(clientX: number, clientY: number): void {
    const maxR = 54;
    const deadzone = 10;
    const rawDx = clientX - this.joyOriginX;
    const rawDy = clientY - this.joyOriginY;
    const dist = Math.hypot(rawDx, rawDy);
    const scale = dist > maxR ? maxR / dist : 1;
    const clampedX = rawDx * scale;
    const clampedY = rawDy * scale;

    if (this.joyKnob) {
      const nextTransform = `translate(calc(-50% + ${clampedX.toFixed(1)}px), calc(-50% + ${clampedY.toFixed(1)}px))`;
      if (nextTransform !== this.lastJoyTransform) {
        this.lastJoyTransform = nextTransform;
        this.joyKnob.style.transform = nextTransform;
      }
    }

    const active = dist >= deadzone;
    const rescaledMag = active
      ? Math.min(1, (Math.min(dist, maxR) - deadzone) / (maxR - deadzone))
      : 0;
    const normX = active && dist > 0 ? Math.max(-1, Math.min(1, (rawDx / dist) * rescaledMag)) : 0;
    const normY = active && dist > 0 ? Math.max(-1, Math.min(1, (rawDy / dist) * rescaledMag)) : 0;
    const sprint = active && rescaledMag >= 0.82;

    if (this.joyBase && sprint !== this.lastJoySprint) {
      this.lastJoySprint = sprint;
      this.joyBase.classList.toggle('sprinting', sprint);
    }
    if (this.joyDir) {
      const nextOp = active ? '1' : '0';
      if (nextOp !== this.lastJoyDirOpacity) {
        this.lastJoyDirOpacity = nextOp;
        this.joyDir.style.opacity = nextOp;
      }
      if (active) {
        const deg = (Math.atan2(rawDy, rawDx) * 180) / Math.PI;
        const nextDirTransform = `translate(-50%, -50%) rotate(${deg.toFixed(1)}deg)`;
        if (nextDirTransform !== this.lastJoyDirTransform) {
          this.lastJoyDirTransform = nextDirTransform;
          this.joyDir.style.transform = nextDirTransform;
        }
      }
    }

    const left = normX <= -0.22;
    const right = normX >= 0.22;
    const up = normY <= -0.24;
    const down = normY >= 0.24;

    if (
      this.touchInput.left !== left ||
      this.touchInput.right !== right ||
      this.touchInput.up !== up ||
      this.touchInput.down !== down ||
      this.touchInput.sprint !== sprint ||
      Math.abs((this.touchInput.moveX ?? 0) - normX) > 0.03 ||
      Math.abs((this.touchInput.moveY ?? 0) - normY) > 0.03
    ) {
      this.touchInput.left = left;
      this.touchInput.right = right;
      this.touchInput.up = up;
      this.touchInput.down = down;
      this.touchInput.moveX = normX;
      this.touchInput.moveY = normY;
      this.touchInput.sprint = sprint;
      this.emitInput();
    }
  }

  private resetJoystickVisual(): void {
    this.joyPointerId = null;
    if (this.joyBase) {
      this.joyBase.style.left = '';
      this.joyBase.style.top = '';
      this.joyBase.style.bottom = '';
      this.joyBase.classList.remove('active', 'sprinting');
    }
    if (this.joyDir) {
      this.lastJoyDirOpacity = '0';
      this.joyDir.style.opacity = '0';
    }
    if (this.joyKnob) {
      this.lastJoyTransform = 'translate(-50%, -50%)';
      this.joyKnob.style.transform = 'translate(-50%, -50%)';
    }
    this.lastJoySprint = false;
    if (
      this.touchInput.left ||
      this.touchInput.right ||
      this.touchInput.up ||
      this.touchInput.down ||
      this.touchInput.sprint ||
      (this.touchInput.moveX ?? 0) !== 0 ||
      (this.touchInput.moveY ?? 0) !== 0
    ) {
      this.touchInput.left = false;
      this.touchInput.right = false;
      this.touchInput.up = false;
      this.touchInput.down = false;
      this.touchInput.moveX = 0;
      this.touchInput.moveY = 0;
      this.touchInput.sprint = false;
      this.emitInput();
    }
  }

  private onWindowBlur = (): void => {
    this.resetInput();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) this.resetInput();
  };

  triggerSkillCast(slotIdx: number): void {
    const sk = this.touchSkills[slotIdx];
    if (!sk?.btn) return;
    const btn = sk.btn;
    if (sk.castTimer !== null) window.clearTimeout(sk.castTimer);
    btn.classList.remove('is-casting');
    requestAnimationFrame(() => btn.classList.add('is-casting'));
    sk.castTimer = window.setTimeout(() => {
      btn.classList.remove('is-casting');
      sk.castTimer = null;
    }, 280);
  }

  triggerSkillReject(slotIdx: number, reason: 'cd' | 'mp' | 'awakening'): void {
    const sk = this.touchSkills[slotIdx];
    if (!sk?.btn) return;
    const btn = sk.btn;
    if (sk.rejectTimer !== null) window.clearTimeout(sk.rejectTimer);
    btn.classList.remove('is-reject', 'reject-cd', 'reject-mp', 'reject-awakening');
    requestAnimationFrame(() => btn.classList.add('is-reject', `reject-${reason}`));
    sk.rejectTimer = window.setTimeout(() => {
      btn.classList.remove('is-reject', 'reject-cd', 'reject-mp', 'reject-awakening');
      sk.rejectTimer = null;
    }, 240);
  }

  resetInput(): void {
    this.joyPointerId = null;
    this.skillDrag = null;
    this.buttonPointers.clear();
    this.touchInput = emptyInput();
    this.resetJoystickVisual();
    this.cancelZone?.classList.add('ui-hidden');
    this.cancelZone?.classList.remove('armed');
    this.aimBubble?.classList.add('ui-hidden');
    this.root
      .querySelectorAll('.pressed')
      .forEach((el) => el.classList.remove('pressed'));
    this.emitInput();
  }

  setGuideTarget(
    target: 'joy' | 'attack' | 'skill' | 'dash' | 'pot-hp' | 'awk' | 'pillar' | null,
  ): void {
    const normalized = target === 'pillar' ? null : target;
    if (normalized === this.lastGuideTarget) return;
    this.lastGuideTarget = normalized;
    this.root
      .querySelectorAll('.guide-pulse')
      .forEach((el) => el.classList.remove('guide-pulse'));
    if (!normalized) return;
    const selectorMap: Record<Exclude<NonNullable<typeof target>, 'pillar'>, string> = {
      joy: '#touch-joy-base',
      attack: '#touch-btn-attack',
      skill: '[data-touch-skill="0"]',
      dash: '#touch-btn-dash',
      'pot-hp': '#touch-pot-hp',
      awk: '.touch-skill-awk',
    };
    const el = this.root.querySelector<HTMLElement>(selectorMap[normalized]);
    el?.classList.add('guide-pulse');
  }

  update(snap: GameSnapshot): void {
    const p = snap.player;
    if (!p) return;

    this.isAirborne = p.z > 14;

    // Sync aim/cancel overlay slot when user toggles Left-Handed Touch Mirror live
    const isLeftHanded =
      typeof document !== 'undefined' && document.documentElement.dataset.leftHandedTouch === '1';
    if (isLeftHanded !== this.lastLeftHandedSlot) {
      this.lastLeftHandedSlot = isLeftHanded;
      const railSlot = isLeftHanded ? 'rail-l' : 'rail-r';
      if (this.cancelZone) this.cancelZone.dataset.hudSlot = railSlot;
      if (this.aimBubble) this.aimBubble.dataset.hudSlot = railSlot;
    }

    // Portrait deck status pill (lives below the 218px canvas so top HUD never collides)
    if (this.elPortraitStatus) {
      if ((!this.elHudChallenge || !this.elHudChallenge.isConnected) && typeof document !== 'undefined') {
        this.elHudChallenge = document.getElementById('hud-challenge');
      }
      const isEn = getLocale() === 'en-US';
      const chal = this.elHudChallenge?.textContent ?? '';
      const isBossRush =
        chal.includes('👑') ||
        chal.includes('Boss Rush') ||
        chal.includes(t('touch.portraitBossRush')) ||
        chal.includes(t('hud.roomBossRush')) ||
        (snap.layer >= LAYERS_PER_ACT && Boolean(snap.boss) && !snap.contra && snap.endlessDepth <= 0);
      const isTimeTrial = !isBossRush && Boolean(chal);
      const roomLabel = snap.training || snap.roomMode === 'training'
        ? t('touch.portraitTraining')
        : snap.contra
          ? (isEn ? `S${snap.contra.stageIndex}` : `${t('touch.portraitAssault')} S${snap.contra.stageIndex}`)
          : snap.roomMode === 'hero_trial'
            ? t('hud.roomTrialTower', { floor: Math.max(1, snap.layer + 1) })
            : isBossRush
              ? t('touch.portraitBossRush')
              : isTimeTrial
                ? t('touch.portraitTimeTrial')
                : snap.endlessDepth > 0
                  ? t('hud.endlessDepth', { depth: snap.endlessDepth })
                  : t('hud.actRoom', { act: snap.act, layer: Math.min(snap.layer + 1, LAYERS_PER_ACT) });
      const statusText = snap.training
        ? `${roomLabel}`
        : `${roomLabel} · ${t('hud.enemiesLeft', { count: snap.enemiesAlive })}`;
      if (statusText !== this.lastPortraitStatus) {
        this.lastPortraitStatus = statusText;
        this.elPortraitStatus.textContent = statusText;
      }
    }

    if (snap.potions.hp !== this.lastPotHp) {
      this.lastPotHp = snap.potions.hp;
      if (this.elPotHpCnt) this.elPotHpCnt.textContent = `×${snap.potions.hp}`;
    }
    if (snap.potions.mp !== this.lastPotMp) {
      this.lastPotMp = snap.potions.mp;
      if (this.elPotMpCnt) this.elPotMpCnt.textContent = `×${snap.potions.mp}`;
    }

    const assault = snap.contra ?? null;
    const assaultVisible = assault !== null;
    if (this.elAssaultBtns && assaultVisible !== this.lastAssaultVisible) {
      this.lastAssaultVisible = assaultVisible;
      this.elAssaultBtns.classList.toggle('ui-hidden', !assaultVisible);
    }
    if (assault) {
      const codeMap: Record<string, string> = { spread: 'S', laser: 'L', machine: 'M', fire: 'F' };
      const curCode = assault.weapon ? (codeMap[assault.weapon] ?? 'W') : '-';
      const resCode = assault.reserveWeapon ? (codeMap[assault.reserveWeapon] ?? 'W') : '';
      const swapText = resCode ? `${curCode}⇄${resCode}` : `${t('touch.swap')} R`;
      if (this.elSwapBadge && swapText !== this.lastSwapText) {
        this.lastSwapText = swapText;
        this.elSwapBadge.textContent = swapText;
      }
      const noReserve = !assault.reserveWeapon;
      if (this.elSwapBtn && noReserve !== this.lastSwapDisabled) {
        this.lastSwapDisabled = noReserve;
        this.elSwapBtn.classList.toggle('is-empty', noReserve);
      }
      const bombs = Math.max(0, Math.floor(assault.novaBombs ?? 0));
      if (bombs !== this.lastBombCount) {
        this.lastBombCount = bombs;
        if (this.elBombCnt) this.elBombCnt.textContent = `×${bombs}`;
        if (this.elBombBtn) this.elBombBtn.classList.toggle('is-empty', bombs <= 0);
      }
    }

    if (this.elJumpBtn && this.isAirborne !== this.lastJumpAirborne) {
      this.lastJumpAirborne = this.isAirborne;
      this.elJumpBtn.classList.toggle('is-air-slam', this.isAirborne);
      if (this.elJumpLabel) this.elJumpLabel.textContent = this.isAirborne ? t('touch.airSlam') : t('touch.jump');
      if (this.elJumpIcon) this.elJumpIcon.innerHTML = this.isAirborne ? ICON_TOUCH_SLAM : ICON_TOUCH_JUMP;
    }

    if (this.elAtkBadge) {
      let badge = t('touch.attack');
      if (p.z > 14) {
        badge = p.airComboCount >= 2 ? t('touch.airSlam') : `AIR ${Math.max(1, p.airComboCount)}`;
      } else if (p.comboStep > 0 && p.state === 'attack') {
        badge = p.comboStep >= p.comboMax - 1 ? 'MAX!' : `${p.comboStep}/${p.comboMax}`;
      }
      if (badge !== this.lastAtkBadge) {
        this.lastAtkBadge = badge;
        this.elAtkBadge.textContent = badge;
      }
    }

    if (this.elDashBtn) {
      const dodgeCd = p.dodgeCooldown ?? 0;
      const dashOnCd = dodgeCd > 0.05;
      const hasPdBuff = (p.perfectDodgeBuffTimer ?? 0) > 0;
      if (dashOnCd !== this.lastDashOnCd) {
        this.lastDashOnCd = dashOnCd;
        this.elDashBtn.classList.toggle('on-cd', dashOnCd);
      }
      if (hasPdBuff !== this.lastDashPdBuff) {
        this.lastDashPdBuff = hasPdBuff;
        this.elDashBtn.classList.toggle('perfect-dodge-buff', hasPdBuff);
      }
      const wantDashText = dashOnCd ? `${dodgeCd.toFixed(1)}s` : hasPdBuff ? '✦!' : t('touch.dash');
      if (this.elDashLabel && wantDashText !== this.lastDashLabel) {
        this.lastDashLabel = wantDashText;
        this.elDashLabel.textContent = wantDashText;
      }
      const dashCdPct = dashOnCd
        ? Math.min(100, Math.max(0, Math.round(((dodgeCd / 0.62) * 100) / 5) * 5))
        : 0;
      if (this.elDashSweep && dashCdPct !== this.lastDashCdPct) {
        this.lastDashCdPct = dashCdPct;
        this.elDashSweep.style.setProperty('--cd-pct', `${dashCdPct}%`);
      }
    }

    const activePips = p.state === 'attack' ? Math.max(1, p.comboStep) : 0;
    if (activePips !== this.lastActivePips) {
      this.lastActivePips = activePips;
      for (let i = 0; i < this.elComboPips.length; i++) {
        this.elComboPips[i].classList.toggle('lit', i < activePips);
      }
    }

    const awkPctStr = `${Math.max(0, Math.min(100, Math.floor(p.awakeningCharge)))}%`;
    const inComboChain = p.comboStep >= 1;
    if (inComboChain !== this.lastInComboChain) {
      this.lastInComboChain = inComboChain;
      this.elActionCluster?.classList.toggle('in-combo-chain', inComboChain);
    }
    for (let idx = 0; idx < this.touchSkills.length; idx++) {
      const sk = this.touchSkills[idx];
      const cd = p.skillCooldowns[sk.moveId] ?? 0;
      const onCd = cd > 0.05;
      const readyAwk = sk.isAwk && p.awakeningCharge >= 100 && !onCd;
      const lowMp = !sk.isAwk && p.mp < sk.mp && !onCd;
      const cdPct = onCd
        ? Math.min(100, Math.max(0, Math.round(((cd / Math.max(0.5, sk.cd)) * 100) / 5) * 5))
        : 0;

      if (sk.btn) {
        if (this.prevOnCd[idx] && !onCd) {
          const btnRef = sk.btn;
          if (sk.justReadyTimer !== null) window.clearTimeout(sk.justReadyTimer);
          btnRef.classList.remove('just-ready');
          requestAnimationFrame(() => btnRef.classList.add('just-ready'));
          sk.justReadyTimer = window.setTimeout(() => {
            btnRef.classList.remove('just-ready');
            sk.justReadyTimer = null;
          }, 480);
        }
        this.prevOnCd[idx] = onCd;
        if (onCd !== sk.lastOnCd) {
          sk.lastOnCd = onCd;
          sk.btn.classList.toggle('on-cd', onCd);
        }
        if (lowMp !== sk.lastLowMp) {
          sk.lastLowMp = lowMp;
          sk.btn.classList.toggle('insufficient-mp', lowMp);
        }
        if (readyAwk !== sk.lastReadyAwk) {
          sk.lastReadyAwk = readyAwk;
          sk.btn.classList.toggle('awakening-ready', readyAwk);
        }
        if (sk.isAwk && awkPctStr !== sk.lastAwkPct) {
          sk.lastAwkPct = awkPctStr;
          sk.btn.style.setProperty('--awk-pct', awkPctStr);
        }
      }
      if (sk.sweepEl && cdPct !== sk.lastCdPct) {
        sk.lastCdPct = cdPct;
        sk.sweepEl.style.setProperty('--cd-pct', `${cdPct}%`);
      }
      if (sk.costEl && sk.isAwk) {
        const wantCost = onCd
          ? `${Math.ceil(cd)}s`
          : p.awakeningCharge >= 100
            ? 'READY'
            : `${Math.floor(p.awakeningCharge)}%`;
        if (wantCost !== sk.lastCostText) {
          sk.lastCostText = wantCost;
          sk.costEl.textContent = wantCost;
        }
      }
      if (sk.cdEl) {
        if (onCd !== sk.lastCdVisible) {
          sk.lastCdVisible = onCd;
          sk.cdEl.classList.toggle('ui-hidden', !onCd);
        }
        if (onCd) {
          const cdText = cd >= 10 ? `${Math.ceil(cd)}` : cd.toFixed(1);
          if (cdText !== sk.lastCdText) {
            sk.lastCdText = cdText;
            sk.cdEl.textContent = cdText;
          }
        }
      }
    }
  }

  destroy(): void {
    window.removeEventListener('pointermove', this.onWindowPointerMove);
    window.removeEventListener('pointerup', this.onWindowPointerEnd);
    window.removeEventListener('pointercancel', this.onWindowPointerEnd);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    for (const sk of this.touchSkills) {
      if (sk.castTimer !== null) {
        window.clearTimeout(sk.castTimer);
        sk.castTimer = null;
      }
      if (sk.rejectTimer !== null) {
        window.clearTimeout(sk.rejectTimer);
        sk.rejectTimer = null;
      }
      if (sk.justReadyTimer !== null) {
        window.clearTimeout(sk.justReadyTimer);
        sk.justReadyTimer = null;
      }
    }
    this.resetInput();
    this.root.innerHTML = '';
  }
}
