// Palstar: the main process. It owns two windows:
//
//   hub      the normal app window: your plan, pals, breeding, map...
//   overlay  a see-through window over the game. It ignores the mouse until
//            you open Quick Search, so the game keeps your clicks.
//
// Hotkeys are global, so they work while Palworld has focus. Palworld has to
// run in "Borderless" (Fullscreen Windowed) for any overlay to show on top.

import { app, BrowserWindow, globalShortcut, ipcMain, protocol, net, screen, dialog, shell, Tray, Menu, nativeImage } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { createStore } from './store.js';
import { startLive } from './live.js';
import { findPalworld, fromGameFolder, installBridge, bridgeInstalled } from './mod.js';
import { findWorlds, saveRoot, readWorld } from '../save/world.js';
import { createGame } from '../core/game.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..', '..');
const DATA = path.join(ROOT, 'data');
const DEV = !app.isPackaged;
const SMOKE = process.env.PALSTAR_SMOKE; // test runs: open, screenshot, quit

if (process.env.PALSTAR_USERDATA) app.setPath('userData', process.env.PALSTAR_USERDATA);
if (!SMOKE && !app.requestSingleInstanceLock()) app.quit();

protocol.registerSchemesAsPrivileged([
  { scheme: 'palstar', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

let store, hub, overlay, tray, live, worker;
let world = null; // last loaded save
let liveState = { status: 'off' };
let searchOpen = false;

// ------------------------------------------------------------------ helpers
const send = (win, ch, ...a) => { if (win && !win.isDestroyed()) win.webContents.send(ch, ...a); };
const broadcast = (ch, ...a) => { send(hub, ch, ...a); send(overlay, ch, ...a); };

function serveFiles() {
  // palstar://app/<path> serves the app's own files (ui, core, data) only
  protocol.handle('palstar', (req) => {
    const url = new URL(req.url);
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    const file = path.normalize(path.join(ROOT, rel));
    const allowed = ['src', 'data', 'assets'].some((d) => file.startsWith(path.join(ROOT, d) + path.sep));
    if (!allowed || !rel) return new Response('not found', { status: 404 });
    if (rel === 'node_modules') return new Response('not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

// ------------------------------------------------------------------ windows
function createHub() {
  hub = new BrowserWindow({
    width: 1280, height: 820, minWidth: 980, minHeight: 640,
    title: 'Palstar',
    backgroundColor: '#0b0d17',
    icon: path.join(ROOT, 'assets', 'icon.png'),
    show: false,
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(here, 'preload.cjs'), contextIsolation: true, sandbox: true },
  });
  hub.loadURL('palstar://app/src/ui/hub/index.html');
  hub.once('ready-to-show', () => { if (!SMOKE || SMOKE === 'hub') hub.show(); });
  hub.on('close', (e) => {
    // closing the window keeps the overlay and hotkeys running in the tray
    if (!app.isQuitting && tray) { e.preventDefault(); hub.hide(); }
  });
}

function overlayBounds() {
  return screen.getPrimaryDisplay().bounds;
}

function createOverlay() {
  overlay = new BrowserWindow({
    ...overlayBounds(),
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: { preload: path.join(here, 'preload.cjs'), contextIsolation: true, sandbox: true, backgroundThrottling: false },
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlay.setIgnoreMouseEvents(true, { forward: true });
  overlay.loadURL('palstar://app/src/ui/overlay/index.html');
  overlay.once('ready-to-show', () => overlay.showInactive());
  screen.on('display-metrics-changed', () => overlay?.setBounds(overlayBounds()));
}

function openSearch() {
  if (!overlay) return;
  searchOpen = true;
  overlay.setIgnoreMouseEvents(false);
  overlay.setFocusable(true);
  overlay.showInactive();
  overlay.focus();
  send(overlay, 'search:open');
}

function closeSearch() {
  if (!overlay) return;
  searchOpen = false;
  overlay.setIgnoreMouseEvents(true, { forward: true });
  overlay.setFocusable(false);
  overlay.blur(); // Windows hands focus back to the game
}

function showHub(module, preset) {
  if (!hub) return;
  if (hub.isMinimized()) hub.restore();
  hub.show();
  hub.focus();
  if (module) send(hub, 'hub:goto', module, preset || null);
}

// ------------------------------------------------------------------ hotkeys
function registerHotkeys() {
  globalShortcut.unregisterAll();
  const hk = store.get().hotkeys;
  const failed = [];
  const reg = (accel, fn, name) => {
    if (!accel) return;
    try { if (!globalShortcut.register(accel, fn)) failed.push(name); } catch { failed.push(name); }
  };
  reg(hk.search, () => (searchOpen ? closeSearch() : openSearch()), 'search');
  reg(hk.minimap, () => send(overlay, 'widget:toggle', 'minimap'), 'minimap');
  reg(hk.nextUp, () => send(overlay, 'widget:toggle', 'nextUp'), 'nextUp');
  reg(hk.hub, () => (hub?.isVisible() && hub.isFocused() ? hub.hide() : showHub()), 'hub');
  return failed;
}

// ------------------------------------------------------------------ saves
let pending = new Map();
let nextId = 1;
function readInWorker(folder) {
  if (!worker) {
    try {
      worker = new Worker(new URL('./save-worker.js', import.meta.url), { workerData: { dataDir: DATA } });
      worker.on('message', ({ id, world: w, error }) => {
        const p = pending.get(id);
        pending.delete(id);
        if (p) (error ? p.reject(new Error(error)) : p.resolve(w));
      });
      worker.on('error', (e) => { for (const p of pending.values()) p.reject(e); pending.clear(); worker = null; });
    } catch {
      worker = null;
    }
  }
  if (!worker) return readHere(folder);
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, folder });
  }).catch(() => readHere(folder)); // a worker problem should not stop the read
}

let gameForSaves = null;
function readHere(folder) {
  gameForSaves ??= createGame({
    pals: JSON.parse(fs.readFileSync(path.join(DATA, 'pals.json'), 'utf8')),
    passives: [], breeding: { species: [], table: [], gendered: [] }, places: {}, bosses: [], meta: {},
  });
  return readWorld(folder, gameForSaves);
}

let watcher = null;
async function loadWorld(folder, { quiet = false } = {}) {
  if (!folder) return null;
  broadcast('world:loading', folder);
  try {
    world = await readInWorker(folder);
    store.set({ worldFolder: folder });
    broadcast('world:loaded', world);
    watchWorld(folder);
    return world;
  } catch (e) {
    if (!quiet) broadcast('world:error', e.message);
    throw e;
  }
}

function watchWorld(folder) {
  watcher?.close();
  watcher = null;
  if (!store.get().autoReload) return;
  let t = null;
  try {
    watcher = fs.watch(folder, (ev, name) => {
      if (!/^Level\.sav$/i.test(name || '')) return;
      clearTimeout(t);
      // the game writes the save in steps: wait for it to settle
      t = setTimeout(() => loadWorld(folder, { quiet: true }).catch(() => {}), 4000);
    });
  } catch { /* folder gone */ }
}

// ------------------------------------------------------------------ ipc
function ipc() {
  ipcMain.handle('settings:get', () => store.get());
  ipcMain.handle('settings:set', (_e, patch) => {
    const before = store.get().hotkeys;
    const s = store.set(patch);
    if (patch.hotkeys && JSON.stringify(before) !== JSON.stringify(s.hotkeys)) return { settings: s, failed: registerHotkeys() };
    if ('autoReload' in patch && s.worldFolder) watchWorld(s.worldFolder);
    return { settings: s, failed: [] };
  });
  ipcMain.handle('world:find', async () => ({ root: saveRoot(), worlds: await findWorlds() }));
  ipcMain.handle('world:load', (_e, folder) => loadWorld(folder));
  ipcMain.handle('world:get', () => world);
  ipcMain.handle('world:pick', async () => {
    const r = await dialog.showOpenDialog(hub, {
      title: 'Pick your world folder (it has Level.sav in it)',
      defaultPath: fs.existsSync(saveRoot()) ? saveRoot() : undefined,
      properties: ['openDirectory'],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    return loadWorld(r.filePaths[0]);
  });
  ipcMain.handle('live:get', () => liveState);
  ipcMain.handle('mod:status', () => {
    const s = store.get();
    const where = s.gameFolder ? fromGameFolder(s.gameFolder) : findPalworld();
    return { where, installed: bridgeInstalled(where) };
  });
  ipcMain.handle('mod:install', async () => {
    const s = store.get();
    let where = s.gameFolder ? fromGameFolder(s.gameFolder) : findPalworld();
    if (!where) {
      const r = await dialog.showOpenDialog(hub, { title: 'Pick your Palworld folder (steamapps/common/Palworld)', properties: ['openDirectory'] });
      if (r.canceled) return { ok: false, reason: 'cancelled' };
      where = fromGameFolder(r.filePaths[0]);
      if (!where) return { ok: false, reason: 'That folder does not look like Palworld (no "Pal" folder inside).' };
      store.set({ gameFolder: where.game });
    }
    try {
      const res = installBridge(path.join(ROOT, 'mod', 'PalstarBridge'), where);
      return { ok: true, ...res, where };
    } catch (e) {
      return { ok: false, reason: e.message };
    }
  });
  ipcMain.handle('map:pickImage', async () => {
    const r = await dialog.showOpenDialog(hub, { title: 'Pick a map picture', filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }], properties: ['openFile'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const buf = fs.readFileSync(r.filePaths[0]);
    const ext = path.extname(r.filePaths[0]).slice(1).toLowerCase().replace('jpg', 'jpeg');
    const dest = path.join(app.getPath('userData'), `map.${ext}`);
    fs.writeFileSync(dest, buf);
    store.set({ mapImage: dest });
    return dest;
  });
  ipcMain.handle('map:image', () => {
    const f = store.get().mapImage;
    if (!f || !fs.existsSync(f)) return null;
    const ext = path.extname(f).slice(1);
    return `data:image/${ext};base64,${fs.readFileSync(f).toString('base64')}`;
  });
  ipcMain.on('search:close', () => closeSearch());
  ipcMain.on('hub:open', (_e, module, preset) => { closeSearch(); showHub(module, preset); });
  ipcMain.on('open:external', (_e, url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); });
  ipcMain.on('plan:changed', () => broadcast('plan:changed'));
  ipcMain.handle('app:info', () => ({ version: app.getVersion(), dev: DEV, platform: process.platform, userData: app.getPath('userData') }));
  ipcMain.handle('app:checkUpdates', () => checkUpdates(true));
}

// ------------------------------------------------------------------ tray
function createTray() {
  const icon = nativeImage.createFromPath(path.join(ROOT, 'assets', 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip('Palstar');
  const hk = store.get().hotkeys;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Palstar', click: () => showHub() },
    { label: `Quick Search (${hk.search})`, click: () => openSearch() },
    { type: 'separator' },
    { label: 'Quit', click: () => { app.isQuitting = true; app.quit(); } },
  ]));
  tray.on('click', () => showHub());
}

// ------------------------------------------------------------------ updates
async function checkUpdates(manual = false) {
  if (DEV) return { ok: false, reason: 'Updates only work in the installed app.' };
  try {
    const { default: updater } = await import('electron-updater');
    const au = updater.autoUpdater;
    au.autoDownload = true;
    au.autoInstallOnAppQuit = true;
    const r = await au.checkForUpdates();
    return { ok: true, version: r?.updateInfo?.version || null, current: app.getVersion() };
  } catch (e) {
    return { ok: false, reason: manual ? e.message : null };
  }
}

// ------------------------------------------------------------------ start
app.whenReady().then(async () => {
  store = createStore(app.getPath('userData'));
  serveFiles();
  ipc();
  createHub();
  createOverlay();
  if (!SMOKE) createTray();
  const failed = registerHotkeys();
  if (failed.length) setTimeout(() => send(hub, 'hotkeys:failed', failed), 1500);

  live = startLive(() => store.get(), (s) => { liveState = s; send(overlay, 'live:state', s); send(hub, 'live:state', s); });

  const folder = store.get().worldFolder;
  if (folder && fs.existsSync(folder)) loadWorld(folder, { quiet: true }).catch(() => {});

  if (store.get().checkUpdates) setTimeout(() => checkUpdates(false), 8000);

  if (SMOKE) runSmoke();
});

app.on('second-instance', () => showHub());
app.on('will-quit', () => { globalShortcut.unregisterAll(); live?.stop(); worker?.terminate(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

// ------------------------------------------------------------------ smoke test
// PALSTAR_SMOKE=hub|overlay PALSTAR_SHOT=out.png electron .  -> screenshot, quit
async function runSmoke() {
  if (SMOKE === 'tour') return runTour();
  const shot = process.env.PALSTAR_SHOT;
  const win = SMOKE === 'overlay' ? overlay : hub;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await wait(2500);
  if (process.env.PALSTAR_SMOKE_JS) {
    try { await win.webContents.executeJavaScript(process.env.PALSTAR_SMOKE_JS); } catch (e) { console.error('smoke js:', e.message); }
    await wait(1500);
  }
  if (SMOKE === 'overlay' && process.env.PALSTAR_SMOKE_SEARCH) { openSearch(); await wait(400); await overlay.webContents.executeJavaScript(`window.__smokeSearch(${JSON.stringify(process.env.PALSTAR_SMOKE_SEARCH)})`); await wait(800); }
  const errors = await win.webContents.executeJavaScript('window.__errors || []');
  if (errors.length) console.error('page errors:', JSON.stringify(errors));
  if (shot) {
    const img = await win.webContents.capturePage();
    fs.writeFileSync(shot, img.toPNG());
  }
  console.log('smoke ok', errors.length ? 'with errors' : '');
  app.isQuitting = true;
  app.exit(errors.length ? 1 : 0);
}

// PALSTAR_SMOKE=tour PALSTAR_TOUR=<dir> [PALSTAR_WORLD=<folder>] [PALSTAR_ANSWERS=<json>]
// visits every page of the hub and the overlay and saves a screenshot of each
async function runTour() {
  const dir = process.env.PALSTAR_TOUR;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const shot = async (win, name) => fs.writeFileSync(path.join(dir, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  hub.show();
  if (process.env.PALSTAR_ANSWERS) store.set({ answers: JSON.parse(process.env.PALSTAR_ANSWERS), onboarded: true });
  if (process.env.PALSTAR_WORLD) await loadWorld(process.env.PALSTAR_WORLD);
  await wait(2500);
  const pages = JSON.parse(process.env.PALSTAR_PAGES || '[["plan"],["pals",{"pal":"Anubis"}],["breeding",{"tab":"planner","target":"JetDragon","passives":["Legend","PAL_ALLAttack_up2"]}],["breeding",{"tab":"routes","start":"SheepBall","target":"Anubis"}],["breeding",{"tab":"calc","child":"Anubis"}],["mypals"],["map",{"pal":"Anubis"}],["bosses"],["settings"],["onboarding"]]');
  let n = 0;
  const leaks = [];
  // text like "[object HTMLDivElement]" or "undefined" on screen means a node or value was stringified by mistake
  const leakCheck = async (win, where) => {
    const hit = await win.webContents.executeJavaScript(`(document.body.innerText.match(/\\[object \\w+\\]|\\bundefined\\b|\\bNaN\\b/) || [])[0] || ''`);
    if (hit) leaks.push(`${where}: "${hit}"`);
  };
  for (const [page, preset] of pages) {
    await hub.webContents.executeJavaScript(`window.__go(${JSON.stringify(page)}, ${JSON.stringify(preset || null)})`);
    await wait(900);
    await leakCheck(hub, page);
    await shot(hub, `${String(++n).padStart(2, '0')}-${page}${preset?.tab ? `-${preset.tab}` : ''}`);
  }
  // the overlay: a fake live position, search, a card
  const fake = { status: 'live', player: { x: -167230 + 30000, y: 96430 - 20000, z: 0, yaw: 30 }, markers: [], fresh: true };
  liveState = fake; send(overlay, 'live:state', fake);
  openSearch();
  await wait(400);
  await overlay.webContents.executeJavaScript('window.__smokeSearch("anubis")');
  await wait(700);
  await shot(overlay, `${String(++n).padStart(2, '0')}-overlay-search`);
  await leakCheck(overlay, 'overlay');
  const errors = [...await hub.webContents.executeJavaScript('window.__errors || []'), ...await overlay.webContents.executeJavaScript('window.__errors || []'), ...leaks];
  console.log(errors.length ? `page errors: ${JSON.stringify(errors, null, 1)}` : 'tour ok, no page errors');
  app.isQuitting = true;
  app.exit(errors.length ? 1 : 0);
}
