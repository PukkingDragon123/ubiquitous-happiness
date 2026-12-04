// v8g W10 the screen change: a BUBBLE WIPE. When the game goes to another screen the picture is covered in dark
// plum ink at once and the new screen opens through bubbles that swell up from the bottom (each a hole with a lit
// rim and a glint on its upper left), on the same chunky pixel grid as the UI, in ~0.34 s. It is only drawn over
// the frame: it never takes input, so nothing waits for it.
//
//   const w = new BubbleWipe(); w.start(); each frame: w.update(dt, devW, devH); overlays.push(w.layer) while w.visible
import * as THREE from 'three';
import { PixelUI } from './pixel/ui';
import { audio } from '../audio/audio';

const DUR = 0.34;

const FRAG = /* glsl */ `
uniform float uT;
uniform float uScale;
uniform vec2 uRes;
varying vec2 vUv;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  // the UI pixel this fragment belongs to (chunky, like the rest of the UI)
  vec2 px = floor(vUv * uRes / uScale) + 0.5;
  vec2 ui = uRes / uScale;
  float cell = 26.0;
  vec2 c0 = floor(px / cell);
  float m = 1e9; vec2 dir = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = c0 + vec2(float(i), float(j));
    vec2 ctr = (c + 0.2 + 0.6 * vec2(h21(c), h21(c + 7.1))) * cell;
    // bubbles near the bottom open first (vUv.y is up), a little random
    float delay = (ctr.y / ui.y) * 0.16 + h21(c + 3.3) * 0.06;
    float r = max(0.0, (uT - delay)) * (cell * 6.5) * (0.8 + 0.4 * h21(c + 1.9));
    vec2 d = px - ctr;
    float e = length(d) - r;
    if (e < m) { m = e; dir = d / max(1.0, length(d)); }
  }
  if (m < 0.0) discard;
  vec3 ink = vec3(0.090, 0.051, 0.078);
  vec3 col = ink;
  if (m < 1.0) col = (dot(dir, normalize(vec2(-1.0, 1.0))) > 0.45) ? vec3(0.635, 0.824, 0.714) : vec3(0.290, 0.153, 0.161);
  else if (m < 2.0) col = vec3(0.137, 0.098, 0.125);
  gl_FragColor = vec4(col, 1.0);
}`;
const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export class BubbleWipe {
  readonly layer: { scene: THREE.Scene; camera: THREE.Camera };
  private cam = new THREE.OrthographicCamera(0, 1, 1, 0, -10, 10);
  private mat: THREE.ShaderMaterial;
  private quad: THREE.Mesh;
  private t = 9;
  constructor() {
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uScale: { value: 2 }, uRes: { value: new THREE.Vector2(1, 1) } },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false,
    });
    const g = new THREE.PlaneGeometry(1, 1); g.translate(0.5, 0.5, 0);
    this.quad = new THREE.Mesh(g, this.mat);
    this.quad.frustumCulled = false;
    this.quad.renderOrder = 100;
    const scene = new THREE.Scene(); scene.add(this.quad);
    this.layer = { scene, camera: this.cam };
  }
  get visible() { return this.t < DUR; }
  /** cover the screen and open it through bubbles */
  start() {
    this.t = 0;
    audio.play('bubble2', { vol: 0.22, dry: true, rate: 1.1 });
    audio.play('swish_b', { vol: 0.14, dry: true, rate: 0.9 });
  }
  update(dt: number, devW: number, devH: number) {
    if (this.t >= DUR) return;
    this.t += Math.min(dt, 1 / 30);
    this.cam.right = devW; this.cam.top = devH; this.cam.updateProjectionMatrix();
    this.quad.scale.set(devW, devH, 1);
    this.mat.uniforms.uT.value = this.t;
    this.mat.uniforms.uScale.value = PixelUI.pickScale(devW, devH);
    (this.mat.uniforms.uRes.value as THREE.Vector2).set(devW, devH);
  }
}
