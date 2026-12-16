import type { ClassDef, GameSnapshot, InputState } from '../types.ts';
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

export class TouchControlsView {
  private root: HTMLElement;
  private classDef: ClassDef;
  private handlers: TouchControlsHandlers;

  private touchInput: InputState = emptyInput();
  private joyPointerId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;

  private buttonPointers = new Map<number, 'attack' | 'jump' | 'dash' | 'airSlam'>();
  private skillDrag: SkillDragState | null = null;
  private lastSkillPointerUpTs = 0;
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
          ? '觉醒'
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

    this.root.innerHTML = `
      <div class="touch-joy-zone" id="touch-joy-zone" aria-label="虚拟摇杆">
        <div class="touch-joy-base" id="touch-joy-base">
          <div class="touch-joy-sprint-ring" id="touch-joy-sprint-ring"></div>
          <div class="touch-joy-dir" id="touch-joy-dir"></div>
          <div class="touch-joy-knob" id="touch-joy-knob"></div>
        </div>
      </div>

      <div class="touch-deck-center">
        <button class="iron-btn touch-fs-btn" id="touch-fullscreen-btn" type="button">⛶ 横屏全屏</button>
      </div>

      <div class="touch-action-cluster" id="touch-action-cluster">
        <div class="touch-skill-cancel ui-hidden" id="touch-skill-cancel">
          <span class="touch-cancel-x" aria-hidden="true">✕</span>
          <span>取消施法</span>
        </div>
        <div class="touch-skill-aim ui-hidden" id="touch-skill-aim">
          <span class="touch-aim-arrow" id="touch-aim-arrow"></span>
          <span class="touch-aim-label" id="touch-aim-label"></span>
        </div>
        ${skillArcButtons}
        <button class="touch-pot-btn touch-pot-hp" id="touch-pot-hp" type="button" aria-label="生命药水">
          <span class="touch-pot-core">${ICON_HP_POT}</span>
          <span class="touch-pot-cnt" id="touch-pot-hp-cnt">×3</span>
        </button>
        <button class="touch-pot-btn touch-pot-mp" id="touch-pot-mp" type="button" aria-label="魔力药水">
          <span class="touch-pot-core">${ICON_MP_POT}</span>
          <span class="touch-pot-cnt" id="touch-pot-mp-cnt">×3</span>
        </button>
        <button class="touch-btn-round touch-btn-dash" id="touch-btn-dash" type="button" aria-label="闪避">
          <span class="touch-round-core">${ICON_TOUCH_DASH}</span>
          <span class="touch-round-label">闪避</span>
        </button>
        <button class="touch-btn-round touch-btn-jump" id="touch-btn-jump" type="button" aria-label="跳跃">
          <span class="touch-round-core" id="touch-jump-icon">${ICON_TOUCH_JUMP}</span>
          <span class="touch-round-label" id="touch-jump-label">跳跃</span>
        </button>
        <button class="touch-btn-attack class-${this.classDef.id}" id="touch-btn-attack" type="button" aria-label="普通攻击">
          <span class="touch-attack-core">
            <span class="touch-attack-pips" aria-hidden="true">
              <i data-combo-pip="0"></i><i data-combo-pip="1"></i><i data-combo-pip="2"></i><i data-combo-pip="3"></i>
            </span>
            <span class="touch-attack-art">${ATTACK_ICONS[this.classDef.id]}</span>
          </span>
          <span class="touch-attack-badge" id="touch-attack-badge">普攻</span>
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
        const pad = 54;
        const relX = Math.max(pad, Math.min(rect.width - pad, e.clientX - rect.left));
        const relY = Math.max(pad, Math.min(rect.height - pad, e.clientY - rect.top));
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
        };
        btn.classList.add('pressed');
        this.cancelZone?.classList.remove('ui-hidden', 'armed');
        this.handlers.onHaptic?.(8);
      });

      btn.addEventListener('pointermove', (e) => {
        const drag = this.skillDrag;
        if (!drag || drag.idx !== Number(btn.dataset.touchSkill) || e.pointerId !== drag.pointerId) return;
        e.preventDefault();

        const dx = e.clientX - drag.originX;
        const dy = e.clientY - drag.originY;
        const dist = Math.hypot(dx, dy);

        let insideCancel = false;
        if (this.cancelZone) {
          const r = this.cancelZone.getBoundingClientRect();
          const pad = 16;
          insideCancel =
            e.clientX >= r.left - pad &&
            e.clientX <= r.right + pad &&
            e.clientY >= r.top - pad &&
            e.clientY <= r.bottom + pad;
          this.cancelZone.classList.toggle('armed', insideCancel);
        }
        drag.cancelled = insideCancel;

        if (!insideCancel && dist > 18 && Math.abs(dx) > 10) {
          const facing: 1 | -1 = dx < 0 ? -1 : 1;
          drag.aimFacing = facing;
          if (this.aimBubble && this.aimArrow && this.aimLabel) {
            this.aimBubble.classList.remove('ui-hidden');
            this.aimArrow.textContent = facing < 0 ? '←' : '→';
            this.aimLabel.textContent = facing < 0 ? '朝左施放' : '朝右施放';
          }
        } else {
          drag.aimFacing = undefined;
          this.aimBubble?.classList.add('ui-hidden');
        }
      });

      const finishSkillDrag = (e: PointerEvent): void => {
        const drag = this.skillDrag;
        if (!drag || drag.idx !== Number(btn.dataset.touchSkill) || e.pointerId !== drag.pointerId) return;
        e.preventDefault();
        btn.classList.remove('pressed');
        this.cancelZone?.classList.add('ui-hidden');
        this.cancelZone?.classList.remove('armed');
        this.aimBubble?.classList.add('ui-hidden');
        this.skillDrag = null;
        this.lastSkillPointerUpTs = performance.now();

        if (e.type === 'pointerup' && !drag.cancelled) {
          this.handlers.onSkillTrigger(drag.idx, drag.aimFacing);
        } else if (drag.cancelled) {
          this.handlers.onHaptic?.(10);
        }
      };

      btn.addEventListener('pointerup', finishSkillDrag);
      btn.addEventListener('pointercancel', finishSkillDrag);
      btn.addEventListener('lostpointercapture', finishSkillDrag);

      btn.addEventListener('click', () => {
        if (performance.now() - this.lastSkillPointerUpTs < 350) return;
        const idx = Number(btn.dataset.touchSkill);
        if (!Number.isNaN(idx)) {
          this.handlers.onSkillTrigger(idx);
        }
      });
    });

    this.root.querySelector('#touch-pot-hp')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.handlers.onUsePotion('hp');
      this.handlers.onHaptic?.(10);
    });
    this.root.querySelector('#touch-pot-mp')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.handlers.onUsePotion('mp');
      this.handlers.onHaptic?.(10);
    });
    this.root.querySelector('#touch-fullscreen-btn')?.addEventListener('click', () => {
      this.handlers.onToggleFullscreen();
    });

    window.addEventListener('blur', this.onWindowBlur);
  }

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
      this.buttonPointers.set(e.pointerId, field);
      this.touchInput[field] = true;
      btn.classList.add('pressed');
      this.handlers.onHaptic?.(field === 'attack' ? 8 : 10);
      if (field === 'airSlam') {
        this.handlers.onAirSlam?.();
      }
      this.emitInput();
    });

    const release = (e: PointerEvent): void => {
      const bound = this.buttonPointers.get(e.pointerId);
      const activeField = bound ?? defaultField;
      if (!bound && !this.touchInput[activeField]) return;
      this.buttonPointers.delete(e.pointerId);
      let stillHeld = false;
      for (const v of this.buttonPointers.values()) {
        if (v === activeField) {
          stillHeld = true;
          break;
        }
      }
      this.touchInput[activeField] = stillHeld;
      if (defaultField === 'jump') {
        this.touchInput.jump = false;
        this.touchInput.airSlam = false;
      }
      if (!stillHeld) btn.classList.remove('pressed');
      this.emitInput();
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
      this.joyKnob.style.transform = `translate(calc(-50% + ${clampedX.toFixed(1)}px), calc(-50% + ${clampedY.toFixed(1)}px))`;
    }

    const active = dist >= deadzone;
    const normX = active ? Math.max(-1, Math.min(1, clampedX / maxR)) : 0;
    const normY = active ? Math.max(-1, Math.min(1, clampedY / maxR)) : 0;
    const ratio = Math.min(1, dist / maxR);
    const sprint = active && ratio >= 0.82;

    if (this.joyBase) {
      this.joyBase.classList.toggle('sprinting', sprint);
    }
    if (this.joyDir) {
      if (active) {
        const deg = (Math.atan2(rawDy, rawDx) * 180) / Math.PI;
        this.joyDir.style.opacity = '1';
        this.joyDir.style.transform = `translate(-50%, -50%) rotate(${deg.toFixed(1)}deg)`;
      } else {
        this.joyDir.style.opacity = '0';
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
      this.joyDir.style.opacity = '0';
    }
    if (this.joyKnob) {
      this.joyKnob.style.transform = 'translate(-50%, -50%)';
    }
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

    const hpCnt = this.root.querySelector<HTMLElement>('#touch-pot-hp-cnt');
    const mpCnt = this.root.querySelector<HTMLElement>('#touch-pot-mp-cnt');
    if (hpCnt) hpCnt.textContent = `×${snap.potions.hp}`;
    if (mpCnt) mpCnt.textContent = `×${snap.potions.mp}`;

    const jumpBtn = this.root.querySelector<HTMLButtonElement>('#touch-btn-jump');
    if (jumpBtn) {
      jumpBtn.classList.toggle('is-air-slam', this.isAirborne);
      const jumpLabel = this.root.querySelector<HTMLElement>('#touch-jump-label');
      const wantText = this.isAirborne ? '下劈' : '跳跃';
      if (jumpLabel && jumpLabel.textContent !== wantText) jumpLabel.textContent = wantText;
      if (this.isAirborne !== this.lastJumpAirborne) {
        this.lastJumpAirborne = this.isAirborne;
        const jumpIcon = this.root.querySelector<HTMLElement>('#touch-jump-icon');
        if (jumpIcon) jumpIcon.innerHTML = this.isAirborne ? ICON_TOUCH_SLAM : ICON_TOUCH_JUMP;
      }
    }

    const atkBadge = this.root.querySelector<HTMLElement>('#touch-attack-badge');
    if (atkBadge) {
      let badge = '普攻';
      if (p.z > 14) {
        badge = p.airComboCount >= 2 ? '下劈' : '空连';
      } else if (p.comboStep > 0 && p.state === 'attack') {
        badge = p.comboStep >= p.comboMax - 1 ? '终结!' : `${p.comboStep}/${p.comboMax}`;
      }
      if (atkBadge.textContent !== badge) atkBadge.textContent = badge;
    }

    const dashBtn = this.root.querySelector<HTMLButtonElement>('#touch-btn-dash');
    if (dashBtn) {
      const dodgeCd = p.dodgeCooldown ?? 0;
      const hasPdBuff = (p.perfectDodgeBuffTimer ?? 0) > 0;
      dashBtn.classList.toggle('on-cd', dodgeCd > 0.05);
      dashBtn.classList.toggle('perfect-dodge-buff', hasPdBuff);
      const dashLabel = dashBtn.querySelector<HTMLElement>('.touch-round-label');
      const wantDashText =
        dodgeCd > 0.05 ? `${dodgeCd.toFixed(1)}s` : hasPdBuff ? '反击!' : '闪避';
      if (dashLabel && dashLabel.textContent !== wantDashText) {
        dashLabel.textContent = wantDashText;
      }
    }

    const activePips = p.state === 'attack' ? Math.max(1, p.comboStep) : 0;
    this.root.querySelectorAll<HTMLElement>('[data-combo-pip]').forEach((pip) => {
      const idx = Number(pip.dataset.comboPip);
      pip.classList.toggle('lit', !Number.isNaN(idx) && idx < activePips);
    });

    this.classDef.skills.forEach((sk, idx) => {
      const btn = this.root.querySelector<HTMLButtonElement>(`[data-touch-skill="${idx}"]`);
      const cdEl = this.root.querySelector<HTMLElement>(`[data-touch-cd="${idx}"]`);
      const sweepEl = this.root.querySelector<HTMLElement>(`[data-touch-sweep="${idx}"]`);
      const costEl = btn?.querySelector<HTMLElement>('.touch-skill-cost');
      const cd = p.skillCooldowns[sk.moveId] ?? 0;
      const onCd = cd > 0.05;
      const isAwk = idx === 4 || Boolean(sk.requiresAwakening);
      const readyAwk = isAwk && p.awakeningCharge >= 100 && !onCd;
      const lowMp = !isAwk && p.mp < sk.mp && !onCd;
      const cdPct = onCd ? Math.max(0, Math.min(100, (cd / Math.max(0.5, sk.cd)) * 100)) : 0;

      if (btn) {
        if (this.prevOnCd[idx] && !onCd) {
          btn.classList.remove('just-ready');
          void btn.offsetWidth;
          btn.classList.add('just-ready');
          window.setTimeout(() => btn.classList.remove('just-ready'), 500);
        }
        this.prevOnCd[idx] = onCd;
        btn.classList.toggle('on-cd', onCd);
        btn.classList.toggle('insufficient-mp', lowMp);
        btn.classList.toggle('awakening-ready', readyAwk);
        if (isAwk) {
          btn.style.setProperty('--awk-pct', `${Math.max(0, Math.min(100, p.awakeningCharge)).toFixed(1)}%`);
        }
      }
      if (sweepEl) {
        sweepEl.style.setProperty('--cd-pct', `${cdPct.toFixed(1)}%`);
      }
      if (costEl && isAwk) {
        costEl.textContent =
          cd > 0.05
            ? `${Math.ceil(cd)}s`
            : p.awakeningCharge >= 100
              ? 'READY'
              : `${Math.floor(p.awakeningCharge)}%`;
      }
      if (cdEl) {
        if (cd > 0.05) {
          cdEl.classList.remove('ui-hidden');
          cdEl.textContent = cd >= 10 ? `${Math.ceil(cd)}` : cd.toFixed(1);
        } else {
          cdEl.classList.add('ui-hidden');
        }
      }
    });
  }

  destroy(): void {
    window.removeEventListener('blur', this.onWindowBlur);
    this.resetInput();
    this.root.innerHTML = '';
  }
}
