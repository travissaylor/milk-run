/** Computer players. They use the same commands as a person and pay the same prices. */
import { CARS, ENGINE, ENGINES, GOODS, kin, type Car } from '../../src/sim/goods.ts';
import { Game, GROWN, type Line, type Place, type Train, type UpId } from '../../src/sim/game.ts';
import { chooseIdea, chooseRegion, fundProject, growGoal, nextToGrow, projectOf, projectParts, projectReady, takeJob, tasksOf, doneTask } from '../../src/sim/journey.ts';
import { UPS } from '../../src/sim/stages.ts';
import { buyWare } from '../../src/sim/pedlar.ts';
import { LINE, STATION, type Seg } from '../../src/sim/net.ts';
import type { End, Plan } from '../../src/sim/plan.ts';

export type Kind = 'careless' | 'sensible' | 'expert' | 'repeater';
interface Flow { g: string; from: number; to: number; rate: number; worth: number }
const LOOK: Record<Kind, number> = { careless: 26, sensible: 9, expert: 4, repeater: 9 };

const ON = new Set((process.env.ON ?? '').split(',').filter(Boolean)), OFF = new Set((process.env.OFF ?? '').split(',').filter(Boolean));
export class Bot {
  private next = 0; private rnd: number; private tried = new Map<string, number>(); private seen = new Map<string, [number, number]>(); private lastFix = 0; private lastTrain = 0; log: string[] = []; loud = false;
  constructor(public g: Game, public kind: Kind, seed = 1) { this.rnd = seed * 7919 + 13; }
  /** Share of trains standing about, smoothed over a couple of minutes. */
  private jammed = 0;
  private get crowd(): number { return { careless: 0.62, sensible: 0.36, expert: 0.27, repeater: 9 }[this.kind]; }
  private r(): number { this.rnd = (this.rnd * 1103515245 + 12345) & 0x7fffffff; return this.rnd / 0x7fffffff; }
  private say(s: string): void { if (this.loud) this.log.push(`${(this.g.time / 60).toFixed(1)}m $${Math.round(this.g.s.cash)} ${s}`); }
  private sm(k: string): boolean { return this.kind === 'expert' && (ON.size ? ON.has(k) : !OFF.has(k)); }

  /** Call once a second of game time. */
  think(): void {
    const g = this.g; if (g.trains.length) this.jammed += (g.trains.filter((t) => t.wait > 1).length / g.trains.length - this.jammed) * 0.012; if (g.time < this.next) return; if (this.sm('watch')) this.watch(); this.next = g.time + LOOK[this.kind] * (0.7 + this.r() * 0.6);
    if (g.s.ideaCards.length) this.idea(); if (g.s.regionCards.length) { const i = Math.floor(this.r() * g.s.regionCards.length); this.say(`region ${g.s.regionCards[i].name}`); chooseRegion(g, i); }
    const p = projectOf(g), r = projectReady(g); if (p && r.goods && r.grow && g.s.cash >= p.cash) { this.say(`built ${p.name}`); fundProject(g); return; }
    // A person saves up when the big thing is nearly in reach.
    const saving = !!p && r.goods && r.grow && this.kind !== 'repeater' && g.s.cash > p.cash * 0.25;
    this.jobs(); if (this.kind === 'repeater') { this.repeat(); return; }
    if (this.kind === 'careless' && this.r() < 0.25) return;
    if (this.jammed > this.crowd && (this.fix() || this.relief() || this.thin())) return;
    const acts = saving ? [() => this.fix()] : [() => this.task(), () => this.pursue(), () => this.connect(), () => this.fix(), () => this.relief(), () => this.shift(), () => this.trains(), () => this.upgrade(), () => this.modern()];
    for (const a of acts) if (a()) { if (!this.sm('multi') || this.r() < 0.4) return; }
  }
  private idea(): void { const c = this.g.s.ideaCards, best = ['long', 'season', 'hands', 'deep', 'local', 'tea', 'express', 'pass', 'sand', 'store', 'ice', 'surveyor', 'platform', 'dividend', 'friends', 'short', 'winter', 'reuse']; chooseIdea(this.g, this.sm('ideas') ? [...c].sort((a, b) => best.indexOf(a) - best.indexOf(b))[0] : c[Math.floor(this.r() * c.length)]); }

  // ---- Reading the map ----

  private on(id: number): boolean { return this.g.net.station.has(id); }
  flows(): Flow[] {
    const g = this.g, out: Flow[] = [], big = projectOf(g), t = tasksOf(g).find((v) => !doneTask(g, v.id)), left = big ? projectParts(g, big).filter((v) => v.have < v.need).map((v) => v.good) : [];
    for (const p of g.s.places) for (const tr of g.trades(p)) {
      const rate = g.makeRate(p, tr.out, tr.rate) || tr.rate * 0.5; if (tr.from && !this.fed(p, tr.from) && this.kind !== 'careless') { /* it still counts, a little */ }
      for (const q of g.s.places) { if (q === p || !g.wants(q).has(tr.out)) continue; const need = g.needs(q)?.some(([n, a]) => n === tr.out && (q.got[n] ?? 0) < a), input = g.trades(q).some((v) => v.from?.includes(tr.out)); out.push({ g: tr.out, from: p.id, to: q.id, rate: rate * (tr.from && !this.fed(p, tr.from) ? 0.35 : 1), worth: g.price(tr.out, p.id, q.id, 0.85) * (need ? 1.7 : 1) * (input ? 1.7 : 1) * (big?.place === q.id && left.includes(tr.out) ? 2.6 : 1) * (t?.place === q.id ? 2 : 1) }); }
    }
    return out;
  }
  private fed(p: Place, from: string[]): boolean { return from.every((q) => (p.fill[q] ?? 0) > 2 || (this.g.s.count[`to:${p.id}:${q}`] ?? 0) > 20); }
  private covered(f: Flow): boolean { return this.g.s.lines.some((l) => l.stops.includes(f.from) && l.stops.includes(f.to)); }

