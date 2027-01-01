import { runCart } from './pedlar.ts';
import { GOODS } from './goods.ts';
import type { Game, Place } from './game.ts';
import { DAY, SEASON } from './game.ts';
import { FEATS } from './feats.ts';
import { IDEA, IDEAS } from './ideas.ts';
import { PEOPLE, PERSON, type Letter, type Person } from './people.ts';
import { TIERS } from './places.ts';
import { cards, kindOf, KINDS, makeRegion, TWISTS, type Region } from './regions.ts';
import { pick, rand, randInt } from './rng.ts';
import { STAGES, type Progress, type Project, type Task } from './stages.ts';

export interface Job { id: number; who: string; kind: 'bring' | 'fresh' | 'people' | 'mail' | 'move'; g: string; n: number; to: number; from: number; got: number; secs: number; until: number; pay: number; gift: string; ask: number }
export interface Happening { id: string; from: number; to: number; place: number; told: boolean; on: boolean }
export interface Goal { kind: 'near' | 'later' | 'dream'; who: string; text: string; tip: string; have: number; need: number; place: number; id: string }

// ---- Where the journey stands ----

export const regionOf = (g: Game): Region | undefined => g.s.regions[g.s.regions.length - 1];
export function tasksOf(g: Game): Task[] { return g.s.stage <= 5 ? STAGES[g.s.stage - 1].tasks : regionOf(g) ? regionTasks(regionOf(g)!) : []; }
export const projectOf = (g: Game): Project | null => (g.s.stage <= 5 ? STAGES[g.s.stage - 1].project : g.s.regionCards.length ? null : regionOf(g)?.project ?? null);
const NAME = (g: Game, id: number) => g.specOf(id).name;

const memo = new Map<string, Task[]>();
/** What there is to do in a region over the pass. */
export function regionTasks(r: Region): Task[] {
  const k = `${r.n}:${r.name}`, had = memo.get(k); if (had) return had;
  const hub = r.places[0], maker = r.places[2] ?? r.places[1], raw = r.places[1], id = (s: string) => `r${r.n}:${s}`, who = r.person.id, out = maker.trades[0]?.out ?? 'bread', input = maker.trades[0]?.from?.[0] ?? raw.trades[0].out, k2 = 1 + r.n * 0.08, n = (v: number) => Math.round((v * k2) / 10) * 10, rich = Math.round((14000 * Math.pow(1.16, r.n)) / 1000) * 1000;
  const gives: Record<number, string> = { 1: 'glow', 2: 'comet' };
  const list: Task[] = [
    { id: id('join'), who, text: `Join ${hub.name} to your railway`, tip: `${TWISTS[r.twists[0]].name}. ${TWISTS[r.twists[0]].text}`, place: hub.id, pay: 4000 * r.n, of: (g) => [[2, 15, 14, 0, ...g.s.places.filter((p) => p.id >= 100 && p.id < hub.id).map((p) => p.id)].some((a) => g.isOpen(a) && g.linked(a, hub.id)) ? 1 : 0, 1] },
    { id: id('raw'), who, text: `Bring ${n(60)} ${GOODS[input].name.toLowerCase()} to ${maker.name}`, tip: `${maker.name} turns ${GOODS[input].name.toLowerCase()} into ${GOODS[out].name.toLowerCase()}.`, place: maker.id, carry: [input, maker.id], pay: 6000 * r.n, gives: [gives[r.n] ?? 'cash', `open:r${r.n}`], of: (g) => [g.s.count[`to:${maker.id}:${input}`] ?? 0, n(60)] },
    { id: id('sell'), who, text: `Sell ${n(80)} ${GOODS[out].name.toLowerCase()} from ${maker.name}`, tip: 'Towns back in the Vale pay well for things from far away.', place: maker.id, carry: [out, -1], pay: 8000 * r.n, of: (g) => [Math.max(0, (g.s.count[`got:${out}`] ?? 0) - (g.s.marks[id('sell')] ?? 0)), n(80)] },
    { id: id('people'), who, text: `Bring ${n(200)} passengers to ${hub.name}`, tip: 'People will go a long way to see somewhere new.', place: hub.id, carry: ['people', hub.id], pay: 9000 * r.n, of: (g) => [g.s.count[`to:${hub.id}:people`] ?? 0, n(200)] },
    { id: id('grow'), who, text: `Have three villages in ${r.name}`, tip: 'Tap a place to see what it needs.', pay: 12000 * r.n, of: (g) => [r.places.filter((p) => g.isOpen(p.id) && g.at(p.id).tier >= 1).length, 3] },
    { id: id('rich'), who: 'winnie', text: `Take $${rich.toLocaleString('en-US')} in one minute`, tip: 'Look for the train that waits the longest.', pay: 15000 * r.n, of: (g) => [g.s.count.best ?? 0, rich] },
  ];
  memo.set(k, list); return list;
}
export const doneTask = (g: Game, id: string): boolean => g.s.done.includes(id);
export const taskNow = (g: Game): Task | undefined => tasksOf(g).find((t) => !doneTask(g, t.id));
export function projectParts(g: Game, p: Project): { good: string; have: number; need: number }[] { return p.goods.map(([good, need]) => ({ good, have: Math.min(need, Math.floor(g.s.project.got[good] ?? 0)), need })); }
export function growGoal(g: Game): { text: string; place?: number; of(g: Game): Progress } {
  if (g.s.stage <= 5) return STAGES[g.s.stage - 1].grow; const r = regionOf(g); if (!r) return { text: 'Choose where the line goes next', of: () => [0, 1] };
  return { text: `${r.places[0].name} becomes a market town`, place: r.places[0].id, of: (q) => [q.isOpen(r.places[0].id) ? Math.min(2, q.at(r.places[0].id).tier) + (q.at(r.places[0].id).tier >= 2 ? 0 : q.progress(q.at(r.places[0].id)) * 0.99) : 0, 2] };
}
/** May the big project be paid for yet? */
export function projectReady(g: Game): { goods: boolean; grow: boolean } { const p = projectOf(g); if (!p) return { goods: false, grow: false }; const [h, n] = growGoal(g).of(g); return { goods: projectParts(g, p).every((v) => v.have >= v.need), grow: h >= n }; }

