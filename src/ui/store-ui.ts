import type { ClassId, SaveData } from '../types.ts';
import { CLASSES } from '../data/classes.ts';
import {
  AURAS,
  PRODUCTS,
  SKINS,
  STARLIGHT_COSMETIC_COSTS,
  TITLES,
  TRAILS,
  formatPrice,
  getSkinsForClass,
  type EntitlementId,
} from '../monetization/catalog.ts';
import { getLocale, t } from '../platform/i18n.ts';
import {
  isAuraUnlocked,
  isSkinUnlocked,
  isTitleUnlocked,
  isTrailUnlocked,
  ownsProduct,
  resolveActiveCosmetics,
  type CosmeticKind,
} from '../monetization/entitlements.ts';
import { getChannelPolicy, type DistributionChannel } from '../monetization/channel.ts';
import { assets } from '../render/assets.ts';
import { composeClassSkin, getTintedSprite } from '../render/skins.ts';
import { ICON_CRYSTAL, ICON_GOLD } from './icons.ts';
import { ICON_SHARD } from './abyss-ui.ts';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface CosmeticUnlockRule {
  entitlement: EntitlementId;
  shardCost: number;
  milestoneLabel: string;
  checkMilestone: (save: SaveData) => boolean;
}

/** Single-player progression unlock rules (desktop/Steam/web-free collection mode: zero IAP, zero ads). */
export const COSMETIC_UNLOCK_RULES: Record<EntitlementId, CosmeticUnlockRule> = {
  perk_ad_free: {
    entitlement: 'perk_ad_free',
    shardCost: 0,
    milestoneLabel: '买断版默认解锁',
    checkMilestone: () => true,
  },
  pass_premium: {
    entitlement: 'pass_premium',
    shardCost: 12,
    milestoneLabel: '通关 1 次 / 击败 3 首领解锁尊享轨',
    checkMilestone: (s) => s.stats.runsCleared >= 1 || s.stats.bossesKilled >= 3,
  },
  skin_frost: {
    entitlement: 'skin_frost',
    shardCost: 6,
    milestoneLabel: '通关 1 次或 6 残片',
    checkMilestone: (s) => s.stats.runsCleared >= 1,
  },
  skin_venom: {
    entitlement: 'skin_venom',
    shardCost: 6,
    milestoneLabel: '击杀 10 精英或 6 残片',
    checkMilestone: (s) => s.stats.elitesKilled >= 10,
  },
  skin_ember: {
    entitlement: 'skin_ember',
    shardCost: 8,
    milestoneLabel: '战令 Lv.10 / 击杀 120 敌或星辉兑换',
    checkMilestone: (s) => s.stats.totalKills >= 120,
  },
  skin_dawn: {
    entitlement: 'skin_dawn',
    shardCost: 10,
    milestoneLabel: '通关 2 次 / 热度🔥2 或 10 残片',
    checkMilestone: (s) => s.stats.runsCleared >= 2 || s.covenant.bestHeatCleared >= 2,
  },
  skin_eclipse: {
    entitlement: 'skin_eclipse',
    shardCost: 12,
    milestoneLabel: '战令尊享 Lv.5 / 热度🔥3 或星辉兑换',
    checkMilestone: (s) => s.covenant.bestHeatCleared >= 3 || s.stats.bossesKilled >= 8,
  },
  skin_seraph: {
    entitlement: 'skin_seraph',
    shardCost: 18,
    milestoneLabel: '战令尊享 Lv.20 / 无尽 5 层或星辉兑换',
    checkMilestone: (s) => s.stats.endlessBestDepth >= 5 || s.stats.runsCleared >= 6,
  },
  aura_frost: {
    entitlement: 'aura_frost',
    shardCost: 6,
    milestoneLabel: '击败 3 首领或 6 残片',
    checkMilestone: (s) => s.stats.bossesKilled >= 3,
  },
  aura_jade: {
    entitlement: 'aura_jade',
    shardCost: 8,
    milestoneLabel: '击破 3 裂隙魔碑或 8 残片',
    checkMilestone: (s) => s.stats.pillarsCleared >= 3,
  },
  aura_dawn: {
    entitlement: 'aura_dawn',
    shardCost: 10,
    milestoneLabel: '强化至 +7 或 10 残片',
    checkMilestone: (s) => s.stats.maxEnhanceReached >= 7,
  },
  aura_crimson_eclipse: {
    entitlement: 'aura_crimson_eclipse',
    shardCost: 10,
    milestoneLabel: '战令 Lv.15 / 60 连击或星辉兑换',
    checkMilestone: (s) => s.stats.highestCombo >= 60,
  },
  aura_prism: {
    entitlement: 'aura_prism',
    shardCost: 14,
    milestoneLabel: '无尽深潜 / 热度🔥4 或 14 残片',
    checkMilestone: (s) => s.stats.endlessBestDepth >= 1 || s.covenant.bestHeatCleared >= 4,
  },
  aura_celestial: {
    entitlement: 'aura_celestial',
    shardCost: 16,
    milestoneLabel: '战令尊享 Lv.14 / 强化 +10 或星辉兑换',
    checkMilestone: (s) => s.stats.maxEnhanceReached >= 10 || s.stats.endlessBestDepth >= 3,
  },
  trail_frost: {
    entitlement: 'trail_frost',
    shardCost: 8,
    milestoneLabel: '战令尊享 Lv.2 / 通关 1 次或星辉兑换',
    checkMilestone: (s) => s.stats.runsCleared >= 1 && s.stats.highestCombo >= 30,
  },
  trail_meteor: {
    entitlement: 'trail_meteor',
    shardCost: 10,
    milestoneLabel: '战令尊享 Lv.8 / 击败 5 首领或星辉兑换',
    checkMilestone: (s) => s.stats.bossesKilled >= 5,
  },
  trail_void: {
    entitlement: 'trail_void',
    shardCost: 14,
    milestoneLabel: '战令尊享 Lv.15 / 热度🔥4 或星辉兑换',
    checkMilestone: (s) => s.covenant.bestHeatCleared >= 4 || s.stats.endlessBestDepth >= 3,
  },
  title_pioneer: {
    entitlement: 'title_pioneer',
    shardCost: 8,
    milestoneLabel: '通关 1 次 / 5 成就或 8 残片',
    checkMilestone: (s) => s.stats.runsCleared >= 1 || s.unlockedAchievements.length >= 5,
  },
  title_walker: {
    entitlement: 'title_walker',
    shardCost: 4,
    milestoneLabel: '战令 Lv.5 / 完成 3 次出征或星辉兑换',
    checkMilestone: (s) => s.stats.runsStarted >= 3,
  },
  title_conqueror: {
    entitlement: 'title_conqueror',
    shardCost: 10,
    milestoneLabel: '战令尊享 Lv.10 / 通关 3 次或星辉兑换',
    checkMilestone: (s) => s.stats.runsCleared >= 3 || s.stats.bossRushClears >= 1,
  },
  title_sovereign: {
    entitlement: 'title_sovereign',
    shardCost: 16,
    milestoneLabel: '战令尊享 Lv.18 / 热度🔥6 或星辉兑换',
    checkMilestone: (s) => s.covenant.bestHeatCleared >= 6 || s.stats.endlessBestDepth >= 5,
  },
  title_collector: {
    entitlement: 'title_collector',
    shardCost: 18,
    milestoneLabel: '解锁 12 成就或星辉兑换',
    checkMilestone: (s) => s.unlockedAchievements.length >= 12,
  },
};

