import { getDailyModifier } from '../systems/daily-modifiers.ts';
import type {
  BoonCombatMods,
  ClassDef,
  EquipmentItem,
  MapNode,
  MapNodeType,
  RunMap,
  ShopListing,
} from '../types.ts';
import { RARITY_META, SET_META } from '../data/constants.ts';
import { BOON_MAP, DUO_MAP } from '../data/boons.ts';
import { getActNodesByLayer, getAvailableNodeIds } from '../systems/map.ts';
import { assets } from '../render/assets.ts';
import { renderElementalBondBar } from './boon-ui.ts';
import {
  ICON_CRYSTAL,
  ICON_GOLD,
  ICON_HP_POT,
  ICON_REVIVE,
  ICON_SHOP,
} from './icons.ts';

const NODE_STYLE: Record<
  MapNodeType,
  { icon: string; tag: string; color: string; desc: string }
> = {
  combat: {
    icon: '⚔️',
    tag: '普通战斗',
    color: '#d4c6a8',
    desc: '清剿深渊魔物群，战后获得元素祝福。',
  },
  hell_pillar: {
    icon: '🔮',
    tag: '深渊狂宴柱',
    color: '#c27dff',
    desc: '击碎异界柱召唤深渊恶魔与宝藏哥布林，必掉神器/史诗光柱！',
  },
  campfire: {
    icon: '🔥',
    tag: '营地篝火',
    color: '#ff9d3b',
    desc: '休整恢复生命与魔力，或淬炼命运重骰骰子。',
  },
  altar: {
    icon: '🩸',
    tag: '血色祭坛',
    color: '#ff425e',
    desc: '以生命或契约向深渊祈愿，换取额外祝福或大量资源。',
  },
  shop: {
    icon: ICON_SHOP,
    tag: '哥布林黑市',
    color: '#ffd24c',
    desc: '用局内金币购买高阶装备、祝福卷轴、药水与复活币。',
  },
  event: {
    icon: '❓',
    tag: '未知事件',
    color: '#7fe0c8',
    desc: '流浪商人、赌命祭坛、神秘宝箱……每次都可能不同。',
  },
  boss: {
    icon: '👑',
    tag: '区域领主',
    color: '#ff3b56',
    desc: '挑战本幕强力领主，击败后翻牌领奖并抉择撤离或继续深潜！',
  },
};

const ACT_NAMES: Record<number, string> = {
  1: '第一幕 · 破晓深渊前哨',
  2: '第二幕 · 暗黑玄关裂隙',
  3: '第三幕 · 虚空魔君圣殿',
};

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface MapScreenState {
  runMap: RunMap;
  classDef: ClassDef;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  gold: number;
  crystalsEarned: number;
  soulsEarned: number;
  reviveCoins: number;
  rerollsLeft: number;
  potions: { hp: number; mp: number };
  extractionMult: number;
  endlessDepth: number;
  ownedBoonIds: string[];
  ownedDuoIds: string[];
  equippedItems: EquipmentItem[];
  mods: BoonCombatMods;
  audioMode: 'flow' | 'synth';
  /** Covenants in force and their heat (empty when none) */
  covenantNames?: string[];
  covenantHeat?: number;
  shardsEarned?: number;
}

export interface MapScreenHandlers {
  onSelectNode: (nodeId: string) => void;
  onToggleAudio: () => void;
  onAbandonRun: () => void;
}

function getNodePos(node: MapNode, layerCount: number, colCount: number): { xPct: number; yPct: number } {
  const xPct = 10 + (node.layer / Math.max(1, layerCount - 1)) * 80;
  if (node.type === 'boss' || colCount <= 1) {
    return { xPct, yPct: 50 };
  }
  const span = 64;
  const start = 50 - span * 0.5;
  const yPct = start + (node.col / Math.max(1, colCount - 1)) * span;
  return { xPct, yPct };
}

