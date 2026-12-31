import { DX, DY, dirOf, key, opp, STEP, turn } from './grid.ts';

/** How a step of track is built. */
export const SURFACE = 0, BRIDGE = 1, TUNNEL = 2, OVER = 3;
export const LINE = 0, LOOP = 1, STATION = 2;
/** Points on either side of the middle of a passing place, and of a station. */
export const LOOP_HALF = 3, STATION_HALF = 2;

export interface Node { id: number; x: number; y: number; segs: number[]; place: number; end: 0 | 1 }
/** A length of track between two nodes. `pts` holds x,y pairs, `hs` a height for each point and `kinds` how each step is built. */
export interface Seg {
  id: number; a: number; b: number; pts: number[]; hs: number[]; kinds: number[]; type: number; place: number;
  double: boolean; stone: boolean; /** Heavy rail, for faster running. */ fast: boolean; snow: number;
  /** Length up to each point. Worked out from `pts`, never saved. */
  cum: number[]; len: number;
}
export interface NetData { nodes: Node[]; segs: Omit<Seg, 'cum' | 'len'>[]; next: number }
interface Use { seg: number; i: number }

export class Net {
  nodes = new Map<number, Node>();
  segs = new Map<number, Seg>();
  /** Which track uses a lattice point. */
  cells = new Map<number, Use[]>();
  /** Diagonal steps, by the lower-left corner of the square they cross and which way they lean. */
  diag = new Map<number, number>();
  /** The station track of each place that has one. */
  station = new Map<number, number>();
  next = 1;
  /** Goes up with every change, so anything worked out from the network knows when to do it again. */
  version = 1;

  // ---- Saving ----

  data(): NetData {
    return { next: this.next, nodes: [...this.nodes.values()].map((n) => ({ ...n, segs: [...n.segs] })), segs: [...this.segs.values()].map((s) => { const { cum: _c, len: _l, ...rest } = s; return { ...rest, pts: [...s.pts], hs: [...s.hs], kinds: [...s.kinds] }; }) };
  }
  load(d: NetData): void {
    this.nodes.clear(); this.segs.clear(); this.cells.clear(); this.diag.clear(); this.station.clear();
    this.next = d.next;
    for (const n of d.nodes) this.nodes.set(n.id, { ...n, segs: [...n.segs] });
    for (const s of d.segs) this.enter({ ...s, pts: [...s.pts], hs: [...s.hs], kinds: [...s.kinds], cum: [], len: 0 });
    this.version++;
  }

  // ---- Reading ----

  steps(s: Seg): number { return s.kinds.length; }
  /** The direction of step i. */
  dir(s: Seg, i: number): number { return dirOf(s.pts[i * 2 + 2] - s.pts[i * 2], s.pts[i * 2 + 3] - s.pts[i * 2 + 1]); }
  /** The direction a train leaves a node in when it enters a segment there. */
  leave(s: Seg, node: number): number { return s.a === node ? this.dir(s, 0) : opp(this.dir(s, this.steps(s) - 1)); }
  other(s: Seg, node: number): number { return s.a === node ? s.b : s.a; }
  /** May a train that arrives over one segment carry on over another? Curves of up to a quarter turn are fine, and stations are never skirted. */
  passes(node: Node, from: Seg, to: Seg): boolean {
    if (from === to) return false;
    if (node.place >= 0 && from.type !== STATION && to.type !== STATION) return false;
    return turn(opp(this.leave(from, node.id)), this.leave(to, node.id)) <= 2;
  }
  /** How the track runs at a point: only the inside of a bridge or tunnel counts as one. */
  kindAt(s: Seg, i: number): number { return i > 0 && i < s.kinds.length && s.kinds[i - 1] === s.kinds[i] ? s.kinds[i] : SURFACE; }
  uses(x: number, y: number): Use[] | undefined { return this.cells.get(key(x, y)); }
  /** Junctions and the ends of stations are where trains get in each other's way. */
  busy(n: Node): boolean { return n.place >= 0 || n.segs.length > 2; }
  axis(place: number): number { const s = this.station.get(place); return s === undefined ? -1 : this.dir(this.segs.get(s)!, 0); }

  // ---- Changing ----

