// Tests for the desktop app's main-process rules (no Electron needed).
// Run: node scripts/test-electron-policy.cjs
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const p = require('../electron/policy.cjs');

// Zoom: small windows keep 1:1 (the game letterboxes), big windows scale the UI up
assert.equal(p.zoomForSize(1280, 720), 1);
assert.equal(p.zoomForSize(1600, 900), 1);
assert.equal(p.zoomForSize(1920, 1080), 1.2);
assert.equal(p.zoomForSize(3840, 2160), 2.4);
assert.equal(p.zoomForSize(3440, 1440), 1.6, 'ultrawide: height decides');
assert.equal(p.zoomForSize(0, 0), 1);
assert.equal(p.zoomForSize(NaN, 900), 1);

// Only our bundle loads in the window; only https leaves to the system browser
assert.equal(p.isAppUrl('app://abyss/index.html'), true);
assert.equal(p.isAppUrl('app://evil/index.html'), false);
assert.equal(p.isAppUrl('https://fwpt.cn/ndnf/'), false);
assert.equal(p.isAppUrl('file:///index.html'), false);
assert.equal(p.isExternalAllowed('https://fwpt.cn/ndnf/'), true);
assert.equal(p.isExternalAllowed('http://fwpt.cn/'), false);
assert.equal(p.isExternalAllowed('file:///C:/Windows/System32/calc.exe'), false);
assert.equal(p.isExternalAllowed('smb://host/share'), false);

// Storage keys become file names
assert.equal(p.storageFileName('abyss_covenant_v1'), 'abyss_covenant_v1.json');
assert.equal(p.storageFileName('abyss_covenant_v1:backup'), 'abyss_covenant_v1__backup.json');
for (const bad of ['', '.', '..', '../x', 'a/b', 'a\\b', 'x'.repeat(81), 'C:', 12, null]) {
  if (bad === 'C:') {
    assert.equal(p.isValidStorageKey(bad), true, 'colon is mapped to __, so C: is a harmless file name');
    assert.equal(p.storageFileName(bad), 'C__.json');
    continue;
  }
  assert.equal(p.isValidStorageKey(bad), false, `rejects ${String(bad)}`);
  assert.throws(() => p.storageFileName(bad));
}

// app:// requests stay inside dist/
const root = path.resolve('/srv/dist');
assert.equal(p.resolveAppPath(root, 'app://abyss/', path), path.join(root, 'index.html'));
assert.equal(p.resolveAppPath(root, 'app://abyss/assets/a.js', path), path.join(root, 'assets/a.js'));
assert.equal(p.resolveAppPath(root, 'app://abyss/assets/a%20b.png', path), path.join(root, 'assets/a b.png'));
assert.equal(p.resolveAppPath(root, 'app://abyss/../secret', path), path.join(root, 'secret'), 'URL parsing already folds ..');
const inside = (r) => r === null || r.startsWith(root + path.sep);
for (const tricky of [
  'app://abyss/%2e%2e/%2e%2e/etc/passwd',
  'app://abyss/..%2f..%2fetc/passwd',
  'app://abyss/%2E%2E%5C%2E%2E%5Cwindows',
  'app://abyss/assets/..%2f..%2f..%2fetc',
]) {
  assert.ok(inside(p.resolveAppPath(root, tricky, path)), `stays inside dist: ${tricky}`);
}
assert.equal(p.resolveAppPath(root, 'app://abyss/%E0%A4%A', path), null, 'bad escapes');
assert.equal(p.resolveAppPath(root, 'app://other/index.html', path), null);

// Window state
assert.deepEqual(p.sanitizeWindowState(null), { width: 1280, height: 720, fullscreen: false, maximized: false });
const s = p.sanitizeWindowState({ width: 200, height: 99999, x: '10', y: 20, fullscreen: 'yes', maximized: true });
assert.equal(s.width, p.MIN_W);
assert.equal(s.height, 4320);
assert.equal(s.x, 10);
assert.equal(s.fullscreen, false);
assert.equal(s.maximized, true);

// CSP keeps the page from loading code from elsewhere
assert.match(p.CSP, /default-src 'self'/);
assert.match(p.CSP, /object-src 'none'/);
assert.doesNotMatch(p.CSP, /script-src[^;]*https:/);

console.log('electron policy tests passed');
