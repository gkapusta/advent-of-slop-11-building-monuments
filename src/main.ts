import './style.css';
import { STONE, SAND, g, build, paint, release, rnd, step } from './world';
import * as life from './life';
import { daylight, draw, fit } from './render';
import * as sound from './sound';

function el<T extends HTMLElement>(sel: string): T {
  const e = document.querySelector<T>(sel);
  if (e === null) throw new Error(`Missing ${sel} in index.html`);
  return e;
}

const cv = el<HTMLCanvasElement>('#land');
const ctx = cv.getContext('2d');
if (ctx === null) throw new Error('No 2D canvas');
const sign = el<HTMLElement>('#sign');
const hint = el<HTMLElement>('#hint');
const soundBtn = el<HTMLButtonElement>('#sound');

const BRUSH = 3;
// Seconds for the sun to go round once, at the speed of a hand at work.
const DAY = 240;
let cell = 4;
let day = 0.07;

function resize(): void {
  cell = Math.max(3, Math.min(6, Math.round(Math.sqrt((innerWidth * innerHeight) / 75000))));
  const w = Math.ceil(innerWidth / cell);
  const h = Math.ceil(innerHeight / cell);
  if (w === g.w && h === g.h) return;
  const first = g.w === 0;
  const { dx, dy } = build(w, h);
  if (first) life.settle();
  else life.shift(dx, dy);
  cv.width = w;
  cv.height = h;
  cv.style.width = `${w * cell}px`;
  cv.style.height = `${h * cell}px`;
  fit();
}

// Drawing granite.
let down = false;
// Left alone, time runs up to four times faster.
let idle = 0;
let lastX = 0;
let lastY = 0;
let ghost: { x: number; y: number; r: number } | null = null;

function at(e: PointerEvent): { x: number; y: number } {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) / cell, y: (e.clientY - r.top) / cell };
}

function stroke(x0: number, y0: number, x1: number, y1: number): void {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  let laid = 0;
  for (let i = 0; i <= n; i++) laid += paint(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, BRUSH);
  if (laid > 0) sound.clack();
}

cv.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  cv.setPointerCapture(e.pointerId);
  sound.wake();
  hint.classList.add('gone');
  const p = at(e);
  down = true;
  lastX = p.x;
  lastY = p.y;
  ghost = null;
  stroke(p.x, p.y, p.x, p.y);
});
cv.addEventListener('pointermove', (e) => {
  const p = at(e);
  if (down) {
    stroke(lastX, lastY, p.x, p.y);
    lastX = p.x;
    lastY = p.y;
  } else if (e.pointerType === 'mouse') ghost = { x: p.x, y: p.y, r: BRUSH };
});
function up(): void {
  down = false;
  release();
}
cv.addEventListener('pointerup', up);
cv.addEventListener('pointercancel', up);
cv.addEventListener('pointerleave', () => {
  ghost = null;
});

soundBtn.addEventListener('click', () => {
  const off = soundBtn.getAttribute('aria-pressed') === 'true';
  soundBtn.setAttribute('aria-pressed', off ? 'false' : 'true');
  soundBtn.textContent = off ? 'sound off' : 'sound on';
  sound.setOn(!off);
  if (!off) sound.wake();
});

function tick(): void {
  step();
  life.step();
  day = (day + 1 / (60 * DAY)) % 1;
  if (g.fell > 30 && !down) sound.rumble(g.fell);
  if ((g.tick & 15) === 0) sound.rain(life.raining);
  if (life.trees.length > 3 && daylight(day) > 0.5 && rnd() < 0.004) sound.chirp();
}

function place(): void {
  const m = life.monument();
  if (m === null) {
    sign.hidden = true;
    return;
  }
  sign.hidden = false;
  sign.style.left = `${(m.x + 0.5) * cell}px`;
  sign.style.top = `${(m.y - 3) * cell}px`;
}

let drawMs = 0;
let then = performance.now();
let owed = 0;
function frame(now: number): void {
  const then0 = Math.max(then, now - 100);
  owed += now - then0;
  then = now;
  let n = 0;
  idle = down ? 0 : idle + (now - then0) / 1000;
  const speed = 1 + 3 * Math.max(0, Math.min(1, (idle - 6) / 14));
  owed *= speed;
  while (owed >= 1000 / 60 && n < 10) {
    tick();
    owed -= 1000 / 60;
    n++;
  }
  if (owed > 100) owed = 0;
  owed /= speed;
  const t0 = performance.now();
  draw(ctx!, day, ghost);
  drawMs += (performance.now() - t0 - drawMs) * 0.05;
  place();
  requestAnimationFrame(frame);
}

resize();
addEventListener('resize', resize);
const params = new URLSearchParams(location.search);
const ff = Number(params.get('ff') ?? 0);
for (let i = 0; i < Math.min(60000, ff); i++) tick();
requestAnimationFrame(frame);

// For tests: run the clock forward, lay stone, look at the numbers.
Object.assign(window, {
  __land: {
    run(n: number): void {
      for (let i = 0; i < n; i++) tick();
    },
    block(x0: number, y0: number, x1: number, y1: number): void {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) paint(x, y, 0.5);
      release();
    },
    setDay(v: number): void {
      day = v;
    },
    state(): object {
      let stone = 0;
      let sand = 0;
      let top = g.h;
      for (let i = 0; i < g.t.length; i++) {
        const c = g.t[i];
        if (c === STONE) stone++;
        if (c === SAND) sand++;
        if ((c === STONE || c === SAND) && top === g.h) top = Math.floor(i / g.w);
      }
      return { w: g.w, h: g.h, sea: g.sea, tick: g.tick, stone, sand, peak: g.sea - top, trees: life.trees.length, day, cell, drawMs };
    },
  },
});
