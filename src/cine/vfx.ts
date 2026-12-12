// v8g C10 the cinematics' PAINTED VFX, in camera space (they ride with the cine rig over the flyover):
//   motes    soft painted dust / silt / sand drifting with the current (or the breeze)
//   bubbles  little lit rings wobbling up (under water)
//   shafts   god-ray sheets from the surface, swaying, streaked like brushwork (additive)
//   gulls    low-poly gulls flapping across the sky, inked (the beach), crying now and then
// One intensity k fades the lot in and out.
import * as THREE from 'three';
import { audio } from '../audio/audio';

export type VfxMode = 'water' | 'beach' | 'dark' | 'ice';
/** a colour as written (shader materials output it raw, without the renderer's colour conversion) */
const rawCol = (hex: string) => new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace);

const PTS_VS = /* glsl */ `
attribute float aSize; attribute float aSeed;
uniform float uScale; varying float vSeed; varying float vFade;
void main() {
  vSeed = aSeed;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vFade = smoothstep(-2.0, -4.0, mv.z) * (1.0 - smoothstep(-22.0, -26.0, mv.z));
  gl_PointSize = aSize * uScale / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const MOTE_FS = /* glsl */ `
uniform vec3 uCol; uniform float uK; varying float vSeed; varying float vFade;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p);
  // a painted dab: a soft core and a slightly squashed edge
  float a = smoothstep(0.5, 0.18, d + sin(atan(p.y, p.x) * 3.0 + vSeed * 6.0) * 0.04);
  if (a < 0.02) discard;
  gl_FragColor = vec4(uCol * (0.85 + 0.3 * fract(vSeed * 7.3)), a * uK * vFade * (0.35 + 0.4 * fract(vSeed * 3.1)));
}`;
const BUB_FS = /* glsl */ `
uniform vec3 uCol; uniform float uK; varying float vSeed; varying float vFade;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p);
  float ring = smoothstep(0.5, 0.42, d) * smoothstep(0.3, 0.4, d);
  float glint = smoothstep(0.12, 0.0, length(p - vec2(-0.15, -0.15)));
  float a = max(ring * 0.8, glint) + smoothstep(0.45, 0.0, d) * 0.12;
  if (a < 0.03) discard;
  gl_FragColor = vec4(mix(uCol, vec3(1.0), glint), a * uK * vFade);
}`;
const SHAFT_FS = /* glsl */ `
uniform vec3 uCol; uniform float uK; uniform float uT; varying vec2 vUv;
void main() {
  float edge = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.65, vUv.x);
  float fall = smoothstep(0.0, 0.9, vUv.y);
  float streak = 0.7 + 0.3 * sin(vUv.x * 23.0 + uT * 0.6) * sin(vUv.x * 7.0 - uT * 0.3);
  gl_FragColor = vec4(uCol * edge * fall * streak * uK * 0.22, 1.0);
}`;
const SHAFT_VS = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

interface Gull { g: THREE.Group; wl: THREE.Object3D; wr: THREE.Object3D; x: number; y: number; z: number; v: number; ph: number }

function gullModel(): { g: THREE.Group; wl: THREE.Object3D; wr: THREE.Object3D } {
  const g = new THREE.Group();
  const white = new THREE.MeshBasicMaterial({ color: new THREE.Color('#f4f0e6') });
  const grey = new THREE.MeshBasicMaterial({ color: new THREE.Color('#9aa4b0') });
  const ink = new THREE.MeshBasicMaterial({ color: new THREE.Color('#1c1a26') });
  const beak = new THREE.MeshBasicMaterial({ color: new THREE.Color('#f0a028') });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), white);
  body.scale.set(2.1, 0.8, 0.85);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), white);
  head.position.set(0.3, 0.06, 0);
  const b = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 5), beak);
  b.rotation.z = -Math.PI / 2; b.position.set(0.44, 0.04, 0);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 4), grey);
  tail.rotation.z = Math.PI / 2; tail.position.set(-0.38, 0, 0); tail.scale.set(1, 1, 0.3);
  g.add(body, head, b, tail);
  const wing = (side: number) => {
    const piv = new THREE.Group();
    const geo = new THREE.BufferGeometry();
    // a swept wing: inner panel white, the tip grey
    const v = new Float32Array([0, 0, 0, -0.1, 0, side * 0.55, 0.12, 0, 0, -0.1, 0, side * 0.55, -0.34, 0, side * 0.95, 0.04, 0, side * 0.5]);
    geo.setAttribute('position', new THREE.BufferAttribute(v, 3));
    const inner = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color('#e8e6e0'), side: THREE.DoubleSide }));
    const tipG = new THREE.BufferGeometry();
    tipG.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.1, 0.002, side * 0.55, -0.34, 0.002, side * 0.95, 0.04, 0.002, side * 0.5]), 3));
    const tip = new THREE.Mesh(tipG, new THREE.MeshBasicMaterial({ color: new THREE.Color('#2a2830'), side: THREE.DoubleSide }));
    piv.add(inner, tip);
    g.add(piv);
    return piv;
  };
  const wl = wing(1), wr = wing(-1);
  // ink: a dark, slightly bigger body behind
  const o = new THREE.Mesh(new THREE.SphereGeometry(0.175, 8, 6), ink);
  o.scale.copy(body.scale); o.material.side = THREE.BackSide;
  g.add(o);
  return { g, wl, wr };
}

export class CineVfx {
  group = new THREE.Group();
  k = 0;
  private target = 0;
  private motes: THREE.Points; private mv: Float32Array;
  private bubbles: THREE.Points | null = null; private bv: Float32Array | null = null;
  private shafts: THREE.Mesh[] = [];
  private gulls: Gull[] = [];
  private t = 0;
  private cryT = 0.8;
  private mats: THREE.ShaderMaterial[] = [];
  constructor(public mode: VfxMode, tint = '#bfe8e0') {
    const N = mode === 'beach' ? 70 : 150;
    const pos = new Float32Array(N * 3), size = new Float32Array(N), seed = new Float32Array(N);
    this.mv = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 18; pos[i * 3 + 1] = (Math.random() - 0.5) * 10; pos[i * 3 + 2] = -3 - Math.random() * 20;
      size[i] = (mode === 'beach' ? 1.2 : 1.6) + Math.random() * 2.6; seed[i] = Math.random();
      this.mv[i * 3] = 0.2 + Math.random() * 0.3; this.mv[i * 3 + 1] = (Math.random() - 0.6) * 0.15; this.mv[i * 3 + 2] = 0;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const moteCol = mode === 'beach' ? '#f6e2b0' : mode === 'dark' ? '#7ae8f0' : mode === 'ice' ? '#f0f8ff' : '#d8f0e0';
    const mm = this.pts(MOTE_FS, moteCol, mode === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending);
    this.motes = new THREE.Points(g, mm);
    this.motes.frustumCulled = false;
    this.group.add(this.motes);
    if (mode !== 'beach') {
      const M = 46;
      const bp = new Float32Array(M * 3), bs = new Float32Array(M), bd = new Float32Array(M);
      this.bv = new Float32Array(M);
      for (let i = 0; i < M; i++) { bp[i * 3] = (Math.random() - 0.5) * 16; bp[i * 3 + 1] = -6 + Math.random() * 12; bp[i * 3 + 2] = -3 - Math.random() * 14; bs[i] = 1.5 + Math.random() * 3.5; bd[i] = Math.random(); this.bv[i] = 0.6 + Math.random() * 1.2; }
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.BufferAttribute(bp, 3));
      bg.setAttribute('aSize', new THREE.BufferAttribute(bs, 1));
      bg.setAttribute('aSeed', new THREE.BufferAttribute(bd, 1));
      this.bubbles = new THREE.Points(bg, this.pts(BUB_FS, mode === 'dark' ? '#9ff4ff' : '#dff8ff', THREE.NormalBlending));
      this.bubbles.frustumCulled = false;
      this.group.add(this.bubbles);
    }
    if (mode !== 'dark') {
      for (let i = 0; i < 4; i++) {
        const m = new THREE.ShaderMaterial({ vertexShader: SHAFT_VS, fragmentShader: SHAFT_FS, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { uCol: { value: rawCol(mode === 'beach' ? '#fff0c0' : tint) }, uK: { value: 0 }, uT: { value: i * 3 } } });
        this.mats.push(m);
        const s = new THREE.Mesh(new THREE.PlaneGeometry(2.2 + i * 0.7, 20), m);
        s.position.set(-6 + i * 4.2 + Math.random(), 3, -18 - i * 1.5);
        s.rotation.z = 0.32;
        s.renderOrder = -10;
        this.shafts.push(s); this.group.add(s);
      }
    }
    if (mode === 'beach') {
      for (let i = 0; i < 4; i++) {
        const m = gullModel();
        const gl: Gull = { ...m, x: -9 - i * 3.5, y: 1.6 + Math.random() * 2.2, z: -9 - Math.random() * 7, v: 2.2 + Math.random() * 1.2, ph: Math.random() * 6 };
        m.g.scale.setScalar(0.9 + Math.random() * 0.5);
        this.gulls.push(gl); this.group.add(m.g);
      }
    }
  }
  private pts(fs: string, col: string, blending: THREE.Blending) {
    const m = new THREE.ShaderMaterial({ vertexShader: PTS_VS, fragmentShader: fs, transparent: true, depthWrite: false, depthTest: false, blending, uniforms: { uCol: { value: rawCol(col) }, uK: { value: 0 }, uScale: { value: 300 } } });
    this.mats.push(m);
    return m;
  }
  show(on: boolean) { this.target = on ? 1 : 0; }
  /** the viewport height in px (point sizes) */
  update(dt: number, viewH: number) {
    this.t += dt;
    this.k += (this.target - this.k) * (1 - Math.exp(-dt * 3));
    for (const m of this.mats) { if (m.uniforms.uK) m.uniforms.uK.value = this.k; if (m.uniforms.uScale) m.uniforms.uScale.value = viewH * 0.9; if (m.uniforms.uT) m.uniforms.uT.value += dt; }
    const pa = this.motes.geometry.getAttribute('position') as THREE.BufferAttribute, p = pa.array as Float32Array;
    const gust = this.mode === 'beach' ? 2.2 : 1;
    for (let i = 0; i < p.length / 3; i++) {
      p[i * 3] += (this.mv[i * 3] * gust + Math.sin(this.t * 0.7 + i) * 0.08) * dt;
      p[i * 3 + 1] += (this.mv[i * 3 + 1] + Math.cos(this.t * 0.9 + i * 1.3) * 0.06) * dt;
      if (p[i * 3] > 9) p[i * 3] -= 18;
    }
    pa.needsUpdate = true;
    if (this.bubbles && this.bv) {
      const ba = this.bubbles.geometry.getAttribute('position') as THREE.BufferAttribute, b = ba.array as Float32Array;
      for (let i = 0; i < this.bv.length; i++) {
        b[i * 3 + 1] += this.bv[i] * dt;
        b[i * 3] += Math.sin(this.t * 3 + i * 2.1) * 0.25 * dt;
        if (b[i * 3 + 1] > 6) { b[i * 3 + 1] = -6; b[i * 3] = (Math.random() - 0.5) * 16; }
      }
      ba.needsUpdate = true;
    }
    this.shafts.forEach((s, i) => { s.rotation.z = 0.32 + Math.sin(this.t * 0.35 + i * 1.7) * 0.05; });
    for (const g of this.gulls) {
      g.x += g.v * dt; g.ph += dt * 7;
      const flap = Math.sin(g.ph) * 0.6;
      g.wl.rotation.x = flap; g.wr.rotation.x = -flap;
      g.g.position.set(g.x, g.y + Math.sin(g.ph * 0.3) * 0.25, g.z);
      g.g.rotation.set(0.2, -0.35, Math.sin(g.ph * 0.25) * 0.1);
      g.g.visible = this.k > 0.05;
      if (g.x > 12) { g.x = -12; g.y = 1.4 + Math.random() * 2.4; }
    }
    if (this.gulls.length && this.k > 0.5) { this.cryT -= dt; if (this.cryT <= 0) { this.cryT = 1.4 + Math.random() * 1.8; audio.play(`gull${1 + Math.floor(Math.random() * 3)}`, { vol: 0.25, rate: 0.9 + Math.random() * 0.2, dry: true }); } }
    this.group.visible = this.k > 0.01;
  }
  dispose() {
    this.group.removeFromParent();
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); const mt = m.material as THREE.Material | THREE.Material[] | undefined; if (mt) (Array.isArray(mt) ? mt : [mt]).forEach((x) => x.dispose()); });
  }
}
