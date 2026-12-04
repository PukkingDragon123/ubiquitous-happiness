// v8h R10 LIVE 3D ICONS: every item, critter, boss, loot and stat glyph is shown as its real 3D model, rendered at
// full resolution (ink hull + the game's banded cel shading + a warm key, cool fill and a RARITY-coloured rim light),
// never as a low-res pixel sprite.
//
// Performance (one shared path, smooth on phones): each subject is photographed ONCE into a small cached TURNTABLE:
//   - SWAY frames: N views around its 3/4 hero angle (yaw -0.62 .. +0.62 rad, ~6 degrees apart). The idle turn, the
//     tilt toward the cursor and the hover lean pick between two neighbouring frames and cross-fade them, so the
//     motion is smooth with no per-frame 3D work;
//   - SPIN frames: a full turn (16 views) for the spin-pop on pickup / hover;
//   - rare and up get a soft glow in their rarity colour baked around the silhouette.
// Frames render lazily through the studio's private offscreen renderer (src/ui/obj/studio.ts) under a per-frame
// time budget: the hero frame first (an icon is never blank for more than a frame), then the rest in the background.
// Drawing is plain drawImage into the PixelUI canvas with smoothing on (the canvas runs at device resolution).
//
//   const tt = turntable(itemSubject('cutlass'))       cached by key
//   drawTurntable(ctx, tt, x, y, w, h, { t, hover, cursor, popAge })
//   itemStill('cutlass', 64)                           a still canvas (tooltips, lists that need a canvas)
import * as THREE from 'three';
import { studioRenderer } from './studio';
import { inkHull } from '../../gfx/ink';
import { RETRO } from '../../gfx/retro';
import { UW } from '../../gfx/shaders/underwater';
import { ITEMS, RARITY_COLOR, type Rarity } from '../../game/items';
import { itemModel, hudModel } from '../../backpack/models';

export interface Pose3 { yaw?: number; pitch?: number; roll?: number; spin?: number; zoom?: number }
export interface Subject {
  key: string;
  build: () => THREE.Object3D | null;
  pose?: Pose3;
  /** footprint (w, h) ratio of the frame */
  aspect?: [number, number];
  /** rim / glow colour (rarity) and whether to bake a glow */
  rim?: string;
  glow?: boolean;
  /** longest frame side in px (default 168) */
  res?: number;
  /** creatures with custom shaders: switch the world-only shading off while photographing */
  creature?: boolean;
}

const SWAY_N = 13, SWAY_A = 0.62, SPIN_N = 16;
const HULL_PX = { value: 2 }, HULL_RES = { value: new THREE.Vector2(256, 256) };

const scene = new THREE.Scene();
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
const key = new THREE.DirectionalLight('#fff0d8', 3.3);
const fill = new THREE.HemisphereLight('#e6f2ff', '#5c4a8a', 1.75);
const front = new THREE.DirectionalLight('#dceaff', 0.9);
const rimL = new THREE.DirectionalLight('#ffd8a8', 2.4);
key.position.set(-1.3, 1.7, 1.8); front.position.set(0.3, 0.1, 2); rimL.position.set(1.6, 0.9, -1.4);
scene.add(key, fill, front, rimL);

export class Turntable {
  readonly sub: Subject;
  /** sway frame size (px) and the spin frames' square size (px) */
  fw = 1; fh = 1; sw = 1;
  /** the spin frames' centre offset from the sway frames' centre (px) */
  sox = 0; soy = 0;
  sway: (HTMLCanvasElement | null)[] = new Array(SWAY_N).fill(null);
  spin: (HTMLCanvasElement | null)[] = new Array(SPIN_N).fill(null);
  ok = true;
  last = 0;
  private obj: THREE.Object3D | null = null;
  private gR = new THREE.Group(); private gP = new THREE.Group(); private gY = new THREE.Group(); private gS = new THREE.Group();
  private ready = false;
  private k = 1;
  private ctr = new THREE.Vector3();
  private sph = new THREE.Sphere();
  constructor(sub: Subject) { this.sub = sub; }

