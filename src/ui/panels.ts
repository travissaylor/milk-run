import type { App } from '../app.ts';
import { FEATS } from '../sim/feats.ts';
import { LINE_COLORS, SEASON, type Line, type Place, type Train, type UpId } from '../sim/game.ts';
import { CAR_IDS, CARS, ENGINE, GOODS, type Car } from '../sim/goods.ts';
import { dropJob, fundProject, goals, growGoal, HAP, hapText, jobMax, letterText, person, projectOf, projectParts, projectReady, taskNow, tasksOf, type Job } from '../sim/journey.ts';
import { IDEA } from '../sim/ideas.ts';
import { BRIDGE, LINE, LOOP, STATION, TUNNEL } from '../sim/net.ts';
import { TIERS } from '../sim/places.ts';
import { kindOf, TWISTS } from '../sim/regions.ts';
import { GIVES, STAGES, UPS } from '../sim/stages.ts';
import { PAINT_NAMES, paintNo, PAINTS } from '../render/trains.ts';
import { takeJob } from '../sim/journey.ts';
import { carOpen, carries, engines, held, lastMinute, lineLoad, miles, overview, status, steepWord, strain, suggest, trip, whyWait } from './advice.ts';
import { LineMode } from './build.ts';
import { bar, clock, count, h, img, live, money, type Kid } from './dom.ts';
import { icon } from './icons.ts';
import { settings } from './settings.ts';
import type { Modal, Panel, Ref } from './sheets.ts';

export const SEASON_NAMES = ['Spring', 'Summer', 'Autumn', 'Winter'];
const lc = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1), good = (id: string): string => GOODS[id].name;
const cost = (a: App, n: () => number) => () => (n() > a.game.s.cash ? 'off' : '');
/** A button that costs money. When there is not enough it says how much is missing, and pressing it does nothing. */
export function pay(a: App, label: Kid, price: () => number, go: () => unknown, cls = 'btn.red'): HTMLElement {
  const b = h(`button.${cls}`, { class: cost(a, price), onclick: () => { if (price() > a.game.s.cash) { a.sound.play('no'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); return; } go(); } }, h('span', {}, label, h('small', {}, () => { const p = price(), miss = p - a.game.s.cash; return p <= 0 ? (p < 0 ? `you get ${money(-p)}` : 'free') : miss > 0 ? `${money(p)}, ${money(Math.ceil(miss))} short` : money(p); }))); return b;
}
/** A button that asks to be pressed twice. */
export function sure(a: App, label: Kid, again: string, go: () => void, cls = 'btn.pale'): HTMLElement { let armed = 0; const b = h(`button.${cls}`, { onclick: () => { if (performance.now() - armed < 4000 && performance.now() - armed > 250) { armed = 0; go(); return; } armed = performance.now(); a.sound.play('click'); const was = [...b.childNodes]; b.replaceChildren(again); b.classList.add('red'); setTimeout(() => { if (b.isConnected) { b.replaceChildren(...was); b.classList.remove('red'); } }, 4000); } }, label); return b; }
const tag = (l: Line): HTMLElement => h('i.tag', { style: `background:${LINE_COLORS[l.color % LINE_COLORS.length]}` });
const trainName = (t: Train): string => t.name || ENGINE[t.engine].name;
const enginePic = (a: App, t: { engine: string; paint?: number; hat?: string }): string => a.booth.engine(t.engine, t.paint ?? 0, t.hat ?? '');
const face = (a: App, id: string): string => { const p = person(a.game, id); return a.booth.person(p.id, p.look); };
const lineById = (a: App, id?: number): Line | undefined => a.game.s.lines.find((l) => l.id === id), trainById = (a: App, id?: number): Train | undefined => a.game.trains.find((t) => t.id === id);
const onLine = (a: App, id: number): Train[] => a.game.trains.filter((t) => t.line === id);
const needRow = (a: App, id: string, have: () => number, need: number): HTMLElement => h('div.need', { class: () => (have() >= need ? 'ok' : '') }, img(a.booth.thing(id)), h('div', {}, h('div.small', {}, good(id)), bar(() => have() / need, have() >= need ? '' : 'gold')), h('div.num', {}, () => `${count(Math.min(need, have()))} / ${need}`));

/** One train in a list. */
function trainCard(a: App, t: Train): HTMLElement { return h('button.card', { onclick: () => { a.follow = t.id; a.sheets.push({ k: 'train', id: t.id }); } }, img(enginePic(a, t), 'pic'), h('div.grow', {}, h('h4', {}, trainName(t)), h('div.small.soft', {}, () => (trainById(a, t.id) ? status(a.game, t) : ''))), h('div.row', { style: 'gap:0' }, t.cars.slice(0, 7).map((c) => h('i.tag', { style: `width:9px;height:18px;margin-left:2px;background:${CAR_COLOR[c]}`, title: CARS[c].name })))); }
const CAR_COLOR: Record<Car, string> = { cool: '#8fc3d8', van: '#b5764a', open: '#8c8f98', coach: '#d8433b', mail: '#7a3f7e', diner: '#2f6b4d' };
const jobText = (a: App, j: Job): string => { const g = a.game, to = g.specOf(j.to).name; return j.kind === 'move' ? `Take ${j.n} circus crates from ${g.specOf(j.from).name} to ${to}` : j.kind === 'people' ? `Bring ${j.n} passengers to ${to}` : j.kind === 'mail' ? `Bring ${j.n} bags of mail to ${to}` : `Bring ${j.n} ${lc(good(j.g))} to ${to}${j.kind === 'fresh' ? ', while it is fresh' : ''}`; };
const presentText = (id: string): string => (id === 'wagon' ? 'a free wagon' : id.startsWith('paint') ? `paint: ${lc(PAINT_NAMES[paintNo(id.split(':')[1])] ?? '')}` : id.startsWith('hat') ? 'something to wear for an engine' : 'a present for the village');

