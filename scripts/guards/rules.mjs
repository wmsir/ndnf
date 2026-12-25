// Structural guards ("make the mistake impossible") for abyss-breaker. See AGENTS.md for the rule table.
//
// Every rule is a pure function of a context (live disk checkout OR in-memory fixture) so that
// scripts/test-guards.mjs can prove it FAILS on frozen copies of real v3.0.0 mistakes before trusting it.
// Error messages always name the file:line and the supported way to fix it.
import path from 'node:path';
import ts from 'typescript';
import {
  elementBlock,
  findAllowance,
  lineOf,
  parseCss,
  px,
  stringLiterals,
} from './lib.mjs';
import { syncVersion } from '../sync-version.mjs';

// Forbidden third-party titles are written with escapes so this file itself never contains them.
export const FORBIDDEN_CN = new RegExp('\u9b42\u6597\u7f57|\u725b\u5934\u738b', 'g');
export const FORBIDDEN_EN_WORD = /\bContra\b/;

/** Overlay/prompt selectors with a single owner each: defining one twice at top level is a "copy the nearest example" bug. */
export const OVERLAY_CLASSES = [
  'awakening-cutin',
  'awakening-cutin-strip',
  'touch-skill-aim',
  'touch-skill-cancel',
  'hud-tutorial',
  'hud-coach-pill',
  'hud-go-banner',
  'hud-center-stack',
  'hud-wave-banner',
  'hud-objective-pill',
  'hud-multikill-pill',
  'hud-challenge-timer',
  'toast-stack',
  'hud-contra-bar',
  'hud-top-center',
  'hud-boss-wrap',
  'hud-mod-strip',
];

export const ULT_RIBBON_MAX_PX = 52;
export const ACT_COMPARE_RE = /\bact\s*(?:>=|<=|===|!==|<|>)\s*[1-9]\b/g;
export const STALE_ACT_PHRASE_RE = /\u4e09\u5e55|all 3 Acts|all three Acts|three[- ]act|\b3[- ]act\b|\b3 acts\b|three act bosses/gi;

const V = (rule, file, line, message) => ({ rule, file, line, message });

function lineViolation(out, env, rule, file, text, line, message) {
  const allow = findAllowance(text, line, rule, env.today);
  if (allow?.ok) return;
  out.push(V(rule, file, line, allow ? allow.why : message));
}

function countMatches(text, re) {
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  return [...text.matchAll(g)];
}

function srcTsFiles(ctx) {
  return ctx.list('src', ['.ts', '.tsx']);
}

// ---------------------------------------------------------------------------------------------
// 1. IP naming scrub (class: IP leaks — 3 sweeps in project history)
// ---------------------------------------------------------------------------------------------
const IP_DIRS = ['src', 'scripts', 'docs', 'electron', 'public', 'android/app/src/main', 'ios/App/App'];
const IP_COMMENT_OK_EN_DIRS = new Set(['scripts', 'docs']); // only the CJK titles are banned there

