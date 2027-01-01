import { key } from './grid.ts';
import { LINE, LOOP, STATION, type Net, type Node, type Seg } from './net.ts';

/**
 * Trains share track without ever locking up. Three rules make that certain:
 *
 * 1. A train sets off only when all track up to its next standing place has been given to it, all at once. A standing
 *    place is a station or a piece of two-way track (a passing place or doubled line) that is long enough for it.
 * 2. A station always has room. Trains without a platform wait in the shed, off the running lines.
 * 3. Before a train may stop on two-way track, the game checks that every train standing out on the line could still
 *    be brought home one after the other. If not, it waits where it is.
 * 4. Junctions and platforms are taken only on the way in, so they are not kept empty for a train that is still far off.
 *    A train takes a junction only when it can get its tail clear again without asking for anything more, so whoever
 *    is on a junction always leaves it.
 *
 * So there is always at least one train that can move, and the one that has waited longest has first claim.
 */
export const DT = 0.1;
/** Slots in a station: platforms count from 0, then the through road, then the shed. */
export const THROUGH = 100, SHED = 101;
/** The longest trains reach a little over the ends of a station. That does not count as standing on the points. */
const OVERHANG = 0.3, HEADWAY = 0.9, SPACE = 0.5, BRAKE = 1.5, MARGIN: Record<number, number> = { [LOOP]: 0.7, [LINE]: 1.1 };
/** How far before a junction, or before the points of a station, a train stops to wait for them. */
const POINTS = 0.9, YARD = 2.4;
/** Sideways place of each road in a station, to the right of its own direction, and of a train on two-way track. */
export const LANE = 0.24;
const ROADS = [-0.24, 0.96, -1.2, 1.92];
/** The first platform always lies on the far side, so its building faces the player. */
export const farSide = (s: Seg): number => { const dx = s.pts[2] - s.pts[0], dy = s.pts[3] - s.pts[1]; return dx < 0 || (dx === 0 && dy > 0) ? -1 : 1; };
export const roadOffset = (s: Seg, slot: number): number => (slot >= THROUGH ? 0.24 : ROADS[slot]) * farSide(s);

export interface Step { seg: number; rev: boolean; slot?: number }
export type Phase = 'load' | 'queue' | 'ready' | 'run' | 'off';
export interface Mover {
  id: number; len: number; phase: Phase;
  /** Track under the train and granted or planned ahead of it. The train's tail is on the first step. */
  path: Step[]; auth: number; s: number; v: number;
  /** How many of the junctions ahead it has been given: the ends of steps 0 up to this one. */
  got: number;
  /** The station it stands in or left last, and the slot. */
  place: number; slot: number;
  /** Which way it points in the station: along the station track, or against it. */
  rev: boolean;
  /** Seconds left of turning round, and how long it has been kept waiting. */
  turning: number; wait: number;
  /** What it is waiting for. */
  why: Blame | null;
}
export type Blame = { kind: 'track'; id: number } | { kind: 'node'; id: number } | { kind: 'platform'; id: number } | { kind: 'route'; id: number };
export interface Host {
  target(t: Mover): number;
  top(t: Mover): number; accel(t: Mover): number; climb(t: Mover): number;
  /** Loads and unloads. Says true when the train is done. */
  load(t: Mover, dt: number): boolean;
  arrive(t: Mover): void;
  platforms(place: number): number;
  /** Whether a signal box lets trains pass each other on the points of a station. */
  box(place: number): boolean;
  turn(t: Mover): number;
  closed(s: Seg): boolean;
  /** Speed on a piece of track compared with dry, flat track. */
  pace(t: Mover, s: Seg): number;
}
export interface Hot { track: Map<number, number>; node: Map<number, number>; platform: Map<number, number> }

const twoWay = (s: Seg): boolean => s.type === LOOP || (s.type === LINE && s.double);

export class Traffic {
  trains: Mover[] = [];
  /** Seconds of waiting each thing has caused lately. It fades over a few minutes. */
  hot: Hot = { track: new Map(), node: new Map(), platform: new Map() };
  private track = new Map<number, Mover[]>();
  private node = new Map<number, Pass[]>();
  private slots = new Map<number, Mover[]>();
  private routes = new Map<number, Step[] | null>();
  private routeKey = '';
  constructor(public net: Net, public host: Host) {}

  // ---- Where trains are ----

