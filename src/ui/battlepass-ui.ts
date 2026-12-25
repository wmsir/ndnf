/**
 * Sleek dark-gold Season 1 Battle Pass panel ("第一赛季 · 破晓远征").
 * Self-contained responsive layout works cleanly on 1280x720 desktop, 844x390 landscape,
 * and 390x844 mobile portrait with zero horizontal overflow and zero CSS !important overrides.
 */
import type { SaveData } from '../types.ts';
import {
  BATTLEPASS_SEASON_SUBTITLE,
  BATTLEPASS_TIERS,
  countClaimableBattlePassRewards,
  getBattlePassLevelInfo,
  type BattlePassRewardDef,
  type BattlePassState,
  type BattlePassTrack,
} from '../systems/battlepass.ts';
import { getChannelPolicy, type DistributionChannel } from '../monetization/channel.ts';
import { PRODUCT_MAP, formatPrice } from '../monetization/catalog.ts';
import { getLocale, t } from '../platform/i18n.ts';
import { ICON_CRYSTAL, ICON_GOLD } from './icons.ts';
import { ICON_SHARD } from './abyss-ui.ts';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface BattlePassView {
  save: SaveData;
  battlePass: BattlePassState;
  hasPremium: boolean;
  channel?: DistributionChannel;
  /** Optional override for premium upgrade button label in IAP channels. */
  premiumPriceLabel?: string;
  /** Shows a quick link button to jump to Wardrobe / Cosmetic Workshop when wired. */
  showWardrobeLink?: boolean;
}

export interface BattlePassHandlers {
  onClaimTier: (tier: number, track: BattlePassTrack) => void;
  onClaimAll: () => void;
  onUpgradePremium?: () => void;
  onOpenWardrobe?: () => void;
}

const RARITY_ACCENT: Record<BattlePassRewardDef['rarity'], string> = {
  common: '#9eb0c7',
  rare: '#66d9ff',
  epic: '#d08aff',
  mythic: '#ffd24c',
};

function renderRewardIcon(reward: BattlePassRewardDef): string {
  if (reward.kind === 'gold') return ICON_GOLD;
  if (reward.kind === 'crystals') return ICON_CRYSTAL;
  if (reward.kind === 'shards') return ICON_SHARD;
  return esc(reward.icon);
}

function renderRewardCell(
  tier: number,
  track: BattlePassTrack,
  reward: BattlePassRewardDef,
  unlockedTier: boolean,
  hasPremium: boolean,
  claimed: boolean,
): string {
  const accent = RARITY_ACCENT[reward.rarity] ?? '#ffd24c';
  const trackUnlocked = track === 'free' || hasPremium;
  const canClaim = unlockedTier && trackUnlocked && !claimed;
  const isPremium = track === 'premium';

  const bg = claimed
    ? 'rgba(22, 42, 32, 0.55)'
    : canClaim
      ? isPremium
        ? 'linear-gradient(135deg, rgba(84, 56, 18, 0.72), rgba(46, 26, 72, 0.72))'
        : 'linear-gradient(135deg, rgba(64, 48, 22, 0.68), rgba(26, 22, 38, 0.75))'
      : isPremium
        ? 'rgba(28, 20, 42, 0.72)'
        : 'rgba(17, 14, 26, 0.78)';

  const border = canClaim
    ? `1px solid ${isPremium ? '#ffd24c' : '#e0b354'}`
    : claimed
      ? '1px solid rgba(82, 224, 136, 0.45)'
      : `1px solid ${isPremium ? 'rgba(180, 128, 255, 0.28)' : 'rgba(120, 110, 145, 0.25)'}`;

  let actionHtml = '';
  if (claimed) {
    actionHtml = `<span style="font-size:10.5px;font-weight:800;color:#7ef5a8;white-space:nowrap">${esc(t('bp.claimedShort'))}</span>`;
  } else if (canClaim) {
    actionHtml = `<button class="bronze-btn primary bp-claim-btn" data-bp-claim-tier="${tier}" data-bp-claim-track="${track}" type="button">${esc(t('bp.claim'))}</button>`;
  } else if (!trackUnlocked && unlockedTier) {
    actionHtml = `<span style="font-size:10.5px;color:#d6b26a;white-space:nowrap">${esc(t('bp.lockedPremium'))}</span>`;
  } else {
    actionHtml = `<span style="font-size:10.5px;color:#8e86a3;white-space:nowrap">Lv.${tier}</span>`;
  }

  const kindLabel =
    reward.kind === 'cosmetic'
      ? t('bp.kind.cosmetic')
      : reward.kind === 'starlight'
        ? t('bp.kind.starlight')
        : t('bp.kind.resource');
  const trackPillLabel = t(isPremium ? 'bp.trackPillPremium' : 'bp.trackPillFree');

  return `
    <div
      class="bp-cell bp-cell-${track} ${canClaim ? 'is-claimable' : ''} ${claimed ? 'is-claimed' : ''}"
      data-bp-cell="${tier}-${track}"
      style="background:${bg};border:${border};"
    >
      <div style="display:flex;align-items:center;gap:8px;min-width:0;flex:1;">
        <span style="display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:7px;background:rgba(8,6,14,0.65);border:1px solid ${accent};font-size:14px;flex-shrink:0;">${renderRewardIcon(reward)}</span>
        <div style="min-width:0;flex:1;">
          <div style="display:flex;align-items:center;gap:5px;min-width:0;">
            <span class="bp-track-pill ${isPremium ? 'is-premium' : 'is-free'}">${esc(trackPillLabel)}</span>
            <span style="font-size:12px;font-weight:800;color:${reward.kind === 'cosmetic' ? accent : '#f5edff'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(reward.label)}</span>
          </div>
          <div style="font-size:10px;color:#b5adc4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(kindLabel)}</div>
        </div>
      </div>
      ${actionHtml}
    </div>
  `;
}

