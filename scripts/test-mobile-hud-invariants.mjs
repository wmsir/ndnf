#!/usr/bin/env node
// Live anti-occlusion gate. Drives the BUILT game in a real browser at the viewports that kept breaking
// (844x390 / 390x844 touch, 1280x720 desktop) and asserts the HUD contract from AGENTS.md:
//   - no passive overlay/prompt covers the central playfield (x 12-88%, y 22-78% of the canvas)
//   - Ult cut-in is a <=52px top ribbon, click-through, dismissible, hideable (ultBanner=off), and collapses the tutorial
//   - portrait tutorial is >=300px wide / <=2 lines and collapsible with one tap
//   - Iron Assault never stacks more than one center banner / one toast
//   - no horizontal overflow, every touch control >=44x44
//   - pointercancel / window blur / visibilitychange leave no stuck input or stuck aim/cancel chips
//   - 0 console errors, 0 page errors, 0 HTTP >= 400, DOM mutation budget
//
//   npm run build && node scripts/test-mobile-hud-invariants.mjs
//   BASE_URL=http://127.0.0.1:4174 CHROME_PATH=... node scripts/test-mobile-hud-invariants.mjs [--only=landscape,portrait,desktop]
//
// It needs the QA hooks (?qa=1): window.__ABYSS_DEBUG__.qa.castAwakening() and .getInputState().
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE_URL = (process.env.BASE_URL ?? 'http://127.0.0.1:4174').replace(/\/+$/, '');
const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const ONLY = onlyArg ? onlyArg.slice(7).split(',') : null;
const SHOT_DIR = process.env.HUD_GATE_SHOTS ?? path.join(os.tmpdir(), 'abyss-hud-gate');
const MUT_BUDGET = Number(process.env.HUD_MUT_BUDGET ?? 140);
const RIBBON_MAX_PX = 52;
const ZONE = { x0: 0.12, x1: 0.88, y0: 0.22, y1: 0.78 };

const VIEWPORTS = [
  { id: 'landscape', width: 844, height: 390, touch: true },
  { id: 'portrait', width: 390, height: 844, touch: true },
  { id: 'desktop', width: 1280, height: 720, touch: false },
];

const OVERLAYS = {
  cutin: '#hud-cutin',
  tutorial: '#hud-tutorial',
  coach: '#hud-coach-pill',
  objective: '#hud-objective-pill',
  waveBanner: '#hud-wave-banner',
  multikill: '#hud-multikill-pill',
  challenge: '#hud-challenge',
  goBanner: '#hud-go-banner',
  bossWrap: '#hud-boss-wrap',
  modStrip: '#hud-mod-strip',
  aim: '#touch-skill-aim',
  cancel: '#touch-skill-cancel',
  toast: '.toast-stack',
};

const TOUCH_TARGETS = [
  '#hud-audio-btn', '#hud-fullscreen-btn', '#hud-pause-btn', '[data-touch-skill]',
  '#touch-btn-jump', '#touch-btn-dash', '#touch-btn-swap', '#touch-btn-bomb',
  '#hud-tutorial-skip', '#hud-tutorial-toggle', '#hud-cutin-dismiss',
];

const failures = [];
const notes = [];
const fail = (where, msg) => failures.push(`[${where}] ${msg}`);

// ----------------------------------------------------------------------------------------------
// environment: playwright, browser, server
// ----------------------------------------------------------------------------------------------
async function loadPlaywright() {
  const req = createRequire(import.meta.url);
  const runner = process.env.PLAYWRIGHT_RUNNER_DIR;
  const attempts = [
    () => req('playwright'),
    () => req('playwright-core'),
    () => (runner ? createRequire(path.join(runner, 'package.json'))('playwright-core') : null),
    () => createRequire('file:///C:/Users/Administrator/.gemini/antigravity/brain/1776acaf-b012-4930-b9a9-013229082a10/scratch/qa-runner/package.json')('playwright-core'),
  ];
  for (const attempt of attempts) {
    try {
      const mod = attempt();
      if (mod?.chromium) return mod.chromium;
    } catch {
      /* try next */
    }
  }
  console.error('[hud-gate] playwright is not installed. Run: npm i -D playwright && npx playwright install chromium (or set PLAYWRIGHT_RUNNER_DIR).');
  process.exit(2);
}

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  for (const p of ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium']) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

async function reachable(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
    return res.ok;
  } catch {
    return false;
  }
}

