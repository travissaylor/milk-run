/** A pretend phone: opens the game in a browser and works it with real touches. */
import { chromium, firefox, webkit } from 'playwright';
export const BASE = process.env.GAME_URL ?? 'http://127.0.0.1:5230/milk-run/';
const GPU = ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'];
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function phone({ w = 390, h = 844, dpr = 2, touch = true, engine = 'chromium', url = BASE, save = null, seed = null, slow = 0 } = {}) {
  const b = engine === 'webkit' ? await webkit.launch() : engine === 'firefox' ? await firefox.launch({ firefoxUserPrefs: { 'webgl.force-enabled': true } }) : await chromium.launch({ args: process.platform === 'win32' ? GPU : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch && engine === 'chromium' }), p = await ctx.newPage(), errors = [];
  p.on('pageerror', (e) => errors.push(`${e.message}\n${(e.stack ?? '').split('\n').slice(0, 4).join('\n')}`)); p.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('interactive-widget')) errors.push(m.text().slice(0, 500)); });
  if (save) await ctx.addInitScript((s) => { if (!localStorage.getItem('milkrun.a')) localStorage.setItem('milkrun.a', s); }, save);
  if (seed !== null) await ctx.addInitScript((n) => { let v = n; const r = Math.random; let k = 0; Math.random = () => (k++ < 1 ? (v % 1e9) / 1e9 : r()); }, seed);
  const cdp = engine === 'chromium' ? await ctx.newCDPSession(p) : null; if (slow) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
  const fire = async (type, pts) => {
    if (cdp && touch) return cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id, radiusX: 8, radiusY: 8, force: 1 })) });
    if (type === 'touchStart') { await p.mouse.move(...pts[0]); return p.mouse.down(); } if (type === 'touchMove') return p.mouse.move(...pts[0]); return p.mouse.up();
  };
  const me = {
    b, p, ctx, cdp, errors, fire,
    async go(hash = '#debug') { await p.goto(url + hash); await p.waitForFunction(() => window.app?.view && !document.getElementById('cover')?.matches(':not(.gone)'), null, { timeout: 60000 }); await wait(400); return me; },
    async tapAt(x, y) { if (engine === 'webkit' && touch) await p.touchscreen.tap(x, y); else { await fire('touchStart', [[x, y]]); await wait(40); await fire('touchEnd', []); } await wait(160); },
    async tap(sel) { const l = typeof sel === 'string' ? p.locator(sel).first() : sel; /* A panel may be drawn afresh just then, with the same button in it. */ for (let i = 0; ; i++) { try { await l.scrollIntoViewIfNeeded(); break; } catch (e) { if (i > 1 || !/not attached/.test(e.message)) throw new Error(`${sel}: ${e.message}`); } } const q = await l.boundingBox(); if (!q) throw new Error(`Nothing to tap: ${sel}`); const x = q.x + q.width / 2, y = q.y + q.height / 2, hit = await p.evaluate(([a, c]) => { const e = document.elementFromPoint(a, c); return e ? `${e.tagName}#${e.id}.${e.className?.baseVal ?? e.className}` : 'nothing'; }, [x, y]); const ok = await l.evaluate((e, [a, c]) => { const t = document.elementFromPoint(a, c); return !!t && (e === t || e.contains(t)); }, [x, y]); if (!ok) throw new Error(`${sel} is covered by ${hit}`); await me.tapAt(x, y); },
    text: (t, box = 'button') => p.locator(box, { hasText: t }),
    /** Draws through points on the screen, as a finger would. */
    async drag(pts, { steps = 10, hold = 0, keep = false } = {}) { await fire('touchStart', [pts[0]]); await wait(30); for (let i = 1; i < pts.length; i++) for (let k = 1; k <= steps; k++) { await fire('touchMove', [[pts[i - 1][0] + ((pts[i][0] - pts[i - 1][0]) * k) / steps, pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * k) / steps]]); await wait(14); } if (hold) await wait(hold); if (!keep) { await fire('touchEnd', []); await wait(200); } },
    async lift() { await fire('touchEnd', []); await wait(200); },
    /** Where a place is on the screen. */
    place: (id) => p.evaluate((n) => { const a = window.app, s = a.game.spot(n), q = a.view.project(s.x, s.y, s.h); return [q.x, q.y]; }, id),
    at: (x, y) => p.evaluate(([a, b]) => { const v = window.app.view, q = v.project(a, b, v.ground.height(a, b)); return [q.x, q.y]; }, [x, y]),
    /** Lets game time pass quickly. */
    run: (secs) => p.evaluate((n) => { const a = window.app; for (let i = 0; i < n * 10; i++) a.game.step(); }, secs),
    game: (fn, arg) => p.evaluate(fn, arg),
    shot: (name) => p.screenshot({ path: name }),
    async close() { await b.close(); if (errors.length) console.log(`PAGE ERRORS\n${[...new Set(errors)].join('\n')}`); return errors; },
  };
  return me;
}
