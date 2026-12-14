import type { ClassDef, GameSnapshot, InputState } from '../types.ts';
import { ICON_HP_POT, ICON_MP_POT } from './icons.ts';

export interface TouchControlsHandlers {
  onTouchInputChange: (next: InputState) => void;
  onSkillTrigger: (slotIndex: number) => void;
  onUsePotion: (kind: 'hp' | 'mp') => void;
  onToggleFullscreen: () => void;
}

/**
 * @param forced the platform's preference: the mobile apps always use the touch layout and the
 *   desktop app never does (even in a small window). `null` = decide from the screen (browser).
 */
export function detectTouchLayout(forced: boolean | null = null): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.search.includes('touch=1')) return true;
  if (forced !== null) return forced;
  if (window.matchMedia?.('(pointer: coarse)').matches) return true;
  if (window.innerWidth <= 900) return true;
  if (
    navigator.maxTouchPoints > 0 &&
    Math.min(window.innerWidth, window.innerHeight) <= 960
  ) {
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
  };
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class TouchControlsView {
  private root: HTMLElement;
  private classDef: ClassDef;
  private handlers: TouchControlsHandlers;

  private touchInput: InputState = emptyInput();
  private joyPointerId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;

  private buttonPointers = new Map<number, 'attack' | 'jump' | 'dash'>();
  private joyZone: HTMLElement | null = null;
  private joyBase: HTMLElement | null = null;
  private joyKnob: HTMLElement | null = null;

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
        const label = isAwk ? '觉醒' : sk.name.slice(0, 2);
        return `
          <button
            class="touch-skill-btn ${posClass}"
            data-touch-skill="${idx}"
            type="button"
            aria-label="${esc(sk.name)}"
          >
            <span class="touch-skill-label">${esc(label)}</span>
            <span class="touch-skill-cost">${isAwk ? '0%' : sk.mp}</span>
            <span class="touch-skill-cd ui-hidden" data-touch-cd="${idx}"></span>
          </button>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <div class="touch-joy-zone" id="touch-joy-zone" aria-label="虚拟摇杆">
        <div class="touch-joy-base" id="touch-joy-base">
          <div class="touch-joy-knob" id="touch-joy-knob"></div>
        </div>
      </div>

      <div class="touch-deck-center">
        <button class="iron-btn touch-fs-btn" id="touch-fullscreen-btn" type="button">⛶ 横屏全屏</button>
        <div class="touch-pots-row">
          <button class="touch-pot-btn" id="touch-pot-hp" type="button" aria-label="生命药水">
            ${ICON_HP_POT}
            <span id="touch-pot-hp-cnt">×3</span>
          </button>
          <button class="touch-pot-btn" id="touch-pot-mp" type="button" aria-label="魔力药水">
            ${ICON_MP_POT}
            <span id="touch-pot-mp-cnt">×3</span>
          </button>
        </div>
      </div>

      <div class="touch-action-cluster">
        ${skillArcButtons}
        <button class="touch-btn-round touch-btn-dash" id="touch-btn-dash" type="button">闪避</button>
        <button class="touch-btn-round touch-btn-jump" id="touch-btn-jump" type="button">跳跃</button>
        <button class="touch-btn-attack" id="touch-btn-attack" type="button">普攻</button>
      </div>
    `;

    this.joyZone = this.root.querySelector<HTMLElement>('#touch-joy-zone');
    this.joyBase = this.root.querySelector<HTMLElement>('#touch-joy-base');
    this.joyKnob = this.root.querySelector<HTMLElement>('#touch-joy-knob');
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
        const pad = 42;
        const relX = Math.max(pad, Math.min(rect.width - pad, e.clientX - rect.left));
        const relY = Math.max(pad, Math.min(rect.height - pad, e.clientY - rect.top));
        this.joyOriginX = rect.left + relX;
        this.joyOriginY = rect.top + relY;
        if (this.joyBase) {
          this.joyBase.style.left = `${relX}px`;
          this.joyBase.style.top = `${relY}px`;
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
        if (!Number.isNaN(idx)) {
          btn.classList.add('pressed');
          this.handlers.onSkillTrigger(idx);
        }
      });
      const clearPress = (): void => btn.classList.remove('pressed');
      btn.addEventListener('pointerup', clearPress);
      btn.addEventListener('pointercancel', clearPress);
      btn.addEventListener('pointerleave', clearPress);
    });

    this.root.querySelector('#touch-pot-hp')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.handlers.onUsePotion('hp');
    });
    this.root.querySelector('#touch-pot-mp')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.handlers.onUsePotion('mp');
    });
    this.root.querySelector('#touch-fullscreen-btn')?.addEventListener('click', () => {
      this.handlers.onToggleFullscreen();
    });

    window.addEventListener('blur', this.onWindowBlur);
  }

  private bindHoldButton(selector: string, field: 'attack' | 'jump' | 'dash'): void {
    const btn = this.root.querySelector<HTMLButtonElement>(selector);
    if (!btn) return;

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        // Ignore in headless environments without active pointer stream
      }
      this.buttonPointers.set(e.pointerId, field);
      this.touchInput[field] = true;
      btn.classList.add('pressed');
      this.emitInput();
    });

    const release = (e: PointerEvent): void => {
      const bound = this.buttonPointers.get(e.pointerId);
      if (bound !== field && !this.touchInput[field]) return;
      this.buttonPointers.delete(e.pointerId);
      let stillHeld = false;
      for (const v of this.buttonPointers.values()) {
        if (v === field) {
          stillHeld = true;
          break;
        }
      }
      this.touchInput[field] = stillHeld;
      if (!stillHeld) btn.classList.remove('pressed');
      this.emitInput();
    };

    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
  }

  private updateJoyVector(clientX: number, clientY: number): void {
    const maxR = 44;
    const rawDx = clientX - this.joyOriginX;
    const rawDy = clientY - this.joyOriginY;
    const dist = Math.hypot(rawDx, rawDy);
    const scale = dist > maxR ? maxR / dist : 1;
    const clampedX = rawDx * scale;
    const clampedY = rawDy * scale;

    if (this.joyKnob) {
      this.joyKnob.style.transform = `translate(calc(-50% + ${clampedX.toFixed(1)}px), calc(-50% + ${clampedY.toFixed(1)}px))`;
    }

    const left = clampedX <= -12;
    const right = clampedX >= 12;
    const up = clampedY <= -14;
    const down = clampedY >= 14;

    if (
      this.touchInput.left !== left ||
      this.touchInput.right !== right ||
      this.touchInput.up !== up ||
      this.touchInput.down !== down
    ) {
      this.touchInput.left = left;
      this.touchInput.right = right;
      this.touchInput.up = up;
      this.touchInput.down = down;
      this.emitInput();
    }
  }

  private resetJoystickVisual(): void {
    this.joyPointerId = null;
    if (this.joyBase) {
      this.joyBase.style.left = '50%';
      this.joyBase.style.top = '50%';
      this.joyBase.classList.remove('active');
    }
    if (this.joyKnob) {
      this.joyKnob.style.transform = 'translate(-50%, -50%)';
    }
    if (
      this.touchInput.left ||
      this.touchInput.right ||
      this.touchInput.up ||
      this.touchInput.down
    ) {
      this.touchInput.left = false;
      this.touchInput.right = false;
      this.touchInput.up = false;
      this.touchInput.down = false;
      this.emitInput();
    }
  }

  private onWindowBlur = (): void => {
    this.resetInput();
  };

  resetInput(): void {
    this.joyPointerId = null;
    this.buttonPointers.clear();
    this.touchInput = emptyInput();
    this.resetJoystickVisual();
    this.root
      .querySelectorAll('.pressed')
      .forEach((el) => el.classList.remove('pressed'));
    this.emitInput();
  }

  update(snap: GameSnapshot): void {
    const p = snap.player;
    if (!p) return;

    const hpCnt = this.root.querySelector<HTMLElement>('#touch-pot-hp-cnt');
    const mpCnt = this.root.querySelector<HTMLElement>('#touch-pot-mp-cnt');
    if (hpCnt) hpCnt.textContent = `×${snap.potions.hp}`;
    if (mpCnt) mpCnt.textContent = `×${snap.potions.mp}`;

    this.classDef.skills.forEach((sk, idx) => {
      const btn = this.root.querySelector<HTMLButtonElement>(`[data-touch-skill="${idx}"]`);
      const cdEl = this.root.querySelector<HTMLElement>(`[data-touch-cd="${idx}"]`);
      const costEl = btn?.querySelector<HTMLElement>('.touch-skill-cost');
      const cd = p.skillCooldowns[sk.moveId] ?? 0;
      const isAwk = idx === 4 || Boolean(sk.requiresAwakening);
      const readyAwk = isAwk && p.awakeningCharge >= 100 && cd <= 0.05;
      const lowMp = !isAwk && p.mp < sk.mp && cd <= 0.05;

      if (btn) {
        btn.classList.toggle('on-cd', cd > 0.05);
        btn.classList.toggle('insufficient-mp', lowMp);
        btn.classList.toggle('awakening-ready', readyAwk);
      }
      if (costEl && isAwk) {
        costEl.textContent = p.awakeningCharge >= 100 ? 'READY' : `${Math.floor(p.awakeningCharge)}%`;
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
