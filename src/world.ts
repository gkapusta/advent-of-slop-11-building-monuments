// The land as a grid of cells. People built a temple of dressed stone on it and left. Everything else here is
// weather, gravity and time.
export const AIR = 0;
export const STONE = 1;
export const SAND = 2; // rubble, soil, beach, sea bed: loose ground of any kind
export const WATER = 3;
export const MUD = 4; // water that carries one grain
export const BEDROCK = 5;

export const SEA_DEPTH = 30;
/** Ticks in a year. Spring is the first quarter. */
export const YEAR = 1440;
// Rest, counted in steps of four ticks, before loose ground grows grass.
export const VEG = 70;
const OLD = 60000;
// Steps of exposure before new stone starts to give.
const FRESH = 100;
// Chances, per step of four ticks, that an exposed cell of stone comes loose.
const CORNER = 0.0006;
const FACE = 0.000004;
const CRACKED = 0.004;
const ERODE = 0.012;

export const g = {
  w: 0,
  h: 0,
  sea: 0, // the first row of the sea
  t: new Uint8Array(0),
  age: new Uint16Array(0),
  aux: new Uint8Array(0),
  sup: new Uint8Array(0),
  green: new Uint8Array(0), // creeper on a wall, or on the air next to one. It stays where it grew.
  tick: 0,
  fell: 0, // stone cells that dropped in the last tick
  wear: 1, // how hard the weather works on the stone: 0 when the temple is ahead of its schedule, up to 4 behind
  holes: 0, // the share of its face that has fallen in
};

/**
 * Where the temple stands: its columns, its middle, the row under its floor, its unit of size, the storks' two
 * towers, and how many cells of stone it was built of.
 */
export const site = { x0: 0, x1: 0, cx: 0, base: 0, u: 1, nest: 0, nest2: 0, stone: 1 };

/** Cells where stone has just gone to dust. Whoever draws the dust empties the list. */
export const shed: number[] = [];

let mark = new Uint8Array(0);
let stack = new Int32Array(0);

let seed = 0x2f6e2b1;
export function rnd(): number {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return (seed >>> 0) / 4294967296;
}

function lattice(x: number, y: number, salt: number): number {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 982451653)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise, 0 to 1, with blobs about `size` cells across. It is the same every time for the same place. */
export function noise(x: number, y: number, size: number, salt: number): number {
  const fx = x / size;
  const fy = y / size;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const top = lattice(x0, y0, salt) + (lattice(x0 + 1, y0, salt) - lattice(x0, y0, salt)) * sx;
  const bottom = lattice(x0, y0 + 1, salt) + (lattice(x0 + 1, y0 + 1, salt) - lattice(x0, y0 + 1, salt)) * sx;
  return top + (bottom - top) * sy;
}

/** The point of the year, 0 to 1: spring, summer, autumn, winter. */
export function phase(): number {
  return (g.tick % YEAR) / YEAR;
}

export function years(): number {
  return g.tick / YEAR;
}

/** The year by which there is next to nothing left of the temple. */
export const END = 50;

/** How far the temple is on its way out: 0 after its first summer, 1 at the end. It goes at an even pace. */
export function progress(): number {
  return Math.max(0, Math.min(1, (years() - 0.5) / (END - 0.5)));
}

/**
 * Snow lies above this share of the height of the sky. It comes down from the top of the tower in late autumn,
 * covers the ground in winter and goes back up in early spring. Above 1 there is none.
 */
export function snowAbove(p: number): number {
  if (p >= 0.62 && p < 0.8) return 2 - ((p - 0.62) / 0.18) * 2.1;
  if (p >= 0.8 && p < 0.98) return -0.1;
  const q = p < 0.5 ? p + 1 : p;
  if (q >= 0.98 && q < 1.2) return -0.1 + ((q - 0.98) / 0.22) * 2.1;
  return 2;
}

function wob(x: number): number {
  return Math.sin(x * 0.11 + 1.3) * 1.1 + Math.sin(x * 0.043 + 4) * 1.4 + Math.sin(x * 0.29) * 0.5;
}

// Half the width of the island. A narrow screen is nearly all island.
function islandHalf(w: number): number {
  return w * (w < 200 ? 0.42 : 0.4);
}

