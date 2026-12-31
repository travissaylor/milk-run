/** Photographs a page from tools/art: node tools/art/shoot.mjs "studio?set=trains" out.png [width height scale] */
import { chromium } from 'playwright';
const [, , query, out, w = '1500', h = '1100', s = '1'] = process.argv, [page, search = ''] = query.split('?'), b = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +s });
p.on('console', (m) => (['error', 'warning'].includes(m.type()) || m.text().startsWith('calls') || m.text().startsWith('error')) && console.log(m.type(), m.text().slice(0, 900))); p.on('pageerror', (e) => console.log('pageerror', e.message, e.stack?.slice(0, 400)));
await p.goto(`http://127.0.0.1:5230/milk-run/tools/art/${page}.html?${search}`); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 40000 }).catch((e) => console.log(e.message)); await p.screenshot({ path: out }); await b.close();
