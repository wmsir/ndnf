// Balance report: a scripted bot plays all 10 classes across all 5 Acts + Challenges + Iron Assault milestones
// (Stages 1/5/10/25/50/99) + 50F Hero Trial floors + Endless milestone twin-bosses + 2P Co-op AI buddy,
// and prints clear rate, clear time, and HP left.
//   npm run playtest            (normal difficulty)
//   npm run playtest -- king    (another difficulty)
import { makeLoadout, playRoom } from './playtest-lib.mjs';

const difficultyId = process.argv[2] ?? 'normal';
const SEEDS = [11, 22, 33, 44, 55, 66];
const CLASSES = [
  'berserker',
  'blademaster',
  'elementalist',
  'warden',
  'gunner',
  'assassin',
  'paladin',
  'brawler',
  'archer',
  'mecha',
];
const ROOMS = [
  ['combat', 1],
  ['combat', 2],
  ['combat', 3],
  ['combat', 4],
  ['combat', 5],
  ['hell_pillar', 2],
  ['boss', 1],
  ['boss', 2],
  ['boss', 3],
  ['boss', 4],
  ['boss', 5],
];

const COL_W = 14;
console.log(`难度 ${difficultyId} · 全 10 职业 × 5 幕 · 每格 ${SEEDS.length} 局 · 通关率 / 用时 / 剩血`);
console.log(['房间'.padEnd(14), ...CLASSES.map((c) => c.padEnd(COL_W))].join(''));
const totals = Object.fromEntries(CLASSES.map((c) => [c, { clears: 0, runs: 0, secs: 0, hp: 0 }]));

for (const [mode, act] of ROOMS) {
  const cells = [];
  for (const classId of CLASSES) {
    let clears = 0;
    let secs = 0;
    let hp = 0;
    for (const seed of SEEDS) {
      const r = playRoom({
        classId,
        difficultyId,
        roomMode: mode,
        act,
        layer: mode === 'boss' ? 5 : 2,
        seed,
        ...makeLoadout(classId, act),
      });
      if (r.nonFinite) throw new Error(`${classId} ${mode} ${act}: non-finite ${r.nonFinite}`);
      if (r.cleared) {
        clears += 1;
        secs += r.seconds;
        hp += r.hpLeftPct;
      }
    }
    totals[classId].clears += clears;
    totals[classId].runs += SEEDS.length;
    totals[classId].secs += secs;
    totals[classId].hp += hp;
    const avgS = clears ? (secs / clears).toFixed(0) : '-';
    const avgHp = clears ? (hp / clears).toFixed(0) : '-';
    cells.push(`${clears}/${SEEDS.length} ${avgS}s ${avgHp}%`.padEnd(COL_W));
  }
  console.log([`${mode} ${act}`.padEnd(14), ...cells].join(''));
}
console.log(
  [
    '合计'.padEnd(14),
    ...CLASSES.map((c) => {
      const t = totals[c];
      const pct = Math.round((t.clears / t.runs) * 100);
      const avgS = t.clears ? (t.secs / t.clears).toFixed(0) : '-';
      const avgHp = t.clears ? (t.hp / t.clears).toFixed(0) : '-';
      return `${pct}% ${avgS}s ${avgHp}%`.padEnd(COL_W);
    }),
  ].join(''),
);

// ---------------------------------------------------------------------------
// Challenge modes: starter gear only; Boss Rush adds one boon at the start and one per cleared stage.
// ---------------------------------------------------------------------------
const { CHALLENGES } = await import('../src/systems/challenge.ts');
console.log('\n挑战模式（全 10 职业 · 初始装备 · 固定普通难度）· 通关率 / 平均总用时');
for (const kind of ['time_trial', 'boss_rush']) {
  const def = CHALLENGES[kind];
  const cells = [];
  for (const classId of CLASSES) {
    let clears = 0;
    let total = 0;
    for (const seed of SEEDS) {
      let secs = 0;
      let ok = true;
      def.stages.forEach((stage, i) => {
        if (!ok) return;
        const r = playRoom({
          classId,
          difficultyId: 'normal',
          roomMode: stage.roomMode,
          act: stage.act,
          layer: stage.layer,
          seed: stage.seed ?? seed + i,
          bossPair: stage.bossPair,
          ...makeLoadout(classId, stage.act, (def.boonBetween ? i : 0) + (def.boonAtStart ? 1 : 0)),
        });
        if (r.nonFinite) throw new Error(`${classId} ${kind} stage ${i}: non-finite ${r.nonFinite}`);
        if (!r.cleared) ok = false;
        secs += r.seconds;
      });
      if (ok) {
        clears += 1;
        total += secs;
      }
    }
    cells.push(`${clears}/${SEEDS.length} ${clears ? (total / clears).toFixed(0) : '-'}s`.padEnd(COL_W));
  }
  console.log([def.name.padEnd(12), ...cells].join(''));
}

