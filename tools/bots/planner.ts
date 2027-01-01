/** The expert's way of working: decide what should travel where and how fast, see how many trains that takes, and move the ones there are before buying another. */
import { CARS, ENGINES, GOODS, kin, type Car } from '../../src/sim/goods.ts';
import { GROWN, type Line, type Place, type Train } from '../../src/sim/game.ts';
import { doneTask, growGoal, projectOf, projectParts, tasksOf } from '../../src/sim/journey.ts';
import { LARGE, strain, trip } from '../../src/ui/advice.ts';
import type { Bot } from './bot.ts';

interface Want { g: string; from: number; to: number; /** Units a minute. */ rate: number; /** 4 and up is for a goal, 2 keeps a maker busy, 1 is for the money. */ prio: number }
interface Leg { key: string; a: number; b: number; wants: Want[]; prio: number; worth: number; engine: string; cars: Car[]; n: number; line?: Line }
const keyOf = (a: number, b: number): string => (a < b ? `${a}:${b}` : `${b}:${a}`);

/** Seconds a train stays where it was sent, and how many trains there are for each platform. */
const STAY = 600, ROOM = 0.6;

export class Planner {
  private next = 0; private boost = new Map<string, { at: number; k: number }>(); legs: Leg[] = []; /** Until when a train stays where it was sent. */ private stay = new Map<number, number>();
  constructor(private bot: Bot) {}

  /** Where a good is best fetched for a place. */
  private source(good: string, to: number): Place | null {
    const g = this.bot.g, l = g.s.places.filter((p) => p.id !== to && (good === 'people' ? p.tier > 0 : good === 'mail' ? p.tier > 1 : g.trades(p).some((t) => t.out === good)));
    const v = (p: Place): number => (good === 'people' || good === 'mail' ? 6 + p.tier * 6 : g.makeRate(p, good, g.trades(p).find((t) => t.out === good)!.rate)) * (this.bot.on(p.id) ? 1 : 0.5) / (18 + (to < 0 ? 0 : g.far(p.id, to)));
    return l.sort((p, q) => v(q) - v(p))[0] ?? null;
  }
  /** What the slowest good of the big project passes through on its way. */
  private chain(good: string, deep = 0): Place[] { const g = this.bot.g, out: Place[] = []; if (deep > 3) return out; for (const p of g.s.places) for (const t of g.trades(p)) if (t.out === good) { out.push(p); for (const f of t.from ?? []) out.push(...this.chain(f, deep + 1)); } return out; }
  makers: Place[] = []; private kept = 0; private keepTill = 0;
  /** Money put aside for track to a place that a goal is waiting for. */
  get hold(): number { return this.bot.g.time < this.keepTill ? this.kept : 0; }