  start(t: Mover, i: number): number { let s = 0; for (let k = 0; k < i; k++) s += this.net.segs.get(t.path[k].seg)!.len; return s; }
  private end(t: Mover, i: number): number { return this.start(t, i + 1); }
  segAt(st: Step): Seg { return this.net.segs.get(st.seg)!; }
  /** The node a train meets when it leaves step i. */
  exit(st: Step): number { const s = this.segAt(st); return st.rev ? s.a : s.b; }
  heightAt(t: Mover, at: number): number {
    let i = 0, base = 0;
    for (; i < t.path.length - 1; i++) { const l = this.segAt(t.path[i]).len; if (at < base + l) break; base += l; }
    const st = t.path[i], s = this.segAt(st), d = Math.min(s.len, Math.max(0, at - base)), u = st.rev ? s.len - d : d;
    let k = 0; while (k < s.kinds.length - 1 && s.cum[k + 1] < u) k++;
    return s.hs[k] + ((s.hs[k + 1] - s.hs[k]) * (u - s.cum[k])) / (s.cum[k + 1] - s.cum[k]);
  }
  /** Whether a train is out on the line and stops there, not at a station. */
  private out(t: Mover): boolean { return t.phase === 'run' && this.segAt(t.path[t.auth]).type !== STATION; }

  // ---- Who holds what ----

  /** Works out every claim again from where the trains are. */
  rebuild(): void {
    for (const t of this.trains) t.got ??= t.auth;
    this.track.clear(); this.node.clear(); this.slots.clear(); this.routes.clear();
    for (const t of this.trains) {
      if (t.phase === 'off') continue;
      if (t.phase !== 'run') { this.take(this.slots, t.place, t); continue; }
      for (let i = 0; i <= t.auth; i++) { const st = t.path[i], s = this.segAt(st); if (s.type !== STATION) this.take(this.track, this.laneKey(s, st.rev), t); else if (st.slot !== undefined) this.take(this.slots, s.place, t); }
      for (let i = 0; i < Math.min(t.got, t.auth); i++) this.hold(t, i);
    }
    for (const [k, list] of this.track) if (list.length > 1) list.sort((a, b) => this.along(b, k) - this.along(a, k));
  }
  private along(t: Mover, k: number): number { const i = t.path.findIndex((st) => this.laneKey(this.segAt(st), st.rev) === k); return t.s - this.start(t, i); }
  private take(m: Map<number, Mover[]>, k: number, t: Mover): void { const l = m.get(k); if (!l) m.set(k, [t]); else if (!l.includes(t)) l.push(t); }
  private free(m: Map<number, Mover[]>, k: number, t: Mover): void { const l = m.get(k); if (!l) return; const i = l.indexOf(t); if (i >= 0) l.splice(i, 1); if (!l.length) m.delete(k); }
  /** Writes a train down as being on the junction after step i. */
  private hold(t: Mover, i: number): void { const n = this.net.nodes.get(this.exit(t.path[i]))!; if (!this.net.busy(n)) return; const p: Pass = { t, a: this.side(n, t.path[i], true), b: this.side(n, t.path[i + 1], false) }, l = this.node.get(n.id); if (l) { if (!l.some((o) => o.t === t)) l.push(p); } else this.node.set(n.id, [p]); }
  private letGo(t: Mover, n: number): void { const l = this.node.get(n)?.filter((o) => o.t !== t); if (l?.length) this.node.set(n, l); else this.node.delete(n); }
  /** Where a train comes onto a junction or leaves it, as a point on a circle around it. */
  private side(n: Node, st: Step, coming: boolean, slot = st.slot): number {
    const s = this.segAt(st); let lat = 0; if (s.type === STATION) { if (slot === undefined || slot === SHED) return NaN; lat = roadOffset(s, slot) * (s.a === n.id ? 1 : -1); } else if (twoWay(s)) lat = coming ? -LANE : LANE; return this.net.leave(s, n.id) + lat / 10;
  }
  /** Whether two ways over a junction get in each other's way. */
  private crosses(n: Node, p: { a: number; b: number }, q: { a: number; b: number }): boolean {
    if (n.place >= 0 && !this.host.box(n.place)) return true; if (![p.a, p.b, q.a, q.b].every(Number.isFinite)) return true;
    const lo = Math.min(p.a, p.b), hi = Math.max(p.a, p.b); if ([q.a, q.b].some((v) => Math.abs(v - lo) < 0.02 || Math.abs(v - hi) < 0.02)) return true; return (q.a > lo && q.a < hi) !== (q.b > lo && q.b < hi);
  }
  /** Trains that are on a junction together although their ways cross. There should never be any. */
  tangled(): string { for (const [id, l] of this.node) for (const p of l) for (const q of l) if (p.t.id < q.t.id && this.crosses(this.net.nodes.get(id)!, p, q)) return `trains ${p.t.id} and ${q.t.id} on junction ${id}`; return ''; }
  /** Trains that stand across one junction and wait for another, which rule 4 forbids. There should never be any. */
  astride(): string { for (const [id, l] of this.node) for (const p of l) if (p.t.v === 0 && p.t.why?.kind === 'node' && p.t.got < p.t.auth && p.t.s >= this.brink(p.t, p.t.got) - 0.01) return `train ${p.t.id} waits for junction ${p.t.why.id} while it stands on ${id}`; return ''; }
  /** Two-way track has one queue for each direction. */
  private laneKey(s: Seg, rev: boolean): number { return twoWay(s) ? s.id * 2 + (rev ? 1 : 0) : s.id * 2; }
  holders(s: Seg, rev = false): Mover[] { return this.track.get(this.laneKey(s, rev)) ?? []; }
  inStation(place: number): Mover[] { return this.slots.get(place) ?? []; }