// ---------------------------------------------------------------------------
// Iron Assault bot verification (5400px scrolling stages): campaign opener, milestones & Stage 99 finale
// ---------------------------------------------------------------------------
const ASSAULT_SEEDS = [101, 202];
const ASSAULT_HEROES = ['gunner', 'blademaster', 'paladin', 'mecha', 'archer'];
const ASSAULT_STAGES = [1, 2, 3, 4, 5, 10, 25, 50, 99];
console.log(`\n铁壁突袭 Stage ${ASSAULT_STAGES.join('/')}（难度 ${difficultyId} · 每格 ${ASSAULT_SEEDS.length} 局）· 通关 / 用时 / 剩命 / 得分`);
console.log(['关卡'.padEnd(14), ...ASSAULT_HEROES.map((c) => c.padEnd(20))].join(''));
for (const stageIdx of ASSAULT_STAGES) {
  const cells = [];
  const loadoutAct = Math.min(5, Math.max(1, Math.ceil(stageIdx / 20)));
  for (const classId of ASSAULT_HEROES) {
    let clears = 0;
    let secs = 0;
    let lives = 0;
    let score = 0;
    for (const seed of ASSAULT_SEEDS) {
      const r = playRoom({
        classId,
        difficultyId,
        roomMode: 'contra_assault',
        act: Math.min(5, stageIdx),
        layer: 0,
        contraStageIndex: stageIdx,
        seed,
        ...makeLoadout(classId, loadoutAct),
      });
      if (r.nonFinite) throw new Error(`${classId} assault stage ${stageIdx}: non-finite ${r.nonFinite}`);
      if (r.cleared) {
        clears += 1;
        secs += r.seconds;
        lives += r.contraLives;
        score += r.contraScore;
      }
    }
    const avgS = clears ? (secs / clears).toFixed(0) : '-';
    const avgL = clears ? (lives / clears).toFixed(1) : '-';
    const avgSc = clears ? Math.round(score / clears) : 0;
    cells.push(`${clears}/${ASSAULT_SEEDS.length} ${avgS}s L${avgL} ${avgSc}`.padEnd(20));
  }
  console.log([`assault ${stageIdx}`.padEnd(14), ...cells].join(''));
}

// ---------------------------------------------------------------------------
// Hero Trial Tower (Floor 1 / 3 / 5) for all 10 heroes, 2P Co-op AI buddy & Endless milestone twin-bosses
// ---------------------------------------------------------------------------
const { getHeroTrialSpec } = await import('../src/systems/hero-trials.ts');
const { rollEndlessMutators } = await import('../src/systems/endless.ts');
console.log(`\n英雄试炼塔 Floor 1/3/5（全 10 职业 · 难度 ${difficultyId} · 每格 ${SEEDS.slice(0, 2).length} 局）· 通关率 / 用时`);
for (const floor of [1, 3, 5]) {
  const cells = [];
  for (const classId of CLASSES) {
    const spec = getHeroTrialSpec(classId, floor);
    let clears = 0;
    let secs = 0;
    for (const seed of SEEDS.slice(0, 2)) {
      const r = playRoom({
        classId,
        difficultyId,
        roomMode: 'hero_trial',
        act: spec.act,
        layer: floor,
        seed: spec.seed + seed,
        heroTrialSpec: spec,
        ...makeLoadout(classId, spec.act),
      });
      if (r.nonFinite) throw new Error(`${classId} hero trial F${floor}: non-finite ${r.nonFinite}`);
      if (r.cleared) {
        clears += 1;
        secs += r.seconds;
      }
    }
    cells.push(`${clears}/2 ${clears ? (secs / clears).toFixed(0) : '-'}s`.padEnd(COL_W));
  }
  console.log([`trial F${floor}`.padEnd(14), ...cells].join(''));
}

console.log(`\n无尽深渊 Depth 4（词缀）/ 5（双王里程碑）/ 2P 合作 AI 搭档（Act 3 战斗房）· 通关率 / 用时`);
const SPECIAL_ROWS = [
  ['endless d4+mut', () => ({ roomMode: 'endless_abyss', act: 5, layer: 0, endlessDepth: 4, endlessMutators: rollEndlessMutators(7, 4) })],
  ['endless d5 twin', () => ({ roomMode: 'endless_abyss', act: 5, layer: 0, endlessDepth: 5, endlessMutators: rollEndlessMutators(7, 5) })],
  ['coop ai act3', () => ({ roomMode: 'combat', act: 3, layer: 2, coopConfig: { enabled: true, partnerClassId: 'mecha', controlMode: 'ai_buddy' } })],
];
for (const [label, build] of SPECIAL_ROWS) {
  const cells = [];
  for (const classId of CLASSES) {
    let clears = 0;
    let secs = 0;
    for (const seed of SEEDS.slice(0, 2)) {
      const cfg = build();
      const r = playRoom({ classId, difficultyId, seed, ...cfg, ...makeLoadout(classId, cfg.act) });
      if (r.nonFinite) throw new Error(`${classId} ${label}: non-finite ${r.nonFinite}`);
      if (r.cleared) {
        clears += 1;
        secs += r.seconds;
      }
    }
    cells.push(`${clears}/2 ${clears ? (secs / clears).toFixed(0) : '-'}s`.padEnd(COL_W));
  }
  console.log([label.padEnd(14), ...cells].join(''));
}
