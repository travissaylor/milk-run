import { CARS, ENGINE, GOODS, trainLen, WINTER, type Car } from './goods.ts';
import { keyX, keyY } from './grid.ts';
import { Land, padLevel, valleyZone, type Table } from './land.ts';
import { BRIDGE, LINE, LOOP, Net, STATION, TUNNEL, type NetData, type Seg } from './net.ts';
import { VALLEY, type Need, type PlaceSpec } from './places.ts';
import { build, planTrack, RATES, type End, type Plan, type PlanFail, type PlanWorld, type Rates, type Spot, type Style } from './plan.ts';
import { rand, type Seeded } from './rng.ts';
import { DT, Traffic, type Host, type Mover } from './traffic.ts';

export const SAVE_VERSION = 1;
export const DAY = 150, SEASON = 300, YEAR = SEASON * 4;
export const LINE_COLORS = ['#d8433b', '#2f7fc1', '#e8a021', '#3f9b57', '#8a56b0', '#e0709a', '#3aa6a0', '#a8683a', '#6b7a8f', '#b5a126', '#5a5fc7', '#d76a2b'];

export interface Batch { g: string; n: number; from: number; to: number; age: number; t: number }
export interface Train extends Mover {
  engine: string; cars: Car[]; line: number; idx: number; load: Batch[]; work: number;
  plough: boolean; paint: number; earned: number; trips: number; name: string; hat: string;
}
export interface Line { id: number; name: string; color: number; stops: number[]; round: boolean; earned: number[]; now: number; waited: number }
export type UpId = 'platform' | 'crane' | 'cool' | 'shed' | 'table' | 'garden' | 'inn';
export interface Place {
  id: number; tier: number; got: Record<string, number>; stock: Record<string, { n: number; age: number }>; fill: Record<string, number>;
  people: number; mail: number; ups: Partial<Record<UpId, number>>; sold: number; since: number; grew: number;
}
export interface State extends Seeded {
  v: number; seed: number; tick: number; cash: number; debt: number; stage: number;
  tables: Table[]; places: Place[]; lines: Line[]; trains: Train[]; net: NetData; next: number;
  done: string[]; gives: string[]; count: Record<string, number>; earned: number; spent: number; income: number[]; incomeNow: number;
  names: Record<string, number>;
}
export type GameEvent =
  | { t: 'sale'; place: number; g: string; n: number; money: number; train: number }
  | { t: 'arrive'; place: number; train: number }
  | { t: 'depart'; place: number; train: number }
  | { t: 'grow'; place: number; tier: number }
  | { t: 'open'; place: number }
  | { t: 'net' } | { t: 'lift'; train: number } | { t: 'loan'; sum: number };

export type Fail = 'cash' | 'cannot';
const sum = (o: Record<string, number>): number => { let s = 0; for (const k in o) s += o[k]; return s; };
export { sum };

export class Game implements Host {
  s: State; land = new Land(); net = new Net(); traffic: Traffic; events: GameEvent[] = [];
  private spec = new Map<number, PlaceSpec>();
  private place = new Map<number, Place>();
  private hops = new Map<string, Map<number, number>>(); private hopKey = '';
  private wantsMemo = new Map<number, { k: string; w: Map<string, { cap: number; rate: number }> }>();
  private undoList: { net: NetData; paid: number; tick: number; axis: number }[] = [];

  constructor(from: number | State) {
    this.traffic = new Traffic(this.net, this);
    if (typeof from === 'number') {
      const t = { id: 0, tx: 0, ty: 0, kind: 'valley' as const, seed: 11 };
      this.s = {
        v: SAVE_VERSION, seed: from, rng: from, tick: 0, cash: 330, debt: 0, stage: 1, tables: [{ ...t, pads: VALLEY.map((p) => [p.x, p.y, padLevel(t, p.x, p.y)]) }],
        places: [], lines: [], trains: [], net: this.net.data(), next: 1, done: [], gives: [], count: {}, earned: 0, spent: 0, income: [], incomeNow: 0, names: {},
      };
      this.lay();
      for (const p of VALLEY) if (p.stage === 1 && !p.after) this.openPlace(p.id, true);
    } else {
      this.s = from; this.lay(); this.net.load(from.net);
      for (const p of from.places) this.place.set(p.id, p);
      this.traffic.trains = from.trains; this.traffic.rebuild();
    }
  }
  private lay(): void {
    for (const t of this.s.tables) this.land.add(t);
    for (const p of VALLEY) this.spec.set(p.id, p);
  }
  /** Everything needed to carry on later. */
  save(): State { return { ...this.s, net: this.net.data(), trains: this.traffic.trains as Train[] }; }

