import type {
  ChallengeKind,
  ClassId,
  ContraSubMode,
  CoopModeConfig,
  DifficultyId,
  EquipSlot,
  ForgeOutcome,
  SaveData,
  SetId,
} from '../types.ts';
import {
  APP_VERSION,
  DIFFICULTIES,
  EXTRACT_CONFIG,
  FORGE_CONFIG,
  RARITY_META,
  SET_META,
} from '../data/constants.ts';
import { CLASSES } from '../data/classes.ts';
import { CLASS_ASPECTS } from '../data/aspects.ts';
import { computeEquipmentBonuses, SET_BONUSES } from '../data/equipment.ts';
import {
  CONTRA_SECTORS,
  CONTRA_STAGE_COUNT,
  CONTRA_SUB_MODES,
  getContraSectorForStage,
  getContraStage,
  getContraStagesBySector,
  getContraSubModeDef,
} from '../systems/contra.ts';
import {
  canUpgradeTalent,
  computeTalentBonuses,
  TALENT_MAP,
  TALENT_NODES,
} from '../data/talents.ts';
import { getDailyDateString } from '../systems/map.ts';
import { getDailyModifier } from '../systems/daily-modifiers.ts';
import {
  CHALLENGES,
  CHALLENGE_DIFFICULTY_META,
  TRIAL_MEDALS,
  formatSeconds,
  type ChallengeDifficulty,
} from '../systems/challenge.ts';
import {
  HERO_TRIAL_FLOORS,
  HERO_TRIAL_TOTAL_FLOORS,
  HERO_TRIAL_TOWERS,
  getHeroTrialFloorsForClass,
  getHeroTrialMaxFloor,
  getTotalHeroTrialClears,
  isHeroTrialFloorUnlocked,
} from '../systems/hero-trials.ts';
import {
  getForgePreview,
  getReforgeCost,
  getSalvageSoulsValue,
  getWeaponAuraTier,
} from '../systems/loot-forge.ts';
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
import {
  CAMP_COSTS,
  computeCampBonuses,
  getIsoWeekKey,
  weeklyCovenants,
  type CodexCategory,
} from '../systems/progression.ts';
import { SESSION_PACING_SUMMARY } from '../systems/stage-director.ts';
import type { ScoreEntry } from '../services/types.ts';
import {
  ONLINE_BOARD_IDS,
  encodeCloudSaveSnapshot,
  getLeaderboard,
  syncCloudSave,
  type OnlineBoardId,
} from '../services/online-service.ts';
import { coopNetwork, normalizeCoopRoomCode } from '../services/coop-network.ts';
import {
  BOUNTY_MAP,
  getClassMasteryInfo,
  type EngagementState,
} from '../systems/engagement.ts';
import { wireTablistKeys } from './a11y-modal.ts';

export type HubTabId =
  | 'expedition'
  | 'covenant'
  | 'camp'
  | 'codex'
  | 'leaderboard'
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
  onStartChallenge: (kind: ChallengeKind, difficulty?: ChallengeDifficulty) => void;
  onStartContraStage?: (stageIndex: number, subMode?: ContraSubMode) => void;
  onStartHeroTrial?: (classId: ClassId, floor: number) => void;
  onStartTraining?: (classId: ClassId) => void;
  onSelectForgeItem: (uid: string) => void;
  onAttemptForge: (uid: string) => void;
  onReforgeItem?: (uid: string) => void;
  onEquipItem: (uid: string) => void;
  onSalvageItem: (uid: string) => void;
  onSelectTalent: (nodeId: string) => void;
  onUpgradeTalent: (nodeId: string) => void;
  onClaimAchievement: (id: string) => void;
  onClaimAllAchievements: () => void;
  onClaimBounty?: (bountyId: string) => void;
  onUpdateCoopConfig?: (config: CoopModeConfig) => void;
  onUpdateProfileName?: (name: string) => void;
  onImportCloudSave?: (code: string) => void;
  onToggleAudio: () => void;
  onBackToTitle: () => void;
  onOpenSettings: () => void;
  store: StoreHandlers;
  abyss: AbyssTabHandlers;
  battlePass?: BattlePassHandlers;
}

function getSlotLabel(slot: EquipSlot): string {
  return t(`hub.slot.${slot}`);
}

let pendingTabFocusId: HubTabId | null = null;

const ALL_SET_IDS: readonly SetId[] = [
  'mazhan',
  'youhun',
  'tianyu',
  'xinghe',
  'shenghui',
  'yingsha',
  'ronghe',
];

