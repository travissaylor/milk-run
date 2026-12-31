import { DX, DY, key, opp, STEP, turn } from './grid.ts';
import type { Land } from './land.ts';
import { BRIDGE, LINE, OVER, STATION, STATION_HALF, SURFACE, TUNNEL, type Net, type Seg } from './net.ts';

/** Where a new track starts or ends: at a place, or partway along a track that is already there. A bare point is only for looking ahead while the finger is still moving, and is never built. */
export type End = { place: number } | { seg: number; i: number } | { x: number; y: number };
export interface Spot { x: number; y: number; h: number }
export interface PlanWorld {
  land: Land; net: Net;
  /** Where each place stands. */
  spot(place: number): Spot;
  /** All places whose ground must be kept clear. */
  spots: { id: number; x: number; y: number }[];
  open(x: number, y: number): boolean;
  /** What may be built. */
  can: { bridge: boolean; tunnel: boolean };
  rates: Rates;
}
export interface Rates { track: number; earth: number; bridge: number; tunnel: number; over: number; clear: number }
export const RATES: Rates = { track: 5, earth: 60, bridge: 17, tunnel: 34, over: 45, clear: 2 };

export type Style = 'mine' | 'gentle' | 'cheap';
export interface Plan {
  style: Style; from: End; to: End; pts: number[]; hs: number[]; kinds: number[];
  cost: number; len: number; steep: number; bridge: number; tunnel: number; over: number;
  /** Direction of each station, for places that do not have one yet. */
  axisA: number; axisB: number;
}
export type PlanFail = 'far' | 'closed' | 'water' | 'steep' | 'blocked' | 'short';

const MAX_GRADE = 0.46, LONG_JUMP = 14;

interface Start { x: number; y: number; d: number; pre: number[]; axis: number }

/** Every way track can leave an end: cells to start from and the direction to go on in. */
function leads(w: PlanWorld, e: End, free: (x: number, y: number) => boolean): Start[] {
  const out: Start[] = [];
  if ('place' in e) {
    const p = w.spot(e.place), axis = w.net.axis(e.place);
    for (let d = 0; d < 8; d++) {
      if (axis >= 0 && d !== axis && d !== opp(axis)) continue;
      // A new station needs level, empty ground at both ends.
      if (axis < 0) { let ok = true; for (let i = -STATION_HALF; i <= STATION_HALF; i++) if (i && (w.land.water(p.x + DX[d] * i, p.y + DY[d] * i) || !free(p.x + DX[d] * i, p.y + DY[d] * i))) ok = false; if (!ok) continue; }
      const x = p.x + DX[d] * STATION_HALF, y = p.y + DY[d] * STATION_HALF;
      out.push({ x, y, d, pre: [x, y], axis: axis < 0 ? d : axis });
    }
    return out;
  }
  if ('x' in e) { if (free(e.x, e.y)) for (let d = 0; d < 8; d++) out.push({ x: e.x, y: e.y, d, pre: [e.x, e.y], axis: -1 }); return out; }
  const s = w.net.segs.get(e.seg);
  if (!s || !w.net.joinFits(s, e.i)) return out;
  const x = s.pts[e.i * 2], y = s.pts[e.i * 2 + 1], legs: number[] = [];
  if (e.i === 0 || e.i === s.kinds.length) for (const id of w.net.nodes.get(e.i ? s.b : s.a)!.segs) legs.push(w.net.leave(w.net.segs.get(id)!, e.i ? s.b : s.a));
  else legs.push(w.net.dir(s, e.i), opp(w.net.dir(s, e.i - 1)));
  for (let d = 0; d < 8; d++) {
    if (legs.some((l) => turn(l, d) < 2)) continue;
    const ax = x + DX[d], ay = y + DY[d], bx = ax + DX[d], by = ay + DY[d];
    if (!free(ax, ay) || !free(bx, by)) continue;
    out.push({ x: bx, y: by, d, pre: [x, y, ax, ay, bx, by], axis: -1 });
  }
  return out;
}

/** Distance from each point to the line the finger drew. */
function corridor(finger: readonly number[], x: number, y: number): number {
  let best = 1e9;
  for (let i = 0; i + 3 < finger.length; i += 2) {
    const ax = finger[i], ay = finger[i + 1], vx = finger[i + 2] - ax, vy = finger[i + 3] - ay, l = vx * vx + vy * vy, t = l ? Math.min(1, Math.max(0, ((x - ax) * vx + (y - ay) * vy) / l)) : 0;
    best = Math.min(best, Math.hypot(x - ax - vx * t, y - ay - vy * t));
  }
  return best;
}

