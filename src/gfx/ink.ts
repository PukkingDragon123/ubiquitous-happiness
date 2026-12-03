// v8e "2D illustration" ink: bold black outlines on everything solid, so the low-poly 3D reads like an inked drawing.
//
// 1. The world (screen space, no extra pass): the underwater / dry-fog pass in post.ts (src/gfx/post.ts) looks at
//    each low-res pixel's neighbourhood in the depth buffer. A pixel whose ring (radius INK.radius internal px, ~2-3)
//    holds a clearly NEARER inked surface is SILHOUETTE ink, and it takes that nearer surface's depth, so the
//    line is fogged like the object it outlines (never like the far water behind it). Inside surfaces, a sharp
//    bend between the left / right (or up / down) one-sided tangents reconstructed from depth is a CREASE line
//    (1 px, a touch lighter). Lines fade to a dark shade of the object's own colour with distance (INK.fade).
//
//    Who gets ink is a MASK in the scene target's alpha (inkPrepare(), run by Post on the scene each frame, cached
//    per material): opaque materials write alpha 1 = inked. Water, sky and domes never write depth or are flagged
//    `material.userData.noInk = true` / `object.userData.noInk = true`; points, lines and sprites are never inked;
//    see-through materials that write depth (glows, bubbles, glass) CLEAR the mask where they draw, and
//    see-through materials that don't (particles, additive fx) leave it untouched. That is done with blend
//    factors on the alpha channel only (CustomBlending mirroring the material's own colour blending), so no
//    shader changes and no extra draw.
//
// 2. Small offscreen / overlay renders that never go through post (the UI stage miniatures in the backpack, the
//    HUD, packing; the studio photos for icons and cards): inkHull(root) adds an inverted hull (back faces pushed
//    out a fixed number of PIXELS along smoothed normals, in clip space, so the line is the same width at any
//    zoom) to every solid mesh. Cheap: the stage holds a handful of models.
//
// Switches: INK.uInk (0 = off; URL ?ink=0), INK.uCrease (crease strength; ?crease=0), INK.uInkCol.
import * as THREE from 'three';

const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();

export const INK = {
  /** master strength of the world ink 0..1 */
  uInk: { value: q.get('ink') === '0' ? 0 : 1 },
  /** crease / inner line strength 0..1 */
  uCrease: { value: q.get('crease') === '0' ? 0 : 0.8 },
  /** the ink: a deep blue-black (pure black reads as a hole on the dark abyss floors) */
  uInkCol: { value: new THREE.Color('#07060c') },
  /** silhouette ring radius in internal pixels (set by Post from the internal height) */
  uInkR: { value: 2 },
  /** the focus distance (m): lines are full weight up to it and thin with distance beyond (1 px far away), so thin
   *  far scenery (twiggy coral, kelp) stays drawn, not filled in. Post sets it from the camera each frame */
  uInkNear: { value: 20 },
  /** distance (m) over which far lines soften to a dark shade of their own colour: start, end */
  uInkFade: { value: new THREE.Vector2(28, 90) },
  /** the UI / studio hull width in device pixels (set by Post from the canvas height) */
  uHullPx: { value: 2.5 },
  uHullRes: { value: new THREE.Vector2(1280, 720) },
};

const _o = new THREE.Vector3(), _d = new THREE.Vector3();
/** the camera's focus distance: where its centre ray meets the play plane (z = 0) or the floor (y = 0), 4..80 m */
export function inkFocus(cam: THREE.Camera): number {
  cam.getWorldPosition(_o); cam.getWorldDirection(_d);
  let t = 1e9;
  if (Math.abs(_d.z) > 1e-3) { const tz = -_o.z / _d.z; if (tz > 0.5) t = Math.min(t, tz); }
  if (Math.abs(_d.y) > 0.2) { const ty = -_o.y / _d.y; if (ty > 0.5) t = Math.min(t, ty); }
  return t > 1e8 ? 20 : Math.max(4, Math.min(80, t));
}

/** ring radius (internal px) for an internal render height: ~2 px at 360-440, 3 px from ~520 up */
export function inkRadius(h: number) { return Math.max(1, Math.min(3, Math.round(h / 190))); }

