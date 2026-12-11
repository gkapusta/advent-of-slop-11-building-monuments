// One pixel per cell, drawn into an image the size of the grid. The canvas is scaled up by CSS.
import { AIR, BEDROCK, MUD, SAND, STONE, VEG, WATER, g, ground, noise, phase, site, snowAbove } from './world';
import { BIRCH, BOAR, BUSH, DEER, FOX, OAK, beasts, birds, clouds, debris, flakes, flock, nestOn, storksHome, trees } from './life';

let img = new ImageData(1, 1);
let px = new Uint32Array(img.data.buffer);
let stars: { x: number; y: number; ph: number }[] = [];
let snowOff = new Float32Array(0);

// Light on the land: 256 is full.
let lr = 256;
let lg = 256;
let lb = 256;

export function fit(): void {
  const { w, h, sea } = g;
  img = new ImageData(w, h);
  px = new Uint32Array(img.data.buffer);
  stars = [];
  let s = 7;
  const next = (): number => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = 0; i < (w * sea) / 260; i++) stars.push({ x: (next() * w) | 0, y: (next() * sea) | 0, ph: next() * 6 });
  snowOff = new Float32Array(w);
  for (let x = 0; x < w; x++) snowOff[x] = Math.sin(x * 0.21) * 0.02 + Math.sin(x * 0.57 + 2) * 0.012;
}

function mix(a: number, b: number, f: number): number {
  return a + (b - a) * f;
}

function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}

function put(x: number, y: number, r: number, gr: number, b: number): void {
  if (x < 0 || y < 0 || x >= g.w || y >= g.h) return;
  px[y * g.w + x] = 0xff000000 | (Math.min(255, (b * lb) >> 8) << 16) | (Math.min(255, (gr * lg) >> 8) << 8) | Math.min(255, (r * lr) >> 8);
}

// Blends a colour over what is there, without the land light.
function blend(x: number, y: number, r: number, gr: number, b: number, a: number): void {
  if (x < 0 || y < 0 || x >= g.w || y >= g.h) return;
  const i = y * g.w + x;
  const o = px[i]!;
  const nr = mix(o & 255, r, a);
  const ng = mix((o >> 8) & 255, gr, a);
  const nb = mix((o >> 16) & 255, b, a);
  px[i] = 0xff000000 | (nb << 16) | (ng << 8) | nr;
}

function hash(x: number, y: number): number {
  let n = (x * 374761393 + y * 668265263) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return (n ^ (n >>> 16)) >>> 0;
}

// 1 at midsummer, 0 at midwinter.
function summer(p: number): number {
  return 0.5 + 0.5 * Math.cos((p - 0.375) * Math.PI * 2);
}

/** How light it is, 0 at night to 1 by day, for a point of the day and of the year, both 0 to 1. */
export function daylight(day: number, p: number): number {
  const el = Math.sin(day * Math.PI * 2) + 0.3 + 0.3 * summer(p);
  return clamp((el + 0.2) / 0.45, 0, 1);
}

// A colour that changes through the year. Each key is a point of the year and a colour. The last key leads back
// to the first.
type Key = readonly [number, number, number, number];
const out = [0, 0, 0];
function through(p: number, keys: readonly Key[]): void {
  let a = keys[keys.length - 1]!;
  let b = keys[0]!;
  let from = a[0] - 1;
  let to = b[0];
  for (let i = 0; i < keys.length; i++) {
    if (p < keys[i]![0]) break;
    a = keys[i]!;
    b = keys[(i + 1) % keys.length]!;
    from = a[0];
    to = i + 1 < keys.length ? b[0] : b[0] + 1;
  }
  const f = to > from ? (p - from) / (to - from) : 0;
  out[0] = mix(a[1], b[1], f);
  out[1] = mix(a[2], b[2], f);
  out[2] = mix(a[3], b[3], f);
}

