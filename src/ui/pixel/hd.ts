// v8d "REAL MATERIALS": the high-density material toolbox of the UI kit. The v6 kit painted every surface at one
// texel per UI px; these painters work at the UI canvas's own density (d texels per UI px: 2 at 720p, 3 at 1080p),
// so a 7 px frame gets 14..21 texels of real construction. Every material is a small hand-built model, evaluated per
// texel and quantised onto a hand-picked, hue-shifted 8..10 tone ramp (light from the top-left, ambient occlusion in
// the corners, cast shadows down-right). Detail is placed by rule (smooth fields, hashed lattices), never noise or
// dither speckle:
//
//   Grain             one plank's wood: growth-ring contours that FLOW AROUND KNOTS (the knots push the field apart),
//                     earlywood / latewood bands, cathedral arches on flat-sawn boards, butt seams with worn lit end
//                     grain, splits running in along a ring line, peg holes and nail holes
//   rope()            a 3-strand laid rope between two points: strands twisting round (each its own lit bulge and dark
//                     crevice), fibres along each strand, the whole rope shaded as a cylinder, a cast shadow
//   metal()           the brass / copper banding of a polished curved surface: lit edge, specular band, dark core,
//                     reflected light, dark far edge
//   barnacle() / tubeWorm() / sponge() / bladder()   encrusting sea life, lit, inked, casting a shadow
//   rivetHD() / screwHD() / nailHD()                 domed rivets, slotted screws, square iron nails with rust runs
//   waterHD() / paperHD()                            dark water behind glass; pressed seaweed paper with fibres, a
//                                                    tide-marked wet edge and a curling corner
import { Px, hx, lerpC, hash, type C } from './decor';

const ramp = (...s: string[]) => s.map(hx);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** hand-built, hue-shifted ramps (dark -> light) */
export const M = {
  ink: hx('#120a14'),
  /** weathered oak ship planks: violet-brown shadow -> warm honey light (10) */
  wood: ramp('#170a12', '#29111a', '#3e1a1e', '#562620', '#703424', '#8c452a', '#a85a32', '#c2743e', '#d89452', '#ecb872'),
  /** the same wood soaked dark by sea water (cooler, browner, less light) */
  wet: ramp('#0e0a12', '#1a1118', '#26181c', '#34201e', '#432a22', '#533428', '#633f2e', '#744c36', '#875c42', '#9c7052'),
  /** salt-bleached driftwood: violet-grey -> bone (10) */
  drift: ramp('#1c1420', '#2e2430', '#43363e', '#5a4a4c', '#72605a', '#8c786a', '#a6927c', '#c0ac92', '#d8c8aa', '#efe2c8'),
  /** end grain (a touch redder and darker than the face) */
  end: ramp('#1e0c12', '#34141a', '#4c201e', '#6a3024', '#86422a', '#a05632', '#b86c3c', '#cc8650'),
  /** polished brass: burnt umber -> butter-white (10) */
  brass: ramp('#22100a', '#40200c', '#62340e', '#864c12', '#a86616', '#c8821e', '#e2a22e', '#f4c24c', '#ffde84', '#fff6d0'),
  /** copper: maroon -> salmon-white (9) */
  copper: ramp('#1e0a0c', '#3a1210', '#5c1e14', '#80301a', '#a44622', '#c45e2e', '#de7c42', '#f2a066', '#ffd0a6'),
  /** verdigris patina (7) */
  verd: ramp('#0a2420', '#123a32', '#1c5646', '#2a7660', '#3e9a7c', '#62bc9a', '#9cdcbc'),
  iron: ramp('#0a0c12', '#181b24', '#282d38', '#3c434e', '#565e68', '#7a838a', '#a8b0b2'),
  rust: ramp('#2a0c08', '#4c160c', '#722412', '#9a3818', '#c05220', '#de7430'),
  /** manila hemp rope (9) */
  rope: ramp('#1a0e08', '#30200e', '#4a3214', '#66461c', '#846026', '#a27a34', '#be9648', '#d6b266', '#eed294'),
  /** barnacle wall plates: violet-grey -> chalk (8) */
  barn: ramp('#1a1620', '#302a32', '#4a4248', '#665c5c', '#857a72', '#a69a8c', '#c8bcaa', '#ece4d2'),
  /** translucent kelp: deep olive -> back-lit gold-green (9) */
  kelp: ramp('#0c1a08', '#18300c', '#264812', '#386216', '#4e7c1c', '#6a9624', '#8cae30', '#b2c648', '#dce080'),
  /** kelp gas bladders: amber (6) */
  bladder: ramp('#2a1806', '#56360c', '#8a5c14', '#bc8a22', '#e2b43c', '#fde27a'),
  /** pressed seaweed paper (10) */
  paper: ramp('#3a3422', '#58502e', '#787040', '#968e58', '#b0a872', '#c6c08c', '#d8d3a4', '#e6e2ba', '#f1eed0', '#faf8e6'),
  /** the tide-stained wet margin of the paper */
  paperWet: ramp('#2c2a1e', '#443e28', '#5e5634', '#787042', '#908852', '#a49c64', '#b6ae76', '#c6be88', '#d2cc98', '#dcd6a8'),
  /** sea-worn teal paint (8) */
  teal: ramp('#041418', '#072428', '#0a3638', '#0e4c4a', '#14665e', '#1e8474', '#36a48c', '#6cc8aa'),
  /** dark water behind glass (10) */
  water: ramp('#020814', '#041426', '#061e34', '#082a44', '#0a3854', '#0e4864', '#165e74', '#24808a', '#46b4a6', '#9cf0d6'),
  sand: ramp('#4a3620', '#6a5232', '#8c7048', '#ae905e', '#caac76', '#e0c690', '#f2deb0'),
  sponge: ramp('#3a1004', '#7a2a08', '#c0520e', '#f08420', '#ffb44c', '#ffe08a'),
  worm: ramp('#3a3230', '#6a605a', '#a09486', '#d4cab8', '#f6f0e2'),
  coral: ramp('#3e0a26', '#6c1040', '#a01e52', '#d03a68', '#f26484', '#ff9cae', '#ffd8dc'),
};

/** a ramp colour at a fractional tone (rounded, clamped) */
export const tone = (r: C[], t: number): C => r[clamp(Math.round(t), 0, r.length - 1)];
/** blend two ramps tone for tone (k 0..1), then pick */
export const tone2 = (a: C[], b: C[], t: number, k: number): C => {
  const i = clamp(Math.round(t), 0, Math.min(a.length, b.length) - 1);
  return k <= 0 ? a[i] : k >= 1 ? b[i] : lerpC(a[i], b[i], k);
};

