import { getDailyModifier } from '../systems/daily-modifiers.ts';
import type {
  BoonCombatMods,
  ClassAspectDef,
  ClassDef,
  ElementTag,
  EquipSlot,
  EquipmentItem,
  MapNode,
  MapNodeType,
  RunMap,
  ShopListing,
} from '../types.ts';
import { ACT_COUNT, RARITY_META, SET_META } from '../data/constants.ts';
import { BOON_MAP, DUO_MAP } from '../data/boons.ts';
import { getRelicDef } from '../data/relics.ts';
import { getActMapMeta, getActNodesByLayer, getAvailableNodeIds } from '../systems/map.ts';
import { assets } from '../render/assets.ts';
import { getActDirectorSpec, recommendNextNode } from '../systems/stage-director.ts';
import { getLocale, t } from '../platform/i18n.ts';
import { renderElementalBondBar } from './boon-ui.ts';
import { enhanceModalA11y } from './a11y-modal.ts';
import {
  ICON_CRYSTAL,
  ICON_GOLD,
  ICON_HP_POT,
  ICON_REVIVE,
  ICON_SHOP,
  ICON_VOID,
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
    tag: '裂隙魔碑',
    color: '#c27dff',
    desc: '击碎异界魔碑召唤裂隙魔潮与贪婪秘匣妖，必掉圣遗/秘典光柱！',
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
    tag: '裂隙行商',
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

function formatActHeaderBadge(viewAct: number, totalActs: number): { label: string; bossLabel: string; accentColor: string } {
  const meta = getActMapMeta(viewAct);
  const spec = getActDirectorSpec(viewAct);
  const isEn = getLocale() === 'en-US';
  const actName = isEn ? t(`act.${meta.act}`) : meta.title;
  return {
    label: isEn
      ? `Act ${viewAct}/${totalActs} · ${actName}`
      : `第 ${viewAct}/${totalActs} 幕 · ${actName}`,
    bossLabel: isEn ? `Boss: ${meta.bossLabel}` : `守关首领：${meta.bossLabel}`,
    accentColor: spec.accentColor,
  };
}

const REWARD_FOCUS_META: Record<
  ElementTag | 'relic',
  { icon: string; label: string; color: string }
> = {
  blood: { icon: '🩸', label: '血系', color: '#ff5268' },
  thunder: { icon: '⚡', label: '雷系', color: '#5ec8ff' },
  frost: { icon: '❄️', label: '冰系', color: '#8ce9ff' },
  void: { icon: ICON_VOID, label: '虚空', color: '#c27dff' },
  relic: { icon: '⚔️', label: '遗物', color: '#ffd24c' },
};

function cleanIcon(icon: string): string {
  const s = icon.replace(/❤️‍🔥|❤‍🔥/g, '🔥');
  if (s === '🕳️' || s === '🕳') return ICON_VOID;
  return esc(s);
}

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
  flowRating?: number;
  /** Equipment UIDs auto-equipped during this run (for visual highlight). */
  inRunEquippedUids?: Set<string>;
  /** Active Weapon Core Aspect chosen for this run, if any. */
  activeAspect?: ClassAspectDef | null;
  /** Cursed / Epic relics acquired during this run. */
  ownedRelicIds?: string[];
}

export interface MapScreenHandlers {
  onSelectNode: (nodeId: string) => void;
  onToggleAudio: () => void;
  onOpenSettings?: () => void;
  onSaveToTitle?: () => void;
  onRevertRunEquip?: (slot: EquipSlot) => void;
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

  const hpRatio = state.hp / Math.max(1, state.maxHp);
  const flowRating = state.flowRating ?? 0;
  const recommendation = recommendNextNode(state.runMap, {
    hpRatio,
    potionsHp: state.potions.hp,
    gold: state.gold,
    flowRating,
  });

