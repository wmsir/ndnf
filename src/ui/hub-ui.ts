import type {
  ClassId,
  DifficultyId,
  EquipSlot,
  ForgeOutcome,
  SaveData,
  SetId,
} from '../types.ts';
import {
  DIFFICULTIES,
  FORGE_CONFIG,
  RARITY_META,
  SET_META,
} from '../data/constants.ts';
import { CLASSES } from '../data/classes.ts';
import { computeEquipmentBonuses, SET_BONUSES } from '../data/equipment.ts';
import {
  canUpgradeTalent,
  computeTalentBonuses,
  TALENT_MAP,
  TALENT_NODES,
} from '../data/talents.ts';
import { getDailyDateString } from '../systems/map.ts';
import { getDailyModifier } from '../systems/daily-modifiers.ts';
import { CHALLENGES, TRIAL_MEDALS, formatSeconds } from '../systems/challenge.ts';
import type { ChallengeKind } from '../types.ts';
import { getForgePreview, getSalvageSoulsValue, getWeaponAuraTier } from '../systems/loot-forge.ts';
import { getActiveEquippedItems, isItemUsableByClass } from '../systems/meta-save.ts';
import { renderStoreTab, wireStoreTab, type StoreHandlers, type StoreView } from './store-ui.ts';
import { getAchievementProgress } from '../systems/achievements.ts';
import { assets } from '../render/assets.ts';
import { ICON_CRYSTAL, ICON_GOLD, ICON_HP_POT, ICON_MP_POT, ICON_SOUL } from './icons.ts';
import {
  ICON_SHARD,
  renderCampTab,
  renderCodexTab,
  renderCovenantTab,
  wireAbyssTabs,
  type AbyssTabHandlers,
} from './abyss-ui.ts';
import { computeCovenantEffect } from '../systems/covenants.ts';
import {
  CAMP_COSTS,
  computeCampBonuses,
  getIsoWeekKey,
  weeklyCovenants,
  type CodexCategory,
} from '../systems/progression.ts';
import { EXTRACT_CONFIG, GAME_VERSION } from '../data/constants.ts';

export type HubTabId =
  | 'expedition'
  | 'covenant'
  | 'camp'
  | 'codex'
  | 'forge'
  | 'armory'
  | 'talents'
  | 'achievements'
  | 'store';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderGlyph(icon: string): string {
  if (icon === '🪙') return ICON_GOLD;
  if (icon === '🧪') return ICON_HP_POT;
  return esc(icon);
}

export interface TitleScreenHandlers {
  onEnterHub: () => void;
  onQuickDaily: () => void;
  onToggleAudio: () => void;
  onOpenSettings: () => void;
  onOpenHistory: () => void;
  /** Present when an unfinished run was saved on this device. */
  onResumeRun?: () => void;
  /** Present in the Android and desktop apps, which can quit themselves. */
  onExit?: () => void;
}

export function mountTitleScreen(
  container: HTMLElement,
  save: SaveData,
  handlers: TitleScreenHandlers,
  resumeLabel: string | null = null,
  controlsHint = 'WASD 移动 · J/左键 普攻 · K 跳 · Shift/右键 闪避 · 12345 技能',
): void {
  const titleBg =
    assets.getUrl('title-bg') || './assets/backgrounds/title-bg.png';
  const dailyDate = getDailyDateString();
  const dailyDone = save.dailyClearedDate === dailyDate;

  container.innerHTML = `
    <div class="screen-backdrop" style="background-image:url('${esc(titleBg)}')">
      <div class="title-scrim"></div>
      <div class="title-topbar">
        <div style="display:flex;gap:8px;align-items:center">
          <span class="badge-pill">VER ${GAME_VERSION}</span>
          <span class="badge-pill">已通关 ${save.stats.runsCleared} 次 · 无尽最高 ${save.stats.endlessBestDepth} 层</span>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <button class="audio-toggle-btn ${save.audioMode === 'synth' ? 'is-synth' : ''}" id="title-audio-btn" type="button">
            ${save.audioMode === 'flow' ? '🎵 原声' : '🎹 合成'}
          </button>
          <button class="iron-btn" id="title-history-btn" type="button">📊 战绩</button>
          <button class="iron-btn" id="title-settings-btn" type="button">⚙️ 设置</button>
          ${handlers.onExit ? '<button class="iron-btn" id="title-exit-btn" type="button">退出游戏</button>' : ''}
        </div>
      </div>

      <div class="title-center">
        <div class="title-eyebrow">2.5D ROGUELIKE ACTION · 破晓回响</div>
        <h1 class="title-logo">深渊契约</h1>
        <p class="title-subtitle">
          四大职业连招 × 20 枚元素祝福与双生协同 × +12 铁匠强化光效 × 深渊狂宴柱与无尽撤离抉择
        </p>
        <div class="title-actions">
          ${resumeLabel && handlers.onResumeRun ? `<button class="bronze-btn primary" id="title-resume-btn" type="button">▶ 继续上次探索 · ${esc(resumeLabel)}</button>` : ''}
          <button class="bronze-btn ${resumeLabel ? '' : 'primary'}" id="title-enter-hub-btn" type="button">⚔️ 进入破晓营地</button>
          <button class="bronze-btn violet" id="title-daily-btn" type="button">
            📅 每日深渊挑战 ${dailyDone ? '(今日已通关 ✓)' : ''}
          </button>
        </div>
      </div>

      <div class="title-footer">
        <span class="title-kb-hint">快捷键：${esc(controlsHint)} · Esc 暂停 · 支持手柄，可在设置里改键</span>
        <span>${ICON_GOLD} ${save.gold} · ${ICON_CRYSTAL} ${save.abyssCrystals} · ${ICON_SOUL} ${save.abyssSouls}</span>
      </div>
    </div>
  `;

  container.querySelector('#title-enter-hub-btn')?.addEventListener('click', handlers.onEnterHub);
  container.querySelector('#title-daily-btn')?.addEventListener('click', handlers.onQuickDaily);
  container.querySelector('#title-audio-btn')?.addEventListener('click', handlers.onToggleAudio);
  container.querySelector('#title-settings-btn')?.addEventListener('click', handlers.onOpenSettings);
  container.querySelector('#title-history-btn')?.addEventListener('click', handlers.onOpenHistory);
  const onExit = handlers.onExit;
  if (onExit) container.querySelector('#title-exit-btn')?.addEventListener('click', onExit);
  const resume = handlers.onResumeRun;
  if (resume) container.querySelector('#title-resume-btn')?.addEventListener('click', resume);
}

