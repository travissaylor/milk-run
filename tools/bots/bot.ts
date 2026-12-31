/** Computer players. They use the same commands as a person and pay the same prices. */
import { CARS, ENGINE, ENGINES, GOODS, type Car } from '../../src/sim/goods.ts';
import { Game, type Line, type Place, type Train, type UpId } from '../../src/sim/game.ts';
import { chooseIdea, chooseRegion, fundProject, projectOf, projectParts, projectReady, takeJob, tasksOf, doneTask } from '../../src/sim/journey.ts';
import { UPS } from '../../src/sim/stages.ts';
import { LINE, type Seg } from '../../src/sim/net.ts';
import type { End, Plan } from '../../src/sim/plan.ts';

export type Kind = 'careless' | 'sensible' | 'expert' | 'repeater';
interface Flow { g: string; from: number; to: number; rate: number; worth: number }
const LOOK: Record<Kind, number> = { careless: 26, sensible: 9, expert: 4, repeater: 9 };

export class Bot {
  private next = 0; private rnd: number; private tried = new Map<string, number>(); private lastFix = 0; private lastTrain = 0; log: string[] = []; loud = false;
  constructor(public g: Game, public kind: Kind, seed = 1) { this.rnd = seed * 7919 + 13; }
  private r(): number { this.rnd = (this.rnd * 1103515245 + 12345) & 0x7fffffff; return this.rnd / 0x7fffffff; }
  private say(s: string): void { if (this.loud) this.log.push(`${(this.g.time / 60).toFixed(1)}m $${Math.round(this.g.s.cash)} ${s}`); }
  private get smart(): boolean { return this.kind === 'expert'; }