const place: Panel = {
  key: (a, r) => { const g = a.game; if (!g.isOpen(r.id!)) return null; const p = g.at(r.id!), big = projectOf(g); return `${p.tier}|${JSON.stringify(p.ups)}|${g.net.station.has(p.id)}|${g.s.lines.map((l) => l.id + (l.stops.includes(p.id) ? 'y' : '')).join()}|${g.s.gives.length}|${big?.place === p.id ? JSON.stringify(projectReady(g)) : ''}|${Object.keys(p.stock).filter((k) => p.stock[k].n >= 1).join()}|${g.season}|${g.s.jobs.filter((j) => j.to === p.id).map((j) => j.id)}|${p.tier > 0 && p.people >= 1}`; },
  draw: (a, r) => {
    const g = a.game, p: Place = g.at(r.id!), sp = g.specOf(p.id), needs = g.needs(p), joined = g.net.station.has(p.id), trades = g.trades(p), later = sp.trades.filter((t) => (t.tier ?? 0) > p.tier), big = projectOf(g), lines = g.s.lines.filter((l) => l.stops.includes(p.id)), wants = [...g.wants(p)].filter(([k]) => !needs?.some((n) => n[0] === k)), made = new Set(trades.map((t) => t.out)), others = Object.keys(p.stock).filter((k) => p.stock[k].n >= 1 && !made.has(k)), rage = g.rage(p);
    const ups = (Object.keys(UPS) as UpId[]).filter((id) => g.has(UPS[id].needs) && (id !== 'well' || g.twistAt(p.id, 'thirst') || p.ups.well));
    return { title: sp.name, sub: `${TIERS[p.tier]}${joined ? '' : ', not on your railway yet'}`, pic: a.booth.work(sp.look), body: [
      !joined && h('div.card', {}, h('div.grow', {}, 'It needs track before a train can call here.'), h('button.btn', { onclick: () => a.openTrack(p.id) }, icon('track'), 'Lay track')),
      needs && [h('h3', {}, `To become a ${TIERS[p.tier + 1].toLowerCase()}`), needs.map(([k, n]) => needRow(a, k, () => p.got[k] ?? 0, n))],
      big?.place === p.id && [h('h3', {}, big.name), h('p.small.soft', {}, big.text), projectBody(a)],
      trades.length > 0 && [h('h3', {}, 'Makes'), trades.map((t) => h('div.card', {}, img(a.booth.thing(t.out), 'pic'), h('div.grow', {}, h('h4', {}, good(t.out)), h('div.small.soft', {}, () => (g.makeRate(p, t.out, t.rate) <= 0 ? `Not in ${SEASON_NAMES[g.season].toLowerCase()}. Back when the season comes round.` : t.from ? ((p.fill[t.from[0]] ?? 0) < 0.5 ? `Needs ${lc(good(t.from[0]))} to get going` : `Made from ${lc(good(t.from[0]))}`) : `About ${Math.round(g.makeRate(p, t.out, t.rate))} a minute`)), bar(() => (p.stock[t.out]?.n ?? 0) / g.stockCap(p), 'thin')), h('div.num', { style: 'text-align:right' }, h('b', {}, () => count(p.stock[t.out]?.n ?? 0)), h('div.small.soft', {}, 'waiting'))))],
      others.length > 0 && h('div.row.wrap', {}, h('span.small.soft', {}, 'Also here'), others.map((k) => h('span.chip', {}, img(a.booth.thing(k)), () => count(p.stock[k]?.n ?? 0)))),
      later.length > 0 && h('p.small.soft', {}, `As a ${TIERS[later[0].tier!].toLowerCase()} it will also make ${lc(good(later[0].out))}.`),
      p.tier > 0 && joined && h('div.row', {}, h('div.stat', {}, h('b.num', {}, () => count(p.people)), h('span', {}, 'passengers waiting')), p.tier > 1 && g.has('mail') && h('div.stat', {}, h('b.num', {}, () => count(p.mail)), h('span', {}, 'bags of mail'))),
      wants.length > 0 && [h('h3', {}, 'Also buys'), h('div.row.wrap', {}, wants.map(([k, w]) => h('span.chip', { class: () => ((p.fill[k] ?? 0) > w.cap * 0.95 ? 'no' : ''), title: () => ((p.fill[k] ?? 0) > w.cap * 0.95 ? 'Has enough for now' : '') }, img(a.booth.thing(k)), good(k), rage === k && h('b.good', {}, 'all the rage'))))],
      joined && [h('h3', {}, 'Lines that call here'), lines.length ? lines.map((l) => lineRow(a, l)) : h('p.small.soft', {}, 'None yet.'), h('button.btn.pale', { onclick: () => { a.setMode(new LineMode(a, null, [p.id])); } }, icon('line'), 'Start a line here')],
      joined && ups.length > 0 && [h('h3', {}, 'Station'), ups.map((id) => { const n = p.ups[id] ?? 0, full = n >= g.upMax(p, id); return h('div.card', {}, img(a.booth.thing(UPPIC[id]), 'pic'), h('div.grow', {}, h('h4', {}, UPS[id].name, id === 'platform' && `s: ${n + 1}`), h('div.small.soft', {}, UPS[id].text)), full ? h('span.good.nowrap', {}, icon('check')) : pay(a, id === 'platform' ? 'Add' : 'Build', () => g.upCost(p, id), () => { if (!g.buyUp(p.id, id)) { a.sound.play('build'); a.view.sparkle(sp.x, sp.y); a.sheets.redraw(); } }, 'btn')); })],
      h('p.quote', {}, sp.line),
    ] };
  },
  open: (a) => a.stopFollow(),
};
const UPPIC: Record<UpId, string> = { platform: 'platform', box: 'signal', crane: 'crane', cool: 'icehouse', shed: 'shed', table: 'table', garden: 'garden', post: 'postoffice', works: 'workshop', inn: 'inn', arcade: 'arcade', hotel: 'hotel', well: 'well' };
function projectBody(a: App): Kid {
  const g = a.game, p = projectOf(g)!, gr = growGoal(g), ready = projectReady(g);
  return [projectParts(g, p).map((v) => needRow(a, v.good, () => g.s.project.got[v.good] ?? 0, v.need)), h('div.need', { class: () => { const [x, y] = gr.of(g); return x >= y ? 'ok' : ''; } }, img(a.booth.thing('city')), h('div', {}, h('div.small', {}, gr.text), bar(() => { const [x, y] = gr.of(g); return x / y; }, 'gold')), h('div.num', {}, () => { const [x, y] = gr.of(g); return x >= y ? 'Done' : y > 2 ? `${Math.floor(x)} / ${y}` : `${Math.floor((x / y) * 100)}%`; })),
    ready.goods && ready.grow ? pay(a, `Build ${lc(p.name)}`, () => p.cash, () => { a.sheets.close(); fundProject(g); }, 'btn.red.big.wide') : h('div.need', {}, img(a.booth.thing('coin')), h('div', {}, h('div.small', {}, 'Money for the builders'), bar(() => g.s.cash / p.cash, 'gold')), h('div.num', {}, money(p.cash)))];
}
const lineRow = (a: App, l: Line): HTMLElement => h('button.card', { onclick: () => a.sheets.push({ k: 'line', id: l.id }) }, tag(l), h('div.grow', {}, h('h4', {}, l.name), h('div.small.soft', {}, () => { const n = onLine(a, l.id).length; return `${n} train${n === 1 ? '' : 's'}, ${money(lastMinute(l))} last minute`; })), h('span.small.bad.nowrap', {}, () => { const v = held(a.game, l); return v > 0.2 ? `${Math.round(v * 100)}% waiting` : ''; }));