  private setup(): boolean {
    if (this.ready) return this.ok;
    this.ready = true;
    let o: THREE.Object3D | null = null;
    try { o = this.sub.build(); } catch (e) { console.warn('icon3d build', this.sub.key, e); }
    if (!o) { this.ok = false; return false; }
    this.obj = o;
    const { gR, gP, gY, gS } = this;
    gR.add(gP); gP.add(gY); gY.add(gS); gS.add(o);
    const p = this.sub.pose ?? {};
    gS.rotation.z = p.spin ?? 0; gP.rotation.x = p.pitch ?? 0.3; gR.rotation.z = p.roll ?? 0;
    // frame: the union of the sway views
    const box = new THREE.Box3(), b = new THREE.Box3();
    for (let i = 0; i < SWAY_N; i += 3) { this.yawAt(i); gR.updateMatrixWorld(true); b.setFromObject(gR, true); box.union(b); }
    this.yawAt(SWAY_N - 1); gR.updateMatrixWorld(true); b.setFromObject(gR, true); box.union(b);
    if (box.isEmpty()) { this.ok = false; return false; }
    const [aw, ah] = this.sub.aspect ?? [1, 1];
    const res = this.sub.res ?? 168;
    const sc = res / Math.max(aw, ah);
    this.fw = Math.max(8, Math.round(aw * sc)); this.fh = Math.max(8, Math.round(ah * sc));
    const size = box.getSize(new THREE.Vector3()); box.getCenter(this.ctr);
    const pad = this.sub.glow ? 0.84 : 0.93;
    this.k = Math.min((this.fw * pad) / Math.max(1e-4, size.x), (this.fh * pad) / Math.max(1e-4, size.y)) * (p.zoom ?? 1);
    // the spin: a square around the bounding sphere at the same scale
    this.yawAt((SWAY_N - 1) / 2); gR.updateMatrixWorld(true);
    const sb = new THREE.Box3().setFromObject(gR, true); const sc2 = sb.getCenter(new THREE.Vector3());
    const R = sb.getSize(new THREE.Vector3()).length() / 2;
    this.sw = Math.max(8, Math.round(R * 2 * this.k * 1.08 / (this.sub.glow ? 0.86 : 1)));
    this.sox = (sc2.x - this.ctr.x) * this.k; this.soy = -(sc2.y - this.ctr.y) * this.k;
    this.sph.center.copy(sc2); this.sph.radius = R;
    // the ink, at about 1.6 px of the final frame
    inkHull(o, { px: HULL_PX, res: HULL_RES, key: 'icon3d' });
    return true;
  }
  private yawAt(i: number) { this.gY.rotation.y = (this.sub.pose?.yaw ?? -0.42) + (i / (SWAY_N - 1) * 2 - 1) * SWAY_A; }

