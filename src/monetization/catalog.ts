/**
 * 商城目录：全部是外观 / 便利特权，不出售任何影响战斗数值的东西（不卖结晶、金币、装备、祝福）。
 *
 * - Entitlement：玩家拥有的"权益"，存档里只记录 id。
 * - Product：可以购买（或兑换码激活）的商品，一个商品发放若干权益。
 * - 价格单位：人民币分（priceFen），仅用于展示和未来接入微信/支付宝下单。
 */

export type EntitlementId =
  | 'perk_ad_free'
  | 'title_pioneer'
  | 'skin_dawn'
  | 'skin_frost'
  | 'skin_venom'
  | 'aura_dawn'
  | 'aura_frost'
  | 'aura_jade'
  | 'aura_prism';

export interface ProductDef {
  id: string;
  name: string;
  /** 简短卖点，展示在商城卡片上 */
  tagline: string;
  /** 详细内容列表 */
  contents: string[];
  priceFen: number;
  grants: EntitlementId[];
  /** 兑换码里用 1 个字节表示商品，发码脚本依赖此编号，已发出的编号不要改动 */
  codeIndex: number;
  highlight?: boolean;
}

export const PRODUCTS: ProductDef[] = [
  {
    id: 'supporter_pack',
    name: '破晓典藏外观包',
    tagline: '四职业「破晓金」外观 · 金焰武器光环 · 先驱称号',
    contents: [
      '四职业（猩红断刃 / 流光剑客 / 虚咒术士 / 霜戟守望）「破晓金」配色外观',
      '「破晓金焰」全职业武器光环',
      '专属称号「破晓先驱」',
    ],
    priceFen: 1800,
    grants: ['perk_ad_free', 'skin_dawn', 'aura_dawn', 'title_pioneer'],
    codeIndex: 1,
    highlight: true,
  },
  {
    id: 'skin_frost_pack',
    name: '霜月配色包',
    tagline: '全四职业冰蓝配色外观',
    contents: ['猩红断刃 / 流光剑客 / 虚咒术士 / 霜戟守望「霜月」配色外观'],
    priceFen: 600,
    grants: ['skin_frost'],
    codeIndex: 2,
  },
  {
    id: 'skin_venom_pack',
    name: '翠毒配色包',
    tagline: '全四职业翠绿配色外观',
    contents: ['猩红断刃 / 流光剑客 / 虚咒术士 / 霜戟守望「翠毒」配色外观'],
    priceFen: 600,
    grants: ['skin_venom'],
    codeIndex: 3,
  },
  {
    id: 'aura_pack',
    name: '星辉光环包',
    tagline: '3 款武器光环，未强化也能显示',
    contents: ['「寒星」冰蓝光环', '「翡翠」翠绿光环', '「虹彩」流转光环'],
    priceFen: 1200,
    grants: ['aura_frost', 'aura_jade', 'aura_prism'],
    codeIndex: 4,
  },
  {
    id: 'collector_bundle',
    name: '典藏全收集',
    tagline: '以上全部外观、光环与称号，一次拥有',
    contents: ['包含破晓典藏外观包、霜月 / 翠毒配色包、星辉光环包全部内容（全四职业通用）'],
    priceFen: 3000,
    grants: [
      'perk_ad_free',
      'title_pioneer',
      'skin_dawn',
      'skin_frost',
      'skin_venom',
      'aura_dawn',
      'aura_frost',
      'aura_jade',
      'aura_prism',
    ],
    codeIndex: 5,
  },
];

export const PRODUCT_MAP: Record<string, ProductDef> = Object.fromEntries(
  PRODUCTS.map((p) => [p.id, p]),
);

export function getProductByCodeIndex(index: number): ProductDef | undefined {
  return PRODUCTS.find((p) => p.codeIndex === index);
}

export function formatPrice(fen: number): string {
  const yuan = fen / 100;
  return `¥${Number.isInteger(yuan) ? yuan : yuan.toFixed(2)}`;
}

// ----------------------------------------------------------------------------
// Cosmetic definitions
// ----------------------------------------------------------------------------

export interface SkinDef {
  id: string;
  name: string;
  /** Hue rotation in degrees applied to the hero sprite pixels */
  hueDeg: number;
  /** Saturation multiplier (1 = unchanged) */
  saturation: number;
  /** Brightness multiplier (1 = unchanged) */
  brightness: number;
  requires: EntitlementId | null;
  swatch: string;
}

export const SKINS: SkinDef[] = [
  { id: 'default', name: '原初', hueDeg: 0, saturation: 1, brightness: 1, requires: null, swatch: '#8e6c38' },
  { id: 'dawn', name: '破晓金', hueDeg: 38, saturation: 1.15, brightness: 1.08, requires: 'skin_dawn', swatch: '#ffc24a' },
  { id: 'frost', name: '霜月', hueDeg: 185, saturation: 0.95, brightness: 1.05, requires: 'skin_frost', swatch: '#6fd8ff' },
  { id: 'venom', name: '翠毒', hueDeg: 105, saturation: 1.1, brightness: 1, requires: 'skin_venom', swatch: '#52e088' },
];

export interface AuraDef {
  id: string;
  name: string;
  /** Hex colour, or null for the animated prism */
  color: string | null;
  requires: EntitlementId | null;
}

export const AURAS: AuraDef[] = [
  { id: 'default', name: '强化光效（默认）', color: null, requires: null },
  { id: 'dawn', name: '破晓金焰', color: '#ffb83d', requires: 'aura_dawn' },
  { id: 'frost', name: '寒星', color: '#7fe3ff', requires: 'aura_frost' },
  { id: 'jade', name: '翡翠', color: '#5cf0a0', requires: 'aura_jade' },
  { id: 'prism', name: '虹彩', color: null, requires: 'aura_prism' },
];

export interface TitleDef {
  id: string;
  name: string;
  color: string;
  requires: EntitlementId;
}

export const TITLES: TitleDef[] = [
  { id: 'pioneer', name: '破晓先驱', color: '#ffc24a', requires: 'title_pioneer' },
];
