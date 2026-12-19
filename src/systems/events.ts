import type { Rarity } from '../types.ts';
import { createSeededRng, hashDateSeed } from './map.ts';
import { discountedPrice } from './progression.ts';

// ============================================================================
// 随机事件房 · Event rooms
// A '❓ 未知事件' map node rolls one of these events. The event and every
// gamble are seeded from the map seed + node id, so a daily or weekly seed
// gives every player the same event and the same luck, and reloading the page
// can't re-roll a bad outcome.
// ============================================================================

export type MapEventId =
  | 'wandering_merchant'
  | 'gamble'
  | 'blood_pact'
  | 'chest'
  | 'lost_adventurer'
  | 'abyss_spring'
  | 'black_market_box'
  | 'blood_trial_stele'
  | 'shattered_star_forge'
  | 'chrono_traveler'
  | 'chain_forge_oath'
  | 'chain_star_atlas'
  | 'chain_cursed_vault'
  | 'cursed_relic_altar';

export interface EventContext {
  act: number;
  gold: number;
  /** Optional current run crystals for crystal-trading events (falls back to gold if omitted). */
  crystals?: number;
  hpRatio: number;
  potions: { hp: number; mp: number };
  potionMax: number;
  /** Camp merchant-hall discount (0..0.2) */
  shopDiscount: number;
  /** 绝路之契: revive coins can't be bought */
  noRevive?: boolean;
  /** Multi-act event chain flags persisted across acts within a run */
  eventFlags?: string[];
}

export interface EventOptionView {
  id: string;
  label: string;
  desc: string;
  /** Why the option can't be taken right now, or null */
  disabled: string | null;
}

export interface EventView {
  id: MapEventId;
  name: string;
  icon: string;
  text: string;
  options: EventOptionView[];
}

export interface EventOutcome {
  gold: number;
  crystals: number;
  shards: number;
  /** Added to the run's HP ratio (negative = cost) */
  hpRatio: number;
  potions: { hp: number; mp: number };
  reviveCoins: number;
  /** Optional fate reroll dice delta granted by special events */
  rerolls?: number;
  /** Optional permanent in-run attack bonus delta granted by forge events */
  campBonusAtkPct?: number;
  /** Optional boon rarity boost hint when followUp === 'boon_draft' */
  boonRarityBonus?: number;
  /** Optional event chain flag to set on the active run */
  setFlag?: string;
  /** When true, prompts/grants a Cursed or Epic Relic draft */
  grantRelic?: boolean;
  /** Optional Reforge Cores awarded by ancient forge chain events */
  reforgeCores?: number;
  followUp: 'boon_draft' | 'equipment' | null;
  equipmentRarity?: Rarity;
  message: string;
  tone: 'info' | 'boon' | 'epic' | 'warn';
}

export const MAP_EVENT_IDS: MapEventId[] = [
  'wandering_merchant',
  'gamble',
  'blood_pact',
  'chest',
  'lost_adventurer',
  'abyss_spring',
  'black_market_box',
  'blood_trial_stele',
  'shattered_star_forge',
  'chrono_traveler',
  'chain_forge_oath',
  'chain_star_atlas',
  'chain_cursed_vault',
  'cursed_relic_altar',
];

const MIN_HP_AFTER = 0.05;

function emptyOutcome(message: string, tone: EventOutcome['tone'] = 'info'): EventOutcome {
  return { gold: 0, crystals: 0, shards: 0, hpRatio: 0, potions: { hp: 0, mp: 0 }, reviveCoins: 0, followUp: null, message, tone };
}

function eventRng(mapSeed: number, nodeId: string, salt = ''): () => number {
  return createSeededRng(hashDateSeed(`abyss_event_${mapSeed}_${nodeId}_${salt}`));
}

/** Which event a node holds. Deterministic for a map seed and node. */
export function pickEvent(
  mapSeed: number,
  nodeId: string,
  opts?: { act?: number; eventFlags?: string[] },
): MapEventId {
  const rng = eventRng(mapSeed, nodeId);
  if (opts && (opts.act ?? 1) >= 3 && opts.eventFlags && opts.eventFlags.length > 0 && rng() < 0.45) {
    if (opts.eventFlags.includes('oath_forge_signed') && !opts.eventFlags.includes('oath_forge_done')) {
      return 'chain_forge_oath';
    }
    if (opts.eventFlags.includes('atlas_decoded') && !opts.eventFlags.includes('atlas_done')) {
      return 'chain_star_atlas';
    }
    if (opts.eventFlags.includes('vault_key_taken') && !opts.eventFlags.includes('vault_done')) {
      return 'chain_cursed_vault';
    }
  }
  return MAP_EVENT_IDS[Math.floor(rng() * MAP_EVENT_IDS.length) % MAP_EVENT_IDS.length];
}

