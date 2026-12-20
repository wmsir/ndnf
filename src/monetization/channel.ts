/**
 * Distribution channel detection and store-compliance policy layer.
 *
 * Guarantees:
 * - Zero dead / unpurchasable RMB price tags on desktop, Steam, demo, or web-free builds.
 * - Strict compliance with Steamworks, Apple App Store (3.1.1), and Google Play Billing rules.
 * - Clean `?demo=1` / `VITE_DEMO_BUILD=1` support for Steam Next Fest & web try-before-buy funnels.
 */
import type { ClassId } from '../types.ts';
import { detectRuntime, isSteamRuntime, type RuntimeKind } from '../platform/runtime.ts';

export type DistributionChannel =
  | 'steam_buyout'
  | 'desktop_buyout'
  | 'mobile_iap'
  | 'web_free'
  | 'demo';

export interface ChannelEnv {
  VITE_DEMO_BUILD?: string;
  VITE_DIST_CHANNEL?: string;
  VITE_ENABLE_STORE_IAP?: string;
  VITE_PAY_API?: string;
  VITE_NATIVE_IAP?: string;
  VITE_STORE_URL?: string;
}

export interface ChannelPolicy {
  channel: DistributionChannel;
  label: string;
  /** True for one-time purchase PC/Steam builds (buyout presentation). */
  isBuyout: boolean;
  /** True when the wardrobe uses progression / Starlight / Shard unlock cards instead of RMB price cards. */
  useWardrobeGallery: boolean;
  /** True ONLY when a real payment gateway or native mobile IAP billing provider is active. */
  showPrices: boolean;
  /** Required by App Store / Google Play whenever in-app purchases are shown. */
  showRestorePurchases: boolean;
  /** Whether external redemption codes / web store links may be displayed (never on Steam/iOS/demo). */
  allowExternalRedeem: boolean;
  /** Whether a Supporter DLC / Wishlist CTA may be shown (e.g. Steam store page / Next Fest demo). */
  allowSupporterDlcCta: boolean;
  /** True when buyout/free players can unlock the Premium Battle Pass track through gameplay milestones. */
  battlePassBuyoutMilestone: boolean;
  /** Maximum playable Act in demo mode (`null` = full game, all 5 Acts + Endless). */
  demoMaxAct: number | null;
  /** Playable starter classes in demo mode (`null` = all 10 classes unlocked). */
  demoAllowedClasses: readonly ClassId[] | null;
  /** Human-readable billing/unlock disclosure shown in store/wardrobe footer. */
  billingProviderLabel: string;
  /** Compliance & refund policy copy tailored to the active distribution channel. */
  refundNotice: string;
}

const VALID_CHANNELS: readonly DistributionChannel[] = [
  'steam_buyout',
  'desktop_buyout',
  'mobile_iap',
  'web_free',
  'demo',
];

const DEMO_ALLOWED_CLASSES: readonly ClassId[] = ['berserker', 'blademaster'];

function clean(v: string | undefined): string {
  return typeof v === 'string' ? v.trim() : '';
}

function readDefaultEnv(): ChannelEnv {
  return (import.meta as unknown as { env?: ChannelEnv }).env ?? {};
}

function readDefaultSearch(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.location?.search ?? '';
  } catch {
    return '';
  }
}

function isTruthyFlag(v: string | undefined): boolean {
  const s = clean(v).toLowerCase();
  return s === '1' || s === 'true' || s === 'yes';
}

function hasDemoQueryParam(search: string): boolean {
  if (!search) return false;
  try {
    const q = search.startsWith('?') ? search : `?${search}`;
    const v = new URLSearchParams(q).get('demo');
    return isTruthyFlag(v ?? undefined);
  } catch {
    return false;
  }
}

function parseExplicitChannel(raw: string | undefined): DistributionChannel | null {
  const s = clean(raw).toLowerCase();
  return (VALID_CHANNELS as readonly string[]).includes(s) ? (s as DistributionChannel) : null;
}

/**
 * Returns true when running as a Steam Next Fest / web trial build (`?demo=1`, `VITE_DEMO_BUILD=1`,
 * or `VITE_DIST_CHANNEL=demo`).
 */
export function isDemoMode(
  env: ChannelEnv = readDefaultEnv(),
  search: string = readDefaultSearch(),
): boolean {
  if (hasDemoQueryParam(search)) return true;
  if (isTruthyFlag(env.VITE_DEMO_BUILD)) return true;
  if (parseExplicitChannel(env.VITE_DIST_CHANNEL) === 'demo') return true;
  return false;
}

/**
 * Resolves the active distribution channel from runtime platform, build environment, and URL query.
 *
 * Precedence:
 * 1. Demo mode (`?demo=1` or `VITE_DEMO_BUILD=1`) -> `'demo'`
 * 2. Explicit `VITE_DIST_CHANNEL` override -> validated channel
 * 3. Steam runtime (`platformKind === 'steam'` or `isSteam`) -> `'steam_buyout'`
 * 4. Desktop Electron build -> `'desktop_buyout'`
 * 5. Live payment gateway / native IAP (`VITE_PAY_API`, `VITE_NATIVE_IAP=1`, or `VITE_ENABLE_STORE_IAP=1`) -> `'mobile_iap'`
 * 6. Safe fallback for web/mobile without live payment -> `'web_free'` (progression-unlockable wardrobe, zero dead price tags)
 */
