// ?lab: a manual test bench. Every state, subagent clones, speed/pause, reduced motion, sound,
// camera presets and scripted event sequences, all without needing Claude Code to do anything.
import * as THREE from 'three';
import { mapHook, type State } from '../server/events';
import { SAMPLES } from '../scripts/samples';
import { ONE_SHOT } from './controller';
import type { Bob } from './main';

// Lab buttons -> the sample hook payload that produces them (so bubbles go through the real mapping).
const STATES: [label: string, sample: string][] = [
  ['idle', ''], ['listening', 'listening'], ['reading', 'reading'], ['searching', 'searching'],
  ['typing', 'typing'], ['running', 'running'], ['thinking', 'thinking'], ['error', 'error'],
  ['needs attention', 'needs_attention'], ['done', 'done'], ['failed turn', 'failed_turn'], ['dance', 'dance'],
  ['sleep', ''], ['sit', ''], ['worried', ''], ['hot', ''], ['bop', ''],
  ['meeting', ''], ['drink', ''], ['stretch', ''], ['yawn', ''],
];

// Scripted sequences: [delay before this event (ms), sample name].
const SEQUENCES: Record<string, [number, string][]> = {
  'A realistic turn': [[0, 'listening'], [900, 'reading'], [700, 'searching'], [1500, 'typing'], [2500, 'running'],
    [2000, 'error'], [1800, 'typing'], [2200, 'running'], [2400, 'done']],
  'Burst: 5 reads then an edit': [[0, 'reading'], [80, 'reading'], [80, 'reading'], [80, 'reading'], [80, 'reading'], [80, 'typing']],
  'Priority: edit, read, permission': [[0, 'typing'], [100, 'reading'], [100, 'needs_attention']],
  'Subagents: 4 start, 2 stop, turn ends': [[0, 'thinking'], [300, '+clone'], [300, '+clone'], [300, '+clone'], [300, '+clone'],
    [2500, '-clone'], [1200, '-clone'], [1500, 'done']],
};

const CSS = `
body.lab canvas { width: calc(100% - 300px); }
#lab { position: fixed; top: 0; right: 0; bottom: 0; width: 300px; overflow: auto; box-sizing: border-box; padding: 12px 14px;
  background: #15171c; color: #d8dde6; font: 12px/1.4 system-ui, sans-serif; border-left: 1px solid #2a2e37; }
#lab h1 { font-size: 14px; margin: 0 0 2px; } #lab h2 { font-size: 11px; text-transform: uppercase; letter-spacing: .06em;
  color: #8a93a3; margin: 14px 0 6px; font-weight: 600; }
#lab .now { font: 12px ui-monospace, monospace; color: #9fe0b0; min-height: 34px; }
#lab .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
#lab button { background: #232731; color: #e6e9ef; border: 1px solid #343a46; border-radius: 6px; padding: 6px 8px;
  font: inherit; cursor: pointer; text-align: left; }
#lab button:hover { background: #2c313d; } #lab button.on { border-color: #6cc48a; background: #1f3a29; }
#lab button:focus-visible, #lab input:focus-visible { outline: 2px solid #7aa7ff; outline-offset: 1px; }
#lab label { display: flex; align-items: center; gap: 6px; margin: 4px 0; cursor: pointer; }
#lab .row { display: flex; gap: 5px; align-items: center; } #lab .row > * { flex: 1; }
#lab input[type=range] { width: 100%; } #lab .hint { color: #8a93a3; font-size: 11px; margin-top: 4px; }
#lab .wide { grid-column: span 2; }
`;