// ------------------------------------------------------------------ the world mask (scene alpha)
const BLEND: Record<number, [number, number, number, number] | undefined> = {
  // [src, dst] colour factors for each built-in blending (non-premultiplied, premultiplied)
  [THREE.NormalBlending]: [THREE.SrcAlphaFactor, THREE.OneMinusSrcAlphaFactor, THREE.OneFactor, THREE.OneMinusSrcAlphaFactor],
  [THREE.AdditiveBlending]: [THREE.SrcAlphaFactor, THREE.OneFactor, THREE.OneFactor, THREE.OneFactor],
};
interface InkState { sig: number; from: THREE.Blending; src: THREE.BlendingSrcFactor; dst: THREE.BlendingDstFactor; srcA: THREE.BlendingSrcFactor | null; dstA: THREE.BlendingDstFactor | null }

/** which mask mode a material is in: 0 inked (untouched), 1 clears the mask, 2 keeps it */
function modeOf(m: THREE.Material, forceNo: boolean): number {
  if (m.userData.noInk || forceNo) return m.transparent && !m.depthWrite ? 2 : 1;
  if (!m.transparent) return 0;
  return m.depthWrite ? 1 : 2;
}

function apply(m: THREE.Material, mode: number) {
  const ud = m.userData as { ink?: InkState };
  let st = ud.ink;
  const sig = mode * 8 + (m.premultipliedAlpha ? 4 : 0);
  if (st && m.blending === THREE.CustomBlending && st.sig === sig) return;
  // the logical blending (a material code switched back to e.g. Additive since we last looked starts over)
  if (!st || m.blending !== THREE.CustomBlending) {
    st = { sig: -1, from: m.blending, src: m.blendSrc as THREE.BlendingSrcFactor, dst: m.blendDst as THREE.BlendingDstFactor, srcA: m.blendSrcAlpha, dstA: m.blendDstAlpha };
    ud.ink = st;
  }
  if (mode === 0) {
    // back to the material's own blending
    if (m.blending === THREE.CustomBlending && st.from !== THREE.CustomBlending) { m.blending = st.from; m.needsUpdate = true; }
    else if (st.from === THREE.CustomBlending) { m.blendSrc = st.src; m.blendDst = st.dst; m.blendSrcAlpha = st.srcA; m.blendDstAlpha = st.dstA; }
    st.sig = sig;
    return;
  }
  const wasOpaqueNormal = !m.transparent && m.blending === THREE.NormalBlending;
  let src: THREE.BlendingSrcFactor, dst: THREE.BlendingDstFactor;
  if (st.from === THREE.CustomBlending) { src = st.src; dst = st.dst; }
  else if (st.from === THREE.NoBlending || (!m.transparent && st.from === THREE.NormalBlending)) { src = THREE.OneFactor; dst = THREE.ZeroFactor; }
  else {
    const f = BLEND[st.from];
    if (!f) { st.sig = sig; return; } // subtractive / multiply: leave alone
    src = (m.premultipliedAlpha ? f[2] : f[0]) as THREE.BlendingSrcFactor; dst = (m.premultipliedAlpha ? f[3] : f[1]) as THREE.BlendingDstFactor;
  }
  m.blending = THREE.CustomBlending;
  m.blendEquation = THREE.AddEquation; m.blendEquationAlpha = THREE.AddEquation;
  m.blendSrc = src; m.blendDst = dst;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = mode === 1 ? THREE.ZeroFactor : THREE.OneFactor;
  // an opaque material leaving NormalBlending changes three's OPAQUE define: rebuild its program once
  if (wasOpaqueNormal) m.needsUpdate = true;
  st.sig = sig;
}

/** a material's own blending (inkPrepare may have swapped it for an equivalent CustomBlending) */
export function blendingOf(m: THREE.Material): THREE.Blending {
  const st = (m.userData as { ink?: InkState }).ink;
  return st && m.blending === THREE.CustomBlending ? st.from : m.blending;
}