function prices(ctx: EventContext) {
  return {
    potions: discountedPrice(120, ctx.shopDiscount),
    revive: discountedPrice(200, ctx.shopDiscount),
    blindBox: discountedPrice(150, ctx.shopDiscount),
    chronoCrystals: Math.max(10, Math.round(20 * (1 - ctx.shopDiscount))),
    chronoGoldFallback: discountedPrice(140, ctx.shopDiscount),
  };
}

function needGold(ctx: EventContext, n: number): string | null {
  return ctx.gold >= n ? null : `金币不足（需要 ${n}）`;
}
function needCrystals(ctx: EventContext, n: number): string | null {
  return (ctx.crystals ?? 0) >= n ? null : `深渊结晶不足（需要 ${n}）`;
}
function needHp(ctx: EventContext, cost: number): string | null {
  return ctx.hpRatio - cost >= MIN_HP_AFTER ? null : '生命太低，承受不起';
}
function needPotion(ctx: EventContext): string | null {
  return ctx.potions.hp >= 1 ? null : '没有生命药剂';
}

const LEAVE: Omit<EventOptionView, 'disabled'> = { id: 'leave', label: '离开', desc: '什么也不做，继续前进。' };

export function describeEvent(id: MapEventId, ctx: EventContext): EventView {
  const p = prices(ctx);
  const opts = (list: Array<Omit<EventOptionView, 'disabled'> & { disabled?: string | null }>): EventOptionView[] =>
    [...list, { ...LEAVE, disabled: null }].map((o) => ({ ...o, disabled: o.disabled ?? null }));
  switch (id) {
    case 'wandering_merchant':
      return {
        id,
        name: '流浪商人',
        icon: '🧳',
        text: '一个背着巨大行囊的商人在岔路口歇脚，见你走来便摊开了货物。',
        options: opts([
          {
            id: 'potions',
            label: `买 2 瓶生命药剂（${p.potions} 金币）`,
            desc: '药剂数可以超过上限 2 瓶。',
            disabled: ctx.potions.hp >= ctx.potionMax + 2 ? '生命药剂已经带满了' : needGold(ctx, p.potions),
          },
          { id: 'revive', label: `买 1 枚复活币（${p.revive} 金币）`, desc: '倒下时可原地满血复活。', disabled: ctx.noRevive ? '绝路之契：本局不能获得复活币' : needGold(ctx, p.revive) },
        ]),
      };
    case 'gamble':
      return {
        id,
        name: '赌命祭坛',
        icon: '🎲',
        text: '祭坛上刻着两枚骰子的图案，低语声邀你下注。',
        options: opts([
          { id: 'gold', label: '押 100 金币', desc: '一半机会拿回 250 金币，一半机会全输。', disabled: needGold(ctx, 100) },
          { id: 'blood', label: '献出 15% 生命', desc: '60% 机会获得一次祝福选择，否则白流血。', disabled: needHp(ctx, 0.15) },
        ]),
      };
    case 'blood_pact':
      return {
        id,
        name: '血契石碑',
        icon: '🩸',
        text: '石碑渗出暗红的光，承诺用鲜血换取古老的遗物。',
        options: opts([
          { id: 'relic', label: '献出 30% 生命', desc: `换一件${ctx.act >= 3 ? '神话' : '史诗'}品质装备。`, disabled: needHp(ctx, 0.3) },
          { id: 'potion', label: '献上 1 瓶生命药剂', desc: '换 6 个深渊残片。', disabled: needPotion(ctx) },
        ]),
      };
    case 'chest':
      return {
        id,
        name: '神秘宝箱',
        icon: '🎁',
        text: '角落里有一只没上锁的宝箱，箱盖缝里透出金光，也可能是陷阱。',
        options: opts([{ id: 'open', label: '打开宝箱', desc: '七成是金币和残片，三成会触发陷阱扣 20% 生命。', disabled: needHp(ctx, 0.2) }]),
      };
    case 'lost_adventurer':
      return {
        id,
        name: '迷途冒险者',
        icon: '🧭',
        text: '一个受伤的冒险者靠在墙边，说愿意用见闻换一点帮助。',
        options: opts([
          { id: 'heal', label: '送他 1 瓶生命药剂', desc: '他回赠 25 深渊结晶和 4 个残片。', disabled: needPotion(ctx) },
          { id: 'pay', label: '付 80 金币请他指点', desc: '获得一次祝福选择。', disabled: needGold(ctx, 80) },
        ]),
      };
    case 'abyss_spring':
      return {
        id,
        name: '深渊之泉',
        icon: '⛲',
        text: '幽蓝的泉水静静流淌，散发着让人安心的气息。',
        options: opts([
          { id: 'drink', label: '饮下泉水', desc: '恢复 40% 生命。', disabled: ctx.hpRatio >= 0.999 ? '生命已满' : null },
          {
            id: 'fill',
            label: '灌满药瓶',
            desc: '生命、魔力药剂各 +1。',
            disabled: ctx.potions.hp >= ctx.potionMax + 2 && ctx.potions.mp >= ctx.potionMax + 2 ? '药剂已经带满了' : null,
          },
        ]),
      };
    case 'black_market_box': {
      const freeCrystals = 16 + ctx.act * 6;
      const highTierName = ctx.act >= 3 ? '太初' : '秘典';
      return {
        id,
        name: '黑市盲盒商',
        icon: '📦',
        text: '戴着鸦羽面具的黑市商轻敲紫檀木匣：“一箱定乾坤，敢拆吗？或者拿点结晶就走。”',
        options: opts([
          {
            id: 'mystery_box',
            label: `开启神秘盲盒（${p.blindBox} 金币）`,
            desc: `75% 概率开出${highTierName}品质装备，25% 概率开出圣遗装备并返还 60 金币。`,
            disabled: needGold(ctx, p.blindBox),
          },
          {
            id: 'free_crystals',
            label: `婉拒盲盒，收下见面礼`,
            desc: `无损获得 ${freeCrystals} 深渊结晶。`,
            disabled: null,
          },
        ]),
      };
    }
    case 'blood_trial_stele': {
      const rewardShards = 5 + ctx.act * 2;
      return {
        id,
        name: '染血试炼碑',
        icon: '🗿',
        text: '暗红旧血沿石碑纹路渗出，低沉回响在耳畔响起：“献上四分之一生机，换取秘典赐福与古碑残片；或净化碑面疗愈己身。”',
        options: opts([
          {
            id: 'sacrifice',
            label: '献祭 25% 生命接受试炼',
            desc: `立即触发高阶祝福选择（含秘典/双神概率提升），并获 ${rewardShards} 个深渊残片。`,
            disabled: needHp(ctx, 0.25),
          },
          {
            id: 'cleanse',
            label: '净化碑面汲取微光',
            desc: '恢复 35% 最大生命，并额外获得 10 深渊结晶。',
            disabled: null,
          },
        ]),
      };
    }
    case 'shattered_star_forge': {
      const salvageShards = 5 + ctx.act;
      const salvageGold = 60 + ctx.act * 25;
      return {
        id,
        name: '残破星锻炉',
        icon: '⚒️',
        text: '一座仍在跃动星火的古代锻炉矗立于废墟中央，炉膛尚余最后一次重铸的余温。',
        options: opts([
          {
            id: 'star_temper',
            label: '投入星火强行淬炼（免费）',
            desc: '70% 概率本局攻击力 +18% 并赠 +1 次命运重骰；30% 概率星火反噬扣 12% 生命（仍获 +8% 攻击力）。',
            disabled: needHp(ctx, 0.12),
          },
          {
            id: 'salvage',
            label: '拆解炉芯回收材料',
            desc: `稳妥获得 ${salvageShards} 个深渊残片与 ${salvageGold} 金币。`,
            disabled: null,
          },
        ]),
      };
    }
    case 'chrono_traveler': {
      const useCrystals = ctx.crystals !== undefined;
      const tradeLabel = useCrystals
        ? `支付 ${p.chronoCrystals} 深渊结晶换取命运筹码`
        : `支付 ${p.chronoGoldFallback} 金币换取命运筹码`;
      const tradeDesc = ctx.noRevive
        ? '获得 +3 次命运重骰与 +5 个深渊残片（绝路之契下不提供复活币）。'
        : '获得 +3 次命运重骰与 +1 枚深渊复活币。';
      const fullAll =
        ctx.hpRatio >= 0.999 &&
        ctx.potions.hp >= ctx.potionMax + 2 &&
        ctx.potions.mp >= ctx.potionMax + 2;
      return {
        id,
        name: '时空旅商',
        icon: '⏳',
        text: '身披星砂斗篷的旅者自裂隙步出，手中沙漏缓缓倒流：“用结晶换取逆转命运的筹码，或补满你的随身药剂。”',
        options: opts([
          {
            id: 'fate_bundle',
            label: tradeLabel,
            desc: tradeDesc,
            disabled: useCrystals
              ? needCrystals(ctx, p.chronoCrystals)
              : needGold(ctx, p.chronoGoldFallback),
          },
          {
            id: 'potion_refill',
            label: '稳妥补给：灌满随身药剂',
            desc: '生命药剂 +2、魔力药剂 +2，并恢复 20% 生命。',
            disabled: fullAll ? '生命与药剂均已带满' : null,
          },
        ]),
      };
    }
    case 'chain_forge_oath': {
      const hasOath = Boolean(ctx.eventFlags?.includes('oath_forge_signed'));
      const done = Boolean(ctx.eventFlags?.includes('oath_forge_done'));
      if (hasOath && !done && ctx.act >= 3) {
        return {
          id,
          name: '古炉誓约 · 终章回响',
          icon: '🔥',
          text: '你随身携带的星锻火种与深层古炉共鸣！炽白火柱冲天而起，誓约终于迎来兑现。',
          options: opts([
            {
              id: 'claim_oath',
              label: '兑现古炉誓约（免费）',
              desc: '获得 1 件太初神话装备、本局攻击力 +18% 以及 2 枚词条重铸核心！',
              disabled: null,
            },
          ]),
        };
      }
      return {
        id,
        name: '古炉誓约 · 初燃',
        icon: '⚒️',
        text: '一名失明的矮人铁匠守护着将熄的星火炉：“立下护火誓约，第 3 幕之后古炉将为你锻出太初神兵。”',
        options: opts([
          {
            id: 'sign_oath',
            label: '献出 100 金币点燃星火誓约',
            desc: '立下誓约：立刻获得本局攻击力 +10% 与 1 枚重铸核心，后续幕次可兑现太初大奖。',
            disabled: needGold(ctx, 100),
          },
          {
            id: 'take_embers',
            label: '只取走炉边余烬',
            desc: '无损获得 6 个深渊残片与 15 深渊结晶。',
            disabled: null,
          },
        ]),
      };
    }
    case 'chain_star_atlas': {
      const decoded = Boolean(ctx.eventFlags?.includes('atlas_decoded'));
      const done = Boolean(ctx.eventFlags?.includes('atlas_done'));
      if (decoded && !done && ctx.act >= 3) {
        return {
          id,
          name: '星图秘库 · 坐标重现',
          icon: '🌌',
          text: '早先破译的星图残页在此刻亮起！一道隐秘星门为你敞开，古老遗物与神恩在其中闪耀。',
          options: opts([
            {
              id: 'open_atlas_vault',
              label: '开启星图秘库',
              desc: '立刻获得 1 件高阶诅咒/史诗遗物、高阶祝福选择与 220 金币！',
              disabled: null,
            },
          ]),
        };
      }
      return {
        id,
        name: '星图残页',
        icon: '📜',
        text: '破碎石柱下压着半卷发光的星界海图，隐约标着深层裂隙秘库的方位。',
        options: opts([
          {
            id: 'decode_atlas',
            label: '消耗 10% 生命以血脉破译星图',
            desc: '获得 +2 次命运重骰、20 结晶，并标记星图坐标（第 3 幕起可开启星图秘库）。',
            disabled: needHp(ctx, 0.1),
          },
          {
            id: 'sell_notes',
            label: '拓印草图换取赏金',
            desc: '立刻获得 130 金币。',
            disabled: null,
          },
        ]),
      };
    }
    case 'chain_cursed_vault': {
      const hasKey = Boolean(ctx.eventFlags?.includes('vault_key_taken'));
      const done = Boolean(ctx.eventFlags?.includes('vault_done'));
      if (hasKey && !done && ctx.act >= 3) {
        return {
          id,
          name: '禁忌遗物库 · 封印开启',
          icon: '🔑',
          text: '漆黑铁钥自动飞入暗门锁孔！沉睡的禁忌宝库轰然洞开。',
          options: opts([
            {
              id: 'plunder_vault',
              label: '收取禁忌宝库珍藏',
              desc: '立刻获得 1 件强力遗物、350 金币与 30 深渊结晶！',
              disabled: null,
            },
          ]),
        };
      }
      return {
        id,
        name: '禁忌遗物库 · 暗钥',
        icon: '🔑',
        text: '幽暗祭匣中静卧着一枚渗血铁钥与一件低语遗物，强行带走将招致些许反噬。',
        options: opts([
          {
            id: 'take_key_and_relic',
            label: '承受 12% 生命反噬，取走遗物与暗钥',
            desc: '立刻获得 1 件诅咒/史诗遗物，并携带暗钥在第 3 幕后开启深层宝库！',
            disabled: needHp(ctx, 0.12),
          },
          {
            id: 'seal_box',
            label: '封印祭匣换取平稳祝福',
            desc: '恢复 25% 生命并获得 15 深渊结晶。',
            disabled: null,
          },
        ]),
      };
    }
    case 'cursed_relic_altar': {
      return {
        id,
        name: '诅咒遗物祭坛',
        icon: '❖',
        text: '悬浮的黑曜石祭坛陈列着禁忌圣遗物：赋予凌驾常理的增幅，也伴随无法忽视的代价。',
        options: opts([
          {
            id: 'claim_cursed_relic',
            label: '献出 18% 生命缔结遗物契约',
            desc: '立刻触发【遗物三选一】（高风险高回报构筑核心）。',
            disabled: needHp(ctx, 0.18),
          },
          {
            id: 'cleanse_altar',
            label: '支付 120 金币净化祭坛',
            desc: '获得 24 深渊结晶、5 个深渊残片与 1 枚重铸核心。',
            disabled: needGold(ctx, 120),
          },
        ]),
      };
    }
  }
}

