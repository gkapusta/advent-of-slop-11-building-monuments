// The land as a grid of cells. People add dressed granite. Everything else here is weather and gravity.
export const AIR = 0;
export const STONE = 1;
export const SAND = 2; // scree, soil, beach, sea bed: loose ground of any kind
export const WATER = 3;
export const MUD = 4; // water that carries one grain
export const BEDROCK = 5;

export const SEA_DEPTH = 30;
// Rest, counted in steps of four ticks, before loose ground grows grass.
export const VEG = 70;
const OLD = 60000;
// Steps of exposure before new stone starts to crack.
const FRESH = 300;
const WEATHER = 0.0011;
const ERODE = 0.012;

export const g = {
  w: 0,
  h: 0,
  sea: 0, // the first row of the sea
  t: new Uint8Array(0),
  age: new Uint16Array(0),
  aux: new Uint8Array(0),
  sup: new Uint8Array(0),
  tick: 0,
  fell: 0, // stone cells that dropped in the last tick
  held: [] as number[], // stone of the stroke being drawn hangs until it is let go
};

let mark = new Uint8Array(0);
let stack = new Int32Array(0);

let seed = 0x2f6e2b1;
export function rnd(): number {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return (seed >>> 0) / 4294967296;
}

function wob(x: number): number {
  return Math.sin(x * 0.11 + 1.3) * 1.1 + Math.sin(x * 0.043 + 4) * 1.4 + Math.sin(x * 0.29) * 0.5;
}

/** Altitudes, in cells above the sea, where the trees and the bare ground end. */
export function treeLine(): number {
  return g.sea * 0.36;
}
export function snowLine(): number {
  return g.sea * 0.45;
}

/** Makes the land for a screen of w by h cells. What was there before is kept, bottom centre. */
export function build(w: number, h: number): { dx: number; dy: number } {
  const old = { w: g.w, h: g.h, t: g.t, age: g.age, aux: g.aux };
  const n = w * h;
  const t = new Uint8Array(n);
  const age = new Uint16Array(n);
  const aux = new Uint8Array(n);
  const sea = h - SEA_DEPTH;
  const half = w * 0.33;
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
      }
    }
  }
  g.w = w;
  g.h = h;
  g.sea = sea;
  g.t = t;
  g.age = age;
  g.aux = aux;
  g.sup = new Uint8Array(n);
  g.held.length = 0;
  mark = new Uint8Array(n);
  stack = new Int32Array(n);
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

/** Lays dressed granite in a disc. Returns how many cells were new. */
export function paint(cx: number, cy: number, r: number): number {
  const { w, h, t, age, aux, held } = g;
  let n = 0;
  const r2 = r * r;
  for (let y = Math.max(0, Math.ceil(cy - r)); y <= Math.min(h - 2, Math.floor(cy + r)); y++) {
    for (let x = Math.max(2, Math.ceil(cx - r)); x <= Math.min(w - 3, Math.floor(cx + r)); x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > r2) continue;
      const i = y * w + x;
      const c = t[i];
      if (c !== AIR && c !== WATER && c !== MUD) continue;
      // Courses of blocks, eight cells by four, in running bond. Bit 0 is the joint.
      const joint = (y & 3) === 3 || ((x + ((y >> 2) & 1) * 4) & 7) === 7;
      t[i] = STONE;
      age[i] = 0;
      aux[i] = (joint ? 1 : 0) | (((rnd() * 128) | 0) << 1);
      held.push(i);
      n++;
    }
  }
  return n;
}

export function release(): void {
  g.held.length = 0;
}

// Stone holds if it is joined, through stone, to something that stands on the ground.
function support(): void {
  const { w, t, sup, held } = g;
  const n = t.length;
  sup.fill(0);
  let sp = 0;
  for (const i of held) {
    if (t[i] === STONE && sup[i] === 0) {
      sup[i] = 1;
      stack[sp++] = i;
    }
  }
  for (let i = n - w - 1; i >= 0; i--) {
    if (t[i] !== STONE) continue;
    const b = t[i + w];
    if (b === BEDROCK || b === SAND) {
      sup[i] = 1;
      stack[sp++] = i;
    }
  }
  while (sp > 0) {
    const i = stack[--sp]!;
    const x = i % w;
    if (i >= w && t[i - w] === STONE && sup[i - w] === 0) {
      sup[i - w] = 1;
      stack[sp++] = i - w;
    }
    if (i + w < n && t[i + w] === STONE && sup[i + w] === 0) {
      sup[i + w] = 1;
      stack[sp++] = i + w;
    }
    if (x > 0 && t[i - 1] === STONE && sup[i - 1] === 0) {
      sup[i - 1] = 1;
      stack[sp++] = i - 1;
    }
    if (x < w - 1 && t[i + 1] === STONE && sup[i + 1] === 0) {
      sup[i + 1] = 1;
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
  const frost = snowLine();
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
        // Corners go first. Water and frost help.
        let p = WEATHER * n * n * (1 + wet * 1.5);
        if (sea - y > frost) p *= 1.8;
        if (rnd() < p) {
          t[i] = SAND;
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
          // Half of the grains are angular and hold on anything short of a two cell drop.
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
      // Standing water above the sea soaks into the ground or dries up.
      if (y < sea && u === AIR) {
        const p = b === SAND ? 0.03 : floor ? 0.004 : 0.0006;
        if (rnd() < p) {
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
