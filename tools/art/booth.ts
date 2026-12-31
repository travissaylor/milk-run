import { Booth } from '../../src/render/booth.ts';
import { DECO } from '../../src/render/deco.ts';
import { noiseTexture } from '../../src/render/materials.ts';
import { EMBLEM, GOOD, HATS } from '../../src/render/things.ts';
import { ENGINES } from '../../src/sim/goods.ts';
import { PEOPLE } from '../../src/sim/people.ts';
import { WORKS } from '../../src/render/buildings.ts';

noiseTexture(); const b = new Booth(), set = new URLSearchParams(location.search).get('set') ?? 'goods', t0 = performance.now(); let n = 0;
const show = (url: string, name: string, w: number, h = w) => { const d = document.createElement('div'), i = new Image(); i.src = url; i.width = w; i.height = h; d.append(i, name); document.body.append(d); n++; };
if (set === 'goods') for (const id of Object.keys(GOOD)) show(b.thing(id), id, 100);
if (set === 'emblem') for (const id of Object.keys(EMBLEM)) show(b.thing(id), id, 100);
if (set === 'deco') for (const id of Object.keys(DECO)) show(b.thing(`deco/${id}`), id, 130);
if (set === 'hats') { for (const id of Object.keys(HATS)) show(b.hat(id), id, 80); ENGINES.forEach((e, i) => show(b.engine(e.id, i, Object.keys(HATS)[i * 2]), e.name, 160, 100)); }
if (set === 'people') { for (const p of PEOPLE) show(b.person(p.id, p.look), p.name, 116); for (const p of PEOPLE.slice(0, 6)) show(b.figure(p.id, p.look), p.name, 150, 225); }
if (set === 'works') for (const id of Object.keys(WORKS)) show(b.work(id), id, 130);
if (set === 'small') { for (const id of ['milk', 'cheese', 'bread', 'grain', 'sun', 'letter', 'clock']) show(b.thing(id), id, 28); for (const p of PEOPLE) show(b.person(p.id, p.look), '', 44); }
console.log('calls', n, 'ms each', ((performance.now() - t0) / n).toFixed(1)); await Promise.all([...document.images].map((i) => i.decode())); document.title = 'ready';
