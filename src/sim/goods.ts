/** What trains carry. */
export type Car = 'open' | 'van' | 'cool' | 'coach' | 'mail' | 'diner' | 'big' | 'long' | 'chill' | 'sleeper';
export interface Good {
  id: string; name: string; car: Car;
  /** What a buyer pays for one, before distance and freshness. */
  price: number;
  /** Seconds until it is worth next to nothing. 0 keeps for ever. */
  life: number;
  weight: number;
  /** Seasons in which it is made at full rate. The rest of the year there is only what was kept. */
  season?: number[];
}
const g = (id: string, name: string, car: Car, price: number, life = 0, weight = 1, season?: number[]): Good => ({ id, name, car, price, life, weight, season });
export const SPRING = 0, SUMMER = 1, AUTUMN = 2, WINTER = 3;

export const GOODS: Record<string, Good> = Object.fromEntries([
  // The first valley
  g('milk', 'Milk', 'cool', 7, 110), g('cheese', 'Cheese', 'van', 13), g('grain', 'Grain', 'open', 8), g('flour', 'Flour', 'van', 14), g('bread', 'Bread', 'van', 21, 130),
  g('timber', 'Timber', 'open', 11, 0, 2), g('planks', 'Planks', 'open', 19, 0, 1.3), g('wool', 'Wool', 'van', 12, 0, 0.7), g('cloth', 'Cloth', 'van', 25, 0, 0.8),
  g('plums', 'Plums', 'cool', 15, 120, 1, [SUMMER, AUTUMN]), g('jam', 'Jam', 'van', 29), g('coal', 'Coal', 'open', 13, 0, 2), g('stone', 'Stone', 'open', 13, 0, 2.2), g('bricks', 'Bricks', 'open', 25, 0, 1.8),
  g('tonic', 'Tonic water', 'cool', 20, 240),
  // Over the pass
  g('ice', 'Ice', 'cool', 20, 130, 1.3), g('fish', 'Fish', 'cool', 25, 85), g('salt', 'Salt', 'open', 17, 0, 1.3), g('kippers', 'Kippers', 'van', 38), g('peat', 'Peat', 'open', 15, 0, 1.4), g('baskets', 'Baskets', 'van', 27, 0, 0.6), g('reeds', 'Reeds', 'open', 13, 0, 0.6),
  g('copper', 'Copper', 'open', 24, 0, 2), g('bells', 'Bells', 'van', 48, 0, 1.6), g('sand', 'Sand', 'open', 13, 0, 2), g('glass', 'Glass', 'van', 34, 0, 1.2), g('honey', 'Honey', 'van', 28, 0, 1, [SPRING, SUMMER]), g('tea', 'Tea', 'van', 34, 0, 0.6), g('clay', 'Clay', 'open', 13, 0, 1.8), g('pots', 'Pots', 'van', 32, 0, 1.2),
  g('apples', 'Apples', 'cool', 18, 200, 1, [AUTUMN, WINTER]), g('cider', 'Cider', 'van', 36, 0, 1.2), g('flowers', 'Flowers', 'cool', 26, 80, 0.4, [SPRING, SUMMER]), g('paper', 'Paper', 'van', 29, 0, 1.2), g('toys', 'Toys', 'van', 44, 0, 0.7), g('clocks', 'Clocks', 'van', 52, 0, 0.8), g('lace', 'Lace', 'van', 46, 0, 0.4),
  g('circus', 'Circus crates', 'open', 10, 0, 1.3),
  // People and letters
  g('people', 'Passengers', 'coach', 0, 0, 0.35), g('mail', 'Mail', 'mail', 0, 0, 0.4),
].map((v) => [v.id, v]));

export interface CarKind { id: Car; name: string; holds: number; cost: number; keep: number; carries: string; /** The simpler wagon whose goods it also takes. */ as?: Car }
/** `holds` is how many units fit in one, `keep` what it costs a minute. */
export const CARS: Record<Car, CarKind> = {
  cool: { id: 'cool', name: 'Cool van', holds: 4, cost: 45, keep: 0.9, carries: 'Milk, fruit and anything that spoils' },
  van: { id: 'van', name: 'Van', holds: 4, cost: 35, keep: 0.6, carries: 'Cheese, flour, bread, cloth and other dry goods' },
  open: { id: 'open', name: 'Open wagon', holds: 5, cost: 30, keep: 0.6, carries: 'Grain, timber, coal, stone and other rough goods' },
  coach: { id: 'coach', name: 'Coach', holds: 8, cost: 80, keep: 1.4, carries: 'Passengers' },
  mail: { id: 'mail', name: 'Mail van', holds: 6, cost: 120, keep: 1.4, carries: 'Letters and parcels' },
  diner: { id: 'diner', name: 'Dining car', holds: 0, cost: 420, keep: 2.4, carries: 'Soup. Passengers on this train pay 35% more' },
  big: { id: 'big', name: 'Big wagon', holds: 9, cost: 260, keep: 1.2, carries: 'Rough goods, nearly twice what an open wagon takes', as: 'open' },
  long: { id: 'long', name: 'Long van', holds: 7, cost: 340, keep: 1.1, carries: 'Dry goods, nearly twice what a van takes', as: 'van' },
  chill: { id: 'chill', name: 'Ice car', holds: 7, cost: 420, keep: 1.5, carries: 'Fresh goods, nearly twice what a cool van takes', as: 'cool' },
  sleeper: { id: 'sleeper', name: 'Sleeping car', holds: 5, cost: 900, keep: 2.6, carries: 'Five passengers who pay double beyond 30 miles', as: 'coach' },
};
/** The kind of goods a wagon is for: a big wagon does the work of an open one. */
export const kin = (c: Car): Car => CARS[c].as ?? c;
export const CAR_IDS: Car[] = ['cool', 'chill', 'van', 'long', 'open', 'big', 'coach', 'mail', 'diner', 'sleeper'];

