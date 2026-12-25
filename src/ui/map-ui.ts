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

const NODE_VISUAL: Record<MapNodeType, { icon: string; color: string }> = {
  combat: { icon: '⚔️', color: '#d4c6a8' },
  hell_pillar: { icon: '🔮', color: '#c27dff' },
  campfire: { icon: '🔥', color: '#ff9d3b' },
  altar: { icon: '🩸', color: '#ff425e' },
  shop: { icon: ICON_SHOP, color: '#ffd24c' },
  event: { icon: '❓', color: '#7fe0c8' },
  boss: { icon: '👑', color: '#ff3b56' },
};

function getNodeMeta(type: MapNodeType): { icon: string; tag: string; color: string; desc: string } {
  const vis = NODE_VISUAL[type];
  return {
    icon: vis.icon,
    color: vis.color,
    tag: t(`map.node.${type}`),
    desc: t(`map.node.${type}Desc`),
  };
}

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
  { icon: string; zh: string; en: string; color: string }
> = {
  blood: { icon: '🩸', zh: '血系', en: 'Blood', color: '#ff5268' },
  thunder: { icon: '⚡', zh: '雷系', en: 'Thunder', color: '#5ec8ff' },
  frost: { icon: '❄️', zh: '冰系', en: 'Frost', color: '#8ce9ff' },
  void: { icon: ICON_VOID, zh: '虚空', en: 'Void', color: '#c27dff' },
  relic: { icon: '⚔️', zh: '遗物', en: 'Relic', color: '#ffd24c' },
};

