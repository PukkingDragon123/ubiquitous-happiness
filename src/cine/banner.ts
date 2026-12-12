// v8g C10 THE CLOTH BANNER: a hand-painted cloth (src/cine/paint.ts) on a real verlet sheet (src/cine/cloth.ts), its
// top sleeve pinned along a gnarled driftwood pole that hangs on two ropes from above the frame. It drops in on the
// ropes with a bounce, UNROLLS (the rows below a falling roll are wrapped round it until the roll passes them), then
// ripples in the current (or the sea breeze) and swings. Then it leaves: 'fly' (the pins let go left to right and a
// gust carries the cloth away, tumbling), 'up' (the ropes reel the whole thing up out of frame), or 'down' (it is
// yanked down out of the bottom of the frame: the boss intro's hand-off to the boss bar).
// Lit by a stepped cel shader in view space (a warm key, a cool shadow, a dark ink line at the light's terminator and
// on the silhouettes of the folds), the pole and ropes with an inverted-hull ink line.
//
//   const b = new ClothBanner({ style: 'reef', name, sub, width: 4.8 });  rig.add(b.group)  (camera space)
//   each frame b.update(dt);  b.leave('fly');  b.done -> dispose()
import * as THREE from 'three';
import { Cloth } from './cloth';
import { paintBanner, BANNER_STYLES, type BannerStyleId } from './paint';
import { audio } from '../audio/audio';

const rgb = (hex: string) => { const n = parseInt(hex.slice(1), 16); return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };

