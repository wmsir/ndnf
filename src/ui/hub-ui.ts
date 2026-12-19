import type {
  ClassId,
  DifficultyId,
  EquipSlot,
  ForgeOutcome,
  SaveData,
  SetId,
} from '../types.ts';
import {
  APP_VERSION,
  DIFFICULTIES,
  FORGE_CONFIG,
  RARITY_META,
  SET_META,
} from '../data/constants.ts';
import { CLASSES } from '../data/classes.ts';
import { CLASS_ASPECTS } from '../data/aspects.ts';
import { computeEquipmentBonuses, SET_BONUSES } from '../data/equipment.ts';
import { getContraStages } from '../systems/contra.ts';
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
import {
  renderBattlePassPanel,
  wireBattlePassPanel,
  type BattlePassHandlers,
  type BattlePassView,
} from './battlepass-ui.ts';
import {
  countClaimableBattlePassRewards,
  getBattlePassLevelInfo,
} from '../systems/battlepass.ts';
import {
  isClassAllowedInChannel,
  type DistributionChannel,
} from '../monetization/channel.ts';
import { getLocale, t } from '../platform/i18n.ts';
import { getAchievementProgress } from '../systems/achievements.ts';
import { assets } from '../render/assets.ts';
import { ICON_CRYSTAL, ICON_GOLD, ICON_HP_POT, ICON_MP_POT, ICON_SOUL } from './icons.ts';
import { ATTACK_ICONS, getSkillIconSvg } from './skill-icons.ts';
import {
  ICON_SHARD,
  renderCampTab,
  renderCodexTab,
  renderCovenantTab,
  wireAbyssTabs,
  type AbyssTabHandlers,
} from './abyss-ui.ts';
import { computeCovenantEffect } from '../systems/covenants.ts';
import { CAMP_COSTS, computeCampBonuses, getIsoWeekKey, weeklyCovenants, type CodexCategory } from '../systems/progression.ts';
import { SESSION_PACING_SUMMARY } from '../systems/stage-director.ts';
import { EXTRACT_CONFIG } from '../data/constants.ts';
import type { ScoreEntry } from '../services/types.ts';
import {
  BOUNTY_MAP,
  getClassMasteryInfo,
  type EngagementState,
} from '../systems/engagement.ts';

export type HubTabId =
  | 'expedition'
  | 'covenant'
  | 'camp'
  | 'codex'
  | 'forge'
  | 'armory'
  | 'talents'
  | 'achievements'
  | 'battlepass'
  | 'store';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderGlyph(icon: string): string {
  const normalized = icon.replace(/❤️‍🔥|❤‍🔥/g, '🔥');
  if (normalized === '🪙') return ICON_GOLD;
  if (normalized === '🧪') return ICON_HP_POT;
  return esc(normalized);
}

export interface TitleScreenHandlers {
  onEnterHub: () => void;
  onQuickDaily: () => void;
  onToggleAudio: () => void;
  onOpenSettings: () => void;
  onOpenLegal?: () => void;
  /** Present when an unfinished run was saved on this device. */
  onResumeRun?: () => void;
  /** Present in the Android and desktop apps, which can quit themselves. */
  onExit?: () => void;
  /** Active demo mode badge (`?demo=1` or `VITE_DEMO_BUILD=1`). */
  isDemo?: boolean;
}

export function mountTitleScreen(
  container: HTMLElement,
  save: SaveData,
  handlers: TitleScreenHandlers,
  resumeLabel: string | null = null,
): void {
  const titleBg =
    assets.getUrl('title-bg') || './assets/backgrounds/title-bg.png';
  const dailyDate = getDailyDateString();
  const dailyDone = save.dailyClearedDate === dailyDate;
  const isDemo = Boolean(handlers.isDemo);

  container.innerHTML = `
    <div class="screen-backdrop" style="background-image:url('${esc(titleBg)}')">
      <div class="title-scrim"></div>
      <div class="title-topbar">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <span class="badge-pill">VER ${esc(APP_VERSION)}</span>
          ${isDemo ? `<span class="badge-pill" id="title-demo-badge" style="border-color:#ffd24c;color:#ffe69b;background:rgba(88,58,14,0.68)">${esc(t('title.demoBadge'))}</span>` : ''}
          <span class="badge-pill">${esc(t('title.stats', { clears: save.stats.runsCleared, depth: save.stats.endlessBestDepth }))}</span>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <button class="audio-toggle-btn ${save.audioMode === 'synth' ? 'is-synth' : ''}" id="title-audio-btn" type="button">
            ${esc(save.audioMode === 'flow' ? t('title.audioFlow') : t('title.audioSynth'))}
          </button>
          <button class="iron-btn" id="title-settings-btn" type="button">${esc(t('title.settings'))}</button>
          ${handlers.onExit ? `<button class="iron-btn" id="title-exit-btn" type="button">${esc(t('title.exit'))}</button>` : ''}
        </div>
      </div>

      <div class="title-center">
        <div class="title-eyebrow">${esc(t('app.eyebrow'))}</div>
        <h1 class="title-logo">${esc(t('app.logo'))}</h1>
        <p class="title-subtitle">
          ${esc(t('app.subtitle'))}
        </p>
        <div class="title-actions">
          ${resumeLabel && handlers.onResumeRun ? `<button class="bronze-btn primary" id="title-resume-btn" type="button">${esc(t('title.resume', { label: resumeLabel }))}</button>` : ''}
          <button class="bronze-btn ${resumeLabel ? '' : 'primary'}" id="title-enter-hub-btn" type="button">${esc(t('title.enterHub'))}</button>
          <button class="bronze-btn violet" id="title-daily-btn" type="button">
            ${esc(t('title.daily'))} ${dailyDone ? esc(t('title.dailyDone')) : ''}
          </button>
        </div>
      </div>

      <div class="title-footer">
        <div class="title-footer-row">
          <span class="title-kb-hint">${esc(t('title.kbHint'))}</span>
          <span class="title-mobile-hint">${esc(t('title.mobileHint'))}</span>
          <span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span>${ICON_GOLD} ${save.gold} · ${ICON_CRYSTAL} ${save.abyssCrystals} · ${ICON_SOUL} ${save.abyssSouls}</span>
            <span class="age-badge-12" title="本游戏适合 12 周岁及以上玩家体验">12+</span>
            ${handlers.onOpenLegal ? `<button class="iron-btn title-legal-btn" id="title-legal-btn" type="button">${esc(t('title.legal'))}</button>` : ''}
          </span>
        </div>
        <div class="health-gaming-notice">
          抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。
        </div>
      </div>
    </div>
  `;

  container.querySelector('#title-enter-hub-btn')?.addEventListener('click', handlers.onEnterHub);
  container.querySelector('#title-daily-btn')?.addEventListener('click', handlers.onQuickDaily);
  container.querySelector('#title-audio-btn')?.addEventListener('click', handlers.onToggleAudio);
  container.querySelector('#title-settings-btn')?.addEventListener('click', handlers.onOpenSettings);
  if (handlers.onOpenLegal) container.querySelector('#title-legal-btn')?.addEventListener('click', handlers.onOpenLegal);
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
  /** Desktop / Steam single-player presentation (hides mobile daily red-dot nag & store-heavy framing). */
  isDesktop?: boolean;
  /** Weekly leaderboard entries fetched via `services.leaderboard.top()`. */
  weeklyEntries?: ScoreEntry[] | null;
  /** Persistent Class Mastery + Rolling 3-slot Bounties state. */
  engagement?: EngagementState;
  /** Dawn Battle Pass view state (Season 1 · 20-tier dual track). */
  battlePass?: BattlePassView;
  /** Active distribution channel (`demo`, `steam_buyout`, `desktop_buyout`, `web_free`, `mobile_iap`). */
  channel?: DistributionChannel;
}