  private enter(s: Seg): Seg {
    s.cum = [0];
    for (let i = 0; i < s.kinds.length; i++) {
      const d = this.dir(s, i);
      s.cum.push(s.cum[i] + STEP[d]);
      if (d & 1) this.diag.set(this.corner(s.pts[i * 2], s.pts[i * 2 + 1], d), s.id);
    }
    s.len = s.cum[s.cum.length - 1];
    for (let i = 0; i <= s.kinds.length; i++) {
      const k = key(s.pts[i * 2], s.pts[i * 2 + 1]), list = this.cells.get(k);
      if (list) list.push({ seg: s.id, i }); else this.cells.set(k, [{ seg: s.id, i }]);
    }
    this.segs.set(s.id, s);
    if (s.type === STATION) this.station.set(s.place, s.id);
    return s;
  }
  private leaveMap(s: Seg): void {
    for (let i = 0; i <= s.kinds.length; i++) {
      const k = key(s.pts[i * 2], s.pts[i * 2 + 1]), list = this.cells.get(k)?.filter((u) => u.seg !== s.id);
      if (list?.length) this.cells.set(k, list); else this.cells.delete(k);
      if (i < s.kinds.length) { const d = this.dir(s, i); if (d & 1) { const c = this.corner(s.pts[i * 2], s.pts[i * 2 + 1], d); if (this.diag.get(c) === s.id) this.diag.delete(c); } }
    }
    this.segs.delete(s.id);
    if (s.type === STATION) this.station.delete(s.place);
  }
  /** One number for the square a diagonal step crosses. Both diagonals of a square share it. */
  corner(x: number, y: number, d: number): number { return key(Math.min(x, x + DX[d]), Math.min(y, y + DY[d])); }

  private node(x: number, y: number, place = -1, end: 0 | 1 = 0): Node { const n: Node = { id: this.next++, x, y, segs: [], place, end }; this.nodes.set(n.id, n); return n; }
  private seg(a: number, b: number, pts: number[], hs: number[], kinds: number[], type: number, like?: Partial<Seg>): Seg {
    const s = this.enter({ id: this.next++, a, b, pts, hs, kinds, type, place: -1, double: false, stone: false, fast: false, snow: 0, ...like, cum: [], len: 0 });
    this.nodes.get(a)!.segs.push(s.id); this.nodes.get(b)!.segs.push(s.id);
    return s;
  }
  private drop(s: Seg): void {
    this.leaveMap(s);
    for (const id of [s.a, s.b]) { const n = this.nodes.get(id)!; n.segs = n.segs.filter((v) => v !== s.id); }
  }

  /** Puts up a station along a direction. */
  addStation(place: number, x: number, y: number, h: number, d: number): Seg {
    const pts: number[] = [], hs: number[] = [], kinds: number[] = [];
    for (let i = -STATION_HALF; i <= STATION_HALF; i++) { pts.push(x + DX[d] * i, y + DY[d] * i); hs.push(h); if (i < STATION_HALF) kinds.push(SURFACE); }
    const a = this.node(pts[0], pts[1], place, 0), b = this.node(pts[pts.length - 2], pts[pts.length - 1], place, 1);
    this.version++;
    return this.seg(a.id, b.id, pts, hs, kinds, STATION, { place });
  }

  /** Cuts a segment at a point and returns the node there. */
  split(s: Seg, i: number): Node {
    if (i <= 0) return this.nodes.get(s.a)!;
    if (i >= s.kinds.length) return this.nodes.get(s.b)!;
    this.drop(s);
    const n = this.node(s.pts[i * 2], s.pts[i * 2 + 1]), like = { double: s.double, stone: s.stone, fast: s.fast, snow: s.snow, type: s.type };
    this.seg(s.a, n.id, s.pts.slice(0, i * 2 + 2), s.hs.slice(0, i + 1), s.kinds.slice(0, i), s.type, like);
    this.seg(n.id, s.b, s.pts.slice(i * 2), s.hs.slice(i), s.kinds.slice(i), s.type, like);
    this.version++;
    return n;
  }
  /** Lays a new line between two nodes. */
  lay(a: number, b: number, pts: number[], hs: number[], kinds: number[]): Seg { this.version++; return this.seg(a, b, pts, hs, kinds, LINE); }