  /** Call once a second of game time. */
  think(): void {
    const g = this.g; if (g.time < this.next) return; this.next = g.time + LOOK[this.kind] * (0.7 + this.r() * 0.6);
    if (g.s.ideaCards.length) this.idea(); if (g.s.regionCards.length) { const i = Math.floor(this.r() * g.s.regionCards.length); this.say(`region ${g.s.regionCards[i].name}`); chooseRegion(g, i); }
    const p = projectOf(g), r = projectReady(g); if (p && r.goods && r.grow && g.s.cash >= p.cash) { this.say(`built ${p.name}`); fundProject(g); return; }
    // A person saves up when the big thing is nearly in reach.
    const saving = !!p && r.goods && r.grow && this.kind !== 'repeater' && g.s.cash > p.cash * 0.25;
    this.jobs(); if (this.kind === 'repeater') { this.repeat(); return; }
    if (this.kind === 'careless' && this.r() < 0.25) return;
    const acts = saving ? [() => this.fix()] : [() => this.task(), () => this.connect(), () => this.fix(), () => this.trains(), () => this.upgrade(), () => this.modern()];
    for (const a of acts) if (a()) { if (!this.smart || this.r() < 0.4) return; }
  }
  private idea(): void { const c = this.g.s.ideaCards, best = ['hands', 'long', 'sand', 'dividend', 'deep', 'surveyor', 'local', 'pass', 'ice', 'tea', 'express', 'season', 'store', 'friends', 'platform', 'short', 'reuse', 'winter']; chooseIdea(this.g, this.smart ? [...c].sort((a, b) => best.indexOf(a) - best.indexOf(b))[0] : c[Math.floor(this.r() * c.length)]); }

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
    for (const s of g.net.segs.values()) if (s.type === LINE && !s.double) for (let i = 2; i < s.kinds.length - 1; i += 3) if (g.net.joinFits(s, i)) ends.push({ e: { seg: s.id, i }, d: Math.hypot(s.pts[i * 2] - sp.x, s.pts[i * 2 + 1] - sp.y) + 1.5 });
    ends.sort((a, b) => a.d - b.d); let best: Plan | null = null, bs = 1e9;
    for (const c of ends.slice(0, this.smart ? 7 : this.kind === 'careless' ? 2 : 4)) for (const st of this.kind === 'careless' ? (['cheap'] as const) : (['mine', 'gentle', 'cheap'] as const)) { const p = g.plan(c.e, { place: id }, st); if (typeof p === 'string') continue; const v = p.cost * (g.s.cash > p.cost * 4 ? 0.4 : 1) + p.len * 4 + p.steep * (this.smart ? 500 : 160); if (v < bs) { bs = v; best = p; } }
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
      const near = g.s.lines.filter((l) => l.stops.length < (this.smart ? 5 : 4) && !l.round && (l.stops[0] === f.from || l.stops[0] === f.to || l.stops[l.stops.length - 1] === f.from || l.stops[l.stops.length - 1] === f.to));
      if (near.length && this.r() < (this.kind === 'careless' ? 0.2 : 0.45)) { const l = near[0], add = l.stops.includes(f.from) ? f.to : f.from, st = l.stops[0] === f.from || l.stops[0] === f.to ? [add, ...l.stops] : [...l.stops, add]; g.setStops(l.id, st, false); this.say(`line ${l.id} now ${st.map((v) => g.specOf(v).name)}`); this.refit(l); return true; }
      if (g.s.lines.length >= 26) return false;
      const l = g.addLine([f.from, f.to])!; this.say(`line ${g.specOf(f.from).name} to ${g.specOf(f.to).name} for ${f.g}`); this.buy(l); return true;
    }
    return false;
  }
  /** What a line could carry, by flow. */
  private lineFor(l: Line): Flow[] { return this.flows().filter((f) => l.stops.includes(f.from) && l.stops.includes(f.to)); }
  /** Picks an engine and wagons for a set of stops. */
  private fit(stops: number[], purse = this.g.s.cash): { engine: string; cars: Car[]; cost: number } {
    const g = this.g, vol: Partial<Record<Car, number>> = {}, all = this.flows().filter((f) => stops.includes(f.from) && stops.includes(f.to)), seen = new Set<string>();
    for (const f of all) { const k = `${f.from}:${f.g}`; if (seen.has(k)) continue; seen.add(k); const c = GOODS[f.g].car; vol[c] = (vol[c] ?? 0) + (f.rate * Math.min(2.2, f.worth / 12)) / CARS[c].holds; }
    const busy = stops.filter((s) => g.at(s).tier > 0); if (busy.length > 1 && g.has('coach')) vol.coach = busy.length * 0.8; if (g.has('mail') && stops.filter((s) => g.at(s).tier > 1).length > 1) vol.mail = 0.5;
    const steep = this.climbOf(stops), weight = (c: Car) => (c === 'open' ? 9 : c === 'coach' ? 3.5 : 4.8), list: { engine: string; cars: Car[]; cost: number; v: number }[] = [];
    for (const e of ENGINES) {
      if (!this.sold(e.id) || e.id === 'mossy') continue; const cars: Car[] = [], left = { ...vol }, max = Math.min(e.cars, this.kind === 'careless' ? 3 : e.cars);
      while (cars.length < max) { const c = (Object.keys(left) as Car[]).filter((k) => left[k]! > 0.02).sort((a, b) => left[b]! - left[a]!)[0]; if (!c) break; cars.push(c); left[c] = left[c]! * (c === 'coach' || c === 'mail' ? 0.3 : 0.6); }
      if (!cars.length && !e.own) continue; const w = cars.reduce((v, c) => v + weight(c), 0), load = w / e.pull; if (load > 1.35) while (cars.length > 1 && cars.reduce((v, c) => v + weight(c), 0) / e.pull > 1.25) cars.pop();
      const cost = g.trainCost(e.id, cars), w2 = cars.reduce((v, c) => v + weight(c), 0) / e.pull, speed = (e.top * (1 - 0.32 * Math.min(1.3, w2))) / (1 + steep * e.climb * (0.35 + Math.min(1.4, w2))); if (cost > purse) continue;
      list.push({ engine: e.id, cars, cost, v: this.kind === 'careless' ? this.r() : (cars.length + (e.own ? 1 : 0) + 0.4) * speed - (cost / Math.max(400, purse)) * (this.smart ? 0.5 : 1) - e.keep * 0.03 });
    }
    list.sort((a, b) => b.v - a.v); return list[0] ?? { engine: 'dot', cars: ['van'], cost: 1e9 };
  }
  sold(id: string): boolean { const e = ENGINE[id]; return e.opens === 0 || this.g.has(id); }
  private climbOf(stops: number[]): number { const g = this.g; let up = 0, len = 1; for (let i = 1; i < stops.length; i++) { const r = g.traffic.route(stops[i - 1], stops[i], false); if (!r) continue; for (const st of r) { const s = g.net.segs.get(st.seg)!; len += s.len; for (let k = 1; k < s.hs.length; k++) up += Math.abs(s.hs[k] - s.hs[k - 1]); } } return up / len / 2; }
  private buy(l: Line): boolean { const g = this.g, f = this.fit(l.stops); if (f.cost > g.s.cash) return false; const t = g.buyTrain(f.engine, f.cars, l.id); if (typeof t === 'string') return false; this.lastTrain = g.time; this.say(`train ${f.engine} [${f.cars}] on line ${l.id}`); return true; }
  private refit(l: Line): void { const g = this.g; for (const t of g.trains) if (t.line === l.id) { const f = this.fit(l.stops, g.s.cash + g.trainCost(t.engine, t.cars) * 0.7); if (f.cost < 1e8 && JSON.stringify(f.cars) !== JSON.stringify(t.cars)) g.swap(t.id, f.engine === t.engine || this.r() < 0.5 ? f.engine : t.engine, f.cars.slice(0, ENGINE[t.engine].cars)); } }
  private onLine(l: Line): Train[] { return this.g.trains.filter((t) => t.line === l.id); }
  private waiting(l: Line): number { const g = this.g; let n = 0, cap = 0; const seen = new Set<string>(); for (const f of this.lineFor(l)) { const k = `${f.from}${f.g}`; if (seen.has(k)) continue; seen.add(k); n += g.at(f.from).stock[f.g]?.n ?? 0; cap += g.stockCap(g.at(f.from)); } for (const s of l.stops) if (g.at(s).tier > 0) { n += g.at(s).people * 0.5; cap += 14; } return cap ? n / cap : 0; }
  private jam(l: Line): number { const n = this.onLine(l).length; return n ? l.waited / 66 / n : 0; }

  // ---- Running it ----

  private trains(): boolean {
    const g = this.g; for (const l of [...g.s.lines]) if (!this.onLine(l).length) { if (this.buy(l)) return true; }
    if (g.time - this.lastTrain < (this.smart ? 8 : 20)) return false; const reserve = 60 + g.s.stage * 80;
    const list = g.s.lines.map((l) => ({ l, w: this.waiting(l), j: this.jam(l), n: this.onLine(l).length })).filter((v) => v.w > (this.kind === 'careless' ? 0.45 : 0.55) && v.n < 5 && (this.kind === 'careless' || v.j < 0.3)).sort((a, b) => b.w - b.j - (a.w - a.j));
    for (const v of list.slice(0, 2)) { const f = this.fit(v.l.stops, g.s.cash - reserve); if (f.cost < g.s.cash - reserve) return this.buy(v.l); } return false;
  }
  private loop(): boolean {
    const g = this.g; let best: Seg | null = null, b = -1; for (const s of g.net.segs.values()) { if (s.type !== LINE || s.double) continue; const h = (g.traffic.hot.track.get(s.id) ?? 0) + s.len * 0.01; if (h > b && g.net.loopSpot(s, Math.floor(s.kinds.length / 2)) >= 0) { b = h; best = s; } }
    return !!best && g.addLoop(best.id, Math.floor(best.kinds.length / 2)) === null;
  }
  /** Looks at where trains wait and does something about it. */
  private fix(): boolean {
    const g = this.g; if (g.time - this.lastFix < (this.smart ? 12 : 30) || (this.kind === 'careless' && this.r() < 0.6)) return false; const h = g.traffic.hot, hots: { v: number; do: () => boolean }[] = [];
    for (const [id, v] of h.track) { const s = g.net.segs.get(id); if (!s || s.type !== LINE || s.double) continue; hots.push({ v, do: () => (g.has('double') && (s.len < 9 || g.s.cash > g.doubleCost(s) * 3) && g.double(id) === null ? (this.say(`doubled a track, wait ${v.toFixed(0)}`), true) : g.addLoop(id, Math.floor(s.kinds.length / 2)) === null ? (this.say(`passing place, wait ${v.toFixed(0)}`), true) : false) }); }
    for (const [id, v] of h.platform) hots.push({ v, do: () => (this.up(id, 'platform') || this.up(id, 'crane') || this.up(id, 'table')) });
    for (const [id, v] of h.node) { const n = g.net.nodes.get(id); if (n && n.place >= 0) hots.push({ v: v * 0.8, do: () => this.up(n.place, 'crane') || this.up(n.place, 'table') || this.up(n.place, 'platform') }); }
    hots.sort((a, b) => b.v - a.v); for (const q of hots.slice(0, this.smart ? 5 : 3)) if (q.v > (this.smart ? 6 : 14) && q.do()) { this.lastFix = g.time; return true; }
    // Snow is a reason for a plough.
    if (g.has('plough') && [...g.net.segs.values()].some((s) => s.snow > 0.3)) for (const l of g.s.lines) { const t = this.onLine(l); if (t.length && !t.some((q) => q.plough) && l.stops.some((a, i) => i && g.traffic.route(l.stops[i - 1], a, false)?.some((st) => g.net.segs.get(st.seg)!.snow > 0.3)) && g.setPlough(t[0].id) === null) { this.say('plough'); return true; } }
    if (g.has('stone') && g.s.cash > 3000) for (const s of g.net.segs.values()) if (!s.stone && s.kinds.includes(1) && g.floods(s) && g.stoneCost(s) < g.s.cash * 0.12 && g.setStone(s.id) === null) { this.say('stone bridge'); return true; }
    return false;
  }
  private up(place: number, id: UpId): boolean { const g = this.g, p = g.at(place); if (!this.on(place) || !g.has(UPS[id].needs) || (p.ups[id] ?? 0) >= g.upMax(p, id) || g.upCost(p, id) > g.s.cash * 0.6) return false; if (g.buyUp(place, id)) return false; this.say(`${id} at ${g.specOf(place).name}`); return true; }
  private upgrade(): boolean {
    const g = this.g; if (this.r() < (this.kind === 'careless' ? 0.85 : 0.45)) return false; const visits = new Map<number, number>(); for (const l of g.s.lines) for (const s of l.stops) visits.set(s, (visits.get(s) ?? 0) + this.onLine(l).length); const busy = [...visits].sort((a, b) => b[1] - a[1]);
    for (const [id, n] of busy) { const p = g.at(id); if (n >= 3 && this.up(id, 'crane')) return true; if (n >= 4 && this.up(id, 'platform')) return true; if (g.twistAt(id, 'thirst') && this.up(id, 'well')) return true; if (p.tier >= 2 && (this.up(id, 'garden') || this.up(id, 'inn'))) return true; if (g.trades(p).some((t) => GOODS[t.out].life) && this.up(id, 'cool')) return true; if (n >= 3 && this.up(id, 'table')) return true; }
    return false;
  }
  /** Replaces the train that is most out of date. */
  private modern(): boolean {
    const g = this.g; if (this.r() < 0.5) return false; const list = [...g.trains].sort((a, b) => ENGINE[a.engine].cost - ENGINE[b.engine].cost); for (const t of list.slice(0, 4)) { const l = g.lineOf(t); if (!l) continue; const f = this.fit(l.stops, g.s.cash * 0.7); if (f.cost > 1e8 || ENGINE[f.engine].cost < ENGINE[t.engine].cost * 1.4) continue; if (g.swapCost(t, f.engine, f.cars) < g.s.cash * 0.6 && g.swap(t.id, f.engine, f.cars) === null) { this.say(`${t.engine} replaced by ${f.engine} [${f.cars}]`); return true; } }
    return false;
  }
  private jobs(): void {
    const g = this.g; for (const j of [...g.s.offers]) { const can = j.kind === 'move' ? g.linked(j.from, j.to) && g.s.lines.some((l) => l.stops.includes(j.from) && l.stops.includes(j.to)) : j.kind === 'people' || j.kind === 'mail' ? g.s.lines.some((l) => l.stops.includes(j.to) && this.onLine(l).some((t) => t.cars.includes(j.kind === 'mail' ? 'mail' : 'coach'))) : g.s.lines.some((l) => l.stops.includes(j.to) && l.stops.some((s) => g.trades(g.at(s)).some((t) => t.out === j.g))); if (this.kind === 'careless' ? this.r() < 0.3 : can) { if (takeJob(g, j.id)) this.say(`job ${j.g} to ${j.to}`); } }
  }
  /** The player who always answers with one more train on the same track. */
  private repeat(): void {
    const g = this.g; if (!g.s.lines.length) { this.task(); this.connect(); return; }
    const best = g.trains.length ? [...g.trains].sort((a, b) => b.earned / (b.trips + 3) - a.earned / (a.trips + 3))[0] : null; if (!best) return; const c = g.trainCost(best.engine, best.cars); if (g.s.cash > c * 1.2) { g.buyTrain(best.engine, best.cars, best.line); this.say('one more train'); }
  }
}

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