  const nodesHtml = layers
    .flat()
    .map((node) => {
      const pos = positions.get(node.id)!;
      const meta = NODE_STYLE[node.type];
      const focusMeta = node.rewardFocus ? REWARD_FOCUS_META[node.rewardFocus] : null;
      const reachable = availableIds.has(node.id);
      const isRec = reachable && recommendation?.nodeId === node.id;
      const isCurrent = state.runMap.currentNodeId === node.id;
      const cls = [
        'map-node-btn',
        reachable ? 'reachable' : '',
        isRec ? 'recommended' : '',
        node.cleared ? 'cleared' : '',
        node.type === 'boss' ? 'boss-node' : '',
        focusMeta ? `focus-${node.rewardFocus}` : '',
      ]
        .filter(Boolean)
        .join(' ');
      const focusTip = focusMeta ? ` · 构筑倾向：${focusMeta.label}` : '';

      return `
        <button
          class="${cls}"
          data-node-id="${node.id}"
          title="${esc(meta.tag)}：${esc(meta.desc)}${esc(focusTip)}"
          style="left:${pos.xPct}%;top:${pos.yPct}%;${reachable ? `border-color:${focusMeta ? focusMeta.color : meta.color}` : ''}"
          ${reachable ? '' : 'disabled'}
          type="button"
        >
          <span class="map-node-icon" style="font-size:${node.type === 'boss' ? '24px' : '20px'};line-height:1">${meta.icon}</span>
          <span class="map-node-label" style="color:${meta.color}">${esc(node.label)}</span>
          ${focusMeta ? `<span class="map-focus-badge" style="border-color:${focusMeta.color};color:${focusMeta.color}">${focusMeta.icon}${focusMeta.label}</span>` : ''}
          ${isRec ? `<span class="map-rec-badge">${esc(recommendation!.badge)}</span>` : ''}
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
              ? `<div style="font-size:12px;color:#ffd35c;font-weight:700">${cleanIcon(d.icon)} [双神] ${esc(d.name)}</div>`
              : '';
          }),
          ...state.ownedBoonIds.map((id) => {
            const b = BOON_MAP[id];
            return b
              ? `<div style="font-size:12px;color:#ded6eb">${cleanIcon(b.icon)} ${esc(b.name)}</div>`
              : '';
          }),
        ].join('');

  const equipHtml = state.equippedItems
    .map((item) => {
      const rMeta = RARITY_META[item.rarity];
      const setLabel = item.setId ? ` [${SET_META[item.setId].name}]` : '';
      const isRunNew = state.inRunEquippedUids?.has(item.uid);
      const revertBtn =
        isRunNew && handlers.onRevertRunEquip
          ? ` <button class="iron-btn" data-revert-slot="${item.slot}" type="button" style="padding:0 6px;font-size:10px;margin-left:4px" title="切回局外原装">↺换回</button>`
          : '';
      return `<div style="font-size:12px;color:${rMeta.color};display:flex;align-items:center;flex-wrap:wrap;gap:4px;"><span>+${item.enhanceLevel} ${esc(item.name)}${esc(setLabel)}</span>${isRunNew ? '<span class="badge-pill" style="font-size:9px;padding:0 5px;border-color:#52e088;color:#8effb5">本局穿戴</span>' : ''}${revertBtn}</div>`;
    })
    .join('');

  const aspectHtml = state.activeAspect
    ? `
      <div class="map-aspect-card" style="border-color:${state.classDef.accent}">
        <div style="display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:900;color:#ffe6ab;">
          <span>${cleanIcon(state.activeAspect.icon)}</span>
          <span>${esc(state.activeAspect.name)}</span>
          <span class="badge-pill" style="font-size:9px;padding:0 5px;border-color:${state.classDef.accent};color:${state.classDef.accent}">${esc(state.activeAspect.tag)}</span>
        </div>
        <div style="font-size:11px;color:#d6cee3;line-height:1.45;margin-top:3px">${esc(state.activeAspect.desc)}</div>
      </div>
    `
    : '';

  const nextReachableSummary = Array.from(availableIds)
    .map((id) => state.runMap.nodes[id])
    .filter((n): n is MapNode => Boolean(n))
    .map((n) => {
      const f = n.rewardFocus ? `(${REWARD_FOCUS_META[n.rewardFocus].label})` : '';
      return `${NODE_STYLE[n.type].icon} ${n.label}${f}`;
    })
    .join(' / ');

  const ownedRelics = (state.ownedRelicIds ?? [])
    .map((id) => getRelicDef(id))
    .filter((r): r is NonNullable<typeof r> => Boolean(r));
  const relicsHtml =
    ownedRelics.length > 0
      ? `<div class="relic-chip-strip">
          ${ownedRelics
            .map(
              (r) =>
                `<span class="relic-chip rarity-${r.rarity}" title="${esc(`${r.name}：${r.desc} ${r.curseDesc}`)}"><span>${cleanIcon(r.icon)}</span><strong>${esc(r.name)}</strong></span>`,
            )
            .join('')}
        </div>`
      : '';

  const totalActs = Math.max(1, state.runMap.acts || ACT_COUNT);
  const actHeader = formatActHeaderBadge(viewAct, totalActs);
  const actStepperHtml = Array.from({ length: totalActs }, (_, i) => {
    const a = i + 1;
    const isCurr = a === viewAct;
    const isDone = a < viewAct;
    const aMeta = getActMapMeta(a);
    return `<span class="map-act-step ${isCurr ? 'is-current' : ''} ${isDone ? 'is-done' : ''}" title="第 ${a}/${totalActs} 幕 · ${esc(aMeta.title)}（首领：${esc(aMeta.bossLabel)}）">${a}</span>`;
  }).join('');

  container.innerHTML = `
    <div class="map-screen">
      <div class="gothic-panel map-header">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0;">
          <span class="badge-pill" style="border-color:${actHeader.accentColor};color:#ffe6a1">
            ${esc(actHeader.label)}
          </span>
          <span class="badge-pill map-hide-mobile" style="border-color:${actHeader.accentColor}88;color:${actHeader.accentColor};font-size:10.5px">
            👑 ${esc(actHeader.bossLabel)}
          </span>
          <span class="map-act-stepper map-hide-mobile" aria-label="五幕进度">${actStepperHtml}</span>
          ${state.runMap.isDaily ? `<span class="badge-pill" style="border-color:#b46bff;color:#e4c4ff">📅 每日 ${esc(state.runMap.dailyDate ?? '')}</span><span class="badge-pill map-hide-mobile" style="border-color:#b46bff;color:#e4c4ff" title="${esc(getDailyModifier(state.runMap.dailyDate ?? '').desc)}">${getDailyModifier(state.runMap.dailyDate ?? '').icon} ${esc(getDailyModifier(state.runMap.dailyDate ?? '').name)}</span>` : ''}
          ${state.runMap.weekKey ? `<span class="badge-pill" style="border-color:#5ec8ff;color:#bfe9ff">🗓️ 每周 ${esc(state.runMap.weekKey)}</span>` : ''}
          ${state.covenantHeat ? `<span class="badge-pill" style="border-color:#ff7a3d;color:#ffc6a0" title="${esc((state.covenantNames ?? []).join('、'))}">🔥${state.covenantHeat}</span>` : ''}
          ${state.endlessDepth > 0 ? `<span class="badge-pill" style="border-color:#ff425e;color:#ff9dad">🌀 无尽 ${state.endlessDepth}层</span>` : ''}
          ${ownedRelics.length > 0 ? `<span class="badge-pill" style="border-color:#c084fc;color:#e9d5ff" title="${esc(ownedRelics.map((r) => r.name).join('、'))}">❖ 遗物 ${ownedRelics.length}</span>` : ''}
          <span class="badge-pill" style="border-color:#ff9d3b;color:#ffd19c">×${state.extractionMult.toFixed(1)}</span>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;flex-shrink:0;">
          <span class="res-chip">❤️ ${Math.round(state.hp)}/${Math.round(state.maxHp)}</span>
          <span class="res-chip map-hide-mobile">💧 ${Math.round(state.mp)}/${Math.round(state.maxMp)}</span>
          <span class="res-chip">${ICON_GOLD} ${state.gold}</span>
          <span class="res-chip">${ICON_CRYSTAL} +${state.crystalsEarned}</span>
          <span class="res-chip map-hide-mobile">${ICON_REVIVE} ${state.reviveCoins}</span>
          <button class="iron-btn map-drawer-toggle" id="map-info-toggle" type="button">📊 战魂详情</button>
          <button class="audio-toggle-btn ${state.audioMode === 'synth' ? 'is-synth' : ''}" id="map-audio-btn" type="button">
            ${state.audioMode === 'flow' ? '🎵 原声' : '🎹 合成'}
          </button>
          ${handlers.onOpenSettings ? '<button class="iron-btn" id="map-settings-btn" type="button" title="打开设置">⚙️ 设置</button>' : ''}
          ${handlers.onSaveToTitle ? '<button class="iron-btn" id="map-title-btn" type="button" title="自动保存进度并返回标题">🏠 保存回标题</button>' : ''}
          <button class="iron-btn" id="map-abandon-btn" type="button">放弃本局</button>
        </div>
      </div>

      <div class="map-main">
        <div class="gothic-panel map-board">
          <div class="map-board-head">
            <div>
              <div class="map-board-title">深渊星图路线抉择</div>
              <div class="map-board-sub">${recommendation ? `🎯 ${esc(recommendation.badge)}：${esc(recommendation.reason)}` : `点击金色脉冲节点直接进入关卡${nextReachableSummary ? ` · 可选：${esc(nextReachableSummary)}` : ''}`}</div>
            </div>
            <div class="map-legend">
              <span>⚔️ 战斗</span>
              <span style="color:#c27dff">🔮 裂隙魔碑</span>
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

        <div class="gothic-panel panel-scroll map-side-panel" id="map-side-panel" style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid rgba(255,255,255,0.08);padding-bottom:10px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <img src="${esc(assets.getUrl(state.classDef.portrait) || `./assets/portraits/${state.classDef.portrait}.png`)}" alt="" style="${state.classDef.portraitFilter ? `filter:${esc(state.classDef.portraitFilter)};` : ''}width:48px;height:48px;border-radius:8px;border:1px solid var(--border-gold);object-fit:cover;" onerror="this.style.display='none'" />
              <div>
                <div style="font-size:16px;font-weight:800;color:#fff3d6">${esc(state.classDef.name)} · ${esc(state.classDef.title)}</div>
                <div style="font-size:12px;color:var(--text-secondary)">药水 HP:${state.potions.hp} / MP:${state.potions.mp} · 重骰:${state.rerollsLeft}</div>
              </div>
            </div>
            <button class="iron-btn map-drawer-close" id="map-drawer-close" type="button">关闭</button>
          </div>

          ${
            aspectHtml
              ? `<div>
                  <div style="font-size:12px;font-weight:800;color:var(--gold);margin-bottom:6px;">⚒️ 武器核心蜕变</div>
                  ${aspectHtml}
                </div>`
              : ''
          }

          ${
            relicsHtml
              ? `<div>
                  <div style="font-size:12px;font-weight:800;color:#d8b4fe;margin-bottom:6px;">❖ 禁忌圣物 (${ownedRelics.length})</div>
                  ${relicsHtml}
                </div>`
              : ''
          }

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
  if (handlers.onOpenSettings) {
    container.querySelector('#map-settings-btn')?.addEventListener('click', handlers.onOpenSettings);
  }
  if (handlers.onSaveToTitle) {
    container.querySelector('#map-title-btn')?.addEventListener('click', handlers.onSaveToTitle);
  }
  container.querySelector('#map-abandon-btn')?.addEventListener('click', handlers.onAbandonRun);
  if (handlers.onRevertRunEquip) {
    const onRevert = handlers.onRevertRunEquip;
    container.querySelectorAll<HTMLButtonElement>('[data-revert-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = btn.dataset.revertSlot as EquipSlot;
        if (slot) onRevert(slot);
      });
    });
  }
  const drawer = container.querySelector<HTMLElement>('#map-side-panel');
  container.querySelector('#map-info-toggle')?.addEventListener('click', () => {
    drawer?.classList.toggle('is-open');
  });
  container.querySelector('#map-drawer-close')?.addEventListener('click', () => {
    drawer?.classList.remove('is-open');
  });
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
  enhanceModalA11y(container);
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
  enhanceModalA11y(container, { onEscape: opts.onLeave });
}

