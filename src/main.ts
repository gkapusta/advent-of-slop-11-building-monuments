import './style.css';
import { STONE, SAND, YEAR, g, build, erect, phase, rnd, site, step, years } from './world';
import * as life from './life';
import { census, daylight, draw, fit } from './render';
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
const sign2 = el<HTMLElement>('#sign2');
const yearEl = el<HTMLElement>('#year');
const soundBtn = el<HTMLButtonElement>('#sound');
const speedBtns = [...document.querySelectorAll<HTMLButtonElement>('#speed button')];

// Years before the temple itself is old and green enough for a plaque.
const LISTED = 15;
let cell = 4;
let speed = 3;
let day = 0.07;

function resize(): void {
  cell = Math.max(3, Math.min(6, Math.round(Math.sqrt((innerWidth * innerHeight) / 75000))));
  const w = Math.ceil(innerWidth / cell);
  const h = Math.ceil(innerHeight / cell);
  if (w === g.w && h === g.h) return;
  const first = g.w === 0;
  const { dx, dy } = build(w, h);
  if (first) {
    erect();
    life.settle();
  } else life.shift(dx, dy);
  cv.width = w;
  cv.height = h;
  cv.style.width = `${w * cell}px`;
  cv.style.height = `${h * cell}px`;
  fit();
}

for (const b of speedBtns) {
  b.addEventListener('click', () => {
    speed = Number(b.dataset.speed);
    for (const o of speedBtns) o.setAttribute('aria-pressed', o === b ? 'true' : 'false');
  });
}

// A browser plays nothing before a click, so the sound starts off.
let soundOn = false;
soundBtn.addEventListener('click', () => {
  soundOn = !soundOn;
  soundBtn.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
  soundBtn.textContent = soundOn ? 'sound on' : 'sound off';
  sound.setOn(soundOn);
  if (soundOn) sound.wake();
});

function tick(): void {
  step();
  life.step();
  if (g.fell > 30 || life.fallen > 10) sound.rumble(Math.max(g.fell, life.fallen * 4));
  if ((g.tick & 15) === 0) sound.rain(life.raining);
  const p = phase();
  if (p < 0.6 && life.trees.length > 3 && daylight(day, p) > 0.5 && rnd() < 0.004) sound.chirp();
}

let shown = -1;
function place(): void {
  const m = life.monument();
  sign.hidden = m === null;
  if (m !== null) {
    sign.style.left = `${Math.max(50, Math.min(innerWidth - 50, (m.x + 0.5) * cell))}px`;
    sign.style.top = `${(m.y - 3) * cell}px`;
  }
  sign2.hidden = years() < LISTED;
  sign2.style.left = `${(site.cx + 0.5) * cell}px`;
  sign2.style.top = `${(site.base - 5) * cell}px`;
  const y = Math.floor(years());
  if (y !== shown) {
    shown = y;
    yearEl.textContent = `year ${y}`;
  }
}

let then = performance.now();
let owed = 0;
function frame(now: number): void {
  const dt = Math.min(100, now - then);
  then = now;
  owed += dt * speed;
  const t0 = performance.now();
  let n = 0;
  // As many ticks as the speed asks for, fewer if the machine is slow.
  while (owed >= 1000 / 60 && n < 24 && performance.now() - t0 < 14) {
    tick();
    owed -= 1000 / 60;
    n++;
  }
  if (owed > 200) owed = 0;
  // The sun goes round faster at higher speeds, but not so fast that it flickers.
  day = (day + dt / 1000 / (40 / Math.sqrt(speed))) % 1;
  draw(ctx!, day);
  place();
  requestAnimationFrame(frame);
}

resize();
addEventListener('resize', resize);
const ff = Number(new URLSearchParams(location.search).get('ff') ?? 0);
for (let i = 0; i < Math.min(200, ff) * YEAR; i++) tick();
requestAnimationFrame(frame);

// For tests: run the clock forward and look at the numbers.
Object.assign(window, {
  __land: {
    run(n: number): void {
      for (let i = 0; i < n; i++) tick();
    },
    setDay(v: number): void {
      day = v;
    },
    state(): object {
      let stone = 0;
      let sand = 0;
      let green = 0;
      let top = g.h;
      for (let i = 0; i < g.t.length; i++) {
        const c = g.t[i];
        if (c === STONE) stone++;
        if (c === SAND) sand++;
        if (g.green[i]! > 0) green++;
        if ((c === STONE || c === SAND) && top === g.h) top = Math.floor(i / g.w);
      }
      return {
        w: g.w,
        h: g.h,
        sea: g.sea,
        year: +years().toFixed(2),
        stone,
        sand,
        green,
        peak: g.sea - top,
        trees: life.trees.length,
        beasts: census(),
        speed,
        cell,
      };
    },
  },
});