async function ensureServer() {
  if (await reachable(`${BASE_URL}/`)) return null;
  if (!fs.existsSync(path.join(root, 'dist', 'index.html'))) {
    console.error(`[hud-gate] ${BASE_URL} is not reachable and dist/ is missing. Run: npm run build`);
    process.exit(2);
  }
  const port = new URL(BASE_URL).port || '4174';
  const child = spawn(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', port, '--host', '127.0.0.1', '--strictPort'], {
    cwd: root,
    stdio: 'ignore',
  });
  for (let i = 0; i < 40; i++) {
    if (await reachable(`${BASE_URL}/`)) return child;
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill();
  console.error('[hud-gate] vite preview did not start');
  process.exit(2);
}

// ----------------------------------------------------------------------------------------------
// in-page helpers (serialised into page.evaluate)
// ----------------------------------------------------------------------------------------------
const PAGE_HELPERS = `
  window.__hudGate = (() => {
    const shown = (el) => {
      for (let n = el; n; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        if (n.classList && (n.classList.contains('ui-hidden') || n.classList.contains('is-hidden'))) return false;
        if (n === el && parseFloat(cs.opacity) < 0.05) return false;
      }
      const r = el.getBoundingClientRect();
      return r.width >= 2 && r.height >= 2;
    };
    const hasPaint = (el) => {
      const cs = getComputedStyle(el);
      const bg = cs.backgroundColor;
      const transparent = !bg || bg === 'transparent' || /rgba\\(.*,\\s*0\\)$/.test(bg);
      return !transparent || cs.backgroundImage !== 'none' || parseFloat(cs.borderTopWidth) > 0 || cs.boxShadow !== 'none';
    };
    // Rects that actually paint pixels (a click-through full-screen wrapper does not count).
    const painted = (el) => {
      if (!shown(el)) return [];
      if (hasPaint(el)) { const r = el.getBoundingClientRect(); return [{ l: r.left, t: r.top, r: r.right, b: r.bottom }]; }
      const kids = [...el.children].filter(shown);
      if (kids.length === 0) {
        if (!el.textContent || !el.textContent.trim()) return [];
        const r = el.getBoundingClientRect();
        return [{ l: r.left, t: r.top, r: r.right, b: r.bottom }];
      }
      return kids.flatMap(painted);
    };
    const canvasRect = () => {
      const c = document.querySelector('canvas');
      const r = c ? c.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth, height: innerHeight };
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    };
    const zoneOf = (z, c) => ({ l: c.left + c.width * z.x0, r: c.left + c.width * z.x1, t: c.top + c.height * z.y0, b: c.top + c.height * z.y1 });
    return { shown, painted, canvasRect, zoneOf };
  })();
`;

async function installHelpers(page) {
  await page.addInitScript(PAGE_HELPERS);
  await page.evaluate(PAGE_HELPERS).catch(() => {});
}

