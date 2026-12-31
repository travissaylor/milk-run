import { GOODS } from './goods.ts';
import { padLevel, spiral, TABLE, wildLevel, type LandKind, type Table } from './land.ts';
import { FAR_NAMES } from './people.ts';
import type { Need, PlaceSpec, Trade } from './places.ts';
import { pick, rand, randInt, type Seeded } from './rng.ts';
import type { Project } from './stages.ts';

export type Twist = 'snow' | 'tide' | 'soft' | 'thirst' | 'groves' | 'wind' | 'quiet' | 'fickle' | 'cap';
export const TWISTS: Record<Twist, { name: string; text: string; icon: string }> = {
  snow: { name: 'Snowbound', text: 'Snow settles on the track all year. A plough clears it for everyone behind.', icon: 'snow' },
  tide: { name: 'Tides', text: 'Twice a day the sea covers low track. Build high, or work around it.', icon: 'wave' },
  soft: { name: 'Soft ground', text: 'Heavy trains sink and crawl, except on bridges. Send light ones, or build on piles.', icon: 'mud' },
  thirst: { name: 'Dry country', text: 'Engines lose half their speed without a water tank on the way. Glowworm does not drink.', icon: 'drop' },
  groves: { name: 'Old groves', text: 'The thick woods are protected. Track must go round them.', icon: 'tree' },
  wind: { name: 'High winds', text: 'Trains creep over wooden bridges. Stone ones have walls.', icon: 'wind' },
  quiet: { name: 'Quiet nights', text: 'No train leaves a station here at night, unless it is a silent one.', icon: 'moon' },
  fickle: { name: 'Changing fashions', text: 'Each season one good is all the rage here and the others sell for less.', icon: 'swap' },
  cap: { name: 'Narrow ledges', text: 'Stations here have room for two platforms and no more.', icon: 'platform' },
};
interface Kind { twist: Twist; names: string[]; land: string; places: string[]; work: [name: string, deco: string, text: string]; hub: string; chain: [look: PlaceSpec['look'], out: string, rate: number, from?: string][]; colors: [string, string]; job: string }
const K: Record<Exclude<LandKind, 'valley'>, Kind> = {
  snow: { twist: 'snow', names: ['Hoarfrost Fells', 'The White Shoulder', 'Upper Shiver'], land: 'High snowfields and blue shadows.', places: ['Icicle Row', 'Mittenham', 'Coldwater Cross', 'Stovepipe', 'Snowbell', 'Thaw', 'Little Shiver'], work: ['The ice palace', 'palace', 'Every winter they talk about it. This winter they mean it.'], hub: 'spa', chain: [['ice', 'ice', 11], ['toys', 'toys', 9, 'planks'], ['sheep', 'wool', 11], ['cider', 'cider', 8, 'apples'], ['orchard', 'apples', 10]], colors: ['#dfe8ef', '#5b7fa6'], job: 'Ice cutter' },
  coast: { twist: 'tide', names: ['Saltspray Coast', 'The Shingle', 'Lantern Bay'], land: 'Sand, gulls, and a tide that keeps its own timetable.', places: ['Pennywhistle Quay', 'Crabapple Cove', 'Saltings', 'Lobster Steps', 'Gullhaven', 'Barnacle End', 'Low Tide'], work: ['The lighthouse', 'lighthouse', 'Ships and trains both, home by the same light.'], hub: 'harbour', chain: [['salt', 'salt', 11], ['smoke', 'kippers', 9, 'fish'], ['harbour', 'fish', 12], ['glass', 'glass', 8, 'salt'], ['garden', 'flowers', 9]], colors: ['#33567c', '#f0e6cf'], job: 'Harbor master' },
  fen: { twist: 'soft', names: ['Sedge Levels', 'The Quaking Fen', 'Wending Marsh'], land: 'Reeds, mist and ground that gives a little.', places: ['Bulrush', 'Eelpie Stairs', 'Mistle Dyke', 'Heronsgate', 'Punt Hill', 'Soggy Bottom', 'Reedham Lode'], work: ['The great windpump', 'windpump', 'Eight sails. It will lift the whole fen by an inch.'], hub: 'town', chain: [['reed', 'reeds', 12], ['weave', 'baskets', 9, 'reeds'], ['peat', 'peat', 12], ['harbour', 'fish', 10], ['smoke', 'kippers', 8, 'fish']], colors: ['#5d6b3c', '#d9c48a'], job: 'Reed cutter' },
  dry: { twist: 'thirst', names: ['The Ochre Flats', 'Dusty Reach', 'Sunstruck Plain'], land: 'Red sand, long shadows and very little shade.', places: ['Lizard Halt', 'Coppertop', 'Mirage', 'Thirst', 'Glasshouse', 'Tumbleweed Fork', 'High Noon'], work: ['The sun clock', 'sundial', 'As tall as a church and never needs winding.'], hub: 'town', chain: [['quarry', 'sand', 13], ['glass', 'glass', 9, 'sand'], ['copper', 'copper', 11], ['bell', 'bells', 7, 'copper'], ['garden', 'flowers', 8]], colors: ['#c06a3a', '#f0dca8'], job: 'Glassblower' },
  wood: { twist: 'groves', names: ['The Elderwood', 'Greenmurk Forest', 'Thousand Oaks'], land: 'Trees older than the maps. Most of them are listed.', places: ['Mosswick', 'Acorn Junction', 'Fernhollow', 'Badger\'s Bridge', 'Toadstool', 'Barkway', 'Quiet Glade'], work: ['The treetop library', 'library', 'Paper from the wood, up in the wood, about the wood.'], hub: 'town', chain: [['wood', 'timber', 12], ['paper', 'paper', 9, 'timber'], ['bees', 'honey', 10], ['toys', 'toys', 8, 'planks'], ['orchard', 'apples', 9]], colors: ['#3f5f3a', '#d9a43a'], job: 'Paper maker' },
  canyon: { twist: 'wind', names: ['Echo Canyon', 'The Red Stairs', 'Whistling Gorge'], land: 'Deep red gorges with a wind that sings.', places: ['Halloo', 'Ledger Rock', 'Bellweather Gap', 'Overlook', 'Rattlestone', 'Eagle Steps', 'Long Drop'], work: ['The great bell', 'greatbell', 'Ring it once and hear it all afternoon.'], hub: 'town', chain: [['copper', 'copper', 12], ['bell', 'bells', 8, 'copper'], ['quarry', 'stone', 12], ['pottery', 'pots', 8, 'clay'], ['kiln', 'clay', 11]], colors: ['#8f3f2c', '#f0c98a'], job: 'Bell founder' },
  lakes: { twist: 'quiet', names: ['The Mirror Lakes', 'Hushwater', 'Seven Tarns'], land: 'Still water, early nights and light sleepers.', places: ['Lullaby', 'Reedsong', 'Tiptoe', 'Moorhen', 'Slumber Bay', 'Willow Landing', 'Hush'], work: ['The night garden', 'nightgarden', 'It opens at dusk, and it does not make a sound.'], hub: 'spa', chain: [['garden', 'flowers', 11], ['clock', 'clocks', 7, 'planks'], ['harbour', 'fish', 11], ['smoke', 'kippers', 8, 'fish'], ['bees', 'honey', 9]], colors: ['#41718a', '#e9dcb8'], job: 'Clockmaker' },
  heath: { twist: 'fickle', names: ['Purple Heath', 'Lacemoor', 'The Windy Tops'], land: 'Heather, big skies and strong opinions about hats.', places: ['Bonnet Hill', 'Lacey Green', 'Heatherwick', 'Ribbon Row', 'Vogue', 'Threadneedle', 'Larkrise'], work: ['The flower dome', 'dome', 'Glass on glass on glass, with the whole heath inside.'], hub: 'town', chain: [['sheep', 'wool', 12], ['weave', 'lace', 7, 'cloth'], ['bees', 'honey', 11], ['cider', 'cider', 8, 'apples'], ['orchard', 'apples', 10]], colors: ['#7d4f7a', '#f0d9e0'], job: 'Lace maker' },
  terrace: { twist: 'cap', names: ['The Tea Stairs', 'Cloudstep Hills', 'Ginger Terraces'], land: 'Green steps all the way up to the mist.', places: ['Steeping', 'Kettlewell', 'Saucer Ledge', 'Upper Pour', 'Potter\'s Shelf', 'Second Cup', 'Leafturn'], work: ['The tea house', 'teahouse', 'Nine floors, one view on each, and a different pot for every one.'], hub: 'town', chain: [['tea', 'tea', 10], ['pottery', 'pots', 9, 'clay'], ['kiln', 'clay', 12], ['garden', 'flowers', 9], ['paper', 'paper', 8, 'timber']], colors: ['#4d7a52', '#e7c36a'], job: 'Tea grower' },
};
export const KINDS = Object.keys(K) as Exclude<LandKind, 'valley'>[];
export const kindOf = (k: LandKind): Kind => K[k as 'snow'];

