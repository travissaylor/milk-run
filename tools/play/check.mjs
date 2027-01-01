/**
 * Plays the built game with real touches and checks that it holds together: npm run play [-- name …]
 * With GAME_URL set it plays that address instead, for example the public one.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const own = !process.env.GAME_URL; let server = null;
if (own) { const { preview } = await import('vite'); if (!existsSync('dist/index.html')) throw new Error('Run npm run build first.'); server = await preview({ preview: { port: 5231, strictPort: true }, logLevel: 'error' }); process.env.GAME_URL = 'http://127.0.0.1:5231/milk-run/'; }
const { phone, wait } = await import('./phone.mjs');
const SAVE = { early: readFileSync('tests/saves/stage2.txt', 'utf8'), late: readFileSync('tests/saves/stage5.txt', 'utf8') };
const SIZES = { small: [375, 667], phone: [402, 874], side: [874, 402], low: [667, 375], laptop: [1280, 800] };
const must = (ok, what) => { if (!ok) throw new Error(what); };
/** Leaves the page as when another app is opened, or the phone is locked, and comes back. */
const leave = async (f) => { const say = (on) => f.game((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); dispatchEvent(new Event(h ? 'pagehide' : 'pageshow')); }, on); await say(true); await wait(150); await say(false); await wait(120); };
const now = new AsyncLocalStorage();
const begin = async (o) => { const f = await phone(o); now.getStore().f = f; await f.go(); await enter(f); return f; };
/** Starts playing. A card that was waiting is put aside. */
const enter = async (f) => { await f.tap('.play'); await wait(1000); await f.game(() => { const a = window.app; if (a.sheets.modal) a.sheets.dismiss(); }); await wait(100); };
/** Every panel and card there is, filled with something from the game that is open. */
const everything = (f) => f.game(() => {
  const a = window.app, g = a.game, t = g.trains[0], l = g.s.lines[0], seg = [...g.net.segs.values()].filter((s) => s.type === 0).sort((x, y) => y.kinds.length - x.kinds.length)[0];
  return [{ k: 'lines' }, { k: 'lines', tab: 'trains' }, { k: 'line', id: l.id }, { k: 'train', id: t.id }, { k: 'builder', id: l.id, engine: t.engine, cars: [...t.cars] }, { k: 'dress', id: t.id }, { k: 'assign', id: t.id }, { k: 'place', id: 0 }, { k: 'place', id: 2 }, { k: 'track', id: seg.id, i: 3 }, { k: 'jobs' }, { k: 'overview' }, { k: 'book' }, { k: 'book', tab: 'journey' }, { k: 'book', tab: 'badges' }, { k: 'book', tab: 'letters' }, { k: 'goal', tab: 'near' }, { k: 'goal', tab: 'mid' }, { k: 'goal', tab: 'dream' }, { k: 'season' }, { k: 'purse' }, { k: 'settings' }, { card: 'milestone', stage: 2, name: 'The bridge' }, { card: 'ideas' }, { card: 'regions' }, { card: 'found' }];
});
const show = (f, r) => f.game((q) => {
  const a = window.app, g = a.game; a.paused = true; a.sheets.closeAll(); if (a.mode) a.setMode(null); document.getElementById('notes').replaceChildren();
  if (q.card) { if (q.card === 'ideas' && !g.s.ideaCards.length) g.s.ideaCards = ['hands', 'sand', 'tea']; if (q.card === 'regions' && !g.s.regionCards.length) g.s.regionCards = [['coast', 'tide', 'salt'], ['snow', 'snow', 'ice'], ['wood', 'groves', 'timber']].map(([kind, twist, good], n) => ({ seed: n * 7, kind, name: `The land of ${kind}`, goods: [good, 'toys', 'wool'], twists: [twist, 'quiet'] })); a.sheets.pop({ ...q, k: q.card }); } else a.open({ ...q });
}, r);
const buttons = (f) => f.p.evaluate(() => [...document.querySelectorAll('#modal button, #modal input, #sheet button, #sheet input')].filter((e) => !document.getElementById('modal') || e.closest('#modal')).map((e, i) => { e.dataset.n = i; const r = e.getBoundingClientRect(); return { i, off: e.disabled || e.getAttribute('aria-disabled') === 'true' || r.width === 0, name: (e.getAttribute('aria-label') || e.textContent || e.type).trim().slice(0, 50), on: e.classList.contains('on') || e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-pressed') === 'true', tag: e.type }; }));
const mark = (f) => f.p.evaluate(() => { const a = window.app; return [document.getElementById('ui').innerHTML.replace(/ data-n="\d+"/g, ''), document.getElementById('notes').innerHTML, JSON.stringify(a.game.s), JSON.stringify(a.prefs), a.mode?.id, a.follow, a.heat, a.view.at.x.toFixed(2), a.view.at.d.toFixed(2)].join('~'); });

/** The first minutes with a finger: lay track, buy a train, earn, leave the page for good and come back. */
const opening = (o) => async () => {
  const f = await begin({ seed: 5, ...o }); await wait(1800); const a = await f.place(0), b = await f.place(1);
  await f.drag([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [b[0], b[1] + (o.touch === false || o.engine === 'webkit' ? 0 : 50)]], { hold: 250 }); await wait(500); await f.tap(f.text('Build')); await wait(500);
  must(await f.game(() => window.app.game.net.segs.size > 0), 'No track was laid'); await f.tap(f.text('Run a train here')); await wait(600); await f.tap(f.text('Buy this train')); await wait(600);
  const cash = await f.game(() => window.app.game.s.cash); await f.run(150); must(await f.game(() => window.app.game.s.cash) > cash, 'The first train earned nothing'); await wait(400);
  await f.game(() => dispatchEvent(new Event('pagehide'))); await f.p.reload(); await f.p.waitForFunction(() => window.app?.view && !document.getElementById('cover')); await wait(1200); must(await f.game(() => [...window.app.view.trains.seen.values()].some((v) => v.show > 0.9)), 'The title shows no train'); await f.tap('.play'); await wait(700); must(await f.game(() => window.app.game.trains.length === 1), 'The train was gone after a reload');
  for (const [id, k] of [['#t-line', 'lines'], ['#t-jobs', 'jobs'], ['#t-overview', 'overview'], ['#t-book', 'book']]) { await f.tap(id); await wait(250); must(await f.game(() => window.app.sheets.top?.k) === k, `${id} did not open`); await f.tap('#shut'); await wait(200); }
  await f.tap('#t-track'); await wait(300); must(await f.game(() => window.app.mode?.id) === 'track', 'Track did not open'); return f;
};
/** Every tap counts once, also on a phone that takes the touch and then never sends the click. */
const clicks = (o) => async () => {
  const f = await begin(o), sent = () => f.game(() => window.sent);
  for (const dropped of [false, true]) {
    await f.game((d) => { window.sent = 0; if (d) addEventListener('touchend', (e) => e.preventDefault(), { passive: false }); else addEventListener('click', () => { window.sent++; }); }, dropped);
    for (const id of ['#t-line', '#t-jobs', '#t-overview', '#t-book']) { await f.tap(id); await wait(200); must(await f.game(() => !!window.app.sheets.top), `${id} did not open`); await f.tap('#shut'); await wait(200); must(await f.game(() => !window.app.sheets.top), `${id} did not shut`); }
    must(await sent() === 8, `8 taps made ${await sent()} clicks`);
  }
  await f.game(() => { const a = window.app; a.sheets.open({ k: 'dress', id: a.game.trains[0].id }); }); await wait(300); await f.tap('#sheet input[type=text]'); await wait(200); must(await f.game(() => document.activeElement?.tagName) === 'INPUT', 'The name of a train could not be changed'); await f.game(() => { window.app.sheets.closeAll(); window.sent = 8; }); await wait(200);
  // A long hold, and a finger that slides away, press nothing.
  const q = await f.p.locator('#t-line').boundingBox(), x = q.x + q.width / 2, y = q.y + q.height / 2; await f.fire('touchStart', [[x, y]]); await wait(800); await f.fire('touchEnd', []); await wait(250); await f.drag([[x, y], [x, y + 20]]); await wait(250); must(await sent() === 8, 'A hold or a slide counted as a tap'); return f;
};
/** Opens every panel, leaves the page, comes back, and presses every button in it. Each has to do something. */
const pressing = (o, part, of) => async () => {
  const f = await begin(o), all = await everything(f), dead = []; let n = 0, put = 0; const first = await f.game(() => JSON.stringify(window.app.game.s));
  for (const [i, r] of all.entries()) {
    if (i % of !== part) continue; const name = r.card ?? r.k + (r.tab ? `/${r.tab}` : ''); await show(f, r); await leave(f); let list = await buttons(f); if (!list.some((b) => !b.off)) { dead.push(`${name}: no buttons at all`); continue; }
    // The last few of a long list stand for the rest of it.
    const pick = list.filter((b) => !b.off && !b.on && b.tag !== 'text'), some = pick.length > 14 ? [...pick.slice(0, 9), ...pick.slice(-5)] : pick;
    for (const b of some) {
      if (/^(Export|Import)$/.test(b.name)) continue; if (await f.game((s) => JSON.stringify(window.app.game.s) !== s, first)) { if (++put % 8 === 0) { await f.p.reload(); await f.p.waitForFunction(() => window.app?.view && !document.getElementById('cover')); await enter(f); } await f.game((s) => window.app.replace(JSON.parse(s)), first); } await f.game(() => { const a = window.app; a.prefs.still = true; a.applyPrefs(); }); await show(f, r); await leave(f); await buttons(f); const was = await mark(f), at = f.p.locator(`[data-n="${b.i}"]`);
      try { if (b.tag === 'range') { const q = await at.boundingBox(); await f.tapAt(q.x + q.width * 0.2, q.y + q.height / 2); } else await f.tap(at); } catch (e) { dead.push(`${name}: ${b.name}: ${e.message.split('\n')[0]}`); continue; } await wait(60); n++; if (await mark(f) === was) dead.push(`${name}: "${b.name}" did nothing`);
    }
    await f.game(() => { const a = window.app; a.sheets.closeAll(); if (a.mode) a.setMode(null); }); await wait(60); await f.tap('#t-line'); await wait(150); if (await f.game(() => window.app.sheets.top?.k) !== 'lines') dead.push(`${name}: the tools were dead afterwards`);
  }
  must(!dead.length, dead.join('\n    ')); return f.note = `${n} buttons`, f;
};
/** At each size: nothing to press is too small, off the screen or under something else. */
const sizes = (name, o) => async () => {
  const [w, h] = SIZES[name], f = await begin({ w, h, touch: name !== 'laptop', dpr: 1, ...o }), bad = []; const look = async (what) => bad.push(...(await f.p.evaluate(() => [...document.querySelectorAll('button, input[type=range], a[href]')].filter((e) => e.offsetParent && !e.closest('.away') && !(document.getElementById('modal') && !e.closest('#modal'))).flatMap((e) => {
    const r = e.getBoundingClientRect(), s = (e.getAttribute('aria-label') || e.textContent || e.id).trim().slice(0, 30), out = []; if (r.width < 43.5 || r.height < 43.5) out.push(`${s} is ${r.width.toFixed(0)}x${r.height.toFixed(0)}`); const box = e.closest('.scroll, .sideways'), v = box?.getBoundingClientRect(); if (!box && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)) out.push(`${s} is off the screen`); if (box && !e.closest('.sideways') && (r.left < v.left - 1 || r.right > v.right + 1)) out.push(`${s} sticks out of its list`);
    if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX !== 'visible' && e.tagName === 'BUTTON') out.push(`${s} is cut short`); return out; }))).map((s) => `${what}: ${s}`)); await look('playing');
  for (const r of await everything(f)) { await show(f, r); await wait(380); await look(r.card ?? r.k + (r.tab ? `/${r.tab}` : '')); } await f.game(() => window.app.sheets.closeAll()); await f.tap('#t-track'); await wait(400); await look('laying track');
  must(!bad.length, [...new Set(bad)].join('\n    ')); return f;
};
/** A save goes out as a file and comes back in. Damaged ones are refused, and the older copy is used when the newer is broken. */
const saves = (o) => async () => {
  const f = await begin(o), key = () => f.game(() => { const s = window.app.game.s; return `${s.tick}:${Math.round(s.cash)}:${s.lines.length}`; }); await f.game(() => { window.app.paused = true; }); const was = await key(), file = join(tmpdir(), `milk-run-check-${o.engine ?? 'chromium'}.txt`);
  await f.game(() => { navigator.canShare = undefined; }); await f.tap('#gear'); await wait(300); const [d] = await Promise.all([f.p.waitForEvent('download'), f.tap(f.text('Export'))]); await d.saveAs(file); const text = readFileSync(file, 'utf8'); must(text.startsWith('milkrun1|'), 'The file is not a save');
  const give = async (t) => { writeFileSync(file, t); const [c] = await Promise.all([f.p.waitForEvent('filechooser'), f.tap(f.text('Import'))]); await c.setFiles(file); await wait(900); };
  await f.game(() => { for (let i = 0; i < 500; i++) window.app.game.step(); window.app.game.s.cash += 777; }); const later = await key(); await give(text.slice(0, -300)); must(await key() === later, 'A save that was cut short was let in'); await give(text); must(await key() === was, 'The railway did not come back from the file');
  await f.game(() => { window.app.save(); window.app.game.s.cash += 5; window.app.save(); }); const reload = async (hurt) => { await f.game((n) => { const k = ['milkrun.a', 'milkrun.b'].map((i) => [i, +(localStorage.getItem(i)?.split('|')[1] ?? 0)]).sort((a, b) => b[1] - a[1]); window.app.save = () => {}; window.app.store.save = () => true; for (const [i] of k.slice(0, n)) localStorage.setItem(i, localStorage.getItem(i).slice(0, 900)); }, hurt); await f.p.reload(); await f.p.waitForFunction(() => window.app?.view && !document.getElementById('cover')); await wait(200); };
  await reload(1); must((await key()).split(':')[2] === was.split(':')[2] && await f.p.locator('.play').textContent() === 'Carry on', 'The older copy was not used when the newer was damaged'); await f.tap('.play'); await wait(400); await f.game(() => { window.app.save(); window.app.save(); }); await reload(2); must(await f.p.getByText('could not be read').count() === 1, 'Nothing was said about a damaged save'); await f.tap('.play'); await wait(600); must(await f.game(() => window.app.game.s.lines.length === 0), 'A damaged save did not lead to a new table'); return f;
};
/** Two tabs with the same railway: the one that was played last wins, and the other one shows it. */
const tabs = (o) => async () => {
  const f = await begin(o), ready = (p) => p.waitForFunction(() => window.app?.view && !document.getElementById('cover')), q = await f.ctx.newPage(); await q.goto(f.p.url()); await ready(q); await q.evaluate(() => { const a = window.app; a.play(); a.save(); a.game.s.cash = 123456; a.save(); });
  await f.game(() => setTimeout(() => window.app.save(), 50)); await wait(1500); await ready(f.p); must(await f.p.getByText('another tab').count() === 1 && await f.game(() => Math.round(window.app.game.s.cash)) === 123456, 'The older tab did not take over what the newer one saved'); await q.close(); return f;
};
/** With a mouse, a card says what the pointer is over. With a finger there is none. */
const pointer = (o) => async () => {
  const f = await begin(o), tip = () => f.p.locator('#tip.on').textContent({ timeout: 2000 }), at = (x, y) => f.p.mouse.move(x, y, { steps: 3 }); await f.game(() => { const a = window.app; a.paused = true; const p = a.game.spot(0); a.view.look(p.x, p.y, 15, true); }); await wait(300);
  await at(...await f.place(0)); await wait(400); const name = await f.game(() => window.app.game.specOf(0).name); must((await tip()).startsWith(name), `The card says "${await tip()}" over ${name}`); await f.shot(join(tmpdir(), 'milk-run-pointer.png'));
  await at(...await f.game(() => { const a = window.app, t = a.game.trains.find((v) => v.phase === 'run'), w = a.view.trains.where(t.id); a.view.look(w.x, w.y, 12, true); const q = a.view.project(w.x, w.y, w.h + 0.2); return [q.x, q.y]; })); await wait(400); must((await tip()).length > 8 && !(await tip()).startsWith(name), 'The card says nothing about a train');
  const b = await f.p.locator('#t-book').boundingBox(); await at(b.x + 9, b.y + 9); await wait(300); must(await f.p.locator('#tip.on').count() === 0, 'The card stayed on over a button'); return f;
};
/** Another railway is brought in, and the old one is packed away, both before Play was pressed. */
const atTitle = (o) => async () => {
  const f = await phone(o); now.getStore().f = f; await f.go(); const file = join(tmpdir(), 'milk-run-title.txt'); writeFileSync(file, SAVE.late); await f.tap('#title .set'); await wait(300); const [c] = await Promise.all([f.p.waitForEvent('filechooser'), f.tap(f.text('Import'))]); await c.setFiles(file); await f.p.locator('#title').waitFor({ state: 'detached', timeout: 15000 });
  const again = async () => { await f.p.reload(); await f.p.waitForFunction(() => window.app?.view && !document.getElementById('cover')); await wait(300); return f.game(() => window.app.game.s.stage); }; must(await again() === 5, 'The railway from the file was gone after a reload');
  await f.tap('#title .set'); await wait(300); await f.tap(f.text('Start over')); await wait(300); await f.tap(f.p.locator('#sheet button.red, #sheet button', { hasText: /^(Yes|Pack)/ }).first()); await wait(1200); must(await again() === 1, 'The old railway was back after starting over');
  await f.tap('#title .set'); await wait(300); await f.tap(f.text('Bring it back')); await f.p.locator('#title').waitFor({ state: 'detached', timeout: 15000 }); must(await again() === 5, 'The railway that was packed away did not come back'); return f;
};
const offline = (o) => async () => {
  const f = await begin(o); await f.game(async () => { await navigator.serviceWorker.ready; for (let i = 0; i < 50 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 100)); }); await f.ctx.setOffline(true); await f.p.reload(); await f.p.waitForFunction(() => window.app?.view && !document.getElementById('cover'), null, { timeout: 30000 }); await enter(f); await f.tap('#t-line'); await wait(200); must(await f.game(() => window.app.sheets.top?.k) === 'lines', 'The game did not work offline'); return f;
};
/** A goal further down the list is met first. The card says so for a moment and then goes back to the goal that is still open. */
const outOfTurn = (o) => async () => {
  const f = await begin(o), text = () => f.p.locator('#goal-near .tx').textContent(), was = await text(); await f.game(() => { const a = window.app; a.hud.taskDone('Something else entirely', 50); }); await wait(300); must((await text()).includes('Something else'), 'Nothing was said about the goal that was met');
  await wait(2600); must(await text() === was, `The card still says "${await text()}"`); return f;
};
/** The graphics are taken away while a panel is open. */
const lost = (o) => async () => { const f = await begin(o); await f.tap('#t-line'); await wait(200); await f.game(() => window.app.view.gl.getContext().getExtension('WEBGL_lose_context').loseContext()); await wait(1800); must(!(await f.game(() => window.app.view.lost)), 'The picture did not come back'); await f.tap('#shut'); await wait(200); await f.tap('#t-book'); await wait(200); must(await f.game(() => window.app.sheets.top?.k) === 'book', 'The tools were dead'); return f; };
/** A big project is finished, its card is read, and the next land is chosen. */
const onward = (o) => async () => {
  const f = await begin(o), was = await f.game(() => { const g = window.app.game; g.s.cash = 5e6; return [g.s.stage, g.s.places.length]; });
  await f.game(() => { const g = window.app.game; for (const p of g.s.places) p.tier = Math.max(p.tier, 3); for (const k of ['planks', 'bricks', 'stone', 'cheese', 'cloth', 'jam', 'flour', 'coal', 'milk', 'wool', 'logs', 'grain', 'fruit', 'fish', 'glass', 'tools', 'parcels', 'people', 'mail', 'cream', 'bread', 'clay', 'sand', 'iron', 'steel']) g.s.project.got[k] = 1e5; }); await wait(1200); await f.tap('#goal-dream'); await wait(500);
  await f.tap(f.p.locator('#sheet .foot button, #sheet button.red').first()); await wait(3500); for (let i = 0; i < 6 && await f.game(() => !!window.app.sheets.modal || !!window.app.game.s.regionCards.length || !!window.app.game.s.ideaCards.length); i++) { if (await f.game(() => window.app.sheets.modal?.k === 'regions') && !f.between) { f.between = true; await f.tap(f.text('Decide later')); await wait(300); for (const r of await everything(f)) if (!r.card) { await show(f, r); await wait(60); } await f.game(() => { window.app.sheets.closeAll(); window.app.paused = false; }); await wait(200); }
    if (await f.game(() => !window.app.sheets.modal)) { await f.tap('#goal-near'); await wait(400); } await f.tap(f.p.locator('#modal .choice, #modal .btn.red').first()); await wait(1600); }
  const then = await f.game(() => { const g = window.app.game; return [g.s.stage, g.s.places.length]; }); must(then[0] === was[0] + 1 && then[1] > was[1], `Stage ${was} became ${then}`); await f.run(60); await f.tap('#t-book'); await wait(200); return f;
};
/** Two minutes of the same railway at every speed, with quick and with slow frames, end in exactly the same state. */
const speeds = (o) => async () => {
  const f = await begin(o), ends = await f.game(async () => {
    const a = window.app, first = JSON.stringify(a.game.save()), out = []; a.loop = () => {}; await new Promise((r) => setTimeout(r, 100));
    for (const [speed, dt] of [[1, 1 / 60], [2, 1 / 47], [3, 1 / 60], [3, 1 / 11]]) {
      a.replace(JSON.parse(first)); a.setSpeed(speed); a.view.gl.render = () => {}; const g = a.game, step = g.step.bind(g), to = g.s.tick + 1200; let end = ''; g.step = () => { step(); if (g.s.tick === to) end = JSON.stringify(g.save()); }; let t = performance.now(), n = 0; while (!end) { a.frame(dt, (t += dt * 1000)); if (++n % 100 === 0) await new Promise((r) => setTimeout(r)); } out.push(end);
    } return out;
  }); must(ends.every((v) => v === ends[0] && v.length > 1000), `The result depends on the speed: ${ends.map((v) => v.length)}`); f.note = `${ends.length} ways`; return f;
};
const weight = async () => { if (!own) return null; let n = 0; for (const e of readdirSync('dist', { recursive: true })) { const s = statSync(join('dist', e)); if (s.isFile()) n += s.size; } must(n < 5e6, `The game weighs ${(n / 1e6).toFixed(2)} MB`); return { note: `${(n / 1e6).toFixed(2)} MB in all`, close: () => [] }; };
/** Time between frames in the busiest scene with a slow processor. Runs by itself, after the rest. */
const frames = async () => {
  const f = await begin({ w: 402, h: 874, dpr: 3, save: SAVE.late, slow: 4 }); await f.game(() => { const a = window.app, c = a.game.spot(a.game.trains.length % 8); a.view.look(c.x, c.y, 16, true); }); await wait(3000);
  // The best of three, as other programs may be busy at the same time.
  let q = [99, 99]; for (let i = 0; i < 3; i++) { const v = await f.game(() => new Promise((ok) => { const t = []; let l = 0; const go = (x) => { if (l) t.push(x - l); l = x; if (t.length < 300) requestAnimationFrame(go); else { t.sort((a, b) => a - b); ok([t[150], t[285]]); } }; requestAnimationFrame(go); })); if (v[1] < q[1]) q = v; }
  f.note = `median ${q[0].toFixed(1)} ms, 95% within ${q[1].toFixed(1)} ms, processor slowed 4 times`; must(q[0] < 20 && q[1] < 35, f.note); return f;
};

const late = { save: SAVE.late }, early = { save: SAVE.early }, wk = { engine: 'webkit' }, fx = { engine: 'firefox', touch: false, w: 1280, h: 800, dpr: 1 }, side = { w: 874, h: 402 };
const LIST = {
  'opening, upright': opening({}), 'opening, on its side': opening(side), 'opening, WebKit': opening({ ...wk, w: 402, h: 874 }), 'opening, laptop': opening({ w: 1280, h: 800, touch: false, dpr: 1 }),
  ...Object.fromEntries([0, 1, 2, 3].map((i) => [`every button ${i + 1} of 4`, pressing({ ...late, dpr: 1 }, i, 4)])), 'every button, WebKit 1 of 2': pressing({ ...early, ...wk, ...side, dpr: 1 }, 0, 2), 'every button, WebKit 2 of 2': pressing({ ...early, ...wk, ...side, dpr: 1 }, 1, 2),
  ...Object.fromEntries(Object.keys(SIZES).map((k) => [`sizes, ${k}`, sizes(k, late)])), 'sizes, WebKit': sizes('phone', { ...early, ...wk }),
  'saves': saves(early), 'saves, WebKit': saves({ ...early, ...wk }), 'opening, Firefox': opening(fx), 'sizes, Firefox': sizes('laptop', { ...early, ...fx }), 'two tabs': tabs(early), 'from the title': atTitle(early), 'pointer': pointer({ ...late, w: 1280, h: 800, dpr: 1, touch: false }), 'offline': offline(early), 'graphics lost': lost(early), 'goal out of turn': outOfTurn(early), 'onward': onward(late), 'clicks': clicks({ ...early, ...side }), 'speeds': speeds({ ...late, dpr: 1 }), 'weight': weight,
};
const ask = process.argv.slice(2).filter((s) => s !== '--'), want = (k) => !ask.length || ask.some((s) => k.includes(s)), todo = Object.entries(LIST).filter(([k]) => want(k)); let bad = 0;
const run = async ([k, fn]) => { const t = Date.now(), box = { f: null }; try { const f = await now.run(box, fn), e = f ? await f.close() : []; box.f = null; if (e.length) throw new Error(`page errors: ${e[0]}`); console.log(`ok   ${k}${f?.note ? ` (${f.note})` : ''} ${((Date.now() - t) / 1000).toFixed(0)}s`); } catch (e) { bad++; console.log(`FAIL ${k}\n    ${e.message}`); await box.f?.p?.screenshot({ path: join(tmpdir(), `milk-run-${k.replace(/\W+/g, '-')}.png`) }).catch(() => {}); await box.f?.b.close(); } };
await Promise.all(Array.from({ length: +(process.env.JOBS ?? 3) }, async () => { while (todo.length) await run(todo.shift()); })); if (want('frames')) await run(['frames', frames]);
await server?.close(); console.log(bad ? `${bad} failed` : 'All good'); process.exit(bad ? 1 : 0);
