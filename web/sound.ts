import type { State } from '../server/events';

// Tiny synthesized chimes (no audio files). Frequencies in Hz, played in sequence.
const TUNES: Partial<Record<State, number[]>> = {
  needs_attention: [880, 1175],
  done: [660, 880, 1320],
  error: [330, 247],
  failed_turn: [392, 311, 247],
};

let ctx: AudioContext | undefined;

export function chime(state: State) {
  const notes = TUNES[state];
  if (!notes) return;
  ctx ??= new AudioContext();
  notes.forEach((f, i) => {
    const t = ctx!.currentTime + i * 0.11;
    const osc = ctx!.createOscillator(), gain = ctx!.createGain();
    osc.type = 'sine';
    osc.frequency.value = f;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.15, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    osc.connect(gain).connect(ctx!.destination);
    osc.start(t);
    osc.stop(t + 0.26);
  });
}
