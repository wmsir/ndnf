#!/usr/bin/env node
// Live anti-occlusion gate. Drives the BUILT game in a real browser at the viewports that kept breaking
// (844x390 / 390x844 touch, 1280x720 desktop) and asserts the HUD contract from AGENTS.md:
//   - no passive overlay/prompt covers the central playfield (x 12-88%, y 22-78% of the canvas)
//   - Ult cut-in is a <=52px top ribbon, click-through, dismissible, hideable (ultBanner=off), and collapses the tutorial
//   - portrait tutorial is >=300px wide / <=2 lines and collapsible with one tap
//   - Iron Assault never stacks more than one center banner / one toast
//   - no horizontal overflow, every touch control >=44x44
//   - pointercancel / window blur / visibilitychange leave no stuck input or stuck aim/cancel chips
//   - Boss Rush (844x390): #hud-boss-wrap has 0 overlap w/ player/minimap, #hud-challenge stays inside viewport, badge never says 7/6
//   - Portrait (390x844): .hud-player-box has 0 overlap w/ .hud-minimap-bar
//   - Touch Customizer: scale 0.9/1.12 keeps all buttons >=44x44 & 0 overflow; leftHandedTouch reverses .touch-deck w/ 0 overflow
//   - Training Arena: #hub-training-btn enters training, #hud-training-bar 0% overlap, Fill Ult + Ult <=52px & 0% overlap
//   - 0 console errors, 0 page errors, 0 HTTP >= 400, DOM mutation budget
//
//   npm run build && node scripts/test-mobile-hud-invariants.mjs
//   BASE_URL=http://127.0.0.1:4174 CHROME_PATH=... node scripts/test-mobile-hud-invariants.mjs [--only=landscape,portrait,desktop]
//
// It needs the QA hooks (?qa=1): window.__ABYSS_DEBUG__.qa.{castAwakening,startTraining,startBossRush,setAccessibility} and .getInputState().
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
  bossIntro: '#hud-boss-intro',
  trainingBar: '#hud-training-bar',
  modStrip: '#hud-mod-strip',
  aim: '#touch-skill-aim',
  cancel: '#touch-skill-cancel',
  toast: '.toast-stack',
};