const TASTE: Record<Style, { money: number; len: number; grade: number; finger: number }> = {
  mine: { money: 0.03, len: 1, grade: 9, finger: 1.1 },
  gentle: { money: 0.012, len: 1, grade: 95, finger: 0 },
  cheap: { money: 0.2, len: 0.12, grade: 1.5, finger: 0 },
};

/** Finds a route for new track. Turns are never sharper than an eighth, water needs a bridge, and other track is crossed on an arch. */
export function planTrack(w: PlanWorld, from: End, to: End, style: Style, finger: readonly number[] = []): Plan | PlanFail {
  const { land, net } = w, taste = TASTE[style];
  const at = (e: End): { x: number; y: number } => { if ('place' in e) return w.spot(e.place); if ('x' in e) return e; const s = net.segs.get(e.seg)!; return { x: s.pts[e.i * 2], y: s.pts[e.i * 2 + 1] }; };
  const A = at(from), B = at(to);
  let x0 = Math.min(A.x, B.x), x1 = Math.max(A.x, B.x), y0 = Math.min(A.y, B.y), y1 = Math.max(A.y, B.y);
  for (let i = 0; i + 1 < finger.length; i += 2) { x0 = Math.min(x0, finger[i]); x1 = Math.max(x1, finger[i]); y0 = Math.min(y0, finger[i + 1]); y1 = Math.max(y1, finger[i + 1]); }
  x0 = Math.floor(x0) - 9; y0 = Math.floor(y0) - 9; x1 = Math.ceil(x1) + 9; y1 = Math.ceil(y1) + 9;
  const W = x1 - x0 + 1, H = y1 - y0 + 1;
  if (W * H > 26000) return 'far';

  // What stands on each point, worked out once: 0 free, 1 plain track to arch over, 2 shut.
  const mine = new Set<number>(); if ('place' in from) mine.add(from.place); if ('place' in to) mine.add(to.place);
  const state = new Uint8Array(W * H), hs = new Float32Array(W * H), corr = taste.finger && finger.length > 3 ? new Float32Array(W * H) : null;
  // Is the land under a dust sheet to blame if there is no way through?
  let closed = false; for (let k = 0; k <= 20; k++) { const x = Math.round(A.x + ((B.x - A.x) * k) / 20), y = Math.round(A.y + ((B.y - A.y) * k) / 20); if (land.has(x, y) && !w.open(x, y)) closed = true; }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = x0 + i, y = y0 + j, c = j * W + i;
    if (!land.has(x, y) || !w.open(x, y)) { state[c] = 2; continue; } hs[c] = land.h(x, y);
    const uses = net.uses(x, y); let st = 0;
    if (uses) for (const u of uses) {
      const s = net.segs.get(u.seg)!, k = net.kindAt(s, u.i);
      if (k === TUNNEL) continue;
      if ((k === BRIDGE || k === OVER) && s.hs[u.i] - hs[c] > 0.62) continue;
      st = Math.max(st, s.type === LINE && k === SURFACE && u.i > 1 && u.i < s.kinds.length - 1 && net.dir(s, u.i - 1) === net.dir(s, u.i) ? 1 : 2);
    }
    state[c] = st;
    if (corr) corr[c] = corridor(finger, x, y);
  }
  for (const p of w.spots) {
    const r = mine.has(p.id) ? 1.5 : 2.4;
    for (let y = p.y - 3; y <= p.y + 3; y++) for (let x = p.x - 3; x <= p.x + 3; x++) if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && Math.hypot(x - p.x, y - p.y) <= r) state[(y - y0) * W + x - x0] = 2;
  }
  const inside = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1, idx = (x: number, y: number) => (y - y0) * W + x - x0;
  const free = (x: number, y: number) => inside(x, y) && state[idx(x, y)] === 0 && hs[idx(x, y)] >= 0;
  /** Ground a station end may stand on: its own yard is fine, other track is not. */
  const yard = (x: number, y: number) => inside(x, y) && !net.uses(x, y) && w.open(x, y);
  const starts = leads(w, from, 'place' in from ? yard : free), ends = leads(w, to, 'place' in to ? yard : free);
  if (!starts.length || !ends.length) return 'blocked';

  const N = W * H * 8, cost = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), jump = new Uint8Array(N), how = new Uint8Array(N);
  const goal = new Map<number, Start[]>(), heap = new Heap(), gx = B.x, gy = B.y, unit = taste.len + taste.money * w.rates.track * 0.98;
  const guess = (x: number, y: number) => Math.max(0, Math.hypot(x - gx, y - gy) - 3) * unit;
  for (const e of ends) { const k = idx(e.x, e.y); const l = goal.get(k); if (l) l.push(e); else goal.set(k, [e]); }
  for (const s of starts) { if (!inside(s.x, s.y)) continue; const n = idx(s.x, s.y) * 8 + s.d; cost[n] = 0; how[n] = 9; heap.push(n, guess(s.x, s.y)); }
  const startOf = new Map<number, Start>(); for (const s of starts) startOf.set(idx(s.x, s.y) * 8 + s.d, s);
  const endCells = new Set(ends.map((e) => idx(e.x, e.y)));

  let found = -1, last: Start | null = null, steepest = false;
  while (heap.size) {
    const n = heap.pop(), c = n >> 3, d = n & 7, cx = x0 + (c % W), cy = y0 + Math.floor(c / W), g = cost[n];
    const e = goal.get(c)?.find((v) => turn(d, opp(v.d)) <= ('place' in to ? 1 : 0));
    if (e && how[n] !== 9) { found = n; last = e; break; }
    if (heap.last > g + guess(cx, cy) + 1e-3) continue;
    const first = how[n] === 9;
    for (let t = -1; t <= 1; t++) {
      if (t && first && !('place' in from)) continue;
      const nd = (d + t) & 7, nx = cx + DX[nd], ny = cy + DY[nd];
      if (!inside(nx, ny)) continue;
      const nc = idx(nx, ny), len = STEP[nd], st = state[nc], h0 = hs[c], h1 = hs[nc], goalCell = endCells.has(nc);
      const cross = nd & 1 ? net.diag.get(net.corner(cx, cy, nd)) : undefined;
      if ((st === 0 || goalCell && st === 2 && 'place' in to) && h1 >= 0 && cross === undefined) {
        const grade = Math.abs(h1 - h0) / len;
        if (grade <= MAX_GRADE) {
          const money = len * (w.rates.track + grade * grade * w.rates.earth);
          relax(n, nc * 8 + nd, g + len * taste.len + money * taste.money + grade * grade * len * taste.grade + (t ? 0.22 : 0) + (corr ? corr[nc] * len * taste.finger : 0), 1, SURFACE, nx, ny);
        } else steepest = true;
      }
      if (first) continue;
      // An arch over plain track that runs square to this one.
      if (st === 1) {
        const use = net.uses(nx, ny)!.map((u) => ({ s: net.segs.get(u.seg)!, i: u.i })).find((u) => net.kindAt(u.s, u.i) === SURFACE), bx = nx + DX[nd], by = ny + DY[nd];
        if (use && turn(net.dir(use.s, use.i), nd) === 2 && free(bx, by)) {
          const bc = idx(bx, by); relax(n, bc * 8 + nd, g + 2 * len * taste.len + (w.rates.over + 2 * len * w.rates.track) * taste.money + 0.8 + (corr ? corr[bc] * 2 * len * taste.finger : 0), 2, OVER, bx, by);
        }
      }
      // A straight bridge or tunnel to where the ground comes back.
      const low = h1 < 0 || h1 < h0 - 0.36, high = h1 > h0 + 0.2;
      if (low && w.can.bridge || high && w.can.tunnel) {
        for (let L = 2; L <= LONG_JUMP; L++) {
          const bx = cx + DX[nd] * L, by = cy + DY[nd] * L;
          if (!inside(bx, by)) break;
          const bc = idx(bx, by); if (state[bc] !== 0 || hs[bc] < 0) { if (state[bc] === 2 && low) break; continue; }
          const rise = (hs[bc] - h0) / (L * len); if (Math.abs(rise) > (low ? 0.16 : 0.12)) continue;
          let ok = true, tall = 0;
          for (let k = 1; k < L && ok; k++) {
            const kc = idx(cx + DX[nd] * k, cy + DY[nd] * k), line = h0 + rise * k * len, ground = hs[kc];
            if (low) { if (state[kc] === 2 || ground > line - (ground < 0 ? 0.2 : 0.18) || state[kc] === 1 && ground > line - 0.62) ok = false; tall = Math.max(tall, line - Math.max(-0.4, ground)); }
            else if (ground < line + (k === 1 || k === L - 1 ? 0.16 : 0.42) || net.uses(cx + DX[nd] * k, cy + DY[nd] * k)?.some((u) => net.kindAt(net.segs.get(u.seg)!, u.i) === TUNNEL)) ok = false;
          }
          if (!ok) continue;
          const len2 = L * len, money = len2 * (low ? w.rates.bridge * (1 + tall * 0.35) : w.rates.tunnel);
          relax(n, bc * 8 + nd, g + len2 * taste.len + money * taste.money + rise * rise * len2 * taste.grade + 0.3 + (corr ? corr[bc] * len2 * taste.finger * 0.5 : 0), L, low ? BRIDGE : TUNNEL, bx, by);
        }
      }
    }
  }
  function relax(a: number, b: number, g: number, L: number, k: number, x: number, y: number): void {
    if (g >= cost[b] - 1e-6) return;
    cost[b] = g; prev[b] = a; jump[b] = L; how[b] = k; heap.push(b, g + guess(x, y));
  }
  if (found < 0 || !last) return steepest ? 'steep' : closed ? 'closed' : !w.can.bridge ? 'water' : 'blocked';

  // Walk back and write the steps out one by one.
  const chain: number[] = []; for (let n = found; n >= 0; n = prev[n]) chain.push(n);
  chain.reverse();
  const begin = startOf.get(chain[0])!, pts = [...begin.pre], kinds: number[] = [];
  for (let i = 2; i < begin.pre.length; i += 2) kinds.push(SURFACE);
  for (let i = 1; i < chain.length; i++) {
    const n = chain[i], d = n & 7, L = jump[n];
    for (let k = 1; k <= L; k++) { pts.push(pts[pts.length - 2] + DX[d], pts[pts.length - 1] + DY[d]); kinds.push(how[n]); }
  }
  for (let i = last.pre.length - 4; i >= 0; i -= 2) { pts.push(last.pre[i], last.pre[i + 1]); kinds.push(SURFACE); }
  if (kinds.length < 5) return 'short';
  const plan: Plan = { style, from, to, pts, kinds, ...profile(w, pts, kinds), axisA: begin.axis, axisB: last.axis };
  return plan;
}