/** Makes the land for a screen of w by h cells. What was there before is kept, bottom centre. */
export function build(w: number, h: number): { dx: number; dy: number } {
  const old = { w: g.w, h: g.h, t: g.t, age: g.age, aux: g.aux, green: g.green };
  const n = w * h;
  const t = new Uint8Array(n);
  const age = new Uint16Array(n);
  const aux = new Uint8Array(n);
  const green = new Uint8Array(n);
  const sea = h - SEA_DEPTH;
  const half = islandHalf(w);
  for (let x = 0; x < w; x++) {
    const u = Math.abs(x - (w - 1) / 2) - half;
    let top: number;
    let sand: number;
    if (u <= 0) {
      top = sea - Math.round(2.6 + wob(x) * 0.7 + Math.min(2, -u * 0.12));
      sand = sea + 2 - top;
    } else {
      top = sea + Math.round(Math.max(0, Math.min(SEA_DEPTH - 7, u * 0.75 + wob(x) * 0.6)));
      sand = 3;
    }
    for (let y = sea; y < top; y++) t[y * w + x] = WATER;
    for (let y = top; y < h; y++) {
      const i = y * w + x;
      t[i] = y < top + sand ? SAND : BEDROCK;
      age[i] = OLD;
      aux[i] = (rnd() * 256) | 0;
    }
  }
  const dx = Math.floor((w - old.w) / 2);
  const dy = h - old.h;
  if (old.w > 0) {
    for (let ox = 0; ox < old.w; ox++) {
      const x = ox + dx;
      if (x < 0 || x >= w) continue;
      for (let y = 0; y < h; y++) {
        const oy = y - dy;
        const i = y * w + x;
        if (oy < 0 || oy >= old.h) {
          if (oy < 0) t[i] = AIR;
          continue;
        }
        const o = oy * old.w + ox;
        t[i] = old.t[o]!;
        age[i] = old.age[o]!;
        aux[i] = old.aux[o]!;
        green[i] = old.green[o]!;
      }
    }
    site.x0 += dx;
    site.x1 += dx;
    site.cx += dx;
    site.nest += dx;
    site.nest2 += dx;
    site.base += dy;
  }
  g.w = w;
  g.h = h;
  g.sea = sea;
  g.t = t;
  g.age = age;
  g.aux = aux;
  g.green = green;
  g.sup = new Uint8Array(n);
  mark = new Uint8Array(n);
  stack = new Int32Array(n * 4);
  return { dx, dy };
}

/** The row of the first thing in a column that is not air. */
export function surface(x: number): number {
  const { w, h, t } = g;
  let y = 0;
  while (y < h && t[y * w + x] === AIR) y++;
  return y;
}

/** The row of the first solid cell in a column. */
export function ground(x: number): number {
  const { w, h, t } = g;
  let y = 0;
  for (; y < h; y++) {
    const c = t[y * w + x];
    if (c === STONE || c === SAND || c === BEDROCK) break;
  }
  return y;
}

// One cell of dressed stone: courses of blocks, eight cells by four, in running bond.
// In aux, bit 0 is a joint, bit 5 a hole in the face, bit 6 a crack and bit 7 an opening: a gate, a
// gap between pillars, a niche.
function lay(i: number, x: number, y: number, win: boolean): void {
  const joint = (y & 3) === 3 || ((x + ((y >> 2) & 1) * 4) & 7) === 7;
  g.t[i] = STONE;
  g.age[i] = 0;
  g.aux[i] = (joint ? 1 : 0) | (((rnd() * 16) | 0) << 1) | (win ? 128 : 0);
}

/**
 * Builds the temple in the middle of the island: pillared galleries on stepped terraces and lotus bud towers,
 * five where there is room and three on a narrow screen. Heights and distances from the middle below are in
 * hundredths of its height.
 */