  private slotOf(t: Mover, place: number): number { if (t.phase !== 'run') return t.slot; const st = t.path.find((p) => p.slot !== undefined && this.segAt(p).place === place); return st?.slot ?? SHED; }
  private platform(place: number): number { const used = new Set(this.inStation(place).map((o) => this.slotOf(o, place))); for (let i = 0; i < this.host.platforms(place); i++) if (!used.has(i)) return i; return -1; }
  /** A free slot for a train that comes to load, or one that only wants to pass. */
  private findSlot(place: number, passing: boolean): number { return this.freeSlots(place, passing)[0]; }
  /** Every road that would do, the best first. The shed is only there for when nothing else is free. */
  private freeSlots(place: number, passing: boolean): number[] {
    const used = new Set(this.inStation(place).map((o) => this.slotOf(o, place))), out: number[] = [], n = this.host.platforms(place), add = (k: number) => { if (!used.has(k)) out.push(k); };
    if (passing) add(THROUGH);
    // Trains already queueing here come first.
    if (passing || !this.trains.some((o) => o.phase === 'queue' && o.place === place)) for (let i = 0; i < n; i++) add(passing ? n - 1 - i : i);
    if (!passing && !out.length) add(THROUGH); return out.length ? out : [SHED];
  }

  // ---- Routes ----

  /** The way from one place to another, as steps from station to station, or null. */
  route(from: number, to: number, rev: boolean): Step[] | null {
    const shut = [...this.net.segs.values()].filter((s) => this.host.closed(s)).map((s) => s.id).join(), k0 = `${this.net.version}:${shut}`;
    if (k0 !== this.routeKey) { this.routes.clear(); this.routeKey = k0; }
    const k = key(from, to) * 2 + (rev ? 1 : 0), had = this.routes.get(k);
    if (had !== undefined) return had;
    const r = this.search(from, to, rev); this.routes.set(k, r); return r;
  }
  private search(from: number, to: number, rev: boolean): Step[] | null {
    const a = this.net.station.get(from), b = this.net.station.get(to);
    if (a === undefined || b === undefined || a === b) return null;
    const cost = new Map<number, number>([[a * 2 + (rev ? 1 : 0), 0], [a * 2 + (rev ? 0 : 1), 4]]), prev = new Map<number, number>(), done = new Set<number>();
    for (;;) {
      let n = -1, best = Infinity;
      for (const [k, c] of cost) if (!done.has(k) && c < best) { best = c; n = k; }
      if (n < 0) return null;
      done.add(n);
      const s = this.net.segs.get(n >> 1)!, back = (n & 1) === 1;
      if (s.id === b) { const out: Step[] = []; for (let k: number | undefined = n; k !== undefined; k = prev.get(k)) out.push({ seg: k >> 1, rev: (k & 1) === 1 }); return out.reverse(); }
      const go = (k: number, c: number) => { if (c < (cost.get(k) ?? Infinity)) { cost.set(k, c); prev.set(k, n); } };
      if (s.type === STATION && s.id !== a) go(n ^ 1, best + 7);
      const at = this.net.nodes.get(back ? s.a : s.b)!;
      for (const id of at.segs) {
        const o = this.net.segs.get(id)!;
        if (o === s || !this.net.passes(at, s, o) || this.host.closed(o)) continue;
        let up = 0; for (let i = 0; i < o.kinds.length; i++) up += Math.abs(o.hs[i + 1] - o.hs[i]);
        go(o.id * 2 + (o.a === at.id ? 0 : 1), best + o.len * (1 + o.snow) + up * 3 + (o.type === STATION ? 3 : 0) + (at.segs.length > 2 ? 0.6 : 0));
      }
    }
  }
  /** The part of a route up to and including the first station after the start. A turn on the spot ends it too. */
  private hop(route: Step[]): Step[] {
    const out: Step[] = [{ ...route[0] }];
    for (let i = 1; i < route.length; i++) { out.push({ ...route[i] }); if (this.segAt(route[i]).type === STATION) break; }
    return out;
  }

  // ---- Granting track ----

  /** How far from the end of two-way track a train stands: well back when station points come next. */
  private margin(st: Step): number { const s = this.segAt(st); return this.net.nodes.get(this.exit(st))!.place >= 0 ? YARD : MARGIN[s.type]; }
  /** How much of two-way track trains can stand on. */
  private roomOn(st: Step): number { const s = this.segAt(st); return s.len - MARGIN[s.type] - this.margin(st); }

