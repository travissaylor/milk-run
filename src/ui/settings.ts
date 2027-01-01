import type { App } from '../app.ts';
import { unpack, sound as fit } from '../save.ts';
import { h, type Kid } from './dom.ts';
import { icon } from './icons.ts';
import type { Panel } from './sheets.ts';
import { sure } from './panels.ts';

const slider = (a: App, name: string, k: 'music' | 'sound'): Kid => h('label.setrow', {}, h('span', { style: 'width:64px;font-weight:700' }, name), h('input', { type: 'range', min: '0', max: '100', value: String(Math.round(a.prefs[k] * 100)), 'aria-label': name, oninput: (e: Event) => { a.prefs[k] = +(e.target as HTMLInputElement).value / 100; a.applyPrefs(); }, onchange: () => { if (k === 'sound') a.sound.play('task'); } }));
const toggle = (a: App, name: string, text: string, k: 'still' | 'plain'): Kid => h('button.setrow', { role: 'switch', 'aria-checked': () => String(a.prefs[k]), onclick: () => { a.prefs[k] = !a.prefs[k]; a.applyPrefs(); a.sound.play('click'); } }, h('span.grow', {}, h('b', {}, name), h('div.small.soft', {}, text)), h('span.switch', { class: () => (a.prefs[k] ? 'on' : '') }));
/** Hands the save over as a file, through the share sheet where there is one. */
async function send(a: App): Promise<void> {
  const text = a.store.export(a.game), name = `milk-run-${new Date().toISOString().slice(0, 10)}.txt`, file = new File([text], name, { type: 'text/plain' }); a.sound.play('page');
  if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ files: [file], title: 'Milk Run' }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } }
  const url = URL.createObjectURL(file), l = h<HTMLAnchorElement>('a', { href: url, download: name }); document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000); a.hud.note({ title: 'Saved to a file', text: name });
}
function read(a: App, text: string): void { const p = unpack(text.trim()); if (!p || !fit(p.state)) { a.sound.play('no'); a.hud.note({ title: 'That did not work', text: 'This is not a whole Milk Run save. Nothing has changed.' }); return; } a.replace(p.state); a.sound.play('milestone'); a.hud.note({ title: 'Welcome back', text: 'Your railway has been put on the table.' }); }
/** A railway this release could not open may open in a later one. The one on the table takes its place, so nothing is lost. */
function swap(a: App): void { const old = a.store.kept(), p = unpack(old); if (!p || !fit(p.state)) { a.sound.play('no'); a.hud.note({ title: 'It still does not open', text: 'It stays here, safe. A later version may be able to read it.' }); return; } a.store.keep(a.store.export(a.game)); read(a, old!); }
function pick(a: App): void { const i = h<HTMLInputElement>('input', { type: 'file', accept: '.txt,text/plain', style: 'display:none' }); i.addEventListener('change', () => { const f = i.files?.[0]; if (f) void f.text().then((t) => read(a, t)); i.remove(); }); document.body.append(i); i.click(); }

export const settings: Panel = {
  key: () => 'settings',
  draw: (a) => ({ title: 'Settings', size: 'mid', body: [
    slider(a, 'Music', 'music'), slider(a, 'Sound', 'sound'), toggle(a, 'Less motion', 'The view jumps instead of gliding, and nothing bounces.', 'still'), toggle(a, 'Fewer effects', 'No shadows and a plainer picture. Helps older phones.', 'plain'), h('div.rule'),
    h('h3', {}, 'Your railway'), h('p.small.soft', {}, 'It saves itself on this device as you play. The home screen app and the browser each keep their own, so use a file to move between them.'), h('div.row.wrap', {}, h('button.btn', { onclick: () => void send(a) }, icon('up'), 'Export'), h('button.btn.pale', { onclick: () => pick(a) }, icon('down'), 'Import'), sure(a, 'Start over', 'Pack everything away?', () => { a.replace(null); a.hud.restart(); })), a.store.kept() && h('div.row.wrap', {}, h('p.small.soft.grow', {}, 'A railway that could not be opened is kept here.'), h('button.btn.pale', { onclick: () => swap(a) }, 'Try to open it')),
    h('div.rule'), h('p.small.soft', {}, 'Milk Run. Everything you see and hear was made for this game. No ads, no accounts, and nothing leaves your device.'), !matchMedia('(pointer: coarse)').matches && h('p.small.soft', {}, 'Keys: space pauses, 1 2 3 set the speed, T track, L lines, J jobs, O overview, B book, Z undo, arrows and wheel to look around.'),
  ] }),
};
