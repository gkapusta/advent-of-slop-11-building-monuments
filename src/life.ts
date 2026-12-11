// What moves in on its own: creeper, trees, animals, clouds and snow. It also sets off the cracks and the falls,
// because they come with the years.
import {
  AIR,
  SAND,
  STONE,
  VEG,
  WATER,
  YEAR,
  bite,
  crack,
  g,
  ground,
  hollow,
  noise,
  phase,
  progress,
  rnd,
  shed,
  site,
  snowAbove,
  surface,
  survey,
  years,
} from './world';

export const OAK = 0;
export const SPRUCE = 1;
export const BUSH = 2;
export const BIRCH = 3;

export interface Tree {
  x: number;
  y: number; // the ground cell it stands on
  h: number;
  max: number; // as tall as it can be this year
  kind: number;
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

export const DEER = 0;
export const BOAR = 1;
export const FOX = 2;
export const HARE = 3;

export interface Beast {
  kind: number;
  x: number;
  y: number; // the ground cell under it
  dir: 1 | -1;
  wait: number; // ticks it stands still
}

export const trees: Tree[] = [];
export const clouds: Cloud[] = [];
export const birds: Bird[] = [];
export const beasts: Beast[] = [];
export const flakes: { x: number; y: number; vx: number }[] = [];
export const debris: { x: number; y: number; vx: number; vy: number }[] = [];
export const flock = { x: -40, y: 30, dir: 1, wait: 600 };

/** Ticks a tree has to stand before it is old enough for the plaque. */
export const VENERABLE = YEAR * 4;

// Pace of each animal, in cells a tick, the year from which it shows up, and how many there are at first.
// Nobody keeps their numbers down, so there is one more of each every few years.
const PACE = [0.05, 0.04, 0.08, 0.1];
const FROM = [3, 5, 2, 0.4];
const FEW = [2, 2, 1, 3];
const MANY = [8, 7, 3, 9];

let occ = new Uint8Array(0);
// The height of the tallest tree within five columns of each column.
let canopy = new Float32Array(0);

function plant(x: number, y: number, kind: number, max: number, h: number, age: number): void {
  trees.push({ x, y, h, max, kind, seed: (rnd() * 65536) | 0, age });
}

/** The first trees, the clouds and the birds. */
export function settle(): void {
  const { w, sea } = g;
  trees.length = 0;
  clouds.length = 0;
  birds.length = 0;
  beasts.length = 0;
  flakes.length = 0;
  debris.length = 0;
  // An old oak beside the temple, and a few young trees around it.
  const ox = site.x0 - 9;
  if (surface(ox) < sea) plant(ox, surface(ox), OAK, 14, 14, VENERABLE * 3);
  for (const [x, hh] of [
    [site.x0 - 20, 6],
    [site.x1 + 6, 4],
    [site.x1 + 14, 8],
    [site.x1 + 21, 3],
  ] as const) {
    if (x > 2 && x < w - 3 && surface(x) < sea) plant(x, surface(x), OAK, 9 + ((rnd() * 4) | 0), hh, 600);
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
  for (const b of beasts) {
    b.x += dx;
    b.y += dy;
  }
  for (const c of clouds) {
    c.x += dx;
    c.y = g.sea * (0.1 + ((c.seed % 100) / 100) * 0.26);
  }
  flakes.length = 0;
  debris.length = 0;
  flock.y += dy;
}

/** The tree that carries the plaque: the oldest one, if it is old enough. */
export function monument(): Tree | null {
  let best: Tree | null = null;
  for (const t of trees) if (t.kind !== BUSH && t.age >= VENERABLE && (best === null || t.age > best.age)) best = t;
  return best;
}

/** A tower has a nest while its top is stone. Storks are on it from spring to the end of summer. */
export function nestOn(x: number): boolean {
  return years() > 0.6 && g.t[ground(x) * g.w + x] === STONE;
}
export function storksHome(): boolean {
  const p = phase();
  return p > 0.05 && p < 0.56;
}

/** How hard it is raining, 0 to 1. */
export let raining = 0;
/** How much stone went to dust in the last tick. */
export let fallen = 0;

// Where creeper likes it. It takes the best places first and the rest over the years.
function habitat(x: number, y: number): number {
  return 0.62 * noise(x, y, 16, 1) + 0.38 * noise(x, y, 6, 2) + ((g.sea - y) / g.sea) * 0.2;
}

// Creeper here has stone to hold on to.
function holds(i: number): boolean {
  const { w, t } = g;
  return t[i] === STONE || (t[i] === AIR && (t[i - 1] === STONE || t[i + 1] === STONE || t[i + w] === STONE || t[i - w] === STONE));
}

// A strand may hang in the air up to seven cells below creeper that holds on.
function hangs(i: number): boolean {
  const { w, t, green } = g;
  if (t[i] !== AIR) return false;
  for (let k = 1; k <= 7; k++) {
    const j = i - k * w;
    if (j < 0 || green[j] === 0) return false;
    if (holds(j)) return true;
  }
  return false;
}

function creep(p: number, yrs: number): void {
  const { w, t, age, aux, green, sea } = g;
  // It grows from spring to early autumn.
  const vigour = p < 0.25 ? 1 : p < 0.5 ? 0.8 : p < 0.68 ? 0.3 : 0;
  // It also takes the walls at an even pace: a fifth of them at first, all of them by year 35.
  const cover = 0.22 + 0.8 * Math.min(1, yrs / 35);
  const n = (w * sea) / 40;
  for (let k = 0; k < n; k++) {
    const x = 1 + ((rnd() * (w - 2)) | 0);
    const y = 1 + ((rnd() * (sea - 1)) | 0);
    const i = y * w + x;
    const wall = holds(i);
    const v = green[i]!;
    if (v > 0) {
      if (!wall && !hangs(i)) green[i] = 0;
      else if (vigour > 0 && v < 248) green[i] = v + 8;
      continue;
    }
    if (vigour === 0) continue;
    if (!wall) {
      // Strands let themselves down from ledges, in some columns.
      if ((x * 7 + 3) % 5 < 2 && green[i - w]! > 60 && hangs(i) && rnd() < 0.2 * vigour) green[i] = 1;
      continue;
    }
    if (habitat(x, y) > cover) continue;
    const c = t[i];
    let chance = 0;
    if (green[i + w]! > 0 || green[i + w - 1]! > 0 || green[i + w + 1]! > 0 || green[i - 1]! > 0 || green[i + 1]! > 0) chance = 0.6;
    else if (green[i - w]! > 0) chance = 0.2;
    else if (
      (t[i + w] === SAND && age[i + w]! > VEG) ||
      (t[i - 1] === SAND && age[i - 1]! > VEG) ||
      (t[i + 1] === SAND && age[i + 1]! > VEG)
    )
      chance = 0.4;
    else if (c === AIR && t[i + w] === STONE && age[i + w]! > 150) chance = 0.01;
    else if (c === STONE && (aux[i]! & 64) !== 0) chance = 0.05;
    if (rnd() < chance * vigour) green[i] = 1;
  }
}

function forest(p: number, fury: number): void {
  const { w, h, t, age, green, sea } = g;
  if (occ.length !== w) {
    occ = new Uint8Array(w);
    canopy = new Float32Array(w);
  }
  occ.fill(0);
  canopy.fill(0);
  for (const tr of trees) {
    for (let c = Math.max(0, tr.x - 5); c <= Math.min(w - 1, tr.x + 5); c++) {
      if (tr.h > canopy[c]!) canopy[c] = tr.h;
    }
  }
  // An oak in the open ends up this tall. The other kinds stay under it.
  const giant = Math.min(sea * 0.45, w * 0.2);
  for (let i = trees.length - 1; i >= 0; i--) {
    const tr = trees[i]!;
    let under = tr.x >= 0 && tr.x < w && tr.y > 0 && tr.y < h ? t[tr.y * w + tr.x] : AIR;
    // When the ground sinks, the tree goes down with it.
    while (under === AIR && tr.y < h - 2) {
      tr.y++;
      under = t[tr.y * w + tr.x];
    }
    // When rubble or a block lands on its foot, it comes up through it, if that is no more than ten cells.
    if (t[(tr.y - 1) * w + tr.x] === SAND || t[(tr.y - 1) * w + tr.x] === STONE) {
      for (let k = 1; k <= 10 && tr.y - k > 1; k++) {
        const c = t[(tr.y - k) * w + tr.x];
        if ((c === SAND || c === STONE) && t[(tr.y - k - 1) * w + tr.x] === AIR) {
          tr.y -= k;
          under = c;
          break;
        }
      }
    }
    // Buried deeper than that, in two cells of water or in the sea, a tree is gone.
    const foot = t[(tr.y - 1) * w + tr.x];
    const drowned = foot === WATER && t[(tr.y - 2) * w + tr.x] === WATER;
    if ((under !== SAND && under !== STONE) || foot === SAND || foot === STONE || drowned) {
      trees[i] = trees[trees.length - 1]!;
      trees.pop();
      continue;
    }
    tr.age++;
    if (p < 0.6) {
      // Nothing prunes them. A tree that stands in the light may be three cells taller every year. One
      // that stands under a taller neighbour grows slowly and not as high, and makes the understory.
      const limit = giant * (tr.kind === BUSH ? 0.1 : tr.kind === BIRCH ? 0.45 : tr.kind === SPRUCE ? 0.8 : 1);
      const lit = tr.h >= canopy[tr.x]! - 1;
      if (tr.max < limit * (lit ? 1 : 0.4)) tr.max += lit ? 0.004 : 0.0012;
      tr.h = Math.min(tr.max, tr.h + (tr.max - tr.h) * 0.0025 + 0.003);
    }
    // Roots split the stone they stand on.
    if (under === STONE && rnd() < (1.2 + 5 * fury) / YEAR) crack(tr.y * w + tr.x);
    occ[tr.x] = tr.kind === BUSH ? 2 : 1;
  }
  // Seeds land in spring and summer: on ground that has been at rest for a while, and on roofs that have gone
  // green or grey. Mostly near other trees.
  if (p > 0.5 || trees.length >= 420) return;
  for (let k = 0; k < 5; k++) {
    const x = 3 + ((rnd() * (w - 6)) | 0);
    const y = surface(x);
    if (y <= 2 || y >= sea) continue;
    const i = y * w + x;
    const roof = t[i] === STONE;
    if (roof ? age[i]! < 150 && green[i - w] === 0 : t[i] !== SAND || age[i]! < VEG * 3) continue;
    if (occ[x - 1] || occ[x] || occ[x + 1]) continue;
    const roomy = !occ[x - 2] && !occ[x + 2];
    let near = false;
    for (let d = -12; d <= 12 && !near; d++) near = occ[x + d] === 1;
    if (rnd() > (roof ? 0.08 : near ? 0.12 : 0.012)) continue;
    const r = rnd();
    if (roof) {
      if (r < 0.45 || !roomy) plant(x, y, BUSH, 2 + rnd() * 2, 0.6, 0);
      else if (r < 0.75) plant(x, y, BIRCH, 5 + rnd() * 4, 0.6, 0);
      else plant(x, y, OAK, 5 + rnd() * 4, 0.6, 0);
    } else if (r < 0.28 || !roomy) plant(x, y, BUSH, 2 + rnd() * 2.5, 0.6, 0);
    else if (r < 0.5) plant(x, y, BIRCH, 8 + rnd() * 5, 0.6, 0);
    else if (r < 0.64) plant(x, y, SPRUCE, 9 + rnd() * 7, 0.6, 0);
    else plant(x, y, OAK, 7 + rnd() * 6, 0.6, 0);
    occ[x] = 1;
  }
}

function weather(p: number): void {
  const { w, h, t, sea } = g;
  // Snow instead of rain while it lies as low as the clouds.
  const cold = snowAbove(p) < 0.6;
  let wet = 0;
  for (const c of clouds) {
    c.x += c.v;
    if (c.x - c.r * 1.6 > w) {
      c.x = -c.r * 1.6;
      c.y = sea * (0.1 + rnd() * 0.26);
    }
    if (c.rain > 0) {
      c.rain--;
      if (!cold) wet++;
      if (rnd() < (cold ? 0.2 : 0.3)) {
        const x = Math.round(c.x + (rnd() * 2 - 1) * c.r);
        const y = Math.round(c.y) + 2;
        if (x > 1 && x < w - 2 && y > 0 && y < h && t[y * w + x] === AIR) {
          if (cold) {
            if (flakes.length < 400) flakes.push({ x, y, vx: (rnd() - 0.5) * 0.1 });
          } else {
            t[y * w + x] = WATER;
            g.aux[y * w + x] = (rnd() * 2) | 0;
          }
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
          c.dry = (cold ? 200 : 900) + rnd() * (cold ? 500 : 1500);
        }
      }
    }
  }
  raining += ((wet > 0 ? 1 : 0) - raining) * 0.02;
  for (let i = flakes.length - 1; i >= 0; i--) {
    const f = flakes[i]!;
    f.y += 0.22;
    f.x += f.vx + Math.sin(g.tick * 0.05 + i) * 0.05;
    const fx = Math.round(f.x);
    const fy = Math.round(f.y);
    if (fx < 0 || fx >= w || fy >= h || t[fy * w + fx] !== AIR) {
      flakes[i] = flakes[flakes.length - 1]!;
      flakes.pop();
    }
  }
}

// The top of a tall tower comes down in one piece.
function topple(): void {
  const { w, t } = g;
  let best = -1;
  let top = g.h;
  for (let k = 0; k < 3; k++) {
    const x = site.x0 + ((rnd() * (site.x1 - site.x0 + 1)) | 0);
    const y = ground(x);
    if (y < top && t[y * w + x] === STONE) {
      top = y;
      best = y * w + x;
    }
  }
  if (best >= 0) bite(4 + rnd() * 3, best);
}

// Roots work on the stone that lies buried. Where soil lies against it or on it, it rots away from the outside
// in: a quarter of it is left as soil, the rest is gone, and what lay on top comes down.
function undermine(gain: number): void {
  const { w, t, age, aux, green, sea } = g;
  const n = ((site.x1 - site.x0) * sea * Math.min(2, gain)) / 400;
  for (let k = 0; k < n; k++) {
    const x = site.x0 + ((rnd() * (site.x1 - site.x0 + 1)) | 0);
    const y = 1 + ((rnd() * (sea + 3)) | 0);
    const i = y * w + x;
    if (t[i] !== STONE) continue;
    if (t[i - 1] !== SAND && t[i + 1] !== SAND && t[i - w] !== SAND) continue;
    if (rnd() < 0.5) continue;
    t[i] = rnd() < 0.25 ? SAND : AIR;
    age[i] = 0;
    aux[i] = (rnd() * 256) | 0;
    green[i] = 0;
  }
}

// Stone that went to dust is seen falling before it is gone.
function dust(): void {
  const { w, h, t } = g;
  fallen = shed.length;
  for (const i of shed) {
    if (debris.length < 700) debris.push({ x: i % w, y: (i / w) | 0, vx: (rnd() - 0.5) * 0.5, vy: -rnd() * 0.3 });
  }
  shed.length = 0;
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i]!;
    d.vy = Math.min(1.4, d.vy + 0.035);
    d.x += d.vx;
    d.y += d.vy;
    const dx = Math.round(d.x);
    const dy = Math.round(d.y);
    // It drops down the face of the temple and is gone when it reaches rubble, water or the ground.
    const c = dx >= 0 && dx < w && dy >= 0 && dy < h ? t[dy * w + dx] : SAND;
    if (dy >= site.base || (c !== AIR && c !== STONE)) {
      debris[i] = debris[debris.length - 1]!;
      debris.pop();
    }
  }
}

