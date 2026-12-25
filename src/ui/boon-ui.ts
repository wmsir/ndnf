import type { ClassAspectDef, ElementTag } from '../types.ts';
import { ELEMENT_META } from '../data/constants.ts';
import { DUO_MAP, ELEMENT_BONDS } from '../data/boons.ts';
import {
  countElementTags,
  getActiveElementBonds,
  type BoonDraftOption,
} from '../systems/boon-engine.ts';
import { getLocale, t } from '../platform/i18n.ts';
import { ICON_GOLD, ICON_HP_POT, ICON_VOID } from './icons.ts';
import { enhanceModalA11y } from './a11y-modal.ts';

const RARITY_COLOR: Record<string, string> = {
  common: '#c8cdd6',
  rare: '#5ec8ff',
  epic: '#ffb038',
  duo: '#ffd35c',
};

const EN_ELEMENT_NAME: Record<ElementTag, string> = {
  blood: 'Blood',
  thunder: 'Thunder',
  frost: 'Frost',
  void: 'Void',
};

function getRarityBadge(rarity: string): { label: string; color: string } {
  const key = rarity in RARITY_COLOR ? rarity : 'common';
  return {
    label: t(`boon.rarity.${key}`),
    color: RARITY_COLOR[key] ?? '#c8cdd6',
  };
}