/** a canvas at d texels per UI px that remembers its UI size (PixelUI.img / PlanePool.draw draw it at that size) */
export function hdPx(uw: number, uh: number, d: number) { return new Px(Math.round(uw * d), Math.round(uh * d)); }
/** tag a painted canvas with its size in UI px */
export function tagUi<T extends HTMLCanvasElement>(cv: T, uw: number, uh: number): T { (cv as unknown as { uiW: number; uiH: number }).uiW = uw; (cv as unknown as { uiW: number; uiH: number }).uiH = uh; return cv; }
/** a canvas's size in UI px (its tag, else its texel size) */
export function uiSize(cv: { width: number; height: number }): [number, number] {
  const t = cv as unknown as { uiW?: number; uiH?: number };
  return [t.uiW ?? cv.width, t.uiH ?? cv.height];
}

// ------------------------------------------------------------------ wood
export interface Knot { s: number; a: number; rx: number; ry: number; dead: boolean }
/**
 * One board's wood, in board coordinates (UI px): s along the grain (0..len), a across (0..wid). Planks are butted
 * end to end along s (seams); each plank has its own ring field, knots, a split or two and its fixings.
 */
export class Grain {
  seams: number[] = [];
  knots: Knot[] = [];
  /** [s0, s1, ring index] splits: a dark crack along one ring line */
  splits: [number, number, number][] = [];
  /** fixings near the plank ends: [s, a, kind] kind 0 = iron nail, 1 = wooden peg, 2 = empty peg hole */
  fix: [number, number, number][] = [];
  private cath: { c: number; k: number; s0: number; s1: number }[] = [];
  readonly sp: number;
  constructor(readonly len: number, readonly wid: number, readonly seed: number, o: { plank?: [number, number]; knots?: number; seams?: boolean; fix?: boolean; splits?: boolean; ring?: number } = {}) {
    const [pmin, pmax] = o.plank ?? [44, 80];
    this.sp = o.ring ?? clamp(wid / 4.2, 0.9, 1.7);
    if (o.seams !== false) {
      let a = Math.round(pmin * 0.4 + hash(seed, 1) * pmin * 0.5), k = 0;
      while (a < len - pmin * 0.35) { this.seams.push(a); a += Math.round(pmin + hash(seed, k + 7) * (pmax - pmin)); k++; }
    }
    const bounds = [0, ...this.seams, len];
    const kd = o.knots ?? 1;
    for (let i = 0; i < bounds.length - 1; i++) {
      const s0 = bounds[i], s1 = bounds[i + 1], L = s1 - s0;
      // flat-sawn planks show cathedral arches; quarter-sawn ones run straight
      if (hash(seed + i, 31) > 0.45 && wid >= 4) this.cath.push({ c: s0 + L * (0.3 + hash(i, seed + 3) * 0.4), k: (1.4 + hash(i, seed) * 2.2) * (hash(i + 9, seed) > 0.5 ? 1 : -1), s0, s1 });
      if (kd > 0 && L > 18 && wid >= 3.5 && hash(seed + i * 3, 5) < 0.75 * kd) {
        const rx = clamp(wid * 0.34, 1.1, 3.2) * (0.8 + hash(i, seed + 11) * 0.5);
        this.knots.push({ s: s0 + 7 + hash(i, seed + 4) * Math.max(1, L - 14), a: wid * (0.32 + hash(i, seed + 5) * 0.36), rx, ry: rx * (0.5 + hash(i, seed + 6) * 0.2), dead: hash(i, seed + 8) > 0.6 });
      }
      if (kd > 0 && L > 60 && wid >= 3.5 && hash(seed + i, 41) > 0.5) {
        const rx = clamp(wid * 0.22, 0.8, 2);
        this.knots.push({ s: s0 + L * (0.15 + hash(i, seed + 14) * 0.7), a: wid * (0.25 + hash(i, seed + 15) * 0.5), rx, ry: rx * 0.6, dead: false });
      }
      if (o.splits !== false && L > 14 && wid >= 3) {
        const n = Math.floor(this.f(s0 + 1, wid * (0.35 + hash(i, seed + 21) * 0.3)) / this.sp);
        if (hash(seed + i, 23) > 0.35) this.splits.push([s0, s0 + 3 + hash(i, 24) * Math.min(9, L * 0.25), n]);
        const n2 = Math.floor(this.f(s1 - 1, wid * (0.3 + hash(i, seed + 25) * 0.4)) / this.sp);
        if (hash(seed + i, 26) > 0.6) this.splits.push([s1 - 2 - hash(i, 27) * Math.min(7, L * 0.2), s1, n2]);
      }
      if (o.fix !== false && L > 10 && wid >= 3) {
        const kind = hash(seed + i, 33) > 0.55 ? 1 : 0;
        const fa = wid * 0.5 + (wid >= 6 ? (hash(i, 34) - 0.5) * wid * 0.3 : 0);
        if (i > 0) this.fix.push([s0 + 2.6, fa, kind]);
        if (i < bounds.length - 2) this.fix.push([s1 - 2.6, fa, hash(seed + i, 35) > 0.8 ? 2 : kind]);
      }
    }
  }
  /** the ring field: its contours are the growth rings seen on the face */
  f(s: number, a: number): number {
    let v = a + 0.5 * Math.sin(s / 21 + this.seed) + 0.28 * Math.sin(s / 7.7 + this.seed * 1.7) + 0.12 * Math.sin(s / 3.1 + this.seed * 3.1);
    for (const c of this.cath) if (s >= c.s0 && s < c.s1) { const u = (s - c.c) / Math.max(8, (c.s1 - c.s0) * 0.5); v += c.k * u * u * this.wid * 0.35; }
    // knots push the rings apart: the grain flows round them
    for (const k of this.knots) {
      const g = Math.exp(-(((s - k.s) / (k.rx * 2.4)) ** 2));
      if (g < 0.01) continue;
      v -= g * k.ry * 2.2 * Math.tanh((a - k.a) / (k.ry * 0.9));
    }
    return v;
  }
  plankAt(s: number) { let i = 0; for (const x of this.seams) if (s >= x) i++; return i; }
  /**
   * the wood's tone offset at (s, a) (texel centre; e = one texel in UI px): growth-ring lines and bands, knots,
   * splits, seams with their lit end grain. ~ -4 .. +2.
   */
  at(s: number, a: number, e: number): number {
    const sp = this.sp;
    const g = this.f(s, a) / sp, g2 = this.f(s, a + e) / sp;
    const n = Math.floor(g), fr = g - n;
    let t = 0;
    const pl = this.plankAt(s);
    // each plank sits a touch lighter / darker than its neighbours
    t += [0, 0.45, -0.4, 0.2, -0.25][(pl + Math.floor(this.seed)) % 5];
    t += 0.35 * Math.sin(s / 33 + this.seed * 2);
    // earlywood (pale, wide) and latewood (dark, narrow) bands; a ring line where the field crosses a contour
    if (n !== Math.floor(g2)) t -= 1.7;
    else if (fr > 0.7) t -= 0.75;
    else if (fr < 0.22) t += 0.35;
    // splits: a ring line opened into a crack, its lower lip catching light
    for (const [s0, s1, ring] of this.splits) {
      if (s < s0 || s > s1) continue;
      const taper = Math.min(s - s0, s1 - s) / Math.max(0.1, s1 - s0);
      if (n !== Math.floor(g2) && Math.floor(g2) === ring + 1) { t = -4; break; }
      if (taper > 0.25 && Math.floor(g) === ring + 1 && Math.floor(this.f(s, a - e) / sp) === ring) { t = -3.2; break; }
      if (Math.floor(g) === ring + 1 && Math.floor(this.f(s, a - 2 * e) / sp) === ring) { t += 1.3; break; }
    }
    // knots: a dark, slightly sunk eye in concentric rings; its far (lower-right) wall catches the light; a dead knot
    // has a black rim where it has shrunk from the wood
    for (const k of this.knots) {
      const u = (s - k.s) / k.rx, v = (a - k.a) / k.ry, q = u * u + v * v;
      if (q > 1.4) continue;
      if (q < 1) {
        const r = Math.sqrt(q);
        let kt = -1.4 - (1 - r) * 1.8;
        if (Math.floor(r * 3.2) !== Math.floor(Math.sqrt(((s - k.s) / k.rx) ** 2 + ((a + e - k.a) / k.ry) ** 2) * 3.2)) kt -= 0.9;
        if (r > 0.55 && u + v > 0.5) kt += 1.9;
        if (k.dead && r > 0.82) kt = -4.2;
        t = kt;
      } else t -= 0.9;     // the dark halo where the rings crowd in
    }
    // butt seams: the joint, the left plank's end rolling down into it, the right plank's worn end grain catching
    // the light (a thin cut face with its own tight arcs)
    for (const x of this.seams) {
      const ds = s - x;
      if (ds > -0.9 && ds < 0.6) {
        if (ds < -0.45) t = Math.min(t, -1.2);
        else if (ds < e * 1.01) t = -4.5;
        else {
          const rr = Math.hypot((ds + 3) * 0.8, a - this.wid * 0.62);
          t = 1.6 - (Math.floor(rr / 0.55) % 2 ? 0.9 : 0);
        }
      }
    }
    return t;
  }
}