const GRASS: readonly Key[] = [
  [0, 126, 152, 76],
  [0.08, 98, 178, 70],
  [0.3, 84, 152, 60],
  [0.52, 98, 150, 60],
  [0.66, 162, 148, 66],
  [0.8, 134, 126, 84],
];
// Two creepers share the walls. One turns red and drops its leaves, the other is ivy and stays green.
const CREEPER: readonly Key[] = [
  [0, 116, 176, 76],
  [0.12, 98, 170, 70],
  [0.3, 56, 126, 56],
  [0.52, 62, 124, 54],
  [0.62, 186, 62, 44],
  [0.74, 160, 70, 44],
];
const IVY: readonly Key[] = [
  [0, 62, 122, 60],
  [0.12, 70, 140, 62],
  [0.3, 52, 118, 54],
  [0.7, 50, 108, 56],
  [0.85, 46, 96, 58],
];
// Summer greens of the broadleaved trees, and what they turn to.
const GREENS = [
  [64, 138, 58],
  [86, 150, 50],
  [50, 118, 62],
] as const;
const TURNS = [
  [228, 178, 50],
  [222, 122, 40],
  [188, 64, 42],
] as const;

// How full the crowns are, 0 bare to 1, for a point of the year.
function leaves(p: number): number {
  if (p < 0.07) return p / 0.07;
  if (p < 0.7) return 1;
  if (p < 0.78) return 1 - (p - 0.7) / 0.08;
  return 0;
}

// The colour of one tree's leaves into out, and how full its crown is.
function foliage(p: number, seed: number, kind: number): number {
  // Every tree runs a few days ahead of the calendar or behind it.
  let q = p + ((seed >> 4) % 16) / 400 - 0.02;
  q -= Math.floor(q);
  const base = kind === BIRCH ? ([126, 176, 72] as const) : kind === BUSH ? ([62, 126, 58] as const) : GREENS[seed % 3]!;
  const turn = kind === BIRCH ? TURNS[0] : TURNS[(seed >> 2) % 3]!;
  const fresh = q < 0.2 ? 1 - q / 0.2 : 0;
  const gold = clamp((q - 0.52) / 0.14, 0, 1);
  out[0] = mix(mix(base[0], 138, fresh * 0.6), turn[0], gold);
  out[1] = mix(mix(base[1], 204, fresh * 0.6), turn[1], gold);
  out[2] = mix(mix(base[2], 84, fresh * 0.6), turn[2], gold);
  return leaves(q);
}

// Animals, facing right. One letter is one pixel.
const INK: Record<string, readonly [number, number, number]> = {
  b: [152, 104, 62],
  d: [92, 62, 42],
  w: [238, 234, 226],
  k: [34, 30, 34],
  o: [216, 112, 40],
  g: [132, 120, 106],
  p: [66, 54, 50],
  s: [112, 88, 80],
  r: [206, 52, 40],
  n: [124, 94, 62],
};
const SHAPES: readonly (readonly string[])[] = [
  ['.....d.', '.....bb', 'wbbbbb.', '.bbbbb.', '.d...d.', '.d...d.'],
  ['.pppp..', 'pppppps', 'ppppppk', '.p..p..'],
  ['......o', 'wo.oooo', '.ooooo.', '..o.o..'],
  ['..g', 'ggg', 'g.g'],
];
const STORK = ['..wr', '..w.', 'kww.', '.r..'];

// A tree that grew on the temple sends pale roots down over the stone, more and longer as it grows.
function roots(x: number, base: number, hh: number, seed: number): void {
  const { w, h, t } = g;
  const n = 2 + Math.min(5, (hh / 4) | 0);
  for (let s = 0; s < n; s++) {
    const side = s % 2 === 0 ? -1 : 1;
    let rx = x + side * ((s + 2) >> 1);
    let air = 0;
    const len = hh * (1.3 + (hash(seed, s) % 8) / 6);
    for (let k = 0; k < len; k++) {
      const y = base + k;
      if (y >= h - 1 || rx < 1 || rx >= w - 1) break;
      const c = t[y * w + rx];
      // A root runs down the face and may cross a gap, but it does not hang far.
      if (c === AIR) {
        if (++air > 4) break;
      } else if (c === STONE) air = 0;
      else break;
      const hsh = hash(seed + s, k);
      const shade = 0.84 + (hsh & 3) * 0.06;
      put(rx, y, 196 * shade, 180 * shade, 152 * shade);
      if ((hsh >> 4) % 4 === 0) rx += (hsh >> 8) % 3 === 0 ? -side : side;
    }
  }
}

