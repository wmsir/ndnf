import type { SaveData } from '../types.ts';
import { getProductByCodeIndex, PRODUCT_MAP, type ProductDef } from './catalog.ts';
import { grantProduct } from './entitlements.ts';
import { monetizationConfig } from './config.ts';
import { verifyRedeemCode } from './redeem-code.ts';

export type RedeemOutcome =
  | { ok: true; save: SaveData; product: ProductDef }
  | { ok: false; error: string };

export interface RedeemOptions {
  publicKey?: string;
  apiUrl?: string;
  fetchImpl?: typeof fetch;
}

/**
 * Redeems a code and returns the updated save. Uses the online API when one is configured
 * (server-side one-time use), otherwise verifies the offline signed code locally.
 */
export async function redeemCode(
  save: SaveData,
  rawCode: string,
  opts: RedeemOptions = {},
): Promise<RedeemOutcome> {
  const code = rawCode.trim();
  if (!code) return { ok: false, error: '请输入兑换码' };
  const apiUrl = opts.apiUrl ?? monetizationConfig.redeemApi;
  if (apiUrl) return redeemOnline(save, code, apiUrl, opts.fetchImpl ?? fetch);

  const res = await verifyRedeemCode(code, opts.publicKey ?? monetizationConfig.redeemPublicKey);
  if (!res.ok) return res;
  const { payload } = res;
  if (save.redeemedCodeIds.includes(payload.codeId)) {
    return { ok: false, error: '该兑换码已在本设备使用过' };
  }
  const product = getProductByCodeIndex(payload.productIndex);
  if (!product) return { ok: false, error: '兑换码对应的商品不存在，请更新游戏' };
  const granted = grantProduct(save, product.id);
  return {
    ok: true,
    product,
    save: { ...granted, redeemedCodeIds: [...save.redeemedCodeIds, payload.codeId] },
  };
}

/**
 * Online redemption contract (see MONETIZATION.md):
 *   POST {apiUrl}  body: { code }  →  200 { ok: true, productId, codeId } | { ok: false, error }
 */
async function redeemOnline(
  save: SaveData,
  code: string,
  apiUrl: string,
  fetchImpl: typeof fetch,
): Promise<RedeemOutcome> {
  try {
    const res = await fetchImpl(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      productId?: string;
      codeId?: string;
      error?: string;
    };
    if (!res.ok || !data.ok || !data.productId) {
      return { ok: false, error: data.error || '兑换失败，请稍后再试' };
    }
    const product = PRODUCT_MAP[data.productId];
    if (!product) return { ok: false, error: '兑换码对应的商品不存在，请更新游戏' };
    const granted = grantProduct(save, product.id);
    const codeId = data.codeId ?? '';
    return {
      ok: true,
      product,
      save: {
        ...granted,
        redeemedCodeIds:
          codeId && !save.redeemedCodeIds.includes(codeId)
            ? [...save.redeemedCodeIds, codeId]
            : save.redeemedCodeIds,
      },
    };
  } catch {
    return { ok: false, error: '网络异常，兑换未完成，请检查网络后重试' };
  }
}

export function isRedeemEnabled(): boolean {
  return Boolean(monetizationConfig.redeemApi || monetizationConfig.redeemPublicKey);
}
