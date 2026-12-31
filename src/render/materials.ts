import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshDepthMaterial, MeshStandardMaterial, RepeatWrapping, RGBAFormat, RGBADepthPacking, Vector4, type IUniform, type WebGLProgramParametersWithUniforms } from 'three';
import { hash2 } from '../sim/rng.ts';

/** Values every material reads, set once a frame. */
export const U: Record<string, IUniform> = {
  uTime: { value: 0 }, uNight: { value: 0 }, uSnow: { value: 0 }, uAutumn: { value: 0 }, uSpring: { value: 0 }, uNoise: { value: null },
  /** Tables where snow lies all year: x0, y0, x1, y1. */
  uCold: { value: [new Vector4(1e6, 0, 0, 0), new Vector4(1e6, 0, 0, 0), new Vector4(1e6, 0, 0, 0), new Vector4(1e6, 0, 0, 0)] },
};

/** Tiling noise in four grains: fine felt, soft patches, fibres and wood. */
export function noiseTexture(size = 256): DataTexture {
  const d = new Uint8Array(size * size * 4);
  const tile = (x: number, y: number, n: number, seed: number) => { const f = n / size, X = x * f, Y = y * f, xi = Math.floor(X), yi = Math.floor(Y), u = X - xi, v = Y - yi, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), h = (a: number, b: number) => hash2(((a % n) + n) % n, ((b % n) + n) % n, seed); return (h(xi, yi) * (1 - s) + h(xi + 1, yi) * s) * (1 - t) + (h(xi, yi + 1) * (1 - s) + h(xi + 1, yi + 1) * s) * t; };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    d[i] = 255 * (hash2(x, y, 1) * 0.55 + tile(x, y, 128, 2) * 0.45);
    d[i + 1] = 255 * (tile(x, y, 8, 3) * 0.5 + tile(x, y, 21, 4) * 0.3 + tile(x, y, 47, 5) * 0.2);
    d[i + 2] = 255 * (tile(x + tile(x, y, 16, 8) * 12, y * 0.25, 64, 6) * 0.6 + tile(x * 0.25, y + 7, 64, 7) * 0.4);
    d[i + 3] = 255 * Math.min(1, Math.max(0, tile(x * 0.12, y + tile(x, y, 6, 10) * 26, 32, 9) * 0.7 + tile(x * 0.5, y, 128, 11) * 0.3));
  }
  const t = new DataTexture(d, size, size, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  U.uNoise.value = t; return t;
}

const COLD = /* glsl */ `
  uniform vec4 uCold[4];
  float cold(vec2 p) { float c = 0.; for (int i = 0; i < 4; i++) { vec4 b = uCold[i]; vec2 a = smoothstep(b.xy - 2., b.xy + 2., p), z = 1. - smoothstep(b.zw - 2., b.zw + 2., p); c = max(c, a.x * a.y * z.x * z.y); } return c; }`;

function common(s: WebGLProgramParametersWithUniforms): void { Object.assign(s.uniforms, U); }

