import { Color, DirectionalLight, Group, HemisphereLight, Matrix4, NeutralToneMapping, OrthographicCamera, PCFShadowMap, Scene, Vector3, Vector4, WebGLRenderer, type BufferGeometry } from 'three';
import type { Person } from '../sim/people.ts';
import { WORKS } from './buildings.ts';
import { CAR_MODELS, ENGINE_MODELS, hatSpot, LOADS, wheelModel } from './engines.ts';
import { kit } from './kit.ts';
import { roomLight } from './light.ts';
import { toyMaterial, U } from './materials.ts';
import { OWN, Pool } from './pool.ts';
import { doll, HATS, thing } from './things.ts';
import { LOAD_LOOK, PAINTS } from './trains.ts';

const S = 320, v = new Vector3(), m = new Matrix4(), BLANK = [new Vector4(1e6, 0, 0, 0), new Vector4(1e6, 0, 0, 0), new Vector4(1e6, 0, 0, 0), new Vector4(1e6, 0, 0, 0)];
/** A photographer's booth. It takes the small pictures in the interface from the same models that stand in the world. */
export class Booth {
  private gl!: WebGLRenderer; private scene = new Scene(); private cam = new OrthographicCamera(-1, 1, 1, -1, 0.1, 40); private mat = toyMaterial({ moving: true }); private paper = document.createElement('canvas'); private done = new Map<string, string>(); private stand = new Group(); private dir = new Vector3();
  private open(): void {
    this.gl = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); this.gl.setPixelRatio(1); this.gl.setSize(S, S, false); this.gl.toneMapping = NeutralToneMapping; this.gl.toneMappingExposure = 0.98; this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = PCFShadowMap; this.gl.setScissorTest(true); this.scene.environment = roomLight(this.gl);
  }
  constructor() {
    this.open();
    this.scene.environmentIntensity = 0.7; const sun = new DirectionalLight(0xfff0d8, 3.1); sun.position.set(-3, 6, 4.5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); const c = sun.shadow.camera; c.left = c.bottom = -1.6; c.right = c.top = 1.6; c.far = 16; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.012; sun.shadow.radius = 3; this.scene.add(sun, new HemisphereLight(0xe2ecff, 0xa8926a, 0.95), this.stand);
  }
  has(key: string): boolean { return this.done.has(key); }
  private shoot(key: string, w: number, h: number, put: (add: (g: BufferGeometry, at?: Matrix4, c?: Color) => void) => void, box: [number, number, number, number, number, number], yaw = -0.5, pitch = 0.42, pad = 1.06): string {
    const had = this.done.get(key); if (had) return had; if (this.gl.getContext().isContextLost()) { this.gl.dispose(); this.open(); } const pools: Pool[] = []; m.identity();
    put((g, at = m, c = OWN) => { const p = new Pool(this.stand, g, this.mat, 1); p.begin(); p.add(at, c); p.end(); pools.push(p); });
    // Frame the box as tightly as it will go.
    this.dir.set(Math.sin(-yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)); const mid = new Vector3((box[0] + box[3]) / 2, (box[1] + box[4]) / 2, (box[2] + box[5]) / 2); this.cam.position.copy(mid).addScaledVector(this.dir, 12); this.cam.lookAt(mid); this.cam.updateMatrixWorld();
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (let i = 0; i < 8; i++) { v.set(box[i & 1 ? 3 : 0], box[i & 2 ? 4 : 1], box[i & 4 ? 5 : 2]).applyMatrix4(this.cam.matrixWorldInverse); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
    const k = Math.max((x1 - x0) / w, (y1 - y0) / h) * pad * 0.5, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; this.cam.left = cx - k * w; this.cam.right = cx + k * w; this.cam.top = cy + k * h; this.cam.bottom = cy - k * h; this.cam.updateProjectionMatrix();
    const keep = Object.fromEntries(['uNight', 'uSnow', 'uAutumn', 'uSpring', 'uCold'].map((n) => [n, U[n].value])); U.uNight.value = 0.25; U.uSnow.value = U.uAutumn.value = U.uSpring.value = 0; U.uCold.value = BLANK;
    this.gl.setViewport(0, 0, w, h); this.gl.setScissor(0, 0, w, h); this.gl.setClearColor(0, 0); this.gl.clear(); this.gl.render(this.scene, this.cam); for (const n in keep) U[n].value = keep[n];
    for (const p of pools) { this.stand.remove(p.mesh); p.mesh.dispose(); } this.paper.width = w; this.paper.height = h; const g = this.paper.getContext('2d')!; g.clearRect(0, 0, w, h); g.drawImage(this.gl.domElement, 0, S - h, w, h, 0, 0, w, h); const url = this.paper.toDataURL(); this.done.set(key, url); return url;
  }
  private fit(key: string, g: () => BufferGeometry, size = 144, yaw = -0.5, pitch = 0.42, pad = 1.0): string { const had = this.done.get(key); if (had) return had; const q = g(); if (!q.boundingBox) q.computeBoundingBox(); const b = q.boundingBox!; return this.shoot(key, size, size, (add) => add(q), [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z], yaw, pitch, pad); }
  /** Goods, badges, monuments and hats. */
  thing(id: string): string { return this.fit(id, () => thing(id)); }
  hat(id: string): string { return this.fit(`hat/${id}`, () => kit(HATS[id] ?? HATS.flag)); }
  person(id: string, look: Person['look']): string { return this.shoot(`who/${id}`, 176, 176, (add) => add(kit((k) => doll(k, 0, 0, 1, look))), look[4] === 'top' || look[4] === 'chef' ? [-0.34, 0.44, -0.1, 0.34, 1.2, 0.1] : [-0.3, 0.42, -0.1, 0.36, 1.08, 0.1], -0.32, 0.12, 1.02); }
  figure(id: string, look: Person['look']): string { return this.shoot(`all/${id}`, 200, 300, (add) => add(kit((k) => doll(k, 0, 0, 1, look))), [-0.32, -0.02, -0.2, 0.42, 1.12, 0.2], -0.34, 0.16, 1.0); }
  work(look: string): string { const w = WORKS[look as keyof typeof WORKS]; return this.fit(`work/${look}`, () => w.still, 200, -0.45, 0.5); }
  car(id: string, tint: string, load = ''): string { return this.shoot(`car/${id}/${tint}/${load}`, 160, 104, (add) => { add(CAR_MODELS[id], undefined, new Color(tint)); const l = LOAD_LOOK[load]; if (l) add(LOADS[l[0]], id === 'big' ? new Matrix4().makeTranslation(0, 0.08, 0) : undefined, new Color(l[1])); }, [-0.32, 0, -0.12, 0.32, 0.34, 0.12], -0.4, 0.36); }
  engine(id: string, paint = 0, hat = ''): string {
    return this.shoot(`engine/${id}/${paint}/${hat}`, 256, 160, (add) => {
      const e = ENGINE_MODELS[id], wheel = wheelModel(); add(e.body, undefined, paint ? new Color(PAINTS[paint] || '#ffffff') : OWN);
      for (const [x, r] of e.wheels) for (const s of [-1, 1]) add(wheel, new Matrix4().makeTranslation(x, r, s * 0.092).multiply(new Matrix4().makeScale(r, r, 0.2 * s)));
      if (hat && HATS[hat]) add(kit(HATS[hat]), new Matrix4().makeTranslation(...hatSpot(id), 0));
    }, [-0.42, 0, -0.13, 0.46, hat ? 0.6 : 0.46, 0.13], -0.42, 0.3);
  }
}