function fauna(yrs: number): void {
  const { w, t, sea } = g;
  for (let i = beasts.length - 1; i >= 0; i--) {
    const b = beasts[i]!;
    const col = Math.round(b.x);
    const gy = ground(col);
    // The ground moved under it: it steps along, or it is gone.
    if (gy !== b.y) {
      if (Math.abs(gy - b.y) > 4 || gy >= sea) {
        beasts[i] = beasts[beasts.length - 1]!;
        beasts.pop();
        continue;
      }
      b.y = gy;
    }
    if (b.wait > 0) {
      b.wait--;
      continue;
    }
    if (rnd() < 0.004) {
      b.wait = 80 + rnd() * 420;
      if (rnd() < 0.4) b.dir = b.dir === 1 ? -1 : 1;
      continue;
    }
    const nx = b.x + b.dir * PACE[b.kind]!;
    const ncol = Math.round(nx);
    if (ncol !== col) {
      const ny = ncol > 3 && ncol < w - 4 ? ground(ncol) : sea;
      if (ny >= sea || Math.abs(ny - b.y) > 2 || t[(ny - 1) * w + ncol] !== AIR) {
        b.dir = b.dir === 1 ? -1 : 1;
        continue;
      }
      b.y = ny;
    }
    b.x = nx;
  }
  // Newcomers turn up wherever something grows, on the rubble up on the temple too.
  if (g.tick % 45 !== 0) return;
  const kind = (rnd() * 4) | 0;
  if (yrs < FROM[kind]!) return;
  let have = 0;
  for (const b of beasts) if (b.kind === kind) have++;
  let most = Math.min(MANY[kind]!, FEW[kind]! + Math.floor((yrs - FROM[kind]!) / 5));
  if (w < 200) most = Math.ceil(most / 2);
  if (have >= most) return;
  const x = 5 + ((rnd() * (w - 10)) | 0);
  const y = ground(x);
  if (y >= sea - 1 || t[y * w + x] !== SAND || t[(y - 1) * w + x] !== AIR) return;
  beasts.push({ kind, x, y, dir: rnd() < 0.5 ? 1 : -1, wait: 0 });
}

export function step(): void {
  const p = phase();
  const yrs = years();
  const fury = progress();
  creep(p, yrs);
  forest(p, fury);
  weather(p);
  fauna(yrs);

  // The temple gets one quiet summer. After that it comes down at an even pace: g.wear says how hard everything
  // has to work to keep it on schedule. Cracks and falls come most when the frost lets go in spring.
  if (yrs > 0.3) {
    const thaw = p < 0.2 ? 1.7 : 1;
    if (g.tick % 120 === 0) survey();
    if (rnd() < (Math.min(30, 6 + yrs * 1.5) * thaw * Math.min(2, g.wear)) / YEAR) crack();
    if (g.holes < 0.1 + 0.3 * fury && rnd() < (Math.min(20, 4 + yrs) * thaw) / YEAR) hollow();
    if (rnd() < (Math.min(9, 2 + yrs * 0.5) * thaw * g.wear) / YEAR) bite(Math.min(3, 0.8 + yrs * 0.15) + 2 * fury);
    if (g.wear > 0) undermine(g.wear);
    // Every second spring one of the tallest towers loses its top.
    if (g.tick % (2 * YEAR) === YEAR + 60) topple();
  }
  dust();

  const { w, sea } = g;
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
