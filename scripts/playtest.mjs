// Balance report: a scripted bot plays every class through representative rooms with
// several seeds and prints clear rate, clear time and HP left.
//   npm run playtest            (normal difficulty)
//   npm run playtest -- master  (another difficulty)
import { makeLoadout, playRoom } from './playtest-lib.mjs';

const difficultyId = process.argv[2] ?? 'normal';
const SEEDS = [11, 22, 33, 44, 55, 66];
const CLASSES = ['berserker', 'blademaster', 'elementalist', 'warden'];
const ROOMS = [
  ['combat', 1],
  ['combat', 2],
  ['combat', 3],
  ['hell_pillar', 2],
  ['boss', 1],
  ['boss', 2],
  ['boss', 3],
];

console.log(`难度 ${difficultyId} · 每格 ${SEEDS.length} 局 · 通关率 / 平均用时 / 平均剩余血量`);
const header = ['房间'.padEnd(14), ...CLASSES.map((c) => c.padEnd(22))].join('');
console.log(header);
const totals = Object.fromEntries(CLASSES.map((c) => [c, { clears: 0, runs: 0 }]));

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
    const avgS = clears ? (secs / clears).toFixed(0) : '-';
    const avgHp = clears ? (hp / clears).toFixed(0) : '-';
    cells.push(`${clears}/${SEEDS.length} ${avgS}s ${avgHp}%`.padEnd(22));
  }
  console.log([`${mode} ${act}`.padEnd(14), ...cells].join(''));
}
console.log(
  ['合计'.padEnd(14), ...CLASSES.map((c) => `${Math.round((totals[c].clears / totals[c].runs) * 100)}%`.padEnd(22))].join(''),
);

// ---------------------------------------------------------------------------
// Challenge modes: starter gear only; Boss Rush adds one boon at the start and one per cleared stage.
// ---------------------------------------------------------------------------
const { CHALLENGES } = await import('../src/systems/challenge.ts');
console.log('\n挑战模式（初始装备，固定普通难度）· 通关率 / 平均总用时');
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
        if (!r.cleared) ok = false;
        secs += r.seconds;
      });
      if (ok) {
        clears += 1;
        total += secs;
      }
    }
    cells.push(`${clears}/${SEEDS.length} ${clears ? (total / clears).toFixed(0) : '-'}s`.padEnd(22));
  }
  console.log([def.name.padEnd(12), ...cells].join(''));
}
