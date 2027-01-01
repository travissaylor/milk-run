import { CARS, ENGINE, GOODS, kin, trainLen, WINTER, type Car } from './goods.ts';
import { keyX, keyY } from './grid.ts';
import { Land, padLevel, zoneAt, type Table } from './land.ts';
import { BRIDGE, LINE, LOOP, Net, STATION, TUNNEL, type NetData, type Seg } from './net.ts';
import { happens, HIGH_TIDE, jobGoods, projectOf, second as journeySecond, tide, type Happening, type Job } from './journey.ts';
import { VALLEY, type Need, type PlaceSpec } from './places.ts';
import type { Card, Region, Twist } from './regions.ts';
import { UPS } from './stages.ts';
import { build, planTrack, RATES, type End, type Plan, type PlanFail, type PlanWorld, type Rates, type Spot, type Style } from './plan.ts';
import { hash2, type Seeded } from './rng.ts';
import { DT, Traffic, type Host, type Mover } from './traffic.ts';

export const SAVE_VERSION = 1;
/** How long a full tank lasts in dry country, in seconds. */
const TANK = 70;
/** The longest a train waits for a full load, in seconds. */
export const HOLD = 30;
export const DAY = 150, SEASON = 300, YEAR = SEASON * 4;
/** How much more a place makes, and uses, at each size. */
export const GROWN = [1, 1.8, 2.9, 4.4];
/** How much faster a place works with a workshop, and with a second one. */
const WORKS = [1, 1.35, 1.75];
const BAKED = ['bread', 'cheese', 'jam', 'flour'];
export const LINE_COLORS = ['#d8433b', '#2f7fc1', '#e8a021', '#3f9b57', '#8a56b0', '#e0709a', '#3aa6a0', '#a8683a', '#6b7a8f', '#b5a126', '#5a5fc7', '#d76a2b'];

