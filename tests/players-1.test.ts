import { expect, test } from 'vitest';
import { saved, takings, watch } from './players.ts';

test('a sensible player always has something new within ten minutes, and the stages come at a steady pace', () => {
  const r = watch('sensible', 1, 2.25); expect(r.gap).toBeLessThan(10); expect(r.stageAt[2]).toBeGreaterThan(12); expect(r.stageAt[2]).toBeLessThan(35); expect(r.stageAt[3]).toBeLessThan(90); expect(r.stageAt[4]).toBeLessThan(135);
  // Money stays worth having: never more than about half an hour of takings in the purse.
  for (const q of r.rows) if (q.t > 20) expect(q.cash, `minute ${q.t}`).toBeLessThan(Math.max(3000, q.income * 30));
});
test('late in the valley, a player who only adds trains falls far behind one who keeps planning', () => {
  const again = watch('repeater', 1, 0.9, saved(5)), wise = watch('sensible', 1, 0.9, saved(5)); expect(again.game.trains.length).toBeGreaterThan(wise.game.trains.length); expect(takings(wise)).toBeGreaterThan(takings(again) * 1.5);
});