function measureOverlays(page, selectors) {
  return page.evaluate(({ selectors, ZONE }) => {
    const h = window.__hudGate;
    const c = h.canvasRect();
    const z = h.zoneOf(ZONE, c);
    const zoneArea = (z.r - z.l) * (z.b - z.t);
    const slotEls = [...document.querySelectorAll('[data-hud-slot]')].filter((e) => e.getAttribute('data-hud-slot') !== 'playfield-ok' && !e.closest('[data-hud-slot="playfield-ok"]'));
    const named = Object.entries(selectors).flatMap(([name, sel]) => [...document.querySelectorAll(sel)].map((el) => ({ name, el })));
    const seen = new Set();
    const items = [];
    for (const { name, el } of [...named, ...slotEls.map((el) => ({ name: el.id ? `#${el.id}` : `slot:${el.getAttribute('data-hud-slot')}`, el }))]) {
      if (seen.has(el)) continue;
      seen.add(el);
      if (el.closest('[data-hud-slot="playfield-ok"]')) continue;
      const rects = h.painted(el);
      let pct = 0;
      let maxH = 0;
      for (const r of rects) {
        const l = Math.max(r.l, z.l), rr = Math.min(r.r, z.r), t = Math.max(r.t, z.t), b = Math.min(r.b, z.b);
        if (rr > l && b > t) pct += ((rr - l) * (b - t) / zoneArea) * 100;
        maxH = Math.max(maxH, r.b - r.t);
      }
      if (rects.length) items.push({ name, pct: +pct.toFixed(2), maxH: Math.round(maxH), w: Math.round(Math.max(...rects.map((r) => r.r - r.l))) });
    }
    return { canvas: c, items };
  }, { selectors, ZONE });
}

const overflowReport = (page) =>
  page.evaluate(() => {
    const h = window.__hudGate;
    const bad = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) bad.push(`document scrollWidth ${document.documentElement.scrollWidth} > ${innerWidth}`);
    for (const el of document.querySelectorAll('#hud-contra-bar, .hud-top-center, .combat-hud-top, #hud-mod-strip, [data-hud-slot]')) {
      if (!h.shown(el)) continue;
      if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible') bad.push(`${el.id ? '#' + el.id : el.className} clips content (${el.scrollWidth} > ${el.clientWidth})`);
    }
    return bad;
  });

