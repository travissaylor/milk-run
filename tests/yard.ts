import { Land, padLevel, type LandKind } from '../src/sim/land.ts';
import { LINE, Net, STATION, type Seg } from '../src/sim/net.ts';
import { build, planTrack, RATES, type Plan, type PlanWorld } from '../src/sim/plan.ts';
import { rand, randInt, type Seeded } from '../src/sim/rng.ts';
import { DT, Traffic, type Host, type Mover } from '../src/sim/traffic.ts';

/** A random railway: places, track with branches, passing places and doubled lines, and trains going round between them. */
export interface Yard { net: Net; land: Land; world: PlanWorld; traffic: Traffic; stops: Map<number, number[]>; at: Map<number, number>; seen: Map<number, number>; clock: { t: number }; rng: Seeded; places: { id: number; x: number; y: number; h: number; platforms: number }[] }

export function yard(seed: number, opts: { places: number; links: number; trains: number; /** Junctions close together, with most of the track between them doubled. */ tight?: boolean; /** Pieces of track close for a while and open again, as in a flood. */ floods?: boolean }): Yard {
  const rng: Seeded = { rng: seed * 7919 + 13 }, land = new Land(), kinds: LandKind[] = ['heath', 'wood', 'fen', 'lakes', 'terrace', 'dry'], kind = kinds[seed % kinds.length], t = { id: 0, tx: 0, ty: 0, kind, seed };
  const places: Yard['places'] = [];
  for (let tries = 0; places.length < opts.places && tries < 500; tries++) {
    const x = 6 + randInt(rng, 44), y = 6 + randInt(rng, 44);
    if (places.every((p) => Math.hypot(p.x - x, p.y - y) > 9)) places.push({ id: places.length, x, y, h: padLevel(t, x, y), platforms: 1 + randInt(rng, 3) });
  }
  land.add({ ...t, pads: places.map((p) => [p.x, p.y, p.h]) });
  const net = new Net(), world: PlanWorld = { land, net, spot: (i) => places[i], spots: places, open: () => true, can: { bridge: true, tunnel: true }, rates: RATES };
  const lay = (p: Plan | string) => { if (typeof p === 'object') build(world, p); };
  for (let i = 1; i < places.length; i++) { const near = places.slice(0, i).sort((a, b) => Math.hypot(a.x - places[i].x, a.y - places[i].y) - Math.hypot(b.x - places[i].x, b.y - places[i].y))[0]; lay(planTrack(world, { place: i }, { place: near.id }, 'gentle')); }
  const line = (): Seg | null => { const l = [...net.segs.values()].filter((s) => s.type === LINE); return l.length ? l[randInt(rng, l.length)] : null; };
  for (let i = 0; i < opts.links; i++) {
    const s = line(); if (!s) break;
    const busy = opts.tight ? [...net.nodes.values()].filter((n) => net.busy(n)) : [], by = busy.length ? busy[randInt(rng, busy.length)] : null, at = by ? [...net.segs.values()].find((q) => q.type === LINE && q.kinds.length > 6 && (q.a === by.id || q.b === by.id)) : undefined;
    if (by && at) { const k = 2 + randInt(rng, 5), jj = net.joinSpot(at, at.a === by.id ? k : at.kinds.length - k); if (jj >= 0) { lay(planTrack(world, { place: randInt(rng, places.length) }, { seg: at.id, i: jj }, 'mine')); continue; } }
    const j = net.joinSpot(s, randInt(rng, s.kinds.length)); const to = randInt(rng, places.length);
    if (rand(rng) < 0.65 && j >= 0) lay(planTrack(world, { place: to }, { seg: s.id, i: j }, 'mine')); else lay(planTrack(world, { place: to }, { place: randInt(rng, places.length) }, 'cheap'));
  }
  for (let i = 0; i < opts.links * (opts.tight ? 3 : 1); i++) { const s = line(); if (!s) break; if (rand(rng) < (opts.tight ? 0.1 : 0.6)) { const k = net.loopSpot(s, randInt(rng, s.kinds.length)); if (k >= 0) net.addLoop(s, k); } else { s.double = true; net.version++; } }

  const stops = new Map<number, number[]>(), at = new Map<number, number>(), seen = new Map<number, number>(), work = new Map<number, number>(), clock = { t: 0 };
  const host: Host = {
    target: (m) => { const l = stops.get(m.id)!; return l.length > 1 ? l[at.get(m.id)! % l.length] : -1; },
    top: (m) => 0.8 + (m.id % 5) * 0.4, accel: () => 0.7, climb: (m) => 2 + (m.id % 4), pace: () => 1, turn: (m) => (m.id % 3 ? 2 : 0),
    platforms: (p) => places[p].platforms, box: (p) => (p + seed) % 2 === 0, closed: (s) => !!opts.floods && s.type !== STATION && (s.id * 7 + Math.floor(clock.t / 35) * 13 + seed) % 6 === 0, arrive: (m) => { work.set(m.id, 0.5 + (m.id % 7)); seen.set(m.id, clock.t); },
    load: (m, dt) => { const w = work.get(m.id)! - dt; work.set(m.id, w); if (w > 0) return false; at.set(m.id, at.get(m.id)! + 1); return true; },
  };
  const traffic = new Traffic(net, host), linked = places.filter((p) => net.station.has(p.id));
  for (let i = 0; i < opts.trains && linked.length > 1; i++) {
    const n = 2 + randInt(rng, Math.min(4, linked.length - 1)), list: number[] = [];
    for (let tries = 0; list.length < n && tries < 40; tries++) { const p = linked[randInt(rng, linked.length)].id; if (list[list.length - 1] !== p && (!list.length || traffic.route(list[list.length - 1], p, false))) list.push(p); }
    if (list[0] === list[list.length - 1]) list.pop();
    if (list.length < 2 || !traffic.route(list[list.length - 1], list[0], false)) continue;
    const m: Mover = { id: i, len: 1.3 + randInt(rng, 7) * 0.52, phase: 'off', path: [], auth: 0, got: 0, s: 0, v: 0, place: -1, slot: 0, rev: false, turning: 0, wait: 0, why: null };
    stops.set(i, list); at.set(i, 0); seen.set(i, 0); traffic.trains.push(m); traffic.put(m, list[randInt(rng, list.length)]);
  }
  return { net, land, world, traffic, stops, at, seen, clock, rng, places };
}

