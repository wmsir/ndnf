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
} from '../data/constants.ts';
import { getAspectDef } from '../data/aspects.ts';
import { assets } from '../render/assets.ts';
import { renderElementalBondBar } from './boon-ui.ts';
import { getSkillIconSvg } from './skill-icons.ts';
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

export interface CombatHudHandlers {
  onSkillClick: (slotKey: '1' | '2' | '3' | '4' | '5') => void;
  onUsePotion: (kind: 'hp' | 'mp') => void;
  onToggleAudio: () => void;
  /** Opens the pause menu (resume / settings / abandon with confirm). */
  onPause: () => void;
  onToggleFullscreen?: () => void;
  onSkipTutorial?: () => void;
}

export class CombatHudView {
  private root: HTMLElement;
  private classDef: ClassDef;
  private handlers: CombatHudHandlers;
  private cutInMoveName = '';
  private lastSkillHtmlSig = '';
  private lastBondSig = '';
  private lastObjSig = '';
  private tutorialActive = false;
  private isDemo = false;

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
    this.classDef = classDef;
    this.lastSkillHtmlSig = '';
    this.renderShell();
  }

  triggerCutIn(moveName: string): void {
    this.cutInMoveName = moveName;
  }

  /** Dynamically updates displayed keybind/gamepad hints without rebuilding the HUD DOM. */
  setControlHints(opts: {
    skillKeys?: string[];
    potHpKey?: string;
    potMpKey?: string;
    kbHint?: string;
  }): void {
    if (opts.skillKeys) {
      opts.skillKeys.forEach((label, idx) => {
        const tag = this.root.querySelector<HTMLElement>(`[data-skill-key-label="${idx + 1}"]`);
        if (tag && tag.textContent !== label) tag.textContent = label;
      });
    }
    if (opts.potHpKey) {
      const el = this.root.querySelector<HTMLElement>('#hud-pot-hp-key');
      if (el && el.textContent !== opts.potHpKey) el.textContent = opts.potHpKey;
    }
    if (opts.potMpKey) {
      const el = this.root.querySelector<HTMLElement>('#hud-pot-mp-key');
      if (el && el.textContent !== opts.potMpKey) el.textContent = opts.potMpKey;
    }
    if (opts.kbHint) {
      const el = this.root.querySelector<HTMLElement>('#hud-kb-hint');
      if (el && el.textContent !== opts.kbHint) el.textContent = opts.kbHint;
    }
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
      <button class="skill-slot-btn ${isAwk ? 'is-awakening' : ''} ${elClass}" data-skill-key="${sk.key}" title="${esc(sk.name)} (${isAwk ? '觉醒100%' : `${sk.mp} MP`}) - ${esc(sk.desc)}" type="button">
        <span class="skill-key-tag" data-skill-key-label="${sk.key}">${sk.key}</span>
        <span class="skill-medallion-core">
          <span class="skill-medallion-svg">${getSkillIconSvg(sk.moveId)}</span>
          <span class="skill-cd-overlay ui-hidden" data-cd-overlay="${sk.key}"></span>
        </span>
        <span class="skill-slot-name">${esc(shortName)}</span>
        <span class="skill-slot-cost" data-skill-cost="${sk.key}">${isAwk ? '0%' : `${sk.mp}MP`}</span>
      </button>
    `;
      })
      .join('');

    this.lastObjSig = '';
    this.lastBondSig = '';

    this.root.innerHTML = `
      <div class="combat-hud" id="combat-hud-root">
        <div class="combat-hud-top-region">
          <div class="combat-hud-top">
            <div class="hud-left-col">
              <div class="hud-player-box">
                <img src="${esc(portraitUrl)}" alt="" style="${this.classDef.portraitFilter ? `filter:${esc(this.classDef.portraitFilter)};` : ''}width:48px;height:48px;border-radius:8px;border:1px solid var(--border-gold);object-fit:cover;" />
                <div class="orb-pair">
                  <div class="liquid-orb" title="生命值 HP">
                    <div class="liquid-orb-fill hp" id="hud-hp-fill" style="height:100%"></div>
                    <span class="liquid-orb-text" id="hud-hp-text">100%</span>
                  </div>
                  <div class="liquid-orb" title="魔法值 MP">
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
                    <span class="hud-dodge-chip is-ready" id="hud-dodge-chip">⚡ 闪避就绪</span>
                    <span class="hud-pdodge-chip ui-hidden" id="hud-pdodge-chip">✦ 极限反击 +45%</span>
                  </div>
                </div>
              </div>
              <div class="hud-bond-mobile" id="hud-bond-mobile"></div>
            </div>

            <div class="hud-boss-wrap" id="hud-boss-wrap"></div>

            <div class="hud-right-col">
              <div class="hud-minimap-bar">
                ${this.isDemo ? `<span class="badge-pill" id="hud-demo-badge" style="border-color:#ffd24c;color:#ffe69b;font-size:10px;padding:1px 6px">${esc(t('hud.demoTag'))}</span>` : ''}
                <span id="hud-room-badge" style="font-weight:800;color:#ffe4a6">${esc(t('hud.actRoom', { act: 1, layer: 1 }))}</span>
                <span id="hud-wave-badge" style="color:#c9a6ff;font-weight:800">${esc(t('hud.wave', { current: 1, total: 1 }))}</span>
                <span id="hud-enemy-badge" style="color:#ff8699;font-weight:800">${esc(t('hud.enemiesLeft', { count: 0 }))}</span>
                <span id="hud-mult-badge" style="color:#ff9d3b;font-weight:700">×1.0</span>
                <button class="audio-toggle-btn" id="hud-audio-btn" type="button">${esc(t('title.audioFlow'))}</button>
                <button class="iron-btn mobile-only-btn" id="hud-fullscreen-btn" style="padding:3px 8px;font-size:11px" type="button">⛶ ${esc(t('hud.fullscreen'))}</button>
                <button class="iron-btn" id="hud-pause-btn" style="padding:3px 8px;font-size:11px" type="button" title="${esc(t('hud.pause'))} [Esc / P]">⏸ ${esc(t('hud.pause'))}</button>
              </div>
              <div class="combo-badge-box" id="hud-combo-box" data-fever-tier="0">
                <div class="combo-rank-letter" id="hud-rank-letter" style="color:#6b7280">F</div>
                <div id="hud-combo-count" style="font-size:12px;font-weight:800;color:#ffe8b8">${esc(t('hud.combo', { count: 0 }))}</div>
                <div class="hud-fever-pill ui-hidden" id="hud-fever-pill"></div>
              </div>
            </div>
          </div>

          <div class="hud-center-stack" id="hud-center-stack">
            <div class="hud-objective-pill ui-hidden" id="hud-objective-pill"></div>
            <div class="hud-wave-banner ui-hidden" id="hud-wave-banner"></div>
            <div class="hud-multikill-pill ui-hidden" id="hud-multikill-pill"></div>
            <div class="hud-coach-pill ui-hidden" id="hud-coach-pill"></div>
            <div class="hud-challenge-timer ui-hidden" id="hud-challenge"></div>
          </div>
        </div>

        <div class="hud-go-banner ui-hidden" id="hud-go-banner">
          <div class="hud-go-title" id="hud-go-title">推进 ❯❯</div>
          <div class="hud-go-sub" id="hud-go-sub">向右推进</div>
        </div>
        <div class="hud-tutorial ui-hidden" id="hud-tutorial">
          <div class="hud-tutorial-step" id="hud-tutorial-step"></div>
          <div class="hud-tutorial-text" id="hud-tutorial-text"></div>
          <button class="iron-btn" id="hud-tutorial-skip" type="button">跳过引导</button>
        </div>

        <div class="combat-hud-bottom">
          <div id="hud-bond-wrap" class="hud-bond-desktop" style="pointer-events:auto;"></div>

          <div class="skill-dock">
            ${skillBtns}
            <div class="skill-dock-divider"></div>
            <button class="skill-slot-btn pot-slot" id="hud-pot-hp" type="button" title="使用生命药水 [Q]">
              <span class="skill-key-tag" id="hud-pot-hp-key">Q</span>
              <span class="skill-medallion-core pot-core hp">${ICON_HP_POT}</span>
              <span id="hud-pot-hp-cnt" class="skill-slot-cost" style="color:#ff8699">×3</span>
            </button>
            <button class="skill-slot-btn pot-slot" id="hud-pot-mp" type="button" title="使用魔力药水 [E]">
              <span class="skill-key-tag" id="hud-pot-mp-key">E</span>
              <span class="skill-medallion-core pot-core mp">${ICON_MP_POT}</span>
              <span id="hud-pot-mp-cnt" class="skill-slot-cost" style="color:#7ec8ff">×3</span>
            </button>
          </div>

          <div class="badge-pill hud-kb-hint" id="hud-kb-hint" style="font-size:11px;color:#c9c1d9;pointer-events:auto;">
            WASD移动 · J/左键普攻 · Space/K跳 · Shift/右键闪避 · 1-5技能
          </div>
        </div>

        <div class="awakening-cutin ui-hidden" id="hud-cutin">
          <div class="awakening-cutin-strip">
            <img src="${esc(portraitUrl)}" alt="" style="${this.classDef.portraitFilter ? `filter:${esc(this.classDef.portraitFilter)};` : ''}width:160px;height:160px;border-radius:12px;border:3px solid #ffe49e;object-fit:cover;box-shadow:0 0 30px rgba(255,215,100,0.6)" />
            <div>
              <div style="font-size:14px;letter-spacing:0.28em;color:#fff2c6;font-weight:800">深渊觉醒奥义</div>
              <div id="hud-cutin-title" style="font-size:40px;font-weight:900;color:#ffffff;font-family:var(--font-display);text-shadow:0 4px 16px rgba(0,0,0,0.85)">${esc(this.classDef.skills[4]?.name ?? '觉醒奥义')}</div>
            </div>
          </div>
        </div>
      </div>
    `;

    this.root.querySelectorAll<HTMLButtonElement>('[data-skill-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.skillKey as '1' | '2' | '3' | '4' | '5';
        if (key) this.handlers.onSkillClick(key);
      });
    });
    this.root.querySelector('#hud-pot-hp')?.addEventListener('click', () => {
      this.handlers.onUsePotion('hp');
    });
    this.root.querySelector('#hud-pot-mp')?.addEventListener('click', () => {
      this.handlers.onUsePotion('mp');
    });
    this.root.querySelector('#hud-audio-btn')?.addEventListener('click', () => {
      this.handlers.onToggleAudio();
    });
    this.root.querySelector('#hud-pause-btn')?.addEventListener('click', () => {
      this.handlers.onPause();
    });
    this.root.querySelector('#hud-fullscreen-btn')?.addEventListener('click', () => {
      this.handlers.onToggleFullscreen?.();
    });
    this.root.querySelector('#hud-tutorial-skip')?.addEventListener('click', () => {
      this.handlers.onSkipTutorial?.();
    });
  }

  /** Challenge-mode stopwatch / stage label; null hides it. */
  setChallengeText(text: string | null): void {
    const el = this.root.querySelector<HTMLElement>('#hud-challenge');
    if (!el) return;
    if (!text) {
      el.classList.add('ui-hidden');
      return;
    }
    if (el.textContent !== text) el.textContent = text;
    el.classList.remove('ui-hidden');
  }

  /** First-run guidance card; null hides it. */
  setTutorial(step: { index: number; total: number; text: string } | null): void {
    this.tutorialActive = Boolean(step);
    const box = this.root.querySelector<HTMLElement>('#hud-tutorial');
    if (!box) return;
    if (!step) {
      box.classList.add('ui-hidden');
      return;
    }
    const stepEl = this.root.querySelector<HTMLElement>('#hud-tutorial-step');
    const textEl = this.root.querySelector<HTMLElement>('#hud-tutorial-text');
    const label = `新手引导 ${step.index + 1}/${step.total}`;
    if (stepEl && stepEl.textContent !== label) stepEl.textContent = label;
    if (textEl && textEl.textContent !== step.text) textEl.textContent = step.text;
    box.classList.remove('ui-hidden');
  }

  update(snap: GameSnapshot): void {
    const p = snap.player;
    if (!p) return;

    const hpPct = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100));
    const mpPct = Math.max(0, Math.min(100, (p.mp / Math.max(1, p.maxMp)) * 100));

    const hpFill = this.root.querySelector<HTMLElement>('#hud-hp-fill');
    const mpFill = this.root.querySelector<HTMLElement>('#hud-mp-fill');
    const hpText = this.root.querySelector<HTMLElement>('#hud-hp-text');
    const mpText = this.root.querySelector<HTMLElement>('#hud-mp-text');
    if (hpFill) hpFill.style.height = `${hpPct.toFixed(1)}%`;
    if (mpFill) mpFill.style.height = `${mpPct.toFixed(1)}%`;
    if (hpText) hpText.textContent = `${Math.ceil(p.hp)}`;
    if (mpText) mpText.textContent = `${Math.ceil(p.mp)}`;

    const mHpFill = this.root.querySelector<HTMLElement>('#hud-m-hp-fill');
    const mMpFill = this.root.querySelector<HTMLElement>('#hud-m-mp-fill');
    const mHpText = this.root.querySelector<HTMLElement>('#hud-m-hp-text');
    const mMpText = this.root.querySelector<HTMLElement>('#hud-m-mp-text');
    if (mHpFill) mHpFill.style.width = `${hpPct.toFixed(1)}%`;
    if (mMpFill) mMpFill.style.width = `${mpPct.toFixed(1)}%`;
    if (mHpText) mHpText.textContent = `${Math.ceil(p.hp)}`;
    if (mMpText) mMpText.textContent = `${Math.ceil(p.mp)}`;

    const enh = this.root.querySelector<HTMLElement>('#hud-enhance-badge');
    if (enh) enh.textContent = `+${p.weaponEnhanceLevel}`;

    const atkLine = this.root.querySelector<HTMLElement>('#hud-atk-line');
    if (atkLine) {
      const asp = getAspectDef(snap.aspectId);
      const aspSuffix = asp ? ` · ⚒️${asp.name}` : '';
      const want = `ATK ${Math.round(p.atk)} · 暴击 ${Math.round(p.critRate * 100)}%${aspSuffix}`;
      if (atkLine.textContent !== want) atkLine.textContent = want;
    }

    const awkFill = this.root.querySelector<HTMLElement>('#hud-awakening-fill');
    if (awkFill) {
      awkFill.style.width = `${Math.max(0, Math.min(100, p.awakeningCharge)).toFixed(1)}%`;
    }

    const dodgeChip = this.root.querySelector<HTMLElement>('#hud-dodge-chip');
    if (dodgeChip) {
      const dodgeCd = p.dodgeCooldown ?? 0;
      const onCd = dodgeCd > 0.05;
      dodgeChip.classList.toggle('on-cd', onCd);
      dodgeChip.classList.toggle('is-ready', !onCd);
      const want = onCd ? `闪避 ${dodgeCd.toFixed(1)}s` : '⚡ 闪避就绪';
      if (dodgeChip.textContent !== want) dodgeChip.textContent = want;
    }

    const pdodgeChip = this.root.querySelector<HTMLElement>('#hud-pdodge-chip');
    if (pdodgeChip) {
      const pdTimer = p.perfectDodgeBuffTimer ?? 0;
      if (pdTimer > 0.05) {
        pdodgeChip.classList.remove('ui-hidden');
        const want = `✦ 极限反击 +45% (${pdTimer.toFixed(1)}s)`;
        if (pdodgeChip.textContent !== want) pdodgeChip.textContent = want;
      } else {
        pdodgeChip.classList.add('ui-hidden');
      }
    }

    // Room, wave, enemies & audio toggle
    const isEn = getLocale() === 'en-US';
    const roomBadge = this.root.querySelector<HTMLElement>('#hud-room-badge');
    if (roomBadge) {
      const base =
        snap.endlessDepth > 0
          ? isEn
            ? t('hud.endlessDepth', { depth: snap.endlessDepth })
            : `无尽深潜 第${snap.endlessDepth}层`
          : isEn
            ? t('hud.actRoom', { act: snap.act, layer: snap.layer + 1 })
            : `第 ${snap.act} 幕 · ${snap.layer + 1}/${LAYERS_PER_ACT}`;
      const themeSuffix = snap.roomTheme ? ` · ${ROOM_THEME_TAG[snap.roomTheme]}` : '';
      const want = `${base}${themeSuffix}`;
      if (roomBadge.textContent !== want) roomBadge.textContent = want;
    }
    const waveBadge = this.root.querySelector<HTMLElement>('#hud-wave-badge');
    if (waveBadge) {
      waveBadge.textContent = isEn
        ? t('hud.wave', { current: snap.waveIndex, total: snap.totalWaves })
        : `第 ${snap.waveIndex}/${snap.totalWaves} 波`;
    }
    const enemyBadge = this.root.querySelector<HTMLElement>('#hud-enemy-badge');
    if (enemyBadge) {
      enemyBadge.textContent = isEn
        ? t('hud.enemiesLeft', { count: snap.enemiesAlive })
        : `魔物 ${snap.enemiesAlive}`;
    }
    const waveBanner = this.root.querySelector<HTMLElement>('#hud-wave-banner');
    if (waveBanner) {
      if (!this.tutorialActive && snap.waveBannerTimer > 0 && snap.waveBannerText) {
        waveBanner.textContent = snap.waveBannerText;
        waveBanner.classList.remove('ui-hidden');
      } else {
        waveBanner.classList.add('ui-hidden');
      }
    }
    const nav = snap.navigation;
    const objEl = this.root.querySelector<HTMLElement>('#hud-objective-pill');
    if (objEl) {
      const trial = snap.roomTrial ?? null;
      const objText = nav?.objectiveText ?? '';
      if (!this.tutorialActive && (objText || trial)) {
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
          objEl.innerHTML = `${objText ? `<span class="hud-obj-text">${esc(objText)}</span>` : ''}${trialHtml}`;
        }
        objEl.classList.toggle('has-boss', Boolean(snap.boss || (snap.pillar && !snap.pillar.cleared)));
        objEl.classList.toggle('is-cleared', nav?.phase === 'cleared');
        objEl.classList.remove('ui-hidden');
      } else {
        this.lastObjSig = '';
        objEl.classList.add('ui-hidden');
      }
    }
    const goBanner = this.root.querySelector<HTMLElement>('#hud-go-banner');
    if (goBanner) {
      const showGo = Boolean(nav?.showGoBanner);
      goBanner.classList.toggle('ui-hidden', !showGo);
      if (showGo && nav) {
        goBanner.classList.toggle('dir-left', nav.goDirection === 'left');
        goBanner.classList.toggle('is-clear', nav.phase === 'cleared');
        const goTitleEl = this.root.querySelector<HTMLElement>('#hud-go-title');
        const goSubEl = this.root.querySelector<HTMLElement>('#hud-go-sub');
        if (goTitleEl && goTitleEl.textContent !== nav.goTitle) goTitleEl.textContent = nav.goTitle;
        if (goSubEl && goSubEl.textContent !== nav.goSubtitle) goSubEl.textContent = nav.goSubtitle;
      }
    }
    const coachEl = this.root.querySelector<HTMLElement>('#hud-coach-pill');
    if (coachEl) {
      const waveShowing = snap.waveBannerTimer > 0 && Boolean(snap.waveBannerText);
      const rawHint = !this.tutorialActive ? snap.coachHint : null;
      // Avoid piling 3+ center banners when a dramatic wave/phase banner is already displayed
      const hint = rawHint && (!waveShowing || rawHint.tone === 'warn') ? rawHint : null;
      if (hint) {
        if (coachEl.textContent !== hint.text) coachEl.textContent = hint.text;
        coachEl.className = `hud-coach-pill tone-${hint.tone}`;
      } else {
        coachEl.className = 'hud-coach-pill ui-hidden';
      }
    }
    const potHpBtn = this.root.querySelector<HTMLElement>('#hud-pot-hp');
    potHpBtn?.classList.toggle(
      'guide-pulse',
      Boolean(!this.tutorialActive && snap.coachHint?.target === 'pot-hp'),
    );
    const multBadge = this.root.querySelector<HTMLElement>('#hud-mult-badge');
    if (multBadge) multBadge.textContent = `×${snap.extractionMult.toFixed(1)}`;

    const audioBtn = this.root.querySelector<HTMLButtonElement>('#hud-audio-btn');
    if (audioBtn) {
      audioBtn.textContent = snap.audioMode === 'flow' ? t('title.audioFlow') : t('title.audioSynth');
      audioBtn.classList.toggle('is-synth', snap.audioMode === 'synth');
    }
    const pauseBtn = this.root.querySelector<HTMLButtonElement>('#hud-pause-btn');
    if (pauseBtn) {
      const wantPause = `⏸ ${t('hud.pause')}`;
      if (pauseBtn.textContent !== wantPause) pauseBtn.textContent = wantPause;
    }
    const fsBtn = this.root.querySelector<HTMLButtonElement>('#hud-fullscreen-btn');
    if (fsBtn) {
      const wantFs = `⛶ ${t('hud.fullscreen')}`;
      if (fsBtn.textContent !== wantFs) fsBtn.textContent = wantFs;
    }

    // Combo, Rank & Live Fever Indicator
    const comboBox = this.root.querySelector<HTMLElement>('#hud-combo-box');
    const rankLetter = this.root.querySelector<HTMLElement>('#hud-rank-letter');
    const comboCount = this.root.querySelector<HTMLElement>('#hud-combo-count');
    const feverPill = this.root.querySelector<HTMLElement>('#hud-fever-pill');
    if (rankLetter) {
      rankLetter.textContent = snap.comboRank;
      rankLetter.style.color = getRankColor(snap.comboRank);
    }
    if (comboCount) comboCount.textContent = t('hud.combo', { count: snap.comboCount });
    const fever = snap.fever;
    if (comboBox) {
      comboBox.dataset.feverTier = String(fever?.tier ?? 0);
    }
    if (feverPill) {
      if (fever && fever.tier >= 1) {
        const txt = `🔥 ${fever.label} · ${fever.shortLabel}`;
        if (feverPill.textContent !== txt) feverPill.textContent = txt;
        feverPill.style.color = fever.color;
        feverPill.style.borderColor = fever.color;
        feverPill.classList.remove('ui-hidden');
      } else {
        feverPill.classList.add('ui-hidden');
      }
    }

    // Multi-kill streak callout pill
    const mkPill = this.root.querySelector<HTMLElement>('#hud-multikill-pill');
    if (mkPill) {
      if (!this.tutorialActive && snap.multiKill && snap.multiKill.timer > 0) {
        if (mkPill.textContent !== snap.multiKill.label) {
          mkPill.textContent = snap.multiKill.label;
        }
        mkPill.classList.remove('ui-hidden');
      } else {
        mkPill.classList.add('ui-hidden');
      }
    }

    // Boss or Pillar Multi-Bar
    const bossWrap = this.root.querySelector<HTMLElement>('#hud-boss-wrap');
    if (bossWrap) {
      if (snap.boss) {
        const b = snap.boss;
        const bars = Math.max(1, b.hpBars || 5);
        const perBar = Math.max(1, b.maxHp / bars);
        const barsLeft = Math.max(0, Math.ceil(b.hp / perBar));
        const rem = b.hp <= 0 ? 0 : b.hp - (barsLeft - 1) * perBar;
        const topPct = Math.max(0, Math.min(100, (rem / perBar) * 100));
        const topColor = BOSS_BAR_COLORS[(barsLeft - 1) % BOSS_BAR_COLORS.length];
        const underColor =
          barsLeft > 1
            ? BOSS_BAR_COLORS[(barsLeft - 2) % BOSS_BAR_COLORS.length]
            : '#221426';
        const bossPortrait =
          (b.portrait ? assets.getUrl(b.portrait) : '') ||
          `./assets/portraits/${b.portrait ?? 'boss-tau-portrait'}.png`;
        const tMax = b.toughnessMax ?? 0;
        const tCur = b.toughness ?? tMax;
        const breakTimer = b.staggerBreakTimer ?? 0;
        let toughnessHtml = '';
        if (tMax > 0) {
          if (breakTimer > 0) {
            const bPct = Math.max(0, Math.min(100, (breakTimer / 3.2) * 100));
            toughnessHtml = `
              <div class="boss-toughness-track is-broken">
                <div class="boss-toughness-fill broken" style="width:${bPct.toFixed(1)}%"></div>
                <span class="boss-toughness-label broken">⚡ 破防虚弱 伤害+50%! (${breakTimer.toFixed(1)}s)</span>
              </div>
            `;
          } else {
            const tPct = Math.max(0, Math.min(100, (tCur / tMax) * 100));
            toughnessHtml = `
              <div class="boss-toughness-track">
                <div class="boss-toughness-fill" style="width:${tPct.toFixed(1)}%"></div>
                <span class="boss-toughness-label">韧性 ${Math.ceil(tCur)}/${Math.ceil(tMax)}</span>
              </div>
            `;
          }
        }

        bossWrap.innerHTML = `
          <div class="boss-bar-card ${breakTimer > 0 ? 'is-stagger-broken' : ''}">
            <img class="boss-portrait-mini" src="${esc(bossPortrait)}" alt="" />
            <div style="flex:1;min-width:0">
              <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;margin-bottom:4px;gap:8px;">
                <span style="font-weight:900;color:#ffe6b3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(b.name)} ${b.phase > 1 ? `<span class="badge-pill" style="font-size:10px;padding:1px 6px;border-color:#ff425e;color:#ff9dad">P${b.phase} 狂暴</span>` : ''}</span>
                <span style="font-weight:800;color:${topColor};flex-shrink:0">×${barsLeft} 条 (${Math.ceil(b.hp)}/${Math.ceil(b.maxHp)})</span>
              </div>
              <div class="boss-hp-track">
                <div class="boss-hp-under" style="width:100%;background:${underColor};opacity:0.65"></div>
                <div class="boss-hp-top" style="width:${topPct.toFixed(1)}%;background:${topColor}"></div>
              </div>
              ${toughnessHtml}
            </div>
          </div>
        `;
      } else if (snap.pillar && !snap.pillar.cleared) {
        const pil = snap.pillar;
        const pct = Math.max(0, Math.min(100, (pil.hp / Math.max(1, pil.maxHp)) * 100));
        bossWrap.innerHTML = `
          <div class="boss-bar-card" style="border-color:#b46bff">
            <div style="font-size:24px">🔮</div>
            <div style="flex:1">
              <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
                <span style="font-weight:900;color:#e5c8ff">${pil.activated ? '裂隙魔潮降临 · 清剿魔物群！' : '裂隙魔碑 · 击碎以召唤异界秘藏'}</span>
                <span style="color:#d1a6ff">${Math.ceil(pil.hp)}/${Math.ceil(pil.maxHp)}</span>
              </div>
              <div class="boss-hp-track">
                <div class="boss-hp-top" style="width:${pct.toFixed(1)}%;background:linear-gradient(90deg,#8f3fff,#ffd24c)"></div>
              </div>
            </div>
          </div>
        `;
      } else {
        bossWrap.innerHTML = '';
      }
    }

    // Potions
    const hpCnt = this.root.querySelector<HTMLElement>('#hud-pot-hp-cnt');
    const mpCnt = this.root.querySelector<HTMLElement>('#hud-pot-mp-cnt');
    if (hpCnt) hpCnt.textContent = `×${snap.potions.hp}`;
    if (mpCnt) mpCnt.textContent = `×${snap.potions.mp}`;

    // Skill cooldowns & awakening progress
    for (const sk of this.classDef.skills) {
      const btn = this.root.querySelector<HTMLButtonElement>(`[data-skill-key="${sk.key}"]`);
      const overlay = this.root.querySelector<HTMLElement>(`[data-cd-overlay="${sk.key}"]`);
      const costEl = this.root.querySelector<HTMLElement>(`[data-skill-cost="${sk.key}"]`);
      const cd = p.skillCooldowns[sk.moveId] ?? 0;
      const isAwk = Boolean(sk.requiresAwakening) || sk.key === '5';
      if (btn) {
        btn.classList.toggle('on-cd', cd > 0.05);
        btn.classList.toggle(
          'insufficient-mp',
          Boolean(!isAwk && p.mp < sk.mp && cd <= 0.05),
        );
        btn.classList.toggle(
          'awakening-ready',
          Boolean(isAwk && p.awakeningCharge >= 100 && cd <= 0.05),
        );
        if (isAwk) {
          btn.style.setProperty('--awk-pct', `${Math.max(0, Math.min(100, p.awakeningCharge)).toFixed(1)}%`);
        }
      }
      if (costEl && isAwk) {
        const wantCost =
          cd > 0.05
            ? t('hud.awakeningCd', { sec: Math.ceil(cd) })
            : p.awakeningCharge >= 100
              ? t('hud.awakeningReady')
              : `${Math.floor(p.awakeningCharge)}%`;
        if (costEl.textContent !== wantCost) costEl.textContent = wantCost;
      }
      if (overlay) {
        if (cd > 0.05) {
          overlay.classList.remove('ui-hidden');
          overlay.textContent = cd >= 10 ? `${Math.ceil(cd)}` : cd.toFixed(1);
        } else {
          overlay.classList.add('ui-hidden');
        }
      }
    }

    // Elemental Bond Strip (desktop bottom-left + compact mobile top-left corner badge)
    const bondSig = `${snap.boonIds.join(',')}|${snap.duoIds.join(',')}`;
    if (bondSig !== this.lastBondSig) {
      this.lastBondSig = bondSig;
      const html = renderElementalBondBar(snap.boonIds, snap.duoIds);
      const bondWrap = this.root.querySelector<HTMLElement>('#hud-bond-wrap');
      if (bondWrap) bondWrap.innerHTML = html;
      const mobileBondWrap = this.root.querySelector<HTMLElement>('#hud-bond-mobile');
      if (mobileBondWrap) {
        mobileBondWrap.innerHTML =
          snap.boonIds.length > 0 || snap.duoIds.length > 0 ? html : '';
      }
    }

    // Awakening Cut-In Banner
    const cutinEl = this.root.querySelector<HTMLElement>('#hud-cutin');
    const cutinTitle = this.root.querySelector<HTMLElement>('#hud-cutin-title');
    if (cutinEl) {
      if (snap.awakeningCutInTimer > 0) {
        cutinEl.classList.remove('ui-hidden');
        if (cutinTitle && this.cutInMoveName) {
          cutinTitle.textContent = this.cutInMoveName;
        }
      } else {
        cutinEl.classList.add('ui-hidden');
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
  const isFinalAct = opts.act >= 3 || opts.endlessDepth > 0;
  container.innerHTML = `
    <div class="modal-overlay" data-modal="extract-decision">
      <div class="gothic-panel" style="width:740px;max-width:100%;padding:26px;display:flex;flex-direction:column;gap:18px;">
        <div style="text-align:center">
          <div style="font-size:12px;letter-spacing:0.25em;color:var(--gold)">${opts.endlessDepth > 0 ? '无尽层已肃清' : '领主已陨落'} · 深渊抉择时刻</div>
          <div style="font-size:26px;font-weight:900;color:#ffe6ab;font-family:var(--font-display);margin-top:4px">
            ${isFinalAct ? '魔君陨落 · 撤离或撕裂无尽深渊' : `第 ${opts.act} 幕领主已败 · 选择你的命运`}
          </div>
          <div style="font-size:13px;color:var(--text-secondary);margin-top:6px">
            当前累计收益：${ICON_GOLD} ${opts.goldEarned} · ${ICON_CRYSTAL} ${opts.crystalsEarned} · ${ICON_SOUL}魂 ${opts.soulsEarned} · 装备 ${opts.itemsCount} 件（当前倍率 ×${opts.currentMult.toFixed(1)}）
          </div>
        </div>

        <div class="modal-two-col" style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
          <button class="boon-card" id="btn-safe-extract" style="min-height:170px;border-color:#52e088" type="button">
            <div>
              <div style="font-size:20px;font-weight:900;color:#8effb5">🛡️ 安全撤离</div>
              <div style="font-size:13px;color:#d6cee3;margin-top:8px;line-height:1.55">
                立刻开启四选二通关翻牌，将本局全部金币、深渊结晶、装备带回破晓营地！
              </div>
            </div>
            <div style="font-size:13px;font-weight:800;color:#8effb5">锁定全部战利品 →</div>
          </button>

          <button class="boon-card" id="btn-tear-descend" style="min-height:170px;border-color:#ff425e;box-shadow:0 0 24px rgba(255,66,94,0.22)" type="button">
            <div>
              <div style="font-size:20px;font-weight:900;color:#ff8ea0">⚡ 撕裂深渊 · 继续下潜（×${opts.nextMult.toFixed(1)}）</div>
              <div style="font-size:13px;color:#d6cee3;margin-top:8px;line-height:1.55">
                ${isFinalAct ? '强行撕裂无尽深渊第 ' + (opts.endlessDepth + 1) + ' 层！敌方大幅强化，但全收益跃升至 ×' + opts.nextMult.toFixed(1) + ' 倍！' : '向第 ' + (opts.act + 1) + ' 幕深渊星图继续推进！收益倍率跃升至 ×' + opts.nextMult.toFixed(1) + ' 倍。'}
              </div>
            </div>
            <div style="font-size:13px;font-weight:800;color:#ff8ea0">高风险高回报 →</div>
          </button>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-safe-extract')?.addEventListener('click', opts.onExtract);
  container.querySelector('#btn-tear-descend')?.addEventListener('click', opts.onDescend);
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
  const cardsHtml = opts.cards
    .map((c) => {
      let body = `<div style="font-size:32px">🎴</div><div style="font-size:13px;font-weight:700;color:#ffe4a6">点击翻牌领奖</div>`;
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
      return `
        <button class="reward-flip-card ${c.flipped ? 'flipped' : ''}" data-card-idx="${c.index}" ${c.flipped || opts.flipsRemaining <= 0 ? 'disabled' : ''} type="button">
          ${body}
        </button>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="modal-overlay" data-modal="victory-cards">
      <div class="gothic-panel" style="width:820px;max-width:100%;padding:22px;display:flex;flex-direction:column;gap:14px;">
        <div style="text-align:center">
          <div style="font-size:26px;font-weight:900;color:#ffd35c;font-family:var(--font-display)">凯旋通关 · 深渊四卡翻牌</div>
          <div style="font-size:13px;color:var(--text-secondary);margin-top:4px">${esc(opts.summaryText)} · 还可翻开 <strong style="color:#ffe4a6">${opts.flipsRemaining}</strong> 张战利品卡</div>
        </div>
        <div class="clear-cards-row">
          ${cardsHtml}
        </div>
        ${renderRunEngagementBlock(opts.highlights, opts.masterySummary, opts.nextGoalText)}
        <div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap;">
          ${opts.onPlayAgain ? `<button class="bronze-btn primary" id="victory-play-again" type="button">⚡ 立刻再来一局</button>` : ''}
          <button class="bronze-btn ${opts.onPlayAgain ? '' : 'primary'}" id="victory-return-hub" type="button">
            ${opts.flipsRemaining > 0 ? '跳过翻牌并返回营地' : '满载归来 · 返回破晓营地'}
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
  container.innerHTML = `
    <div class="modal-overlay" data-modal="gameover">
      <div class="gothic-panel" style="width:620px;max-width:100%;padding:24px;display:flex;flex-direction:column;gap:14px;text-align:center;">
        <div style="font-size:34px">💀</div>
        <div style="font-size:25px;font-weight:900;color:#ff5268;font-family:var(--font-display)">冒险者倒下了</div>
        <div style="font-size:13px;color:var(--text-secondary)">${esc(opts.reason)}</div>
        <div style="font-size:12px;color:#d8cfe6;background:rgba(25,18,32,0.8);padding:10px;border-radius:6px;border:1px solid #453554">
          若放弃复活：将保留部分探索结晶（+${opts.crystalsRetained} ${ICON_CRYSTAL} / +${opts.goldRetained} ${ICON_GOLD}）与全部职业精通经验，本局未撤离装备（${opts.itemsLostCount} 件）将遗落深渊。
        </div>
        ${renderRunEngagementBlock(opts.highlights, opts.masterySummary, opts.nextGoalText)}
        <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
          <button class="bronze-btn primary" id="btn-revive-coin" ${opts.reviveCoins <= 0 ? 'disabled' : ''} type="button">
            ${ICON_REVIVE} 使用复活币原地满血复苏 (剩余 ${opts.reviveCoins})
          </button>
          ${opts.secondWind ? `<button class="bronze-btn" id="btn-second-wind" type="button">${esc(opts.secondWind.label)}</button>` : ''}
          ${opts.onPlayAgain ? `<button class="bronze-btn violet" id="btn-gameover-again" type="button">⚡ 立刻再来一局</button>` : ''}
          <button class="iron-btn" id="btn-gameover-hub" type="button">结算并返回营地</button>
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
}

export function describeEquipmentLine(item: EquipmentItem): string {
  return `+${item.enhanceLevel} ${item.name} [${RARITY_META[item.rarity].name}]`;
}
