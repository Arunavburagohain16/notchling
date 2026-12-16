import type { State } from '../server/events';

// Line icons (24×24, stroked white) for the badge at the start of each message.
const ICONS: Partial<Record<State, string>> = {
  listening: 'M6 12h.01M12 12h.01M18 12h.01',                                   // … (heard you)
  reading: 'M10.5 16a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM15 15l4.5 4.5',      // magnifier
  typing: 'M5 19h3.5L18.5 9 15 5.5 5 15.5V19zM13 7.5l3.5 3.5',                  // pencil
  running: 'M5.5 7.5 10 12l-4.5 4.5M12.5 17h6',                                 // terminal prompt
  thinking: 'M12 4.5l1.6 4.4 4.4 1.6-4.4 1.6L12 16.5l-1.6-4.4L6 10.5l4.4-1.6zM18 16l.6 1.4L20 18l-1.4.6L18 20l-.6-1.4L16 18l1.4-.6z', // sparkles
  done: 'M5.5 12.5l4 4L18.5 7.5',                                               // check
  needs_attention: 'M12 5.5v8M12 18.5h.01',                                     // !
  error: 'M7.5 7.5l9 9M16.5 7.5l-9 9',                                          // ×
  failed_turn: 'M7.5 7.5l9 9M16.5 7.5l-9 9',
  sleep: 'M18.5 14.5A7 7 0 0 1 9.5 5.5a7 7 0 1 0 9 9z',                       // moon
  meeting: 'M12 19.5a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM12 8v4l2.5 2',   // clock
  drink: 'M7 5h10l-1.2 14h-7.6zM7.4 9.5h9.2',                                 // glass
  stretch: 'M12 5.5h.01M7 9l5 1.5L17 9M12 10.5V15l-2.5 4.5M12 15l2.5 4.5',     // figure, arms out
  yawn: 'M18.5 14.5A7 7 0 0 1 9.5 5.5a7 7 0 1 0 9 9z',                         // moon
  dance: 'M9.5 17V6.5l9-2V15M9.5 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM18.5 15a2 2 0 1 1-4 0 2 2 0 0 1 4 0z', // music
};
const SVG = 'http://www.w3.org/2000/svg';

const BOLT = 'M13 3.5 6 13h5.5L10.5 20.5 18 11h-5.5z';   // done instantly, no model

/** Message = coloured badge (session colour, state icon) + text (+ small grey meta). Text goes in via textContent, never HTML. */
export function fillBubble(el: HTMLElement, text: string, color: string, state?: State, meta?: string, icon?: 'bolt') {
  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.style.setProperty('--dot', color);
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', icon === 'bolt' ? BOLT : (state && ICONS[state]) || 'M12 12h.01');
  svg.append(path);
  badge.append(svg);
  const tx = document.createElement('span');
  tx.className = 'tx';
  tx.textContent = text;
  el.replaceChildren(badge, tx);
  if (meta) el.append(Object.assign(document.createElement('small'), { className: 'meta', textContent: meta }));
}