const targetReport = (page, selectors) =>
  page.evaluate((selectors) => {
    const h = window.__hudGate;
    const small = [];
    for (const sel of selectors) {
      for (const el of document.querySelectorAll(sel)) {
        if (!h.shown(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 43.5 || r.height < 43.5) small.push(`${el.id ? '#' + el.id : sel} ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
    }
    return small;
  }, selectors);

// ----------------------------------------------------------------------------------------------
// navigation
// ----------------------------------------------------------------------------------------------
async function boot(browser, vp) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    hasTouch: vp.touch,
    isMobile: vp.touch,
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  const where = vp.id;
  page.on('console', (m) => {
    if (m.type() === 'error') fail(where, `console error: ${m.text().slice(0, 160)}`);
  });
  page.on('pageerror', (e) => fail(where, `uncaught page error: ${e.message.slice(0, 160)}`));
  page.on('response', (r) => {
    if (r.status() >= 400) fail(where, `HTTP ${r.status()} ${r.url().slice(0, 120)}`);
  });
  await page.addInitScript(PAGE_HELPERS);
  const qs = vp.touch ? '?touch=1&qa=1' : '?qa=1';
  await page.goto(`${BASE_URL}/${qs}`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__ABYSS_BOOTED__ === true, null, { timeout: 20000 });
  // Max Watchtower => Ult is castable immediately by a real tap/keypress even without the QA hook (fallback path).
  await page.evaluate(() => {
    const k = 'abyss_covenant_v1';
    const raw = localStorage.getItem(k);
    if (!raw) return;
    const save = JSON.parse(raw);
    save.camp = { ...(save.camp || {}), watchtower: 3 };
    localStorage.setItem(k, JSON.stringify(save));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__ABYSS_BOOTED__ === true, null, { timeout: 20000 });
  return { ctx, page };
}

async function enterHub(page) {
  await page.click('#title-enter-hub-btn');
  await page.waitForFunction(() => window.__ABYSS_DEBUG__?.scene === 'hub', null, { timeout: 10000 });
  await page.waitForTimeout(250);
}

async function dismissRotateHint(page) {
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('\u4ecd\u4ee5\u7ad6\u5c4f\u7ee7\u7eed'));
    if (b) b.click();
  });
}

async function enterCombat(page, mode) {
  await enterHub(page);
  if (mode === 'assault') {
    await page.evaluate(() => {
      document.querySelector('[data-contra-stage="1"]')?.click();
      document.querySelector('#hub-contra-start-btn')?.click();
    });
  } else {
    await page.evaluate(() => document.querySelector('#hub-start-run-btn')?.click());
    for (let i = 0; i < 14; i++) {
      const scene = await page.evaluate(() => window.__ABYSS_DEBUG__?.scene);
      if (scene === 'combat') break;
      await page.evaluate(() => document.querySelector('[data-node-id]:not([disabled])')?.click());
      await page.waitForTimeout(300);
    }
  }
  await page.waitForFunction(() => window.__ABYSS_DEBUG__?.scene === 'combat', null, { timeout: 15000 });
  await page.waitForTimeout(400);
  await dismissRotateHint(page);
  await page.waitForTimeout(200);
}

async function shot(page, name) {
  fs.mkdirSync(SHOT_DIR, { recursive: true });
  const file = path.join(SHOT_DIR, `${name}.png`);
  await page.screenshot({ path: file }).catch(() => {});
  return file;
}

const hasHook = (page, name) =>
  page.evaluate(
    (n) => typeof window.__ABYSS_DEBUG__?.[n] === 'function' || typeof window.__ABYSS_DEBUG__?.qa?.[n] === 'function',
    name,
  );

/** Casts the Awakening Ult: QA hook when present, otherwise a real tap / keypress (keeps the gate meaningful on old builds). */
async function castUlt(page, vp) {
  if (await hasHook(page, 'castAwakening')) {
    await page.evaluate(() => (window.__ABYSS_DEBUG__?.qa?.castAwakening ?? window.__ABYSS_DEBUG__?.castAwakening)());
    return 'hook';
  }
  if (vp.touch) {
    const pos = await page.evaluate(() => {
      const b = document.querySelector('[data-touch-skill="4"]');
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    if (pos) await page.touchscreen.tap(pos.x, pos.y);
  } else {
    await page.keyboard.press('Digit5');
  }
  return 'input';
}

// ----------------------------------------------------------------------------------------------
// assertions
// ----------------------------------------------------------------------------------------------
function assertZone(where, label, items, { allow = [] } = {}) {
  for (const it of items) {
    if (allow.includes(it.name)) continue;
    if (it.pct > 0.5) fail(where, `${label}: ${it.name} covers ${it.pct}% of the playfield zone (x12-88% y22-78%), must be 0%. Move it to a perimeter slot (data-hud-slot ribbon-top/rail-l/rail-r/dock-bottom).`);
  }
}

async function baselineChecks(page, vp, label) {
  const where = `${vp.id}/${label}`;
  if (vp.touch) {
    const m = await measureOverlays(page, OVERLAYS);
    assertZone(where, 'baseline', m.items);
    const centerBanners = await page.evaluate(() => [...document.querySelectorAll('.hud-center-stack > *')].filter((e) => window.__hudGate.shown(e)).length);
    if (centerBanners > 1) fail(where, `${centerBanners} banners are active in .hud-center-stack at once; mobile allows a single slot (HudOverlayManager priority).`);
    const toasts = await page.evaluate(() => [...document.querySelectorAll('.toast-stack > *')].filter((e) => window.__hudGate.shown(e)).length);
    if (toasts > 1) fail(where, `${toasts} toasts visible at once on mobile; show only the newest.`);
    const small = await targetReport(page, TOUCH_TARGETS);
    if (small.length) fail(where, `touch targets below 44x44: ${[...new Set(small)].join(', ')}`);
  }
  for (const msg of await overflowReport(page)) fail(where, `overflow: ${msg}`);
}

async function tutorialState(page) {
  return page.evaluate(() => {
    const el = document.querySelector('#hud-tutorial');
    if (!el) return { exists: false };
    const shown = window.__hudGate.shown(el);
    const r = el.getBoundingClientRect();
    const toggle = document.querySelector('#hud-tutorial-toggle');
    const sig = `${el.className}|${toggle ? toggle.getAttribute('aria-expanded') : ''}|${toggle ? toggle.textContent : ''}`;
    const text = document.querySelector('#hud-tutorial-text');
    let lines = 0;
    if (text && shown) {
      const lh = parseFloat(getComputedStyle(text).lineHeight) || parseFloat(getComputedStyle(text).fontSize) * 1.3;
      lines = Math.round(text.getBoundingClientRect().height / lh);
    }
    return { exists: true, shown, w: Math.round(r.width), h: Math.round(r.height), lines, sig };
  });
}

async function ultChecks(page, vp) {
  const where = `${vp.id}/ult`;
  if (!(await hasHook(page, 'castAwakening'))) {
    fail(where, 'window.__ABYSS_DEBUG__.qa.castAwakening() is missing (load the page with ?qa=1; hook lives in src/main.ts installDebugBridge). Falling back to a real tap/keypress.');
  }
  // 1. peak coverage of the ribbon + tutorial auto-collapse
  const before = await tutorialState(page);
  await castUlt(page, vp);
  const peak = await page.evaluate(({ OVERLAYS, ZONE }) => new Promise((resolve) => {
    const h = window.__hudGate;
    const t0 = performance.now();
    const out = { sawCutin: false, maxH: 0, maxPct: 0, worst: '', outerPointer: '', ariaHidden: false, dismissShown: false, tutorialExpanded: false };
    const step = () => {
      const strip = document.querySelector('#hud-cutin .awakening-cutin-strip') || document.querySelector('#hud-cutin > *');
      const outer = document.querySelector('#hud-cutin');
      if (outer && strip && h.shown(strip)) {
        out.sawCutin = true;
        out.outerPointer = getComputedStyle(outer).pointerEvents;
        out.ariaHidden = outer.getAttribute('aria-hidden') === 'true' || strip.closest('[aria-hidden="true"]') !== null;
        const r = strip.getBoundingClientRect();
        out.maxH = Math.max(out.maxH, r.height);
        const c = h.canvasRect();
        const z = h.zoneOf(ZONE, c);
        const area = (z.r - z.l) * (z.b - z.t);
        const l = Math.max(r.left, z.l), rr = Math.min(r.right, z.r), t = Math.max(r.top, z.t), b = Math.min(r.bottom, z.b);
        const pct = rr > l && b > t ? ((rr - l) * (b - t) / area) * 100 : 0;
        if (pct > out.maxPct) { out.maxPct = pct; out.worst = 'cutin strip'; }
        const d = document.querySelector('#hud-cutin-dismiss');
        if (d && h.shown(d)) out.dismissShown = true;
        const tut = document.querySelector('#hud-tutorial');
        const tutBody = document.querySelector('#hud-tutorial .hud-tutorial-body') || document.querySelector('#hud-tutorial-text');
        if (tut && h.shown(tut) && !tut.classList.contains('is-collapsed') && (!tutBody || h.shown(tutBody))) {
          out.tutorialExpanded = true;
        }
      }
      if (performance.now() - t0 < 1500) requestAnimationFrame(step); else resolve(out);
    };
    requestAnimationFrame(step);
  }), { OVERLAYS, ZONE });
  await shot(page, `${vp.id}-ult`);
  if (!peak.sawCutin) {
    fail(where, 'the Ult never showed #hud-cutin (cast did not trigger the real cut-in).');
    return;
  }
  if (vp.touch) {
    if (peak.maxH > RIBBON_MAX_PX + 0.5) fail(where, `Ult cut-in strip is ${Math.round(peak.maxH)}px tall (max ${RIBBON_MAX_PX}px on mobile). See .stage-shell.is-mobile .awakening-cutin-strip.`);
    if (peak.maxPct > 0.5) fail(where, `Ult cut-in covers ${peak.maxPct.toFixed(1)}% of the playfield zone; anchor it to the top safe edge.`);
    if (before.shown && peak.tutorialExpanded) fail(where, 'tutorial stayed expanded while the Ult cut-in played (it must auto-collapse).');
  }
  if (peak.outerPointer !== 'none') fail(where, `#hud-cutin outer wrapper has pointer-events:${peak.outerPointer}; it must be none (only #hud-cutin-dismiss is clickable).`);
  if (!peak.ariaHidden) fail(where, '#hud-cutin decorative content must be aria-hidden="true".');
  if (vp.touch && !peak.dismissShown) fail(where, '#hud-cutin-dismiss (1-tap close) is not visible on mobile during the cut-in.');
  await page.waitForTimeout(1300);

  // 2. dismiss
  if (vp.touch) {
    await castUlt(page, vp);
    await page.waitForTimeout(260);
    const pos = await page.evaluate(() => {
      const d = document.querySelector('#hud-cutin-dismiss');
      if (!d || !window.__hudGate.shown(d)) return null;
      const r = d.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    if (!pos) fail(where, 'could not find a visible #hud-cutin-dismiss to tap on the second cast.');
    else {
      await page.touchscreen.tap(pos.x, pos.y);
      await page.waitForTimeout(250);
      const gone = await page.evaluate(() => { const s = document.querySelector('#hud-cutin .awakening-cutin-strip') || document.querySelector('#hud-cutin > *'); return !s || !window.__hudGate.shown(s); });
      if (!gone) fail(where, 'tapping #hud-cutin-dismiss did not hide the cut-in.');
    }
    await page.waitForTimeout(1200);
  }

  // 3. ultBanner=off hides it completely
  await page.evaluate(() => { document.documentElement.dataset.ultBanner = 'off'; });
  await castUlt(page, vp);
  await page.waitForTimeout(300);
  const offShown = await page.evaluate(() => (window.__hudGate.painted(document.querySelector('#hud-cutin') ?? document.body).length > 0) && !!document.querySelector('#hud-cutin') && window.__hudGate.shown(document.querySelector('#hud-cutin')));
  if (offShown) fail(where, 'html[data-ult-banner="off"] still paints the Ult cut-in.');
  await page.evaluate(() => { document.documentElement.dataset.ultBanner = 'auto'; });
  await page.waitForTimeout(1300);
}

async function tutorialChecks(page, vp) {
  const where = `${vp.id}/tutorial`;
  const st = await tutorialState(page);
  if (!st.exists) return fail(where, '#hud-tutorial missing');
  if (!st.shown) {
    notes.push(`${where}: tutorial not visible after the Ult (collapsed/dismissed) - toggle checks skipped`);
  }
  const toggle = await page.evaluate(() => { const t = document.querySelector('#hud-tutorial-toggle'); if (!t) return null; const r = t.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, shown: window.__hudGate.shown(t) }; });
  if (!toggle) return fail(where, '#hud-tutorial-toggle is missing (1-tap collapse).');
  // the chip must be reachable in both states: tap -> state flips, tap again -> flips back
  const s0 = await tutorialState(page);
  if (toggle.shown) {
    await page.touchscreen.tap(toggle.x, toggle.y);
    await page.waitForTimeout(250);
    const s1 = await tutorialState(page);
    if (s1.h === s0.h && s1.shown === s0.shown && s1.sig === s0.sig) fail(where, 'tapping #hud-tutorial-toggle did not change the tutorial state.');
    const t2 = await page.evaluate(() => { const t = document.querySelector('#hud-tutorial-toggle'); if (!t || !window.__hudGate.shown(t)) return null; const r = t.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    if (t2) {
      await page.touchscreen.tap(t2.x, t2.y);
      await page.waitForTimeout(250);
      const s2 = await tutorialState(page);
      if (s2.h === s1.h && s2.shown === s1.shown && s2.sig === s1.sig) {
        fail(where, 'second tap on #hud-tutorial-toggle did not restore the tutorial state (check touch-joy-zone z-index overlap).');
      }
    }
    const skipLeak = await page.evaluate(() => {
      const box = document.querySelector('#hud-tutorial');
      const skip = document.querySelector('#hud-tutorial-skip');
      return Boolean(box?.classList.contains('is-collapsed') && skip && window.__hudGate.shown(skip));
    });
    if (skipLeak) fail(where, '#hud-tutorial-skip is still visible while #hud-tutorial.is-collapsed (CSS specificity conflict with .stage-shell.is-mobile .hud-tutorial-skip).');
  }
  const m = await measureOverlays(page, { tutorial: OVERLAYS.tutorial });
  assertZone(where, 'after toggling', m.items);
}

async function portraitTutorialLayout(page, vp) {
  const where = `${vp.id}/tutorial-layout`;
  const st = await tutorialState(page);
  if (!st.shown) return notes.push(`${where}: tutorial not shown at start (fresh save expected it) - layout checks skipped`);
  if (st.w < 300) fail(where, `portrait tutorial is only ${st.w}px wide (min 300): left:50% + translateX(-50%) shrinks it. Use left/right insets with transform:none.`);
  if (st.lines > 2) fail(where, `portrait tutorial text wraps to ${st.lines} lines (max 2).`);
}

async function pointerChecks(page, vp) {
  const where = `${vp.id}/pointer`;
  if (!(await hasHook(page, 'getInputState'))) {
    fail(where, 'window.__ABYSS_DEBUG__.getInputState() is missing (needs ?qa=1).');
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const neutral = async (label) => {
    const check = await page.evaluate(() => ({
      state: window.__ABYSS_DEBUG__.getInputState(),
      inputNeutral: window.__ABYSS_DEBUG__.inputNeutral,
    }));
    const dirty = Object.entries(check.state ?? {}).filter(([, v]) => (typeof v === 'boolean' ? v : typeof v === 'number' ? Math.abs(v) > 1e-6 : false));
    if (dirty.length || check.inputNeutral === false) {
      fail(where, `${label}: input not neutral (inputNeutral=${check.inputNeutral}): ${dirty.map(([k, v]) => `${k}=${v}`).join(', ')}`);
    }
    const stuck = await page.evaluate(() => {
      const bad = [];
      if (document.querySelectorAll('.touch-controls .pressed, .touch-btn.pressed, [data-touch-skill].pressed').length) bad.push('.pressed');
      for (const id of ['#touch-skill-aim', '#touch-skill-cancel']) { const e = document.querySelector(id); if (e && window.__hudGate.shown(e)) bad.push(id); }
      return bad;
    });
    if (stuck.length) fail(where, `${label}: stuck UI after cancel: ${stuck.join(', ')}`);
  };
  const joy = await page.evaluate(() => { const z = document.querySelector('.touch-joy-zone'); if (!z) return null; const r = z.getBoundingClientRect(); return { x: r.left + r.width * 0.4, y: r.top + r.height * 0.6 }; });
  const skill = await page.evaluate(() => { const b = document.querySelector('[data-touch-skill="1"]') || document.querySelector('[data-touch-skill="0"]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  if (!joy || !skill) return fail(where, 'touch joystick/skill buttons not found');

  // joystick drag then pointercancel
  await touch('touchStart', [{ x: joy.x, y: joy.y, id: 1 }]);
  await touch('touchMove', [{ x: joy.x + 70, y: joy.y, id: 1 }]);
  await page.waitForTimeout(80);
  const moved = await page.evaluate(() => window.__ABYSS_DEBUG__.getInputState());
  if (!moved || !(moved.right || (moved.moveX ?? 0) > 0.1)) notes.push(`${where}: joystick drag did not register right (${JSON.stringify(moved)})`);
  await touch('touchCancel', []);
  await page.waitForTimeout(80);
  await neutral('joystick pointercancel');

  // skill drag (aim/cancel chips) then cancel
  await touch('touchStart', [{ x: skill.x, y: skill.y, id: 2 }]);
  await touch('touchMove', [{ x: skill.x - 60, y: skill.y - 10, id: 2 }]);
  await page.waitForTimeout(120);
  await touch('touchCancel', []);
  await page.waitForTimeout(120);
  await neutral('skill drag pointercancel');

  // window blur while a finger is down
  await touch('touchStart', [{ x: joy.x, y: joy.y, id: 3 }]);
  await touch('touchMove', [{ x: joy.x - 60, y: joy.y, id: 3 }]);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForTimeout(120);
  await neutral('window blur');
  await touch('touchEnd', []);

  // tab hidden while a finger is down
  await touch('touchStart', [{ x: skill.x, y: skill.y, id: 4 }]);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(120);
  await neutral('visibilitychange hidden');
  await touch('touchEnd', []);
  await page.evaluate(() => { delete document.visibilityState; delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
}

async function assaultChecks(browser, vp) {
  const where = `${vp.id}/assault`;
  const { ctx, page } = await boot(browser, vp);
  try {
    await enterCombat(page, 'assault');
    const stage = await page.evaluate(() => window.__ABYSS_DEBUG__?.snapshot?.roomMode);
    if (stage !== 'contra_assault') fail(where, `expected roomMode contra_assault, got ${stage}`);
    for (const t of [0, 400, 900, 1600, 2600]) {
      await page.waitForTimeout(t === 0 ? 0 : 400 + (t > 900 ? 300 : 0));
      await baselineChecks(page, vp, `t+${t}ms`);
    }
    const bar = await page.evaluate(() => { const b = document.querySelector('#hud-contra-bar'); if (!b) return null; return { shown: window.__hudGate.shown(b), clip: b.scrollWidth - b.clientWidth }; });
    if (!bar) fail(where, '#hud-contra-bar missing in Iron Assault');
    else if (bar.clip > 1) fail(where, `#hud-contra-bar clips ${bar.clip}px of content (scrollWidth > clientWidth).`);
    await shot(page, `${vp.id}-assault`);
  } finally {
    await ctx.close();
  }
}

async function mutationBudget(page, vp) {
  const where = `${vp.id}/dom-churn`;
  const rate = await page.evaluate(() => new Promise((resolve) => {
    let n = 0;
    const mo = new MutationObserver((rs) => { n += rs.length; });
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    const t0 = performance.now();
    setTimeout(() => { mo.disconnect(); resolve(n / ((performance.now() - t0) / 1000)); }, 4000);
  }));
  notes.push(`${where}: ${rate.toFixed(1)} DOM mutations/s (budget ${MUT_BUDGET})`);
  if (rate > MUT_BUDGET) fail(where, `${rate.toFixed(0)} DOM mutations/s exceeds budget ${MUT_BUDGET}; HUD updates must patch cached nodes, not rebuild DOM per frame.`);
}

// ----------------------------------------------------------------------------------------------
// main
// ----------------------------------------------------------------------------------------------
const chromium = await loadPlaywright();
const server = await ensureServer();
const browser = await chromium.launch({ headless: true, executablePath: chromePath(), args: ['--no-sandbox', '--disable-dev-shm-usage'] });

try {
  for (const vp of VIEWPORTS) {
    if (ONLY && !ONLY.includes(vp.id)) continue;
    const { ctx, page } = await boot(browser, vp);
    try {
      await enterCombat(page, 'campaign');
      await baselineChecks(page, vp, 'campaign-start');
      await shot(page, `${vp.id}-campaign-start`);
      if (vp.id === 'portrait') await portraitTutorialLayout(page, vp);
      if (vp.touch) {
        await ultChecks(page, vp);
        await tutorialChecks(page, vp);
        await baselineChecks(page, vp, 'after-ult');
        await pointerChecks(page, vp);
      } else {
        await ultChecks(page, vp);
        await mutationBudget(page, vp);
      }
    } catch (err) {
      fail(vp.id, `scenario crashed: ${err.message}`);
      await shot(page, `${vp.id}-crash`);
    } finally {
      await ctx.close();
    }
    if (vp.touch) {
      try {
        await assaultChecks(browser, vp);
      } catch (err) {
        fail(`${vp.id}/assault`, `scenario crashed: ${err.message}`);
      }
    }
  }
} finally {
  await browser.close();
  server?.kill();
}

for (const n of notes) console.log(`note ${n}`);
if (failures.length) {
  console.error(`\n[hud-gate] ${failures.length} invariant violation(s) (screenshots: ${SHOT_DIR}):`);
  for (const f of [...new Set(failures)]) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('[hud-gate] ALL PASS: playfield stays clear, Ult is a <=52px ribbon, targets >=44px, no stuck input, 0 console/page/HTTP errors');