  /** Places from step `from` on where this train may stand, nearest first. */
  private stands(t: Mover, from: number): number[] {
    const out: number[] = [];
    for (let i = from; i < t.path.length; i++) { const s = this.segAt(t.path[i]); if (s.type === STATION || (twoWay(s) && this.roomOn(t.path[i]) >= t.len)) out.push(i); }
    return out;
  }
  /** What stops a train from being given steps `from`..`to`. Null when nothing does. */
  private blocked(t: Mover, from: number, to: number, claim: Claim | null): Blame | null {
    for (let i = from; i <= to; i++) {
      const st = t.path[i], s = this.segAt(st);
      if (s.type === STATION) continue;
      if (this.host.closed(s) && !this.out(t)) return { kind: 'track', id: s.id };
      const k = this.laneKey(s, st.rev), list = this.track.get(k);
      if (claim?.lanes.has(k)) return { kind: 'track', id: s.id };
      if (!list?.length) continue;
      if (!twoWay(s)) { if (list[0] !== t || list.length > 1) return { kind: 'track', id: s.id }; continue; }
      const last = list[list.length - 1]; if (last === t) continue;
      // Follow another train only once it is well inside, and only if there is room to stand behind it.
      const li = last.path.findIndex((p) => p.seg === s.id && p.rev === st.rev);
      if (last.s - last.len - this.start(last, li) < HEADWAY) return { kind: 'track', id: s.id };
      if (i === to) { let room = this.roomOn(st); for (const o of list) room -= o.len + SPACE; if (room < t.len) return { kind: 'track', id: s.id }; }
      else if (list.some((o) => o !== t && o.auth <= o.path.findIndex((p) => p.seg === s.id && p.rev === st.rev))) return { kind: 'track', id: s.id };
    }
    return null;
  }
  /** Could every train that stands out on the line still get home if `t` stopped at step `at`? */
  safe(t: Mover, at: number): boolean {
    const lanes = new Map<number, Mover[]>(), rest: { t: Mover; i: number; k: number }[] = [];
    for (const o of this.trains) {
      const i = o === t ? at : this.out(o) ? o.auth : -1;
      if (i < 0) continue;
      const st = o.path[i], s = this.segAt(st); if (s.type === STATION) continue;
      rest.push({ t: o, i, k: this.laneKey(s, st.rev) });
    }
    for (const r of rest) if (r.t !== t) { const l = lanes.get(r.k); if (l) l.push(r.t); else lanes.set(r.k, [r.t]); }
    for (const [k, l] of lanes) { const order = this.track.get(k) ?? []; l.sort((a, b) => order.indexOf(a) - order.indexOf(b)); }
    const me = rest.find((r) => r.t === t); if (me) { const l = lanes.get(me.k); if (l) l.push(t); else lanes.set(me.k, [t]); }
    for (let moved = true; moved && rest.length;) {
      moved = false;
      for (let n = 0; n < rest.length; n++) {
        const r = rest[n]; if (lanes.get(r.k)![0] !== r.t) continue;
        let ok = true;
        for (let i = r.i + 1; i < r.t.path.length && ok; i++) { const st = r.t.path[i], s = this.segAt(st); if (s.type !== STATION && twoWay(s) && lanes.get(this.laneKey(s, st.rev))?.length) ok = false; }
        if (!ok) continue;
        lanes.get(r.k)!.shift(); rest.splice(n--, 1); moved = true;
      }
    }
    return rest.length === 0;
  }
  private grant(t: Mover, to: number): void {
    for (let i = t.auth + 1; i <= to; i++) {
      const st = t.path[i], s = this.segAt(st); if (s.type !== STATION) this.take(this.track, this.laneKey(s, st.rev), t);
    }
    t.auth = to;
  }
  /** Tries to give a train more track. */
  private ask(t: Mover, claim: Claim | null): boolean {
    if (t.auth >= t.path.length - 1) return false;
    const here = this.segAt(t.path[t.auth]);
    // On two-way track the first in goes on first.
    if (here.type !== STATION && twoWay(here)) {
      const rev = t.path[t.auth].rev, list = this.track.get(this.laneKey(here, rev))!;
      for (const o of list) { if (o === t) break; if (o.auth <= o.path.findIndex((p) => p.seg === here.id && p.rev === rev)) { t.why = o.why ?? { kind: 'track', id: here.id }; return false; } }
    }
    const stands = this.stands(t, t.auth + 1); let why: Blame | null = null;
    for (const to of stands) {
      const b = this.blocked(t, t.auth + 1, to, claim);
      if (b) { why ??= b; break; }
      if (this.segAt(t.path[to]).type !== STATION && !this.safe(t, to)) { why ??= { kind: 'track', id: t.path[to].seg }; continue; }
      this.grant(t, to); t.why = null; t.wait = 0; return true;
    }
    t.why = why; return false;
  }
  private claim(t: Mover): Claim {
    const c: Claim = { t, lanes: new Set() }, to = t.wait > 40 ? t.path.length - 1 : this.stands(t, t.auth + 1)[0] ?? t.path.length - 1;
    for (let i = t.auth + 1; i <= to; i++) { const s = this.segAt(t.path[i]); if (s.type !== STATION) c.lanes.add(this.laneKey(s, t.path[i].rev)); }
    return c;
  }

