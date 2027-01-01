import type { Game, Line, Place, Train } from '../sim/game.ts';
import { CARS, ENGINE, ENGINES, GOODS, type Car, type Engine } from '../sim/goods.ts';
import { nextToGrow } from '../sim/journey.ts';
import { STATION } from '../sim/net.ts';
import { SHED } from '../sim/traffic.ts';

/** Everything the interface says about how the railway is doing. Kept apart from the panels so it can be tested. */
export interface Carry { g: string; from: number; to: number; car: Car; rate: number }

/** What could travel along a list of stops: made or waiting at one, wanted at another. */
export function carries(g: Game, stops: number[]): Carry[] {
  const out: Carry[] = [], list = [...new Set(stops)].filter((s) => g.isOpen(s)), shed = (id: number) => !!g.at(id).ups.shed;
  for (const a of list) {
    const p = g.at(a), made = new Map(g.trades(p).map((t) => [t.out, g.makeRate(p, t.out, t.rate)])); if (shed(a)) for (const k in p.stock) if (p.stock[k].n >= 1 && !made.has(k)) made.set(k, 5); for (const k in p.stock) if (p.stock[k].n >= 1 && !made.has(k)) made.set(k, 3);
    for (const [good, rate] of made) { const to = list.filter((b) => b !== a && g.wants(g.at(b)).has(good)); const best = to.sort((x, y) => g.price(good, a, y, 1) - g.price(good, a, x, 1))[0]; if (best !== undefined) out.push({ g: good, from: a, to: best, car: GOODS[good].car, rate: Math.max(rate, 1) }); else { const s = list.find((b) => b !== a && shed(b) && !shed(a)); if (s !== undefined) out.push({ g: good, from: a, to: s, car: GOODS[good].car, rate: Math.max(rate, 1) }); } }
  }
  const towns = list.filter((s) => g.at(s).tier >= 1).sort((a, b) => g.at(b).tier - g.at(a).tier); if (g.has('coach') && towns.length > 1) out.push({ g: 'people', from: towns[0], to: towns[1], car: 'coach', rate: 6 + g.at(towns[1]).tier * 6 });
  const posts = towns.filter((s) => g.at(s).tier >= 2); if (g.has('mail') && posts.length > 1) out.push({ g: 'mail', from: posts[0], to: posts[1], car: 'mail', rate: 3 });
  return out;
}
export const carOpen = (g: Game, c: Car): boolean => c === 'cool' || c === 'van' || c === 'open' || g.has(c);
export const engineOpen = (g: Game, e: Engine): boolean => e.id === 'dot' || g.has(e.id) || (e.id === 'mossy' && !!g.s.count.mossy);
export const engines = (g: Game): Engine[] => ENGINES.filter((e) => engineOpen(g, e) && (e.id !== 'mossy' || !g.trains.some((t) => t.engine === 'mossy')));
const HEFT: Record<Car, number> = { open: 9, coach: 3.8, mail: 3.4, van: 5, cool: 5, diner: 2, big: 16, long: 8.5, chill: 8.5, sleeper: 2.8 };
/** Wagons that come later and take more of the same goods. */
export const LARGE: [big: Car, small: Car][] = [['big', 'open'], ['long', 'van'], ['chill', 'cool']];
/** How heavy a full train is against what its engine can pull. Above 1 it starts to struggle. */
export const strain = (engine: string, cars: Car[], tuned = false): number => cars.reduce((v, c) => v + HEFT[c], 0) / ENGINE[engine].pull / (tuned ? 1.25 : 1);