  // ---- Building ----

  private look(id: number): { plan: Plan; from: number } | null {
    const g = this.g, sp = g.specOf(id), ends: { e: End; d: number }[] = [];
    for (const p of g.s.places) if (this.on(p.id) || (!g.net.station.size && p.id !== id)) ends.push({ e: { place: p.id }, d: Math.hypot(g.specOf(p.id).x - sp.x, g.specOf(p.id).y - sp.y) });
    for (const s of g.net.segs.values()) if (s.type === LINE) for (let i = 2; i < s.kinds.length - 1; i += 3) if (g.net.joinFits(s, i)) ends.push({ e: { seg: s.id, i }, d: Math.hypot(s.pts[i * 2] - sp.x, s.pts[i * 2 + 1] - sp.y) + 1.5 });
    ends.sort((a, b) => a.d - b.d); { const per = new Map<number, number>(); for (let i = 0; i < ends.length; i++) { const e = ends[i].e; if ('seg' in e) { const n = (per.get(e.seg) ?? 0) + 1; per.set(e.seg, n); if (n > 2) ends.splice(i--, 1); } } } let best: Plan | null = null, bs = 1e9;
    for (const c of ends.slice(0, this.sm('look') ? 7 : this.kind === 'careless' ? 2 : 4)) for (const st of this.kind === 'careless' ? (['cheap'] as const) : (['mine', 'gentle', 'cheap'] as const)) { const p = g.plan(c.e, { place: id }, st); if (typeof p === 'string') continue; const v = p.cost * (g.s.cash > p.cost * 4 ? 0.4 : 1) + p.len * 4 + p.steep * (this.sm('look') ? 500 : 160); if (v < bs) { bs = v; best = p; } }
    return best ? { plan: best, from: 0 } : null;
  }
  private reach(id: number): boolean {
    const g = this.g; if (this.on(id)) return true; const k = `r${id}:${g.net.version}`; if ((this.tried.get(k) ?? 0) > g.time) return false;
    const b = this.look(id); if (!b) { this.tried.set(k, g.time + 60); return false; } if (b.plan.cost > g.s.cash) { this.tried.set(k, g.time + 15); return false; }
    this.say(`track to ${g.specOf(id).name} $${b.plan.cost} len ${b.plan.len.toFixed(0)}`); return g.buildTrack(b.plan) === null;
  }
  private task(): boolean {
    const g = this.g, t = tasksOf(g).find((v) => !doneTask(g, v.id)); if (!t) return false;
    if (t.id === 'track') return this.reach(1) || this.reach(0);
    if (t.id === 'pass') return this.loop();
    if (t.place !== undefined && g.isOpen(t.place) && !this.on(t.place)) return this.reach(t.place);
    if (/^r\d+:join$/.test(t.id) && t.place !== undefined && !g.linked(2, t.place)) return this.reach(t.place);
    return false;
  }
  /** Everything the goals on the screen ask for, as goods to bring to places, with what is needed further up the chain. */
  private aims(): [string, number][] {
    const g = this.g, out: [string, number][] = [], crit = this.sm('crit') ? this.critical() : null, t = tasksOf(g).find((v) => !doneTask(g, v.id)), gr = growGoal(g), [h, n] = gr.of(g), big = projectOf(g), missing = (p: Place) => { for (const [q, a] of g.needs(p) ?? []) if ((p.got[q] ?? 0) < a) out.push([q, p.id]); };
    if (crit && big) { for (const v of projectParts(g, big)) if (v.have < v.need && crit.goods.includes(v.good)) out.push([v.good, big.place]); for (const p of crit.makers) if (p.tier < 2 || g.s.stage > 3 && p.tier < 3) missing(p); }
    if (t?.carry) { if (t.carry[1] >= 0) out.push(t.carry); else if (t.carry[0] === 'people' || t.carry[0] === 'mail') { const l = g.s.places.filter((p) => this.on(p.id) && p.tier >= (t.carry![0] === 'mail' ? 2 : 1)); if (l.length > 1) out.push([t.carry[0], l[0].id]); else for (const p of g.s.places.filter((v) => v.tier === 1).sort((a, b) => g.progress(b) - g.progress(a)).slice(0, 2)) missing(p); } else for (const p of g.s.places) if (g.wants(p).has(t.carry[0]) && this.on(p.id)) { out.push([t.carry[0], p.id]); break; } }
    if (t && !t.carry && t.place !== undefined && g.isOpen(t.place)) missing(g.at(t.place));
    if (h < n) { if (gr.place !== undefined && g.isOpen(gr.place)) missing(g.at(gr.place)); else for (const p of [...g.s.places].filter((q) => q.tier === 1).sort((a, b) => g.progress(b) - g.progress(a)).slice(0, 2)) missing(p); }
    if (!t) { const p = nextToGrow(g); if (p) missing(p); }
    if (this.sm('grow')) for (const p of this.worthGrowing()) missing(p);
    if (big) for (const v of projectParts(g, big)) if (v.have < v.need) out.push([v.good, big.place]);
    // What a maker lacks comes before what it makes.
    for (let i = 0; i < out.length && i < 14; i++) { const [q] = out[i]; for (const p of g.s.places) { const tr = g.trades(p).find((v) => v.out === q && v.from); if (tr) for (const f of tr.from!) if ((p.fill[f] ?? 0) < 3 && !out.some((o) => o[0] === f && o[1] === p.id)) out.push([f, p.id]); } }
    return out;
  }
  private pace = new Map<string, { have: number; at: number; rate: number }>();
  /** What the big project will be waiting for longest, and every place that has a hand in making it. */
  private critical(): { goods: string[]; makers: Place[] } {
    const g = this.g, big = projectOf(g), goods: string[] = [], makers: Place[] = []; if (!big) return { goods, makers };
    const late = projectParts(g, big).filter((v) => v.have < v.need).map((v) => { const k = `${big.id}:${v.good}`, q = this.pace.get(k) ?? { have: v.have, at: g.time, rate: 0 }; if (g.time - q.at > 60) { q.rate = q.rate * 0.5 + ((v.have - q.have) / (g.time - q.at)) * 30; q.have = v.have; q.at = g.time; } this.pace.set(k, q); return { g: v.good, eta: (v.need - v.have) / Math.max(0.4, q.rate) }; }).sort((a, b) => b.eta - a.eta).slice(0, 2);
    const add = (q: string, deep: number) => { if (deep > 3 || goods.includes(q)) return; goods.push(q); for (const p of g.s.places) for (const t of g.trades(p)) if (t.out === q) { if (!makers.includes(p)) makers.push(p); for (const f of t.from ?? []) add(f, deep + 1); } }; for (const v of late) add(v.g, 0); return { goods, makers };
  }
  /** The places whose next size would bring in the most for what it takes. Goods that a hungry maker is waiting for count for what is made of them. */
  private worthGrowing(): Place[] {
    const g = this.g, value = (q: string, deep = 0): number => { let v = GOODS[q].price; if (deep < 2) for (const p of g.s.places) for (const t of g.trades(p)) if (t.from?.includes(q) && (p.fill[q] ?? 0) < 6) v = Math.max(v, value(t.out, deep + 1) * 0.9); return v; };
    return g.s.places.filter((p) => p.tier < 3 && this.on(p.id)).map((p) => { const spare = (q: string) => (p.stock[q]?.n ?? 0) > g.stockCap(p) * 0.7, gain = g.trades(p).reduce((v, t) => v + (spare(t.out) || t.from && !this.fed(p, t.from) ? 0.1 : 1) * t.rate * (GROWN[p.tier + 1] - GROWN[p.tier]) * value(t.out), 0) + 60, cost = (g.needs(p) ?? []).reduce((v, [q, a]) => v + Math.max(0, a - (p.got[q] ?? 0)) * (q === 'people' ? 0.4 : 1), 20); return { p, v: gain / cost }; }).sort((a, b) => b.v - a.v).slice(0, 2).map((v) => v.p);
  }
  /** Lines that carry one kind of wagon, for goods that were too slow to come. */
  private sole = new Map<number, Car>();
  /** How much of a good a place is still waiting for. */
  private left(q: string, to: number): number {
    const g = this.g, big = projectOf(g), t = tasksOf(g).find((v) => !doneTask(g, v.id)), p = g.at(to); let n = Math.max(0, (g.needs(p)?.find((v) => v[0] === q)?.[1] ?? 0) - (p.got[q] ?? 0));
    if (big?.place === to) n = Math.max(n, (big.goods.find((v) => v[0] === q)?.[1] ?? 0) - (g.s.project.got[q] ?? 0)); if (t?.carry?.[0] === q) { const [h, a] = t.of(g); n = Math.max(n, a - h); } return n;
  }
  private pursue(): boolean {
    const g = this.g; for (const [q, to] of this.aims()) {
      const people = q === 'people' || q === 'mail', k = `a${q}:${to}`; if (!g.isOpen(to) || (this.tried.get(k) ?? 0) > g.time) continue; const car = GOODS[q].car;
      const from = g.s.places.filter((p) => p.id !== to && (people ? p.tier >= (q === 'mail' ? 2 : 1) : g.trades(p).some((t) => t.out === q))).sort((a, b) => g.far(a.id, to) - g.far(b.id, to)); if (!from.length) continue;
      const lines = g.s.lines.filter((l) => l.stops.includes(to) && from.some((p) => l.stops.includes(p.id)));
      if (lines.length) {
        // Is it coming fast enough? If not, and some is waiting, it gets a train that carries nothing else.
        const got = g.s.count[`to:${to}:${q}`] ?? 0, was = this.seen.get(k); if (!was) { this.seen.set(k, [got, g.time]); if (this.kind !== 'careless') { this.tried.set(k, g.time + 60); continue; } }
        const mins = was ? (g.time - was[1]) / 60 : 1; if (mins < 1) continue; this.seen.set(k, [got, g.time]); this.tried.set(k, g.time + (this.sm('push') ? 60 : 90));
        const left = this.left(q, to), want = Math.max(left / (this.sm('push') ? 5 : this.kind === 'careless' ? 20 : 8), people ? 0 : 0.6 * (g.trades(g.at(to)).find((t) => t.from?.includes(q))?.rate ?? 0)); if ((got - (was?.[0] ?? got)) / mins >= want) continue;
        const has = (p: Place) => (q === 'people' ? p.people : q === 'mail' ? p.mail * 2 : p.stock[q]?.n ?? 0), src = from.filter((p) => this.on(p.id) && g.linked(p.id, to)).sort((a, b) => has(b) - has(a))[0]; if (src && has(src) < 6) continue;
        if (src) {
          let l = lines.find((v) => this.sole.get(v.id) === car && v.stops.includes(src.id)); if (l && this.onLine(l).length >= (this.kind === 'careless' ? 1 : 3)) continue; if (this.fit([src.id, to], g.s.cash, car).cost > g.s.cash) continue;
          if (!l) { l = g.addLine([src.id, to])!; this.sole.set(l.id, car); } if (this.buy(l)) { this.say(`it only carries ${q} to ${g.specOf(to).name}`); return true; } continue;
        }
      }
      const f = from[0].id; if (!this.on(to) && !this.reach(to)) { this.tried.set(k, g.time + 20); continue; } if (!this.on(f) && !this.reach(f)) { this.tried.set(k, g.time + 20); continue; } if (!g.linked(f, to)) { this.tried.set(k, g.time + 60); continue; }
      const ext = g.s.lines.filter((l) => !l.round && !this.sole.has(l.id) && l.stops.length < 4 && (l.stops[0] === f || l.stops[l.stops.length - 1] === f || l.stops[0] === to || l.stops[l.stops.length - 1] === to) && l.stops.every((s) => g.far(s, to) < 34));
      if (ext.length && this.r() < 0.4) { const l = ext[0], add = l.stops.includes(f) ? to : f; g.setStops(l.id, l.stops[0] === f || l.stops[0] === to ? [add, ...l.stops] : [...l.stops, add], false); this.say(`line ${l.id} extended for ${q}`); this.refit(l); return true; }
      if (g.s.lines.length > (this.sm('prune') ? 24 : 28)) this.prune(); if (this.fit([f, to]).cost > g.s.cash) { this.tried.set(k, g.time + 15); continue; } const l = g.addLine([f, to])!; this.say(`line ${g.specOf(f).name} to ${g.specOf(to).name} for ${q} (goal)`); this.buy(l); return true;
    }
    return false;
  }
  private connect(): boolean {
    const g = this.g, list = this.flows().filter((f) => !this.covered(f)); if (!list.length) return false;
    const have = new Set(g.s.lines.flatMap((l) => l.stops)), score = (f: Flow) => f.worth * Math.min(f.rate, 14) * (this.on(f.from) ? 1 : 0.7) * (this.on(f.to) ? 1 : 0.7) * (have.has(f.from) ? 0.7 : 1.4) * (this.kind === 'careless' ? 0.5 + this.r() : 1);
    list.sort((a, b) => score(b) - score(a));
    for (const f of list.slice(0, 3)) {
      const k = `c${f.from}:${f.to}`; if ((this.tried.get(k) ?? 0) > g.time) continue;
      const served = g.s.lines.some((l) => l.stops.includes(f.from) && this.lineFor(l).some((q) => q.from === f.from && q.g === f.g)), needed = f.worth > g.price(f.g, f.from, f.to, 0.85) * 1.5; if (served && !needed && this.r() < 0.7) { this.tried.set(k, g.time + 90); continue; }
      if (!this.on(f.from) && !this.reach(f.from)) continue; if (!this.on(f.to) && !this.reach(f.to)) continue; if (!g.linked(f.from, f.to)) { this.tried.set(k, g.time + 60); continue; }
      const cost = this.fit([f.from, f.to]).cost; if (g.s.cash < cost) return false;
      // Joining an existing line saves a train when it already goes to one end.
      const near = g.s.lines.filter((l) => !this.sole.has(l.id) && l.stops.length < (this.sm('near') ? 5 : 4) && !l.round && (l.stops[0] === f.from || l.stops[0] === f.to || l.stops[l.stops.length - 1] === f.from || l.stops[l.stops.length - 1] === f.to));
      if (near.length && this.r() < (this.kind === 'careless' ? 0.2 : 0.45)) { const l = near[0], add = l.stops.includes(f.from) ? f.to : f.from, st = l.stops[0] === f.from || l.stops[0] === f.to ? [add, ...l.stops] : [...l.stops, add]; g.setStops(l.id, st, false); this.say(`line ${l.id} now ${st.map((v) => g.specOf(v).name)}`); this.refit(l); return true; }
      if (g.s.lines.length >= 26 || this.packed()) return false;
      const l = g.addLine([f.from, f.to])!; this.say(`line ${g.specOf(f.from).name} to ${g.specOf(f.to).name} for ${f.g}`); this.buy(l); return true;
    }
    return false;
  }
  /** What a line could carry, by flow. */
  private lineFor(l: Line): Flow[] { return this.flows().filter((f) => l.stops.includes(f.from) && l.stops.includes(f.to)); }
  /** Picks an engine and wagons for a set of stops. */
  private fit(stops: number[], purse = this.g.s.cash, only?: Car): { engine: string; cars: Car[]; cost: number } {
    const g = this.g, vol: Partial<Record<Car, number>> = {}, all = this.flows().filter((f) => stops.includes(f.from) && stops.includes(f.to)), seen = new Set<string>();
    for (const f of all) { const k = `${f.from}:${f.g}`; if (seen.has(k)) continue; seen.add(k); const c = GOODS[f.g].car; vol[c] = (vol[c] ?? 0) + (f.rate * Math.min(2.2, f.worth / 12)) / CARS[c].holds; }
    const busy = stops.filter((s) => g.at(s).tier > 0); if (only) { for (const c in vol) delete vol[c as Car]; vol[only] = 99; } else if (busy.length > 1 && g.has('coach')) vol.coach = busy.length * 0.8; if (!only && g.has('mail') && stops.filter((s) => g.at(s).tier > 1).length > 1) vol.mail = 0.5;
    const steep = this.climbOf(stops), weight = (c: Car) => (c === 'big' ? 15 : c === 'open' ? 9 : c === 'coach' || c === 'sleeper' ? 3.5 : 4.8), far = Math.max(...stops.map((s) => g.far(stops[0], s))), list: { engine: string; cars: Car[]; cost: number; v: number }[] = [];
    for (const e of ENGINES) {
      if (!this.sold(e.id) || e.id === 'mossy') continue; const cars: Car[] = [], left = { ...vol }, max = Math.min(e.cars, this.kind === 'careless' ? 3 : e.cars);
      while (cars.length < max) { const c = (Object.keys(left) as Car[]).filter((k) => left[k]! > 0.02).sort((a, b) => left[b]! - left[a]!)[0]; if (!c) break; cars.push(c); left[c] = left[c]! * (only ? 1 : c === 'coach' || c === 'mail' ? 0.3 : 0.6); }
      if (!only && g.has('diner') && cars.filter((c) => c === 'coach').length > 1 && cars.length === max) cars[cars.lastIndexOf('coach')] = 'diner';
      if (g.has('sleeper') && far >= 30 && this.kind !== 'careless') { const i = cars.lastIndexOf('coach'); if (i >= 0 && purse > 6000) cars[i] = 'sleeper'; }
      if (g.has('big') && this.kind !== 'careless') for (let i = 0; i < cars.length; i++) if (cars[i] === 'open') { cars[i] = 'big'; if (cars.reduce((v, c) => v + weight(c), 0) / e.pull > (this.sm('heavy') ? 1.05 : 0.95)) cars[i] = 'open'; }
      if (!cars.length && !e.own) continue; const w = cars.reduce((v, c) => v + weight(c), 0), load = w / e.pull; if (load > 1.35) while (cars.length > 1 && cars.reduce((v, c) => v + weight(c), 0) / e.pull > 1.25) cars.pop();
      const cost = g.trainCost(e.id, cars), w2 = cars.reduce((v, c) => v + weight(c), 0) / e.pull, speed = (e.top * (1 - 0.32 * Math.min(1.3, w2))) / (1 + steep * e.climb * (0.35 + Math.min(1.4, w2))); if (cost > purse) continue;
      list.push({ engine: e.id, cars, cost, v: this.kind === 'careless' ? this.r() : (cars.reduce((n, c) => n + (c === 'big' ? 1.6 : 1), 0) + (e.own ? 1 : 0) + 0.4) * speed - (cost / Math.max(400, purse)) * (this.sm('dear') ? 0.5 : 1) - e.keep * 0.03 });
    }
    list.sort((a, b) => b.v - a.v); return list[0] ?? { engine: 'dot', cars: ['van'], cost: 1e9 };
  }
  sold(id: string): boolean { const e = ENGINE[id]; return e.opens === 0 || this.g.has(id); }
  private climbOf(stops: number[]): number { const g = this.g; let up = 0, len = 1; for (let i = 1; i < stops.length; i++) { const r = g.traffic.route(stops[i - 1], stops[i], false); if (!r) continue; for (const st of r) { const s = g.net.segs.get(st.seg)!; len += s.len; for (let k = 1; k < s.hs.length; k++) up += Math.abs(s.hs[k] - s.hs[k - 1]); } } return up / len / 2; }
  /** When too many trains stand still, the worst one goes, and the money goes into the track. */
  private thin(): boolean {
    const g = this.g; if (this.jammed < this.crowd * 1.25 || g.time - this.lastSale < 40 || g.trains.length < 6) return false; const multi = g.trains.filter((t) => this.lineOfLen(t) > 1); if (!multi.length) return false;
    const t = [...multi].sort((a, b) => a.full - b.full)[0]; this.lastSale = g.time; this.say(`sold a ${t.engine} from line ${t.line}, too much waiting`); g.sellTrain(t.id); return true;
  }
  /** A line with more trains than goods lends one to a line where goods are piling up, or sells it. */
  private shift(): boolean {
    const g = this.g; if (this.kind === 'careless' || g.time - this.lastShift < (this.sm('shift') ? 20 : 60)) return false; this.lastShift = g.time;
    const loose = this.loose(); if (!loose) return false;
    const to = g.s.lines.map((l) => ({ l, w: this.waiting(l), f: this.full(l) })).filter((v) => v.l.id !== loose.line && v.w > 0.5 && v.f > 0.55 && this.onLine(v.l).length < 5 && this.jam(v.l) < 0.35).sort((a, b) => b.w - a.w)[0];
    if (to) { const f = this.fit(to.l.stops, g.s.cash * 0.5 + g.trainCost(loose.engine, loose.cars) * 0.7, this.sole.get(to.l.id)); if (f.cost < 1e8) { g.swap(loose.id, f.engine, f.cars); g.assign(loose.id, to.l.id); this.say(`moved a ${loose.engine} to line ${to.l.id}`); return true; } }
    this.say(`sold a ${loose.engine} from line ${loose.line}, runs ${(loose.full * 100).toFixed(0)}% full`); g.sellTrain(loose.id); return true;
  }
  /** Too many lines to look after: the one that earns least goes, and its trains are sold. */
  private prune(): void {
    const g = this.g, aims = this.aims(), use = (l: Line) => aims.some(([q, to]) => l.stops.includes(to) && l.stops.some((s) => s !== to && g.trades(g.at(s)).some((t) => t.out === q))), l = g.s.lines.filter((v) => !use(v)).sort((a, b) => a.earned.reduce((x, y) => x + y, 0) - b.earned.reduce((x, y) => x + y, 0))[0]; if (!l) return;
    for (const t of this.onLine(l)) g.sellTrain(t.id); g.removeLine(l.id); this.say(`closed line ${l.stops.map((s) => g.specOf(s).name)}`);
  }
  private lastShift = 0;
  private full(l: Line): number { const t = this.onLine(l); return t.length ? t.reduce((v, q) => v + q.full, 0) / t.length : 1; }
  /** The train that is needed least: one of several on a line where they leave half empty. */
  private loose(): Train | null { const g = this.g, l = g.s.lines.filter((v) => this.onLine(v).length > 1 && this.full(v) < (this.sm('loose') ? 0.45 : 0.32)).sort((a, b) => this.full(a) - this.full(b))[0]; return l ? this.onLine(l).filter((t) => t.trips > 6).sort((a, b) => a.full - b.full)[0] ?? null : null; }
  private lastSale = 0; private lineOfLen(t: Train): number { return g_count(this.g, t.line); }
  /** What each train has brought in a minute lately. */
  private yield = new Map<number, { e: number; at: number; r: number }>();
  private watch(): void { const g = this.g; for (const t of g.trains) { const q = this.yield.get(t.id); if (!q) this.yield.set(t.id, { e: t.earned, at: g.time, r: -1 }); else if (g.time - q.at > 150) { const r = ((t.earned - q.e) / (g.time - q.at)) * 60; q.r = q.r < 0 ? r : (q.r + r) / 2; q.e = t.earned; q.at = g.time; } } }
  /** How many goods and passengers a place takes in a minute. */
  private sales = new Map<number, { n: number; at: number; r: number }>();
  private trade(p: Place): number { const g = this.g, q = this.sales.get(p.id); if (!q) { this.sales.set(p.id, { n: p.sold, at: g.time, r: 0 }); return 0; } if (g.time - q.at > 120) { const r = ((p.sold - q.n) / (g.time - q.at)) * 60; q.r = q.r ? (q.r + r) / 2 : r; q.n = p.sold; q.at = g.time; } return q.r; }
  private room(): number { const g = this.g; return g.s.places.reduce((v, p) => v + (this.on(p.id) ? 1 + (p.ups.platform ?? 0) : 0), 5) - g.trains.length; }
  /** When the platforms are taken, a new line gets the train that earns least instead of one more. */
  private idle(): Train | null {
    const g = this.g, known = g.trains.filter((t) => (this.yield.get(t.id)?.r ?? -1) >= 0 && this.sole.get(t.line) === undefined); if (known.length < 6) return null; const r = (t: Train) => this.yield.get(t.id)!.r / (4 + t.cars.length), mean = known.reduce((v, t) => v + r(t), 0) / known.length, t = known.sort((a, b) => r(a) - r(b))[0]; return r(t) < mean * 0.6 ? t : null;
  }
  private packed(): boolean { return this.sm('room') && this.room() < 1 && !this.idle(); }
  private buy(l: Line): boolean { if (this.jammed > this.crowd && this.onLine(l).length) return false; return this.buyNow(l); }
  private buyNow(l: Line): boolean { const g = this.g;
    if (this.sm('room') && this.room() < 1) {
      const t = this.idle(), old = t && g.lineOf(t), f = t && this.fit(l.stops, g.s.cash * 0.6 + g.trainCost(t.engine, t.cars) * 0.7, this.sole.get(l.id));
      if (t && f && f.cost < 1e8 && g.swapCost(t, f.engine, f.cars) <= g.s.cash && !g.swap(t.id, f.engine, f.cars)) { g.assign(t.id, l.id); this.yield.delete(t.id); if (old && old.id !== l.id && !this.onLine(old).length) g.removeLine(old.id); this.lastTrain = g.time; this.say(`moved a ${t.engine} to line ${l.id}`); return true; }
    }
    const f = this.fit(l.stops, g.s.cash, this.sole.get(l.id)); if (f.cost > g.s.cash) return false; const t = g.buyTrain(f.engine, f.cars, l.id); if (typeof t === 'string') return false; this.lastTrain = g.time; this.say(`train ${f.engine} [${f.cars}] on line ${l.id}`); return true; }
  private refit(l: Line): void { const g = this.g; for (const t of g.trains) if (t.line === l.id) { const f = this.fit(l.stops, g.s.cash + g.trainCost(t.engine, t.cars) * 0.7, this.sole.get(l.id)); if (f.cost < 1e8 && JSON.stringify(f.cars) !== JSON.stringify(t.cars)) g.swap(t.id, f.engine === t.engine || this.r() < 0.5 ? f.engine : t.engine, f.cars.slice(0, ENGINE[t.engine].cars)); } }
  private onLine(l: Line): Train[] { return this.g.trains.filter((t) => t.line === l.id); }
  private waiting(l: Line): number { const g = this.g; let n = 0, cap = 0; const seen = new Set<string>(); for (const f of this.lineFor(l)) { const k = `${f.from}${f.g}`; if (seen.has(k)) continue; seen.add(k); n += g.at(f.from).stock[f.g]?.n ?? 0; cap += g.stockCap(g.at(f.from)); } for (const s of l.stops) if (g.at(s).tier > 0) { n += g.at(s).people * 0.5; cap += 14; } return cap ? n / cap : 0; }
  private jam(l: Line): number { const n = this.onLine(l).length; return n ? l.waited / 66 / n : 0; }