const ONLINE_BOARD_LABELS: Record<OnlineBoardId, { zh: string; en: string }> = {
  iron_assault: { zh: '铁壁突袭', en: 'Iron Assault' },
  boss_rush: { zh: '首领连战', en: 'Boss Rush' },
  time_trial: { zh: '深渊竞速', en: 'Time Trial' },
  endless: { zh: '无尽深渊', en: 'Endless' },
  daily: { zh: '每日挑战', en: 'Daily' },
  weekly: { zh: '每周种子', en: 'Weekly' },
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
let selectedAssaultStage = 1;
let selectedAssaultSector = 1;
let selectedAssaultSubMode: ContraSubMode = 'standard';
let selectedChallengeDiff: ChallengeDifficulty = 'standard';
let selectedLeaderboardBoard: OnlineBoardId = 'iron_assault';
let leaderboardLoadSeq = 0;
const selectedTrialFloorByClass: Partial<Record<ClassId, number>> = {};

function resolveDefaultCoopConfig(save: SaveData): CoopModeConfig {
  const existing = save.coopConfig;
  const fallbackPartner: ClassId =
    save.selectedClass === 'gunner' ? 'berserker' : 'gunner';
  if (!existing) {
    return {
      enabled: false,
      partnerClassId: fallbackPartner,
      controlMode: 'ai_buddy',
      roomCode: null,
    };
  }
  return {
    enabled: Boolean(existing.enabled),
    partnerClassId: CLASSES[existing.partnerClassId] ? existing.partnerClassId : fallbackPartner,
    controlMode: existing.controlMode === 'local_2p' ? 'local_2p' : 'ai_buddy',
    roomCode: existing.roomCode ?? null,
  };
}

function renderAssaultStageButtons(
  sector: number,
  unlockedStage: number,
  bestScores: Record<number, number>,
  activeStage: number,
  isEn: boolean,
): string {
  const stages = getContraStagesBySector(sector);
  return stages
    .map((st) => {
      const unlocked = st.stageIndex <= unlockedStage;
      const best = bestScores[st.stageIndex] ?? 0;
      const cleared = best > 0;
      const isSel = st.stageIndex === activeStage;
      const bossShort = st.boss.name.replace(/\s*Mk-\d+$/, '');
      const stageShort =
        st.stageIndex <= 5 && isEn ? t(`contra.stage.${st.stageIndex}`) : st.shortName;
      return `
        <button
          class="contra-stage-btn ${isSel ? 'is-selected' : ''} ${cleared ? 'is-cleared' : ''} ${st.isMilestone ? 'is-milestone' : ''} ${unlocked ? '' : 'is-locked'}"
          data-contra-stage="${st.stageIndex}"
          data-contra-name="${esc(stageShort)}"
          data-contra-sub="${esc(st.subtitle)}"
          data-contra-boss="${esc(st.boss.name)}"
          ${unlocked ? '' : 'disabled'}
          title="${unlocked ? esc(`${st.name} · ${st.boss.name}：${st.subtitle}`) : esc(isEn ? 'Clear previous stage to unlock' : '通关上一关解锁')}"
          type="button"
        >
          <span class="contra-stage-num">${unlocked ? `${st.isMilestone ? '★' : ''}S${st.stageIndex}` : `🔒${st.stageIndex}`}</span>
          <span class="contra-stage-name">${esc(st.isMilestone ? bossShort : stageShort)}</span>
          <span class="contra-stage-score">${cleared ? `★${best.toLocaleString()}` : unlocked ? (st.isMilestone ? 'BOSS' : isEn ? 'OPEN' : '可出击') : (isEn ? 'LOCK' : '未解锁')}</span>
        </button>
      `;
    })
    .join('');
}

function renderCareerRecordsCard(save: SaveData): string {
  const runs = save.stats.runsStarted;
  const clears = save.stats.runsCleared;
  const winRate = runs > 0 ? `${Math.round((clears / runs) * 100)}%` : t('career.none');
  const times: number[] = [];
  for (const v of Object.values(save.records.trialBest ?? {})) {
    if (typeof v === 'number' && v > 0) times.push(v);
  }
  for (const v of Object.values(save.records.bossRushBest ?? {})) {
    if (typeof v === 'number' && v > 0) times.push(v);
  }
  for (const entries of Object.values(save.weekly.records ?? {})) {
    for (const e of entries) {
      if (typeof e.seconds === 'number' && e.seconds > 0) times.push(e.seconds);
    }
  }
  const fastest = times.length > 0 ? formatSeconds(Math.min(...times)) : t('career.none');
  const assaultPeak = Math.max(1, Math.min(CONTRA_STAGE_COUNT, save.records.contraUnlockedStage ?? 1));
  const trialClears = getTotalHeroTrialClears(save);
  const tiles: Array<[string, string]> = [
    [t('career.runs'), String(runs)],
    [t('career.clears'), String(clears)],
    [t('career.winRate'), winRate],
    [t('career.fastestClear'), fastest],
    [t('career.maxCombo'), String(save.stats.highestCombo)],
    [t('career.bossesSlain'), String(save.stats.bossesKilled)],
    [t('career.assaultPeak'), `S${assaultPeak}/${CONTRA_STAGE_COUNT}`],
    [t('career.trialClears'), `${trialClears}/${HERO_TRIAL_TOTAL_FLOORS}`],
  ];
  return `
    <section class="career-card" id="hub-career-card">
      <div class="career-card-title">${esc(t('career.title'))}</div>
      <div class="career-grid">
        ${tiles
          .map(
            ([lbl, val]) =>
              `<div class="career-tile"><span class="career-tile-lbl">${esc(lbl)}</span><strong class="career-tile-val">${esc(val)}</strong></div>`,
          )
          .join('')}
      </div>
    </section>
  `;
}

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
  const campUpgradable = Object.values(save.camp).some(
    (lv) => lv < CAMP_COSTS.length && save.abyssShards >= CAMP_COSTS[lv],
  );

  const isEn = getLocale() === 'en-US';
  const channel: DistributionChannel =
    view.channel ?? (view.store.isDesktopBuyout ? 'desktop_buyout' : 'web_free');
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
    view.activeTab === 'codex' ||
    view.activeTab === 'achievements' ||
    view.activeTab === 'covenant' ||
    view.activeTab === 'leaderboard';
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
      title: isEn ? 'Select Hero & Difficulty' : '出征选人与玩法模式',
      active: view.activeTab === 'expedition',
    },
    {
      id: 'forge',
      label: t('hub.nav.forge'),
      title: isEn ? 'Forge Anvil, Reforge & Armory' : '铁匠强化、词条重铸与装备仓库',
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
      title: isEn ? 'Codex, Achievements, Covenants & Leaderboard' : '图鉴、成就、契约与全服榜单',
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
      (tab) =>
        `<button class="hub-tab-btn ${tab.active ? 'active' : ''}" data-hub-tab="${tab.id}" role="tab" aria-selected="${tab.active ? 'true' : 'false'}" title="${esc(tab.title)}" type="button">${esc(tab.label)}</button>`,
    )
    .join('');

  const renderSubNav = (
    items: Array<{ id: HubTabId; label: string }>,
    backToExpedition = false,
  ): string => `
    <div class="hub-subnav">
      <div class="hub-subnav-group" role="tablist">
        ${items
          .map(
            (it) =>
              `<button class="hub-subtab-btn ${view.activeTab === it.id ? 'active' : ''}" data-hub-tab="${it.id}" role="tab" aria-selected="${view.activeTab === it.id ? 'true' : 'false'}" type="button">${esc(it.label)}</button>`,
          )
          .join('')}
      </div>
      ${backToExpedition ? `<button class="iron-btn" data-hub-tab="expedition" type="button" style="padding:4px 10px;font-size:11px">${esc(t('hub.backToExpedition'))}</button>` : ''}
    </div>
  `;

  const renderChronicleSubNav = (backToExpedition = false): string =>
    renderSubNav(
      [
        { id: 'codex', label: t('hub.sub.codex') },
        {
          id: 'achievements',
          label: `${t('hub.sub.achievements')}${claimableCount > 0 ? ` (${claimableCount})` : ''}`,
        },
        {
          id: 'covenant',
          label: `${t('hub.sub.covenant')}${save.covenant.selected.length ? ` 🔥${computeCovenantEffect(save.covenant.selected).heat}` : ''}`,
        },
        {
          id: 'leaderboard',
          label: isEn ? '🏆 Rankings & Cloud' : '🏆 榜单&云存',
        },
      ],
      backToExpedition,
    );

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
    const assaultUnlocked = Math.max(
      1,
      Math.min(CONTRA_STAGE_COUNT, save.records.contraUnlockedStage ?? 1),
    );
    const assaultBestScores = save.records.contraBestScores ?? {};
    if (selectedAssaultStage < 1 || selectedAssaultStage > assaultUnlocked) {
      selectedAssaultStage = assaultUnlocked;
    }
    const unlockedSector = getContraSectorForStage(selectedAssaultStage).sector;
    if (selectedAssaultSector < 1 || selectedAssaultSector > CONTRA_SECTORS.length) {
      selectedAssaultSector = unlockedSector;
    }
    const activeAssaultStage = getContraStage(selectedAssaultStage);
    const activeSubModeDef = getContraSubModeDef(selectedAssaultSubMode);

    const classCards = HERO_ROSTER_ORDER.filter((cid) => Boolean(CLASSES[cid]))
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
        const archLabel =
          arch === 'ranged' ? (isEn ? 'Ranged' : '远程') : isEn ? 'Melee' : '近战';
        return `
          <div class="class-card hok-hero-tile ${isSel ? 'selected' : ''} ${allowed ? '' : 'is-demo-locked'}" role="button" tabindex="0" aria-pressed="${isSel ? 'true' : 'false'}" data-class-id="${cid}" data-archetype="${arch}" ${allowed ? '' : 'data-demo-locked="1"'} style="--hero-accent:${c.accent};${hidden ? 'display:none;' : ''}">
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
        <button class="hero-filter-btn ${activeRosterFilter === 'all' ? 'active' : ''}" data-roster-filter="all" role="tab" aria-selected="${activeRosterFilter === 'all' ? 'true' : 'false'}" type="button">${esc(t('hub.roster.all'))}</button>
        <button class="hero-filter-btn ${activeRosterFilter === 'melee' ? 'active' : ''}" data-roster-filter="melee" role="tab" aria-selected="${activeRosterFilter === 'melee' ? 'true' : 'false'}" type="button">${esc(t('hub.roster.melee'))}</button>
        <button class="hero-filter-btn ${activeRosterFilter === 'ranged' ? 'active' : ''}" data-roster-filter="ranged" role="tab" aria-selected="${activeRosterFilter === 'ranged' ? 'true' : 'false'}" type="button">${esc(t('hub.roster.ranged'))}</button>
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
                  const pct = Math.min(
                    100,
                    Math.round((slot.progress / Math.max(1, def.target)) * 100),
                  );
                  return `
                    <div class="hub-bounty-row ${done ? 'is-ready' : ''}" data-bounty-id="${esc(def.id)}">
                      <div class="hub-bounty-info">
                        <div class="hub-bounty-title">${def.icon} <strong>${esc(def.title)}</strong> <span class="hub-bounty-desc">${esc(def.desc)}</span></div>
                        <div class="hub-bounty-bar-row">
                          <div class="hub-bounty-track"><div class="hub-bounty-fill" style="width:${pct}%"></div></div>
                          <span class="hub-bounty-prog">${slot.progress}/${def.target}</span>
                        </div>
                      </div>
                      ${
                        done
                          ? `<button class="bronze-btn primary hub-bounty-claim-btn" data-claim-bounty="${esc(def.id)}" type="button">领取 +${def.rewardCrystals}💎</button>`
                          : `<span class="hub-bounty-reward">+${def.rewardCrystals}💎 · +${def.rewardShards}残片</span>`
                      }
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
    const previewHpPots = Math.max(
      0,
      previewPotionBase + campEff.extraHpPotions + previewCov.potionDelta,
    );
    const previewMpPots = Math.max(
      0,
      previewPotionBase + campEff.extraMpPotions + previewCov.potionDelta,
    );
    const previewRevives = previewCov.noRevive
      ? 0
      : EXTRACT_CONFIG.baseReviveCoins + talentBonuses.reviveCoins;
    const dailyDate = getDailyDateString();
    const dailyDone = save.dailyClearedDate === dailyDate;
    const dailyMod = getDailyModifier(dailyDate);
    const dailyRewardBits: string[] = [];
    if (dailyMod.rewards.goldMult !== 1) dailyRewardBits.push(`金币 ×${dailyMod.rewards.goldMult}`);
    if (dailyMod.rewards.crystalMult !== 1) {
      dailyRewardBits.push(`结晶 ×${dailyMod.rewards.crystalMult}`);
    }
    if (dailyMod.rewards.soulMult !== 1) dailyRewardBits.push(`灵魂 ×${dailyMod.rewards.soulMult}`);

    const medals = save.records.medals;
    const medalIconMap: Record<'platinum' | 'gold' | 'silver' | 'bronze', string> = {
      platinum: '💎',
      gold: '🥇',
      silver: '🥈',
      bronze: '🥉',
    };
    const medalIcons = TRIAL_MEDALS.filter((m) => medals.includes(`trial_${m.id}`))
      .map((m) => medalIconMap[m.id])
      .join('');
    const challengeDiffDef = CHALLENGE_DIFFICULTY_META[selectedChallengeDiff];
    const challengeCard = (kind: ChallengeKind) => {
      const def = CHALLENGES[kind];
      const best =
        selectedChallengeDiff === 'master'
          ? (kind === 'boss_rush'
              ? save.records.bossRushMasterBest
              : save.records.timeTrialMasterBest)?.[save.selectedClass]
          : (kind === 'boss_rush' ? save.records.bossRushBest : save.records.trialBest)[
              save.selectedClass
            ];
      const dailyPrefix =
        selectedChallengeDiff === 'master' ? `${kind}_master_day_` : `${kind}_day_`;
      const doneToday = medals.includes(`${dailyPrefix}${dailyDate}`);
      const bonusCrystals = Math.round(def.firstClearBonusCrystals * challengeDiffDef.rewardMult);
      return `
        <button class="challenge-card hok-chal-btn ${selectedChallengeDiff === 'master' ? 'is-master' : ''} ${isDemo ? 'is-demo-locked' : ''}" type="button" data-challenge="${kind}" ${isDemo ? 'disabled' : ''}>
          <div class="challenge-card-title">${def.icon} ${esc(def.name)}${kind === 'time_trial' && medalIcons ? ` <span>${medalIcons}</span>` : ''}</div>
          <div class="hok-chal-meta">
            ${
              isDemo
                ? `🔒 ${esc(t('hub.demoLocked'))}`
                : `${best !== undefined ? `最佳 ${formatSeconds(best)}` : '未通关'}${doneToday ? ' · 已领✓' : ` · +${bonusCrystals}💎`}${selectedChallengeDiff === 'master' ? ' +1星核' : ''}`
            }
          </div>
        </button>`;
    };

    // Hero Trial Tower (10 Heroes × 5 Floors = 50 Floors)
    const activeTower = HERO_TRIAL_TOWERS[save.selectedClass];
    const heroFloors = getHeroTrialFloorsForClass(save.selectedClass);
    const heroTrialMax = getHeroTrialMaxFloor(save, save.selectedClass);
    const totalTrialClears = getTotalHeroTrialClears(save);
    const defaultFloor = Math.min(HERO_TRIAL_FLOORS, heroTrialMax + 1);
    let selTrialFloor = selectedTrialFloorByClass[save.selectedClass] ?? defaultFloor;
    if (selTrialFloor < 1 || selTrialFloor > HERO_TRIAL_FLOORS || !isHeroTrialFloorUnlocked(save, save.selectedClass, selTrialFloor)) {
      selTrialFloor = defaultFloor;
    }
    selectedTrialFloorByClass[save.selectedClass] = selTrialFloor;
    const activeTrialSpec = heroFloors[selTrialFloor - 1] ?? heroFloors[0];

    const trialFloorsHtml = heroFloors
      .map((fl) => {
        const unlocked = isHeroTrialFloorUnlocked(save, save.selectedClass, fl.floor);
        const cleared = heroTrialMax >= fl.floor;
        const isSel = fl.floor === selTrialFloor;
        return `
          <button
            class="trial-floor-btn ${isSel ? 'is-selected' : ''} ${cleared ? 'is-cleared' : ''} ${unlocked ? '' : 'is-locked'}"
            data-trial-floor="${fl.floor}"
            data-trial-title="${esc(fl.title)}"
            data-trial-obj="${esc(fl.objectiveDesc)}"
            data-trial-reward="${esc(`+${fl.rewards.crystals}💎 · +${fl.rewards.shards}残片${fl.rewards.reforgeCores > 0 ? ` · +${fl.rewards.reforgeCores}星核` : ''}`)}"
            ${unlocked ? '' : 'disabled'}
            title="${esc(`${fl.title} — ${fl.subtitle}`)}"
            type="button"
          >
            <span class="trial-floor-num">${fl.floor === 5 ? '👑F5' : `F${fl.floor}`}</span>
            <span class="trial-floor-state">${cleared ? '✓' : unlocked ? '战' : '🔒'}</span>
          </button>
        `;
      })
      .join('');

    const trialTowerHtml = `
      <div class="trial-tower-card" id="hub-trial-tower-card">
        <div class="trial-tower-head">
          <span class="trial-tower-title">🗼 ${isEn ? 'Hero Trial Tower · 50F' : `英雄试炼塔 · ${activeTower.towerName}`}</span>
          <span class="badge-pill" style="font-size:9.5px;padding:1px 6px;border-color:${activeTower.themeColor};color:${activeTower.themeColor}">
            ${heroTrialMax}/${HERO_TRIAL_FLOORS}层 · 总${totalTrialClears}/${HERO_TRIAL_TOTAL_FLOORS}
          </span>
        </div>
        <div class="trial-floor-grid" id="hub-trial-floor-grid">${trialFloorsHtml}</div>
        <div class="trial-detail-box" id="hub-trial-detail">
          <strong style="color:#ffe4a6" id="hub-trial-title">${esc(activeTrialSpec.title)}</strong>
          <span id="hub-trial-obj">${esc(activeTrialSpec.objectiveDesc)}</span>
          <span class="trial-reward-line" id="hub-trial-reward">首通：+${activeTrialSpec.rewards.crystals}💎 · +${activeTrialSpec.rewards.shards}残片${activeTrialSpec.rewards.reforgeCores > 0 ? ` · +${activeTrialSpec.rewards.reforgeCores}星核` : ''}</span>
        </div>
        <button
          class="bronze-btn primary trial-start-btn"
          id="hub-trial-start-btn"
          data-trial-launch="${selTrialFloor}"
          ${isDemo ? 'disabled' : ''}
          type="button"
        >
          ${isDemo ? `🔒 ${esc(t('hub.demoLocked'))}` : `🗼 挑战第 ${selTrialFloor} 层 · ${esc(activeTrialSpec.subtitle)}`}
        </button>
      </div>
    `;

    // 2P Co-op Panel (AI Buddy / Local 2P + Room Code via coopNetwork)
    const coop = resolveDefaultCoopConfig(save);
    const netSnap = coopNetwork.getSnapshot();
    const activeRoomCode = coop.roomCode || netSnap.roomCode || '';
    const partnerOptionsHtml = HERO_ROSTER_ORDER.filter((cid) => Boolean(CLASSES[cid]))
      .map((cid) => {
        const c = CLASSES[cid];
        const label = isEn ? t(`class.${cid}`) : `${c.name}（${c.roleTag}）`;
        return `<option value="${cid}" ${coop.partnerClassId === cid ? 'selected' : ''}>${esc(label)}</option>`;
      })
      .join('');

    const coopPanelHtml = `
      <div class="coop-panel ${coop.enabled ? 'is-enabled' : ''}" id="hub-coop-panel">
        <div class="coop-panel-head">
          <span class="coop-panel-title">🤝 ${isEn ? '2P Co-op Partner' : '双人合作 2P'}</span>
          <button class="coop-toggle-btn ${coop.enabled ? 'active' : ''}" id="hub-coop-toggle" type="button">
            ${coop.enabled ? '✓ 已开启 2P' : '开启双人'}
          </button>
        </div>
        ${
          coop.enabled
            ? `
          <div class="coop-controls">
            <div class="coop-mode-row">
              <button class="coop-mode-btn ${coop.controlMode === 'ai_buddy' ? 'active' : ''}" data-coop-mode="ai_buddy" type="button">🤖 智能搭档 AI</button>
              <button class="coop-mode-btn ${coop.controlMode === 'local_2p' ? 'active' : ''}" data-coop-mode="local_2p" type="button">🎮 同屏双打 2P</button>
            </div>
            <div class="coop-partner-row">
              <label for="hub-coop-partner" style="font-size:10.5px;color:#d6cee3;white-space:nowrap">搭档职业</label>
              <select class="coop-select" id="hub-coop-partner">${partnerOptionsHtml}</select>
            </div>
            <div class="coop-room-row">
              <button class="iron-btn" id="hub-coop-host-btn" type="button" style="padding:3px 7px;font-size:10px">创建房间</button>
              <input class="coop-code-input" id="hub-coop-code-input" maxlength="6" aria-label="6位联机房间码" placeholder="6位房间码" value="${esc(activeRoomCode)}" />
              <button class="iron-btn" id="hub-coop-join-btn" type="button" style="padding:3px 7px;font-size:10px">加入</button>
              ${activeRoomCode ? `<button class="iron-btn" id="hub-coop-copy-btn" type="button" style="padding:3px 7px;font-size:10px" title="${esc(t('hub.copy'))}">${esc(t('hub.copy'))}</button>` : ''}
            </div>
            <div class="coop-hint" id="hub-coop-status">
              ${
                netSnap.lastMessage
                  ? esc(netSnap.lastMessage)
                  : coop.controlMode === 'local_2p'
                    ? 'P2 操作：方向键移动 · 小键盘 1/2/3/0 攻击跳跃闪避 · 或接入第 2 只手柄'
                    : 'AI 搭档自动协同集火与施法，阵亡后 8 秒自动复苏，支援所有副本与铁壁突袭！'
              }
            </div>
          </div>
        `
            : `<div class="coop-hint">一键携带第 2 位英雄出战：支持「智能搭档 AI」或「同屏双打 2P / 手柄2」及联机房间码！</div>`
        }
      </div>
    `;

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
        meta: sk.requiresAwakening
          ? `觉醒 100% 释放 · 冷却 ${sk.cd}s · 全程无敌`
          : `消耗 ${sk.mp} MP · 冷却 ${sk.cd}s`,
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
            aria-pressed="${i === 1 ? 'true' : 'false'}"
            type="button"
          >
            <span class="hok-skill-key-chip hotkey-badge">${ps.idx < 0 ? 'J' : String(ps.idx + 1)}</span>
            <span class="hok-skill-pill-ico">${ps.icon}</span>
            <span class="hok-skill-pill-name">${esc(ps.idx < 0 ? (isEn ? 'Combo' : '普攻连招') : (activeCls.skills[ps.idx]?.shortName ?? ps.title.replace(/[·•\s]/g, '').slice(0, 3)))}</span>
          </button>
        `,
      )
      .join('');

    const initSkill = previewSkills[1] ?? previewSkills[0];
    const activeAspects = CLASS_ASPECTS[activeCls.id] ?? [];
    const aspectsStripHtml =
      activeAspects.length > 0
        ? `<div class="hok-aspect-strip" id="hok-aspect-strip">
          ${activeAspects
            .map(
              (asp, idx) => `
              <button
                class="hok-aspect-pill"
                type="button"
                data-preview-aspect="${idx}"
                data-asp-title="⚒️ ${esc(asp.name)}"
                data-asp-meta="${esc(`${t('boon.aspectTitle')} · ${asp.tag}`)}"
                data-asp-desc="${esc(asp.desc)}"
                aria-pressed="false"
                title="${esc(`${asp.name} (${asp.tag}): ${asp.desc}`)}"
              >
                <span class="hok-aspect-ico">${renderGlyph(asp.icon)}</span>
                <span class="hok-aspect-name">${esc(asp.name)}</span>
                <span class="hok-aspect-tag">${esc(asp.tag)}</span>
              </button>`,
            )
            .join('')}
        </div>`
        : '';

    // Iron Assault 99-Stage Selector (3 Sub-Modes + 10 Sectors + 10-Stage Grid)
    const subModePillsHtml = (['standard', 'hardcore_1life', 'arcade_5stage'] as ContraSubMode[])
      .map((sm) => {
        const def = CONTRA_SUB_MODES[sm];
        const active = sm === selectedAssaultSubMode;
        return `
          <button
            class="assault-submode-btn ${active ? 'active' : ''}"
            data-assault-submode="${sm}"
            title="${esc(def.desc)}"
            type="button"
          >${esc(def.name)} <span>${esc(def.shortBadge)}</span></button>
        `;
      })
      .join('');

    const sectorTabsHtml = CONTRA_SECTORS.map((sec) => {
      const active = sec.sector === selectedAssaultSector;
      const unlocked = assaultUnlocked >= sec.startStage;
      return `
        <button
          class="assault-sector-tab ${active ? 'active' : ''} ${unlocked ? '' : 'is-locked-sector'}"
          data-assault-sector="${sec.sector}"
          title="${esc(`第 ${sec.sector} 战区 · ${sec.name}（${sec.theme} · ${sec.startStage}-${sec.endStage}关）`)}"
          type="button"
        >${sec.startStage}-${sec.endStage}</button>
      `;
    }).join('');

    const assaultStageButtonsHtml = renderAssaultStageButtons(
      selectedAssaultSector,
      assaultUnlocked,
      assaultBestScores,
      selectedAssaultStage,
      isEn,
    );

    const activeAssaultShort =
      activeAssaultStage.stageIndex <= 5 && isEn
        ? t(`contra.stage.${activeAssaultStage.stageIndex}`)
        : activeAssaultStage.shortName;

    const assaultCardHtml = `
      <div class="contra-mode-card" id="hub-contra-card">
        <div class="contra-mode-head">
          <span class="contra-mode-title">⚡ ${isEn ? 'Iron Assault · 99-Stage Blitz' : '铁壁突袭 · 99 关横版推进'}</span>
          <span class="contra-mode-badge">${esc(t('hub.assaultUnlocked', { unlocked: assaultUnlocked, total: CONTRA_STAGE_COUNT }))}</span>
        </div>
        <div class="assault-submode-bar" id="hub-assault-submodes">${subModePillsHtml}</div>
        <div class="assault-sector-tabs" id="hub-assault-sectors">${sectorTabsHtml}</div>
        <div class="contra-mode-desc" id="hub-contra-desc">${esc(`${activeAssaultStage.name} · ${activeAssaultStage.boss.name} · ${activeSubModeDef.desc}`)}</div>
        <div class="contra-stage-grid assault-stage-grid" id="hub-contra-stage-grid">
          ${assaultStageButtonsHtml}
        </div>
        <button
          class="bronze-btn primary contra-start-btn"
          id="hub-contra-start-btn"
          data-contra-launch="${selectedAssaultStage}"
          type="button"
        >
          🚀 ${isEn ? `Deploy S${selectedAssaultStage} · ${esc(activeAssaultShort)}` : `出击第 ${selectedAssaultStage} 关 · ${esc(activeAssaultShort)}（${esc(activeSubModeDef.shortBadge)}）`}
        </button>
      </div>
    `;

    const activeArchLabel =
      (activeCls.archetype ?? 'melee') === 'ranged'
        ? isEn
          ? 'Ranged'
          : '远程'
        : isEn
          ? 'Melee'
          : '近战';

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
                <button class="hub-training-btn" id="hub-training-btn" type="button">${esc(t('training.btn'))}</button>
              </div>
              <div class="hok-passive-line">
                <strong style="color:${activeCls.accent}">${esc(activeCls.passiveName)}：</strong>${esc(activeCls.passiveDesc)}
              </div>
              <div class="hub-mastery-strip" id="hub-mastery-strip" title="${esc(masteryBonusText)}">
                <div class="hub-mastery-top">
                  <span class="hub-mastery-badge">${esc(t('hub.masteryBadge', { level: mastery.level, title: mastery.title }))}</span>
                  <span class="hub-mastery-xp">${esc(mastery.isMax ? t('hub.masteryMax') : t('hub.masteryXp', { cur: mastery.xpIntoLevel, next: mastery.xpForNextLevel }))}</span>
                </div>
                <div class="hub-mastery-track"><div class="hub-mastery-fill" style="width:${mastery.pct}%"></div></div>
                <div class="hub-mastery-bonus">${esc(masteryBonusText)}</div>
              </div>
              <div class="stat-bars hok-stat-grid">
                <div class="stat-bar-row"><span>${esc(t('hub.stat.power'))}</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${activeCls.statsGauge.power}%"></div></div></div>
                <div class="stat-bar-row"><span>${esc(t('hub.stat.speed'))}</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${activeCls.statsGauge.speed}%"></div></div></div>
                <div class="stat-bar-row"><span>${esc(t('hub.stat.range'))}</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${activeCls.statsGauge.range}%"></div></div></div>
                <div class="stat-bar-row"><span>${esc(t('hub.stat.surv'))}</span><div class="stat-bar-track"><div class="stat-bar-fill" style="width:${activeCls.statsGauge.surv}%"></div></div></div>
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
            ${assaultCardHtml}
            <div>
              <div class="hok-sec-label">${esc(isEn ? t('hub.difficulty') : '远征契阶 · 五幕深渊')}</div>
              <div class="diff-grid">${diffBtns}</div>
            </div>

            ${coopPanelHtml}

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

            <div class="daily-toggle-card ${view.isDailySelected ? 'active' : ''}" id="hub-daily-toggle" role="button" tabindex="0" aria-pressed="${view.isDailySelected ? 'true' : 'false'}" title="${esc(dailyMod.name)}：${esc(dailyMod.desc)}">
              <div style="min-width:0">
                <div style="font-size:12px;font-weight:800;color:#e5c8ff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">📅 ${isEn ? 'Daily Run' : '每日挑战'} ${dailyDone ? '✓' : '+35💎'} · ${dailyMod.icon}${esc(dailyMod.name)}</div>
                <div class="daily-modifier-line hok-daily-sub">${esc(dailyMod.desc)}${dailyRewardBits.length ? ` · ${dailyRewardBits.join('、')}` : ''}</div>
              </div>
              <span class="badge-pill" style="flex-shrink:0;border-color:${view.isDailySelected ? '#b46bff' : '#4a415f'}">${esc(view.isDailySelected ? t('covenant.on') : t('covenant.off'))}</span>
            </div>

            <div class="hok-console-row">
              <button class="covenant-link-card ${view.isWeeklySelected ? 'weekly' : ''}" id="hub-covenant-link" type="button">
                ${
                  view.isWeeklySelected
                    ? '🗓️ 每周种子挑战'
                    : `📜 契约 🔥${covEff.heat}${covEff.heat ? ` · +${Math.round((covEff.crystalMult - 1) * 100)}%💎` : ''}`
                }
              </button>
              <button class="covenant-link-card" data-hub-tab="leaderboard" type="button" style="border-color:rgba(255,210,76,0.45);color:#ffe4a6">
                🏆 榜单 & 云存
              </button>
              <div class="hok-power-chip">攻击 ${activeCls.baseAtk + eqBonuses.flatAtk + talentBonuses.atk + mastery.flatAtk} · 生命 ${activeCls.maxHp + eqBonuses.flatHp + talentBonuses.hp + mastery.flatHp} · +${eqBonuses.weaponEnhanceLevel} · 复活${previewRevives} · ${ICON_HP_POT}${previewHpPots}/${ICON_MP_POT}${previewMpPots}</div>
            </div>

            ${bountiesHtml}

            <div>
              <div class="challenge-head-row">
                <span class="hok-sec-label" style="margin:0">挑战模式 · 五幕全明星</span>
                <div class="challenge-diff-toggle" id="hub-challenge-diff-toggle">
                  <button class="challenge-diff-btn ${selectedChallengeDiff === 'standard' ? 'active' : ''}" data-challenge-diff="standard" type="button">标准</button>
                  <button class="challenge-diff-btn ${selectedChallengeDiff === 'master' ? 'active' : ''}" data-challenge-diff="master" type="button">大师 1.6×</button>
                </div>
              </div>
              <div class="challenge-row">${challengeCard('boss_rush')}${challengeCard('time_trial')}</div>
            </div>

            ${trialTowerHtml}
          </div>

          <div class="hok-guide-strip" id="hok-guide-strip">
            ${
              save.stats.runsStarted === 0
                ? '🧭 上手指引：① 左选职业点技能预览 → ② 选难度或铁壁突袭 → ③ 点下方「立即出征」开战'
                : `⏱️ 节奏：单房 ${SESSION_PACING_SUMMARY.roomSeconds} · 单幕 ${SESSION_PACING_SUMMARY.actMinutes} · 满通 ${SESSION_PACING_SUMMARY.fullRunMinutes}`
            }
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
    const reforgeCost = forgeTarget ? getReforgeCost(forgeTarget, save) : null;
    const reforgeCores = save.reforgeCores ?? 0;

    const auraTier = forgeTarget ? getWeaponAuraTier(forgeTarget.enhanceLevel) : 0;
    const auraColor = FORGE_CONFIG.auraColors[auraTier];
    const pityPct = preview ? Math.round((preview.pityCurrent / preview.pityMax) * 100) : 0;

    const outcomeBanner = view.lastForgeOutcome
      ? `<div style="padding:8px 12px;border-radius:6px;font-size:13px;font-weight:700;background:${view.lastForgeOutcome.success ? 'rgba(30,80,50,0.65)' : 'rgba(95,28,38,0.65)'};border:1px solid ${view.lastForgeOutcome.success ? '#52e088' : '#ff425e'};color:#fff;">
          ${view.lastForgeOutcome.success ? `✨ 强化成功！${esc(view.lastForgeOutcome.item.name)} 晋升至 +${view.lastForgeOutcome.newLevel}${view.lastForgeOutcome.usedPity ? '（触发保底必成）' : ''}` : `💥 强化未能突破，装备完好无损！保底充能升至 ${view.lastForgeOutcome.pityAfter}/${FORGE_CONFIG.pityMax}`}
        </div>`
      : '';

    const canPayForge =
      preview !== null &&
      preview.canForge &&
      save.gold >= preview.goldCost &&
      save.abyssCrystals >= preview.crystalCost &&
      save.abyssSouls >= preview.soulCost;

    const canPayReforge =
      reforgeCost !== null &&
      reforgeCost.canReforge &&
      save.gold >= reforgeCost.goldCost &&
      (reforgeCost.useCore
        ? reforgeCores >= reforgeCost.reforgeCoresCost
        : save.abyssCrystals >= reforgeCost.crystalCost);

    const reforgeBtnLabel = !reforgeCost?.canReforge
      ? '✨ 凡铁无词条可重铸'
      : reforgeCost.useCore
        ? `✨ 词条重铸 (1星核 + ${reforgeCost.goldCost}金 · +10%保底)`
        : `✨ 词条重铸 (${reforgeCost.crystalCost}💎 + ${reforgeCost.goldCost}金)`;

    const targetAffixesHtml =
      forgeTarget && forgeTarget.affixes.length > 0
        ? `<div class="forge-affix-list">
            ${forgeTarget.affixes
              .map(
                (a) =>
                  `<span class="forge-affix-pill">${esc(a.label)} +${a.isPercent ? `${Math.round(a.value * 100)}%` : a.value}</span>`,
              )
              .join('')}
          </div>`
        : `<div style="font-size:11px;color:var(--text-muted);margin-top:6px">无随机词条（精良及以上装备可重铸词条）</div>`;

    const invRows = save.inventory
      .map((item) => {
        const isEquipped = Object.values(save.equipped).includes(item.uid);
        const isSelected = forgeTarget?.uid === item.uid;
        const rMeta = RARITY_META[item.rarity];
        const souls = getSalvageSoulsValue(item);
        const itemReforge = getReforgeCost(item, save);
        const itemCanReforge =
          itemReforge.canReforge &&
          save.gold >= itemReforge.goldCost &&
          (itemReforge.useCore
            ? reforgeCores >= itemReforge.reforgeCoresCost
            : save.abyssCrystals >= itemReforge.crystalCost);
        return `
          <div class="equip-item-card ${isSelected ? 'selected' : ''}" style="border-color:${isSelected ? '#ffd35c' : rMeta.color}">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span style="font-size:13px;font-weight:800;color:${rMeta.color}">+${item.enhanceLevel} ${esc(item.name)}</span>
              <span class="badge-pill" style="font-size:10px">${esc(getSlotLabel(item.slot))} · ${rMeta.name}</span>
            </div>
            <div style="font-size:11px;color:var(--text-secondary)">ATK ${item.baseAtk} · HP ${item.baseHp} ${isEquipped ? '· [已穿戴]' : ''}</div>
            <div style="display:flex;gap:5px;margin-top:4px;flex-wrap:wrap;">
              <button class="iron-btn" data-forge-select="${item.uid}" style="flex:1;font-size:11px;padding:4px 6px" type="button">放入强化炉</button>
              ${itemReforge.canReforge ? `<button class="iron-btn reforge-btn" data-reforge-uid="${item.uid}" ${itemCanReforge ? '' : 'disabled'} style="font-size:11px;padding:4px 7px" type="button" title="${itemReforge.useCore ? `消耗 1 重铸星核 + ${itemReforge.goldCost} 金币` : `消耗 ${itemReforge.crystalCost} 结晶 + ${itemReforge.goldCost} 金币`}">✨重铸</button>` : ''}
              <button class="iron-btn" data-salvage-uid="${item.uid}" ${isEquipped ? 'disabled' : ''} style="font-size:11px;padding:4px 6px;color:#8ce9ff" type="button">分解(+${souls}魂)</button>
            </div>
          </div>
        `;
      })
      .join('');

    bodyHtml = `
      <div class="hub-group-wrap">
        ${renderSubNav(
          [
            { id: 'forge', label: t('hub.sub.forge') },
            { id: 'armory', label: `${t('hub.sub.armory')} (${save.inventory.length})` },
          ],
          true,
        )}
        <div class="split-panel">
        <div class="gothic-panel panel-scroll" style="display:flex;flex-direction:column;justify-content:flex-start;gap:12px;">
          ${
            forgeTarget && preview
              ? `
            <div style="display:flex;flex-direction:column;gap:12px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <div style="font-size:18px;font-weight:900;color:#ffe6aa;font-family:var(--font-display)">🔨 破晓铁匠强化炉</div>
                <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                  <span class="res-chip" style="border-color:#c084fc;color:#ebd4ff" title="词条重铸星核：来自铁壁突袭里程碑、试炼塔、无尽双王与大师挑战">✨ 重铸星核: ${reforgeCores}</span>
                  <span class="badge-pill" style="border-color:${auraTier > 0 ? auraColor : '#4a415f'};color:${auraTier > 0 ? auraColor : '#b5adc4'}">
                    ${auraTier === 12 ? '赤渊红芒 +12' : auraTier === 10 ? '璀璨金光 +10' : auraTier === 7 ? '苍穹蓝光 +7' : '未激活光效 (+7解锁)'}
                  </span>
                </div>
              </div>

              ${outcomeBanner}

              <div class="equip-item-card" style="border-color:${RARITY_META[forgeTarget.rarity].color};padding:14px;">
                <div style="font-size:17px;font-weight:900;color:${RARITY_META[forgeTarget.rarity].color}">
                  +${forgeTarget.enhanceLevel} ${esc(forgeTarget.name)}
                </div>
                <div style="font-size:12px;color:var(--text-secondary);margin-top:4px">${esc(forgeTarget.desc ?? '')}</div>
                ${targetAffixesHtml}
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

              <div style="display:flex;gap:8px;flex-wrap:wrap;font-size:12.5px;">
                <span class="res-chip">强化金币: ${ICON_GOLD} ${preview.goldCost}</span>
                <span class="res-chip">强化结晶: ${ICON_CRYSTAL} ${preview.crystalCost}</span>
                <span class="res-chip">强化灵魂: ${ICON_SOUL} ${preview.soulCost}</span>
              </div>
            </div>

            <div class="forge-action-row">
              <button class="bronze-btn primary" id="hub-forge-btn" data-forge-uid="${forgeTarget.uid}" ${canPayForge ? '' : 'disabled'} style="flex:1;padding:12px 10px;font-size:14px" type="button">
                ${preview.canForge ? `🔨 锤炼强化至 +${preview.nextLevel}` : '已达 +12 强化巅峰'}
              </button>
              <button class="bronze-btn violet reforge-btn" id="hub-reforge-btn" data-reforge-uid="${forgeTarget.uid}" ${canPayReforge ? '' : 'disabled'} style="flex:1;padding:12px 10px;font-size:12.5px" type="button">
                ${esc(reforgeBtnLabel)}
              </button>
            </div>
          `
              : '<div>背包暂无可强化装备</div>'
          }
        </div>

        <div class="gothic-panel panel-scroll">
          <div style="font-size:14px;font-weight:800;color:var(--gold);margin-bottom:10px;">选择装备强化、词条重铸或分解 (${save.inventory.length})</div>
          <div class="inventory-grid">${invRows}</div>
        </div>
        </div>
      </div>
    `;
  } else if (view.activeTab === 'armory') {
    const slots: EquipSlot[] = ['weapon', 'armor', 'accessory'];
    const reforgeCores = save.reforgeCores ?? 0;
    const equippedHtml = slots
      .map((slot) => {
        const uid = save.equipped[slot];
        const item = save.inventory.find((it) => it.uid === uid);
        if (!item) {
          return `<div class="equip-item-card"><span style="color:var(--text-muted)">${esc(getSlotLabel(slot))}：${esc(t('settings.saves.empty'))}</span></div>`;
        }
        const rMeta = RARITY_META[item.rarity];
        const affixesText = item.affixes
          .map((a) => `${a.label} +${a.isPercent ? `${Math.round(a.value * 100)}%` : a.value}`)
          .join(' · ');
        return `
          <div class="equip-item-card" style="border-color:${rMeta.color}">
            <div style="display:flex;justify-content:space-between;">
              <strong style="color:${rMeta.color}">[${esc(getSlotLabel(slot))}] +${item.enhanceLevel} ${esc(item.name)}</strong>
              ${item.setId ? `<span class="badge-pill" style="border-color:${SET_META[item.setId].color};color:${SET_META[item.setId].color}">${SET_META[item.setId].name}</span>` : ''}
            </div>
            <div style="font-size:11px;color:#d6cee3">${affixesText || '基础词条'}</div>
          </div>
        `;
      })
      .join('');

    const setsHtml = ALL_SET_IDS.map((sid) => {
      const count = eqBonuses.activeSets[sid] ?? 0;
      const sDef = SET_BONUSES[sid];
      if (!sDef) return '';
      return `
        <div class="equip-item-card" style="border-color:${count >= 2 ? sDef.tagColor : '#3c344f'}">
          <div style="display:flex;justify-content:space-between;font-weight:800;font-size:13px;color:${sDef.tagColor}">
            <span>${esc(sDef.name)}</span><span>${count}/3 件</span>
          </div>
          <div style="font-size:11px;color:${count >= 2 ? '#8effb5' : 'var(--text-muted)'}">[2件] ${esc(sDef.twoPieceDesc)}</div>
          <div style="font-size:11px;color:${count >= 3 ? '#ffd35c' : 'var(--text-muted)'}">[3件] ${esc(sDef.threePieceDesc)}</div>
        </div>
      `;
    }).join('');

    const invGrid = save.inventory
      .map((item) => {
        const isEquipped = save.equipped[item.slot] === item.uid;
        const usable = isItemUsableByClass(item, save.selectedClass);
        const restrictName = item.classRestriction ? CLASSES[item.classRestriction].name : '';
        const rMeta = RARITY_META[item.rarity];
        const itemReforge = getReforgeCost(item, save);
        const canReforge =
          itemReforge.canReforge &&
          save.gold >= itemReforge.goldCost &&
          (itemReforge.useCore
            ? reforgeCores >= itemReforge.reforgeCoresCost
            : save.abyssCrystals >= itemReforge.crystalCost);
        const affixesText = item.affixes
          .map((a) => `${a.label}+${a.isPercent ? `${Math.round(a.value * 100)}%` : a.value}`)
          .join(' / ');
        return `
          <div class="equip-item-card" style="border-color:${isEquipped ? '#ffd35c' : rMeta.color}">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span style="font-size:13px;font-weight:800;color:${rMeta.color}">+${item.enhanceLevel} ${esc(item.name)}</span>
              <span class="badge-pill" style="font-size:10px">${esc(getSlotLabel(item.slot))}</span>
            </div>
            <div style="font-size:11px;color:#cfc7de">ATK+${item.baseAtk} HP+${item.baseHp} ${item.setId ? `· ${SET_META[item.setId].name}` : ''}${restrictName ? ` · <span style="color:${usable ? '#8effb5' : '#ff8ea0'}">${esc(restrictName)}专用</span>` : ''}</div>
            <div style="font-size:11px;color:var(--text-secondary);min-height:16px">${affixesText || esc(item.desc)}</div>
            <div style="display:flex;gap:5px;margin-top:4px;flex-wrap:wrap;">
              <button class="bronze-btn ${isEquipped ? '' : 'primary'}" data-equip-uid="${item.uid}" ${isEquipped || !usable ? 'disabled' : ''} style="flex:1;padding:4px 8px;font-size:11px" type="button">
                ${isEquipped ? (usable ? '已穿戴' : '已穿戴（职业不符）') : usable ? '穿戴' : '职业不符'}
              </button>
              ${itemReforge.canReforge ? `<button class="iron-btn reforge-btn" data-reforge-uid="${item.uid}" ${canReforge ? '' : 'disabled'} style="padding:4px 7px;font-size:11px" type="button">✨重铸</button>` : ''}
              <button class="iron-btn" data-salvage-uid="${item.uid}" ${isEquipped ? 'disabled' : ''} style="padding:4px 7px;font-size:11px;color:#8ce9ff" type="button">
                分解(+${getSalvageSoulsValue(item)}魂)
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    bodyHtml = `
      <div class="hub-group-wrap">
        ${renderSubNav(
          [
            { id: 'forge', label: t('hub.sub.forge') },
            { id: 'armory', label: `${t('hub.sub.armory')} (${save.inventory.length})` },
          ],
          true,
        )}
        <div class="split-panel">
        <div class="gothic-panel panel-scroll" style="display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div style="font-size:15px;font-weight:900;color:#ffe6aa">当前穿戴装备</div>
            <span class="res-chip" style="border-color:#c084fc;color:#ebd4ff">✨ 星核 ${reforgeCores}</span>
          </div>
          ${equippedHtml}
          <div style="font-size:14px;font-weight:900;color:#ffe6aa;margin-top:6px">七大史诗套装共鸣 (2/3 件激活)</div>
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
        ${renderChronicleSubNav(true)}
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
        ${renderChronicleSubNav()}
        ${renderCodexTab(save, view.codexCategory)}
      </div>
    `;
  } else if (view.activeTab === 'leaderboard') {
    const profileName = save.onlineProfileName?.trim() || '破晓旅人';
    const boardTabsHtml = ONLINE_BOARD_IDS.map((bid) => {
      const lbl = ONLINE_BOARD_LABELS[bid];
      return `<button class="lb-board-tab ${selectedLeaderboardBoard === bid ? 'active' : ''}" data-lb-board="${bid}" type="button">${esc(isEn ? lbl.en : lbl.zh)}</button>`;
    }).join('');

    bodyHtml = `
      <div class="hub-group-wrap">
        ${renderChronicleSubNav(true)}
        ${renderCareerRecordsCard(save)}
        <div class="split-panel leaderboard-panel">
          <div class="gothic-panel panel-scroll" style="display:flex;flex-direction:column;gap:10px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <div style="font-size:16px;font-weight:900;color:#ffe6aa;font-family:var(--font-display)">🏆 全服赛季排行榜</div>
              <span class="badge-pill" id="hub-lb-mode-badge" style="font-size:10px;border-color:#5ec8ff;color:#bfe9ff">赛季榜单</span>
            </div>
            <div class="lb-profile-bar">
              <label for="hub-profile-name-input" style="font-size:11.5px;color:#d6cee3;white-space:nowrap">上榜昵称</label>
              <input class="code-input" id="hub-profile-name-input" maxlength="16" value="${esc(profileName)}" placeholder="输入 1~16 字昵称" style="flex:1;min-width:120px;padding:5px 8px;font-size:12px" />
              <button class="bronze-btn primary" id="hub-profile-name-save" type="button" style="padding:5px 12px;font-size:11.5px">保存昵称</button>
            </div>
            <div class="lb-board-tabs" id="hub-lb-board-tabs" role="tablist">${boardTabsHtml}</div>
            <div class="lb-table" id="hub-lb-rows">
              <div style="font-size:12px;color:var(--text-secondary);padding:12px;text-align:center">正在加载赛季排行榜…</div>
            </div>
          </div>

          <div class="gothic-panel panel-scroll cloud-sync-box" style="display:flex;flex-direction:column;gap:12px;">
            <div style="font-size:16px;font-weight:900;color:#ffe6aa;font-family:var(--font-display)">☁️ 云存档同步 & 跨设备迁移</div>
            <div style="font-size:12px;color:var(--text-secondary);line-height:1.5">
              生成带 FNV-1a 防篡改校验的 <code>ACCLOUD3</code> 云端存档码，可在桌面端、网页端与移动端之间无损同步全部角色、99 关铁壁突袭进度、50 层试炼塔记录与外观收藏。
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="bronze-btn primary" id="hub-cloud-export-btn" type="button" style="flex:1;padding:8px 12px;font-size:12.5px">☁️ 生成并复制云存档码</button>
            </div>
            <textarea class="cloud-code-area" id="hub-cloud-code-out" readonly rows="3" aria-label="云存档导出码" placeholder="点击上方按钮生成您的云存档快照码…"></textarea>
            <div style="font-size:11.5px;color:#9ef7c2;min-height:16px" id="hub-cloud-export-msg"></div>

            <div style="border-top:1px solid rgba(255,255,255,0.08);padding-top:10px;display:flex;flex-direction:column;gap:8px;">
              <div style="font-size:13px;font-weight:800;color:#ffe6aa">📥 导入云存档码恢复进度</div>
              <textarea class="cloud-code-area" id="hub-cloud-code-in" rows="3" aria-label="粘贴云存档导入码" placeholder="粘贴以 ACCLOUD3: 开头的云存档同步码…"></textarea>
              <button class="bronze-btn violet" id="hub-cloud-import-btn" type="button" style="padding:8px 12px;font-size:12.5px">导入并覆盖当前存档</button>
              <div style="font-size:11.5px;color:#ffd88a;min-height:16px" id="hub-cloud-import-msg"></div>
            </div>
          </div>
        </div>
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
        ${renderChronicleSubNav(true)}
        <div class="gothic-panel panel-scroll" style="flex:1;display:flex;flex-direction:column;gap:12px;">
          ${renderCareerRecordsCard(save)}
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
        <div class="hub-nav" role="tablist">${tabsHtml}</div>
        <div class="hub-resources">
          <span class="res-chip" title="金币">${ICON_GOLD} ${save.gold}</span>
          <span class="res-chip" title="深渊结晶">${ICON_CRYSTAL} ${save.abyssCrystals}</span>
          <span class="res-chip" title="深渊之魂">${ICON_SOUL} ${save.abyssSouls}</span>
          <span class="res-chip" title="深渊残片：升级营地设施">${ICON_SHARD} ${save.abyssShards}</span>
          <div class="hub-header-actions">
            <button class="audio-toggle-btn ${save.audioMode === 'synth' ? 'is-synth' : ''}" id="hub-audio-btn" type="button">
              ${esc(save.audioMode === 'flow' ? t('title.audioFlow') : t('title.audioSynth'))}
            </button>
            <button class="iron-btn" id="hub-settings-btn" type="button" aria-label="${esc(t('title.settings'))}" title="${esc(t('title.settings'))}">⚙️</button>
            <button class="iron-btn" id="hub-title-btn" type="button">${esc(isEn ? t('hub.backToTitle') : '标题')}</button>
          </div>
        </div>
      </div>
      <div class="hub-body">${bodyHtml}</div>
    </div>
  `;

  // Wire primary navigation & header (with roving ArrowLeft/ArrowRight tablist keyboard support)
  container.querySelectorAll<HTMLButtonElement>('[data-hub-tab]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      const tab = btn.dataset.hubTab as HubTabId;
      if (tab) {
        if (ev.detail === 0) pendingTabFocusId = tab;
        handlers.onSelectTab(tab);
      }
    });
  });
  container.querySelectorAll<HTMLElement>('[role="tablist"]').forEach((tl) => {
    wireTablistKeys(tl);
  });
  if (pendingTabFocusId) {
    const focusTarget = container.querySelector<HTMLButtonElement>(
      `[data-hub-tab="${pendingTabFocusId}"]`,
    );
    pendingTabFocusId = null;
    if (focusTarget) {
      try {
        focusTarget.focus({ preventScroll: true });
      } catch {
        focusTarget.focus();
      }
    }
  }

  container.querySelector('#hub-audio-btn')?.addEventListener('click', handlers.onToggleAudio);
  container.querySelector('#hub-title-btn')?.addEventListener('click', handlers.onBackToTitle);
  container.querySelector('#hub-settings-btn')?.addEventListener('click', handlers.onOpenSettings);
  if (view.activeTab === 'store') wireStoreTab(container, view.store, handlers.store);
  if (view.activeTab === 'battlepass' && handlers.battlePass) {
    wireBattlePassPanel(container, handlers.battlePass);
  }
  wireAbyssTabs(container, handlers.abyss);
  container.querySelector('#hub-covenant-link')?.addEventListener('click', () => handlers.onSelectTab('covenant'));
  container.querySelector('#hub-training-btn')?.addEventListener('click', () => {
    handlers.onStartTraining?.(save.selectedClass);
  });

  // Hero Roster selection & filters (mouse + keyboard Enter/Space)
  container.querySelectorAll<HTMLElement>('[data-class-id]').forEach((el) => {
    const pick = () => {
      const cid = el.dataset.classId as ClassId;
      if (cid) handlers.onSelectClass(cid);
    };
    el.addEventListener('click', pick);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pick();
      }
    });
  });

  const filterBtns = container.querySelectorAll<HTMLButtonElement>('[data-roster-filter]');
  const rosterTiles = container.querySelectorAll<HTMLElement>('#hero-roster-grid [data-class-id]');
  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const f = (btn.dataset.rosterFilter ?? 'all') as RosterFilter;
      activeRosterFilter = f;
      filterBtns.forEach((b) => {
        const isOn = b === btn;
        b.classList.toggle('active', isOn);
        b.setAttribute('aria-selected', isOn ? 'true' : 'false');
      });
      rosterTiles.forEach((tile) => {
        const arch = tile.dataset.archetype ?? 'melee';
        tile.style.display = f === 'all' || arch === f ? '' : 'none';
      });
    });
  });

  // Iron Assault 99-stage selector (Sub-Modes + 10 Sectors + 10-Stage Grid + Launch)
  const assaultUnlocked = Math.max(
    1,
    Math.min(CONTRA_STAGE_COUNT, save.records.contraUnlockedStage ?? 1),
  );
  const assaultBestScores = save.records.contraBestScores ?? {};
  const assaultStageGrid = container.querySelector<HTMLElement>('#hub-contra-stage-grid');
  const assaultLaunchBtn = container.querySelector<HTMLButtonElement>('#hub-contra-start-btn');
  const assaultDescEl = container.querySelector<HTMLElement>('#hub-contra-desc');

  const updateAssaultLaunchCopy = () => {
    const st = getContraStage(selectedAssaultStage);
    const smDef = getContraSubModeDef(selectedAssaultSubMode);
    const stName =
      st.stageIndex <= 5 && isEn ? t(`contra.stage.${st.stageIndex}`) : st.shortName;
    if (assaultDescEl) {
      assaultDescEl.textContent = `${st.name} · ${st.boss.name} · ${smDef.desc}`;
    }
    if (assaultLaunchBtn) {
      assaultLaunchBtn.dataset.contraLaunch = String(st.stageIndex);
      assaultLaunchBtn.textContent = isEn
        ? `🚀 Deploy S${st.stageIndex} · ${stName}`
        : `🚀 出击第 ${st.stageIndex} 关 · ${stName}（${smDef.shortBadge}）`;
    }
  };

  const bindAssaultStageButtons = () => {
    const btns = container.querySelectorAll<HTMLButtonElement>('[data-contra-stage]');
    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.contraStage ?? 1);
        if (!Number.isFinite(idx) || idx < 1 || btn.disabled) return;
        selectedAssaultStage = idx;
        btns.forEach((b) => b.classList.toggle('is-selected', b === btn));
        updateAssaultLaunchCopy();
      });
    });
  };
  bindAssaultStageButtons();

  const subModeBtns = container.querySelectorAll<HTMLButtonElement>('[data-assault-submode]');
  subModeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const sm = btn.dataset.assaultSubmode as ContraSubMode;
      if (!sm || !CONTRA_SUB_MODES[sm]) return;
      selectedAssaultSubMode = sm;
      subModeBtns.forEach((b) => b.classList.toggle('active', b === btn));
      updateAssaultLaunchCopy();
    });
  });

  const sectorBtns = container.querySelectorAll<HTMLButtonElement>('[data-assault-sector]');
  sectorBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const sec = Number(btn.dataset.assaultSector ?? 1);
      if (!Number.isFinite(sec) || sec < 1 || sec > CONTRA_SECTORS.length) return;
      selectedAssaultSector = sec;
      sectorBtns.forEach((b) => b.classList.toggle('active', b === btn));
      if (assaultStageGrid) {
        assaultStageGrid.innerHTML = renderAssaultStageButtons(
          selectedAssaultSector,
          assaultUnlocked,
          assaultBestScores,
          selectedAssaultStage,
          isEn,
        );
        bindAssaultStageButtons();
      }
    });
  });

  assaultLaunchBtn?.addEventListener('click', () => {
    const idx = Number(assaultLaunchBtn.dataset.contraLaunch ?? selectedAssaultStage);
    handlers.onStartContraStage?.(
      Number.isFinite(idx) && idx >= 1 ? idx : 1,
      selectedAssaultSubMode,
    );
  });

  // Challenge Difficulty toggle & Launch
  const chalDiffBtns = container.querySelectorAll<HTMLButtonElement>('[data-challenge-diff]');
  chalDiffBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const diff = btn.dataset.challengeDiff as ChallengeDifficulty;
      if (diff !== 'standard' && diff !== 'master') return;
      if (selectedChallengeDiff === diff) return;
      selectedChallengeDiff = diff;
      mountHubScreen(container, view, handlers);
    });
  });

  container.querySelectorAll<HTMLElement>('[data-challenge]').forEach((el) => {
    el.addEventListener('click', () =>
      handlers.onStartChallenge(el.dataset.challenge as ChallengeKind, selectedChallengeDiff),
    );
  });

  // Hero Trial Tower floor select & launch
  const trialFloorBtns = container.querySelectorAll<HTMLButtonElement>('[data-trial-floor]');
  const trialStartBtn = container.querySelector<HTMLButtonElement>('#hub-trial-start-btn');
  const trialTitleEl = container.querySelector<HTMLElement>('#hub-trial-title');
  const trialObjEl = container.querySelector<HTMLElement>('#hub-trial-obj');
  const trialRewardEl = container.querySelector<HTMLElement>('#hub-trial-reward');
  trialFloorBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const fl = Number(btn.dataset.trialFloor ?? 1);
      if (!Number.isFinite(fl) || fl < 1 || btn.disabled) return;
      selectedTrialFloorByClass[save.selectedClass] = fl;
      trialFloorBtns.forEach((b) => b.classList.toggle('is-selected', b === btn));
      const spec = getHeroTrialFloorsForClass(save.selectedClass)[fl - 1];
      if (trialTitleEl && spec) trialTitleEl.textContent = spec.title;
      if (trialObjEl && spec) trialObjEl.textContent = spec.objectiveDesc;
      if (trialRewardEl && btn.dataset.trialReward) {
        trialRewardEl.textContent = `首通：${btn.dataset.trialReward}`;
      }
      if (trialStartBtn && spec) {
        trialStartBtn.dataset.trialLaunch = String(fl);
        trialStartBtn.textContent = `🗼 挑战第 ${fl} 层 · ${spec.subtitle}`;
      }
    });
  });
  trialStartBtn?.addEventListener('click', () => {
    const fl = Number(
      trialStartBtn.dataset.trialLaunch ?? selectedTrialFloorByClass[save.selectedClass] ?? 1,
    );
    handlers.onStartHeroTrial?.(
      save.selectedClass,
      Number.isFinite(fl) && fl >= 1 ? fl : 1,
    );
  });

  // 2P Co-op controls
  const emitCoop = (patch: Partial<CoopModeConfig>) => {
    const next: CoopModeConfig = {
      ...resolveDefaultCoopConfig(save),
      ...patch,
    };
    handlers.onUpdateCoopConfig?.(next);
  };
  container.querySelector('#hub-coop-toggle')?.addEventListener('click', () => {
    const cur = resolveDefaultCoopConfig(save);
    emitCoop({ enabled: !cur.enabled });
  });
  container.querySelectorAll<HTMLButtonElement>('[data-coop-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.dataset.coopMode;
      if (m === 'ai_buddy' || m === 'local_2p') {
        emitCoop({ enabled: true, controlMode: m });
      }
    });
  });
  container.querySelector<HTMLSelectElement>('#hub-coop-partner')?.addEventListener('change', (e) => {
    const cid = (e.currentTarget as HTMLSelectElement).value as ClassId;
    if (CLASSES[cid]) emitCoop({ enabled: true, partnerClassId: cid });
  });
  container.querySelector('#hub-coop-host-btn')?.addEventListener('click', () => {
    const cur = resolveDefaultCoopConfig(save);
    const snap = coopNetwork.hostRoom({
      hostClassId: save.selectedClass,
      partnerClassId: cur.partnerClassId,
      controlMode: cur.controlMode,
    });
    const codeInput = container.querySelector<HTMLInputElement>('#hub-coop-code-input');
    const statusEl = container.querySelector<HTMLElement>('#hub-coop-status');
    if (codeInput && snap.roomCode) codeInput.value = snap.roomCode;
    if (statusEl && snap.lastMessage) statusEl.textContent = snap.lastMessage;
    emitCoop({ enabled: true, roomCode: snap.roomCode });
  });
  container.querySelector('#hub-coop-join-btn')?.addEventListener('click', () => {
    const cur = resolveDefaultCoopConfig(save);
    const codeInput = container.querySelector<HTMLInputElement>('#hub-coop-code-input');
    const statusEl = container.querySelector<HTMLElement>('#hub-coop-status');
    const raw = normalizeCoopRoomCode(codeInput?.value ?? '');
    const res = coopNetwork.joinRoom(raw, {
      partnerClassId: cur.partnerClassId,
      controlMode: cur.controlMode,
    });
    if (statusEl) {
      statusEl.textContent = res.ok ? res.snapshot.lastMessage : (res.error ?? '房间码无效');
    }
    if (res.ok) {
      emitCoop({ enabled: true, roomCode: res.snapshot.roomCode });
    }
  });
  const coopCopyBtn = container.querySelector<HTMLButtonElement>('#hub-coop-copy-btn');
  coopCopyBtn?.addEventListener('click', () => {
    const codeInput = container.querySelector<HTMLInputElement>('#hub-coop-code-input');
    const statusEl = container.querySelector<HTMLElement>('#hub-coop-status');
    const val = codeInput?.value?.trim();
    if (!val) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(val).catch(() => {});
    }
    coopCopyBtn.textContent = t('hub.copied');
    window.setTimeout(() => {
      if (coopCopyBtn.isConnected) coopCopyBtn.textContent = t('hub.copy');
    }, 1600);
    if (statusEl) {
      statusEl.textContent = isEn ? `Room code copied: ${val}` : `已复制 6 位房间码：${val}`;
    }
  });

  // Difficulty, Daily, Start Run
  container.querySelectorAll<HTMLButtonElement>('[data-diff-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const did = btn.dataset.diffId as DifficultyId;
      if (did) handlers.onSelectDifficulty(did);
    });
  });

  const dailyToggle = container.querySelector<HTMLElement>('#hub-daily-toggle');
  dailyToggle?.addEventListener('click', handlers.onToggleDaily);
  dailyToggle?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handlers.onToggleDaily();
    }
  });
  container.querySelector('#hub-start-run-btn')?.addEventListener('click', handlers.onStartRun);

  // Skill & Weapon Core Aspect preview pills
  const skillPills = container.querySelectorAll<HTMLButtonElement>('[data-preview-skill]');
  const aspectPills = container.querySelectorAll<HTMLButtonElement>('[data-preview-aspect]');
  const titleEl = container.querySelector<HTMLElement>('#hok-skill-title');
  const metaEl = container.querySelector<HTMLElement>('#hok-skill-meta');
  const descEl = container.querySelector<HTMLElement>('#hok-skill-desc');
  const portraitBox = container.querySelector<HTMLElement>('#hok-showcase-portrait');
  const fxEl = container.querySelector<HTMLElement>('#hok-showcase-fx');
  const triggerPreviewPulse = () => {
    if (portraitBox && fxEl) {
      portraitBox.classList.remove('is-striking');
      fxEl.classList.remove('is-flashing');
      void portraitBox.offsetWidth;
      portraitBox.classList.add('is-striking');
      fxEl.classList.add('is-flashing');
    }
  };
  skillPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      skillPills.forEach((p) => {
        p.classList.remove('active');
        p.setAttribute('aria-pressed', 'false');
      });
      aspectPills.forEach((p) => {
        p.classList.remove('active');
        p.setAttribute('aria-pressed', 'false');
      });
      pill.classList.add('active');
      pill.setAttribute('aria-pressed', 'true');
      if (titleEl) titleEl.textContent = pill.dataset.psTitle ?? '';
      if (metaEl) metaEl.textContent = pill.dataset.psMeta ?? '';
      if (descEl) descEl.textContent = pill.dataset.psDesc ?? '';
      triggerPreviewPulse();
    });
  });
  aspectPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      skillPills.forEach((p) => {
        p.classList.remove('active');
        p.setAttribute('aria-pressed', 'false');
      });
      aspectPills.forEach((p) => {
        p.classList.remove('active');
        p.setAttribute('aria-pressed', 'false');
      });
      pill.classList.add('active');
      pill.setAttribute('aria-pressed', 'true');
      if (titleEl) titleEl.textContent = pill.dataset.aspTitle ?? '';
      if (metaEl) metaEl.textContent = pill.dataset.aspMeta ?? '';
      if (descEl) descEl.textContent = pill.dataset.aspDesc ?? '';
      triggerPreviewPulse();
    });
  });

  // Forge, Affix Reforge, Equip, Salvage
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

  container.querySelectorAll<HTMLButtonElement>('[data-reforge-uid]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const uid = btn.dataset.reforgeUid;
      if (uid) handlers.onReforgeItem?.(uid);
    });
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

  // Talents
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

  // Achievements & Bounties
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

  // Online Leaderboard & Cloud Save wiring
  if (view.activeTab === 'leaderboard') {
    const rowsEl = container.querySelector<HTMLElement>('#hub-lb-rows');
    const modeBadgeEl = container.querySelector<HTMLElement>('#hub-lb-mode-badge');
    const loadBoard = (board: OnlineBoardId) => {
      const mySeq = ++leaderboardLoadSeq;
      if (rowsEl) {
        rowsEl.innerHTML =
          '<div style="font-size:12px;color:var(--text-secondary);padding:12px;text-align:center">正在读取榜单数据…</div>';
      }
      void getLeaderboard(board, 15).then((res) => {
        if (mySeq !== leaderboardLoadSeq || !rowsEl) return;
        if (modeBadgeEl) {
          modeBadgeEl.textContent =
            res.mode === 'live' ? '🌐 全服实时榜' : '🏆 赛季本地混合榜';
        }
        rowsEl.innerHTML = res.entries
          .map((entry, i) => {
            const rank = entry.rank ?? i + 1;
            const rankBadge =
              rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `#${rank}`;
            const clsName = CLASSES[entry.classId]?.name ?? entry.classId;
            return `
              <div class="lb-row ${entry.isSelf ? 'is-self' : ''}">
                <span class="lb-rank">${rankBadge}</span>
                <span class="lb-name">${esc(entry.playerName)}${entry.isSelf ? ' <em class="lb-self-tag">你</em>' : ''}</span>
                <span class="lb-class">${esc(clsName)}</span>
                <span class="lb-detail">${esc(entry.detail ?? entry.date)}</span>
                <span class="lb-metric">${esc(entry.metricLabel)}</span>
              </div>
            `;
          })
          .join('');
      });
    };
    loadBoard(selectedLeaderboardBoard);

    const lbTabs = container.querySelectorAll<HTMLButtonElement>('[data-lb-board]');
    lbTabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        const bid = btn.dataset.lbBoard as OnlineBoardId;
        if (!bid) return;
        selectedLeaderboardBoard = bid;
        lbTabs.forEach((b) => b.classList.toggle('active', b === btn));
        loadBoard(bid);
      });
    });

    const nameInput = container.querySelector<HTMLInputElement>('#hub-profile-name-input');
    const saveName = () => {
      const raw = nameInput?.value.trim();
      if (raw) handlers.onUpdateProfileName?.(raw);
    };
    container.querySelector('#hub-profile-name-save')?.addEventListener('click', saveName);
    nameInput?.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') saveName();
    });

    const exportOut = container.querySelector<HTMLTextAreaElement>('#hub-cloud-code-out');
    const exportMsg = container.querySelector<HTMLElement>('#hub-cloud-export-msg');
    const cloudExportBtn = container.querySelector<HTMLButtonElement>('#hub-cloud-export-btn');
    cloudExportBtn?.addEventListener('click', () => {
      const code = encodeCloudSaveSnapshot(save);
      if (exportOut) exportOut.value = code;
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(code).catch(() => {});
      }
      const origLabel = cloudExportBtn.dataset.origLabel ?? cloudExportBtn.textContent ?? '';
      cloudExportBtn.dataset.origLabel = origLabel;
      cloudExportBtn.textContent = `☁️ ${t('hub.copied')}`;
      window.setTimeout(() => {
        if (cloudExportBtn.isConnected) cloudExportBtn.textContent = origLabel;
      }, 1800);
      if (exportMsg) {
        exportMsg.textContent = isEn
          ? 'Checksummed cloud snapshot generated & copied!'
          : '已生成校验云快照并复制到剪贴板！';
      }
      void syncCloudSave(save).then((res) => {
        if (exportMsg) exportMsg.textContent = res.message;
      });
    });

    const importIn = container.querySelector<HTMLTextAreaElement>('#hub-cloud-code-in');
    const importMsg = container.querySelector<HTMLElement>('#hub-cloud-import-msg');
    importIn?.addEventListener('keydown', (e) => e.stopPropagation());
    container.querySelector('#hub-cloud-import-btn')?.addEventListener('click', () => {
      const code = importIn?.value.trim() ?? '';
      if (!code) {
        if (importMsg) importMsg.textContent = '请先粘贴 ACCLOUD3: 开头的云存档同步码';
        return;
      }
      if (importMsg) importMsg.textContent = '正在校验并导入云存档…';
      handlers.onImportCloudSave?.(code);
    });
  }
}
