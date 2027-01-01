import { expect, test } from 'vitest';
import { CIVIC, HOMES, SITE, STATION, WORKS } from '../src/render/buildings.ts';
import { DECO } from '../src/render/deco.ts';
import { CAR_MODELS, ENGINE_MODELS, hatSpot, LOADS } from '../src/render/engines.ts';
import { kit } from '../src/render/kit.ts';
import { EMBLEM, GOOD, HATS, known, thing } from '../src/render/things.ts';
import { PAINT_NAMES, PAINTS } from '../src/render/trains.ts';
import { FEATS } from '../src/sim/feats.ts';
import { CAR_IDS, ENGINES, GOODS } from '../src/sim/goods.ts';
import { IDEAS } from '../src/sim/ideas.ts';
import { HAPS } from '../src/sim/journey.ts';
import { PEOPLE } from '../src/sim/people.ts';
import { VALLEY } from '../src/sim/places.ts';
import { STAGES } from '../src/sim/stages.ts';
import { WARES } from '../src/sim/pedlar.ts';

const solid = (g: { getAttribute(n: string): { count: number; array: ArrayLike<number> } }): boolean => { const p = g.getAttribute('position'); return p.count > 0 && Array.from(p.array).every(Number.isFinite); };

test('every model can be built', () => {
  for (const [k, g] of Object.entries({ ...CIVIC, ...STATION, ...CAR_MODELS, ...LOADS, SITE })) expect(solid(g), k).toBe(true);
  for (const h of HOMES) expect(solid(h)).toBe(true);
  for (const [k, w] of Object.entries(WORKS)) expect(solid(w.still), k).toBe(true);
  for (const [k, f] of Object.entries({ ...DECO, ...EMBLEM, ...GOOD, ...HATS })) expect(solid(kit(f)), k).toBe(true);
  for (const e of ENGINES) { expect(solid(ENGINE_MODELS[e.id].body), e.id).toBe(true); expect(hatSpot(e.id).every(Number.isFinite), e.id).toBe(true); }
});

test('everything the game names has a picture', () => {
  for (const c of CAR_IDS) expect(CAR_MODELS[c], c).toBeTruthy();
  for (const p of VALLEY) expect(WORKS[p.look], p.name).toBeTruthy();
  for (const id of [...FEATS.map((f) => f.icon), ...IDEAS.map((i) => i.icon), ...HAPS.map((h) => h.icon), ...Object.keys(GOODS)]) { expect(known(id), id).toBe(true); expect(solid(thing(id)), id).toBe(true); }
  const gifts = [...PEOPLE.flatMap((p) => p.letters.map((l) => l.gift)), ...FEATS.map((f) => f.gift), ...STAGES.flatMap((s) => s.project.bonus ?? []), ...WARES.map((w) => w.id)].filter((v): v is string => !!v);
  for (const v of gifts) { const [kind, a] = v.split(':'); if (kind === 'hat') expect(HATS[a], v).toBeTruthy(); if (kind === 'deco') expect(DECO[a], v).toBeTruthy(); if (kind === 'paint' && a !== 'gold') expect(PAINTS[+a], v).toBeTruthy(); }
  expect(PAINTS.length).toBe(PAINT_NAMES.length); for (const s of STAGES) expect(DECO[s.project.deco], s.project.deco).toBeTruthy();
});
