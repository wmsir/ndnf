// Prove-it suite + live gate for the structural guards (see AGENTS.md "Rule table").
//
//   node scripts/test-guards.mjs                    fixtures must FAIL, then the live checkout must PASS
//   node scripts/test-guards.mjs --proof-only       only the "does each guard catch a real v3.0.0 mistake" half
//   node scripts/test-guards.mjs --live-only        only the checkout
//   node scripts/test-guards.mjs --update-baseline  tighten scripts/guards/baseline.json ratchets to current counts
//
// Each fixture below is a frozen copy of a mistake that really shipped in v3.0.0 (extracted from git 906f6ae,
// see scripts/guards/fixtures/) or that QA caught during that release. A guard that does not fail on its own
// fixture is itself broken, so this file fails first.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { diskContext, memoryContext, repoRoot } from './guards/lib.mjs';
import { RULES, formatViolations, runRules } from './guards/rules.mjs';
import { syncVersion } from './sync-version.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const baselinePath = path.join(here, 'guards', 'baseline.json');
const args = new Set(process.argv.slice(2));
const fixture = (name) => fs.readFileSync(path.join(here, 'guards', 'fixtures', name), 'utf8').replace(/\r\n/g, '\n');
const loadBaseline = () => JSON.parse(fs.readFileSync(baselinePath, 'utf8'));

// The forbidden titles are assembled from escapes so this file passes the repo-wide scrub itself.
const CN_TITLE = '\u9b42\u6597\u7f57';
const TODAY = '2026-12-20';

function violationsFor(ruleId, files, baseline = { ratchets: {} }) {
  return runRules(memoryContext(files), { only: [ruleId], baseline, today: TODAY }).violations;
}

function mustFail(label, violations, expected) {
  assert.ok(violations.length > 0, `[proof] ${label}: guard did NOT fail on the real mistake`);
  const text = violations.map((v) => v.message).join('\n');
  for (const needle of expected) {
    assert.ok(text.includes(needle), `[proof] ${label}: expected a violation mentioning "${needle}", got:\n${formatViolations(violations)}`);
  }
}

function mustPass(label, violations) {
  assert.deepEqual(violations, [], `[proof] ${label}: compliant control was rejected:\n${formatViolations(violations)}`);
}

