'use strict';
/**
 * Automated smoke test of the desktop app (`npm run smoke:desktop`). Only loaded when the
 * ABYSS_SMOKE env var is set to an output folder. Drives the real game through its own UI,
 * saves screenshots and writes report.json, then quits with exit code 0 (pass) or 1 (fail).
 *
 * ABYSS_SMOKE_MODE:
 *   desktop (default) — keyboard/mouse layout: title → camp → star map → combat → pause → fullscreen
 *   mobile            — phone-sized landscape window with touch emulation and the touch layout
 *   restore           — wipes the WebView's localStorage first and checks the save comes back
 *                       from the app's own save files
 */
const fs = require('node:fs');
const path = require('node:path');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function attach(win, { outDir, userData }) {
  const mode = process.env.ABYSS_SMOKE_MODE || 'desktop';
  const wc = win.webContents;
  const report = { mode, ok: false, steps: [], consoleErrors: [], failures: [] };
  fs.mkdirSync(outDir, { recursive: true });

  wc.on('console-message', (details) => {
    if (details.level === 'error') report.consoleErrors.push(String(details.message));
  });

  const js = (code) => wc.executeJavaScript(code, true);
  const step = (name, data = {}) => report.steps.push({ name, ...data });
  const fail = (msg) => report.failures.push(msg);
  const shot = async (name) => {
    const img = await wc.capturePage();
    fs.writeFileSync(path.join(outDir, `${mode}-${name}.png`), img.toPNG());
  };
  const waitFor = async (expr, ms = 15000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      try {
        if (await js(`Boolean(${expr})`)) return true;
      } catch {
        /* page not ready */
      }
      await sleep(150);
    }
    return false;
  };
  const scene = () => js('window.__ABYSS_DEBUG__ ? window.__ABYSS_DEBUG__.scene : null');
  const click = (selector) =>
    js(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
  const key = async (keyCode, holdMs = 80) => {
    wc.sendInputEvent({ type: 'keyDown', keyCode });
    await sleep(holdMs);
    wc.sendInputEvent({ type: 'keyUp', keyCode });
  };

  async function toCombat() {
    if (!(await click('#title-enter-hub-btn'))) fail('title: no "进入破晓营地" button');
    if (!(await waitFor('window.__ABYSS_DEBUG__.scene === "hub"'))) fail('hub did not open');
    await shot('2-hub');
    step('hub', { scene: await scene() });
    if (!(await click('#hub-start-run-btn'))) fail('hub: no start button');
    for (let i = 0; i < 30; i++) {
      await sleep(400);
      const s = await scene();
      if (s === 'combat') break;
      if (await click('[data-modal="boon-draft"] .boon-card')) continue;
      if (await click('[data-modal="event"] [data-event-option="leave"]')) continue;
      if (s === 'map') {
        await shot('3-map');
        await click('[data-node-id]:not([disabled])');
      }
    }
    const s = await scene();
    step('combat-entered', { scene: s });
    if (s !== 'combat') fail(`expected combat, got ${s}`);
    await sleep(1500);
  }

  async function runDesktop() {
    const cls = await js('document.documentElement.className');
    step('runtime', { classes: cls });
    if (!String(cls).includes('runtime-desktop')) fail('runtime-desktop class missing');
    await shot('1-title');
    await toCombat();
    const before = await js('JSON.stringify(window.__ABYSS_DEBUG__.snapshot && window.__ABYSS_DEBUG__.snapshot.player ? {x: window.__ABYSS_DEBUG__.snapshot.player.x} : null)');
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'D' });
    await sleep(700);
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'D' });
    await key('J');
    // Mouse: left button on the middle of the stage = attack
    const [w, h] = win.getContentSize();
    wc.sendInputEvent({ type: 'mouseDown', x: Math.round(w / 2), y: Math.round(h / 2), button: 'left', clickCount: 1 });
    await sleep(250);
    const attackHeld = await js('window.__ABYSS_DEBUG__.snapshot ? true : false');
    wc.sendInputEvent({ type: 'mouseUp', x: Math.round(w / 2), y: Math.round(h / 2), button: 'left', clickCount: 1 });
    const after = await js('JSON.stringify(window.__ABYSS_DEBUG__.snapshot && window.__ABYSS_DEBUG__.snapshot.player ? {x: window.__ABYSS_DEBUG__.snapshot.player.x} : null)');
    step('input', { before, after, attackHeld });
    await shot('4-combat');
    await key('Escape');
    await sleep(300);
    const paused = await js('Boolean(document.querySelector(\'[data-modal="pause"]\'))');
    step('esc-pause', { paused });
    if (!paused) fail('Esc did not open the pause menu');
    await shot('5-pause');
    await key('Escape');
    await sleep(300);
    const resumed = await js('!document.querySelector(\'[data-modal="pause"]\')');
    step('esc-resume', { resumed });
    if (!resumed) fail('Esc did not resume');

    // Fullscreen through the same path as F11
    await key('F11');
    await sleep(1200);
    const fsOn = win.isFullScreen();
    await shot('6-fullscreen');
    await key('F11');
    await sleep(1200);
    step('fullscreen', { on: fsOn, offAgain: !win.isFullScreen(), zoom: wc.getZoomFactor() });
    if (!fsOn) fail('F11 did not enter fullscreen');

    // The save must have reached the app's own save files.
    await sleep(800);
    const savesDir = path.join(userData, 'saves');
    const files = fs.existsSync(savesDir) ? fs.readdirSync(savesDir) : [];
    step('save-files', { files });
    if (!files.some((f) => f.startsWith('abyss_covenant_v1.json'))) fail('no mirrored save file in userData/saves');
  }

  async function runMobile() {
    const dbg = wc.debugger;
    dbg.attach('1.3');
    await dbg.sendCommand('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await dbg.sendCommand('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
    try {
      await dbg.sendCommand('Emulation.setSafeAreaInsetsOverride', { insets: { left: 44, right: 44, top: 0, bottom: 21 } });
      step('safe-area-emulated');
    } catch {
      step('safe-area-emulation-unavailable');
    }
    await wc.reload();
    await waitFor('window.__ABYSS_BOOTED__', 30000);
    await sleep(800);
    const touch = await js('document.querySelector(".stage-shell").className');
    step('shell', { classes: touch });
    if (!String(touch).includes('touch-active')) fail('touch layout not active');
    await shot('1-title');
    await toCombat();
    const deckVisible = await js('(() => { const d = document.getElementById("touch-deck"); return d && !d.classList.contains("ui-hidden"); })()');
    step('touch-deck', { visible: deckVisible });
    if (!deckVisible) fail('touch controls not shown in combat');
    const fit = await js('getComputedStyle(document.getElementById("game-canvas")).objectFit');
    step('canvas-fit', { objectFit: fit });
    await shot('4-combat');
  }

  async function runRestore() {
    const before = await js('window.__ABYSS_DEBUG__.save.stats.runsStarted');
    const local = await js('localStorage.getItem("abyss_covenant_v1") ? "present" : "missing"');
    step('restored', { runsStarted: before, localCopyAfterBoot: local });
    if (!(before >= 1)) fail('save was not restored from the app save files');
    await shot('1-title');
  }

  async function runSteamDeck() {
    const shellCls = await js('document.querySelector(".stage-shell").className');
    const steamInfo = await js('window.abyssDesktop && window.abyssDesktop.steam ? window.abyssDesktop.steam.getInfo() : null');
    const winMode = await js('window.abyssDesktop && window.abyssDesktop.getWindowMode ? window.abyssDesktop.getWindowMode() : null');
    step('steamdeck-env', { classes: shellCls, steamInfo, winMode });
    if (String(shellCls).includes('touch-active')) fail('Steam Deck 1280x800 must not activate phone touch layout');
    if (!steamInfo || typeof steamInfo.isSteamDeck !== 'boolean') fail('steam bridge getInfo missing');
    await shot('1-title');
    await toCombat();
    await shot('4-combat');
  }

  const ready = (async () => {
    if (mode === 'restore') {
      await win.webContents.session.clearStorageData({ storages: ['localstorage'] });
      step('cleared-localstorage');
    }
    if (mode === 'mobile') {
      // A 19.5:9 phone in landscape (the normal window minimum is larger)
      win.setMinimumSize(320, 240);
      win.setContentSize(844, 390);
    }
    if (mode === 'steamdeck') {
      win.setContentSize(1280, 800);
    }
  })();

  wc.once('did-finish-load', async () => {
    try {
      await ready;
      if (!(await waitFor('window.__ABYSS_BOOTED__', 30000))) throw new Error('game did not boot');
      await sleep(600);
      if (mode === 'mobile') await runMobile();
      else if (mode === 'restore') await runRestore();
      else if (mode === 'steamdeck') await runSteamDeck();
      else await runDesktop();
    } catch (err) {
      fail(String(err && err.stack ? err.stack : err));
    }
    report.ok = report.failures.length === 0 && report.consoleErrors.length === 0;
    fs.writeFileSync(path.join(outDir, `${mode}-report.json`), JSON.stringify(report, null, 2));
    // eslint-disable-next-line no-console
    console.log(`[smoke:${mode}] ${report.ok ? 'PASS' : 'FAIL'} — ${report.failures.concat(report.consoleErrors).join(' | ')}`);
    setTimeout(() => require('electron').app.exit(report.ok ? 0 : 1), 200);
  });

  return ready;
}

module.exports = { attach };