const seen = new WeakMap<THREE.Material, number>();
let frame = 0;
/** set up the alpha ink mask on every material in the scene (cheap; Post calls it each frame) */
export function inkPrepare(scene: THREE.Object3D) {
  frame++;
  scene.traverseVisible((o) => {
    const mm = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (!mm) return;
    const forceNo = !!(o.userData.noInk || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite);
    for (const m of Array.isArray(mm) ? mm : [mm]) {
      if (seen.get(m) === frame) continue;
      seen.set(m, frame);
      const mode = modeOf(m, forceNo);
      const st = (m.userData as { ink?: InkState }).ink;
      if (mode === 0 && !st) continue; // the common case: an opaque inked material we never touched
      apply(m, mode);
    }
  });
}

/** the post-pass GLSL: call inkEval(uv, d, ...) in a shader with tColor (alpha = mask), tDepth, linDepth(), uInvProj */
export const INK_GLSL = /* glsl */ `
uniform float uInk; uniform float uCrease; uniform vec3 uInkCol; uniform float uInkR; uniform float uInkNear; uniform vec2 uInkFade; uniform vec2 uTexel;
vec3 inkView(vec2 uv, float d) { vec4 v = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
// a: ink amount 0..1, dOut: the depth the pixel should be fogged at, nc: the colour of the outlined surface
void inkEval(vec2 uv, float d, out float a, out float dOut, out vec3 nc) {
  a = 0.0; dOut = d; nc = vec3(0.0);
  if (uInk <= 0.0) return;
  float zc = linDepth(d);
  vec4 c0 = texture(tColor, uv);
  // the local depth slope per pixel, ONE-SIDED (the flatter side), so a receding floor never outlines itself but a
  // small thing standing on it (a crab on the hideout floor seen from 25 m) still does
  vec2 ax = vec2(uTexel.x, 0.0), ay = vec2(0.0, uTexel.y);
  float dl = texture(tDepth, uv - ax).r, dr = texture(tDepth, uv + ax).r, dd = texture(tDepth, uv - ay).r, du = texture(tDepth, uv + ay).r;
  float zl = linDepth(dl), zr = linDepth(dr), zd = linDepth(dd), zu = linDepth(du);
  float g = max(min(abs(zc - zl), abs(zr - zc)), min(abs(zc - zd), abs(zu - zc)));
  g = d >= 0.99999 ? 0.0 : g;
  float tol0 = 0.03 + zc * 0.006;
  float best = 1e9, bestD = d; bool bestThin = false;
  // ---- silhouettes: the nearest clearly-nearer inked surface in the ring (8 directions, 1..R px)
  const vec2 DIRS[8] = vec2[8](vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0),
                               vec2(0.7071, 0.7071), vec2(-0.7071, 0.7071), vec2(0.7071, -0.7071), vec2(-0.7071, -0.7071));
  for (int s = 1; s <= 3; s++) {
    if (float(s) > uInkR + 0.01) break;
    float tol = tol0 + g * float(s) * 1.6;
    for (int i = 0; i < 8; i++) {
      vec2 o = uv + DIRS[i] * (float(s) * uTexel);
      float dn = texture(tDepth, o).r;
      if (dn >= d) continue;
      float zn = linDepth(dn);
      // line weight with depth: the outer ring reaches R px at the focus distance, 1 px far away
      if (s > 1 && zn * float(s) > uInkNear * uInkR * 1.15) continue;
      if (zc - zn > tol && zn < best) {
        vec4 cn = texture(tColor, o);
        if (cn.a > 0.5) {
          best = zn; bestD = dn; nc = cn.rgb;
          // is that surface a hair-thin strand here (the next pixel on is far again)? distant twigs, kelp threads
          // and net cords are only a pixel or two wide: full ink on both sides would turn them into black scribbles
          float z2 = linDepth(texture(tDepth, uv + DIRS[i] * (float(s) + 1.0) * uTexel).r);
          bestThin = z2 - zn > tol;
        }
      }
    }
  }
  if (best < 1e8) {
    a = 1.0; dOut = bestD;
    // far lines soften into a dark shade of the thing they outline (they never draw a hard black web on the horizon)
    a *= 1.0 - 0.75 * smoothstep(uInkFade.x, uInkFade.y, best);
    // thin strands away from the focus get a soft line in a dark shade of their own colour, not solid ink
    if (bestThin) a *= 1.0 - 0.6 * smoothstep(uInkNear * 0.5, uInkNear * 1.2, best);
    return;
  }
  if (c0.a < 0.5 || d >= 0.99999) return;
  // ---- the inner rim: an inked pixel right on its own silhouette (a much farther neighbour) is ink too, so the
  // line straddles the edge (R + 1 px) and reads bold
  float tolIn = tol0 + g * 1.6;
  bool thinPx = (zl - zc > tolIn && zr - zc > tolIn) || (zd - zc > tolIn && zu - zc > tolIn);
  if (zc < uInkNear * 1.15 && !thinPx && (zl - zc > tolIn || zr - zc > tolIn || zd - zc > tolIn || zu - zc > tolIn)) {
    a = 1.0 - 0.75 * smoothstep(uInkFade.x, uInkFade.y, zc); nc = c0.rgb; return;
  }
  // ---- creases: one-sided tangents bend sharply (only inside inked surfaces, not on their silhouettes)
  if (uCrease <= 0.0) return;
  vec3 pc = inkView(uv, d);
  float bend = 0.0;
  for (int k = 0; k < 2; k++) {
    vec2 o = k == 0 ? ax : ay;
    float d1 = k == 0 ? dl : dd, d2 = k == 0 ? dr : du;
    if (texture(tColor, uv - o).a < 0.5 || texture(tColor, uv + o).a < 0.5) continue;
    vec3 t1 = normalize(pc - inkView(uv - o, d1)), t2 = normalize(inkView(uv + o, d2) - pc);
    bend = max(bend, 1.0 - dot(t1, t2));
  }
  // ~40 deg+ bends ink fully; gentle facet steps of a smooth body stay clean
  a = uCrease * smoothstep(0.22, 0.32, bend) * (1.0 - smoothstep(uInkFade.x * 0.6, uInkFade.x * 1.2, zc));
  nc = c0.rgb;
}
vec3 inkApply(vec3 col, float a, vec3 nc, float z) {
  if (a <= 0.0) return col;
  vec3 ink = mix(uInkCol, nc * 0.28, smoothstep(uInkFade.x, uInkFade.y, z));
  return mix(col, ink, clamp(a, 0.0, 1.0) * uInk);
}
`;

