'use strict';
/**
 * Runs before the game page in an isolated context. Exposes a small, fixed API as
 * `window.abyssDesktop` (typed in src/platform/runtime.ts). The page never gets Node.js.
 */
const { contextBridge, ipcRenderer } = require('electron');

function readArg(prefix) {
  const arg = (process.argv || []).find((a) => typeof a === 'string' && a.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : '';
}

const fullscreenListeners = new Set();
ipcRenderer.on('abyss:fullscreen-changed', (_event, on) => {
  for (const cb of fullscreenListeners) {
    try {
      cb(Boolean(on));
    } catch {
      /* listener errors stay in the page */
    }
  }
});

const windowModeListeners = new Set();
ipcRenderer.on('abyss:window-mode-changed', (_event, mode) => {
  for (const cb of windowModeListeners) {
    try {
      cb(String(mode));
    } catch {
      /* ignore */
    }
  }
});

const beforeCloseListeners = new Set();
ipcRenderer.on('abyss:before-close', () => {
  const tasks = [];
  for (const cb of beforeCloseListeners) {
    try {
      tasks.push(Promise.resolve(cb()));
    } catch {
      /* ignore */
    }
  }
  void Promise.allSettled(tasks).finally(() => {
    ipcRenderer.send('abyss:flush-done');
  });
});

contextBridge.exposeInMainWorld('abyssDesktop', {
  platform: process.platform,
  appVersion: readArg('--abyss-version='),
  isSteam: readArg('--abyss-steam=') === '1',
  isSteamDeck: readArg('--abyss-steam-deck=') === '1',
  isFullscreen: () => ipcRenderer.invoke('abyss:is-fullscreen'),
  setFullscreen: (on) => ipcRenderer.invoke('abyss:set-fullscreen', Boolean(on)),
  onFullscreenChange: (cb) => {
    if (typeof cb === 'function') fullscreenListeners.add(cb);
  },
  getWindowMode: () => ipcRenderer.invoke('abyss:get-window-mode'),
  setWindowMode: (mode) => ipcRenderer.invoke('abyss:set-window-mode', String(mode)),
  onWindowModeChange: (cb) => {
    if (typeof cb !== 'function') return () => {};
    windowModeListeners.add(cb);
    return () => windowModeListeners.delete(cb);
  },
  onBeforeClose: (cb) => {
    if (typeof cb !== 'function') return () => {};
    beforeCloseListeners.add(cb);
    return () => beforeCloseListeners.delete(cb);
  },
  openSavesFolder: () => ipcRenderer.invoke('abyss:open-saves-folder'),
  openExternal: (url) => ipcRenderer.invoke('abyss:open-external', String(url)),
  quit: () => ipcRenderer.send('abyss:quit'),
  storage: {
    get: (key) => ipcRenderer.invoke('abyss:storage-get', String(key)),
    set: (key, value) => ipcRenderer.invoke('abyss:storage-set', String(key), String(value)),
    remove: (key) => ipcRenderer.invoke('abyss:storage-remove', String(key)),
    list: () => ipcRenderer.invoke('abyss:storage-list'),
  },
  steam: {
    getInfo: () => ipcRenderer.invoke('abyss:steam-info'),
    unlockAchievement: (id) => ipcRenderer.invoke('abyss:steam-achievement', String(id)),
    setRichPresence: (key, value) => ipcRenderer.invoke('abyss:steam-presence', String(key), String(value)),
    clearRichPresence: () => ipcRenderer.invoke('abyss:steam-clear-presence'),
    isDlcInstalled: (dlcAppId) => ipcRenderer.invoke('abyss:steam-dlc', Number(dlcAppId)),
    activateOverlay: (dialog) => ipcRenderer.invoke('abyss:steam-overlay', dialog ? String(dialog) : 'Friends'),
  },
});