export function lab(m: Bob) {
  document.head.append(Object.assign(document.createElement('style'), { textContent: CSS }));
  dispatchEvent(new Event('resize'));                          // canvas just got narrower
  const panel = Object.assign(document.createElement('div'), { id: 'lab' });
  document.body.append(panel);
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  };
  const section = (title: string) => panel.appendChild(el('h2', { textContent: title }));
  const check = (text: string, on: boolean, change: (on: boolean) => void) => {
    const box = el('input', { type: 'checkbox', checked: on });
    box.onchange = () => change(box.checked);
    change(on);
    return el('label', {}, box, text);
  };

  panel.append(el('h1', { textContent: 'Bob lab' }));
  const now = panel.appendChild(el('div', { className: 'now' }));

  // States
  section('States');
  let loop = false;
  const stateButtons = new Map<string, HTMLButtonElement>();
  const fire = (sample: string) => {
    if (sample === '+clone') return m.handle({ clone: 'add', agentId: `lab-${Math.random().toString(36).slice(2, 7)}`, session: 'lab' });
    if (sample === '-clone') return m.handle({ clone: 'remove', session: 'lab' });
    const ev = mapHook({ session_id: 'lab', ...(SAMPLES[sample] as object) });
    if (ev) m.handle(ev);
  };
  const choose = (label: string, sample: string) => {
    const state = (sample ? mapHook(SAMPLES[sample] as object)?.state : label) as State;
    if (sample) fire(sample); else m.play(state);
    m.hold(loop ? state : null);
    for (const [l, b] of stateButtons) b.classList.toggle('on', loop && l === label);
  };
  const grid = panel.appendChild(el('div', { className: 'grid' }));
  for (const [label, sample] of STATES) {
    const b = el('button', { textContent: label });
    b.onclick = () => choose(label, sample);
    stateButtons.set(label, b);
    grid.append(b);
  }
  panel.append(check('Loop the chosen state (one-shots replay)', false, (on) => {
    loop = on;
    if (!on) { m.hold(null); for (const b of stateButtons.values()) b.classList.remove('on'); }
  }));
  panel.append(el('div', { className: 'hint', textContent: 'States hold for at least 1.2 s; a click during that time is queued, like real events.' }));

  // Sequences
  section('Event sequences');
  let seqTimers: number[] = [];
  const seqGrid = panel.appendChild(el('div', { className: 'grid' }));
  for (const [name, steps] of Object.entries(SEQUENCES)) {
    const b = el('button', { textContent: name, className: 'wide' });
    b.onclick = () => {
      seqTimers.forEach(clearTimeout);
      m.hold(null);
      let at = 0;
      seqTimers = steps.map(([delay, sample]) => window.setTimeout(() => fire(sample), (at += delay) / m.time.speed));
    };
    seqGrid.append(b);
  }

  // Subagents
  section('Subagent clones');
  const cl = panel.appendChild(el('div', { className: 'row' }));
  const add = el('button', { textContent: '+ add' }), remove = el('button', { textContent: '− remove' }), clear = el('button', { textContent: 'end turn' });
  add.onclick = () => fire('+clone');
  remove.onclick = () => fire('-clone');
  clear.onclick = () => fire('done');
  cl.append(add, remove, clear);

  // Time
  section('Time');
  const speedLabel = el('span', { textContent: 'speed 1×' });
  const speed = el('input', { type: 'range', min: '0.1', max: '1', step: '0.05', value: '1', ariaLabel: 'Animation speed' });
  speed.oninput = () => { m.time.speed = +speed.value; speedLabel.textContent = `speed ${(+speed.value).toFixed(2)}×`; };
  const pause = el('button', { textContent: 'Pause' });
  pause.onclick = () => { m.time.paused = !m.time.paused; pause.textContent = m.time.paused ? 'Resume' : 'Pause'; pause.classList.toggle('on', m.time.paused); };
  panel.append(el('div', { className: 'row' }, speedLabel, pause), speed);

  // Options
  section('Options');
  panel.append(
    check('Listen to live Claude Code events', false, (on) => m.setListen(on)),
    check('Reduced motion', matchMedia('(prefers-reduced-motion: reduce)').matches, (on) => m.setReduced(on)),
    check('Sound (chimes)', false, (on) => { m.prefs.muted = !on; }),
    check('Debug overlay (D)', false, (on) => { document.getElementById('debug')!.hidden = !on; }),
  );

  // Camera
  section('Camera (drag to orbit, scroll to zoom)');
  const pos = (name: string) => m.bones.get(name)!.getWorldPosition(new THREE.Vector3());
  const views: Record<string, () => [THREE.Vector3, number]> = {
    'Full body': () => [new THREE.Vector3(0, 0.98, 0), 5.4],
    'Upper body': () => [pos('upperChest').setX(0), 2.0],
    Hands: () => [pos('lHand').add(pos('rHand')).multiplyScalar(0.5), 1.1],
    Face: () => [pos('head').add(new THREE.Vector3(0, 0.11, 0)), 0.8],
  };
  const cam = panel.appendChild(el('div', { className: 'grid' }));
  for (const [name, view] of Object.entries(views)) {
    const b = el('button', { textContent: name });
    b.onclick = () => {
      const [target, dist] = view();
      m.controls.target.copy(target);
      m.camera.position.set(target.x, target.y + dist * 0.02, target.z + dist);
      m.controls.update();
    };
    cam.append(b);
  }

  // Live readout
  setInterval(() => {
    const t = m.time.now - m.anim.since, len = ONE_SHOT[m.anim.current];
    now.textContent = `${m.anim.current}${m.forced ? ' (looping)' : ''}   ${t.toFixed(1)}s${len ? ` / ${len}s` : ''}\n` +
      `clones: ${m.clones.count}   speed: ${m.time.speed.toFixed(2)}×${m.time.paused ? '   paused' : ''}`;
  }, 100);
  now.style.whiteSpace = 'pre';
}