export function erect(): void {
  const { w, h, t, sea } = g;
  const cx = w >> 1;
  const room = islandHalf(w) * 2 * 0.88;
  const tall = (sea * 0.74) / 100;
  const wide = tall * 190 <= room;
  const u = wide ? tall : Math.min(tall, room / 80);
  const reach = Math.round((wide ? 95 : 40) * u);
  site.x0 = cx - reach;
  site.x1 = cx + reach;
  site.cx = cx;
  site.u = u;
  site.nest = cx - Math.round((wide ? 26 : 17) * u);
  site.nest2 = cx + Math.round((wide ? 26 : 17) * u);
  let base = h;
  for (let x = site.x0; x <= site.x1; x++) base = Math.min(base, surface(x));
  site.base = base;

  const mask = new Uint8Array(w * h);
  const set = (x: number, y: number): void => {
    if (x > 1 && x < w - 2 && y > 0 && y < base) mask[y * w + x] = 1;
  };
  // Stone from the ground up to a height, between two distances from the middle, on both sides.
  const fill = (from: number, to: number, top: number): void => {
    const rows = Math.round(top * u);
    for (let r = 0; r < rows; r++) {
      for (let d = Math.round(from * u); d <= Math.round(to * u); d++) {
        set(cx + d, base - 1 - r);
        set(cx - d, base - 1 - r);
      }
    }
  };
  // A gable over a gate, at a distance from the middle, on both sides.
  const gable = (at: number, half: number, foot: number, top: number): void => {
    const y0 = Math.round(foot * u);
    const rows = Math.round(top * u) - y0;
    for (let r = 0; r < rows; r++) {
      const hw = Math.round(half * u * (1 - r / rows));
      for (let d = -hw; d <= hw; d++) {
        set(cx + Math.round(at * u) + d, base - 1 - y0 - r);
        set(cx - Math.round(at * u) + d, base - 1 - y0 - r);
      }
    }
  };
  // A tower like a lotus bud: seven tiers, each a little narrower and with a lip at its foot, and a point on top.
  const tower = (at: number, half: number, foot: number, top: number): void => {
    const y0 = Math.round(foot * u);
    const rows = Math.round(top * u) - y0;
    for (let r = 0; r < rows; r++) {
      const tier = Math.floor((r / rows) * 7);
      let hw = Math.round(half * u * Math.pow(1 - Math.pow(tier / 7, 2.2), 0.75));
      if (r === 0 || Math.floor(((r - 1) / rows) * 7) !== tier) hw++;
      if (r >= rows - 2) hw = 0;
      for (let d = -hw; d <= hw; d++) {
        set(cx + Math.round(at * u) + d, base - 1 - y0 - r);
        set(cx - Math.round(at * u) + d, base - 1 - y0 - r);
      }
    }
  };
  if (wide) {
    fill(0, 95, 4);
    fill(0, 92, 12);
    fill(0, 90, 14);
    tower(88, 6, 14, 36);
    fill(40, 50, 17);
    gable(45, 5, 17, 23);
    fill(0, 12, 19);
    gable(0, 11, 19, 27);
    fill(0, 64, 22);
    fill(0, 60, 29);
    fill(0, 58, 31);
    tower(54, 7, 31, 60);
    fill(0, 38, 37);
    fill(0, 35, 43);
    fill(0, 32, 48);
    tower(26, 7, 48, 76);
    fill(0, 12, 54);
    tower(0, 10, 54, 100);
  } else {
    fill(0, 40, 4);
    fill(0, 38, 12);
    fill(0, 37, 14);
    tower(33, 5, 14, 40);
    fill(0, 9, 19);
    gable(0, 8, 19, 26);
    fill(0, 27, 24);
    fill(0, 25, 34);
    fill(0, 23, 44);
    tower(17, 6, 44, 74);
    fill(0, 9, 52);
    tower(0, 9, 52, 100);
  }
  for (let y = 1; y < base; y++) {
    for (let x = site.x0; x <= site.x1; x++) {
      const i = y * w + x;
      if (mask[i] === 0 || t[i] !== AIR) continue;
      const up = base - 1 - y;
      const at = up / u;
      const d = Math.abs(x - cx);
      // Dark openings: the gate in the middle, pillars along the two galleries, a niche here and there higher up.
      const gallery = (at > 6 && at < 11.5) || (at > 24 && at < 28.5);
      const open =
        (d <= 1 && at > 4 && at < 10) ||
        (mask[i - 2] === 1 &&
          mask[i + 2] === 1 &&
          mask[i - 3 * w] === 1 &&
          (gallery ? d % 2 === 1 && d > 2 : up % 7 > 1 && up % 7 < 4 && d % 6 === 3));
      lay(i, x, y, open);
    }
  }
  // Foundations down to the ground.
  for (let x = site.x0; x <= site.x1; x++) {
    for (let y = base; y < h && t[y * w + x] === AIR; y++) lay(y * w + x, x, y, false);
  }
  site.stone = 0;
  for (let i = 0; i < t.length; i++) if (t[i] === STONE) site.stone++;
}

/**
 * Takes stock of the temple and keeps it on schedule. The share of stone that should be left comes down in a
 * straight line. With more than that standing, everything that wears stone away works harder. With less, it rests.
 */
export function survey(): void {
  const { t, aux } = g;
  let stone = 0;
  let holes = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== STONE) continue;
    stone++;
    if ((aux[i]! & 32) !== 0) holes++;
  }
  const due = 1 - 0.97 * progress();
  g.wear = Math.max(0, Math.min(4, (stone / site.stone - due) * 30));
  g.holes = holes / Math.max(1, stone);
}