const train: Panel = {
  key: (a, r) => { const t = trainById(a, r.id); return t ? `${t.engine}|${t.cars}|${t.paint}|${t.hat}|${t.name}|${t.plough}|${t.line}|${t.load.map((b) => b.g + b.to).join()}|${a.follow === t.id}` : null; },
  draw: (a, r) => {
    const g = a.game, t = trainById(a, r.id)!, l = g.lineOf(t), merged = new Map<string, { g: string; to: number; n: number }>(); for (const b of t.load) { const k = b.g + b.to, m = merged.get(k); if (m) m.n += b.n; else merged.set(k, { g: b.g, to: b.to, n: b.n }); }
    return { title: trainName(t), sub: () => status(g, t), pic: enginePic(a, t), body: [
      h('p.bad', { style: () => (t.why && t.wait > 1.5 ? '' : 'display:none') }, () => (t.why && t.wait > 1.5 ? `${whyWait(g, t)}. It has waited ${Math.round(t.wait)} seconds.` : '')),
      merged.size ? h('div.row.wrap', {}, [...merged.values()].map((b) => h('span.chip', {}, img(a.booth.thing(b.g)), `${b.n} to ${g.specOf(b.to).name}`, GOODS[b.g].life > 0 && h('span.soft.num', {}, () => { const q = t.load.find((x) => x.g === b.g && x.to === b.to); return q ? `${Math.round(g.fresh(q) * 100)}% fresh` : ''; })))) : h('p.small.soft', {}, 'Nothing on board.'),
      h('div.row', {}, h('button.btn', { class: () => (a.follow === t.id ? 'pale' : ''), onclick: () => { a.sound.play('click'); if (a.follow === t.id) a.stopFollow(); else { a.follow = t.id; } } }, icon('target'), () => (a.follow === t.id ? 'Following' : 'Follow')), h('button.btn.pale', { onclick: () => { a.sound.toot(t.engine); g.count('toot'); } }, 'Whistle'), l && h('button.btn.pale.grow', { onclick: () => a.sheets.push({ k: 'line', id: l.id }) }, tag(l), 'Its line')),
      h('div.row', {}, h('div.stat', {}, h('b.num', {}, () => money(t.earned)), h('span', {}, 'earned')), h('div.stat', {}, h('b.num', {}, () => count(t.trips)), h('span', {}, 'stops made')), h('div.stat', {}, h('b.num', {}, money(g.keepOf(t))), h('span', {}, 'to run, a minute'))),
      h('div.row.wrap', {}, h('button.btn.pale', { onclick: () => a.sheets.push({ k: 'builder', id: t.line, train: t.id, engine: t.engine, cars: [...t.cars] }) }, icon('swap'), 'Change wagons'), h('button.btn.pale', { onclick: () => a.sheets.push({ k: 'dress', id: t.id }) }, icon('paint'), 'Paint and name'), g.s.lines.length > 1 && h('button.btn.pale', { onclick: () => a.sheets.push({ k: 'assign', id: t.id }) }, icon('line'), 'Other line'), g.has('plough') && !t.plough && pay(a, 'Add a plough', () => g.ploughCost, () => { g.setPlough(t.id); a.sound.play('buy'); }, 'btn.pale'), t.engine !== 'mossy' && sure(a, [icon('trash'), 'Sell'], `Sell for ${money(Math.round(g.trainCost(t.engine, t.cars) * g.refund))}?`, () => { a.sound.play('sell'); const back = g.sellTrain(t.id); a.hud.note({ title: 'Sold', text: `${money(back)} back in the purse.` }); })),
      h('p.quote', {}, ENGINE[t.engine].note),
    ] };
  },
  close: (a) => a.stopFollow(),
};
const assign: Panel = { key: (a, r) => (trainById(a, r.id) ? a.game.s.lines.map((l) => l.id).join() : null), draw: (a, r) => { const t = trainById(a, r.id)!; return { title: 'Which line?', sub: 'What it carries now is left behind.', pic: enginePic(a, t), body: a.game.s.lines.filter((l) => l.id !== t.line).map((l) => h('button.card', { onclick: () => { a.game.assign(t.id, l.id); a.sound.play('snap'); a.sheets.back(); } }, tag(l), h('div.grow', {}, h('h4', {}, l.name), h('div.small.soft', {}, l.stops.map((s) => a.game.specOf(s).name).join(', '))))) }; } };
/** What an engine may be painted and what it may wear: a few from the start, the rest are presents. */
export const paintsOf = (gifts: string[]): number[] => [0, 1, ...gifts.filter((v) => v.startsWith('paint:')).map((v) => paintNo(v.slice(6)))].filter((v, i, l) => l.indexOf(v) === i).sort((x, y) => x - y);
const dress: Panel = { key: (a, r) => { const t = trainById(a, r.id); return t ? `${t.paint}|${t.hat}|${a.game.s.gifts.length}` : null; }, draw: (a, r) => {
  const g = a.game, t = trainById(a, r.id)!, hats = g.s.gifts.filter((v) => v.startsWith('hat:')).map((v) => v.slice(4)); let timer = 0;
  return { title: 'Paint and name', pic: enginePic(a, t), body: [
    h('div.row', { style: 'justify-content:center' }, img(enginePic(a, t), 'hero')), h('h3', {}, 'Name'), h('input', { type: 'text', maxLength: 18, value: t.name, placeholder: ENGINE[t.engine].name, 'aria-label': 'Name of the train', autocomplete: 'off', oninput: (e: Event) => { const v = (e.target as HTMLInputElement).value; clearTimeout(timer); timer = window.setTimeout(() => { t.name = v.trim(); }, 150); } }),
    h('h3', {}, 'Paint'), h('div.row.wrap', {}, paintsOf(g.s.gifts).map((n) => h(`button.swatch${t.paint === n ? '.on' : ''}`, { style: n ? `background:${PAINTS[n]}` : 'background:repeating-linear-gradient(45deg,#e6dabc 0 6px,#fff 6px 12px)', title: PAINT_NAMES[n], 'aria-label': PAINT_NAMES[n], onclick: () => { t.paint = n; a.sound.play('snap'); a.sheets.redraw(); } }))), h('p.small.soft', {}, 'Friends send new colors as you go.'),
    h('h3', {}, 'On the cab roof'), hats.length ? h('div.row.wrap', {}, h(`button.swatch${t.hat ? '' : '.on'}`, { 'aria-label': 'Nothing', style: 'background:#fffdf5', onclick: () => { t.hat = ''; a.sound.play('snap'); a.sheets.redraw(); } }, icon('x')), hats.map((v) => h(`button.swatch${t.hat === v ? '.on' : ''}`, { style: 'background:#fffdf5', 'aria-label': v, onclick: () => { t.hat = v; a.sound.play('snap'); a.sheets.redraw(); } }, img(a.booth.hat(v))))) : h('p.small.soft', {}, 'Nothing to wear yet. Some letters come with a parcel.'),
  ] }; } };

