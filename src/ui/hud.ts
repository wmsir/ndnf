import type {
  ClassDef,
  ComboRank,
  EquipmentItem,
  GameSnapshot,
  RewardCard,
} from '../types.ts';
import {
  COMBO_RANK_THRESHOLDS,
  LAYERS_PER_ACT,
  RARITY_META,
} from '../data/constants.ts';
import { assets } from '../render/assets.ts';
import { renderElementalBondBar } from './boon-ui.ts';
import {
  ICON_CRYSTAL,
  ICON_GOLD,
  ICON_HP_POT,
  ICON_MP_POT,
  ICON_REVIVE,
  ICON_SOUL,
} from './icons.ts';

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

  constructor(
    root: HTMLElement,
    classDef: ClassDef,
    handlers: CombatHudHandlers,
  ) {
    this.root = root;
    this.classDef = classDef;
    this.handlers = handlers;
    this.renderShell();
  }

  /**
   * Shows the keys the player actually uses (custom bindings or controller buttons) on the
   * skill and potion slots and in the bottom hint. Touch layouts hide these tags anyway.
   */
  setControlLabels(labels: { skills: string[]; hp: string; mp: string; hint: string }): void {
    this.root.querySelectorAll<HTMLElement>('[data-skill-key] .skill-key-tag').forEach((tag, i) => {
      if (labels.skills[i] !== undefined) tag.textContent = labels.skills[i];
    });
    const hpTag = this.root.querySelector<HTMLElement>('#hud-pot-hp .skill-key-tag');
    if (hpTag) hpTag.textContent = labels.hp;
    const mpTag = this.root.querySelector<HTMLElement>('#hud-pot-mp .skill-key-tag');
    if (mpTag) mpTag.textContent = labels.mp;
    this.root.querySelector('#hud-pot-hp')?.setAttribute('title', `使用生命药水 [${labels.hp}]`);
    this.root.querySelector('#hud-pot-mp')?.setAttribute('title', `使用魔力药水 [${labels.mp}]`);
    const hint = this.root.querySelector<HTMLElement>('.hud-kb-hint');
    if (hint) hint.textContent = labels.hint;
  }

  setClassDef(classDef: ClassDef): void {
    this.classDef = classDef;
    this.lastSkillHtmlSig = '';
    this.renderShell();
  }

  triggerCutIn(moveName: string): void {
    this.cutInMoveName = moveName;
  }

  private renderShell(): void {
    const portraitUrl =
      assets.getUrl(this.classDef.portrait) ||
      `./assets/portraits/${this.classDef.portrait}.png`;

    const skillBtns = this.classDef.skills
      .map(
        (sk) => `
      <button class="skill-slot-btn" data-skill-key="${sk.key}" title="${esc(sk.name)} (${sk.mp} MP) - ${esc(sk.desc)}" type="button">
        <span class="skill-key-tag">${sk.key}/${sk.altKey}</span>
        <span style="font-size:11px;font-weight:800;line-height:1.15;margin-top:8px">${esc(sk.name.slice(0, 4))}</span>
        <span style="font-size:10px;color:#7ec8ff">${sk.requiresAwakening ? '觉醒100%' : `${sk.mp} MP`}</span>
        <div class="skill-cd-overlay ui-hidden" data-cd-overlay="${sk.key}"></div>
      </button>
    `,
      )
      .join('');

    this.root.innerHTML = `
      <div class="combat-hud" id="combat-hud-root">
        <div class="combat-hud-top">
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
            <div style="flex:1;min-width:0">
              <div style="display:flex;align-items:center;gap:6px;">
                <span id="hud-player-name" style="font-size:13px;font-weight:800;color:#ffe6aa;white-space:nowrap">${esc(this.classDef.name)}</span>
                <span id="hud-enhance-badge" class="badge-pill" style="padding:1px 6px;font-size:10px">+0</span>
              </div>
              <div style="font-size:10px;color:var(--text-secondary);margin-top:2px" id="hud-atk-line">ATK 0 · 暴击 0%</div>
              <div style="margin-top:4px;height:6px;background:#161221;border-radius:999px;overflow:hidden;border:1px solid #593b52">
                <div id="hud-awakening-fill" style="height:100%;width:0%;background:linear-gradient(90deg,#ff9d3b,#ff3658);transition:width 0.1s linear"></div>
              </div>
            </div>
          </div>

          <div class="hud-boss-wrap" id="hud-boss-wrap"></div>

          <div class="hud-right-col">
            <div class="hud-minimap-bar">
              <span id="hud-room-badge" style="font-weight:800;color:#ffe4a6">Act 1 · 1/${LAYERS_PER_ACT}</span>
              <span id="hud-wave-badge" style="color:#c9a6ff;font-weight:800">WAVE 1/1</span>
              <span id="hud-enemy-badge" style="color:#ff8699;font-weight:800">魔物 0</span>
              <span id="hud-mult-badge" style="color:#ff9d3b;font-weight:700">×1.0</span>
              <button class="audio-toggle-btn" id="hud-audio-btn" type="button">🎵 原声</button>
              <button class="iron-btn mobile-only-btn" id="hud-fullscreen-btn" style="padding:3px 8px;font-size:11px" type="button">⛶ 全屏</button>
              <button class="iron-btn" id="hud-pause-btn" style="padding:3px 8px;font-size:11px" type="button" title="暂停 [Esc / P]">⏸ 暂停</button>
            </div>
            <div class="combo-badge-box" id="hud-combo-box">
              <div class="combo-rank-letter" id="hud-rank-letter" style="color:#6b7280">F</div>
              <div id="hud-combo-count" style="font-size:12px;font-weight:800;color:#ffe8b8">0 HIT</div>
            </div>
          </div>
        </div>

        <div class="hud-wave-banner ui-hidden" id="hud-wave-banner"></div>
        <div class="hud-challenge-timer ui-hidden" id="hud-challenge"></div>
        <div class="hud-tutorial ui-hidden" id="hud-tutorial">
          <div class="hud-tutorial-step" id="hud-tutorial-step"></div>
          <div class="hud-tutorial-text" id="hud-tutorial-text"></div>
          <button class="iron-btn" id="hud-tutorial-skip" type="button">跳过引导</button>
        </div>

        <div class="combat-hud-bottom">
          <div id="hud-bond-wrap" style="max-width:440px;pointer-events:auto;"></div>

          <div class="skill-dock">
            ${skillBtns}
            <div style="width:1px;height:44px;background:#3c344f;margin:0 2px"></div>
            <button class="skill-slot-btn" id="hud-pot-hp" style="width:52px" type="button" title="使用生命药水 [Q]">
              <span class="skill-key-tag">Q</span>
              <span style="display:flex;align-items:center;justify-content:center;margin-top:6px">${ICON_HP_POT}</span>
              <span id="hud-pot-hp-cnt" style="font-size:10px;color:#ff8699;font-weight:800">×3</span>
            </button>
            <button class="skill-slot-btn" id="hud-pot-mp" style="width:52px" type="button" title="使用魔力药水 [E]">
              <span class="skill-key-tag">E</span>
              <span style="display:flex;align-items:center;justify-content:center;margin-top:6px">${ICON_MP_POT}</span>
              <span id="hud-pot-mp-cnt" style="font-size:10px;color:#7ec8ff;font-weight:800">×3</span>
            </button>
          </div>

          <div class="badge-pill hud-kb-hint" style="font-size:11px;color:#c9c1d9;pointer-events:auto;">
            WASD移动 · J/左键普攻 · K跳 · Shift/右键闪避 · 1-5技能
          </div>
        </div>

        <div class="awakening-cutin ui-hidden" id="hud-cutin">
          <div class="awakening-cutin-strip">
            <img src="${esc(portraitUrl)}" alt="" style="${this.classDef.portraitFilter ? `filter:${esc(this.classDef.portraitFilter)};` : ''}width:160px;height:160px;border-radius:12px;border:3px solid #ffe49e;object-fit:cover;box-shadow:0 0 30px rgba(255,215,100,0.6)" />
            <div>
              <div style="font-size:14px;letter-spacing:0.28em;color:#fff2c6;font-weight:800">AWAKENING · 深渊觉醒奥义</div>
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

    const enh = this.root.querySelector<HTMLElement>('#hud-enhance-badge');
    if (enh) enh.textContent = `+${p.weaponEnhanceLevel}`;

    const atkLine = this.root.querySelector<HTMLElement>('#hud-atk-line');
    if (atkLine) {
      atkLine.textContent = `ATK ${Math.round(p.atk)} · 暴击 ${Math.round(p.critRate * 100)}%`;
    }

    const awkFill = this.root.querySelector<HTMLElement>('#hud-awakening-fill');
    if (awkFill) {
      awkFill.style.width = `${Math.max(0, Math.min(100, p.awakeningCharge)).toFixed(1)}%`;
    }

    // Room, wave, enemies & audio toggle
    const roomBadge = this.root.querySelector<HTMLElement>('#hud-room-badge');
    if (roomBadge) {
      roomBadge.textContent =
        snap.endlessDepth > 0
          ? `无尽深潜 第${snap.endlessDepth}层`
          : `Act ${snap.act} · ${snap.layer + 1}/${LAYERS_PER_ACT}`;
    }
    const waveBadge = this.root.querySelector<HTMLElement>('#hud-wave-badge');
    if (waveBadge) {
      waveBadge.textContent = `WAVE ${snap.waveIndex}/${snap.totalWaves}`;
    }
    const enemyBadge = this.root.querySelector<HTMLElement>('#hud-enemy-badge');
    if (enemyBadge) {
      enemyBadge.textContent = `魔物 ${snap.enemiesAlive}`;
    }
    const waveBanner = this.root.querySelector<HTMLElement>('#hud-wave-banner');
    if (waveBanner) {
      if (snap.waveBannerTimer > 0 && snap.waveBannerText) {
        waveBanner.textContent = snap.waveBannerText;
        waveBanner.classList.remove('ui-hidden');
      } else {
        waveBanner.classList.add('ui-hidden');
      }
    }
    const multBadge = this.root.querySelector<HTMLElement>('#hud-mult-badge');
    if (multBadge) multBadge.textContent = `×${snap.extractionMult.toFixed(1)}`;

    const audioBtn = this.root.querySelector<HTMLButtonElement>('#hud-audio-btn');
    if (audioBtn) {
      audioBtn.textContent = snap.audioMode === 'flow' ? '🎵 原声' : '🎹 合成';
      audioBtn.classList.toggle('is-synth', snap.audioMode === 'synth');
    }

    // Combo & Rank
    const rankLetter = this.root.querySelector<HTMLElement>('#hud-rank-letter');
    const comboCount = this.root.querySelector<HTMLElement>('#hud-combo-count');
    if (rankLetter) {
      rankLetter.textContent = snap.comboRank;
      rankLetter.style.color = getRankColor(snap.comboRank);
    }
    if (comboCount) comboCount.textContent = `${snap.comboCount} HIT`;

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

        bossWrap.innerHTML = `
          <div class="boss-bar-card">
            <img class="boss-portrait-mini" src="${esc(bossPortrait)}" alt="" />
            <div style="flex:1;min-width:0">
              <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;margin-bottom:4px;">
                <span style="font-weight:900;color:#ffe6b3">${esc(b.name)} ${b.phase > 1 ? `<span class="badge-pill" style="font-size:10px;padding:1px 6px;border-color:#ff425e;color:#ff9dad">P${b.phase} 狂暴</span>` : ''}</span>
                <span style="font-weight:800;color:${topColor}">×${barsLeft} 条 (${Math.ceil(b.hp)}/${Math.ceil(b.maxHp)})</span>
              </div>
              <div class="boss-hp-track">
                <div class="boss-hp-under" style="width:100%;background:${underColor};opacity:0.65"></div>
                <div class="boss-hp-top" style="width:${topPct.toFixed(1)}%;background:${topColor}"></div>
              </div>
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
                <span style="font-weight:900;color:#e5c8ff">${pil.activated ? '深渊狂宴降临 · 清剿魔物群！' : '深渊狂宴柱 · 击碎以召唤异界宝藏'}</span>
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

    // Skill cooldowns
    for (const sk of this.classDef.skills) {
      const btn = this.root.querySelector<HTMLButtonElement>(`[data-skill-key="${sk.key}"]`);
      const overlay = this.root.querySelector<HTMLElement>(`[data-cd-overlay="${sk.key}"]`);
      const cd = p.skillCooldowns[sk.moveId] ?? 0;
      if (btn) {
        btn.classList.toggle('on-cd', cd > 0.05);
        btn.classList.toggle(
          'insufficient-mp',
          Boolean(!sk.requiresAwakening && p.mp < sk.mp && cd <= 0.05),
        );
        btn.classList.toggle(
          'awakening-ready',
          Boolean(sk.requiresAwakening && p.awakeningCharge >= 100 && cd <= 0.05),
        );
      }
      if (overlay) {
        if (cd > 0.05) {
          overlay.classList.remove('ui-hidden');
          overlay.textContent = cd.toFixed(1);
        } else {
          overlay.classList.add('ui-hidden');
        }
      }
    }

    // Elemental Bond Strip (update only on change)
    const bondSig = `${snap.boonIds.join(',')}|${snap.duoIds.join(',')}`;
    if (bondSig !== this.lastBondSig) {
      this.lastBondSig = bondSig;
      const bondWrap = this.root.querySelector<HTMLElement>('#hud-bond-wrap');
      if (bondWrap) {
        bondWrap.innerHTML = renderElementalBondBar(snap.boonIds, snap.duoIds);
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
          <div style="font-size:12px;letter-spacing:0.25em;color:var(--gold)">${opts.endlessDepth > 0 ? 'ABYSS CLEARED' : 'BOSS DEFEATED'} · 深渊抉择时刻</div>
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

export function mountVictoryCardsModal(
  container: HTMLElement,
  opts: {
    cards: RewardCard[];
    flipsRemaining: number;
    summaryText: string;
    onFlipCard: (index: number) => void;
    onFinish: () => void;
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
      <div class="gothic-panel" style="width:820px;max-width:100%;padding:24px;display:flex;flex-direction:column;gap:16px;">
        <div style="text-align:center">
          <div style="font-size:26px;font-weight:900;color:#ffd35c;font-family:var(--font-display)">凯旋通关 · 深渊四卡翻牌</div>
          <div style="font-size:13px;color:var(--text-secondary);margin-top:4px">${esc(opts.summaryText)} · 还可翻开 <strong style="color:#ffe4a6">${opts.flipsRemaining}</strong> 张战利品卡</div>
        </div>
        <div class="clear-cards-row">
          ${cardsHtml}
        </div>
        <div style="display:flex;justify-content:center;">
          <button class="bronze-btn primary" id="victory-return-hub" type="button">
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
}

export function mountGameOverModal(
  container: HTMLElement,
  opts: {
    reason: string;
    reviveCoins: number;
    goldRetained: number;
    crystalsRetained: number;
    itemsLostCount: number;
    onRevive: () => void;
    onReturnHub: () => void;
    /** Once-per-run free revive at half HP (rewarded ad, or free for supporters). */
    secondWind?: { label: string; onClick: () => void } | null;
  },
): void {
  container.innerHTML = `
    <div class="modal-overlay" data-modal="gameover">
      <div class="gothic-panel" style="width:560px;max-width:100%;padding:26px;display:flex;flex-direction:column;gap:16px;text-align:center;">
        <div style="font-size:38px">💀</div>
        <div style="font-size:26px;font-weight:900;color:#ff5268;font-family:var(--font-display)">冒险者倒下了</div>
        <div style="font-size:13px;color:var(--text-secondary)">${esc(opts.reason)}</div>
        <div style="font-size:12px;color:#d8cfe6;background:rgba(25,18,32,0.8);padding:10px;border-radius:6px;border:1px solid #453554">
          若放弃复活：将保留部分探索结晶（+${opts.crystalsRetained} ${ICON_CRYSTAL} / +${opts.goldRetained} ${ICON_GOLD}），本局未撤离装备（${opts.itemsLostCount} 件）将遗落深渊。
        </div>
        <div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap;">
          <button class="bronze-btn primary" id="btn-revive-coin" ${opts.reviveCoins <= 0 ? 'disabled' : ''} type="button">
            ${ICON_REVIVE} 使用复活币原地满血复苏 (剩余 ${opts.reviveCoins})
          </button>
          ${opts.secondWind ? `<button class="bronze-btn" id="btn-second-wind" type="button">${esc(opts.secondWind.label)}</button>` : ''}
          <button class="iron-btn" id="btn-gameover-hub" type="button">结算并返回营地</button>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-revive-coin')?.addEventListener('click', opts.onRevive);
  container.querySelector('#btn-gameover-hub')?.addEventListener('click', opts.onReturnHub);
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
