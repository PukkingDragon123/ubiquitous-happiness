// THE ICON FORGE (v8g I10): real 3D models turned into crisp, hand-painted-looking pixel icons.
//
//   forgeItemIcon('cutlass', 32)          the item's icon, 32 px per grid cell (rot 0..3 turns it in its footprint,
//                                         re-lit, so a turned item keeps its top-left light)
//   forgeObject(obj, 84, 56, { mode })    any object (codex creatures: mode 'beauty')
//
// Why render and then paint (instead of downscaling a photo): a downscaled render averages colours into mud and
// speckle. The forge renders the model at 4-6x into small G-buffers and REBUILDS every pixel the way a pixel artist
// would, from data instead of averages:
//   1. ALBEDO   each part's painted page (no light), so we know WHICH palette tone the artist painted there. Every
//               sample snaps onto the hand-tuned, hue-shifted ramps the model pages were painted with (models/paint.ts
//               PAL + every pixtex ramp), and the pixel takes the MODE of its samples, never a mean;
//   2. LIGHT    a key light from the top left in view space: half-lambert cut into 4 bands (core shadow, shadow,
//               base, lit) that step the pixel along its own ramp (cool shadows, warm lights, never grey), a hard
//               specular band (glints on polished stuff only), emissive parts never shade below their base;
//   3. ID+DEPTH which part a pixel belongs to and how near it is: 1 px dark part lines where a nearer part overlaps
//               a farther one (only where the parts differ), thin rods / lines kept continuous by a bridge pass;
//   4. GLASS    see-through parts are a pass of their own: what is behind reads one tone lighter, the rim and
//               glints of the glass on top;
//   then the finish every icon shares: orphan pixels folded into their neighbours (clean clusters, no noise, no
//   dither), a lit rim on the top-left edge, a 1 px SELECTIVE outline outside the silhouette (a dark warm plum on
//   the shadow side, the part's own dark tone where the light hits) and a small flat contact shadow under it.
// Cached by the callers (src/backpack/icons.ts); poses and hand fixes per item live in ./iconPoses.ts.
import * as THREE from 'three';
import { hex, type RGB } from '../gfx/px';
import { PAL } from './models/paint';
import { rampRegistry, ramp as pxRamp } from '../ui/obj/pixtex';
import { studioRenderer } from '../ui/obj/studio';
import { RETRO } from '../gfx/retro';
import { UW } from '../gfx/shaders/underwater';

export interface IconPose {
  /** turn about the vertical axis (radians; negative shows the right side) */
  yaw?: number;
  /** tilt the top toward the camera (radians) */
  pitch?: number;
  /** spin in the picture plane after the tilt (radians; diagonal swords) */
  roll?: number;
  /** spin in the model's own plane before the tilt (radians) */
  spin?: number;
  /** extra zoom (1 = fill the box) */
  zoom?: number;
  /** nudge in output px */
  dx?: number; dy?: number;
  /** brighten (+) or darken (-) the light bands a little (-1..1) */
  lift?: number;
  /** no contact shadow (hanging / floating things) */
  noShadow?: boolean;
  /** part lines: depth jump (0..1 of the item's depth) that draws a line; 0 = none (default 0.14) */
  lines?: number;
  /** extra glint pixels after the finish: [x, y] in 0..1 of the icon box */
  glints?: [number, number][];
}
export interface ForgeOpts {
  pose?: IconPose;
  /** 'gbuffer' (painted pages + palette snap, the items) or 'beauty' (a lit render quantised onto adaptive ramps) */
  mode?: 'gbuffer' | 'beauty';
  /** draw the contact shadow (default true) */
  shadow?: boolean;
  /** supersampling (default by size) */
  ss?: number;
  /** 'pixels': frame what actually renders (a quick alpha pass), not the vertex bounds (creatures whose meshes
   *  carry hidden or cut-away vertices) */
  fit?: 'bounds' | 'pixels';
}