const lines: Panel = {
  key: (a) => `${a.game.s.lines.map((l) => `${l.id}${l.name}${onLine(a, l.id).length}`).join()}`,
  draw: (a) => { const g = a.game, ls = [...g.s.lines].sort((x, y) => lastMinute(y) - lastMinute(x)); return { title: 'Lines', sub: () => `${g.trains.length} train${g.trains.length === 1 ? '' : 's'} on ${g.s.lines.length} line${g.s.lines.length === 1 ? '' : 's'}`, body: [ls.length ? ls.map((l) => lineRow(a, l)) : h('p', {}, 'A line is a list of stops. Trains on it go from one to the next and back again, all by themselves.'), h('button.btn.red.wide', { onclick: () => a.setMode(new LineMode(a, null, [])) }, icon('plus'), 'New line')] }; },
};
const line: Panel = {
  key: (a, r) => { const l = lineById(a, r.id); return l ? `${l.name}|${l.stops}|${l.round}|${onLine(a, l.id).map((t) => t.id + t.cars.join() + t.paint + t.name + t.engine)}|${a.game.net.version}|${a.game.s.places.map((p) => p.tier).join('')}` : null; },
  open: (a, r) => { const l = lineById(a, r.id); if (l) a.showLine(l); }, close: (a) => a.showLine(null),
  draw: (a, r) => {
    const g = a.game, l = lineById(a, r.id)!, ts = onLine(a, l.id), load = lineLoad(g, l), broken = l.stops.some((s, i) => i > 0 && !g.linked(l.stops[i - 1], s)), has = new Set(ts.flatMap((t) => [...t.cars, ...Object.keys(ENGINE[t.engine].own ?? {})]));
    return { title: l.name, sub: `${l.stops.length} stops${l.round ? ', round trip' : ''}`, body: [
      broken && h('div.card.hot', {}, h('div.grow', {}, 'Some stops are not joined by track.'), h('button.btn', { onclick: () => a.openTrack() }, 'Track')),
      h('div.sideways', {}, h('div.stops', {}, l.stops.map((s, i) => [i > 0 && icon('next'), h('button.stop', { onclick: () => { a.goTo(s); a.sound.play('click'); } }, h('i', { style: `background:${LINE_COLORS[l.color % LINE_COLORS.length]}` }, String(i + 1)), g.specOf(s).name)]))),
      h('div.row', {}, h('div.stat', {}, h('b.num', {}, () => money(lastMinute(l))), h('span', {}, 'last minute')), h('div.stat', {}, h('b.num', { class: () => (held(g, l) > 0.35 ? 'bad' : '') }, () => `${Math.round(held(g, l) * 100)}%`), h('span', {}, 'of the time waiting'))),
      h('h3', {}, 'What it can carry'), load.length ? h('div.row.wrap', {}, load.map((c) => h(`span.chip${has.has(c.car) ? '' : '.no'}`, { title: has.has(c.car) ? '' : `Needs a ${CARS[c.car].name.toLowerCase()}` }, img(a.booth.thing(c.g)), `${good(c.g)} to ${g.specOf(c.to).name}`))) : h('p.small.soft', {}, 'Nothing that is made at one stop is wanted at another yet.'), load.some((c) => !has.has(c.car)) && ts.length > 0 && h('p.small.soft', {}, 'The faded ones need a kind of wagon that is not on this line.'),
      h('h3', {}, 'Trains'), ts.map((t) => trainCard(a, t)), h('button.btn.red', { onclick: () => a.sheets.push({ k: 'builder', id: l.id, ...suggest(g, l.stops) }) }, icon('plus'), 'Add a train'),
      h('div.row.wrap', {}, h('button.btn.pale', { onclick: () => a.setMode(new LineMode(a, l.id, [...l.stops])) }, icon('line'), 'Change stops'), g.has('round') && l.stops.length > 2 && h('button.btn.pale', { onclick: () => { g.setStops(l.id, l.stops, !l.round); a.sound.play('snap'); a.showLine(l); a.sheets.redraw(); } }, icon('round'), l.round ? 'There and back' : 'Run in a ring'), sure(a, [icon('trash'), 'Remove'], ts.length ? 'Remove? Its trains will wait.' : 'Remove this line?', () => { g.removeLine(l.id); a.sound.play('lift'); a.sheets.back(); })),
    ] };
  },
};
const builder: Panel = {
  key: (a, r) => { const l = lineById(a, r.id); if (!l && !r.train) return null; if (r.train && !trainById(a, r.train as number)) return null; return `${r.engine}|${r.cars}|${a.game.s.gives.length}|${a.game.s.vouchers}`; },
  open: (a, r) => { const l = lineById(a, r.id); if (l) a.showLine(l); }, close: (a) => a.showLine(null),
  draw: (a, r) => {
    const g = a.game, l = lineById(a, r.id), t = r.train ? trainById(a, r.train as number) : undefined, cars = r.cars as Car[], e = ENGINE[r.engine as string], load = l ? lineLoad(g, l) : [], put = (engine: string, next: Car[]) => { r.engine = engine; r.cars = next.slice(0, ENGINE[engine].cars); a.sound.play('click'); a.sheets.redraw(); }, info = l ? trip(g, l.stops, l.round, e.id, cars) : null, w = strain(e.id, cars), list = engines(g); if (t && !list.some((q) => q.id === t.engine)) list.push(ENGINE[t.engine]);
    const words = w > 1.15 ? ['Too heavy. It will crawl.', 'bad'] : info && info.steep * e.climb * (0.35 + w) > 1.1 ? ['It will be slow on the hills.', 'bad'] : w > 0.85 ? ['A full load for this engine.', ''] : ['Pulls this easily.', 'good'], price = () => (t ? g.swapCost(t, e.id, cars) : g.trainCost(e.id, cars) - g.freeWagon(cars));
    const go = () => { if (t) { if (g.swap(t.id, e.id, [...cars]) === null) { a.sound.play('buy'); a.sheets.back(); } return; } const made = g.buyTrain(e.id, [...cars], l!.id); if (typeof made === 'string') { a.sound.play('no'); return; } a.sound.play('buy'); a.sound.toot(e.id); a.goTo(l!.stops[0]); a.hud.bought(made); a.sheets.close(); };
    return { title: t ? `Change ${trainName(t)}` : 'New train', sub: l ? l.name : '', pic: enginePic(a, { engine: e.id, paint: t?.paint, hat: t?.hat }), size: 'mid', body: [
      h('div.sideways', {}, h('div.pickrow', {}, list.map((q) => h(`button.pick${q.id === e.id ? '.on' : ''}`, { onclick: () => put(q.id, cars) }, img(a.booth.engine(q.id)), q.name, h('small', {}, q.cost ? money(q.cost) : 'yours'))))),
      h('p.small', {}, h('b', {}, `${e.made}. `), e.note), h('div.row', {}, meter('Speed', e.top / 3.6), meter('Pull', Math.sqrt(e.pull / 100)), meter('Hills', 1 - Math.sqrt(e.climb / 8.5))),
      h('h3', {}, `Wagons, ${cars.length} of ${e.cars}`), CAR_IDS.filter((c) => carOpen(g, c)).map((c) => { const n = cars.filter((v) => v === c).length, on = [...new Set(load.filter((v) => v.car === c).map((v) => v.g))]; return h('div.wag', {}, img(a.booth.car(c, l ? LINE_COLORS[l.color % LINE_COLORS.length] : '#b5764a', c === 'open' ? on[0] ?? '' : '')), h('div', {}, h('b', {}, CARS[c].name), h('div.small.soft', {}, on.length ? `For ${on.map((v) => lc(good(v))).join(', ')}` : 'Nothing for it here', h('span.nowrap', {}, `, ${money(CARS[c].cost)}`))), h(`button.step${n ? '' : '.off'}`, { 'aria-label': `One ${CARS[c].name} fewer`, onclick: () => { const i = cars.lastIndexOf(c); if (i >= 0) put(e.id, cars.filter((_, q) => q !== i)); } }, icon('minus')), h('span.n.num', {}, String(n)), h(`button.step${cars.length < e.cars ? '' : '.off'}`, { 'aria-label': `One more ${CARS[c].name}`, onclick: () => { if (cars.length < e.cars) put(e.id, [...cars, c]); else a.sound.play('no'); } }, icon('plus'))); }),
      h('p.small', {}, h(`b${words[1] ? `.${words[1]}` : ''}`, {}, words[0]), info && ` ${l!.round ? 'Once round' : 'One way'} is ${miles(info.len)} and takes about ${clock(info.secs)}.`), g.s.vouchers > 0 && !t && h('p.small.good', {}, 'One wagon is free, with thanks from a friend.'),
    ], foot: pay(a, t ? 'Change the train' : 'Buy this train', price, go, 'btn.red.big.wide') };
  },
};
const meter = (name: string, v: number): HTMLElement => h('div.grow', {}, h('div.small.soft', {}, name), bar(() => Math.max(0.06, v)));