function getElementLabel(el: ElementTag): string {
  return getLocale() === 'en-US' ? EN_ELEMENT_NAME[el] : ELEMENT_META[el].name;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderIconGlyph(icon: string): string {
  const normalized = icon.replace(/❤️‍🔥|❤‍🔥/g, '🔥');
  if (normalized === '🕳️' || normalized === '🕳') return ICON_VOID;
  if (normalized === '🧪') return ICON_HP_POT;
  if (normalized === '🪙') return ICON_GOLD;
  return escapeHtml(normalized);
}

export function renderElementalBondBar(
  boonIds: string[],
  duoIds: string[],
): string {
  const counts = countElementTags(boonIds);
  const activeBonds = getActiveElementBonds(counts);
  const elements: ElementTag[] = ['blood', 'thunder', 'frost', 'void'];
  const isEn = getLocale() === 'en-US';

  const elPills = elements
    .map((el) => {
      const meta = ELEMENT_META[el];
      const c = counts[el];
      const shortName = isEn ? EN_ELEMENT_NAME[el] : meta.name.slice(0, 2);
      const tierTag = c >= 4 ? ` · ${t('boon.tier4')}` : c >= 2 ? ` · ${t('boon.tier2')}` : '';
      return `<span class="bond-pill ${c > 0 ? 'has-stack' : 'is-zero'}" data-el="${el}" data-count="${c}" style="border-color:${c >= 2 ? meta.color : '#423956'};color:${c > 0 ? meta.color : '#8a829d'}">${renderIconGlyph(meta.icon)} <span class="bond-el-name">${escapeHtml(shortName)}</span> ×${c}<span class="bond-tier-tag">${escapeHtml(tierTag)}</span></span>`;
    })
    .join('');

  const duoPills = duoIds
    .map((id) => {
      const duo = DUO_MAP[id];
      if (!duo) return '';
      return `<span class="bond-pill is-duo has-stack" style="border-color:#ffd35c;color:#ffe69e">${renderIconGlyph(duo.icon)} ${escapeHtml(duo.name)}</span>`;
    })
    .join('');

  const bondTitles = activeBonds
    .map(
      (b) =>
        `<span class="bond-pill bond-title-pill has-stack" style="border-color:${ELEMENT_META[b.element].color};background:rgba(30,24,44,0.92)">${escapeHtml(b.name)}</span>`,
    )
    .join('');

  return `<div class="element-bond-strip">${elPills}${bondTitles}${duoPills}</div>`;
}

export interface BoonDraftViewProps {
  options: BoonDraftOption[];
  rerollsLeft: number;
  ownedBoonIds: string[];
  ownedDuoIds: string[];
  title?: string;
  subtitle?: string;
  /** Anti-misclick input guard duration in ms after opening (defaults to 450ms). */
  lockMs?: number;
  keyLabels?: [string, string, string];
  onPick: (option: BoonDraftOption) => void;
  onReroll: () => void;
}

export function mountBoonDraftModal(
  container: HTMLElement,
  props: BoonDraftViewProps,
): void {
  const counts = countElementTags(props.ownedBoonIds);
  const headerTitle = props.title ?? t('boon.draftTitle');
  const headerSub = props.subtitle ?? t('boon.draftSub');
  const lockMs = Math.max(0, props.lockMs ?? 450);
  const unlockAt = performance.now() + lockMs;
  const keyLabels = props.keyLabels ?? ['1', '2', '3'];
  const chooseLabel = t('modal.choose');

  const cardsHtml = props.options
    .map((opt, idx) => {
      const elMeta = ELEMENT_META[opt.element];
      const secMeta =
        opt.kind === 'duo' ? ELEMENT_META[opt.secondaryElement] : null;
      const elLabel = getElementLabel(opt.element);
      const secLabel = opt.kind === 'duo' ? getElementLabel(opt.secondaryElement) : '';
      const rBadge = getRarityBadge(opt.rarity);
      const nextCount = counts[opt.element] + 1;
      const bondDef = ELEMENT_BONDS[opt.element];
      const duoUnlockNames: string[] = [];
      if (opt.kind === 'boon') {
        for (const duo of Object.values(DUO_MAP)) {
          if (props.ownedDuoIds.includes(duo.id)) continue;
          const need = duo.minPerElement ?? 1;
          const [e1, e2] = duo.elements;
          const otherEl = e1 === opt.element ? e2 : e2 === opt.element ? e1 : null;
          if (
            otherEl &&
            counts[opt.element] < need &&
            counts[opt.element] + 1 >= need &&
            counts[otherEl] >= need
          ) {
            duoUnlockNames.push(duo.name);
          }
        }
      }
      const duoPreviewHtml =
        duoUnlockNames.length > 0
          ? `<div class="boon-duo-preview">⚡ ${escapeHtml(t('boon.rarity.duo'))}: ${escapeHtml(duoUnlockNames[0])}</div>`
          : '';
      const bondHint =
        opt.kind === 'boon'
          ? nextCount === 2
            ? `<div style="font-size:11px;color:${elMeta.color};margin-top:4px">★ ${escapeHtml(t('boon.tier2'))} · ${escapeHtml(bondDef.tier2Name)}</div>${duoPreviewHtml}`
            : nextCount === 4
              ? `<div style="font-size:11px;color:${elMeta.color};margin-top:4px">★★ ${escapeHtml(t('boon.tier4'))} · ${escapeHtml(bondDef.tier4Name)}</div>${duoPreviewHtml}`
              : duoPreviewHtml
          : `<div style="font-size:11px;color:#ffd35c;margin-top:4px">✦ ${escapeHtml(t('boon.rarity.duo'))}: ${renderIconGlyph(elMeta.icon)}${escapeHtml(elLabel)} × ${secMeta ? renderIconGlyph(secMeta.icon) : ''}${escapeHtml(secLabel)}</div>`;

      return `
        <button class="boon-card" data-idx="${idx}" data-hotkey="${idx + 1}" data-element="${opt.element}" data-rarity="${opt.rarity}" type="button">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <span class="badge-pill" style="border-color:${rBadge.color};color:${rBadge.color}">${escapeHtml(rBadge.label)}</span>
              <span style="font-size:12px;color:${elMeta.color};font-weight:700">${renderIconGlyph(elMeta.icon)} ${escapeHtml(elLabel)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
              <div style="font-size:30px;line-height:1">${renderIconGlyph(opt.icon)}</div>
              <div style="font-size:18px;font-weight:800;color:#fff4dc;text-align:left">${escapeHtml(opt.name)}</div>
            </div>
            <div style="font-size:13px;line-height:1.55;color:#d6cee3;text-align:left">${escapeHtml(opt.desc)}</div>
            ${bondHint}
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;padding-top:10px;border-top:1px solid rgba(255,255,255,0.08);font-size:12px;color:#f5c65d;font-weight:700;">
            <span class="hotkey-badge">[${escapeHtml(keyLabels[idx] ?? String(idx + 1))}]</span>
            <span>${escapeHtml(chooseLabel)}</span>
          </div>
        </button>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="modal-overlay" data-modal="boon-draft">
      <div class="gothic-panel boon-modal ${lockMs > 0 ? 'is-locked' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            <div style="font-size:21px;font-weight:900;color:#ffe4a6;font-family:var(--font-display)">${escapeHtml(headerTitle)}</div>
            <div style="font-size:12px;color:var(--text-secondary);margin-top:3px">${escapeHtml(headerSub)}</div>
          </div>
          <button class="bronze-btn violet" id="boon-reroll-btn" ${props.rerollsLeft <= 0 ? 'disabled' : ''} type="button">
            🎲 ${escapeHtml(t('boon.reroll', { count: props.rerollsLeft }))}
          </button>
        </div>

        ${renderElementalBondBar(props.ownedBoonIds, props.ownedDuoIds)}

        <div class="boon-cards-row">
          ${cardsHtml}
        </div>
      </div>
    </div>
  `;

  const modalEl = container.querySelector<HTMLElement>('.boon-modal');
  if (lockMs > 0 && modalEl) {
    window.setTimeout(() => {
      modalEl.classList.remove('is-locked');
    }, lockMs);
  }

  container.querySelectorAll<HTMLButtonElement>('.boon-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (performance.now() < unlockAt) return;
      const idx = Number(btn.dataset.idx);
      const picked = props.options[idx];
      if (picked) props.onPick(picked);
    });
  });

  const rerollBtn = container.querySelector<HTMLButtonElement>('#boon-reroll-btn');
  rerollBtn?.addEventListener('click', () => {
    if (performance.now() < unlockAt) return;
    if (props.rerollsLeft > 0) props.onReroll();
  });
  enhanceModalA11y(container);
}