  /** render one frame (sway index, or SWAY_N + spin index); false when nothing can be drawn */
  renderFrame(idx: number): boolean {
    if (!this.setup()) return false;
    const r = studioRenderer();
    if (!r) { this.ok = false; return false; }
    const spin = idx >= SWAY_N, si = idx - SWAY_N;
    const W = spin ? this.sw : this.fw, H = spin ? this.sw : this.fh;
    if (spin) this.gY.rotation.y = (this.sub.pose?.yaw ?? -0.42) + (si / SPIN_N) * Math.PI * 2; else this.yawAt(idx);
    this.gR.updateMatrixWorld(true);
    const cx = spin ? this.sph.center.x : this.ctr.x, cy = spin ? this.sph.center.y : this.ctr.y;
    cam.left = cx - W / 2 / this.k; cam.right = cx + W / 2 / this.k; cam.top = cy + H / 2 / this.k; cam.bottom = cy - H / 2 / this.k;
    cam.position.set(0, 0, 50); cam.near = 1; cam.far = 100; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    rimL.color.set(this.sub.rim ?? '#ffd8a8'); rimL.intensity = this.sub.rim ? 3.4 : 2.2;
    const SS = 2;
    HULL_RES.value.set(W * SS, H * SS); HULL_PX.value = 1.6 * SS;
    const sv = [RETRO.uSnap.value, UW.uCaustic.value, UW.uRimG.value, RETRO.uCel.value];
    RETRO.uSnap.value = 0; UW.uCaustic.value = 0; UW.uRimG.value = 0;
    if (this.sub.creature) RETRO.uCel.value = 0.6;
    const prevClear = r.getClearColor(new THREE.Color()), prevA = r.getClearAlpha(), prevRT = r.getRenderTarget();
    try {
      r.setRenderTarget(null);
      r.setSize(W * SS, H * SS, false);
      r.setClearColor(0x000000, 0);
      scene.add(this.gR);
      r.render(scene, cam);
    } finally {
      scene.remove(this.gR);
      [RETRO.uSnap.value, UW.uCaustic.value, UW.uRimG.value, RETRO.uCel.value] = sv;
      r.setClearColor(prevClear, prevA); r.setRenderTarget(prevRT);
    }
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d')!;
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    if (this.sub.glow && this.sub.rim) {
      // a soft glow in the rarity colour around the silhouette (twice: a wide haze and a tight bright edge)
      x.shadowColor = this.sub.rim; x.shadowBlur = Math.max(4, W * 0.07);
      x.drawImage(r.domElement, 0, 0, W, H);
      x.shadowBlur = Math.max(2, W * 0.025);
      x.drawImage(r.domElement, 0, 0, W, H);
      x.shadowBlur = 0; x.shadowColor = 'transparent';
    }
    x.drawImage(r.domElement, 0, 0, W, H);
    if (spin) this.spin[si] = cv; else this.sway[idx] = cv;
    return true;
  }
  get hero(): HTMLCanvasElement | null { return this.sway[(SWAY_N - 1) >> 1]; }
  /** the next frame still missing (hero first, outward), or -1 */
  nextMissing(): number {
    const h = (SWAY_N - 1) >> 1;
    if (!this.sway[h]) return h;
    for (let d = 1; d <= h; d++) { if (!this.sway[h - d]) return h - d; if (!this.sway[h + d]) return h + d; }
    for (let i = 0; i < SPIN_N; i++) if (!this.spin[i]) return SWAY_N + i;
    return -1;
  }
}

// ------------------------------------------------------------------ cache + lazy render queue
const tables = new Map<string, Turntable>();
const queue = new Set<Turntable>();
let pumpFrame = -1, budgetEnd = 0;
const MAX_TABLES = 220;

export function turntable(sub: Subject): Turntable {
  let tt = tables.get(sub.key);
  if (!tt) {
    tt = new Turntable(sub);
    tables.set(sub.key, tt);
    if (tables.size > MAX_TABLES) {
      // forget the least recently drawn
      let oldK = '', oldT = Infinity;
      for (const [k, v] of tables) if (v.last < oldT && v !== tt) { oldT = v.last; oldK = k; }
      if (oldK) { const v = tables.get(oldK)!; queue.delete(v); tables.delete(oldK); }
    }
  }
  return tt;
}

/** render missing frames within this frame's budget (hero frames of every waiting subject come first) */
function pump(tt: Turntable) {
  if (!tt.ok) return;
  const now = performance.now();
  const f = Math.floor(now / 16.6);
  if (f !== pumpFrame) { pumpFrame = f; budgetEnd = now + 5; }
  if (!tt.hero) {
    // a subject's first frame renders right away (one per subject per frame, small)
    if (now < budgetEnd + 10) tt.renderFrame(tt.nextMissing());
  }
  if (tt.nextMissing() >= 0) queue.add(tt);
  while (performance.now() < budgetEnd && queue.size) {
    // heroes first
    let pick: Turntable | null = null;
    for (const q of queue) { if (!q.hero) { pick = q; break; } }
    pick ??= queue.values().next().value as Turntable;
    const i = pick.nextMissing();
    if (i < 0 || !pick.ok) { queue.delete(pick); continue; }
    if (!pick.renderFrame(i)) queue.delete(pick);
  }
}

