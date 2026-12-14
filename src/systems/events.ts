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
  | 'abyss_spring';

export interface EventContext {
  act: number;
  gold: number;
  hpRatio: number;
  potions: { hp: number; mp: number };
  potionMax: number;
  /** Camp merchant-hall discount (0..0.2) */
  shopDiscount: number;
  /** 绝路之契: revive coins can't be bought */
  noRevive?: boolean;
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
];

const MIN_HP_AFTER = 0.05;

function emptyOutcome(message: string, tone: EventOutcome['tone'] = 'info'): EventOutcome {
  return { gold: 0, crystals: 0, shards: 0, hpRatio: 0, potions: { hp: 0, mp: 0 }, reviveCoins: 0, followUp: null, message, tone };
}

function eventRng(mapSeed: number, nodeId: string, salt = ''): () => number {
  return createSeededRng(hashDateSeed(`abyss_event_${mapSeed}_${nodeId}_${salt}`));
}

/** Which event a node holds. Deterministic for a map seed and node. */
export function pickEvent(mapSeed: number, nodeId: string): MapEventId {
  const rng = eventRng(mapSeed, nodeId);
  return MAP_EVENT_IDS[Math.floor(rng() * MAP_EVENT_IDS.length) % MAP_EVENT_IDS.length];
}

function prices(ctx: EventContext) {
  return {
    potions: discountedPrice(120, ctx.shopDiscount),
    revive: discountedPrice(200, ctx.shopDiscount),
  };
}

function needGold(ctx: EventContext, n: number): string | null {
  return ctx.gold >= n ? null : `金币不足（需要 ${n}）`;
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
}>(run: T, out: EventOutcome): T {
  return {
    ...run,
    gold: Math.max(0, run.gold + out.gold),
    crystalsEarned: run.crystalsEarned + out.crystals,
    shardsEarned: (run.shardsEarned ?? 0) + out.shards,
    hpRatio: Math.min(1, Math.max(MIN_HP_AFTER, run.hpRatio + out.hpRatio)),
    potions: {
      hp: Math.max(0, Math.min(run.potionMax + 2, run.potions.hp + out.potions.hp)),
      mp: Math.max(0, Math.min(run.potionMax + 2, run.potions.mp + out.potions.mp)),
    },
    reviveCoins: run.reviveCoins + out.reviveCoins,
  };
}
