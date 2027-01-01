import { hash2, noise } from './rng.ts';

/** The world is made of square tables pushed together. The first valley is table 0,0. */
export const TABLE = 56;

/** What the ground of a table is like. Every kind of land bends the usual plan in its own way. */
export type LandKind = 'valley' | 'snow' | 'coast' | 'fen' | 'dry' | 'wood' | 'canyon' | 'lakes' | 'heath' | 'terrace';

export interface Table { id: number; tx: number; ty: number; kind: LandKind; seed: number; pads: [number, number, number][]; /** Are the thickest woods protected? */ groves?: boolean }
interface Grid { h: Float32Array; tree: Float32Array; pads: [number, number, number][] }

const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

type Line = readonly (readonly [number, number])[];
/** The River Lark runs from the eastern hills to the south-west corner of the first valley. */
export const RIVER: Line = [[66, 12], [56, 17], [47, 22], [39, 28], [30, 32], [23, 39], [17, 47], [15, 56], [13, 66]];
/** Kettle Ridge closes off the north-west. */
const RIDGE: Line = [[-6, 21], [9, 20], [18, 13], [23, 6], [24, -6]];

/** Distance to a line, and how far along it the nearest point is. */
export function toLine(line: Line, x: number, y: number): { d: number; side: number } {
  let best = 1e9, side = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, ay] = line[i], [bx, by] = line[i + 1], vx = bx - ax, vy = by - ay;
    const t = Math.min(1, Math.max(0, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy)));
    const px = x - ax - vx * t, py = y - ay - vy * t, d = Math.sqrt(px * px + py * py);
    if (d < best) { best = d; side = Math.sign(vx * (y - ay) - vy * (x - ax)); }
  }
  return { d: best, side };
}

/** Which stage of the first valley opens a point: 1 the meadows, 2 over the river, 3 the woods, 4 behind the ridge, 5 the pass. */
export function valleyZone(x: number, y: number): number {
  const wob = (noise(x * 0.22, y * 0.22, 77) - 0.5) * 3;
  if (toLine(RIVER, x, y).side < 0 || y + wob * 0.2 > 52 && x > 17) return 1;
  const ridge = toLine(RIDGE, x, y).side;
  if (ridge < 0) return 4;
  if (y + wob < 9.5 && x < 47 + wob) return 5;
  if (x + wob > 24 + smooth(12, 30, y) * 10) return 3;
  return 2;
}

const ZONES = new Int8Array(64 * 64);
/** The same, for a lattice point, remembered after the first time. */
export function zoneAt(x: number, y: number): number { if (x < 0 || y < 0 || x > 63 || y > 63) return valleyZone(x, y); const k = y * 64 + x; return (ZONES[k] ||= valleyZone(x, y)); }

const HILLS: readonly (readonly [number, number, number, number])[] = [
  // x, y, height, spread
  [31, 14, 1.5, 6], [50, 6, 1.0, 7], [38, 6, 1.6, 8], [30, 1, 1.9, 7], [6, 7, 1.0, 8], [15, 4, 1.2, 6], [14, 37, 0.7, 5], [37, 51, 0.9, 3.4], [52, 34, 0.9, 5],
  [46, 13, 1.1, 4], [38, 41, 0.7, 3], [21, 30, 0.8, 4], [4, 38, 0.8, 4], [28, 48, 1.0, 5],
];

/** The level ground every table shares along its edges, so neighbours always meet. */
function edgeLevel(x: number, y: number): number {
  const base = 0.45 + noise(x * 0.07, y * 0.07, 5) * 0.5, r = toLine(RIVER, x, y);
  return r.d < 4.2 ? mix(-0.45, base, smooth(1.0, 3.4, r.d)) : base;
}

