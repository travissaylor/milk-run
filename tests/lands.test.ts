import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { unpack } from '../src/save.ts';
import { Game } from '../src/sim/game.ts';
import { chooseRegion, goals } from '../src/sim/journey.ts';
import { LINE } from '../src/sim/net.ts';
import { KINDS, kindOf, TWISTS, type Twist } from '../src/sim/regions.ts';
import { pick, randInt } from '../src/sim/rng.ts';

const SAVE = readFileSync('tests/saves/stage5.txt', 'utf8');
/** A grown railway in the first valley, with the tunnel just finished. */
const ready = (): Game => { const g = new Game(unpack(SAVE)!.state); g.s.stage = 6; g.s.cash = 1e9; g.s.regionCards = []; g.net.version++; return g; };

/** Lays the cheapest track anyone could find from the railway to a place, the way a person would: from a station or from open track. */
function join(g: Game, id: number): string | null {
  const to = g.specOf(id), ends = g.s.places.filter((p) => g.net.station.has(p.id)).map((p) => ({ e: { place: p.id }, d: Math.hypot(g.specOf(p.id).x - to.x, g.specOf(p.id).y - to.y) })).sort((a, b) => a.d - b.d); let why = '';
  for (const { e } of ends.slice(0, 8)) for (const style of ['mine', 'gentle', 'cheap'] as const) { const p = g.plan(e, { place: id }, style); if (typeof p === 'string') { why = p; continue; } expect(g.buildTrack(p)).toBeNull(); return null; }
  // Hemmed in by what is there already: start from open track instead.
  for (const s of [...g.net.segs.values()].filter((v) => v.type === LINE)) for (let i = 2; i < s.kinds.length - 1; i += 3) if (g.net.joinFits(s, i) && Math.hypot(s.pts[i * 2] - to.x, s.pts[i * 2 + 1] - to.y) < 40) { const p = g.plan({ seg: s.id, i }, { place: id }, 'mine'); if (typeof p !== 'string') { expect(g.buildTrack(p)).toBeNull(); return null; } }
  return why;
}

test.each(Array.from({ length: 40 }, (_, i) => i + 1))('every place in every land can be joined to the railway, journey %i', (seed) => {
  const g = ready(), r = { rng: seed * 101 }, order = KINDS.slice(); for (let i = order.length - 1; i > 0; i--) { const j = randInt(r, i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  for (const [n, kind] of order.entries()) {
    const twists: Twist[] = [kindOf(kind).twist]; if (n > 4) twists.push(pick(r, (Object.keys(TWISTS) as Twist[]).filter((t) => t !== twists[0])));
    g.s.regionCards = [{ kind, seed: randInt(r, 1e6), name: kindOf(kind).names[0], twists, goods: [] }]; expect(goals(g)).toHaveLength(3); const land = chooseRegion(g, 0)!; expect(goals(g)).toHaveLength(3);
    expect(land.places).toHaveLength(6); for (const p of land.places) expect(join(g, p.id), `${land.name} (${twists}), ${p.name}`).toBeNull();
  }
});
