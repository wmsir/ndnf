/**
 * 商城目录：全部是外观 / 季票外观轨 / 便利特权，绝不出售任何影响战斗数值的东西（不卖结晶、金币、装备、祝福）。
 *
 * - Entitlement：玩家拥有的"权益"，存档里只记录 id。
 * - Product：可以购买（或兑换码激活）的商品，一个商品发放若干权益。
 * - 价格单位：人民币分（priceFen），仅用于已启用合规支付的渠道展示和下单。
 * - 注意：所有已有 codeIndex (1..6) 保持严格不变，确保历史兑换码与测试 100% 兼容。
 * - v2.0.0：全十职业外观支持，新增 6 位英雄专属典藏配色（0 RMB，支持星辉币 / 职业精通 / 战令解锁）。
 */
import type { ClassId } from '../types.ts';

export type EntitlementId =
  | 'perk_ad_free'
  | 'pass_premium'
  | 'title_pioneer'
  | 'title_walker'
  | 'title_conqueror'
  | 'title_sovereign'
  | 'title_collector'
  | 'skin_dawn'
  | 'skin_frost'
  | 'skin_venom'
  | 'skin_eclipse'
  | 'skin_ember'
  | 'skin_seraph'
  | 'aura_dawn'
  | 'aura_frost'
  | 'aura_jade'
  | 'aura_prism'
  | 'aura_crimson_eclipse'
  | 'aura_celestial'
  | 'trail_meteor'
  | 'trail_frost'
  | 'trail_void';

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
    tagline: '全十职业「破晓金」外观 · 金焰光环 · 先驱称号 · 含第1赛季尊享战令',
    contents: [
      '全十职业通用「破晓金」配色外观（含全部近战与远程英雄）',
      '「破晓金焰」全职业武器光环',
      '专属称号「破晓先驱」',
      '附赠「第一赛季 · 破晓远征」尊享战令轨解锁资格',
    ],
    priceFen: 1800,
    grants: ['perk_ad_free', 'pass_premium', 'skin_dawn', 'aura_dawn', 'title_pioneer'],
    codeIndex: 1,
    highlight: true,
  },
  {
    id: 'skin_frost_pack',
    name: '霜月配色包',
    tagline: '全十职业冰蓝配色外观',
    contents: ['全十职业通用「霜月」冰蓝配色外观（涵盖全部 10 位英雄）'],
    priceFen: 600,
    grants: ['skin_frost'],
    codeIndex: 2,
  },
  {
    id: 'skin_venom_pack',
    name: '翠毒配色包',
    tagline: '全十职业翠绿配色外观',
    contents: ['全十职业通用「翠毒」翠绿配色外观（涵盖全部 10 位英雄）'],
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
    tagline: '全套外观、光环、典藏称号与尊享战令，一次拥有',
    contents: [
      '包含破晓典藏外观包、霜月 / 翠毒配色包、星辉光环包全部内容（全十职业通用）',
      '附赠「第一赛季 · 破晓远征」尊享战令轨 + 限定称号「深渊典藏家」',
    ],
    priceFen: 3000,
    grants: [
      'perk_ad_free',
      'pass_premium',
      'title_pioneer',
      'title_collector',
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
  {
    id: 'battlepass_premium',
    name: '破晓季票尊享通行证',
    tagline: '解锁第一赛季 20 阶尊享外观轨：2 款典藏皮肤 · 3 款击杀/闪避拖尾 · 星穹圣辉光环',
    contents: [
      '立即激活「第一赛季 · 破晓远征」20 阶尊享外观轨（已达阶数立即可领）',
      '包含「永夜星穹」「破晓炽天使」配色、「星穹圣辉」光环与 3 款全特效拖尾',
      '累计可获 815 枚星辉币，用于在外观工坊自由兑换心仪藏品（100% 零数值付费）',
    ],
    priceFen: 2500,
    grants: ['pass_premium'],
    codeIndex: 6,
    highlight: true,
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
// Cosmetic definitions: 7 Universal Skins + 6 v2.0 Hero Signature Skins (10-Hero Support),
// 6 Custom Auras + Default, 4 Trails, 5 Titles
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
  /** Optional hero class affinity for v2.0 signature hero skins (0 RMB; Starlight / mastery unlockable). */
  heroClassId?: ClassId;
  /** Always 0 RMB for progression / Starlight / mastery unlockable hero skins. */
  priceCny?: 0;
  /** Suggested Starlight Token workshop cost (pure cosmetic currency). */
  starlightCost?: number;
  /** Suggested class mastery level milestone for free unlock. */
  masteryUnlockLevel?: number;
}

/** 7 universal palette skins usable by every one of the 10 heroes. */
export const UNIVERSAL_SKINS: SkinDef[] = [
  { id: 'default', name: '原初', hueDeg: 0, saturation: 1, brightness: 1, requires: null, swatch: '#8e6c38', priceCny: 0 },
  { id: 'dawn', name: '破晓金', hueDeg: 38, saturation: 1.15, brightness: 1.08, requires: 'skin_dawn', swatch: '#ffc24a', priceCny: 0, starlightCost: 140 },
  { id: 'frost', name: '霜月', hueDeg: 185, saturation: 0.95, brightness: 1.05, requires: 'skin_frost', swatch: '#6fd8ff', priceCny: 0, starlightCost: 90 },
  { id: 'venom', name: '翠毒', hueDeg: 105, saturation: 1.1, brightness: 1, requires: 'skin_venom', swatch: '#52e088', priceCny: 0, starlightCost: 90 },
  { id: 'ember', name: '炽炎余烬', hueDeg: -18, saturation: 1.28, brightness: 1.06, requires: 'skin_ember', swatch: '#ff6a3d', priceCny: 0, starlightCost: 110 },
  { id: 'eclipse', name: '永夜星穹', hueDeg: 262, saturation: 1.18, brightness: 0.96, requires: 'skin_eclipse', swatch: '#b97aff', priceCny: 0, starlightCost: 160 },
  { id: 'seraph', name: '破晓炽天使', hueDeg: 48, saturation: 1.25, brightness: 1.18, requires: 'skin_seraph', swatch: '#fff0a8', priceCny: 0, starlightCost: 220 },
];

/** 6 bespoke v2.0 hero signature skins (0 RMB; unlocked via Starlight / Mastery / Battle Pass palettes). */
export const HERO_SIGNATURE_SKINS: SkinDef[] = [
  {
    id: 'gunner_starburst',
    name: '赤星突击',
    hueDeg: -12,
    saturation: 1.24,
    brightness: 1.1,
    requires: 'skin_ember',
    swatch: '#ff5d47',
    heroClassId: 'gunner',
    priceCny: 0,
    starlightCost: 110,
    masteryUnlockLevel: 3,
  },
  {
    id: 'assassin_nightshade',
    name: '织夜幽影',
    hueDeg: 278,
    saturation: 1.25,
    brightness: 0.94,
    requires: 'skin_eclipse',
    swatch: '#a855f7',
    heroClassId: 'assassin',
    priceCny: 0,
    starlightCost: 160,
    masteryUnlockLevel: 3,
  },
  {
    id: 'paladin_solaris',
    name: '烈阳圣誓',
    hueDeg: 42,
    saturation: 1.22,
    brightness: 1.14,
    requires: 'skin_dawn',
    swatch: '#ffd966',
    heroClassId: 'paladin',
    priceCny: 0,
    starlightCost: 140,
    masteryUnlockLevel: 3,
  },
  {
    id: 'brawler_magma',
    name: '熔核铁拳',
    hueDeg: -26,
    saturation: 1.32,
    brightness: 1.04,
    requires: 'skin_ember',
    swatch: '#ff7b2e',
    heroClassId: 'brawler',
    priceCny: 0,
    starlightCost: 110,
    masteryUnlockLevel: 3,
  },
  {
    id: 'archer_zephyr',
    name: '苍岚游隼',
    hueDeg: 158,
    saturation: 1.16,
    brightness: 1.06,
    requires: 'skin_venom',
    swatch: '#34d399',
    heroClassId: 'archer',
    priceCny: 0,
    starlightCost: 90,
    masteryUnlockLevel: 3,
  },
  {
    id: 'mecha_valkyrie',
    name: '极光泰坦',
    hueDeg: 196,
    saturation: 1.18,
    brightness: 1.1,
    requires: 'skin_frost',
    swatch: '#38bdf8',
    heroClassId: 'mecha',
    priceCny: 0,
    starlightCost: 90,
    masteryUnlockLevel: 3,
  },
];

/** Complete skin catalog (7 universal skins + 6 v2.0 hero signature skins). */
export const SKINS: SkinDef[] = [...UNIVERSAL_SKINS, ...HERO_SIGNATURE_SKINS];

/** Returns the skins applicable to a given hero class (7 universal + any hero signature skin). */
export function getSkinsForClass(classId: ClassId): SkinDef[] {
  return SKINS.filter((s) => !s.heroClassId || s.heroClassId === classId);
}

export interface AuraDef {
  id: string;
  name: string;
  /** Hex colour, or null for the animated prism / default enhance colour */
  color: string | null;
  requires: EntitlementId | null;
}

export const AURAS: AuraDef[] = [
  { id: 'default', name: '强化光效（默认）', color: null, requires: null },
  { id: 'dawn', name: '破晓金焰', color: '#ffb83d', requires: 'aura_dawn' },
  { id: 'frost', name: '寒星', color: '#7fe3ff', requires: 'aura_frost' },
  { id: 'jade', name: '翡翠', color: '#5cf0a0', requires: 'aura_jade' },
  { id: 'prism', name: '虹彩', color: null, requires: 'aura_prism' },
  { id: 'crimson_eclipse', name: '绯红蚀月', color: '#ff3b6b', requires: 'aura_crimson_eclipse' },
  { id: 'celestial', name: '星穹圣辉', color: '#d9b8ff', requires: 'aura_celestial' },
];

export interface TrailDef {
  id: string;
  name: string;
  desc: string;
  primaryColor: string;
  secondaryColor: string;
  requires: EntitlementId | null;
}

export const TRAILS: TrailDef[] = [
  {
    id: 'default',
    name: '默认',
    desc: '经典残影流光，无额外拖尾特效',
    primaryColor: '#c9b896',
    secondaryColor: '#6f627e',
    requires: null,
  },
  {
    id: 'trail_meteor',
    name: '烈焰星陨',
    desc: '闪避与连杀时迸发炽金陨星火星拖尾',
    primaryColor: '#ff7a29',
    secondaryColor: '#ffe066',
    requires: 'trail_meteor',
  },
  {
    id: 'trail_frost',
    name: '冰晶碎影',
    desc: '瞬闪掠过留下霜蓝棱镜冰屑与极光残影',
    primaryColor: '#56d8ff',
    secondaryColor: '#d9f7ff',
    requires: 'trail_frost',
  },
  {
    id: 'trail_void',
    name: '虚空雷鸣',
    desc: '暗紫裂隙电弧随位移与击杀炸裂涌动',
    primaryColor: '#b55cff',
    secondaryColor: '#63e6ff',
    requires: 'trail_void',
  },
];

export interface TitleDef {
  id: string;
  name: string;
  color: string;
  requires: EntitlementId;
}

export const TITLES: TitleDef[] = [
  { id: 'pioneer', name: '破晓先驱', color: '#ffc24a', requires: 'title_pioneer' },
  { id: 'title_walker', name: '破晓行者', color: '#88e3ff', requires: 'title_walker' },
  { id: 'title_conqueror', name: '苍穹征服者', color: '#ff8a5c', requires: 'title_conqueror' },
  { id: 'title_sovereign', name: '破晓之主', color: '#ffe885', requires: 'title_sovereign' },
  { id: 'title_collector', name: '深渊典藏家', color: '#d89bff', requires: 'title_collector' },
];

/**
 * Pure cosmetic workshop costs in Starlight Tokens (earned via Dawn Battle Pass).
 * Lets F2P & buyout players craft any locked cosmetic through play, while payers fast-track.
 */
export const STARLIGHT_COSMETIC_COSTS: Partial<Record<EntitlementId, number>> = {
  skin_frost: 90,
  skin_venom: 90,
  skin_ember: 110,
  skin_dawn: 140,
  skin_eclipse: 160,
  skin_seraph: 220,
  aura_frost: 80,
  aura_jade: 100,
  aura_dawn: 120,
  aura_crimson_eclipse: 130,
  aura_prism: 160,
  aura_celestial: 180,
  trail_frost: 110,
  trail_meteor: 130,
  trail_void: 180,
  title_walker: 60,
  title_pioneer: 90,
  title_conqueror: 120,
  title_sovereign: 160,
  title_collector: 200,
};
