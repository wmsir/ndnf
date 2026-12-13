/**
 * 运行时商业化配置（构建时通过 .env / 环境变量注入，均为可选）：
 *
 * - VITE_REDEEM_PUBLIC_KEY：离线兑换码验签公钥（`npm run redeem:keygen` 生成）。不配置则兑换入口提示"未开放"。
 * - VITE_REDEEM_API：在线兑换接口地址。配置后优先走服务器核销（可做一码一次、跨设备找回）。
 * - VITE_STORE_URL：购买兑换码的店铺链接（发卡平台 / 小店等）。不配置则不显示"去购买"按钮。
 * - VITE_PAY_API：将来接入微信 / 支付宝时的下单服务地址。不配置则不显示在线支付按钮。
 * - VITE_ADS_PROVIDER：激励视频广告提供方。`mock` 为本地演示（仅开发测试用），不配置则不出现看广告入口。
 */
export interface MonetizationEnv {
  VITE_REDEEM_PUBLIC_KEY?: string;
  VITE_REDEEM_API?: string;
  VITE_STORE_URL?: string;
  VITE_PAY_API?: string;
  VITE_ADS_PROVIDER?: string;
}

const env: MonetizationEnv =
  (import.meta as unknown as { env?: MonetizationEnv }).env ?? {};

function clean(v: string | undefined): string {
  return typeof v === 'string' ? v.trim() : '';
}

function safeHttpsUrl(v: string | undefined): string {
  const s = clean(v);
  if (!s) return '';
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.hostname === 'localhost' || u.hostname === '127.0.0.1'
      ? u.toString()
      : '';
  } catch {
    return '';
  }
}

function adsProviderFromUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    return new URLSearchParams(window.location.search).get('ads') ?? '';
  } catch {
    return '';
  }
}

export const monetizationConfig = {
  redeemPublicKey: clean(env.VITE_REDEEM_PUBLIC_KEY),
  redeemApi: safeHttpsUrl(env.VITE_REDEEM_API),
  storeUrl: safeHttpsUrl(env.VITE_STORE_URL),
  payApi: safeHttpsUrl(env.VITE_PAY_API),
  /** `?ads=mock` only works in dev builds so real players never see the fake ad */
  adsProvider:
    clean(env.VITE_ADS_PROVIDER) ||
    ((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV ? adsProviderFromUrl() : ''),
};