export interface HubStateView {
  save: SaveData;
  activeTab: HubTabId;
  isDailySelected: boolean;
  isWeeklySelected: boolean;
  codexCategory: CodexCategory;
  selectedForgeUid: string | null;
  lastForgeOutcome: ForgeOutcome | null;
  selectedTalentId: string;
  store: StoreView;
}

export interface HubHandlers {
  onSelectTab: (tab: HubTabId) => void;
  onSelectClass: (classId: ClassId) => void;
  onSelectDifficulty: (diffId: DifficultyId) => void;
  onToggleDaily: () => void;
  onStartRun: () => void;
  onStartChallenge: (kind: ChallengeKind) => void;
  onSelectForgeItem: (uid: string) => void;
  onAttemptForge: (uid: string) => void;
  onEquipItem: (uid: string) => void;
  onSalvageItem: (uid: string) => void;
  onSelectTalent: (nodeId: string) => void;
  onUpgradeTalent: (nodeId: string) => void;
  onClaimAchievement: (id: string) => void;
  onClaimAllAchievements: () => void;
  onToggleAudio: () => void;
  onBackToTitle: () => void;
  onOpenSettings: () => void;
  onOpenHistory: () => void;
  store: StoreHandlers;
  abyss: AbyssTabHandlers;
}

const SLOT_LABEL: Record<EquipSlot, string> = {
  weapon: '武器',
  armor: '防具',
  accessory: '首饰',
};