// ------------------------------------------------------------------ rope
/**
 * a 3-strand laid rope from (ax, ay) to (bx, by) (UI px), wd UI px thick: each strand a lit bulge twisting round with
 * dark crevices between them and fibres along it, the whole rope shaded as a cylinder lit from the top-left, an ink
 * rim, a soft cast shadow down-right. `ok` limits where it may paint (texel coords). `dim` darkens it (tones).
 */
export function rope(px: Px, d: number, ax: number, ay: number, bx: number, by: number, wd: number, o: { dim?: number; ok?: (X: number, Y: number) => boolean; shadow?: boolean; R?: C[]; cap?: boolean; phase?: number } = {}) {
  const R = o.R ?? M.rope, dim = o.dim ?? 0;
  const L = Math.hypot(bx - ax, by - ay) || 1, dx = (bx - ax) / L, dy = (by - ay) / L, nx = -dy, ny = dx;
  const hw = wd / 2, pitch = wd * 1.15, ph = o.phase ?? 0;
  // light from the top-left (and a little from the front)
  const lx = -0.55, ly = -0.7, lz = 0.45;
  const ok = o.ok ?? (() => true);
  const x0 = Math.floor((Math.min(ax, bx) - wd - 1) * d), x1 = Math.ceil((Math.max(ax, bx) + wd + 1) * d);
  const y0 = Math.floor((Math.min(ay, by) - wd - 1) * d), y1 = Math.ceil((Math.max(ay, by) + wd + 1) * d);
  const e = 1 / d;
  const inRope = (X: number, Y: number) => {
    const ux = (X + 0.5) / d - ax, uy = (Y + 0.5) / d - ay;
    const s = ux * dx + uy * dy, t = ux * nx + uy * ny;
    const capR = o.cap === false ? 0 : hw;
    if (s < -capR * 0.3 || s > L + capR * 0.3) return null;
    if (Math.abs(t) > hw) return null;
    return { s, t: t / hw };
  };
  if (o.shadow !== false) for (let Y = y0; Y <= y1; Y++) for (let X = x0; X <= x1; X++) {
    if (inRope(X, Y) || !ok(X, Y) || !px.a(X, Y)) continue;
    const sx = Math.round(0.9 * d), sy = Math.round(1.1 * d);
    if (inRope(X - sx, Y - sy)) px.shade(X, Y, 0.62);
  }
  for (let Y = y0; Y <= y1; Y++) for (let X = x0; X <= x1; X++) {
    const q = inRope(X, Y);
    if (!q || !ok(X, Y)) continue;
    const { s, t } = q;
    // the rim: an ink edge one texel in from the rope's outline
    if (Math.abs(t) > 1 - e / hw * 1.05) { px.set(X, Y, lerpC(M.ink, R[0], 0.5)); continue; }
    // strands: the lay crosses the rope at a slant; three strands per pitch
    const p = (s / pitch + t * 0.42 + ph) * 3;
    const u = p - Math.floor(p), st = ((Math.floor(p) % 3) + 3) % 3;
    // cylinder light across the rope
    const cz = Math.sqrt(Math.max(0, 1 - t * t));
    const dif = t * (nx * lx + ny * ly) + cz * lz;
    let tn = 3.2 + dif * 3.6 - dim;
    // each strand bulges: lit on its leading side, falling into the crevice
    tn += Math.cos((u - 0.38) * Math.PI) * 1.5 - 0.3;
    if (u < 0.07 || u > 0.93) tn -= 2.6;
    // fibres along the strand: fine darker lines, broken, and a lit fibre on the crown
    const v = (s - t * hw * 2.2) / 0.9;
    const fib = (st * 7 + Math.floor(v)) % 5;
    if ((Math.abs(u - 0.62) < e / pitch * 1.6 && fib !== 2) || (Math.abs(u - 0.8) < e / pitch * 1.4 && fib < 3)) tn -= 1;
    else if (Math.abs(u - 0.3) < e / pitch * 1.4 && fib > 1) tn += 0.8;
    px.set(X, Y, tone(R, tn));
  }
}