/**
 * Resolves the chosen option. Returns null when the option can't be taken
 * (not enough gold, HP or potions) so the caller can leave the modal open.
 */
export function resolveEvent(
  id: MapEventId,
  optionId: string,
  ctx: EventContext,
  mapSeed: number,
  nodeId: string,
): EventOutcome | null {
  const view = describeEvent(id, ctx);
  const opt = view.options.find((o) => o.id === optionId);
  if (!opt || opt.disabled) return null;
  if (optionId === 'leave') return emptyOutcome('你离开了。');
  const rng = eventRng(mapSeed, nodeId, optionId);
  const p = prices(ctx);
  const out = emptyOutcome('', 'boon');

  switch (id) {
    case 'wandering_merchant':
      if (optionId === 'potions') {
        out.gold = -p.potions;
        out.potions.hp = 2;
        out.message = '买到 2 瓶生命药剂';
      } else {
        out.gold = -p.revive;
        out.reviveCoins = 1;
        out.message = '买到 1 枚复活币';
        out.tone = 'epic';
      }
      return out;
    case 'gamble':
      if (optionId === 'gold') {
        if (rng() < 0.5) {
          out.gold = 150;
          out.message = '骰子转出双六！押 100 拿回 250 金币';
          out.tone = 'epic';
        } else {
          out.gold = -100;
          out.message = '骰子转出一点，100 金币被祭坛吞没';
          out.tone = 'warn';
        }
      } else {
        out.hpRatio = -0.15;
        if (rng() < 0.6) {
          out.followUp = 'boon_draft';
          out.message = '鲜血被接纳，深渊赐你一次祝福';
          out.tone = 'epic';
        } else {
          out.message = '祭坛沉默不语，这次什么也没得到';
          out.tone = 'warn';
        }
      }
      return out;
    case 'blood_pact':
      if (optionId === 'relic') {
        out.hpRatio = -0.3;
        out.followUp = 'equipment';
        out.equipmentRarity = ctx.act >= 3 ? 'mythic' : 'epic';
        out.message = '石碑吐出一件古老遗物';
        out.tone = 'epic';
      } else {
        out.potions.hp = -1;
        out.shards = 6;
        out.message = '献上药剂，获得 6 个深渊残片';
      }
      return out;
    case 'chest':
      if (rng() < 0.7) {
        out.gold = 80 + ctx.act * 40;
        out.shards = 3;
        out.message = `宝箱里有 ${out.gold} 金币和 3 个深渊残片`;
        out.tone = 'epic';
      } else {
        out.hpRatio = -0.2;
        out.shards = 1;
        out.message = '是陷阱！损失 20% 生命，只捡到 1 个残片';
        out.tone = 'warn';
      }
      return out;
    case 'lost_adventurer':
      if (optionId === 'heal') {
        out.potions.hp = -1;
        out.crystals = 25;
        out.shards = 4;
        out.message = '冒险者道谢，回赠 25 结晶和 4 个残片';
      } else {
        out.gold = -80;
        out.followUp = 'boon_draft';
        out.message = '冒险者分享了心得，获得一次祝福选择';
      }
      return out;
    case 'abyss_spring':
      if (optionId === 'drink') {
        out.hpRatio = 0.4;
        out.message = '泉水沁人心脾，恢复 40% 生命';
      } else {
        out.potions = { hp: 1, mp: 1 };
        out.message = '药瓶灌满了，生命、魔力药剂各 +1';
      }
      return out;
    case 'black_market_box':
      if (optionId === 'mystery_box') {
        out.gold = -p.blindBox;
        out.followUp = 'equipment';
        if (rng() < 0.75) {
          out.equipmentRarity = ctx.act >= 3 ? 'mythic' : 'epic';
          out.message = `木匣金光冲天！开出一件${ctx.act >= 3 ? '太初' : '秘典'}品质装备`;
          out.tone = 'epic';
        } else {
          out.equipmentRarity = 'unique';
          out.gold += 60;
          out.message = '箱底藏着一件圣遗装备，并返还了 60 金币回扣';
          out.tone = 'boon';
        }
      } else {
        out.crystals = 16 + ctx.act * 6;
        out.message = `盲盒商笑着递来见面礼：+${out.crystals} 深渊结晶`;
      }
      return out;
    case 'blood_trial_stele':
      if (optionId === 'sacrifice') {
        out.hpRatio = -0.25;
        out.shards = 5 + ctx.act * 2;
        out.followUp = 'boon_draft';
        out.boonRarityBonus = 0.28;
        out.message = `染血试炼通过！获得 +${out.shards} 个深渊残片与高阶祝福选择`;
        out.tone = 'epic';
      } else {
        out.hpRatio = 0.35;
        out.crystals = 10;
        out.message = '净化石碑汲取微光，恢复 35% 生命并获得 10 深渊结晶';
      }
      return out;
    case 'shattered_star_forge':
      if (optionId === 'star_temper') {
        if (rng() < 0.7) {
          out.campBonusAtkPct = 0.18;
          out.rerolls = 1;
          out.message = '星火贯刃！本局攻击力 +18% 并获得 +1 次命运重骰';
          out.tone = 'epic';
        } else {
          out.hpRatio = -0.12;
          out.campBonusAtkPct = 0.08;
          out.message = '星火反噬灼伤了手臂（-12% 生命），武器仍获 +8% 攻击力';
          out.tone = 'warn';
        }
      } else {
        out.shards = 5 + ctx.act;
        out.gold = 60 + ctx.act * 25;
        out.message = `拆解星锻炉芯，获得 ${out.shards} 个深渊残片与 ${out.gold} 金币`;
      }
      return out;
    case 'chrono_traveler':
      if (optionId === 'fate_bundle') {
        if (ctx.crystals !== undefined) {
          out.crystals = -p.chronoCrystals;
        } else {
          out.gold = -p.chronoGoldFallback;
        }
        out.rerolls = 3;
        if (ctx.noRevive) {
          out.shards = 5;
          out.message = '时空交易达成！获得 +3 次命运重骰与 +5 个深渊残片';
        } else {
          out.reviveCoins = 1;
          out.message = '时空交易达成！获得 +3 次命运重骰与 +1 枚复活币';
        }
        out.tone = 'epic';
      } else {
        out.potions = { hp: 2, mp: 2 };
        out.hpRatio = 0.2;
        out.message = '时空旅商为你补满药剂（HP/MP 药剂各 +2，恢复 20% 生命）';
      }
      return out;
    case 'chain_forge_oath':
      if (optionId === 'claim_oath') {
        out.setFlag = 'oath_forge_done';
        out.campBonusAtkPct = 0.18;
        out.reforgeCores = 2;
        out.followUp = 'equipment';
        out.equipmentRarity = 'mythic';
        out.message = '古炉誓约兑现！获得太初神话装备、+18% 攻击力与 2 枚重铸核心！';
        out.tone = 'epic';
      } else if (optionId === 'sign_oath') {
        out.gold = -100;
        out.campBonusAtkPct = 0.1;
        out.reforgeCores = 1;
        out.setFlag = 'oath_forge_signed';
        out.message = '已立下古炉誓约：攻击力 +10%、获得 1 枚重铸核心（第 3 幕后可兑现神兵）！';
        out.tone = 'epic';
      } else {
        out.shards = 6;
        out.crystals = 15;
        out.message = '收下星火余烬：+6 深渊残片、+15 结晶';
      }
      return out;
    case 'chain_star_atlas':
      if (optionId === 'open_atlas_vault') {
        out.setFlag = 'atlas_done';
        out.gold = 220;
        out.grantRelic = true;
        out.followUp = 'boon_draft';
        out.boonRarityBonus = 0.3;
        out.message = '星图秘库开启！获得强力遗物、高阶祝福与 +220 金币！';
        out.tone = 'epic';
      } else if (optionId === 'decode_atlas') {
        out.hpRatio = -0.1;
        out.rerolls = 2;
        out.crystals = 20;
        out.setFlag = 'atlas_decoded';
        out.message = '破译星图成功！+2 重骰、+20 结晶（第 3 幕后可开启星图秘库）';
        out.tone = 'epic';
      } else {
        out.gold = 130;
        out.message = '拓印星图草图换得 130 金币';
      }
      return out;
    case 'chain_cursed_vault':
      if (optionId === 'plunder_vault') {
        out.setFlag = 'vault_done';
        out.gold = 350;
        out.crystals = 30;
        out.grantRelic = true;
        out.message = '禁忌宝库洞开！获得强力遗物、+350 金币与 +30 结晶！';
        out.tone = 'epic';
      } else if (optionId === 'take_key_and_relic') {
        out.hpRatio = -0.12;
        out.grantRelic = true;
        out.setFlag = 'vault_key_taken';
        out.message = '取走诅咒遗物与禁忌暗钥（第 3 幕后可开启深层宝库）！';
        out.tone = 'epic';
      } else {
        out.hpRatio = 0.25;
        out.crystals = 15;
        out.message = '封印祭匣，恢复 25% 生命并获得 15 深渊结晶';
      }
      return out;
    case 'cursed_relic_altar':
      if (optionId === 'claim_cursed_relic') {
        out.hpRatio = -0.18;
        out.grantRelic = true;
        out.message = '祭坛低鸣，你可以选择一件高风险强力遗物！';
        out.tone = 'epic';
      } else {
        out.gold = -120;
        out.crystals = 24;
        out.shards = 5;
        out.reforgeCores = 1;
        out.message = '净化遗物祭坛：+24 结晶、+5 残片、+1 重铸核心';
        out.tone = 'boon';
      }
      return out;
  }
}

