import type { BufferGeometry } from 'three';
import type { Game, Place } from '../sim/game.ts';
import { hash2 } from '../sim/rng.ts';
import { Kit, type Paint } from './kit.ts';

const SOIL: Paint = { c: '#8b6a47', rough: 0.97 }, CROPS: Paint[] = [{ c: '#d9b44a', rough: 0.95, tint: 0.4 }, { c: '#6f9a3e', rough: 0.95, tint: 0.7 }, { c: '#a7b04c', rough: 0.95, tint: 0.6 }, { c: '#7f9b55', rough: 0.95, tint: 0.6 }, { c: '#c6a24a', rough: 0.95, tint: 0.4 }, { c: '#8d6fae', rough: 0.95, tint: 0.2 }], HEDGE: Paint = { c: '#54772f', rough: 0.97, tint: 0.6 }, POST: Paint = { c: '#cdbb95', rough: 0.8 };
export interface Plot { i: number; x: number; y: number; w: number; d: number; yaw: number; R: number }
const memo = new WeakMap<Game, { key: string; all: Map<number, Plot[]>; list: Plot[] }>();

/** Every farmed plot on the map, worked out together so that no two lie across each other. */
export function plots(game: Game): { all: Map<number, Plot[]>; list: Plot[]; key: string } {
  const key = `${game.net.version}:${game.s.stage}:${game.s.places.length}`, had = memo.get(game); if (had?.key === key) return had;
  const all = new Map<number, Plot[]>(), list: Plot[] = [], spots = game.s.places.map((o) => game.specOf(o.id));
  for (const sp of spots) {
    const farm = sp.look === 'farm' || sp.look === 'orchard' || sp.look === 'dairy', want = farm ? 6 : 3, mine: Plot[] = []; all.set(sp.id, mine);
    for (let i = 0; i < 40 && mine.length < want; i++) {
      const r = (q: number) => hash2(sp.id * 17 + i, q, 77), a = r(1) * 6.283, far = 5.9 + r(2) * 2.6, x = sp.x + Math.cos(a) * far * 1.1, y = sp.y + Math.sin(a) * far, w = 1.7 + r(3) * 1.3, d = 1.2 + r(4) * 0.9, R = Math.hypot(w, d) / 2 + 0.2; let ok = true, lo = 1e9, hi = -1e9;
      for (const o of list) if (Math.hypot(o.x - x, o.y - y) < o.R + R) ok = false;
      for (const s of spots) if (Math.hypot(s.x - x, s.y - y) < 5.2) ok = false;
      for (let v = Math.floor(y - R); ok && v <= y + R; v++) for (let u = Math.floor(x - R); u <= x + R; u++) { const h = game.land.h(u, v); lo = Math.min(lo, h); hi = Math.max(hi, h); if (h < 0.15 || !game.open(u, v) || !game.land.has(u, v) || game.net.uses(u, v) || game.land.tree(u, v) > 0.4) { ok = false; break; } }
      if (!ok || hi - lo > 0.9) continue; const p: Plot = { i, x, y, w, d, yaw: (r(5) - 0.5) * 0.8, R }; mine.push(p); list.push(p);
    }
  }
  const out = { key, all, list }; memo.set(game, out); return out;
}
export function onPlot(list: Plot[], x: number, y: number, room = 0.2): boolean { for (const p of list) { const dx = x - p.x, dy = y - p.y; if (dx * dx + dy * dy > (p.R + 0.4) ** 2) continue; const c = Math.cos(p.yaw), s = Math.sin(p.yaw), u = dx * c - dy * s, v = dx * s + dy * c; if (Math.abs(u) < p.w / 2 + room && Math.abs(v) < p.d / 2 + room) return true; } return false; }

/** The plots around one place, laid over the shape of the ground. Track that comes through takes a plot away. */
export function fields(game: Game, p: Place, ground: (x: number, y: number) => number): BufferGeometry | null {
  const mine = plots(game).all.get(p.id) ?? [], k = new Kit(); if (!mine.length) return null;
  for (const { i, x: cx, y: cy, w, d, yaw } of mine) {
    const r = (q: number) => hash2(p.id * 17 + i, q, 77), c = Math.cos(yaw), s = Math.sin(yaw), P = (u: number, v: number, h: number): [number, number, number] => { const x = cx + u * c + v * s, y = cy - u * s + v * c; return [x, ground(x, y) + h, y]; }, crop = CROPS[Math.floor(r(6) * CROPS.length)], rows = Math.round(d / 0.13), cols = 7;
    for (let q = 0; q < cols; q++) { const u0 = -w / 2 + (w * q) / cols, u1 = u0 + w / cols; k.quad3(P(u0, -d / 2, 0.018), P(u0, d / 2, 0.018), P(u1, d / 2, 0.018), P(u1, -d / 2, 0.018), SOIL); }
    for (let n = 0; n < rows; n++) { const v = -d / 2 + (d * (n + 0.5)) / rows, e = 0.042, t = 0.05 + r(7) * 0.03; for (let q = 0; q < cols; q++) { const u0 = -w / 2 + 0.05 + ((w - 0.1) * q) / cols, u1 = u0 + (w - 0.1) / cols; k.quad3(P(u0, v, t), P(u0, v + e, 0.015), P(u1, v + e, 0.015), P(u1, v, t), crop); k.quad3(P(u0, v - e, 0.015), P(u0, v, t), P(u1, v, t), P(u1, v - e, 0.015), crop); } }
    for (const [u0, v0, u1, v1] of [[-w / 2, -d / 2, w / 2, -d / 2], [w / 2, -d / 2, w / 2, d / 2], [-w / 2, -d / 2, -w / 2, d / 2]] as const) { const len = Math.hypot(u1 - u0, v1 - v0), n = Math.round(len / 0.2); if (r(8 + u0) < 0.6) for (let q = 0; q <= n; q++) { const [x, h, y] = P(u0 + ((u1 - u0) * q) / n, v0 + ((v1 - v0) * q) / n, 0.02); k.blob(x, h, y, 0.075, HEDGE, i + q, 0.25, 5, 0.85); } else { for (let q = 0; q <= n; q++) { const [x, h, y] = P(u0 + ((u1 - u0) * q) / n, v0 + ((v1 - v0) * q) / n, 0); k.box(x, h, y, 0.02, 0.1, 0.02, POST, 0); } } }
  }
  return k.geometry();
}