export function mountMapScreen(
  container: HTMLElement,
  state: MapScreenState,
  handlers: MapScreenHandlers,
): void {
  const viewAct = state.runMap.currentAct;
  const layers = getActNodesByLayer(state.runMap, viewAct);
  const availableIds = new Set(getAvailableNodeIds(state.runMap));

  const positions = new Map<string, { xPct: number; yPct: number }>();
  for (let l = 0; l < layers.length; l++) {
    const colNodes = layers[l];
    for (const node of colNodes) {
      positions.set(node.id, getNodePos(node, layers.length, colNodes.length));
    }
  }

  // Build SVG edge lines
  const linesSvg: string[] = [];
  for (const layerNodes of layers) {
    for (const node of layerNodes) {
      const from = positions.get(node.id);
      if (!from) continue;
      for (const nextId of node.nextIds) {
        const to = positions.get(nextId);
        if (!to) continue;
        const isActiveEdge =
          node.id === state.runMap.currentNodeId && availableIds.has(nextId);
        const isDoneEdge = node.cleared && state.runMap.nodes[nextId]?.visited;
        const stroke = isActiveEdge
          ? '#ffd35c'
          : isDoneEdge
            ? '#52e088'
            : 'rgba(138, 124, 168, 0.36)';
        const width = isActiveEdge ? 3.2 : 2;
        const dash = isActiveEdge ? '' : isDoneEdge ? '' : 'stroke-dasharray="5 5"';
        linesSvg.push(
          `<line x1="${from.xPct}%" y1="${from.yPct}%" x2="${to.xPct}%" y2="${to.yPct}%" stroke="${stroke}" stroke-width="${width}" ${dash} />`,
        );
      }
    }
  }

  const nodesHtml = layers
    .flat()
    .map((node) => {
      const pos = positions.get(node.id)!;
      const meta = NODE_STYLE[node.type];
      const reachable = availableIds.has(node.id);
      const isCurrent = state.runMap.currentNodeId === node.id;
      const cls = [
        'map-node-btn',
        reachable ? 'reachable' : '',
        node.cleared ? 'cleared' : '',
        node.type === 'boss' ? 'boss-node' : '',
      ]
        .filter(Boolean)
        .join(' ');

      return `
        <button
          class="${cls}"
          data-node-id="${node.id}"
          title="${esc(meta.tag)}：${esc(meta.desc)}"
          style="left:${pos.xPct}%;top:${pos.yPct}%;${reachable ? `border-color:${meta.color}` : ''}"
          ${reachable ? '' : 'disabled'}
          type="button"
        >
          <span style="font-size:${node.type === 'boss' ? '26px' : '21px'};line-height:1">${meta.icon}</span>
          <span style="font-size:10px;font-weight:700;color:${meta.color};white-space:nowrap">${esc(node.label)}</span>
          ${node.cleared ? '<span style="position:absolute;top:-6px;right:-6px;background:#52e088;color:#08120c;border-radius:999px;font-size:10px;font-weight:900;padding:1px 5px">✓</span>' : ''}
          ${isCurrent && !node.cleared ? '<span style="position:absolute;bottom:-7px;background:#ffb038;color:#140e07;border-radius:999px;font-size:9px;font-weight:900;padding:1px 5px">当前</span>' : ''}
        </button>
      `;
    })
    .join('');

  const boonsListHtml =
    state.ownedBoonIds.length === 0 && state.ownedDuoIds.length === 0
      ? '<div style="font-size:12px;color:var(--text-muted)">尚未契约元素祝福，通关战斗房间后可选取。</div>'
      : [
          ...state.ownedDuoIds.map((id) => {
            const d = DUO_MAP[id];
            return d
              ? `<div style="font-size:12px;color:#ffd35c;font-weight:700">${d.icon} [双神] ${esc(d.name)}</div>`
              : '';
          }),
          ...state.ownedBoonIds.map((id) => {
            const b = BOON_MAP[id];
            return b
              ? `<div style="font-size:12px;color:#ded6eb">${b.icon} ${esc(b.name)}</div>`
              : '';
          }),
        ].join('');

  const equipHtml = state.equippedItems
    .map((item) => {
      const rMeta = RARITY_META[item.rarity];
      const setLabel = item.setId ? ` [${SET_META[item.setId].name}]` : '';
      return `<div style="font-size:12px;color:${rMeta.color}">+${item.enhanceLevel} ${esc(item.name)}${esc(setLabel)}</div>`;
    })
    .join('');

  container.innerHTML = `
    <div class="map-screen">
      <div class="gothic-panel map-header">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;">
          <span class="badge-pill" style="border-color:#ffd35c;color:#ffe6a1">
            ${esc(ACT_NAMES[viewAct] ?? `第 ${viewAct} 幕`)}
          </span>
          ${state.runMap.isDaily ? `<span class="badge-pill" style="border-color:#b46bff;color:#e4c4ff">📅 每日挑战 ${esc(state.runMap.dailyDate ?? '')}</span><span class="badge-pill" style="border-color:#b46bff;color:#e4c4ff" title="${esc(getDailyModifier(state.runMap.dailyDate ?? '').desc)}">${getDailyModifier(state.runMap.dailyDate ?? '').icon} ${esc(getDailyModifier(state.runMap.dailyDate ?? '').name)}</span>` : ''}
          ${state.runMap.weekKey ? `<span class="badge-pill" style="border-color:#5ec8ff;color:#bfe9ff">🗓️ 每周挑战 ${esc(state.runMap.weekKey)}</span>` : ''}
          ${state.covenantHeat ? `<span class="badge-pill" style="border-color:#ff7a3d;color:#ffc6a0" title="${esc((state.covenantNames ?? []).join('、'))}">📜 契约热度 🔥${state.covenantHeat}</span>` : ''}
          ${state.endlessDepth > 0 ? `<span class="badge-pill" style="border-color:#ff425e;color:#ff9dad">🌀 无尽深潜 层数 ${state.endlessDepth}</span>` : ''}
          <span class="badge-pill" style="border-color:#ff9d3b;color:#ffd19c">收益倍率 ×${state.extractionMult.toFixed(1)}</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex-shrink:0;">
          <span class="res-chip">❤️ ${Math.round(state.hp)}/${Math.round(state.maxHp)}</span>
          <span class="res-chip">💧 ${Math.round(state.mp)}/${Math.round(state.maxMp)}</span>
          <span class="res-chip">${ICON_GOLD} ${state.gold}</span>
          <span class="res-chip">${ICON_CRYSTAL} +${state.crystalsEarned}</span>
          <span class="res-chip">${ICON_REVIVE} 复活 ${state.reviveCoins}</span>
          <button class="audio-toggle-btn ${state.audioMode === 'synth' ? 'is-synth' : ''}" id="map-audio-btn" type="button">
            ${state.audioMode === 'flow' ? '🎵 原声' : '🎹 合成'}
          </button>
          <button class="iron-btn" id="map-abandon-btn" type="button">放弃本局</button>
        </div>
      </div>

      <div class="map-main">
        <div class="gothic-panel map-board">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div>
              <div style="font-size:17px;font-weight:900;color:#ffe4a6;font-family:var(--font-display)">深渊星图路线抉择</div>
              <div style="font-size:12px;color:var(--text-secondary)">点击金色脉冲节点进入下一层战斗或奇遇事件</div>
            </div>
            <div style="display:flex;gap:8px;font-size:11px;color:var(--text-secondary)">
              <span>⚔️ 战斗</span>
              <span style="color:#c27dff">🔮 深渊狂宴柱</span>
              <span style="color:#ff9d3b">🔥 篝火</span>
              <span style="color:#ff425e">🩸 祭坛</span>
              <span style="color:#ffd24c">${ICON_SHOP} 黑市</span>
            </div>
          </div>
          <div class="map-graph-area">
            <svg width="100%" height="100%" style="position:absolute;inset:0;pointer-events:none;">
              ${linesSvg.join('')}
            </svg>
            ${nodesHtml}
          </div>
        </div>

        <div class="gothic-panel panel-scroll" style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;align-items:center;gap:10px;border-bottom:1px solid rgba(255,255,255,0.08);padding-bottom:10px;">
            <img src="${esc(assets.getUrl(state.classDef.portrait) || `./assets/portraits/${state.classDef.portrait}.png`)}" alt="" style="${state.classDef.portraitFilter ? `filter:${esc(state.classDef.portraitFilter)};` : ''}width:48px;height:48px;border-radius:8px;border:1px solid var(--border-gold);object-fit:cover;" onerror="this.style.display='none'" />
            <div>
              <div style="font-size:16px;font-weight:800;color:#fff3d6">${esc(state.classDef.name)} · ${esc(state.classDef.title)}</div>
              <div style="font-size:12px;color:var(--text-secondary)">药水 HP:${state.potions.hp} / MP:${state.potions.mp} · 重骰骰子:${state.rerollsLeft}</div>
            </div>
          </div>

          <div>
            <div style="font-size:12px;font-weight:800;color:var(--gold);margin-bottom:6px;">元素羁绊共鸣</div>
            ${renderElementalBondBar(state.ownedBoonIds, state.ownedDuoIds)}
          </div>

          <div>
            <div style="font-size:12px;font-weight:800;color:var(--gold);margin-bottom:6px;">当前战魂属性修正</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;font-size:12px;color:#d8d0e6;">
              <span>攻击加成: +${Math.round(state.mods.atkPct * 100)}%</span>
              <span>暴击加成: +${Math.round(state.mods.critRateBonus * 100)}%</span>
              <span>技能增伤: +${Math.round(state.mods.skillDmgPct * 100)}%</span>
              <span>冷却缩减: ${Math.round(state.mods.cdrPct * 100)}%</span>
              <span>攻速加成: +${Math.round(state.mods.atkSpeedPct * 100)}%</span>
              <span>生命汲取: ${(state.mods.lifestealPct * 100).toFixed(1)}%</span>
            </div>
          </div>

          <div>
            <div style="font-size:12px;font-weight:800;color:var(--gold);margin-bottom:6px;">穿戴装备 (${state.equippedItems.length})</div>
            <div style="display:flex;flex-direction:column;gap:4px">${equipHtml || '<span style="font-size:12px;color:var(--text-muted)">无穿戴装备</span>'}</div>
          </div>

          <div>
            <div style="font-size:12px;font-weight:800;color:var(--gold);margin-bottom:6px;">已获祝福 (${state.ownedBoonIds.length + state.ownedDuoIds.length})</div>
            <div style="display:flex;flex-direction:column;gap:4px">${boonsListHtml}</div>
          </div>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>('.map-node-btn.reachable').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.nodeId;
      if (id) handlers.onSelectNode(id);
    });
  });

  container.querySelector('#map-audio-btn')?.addEventListener('click', handlers.onToggleAudio);
  container.querySelector('#map-abandon-btn')?.addEventListener('click', handlers.onAbandonRun);
}

export function mountCampfireModal(
  container: HTMLElement,
  opts: {
    /** Fraction of max HP restored by resting, after covenants and camp upgrades. */
    restHealPct?: number;
    hp: number;
    maxHp: number;
    mp: number;
    maxMp: number;
    onRest: () => void;
    onTemper: () => void;
  },
): void {
  container.innerHTML = `
    <div class="modal-overlay" data-modal="campfire">
      <div class="gothic-panel" style="width:620px;max-width:100%;padding:24px;display:flex;flex-direction:column;gap:16px;">
        <div style="text-align:center">
          <div style="font-size:34px;margin-bottom:4px">🔥</div>
          <div style="font-size:22px;font-weight:900;color:#ffd88a;font-family:var(--font-display)">深渊营地篝火</div>
          <div style="font-size:13px;color:var(--text-secondary);margin-top:4px">当前状态：HP ${Math.round(opts.hp)}/${Math.round(opts.maxHp)} · MP ${Math.round(opts.mp)}/${Math.round(opts.maxMp)}</div>
        </div>
        <div class="modal-two-col" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <button class="boon-card" id="camp-rest-btn" style="min-height:150px;border-color:#52e088" type="button">
            <div>
              <div style="font-size:18px;font-weight:800;color:#8effb5">${ICON_HP_POT} 休整复苏</div>
              <div style="font-size:13px;color:#d6cee3;margin-top:8px;line-height:1.5">立即恢复 ${Math.round((opts.restHealPct ?? 0.45) * 100)}% 最大生命与 55% 最大魔法值，并补充 +1 生命药剂。</div>
            </div>
            <div style="font-size:12px;color:#8effb5;font-weight:700">安全稳健 →</div>
          </button>
          <button class="boon-card" id="camp-temper-btn" style="min-height:150px;border-color:#ffb038" type="button">
            <div>
              <div style="font-size:18px;font-weight:800;color:#ffd88a">⚒️ 战魂淬火</div>
              <div style="font-size:13px;color:#d6cee3;margin-top:8px;line-height:1.5">本局武器攻击力永久 +15%，并立刻获得 +1 次【命运重骰】骰子。</div>
            </div>
            <div style="font-size:12px;color:#ffd88a;font-weight:700">强化战力 →</div>
          </button>
        </div>
      </div>
    </div>
  `;
  container.querySelector('#camp-rest-btn')?.addEventListener('click', opts.onRest);
  container.querySelector('#camp-temper-btn')?.addEventListener('click', opts.onTemper);
}

export function mountAltarModal(
  container: HTMLElement,
  opts: {
    hp: number;
    maxHp: number;
    onSacrificeForBoon: () => void;
    onPrayForWealth: () => void;
    onLeave: () => void;
  },
): void {
  const hpCost = Math.max(20, Math.round(opts.hp * 0.2));
  const canSacrifice = opts.hp > hpCost + 25;

  container.innerHTML = `
    <div class="modal-overlay" data-modal="altar">
      <div class="gothic-panel" style="width:680px;max-width:100%;padding:24px;display:flex;flex-direction:column;gap:16px;">
        <div style="text-align:center">
          <div style="font-size:34px;margin-bottom:4px">🩸</div>
          <div style="font-size:22px;font-weight:900;color:#ff8699;font-family:var(--font-display)">猩红深渊祭坛</div>
          <div style="font-size:13px;color:var(--text-secondary);margin-top:4px">向沉睡的古神献上鲜血或祈愿，抉择代价与奖赏</div>
        </div>
        <div class="modal-two-col" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <button class="boon-card" id="altar-blood-btn" ${canSacrifice ? '' : 'disabled'} style="min-height:150px;border-color:#ff425e;${canSacrifice ? '' : 'opacity:0.45;cursor:not-allowed'}" type="button">
            <div>
              <div style="font-size:18px;font-weight:800;color:#ff8699">🩸 鲜血契约</div>
              <div style="font-size:13px;color:#d6cee3;margin-top:8px;line-height:1.5">献祭 ${hpCost} 点当前生命值，立刻触发一次【元素祝福三选一】！</div>
            </div>
            <div style="font-size:12px;color:#ff8699;font-weight:700">${canSacrifice ? '献祭求福 →' : '生命不足'}</div>
          </button>
          <button class="boon-card" id="altar-gold-btn" style="min-height:150px;border-color:#b46bff" type="button">
            <div>
              <div style="font-size:18px;font-weight:800;color:#d8afff">🔮 深渊赐财</div>
              <div style="font-size:13px;color:#d6cee3;margin-top:8px;line-height:1.5">无损祈愿，直接获得 +160 局内金币 与 +10 深渊结晶。</div>
            </div>
            <div style="font-size:12px;color:#d8afff;font-weight:700">收下恩赐 →</div>
          </button>
        </div>
        <div style="text-align:center">
          <button class="iron-btn" id="altar-leave-btn" type="button" data-back="1">保持警惕，直接离开</button>
        </div>
      </div>
    </div>
  `;
  if (canSacrifice) {
    container.querySelector('#altar-blood-btn')?.addEventListener('click', opts.onSacrificeForBoon);
  }
  container.querySelector('#altar-gold-btn')?.addEventListener('click', opts.onPrayForWealth);
  container.querySelector('#altar-leave-btn')?.addEventListener('click', opts.onLeave);
}

export function mountGoblinShopModal(
  container: HTMLElement,
  opts: {
    gold: number;
    listings: ShopListing[];
    onBuy: (listingId: string) => void;
    onLeave: () => void;
  },
): void {
  const rowsHtml = opts.listings
    .map((item) => {
      const affordable = opts.gold >= item.goldCost && !item.purchased;
      const borderColor = item.item ? RARITY_META[item.item.rarity].color : '#8e6c38';
      return `
        <div class="equip-item-card" style="border-color:${borderColor};display:flex;flex-direction:row;justify-content:space-between;align-items:center;gap:12px;">
          <div style="flex:1">
            <div style="font-size:14px;font-weight:800;color:#ffe8b8">${esc(item.title)}</div>
            <div style="font-size:12px;color:var(--text-secondary);margin-top:3px">${esc(item.desc)}</div>
          </div>
          <button class="bronze-btn ${affordable ? 'primary' : ''}" data-buy-id="${item.id}" ${affordable ? '' : 'disabled'} type="button">
            ${item.purchased ? '已售罄' : `${ICON_GOLD} ${item.goldCost}`}
          </button>
        </div>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="modal-overlay" data-modal="shop">
      <div class="gothic-panel" style="width:740px;max-width:100%;padding:22px;display:flex;flex-direction:column;gap:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div>
            <div style="font-size:21px;font-weight:900;color:#ffd24c;font-family:var(--font-display)">${ICON_SHOP} 哥布林黑市商行</div>
            <div style="font-size:12px;color:var(--text-secondary)">“冒险家，只要金币够多，太初神器也能弄到手！”</div>
          </div>
          <div class="res-chip" style="border-color:#ffd24c;color:#ffe69e">当前金币：${ICON_GOLD} ${opts.gold}</div>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;max-height:380px;overflow-y:auto;">
          ${rowsHtml}
        </div>
        <div style="display:flex;justify-content:flex-end;">
          <button class="bronze-btn" id="shop-leave-btn" type="button" data-back="1">离开黑市，继续下潜 →</button>
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>('[data-buy-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.buyId;
      if (id) opts.onBuy(id);
    });
  });
  container.querySelector('#shop-leave-btn')?.addEventListener('click', opts.onLeave);
}