  wants(): Want[] {
    const b = this.bot, g = b.g, out: Want[] = [];
    const add = (good: string, to: number, rate: number, prio: number, deep = 0): void => {
      const m = this.source(good, to); if (!m) return; if (prio > 1) rate = Math.max(rate, 1); else if (rate < 0.2) return; const t = g.trades(m).find((v) => v.out === good), made = t ? g.makeRate(m, good, t.rate) : 4 + m.tier * 6, r = Math.min(rate, Math.max(made, (m.stock[good]?.n ?? 0) / 4));
      const had = out.find((w) => w.g === good && w.to === to && w.from === m.id); if (had) { had.rate = Math.max(had.rate, r); had.prio = Math.max(had.prio, prio); } else out.push({ g: good, from: m.id, to, rate: r, prio });
      if (t?.from && deep < 3) for (const f of t.from) add(f, m.id, Math.max(made, r) * ((m.fill[f] ?? 0) > 20 * GROWN[m.tier] ? 0.5 : 1.1), prio, deep + 1);
    };
    const missing = (p: Place, mins: number, prio: number): void => { for (const [q, n] of g.needs(p) ?? []) { const l = n - (p.got[q] ?? 0); if (l > 0) add(q, p.id, l / mins, prio); } };
    const t = tasksOf(g).find((v) => !doneTask(g, v.id)), big = projectOf(g), gr = growGoal(g), [h, n] = gr.of(g), parts = big ? projectParts(g, big).filter((v) => v.have < v.need) : [];
    if (t?.carry) { const [x, y] = t.of(g), [q, to] = t.carry; if (to >= 0) add(q, to, (y - x) / 4, 5); else { const src = this.source(q, -1), d = src && g.s.places.filter((p) => p !== src && b.on(p.id) && g.wants(p).has(q)).sort((p, v) => g.far(src.id, p.id) - g.far(src.id, v.id))[0]; if (d) add(q, d.id, (y - x) / 4, 5); } }
    else if (t?.place !== undefined && g.isOpen(t.place)) missing(g.at(t.place), 5, 5); else if (t && /five|eight|towns|every|cit/.test(t.id)) { const k = /five|eight/.test(t.id) ? 0 : /cit/.test(t.id) ? 2 : 1, l = g.s.places.filter((p) => p.tier === k).sort((p, q) => g.progress(q) - g.progress(p)), [x, y] = t.of(g); for (const p of l.slice(0, Math.min(3, y - x))) missing(p, 6, 4); }
    if (h < n) { if (gr.place !== undefined) { if (g.isOpen(gr.place)) missing(g.at(gr.place), 8, 4); } else for (const p of [...g.s.places].filter((q) => q.tier === 1 && b.on(q.id)).sort((p, q) => g.progress(q) - g.progress(p)).slice(0, 2)) missing(p, 8, 4); }
    for (const v of parts) add(v.good, big!.place, (v.need - v.have) / 10, 4);
    // Whatever the project will wait for longest: its makers grow first.
    const slow = parts.map((v) => { const m = this.source(v.good, big!.place), tr = m && g.trades(m).find((q) => q.out === v.good); return { g: v.good, mins: (v.need - v.have) / (tr ? g.makeRate(m!, v.good, tr.rate) : 0.5) }; }).sort((a, c) => c.mins - a.mins)[0];
    this.makers = slow ? [...new Set(this.chain(slow.g))] : []; if (slow && slow.mins > 8) for (const p of this.makers.slice(0, 3)) if (b.on(p.id) && p.tier < Math.min(3, g.s.stage - 1)) missing(p, 8, 3);
    // Places grow because big ones make more. The one with the most to gain for what it still needs comes first.
    const gain = (p: Place): number => (g.trades(p).reduce((v, q) => v + q.rate * GOODS[q.out].price, 0) + 60) * (GROWN[p.tier + 1] - GROWN[p.tier]) / (g.needs(p)!.reduce((v, [q, k]) => v + Math.max(0, k - (p.got[q] ?? 0)), 0) + 30);
    for (const p of g.s.places.filter((q) => b.on(q.id) && q.tier < 3 && g.needs(q)!.every(([k]) => this.source(k, q.id))).sort((p, q) => gain(q) - gain(p)).slice(0, g.s.stage < 2 ? 1 : 3)) missing(p, 9, 2);
    // Everything else that is made goes to whoever pays best for it.
    for (const p of g.s.places) if (b.on(p.id)) for (const tr of g.trades(p)) {
      const made = g.makeRate(p, tr.out, tr.rate), used = out.filter((w) => w.g === tr.out && w.from === p.id).reduce((v, w) => v + w.rate, 0); if (tr.from) for (const f of tr.from) add(f, p.id, made * 1.1, 2); if (made - used < 2) continue; const d = this.market(tr.out, p.id); if (d) out.push({ g: tr.out, from: p.id, to: d.id, rate: made - used, prio: 1 });
    }
    if (g.has('coach')) for (const p of g.s.places) if (p.tier > 0 && b.on(p.id)) { const d = g.s.places.filter((q) => q !== p && q.tier > 0 && b.on(q.id)).sort((x, y) => g.price('people', p.id, y.id, 1) * (1 + y.tier) - g.price('people', p.id, x.id, 1) * (1 + x.tier))[0]; if (d) out.push({ g: 'people', from: p.id, to: d.id, rate: [0, 7, 13, 24][p.tier], prio: 1 }); }
    if (g.has('mail')) { const l = g.s.places.filter((p) => p.tier > 1 && b.on(p.id)); for (const p of l) { const d = l.filter((q) => q !== p).sort((x, y) => g.far(p.id, y.id) - g.far(p.id, x.id))[0]; if (d) out.push({ g: 'mail', from: p.id, to: d.id, rate: (p.tier - 1) * 2.4 * (p.ups.post ? 2 : 1), prio: 1 }); } }
    return out;
  }
  /** Who pays best for a good, as long as they can take a fair amount of it. */
  private market(good: string, from?: number): Place | null {
    const b = this.bot, g = b.g, src = from ?? this.source(good, -1)?.id; if (src === undefined) return null;
    return g.s.places.filter((p) => p.id !== src && b.on(p.id) && g.wants(p).has(good)).sort((p, q) => g.price(good, src, q.id, 1) * Math.min(8, g.wants(q).get(good)!.rate) - g.price(good, src, p.id, 1) * Math.min(8, g.wants(p).get(good)!.rate))[0] ?? null;
  }

