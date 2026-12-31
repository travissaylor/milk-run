import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, ShaderMaterial } from 'three';
import type { Game } from '../sim/game.ts';
import { U } from './materials.ts';
import { along, point, type Poly } from './curve.ts';

const ribbonMaterial = (o: { dash?: number; through?: boolean; alpha?: number } = {}): ShaderMaterial => new ShaderMaterial({
  transparent: true, depthWrite: false, depthTest: !o.through, side: DoubleSide, uniforms: { ...U, uDash: { value: o.dash ?? 0 }, uAlpha: { value: o.alpha ?? 1 } },
  vertexShader: 'attribute vec3 color; attribute vec2 way; varying vec3 vC; varying vec2 vWay; void main(){ vC = color; vWay = way; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec3 vC; varying vec2 vWay; uniform float uTime, uDash, uAlpha; void main(){ float e = abs(vWay.y); float a = smoothstep(1., .82, e); vec3 c = mix(vC, vec3(1.), .85 * smoothstep(.62, .72, e)); if (uDash > 0.) { float d = fract(vWay.x * uDash - uTime * .9); float ch = smoothstep(.0, .06, d) * (1. - smoothstep(.34, .4, d)); c = mix(c, vec3(1.), ch * .55 * step(e, .62)); } gl_FragColor = vec4(c, a * uAlpha);\n#include <colorspace_fragment>\n}`,
});
export interface Ribbon { poly: Poly; color: (d: number) => Color; width?: number; off?: number; lift?: number }

/** Things drawn on top of the world while the player plans: the track to be, routes and rings. */
export class Overlay {
  group = new Group(); private plan: Mesh | null = null; private deep: Mesh | null = null; private routes: Mesh | null = null; private picked: Mesh | null = null; private solid = ribbonMaterial({ dash: 0.8 }); private ghost = ribbonMaterial({ dash: 0.8, through: true, alpha: 0.28 }); private lines = ribbonMaterial({ dash: 0.6, alpha: 0.9 });
  private rings: Mesh[] = []; private ringMat = new ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { ...U, uColor: { value: new Color('#ffffff') } }, vertexShader: 'varying vec2 q; void main(){ q = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 q; uniform float uTime; uniform vec3 uColor; void main(){ float r = length(q), p = .8 + .06 * sin(uTime * 4.); float a = smoothstep(.05, .0, abs(r - p) - .05) + .22 * smoothstep(p, p - .1, r); gl_FragColor = vec4(uColor, a * .9);\n#include <colorspace_fragment>\n}' });
  constructor(_game: Game, private height: (x: number, y: number) => number) { void _game; }
  private build(list: Ribbon[]): BufferGeometry {
    const pos: number[] = [], col: number[] = [], way: number[] = [], index: number[] = [], P = point();
    for (const r of list) {
      const len = r.poly.cum[r.poly.cum.length - 1], n = Math.max(2, Math.ceil(len / 0.16)), w = (r.width ?? 0.34) / 2;
      for (let i = 0; i <= n; i++) { const d = (len * i) / n; along(r.poly, d, P); const o = r.off ?? 0, x = P.x - P.dy * o, y = P.y + P.dx * o, h = P.h + (r.lift ?? 0.13), c = r.color(d), b = pos.length / 3; for (const s of [-1, 1]) { pos.push(x - P.dy * w * s, h, y + P.dx * w * s); col.push(c.r, c.g, c.b); way.push(d, s); } if (i) index.push(b - 2, b - 1, b, b, b - 1, b + 1); }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3)); g.setAttribute('way', new BufferAttribute(new Float32Array(way), 2)); g.setIndex(index); return g;
  }
  private put(old: Mesh | null, list: Ribbon[] | null, mat: ShaderMaterial, order: number): Mesh | null { if (old) { this.group.remove(old); old.geometry.dispose(); } if (!list?.length) return null; const m = new Mesh(this.build(list), mat); m.frustumCulled = false; m.renderOrder = order; this.group.add(m); return m; }
  showPlan(list: Ribbon[] | null): void { this.plan = this.put(this.plan, list, this.solid, 7); this.deep = this.put(this.deep, list, this.ghost, 6); }
  showRoutes(list: Ribbon[] | null): void { this.routes = this.put(this.routes, list, this.lines, 3); }
  /** Shows which piece of track is being talked about. */
  showMark(list: Ribbon[] | null): void { this.picked = this.put(this.picked, list, this.solid, 5); }
  /** Rings on the ground at places that can be tapped or dragged from. */
  showRings(list: { x: number; y: number; r: number }[]): void {
    while (this.rings.length < list.length) { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, -1, 0, 1, 1, 0, 1]), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]), 2)); g.setIndex([0, 2, 1, 1, 2, 3]); const m = new Mesh(g, this.ringMat); m.renderOrder = 8; this.group.add(m); this.rings.push(m); }
    this.rings.forEach((m, i) => { const r = list[i]; m.visible = !!r; if (r) { m.position.set(r.x, this.height(r.x, r.y) + 0.12, r.y); m.scale.setScalar(r.r); } });
  }
  tick(_dt: number, _cell: number): void { void _dt; void _cell; }
}
