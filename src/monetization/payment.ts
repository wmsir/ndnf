/**
 * 支付适配层。当前只启用"兑换码"渠道；微信支付 / 支付宝预留了统一接口，
 * 等有了下单服务（VITE_PAY_API）后按 MONETIZATION.md 的约定实现服务端即可开启，
 * 游戏内代码无需再改。游戏端永远不接触商户密钥，只负责发起订单和查询结果。
 */
import { monetizationConfig } from './config.ts';

export type PaymentChannel = 'redeem_code' | 'wechat_pay' | 'alipay';

export type PurchaseResult =
  | { ok: true; productId: string; orderId: string }
  | { ok: false; error: string; cancelled?: boolean };

export interface PaymentProvider {
  channel: PaymentChannel;
  label: string;
  isAvailable(): boolean;
  /** Starts a purchase. The redeem-code channel has no purchase step (handled by redeemCode). */
  purchase?(productId: string): Promise<PurchaseResult>;
}

const redeemProvider: PaymentProvider = {
  channel: 'redeem_code',
  label: '兑换码',
  isAvailable: () => true,
};

/**
 * Generic H5 checkout against your own order service:
 *   POST {payApi}/orders { productId, channel } → { orderId, payUrl }
 *   GET  {payApi}/orders/{orderId}              → { status: 'pending' | 'paid' | 'closed', productId }
 * The player is sent to `payUrl` (WeChat H5 / Alipay wap page) in a new window, then the
 * game polls the order until it is paid. Entitlements are granted only after `paid`.
 */
function createServerCheckout(channel: 'wechat_pay' | 'alipay', label: string): PaymentProvider {
  return {
    channel,
    label,
    isAvailable: () => Boolean(monetizationConfig.payApi),
    async purchase(productId: string): Promise<PurchaseResult> {
      const api = monetizationConfig.payApi;
      if (!api) return { ok: false, error: `${label}暂未开通` };
      try {
        const created = await fetch(`${api.replace(/\/$/, '')}/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ productId, channel }),
        });
        const order = (await created.json()) as { orderId?: string; payUrl?: string; error?: string };
        if (!created.ok || !order.orderId || !order.payUrl) {
          return { ok: false, error: order.error || '下单失败，请稍后再试' };
        }
        const payUrl = new URL(order.payUrl);
        if (payUrl.protocol !== 'https:') return { ok: false, error: '支付地址不安全，已取消' };
        window.open(payUrl.toString(), '_blank', 'noopener');
        for (let i = 0; i < 90; i++) {
          await new Promise((r) => setTimeout(r, 2000));
          const st = await fetch(`${api.replace(/\/$/, '')}/orders/${encodeURIComponent(order.orderId)}`);
          const data = (await st.json()) as { status?: string; productId?: string };
          if (data.status === 'paid') {
            return { ok: true, orderId: order.orderId, productId: data.productId ?? productId };
          }
          if (data.status === 'closed') return { ok: false, error: '订单已关闭', cancelled: true };
        }
        return { ok: false, error: '暂未查询到支付结果，如已付款请稍后在商城点击"恢复购买"' };
      } catch {
        return { ok: false, error: '网络异常，支付未完成' };
      }
    },
  };
}

export const PAYMENT_PROVIDERS: PaymentProvider[] = [
  redeemProvider,
  createServerCheckout('wechat_pay', '微信支付'),
  createServerCheckout('alipay', '支付宝'),
];

export function getOnlinePaymentProviders(): PaymentProvider[] {
  return PAYMENT_PROVIDERS.filter((p) => p.channel !== 'redeem_code' && p.isAvailable());
}
