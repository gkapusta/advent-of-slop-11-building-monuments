// Stone on stone, surf, rain and a bird. All of it is filtered noise and sine waves.
let ac: AudioContext | null = null;
let out: GainNode | null = null;
let noise: AudioBuffer | null = null;
let rainGain: GainNode | null = null;
let on = true;
let lastClack = 0;
let lastRumble = 0;

function loop(c: AudioContext, type: BiquadFilterType, freq: number, dest: AudioNode): void {
  const s = c.createBufferSource();
  s.buffer = noise;
  s.loop = true;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  s.connect(f).connect(dest);
  s.start();
}

export function wake(): void {
  if (ac !== null) {
    if (ac.state === 'suspended') void ac.resume();
    return;
  }
  const c = new AudioContext();
  ac = c;
  out = c.createGain();
  out.gain.value = on ? 1 : 0;
  out.connect(c.destination);
  noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  // Surf: low noise that swells every nine seconds or so.
  const surf = c.createGain();
  surf.gain.value = 0.05;
  surf.connect(out);
  const lfo = c.createOscillator();
  lfo.frequency.value = 0.11;
  const depth = c.createGain();
  depth.gain.value = 0.03;
  lfo.connect(depth).connect(surf.gain);
  lfo.start();
  loop(c, 'lowpass', 420, surf);

  rainGain = c.createGain();
  rainGain.gain.value = 0;
  rainGain.connect(out);
  loop(c, 'highpass', 3200, rainGain);
}

export function setOn(v: boolean): void {
  on = v;
  if (ac !== null && out !== null) out.gain.setTargetAtTime(v ? 1 : 0, ac.currentTime, 0.03);
}

function burst(type: BiquadFilterType, freq: number, q: number, peak: number, len: number): void {
  if (ac === null || out === null) return;
  const t = ac.currentTime;
  const s = ac.createBufferSource();
  s.buffer = noise;
  const f = ac.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const e = ac.createGain();
  e.gain.setValueAtTime(peak, t);
  e.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(f).connect(e).connect(out);
  s.start(t, Math.random() * 1.5);
  s.stop(t + len + 0.02);
}

/** A block set down. */
export function clack(): void {
  if (ac === null || out === null) return;
  const t = ac.currentTime;
  if (t - lastClack < 0.075) return;
  lastClack = t;
  burst('bandpass', 1500 + Math.random() * 1400, 3, 0.3, 0.05);
  const o = ac.createOscillator();
  o.frequency.setValueAtTime(190 + Math.random() * 60, t);
  o.frequency.exponentialRampToValueAtTime(90, t + 0.06);
  const e = ac.createGain();
  e.gain.setValueAtTime(0.16, t);
  e.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  o.connect(e).connect(out);
  o.start(t);
  o.stop(t + 0.09);
}

/** Rock coming down. n is how much of it. */
export function rumble(n: number): void {
  if (ac === null) return;
  const t = ac.currentTime;
  if (t - lastRumble < 0.22) return;
  lastRumble = t;
  burst('lowpass', 170, 0.7, Math.min(0.6, 0.12 + n / 400), 0.6);
}

export function rain(v: number): void {
  if (ac === null || rainGain === null) return;
  rainGain.gain.setTargetAtTime(v * 0.035, ac.currentTime, 0.4);
}

export function chirp(): void {
  if (ac === null || out === null) return;
  let t = ac.currentTime;
  const base = 2600 + Math.random() * 1400;
  const n = 2 + ((Math.random() * 3) | 0);
  for (let i = 0; i < n; i++) {
    const o = ac.createOscillator();
    o.frequency.setValueAtTime(base * (0.9 + Math.random() * 0.2), t);
    o.frequency.exponentialRampToValueAtTime(base * (1.15 + Math.random() * 0.3), t + 0.06);
    const e = ac.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.exponentialRampToValueAtTime(0.035, t + 0.012);
    e.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    o.connect(e).connect(out);
    o.start(t);
    o.stop(t + 0.1);
    t += 0.09 + Math.random() * 0.05;
  }
}
