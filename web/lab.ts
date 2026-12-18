// ?lab (tray › Open the test lab): try every move and tile without Claude Code doing anything.
// The short list up front is what people test; dev knobs (speed, camera, every state...) sit under More.
import * as THREE from 'three';
import { mapHook, type Card, type State } from '../server/events';
import { SAMPLES } from '../scripts/samples';
import { ONE_SHOT } from './controller';
import type { Bob } from './main';

// The island's tints (index.html), so a chip's dot is the colour he'll show.
const TINT: Partial<Record<State, string>> = {
  listening: '#ff9f0a', reading: '#64d2ff',typing: '#0a84ff', running: '#bf5af2', thinking: '#5e5ce6',
  done: '#30d158', needs_attention: '#ffd60a', error: '#ff453a', failed_turn: '#ff453a', dance: '#ff375f',
};
// [label, sample that produces it ('' = play the state directly)]; samples go through the real hook mapping.
const MOVES: [string, string][] = [
  ['idle', ''], ['listening', 'listening'], ['reading', 'reading'], ['typing', 'typing'], ['running', 'running'],
  ['thinking', 'thinking'], ['needs attention', 'needs_attention'], ['done', 'done'], ['error', 'error'], ['dance', 'dance'], ['sleep', ''],
];
const MORE_MOVES: [string, string][] = [
  ['searching', 'searching'], ['failed turn', 'failed_turn'], ['sit', ''], ['worried', ''], ['hot', ''], ['bop', ''],
  ['meeting', ''], ['drink', ''], ['stretch', ''], ['yawn', ''],
];

// A Claude Code session, scripted: [delay before this event (ms), sample]. '+clone'/'-clone' are subagents.
const SCENARIOS: [title: string, note: string, steps: [number, string][]][] = [
  ['Works on a task', 'reads, edits, runs tests, finishes', [[0, 'listening'], [900, 'reading'], [700, 'searching'], [1500, 'typing'],
    [2500, 'running'], [2000, 'error'], [1800, 'typing'], [2200, 'running'], [2400, 'done']]],
  ['Asks for your OK', 'a permission request', [[0, 'typing'], [600, 'needs_attention']]],
  ['Finishes', 'the turn ends', [[0, 'done']]],
  ['Fails', 'the turn ends in an error', [[0, 'failed_turn']]],
  ['Runs subagents', '4 start, 2 stop, the turn ends', [[0, 'thinking'], [300, '+clone'], [300, '+clone'], [300, '+clone'], [300, '+clone'],
    [2500, '-clone'], [1200, '-clone'], [1500, 'done']]],
];
const MORE_SCENARIOS: typeof SCENARIOS = [
  ['Burst', '5 reads then an edit', [[0, 'reading'], [80, 'reading'], [80, 'reading'], [80, 'reading'], [80, 'reading'], [80, 'typing']]],
  ['Priority', 'edit, read, permission', [[0, 'typing'], [100, 'reading'], [100, 'needs_attention']]],
];

// Tiles that aren't sessions, as server/ambient.ts and the update check send them.
const TILES: [string, () => Card][] = [
  ['Meeting in 3 min', () => ({ id: 'lab-meeting', kind: 'meeting', title: 'Design review', at: Date.now() + 3 * 60_000, url: 'https://meet.google.com/lab-test' })],
  ['Focus', () => ({ id: 'lab-focus', kind: 'focus', title: 'Focus', at: Date.now() + 25 * 60_000, held: ['Slack', 'Mail'] })],
  ['Update', () => ({ id: 'lab-update', kind: 'update', title: 'Bob v9.9.9', url: 'https://github.com/Souravdey777/notchling/releases/tag/v9.9.9', note: 'A test update' })],
];