export interface DailySupplyView {
  claimedToday: boolean;
  gold: number;
  crystals: number;
  /** Consecutive-day streak this claim counts as (1-7) */
  streak: number;
  /** Doubling exists only when an ad provider is live; supporters double without the ad. */
  doubleMode: 'none' | 'ad' | 'free';
}

export interface StoreView {
  save: SaveData;
  wardrobeClass: ClassId;
  redeemEnabled: boolean;
  redeemBusy: boolean;
  redeemMessage: { tone: 'ok' | 'err'; text: string } | null;
  storeUrl: string;
  onlineChannels: Array<{ channel: string; label: string }>;
  daily: DailySupplyView;
  /** Desktop / Steam single-player buyout presentation: hides IAP shop, daily login & redeem box. */
  isDesktopBuyout?: boolean;
  /** Active distribution channel governing store compliance, pricing visibility & restore button. */
  channel?: DistributionChannel;
  /** Current Starlight Token balance (earned from Dawn Battle Pass, spent to craft locked cosmetics). */
  starlightTokens?: number;
  /** Optional restore-purchases state shown when `mobile_iap` channel is active. */
  restoreBusy?: boolean;
  restoreMessage?: { tone: 'ok' | 'err'; text: string } | null;
  /** Show a quick button to jump directly to the Dawn Battle Pass panel when wired. */
  showBattlePassLink?: boolean;
}

