import type { Net, Node, Seg } from '../sim/net.ts';
import { LINE, LOOP, STATION } from '../sim/net.ts';
import { THROUGH, type Mover, type Step } from '../sim/traffic.ts';

/** Sideways place of each road in a station, to the right of its own direction. Platform faces lie between them. */
export const LANE = 0.24;
const ROADS = [-0.24, 0.96, -1.2, 1.92];
/** The first platform always lies on the far side, so its building faces the player. */
export const farSide = (s: Seg): number => { const dx = s.pts[2] - s.pts[0], dy = s.pts[3] - s.pts[1]; return dx < 0 || (dx === 0 && dy > 0) ? -1 : 1; };
export const roadOffset = (s: Seg, slot: number): number => (slot >= THROUGH ? 0.24 : ROADS[slot]) * farSide(s);
/** How far from a station the tracks have come together. */
export const FAN = 2.3;
export const twoWay = (s: Seg): boolean => s.type === LOOP || (s.type === LINE && s.double);
const ease = (t: number): number => { const v = Math.min(1, Math.max(0, t)); return v * v * (3 - 2 * v); };

/** A smooth line through lattice points: x, y, height for each point. */
export interface Poly { p: number[]; cum: number[] }
export interface Point { x: number; y: number; h: number; dx: number; dy: number; dh: number }
/** Position and direction at a distance along. The curve swings wide of the corners, as real track does. */
export function along(c: Poly, d: number, out: Point): Point {
  const { p, cum } = c, n = cum.length - 1; let lo = 0, hi = n - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cum[m] <= d) lo = m; else hi = m - 1; }
  const l = cum[lo + 1] - cum[lo] || 1, t = (d - cum[lo]) / l, P = (i: number, k: number): number => { if (i < 0) return p[k] * (1 - i) + p[3 + k] * i; if (i > n) return p[n * 3 + k] * (1 + i - n) - p[(n - 1) * 3 + k] * (i - n); return p[i * 3 + k]; };
  const u = 1 - t, a = (u * u * u) / 6, b = (3 * t * t * t - 6 * t * t + 4) / 6, e = (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6, f = (t * t * t) / 6, A = (-u * u) / 2, B = (3 * t * t - 4 * t) / 2, E = (-3 * t * t + 2 * t + 1) / 2, F = (t * t) / 2;
  const q = (k: number) => P(lo - 1, k) * a + P(lo, k) * b + P(lo + 1, k) * e + P(lo + 2, k) * f, r = (k: number) => P(lo - 1, k) * A + P(lo, k) * B + P(lo + 1, k) * E + P(lo + 2, k) * F;
  out.x = q(0); out.y = q(1); out.h = q(2); out.dx = r(0); out.dy = r(1); out.dh = r(2); const m = Math.hypot(out.dx, out.dy) || 1; out.dx /= m; out.dy /= m; out.dh /= m;
  return out;
}
/** Adds a segment's points to a line, in the direction of travel. */
export function append(c: Poly, s: Seg, rev: boolean): void {
  const n = s.kinds.length;
  for (let i = c.p.length ? 1 : 0; i <= n; i++) {
    const k = rev ? n - i : i, l = c.cum.length; c.p.push(s.pts[k * 2], s.pts[k * 2 + 1], s.hs[k]);
    if (!l) c.cum.push(0); else { const q = c.p.length; c.cum.push(c.cum[l - 1] + Math.hypot(c.p[q - 3] - c.p[q - 6], c.p[q - 2] - c.p[q - 5])); }
  }
}
/** The sideways shift at a node between two pieces, for a train that runs from one to the other. */
export function nodeShift(net: Net, node: Node, a: Seg | null, aOff: number, b: Seg | null, bOff: number): number {
  if (a?.type === STATION) return aOff; if (b?.type === STATION) return bOff;
  return a && b && twoWay(a) && twoWay(b) && node.segs.length === 2 && net.passes(node, a, b) ? LANE : 0;
}
/** The shift inside a piece, moving from its first node's value to its own and on to its last. */
export function shift(core: number, o0: number, o1: number, d: number, len: number, station0: boolean, station1: boolean): number {
  const r0 = station0 ? FAN : 1.05, r1 = station1 ? FAN : 1.05, half = len / 2;
  return d < half ? o0 + (core - o0) * ease(d / Math.min(r0, half)) : o1 + (core - o1) * ease((len - d) / Math.min(r1, half));
}
export const coreShift = (s: Seg, st: Step): number => (s.type === STATION ? roadOffset(s, st.slot ?? THROUGH) * (st.rev ? -1 : 1) : twoWay(s) ? LANE : 0);

