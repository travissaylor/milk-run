import { expect, test } from 'vitest';
import { saved, takings, watch } from './players.ts';

test('an expert is faster than a sensible player, and a careless one is slower but still gets on', () => {
  const quick = watch('expert', 1, 1.25), calm = watch('sensible', 2, 1.25), rash = watch('careless', 1, 1.25);
  expect(quick.stageAt[3]).toBeLessThan(calm.stageAt[3]); expect(calm.stageAt[3]).toBeLessThan(75); expect(rash.stageAt[2]).toBeGreaterThan(calm.stageAt[2]); expect(rash.stageAt[2]).toBeLessThan(60); expect(rash.stageAt[3]).toBeUndefined();
  expect(takings(calm)).toBeGreaterThan(takings(rash) * 1.5); expect(rash.game.s.cash).toBeGreaterThan(-100);
});
test('a player who only ever buys one more train never gets out of the first stage', () => { const r = watch('repeater', 1, 2); expect(r.game.s.stage).toBe(1); expect(r.game.trains.length).toBeGreaterThan(3); });
test('the same from the second stage on', () => { const again = watch('repeater', 1, 1, saved(2)), wise = watch('sensible', 1, 1, saved(2)); expect(again.game.s.stage).toBe(2); expect(wise.game.s.stage).toBeGreaterThan(2); expect(takings(wise)).toBeGreaterThan(takings(again) * 2); });