// ------------------------------------------------------------------ drawing
export interface DrawState {
  t: number;
  /** a per-instance phase 0..1 */
  phase?: number;
  /** hover amount 0..1 (eased by the caller or instant) */
  hover?: number;
  /** cursor in the same space as x/y (tilt toward it while hovered) */
  cursor?: [number, number];
  /** seconds since a spin-pop started (undefined = none) */
  popAge?: number;
  alpha?: number;
  /** no idle turn / bob */
  still?: boolean;
  /** idle turn amplitude (0..1, default 1) */
  turn?: number;
  /** extra scale */
  scale?: number;
  /** sparkles (rare and up) in this colour */
  sparkle?: string | null;
  /** draw as a dark silhouette (unknown codex entries) */
  dark?: boolean;
  /** extra upward lift (px) */
  lift?: number;
  /** a soft cast shadow under it (held items) */
  shadow?: boolean;
}

const POP_DUR = 0.6;
const easeOutBack = (x: number) => 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2);
const scratch = typeof document !== 'undefined' ? document.createElement('canvas') : (null as unknown as HTMLCanvasElement);
function silhouette(src: HTMLCanvasElement, col: string): HTMLCanvasElement {
  scratch.width = src.width; scratch.height = src.height;
  const x = scratch.getContext('2d')!;
  x.globalCompositeOperation = 'source-over'; x.drawImage(src, 0, 0);
  x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, src.width, src.height);
  x.globalCompositeOperation = 'source-over';
  return scratch;
}

/**
 * draw a turntable into a 2D context, contained in the box (x, y, w, h) of the context's current space. Returns false
 * while its first frame is still rendering.
 */