/** The one material all models share: painted wood, tin, brass, sponge and lit windows, chosen per vertex. */
export function toyMaterial(opts: { moving?: boolean } = {}): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0 });
  m.onBeforeCompile = (s) => {
    common(s);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 mat; varying vec4 vMat; varying vec3 vToy; varying vec3 vUp; varying vec2 vGround;`)
      .replace('#include <color_vertex>', `vColor = vec4(color, 1.);\n#ifdef USE_INSTANCING_COLOR\n if (instanceColor.r >= 0.) vColor.rgb = mix(color, instanceColor.rgb * (0.35 + 0.65 * max(color.r, max(color.g, color.b))), mat.w);\n#endif\nvMat = mat; vToy = position;`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n vec4 wp = vec4(transformed, 1.); vec3 wn = objectNormal;\n#ifdef USE_INSTANCING\n wp = instanceMatrix * wp; wn = mat3(instanceMatrix) * wn;\n#endif\n vGround = (modelMatrix * wp).xz; vUp = normalize(mat3(modelMatrix) * wn);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vMat; varying vec3 vToy; varying vec3 vUp; varying vec2 vGround; uniform float uNight, uSnow, uAutumn, uSpring; uniform sampler2D uNoise;${COLD}`)
      .replace('#include <color_fragment>', `diffuseColor.rgb *= vColor.rgb;
        float soft = smoothstep(.86, .95, vMat.x);
        vec3 an = abs(vUp); vec2 uvT = an.y > .6 ? vToy.xz : (an.x > an.z ? vToy.zy : vToy.xy);
        vec4 grain = texture2D(uNoise, uvT * .9), sponge = texture2D(uNoise, uvT * 1.7 + vToy.yx * .31);
        diffuseColor.rgb *= mix(.93 + .14 * grain.a, .62 + .76 * sponge.r, soft);
        // Leaves turn: greens drift to gold and rust in autumn, and to blossom in spring where the paint says so.
        float leaf = soft * step(.001, vMat.w) * smoothstep(.0, .06, diffuseColor.g - diffuseColor.b);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.92, .47, .12) * (.35 + 1.5 * diffuseColor.g), leaf * uAutumn * smoothstep(.2, .8, grain.g + .25) * vMat.w);
        ${opts.moving ? '' : `float lie = smoothstep(.42, .8, vUp.y + (grain.g - .5) * .35) * smoothstep(.05, .6, max(uSnow, cold(vGround) * .92)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93, .95, 1.), lie * step(vMat.z, .01));`}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMat.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMat.y;')
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += vColor.rgb * vMat.z * (.06 + 1.5 * uNight);
        float rim = pow(1. - saturate(dot(normalize(vNormal), normalize(vViewPosition))), 3.); diffuseColor.rgb *= 1. + soft * rim * .7;`);
  };
  m.customProgramCacheKey = () => `toy${opts.moving ? 1 : 0}`;
  return m;
}

/** The ground: dyed felt with a nap that catches the light. Corners carry their own color. */
export function feltMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (s) => {
    common(s);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 kind; varying vec2 vKind; varying vec3 vW; varying vec3 vUp;').replace('#include <project_vertex>', '#include <project_vertex>\n vKind = kind; vW = (modelMatrix * vec4(transformed, 1.)).xyz; vUp = normalize(mat3(modelMatrix) * objectNormal);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vKind; varying vec3 vW; varying vec3 vUp; uniform float uSnow, uAutumn, uSpring; uniform sampler2D uNoise;${COLD}`)
      .replace('#include <color_fragment>', `diffuseColor.rgb *= vColor.rgb;
        vec4 a = texture2D(uNoise, vW.xz * .62), b = texture2D(uNoise, vW.zx * .11 + .3), c = texture2D(uNoise, vW.xz * 1.9);
        float grass = vKind.x;
        // Flock: short fibres in a few shades, with soft worn patches between them.
        float fib = a.r * .55 + c.r * .45, patchy = b.g;
        diffuseColor.rgb *= .74 + .52 * mix(fib, .5, .25) ;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.16, 1.03, .8), grass * smoothstep(.42, .72, patchy) * .75);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .47, .17) * (.7 + .5 * fib), grass * uAutumn * smoothstep(.3, .7, patchy) * .6);
        float bloom = smoothstep(.9, .93, texture2D(uNoise, vW.xz * .085).r) * grass * (.35 + .65 * uSpring); diffuseColor.rgb = mix(diffuseColor.rgb, patchy > .5 ? vec3(1., .93, .55) : vec3(1., .82, .9), bloom * .8);
        float steep = smoothstep(.78, .9, vUp.y), white = max(uSnow * smoothstep(.1, .55, patchy + uSnow * .6 + vW.y * .1), cold(vW.xz));
        white *= mix(.25, 1., steep); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.92, .945, 1.) * (.93 + .1 * fib), white * (1. - vKind.y * .75));`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n vec3 bump = vec3(texture2D(uNoise, vW.xz * .62 + .004).r - a.r, 0., texture2D(uNoise, vW.xz * .62 + vec2(0., .004)).r - a.r); normal = normalize(normal + (viewMatrix * vec4(bump, 0.)).xyz * .55);`)
      .replace('#include <emissivemap_fragment>', `float rim = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 2.5); diffuseColor.rgb *= 1. + rim * .55;`);
  };
  return m;
}

/** Slow, clear resin with a little ripple. */
export function waterMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0x3f8fa6, roughness: 0.16, metalness: 0, transparent: true, opacity: 0.86 });
  m.onBeforeCompile = (s) => {
    common(s);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float shore; varying float vShore; varying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\n vShore = shore; vW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vShore; varying vec3 vW; uniform float uTime, uSnow; uniform sampler2D uNoise;${COLD}`)
      .replace('#include <color_fragment>', `float ice = cold(vW.xz) * .85;
        vec4 n1 = texture2D(uNoise, vW.xz * .09 + vec2(uTime * .006, uTime * .004)), n2 = texture2D(uNoise, vW.zx * .13 - vec2(uTime * .005, 0.));
        diffuseColor.rgb = mix(vec3(.10, .33, .42), vec3(.27, .60, .62), smoothstep(-.1, .9, vShore + (n1.g - .5) * .5));
        float foam = smoothstep(.80, .97, vShore + (n2.g - .5) * .25); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.88, .96, .95), foam * .6);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .89, .95) * (.9 + .15 * n1.b), ice); diffuseColor.a = mix(.9, 1., ice);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n vec2 rp = (vec2(n1.g, n2.g) - .5) * (1. - ice); normal = normalize(normal + (viewMatrix * vec4(rp.x, 0., rp.y, 0.)).xyz * .5);`);
  };
  return m;
}

