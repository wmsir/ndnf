'use strict';
/**
 * Desktop shell for 深渊契约 (Windows / macOS / Linux / Steam / Steam Deck).
 *
 * Serves the built game (`dist/`) from a private `app://abyss/` origin so fetch(), WebCrypto and
 * localStorage behave exactly as on https, with no network access needed. Saves are mirrored to
 * JSON files under the user-data folder (see src/platform/durable-storage.ts) with retry-safe
 * atomic writes, `.bak` rolling backups, and graceful flush on window close.
 */
const { app, BrowserWindow, Menu, ipcMain, net, protocol, screen, session, shell } = require('electron');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const policy = require('./policy.cjs');
const { createSteamBridge } = require('./steam.cjs');

const DIST_DIR = path.join(__dirname, '..', 'dist');
const PROJECT_ROOT = path.join(__dirname, '..');
const SMOKE = process.env.ABYSS_SMOKE || '';
const allowDevTools = !app.isPackaged || process.env.ABYSS_DEVTOOLS === '1';

protocol.registerSchemesAsPrivileged([
  {
    scheme: policy.SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

// Fixed folder name so saves stay put across versions, between dev and packaged builds, and
// map cleanly to Steam Auto-Cloud root overrides:
// Windows %APPDATA%\AbyssCovenant\saves, macOS ~/Library/Application Support/AbyssCovenant/saves,
// Linux / SteamOS ~/.config/AbyssCovenant/saves.
app.setPath('userData', process.env.ABYSS_USER_DATA || path.join(app.getPath('appData'), 'AbyssCovenant'));

if (!SMOKE && !app.requestSingleInstanceLock()) {
  app.quit();
}

const steam = createSteamBridge({ appDataDir: app.getPath('userData'), projectRoot: PROJECT_ROOT });

/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {'windowed' | 'borderless' | 'fullscreen'} */
let currentWindowMode = 'windowed';
/** @type {(() => void) | null} */
let pendingCloseResolve = null;

function userFile(...parts) {
  return path.join(app.getPath('userData'), ...parts);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Window size & display-mode memory
// ---------------------------------------------------------------------------

function loadWindowState() {
  const file = userFile('window-state.json');
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const sanitized = policy.sanitizeWindowState(raw);
    const windowMode = policy.normalizeWindowMode(raw && raw.windowMode, sanitized.fullscreen);
    return { ...sanitized, windowMode, hadSavedFile: true };
  } catch {
    const base = policy.sanitizeWindowState(null);
    if (steam.isSteamDeck) {
      return {
        ...base,
        width: policy.DEFAULT_STEAM_DECK_W,
        height: policy.DEFAULT_STEAM_DECK_H,
        fullscreen: true,
        windowMode: 'fullscreen',
        hadSavedFile: false,
      };
    }
    return { ...base, windowMode: 'windowed', hadSavedFile: false };
  }
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  const fullscreen = win.isFullScreen() || (process.platform === 'darwin' && win.isSimpleFullScreen());
  const maximized = win.isMaximized();
  const b = fullscreen || maximized ? win.getNormalBounds() : win.getBounds();
  const state = {
    width: b.width,
    height: b.height,
    x: b.x,
    y: b.y,
    fullscreen,
    maximized,
    windowMode: currentWindowMode,
  };
  try {
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(userFile('window-state.json'), JSON.stringify(state));
  } catch {
    /* not important */
  }
}

function isOnSomeDisplay(x, y, width, height) {
  return screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return x + width > a.x + 40 && x < a.x + a.width - 40 && y >= a.y - 10 && y < a.y + a.height - 40;
  });
}

function applyWindowMode(win, mode) {
  if (!win || win.isDestroyed()) return currentWindowMode;
  const next = policy.normalizeWindowMode(mode);
  currentWindowMode = next;
  if (next === 'windowed') {
    if (process.platform === 'darwin' && win.isSimpleFullScreen()) win.setSimpleFullScreen(false);
    if (win.isFullScreen()) win.setFullScreen(false);
  } else if (next === 'borderless') {
    if (process.platform === 'darwin') {
      if (win.isFullScreen()) win.setFullScreen(false);
      win.setSimpleFullScreen(true);
    } else {
      // On Windows/Linux, Chromium fullscreen is natively borderless & Steam Overlay friendly.
      win.setFullScreen(true);
    }
  } else {
    if (process.platform === 'darwin' && win.isSimpleFullScreen()) win.setSimpleFullScreen(false);
    win.setFullScreen(true);
  }
  win.webContents.send('abyss:window-mode-changed', currentWindowMode);
  setTimeout(() => applyZoom(win), 60);
  return currentWindowMode;
}

// ---------------------------------------------------------------------------
// Save mirror (retry-safe atomic JSON files + rolling .bak in userData/saves)
// ---------------------------------------------------------------------------

const savesDir = () => userFile('saves');

function looksLikeValidJson(text) {
  if (typeof text !== 'string' || !text.trim()) return false;
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

async function storageGet(key) {
  const file = path.join(savesDir(), policy.storageFileName(key));
  const bak = path.join(savesDir(), policy.backupFileName(key));
  try {
    const primary = await fsp.readFile(file, 'utf8');
    if (looksLikeValidJson(primary)) return primary;
  } catch (err) {
    if (!err || err.code !== 'ENOENT') {
      /* fall through to backup check */
    }
  }
  try {
    const backup = await fsp.readFile(bak, 'utf8');
    if (looksLikeValidJson(backup)) return backup;
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
  }
  return null;
}

async function renameWithRetry(src, dest) {
  const delays = [25, 60, 120, 250];
  for (let attempt = 0; ; attempt += 1) {
    try {
      await fsp.rename(src, dest);
      return;
    } catch (err) {
      if (!policy.isRetryableFsError(err) || attempt >= delays.length) throw err;
      await sleep(delays[attempt]);
    }
  }
}

async function storageSet(key, value) {
  if (typeof value !== 'string' || value.length > 8 * 1024 * 1024) throw new Error('invalid value');
  await fsp.mkdir(savesDir(), { recursive: true });
  const file = path.join(savesDir(), policy.storageFileName(key));
  const bak = path.join(savesDir(), policy.backupFileName(key));
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;

  // Preserve the previous committed file as a rolling .bak copy before replacing it.
  try {
    await fsp.copyFile(file, bak);
  } catch {
    /* first write or source missing */
  }

  const fh = await fsp.open(tmp, 'w');
  try {
    await fh.writeFile(value, 'utf8');
    await fh.sync();
  } finally {
    await fh.close();
  }
  try {
    await renameWithRetry(tmp, file);
  } catch (err) {
    await fsp.rm(tmp, { force: true }).catch(() => undefined);
    throw err;
  }
}

async function storageRemove(key) {
  const file = path.join(savesDir(), policy.storageFileName(key));
  const bak = path.join(savesDir(), policy.backupFileName(key));
  await Promise.all([
    fsp.rm(file, { force: true }),
    fsp.rm(bak, { force: true }),
  ]);
}

async function storageList() {
  try {
    const entries = await fsp.readdir(savesDir());
    return entries
      .filter((name) => name.endsWith('.json'))
      .map((name) => name.slice(0, -'.json'.length).replace(/__/g, ':'));
  } catch (err) {
    if (err && err.code === 'ENOENT') return [];
    throw err;
  }
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------

function fromMainWindow(event) {
  return mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents;
}

function registerIpc() {
  ipcMain.handle('abyss:is-fullscreen', (event) => {
    if (!fromMainWindow(event)) return false;
    return mainWindow.isFullScreen() || (process.platform === 'darwin' && mainWindow.isSimpleFullScreen());
  });
  ipcMain.handle('abyss:set-fullscreen', (event, on) => {
    if (!fromMainWindow(event)) return false;
    applyWindowMode(mainWindow, Boolean(on) ? 'fullscreen' : 'windowed');
    return Boolean(on);
  });
  ipcMain.handle('abyss:get-window-mode', (event) => (fromMainWindow(event) ? currentWindowMode : 'windowed'));
  ipcMain.handle('abyss:set-window-mode', (event, mode) => {
    if (!fromMainWindow(event)) return currentWindowMode;
    return applyWindowMode(mainWindow, mode);
  });
  ipcMain.handle('abyss:open-saves-folder', async (event) => {
    if (!fromMainWindow(event)) return false;
    await fsp.mkdir(savesDir(), { recursive: true });
    const errMsg = await shell.openPath(savesDir());
    return errMsg === '';
  });
  ipcMain.handle('abyss:open-external', async (event, url) => {
    if (!fromMainWindow(event) || !policy.isExternalAllowed(url)) return false;
    await shell.openExternal(url);
    return true;
  });
  ipcMain.on('abyss:quit', (event) => {
    if (fromMainWindow(event)) app.quit();
  });
  ipcMain.on('abyss:flush-done', (event) => {
    if (!fromMainWindow(event)) return;
    if (pendingCloseResolve) {
      const done = pendingCloseResolve;
      pendingCloseResolve = null;
      done();
    }
  });
  ipcMain.handle('abyss:storage-get', (event, key) => {
    if (!fromMainWindow(event)) throw new Error('denied');
    return storageGet(key);
  });
  ipcMain.handle('abyss:storage-set', (event, key, value) => {
    if (!fromMainWindow(event)) throw new Error('denied');
    return storageSet(key, value);
  });
  ipcMain.handle('abyss:storage-remove', (event, key) => {
    if (!fromMainWindow(event)) throw new Error('denied');
    return storageRemove(key);
  });
  ipcMain.handle('abyss:storage-list', (event) => {
    if (!fromMainWindow(event)) throw new Error('denied');
    return storageList();
  });

  // Steamworks IPC (returns safe offline/stub responses outside Steam)
  ipcMain.handle('abyss:steam-info', (event) => {
    if (!fromMainWindow(event)) throw new Error('denied');
    return steam.getInfo();
  });
  ipcMain.handle('abyss:steam-achievement', (event, id) => {
    if (!fromMainWindow(event)) throw new Error('denied');
    return steam.unlockAchievement(id);
  });
  ipcMain.handle('abyss:steam-presence', (event, key, value) => {
    if (!fromMainWindow(event)) throw new Error('denied');
    return steam.setRichPresence(key, value);
  });
  ipcMain.handle('abyss:steam-clear-presence', (event) => {
    if (!fromMainWindow(event)) throw new Error('denied');
    steam.clearRichPresence();
    return true;
  });
  ipcMain.handle('abyss:steam-dlc', (event, dlcAppId) => {
    if (!fromMainWindow(event)) throw new Error('denied');
    return steam.isDlcInstalled(dlcAppId);
  });
  ipcMain.handle('abyss:steam-overlay', (event, dialog) => {
    if (!fromMainWindow(event)) throw new Error('denied');
    return steam.activateOverlay(dialog);
  });
}

// ---------------------------------------------------------------------------
// app:// protocol
// ---------------------------------------------------------------------------

function registerAppProtocol() {
  protocol.handle(policy.SCHEME, async (request) => {
    const file = policy.resolveAppPath(DIST_DIR, request.url, path);
    if (!file) return new Response('Not found', { status: 404 });
    try {
      const res = await net.fetch(pathToFileURL(file).toString());
      const headers = new Headers(res.headers);
      if (file.endsWith('.html')) headers.set('Content-Security-Policy', policy.CSP);
      return new Response(res.body, { status: res.status, headers });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------

function applyZoom(win) {
  if (!win || win.isDestroyed()) return;
  const [w, h] = win.getContentSize();
  win.webContents.setZoomFactor(policy.zoomForSize(w, h));
}

function createWindow() {
  const state = loadWindowState();
  currentWindowMode = state.windowMode;
  const placed = state.x !== undefined && isOnSomeDisplay(state.x, state.y, state.width, state.height);

  const win = new BrowserWindow({
    title: `深渊契约：破晓回响 v${app.getVersion()}`,
    width: state.width,
    height: state.height,
    ...(placed ? { x: state.x, y: state.y } : {}),
    minWidth: policy.MIN_W,
    minHeight: policy.MIN_H,
    useContentSize: true,
    backgroundColor: '#09080e',
    show: false,
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      devTools: allowDevTools,
      additionalArguments: [
        `--abyss-version=${app.getVersion()}`,
        `--abyss-steam=${steam.isSteam ? '1' : '0'}`,
        `--abyss-steam-deck=${steam.isSteamDeck ? '1' : '0'}`,
      ],
    },
  });
  mainWindow = win;

  win.once('ready-to-show', () => {
    if (state.maximized && currentWindowMode === 'windowed') win.maximize();
    if (currentWindowMode !== 'windowed') applyWindowMode(win, currentWindowMode);
    win.show();
    applyZoom(win);
  });

  win.on('resize', () => applyZoom(win));
  win.on('enter-full-screen', () => {
    if (currentWindowMode === 'windowed') currentWindowMode = 'fullscreen';
    win.webContents.send('abyss:fullscreen-changed', true);
    win.webContents.send('abyss:window-mode-changed', currentWindowMode);
    setTimeout(() => applyZoom(win), 50);
  });
  win.on('leave-full-screen', () => {
    currentWindowMode = 'windowed';
    win.webContents.send('abyss:fullscreen-changed', false);
    win.webContents.send('abyss:window-mode-changed', currentWindowMode);
    setTimeout(() => applyZoom(win), 50);
  });

  let closeFlushComplete = false;
  win.on('close', (event) => {
    saveWindowState(win);
    if (closeFlushComplete || SMOKE || win.isDestroyed()) return;
    // Give the renderer up to 1.5s to flush queued MirroredStorage writes before tearing down.
    event.preventDefault();
    closeFlushComplete = true;
    const waitFlush = new Promise((resolve) => {
      pendingCloseResolve = resolve;
      setTimeout(() => {
        if (pendingCloseResolve === resolve) {
          pendingCloseResolve = null;
          resolve();
        }
      }, 1500);
    });
    try {
      win.webContents.send('abyss:before-close');
    } catch {
      if (pendingCloseResolve) {
        const done = pendingCloseResolve;
        pendingCloseResolve = null;
        done();
      }
    }
    void waitFlush.then(() => {
      if (!win.isDestroyed()) win.close();
    });
  });

  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  const wc = win.webContents;
  wc.setVisualZoomLevelLimits(1, 1).catch(() => undefined);
  wc.on('did-finish-load', () => applyZoom(win));
  // Keep the game in its own origin; anything else goes to the system browser (https only).
  wc.on('will-navigate', (event, url) => {
    if (policy.isAppUrl(url)) return;
    event.preventDefault();
    if (policy.isExternalAllowed(url)) void shell.openExternal(url);
  });
  wc.setWindowOpenHandler(({ url }) => {
    if (policy.isExternalAllowed(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  // Block browser zoom shortcuts; the window size decides the zoom.
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const mod = input.control || input.meta;
    if (mod && ['+', '-', '=', '0'].includes(input.key)) event.preventDefault();
    if (!allowDevTools && (input.key === 'F12' || (mod && input.shift && input.key.toLowerCase() === 'i'))) {
      event.preventDefault();
    }
  });
  wc.on('render-process-gone', (_event, details) => {
    if (details.reason !== 'clean-exit' && !win.isDestroyed()) wc.reload();
  });

  const smokeReady = SMOKE ? require('./smoke.cjs').attach(win, { outDir: SMOKE, userData: app.getPath('userData') }) : null;
  const query = SMOKE && process.env.ABYSS_SMOKE_MODE === 'mobile' ? '?touch=1' : '';
  void Promise.resolve(smokeReady).then(() => win.loadURL(`${policy.ORIGIN}/index.html${query}`));
  return win;
}

function buildMenu() {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null);
    return;
  }
  // macOS expects an app menu (Cmd+Q, Cmd+H) and Edit (paste a redeem / save code).
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      {
        label: '编辑',
        submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }],
      },
      { label: '窗口', submenu: [{ role: 'togglefullscreen', label: '切换全屏' }, { role: 'minimize' }, { role: 'close' }] },
    ]),
  );
}

app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
});

app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (event) => event.preventDefault());
});

// Offline game: no background downloads (component updates, spellcheck dictionaries).
app.commandLine.appendSwitch('disable-component-update');
// Improves Steam Overlay hook reliability when launched under Steam.
if (steam.isSteam) {
  app.commandLine.appendSwitch('in-process-gpu');
}

app.whenReady().then(() => {
  session.defaultSession.setSpellCheckerEnabled(false);
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  registerAppProtocol();
  registerIpc();
  buildMenu();
  createWindow();
  const steamTick = steam.getInfo().available ? setInterval(() => steam.runCallbacks(), 100) : null;
  app.once('will-quit', () => {
    if (steamTick) clearInterval(steamTick);
    steam.clearRichPresence();
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  app.quit();
});