export interface StoreHandlers {
  onRedeem: (code: string) => void;
  onBuyOnline: (productId: string, channel: string) => void;
  onEquipCosmetic: (kind: CosmeticKind, id: string | null) => void;
  onWardrobeClass: (classId: ClassId) => void;
  onClaimDaily: (double: boolean) => void;
  onUnlockCosmeticShard?: (entitlement: EntitlementId, cost: number, label: string) => void;
  onUnlockCosmeticStarlight?: (entitlement: EntitlementId, cost: number, label: string) => void;
  onRestorePurchases?: () => void;
  onOpenBattlePass?: () => void;
}

function renderTrailSwatch(primary: string, secondary: string): string {
  return `
    <span
      class="trail-swatch"
      style="display:inline-flex;align-items:center;justify-content:center;width:64px;height:28px;border-radius:999px;background:linear-gradient(90deg, ${primary}, ${secondary}, rgba(255,255,255,0.12));box-shadow:0 0 12px ${primary}66;border:1px solid rgba(255,255,255,0.22);"
      aria-hidden="true"
    ></span>
  `;
}

export function renderStoreTab(view: StoreView): string {
  const { save } = view;
  const active = resolveActiveCosmetics(save, view.wardrobeClass);
  const starlight = Math.max(0, Math.floor(view.starlightTokens ?? 0));
  const resolvedChannel: DistributionChannel =
    view.channel ?? (view.isDesktopBuyout ? 'desktop_buyout' : 'mobile_iap');
  const policy = getChannelPolicy(resolvedChannel);
  const useGallery = policy.useWardrobeGallery || (Boolean(view.isDesktopBuyout) && !view.channel);

  const isEn = getLocale() === 'en-US';
  const classSkins = getSkinsForClass(view.wardrobeClass);
  const activeClassName = isEn ? t(`class.${view.wardrobeClass}`) : CLASSES[view.wardrobeClass].name;

  const classTabs = (Object.keys(CLASSES) as ClassId[])
    .map((cid) => {
      const c = CLASSES[cid];
      const name = isEn ? t(`class.${cid}`) : c.name;
      return `<button class="hub-tab-btn ${view.wardrobeClass === cid ? 'active' : ''}" data-wardrobe-class="${cid}" type="button" style="padding:4px 9px;font-size:11.5px;border-color:${view.wardrobeClass === cid ? c.accent : ''}">${esc(name)}</button>`;
    })
    .join('');

  const renderStarlightBtn = (req: EntitlementId | null, label: string) => {
    if (!req) return '';
    const starCost = STARLIGHT_COSMETIC_COSTS[req];
    if (!starCost || starCost <= 0) return '';
    const canStar = starlight >= starCost;
    return `<button class="bronze-btn ${canStar ? 'primary' : ''}" data-unlock-starlight="${req}" data-unlock-cost="${starCost}" data-unlock-label="${esc(label)}" ${canStar ? '' : 'disabled'} type="button" style="padding:3px 8px;font-size:10.5px;margin-top:2px;border-color:#c48bff">✦ ${starCost} 星辉兑换</button>`;
  };

  if (useGallery) {
    const renderUnlockAction = (req: EntitlementId | null, label: string) => {
      if (!req) return '';
      const rule = COSMETIC_UNLOCK_RULES[req];
      const canShard = Boolean(rule && rule.shardCost > 0 && save.abyssShards >= rule.shardCost);
      const starBtn = renderStarlightBtn(req, label);
      return `
        <div class="wardrobe-lock-hint">${esc(rule?.milestoneLabel ?? '成就 / 战令解锁')}</div>
        <div style="display:flex;flex-direction:column;gap:3px;width:100%;align-items:center;">
          ${starBtn}
          ${
            rule && rule.shardCost > 0
              ? `<button class="bronze-btn ${canShard ? 'primary' : ''}" data-unlock-ent="${req}" data-unlock-cost="${rule.shardCost}" data-unlock-label="${esc(label)}" ${canShard ? '' : 'disabled'} type="button" style="padding:3px 8px;font-size:10.5px">${ICON_SHARD} ${rule.shardCost} 残片解锁</button>`
              : ''
          }
        </div>
      `;
    };

    const skinCards = classSkins.map((s) => {
      const unlocked = isSkinUnlocked(save, s.id);
      const isOn = active.skinId === s.id;
      const isSig = Boolean(s.heroClassId && s.heroClassId === view.wardrobeClass);
      return `
        <div class="wardrobe-card ${isOn ? 'is-on' : ''} ${unlocked ? '' : 'is-locked'} ${isSig ? 'is-signature' : ''}">
          <button class="cosmetic-chip ${isOn ? 'is-on' : ''}" data-cosmetic-kind="skin" data-cosmetic-id="${s.id}" ${unlocked ? '' : 'disabled'} type="button">
            ${isSig ? '<span class="wardrobe-sig-badge">专属</span>' : ''}
            <canvas class="skin-preview" width="76" height="92" data-skin-preview="${s.id}"></canvas>
            <span style="color:${s.swatch};font-weight:800">${esc(s.name)}</span>
            <small>${isOn ? '已穿戴 ✓' : unlocked ? '点击穿戴' : '未解锁'}</small>
          </button>
          ${unlocked ? '' : renderUnlockAction(s.requires, `${s.name}配色`)}
        </div>`;
    }).join('');

    const auraCards = AURAS.map((a) => {
      const unlocked = isAuraUnlocked(save, a.id);
      const isOn = active.auraId === a.id;
      const swatch =
        a.color ??
        (a.id === 'prism'
          ? 'linear-gradient(90deg,#ff6b6b,#ffd35c,#6bffb8,#6bb8ff,#c86bff)'
          : '#5a4e6e');
      return `
        <div class="wardrobe-card ${isOn ? 'is-on' : ''} ${unlocked ? '' : 'is-locked'}">
          <button class="cosmetic-chip ${isOn ? 'is-on' : ''}" data-cosmetic-kind="aura" data-cosmetic-id="${a.id}" ${unlocked ? '' : 'disabled'} type="button">
            <span class="aura-swatch" style="background:${swatch}"></span>
            <span style="font-weight:800">${esc(a.name)}</span>
            <small>${isOn ? '使用中 ✓' : unlocked ? '点击使用' : '未解锁'}</small>
          </button>
          ${unlocked ? '' : renderUnlockAction(a.requires, `${a.name}光环`)}
        </div>`;
    }).join('');

    const trailCards = TRAILS.map((tr) => {
      const unlocked = isTrailUnlocked(save, tr.id);
      const isOn = active.trailId === tr.id;
      return `
        <div class="wardrobe-card ${isOn ? 'is-on' : ''} ${unlocked ? '' : 'is-locked'}" style="min-width:142px;max-width:185px;">
          <button class="cosmetic-chip ${isOn ? 'is-on' : ''}" data-cosmetic-kind="trail" data-cosmetic-id="${tr.id}" ${unlocked ? '' : 'disabled'} type="button">
            ${renderTrailSwatch(tr.primaryColor, tr.secondaryColor)}
            <span style="color:${tr.primaryColor};font-weight:800">${esc(tr.name)}</span>
            <small style="text-align:center;line-height:1.3">${esc(tr.desc)}</small>
            <small style="color:${isOn ? '#ffd24c' : unlocked ? '#9effbf' : '#9b93b0'}">${isOn ? '已装备 ✓' : unlocked ? '点击装备' : '未解锁'}</small>
          </button>
          ${unlocked ? '' : renderUnlockAction(tr.requires, `${tr.name}拖尾`)}
        </div>`;
    }).join('');

    const titleCards = [
      `<div class="wardrobe-card ${active.titleId === null ? 'is-on' : ''}">
         <button class="cosmetic-chip ${active.titleId === null ? 'is-on' : ''}" data-cosmetic-kind="title" data-cosmetic-id="" type="button">
           <span>不显示称号</span>
           <small>${active.titleId === null ? '使用中 ✓' : '点击使用'}</small>
         </button>
       </div>`,
      ...TITLES.map((t) => {
        const unlocked = isTitleUnlocked(save, t.id);
        const isOn = active.titleId === t.id;
        return `
          <div class="wardrobe-card ${isOn ? 'is-on' : ''} ${unlocked ? '' : 'is-locked'}">
            <button class="cosmetic-chip ${isOn ? 'is-on' : ''}" data-cosmetic-kind="title" data-cosmetic-id="${t.id}" ${unlocked ? '' : 'disabled'} type="button">
              <span style="color:${t.color};font-weight:800">【${esc(t.name)}】</span>
              <small>${isOn ? '使用中 ✓' : unlocked ? '点击使用' : '未解锁'}</small>
            </button>
            ${unlocked ? '' : renderUnlockAction(t.requires, `称号【${t.name}】`)}
          </div>`;
      }),
    ].join('');

    const unlockedTotal =
      classSkins.filter((s) => isSkinUnlocked(save, s.id)).length +
      AURAS.filter((a) => isAuraUnlocked(save, a.id)).length +
      TRAILS.filter((tr) => isTrailUnlocked(save, tr.id)).length +
      TITLES.filter((t) => isTitleUnlocked(save, t.id)).length;
    const totalCosmetics = classSkins.length + AURAS.length + TRAILS.length + TITLES.length;

    const supporterCtaHtml =
      policy.allowSupporterDlcCta && view.storeUrl
        ? `<a class="iron-btn" href="${esc(view.storeUrl)}" target="_blank" rel="noopener noreferrer" style="padding:4px 10px;font-size:11px;text-decoration:none">⭐ 支持者典藏页 ↗</a>`
        : '';

    return `
      <div class="gothic-panel panel-scroll wardrobe-gallery" style="flex:1;display:flex;flex-direction:column;gap:14px;min-width:0;max-width:100%;overflow-x:hidden;box-sizing:border-box;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;border-bottom:1px solid rgba(255,255,255,0.08);padding-bottom:10px;">
          <div>
            <div style="font-size:18px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">👘 破晓外观收藏馆 · 已收集 ${unlockedTotal}/${totalCosmetics}</div>
            <div class="settings-hint">所有职业配色、武器光环、闪避/击杀拖尾与称号均可通过破晓战令、星辉币、成就里程碑或深渊残片免费解锁。</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="res-chip" style="border-color:rgba(214,164,255,0.5);color:#f3d8ff">✦ 星辉币：${starlight}</span>
            <span class="res-chip">${ICON_SHARD} 深渊残片：${save.abyssShards}</span>
            ${
              view.showBattlePassLink
                ? `<button class="bronze-btn" data-open-battlepass="1" type="button" style="padding:4px 10px;font-size:11.5px">🎖️ 破晓战令</button>`
                : ''
            }
            <div class="wardrobe-class-strip">${classTabs}</div>
          </div>
        </div>

        <div class="wardrobe-sections-grid">
          <section class="wardrobe-section">
            <div class="settings-label">职业配色（${esc(activeClassName)} · 共 ${classSkins.length} 款）</div>
            <div class="cosmetic-row">${skinCards}</div>
          </section>

          <section class="wardrobe-section">
            <div class="settings-label">武器光环（全职业通用 · 共 ${AURAS.length - 1} 款专属光效）</div>
            <div class="cosmetic-row">${auraCards}</div>
          </section>

          <section class="wardrobe-section">
            <div class="settings-label">闪避/击杀特效拖尾（共 ${TRAILS.length} 款）</div>
            <div class="cosmetic-row">${trailCards}</div>
          </section>

          <section class="wardrobe-section">
            <div class="settings-label">冒险者称号（共 ${TITLES.length} 款）</div>
            <div class="cosmetic-row">${titleCards}</div>
          </section>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding-top:10px;border-top:1px solid rgba(255,255,255,0.08);font-size:11px;color:#b5adc4;line-height:1.5;">
          <div><strong style="color:#ffd88a">${esc(policy.label)}</strong> · ${esc(policy.refundNotice)}</div>
          ${supporterCtaHtml}
        </div>
      </div>
    `;
  }

  // Mobile IAP / Licensed Store presentation (strictly Zero-P2W + Starlight craft + Restore Purchases)
  const productCards = PRODUCTS.map((p) => {
    const owned = ownsProduct(save, p);
    const buyBtns = owned
      ? '<span class="badge-pill" style="border-color:#8effb5;color:#8effb5">已拥有 ✓</span>'
      : view.onlineChannels
          .map(
            (c) =>
              `<button class="bronze-btn primary" data-buy-product="${p.id}" data-buy-channel="${c.channel}" type="button" style="padding:5px 10px;font-size:12px">${esc(c.label)}</button>`,
          )
          .join('');
    return `
      <div class="product-card ${p.highlight ? 'is-highlight' : ''} ${owned ? 'is-owned' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px">
          <span style="font-size:15px;font-weight:900;color:#ffe6ab">${esc(p.name)}</span>
          <span class="product-price">${formatPrice(p.priceFen)}</span>
        </div>
        <div style="font-size:12px;color:#ffcf7a">${esc(p.tagline)}</div>
        <ul class="product-contents">${p.contents.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">${buyBtns}</div>
      </div>
    `;
  }).join('');

  const skinCards = classSkins.map((s) => {
    const unlocked = isSkinUnlocked(save, s.id);
    const isOn = active.skinId === s.id;
    const isSig = Boolean(s.heroClassId && s.heroClassId === view.wardrobeClass);
    return `
      <div class="wardrobe-card ${isOn ? 'is-on' : ''} ${unlocked ? '' : 'is-locked'} ${isSig ? 'is-signature' : ''}">
        <button class="cosmetic-chip ${isOn ? 'is-on' : ''}" data-cosmetic-kind="skin" data-cosmetic-id="${s.id}" ${unlocked ? '' : 'disabled'} type="button">
          ${isSig ? '<span class="wardrobe-sig-badge">专属</span>' : ''}
          <canvas class="skin-preview" width="72" height="88" data-skin-preview="${s.id}"></canvas>
          <span style="color:${s.swatch}">${esc(s.name)}</span>
          <small>${isOn ? '使用中' : unlocked ? '点击使用' : '未解锁'}</small>
        </button>
        ${unlocked ? '' : renderStarlightBtn(s.requires, `${s.name}配色`)}
      </div>`;
  }).join('');

  const auraCards = AURAS.map((a) => {
    const unlocked = isAuraUnlocked(save, a.id);
    const isOn = active.auraId === a.id;
    const swatch = a.color ?? (a.id === 'prism' ? 'linear-gradient(90deg,#ff6b6b,#ffd35c,#6bffb8,#6bb8ff,#c86bff)' : '#5a4e6e');
    return `
      <div class="wardrobe-card ${isOn ? 'is-on' : ''} ${unlocked ? '' : 'is-locked'}">
        <button class="cosmetic-chip ${isOn ? 'is-on' : ''}" data-cosmetic-kind="aura" data-cosmetic-id="${a.id}" ${unlocked ? '' : 'disabled'} type="button">
          <span class="aura-swatch" style="background:${swatch}"></span>
          <span>${esc(a.name)}</span>
          <small>${isOn ? '使用中' : unlocked ? '点击使用' : '未解锁'}</small>
        </button>
        ${unlocked ? '' : renderStarlightBtn(a.requires, `${a.name}光环`)}
      </div>`;
  }).join('');

  const trailCards = TRAILS.map((tr) => {
    const unlocked = isTrailUnlocked(save, tr.id);
    const isOn = active.trailId === tr.id;
    return `
      <div class="wardrobe-card ${isOn ? 'is-on' : ''} ${unlocked ? '' : 'is-locked'}" style="min-width:136px;max-width:176px;">
        <button class="cosmetic-chip ${isOn ? 'is-on' : ''}" data-cosmetic-kind="trail" data-cosmetic-id="${tr.id}" ${unlocked ? '' : 'disabled'} type="button">
          ${renderTrailSwatch(tr.primaryColor, tr.secondaryColor)}
          <span style="color:${tr.primaryColor}">${esc(tr.name)}</span>
          <small style="text-align:center">${esc(tr.desc)}</small>
          <small>${isOn ? '使用中' : unlocked ? '点击使用' : '未解锁'}</small>
        </button>
        ${unlocked ? '' : renderStarlightBtn(tr.requires, `${tr.name}拖尾`)}
      </div>`;
  }).join('');

  const titleCards = [
    `<div class="wardrobe-card ${active.titleId === null ? 'is-on' : ''}"><button class="cosmetic-chip ${active.titleId === null ? 'is-on' : ''}" data-cosmetic-kind="title" data-cosmetic-id="" type="button"><span>不显示称号</span><small>${active.titleId === null ? '使用中' : '点击使用'}</small></button></div>`,
    ...TITLES.map((t) => {
      const unlocked = isTitleUnlocked(save, t.id);
      const isOn = active.titleId === t.id;
      return `
        <div class="wardrobe-card ${isOn ? 'is-on' : ''} ${unlocked ? '' : 'is-locked'}">
          <button class="cosmetic-chip ${isOn ? 'is-on' : ''}" data-cosmetic-kind="title" data-cosmetic-id="${t.id}" ${unlocked ? '' : 'disabled'} type="button">
            <span style="color:${t.color}">【${esc(t.name)}】</span>
            <small>${isOn ? '使用中' : unlocked ? '点击使用' : '未解锁'}</small>
          </button>
          ${unlocked ? '' : renderStarlightBtn(t.requires, `称号【${t.name}】`)}
        </div>`;
    }),
  ].join('');

  const d = view.daily;
  const dailyBtns = d.claimedToday
    ? '<button class="iron-btn" disabled type="button">今日已领取 ✓</button>'
    : d.doubleMode === 'free'
      ? `<button class="bronze-btn primary" data-daily="double" type="button">领取双倍补给（支持者特权）</button>`
      : d.doubleMode === 'ad'
        ? `<button class="bronze-btn" data-daily="single" type="button">领取补给</button>
           <button class="bronze-btn primary" data-daily="double" type="button">看广告领双倍</button>`
        : `<button class="bronze-btn primary" data-daily="single" type="button">领取补给</button>`;

  const showRedeem = policy.allowExternalRedeem && view.redeemEnabled;
  const redeemSection = showRedeem
    ? `
      <div class="redeem-box">
        <div style="font-size:14px;font-weight:900;color:#ffe6ab">🔑 兑换码</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <input class="code-input" id="redeem-input" maxlength="160" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="输入兑换码" placeholder="粘贴兑换码，空格和横线可以保留" style="flex:1;min-width:220px" ${view.redeemBusy ? 'disabled' : ''} />
          <button class="bronze-btn primary" id="redeem-btn" type="button" ${view.redeemBusy ? 'disabled' : ''}>${view.redeemBusy ? '校验中…' : '兑换'}</button>
        </div>
        ${view.redeemMessage ? `<div class="redeem-msg ${view.redeemMessage.tone}">${esc(view.redeemMessage.text)}</div>` : ''}
        ${view.storeUrl ? `<a class="iron-btn" href="${esc(view.storeUrl)}" target="_blank" rel="noopener noreferrer" style="text-align:center;text-decoration:none">去购买兑换码 ↗</a>` : ''}
      </div>
    `
    : '';

  const restoreSection = policy.showRestorePurchases
    ? `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border-radius:8px;border:1px solid rgba(255,255,255,0.08);background:rgba(12,9,20,0.72);">
        <div style="font-size:11px;color:#b5adc4;line-height:1.45;flex:1 1 220px;">
          <strong style="color:#ffd88a">${esc(policy.billingProviderLabel)}</strong><br/>
          ${esc(policy.refundNotice)}
        </div>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
          <button class="iron-btn" id="store-restore-btn" data-restore-purchases="1" ${view.restoreBusy ? 'disabled' : ''} type="button" style="padding:5px 12px;font-size:12px">
            ${view.restoreBusy ? '恢复中…' : '↺ 恢复购买'}
          </button>
          ${view.restoreMessage ? `<span class="redeem-msg ${view.restoreMessage.tone}" style="padding:2px 6px;font-size:11px">${esc(view.restoreMessage.text)}</span>` : ''}
        </div>
      </div>
    `
    : '';

  return `
    <div class="store-grid">
      <div class="gothic-panel panel-scroll" style="display:flex;flex-direction:column;gap:12px">
        <div class="store-daily">
          <div>
            <div style="font-size:14px;font-weight:900;color:#ffe6ab">🎁 每日补给</div>
            <div class="settings-hint">累计第 ${d.streak} 天：${ICON_GOLD} ${d.gold} · ${ICON_CRYSTAL} ${d.crystals}${d.doubleMode !== 'none' ? '（可加倍）' : ''}</div>
            <div class="settings-hint">累计领取奖励逐日递增，第 7 天起额外 +10 结晶；漏领不会重置进度。</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap">${dailyBtns}</div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div style="font-size:16px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">🛍️ 外观商城</div>
          <span class="res-chip" style="border-color:rgba(214,164,255,0.5);color:#f3d8ff">✦ 星辉币：${starlight}</span>
        </div>
        <div class="settings-hint">只卖纯外观与季票外观轨，绝不卖数值：所有装备、天赋、关卡与星辉币外观都能靠游玩获得。</div>
        <div class="product-grid">${productCards}</div>

        ${redeemSection}
        ${restoreSection}
      </div>

      <div class="gothic-panel panel-scroll" style="display:flex;flex-direction:column;gap:12px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div style="font-size:16px;font-weight:900;color:#ffe6ab;font-family:var(--font-display)">👘 衣橱与外观工坊</div>
          <span class="res-chip" style="border-color:rgba(214,164,255,0.5);color:#f3d8ff">✦ 星辉币：${starlight}</span>
        </div>
        <div class="wardrobe-class-strip">${classTabs}</div>
        <div class="settings-label">配色（${esc(activeClassName)} · ${classSkins.length} 款）</div>
        <div class="cosmetic-row">${skinCards}</div>
        <div class="settings-label">武器光环（所有职业通用）</div>
        <div class="cosmetic-row">${auraCards}</div>
        <div class="settings-label">闪避/击杀特效拖尾（${TRAILS.length} 款）</div>
        <div class="cosmetic-row">${trailCards}</div>
        <div class="settings-label">称号（${TITLES.length} 款）</div>
        <div class="cosmetic-row">${titleCards}</div>
      </div>
    </div>
  `;
}