/** The line a train runs on right now, with the way it moves across to platforms and passing places. */
export class Trace {
  key = ''; poly: Poly = { p: [], cum: [] }; private parts: { from: number; len: number; core: number; o0: number; o1: number; s0: boolean; s1: boolean }[] = []; lead = 0;
  /** Works the line out again if the train's path has changed. */
  follow(net: Net, t: Mover): void {
    let key = `${net.version}`; for (const st of t.path) key += `,${st.seg}${st.rev ? 'r' : ''}${st.slot ?? ''}`;
    if (key === this.key) return;
    const old = this.poly, oldParts = this.parts, oldLead = this.lead, c: Poly = { p: [], cum: [] }; for (const st of t.path) append(c, net.segs.get(st.seg)!, st.rev);
    // Keep one point from the track already behind, so the tail does not twitch when a piece is handed back.
    let before = -1; for (let i = 1; i < old.cum.length; i++) if (old.p[i * 3] === c.p[0] && old.p[i * 3 + 1] === c.p[1]) { before = i; break; }
    let from = 0, o = 0, was: Seg | null = null, wasOff = 0;
    this.lead = 0;
    if (before > 0) {
      const l = old.cum[before] - old.cum[before - 1], part = oldParts.find((q) => Math.abs(q.from + q.len - old.cum[before]) < 0.01); c.p.unshift(old.p[before * 3 - 3], old.p[before * 3 - 2], old.p[before * 3 - 1]); c.cum = [0, ...c.cum.map((v) => v + l)]; this.lead = l; from = l;
      if (part) { o = part.o1; }
    }
    void oldLead;
    const parts: typeof this.parts = [];
    t.path.forEach((st, i) => {
      const s = net.segs.get(st.seg)!, core = coreShift(s, st), node = net.nodes.get(st.rev ? s.b : s.a)!, nx = t.path[i + 1], end = net.nodes.get(st.rev ? s.a : s.b)!, ns = nx ? net.segs.get(nx.seg)! : null;
      const o0 = i ? nodeShift(net, node, was, wasOff, s, core) : s.type === STATION ? core : before > 0 ? o : 0, o1 = nodeShift(net, end, s, core, ns, nx && ns ? coreShift(ns, nx) : 0);
      parts.push({ from, len: s.len, core, o0, o1, s0: node.place >= 0, s1: end.place >= 0 }); from += s.len; was = s; wasOff = core;
    });
    this.parts = parts; this.poly = c; this.key = key;
  }
  /** Where a point on the train is, `s` measured as the simulation does. */
  at(s: number, out: Point): Point {
    const d = s + this.lead; along(this.poly, d, out); let off = 0;
    const q = this.parts.find((v) => d < v.from + v.len) ?? this.parts[this.parts.length - 1];
    if (q) off = d < q.from ? q.o0 : shift(q.core, q.o0, q.o1, d - q.from, q.len, q.s0, q.s1);
    out.x += -out.dy * off; out.y += out.dx * off; return out;
  }
}
export const point = (): Point => ({ x: 0, y: 0, h: 0, dx: 1, dy: 0, dh: 0 });