  /** Can a passing place go here? It needs plain track all along and a little room at both ends. */
  loopFits(s: Seg, i: number): boolean {
    if (s.type !== LINE || s.double || i - LOOP_HALF < 2 || i + LOOP_HALF > s.kinds.length - 2) return false;
    for (let k = i - LOOP_HALF; k < i + LOOP_HALF; k++) if (s.kinds[k] !== SURFACE) return false;
    for (let k = i - LOOP_HALF; k <= i + LOOP_HALF; k++) if ((this.uses(s.pts[k * 2], s.pts[k * 2 + 1])?.length ?? 0) > 1) return false;
    return true;
  }
  /** The nearest point on a segment where a passing place fits, or -1. */
  loopSpot(s: Seg, i: number): number {
    for (let r = 0; r <= s.kinds.length; r++) { if (this.loopFits(s, i + r)) return i + r; if (this.loopFits(s, i - r)) return i - r; }
    return -1;
  }
  addLoop(s: Seg, i: number): Seg {
    const far = this.split(s, i + LOOP_HALF), first = [...far.segs].map((v) => this.segs.get(v)!).find((v) => v.a === s.a && v.b === far.id)!;
    const near = this.split(first, i - LOOP_HALF);
    const mid = near.segs.map((v) => this.segs.get(v)!).find((v) => v.a === near.id && v.b === far.id)!;
    mid.type = LOOP; this.version++;
    return mid;
  }

  /** Points where a branch may join: plain straight track, two steps clear of anything else. */
  joinFits(s: Seg, i: number): boolean {
    if (s.type !== LINE || i < 0 || i > s.kinds.length) return false;
    if (i === 0 || i === s.kinds.length) { const n = this.nodes.get(i ? s.b : s.a)!; return n.place < 0 && n.segs.length === 3; }
    if (i < 3 || i > s.kinds.length - 3) return false;
    return s.kinds[i - 1] === SURFACE && s.kinds[i] === SURFACE && this.dir(s, i - 1) === this.dir(s, i) && (this.uses(s.pts[i * 2], s.pts[i * 2 + 1])?.length ?? 0) === 1;
  }
  joinSpot(s: Seg, i: number, reach = 4): number {
    for (let r = 0; r <= reach; r++) { if (this.joinFits(s, i + r)) return i + r; if (this.joinFits(s, i - r)) return i - r; }
    return -1;
  }

  /** Takes up a segment. A passing place turns back into plain track, and leftover ends are tidied. */
  remove(s: Seg): void {
    if (s.type === LOOP) { s.type = LINE; this.heal(s.a); this.heal(s.b); this.version++; return; }
    if (s.type === STATION) return;
    this.drop(s);
    for (const id of [s.a, s.b]) this.heal(id);
    this.version++;
  }
  /** Joins the two halves at a node that no longer does anything, and takes away stations that lost all their track. */
  private heal(id: number): void {
    const n = this.nodes.get(id);
    if (!n) return;
    if (n.place >= 0) {
      const st = this.segs.get(this.station.get(n.place) ?? -1);
      if (st && this.nodes.get(st.a)!.segs.length === 1 && this.nodes.get(st.b)!.segs.length === 1) { this.drop(st); this.nodes.delete(st.a); this.nodes.delete(st.b); }
      return;
    }
    if (n.segs.length === 0) { this.nodes.delete(id); return; }
    if (n.segs.length === 1) {
      // A loose passing place has nothing left to pass between.
      const s = this.segs.get(n.segs[0])!; if (s.type === LOOP) s.type = LINE; return;
    }
    if (n.segs.length !== 2) return;
    const [p, q] = n.segs.map((v) => this.segs.get(v)!);
    if (p === q || p.type !== q.type || p.double !== q.double || p.type !== LINE) return;
    if (turn(opp(this.leave(p, id)), this.leave(q, id)) > 1) return;
    const A = p.b === id ? { a: p.a, pts: p.pts, hs: p.hs, kinds: p.kinds } : { a: p.b, ...flip(p) }, B = q.a === id ? { b: q.b, pts: q.pts, hs: q.hs, kinds: q.kinds } : { b: q.a, ...flip(q) };
    this.drop(p); this.drop(q); this.nodes.delete(id);
    this.seg(A.a, B.b, [...A.pts, ...B.pts.slice(2)], [...A.hs, ...B.hs.slice(1)], [...A.kinds, ...B.kinds], LINE, { double: p.double, stone: p.stone && q.stone, fast: p.fast && q.fast, snow: Math.max(p.snow, q.snow) });
  }
}

function flip(s: Seg): { pts: number[]; hs: number[]; kinds: number[] } {
  const pts: number[] = [];
  for (let i = s.kinds.length; i >= 0; i--) pts.push(s.pts[i * 2], s.pts[i * 2 + 1]);
  return { pts, hs: [...s.hs].reverse(), kinds: [...s.kinds].reverse() };
}