function valleyLevel(x: number, y: number): number {
  let h = 0.35 + noise(x * 0.09, y * 0.09, 11) * 0.55 + noise(x * 0.24, y * 0.24, 12) * 0.16;
  for (const [hx, hy, a, s] of HILLS) h += a * Math.exp(-((x - hx) ** 2 + (y - hy) ** 2) / (s * s));
  const ridge = toLine(RIDGE, x, y);
  h += (3.1 + noise(x * 0.2, y * 0.2, 13) * 0.7) * Math.exp(-(ridge.d ** 2) / 10.5);
  const river = toLine(RIVER, x, y), wide = 1.15 + noise(x * 0.15, y * 0.15, 14) * 0.5;
  return mix(-0.45, h, smooth(wide - 0.35, wide + 2.6, river.d));
}

export function wildLevel(t: Table, x: number, y: number): number {
  const s = t.seed, n = (f: number, k: number) => noise(x * f, y * f, s + k), ridged = (f: number, k: number) => 1 - Math.abs(n(f, k) * 2 - 1);
  switch (t.kind) {
    case 'snow': return 0.9 + n(0.06, 1) * 1.4 + ridged(0.075, 2) ** 3 * 2.7;
    case 'coast': { const sea = smooth(0.52, 0.66, n(0.05, 1) * 0.7 + (Math.abs(x - t.tx * TABLE - 28) / 28) ** 2 * 0.24 + 0.2); return mix(-0.5, 0.35 + n(0.1, 2) * 0.8, 1 - sea); }
    case 'fen': return 0.12 + n(0.08, 1) * 0.4 - smooth(0.66, 0.74, ridged(0.09, 2)) * 0.55 * smooth(0.35, 0.5, n(0.05, 3));
    case 'dry': return 0.4 + n(0.05, 1) * 0.7 + smooth(0.62, 0.7, n(0.085, 2)) * 1.7;
    case 'wood': return 0.4 + n(0.07, 1) * 1.1 + n(0.18, 2) * 0.3;
    case 'canyon': return mix(1.9 + n(0.06, 1) * 0.6, -0.4, smooth(0.8, 0.95, ridged(0.045, 2)));
    case 'lakes': return mix(0.5 + n(0.1, 1) * 0.8, -0.5, smooth(0.56, 0.66, n(0.085, 2)));
    case 'heath': return 0.5 + n(0.055, 1) * 1.7 + n(0.14, 2) * 0.35;
    case 'terrace': { const v = n(0.055, 1) * 4.2, f = Math.floor(v); return 0.4 + (f + smooth(0.62, 0.98, v - f)) * 0.75; }
    default: return 0.5;
  }
}

/**
 * The protected groves: round stands of old trees, at most one to every eight miles each way.
 * Each keeps clear of the edge of its own square, so there is always a way round between two of them.
 */
export function inGrove(t: Table, x: number, y: number): boolean {
  const cx = Math.floor(x / 8), cy = Math.floor(y / 8); if (hash2(cx, cy, t.seed + 51) < 0.12) return false;
  const gx = cx * 8 + 4 + (hash2(cx, cy, t.seed + 52) - 0.5) * 1.6, gy = cy * 8 + 4 + (hash2(cx, cy, t.seed + 53) - 0.5) * 1.6, r = 1.7 + hash2(cx, cy, t.seed + 54) * 0.9;
  return Math.hypot(x - gx, y - gy) < r && t.pads.every(([px, py]) => Math.hypot(x - px, y - py) > 4.6);
}
/** How wooded a protected grove is. Nothing else is thicker than 1. */
export const GROVE = 1.4;

export const tableOf = (v: number): number => Math.floor(v / TABLE);

/** Heights and trees for every table that has been laid out. Everything here follows from the table list, so it is never saved. */
export class Land {
  tables: Table[] = [];
  private grids = new Map<number, Grid>();
  private at(tx: number, ty: number): number { return (ty + 200) * 400 + tx + 200; }