/** Works out the height of the track and what it costs. Cuttings and embankments take the edge off small bumps. */
export function profile(w: PlanWorld, pts: number[], kinds: number[]): Pick<Plan, 'hs' | 'cost' | 'len' | 'steep' | 'bridge' | 'tunnel' | 'over'> {
  const n = kinds.length, ground: number[] = [], len: number[] = [];
  for (let i = 0; i <= n; i++) ground.push(w.land.h(pts[i * 2], pts[i * 2 + 1]));
  for (let i = 0; i < n; i++) len.push(Math.hypot(pts[i * 2 + 2] - pts[i * 2], pts[i * 2 + 3] - pts[i * 2 + 1]));
  let hs = [...ground];
  const fixed = hs.map((_, i) => i === 0 || i === n || kinds[i - 1] !== SURFACE || kinds[i] !== SURFACE);
  for (let r = 0; r < 5; r++) hs = hs.map((h, i) => (fixed[i] ? h : hs[i - 1] * 0.25 + h * 0.5 + hs[i + 1] * 0.25));
  // Bridges and tunnels run straight between their ends.
  for (let i = 0; i < n; i++) {
    if (kinds[i] !== BRIDGE && kinds[i] !== TUNNEL) continue;
    let j = i; while (j < n && kinds[j] === kinds[i]) j++;
    for (let k = i + 1; k < j; k++) hs[k] = hs[i] + ((hs[j] - hs[i]) * (k - i)) / (j - i);
    i = j - 1;
  }
  // An arch lifts the track clear, with ramps on both sides.
  for (let i = 0; i + 1 < n; i++) if (kinds[i] === OVER && kinds[i + 1] === OVER) {
    const top = ground[i + 1] + 0.6;
    for (let k = 0; k <= n; k++) { const lift = top - Math.abs(k - i - 1) * 0.16; if (Math.abs(k - i - 1) < 5 && k > 0 && k < n && kinds[k] !== TUNNEL && kinds[k - 1] !== TUNNEL) hs[k] = Math.max(hs[k], lift); }
    i++;
  }
  hs = hs.map((h) => Math.round(h * 256) / 256);
  let cost = 0, total = 0, steep = 0, bridge = 0, tunnel = 0, over = 0;
  for (let i = 0; i < n; i++) {
    total += len[i]; steep = Math.max(steep, Math.abs(hs[i + 1] - hs[i]) / len[i]);
    if (kinds[i] === BRIDGE) { bridge += len[i]; cost += len[i] * w.rates.bridge * (1 + Math.max(0, hs[i] - Math.max(-0.4, ground[i])) * 0.35); continue; }
    if (kinds[i] === TUNNEL) { tunnel += len[i]; cost += len[i] * w.rates.tunnel; continue; }
    if (kinds[i] === OVER) { over += 0.5; cost += w.rates.over / 2; }
    const g = Math.abs(ground[i + 1] - ground[i]) / len[i];
    cost += len[i] * (w.rates.track + g * g * w.rates.earth + w.land.tree(pts[i * 2], pts[i * 2 + 1]) * w.rates.clear) + Math.abs(hs[i] - ground[i]) * w.rates.earth * 0.12;
  }
  return { hs, cost: Math.max(5, Math.round(cost / 5) * 5), len: total, steep, bridge, tunnel, over };
}