  // ---- Junctions and platforms ----

  /** Where the front of a train waits for the junction after step i. */
  private brink(t: Mover, i: number): number {
    const st = t.path[i], s = this.segAt(st), base = this.start(t, i); if (s.type === STATION) return base + (s.len + t.len) / 2; const n = this.net.nodes.get(this.exit(st))!; if (!this.net.busy(n)) return Infinity;
    return base + s.len - (twoWay(s) ? this.margin(st) + (n.place >= 0 ? 0 : Math.max(0, POINTS - MARGIN[s.type])) : n.place >= 0 ? YARD : POINTS);
  }
  /** Just behind the train in front on step i, when it is two-way track with somebody ahead. */
  private behind(t: Mover, i: number): number {
    const st = t.path[i], s = this.segAt(st); if (!twoWay(s)) return Infinity; const list = this.track.get(this.laneKey(s, st.rev)), k = list?.indexOf(t) ?? -1; if (!list || k <= 0) return Infinity;
    const o = list[k - 1], oi = o.path.findIndex((p) => p.seg === s.id && p.rev === st.rev); return oi >= 0 ? this.start(t, i) + o.s - o.len - this.start(o, oi) - SPACE : Infinity;
  }
  /** The last of the junctions a train has to take together with the next one, to be sure of getting its tail clear. Or what is still in the way of that. */
  private reach(t: Mover, i: number): number | Blame {
    for (let k = i; ; k++) { const j = k + 1, clear = this.start(t, j) + t.len - OVERHANG; if (this.behind(t, j) < clear) return { kind: 'track', id: t.path[j].seg }; if (j >= t.auth || this.brink(t, j) >= clear) return k; }
  }
  /** Gives a train the junction ahead, and a platform when it leads into a station. */
  private enter(t: Mover, kept: Set<number>): Blame | null {
    const i = t.got, last = this.reach(t, i); if (typeof last !== 'number') return last; let slot: number | undefined;
    for (let k = i; k <= last; k++) {
      const n = this.net.nodes.get(this.exit(t.path[k]))!; if (!this.net.busy(n)) continue; if (kept.has(n.id)) return { kind: 'node', id: n.id };
      const on = this.node.get(n.id)?.filter((o) => o.t !== t) ?? [], next = t.path[k + 1], s = this.segAt(next), a = this.side(n, t.path[k], true), fits = (v?: number) => { const w = { a, b: this.side(n, next, false, v) }; return on.every((o) => !this.crosses(n, o, w)); };
      if (s.type === STATION && next.slot === undefined) { const all = this.freeSlots(s.place, this.host.target(t) !== s.place); slot = all.find((v) => fits(v)); if (slot === undefined) return { kind: 'node', id: n.id }; }
      else if (!fits(next.slot)) return { kind: 'node', id: n.id };
    }
    if (slot !== undefined) { const st = t.path[last + 1]; st.slot = slot; this.take(this.slots, this.segAt(st).place, t); }
    for (let k = i; k <= last; k++) this.hold(t, k); t.got = last + 1; return null;
  }
  /** Lets trains onto the junctions they have come up to, the longest waiting first. */
  private points(): void {
    const list: Mover[] = [];
    for (const t of this.trains) {
      if (t.phase !== 'run') continue; while (t.got < t.auth && !this.net.busy(this.net.nodes.get(this.exit(t.path[t.got]))!)) t.got++;
      if (t.got < t.auth && this.brink(t, t.got) - t.s < (t.v * t.v) / (2 * BRAKE) + t.v * 0.6 + 0.2) list.push(t);
    }
    list.sort((a, b) => b.wait - a.wait || a.id - b.id); const kept = new Set<number>();
    for (const t of list) {
      const b = this.enter(t, kept); if (!b) { t.wait = 0; t.why = null; while (t.got < t.auth && this.brink(t, t.got) - t.s < 0.1 && !this.enter(t, kept)); continue; }
      // What the longest waiting train needs is kept for it, unless it is only the train in front that holds it up.
      if (b.kind === 'node' && t.wait > 6 && !kept.size) { const last = this.reach(t, t.got); if (typeof last === 'number') for (let k = t.got; k <= last; k++) kept.add(this.exit(t.path[k])); }
      if (t.v < 0.05) { t.wait += DT; this.blame(t, b); }
    }
  }
  /** Works out which junctions a train stands on or has to take next, after the track under it has changed. */
  private recount(t: Mover): boolean {
    t.got = 0; if (t.phase !== 'run') return true; let i = 0; while (i < t.auth && t.s > this.brink(t, i) + 0.01) i++;
    while (i > 0 && i < t.auth) { const last = this.reach(t, i - 1); if (typeof last !== 'number') return false; if (last < i) break; i = last + 1; } t.got = i;
    for (let k = 0; k < i; k++) { const st = t.path[k + 1], s = this.segAt(st); if (s.type === STATION && st.slot === undefined) st.slot = this.freeSlots(s.place, this.host.target(t) !== s.place)[0]; } return true;
  }