export function wireStoreTab(container: HTMLElement, view: StoreView, handlers: StoreHandlers): void {
  const input = container.querySelector<HTMLInputElement>('#redeem-input');
  const submit = () => {
    const code = input?.value ?? '';
    if (code.trim()) handlers.onRedeem(code);
  };
  container.querySelector('#redeem-btn')?.addEventListener('click', submit);
  input?.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') submit();
  });

  container.querySelectorAll<HTMLButtonElement>('[data-buy-product]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pid = btn.dataset.buyProduct;
      const ch = btn.dataset.buyChannel;
      if (pid && ch) handlers.onBuyOnline(pid, ch);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-cosmetic-kind]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.cosmeticKind as CosmeticKind;
      const id = btn.dataset.cosmeticId ?? '';
      handlers.onEquipCosmetic(kind, id || null);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-wardrobe-class]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cid = btn.dataset.wardrobeClass as ClassId;
      if (cid) handlers.onWardrobeClass(cid);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-daily]').forEach((btn) => {
    btn.addEventListener('click', () => {
      btn.disabled = true;
      handlers.onClaimDaily(btn.dataset.daily === 'double');
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-unlock-ent]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ent = btn.dataset.unlockEnt as EntitlementId;
      const cost = Number(btn.dataset.unlockCost ?? 0);
      const label = btn.dataset.unlockLabel ?? '外观';
      if (ent && cost > 0) handlers.onUnlockCosmeticShard?.(ent, cost, label);
    });
  });

  container.querySelectorAll<HTMLButtonElement>('[data-unlock-starlight]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ent = btn.dataset.unlockStarlight as EntitlementId;
      const cost = Number(btn.dataset.unlockCost ?? 0);
      const label = btn.dataset.unlockLabel ?? '外观';
      if (ent && cost > 0) handlers.onUnlockCosmeticStarlight?.(ent, cost, label);
    });
  });

  container.querySelector<HTMLButtonElement>('[data-restore-purchases]')?.addEventListener('click', () => {
    handlers.onRestorePurchases?.();
  });

  container.querySelector<HTMLButtonElement>('[data-open-battlepass]')?.addEventListener('click', () => {
    handlers.onOpenBattlePass?.();
  });

  // Skin previews: draw the class idle sprite with each tint.
  const spriteKey = CLASSES[view.wardrobeClass].sprites.idle;
  const asset = assets.get(spriteKey);
  container.querySelectorAll<HTMLCanvasElement>('[data-skin-preview]').forEach((cv) => {
    const skin = SKINS.find((s) => s.id === cv.dataset.skinPreview) ?? null;
    const c = cv.getContext('2d');
    if (!c || !asset || !asset.img.naturalWidth) return;
    const src = getTintedSprite(asset.img, composeClassSkin(CLASSES[view.wardrobeClass], skin));
    const scale = Math.min(cv.width / asset.img.naturalWidth, cv.height / asset.img.naturalHeight);
    const w = asset.img.naturalWidth * scale;
    const h = asset.img.naturalHeight * scale;
    c.clearRect(0, 0, cv.width, cv.height);
    c.drawImage(src, (cv.width - w) / 2, cv.height - h, w, h);
  });
}
