import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { pack, sound, Store, unpack, upgrade } from '../src/save.ts';
import { Game, SAVE_VERSION, type State } from '../src/sim/game.ts';
import { goals } from '../src/sim/journey.ts';
import { overview } from '../src/ui/advice.ts';
import { Bot } from '../tools/bots/bot.ts';

const file = (n: number): string => readFileSync(`tests/saves/stage${n}.txt`, 'utf8');
const box = (full = false) => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error('no room'); m.set(k, v); }, removeItem: (k: string) => void m.delete(k) }; };
const run = (g: Game, secs: number, bot?: Bot): Game => { for (let i = 0; i < secs * 10; i++) { g.step(); if (bot && g.s.tick % 10 === 0) bot.think(); g.events.length = 0; } return g; };

test('a game that is saved and opened again goes on exactly as it would have', () => {
  for (const n of [2, 5]) {
    const a = new Game(unpack(file(n))!.state); run(a, 40); const text = pack(a.save(), 1, 0); run(a, 120);
    const b = run(new Game(unpack(text)!.state), 120); expect(JSON.stringify(b.save())).toBe(JSON.stringify(a.save()));
  }
});

test('the same start and the same choices give the same railway', () => {
  const play = (): string => { const g = new Game(7); return JSON.stringify(run(g, 1500, new Bot(g, 'sensible', 7)).save()); };
  expect(play()).toBe(play());
});

test('saves from the first release still open and play on', () => {
  for (const n of [2, 5]) { const p = unpack(file(n))!; expect(p, `stage ${n}`).toBeTruthy(); expect(p.state.stage).toBe(n); expect(sound(p.state)).toBe(true); const g = run(new Game(p.state), 60); expect(g.s.lines.length).toBeGreaterThan(3); expect(goals(g)).toHaveLength(3); overview(g); }
});

test('whatever a later release adds is filled in for an older save', () => {
  const s = JSON.parse(JSON.stringify(unpack(file(2))!.state)) as Record<string, unknown>; for (const k of ['cart', 'cartSeen', 'cartAt', 'lastHaps', 'marks', 'gifts', 'vouchers']) delete s[k];
  const u = upgrade(s as unknown as State)!; expect(u.v).toBe(SAVE_VERSION); expect(sound(u)).toBe(true); run(new Game(u), 30);
  expect(upgrade({ ...s, v: SAVE_VERSION + 1 } as unknown as State)).toBe(null);
});

test('a damaged save is noticed wherever the damage is', () => {
  const t = file(2); for (let i = 0; i < 300; i++) { const at = Math.floor((i / 300) * t.length), c = t[at] === '7' ? '3' : '7', bad = t.slice(0, at) + c + t.slice(at + 1), p = unpack(bad); if (at > 30) expect(p, `changed at ${at}`).toBe(null); }
  for (const bad of ['', 'x', t.slice(0, 50), t.slice(0, -1), `${t} `, 'milkrun1|1|1|abc|{}']) expect(unpack(bad)).toBe(null);
});

test('two copies are kept, and the older one is used when the newer is broken', () => {
  const b = box(), g = new Game(unpack(file(2))!.state), s = new Store(b); expect(s.save(g)).toBe(true); run(g, 10); expect(s.save(g)).toBe(true); expect(b.m.size).toBe(2);
  const newest = new Store(b).load()!; expect(newest.state.tick).toBe(g.s.tick);
  const k = [...b.m.keys()].find((v) => +b.m.get(v)!.split('|')[1] === 2)!; b.m.set(k, b.m.get(k)!.slice(0, 4000)); const again = new Store(b), old = again.load()!; expect(old.state.tick).toBe(g.s.tick - 100); expect(again.broken).toBe(false);
  // The next save goes over the broken copy, not over the good one.
  again.save(new Game(old.state)); expect(unpack(b.m.get(k)!)).toBeTruthy();
  for (const v of b.m.keys()) b.m.set(v, 'nonsense'); const none = new Store(b); expect(none.load()).toBe(null); expect(none.broken).toBe(true); expect(none.kept()).toBe(null);
});

test('a save that is whole but does not open is put aside, and not written over', () => {
  const b = box(), later = { ...unpack(file(2))!.state, v: SAVE_VERSION + 1 }, text = pack(later, 57, 0); b.m.set('milkrun.b', text);
  const s = new Store(b); expect(s.load()).toBe(null); expect(s.broken).toBe(true); const g = new Game(3); expect(s.behind).toBe(false); for (let i = 0; i < 3; i++) s.save(g); expect(s.kept()).toBe(text); expect(new Store(b).load()!.state.stage).toBe(1);
  b.m.clear(); b.m.set('milkrun.a', text); b.m.set('milkrun.b', pack(unpack(file(2))!.state, 56, 0)); const two = new Store(b); expect(two.load()!.state.stage).toBe(2); expect(two.broken).toBe(false); expect(two.kept()).toBe(text);
});

test('a second tab that has played on is noticed', () => {
  const b = box(), g = new Game(unpack(file(2))!.state), a = new Store(b), z = new Store(b); a.save(g); z.load(); expect(a.behind).toBe(false); z.save(g); z.save(g); expect(a.behind).toBe(true); expect(z.behind).toBe(false); a.lead(); expect(a.behind).toBe(false); a.save(g); expect(z.behind).toBe(true);
});

test('a browser that refuses all storage still gets a game', () => { const s = new Store(); expect(s.load()).toBe(null); expect(s.broken).toBe(false); expect(s.prefs().speed).toBe(1); expect(s.save(new Game(1))).toBe(false); });

test('a phone that is out of room does not stop the game', () => { expect(new Store(box(true)).save(new Game(1))).toBe(false); });