export function mountGoblinShopModal(
  container: HTMLElement,
  opts: {
    gold: number;
    listings: ShopListing[];
    /** Optional badge resolver for equipment upgrade preview (e.g. "⬆️ 购入即穿戴 +22 ATK"). */
    getUpgradeBadge?: (item: EquipmentItem) => string | null;
    onBuy: (listingId: string) => void;
    onLeave: () => void;
  },
): void {
  const rowsHtml = opts.listings
    .map((item) => {
      const affordable = opts.gold >= item.goldCost && !item.purchased;
      const borderColor = item.item ? RARITY_META[item.item.rarity].color : '#8e6c38';
      const upgradeNote = item.item && !item.purchased ? opts.getUpgradeBadge?.(item.item) : null;
      return `
        <div class="equip-item-card" style="border-color:${borderColor};display:flex;flex-direction:row;justify-content:space-between;align-items:center;gap:12px;">
          <div style="flex:1">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-size:14px;font-weight:800;color:#ffe8b8">${esc(item.title)}</span>
              ${upgradeNote ? `<span class="badge-pill" style="font-size:10px;padding:1px 7px;border-color:#52e088;color:#8effb5;background:rgba(16,54,32,0.85)">${esc(upgradeNote)}</span>` : ''}
            </div>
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
            <div style="font-size:21px;font-weight:900;color:#ffd24c;font-family:var(--font-display)">${ICON_SHOP} 裂隙行商</div>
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
  enhanceModalA11y(container, { onEscape: opts.onLeave });
}
