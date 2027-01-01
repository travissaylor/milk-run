/** The picture on the home screen: Dot coming round a bend with a churn in the grass. */
import { DirectionalLight, Group, HemisphereLight, Matrix4, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { ENGINE_MODELS, wheelModel } from '../../src/render/engines.ts';
import { kit } from '../../src/render/kit.ts';
import { roomLight } from '../../src/render/light.ts';
import { toyMaterial, U } from '../../src/render/materials.ts';
import { OWN, Pool } from '../../src/render/pool.ts';
import { GOOD } from '../../src/render/things.ts';
const c = document.getElementById('c') as HTMLCanvasElement, gl = new WebGLRenderer({ canvas: c, antialias: true, alpha: true, preserveDrawingBuffer: true }); gl.setPixelRatio(devicePixelRatio); gl.setSize(innerWidth, innerHeight, false); gl.toneMapping = NeutralToneMapping; gl.toneMappingExposure = 1; gl.shadowMap.enabled = true; gl.shadowMap.type = PCFShadowMap;
const s = new Scene(), g = new Group(), mat = toyMaterial({ moving: true }); s.environment = roomLight(gl); s.environmentIntensity = 0.7; const sun = new DirectionalLight(0xffeccc, 3.4); sun.position.set(3, 5, 4); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const q = sun.shadow.camera; q.left = q.bottom = -2; q.right = q.top = 2; q.far = 16; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.01; sun.shadow.radius = 4; s.add(sun, new HemisphereLight(0xe2ecff, 0xa8926a, 1), g); U.uNight.value = 0;
const put = (geo: Parameters<typeof kit>[0] | import('three').BufferGeometry, m: Matrix4, col = OWN) => { const p = new Pool(g, typeof geo === 'function' ? kit(geo) : geo, mat, 1); p.begin(); p.add(m, col); p.end(); };
const M = (x: number, y: number, z: number, yaw = 0, k = 1) => new Matrix4().makeRotationY(yaw).scale({ x: k, y: k, z: k } as never).setPosition(x, y, z);
put((k) => { k.cyl(0, -0.3, 0, 3.2, 0.3, { c: '#7fae46', rough: 0.97 }, 64); for (let i = -9; i < 10; i++) k.at(i * 0.115, 0, 0, () => k.box(0, 0, 0, 0.055, 0.02, 0.34, { c: '#6b4a33', rough: 0.9 })); for (const z of [-0.09, 0.09]) k.box(0, 0.02, z, 2.6, 0.025, 0.022, { c: '#b9bec4', rough: 0.35, metal: 0.8 }); }, M(0, 0, 0));
const e = ENGINE_MODELS.dot; put(e.body, M(0.12, 0.045, 0)); for (const [x, r] of e.wheels) for (const z of [-1, 1]) put(wheelModel(), new Matrix4().makeTranslation(0.12 + x, 0.045 + r, z * 0.092).multiply(new Matrix4().makeScale(r, r, 0.2 * z)));
put((k) => GOOD.milk(k), M(-0.1, 0, 0.34, 0.4, 0.19)); put((k) => GOOD.milk(k), M(0.08, 0, 0.37, 1.4, 0.16)); put((k) => { for (let i = 0; i < 11; i++) { const x = 0.34 + i * 0.004 - i * i * 0.0105, y = 0.55 + i * 0.058, r = 0.042 + i * 0.0125; k.ball(x, y - r, -i * 0.016, r, { c: '#fffaf0', rough: 0.99 }, 26); if (i > 1) k.ball(x + r * 0.7 * Math.sin(i * 2.3), y - r * 0.9, r * 0.5, r * 0.62, { c: '#fffaf0', rough: 0.99 }, 22); } }, M(0, 0, 0));
const cam = new PerspectiveCamera(24, innerWidth / innerHeight, 0.1, 40); cam.position.set(1.72, 0.62, 1.72); cam.lookAt(0.1, 0.36, 0.02); gl.render(s, cam); document.title = 'ready';