  /** The train for a leg and how many of it. */
  private size(l: Leg, purse: number): boolean {
    const g = this.bot.g, u: Partial<Record<Car, number>> = {}; for (const way of [l.a, l.b]) { const d: Partial<Record<Car, number>> = {}; for (const w of l.wants) if (w.from === way) { const c = GOODS[w.g].car; d[c] = (d[c] ?? 0) + w.rate; } for (const c in d) u[c as Car] = Math.max(u[c as Car] ?? 0, d[c as Car]!); }
    const k = this.boost.get(l.key)?.k ?? 1, kinds = (Object.keys(u) as Car[]).filter((c) => c === 'cool' || c === 'van' || c === 'open' || g.has(c)); let best = Infinity;
    for (const e of ENGINES) {
      if (!this.bot.sold(e.id) || e.id === 'mossy') continue; const cars: Car[] = [], need: Partial<Record<Car, number>> = {}; for (const c of kinds) need[c] = u[c]! / CARS[c].holds;
      const musts = kinds.filter((c) => l.wants.some((w) => w.prio > 2 && GOODS[w.g].car === c)); while (cars.length < e.cars) { const c = musts.find((v) => !cars.some((q) => kin(q) === v)) ?? kinds.filter((v) => need[v]! > 0).sort((x, y) => need[y]! / (1 + cars.filter((v) => kin(v) === y).length) - need[x]! / (1 + cars.filter((v) => kin(v) === x).length))[0]; if (!c) break; const big = LARGE.find((v) => v[1] === c)?.[0], next: Car = big && g.has(big) && strain(e.id, [...cars, big]) <= 1 ? big : c; if (cars.length && strain(e.id, [...cars, next]) > 1.1) break; cars.push(next); }
      if (!cars.length) continue; const cost = g.trainCost(e.id, cars); if (cost > purse) continue; const t = trip(g, [l.a, l.b], false, e.id, cars); if (!t) return false; const mins = (t.secs * 2 + 14 + cars.length * 2) / 60;
      const n = Math.max(...kinds.map((c) => { const room = cars.reduce((v, q) => v + (kin(q) === c ? CARS[q].holds : 0), 0); return room ? (u[c]! * mins * k) / room : 0; })), have = l.line ? this.bot.onLine(l.line).length : 0, m = !have ? Math.max(1, Math.ceil(n - 0.25)) : n > have + 0.4 ? Math.ceil(n - 0.25) : n < have - 0.9 ? Math.max(1, have - 1) : have, v = m * (cost * 0.012 + g.keepOf({ engine: e.id, cars }) + 14);
      if (v < best) { best = v; l.engine = e.id; l.cars = cars; l.n = m; }
    }
    return best < Infinity;
  }

