import { settings } from './settings.ts';

// Every sound is synthesised, so there are no audio files to load and nothing is needed from the network.
let ctx: AudioContext | null = null, out: GainNode | null = null, musicTimer: ReturnType<typeof setInterval> | null = null, step = 0;
function audio() {
  if (!ctx) { try { ctx = new AudioContext(); out = ctx.createGain(); out.connect(ctx.destination); } catch { return null; } }
  if (ctx.state === 'suspended') void ctx.resume();
  out!.gain.value = settings.get().volume; return ctx;
}
function tone(freq: number, at: number, len: number, type: OscillatorType = 'triangle', vol = 0.2, to = freq) {
  const c = audio(); if (!c) return; const o = c.createOscillator(), g = c.createGain(), t0 = c.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(freq, t0); if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, t0 + len);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
  o.connect(g).connect(out!); o.start(t0); o.stop(t0 + len + 0.02);
}
function paper(at: number, len = 0.07, freq = 2400, vol = 0.35) {
  const c = audio(); if (!c) return; const n = Math.ceil(c.sampleRate * len), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8; g.gain.value = vol; s.connect(f).connect(g).connect(out!); s.start(c.currentTime + at);
}
const SOUNDS = {
  tap: () => tone(520, 0, 0.05, 'square', 0.04), deal: () => { for (let i = 0; i < 7; i++) paper(i * 0.07, 0.05, 3000, 0.22); },
  play: () => { paper(0, 0.09, 1600, 0.5); tone(180, 0, 0.09, 'sine', 0.25, 90); }, draw: () => paper(0, 0.08, 3200, 0.3),
  turn: () => { tone(660, 0, 0.1); tone(880, 0.09, 0.16); }, skip: () => tone(400, 0, 0.22, 'sawtooth', 0.09, 160), reverse: () => { tone(300, 0, 0.14, 'triangle', 0.18, 600); tone(600, 0.13, 0.16, 'triangle', 0.18, 300); },
  hit: () => { tone(150, 0, 0.28, 'square', 0.12, 60); paper(0, 0.14, 700, 0.4); }, uno: () => { tone(523, 0, 0.12, 'square', 0.1); tone(784, 0.11, 0.12, 'square', 0.1); tone(1047, 0.22, 0.3, 'square', 0.12); },
  caught: () => { tone(330, 0, 0.14, 'sawtooth', 0.1); tone(247, 0.13, 0.3, 'sawtooth', 0.1); }, win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.11, 0.34, 'triangle', 0.24)),
  lose: () => [392, 349, 311, 262].forEach((f, i) => tone(f, i * 0.17, 0.36, 'triangle', 0.16)), chat: () => tone(740, 0, 0.07, 'sine', 0.12), error: () => tone(200, 0, 0.14, 'square', 0.07, 150), tick: () => tone(1000, 0, 0.035, 'square', 0.05),
};
export type Sound = keyof typeof SOUNDS;
export const play = (s: Sound) => { if (settings.get().sound && document.visibilityState === 'visible') SOUNDS[s](); };
export const buzz = (pattern: number | number[] = 12) => { if (settings.get().haptics) navigator.vibrate?.(pattern); };

/** A quiet four-chord loop. Off unless the player asks for it. */
const CHORDS = [[220, 262, 330], [175, 220, 262], [262, 330, 392], [196, 247, 294]];
export function syncMusic() {
  const on = settings.get().music && document.visibilityState === 'visible';
  if (on && !musicTimer) musicTimer = setInterval(() => { const c = CHORDS[(step >> 3) % 4]!; if (step % 8 === 0) tone(c[0]! / 2, 0, 1.7, 'sine', 0.09); if (step % 2 === 0 || step % 7 === 3) tone(c[step % 3]! * (step % 5 === 0 ? 2 : 1), 0, 0.42, 'triangle', 0.035); step++; }, 230);
  else if (!on && musicTimer) { clearInterval(musicTimer); musicTimer = null; }
}
settings.sub(syncMusic); document.addEventListener('visibilitychange', syncMusic);
// Browsers only allow sound after the first touch or key press.
addEventListener('pointerdown', () => { if (settings.get().sound || settings.get().music) { audio(); syncMusic(); } }, { once: true });