// A tree without its leaves: branches, and snow on them when there is snow.
function bare(x: number, base: number, hh: number, kind: number, snowy: boolean): void {
  if (kind === BUSH) {
    for (let j = 1; j <= Math.min(hh, 3); j++) {
      put(x - j, base - j, 96, 72, 54);
      put(x, base - j, 96, 72, 54);
      put(x + j, base - j, 96, 72, 54);
    }
    if (snowy) put(x, base - Math.min(hh, 3) - 1, 236, 242, 250);
    return;
  }
  const reach = Math.max(1, Math.round(hh * (kind === BIRCH ? 0.2 : 0.38)));
  for (let s = 0; s < 3; s++) {
    const j = Math.round(hh * (0.45 + s * 0.2));
    const len = Math.max(1, reach - s);
    for (let i = 1; i <= len; i++) {
      put(x - i, base - j - i, 88, 66, 50);
      put(x + i, base - j - i, 88, 66, 50);
    }
    if (snowy) {
      put(x - len, base - j - len - 1, 236, 242, 250);
      put(x + len, base - j - len - 1, 236, 242, 250);
    }
  }
  if (snowy) put(x, base - hh - 1, 236, 242, 250);
}

function sprite(rows: readonly string[], x: number, y: number, dir: number, white: boolean): void {
  const wd = rows[0]!.length;
  for (let j = 0; j < rows.length; j++) {
    const row = rows[j]!;
    for (let i = 0; i < wd; i++) {
      const ch = row[i]!;
      if (ch === '.') continue;
      const c = white && ch === 'g' ? INK.w! : INK[ch]!;
      put(x + (dir === 1 ? i - (wd >> 1) : (wd >> 1) - i), y - rows.length + j, c[0], c[1], c[2]);
    }
  }
}

