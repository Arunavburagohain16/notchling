// Desktop shell: a frameless, transparent, always-on-top window at the top of the screen showing the page
// (the island), a tray menu, and the same menu on right-click.
import { app, BrowserWindow, Menu, Tray, globalShortcut, ipcMain, nativeImage, screen, shell } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = process.env.BOB_PORT ?? '4848';
const URL = `http://127.0.0.1:${PORT}/`;
// The single-instance lock and window.json live in userData: give each extra port its own, so a
// second server (BOB_PORT=4791 npm run dev) gets its own window instead of being turned away.
if (PORT !== '4848') app.setPath('userData', `${app.getPath('userData')}-${PORT}`);
// The island lives at the top centre of the main screen, over the menu bar and the notch. The window is
// big enough for the island fully open; everything outside the island is click-through (see 'hover').
const WIN = { width: 460, height: 760 };   // tall enough for a long reply plus two rows of cards; click-through outside them
const stateFile = path.join(app.getPath('userData'), 'window.json');

const load = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return {}; } };
const prefs = { muted: true, demo: false, speak: false, sessions: true, provider: 'claude', ...load() };
const save = () => fs.writeFileSync(stateFile, JSON.stringify({ muted: prefs.muted, demo: prefs.demo, speak: prefs.speak, sessions: prefs.sessions, provider: prefs.provider, updateSaid: prefs.updateSaid }));

function place() {
  const { bounds } = screen.getPrimaryDisplay();
  win.setBounds({ x: Math.round(bounds.x + (bounds.width - WIN.width) / 2), y: bounds.y, ...WIN });
}

let win, tray, focusOn = false; // focus timer runs in the server; not remembered across launches

function createWindow() {
  win = new BrowserWindow({
    ...WIN, x: 0, y: 0,
    frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false,
    resizable: false, movable: false, maximizable: false, fullscreenable: false, skipTaskbar: true,
    alwaysOnTop: true, show: false, enableLargerThanScreen: true, // may sit over the menu bar
    acceptFirstMouse: true, // one click on the island should act, not just focus this window
    webPreferences: { preload: path.join(import.meta.dirname, 'preload.cjs') },
  });
  win.setAlwaysOnTop(true, 'screen-saver');   // above the menu bar, like the notch it sits in
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  place();
  screen.on('display-metrics-changed', place);
  screen.on('display-added', place);
  screen.on('display-removed', place);
  win.webContents.on('context-menu', () => Menu.buildFromTemplate(items()).popup({ window: win }));
  win.webContents.on('did-finish-load', () => { applyPrefs(); setTimeout(tellUpdate, 5000); });   // a reload missed the news
  // The server may still be starting (npm run dev launches both); retry until it answers.
  win.webContents.on('did-fail-load', () => setTimeout(() => win.loadURL(URL), 1000));
  win.once('ready-to-show', () => win.showInactive());
  win.loadURL(URL);
}

function applyPrefs() {
  win.setIgnoreMouseEvents(true, { forward: true });   // the page turns it off while the pointer is on the island
  // The page loads the model asynchronously; bob.shell() runs once it's ready.
  win.webContents.executeJavaScript(
    `(window.bobShell = ${JSON.stringify({ muted: prefs.muted, demo: prefs.demo, speak: prefs.speak, sessions: prefs.sessions })}, window.bob?.shell?.())`,
  ).catch(() => {});
  buildMenu();
}

/** Tray › Thinks with: tell the server (it may still be starting, so retry a few times). */
function sendProvider(tries = 20) {
  fetch(`${URL}model`, { method: 'POST', body: JSON.stringify({ provider: prefs.provider }) })
    .catch(() => { if (tries > 0) setTimeout(() => sendProvider(tries - 1), 1000); });
}
function toggle(key) { prefs[key] = !prefs[key]; save(); applyPrefs(); }