export interface HubHandlers {
  onSelectTab: (tab: HubTabId) => void;
  onSelectClass: (classId: ClassId) => void;
  onSelectDifficulty: (diffId: DifficultyId) => void;
  onToggleDaily: () => void;
  onStartRun: () => void;
  onStartChallenge: (kind: ChallengeKind) => void;
  onStartContraStage?: (stageIndex: number) => void;
  onSelectForgeItem: (uid: string) => void;
  onAttemptForge: (uid: string) => void;
  onEquipItem: (uid: string) => void;
  onSalvageItem: (uid: string) => void;
  onSelectTalent: (nodeId: string) => void;
  onUpgradeTalent: (nodeId: string) => void;
  onClaimAchievement: (id: string) => void;
  onClaimAllAchievements: () => void;
  onClaimBounty?: (bountyId: string) => void;
  onToggleAudio: () => void;
  onBackToTitle: () => void;
  onOpenSettings: () => void;
  store: StoreHandlers;
  abyss: AbyssTabHandlers;
  battlePass?: BattlePassHandlers;
}

const SLOT_LABEL: Record<EquipSlot, string> = {
  weapon: '武器',
  armor: '防具',
  accessory: '首饰',
};

type RosterFilter = 'all' | 'melee' | 'ranged';

const HERO_ROSTER_ORDER: readonly ClassId[] = [
  'berserker',
  'blademaster',
  'elementalist',
  'warden',
  'gunner',
  'assassin',
  'paladin',
  'brawler',
  'archer',
  'mecha',
];

