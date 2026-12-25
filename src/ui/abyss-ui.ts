import type { CampFacilityId, CovenantId, EliteAffixId, SaveData } from '../types.ts';
import { CLASSES } from '../data/classes.ts';
import { COVENANTS, COVENANT_IDS, MAX_HEAT, computeCovenantEffect, covenantClearShards } from '../systems/covenants.ts';
import {
  CAMP_FACILITIES,
  CAMP_FACILITY_IDS,
  CAMP_MAX_LEVEL,
  CODEX_CATEGORY_META,
  CODEX_MILESTONES,
  campUpgradeCost,
  codexEntries,
  codexFound,
  codexProgress,
  computeCampBonuses,
  getIsoWeekKey,
  weeklyCovenants,
  type CodexCategory,
} from '../systems/progression.ts';
import { ELITE_AFFIXES } from '../systems/elite-affixes.ts';
import { formatSeconds } from '../systems/challenge.ts';
import { getLocale, t } from '../platform/i18n.ts';
import type { ScoreEntry } from '../services/types.ts';
import { wireTablistKeys } from './a11y-modal.ts';

export const ICON_SHARD = '🔷';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function pct(x: number): string {
  return `${Math.round((x - 1) * 100)}%`;
}

// ----------------------------------------------------------------------------
// Abyss Covenants tab: sign covenants + weekly seed board
// ----------------------------------------------------------------------------