export function draw(c: CanvasRenderingContext2D, day: number): void {
  const { w, h, t, age, aux, green, sea, tick } = g;
  const p = phase();
  const warm = summer(p);
  const ang = day * Math.PI * 2;
  const k = daylight(day, p);
  const glow = 1 - Math.abs(2 * k - 1);
  const snowFrac = snowAbove(p);

  // Sky: paler in winter.
  const pale = (1 - warm) * 0.3;
  const zr = mix(10, mix(76, 150, pale), k);
  const zg = mix(14, mix(146, 178, pale), k);
  const zb = mix(44, mix(226, 214, pale), k);
  const hr = mix(mix(26, 188, k), 250, glow * 0.9);
  const hg = mix(mix(34, 224, k), 150, glow * 0.8);
  const hb = mix(mix(78, 246, k), 104, glow * 0.8);
  for (let y = 0; y < h; y++) {
    const f = Math.min(1, Math.pow(y / sea, 1.6));
    const col = 0xff000000 | (mix(zb, hb, f) << 16) | (mix(zg, hg, f) << 8) | mix(zr, hr, f);
    px.fill(col, y * w, y * w + w);
  }
  if (k < 0.6) {
    const a = (0.6 - k) / 0.6;
    for (const s of stars) blend(s.x, s.y, 255, 250, 230, a * (0.55 + 0.45 * Math.sin(tick * 0.03 + s.ph)));
  }
  // The sun climbs higher in summer.
  const arc = sea * (0.5 + 0.32 * warm);
  const sx = Math.round(w * (0.5 - 0.44 * Math.cos(ang)));
  const sy = Math.round(sea - Math.sin(ang) * arc);
  for (let dy = -26; dy <= 26; dy++) {
    for (let dx = -26; dx <= 26; dx++) {
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= 5.2) blend(sx + dx, sy + dy, 255, mix(214, 246, k), mix(130, 200, k), 1);
      else if (d < 26) blend(sx + dx, sy + dy, 255, 220, 150, Math.pow(1 - d / 26, 2) * 0.55);
    }
  }
  const mx = Math.round(w * (0.5 + 0.44 * Math.cos(ang)));
  const my = Math.round(sea + Math.sin(ang) * sea * 0.7);
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      if (dx * dx + dy * dy > 17) continue;
      // A bite out of one side makes it a moon.
      if ((dx - 2) * (dx - 2) + (dy + 1) * (dy + 1) < 12) continue;
      blend(mx + dx, my + dy, 236, 238, 226, 0.4 + 0.6 * (1 - k));
    }
  }

  for (const cl of clouds) {
    const grey = cl.rain > 0 ? 0.74 : 1;
    const cr = mix(mix(58, 250, k), 255, glow * 0.6) * grey;
    const cg = mix(mix(64, 250, k), 196, glow * 0.6) * grey;
    const cb = mix(mix(96, 252, k), 170, glow * 0.6) * grey;
    for (let j = 0; j < 5; j++) {
      const q = ((cl.seed >> (j * 3)) & 7) / 7;
      const ox = (j - 2) * cl.r * 0.42;
      const rx = cl.r * (0.36 + q * 0.2);
      const ry = cl.r * (0.2 + (1 - Math.abs(j - 2) / 2) * 0.16 + q * 0.06);
      const cx = Math.round(cl.x + ox);
      const cy = Math.round(cl.y);
      for (let dy = -Math.ceil(ry); dy <= 1; dy++) {
        const span = rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry)));
        if (span < 1.5) continue;
        const shade = dy >= 0 ? 0.84 : 1;
        for (let dx = -Math.round(span); dx <= Math.round(span); dx++) blend(cx + dx, cy + dy, cr * shade, cg * shade, cb * shade, 1);
      }
    }
  }

  // Birds fly behind the land.
  if (flock.wait <= 0) {
    for (const b of birds) {
      const bx = Math.round(flock.x + b.dx);
      const by = Math.round(flock.y + b.dy + Math.sin(tick * 0.02 + b.ph) * 1.5);
      const up = Math.sin(tick * 0.25 + b.ph) > 0 ? -1 : 0;
      blend(bx, by, 30, 30, 44, 0.9);
      blend(bx - 1, by + up, 30, 30, 44, 0.9);
      blend(bx + 1, by + up, 30, 30, 44, 0.9);
    }
  }

  // Light on the land follows the sky.
  lr = Math.round(mix(mix(118, 256, k), 262, glow * 0.5));
  lg = Math.round(mix(mix(134, 256, k), 226, glow * 0.5));
  lb = Math.round(mix(mix(190, 256, k), 206, glow * 0.5));

  through(p, GRASS);
  const gr0 = out[0]!;
  const gr1 = out[1]!;
  const gr2 = out[2]!;
  through(p, CREEPER);
  const cr0 = out[0]!;
  const cr1 = out[1]!;
  const cr2 = out[2]!;
  through(p, IVY);
  const iv0 = out[0]!;
  const iv1 = out[1]!;
  const iv2 = out[2]!;
  const full = leaves(p);
  const flowers = p > 0.08 && p < 0.5;

  // Creeper on one cell: true if it drew something.
  const creeper = (x: number, y: number, v: number): boolean => {
    const hsh = hash(x, y);
    if ((hsh & 255) >= v * 0.92) return false;
    const s = 0.82 + ((hsh >> 8) & 3) * 0.09;
    // Each kind keeps to its own patches.
    if (noise(x, y, 20, 3) > 0.5) {
      put(x, y, iv0 * s, iv1 * s, iv2 * s);
      return true;
    }
    if (((hsh >> 11) & 255) >= full * 256) return false;
    put(x, y, cr0 * s, cr1 * s, cr2 * s);
    return true;
  };

  for (let x = 0; x < w; x++) {
    let seen = false; // a solid cell higher up in this column
    let wd = 0; // water cells straight above
    let sd = 0; // solid cells straight above
    let uw = 0; // depth of the water this ground lies under
    let turf = false;
    let white = false;
    let above = AIR;
    const so = snowFrac + snowOff[x]!;
    for (let y = 0; y < h; y++) {
      const i = y * w + x;
      const cell = t[i]!;
      if (cell === AIR) {
        wd = 0;
        sd = 0;
        above = AIR;
        const v = green[i]!;
        if (v > 0) creeper(x, y, v);
        continue;
      }
      const snowy = (sea - y) / sea > so;
      let r: number;
      let gr: number;
      let b: number;
      if (cell === WATER || cell === MUD) {
        const below = y + 1 < h ? t[i + w] : BEDROCK;
        if (wd === 0 && above === AIR && below === AIR) {
          r = 176;
          gr = 214;
          b = 240;
        } else if (wd === 0 && snowy && y < sea - 1) {
          // Ice on a pool.
          r = 214;
          gr = 234;
          b = 246;
        } else if (wd === 0) {
          const spark = (x * 7 + y * 13 + (tick >> 3)) % 29 === 0;
          r = spark ? 200 : 112;
          gr = spark ? 232 : 186;
          b = spark ? 244 : 214;
        } else {
          const f = Math.min(1, wd / 20);
          r = mix(66, 14, f);
          gr = mix(148, 50, f);
          b = mix(196, 104, f);
        }
        if (cell === MUD) {
          r = mix(r, 156, 0.5);
          gr = mix(gr, 122, 0.5);
          b = mix(b, 84, 0.5);
        }
        wd++;
        sd = 0;
        above = cell;
        put(x, y, r, gr, b);
        continue;
      }

      const n = (aux[i]! >> 1) & 7;
      if (sd === 0) {
        uw = wd;
        turf = false;
        white = above === AIR && !seen && snowy && uw === 0;
      }
      let done = false;
      if (cell === STONE) {
        const a = age[i]!;
        // Clean stone goes grey and stained over five years or so.
        const f = a >= 2000 ? 1 : a / 2000;
        const joint = (aux[i]! & 1) === 1;
        // Sandstone: warm grey when new, darker and colder with age.
        const fresh = 184 + n * 3 - (joint ? 32 : 0);
        const worn = 132 + n * 5 - (joint ? 22 : 0);
        if ((aux[i]! & 32) !== 0) {
          // A hole in the face.
          r = 40 + n * 2;
          gr = 36 + n * 2;
          b = 46 + n * 2;
        } else if ((aux[i]! & 128) !== 0) {
          r = 44;
          gr = 40;
          b = 46;
        } else {
          r = mix(fresh, worn, f);
          gr = mix(fresh - 8, worn - 4, f);
          b = mix(fresh - 28, worn - 12, f);
        }
        if ((aux[i]! & 96) === 64) {
          r *= 0.5;
          gr *= 0.5;
          b *= 0.52;
        } else if (above === AIR && uw === 0 && a > 500) {
          // Moss on what faces the sky.
          const m = Math.min(0.8, (a - 500) / 900);
          r = mix(r, 92 + n * 3, m);
          gr = mix(gr, 128 + n * 4, m);
          b = mix(b, 62, m);
        } else if (a > 350 && (aux[i]! & 0xbc) === 0) {
          // Lichen.
          r = mix(r, 190, 0.5);
          gr = mix(gr, 176, 0.5);
          b = mix(b, 92, 0.5);
        }
        const v = green[i]!;
        if (v > 0 && !(white && sd === 0)) done = creeper(x, y, v);
      } else if (cell === SAND) {
        if (sd === 0) turf = above === AIR && y < sea && age[i]! > VEG;
        const heap = y < site.base;
        if (sd === 0 && turf && flowers && !white && hash(x, y) % 9 === 0) {
          const kind = hash(y, x) & 3;
          r = kind === 0 ? 244 : kind === 1 ? 246 : kind === 2 ? 238 : 170;
          gr = kind === 0 ? 212 : kind === 1 ? 244 : kind === 2 ? 140 : 120;
          b = kind === 0 ? 60 : kind === 1 ? 234 : kind === 2 ? 184 : 224;
        } else if (sd === 0 && turf) {
          r = gr0 + n * 4;
          gr = gr1 + n * 5;
          b = gr2 + n * 2;
        } else if (sd < 4 && turf) {
          r = 106 + n * 3;
          gr = 78 + n * 2;
          b = 54 + n;
        } else if (heap && age[i]! > 600 && uw === 0) {
          // Rubble that has lain for a couple of years is seen from the front, and it is overgrown.
          const hsh = hash(x, y);
          if (flowers && hsh % 23 === 0) {
            r = 244;
            gr = 214;
            b = 70;
          } else if (hsh % 13 === 0) {
            r = 150 + n * 4;
            gr = 144 + n * 4;
            b = 132 + n * 4;
          } else {
            const s = 0.7 + ((hsh >> 5) & 3) * 0.09;
            r = (gr0 + n * 3) * s;
            gr = (gr1 + n * 4) * s;
            b = (gr2 + n * 2) * s;
          }
        } else if (heap) {
          // Fresh rubble: grey, with a paler block here and there.
          const block = ((aux[i]! >> 4) & 7) === 0;
          r = block ? 190 : 136 + n * 5;
          gr = block ? 184 : 130 + n * 5;
          b = block ? 172 : 122 + n * 4;
        } else if (sd < 3) {
          if (sea - y < 4) {
            r = 222 + n * 2;
            gr = 204 + n * 2;
            b = 150 + n * 2;
          } else {
            r = 150 + n * 4;
            gr = 143 + n * 4;
            b = 134 + n * 4;
          }
        } else {
          const band = ((y + ((x * 3) >> 4)) >> 1) & 3;
          r = 126 + band * 9 + n * 2;
          gr = 110 + band * 8 + n * 2;
          b = 90 + band * 6 + n;
        }
      } else {
        const band = ((y + ((x * 5) >> 4)) >> 1) & 3;
        r = 70 + band * 6 + n;
        gr = 64 + band * 5 + n;
        b = 76 + band * 6 + n;
      }
      const depth = sd;
      sd++;
      wd = 0;
      seen = true;
      above = cell;
      if (done) continue;
      if (white && depth < ((sea - y) / sea > so + 0.25 ? 2 : 1)) {
        r = 238 + n;
        gr = 243 + n;
        b = 250;
        if (depth > 0) {
          r -= 14;
          gr -= 10;
        }
      }
      if (uw > 0 && depth < 5) {
        const f = Math.min(0.8, 0.3 + uw * 0.028) * (1 - depth / 5);
        r = mix(r, 16, f);
        gr = mix(gr, 54, f);
        b = mix(b, 100, f);
      }
      put(x, y, r, gr, b);
    }
  }

  for (const tr of trees) {
    const hh = Math.floor(tr.h);
    if (hh < 1) continue;
    const x = tr.x;
    const base = tr.y;
    const snowy = (sea - base) / sea > snowFrac;
    if (tr.kind === 1) {
      // Spruce: green all year.
      put(x, base - 1, 84, 58, 40);
      for (let j = 0; j < hh - 1; j++) {
        const half = ((j * 0.3) | 0) + (j % 3 === 2 ? 1 : 0);
        const y = base - hh + j;
        for (let dx = -half; dx <= half; dx++) {
          if (snowy && (j === 0 || (dx < 0 && j % 3 === 0) || dx === -half)) put(x + dx, y, 236, 242, 250);
          else {
            const s = dx < 0 ? 1.18 : dx === half && half > 0 ? 0.8 : 1;
            put(x + dx, y, 36 * s, 92 * s, 66 * s);
          }
        }
      }
      continue;
    }
    // The giants keep their leaves all year, a little darker in the cold.
    const evergreen = tr.kind === OAK && hh >= 22;
    const dens = evergreen ? 1 : foliage(p, tr.seed, tr.kind);
    if (evergreen) {
      const base = GREENS[tr.seed % 3]!;
      out[0] = base[0] * (0.72 + 0.28 * warm);
      out[1] = base[1] * (0.78 + 0.22 * warm);
      out[2] = base[2] * (0.9 + 0.1 * warm);
    }
    const cr = out[0]!;
    const cg = out[1]!;
    const cb = out[2]!;
    let q = p + ((tr.seed >> 4) % 16) / 400 - 0.02;
    q -= Math.floor(q);
    // Bushes and some trees flower in spring.
    const bloom = !evergreen && q > 0.07 && q < 0.17 && (tr.kind === BUSH || tr.seed % 4 === 0);
    let rx: number;
    let ry: number;
    let cy: number;
    if (tr.kind === BUSH) {
      rx = hh + 0.5;
      ry = hh * 0.7 + 0.4;
      cy = base - Math.round(ry) - 0;
    } else if (tr.kind === BIRCH) {
      rx = Math.max(1, hh * 0.27);
      ry = Math.max(1.5, hh * 0.4);
      cy = base - hh;
      for (let j = 1; j <= hh; j++) {
        if ((j + tr.seed) % 3 === 0) put(x, base - j, 62, 58, 56);
        else put(x, base - j, 230, 228, 218);
      }
    } else {
      // A young oak is round. A giant has a long trunk and a wide, flat crown.
      const flat = clamp((hh - 14) / 26, 0, 1);
      rx = Math.max(1, hh * (0.5 - 0.08 * flat));
      ry = Math.max(1, hh * (0.42 - 0.2 * flat));
      cy = base - hh;
      if (hh >= 5 && t[base * w + x] === STONE) roots(x, base, hh, tr.seed);
      for (let j = 1; j <= hh; j++) put(x, base - j, 92, 64, 42);
      // Old trees have trunks to match, and the giants stand on buttresses.
      if (hh >= 9) for (let j = 1; j <= (hh >= 16 ? hh - 3 : 3); j++) put(x + 1, base - j, 78, 54, 36);
      if (hh >= 20) for (let j = 1; j <= (hh >= 28 ? hh - 3 : 5); j++) put(x - 1, base - j, 84, 58, 38);
      if (hh >= 28) {
        for (let j = 1; j <= 4; j++) {
          const reach = 2 + ((4 - j) >> 1);
          for (let d = 2; d <= reach; d++) {
            put(x - d, base - j, 84, 58, 38);
            put(x + d, base - j, 74, 52, 34);
          }
        }
        // Two limbs carry the crown.
        for (let d = 2; d < rx * 0.55; d++) {
          put(x - d, base - Math.round(hh * 0.7 + d * 0.5), 84, 58, 38);
          put(x + d, base - Math.round(hh * 0.7 + d * 0.5), 74, 52, 34);
        }
      }
    }
    if (dens < 1) bare(x, base, hh, tr.kind, snowy);
    const ty = Math.ceil(ry);
    const tx = Math.ceil(rx) + 1;
    for (let dy = -ty; dy <= ty; dy++) {
      for (let dx = -tx; dx <= tx; dx++) {
        const hsh = hash(dx + tr.seed, dy + tr.x);
        const e = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
        if (e > 1 - ((hsh >> 8) % 5) * 0.07) continue;
        if (tr.kind === BUSH && cy + dy >= base) continue;
        const f = (hsh & 255) / 255;
        if (f < dens) {
          if (bloom && (hsh >> 12) % 4 === 0) {
            if ((tr.seed & 1) === 0) put(x + dx, cy + dy, 246, 176, 204);
            else put(x + dx, cy + dy, 250, 246, 236);
            continue;
          }
          if (evergreen && snowy && dy < -ry * 0.45 && (hsh >> 12) % 3 !== 0) {
            put(x + dx, cy + dy, 236, 242, 250);
            continue;
          }
          let s = dy > ry * 0.35 ? 0.74 : dx + dy < -ry * 0.5 ? 1.2 : (hsh >> 16) % 4 === 0 ? 0.9 : 1;
          // A big crown is made of clumps.
          if (hh > 14) s *= 0.8 + 0.4 * noise(x + dx, cy + dy, 4, tr.seed & 15);
          put(x + dx, cy + dy, cr * s, cg * s, cb * s);
        }
      }
    }
    // Lianas hang from the crowns of the giants while they are in leaf.
    if (tr.kind === OAK && hh >= 22 && dens > 0.3) {
      const n = 3 + (hh >> 3);
      for (let k = 0; k < n; k++) {
        const hsh = hash(tr.seed + k, tr.x);
        const dx = Math.round(((hsh & 255) / 255 - 0.5) * 1.6 * rx);
        const y0 = cy + Math.round(ry * Math.sqrt(Math.max(0, 1 - (dx * dx) / (rx * rx))));
        const len = 3 + ((hsh >> 8) % Math.max(1, (hh * 0.4) | 0));
        for (let j = 0; j < len && y0 + j < base - 1; j++) put(x + dx, y0 + j, (j & 3) === 3 ? 96 : 44, (j & 3) === 3 ? 150 : 100, 52);
      }
    }
  }

  // A stork's nest on each side tower, and the storks when they are home.
  for (let s = 0; s < 2; s++) {
    const nx = s === 0 ? site.nest : site.nest2;
    if (!nestOn(nx)) continue;
    const ny = ground(nx);
    for (let dx = -2; dx <= 2; dx++) put(nx + dx, ny - 1, INK.n![0], INK.n![1], INK.n![2]);
    if (storksHome()) sprite(STORK, nx, ny - 1, s === 0 ? 1 : -1, false);
  }

  const winter = snowFrac < 0.2;
  for (const b of beasts) {
    const hop = b.kind === 3 && b.wait <= 0 && ((tick >> 3) & 1) === 1 ? 1 : 0;
    sprite(SHAPES[b.kind]!, Math.round(b.x), b.y - hop, b.dir, winter);
  }

  for (const d of debris) put(Math.round(d.x), Math.round(d.y), 196, 190, 176);
  for (const f of flakes) blend(Math.round(f.x), Math.round(f.y), 255, 255, 255, 0.9);

  c.putImageData(img, 0, 0);
}

/** For tests: the kinds of animal on the land. */
export function census(): number[] {
  const n = [0, 0, 0, 0];
  for (const b of beasts) n[b.kind]!++;
  return [n[DEER]!, n[BOAR]!, n[FOX]!, n[3]!];
}