/** Length and slopes of a line, for guessing how long a trip takes. */
export function trip(g: Game, stops: number[], round: boolean, engine: string, cars: Car[]): { len: number; steep: number; secs: number } | null {
  const e = ENGINE[engine], w = strain(engine, cars), n = round && stops.length > 2 ? stops.length : stops.length - 1, top = e.top * (1 - 0.32 * Math.min(1.3, w)), climb = e.climb * (0.35 + Math.min(1.4, w)); let len = 0, steep = 0, secs = 0;
  for (let i = 0; i < n; i++) {
    const r = g.traffic.route(stops[i], stops[(i + 1) % stops.length], false) ?? g.traffic.route(stops[i], stops[(i + 1) % stops.length], true); if (!r) return null;
    for (const [j, s] of r.entries()) { const q = g.net.segs.get(s.seg)!, mid = (j === 0 || j === r.length - 1) && q.type === STATION; for (let k = 0; k < q.kinds.length; k++) { if (mid && (j === 0) === (s.rev ? k >= 2 : k < 2)) continue; const l = q.cum[k + 1] - q.cum[k], up = Math.max(0, ((q.hs[k + 1] - q.hs[k]) * (s.rev ? -1 : 1)) / l); len += l; steep = Math.max(steep, Math.abs(q.hs[k + 1] - q.hs[k]) / l); secs += l / (top / (1 + up * climb)); } } secs += 5 + top / e.accel;
  }
  return { len, steep, secs };
}
export function lineLoad(g: Game, l: Pick<Line, 'stops' | 'round'>): Carry[] { return carries(g, l.stops); }
/** A sound first train for a line: wagons for what is there, behind the best engine that leaves some money over. */
export function suggest(g: Game, stops: number[]): { engine: string; cars: Car[] } {
  const flows: Partial<Record<Car, number>> = {}; for (const c of carries(g, stops)) if (carOpen(g, c.car)) flows[c.car] = (flows[c.car] ?? 0) + c.rate; const purse = Math.max(0, g.s.cash) * 0.75;
  let best = { engine: 'dot', cars: [] as Car[] }, score = -1;
  for (const e of engines(g)) {
    const left = { ...flows }, cars: Car[] = []; while (cars.length < Math.min(e.cars, 5)) { const c = (Object.keys(left) as Car[]).sort((a, b) => left[b]! - left[a]!)[0]; if (!c || left[c]! < 0.5) break; if (strain(e.id, [...cars, c]) > 1.1 && cars.length) break; if (g.trainCost(e.id, [...cars, c]) > purse && cars.length) break; cars.push(c); left[c]! *= 0.45; }
    for (const [big, small] of LARGE) if (g.has(big)) for (let i = 0; i < cars.length; i++) if (cars[i] === small) { cars[i] = big; if (strain(e.id, cars) > 1.1 || g.trainCost(e.id, cars) > purse) cars[i] = small; }
    if (!cars.length && !e.own) cars.push('van'); const cost = g.trainCost(e.id, cars); if (cost > g.s.cash && e.id !== 'dot') continue; const t = trip(g, stops, false, e.id, cars), v = ((cars.reduce((n, c) => n + (CARS[c].as && c !== 'sleeper' ? 1.7 : 1), 0) + (e.own && flows.coach ? 1.5 : 0)) / (t?.secs ?? 30)) * (cost > purse ? 0.4 : 1) - (cost / Math.max(300, g.s.cash)) * 0.02; if (v > score) { score = v; best = { engine: e.id, cars }; }
  }
  return best;
}
const NAME = (g: Game, id: number): string => g.specOf(id).name;
/** The place closest to a piece of track. */
export function nearest(g: Game, x: number, y: number): string { let b = '', d = 1e9; for (const p of g.s.places) { const s = g.specOf(p.id), q = Math.hypot(s.x - x, s.y - y); if (q < d) { d = q; b = s.name; } } return b; }
export function whyWait(g: Game, t: Train): string {
  const w = t.why; if (!w) return ''; if (w.kind === 'platform') return `Every platform at ${NAME(g, w.id)} is taken`; if (w.kind === 'route') { if (w.id < 0) return 'Its line needs two stops'; const linked = g.linked(t.place, w.id); return linked ? `The track to ${NAME(g, w.id)} is closed for now` : `There is no track to ${NAME(g, w.id)}`; }
  if (w.kind === 'node') { const n = g.net.nodes.get(w.id); return n ? `Another train is on the junction near ${nearest(g, n.x, n.y)}` : 'Another train is on the junction'; }
  const s = g.net.segs.get(w.id); if (!s) return 'Another train is on the track ahead'; const m = Math.floor(s.kinds.length / 2); return `Single track ahead near ${nearest(g, s.pts[m * 2], s.pts[m * 2 + 1])}. Another train has it`;
}
export function status(g: Game, t: Train): string {
  const to = g.target(t), name = to >= 0 && g.isOpen(to) ? NAME(g, to) : ''; if (!g.lineOf(t)) return 'Has no line to run on'; if (t.phase === 'off') return 'Getting ready'; const on = t.load.reduce((v, b) => v + b.n, 0);
  if (t.phase === 'load') return g.night && g.twistAt(t.place, 'quiet') && !ENGINE[t.engine].quiet ? `Waiting for morning at ${NAME(g, t.place)}` : `Loading at ${NAME(g, t.place)}`; if (t.phase !== 'run' || t.v < 0.05) return t.wait > 1.5 ? `Waiting at ${t.phase === 'run' ? 'a passing place' : NAME(g, t.place)}` : `Leaving ${NAME(g, t.place)}`; return `${on ? 'Bound' : 'Running empty'} for ${name}`;
}
/** How much of the time a line's trains stand still because something is in the way. */
export const held = (g: Game, l: Line): number => { const n = g.trains.filter((t) => t.line === l.id).length; return n ? Math.min(1, (l.waited * 0.015) / n) : 0; };
/** How full a line's trains leave, from 0 to 1. */
export const fullness = (g: Game, l: Line): number => { const t = g.trains.filter((v) => v.line === l.id && v.trips > 5); return t.length ? t.reduce((v, q) => v + q.full, 0) / t.length : 1; };
export const lastMinute = (l: Line): number => l.earned[l.earned.length - 1] ?? l.now;