  // ---- One step ----

  step(): void {
    const asking: Mover[] = [];
    for (const t of this.trains) {
      switch (t.phase) {
        case 'off': break;
        case 'load':
          if (t.turning > 0) t.turning = Math.max(0, t.turning - DT);
          if (this.host.load(t, DT) && t.turning <= 0) { t.phase = 'ready'; t.wait = 0; t.why = null; }
          break;
        case 'queue': {
          t.wait += DT; const k = this.platform(t.place);
          if (k >= 0 && !this.trains.some((o) => o !== t && o.phase === 'queue' && o.place === t.place && (o.wait > t.wait || (o.wait === t.wait && o.id < t.id)))) { t.slot = k; this.begin(t); }
          else { if (t.slot === SHED && !this.slotUsed(t.place, THROUGH)) t.slot = THROUGH; this.blame(t, { kind: 'platform', id: t.place }); }
          break;
        }
        case 'ready': if (t.turning > 0) t.turning = Math.max(0, t.turning - DT); else if (this.setOff(t)) asking.push(t); break;
        case 'run': this.move(t); if (t.phase === 'run' && this.wants(t)) asking.push(t); break;
      }
    }
    if (asking.length) this.askAll(asking); this.points(); this.rescue();
  }
  /** How often a train had to be fetched. The rules above make sure that it stays at nothing, and the tests check it. */
  rescued = 0;
  /** Should a train ever stand on the line for ten minutes after all, it is fetched back to the shed it came from. */
  private rescue(): void { for (const t of this.trains) if (t.phase === 'run' && t.wait > 600 && this.net.station.has(t.place)) { this.rescued++; this.put(t, t.place); return; } }
  private askAll(asking: Mover[]): void {
    asking.sort((a, b) => b.wait - a.wait || a.id - b.id);
    // The train that has waited longest keeps others off the track it needs. Trains out on the line are let through, because it may be waiting for them.
    const first = asking[0].wait > 8 ? this.claim(asking[0]) : null;
    for (const t of asking) {
      if (this.ask(t, first && first.t !== t && !this.out(t) ? first : null)) { if (t.phase === 'ready') { t.phase = 'run'; t.v = 0; t.got = 0; } continue; }
      if (t.phase === 'ready' || t.v < 0.05) { t.wait += DT; if (t.why) this.blame(t, t.why); }
    }
  }
  private slotUsed(place: number, k: number): boolean { return this.inStation(place).some((o) => this.slotOf(o, place) === k); }
  private blame(t: Mover, b: Blame): void { t.why = b; const m = b.kind === 'track' ? this.hot.track : b.kind === 'node' ? this.hot.node : b.kind === 'platform' ? this.hot.platform : null; if (m) m.set(b.id, (m.get(b.id) ?? 0) + DT); }
  /** Call now and then: lets old waits fade. */
  fade(k: number): void { for (const m of [this.hot.track, this.hot.node, this.hot.platform]) for (const [id, v] of m) { if (v * k < 0.2) m.delete(id); else m.set(id, v * k); } }