export interface Engine {
  id: string; name: string; made: string; note: string;
  /** Cells a second on the flat, how much it pulls, how many wagons, and how much a slope slows it (less is better). */
  top: number; pull: number; cars: number; climb: number; accel: number;
  cost: number; keep: number;
  /** Seconds to turn round at the end of a line. */
  turn: number;
  /** Seats and other room on the engine itself. */
  own?: Partial<Record<Car, number>>;
  /** The stage that opens it. 0 is the start, 6 and up are over the pass. */
  opens: number; quiet?: boolean; dry?: boolean;
}
export const ENGINES: Engine[] = [
  { id: 'dot', name: 'Dot', made: 'Small tank engine', note: 'Willing, cheerful, easily tired by hills.', top: 1.2, pull: 15, cars: 3, climb: 6, accel: 0.55, cost: 120, keep: 3, turn: 3, opens: 0 },
  { id: 'badger', name: 'Badger', made: 'Hill tank engine', note: 'Short legs, stubborn, and very good on a slope.', top: 1.05, pull: 23, cars: 4, climb: 2.2, accel: 0.5, cost: 300, keep: 4.5, turn: 3, opens: 1 },
  { id: 'bee', name: 'Bee', made: 'Railcar', note: 'Carries eight in its own cabin and never needs turning round.', top: 1.8, pull: 8, cars: 1, climb: 4, accel: 1, cost: 380, keep: 3.5, turn: 0, own: { coach: 8 }, opens: 1 },
  { id: 'plum', name: 'Plum', made: 'Mixed traffic engine', note: 'Good at everything, and will tell you so.', top: 1.5, pull: 32, cars: 5, climb: 4.4, accel: 0.55, cost: 780, keep: 7, turn: 3, opens: 2 },
  { id: 'ox', name: 'Ox', made: 'Heavy goods engine', note: 'Slow to start, slow to stop, moves a mountain in between.', top: 1.1, pull: 66, cars: 7, climb: 3.2, accel: 0.3, cost: 1700, keep: 11, turn: 4, opens: 3 },
  { id: 'swift', name: 'Swift', made: 'Light express', note: 'Loves a straight. Sulks on a hill.', top: 2.3, pull: 24, cars: 4, climb: 7, accel: 0.75, cost: 1500, keep: 10, turn: 3, opens: 3 },
  { id: 'kettle', name: 'Kettle', made: 'Geared mountain engine', note: 'All her wheels bite. She climbs as if the hill were not there.', top: 0.98, pull: 48, cars: 6, climb: 0.5, accel: 0.45, cost: 2800, keep: 12, turn: 3, opens: 4 },
  { id: 'lark', name: 'Silver Lark', made: 'Express engine', note: 'The fast one from the posters. Wants long, gentle track.', top: 2.9, pull: 38, cars: 6, climb: 8, accel: 0.6, cost: 5600, keep: 20, turn: 4, opens: 5 },
  { id: 'twins', name: 'The Twins', made: 'Double engine', note: 'Two engines on one frame. They finish each other\'s whistles.', top: 1.3, pull: 100, cars: 7, climb: 1.9, accel: 0.4, cost: 9000, keep: 24, turn: 5, opens: 5 },
  { id: 'glow', name: 'Glowworm', made: 'Battery engine', note: 'Hums. Needs no water and wakes nobody at night.', top: 2.2, pull: 44, cars: 6, climb: 2.6, accel: 1.1, cost: 15000, keep: 22, turn: 0, quiet: true, dry: true, opens: 6 },
  { id: 'comet', name: 'Comet', made: 'Streamliner', note: 'A blue streak with a dining car attached.', top: 3.6, pull: 46, cars: 7, climb: 6, accel: 0.7, cost: 36000, keep: 40, turn: 4, opens: 7 },
  { id: 'mossy', name: 'Old Mossy', made: 'The engine from the woods', note: 'Sat under the ferns for forty years. Runs like a dream.', top: 1.6, pull: 40, cars: 5, climb: 2.4, accel: 0.6, cost: 0, keep: 4, turn: 3, opens: 99 },
];
export const ENGINE: Record<string, Engine> = Object.fromEntries(ENGINES.map((e) => [e.id, e]));

/** How long an engine and a wagon are on the track. */
export const ENGINE_LEN = 0.8, CAR_LEN = 0.52;
export const trainLen = (cars: number): number => ENGINE_LEN + cars * CAR_LEN;