/** Applies the outcome's numbers to the run state values. */
export function applyEventOutcome<T extends {
  gold: number;
  crystalsEarned: number;
  shardsEarned?: number;
  hpRatio: number;
  potions: { hp: number; mp: number };
  potionMax: number;
  reviveCoins: number;
  rerollsLeft?: number;
  campBonusAtkPct?: number;
}>(run: T, out: EventOutcome): T {
  const next: T = {
    ...run,
    gold: Math.max(0, run.gold + out.gold),
    crystalsEarned: Math.max(0, run.crystalsEarned + out.crystals),
    shardsEarned: Math.max(0, (run.shardsEarned ?? 0) + out.shards),
    hpRatio: Math.min(1, Math.max(MIN_HP_AFTER, run.hpRatio + out.hpRatio)),
    potions: {
      hp: Math.max(0, Math.min(run.potionMax + 2, run.potions.hp + out.potions.hp)),
      mp: Math.max(0, Math.min(run.potionMax + 2, run.potions.mp + out.potions.mp)),
    },
    reviveCoins: Math.max(0, run.reviveCoins + out.reviveCoins),
  };
  if (out.rerolls && out.rerolls !== 0) {
    next.rerollsLeft = Math.max(0, (run.rerollsLeft ?? 0) + out.rerolls);
  }
  if (out.campBonusAtkPct && out.campBonusAtkPct !== 0) {
    next.campBonusAtkPct = Math.max(0, (run.campBonusAtkPct ?? 0) + out.campBonusAtkPct);
  }
  return next;
}