/** frayed fibres splaying out from a rope end at (x, y) running (dx, dy) (UI px) */
export function fray(px: Px, d: number, x: number, y: number, dx: number, dy: number, wd: number, len: number, R: C[] = M.rope) {
  const nx = -dy, ny = dx;
  const n = Math.max(4, Math.round(wd * 2.2));
  for (let i = 0; i < n; i++) {
    const off = (i / (n - 1) - 0.5) * wd * 0.9, spread = (i / (n - 1) - 0.5) * 0.7, L = len * (0.6 + hash(i, 77) * 0.5);
    const steps = Math.ceil(L * d);
    for (let k = 0; k < steps; k++) {
      const f = k / d;
      const X = (x + dx * f + nx * (off + spread * f + Math.sin(f * 1.7 + i) * 0.25)) * d, Y = (y + dy * f + ny * (off + spread * f + Math.sin(f * 1.7 + i) * 0.25)) * d;
      px.set(X, Y, R[clamp(Math.round(5 - (f / L) * 2 + (i % 3 === 0 ? 1 : 0) - (i % 4 === 1 ? 2 : 0)), 1, R.length - 1)]);
    }
  }
}

// ------------------------------------------------------------------ metal
/**
 * polished curved metal banding: v 0 = the edge facing the light, 1 = the far edge. Lit rim, a bright specular band,
 * a falling mid, the dark core, reflected light from below, a dark far rim. Returns a tone on a 10-tone ramp.
 */
export function metal(v: number): number {
  if (v < 0.07) return 6.5;
  if (v < 0.16) return 9;
  if (v < 0.26) return 8;
  if (v < 0.4) return 6.6;
  if (v < 0.52) return 5;
  if (v < 0.66) return 3;
  if (v < 0.76) return 2.2;
  if (v < 0.88) return 4.2;
  return 1.6;
}
/** a flat brushed plate's tone at v (0 top .. 1 bottom): a soft sky reflection on top, darkening downward */
export function flatMetal(v: number): number { return v < 0.12 ? 7.6 : v < 0.3 ? 6.8 : v < 0.6 ? 5.8 : v < 0.85 ? 5 : 4.3; }

/** a domed rivet (r UI px) at (cx, cy) UI px: ink rim, lit cap with a specular dot, shadow down-right */
export function rivetHD(px: Px, d: number, cx: number, cy: number, r: number, R: C[] = M.brass, o: { verd?: boolean } = {}) {
  const x0 = Math.floor((cx - r - 1) * d), x1 = Math.ceil((cx + r + 1.5) * d), y0 = Math.floor((cy - r - 1) * d), y1 = Math.ceil((cy + r + 1.5) * d);
  for (let Y = y0; Y <= y1; Y++) for (let X = x0; X <= x1; X++) {
    const u = ((X + 0.5) / d - cx) / r, v = ((Y + 0.5) / d - cy) / r, q = u * u + v * v;
    const us = u - 0.55 / r * 1.2, vs = v - 0.7 / r * 1.2;
    if (q > 1) { if (us * us + vs * vs <= 1 && px.a(X, Y)) px.shade(X, Y, 0.55); continue; }
    if (q > 0.78) { px.set(X, Y, lerpC(M.ink, R[1], 0.4)); continue; }
    const nz = Math.sqrt(1 - q), dif = -0.55 * u - 0.7 * v + 0.45 * nz;
    let t = 2 + dif * 6.5;
    if ((u + 0.35) ** 2 + (v + 0.4) ** 2 < 0.06) t = 9.5;
    if (o.verd && q > 0.5 && u + v > 0.6) { px.set(X, Y, tone(M.verd, 2 + dif * 3)); continue; }
    px.set(X, Y, tone(R, t));
  }
}
/** a slotted screw head (r UI px): a domed head, a slot cut at angle ang, verdigris in the slot */
export function screwHD(px: Px, d: number, cx: number, cy: number, r: number, ang: number, R: C[] = M.brass) {
  rivetHD(px, d, cx, cy, r, R);
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const x0 = Math.floor((cx - r) * d), x1 = Math.ceil((cx + r) * d), y0 = Math.floor((cy - r) * d), y1 = Math.ceil((cy + r) * d);
  for (let Y = y0; Y <= y1; Y++) for (let X = x0; X <= x1; X++) {
    const u = (X + 0.5) / d - cx, v = (Y + 0.5) / d - cy;
    if (u * u + v * v > (r * 0.78) ** 2) continue;
    const across = -u * sa + v * ca;
    const hw = Math.max(0.5 / d, r * 0.16);
    if (Math.abs(across) <= hw) px.set(X, Y, across < 0 ? M.ink : tone(M.verd, 1));
    else if (across > hw && across <= hw + 1 / d) px.set(X, Y, R[8]);
  }
}
/** a square iron nail head (s UI px) with a rust bloom and a rust run down the wood */
export function nailHD(px: Px, d: number, cx: number, cy: number, s = 1.6, run = 3) {
  const h = s / 2;
  // the rust run: a narrow stain bleeding down from the head, fading
  for (let Y = Math.floor((cy + h) * d); Y < (cy + h + run) * d; Y++) for (let X = Math.floor((cx - h * 0.8) * d); X <= (cx + h * 0.6) * d; X++) {
    const k = ((Y + 0.5) / d - cy - h) / run, w = h * (0.9 - k * 0.6);
    if (Math.abs((X + 0.5) / d - cx + 0.1) > w) continue;
    const c = px.get(X, Y);
    if (px.a(X, Y)) px.set(X, Y, lerpC(c, lerpC(M.rust[2], M.rust[1], k), 0.55 * (1 - k)));
  }
  // a rust bloom round the head
  for (let Y = Math.floor((cy - h - 0.6) * d); Y <= (cy + h + 0.6) * d; Y++) for (let X = Math.floor((cx - h - 0.6) * d); X <= (cx + h + 0.6) * d; X++) {
    const u = Math.abs((X + 0.5) / d - cx), v = Math.abs((Y + 0.5) / d - cy);
    if (Math.max(u, v) > h && Math.max(u, v) <= h + 0.55 && px.a(X, Y)) px.mix(X, Y, M.rust[1], 0.45);
  }
  for (let Y = Math.floor((cy - h) * d); Y < (cy + h) * d; Y++) for (let X = Math.floor((cx - h) * d); X < (cx + h) * d; X++) {
    const u = ((X + 0.5) / d - cx) / h, v = ((Y + 0.5) / d - cy) / h;
    // a hammered pyramid head: four facets, lit top-left
    const t = u + v < 0 ? (u < v ? 5.4 : 4.6) : (u < v ? 3 : 2.2);
    // an ink edge on the shaded bottom / right sides only (a lit rim on the top / left)
    const lim = 1 - 1.5 / (h * d);
    const edge = (u > lim || v > lim) && h * d > 2.5;
    px.set(X, Y, edge ? M.iron[0] : tone(M.iron, t + (u < -lim || v < -lim ? 1 : 0)));
  }
  px.shade(Math.round((cx + h) * d), Math.round((cy + h) * d), 0.5);
}
/** a wooden peg end (r UI px): pale end grain with a ring, a dark gap round it; or an empty peg hole */
export function pegHD(px: Px, d: number, cx: number, cy: number, r: number, empty = false) {
  const x0 = Math.floor((cx - r - 0.6) * d), x1 = Math.ceil((cx + r + 0.6) * d), y0 = Math.floor((cy - r - 0.6) * d), y1 = Math.ceil((cy + r + 0.6) * d);
  for (let Y = y0; Y <= y1; Y++) for (let X = x0; X <= x1; X++) {
    const u = ((X + 0.5) / d - cx) / r, v = ((Y + 0.5) / d - cy) / r, q = Math.sqrt(u * u + v * v);
    if (q > 1.25) continue;
    if (!px.a(X, Y)) continue;
    if (q > 1) { if (u + v < 0) px.shade(X, Y, 0.8); else px.mix(X, Y, M.wood[8], 0.35); continue; }
    if (empty) { px.set(X, Y, q > 0.7 && u + v > 0.2 ? M.wood[4] : q > 0.7 ? M.ink : M.wood[0]); continue; }
    if (q > 0.84) { px.set(X, Y, M.wood[1]); continue; }
    const rr = Math.hypot(u + 0.25, v + 0.1);
    px.set(X, Y, tone(M.end, 5.2 - u * 0.8 - v * 0.8 - (Math.floor(rr * 3) % 2 ? 1 : 0)));
  }
}