/** The dust sheet over land that is not in use yet. */
export function sheetMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xe9e0cd, roughness: 1, metalness: 0, transparent: true });
  m.onBeforeCompile = (s) => {
    common(s); s.uniforms.uLift = m.userData.lift = { value: 0 };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float hem; varying float vHem; varying vec3 vW; uniform float uLift;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n float wv = uLift * uLift * 9.; transformed.y += wv * (.6 + .4 * sin(position.x * .4 + position.z * .3)) + sin(position.x * .9 + uLift * 14.) * uLift * .7; transformed.x += uLift * uLift * 10.; transformed.z -= uLift * uLift * 14.; vHem = hem; vW = position;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHem; varying vec3 vW; uniform float uLift; uniform sampler2D uNoise;')
      .replace('#include <color_fragment>', `vec4 n = texture2D(uNoise, vW.xz * .8), big = texture2D(uNoise, vW.xz * .045);
        float edge = vHem + (big.g - .5) * .16; if (edge < .12) discard;
        vec2 weave = abs(fract(vW.xz * 9.) - .5); diffuseColor.rgb *= .9 + .1 * smoothstep(.1, .4, max(weave.x, weave.y)) + (n.b - .5) * .1;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.70, .32, .27), smoothstep(.2, .215, edge) * (1. - smoothstep(.25, .265, edge)) * .75);
        diffuseColor.rgb *= mix(.62, 1., smoothstep(.12, .17, edge)); diffuseColor.a = 1. - smoothstep(.45, 1., uLift);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(normal + (viewMatrix * vec4(texture2D(uNoise, vW.xz * .07).g - texture2D(uNoise, vW.xz * .07 + .02).g, 0., texture2D(uNoise, vW.zx * .07).g - texture2D(uNoise, vW.zx * .07 + .02).g, 0.)).xyz * .8);');
  };
  return m;
}

/** Polished boards for the table and the floor. */
export function woodMaterial(color: number, scale = 1): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color, roughness: 0.55, metalness: 0 });
  m.onBeforeCompile = (s) => {
    common(s); s.uniforms.uScale = { value: scale };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vUp;').replace('#include <project_vertex>', '#include <project_vertex>\n vW = (modelMatrix * vec4(transformed, 1.)).xyz; vUp = abs(objectNormal);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vUp; uniform float uScale; uniform sampler2D uNoise;')
      .replace('#include <color_fragment>', `vec2 q = (vUp.y > .5 ? vW.xz : vUp.x > .5 ? vW.zy : vW.xy) * uScale; float board = floor(q.y / 3.2); float w = texture2D(uNoise, vec2(q.x * .035 + board * .37, q.y * .16 + board * .21)).a, f = texture2D(uNoise, vec2(q.x * .2, q.y * 1.3)).b;
        diffuseColor.rgb *= .62 + .55 * w + .16 * f; float gap = abs(fract(q.y / 3.2) - .5); diffuseColor.rgb *= mix(.55, 1., smoothstep(.5, .485, gap)) * (.9 + .16 * fract(board * .618));`);
  };
  return m;
}
export const depthMaterial = (): MeshDepthMaterial => new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