/** ⇧⌘Space: hands-free listening on/off (web/main.ts). Tray: the same, or type instead. */
const TALK = 'CommandOrControl+Shift+Space';
function talk(how = 'talkKey') {
  if (how === 'talkKey') return void win.webContents.executeJavaScript('window.bob?.talkKey?.()').catch(() => {});   // a switch: stay in your app
  win.show();
  app.focus({ steal: true });   // no Dock icon, so macOS won't hand us focus otherwise
  win.focus();
  win.webContents.executeJavaScript(`window.bob?.${how}?.()`).catch(() => {});
}

// Updates: no auto-install without a Developer ID. Bob tells you himself (a bubble once per version and an
// update tile until you install it), with the release's headline, and the tile downloads the DMG directly.
const RELEASES = 'https://api.github.com/repos/Souravdey777/bob-the-notchling/releases/latest';
let update = null;   // { version, url, dmg, headline } when GitHub has a newer release
const newer = (a, b) => {   // is version a newer than b? ("v0.1.0" vs "0.0.1")
  const n = (v) => String(v).replace(/^v/, '').split('.').map((x) => parseInt(x) || 0);
  const [x, y] = [n(a), n(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};
/** The release notes' first real line, as plain text: "Bob can now watch Codex and Cursor". */
const headline = (body = '') => (body.split('\n').map((l) => l.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^[\s#>*-]+|[*_`]/g, '').trim())
  .find((l) => l && !/^(what'?s (new|changed)|changes|changelog|release notes)\b:?$/i.test(l)) ?? '').split(/(?<=[.!?])\s/)[0].slice(0, 90);
async function checkUpdate() {
  try {
    const r = await (await fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json' } })).json();
    if (r.tag_name && newer(r.tag_name, app.getVersion())) {
      const dmg = r.assets?.find((a) => a.name.endsWith('.dmg') && a.name.includes(process.arch))?.browser_download_url
        ?? r.assets?.find((a) => a.name.endsWith('.dmg'))?.browser_download_url;
      update = { version: r.tag_name.replace(/^v/, ''), url: r.html_url, dmg: dmg ?? r.html_url, headline: headline(r.body) };
      buildMenu();
      tellUpdate();
    }
  } catch {}   // offline: try again tomorrow
}
/** Hand the news to the server: the tile always, the bubble only the first time a page actually heard it. */
async function tellUpdate(tries = 20) {
  if (!update) return;
  const say = prefs.updateSaid !== update.version;
  try {
    const r = await (await fetch(`${URL}update`, { method: 'POST', body: JSON.stringify({ ...update, url: update.dmg, say }) })).json();
    if (say && r.heard) { prefs.updateSaid = update.version; save(); }
  } catch { if (tries > 0) setTimeout(() => tellUpdate(tries - 1), 3000); }   // the server is still starting
}

/** Tray menu and right-click menu: the same items. */
function items() {
  const visible = win.isVisible();
  return [
    ...(update ? [{ label: `Download update: v${update.version}`, sublabel: update.headline || undefined, click: () => shell.openExternal(update.dmg) }, { type: 'separator' }] : []),
    { label: 'Listen hands-free (on/off)', accelerator: TALK, click: () => talk() },
    { label: 'Type to me', click: () => talk('openChat') },
    // macOS asks once ("Electron" would like to access the microphone); after a No, only Settings can change it.
    { label: 'Microphone access…', click: () => shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone') },
    { type: 'separator' },
    { label: 'Focus timer (25 + 5 min)', type: 'checkbox', checked: focusOn, click: () => {
      focusOn = !focusOn;
      fetch(`${URL}pomodoro`, { method: 'POST', body: JSON.stringify({ on: focusOn }) }).catch(() => {});
      buildMenu();
    } },
    { label: 'Dance!', click: () => fetch(`${URL}event`, { method: 'POST', body: '{"hook_event_name":"BobDance"}' }).catch(() => {}) },
    { type: 'separator' },
    // Off by default: text shows instantly, speech starts a moment later (3–5 s with a cloned voice).
    { label: 'Speak replies (slower)', sublabel: 'Text is instant; his voice starts a moment later', type: 'checkbox', checked: prefs.speak, click: () => toggle('speak') },
    { label: 'Show Claude Code sessions', sublabel: 'Their tiles on hover and their questions', type: 'checkbox', checked: prefs.sessions, click: () => toggle('sessions') },
    { label: 'Thinks with', submenu: [
      ['claude', 'Claude', 'ANTHROPIC_API_KEY in ~/.bob/.env'],
      ['gemini', 'Gemini', 'GEMINI_API_KEY in ~/.bob/.env'],
      ['local', 'Local model (stays on this Mac)', 'Ollama or LM Studio running'],
    ].map(([id, label, sublabel]) => ({ label, sublabel, type: 'radio', checked: prefs.provider === id,
      click: () => { prefs.provider = id; save(); sendProvider(); buildMenu(); } })) },
    { label: 'Mute', type: 'checkbox', checked: prefs.muted, click: () => toggle('muted') },
    { label: 'Demo mode', type: 'checkbox', checked: prefs.demo, click: () => toggle('demo') },
    { label: 'Open the test lab', click: () => shell.openExternal(`${URL}?lab`) },
    { type: 'separator' },
    { label: visible ? 'Hide (the tray icon brings him back)' : 'Show', click: () => { visible ? win.hide() : win.showInactive(); buildMenu(); } },
    { label: `Quit Bob (v${app.getVersion()})`, role: 'quit' },
  ];
}
function buildMenu() { tray.setContextMenu(Menu.buildFromTemplate(items())); }

// Click-through everywhere but the island: the page says when the pointer is over it.
ipcMain.on('hover', (_e, over) => win.setIgnoreMouseEvents(!over, { forward: true }));
ipcMain.on('focus', () => { app.focus({ steal: true }); win.focus(); });
ipcMain.on('keys', (_e, on) => {
  for (const k of ['Return', 'Escape']) {
    if (on && !globalShortcut.isRegistered(k)) globalShortcut.register(k, () => win.webContents.send('key', k));
    if (!on) globalShortcut.unregister(k);
  }
});

// One Bob per port: a second launch (npm run dev twice, say) just shows the one already running.
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => win?.showInactive());

// Installed as Bob the Notchling.app: start the server ourselves, on Electron's own Node, logging to
// ~/.bob/app.log. (`npm run dev` starts it the other way round.) If one is already running it just exits.
let server;
if (app.isPackaged) {
  const home = process.env.BOB_HOME ?? path.join(os.homedir(), '.bob');
  fs.mkdirSync(home, { recursive: true });
  const log = fs.openSync(path.join(home, 'app.log'), 'a');
  server = spawn(process.execPath, [path.join(app.getAppPath(), 'server/index.ts')], {
    cwd: app.getAppPath(), stdio: ['ignore', log, log],
    // Opened from Finder, PATH is bare: add Homebrew's, for whisper-cli.
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH ?? '/usr/bin:/bin'}` },
  });
}
app.on('will-quit', () => server?.kill());

app.whenReady().then(() => {
  app.dock?.hide(); // lives in the island, not the Dock
  tray = new Tray(nativeImage.createFromPath(path.join(import.meta.dirname, 'trayTemplate.png')));
  tray.setToolTip('Bob');
  createWindow();
  buildMenu();
  sendProvider();
  checkUpdate();
  setInterval(checkUpdate, 24 * 60 * 60 * 1000).unref();
  // Another app may own ⇧⌘Space already; macOS then refuses it without an error, so say so.
  if (!globalShortcut.register(TALK, () => talk())) console.warn(`[bob] ${TALK} is taken by another app; use the tray's Talk to me or click the island`);
  else console.log(`[bob] talk shortcut: ${TALK}`);
});
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => app.quit());
