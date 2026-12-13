import type { ElementTag } from '../types.ts';
import { ELEMENT_META } from '../data/constants.ts';
import { DUO_MAP, ELEMENT_BONDS } from '../data/boons.ts';
import {
  countElementTags,
  getActiveElementBonds,
  type BoonDraftOption,
} from '../systems/boon-engine.ts';
import { ICON_GOLD, ICON_HP_POT, ICON_VOID } from './icons.ts';

const RARITY_BADGE: Record<string, { label: string; color: string }> = {
  common: { label: '普通祝福', color: '#c8cdd6' },
  rare: { label: '稀有祝福', color: '#5ec8ff' },
  epic: { label: '史诗祝福', color: '#ffb038' },
  duo: { label: '双神协同 DUO', color: '#ffd35c' },
};

function escapeHtml(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function renderIconGlyph(icon: string): string {
  if (icon === '🕳️' || icon === '🕳') return ICON_VOID;
  if (icon === '🧪') return ICON_HP_POT;
  if (icon === '🪙') return ICON_GOLD;
  return escapeHtml(icon);
}

export function renderElementalBondBar(
  boonIds: string[],
  duoIds: string[],
): string {
  const counts = countElementTags(boonIds);
  const activeBonds = getActiveElementBonds(counts);
  const elements: ElementTag[] = ['blood', 'thunder', 'frost', 'void'];

  const elPills = elements
    .map((el) => {
      const meta = ELEMENT_META[el];
      const c = counts[el];
      const tierTag = c >= 4 ? ' · 4阶共鸣' : c >= 2 ? ' · 2阶共鸣' : '';
      return `<span class="bond-pill" style="border-color:${c >= 2 ? meta.color : '#423956'};color:${c > 0 ? meta.color : '#8a829d'}">${renderIconGlyph(meta.icon)} ${meta.name.slice(0, 2)} ×${c}${tierTag}</span>`;
    })
    .join('');

  const duoPills = duoIds
    .map((id) => {
      const duo = DUO_MAP[id];
      if (!duo) return '';
      return `<span class="bond-pill" style="border-color:#ffd35c;color:#ffe69e">${renderIconGlyph(duo.icon)} ${escapeHtml(duo.name)}</span>`;
    })
    .join('');

  const bondTitles = activeBonds
    .map(
      (b) =>
        `<span class="bond-pill" style="border-color:${ELEMENT_META[b.element].color};background:rgba(30,24,44,0.92)">${escapeHtml(b.name)}</span>`,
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
  onPick: (option: BoonDraftOption) => void;
  onReroll: () => void;
}

export function mountBoonDraftModal(
  container: HTMLElement,
  props: BoonDraftViewProps,
): void {
  const counts = countElementTags(props.ownedBoonIds);
  const headerTitle = props.title ?? '深渊契约 · 元素祝福抉择';
  const headerSub =
    props.subtitle ??
    '选择 1 枚元素祝福融入战魂；集齐 2/4 枚同系激活共鸣，双系联动可触发【双神协同】';

  const cardsHtml = props.options
    .map((opt, idx) => {
      const elMeta = ELEMENT_META[opt.element];
      const secMeta =
        opt.kind === 'duo' ? ELEMENT_META[opt.secondaryElement] : null;
      const rBadge = RARITY_BADGE[opt.rarity] ?? RARITY_BADGE.common;
      const nextCount = counts[opt.element] + 1;
      const bondDef = ELEMENT_BONDS[opt.element];
      const bondHint =
        opt.kind === 'boon'
          ? nextCount === 2
            ? `<div style="font-size:11px;color:${elMeta.color};margin-top:4px">★ 选择后激活 2阶共鸣【${escapeHtml(bondDef.tier2Name)}】</div>`
            : nextCount === 4
              ? `<div style="font-size:11px;color:${elMeta.color};margin-top:4px">★★ 选择后激活 4阶终极共鸣【${escapeHtml(bondDef.tier4Name)}】</div>`
              : ''
          : `<div style="font-size:11px;color:#ffd35c;margin-top:4px">✦ 跨元素双神连携：${elMeta.icon}${elMeta.name} × ${secMeta?.icon ?? ''}${secMeta?.name ?? ''}</div>`;

      return `
        <button class="boon-card" data-idx="${idx}" data-element="${opt.element}" data-rarity="${opt.rarity}" type="button">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <span class="badge-pill" style="border-color:${rBadge.color};color:${rBadge.color}">${rBadge.label}</span>
              <span style="font-size:12px;color:${elMeta.color};font-weight:700">${renderIconGlyph(elMeta.icon)} ${elMeta.name}</span>
            </div>
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
              <div style="font-size:30px;line-height:1">${renderIconGlyph(opt.icon)}</div>
              <div style="font-size:18px;font-weight:800;color:#fff4dc;text-align:left">${escapeHtml(opt.name)}</div>
            </div>
            <div style="font-size:13px;line-height:1.55;color:#d6cee3;text-align:left">${escapeHtml(opt.desc)}</div>
            ${bondHint}
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;padding-top:10px;border-top:1px solid rgba(255,255,255,0.08);font-size:12px;color:#f5c65d;font-weight:700;">
            <span>快捷键 [${idx + 1}]</span>
            <span>契约缔结 →</span>
          </div>
        </button>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="modal-overlay" data-modal="boon-draft">
      <div class="gothic-panel boon-modal">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
          <div>
            <div style="font-size:21px;font-weight:900;color:#ffe4a6;font-family:var(--font-display)">${escapeHtml(headerTitle)}</div>
            <div style="font-size:12px;color:var(--text-secondary);margin-top:3px">${escapeHtml(headerSub)}</div>
          </div>
          <button class="bronze-btn violet" id="boon-reroll-btn" ${props.rerollsLeft <= 0 ? 'disabled' : ''} type="button">
            🎲 命运重骰 (${props.rerollsLeft})
          </button>
        </div>

        ${renderElementalBondBar(props.ownedBoonIds, props.ownedDuoIds)}

        <div class="boon-cards-row">
          ${cardsHtml}
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>('.boon-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.idx);
      const picked = props.options[idx];
      if (picked) props.onPick(picked);
    });
  });

  const rerollBtn = container.querySelector<HTMLButtonElement>('#boon-reroll-btn');
  rerollBtn?.addEventListener('click', () => {
    if (props.rerollsLeft > 0) props.onReroll();
  });
}