  /** Picks the way out of a station. Says true when the train is ready to ask for track. */
  private setOff(t: Mover): boolean {
    const to = this.host.target(t), r = to < 0 || to === t.place ? null : this.route(t.place, to, t.rev);
    if (!r) {
      // Nowhere to go. Wait in the shed, out of the way of the others.
      if (t.slot !== SHED && (t.wait > 1 || to < 0)) t.slot = SHED;
      if (to === t.place) { t.phase = 'queue'; t.wait = 0; return false; }
      t.wait += DT; t.why = { kind: 'route', id: to }; return false;
    }
    if (r[0].rev !== t.rev) { t.rev = r[0].rev; t.turning = this.host.turn(t); return false; }
    if (t.slot === SHED) { const k = this.findSlot(t.place, true); if (k === SHED) { t.wait += DT; this.blame(t, { kind: 'platform', id: t.place }); return false; } t.slot = k; }
    t.path = this.hop(r); t.path[0].slot = t.slot; t.auth = 0;
    t.s = (this.segAt(t.path[0]).len + t.len) / 2; t.v = 0;
    return true;
  }
  /** Where the train must stop with the track it has been given. */
  private limit(t: Mover): number {
    const st = t.path[t.auth], s = this.segAt(st), base = this.start(t, t.auth);
    if (s.type === STATION) return base + (s.len + t.len) / 2;
    const stop = base + s.len - this.margin(st);
    return Math.min(stop, this.behind(t, t.auth));
  }
  private ahead(t: Mover): number {
    // On the way to the far end it may still catch up with a slower train on doubled track.
    let stop = this.limit(t); for (let i = 0; i < t.auth; i++) stop = Math.min(stop, this.behind(t, i)); if (t.got < t.auth) stop = Math.min(stop, Math.max(t.s, this.brink(t, t.got))); return stop;
  }
  private wants(t: Mover): boolean {
    const brake = (t.v * t.v) / (2 * BRAKE) + t.v * 1.4 + 0.3;
    if (this.limit(t) - t.s > brake) return false;
    if (t.auth < t.path.length - 1) return true;
    // Passing through a station without a stop: look up the next part of the way.
    const s = this.segAt(t.path[t.auth]), to = this.host.target(t);
    if (s.type !== STATION || s.place === to || t.path[t.auth].slot === SHED) return false;
    const r = this.route(s.place, to, t.path[t.auth].rev);
    if (!r || r[0].rev !== t.path[t.auth].rev) return false;
    t.path.push(...this.hop(r).slice(1)); return true;
  }
  private move(t: Mover): void {
    const stop = this.ahead(t), left = Math.max(0, stop - t.s);
    let i = 0, base = 0; for (; i < t.path.length - 1; i++) { const l = this.segAt(t.path[i]).len; if (t.s < base + l) break; base += l; }
    const s = this.segAt(t.path[i]), slope = (this.heightAt(t, t.s) - this.heightAt(t, t.s - t.len)) / t.len;
    let top = this.host.top(t) * this.host.pace(t, s);
    if (slope > 0.01) top /= 1 + slope * this.host.climb(t);
    const u = t.path[i].rev ? s.len - (t.s - base) : t.s - base; let k = 0; while (k < s.kinds.length - 1 && s.cum[k + 1] < u) k++;
    const bend = k > 0 ? this.net.dir(s, k) !== this.net.dir(s, k - 1) : false; if (bend) top = Math.min(top, 1.5 + top * 0.12);
    if (s.type === STATION || s.type === LOOP) top = Math.min(top, 1.35);
    const near = Math.min(this.start(t, i + 1) - t.s, t.s - base); if (near < 0.8) { const n = this.net.nodes.get(t.s - base < 0.8 && i > 0 ? this.exit(t.path[i - 1]) : this.exit(t.path[i])); if (n && n.place < 0 && n.segs.length > 2) top = Math.min(top, 1.3); }
    const want = Math.min(top, Math.sqrt(2 * BRAKE * left));
    t.v = want > t.v ? Math.min(want, t.v + this.host.accel(t) * DT) : Math.max(want, t.v - BRAKE * 1.6 * DT);
    t.s = Math.min(stop, t.s + Math.max(t.v, left > 0.001 && left < 0.4 ? 0.12 : 0) * DT);
    if (t.s >= stop) t.v = 0;
    // Hand back what the tail has cleared.
    while (t.path.length > 1 && t.auth > 0) {
      const st = t.path[0], g = this.segAt(st); if (t.s - t.len < g.len - OVERHANG) break;
      if (g.type === STATION) this.free(this.slots, g.place, t); else this.free(this.track, this.laneKey(g, st.rev), t);
      this.letGo(t, this.exit(st)); t.path.shift(); t.auth--; t.got = Math.max(0, t.got - 1); t.s -= g.len;
    }
    const last = t.path[t.auth], ls = this.segAt(last);
    if (ls.type === STATION && t.auth === t.path.length - 1 && stop - t.s < 0.002 && t.v < 0.2) this.arrive(t, last, ls);
  }
  private arrive(t: Mover, st: Step, s: Seg): void {
    // The tail may still reach over the points behind it. A standing train holds nothing but its slot.
    for (let i = 0; i < t.path.length - 1; i++) { const g = this.segAt(t.path[i]); if (g.type === STATION) this.free(this.slots, g.place, t); else this.free(this.track, this.laneKey(g, t.path[i].rev), t); this.letGo(t, this.exit(t.path[i])); }
    t.got = 0; t.place = s.place; t.slot = st.slot ?? SHED; t.rev = st.rev; t.path = []; t.auth = 0; t.s = 0; t.v = 0; t.wait = 0; t.why = null;
    this.take(this.slots, s.place, t);
    if (this.host.target(t) !== s.place) { t.phase = 'ready'; return; }
    if (t.slot < THROUGH) this.begin(t); else t.phase = 'queue';
  }
  private begin(t: Mover): void { t.phase = 'load'; t.wait = 0; t.why = null; this.host.arrive(t); }

  // ---- Coming and going ----