/** The three things to want: one for now, one for later in this stretch and one to dream about. */
export function goals(g: Game): Goal[] {
  const out: Goal[] = [], t = taskNow(g), p = projectOf(g), gr = growGoal(g), who = g.s.stage > 5 ? regionOf(g)?.person.id ?? 'ivy' : 'ivy';
  if (g.s.regionCards.length) out.push({ kind: 'near', id: 'cards', who: 'ivy', text: 'Choose where the line goes next', tip: 'Every land has its own goods and its own trouble.', have: 0, need: 1, place: -1 });
  else if (t) { const [have, need] = t.of(g); out.push({ kind: 'near', id: t.id, who: t.who, text: t.text, tip: t.tip, have, need, place: t.place ?? -1 }); }
  else if (p) {
    const part = projectParts(g, p).filter((v) => v.have < v.need).sort((a, b) => a.have / a.need - b.have / b.need)[0], [h, n] = gr.of(g);
    if (part) out.push({ kind: 'near', id: 'part', who: p.place < 16 ? 'mabel' : who, text: `Bring ${GOODS[part.good].name.toLowerCase()} to ${NAME(g, p.place)}`, tip: `For ${low(p.name)}.`, have: part.have, need: part.need, place: p.place });
    else if (h < n) out.push({ kind: 'near', id: 'grow', who: 'mabel', text: gr.text, tip: 'Tap the place to see what is missing.', have: h, need: n, place: gr.place ?? -1 });
    else out.push({ kind: 'near', id: 'cash', who: 'brass', text: `Save up for ${low(p.name)}`, tip: 'Everything else is ready.', have: Math.max(0, Math.floor(g.s.cash)), need: p.cash, place: p.place });
  }
  const [h, n] = gr.of(g);
  // What is already the goal for now is not said twice.
  const said = out[0]?.id === 'grow' ? gr.place : undefined;
  if (h < n && !g.s.regionCards.length && out[0]?.id !== 'grow') out.push({ kind: 'later', id: 'grow', who: 'mabel', text: gr.text, tip: 'Places grow when they get what they ask for.', have: h, need: n, place: gr.place ?? -1 });
  else { const next = nextToGrow(g, said); if (next) out.push({ kind: 'later', id: 'next', who: g.specOf(next.id).keeper ?? 'mabel', text: `${NAME(g, next.id)} becomes a ${TIERS[next.tier + 1].toLowerCase()}`, tip: 'The place that is closest to growing.', have: g.progress(next), need: 1, place: next.id }); else out.push(haul(g)); }
  if (p) { const parts = projectParts(g, p), have = parts.reduce((v, q) => v + q.have / q.need, 0) / parts.length; out.push({ kind: 'dream', id: 'project', who, text: p.name, tip: p.text, have: have * 0.6 + Math.min(1, Math.max(0, g.s.cash) / p.cash) * 0.4, need: 1, place: p.place }); }
  else out.push({ kind: 'dream', id: 'lands', who, text: 'See every kind of land there is', tip: `There are ${KINDS.length} of them beyond the tunnel. You have a railway in ${new Set(g.s.regions.map((r) => r.kind)).size}.`, have: new Set(g.s.regions.map((r) => r.kind)).size, need: KINDS.length, place: -1 });
  return out;
}
/** When every place is as big as it gets there is still a round number ahead. */
function haul(g: Game): Goal { let have = 0; for (const k in g.s.count) if (k.startsWith('got:')) have += g.s.count[k]; let need = 1000; while (need <= have) need *= 2; return { kind: 'later', id: `haul${need}`, who: 'brass', text: `Deliver ${need.toLocaleString('en-US')} loads in all`, tip: 'Everything counts, from milk to passengers.', have: Math.floor(have), need, place: -1 }; }
const low = (s: string) => s.replace(/^The /, 'the ');
export function nextToGrow(g: Game, not?: number): Place | undefined { return g.s.places.filter((p) => p.tier < 3 && p.id !== not && g.net.station.has(p.id)).sort((a, b) => g.progress(b) - g.progress(a))[0]; }