const CSS = `
body.lab { background: #1c1c1e; color: #fff; }
#stage { position: fixed; inset: 0 340px 0 0; }
#stage canvas { width: 100%; height: 100%; display: block; }
#lab { position: fixed; top: 0; right: 0; bottom: 0; width: 340px; overflow: auto; box-sizing: border-box; padding: 14px;
  display: flex; flex-direction: column; gap: 10px; font-size: 12px; scrollbar-width: thin; }
#lab .card { background: #000; border-radius: 18px; box-shadow: 0 0 0 1px rgba(255,255,255,.09); padding: 12px 14px 14px; }
#lab h2, #lab summary { margin: 0 0 8px; font-size: 12px; font-weight: 600; color: var(--label2); }
#lab summary { margin: 0; cursor: pointer; list-style: none; display: flex; justify-content: space-between; }
#lab summary::after { content: '›'; transition: transform .2s; } #lab details[open] summary::after { transform: rotate(90deg); }
#lab details[open] summary { margin-bottom: 10px; }
#lab details h2 { margin-top: 14px; }
#lab .now { display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 600; letter-spacing: -.015em; }
#lab .now i, #lab button i { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--c, #8e8e93); }
#lab .now small { margin-left: auto; font-size: 11px; font-weight: 500; color: var(--label2); font-variant-numeric: tabular-nums; }
#lab .chips { display: flex; flex-wrap: wrap; gap: 6px; }
#lab button { height: 28px; padding: 0 12px; border: 0; border-radius: 14px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;
  font: 600 12.5px/1 inherit; font-family: inherit; color: #fff; background: var(--fill); }
#lab button:hover { background: rgba(118,118,128,.36); } #lab button:active { filter: brightness(.85); }
#lab button.on { background: #0a84ff; }
#lab button:focus-visible, #lab input:focus-visible, #lab summary:focus-visible { outline: 2px solid #0a84ff; outline-offset: 2px; }
#lab .rows { display: flex; flex-direction: column; gap: 6px; }
#lab .rows button { height: auto; padding: 8px 12px; border-radius: 12px; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; }
#lab .rows small { font-size: 11px; font-weight: 400; color: var(--label2); }
#lab label { display: flex; align-items: center; gap: 8px; margin: 6px 0; font-size: 12.5px; cursor: pointer; }
#lab input[type=checkbox] { accent-color: #0a84ff; margin: 0; }
#lab input[type=range] { flex: 1; accent-color: #0a84ff; }
#lab .hint { margin-top: 8px; font-size: 11px; color: var(--label2); }
`;