// ------------------------------------------------------------------ sea life
/**
 * an acorn barnacle seen from above at (cx, cy), radius r UI px: six ridged wall plates round a cone (each plate lit
 * by its slope toward the light, dark sutures between), growth lines, the diamond opening with its two beak plates
 * (tergum / scutum) lit on the far lip, an ink rim and a cast shadow. open 0..1 opens the beak (cirri flick out).
 */
export function barnacle(px: Px, d: number, cx: number, cy: number, r: number, seed = 0, o: { ok?: (X: number, Y: number) => boolean } = {}) {
  const ok = o.ok ?? ((X: number, Y: number) => px.a(X, Y) > 0);
  const x0 = Math.floor((cx - r - 1.5) * d), x1 = Math.ceil((cx + r + 1.5) * d), y0 = Math.floor((cy - r - 1.5) * d), y1 = Math.ceil((cy + r + 1.5) * d);
  const rot = seed * 0.9;
  const rad = (ang: number) => r * (1 + 0.08 * Math.sin(ang * 6 + rot) + 0.05 * Math.sin(ang * 2 + seed));
  for (let Y = y0; Y <= y1; Y++) for (let X = x0; X <= x1; X++) {
    if (!ok(X, Y)) continue;
    const u = (X + 0.5) / d - cx, v = (Y + 0.5) / d - cy;
    const us = u - 0.7, vs = v - 0.9, rs = Math.hypot(us, vs);
    if (Math.hypot(u, v) > rad(Math.atan2(v, u)) && rs < rad(Math.atan2(vs, us))) px.shade(X, Y, 0.55);
  }
  for (let Y = y0; Y <= y1; Y++) for (let X = x0; X <= x1; X++) {
    if (!ok(X, Y)) continue;
    const u = (X + 0.5) / d - cx, v = (Y + 0.5) / d - cy;
    const ang = Math.atan2(v, u), R0 = rad(ang), q = Math.hypot(u, v) / R0;
    if (q > 1) continue;
    if (q > 1 - 0.9 / (R0 * d)) { px.set(X, Y, lerpC(M.ink, M.barn[1], 0.35)); continue; }
    const op = 0.36;
    if (q < op) {
      // the opening: dark, with the beak plates meeting in a slit along a diagonal
      const a2 = u * 0.7 - v * 0.7, b2 = u * 0.7 + v * 0.7;
      const inBeak = Math.abs(a2) / (op * R0) + Math.abs(b2) / (op * R0 * 0.55) < 0.95;
      if (!inBeak) { px.set(X, Y, M.barn[0]); continue; }
      const slit = Math.abs(b2) < 0.55 / d + R0 * 0.025;
      px.set(X, Y, slit ? M.ink : tone(M.barn, b2 > 0 ? 3.6 - a2 * 2 : 5.2 - a2 * 2));
      continue;
    }
    // the cone wall: slope faces outward, so its light is the dot of the radial direction with the light
    const nx = u / (q * R0 + 1e-6), ny = v / (q * R0 + 1e-6);
    const lit = -0.6 * nx - 0.75 * ny;
    let t = 4 + lit * 2.6 + (1 - q) * 0.8;
    // the lip round the opening is the highest, palest ring
    if (q < op + 0.12) t += 1.4 - (lit < 0 ? 1.6 : 0);
    // sutures between the six plates
    const pa = ((ang + rot) / (Math.PI / 3)) % 1, pf = (pa + 1) % 1;
    if (pf < 0.06 || pf > 0.97) t -= 2.2;
    // radial ribs and concentric growth lines
    if (Math.abs(Math.sin((ang + rot) * 18)) < 0.18 && q > 0.55) t -= 0.9;
    if (Math.floor(q * 5.5) !== Math.floor((q + 1 / (R0 * d)) * 5.5) && q > 0.5) t -= 0.7;
    px.set(X, Y, tone(M.barn, t));
  }
}
/** a calcareous tube worm: a chalky tube along points (UI px), its open mouth at the end with a red fan peeking out */
export function tubeWorm(px: Px, d: number, pts: [number, number][], w = 0.9, o: { ok?: (X: number, Y: number) => boolean } = {}) {
  const ok = o.ok ?? ((X: number, Y: number) => px.a(X, Y) > 0);
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    rope(px, d, ax, ay, bx, by, w * 2, { R: M.worm, ok, phase: i * 0.37, shadow: true });
  }
  const [ex, ey] = pts[pts.length - 1];
  for (let Y = Math.floor((ey - w * 1.3) * d); Y <= (ey + w * 1.3) * d; Y++) for (let X = Math.floor((ex - w * 1.3) * d); X <= (ex + w * 1.3) * d; X++) {
    const q = Math.hypot((X + 0.5) / d - ex, (Y + 0.5) / d - ey) / (w * 1.15);
    if (q > 1 || !ok(X, Y)) continue;
    px.set(X, Y, q > 0.7 ? M.worm[4] : q > 0.45 ? M.coral[3] : M.coral[1]);
  }
}
/** an encrusting sponge blob (r UI px): soft orange lumps, lit tops, dark pores (oscula) on a lattice */
export function sponge(px: Px, d: number, cx: number, cy: number, r: number, seed = 0, o: { ok?: (X: number, Y: number) => boolean } = {}) {
  const ok = o.ok ?? ((X: number, Y: number) => px.a(X, Y) > 0);
  const lumps: [number, number, number][] = [[0, 0, 1]];
  for (let i = 0; i < 4; i++) { const a = seed + i * 1.7; lumps.push([Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.45, 0.55 + hash(i, seed) * 0.3]); }
  const inside = (u: number, v: number) => { let best = -1; for (const [lx, ly, lr] of lumps) { const q = Math.hypot(u - lx, v - ly) / (r * lr); if (q < 1) best = Math.max(best, 1 - q); } return best; };
  for (let Y = Math.floor((cy - r * 1.6) * d); Y <= (cy + r * 1.6) * d; Y++) for (let X = Math.floor((cx - r * 1.8) * d); X <= (cx + r * 1.8) * d; X++) {
    if (!ok(X, Y)) continue;
    const u = (X + 0.5) / d - cx, v = (Y + 0.5) / d - cy;
    const h = inside(u, v);
    if (h < 0) { if (inside(u - 0.6, v - 0.7) > 0) px.shade(X, Y, 0.6); continue; }
    if (h < 0.9 / (r * d)) { px.set(X, Y, M.sponge[0]); continue; }
    const hl = inside(u + 0.3, v + 0.35), lit = h - hl;
    let t = 2.6 + h * 2.4 + lit * 5;
    const pu = u * 1.6, pv = v * 1.6, cell = Math.floor(pu) * 7 + Math.floor(pv) * 13;
    if (Math.hypot(pu - Math.floor(pu) - 0.5, pv - Math.floor(pv) - 0.5) < 0.18 && cell % 3 !== 0) t = 0.6;
    px.set(X, Y, tone(M.sponge, t));
  }
}
/** a kelp gas bladder (pneumatocyst): an amber sphere at (cx, cy), r UI px, glossy */
export function bladder(px: Px, d: number, cx: number, cy: number, r: number, o: { free?: boolean } = {}) {
  for (let Y = Math.floor((cy - r - 1) * d); Y <= (cy + r + 1.2) * d; Y++) for (let X = Math.floor((cx - r - 1) * d); X <= (cx + r + 1.2) * d; X++) {
    if (!o.free && !px.a(X, Y)) continue;
    const u = ((X + 0.5) / d - cx) / r, v = ((Y + 0.5) / d - cy) / r, q = u * u + v * v;
    if (q > 1) { if ((u - 0.5) ** 2 + (v - 0.6) ** 2 < 1 && px.a(X, Y)) px.shade(X, Y, 0.6); continue; }
    if (q > 0.8) { px.set(X, Y, M.bladder[0]); continue; }
    const nz = Math.sqrt(1 - q), dif = -0.5 * u - 0.65 * v + 0.55 * nz;
    let t = 1.6 + dif * 3.6;
    if (v > 0.35 && u > -0.2) t += 1.2;                      // light passing through, glowing in the lower body
    if ((u + 0.38) ** 2 + (v + 0.42) ** 2 < 0.05) t = 5.4;
    px.set(X, Y, tone(M.bladder, t));
  }
}
/**
 * a translucent kelp blade along a centre line (UI px points): width swells and tapers with a ruffled margin, a darker
 * midrib with a lit side, the blade back-lit gold-green where thin and olive where folded, an ink rim, a cast shadow
 */
