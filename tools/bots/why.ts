/** Shows when each new thing came, what was being waited for, and where trains lose their time: vite-node tools/bots/why.ts <kind> <hours> <seed> [log from this minute] */
import { taskNow, projectOf, projectParts, growGoal } from '../../src/sim/journey.ts';
import { play, type Kind } from './bot.ts';
const [kind = 'expert', hours = '4', seed = '1', from = '0'] = process.argv.slice(2), out: string[] = [], hot = { track: 0, platform: 0, node: 0 };
let last = '', since = 0, cash = 0;
const r = play(kind as Kind, +seed, +hours, {
  loud: +from > 0, every: 1, check: (g) => {
    const k = `${g.s.stage}:${taskNow(g)?.id ?? 'project'}`, now = g.time / 60;
    for (const q of ['track', 'platform', 'node'] as const) for (const v of g.traffic.hot[q].values()) hot[q] += v;
    if (k === last) return;
    const inc = g.s.income.slice(-5), avg = inc.reduce((a, b) => a + b, 0) / Math.max(1, inc.length);
    if (last) out.push(`${String(Math.round(since)).padStart(4)}m +${(now - since).toFixed(0).padStart(3)} ${last.padEnd(12)} $${Math.round(g.s.cash)} (was ${Math.round(cash)}) ${Math.round(avg)}/min ${g.trains.length} trains`);
    last = k; since = now; cash = g.s.cash;
  },
});
const g = r.game, sum = hot.track + hot.platform + hot.node;
console.log(out.join('\n'));
console.log(`now ${last} for ${(g.time / 60 - since).toFixed(0)}m`, taskNow(g)?.of(g), projectOf(g) && JSON.stringify(projectParts(g, projectOf(g)!)), growGoal(g).text, growGoal(g).of(g), '$' + Math.round(g.s.cash));
console.log('waiting', Object.entries(hot).map(([k, v]) => `${k} ${((v / sum) * 100).toFixed(0)}%`).join(' '), '| longest gap without news', r.gap.toFixed(0), 'min at', r.gapAt.toFixed(0), '| feats', r.feats, 'jobs', r.jobs, 'loans', r.loans);
if (+from) console.log(r.bot.log.filter((l) => parseFloat(l) > +from).join('\n'));
