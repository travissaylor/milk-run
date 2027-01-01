import type { App } from '../app.ts';
import { goals, person, taskNow, type Goal } from '../sim/journey.ts';
import { SEASON, type Train } from '../sim/game.ts';
import { ENGINE } from '../sim/goods.ts';
import { overview } from './advice.ts';
import { bar, count, h, img, money, Part } from './dom.ts';
import { icon } from './icons.ts';
import { LOGO } from './logo.ts';
import { SEASON_NAMES, unread } from './panels.ts';

export interface Note { title: string; text: string; icon?: string; pic?: string; long?: boolean }
const RING = ['#e79ab0', '#8cbf4f', '#d9822b', '#a9c8dc'];
/** Everything that stays on the screen while playing: money, the time of year, goals, the five tools, and notices. */
export class Hud {
  topEl = h('div', { id: 'top' }); goalsEl = h('div', { id: 'goals' }); toolsEl = h('nav', { id: 'tools', 'aria-label': 'Tools' }); private top = new Part(this.topEl); private tools = new Part(this.toolsEl); private goals = new Part(this.goalsEl); private titleEl: HTMLElement | null = null; private goalKey = ''; private doneAt = 0; private shown = 0; private queue: Note[] = []; private up = 0; private worry = 0; private worryAt = 0;
  constructor(private app: App) {}

  // ---- The way in ----