export function renderCovenantTab(
  save: SaveData,
  isWeeklySelected: boolean,
  weeklyEntries?: ScoreEntry[] | null,
): string {
  const isEn = getLocale() === 'en-US';
  const camp = computeCampBonuses(save.camp);
  const selected = new Set(save.covenant.selected);
  const eff = computeCovenantEffect(save.covenant.selected, camp.covenantRewardPct);
  const cards = COVENANT_IDS.map((id) => {
    const c = COVENANTS[id];
    const on = selected.has(id);
    return `
      <button class="covenant-card ${on ? 'active' : ''}" type="button" data-covenant="${id}">
        <div class="covenant-card-head"><span>${c.icon} ${esc(c.name)}</span><span class="covenant-heat">🔥${c.heat}</span></div>
        <div class="covenant-card-desc">${esc(c.desc)}</div>
        <div class="covenant-card-state">${esc(on ? t('covenant.signed') : t('covenant.clickToSign'))}</div>
      </button>`;
  }).join('');

  const week = getIsoWeekKey();
  const wCov = weeklyCovenants(week);
  const board =
    weeklyEntries && weeklyEntries.length > 0
      ? weeklyEntries.map((e) => ({
          seconds: e.value,
          classId: e.classId ?? ('berserker' as const),
          date: e.date,
        }))
      : (save.weekly.records[week] ?? []);
  const boardRows = board.length
    ? board
        .map(
          (e, i) =>
            `<div class="weekly-row"><span>#${i + 1}</span><span>${esc(isEn ? t(`class.${e.classId}`) : (CLASSES[e.classId]?.name ?? e.classId))}</span><span>${formatSeconds(e.seconds)}</span><span style="color:var(--text-secondary)">${esc(e.date)}</span></div>`,
        )
        .join('')
    : `<div style="font-size:12px;color:var(--text-secondary)">${esc(t('covenant.weeklyEmpty'))}</div>`;

  const covSub = isEn
    ? 'Sign covenants before deployment to increase Abyss heat and multiply rewards in Star Map runs.'
    : '出征前签下契约让深渊更凶险，热度越高奖励越多。只对普通星图出征生效，挑战模式和每周挑战不受影响。';
  const rewardSummary = isEn
    ? `Rewards: Gold +${pct(eff.goldMult)} · Crystals +${pct(eff.crystalMult)} · Souls +${pct(eff.soulMult)} · Bonus Loot ${Math.round(eff.bonusDropChance * 100)}% · 5-Act Clear ${covenantClearShards(eff.heat)} ${ICON_SHARD}`
    : `奖励：金币 +${pct(eff.goldMult)} · 结晶 +${pct(eff.crystalMult)} · 灵魂 +${pct(eff.soulMult)} · 每间房额外掉装备 ${Math.round(eff.bonusDropChance * 100)}% · 打通五幕得 ${covenantClearShards(eff.heat)} ${ICON_SHARD}`;
  const altarBonusHtml =
    camp.covenantRewardPct > 0
      ? `<span style="color:#ffd35c">${isEn ? ` (Altar +${Math.round(camp.covenantRewardPct * 100)}%)` : `（契约祭坛加成 +${Math.round(camp.covenantRewardPct * 100)}%）`}</span>`
      : '';
  const weeklyDesc = isEn
    ? 'Shared 5-Act Star Map seed & fixed covenants for everyone this week. First clear awards +50 Crystals.'
    : '本周所有人同一张星图、同一组契约，固定普通难度，比打通五幕的战斗用时。本周首通 +50 结晶。';
  const weeklyCovLabel = isEn ? 'Weekly Covenants: ' : '本周契约：';
  const localBoardTitle = isEn ? 'Local Weekly Top 5' : '本机周榜 · 前 5';
  const localBoardHint = isEn
    ? 'Scores are stored locally and sync automatically when online leaderboards are configured.'
    : '成绩先记在这台设备上，联网后自动同步至全服赛季排行。';

  return `
    <div class="covenant-layout">
      <div class="gothic-panel panel-scroll covenant-main">
        <div class="covenant-summary">
          <div>
            <div style="font-size:16px;font-weight:900;color:#ffe6aa;font-family:var(--font-display)">📜 ${esc(t('covenant.title', { heat: eff.heat, max: MAX_HEAT }))}</div>
            <div style="font-size:12px;color:var(--text-secondary)">${esc(covSub)}</div>
          </div>
          <button class="iron-btn" id="covenant-clear-btn" type="button" ${eff.heat ? '' : 'disabled'}>${esc(t('covenant.clearAll'))}</button>
        </div>
        <div class="covenant-reward-line">
          ${rewardSummary}${altarBonusHtml}
        </div>
        <div style="font-size:12px;color:#ffe6aa">${esc(t('covenant.bestHeat', { heat: save.covenant.bestHeatCleared }))}</div>
        <div class="covenant-grid">${cards}</div>
      </div>
      <div class="gothic-panel panel-scroll covenant-side">
        <div class="daily-toggle-card ${isWeeklySelected ? 'active' : ''}" id="hub-weekly-toggle" role="button" tabindex="0" aria-pressed="${isWeeklySelected ? 'true' : 'false'}">
          <div>
            <div style="font-size:13px;font-weight:800;color:#9fe8ff">🗓️ ${esc(t('covenant.weeklyTitle', { week }))}</div>
            <div style="font-size:11px;color:var(--text-secondary)">${esc(weeklyDesc)}</div>
            <div class="daily-modifier-line">${esc(weeklyCovLabel)}${wCov.map((id) => `${COVENANTS[id].icon} ${esc(COVENANTS[id].name)}`).join(' · ')}</div>
          </div>
          <span class="badge-pill" style="border-color:${isWeeklySelected ? '#5ec8ff' : '#4a415f'}">${esc(isWeeklySelected ? t('covenant.on') : t('covenant.off'))}</span>
        </div>
        <div style="font-size:14px;font-weight:900;color:#ffe6aa">${esc(localBoardTitle)}</div>
        <div class="weekly-board">${boardRows}</div>
        <div style="font-size:11px;color:var(--text-secondary)">${esc(localBoardHint)}</div>
      </div>
    </div>`;
}

// ----------------------------------------------------------------------------
// Camp tab: facilities upgraded with shards
// ----------------------------------------------------------------------------