  // ---- Running it ----

  private trains(): boolean {
    const g = this.g; if (this.packed()) return false; for (const l of [...g.s.lines]) if (!this.onLine(l).length) { if (this.buy(l)) return true; }
    if (g.time - this.lastTrain < (this.sm('trains') ? 8 : 20)) return false; const reserve = 60 + g.s.stage * 80;
    const list = g.s.lines.map((l) => ({ l, w: this.waiting(l), j: this.jam(l), n: this.onLine(l).length })).filter((v) => v.w > (this.kind === 'careless' ? 0.45 : 0.55) && (this.kind === 'careless' || this.full(v.l) > 0.6) && v.n < 5 && (this.kind === 'careless' || v.j < 0.3)).sort((a, b) => b.w - b.j - (a.w - a.j));
    for (const v of list.slice(0, 2)) { const f = this.fit(v.l.stops, g.s.cash - reserve); if (f.cost < g.s.cash - reserve) return this.buy(v.l); } return false;
  }
  private loop(): boolean {
    const g = this.g; let best: Seg | null = null, b = -1; for (const s of g.net.segs.values()) { if (s.type !== LINE || s.double) continue; const h = (g.traffic.hot.track.get(s.id) ?? 0) + s.len * 0.01; if (h > b && g.net.loopSpot(s, Math.floor(s.kinds.length / 2)) >= 0) { b = h; best = s; } }
    return !!best && g.addLoop(best.id, Math.floor(best.kinds.length / 2)) === null;
  }
  /** Looks at where trains wait and does something about it. */
  private fix(): boolean {
    const g = this.g; if (g.time - this.lastFix < (this.sm('fix') ? 12 : 30) || (this.kind === 'careless' && this.r() < 0.6)) return false; const h = g.traffic.hot, hots: { v: number; do: () => boolean }[] = [];
    for (const [id, v] of h.track) { const s = g.net.segs.get(id); if (!s || s.type !== LINE || s.double) continue; hots.push({ v, do: () => (g.has('double') && (s.len < 9 || g.s.cash > g.doubleCost(s) * 3) && g.double(id) === null ? (this.say(`doubled a track, wait ${v.toFixed(0)}`), true) : g.addLoop(id, Math.floor(s.kinds.length / 2)) === null ? (this.say(`passing place, wait ${v.toFixed(0)}`), true) : false) }); }
    for (const [id, v] of h.platform) hots.push({ v, do: () => (this.up(id, 'platform') || this.up(id, 'box') || this.up(id, 'crane') || this.up(id, 'table')) });
    for (const [id, v] of h.node) { const n = g.net.nodes.get(id); if (n && n.place >= 0) hots.push({ v: v * 0.8, do: () => this.up(n.place, 'box') || this.up(n.place, 'crane') || this.up(n.place, 'table') || this.up(n.place, 'platform') }); }
    hots.sort((a, b) => b.v - a.v); for (const q of hots.slice(0, this.sm('fix') ? 5 : 3)) if (q.v > (this.sm('fix') ? 6 : 14) && q.do()) { this.lastFix = g.time; return true; }
    if (g.has('rails')) for (const [id] of [...h.track].sort((a, b) => b[1] - a[1]).slice(0, 6)) { const s = g.net.segs.get(id); if (s && !s.fast && s.type === LINE && g.fastCost(s) < g.s.cash * 0.08 && g.setFast(id) === null) { this.lastFix = g.time; this.say('heavy rail'); return true; } }
    // Snow is a reason for a plough.
    if (g.has('plough') && [...g.net.segs.values()].some((s) => s.snow > 0.3)) for (const l of g.s.lines) { const t = this.onLine(l); if (t.length && !t.some((q) => q.plough) && l.stops.some((a, i) => i && g.traffic.route(l.stops[i - 1], a, false)?.some((st) => g.net.segs.get(st.seg)!.snow > 0.3)) && g.setPlough(t[0].id) === null) { this.say('plough'); return true; } }
    if (g.has('stone') && g.s.cash > 3000) for (const s of g.net.segs.values()) if (!s.stone && s.kinds.includes(1) && g.floods(s) && g.stoneCost(s) < g.s.cash * 0.12 && g.setStone(s.id) === null) { this.say('stone bridge'); return true; }
    return false;
  }
  private lastRelief = 0;
  /** A track of its own for the pair of stops that suffers most from sharing. */
  private relief(): boolean {
    const g = this.g; if (this.kind === 'careless' || g.time - this.lastRelief < (this.sm('relief') ? 25 : 70)) return false; const list: { a: number; b: number; v: number; old: number }[] = [];
    for (const l of g.s.lines) {
      const n = this.onLine(l).length; if (!n) continue;
      for (let i = 1; i < l.stops.length; i++) {
        const a = l.stops[i - 1], b = l.stops[i]; if ((this.tried.get(`b${a}:${b}`) ?? 0) > g.time) continue; const r = g.traffic.route(a, b, false); if (!r) continue;
        let len = 0, mid = -2; for (const st of r) { const s = g.net.segs.get(st.seg)!; len += s.len; if (s.type === STATION) mid++; } const old = len + Math.max(0, mid) * 6;
        if (old > g.far(a, b) * 1.3 + 2) list.push({ a, b, old, v: n * (0.1 + this.jam(l)) * (old - g.far(a, b)) });
      }
    }
    list.sort((a, b) => b.v - a.v); this.lastRelief = g.time;
    for (const c of list.slice(0, this.sm('relief') ? 4 : 2)) {
      let best: Plan | null = null, bv = 1e9; for (const st of ['mine', 'gentle'] as const) { const p = g.plan({ place: c.a }, { place: c.b }, st); if (typeof p === 'string' || p.len + p.steep * 8 > c.old * 0.85 || p.cost > g.s.cash * (this.sm('relief') ? 0.5 : 0.35)) continue; const v = p.len + p.steep * 8 + p.cost / 200; if (v < bv) { bv = v; best = p; } }
      this.tried.set(`b${c.a}:${c.b}`, g.time + (best ? 400 : 120)); if (best && g.buildTrack(best) === null) { this.say(`direct track ${g.specOf(c.a).name} to ${g.specOf(c.b).name} $${best.cost} len ${best.len.toFixed(0)} was ${c.old.toFixed(0)}`); return true; }
    }
    return false;
  }
  private up(place: number, id: UpId): boolean { const g = this.g, p = g.at(place); if (!this.on(place) || !g.has(UPS[id].needs) || (p.ups[id] ?? 0) >= g.upMax(p, id) || g.upCost(p, id) > g.s.cash * 0.6) return false; if (g.buyUp(place, id)) return false; this.say(`${id} at ${g.specOf(place).name}`); return true; }
  private upgrade(): boolean {
    const g = this.g; if (this.sm('crit')) for (const p of this.critical().makers) if (this.up(p.id, 'works')) return true;
    if (this.r() < (this.kind === 'careless' ? 0.85 : 0.45)) return false; const visits = new Map<number, number>(); for (const l of g.s.lines) for (const s of l.stops) visits.set(s, (visits.get(s) ?? 0) + this.onLine(l).length); const busy = [...visits].sort((a, b) => b[1] - a[1]);
    for (const [id, n] of busy) { const p = g.at(id); if (n >= 3 && (this.up(id, 'crane') || this.up(id, 'box'))) return true; if (n >= 4 && this.up(id, 'platform')) return true; if (g.twistAt(id, 'thirst') && this.up(id, 'well')) return true; const pays = (u: UpId, part: number) => !this.sm('pays') || this.trade(p) * part * 12 > g.upCost(p, u); if (p.tier >= 2 && (this.up(id, 'garden') || this.up(id, 'post') || pays('inn', 3) && this.up(id, 'inn') || pays('arcade', 2.5) && this.up(id, 'arcade') || pays('hotel', 1.5) && this.up(id, 'hotel'))) return true; if (g.trades(p).length && this.up(id, 'works')) return true; if (g.trades(p).some((t) => GOODS[t.out].life) && this.up(id, 'cool')) return true; if (n >= 3 && this.up(id, 'table')) return true; }
    if (g.has('fete') && this.kind !== 'careless') for (const [id, n] of busy.slice(0, 4)) { const p = g.at(id); if (n >= 4 && p.tier >= 2 && !g.fairAt(id) && !g.fairWait(id) && g.fairCost(p) < g.s.cash * (this.sm('fete') ? 0.1 : 0.04) && g.throwFair(id) === null) { this.say(`a fair at ${g.specOf(id).name}`); return true; } }
    return false;
  }
  /** Replaces the train that is most out of date. */
  private modern(): boolean {
    const g = this.g; if (g.has('tune') && this.kind !== 'careless') { const t = [...g.trains].filter((v) => !v.tuned && v.trips > 8 && v.full > 0.5).sort((a, b) => b.earned / b.trips - a.earned / a.trips)[0]; if (t && g.tuneCost(t) < g.s.cash * (this.sm('tune') ? 0.12 : 0.04) && g.tune(t.id) === null) { this.say(`overhauled a ${t.engine}`); return true; } }
    if (this.r() < 0.5) return false; const list = [...g.trains].sort((a, b) => ENGINE[a.engine].cost - ENGINE[b.engine].cost); for (const t of list.slice(0, 4)) { const l = g.lineOf(t); if (!l) continue; const f = this.fit(l.stops, g.s.cash * 0.7, this.sole.get(l.id)); if (f.cost > 1e8 || ENGINE[f.engine].cost < ENGINE[t.engine].cost * 1.4) continue; if (g.swapCost(t, f.engine, f.cars) < g.s.cash * 0.6 && g.swap(t.id, f.engine, f.cars) === null) { this.say(`${t.engine} replaced by ${f.engine} [${f.cars}]`); return true; } }
    return false;
  }
  private jobs(): void {
    const g = this.g; if (g.s.cart && g.s.cart.price < g.s.cash * (this.kind === 'careless' ? 0.5 : this.sm('x') ? 0.05 : 0.15)) { const id = g.s.cart.id; if (!buyWare(g)) this.say(`bought ${id}`); } for (const j of [...g.s.offers]) { const can = j.kind === 'move' ? g.linked(j.from, j.to) && g.s.lines.some((l) => l.stops.includes(j.from) && l.stops.includes(j.to)) : j.kind === 'people' || j.kind === 'mail' ? g.s.lines.some((l) => l.stops.includes(j.to) && this.onLine(l).some((t) => t.cars.some((c) => kin(c) === (j.kind === 'mail' ? 'mail' : 'coach')))) : g.s.lines.some((l) => l.stops.includes(j.to) && l.stops.some((s) => g.trades(g.at(s)).some((t) => t.out === j.g))); if (this.kind === 'careless' ? this.r() < 0.3 : can) { if (takeJob(g, j.id)) this.say(`job ${j.g} to ${j.to}`); } }
  }
  /** The player who always answers with one more train on the same track. */
  private repeat(): void {
    const g = this.g; if (!g.s.lines.length) { this.task(); this.connect(); return; }
    const best = g.trains.length ? [...g.trains].sort((a, b) => b.earned / (b.trips + 3) - a.earned / (a.trips + 3))[0] : null; if (!best) return; const c = g.trainCost(best.engine, best.cars); if (g.s.cash > c * 1.2) { g.buyTrain(best.engine, best.cars, best.line); this.say('one more train'); }
  }
}

