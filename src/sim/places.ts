import { ENGINES } from './goods.ts';

export const TIERS = ['Halt', 'Village', 'Market town', 'City'] as const;
export type Need = [good: string, amount: number];
/** What a place makes from nothing, or from something it is brought. `from` lists what goes in for one unit out. */
export interface Trade { out: string; rate: number; from?: string[]; /** The size of place that can do it. */ tier?: number }
export interface PlaceSpec {
  id: number; name: string; x: number; y: number;
  /** The task, stage or happening that puts it on the map. */
  stage: number; after?: string;
  tier: number; trades: Trade[];
  /** What it needs to grow to village, market town and city. */
  grow: [Need[], Need[], Need[]];
  look: Look; line: string; keeper?: string;
}
export type Look = 'dairy' | 'creamery' | 'town' | 'farm' | 'mill' | 'bakery' | 'wood' | 'saw' | 'sheep' | 'weave' | 'orchard' | 'mine' | 'quarry' | 'kiln' | 'spa' | 'pass' | 'ice' | 'harbour' | 'salt' | 'smoke' | 'peat' | 'reed' | 'copper' | 'bell' | 'glass' | 'bees' | 'tea' | 'pottery' | 'cider' | 'garden' | 'paper' | 'toys' | 'clock';

const P = (id: number, name: string, x: number, y: number, stage: number, tier: number, look: Look, trades: Trade[], grow: PlaceSpec['grow'], line: string, keeper?: string, after?: string): PlaceSpec => ({ id, name, x, y, stage, tier, look, trades, grow, line, keeper, after });

