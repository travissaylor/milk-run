/** Stages a scene without the interface, to look at the world itself. Query: x, y, d, day, tiers, t (seconds to run), stage. */
import { Game } from '../../src/sim/game.ts';
import { View } from '../../src/render/view.ts';
const q = new URLSearchParams(location.search), n = (k: string, d: number) => +(q.get(k) ?? d), g = new Game(7); g.s.cash = 1e6; g.s.stage = n('stage', 1);
if (g.s.stage > 1) for (let i = 0; i < 16; i++) if (g.specOf(i).stage <= g.s.stage) g.openPlace(i, true);
for (const d of (q.get('deco') ?? '').split(',').filter(Boolean)) { const [a, b] = d.split(':'); g.s.deco.push([a, +b]); }
const links = (q.get('links') ?? '0-1').split(',').map((v) => v.split('-').map(Number));
for (const [a, b] of links) { const p = g.plan({ place: a }, { place: b }, (q.get('style') ?? 'mine') as 'mine'); if (typeof p === 'string') console.log('error plan', a, b, p); else g.buildTrack(p); }
const tiers = (q.get('tiers') ?? '').split(',').filter(Boolean).map(Number); tiers.forEach((t, i) => { const p = g.s.places[i]; if (p) { p.tier = Math.floor(t); const need = g.needs(p); if (need) for (const [k, v] of need) p.got[k] = v * (t % 1); if (t >= 1.5) p.ups.platform = Math.min(3, Math.floor(t)); } });
const engines = (q.get('engines') ?? 'dot').split(','); let e = 0; for (const [a, b] of links) { const l = g.addLine([a, b]); if (l) g.buyTrain(engines[e % engines.length], (q.get('cars') ?? 'cool,cool,van').split(',') as 'cool'[], l.id); e++; }
for (const t of g.trains) { t.hat = q.get('hat') ?? ''; t.plough = q.has('plough'); t.paint = n('paint', 0); }
const c = document.getElementById('c') as HTMLCanvasElement, v = new View(c, g); (window as unknown as { v: View; g: Game }).v = v; (window as unknown as { g: Game }).g = g;
const size = () => v.resize(innerWidth, innerHeight, Math.min(3, devicePixelRatio)); size(); v.look(n('x', 38), n('y', 45), n('d', 11), true);
const steps = n('t', 14) * 10; for (let i = 0; i < steps; i++) g.step(); if (q.has('day')) g.s.tick = Math.round(((n('day', 0.4) - 0.36 + 1) % 1) * 1500 + n('season', 0) * 3000 + (n('season', 0) ? 1500 : 0)); v.refresh(true);
if (q.has('live')) { let last = performance.now(), acc = 0; const f = (t: number) => { const dt = Math.min(0.1, (t - last) / 1000); last = t; acc += dt; while (acc > 0.1) { g.step(); acc -= 0.1; } g.events.length = 0; v.frame(dt, acc / 0.1, true, 1); requestAnimationFrame(f); }; requestAnimationFrame(f); document.title = 'ready'; }
else { for (let i = 0; i < 40; i++) { if (i % 3 === 0) g.step(); v.frame(1 / 30, 0, true, 1); } document.title = 'ready'; console.log('calls', v.gl.info.render.calls, 'tris', v.gl.info.render.triangles); }