const track: Panel = {
  key: (a, r) => { const s = a.game.net.segs.get(r.id!); return s && s.type !== STATION ? `${s.type}|${s.double}|${s.stone}|${s.fast}|${a.game.s.gives.length}|${s.snow > 0.05}|${a.game.closed(s)}` : null; },
  open: (a, r) => a.view.mark(r.id!), close: (a) => a.view.mark(0),
  draw: (a, r) => {
    const g = a.game, s = g.net.segs.get(r.id!)!, i = Math.min(r.i ?? 0, s.kinds.length); let steep = 0, bridge = 0, tunnel = 0; for (let k = 0; k < s.kinds.length; k++) { const l = s.cum[k + 1] - s.cum[k]; steep = Math.max(steep, Math.abs(s.hs[k + 1] - s.hs[k]) / l); if (s.kinds[k] === BRIDGE) bridge += l; if (s.kinds[k] === TUNNEL) tunnel += l; }
    const done = (f: unknown) => { if (f === null || f === undefined) { a.sound.play('build'); a.sheets.close(); a.hud.note({ title: 'Done', text: 'Undo gives the full price back.', icon: 'undo' }); } else a.sound.play('no'); }, spot = s.type === LINE && !s.double ? g.net.loopSpot(s, i) : -1;
    return { title: s.type === LOOP ? 'Passing place' : s.double ? 'Double track' : 'Single track', sub: `${miles(s.len)}, ${steepWord(steep).toLowerCase()}`, body: [
      h('p.small.soft', {}, s.type === LOOP ? 'Two trains can pass each other here.' : s.double ? 'Trains run both ways at once.' : 'One train at a time. Others wait at the nearest station or passing place.'),
      h('div.facts', {}, bridge > 0 && h('span', {}, icon('bridge'), `${miles(bridge)} of ${s.stone ? 'stone' : 'wooden'} bridge`), tunnel > 0 && h('span', {}, icon('hill'), `${miles(tunnel)} of tunnel`), h('span', {}, icon('clock'), () => `${Math.round(g.traffic.hot.track.get(s.id) ?? 0)} seconds of waiting lately`)),
      g.closed(s) && h('p.bad', {}, 'Closed for now. The water is over it.'), s.snow > 0.05 && h('p.bad', {}, () => `Snow slows trains by ${Math.round(s.snow * 60)}% here.`), g.floods(s) && h('p.small.soft', {}, 'A wooden bridge over the Lark closes in a flood.'), g.tidal(s) && h('p.small.soft', {}, 'The sea covers this track twice a day.'),
      s.type === LINE && !s.double && h('div.card', {}, img(a.booth.thing('signal'), 'pic'), h('div.grow', {}, h('h4', {}, 'Passing place'), h('div.small.soft', {}, spot >= 0 ? 'Two trains can pass here.' : 'There is no straight stretch long enough at this spot.')), spot >= 0 && pay(a, 'Add', () => g.loopCost(), () => done(g.addLoop(s.id, i)), 'btn')),
      s.type === LINE && !s.double && g.has('double') && h('div.card', {}, img(a.booth.thing('track'), 'pic'), h('div.grow', {}, h('h4', {}, 'Second track'), h('div.small.soft', {}, 'One track for each direction, all the way along.')), pay(a, 'Lay', () => g.doubleCost(s), () => done(g.double(s.id)), 'btn')),
      !s.fast && g.has('rails') && h('div.card', {}, img(a.booth.thing('track'), 'pic'), h('div.grow', {}, h('h4', {}, 'Heavy rail'), h('div.small.soft', {}, 'Trains run a fifth faster here.')), pay(a, 'Build', () => g.fastCost(s), () => done(g.setFast(s.id)), 'btn')),
      bridge > 0 && !s.stone && g.has('stone') && h('div.card', {}, img(a.booth.thing('bridge'), 'pic'), h('div.grow', {}, h('h4', {}, 'Rebuild in stone'), h('div.small.soft', {}, 'Stays open in floods and high wind.')), pay(a, 'Build', () => g.stoneCost(s), () => done(g.setStone(s.id)), 'btn')),
      sure(a, [icon('trash'), 'Take it up'], `Take it up for ${money(Math.round(g.worth(s) * g.refund))}?`, () => { const back = g.removeTrack(s.id); a.sound.play('lift'); a.sheets.close(); a.hud.note({ title: 'Track taken up', text: `${money(back)} back. Undo puts it down again.`, icon: 'undo' }); }),
    ] };
  },
};

