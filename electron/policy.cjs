'use strict';
/**
 * Pure helpers for the Electron main process, kept apart so `npm test` can check them
 * without starting Electron.
 */

const SCHEME = 'app';
const HOST = 'abyss';
const ORIGIN = `${SCHEME}://${HOST}`;

/** Logical size the UI was designed for; bigger windows zoom in instead of leaving it small. */
const DESIGN_W = 1600;
const DESIGN_H = 900;
const MIN_W = 960;
const MIN_H = 540;

function zoomForSize(width, height) {
  if (!(width > 0) || !(height > 0)) return 1;
  const z = Math.min(width / DESIGN_W, height / DESIGN_H);
  if (z <= 1) return 1;
  return Math.round(Math.min(z, 4) * 100) / 100;
}

/** Only our own bundle may load in the window. */
function isAppUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === `${SCHEME}:` && u.host === HOST;
  } catch {
    return false;
  }
}

/** Links the player opens (store page…) go to the system browser, https only. */
function isExternalAllowed(url) {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

const KEY_RE = /^[A-Za-z0-9_.:-]{1,80}$/;

/** Storage keys become file names, so only a safe character set is accepted. */
function isValidStorageKey(key) {
  return typeof key === 'string' && KEY_RE.test(key) && key !== '.' && key !== '..';
}

function storageFileName(key) {
  if (!isValidStorageKey(key)) throw new Error('invalid storage key');
  return `${key.replace(/:/g, '__')}.json`;
}

/**
 * Resolves an app:// request to a file inside `root`, or null when it would escape it.
 * `/` maps to index.html.
 */
function resolveAppPath(root, requestUrl, pathModule) {
  let u;
  try {
    u = new URL(requestUrl);
  } catch {
    return null;
  }
  if (u.host !== HOST) return null;
  let rel;
  try {
    rel = decodeURIComponent(u.pathname);
  } catch {
    return null;
  }
  if (rel === '/' || rel === '') rel = '/index.html';
  const full = pathModule.resolve(root, `.${rel}`);
  const rootWithSep = root.endsWith(pathModule.sep) ? root : root + pathModule.sep;
  if (full !== root && !full.startsWith(rootWithSep)) return null;
  return full;
}

/** Restores a saved window size, clamped to sane values. */
function sanitizeWindowState(raw) {
  const out = { width: 1280, height: 720, fullscreen: false, maximized: false };
  if (!raw || typeof raw !== 'object') return out;
  const w = Number(raw.width);
  const h = Number(raw.height);
  if (Number.isFinite(w) && Number.isFinite(h)) {
    out.width = Math.round(Math.min(Math.max(w, MIN_W), 7680));
    out.height = Math.round(Math.min(Math.max(h, MIN_H), 4320));
  }
  if (Number.isFinite(Number(raw.x)) && Number.isFinite(Number(raw.y))) {
    out.x = Math.round(Number(raw.x));
    out.y = Math.round(Number(raw.y));
  }
  out.fullscreen = raw.fullscreen === true;
  out.maximized = raw.maximized === true;
  return out;
}

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  // https: only for the optional online redeem / payment APIs configured in .env
  "connect-src 'self' https:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-src 'none'",
].join('; ');

module.exports = {
  SCHEME,
  HOST,
  ORIGIN,
  DESIGN_W,
  DESIGN_H,
  MIN_W,
  MIN_H,
  CSP,
  zoomForSize,
  isAppUrl,
  isExternalAllowed,
  isValidStorageKey,
  storageFileName,
  resolveAppPath,
  sanitizeWindowState,
};
