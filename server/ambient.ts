// The world around Claude Code: meetings, the machine, music, a focus timer, water, the hour.
// Everything is read locally (osascript, pmset, ioreg, os.loadavg) and only turned into events for the page.
import { execFile } from 'node:child_process';
import os from 'node:os';
import type { BuddyEvent, State } from './events.ts';

// The call link in a calendar event (its URL, location or notes): the meeting tile's click joins it.
const CALL = /https:\/\/(?:[\w-]+\.)?(?:zoom\.us|meet\.google\.com|teams\.microsoft\.com|teams\.live\.com|webex\.com|whereby\.com|around\.co)\/[^\s"'<>]*/;
export const callLink = (...texts: (string | undefined)[]) => texts.map((t) => CALL.exec(t ?? '')?.[0]).find(Boolean);

const MAC = process.platform === 'darwin';
const MIN = 60_000;
export const AWAY_AFTER = 3 * MIN;     // no keyboard/mouse this long -> he sits down
export const WATER_EVERY = 45 * MIN;   // active (not away) time between water reminders
export const FOCUS = 25 * MIN, BREAK = 5 * MIN;
const MEETING_LEAD = 5 * MIN;          // remind this far ahead
const NIGHT_YAWN_EVERY = 20 * MIN;     // midnight to 5am

export interface Signals { away: boolean; lowBattery: boolean; hot: boolean; focus: boolean; music: string }

/** What he does when nothing else is going on. You being away wins; music is the least of it. */
export function baseState(s: Signals): State {
  if (s.away) return 'sit';
  if (s.lowBattery) return 'worried';
  if (s.hot) return 'hot';
  if (s.focus) return 'typing';        // working alongside you
  if (s.music) return 'bop';
  return 'idle';
}

const run = (cmd: string, args: string[]) => new Promise<string>((resolve) =>
  execFile(cmd, args, { timeout: 70_000 }, (err, out) => resolve(err ? '' : out.trim())));
const jxa = (script: string) => (MAC ? run('osascript', ['-l', 'JavaScript', '-e', script]) : Promise.resolve(''));

// Spotify or Apple Music, only if already running (so nothing gets launched). Asks once for Automation access.
const MUSIC = `ObjC.import('AppKit');
function run() {
  const apps = $.NSWorkspace.sharedWorkspace.runningApplications, ids = new Set();
  for (let i = 0; i < apps.count; i++) ids.add(apps.objectAtIndex(i).bundleIdentifier.js);
  for (const id of ['com.spotify.client', 'com.apple.Music']) {
    if (!ids.has(id)) continue;
    try { const a = Application(id); if (a.playerState() !== 'playing') continue; const t = a.currentTrack(); return t.name() + ' — ' + t.artist(); } catch (e) {}
  }
  return '';
}`;

// Timed events starting in the next few minutes, via EventKit (so recurring ones like a standup show up).
// Asks for Calendar access the first time; denied = never anything.
const CALENDAR = `ObjC.import('EventKit');
function run() {
  const store = $.EKEventStore.alloc.init;
  if ($.EKEventStore.authorizationStatusForEntityType($.EKEntityTypeEvent) == 0) {
    let asked = true;
    store.requestFullAccessToEventsWithCompletion(() => { asked = false; });
    for (let i = 0; asked && i < 600; i++) $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.1));
  }
  const pred = store.predicateForEventsWithStartDateEndDateCalendars($.NSDate.date, $.NSDate.dateWithTimeIntervalSinceNow(${MEETING_LEAD / 1000}), $());
  const evs = store.eventsMatchingPredicate(pred), out = [];
  for (let i = 0; i < evs.count; i++) {
    const e = evs.objectAtIndex(i);
    const txt = (v) => (v && !v.isNil() ? v.js : '');
    if (!e.allDay) out.push({ title: e.title.js, start: e.startDate.timeIntervalSince1970 * 1000,
      url: txt(e.URL && e.URL.absoluteString), location: txt(e.location), notes: txt(e.notes) });
  }
  return JSON.stringify(out);
}`;

async function battery() {
  const m = (await run('pmset', ['-g', 'batt'])).match(/(\d+)%;\s*discharging/);
  return m ? Number(m[1]) : 100;
}
async function idleMs() {
  const m = (await run('ioreg', ['-c', 'IOHIDSystem', '-d', '4'])).match(/"HIDIdleTime" = (\d+)/);
  return m ? Number(m[1]) / 1e6 : 0;   // ns -> ms
}
// ponytail: load average per core stands in for "hot"; real thermal state needs a native helper.
const hot = () => os.loadavg()[0] / os.cpus().length > 0.9;

const short = (s: string, n = 26) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
export const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;

export function startAmbient(send: (ev: BuddyEvent) => void) {
  const s: Signals = { away: false, lowBattery: false, hot: false, focus: false, music: '' };
  let base: State = 'idle', lastWater = Date.now(), lastYawn = 0, focusTimer: NodeJS.Timeout | undefined;
  const reminded = new Set<string>();
  const session = 'ambient';
  // While focusing, only meetings get through: everything else is held and counted on the focus tile.
  let held: string[] = [], focusEnds = 0;
  const focusCard = () => send({ card: { id: 'focus', kind: 'focus', title: s.focus ? 'Focus' : 'Held back', at: s.focus ? focusEnds : undefined, held } });
  const say = (state: State | undefined, bubble: string, urgent = false) => {
    if (s.focus && !urgent) { held.push(bubble); focusCard(); return; }
    send({ state, bubble, session });
  };
  const update = () => {
    const next = baseState(s);
    if (next !== base) { base = next; send({ base }); }
  };

  async function system() {
    const [pct, idle] = MAC ? await Promise.all([battery(), idleMs()]) : [100, 0];
    const away = idle >= AWAY_AFTER;
    if (pct <= 10 && !s.lowBattery) say(undefined, `battery ${pct}%`, true);
    Object.assign(s, { away, lowBattery: pct <= 10, hot: hot() });
    if (!away) {
      const music = await jxa(MUSIC);
      if (music && music !== s.music) say(undefined, `♪ ${short(music)}`);
      s.music = music;
    }
    update();
  }

  async function clockwork() {
    const now = Date.now(), h = new Date(now).getHours();
    if (s.away) lastWater = now; // away time doesn't count
    else if (now - lastWater >= WATER_EVERY) { lastWater = now; say('drink', 'water break'); }
    if (!s.away && h < 5 && now - lastYawn >= NIGHT_YAWN_EVERY) { lastYawn = now; say('yawn', `it's ${hourLabel(h)}… bed?`); }
    try {
      type Ev = { title: string; start: number; url?: string; location?: string; notes?: string };
      for (const e of JSON.parse((await jxa(CALENDAR)) || '[]') as Ev[]) {
        const key = `${e.title}@${e.start}`;
        if (reminded.has(key)) continue;
        reminded.add(key);
        send({ card: { id: `meeting:${key}`, kind: 'meeting', title: e.title || 'Meeting', at: e.start, url: callLink(e.url, e.location, e.notes) } });
        say('meeting', `${short(e.title || 'meeting', 20)} in ${Math.max(1, Math.round((e.start - Date.now()) / MIN))}`, true);
      }
    } catch { /* no calendar access */ }
    if (reminded.size > 200) reminded.clear();
  }

  /** Pomodoro: FOCUS minutes working with you, a stretch, BREAK minutes off, repeat until stopped. */
  function focus(on: boolean) {
    clearTimeout(focusTimer);
    const work = () => {
      say(undefined, `focus · ${FOCUS / MIN} min`);
      s.focus = true; held = []; focusEnds = Date.now() + FOCUS; update(); focusCard();
      focusTimer = setTimeout(rest, FOCUS);
    };
    // Focus over: what it held stays as a "Held back" tile until you look; nothing held, no tile.
    const settle = () => (held.length ? focusCard() : send({ uncard: 'focus' }));
    const rest = () => {
      s.focus = false; update(); settle(); say('stretch', `break · ${BREAK / MIN} min`);
      focusTimer = setTimeout(work, BREAK);
    };
    if (on) work();
    else if (s.focus) { s.focus = false; update(); settle(); say(undefined, 'focus off'); }
  }

  const tick = (f: () => Promise<void>, ms: number) => { f(); setInterval(f, ms).unref(); };
  tick(system, 15_000);
  tick(clockwork, MIN);
  return { focus, base: () => base };
}
