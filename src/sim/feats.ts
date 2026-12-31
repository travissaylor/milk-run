import type { Game } from './game.ts';
import type { Progress } from './stages.ts';

export interface Feat { id: string; name: string; text: string; of(g: Game): Progress; hidden?: boolean; gift?: string; group: 'Milestones' | 'Mastery' | 'Experiments' | 'Discoveries' | 'Friends' | 'Silly'; icon: string }
const c = (id: string, n: number) => (g: Game): Progress => [g.s.count[id] ?? 0, n], one = (f: (g: Game) => boolean) => (g: Game): Progress => [f(g) ? 1 : 0, 1];
const F = (group: Feat['group'], id: string, name: string, text: string, icon: string, of: Feat['of'], gift?: string, hidden = false): Feat => ({ group, id, name, text, icon, of, gift, hidden });

export const FEATS: Feat[] = [
  F('Milestones', 'first', 'First whistle', 'Run your first train.', 'dot', (g) => [g.s.count.trips ?? 0, 1]),
  F('Milestones', 'clock', 'Four minutes slow', 'Build the clock tower.', 'clock', one((g) => g.s.stage > 1)),
  F('Milestones', 'band', 'Oom-pah', 'Build the bandstand.', 'horn', one((g) => g.s.stage > 2)),
  F('Milestones', 'play', 'Standing ovation', 'Build the playhouse.', 'mask', one((g) => g.s.stage > 3)),
  F('Milestones', 'hall', 'Forty windows', 'Build the town hall.', 'hall', one((g) => g.s.stage > 4)),
  F('Milestones', 'tunnel', 'Light at the other end', 'Finish the Long Tunnel.', 'tunnel', one((g) => g.s.stage > 5), 'deco:arch:15'),
  F('Milestones', 'far3', 'Further afield', 'Finish the great work of three regions.', 'map', c('works', 3), 'deco:globe:2'),
  F('Milestones', 'far6', 'The whole country', 'Finish the great work of six regions.', 'flag', c('works', 6), 'paint:gold'),
  F('Milestones', 'town4', 'Market day', 'Have four market towns.', 'stall', (g) => [g.s.places.filter((p) => p.tier >= 2).length, 4]),
  F('Milestones', 'city5', 'City lights', 'Have five cities.', 'city', (g) => [g.s.places.filter((p) => p.tier >= 3).length, 5], 'deco:lights:2'),
  F('Milestones', 'all16', 'Every last lamp', 'Reach all sixteen places in the Vale.', 'lamp', (g) => [g.s.places.filter((p) => p.id < 16 && g.net.station.has(p.id)).length, 16], 'deco:sign:15'),
  F('Milestones', 'cash', 'A tidy sum', 'Have $50,000 in hand.', 'coin', (g) => [Math.max(0, Math.floor(g.s.cash)), 50000]),

  F('Mastery', 'fresh', 'Still cold', 'Deliver 200 goods that spoil while they are still fresh.', 'milk', c('fresh', 200)),
  F('Mastery', 'fresh2', 'Dew on the churn', 'Deliver 2,000 goods that spoil while they are still fresh.', 'churn', c('fresh', 2000), 'deco:churn:0'),
  F('Mastery', 'ontime', 'You could set a watch by it', 'Bring 500 passengers in good time.', 'watch', c('prompt', 500)),
  F('Mastery', 'long', 'The long way round', 'Sell something 60 miles from where it was made.', 'map', c('farthest', 60)),
  F('Mastery', 'nowait', 'After you', 'Run eight trains for five minutes with hardly any waiting.', 'loop', (g) => [Math.min(5, g.s.count.smooth ?? 0), 5], 'hat:bowler'),
  F('Mastery', 'level', 'Flat as a pancake', 'Lay 25 miles of track in one go without a steep piece in it.', 'track', c('levelRun', 25)),
  F('Mastery', 'high', 'Mind the gap', 'Build a bridge ten miles long.', 'bridge', c('longBridge', 10)),
  F('Mastery', 'under', 'Mole', 'Build a tunnel eight miles long.', 'tunnel', c('longTunnel', 8), 'deco:mole:11'),
  F('Mastery', 'line3k', 'Golden line', 'Have one line take $3,000 in a minute.', 'coin', (g) => [Math.max(0, ...g.s.lines.flatMap((l) => l.earned)), 3000]),
  F('Mastery', 'full', 'Not a seat to spare', 'Send off a train with 40 passengers on board.', 'people', c('mostPeople', 40)),
  F('Mastery', 'heavy', 'Heavy lifting', 'Have one train arrive with 30 stone or more.', 'stone', c('mostStone', 30), 'deco:block:12'),
  F('Mastery', 'chain', 'From seed to slice', 'Sell bread, jam, cloth, planks and bricks.', 'bread', (g) => [['bread', 'jam', 'cloth', 'planks', 'bricks'].filter((q) => (g.s.count[`got:${q}`] ?? 0) > 0).length, 5]),
  F('Mastery', 'six', 'Six in the box', 'Have six passing places or stretches of double track.', 'signal', (g) => [[...g.net.segs.values()].filter((s) => s.type === 1 || s.double).length, 6]),
  F('Mastery', 'thrift', 'Less is more', 'Take $2,500 in a minute with six trains or fewer.', 'fast', (g) => [g.s.count.lean ?? 0, 2500], 'hat:feather'),

  F('Experiments', 'ring', 'Round and round', 'Run a train on a round trip.', 'round', one((g) => g.s.lines.some((l) => l.round && l.stops.length > 2 && g.trains.some((t) => t.line === l.id && t.trips > 3)))),
  F('Experiments', 'stops8', 'A proper milk run', 'Have a line with eight stops or more.', 'line', (g) => [Math.max(0, ...g.s.lines.map((l) => l.stops.length)), 8], 'deco:milkcan:0'),
  F('Experiments', 'kinds6', 'Collector', 'Own six kinds of engine at once.', 'plum', (g) => [new Set(g.trains.map((t) => t.engine)).size, 6]),
  F('Experiments', 'mixed', 'A bit of everything', 'Run a train with four different kinds of wagon.', 'van', (g) => [Math.max(0, ...g.trains.map((t) => new Set(t.cars).size)), 4]),
  F('Experiments', 'shed', 'Pass the parcel', 'Send goods on from a goods shed.', 'shed', c('transfer', 1)),
  F('Experiments', 'undo', 'On second thought', 'Undo something you built.', 'undo', c('undo', 1)),
  F('Experiments', 'moved', 'Change of heart', 'Take up 40 miles of track in all.', 'track', c('lifted', 40)),
  F('Experiments', 'dress', 'Dressed for it', 'Give a train a new coat of paint and something on its chimney.', 'paint', one((g) => g.trains.some((t) => t.paint > 0 && !!t.hat))),
  F('Experiments', 'named', 'Hello, my name is', 'Give a train a name of your own.', 'pen', one((g) => g.trains.some((t) => !!t.name))),
  F('Experiments', 'stone', 'Set in stone', 'Rebuild a bridge in stone.', 'bridge', c('stone', 1)),
  F('Experiments', 'plough', 'Make way', 'Clear 60 miles of snow with a plough.', 'snow', c('ploughed', 60), 'hat:woolly'),
  F('Experiments', 'solo', 'Travels light', 'Have an engine with no wagons finish 10 trips.', 'dot', c('solo', 10)),

  F('Discoveries', 'spring', 'Four seasons', 'See a whole year go by.', 'sun', (g) => [Math.min(4, Math.floor(g.time / 300)), 4]),
  F('Discoveries', 'goods10', 'Something for everyone', 'Carry ten kinds of goods.', 'crate', (g) => [Object.keys(g.s.count).filter((k) => k.startsWith('got:')).length, 10]),
  F('Discoveries', 'goods25', 'General store', 'Carry twenty-five kinds of goods.', 'stall', (g) => [Object.keys(g.s.count).filter((k) => k.startsWith('got:')).length, 25]),
  F('Discoveries', 'region', 'Under the mountain', 'Join a place in a new region to your railway.', 'tunnel', one((g) => g.s.places.some((p) => p.id >= 100 && g.net.station.has(p.id)))),
  F('Discoveries', 'lands5', 'Well travelled', 'Open five different lands.', 'map', (g) => [new Set(g.s.regions.map((r) => r.kind)).size, 5], 'deco:signpost:2'),
  F('Discoveries', 'flood', 'High and dry', 'Keep a train running over a stone bridge during a flood.', 'wave', c('dry', 1)),
  F('Discoveries', 'fair', 'All the fun of it', 'Bring 40 passengers to a county fair.', 'flag', c('fair', 40)),
  F('Discoveries', 'harvest', 'All safely gathered in', 'Move 100 grain during one harvest rush.', 'grain', c('harvest', 100), 'deco:scarecrow:3'),

  F('Friends', 'job1', 'Happy to help', 'Finish your first job.', 'heart', c('jobs', 1)),
  F('Friends', 'job25', 'Good neighbor', 'Finish 25 jobs.', 'heart', c('jobs', 25), 'deco:roses:2'),
  F('Friends', 'job75', 'Pillar of the community', 'Finish 75 jobs.', 'statue', c('jobs', 75), 'deco:statue:2'),
  F('Friends', 'met12', 'Quite the crowd', 'Meet twelve people.', 'people', (g) => [Object.keys(g.s.people).length, 12]),
  F('Friends', 'best', 'Best of friends', 'Do five jobs for the same person.', 'heart', (g) => [Math.max(0, ...Object.values(g.s.people).map((p) => p.jobs)), 5]),
  F('Friends', 'round8', 'Everybody\'s friend', 'Do a job for eight different people.', 'letter', (g) => [Object.values(g.s.people).filter((p) => p.jobs > 0).length, 8], 'hat:heart'),
  F('Friends', 'letters', 'Dear all', 'Read forty letters.', 'letter', (g) => [g.s.letters.length, 40]),

  F('Silly', 'cow', 'Moo', 'Say hello to the cows at Pottle End.', 'cow', c('cow', 3), undefined, true),
  F('Silly', 'whistle', 'Toot', 'Blow the same whistle ten times.', 'horn', c('toot', 10), 'hat:whistle', true),
  F('Silly', 'mossy', 'What the dog barked at', 'Find what lies under the ferns.', 'fern', c('mossy', 1), 'deco:plinth:6', true),
  F('Silly', 'broke', 'It is only money', 'Borrow from the Co-op, and pay it all back.', 'purse', one((g) => (g.s.count.loan ?? 0) > 0 && g.s.debt <= 0), undefined, true),
  F('Silly', 'night', 'Night owl', 'Have every one of eight trains out on the line at midnight.', 'moon', c('owls', 1), 'deco:owl:6', true),
  F('Silly', 'one', 'One cheese, please', 'Send off a train of four wagons or more with a single thing on board.', 'cheese', c('single', 1), undefined, true),
  F('Silly', 'goose', 'Honk', 'Tap a goose.', 'goose', c('goose', 1), 'deco:goose:5', true),
  F('Silly', 'wave', 'Somebody waved back', 'Tap somebody waiting on a platform.', 'people', c('wave', 5), undefined, true),
  F('Silly', 'empty', 'Scenic route', 'Have a train arrive ten times in a row with nothing on it.', 'map', c('emptyRun', 10), undefined, true),
  F('Silly', 'steep', 'I think I can', 'Get Dot to the top of the Vale.', 'hill', one((g) => (g.s.count.dotHigh ?? 0) > 0), 'hat:crown', true),
  F('Silly', 'pink', 'Tickled', 'Have five trains of the same color.', 'paint', (g) => { const n: Record<number, number> = {}; for (const t of g.trains) if (t.paint) n[t.paint] = (n[t.paint] ?? 0) + 1; return [Math.max(0, ...Object.values(n)), 5]; }, undefined, true),
];
export const FEAT: Record<string, Feat> = Object.fromEntries(FEATS.map((f) => [f.id, f]));