  // ---- Time ----

  get time(): number { return this.s.tick * DT; }
  get season(): number { return Math.floor(this.time / SEASON) % 4; }
  get year(): number { return Math.floor(this.time / YEAR) + 1; }
  /** How far through the season, 0 to 1. */
  get seasonPart(): number { return (this.time % SEASON) / SEASON; }
  /** Time of day, 0 at midnight and 0.5 at noon. The game starts in the morning. */
  get day(): number { return (this.time / DAY + 0.36) % 1; }

  step(): void {
    this.s.tick++; this.traffic.step();
    for (const t of this.traffic.trains as Train[]) if (t.load.length) for (const b of t.load) b.t += DT;
    if (this.s.tick % 10 === 0) this.second();
  }
  private second(): void {
    for (const p of this.s.places) this.livePlace(p, 1);
    let due = 0; for (const t of this.trains) due += this.keepOf(t);
    due += this.trackKeep();
    this.s.cash -= due / 60; this.count('keep', due / 60);
    if (this.s.tick % 600 === 0) this.minute();
  }
  private minute(): void {
    this.traffic.fade(0.8); this.s.income.push(this.s.incomeNow); this.s.incomeNow = 0; if (this.s.income.length > 10) this.s.income.shift();
    for (const l of this.s.lines) { l.earned.push(l.now); l.now = 0; if (l.earned.length > 5) l.earned.shift(); }
    // Going broke never ends the game. The Co-op steps in and takes a share of the takings until it is paid back.
    if (this.s.cash < -20) { const lend = 150 + this.s.stage * 150; this.s.cash += lend; this.s.debt += Math.round(lend * 1.15); this.count('loan'); this.events.push({ t: 'loan', sum: lend }); }
  }
  count(id: string, n = 1): void { this.s.count[id] = (this.s.count[id] ?? 0) + n; }

  // ---- Places ----

