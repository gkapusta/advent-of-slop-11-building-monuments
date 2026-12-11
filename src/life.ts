// What moves in on its own: trees, clouds and birds. None of them are cells.
import { AIR, SAND, STONE, VEG, WATER, g, ground, rnd, surface, treeLine } from './world';

export interface Tree {
  x: number;
  y: number; // the ground cell it stands on
  h: number;
  max: number;
  kind: 0 | 1; // broadleaf, spruce
  seed: number;
  age: number;
}

export interface Cloud {
  x: number;
  y: number;
  r: number;
  v: number;
  rain: number; // ticks of rain left
  dry: number; // ticks before it may rain again
  seed: number;
}

export interface Bird {
  dx: number;
  dy: number;
  ph: number;
}

export const trees: Tree[] = [];
export const clouds: Cloud[] = [];
export const birds: Bird[] = [];
export const flock = { x: -40, y: 30, dir: 1, wait: 600 };

/** Ticks a tree has to stand before it is old enough for the plaque. */
export const VENERABLE = 5400;

let occ = new Uint8Array(0);

function plant(x: number, y: number, kind: 0 | 1, max: number, h: number, age: number): void {
  trees.push({ x, y, h, max, kind, seed: (rnd() * 65536) | 0, age });
}

/** The first trees, the clouds and the birds. */
export function settle(): void {
  const { w, sea } = g;
  trees.length = 0;
  clouds.length = 0;
  birds.length = 0;
  const ox = Math.round(w * 0.5 - Math.min(40, w * 0.2));
  plant(ox, surface(ox), 0, 14, 14, VENERABLE * 3);
  for (const [f, hh] of [
    [0.28, 6],
    [0.62, 4],
    [0.7, 8],
    [0.74, 3],
  ] as const) {
    const x = Math.round(w * f);
    plant(x, surface(x), 0, 9 + ((rnd() * 4) | 0), hh, 600);
  }
  const n = Math.max(3, Math.round(w / 75));
  for (let i = 0; i < n; i++) {
    clouds.push({
      x: ((i + rnd() * 0.7) / n) * w,
      y: sea * (0.1 + rnd() * 0.26),
      r: 10 + rnd() * 9,
      v: 0.035 + rnd() * 0.04,
      rain: 0,
      dry: 300 + rnd() * 900,
      seed: (rnd() * 65536) | 0,
    });
  }
  for (let i = 0; i < 6; i++) birds.push({ dx: (i - 2.5) * 6 + rnd() * 3, dy: (rnd() - 0.5) * 12, ph: rnd() * 6 });
  flock.x = -30;
  flock.y = sea * 0.45;
  flock.dir = 1;
  flock.wait = 500;
}

/** After the screen changed size the land moved by this much. */
export function shift(dx: number, dy: number): void {
  for (const t of trees) {
    t.x += dx;
    t.y += dy;
  }
  for (const c of clouds) {
    c.x += dx;
    c.y = g.sea * (0.1 + ((c.seed % 100) / 100) * 0.26);
  }
  flock.y += dy;
}

/** The tree that carries the plaque: the oldest one, if it is old enough. */
export function monument(): Tree | null {
  let best: Tree | null = null;
  for (const t of trees) if (t.age >= VENERABLE && (best === null || t.age > best.age)) best = t;
  return best;
}

/** How hard it is raining, 0 to 1. */
export let raining = 0;

export function step(): void {
  const { w, h, t, age, sea } = g;
  if (occ.length !== w) occ = new Uint8Array(w);
  occ.fill(0);

  for (let i = trees.length - 1; i >= 0; i--) {
    const tr = trees[i]!;
    const under = tr.x >= 0 && tr.x < w && tr.y > 0 && tr.y < h ? t[tr.y * w + tr.x] : AIR;
    // Buried, or standing in two cells of water, a tree is gone. Rain passing through does it no harm.
    const foot = t[(tr.y - 1) * w + tr.x];
    const drowned = foot === WATER && t[(tr.y - 2) * w + tr.x] === WATER;
    if ((under !== SAND && under !== STONE) || foot === SAND || foot === STONE || drowned) {
      trees[i] = trees[trees.length - 1]!;
      trees.pop();
      continue;
    }
    tr.age++;
    tr.h = Math.min(tr.max, tr.h + (tr.max - tr.h) * 0.0012 + 0.002);
    occ[tr.x] = 1;
  }

  // Seeds land where the ground has been at rest for a while, mostly near other trees.
  const line = treeLine();
  if (trees.length < 500) {
    for (let k = 0; k < 3; k++) {
      const x = 3 + ((rnd() * (w - 6)) | 0);
      const y = surface(x);
      if (y <= 0 || y >= sea) continue;
      const i = y * w + x;
      if (t[i] !== SAND || age[i]! < VEG * 3) continue;
      const alt = sea - y;
      if (alt >= line) continue;
      if (occ[x - 2] || occ[x - 1] || occ[x] || occ[x + 1] || occ[x + 2]) continue;
      let near = false;
      for (let d = -12; d <= 12 && !near; d++) near = occ[x + d] === 1;
      if (rnd() > (near ? 0.07 : 0.006)) continue;
      const f = alt / line;
      const kind: 0 | 1 = f > 0.55 || (f > 0.22 && rnd() < (f - 0.22) * 3) ? 1 : 0;
      const stunt = 1 - 0.55 * f * f;
      plant(x, y, kind, Math.max(3, Math.round((kind === 1 ? 9 + rnd() * 7 : 7 + rnd() * 6) * stunt)), 0.6, 0);
      occ[x] = 1;
    }
  }

  let wet = 0;
  for (const c of clouds) {
    c.x += c.v;
    if (c.x - c.r * 1.6 > w) {
      c.x = -c.r * 1.6;
      c.y = sea * (0.1 + rnd() * 0.26);
    }
    if (c.rain > 0) {
      c.rain--;
      wet++;
      if (rnd() < 0.3) {
        const x = Math.round(c.x + (rnd() * 2 - 1) * c.r);
        const y = Math.round(c.y) + 2;
        if (x > 1 && x < w - 2 && y > 0 && y < h && t[y * w + x] === AIR) {
          t[y * w + x] = WATER;
          g.aux[y * w + x] = (rnd() * 2) | 0;
        }
      }
    } else if (c.dry > 0) c.dry--;
    else {
      // Clouds let go over land, and sooner over high land.
      const x = Math.round(c.x);
      if (x > 2 && x < w - 3) {
        const alt = sea - ground(x);
        if (alt > 1 && rnd() < 0.002 + (alt / sea) * 0.012) {
          c.rain = 260 + rnd() * 420;
          c.dry = 900 + rnd() * 1500;
        }
      }
    }
  }
  raining += ((wet > 0 ? 1 : 0) - raining) * 0.02;

  if (flock.wait > 0) {
    flock.wait--;
    if (flock.wait <= 0) {
      flock.dir = rnd() < 0.5 ? 1 : -1;
      flock.x = flock.dir === 1 ? -25 : w + 25;
      flock.y = sea * (0.2 + rnd() * 0.45);
    }
  } else {
    flock.x += flock.dir * 0.33;
    flock.y += Math.sin(g.tick * 0.008) * 0.03;
    if (flock.x < -30 || flock.x > w + 30) flock.wait = 400 + rnd() * 1200;
  }
}