// A cell of the temple that has air beside or above it. -1 if none turned up.
function exposed(): number {
  const { w, t, sea } = g;
  for (let k = 0; k < 40; k++) {
    const x = site.x0 + ((rnd() * (site.x1 - site.x0 + 1)) | 0);
    const y = 1 + ((rnd() * (sea - 1)) | 0);
    const i = y * w + x;
    if (t[i] === STONE && (t[i - 1] === AIR || t[i + 1] === AIR || t[i - w] === AIR)) return i;
  }
  return -1;
}

/** A crack starts at the face of a wall, or under a root, and runs into the stone, mostly down. */
export function crack(from = -1): void {
  const { w, h, t, aux } = g;
  const i0 = from >= 0 ? from : exposed();
  if (i0 < 0) return;
  let x = i0 % w;
  let y = (i0 / w) | 0;
  let dx = rnd() < 0.5 ? -1 : 1;
  const len = 8 + rnd() * 34;
  for (let k = 0; k < len; k++) {
    const i = y * w + x;
    if (x < 1 || x >= w - 1 || y >= h - 1 || t[i] !== STONE) break;
    aux[i] = aux[i]! | 64;
    const r = rnd();
    if (r < 0.55) y++;
    else if (r < 0.85) {
      y++;
      x += dx;
    } else if (r < 0.95) x += dx;
    else dx = -dx;
  }
}

/** A patch of the face falls in and leaves a dark hole. The wall behind it still stands. */
export function hollow(): void {
  const { w, h, t, aux } = g;
  let at = -1;
  for (let k = 0; k < 30; k++) {
    const x = site.x0 + ((rnd() * (site.x1 - site.x0 + 1)) | 0);
    const y = 1 + ((rnd() * (site.base - 1)) | 0);
    const i = y * w + x;
    if (t[i] !== STONE) continue;
    at = i;
    if ((aux[i]! & 64) !== 0) break;
  }
  if (at < 0) return;
  const cx = at % w;
  const cy = (at / w) | 0;
  const r = 0.8 + rnd() * 1.9;
  for (let y = Math.max(1, Math.ceil(cy - r)); y <= Math.min(h - 2, Math.floor(cy + r)); y++) {
    for (let x = Math.max(1, Math.ceil(cx - r)); x <= Math.min(w - 2, Math.floor(cx + r)); x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > r * r || rnd() > 0.85) continue;
      const i = y * w + x;
      if (t[i] === STONE) aux[i] = aux[i]! | 32;
    }
  }
}

/**
 * A piece of the temple comes loose. A fifth of it lands as rubble, a few blocks stay whole, the rest is dust.
 * Cracked and overgrown places go first, unless the place is given.
 */
export function bite(reach: number, at = -1): void {
  const { w, h, t, age, aux, green } = g;
  let best = at;
  let score = -1;
  for (let k = 0; k < 10 && at < 0; k++) {
    const i = exposed();
    if (i < 0) continue;
    const s = ((aux[i]! & 64) !== 0 ? 2.5 : 0) + (green[i]! > 0 ? 0.8 : 0) + rnd() * 3;
    if (s > score) {
      score = s;
      best = i;
    }
  }
  if (best < 0) return;
  const cx = best % w;
  const cy = (best / w) | 0;
  const r = 1.2 + rnd() * reach;
  for (let y = Math.max(1, Math.ceil(cy - r)); y <= Math.min(h - 2, Math.floor(cy + r)); y++) {
    for (let x = Math.max(1, Math.ceil(cx - r)); x <= Math.min(w - 2, Math.floor(cx + r)); x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > r * r) continue;
      const i = y * w + x;
      if (t[i] !== STONE) continue;
      const fate = rnd();
      if (fate > 0.9) continue;
      green[i] = 0;
      t[i] = fate < 0.2 ? SAND : AIR;
      if (fate >= 0.2) shed.push(i);
      age[i] = 0;
      aux[i] = (rnd() * 256) | 0;
    }
  }
}

