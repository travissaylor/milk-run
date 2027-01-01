/** Plays the game with a computer player: vite-node tools/bots/run.ts <kind> <hours> <seed> [loud] */
import { goals, projectOf, projectParts } from '../../src/sim/journey.ts';
import { play, type Kind } from './bot.ts';
const [kind = 'sensible', hours = '1', seed = '1', loud = ''] = process.argv.slice(2), t0 = Date.now(), r = play(kind as Kind, +seed, +hours, { loud: !!loud });
if (loud) console.log(r.bot.log.join('\n'));
console.log(`${kind} seed ${seed}: ${r.hours.toFixed(1)} h in ${((Date.now() - t0) / 1000).toFixed(1)} s. feats ${r.feats} jobs ${r.jobs} loans ${r.loans}. longest gap ${r.gap.toFixed(1)} min at ${r.gapAt.toFixed(0)}`);
console.log('goals', goals(r.game).map((v) => `${v.kind}: ${v.text} ${v.have.toFixed(1)}/${v.need}`).join(' | '), JSON.stringify(projectOf(r.game) && projectParts(r.game, projectOf(r.game)!)));
console.log('stages', Object.entries(r.stageAt).map(([s, m]) => `${s}@${m.toFixed(0)}`).join(' '));
for (const q of r.rows) console.log(`${String(Math.round(q.t)).padStart(4)}m st${q.stage} $${String(q.cash).padStart(7)} +${String(q.income).padStart(6)}/m trains ${q.trains} lines ${q.lines} places ${q.towns} wait ${(q.wait * 100).toFixed(0)}%`);