export function kelpHD(px: Px, d: number, pts: [number, number][], w: number, o: { ok?: (X: number, Y: number) => boolean; free?: boolean; R?: C[] } = {}) {
  const K = o.R ?? M.kelp;
  const ok = o.ok ?? ((X: number, Y: number) => (o.free ? px.in(X, Y) : px.a(X, Y) > 0));
  const n = pts.length;
  if (n < 2) return;
  let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
  for (const [x, y] of pts) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
  const acc = new Map<number, { k: number; t: number; side: number }>();
  const W = px.w;
  // sample the blade: for every texel near the path, the nearest segment gives (k along, t across)
  const segs = pts.slice(0, -1).map(([ax, ay], i) => { const [bx, by] = pts[i + 1]; const L = Math.hypot(bx - ax, by - ay) || 1e-3; return { ax, ay, dx: (bx - ax) / L, dy: (by - ay) / L, L, k0: i / (n - 1), k1: (i + 1) / (n - 1) }; });
  const half = (k: number) => w / 2 * Math.min(1, k * 5 + 0.25) * (k > 0.7 ? Math.max(0.12, (1 - k) / 0.3) : 1) * (1 + 0.14 * Math.sin(k * 31));
  for (let Y = Math.floor((miny - w) * d); Y <= (maxy + w) * d; Y++) for (let X = Math.floor((minx - w) * d); X <= (maxx + w) * d; X++) {
    const ux = (X + 0.5) / d, uy = (Y + 0.5) / d;
    let best = 1e9, bk = 0, bt = 0;
    for (const sg of segs) {
      const s = clamp((ux - sg.ax) * sg.dx + (uy - sg.ay) * sg.dy, 0, sg.L), qx = sg.ax + sg.dx * s, qy = sg.ay + sg.dy * s;
      const dd = Math.hypot(ux - qx, uy - qy);
      if (dd < best) { best = dd; bk = sg.k0 + (sg.k1 - sg.k0) * (s / sg.L); bt = (ux - qx) * -sg.dy + (uy - qy) * sg.dx; }
    }
    const hw = half(bk);
    if (best > hw + 1 / d) continue;
    acc.set(Y * W + X, { k: bk, t: bt / Math.max(0.3, hw), side: best > hw ? 1 : 0 });
  }
  const has = (X: number, Y: number) => acc.has(Y * W + X);
  for (const [key, c] of acc) {
    const X = key % W, Y = Math.floor(key / W);
    if (!ok(X, Y)) continue;
    const sx = X + Math.round(0.8 * d), sy = Y + Math.round(1 * d);
    if (!has(sx, sy) && ok(sx, sy) && px.a(sx, sy)) px.shade(sx, sy, 0.66);
  }
  for (const [key, c] of acc) {
    const X = key % W, Y = Math.floor(key / W);
    if (!ok(X, Y)) continue;
    if (c.side) { px.set(X, Y, K[0]); continue; }
    const at = Math.abs(c.t);
    // translucent: thin margins glow, the body is deeper; the left margin catches the light
    let t = 4.2 + (at > 0.6 ? 1.6 : 0) + (c.t < -0.45 ? 1.2 : 0) - (c.t > 0.5 ? 1 : 0);
    if (at < 0.14) t = 2.4;                                    // the midrib
    else if (c.t < 0 && at < 0.26) t = 6.2;                   // its lit side
    // ruffled margin: dark folds across the edge every so often
    if (at > 0.7 && Math.sin(c.k * 70) > 0.6) t -= 2;
    // side veins slanting off the midrib
    if (at > 0.2 && at < 0.65 && Math.abs(((c.k * 40 - at * 1.4) % 1 + 1) % 1 - 0.5) < 0.07) t -= 1;
    px.set(X, Y, tone(K, t));
  }
}