// ------------------------------------------------------------------ inverted hull (UI stage + studio)
const hullGeos = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** a geometry sharing the mesh's attributes plus `inkN`: normals averaged over coincident positions (no gaps at
 *  hard flat-shaded edges when the hull is pushed out) */
function hullGeometry(g: THREE.BufferGeometry): THREE.BufferGeometry {
  let h = hullGeos.get(g);
  if (h) return h;
  const pos = g.attributes.position as THREE.BufferAttribute;
  const n = pos.count;
  const acc = new Map<string, [number, number, number]>();
  const keyOf = (i: number) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  const keys: string[] = new Array(n);
  for (let i = 0; i < n; i++) keys[i] = keyOf(i);
  const idx = g.index;
  const tri = idx ? idx.count / 3 : n / 3;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (let t = 0; t < tri; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
    e1.subVectors(b, a); e2.subVectors(c, a); e1.cross(e2); // area-weighted face normal
    for (const i of [i0, i1, i2]) {
      const k = keys[i]; const v = acc.get(k);
      if (v) { v[0] += e1.x; v[1] += e1.y; v[2] += e1.z; } else acc.set(k, [e1.x, e1.y, e1.z]);
    }
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = acc.get(keys[i]) ?? [0, 0, 1];
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    out[i * 3] = v[0] / l; out[i * 3 + 1] = v[1] / l; out[i * 3 + 2] = v[2] / l;
  }
  h = new THREE.BufferGeometry();
  h.setAttribute('position', pos);
  h.setAttribute('inkN', new THREE.BufferAttribute(out, 3));
  if (idx) h.setIndex(idx);
  h.boundingSphere = g.boundingSphere; h.boundingBox = g.boundingBox;
  if (!h.boundingSphere) h.computeBoundingSphere();
  hullGeos.set(g, h);
  return h;
}

const rimGeos = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry | null>();
/**
 * the RIM hull of an open surface (a shell fan, a fin, a blade, a label): its boundary edges (used by one triangle
 * only) push out in the surface's own plane, every other vertex stays put. An open sheet seen face-on has no fold
 * for the back-face hull to show, so without this its outer edge had no ink at all. null: a closed mesh.
 */