export interface AspectDraftViewProps {
  className: string;
  classAccent: string;
  options: ClassAspectDef[];
  lockMs?: number;
  onPick: (aspect: ClassAspectDef) => void;
}

/** Daedalus-Hammer style Weapon Core Aspect 3-choice modal (1x per expedition after first combat). */
export function mountAspectDraftModal(
  container: HTMLElement,
  props: AspectDraftViewProps,
): void {
  const lockMs = Math.max(0, props.lockMs ?? 450);
  const unlockAt = performance.now() + lockMs;
  const aspectTitle = t('boon.aspectTitle');
  const aspectSub = t('boon.aspectSub');
  const chooseLabel = t('modal.choose');

  const cardsHtml = props.options
    .map(
      (asp, idx) => `
        <button class="boon-card aspect-card" data-aspect-idx="${idx}" data-hotkey="${idx + 1}" data-rarity="duo" style="border-color:${props.classAccent}" type="button">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
              <span class="badge-pill" style="border-color:#ffd35c;color:#ffd35c">⚒️ ${escapeHtml(aspectTitle)}</span>
              <span style="font-size:12px;color:${props.classAccent};font-weight:800">${escapeHtml(asp.tag)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;">
              <div style="font-size:34px;line-height:1">${renderIconGlyph(asp.icon)}</div>
              <div style="font-size:19px;font-weight:900;color:#fff4dc;text-align:left">${escapeHtml(asp.name)}</div>
            </div>
            <div style="font-size:13.5px;line-height:1.6;color:#e0d6ef;text-align:left">${escapeHtml(asp.desc)}</div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;padding-top:10px;border-top:1px solid rgba(255,211,92,0.2);font-size:12px;color:#ffd875;font-weight:800;">
            <span class="hotkey-badge">[${idx + 1}]</span>
            <span>${escapeHtml(chooseLabel)}</span>
          </div>
        </button>
      `,
    )
    .join('');

  container.innerHTML = `
    <div class="modal-overlay" data-modal="aspect-draft">
      <div class="gothic-panel boon-modal aspect-modal ${lockMs > 0 ? 'is-locked' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
          <div>
            <div style="font-size:11px;letter-spacing:0.22em;color:#ffd35c;font-weight:800">${escapeHtml(aspectTitle)}</div>
            <div style="font-size:22px;font-weight:900;color:#ffe6ab;font-family:var(--font-display);margin-top:2px">⚒️ ${escapeHtml(props.className)} · ${escapeHtml(aspectTitle)}</div>
            <div style="font-size:12px;color:var(--text-secondary);margin-top:3px">${escapeHtml(aspectSub)}</div>
          </div>
        </div>
        <div class="boon-cards-row">
          ${cardsHtml}
        </div>
      </div>
    </div>
  `;

  const modalEl = container.querySelector<HTMLElement>('.aspect-modal');
  if (lockMs > 0 && modalEl) {
    window.setTimeout(() => {
      modalEl.classList.remove('is-locked');
    }, lockMs);
  }

  container.querySelectorAll<HTMLButtonElement>('.aspect-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (performance.now() < unlockAt) return;
      const idx = Number(btn.dataset.aspectIdx);
      const picked = props.options[idx];
      if (picked) props.onPick(picked);
    });
  });
  enhanceModalA11y(container);
}