// ------------------------------------------------------------------ water and paper
/**
 * dark water behind glass into the texel rect: depth bands with soft wavy borders, tapering light shafts, a glass
 * reflection (two soft streaks in the top-left), ambient occlusion where the frame overhangs it (deepest in the
 * corners), a sand floor with ripples, pebbles and grass silhouettes on big ones
 */
export function waterHD(px: Px, d: number, X0: number, Y0: number, TW: number, TH: number, o: { big?: boolean; shadow?: number; alpha?: number; inside?: (X: number, Y: number) => boolean } = {}) {
  const A = o.alpha ?? 255, WA = M.water, sh = o.shadow ?? 2.4;
  const IW = TW / d, IH = TH / d;
  const floor = !!o.big && IH > 44;
  const crest = (u: number) => IH - 5.5 + Math.sin(u / 15) * 1.4 + Math.sin(u / 6.3 + 1) * 0.6;
  const shafts: [number, number, number][] = o.big ? [[0.18, 9, 0.75], [0.46, 6, 0.55], [0.74, 11, 0.85]] : IW > 30 ? [[0.3, Math.max(3, IW * 0.12), 0.8]] : [];
  const SW = M.sand.map((c) => lerpC(c, WA[4], 0.32));
  for (let Y = Y0; Y < Y0 + TH; Y++) for (let X = X0; X < X0 + TW; X++) {
    if (o.inside && !o.inside(X, Y)) continue;
    const u = (X - X0 + 0.5) / d, v = (Y - Y0 + 0.5) / d;
    const wv = Math.sin(u / 11 + v * 0.02) * 1.2 + Math.sin(u / 4.1 + 2) * 0.35;
    let t = v + wv < IH * 0.12 ? 6 : v + wv < IH * 0.38 ? 5 : v + wv < IH * 0.7 ? 4 : 3;
    for (const [fx, w, fl] of shafts) {
      const L = Math.min(IH * fl, 46 + fl * 30); if (v >= L) continue;
      const c = fx * IW + v * 0.42, hw = (w / 2) * (1 - v / L);
      const dd = Math.abs(u - c);
      if (dd <= hw) { t += v < IH * 0.1 && dd < hw * 0.5 ? 2 : 1; break; }
    }
    if (o.big || IW > 40) {
      const s = u + v, s1 = IW * 0.08 + 2;
      if (v < IH * 0.5 && u < IW * 0.4 && ((s > s1 && s < s1 + 1.2) || (s > s1 + 2.6 && s < s1 + 4.8))) t = Math.max(t + 2, 7) + (s > s1 + 3.4 && s < s1 + 4 ? 1 : 0);
    }
    let c: C = tone(WA, t);
    if (floor) {
      const cr = crest(u);
      if (v >= cr) {
        const dd = v - cr;
        c = dd < 0.6 ? SW[5] : dd < 1.4 ? SW[4] : dd < 2.4 ? SW[3] : SW[2];
        const rp = ((u + dd * 3 + 64) % 11 + 11) % 11;
        if (dd >= 2 && rp < 1.6) c = SW[1]; else if (dd >= 2 && rp < 2.3) c = SW[4];
      }
    }
    // the frame's cast shadow and ambient occlusion in the corners
    const ao = Math.max(0, 1 - Math.min(u, v) / sh) * 0.65 + Math.max(0, 1 - Math.hypot(u, v) / (sh * 2.2)) * 0.3
      + Math.max(0, 1 - Math.hypot(IW - u, v) / (sh * 1.6)) * 0.25 + Math.max(0, 1 - Math.hypot(u, IH - v) / (sh * 1.6)) * 0.25;
    if (ao > 0.02) c = lerpC(c, WA[0], Math.min(0.85, Math.round(ao * 4) / 4));
    px.set(X, Y, c, A);
  }
  if (floor) {
    // dark grass silhouettes and pebbles on the sand
    for (const [fx, nb, hgt] of [[0.86, 4, 9], [0.33, 3, 6]] as const) {
      const gx = IW * fx;
      for (let b = 0; b < nb; b++) {
        const bx = gx + b * 1.8, by = crest(bx) - 0.3;
        for (let i = 0; i < (hgt - b * 1.5) * d; i++) {
          const f = i / d;
          const xx = bx + Math.sin(f * 0.4 + b) * 0.8 + f * 0.12 * (b - 1);
          for (let k = 0; k < Math.max(1, Math.round(0.8 * d * (1 - f / hgt))); k++) px.set(X0 + Math.round(xx * d) + k, Y0 + Math.round((by - f) * d), f < 2 ? WA[1] : WA[2], A);
        }
      }
    }
    for (const fx of [0.12, 0.62]) {
      const cx = IW * fx, cy = crest(cx) + 0.4, rx = 2.3, ry = 1.2;
      for (let Y = Math.floor((cy - ry) * d); Y <= (cy + ry) * d; Y++) for (let X = Math.floor((cx - rx) * d); X <= (cx + rx) * d; X++) {
        const uu = ((X + 0.5) / d - cx) / rx, vv = ((Y + 0.5) / d - cy) / ry, q = uu * uu + vv * vv;
        if (q > 1) continue;
        px.set(X0 + X, Y0 + Y, tone(WA, 4.5 - uu * 1.2 - vv * 1.6 + (q > 0.7 ? -1 : 0)), A);
      }
    }
  }
}

