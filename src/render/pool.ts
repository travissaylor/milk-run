import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Points, ShaderMaterial, type Material } from 'three';
import { U } from './materials.ts';

/** Paint that means "leave the model as it was painted". */
export const OWN = new Color(-1, 0, 0);
/** Many copies of one model in a single draw. Filled again every frame, or whenever its owner likes. */
export class Pool {
  mesh: InstancedMesh; n = 0; private cap: number;
  constructor(private group: Group, private g: BufferGeometry, private mat: Material, cap = 16, private cast = true, private receive = true) { this.cap = cap; this.mesh = this.make(); }
  private make(): InstancedMesh {
    const m = new InstancedMesh(this.g, this.mat, this.cap); m.instanceMatrix.setUsage(DynamicDrawUsage); m.instanceColor = new InstancedBufferAttribute(new Float32Array(this.cap * 3), 3); m.instanceColor.setUsage(DynamicDrawUsage);
    m.frustumCulled = false; m.castShadow = this.cast; m.receiveShadow = this.receive; m.count = 0; this.group.add(m); return m;
  }
  begin(): void { this.n = 0; }
  add(m: Matrix4, c: Color = OWN): void {
    if (this.n >= this.cap) { const old = this.mesh; this.cap *= 2; this.mesh = this.make(); this.mesh.instanceMatrix.array.set(old.instanceMatrix.array); this.mesh.instanceColor!.array.set(old.instanceColor!.array); this.group.remove(old); old.dispose(); }
    m.toArray(this.mesh.instanceMatrix.array, this.n * 16); c.toArray(this.mesh.instanceColor!.array, this.n * 3); this.n++;
  }
  end(): void {
    const m = this.mesh; m.count = this.n; m.visible = this.n > 0; if (!this.n) return;
    m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, this.n * 16); m.instanceMatrix.needsUpdate = true; m.instanceColor!.clearUpdateRanges(); m.instanceColor!.addUpdateRange(0, this.n * 3); m.instanceColor!.needsUpdate = true;
  }
}

/** Steam and smoke: round, softly lit puffs that rise, swell and thin out. */
export class Puffs {
  points: Points; private cap = 420; private at = 0; private live = 0;
  private p = new Float32Array(this.cap * 3); private v = new Float32Array(this.cap * 3); private look = new Float32Array(this.cap * 4); private life = new Float32Array(this.cap); private span = new Float32Array(this.cap); private grow = new Float32Array(this.cap * 2);
  mat = new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { ...U, uScale: { value: 600 }, uSun: { value: new Color(1, 1, 1) } },
    vertexShader: 'attribute vec4 look; varying vec4 vL; uniform float uScale; void main(){ vL = look; vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = look.x * uScale / -m.z; }',
    fragmentShader: `varying vec4 vL; uniform vec3 uSun; uniform sampler2D uNoise; void main(){ vec2 q = gl_PointCoord * 2. - 1.; float r = length(q); vec4 n = texture2D(uNoise, gl_PointCoord * .22 + vL.w); float edge = r + (n.g - .5) * .75;
      float a = smoothstep(1., .35, edge); if (a < .01) discard; float up = .72 + .36 * (-q.y * .8 - q.x * .35) * (1. - .4 * r); vec3 c = mix(vec3(.16, .15, .15), vec3(1., .985, .95), vL.z) * mix(vec3(1.), uSun, .5) * up; gl_FragColor = vec4(c, a * vL.y);\n#include <colorspace_fragment>\n}`,
  });
  constructor() {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(this.p, 3).setUsage(DynamicDrawUsage)); g.setAttribute('look', new BufferAttribute(this.look, 4).setUsage(DynamicDrawUsage)); this.points = new Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 5;
  }
  /** `white` runs from soot at 0 to clean steam at 1. */
  puff(x: number, y: number, z: number, o: { size?: number; to?: number; life?: number; vx?: number; vy?: number; vz?: number; white?: number } = {}): void {
    const i = this.at; this.at = (this.at + 1) % this.cap; const s = o.size ?? 0.08, r = () => Math.random() - 0.5;
    this.p.set([x, y, z], i * 3); this.v.set([(o.vx ?? 0) + r() * 0.06, (o.vy ?? 0.42) + r() * 0.08, (o.vz ?? 0) + r() * 0.06], i * 3); this.life[i] = 0; this.span[i] = (o.life ?? 1.7) * (0.8 + Math.random() * 0.4); this.grow.set([s, o.to ?? s * 4.2], i * 2); this.look.set([s, 0, o.white ?? 1, Math.random()], i * 4); this.live = 3;
  }
  tick(dt: number): void {
    if (this.live <= 0) { this.points.visible = false; return; } this.points.visible = true; this.live -= dt;
    for (let i = 0; i < this.cap; i++) {
      if (!this.span[i]) continue; this.life[i] += dt; const t = this.life[i] / this.span[i], k = i * 3; if (t >= 1) { this.span[i] = 0; this.look[i * 4 + 1] = 0; this.look[i * 4] = 0; continue; } this.live = 3;
      this.p[k] += (this.v[k] + 0.1 * t) * dt; this.p[k + 1] += this.v[k + 1] * dt * (1 - 0.55 * t); this.p[k + 2] += (this.v[k + 2] - 0.03 * t) * dt; const e = 1 - (1 - t) * (1 - t); this.look[i * 4] = this.grow[i * 2] + (this.grow[i * 2 + 1] - this.grow[i * 2]) * e; this.look[i * 4 + 1] = Math.min(1, t * 9) * (1 - t) * (1 - t * 0.3) * 0.85;
    }
    const a = this.points.geometry.attributes; a.position.needsUpdate = a.look.needsUpdate = true;
  }
}
/** Pools of light on the ground at night, under lamps and ahead of engines. */
export const glowMaterial = (): ShaderMaterial => new ShaderMaterial({
  transparent: true, depthWrite: false, blending: 2, uniforms: U, vertexShader: 'varying vec2 vQ; void main(){ vQ = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
  fragmentShader: 'varying vec2 vQ; uniform float uNight; void main(){ float r = length(vQ); float a = pow(max(0., 1. - r), 2.) * uNight; gl_FragColor = vec4(vec3(1., .66, .27) * a * .95, a); }',
});
