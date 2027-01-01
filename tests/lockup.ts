import { expect, test } from 'vitest';
import { meddle, run, yard } from './yard.ts';

/** Four files run a share of these each, so they go side by side. */
export function lockup(part: number): void {
  test(`trains on 500 random railways never meet and never lock up (part ${part + 1} of 4)`, () => {
    const wrong: string[] = []; let arrivals = 0;
    for (let n = 0; n < 500; n++) {
      const seed = part * 500 + n, y = yard(seed, { places: 3 + (seed % 7), links: 3 + (seed % 15), trains: 3 + (seed % 27) }), k = y.traffic.trains.length;
      const e = run(y, 320, 120 + k * 45); if (e) wrong.push(`${seed}: ${e}`);
      for (const a of y.at.values()) arrivals += a;
    }
    expect(wrong).toEqual([]);
    expect(arrivals).toBeGreaterThan(5000);
  });
  test(`trains never lock up where junctions lie close together (part ${part + 1} of 4)`, () => {
    const wrong: string[] = [];
    for (let n = 0; n < 75; n++) {
      const seed = 20000 + part * 75 + n, y = yard(seed, { places: 4 + (seed % 6), links: 6 + (seed % 15), trains: 8 + (seed % 27), tight: true });
      const e = run(y, 320, 120 + y.traffic.trains.length * 45); if (e) wrong.push(`${seed}: ${e}`);
    }
    expect(wrong).toEqual([]);
  });
  test(`floods that close track for a while never lock anything up (part ${part + 1} of 4)`, () => {
    const wrong: string[] = [];
    for (let n = 0; n < 60; n++) {
      const seed = 30000 + part * 60 + n, y = yard(seed, { places: 3 + (seed % 7), links: 4 + (seed % 12), trains: 4 + (seed % 20), floods: true });
      const e = run(y, 400, 200 + y.traffic.trains.length * 60); if (e) wrong.push(`${seed}: ${e}`);
    }
    expect(wrong).toEqual([]);
  });
  test(`changing the track under running trains never breaks anything (part ${part + 1} of 4)`, () => {
    const wrong: string[] = [];
    for (let n = 0; n < 60; n++) {
      const seed = 9000 + part * 60 + n, y = yard(seed, { places: 4 + (seed % 5), links: 6 + (seed % 9), trains: 6 + (seed % 14) });
      // Trains may be cut off for good here, so only collisions and crashes count.
      const e = run(y, 300, 1e9, (i) => { if (i % 137 === 136) meddle(y); }); if (e) wrong.push(`${seed}: ${e}`);
    }
    expect(wrong).toEqual([]);
  });
}