export function mountHubScreen(
  container: HTMLElement,
  view: HubStateView,
  handlers: HubHandlers,
): void {
  const { save } = view;
  const hubBg = assets.getUrl('bg-hub') || './assets/backgrounds/bg-hub.png';
  const equippedItems = getActiveEquippedItems(save, save.selectedClass);
  const eqBonuses = computeEquipmentBonuses(equippedItems);
  const talentBonuses = computeTalentBonuses(save.talents);
  const achList = getAchievementProgress(save);
  const claimableCount = achList.filter((a) => a.unlocked && !a.claimed).length;
  const campUpgradable = Object.values(save.camp).some((lv) => lv < CAMP_COSTS.length && save.abyssShards >= CAMP_COSTS[lv]);

  const tabs: Array<{ id: HubTabId; label: string }> = [
    { id: 'expedition', label: '⚔️ 出征' },
    { id: 'covenant', label: `📜 契约${save.covenant.selected.length ? ` 🔥${computeCovenantEffect(save.covenant.selected).heat}` : ''}` },
    { id: 'camp', label: `🏕️ 营地${campUpgradable ? ' (!)' : ''}` },
    { id: 'codex', label: '📖 图鉴' },
    { id: 'forge', label: '🔨 强化' },
    { id: 'armory', label: '🛡️ 装备' },
    { id: 'talents', label: '✨ 天赋' },
    {
      id: 'achievements',
      label: `🏆 成就${claimableCount > 0 ? ` (${claimableCount})` : ''}`,
    },
    { id: 'store', label: `🛍️ 商城${view.store.daily.claimedToday ? '' : ' (1)'}` },
  ];

  // Short labels keep all nine tabs and the resource bar on one row at 1280px wide;
  // the full name sits in the tooltip.
  const tabTitles: Record<HubTabId, string> = {
    expedition: '出征选人',
    covenant: '深渊契约与每周挑战',
    camp: '深渊营地',
    codex: '深渊图鉴',
    forge: '铁匠强化炉',
    armory: '装备库',
    talents: '深渊天赋树',
    achievements: '成就',
    store: '商城与衣橱',
  };
  const tabsHtml = tabs
    .map(
      (t) =>
        `<button class="hub-tab-btn ${view.activeTab === t.id ? 'active' : ''}" data-hub-tab="${t.id}" title="${tabTitles[t.id]}" type="button">${t.label}</button>`,
    )
    .join('');

  let bodyHtml = '';

  if (view.activeTab === 'expedition') {
    const classOrder: ClassId[] = ['berserker', 'blademaster', 'elementalist', 'warden'];
    const classCards = classOrder
      .map((cid) => {
        const c = CLASSES[cid];
        const portraitUrl =
          assets.getUrl(c.portrait) || `./assets/portraits/${c.portrait}.png`;
        const isSel = save.selectedClass === cid;
        return `
          <div class="class-card ${isSel ? 'selected' : ''}" data-class-id="${cid}">
            <div class="class-portrait-wrap">
              <img src="${esc(portraitUrl)}" alt="${esc(c.name)}"${c.portraitFilter ? ` style="filter:${esc(c.portraitFilter)}"` : ''} />
            </div>
            <div class="class-name-row">
              <span class="class-name">${esc(c.name)}</span>
              <span class="class-title">${esc(c.title)}</span>
            </div>
            <div style="font-size:11px;color:#d6cee3;line-height:1.45;min-height:34px">
              <strong style="color:${c.accent}">${esc(c.passiveName)}：</strong>${esc(c.passiveDesc)}
            </div>
            <div class="stat-bars">
              <div class="stat-bar-row"><span>爆发</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${c.statsGauge.power}%"></div></div></div>
              <div class="stat-bar-row"><span>机动</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${c.statsGauge.speed}%"></div></div></div>
              <div class="stat-bar-row"><span>范围</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${c.statsGauge.range}%"></div></div></div>
              <div class="stat-bar-row"><span>生存</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${c.statsGauge.surv}%"></div></div></div>
            </div>
          </div>
        `;
      })
      .join('');

    const diffOrder: DifficultyId[] = ['normal', 'expert', 'master', 'king'];
    const diffBtns = diffOrder
      .map((did) => {
        const d = DIFFICULTIES[did];
        const active = save.selectedDifficulty === did;
        return `
          <button class="diff-btn ${active ? 'active' : ''}" data-diff-id="${did}" type="button">
            <div style="display:flex;justify-content:space-between;font-weight:800;font-size:13px;color:${d.color}">
              <span>${esc(d.name)}</span><span>${d.badge}</span>
            </div>
            <div style="font-size:11px;color:var(--text-secondary);margin-top:3px">
              史诗掉率 ${Math.round(d.epicChance * 100)}% · 收益 ×${d.crystalMult}
            </div>
          </button>
        `;
      })
      .join('');

    const activeCls = CLASSES[save.selectedClass];
    const campEff = computeCampBonuses(save.camp);
    const covEff = computeCovenantEffect(save.covenant.selected, campEff.covenantRewardPct);
    // What the next run will actually start with, matching startNewRun().
    const previewCov =
      view.isWeeklySelected && !view.isDailySelected
        ? computeCovenantEffect(weeklyCovenants(getIsoWeekKey()), campEff.covenantRewardPct)
        : covEff;
    const previewPotionBase = 3 + talentBonuses.potionMaxBonus;
    const previewHpPots = Math.max(0, previewPotionBase + campEff.extraHpPotions + previewCov.potionDelta);
    const previewMpPots = Math.max(0, previewPotionBase + campEff.extraMpPotions + previewCov.potionDelta);
    const previewRevives = previewCov.noRevive ? 0 : EXTRACT_CONFIG.baseReviveCoins + talentBonuses.reviveCoins;
    const previewRerolls = 1 + talentBonuses.rerolls + campEff.extraRerolls;
    const dailyDate = getDailyDateString();
    const dailyDone = save.dailyClearedDate === dailyDate;
    const dailyMod = getDailyModifier(dailyDate);
    const dailyRewardBits: string[] = [];
    if (dailyMod.rewards.goldMult !== 1) dailyRewardBits.push(`金币 ×${dailyMod.rewards.goldMult}`);
    if (dailyMod.rewards.crystalMult !== 1) dailyRewardBits.push(`结晶 ×${dailyMod.rewards.crystalMult}`);
    if (dailyMod.rewards.soulMult !== 1) dailyRewardBits.push(`灵魂 ×${dailyMod.rewards.soulMult}`);

    const medals = save.records.medals;
    const medalIcons = TRIAL_MEDALS.filter((m) => medals.includes(`trial_${m.id}`))
      .map((m) => ({ gold: '🥇', silver: '🥈', bronze: '🥉' })[m.id])
      .join('');
    const challengeCard = (kind: ChallengeKind) => {
      const def = CHALLENGES[kind];
      const best = (kind === 'boss_rush' ? save.records.bossRushBest : save.records.trialBest)[save.selectedClass];
      const doneToday = medals.includes(`${kind}_day_${dailyDate}`);
      return `
        <button class="challenge-card" type="button" data-challenge="${kind}">
          <div class="challenge-card-title">${def.icon} ${esc(def.name)}${kind === 'time_trial' && medalIcons ? ` <span>${medalIcons}</span>` : ''}</div>
          <div style="font-size:11px;color:var(--text-secondary);text-align:left">${esc(def.desc)}</div>
          <div style="font-size:11px;color:#ffe6aa;text-align:left">
            ${esc(activeCls.name)} 最佳：${best !== undefined ? formatSeconds(best) : '未通关'}${doneToday ? ' · 今日已领首通奖励' : ` · 今日首通 +${def.firstClearBonusCrystals} 结晶`}
          </div>
        </button>`;
    };

    bodyHtml = `
      <div class="expedition-grid">
        <div class="gothic-panel class-cards-row">
          ${classCards}
        </div>
        <div class="gothic-panel expedition-side">
          <div style="display:flex;flex-direction:column;gap:12px;">
            <div>
              <div style="font-size:15px;font-weight:900;color:#ffe6aa;margin-bottom:6px">难度选择 · 地下城等级</div>
              <div class="diff-grid">${diffBtns}</div>
            </div>

            <div class="daily-toggle-card ${view.isDailySelected ? 'active' : ''}" id="hub-daily-toggle">
              <div>
                <div style="font-size:13px;font-weight:800;color:#e5c8ff">📅 每日深渊挑战 (${dailyDate})</div>
                <div style="font-size:11px;color:var(--text-secondary)">全服固定种子星图 · 首通额外奖励 +35 深渊结晶 ${dailyDone ? '· 今日已通关 ✓' : ''}</div>
                <div class="daily-modifier-line">${dailyMod.icon} 今日词缀「${esc(dailyMod.name)}」：${esc(dailyMod.desc)}${dailyRewardBits.length ? ` · ${dailyRewardBits.join('、')}` : ''}</div>
              </div>
              <span class="badge-pill" style="border-color:${view.isDailySelected ? '#b46bff' : '#4a415f'}">${view.isDailySelected ? '已开启' : '未开启'}</span>
            </div>

            <button class="covenant-link-card ${view.isWeeklySelected ? 'weekly' : ''}" id="hub-covenant-link" type="button">
              ${view.isWeeklySelected
                ? `🗓️ 已开启每周种子挑战 · 本周固定契约，点这里查看周榜`
                : `📜 深渊契约：热度 🔥${covEff.heat}${covEff.heat ? ` · 金币 +${Math.round((covEff.goldMult - 1) * 100)}% · 结晶 +${Math.round((covEff.crystalMult - 1) * 100)}%` : ' · 未签订，点这里选择'}`}
            </button>

            <div style="background:rgba(17,14,26,0.85);border:1px solid #3c344f;border-radius:6px;padding:10px;font-size:12px;display:flex;flex-direction:column;gap:4px;">
              <div style="font-weight:800;color:var(--gold)">出征战力预览 · ${esc(activeCls.name)}</div>
              <div>基础+装备+天赋 ATK: <strong>${activeCls.baseAtk + eqBonuses.flatAtk + talentBonuses.atk}</strong> · HP: <strong>${activeCls.maxHp + eqBonuses.flatHp + talentBonuses.hp}</strong></div>
              <div>武器强化光效: <strong>+${eqBonuses.weaponEnhanceLevel}</strong> · 初始复活币: <strong>${previewRevives}</strong>${previewCov.noRevive ? '（契约禁用）' : ''} · 重骰: <strong>${previewRerolls}</strong></div>
              <div>开局药剂: <strong>${ICON_HP_POT}${previewHpPots} · ${ICON_MP_POT}${previewMpPots}</strong>${campEff.startDrafts ? ` · 开局祝福: <strong>${campEff.startDrafts}</strong> 次` : ''}${campEff.startAwakening ? ` · 觉醒预充: <strong>${Math.min(100, 35 + campEff.startAwakening)}%</strong>` : ''}</div>
            </div>

            <div>
              <div style="font-size:15px;font-weight:900;color:#ffe6aa;margin-bottom:6px">挑战模式 · 不消耗星图进度</div>
              <div class="challenge-row">${challengeCard('boss_rush')}${challengeCard('time_trial')}</div>
            </div>
          </div>

          <button class="bronze-btn primary" id="hub-start-run-btn" style="padding:14px 20px;font-size:16px" type="button">
            🔥 开启深渊星图出征 →
          </button>
        </div>
      </div>
    `;
  } else if (view.activeTab === 'forge') {
    const forgeTarget =
      save.inventory.find((it) => it.uid === view.selectedForgeUid) ??
      save.inventory.find((it) => it.uid === save.equipped.weapon) ??
      save.inventory[0] ??
      null;
    const preview = forgeTarget
      ? getForgePreview(forgeTarget, save.forgePity, talentBonuses.forgeDiscountPct)
      : null;

    const auraTier = forgeTarget ? getWeaponAuraTier(forgeTarget.enhanceLevel) : 0;
    const auraColor = FORGE_CONFIG.auraColors[auraTier];
    const pityPct = preview ? Math.round((preview.pityCurrent / preview.pityMax) * 100) : 0;

    const outcomeBanner = view.lastForgeOutcome
      ? `<div style="padding:8px 12px;border-radius:6px;font-size:13px;font-weight:700;background:${view.lastForgeOutcome.success ? 'rgba(30,80,50,0.65)' : 'rgba(95,28,38,0.65)'};border:1px solid ${view.lastForgeOutcome.success ? '#52e088' : '#ff425e'};color:#fff;">
          ${view.lastForgeOutcome.success ? `✨ 强化成功！${esc(view.lastForgeOutcome.item.name)} 晋升至 +${view.lastForgeOutcome.newLevel}${view.lastForgeOutcome.usedPity ? '（触发保底必成）' : ''}` : `💥 强化未能突破，装备完好无损！保底充能升至 ${view.lastForgeOutcome.pityAfter}/${FORGE_CONFIG.pityMax}`}
        </div>`
      : '';

    const canPay =
      preview !== null &&
      preview.canForge &&
      save.gold >= preview.goldCost &&
      save.abyssCrystals >= preview.crystalCost &&
      save.abyssSouls >= preview.soulCost;

    const invRows = save.inventory
      .map((item) => {
        const isEquipped = Object.values(save.equipped).includes(item.uid);
        const isSelected = forgeTarget?.uid === item.uid;
        const rMeta = RARITY_META[item.rarity];
        const souls = getSalvageSoulsValue(item);
        return `
          <div class="equip-item-card ${isSelected ? 'selected' : ''}" style="border-color:${isSelected ? '#ffd35c' : rMeta.color}">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span style="font-size:13px;font-weight:800;color:${rMeta.color}">+${item.enhanceLevel} ${esc(item.name)}</span>
              <span class="badge-pill" style="font-size:10px">${SLOT_LABEL[item.slot]} · ${rMeta.name}</span>
            </div>
            <div style="font-size:11px;color:var(--text-secondary)">ATK ${item.baseAtk} · HP ${item.baseHp} ${isEquipped ? '· [已穿戴]' : ''}</div>
            <div style="display:flex;gap:6px;margin-top:4px;">
              <button class="iron-btn" data-forge-select="${item.uid}" style="flex:1;font-size:11px;padding:4px 8px" type="button">放入强化炉</button>
              <button class="iron-btn" data-salvage-uid="${item.uid}" ${isEquipped ? 'disabled' : ''} style="font-size:11px;padding:4px 8px;color:#8ce9ff" type="button">分解 (+${souls}魂)</button>
            </div>
          </div>
        `;
      })
      .join('');

    bodyHtml = `
      <div class="split-panel">
        <div class="gothic-panel panel-scroll" style="display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
          ${
            forgeTarget && preview
              ? `
            <div style="display:flex;flex-direction:column;gap:12px;">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <div style="font-size:18px;font-weight:900;color:#ffe6aa;font-family:var(--font-display)">🔨 破晓铁匠强化炉</div>
                <span class="badge-pill" style="border-color:${auraTier > 0 ? auraColor : '#4a415f'};color:${auraTier > 0 ? auraColor : '#b5adc4'}">
                  ${auraTier === 12 ? '赤渊红芒 +12' : auraTier === 10 ? '璀璨金光 +10' : auraTier === 7 ? '苍穹蓝光 +7' : '未激活光效 (+7解锁)'}
                </span>
              </div>

              ${outcomeBanner}

              <div class="equip-item-card" style="border-color:${RARITY_META[forgeTarget.rarity].color};padding:14px;">
                <div style="font-size:17px;font-weight:900;color:${RARITY_META[forgeTarget.rarity].color}">
                  +${forgeTarget.enhanceLevel} ${esc(forgeTarget.name)}
                </div>
                <div style="font-size:12px;color:var(--text-secondary);margin-top:4px">${esc(forgeTarget.desc)}</div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:10px;font-size:13px;">
                  <span>下一级：<strong>${preview.canForge ? `+${preview.nextLevel}` : '已满级 +12'}</strong></span>
                  <span>成功率：<strong style="color:${preview.guaranteedByPity ? '#52e088' : '#ffd24c'}">${Math.round(preview.successRate * 100)}%${preview.guaranteedByPity ? ' (保底必成!)' : ''}</strong></span>
                  <span>攻击提升：<strong style="color:#8effb5">+${preview.atkGain} ATK</strong></span>
                  <span>生命提升：<strong style="color:#8effb5">+${preview.hpGain} HP</strong></span>
                </div>
              </div>

              <div>
                <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:5px;">
                  <span>安全保底能量槽（失败不碎不掉级，满 4 格必成）</span>
                  <strong style="color:#ffb038">${preview.pityCurrent} / ${preview.pityMax}</strong>
                </div>
                <div class="pity-bar-track"><div class="pity-bar-fill" style="width:${pityPct}%"></div></div>
              </div>

              <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:13px;">
                <span class="res-chip">消耗金币: ${ICON_GOLD} ${preview.goldCost}</span>
                <span class="res-chip">消耗结晶: ${ICON_CRYSTAL} ${preview.crystalCost}</span>
                <span class="res-chip">消耗灵魂: ${ICON_SOUL} ${preview.soulCost}</span>
              </div>
            </div>

            <button class="bronze-btn primary" id="hub-forge-btn" data-forge-uid="${forgeTarget.uid}" ${canPay ? '' : 'disabled'} style="padding:13px;font-size:15px" type="button">
              ${preview.canForge ? `🔨 锤炼强化至 +${preview.nextLevel}` : '已达至高 +12 强化巅峰'}
            </button>
          `
              : '<div>背包暂无可强化装备</div>'
          }
        </div>

        <div class="gothic-panel panel-scroll">
          <div style="font-size:14px;font-weight:800;color:var(--gold);margin-bottom:10px;">选择装备强化或分解获取深渊之魂 (${save.inventory.length})</div>
          <div class="inventory-grid">${invRows}</div>
        </div>
      </div>
    `;
  } else if (view.activeTab === 'armory') {
    const slots: EquipSlot[] = ['weapon', 'armor', 'accessory'];
    const equippedHtml = slots
      .map((slot) => {
        const uid = save.equipped[slot];
        const item = save.inventory.find((it) => it.uid === uid);
        if (!item) {
          return `<div class="equip-item-card"><span style="color:var(--text-muted)">${SLOT_LABEL[slot]}：未穿戴</span></div>`;
        }
        const rMeta = RARITY_META[item.rarity];
        const affixesText = item.affixes.map((a) => `${a.label} +${a.isPercent ? Math.round(a.value * 100) + '%' : a.value}`).join(' · ');
        return `
          <div class="equip-item-card" style="border-color:${rMeta.color}">
            <div style="display:flex;justify-content:space-between;">
              <strong style="color:${rMeta.color}">[${SLOT_LABEL[slot]}] +${item.enhanceLevel} ${esc(item.name)}</strong>
              ${item.setId ? `<span class="badge-pill" style="border-color:${SET_META[item.setId].color};color:${SET_META[item.setId].color}">${SET_META[item.setId].name}</span>` : ''}
            </div>
            <div style="font-size:11px;color:#d6cee3">${affixesText || '基础词条'}</div>
          </div>
        `;
      })
      .join('');

    const setIds: SetId[] = ['mazhan', 'youhun', 'tianyu'];
    const setsHtml = setIds
      .map((sid) => {
        const count = eqBonuses.activeSets[sid];
        const sDef = SET_BONUSES[sid];
        return `
          <div class="equip-item-card" style="border-color:${count >= 2 ? sDef.tagColor : '#3c344f'}">
            <div style="display:flex;justify-content:space-between;font-weight:800;font-size:13px;color:${sDef.tagColor}">
              <span>${esc(sDef.name)}</span><span>${count}/3 件</span>
            </div>
            <div style="font-size:11px;color:${count >= 2 ? '#8effb5' : 'var(--text-muted)'}">[2件] ${esc(sDef.twoPieceDesc)}</div>
            <div style="font-size:11px;color:${count >= 3 ? '#ffd35c' : 'var(--text-muted)'}">[3件] ${esc(sDef.threePieceDesc)}</div>
          </div>
        `;
      })
      .join('');

    const invGrid = save.inventory
      .map((item) => {
        const isEquipped = save.equipped[item.slot] === item.uid;
        const usable = isItemUsableByClass(item, save.selectedClass);
        const restrictName = item.classRestriction ? CLASSES[item.classRestriction].name : '';
        const rMeta = RARITY_META[item.rarity];
        const affixesText = item.affixes
          .map((a) => `${a.label}+${a.isPercent ? Math.round(a.value * 100) + '%' : a.value}`)
          .join(' / ');
        return `
          <div class="equip-item-card" style="border-color:${isEquipped ? '#ffd35c' : rMeta.color}">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span style="font-size:13px;font-weight:800;color:${rMeta.color}">+${item.enhanceLevel} ${esc(item.name)}</span>
              <span class="badge-pill" style="font-size:10px">${SLOT_LABEL[item.slot]}</span>
            </div>
            <div style="font-size:11px;color:#cfc7de">ATK+${item.baseAtk} HP+${item.baseHp} ${item.setId ? `· ${SET_META[item.setId].name}` : ''}${restrictName ? ` · <span style="color:${usable ? '#8effb5' : '#ff8ea0'}">${esc(restrictName)}专用</span>` : ''}</div>
            <div style="font-size:11px;color:var(--text-secondary);min-height:16px">${affixesText || esc(item.desc)}</div>
            <div style="display:flex;gap:6px;margin-top:4px;">
              <button class="bronze-btn ${isEquipped ? '' : 'primary'}" data-equip-uid="${item.uid}" ${isEquipped || !usable ? 'disabled' : ''} style="flex:1;padding:4px 8px;font-size:11px" type="button">
                ${isEquipped ? (usable ? '已穿戴' : '已穿戴（当前职业无效）') : usable ? '穿戴' : '职业不符'}
              </button>
              <button class="iron-btn" data-salvage-uid="${item.uid}" ${isEquipped ? 'disabled' : ''} style="padding:4px 8px;font-size:11px;color:#8ce9ff" type="button">
                分解 (+${getSalvageSoulsValue(item)}魂)
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    bodyHtml = `
      <div class="split-panel">
        <div class="gothic-panel panel-scroll" style="display:flex;flex-direction:column;gap:10px;">
          <div style="font-size:15px;font-weight:900;color:#ffe6aa">当前穿戴装备</div>
          ${equippedHtml}
          <div style="font-size:14px;font-weight:900;color:#ffe6aa;margin-top:6px">史诗套装共鸣 (2/3 件激活)</div>
          ${setsHtml}
        </div>
        <div class="gothic-panel panel-scroll">
          <div style="font-size:14px;font-weight:800;color:var(--gold);margin-bottom:10px;">装备仓库 (${save.inventory.length}/60)</div>
          <div class="inventory-grid">${invGrid}</div>
        </div>
      </div>
    `;
  } else if (view.activeTab === 'talents') {
    const lines: string[] = [];
    for (const node of TALENT_NODES) {
      if (!node.requires) continue;
      for (const reqId of node.requires) {
        const req = TALENT_MAP[reqId];
        if (!req) continue;
        const lit = (save.talents[reqId] ?? 0) >= 1;
        lines.push(
          `<line x1="${req.x}%" y1="${req.y}%" x2="${node.x}%" y2="${node.y}%" stroke="${lit ? '#ffd35c' : 'rgba(130,115,165,0.4)'}" stroke-width="${lit ? 2.5 : 1.5}" />`,
        );
      }
    }

    const nodesHtml = TALENT_NODES.map((node) => {
      const rank = save.talents[node.id] ?? 0;
      const selected = view.selectedTalentId === node.id;
      return `
        <button class="constellation-node ${rank > 0 ? 'unlocked' : ''} ${selected ? 'selected' : ''}" data-talent-id="${node.id}" style="left:${node.x}%;top:${node.y}%" type="button">
          <span style="font-size:20px;line-height:1">${renderGlyph(node.icon)}</span>
          <span style="font-size:10px;font-weight:800;color:#ffe4a6">${rank}/${node.maxRank}</span>
        </button>
      `;
    }).join('');

    const selNode = TALENT_MAP[view.selectedTalentId] ?? TALENT_NODES[0];
    const selRank = save.talents[selNode.id] ?? 0;
    const upgCheck = canUpgradeTalent(selNode.id, save.talents, save.abyssCrystals);

    bodyHtml = `
      <div class="constellation-layout">
        <div class="gothic-panel constellation-canvas-box">
          <div style="position:absolute;top:12px;left:16px;z-index:3">
            <div style="font-size:16px;font-weight:900;color:#ffe6aa;font-family:var(--font-display)">✨ 深渊天赋星盘（永久强化）</div>
            <div style="font-size:12px;color:var(--text-secondary)">点击星辰节点查看详情并消耗深渊结晶点亮</div>
          </div>
          <svg width="100%" height="100%" style="position:absolute;inset:0;pointer-events:none;">
            ${lines.join('')}
          </svg>
          ${nodesHtml}
        </div>

        <div class="gothic-panel panel-scroll" style="display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
          <div style="display:flex;flex-direction:column;gap:12px;">
            <div style="display:flex;align-items:center;gap:12px;">
              <div style="font-size:34px">${renderGlyph(selNode.icon)}</div>
              <div>
                <div style="font-size:18px;font-weight:900;color:#ffe4a6">${esc(selNode.name)}</div>
                <div style="font-size:12px;color:var(--gold)">当前等级：${selRank} / ${selNode.maxRank}</div>
              </div>
            </div>
            <div style="font-size:13px;color:#ded6eb;line-height:1.6">${esc(selNode.desc)}</div>
            <div style="background:rgba(16,13,25,0.85);border:1px solid #3d3452;border-radius:6px;padding:10px;font-size:12px;display:grid;grid-template-columns:1fr 1fr;gap:6px;">
              <span>攻击加成: +${talentBonuses.atk}</span>
              <span>生命加成: +${talentBonuses.hp}</span>
              <span>暴击率: +${(talentBonuses.critRate * 100).toFixed(1)}%</span>
              <span>初始金币: +${talentBonuses.startGold}</span>
              <span>重骰骰子: +${talentBonuses.rerolls}</span>
              <span>复活币: +${talentBonuses.reviveCoins}</span>
            </div>
          </div>

          <button class="bronze-btn primary" id="hub-upgrade-talent-btn" data-talent-id="${selNode.id}" ${upgCheck.ok ? '' : 'disabled'} style="padding:13px;font-size:14px" type="button">
            ${upgCheck.ok ? `💎 消耗 ${upgCheck.cost} 深渊结晶点亮升级` : esc(upgCheck.reason ?? '暂不可升级')}
          </button>
        </div>
      </div>
    `;
  } else if (view.activeTab === 'covenant') {
    bodyHtml = renderCovenantTab(save, view.isWeeklySelected);
  } else if (view.activeTab === 'camp') {
    bodyHtml = renderCampTab(save);
  } else if (view.activeTab === 'codex') {
    bodyHtml = renderCodexTab(save, view.codexCategory);
  } else if (view.activeTab === 'store') {
    bodyHtml = renderStoreTab(view.store);
  } else {
    const cards = achList
      .map((a) => {
        const pct = Math.min(100, Math.round((a.current / Math.max(1, a.def.target)) * 100));
        return `
          <div class="equip-item-card" style="border-color:${a.unlocked ? '#ffd35c' : '#3c344f'}">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="font-size:22px">${a.def.icon}</span>
                <div>
                  <div style="font-size:14px;font-weight:800;color:#ffe8b8">${esc(a.def.name)}</div>
                  <div style="font-size:11px;color:var(--text-secondary)">${esc(a.def.desc)}</div>
                </div>
              </div>
              <button class="bronze-btn ${a.unlocked && !a.claimed ? 'primary' : ''}" data-ach-id="${a.def.id}" ${a.unlocked && !a.claimed ? '' : 'disabled'} style="font-size:11px;padding:6px 10px" type="button">
                ${a.claimed ? '已领取 ✓' : a.unlocked ? `领取 +${a.def.rewardCrystals} 💎` : `${a.current}/${a.def.target}`}
              </button>
            </div>
            <div class="pity-bar-track" style="height:6px;margin-top:4px;"><div class="pity-bar-fill" style="width:${pct}%;background:linear-gradient(90deg,#5ec8ff,#ffd35c)"></div></div>
          </div>
        `;
      })
      .join('');

    bodyHtml = `
      <div class="gothic-panel panel-scroll" style="flex:1;display:flex;flex-direction:column;gap:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div style="font-size:16px;font-weight:900;color:#ffe6aa;font-family:var(--font-display)">🏆 冒险成就图鉴（${save.unlockedAchievements.length}/${achList.length}）</div>
          <button class="bronze-btn primary" id="hub-claim-all-ach" ${claimableCount > 0 ? '' : 'disabled'} type="button">
            💎 一键领取全部奖励 (${claimableCount})
          </button>
        </div>
        <div class="ach-grid">${cards}</div>
      </div>
    `;
  }

  container.innerHTML = `
    <div class="hub-screen" style="background-image:url('${esc(hubBg)}')">
      <div class="hub-scrim"></div>
      <div class="gothic-panel hub-header">
        <div class="hub-nav">${tabsHtml}</div>
        <div class="hub-resources">
          <span class="res-chip" title="金币">${ICON_GOLD} ${save.gold}</span>
          <span class="res-chip" title="深渊结晶">${ICON_CRYSTAL} ${save.abyssCrystals}</span>
          <span class="res-chip" title="深渊之魂">${ICON_SOUL} ${save.abyssSouls}</span>
          <span class="res-chip" title="深渊残片：升级营地设施">${ICON_SHARD} ${save.abyssShards}</span>
          <button class="audio-toggle-btn ${save.audioMode === 'synth' ? 'is-synth' : ''}" id="hub-audio-btn" type="button">
            ${save.audioMode === 'flow' ? '🎵 原声' : '🎹 合成'}
          </button>
          <button class="iron-btn" id="hub-history-btn" type="button" title="战绩">📊</button>
          <button class="iron-btn" id="hub-settings-btn" type="button" title="设置">⚙️</button>
          <button class="iron-btn" id="hub-title-btn" type="button">标题</button>
        </div>
      </div>
      <div class="hub-body">${bodyHtml}</div>
    </div>
  `;

  // Wire events
  container.querySelectorAll<HTMLButtonElement>('[data-hub-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.hubTab as HubTabId;
      if (tab) handlers.onSelectTab(tab);
    });
  });

  container.querySelector('#hub-audio-btn')?.addEventListener('click', handlers.onToggleAudio);
  container.querySelector('#hub-title-btn')?.addEventListener('click', handlers.onBackToTitle);
  container.querySelector('#hub-settings-btn')?.addEventListener('click', handlers.onOpenSettings);
  container.querySelector('#hub-history-btn')?.addEventListener('click', handlers.onOpenHistory);
  if (view.activeTab === 'store') wireStoreTab(container, view.store, handlers.store);
  wireAbyssTabs(container, handlers.abyss);
  container.querySelector('#hub-covenant-link')?.addEventListener('click', () => handlers.onSelectTab('covenant'));

  container.querySelectorAll<HTMLElement>('[data-class-id]').forEach((el) => {
    el.addEventListener('click', () => {
      const cid = el.dataset.classId as ClassId;
      if (cid) handlers.onSelectClass(cid);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-diff-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const did = btn.dataset.diffId as DifficultyId;
      if (did) handlers.onSelectDifficulty(did);
    });
  });

  container.querySelector('#hub-daily-toggle')?.addEventListener('click', handlers.onToggleDaily);
  container.querySelector('#hub-start-run-btn')?.addEventListener('click', handlers.onStartRun);
  container.querySelectorAll<HTMLElement>('[data-challenge]').forEach((el) => {
    el.addEventListener('click', () => handlers.onStartChallenge(el.dataset.challenge as ChallengeKind));
  });

  container.querySelectorAll<HTMLButtonElement>('[data-forge-select]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const uid = btn.dataset.forgeSelect;
      if (uid) handlers.onSelectForgeItem(uid);
    });
  });

  container.querySelector('#hub-forge-btn')?.addEventListener('click', (e) => {
    const uid = (e.currentTarget as HTMLButtonElement).dataset.forgeUid;
    if (uid) handlers.onAttemptForge(uid);
  });

  container.querySelectorAll<HTMLButtonElement>('[data-equip-uid]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const uid = btn.dataset.equipUid;
      if (uid) handlers.onEquipItem(uid);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-salvage-uid]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const uid = btn.dataset.salvageUid;
      if (uid) handlers.onSalvageItem(uid);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-talent-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.talentId;
      if (id && !btn.id) handlers.onSelectTalent(id);
    });
  });

  container.querySelector('#hub-upgrade-talent-btn')?.addEventListener('click', (e) => {
    const id = (e.currentTarget as HTMLButtonElement).dataset.talentId;
    if (id) handlers.onUpgradeTalent(id);
  });

  container.querySelectorAll<HTMLButtonElement>('[data-ach-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.achId;
      if (id) handlers.onClaimAchievement(id);
    });
  });

  container.querySelector('#hub-claim-all-ach')?.addEventListener('click', handlers.onClaimAllAchievements);
}