function ipRule(ctx, env) {
  const out = [];
  const files = new Set([...ctx.list('', ['.html', '.md', '.json', '.ts', '.js', '.cjs', '.mjs'])]);
  for (const d of IP_DIRS) for (const f of ctx.list(d)) files.add(f);
  const distFiles = ctx.list('dist', ['.html', '.js', '.css', '.json', '.webmanifest', '.txt']);

  for (const file of [...files].sort()) {
    const text = ctx.read(file);
    if (text === null) continue;
    // Rule A: the CJK titles are banned everywhere, comments and test titles included.
    for (const m of countMatches(text, FORBIDDEN_CN)) {
      lineViolation(out, env, 'ip-scrub', file, text, lineOf(text, m.index),
        `forbidden third-party game title in ${file}. Use the original brand "铁壁突袭" / "Iron Assault" (i18n key contra.modeTitle).`);
    }
    // Rule B: the English title is banned in anything a player can read.
    const top = file.split('/')[0];
    if (IP_COMMENT_OK_EN_DIRS.has(top) || file.endsWith('.md')) continue;
    if (/\.(ts|tsx|mjs|cjs|js)$/.test(file) && (top === 'src' || top === 'electron')) {
      for (const lit of stringLiterals(text, file)) {
        if (FORBIDDEN_EN_WORD.test(lit.text)) {
          lineViolation(out, env, 'ip-scrub', file, text, lit.line,
            `user-facing string contains the third-party title "Contra": "${lit.text.slice(0, 60)}". Use t('contra.modeTitle') / "Iron Assault".`);
        }
      }
    } else if (/\.html$/.test(file)) {
      const stripped = text.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ' '));
      const m = FORBIDDEN_EN_WORD.exec(stripped);
      if (m) lineViolation(out, env, 'ip-scrub', file, text, lineOf(stripped, m.index), 'HTML text contains the third-party title "Contra". Use "Iron Assault".');
    } else if (/\.(json|webmanifest)$/.test(file) && top !== 'src') {
      const m = FORBIDDEN_EN_WORD.exec(text);
      if (m) lineViolation(out, env, 'ip-scrub', file, text, lineOf(text, m.index), 'JSON metadata contains the third-party title "Contra". Use "Iron Assault".');
    }
  }

  // Built output: scanned raw (case-sensitive "Contra" only appears as a string in minified bundles).
  for (const file of distFiles) {
    const text = ctx.read(file);
    if (text === null) continue;
    FORBIDDEN_CN.lastIndex = 0;
    const cn = FORBIDDEN_CN.exec(text);
    if (cn) out.push(V('ip-scrub', file, lineOf(text, cn.index), 'built output contains a forbidden third-party game title; rebuild after fixing the source (npm run build).'));
    const en = FORBIDDEN_EN_WORD.exec(text);
    if (en) out.push(V('ip-scrub', file, lineOf(text, en.index), 'built output contains "Contra"; rebuild after fixing the source (npm run build).'));
  }
  return { violations: out, metrics: { ipFilesScanned: files.size + distFiles.length } };
}

// ---------------------------------------------------------------------------------------------
// 2. Stale act counts (class: 3-act assumptions in a 5-act game)
// ---------------------------------------------------------------------------------------------
function actRule(ctx, env) {
  const out = [];
  const files = srcTsFiles(ctx);
  const zeroScope = (f) => f.startsWith('src/ui/') || f.startsWith('src/monetization/') || f === 'src/platform/i18n.ts';
  let numeric = 0;
  let stale = 0;
  for (const file of files) {
    const text = ctx.read(file);
    if (text === null) continue;
    const zero = zeroScope(file);
    if (file !== 'src/data/constants.ts') {
      for (const m of countMatches(text, ACT_COMPARE_RE)) {
        if (zero) {
          lineViolation(out, env, 'act-count', file, text, lineOf(text, m.index),
            `numeric act comparison "${m[0]}" in UI/channel code. Use isFinalAct(act, endlessDepth) / FINAL_ACT from src/data/constants.ts (the game has ACT_COUNT acts, not 3).`);
        } else numeric += 1;
      }
    }
    for (const m of countMatches(text, STALE_ACT_PHRASE_RE)) {
      if (zero) {
        lineViolation(out, env, 'act-count', file, text, lineOf(text, m.index),
          `stale 3-act wording "${m[0]}". Say "all acts"/"全部幕" or interpolate ACT_COUNT from src/data/constants.ts.`);
      } else stale += 1;
    }
  }
  // Single owner of "what is the last act"
  const constants = ctx.read('src/data/constants.ts');
  if (constants !== null) {
    if (!/export const FINAL_ACT\b/.test(constants) || !/export function isFinalAct\b/.test(constants)) {
      out.push(V('act-count', 'src/data/constants.ts', 1, 'must export FINAL_ACT and isFinalAct(act, endlessDepth = 0) — the single owner of "is this the last act".'));
    }
  }
  const hud = ctx.read('src/ui/hud.ts');
  if (hud !== null && !/\bisFinalAct\(/.test(hud)) {
    out.push(V('act-count', 'src/ui/hud.ts', 1, 'the extract-decision modal must call isFinalAct(opts.act, opts.endlessDepth) from src/data/constants.ts instead of a local act comparison.'));
  }
  return { violations: out, metrics: { actNumericComparisons: numeric, staleActPhrases: stale } };
}

// ---------------------------------------------------------------------------------------------
// 3. CSS: one definition per overlay selector (class: copy-the-nearest-rule drift)
// ---------------------------------------------------------------------------------------------
function cssDuplicateRule(ctx) {
  const out = [];
  const css = ctx.read('src/styles.css');
  if (css === null) return { violations: out, metrics: {} };
  const seen = new Map();
  for (const rule of parseCss(css)) {
    if (rule.media.length > 0) continue;
    for (const sel of rule.selectors) {
      if (!OVERLAY_CLASSES.some((c) => new RegExp(`\\.${c}(?![\\w-])`).test(sel))) continue;
      if (seen.has(sel)) {
        out.push(V('css-overlay-duplicates', 'src/styles.css', rule.line,
          `"${sel}" is already defined at src/styles.css:${seen.get(sel)}. Merge these declarations into the first rule; overlay selectors have exactly one top-level definition.`));
      } else seen.set(sel, rule.line);
    }
  }
  const important = (css.match(/!important/g) ?? []).length;
  return { violations: out, metrics: { cssImportant: important } };
}

// ---------------------------------------------------------------------------------------------
// 4. HUD overlay contract: Ult ribbon / tutorial / overlay manager (class: mobile occlusion)
// ---------------------------------------------------------------------------------------------
const INLINE_DIM_RE = /style=\s*(?:"[^"]*|`[^`]*|'[^']*)(?<![-\w])(?:width|height|font-size)\s*:/;