const g_count = (g: Game, line: number): number => g.trains.filter((t) => t.line === line).length;
export interface Report { kind: Kind; seed: number; hours: number; stageAt: Record<number, number>; rows: { t: number; stage: number; cash: number; income: number; trains: number; lines: number; towns: number[]; wait: number }[]; gap: number; gapAt: number; news: [number, string][]; feats: number; loans: number; jobs: number; game: Game; bot: Bot }
/** Plays for a number of hours of game time. */
export function play(kind: Kind, seed: number, hours: number, opts: { from?: Game; loud?: boolean; stop?: (g: Game) => boolean; every?: number; check?: (g: Game) => void } = {}): Report {
  const g = opts.from ?? new Game(seed), bot = new Bot(g, kind, seed); bot.loud = !!opts.loud; const rows: Report['rows'] = [], end = g.s.tick + hours * 36000, stageAt: Record<number, number> = { [g.s.stage]: g.time / 60 }; let idle = 0, seen = 0;
  while (g.s.tick < end) {
    g.step(); if (g.s.tick % 10 === 0) { bot.think(); g.events.length = 0; stageAt[g.s.stage] ??= g.time / 60; seen += g.trains.length; idle += g.trains.filter((t) => t.wait > 1).length; }
    if (g.s.tick % ((opts.every ?? 10) * 600) === 0) { opts.check?.(g); rows.push({ t: g.time / 60, stage: g.s.stage, cash: Math.round(g.s.cash), income: Math.round(g.s.income.slice(-5).reduce((a, b) => a + b, 0) / Math.max(1, Math.min(5, g.s.income.length))), trains: g.trains.length, lines: g.s.lines.length, towns: [0, 1, 2, 3].map((t) => g.s.places.filter((p) => p.tier === t).length), wait: seen ? idle / seen : 0 }); idle = seen = 0; }
    if (opts.stop?.(g)) break;
  }
  let gap = 0, gapAt = 0, last = 0; for (const [t] of [...g.s.news, [g.s.tick, '']] as [number, string][]) { if (t - last > gap) { gap = t - last; gapAt = last; } last = t; }
  return { kind, seed, hours: g.time / 3600, stageAt, rows, gap: gap / 600, gapAt: gapAt / 600, news: g.s.news, feats: Object.keys(g.s.feats).length, loans: g.s.count.loan ?? 0, jobs: g.s.count.jobs ?? 0, game: g, bot };
}
