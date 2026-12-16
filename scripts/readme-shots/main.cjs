// The README's island pictures (docs/images/*.webp), captured from the app's own page with sample events.
// Needs Bob running (npm run dev, or the app) on 127.0.0.1:4848, and cwebp (brew install webp). Your Bob isn't affected: this page ignores live events.
//   npx electron scripts/readme-shots/main.cjs            every picture
//   npx electron scripts/readme-shots/main.cjs working    just one
const { app, BrowserWindow } = require('electron');
const { spawnSync } = require('child_process');
const fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, '../../docs/images');
const URL = `http://127.0.0.1:${process.env.BOB_PORT ?? 4848}/`;
const W = 880;

const now = Date.now();
const SHOTS = [
  { name: 'idle', h: 150, hover: true, wall: '#1b2a5e 0%,#5a3c8f 55%,#e98d6b 100%', events: [] },
  { name: 'working', h: 190, wall: '#0f2a3f 0%,#1f6f8b 60%,#7ad3c4 100%', events: [
    { session: 'hands', state: 'thinking', work: { task: 'search for Jev in Contacts', step: 3, doing: 'Pressing “Search” in Contacts' } }] },
  { name: 'asking', h: 230, wall: '#2a1a3f 0%,#8a3b6e 60%,#ffb36b 100%', events: [
    { session: 'hands', state: 'needs_attention', bubble: 'Send “On my way, see you at 6!” to Jev in Messages?', confirm: 'demo' }] },
  { name: 'done', h: 110, wall: '#10301f 0%,#2f7a5a 60%,#b7e07a 100%', events: [
    { session: 'hands', state: 'done', bubble: "Done · Jev's card is open", project: 'Contacts', meta: '6 steps' }] },
  { name: 'setup', h: 230, wall: '#2b2340 0%,#4b5bb5 60%,#f0a3c8 100%', events: [
    { session: 'hands', state: 'needs_attention', bubble: 'I need two permissions to use your Mac', setup: { accessibility: true, screen: false } }] },
  { name: 'sessions', h: 250, hover: true, wall: '#1d1b3a 0%,#3a5fb8 60%,#ff8f6b 100%', events: [
    { session: 's1', project: 'notchling', title: 'Fix dictation test', state: 'typing', bubble: 'editing voice.ts' },
    { session: 's2', project: 'api', title: 'Rate-limit /chat', state: 'running', bubble: 'running npm test' },
    { session: 's3', project: 'site', title: 'Island polish', state: 'done', bubble: 'done ✓', badge: { kind: 'pr', text: 'PR ready' } },
    { session: 'ambient', card: { id: 'meet', kind: 'meeting', title: 'Standup', at: now + 5 * 60_000, url: 'https://example.com' } }] },
];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function shoot(shot) {
  const win = new BrowserWindow({
    width: W, height: shot.h, show: false, frame: false, useContentSize: true,
    // A fresh partition: no saved session tiles; preload.cjs makes the page draw a notched MacBook's island.
    webPreferences: { partition: 'readme-' + shot.name, preload: path.join(__dirname, 'preload.cjs'), contextIsolation: false, sandbox: false },
  });
  await win.loadURL(URL);
  const js = (s) => win.webContents.executeJavaScript(s);
  for (let i = 0; i < 100 && !(await js('!!window.bob')); i++) await wait(200);
  await js(`bob.setListen(false); document.documentElement.style.background = 'linear-gradient(135deg,${shot.wall})';`);
  await wait(2500);   // his model loads and settles
  for (const ev of shot.events) await js(`bob.handle(${JSON.stringify(ev)})`);
  if (shot.hover) await js(`document.getElementById('island').dispatchEvent(new PointerEvent('pointerenter'))`);
  await wait(1800);   // the island's springs settle
  const img = await win.webContents.capturePage();
  // WebP: a third the size of JPEG and a tenth of PNG, so the README loads fast.
  const png = path.join(require('os').tmpdir(), `readme-${shot.name}.png`), webp = path.join(OUT, `${shot.name}.webp`);
  fs.writeFileSync(png, img.toPNG());
  const out = spawnSync('cwebp', ['-quiet', '-q', '88', '-m', '6', png, '-o', webp]);
  fs.rmSync(png);
  if (out.error || out.status) throw new Error('cwebp failed (brew install webp)');
  console.log(`docs/images/${shot.name}.webp`, img.getSize(), `${Math.round(fs.statSync(webp).size / 1024)} KB`);
}

const only = SHOTS.find((s) => s.name === process.argv.at(-1));
if (only) app.whenReady().then(() => shoot(only)).catch((e) => { console.error(only.name, e.message); process.exitCode = 1; }).finally(() => app.quit());
else {
  // ponytail: one process per picture; a second page load in the same process fails with ERR_FAILED.
  let failed = 0;
  for (const s of SHOTS) failed += spawnSync(process.execPath, [__filename, s.name], { stdio: 'inherit' }).status ? 1 : 0;
  process.exit(failed ? 1 : 0);
}
