import type { App } from '../app.ts';
import { GOODS } from '../sim/goods.ts';
import { TIERS } from '../sim/places.ts';
import { h, img, money } from './dom.ts';
import { inShed } from './advice.ts';

interface Sign { el: HTMLElement; box: HTMLElement; key: string; w: number; h: number; x: number; y: number; shown: boolean; bar: HTMLElement }
/** Name signs over places, and the money that floats up from them. They never take a tap themselves. */
export class Labels {
  private signs = new Map<number, Sign>(); private far = false;
  constructor(private app: App) {}
  clear(): void { for (const s of this.signs.values()) s.el.remove(); this.signs.clear(); }
  /** What each sign says. */
  update(): void {
    const { game: g, booth } = this.app, wide = this.app.heat, track = this.app.mode?.id === 'track' || this.app.mode?.id === 'line'; this.far = this.app.view.cell < 15;
    for (const p of g.s.places) {
      let s = this.signs.get(p.id); if (!s) { const box = h('div'), bar = h('i'); s = { el: h('div.sign', {}, box), box, key: '', w: 80, h: 30, x: 0, y: 0, shown: true, bar }; this.app.labelBox.append(s.el); this.signs.set(p.id, s); }
      const lost = !g.net.station.has(p.id), prog = g.progress(p), cap = g.stockCap(p), stock = Object.entries(p.stock).filter(([, v]) => v.n >= 1).sort((a, b) => b[1].n * GOODS[b[0]].price - a[1].n * GOODS[a[0]].price), full = stock.filter(([, v]) => v.n > cap * 0.8), shed = g.trains.filter((t) => t.place === p.id && inShed(t) && t.wait > 2).length;
      const ex: [string, string, boolean][] = []; if (wide) for (const [k, v] of stock.slice(0, 2)) ex.push([k, String(Math.floor(v.n)), v.n > cap * 0.7]); else if (!track) { if (full[0] && !lost) ex.push([full[0][0], '', false]); } if (wide && p.people >= 5) ex.push(['people', String(Math.floor(p.people)), false]);
      const key = `${p.tier}|${lost}|${this.far}|${ex.join()}|${shed}|${p.tier < 3 && prog > 0}|${track}`;
      if (key !== s.key) { s.key = key; s.el.className = `sign${lost ? ' lost' : ''}${this.far ? ' far' : ''}`; s.box.replaceChildren(h('div', {}, h('div.nm', { title: TIERS[p.tier] }, g.specOf(p.id).name, h('span.pips', {}, [1, 2, 3].map((n) => h(`i${p.tier >= n ? '.on' : ''}`)))), p.tier < 3 && prog > 0 && !track && h('div.up', {}, s.bar)), ...(ex.length > 0 || shed > 0 ? [h('div.ex', {}, ex.map(([k, n, hot]) => h(`span${hot ? '.hot' : ''}`, {}, img(booth.thing(k)), n)), shed > 0 && h('span.hot', {}, img(booth.thing('signal')), `${shed} waiting`))] : [])); s.w = s.box.offsetWidth; s.h = s.box.offsetHeight; }
      s.bar.style.transform = `scaleX(${prog.toFixed(3)})`;
    }
  }
  frame(_dt: number): void {
    const { view: v, game: g } = this.app, W = v.w, H = v.h;
    for (const [id, s] of this.signs) { const p = g.specOf(id); if (!p) continue; const q = v.project(p.x, p.y + 1.05, g.spot(id).h), on = q.ok && q.x > -90 && q.x < W + 90 && q.y > -50 && q.y < H + 50 && this.app.playing; if (on !== s.shown) { s.shown = on; s.el.style.display = on ? '' : 'none'; } if (!on) continue; s.x = q.x; s.y = q.y; s.el.style.transform = `translate3d(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px,0)`; }
  }
  /** The place whose sign is under a point. */
  hit(px: number, py: number): number { for (const [id, s] of this.signs) if (s.shown && Math.abs(px - s.x) < s.w / 2 + 8 && py > s.y - 9 && py < s.y + Math.max(30, s.h) + 6) return id; return -1; }
  cash(place: number, sum: number, good: string): void { const { view: v, game: g } = this.app, p = g.specOf(place), q = v.project(p.x + (Math.random() - 0.5) * 1.4, p.y - 0.9, g.spot(place).h + 0.8); if (!q.ok || this.app.labelBox.querySelectorAll('.cash').length > 7) return; const el = h('div.cash', { style: `left:${q.x.toFixed(0)}px;top:${q.y.toFixed(0)}px` }, img(this.app.booth.thing(good)), `+${money(sum)}`); this.app.labelBox.append(el); setTimeout(() => el.remove(), 1500); }
  heart(x: number, y: number, ht: number): void { const q = this.app.view.project(x, y, ht), el = h('div.cash', { style: `left:${q.x.toFixed(0)}px;top:${q.y.toFixed(0)}px` }, img(this.app.booth.thing('heart'))); this.app.labelBox.append(el); setTimeout(() => el.remove(), 1500); }
}
