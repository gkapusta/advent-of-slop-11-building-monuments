// One pixel per cell, drawn into an image the size of the grid. The canvas is scaled up by CSS.
import { AIR, BEDROCK, MUD, SAND, STONE, VEG, WATER, g, snowLine, treeLine } from './world';
import { birds, clouds, flock, trees } from './life';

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
  for (let x = 0; x < w; x++) snowOff[x] = Math.sin(x * 0.21) * 2.5 + Math.sin(x * 0.57 + 2) * 1.5;
}

function mix(a: number, b: number, f: number): number {
  return a + (b - a) * f;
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

/** How light it is, 0 at night to 1 by day, for a point of the day from 0 to 1. */
export function daylight(day: number): number {
  const el = Math.sin(day * Math.PI * 2) + 0.6;
  return Math.max(0, Math.min(1, (el + 0.2) / 0.45));
}

export function draw(c: CanvasRenderingContext2D, day: number, ghost: { x: number; y: number; r: number } | null): void {
  const { w, h, t, age, aux, sea, tick } = g;
  const ang = day * Math.PI * 2;
  const k = daylight(day);
  const glow = 1 - Math.abs(2 * k - 1);

  // Sky.
  const zr = mix(10, 76, k);
  const zg = mix(14, 146, k);
  const zb = mix(44, 226, k);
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
  const sx = Math.round(w * (0.5 - 0.44 * Math.cos(ang)));
  const sy = Math.round(sea - Math.sin(ang) * sea * 0.82);
  for (let dy = -26; dy <= 26; dy++) {
    for (let dx = -26; dx <= 26; dx++) {
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= 5.2) blend(sx + dx, sy + dy, 255, mix(214, 246, k), mix(130, 200, k), 1);
      else if (d < 26) blend(sx + dx, sy + dy, 255, 220, 150, Math.pow(1 - d / 26, 2) * 0.55);
    }
  }
  const mx = Math.round(w * (0.5 + 0.44 * Math.cos(ang)));
  const my = Math.round(sea + Math.sin(ang) * sea * 0.82);
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      if (dx * dx + dy * dy > 17) continue;
      // A bite out of one side makes it a moon.
      if ((dx - 2) * (dx - 2) + (dy + 1) * (dy + 1) < 12) continue;
      blend(mx + dx, my + dy, 236, 238, 226, 0.4 + 0.6 * (1 - k));
    }
  }

  // Clouds.
  for (const cl of clouds) {
    const grey = cl.rain > 0 ? 0.7 : 1;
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

  const snow = snowLine();
  const line = treeLine();
  for (let x = 0; x < w; x++) {
    let seen = false; // a solid cell higher up in this column
    let wd = 0; // water cells straight above
    let sd = 0; // solid cells straight above
    let uw = 0; // depth of the water this ground lies under
    let turf = false;
    let white = false;
    let above = AIR;
    const so = snow + snowOff[x]!;
    for (let y = 0; y < h; y++) {
      const i = y * w + x;
      const cell = t[i]!;
      if (cell === AIR) {
        wd = 0;
        sd = 0;
        above = AIR;
        continue;
      }
      let r: number;
      let gr: number;
      let b: number;
      if (cell === WATER || cell === MUD) {
        const below = y + 1 < h ? t[i + w] : BEDROCK;
        if (wd === 0 && above === AIR && below === AIR) {
          r = 176;
          gr = 214;
          b = 240;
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

      const alt = sea - y;
      const n = (aux[i]! >> 1) & 7;
      if (sd === 0) {
        uw = wd;
        turf = false;
        white = false;
      }
      if (cell === STONE) {
        const a = age[i]!;
        const f = a >= 450 ? 1 : a / 450;
        const fresh = 208 + n * 3 - ((aux[i]! & 1) === 1 ? 40 : 0);
        const rock = 104 + n * 6;
        r = mix(fresh, rock + 6, f);
        gr = mix(fresh - 4, rock, f);
        b = mix(fresh - 14, rock + 2, f);
        if (above === AIR && uw === 0) {
          if (!seen && alt > so && a > 20) {
            white = true;
          } else if (a > 500 && alt < line * 1.2) {
            const m = Math.min(0.8, (a - 500) / 900);
            r = mix(r, 92 + n * 3, m);
            gr = mix(gr, 128 + n * 4, m);
            b = mix(b, 62, m);
          }
        } else if (a > 350 && ((aux[i]! >> 4) & 7) === 0) {
          // Lichen.
          r = mix(r, 190, 0.5);
          gr = mix(gr, 176, 0.5);
          b = mix(b, 92, 0.5);
        }
      } else if (cell === SAND) {
        if (sd === 0) {
          if (above === AIR && !seen && alt > so && age[i]! > 6) white = true;
          else turf = above === AIR && y < sea && age[i]! > VEG && alt < (line + so) / 2;
        }
        if (sd === 0 && turf) {
          const f = Math.min(1, alt / line);
          r = 84 + n * 4 + f * 52;
          gr = 152 + n * 5 - f * 14;
          b = 60 + f * 22;
        } else if (sd < 4 && turf) {
          r = 106 + n * 3;
          gr = 78 + n * 2;
          b = 54 + n;
        } else if (sd < 3) {
          if (alt < 4) {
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
      if (white && sd < (alt > so + 14 ? 3 : alt > so + 5 ? 2 : 1)) {
        r = 238 + n;
        gr = 243 + n;
        b = 250;
        if (sd > 0) {
          r -= 14;
          gr -= 10;
        }
      }
      if (uw > 0 && sd < 5) {
        const f = Math.min(0.8, 0.3 + uw * 0.028) * (1 - sd / 5);
        r = mix(r, 16, f);
        gr = mix(gr, 54, f);
        b = mix(b, 100, f);
      }
      sd++;
      wd = 0;
      seen = true;
      above = cell;
      put(x, y, r, gr, b);
    }
  }

  for (const tr of trees) {
    const hh = Math.floor(tr.h);
    if (hh < 1) continue;
    const x = tr.x;
    const base = tr.y;
    if (tr.kind === 0) {
      const R = Math.max(1, hh * 0.42);
      const tone = tr.seed % 3;
      const cr = tone === 0 ? 64 : tone === 1 ? 86 : 50;
      const cg = tone === 0 ? 138 : tone === 1 ? 150 : 118;
      const cb = tone === 0 ? 58 : tone === 1 ? 50 : 62;
      for (let j = 1; j <= hh; j++) put(x, base - j, 92, 64, 42);
      if (hh >= 9) for (let j = 1; j <= 3; j++) put(x + 1, base - j, 78, 54, 36);
      const cy = base - hh;
      const top = Math.ceil(R);
      for (let dy = -top; dy <= top; dy++) {
        for (let dx = -top - 2; dx <= top + 2; dx++) {
          const e = (dx / 1.2) * (dx / 1.2) + dy * dy;
          const rough = (((dx * 31 + dy * 17 + tr.seed) >>> 0) % 5) * 0.22 * R;
          if (e > R * R - rough) continue;
          const s = dy > R * 0.35 ? 0.74 : dx + dy < -R * 0.5 ? 1.2 : ((dx * 13 + dy * 7 + tr.seed) & 3) === 0 ? 0.9 : 1;
          put(x + dx, cy + dy, cr * s, cg * s, cb * s);
        }
      }
    } else {
      put(x, base - 1, 84, 58, 40);
      for (let j = 0; j < hh - 1; j++) {
        const half = ((j * 0.3) | 0) + (j % 3 === 2 ? 1 : 0);
        const y = base - hh + j;
        for (let dx = -half; dx <= half; dx++) {
          const s = dx < 0 ? 1.18 : dx === half && half > 0 ? 0.8 : 1;
          put(x + dx, y, 36 * s, 92 * s, 66 * s);
        }
      }
    }
  }

  if (ghost !== null) {
    const r2 = ghost.r * ghost.r;
    for (let dy = -Math.ceil(ghost.r); dy <= Math.ceil(ghost.r); dy++) {
      for (let dx = -Math.ceil(ghost.r); dx <= Math.ceil(ghost.r); dx++) {
        if (dx * dx + dy * dy <= r2) blend(Math.round(ghost.x) + dx, Math.round(ghost.y) + dy, 236, 232, 222, 0.45);
      }
    }
  }

  c.putImageData(img, 0, 0);
}
