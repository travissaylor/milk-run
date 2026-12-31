/** Photographs a studio page: node tools/art/shoot.mjs "set=trains" out.png [width height] */
import { chromium } from 'playwright';
const [, , query, out, w = '1500', h = '1100'] = process.argv, b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 900))); p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.goto(`http://127.0.0.1:5230/milk-run/tools/art/studio.html?${query}`); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 30000 }).catch((e) => console.log(e.message)); await p.screenshot({ path: out }); await b.close();