const TOUCH_TARGETS = [
  '#hud-audio-btn', '#hud-fullscreen-btn', '#hud-pause-btn', '[data-touch-skill]',
  '#touch-btn-jump', '#touch-btn-dash', '#touch-btn-swap', '#touch-btn-bomb',
  '#hud-tutorial-skip', '#hud-tutorial-toggle', '#hud-cutin-dismiss', '#hud-training-bar button',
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
    const overlapPx = (selA, selB) => {
      const a = document.querySelector(selA);
      const b = document.querySelector(selB);
      if (!a || !b || !shown(a) || !shown(b)) return null;
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      const dx = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
      const dy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (dx <= 1 || dy <= 1) return null;
      return { dx: Math.round(dx), dy: Math.round(dy), area: Math.round(dx * dy) };
    };
    return { shown, painted, canvasRect, zoneOf, overlapPx };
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
    const b =
      document.querySelector('#portrait-guard-continue') ||
      [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('\u4ecd\u4ee5\u7ad6\u5c4f\u7ee7\u7eed'));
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
    if (vp.id === 'portrait') {
      const topHit = await page.evaluate(() => window.__hudGate.overlapPx('.hud-player-box', '.hud-minimap-bar'));
      if (topHit) fail(where, `.hud-player-box overlaps .hud-minimap-bar by ${topHit.dx}x${topHit.dy}px on portrait; compact top icons or relocate room badge.`);
    }
    const bossHits = await page.evaluate(() => ({
      player: window.__hudGate.overlapPx('#hud-boss-wrap', '.hud-player-box'),
      minimap: window.__hudGate.overlapPx('#hud-boss-wrap', '.hud-minimap-bar'),
    }));
    if (bossHits.player) fail(where, `#hud-boss-wrap overlaps .hud-player-box by ${bossHits.player.dx}x${bossHits.player.dy}px.`);
    if (bossHits.minimap) fail(where, `#hud-boss-wrap overlaps .hud-minimap-bar by ${bossHits.minimap.dx}x${bossHits.minimap.dy}px.`);
    const chalClip = await page.evaluate(() => {
      const el = document.querySelector('#hud-challenge');
      if (!el || !window.__hudGate.shown(el)) return null;
      const r = el.getBoundingClientRect();
      return r.bottom > innerHeight + 0.5 || r.top < -0.5 ? { top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight } : null;
    });
    if (chalClip) fail(where, `#hud-challenge clips outside viewport (top=${chalClip.top}, bottom=${chalClip.bottom}, vh=${chalClip.vh}).`);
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

async function touchCustomizerChecks(page, vp) {
  const where = `${vp.id}/touch-customizer`;
  if (!(await hasHook(page, 'setAccessibility'))) {
    fail(where, 'window.__ABYSS_DEBUG__.qa.setAccessibility() is missing (needs ?qa=1; hook lives in src/main.ts).');
    return;
  }
  const apply = (patch) => page.evaluate((p) => (window.__ABYSS_DEBUG__?.qa?.setAccessibility ?? window.__ABYSS_DEBUG__?.setAccessibility)(p), patch);
  try {
    // 1. Scale 0.9: every combat touch button MUST stay >= 44x44px with 0 overflow
    await apply({ touchButtonScale: 0.9, touchOpacity: 1, leftHandedTouch: false });
    await page.waitForTimeout(140);
    const ds09 = await page.evaluate(() => document.documentElement.dataset.touchScale);
    if (ds09 !== '0.9') fail(where, `expected html[data-touch-scale="0.9"], got "${ds09}"`);
    const small09 = await targetReport(page, TOUCH_TARGETS);
    if (small09.length) fail(where, `touchButtonScale=0.9 dropped targets below 44x44: ${[...new Set(small09)].join(', ')}`);
    for (const msg of await overflowReport(page)) fail(where, `touchButtonScale=0.9 overflow: ${msg}`);

    // 2. Scale 1.12: 0 horizontal overflow (especially on 390x844 portrait) & >=44x44px
    await apply({ touchButtonScale: 1.12, touchOpacity: 1, leftHandedTouch: false });
    await page.waitForTimeout(140);
    const ds112 = await page.evaluate(() => document.documentElement.dataset.touchScale);
    if (ds112 !== '1.12') fail(where, `expected html[data-touch-scale="1.12"], got "${ds112}"`);
    const small112 = await targetReport(page, TOUCH_TARGETS);
    if (small112.length) fail(where, `touchButtonScale=1.12 dropped targets below 44x44: ${[...new Set(small112)].join(', ')}`);
    for (const msg of await overflowReport(page)) fail(where, `touchButtonScale=1.12 overflow: ${msg}`);

    // 3. Left-Handed Mirror + 75% opacity: reverses .touch-deck with 0 overflow and >=44x44 targets
    await apply({ touchButtonScale: 1, touchOpacity: 0.75, leftHandedTouch: true });
    await page.waitForTimeout(140);
    const mirror = await page.evaluate(() => {
      const deck = document.querySelector('.touch-deck');
      const joy = document.querySelector('.touch-joy-zone');
      const cluster = document.querySelector('.touch-action-cluster');
      const dir = deck ? getComputedStyle(deck).flexDirection : '';
      const jr = joy ? joy.getBoundingClientRect() : null;
      const cr = cluster ? cluster.getBoundingClientRect() : null;
      return {
        attr: document.documentElement.dataset.leftHandedTouch,
        dir,
        joyCenterX: jr ? jr.left + jr.width / 2 : 0,
        clusterCenterX: cr ? cr.left + cr.width / 2 : 0,
      };
    });
    if (mirror.attr !== '1') fail(where, `expected html[data-left-handed-touch="1"], got "${mirror.attr}"`);
    if (mirror.dir !== 'row-reverse' && !(mirror.joyCenterX > mirror.clusterCenterX)) {
      fail(where, `leftHandedTouch=true did not reverse .touch-deck (flexDirection=${mirror.dir}, joyX=${Math.round(mirror.joyCenterX)}, clusterX=${Math.round(mirror.clusterCenterX)})`);
    }
    const smallLeft = await targetReport(page, TOUCH_TARGETS);
    if (smallLeft.length) fail(where, `leftHandedTouch=true dropped targets below 44x44: ${[...new Set(smallLeft)].join(', ')}`);
    for (const msg of await overflowReport(page)) fail(where, `leftHandedTouch=true overflow: ${msg}`);
  } finally {
    await apply({ touchButtonScale: 1, touchOpacity: 1, leftHandedTouch: false }).catch(() => {});
    await page.waitForTimeout(100);
  }
}

async function bossRushChecks(browser, vp) {
  const where = `${vp.id}/boss-rush`;
  const { ctx, page } = await boot(browser, vp);
  try {
    await enterHub(page);
    if (!(await hasHook(page, 'startBossRush'))) {
      fail(where, 'window.__ABYSS_DEBUG__.qa.startBossRush() is missing (needs ?qa=1; hook lives in src/main.ts).');
      return;
    }
    await page.evaluate(() => (window.__ABYSS_DEBUG__?.qa?.startBossRush ?? window.__ABYSS_DEBUG__?.startBossRush)());
    await page.waitForFunction(() => window.__ABYSS_DEBUG__?.scene === 'combat', null, { timeout: 15000 });
    await page.waitForTimeout(250);
    await dismissRotateHint(page);
    let sawBossWrap = false;
    let sawTotalTrack = false;
    for (const t of [0, 350, 800, 1500]) {
      if (t > 0) await page.waitForTimeout(t === 350 ? 350 : t === 800 ? 450 : 700);
      await baselineChecks(page, vp, `boss-rush-t+${t}ms`);
      const probe = await page.evaluate(({ ZONE }) => {
        const h = window.__hudGate;
        const wrap = document.querySelector('#hud-boss-wrap');
        const intro = document.querySelector('#hud-boss-intro');
        const badge = document.querySelector('#hud-room-badge')?.textContent ?? '';
        const mini = document.querySelector('.hud-minimap-bar')?.textContent ?? '';
        let introH = 0;
        let introPct = 0;
        if (intro && h.shown(intro)) {
          const r = intro.getBoundingClientRect();
          introH = r.height;
          const c = h.canvasRect();
          const z = h.zoneOf(ZONE, c);
          const area = (z.r - z.l) * (z.b - z.t);
          const l = Math.max(r.left, z.l), rr = Math.min(r.right, z.r), top = Math.max(r.top, z.t), b = Math.min(r.bottom, z.b);
          if (rr > l && b > top) introPct = ((rr - l) * (b - top) / area) * 100;
        }
        return {
          wrapShown: Boolean(wrap && h.shown(wrap)),
          totalTrack: Boolean(document.querySelector('.boss-total-hp-track')),
          badgeText: `${badge} ${mini}`,
          introH: Math.round(introH),
          introPct: +introPct.toFixed(2),
        };
      }, { ZONE });
      if (probe.wrapShown) sawBossWrap = true;
      if (probe.totalTrack) sawTotalTrack = true;
      if (probe.badgeText.includes('7/6')) {
        fail(where, `room badge shows nonsensical "7/6" in Boss Rush: "${probe.badgeText.trim().slice(0, 60)}"`);
      }
      if (probe.introH > 44.5) fail(where, `#hud-boss-intro is ${probe.introH}px tall (max 44px top ribbon).`);
      if (probe.introPct > 0.5) fail(where, `#hud-boss-intro covers ${probe.introPct}% of the playfield zone (must be 0%).`);
    }
    if (!sawBossWrap) fail(where, '#hud-boss-wrap was never visible during Boss Rush.');
    if (!sawTotalTrack) fail(where, '.boss-total-hp-track (50%/25% phase marker bar) missing in Boss Rush.');
    await shot(page, `${vp.id}-boss-rush`);
  } finally {
    await ctx.close();
  }
}

async function trainingArenaChecks(browser, vp) {
  const where = `${vp.id}/training`;
  const { ctx, page } = await boot(browser, vp);
  try {
    await enterHub(page);
    const hasBtn = await page.evaluate(() => {
      const b = document.querySelector('#hub-training-btn');
      return Boolean(b && window.__hudGate.shown(b));
    });
    if (!hasBtn) {
      fail(where, '#hub-training-btn is missing or hidden on Hub Hero Preview.');
      return;
    }
    await page.click('#hub-training-btn');
    await page.waitForFunction(
      () => window.__ABYSS_DEBUG__?.scene === 'combat' && window.__ABYSS_DEBUG__?.snapshot?.roomMode === 'training',
      null,
      { timeout: 15000 },
    );
    await page.waitForTimeout(350);
    await dismissRotateHint(page);
    await page.waitForTimeout(200);

    const barShown = await page.evaluate(() => {
      const b = document.querySelector('#hud-training-bar');
      return Boolean(b && window.__hudGate.shown(b));
    });
    if (!barShown) fail(where, '#hud-training-bar is missing or hidden in Training Arena.');

    await baselineChecks(page, vp, 'training-start');
    // Explicitly check #hud-training-bar playfield overlap on desktop as well as mobile
    const tm = await measureOverlays(page, { trainingBar: '#hud-training-bar' });
    const barItems = vp.touch ? tm.items : tm.items.filter((it) => it.name === 'trainingBar' || it.name === '#hud-training-bar');
    assertZone(where, 'training-bar', barItems);

    // Click Fill Ult inside #hud-training-bar, verify Awakening reaches 100, then cast Ult via real input
    const fillClicked = await page.evaluate(() => {
      const btn =
        document.querySelector('#hud-training-bar [data-training-action="fill_ult"]') ||
        [...document.querySelectorAll('#hud-training-bar button')].find((b) => /满觉醒|Fill Ult/i.test(b.textContent || ''));
      if (!btn) return false;
      btn.click();
      return true;
    });
    if (!fillClicked) {
      fail(where, 'Fill Ult button not found inside #hud-training-bar.');
    } else {
      await page.waitForTimeout(150);
      const charge = await page.evaluate(() => window.__ABYSS_DEBUG__?.snapshot?.player?.awakeningCharge ?? 0);
      if (charge < 99) fail(where, `clicking Fill Ult left awakeningCharge at ${charge} (expected 100).`);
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
      const peak = await page.evaluate(({ ZONE }) => new Promise((resolve) => {
        const h = window.__hudGate;
        const t0 = performance.now();
        const out = { sawCutin: false, maxH: 0, maxPct: 0 };
        const step = () => {
          const strip = document.querySelector('#hud-cutin .awakening-cutin-strip') || document.querySelector('#hud-cutin > *');
          if (strip && h.shown(strip)) {
            out.sawCutin = true;
            const r = strip.getBoundingClientRect();
            out.maxH = Math.max(out.maxH, r.height);
            const c = h.canvasRect();
            const z = h.zoneOf(ZONE, c);
            const area = (z.r - z.l) * (z.b - z.t);
            const l = Math.max(r.left, z.l), rr = Math.min(r.right, z.r), top = Math.max(r.top, z.t), b = Math.min(r.bottom, z.b);
            const pct = rr > l && b > top ? ((rr - l) * (b - top) / area) * 100 : 0;
            out.maxPct = Math.max(out.maxPct, pct);
          }
          if (performance.now() - t0 < 1200) requestAnimationFrame(step); else resolve(out);
        };
        requestAnimationFrame(step);
      }), { ZONE });
      if (!peak.sawCutin) fail(where, 'Training Fill Ult + Ult cast did not trigger #hud-cutin.');
      if (vp.touch) {
        if (peak.maxH > RIBBON_MAX_PX + 0.5) fail(where, `Training Ult cut-in is ${Math.round(peak.maxH)}px tall (max ${RIBBON_MAX_PX}px).`);
        if (peak.maxPct > 0.5) fail(where, `Training Ult cut-in covers ${peak.maxPct.toFixed(1)}% of playfield (must be 0%).`);
      }
    }
    await shot(page, `${vp.id}-training`);
  } finally {
    await ctx.close();
  }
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

async function mouseClickThroughChecks(page, vp) {
  const where = `${vp.id}/mouse-click-through`;
  if (!(await hasHook(page, 'getPlayerState')) || !(await hasHook(page, 'getInputState'))) {
    fail(where, 'window.__ABYSS_DEBUG__.qa.getPlayerState() or .getInputState() is missing (needs ?qa=1).');
    return;
  }
  // Wait for player to settle idle
  await page.waitForTimeout(350);
  const targets = ['.hud-player-box', '.hud-minimap-bar', '.hud-skill-dock', '#hud-kb-hint'];
  for (const sel of targets) {
    const box = await page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el || !window.__hudGate.shown(el)) return null;
      const r = el.getBoundingClientRect();
      // Pick a non-button point inside the container (top-left inner padding) to test container click-through
      return { x: r.left + Math.min(10, r.width * 0.15), y: r.top + Math.min(10, r.height * 0.25) };
    }, sel);
    if (!box) continue;
    for (const button of ['left', 'right']) {
      await page.mouse.click(box.x, box.y, { button });
      await page.waitForTimeout(60);
      const res = await page.evaluate(() => ({
        neutral: window.__ABYSS_DEBUG__.inputNeutral,
        st: (window.__ABYSS_DEBUG__.qa?.getPlayerState ?? window.__ABYSS_DEBUG__.getPlayerState)(),
      }));
      if (res.neutral === false) fail(where, `${button}-click on ${sel} leaked into combat input (inputNeutral=false).`);
      if (res.st?.state === 'attack' || res.st?.state === 'dash') {
        fail(where, `${button}-click on non-button HUD container ${sel} triggered player state "${res.st.state}" (click-through bug).`);
      }
    }
  }
}

