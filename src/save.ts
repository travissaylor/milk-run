import { Game, SAVE_VERSION, type State } from './sim/game.ts';

/** Two copies are kept and written in turn, so one of them is always whole. */
const SLOTS = ['milkrun.a', 'milkrun.b'], PREFS = 'milkrun.prefs', KEPT = 'milkrun.kept';
export interface Prefs { music: number; sound: number; still: boolean; plain: boolean; speed: number }
export const DEFAULTS: Prefs = { music: 0.6, sound: 0.8, still: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches, plain: false, speed: 1 };
/** A short sum of the text, so a file that was cut short or changed is noticed. */
export function sum(s: string): string { let a = 0x811c9dc5, b = 0x1234567; for (let i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 16777619); b = Math.imul(b + s.charCodeAt(i), 2654435761) ^ (b >>> 13); } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }
export function pack(state: State, n: number, at: number): string { const body = JSON.stringify(state); return `milkrun1|${n}|${at}|${sum(body)}|${body}`; }
export interface Packed { n: number; at: number; state: State }
/** The parts of a save that arrived as it was written. */
function whole(text: string | null): { n: number; at: number; body: string } | null { const m = /^milkrun1\|(\d+)\|(\d+)\|([a-z0-9]+)\|/.exec(text ?? ''); if (!m) return null; const body = text!.slice(m[0].length); return sum(body) === m[3] ? { n: +m[1], at: +m[2], body } : null; }
export function unpack(text: string | null): Packed | null { const w = whole(text); try { const state = w && upgrade(JSON.parse(w.body) as State); return state ? { n: w.n, at: w.at, state } : null; } catch { return null; } }
/** Brings a save from an earlier release up to date. Each step only ever adds what was missing then. */
export function upgrade(s: State): State | null {
  if (!s || typeof s.v !== 'number' || s.v > SAVE_VERSION || !Array.isArray(s.places) || !s.net) return null;
  const blank = new Game(1).s as unknown as Record<string, unknown>, old = s as unknown as Record<string, unknown>; for (const k in blank) if (old[k] === undefined) old[k] = Array.isArray(blank[k]) ? [] : typeof blank[k] === 'object' && blank[k] !== null ? {} : blank[k];
  s.v = SAVE_VERSION; return s;
}
/** Is a loaded game fit to play? It is opened and run for a moment to be sure. */
export function sound(state: State): boolean { try { const g = new Game(JSON.parse(JSON.stringify(state)) as State); for (let i = 0; i < 20; i++) g.step(); return Number.isFinite(g.s.cash) && g.s.places.length > 0; } catch { return false; } }

type Box = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** Some browsers refuse even to name their storage. The game then runs without it. */
const room = (): Box => { try { const s = localStorage; s.getItem(PREFS); return s; } catch { return { getItem: () => null, setItem: () => { throw new Error('no storage'); }, removeItem: () => undefined }; } };

export class Store {
  /** The number of the last save, and which of the two copies holds it. */
  private n = 0; private at = 1;
  /** There was a railway, and it could not be opened. */
  broken = false;
  constructor(private box: Box = room()) {}
  private read(k: string): string | null { try { return this.box.getItem(k); } catch { return null; } }
  private get top(): number { return Math.max(...SLOTS.map((k) => +(/^milkrun1\|(\d+)\|/.exec(this.read(k) ?? '')?.[1] ?? 0))); }
  /** The newest copy that is whole and can be played. One that is whole but will not open is put aside, in case a later release can read it. */
  load(): Packed | null {
    const all = SLOTS.map((k, i) => ({ i, text: this.read(k) })).filter((v) => v.text).map((v) => ({ ...v, p: unpack(v.text), n: whole(v.text)?.n ?? -1 })).sort((a, b) => b.n - a.n); this.lead();
    const good = all.find((v) => v.p && sound(v.p.state)); if (all.length && all[0].n > (good?.n ?? -1)) this.keep(all[0].text!);
    if (good) { this.at = good.i; return good.p; } this.broken = all.length > 0; return null;
  }
  /** False when the browser would not take it, for example because it is out of room. The railway that was put aside goes first. */
  save(g: Game): boolean { const n = this.n + 1, at = 1 - this.at; for (let i = 0; i < 2; i++) try { this.box.setItem(SLOTS[at], pack(g.save(), n, Date.now())); this.n = n; this.at = at; return true; } catch { try { this.box.removeItem(KEPT); } catch { /* not even that */ } } return false; }
  /** Whether the game was saved somewhere else since, as in a second tab. */
  get behind(): boolean { return this.top > this.n; }
  /** From here on this game is the one that counts. */
  lead(): void { this.n = Math.max(this.n, this.top); }
  kept(): string | null { return this.read(KEPT); }
  /** Puts a railway aside. */
  keep(text: string): void { try { this.box.setItem(KEPT, text); } catch { /* there is no room for it */ } }
  export(g: Game): string { return pack(g.save(), this.n + 1, Date.now()); }
  prefs(): Prefs { try { return { ...DEFAULTS, ...(JSON.parse(this.read(PREFS) ?? '{}') as Partial<Prefs>) }; } catch { return { ...DEFAULTS }; } }
  setPrefs(p: Prefs): void { try { this.box.setItem(PREFS, JSON.stringify(p)); } catch { /* kept for this visit only */ } }
}