/** Pays for the big project. This ends the stage, or finishes a region. */
export function fundProject(g: Game): boolean {
  const p = projectOf(g), r = projectReady(g); if (!p || !r.goods || !r.grow || !g.spend(p.cash)) return false;
  for (const t of tasksOf(g)) if (!doneTask(g, t.id)) { g.s.done.push(t.id); for (const v of t.gives ?? []) give(g, v); }
  gift(g, `deco:${p.deco}:${p.place}`); g.s.project = { got: {} }; g.wantsReset(); news(g, `project:${p.id}`); g.events.push({ t: 'milestone', stage: g.s.stage, name: p.name });
  g.s.ideaCards = ideaCards(g); if (g.s.stage > 5) g.count('works');
  if (g.s.stage < 5) openStage(g, g.s.stage + 1); else { if (g.s.stage === 5) { g.s.stage = 6; news(g, 'stage:6'); } g.s.regionCards = cards(g.s, g.s.regions); g.events.push({ t: 'net' }); g.net.version++; }
  letters(g); return true;
}
export function openStage(g: Game, n: number): void {
  g.s.stage = n; g.wantsReset(); g.net.version++; news(g, `stage:${n}`); g.events.push({ t: 'stage', stage: n });
  for (const p of g.specs()) if (p.stage === n && !p.after) g.openPlace(p.id);
}
export function chooseRegion(g: Game, i: number): Region | null {
  const c = g.s.regionCards[i]; if (!c) return null; const known = [...new Set(g.s.regions.flatMap((r) => r.places.flatMap((p) => p.trades.map((t) => t.out))))];
  const { region, table } = makeRegion(c, g.s.regions, known); g.s.regions.push(region); g.s.regionCards = []; g.s.stage = 5 + region.n; g.wantsReset(); g.addTable(table, region);
  for (const p of region.places) if (!p.after) g.openPlace(p.id); g.s.marks[`r${region.n}:sell`] = g.s.count[`got:${region.places[2]?.trades[0]?.out}`] ?? 0;
  if (region.twists.includes('thirst')) give(g, 'well'); if (region.twists.includes('snow')) give(g, 'plough'); if (region.twists.includes('wind')) give(g, 'stone');
  meet(g, region.person.id); news(g, `region:${region.n}`); g.net.version++; g.events.push({ t: 'region', n: region.n }); return region;
}
function ideaCards(g: Game): string[] {
  const pool = IDEAS.filter((i) => (i.from ?? 1) <= g.s.stage && !g.idea(i.id)), from = pool.length >= 3 ? pool : [...pool, ...IDEAS.filter((i) => g.idea(i.id) === 1)], out: string[] = [];
  while (out.length < 3 && from.length) out.push(from.splice(randInt(g.s, from.length), 1)[0].id); return out;
}
export function chooseIdea(g: Game, id: string): boolean { if (!g.s.ideaCards.includes(id) || !IDEA[id]) return false; g.s.ideas.push(id); g.s.ideaCards = []; news(g, `idea:${id}`); g.wantsReset(); return true; }