function mobileScoped(rule) {
  return (
    rule.selectors.some((s) => /is-mobile|touch-active|data-ult-banner\s*=\s*["']?(?:compact|auto)/.test(s)) ||
    rule.media.some((m) => /max-(?:width|height)|pointer:\s*coarse/.test(m))
  );
}

function hudContractRule(ctx) {
  const out = [];
  const hud = ctx.read('src/ui/hud.ts');
  const css = ctx.read('src/styles.css');
  if (hud === null || css === null) return { violations: out, metrics: {} };

  // Ult cut-in markup
  const cut = elementBlock(hud, 'hud-cutin');
  if (!cut) {
    out.push(V('hud-contract', 'src/ui/hud.ts', 1, 'missing #hud-cutin element.'));
  } else {
    if (INLINE_DIM_RE.test(cut.text)) {
      out.push(V('hud-contract', 'src/ui/hud.ts', cut.line,
        '#hud-cutin has inline width/height/font-size styles (they force !important overrides on mobile). Move them to CSS classes in src/styles.css.'));
    }
    if (!/data-hud-slot\s*=\s*"ribbon-top"/.test(cut.text)) {
      out.push(V('hud-contract', 'src/ui/hud.ts', cut.line, '#hud-cutin must declare data-hud-slot="ribbon-top" (slots: see HUD_OVERLAY_IDS in src/ui/hud-overlays.ts).'));
    }
    if (!/aria-hidden\s*=\s*"true"/.test(cut.text)) {
      out.push(V('hud-contract', 'src/ui/hud.ts', cut.line, '#hud-cutin content is decorative: add aria-hidden="true" so screen readers skip it.'));
    }
    if (!/id="hud-cutin-dismiss"/.test(cut.text)) {
      out.push(V('hud-contract', 'src/ui/hud.ts', cut.line, '#hud-cutin needs a 1-tap #hud-cutin-dismiss button (outer wrapper stays pointer-events:none).'));
    }
  }

  // Ult cut-in CSS: compact top ribbon on mobile + "off" setting
  const rules = parseCss(css);
  const cutRules = rules.filter((r) => r.selectors.some((s) => /awakening-cutin|#hud-cutin/.test(s)));
  const mobileCut = cutRules.filter(mobileScoped);
  const ribbonHeights = mobileCut
    .map((r) => ({ r, h: Math.min(...['height', 'max-height'].map((p) => px(r.decls.get(p))).filter((n) => Number.isFinite(n)), Infinity) }))
    .filter((x) => Number.isFinite(x.h));
  if (!ribbonHeights.some((x) => x.h <= ULT_RIBBON_MAX_PX)) {
    const worst = ribbonHeights.length ? `${Math.max(...ribbonHeights.map((x) => x.h))}px` : 'none';
    out.push(V('hud-contract', 'src/styles.css', cutRules[0]?.line ?? 1,
      `no mobile rule limits the Ult cut-in to <= ${ULT_RIBBON_MAX_PX}px (found: ${worst}). On .stage-shell.is-mobile / [data-ult-banner="compact"] it must be a top-edge ribbon, never a centered band over the playfield.`));
  }
  if (!mobileCut.some((r) => ['flex-start', 'start'].includes(r.decls.get('align-items')) || r.decls.has('top'))) {
    out.push(V('hud-contract', 'src/styles.css', cutRules[0]?.line ?? 1,
      'mobile Ult cut-in is not anchored to the top edge (needs align-items:flex-start or top: on .awakening-cutin).'));
  }
  if (!rules.some((r) => r.selectors.some((s) => /data-ult-banner\s*=\s*["']?off/.test(s) && /cutin/.test(s)) && /^none$/.test(r.decls.get('display') ?? ''))) {
    out.push(V('hud-contract', 'src/styles.css', 1, 'missing html[data-ult-banner="off"] #hud-cutin { display: none } (user setting ultBannerStyle="off").'));
  }

  // Tutorial: collapsible, announced, and sane on portrait
  const tut = elementBlock(hud, 'hud-tutorial');
  if (!tut) {
    out.push(V('hud-contract', 'src/ui/hud.ts', 1, 'missing #hud-tutorial element.'));
  } else if (!/role\s*=\s*"status"/.test(tut.text)) {
    out.push(V('hud-contract', 'src/ui/hud.ts', tut.line, '#hud-tutorial needs role="status" (aria-live) so the prompt is announced, not just drawn.'));
  }
  if (!/id="hud-tutorial-toggle"/.test(hud)) {
    out.push(V('hud-contract', 'src/ui/hud.ts', tut?.line ?? 1, 'add a 1-tap #hud-tutorial-toggle that collapses the tutorial to a small chip (it must never be permanent playfield cover).'));
  }
  const portraitTut = rules.filter((r) => r.selectors.some((s) => /is-portrait/.test(s) && /hud-tutorial(?![\w-])/.test(s)));
  if (!portraitTut.some((r) => r.decls.get('transform') === 'none' && r.decls.has('left') && r.decls.has('right'))) {
    out.push(V('hud-contract', 'src/styles.css', portraitTut[0]?.line ?? 1,
      'portrait #hud-tutorial keeps left:50% + translateX(-50%), which shrinks it to half width (text wraps 1 CJK char per line). Use left/right insets with transform:none on .stage-shell.is-portrait .hud-tutorial.'));
  }

  // Single owner of slots
  const mgr = ctx.read('src/ui/hud-overlays.ts');
  if (mgr === null) {
    out.push(V('hud-contract', 'src/ui/hud-overlays.ts', 1, 'missing HudOverlayManager module: every transient HUD prompt must register a slot there.'));
  } else {
    if (!/export (?:const|function|class) HUD_OVERLAY_IDS|export const HUD_OVERLAY_IDS/.test(mgr) || !/class HudOverlayManager/.test(mgr)) {
      out.push(V('hud-contract', 'src/ui/hud-overlays.ts', 1, 'must export HUD_OVERLAY_IDS and class HudOverlayManager.'));
    }
    for (const slot of ['ribbon-top', 'rail-l', 'rail-r', 'dock-bottom', 'modal']) {
      if (!mgr.includes(`'${slot}'`) && !mgr.includes(`"${slot}"`)) {
        out.push(V('hud-contract', 'src/ui/hud-overlays.ts', 1, `slot "${slot}" is missing from the slot registry.`));
      }
    }
    if (!/from ['"]\.\/hud-overlays(?:\.ts)?['"]/.test(hud)) {
      out.push(V('hud-contract', 'src/ui/hud.ts', 1, 'hud.ts must import HudOverlayManager from ./hud-overlays (single owner of prompt slots).'));
    }
  }

  const inlineDims = countMatches(hud, new RegExp(INLINE_DIM_RE.source, 'g')).length;
  const innerHtml = (hud.match(/innerHTML\s*=/g) ?? []).length;
  return { violations: out, metrics: { hudInlineDimStyles: inlineDims, hudInnerHtmlAssignments: innerHtml } };
}

// ---------------------------------------------------------------------------------------------
// 5. Render hot path: no shadowBlur (class: canvas perf regressions)
// ---------------------------------------------------------------------------------------------
function renderRule(ctx, env) {
  const out = [];
  for (const file of ctx.list('src/render', ['.ts'])) {
    const text = ctx.read(file);
    if (text === null) continue;
    for (const m of countMatches(text, /\.\s*shadowBlur\b|\bshadowBlur\s*=/)) {
      lineViolation(out, env, 'render-perf', file, text, lineOf(text, m.index),
        'ctx.shadowBlur is a software-blur perf cliff. Use the zero-blur layered stroke / additive halo helpers in src/render/vfx.ts instead.');
    }
  }
  return { violations: out, metrics: {} };
}

// ---------------------------------------------------------------------------------------------
// 6. Version drift (class: hand-synced version literals)
// ---------------------------------------------------------------------------------------------
function versionRule(ctx) {
  const out = [];
  if (!ctx.root) return { violations: out, metrics: {} };
  const res = syncVersion({ root: ctx.root, write: false });
  for (const p of res.problems) {
    out.push(V('version-sync', p.file, 1, `${p.problem}. Run: node scripts/sync-version.mjs (package.json is the only file you edit).`));
  }
  return { violations: out, metrics: {} };
}

// ---------------------------------------------------------------------------------------------
// 7. Mouse canvas click-through & keydown focus/IME leak (class: input leaks, v3.3.0)
// ---------------------------------------------------------------------------------------------
function mouseClickGuardRule(ctx) {
  const out = [];
  const main = ctx.read('src/main.ts');
  if (main === null) return { violations: out, metrics: {} };

  const mouseIdx = main.search(/(?:private|public|protected)\s+bindMouseCombat\s*\(|(?:^|\n)\s*bindMouseCombat\s*\(/);
  if (mouseIdx >= 0) {
    const mouseLine = lineOf(main, mouseIdx);
    const tail = main.slice(mouseIdx);
    const nextMethod = tail.slice(30).search(/\n  (?:private|public|protected)\s+\w+/);
    const block = nextMethod > 0 ? tail.slice(0, nextMethod + 30) : tail.slice(0, 2200);
    if (!/(?:===|!==)\s*(?:this\.)?canvas\b|\.id\s*(?:===|!==)\s*['"]game-canvas['"]/.test(block)) {
      out.push(V('mouse-click-guard', 'src/main.ts', mouseLine,
        'bindMouseCombat must require `e.target === this.canvas` (never a fragile tag blocklist that leaks clicks on non-button HUD containers).'));
    }
    if (!/\bmodalLayer\.(?:childElementCount|children\.length)\b|\bmodalLayer\.querySelector\(/.test(block)) {
      out.push(V('mouse-click-guard', 'src/main.ts', mouseLine,
        'bindMouseCombat must block combat mouse input while a modal is open (`this.modalLayer.childElementCount === 0`).'));
    }
  }

  const keyIdx = main.indexOf("window.addEventListener('keydown'");
  if (keyIdx >= 0) {
    const keyLine = lineOf(main, keyIdx);
    const header = main.slice(keyIdx, keyIdx + 1200);
    if (!/\bisComposing\b/.test(header)) {
      out.push(V('mouse-click-guard', 'src/main.ts', keyLine,
        'global keydown handler must bail early on IME composition (`e.isComposing`).'));
    }
    if (!/\bdefaultPrevented\b/.test(header)) {
      out.push(V('mouse-click-guard', 'src/main.ts', keyLine,
        'global keydown handler must bail early on `e.defaultPrevented` so modal Escape/hotkeys never double-fire.'));
    }
    if (!/['"]SELECT['"]/.test(header) || !/\bisContentEditable\b/.test(header)) {
      out.push(V('mouse-click-guard', 'src/main.ts', keyLine,
        'global keydown input-focus guard must ignore `SELECT` and `isContentEditable` in addition to `INPUT`/`TEXTAREA`.'));
    }
  }
  return { violations: out, metrics: {} };
}

// ---------------------------------------------------------------------------------------------
// 8. Unified modal Escape / back-nav contract (class: nested modal Escape bypass, v3.3.0)
// ---------------------------------------------------------------------------------------------
function a11yBackNavRule(ctx) {
  const out = [];
  const src = ctx.read('src/ui/a11y-modal.ts');
  if (src === null) return { violations: out, metrics: {} };
  if (!/import\s*\{[^}]*\bfindBackTarget\b[^}]*\}\s*from\s*['"]\.\.\/platform\/back-nav(?:\.ts)?['"]/.test(src)) {
    out.push(V('a11y-back-nav', 'src/ui/a11y-modal.ts', 1,
      'a11y-modal.ts must import `findBackTarget` from `../platform/back-nav.ts` (single owner of back-button priority).'));
  }
  if (!/\bfindBackTarget\s*\(/.test(src)) {
    out.push(V('a11y-back-nav', 'src/ui/a11y-modal.ts', 1,
      'a11y-modal.ts Escape handler must delegate to `findBackTarget(dialog)` instead of hardcoded `[data-back="2"]`/`[data-back="1"]` queries.'));
  }
  const hardMatch = /querySelector(?:<[^>]+>)?\s*\(\s*['"]\[data-back=/.exec(src);
  if (hardMatch) {
    out.push(V('a11y-back-nav', 'src/ui/a11y-modal.ts', lineOf(src, hardMatch.index),
      'remove hardcoded `[data-back="..."]` querySelector in a11y-modal.ts; use `findBackTarget(dialog)` from `../platform/back-nav.ts`.'));
  }
  return { violations: out, metrics: {} };
}

// ---------------------------------------------------------------------------------------------
// 9. Hardcoded CJK i18n leaks in UI / input strings (class: EN-US localization breaks, v3.3.0)
// ---------------------------------------------------------------------------------------------
const CJK_RE = /[\u4e00-\u9fff]/;
const LANG_SELECTOR_OK = /^(?:\u7b80\u4f53\u4e2d\u6587|\u4e2d\u6587|\u4e2d\u6587\uff08\u7b80\u4f53\uff09)$/;

/** Files locked at 0 unlocalized CJK string literals (any new literal fails immediately). */
export const ZERO_CJK_UI_FILES = new Set([
  'src/platform/input-bindings.ts',
  'src/ui/a11y-modal.ts',
  'src/ui/battlepass-ui.ts',
  'src/ui/boon-ui.ts',
  'src/ui/challenge-ui.ts',
  'src/ui/demo-ui.ts',
  'src/ui/event-ui.ts',
  'src/ui/gamepad.ts',
  'src/ui/hud-overlays.ts',
  'src/ui/icons.ts',
  'src/ui/settings-ui.ts',
  'src/ui/skill-icons.ts',
  'src/ui/touch-controls.ts',
]);

function unlocalizedCjkLiterals(src, fileName) {
  const out = [];
  const sf = ts.createSourceFile(fileName, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const insideBilingual = (node) => {
    for (let p = node.parent; p; p = p.parent) {
      if (ts.isConditionalExpression(p)) {
        const cond = p.condition.getText(sf);
        if (/\b(?:isZh|locale|getLocale)\b|zh-CN|en-US/i.test(cond)) return true;
      }
      if (ts.isCallExpression(p)) {
        const cal = p.expression.getText(sf);
        if (cal === 'bi' || cal === 'pickLocale' || cal === 't') return true;
      }
    }
    return false;
  };
  const visit = (node) => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    ) {
      const txt = node.text.trim();
      if (txt && CJK_RE.test(txt) && !LANG_SELECTOR_OK.test(txt) && !insideBilingual(node)) {
        out.push({
          text: txt.replace(/\s+/g, ' ').slice(0, 48),
          line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1,
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

function enI18nLeakRule(ctx, env) {
  const out = [];
  const files = [
    ...ctx.list('src/ui', ['.ts']),
    ...(ctx.exists('src/platform/input-bindings.ts') ? ['src/platform/input-bindings.ts'] : []),
    ...(ctx.exists('src/main.ts') ? ['src/main.ts'] : []),
  ];
  let ratchetedCount = 0;
  for (const file of files) {
    const text = ctx.read(file);
    if (text === null) continue;
    const hits = unlocalizedCjkLiterals(text, file);
    const strict = ZERO_CJK_UI_FILES.has(file);
    for (const h of hits) {
      const allow = findAllowance(text, h.line, 'en-i18n-leak', env.today);
      if (allow?.ok) continue;
      if (allow) {
        out.push(V('en-i18n-leak', file, h.line, allow.why));
        continue;
      }
      if (strict) {
        out.push(V('en-i18n-leak', file, h.line,
          `hardcoded Chinese UI literal "${h.text}" breaks en-US mode. Route through t('...') in src/platform/i18n.ts.`));
      } else {
        ratchetedCount += 1;
      }
    }
  }
  return { violations: out, metrics: { unlocalizedUiCjk: ratchetedCount } };
}

export const RULES = [
  { id: 'ip-scrub', title: 'No third-party game titles in any player-visible or repo text', run: ipRule },
  { id: 'act-count', title: 'No hard-coded 3-act assumptions in UI; FINAL_ACT/isFinalAct own the last-act decision', run: actRule },
  { id: 'css-overlay-duplicates', title: 'Overlay selectors are defined once', run: cssDuplicateRule },
  { id: 'hud-contract', title: 'HUD overlay slot contract (Ult ribbon, collapsible tutorial, manager)', run: hudContractRule },
  { id: 'render-perf', title: 'Zero shadowBlur in src/render', run: renderRule },
  { id: 'version-sync', title: 'Every version literal derives from package.json', run: versionRule },
  { id: 'mouse-click-guard', title: 'Combat mouse clicks require canvas target + no modal; keydown guards IME/SELECT/contentEditable/defaultPrevented', run: mouseClickGuardRule },
  { id: 'a11y-back-nav', title: 'Modal Escape handling delegates to findBackTarget in src/platform/back-nav.ts', run: a11yBackNavRule },
  { id: 'en-i18n-leak', title: 'No unlocalized hardcoded Chinese strings in zero-leak UI modules; total UI CJK count only ratchets down', run: enI18nLeakRule },
];

/** Ratchets: counts may only go down. `key` is the metric name; `baseline.ratchets[key]` the allowed ceiling. */
export const RATCHETS = [
  { key: 'actNumericComparisons', rule: 'act-count', hint: 'replace numeric act comparisons with getActTier()/isFinalAct() from src/data/constants.ts' },
  { key: 'staleActPhrases', rule: 'act-count', hint: 'say "all acts" or interpolate ACT_COUNT' },
  { key: 'cssImportant', rule: 'css-overlay-duplicates', hint: 'fix the specificity instead of adding !important (inline styles are what forced them)' },
  { key: 'hudInlineDimStyles', rule: 'hud-contract', hint: 'move inline width/height/font-size styles into src/styles.css classes' },
  { key: 'hudInnerHtmlAssignments', rule: 'hud-contract', hint: 'HUD updates must patch cached nodes (textContent/classList), not rebuild innerHTML per frame' },
  { key: 'unlocalizedUiCjk', rule: 'en-i18n-leak', hint: 'route new UI copy through t(...) in src/platform/i18n.ts instead of hardcoding Chinese literals' },
];

export function runRules(ctx, { baseline = { ratchets: {} }, today = new Date().toISOString().slice(0, 10), only } = {}) {
  const env = { today, baseline };
  const violations = [];
  const metrics = {};
  for (const rule of RULES) {
    if (only && !only.includes(rule.id)) continue;
    const res = rule.run(ctx, env);
    violations.push(...res.violations);
    Object.assign(metrics, res.metrics ?? {});
  }
  const stale = [];
  for (const r of RATCHETS) {
    if (only && !only.includes(r.rule)) continue;
    const have = metrics[r.key];
    const allowed = baseline.ratchets?.[r.key];
    if (typeof have !== 'number' || typeof allowed !== 'number') continue;
    if (have > allowed) {
      violations.push(V(r.rule, 'scripts/guards/baseline.json', 1,
        `ratchet "${r.key}" rose from ${allowed} to ${have}: this change added ${have - allowed}. ${r.hint}.`));
    } else if (have < allowed) {
      stale.push({ key: r.key, allowed, have });
    }
  }
  return { violations, metrics, staleBaselines: stale };
}

export function formatViolations(violations) {
  return violations.map((v) => `  [${v.rule}] ${v.file}:${v.line} ${v.message}`).join('\n');
}

export const rel = (p) => p.split(path.sep).join('/');