/** Puts a plan on the ground. Returns the new track. */
export function build(w: PlanWorld, p: Plan): Seg {
  if ('x' in p.from || 'x' in p.to) throw new Error('Track needs somewhere to go');
  const { net } = w, node = (e: End, first: boolean): number => {
    if ('place' in e) {
      const s = w.spot(e.place), id = net.station.get(e.place), st = id === undefined ? net.addStation(e.place, s.x, s.y, s.h, first ? p.axisA : p.axisB) : net.segs.get(id)!;
      const n = p.kinds.length, x = first ? p.pts[0] : p.pts[n * 2], y = first ? p.pts[1] : p.pts[n * 2 + 1], a = net.nodes.get(st.a)!;
      return a.x === x && a.y === y ? st.a : st.b;
    }
    // The first end may have cut the track the second one names, so look the point up again.
    const n = p.kinds.length, x = first ? p.pts[0] : p.pts[n * 2], y = first ? p.pts[1] : p.pts[n * 2 + 1];
    for (const v of net.nodes.values()) if (v.x === x && v.y === y && v.place < 0) return v.id;
    const use = net.uses(x, y)!.map((u) => ({ s: net.segs.get(u.seg)!, i: u.i })).find((u) => u.s.type !== STATION)!;
    return net.split(use.s, use.i).id;
  };
  const a = node(p.from, true), b = node(p.to, false), hs = [...p.hs];
  // Meet the track that is already there at its own height.
  for (const [id, i, step] of [[a, 0, 1], [b, hs.length - 1, -1]] as const) {
    const n = net.nodes.get(id)!, s = n.segs.length ? net.segs.get(n.segs[0])! : null;
    if (!s) continue;
    const off = (s.a === id ? s.hs[0] : s.hs[s.hs.length - 1]) - hs[i];
    for (let k = 0; k < 4 && k < hs.length / 2; k++) hs[i + k * step] += off * (1 - k / 4);
  }
  return net.lay(a, b, [...p.pts], hs, [...p.kinds]);
}

class Heap {
  private n: number[] = []; private f: number[] = []; size = 0; last = 0;
  push(v: number, f: number): void {
    let i = this.size++; const { n, f: F } = this;
    while (i) { const p = (i - 1) >> 1; if (F[p] <= f) break; n[i] = n[p]; F[i] = F[p]; i = p; }
    n[i] = v; F[i] = f;
  }
  pop(): number {
    const { n, f } = this, out = n[0]; this.last = f[0]; const s = --this.size, v = n[s], w = f[s]; let i = 0;
    for (;;) { let c = i * 2 + 1; if (c >= s) break; if (c + 1 < s && f[c + 1] < f[c]) c++; if (f[c] >= w) break; n[i] = n[c]; f[i] = f[c]; i = c; }
    if (s) { n[i] = v; f[i] = w; }
    return out;
  }
}
export const cellKey = key;
