import type { ElementTag, EnemyId, MapNode, MapNodeType, RunMap } from '../types.ts';
import { ACT_COUNT, LAYERS_PER_ACT } from '../data/constants.ts';

// ============================================================================
// Seeded PRNG & Daily Challenge Date Seed
// ============================================================================

export function createSeededRng(seed: number): () => number {
  let state = (seed >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getDailyDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function hashDateSeed(dateStr: string): number {
  let h = 2166136261;
  for (let i = 0; i < dateStr.length; i++) {
    h ^= dateStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// ============================================================================
// 5-Act Campaign Metadata & Node Routing
// ============================================================================

export interface ActMapMeta {
  act: 1 | 2 | 3 | 4 | 5;
  bgKey: 'bg-forest' | 'bg-ruins' | 'bg-volcano' | 'bg-citadel' | 'bg-abyss';
  title: string;
  shortName: string;
  bossId: EnemyId;
  bossLabel: string;
}

export const ACT_MAP_META: Record<1 | 2 | 3 | 4 | 5, ActMapMeta> = {
  1: {
    act: 1,
    bgKey: 'bg-forest',
    title: '暮光古林 · 裂隙外围',
    shortName: '幽影古林',
    bossId: 'boss_tau',
    bossLabel: '铁角督军·莫格罗斯',
  },
  2: {
    act: 2,
    bgKey: 'bg-ruins',
    title: '灰烬遗迹 · 守卫高墙',
    shortName: '荒漠遗迹',
    bossId: 'boss_astral_phantom',
    bossLabel: '星陨秘影 · 裂隙领主',
  },
  3: {
    act: 3,
    bgKey: 'bg-volcano',
    title: '熔岩要塞 · 锻铁核心',
    shortName: '熔岩要塞',
    bossId: 'boss_iron_fortress',
    bossLabel: '熔铁堡垒核心',
  },
  4: {
    act: 4,
    bgKey: 'bg-citadel',
    title: '苍穹浮城 · 霜星圣殿',
    shortName: '苍穹浮城',
    bossId: 'boss_frost_archon',
    bossLabel: '苍穹执政官 · 霜星圣影',
  },
  5: {
    act: 5,
    bgKey: 'bg-abyss',
    title: '深渊王座 · 终焉回响',
    shortName: '深渊王座',
    bossId: 'boss_abyss_lord',
    bossLabel: '深渊魔君·终焉',
  },
};

export function getActMapMeta(act: number): ActMapMeta {
  const clamped = Math.max(1, Math.min(ACT_COUNT, Math.round(act))) as 1 | 2 | 3 | 4 | 5;
  return ACT_MAP_META[clamped] ?? ACT_MAP_META[1];
}

const NODE_LABELS: Record<MapNodeType, string> = {
  combat: '深渊激战',
  hell_pillar: '裂隙魔碑',
  campfire: '营地篝火',
  altar: '祝福祭坛',
  shop: '裂隙行商',
  event: '未知事件',
  boss: '领主殿堂',
};

export const ACT_BOSS_LABELS: Record<number, string> = {
  1: ACT_MAP_META[1].bossLabel,
  2: ACT_MAP_META[2].bossLabel,
  3: ACT_MAP_META[3].bossLabel,
  4: ACT_MAP_META[4].bossLabel,
  5: ACT_MAP_META[5].bossLabel,
};

export function getActBgKey(act: number, type: MapNodeType = 'combat'): string {
  if (type === 'hell_pillar' && act >= 5) return 'bg-abyss';
  return getActMapMeta(act).bgKey;
}

function makeNodeId(act: number, layer: number, col: number): string {
  return `a${act}_l${layer}_c${col}`;
}

const REWARD_FOCUS_POOL: ReadonlyArray<ElementTag | 'relic'> = [
  'blood',
  'thunder',
  'frost',
  'void',
  'relic',
];

function shuffleList<T>(arr: readonly T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickMiddleLayerTypes(
  act: number,
  rng: () => number,
): MapNodeType[][] {
  // Layers 1, 2, 3, 4 each have 3 columns -> 12 middle slots per act.
  // Layers 0 (all combat), 1 (all combat/pillar), and 3 (all combat/pillar)
  // mathematically guarantee every reachable route hits >= 3 fights + 1 boss per act,
  // while Layers 2 & 4 deliver rich build/rest choices across all 5 Acts.
  const l1Pool: MapNodeType[] = ['combat', 'hell_pillar', 'combat'];
  const l2Pool: MapNodeType[] = ['combat', 'event', 'shop'];
  const l3Pool: MapNodeType[] =
    act >= 4 ? ['hell_pillar', 'combat', 'hell_pillar'] : ['hell_pillar', 'combat', 'combat'];
  const l4Pool: MapNodeType[] = [
    'campfire',
    'altar',
    act >= 2 ? 'hell_pillar' : 'event',
  ];

  return [
    shuffleList(l1Pool, rng),
    shuffleList(l2Pool, rng),
    shuffleList(l3Pool, rng),
    shuffleList(l4Pool, rng),
  ];
}

function buildActNodes(
  act: number,
  rng: () => number,
  nodes: Record<string, MapNode>,
): string[] {
  const layerIds: string[][] = [];
  const midTypes = pickMiddleLayerTypes(act, rng);
  let entryIds: string[] = [];

  for (let layer = 0; layer < LAYERS_PER_ACT; layer++) {
    const ids: string[] = [];
    if (layer === 0) {
      // 3 entry combat nodes with distinct directional build focuses
      const colCount = 3;
      const entryFocuses = shuffleList(REWARD_FOCUS_POOL, rng);
      for (let col = 0; col < colCount; col++) {
        const id = makeNodeId(act, layer, col);
        ids.push(id);
        nodes[id] = {
          id,
          act,
          layer,
          col,
          type: 'combat',
          label: NODE_LABELS.combat,
          nextIds: [],
          visited: false,
          cleared: false,
          roomBgKey: getActBgKey(act, 'combat'),
          rewardFocus: entryFocuses[col % entryFocuses.length],
        };
      }
      entryIds = [...ids];
    } else if (layer < LAYERS_PER_ACT - 1) {
      // Layers 1..4: 3 branching nodes each
      const types = midTypes[layer - 1];
      const layerFocuses = shuffleList(REWARD_FOCUS_POOL, rng);
      let focusIdx = 0;
      for (let col = 0; col < types.length; col++) {
        const id = makeNodeId(act, layer, col);
        const type = types[col];
        ids.push(id);
        nodes[id] = {
          id,
          act,
          layer,
          col,
          type,
          label: NODE_LABELS[type],
          nextIds: [],
          visited: false,
          cleared: false,
          roomBgKey: getActBgKey(act, type),
          rewardFocus:
            type === 'combat'
              ? layerFocuses[focusIdx++ % layerFocuses.length]
              : undefined,
        };
      }
    } else {
      // Layer 5: Single Boss node
      const id = makeNodeId(act, layer, 0);
      ids.push(id);
      nodes[id] = {
        id,
        act,
        layer,
        col: 0,
        type: 'boss',
        label: ACT_BOSS_LABELS[act] ?? NODE_LABELS.boss,
        nextIds: [],
        visited: false,
        cleared: false,
        roomBgKey: getActBgKey(act, 'boss'),
      };
    }
    layerIds.push(ids);
  }

  // Connect layers 0..(LAYERS_PER_ACT - 3) -> layer+1 ensuring full reachability
  for (let layer = 0; layer < LAYERS_PER_ACT - 2; layer++) {
    const currIds = layerIds[layer];
    const nextIds = layerIds[layer + 1];
    const incoming = new Set<string>();

    for (let col = 0; col < currIds.length; col++) {
      const node = nodes[currIds[col]];
      const candidates = [col];
      if (col > 0 && rng() < 0.6) candidates.push(col - 1);
      if (col < nextIds.length - 1 && rng() < 0.6) candidates.push(col + 1);

      const uniqueCols = Array.from(new Set(candidates)).sort((a, b) => a - b);
      for (const nc of uniqueCols) {
        const targetId = nextIds[nc];
        node.nextIds.push(targetId);
        incoming.add(targetId);
      }
    }

    // Guarantee every node in nextIds has at least 1 parent
    for (let nc = 0; nc < nextIds.length; nc++) {
      const targetId = nextIds[nc];
      if (!incoming.has(targetId)) {
        const parentCol = Math.min(currIds.length - 1, nc);
        nodes[currIds[parentCol]].nextIds.push(targetId);
      }
    }
  }

  // Connect all layer (LAYERS_PER_ACT - 2) nodes to Boss node in layer (LAYERS_PER_ACT - 1)
  const preBossIds = layerIds[LAYERS_PER_ACT - 2];
  const bossId = layerIds[LAYERS_PER_ACT - 1][0];
  for (const pid of preBossIds) {
    nodes[pid].nextIds.push(bossId);
  }

  return entryIds;
}

export interface GenerateRunMapOptions {
  seed?: number;
  weekKey?: string;
  isDaily?: boolean;
  dailyDate?: string;
  /** Optional act cap (e.g. demo mode or targeted single-act preview), defaults to ACT_COUNT (5). */
  acts?: number;
}

/**
 * Generates a single deterministic act's nodes and entry IDs (supports Act 1..5).
 */
export function generateActMap(
  act: number,
  seed: number = 1,
): { act: number; nodes: Record<string, MapNode>; entryNodeIds: string[]; meta: ActMapMeta } {
  const safeAct = Math.max(1, Math.min(ACT_COUNT, Math.round(act)));
  const rng = createSeededRng((seed ^ (safeAct * 0x9e3779b1)) >>> 0);
  const nodes: Record<string, MapNode> = {};
  const entryNodeIds = buildActNodes(safeAct, rng, nodes);
  return {
    act: safeAct,
    nodes,
    entryNodeIds,
    meta: getActMapMeta(safeAct),
  };
}

export function generateRunMap(opts?: GenerateRunMapOptions): RunMap {
  const isDaily = Boolean(opts?.isDaily);
  const dailyDate = isDaily
    ? (opts?.dailyDate ?? getDailyDateString())
    : undefined;
  const seed =
    opts?.seed !== undefined
      ? opts.seed >>> 0
      : isDaily && dailyDate
        ? hashDateSeed(`abyss_daily_${dailyDate}`)
        : ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0);

  const actTotal = Math.max(1, Math.min(ACT_COUNT, Math.round(opts?.acts ?? ACT_COUNT)));
  const rng = createSeededRng(seed);
  const nodes: Record<string, MapNode> = {};
  const actEntryNodeIds: Record<number, string[]> = {};

  for (let act = 1; act <= actTotal; act++) {
    actEntryNodeIds[act] = buildActNodes(act, rng, nodes);
  }

  return {
    seed,
    isDaily,
    weekKey: opts?.weekKey,
    dailyDate,
    acts: actTotal,
    layersPerAct: LAYERS_PER_ACT,
    nodes,
    actEntryNodeIds,
    currentAct: 1,
    currentNodeId: null,
  };
}

export function getActNodesByLayer(map: RunMap, act: number): MapNode[][] {
  const layers: MapNode[][] = Array.from({ length: map.layersPerAct }, () => []);
  for (const node of Object.values(map.nodes)) {
    if (node.act === act && node.layer >= 0 && node.layer < map.layersPerAct) {
      layers[node.layer].push(node);
    }
  }
  for (const layer of layers) {
    layer.sort((a, b) => a.col - b.col);
  }
  return layers;
}

export function getAvailableNodeIds(map: RunMap): string[] {
  if (!map.currentNodeId) {
    return [...(map.actEntryNodeIds[map.currentAct] ?? [])];
  }
  const curr = map.nodes[map.currentNodeId];
  if (!curr || !curr.cleared) {
    return [];
  }
  if (curr.type === 'boss') {
    if (curr.act < map.acts) {
      return [...(map.actEntryNodeIds[curr.act + 1] ?? [])];
    }
    return [];
  }
  return [...curr.nextIds];
}

export function selectMapNode(map: RunMap, nodeId: string): RunMap {
  const target = map.nodes[nodeId];
  if (!target) return map;

  const updatedNodes: Record<string, MapNode> = {
    ...map.nodes,
    [nodeId]: {
      ...target,
      visited: true,
    },
  };

  return {
    ...map,
    nodes: updatedNodes,
    currentAct: target.act,
    currentNodeId: nodeId,
  };
}

export function markNodeCleared(map: RunMap, nodeId?: string): RunMap {
  const targetId = nodeId ?? map.currentNodeId;
  if (!targetId) return map;
  const target = map.nodes[targetId];
  if (!target) return map;

  return {
    ...map,
    nodes: {
      ...map.nodes,
      [targetId]: {
        ...target,
        visited: true,
        cleared: true,
      },
    },
  };
}