// ---- Unlocks, gifts and letters ----

export function news(g: Game, id: string): void { if (!g.s.news.some((n) => n[1] === id)) g.s.news.push([g.s.tick, id]); }
export function give(g: Game, id: string): void {
  if (id === 'cash') return;
  if (id.startsWith('open:')) { for (const p of g.specs()) if (p.after === id.slice(5)) g.openPlace(p.id); return; }
  if (g.s.gives.includes(id)) return; g.s.gives.push(id); news(g, `give:${id}`); g.events.push({ t: 'give', id }); if (id === 'jobs') g.s.offerAt = g.s.tick;
}
export function gift(g: Game, id: string): void {
  const [kind, a, b] = id.split(':');
  if (kind === 'cash') { g.s.cash += +a; g.s.earned += +a; return; }
  if (g.s.gifts.includes(id)) return; g.s.gifts.push(id); if (kind === 'deco') { g.s.deco.push([a, +b]); g.events.push({ t: 'deco', id: a, place: +b }); } else news(g, id);
}
export function person(g: Game, id: string): Person {
  const p = PERSON[id]; if (p) return p; const r = g.s.regions.find((v) => v.person.id === id)!, k = kindOf(r.kind), s = r.person.seed, hats = ['wool', 'straw', 'flat', 'scarf', 'bowler', 'beret', 'cap', 'bonnet'] as const;
  return { id, name: r.person.name, role: r.person.role, home: r.places[0].id, likes: [...r.places.slice(1, 4).map((q) => q.trades[0]?.out).filter(Boolean), 'bread', 'cheese', 'jam', 'people'], look: [k.colors[0], k.colors[1], ['#2b1d18', '#a4552a', '#c9b48a', '#8a4b2a', '#b9b4ae'][s % 5], ['#f0c7a0', '#e6b48e', '#c98d66', '#8d5a3c', '#7a4a2e'][(s >> 3) % 5], hats[(s >> 5) % hats.length], ['basket', 'lantern', 'spool', 'map', 'letter'][(s >> 7) % 5]],
    ask: ['We are not used to asking. But since you are here.', 'It would mean a great deal, and there would be cake.', 'Everyone said you would say yes. No pressure.'],
    letters: [
      { when: `r:${r.n}`, text: `Welcome to ${r.name}. ${k.land} ${TWISTS[r.twists[0]].text}` }, { when: `t:r${r.n}:join`, text: `I heard it before I saw it. The whole of ${r.places[0].name} came out in its slippers.` },
      { when: `t:r${r.n}:raw`, text: `${r.places[2]?.name ?? r.places[1].name} is busy again. You can see the lights from the hill. I walked up to look, twice.`, gift: `paint:${1 + (r.n * 3) % 11}` }, { when: `tier:${r.places[0].id}:2`, text: `${r.places[0].name} has a market now. I bought a hat. I did not need a hat.` }, { when: `w:${r.n}`, text: `It is done, and it is better than the drawing. Nobody here will forget who carried it.`, gift: `hat:${['anchor', 'icicle', 'fern', 'plume', 'coin', 'heart'][r.n % 6]}` },
    ] };
}
export function meet(g: Game, id: string): void { if (g.s.people[id]) return; g.s.people[id] = { jobs: 0 }; news(g, `meet:${id}`); }
function when(g: Game, who: string, w: string): boolean {
  const [k, a, b, c] = w.split(':');
  switch (k) { case 'start': return true; case 't': return doneTask(g, w.slice(2)); case 's': return g.s.stage >= +a; case 'tier': return g.isOpen(+a) && g.at(+a).tier >= +b; case 'jobs': return (g.s.people[who]?.jobs ?? 0) >= +a; case 'r': return g.s.regions.length >= +a; case 'w': return (g.s.count.works ?? 0) >= +a; case 'c': return c !== undefined ? (g.s.count[`${a}:${b}`] ?? 0) >= +c : (g.s.count[a] ?? 0) >= +b; default: return false; }
}
/** Sends every letter whose moment has come, one from each person at a time. The first one is always the introduction. */
export function letters(g: Game): void {
  // One at a time, with a little room to read each.
  const past = g.s.letters[g.s.letters.length - 1]; if (past && g.s.tick - past[0] < 350) return; const sent = new Set(g.s.letters.map((l) => l[1]));
  for (const id of [...PEOPLE.map((p) => p.id), ...g.s.regions.map((r) => r.person.id)]) {
    const p = person(g, id), met = sent.has(`${id}:${p.letters[0].when}`), l: Letter | undefined = (met ? p.letters : p.letters.slice(0, 1)).find((v) => !sent.has(`${id}:${v.when}`) && when(g, id, v.when)); if (!l) continue;
    meet(g, id); g.s.letters.push([g.s.tick, `${id}:${l.when}`]); g.events.push({ t: 'letter', who: id, text: l.text, gift: l.gift }); if (l.gift) gift(g, l.gift); return;
  }
}
export const letterText = (g: Game, key: string): { who: Person; text: string; gift?: string } => { const at = key.indexOf(':'), p = person(g, key.slice(0, at)), l = p.letters.find((v) => v.when === key.slice(at + 1))!; return { who: p, text: l?.text ?? '', gift: l?.gift }; };

