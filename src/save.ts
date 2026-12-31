import { Game, SAVE_VERSION, type State } from './sim/game.ts';

/** Two copies are kept and written in turn, so one of them is always whole. */
const SLOTS = ['milkrun.a', 'milkrun.b'], PREFS = 'milkrun.prefs';
export interface Prefs { music: number; sound: number; still: boolean; plain: boolean; speed: number }
export const DEFAULTS: Prefs = { music: 0.6, sound: 0.8, still: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches, plain: false, speed: 1 };
/** A short sum of the text, so a file that was cut short or changed is noticed. */
export function sum(s: string): string { let a = 0x811c9dc5, b = 0x1234567; for (let i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 16777619); b = Math.imul(b + s.charCodeAt(i), 2654435761) ^ (b >>> 13); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }
export function pack(state: State, n: number, at: number): string { const body = JSON.stringify(state); return `milkrun1|${n}|${at}|${sum(body)}|${body}`; }
export interface Packed { n: number; at: number; state: State }
export function unpack(text: string | null): Packed | null {
  if (!text) return null; const m = /^milkrun1\|(\d+)\|(\d+)\|([a-z0-9]+)\|/.exec(text); if (!m) return null; const body = text.slice(m[0].length); if (sum(body) !== m[3]) return null;
  try { const state = upgrade(JSON.parse(body) as State); return state ? { n: +m[1], at: +m[2], state } : null; } catch { return null; }
}
/** Brings a save from an earlier release up to date. Each step only ever adds what was missing then. */
export function upgrade(s: State): State | null {
  if (!s || typeof s.v !== 'number' || s.v > SAVE_VERSION || !Array.isArray(s.places) || !s.net) return null;
  const blank = new Game(1).s as unknown as Record<string, unknown>, old = s as unknown as Record<string, unknown>; for (const k in blank) if (old[k] === undefined) old[k] = Array.isArray(blank[k]) ? [] : typeof blank[k] === 'object' && blank[k] !== null ? {} : blank[k];
  s.v = SAVE_VERSION; return s;
}
/** Is a loaded game fit to play? It is opened and run for a moment to be sure. */
export function sound(state: State): boolean { try { const g = new Game(JSON.parse(JSON.stringify(state)) as State); for (let i = 0; i < 20; i++) g.step(); return Number.isFinite(g.s.cash) && g.s.places.length > 0; } catch { return false; } }

export class Store {
  private n = 0; broken = false; constructor(private box: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = localStorage) {}
  private read(k: string): string | null { try { return this.box.getItem(k); } catch { return null; } }
  /** The newest copy that is whole and can be played. */
  load(): Packed | null {
    const found = SLOTS.map((k) => { const t = this.read(k), p = unpack(t); if (t && !p) this.broken = true; return p; }).filter((v): v is Packed => !!v).sort((a, b) => b.n - a.n);
    for (const p of found) { if (sound(p.state)) { this.n = Math.max(...found.map((f) => f.n)); return p; } this.broken = true; } return null;
  }
  /** False when the browser would not take it, for example because it is out of room. */
  save(g: Game): boolean { const n = this.n + 1; try { this.box.setItem(SLOTS[n % 2], pack(g.save(), n, Date.now())); this.n = n; return true; } catch { return false; } }
  export(g: Game): string { return pack(g.save(), this.n + 1, Date.now()); }
  clear(): void { for (const k of SLOTS) try { this.box.removeItem(k); } catch { /* nothing to clear */ } this.n = 0; }
  prefs(): Prefs { try { return { ...DEFAULTS, ...(JSON.parse(this.read(PREFS) ?? '{}') as Partial<Prefs>) }; } catch { return { ...DEFAULTS }; } }
  setPrefs(p: Prefs): void { try { this.box.setItem(PREFS, JSON.stringify(p)); } catch { /* kept for this visit only */ } }
}