  specOf(id: number): PlaceSpec { return this.spec.get(id)!; }
  at(id: number): Place { return this.place.get(id)!; }
  isOpen(id: number): boolean { return this.place.has(id); }
  spot = (id: number): Spot => { const p = this.spec.get(id)!, t = this.land.table(p.x, p.y)!; return { x: p.x, y: p.y, h: t.pads.find((v) => v[0] === p.x && v[1] === p.y)![2] }; };
  openPlace(id: number, quiet = false): void {
    if (this.place.has(id)) return;
    const sp = this.specOf(id), p: Place = { id, tier: sp.tier, got: {}, stock: {}, fill: {}, people: 0, mail: 0, ups: {}, sold: 0, since: this.s.tick, grew: 0 };
    this.s.places.push(p); this.place.set(id, p); this.net.version++;
    if (!quiet) this.events.push({ t: 'open', place: id });
  }
  /** Has the dust sheet been lifted here? */
  open = (x: number, y: number): boolean => {
    const t = this.land.table(x, y); if (!t) return false;
    return t.id === 0 ? valleyZone(x, y) <= this.s.stage : true;
  };
  trades(p: Place): { out: string; rate: number; from?: string[] }[] { return this.specOf(p.id).trades.filter((t) => (t.tier ?? 0) <= p.tier); }
  makeRate(p: Place, out: string, rate: number): number {
    const g = GOODS[out], grow = 1 + p.tier * 0.55; let r = rate * grow;
    if (g.season) r *= g.season.includes(this.season) ? 1.6 : 0;
    if (out === 'grain') r *= this.season === 2 ? 2 : 0.7;
    if (out === 'wool') r *= this.season === 0 ? 1.6 : 0.85;
    return r;
  }
  stockCap(p: Place): number { return 24 + p.tier * 16 + (p.ups.shed ? 40 : 0); }
  /** What a place is still missing before it grows, or null when it cannot grow further. */
  needs(p: Place): Need[] | null { return p.tier >= 3 ? null : this.specOf(p.id).grow[p.tier]; }
  progress(p: Place): number { const n = this.needs(p); if (!n) return 1; let have = 0, all = 0; for (const [g, a] of n) { have += Math.min(a, p.got[g] ?? 0) / a; all++; } return all ? have / all : 0; }
  /** Everything a place buys, how much it has room for and how fast it uses it up (a minute). */
  wants(p: Place): Map<string, { cap: number; rate: number }> {
    const k = `${p.tier}`, had = this.wantsMemo.get(p.id); if (had?.k === k) return had.w;
    const w = new Map<string, { cap: number; rate: number }>(), sp = this.specOf(p.id);
    for (let t = 0; t <= Math.min(2, p.tier); t++) for (const [g] of sp.grow[t]) if (g !== 'people' && g !== 'mail') w.set(g, { cap: 12 + p.tier * 8, rate: 3.2 + p.tier * 1.8 });
    for (const t of this.trades(p)) for (const g of t.from ?? []) w.set(g, { cap: 20 + p.tier * 12, rate: t.rate * (1 + p.tier * 0.55) });
    this.wantsMemo.set(p.id, { k, w }); return w;
  }
  room(p: Place, g: string): number { const w = this.wants(p).get(g); return w ? Math.max(0, w.cap - (p.fill[g] ?? 0)) : 0; }
  private livePlace(p: Place, dt: number): void {
    const m = dt / 60, trades = this.trades(p), inputs = new Set<string>(), cap = this.stockCap(p);
    for (const t of trades) {
      const have = p.stock[t.out]?.n ?? 0; for (const g of t.from ?? []) inputs.add(g);
      let n = Math.min(cap - have, this.makeRate(p, t.out, t.rate) * m); if (n <= 0) continue;
      for (const g of t.from ?? []) n = Math.min(n, p.fill[g] ?? 0);
      if (n <= 0) continue;
      for (const g of t.from ?? []) p.fill[g] -= n;
      this.stow(p, t.out, n, 0);
    }
    for (const [g, w] of this.wants(p)) if (!inputs.has(g) && p.fill[g]) p.fill[g] = Math.max(0, p.fill[g] - w.rate * m);
    for (const g in p.stock) { const s = p.stock[g]; if (s.n > 0 && GOODS[g].life) s.age += dt * (p.ups.cool ? 0.3 : 0.45); }
    if (p.tier >= 1 && this.net.station.has(p.id)) {
      const room = [0, 16, 30, 54][p.tier] * (p.ups.inn ? 1.5 : 1), rate = [0, 7, 13, 24][p.tier] * (p.ups.garden ? 1.25 : 1);
      p.people = Math.min(room, p.people + rate * m);
      if (p.tier >= 2) p.mail = Math.min(p.tier * 8, p.mail + (p.tier - 1) * 2.4 * m);
    }
  }
  stow(p: Place, g: string, n: number, age: number): void { const s = (p.stock[g] ??= { n: 0, age: 0 }); s.age = (s.age * s.n + age * n) / (s.n + n); s.n += n; }
  /** The size a place needs shown, 0 to 1 within its tier, for how built-up it looks. */
  built(p: Place): number { return p.tier + (p.tier >= 3 ? 0 : this.progress(p)); }

  // ---- What goes where ----

