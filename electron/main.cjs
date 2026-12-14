'use strict';
/**
 * Desktop shell for 深渊契约 (Windows / macOS / Linux).
 *
 * Serves the built game (`dist/`) from a private `app://abyss/` origin so fetch(), WebCrypto and
 * localStorage behave exactly as on https, with no network access needed. Saves are mirrored to
 * JSON files under the user-data folder (see src/platform/durable-storage.ts).
 */
const { app, BrowserWindow, Menu, ipcMain, net, protocol, screen, session, shell } = require('electron');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const policy = require('./policy.cjs');

const DIST_DIR = path.join(__dirname, '..', 'dist');
const SMOKE = process.env.ABYSS_SMOKE || '';
const allowDevTools = !app.isPackaged || process.env.ABYSS_DEVTOOLS === '1';

protocol.registerSchemesAsPrivileged([
  {
    scheme: policy.SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
  },
]);

// Fixed folder name so saves stay put across versions and between dev and packaged builds:
// Windows %APPDATA%\AbyssCovenant, macOS ~/Library/Application Support/AbyssCovenant,
// Linux ~/.config/AbyssCovenant.
app.setPath('userData', process.env.ABYSS_USER_DATA || path.join(app.getPath('appData'), 'AbyssCovenant'));

if (!SMOKE && !app.requestSingleInstanceLock()) {
  app.quit();
}

/** @type {BrowserWindow | null} */
let mainWindow = null;

function userFile(...parts) {
  return path.join(app.getPath('userData'), ...parts);
}

// ---------------------------------------------------------------------------
// Window size memory
// ---------------------------------------------------------------------------

function loadWindowState() {
  try {
    return policy.sanitizeWindowState(JSON.parse(fs.readFileSync(userFile('window-state.json'), 'utf8')));
  } catch {
    return policy.sanitizeWindowState(null);
  }
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  const fullscreen = win.isFullScreen();
  const maximized = win.isMaximized();
  const b = fullscreen || maximized ? win.getNormalBounds() : win.getBounds();
  const state = { width: b.width, height: b.height, x: b.x, y: b.y, fullscreen, maximized };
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

// ---------------------------------------------------------------------------
// Save mirror (atomic JSON files in userData/saves)
// ---------------------------------------------------------------------------

const savesDir = () => userFile('saves');

async function storageGet(key) {
  const file = path.join(savesDir(), policy.storageFileName(key));
  try {
    return await fsp.readFile(file, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw err;
  }
}

async function storageSet(key, value) {
  if (typeof value !== 'string' || value.length > 8 * 1024 * 1024) throw new Error('invalid value');
  await fsp.mkdir(savesDir(), { recursive: true });
  const file = path.join(savesDir(), policy.storageFileName(key));
  const tmp = `${file}.${process.pid}.tmp`;
  const fh = await fsp.open(tmp, 'w');
  try {
    await fh.writeFile(value, 'utf8');
    await fh.sync();
  } finally {
    await fh.close();
  }
  await fsp.rename(tmp, file);
}

async function storageRemove(key) {
  const file = path.join(savesDir(), policy.storageFileName(key));
  await fsp.rm(file, { force: true });
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------

function fromMainWindow(event) {
  return mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents;
}

function registerIpc() {
  ipcMain.handle('abyss:is-fullscreen', (event) => fromMainWindow(event) && mainWindow.isFullScreen());
  ipcMain.handle('abyss:set-fullscreen', (event, on) => {
    if (!fromMainWindow(event)) return false;
    mainWindow.setFullScreen(Boolean(on));
    return Boolean(on);
  });
  ipcMain.handle('abyss:open-external', async (event, url) => {
    if (!fromMainWindow(event) || !policy.isExternalAllowed(url)) return false;
    await shell.openExternal(url);
    return true;
  });
  ipcMain.on('abyss:quit', (event) => {
    if (fromMainWindow(event)) app.quit();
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
  const placed = state.x !== undefined && isOnSomeDisplay(state.x, state.y, state.width, state.height);

  const win = new BrowserWindow({
    title: '深渊契约：破晓回响',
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
      additionalArguments: [`--abyss-version=${app.getVersion()}`],
    },
  });
  mainWindow = win;

  win.once('ready-to-show', () => {
    if (state.maximized) win.maximize();
    if (state.fullscreen) win.setFullScreen(true);
    win.show();
    applyZoom(win);
  });

  win.on('resize', () => applyZoom(win));
  win.on('enter-full-screen', () => {
    win.webContents.send('abyss:fullscreen-changed', true);
    setTimeout(() => applyZoom(win), 50);
  });
  win.on('leave-full-screen', () => {
    win.webContents.send('abyss:fullscreen-changed', false);
    setTimeout(() => applyZoom(win), 50);
  });
  win.on('close', () => saveWindowState(win));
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

app.whenReady().then(() => {
  session.defaultSession.setSpellCheckerEnabled(false);
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  registerAppProtocol();
  registerIpc();
  buildMenu();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  app.quit();
});