  add(t: Table): void {
    this.tables.push(t);
    const g: Grid = { h: new Float32Array(TABLE * TABLE), tree: new Float32Array(TABLE * TABLE), pads: t.pads };
    const x0 = t.tx * TABLE, y0 = t.ty * TABLE;
    for (let j = 0; j < TABLE; j++) for (let i = 0; i < TABLE; i++) {
      const x = x0 + i, y = y0 + j;
      let h = t.kind === 'valley' ? valleyLevel(x, y) : wildLevel(t, x, y);
      const rim = Math.min(i, j, TABLE - 1 - i, TABLE - 1 - j);
      h = mix(edgeLevel(x, y), h, smooth(0, t.kind === 'valley' ? 3 : 6, rim));
      for (const [px, py, level] of t.pads) { const d = Math.hypot(x - px, y - py); if (d < 5.2) h = mix(level, h, smooth(3.1, 5.2, d)); }
      g.h[j * TABLE + i] = Math.round(h * 128) / 128;
      const thick = { valley: 0.5, snow: 0.45, coast: 0.3, fen: 0.24, dry: 0.12, wood: 0.86, canyon: 0.25, lakes: 0.55, heath: 0.2, terrace: 0.35 }[t.kind];
      let w = noise(x * 0.16, y * 0.16, t.seed + 31) * 0.75 + noise(x * 0.45, y * 0.45, t.seed + 32) * 0.35;
      if (t.kind === 'valley') w += valleyZone(x, y) === 3 ? 0.2 : -0.08;
      g.tree[j * TABLE + i] = h > 0.12 ? smooth(1 - thick - 0.12, 1 - thick + 0.25, w) : 0;
      if (t.groves) g.tree[j * TABLE + i] = h > 0.12 && inGrove(t, x, y) ? GROVE : g.tree[j * TABLE + i] * 0.6;
    }
    this.grids.set(this.at(t.tx, t.ty), g);
  }
  has(x: number, y: number): boolean { return this.grids.has(this.at(tableOf(x), tableOf(y))); }
  private grid(x: number, y: number): Grid | undefined { return this.grids.get(this.at(tableOf(x), tableOf(y))); }
  /** Height at a lattice point. */
  h(x: number, y: number): number {
    const g = this.grid(x, y);
    if (!g) return edgeLevel(x, y);
    return g.h[(y - tableOf(y) * TABLE) * TABLE + (x - tableOf(x) * TABLE)];
  }
  water(x: number, y: number): boolean { return this.h(x, y) < 0; }
  /** How wooded a point is, 0 to 1, or more in a protected grove. */
  tree(x: number, y: number): number { const g = this.grid(x, y); return g ? g.tree[(y - tableOf(y) * TABLE) * TABLE + (x - tableOf(x) * TABLE)] : 0; }
  /** Height anywhere, for drawing and for the camera. */
  smoothH(x: number, y: number): number {
    const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi;
    return mix(mix(this.h(xi, yi), this.h(xi + 1, yi), u), mix(this.h(xi, yi + 1), this.h(xi + 1, yi + 1), u), v);
  }
  table(x: number, y: number): Table | undefined { return this.tables.find((t) => t.tx === tableOf(x) && t.ty === tableOf(y)); }
}

/** Tables are added in a spiral around the first valley, starting with the one over the pass to the north. */
export function spiral(n: number): [number, number] {
  let x = 0, y = 0, d = 0, run = 1, left = 1, turns = 0;
  const way = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let i = 0; i < n; i++) { x += way[d][0]; y += way[d][1]; if (--left === 0) { d = (d + 1) & 3; if (++turns % 2 === 0) run++; left = run; } }
  return [x, y];
}

/** A level for a place to stand on: the average of the ground around it, kept clear of the water. */
export function padLevel(t: Omit<Table, 'pads'>, px: number, py: number): number {
  let sum = 0, n = 0;
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { sum += t.kind === 'valley' ? valleyLevel(px + i, py + j) : wildLevel(t as Table, px + i, py + j); n++; }
  return Math.max(0.3, Math.round((sum / n) * 32) / 32);
}
export const scatter = hash2;