  private draw(): void {
    const b = this.bot, g = b.g, map = new Map<string, Leg>();
    for (const w of this.wants()) { const key = keyOf(w.from, w.to); let l = map.get(key); if (!l) map.set(key, (l = { key, a: Math.min(w.from, w.to), b: Math.max(w.from, w.to), wants: [], prio: 0, worth: 0, engine: '', cars: [], n: 0 })); l.wants.push(w); l.prio = Math.max(l.prio, w.prio); l.worth += w.rate * g.price(w.g, w.from, w.to, 0.85); }
    this.legs = [...map.values()].sort((x, y) => y.prio - x.prio || y.worth - x.worth);
  }
  /** Looks at how full the trains of a leg leave and how much still waits, and corrects the sum. */
  private check(l: Leg): void {
    const g = this.bot.g, o = this.boost.get(l.key); if (!o) { this.boost.set(l.key, { at: g.time, k: 1 }); return; } if (g.time - o.at < 120 || !l.line) return; o.at = g.time;
    const on = this.bot.onLine(l.line).filter((t) => t.trips > 3); if (!on.length) return; const full = on.reduce((v, t) => v + t.full, 0) / on.length, piled = l.wants.some((w) => { const p = g.at(w.from); return w.g === 'people' ? p.people > 12 : w.g === 'mail' ? p.mail > 6 : (p.stock[w.g]?.n ?? 0) > g.stockCap(p) * 0.5; });
    if (piled && full > 0.4) o.k = Math.min(2.5, o.k * 1.3); else if (!piled && full < 0.45) o.k = Math.max(0.3, o.k * 0.8);
  }
  /** Brings the railway in line with the plan. Returns whether anything was bought or moved. */
  run(saving: boolean): boolean {
    const b = this.bot, g = b.g; if (g.time < this.next) return false; this.next = g.time + 12; this.draw(); const purse = saving ? 0 : g.s.cash, plan: Leg[] = [], room = g.s.places.reduce((v, p) => v + (b.on(p.id) ? ROOM + (p.ups.platform ?? 0) * ROOM : 0), 2); let used = 0; b.lack = 0; let keep = 0;
    for (const l of this.legs) {
      const ready = b.on(l.a) && b.on(l.b) && g.linked(l.a, l.b); if (!ready) { if (!saving && l.prio >= 2 && (b.on(l.a) || b.reach(l.a)) && (b.on(l.b) || b.reach(l.b))) { this.next = g.time + 3; return true; } if (l.prio >= 4 && b.lack) { keep = Math.max(keep, b.lack); this.keepTill = g.time + 20; this.kept = keep; } continue; }
      l.line = g.s.lines.find((v) => v.stops.length === 2 && v.stops.includes(l.a) && v.stops.includes(l.b)); this.check(l); if (!this.size(l, Math.max(purse, 400, l.line ? Math.max(0, ...b.onLine(l.line).map((t) => g.trainCost(t.engine, t.cars))) : 0))) continue; l.n = Math.min(l.n, l.prio >= 4 ? 5 : l.prio >= 2 ? 3 : 2);
      if (used + l.n > room) { if (l.prio < 2 || used >= room) continue; l.n = Math.max(1, Math.floor(room - used)); } used += l.n; plan.push(l);
    }
    const inPlan = new Map(plan.map((l) => [l.line?.id ?? -1, l])), spare: Train[] = [], loose = (t: Train) => (this.stay.get(t.id) ?? 0) < g.time; for (const t of g.trains) if (!inPlan.has(t.line) && loose(t)) spare.push(t); for (const l of plan) if (l.line) { const on = b.onLine(l.line); if (on.length > l.n) spare.push(...on.filter(loose).sort((p, q) => p.full - q.full).slice(0, on.length - l.n)); }
    let moved = 0;
    for (const l of plan) {
      let have = l.line ? Math.min(l.n, b.onLine(l.line).length) : 0; while (have < l.n && moved < 4) {
        const t = spare.sort((p, q) => Math.abs(g.trainCost(p.engine, p.cars) - g.trainCost(l.engine, l.cars)) - Math.abs(g.trainCost(q.engine, q.cars) - g.trainCost(l.engine, l.cars)))[0];
        if (t) { if (g.swapCost(t, l.engine, l.cars) > g.s.cash) break; spare.splice(spare.indexOf(t), 1); l.line ??= g.addLine([l.a, l.b])!; if (t.engine !== l.engine || t.cars.join() !== l.cars.join()) g.swap(t.id, l.engine, l.cars); g.assign(t.id, l.line.id); this.stay.set(t.id, g.time + STAY); b.say(`moved a ${l.engine} [${l.cars}] to ${l.key} for ${l.wants.map((w) => w.g)}`); }
        else { if (saving || b.jammed > b.crowd && l.prio < 4) break; const cost = g.trainCost(l.engine, l.cars); if (cost > g.s.cash - this.hold - (l.prio >= 4 ? 0 : 40 * g.s.stage)) break; l.line ??= g.addLine([l.a, l.b])!; if (typeof g.buyTrain(l.engine, l.cars, l.line.id) === 'string') break; b.say(`bought ${l.engine} [${l.cars}] for ${l.key}: ${l.wants.map((w) => w.g)}`); }
        have++; moved++;
      }
      // Trains that no longer suit what they should carry are changed, one at a time.
      if (!saving && !this.hold && moved < 2 && l.line) { const t = b.onLine(l.line).find((v) => loose(v) && v.cars.join() !== l.cars.join() && (v.engine !== l.engine || l.cars.some((c) => !v.cars.includes(c)) || v.cars.length < l.cars.length - 1)); if (t && g.swapCost(t, l.engine, l.cars) < g.s.cash * 0.12 && !g.swap(t.id, l.engine, l.cars)) { this.stay.set(t.id, g.time + STAY); moved++; } }
    }
    for (const l of [...g.s.lines]) if (!b.onLine(l).length) g.removeLine(l.id); return moved > 0;
  }
}