// Stone holds if it stands on the ground, or on stone that holds, or sticks out from such stone by no more than
// a few cells. In sup, 0 is loose. Any other number is how much further the stone could reach sideways.
const REACH = 6;
function support(): void {
  const { w, t, sup } = g;
  const n = t.length;
  sup.fill(0);
  let sp = 0;
  for (let i = n - w - 1; i >= 0; i--) {
    if (t[i] !== STONE) continue;
    const b = t[i + w];
    if (b === BEDROCK || b === SAND) {
      sup[i] = REACH + 1;
      stack[sp++] = i;
    }
  }
  while (sp > 0) {
    const i = stack[--sp]!;
    const v = sup[i]!;
    const x = i % w;
    if (i >= w && t[i - w] === STONE && sup[i - w]! < REACH + 1) {
      sup[i - w] = REACH + 1;
      stack[sp++] = i - w;
    }
    if (v < 2) continue;
    if (i + w < n && t[i + w] === STONE && sup[i + w]! < v - 1) {
      sup[i + w] = v - 1;
      stack[sp++] = i + w;
    }
    if (x > 0 && t[i - 1] === STONE && sup[i - 1]! < v - 1) {
      sup[i - 1] = v - 1;
      stack[sp++] = i - 1;
    }
    if (x < w - 1 && t[i + 1] === STONE && sup[i + 1]! < v - 1) {
      sup[i + 1] = v - 1;
      stack[sp++] = i + 1;
    }
  }
}

function swap(i: number, j: number): void {
  const { t, age, aux } = g;
  const a = t[i]!;
  t[i] = t[j]!;
  t[j] = a;
  const b = age[i]!;
  age[i] = age[j]!;
  age[j] = b;
  const c = aux[i]!;
  aux[i] = aux[j]!;
  aux[j] = c;
}

function open(c: number | undefined): boolean {
  return c === AIR || c === WATER || c === MUD;
}

// A grain settles out of the water. The water it was in goes to the top of the pool.
function settle(i: number): void {
  const { w, t, age, aux } = g;
  t[i] = SAND;
  age[i] = 0;
  aux[i] = (rnd() * 256) | 0;
  let j = i - w;
  while (j >= 0 && (t[j] === WATER || t[j] === MUD)) j -= w;
  if (j >= 0 && t[j] === AIR) {
    t[j] = WATER;
    aux[j] = (rnd() * 2) | 0;
  }
}