const jobs: Panel = {
  key: (a) => `${a.game.s.offers.map((o) => o.id)}|${a.game.s.jobs.map((o) => o.id)}|${a.game.has('jobs')}`, open: (a) => { a.seen.offers = a.game.s.count.offers ?? 0; },
  draw: (a) => {
    const g = a.game, max = jobMax(g); if (!g.has('jobs')) return { title: 'Jobs', body: h('p', {}, 'Once Pottle End is a village, people will start asking you for favors. You pick the ones you like.') };
    const card = (j: Job, on: boolean) => { const w = person(g, j.who); return h(`div.card.col${on ? '.new' : ''}`, {}, h('div.row.top', {}, img(face(a, j.who), 'pic'), h('div.grow', {}, h('h4', {}, w.name), h('div.small.soft', {}, w.role), !on && h('p.quote', { style: 'margin-top:4px' }, w.ask[j.ask] ?? ''))), h('div.row', {}, img(a.booth.thing(j.g), 'pic'), h('div.grow', {}, h('b', {}, jobText(a, j)), h('div.small', {}, h('b.good', {}, money(j.pay)), j.gift && ` and ${presentText(j.gift)}`))),
      on ? h('div.row', {}, bar(() => j.got / j.n, 'big'), h('span.num.small', {}, () => `${count(j.got)} / ${j.n}`), h('span.chip.num', {}, icon('clock'), () => clock((j.until - g.s.tick) / 10))) : h('div.row', {}, h('button.btn.grow', { class: () => (g.s.jobs.length >= max ? 'off' : ''), onclick: () => { if (takeJob(g, j.id)) { a.sound.play('snap'); a.sheets.redraw(); } else a.sound.play('no'); } }, h('span', {}, 'Take it', h('small', {}, `${clock(j.secs)} to do it`))), h('button.btn.pale', { onclick: () => { dropJob(g, j.id); a.sound.play('page'); a.sheets.redraw(); } }, 'Not this one')),
      on && h('div.row', {}, h('button.btn.pale.grow', { onclick: () => { a.goTo(j.to); a.sound.play('click'); } }, icon('target'), `Show ${g.specOf(j.to).name}`), sure(a, 'Give up', 'Let it go?', () => { dropJob(g, j.id); a.sheets.redraw(); }))); };
    return { title: 'Jobs', sub: `${g.s.jobs.length} of ${max} in hand`, size: 'mid', body: [g.s.jobs.map((j) => card(j, true)), g.s.offers.length > 0 && h('h3', {}, g.s.jobs.length >= max ? 'On the board. Finish one to take another' : 'On the board'), g.s.offers.map((j) => card(j, false)), !g.s.offers.length && h('p.soft', {}, 'The board is empty for the moment. Somebody will need something soon.'), h('p.small.soft', {}, 'Leaving a job costs nothing. Missing one only costs its reward.')] };
  },
};
const ADVICE_ICON: Record<string, string> = { slow: 'signal', grow: 'city', pile: 'crate', lost: 'map', idle: 'van', empty: 'dot' };
const over: Panel = {
  key: (a) => overview(a.game).map((v) => v.kind + v.title).join('|') + Math.floor(a.game.time / 6), open: (a) => { a.heat = true; a.stopFollow(); a.labels.update(); if (!a.wide || a.view.at.d < 18) a.view.look(a.view.at.x, a.view.at.y, Math.max(a.view.at.d, 20)); }, close: (a) => { a.heat = false; a.labels.update(); },
  draw: (a) => { const g = a.game, list = overview(g); return { title: 'Overview', sub: 'Red track is where trains wait the most', body: [
    h('div.row', {}, h('div.stat', {}, h('b.num', {}, () => money(g.s.flow.reduce((x, y) => x + y, 0))), h('span', {}, 'last minute')), h('div.stat', {}, h('b.num', {}, () => `${g.trains.filter((t) => t.phase === 'run' && t.v > 0.05).length} / ${g.trains.length}`), h('span', {}, 'trains moving'))),
    list.length ? list.map((v) => h(`button.card${v.kind === 'slow' || v.kind === 'lost' ? '.hot' : ''}`, { onclick: () => { if (v.train) { a.follow = v.train; a.sheets.push({ k: 'train', id: v.train }); } else if (v.line) a.sheets.push({ k: 'line', id: v.line }); else if (v.place !== undefined) { a.sheets.push({ k: 'place', id: v.place }); a.goTo(v.place); } } }, img(a.booth.thing(v.good ?? ADVICE_ICON[v.kind]), 'pic'), h('div.grow', {}, h('h4', {}, v.title), h('div.small.soft', {}, v.text), v.part !== undefined && bar(() => v.part!, 'gold')), icon('next', 'soft'))) : h('p', {}, 'All is well. Nothing needs you right now, so it is a good moment to build something.'),
  ] }; },
};

const goal: Panel = {
  key: (a, r) => goals(a.game).map((v) => v.id).join() + (r.tab ?? ''), 
  draw: (a, r) => {
    const g = a.game, v = goals(g).find((q) => q.kind === r.tab) ?? goals(g)[0], w = person(g, v.who); return { title: v.kind === 'near' ? 'Next' : v.kind === 'later' ? 'Later in this stretch' : 'The big one', sub: w.name, pic: face(a, v.who), body: [
      h('div.say', {}, h('b', { style: 'font:700 18px/1.25 var(--head)' }, v.text), h('p', { style: 'margin-top:4px' }, v.tip)), v.kind !== 'dream' && v.need > 1 && h('div.row', {}, bar(() => { const q = goals(g).find((x) => x.id === v.id); return q ? q.have / q.need : 1; }, 'big'), h('span.num.small', {}, () => { const q = goals(g).find((x) => x.id === v.id); return q ? `${count(q.have)} / ${count(q.need)}` : ''; })), v.kind === 'dream' && projectOf(g) && projectBody(a),
      v.id === 'cards' ? h('button.btn.red.wide', { onclick: () => a.nextCard() }, 'Look at the maps') : v.place >= 0 && h('button.btn.wide', { onclick: () => { a.goTo(v.place); a.openPlace(v.place); } }, icon('target'), `Go to ${g.specOf(v.place).name}`),
    ] };
  },
};
const seasonPanel: Panel = { key: (a) => `${a.game.season}|${a.game.s.haps.map((x) => x.id + x.on)}`, draw: (a) => { const g = a.game, left = () => SEASON - (g.time % SEASON), next = (g.season + 1) % 4; return { title: SEASON_NAMES[g.season], sub: `Year ${g.year}`, pic: a.booth.thing(['flowers', 'sun', 'leaf', 'snow'][g.season]), body: [h('p', {}, SEASON_TEXT[g.season]), h('div.row', {}, bar(() => g.seasonPart, 'gold'), h('span.small.num', {}, () => `${clock(left())} until ${SEASON_NAMES[next].toLowerCase()}`)), g.s.haps.length ? g.s.haps.map((x) => h('div.card', {}, img(a.booth.thing(HAP[x.id].icon), 'pic'), h('div.grow', {}, h('h4', {}, HAP[x.id].name), h('div.small', {}, x.told || g.idea('season') ? hapText(g, x) : 'Something is on its way.'), h('div.small.soft', {}, HAP[x.id].tip)), h('span.num.small.nowrap', {}, () => (x.on ? `${clock((x.to - g.s.tick) / 10)} left` : `in ${clock((x.from - g.s.tick) / 10)}`)))) : h('p.small.soft', {}, 'Nothing on the calendar just now.')] }; } };
const SEASON_TEXT = ['Sheep are shorn and wool is plentiful. The Lark runs high.', 'Long days. Plums ripen, and milk needs to hurry in the heat.', 'Harvest. Grain comes in at twice the rate, and leaves come down.', 'Snow settles on high track. A plough keeps it clear.'];
const purse: Panel = { key: (a) => `${a.game.s.income.length}|${Math.floor(a.game.s.tick / 600)}|${a.game.s.debt > 0}`, draw: (a) => { const g = a.game, all = g.s.income.slice(-10), top = Math.max(1, ...all, 1), due = g.trains.reduce((v, t) => v + g.keepOf(t), 0) * 0.75 ** g.idea('dividend'); return { title: () => money(g.s.cash), sub: 'In the purse', pic: a.booth.thing('coin'), body: [h('div.row', {}, h('div.stat', {}, h('b.num', {}, () => money(g.s.flow.reduce((x, y) => x + y, 0))), h('span', {}, 'takings, last minute')), h('div.stat', {}, h('b.num', {}, money(due + g.trackKeep())), h('span', {}, 'trains and track, a minute'))), all.length > 1 && [h('h3', {}, 'The last minutes'), h('div.row', { style: 'align-items:flex-end;height:74px;gap:4px' }, all.map((v, i) => h('div.grow', { title: money(v), style: `height:${Math.max(4, (v / top) * 100)}%;background:${i === all.length - 1 ? 'var(--good)' : '#a9c9a0'};border-radius:5px 5px 2px 2px` }))), h('div.row.small.soft', {}, h('span.grow', {}, `${all.length} minutes ago`), h('span', {}, `Best ${money(top)}`))], g.s.debt > 0 && h('div.card', {}, img(a.booth.thing('purse'), 'pic'), h('div.grow', {}, h('h4', {}, () => `You owe the Co-op ${money(g.s.debt)}`), h('div.small.soft', {}, '15% of your takings goes to paying it back. There is no hurry.'))), g.canUndo && h('button.btn.pale', { onclick: () => { a.undo(); a.sheets.redraw(); } }, icon('undo'), 'Undo the last building work')] }; } };