let activeRosterFilter: RosterFilter = 'all';
let selectedContraStage = 1;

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

  const isEn = getLocale() === 'en-US';
  const channel: DistributionChannel = view.channel ?? (view.store.isDesktopBuyout ? 'desktop_buyout' : 'web_free');
  const isDemo = channel === 'demo';
  const bpClaimable = view.battlePass
    ? countClaimableBattlePassRewards(view.battlePass.battlePass, view.battlePass.hasPremium)
    : 0;
  const bpInfo = view.battlePass
    ? getBattlePassLevelInfo(view.battlePass.battlePass)
    : null;
  const inForgeGroup = view.activeTab === 'forge' || view.activeTab === 'armory';
  const inCampGroup = view.activeTab === 'camp' || view.activeTab === 'talents';
  const inChronicleGroup =
    view.activeTab === 'codex' || view.activeTab === 'achievements' || view.activeTab === 'covenant';
  const inWardrobeGroup = view.activeTab === 'store' || view.activeTab === 'battlepass';

  // Consolidated 5-section commercial single-player top navigation (zero 390px mobile overflow)
  const wardrobeTabBase = view.store.isDesktopBuyout
    ? t('hub.nav.wardrobe')
    : t('hub.nav.store');
  const wardrobeBadge =
    bpClaimable > 0
      ? ` (${bpClaimable})`
      : !view.store.isDesktopBuyout && !view.store.daily.claimedToday
        ? ' (1)'
        : '';
  const primaryTabs: Array<{ id: HubTabId; label: string; title: string; active: boolean }> = [
    {
      id: 'expedition',
      label: t('hub.nav.expedition'),
      title: isEn ? 'Select Hero & Difficulty' : '出征选人与难度',
      active: view.activeTab === 'expedition',
    },
    {
      id: 'forge',
      label: t('hub.nav.forge'),
      title: isEn ? 'Forge Anvil & Armory' : '铁匠强化炉与装备仓库',
      active: inForgeGroup,
    },
    {
      id: 'camp',
      label: `${t('hub.nav.camp')}${campUpgradable ? ' (!)' : ''}`,
      title: isEn ? 'Camp Upgrades & Astral Talents' : '破晓营地设施与深渊天赋星盘',
      active: inCampGroup,
    },
    {
      id: 'codex',
      label: `${t('hub.nav.chronicle')}${claimableCount > 0 ? ` (${claimableCount})` : ''}`,
      title: isEn ? 'Codex, Achievements & Covenants' : '深渊图鉴、成就与契约周榜',
      active: inChronicleGroup,
    },
    {
      id: 'store',
      label: `${wardrobeTabBase}${wardrobeBadge}`,
      title: isEn ? 'Dawn Pass & Wardrobe Gallery' : '破晓战令与外观收藏馆',
      active: inWardrobeGroup,
    },
  ];

  const tabsHtml = primaryTabs
    .map(
      (t) =>
        `<button class="hub-tab-btn ${t.active ? 'active' : ''}" data-hub-tab="${t.id}" title="${esc(t.title)}" type="button">${esc(t.label)}</button>`,
    )
    .join('');

  const renderSubNav = (items: Array<{ id: HubTabId; label: string }>, backToExpedition = false): string => `
    <div class="hub-subnav">
      <div class="hub-subnav-group">
        ${items
          .map(
            (it) =>
              `<button class="hub-subtab-btn ${view.activeTab === it.id ? 'active' : ''}" data-hub-tab="${it.id}" type="button">${esc(it.label)}</button>`,
          )
          .join('')}
      </div>
      ${backToExpedition ? `<button class="iron-btn" data-hub-tab="expedition" type="button" style="padding:4px 10px;font-size:11px">${esc(t('hub.backToExpedition'))}</button>` : ''}
    </div>
  `;

  const renderWardrobeSubNav = (): string =>
    renderSubNav([
      {
        id: 'battlepass',
        label: `${t('hub.sub.battlepass')}${bpClaimable > 0 ? ` (${bpClaimable})` : ''}`,
      },
      { id: 'store', label: t('hub.sub.wardrobe') },
    ]);

  let bodyHtml = '';

  if (view.activeTab === 'expedition') {
    const contraStages = getContraStages();
    const contraUnlocked = Math.max(1, Math.min(contraStages.length, save.records.contraUnlockedStage ?? 1));
    const contraBestScores = save.records.contraBestScores ?? {};
    if (selectedContraStage < 1 || selectedContraStage > contraUnlocked) {
      selectedContraStage = contraUnlocked;
    }
    const activeContraStage = contraStages[selectedContraStage - 1] ?? contraStages[0];

    const classCards = HERO_ROSTER_ORDER
      .filter((cid) => Boolean(CLASSES[cid]))
      .map((cid) => {
        const c = CLASSES[cid];
        const arch = c.archetype ?? 'melee';
        const portraitUrl =
          assets.getUrl(c.portrait) || `./assets/portraits/${c.portrait}.png`;
        const allowed = isClassAllowedInChannel(channel, cid);
        const isSel = save.selectedClass === cid && allowed;
        const displayName = isEn ? t(`class.${cid}`) : c.name;
        const heroMastery = getClassMasteryInfo(cid, view.engagement?.masteryXp[cid] ?? 0);
        const hidden = activeRosterFilter !== 'all' && arch !== activeRosterFilter;
        const archLabel = arch === 'ranged' ? (isEn ? 'Ranged' : '远程') : (isEn ? 'Melee' : '近战');
        return `
          <div class="class-card hok-hero-tile ${isSel ? 'selected' : ''} ${allowed ? '' : 'is-demo-locked'}" data-class-id="${cid}" data-archetype="${arch}" ${allowed ? '' : 'data-demo-locked="1"'} style="--hero-accent:${c.accent};${hidden ? 'display:none;' : ''}">
            <div class="class-portrait-wrap hok-tile-portrait">
              <img src="${esc(portraitUrl)}" alt="${esc(displayName)}"${c.portraitFilter ? ` style="filter:${esc(c.portraitFilter)}"` : ''} />
              <span class="hok-tile-mastery" title="职业精通等级">Lv.${heroMastery.level}</span>
              ${isSel ? `<span class="hok-tile-check">${isEn ? 'READY' : '出战'}</span>` : !allowed ? `<span class="hok-demo-lock-badge">🔒 ${esc(t('hub.demoLocked'))}</span>` : ''}
            </div>
            <div class="hok-tile-info">
              <div class="class-name-row">
                <span class="class-name">${esc(displayName)}</span>
              </div>
              <div class="hok-tile-meta-row">
                <span class="hok-arch-dot ${arch === 'ranged' ? 'is-ranged' : 'is-melee'}" aria-hidden="true"></span>
                <span class="hok-role-tag" style="color:${allowed ? c.accent : '#9b93b0'}">${allowed ? esc(`${archLabel} · ${c.roleTag}`) : `🔒 ${esc(t('hub.demoLocked'))}`}</span>
              </div>
            </div>
          </div>
        `;
      })
      .join('');

    const rosterFiltersHtml = `
      <div class="hero-roster-filters" id="hero-roster-filters" role="tablist" aria-label="${esc(t('hub.classSelect'))}">
        <button class="hero-filter-btn ${activeRosterFilter === 'all' ? 'active' : ''}" data-roster-filter="all" type="button">${esc(t('hub.roster.all'))}</button>
        <button class="hero-filter-btn ${activeRosterFilter === 'melee' ? 'active' : ''}" data-roster-filter="melee" type="button">${esc(t('hub.roster.melee'))}</button>
        <button class="hero-filter-btn ${activeRosterFilter === 'ranged' ? 'active' : ''}" data-roster-filter="ranged" type="button">${esc(t('hub.roster.ranged'))}</button>
      </div>
    `;

    const diffOrder: DifficultyId[] = ['normal', 'expert', 'master', 'king'];
    const diffBtns = diffOrder
      .map((did) => {
        const d = DIFFICULTIES[did];
        const active = save.selectedDifficulty === did;
        return `
          <button class="diff-btn ${active ? 'active' : ''}" data-diff-id="${did}" type="button">
            <div style="display:flex;justify-content:space-between;font-weight:800;font-size:12px;color:${d.color}">
              <span>${esc(d.name)}</span><span>${d.badge}</span>
            </div>
            <div class="diff-sub-line">
              秘典 ${Math.round(d.epicChance * 100)}% · ×${d.crystalMult}
            </div>
          </button>
        `;
      })
      .join('');

    const activeCls = CLASSES[save.selectedClass];
    const activePortrait =
      assets.getUrl(activeCls.portrait) || `./assets/portraits/${activeCls.portrait}.png`;
    const mastery = getClassMasteryInfo(
      save.selectedClass,
      view.engagement?.masteryXp[save.selectedClass] ?? 0,
    );
    const masteryBonusText =
      mastery.level > 1
        ? `永久加成：+${mastery.flatAtk} 攻 · +${mastery.flatHp} 血 · +${(mastery.critRate * 100).toFixed(1)}% 暴击`
        : '参与任意战斗即积累精通经验，每级永久加属性并赠 25💎 + 8残片';
    const activeBounties = view.engagement?.activeBounties ?? [];
    const claimableBounties = activeBounties.filter((slot) => {
      const def = BOUNTY_MAP[slot.id];
      return Boolean(def && slot.progress >= def.target);
    }).length;
    const bountiesHtml =
      activeBounties.length > 0
        ? `<div class="hub-bounty-box" id="hub-bounty-box">
            <div class="hub-bounty-head">
              <span class="hok-sec-label" style="margin:0">🎯 破晓悬赏${claimableBounties > 0 ? ` <strong style="color:#ffd24c">(${claimableBounties}可领!)</strong>` : ''}</span>
              <span style="font-size:10px;color:#b8b0c8">领奖即刻刷新新任务 · 已完成 ${view.engagement?.bountiesCompleted ?? 0}</span>
            </div>
            <div class="hub-bounty-list">
              ${activeBounties
                .map((slot) => {
                  const def = BOUNTY_MAP[slot.id];
                  if (!def) return '';
                  const done = slot.progress >= def.target;
                  const pct = Math.min(100, Math.round((slot.progress / Math.max(1, def.target)) * 100));
                  return `
                    <div class="hub-bounty-row ${done ? 'is-ready' : ''}" data-bounty-id="${esc(def.id)}">
                      <div class="hub-bounty-info">
                        <div class="hub-bounty-title">${def.icon} <strong>${esc(def.title)}</strong> <span class="hub-bounty-desc">${esc(def.desc)}</span></div>
                        <div class="hub-bounty-bar-row">
                          <div class="hub-bounty-track"><div class="hub-bounty-fill" style="width:${pct}%"></div></div>
                          <span class="hub-bounty-prog">${slot.progress}/${def.target}</span>
                        </div>
                      </div>
                      ${done
                        ? `<button class="bronze-btn primary hub-bounty-claim-btn" data-claim-bounty="${esc(def.id)}" type="button">领取 +${def.rewardCrystals}💎</button>`
                        : `<span class="hub-bounty-reward">+${def.rewardCrystals}💎 · +${def.rewardShards}残片</span>`}
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>`
        : '';
    const campEff = computeCampBonuses(save.camp);
    const covEff = computeCovenantEffect(save.covenant.selected, campEff.covenantRewardPct);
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
        <button class="challenge-card hok-chal-btn ${isDemo ? 'is-demo-locked' : ''}" type="button" data-challenge="${kind}" ${isDemo ? 'disabled' : ''}>
          <div class="challenge-card-title">${def.icon} ${esc(def.name)}${kind === 'time_trial' && medalIcons ? ` <span>${medalIcons}</span>` : ''}</div>
          <div class="hok-chal-meta">
            ${isDemo ? `🔒 ${esc(t('hub.demoLocked'))}` : `${best !== undefined ? `最佳 ${formatSeconds(best)}` : '未通关'}${doneToday ? ' · 已领✓' : ` · +${def.firstClearBonusCrystals}💎`}`}
          </div>
        </button>`;
    };

    const previewSkills = [
      {
        idx: -1,
        badge: '连击',
        icon: ATTACK_ICONS[activeCls.id],
        title: `${activeCls.name} · 四段连招 + 空中下劈`,
        meta: '普攻 4 段可随时取消闪避 / 衔接技能 (+15% 连携增伤) · 空中二次连击可触发极速下劈',
        desc: activeCls.passiveDesc,
        isAwk: false,
      },
      ...activeCls.skills.map((sk, idx) => ({
        idx,
        badge: sk.requiresAwakening ? '觉醒' : `${idx + 1}技`,
        icon: getSkillIconSvg(sk.moveId),
        title: sk.name,
        meta: sk.requiresAwakening ? `觉醒 100% 释放 · 冷却 ${sk.cd}s · 全程无敌` : `消耗 ${sk.mp} MP · 冷却 ${sk.cd}s`,
        desc: sk.desc,
        isAwk: Boolean(sk.requiresAwakening),
      })),
    ];

    const skillPillsHtml = previewSkills
      .map(
        (ps, i) => `
          <button
            class="hok-skill-pill ${i === 1 ? 'active' : ''} ${ps.isAwk ? 'is-awk' : ''}"
            data-preview-skill="${i}"
            data-ps-title="${esc(ps.title)}"
            data-ps-meta="${esc(ps.meta)}"
            data-ps-desc="${esc(ps.desc)}"
            type="button"
          >
            <span class="hok-skill-pill-ico">${ps.icon}</span>
            <span class="hok-skill-pill-name">${esc(ps.idx < 0 ? '普攻连招' : (activeCls.skills[ps.idx]?.shortName ?? ps.title.replace(/[·•\s]/g, '').slice(0, 3)))}</span>
          </button>
        `,
      )
      .join('');

    const initSkill = previewSkills[1] ?? previewSkills[0];
    const activeAspects = CLASS_ASPECTS[activeCls.id] ?? [];
    const aspectsStripHtml = activeAspects.length > 0
      ? `<div class="hok-aspect-strip" id="hok-aspect-strip">
          ${activeAspects
            .map(
              (asp) => `
              <div class="hok-aspect-pill" title="${esc(`${asp.name}（${asp.tag}）：${asp.desc}`)}">
                <span class="hok-aspect-ico">${renderGlyph(asp.icon)}</span>
                <span class="hok-aspect-name">${esc(asp.name)}</span>
                <span class="hok-aspect-tag">${esc(asp.tag)}</span>
              </div>`,
            )
            .join('')}
        </div>`
      : '';

    const contraStageButtonsHtml = contraStages
      .map((st) => {
        const unlocked = st.stageIndex <= contraUnlocked;
        const best = contraBestScores[st.stageIndex] ?? 0;
        const cleared = best > 0;
        const isSel = st.stageIndex === selectedContraStage;
        const stageShort = isEn ? t(`contra.stage.${st.stageIndex}`) : st.shortName;
        return `
          <button
            class="contra-stage-btn ${isSel ? 'is-selected' : ''} ${cleared ? 'is-cleared' : ''} ${unlocked ? '' : 'is-locked'}"
            data-contra-stage="${st.stageIndex}"
            data-contra-name="${esc(stageShort)}"
            data-contra-sub="${esc(st.subtitle)}"
            ${unlocked ? '' : 'disabled'}
            title="${unlocked ? esc(`${st.name}：${st.subtitle}`) : esc(t('contra.locked'))}"
            type="button"
          >
            <span class="contra-stage-num">${unlocked ? `S${st.stageIndex}` : '🔒'}</span>
            <span class="contra-stage-name">${esc(stageShort)}</span>
            <span class="contra-stage-score">${cleared ? `★${best.toLocaleString()}` : unlocked ? (isEn ? 'OPEN' : '可出击') : (isEn ? 'LOCK' : '未解锁')}</span>
          </button>
        `;
      })
      .join('');

    const activeContraShort = isEn
      ? t(`contra.stage.${activeContraStage.stageIndex}`)
      : activeContraStage.shortName;

    const contraCardHtml = `
      <div class="contra-mode-card" id="hub-contra-card">
        <div class="contra-mode-head">
          <span class="contra-mode-title">🎮 ${esc(t('contra.modeTitle'))} · ${isEn ? '5 Assault Stages' : '5大推进关卡'}</span>
          <span class="contra-mode-badge">S / L / M / F / B</span>
        </div>
        <div class="contra-mode-desc" id="hub-contra-desc">${esc(isEn ? t('contra.modeDesc') : '横版 5400px 推进 · 击落红胶囊抢 [S][L][M][F][B] 武器 · 经典 3 命强攻要塞首领')}</div>
        <div class="contra-stage-grid" id="hub-contra-stage-grid">
          ${contraStageButtonsHtml}
        </div>
        <button
          class="bronze-btn primary contra-start-btn"
          id="hub-contra-start-btn"
          data-contra-launch="${selectedContraStage}"
          type="button"
        >
          🚀 ${isEn ? `Deploy Stage ${selectedContraStage} · ${esc(activeContraShort)}` : `出击第 ${selectedContraStage} 关 · ${esc(activeContraShort)}`}
        </button>
      </div>
    `;

    const activeArchLabel =
      (activeCls.archetype ?? 'melee') === 'ranged'
        ? (isEn ? 'Ranged' : '远程')
        : (isEn ? 'Melee' : '近战');

    bodyHtml = `
      <div class="expedition-grid hok-lobby-grid">
        <div class="gothic-panel hok-hero-roster class-cards-row">
          ${rosterFiltersHtml}
          <div class="hero-roster-grid" id="hero-roster-grid">
            ${classCards}
          </div>
        </div>

        <div class="gothic-panel hok-hero-showcase" style="--hero-accent:${activeCls.accent}">
          <div class="hok-showcase-top">
            <div class="hok-showcase-portrait" id="hok-showcase-portrait">
              <img src="${esc(activePortrait)}" alt="${esc(activeCls.name)}"${activeCls.portraitFilter ? ` style="filter:${esc(activeCls.portraitFilter)}"` : ''} />
              <div class="hok-showcase-fx" id="hok-showcase-fx" aria-hidden="true"></div>
            </div>
            <div class="hok-showcase-meta">
              <div class="hok-showcase-name-row">
                <span class="hok-showcase-name">${esc(isEn ? t(`class.${activeCls.id}`) : activeCls.name)}</span>
                <span class="badge-pill" style="border-color:${activeCls.accent};color:${activeCls.accent};font-size:10px;padding:1px 7px">${esc(activeCls.title)}</span>
                <span class="badge-pill" style="border-color:${activeCls.archetype === 'ranged' ? '#56d8ff' : '#ff9d5c'};color:${activeCls.archetype === 'ranged' ? '#9beeff' : '#ffd2a8'};font-size:10px;padding:1px 6px">${esc(activeArchLabel)}</span>
              </div>
              <div class="hok-passive-line">
                <strong style="color:${activeCls.accent}">${esc(activeCls.passiveName)}：</strong>${esc(activeCls.passiveDesc)}
              </div>
              <div class="hub-mastery-strip" id="hub-mastery-strip" title="${esc(masteryBonusText)}">
                <div class="hub-mastery-top">
                  <span class="hub-mastery-badge">🎖️ 精通 Lv.${mastery.level} · ${esc(mastery.title)}</span>
                  <span class="hub-mastery-xp">${mastery.isMax ? '已达巅峰' : `${mastery.xpIntoLevel}/${mastery.xpForNextLevel} 经验`}</span>
                </div>
                <div class="hub-mastery-track"><div class="hub-mastery-fill" style="width:${mastery.pct}%"></div></div>
                <div class="hub-mastery-bonus">${esc(masteryBonusText)}</div>
              </div>
              <div class="stat-bars hok-stat-grid">
                <div class="stat-bar-row"><span>爆发</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${activeCls.statsGauge.power}%"></div></div></div>
                <div class="stat-bar-row"><span>机动</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${activeCls.statsGauge.speed}%"></div></div></div>
                <div class="stat-bar-row"><span>范围</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${activeCls.statsGauge.range}%"></div></div></div>
                <div class="stat-bar-row"><span>生存</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${activeCls.statsGauge.surv}%"></div></div></div>
              </div>
            </div>
          </div>

          ${aspectsStripHtml}

          <div class="hok-skill-section">
            <div class="hok-skill-bar" id="hok-skill-bar">
              ${skillPillsHtml}
            </div>
            <div class="hok-skill-detail" id="hok-skill-detail">
              <div class="hok-skill-detail-head">
                <strong id="hok-skill-title" style="color:${activeCls.accent}">${esc(initSkill.title)}</strong>
                <span id="hok-skill-meta" style="font-size:11px;color:#ffd88a">${esc(initSkill.meta)}</span>
              </div>
              <div id="hok-skill-desc" style="font-size:11px;color:#d8d0e8;line-height:1.4">${esc(initSkill.desc)}</div>
            </div>
          </div>
        </div>

        <div class="gothic-panel expedition-side hok-stage-console">
          <div class="hok-console-scroll">
            ${
              isDemo
                ? `<div class="hub-demo-banner" id="hub-demo-banner">
                    <span class="badge-pill" style="border-color:#ffd24c;color:#ffe69b;font-size:10px;flex-shrink:0">${esc(t('title.demoBadge'))}</span>
                    <span>${esc(t('hub.demoNotice'))}</span>
                  </div>`
                : ''
            }
            ${contraCardHtml}
            <div>
              <div class="hok-sec-label">${esc(isEn ? t('hub.difficulty') : '远征契阶 · 五幕深渊')}</div>
              <div class="diff-grid">${diffBtns}</div>
            </div>

            ${
              bpInfo
                ? `<button class="hub-bp-entry ${bpClaimable > 0 ? 'has-claimable' : ''}" id="hub-bp-entry-btn" data-hub-tab="battlepass" type="button">
                    <div class="hub-bp-entry-top">
                      <span class="hub-bp-entry-title">${esc(t('hub.nav.battlepass'))} · ${esc(t('bp.level', { level: bpInfo.tier, max: bpInfo.maxTier }))}</span>
                      <span class="hub-bp-entry-cta">${bpClaimable > 0 ? `✨ ${bpClaimable} ${isEn ? 'Claimable!' : '可领!'}` : `✦ ${view.battlePass?.battlePass.starlightTokens ?? 0} →`}</span>
                    </div>
                    <div class="hub-bp-entry-track"><div class="hub-bp-entry-fill" style="width:${bpInfo.pct}%"></div></div>
                  </button>`
                : ''
            }

            <div class="daily-toggle-card ${view.isDailySelected ? 'active' : ''}" id="hub-daily-toggle" title="${esc(dailyMod.name)}：${esc(dailyMod.desc)}">
              <div style="min-width:0">
                <div style="font-size:12px;font-weight:800;color:#e5c8ff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">📅 每日挑战 ${dailyDone ? '✓' : '+35💎'} · ${dailyMod.icon}${esc(dailyMod.name)}</div>
                <div class="daily-modifier-line hok-daily-sub">${esc(dailyMod.desc)}${dailyRewardBits.length ? ` · ${dailyRewardBits.join('、')}` : ''}</div>
              </div>
              <span class="badge-pill" style="flex-shrink:0;border-color:${view.isDailySelected ? '#b46bff' : '#4a415f'}">${view.isDailySelected ? '已开' : '开启'}</span>
            </div>

            <div class="hok-console-row">
              <button class="covenant-link-card ${view.isWeeklySelected ? 'weekly' : ''}" id="hub-covenant-link" type="button">
                ${view.isWeeklySelected
                  ? '🗓️ 每周种子挑战'
                  : `📜 契约 🔥${covEff.heat}${covEff.heat ? ` · +${Math.round((covEff.crystalMult - 1) * 100)}%💎` : ''}`}
              </button>
              <div class="hok-power-chip">攻击 ${activeCls.baseAtk + eqBonuses.flatAtk + talentBonuses.atk + mastery.flatAtk} · 生命 ${activeCls.maxHp + eqBonuses.flatHp + talentBonuses.hp + mastery.flatHp} · +${eqBonuses.weaponEnhanceLevel} · 复活${previewRevives} · ${ICON_HP_POT}${previewHpPots}/${ICON_MP_POT}${previewMpPots}</div>
            </div>

            ${bountiesHtml}

            <div>
              <div class="hok-sec-label">挑战模式</div>
              <div class="challenge-row">${challengeCard('boss_rush')}${challengeCard('time_trial')}</div>
            </div>
          </div>

          <div class="hok-guide-strip" id="hok-guide-strip">
            ${save.stats.runsStarted === 0
              ? '🧭 上手指引：① 左选职业点技能预览 → ② 选难度 → ③ 点下方「立即出征」进星图选关'
              : `⏱️ 节奏：单房 ${SESSION_PACING_SUMMARY.roomSeconds} · 单幕 ${SESSION_PACING_SUMMARY.actMinutes} · 满通 ${SESSION_PACING_SUMMARY.fullRunMinutes}`}
          </div>

          <div class="hok-start-bar">
            <button class="bronze-btn primary hok-start-cta" id="hub-start-run-btn" type="button">
              ${esc(isEn ? t('hub.startRun') : '⚔️ 立即出征 · 选关开战 →')}
            </button>
          </div>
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
      <div class="hub-group-wrap">
        ${renderSubNav([
          { id: 'forge', label: t('hub.sub.forge') },
          { id: 'armory', label: `${t('hub.sub.armory')} (${save.inventory.length})` },
        ])}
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
      <div class="hub-group-wrap">
        ${renderSubNav([
          { id: 'forge', label: t('hub.sub.forge') },
          { id: 'armory', label: `${t('hub.sub.armory')} (${save.inventory.length})` },
        ])}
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
      <div class="hub-group-wrap">
        ${renderSubNav([
          { id: 'camp', label: `${t('hub.sub.camp')}${campUpgradable ? ' (!)' : ''}` },
          { id: 'talents', label: t('hub.sub.talents') },
        ])}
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
      </div>
    `;
  } else if (view.activeTab === 'covenant') {
    bodyHtml = `
      <div class="hub-group-wrap">
        ${renderSubNav(
          [
            { id: 'codex', label: t('hub.sub.codex') },
            { id: 'achievements', label: `${t('hub.sub.achievements')}${claimableCount > 0 ? ` (${claimableCount})` : ''}` },
            { id: 'covenant', label: `${t('hub.sub.covenant')}${save.covenant.selected.length ? ` 🔥${computeCovenantEffect(save.covenant.selected).heat}` : ''}` },
          ],
          true,
        )}
        ${renderCovenantTab(save, view.isWeeklySelected, view.weeklyEntries)}
      </div>
    `;
  } else if (view.activeTab === 'camp') {
    bodyHtml = `
      <div class="hub-group-wrap">
        ${renderSubNav([
          { id: 'camp', label: `${t('hub.sub.camp')}${campUpgradable ? ' (!)' : ''}` },
          { id: 'talents', label: t('hub.sub.talents') },
        ])}
        ${renderCampTab(save)}
      </div>
    `;
  } else if (view.activeTab === 'codex') {
    bodyHtml = `
      <div class="hub-group-wrap">
        ${renderSubNav([
          { id: 'codex', label: t('hub.sub.codex') },
          { id: 'achievements', label: `${t('hub.sub.achievements')}${claimableCount > 0 ? ` (${claimableCount})` : ''}` },
          { id: 'covenant', label: `${t('hub.sub.covenant')}${save.covenant.selected.length ? ` 🔥${computeCovenantEffect(save.covenant.selected).heat}` : ''}` },
        ])}
        ${renderCodexTab(save, view.codexCategory)}
      </div>
    `;
  } else if (view.activeTab === 'battlepass') {
    bodyHtml = `
      <div class="hub-group-wrap">
        ${renderWardrobeSubNav()}
        ${view.battlePass ? renderBattlePassPanel(view.battlePass) : ''}
      </div>
    `;
  } else if (view.activeTab === 'store') {
    bodyHtml = `
      <div class="hub-group-wrap">
        ${renderWardrobeSubNav()}
        ${renderStoreTab(view.store)}
      </div>
    `;
  } else {
    const cards = achList
      .map((a) => {
        const pct = Math.min(100, Math.round((a.current / Math.max(1, a.def.target)) * 100));
        return `
          <div class="equip-item-card" style="border-color:${a.unlocked ? '#ffd35c' : '#3c344f'}">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="font-size:22px">${renderGlyph(a.def.icon)}</span>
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
      <div class="hub-group-wrap">
        ${renderSubNav([
          { id: 'codex', label: t('hub.sub.codex') },
          { id: 'achievements', label: `${t('hub.sub.achievements')}${claimableCount > 0 ? ` (${claimableCount})` : ''}` },
          { id: 'covenant', label: `${t('hub.sub.covenant')}${save.covenant.selected.length ? ` 🔥${computeCovenantEffect(save.covenant.selected).heat}` : ''}` },
        ])}
        <div class="gothic-panel panel-scroll" style="flex:1;display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div style="font-size:16px;font-weight:900;color:#ffe6aa;font-family:var(--font-display)">🏆 冒险成就图鉴（${save.unlockedAchievements.length}/${achList.length}）</div>
            <button class="bronze-btn primary" id="hub-claim-all-ach" ${claimableCount > 0 ? '' : 'disabled'} type="button">
              💎 一键领取全部奖励 (${claimableCount})
            </button>
          </div>
          <div class="ach-grid">${cards}</div>
        </div>
      </div>
    `;
  }

  container.innerHTML = `
    <div class="hub-screen ${view.activeTab === 'expedition' ? 'is-expedition' : ''}" style="background-image:url('${esc(hubBg)}')">
      <div class="hub-scrim"></div>
      <div class="gothic-panel hub-header">
        <div class="hub-nav">${tabsHtml}</div>
        <div class="hub-resources">
          <span class="res-chip" title="金币">${ICON_GOLD} ${save.gold}</span>
          <span class="res-chip" title="深渊结晶">${ICON_CRYSTAL} ${save.abyssCrystals}</span>
          <span class="res-chip" title="深渊之魂">${ICON_SOUL} ${save.abyssSouls}</span>
          <span class="res-chip" title="深渊残片：升级营地设施">${ICON_SHARD} ${save.abyssShards}</span>
          <button class="audio-toggle-btn ${save.audioMode === 'synth' ? 'is-synth' : ''}" id="hub-audio-btn" type="button">
            ${esc(save.audioMode === 'flow' ? t('title.audioFlow') : t('title.audioSynth'))}
          </button>
          <button class="iron-btn" id="hub-settings-btn" type="button" title="${esc(t('title.settings'))}">⚙️</button>
          <button class="iron-btn" id="hub-title-btn" type="button">${esc(isEn ? t('hub.backToTitle') : '标题')}</button>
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
  if (view.activeTab === 'store') wireStoreTab(container, view.store, handlers.store);
  if (view.activeTab === 'battlepass' && handlers.battlePass) {
    wireBattlePassPanel(container, handlers.battlePass);
  }
  wireAbyssTabs(container, handlers.abyss);
  container.querySelector('#hub-covenant-link')?.addEventListener('click', () => handlers.onSelectTab('covenant'));

  container.querySelectorAll<HTMLElement>('[data-class-id]').forEach((el) => {
    el.addEventListener('click', () => {
      const cid = el.dataset.classId as ClassId;
      if (cid) handlers.onSelectClass(cid);
    });
  });

  // Roster filter pills (All 10 / Melee / Ranged)
  const filterBtns = container.querySelectorAll<HTMLButtonElement>('[data-roster-filter]');
  const rosterTiles = container.querySelectorAll<HTMLElement>('#hero-roster-grid [data-class-id]');
  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const f = (btn.dataset.rosterFilter ?? 'all') as RosterFilter;
      activeRosterFilter = f;
      filterBtns.forEach((b) => b.classList.toggle('active', b === btn));
      rosterTiles.forEach((tile) => {
        const arch = tile.dataset.archetype ?? 'melee';
        tile.style.display = f === 'all' || arch === f ? '' : 'none';
      });
    });
  });

  // Contra Assault 5-stage selector + launch CTA
  const contraStageBtns = container.querySelectorAll<HTMLButtonElement>('[data-contra-stage]');
  const contraLaunchBtn = container.querySelector<HTMLButtonElement>('#hub-contra-start-btn');
  const contraDescEl = container.querySelector<HTMLElement>('#hub-contra-desc');
  contraStageBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.contraStage ?? 1);
      if (!Number.isFinite(idx) || idx < 1 || btn.disabled) return;
      selectedContraStage = idx;
      contraStageBtns.forEach((b) => b.classList.toggle('is-selected', b === btn));
      const stName = btn.dataset.contraName ?? `第 ${idx} 关`;
      const stSub = btn.dataset.contraSub ?? '';
      if (contraDescEl && stSub) contraDescEl.textContent = stSub;
      if (contraLaunchBtn) {
        contraLaunchBtn.dataset.contraLaunch = String(idx);
        contraLaunchBtn.textContent = isEn
          ? `🚀 Deploy Stage ${idx} · ${stName}`
          : `🚀 出击第 ${idx} 关 · ${stName}`;
      }
    });
  });
  contraLaunchBtn?.addEventListener('click', () => {
    const idx = Number(contraLaunchBtn.dataset.contraLaunch ?? selectedContraStage);
    handlers.onStartContraStage?.(Number.isFinite(idx) && idx >= 1 ? idx : 1);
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

  const skillPills = container.querySelectorAll<HTMLButtonElement>('[data-preview-skill]');
  const titleEl = container.querySelector<HTMLElement>('#hok-skill-title');
  const metaEl = container.querySelector<HTMLElement>('#hok-skill-meta');
  const descEl = container.querySelector<HTMLElement>('#hok-skill-desc');
  const portraitBox = container.querySelector<HTMLElement>('#hok-showcase-portrait');
  const fxEl = container.querySelector<HTMLElement>('#hok-showcase-fx');
  skillPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      skillPills.forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      if (titleEl) titleEl.textContent = pill.dataset.psTitle ?? '';
      if (metaEl) metaEl.textContent = pill.dataset.psMeta ?? '';
      if (descEl) descEl.textContent = pill.dataset.psDesc ?? '';
      if (portraitBox && fxEl) {
        portraitBox.classList.remove('is-striking');
        fxEl.classList.remove('is-flashing');
        void portraitBox.offsetWidth;
        portraitBox.classList.add('is-striking');
        fxEl.classList.add('is-flashing');
      }
    });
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
  if (handlers.onClaimBounty) {
    const onClaim = handlers.onClaimBounty;
    container.querySelectorAll<HTMLButtonElement>('[data-claim-bounty]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.claimBounty;
        if (id) onClaim(id);
      });
    });
  }
}