export interface Batch { g: string; n: number; from: number; to: number; age: number; t: number }
export interface Train extends Mover {
  engine: string; cars: Car[]; line: number; idx: number; load: Batch[]; work: number;
  plough: boolean; paint: number; earned: number; trips: number; name: string; hat: string; water: number; empty: number; /** How full it has been leaving lately, 0 to 1. */ full: number; /** Rebuilt at a workshop for more speed and pull. */ tuned?: boolean; /** Seconds spent waiting for a full load. */ held?: number;
}
export interface Line { id: number; name: string; color: number; stops: number[]; round: boolean; earned: number[]; now: number; waited: number; /** Its trains wait a while for a full load. */ hold?: boolean }
export type UpId = 'platform' | 'box' | 'crane' | 'cool' | 'shed' | 'table' | 'garden' | 'post' | 'works' | 'inn' | 'arcade' | 'hotel' | 'well';
export interface Place {
  id: number; tier: number; got: Record<string, number>; stock: Record<string, { n: number; age: number }>; fill: Record<string, number>;
  people: number; mail: number; ups: Partial<Record<UpId, number>>; sold: number; since: number; grew: number;
}
export interface State extends Seeded {
  v: number; seed: number; tick: number; cash: number; debt: number; stage: number;
  tables: Table[]; places: Place[]; lines: Line[]; trains: Train[]; net: NetData; next: number;
  done: string[]; gives: string[]; count: Record<string, number>; earned: number; spent: number; income: number[]; incomeNow: number;
  /** Takings in the last six stretches of ten seconds. */
  flow: number[];
  ideas: string[]; ideaCards: string[]; regions: Region[]; regionCards: Card[]; project: { got: Record<string, number> };
  offers: Job[]; jobs: Job[]; offerAt: number; vouchers: number; haps: Happening[]; lastHaps: string[];
  people: Record<string, { jobs: number }>; letters: [tick: number, key: string][]; feats: Record<string, number>; gifts: string[]; deco: [string, number][]; news: [tick: number, id: string][]; marks: Record<string, number>;
  /** What the pedlar has on his cart, everything he has shown before, and when he left last. */
  cart: { id: string; until: number; price: number } | null; cartSeen: string[]; cartAt: number;
}
export type GameEvent =
  | { t: 'sale'; place: number; g: string; n: number; money: number; train: number }
  | { t: 'arrive'; place: number; train: number }
  | { t: 'depart'; place: number; train: number }
  | { t: 'grow'; place: number; tier: number }
  | { t: 'open'; place: number }
  | { t: 'net' } | { t: 'lift'; train: number } | { t: 'loan'; sum: number }
  | { t: 'task'; task: string; text: string; pay: number } | { t: 'give'; id: string } | { t: 'milestone'; stage: number; name: string } | { t: 'stage'; stage: number } | { t: 'region'; n: number }
  | { t: 'letter'; who: string; text: string; gift?: string } | { t: 'deco'; id: string; place: number } | { t: 'part'; good: string; name: string; place: number; left: number } | { t: 'job'; job: Job; ok: boolean } | { t: 'offer'; job: Job }
  | { t: 'soon' | 'now' | 'over'; hap: Happening } | { t: 'season'; season: number } | { t: 'feat'; id: string } | { t: 'cart'; id: string };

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
        places: [], lines: [], trains: [], net: this.net.data(), next: 1, done: [], gives: [], count: {}, earned: 0, spent: 0, income: [], incomeNow: 0, flow: [0, 0, 0, 0, 0, 0],
        ideas: [], ideaCards: [], regions: [], regionCards: [], project: { got: {} }, offers: [], jobs: [], offerAt: 0, vouchers: 0, haps: [], lastHaps: [], people: {}, letters: [], feats: {}, gifts: [], deco: [], news: [], marks: {}, cart: null, cartSeen: [], cartAt: 0,
      };
      this.lay();
      for (const p of VALLEY) if (p.stage === 1 && !p.after) this.openPlace(p.id, true);
    } else {
      this.s = from; from.cart ??= null; from.cartSeen ??= []; from.cartAt ??= from.tick; this.lay(); this.net.load(from.net);
      for (const p of from.places) this.place.set(p.id, p);
      for (const t of from.trains) t.full ??= 0.6; this.traffic.trains = from.trains; this.traffic.rebuild();
    }
  }
  private lay(): void {
    for (const t of this.s.tables) this.land.add(t);
    for (const p of VALLEY) this.spec.set(p.id, p);
    for (const r of this.s.regions) for (const p of r.places) this.spec.set(p.id, p);
  }
  specs(): IterableIterator<PlaceSpec> { return this.spec.values(); }
  addTable(t: Table, r: Region): void { this.s.tables.push(t); this.land.add(t); for (const p of r.places) this.spec.set(p.id, p); }
  /** How often an idea has been picked. */
  idea(id: string): number { let n = 0; for (const v of this.s.ideas) if (v === id) n++; return n; }
  /** What makes the land at a point different, if anything does. */
  twist(x: number, y: number, t: Twist): boolean { if (!this.s.regions.length) return false; const b = this.land.table(Math.round(x), Math.round(y)); return !!b && b.id > 0 && !!this.s.regions[b.id - 1]?.twists.includes(t); }
  twistAt(place: number, t: Twist): boolean { return place >= 100 && !!this.s.regions[Math.floor(place / 100) - 1]?.twists.includes(t); }
  get night(): boolean { const d = this.day; return d < 0.165 || d > 0.825; }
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
    due *= 0.75 ** this.idea('dividend'); due += this.trackKeep();
    // Running costs never push a purse below nothing for long. The Co-op covers the coal.
    if (this.s.cash > -20) this.s.cash -= due / 60; this.count('keep', due / 60);
    if (this.s.tick % 100 === 0) { const f = this.s.flow, all = f.reduce((a, b) => a + b, 0); this.top0('best', all); if (this.trains.length && this.trains.length <= 6) this.top0('lean', all); f.unshift(0); f.length = 6; }
    this.watch(); if (this.s.tick % 50 === 0) this.weather(5);
    journeySecond(this);
    if (this.s.tick % 600 === 0) this.minute();
  }
  private minute(): void {
    this.traffic.fade(0.8); this.s.income.push(this.s.incomeNow); this.s.incomeNow = 0; if (this.s.income.length > 10) this.s.income.shift();
    for (const l of this.s.lines) { l.earned.push(l.now); l.now = 0; if (l.earned.length > 5) l.earned.shift(); }
    this.s.count.smooth = this.trains.length >= 8 && this.idle < 60 * this.trains.length * 0.1 ? (this.s.count.smooth ?? 0) + 1 : 0; this.top0('smoothest', this.s.count.smooth); this.idle = 0;
    // Going broke never ends the game. The Co-op steps in and takes a share of the takings until it is paid back.
    const stuck = this.s.cash < 260 && this.s.tick > 2400 && this.s.income.slice(-3).every((v) => v < 5); const limit = 500 + this.s.stage * 500; if ((this.s.cash < -20 || stuck) && (this.s.debt < limit || !this.trains.length)) { const lend = 200 + Math.min(6, this.s.stage) * 150 - Math.min(0, Math.round(this.s.cash)); this.s.cash += lend; this.s.debt += Math.round(lend * 1.15); this.count('loan'); this.events.push({ t: 'loan', sum: lend }); }
  }
  count(id: string, n = 1): void { this.s.count[id] = (this.s.count[id] ?? 0) + n; }
  /** Keeps the highest value seen. */
  top0(id: string, n: number): void { if (n > (this.s.count[id] ?? 0)) this.s.count[id] = n; }
  private idle = 0;
  /** Notes which lines are held up, and a few things worth remembering. */
  private watch(): void {
    for (const l of this.s.lines) l.waited *= 0.985; let out = 0;
    for (const t of this.trains) { if (t.wait > 1 && t.phase !== 'off') { this.idle++; const l = this.lineOf(t); if (l) l.waited++; } if (t.phase === 'run') out++; }
    if (this.trains.length >= 8 && out === this.trains.length && Math.abs(this.day - 0.5) > 0.47) this.s.count.owls = 1;
  }
  /** Snow settles on high track in winter and in cold country, and trains wear it away. */
  private weather(dt: number): void {
    const winter = this.season === WINTER, hard = happens(this, 'blizzard'), cold = this.s.regions.some((r) => r.twists.includes('snow')); if (!winter && !cold) { for (const s of this.net.segs.values()) if (s.snow) s.snow = Math.max(0, s.snow - dt * 0.02); return; }
    for (const s of this.net.segs.values()) { const m = Math.floor(s.kinds.length / 2), up = s.hs[m], here = cold && this.twist(s.pts[m * 2], s.pts[m * 2 + 1], 'snow'), rate = s.kinds[m] === TUNNEL ? -0.05 : here ? 0.009 : winter && up > 1.5 ? (hard ? 0.03 : 0.0035) : -0.02; s.snow = Math.min(1, Math.max(0, s.snow + rate * dt)); }
  }

  // ---- Places ----

  specOf(id: number): PlaceSpec { return this.spec.get(id)!; }
  at(id: number): Place { return this.place.get(id)!; }
  isOpen(id: number): boolean { return this.place.has(id); }
  spot = (id: number): Spot => { const p = this.spec.get(id)!, t = this.land.table(p.x, p.y)!; return { x: p.x, y: p.y, h: t.pads.find((v) => v[0] === p.x && v[1] === p.y)![2] }; };
  openPlace(id: number, quiet = false): void {
    if (this.place.has(id)) return;
    const sp = this.specOf(id), p: Place = { id, tier: sp.tier, got: {}, stock: {}, fill: {}, people: 0, mail: 0, ups: {}, sold: 0, since: this.s.tick, grew: 0 };
    this.s.places.push(p); this.place.set(id, p); this.net.version++;
    if (!quiet) { this.s.news.push([this.s.tick, `place:${id}`]); this.events.push({ t: 'open', place: id }); }
  }
  /** Has the dust sheet been lifted here? */
  open = (x: number, y: number): boolean => {
    const t = this.land.table(x, y); if (!t) return false;
    return t.id === 0 ? zoneAt(Math.round(x), Math.round(y)) <= this.s.stage : true;
  };
  /** May track be laid here? Old groves are left alone. */
  private may = (x: number, y: number): boolean => this.open(x, y) && this.land.tree(x, y) <= 1;
  trades(p: Place): { out: string; rate: number; from?: string[] }[] { return this.specOf(p.id).trades.filter((t) => (t.tier ?? 0) <= p.tier); }
  makeRate(p: Place, out: string, rate: number): number {
    const g = GOODS[out]; let r = rate * GROWN[p.tier] * WORKS[p.ups.works ?? 0];
    if (g.season) r *= g.season.includes(this.season) ? 1.6 * 1.5 ** this.idea('season') : 0.4;
    if (out === 'grain') r *= (this.season === 2 ? 2 : 0.7) * (happens(this, 'harvest') ? 2 : 1);
    if (out === 'wool') r *= (this.season === 0 ? 1.6 : 0.85) * (happens(this, 'shearing') ? 2 : 1);
    return r;
  }
  stockCap(p: Place): number { return Math.round(([24, 44, 70, 110][p.tier] + (p.ups.shed ? 40 : 0)) * 1.6 ** this.idea('store')); }
  /** What a place is still missing before it grows, or null when it cannot grow further. */
  needs(p: Place): Need[] | null { return p.tier >= 3 ? null : this.specOf(p.id).grow[p.tier]; }
  progress(p: Place): number { const n = this.needs(p); if (!n) return 1; let have = 0, all = 0; for (const [g, a] of n) { have += Math.min(a, p.got[g] ?? 0) / a; all++; } return all ? have / all : 0; }
  /** Everything a place buys, how much it has room for and how fast it uses it up (a minute). */
  wants(p: Place): Map<string, { cap: number; rate: number }> {
    const k = `${p.tier}:${p.ups.works ?? 0}:${this.wantsRev}:${this.s.regions.length}`, had = this.wantsMemo.get(p.id); if (had?.k === k) return had.w;
    const w = new Map<string, { cap: number; rate: number }>(), sp = this.specOf(p.id);
    for (let t = 0; t <= Math.min(2, p.tier); t++) for (const [g] of sp.grow[t]) if (g !== 'people' && g !== 'mail') w.set(g, { cap: 12 + p.tier * 8, rate: 3.2 + p.tier * 1.8 });
    for (const t of this.trades(p)) for (const g of t.from ?? []) w.set(g, { cap: Math.round(20 * GROWN[p.tier]), rate: t.rate * GROWN[p.tier] * WORKS[p.ups.works ?? 0] });
    // Bigger towns develop a taste for things from far away, and jobs and projects ask for things of their own.
    if (p.tier >= 2) for (const r of this.s.regions) for (const q of r.places) if (Math.floor(p.id / 100) !== r.n) for (const t of q.trades) if (hash2(p.id, r.n * 50 + q.id, 9) < 0.3 + p.tier * 0.1 && !w.has(t.out)) w.set(t.out, { cap: 10 + p.tier * 7, rate: 2 + p.tier * 1.5 });
    for (const j of this.s.jobs) if (j.to === p.id && j.g !== 'people' && j.g !== 'mail') { const o = w.get(j.g); w.set(j.g, { cap: (o?.cap ?? 0) + Math.max(0, j.n - j.got) + 6, rate: Math.max(o?.rate ?? 0, 3) }); }
    const big = projectOf(this); if (big?.place === p.id) for (const [g] of big.goods) if (!w.has(g)) w.set(g, { cap: 12, rate: 8 });
    for (const t of this.trades(p)) w.delete(t.out);
    this.wantsMemo.set(p.id, { k, w }); return w;
  }
  private wantsRev = 0;
  wantsReset(): void { this.wantsRev++; }
  /** The good that is all the rage in a place this season, where fashions change. */
  rage(p: Place): string | null { if (!this.twistAt(p.id, 'fickle')) return null; const l = [...this.wants(p).keys()]; return l.length ? l[Math.floor(hash2(p.id, Math.floor(this.time / SEASON), 3) * l.length)] : null; }
  /** What a place still needs of a good to grow or for the big project. It takes that at once, however much comes. */
  short(p: Place, g: string): number { const big = projectOf(this); return Math.max(0, (this.needs(p)?.find((v) => v[0] === g)?.[1] ?? 0) - (p.got[g] ?? 0), big?.place === p.id ? (big.goods.find((v) => v[0] === g)?.[1] ?? 0) - (this.s.project.got[g] ?? 0) : 0); }
  room(p: Place, g: string): number { const w = this.wants(p).get(g); return w ? Math.max(0, w.cap - (p.fill[g] ?? 0)) + this.short(p, g) : 0; }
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
    for (const g in p.stock) { const s = p.stock[g]; if (s.n > 0 && GOODS[g].life) s.age += dt * (p.ups.cool ? 0.12 : 0.45) * this.spoil; }
    if (p.tier >= 1 && this.net.station.has(p.id)) {
      const fair = this.fairAt(p.id) || happens(this, 'stars') || happens(this, 'balloon') ? 1.6 : 1, room = [0, 16, 30, 54][p.tier] * (p.ups.inn ? 1.5 : 1) * fair, rate = [0, 7, 13, 24][p.tier] * (p.ups.garden ? 1.25 : 1) * fair;
      p.people = Math.min(room, p.people + rate * m);
      if (p.tier >= 2) { const rush = (happens(this, 'post') ? 4 : 1) * (p.ups.post ? 2 : 1); p.mail = Math.min(p.tier * 8 * rush, p.mail + (p.tier - 1) * 2.4 * m * rush); }
    }
  }
  get spoil(): number { return (happens(this, 'heat') ? 2 : 1) * 0.715 ** this.idea('ice'); }
  fairAt(place: number): boolean { return this.s.haps.some((h) => h.on && h.place === place && (h.id === 'fair' || h.id === 'frost')); }
  /** What a baking contest, a balloon race or a night of falling stars does to a price. */
  private craze(place: number, g: string): number {
    if (!this.s.haps.length) return 1; let k = 1; for (const h of this.s.haps) if (h.on && h.place === place) k *= h.id === 'bake' ? (BAKED.includes(g) ? 2 : 1) : h.id === 'balloon' ? (g === 'people' ? 2 : 1) : h.id === 'stars' ? (g === 'people' ? 2.5 : 1) : 1; return k;
  }
  stow(p: Place, g: string, n: number, age: number): void { const s = (p.stock[g] ??= { n: 0, age: 0 }); s.age = (s.age * s.n + age * n) / (s.n + n); s.n += n; }
  /** The size a place needs shown, 0 to 1 within its tier, for how built-up it looks. */
  built(p: Place): number { return p.tier + (p.tier >= 3 ? 0 : this.progress(p)); }

  // ---- What goes where ----

  sequence(l: Line): number[] { return l.round || l.stops.length < 3 ? l.stops : [...l.stops, ...l.stops.slice(1, -1).reverse()]; }
  lineOf(t: Train): Line | undefined { return this.s.lines.find((l) => l.id === t.line); }
  /** How many trains a good must change between to reach someone who buys it, for each place it can be left at. */
  private hopsFor(g: string): Map<number, number> {
    const k = `${this.net.version}:${this.wantsRev}:${this.s.regions.length}:${this.s.lines.map((l) => l.id + (l.round ? 'r' : '') + l.stops.join('.')).join('|')}:${this.s.places.map((p) => p.tier + (p.ups.shed ? 's' : '')).join('')}`;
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
    let r = (ENGINE[t.engine].own?.[car] ?? 0); for (const c of t.cars) if (kin(c) === car) r += CARS[c].holds + (car === 'open' || car === 'van' ? this.idea('deep') : 0);
    for (const b of t.load) if (GOODS[b.g].car === car) r -= b.n;
    return r;
  }
  /** How badly a place wants a good: 2 for the big project, 1 for a maker that has run dry, 0 for everything else. */
  private urgent(place: number, g: string): 0 | 1 | 2 {
    const big = projectOf(this); if (big?.place === place && (big.goods.find((v) => v[0] === g)?.[1] ?? 0) > (this.s.project.got[g] ?? 0)) return 2;
    const p = this.at(place); return (p.fill[g] ?? 0) < 5 && this.trades(p).some((t) => t.from?.includes(g)) ? 1 : 0;
  }
  /** What a train should leave on the platform, because another train will take it to somebody who needs it more. */
  private owed(place: number, g: string): number {
    const car = GOODS[g].car; let n = 0; for (const l of this.s.lines) { if (!l.stops.includes(place)) continue; let u = 0; for (const q of l.stops) if (q !== place && this.isOpen(q)) u = Math.max(u, this.urgent(q, g)); if (u * 7 > n && this.trains.some((t) => t.line === l.id && t.cars.some((c) => kin(c) === car))) n = u * 7; } return n;
  }
  /** Everything a train has room for. */
  roomOf(t: { engine: string; cars: Car[] }): number { return t.cars.reduce((v, c) => v + CARS[c].holds, 0) + Object.values(ENGINE[t.engine].own ?? {}).reduce((v, n) => v + n, 0); }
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
      const here = this.hopsFor(g).get(p.id) ?? 9; if (here === 0) continue; const kept = ahead.some((q) => this.urgent(q, g) > 0) ? 0 : this.owed(p.id, g); if (have <= kept) continue;
      for (const q of ahead) {
        const h = this.hopsFor(g).get(q); if (h === undefined || h >= here && here !== 9) continue;
        const dest = this.at(q), n = h === 0 ? Math.floor(this.room(dest, g) + this.wants(dest).get(g)!.rate * 0.4 - this.coming(q, g)) : Math.floor(this.stockCap(dest) * 1.5 - (dest.stock[g]?.n ?? 0) - this.coming(q, g));
        if (n < 1) continue;
        // What a place needs to grow goes first, and what the big project or an idle maker is waiting for goes before that.
        const short = h === 0 ? (this.needs(dest)?.find((v) => v[0] === g)?.[1] ?? 0) - (dest.got[g] ?? 0) : 0;
        offers.push({ g, to: q, n: Math.min(n, have - kept), worth: this.price(g, p.id, q, 1) * (h === 0 ? [short > 0 ? 1.5 : 1, 1.8, 2.4][this.urgent(q, g)] : 1) - h * 4 });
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
    const far = this.far(from, to), dest = this.isOpen(to) ? this.at(to) : null, tier = dest?.tier ?? 0; let k = (this.fairAt(to) ? 1.5 : 1) * this.craze(to, g) * (tier >= 3 ? 1.15 ** this.idea('local') : 1) * (dest?.ups.arcade ? 1.12 : 1);
    if (g === 'people') return k * (dest?.ups.hotel ? 1.3 : 1) * (2.2 + far * 0.22) * (0.55 + 0.65 * fresh) * 1.25 ** this.idea('tea');
    if (g === 'mail') return k * (7 + far * 0.55) * (0.5 + 0.8 * fresh) * 1.4 ** this.idea('express');
    if (far > 20) k *= 1.2 ** this.idea('long'); if ((g === 'tonic' || g === 'ice') && happens(this, 'heat')) k *= 2;
    if (dest && to >= 100) { const r = this.rage(dest); if (r) k *= r === g ? 1.8 : 0.75; }
    return k * GOODS[g].price * (0.72 + far * 0.022) * (1 + tier * 0.07) * (0.25 + 0.75 * fresh);
  }
  /** How good a batch still is when it arrives. For people and mail this is about time. */
  fresh(b: Batch): number {
    const g = GOODS[b.g];
    if (b.g === 'people' || b.g === 'mail') { const fair = this.far(b.from, b.to) / 1.25 + 14; return Math.max(0, Math.min(1, 1.5 - (b.t / fair) * 0.5)); }
    return g.life ? Math.max(0, 1 - (b.age + b.t * this.spoil) / g.life) : 1;
  }

  // ---- The trains' side ----

  get trains(): Train[] { return this.traffic.trains as Train[]; }
  target(m: Mover): number { const l = this.lineOf(m as Train); if (!l || l.stops.length < 2) return -1; const seq = this.sequence(l); return seq[(m as Train).idx % seq.length]; }
  pull(t: Train): number { return ENGINE[t.engine].pull * (t.tuned ? 1.25 : 1); }
  weight(t: Train): number { let w = t.cars.length; for (const b of t.load) w += b.n * GOODS[b.g].weight; return w; }
  top(m: Mover): number { const t = m as Train, e = ENGINE[t.engine]; return e.top * (t.tuned ? 1.12 : 1) * (1 - 0.32 * Math.min(1.3, this.weight(t) / this.pull(t))) * (t.cars.length <= 2 ? 1.15 ** this.idea('short') : 1); }
  climb(m: Mover): number { const t = m as Train, e = ENGINE[t.engine]; return e.climb * (0.35 + Math.min(1.4, this.weight(t) / this.pull(t))) * 0.67 ** this.idea('sand') * (happens(this, 'leaves') ? 1.7 : 1); }
  accel(m: Mover): number { const t = m as Train, e = ENGINE[t.engine]; return e.accel * (1 - 0.35 * Math.min(1.2, this.weight(t) / this.pull(t))) * 1.5 ** this.idea('pass'); }
  platforms(place: number): number { return 1 + (this.place.get(place)?.ups.platform ?? 0); }
  box(place: number): boolean { return !!this.place.get(place)?.ups.box; }
  turn(m: Mover): number { const e = ENGINE[(m as Train).engine]; return this.place.get(m.place)?.ups.table ? Math.min(1, e.turn) : e.turn; }
  private lowMemo = { v: -1, low: new Set<number>(), bridge: new Set<number>() };
  /** Track the sea or a flood can reach. */
  private wet(): { low: Set<number>; bridge: Set<number> } {
    if (this.lowMemo.v !== this.net.version) { const low = new Set<number>(), bridge = new Set<number>(); for (const s of this.net.segs.values()) { if (s.type === STATION) continue; const m = Math.floor(s.kinds.length / 2); if (s.hs.some((h, i) => h < 0.4 && this.twist(s.pts[i * 2], s.pts[i * 2 + 1], 'tide'))) low.add(s.id); if (!s.stone && s.kinds.includes(BRIDGE) && this.land.table(s.pts[m * 2], s.pts[m * 2 + 1])?.id === 0) bridge.add(s.id); } this.lowMemo = { v: this.net.version, low, bridge }; }
    return this.lowMemo;
  }
  closed(s: Seg): boolean { const w = this.wet(); return (w.low.size > 0 && w.low.has(s.id) && tide(this) > HIGH_TIDE) || (w.bridge.has(s.id) && happens(this, 'flood')); }
  floods(s: Seg): boolean { return this.wet().bridge.has(s.id); }
  tidal(s: Seg): boolean { return this.wet().low.has(s.id); }
  pace(m: Mover, s: Seg): number {
    const t = m as Train, boots = 0.5 ** this.idea('winter'); let k = 1;
    if (s.snow > 0.02) { k *= 1 - 0.6 * s.snow * boots * (t.plough ? 0.2 : 1); s.snow = Math.max(0, s.snow - (t.plough ? 0.5 : 0.012) * DT); if (t.plough) this.count('ploughed', t.v * DT); }
    if (s.fast) k *= 1.2; if (s.stone && happens(this, 'flood')) this.s.count.dry = 1;
    if (!this.s.regions.length) return k; const i = Math.floor(s.kinds.length / 2), x = s.pts[i * 2], y = s.pts[i * 2 + 1], tb = this.land.table(x, y); if (!tb?.id) return k; const tw = this.s.regions[tb.id - 1]?.twists ?? [];
    if (tw.includes('soft') && s.kinds[i] !== BRIDGE && s.type !== STATION) k *= 1 - Math.min(0.6, Math.max(0, this.weight(t) - 9) * 0.03) * boots;
    if (tw.includes('wind') && !s.stone && s.kinds[i] === BRIDGE) k *= 1 - 0.6 * boots;
    if (tw.includes('thirst') && !ENGINE[t.engine].dry) { t.water = Math.max(0, t.water - DT); if (t.water <= 0) k *= 0.5; }
    return k;
  }
  arrive(m: Mover): void {
    const t = m as Train, p = this.at(t.place), l = this.lineOf(t); let moved = 0;
    this.events.push({ t: 'arrive', place: p.id, train: t.id }); this.count('trips'); if (p.ups.well) t.water = TANK;
    if (!t.cars.length && !ENGINE[t.engine].own) this.count('solo'); t.empty = t.load.length ? 0 : t.empty + 1; this.top0('emptyRun', t.empty); if (t.engine === 'dot' && this.spot(p.id).h > 1.9) this.s.count.dotHigh = 1;
    const rocks = t.load.reduce((v, b) => v + (b.g === 'stone' ? b.n : 0), 0); if (rocks) this.top0('mostStone', rocks);
    const seq = l ? this.sequence(l) : [];
    for (const b of [...t.load]) {
      if (b.to !== p.id && seq.includes(b.to)) continue;
      if (b.to !== p.id && !(this.wants(p).has(b.g) || b.g === 'people' || b.g === 'mail')) { if (seq.length) { b.to = seq.find((q) => this.wants(this.at(q)).has(b.g)) ?? p.id; if (b.to !== p.id) continue; } }
      t.load.splice(t.load.indexOf(b), 1); moved += b.n; this.receive(p, b, t);
    }
    const waiting = Math.min(t.cars.length * 4 + 2, Object.values(p.stock).reduce((v, s) => v + s.n, 0) * 0.5 + p.people * 0.5);
    t.work = (1.4 + (moved + waiting) * 0.17 / [1, 1.8, 2.7][p.ups.crane ?? 0]) * 0.75 ** this.idea('hands'); t.trips++;
  }
  private receive(p: Place, b: Batch, t: Train): void {
    const f = this.fresh(b), people = b.g === 'people' || b.g === 'mail';
    if (!people && !this.wants(p).has(b.g)) { if (p.ups.shed && b.to === p.id) { this.count('transfer', b.n); this.stow(p, b.g, b.n, b.age + b.t); return; } this.pay(Math.round(b.n * GOODS[b.g].price * 0.3), t, p, b); return; }
    if (!people) p.fill[b.g] = (p.fill[b.g] ?? 0) + (this.trades(p).some((t) => t.from?.includes(b.g)) ? b.n : Math.max(0, b.n - this.short(p, b.g)));
    p.got[b.g] = (p.got[b.g] ?? 0) + b.n; p.sold += b.n;
    this.count(`got:${b.g}`, b.n); this.count(`to:${p.id}:${b.g}`, b.n); if (GOODS[b.g].life && f >= 0.75) this.count('fresh', b.n); if (b.g === 'people' && f >= 1) this.count('prompt', b.n); this.top0('farthest', Math.floor(this.far(b.from, b.to)));
    if (b.g === 'people' && this.fairAt(p.id)) this.count('fair', b.n); if (b.g === 'grain' && happens(this, 'harvest')) this.count('harvest', b.n);
    const big = projectOf(this); if (big?.place === p.id && big.goods.some((v) => v[0] === b.g)) this.s.project.got[b.g] = (this.s.project.got[b.g] ?? 0) + b.n;
    this.pay(Math.max(1, Math.round(b.n * this.price(b.g, b.from, b.to, f) * (b.g === 'people' ? this.comfort(t, b) : 1))), t, p, b); jobGoods(this, p.id, b.g, b.n, f);
    const need = this.needs(p); if (need && need.length && need.every(([g, a]) => (p.got[g] ?? 0) >= a)) this.grow(p);
  }
  /** Passengers pay more for a good meal, and for a bed on a long trip. */
  private comfort(t: Train, b: Batch): number {
    let k = t.cars.includes('diner') ? 1.35 : 1; const beds = t.cars.filter((c) => c === 'sleeper').length * CARS.sleeper.holds; if (beds && this.far(b.from, b.to) >= 30) { const all = beds + t.cars.filter((c) => c === 'coach').length * CARS.coach.holds + (ENGINE[t.engine].own?.coach ?? 0); k *= 1 + beds / all; } return k;
  }
  grow(p: Place): void { p.tier++; p.got = {}; p.grew = this.s.tick; this.count(`tier${p.tier}`); this.events.push({ t: 'grow', place: p.id, tier: p.tier }); }
  private pay(money: number, t: Train, p: Place, b: Batch): void {
    const back = this.s.debt > 0 ? Math.min(this.s.debt, Math.ceil(money * 0.15)) : 0; this.s.debt -= back;
    this.s.cash += money - back; this.s.earned += money; this.s.incomeNow += money; this.s.flow[0] += money; t.earned += money; const l = this.lineOf(t); if (l) l.now += money;
    this.events.push({ t: 'sale', place: p.id, g: b.g, n: b.n, money, train: t.id });
  }
  load(m: Mover, dt: number): boolean {
    const t = m as Train; t.work -= dt; if (t.work > 0) return false;
    if (this.night && this.twistAt(t.place, 'quiet') && !ENGINE[t.engine].quiet) return false;
    this.fillTrain(t, this.at(t.place)); const l = this.lineOf(t);
    if (l?.hold && (t.held ?? 0) < HOLD && t.load.reduce((v, b) => v + b.n, 0) < this.roomOf(t) * 0.8) { t.held = (t.held ?? 0) + 1; t.work = 1; return false; } t.held = 0; if (l) t.idx = (t.idx + 1) % this.sequence(l).length;
    const on = t.load.reduce((v, b) => v + b.n, 0); t.full += (Math.min(1, on / Math.max(1, this.roomOf(t))) - t.full) * 0.2; if (on === 1 && t.cars.length > 3) this.count('single'); this.top0('mostPeople', t.load.reduce((v, b) => v + (b.g === 'people' ? b.n : 0), 0));
    this.events.push({ t: 'depart', place: t.place, train: t.id });
    return true;
  }

  // ---- Laying track ----

  rates(): Rates { const k = 0.8 ** this.idea('surveyor'); if (k === 1) return RATES; return { track: RATES.track * k, earth: RATES.earth * k, bridge: RATES.bridge * k, tunnel: RATES.tunnel * k, over: RATES.over * k, clear: RATES.clear * k }; }
  get refund(): number { return this.idea('reuse') ? 1 : 0.75; }
  /** Everything that has ever been on the job board or on the pedlar's cart, so that new things can be marked. */
  get onBoard(): number { return (this.s.count.offers ?? 0) + (this.s.count.carts ?? 0); }
  has(give: string): boolean { return this.s.gives.includes(give); }
  /** What track is laid in. The ground of places that have not opened yet is kept clear too. */
  world(): PlanWorld { return { land: this.land, net: this.net, spot: this.spot, spots: [...this.specs()].map((p) => ({ id: p.id, ...this.spot(p.id) })), open: this.may, can: { bridge: true, tunnel: this.has('tunnel') }, rates: this.rates() }; }
  /** Plans track between two ends. A station with no way out left gets a branch off the track beside it instead. */
  plan(from: End, to: End, style: Style, finger: readonly number[] = []): Plan | PlanFail {
    const w = this.world(), p = planTrack(w, from, to, style, finger); if (typeof p !== 'string' || p === 'far' || p === 'short' || 'x' in to || 'x' in from) return p;
    let best: Plan | null = null, bv = Infinity;
    for (const back of [false, true]) {
      const e = back ? to : from, o = back ? from : to; if (!('place' in e) || !this.net.station.has(e.place)) continue;
      for (const j of this.branches(e.place, this.endAt(o))) { const q = planTrack(w, back ? from : j, back ? j : to, style, finger); if (typeof q === 'string') continue; const v = q.len + q.steep * 10 + q.cost * 0.02; if (v < bv) { bv = v; best = q; } }
    }
    return best ?? p;
  }
  private endAt(e: End): { x: number; y: number } { if ('place' in e) return this.specOf(e.place); if ('x' in e) return e; const s = this.net.segs.get(e.seg)!; return { x: s.pts[e.i * 2], y: s.pts[e.i * 2 + 1] }; }
  /** Good spots to branch off near a station, on the side that faces a point. */
  private branches(place: number, to: { x: number; y: number }): End[] {
    const at = this.specOf(place), out: { e: End; v: number }[] = [];
    for (const s of this.net.segs.values()) { let b = -1, bv = Infinity; for (let i = 0; i <= s.kinds.length; i++) { const x = s.pts[i * 2], y = s.pts[i * 2 + 1], d = Math.hypot(x - at.x, y - at.y); if (d > 12) continue; const v = d + Math.hypot(x - to.x, y - to.y); if (v < bv && this.net.joinFits(s, i)) { bv = v; b = i; } } if (b >= 0) out.push({ e: { seg: s.id, i: b }, v: bv }); }
    return out.sort((a, b) => a.v - b.v).slice(0, 5).map((v) => v.e);
  }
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
    if ('x' in p.from || 'x' in p.to) return 'cannot'; if (this.s.cash < p.cost) return 'cash';
    this.remember(p.cost); this.spend(p.cost); this.change(() => { build(this.world(), p); }); this.count('track', p.len); if (p.bridge) { this.count('bridge'); this.top0('longBridge', p.bridge); } if (p.tunnel) this.top0('longTunnel', p.tunnel); if (p.steep < 0.05) this.top0('levelRun', Math.floor(p.len));
    return null;
  }
  get canUndo(): boolean { const u = this.undoList[this.undoList.length - 1]; return !!u && this.s.tick - u.tick < 1200; }
  undo(): boolean {
    if (!this.canUndo) return false;
    const u = this.undoList.pop()!; this.change(() => this.net.load(u.net)); this.s.cash += u.paid; this.s.spent -= u.paid; this.count('undo'); return true;
  }
  /** What it would cost to lay a single line here today. */
  private laying(s: Seg): number { let c = 0; const r = this.rates(); for (let i = 0; i < s.kinds.length; i++) c += (s.cum[i + 1] - s.cum[i]) * (s.kinds[i] === BRIDGE ? r.bridge : s.kinds[i] === TUNNEL ? r.tunnel : r.track); return c; }
  /** What a piece of track is worth when it is taken up. Never more than was paid: a passing place leaves its line behind, and sums are rounded down. */
  worth(s: Seg): number { return s.type === LOOP ? this.loopCost() : Math.floor((this.laying(s) * (s.double ? 2 : 1)) / 5) * 5; }
  removeTrack(id: number): number { const s = this.net.segs.get(id); if (!s || s.type === STATION) return 0; const back = Math.round(this.worth(s) * this.refund); this.count('lifted', Math.round(s.len)); this.remember(-back); this.s.cash += back; this.change(() => this.net.remove(s)); return back; }
  loopCost(): number { return 90; }
  addLoop(id: number, i: number): Fail | null { const s = this.net.segs.get(id); if (!s) return 'cannot'; const k = this.net.loopSpot(s, i); if (k < 0) return 'cannot'; const c = this.loopCost(); if (this.s.cash < c) return 'cash'; this.remember(c); this.spend(c); this.change(() => { this.net.addLoop(s, k); }); this.count('loop'); return null; }
  doubleCost(s: Seg): number { return Math.max(5, Math.round(this.laying(s) * 1.4 / 5) * 5); }
  double(id: number): Fail | null { const s = this.net.segs.get(id); if (!s || s.type !== LINE || s.double) return 'cannot'; const c = this.doubleCost(s); if (this.s.cash < c) return 'cash'; this.remember(c); this.spend(c); this.change(() => { s.double = true; this.net.version++; }); this.count('double'); return null; }
  stoneCost(s: Seg): number { let l = 0; for (let i = 0; i < s.kinds.length; i++) if (s.kinds[i] === BRIDGE) l += s.cum[i + 1] - s.cum[i]; return Math.round((l * 32 * (s.double ? 1.6 : 1) * 0.8 ** this.idea('surveyor')) / 5) * 5; }
  setStone(id: number): Fail | null { const s = this.net.segs.get(id); if (!s || s.stone || !s.kinds.includes(BRIDGE)) return 'cannot'; const c = this.stoneCost(s); if (this.s.cash < c) return 'cash'; this.remember(c); this.spend(c); this.change(() => { s.stone = true; this.net.version++; }); this.count('stone'); return null; }
  fastCost(s: Seg): number { return Math.round((s.len * 90 * (s.double ? 1.7 : 1) * 0.8 ** this.idea('surveyor')) / 10) * 10; }
  setFast(id: number): Fail | null { const s = this.net.segs.get(id); if (!s || s.fast || s.type === STATION || !this.has('rails')) return 'cannot'; const c = this.fastCost(s); if (this.s.cash < c) return 'cash'; this.remember(c); this.spend(c); this.change(() => { s.fast = true; this.net.version++; }); this.count('fast', Math.round(s.len)); return null; }

  // ---- Stations ----

  upMax(p: Place, id: UpId): number { return id === 'platform' ? (this.twistAt(p.id, 'cap') ? 1 : this.has('cap4') ? 3 : 2) : id === 'crane' && this.has('crane2') || id === 'works' && this.has('works2') ? 2 : 1; }
  upCost(p: Place, id: UpId): number { const n = p.ups[id] ?? 0, far = p.id >= 100 ? 1 + Math.floor(p.id / 100) * 0.4 : 1; return Math.round((UPS[id].cost * (id === 'platform' ? [1, 3, 9][n] ?? 9 : n ? 5 : 1) * (1 + (this.s.stage > 5 ? 1.5 : (this.s.stage - 1) * 0.35)) * far * 0.65 ** this.idea('platform')) / 10) * 10; }
  buyUp(place: number, id: UpId): Fail | null { const p = this.at(place), n = p.ups[id] ?? 0; if (n >= this.upMax(p, id) || !this.has(UPS[id].needs) || !this.net.station.has(place)) return 'cannot'; if (!this.spend(this.upCost(p, id))) return 'cash'; p.ups[id] = n + 1; this.net.version++; this.count(`up:${id}`); this.events.push({ t: 'net' }); return null; }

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
    const free = this.freeWagon(cars); if (!this.spend(this.trainCost(engine, cars) - free)) return 'cash'; if (free) this.s.vouchers--;
    const t: Train = {
      id: this.s.next++, len: trainLen(cars.length), phase: 'off', path: [], auth: 0, got: 0, s: 0, v: 0, place: l.stops[0], slot: 0, rev: false, turning: 0, wait: 0, why: null,
      engine, cars: [...cars], line, idx: 0, load: [], work: 0, plough: false, paint: 0, earned: 0, trips: 0, name: '', hat: '', water: TANK * 0.6, empty: 0, full: 0.6,
    };
    this.trains.push(t); this.traffic.put(t, this.net.station.has(l.stops[0]) ? l.stops[0] : this.home(t)); this.count('trains'); if (!this.s.count[`own:${engine}`]) { this.count('engines'); } this.count(`own:${engine}`); return t;
  }
  /** What a wagon voucher takes off the price. */
  freeWagon(cars: Car[]): number { return this.s.vouchers > 0 && cars.length ? Math.max(...cars.map((c) => CARS[c].cost)) : 0; }
  /** What it costs, or gives back, to change a train's engine or wagons. */
  swapCost(t: Train, engine: string, cars: Car[]): number {
    const left = [...t.cars]; let cost = 0; for (const c of cars) { const i = left.indexOf(c); if (i >= 0) left.splice(i, 1); else cost += CARS[c].cost; }
    for (const c of left) cost -= CARS[c].cost * this.refund; if (engine !== t.engine) cost += ENGINE[engine].cost - ENGINE[t.engine].cost * this.refund; return Math.round(cost);
  }
  /** Changes a train. It goes back to the shed for it, and what it carried is sold for what it will fetch. */
  swap(id: number, engine: string, cars: Car[]): Fail | null {
    const t = this.trains.find((v) => v.id === id); if (!t || cars.length > ENGINE[engine].cars) return 'cannot'; const cost = this.swapCost(t, engine, cars); if (cost > 0 && this.s.cash < cost) return 'cash';
    this.s.cash -= cost; if (engine !== t.engine) { if (!this.s.count[`own:${engine}`]) this.count('engines'); this.count(`own:${engine}`); } if (engine !== t.engine) t.tuned = false; t.engine = engine; t.cars = [...cars]; t.len = trainLen(cars.length); for (const b of t.load) this.s.cash += Math.round(b.n * this.price(b.g, b.from, b.to, 0.5) * 0.5); t.load = []; const l = this.lineOf(t), at = l && this.net.station.has(l.stops[0]) ? l.stops[0] : this.home(t); t.idx = 0; this.traffic.put(t, at); return null;
  }
  ploughCost = 180;
  setPlough(id: number): Fail | null { const t = this.trains.find((v) => v.id === id); if (!t || t.plough || !this.has('plough')) return 'cannot'; if (!this.spend(this.ploughCost)) return 'cash'; t.plough = true; return null; }
  tuneCost(t: Train): number { return Math.round((300 + ENGINE[t.engine].cost * 0.7) / 10) * 10; }
  tune(id: number): Fail | null { const t = this.trains.find((v) => v.id === id); if (!t || t.tuned || !this.has('tune')) return 'cannot'; if (!this.spend(this.tuneCost(t))) return 'cash'; t.tuned = true; this.count('tuned'); return null; }
  fairCost(p: Place): number { return Math.round((900 * p.tier * p.tier * (1 + this.s.stage * 0.08)) / 100) * 100; }
  /** Seconds until a place is ready for another fair of its own. */
  fairWait(place: number): number { const m = this.s.marks[`fair:${place}`]; return m === undefined ? 0 : Math.max(0, Math.ceil((m + 4500 - this.s.tick) / 10)); }
  /** Pays for a fair in a place that the player picks. */
  throwFair(place: number): Fail | null {
    const p = this.at(place); if (!this.has('fete') || p.tier < 1 || !this.net.station.has(place) || this.fairAt(place) || this.fairWait(place) > 0) return 'cannot'; if (!this.spend(this.fairCost(p))) return 'cash';
    this.s.marks[`fair:${place}`] = this.s.tick; const h: Happening = { id: 'fair', from: this.s.tick, to: this.s.tick + 900, place, told: true, on: true }; this.s.haps.push(h); this.count('fetes'); this.wantsReset(); this.events.push({ t: 'now', hap: h }); return null;
  }
  /** Sends a train to work on another line. */
  assign(id: number, line: number): void { const t = this.trains.find((v) => v.id === id), l = this.s.lines.find((v) => v.id === line); if (!t || !l) return; t.line = line; t.load = []; t.idx = 0; this.traffic.put(t, this.net.station.has(l.stops[0]) ? l.stops[0] : this.home(t)); }
  sellTrain(id: number): number { const t = this.trains.find((v) => v.id === id); if (!t) return 0; const back = t.engine === 'mossy' ? 0 : Math.round(this.trainCost(t.engine, t.cars) * this.refund); this.traffic.lift(t); this.traffic.trains.splice(this.trains.indexOf(t), 1); this.s.cash += back; return back; }
}
export const cellOf = (k: number): [number, number] => [keyX(k), keyY(k)];