const book: Panel = {
  key: (a, r) => `${r.tab ?? 'journey'}|${Object.keys(a.game.s.feats).length}|${a.game.s.letters.length}|${a.game.s.done.length}|${a.game.s.stage}|${r.i ?? ''}`,
  open: (a, r) => { r.tab ??= a.game.s.letters.length > (a.seen.letters ?? 0) ? 'letters' : Object.keys(a.game.s.feats).length > (a.seen.feats ?? 0) ? 'badges' : 'journey'; mark(a, r); },
  draw: (a, r) => {
    const tab = r.tab ?? 'journey', set = (t: string) => () => { r.tab = t; r.i = undefined; mark(a, r); a.sound.play('page'); a.sheets.redraw(); }, T = (id: string, name: string) => h(`button.tab${tab === id ? '.on' : ''}`, { onclick: set(id) }, name, h('span.dot', { style: 'top:2px' }, () => unread(a, id)));
    return { title: 'The Book', size: 'tall', tabs: h('div.tabs', {}, T('journey', 'Journey'), T('badges', 'Badges'), T('letters', 'Letters')), body: tab === 'badges' ? badges(a, r) : tab === 'letters' ? letters(a, r) : journey(a) };
  },
};
/** Notes what has been looked at, so the little counts go away. */
function mark(a: App, r: Ref): void { if (r.tab === 'badges') a.seen.feats = Object.keys(a.game.s.feats).length; if (r.tab === 'letters') a.seen.letters = a.game.s.letters.length; a.game.s.marks.seenFeats = a.seen.feats ?? 0; a.game.s.marks.seenLetters = a.seen.letters ?? 0; }
export function unread(a: App, tab?: string): string { const f = Object.keys(a.game.s.feats).length - (a.seen.feats ?? 0), l = a.game.s.letters.length - (a.seen.letters ?? 0), n = tab === 'badges' ? f : tab === 'letters' ? l : tab ? 0 : f + l; return n > 0 ? String(n) : ''; }
function journey(a: App): Kid {
  const g = a.game, now = taskNow(g), st = g.s.stage <= 5 ? STAGES[g.s.stage - 1] : null, reg = g.s.regions[g.s.regions.length - 1], big = projectOf(g);
  return [h('div.row', {}, h('div.grow', {}, h('div.small.soft', {}, st ? `Part ${st.n} of the Vale` : reg ? `Region ${reg.n} over the pass` : 'Over the pass'), h('h2', { style: 'font:700 22px/1.15 var(--head)' }, st?.name ?? reg?.name ?? 'The wider country'), h('p.soft', {}, st?.note ?? (reg ? kindOf(reg.kind).land : '')))),
    g.s.ideaCards.length + g.s.regionCards.length > 0 && h('button.btn.red.wide', { onclick: () => a.nextCard() }, g.s.ideaCards.length ? 'Pick an idea' : 'Choose the next land'),
    tasksOf(g).map((t) => { const done = g.s.done.includes(t.id), on = t === now; return h(`div.card${on ? '.new' : ''}`, { style: done || on ? '' : 'opacity:.6' }, done ? h('span.good', {}, icon('check')) : img(face(a, t.who), 'pic'), h('div.grow', {}, h('b', {}, t.text), on && h('div.small.soft', {}, t.tip), on && bar(() => { const [x, y] = t.of(g); return x / y; })), t.gives?.[0] && GIVES[t.gives[0]] && !done && h('span.small.soft', {}, GIVES[t.gives[0]][0])); }), big && h('div.card.col.new', {}, h('div.row', {}, img(a.booth.thing(`deco/${big.deco}`), 'pic'), h('div.grow', {}, h('h4', {}, big.name), h('div.small.soft', {}, big.text))), projectBody(a)),
    g.s.ideas.length > 0 && [h('h3', {}, 'Ideas you have picked'), h('div.row.wrap', {}, g.s.ideas.map((id) => h('span.chip', { title: IDEA[id].text }, img(a.booth.thing(IDEA[id].icon)), IDEA[id].name)))], h('h3', {}, 'So far'), h('div.row.wrap', {}, ([['Earned', money(g.s.earned)], ['Track laid', miles(g.s.count.track ?? 0)], ['Trips', count(g.s.count.trips ?? 0)], ['Time played', clock(g.time)]] as const).map(([k, v]) => h('div.stat', {}, h('b.num', {}, v), h('span', {}, k)))), h('button.setrow', { onclick: () => a.sheets.push({ k: 'settings' }) }, icon('gear'), h('b', {}, 'Settings'))];
}
function badges(a: App, r: Ref): Kid {
  const g = a.game, got = Object.keys(g.s.feats).length, f = r.i !== undefined ? FEATS[r.i] : undefined;
  return [h('div.row', {}, bar(() => got / FEATS.length, 'gold'), h('b.num', {}, `${got} of ${FEATS.length}`)), f && (() => { const has = g.s.feats[f.id] !== undefined, [x, y] = f.of(g); return h('div.card.new', {}, img(a.booth.thing(f.icon), 'pic'), h('div.grow', {}, h('h4', {}, f.hidden && !has ? 'A secret' : f.name), h('div.small', {}, f.hidden && !has ? 'You will know it when you find it.' : f.text), !has && !f.hidden && h('div.small.soft.num', {}, `${count(Math.min(x, y))} of ${count(y)}`), f.gift && (has || !f.hidden) && h('div.small.good', {}, has ? 'It left something behind.' : 'Leaves something behind.'))); })(),
    ['Milestones', 'Mastery', 'Experiments', 'Discoveries', 'Friends', 'Silly'].map((group) => [h('h3', {}, group), h('div.badges', {}, FEATS.map((v, i) => ({ v, i })).filter((q) => q.v.group === group).map(({ v, i }) => { const has = g.s.feats[v.id] !== undefined, hide = v.hidden && !has, [x, y] = v.of(g); return h(`button.badge${has ? '.got' : ''}`, { onclick: () => { r.i = i; a.sound.play('click'); a.sheets.redraw(); const s = document.querySelector('#sheet .scroll'); if (s) s.scrollTop = 0; } }, h('span.disc', {}, hide ? h('b.soft', { style: 'font-size:24px' }, '?') : img(a.booth.thing(v.icon))), hide ? 'Secret' : v.name, !has && !hide && y > 1 && bar(() => x / y, 'thin')); }))])];
}
function letters(a: App, r: Ref): Kid {
  const g = a.game, ids = Object.keys(g.s.people), who = typeof r.who === 'string' ? r.who : '', list = [...g.s.letters].reverse().filter((l) => !who || l[1].startsWith(`${who}:`)).slice(0, 60);
  return [h('div.sideways', {}, h('button.chip', { onclick: () => { r.who = ''; a.sheets.redraw(); } }, 'Everyone'), ids.map((id) => h(`button.chip${who === id ? '.on' : ''}`, { style: who === id ? 'background:#cfe3c4' : '', onclick: () => { r.who = id; a.sound.play('click'); a.sheets.redraw(); } }, img(face(a, id)), person(g, id).name.split(' ')[0]))), who && (() => { const p = person(g, who); return h('div.card', {}, img(a.booth.figure(p.id, p.look), 'pic'), h('div.grow', {}, h('h4', {}, p.name), h('div.small.soft', {}, `${p.role}${g.isOpen(p.home) ? `, ${g.specOf(p.home).name}` : ''}`), h('div.small', {}, `${g.s.people[who]?.jobs ?? 0} jobs done for them`))); })(),
    list.map(([tick, key]) => { const l = letterText(g, key); return h('div.row.top', {}, img(face(a, l.who.id), 'pic', ''), h('div.say.grow', {}, h('b', {}, l.who.name), h('p.quote', {}, l.text), h('div.small.soft', {}, `${SEASON_NAMES[Math.floor(tick / 10 / SEASON) % 4]}, year ${Math.floor(tick / 10 / SEASON / 4) + 1}`, l.gift && h('span.good', {}, l.gift.startsWith('cash') ? `, with ${money(+l.gift.split(':')[1])}` : l.gift.startsWith('paint') ? ', with a tin of paint' : l.gift.startsWith('hat') ? ', with a parcel for an engine' : ', with a present for the village')))); }), !list.length && h('p.soft', {}, 'No letters yet.')];
}