// ---- Jobs ----

const jobRoom = (g: Game): number => 2 + (g.idea('friends') ? 1 : 0);
export const jobMax = jobRoom;
function makeJob(g: Game): Job | null {
  const met = Object.keys(g.s.people).filter((id) => !g.s.offers.some((o) => o.who === id) && !g.s.jobs.some((o) => o.who === id)), s = g.s; if (!met.length) return null;
  const made = new Set(s.places.filter((p) => g.net.station.has(p.id)).flatMap((p) => g.trades(p).map((t) => t.out)));
  for (let i = 0; i < 12; i++) {
    const who = pick(s, met), p = person(g, who), g0 = pick(s, p.likes), good = GOODS[g0]; if (!good) continue;
    const homes = [p.home, ...s.places.map((q) => q.id)].filter((id) => g.isOpen(id) && g.net.station.has(id)); if (!homes.length) continue; const to = rand(s) < 0.6 ? homes[0] : pick(s, homes);
    const soon = g0 === 'people' ? s.gives.includes('coach') && s.places.some((q) => q.tier > 0 && q.id !== to && g.net.station.has(q.id)) : g0 === 'mail' ? s.gives.includes('mail') : made.has(g0) && !g.trades(g.at(to)).some((t) => t.out === g0) && (!good.season || good.season.includes(g.season));
    if (!soon) continue;
    const scale = 0.8 + rand(s) * 0.7, size = 10 + s.stage * 5, n = Math.max(6, Math.round(size * scale * (g0 === 'people' ? 1.6 : g0 === 'mail' ? 0.5 : 1))), far = 18 + s.stage * 2, each = g0 === 'people' ? 7 : g0 === 'mail' ? 18 : good.price * 1.2, fresh = good.life > 0 && rand(s) < 0.5, style = rand(s), gifts = GIFTS.filter((v) => !s.gifts.includes(v));
    const pay = Math.round((n * each * (0.9 + s.stage * 0.12) * (fresh ? 1.4 : 1) * (style < 0.35 && gifts.length ? 0.55 : style < 0.6 ? 0.8 : 1.35) * (g.idea('friends') ? 1.4 : 1)) / 5) * 5, secs = Math.round((200 + far * 3 + n * 2.2) / 30) * 30;
    return { id: s.next++, who, kind: g0 === 'people' ? 'people' : g0 === 'mail' ? 'mail' : fresh ? 'fresh' : 'bring', g: g0, n, to, from: -1, got: 0, secs, until: s.tick + 3300, pay, gift: style < 0.35 && gifts.length ? pick(s, gifts) : style < 0.6 ? 'wagon' : '', ask: randInt(s, p.ask.length) };
  }
  return null;
}
const GIFTS = ['paint:2', 'paint:12', 'paint:13', 'hat:bobble', 'hat:lamp', 'hat:kite', 'hat:pie', 'hat:teapot', 'paint:14', 'hat:duck', 'paint:15'];
export function takeJob(g: Game, id: number): boolean {
  const i = g.s.offers.findIndex((o) => o.id === id); if (i < 0 || g.s.jobs.length >= jobRoom(g)) return false; const [j] = g.s.offers.splice(i, 1); j.until = g.s.tick + j.secs * 10; g.s.jobs.push(j);
  if (j.kind === 'move') g.stow(g.at(j.from), j.g, j.n, 0); g.wantsReset(); g.s.offerAt = Math.max(g.s.offerAt, g.s.tick + 250); return true;
}
export function dropJob(g: Game, id: number): void { g.s.offers = g.s.offers.filter((o) => o.id !== id); g.s.jobs = g.s.jobs.filter((o) => o.id !== id); g.wantsReset(); }
/** Goods that arrive may be what somebody is waiting for. */
export function jobGoods(g: Game, place: number, good: string, n: number, fresh: number): void {
  for (const j of [...g.s.jobs]) {
    if (j.to !== place || j.g !== good || (j.kind === 'fresh' && fresh < 0.6)) continue; j.got += n; if (j.got < j.n) continue;
    g.s.jobs = g.s.jobs.filter((o) => o !== j); g.wantsReset(); g.s.cash += j.pay; g.s.earned += j.pay; g.count('jobs'); if (j.kind === 'move') g.count('circus'); meet(g, j.who); g.s.people[j.who].jobs++; if (j.gift === 'wagon') g.s.vouchers++; else if (j.gift) gift(g, j.gift);
    g.events.push({ t: 'job', job: j, ok: true });
  }
}
function runJobs(g: Game): void {
  const s = g.s; for (const j of [...s.jobs]) if (s.tick >= j.until) { s.jobs = s.jobs.filter((o) => o !== j); if (j.kind === 'move') for (const p of s.places) delete p.stock[j.g]; g.wantsReset(); g.count('missed'); g.events.push({ t: 'job', job: j, ok: false }); }
  const had = s.offers.length; s.offers = s.offers.filter((o) => s.tick < o.until); if (s.offers.length < had) s.offerAt = Math.max(s.offerAt, s.tick + 100);
  if (s.gives.includes('jobs') && s.offers.length < 3 && s.tick >= s.offerAt) { const j = makeJob(g); s.offerAt = s.tick + (j ? 220 + randInt(s, 200) : 100); if (j) { s.offers.push(j); if (!s.count.offers) news(g, 'offer'); g.count('offers'); g.events.push({ t: 'offer', job: j }); } }
}

