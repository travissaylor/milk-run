import { Color, Matrix4, Quaternion, Vector3, type Group, type Material } from 'three';
import type { Game } from '../sim/game.ts';
import { hash2 } from '../sim/rng.ts';
import { kit } from './kit.ts';
import { Pool } from './pool.ts';

const m = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3(), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const SILK = ['#d8433b', '#f0c04a', '#3f8f5a', '#2f7fc1', '#e0709a', '#e8793a', '#8a56b0'].map((c) => new Color(c)), LIGHT = new Color('#fff6cf');
/** What hangs in the sky on special days: hot air balloons over a race, and falling stars above the mountain. */
export class Fest {
  private balloons: Pool; private stars: Pool; private up = 0; private t = 0;
  constructor(group: Group, mat: Material) {
    this.balloons = new Pool(group, kit((k) => {
      k.lathe(0, 0.3, 0, [[0.07, 0], [0.13, 0.08], [0.29, 0.28], [0.34, 0.48], [0.29, 0.68], [0.15, 0.8], [0, 0.83]], { c: '#ffffff', rough: 0.6, tint: 1 }, 16); for (let i = 0; i < 4; i++) k.at(0, 0.3, 0, () => k.rod([0.292, 0.3, 0], [0.292, 0.66, 0], 0.03, { c: '#f8efdb', rough: 0.6 }, 5), 0, i * 90 + 45);
      for (const x of [-1, 1]) for (const z of [-1, 1]) k.rod([x * 0.045, 0.1, z * 0.045], [x * 0.065, 0.31, z * 0.065], 0.004, { c: '#6a4a30', rough: 0.8 }, 4); k.box(0, 0, 0, 0.13, 0.1, 0.13, { c: '#b98a50', rough: 0.85 }, 0.012); k.box(0, 0.09, 0, 0.145, 0.02, 0.145, { c: '#8a5f36', rough: 0.8 }, 0.006);
    }), mat, 12, true, false);
    this.stars = new Pool(group, kit((k) => { k.rod([0, 0, 0], [1, 0, 0], 0.012, { c: '#ffffff', rough: 0.3, tint: 1 }, 5); k.ball(0, 0, 0, 0.045, { c: '#ffffff', rough: 0.2, tint: 1 }, 8); }), mat, 16, false, false);
  }
  tick(game: Game, dt: number, inside: (x: number, y: number) => boolean, height: (x: number, y: number) => number): void {
    const race = game.s.haps.find((h) => h.on && h.id === 'balloon'), fall = game.s.haps.find((h) => h.on && h.id === 'stars'); this.t += dt; this.up = Math.max(0, Math.min(1, this.up + (race ? dt * 0.12 : -dt))); this.balloons.begin(); this.stars.begin();
    if (race) {
      const c = game.specOf(race.place); if (inside(c.x, c.y)) for (let i = 0; i < 7; i++) {
        const a = i * 0.9 + this.t * 0.03, r = 1.6 + (i % 3) * 1.25, x = c.x + Math.cos(a) * r * 1.3, y = c.y + Math.sin(a) * r - 0.5, rise = Math.min(1, Math.max(0, this.up * 1.8 - i * 0.12)), h = height(c.x, c.y) + rise * (2.1 + (i % 4) * 0.75) + Math.sin(this.t * 0.7 + i * 2) * 0.09;
        this.balloons.add(m.compose(p.set(x, h, y), q.setFromAxisAngle(Y, i + this.t * 0.08), s.setScalar(1.25)), SILK[i]);
      }
    }
    if (fall) {
      const c = game.specOf(fall.place); if (inside(c.x, c.y)) for (let i = 0; i < 9; i++) {
        const beat = this.t * 0.42 + i * 0.37, n = Math.floor(beat), f = beat - n; if (f > 0.5) continue; const u = f * 2, x = c.x + (hash2(i, n, 3) - 0.35) * 13 - u * 3.4, y = c.y + (hash2(i, n, 7) - 0.7) * 8, h = height(c.x, c.y) + 4.6 + hash2(i, n, 9) * 2.4 - u * 1.9, k = Math.sin(u * Math.PI);
        this.stars.add(m.compose(p.set(x, h, y), q.setFromAxisAngle(Z, 0.5), s.set(1.5 * k + 0.01, k + 0.01, k + 0.01)), LIGHT);
      }
    }
    this.balloons.end(); this.stars.end();
  }
}