async function inputFocusHotkeyLeakChecks(browser, vp) {
  const where = `${vp.id}/input-focus-leak`;
  const { ctx, page } = await boot(browser, vp);
  try {
    await enterHub(page);
    const probeInput = async (sel, label) => {
      const ok = await page.evaluate((s) => {
        const el = document.querySelector(s);
        if (!el || !window.__hudGate.shown(el)) return false;
        el.focus();
        el.value = '';
        return true;
      }, sel);
      if (!ok) return false;
      for (const code of ['KeyW', 'KeyJ', 'Digit1', 'KeyP']) {
        await page.keyboard.press(code);
      }
      await page.waitForTimeout(80);
      const out = await page.evaluate((s) => {
        const el = document.querySelector(s);
        return {
          val: (el?.value ?? '').toLowerCase(),
          scene: window.__ABYSS_DEBUG__?.scene,
          modalCount: document.querySelectorAll('#modal-layer .modal-overlay').length,
        };
      }, sel);
      if (!out.val.includes('w') || !out.val.includes('j') || !out.val.includes('1')) {
        fail(where, `${label} (${sel}) did not receive typed keys cleanly (got "${out.val}").`);
      }
      if (out.scene !== 'hub' || out.modalCount > 0) {
        fail(where, `typing in ${label} (${sel}) leaked hotkeys (scene=${out.scene}, modals=${out.modalCount}).`);
      }
      return true;
    };

    // 1. Co-op room code input on Hub Expedition (enable 2P panel if collapsed)
    const coopVisible = await page.evaluate(() => Boolean(document.querySelector('#hub-coop-code-input')));
    if (!coopVisible) {
      await page.evaluate(() => document.querySelector('#hub-coop-toggle')?.click());
      await page.waitForTimeout(180);
    }
    const sawCoop = await probeInput('#hub-coop-code-input', 'co-op code');
    if (!sawCoop) fail(where, '#hub-coop-code-input not visible even after clicking #hub-coop-toggle.');
    // Also verify focused <select> (#hub-coop-partner) does not leak hotkeys
    await page.evaluate(() => document.querySelector('#hub-coop-partner')?.focus());
    await page.keyboard.press('KeyP');
    await page.waitForTimeout(60);
    const selectLeak = await page.evaluate(() => document.querySelectorAll('#modal-layer .modal-overlay').length);
    if (selectLeak > 0) fail(where, 'pressing KeyP while <select id="hub-coop-partner"> was focused leaked pause hotkey.');

    // 2. Cloud save transfer textarea/input (#hub-cloud-code-in) on Chronicle -> Leaderboard
    await page.evaluate(() => document.querySelector('[data-hub-tab="chronicle"]')?.click());
    await page.waitForTimeout(160);
    await page.evaluate(() => document.querySelector('[data-hub-tab="leaderboard"]')?.click());
    await page.waitForTimeout(200);
    const sawCloud = await probeInput('#hub-cloud-code-in', 'cloud transfer code');
    if (!sawCloud) fail(where, '#hub-cloud-code-in not visible on Hub Leaderboard tab.');

    // 3. Store Redeem input (#redeem-input) when enabled by channel policy
    await page.evaluate(() => document.querySelector('[data-hub-tab="store"], [data-hub-tab="wardrobe"]')?.click());
    await page.waitForTimeout(200);
    const sawRedeem = await probeInput('#redeem-input', 'redeem code');
    if (!sawRedeem) notes.push(`${where}: #redeem-input hidden by desktop buyout channel policy`);
  } finally {
    await ctx.close();
  }
}

