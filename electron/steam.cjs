'use strict';
/**
 * Optional Steamworks integration bridge for the Electron main process.
 *
 * Design goals:
 * - Zero hard dependency: the desktop build runs identically without `steamworks.js` or Steam.
 * - Automatic Steam / Steam Deck / Big Picture detection via standard Valve env vars and SteamOS.
 * - Safe fallback stub when running outside Steam so renderer code can always call the same IPC.
 * - Steam Store compliance flag (`shouldSuppressExternalStore`) so Steam builds never link out
 *   to external digital-goods checkouts.
 */
const fs = require('node:fs');
const path = require('node:path');

const STEAM_ACHIEVEMENT_PREFIX = 'ACH_';

/**
 * Pure Steam environment probe (tested headless by `scripts/test-electron-policy.cjs`).
 * @param {Record<string, string | undefined>} env
 * @param {string} [osRelease]
 */
function detectSteamEnv(env = process.env, osRelease = '') {
  const rawAppId = (env.SteamAppId || env.STEAM_APP_ID || env.ABYSS_STEAM_APP_ID || '').trim();
  const appId = /^\d+$/.test(rawAppId) ? Number(rawAppId) : 0;
  const isSteamOS = /(?:^|\n)ID=steamos\b/i.test(osRelease || '');
  const isSteamDeck =
    env.SteamDeck === '1' ||
    env.STEAM_DECK === '1' ||
    env.ABYSS_STEAM_DECK === '1' ||
    (isSteamOS && env.SteamGamepadUI === '1');
  const isBigPicture =
    env.SteamTenfoot === '1' ||
    env.SteamGamepadUI === '1' ||
    isSteamDeck;
  const isSteamBuild =
    appId > 0 ||
    env.ABYSS_STEAM_BUILD === '1' ||
    Boolean(env.SteamUser) ||
    isSteamDeck;

  return {
    isSteamBuild,
    appId,
    isSteamDeck,
    isBigPicture,
    isSteamOS,
  };
}

/**
 * Maps internal achievement ids (`ach_first_blood`) to Steamworks API names (`ACH_FIRST_BLOOD`).
 * @param {string} id
 */
function toSteamAchievementId(id) {
  if (typeof id !== 'string') return '';
  const cleaned = id.trim().replace(/[^A-Za-z0-9_]/g, '_').toUpperCase();
  if (!cleaned) return '';
  return cleaned.startsWith(STEAM_ACHIEVEMENT_PREFIX) ? cleaned : `${STEAM_ACHIEVEMENT_PREFIX}${cleaned}`;
}

function readOsReleaseSafe() {
  if (process.platform !== 'linux') return '';
  try {
    return fs.readFileSync('/etc/os-release', 'utf8');
  } catch {
    return '';
  }
}

function readLocalSteamAppId(rootDir) {
  try {
    const p = path.join(rootDir, 'steam_appid.txt');
    const txt = fs.readFileSync(p, 'utf8').trim();
    return /^\d+$/.test(txt) ? Number(txt) : 0;
  } catch {
    return 0;
  }
}

/**
 * Creates the main-process Steamworks bridge.
 * @param {{ appDataDir: string; projectRoot?: string; env?: Record<string, string | undefined>; requireFn?: NodeRequire }} opts
 */
function createSteamBridge(opts) {
  const env = opts.env || process.env;
  const req = opts.requireFn || require;
  const probed = detectSteamEnv(env, readOsReleaseSafe());
  const fileAppId = probed.appId || (opts.projectRoot ? readLocalSteamAppId(opts.projectRoot) : 0);
  const effectiveAppId = probed.appId || fileAppId;
  const savesDir = path.join(opts.appDataDir, 'saves');

  /** @type {any} */
  let client = null;
  let sdkLoaded = false;
  let personaName = '';
  let steamId = '';
  let cloudEnabled = false;
  const unlockedCache = new Set();

  if (effectiveAppId > 0 || probed.isSteamBuild) {
    try {
      const steamworks = req('steamworks.js');
      if (steamworks && typeof steamworks.init === 'function') {
        client = effectiveAppId > 0 ? steamworks.init(effectiveAppId) : steamworks.init();
        sdkLoaded = Boolean(client);
        try {
          personaName = String(client.localplayer?.getName?.() || '');
          const rawId = client.localplayer?.getSteamId?.();
          steamId = rawId && rawId.steamId64 ? String(rawId.steamId64) : '';
        } catch {
          /* localplayer optional */
        }
        try {
          cloudEnabled = Boolean(
            client.cloud?.isEnabledForApp?.() && client.cloud?.isEnabledForAccount?.(),
          );
        } catch {
          cloudEnabled = false;
        }
      }
    } catch {
      // steamworks.js not installed or Steam client not running — degrade cleanly.
      client = null;
      sdkLoaded = false;
    }
  }

  const isSteam = probed.isSteamBuild || sdkLoaded;

  function getInfo() {
    return {
      available: sdkLoaded,
      isSteam,
      appId: effectiveAppId,
      steamId,
      personaName,
      isSteamDeck: probed.isSteamDeck,
      isBigPicture: probed.isBigPicture,
      cloudEnabled,
      savesDir,
      suppressExternalStore: isSteam,
    };
  }

  function unlockAchievement(id) {
    const apiName = toSteamAchievementId(id);
    if (!apiName) return { ok: false, synced: false, apiName: '' };
    if (unlockedCache.has(apiName)) return { ok: true, synced: sdkLoaded, apiName };
    if (!sdkLoaded || !client?.achievement?.activate) {
      unlockedCache.add(apiName);
      return { ok: true, synced: false, apiName };
    }
    try {
      const ok = Boolean(client.achievement.activate(apiName));
      if (ok) unlockedCache.add(apiName);
      return { ok, synced: ok, apiName };
    } catch {
      return { ok: false, synced: false, apiName };
    }
  }

  function setRichPresence(key, value) {
    if (!sdkLoaded || !client?.localplayer?.setRichPresence) return false;
    try {
      client.localplayer.setRichPresence(String(key).slice(0, 64), String(value).slice(0, 256));
      return true;
    } catch {
      return false;
    }
  }

  function clearRichPresence() {
    if (!sdkLoaded || !client?.localplayer?.clearRichPresence) return;
    try {
      client.localplayer.clearRichPresence();
    } catch {
      /* ignore */
    }
  }

  function isDlcInstalled(dlcAppId) {
    const id = Number(dlcAppId);
    if (!Number.isInteger(id) || id <= 0) return false;
    if (!sdkLoaded || !client?.apps?.isDlcInstalled) return false;
    try {
      return Boolean(client.apps.isDlcInstalled(id));
    } catch {
      return false;
    }
  }

  function activateOverlay(dialog = 'Friends') {
    if (!sdkLoaded || !client?.overlay?.activateDialog) return false;
    try {
      client.overlay.activateDialog(String(dialog));
      return true;
    } catch {
      return false;
    }
  }

  function runCallbacks() {
    if (!sdkLoaded || !client) return;
    try {
      if (typeof client.runCallbacks === 'function') client.runCallbacks();
    } catch {
      /* ignore */
    }
  }

  return {
    isSteam,
    isSteamDeck: probed.isSteamDeck,
    isBigPicture: probed.isBigPicture,
    getInfo,
    unlockAchievement,
    setRichPresence,
    clearRichPresence,
    isDlcInstalled,
    activateOverlay,
    runCallbacks,
    shouldSuppressExternalStore: () => isSteam,
  };
}

module.exports = {
  STEAM_ACHIEVEMENT_PREFIX,
  detectSteamEnv,
  toSteamAchievementId,
  createSteamBridge,
};