export function renderBattlePassPanel(view: BattlePassView): string {
  const { battlePass, hasPremium } = view;
  const info = getBattlePassLevelInfo(battlePass);
  const claimable = countClaimableBattlePassRewards(battlePass, hasPremium);
  const policy = getChannelPolicy(view.channel ?? 'desktop_buyout');
  const passProduct = PRODUCT_MAP.battlepass_premium;
  const priceLabel = view.premiumPriceLabel ?? (passProduct ? formatPrice(passProduct.priceFen) : '¥25');
  const isEn = getLocale() === 'en-US';

  const premiumStatusHtml = hasPremium
    ? `<span class="badge-pill" style="border-color:#ffd24c;color:#ffe69b;background:rgba(88,60,16,0.55)">${esc(t('bp.premiumActive'))}</span>`
    : policy.showPrices
      ? `<button class="bronze-btn primary" id="bp-upgrade-btn" data-bp-upgrade="1" type="button" style="padding:5px 12px;font-size:12px">${esc(t('bp.unlockPrice', { price: priceLabel }))}</button>`
      : `<span class="badge-pill" style="border-color:#c99644;color:#ffd98e;background:rgba(52,36,16,0.55)" title="${esc(t('bp.freeUnlockHint'))}">${esc(t('bp.freeUnlockHint'))}</span>`;

  const tierRowsHtml = BATTLEPASS_TIERS.map((tierDef) => {
    const reached = tierDef.tier <= info.tier;
    const freeClaimed = battlePass.claimedFree.includes(tierDef.tier);
    const premClaimed = battlePass.claimedPremium.includes(tierDef.tier);
    const tierBg = tierDef.milestone
      ? reached
        ? 'linear-gradient(180deg,#ffd24c,#b87d1e)'
        : 'linear-gradient(180deg,rgba(130,96,38,0.55),rgba(55,38,20,0.65))'
      : reached
        ? 'rgba(218, 168, 72, 0.28)'
        : 'rgba(26, 22, 38, 0.78)';
    const tierColor = tierDef.milestone && reached ? '#1a1104' : reached ? '#ffe6a6' : '#9b93b0';

    return `
      <div
        class="bp-tier-row ${reached ? 'is-reached' : ''} ${tierDef.milestone ? 'is-milestone' : ''}"
        data-bp-tier="${tierDef.tier}"
      >
        <div class="bp-tier-badge" style="background:${tierBg};border:1px solid ${reached ? '#e3b24c' : '#352d48'};color:${tierColor};">
          <span>Lv.${tierDef.tier}</span>
          ${tierDef.milestone ? `<span style="font-size:9px;opacity:0.9">${esc(t('bp.milestone'))}</span>` : ''}
        </div>
        ${renderRewardCell(tierDef.tier, 'free', tierDef.free, reached, hasPremium, freeClaimed)}
        ${renderRewardCell(tierDef.tier, 'premium', tierDef.premium, reached, hasPremium, premClaimed)}
      </div>
    `;
  }).join('');

  const xpSummary = info.isMax
    ? `MAX (${info.xp} XP)`
    : `${info.xpIntoTier} / ${info.xpForNextTier} XP · ${info.xp} XP`;
  const seasonSub = isEn ? 'Zero Pay-to-Win · Cosmetics, Trails & Starlight Tokens' : BATTLEPASS_SEASON_SUBTITLE;

  return `
    <div class="gothic-panel panel-scroll bp-panel" id="battlepass-panel">
      <div class="bp-banner">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
          <div style="min-width:0;flex:1 1 220px;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-size:17px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">🎖️ ${esc(t('bp.season'))}</span>
              <span class="badge-pill" style="border-color:#52e088;color:#9effbf;font-size:10px">${esc(t('bp.zeroP2w'))}</span>
            </div>
            <div class="settings-hint" style="margin-top:3px">${esc(seasonSub)}</div>
          </div>

          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="res-chip" id="bp-starlight-balance" style="border-color:rgba(214,164,255,0.5);color:#f3d8ff">${esc(t('bp.starlightBalance'))}<strong>${battlePass.starlightTokens}</strong></span>
            ${premiumStatusHtml}
            ${
              view.showWardrobeLink
                ? `<button class="iron-btn" data-bp-open-wardrobe="1" type="button" style="padding:5px 10px;font-size:11.5px">${esc(t('bp.toWardrobe'))}</button>`
                : ''
            }
            <button
              class="bronze-btn ${claimable > 0 ? 'primary' : ''}"
              id="bp-claim-all-btn"
              data-bp-claim-all="1"
              ${claimable > 0 ? '' : 'disabled'}
              type="button"
              style="padding:5px 12px;font-size:12px"
            >
              ${claimable > 0 ? `✨ ${esc(t('bp.claimAll'))} (${claimable})` : esc(t('bp.locked'))}
            </button>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:5px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;">
            <strong style="color:#ffd87a">${esc(t('bp.level', { level: info.tier, max: info.maxTier }))}</strong>
            <span style="color:#d6cee3">${esc(xpSummary)}</span>
          </div>
          <div
            class="bp-progress-track"
            style="width:100%;height:10px;border-radius:999px;background:rgba(8,6,14,0.75);border:1px solid rgba(245,198,93,0.35);overflow:hidden;"
          >
            <div
              class="bp-progress-fill"
              style="height:100%;width:${info.pct}%;background:linear-gradient(90deg,#d88a28,#ffd24c,#fff1a8);transition:width 0.25s ease;"
            ></div>
          </div>
          <div style="font-size:11px;color:#b8b0c8">
            ${esc(t('bp.xpRates'))}
          </div>
        </div>
      </div>

      <div class="bp-lane-header">
        <div style="text-align:center;color:#ffd87a">LV</div>
        <div style="padding:4px 8px;border-radius:6px;background:rgba(30,26,44,0.75);border:1px solid rgba(160,150,185,0.28)">🆓 ${esc(t('bp.freeTrack'))}</div>
        <div style="padding:4px 8px;border-radius:6px;background:linear-gradient(90deg,rgba(82,54,18,0.65),rgba(48,26,74,0.65));border:1px solid rgba(245,198,93,0.45);color:#ffe69b">👑 ${esc(t('bp.premiumTrack'))}</div>
      </div>

      <div class="bp-tracks-wrap">
        ${tierRowsHtml}
      </div>

      <div class="bp-footer">
        ✦ ${esc(t('bp.zeroP2w'))} · ${esc(policy.billingProviderLabel)}
      </div>
    </div>
  `;
}

export function wireBattlePassPanel(
  container: HTMLElement,
  handlers: BattlePassHandlers,
): void {
  container.querySelectorAll<HTMLButtonElement>('[data-bp-claim-tier]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tier = Number(btn.dataset.bpClaimTier ?? 0);
      const track = btn.dataset.bpClaimTrack as BattlePassTrack;
      if (tier >= 1 && (track === 'free' || track === 'premium')) {
        handlers.onClaimTier(tier, track);
      }
    });
  });

  container.querySelector<HTMLButtonElement>('[data-bp-claim-all]')?.addEventListener('click', () => {
    handlers.onClaimAll();
  });

  container.querySelector<HTMLButtonElement>('[data-bp-upgrade]')?.addEventListener('click', () => {
    handlers.onUpgradePremium?.();
  });

  container.querySelector<HTMLButtonElement>('[data-bp-open-wardrobe]')?.addEventListener('click', () => {
    handlers.onOpenWardrobe?.();
  });
}