export function drawTurntable(ctx: CanvasRenderingContext2D, tt: Turntable, x: number, y: number, w: number, h: number, s: DrawState): boolean {
  tt.last = s.t;
  pump(tt);
  if (!tt.hero) return false;
  const ph = (s.phase ?? 0) * Math.PI * 2;
  const hov = s.hover ?? 0;
  const still = !!s.still;
  // the yaw: a slow idle turn, plus a lean toward the cursor on hover
  let yaw = still ? 0 : Math.sin(s.t * 0.55 + ph) * 0.36 * (s.turn ?? 1);
  let pitchK = 0, lean = 0;
  if (hov > 0 && s.cursor) {
    const ux = Math.max(-1, Math.min(1, (s.cursor[0] - (x + w / 2)) / Math.max(8, w / 2)));
    const uy = Math.max(-1, Math.min(1, (s.cursor[1] - (y + h / 2)) / Math.max(8, h / 2)));
    yaw = yaw * (1 - hov) + ux * 0.55 * hov;
    pitchK = uy * hov; lean = ux * 0.07 * hov;
  }
  const fi = Math.max(0, Math.min(SWAY_N - 1, ((yaw / SWAY_A) + 1) / 2 * (SWAY_N - 1)));
  // the spin-pop
  let spinIdx = -1, popS = 0;
  if (s.popAge !== undefined && s.popAge >= 0 && s.popAge < POP_DUR) {
    const u = s.popAge / POP_DUR;
    popS = Math.sin(u * Math.PI) * 0.28;
    const e = easeOutBack(Math.min(1, u * 1.15));
    spinIdx = Math.floor(e * SPIN_N) % SPIN_N;
    if (u > 0.92 || !tt.spin[spinIdx]) spinIdx = -1;
  }
  const fit = Math.min(w / tt.fw, h / tt.fh);
  const bob = still ? 0 : Math.sin(s.t * 1.7 + ph * 1.3) * h * 0.035;
  const sc = fit * (1 + hov * 0.1 + popS) * (s.scale ?? 1);
  const cx = x + w / 2, cy = y + h / 2 + bob - (s.lift ?? 0) - hov * h * 0.04;
  const a0 = ctx.globalAlpha;
  const alpha = (s.alpha ?? 1) * a0;
  ctx.save();
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.translate(cx, cy);
  if (s.shadow) {
    const hf = tt.hero!;
    ctx.globalAlpha = alpha * 0.3;
    ctx.drawImage(silhouette(hf, '#0a0610'), -tt.fw * sc / 2 + w * 0.06, -tt.fh * sc / 2 + h * 0.12, tt.fw * sc, tt.fh * sc);
  }
  ctx.rotate(lean);
  // pitch toward the cursor: a slight squash and skew (the top leans away when the cursor is above)
  ctx.transform(1, 0, pitchK * -0.08, 1 - Math.abs(pitchK) * 0.06, 0, 0);
  ctx.scale(sc, sc);
  const draw = (cv: HTMLCanvasElement, ox: number, oy: number, a: number) => {
    ctx.globalAlpha = a;
    ctx.drawImage(s.dark ? silhouette(cv, '#2a1c14') : cv, ox - cv.width / 2, oy - cv.height / 2);
  };
  if (spinIdx >= 0) draw(tt.spin[spinIdx]!, tt.sox, tt.soy, alpha);
  else {
    const i0 = Math.floor(fi), i1 = Math.min(SWAY_N - 1, i0 + 1), f = fi - i0;
    const c0 = nearest(tt, i0), c1 = nearest(tt, i1);
    if (c0) draw(c0, 0, 0, alpha);
    if (c1 && c1 !== c0 && f > 0.02) draw(c1, 0, 0, alpha * f);
    // hover: a warm lift of the whole picture
    if (hov > 0.05 && c0 && !s.dark) { ctx.globalCompositeOperation = 'lighter'; draw(c0, 0, 0, alpha * hov * 0.16); ctx.globalCompositeOperation = 'source-over'; }
  }
  ctx.restore();
  ctx.globalAlpha = a0;
  // sparkles for rare and up: little 4-point stars blinking round the item
  if (s.sparkle && !s.dark) sparkles(ctx, cx, cy, tt.fw * fit * 0.42, tt.fh * fit * 0.42, s.t + ph, s.sparkle, alpha, Math.max(1.5, Math.min(w, h) * 0.07));
  if (spinIdx >= 0 || (s.popAge !== undefined && s.popAge >= 0 && s.popAge < POP_DUR)) burst(ctx, cx, cy, Math.min(w, h), s.popAge ?? 0, s.sparkle ?? '#fff2c8', alpha);
  return true;
}
function nearest(tt: Turntable, i: number): HTMLCanvasElement | null {
  if (tt.sway[i]) return tt.sway[i];
  const h = (SWAY_N - 1) >> 1;
  for (let d = 1; d < SWAY_N; d++) { const j = i < h ? i + d : i - d; if (j >= 0 && j < SWAY_N && tt.sway[j]) return tt.sway[j]; }
  return tt.hero;
}
/** a 4-point star */
export function star4(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, col: string, a: number) {
  ctx.globalAlpha = a; ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(x, y, r * 0.18, 0, Math.PI * 2); ctx.fill();
}
const hsh = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
function sparkles(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, t: number, col: string, alpha: number, r: number) {
  const a0 = ctx.globalAlpha;
  for (let k = 0; k < 3; k++) {
    const p = t * 0.7 + k / 3, slot = Math.floor(p), f = p - slot;
    const a = Math.sin(f * Math.PI);
    if (a < 0.15) continue;
    const ang = hsh(slot * 3.1 + k * 17.7) * Math.PI * 2, rr = 0.75 + hsh(slot + k * 5.3) * 0.35;
    star4(ctx, cx + Math.cos(ang) * rx * rr, cy + Math.sin(ang) * ry * rr, r * (0.5 + a * 0.6), col, a * alpha * 0.95);
  }
  ctx.globalAlpha = a0;
}
function burst(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, age: number, col: string, alpha: number) {
  const u = Math.min(1, age / POP_DUR), a0 = ctx.globalAlpha;
  // a soft ring and six sparks flying out
  ctx.globalAlpha = (1 - u) * 0.5 * alpha; ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, s * 0.04 * (1 - u));
  ctx.beginPath(); ctx.arc(cx, cy, s * (0.3 + u * 0.45), 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const an = (i / 6) * Math.PI * 2 + 0.4, d = s * (0.3 + u * 0.55);
    star4(ctx, cx + Math.cos(an) * d, cy + Math.sin(an) * d, s * 0.08 * (1 - u * 0.7), i % 2 ? '#ffffff' : col, (1 - u) * alpha);
  }
  ctx.globalAlpha = a0;
}