export function step(): void {
  const { w, h, t, age, aux, sup, sea } = g;
  g.tick++;
  const tick = g.tick;
  const stamp = tick & 255;
  const grow = (tick & 3) === 0;
  const p = phase();
  // Frost works on the stone from late autumn to early spring.
  const frost = p > 0.7 || p < 0.12 ? 2 : 1;
  // The older it gets, the less a flat wall holds.
  const face = FACE + progress() * 0.0005;
  if ((tick & 1) === 1) support();
  let fell = 0;

  for (let y = h - 2; y >= 0; y--) {
    const ltr = ((tick + y) & 1) === 0;
    const row = y * w;
    for (let k = 0; k < w; k++) {
      const x = ltr ? k : w - 1 - k;
      const i = row + x;
      const c = t[i]!;
      if (c === AIR || c === BEDROCK || mark[i] === stamp) continue;
      const b = t[i + w]!;

      if (c === STONE) {
        if (sup[i] === 0 && open(b)) {
          swap(i, i + w);
          mark[i + w] = stamp;
          fell++;
          continue;
        }
        if (((tick + x + y) & 3) !== 0) continue;
        let n = 0;
        let wet = 0;
        const l = x > 0 ? t[i - 1] : BEDROCK;
        const r = x < w - 1 ? t[i + 1] : BEDROCK;
        const u = y > 0 ? t[i - w] : AIR;
        if (l === AIR) n++;
        else if (l === WATER || l === MUD) wet++;
        if (r === AIR) n++;
        else if (r === WATER || r === MUD) wet++;
        if (u === AIR) n++;
        else if (u === WATER || u === MUD) wet++;
        if (b === AIR) n++;
        else if (b === WATER || b === MUD) wet++;
        n += wet;
        if (n === 0) continue;
        const a = age[i]!;
        if (a < 65535) age[i] = a + 1;
        if (a < FRESH) continue;
        // A flat wall holds for centuries. Corners, ledges and cracks do not.
        const chance = (aux[i]! & 64) !== 0 ? CRACKED : n >= 2 ? CORNER * (n - 1) * (n - 1) + face : face;
        if (rnd() < chance * (1 + wet) * frost * g.wear) {
          // A fifth of it is left as rubble. The rest is dust.
          if (rnd() < 0.2) t[i] = SAND;
          else {
            t[i] = AIR;
            shed.push(i);
          }
          age[i] = 0;
          aux[i] = (rnd() * 256) | 0;
        }
        continue;
      }

      if (c === SAND) {
        if (b === AIR) {
          swap(i, i + w);
          age[i + w] = 0;
          mark[i + w] = stamp;
          continue;
        }
        if (b === WATER || b === MUD) {
          if (rnd() < 0.6) {
            swap(i, i + w);
            age[i + w] = 0;
            mark[i + w] = stamp;
          }
          continue;
        }
        const d = rnd() < 0.5 ? 1 : -1;
        let moved = false;
        for (let s = 0; s < 2 && !moved; s++) {
          const dd = s === 0 ? d : -d;
          const nx = x + dd;
          if (nx < 0 || nx >= w) continue;
          const j = i + w + dd;
          if (!open(t[i + dd]) || !open(t[j])) continue;
          // Half of the pieces are angular and hold on anything short of a two cell drop.
          if ((aux[i]! & 1) === 1 && y + 2 < h && !open(t[j + w])) continue;
          swap(i, j);
          age[j] = 0;
          mark[j] = stamp;
          moved = true;
        }
        if (!moved && grow) {
          const a = age[i]!;
          if (a < 65535) age[i] = a + 1;
        }
        continue;
      }

      // Water, clear or muddy.
      if (b === AIR) {
        swap(i, i + w);
        mark[i + w] = stamp;
        continue;
      }
      const u = y > 0 ? t[i - w] : AIR;
      const floor = b !== WATER && b !== MUD;
      if (c === MUD && floor) {
        const still = u === WATER || u === MUD || y >= sea;
        if (rnd() < (still ? 0.04 : 0.004)) {
          settle(i);
          continue;
        }
      }
      // A pool on loose ground leaks through its bed.
      if (b === SAND && y < sea && u !== AIR && rnd() < 0.003) {
        t[i] = c === MUD ? SAND : AIR;
        age[i] = 0;
        continue;
      }
      const d = (aux[i]! & 1) === 1 ? 1 : -1;
      let moved = false;
      for (let s = 0; s < 2 && !moved; s++) {
        const dd = s === 0 ? d : -d;
        const nx = x + dd;
        if (nx < 0 || nx >= w) continue;
        const j = i + w + dd;
        if (t[i + dd] !== AIR || t[j] !== AIR) continue;
        swap(i, j);
        mark[j] = stamp;
        moved = true;
        // Running downhill it takes a grain along, less often from ground with roots in it.
        const k2 = j + w;
        if (c === WATER && y + 2 < h && t[k2] === SAND && rnd() < (age[k2]! > VEG ? ERODE * 0.12 : ERODE)) {
          t[k2] = MUD;
          age[k2] = 0;
          aux[k2] = aux[j]!;
          mark[k2] = stamp;
          t[j] = AIR;
        }
      }
      if (moved) continue;
      let j = i;
      let xx = x;
      for (let s = 0; s < 4; s++) {
        const nx = xx + d;
        if (nx < 0 || nx >= w || t[j + d] !== AIR) break;
        j += d;
        xx = nx;
        if (t[j + w] === AIR) break;
      }
      if (j !== i) {
        swap(i, j);
        mark[j] = stamp;
        const k2 = j + w;
        if (c === WATER && y < sea && t[k2] === SAND && rnd() < (age[k2]! > VEG ? ERODE * 0.02 : ERODE * 0.25)) {
          t[k2] = MUD;
          age[k2] = 0;
          aux[k2] = aux[j]!;
          mark[k2] = stamp;
          t[j] = AIR;
        }
        continue;
      }
      aux[i] = aux[i]! ^ 1;
      // Standing water above the sea soaks into the ground or dries up, faster in summer.
      if (y < sea && u === AIR) {
        const dry = p > 0.25 && p < 0.5 ? 2 : 1;
        const chance = b === SAND ? 0.03 : floor ? 0.0025 : 0.0004;
        if (rnd() < chance * dry) {
          if (c === MUD) {
            t[i] = SAND;
            age[i] = 0;
            aux[i] = (rnd() * 256) | 0;
          } else t[i] = AIR;
        }
      }
    }
  }

  // The open sea at both ends keeps its level and takes what reaches it.
  for (let s = 0; s < 2; s++) {
    const x = s === 0 ? 0 : w - 1;
    for (let y = 0; y < h - 1; y++) {
      const i = y * w + x;
      const c = t[i];
      if (y >= sea) {
        if (c !== WATER && c !== BEDROCK) t[i] = WATER;
      } else if (c !== AIR) t[i] = AIR;
    }
  }
  g.fell = fell;
}