/** Looks for two trains on the same piece of track. Returns a description, or nothing. */
export function clash(y: Yard): string {
  const on = new Map<string, { a: number; b: number; id: number }[]>();
  for (const t of y.traffic.trains) {
    if (t.phase !== 'run') continue;
    let base = 0;
    for (const st of t.path) {
      const s = y.net.segs.get(st.seg)!, a = Math.max(0, t.s - t.len - base), b = Math.min(s.len, t.s - base); base += s.len;
      if (b <= a + 0.31 || s.type === STATION) continue;
      const lane = s.double || s.type === 1, k = lane ? `${s.id}${st.rev ? 'r' : 'f'}` : `${s.id}`, list = on.get(k) ?? []; on.set(k, list);
      for (const o of list) if (!lane || (a < o.b && o.a < b)) return `trains ${o.id} and ${t.id} meet on track ${k}`;
      list.push({ a, b, id: t.id });
    }
  }
  const knot = y.traffic.tangled() || y.traffic.astride() || (y.traffic.rescued ? 'a train had to be fetched' : ''); if (knot) return knot;
  // The same from where the trains are, whatever the books say.
  const over = new Map<number, number[]>();
  for (const t of y.traffic.trains) { if (t.phase !== 'run') continue; let at = 0; for (let i = 0; i < t.path.length - 1; i++) { at += y.net.segs.get(t.path[i].seg)!.len; if (t.s > at + 0.35 && t.s - t.len < at - 0.35) { const n = y.net.nodes.get(y.traffic.exit(t.path[i]))!; if (!y.net.busy(n)) continue; const l = over.get(n.id) ?? []; l.push(t.id); over.set(n.id, l); if (n.place >= 0 && !y.traffic.host.box(n.place) && l.length > 1) return `trains ${l} stand on the points at ${n.place}`; if (i >= t.got) return `train ${t.id} is on a junction it was never given`; } } }
  const slots = new Map<string, number>();
  for (const t of y.traffic.trains) if (t.phase !== 'run' && t.phase !== 'off' && t.slot < 101) { const k = `${t.place}:${t.slot}`; if (slots.has(k)) return `trains ${slots.get(k)} and ${t.id} share platform ${k}`; slots.set(k, t.id); }
  return '';
}

/** Runs the trains and returns what went wrong, if anything. */
export function run(y: Yard, seconds: number, patience: number, each?: (tick: number) => void): string {
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    y.clock.t += DT; each?.(i); y.traffic.step();
    if (i % 5 === 0) { const c = clash(y); if (c) return `${c} at ${y.clock.t.toFixed(1)}`; }
    if (i % 50 === 0) for (const t of y.traffic.trains) if (y.clock.t - y.seen.get(t.id)! > patience) return `train ${t.id} has not arrived anywhere for ${patience} s (${t.phase}, ${JSON.stringify(t.why)})`;
  }
  return '';
}

/** Changes the track while trains are on it: branches, passing places, doubling and removal. */
export function meddle(y: Yard): void {
  const { net, rng, world, traffic } = y, lines = [...net.segs.values()].filter((s) => s.type !== STATION); if (!lines.length) return;
  const s = lines[randInt(rng, lines.length)], marks = traffic.mark(), what = rand(rng);
  if (what < 0.25) { const k = net.loopSpot(s, randInt(rng, s.kinds.length)); if (k >= 0) net.addLoop(s, k); }
  else if (what < 0.4) { if (s.type === LINE) { s.double = !s.double; net.version++; } }
  else if (what < 0.7) net.remove(s);
  else { const j = net.joinSpot(s, randInt(rng, s.kinds.length)), p = j < 0 ? 'none' : planTrack(world, { place: randInt(rng, y.places.length) }, { seg: s.id, i: j }, 'cheap'); if (typeof p === 'object') build(world, p); }
  traffic.settle(marks, (t) => y.stops.get(t.id)!.find((v) => net.station.has(v)) ?? -1);
}