/** The first valley, from the two villages at the start to the halt under the pass. */
export const VALLEY: PlaceSpec[] = [
  P(0, 'Pottle End', 43, 49, 1, 0, 'dairy', [{ out: 'milk', rate: 14 }], [[['cheese', 14]], [['bread', 50], ['planks', 40], ['people', 90]], [['cloth', 90], ['bricks', 100], ['jam', 90], ['people', 260]]], 'Twelve cows and a gate. The milk is the best in the Vale.', 'osric'),
  P(1, 'Churnley', 33, 42, 1, 0, 'creamery', [{ out: 'cheese', rate: 9, from: ['milk'] }], [[['milk', 24]], [['flour', 50], ['wool', 40], ['people', 90]], [['coal', 120], ['cloth', 90], ['bread', 120], ['people', 260]]], 'The creamery has stood empty since the trains stopped. The vats still shine.', 'ignatius'),
  P(2, 'Larkwater', 42, 33, 1, 1, 'town', [{ out: 'tonic', rate: 4, tier: 3 }], [[], [['milk', 45], ['cheese', 45], ['people', 50]], [['bread', 140], ['planks', 120], ['cloth', 110], ['coal', 140], ['bricks', 140], ['people', 420]]], 'A riverside village with a market square far too big for it.', 'mabel', 'larkwater'),
  P(3, 'Barley Stoop', 7, 48, 2, 0, 'farm', [{ out: 'grain', rate: 15 }], [[['cheese', 30], ['milk', 30]], [['bread', 60], ['planks', 50], ['people', 90]], [['jam', 90], ['bricks', 110], ['cloth', 90], ['people', 260]]], 'Fields to the edge of the table. Harvest comes in autumn, all at once.', 'juniper'),
  P(4, 'Tumble Mill', 15, 37, 2, 0, 'mill', [{ out: 'flour', rate: 12, from: ['grain'] }], [[['grain', 45]], [['cheese', 50], ['timber', 50], ['people', 90]], [['coal', 120], ['stone', 120], ['cloth', 90], ['people', 260]]], 'The mill turns in any breeze and creaks in every other one.', 'tam'),
  P(5, 'Crumpet Green', 26, 26, 2, 1, 'bakery', [{ out: 'bread', rate: 9, from: ['flour'] }, { out: 'jam', rate: 8, from: ['plums'], tier: 2 }], [[], [['flour', 70], ['milk', 60], ['people', 80]], [['coal', 130], ['planks', 120], ['jam', 100], ['people', 340]]], 'You can smell it before you can see it.', 'odette'),
  P(6, 'Hollow Oak', 51, 8, 3, 0, 'wood', [{ out: 'timber', rate: 15 }], [[['bread', 45]], [['cheese', 60], ['cloth', 50], ['people', 90]], [['jam', 100], ['bricks', 120], ['coal', 120], ['people', 260]]], 'A halt among very big trees and very small people.', 'rowan'),
  P(7, 'Sawyer\'s Rest', 41, 15, 3, 0, 'saw', [{ out: 'planks', rate: 10, from: ['timber'] }], [[['timber', 50]], [['bread', 70], ['cheese', 60], ['people', 90]], [['coal', 130], ['cloth', 100], ['stone', 120], ['people', 260]]], 'The saws sing all day. Nobody here can hear you properly.'),
  P(8, 'Wether Fell', 31, 15, 3, 0, 'sheep', [{ out: 'wool', rate: 13 }], [[['bread', 40], ['milk', 40]], [['planks', 60], ['jam', 40], ['people', 90]], [['bricks', 120], ['coal', 120], ['cloth', 100], ['people', 260]]], 'Four hundred sheep and a view. The line up is steep.', 'rowan'),
  P(9, 'Bobbinworth', 13, 26, 3, 0, 'weave', [{ out: 'cloth', rate: 9, from: ['wool'] }], [[['wool', 45]], [['flour', 60], ['planks', 60], ['people', 90]], [['coal', 130], ['bricks', 120], ['jam', 100], ['people', 260]]], 'The looms are waiting. So is everyone who works them.', 'hazel', 'bobbinworth'),
  P(10, 'Damson End', 51, 42, 3, 0, 'orchard', [{ out: 'plums', rate: 14 }], [[['milk', 40], ['planks', 30]], [['bread', 70], ['cloth', 50], ['people', 90]], [['bricks', 120], ['coal', 120], ['jam', 100], ['people', 260]]], 'Plums in summer and autumn. The rest of the year, pruning and gossip.', 'juniper', 'damson'),
  P(11, 'Cold Kettle', 5, 9, 4, 0, 'mine', [{ out: 'coal', rate: 15 }], [[['bread', 60], ['cheese', 50]], [['planks', 80], ['cloth', 60], ['people', 100]], [['bricks', 130], ['jam', 110], ['stone', 120], ['people', 280]]], 'A mine behind the ridge, and the only pub for miles.', 'hester'),
  P(12, 'Grindle', 15, 4, 4, 0, 'quarry', [{ out: 'stone', rate: 13 }], [[['bread', 60], ['timber', 50]], [['jam', 60], ['coal', 80], ['people', 100]], [['bricks', 130], ['cloth', 110], ['planks', 130], ['people', 280]]], 'They have been digging the same hole for two hundred years. It is a very good hole.', 'hester'),
  P(13, 'Redkiln', 3, 29, 4, 0, 'kiln', [{ out: 'bricks', rate: 9, from: ['coal'] }], [[['coal', 55]], [['timber', 80], ['bread', 80], ['people', 100]], [['stone', 130], ['cloth', 110], ['jam', 110], ['people', 280]]], 'Clay underfoot, clay on the door handles. All it lacks is coal.', 'tam', 'redkiln'),
  P(14, 'Bellwether', 42, 4, 5, 1, 'spa', [{ out: 'tonic', rate: 9 }], [[], [['jam', 70], ['cloth', 70], ['people', 160]], [['bricks', 150], ['coal', 150], ['bread', 150], ['people', 480]]], 'People come for the waters and stay for the biscuits.', 'percival'),
  P(15, 'Last Lamp', 31, 3, 5, 0, 'pass', [], [[['coal', 60], ['bread', 60]], [['tonic', 60], ['planks', 90], ['people', 120]], [['cloth', 130], ['bricks', 150], ['jam', 120], ['people', 300]]], 'One house, one lamp, and the mountain.', 'nils'),
];
export const engineOpens = (stage: number): string[] => ENGINES.filter((e) => e.opens === stage).map((e) => e.id);
