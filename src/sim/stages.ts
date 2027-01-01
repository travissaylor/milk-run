import type { Game } from './game.ts';
import type { Need } from './places.ts';

export type Progress = [have: number, need: number];
/** Something to do next. `gives` lists what it opens. `place` is where to look. */
export interface Task { id: string; who: string; text: string; tip: string; place?: number; pay: number; gives?: string[]; /** What has to be carried, and where to if that matters. */ carry?: [good: string, to: number]; of(g: Game): Progress }
export interface Project { id: string; name: string; place: number; cash: number; goods: Need[]; text: string; deco: string; /** What comes with each load that is complete, in the order they are finished. */ bonus?: string[] }
export interface Stage { n: number; name: string; note: string; tasks: Task[]; grow: { text: string; place?: number; of(g: Game): Progress }; project: Project; done: string }

type Of = Task['of'] & { carry?: [string, number] };
const carrying = (f: Task['of'], carry: [string, number]): Of => Object.assign(f, { carry });
const link = (a: number, b: number) => (g: Game): Progress => [g.isOpen(b) && g.linked(a, b) ? 1 : 0, 1];
const anyLink = (b: number, from: number[]) => (g: Game): Progress => [g.isOpen(b) && from.some((a) => g.isOpen(a) && g.linked(a, b)) ? 1 : 0, 1];
const bring = (place: number, good: string, n: number): Of => carrying((g) => [g.s.count[`to:${place}:${good}`] ?? 0, n], [good, place]);
const sell = (good: string, n: number): Of => carrying((g) => [g.s.count[`got:${good}`] ?? 0, n], [good, -1]);
const count = (id: string, n: number) => (g: Game): Progress => [g.s.count[id] ?? 0, n];
const size = (place: number, t: number) => (g: Game): Progress => [g.isOpen(place) ? Math.min(g.at(place).tier, t) + (g.at(place).tier >= t ? 0 : g.progress(g.at(place)) * 0.99) : 0, t];
const ups = (n: number) => (g: Game): Progress => [Object.keys(g.s.count).reduce((v, k) => v + (k.startsWith('up:') ? g.s.count[k] : 0), 0), n];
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
      T('grain', 'juniper', 'Bring 30 grain to Tumble Mill', 'Grain travels in open wagons.', bring(4, 'grain', 30), 180, ['double'], 4),
      T('bread', 'tam', 'Bring 40 flour to Crumpet Green', 'The mill makes flour as long as it has grain.', bring(5, 'flour', 40), 220, ['shed'], 5),
      T('toast', 'odette', 'Sell 60 bread', 'Bread goes stale. Short, quick trips pay best.', sell('bread', 60), 260, ['mail']),
      T('still', 'osric', 'Deliver 120 fresh goods in good shape', 'Milk and bread lose value on the way. Fewer stops and quicker engines help.', count('fresh', 120), 300, ['table']),
      T('mail', 'percival', 'Deliver 20 bags of mail', 'Market towns write letters to each other. They need a mail van.', sell('mail', 20), 300, ['box']),
      T('jobs4', 'brass', 'Finish five jobs', 'Take the ones that fit. Leaving one on the board costs nothing.', count('jobs', 5), 350, ['round']),
      T('five', 'mabel', 'Have five villages', 'Every place wants something different to grow.', towns(1, 5), 400, ['garden']),
      T('far', 'percival', 'Sell something 33 miles from where it was made', 'The further it travels, the better it pays.', count('farthest', 33), 400, ['post']),
      T('quick', 'winnie', 'Take $1,400 in one minute', 'Longer trips, fuller trains and less waiting all help.', count('best', 1400), 500, ['stone']),
      T('towns2', 'odette', 'Have three market towns', 'A market town makes nearly three times as much as a halt.', towns(2, 3), 600),
    ],
    grow: { text: 'Crumpet Green becomes a market town', place: 5, of: size(5, 2) },
    project: { id: 'band', name: 'The bandstand', place: 5, cash: 14000, goods: [['cheese', 260], ['flour', 280], ['milk', 220]], text: 'Crumpet Green has a band and nowhere to put it. Build a bandstand and feed the crowd.', deco: 'bandstand' } },
  { n: 3, name: 'The Tall Trees', note: 'Steep woods, sheep on the fell, and looms that have gone quiet.', done: 'Opening night. The curtain is Bobbinworth cloth and the stage is Sawyer\'s oak. Mabel cried in both acts.',
    tasks: [
      T('timber', 'rowan', 'Bring 40 timber to Sawyer\'s Rest', 'Timber is heavy. Heavy trains crawl on steep track, so look at the slope before you pay.', bring(7, 'timber', 40), 400, ['tunnel'], 7),
      T('planks', 'fitch', 'Sell 70 planks', 'The sawmill turns timber into planks. Growing villages want them.', sell('planks', 70), 500, ['swift']),
      T('wool', 'rowan', 'Bring 40 wool down from Wether Fell', 'The line up is steep. A gentle route costs more now and saves time on every trip.', sell('wool', 40), 500, ['open:bobbinworth'], 8),
      T('cloth', 'hazel', 'Bring 60 wool to Bobbinworth', 'The weavers have been waiting a long time.', bring(9, 'wool', 60), 600, ['ox'], 9),
      T('dress', 'hazel', 'Sell 90 cloth', 'Cloth is light and sells well a long way off.', sell('cloth', 90), 800, ['open:damson']),
      T('damson', 'juniper', 'Reach Damson End', 'Plums ripen in summer and autumn. The rest of the year there is only what was kept in the loft.', anyLink(10, [0, 1, 2, 5]), 600, ['plough'], 10),
      T('prompt', 'mabel', 'Bring 400 passengers in good time', 'Passengers pay for the trip they expected. Direct lines keep them happy.', count('prompt', 400), 900, ['diner']),
      T('jam', 'odette', 'Bring 60 plums to Crumpet Green', 'A market town can make jam. The plums will not wait.', bring(5, 'plums', 60), 900, ['inn'], 5),
      T('eight', 'mabel', 'Have nine villages', 'Bigger places make more and pay more.', towns(1, 9), 1200, ['works']),
      T('jobs10', 'brass', 'Finish twelve jobs', 'People remember who helped.', count('jobs', 12), 1200, ['hold']),
      T('tidy', 'tam', 'One whole minute with hardly any waiting', 'With at least eight trains out. Look for where they queue, and give them room to pass.', count('smooth', 1), 1500),
      T('rich', 'mabel', 'Take $5,500 in one minute', 'If a line is full, a better route or a second track does more than another train.', count('best', 5500), 2000),
    ],
    grow: { text: 'Have six market towns', of: towns(2, 6) },
    project: { id: 'play', name: 'The playhouse', place: 2, cash: 50000, goods: [['planks', 480], ['cloth', 400], ['jam', 280]], text: 'A playhouse for the whole Vale, in Larkwater. Oak for the stage, cloth for the curtain, jam for the interval.', deco: 'playhouse' } },
  { n: 4, name: 'Behind the Ridge', note: 'Coal, stone and brick on the far side of Kettle Ridge.', done: 'The town hall has forty windows. People keep going in just to look out.',
    tasks: [
      T('coal', 'hester', 'Bring 40 coal out of Cold Kettle', 'Over the ridge, round it or through it. All three can work.', sell('coal', 40), 1200, ['kettle'], 11),
      T('grindle', 'hester', 'Bring 60 stone out of Grindle', 'Stone is the heaviest load in the Vale.', sell('stone', 60), 1400, ['open:redkiln', 'big'], 12),
      T('bricks', 'tam', 'Bring 80 coal to Redkiln', 'No coal, no fire. No fire, no bricks.', bring(13, 'coal', 80), 1800, ['arcade'], 13),
      T('build', 'ivy', 'Sell 160 bricks', 'Every town that wants to be a city wants bricks.', sell('bricks', 160), 2400, ['cap4']),
      T('towns7', 'mabel', 'Have nine market towns', 'Each one asks for goods from all over the Vale.', towns(2, 9), 3200, ['hotel']),
      T('mail4', 'percival', 'Deliver 400 bags of mail', 'Far-apart towns pay most for letters.', sell('mail', 400), 3000, ['tune']),
      T('city1', 'mabel', 'Have two cities', 'Cities make four times what a halt does, and want everything.', towns(3, 2), 5000, ['rails']),
      T('jam4', 'odette', 'Sell 350 jam', 'Everyone wants it. Not everyone is on the way.', sell('jam', 350), 4000, ['works2']),
      T('jobs20', 'brass', 'Finish twenty-five jobs', 'Some of these people have become friends.', count('jobs', 25), 4000),
      T('heavy', 'hester', 'Bring in 30 stone on one train', 'Four big wagons, or six plain ones. Not every engine will like it.', count('mostStone', 30), 5000),
      T('rich4', 'winnie', 'Take $14,000 in one minute', 'Find the slowest line and ask what it is waiting for.', count('best', 14000), 6000, ['crane2']),
      T('tidy4', 'tam', 'Three minutes in a row with hardly any waiting', 'Second tracks, spare platforms, signal boxes and fewer trains all help.', count('smoothest', 3), 8000),
    ],
    grow: { text: 'Larkwater becomes a city', place: 2, of: size(2, 3) },
    project: { id: 'hall', name: 'The town hall', place: 2, cash: 300000, goods: [['bricks', 700], ['stone', 700], ['planks', 600]], text: 'Larkwater is a city and still holds its meetings in the waiting room. It needs a town hall.', deco: 'townhall' } },
  { n: 5, name: 'The Long Tunnel', note: 'One lamp, one mountain, and the wider country behind it.', done: 'Light at the other end. Nils says it has been there the whole time.',
    tasks: [
      T('waters', 'percival', 'Reach Bellwether', 'People come a long way for the waters, and long trips pay well.', anyLink(14, [2, 5, 6, 7]), 2500, ['lark'], 14),
      T('lamp', 'nils', 'Reach Last Lamp', 'The highest place in the Vale.', anyLink(15, [2, 5, 8, 12, 14]), 2500, [], 15),
      T('spa', 'gull', 'Bring 300 passengers to Bellwether', 'Fast trains and fair stops.', bring(14, 'people', 300), 6000, ['sleeper'], 14),
      T('supper', 'nils', 'Bring 80 bread to Last Lamp', 'There is one oven up there and it is also the lamp.', bring(15, 'bread', 80), 6000, [], 15),
      T('tonic', 'gull', 'Sell 200 tonic water', 'It keeps for a while, but not for ever.', sell('tonic', 200), 7000, ['fete']),
      T('cities2', 'mabel', 'Have five cities', 'Cities pay more for everything they buy.', towns(3, 5), 10000, ['long']),
      T('built', 'brass', 'Put up fifty station buildings', 'Cranes, boxes, inns, workshops. Every one of them changes how a station works.', ups(50), 10000),
      T('jobs32', 'brass', 'Finish forty jobs', 'The board at the Co-op has your name on it. Literally.', count('jobs', 40), 9000),
      T('mail5', 'percival', 'Deliver 1,400 bags of mail', 'Neither rain nor snow. Fog, though.', sell('mail', 1400), 9000, ['chill']),
      T('every', 'mabel', 'Have fourteen market towns', 'My grandfather drew them all as dots. He would have to draw them again.', towns(2, 14), 14000),
      T('rich5', 'winnie', 'Take $24,000 in one minute', 'The whole Vale, running like a clock.', count('best', 24000), 14000),
    ],
    grow: { text: 'Last Lamp becomes a market town', place: 15, of: size(15, 2) },
    project: { id: 'tunnel', name: 'The Long Tunnel', place: 15, cash: 720000, goods: [['stone', 1000], ['bricks', 1000], ['planks', 800], ['coal', 900]], text: 'Through the mountain and out into the wider country. Hester knows how. She has been drawing it since she was six.', deco: 'tunnel', bonus: ['twins'] } },
];
/** What each unlock is called when it arrives, and the sentence that explains it. */
export const GIVES: Record<string, [name: string, text: string]> = {
  coach: ['Coaches', 'Villages have passengers now. A coach carries eight.'], jobs: ['The job board', 'People will ask you for favors. Pick the ones you like.'], badger: ['Badger', 'A hill engine. Slow, strong and stubborn.'], platform: ['More platforms', 'A second platform lets two trains load at once.'],
  bee: ['Bee', 'A little railcar. Quick, cheap, and never needs turning round.'], crane: ['Loading cranes', 'Trains spend much less time standing at the platform.'], box: ['Signal boxes', 'Trains no longer wait for each other at the points of a station, as long as their ways do not cross.'], cool: ['Ice houses', 'Milk and bread wait in the cool and keep their price.'],
  plum: ['Plum', 'A mixed traffic engine. Good at everything.'], double: ['Double track', 'Two tracks side by side, one for each direction.'], shed: ['Goods sheds', 'Leave goods at one line for another line to take on.'], mail: ['Mail vans', 'Market towns send letters. The further apart, the better they pay.'], table: ['Turntables', 'Engines turn round in a third of the time.'],
  round: ['Round trips', 'A line can run in a circle and never turn back.'], garden: ['Station gardens', 'A quarter more people come to the station.'], stone: ['Stone bridges', 'Floods close a wooden bridge. A stone one stays open.'],
  tunnel: ['Tunnels', 'Go through the hill and keep the track level.'], swift: ['Swift', 'A light express. Loves a straight, sulks on a hill.'], ox: ['Ox', 'Pulls seven heavy wagons and never complains.'], plough: ['Snow ploughs', 'A plough on the front clears the track for everyone behind.'], inn: ['Railway inns', 'Half as many people again will wait for a train.'],
  post: ['Post offices', 'Twice as many letters come to the station.'], diner: ['Dining cars', 'No seats, but everyone on the train pays a third more. It takes up a wagon.'], works: ['Workshops', 'A place with a workshop makes a third more of everything.'],
  arcade: ['Market arcades', 'Buyers in this place pay an eighth more for all goods.'], hotel: ['Grand hotels', 'Passengers pay a third more to come here.'], rails: ['Heavy rail', 'Trains run a fifth faster on it. Tap a piece of track to relay it.'],
  big: ['Big wagons', 'High sides and eight wheels. Nine loads of rough goods instead of five.'], tune: ['Overhauls', 'A train can be rebuilt to run faster and pull more. Tap a train to see the price.'], hold: ['Full loads', 'A line can tell its trains to wait for a full load. Half a minute, no longer.'],
  long: ['Long vans', 'Eight wheels and two doors. Seven loads of dry goods instead of four.'], chill: ['Ice cars', 'Ice at both ends and room for seven. Milk, fruit and tonic by the trainload.'],
  sleeper: ['Sleeping cars', 'Five beds. Beyond 30 miles they pay double.'], fete: ['Fairs of your own', 'Pay for a fair in any town. Everything sells for half as much again while it lasts.'],
  kettle: ['Kettle', 'A geared mountain engine. Slopes hardly slow her.'], crane2: ['Second cranes', 'One at each end of the platform. Loading takes little more than a third of the time.'], works2: ['Second workshops', 'A place that makes things can have two. Together they make three quarters more.'], cap4: ['Fourth platforms', 'The busiest stations can have four platforms.'], lark: ['Silver Lark', 'The express from the posters.'],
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
  post: { name: 'Post office', text: 'Twice as many letters come here.', cost: 640, needs: 'post' },
  works: { name: 'Workshop', text: 'Everything made here comes a third faster.', cost: 1500, needs: 'works' },
  inn: { name: 'Railway inn', text: 'Half as many people again will wait here.', cost: 1400, needs: 'inn' },
  arcade: { name: 'Market arcade', text: 'Buyers here pay an eighth more for all goods.', cost: 4200, needs: 'arcade' },
  hotel: { name: 'Grand hotel', text: 'Passengers pay a third more to come here.', cost: 5200, needs: 'hotel' },
  well: { name: 'Water tank', text: 'Engines fill up here. They need it in dry country.', cost: 900, needs: 'well' },
};
