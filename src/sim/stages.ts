import type { Game } from './game.ts';
import type { Need } from './places.ts';

export type Progress = [have: number, need: number];
/** Something to do next. `gives` lists what it opens. `place` is where to look. */
export interface Task { id: string; who: string; text: string; tip: string; place?: number; pay: number; gives?: string[]; /** What has to be carried, and where to if that matters. */ carry?: [good: string, to: number]; of(g: Game): Progress }
export interface Project { id: string; name: string; place: number; cash: number; goods: Need[]; text: string; deco: string }
export interface Stage { n: number; name: string; note: string; tasks: Task[]; grow: { text: string; place?: number; of(g: Game): Progress }; project: Project; done: string }

type Of = Task['of'] & { carry?: [string, number] };
const carrying = (f: Task['of'], carry: [string, number]): Of => Object.assign(f, { carry });
const link = (a: number, b: number) => (g: Game): Progress => [g.isOpen(b) && g.linked(a, b) ? 1 : 0, 1];
const anyLink = (b: number, from: number[]) => (g: Game): Progress => [g.isOpen(b) && from.some((a) => g.isOpen(a) && g.linked(a, b)) ? 1 : 0, 1];
const bring = (place: number, good: string, n: number): Of => carrying((g) => [g.s.count[`to:${place}:${good}`] ?? 0, n], [good, place]);
const sell = (good: string, n: number): Of => carrying((g) => [g.s.count[`got:${good}`] ?? 0, n], [good, -1]);
const count = (id: string, n: number) => (g: Game): Progress => [g.s.count[id] ?? 0, n];
const size = (place: number, t: number) => (g: Game): Progress => [g.isOpen(place) ? Math.min(g.at(place).tier, t) + (g.at(place).tier >= t ? 0 : g.progress(g.at(place)) * 0.99) : 0, t];
const towns = (tier: number, n: number) => (g: Game): Progress => [g.s.places.filter((p) => p.tier >= tier).length, n];
const T = (id: string, who: string, text: string, tip: string, of: Of, pay = 0, gives: string[] = [], place?: number): Task => ({ id, who, text, tip, of, pay, gives, place, carry: of.carry });