// ------------------------------------------------------------------ subjects
export const RIM: Record<Rarity, string | undefined> = { common: undefined, uncommon: '#8af0a0', rare: RARITY_COLOR.rare, epic: RARITY_COLOR.epic, legendary: '#ffc84a' };
export const SPARKLE: Record<Rarity, string | null> = { common: null, uncommon: null, rare: '#cfe8ff', epic: '#f0d8ff', legendary: '#fff2b0' };

/** the 3/4 hero pose by footprint (long things turn less so their length reads) */
function itemPose(id: string): Pose3 {
  const d = ITEMS[id];
  const cw = Math.max(...d.shape.map((c) => c[0])) + 1, ch = Math.max(...d.shape.map((c) => c[1])) + 1;
  const P: Record<string, Pose3> = {
    giantClam: { yaw: -0.35, pitch: 0.62 }, sandDollar: { yaw: -0.2, pitch: 0.2 }, doubloon: { yaw: -0.3, pitch: 0.16 },
    recipeScroll: { yaw: -0.4, pitch: 0.55 }, kelpWrap: { yaw: -0.5, pitch: 0.3 },
  };
  if (P[id]) return P[id];
  if (cw >= 3 * ch || ch >= 3 * cw) return { yaw: -0.24, pitch: 0.22 };
  if (cw >= 2 * ch || ch >= 2 * cw) return { yaw: -0.32, pitch: 0.26 };
  return { yaw: -0.45, pitch: 0.3 };
}
export function itemFoot(id: string): [number, number] {
  const d = ITEMS[id];
  if (!d) return [1, 1];
  return [Math.max(...d.shape.map((c) => c[0])) + 1, Math.max(...d.shape.map((c) => c[1])) + 1];
}
/** an item's subject at a quarter turn `rot` inside its footprint */
export function itemSubject(id: string, rot = 0): Subject {
  rot = ((rot % 4) + 4) % 4;
  const d = ITEMS[id];
  const [cw, ch] = itemFoot(id);
  const pose = { ...itemPose(id) };
  pose.spin = (pose.spin ?? 0) - rot * (Math.PI / 2);
  const rim = d ? RIM[d.rarity] : undefined;
  const area = Math.max(cw, ch);
  return {
    key: `item|${id}|${rot}`, build: () => (d ? itemModel(id) : null), pose,
    aspect: rot % 2 ? [ch, cw] : [cw, ch], rim, glow: !!d && (d.rarity === 'rare' || d.rarity === 'epic' || d.rarity === 'legendary'),
    res: Math.min(232, 84 * area),
  };
}
export function itemTurntable(id: string, rot = 0) { return turntable(itemSubject(id, rot)); }
/** a HUD prop (heart, pearlCoin, key, bomb, flask, flaskEmpty) */
export function propTurntable(name: string, res = 96) {
  return turntable({ key: `hud|${name}|${res}`, build: () => hudModel(name), pose: { yaw: -0.4, pitch: 0.22 }, aspect: [1, 1], res });
}