export function renderCampTab(save: SaveData): string {
  const isEn = getLocale() === 'en-US';
  const cards = CAMP_FACILITY_IDS.map((id) => {
    const f = CAMP_FACILITIES[id];
    const level = save.camp[id] ?? 0;
    const cost = campUpgradeCost(level);
    const lines = f.levels
      .map(
        (txt, i) =>
          `<div class="camp-level ${i < level ? 'done' : ''}">${i < level ? '✓' : `Lv${i + 1}`} ${esc(txt)}</div>`,
      )
      .join('');
    const canPay = cost !== null && save.abyssShards >= cost;
    return `
      <div class="equip-item-card camp-card">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <div style="font-size:15px;font-weight:800;color:#ffe8b8">${f.icon} ${esc(f.name)}</div>
          <span class="badge-pill">Lv ${level}/${CAMP_MAX_LEVEL}</span>
        </div>
        ${lines}
        <button class="bronze-btn ${canPay ? 'primary' : ''}" type="button" data-camp-upgrade="${id}" ${canPay ? '' : 'disabled'} style="font-size:12px;padding:6px 10px">
          ${cost === null ? esc(t('camp.maxed')) : `${esc(t('camp.upgrade'))} · ${cost} ${ICON_SHARD}`}
        </button>
      </div>`;
  }).join('');

  const campHeader = isEn
    ? `${t('hub.sub.camp')} · Shards ${ICON_SHARD} ${save.abyssShards}`
    : `${t('hub.sub.camp')} · 深渊残片 ${ICON_SHARD} ${save.abyssShards}`;
  const campHint = isEn
    ? 'Earned purely through gameplay: Bosses, Affixed Elites, Unknown Events, Codex Milestones, and High-Heat Clears.'
    : '残片只能在游戏里获得：击败首领、带词缀的精英、未知事件、图鉴里程碑和高热度通关。';

  return `
    <div class="gothic-panel panel-scroll" style="flex:1;display:flex;flex-direction:column;gap:12px;">
      <div>
        <div style="font-size:16px;font-weight:900;color:#ffe6aa;font-family:var(--font-display)">${campHeader}</div>
        <div style="font-size:12px;color:var(--text-secondary)">${esc(campHint)}</div>
      </div>
      <div class="camp-grid">${cards}</div>
    </div>`;
}

// ----------------------------------------------------------------------------
// Codex tab
// ----------------------------------------------------------------------------

const EN_CODEX_CAT: Record<CodexCategory, string> = {
  boons: 'Boons',
  items: 'Gear',
  enemies: 'Foes',
  affixes: 'Affixes',
};