  sequence(l: Line): number[] { return l.round || l.stops.length < 3 ? l.stops : [...l.stops, ...l.stops.slice(1, -1).reverse()]; }
  lineOf(t: Train): Line | undefined { return this.s.lines.find((l) => l.id === t.line); }
  /** How many trains a good must change between to reach someone who buys it, for each place it can be left at. */
  private hopsFor(g: string): Map<number, number> {
    const k = `${this.net.version}:${this.s.lines.map((l) => l.id + (l.round ? 'r' : '') + l.stops.join('.')).join('|')}:${this.s.places.map((p) => p.tier + (p.ups.shed ? 's' : '')).join('')}`;
    if (k !== this.hopKey) { this.hops.clear(); this.hopKey = k; }
    const had = this.hops.get(g); if (had) return had;
    const d = new Map<number, number>(); let edge: number[] = [];
    for (const p of this.s.places) if (this.wants(p).has(g)) { d.set(p.id, 0); edge.push(p.id); }
    for (let n = 1; edge.length && n < 5; n++) {
      const next: number[] = [];
      for (const l of this.s.lines) { if (!l.stops.some((s) => edge.includes(s))) continue; for (const s of l.stops) if (!d.has(s) && this.isOpen(s) && this.at(s).ups.shed) { d.set(s, n); next.push(s); } }
      edge = next;
    }
    this.hops.set(g, d); return d;
  }
  /** Units of a good that are already on their way to a place. */
  private coming(place: number, g: string): number { let n = 0; for (const t of this.trains) for (const b of t.load) if (b.to === place && b.g === g) n += b.n; return n; }
  carRoom(t: Train, car: Car): number {
    let r = (ENGINE[t.engine].own?.[car] ?? 0); for (const c of t.cars) if (c === car) r += CARS[c].holds;
    for (const b of t.load) if (GOODS[b.g].car === car) r -= b.n;
    return r;
  }
  /** Fills a train at a place with whatever a later stop can use. Returns how much was loaded. */
  private fillTrain(t: Train, p: Place): number {
    const l = this.lineOf(t); if (!l) return 0;
    const seq = this.sequence(l), ahead: number[] = []; let total = 0;
    for (let i = 1; i < seq.length; i++) { const q = seq[(t.idx + i) % seq.length]; if (q === p.id) break; if (!ahead.includes(q) && this.isOpen(q)) ahead.push(q); }
    if (!ahead.length) return 0;
    const put = (g: string, n: number, to: number, age: number) => { if (n <= 0) return; t.load.push({ g, n, from: p.id, to, age, t: 0 }); total += n; };
    const offers: { g: string; to: number; n: number; worth: number }[] = [];
    for (const g in p.stock) {
      const have = Math.floor(p.stock[g].n); if (have < 1 || this.carRoom(t, GOODS[g].car) < 1) continue;
      const here = this.hopsFor(g).get(p.id) ?? 9; if (here === 0) continue;
      for (const q of ahead) {
        const h = this.hopsFor(g).get(q); if (h === undefined || h >= here && here !== 9) continue;
        const dest = this.at(q), n = h === 0 ? Math.floor(this.room(dest, g) + this.wants(dest).get(g)!.rate * 0.4 - this.coming(q, g)) : Math.floor(this.stockCap(dest) * 1.5 - (dest.stock[g]?.n ?? 0) - this.coming(q, g));
        if (n < 1) continue;
        const short = h === 0 ? (this.needs(dest)?.find((v) => v[0] === g)?.[1] ?? 0) - (dest.got[g] ?? 0) : 0;
        offers.push({ g, to: q, n: Math.min(n, have), worth: this.price(g, p.id, q, 1) * (short > 0 ? 1.5 : 1) - h * 4 });
      }
    }
    offers.sort((a, b) => b.worth - a.worth || a.to - b.to);
    for (const o of offers) {
      const s = p.stock[o.g], n = Math.min(o.n, Math.floor(s.n), this.carRoom(t, GOODS[o.g].car)); if (n < 1) continue;
      s.n -= n; put(o.g, n, o.to, s.age);
    }
    // Passengers spread over the stops ahead, more of them to bigger places.
    let seats = Math.min(this.carRoom(t, 'coach'), Math.floor(p.people)); const total0 = ahead.reduce((v, q) => v + 1 + this.at(q).tier, 0);
    for (const q of ahead) { if (seats < 1) break; const n = Math.min(seats, Math.max(1, Math.round((Math.min(this.carRoom(t, 'coach'), p.people) * (1 + this.at(q).tier)) / total0))); put('people', n, q, 0); p.people -= n; seats -= n; }
    let bags = Math.min(this.carRoom(t, 'mail'), Math.floor(p.mail)); const posts = ahead.filter((q) => this.at(q).tier >= 2).sort((a, b) => this.far(p.id, b) - this.far(p.id, a));
    for (const q of posts) { if (bags < 1) break; const n = Math.ceil(bags / posts.length); put('mail', n, q, 0); p.mail -= n; bags -= n; }
    return total;
  }
  far(a: number, b: number): number { const p = this.specOf(a), q = this.specOf(b); return Math.hypot(p.x - q.x, p.y - q.y); }
  /** What one unit brings in, for a trip between two places. `fresh` runs from 1 down to 0. */
  price(g: string, from: number, to: number, fresh: number): number {
    const far = this.far(from, to), tier = this.isOpen(to) ? this.at(to).tier : 0;
    if (g === 'people') return (2.2 + far * 0.22) * (0.55 + 0.65 * fresh);
    if (g === 'mail') return (7 + far * 0.55) * (0.5 + 0.8 * fresh);
    return GOODS[g].price * (0.72 + far * 0.022) * (1 + tier * 0.07) * (0.25 + 0.75 * fresh);
  }
  /** How good a batch still is when it arrives. For people and mail this is about time. */
  fresh(b: Batch): number {
    const g = GOODS[b.g];
    if (b.g === 'people' || b.g === 'mail') { const fair = this.far(b.from, b.to) / 1.25 + 14; return Math.max(0, Math.min(1, 1.5 - (b.t / fair) * 0.5)); }
    return g.life ? Math.max(0, 1 - (b.age + b.t * this.cooling) / g.life) : 1;
  }
  cooling = 1;