const VS = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vCol;
attribute vec3 color;
void main() {
  vUv = uv;
  vCol = color;
  vN = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vV = mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;
const FS = /* glsl */ `
uniform sampler2D map; uniform float uMode; uniform vec3 uKey; uniform vec3 uInk; uniform vec3 uBack; uniform vec3 uTint;
uniform float uOpacity; uniform float uTime;
varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vCol;
void main() {
  vec3 N = normalize(vN);
  bool front = gl_FrontFacing;
  if (!front) N = -N;
  vec3 V = normalize(-vV);
  vec3 col;
  if (uMode < 0.5) {
    vec4 tx = texture2D(map, vUv);
    if (tx.a < 0.5) discard;
    col = tx.rgb;
    // the back: the dye seen through the weave, the print a faint mirrored ghost
    if (!front) col = mix(uBack, texture2D(map, vec2(1.0 - vUv.x, vUv.y)).rgb, 0.18);
  } else if (uMode < 1.5) {
    col = vCol;
  } else {
    // rope: twisted strands
    float s = fract(vUv.y * 46.0 + vUv.x * 2.0);
    col = mix(uTint, uTint * 0.62, smoothstep(0.35, 0.5, s) - smoothstep(0.85, 1.0, s));
  }
  vec3 L = normalize(uKey);
  float ndl = dot(N, L);
  // three cel bands: warm light, a mid tone, a cool shadow
  float b = ndl > 0.42 ? 1.0 : ndl > -0.08 ? 0.82 : 0.63;
  vec3 tint = b > 0.9 ? vec3(1.06, 1.0, 0.92) : b > 0.7 ? vec3(0.97, 0.96, 1.0) : vec3(0.82, 0.86, 1.06);
  col *= b * tint;
  // a thin ink line where the light turns
  float term = 1.0 - smoothstep(0.0, 0.035, abs(ndl + 0.08));
  col = mix(col, col * 0.55, term * 0.55);
  // a stepped sheen on the cloth's crests
  vec3 H = normalize(L + V);
  float sp = pow(max(dot(N, H), 0.0), 28.0);
  col += step(0.55, sp) * 0.07 * (uMode < 0.5 ? 1.0 : 0.6);
  // ink on the silhouettes of the folds (where the cloth turns away)
  float fr = 1.0 - abs(dot(N, V));
  col = mix(col, uInk, smoothstep(0.84, 0.96, fr) * 0.8);
  gl_FragColor = vec4(col, uOpacity);
}`;

function celMaterial(o: { map?: THREE.Texture; mode: 0 | 1 | 2; ink: string; back?: string; tint?: string }) {
  return new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide, transparent: false,
    uniforms: {
      map: { value: o.map ?? null }, uMode: { value: o.mode }, uKey: { value: new THREE.Vector3(-0.45, 0.75, 0.62) },
      uInk: { value: rgb(o.ink) }, uBack: { value: rgb(o.back ?? '#000000') }, uTint: { value: rgb(o.tint ?? '#c8a070') },
      uOpacity: { value: 1 }, uTime: { value: 0 },
    },
  });
}
/** an inverted hull: back faces pushed out along the normals, flat ink */
function hull(mesh: THREE.Mesh, ink: string, w = 0.016): THREE.Mesh {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(ink), side: THREE.BackSide });
  m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normal * ${w.toFixed(4)};`); };
  m.customProgramCacheKey = () => `cineHull${w}`;
  const h = new THREE.Mesh(mesh.geometry, m);
  h.renderOrder = -1;
  return h;
}
function vtxColor(geo: THREE.BufferGeometry, fn: (x: number, y: number, z: number) => THREE.Color) {
  const p = geo.getAttribute('position'), cols = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const c = fn(p.getX(i), p.getY(i), p.getZ(i)); cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
}
const raw = (hex: string) => { const v = rgb(hex); return new THREE.Color(v.x, v.y, v.z); };

/** a gnarled driftwood pole along x (length L), knots and a forked twig, pale grain streaks */
function driftwood(L: number, seed: number): THREE.Group {
  const g = new THREE.Group();
  const geo = new THREE.CylinderGeometry(0.075, 0.062, L, 9, 18, false);
  geo.rotateZ(Math.PI / 2);
  const p = geo.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, y);
    const bump = 1 + Math.sin(x * 7.1 + seed) * 0.12 + Math.sin(a * 3 + x * 2.3) * 0.08 + Math.exp(-((x - L * 0.18) ** 2) * 40) * 0.35 + Math.exp(-((x + L * 0.3) ** 2) * 60) * 0.25;
    const bend = Math.sin((x / L) * Math.PI) * 0.05;
    p.setXYZ(i, x, y * bump + bend, z * bump);
  }
  geo.computeVertexNormals();
  vtxColor(geo, (x, y, z) => {
    const a = Math.atan2(z, y);
    const streak = Math.sin(a * 5 + x * 0.8) * 0.5 + 0.5;
    const c = raw('#8a6a4c').lerp(raw('#c8ab86'), streak * 0.55);
    if (Math.abs(x - L * 0.18) < 0.06 || Math.abs(x + L * 0.3) < 0.05) c.lerp(raw('#4a3424'), 0.6);
    return c;
  });
  const mat = celMaterial({ mode: 1, ink: '#20140c' });
  const pole = new THREE.Mesh(geo, mat);
  g.add(hull(pole, '#1c120a', 0.014), pole);
  // a forked twig off the right end
  const tw = new THREE.CylinderGeometry(0.018, 0.04, 0.5, 6, 1);
  tw.translate(0, 0.25, 0);
  vtxColor(tw, () => raw('#9a7a58'));
  const twig = new THREE.Mesh(tw, mat);
  twig.position.set(L / 2 - 0.05, 0.02, 0); twig.rotation.z = -0.9;
  twig.add(hull(twig, '#1c120a', 0.012));
  g.add(twig);
  return g;
}

export type LeaveKind = 'fly' | 'up' | 'down';

export interface BannerOpts {
  style: BannerStyleId; name: string; sub: string;
  /** cloth width (camera-space metres) */
  width?: number;
  /** under water: buoyant, the slow current; else a breeze */
  water?: boolean;
  /** quick: drop and unroll fast (a short intro) */
  quick?: boolean;
  skulls?: number;
  seed?: number;
}

export class ClothBanner {
  group = new THREE.Group();
  done = false;
  private cloth: Cloth;
  private geo: THREE.PlaneGeometry;
  private mesh: THREE.Mesh;
  private pole: THREE.Group;
  private ropes: THREE.Mesh[] = [];
  private tex: THREE.CanvasTexture;
  private t = 0;
  private unroll = 0;
  private leaving: { kind: LeaveKind; t: number } | null = null;
  private poleP = new THREE.Vector3(0, 3.5, 0);
  private poleV = new THREE.Vector3();
  private poleRot = 0; private poleRotV = 0;
  private w: number; private h: number;
  private water: boolean;
  private quick: boolean;
  private gust = 0;
  private sounds = new Set<string>();
  private wind = new THREE.Vector3();
  constructor(private o: BannerOpts) {
    const W = this.w = o.width ?? 4.8;
    const CW = 1024, CH = 480;
    const H = this.h = W * (CH / CW);
    this.water = o.water ?? true;
    this.quick = !!o.quick;
    const st = BANNER_STYLES[o.style];
    const cv = paintBanner(CW, CH, o.style, o.name, o.sub, o.seed ?? 1, { skulls: o.skulls });
    const tex = this.tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 4; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
    // (if the font wasn't ready, paint again once it is)
    if (typeof document !== 'undefined' && document.fonts && !document.fonts.check("16px 'Alagard'")) {
      document.fonts.load("16px 'Alagard'").then(() => { const c2 = paintBanner(CW, CH, o.style, o.name, o.sub, o.seed ?? 1, { skulls: o.skulls }); cv.getContext('2d')!.clearRect(0, 0, CW, CH); cv.getContext('2d')!.drawImage(c2, 0, 0); tex.needsUpdate = true; }).catch(() => null);
    }
    const nx = 26, ny = 13;
    this.cloth = new Cloth(nx, ny, W, H);
    this.geo = new THREE.PlaneGeometry(W, H, nx - 1, ny - 1);
    this.mesh = new THREE.Mesh(this.geo, celMaterial({ map: tex, mode: 0, ink: st.ink, back: st.back }));
    this.mesh.frustumCulled = false;
    this.pole = driftwood(W + 0.7, (o.seed ?? 1) * 1.7);
    // two ropes up out of the frame, lashed round the pole
    const ropeMat = celMaterial({ mode: 2, ink: '#1a1008', tint: '#c9a46c' });
    for (let i = 0; i < 2; i++) {
      const rg = new THREE.CylinderGeometry(0.022, 0.022, 1, 6, 1);
      rg.translate(0, 0.5, 0);
      const r = new THREE.Mesh(rg, ropeMat);
      const rh = hull(r, '#1a1008', 0.01);
      r.add(rh);
      this.ropes.push(r); this.group.add(r);
      // the lashing: a few turns of rope round the pole
      for (let k = 0; k < 3; k++) {
        const tg = new THREE.TorusGeometry(0.095, 0.022, 5, 10);
        const t = new THREE.Mesh(tg, ropeMat);
        t.rotation.y = Math.PI / 2; t.position.set((i ? 1 : -1) * (W / 2 - 0.12) + (k - 1) * 0.05, 0, 0);
        this.pole.add(t);
      }
    }
    this.group.add(this.pole, this.mesh);
    this.cloth.reset(0, this.poleP.y, 0);
    this.layout(0);
  }

  get height() { return this.h; }
  get leavingNow() { return !!this.leaving; }
  leave(kind: LeaveKind) {
    if (this.leaving) return;
    this.leaving = { kind, t: 0 };
    audio.play(kind === 'fly' ? 'magic_whoosh1' : 'swish_b', { vol: 0.35, rate: kind === 'down' ? 0.8 : 1, dry: true });
    if (kind === 'fly') audio.play('cloth1', { vol: 0.45, rate: 1.2, dry: true });
    else audio.play('rope_twang1', { vol: 0.25, rate: 1.2, dry: true });
  }
  private cue(id: string, fn: () => void) { if (!this.sounds.has(id)) { this.sounds.add(id); fn(); } }

  /** pin the top row to the pole; wrap the not-yet-unrolled rows round the falling roll */
  private layout(_dt: number) {
    const c = this.cloth, nx = c.nx, ny = c.ny;
    const dy = this.h / (ny - 1);
    const cos = Math.cos(this.poleRot), sin = Math.sin(this.poleRot);
    const P = this.poleP;
    const leave = this.leaving;
    const release = leave && leave.kind === 'fly' ? leave.t / 0.4 : -1;
    for (let i = 0; i < nx; i++) {
      const x = c.rest[i * 3];
      const k = c.idx(i, 0);
      // 'fly': the pins let go from the left
      if (release >= 0 && i / (nx - 1) < release) { if (c.pinned(k)) c.free(k); continue; }
      c.setPin(k, P.x + x * cos, P.y - 0.03 + x * sin, P.z);
    }
    // the roll: rows below r are wrapped round a little cylinder that falls as the cloth unrolls
    const r = this.unroll * (ny - 1);
    if (r < ny - 1) {
      const rr = 0.07;
      const rowY = (j: number) => P.y - 0.03 - j * dy;
      for (let j = 1; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const k = c.idx(i, j);
          if (j <= r) { if (c.pinned(k)) c.free(k); continue; }
          const s = (j - r) * dy, th = s / (rr * (1 - Math.min(0.5, s * 0.25)));
          const x = c.rest[i * 3];
          const cy = rowY(r) - rr;
          c.setPin(k, P.x + x * cos, cy + rr * Math.cos(th) + x * sin, P.z + rr * Math.sin(th));
        }
      }
    } else {
      for (let k = c.nx; k < c.n; k++) if (c.pinned(k)) c.free(k);
    }
  }

  update(dt: number) {
    if (this.done) return;
    this.t += dt;
    const q = this.quick ? 1.7 : 1;
    const t = this.t * q;
    // ---- the pole: dropped in on its ropes, a spring with an overshoot, then a slow swing in the current
    const L = this.leaving;
    const target = new THREE.Vector3(Math.sin(this.t * 0.9) * 0.05, Math.sin(this.t * 1.3) * 0.03, 0);
    if (L) {
      L.t += dt;
      if (L.kind === 'up') { this.poleV.y += dt * 38; this.poleV.multiplyScalar(Math.exp(-dt * 0.8)); }
      else if (L.kind === 'down') { this.poleV.y -= dt * 42; this.poleV.x *= Math.exp(-dt * 2); }
      else { this.poleV.y += dt * 14 * Math.min(1, L.t * 2); }
      this.poleP.addScaledVector(this.poleV, dt);
      if (L.kind === 'fly') this.gust = Math.min(1, L.t * 2.4);
      const out = L.kind === 'fly' ? L.t > 1.5 : L.kind === 'up' ? this.poleP.y > 9 : this.poleP.y < -9 - this.h;
      if (out || L.t > 2.2) { this.done = true; this.group.visible = false; return; }
    } else {
      const kk = 70, damp = 9;
      this.poleV.x += ((target.x - this.poleP.x) * kk - this.poleV.x * damp) * dt;
      this.poleV.y += ((target.y - this.poleP.y) * kk - this.poleV.y * damp) * dt;
      this.poleP.addScaledVector(this.poleV, dt);
      this.gust = Math.max(0, this.gust - dt * 0.6);
    }
    // the pole rocks with its swing (and tips as it leaves)
    const rotT = (L && L.kind === 'fly' ? 0.25 : 0) + this.poleV.x * -0.05 + Math.sin(this.t * 1.1) * 0.02;
    this.poleRotV += ((rotT - this.poleRot) * 40 - this.poleRotV * 6) * dt;
    this.poleRot += this.poleRotV * dt;
    // ---- unroll once it has landed on its ropes
    const u0 = 0.22;
    if (t > u0) {
      this.cue('unroll', () => { audio.play('cloth1', { vol: 0.5, dry: true }); audio.play('rope_creak1', { vol: 0.22, rate: 1.1, dry: true }); });
      const k = Math.min(1, (t - u0) / 0.62);
      this.unroll = 1 - (1 - k) ** 2.2;
    }
    if (t > u0 + 0.62) this.cue('snap', () => { this.gust = 0.55; audio.play('rope_twang2', { vol: 0.2, rate: 0.9, dry: true }); });
    this.layout(dt);
    // ---- step the cloth: buoyant in the slow current under water, a breeze on the beach
    const water = this.water, gust = this.gust;
    const leaveFly = L?.kind === 'fly';
    this.cloth.step(dt, {
      gravity: new THREE.Vector3(leaveFly ? 1.5 : 0, leaveFly ? 1.2 : water ? -2.6 : -5.5, 0),
      drag: water ? 2.4 : 0.9,
      lift: water ? 2.2 : 3.2,
      wind: (x, y, _z, tt, out) => {
        const base = water ? 0.9 : 2.2;
        const wave = Math.sin(x * 1.6 - tt * (water ? 2.2 : 4.5) + y * 0.7) * 0.5 + Math.sin(x * 3.1 + tt * 1.7) * 0.25;
        out.set(base * 0.55 + wave * 0.8 + gust * 7 * (leaveFly ? 1.4 : 0.6), wave * 0.25 + gust * (leaveFly ? 3 : 0.4), base * 0.9 + wave * 1.6 + gust * 2.5);
        return out;
      },
    });
    this.cloth.write(this.geo);
    // ---- the pole and the ropes
    this.pole.position.copy(this.poleP);
    this.pole.rotation.z = this.poleRot;
    const top = 7.5;
    this.ropes.forEach((r, i) => {
      const side = i ? 1 : -1;
      const ax = side * (this.w / 2 - 0.12), px = this.poleP.x + ax * Math.cos(this.poleRot), py = this.poleP.y + ax * Math.sin(this.poleRot);
      const anchor = new THREE.Vector3(side * (this.w / 2 - 0.3), top + (L?.kind === 'up' ? this.poleP.y : 0), -0.2);
      const d = anchor.clone().sub(new THREE.Vector3(px, py, this.poleP.z));
      r.position.set(px, py, this.poleP.z);
      r.scale.set(1, d.length(), 1);
      r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      // a 'fly' lets the ropes go slack with the pole: they just follow
      r.visible = !(L?.kind === 'fly' && L.t > 0.5);
    });
    void this.wind;
  }

  dispose() {
    this.group.removeFromParent();
    this.geo.dispose(); this.tex.dispose();
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { if (m.geometry !== this.geo) m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
  }
}
