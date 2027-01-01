import { BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, type Texture, type WebGLRenderer } from 'three';

/** A soft room for tin and brass to reflect: warm lamp overhead, a cool window to one side and a dark floor. */
export function roomLight(gl: WebGLRenderer): Texture {
  const scene = new Scene(), m = new ShaderMaterial({ side: BackSide, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; void main(){ vec3 n = normalize(d); vec3 c = mix(vec3(.20,.16,.12), vec3(.62,.66,.72), smoothstep(-.3,.6,n.y));
      c += vec3(1.,.86,.62) * 5. * smoothstep(.93,.985,dot(n, normalize(vec3(-.4,.85,.35)))); c += vec3(.7,.85,1.) * 2.2 * smoothstep(.12,.0,abs(n.x-.75)) * smoothstep(-.05,.1,n.y) * smoothstep(.75,.6,n.y); c += vec3(1.) * 1.3 * smoothstep(.08,.0,abs(n.y-.42)) * step(n.z, .2);
      gl_FragColor = vec4(c, 1.); }` });
  scene.background = new Color(0x000000); scene.add(new Mesh(new SphereGeometry(5, 32, 24), m));
  const p = new PMREMGenerator(gl), t = p.fromScene(scene, 0.03).texture; p.dispose(); return t;
}
