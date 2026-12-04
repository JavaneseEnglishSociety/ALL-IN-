// sound.js — all sound effects are synthesised with WebAudio (no audio files,
// nothing autoplays). Ambience is off by default.
import { getPrefs } from './store.js';

let ctx = null;
let master = null;
let amb = null;

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    master = ctx.createGain();
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  master.gain.value = getPrefs().volume ?? 0.7;
  return ctx;
}

function noiseBuffer(c, secs = 1) {
  const b = c.createBuffer(1, c.sampleRate * secs, c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
let nb = null;

function burst(c, t, { dur = 0.05, freq = 2400, q = 1.2, gain = 0.25, type = 'bandpass' } = {}) {
  nb ||= noiseBuffer(c, 1);
  const src = c.createBufferSource();
  src.buffer = nb;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 0.5, dur + 0.02);
}

function tone(c, t, { f = 880, dur = 0.08, type = 'sine', gain = 0.15, slide = 0 } = {}) {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, f * slide), t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

const SFX = {
  click: (c, t) => tone(c, t, { f: 1400, dur: 0.03, type: 'triangle', gain: 0.06 }),
  deal: (c, t) => burst(c, t, { dur: 0.07, freq: 3200, q: 0.8, gain: 0.22 }),
  flip: (c, t) => (burst(c, t, { dur: 0.04, freq: 4200, gain: 0.18 }), burst(c, t + 0.03, { dur: 0.05, freq: 2200, gain: 0.12 })),
  shuffle: (c, t) => {
    for (let i = 0; i < 14; i++) burst(c, t + i * 0.035 + Math.random() * 0.01, { dur: 0.03, freq: 2600 + Math.random() * 1800, gain: 0.12 });
  },
  chip: (c, t) => {
    tone(c, t, { f: 3100, dur: 0.05, type: 'triangle', gain: 0.07 });
    tone(c, t + 0.035, { f: 2600, dur: 0.06, type: 'triangle', gain: 0.06 });
    burst(c, t, { dur: 0.03, freq: 5200, gain: 0.08 });
  },
  chips: (c, t) => {
    for (let i = 0; i < 5; i++) SFX.chip(c, t + i * 0.05 + Math.random() * 0.02);
  },
  win: (c, t) => [523, 659, 784, 1046].forEach((f, i) => tone(c, t + i * 0.09, { f, dur: 0.35, type: 'triangle', gain: 0.09 })),
  lose: (c, t) => [392, 330, 262].forEach((f, i) => tone(c, t + i * 0.12, { f, dur: 0.3, type: 'sine', gain: 0.07 })),
  dice: (c, t) => {
    for (let i = 0; i < 9; i++) burst(c, t + i * 0.045 + Math.random() * 0.02, { dur: 0.025, freq: 1400 + Math.random() * 900, q: 3, gain: 0.2 });
  },
  spin: (c, t) => {
    for (let i = 0; i < 40; i++) burst(c, t + Math.pow(i / 40, 1.8) * 5.5, { dur: 0.015, freq: 5000, q: 4, gain: 0.07 });
  },
  turn: (c, t) => (tone(c, t, { f: 660, dur: 0.12, gain: 0.07 }), tone(c, t + 0.1, { f: 990, dur: 0.16, gain: 0.06 })),
  chat: (c, t) => tone(c, t, { f: 1200, dur: 0.05, type: 'sine', gain: 0.04 }),
  alert: (c, t) => (tone(c, t, { f: 520, dur: 0.2, type: 'square', gain: 0.04 }), tone(c, t + 0.18, { f: 420, dur: 0.25, type: 'square', gain: 0.04 })),
};

export function play(name) {
  if (!getPrefs().sound) return;
  const c = ac();
  if (!c || !SFX[name]) return;
  try {
    SFX[name](c, c.currentTime + 0.01);
  } catch {}
}

/** Quiet room tone: soft filtered noise + occasional distant chips. */
export function setAmbience(on) {
  if (!on) {
    if (amb) {
      amb.src.stop();
      clearInterval(amb.timer);
      amb = null;
    }
    return;
  }
  const c = ac();
  if (!c || amb) return;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c, 4);
  src.loop = true;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 380;
  const g = c.createGain();
  g.gain.value = 0.035;
  src.connect(f).connect(g).connect(master);
  src.start();
  const timer = setInterval(() => {
    if (Math.random() < 0.35 && getPrefs().sound) {
      const t = c.currentTime;
      tone(c, t, { f: 2900 + Math.random() * 500, dur: 0.05, type: 'triangle', gain: 0.012 });
      tone(c, t + 0.04, { f: 2500, dur: 0.05, type: 'triangle', gain: 0.01 });
    }
  }, 2600);
  amb = { src, timer };
}