export const PANELS: Record<string, Panel> = { place, train, assign, dress, lines, line, builder, track, jobs, overview: over, goal, season: seasonPanel, purse, book, settings };

// ---- Cards in the middle ----

export const MODALS: Record<string, Modal> = {
  milestone: { key: () => 'x', draw: (a, r) => { const st = STAGES[(r.stage ?? 1) - 1], next = STAGES[r.stage ?? 1], deco = a.game.s.deco[a.game.s.deco.length - 1]; return h('div.board', {}, deco && img(a.booth.thing(`deco/${deco[0]}`), 'hero'), h('h2', {}, String(r.name)), h('p.quote', {}, r.stage! <= 5 ? st.done : 'It stands where nothing stood before. People come from three valleys away to look at it.'), next && h('div.say', {}, h('b', {}, `Next: ${next.name}. `), next.note), h('button.btn.red.big.wide', { onclick: () => a.sheets.dismiss() }, 'Go on')); }, close: (a) => setTimeout(() => a.nextCard(), 200) },
  ideas: { key: (a) => a.game.s.ideaCards.join() || null, draw: (a) => h('div.board.wide', {}, h('h2', {}, 'Pick one idea'), h('p.small.soft', {}, 'It changes how your railway works, for good.'), h('div.list.scroll', { style: 'display:grid;gap:8px' }, a.game.s.ideaCards.map((id) => h('button.choice', { onclick: () => a.pickIdea(id) }, img(a.booth.thing(IDEA[id].icon)), h('div', {}, h('h4', {}, IDEA[id].name), h('p', {}, IDEA[id].text))))), h('button.btn.pale', { onclick: () => { a.sheets.dismiss(); a.hud.note({ title: 'No hurry', text: 'The ideas wait for you in the Book.' }); } }, 'Decide later')) },
  regions: { key: (a) => a.game.s.regionCards.map((c) => c.seed).join() || null, draw: (a) => h('div.board.wide', {}, h('h2', {}, 'Where to next?'), h('p.small.soft', {}, 'The new land joins the railway you have. The others will come up again.'), h('div.list.scroll', { style: 'display:grid;gap:8px' }, a.game.s.regionCards.map((c, i) => h('button.choice', { onclick: () => a.pickRegion(i) }, img(a.booth.thing(`deco/${kindOf(c.kind).work[1]}`)), h('div', {}, h('h4', {}, c.name), h('p', {}, c.twists.map((t) => TWISTS[t].text).join(' ')), h('div.row', { style: 'gap:2px;margin-top:3px' }, c.goods.map((q) => { const im = img(a.booth.thing(q)); im.style.cssText = 'width:30px;height:30px'; return im; })))))), h('button.btn.pale', { onclick: () => a.sheets.dismiss() }, 'Decide later')) },
  found: { key: () => 'x', draw: (a) => h('div.board', {}, img(a.booth.engine('mossy'), 'hero'), h('h2', {}, 'Old Mossy'), h('p.quote', {}, 'Under the ferns, behind a wall of brambles, stands an engine nobody has fired up in forty years. There is a robin living in the cab.'), h('p', {}, 'She is yours now, and she costs nothing. You will find her when you put together a train.'), h('button.btn.red.big.wide', { onclick: () => a.sheets.dismiss() }, 'Hello, Mossy')) },
};
void live; void carries;