// ---- Seasons and happenings ----

export interface HapInfo { id: string; name: string; season: number[]; from: number; icon: string; soon: string; now: string; tip: string }
export const HAPS: HapInfo[] = [
  { id: 'flood', name: 'Spring flood', season: [0], from: 2, icon: 'wave', soon: 'The Lark is rising. Wooden bridges will close for a while.', now: 'Wooden bridges are closed until the water drops.', tip: 'Stone bridges stay open. A second way round helps too.' },
  { id: 'shearing', name: 'Shearing week', season: [0], from: 3, icon: 'wool', soon: 'Four hundred sheep want a haircut.', now: 'Wool comes in three times as fast.', tip: 'Have empty vans ready at Wether Fell.' },
  { id: 'fair', name: 'County fair', season: [1, 0], from: 1, icon: 'flag', soon: 'The fair is coming to {place}.', now: '{place} pays half as much again for everything, and everyone wants to go.', tip: 'Send coaches and anything good to eat.' },
  { id: 'heat', name: 'Heat wave', season: [1], from: 2, icon: 'sun', soon: 'It is going to be hot. Milk will not enjoy it.', now: 'Fresh goods spoil twice as fast. Tonic water and ice sell for double.', tip: 'Short trips for the milk, and ice houses if you have them.' },
  { id: 'harvest', name: 'Harvest rush', season: [2], from: 2, icon: 'grain', soon: 'The barley is nearly ready, all of it at once.', now: 'Grain comes in four times as fast.', tip: 'Lend the farm a few more open wagons.' },
  { id: 'leaves', name: 'Leaves on the line', season: [2], from: 1, icon: 'leaf', soon: 'The woods are about to let go of their leaves.', now: 'Slopes are slippery. Climbing is much slower.', tip: 'Level track and hill engines hardly notice.' },
  { id: 'blizzard', name: 'Snow on the pass', season: [3], from: 3, icon: 'snow', soon: 'Snow is on its way to the high track.', now: 'It is snowing hard above the tree line.', tip: 'One plough keeps the track clear for everyone behind it.' },
  { id: 'post', name: 'Midwinter post', season: [3], from: 2, icon: 'mail', soon: 'Everyone is writing to everyone.', now: 'Four times the letters, and they are in a hurry.', tip: 'Mail vans between towns that lie far apart.' },
  { id: 'frost', name: 'Frost fair', season: [3], from: 1, icon: 'lamp', soon: 'They are setting up stalls on the ice at {place}.', now: '{place} pays half as much again for everything, and everyone wants to go.', tip: 'Cheese, bread and jam. And coaches.' },
  { id: 'bake', name: 'The baking contest', season: [1, 2], from: 3, icon: 'bread', soon: '{place} is looking for judges with a good appetite.', now: 'Bread, flour, cheese and jam sell for double in {place}.', tip: 'Point a few vans at it before it starts.' },
  { id: 'balloon', name: 'Balloon race', season: [0, 1], from: 4, icon: 'balloon', soon: 'Somebody is ironing a very large piece of silk in {place}.', now: 'Everyone wants to see the balloons. Passengers to {place} pay double.', tip: 'Coaches. All of them.' },
  { id: 'stars', name: 'Falling stars', season: [2, 3], from: 5, icon: 'moon', soon: 'Nils says the sky over {place} will come down tonight.', now: 'Passengers to {place} pay two and a half times as much.', tip: 'A quick coach train up the mountain, and a warm hat.' },
  { id: 'circus', name: 'The circus', season: [0, 1, 2], from: 2, icon: 'tent', soon: 'Zelda Marvello is looking for a railway.', now: 'The circus is in town. See the job board.', tip: 'It travels in open wagons.' },
];
/** Happenings that belong to one town, picked when they are planned. */
const FESTIVE = ['fair', 'frost', 'bake', 'balloon'];
export const HAP: Record<string, HapInfo> = Object.fromEntries(HAPS.map((h) => [h.id, h]));
export const happens = (g: Game, id: string): boolean => g.s.haps.some((h) => h.on && h.id === id);
export const hapText = (g: Game, h: Happening): string => (h.on ? HAP[h.id].now : HAP[h.id].soon).replace('{place}', h.place >= 0 ? NAME(g, h.place) : '');
function plan(g: Game): void {
  // At the start of each season, decide what it brings. Later on there is time for two things.
  const s = g.s, season = g.season, base = s.tick, slots = s.stage >= 3 ? [0.32, 0.72] : [0.42], early = g.idea('season') ? 250 : 0; void early;
  for (const at of slots) {
    const last = s.lastHaps, open = HAPS.filter((h) => h.season.includes(season) && h.from <= Math.min(5, s.stage) && !s.haps.some((q) => q.id === h.id) && !last.slice(-4).includes(h.id) && (h.id !== 'circus' || g.has('jobs') && s.places.filter((p) => g.net.station.has(p.id)).length > 4) && (h.id !== 'post' || g.has('mail')) && (h.id !== 'stars' || g.isOpen(15) && g.net.station.has(15)) && (h.id !== 'flood' || [...g.net.segs.values()].some((q) => q.kinds.includes(1))));
    if (!open.length) continue; const fresh = open.filter((h) => !s.count[`hap:${h.id}`]), h = pick(s, fresh.length ? fresh : open), towns = s.places.filter((p) => p.tier >= 1 && g.net.station.has(p.id)); const local = FESTIVE.includes(h.id); if (local && !towns.length) continue;
    const from = base + Math.round(at * SEASON * 10); s.haps.push({ id: h.id, from, to: from + (h.id === 'flood' ? 500 : 750), place: h.id === 'stars' ? 15 : local ? pick(s, towns).id : -1, told: false, on: false }); s.lastHaps.push(h.id); if (s.lastHaps.length > 8) s.lastHaps.shift();
  }
}
function runHaps(g: Game): void {
  const s = g.s; if (s.tick % (SEASON * 10) === 0) { g.events.push({ t: 'season', season: g.season }); if (s.stage > 1 || s.done.length > 4) plan(g); }
  for (const h of [...s.haps]) {
    if (!h.told && s.tick >= h.from - (g.idea('season') ? 1100 : 750)) { h.told = true; g.events.push({ t: 'soon', hap: h }); }
    if (!h.on && s.tick >= h.from) { h.on = true; g.wantsReset(); news(g, `hap:${h.id}`); g.count(`hap:${h.id}`); s.count.harvest = h.id === 'harvest' ? 0 : s.count.harvest ?? 0; if (h.id === 'circus') circus(g); g.events.push({ t: 'now', hap: h }); }
    if (s.tick >= h.to) { s.haps = s.haps.filter((q) => q !== h); g.wantsReset(); g.events.push({ t: 'over', hap: h }); }
  }
}
function circus(g: Game): void {
  const s = g.s, on = s.places.filter((p) => g.net.station.has(p.id)); if (on.length < 3) return; const a = pick(s, on), b = on.filter((p) => p !== a && g.linked(a.id, p.id)).sort((x, y) => g.far(a.id, y.id) - g.far(a.id, x.id))[0]; if (!b) return; meet(g, 'zelda');
  const n = 15 + s.stage * 5; s.offers = [{ id: s.next++, who: 'zelda', kind: 'move', g: 'circus', n, to: b.id, from: a.id, got: 0, secs: 420, until: s.tick + 1500, pay: Math.round((n * (26 + s.stage * 9)) / 10) * 10, gift: '', ask: randInt(s, 3) }, ...s.offers.slice(0, 2)]; g.events.push({ t: 'offer', job: s.offers[0] });
}
/** Is the sea over the low track right now? */
export const tide = (g: Game): number => 0.5 + 0.5 * Math.sin((g.time / DAY) * Math.PI * 4);
export const HIGH_TIDE = 0.72;

