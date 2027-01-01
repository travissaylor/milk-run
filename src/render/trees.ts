import { Color, Group, Matrix4, Vector3, type Material } from 'three';
import type { Game } from '../sim/game.ts';
import { TABLE } from '../sim/land.ts';
import { SURFACE } from '../sim/net.ts';
import { hash2 } from '../sim/rng.ts';
import { TREES } from './buildings.ts';
import { onPlot, plots } from './fields.ts';
import { Pool } from './pool.ts';

const GREENS = ['#5d8f35', '#6da03c', '#4c7f33', '#7fa845', '#88a03a', '#557f3e'].map((c) => new Color(c)), DARKS = ['#3f6b34', '#4a7238', '#38613a', '#55793a'].map((c) => new Color(c)), STONES = [new Color('#ffffff')];
const MIX: Record<string, number[]> = { valley: [0, 0, 0, 2, 3, 3, 1], snow: [1, 1, 1, 1, 4], coast: [0, 3, 3, 4], fen: [2, 3, 3, 0], dry: [3, 4, 4], wood: [0, 0, 1, 1, 2, 3], canyon: [1, 3, 4], lakes: [1, 1, 0, 2, 3], heath: [3, 3, 4, 1], terrace: [3, 0, 2, 3] };
/** Where something very old is waiting under the ferns. */
export const MOSSY: [number, number] = [53.6, 3.4];
interface Tree { x: number; y: number; kind: number; m: Matrix4; c: Color; born: number }

/** Every tree, bush and boulder. Only those near the view are sent to be drawn. */
export class Trees {
  group = new Group(); private pools: Pool[]; private cells = new Map<number, Tree[]>(); private key = ''; private stamp = '';
  constructor(private game: Game, mat: Material, private ground: (x: number, y: number) => number) { this.pools = TREES.map((g) => new Pool(this.group, g, mat, 256)); }
  private blocked(x: number, y: number): boolean {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const cx = Math.round(x) + i, cy = Math.round(y) + j, u = this.game.net.uses(cx, cy); if (u && Math.hypot(cx - x, cy - y) < 0.72 && u.some((v) => this.game.net.kindAt(this.game.net.segs.get(v.seg)!, v.i) === SURFACE)) return true; }
    return false;
  }
  /** Plants the wood again after track, towns or the open land have changed. */
  plant(): void {
    const { land, s } = this.game, stamp = `${this.game.net.version}:${s.stage}:${s.tables.length}:${s.places.map((p) => p.tier).join('')}`, farm = plots(this.game).list; if (stamp === this.stamp) return; this.stamp = stamp; this.cells.clear(); this.key = '';
    const towns = s.places.map((p) => ({ x: this.game.specOf(p.id).x, y: this.game.specOf(p.id).y, r: 2.6 + p.tier * 1.05 + (p.tier < 3 ? 0.8 : 0) }));
    for (const t of land.tables) for (let j = 1; j < TABLE - 1; j++) for (let i = 1; i < TABLE - 1; i++) {
      const cx = t.tx * TABLE + i, cy = t.ty * TABLE + j, w = land.tree(cx, cy); if (!this.game.open(cx, cy) || land.h(cx, cy) < 0.14) continue;
      const old = w > 1, n = old ? 4 : w > 0.75 ? 3 : w > 0.45 ? 2 : w > 0.12 ? 1 : hash2(cx, cy, 71) < (t.kind === 'dry' || t.kind === 'canyon' ? 0.05 : 0.11) ? 1 : 0; if (!n) continue; const list: Tree[] = [];
      for (let q = 0; q < n; q++) {
        const r = (k: number) => hash2(cx * 3 + q, cy, 80 + k), x = cx + (r(1) - 0.5) * 0.95, y = cy + (r(2) - 0.5) * 0.95; if (Math.hypot(x - MOSSY[0], (y - MOSSY[1]) * (y > MOSSY[1] ? 0.6 : 1)) < 0.5 || this.blocked(x, y) || towns.some((v) => Math.hypot((v.x - x) / 1.1, v.y - y) < v.r) || onPlot(farm, x, y)) continue;
        const mix = MIX[t.kind], kind = w < 0.12 ? (t.kind === 'dry' || t.kind === 'canyon' ? [3, 4, 4, 4, 3, 3, 4] : t.kind === 'snow' ? [3, 4, 1, 1, 3, 4, 1] : [3, 5, 4, 0, 5, 6, 7])[Math.floor(r(3) * 7)] : mix[Math.floor(r(3) * mix.length)], size = ((kind === 4 ? 0.7 : 0.8) + r(4) * 0.55) * (old && kind !== 4 ? 1.45 : 1), h = this.ground(x, y); if (h < 0.05) continue;
        const m = new Matrix4().makeRotationY(r(5) * 6.28); m.scale(v3.set(size, size * (0.92 + r(6) * 0.2), size)); m.setPosition(x, h - 0.02, y); list.push({ x, y, kind, m, c: kind === 4 || kind === 1 || kind > 4 ? STONES[0] : old ? DARKS[Math.floor(r(7) * DARKS.length)] : GREENS[Math.floor(r(7) * GREENS.length)], born: 0 });
      }
      if (list.length) this.cells.set((cy + 8000) * 20000 + cx + 8000, list);
    }
  }
  /** Sends the trees inside a box to the screen. */
  show(x0: number, y0: number, x1: number, y1: number): void {
    const a = Math.floor(x0 / 3) * 3, b = Math.floor(y0 / 3) * 3, c = Math.ceil(x1 / 3) * 3, d = Math.ceil(y1 / 3) * 3, key = `${a},${b},${c},${d}`; if (key === this.key) return; this.key = key;
    for (const p of this.pools) p.begin(); for (let y = b; y <= d; y++) for (let x = a; x <= c; x++) { const l = this.cells.get((y + 8000) * 20000 + x + 8000); if (l) for (const t of l) this.pools[t.kind].add(t.m, t.c); } for (const p of this.pools) p.end();
  }
}
const v3 = new Vector3();
