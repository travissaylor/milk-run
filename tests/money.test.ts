import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { unpack } from '../src/save.ts';
import { Game } from '../src/sim/game.ts';
import { LINE, LOOP, STATION } from '../src/sim/net.ts';
import { rand, randInt } from '../src/sim/rng.ts';

test('track that is laid and taken up again never leaves more money than before, whatever ideas were picked', () => {
  const g = new Game(unpack(readFileSync('tests/saves/stage5.txt', 'utf8'))!.state), r = { rng: 9 }, line = () => [...g.net.segs.values()].filter((s) => s.type !== STATION); let laid = 0, loops = 0;
  const clear = () => { for (let s = line(); s.length; s = line()) { const loop = s.find((v) => v.type === LOOP); g.removeTrack((loop ?? s[randInt(r, s.length)]).id); } };
  for (const t of [...g.trains]) g.sellTrain(t.id); clear(); expect(g.net.segs.size).toBe(0);
  for (const ideas of [[], ['reuse'], ['reuse', 'surveyor'], ['surveyor', 'surveyor'], ['reuse', 'surveyor', 'surveyor']]) for (let n = 0; n < 12; n++) {
    g.s.ideas = [...ideas]; g.s.cash = 1e6; const P = g.s.places;
    for (let i = 0; i < 5; i++) { const p = g.plan({ place: P[randInt(r, P.length)].id }, { place: P[randInt(r, P.length)].id }, 'mine'); if (typeof p === 'object' && !g.buildTrack(p)) laid++; }
    for (const s of line()) { if (rand(r) < 0.3 && s.type === LINE && !g.addLoop(s.id, randInt(r, s.kinds.length))) loops++; else if (rand(r) < 0.3) g.double(s.id); } clear();
    expect(g.net.segs.size).toBe(0); expect(g.s.cash, ideas.join()).toBeLessThanOrEqual(1e6);
  }
  expect(laid).toBeGreaterThan(100); expect(loops).toBeGreaterThan(20);
});
