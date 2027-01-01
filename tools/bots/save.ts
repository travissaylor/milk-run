/** Lets a computer player play for a while and writes the game out as a save: vite-node tools/bots/save.ts <kind> <hours> <seed> <file> */
import { writeFileSync } from 'node:fs';
import { pack } from '../../src/save.ts';
import { play, type Kind } from './bot.ts';
const [kind = 'sensible', hours = '1', seed = '1', file = 'save.txt'] = process.argv.slice(2), r = play(kind as Kind, +seed, +hours, {}); r.game.s.marks.viewD = 0; writeFileSync(file, pack(r.game.save(), 1, 1.7e12)); console.log(file, 'stage', r.game.s.stage, 'trains', r.game.trains.length);
