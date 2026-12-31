import { ACESFilmicToneMapping, Color, DirectionalLight, HemisphereLight, InstancedMesh, Matrix4, Mesh, OrthographicCamera, PCFShadowMap, PlaneGeometry, Scene, ShadowMaterial, WebGLRenderer, type BufferGeometry } from 'three';
import { CAR_MODELS, ENGINE_MODELS, LOADS, rodModel, wheelModel } from '../../src/render/engines.ts';
import { CIVIC, FOLK, HOMES, STATION, TREES, WORKS } from '../../src/render/buildings.ts';
import { roomLight } from '../../src/render/light.ts';
import { noiseTexture, toyMaterial } from '../../src/render/materials.ts';

/** Lays models out on a tray and photographs them. Used to look at the art and to bake the pictures in the interface. */
export function studio(w: number, h: number, scale: number) {
  const gl = new WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: true, alpha: true, preserveDrawingBuffer: true }); gl.setPixelRatio(1); gl.setSize(w, h); gl.toneMapping = ACESFilmicToneMapping; gl.shadowMap.enabled = true; gl.shadowMap.type = PCFShadowMap; noiseTexture();
  const scene = new Scene(); scene.environment = roomLight(gl); scene.environmentIntensity = 0.75;
  const sun = new DirectionalLight(0xffe9c4, 3.2); sun.position.set(-3, 6, 4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const c = sun.shadow.camera; c.left = c.bottom = -6; c.right = c.top = 6; c.far = 20; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.01; sun.shadow.radius = 4; scene.add(sun, new HemisphereLight(0xcfe3ff, 0x8a7a5a, 0.9));
  const cam = new OrthographicCamera(-w / scale / 2, w / scale / 2, h / scale / 2, -h / scale / 2, 0.1, 60); cam.position.set(0, 10, 9); cam.lookAt(0, 0, 0);
  const mat = toyMaterial();
  return { gl, scene, cam, mat, sun, add(g: BufferGeometry, x: number, y: number, z: number, s = 1, ry = 0) { const m = new Mesh(g, mat); m.position.set(x, y, z); m.scale.setScalar(s); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; scene.add(m); return m; }, shot() { gl.render(scene, cam); } };
}
const q = new URLSearchParams(location.search), what = q.get('set') ?? 'trains';
if (what === 'trains') {
  const s = studio(1500, 1100, 330), g = new Mesh(new PlaneGeometry(20, 20), new ShadowMaterial({ opacity: 0.35 })); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; s.scene.add(g); s.gl.setClearColor(new Color(0xa9b98a), 1);
  const wheel = wheelModel(), rod = rodModel(); let i = 0;
  for (const [, m] of Object.entries(ENGINE_MODELS)) { const x = -1.7 + (i % 4) * 1.12, z = -1.35 + Math.floor(i / 4) * 0.72; s.add(m.body, x, 0, z, 1, -0.3); const im = new InstancedMesh(wheel, s.mat, m.wheels.length * 2); let n = 0; for (const [wx, r] of m.wheels) for (const e of [-1, 1]) { const o = new Matrix4().makeRotationY(-0.3).setPosition(x, 0, z).multiply(new Matrix4().makeTranslation(wx, r, e * 0.092)).multiply(new Matrix4().makeScale(r, r, 0.2 * e)); im.setMatrixAt(n++, o); } im.castShadow = true; s.scene.add(im); if (m.rod) { const r = s.add(rod, 0, 0, 0); r.matrixAutoUpdate = false; const w = m.wheels[0][1]; r.matrix.makeRotationY(-0.3).setPosition(x, 0, z).multiply(new Matrix4().makeTranslation((m.rod[0] + m.rod[1]) / 2, w * 0.6, 0.125)).multiply(new Matrix4().makeScale(m.rod[1] - m.rod[0], 1, 1)); } i++; }
  i = 0; for (const [, m] of Object.entries(CAR_MODELS)) { s.add(m, -1.7 + i * 0.75, 0, 1.0, 1, -0.3); i++; }
  s.add(CAR_MODELS.open, 2.05, 0, 1.0, 1, -0.3); s.add(LOADS.heap, 0.0, 0, 1.45, 1, -0.3); s.add(LOADS.logs, 0.7, 0, 1.45, 1, -0.3); s.add(LOADS.stack, 1.4, 0, 1.45, 1, -0.3); s.add(LOADS.logs, 2.05, 0, 1.0, 1, -0.3);
  s.shot();
}
if (what === 'towns' || what === 'works') {
  const s = studio(1500, 1100, what === 'works' ? 118 : 200), g = new Mesh(new PlaneGeometry(40, 40), new ShadowMaterial({ opacity: 0.35 })); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; s.scene.add(g); s.gl.setClearColor(new Color(0xa9b98a), 1); s.sun.shadow.camera.left = s.sun.shadow.camera.bottom = -9; s.sun.shadow.camera.right = s.sun.shadow.camera.top = 9; s.sun.shadow.camera.updateProjectionMatrix();
  if (what === 'towns') { [...HOMES, ...Object.values(CIVIC), ...Object.values(STATION), ...TREES, FOLK].forEach((b, i) => s.add(b, -3.2 + (i % 8) * 0.95, 0, -2.6 + Math.floor(i / 8) * 1.35)); }
  else Object.values(WORKS).forEach((w, i) => { const x = -5.2 + (i % 6) * 2.1, z = -4.3 + Math.floor(i / 6) * 1.95; s.add(w.still, x, 0, z); if (w.spin) s.add(w.spin.g, x + w.spin.at[0], w.spin.at[1], z + w.spin.at[2]); });
  s.shot();
}
document.title = 'ready';