function rimGeometry(g: THREE.BufferGeometry): THREE.BufferGeometry | null {
  if (rimGeos.has(g)) return rimGeos.get(g)!;
  const pos = g.attributes.position as THREE.BufferAttribute;
  const n = pos.count, idx = g.index, tri = idx ? idx.count / 3 : n / 3;
  const keyOf = (i: number) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  const keys: string[] = new Array(n);
  for (let i = 0; i < n; i++) keys[i] = keyOf(i);
  const vi = (t: number, k: number) => (idx ? idx.getX(t * 3 + k) : t * 3 + k);
  // edges by unordered position keys: how many triangles use each
  const edges = new Map<string, number>();
  const ek = (a: string, b: string) => (a < b ? a + '|' + b : b + '|' + a);
  for (let t = 0; t < tri; t++) for (let k = 0; k < 3; k++) { const e = ek(keys[vi(t, k)], keys[vi(t, (k + 1) % 3)]); edges.set(e, (edges.get(e) ?? 0) + 1); }
  let open = false;
  for (const c of edges.values()) if (c === 1) { open = true; break; }
  if (!open) { rimGeos.set(g, null); return null; }
  // outward in-plane direction at boundary vertices: (edge x face normal), pointing away from the third vertex
  const acc = new Map<string, [number, number, number]>();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nrm = new THREE.Vector3(), out = new THREE.Vector3(), mid = new THREE.Vector3();
  for (let t = 0; t < tri; t++) {
    const ids = [vi(t, 0), vi(t, 1), vi(t, 2)];
    a.fromBufferAttribute(pos, ids[0]); b.fromBufferAttribute(pos, ids[1]); c.fromBufferAttribute(pos, ids[2]);
    nrm.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)).normalize();
    const P = [a.clone(), b.clone(), c.clone()];
    for (let k = 0; k < 3; k++) {
      const i0 = ids[k], i1 = ids[(k + 1) % 3];
      if (edges.get(ek(keys[i0], keys[i1])) !== 1) continue;
      const p0 = P[k], p1 = P[(k + 1) % 3], p2 = P[(k + 2) % 3];
      out.subVectors(p1, p0).cross(nrm).normalize();
      mid.addVectors(p0, p1).multiplyScalar(0.5);
      if (out.dot(mid.sub(p2)) < 0) out.negate();
      for (const kk of [keys[i0], keys[i1]]) { const v = acc.get(kk); if (v) { v[0] += out.x; v[1] += out.y; v[2] += out.z; } else acc.set(kk, [out.x, out.y, out.z]); }
    }
  }
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = acc.get(keys[i]); if (!v) continue;
    const l = Math.hypot(v[0], v[1], v[2]); if (l < 1e-6) continue;
    arr[i * 3] = v[0] / l; arr[i * 3 + 1] = v[1] / l; arr[i * 3 + 2] = v[2] / l;
  }
  const h = new THREE.BufferGeometry();
  h.setAttribute('position', pos);
  h.setAttribute('inkN', new THREE.BufferAttribute(arr, 3));
  if (idx) h.setIndex(idx);
  h.boundingSphere = g.boundingSphere; h.boundingBox = g.boundingBox;
  if (!h.boundingSphere) h.computeBoundingSphere();
  rimGeos.set(g, h);
  return h;
}

const hullMats = new Map<string, THREE.MeshBasicMaterial>();
/** the hull material: back faces in ink, pushed out `px` pixels (of a `res`-sized target) in clip space */
export function hullMaterial(px: { value: number }, res: { value: THREE.Vector2 }, key = 'ui', side: THREE.Side = THREE.BackSide): THREE.MeshBasicMaterial {
  const mk = side === THREE.BackSide ? key : `${key}:${side}`;
  let m = hullMats.get(mk);
  if (m) return m;
  m = new THREE.MeshBasicMaterial({ color: INK.uInkCol.value, side, toneMapped: false });
  m.userData.inkHull = true;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uHullPx = px; sh.uniforms.uHullRes = res;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 inkN; uniform float uHullPx; uniform vec2 uHullRes;')
      .replace('#include <project_vertex>', `#include <project_vertex>
      {
        vec3 hn = normalMatrix * inkN;
        // (a rim hull leaves inner vertices at inkN = 0: they stay put, hidden behind the mesh)
        vec2 dc = dot(hn, hn) > 1e-10 ? (projectionMatrix * vec4(normalize(hn), 0.0)).xy : vec2(0.0);
        float l = length(dc);
        if (l > 1e-5) gl_Position.xy += dc / l * (uHullPx * 2.0 / uHullRes) * gl_Position.w;
        gl_Position.z += 1e-4 * gl_Position.w;
      }`);
  };
  m.customProgramCacheKey = () => 'inkHull';
  hullMats.set(mk, m);
  return m;
}

