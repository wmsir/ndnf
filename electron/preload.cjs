'use strict';
/**
 * Runs before the game page in an isolated context. Exposes a small, fixed API as
 * `window.abyssDesktop` (typed in src/platform/runtime.ts). The page never gets Node.js.
 */
const { contextBridge, ipcRenderer } = require('electron');

function versionArg() {
  const arg = (process.argv || []).find((a) => typeof a === 'string' && a.startsWith('--abyss-version='));
  return arg ? arg.slice('--abyss-version='.length) : '';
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

contextBridge.exposeInMainWorld('abyssDesktop', {
  platform: process.platform,
  appVersion: versionArg(),
  isFullscreen: () => ipcRenderer.invoke('abyss:is-fullscreen'),
  setFullscreen: (on) => ipcRenderer.invoke('abyss:set-fullscreen', Boolean(on)),
  onFullscreenChange: (cb) => {
    if (typeof cb === 'function') fullscreenListeners.add(cb);
  },
  openExternal: (url) => ipcRenderer.invoke('abyss:open-external', String(url)),
  quit: () => ipcRenderer.send('abyss:quit'),
  storage: {
    get: (key) => ipcRenderer.invoke('abyss:storage-get', String(key)),
    set: (key, value) => ipcRenderer.invoke('abyss:storage-set', String(key), String(value)),
    remove: (key) => ipcRenderer.invoke('abyss:storage-remove', String(key)),
  },
});