// ------------------------------------------------------------------ colour science (OKLab)
type Lab = [number, number, number];
const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
function oklab(c: RGB): Lab {
  const r = lin(c[0]), g = lin(c[1]), b = lin(c[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const dLab = (a: Lab, b: Lab) => { const dl = a[0] - b[0], da = a[1] - b[1], db = a[2] - b[2]; return dl * dl + (da * da + db * db) * 1.6; };
const mixC = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const toHex = (c: RGB) => '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

/** the BODY of each forged icon (its filled pixels: no outline, no shadow) as a white mask, for glints / flashes */
export const ICON_BODY = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

/** the outline ink: a dark warm plum (never black) the shadow-side outline leans toward */
const INK: RGB = hex('#25141f');
/** the contact shadow: a flat cool plum, two alphas */
const SHADOW: RGB = hex('#1a0e22');

// ------------------------------------------------------------------ the ramp registry (what the pages were painted with)
interface RampRec { c: RGB[]; lab: Lab[]; half?: Lab[] }
let RAMPS: RampRec[] = [];
let rampSig = -1;
const snapCache = new Map<number, number>();
function refreshRamps() {
  const extra = rampRegistry();
  const sig = extra.length;
  if (sig === rampSig) return;
  rampSig = sig;
  const seen = new Set<string>();
  RAMPS = [];
  for (const p of [...Object.values(PAL), ...extra]) {
    const k = p.join();
    if (seen.has(k) || p.length < 6) continue;
    seen.add(k);
    const c = p.slice(0, 6).map((s) => hex(s));
    // the half steps too: the pages are painted with tc(p, 3.5) mixes, which must snap back to THEIR ramp
    RAMPS.push({ c, lab: c.map(oklab), half: c.slice(0, 5).map((v, i) => oklab(mixC(v, c[i + 1], 0.5))) });
  }
  snapCache.clear();
}
/** the nearest painted tone: ramp index * 16 + tone * 2 (odd = a half step between two tones) */
function snap(r: number, g: number, b: number, ramps: RampRec[] = RAMPS, cache: Map<number, number> | null = snapCache): number {
  const key = (r << 16) | (g << 8) | b;
  const hit = cache?.get(key);
  if (hit !== undefined) return hit;
  const L = oklab([r, g, b]);
  let best = 1e9, bi = 0;
  for (let i = 0; i < ramps.length; i++) {
    const { lab, half } = ramps[i];
    for (let t = 0; t < 6; t++) { const d = dLab(L, lab[t]); if (d < best) { best = d; bi = i * 16 + t * 2; } }
    if (half) for (let t = 0; t < 5; t++) { const d = dLab(L, half[t]); if (d < best) { best = d; bi = i * 16 + t * 2 + 1; } }
  }
  cache?.set(key, bi);
  return bi;
}

// ------------------------------------------------------------------ the G-buffer shaders
const VS = /* glsl */ `
varying vec3 vN; varying float vZ; varying vec2 vUv;
#ifdef USE_COLOR
varying vec3 vCol;
#endif
void main() {
  vUv = uv;
  #ifdef USE_COLOR
  vCol = color;
  #endif
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vZ = mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const FS_ALBEDO = /* glsl */ `
uniform sampler2D map; uniform float uHasMap; uniform vec3 uColor; uniform float uAlphaTest;
varying vec3 vN; varying float vZ; varying vec2 vUv;
#ifdef USE_COLOR
varying vec3 vCol;
#endif
vec3 enc(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main() {
  vec4 t = uHasMap > 0.5 ? texture2D(map, vUv) : vec4(1.0);
  if (t.a < uAlphaTest) discard;
  vec3 c = t.rgb * uColor;
  #ifdef USE_COLOR
  c *= vCol;
  #endif
  gl_FragColor = vec4(enc(clamp(c, 0.0, 1.0)), 1.0);
}`;
const FS_DATA = /* glsl */ `
uniform sampler2D map; uniform float uHasMap; uniform float uAlphaTest;
uniform vec3 uL; uniform float uZn; uniform float uZf; uniform float uId; uniform float uGlass;
varying vec3 vN; varying float vZ; varying vec2 vUv;
void main() {
  if (uHasMap > 0.5 && uAlphaTest > 0.0 && texture2D(map, vUv).a < uAlphaTest) discard;
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  float lam = dot(n, uL) * 0.5 + 0.5;
  vec3 h = normalize(uL + vec3(0.0, 0.0, 1.0));
  float sp = pow(max(dot(n, h), 0.0), 28.0);
  float z = clamp((vZ - uZf) / max(1e-4, uZn - uZf), 0.0, 1.0);
  gl_FragColor = vec4(lam, sp, uGlass > 0.5 ? 1.0 - abs(n.z) : z, uId / 255.0);
}`;

/** the key light in view space: top left, toward the viewer */
const LIGHT = new THREE.Vector3(-0.52, 0.68, 0.52).normalize();

interface MatInfo { m: THREE.Material; glass: boolean; emit: number; gloss: number; albedo: THREE.ShaderMaterial; data: THREE.ShaderMaterial; glassRamp: number }
const infoCache = new WeakMap<THREE.Material, MatInfo>();
const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false });
function infoOf(m: THREE.Material): MatInfo {
  let i = infoCache.get(m);
  if (i) return i;
  const sm = m as THREE.MeshStandardMaterial;
  const map = sm.map ?? null;
  const col = sm.color ? sm.color.clone() : new THREE.Color(1, 1, 1);
  const glass = !!m.transparent && (m.opacity ?? 1) < 0.95;
  const emit = sm.emissive ? (sm.emissive.r * 0.3 + sm.emissive.g * 0.59 + sm.emissive.b * 0.11) * (sm.emissiveIntensity ?? 1) : 0;
  const rough = sm.roughness ?? 0.8, metal = sm.metalness ?? 0;
  const gloss = Math.max(0, Math.min(1, (0.55 - rough) / 0.4 + metal * 0.35));
  const common = { side: m.side, vertexColors: !!(m as THREE.MeshBasicMaterial).vertexColors };
  const albedo = new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS_ALBEDO, ...common,
    uniforms: { map: { value: map }, uHasMap: { value: map ? 1 : 0 }, uColor: { value: new THREE.Vector3(col.r, col.g, col.b) }, uAlphaTest: { value: m.alphaTest || 0 } },
  });
  const data = new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS_DATA, ...common,
    uniforms: {
      map: { value: map }, uHasMap: { value: map ? 1 : 0 }, uAlphaTest: { value: m.alphaTest || 0 }, uL: { value: LIGHT },
      uZn: { value: 1 }, uZf: { value: 0 }, uId: { value: 0 }, uGlass: { value: glass ? 1 : 0 },
    },
  });
  i = { m, glass, emit, gloss, albedo, data, glassRamp: -1 };
  infoCache.set(m, i);
  return i;
}
/** a glass material's own colour: the commonest texel of its page (or its colour) snapped to a ramp */
function glassRampOf(i: MatInfo): number {
  if (i.glassRamp >= 0) return i.glassRamp;
  const sm = i.m as THREE.MeshStandardMaterial;
  let c: RGB = sm.color ? [sm.color.r * 255, sm.color.g * 255, sm.color.b * 255] : [200, 230, 230];
  const img = sm.map?.image as HTMLCanvasElement | undefined;
  if (img && 'getContext' in img) {
    try {
      const d = img.getContext('2d')!.getImageData(0, 0, img.width, img.height).data;
      const cnt = new Map<number, number>(); let bk = 0, bn = 0;
      for (let k = 0; k < d.length; k += 4) { const key = (d[k] << 16) | (d[k + 1] << 8) | d[k + 2]; const n = (cnt.get(key) ?? 0) + 1; cnt.set(key, n); if (n > bn) { bn = n; bk = key; } }
      c = [(bk >> 16) & 255, (bk >> 8) & 255, bk & 255];
    } catch { /* tainted */ }
  }
  i.glassRamp = snap(Math.round(c[0]), Math.round(c[1]), Math.round(c[2]));
  return i.glassRamp;
}

// ------------------------------------------------------------------ the studio scene (render targets only)
const scene = new THREE.Scene();
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
// beauty mode lights (the codex): a warm key from the top left, a cool fill, a little rim
const bKey = new THREE.DirectionalLight('#fff1dc', 3.2), bFill = new THREE.HemisphereLight('#e8f0ff', '#8a78b8', 1.9), bRim = new THREE.DirectionalLight('#ffd8a8', 1.2);
const bFront = new THREE.DirectionalLight('#e8f0ff', 1.0);
bKey.position.set(-1.2, 1.6, 1.6); bRim.position.set(1.4, 0.6, -1.2); bFront.position.set(0.3, 0.2, 2);

function readTarget(r: THREE.WebGLRenderer, w: number, h: number, srgb = false): { rt: THREE.WebGLRenderTarget; buf: Uint8Array } {
  const rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true, type: THREE.UnsignedByteType });
  if (srgb) rt.texture.colorSpace = THREE.SRGBColorSpace;
  return { rt, buf: new Uint8Array(w * h * 4) };
}

/**
 * forge an object into a W x H pixel icon. The object is posed (spin in its own plane, yaw, pitch, then roll) and
 * framed by an orthographic camera to fill the box (1 px outline margin, 2 px at the bottom for the shadow).
 */
export function forgeObject(obj: THREE.Object3D, W: number, H: number, o: ForgeOpts = {}): HTMLCanvasElement | null {
  const r = studioRenderer();
  if (!r) return null;
  refreshRamps();
  const pose = o.pose ?? {};
  const mode = o.mode ?? 'gbuffer';
  const SS = o.ss ?? (Math.max(W, H) <= 40 ? 6 : Math.max(W, H) <= 96 ? 4 : 3);
  const RW = W * SS, RH = H * SS;
  // ---- pose
  const gR = new THREE.Group(), gP = new THREE.Group(), gY = new THREE.Group(), gS = new THREE.Group();
  gR.add(gP); gP.add(gY); gY.add(gS); gS.add(obj);
  gS.rotation.z = pose.spin ?? 0; gY.rotation.y = pose.yaw ?? -0.4; gP.rotation.x = pose.pitch ?? 0.3; gR.rotation.z = pose.roll ?? 0;
  scene.add(gR);
  gR.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gR, true);
  if (box.isEmpty()) { scene.remove(gR); gS.remove(obj); return null; }
  const size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
  const shadow = o.shadow !== false && !pose.noShadow;
  const padL = 1, padT = 1, padR = 1, padB = shadow ? 2 : 1;
  const iw = W - padL - padR, ih = H - padT - padB;
  const k = Math.min(iw / Math.max(1e-4, size.x), ih / Math.max(1e-4, size.y)) * (pose.zoom ?? 1);
  const cxp = padL + iw / 2 + (pose.dx ?? 0), cyp = padT + ih / 2 + (pose.dy ?? 0);
  cam.left = ctr.x - cxp / k; cam.right = cam.left + W / k;
  cam.top = ctr.y + cyp / k; cam.bottom = cam.top - H / k;
  const dist = size.z + 4;
  cam.position.set(0, 0, box.max.z + 2); cam.near = 0.5; cam.far = dist + 4;
  cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  const zn = -(cam.position.z - box.max.z), zf = -(cam.position.z - box.min.z);

  // ---- renders
  const prevRT = r.getRenderTarget(), prevAuto = r.autoClear;
  const prevClear = r.getClearColor(new THREE.Color()), prevAlpha = r.getClearAlpha();
  r.setClearColor(0x000000, 0);
  r.autoClear = true;
  const meshes: THREE.Mesh[] = [];
  gR.traverse((c) => { const me = c as THREE.Mesh; if (me.isMesh && me.visible && !Array.isArray(me.material)) meshes.push(me); });
  const saved = meshes.map((me) => ({ me, m: me.material as THREE.Material, vis: me.visible, ro: me.renderOrder }));
  const infos: MatInfo[] = [];
  const idOf = new Map<THREE.Material, number>();
  for (const s of saved) { if (!idOf.has(s.m)) { idOf.set(s.m, infos.length + 1); infos.push(infoOf(s.m)); } }
  let out: HTMLCanvasElement;
  try {
    if (o.fit === 'pixels') {
      // render the silhouette once, small, and reframe the camera on the pixels that came out
      const PW = Math.min(256, RW), PH = Math.max(1, Math.round((PW * RH) / RW));
      const P = readTarget(r, PW, PH);
      r.setRenderTarget(P.rt); r.render(scene, cam); r.readRenderTargetPixels(P.rt, 0, 0, PW, PH, P.buf); P.rt.dispose();
      let x0 = PW, x1 = -1, y0 = PH, y1 = -1;
      for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) if (P.buf[(y * PW + x) * 4 + 3] > 96) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 >= 0) {
        const vw = cam.right - cam.left, vh = cam.top - cam.bottom;
        const wx0 = cam.left + (x0 / PW) * vw, wx1 = cam.left + ((x1 + 1) / PW) * vw;
        const wy0 = cam.bottom + (y0 / PH) * vh, wy1 = cam.bottom + ((y1 + 1) / PH) * vh;
        const k2 = Math.min(iw / Math.max(1e-4, wx1 - wx0), ih / Math.max(1e-4, wy1 - wy0)) * (pose.zoom ?? 1);
        cam.left = (wx0 + wx1) / 2 - cxp / k2; cam.right = cam.left + W / k2;
        cam.top = (wy0 + wy1) / 2 + cyp / k2; cam.bottom = cam.top - H / k2;
        cam.updateProjectionMatrix();
      }
    }
    if (mode === 'beauty') {
      // the world's shading switches off for the portrait: the 2-band cel (its flat black shadow side would swallow
      // the belly), the PS1 vertex snap (on the game's grid, not ours), caustics and the play-plane edge light; the
      // forge does its own banding, rim and outline
      const sv = [RETRO.uCel.value, RETRO.uSnap.value, UW.uCaustic.value, UW.uRimG.value];
      RETRO.uCel.value = 0; RETRO.uSnap.value = 0; UW.uCaustic.value = 0; UW.uRimG.value = 0;
      scene.add(bKey, bFill, bRim, bFront);
      // no MSAA here, so alpha-to-coverage would write its soft alpha instead of cutting: plain alpha test
      const a2c = saved.filter((s) => s.m.alphaToCoverage);
      for (const s of a2c) { s.m.alphaToCoverage = false; s.m.alphaTest = Math.max(s.m.alphaTest, 0.5); s.m.needsUpdate = true; }
      const A = readTarget(r, RW, RH, true);
      try { r.setRenderTarget(A.rt); r.render(scene, cam); r.readRenderTargetPixels(A.rt, 0, 0, RW, RH, A.buf); } finally {
        A.rt.dispose();
        scene.remove(bKey, bFill, bRim, bFront);
        [RETRO.uCel.value, RETRO.uSnap.value, UW.uCaustic.value, UW.uRimG.value] = sv;
        for (const s of a2c) { s.m.alphaToCoverage = true; s.m.needsUpdate = true; }
      }
      out = finishBeauty(A.buf, W, H, SS, shadow, pose);
    } else {
      const hasGlass = infos.some((i) => i.glass);
      // albedo + data of the opaque parts
      const A = readTarget(r, RW, RH, false), D = readTarget(r, RW, RH, false);
      for (const s of saved) { const i = infoOf(s.m); s.me.visible = !i.glass; s.me.material = i.albedo; }
      r.setRenderTarget(A.rt); r.render(scene, cam); r.readRenderTargetPixels(A.rt, 0, 0, RW, RH, A.buf);
      for (const s of saved) {
        const i = infoOf(s.m); const u = i.data.uniforms;
        u.uZn.value = zn; u.uZf.value = zf; u.uId.value = idOf.get(s.m)!;
        s.me.material = i.data;
      }
      r.setRenderTarget(D.rt); r.render(scene, cam); r.readRenderTargetPixels(D.rt, 0, 0, RW, RH, D.buf);
      // the glass over them (depth-tested against the opaque parts)
      let G: Uint8Array | null = null;
      if (hasGlass) {
        for (const s of saved) { const i = infoOf(s.m); s.me.visible = true; s.me.material = i.glass ? i.data : depthOnly; s.me.renderOrder = i.glass ? 1 : 0; }
        r.setRenderTarget(D.rt); r.render(scene, cam);
        G = new Uint8Array(RW * RH * 4); r.readRenderTargetPixels(D.rt, 0, 0, RW, RH, G);
      }
      A.rt.dispose(); D.rt.dispose();
      out = finishGBuffer(A.buf, D.buf, G, infos, W, H, SS, shadow, pose);
    }
  } finally {
    for (const s of saved) { s.me.material = s.m; s.me.visible = s.vis; s.me.renderOrder = s.ro; }
    r.setRenderTarget(prevRT); r.autoClear = prevAuto; r.setClearColor(prevClear, prevAlpha);
    scene.remove(gR); gS.remove(obj);
  }
  return out;
}

// ------------------------------------------------------------------ the pixel finish
interface Grid {
  W: number; H: number;
  /** 0 empty, 1 filled */
  fill: Uint8Array;
  /** ramp index per pixel (into ramps) */
  ri: Int16Array;
  tone: Int8Array;
  lam: Float32Array; z: Float32Array; cov: Float32Array;
  /** keep this pixel's tone (glints, emissive) */
  keep: Uint8Array;
  /** part id */
  id: Uint8Array;
  ramps: RampRec[];
}

function bandShift(lam: number, lift: number): number {
  const L = lam + lift * 0.08;
  return L > 0.865 ? 1 : L > 0.6 ? 0 : L > 0.37 ? -1 : -2;
}

function finishGBuffer(A: Uint8Array, D: Uint8Array, G: Uint8Array | null, infos: MatInfo[], W: number, H: number, SS: number, shadow: boolean, pose: IconPose): HTMLCanvasElement {
  const N = W * H, RW = W * SS;
  const g: Grid = { W, H, fill: new Uint8Array(N), ri: new Int16Array(N).fill(-1), tone: new Int8Array(N), lam: new Float32Array(N), z: new Float32Array(N), cov: new Float32Array(N), keep: new Uint8Array(N), id: new Uint8Array(N), ramps: RAMPS };
  const lift = pose.lift ?? 0;
  const ids: number[] = [], keys: number[] = [];
  const cnt = new Map<number, number>();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x;
    // samples of this block (render targets are bottom-up)
    ids.length = 0;
    const idc = new Map<number, number>();
    let covered = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const ry = (H * SS - 1) - (y * SS + sy), q = (ry * RW + x * SS + sx) * 4;
      const id = D[q + 3];
      if (!id) continue;
      covered++;
      idc.set(id, (idc.get(id) ?? 0) + 1);
    }
    // glass coverage on top
    let gcov = 0, gid = 0, glam = 0, gsp = 0, gfr = 0;
    if (G) {
      const gc = new Map<number, number>();
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const ry = (H * SS - 1) - (y * SS + sy), q = (ry * RW + x * SS + sx) * 4;
        const id = G[q + 3];
        if (!id || !infos[id - 1]?.glass) continue;
        gcov++; gc.set(id, (gc.get(id) ?? 0) + 1); glam += G[q] / 255; gsp = Math.max(gsp, G[q + 1] / 255); gfr += G[q + 2] / 255;
      }
      if (gcov) { let bn = 0; for (const [k2, n] of gc) if (n > bn) { bn = n; gid = k2; } glam /= gcov; gfr /= gcov; }
    }
    const S2 = SS * SS;
    g.cov[p] = Math.max(covered, gcov) / S2;
    if (!covered && !gcov) continue;
    if (covered) {
      // the dominant part: most samples; a tie goes to the nearer
      let bid = 0, bn = -1, bz = -1;
      for (const [id, n] of idc) {
        if (n < bn) continue;
        let zmax = 0;
        if (n === bn) { for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) { const ry = (H * SS - 1) - (y * SS + sy), q = (ry * RW + x * SS + sx) * 4; if (D[q + 3] === id) zmax = Math.max(zmax, D[q + 2]); } if (zmax <= bz) continue; }
        bid = id; bn = n; bz = zmax;
      }
      // its painted tone: the mode of the snapped samples; light: the mean; depth: the nearest
      cnt.clear(); keys.length = 0;
      let lam = 0, sp = 0, z = 0, n = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const ry = (H * SS - 1) - (y * SS + sy), q = (ry * RW + x * SS + sx) * 4;
        if (D[q + 3] !== bid) continue;
        const key = snap(A[q], A[q + 1], A[q + 2]);
        cnt.set(key, (cnt.get(key) ?? 0) + 1);
        lam += D[q] / 255; sp += D[q + 1] / 255; z = Math.max(z, D[q + 2] / 255); n++;
      }
      let best = 0, bk = 0;
      for (const [key, c] of cnt) if (c > best || (c === best && (key & 15) > (bk & 15))) { best = c; bk = key; }
      lam /= n; sp /= n;
      const info = infos[bid - 1];
      const base2 = bk & 15;
      let s = bandShift(lam, lift);
      let keep = 0;
      if (info.emit > 0.12) { s = Math.max(s, 0) + (info.emit > 0.45 ? 1 : 0); keep = 1; }
      if (sp * info.gloss > 0.42) { s = Math.max(s, 2); keep = 1; }
      g.ri[p] = bk >> 4;
      // a half-step tone resolves up where the light is strong, down elsewhere
      const t = (base2 + s * 2 + (base2 & 1 && lam > 0.72 ? 1 : 0)) >> 1;
      g.tone[p] = Math.max(base2 === 0 ? 0 : 1, Math.min(5, t));
      g.lam[p] = lam; g.z[p] = z; g.id[p] = bid; g.keep[p] = keep;
      g.fill[p] = covered / S2 >= 0.42 ? 1 : 0;
    }
    // glass in front: what is behind is seen one tone lighter; the glass's own rim and glints on top
    if (gcov / S2 >= 0.4 && gid) {
      const gi = infos[gid - 1], gr = glassRampOf(gi);
      if (g.ri[p] >= 0 && covered / S2 >= 0.3) {
        g.tone[p] = Math.min(5, g.tone[p] + 1);
        if (gfr > 0.55) { g.ri[p] = gr >> 4; g.tone[p] = 2; }
      } else {
        g.ri[p] = gr >> 4; g.tone[p] = Math.max(2, Math.min(4, ((gr & 15) >> 1) - 1 + bandShift(glam, lift)));
        if (gfr > 0.62) g.tone[p] = 2;
        g.lam[p] = glam; g.id[p] = gid;
      }
      if (gsp > 0.55) { g.tone[p] = 5; g.keep[p] = 1; }
      g.fill[p] = 1;
    }
  }
  bridgeThin(g);
  cleanOrphans(g);
  partLines(g, pose.lines ?? 0.14);
  return paint(g, shadow, pose);
}

/** keep thin rods and lines continuous: weak pixels that bridge two filled ones (or extend a line end) fill in */
function bridgeThin(g: Grid) {
  const { W, H, fill, cov, ri } = g;
  const F = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && fill[y * W + x] === 1;
  const add: number[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x;
    if (fill[p] || cov[p] < 0.12 || ri[p] < 0) continue;
    const pairs = (F(x - 1, y) && F(x + 1, y)) || (F(x, y - 1) && F(x, y + 1)) || (F(x - 1, y - 1) && F(x + 1, y + 1)) || (F(x + 1, y - 1) && F(x - 1, y + 1))
      || (F(x - 1, y) && F(x + 1, y + 1)) || (F(x - 1, y) && F(x + 1, y - 1)) || (F(x, y - 1) && F(x + 1, y + 1)) || (F(x, y - 1) && F(x - 1, y + 1));
    let nb = 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if (F(x + dx, y + dy)) nb++;
    if (pairs || (nb >= 1 && nb <= 2 && cov[p] >= 0.24)) add.push(p);
  }
  for (const p of add) fill[p] = 1;
  // drop lone specks (one filled pixel with no filled 8-neighbour) that are only partly covered
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x; if (!fill[p] || cov[p] > 0.7) continue;
    let nb = 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if (F(x + dx, y + dy)) nb++;
    if (!nb) fill[p] = 0;
  }
}

/** a pixel whose tone none of its same-ramp neighbours share (and they agree) folds into them: clean clusters */
function cleanOrphans(g: Grid) {
  const { W, H, fill, ri, tone, keep } = g;
  for (let pass = 0; pass < 2; pass++) {
    const nt = new Int8Array(tone);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x;
      if (!fill[p] || keep[p]) continue;
      const t = tone[p];
      const c = new Map<number, number>(); let same = 0, n = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const q = yy * W + xx; if (!fill[q] || ri[q] !== ri[p]) continue;
        n++; if (tone[q] === t) same++; else c.set(tone[q], (c.get(tone[q]) ?? 0) + 1);
      }
      if (n >= 3 && same === 0) {
        let bt = t, bn = 0; for (const [tt, k] of c) if (k > bn) { bn = k; bt = tt; }
        if (Math.abs(bt - t) <= 1 || bn >= 3) nt[p] = bt;
      }
    }
    g.tone = nt;
  }
}

/** 1 px part lines: a pixel of a farther part next to a nearer, different part darkens */
function partLines(g: Grid, thr: number) {
  if (thr <= 0) return;
  const { W, H, fill, z, id, ri, keep } = g;
  const mark: number[] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x;
    if (!fill[p] || keep[p]) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const q = yy * W + xx; if (!fill[q]) continue;
      const dz = z[q] - z[p];
      if (dz > thr && (id[q] !== id[p] || ri[q] !== ri[p] || dz > thr * 2.2)) { mark.push(p); break; }
    }
  }
  for (const p of mark) g.tone[p] = Math.max(0, Math.min(g.tone[p] - 2, 1));
}

/** rim, outline, contact shadow, glints -> a canvas */
function paint(g: Grid, shadow: boolean, pose: IconPose): HTMLCanvasElement {
  const { W, H, fill, ri, lam, ramps } = g;
  const tone = g.tone;
  const F = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && fill[y * W + x] === 1;
  // the lit rim: the top / left edge of the silhouette catches the key light
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x;
    if (!fill[p] || g.keep[p]) continue;
    if ((!F(x, y - 1) || !F(x - 1, y)) && lam[p] > 0.5 && tone[p] >= 2 && tone[p] < 5) tone[p] = Math.min(5, tone[p] + 1);
  }
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(W, H), D = img.data;
  const put = (p: number, c: RGB, a = 255) => { D[p * 4] = c[0]; D[p * 4 + 1] = c[1]; D[p * 4 + 2] = c[2]; D[p * 4 + 3] = a; };
  // the contact shadow first (only on empty pixels): a flat ellipse under the lowest part, nudged away from the light
  if (shadow) {
    let yb = -1;
    for (let y = H - 1; y >= 0 && yb < 0; y--) for (let x = 0; x < W; x++) if (fill[y * W + x]) { yb = y; break; }
    if (yb >= 0) {
      let x0 = W, x1 = -1;
      const band = Math.max(1, Math.round(H * 0.12));
      for (let y = Math.max(0, yb - band); y <= yb; y++) for (let x = 0; x < W; x++) if (fill[y * W + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
      const cx = (x0 + x1) / 2 + 0.5 + 0.5, cy = Math.min(H - 1, yb + 1.5) + 0.5, rx = Math.max(2, (x1 - x0) / 2 + 1), ry = Math.max(1.1, Math.min(1.9, rx * 0.2));
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const u = (x + 0.5 - cx) / rx, v = (y + 0.5 - cy) / ry, d = u * u + v * v;
        if (d <= 1) put(y * W + x, SHADOW, d < 0.4 ? 104 : 60);
      }
    }
  }
  for (let p = 0; p < W * H; p++) if (fill[p]) put(p, ramps[ri[p]].c[tone[p]]);
  // the selective outline, outside the silhouette (4-connected): the part's dark tone where the light hits (top /
  // left side), a deep plum where it doesn't
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x;
    if (fill[p]) continue;
    let src = -1, shadeSide = false;
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const xx = x + dx, yy = y + dy; if (!F(xx, yy)) continue;
      const q = yy * W + xx;
      if (src < 0) src = q;
      if (dx < 0 || dy < 0) { shadeSide = true; src = q; }
    }
    if (src < 0) continue;
    const R = ramps[ri[src]].c;
    put(p, shadeSide ? mixC(R[0], INK, 0.55) : mixC(R[1], INK, 0.42));
  }
  for (const [gx, gy] of pose.glints ?? []) {
    const x = Math.round(gx * (W - 1)), y = Math.round(gy * (H - 1));
    if (F(x, y)) { put(y * W + x, [255, 255, 255]); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (F(x + dx, y + dy)) put((y + dy) * W + x + dx, hex('#fff4c8')); }
  }
  ctx.putImageData(img, 0, 0);
  const mk = document.createElement('canvas'); mk.width = W; mk.height = H;
  const mx = mk.getContext('2d')!, mi = mx.createImageData(W, H);
  for (let p = 0; p < W * H; p++) if (fill[p]) { mi.data[p * 4] = mi.data[p * 4 + 1] = mi.data[p * 4 + 2] = mi.data[p * 4 + 3] = 255; }
  mx.putImageData(mi, 0, 0);
  ICON_BODY.set(cv, mk);
  return cv;
}

// ------------------------------------------------------------------ beauty mode (creatures with custom shaders)
/** quantise a lit render onto adaptive hue-shifted ramps: up to 7 colour families, each its own pixtex ramp */
function finishBeauty(A: Uint8Array, W: number, H: number, SS: number, shadow: boolean, pose: IconPose): HTMLCanvasElement {
  const RW = W * SS, RH = H * SS;
  // the colour families: k-means on the chroma (a, b) and a little lightness of every covered sample
  const pts: Lab[] = [];
  for (let i = 0; i < RW * RH; i += 3) { const q = i * 4; if (A[q + 3] > 128) pts.push(oklab([A[q], A[q + 1], A[q + 2]])); }
  const K = Math.min(7, Math.max(1, Math.round(pts.length / 40)));
  const fam = kmeans(pts, K);
  const ramps: RampRec[] = fam.map((c) => {
    // the family colour, lifted to a mid tone so the ramp has room both ways
    const rgb = labToRGB([Math.min(0.78, Math.max(0.42, c[0])), c[1], c[2]]);
    const p = pxRamp(toHex(rgb)).map((s) => hex(s));
    return { c: p, lab: p.map(oklab) };
  });
  const N = W * H;
  const g: Grid = { W, H, fill: new Uint8Array(N), ri: new Int16Array(N).fill(-1), tone: new Int8Array(N), lam: new Float32Array(N).fill(0.7), z: new Float32Array(N), cov: new Float32Array(N), keep: new Uint8Array(N), id: new Uint8Array(N), ramps };
  const cache = new Map<number, number>();
  const famOf = (L: Lab) => { let b = 0, bd = 1e9; for (let i = 0; i < fam.length; i++) { const d = (L[1] - fam[i][1]) ** 2 + (L[2] - fam[i][2]) ** 2 + ((L[0] - fam[i][0]) ** 2) * 0.25; if (d < bd) { bd = d; b = i; } } return b; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x;
    const fc = new Map<number, { n: number; l: number }>();
    let cov = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const ry = (RH - 1) - (y * SS + sy), q = (ry * RW + x * SS + sx) * 4;
      if (A[q + 3] < 128) continue;
      cov++;
      const key = (A[q] << 16) | (A[q + 1] << 8) | A[q + 2];
      let f = cache.get(key);
      const L = oklab([A[q], A[q + 1], A[q + 2]]);
      if (f === undefined) { f = famOf(L); cache.set(key, f); }
      const e = fc.get(f) ?? { n: 0, l: 0 }; e.n++; e.l += L[0]; fc.set(f, e);
    }
    g.cov[p] = cov / (SS * SS);
    if (!cov) continue;
    let bf = 0, bn = -1; for (const [f, e] of fc) if (e.n > bn) { bn = e.n; bf = f; }
    const Lm = fc.get(bf)!.l / bn;
    // the nearest lightness in the family's ramp (tones 1..5)
    const R = ramps[bf];
    let bt = 3, bd = 1e9; for (let t = 1; t < 6; t++) { const d = Math.abs(R.lab[t][0] - Lm); if (d < bd) { bd = d; bt = t; } }
    g.ri[p] = bf; g.tone[p] = bt; g.id[p] = bf + 1;
    g.fill[p] = cov / (SS * SS) >= 0.42 ? 1 : 0;
  }
  bridgeThin(g);
  cleanOrphans(g);
  return paint(g, shadow, pose);
}

function kmeans(pts: Lab[], K: number): Lab[] {
  if (!pts.length) return [[0.6, 0, 0]];
  const w = (a: Lab, b: Lab) => (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 + ((a[0] - b[0]) ** 2) * 0.25;
  // farthest-point seeds
  const C: Lab[] = [pts[Math.floor(pts.length / 2)].slice() as Lab];
  while (C.length < K) {
    let bi = 0, bd = -1;
    for (let i = 0; i < pts.length; i += 2) { let d = 1e9; for (const c of C) d = Math.min(d, w(pts[i], c)); if (d > bd) { bd = d; bi = i; } }
    if (bd < 0.0008) break;
    C.push(pts[bi].slice() as Lab);
  }
  for (let it = 0; it < 8; it++) {
    const S = C.map(() => [0, 0, 0, 0]);
    for (const p of pts) { let b = 0, bd = 1e9; for (let i = 0; i < C.length; i++) { const d = w(p, C[i]); if (d < bd) { bd = d; b = i; } } S[b][0] += p[0]; S[b][1] += p[1]; S[b][2] += p[2]; S[b][3]++; }
    for (let i = 0; i < C.length; i++) if (S[i][3]) C[i] = [S[i][0] / S[i][3], S[i][1] / S[i][3], S[i][2] / S[i][3]];
  }
  return C;
}
function labToRGB([L, a, b]: Lab): RGB {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, bb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  const e = (v: number) => { v = Math.max(0, Math.min(1, v)); return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055); };
  return [e(r), e(g), e(bb)];
}