function focusLabel(key: ElementTag | 'relic', isEn: boolean): string {
  const m = REWARD_FOCUS_META[key];
  return isEn ? m.en : m.zh;
}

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

  const isEn = getLocale() === 'en-US';
  const nodesHtml = layers
    .flat()
    .map((node) => {
      const pos = positions.get(node.id)!;
      const meta = getNodeMeta(node.type);
      const focusMeta = node.rewardFocus ? REWARD_FOCUS_META[node.rewardFocus] : null;
      const fLbl = node.rewardFocus ? focusLabel(node.rewardFocus, isEn) : '';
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
      const focusTip = focusMeta ? ` · ${isEn ? 'Focus' : '构筑倾向'}: ${fLbl}` : '';
      const displayNodeLabel = isEn && node.type !== 'boss' ? meta.tag : node.label;

      return `
        <button
          class="${cls}"
          data-node-id="${node.id}"
          title="${esc(meta.tag)}: ${esc(meta.desc)}${esc(focusTip)}"
          style="left:${pos.xPct}%;top:${pos.yPct}%;${reachable ? `border-color:${focusMeta ? focusMeta.color : meta.color}` : ''}"
          ${reachable ? '' : 'disabled'}
          type="button"
        >
          <span class="map-node-icon" style="font-size:${node.type === 'boss' ? '24px' : '20px'};line-height:1">${meta.icon}</span>
          <span class="map-node-label" style="color:${meta.color}">${esc(displayNodeLabel)}</span>
          ${focusMeta ? `<span class="map-focus-badge" style="border-color:${focusMeta.color};color:${focusMeta.color}">${focusMeta.icon}${esc(fLbl)}</span>` : ''}
          ${isRec ? `<span class="map-rec-badge">${esc(isEn ? 'REC' : recommendation!.badge)}</span>` : ''}
          ${node.cleared ? '<span style="position:absolute;top:-6px;right:-6px;background:#52e088;color:#08120c;border-radius:999px;font-size:10px;font-weight:900;padding:1px 5px">✓</span>' : ''}
          ${isCurrent && !node.cleared ? `<span style="position:absolute;bottom:-7px;background:#ffb038;color:#140e07;border-radius:999px;font-size:9px;font-weight:900;padding:1px 5px">${isEn ? 'HERE' : '当前'}</span>` : ''}
        </button>
      `;
    })
    .join('');

  const boonsListHtml =
    state.ownedBoonIds.length === 0 && state.ownedDuoIds.length === 0
      ? `<div style="font-size:12px;color:var(--text-muted)">${isEn ? 'No boons yet. Clear combat rooms to draft elemental boons.' : '尚未契约元素祝福，通关战斗房间后可选取。'}</div>`
      : [
          ...state.ownedDuoIds.map((id) => {
            const d = DUO_MAP[id];
            return d
              ? `<div style="font-size:12px;color:#ffd35c;font-weight:700">${cleanIcon(d.icon)} [${esc(t('boon.rarity.duo'))}] ${esc(d.name)}</div>`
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
          ? ` <button class="iron-btn" data-revert-slot="${item.slot}" type="button" style="padding:0 6px;font-size:10px;margin-left:4px" title="${isEn ? 'Revert to hub gear' : '切回局外原装'}">${isEn ? '↺Revert' : '↺换回'}</button>`
          : '';
      return `<div style="font-size:12px;color:${rMeta.color};display:flex;align-items:center;flex-wrap:wrap;gap:4px;"><span>+${item.enhanceLevel} ${esc(item.name)}${esc(setLabel)}</span>${isRunNew ? `<span class="badge-pill" style="font-size:9px;padding:0 5px;border-color:#52e088;color:#8effb5">${isEn ? 'Run Loot' : '本局穿戴'}</span>` : ''}${revertBtn}</div>`;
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
      const m = getNodeMeta(n.type);
      const f = n.rewardFocus ? `(${focusLabel(n.rewardFocus, isEn)})` : '';
      return `${m.icon} ${isEn ? m.tag : n.label}${f}`;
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
                `<span class="relic-chip rarity-${r.rarity}" title="${esc(`${r.name}: ${r.desc} ${r.curseDesc}`)}"><span>${cleanIcon(r.icon)}</span><strong>${esc(r.name)}</strong></span>`,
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
    return `<span class="map-act-step ${isCurr ? 'is-current' : ''} ${isDone ? 'is-done' : ''}" title="${esc(isEn ? `Act ${a}/${totalActs} · ${t(`act.${aMeta.act}`)}` : `第 ${a}/${totalActs} 幕 · ${aMeta.title}（首领：${aMeta.bossLabel}）`)}">${a}</span>`;
  }).join('');

  const boardTitle = isEn ? 'Abyss Star Map · Route Choice' : '深渊星图路线抉择';
  const boardSub = recommendation && !isEn
    ? `🎯 ${recommendation.badge}：${recommendation.reason}`
    : isEn
      ? `Select a glowing golden node to enter${nextReachableSummary ? ` · Next: ${nextReachableSummary}` : ''}`
      : `点击金色脉冲节点直接进入关卡${nextReachableSummary ? ` · 可选：${nextReachableSummary}` : ''}`;

  container.innerHTML = `
    <div class="map-screen">
      <div class="gothic-panel map-header">
        <div class="map-header-left">
          <span class="badge-pill" style="border-color:${actHeader.accentColor};color:#ffe6a1">
            ${esc(actHeader.label)}
          </span>
          <span class="badge-pill map-hide-mobile" style="border-color:${actHeader.accentColor}88;color:${actHeader.accentColor};font-size:10.5px">
            👑 ${esc(actHeader.bossLabel)}
          </span>
          <span class="map-act-stepper map-hide-mobile" aria-label="${isEn ? '5-Act Progress' : '五幕进度'}">${actStepperHtml}</span>
          ${state.runMap.isDaily ? `<span class="badge-pill" style="border-color:#b46bff;color:#e4c4ff">📅 ${isEn ? 'Daily' : '每日'} ${esc(state.runMap.dailyDate ?? '')}</span><span class="badge-pill map-hide-mobile" style="border-color:#b46bff;color:#e4c4ff" title="${esc(getDailyModifier(state.runMap.dailyDate ?? '').desc)}">${getDailyModifier(state.runMap.dailyDate ?? '').icon} ${esc(getDailyModifier(state.runMap.dailyDate ?? '').name)}</span>` : ''}
          ${state.runMap.weekKey ? `<span class="badge-pill" style="border-color:#5ec8ff;color:#bfe9ff">🗓️ ${isEn ? 'Weekly' : '每周'} ${esc(state.runMap.weekKey)}</span>` : ''}
          ${state.covenantHeat ? `<span class="badge-pill" style="border-color:#ff7a3d;color:#ffc6a0" title="${esc((state.covenantNames ?? []).join(', '))}">🔥${state.covenantHeat}</span>` : ''}
          ${state.endlessDepth > 0 ? `<span class="badge-pill" style="border-color:#ff425e;color:#ff9dad">🌀 ${esc(t('hud.endlessDepth', { depth: state.endlessDepth }))}</span>` : ''}
          ${ownedRelics.length > 0 ? `<span class="badge-pill" style="border-color:#c084fc;color:#e9d5ff" title="${esc(ownedRelics.map((r) => r.name).join(', '))}">❖ ${ownedRelics.length}</span>` : ''}
          <span class="badge-pill" style="border-color:#ff9d3b;color:#ffd19c">×${state.extractionMult.toFixed(1)}</span>
        </div>
        <div class="map-header-right">
          <span class="res-chip">❤️ ${Math.round(state.hp)}/${Math.round(state.maxHp)}</span>
          <span class="res-chip map-hide-mobile">💧 ${Math.round(state.mp)}/${Math.round(state.maxMp)}</span>
          <span class="res-chip">${ICON_GOLD} ${state.gold}</span>
          <span class="res-chip">${ICON_CRYSTAL} +${state.crystalsEarned}</span>
          <span class="res-chip map-hide-mobile">${ICON_REVIVE} ${state.reviveCoins}</span>
          <button class="iron-btn map-drawer-toggle" id="map-info-toggle" type="button">📊 ${esc(t('map.header.info'))}</button>
          <button class="audio-toggle-btn ${state.audioMode === 'synth' ? 'is-synth' : ''}" id="map-audio-btn" type="button">
            ${esc(state.audioMode === 'flow' ? t('title.audioFlow') : t('title.audioSynth'))}
          </button>
          ${handlers.onOpenSettings ? `<button class="iron-btn" id="map-settings-btn" type="button" title="${esc(t('map.header.settings'))}">⚙️ ${esc(t('map.header.settings'))}</button>` : ''}
          ${handlers.onSaveToTitle ? `<button class="iron-btn" id="map-title-btn" type="button" title="${esc(t('map.header.title'))}">🏠 ${esc(t('map.header.title'))}</button>` : ''}
          <button class="iron-btn" id="map-abandon-btn" type="button">${esc(t('map.header.abandon'))}</button>
        </div>
      </div>

      <div class="map-main">
        <div class="gothic-panel map-board">
          <div class="map-board-head">
            <div>
              <div class="map-board-title">${esc(boardTitle)}</div>
              <div class="map-board-sub">${esc(boardSub)}</div>
            </div>
            <div class="map-legend">
              <span>⚔️ ${esc(t('map.node.combat'))}</span>
              <span style="color:#c27dff">🔮 ${esc(t('map.node.hell_pillar'))}</span>
              <span style="color:#ff9d3b">🔥 ${esc(t('map.node.campfire'))}</span>
              <span style="color:#ff425e">🩸 ${esc(t('map.node.altar'))}</span>
              <span style="color:#ffd24c">${ICON_SHOP} ${esc(t('map.node.shop'))}</span>
            </div>
          </div>
          <div class="map-graph-scroll" id="map-graph-scroll">
            <div class="map-graph-area">
              <svg width="100%" height="100%" style="position:absolute;inset:0;pointer-events:none;">
                ${linesSvg.join('')}
              </svg>
              ${nodesHtml}
            </div>
          </div>
        </div>

        <div class="map-drawer-backdrop" id="map-drawer-backdrop" aria-hidden="true"></div>
        <div class="gothic-panel panel-scroll map-side-panel" id="map-side-panel" style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid rgba(255,255,255,0.08);padding-bottom:10px;">
            <div style="display:flex;align-items:center;gap:10px;">
              <img src="${esc(assets.getUrl(state.classDef.portrait) || `./assets/portraits/${state.classDef.portrait}.png`)}" alt="" style="${state.classDef.portraitFilter ? `filter:${esc(state.classDef.portraitFilter)};` : ''}width:48px;height:48px;border-radius:8px;border:1px solid var(--border-gold);object-fit:cover;" onerror="this.style.display='none'" />
              <div>
                <div style="font-size:16px;font-weight:800;color:#fff3d6">${esc(isEn ? t(`class.${state.classDef.id}`) : `${state.classDef.name} · ${state.classDef.title}`)}</div>
                <div style="font-size:12px;color:var(--text-secondary)">${esc(t('map.drawer.title'))} · HP:${state.potions.hp} / MP:${state.potions.mp} · 🎲${state.rerollsLeft}</div>
              </div>
            </div>
            <button class="iron-btn map-drawer-close" id="map-drawer-close" type="button">${esc(t('map.header.closeDrawer'))}</button>
          </div>

          ${
            aspectHtml
              ? `<div>
                  <div style="font-size:12px;font-weight:800;color:var(--gold);margin-bottom:6px;">⚒️ ${esc(t('boon.aspectTitle'))}</div>
                  ${aspectHtml}
                </div>`
              : ''
          }

          ${
            relicsHtml
              ? `<div>
                  <div style="font-size:12px;font-weight:800;color:#d8b4fe;margin-bottom:6px;">❖ ${esc(t('pause.relics', { count: ownedRelics.length }))}</div>
                  ${relicsHtml}
                </div>`
              : ''
          }

          <div>
            <div style="font-size:12px;font-weight:800;color:var(--gold);margin-bottom:6px;">${isEn ? 'Elemental Resonance' : '元素羁绊共鸣'}</div>
            ${renderElementalBondBar(state.ownedBoonIds, state.ownedDuoIds)}
          </div>

          <div>
            <div style="font-size:12px;font-weight:800;color:var(--gold);margin-bottom:6px;">${esc(t('pause.stats'))}</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 10px;font-size:12px;color:#d8d0e6;">
              <span>${esc(t('pause.statAtk'))}: +${Math.round(state.mods.atkPct * 100)}%</span>
              <span>${esc(t('pause.statCrit'))}: +${Math.round(state.mods.critRateBonus * 100)}%</span>
              <span>${isEn ? 'Skill DMG' : '技能增伤'}: +${Math.round(state.mods.skillDmgPct * 100)}%</span>
              <span>${isEn ? 'CDR' : '冷却缩减'}: ${Math.round(state.mods.cdrPct * 100)}%</span>
              <span>${esc(t('pause.statSpd'))}: +${Math.round(state.mods.atkSpeedPct * 100)}%</span>
              <span>${isEn ? 'Lifesteal' : '生命汲取'}: ${(state.mods.lifestealPct * 100).toFixed(1)}%</span>
            </div>
          </div>

          <div>
            <div style="font-size:12px;font-weight:800;color:var(--gold);margin-bottom:6px;">${esc(t('pause.gear'))} (${state.equippedItems.length})</div>
            <div style="display:flex;flex-direction:column;gap:4px">${equipHtml || `<span style="font-size:12px;color:var(--text-muted)">${esc(t('settings.saves.empty'))}</span>`}</div>
          </div>

          <div>
            <div style="font-size:12px;font-weight:800;color:var(--gold);margin-bottom:6px;">${esc(t('pause.boonsTitle', { count: state.ownedBoonIds.length + state.ownedDuoIds.length }))}</div>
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

  // Auto-scroll portrait map container to keep reachable node centered
  const graphScroll = container.querySelector<HTMLElement>('#map-graph-scroll');
  const firstReachable = container.querySelector<HTMLElement>('.map-node-btn.reachable');
  if (graphScroll && firstReachable && graphScroll.scrollWidth > graphScroll.clientWidth + 4) {
    const targetLeft = Math.max(0, firstReachable.offsetLeft - graphScroll.clientWidth * 0.45);
    graphScroll.scrollLeft = targetLeft;
  }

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
  const backdrop = container.querySelector<HTMLElement>('#map-drawer-backdrop');
  const setDrawerOpen = (open: boolean) => {
    drawer?.classList.toggle('is-open', open);
    backdrop?.classList.toggle('is-open', open);
  };
  container.querySelector('#map-info-toggle')?.addEventListener('click', () => {
    setDrawerOpen(!drawer?.classList.contains('is-open'));
  });
  container.querySelector('#map-drawer-close')?.addEventListener('click', () => setDrawerOpen(false));
  backdrop?.addEventListener('click', () => setDrawerOpen(false));

  const onDrawerKey = (ev: KeyboardEvent): void => {
    if (!drawer || !drawer.isConnected) {
      window.removeEventListener('keydown', onDrawerKey, true);
      return;
    }
    if (ev.key === 'Escape' && drawer.classList.contains('is-open')) {
      ev.preventDefault();
      ev.stopPropagation();
      setDrawerOpen(false);
    }
  };
  window.addEventListener('keydown', onDrawerKey, true);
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
  const isEn = getLocale() === 'en-US';
  const healPct = Math.round((opts.restHealPct ?? 0.45) * 100);
  container.innerHTML = `
    <div class="modal-overlay" data-modal="campfire">
      <div class="gothic-panel" style="width:620px;max-width:100%;padding:24px;display:flex;flex-direction:column;gap:16px;">
        <div style="text-align:center">
          <div style="font-size:34px;margin-bottom:4px">🔥</div>
          <div style="font-size:22px;font-weight:900;color:#ffd88a;font-family:var(--font-display)">${esc(t('map.campfire.title'))}</div>
          <div style="font-size:13px;color:var(--text-secondary);margin-top:4px">HP ${Math.round(opts.hp)}/${Math.round(opts.maxHp)} · MP ${Math.round(opts.mp)}/${Math.round(opts.maxMp)}</div>
        </div>
        <div class="modal-two-col" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <button class="boon-card" id="camp-rest-btn" data-hotkey="1" style="min-height:150px;border-color:#52e088" type="button">
            <div>
              <div style="font-size:18px;font-weight:800;color:#8effb5">${ICON_HP_POT} ${esc(t('map.campfire.rest'))}</div>
              <div style="font-size:13px;color:#d6cee3;margin-top:8px;line-height:1.5">${isEn ? `Restore ${healPct}% Max HP & 55% Max MP, plus +1 HP Potion.` : `立即恢复 ${healPct}% 最大生命与 55% 最大魔法值，并补充 +1 生命药剂。`}</div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#8effb5;font-weight:700"><span class="hotkey-badge">[1]</span><span>${esc(t('modal.choose'))}</span></div>
          </button>
          <button class="boon-card" id="camp-temper-btn" data-hotkey="2" style="min-height:150px;border-color:#ffb038" type="button">
            <div>
              <div style="font-size:18px;font-weight:800;color:#ffd88a">⚒️ ${esc(t('map.campfire.temper'))}</div>
              <div style="font-size:13px;color:#d6cee3;margin-top:8px;line-height:1.5">${isEn ? 'Gain +15% Attack for this run and +1 Fate Reroll immediately.' : '本局武器攻击力永久 +15%，并立刻获得 +1 次【命运重骰】骰子。'}</div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#ffd88a;font-weight:700"><span class="hotkey-badge">[2]</span><span>${esc(t('modal.choose'))}</span></div>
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
  const isEn = getLocale() === 'en-US';
  const hpCost = Math.max(20, Math.round(opts.hp * 0.2));
  const canSacrifice = opts.hp > hpCost + 25;

  container.innerHTML = `
    <div class="modal-overlay" data-modal="altar">
      <div class="gothic-panel" style="width:680px;max-width:100%;padding:24px;display:flex;flex-direction:column;gap:16px;">
        <div style="text-align:center">
          <div style="font-size:34px;margin-bottom:4px">🩸</div>
          <div style="font-size:22px;font-weight:900;color:#ff8699;font-family:var(--font-display)">${esc(t('map.altar.title'))}</div>
          <div style="font-size:13px;color:var(--text-secondary);margin-top:4px">${esc(t('map.node.altarDesc'))}</div>
        </div>
        <div class="modal-two-col" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <button class="boon-card" id="altar-blood-btn" data-hotkey="1" ${canSacrifice ? '' : 'disabled'} style="min-height:150px;border-color:#ff425e;${canSacrifice ? '' : 'opacity:0.45;cursor:not-allowed'}" type="button">
            <div>
              <div style="font-size:18px;font-weight:800;color:#ff8699">🩸 ${esc(t('map.altar.sacrifice'))}</div>
              <div style="font-size:13px;color:#d6cee3;margin-top:8px;line-height:1.5">${isEn ? `Sacrifice ${hpCost} current HP to trigger an immediate Elemental Boon draft!` : `献祭 ${hpCost} 点当前生命值，立刻触发一次【元素祝福三选一】！`}</div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#ff8699;font-weight:700">${canSacrifice ? '<span class="hotkey-badge">[1]</span>' : '<span></span>'}<span>${canSacrifice ? esc(t('modal.choose')) : (isEn ? 'Low HP' : '生命不足')}</span></div>
          </button>
          <button class="boon-card" id="altar-gold-btn" data-hotkey="2" style="min-height:150px;border-color:#b46bff" type="button">
            <div>
              <div style="font-size:18px;font-weight:800;color:#d8afff">🔮 ${isEn ? 'Abyssal Offering' : '深渊赐财'}</div>
              <div style="font-size:13px;color:#d6cee3;margin-top:8px;line-height:1.5">${isEn ? 'Safe prayer: immediately receive +160 Run Gold and +10 Abyss Crystals.' : '无损祈愿，直接获得 +160 局内金币 与 +10 深渊结晶。'}</div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#d8afff;font-weight:700"><span class="hotkey-badge">[2]</span><span>${esc(t('modal.choose'))}</span></div>
          </button>
        </div>
        <div style="text-align:center">
          <button class="iron-btn" id="altar-leave-btn" type="button" data-back="1">${esc(t('map.altar.leave'))}</button>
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
  const isEn = getLocale() === 'en-US';
  const rowsHtml = opts.listings
    .map((item, idx) => {
      const affordable = opts.gold >= item.goldCost && !item.purchased;
      const borderColor = item.item ? RARITY_META[item.item.rarity].color : '#8e6c38';
      const upgradeNote = item.item && !item.purchased ? opts.getUpgradeBadge?.(item.item) : null;
      return `
        <div class="equip-item-card" style="border-color:${borderColor};display:flex;flex-direction:row;justify-content:space-between;align-items:center;gap:12px;">
          <div style="flex:1;min-width:0;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span style="font-size:14px;font-weight:800;color:#ffe8b8">${esc(item.title)}</span>
              ${upgradeNote ? `<span class="badge-pill" style="font-size:10px;padding:1px 7px;border-color:#52e088;color:#8effb5;background:rgba(16,54,32,0.85)">${esc(upgradeNote)}</span>` : ''}
            </div>
            <div style="font-size:12px;color:var(--text-secondary);margin-top:3px">${esc(item.desc)}</div>
          </div>
          <button class="bronze-btn ${affordable ? 'primary' : ''}" data-buy-id="${item.id}" ${idx < 4 ? `data-hotkey="${idx + 1}"` : ''} ${affordable ? '' : 'disabled'} type="button">
            ${idx < 4 && affordable ? `<span class="hotkey-badge">[${idx + 1}]</span> ` : ''}${item.purchased ? esc(t('map.shop.sold')) : `${esc(t('map.shop.buy'))} · ${ICON_GOLD} ${item.goldCost}`}
          </button>
        </div>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="modal-overlay" data-modal="shop">
      <div class="gothic-panel" style="width:740px;max-width:100%;padding:22px;display:flex;flex-direction:column;gap:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div>
            <div style="font-size:21px;font-weight:900;color:#ffd24c;font-family:var(--font-display)">${ICON_SHOP} ${esc(t('map.shop.title'))}</div>
            <div style="font-size:12px;color:var(--text-secondary)">${esc(t('map.node.shopDesc'))}</div>
          </div>
          <div class="res-chip" style="border-color:#ffd24c;color:#ffe69e">${isEn ? 'Gold' : '当前金币'}: ${ICON_GOLD} ${opts.gold}</div>
        </div>
        <div class="shop-listings-scroll">
          ${rowsHtml}
        </div>
        <div style="display:flex;justify-content:flex-end;">
          <button class="bronze-btn" id="shop-leave-btn" type="button" data-back="1">${esc(t('map.shop.leave'))} →</button>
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