function proofSuite() {
  const hudTemplate = fixture('v300-hud-template.txt');
  const css = fixture('v300-styles.css.txt');

  // 1. Mobile overlay occlusion: Ult cut-in strip + tutorial (QA #195, #208)
  mustFail(
    'hud-contract @v3.0.0',
    violationsFor('hud-contract', { 'src/ui/hud.ts': hudTemplate, 'src/styles.css': css }),
    [
      'inline width/height/font-size',
      'data-hud-slot="ribbon-top"',
      'aria-hidden="true"',
      '#hud-cutin-dismiss',
      '<= 52px',
      'top edge',
      'data-ult-banner="off"',
      'role="status"',
      '#hud-tutorial-toggle',
      'left/right insets with transform:none',
      'missing HudOverlayManager module',
    ],
  );

  const compliantHud = [
    "import { HudOverlayManager } from './hud-overlays.ts';",
    'const tpl = `',
    '<div class="hud-tutorial ui-hidden" id="hud-tutorial" role="status" aria-live="polite"><button id="hud-tutorial-toggle" type="button">-</button></div>',
    '<div class="awakening-cutin ui-hidden" id="hud-cutin" data-hud-slot="ribbon-top">',
    '  <div class="awakening-cutin-strip" aria-hidden="true"><img alt="" /><div id="hud-cutin-title"></div></div>',
    '  <button id="hud-cutin-dismiss" type="button" aria-label="close"></button>',
    '</div>`;',
    'const finalAct = isFinalAct(opts.act, opts.endlessDepth);',
  ].join('\n');
  const compliantCss = [
    '.awakening-cutin { position: absolute; inset: 0; pointer-events: none; display: flex; align-items: center; }',
    '.stage-shell.is-mobile .awakening-cutin { align-items: flex-start; padding-top: 4px; }',
    '.stage-shell.is-mobile .awakening-cutin-strip { height: 44px; }',
    'html[data-ult-banner="off"] #hud-cutin { display: none; }',
    '.stage-shell.is-mobile.is-portrait .hud-tutorial { left: 6px; right: 6px; transform: none; }',
  ].join('\n');
  const compliantManager =
    "export type HudSlot = 'ribbon-top' | 'rail-l' | 'rail-r' | 'dock-bottom' | 'modal';\n" +
    "export const HUD_OVERLAY_IDS = ['hud-cutin', 'hud-tutorial'] as const;\nexport class HudOverlayManager {}\n";
  mustPass(
    'hud-contract control',
    violationsFor('hud-contract', {
      'src/ui/hud.ts': compliantHud,
      'src/styles.css': compliantCss,
      'src/ui/hud-overlays.ts': compliantManager,
    }),
  );

  // 2. Duplicate overlay selector (.touch-skill-aim defined at styles.css:2393 AND :5520 in v3.0.0)
  mustFail('css-overlay-duplicates @v3.0.0', violationsFor('css-overlay-duplicates', { 'src/styles.css': css }), [
    '".touch-skill-aim" is already defined at src/styles.css:31',
    'Merge these declarations',
  ]);
  mustPass(
    'css-overlay-duplicates control',
    violationsFor('css-overlay-duplicates', { 'src/styles.css': '.touch-skill-aim{a:b}\n@media (max-width:600px){.touch-skill-aim{a:c}}\n' }),
  );

  // 3. Stale act count (hud.ts:1630, abyss-ui.ts:87, channel.ts:45 at v3.0.0)
  mustFail(
    'act-count @v3.0.0',
    violationsFor('act-count', {
      'src/ui/hud.ts': fixture('v300-hud-isfinalact.txt'),
      'src/ui/abyss-ui.ts': fixture('v300-abyss-ui-line.txt'),
      'src/monetization/channel.ts': fixture('v300-channel-comment.txt'),
      'src/data/constants.ts': 'export const ACT_COUNT = 5;\n',
    }),
    ['numeric act comparison "act >= 3"', 'stale 3-act wording "\u4e09\u5e55"', 'stale 3-act wording "all 3 Acts"', 'FINAL_ACT'],
  );
  mustPass(
    'act-count control',
    violationsFor('act-count', {
      'src/ui/hud.ts': 'const f = isFinalAct(opts.act, opts.endlessDepth);\n',
      'src/data/constants.ts': 'export const ACT_COUNT = 5;\nexport const FINAL_ACT = ACT_COUNT;\nexport function isFinalAct(a: number, d = 0) { return a >= FINAL_ACT || d > 0; }\n',
    }),
  );

  // 4. IP naming leaks (three sweeps in project history; QA still found residue after the first v3.0.0 scrub)
  const leaked = {
    'src/ui/hud.ts': [
      '// Contra-style capsule ok in a comment',
      `const a = \`${CN_TITLE}\u7b2c \${snap.contra.stageIndex} \u5173\`;`,
      'const b = `Contra S${snap.contra.stageIndex}`;',
    ].join('\n'),
    'scripts/playtest.mjs': `console.log('${CN_TITLE}\u6a2a\u7248\u95ef\u5173 Stage 1-5');\n`,
    'index.html': '<html><title>Contra Rush</title></html>\n',
    'dist/assets/index-abc.js': 'var s="Contra S";\n',
  };
  mustFail('ip-scrub @v3.0.0', violationsFor('ip-scrub', leaked), [
    'forbidden third-party game title in src/ui/hud.ts',
    'user-facing string contains the third-party title "Contra"',
    'forbidden third-party game title in scripts/playtest.mjs',
    'HTML text contains the third-party title "Contra"',
    'built output contains "Contra"',
  ]);
  const hits = violationsFor('ip-scrub', leaked).map((v) => `${v.file}:${v.line}`);
  assert.ok(hits.includes('src/ui/hud.ts:2') && hits.includes('src/ui/hud.ts:3'), `[proof] ip-scrub must point at the exact lines, got ${hits.join(', ')}`);
  assert.ok(!hits.includes('src/ui/hud.ts:1'), '[proof] a Contra mention in a src comment is allowed');
  mustPass(
    'ip-scrub control (identifiers, "Contrast", comments)',
    violationsFor('ip-scrub', {
      'src/ui/hud.ts': "// Contra-style\nconst mode = 'contra_assault'; const k = 'contraBestScores'; const l = 'Colorblind Contrast'; const h = 'high-contrast';\n",
      'index.html': '<title>Iron Assault v1</title>\n',
      'dist/assets/index-abc.js': 'var s="Iron Assault",c="contra_assault";\n',
    }),
  );

  // 5. canvas perf cliff
  mustFail('render-perf @v3.0.0 regression', violationsFor('render-perf', { 'src/render/vfx.ts': 'ctx.shadowBlur = 12;\n' }), ['ctx.shadowBlur is a software-blur perf cliff']);
  mustPass('render-perf control', violationsFor('render-perf', { 'src/render/vfx.ts': '// zero shadowBlur halo\nctx.globalAlpha = 0.5;\n' }));

  // 6. Exceptions need a reason, an expiry and a human approver
  const allow = (tail) => ({ 'src/render/vfx.ts': `// guard-allow: render-perf ${tail}\nctx.shadowBlur = 4;\n` });
  mustPass('guard-allow valid', violationsFor('render-perf', allow('reason="legacy glow" expires=2099-01-01 approved-by=alice')));
  mustFail('guard-allow expired', violationsFor('render-perf', allow('reason="legacy glow" expires=2000-01-01 approved-by=alice')), ['expired on 2000-01-01']);
  mustFail('guard-allow missing approver', violationsFor('render-perf', allow('reason="legacy glow" expires=2099-01-01')), ['approved-by=<human>']);

  // 7. Ratchets: counts may go down, never up
  const ratchet = runRules(memoryContext({ 'src/styles.css': '.a{x:y !important}\n.b{x:y !important}\n.c{x:y !important}\n' }), {
    only: ['css-overlay-duplicates'],
    baseline: { ratchets: { cssImportant: 2 } },
    today: TODAY,
  });
  mustFail('ratchet cssImportant', ratchet.violations, ['ratchet "cssImportant" rose from 2 to 3']);
  const tighter = runRules(memoryContext({ 'src/styles.css': '.a{x:y}\n' }), {
    only: ['css-overlay-duplicates'],
    baseline: { ratchets: { cssImportant: 2 } },
    today: TODAY,
  });
  assert.deepEqual(tighter.violations, []);
  assert.deepEqual(tighter.staleBaselines.map((s) => s.key), ['cssImportant'], '[proof] a lower count must flag a stale baseline');

  // 8. Version drift: bump package.json only, every derived file must be reported; --write fixes all of them
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'abyss-version-'));
  try {
    const root = repoRoot();
    for (const rel of [
      'package.json',
      'package-lock.json',
      'src/data/constants.ts',
      'index.html',
      'android/app/build.gradle',
      'ios/App/App.xcodeproj/project.pbxproj',
    ]) {
      fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
      fs.copyFileSync(path.join(root, rel), path.join(tmp, rel));
    }
    const clean = syncVersion({ root: tmp });
    assert.deepEqual(clean.problems, [], '[proof] copied files must start consistent');
    const pkgPath = path.join(tmp, 'package.json');
    fs.writeFileSync(pkgPath, fs.readFileSync(pkgPath, 'utf8').replace(/("version":\s*")[\d.]+(")/, '$19.9.9$2'));
    const drifted = syncVersion({ root: tmp });
    const driftedFiles = new Set(drifted.problems.map((p) => p.file));
    for (const f of ['package-lock.json', 'src/data/constants.ts', 'index.html', 'android/app/build.gradle', 'ios/App/App.xcodeproj/project.pbxproj']) {
      assert.ok(driftedFiles.has(f), `[proof] version drift in ${f} was not reported`);
    }
    mustFail('version-sync @drift', runRules(diskContext(tmp, { includeDist: false }), { only: ['version-sync'], today: TODAY }).violations, [
      'node scripts/sync-version.mjs',
    ]);
    syncVersion({ root: tmp, write: true });
    assert.deepEqual(syncVersion({ root: tmp }).problems, [], '[proof] write mode must repair every file');
    assert.match(fs.readFileSync(path.join(tmp, 'ios/App/App.xcodeproj/project.pbxproj'), 'utf8'), /CURRENT_PROJECT_VERSION = 90909;/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  // 9. Mouse canvas click-through & keydown IME/focus guard (v3.2.0 bug in src/main.ts)
  mustFail(
    'mouse-click-guard @v3.2.0',
    violationsFor('mouse-click-guard', { 'src/main.ts': fixture('v320-main-input.txt') }),
    ['e.target === this.canvas', 'modalLayer.childElementCount === 0', 'e.isComposing', 'e.defaultPrevented', 'SELECT'],
  );
  const compliantMainInput = [
    "window.addEventListener('keydown', (e) => {",
    '  if (e.isComposing || e.defaultPrevented) return;',
    "  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;",
    '});',
    '  private bindMouseCombat(): void {',
    '    const mouseActive = (e: MouseEvent): boolean => {',
    '      if (this.modalLayer.childElementCount > 0) return false;',
    '      if (e.target !== this.canvas) return false;',
    '      return true;',
    '    };',
    '  }',
  ].join('\n');
  mustPass('mouse-click-guard control', violationsFor('mouse-click-guard', { 'src/main.ts': compliantMainInput }));

  // 10. Modal Escape / back-nav single owner (v3.2.0 a11y-modal.ts hardcoded [data-back="2"]/[data-back="1"])
  mustFail(
    'a11y-back-nav @v3.2.0',
    violationsFor('a11y-back-nav', { 'src/ui/a11y-modal.ts': fixture('v320-a11y-modal.txt') }),
    ['import `findBackTarget`', 'delegate to `findBackTarget(dialog)`', 'remove hardcoded `[data-back="..."]`'],
  );
  const compliantA11yModal = [
    "import { findBackTarget } from '../platform/back-nav.ts';",
    'function onKeyDown(ev: KeyboardEvent) {',
    "  if (ev.key === 'Escape') { const b = findBackTarget(dialog); if (b) b.click(); }",
    '}',
  ].join('\n');
  mustPass('a11y-back-nav control', violationsFor('a11y-back-nav', { 'src/ui/a11y-modal.ts': compliantA11yModal }));

  // 11. Hardcoded CJK i18n leaks in zero-leak modules & ratchet (v3.2.0 input-bindings.ts)
  mustFail(
    'en-i18n-leak @v3.2.0',
    violationsFor('en-i18n-leak', { 'src/platform/input-bindings.ts': fixture('v320-input-bindings.txt') }),
    ['hardcoded Chinese UI literal', "Route through t('...')"],
  );
  mustPass(
    'en-i18n-leak control (t() + language selector + bilingual ternary)',
    violationsFor('en-i18n-leak', {
      'src/platform/input-bindings.ts': "const a = t('input.attack'); const lang = '\u7b80\u4f53\u4e2d\u6587'; const bi = isZh ? '\u653b\u51fb' : 'Attack';\n",
    }),
  );
  const i18nRatchet = runRules(memoryContext({ 'src/ui/hub-ui.ts': "const a = '\u4e00'; const b = '\u4e8c';\n" }), {
    only: ['en-i18n-leak'],
    baseline: { ratchets: { unlocalizedUiCjk: 1 } },
    today: TODAY,
  });
  mustFail('ratchet unlocalizedUiCjk', i18nRatchet.violations, ['ratchet "unlocalizedUiCjk" rose from 1 to 2']);

  console.log(`ok guard proofs: ${RULES.length} rules fail on frozen v3.0.0/v3.2.0 mistakes and pass on compliant controls`);
}

function liveSuite() {
  const baseline = loadBaseline();
  const ctx = diskContext(repoRoot());
  const res = runRules(ctx, { baseline });
  if (args.has('--update-baseline')) {
    const next = { ...baseline, ratchets: { ...baseline.ratchets } };
    for (const key of Object.keys(next.ratchets)) if (typeof res.metrics[key] === 'number') next.ratchets[key] = res.metrics[key];
    fs.writeFileSync(baselinePath, `${JSON.stringify(next, null, 2)}\n`);
    console.log(`[guards] baseline updated: ${JSON.stringify(next.ratchets)}`);
    return;
  }
  for (const s of res.staleBaselines) {
    console.warn(`[guards] ratchet "${s.key}" improved (${s.allowed} -> ${s.have}); lock it in: node scripts/test-guards.mjs --update-baseline`);
  }
  assert.deepEqual(res.violations, [], `structural guards failed on the live checkout:\n${formatViolations(res.violations)}`);
  console.log(`ok live guards: ${RULES.length} rules, 0 violations (${JSON.stringify(res.metrics)})`);
}

try {
  if (!args.has('--live-only') && !args.has('--update-baseline')) proofSuite();
  if (!args.has('--proof-only')) liveSuite();
  console.log('[test-guards] ALL PASS');
} catch (err) {
  console.error(err instanceof assert.AssertionError ? err.message : err);
  process.exit(1);
}