  // ---- The trains' side ----

  get trains(): Train[] { return this.traffic.trains as Train[]; }
  target(m: Mover): number { const l = this.lineOf(m as Train); if (!l || l.stops.length < 2) return -1; const seq = this.sequence(l); return seq[(m as Train).idx % seq.length]; }
  weight(t: Train): number { let w = t.cars.length; for (const b of t.load) w += b.n * GOODS[b.g].weight; return w; }
  top(m: Mover): number { const t = m as Train, e = ENGINE[t.engine]; return e.top * (1 - 0.32 * Math.min(1.3, this.weight(t) / e.pull)); }
  climb(m: Mover): number { const t = m as Train, e = ENGINE[t.engine]; return e.climb * (0.35 + Math.min(1.4, this.weight(t) / e.pull)); }
  accel(m: Mover): number { const t = m as Train, e = ENGINE[t.engine]; return e.accel * (1 - 0.35 * Math.min(1.2, this.weight(t) / e.pull)); }
  platforms(place: number): number { return 1 + (this.place.get(place)?.ups.platform ?? 0); }
  turn(m: Mover): number { const e = ENGINE[(m as Train).engine]; return this.place.get(m.place)?.ups.table ? Math.min(1, e.turn) : e.turn; }
  closed(_s: Seg): boolean { return false; }
  pace(_m: Mover, s: Seg): number { return 1 - 0.55 * s.snow * (this.season === WINTER ? 1 : 0.6); }
  arrive(m: Mover): void {
    const t = m as Train, p = this.at(t.place), l = this.lineOf(t); let moved = 0;
    this.events.push({ t: 'arrive', place: p.id, train: t.id });
    const seq = l ? this.sequence(l) : [];
    for (const b of [...t.load]) {
      if (b.to !== p.id && seq.includes(b.to)) continue;
      if (b.to !== p.id && !(this.wants(p).has(b.g) || b.g === 'people' || b.g === 'mail')) { if (seq.length) { b.to = seq.find((q) => this.wants(this.at(q)).has(b.g)) ?? p.id; if (b.to !== p.id) continue; } }
      t.load.splice(t.load.indexOf(b), 1); moved += b.n; this.receive(p, b, t);
    }
    const waiting = Math.min(t.cars.length * 4 + 2, Object.values(p.stock).reduce((v, s) => v + s.n, 0) * 0.5 + p.people * 0.5);
    t.work = 1.4 + (moved + waiting) * 0.17 / (p.ups.crane ? 1.8 : 1); t.trips++;
  }
  private receive(p: Place, b: Batch, t: Train): void {
    const f = this.fresh(b), people = b.g === 'people' || b.g === 'mail';
    if (!people && !this.wants(p).has(b.g)) { if (p.ups.shed && b.to === p.id) { this.stow(p, b.g, b.n, b.age + b.t); return; } this.pay(Math.round(b.n * GOODS[b.g].price * 0.3), t, p, b); return; }
    if (!people) p.fill[b.g] = (p.fill[b.g] ?? 0) + b.n;
    p.got[b.g] = (p.got[b.g] ?? 0) + b.n; p.sold += b.n;
    this.count(`got:${b.g}`, b.n); this.pay(Math.max(1, Math.round(b.n * this.price(b.g, b.from, b.to, f))), t, p, b);
    const need = this.needs(p); if (need && need.length && need.every(([g, a]) => (p.got[g] ?? 0) >= a)) this.grow(p);
  }
  grow(p: Place): void { p.tier++; p.got = {}; p.grew = this.s.tick; this.count(`tier${p.tier}`); this.events.push({ t: 'grow', place: p.id, tier: p.tier }); }
  private pay(money: number, t: Train, p: Place, b: Batch): void {
    const back = this.s.debt > 0 ? Math.min(this.s.debt, Math.ceil(money * 0.15)) : 0; this.s.debt -= back;
    this.s.cash += money - back; this.s.earned += money; this.s.incomeNow += money; t.earned += money; const l = this.lineOf(t); if (l) l.now += money;
    this.events.push({ t: 'sale', place: p.id, g: b.g, n: b.n, money, train: t.id });
  }
  load(m: Mover, dt: number): boolean {
    const t = m as Train; t.work -= dt; if (t.work > 0) return false;
    this.fillTrain(t, this.at(t.place)); const l = this.lineOf(t); if (l) t.idx = (t.idx + 1) % this.sequence(l).length;
    this.events.push({ t: 'depart', place: t.place, train: t.id });
    return true;
  }