/** a still canvas of an item's hero frame (tooltips and lists that need a canvas); null until rendered */
export function itemStill(id: string, rot = 0): HTMLCanvasElement | null {
  const tt = itemTurntable(id, rot);
  if (!tt.hero && tt.ok) tt.renderFrame(tt.nextMissing());
  return tt.hero;
}

// ------------------------------------------------------------------ stat glyphs as tiny 3D models
/** stat / currency glyph name -> the model that stands for it */
const GLYPH_MODEL: Record<string, ['item' | 'hud', string]> = {
  hp: ['hud', 'heart'], speed: ['item', 'sailFin'], sword: ['item', 'cutlass'], cut: ['item', 'scissors'], hook: ['item', 'rustyHook'],
  pressure: ['item', 'compass'], luck: ['item', 'bunnyCharm'], pull: ['item', 'grappleHook'], armor: ['item', 'seashell'],
  mana: ['item', 'manaCrystal'], summon: ['item', 'octopusPal'], gadget: ['item', 'reelGear'], crit: ['item', 'ruby'],
  haste: ['item', 'clockworkHeart'], poison: ['item', 'venomVial'], other: ['item', 'pearl'], pearl: ['hud', 'pearlCoin'],
  key: ['hud', 'key'], bomb: ['hud', 'bomb'], flask: ['hud', 'flask'], coin: ['item', 'doubloon'], energy: ['item', 'eelBattery'],
};
export const GLYPH_NAMES = Object.keys(GLYPH_MODEL);
export type GlyphName = keyof typeof GLYPH_MODEL;
/** stat label -> glyph name ('other' when nothing matches) */
const STAT_GLYPH: [RegExp, string][] = [
  [/HP|Heal/i, 'hp'], [/Speed|Accel|Dash/i, 'speed'], [/Sword|Reach|Swing/i, 'sword'], [/Line Cut/i, 'cut'], [/Struggle|Reel/i, 'hook'],
  [/Pressure/i, 'pressure'], [/Luck/i, 'luck'], [/Pull/i, 'pull'], [/Armor|Armour/i, 'armor'], [/Mana|Spell/i, 'mana'], [/Summon/i, 'summon'],
  [/Gadget/i, 'gadget'], [/Crit/i, 'crit'], [/Haste/i, 'haste'], [/Poison/i, 'poison'], [/Energy|Stamina/i, 'energy'],
];
export function statGlyph(label: string): string {
  return STAT_GLYPH.find(([re]) => re.test(label))?.[1] ?? 'other';
}
export function glyphTurntable(name: string): Turntable {
  const [kind, id] = GLYPH_MODEL[name] ?? GLYPH_MODEL.other;
  if (kind === 'hud') return propTurntable(id, 72);
  return turntable({ key: `glyph|${id}`, build: () => (ITEMS[id] ? itemModel(id) : hudModel('pearlCoin')), pose: { yaw: -0.4, pitch: 0.25 }, aspect: [1, 1], res: 72 });
}
/** draw a stat glyph as a tiny live 3D model in a box */
export function drawGlyph3d(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, s: number, t: number, o: { still?: boolean; alpha?: number } = {}) {
  return drawTurntable(ctx, glyphTurntable(name), x, y, s, s, { t, still: o.still, turn: 0.6, alpha: o.alpha, phase: (name.length * 0.137) % 1 });
}

/** any object (codex creatures, bosses): a turntable keyed by `key` */
export function objectTurntable(key: string, build: () => THREE.Object3D | null, aspect: [number, number], o: { pose?: Pose3; res?: number; creature?: boolean; rim?: string } = {}) {
  return turntable({ key: 'obj|' + key, build, aspect, pose: o.pose ?? { yaw: -0.55, pitch: 0.12 }, res: o.res ?? 200, creature: o.creature ?? true, rim: o.rim });
}