  /** Puts a train in the shed of a place. */
  put(t: Mover, place: number): void {
    this.lift(t);
    if (!this.net.station.has(place)) { t.phase = 'off'; t.place = place; return; }
    t.place = place; t.slot = SHED; t.phase = this.host.target(t) === place ? 'queue' : 'ready'; this.take(this.slots, place, t);
  }
  /** Takes a train off the track. */
  lift(t: Mover): void {
    for (const m of [this.track, this.slots]) for (const k of [...m.keys()]) this.free(m, k, t);
    for (const k of [...this.node.keys()]) this.letGo(t, k);
    t.got = 0; t.path = []; t.auth = 0; t.s = 0; t.v = 0; t.wait = 0; t.why = null; t.phase = 'off'; t.turning = 0;
  }
  /** Remembers where every train is before the network changes. */
  mark(): Map<number, number[]> {
    const out = new Map<number, number[]>();
    for (const t of this.trains) {
      if (t.phase !== 'run') continue;
      const pts: number[] = [];
      for (const st of t.path) { const s = this.segAt(st), n = s.kinds.length; for (let i = pts.length ? 1 : 0; i <= n; i++) { const k = st.rev ? n - i : i; pts.push(s.pts[k * 2], s.pts[k * 2 + 1]); } }
      out.set(t.id, [this.end(t, t.auth), ...pts]);
    }
    return out;
  }
  /** Finds every train its track again after a change. Trains whose track is gone are lifted to a station. Returns those. */
  settle(marks: Map<number, number[]>, home: (t: Mover) => number): Mover[] {
    const lost: Mover[] = [];
    for (const t of this.trains) {
      if (t.phase === 'off') { const h = home(t); if (this.net.station.has(h)) { t.place = h; t.slot = SHED; t.phase = 'queue'; lost.push(t); } continue; }
      if (t.phase !== 'run') { if (!this.net.station.has(t.place)) { t.phase = 'off'; lost.push(t); } continue; }
      if (!this.retrace(t, marks.get(t.id)!)) { t.phase = 'off'; lost.push(t); }
    }
    this.rebuild();
    // Doubled line that turned single can hold only one of the trains that were passing on it.
    for (const [k, list] of this.track) if (list.length > 1 && !twoWay(this.net.segs.get(k >> 1)!)) for (const t of list.slice(1)) if (!lost.includes(t)) { t.phase = 'off'; lost.push(t); }
    // Nobody may be left standing across a junction that somebody else needs.
    if (lost.length) this.rebuild(); for (const t of this.trains) if (!this.recount(t) && !lost.includes(t)) { t.phase = 'off'; lost.push(t); }
    this.rebuild(); for (let k = 0; k < this.trains.length && this.tangled(); k++) { const m = /and (\d+) on/.exec(this.tangled())!, t = this.trains.find((o) => o.id === +m[1])!; t.phase = 'off'; lost.push(t); this.rebuild(); }
    for (const t of lost) { const h = this.net.station.has(t.place) ? t.place : home(t); t.path = []; this.put(t, h); }
    return lost;
  }
  private retrace(t: Mover, mark: number[]): boolean {
    const [end, ...pts] = mark, slot = t.path.map((st) => ({ place: this.net.segs.get(st.seg)?.place ?? -1, slot: st.slot })), path: Step[] = [], n = pts.length / 2;
    let i = 0, shift = 0;
    while (i < n - 1) {
      const x = pts[i * 2], y = pts[i * 2 + 1], x2 = pts[i * 2 + 2], y2 = pts[i * 2 + 3]; let hit: { s: Seg; rev: boolean; k: number } | null = null;
      for (const u of this.net.uses(x, y) ?? []) {
        const s = this.net.segs.get(u.seg)!;
        if (u.i < s.kinds.length && s.pts[u.i * 2 + 2] === x2 && s.pts[u.i * 2 + 3] === y2) hit = { s, rev: false, k: u.i };
        else if (u.i > 0 && s.pts[u.i * 2 - 2] === x2 && s.pts[u.i * 2 - 1] === y2) hit = { s, rev: true, k: u.i };
      }
      if (!hit) return false;
      const m = hit.s.kinds.length, done = hit.rev ? m - hit.k : hit.k;
      if (done > 0) { if (path.length) return false; shift = hit.rev ? hit.s.len - hit.s.cum[hit.k] : hit.s.cum[hit.k]; }
      path.push({ seg: hit.s.id, rev: hit.rev }); i += m - done;
    }
    if (i !== n - 1 || !path.length) return false;
    t.path = path; t.s += shift;
    // The track it was given must still end where it may stand.
    let e = 0, k = 0; for (; k < path.length; k++) { e += this.segAt(path[k]).len; if (e >= end + shift - 0.01) break; }
    if (k >= path.length || Math.abs(e - end - shift) > 0.01) return false;
    const s = this.segAt(path[k]); if (s.type !== STATION && !(twoWay(s) && this.roomOn(path[k]) >= t.len)) return false;
    if (this.segAt(path[path.length - 1]).type !== STATION) return false;
    t.auth = k;
    for (const st of path) { const g = this.segAt(st); if (g.type === STATION) st.slot = slot.find((v) => v.place === g.place && v.slot !== undefined)?.slot; }
    return t.s <= e;
  }
}
interface Claim { t: Mover; lanes: Set<number> }
interface Pass { t: Mover; a: number; b: number }
