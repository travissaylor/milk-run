import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { unpack } from '../src/save.ts';
import { Game } from '../src/sim/game.ts';
import { goals } from '../src/sim/journey.ts';
import { overview, suggest } from '../src/ui/advice.ts';
import { play, type Kind, type Report } from '../tools/bots/bot.ts';

export const saved = (stage: 2 | 5): Game => new Game(unpack(readFileSync(`tests/saves/stage${stage}.txt`, 'utf8'))!.state);
/** Plays for a while, and checks all the way that there are three things to want and that the advice makes sense. */
export function watch(kind: Kind, seed: number, hours: number, from?: Game): Report {
  const r = play(kind, seed, hours, { from, every: 1, stop: (g) => {
    if (g.s.tick % 50) return false; const list = goals(g); if (list.length !== 3) throw new Error(`${list.length} goals at minute ${g.time / 60}`);
    if (new Set(list.map((v) => v.text)).size < 3) throw new Error(`The same goal twice at minute ${g.time / 60}: ${list.map((v) => v.text).join(', ')}`);
    for (const v of list) if (!v.text || !v.tip || !(v.need > 0) || !(v.have >= 0)) throw new Error(`A goal nobody can read: ${JSON.stringify(v)}`);
    if (g.s.tick % 3000 === 0) { for (const v of overview(g)) if (!v.title || !v.text || /undefined|NaN/.test(v.title + v.text)) throw new Error(`Advice that makes no sense: ${JSON.stringify(v)}`); for (const l of g.s.lines.slice(0, 4)) expect(suggest(g, l.stops).cars.length).toBeGreaterThan(0); }
    return false;
  } });
  expect(r.game.s.cash).not.toBeNaN(); return r;
}
/** Takings a minute over the last part of a run. */
export const takings = (r: Report, minutes = 20): number => { const l = r.rows.slice(-minutes); return l.reduce((v, q) => v + q.income, 0) / l.length; };