/** Each load that a big project is waiting for is worth a word when the last of it arrives. */
function parts(g: Game): void {
  const p = projectOf(g); if (!p) return; const list = projectParts(g, p);
  for (const v of list) {
    const k = `part:${p.id}:${v.good}`; if (v.have < v.need || g.s.marks[k]) continue; g.s.marks[k] = 1; g.count(`part:${p.id}`); const n = g.s.count[`part:${p.id}`], left = list.filter((q) => q.have < q.need).length, extra = p.bonus?.[n - 1];
    news(g, k); g.events.push({ t: 'part', good: v.good, name: p.name, place: p.place, left }); if (extra) { if (extra.includes(':')) gift(g, extra); else give(g, extra); }
  }
}

// ---- Every second ----

export function second(g: Game): void {
  const s = g.s; runHaps(g); runJobs(g); runCart(g);
  for (const t of tasksOf(g)) {
    // The first stretch goes step by step. After that a goal further down the list may be reached early.
    if (doneTask(g, t.id)) continue; const [have, need] = t.of(g); if (have < need) { if (s.stage === 1) break; continue; }
    s.done.push(t.id); s.cash += t.pay; s.earned += t.pay; g.events.push({ t: 'task', task: t.id, text: t.text, pay: t.pay }); for (const v of t.gives ?? []) give(g, v); break;
  }
  parts(g); letters(g);
  if (s.tick % 20 === 0) for (const f of FEATS) if (s.feats[f.id] === undefined) { const [h, n] = f.of(g); if (h >= n) { s.feats[f.id] = s.tick; if (f.gift) gift(g, f.gift); g.events.push({ t: 'feat', id: f.id }); } }
}