  // ---- Laying track ----

  rates(): Rates { return RATES; }
  has(give: string): boolean { return this.s.gives.includes(give); }
  world(): PlanWorld { return { land: this.land, net: this.net, spot: this.spot, spots: this.s.places.map((p) => ({ id: p.id, ...this.spot(p.id) })), open: this.open, can: { bridge: true, tunnel: this.s.stage >= 3 }, rates: this.rates() }; }
  plan(from: End, to: End, style: Style, finger: readonly number[] = []): Plan | PlanFail { return planTrack(this.world(), from, to, style, finger); }
  private remember(paid: number): void { this.undoList.push({ net: this.net.data(), paid, tick: this.s.tick, axis: this.s.trains.length }); if (this.undoList.length > 8) this.undoList.shift(); }
  /** Changes the network and puts the trains back on it. */
  change(fn: () => void): void {
    const marks = this.traffic.mark(); fn();
    for (const t of this.traffic.settle(marks, (m) => this.home(m as Train))) this.events.push({ t: 'lift', train: t.id });
    this.events.push({ t: 'net' });
  }
  private home(t: Train): number { const l = this.lineOf(t); return l?.stops.find((s) => this.net.station.has(s)) ?? -1; }
  spend(n: number): boolean { if (this.s.cash < n) return false; this.s.cash -= n; this.s.spent += n; return true; }
  buildTrack(p: Plan): Fail | null {
    if (this.s.cash < p.cost) return 'cash';
    this.remember(p.cost); this.spend(p.cost); this.change(() => { build(this.world(), p); }); this.count('track', p.len); if (p.bridge) this.count('bridge'); if (p.tunnel) this.count('tunnel');
    return null;
  }
  get canUndo(): boolean { const u = this.undoList[this.undoList.length - 1]; return !!u && this.s.tick - u.tick < 1200; }
  undo(): boolean {
    if (!this.canUndo) return false;
    const u = this.undoList.pop()!; this.change(() => this.net.load(u.net)); this.s.cash += u.paid; this.s.spent -= u.paid; return true;
  }
  /** What a piece of track is worth now. */
  worth(s: Seg): number {
    let c = 0; const r = RATES;
    for (let i = 0; i < s.kinds.length; i++) { const l = s.cum[i + 1] - s.cum[i]; c += l * (s.kinds[i] === BRIDGE ? r.bridge : s.kinds[i] === TUNNEL ? r.tunnel : r.track); }
    return Math.round((c * (s.double ? 2 : 1) + (s.type === LOOP ? 60 : 0)) / 5) * 5;
  }
  removeTrack(id: number): number { const s = this.net.segs.get(id); if (!s || s.type === STATION) return 0; const back = Math.round(this.worth(s) * 0.75); this.remember(-back); this.s.cash += back; this.change(() => this.net.remove(s)); return back; }
  loopCost(): number { return 90; }
  addLoop(id: number, i: number): Fail | null { const s = this.net.segs.get(id); if (!s) return 'cannot'; const k = this.net.loopSpot(s, i); if (k < 0) return 'cannot'; const c = this.loopCost(); if (this.s.cash < c) return 'cash'; this.remember(c); this.spend(c); this.change(() => { this.net.addLoop(s, k); }); return null; }
  doubleCost(s: Seg): number { return Math.round(this.worth({ ...s, double: false }) * 1.4 / 5) * 5; }
  double(id: number): Fail | null { const s = this.net.segs.get(id); if (!s || s.type !== LINE || s.double) return 'cannot'; const c = this.doubleCost(s); if (this.s.cash < c) return 'cash'; this.remember(c); this.spend(c); this.change(() => { s.double = true; this.net.version++; }); return null; }
  private keepMemo = { v: -1, k: 0 };
  /** What the track costs to look after, a minute. */
  trackKeep(): number {
    if (this.keepMemo.v !== this.net.version) { let k = 0; for (const s of this.net.segs.values()) for (let i = 0; i < s.kinds.length; i++) k += (s.cum[i + 1] - s.cum[i]) * (s.kinds[i] === BRIDGE ? 0.12 : 0.05) * (s.double || s.type === LOOP ? 1.8 : 1); this.keepMemo = { v: this.net.version, k }; }
    return this.keepMemo.k;
  }