export interface Region { n: number; table: number; kind: Exclude<LandKind, 'valley'>; name: string; twists: Twist[]; person: { id: string; name: string; role: string; seed: number }; places: PlaceSpec[]; project: Project; }
export interface Card { kind: Exclude<LandKind, 'valley'>; seed: number; name: string; twists: Twist[]; goods: string[] }

/** Two or three tables to choose the next region from. Kinds not seen lately come first. */
export function cards(s: Seeded, had: Region[]): Card[] {
  const n = had.length, last = new Set(had.slice(-6).map((r) => r.kind)), pool = KINDS.filter((k) => !last.has(k)), out: Card[] = [];
  // The very first choice is always between three lands that play very differently.
  const from = n === 0 ? (['coast', 'snow', 'wood'] as const).slice() : pool;
  while (out.length < 3 && from.length) { const kind = from.splice(randInt(s, from.length), 1)[0], k = K[kind], seed = randInt(s, 1e6), used = had.filter((r) => r.kind === kind).length, twists: Twist[] = [k.twist]; if (n >= 6) { const others = (Object.keys(TWISTS) as Twist[]).filter((t) => t !== k.twist && t !== 'tide' && t !== 'groves'); twists.push(pick(s, others)); } out.push({ kind, seed, name: used < k.names.length ? k.names[used] : `${['New', 'Far', 'Outer', 'Lower'][used % 4]} ${k.names[used % k.names.length].replace(/^The /, '')}`, twists, goods: k.chain.slice(0, 3).map((c) => c[1]) }); }
  return out;
}
/** Lays out a region on the next free table: where its places are, what they make and what they want. */
export function makeRegion(card: Card, had: Region[], known: string[]): { region: Region; table: Table } {
  const n = had.length + 1, [tx, ty] = spiral(n), s: Seeded = { rng: card.seed + 17 }, k = K[card.kind], base = { id: n, tx, ty, kind: card.kind, seed: card.seed }, at: [number, number][] = [];
  const wild: Table = { ...base, pads: [] };
  for (let q = 0; q < 6; q++) { let best: [number, number] | null = null, bs = -1e9; for (let i = 0; i < 160; i++) { const x = tx * TABLE + 7 + randInt(s, TABLE - 14), y = ty * TABLE + 7 + randInt(s, TABLE - 14), h = wildLevel(wild, x, y); if (h < 0.3) continue; let near = 99; for (const [a, b] of at) near = Math.min(near, Math.hypot(a - x, b - y)); if (near < 13) continue; let rough = 0; for (const [a, b] of [[3, 0], [-3, 0], [0, 3], [0, -3]]) rough += Math.abs(wildLevel(wild, x + a, y + b) - h); const v = Math.min(near, 22) * 0.08 - rough * 0.5 - (q ? 0 : Math.hypot(x - (tx + 0.5) * TABLE, y - (ty + 0.5) * TABLE) * 0.1) + rand(s) * 0.4 + (card.kind === 'coast' && h < 0.8 ? 0.6 : 0); if (v > bs) { bs = v; best = [x, y]; } } if (best) at.push(best); }
  const names = [...k.places], used = new Set(had.flatMap((r) => r.places.map((p) => p.name))), name = () => { const v = names.splice(randInt(s, names.length), 1)[0] ?? 'Halt'; return used.has(v) ? `${['Upper', 'New', 'Lower', 'Far'][n % 4]} ${v}` : v; };
  const mine = k.chain.map((c) => c[1]), valley = ['bread', 'cheese', 'planks', 'cloth', 'jam', 'coal', 'bricks', 'tonic', 'milk', 'flour'], far = known.filter((g) => !mine.includes(g) && !valley.includes(g)), sized = (a: number) => Math.round((a * (1 + n * 0.05)) / 5) * 5;
  const want = (not: string[], list: string[], c: number, a: number): Need[] => { const from = list.filter((g) => !not.includes(g)), out: Need[] = []; while (out.length < c && from.length) out.push([from.splice(randInt(s, from.length), 1)[0], sized(a)]); return out; };
  const places = at.map(([x, y], i): PlaceSpec => {
    const c = i ? k.chain[i - 1] : null, trades: Trade[] = c ? [{ out: c[1], rate: c[2], from: c[3] ? [c[3]] : undefined }] : [], made = trades.map((t) => t.out), own = mine.filter((g) => GOODS[g]), seasonal = (g: string) => !!GOODS[g].season;
    const first: Need[] = c?.[3] ? [[c[3], sized(60)]] : want(made, valley.slice(0, 5), 2, 50), v2 = want([...made, ...first.map((f) => f[0])], valley, 2, 90), o2 = want([...made, ...first.map((f) => f[0])], own.filter((g) => !seasonal(g)), 1, 70), v3 = want([...made, ...v2.map((f) => f[0])], valley, 2, 170), f3 = want(made, far.length ? far.filter((g) => !seasonal(g)) : own.filter((g) => !seasonal(g)), 1, 120);
    return { id: n * 100 + i, name: name(), x, y, stage: 5 + n, tier: i ? 0 : 1, look: c ? c[0] : (k.hub as PlaceSpec['look']), trades, grow: [i ? first : [], [...v2, ...o2, ['people', sized(130)]], [...v3, ...f3, ['people', sized(420)]]], line: i ? `${GOODS[made[0]].name} from here goes a long way.` : k.land, keeper: `far${n}`, after: i > 3 ? `r${n}` : undefined };
  });
  const person = { id: `far${n}`, name: `${FAR_NAMES.first[(card.seed + n * 7) % FAR_NAMES.first.length]} ${FAR_NAMES.last[(card.seed * 3 + n * 5) % FAR_NAMES.last.length]}`, role: k.job, seed: card.seed };
  const goods: Need[] = [[k.chain[1][1], sized(180)], [k.chain[0][1], sized(200)], [valley[(card.seed + n) % 5], sized(240)], [far.length ? far[card.seed % far.length] : 'bricks', sized(160)]];
  const region: Region = { n, table: n, kind: card.kind, name: card.name, twists: card.twists, person, places, project: { id: `work${n}`, name: k.work[0], place: n * 100, cash: Math.round((260000 * Math.pow(1.28, n - 1)) / 5000) * 5000, goods, text: k.work[2], deco: k.work[1] } };
  return { region, table: { ...base, pads: places.map((p) => [p.x, p.y, padLevel(base, p.x, p.y)]) } };
}