/**
 * pressed seaweed paper into the texel rect: a cream-olive sheet with laid fibres (thin, wandering, broken), short
 * cross fibres, green flecks, a darker tide-marked WET EDGE all round (with the dried tide line just inside it), the
 * frame's cast shadow, and on request a curling bottom-right corner showing the back of the sheet
 */
export function paperHD(px: Px, d: number, X0: number, Y0: number, TW: number, TH: number, o: { shadow?: number; base?: number; inside?: (X: number, Y: number) => boolean; curl?: boolean; wet?: number; back?: C } = {}) {
  const P = M.paper, PW = M.paperWet, base = o.base ?? 7, sh = o.shadow ?? 2.2, wet = o.wet ?? 2.6;
  const IW = TW / d, IH = TH / d, e = 1 / d;
  const curlR = o.curl ? clamp(Math.min(IW, IH) * 0.14, 4, 9) : 0;
  const ok = (X: number, Y: number) => X >= X0 && Y >= Y0 && X < X0 + TW && Y < Y0 + TH && (!o.inside || o.inside(X, Y));
  // fibre lattice: long laid fibres every ~2.3 UI px of height, wandering, broken into runs
  const fibre = (u: number, v: number) => {
    const row = Math.floor(v / 2.3), off = hash(row, 3) * 2.3;
    const yy = row * 2.3 + off * 0.6 + Math.sin(u / (6 + hash(row, 9) * 5) + row) * 0.45;
    if (Math.abs(v - yy) > e * 0.55) return 0;
    const run = Math.floor((u + hash(row, 4) * 30) / (5 + hash(row, 5) * 6));
    const h = hash(run, row + 17);
    return h > 0.72 ? -1 : h > 0.42 ? (h > 0.66 ? 2 : 1) : 0;
  };
  for (let Y = Y0; Y < Y0 + TH; Y++) for (let X = X0; X < X0 + TW; X++) {
    if (!ok(X, Y)) continue;
    const u = (X - X0 + 0.5) / d, v = (Y - Y0 + 0.5) / d;
    // the curl: past the fold line in the bottom-right corner the paper is lifted away (its back shows, darker)
    if (curlR) {
      const cu = IW - u, cv = IH - v, f = cu + cv;
      if (f < curlR) { if (o.back) px.set(X, Y, o.back); else px.set(X, Y, [0, 0, 0], 0); continue; }
    }
    let t = base;
    const fb = fibre(u, v);
    if (fb === 1) t -= 0.9; else if (fb === 2) t -= 1.6; else if (fb === -1) t += 0.7;
    // short cross fibres on a sparse lattice
    const cu = Math.floor(u / 7), cvv = Math.floor(v / 5);
    if (hash(cu, cvv + 50) > 0.7) {
      const fx = cu * 7 + hash(cu, cvv) * 4, fy = cvv * 5 + hash(cvv, cu) * 3, sl = hash(cu + 1, cvv) > 0.5 ? 0.6 : -0.6;
      const lu = u - fx;
      if (lu > 0 && lu < 2.2 && Math.abs(v - fy - lu * sl) < e * 0.55) t -= 1;
    }
    // green flecks of pressed weed
    const gu = Math.floor(u / 13), gv = Math.floor(v / 9);
    let fleck = false;
    if (hash(gu + 40, gv + 40) < 0.45) {
      const fx = gu * 13 + 3 + hash(gu, gv + 7) * 7, fy = gv * 9 + 2 + hash(gu + 7, gv) * 5;
      if (Math.abs(v - fy - (u - fx) * 0.4) < 0.45 && u > fx && u < fx + 1.6) fleck = true;
    }
    // the wet edge: within `wet` UI px of the sheet's edge it is soaked darker, a tide line marks its inner limit
    const de = Math.min(u, v, IW - u, IH - v) + Math.sin(u / 5.3 + v / 4.1) * 0.5 + Math.sin(u / 1.9) * 0.18;
    let wk = 0;
    if (de < wet) wk = 1 - de / wet * 0.6;
    const tide = Math.abs(de - wet) < e * 0.75;
    let c: C = tone2(P, PW, t - (wk > 0 ? 0.6 + wk * 0.8 : 0), wk > 0 ? 0.55 + wk * 0.4 : 0);
    if (tide) c = tone(PW, base - 2.2);
    if (fleck) c = lerpC(c, M.kelp[2], 0.55);
    // the frame's cast shadow / AO
    const ao = Math.max(0, 1 - Math.min(u, v) / sh) * 0.55 + Math.max(0, 1 - Math.hypot(u, v) / (sh * 2)) * 0.25;
    if (ao > 0.05) c = lerpC(c, P[1], Math.round(ao * 4) / 5);
    px.set(X, Y, c);
  }
  // the curled corner: the back of the sheet folded over, lit along its rolled edge, casting a shadow under it
  if (curlR) {
    for (let Y = Y0; Y < Y0 + TH; Y++) for (let X = X0; X < X0 + TW; X++) {
      if (!ok(X, Y)) continue;
      const u = (X - X0 + 0.5) / d, v = (Y - Y0 + 0.5) / d, cu = IW - u, cv = IH - v, f = cu + cv;
      // the folded flap is the mirror of the missing corner across the fold line, rolled a little
      if (f >= curlR && f < curlR * 1.9 && cu < curlR * 1.25 && cv < curlR * 1.25 && Math.abs(cu - cv) < (curlR * 1.9 - f) * 0.9) {
        const k = (f - curlR) / (curlR * 0.9);
        px.set(X, Y, tone(PW, k < 0.18 ? 8 : k > 0.85 ? 3 : 6.2 - k * 2.2));
      } else if (f >= curlR * 1.9 && f < curlR * 1.9 + 1.4 && cu < curlR * 1.3 && cv < curlR * 1.3) px.shade(X, Y, 0.78);
      else if (f < curlR && f > curlR - 1.4) { if (o.back) px.shade(X, Y, 0.6); else px.set(X, Y, [0, 0, 0], 70); }
    }
  }
}

// ------------------------------------------------------------------ the current UI density
let curD = 1;
/** PixelUI.begin() records its canvas density here, so painters without a PixelUI at hand (plates) match it */
export function setUiDensity(d: number) { curD = Math.max(1, Math.min(6, Math.round(d))); }
export function uiDensity() { return curD; }