export function detectDistributionChannel(
  platformKind: RuntimeKind | 'steam' = detectRuntime(),
  env: ChannelEnv = readDefaultEnv(),
  search: string = readDefaultSearch(),
  opts?: { isSteam?: boolean },
): DistributionChannel {
  if (hasDemoQueryParam(search) || isTruthyFlag(env.VITE_DEMO_BUILD)) {
    return 'demo';
  }

  const explicit = parseExplicitChannel(env.VITE_DIST_CHANNEL);
  if (explicit) {
    return explicit;
  }

  const steam =
    platformKind === 'steam' ||
    opts?.isSteam === true ||
    (opts?.isSteam === undefined && platformKind === 'desktop' && isSteamRuntime());
  if (steam) {
    return 'steam_buyout';
  }

  if (platformKind === 'desktop') {
    return 'desktop_buyout';
  }

  const hasLivePayment =
    Boolean(clean(env.VITE_PAY_API)) ||
    isTruthyFlag(env.VITE_NATIVE_IAP) ||
    isTruthyFlag(env.VITE_ENABLE_STORE_IAP);
  if (hasLivePayment) {
    return 'mobile_iap';
  }

  return 'web_free';
}

const POLICIES: Record<DistributionChannel, ChannelPolicy> = {
  steam_buyout: {
    channel: 'steam_buyout',
    label: 'Steam 买断版',
    isBuyout: true,
    useWardrobeGallery: true,
    showPrices: false,
    showRestorePurchases: false,
    allowExternalRedeem: false,
    allowSupporterDlcCta: true,
    battlePassBuyoutMilestone: true,
    demoMaxAct: null,
    demoAllowedClasses: null,
    billingProviderLabel: 'Steam 买断收藏 · 全部外观可免费游玩解锁',
    refundNotice:
      '本作为纯单机买断体验，零内购、零广告、零数值付费。所有职业配色、光环、拖尾与称号均可通过成就、破晓战令、星辉币或深渊残片免费获取；DLC 退款遵循 Steam 商店退款政策。',
  },
  desktop_buyout: {
    channel: 'desktop_buyout',
    label: '桌面买断版',
    isBuyout: true,
    useWardrobeGallery: true,
    showPrices: false,
    showRestorePurchases: false,
    allowExternalRedeem: false,
    allowSupporterDlcCta: true,
    battlePassBuyoutMilestone: true,
    demoMaxAct: null,
    demoAllowedClasses: null,
    billingProviderLabel: '桌面单机收藏 · 全部外观可免费游玩解锁',
    refundNotice:
      '本作为纯单机买断体验，无内购弹窗与广告。全部外观、拖尾与破晓战令尊享轨均可通过游玩里程碑、星辉币或深渊残片解锁。',
  },
  mobile_iap: {
    channel: 'mobile_iap',
    label: '移动商店内购版',
    isBuyout: false,
    useWardrobeGallery: false,
    showPrices: true,
    showRestorePurchases: true,
    allowExternalRedeem: true,
    allowSupporterDlcCta: false,
    battlePassBuyoutMilestone: false,
    demoMaxAct: null,
    demoAllowedClasses: null,
    billingProviderLabel: 'StoreKit / Google Play Billing · 官方合规支付通道',
    refundNotice:
      '所有付费项 100% 仅含纯外观与季票外观轨，绝不出售任何战斗数值、装备或结晶；同类外观也可通过破晓战令积攒星辉币免费兑换。更换设备可点击「恢复购买」找回非消耗型外观权益，退款遵循 Apple App Store / Google Play 及相关法律政策。',
  },
  web_free: {
    channel: 'web_free',
    label: '破晓外观工坊版',
    isBuyout: false,
    useWardrobeGallery: true,
    showPrices: false,
    showRestorePurchases: false,
    allowExternalRedeem: false,
    allowSupporterDlcCta: true,
    battlePassBuyoutMilestone: true,
    demoMaxAct: null,
    demoAllowedClasses: null,
    billingProviderLabel: '外观工坊 · 成就与星辉币免费解锁',
    refundNotice:
      '当前渠道未启用现金内购，所有外观、武器光环、闪避/击杀拖尾与破晓战令均可通过游玩进度、星辉币或深渊残片免费解锁。',
  },
  demo: {
    channel: 'demo',
    label: 'Steam 新品节试玩版',
    isBuyout: false,
    useWardrobeGallery: true,
    showPrices: false,
    showRestorePurchases: false,
    allowExternalRedeem: false,
    allowSupporterDlcCta: true,
    battlePassBuyoutMilestone: true,
    demoMaxAct: 1,
    demoAllowedClasses: DEMO_ALLOWED_CLASSES,
    billingProviderLabel: '免费试玩版 · 存档 100% 继承至正式版',
    refundNotice:
      '试玩版开放 2 大初始职业与完整第一幕领主战，无任何内购。您的全部装备、天赋、破晓战令进度与外观收藏将 100% 无缝继承至正式版。',
  },
};

export function getChannelPolicy(channel: DistributionChannel): ChannelPolicy {
  return POLICIES[channel] ?? POLICIES.web_free;
}

export function isClassAllowedInChannel(channel: DistributionChannel, classId: ClassId): boolean {
  const allowed = getChannelPolicy(channel).demoAllowedClasses;
  if (!allowed) return true;
  return allowed.includes(classId);
}