  title(at: number, broken: boolean): void {
    const a = this.app, g = a.game, n = g.trains.length; this.titleEl?.remove(); let other = false; try { other = !!sessionStorage.getItem('milkrun.other'); sessionStorage.removeItem('milkrun.other'); } catch { /* no storage at all */ }
    this.titleEl = h('div', { id: 'title' }, h('div.logo', { html: LOGO, role: 'img', 'aria-label': 'Milk Run' }), h('div.acts', {},
      broken && h('p.where', {}, `The last save could not be read, so this is a new table.${a.store.kept() ? ' An earlier railway is waiting in Settings.' : ''}`), other && h('p.where', {}, 'You played on in another tab. This is that railway.'), h('p.where', {}, at ? `${n} train${n === 1 ? '' : 's'}, ${money(g.s.cash)}. ${SEASON_NAMES[g.season]}, year ${g.year}` : 'Two villages, one small engine and a can of milk.'),
      h('button.btn.red.play', { onclick: () => { a.sound.play('open'); a.play(); } }, at ? 'Carry on' : 'Play'), h('button.set', { onclick: () => a.open({ k: 'settings' }) }, 'Settings'))); a.ui.append(this.titleEl);
  }
  begin(): void {
    const a = this.app, el = this.titleEl; this.titleEl = null; if (el) { el.style.pointerEvents = 'none'; el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: a.prefs.still ? 1 : 350, fill: 'forwards' }).onfinish = () => el.remove(); } a.sheets.closeAll(); a.ui.prepend(this.topEl, this.goalsEl, this.toolsEl); this.build(); this.reset();
    if (taskNow(a.game)?.id === 'track') setTimeout(() => { if (!a.mode && !a.sheets.top && taskNow(a.game)?.id === 'track') a.openTrack(); }, a.prefs.still ? 50 : 900); else if (a.game.s.ideaCards.length || a.game.s.regionCards.length) setTimeout(() => { if (!a.sheets.top && !a.mode) a.nextCard(); }, 700);
  }
  /** Starts the first lesson again after everything was packed away. */
  restart(): void { this.note({ title: 'A clean table', text: 'Two villages and a can of milk.' }); setTimeout(() => { if (!this.app.mode) this.app.openTrack(); }, 700); }
  reset(): void { const a = this.app, m = a.game.s.marks; a.seen = { feats: m.seenFeats ?? 0, letters: m.seenLetters ?? 0, offers: m.seenOffers ?? 0 }; this.goalKey = ''; this.shown = a.game.s.cash; this.queue = []; this.update(); this.chrome(); }

  private build(): void {
    const a = this.app;
    this.top.draw(() => [
      h('button.plate', { id: 'cash', 'aria-label': 'Money', onclick: () => { if (a.sheets.top?.k === 'purse') a.sheets.close(); else { a.setMode(null); a.open({ k: 'purse' }); } } }, img(a.booth.thing('coin')), h('span', {}, h('b.num', {}, () => money(this.shown)), h('small.num', { class: () => (a.game.s.debt > 0 ? 'bad' : '') }, () => { const v = a.game.s.flow.reduce((x, y) => x + y, 0); return a.game.s.debt > 0 ? `owes ${money(a.game.s.debt)}` : `${money(v)}/min`; }))),
      h('button.plate', { id: 'dial', 'aria-label': 'Season', onclick: () => { if (a.sheets.top?.k === 'season') a.sheets.close(); else { a.setMode(null); a.open({ k: 'season' }); } } }, this.dial(), h('span', {}, h('b', {}, () => SEASON_NAMES[a.game.season]), h('small', {}, () => `Year ${a.game.year}`)), h('span.dot', {}, () => (a.game.s.haps.length ? '!' : ''))),
      h('span.fill'),
      h('button.round', { 'aria-label': () => (a.paused ? 'Carry on' : 'Pause'), id: 'pause', title: 'Space', class: () => (a.paused ? 'wait' : ''), onclick: () => a.togglePause() }, h('span', { style: () => `display:${a.paused ? 'none' : 'contents'}` }, icon('pause')), h('span', { style: () => `display:${a.paused ? 'contents' : 'none'}` }, icon('play'))),
      h('button.round', { 'aria-label': 'Speed', id: 'speed', title: '1, 2 and 3', class: () => (a.speed > 1 ? 'on' : ''), onclick: () => a.setSpeed((a.speed % 3) + 1) }, h('b.num', {}, () => `${a.speed}×`)),
      h('button.round', { 'aria-label': 'Settings', id: 'gear', onclick: () => a.toggle('settings') }, icon('gear')),
    ]);
    const hint = (id: string) => () => { const t = taskNow(a.game)?.id, on = a.mode?.id === id || (!!a.sheets.top && a.sheets.top.k === { line: 'lines', jobs: 'jobs', overview: 'overview', book: 'book' }[id]); return `${on ? 'on' : ''} ${!on && !a.sheets.top && !a.mode && ((id === 'track' && t === 'track') || (id === 'line' && t === 'line') || (id === 'jobs' && t === 'job' && !a.game.s.jobs.length && a.game.s.offers.length > 0)) ? 'hint' : ''}`; };
    const tool = (id: string, name: string, pic: string, go: () => void, dot?: () => string, cls = '') => h(`button.tool${cls}`, { id: `t-${id}`, title: `${name} (${name[0]})`, class: hint(id), onclick: go }, icon(pic), name, dot && h('span.dot', {}, dot));
    this.tools.draw(() => [
      tool('track', 'Track', 'track', () => a.openTrack(), undefined, '.main'), tool('line', 'Lines', 'line', () => a.toggle('lines')), tool('jobs', 'Jobs', 'jobs', () => { a.game.s.marks.seenOffers = a.game.onBoard; a.toggle('jobs'); }, () => { const n = Math.min(a.game.s.offers.length + (a.game.s.cart ? 1 : 0), a.game.onBoard - (a.seen.offers ?? 0)); return n > 0 ? String(n) : ''; }),
      tool('overview', 'Overview', 'look', () => a.toggle('overview'), () => (this.worry ? '!' : '')), tool('book', 'Book', 'book', () => a.toggle('book'), () => unread(a)),
    ]);
  }
  /** A ring for the four seasons, with a hand that goes round once a year and a small sky for the time of day. */
  private dial(): HTMLElement {
    const arc = (i: number) => { const a0 = (i * Math.PI) / 2 - Math.PI / 2 + 0.07, a1 = a0 + Math.PI / 2 - 0.14; return `<path d="M${(20 + Math.cos(a0) * 16).toFixed(2)} ${(20 + Math.sin(a0) * 16).toFixed(2)}A16 16 0 0 1 ${(20 + Math.cos(a1) * 16).toFixed(2)} ${(20 + Math.sin(a1) * 16).toFixed(2)}" stroke="${RING[i]}" stroke-width="5.5" fill="none"/>`; };
    const el = h('span', { style: 'display:contents', html: `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="11.5" fill="#bfe0f2" id="sky"/><g id="orb"><circle cx="20" cy="12.5" r="3.4" fill="#f4b73a"/><circle cx="20" cy="27.5" r="3" fill="#fff"/><circle cx="21.3" cy="26.8" r="2.4" fill="#33456f" id="bite"/></g><path d="M8.5 22a11.5 11.5 0 0 0 23 0Z" fill="#7fae52"/>${[0, 1, 2, 3].map(arc).join('')}<path id="hand2" d="M20 1.5v5" stroke="#2b241c" stroke-width="3" stroke-linecap="round"/></svg>` });
    this.sky = el.querySelector('#sky')!; this.orb = el.querySelector('#orb')!; this.arm = el.querySelector('#hand2')!; return el;
  }
  private sky!: SVGElement; private orb!: SVGElement; private arm!: SVGElement;

  // ---- Five times a second ----

  update(): void {
    const a = this.app, g = a.game; if (!a.playing) return; const gap = g.s.cash - this.shown; this.shown = Math.abs(gap) < 1.5 || a.prefs.still ? g.s.cash : this.shown + gap * 0.4; if (!this.topEl.isConnected) return; if (!this.sky) return;
    if (performance.now() - this.worryAt > 2500) { this.worryAt = performance.now(); this.worry = overview(g).some((v) => v.kind === 'lost' || (v.kind === 'slow' && g.trains.length > 2)) ? 1 : 0; }
    this.top.update(); this.tools.update(); this.squeeze(); this.arm.setAttribute('transform', `rotate(${(((g.time % (SEASON * 4)) / (SEASON * 4)) * 360).toFixed(1)} 20 20)`); this.orb.setAttribute('transform', `rotate(${((g.day - 0.5) * 360).toFixed(1)} 20 20)`); this.sky.setAttribute('fill', g.night ? '#33456f' : g.day < 0.24 || g.day > 0.75 ? '#f3c08f' : '#bfe0f2');
    const list = goals(g), key = list.map((v) => v.kind + v.id + v.text).join('|'); if (key !== this.goalKey && performance.now() > this.doneAt) { this.goalKey = key; this.drawGoals(list); a.layout(); } else this.goals.update(); if (!this.up) this.next();
  }
  private drawGoals(list: Goal[]): void {
    const a = this.app, g = a.game, now = (id: string, kind: string) => goals(g).find((v) => v.id === id && v.kind === kind);
    this.goals.draw(() => list.map((v) => { const p = person(g, v.who), part = () => { const q = now(v.id, v.kind); return q ? q.have / q.need : 1; }; return h(`button.goal${v.kind === 'near' ? '.near' : ''}`, { id: `goal-${v.kind}`, onclick: () => { if (v.id === 'cards') a.nextCard(); else { a.setMode(null); a.open({ k: 'goal', tab: v.kind }); } } }, img(v.kind === 'dream' ? a.booth.thing(`deco/${this.dream()}`) : a.booth.person(p.id, p.look)), h('span.grow', {}, h('span.tx', {}, v.kind === 'later' ? v.text.replace(' becomes a ', ', ') : v.text), v.kind === 'near' ? (v.need > 1 ? h('span.row', {}, bar(part), h('span.num', {}, () => { const q = now(v.id, v.kind); return q ? (q.need > 999 ? `${money(q.have)} of ${money(q.need)}` : `${count(q.have)} of ${count(q.need)}`) : ''; })) : h('span.small.soft', { style: 'display:block;margin-top:2px;line-height:1.25' }, v.tip)) : h('span.row', { style: 'margin-top:4px' }, h('span.kind', {}, v.kind === 'later' ? 'Later' : 'Dream'), bar(part, v.kind === 'dream' ? 'gold.thin' : 'thin')))); }));
  }
  private wide = '';
  /** When the purse grows long there is no room left for the name of the season. */
  private squeeze(): void { const g = this.app.game, k = `${innerWidth}:${[...this.topEl.querySelectorAll('#cash b, #cash small, #dial b, #dial small')].map((e) => e.textContent!.length)}:${g.season}`; if (k === this.wide) return; this.wide = k; const el = this.topEl; const over = () => (el.lastElementChild?.getBoundingClientRect().right ?? 0) > el.getBoundingClientRect().right - parseFloat(getComputedStyle(el).paddingRight) + 0.5; el.classList.remove('tight', 'tighter'); if (over()) el.classList.add('tight'); if (over()) el.classList.add('tighter'); }
  private dream(): string { return this.app.dreamDeco(); }
  /** The near goal turns green with a tick for a moment before the next one takes its place. */
  taskDone(text: string, pay: number): void { const el = this.goalsEl.querySelector('.near'); if (el && !this.goalsEl.classList.contains('away')) { this.doneAt = performance.now() + 1700; this.goalKey = ''; el.classList.add('done'); el.querySelector('.tx')!.textContent = text; const r = el.querySelector('.row, .small'); if (r) r.replaceWith(h('b.good', { style: 'display:flex;gap:5px;align-items:center;font-size:14px' }, icon('check'), pay ? `Done. ${money(pay)} for you` : 'Done')); } else this.note({ title: 'Done', text: pay ? `${text}. ${money(pay)} for you.` : text, icon: 'check' }); }

  // ---- Notices ----

  note(n: Note): void { if (this.queue.some((q) => q.title === n.title && q.text === n.text)) return; this.queue.push(n); if (this.queue.length > 6) this.queue.splice(0, this.queue.length - 6); this.next(); }
  private next(): void {
    if (this.up >= 2 || !this.queue.length || this.app.sheets?.modal) return; const n = this.queue.shift()!, ms = n.long ? 6500 : 4200; this.up++; const el = h(`div.note${n.long ? '.long' : ''}`, {}, n.pic ? img(n.pic) : n.icon && icon(n.icon), h('div', {}, h('b', {}, n.title), h('span', {}, n.text))); this.app.notes.append(el); this.place(); setTimeout(() => { el.remove(); this.up--; this.next(); }, ms);
  }
  bought(t: Train): void { if (this.app.game.trains.length === 1) this.note({ title: `${ENGINE[t.engine].name} is on her way`, text: 'She loads, runs and sells all by herself. Tap her to ride along.', pic: this.app.booth.engine(t.engine), long: true }); else this.note({ title: `${ENGINE[t.engine].name} joins the line`, text: 'She leaves the shed as soon as there is a free platform.', pic: this.app.booth.engine(t.engine) }); }
  /** Puts away what the open panel or card would cover. */
  chrome(): void { const a = this.app, sheet = !!a.sheets?.top, mode = !!a.mode; this.goalsEl.classList.toggle('away', mode || (sheet && (!a.wide || innerWidth < 1000))); this.toolsEl.classList.toggle('away', mode || sheet); this.place(); }
  place(): void { const a = this.app; a.notes.classList.toggle('beside', a.wide && !!a.sheets?.top); if (a.wide) { a.notes.style.top = ''; return; } const g = this.goalsEl, box = !g.classList.contains('away') && g.isConnected ? g.getBoundingClientRect() : null; a.notes.style.top = `${(box ? box.bottom : this.topEl.isConnected ? this.topEl.getBoundingClientRect().bottom : 60) + 8}px`; }
}