/** may this mesh carry a hull? (solid, not a flat card / plate / shadow; open and double-sided parts get a rim hull too) */
function hullable(me: THREE.Mesh): boolean {
  if (!me.isMesh || (me as THREE.SkinnedMesh).isSkinnedMesh || (me as THREE.InstancedMesh).isInstancedMesh) return false;
  if (me.userData.noInk || me.userData.inkHull) return false;
  const g = me.geometry as THREE.BufferGeometry & { type?: string };
  if (!g?.attributes?.position || g.type === 'PlaneGeometry' || g.morphAttributes?.position) return false;
  for (const m of Array.isArray(me.material) ? me.material : [me.material]) {
    if (!m || m.transparent || m.userData.noInk || !m.visible || (m as THREE.MeshBasicMaterial).colorWrite === false) return false;
    if (m instanceof THREE.ShaderMaterial || m instanceof THREE.PointsMaterial || m instanceof THREE.LineBasicMaterial || m instanceof THREE.SpriteMaterial) return false;
  }
  return true;
}

/**
 * add inverted-hull ink to every solid mesh under root (idempotent). Returns the hull meshes (remove them to undo).
 *   inkHull(model)                                   UI stage: INK.uHullPx device px of the canvas (INK.uHullRes)
 *   inkHull(model, { px, res, key: 'studio' })       an offscreen render with its own width / resolution
 */
export function inkHull(root: THREE.Object3D, o: { px?: { value: number }; res?: { value: THREE.Vector2 }; key?: string } = {}): THREE.Mesh[] {
  const mat = hullMaterial(o.px ?? INK.uHullPx, o.res ?? INK.uHullRes, o.key ?? 'ui');
  const list: THREE.Mesh[] = [];
  root.traverse((c) => { const me = c as THREE.Mesh; if (hullable(me) && !me.userData.inkHullDone) list.push(me); });
  const out: THREE.Mesh[] = [];
  for (const me of list) {
    me.userData.inkHullDone = true;
    const h = new THREE.Mesh(hullGeometry(me.geometry), mat);
    h.userData.inkHull = true; h.userData.noInk = true;
    h.name = 'inkHull';
    h.renderOrder = me.renderOrder;
    h.frustumCulled = me.frustumCulled;
    h.raycast = () => {};
    me.add(h);
    out.push(h);
    // open / double-sided parts: their edge, drawn from the side(s) the part itself shows
    const rg = rimGeometry(me.geometry);
    if (rg) {
      const sides = (Array.isArray(me.material) ? me.material : [me.material]).map((m) => m.side);
      const side = sides.includes(THREE.DoubleSide) ? THREE.DoubleSide : sides.includes(THREE.BackSide) ? THREE.BackSide : THREE.FrontSide;
      const r = new THREE.Mesh(rg, hullMaterial(o.px ?? INK.uHullPx, o.res ?? INK.uHullRes, o.key ?? 'ui', side));
      r.userData.inkHull = true; r.userData.noInk = true;
      r.name = 'inkHull';
      r.renderOrder = me.renderOrder;
      r.frustumCulled = me.frustumCulled;
      r.raycast = () => {};
      me.add(r);
      out.push(r);
    }
  }
  return out;
}

/** remove hulls added by inkHull (for temporary studio shots of shared objects) */
export function removeHulls(hulls: THREE.Mesh[]) {
  for (const h of hulls) { const p = h.parent; if (p) { p.userData.inkHullDone = false; h.removeFromParent(); } }
}