export function renderCodexTab(save: SaveData, cat: CodexCategory): string {
  const isEn = getLocale() === 'en-US';
  const catLabel = (c: CodexCategory) => (isEn ? EN_CODEX_CAT[c] : CODEX_CATEGORY_META[c].name);
  const tabs = (Object.keys(CODEX_CATEGORY_META) as CodexCategory[])
    .map((c) => {
      const p = codexProgress(save.codex, c);
      return `<button class="hub-tab-btn codex-tab-btn ${c === cat ? 'active' : ''}" type="button" role="tab" aria-selected="${c === cat ? 'true' : 'false'}" data-codex-cat="${c}">${CODEX_CATEGORY_META[c].icon} ${esc(catLabel(c))} ${p.found}/${p.total}</button>`;
    })
    .join('');
  const found = codexFound(save.codex, cat);
  const prog = codexProgress(save.codex, cat);
  const entries = codexEntries(cat)
    .map((e) => {
      const has = found.has(e.id);
      let name = e.name;
      if (cat === 'affixes') {
        const a = ELITE_AFFIXES[e.id as EliteAffixId];
        name = a ? `[${a.tag}] ${a.name}` : e.id;
      }
      const extra =
        cat === 'enemies' && has
          ? `<span style="color:var(--text-secondary)">${isEn ? `Slain ${save.codex.enemies[e.id]}` : `击败 ${save.codex.enemies[e.id]}`}</span>`
          : '';
      return `<div class="codex-entry ${has ? 'found' : ''}"><span>${has ? esc(name) : '???'}</span>${extra}</div>`;
    })
    .join('');
  const milestones = CODEX_MILESTONES.map((m) => {
    const got = save.codex.claimed.includes(`${cat}_${m.pct}`);
    return `<span class="badge-pill" style="border-color:${got ? '#ffd35c' : '#4a415f'}">${m.pct}% ${got ? '✓' : `+${m.crystals}💎 +${m.shards}${ICON_SHARD}`}</span>`;
  }).join('');

  const milestoneLbl = isEn ? 'Milestones (Auto-granted):' : '里程碑（自动发放）：';
  const handbookItems: Array<[string, string]> = isEn
    ? [
        ['⚡ Perfect Dodge', 'Dodge right before an enemy strike lands to trigger slow-mo, guaranteed +45% Crit counter, and Awakening charge.'],
        ['🛡️ Toughness Break', 'Elites and Bosses carry golden Toughness bars. Finishers, backstabs, and counters shatter them for 3.2s (+50% dmg).'],
        ['⚒️ Weapon Aspects', 'Pick 1 of 3 class-exclusive combat aspects after Room 1 to transform combos and skill mechanics.'],
        ['🔥 Covenant Heat', 'Stack difficulty covenants in Covenants & Weekly to multiply Crystal and Abyss Shard payouts.'],
        ['🧩 Abyss Shards', 'Dropped by Bosses, affixed Elites, high-heat clears, and Codex milestones for Camp & Wardrobe upgrades.'],
        ['💎 Crystals & Souls', 'Spend Crystals on Astral Talents & Forging; salvage extra gear into Souls for high-tier upgrades & reforging.'],
      ]
    : [
        ['⚡ 极限闪避', '敌招前摇或红圈即将命中瞬间按闪避，触发慢镜、必暴反击（+45%）并恢复觉醒能量。'],
        ['🛡️ 韧性破防', '精英与领主自带金色韧性条，连招终结、背击与极限反击可击破韧性，进入 3.2 秒 +50% 易伤。'],
        ['⚒️ 武器蜕变', '每局首战清场后 3 选 1，直接改写当前职业的核心招式形态，决定本局流派。'],
        ['🔥 契约热度', '在「契约与周榜」叠加额外难度词条，通关结算大幅提升结晶与残片收益。'],
        ['🧩 深渊残片', '击败首领、词缀精英、高热度通关与图鉴里程碑产出，用于升级营地设施与解锁衣橱收藏。'],
        ['💎 结晶与灵魂', '结晶点亮深渊天赋与锻造强化；分解多余装备获得灵魂用于高阶强化与重铸。'],
      ];

  return `
    <div class="gothic-panel panel-scroll" style="flex:1;display:flex;flex-direction:column;gap:12px;">
      <div style="font-size:16px;font-weight:900;color:#ffe6aa;font-family:var(--font-display)">${esc(t('hub.sub.codex'))} · ${esc(catLabel(cat))} ${prog.pct}% (${esc(t('codex.unlocked', { found: prog.found, total: prog.total }))})</div>
      <div class="hub-nav codex-tabs" role="tablist" style="flex-wrap:wrap">${tabs}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:12px">${esc(milestoneLbl)}${milestones}</div>
      <div class="codex-grid">${entries}</div>
      <section class="handbook-box">
        <div style="font-size:14px;font-weight:900;color:#ffe6aa;margin-bottom:6px">${isEn ? '🧭 Combat Handbook · Core Mechanics' : '🧭 新手手册 · 核心词条与战斗机制'}</div>
        <div class="handbook-grid">
          ${handbookItems.map(([head, body]) => `<div class="handbook-item"><strong>${esc(head)}</strong>: ${esc(body)}</div>`).join('')}
        </div>
      </section>
    </div>`;
}

export interface AbyssTabHandlers {
  onToggleCovenant: (id: CovenantId) => void;
  onClearCovenants: () => void;
  onToggleWeekly: () => void;
  onUpgradeCamp: (id: CampFacilityId) => void;
  onSelectCodexCategory: (cat: CodexCategory) => void;
}

export function wireAbyssTabs(container: HTMLElement, h: AbyssTabHandlers): void {
  container.querySelectorAll<HTMLElement>('[data-covenant]').forEach((el) =>
    el.addEventListener('click', () => h.onToggleCovenant(el.dataset.covenant as CovenantId)),
  );
  container.querySelector('#covenant-clear-btn')?.addEventListener('click', h.onClearCovenants);
  const weeklyToggle = container.querySelector<HTMLElement>('#hub-weekly-toggle');
  weeklyToggle?.addEventListener('click', h.onToggleWeekly);
  weeklyToggle?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      h.onToggleWeekly();
    }
  });
  container.querySelectorAll<HTMLElement>('[data-camp-upgrade]').forEach((el) =>
    el.addEventListener('click', () => h.onUpgradeCamp(el.dataset.campUpgrade as CampFacilityId)),
  );
  container.querySelectorAll<HTMLElement>('[data-codex-cat]').forEach((el) =>
    el.addEventListener('click', () => h.onSelectCodexCategory(el.dataset.codexCat as CodexCategory)),
  );
  wireTablistKeys(container.querySelector<HTMLElement>('.codex-tabs'));
}