export interface Advice { kind: 'slow' | 'thin' | 'grow' | 'pile' | 'lost' | 'idle' | 'empty'; title: string; text: string; place?: number; line?: number; train?: number; good?: string; part?: number }
/** The few things that are most worth a look right now. */
export function overview(g: Game): Advice[] {
  const out: Advice[] = [];
  const slow = [...g.s.lines].filter((l) => held(g, l) > 0.2).sort((a, b) => held(g, b) - held(g, a))[0];
  if (slow) { const ts = g.trains.filter((t) => t.line === slow.id), stuck = ts.filter((t) => t.why).sort((a, b) => b.wait - a.wait)[0]; out.push({ kind: 'slow', title: `${slow.name} is held up`, text: `${Math.round(held(g, slow) * 100)}% of the time its trains stand waiting.${stuck ? ` ${whyWait(g, stuck)}.` : ''}`, line: slow.id, train: stuck?.id }); }
  const thin = g.s.lines.filter((l) => fullness(g, l) < 0.4 && g.trains.filter((t) => t.line === l.id).length > 1).sort((a, b) => fullness(g, a) - fullness(g, b))[0];
  if (thin) out.push({ kind: 'thin', title: `${thin.name} has more trains than goods`, text: `They leave ${Math.round(fullness(g, thin) * 100)}% full. One of them would earn more on another line.`, line: thin.id });
  const lost = g.trains.find((t) => !g.lineOf(t) || (t.why?.kind === 'route' && t.wait > 20)); if (lost) out.push({ kind: 'lost', title: `${lost.name || ENGINE[lost.engine].name} cannot get through`, text: g.lineOf(lost) ? `${whyWait(g, lost)}.` : 'It has no line to run on.', train: lost.id });
  const next = nextToGrow(g); if (next && g.progress(next) > 0.05) { const need = (g.needs(next) ?? []).filter(([k, n]) => (next.got[k] ?? 0) < n).sort((a, b) => (next.got[a[0]] ?? 0) / a[1] - (next.got[b[0]] ?? 0) / b[1])[0]; out.push({ kind: 'grow', title: `${NAME(g, next.id)} is about to grow`, text: need ? `It still needs ${Math.ceil(need[1] - (next.got[need[0]] ?? 0))} ${GOODS[need[0]].name.toLowerCase()}.` : 'Everything it asked for is here.', place: next.id, good: need?.[0], part: g.progress(next) }); }
  const piles = g.s.places.filter((p) => g.net.station.has(p.id)).flatMap((p) => Object.entries(p.stock).map(([k, s]) => ({ p, k, n: s.n, f: s.n / g.stockCap(p) }))).filter((v) => v.f > 0.7).sort((a, b) => b.f * GOODS[b.k].price - a.f * GOODS[a.k].price).slice(0, 2);
  for (const v of piles) { const served = g.s.lines.some((l) => l.stops.includes(v.p.id) && carries(g, l.stops).some((c) => c.g === v.k && c.from === v.p.id)); out.push({ kind: 'pile', title: `${GOODS[v.k].name} is piling up at ${NAME(g, v.p.id)}`, text: served ? `${Math.floor(v.n)} are waiting. ${CARS[GOODS[v.k].car].name}s would take them away.` : `${Math.floor(v.n)} are waiting, and no line takes them to a buyer yet.`, place: v.p.id, good: v.k }); }
  const idle = g.trains.find((t) => t.empty >= 3); if (idle && idle !== lost) out.push({ kind: 'idle', title: `${idle.name || ENGINE[idle.engine].name} runs empty`, text: 'Its last trips had nothing on board. Its wagons may not suit the line.', train: idle.id, line: idle.line });
  for (const l of g.s.lines) if (!g.trains.some((t) => t.line === l.id)) { out.push({ kind: 'empty', title: `${l.name} has no train`, text: 'A line without a train is only a plan.', line: l.id }); break; }
  return out;
}
/** Buyers of a good that can be reached, best payer first. */
export function buyers(g: Game, good: string, from: number): Place[] { return g.s.places.filter((p) => p.id !== from && g.wants(p).has(good)).sort((a, b) => g.price(good, from, b.id, 1) - g.price(good, from, a.id, 1)); }
export const steepWord = (v: number): string => (v < 0.05 ? 'Level' : v < 0.13 ? 'Gentle' : v < 0.24 ? 'Steep' : 'Very steep');
export const miles = (n: number): string => { const v = Math.round(n); return `${v} mile${v === 1 ? '' : 's'}`; };
export const inShed = (t: Train): boolean => t.phase !== 'run' && t.slot === SHED;
export const isStation = (g: Game, seg: number): boolean => g.net.segs.get(seg)?.type === STATION;