export const STAGES: Stage[] = [
  { n: 1, name: 'The First Mile', note: 'Two villages and a can of milk.', done: 'The clock on the tower has started. It is four minutes slow and nobody minds.',
    tasks: [
      T('track', 'mabel', 'Lay track from Pottle End to Churnley', 'Tap Track, then drag from one village to the other.', link(0, 1), 40, [], 0),
      T('line', 'mabel', 'Put a train on it', 'A line is a list of stops. Tap both villages, then choose a train.', (g) => [g.trains.some((t) => { const l = g.lineOf(t); return !!l && l.stops.includes(0) && l.stops.includes(1); }) ? 1 : 0, 1], 30, [], 1),
      T('milk', 'winnie', 'Bring 8 milk to Churnley', 'The train loads milk by itself, as long as it has a cool van.', bring(1, 'milk', 8), 30, [], 1),
      T('cheese', 'ignatius', 'Bring 8 cheese home to Pottle End', 'Cheese rides in a van. Churnley makes it from the milk you bring.', bring(0, 'cheese', 8), 60, ['open:larkwater'], 0),
      T('larkwater', 'mabel', 'Reach Larkwater', 'It is up by the river. You can branch off track you already have.', anyLink(2, [0, 1]), 90, ['coach'], 2),
      T('market', 'mabel', 'Sell 16 cheese in Larkwater', 'Buyers further away pay more.', bring(2, 'cheese', 16), 80, ['badger'], 2),
      T('village', 'osric', 'Help Pottle End grow into a village', 'Tap a place to see what it needs to grow.', size(0, 1), 80, ['jobs'], 0),
      T('riders', 'mabel', 'Carry 40 passengers', 'Villages have passengers. They ride in coaches and pay by the mile.', sell('people', 40), 100, ['platform'], 2),
      T('job', 'brass', 'Finish a job for somebody', 'Tap Jobs and pick one that fits what your trains already do.', count('jobs', 1), 100, ['bee']),
      T('pass', 'tam', 'Put in a passing place', 'Trains can only pass each other at stations and passing places. Tap a piece of track to add one.', count('loop', 1), 120, ['crane']),
      T('busy', 'winnie', 'Run four trains at once', 'If they start queueing, look at where. The answer may not be another train.', (g) => [g.trains.length, 4], 150, ['cool']),
    ],
    grow: { text: 'Larkwater becomes a market town', place: 2, of: size(2, 2) },
    project: { id: 'clock', name: 'The clock tower', place: 2, cash: 1500, goods: [['cheese', 60], ['milk', 60]], text: 'Larkwater wants a clock tower on the market square, with a feast for everyone who builds it.', deco: 'clock' } },
  { n: 2, name: 'Over the Water', note: 'Grain, flour and bread, and a river in the way.', done: 'The band played until the geese joined in. Then it played louder.',
    tasks: [
      T('barley', 'ivy', 'Reach Barley Stoop, across the Lark', 'Bridges cost more than plain track, so look for a narrow crossing.', anyLink(3, [0, 1, 2]), 200, ['plum'], 3),
      T('grain', 'juniper', 'Bring 30 grain to Tumble Mill', 'Grain travels in open wagons.', bring(4, 'grain', 30), 180, ['double', 'box'], 4),
      T('bread', 'tam', 'Bring 30 flour to Crumpet Green', 'The mill makes flour as long as it has grain.', bring(5, 'flour', 30), 220, ['shed'], 5),
      T('toast', 'odette', 'Sell 50 bread', 'Bread goes stale. Short, quick trips pay best.', sell('bread', 50), 260, ['mail']),
      T('mail', 'percival', 'Deliver 15 bags of mail', 'Market towns write letters to each other. They need a mail van.', sell('mail', 15), 260, ['table']),
      T('jobs4', 'brass', 'Finish four jobs', 'Take the ones that fit. Leaving one on the board costs nothing.', count('jobs', 4), 300, ['round']),
      T('five', 'mabel', 'Have four villages', 'Every place wants something different to grow.', towns(1, 4), 350, ['garden']),
      T('quick', 'winnie', 'Take $900 in one minute', 'Longer trips, fuller trains and less waiting all help.', (g) => [g.s.count['best'] ?? 0, 900], 400, ['stone']),
    ],
    grow: { text: 'Crumpet Green becomes a market town', place: 5, of: size(5, 2) },
    project: { id: 'band', name: 'The bandstand', place: 5, cash: 6000, goods: [['cheese', 120], ['flour', 120], ['milk', 100]], text: 'Crumpet Green has a band and nowhere to put it. Build a bandstand and feed the crowd.', deco: 'bandstand' } },
  { n: 3, name: 'The Tall Trees', note: 'Steep woods, sheep on the fell, and looms that have gone quiet.', done: 'Opening night. The curtain is Bobbinworth cloth and the stage is Sawyer\'s oak. Mabel cried in both acts.',
    tasks: [
      T('timber', 'rowan', 'Bring 40 timber to Sawyer\'s Rest', 'Timber is heavy. Heavy trains crawl on steep track, so look at the slope before you pay.', bring(7, 'timber', 40), 400, ['tunnel'], 7),
      T('planks', 'fitch', 'Sell 50 planks', 'The sawmill turns timber into planks. Growing villages want them.', sell('planks', 50), 450, ['swift']),
      T('wool', 'rowan', 'Bring 30 wool down from Wether Fell', 'The line up is steep. A gentle route costs more now and saves time on every trip.', sell('wool', 30), 450, ['open:bobbinworth'], 8),
      T('cloth', 'hazel', 'Bring 40 wool to Bobbinworth', 'The weavers have been waiting a long time.', bring(9, 'wool', 40), 500, ['ox'], 9),
      T('dress', 'hazel', 'Sell 60 cloth', 'Cloth is light and sells well a long way off.', sell('cloth', 60), 600, ['open:damson']),
      T('damson', 'juniper', 'Reach Damson End', 'Plums only ripen in summer and autumn.', anyLink(10, [0, 1, 2, 5]), 500, ['plough'], 10),
      T('jam', 'odette', 'Bring 40 plums to Crumpet Green', 'A market town can make jam. The plums will not wait.', bring(5, 'plums', 40), 700, ['inn'], 5),
      T('jobs10', 'brass', 'Finish ten jobs', 'People remember who helped.', count('jobs', 10), 800),
      T('rich', 'mabel', 'Take $2,600 in one minute', 'If a line is full, a better route or a second track does more than another train.', (g) => [g.s.count['best'] ?? 0, 2600], 1000),
    ],
    grow: { text: 'Have four market towns', of: towns(2, 4) },
    project: { id: 'play', name: 'The playhouse', place: 2, cash: 24000, goods: [['planks', 160], ['cloth', 140], ['jam', 60]], text: 'A playhouse for the whole Vale, in Larkwater. Oak for the stage, cloth for the curtain, jam for the interval.', deco: 'playhouse' } },
  { n: 4, name: 'Behind the Ridge', note: 'Coal, stone and brick on the far side of Kettle Ridge.', done: 'The town hall has forty windows. People keep going in just to look out.',
    tasks: [
      T('coal', 'hester', 'Bring 40 coal out of Cold Kettle', 'Over the ridge, round it or through it. All three can work.', sell('coal', 40), 1200, ['kettle'], 11),
      T('grindle', 'hester', 'Bring 40 stone out of Grindle', 'Stone is the heaviest load in the Vale.', sell('stone', 40), 1200, ['open:redkiln'], 12),
      T('bricks', 'tam', 'Bring 40 coal to Redkiln', 'No coal, no fire. No fire, no bricks.', bring(13, 'coal', 40), 1400, [], 13),
      T('build', 'ivy', 'Sell 80 bricks', 'Every town that wants to be a city wants bricks.', sell('bricks', 80), 1600, ['cap4']),
      T('mail4', 'percival', 'Deliver 200 bags of mail', 'Far-apart towns pay most for letters.', sell('mail', 200), 1800),
      T('towns7', 'mabel', 'Have seven market towns', 'Each one asks for goods from all over the Vale.', towns(2, 7), 2400),
      T('jobs20', 'brass', 'Finish twenty jobs', 'Some of these people have become friends.', count('jobs', 20), 2500),
      T('rich4', 'winnie', 'Take $6,500 in one minute', 'Find the slowest line and ask what it is waiting for.', (g) => [g.s.count['best'] ?? 0, 6500], 3000),
    ],
    grow: { text: 'Larkwater becomes a city', place: 2, of: size(2, 3) },
    project: { id: 'hall', name: 'The town hall', place: 2, cash: 80000, goods: [['bricks', 260], ['stone', 220], ['planks', 180]], text: 'Larkwater is a city and still holds its meetings in the waiting room. It needs a town hall.', deco: 'townhall' } },
  { n: 5, name: 'The Long Tunnel', note: 'One lamp, one mountain, and the wider country behind it.', done: 'Light at the other end. Nils says it has been there the whole time.',
    tasks: [
      T('waters', 'percival', 'Reach Bellwether', 'People come a long way for the waters, and long trips pay well.', anyLink(14, [2, 5, 6, 7]), 2500, ['lark'], 14),
      T('lamp', 'nils', 'Reach Last Lamp', 'The highest place in the Vale.', anyLink(15, [2, 5, 8, 12, 14]), 2500, [], 15),
      T('spa', 'gull', 'Carry 300 passengers to Bellwether', 'Fast trains and fair stops.', bring(14, 'people', 300), 4000, [], 14),
      T('tonic', 'gull', 'Sell 150 tonic water', 'It keeps for a while, but not for ever.', sell('tonic', 150), 4500),
      T('cities2', 'mabel', 'Have three cities', 'Cities pay more for everything they buy.', towns(3, 3), 7000),
      T('jobs32', 'brass', 'Finish thirty-two jobs', 'The board at the Co-op has your name on it. Literally.', count('jobs', 32), 6000),
      T('rich5', 'winnie', 'Take $12,000 in one minute', 'The whole Vale, running like a clock.', (g) => [g.s.count['best'] ?? 0, 12000], 8000),
    ],
    grow: { text: 'Last Lamp becomes a market town', place: 15, of: size(15, 2) },
    project: { id: 'tunnel', name: 'The Long Tunnel', place: 15, cash: 220000, goods: [['stone', 340], ['bricks', 340], ['planks', 260], ['coal', 300]], text: 'Through the mountain and out into the wider country. Hester knows how. She has been drawing it since she was six.', deco: 'tunnel' } },
];
/** What each unlock is called when it arrives, and the sentence that explains it. */
export const GIVES: Record<string, [name: string, text: string]> = {
  coach: ['Coaches', 'Villages have passengers now. A coach carries eight.'], jobs: ['The job board', 'People will ask you for favors. Pick the ones you like.'], badger: ['Badger', 'A hill engine. Slow, strong and stubborn.'], platform: ['More platforms', 'A second platform lets two trains load at once.'],
  bee: ['Bee', 'A little railcar. Quick, cheap, and never needs turning round.'], crane: ['Loading cranes', 'Trains spend much less time standing at the platform.'], box: ['Signal boxes', 'Trains no longer wait for each other at the points of a station, as long as their ways do not cross.'], cool: ['Ice houses', 'Milk and bread wait in the cool and keep their price.'],
  plum: ['Plum', 'A mixed traffic engine. Good at everything.'], double: ['Double track', 'Two tracks side by side, one for each direction.'], shed: ['Goods sheds', 'Leave goods at one line for another line to take on.'], mail: ['Mail vans', 'Market towns send letters. The further apart, the better they pay.'], table: ['Turntables', 'Engines turn round in a third of the time.'],
  round: ['Round trips', 'A line can run in a circle and never turn back.'], garden: ['Station gardens', 'A quarter more people come to the station.'], stone: ['Stone bridges', 'Floods close a wooden bridge. A stone one stays open.'],
  tunnel: ['Tunnels', 'Go through the hill and keep the track level.'], swift: ['Swift', 'A light express. Loves a straight, sulks on a hill.'], ox: ['Ox', 'Pulls seven heavy wagons and never complains.'], plough: ['Snow ploughs', 'A plough on the front clears the track for everyone behind.'], inn: ['Railway inns', 'Half as many people again will wait for a train.'],
  kettle: ['Kettle', 'A geared mountain engine. Slopes hardly slow her.'], cap4: ['Fourth platforms', 'The busiest stations can have four platforms.'], lark: ['Silver Lark', 'The express from the posters.'],
  well: ['Water tanks', 'Engines drink here before they cross dry country.'], twins: ['The Twins', 'Two engines on one frame.'], glow: ['Glowworm', 'A battery engine. Silent, and never thirsty.'], comet: ['Comet', 'A blue streak, for long straight lines.'],
};
export const UPS: Record<string, { name: string; text: string; cost: number; needs: string }> = {
  platform: { name: 'Platform', text: 'One more train can load here at the same time.', cost: 160, needs: 'platform' },
  box: { name: 'Signal box', text: 'Trains can come and go at the same time when their ways do not cross.', cost: 420, needs: 'box' },
  crane: { name: 'Loading crane', text: 'Loading and unloading here goes almost twice as fast.', cost: 280, needs: 'crane' },
  cool: { name: 'Ice house', text: 'Goods that spoil wait here without losing much.', cost: 240, needs: 'cool' },
  shed: { name: 'Goods shed', text: 'Goods can change trains here. Holds 40 more.', cost: 320, needs: 'shed' },
  table: { name: 'Turntable', text: 'Engines turn round here in a second.', cost: 260, needs: 'table' },
  garden: { name: 'Station garden', text: 'A quarter more passengers come here.', cost: 420, needs: 'garden' },
  inn: { name: 'Railway inn', text: 'Half as many people again will wait here.', cost: 1400, needs: 'inn' },
  well: { name: 'Water tank', text: 'Engines fill up here. They need it in dry country.', cost: 900, needs: 'well' },
};