export function lab(m: Bob) {
  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
  // Him, full size: the canvas normally sits in the island's face circle, which clips it to 24 px.
  const stage = Object.assign(document.createElement('div'), { id: 'stage' });
  stage.append(document.querySelector('#island .face canvas')!);
  document.body.prepend(stage);   // first: the island and its tiles stay on top

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  };
  const panel = el('div', { id: 'lab' });
  document.body.append(panel);
  const card = (title: string, ...kids: Node[]) => panel.appendChild(el('div', { className: 'card' }, el('h2', { textContent: title }), ...kids));
  const button = (text: string, click: () => void, tint?: string) => {
    const b = el('button', { onclick: click }, ...(tint !== undefined ? [el('i')] : []), text);
    if (tint) b.style.setProperty('--c', tint);
    return b;
  };
  const check = (text: string, on: boolean, change: (on: boolean) => void) => {
    const box = el('input', { type: 'checkbox', checked: on });
    box.onchange = () => change(box.checked);
    change(on);
    return el('label', {}, box, text);
  };

  // What he's doing now.
  const dot = el('i'), name = el('span'), clock = el('small');
  panel.append(el('div', { className: 'card now' }, dot, name, clock));

  const PROJECT = '/lab/demo-app';   // a folder name, so the session gets a tile under the island
  const fire = (sample: string) => {
    if (sample === '+clone') return m.handle({ clone: 'add', agentId: `lab-${Math.random().toString(36).slice(2, 7)}`, session: 'lab' });
    if (sample === '-clone') return m.handle({ clone: 'remove', session: 'lab' });
    const ev = mapHook({ session_id: 'lab', cwd: PROJECT, ...(SAMPLES[sample] as object) });
    if (ev) m.handle(ev);
  };

  // Moves: one tap plays it; Loop (under More) keeps it going.
  let loop = false;
  const moveButtons = new Map<string, HTMLButtonElement>();
  const choose = (label: string, sample: string) => {
    const state = (sample ? mapHook(SAMPLES[sample] as object)?.state : label) as State;
    if (sample) fire(sample); else m.play(state);
    m.hold(loop ? state : null);
    for (const [l, b] of moveButtons) b.classList.toggle('on', loop && l === label);
  };
  const moves = (list: [string, string][]) => el('div', { className: 'chips' }, ...list.map(([label, sample]) => {
    const state = (sample ? mapHook(SAMPLES[sample] as object)?.state : label) as State;
    const b = button(label, () => choose(label, sample), TINT[state] ?? '');
    moveButtons.set(label, b);
    return b;
  }));

  let timers: number[] = [];
  const scenarios = (list: typeof SCENARIOS) => el('div', { className: 'rows' }, ...list.map(([title, note, steps]) =>
    el('button', {
      onclick: () => {
        timers.forEach(clearTimeout);
        m.hold(null);
        let at = 0;
        timers = steps.map(([delay, sample]) => window.setTimeout(() => fire(sample), (at += delay) / m.time.speed));
      },
    }, title, el('small', { textContent: note }))));

  card('Claude Code', scenarios(SCENARIOS), el('div', { className: 'hint', textContent: 'Hover the island to see the session’s tile.' }));
  card('Tiles', el('div', { className: 'chips' },
    ...TILES.map(([label, make]) => button(label, () => m.handle({ session: 'ambient', card: make() }))),
    button('Clear', () => { for (const [, make] of TILES) m.handle({ session: 'ambient', uncard: make().id }); })));
  card('Moves', moves(MOVES));

  // Rarely needed: everything else, folded away.
  const more = panel.appendChild(el('details', { className: 'card' }, el('summary', { textContent: 'More' })));
  const sub = (title: string, ...kids: Node[]) => more.append(el('h2', { textContent: title }), ...kids);
  more.append(moves(MORE_MOVES), check('Loop the chosen move', false, (on) => {
    loop = on;
    if (!on) { m.hold(null); for (const b of moveButtons.values()) b.classList.remove('on'); }
  }));
  sub('More sessions', scenarios(MORE_SCENARIOS), el('div', { className: 'chips', style: 'margin-top:6px' },
    button('+ subagent', () => fire('+clone')), button('− subagent', () => fire('-clone'))));

  const speedLabel = el('span', { textContent: '1.00×' });
  const speed = el('input', { type: 'range', min: '0.1', max: '1', step: '0.05', value: '1', ariaLabel: 'Animation speed' });
  speed.oninput = () => { m.time.speed = +speed.value; speedLabel.textContent = `${(+speed.value).toFixed(2)}×`; };
  const pause = button('Pause', () => { m.time.paused = !m.time.paused; pause.textContent = m.time.paused ? 'Resume' : 'Pause'; pause.classList.toggle('on', m.time.paused); });
  sub('Speed', el('label', {}, speed, speedLabel, pause));

  const pos = (bone: string) => m.bones.get(bone)!.getWorldPosition(new THREE.Vector3());
  const views: [string, () => [THREE.Vector3, number]][] = [
    ['Full body', () => [new THREE.Vector3(0, 0.98, 0), 5.4]],
    ['Upper body', () => [pos('upperChest').setX(0), 2.0]],
    ['Hands', () => [pos('lHand').add(pos('rHand')).multiplyScalar(0.5), 1.1]],
    ['Face', () => [pos('head').add(new THREE.Vector3(0, 0.11, 0)), 0.8]],
  ];
  sub('Camera · drag to orbit, scroll to zoom', el('div', { className: 'chips' }, ...views.map(([label, view]) => button(label, () => {
    const [target, dist] = view();
    m.controls.target.copy(target);
    m.camera.position.set(target.x, target.y + dist * 0.02, target.z + dist);
    m.controls.update();
  }))));

  sub('Options',
    check('Listen to live Claude Code events', false, (on) => m.setListen(on)),
    check('Reduced motion', matchMedia('(prefers-reduced-motion: reduce)').matches, (on) => m.setReduced(on)),
    check('Sound', false, (on) => { m.prefs.muted = !on; }),
    check('Debug overlay (D)', false, (on) => { document.getElementById('debug')!.hidden = !on; }));

  setInterval(() => {
    const state = m.anim.current, t = m.time.now - m.anim.since, len = ONE_SHOT[state];
    dot.style.setProperty('--c', TINT[state] ?? '#8e8e93');
    name.textContent = state.replace('_', ' ') + (m.forced ? ' · looping' : '');
    clock.textContent = `${t.toFixed(1)}s${len ? ` / ${len}s` : ''}${m.clones.count ? ` · ${m.clones.count} subagents` : ''}${m.time.paused ? ' · paused' : ''}`;
  }, 100);
}