async function screensOverflowAndControlsChecks(browser, vp) {
  const where = `${vp.id}/screens`;
  const { ctx, page } = await boot(browser, vp);
  try {
    await enterHub(page);
    // 1. Hub primary tabs (Expedition, Forge, Camp, Chronicle, Store/Wardrobe, BattlePass): 0 horizontal overflow
    const tabIds = await page.evaluate(() => [...document.querySelectorAll('[data-hub-tab]')].map((b) => b.getAttribute('data-hub-tab')).filter(Boolean));
    for (const tid of [...new Set(tabIds)]) {
      await page.evaluate((id) => document.querySelector(`[data-hub-tab="${id}"]`)?.click(), tid);
      await page.waitForTimeout(160);
      const ov = await page.evaluate(() => (document.documentElement.scrollWidth > innerWidth + 1 ? `${document.documentElement.scrollWidth} > ${innerWidth}` : null));
      if (ov) fail(where, `Hub tab "${tid}" overflows viewport horizontally (${ov}).`);
    }

    // 2. Settings tabs on Landscape 844x390 (>=28px tall & clickable) + HUD Scale 150% + 0 overflow
    if (await hasHook(page, 'openSettings')) {
      await page.evaluate(() => (window.__ABYSS_DEBUG__.qa?.openSettings ?? window.__ABYSS_DEBUG__.openSettings)('av'));
    } else {
      await page.evaluate(() => document.querySelector('#hub-settings-btn')?.click());
    }
    await page.waitForTimeout(200);
    const setCheck = await page.evaluate(() => {
      const tabs = document.querySelector('.settings-tabs');
      const r = tabs ? tabs.getBoundingClientRect() : null;
      return {
        ov: document.documentElement.scrollWidth > innerWidth + 1 ? `${document.documentElement.scrollWidth} > ${innerWidth}` : null,
        tabsH: r ? Math.round(r.height) : 0,
      };
    });
    if (setCheck.ov) fail(where, `Settings modal overflows viewport horizontally (${setCheck.ov}).`);
    if (vp.id === 'landscape') {
      if (setCheck.tabsH < 28) fail(where, `Landscape .settings-tabs squashed to ${setCheck.tabsH}px tall (min 28px).`);
      await page.click('[data-settings-tab="a11y"]');
      await page.waitForTimeout(150);
      const a11yActive = await page.evaluate(() => {
        const b = document.querySelector('[data-settings-tab="a11y"]');
        return Boolean(b && (b.classList.contains('active') || b.getAttribute('aria-selected') === 'true'));
      });
      if (!a11yActive) fail(where, 'clicking [data-settings-tab="a11y"] on landscape 844x390 did not activate tab.');
    }
    if (await hasHook(page, 'setAccessibility')) {
      await page.evaluate(() => (window.__ABYSS_DEBUG__.qa?.setAccessibility ?? window.__ABYSS_DEBUG__.setAccessibility)({ hudScale: 1.5 }));
      await page.waitForTimeout(120);
      const scaleCheck = await page.evaluate(() => ({
        attr: document.documentElement.dataset.hudScale,
        cssVar: getComputedStyle(document.documentElement).getPropertyValue('--hud-scale').trim(),
      }));
      if (scaleCheck.attr !== '1.5' || scaleCheck.cssVar !== '1.5') {
        fail(where, `HUD Scale 150% did not apply cleanly (data-hud-scale="${scaleCheck.attr}", --hud-scale="${scaleCheck.cssVar}").`);
      }
      await page.evaluate(() => (window.__ABYSS_DEBUG__.qa?.setAccessibility ?? window.__ABYSS_DEBUG__.setAccessibility)({ hudScale: 1 }));
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(160);

    // 3. Star Map: 0 overflow & .map-graph-area height >= 180px (especially Portrait 390x844!)
    if (!(await hasHook(page, 'openStarMap'))) {
      fail(where, 'window.__ABYSS_DEBUG__.qa.openStarMap() is missing (needs ?qa=1).');
      return;
    }
    await page.evaluate(() => (window.__ABYSS_DEBUG__.qa?.openStarMap ?? window.__ABYSS_DEBUG__.openStarMap)());
    await page.waitForFunction(() => window.__ABYSS_DEBUG__?.scene === 'map', null, { timeout: 10000 });
    await page.waitForTimeout(250);
    const mapCheck = await page.evaluate(() => {
      const area = document.querySelector('.map-graph-area');
      const r = area ? area.getBoundingClientRect() : null;
      return {
        ov: document.documentElement.scrollWidth > innerWidth + 1 ? `${document.documentElement.scrollWidth} > ${innerWidth}` : null,
        graphH: r ? Math.round(r.height) : 0,
      };
    });
    if (mapCheck.ov) fail(where, `Star Map overflows viewport horizontally (${mapCheck.ov}).`);
    if (mapCheck.graphH < 180) fail(where, `Star Map .map-graph-area collapsed to ${mapCheck.graphH}px tall (min 180px).`);
    await shot(page, `${vp.id}-starmap`);
  } finally {
    await ctx.close();
  }
}

async function modalKeyboardContractChecks(browser, vp) {
  const where = `${vp.id}/modal-kb`;
  const { ctx, page } = await boot(browser, vp);
  try {
    await enterCombat(page, 'campaign');
    // 1. Pause Abandon-Confirm 2-step Escape (1st Esc cancels confirm ONLY, 2nd Esc resumes game)
    await page.keyboard.press('Escape');
    await page.waitForTimeout(180);
    const pauseOpen = await page.evaluate(() => Boolean(document.querySelector('[data-modal="pause"]')));
    if (!pauseOpen) {
      fail(where, 'pressing Escape in combat did not open Pause modal.');
    } else {
      await page.click('#pause-abandon');
      await page.waitForTimeout(150);
      const confirmShown = await page.evaluate(() => {
        const b = document.querySelector('#pause-abandon-no');
        return Boolean(b && window.__hudGate.shown(b));
      });
      if (!confirmShown) fail(where, 'clicking #pause-abandon did not show #pause-abandon-no confirm dialog.');
      else {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(160);
        const afterFirstEsc = await page.evaluate(() => ({
          pauseOpen: Boolean(document.querySelector('[data-modal="pause"]')),
          confirmShown: Boolean(document.querySelector('#pause-abandon-no') && window.__hudGate.shown(document.querySelector('#pause-abandon-no'))),
        }));
        if (!afterFirstEsc.pauseOpen) fail(where, '1st Escape inside Pause Abandon-Confirm closed the entire Pause modal instead of canceling confirm first.');
        if (afterFirstEsc.confirmShown) fail(where, '1st Escape did not dismiss #pause-abandon-no confirm box.');
        await page.keyboard.press('Escape');
        await page.waitForTimeout(160);
        const afterSecondEsc = await page.evaluate(() => Boolean(document.querySelector('[data-modal="pause"]')));
        if (afterSecondEsc) fail(where, '2nd Escape did not close Pause modal and resume.');
      }
    }

    // 2. Boon Draft Digit1 picks Card 1 cleanly
    if (!(await hasHook(page, 'openBoonDraft'))) {
      fail(where, 'window.__ABYSS_DEBUG__.qa.openBoonDraft() is missing (needs ?qa=1).');
      return;
    }
    await page.evaluate(() => (window.__ABYSS_DEBUG__.qa?.openBoonDraft ?? window.__ABYSS_DEBUG__.openBoonDraft)());
    await page.waitForTimeout(600); // wait past anti-misclick unlock
    const cardsBefore = await page.evaluate(() => document.querySelectorAll('.boon-card').length);
    if (cardsBefore < 1) {
      fail(where, 'qa.openBoonDraft() did not mount .boon-card elements.');
    } else {
      await page.keyboard.press('Digit1');
      await page.waitForTimeout(250);
      const cardsAfter = await page.evaluate(() => document.querySelectorAll('.boon-card').length);
      if (cardsAfter > 0) fail(where, `pressing Digit1 did not pick Boon Card 1 (${cardsAfter} .boon-card still mounted).`);
    }
  } finally {
    await ctx.close();
  }
}

async function customKeybindHudReflectionChecks(page, vp) {
  const where = `${vp.id}/keybind-hud`;
  if (!(await hasHook(page, 'rebindAction')) || !(await hasHook(page, 'resetBindings'))) {
    fail(where, 'window.__ABYSS_DEBUG__.qa.rebindAction() or .resetBindings() is missing (needs ?qa=1).');
    return;
  }
  try {
    await page.evaluate(() => {
      const qa = window.__ABYSS_DEBUG__.qa ?? window.__ABYSS_DEBUG__;
      qa.rebindAction('skill1', 'KeyU');
      qa.rebindAction('potionHp', 'KeyH');
    });
    await page.waitForTimeout(150);
    const zh = await page.evaluate(() => ({
      s1: document.querySelector('[data-skill-key-label="1"]')?.textContent?.trim() ?? '',
      hp: document.querySelector('#hud-pot-hp-key')?.textContent?.trim() ?? '',
      hint: document.querySelector('#hud-kb-hint')?.textContent?.trim() ?? '',
    }));
    if (zh.s1 !== 'U') fail(where, `skill1 rebound to KeyU did not update [data-skill-key-label="1"] (got "${zh.s1}").`);
    if (zh.hp !== 'H') fail(where, `potionHp rebound to KeyH did not update #hud-pot-hp-key (got "${zh.hp}").`);
    if (!zh.hint.includes('U') || !zh.hint.includes('H')) {
      fail(where, `#hud-kb-hint (zh-CN) did not reflect rebound U & H: "${zh.hint}"`);
    }

    // Switch to en-US via Settings Language button and verify #hud-kb-hint reflects U & H with 0 CJK
    if (await hasHook(page, 'openSettings')) {
      await page.evaluate(() => (window.__ABYSS_DEBUG__.qa?.openSettings ?? window.__ABYSS_DEBUG__.openSettings)('av'));
      await page.waitForTimeout(160);
      await page.evaluate(() => {
        const enBtn = document.querySelector('[data-locale="en-US"], [data-set-locale="en-US"]') ||
          [...document.querySelectorAll('#modal-layer button')].find((b) => /\bEnglish\b/i.test(b.textContent || ''));
        enBtn?.click();
      });
      await page.waitForTimeout(160);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(160);
      const enHint = await page.evaluate(() => document.querySelector('#hud-kb-hint')?.textContent?.trim() ?? '');
      if (!enHint.includes('U') || !enHint.includes('H')) {
        fail(where, `#hud-kb-hint (en-US) did not reflect rebound U & H: "${enHint}"`);
      }
      if (/[\u4e00-\u9fff]/.test(enHint)) {
        fail(where, `#hud-kb-hint still contains Chinese characters in en-US mode: "${enHint}"`);
      }
      // Restore zh-CN
      await page.evaluate(() => (window.__ABYSS_DEBUG__.qa?.openSettings ?? window.__ABYSS_DEBUG__.openSettings)('av'));
      await page.waitForTimeout(120);
      await page.evaluate(() => {
        const zhBtn = document.querySelector('[data-locale="zh-CN"], [data-set-locale="zh-CN"]') ||
          [...document.querySelectorAll('#modal-layer button')].find((b) => /\u7b80\u4f53\u4e2d\u6587/.test(b.textContent || ''));
        zhBtn?.click();
      });
      await page.waitForTimeout(120);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(120);
    }
  } finally {
    await page.evaluate(() => (window.__ABYSS_DEBUG__?.qa?.resetBindings ?? window.__ABYSS_DEBUG__?.resetBindings)?.()).catch(() => {});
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
        await touchCustomizerChecks(page, vp);
        await pointerChecks(page, vp);
      } else {
        await mouseClickThroughChecks(page, vp);
        await customKeybindHudReflectionChecks(page, vp);
        await ultChecks(page, vp);
        await mutationBudget(page, vp);
      }
    } catch (err) {
      fail(vp.id, `scenario crashed: ${err.message}`);
      await shot(page, `${vp.id}-crash`);
    } finally {
      await ctx.close();
    }
    try {
      await screensOverflowAndControlsChecks(browser, vp);
    } catch (err) {
      fail(`${vp.id}/screens`, `scenario crashed: ${err.message}`);
    }
    if (!vp.touch) {
      try {
        await inputFocusHotkeyLeakChecks(browser, vp);
      } catch (err) {
        fail(`${vp.id}/input-focus-leak`, `scenario crashed: ${err.message}`);
      }
      try {
        await modalKeyboardContractChecks(browser, vp);
      } catch (err) {
        fail(`${vp.id}/modal-kb`, `scenario crashed: ${err.message}`);
      }
    }
    if (vp.touch) {
      try {
        await assaultChecks(browser, vp);
      } catch (err) {
        fail(`${vp.id}/assault`, `scenario crashed: ${err.message}`);
      }
      try {
        await bossRushChecks(browser, vp);
      } catch (err) {
        fail(`${vp.id}/boss-rush`, `scenario crashed: ${err.message}`);
      }
    }
    try {
      await trainingArenaChecks(browser, vp);
    } catch (err) {
      fail(`${vp.id}/training`, `scenario crashed: ${err.message}`);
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
console.log('[hud-gate] ALL PASS: playfield stays clear, Boss/Portrait top-HUD zero-collision, Touch Customizer >=44px, Training Arena 0% overlap, zero click-through/focus-leak, StarMap/Settings/Store 0 overflow, modal Esc/1-2-3 & custom keybind HUD verified');