  // ---- Lines and trains ----

  linked(a: number, b: number): boolean { return a !== b && !!this.traffic.route(a, b, false); }
  addLine(stops: number[], round = false): Line | null {
    if (stops.length < 2) return null;
    const used = new Set(this.s.lines.map((l) => l.color)); let color = 0; while (used.has(color)) color++;
    const l: Line = { id: this.s.next++, name: `${this.specOf(stops[0]).name} and ${this.specOf(stops[stops.length - 1]).name}`, color, stops: [...stops], round, earned: [], now: 0, waited: 0 };
    this.s.lines.push(l); return l;
  }
  setStops(id: number, stops: number[], round: boolean): void {
    const l = this.s.lines.find((v) => v.id === id); if (!l || stops.length < 2) return;
    l.stops = [...stops]; l.round = round; const seq = this.sequence(l);
    for (const t of this.trains) if (t.line === id) { const i = t.phase === 'load' ? seq.indexOf(t.place) : -1; t.idx = i >= 0 ? i : t.idx % seq.length; }
  }
  removeLine(id: number): void { this.s.lines = this.s.lines.filter((l) => l.id !== id); for (const t of this.trains) if (t.line === id) t.line = -1; }
  trainCost(engine: string, cars: Car[]): number { return ENGINE[engine].cost + cars.reduce((v, c) => v + CARS[c].cost, 0); }
  keepOf(t: { engine: string; cars: Car[] }): number { return ENGINE[t.engine].keep + t.cars.reduce((v, c) => v + CARS[c].keep, 0); }
  buyTrain(engine: string, cars: Car[], line: number): Train | Fail {
    const l = this.s.lines.find((v) => v.id === line), e = ENGINE[engine]; if (!l || cars.length > e.cars) return 'cannot';
    if (!this.spend(this.trainCost(engine, cars))) return 'cash';
    const t: Train = {
      id: this.s.next++, len: trainLen(cars.length), phase: 'off', path: [], auth: 0, s: 0, v: 0, place: l.stops[0], slot: 0, rev: false, turning: 0, wait: 0, why: null,
      engine, cars: [...cars], line, idx: 0, load: [], work: 0, plough: false, paint: 0, earned: 0, trips: 0, name: '', hat: '',
    };
    this.trains.push(t); this.traffic.put(t, this.net.station.has(l.stops[0]) ? l.stops[0] : this.home(t)); this.count('trains'); return t;
  }
  sellTrain(id: number): number { const t = this.trains.find((v) => v.id === id); if (!t) return 0; const back = Math.round(this.trainCost(t.engine, t.cars) * 0.75); this.traffic.lift(t); this.traffic.trains.splice(this.trains.indexOf(t), 1); this.s.cash += back; return back; }
}
export const cellOf = (k: number): [number, number] => [keyX(k), keyY(k)];
export const random = rand;
