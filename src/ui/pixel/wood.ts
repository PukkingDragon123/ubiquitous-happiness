// v8g "WOOD": the one material set of the whole UI, hand-painted pixel art at ONE texel per UI px (the UI canvas
// blows it up by whole numbers with nearest filtering, on the same grid as the Alagard text). Every pixel is placed
// by rule from hue-shifted ramps (warm honey lights, cool plum / indigo shadows): no gradients, no noise, no dither.
// Painted once per size and cached (LRU within a texel budget): nothing here runs per frame.
//
//   planks          warm oak beams: a lit top (or left) edge and a shaded underside, long grain streaks that wander
//                   and bend round knots (dark heart, ringed, a lit lip on the top-left), worn ends
//   dark boards     the content wells: quiet stained walnut boards, faint seams, a soft painted pool of light from
//                   the top-left and the frame's shadow falling across them
//   paint           a coat of paint over a plank (buttons, signs): the grain ghosts through, the edges chip back to
//                   bare wood, a couple of rubbed spots
//   iron / brass    corner straps with domed rivets and a rust run, nail heads; brass only for the small accents
//   rope            twisted two-strand rope (hanging signs, lashings, dividers)
//   parchment       tooltips, labels and pages: deckled edges, a dog-eared corner, tacked on
//
// All painters take sizes in UI px and return a canvas tagged with its UI size (hd.ts tagUi), so PixelUI.img and
// PixelUI.frame draw it at that size.
import { tagUi } from './hd';

export type C = [number, number, number];
export const hx = (s: string): C => { const v = parseInt(s.replace('#', ''), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const ramp = (...s: string[]) => s.map(hx);
/** a deterministic 0..1 from integers (where a knot / chip / nail goes: placed by rule, the same every time) */
export const hs = (a: number, b = 0) => { let n = (a * 374761393 + b * 668265263) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
const clampI = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

// ------------------------------------------------------------------ palette
/** the kit's hue-shifted ramps, dark -> light */
export const W = {
  ink: hx('#170d14'),
  /** warm oak planks: plum shadow -> honey light (10) */
  oak: ramp('#1f1119', '#321b22', '#4a2729', '#64362f', '#7f4a36', '#9b623f', '#b57c4b', '#cc985b', '#e1b674', '#f3d69c'),
  /** stained walnut for the content wells: cool, quiet (8) */
  walnut: ramp('#120c12', '#1a1219', '#231920', '#2d2027', '#382830', '#443139', '#523d41', '#634b4b'),
  /** sea-worn teal-stained boards (the second well tone: maps, codes, blueprints) (8) */
  sea: ramp('#081016', '#0c1820', '#112129', '#162b33', '#1d363d', '#264248', '#315155', '#406464'),
  /** birch / bone: keycaps, light pegs (7) */
  birch: ramp('#2a1b19', '#574034', '#86694f', '#b09270', '#d1b78f', '#e9d6b0', '#faf0d6'),
  /** parchment (8) */
  parch: ramp('#3e2a22', '#6a4d3a', '#94744f', '#b89766', '#d4b884', '#e6d1a1', '#f2e3bd', '#fbf2da'),
  rope: ramp('#22130d', '#42280f', '#674218', '#906228', '#b6853a', '#d5a955', '#eecb84'),
  iron: ramp('#0e0b10', '#1c181e', '#2d282e', '#423b40', '#5c5355', '#7e7470', '#a99f96'),
  brass: ramp('#2c1508', '#542f0c', '#825114', '#ad7820', '#d0a034', '#ebc95a', '#fff0a6'),
  rust: ramp('#35110a', '#5e2210', '#8a3816', '#b65622'),
  // paints (8 each, dark -> light)
  green: ramp('#0e1d1a', '#142d22', '#1d4229', '#2b5c2f', '#3f7836', '#5b963e', '#86b752', '#bcd97a'),
  red: ramp('#220b17', '#3d1020', '#601a27', '#88262c', '#ad3a32', '#cc5a3c', '#e4844f', '#f5b27a'),
  teal: ramp('#0a1522', '#10253a', '#173a4c', '#1f525c', '#2c6d6e', '#438a80', '#6aac98', '#a2d2b6'),
  ochre: ramp('#24120a', '#43240b', '#6a3d0e', '#925a14', '#b87a1e', '#d79d32', '#ecc25a', '#fbe39a'),
  cream: ramp('#3a2620', '#68503e', '#957b5d', '#b9a07a', '#d6c099', '#e9d9b5', '#f5ebcf', '#fdf7e6'),
  slate: ramp('#0f1118', '#1b1f2a', '#2a303c', '#3c4350', '#535b67', '#6f7781', '#959ba2', '#c2c4c2'),
  /** dust motes / wood chips */
  dust: hx('#e8d2a4'),
};
export type Ramp = C[];

/** text colours that sit on the kit */
export const WOOD_TEXT = {
  /** light words on dark wood */
  text: '#f6ead0', textDim: '#bfa98a',
  /** dark ink on parchment / cream paint */
  ink: '#2a160c', inkDim: '#6e4e34',
  /** a big carved heading over the scene: cream with a warm under-tone, an ink outline */
  heading: { font: 'big' as const, color: '#fbf0d2', color2: '#e1b674', outline: '#1f1119', shadow: '#000000' },
  /** a small warm label (section heads on dark wood) */
  label: { font: 'small' as const, color: '#e1b674', shadow: '#0d0910' },
  /** words painted on a sign board */
  word: { font: 'big' as const, color: '#2a160c', shadow: '#f5ebcf' },
};

// ------------------------------------------------------------------ cache
const cache = new Map<string, HTMLCanvasElement>();
let texels = 0;
/** painted canvases, LRU within a texel budget (mobile friendly) */
export function woodCached(key: string, fn: () => HTMLCanvasElement): HTMLCanvasElement {
  let c = cache.get(key);
  if (c) { cache.delete(key); cache.set(key, c); return c; }
  c = fn(); cache.set(key, c); texels += c.width * c.height;
  while ((texels > 10e6 || cache.size > 1600) && cache.size > 1) {
    const k = cache.keys().next().value as string, old = cache.get(k)!;
    cache.delete(k); texels -= old.width * old.height;
  }
  return c;
}

// ------------------------------------------------------------------ the pixel buffer
/** a 1x canvas painted per pixel */
export class Pix {
  readonly w: number; readonly h: number; readonly D: Uint8ClampedArray;
  constructor(w: number, h: number) { this.w = Math.max(1, Math.round(w)); this.h = Math.max(1, Math.round(h)); this.D = new Uint8ClampedArray(this.w * this.h * 4); }
  in(x: number, y: number) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  set(x: number, y: number, c: C, a = 255) {
    x |= 0; y |= 0; if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4; this.D[i] = c[0]; this.D[i + 1] = c[1]; this.D[i + 2] = c[2]; this.D[i + 3] = a;
  }
  a(x: number, y: number) { x |= 0; y |= 0; return this.in(x, y) ? this.D[(y * this.w + x) * 4 + 3] : 0; }
  get(x: number, y: number): C { const i = ((y | 0) * this.w + (x | 0)) * 4; return [this.D[i], this.D[i + 1], this.D[i + 2]]; }
  clear(x: number, y: number) { if (this.in(x, y)) this.D[((y | 0) * this.w + (x | 0)) * 4 + 3] = 0; }
  /** recolour a painted pixel */
  over(x: number, y: number, c: C) { if (this.a(x, y)) this.set(x, y, c, this.a(x, y)); }
  rect(x: number, y: number, w: number, h: number, c: C, a = 255) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c, a); }
  /** darken a painted pixel toward the ink (k 0..1) with a cool shift: a cast shadow */
  shadow(x: number, y: number, k = 0.35) {
    const al = this.a(x, y); if (!al || al < 255) return;
    const c = this.get(x, y);
    this.set(x, y, [Math.round(c[0] * (1 - k)), Math.round(c[1] * (1 - k)), Math.round(c[2] * (1 - k * 0.7))], al);
  }
  /** the 43% black drop-shadow pixel used under pieces sitting on the scene */
  drop(x: number, y: number) { if (!this.a(x, y)) this.set(x, y, [0, 0, 0], 110); }
  /** stamp another buffer at (x, y) (opaque pixels only) */
  blit(src: Pix, x: number, y: number) {
    for (let j = 0; j < src.h; j++) for (let i = 0; i < src.w; i++) { const k = (j * src.w + i) * 4; if (src.D[k + 3] === 255) this.set(x + i, y + j, [src.D[k], src.D[k + 1], src.D[k + 2]]); }
  }
  done(): HTMLCanvasElement {
    const cv = document.createElement('canvas'); cv.width = this.w; cv.height = this.h;
    const c = cv.getContext('2d')!;
    const img = c.createImageData(this.w, this.h); img.data.set(this.D); c.putImageData(img, 0, 0);
    return tagUi(cv, this.w, this.h);
  }
}
export const tone = (r: Ramp, t: number): C => r[clampI(Math.round(t), 0, r.length - 1)];

// ------------------------------------------------------------------ planks
export interface PlankOpts {
  ramp?: Ramp;
  /** the body tone (index into the ramp) */
  base?: number;
  seed?: number;
  /** grain runs up / down (posts) instead of across */
  vertical?: boolean;
  /** lit leading edge + shaded trailing edge (rows across the grain) */
  bevel?: boolean;
  /** knots per 100 px of length (0: none) */
  knots?: number;
  /** grain contrast in tones (1 subtle .. 2 strong) */
  grain?: number;
  /** extra tone per pixel (panel lighting): (x, y) in buffer px -> tone offset */
  light?: (x: number, y: number) => number;
  /** paint only where this says so */
  clip?: (x: number, y: number) => boolean;
  /** worn ends: the last columns along the grain a tone darker */
  ends?: boolean;
}
interface Knot { u: number; v: number; ru: number; rv: number }
/** the grain + knot field of a plank: tone offset at (u along, v across) */
function grainField(L: number, T: number, seed: number, knotsPer100: number, contrast: number) {
  const n = Math.max(1, Math.round(T / 3.4));
  const lines = Array.from({ length: n }, (_, k) => ({
    v: ((k + 0.5) / n) * T + (hs(k, seed) - 0.5) * 1.2,
    a: 0.4 + hs(k + 7, seed) * 0.8, f: 0.012 + hs(k + 3, seed) * 0.022, ph: hs(k + 5, seed) * 6.28,
    seg: 26 + Math.floor(hs(k + 11, seed) * 46), off: Math.floor(hs(k + 13, seed) * 40),
    light: hs(k + 17, seed) < 0.3,
  }));
  const knots: Knot[] = [];
  const nk = Math.floor((L / 100) * knotsPer100 + hs(seed, 99) * 0.8);
  for (let i = 0; i < nk; i++) {
    const u = 10 + hs(i, seed + 31) * Math.max(1, L - 20), v = 2.5 + hs(i, seed + 37) * Math.max(0, T - 6);
    knots.push({ u, v, ru: 2.5 + Math.floor(hs(i, seed + 41) * 2.5), rv: T >= 9 ? 1.8 : T >= 7 ? 1.4 : 1.1 });
  }
  return (u: number, v: number): number => {
    // knots: a dark heart, a dark ring, a lit lip on the top-left side
    for (const k of knots) {
      const du = (u - k.u) / k.ru, dv = (v - k.v) / k.rv, d = du * du + dv * dv;
      if (d < 1.9) {
        if (d < 0.35) return -3;
        if (d < 0.95) return -2;
        if (d < 1.9) return du + dv < -0.3 ? 1 : -1;
      }
    }
    for (const l of lines) {
      if ((Math.floor((u + l.off) / l.seg) + l.off) % 4 === 3) continue;
      let lv = l.v + Math.sin(u * l.f + l.ph) * l.a;
      // the grain bends round the knots
      for (const k of knots) { const g = Math.exp(-Math.pow((u - k.u) / (k.ru * 2.2), 2)); lv += (lv >= k.v ? 1 : -1) * g * (k.rv + 1.4); }
      if (Math.round(lv) === v) return l.light ? Math.ceil(contrast * 0.6) : -contrast;
    }
    return 0;
  };
}
/** paint a plank into (x0, y0, w, h) (see PlankOpts) */
export function plank(p: Pix, x0: number, y0: number, w: number, h: number, o: PlankOpts = {}) {
  const R = o.ramp ?? W.oak, base = o.base ?? 5, seed = o.seed ?? 1;
  const vert = !!o.vertical, L = vert ? h : w, T = vert ? w : h;
  const gf = grainField(L, T, seed, o.knots ?? 1, o.grain ?? 1);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + i, y = y0 + j;
    if (o.clip && !o.clip(x, y)) continue;
    const u = vert ? j : i, v = vert ? i : j;
    let t = base;
    if (o.bevel !== false) {
      // a rounded beam: a bright lit edge, a lit shoulder, the body, a shaded shoulder, a dark edge
      if (T >= 6) { if (v === 0) t += 3; else if (v === 1) t += 1; else if (v === T - 2) t -= 1; else if (v === T - 1) t -= 2; }
      else { if (v === 0) t += 2; else if (v === T - 1) t -= 2; }
    }
    if (v > (T >= 6 ? 1 : 0) && v < T - 1) t += gf(u, v);
    if (o.ends && (u === 0 || u === L - 1)) t -= 1;
    if (o.light) t += o.light(x, y);
    p.set(x, y, tone(R, t));
  }
}

/**
 * a coat of paint over the face (x0, y0, w, h): the body tone, a lit top row and left column, a shaded bottom row and
 * right column, the grain ghosting through, and chips at the edges back to bare wood (plank tones) with a rubbed spot
 * or two. `chips` = how many (placed by rule from `seed`).
 */
export function paintFace(p: Pix, x0: number, y0: number, w: number, h: number, P: Ramp, o: { base?: number; seed?: number; chips?: number; wood?: Ramp; grain?: boolean; rounded?: boolean } = {}) {
  const base = o.base ?? 4, seed = o.seed ?? 3, Wd = o.wood ?? W.oak;
  const inside = (i: number, j: number) => !(o.rounded && ((i === 0 || i === w - 1) && (j === 0 || j === h - 1)));
  // brush streaks: a few long horizontal strokes, lighter in the upper half, darker in the lower (placed by rule)
  const streaks: [number, number, number, number][] = [];
  if (o.grain !== false && h >= 7) {
    const ns = Math.max(1, Math.round(w / 24));
    for (let k = 0; k < ns; k++) {
      const len = 5 + Math.floor(hs(k, seed + 21) * Math.min(22, w * 0.4)), sx = 2 + Math.floor(hs(k, seed + 23) * Math.max(1, w - 4 - len));
      const sy = 2 + Math.floor(hs(k, seed + 25) * Math.max(1, h - 5));
      streaks.push([sx, sy, len, sy < h / 2 ? 1 : -1]);
    }
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (!inside(i, j)) continue;
    let t = base;
    // a soft painted roundness: lit top rows, a lit left column, shaded bottom rows and right column
    if (j === 0) t += 2; else if (j === 1 && h >= 7) t += 1;
    if (i === 0 && j > 0) t += 1;
    if (j === h - 1) t -= 2; else if (j === h - 2 && h >= 9) t -= 1;
    if (i === w - 1 && j > 0) t -= 1;
    if (j > 1 && j < h - 2 && i > 0 && i < w - 1) for (const [sx, sy, len, d] of streaks) if (j === sy && i >= sx && i < sx + len) { t += d; break; }
    p.set(x0 + i, y0 + j, tone(P, t));
  }
  // chips: worn notches along the rim back to the bare plank (a lit wood fleck, the paint's shadow lip beside it).
  // The first two always sit at corners (where paint wears first), the rest along the edges
  const n = o.chips ?? Math.max(1, Math.round((w + h) / 26));
  for (let k = 0; k < n; k++) {
    let side = Math.floor(hs(k, seed) * 4);
    const len = 2 + Math.floor(hs(k + 3, seed) * (side < 2 ? 3 : 2)), dep = hs(k + 5, seed) < 0.5 ? 2 : 1;
    const along = side < 2 ? w : h;
    let at = 2 + Math.floor(hs(k + 9, seed) * Math.max(1, along - 4 - len));
    if (k === 0) { side = hs(seed, 41) < 0.5 ? 0 : 2; at = 0; }
    if (k === 1 && n > 2) { side = hs(seed, 43) < 0.5 ? 1 : 3; at = Math.max(0, (side < 2 ? w : h) - len); }
    for (let a = 0; a < len; a++) for (let d = 0; d < dep; d++) {
      if (d === 1 && (a === 0 || a === len - 1)) continue;
      let i = 0, j = 0;
      if (side === 0) { i = at + a; j = d; } else if (side === 1) { i = at + a; j = h - 1 - d; } else if (side === 2) { i = d; j = at + a; } else { i = w - 1 - d; j = at + a; }
      if (!inside(i, j) || i < 0 || j < 0 || i >= w || j >= h) continue;
      p.set(x0 + i, y0 + j, tone(Wd, side === 0 || side === 2 ? 7 : 5));
      // the paint's lip just inside the chip: dark on the lit side (the edge of the paint casts it), lit opposite
      const li = side === 2 ? i + 1 : side === 3 ? i - 1 : i, lj = side === 0 ? j + 1 : side === 1 ? j - 1 : j;
      if (d === dep - 1 && lj >= 0 && lj < h && li >= 0 && li < w && inside(li, lj)) p.set(x0 + li, y0 + lj, tone(P, side === 0 || side === 2 ? base - 2 : base + 2));
    }
  }
}

// ------------------------------------------------------------------ metal
/** a nail head at (x, y): 2 px (iron / brass) with a lit pixel and a cast shadow down-right */
export function nail(p: Pix, x: number, y: number, M: Ramp = W.iron, big = false) {
  if (big) {
    // a 3 x 3 domed rivet in a 1 px dark ring
    const m = [[-1, 3, 3, -1], [3, 6, 4, 2], [3, 4, 3, 1], [-1, 2, 1, -1]];
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const t = m[j][i]; if (t >= 0) p.set(x + i, y + j, tone(M, t)); }
    p.set(x + 1, y + 1, tone(M, 6));
    for (const [i, j] of [[4, 1], [4, 2], [3, 3], [1, 4], [2, 4]]) p.shadow(x + i, y + j, 0.4);
    return;
  }
  p.set(x, y, tone(M, 5)); p.set(x + 1, y, tone(M, 3)); p.set(x, y + 1, tone(M, 3)); p.set(x + 1, y + 1, tone(M, 1));
  p.shadow(x + 2, y + 1, 0.35); p.shadow(x + 1, y + 2, 0.35); p.shadow(x + 2, y + 2, 0.3);
}

/**
 * a blackened-iron corner strap (an L with arrow-cut ends, like a strap hinge) on the corner (cx, cy) of a frame;
 * sx / sy = +1 / -1 point the arms into the frame. arm = length, S = strap width. Rivets at the corner and near each
 * tip (brass on the top corners), a rust run bleeding down the wood from the lower one.
 */
export function strap(p: Pix, cx: number, cy: number, sx: 1 | -1, sy: 1 | -1, arm: number, S = 3, rivet: Ramp = W.iron) {
  const M = W.iron;
  // the L in local coords (i along x into the frame, j along y into the frame); the arm ends taper to a point
  const inL = (i: number, j: number) => {
    if (i < 0 || j < 0) return false;
    const tip = (len: number, across: number) => { const k = len - (arm - 3); return k < 0 ? true : across >= k && across < S - k; };
    if (j < S && i < arm && tip(i, j)) return true;
    if (i < S && j < arm && tip(j, i)) return true;
    return false;
  };
  const X = (i: number) => (sx > 0 ? cx + i : cx - 1 - i), Y = (j: number) => (sy > 0 ? cy + j : cy - 1 - j);
  const has = (x: number, y: number) => { const i = sx > 0 ? x - cx : cx - 1 - x, j = sy > 0 ? y - cy : cy - 1 - y; return inL(i, j); };
  // a cast shadow down-right of the strap onto the wood
  for (let j = 0; j <= arm + 1; j++) for (let i = 0; i <= arm + 1; i++) {
    const x = X(i), y = Y(j);
    if (has(x, y)) continue;
    if (has(x - 1, y - 1) || (has(x - 1, y) && has(x, y - 1))) p.shadow(x, y, 0.42);
  }
  for (let j = 0; j < arm; j++) for (let i = 0; i < arm; i++) {
    if (!inL(i, j)) continue;
    const x = X(i), y = Y(j);
    // screen-space exposed faces
    const up = !has(x, y - 1), lf = !has(x - 1, y), dn = !has(x, y + 1), rt = !has(x + 1, y);
    let t = 3;
    if (up || lf) t = 5;
    if (dn || rt) t = 2;
    if ((up || lf) && (dn || rt)) t = 3;
    if ((up && lf)) t = 6;
    p.set(x, y, tone(M, t));
  }
  // the ink edge round it (over the wood)
  for (let j = -1; j <= arm; j++) for (let i = -1; i <= arm; i++) {
    if (inL(i, j)) continue;
    if (!(inL(i + 1, j) || inL(i - 1, j) || inL(i, j + 1) || inL(i, j - 1))) continue;
    const x = X(i), y = Y(j);
    if (p.a(x, y)) p.set(x, y, W.ink);
  }
  // rivets: 2 x 2 domed heads
  const rv = (i: number, j: number) => {
    const x0 = Math.min(X(i), X(i + 1)), y0 = Math.min(Y(j), Y(j + 1));
    p.set(x0, y0, tone(rivet, 6)); p.set(x0 + 1, y0, tone(rivet, 4)); p.set(x0, y0 + 1, tone(rivet, 4)); p.set(x0 + 1, y0 + 1, tone(rivet, 1));
  };
  if (S >= 3) {
    const m = Math.floor((S - 2) / 2);
    rv(m, m); rv(arm - 5 - m, m); rv(m, arm - 5 - m);
    // a rust run: two pixels bleeding from under the vertical arm's rivet, down the wood
    if (sy > 0) { const x = X(m + 1), y = Y(arm); if (p.a(x, y)) p.set(x, y, tone(W.rust, 2)); if (p.a(x, y + 1)) p.set(x, y + 1, tone(W.rust, 1)); }
  }
}

// ------------------------------------------------------------------ rope
/** twisted rope along a pixel path (2 px wide), strand tones alternating every 2 px, a dark core between strands */
export function ropeLine(p: Pix, x0: number, y0: number, x1: number, y1: number, R: Ramp = W.rope) {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  const horiz = Math.abs(x1 - x0) >= Math.abs(y1 - y0);
  for (let s = 0; s <= n; s++) {
    const x = Math.round(x0 + ((x1 - x0) * s) / n), y = Math.round(y0 + ((y1 - y0) * s) / n);
    const ph = s % 4;
    // two pixels across: the lit strand and the shaded one swap every 2 px (a twist)
    const a = ph < 2 ? 5 : 3, b = ph < 2 ? 2 : 4;
    if (horiz) { p.set(x, y, tone(R, a)); p.set(x, y + 1, tone(R, b)); if (ph === 1 || ph === 3) p.set(x, y + (ph === 1 ? 1 : 0), tone(R, 1)); }
    else { p.set(x, y, tone(R, a)); p.set(x + 1, y, tone(R, b)); if (ph === 1 || ph === 3) p.set(x + (ph === 1 ? 1 : 0), y, tone(R, 1)); }
  }
}

// ------------------------------------------------------------------ parchment
/** parchment into (x0, y0, w, h): deckled edge, a soft light from the top-left, a dog-eared lower-right corner */
export function parchment(p: Pix, x0: number, y0: number, w: number, h: number, o: { seed?: number; ear?: boolean; edge?: boolean; base?: number; fold?: boolean } = {}) {
  const P = W.parch, seed = o.seed ?? 7, base = o.base ?? 5, edge = o.edge !== false;
  const notch = (k: number, len: number) => hs(k, seed) < 0.16 && k > 2 && k < len - 3;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (edge) {
      if ((i === 0 || i === w - 1) && (j === 0 || j === h - 1)) continue;
      if ((j === 0 && notch(i, w)) || (j === h - 1 && notch(i + 50, w)) || (i === 0 && notch(j + 100, h)) || (i === w - 1 && notch(j + 150, h))) continue;
    }
    let t = base;
    // the light: the paper lifts a little at its top-left edges (a lit band), the far edges in shade; one soft
    // horizontal fold across the middle (a crease line with its lit lip)
    if (i <= 2 || j <= 2) t += 1;
    if (i >= w - 3 || j >= h - 3) t -= 1;
    const fy = Math.round(h * 0.56);
    if (o.fold && h >= 30 && w >= 40 && i > 2 && i < w - 3) { if (j === fy) t -= 1; else if (j === fy + 1) t += 1; }
    if (edge) {
      const e = Math.min(i, j, w - 1 - i, h - 1 - j);
      if (e === 0) t = j === 0 || i === 0 ? base - 2 : base - 3;
    }
    p.set(x0 + i, y0 + j, tone(P, t));
  }
  // the deckle: a darker pixel inward of every notch
  if (edge) for (let i = 0; i < w; i++) { if (notch(i, w)) p.set(x0 + i, y0 + 1, tone(P, base - 2)); if (notch(i + 50, w)) p.set(x0 + i, y0 + h - 2, tone(P, base - 3)); }
  if (edge) for (let j = 0; j < h; j++) { if (notch(j + 100, h)) p.set(x0 + 1, y0 + j, tone(P, base - 2)); if (notch(j + 150, h)) p.set(x0 + w - 2, y0 + j, tone(P, base - 3)); }
  if (o.ear && w >= 16 && h >= 12) {
    // a dog-eared corner: the fold lit, its underside showing
    const E = 4;
    for (let j = 0; j < E; j++) for (let i = 0; i < E; i++) {
      const x = x0 + w - E + i, y = y0 + h - E + j;
      if (i + j > E - 1) p.clear(x, y);
      else if (i + j === E - 1) p.set(x, y, tone(P, 2));
      else if (i + j >= E - 2) p.set(x, y, tone(P, 7));
    }
  }
}

// ------------------------------------------------------------------ helpers for frames
/** outline the painted shape: every clear pixel touching a painted one (4-way) becomes ink */
export function outline(p: Pix, c: C = W.ink) {
  const mark: number[] = [];
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    if (p.a(x, y)) continue;
    if (p.a(x + 1, y) === 255 || p.a(x - 1, y) === 255 || p.a(x, y + 1) === 255 || p.a(x, y - 1) === 255) mark.push(x, y);
  }
  for (let k = 0; k < mark.length; k += 2) p.set(mark[k], mark[k + 1], c);
}
/** the dark-wood content well (x0, y0, w, h): stained boards, faint seams, the painted light and the frame's shadow */
export function darkBoards(p: Pix, x0: number, y0: number, w: number, h: number, o: { ramp?: Ramp; seed?: number; boardH?: number; shade?: number; base?: number; vertical?: boolean } = {}) {
  const R = o.ramp ?? W.walnut, seed = o.seed ?? 11, base = o.base ?? 3, sh = o.shade ?? 2;
  const bh = o.boardH ?? 22;
  // board seams at varied spacing
  const seams: number[] = [];
  const span = o.vertical ? w : h;
  for (let s = bh + Math.floor(hs(seed, 3) * 6); s < span - 6; s += bh - 3 + Math.floor(hs(seams.length, seed) * 8)) seams.push(s);
  const fields = [0, ...seams].map((s, k) => ({ s, gf: grainField(o.vertical ? h : w, (seams[k] ?? span) - s, seed + k * 13, 0.35, 1) }));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const a = o.vertical ? i : j, b = o.vertical ? j : i;
    let t = base;
    let k = 0; while (k + 1 < fields.length && a >= fields[k + 1].s) k++;
    const f = fields[k], v = a - f.s;
    if (hs(k, seed + 61) < 0.3) t -= 1;
    if (k > 0 && v === 0) t -= 2;
    else if (k > 0 && v === 1) t += 1;
    else { const g = f.gf(b, v); if (g) t += g > 0 ? 1 : -1; }
    // the frame's shadow over the top and left edges
    if (j < sh) t -= sh - j; if (i < sh - 1) t -= sh - 1 - i;
    if (j === h - 1 || i === w - 1) t += 1;
    p.set(x0 + i, y0 + j, tone(R, t));
  }
}

// ------------------------------------------------------------------ the big frame
export type Inset = 'walnut' | 'sea' | 'parch' | 'none';
export interface FrameSpec {
  inset?: Inset;
  /** beam widths [l, t, r, b] */
  pad?: [number, number, number, number];
  /** iron straps on the corners (default on when the beams are 6 px or more) */
  straps?: boolean;
  /** nails along the beams */
  nails?: boolean;
  /** rope lashings on the two top corners instead of straps */
  lash?: boolean;
  seed?: number;
  /** the beam wood */
  ramp?: Ramp;
  /** how far the rails run past the posts (px; default 2 on big frames) */
  overhang?: number;
}
/**
 * a wooden frame, w x h UI px: four oak beams (the top and bottom run the full width over the posts), each with its
 * grain and knots, lit from the top-left (the top beam brightest, the right and bottom in shade); an ink outline;
 * the opening (walnut / sea-stained boards or parchment) sunk under the beams with their shadow across it; iron
 * corner straps, nails along the beams.
 */
export function woodFrame(w: number, h: number, o: FrameSpec = {}): HTMLCanvasElement {
  w = Math.max(8, Math.round(w)); h = Math.max(8, Math.round(h));
  const p = new Pix(w, h);
  const [pl, pt, pr, pb] = o.pad ?? [8, 8, 8, 8];
  const seed = o.seed ?? (w * 7 + h * 13);
  const R = o.ramp ?? W.oak;
  const m = Math.min(pl, pt, pr, pb);
  // big frames: the rails run past the posts (a crate-built silhouette), the posts stand in from the sides
  const ov = o.overhang ?? (m >= 7 && w >= 60 && h >= 50 ? 2 : 0);
  const ix = pl, iy = pt, iw = w - pl - pr, ih = h - pt - pb;
  // the opening first (its shadow is painted into it)
  if (o.inset === 'parch') {
    parchment(p, ix, iy, iw, ih, { seed, edge: false, base: 5 });
    for (let i = 0; i < iw; i++) { p.set(ix + i, iy, tone(W.parch, 2)); p.set(ix + i, iy + 1, tone(W.parch, 3)); if (ih > 3) p.set(ix + i, iy + 2, tone(W.parch, 4)); }
    for (let j = 0; j < ih; j++) { p.set(ix, iy + j, tone(W.parch, 2)); p.set(ix + 1, iy + j, tone(W.parch, j < 2 ? 3 : 4)); }
  } else if (o.inset !== 'none') darkBoards(p, ix, iy, iw, ih, { ramp: o.inset === 'sea' ? W.sea : W.walnut, seed: seed + 5, shade: m >= 6 ? 3 : 2 });
  // the beams: the posts first, the rails over them
  plank(p, ov, pt - 1, pl - ov, h - pt - pb + 2, { ramp: R, base: 5, seed: seed + 1, vertical: true, knots: 0.9 });
  plank(p, w - pr, pt - 1, pr - ov, h - pt - pb + 2, { ramp: R, base: 4, seed: seed + 2, vertical: true, knots: 0.9 });
  plank(p, 0, 0, w, pt, { ramp: R, base: 5, seed: seed + 3, knots: 0.8, ends: true });
  plank(p, 0, h - pb, w, pb, { ramp: R, base: 4, seed: seed + 4, knots: 0.8, ends: true });
  // the rails' corners rounded off
  for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) p.clear(x, y);
  // the ink outline: every painted pixel on the shape's edge
  inkEdge(p);
  // the opening's lip: an ink cut on the top / left (the beams cast it), the lower / right lip catching the light
  if (iw > 2 && ih > 2) {
    for (let i = -1; i <= iw; i++) { p.set(ix + i, iy - 1, W.ink); p.set(ix + i, iy + ih, tone(R, 7)); }
    for (let j = -1; j <= ih; j++) { p.set(ix - 1, iy + j, W.ink); p.set(ix + iw, iy + j, tone(R, 6)); }
    p.set(ix - 1, iy + ih, W.ink); p.set(ix + iw, iy - 1, W.ink);
  }
  // nails along the rails and posts, clear of the straps and the middle (where a title sign goes)
  if (o.nails !== false && m >= 5) {
    const step = 44, ny = Math.floor(pt / 2) - 1, by = h - pb + Math.floor(pb / 2) - 1;
    for (let x = 30; x < w - 30; x += step) {
      const jx = x + Math.floor(hs(x, seed) * 6) - 3;
      if (Math.abs(jx - w / 2) > 36) nail(p, jx, ny);
      nail(p, jx + Math.floor(hs(x, seed + 1) * 4) - 2, by);
    }
    const nx = ov + Math.floor((pl - ov) / 2) - 1, rx = w - pr + Math.floor((pr - ov) / 2) - 1;
    for (let y = 32; y < h - 30; y += step) { nail(p, nx, y); nail(p, rx, y + 3); }
  }
  // corner straps (brass rivets up top) or rope lashings
  if ((o.straps ?? m >= 6) && w >= 40 && h >= 30) {
    const arm = Math.min(Math.round(m * 2.4), Math.floor(Math.min(w, h) / 3)), S = m >= 8 ? 4 : 3;
    if (o.lash) { lashing(p, 0, 0, 1, pt, pl); lashing(p, w, 0, -1, pt, pr); }
    else { strap(p, 0, 0, 1, 1, arm, S, W.brass); strap(p, w, 0, -1, 1, arm, S, W.brass); }
    strap(p, 0, h, 1, -1, arm, S); strap(p, w, h, -1, -1, arm, S);
  }
  return p.done();
}

/** ink the outer edge of the painted shape: every painted pixel with an unpainted (or out-of-buffer) 4-neighbour */
export function inkEdge(p: Pix, c: C = W.ink) {
  const mark: number[] = [];
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    if (p.a(x, y) !== 255) continue;
    if (p.a(x + 1, y) !== 255 || p.a(x - 1, y) !== 255 || p.a(x, y + 1) !== 255 || p.a(x, y - 1) !== 255) mark.push(x, y);
  }
  for (let k = 0; k < mark.length; k += 2) p.set(mark[k], mark[k + 1], c);
}

/** a rope lashing over a frame's top corner: three diagonal wraps crossing the joint */
function lashing(p: Pix, cx: number, cy: number, sx: 1 | -1, T: number, P: number) {
  const x0 = sx > 0 ? cx + 1 : cx - P - 1, S = Math.max(T, P) + 2;
  for (let k = 0; k < 3; k++) {
    const o = k * 3 - 1;
    const ax = sx > 0 ? x0 + o : cx - 2 - o;
    ropeLine(p, ax, cy + 1, ax + sx * (S - 3), cy + S - 2);
  }
  void P;
}

// ------------------------------------------------------------------ cards, wells, paper
/** a slimmer card: a B px oak rim round a walnut / sea / parchment face (sub-panels, speech bubbles, tags) */
export function woodCard(w: number, h: number, inset: Inset = 'walnut', B = 4, seed = 3): HTMLCanvasElement {
  w = Math.max(8, Math.round(w)); h = Math.max(8, Math.round(h));
  return woodFrame(w, h, { inset, pad: [B, B, B, B], straps: false, nails: B >= 5 && w >= 120, seed: seed + w * 3 + h });
}
/** parchment card (tooltips, labels): a deckled edge, an ink rim, a dog-ear and two tacks */
export function woodPaper(w: number, h: number, o: { tacks?: boolean; seed?: number } = {}): HTMLCanvasElement {
  w = Math.max(6, Math.round(w)); h = Math.max(6, Math.round(h));
  const p = new Pix(w, h);
  parchment(p, 0, 0, w, h, { seed: o.seed ?? (w + h * 5), ear: w >= 30 && h >= 18, fold: h >= 40 && h <= 130 });
  if ((o.tacks ?? true) && w >= 28 && h >= 14) { nail(p, 3, 2, W.iron); nail(p, w - 5, 2, W.iron); }
  return p.done();
}
/**
 * a recessed well: walnut / sea boards or parchment sunk into the wood: a dark cut edge on the top / left (the
 * shadow), a lit lip on the bottom / right. slot = a small cubby (inventory cells); hover warms it; on = a painted
 * ochre rim (the chosen one).
 */
export function woodWell(w: number, h: number, kind: 'walnut' | 'sea' | 'parch' | 'slot' = 'walnut', state: 'off' | 'hover' | 'on' = 'off'): HTMLCanvasElement {
  w = Math.max(4, Math.round(w)); h = Math.max(4, Math.round(h));
  const p = new Pix(w, h);
  const slot = kind === 'slot';
  const R = kind === 'sea' ? W.sea : W.walnut;
  if (kind === 'parch') parchment(p, 1, 1, w - 2, h - 2, { edge: false, base: 5, seed: w * 3 + h });
  else if (slot) {
    // a cubby: two dark tones, the back wall lit a little from the top-left, the shadow under the top lip
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      let t = 3;
      if (j <= 2 || i <= 1) t = 1; else if (j === 3 || i === 2) t = 2;
      if ((i + j) / (w + h) > 0.75) t = 2;
      p.set(i, j, tone(R, state === 'hover' ? t + 1 : t));
    }
  } else darkBoards(p, 1, 1, w - 2, h - 2, { ramp: R, seed: w + h * 7, boardH: Math.max(14, Math.min(26, Math.round(h / 3))), shade: 2 });
  // the rim: a dark cut top / left, a lit lip bottom / right (light from the top-left)
  const lip = state === 'on' ? W.ochre : W.oak;
  for (let i = 0; i < w; i++) { p.set(i, 0, W.ink); p.set(i, h - 1, tone(lip, state === 'on' ? 6 : 6)); }
  for (let j = 0; j < h; j++) { p.set(0, j, W.ink); p.set(w - 1, j, tone(lip, state === 'on' ? 5 : 5)); }
  p.set(w - 1, 0, W.ink); p.set(0, h - 1, W.ink);
  if (kind === 'parch') { for (let i = 1; i < w - 1; i++) p.set(i, 1, tone(W.parch, 3)); for (let j = 1; j < h - 1; j++) p.set(1, j, tone(W.parch, 3)); }
  if (state === 'on') {
    // a painted ochre rim inside the cut, chipped at a corner
    for (let i = 1; i < w - 1; i++) { p.set(i, 1, tone(W.ochre, 6)); p.set(i, h - 2, tone(W.ochre, 4)); }
    for (let j = 1; j < h - 1; j++) { p.set(1, j, tone(W.ochre, 5)); p.set(w - 2, j, tone(W.ochre, 4)); }
    if (w > 8) { p.set(w - 3, 1, tone(W.oak, 7)); p.set(w - 4, 1, tone(W.oak, 6)); }
  } else if (state === 'hover') {
    for (let i = 1; i < w - 1; i++) p.set(i, h - 2, tone(W.oak, 4));
    for (let j = 1; j < h - 1; j++) p.set(w - 2, j, tone(W.oak, 4));
  }
  return p.done();
}

/**
 * a sign plank (panel titles, name plates): cream paint over an oak plank, chipped at the edges, the plank's own
 * thickness showing under it, a brass nail at each end. Dark ink text sits on it.
 */
export function woodPlaque(w: number, h: number, o: { paint?: Ramp; nails?: boolean; seed?: number; base?: number } = {}): HTMLCanvasElement {
  w = Math.max(8, Math.round(w)); h = Math.max(6, Math.round(h));
  const p = new Pix(w, h);
  const lipH = h >= 12 ? 2 : 1, fh = h - lipH;
  const seed = o.seed ?? w * 5 + h;
  // the plank's edge (bare wood) under the painted face
  plank(p, 0, fh - 1, w, lipH + 1, { ramp: W.oak, base: 3, seed, bevel: false, knots: 0 });
  paintFace(p, 1, 1, w - 2, fh - 2, o.paint ?? W.cream, { base: o.base ?? 5, seed, chips: Math.max(2, Math.round(w / 18)) });
  outline(p);
  // round the corners off
  for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) p.clear(x, y);
  for (const [x, y] of [[1, 0], [0, 1], [w - 2, 0], [w - 1, 1], [1, h - 1], [0, h - 2], [w - 2, h - 1], [w - 1, h - 2]]) p.set(x, y, W.ink);
  if ((o.nails ?? true) && w >= 30 && fh >= 9) { const ny = Math.floor(fh / 2) - 1; nail(p, 4, ny, W.brass); nail(p, w - 6, ny, W.brass); }
  return p.done();
}

/** a board for the HUD's plates: a B px oak rim round a stained face (light text on it) */
export function woodBoard(w: number, h: number, o: { face?: Ramp; straps?: boolean; rim?: number } = {}): HTMLCanvasElement {
  w = Math.max(8, Math.round(w)); h = Math.max(8, Math.round(h));
  const B = o.rim ?? Math.max(3, Math.min(6, Math.round(Math.min(w, h) * 0.12)));
  return woodFrame(w, h, { inset: o.face === W.sea ? 'sea' : 'walnut', pad: [B, B, B, B], straps: (o.straps ?? true) && B >= 4 && w >= 40 && h >= 30, nails: B >= 5, seed: w * 11 + h });
}

/** a round wooden disc with an iron band (a gauge face / porthole) and a dark face */
export function woodDisc(w: number, h: number, o: { face?: Ramp } = {}): HTMLCanvasElement {
  w = Math.max(6, Math.round(w)); h = Math.max(6, Math.round(h));
  const p = new Pix(w, h);
  const cx = (w - 1) / 2, cy = (h - 1) / 2, R = Math.min(w, h) / 2 - 0.5, band = Math.max(2, Math.round(R * 0.18));
  const F = o.face ?? W.walnut;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
    if (d > R) continue;
    const lit = (dx + dy) / Math.max(1, d) < -0.35, dark = (dx + dy) / Math.max(1, d) > 0.5;
    if (d > R - 1) p.set(x, y, W.ink);
    else if (d > R - 1 - band) p.set(x, y, tone(W.iron, lit ? 5 : dark ? 2 : 3));
    else if (d > R - 2 - band) p.set(x, y, W.ink);
    else { let t = 3; if (dx + dy < -R * 0.5) t = 4; if (dx + dy > R * 0.6) t = 2; p.set(x, y, tone(F, t)); }
  }
  return p.done();
}

/** a painted cloth ribbon with swallow-tailed ends (light text on it) */
export function woodRibbon(w: number, h: number, paint: Ramp = W.red): HTMLCanvasElement {
  w = Math.max(10, Math.round(w)); h = Math.max(6, Math.round(h));
  const p = new Pix(w, h);
  const n = Math.min(Math.floor(h * 0.45), 5);
  for (let j = 0; j < h; j++) {
    const cut = Math.round(n * (1 - Math.abs(j - (h - 1) / 2) / ((h - 1) / 2)));
    for (let i = cut; i < w - cut; i++) {
      let t = 4; if (j === 0) t = 6; else if (j === 1) t = 5; else if (j >= h - 2) t = 2; else if (j === h - 3) t = 3;
      // folds: two soft creases
      if (Math.abs(i - Math.round(w * 0.33)) === 0 || Math.abs(i - Math.round(w * 0.71)) === 0) t -= 1;
      p.set(i, j, tone(paint, t));
    }
  }
  outline(p);
  return p.done();
}

// ------------------------------------------------------------------ buttons
export type WoodBtnStyle = 'wood' | 'blue' | 'tv' | 'red' | 'green' | 'gold' | 'stone' | 'dark' | 'brass';
/** the paint per style (null: bare varnished oak) */
const BTN_PAINT: Record<WoodBtnStyle, [Ramp | null, number]> = {
  wood: [null, 4], dark: [W.walnut, 4], green: [W.green, 4], red: [W.red, 3], blue: [W.teal, 3], tv: [W.teal, 3],
  gold: [W.ochre, 5], brass: [W.ochre, 5], stone: [W.slate, 3],
};
/**
 * a painted wooden tab button, w x h UI px, its face at [ft, ft + fh) (PixelUI's btnFace), the plank's thickness
 * (bare wood) below it as the lip. hover: a tone brighter, lifted; down: sunk, a tone darker; on: pressed in with a
 * lit rim; disabled: weathered grey paint.
 */
export function woodButton(style: WoodBtnStyle, state: 'normal' | 'hover' | 'down' | 'disabled' | 'on', w: number, h: number, face: [number, number]): HTMLCanvasElement {
  w = Math.max(6, Math.round(w)); h = Math.max(8, Math.round(h));
  const p = new Pix(w, h);
  const [ft, fh] = face;
  const dis = state === 'disabled';
  let [P, base] = BTN_PAINT[style];
  if (dis) { P = W.slate; base = 3; }
  const lift = state === 'hover' || state === 'on' ? 1 : state === 'down' ? -1 : 0;
  const seed = w * 3 + h * 7 + style.length;
  // the lip: the plank's edge in bare wood, from under the face to the foot
  const lipTop = ft + fh - 1, lipH = Math.max(1, h - 1 - lipTop);
  if (lipH > 0) plank(p, 1, lipTop, w - 2, lipH, { ramp: W.oak, base: dis ? 2 : 3, seed, bevel: false, knots: 0 });
  // the face
  if (P) paintFace(p, 1, ft, w - 2, fh, P, { base: base + lift, seed, chips: dis ? 1 : Math.max(1, Math.round(w / 22)) });
  else plank(p, 1, ft, w - 2, fh, { ramp: W.oak, base: base + lift, seed, knots: w > 60 ? 0.6 : 0, grain: 1 });
  if (state === 'on' && !dis) for (let i = 2; i < w - 2; i++) p.set(i, ft, tone(P ?? W.oak, base + 4));
  outline(p);
  // round the face corners
  for (const [x, y] of [[0, ft - 1], [w - 1, ft - 1], [0, h - 1], [w - 1, h - 1]]) p.clear(x, y);
  for (const [x, y] of [[1, ft - 1], [0, ft], [w - 2, ft - 1], [w - 1, ft], [1, h - 1], [0, h - 2], [w - 2, h - 1], [w - 1, h - 2]]) if (y >= 0) p.set(x, y, W.ink);
  return p.done();
}

/** a folder tab standing on a panel (open at its foot): an oak tab; on = lit, painted ochre edge */
export function woodTab(state: 'on' | 'hover' | 'off', w: number, h: number): HTMLCanvasElement {
  w = Math.max(6, Math.round(w)); h = Math.max(6, Math.round(h));
  const p = new Pix(w, h);
  const base = state === 'on' ? 5 : state === 'hover' ? 4 : 3;
  plank(p, 0, 0, w, h + 2, { ramp: W.oak, base, seed: w * 7 + h, knots: 0, bevel: false });
  // the sides and the top: ink, the corners rounded; open at the foot (the selected one joins the panel)
  for (let i = 0; i < w; i++) p.set(i, 0, W.ink);
  for (let j = 0; j < h; j++) { p.set(0, j, W.ink); p.set(w - 1, j, W.ink); }
  p.clear(0, 0); p.clear(w - 1, 0); p.set(1, 1, W.ink); p.set(w - 2, 1, W.ink);
  for (let i = 2; i < w - 2; i++) p.set(i, 1, state === 'on' ? tone(W.ochre, 6) : tone(W.oak, base + 3));
  if (state === 'on') for (let i = 2; i < w - 2; i++) p.set(i, 2, tone(W.ochre, 4));
  for (let j = 2; j < h; j++) { p.set(1, j, tone(W.oak, base + 2)); p.set(w - 2, j, tone(W.oak, base - 1)); }
  if (state !== 'on') for (let i = 1; i < w - 1; i++) p.set(i, h - 1, W.ink);
  return p.done();
}

/** the close peg: a red-painted wooden block with a cream X, the block's edge under it; size wide, size + 3 tall */
export function woodClose(S: number, state: 'normal' | 'hover' | 'down' | 'disabled'): HTMLCanvasElement {
  S = Math.max(11, Math.round(S));
  const p = new Pix(S, S + 3);
  const top = state === 'hover' ? 0 : state === 'down' ? 3 : 1;
  const dis = state === 'disabled';
  const P = dis ? W.slate : W.red, base = state === 'hover' ? 5 : state === 'down' ? 3 : 4;
  const fh = S - 1;
  plank(p, 1, top + fh - 1, S - 2, S + 3 - (top + fh), { ramp: W.oak, base: 2, seed: S, bevel: false, knots: 0 });
  paintFace(p, 1, top, S - 2, fh, P, { base, seed: S * 3, chips: 2 });
  // the X: two brush strokes in cream with an ink edge
  const m = Math.max(3, Math.round(S * 0.3)), x0 = m, x1 = S - 1 - m, y0 = top + m - 1, y1 = top + fh - m;
  const n = x1 - x0;
  const X = (i: number, j: number, c: C) => p.set(i, j, c);
  for (let s = 0; s <= n; s++) {
    const ya = Math.round(y0 + ((y1 - y0) * s) / n), yb = Math.round(y1 - ((y1 - y0) * s) / n);
    for (const [xx, yy] of [[x0 + s, ya], [x0 + s, yb]]) { X(xx + 1, yy + 1, tone(P, 1)); }
  }
  for (let s = 0; s <= n; s++) {
    const ya = Math.round(y0 + ((y1 - y0) * s) / n), yb = Math.round(y1 - ((y1 - y0) * s) / n);
    const c = dis ? tone(W.slate, 7) : tone(W.cream, 6), c2 = dis ? tone(W.slate, 6) : tone(W.cream, 5);
    X(x0 + s, ya, c); X(x0 + s + 1, ya, c2); X(x0 + s, yb, c); X(x0 + s + 1, yb, c2);
  }
  outline(p);
  for (const [x, y] of [[0, top - 1], [S - 1, top - 1], [0, S + 2], [S - 1, S + 2]]) if (y >= 0) p.clear(x, y);
  return p.done();
}

/** a keycap: a birch peg (or walnut, dark) with its side under it; down = sunk */
export function woodKeycap(w: number, h: number, dark: boolean, down: boolean): HTMLCanvasElement {
  w = Math.max(6, Math.round(w)); h = Math.max(6, Math.round(h));
  const p = new Pix(w, h);
  const R = dark ? W.walnut : W.birch;
  const top = down ? 2 : 0, fh = h - top - (down ? 1 : 3);
  for (let j = top + fh; j < h; j++) for (let i = 0; i < w; i++) p.set(i, j, tone(R, dark ? 2 : 2));
  for (let j = 0; j < fh; j++) for (let i = 0; i < w; i++) {
    let t = dark ? 5 : 5;
    if (j === 0) t += 1; if (i === 0) t += 0; if (j === fh - 1) t -= 1; if (i === w - 1) t -= 1;
    p.set(i, top + j, tone(R, t));
  }
  // the edges: an ink rim, the corners rounded
  for (let i = 0; i < w; i++) { p.set(i, top, tone(R, dark ? 1 : 1)); p.set(i, h - 1, W.ink); }
  for (let j = top; j < h; j++) { p.set(0, j, tone(R, 1)); p.set(w - 1, j, W.ink); }
  for (let i = 1; i < w - 1; i++) p.set(i, top + 1, tone(R, dark ? 7 : 6));
  p.clear(0, top); p.clear(w - 1, top); p.clear(0, h - 1); p.clear(w - 1, h - 1);
  return p.done();
}

/** the slider knob: a wooden peg with a brass band (9 x 14 UI px) */
export function woodKnob(state: 'normal' | 'hover' | 'down'): HTMLCanvasElement {
  const p = new Pix(9, 14);
  const top = state === 'down' ? 1 : 0, b = state === 'hover' ? 6 : state === 'down' ? 4 : 5;
  for (let j = 0; j < 12; j++) for (let i = 0; i < 7; i++) {
    let t = b; if (i === 0) t += 1; if (i >= 5) t -= 1; if (j === 0) t += 1; if (j === 11) t -= 2;
    p.set(1 + i, top + j, tone(W.oak, t));
  }
  // the brass band
  for (let i = 0; i < 7; i++) { p.set(1 + i, top + 5, tone(W.brass, i < 2 ? 6 : i > 4 ? 3 : 5)); p.set(1 + i, top + 6, tone(W.brass, i < 2 ? 4 : 2)); }
  outline(p);
  for (const [x, y] of [[0, top], [8, top], [0, top + 13], [8, top + 13]]) p.clear(x, y);
  if (state !== 'down') for (let i = 1; i < 9; i++) p.drop(i, 13);
  return p.done();
}

/** a checkbox: a little oak crate with a parchment floor; on = a green brush tick */
export function woodCheck(on: boolean, hover: boolean, down: boolean, S: number): HTMLCanvasElement {
  S = Math.max(7, Math.round(S));
  const p = new Pix(S, S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const e = Math.min(i, j, S - 1 - i, S - 1 - j);
    if (e === 0) p.set(i, j, W.ink);
    else if (e === 1) p.set(i, j, tone(W.oak, i === 1 || j === 1 ? (hover ? 8 : 7) : 4));
    else p.set(i, j, tone(W.parch, (j <= 2 || i <= 2) ? 3 : down ? 4 : hover ? 6 : 5));
  }
  p.clear(0, 0); p.clear(S - 1, 0); p.clear(0, S - 1); p.clear(S - 1, S - 1);
  if (on) {
    const G = W.green;
    const pts: [number, number][] = [];
    const a = [Math.round(S * 0.22), Math.round(S * 0.5)], b = [Math.round(S * 0.42), Math.round(S * 0.72)], c = [Math.round(S * 0.8), Math.round(S * 0.22)];
    const seg = (p0: number[], p1: number[]) => { const n = Math.max(Math.abs(p1[0] - p0[0]), Math.abs(p1[1] - p0[1])); for (let s = 0; s <= n; s++) pts.push([Math.round(p0[0] + (p1[0] - p0[0]) * s / n), Math.round(p0[1] + (p1[1] - p0[1]) * s / n)]); };
    seg(a, b); seg(b, c);
    for (const [x, y] of pts) { p.set(x + 1, y + 1, tone(G, 1)); }
    for (const [x, y] of pts) { p.set(x, y, tone(G, 5)); p.set(x, y + 1, tone(G, 3)); }
    for (const [x, y] of pts.slice(0, 2)) p.set(x, y, tone(G, 7));
  }
  return p.done();
}

// ------------------------------------------------------------------ composing
/** a painted canvas back into a Pix (to stamp one piece into another) */
export function toPix(cv: HTMLCanvasElement): Pix {
  const p = new Pix(cv.width, cv.height);
  p.D.set(cv.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, cv.width, cv.height).data);
  return p;
}
/**
 * a fitted tray of cols x rows cubbies, s px each, sunk into one oak board: (cols * s + 4) x (rows * s + 4); the
 * dividers are what is left of the board, lit along their tops. The sea chest, the bag and the satchel use it.
 */
export function cubbyTray(cols: number, rows: number, s: number, kind: 'slot' | 'sea' = 'slot'): HTMLCanvasElement {
  return woodCached(`ctray|${cols}|${rows}|${s}|${kind}`, () => {
    const Wd = cols * s + 4, H = rows * s + 4, p = new Pix(Wd, H);
    plank(p, 0, 0, Wd, H, { ramp: W.oak, base: 4, seed: cols * 7 + rows, knots: 0.5, bevel: false });
    const cell = toPix(woodWell(s - 2, s - 2, 'slot'));
    if (kind === 'sea') for (let j = 1; j < cell.h - 1; j++) for (let i = 1; i < cell.w - 1; i++) {
      const c = cell.get(i, j); cell.set(i, j, [Math.max(0, c[0] - 14), c[1] + 6, c[2] + 10]);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) p.blit(cell, 2 + i * s + 1, 2 + j * s + 1);
    for (let i = 0; i <= cols; i++) for (let y = 1; y < H - 1; y++) { const x = 2 + i * s - 1; if (p.get(x, y)[0] > 60) p.set(x, y, tone(W.oak, 6)); }
    for (let j = 0; j <= rows; j++) for (let x = 1; x < Wd - 1; x++) { const y = 2 + j * s - 1; if (p.get(x, y)[0] > 60) p.set(x, y, tone(W.oak, 7)); }
    for (let x = 0; x < Wd; x++) { p.set(x, 0, tone(W.oak, 8)); p.set(x, H - 1, tone(W.oak, 2)); }
    for (let y = 0; y < H; y++) { p.set(0, y, tone(W.oak, 7)); p.set(Wd - 1, y, tone(W.oak, 2)); }
    outline(p);
    for (const [x, y] of [[0, 0], [Wd - 1, 0], [0, H - 1], [Wd - 1, H - 1]]) p.clear(x, y);
    return p.done();
  });
}
/** a frame with a cubby tray set into it at (gx, gy) (the tray's 2 px rim sits outside the grid) */
export function frameWithTray(w: number, h: number, spec: FrameSpec, cols: number, rows: number, s: number, gx: number, gy: number, kind: 'slot' | 'sea' = 'slot'): HTMLCanvasElement {
  return woodCached(`fwt|${w}|${h}|${JSON.stringify(spec)}|${cols}|${rows}|${s}|${gx}|${gy}|${kind}`, () => {
    const p = toPix(woodFrame(w, h, spec));
    const t = toPix(cubbyTray(cols, rows, s, kind));
    p.blit(t, gx - 2, gy - 2);
    // the tray's shadow on the boards under it
    for (let i = 0; i < t.w; i++) p.shadow(gx - 2 + i + 1, gy - 2 + t.h, 0.4);
    for (let j = 0; j < t.h; j++) p.shadow(gx - 2 + t.w, gy - 2 + j + 1, 0.4);
    return p.done();
  });
}

// ------------------------------------------------------------------ ornament
/** a rope divider w px wide, 5 tall: a twisted rope with a knot in the middle and frayed ends */
export function ropeDivider(w: number): HTMLCanvasElement {
  w = Math.max(16, Math.round(w));
  return woodCached(`rdiv|${w}`, () => {
    const p = new Pix(w, 7);
    ropeLine(p, 3, 3, w - 4, 3);
    // the frayed ends
    for (const [x, d] of [[2, -1], [w - 3, 1]] as [number, number][]) { p.set(x, 2, tone(W.rope, 4)); p.set(x + d, 4, tone(W.rope, 3)); p.set(x, 4, tone(W.rope, 5)); p.set(x + d, 2, tone(W.rope, 2)); }
    // the knot
    const cx = Math.floor(w / 2) - 2;
    const K = [[-1, 3, 4, 3, -1], [3, 5, 6, 4, 2], [4, 6, 5, 3, 2], [3, 4, 3, 2, 1], [-1, 2, 2, 1, -1]];
    for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) if (K[j][i] >= 0) p.set(cx + i, 1 + j, tone(W.rope, K[j][i]));
    outline(p, tone(W.rope, 0));
    return p.done();
  });
}
/** a small diamond-ish brass stud (list bullets, the selection mark) s px across */
export function stud(s = 5, lit = true): HTMLCanvasElement {
  return woodCached(`stud|${s}|${lit}`, () => {
    const S = Math.max(3, s), p = new Pix(S + 1, S + 1), M = lit ? W.brass : W.iron, c = (S - 1) / 2;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const d = Math.abs(i - c) + Math.abs(j - c);
      if (d > c + 0.01) continue;
      let t = 4; if (i + j < S - 1) t = 5; if (i + j > S - 1) t = 2; if (i <= c && j <= c && d < c * 0.5) t = 6;
      if (d > c - 0.99) t = Math.max(1, t - 2);
      p.set(i, j, tone(M, t));
    }
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) if (p.a(i, j) && !p.a(i + 1, j + 1)) p.drop(i + 1, j + 1);
    return p.done();
  });
}
/** a dust mote / wood chip sprite: 0 = a 1 px mote, 1 = a 2 px chip, 2 = a 3 px puff ring */
export function moteArt(k: 0 | 1 | 2): HTMLCanvasElement {
  return woodCached(`mote|${k}`, () => {
    if (k === 0) { const p = new Pix(1, 1); p.set(0, 0, W.dust); return p.done(); }
    if (k === 1) { const p = new Pix(2, 2); p.set(0, 0, tone(W.oak, 8)); p.set(1, 0, tone(W.oak, 6)); p.set(0, 1, tone(W.oak, 5)); return p.done(); }
    const p = new Pix(3, 3); p.set(1, 0, W.dust); p.set(0, 1, W.dust); p.set(2, 1, tone(W.parch, 5)); p.set(1, 2, tone(W.parch, 4)); return p.done();
  });
}

/**
 * a hanging signboard (title menu, pause words): a painted plank w x h with chipped paint, its plank edge under it,
 * an iron eye at each top corner for the ropes. Text is drawn over it by the caller.
 */
export function signBoard(w: number, h: number, paint: Ramp, base: number, seed: number): HTMLCanvasElement {
  w = Math.max(16, Math.round(w)); h = Math.max(10, Math.round(h));
  return woodCached(`sign|${w}|${h}|${paint === W.cream ? 'c' : paint === W.red ? 'r' : paint === W.ochre ? 'o' : paint === W.teal ? 't' : paint === W.green ? 'g' : 'x'}|${base}|${seed}`, () => {
    const p = new Pix(w, h);
    const lipH = 3, fh = h - lipH;
    plank(p, 1, fh - 1, w - 2, lipH, { ramp: W.oak, base: 3, seed: seed + 9, bevel: false, knots: 0 });
    // the face: two boards edge to edge, painted over (the seam shows through the paint)
    paintFace(p, 1, 1, w - 2, fh - 2, paint, { base, seed, chips: Math.max(3, Math.round(w / 16)) });
    const seamY = 1 + Math.round((fh - 2) * 0.52);
    for (let i = 2; i < w - 2; i++) { if (p.a(i, seamY)) p.set(i, seamY, tone(paint, base - 2)); p.set(i, seamY + 1, tone(paint, base + 1)); }
    // a wide chip at a corner, back to the bare board
    const cw = 3 + Math.floor(hs(seed, 5) * 4), right = hs(seed, 6) < 0.5;
    for (let j = 0; j < 3; j++) for (let i = 0; i < cw - j; i++) { const x = right ? w - 2 - i : 1 + i, y = (hs(seed, 8) < 0.5 ? 1 + j : fh - 2 - j); p.set(x, y, tone(W.oak, j === 0 ? 7 : 6)); }
    outline(p);
    for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) p.clear(x, y);
    // iron eyes for the ropes
    for (const ex of [Math.round(w * 0.16), Math.round(w * 0.84) - 2]) { nail(p, ex, 2, W.iron, false); }
    return p.done();
  });
}

/** a brass glint: a small four-point sparkle, 7 px (k 0: small 5 px, 1: full 7 px) */
export function glintArt(k: 0 | 1): HTMLCanvasElement {
  return woodCached(`glint|${k}`, () => {
    const n = k ? 7 : 5, p = new Pix(n, n), c = (n - 1) / 2;
    const hot = hx('#fffbe8'), warm = tone(W.brass, 6), soft = tone(W.brass, 5);
    for (let i = 0; i < n; i++) { const d = Math.abs(i - c); const col = d === 0 ? hot : d === 1 ? warm : soft; p.set(i, c, col); p.set(c, i, col); }
    if (k) { p.set(c - 1, c - 1, warm); p.set(c + 1, c + 1, warm); p.set(c - 1, c + 1, warm); p.set(c + 1, c - 1, warm); }
    return p.done();
  });
}
/** a dust puff frame (0..2): a 2 px clump, a 4 px soft cloud, a broken 5 px ring */
export function puffArt(k: 0 | 1 | 2): HTMLCanvasElement {
  return woodCached(`puff|${k}`, () => {
    const L = hx('#efdcb4'), M = hx('#cdb48c'), D = hx('#a08a6c');
    if (k === 0) { const p = new Pix(2, 2); p.set(0, 0, L); p.set(1, 0, M); p.set(0, 1, M); p.set(1, 1, D); return p.done(); }
    if (k === 1) { const p = new Pix(4, 4); for (const [x, y, c] of [[1, 0, L], [2, 0, L], [0, 1, L], [1, 1, L], [2, 1, M], [3, 1, M], [0, 2, M], [1, 2, M], [2, 2, D], [3, 2, D], [1, 3, D], [2, 3, D]] as [number, number, C][]) p.set(x, y, c); return p.done(); }
    const p = new Pix(5, 5); for (const [x, y, c] of [[1, 0, L], [2, 0, M], [0, 1, L], [4, 2, D], [0, 3, M], [3, 4, D], [4, 1, M], [1, 4, D]] as [number, number, C][]) p.set(x, y, c); return p.done();
  });
}

/** the kit paint nearest a colour's hue (red / ochre / green / teal), for callers that pass an old tint */
export function paintOf(hex?: string): Ramp {
  if (!hex) return W.ochre;
  const [r, g, b] = hx(hex);
  if (r > g && r > b) return g > b * 1.4 && g > r * 0.6 ? W.ochre : W.red;
  if (g >= r && g >= b) return W.green;
  return W.teal;
}
/**
 * a round wooden button, r px radius ((2r + 2) square): an oak rim with its grain running round, lit top-left, an
 * ink cut, a painted face (chipped, a lit crescent top-left, shaded bottom-right); down: the face sunk 1 px, darker
 */
export function woodRound(r: number, paint: Ramp | null, down: boolean): HTMLCanvasElement {
  const key = `wround|${r}|${paint ? paint[4].join(',') : 'x'}|${down}`;
  return woodCached(key, () => {
    const S = r * 2 + 2, p = new Pix(S, S), m = (S - 1) / 2;
    if (!paint) { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (Math.hypot(x - m, y - m) <= r) p.set(x, y, [0, 0, 0]); return p.done(); }
    const rim = Math.max(2, Math.round(r * 0.16)), fr = r - rim - 1, off = down ? 1 : 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x - m, dy = y - m, d = Math.hypot(dx, dy);
      if (d > r) continue;
      const lit = (-dx - dy) / Math.max(1, d);
      if (d > r - 1) { p.set(x, y, W.ink); continue; }
      if (d > fr + 1) {
        // the oak rim: grain rings, lit on the top-left shoulder
        const g = Math.floor((d * 3 + Math.atan2(dy, dx) * 2) % 3) === 0 ? -1 : 0;
        p.set(x, y, tone(W.oak, 5 + Math.round(lit * 2) + g));
        continue;
      }
      if (d > fr) { p.set(x, y, W.ink); continue; }
      const fx = x - off, fy = y - off, fd = Math.hypot(fx - m, fy - m), fl = (-(fx - m) - (fy - m)) / Math.max(1, fd);
      let t = down ? 3 : 4;
      if (fd > fr * 0.72 && fl > 0.35) t += 2; else if (fd > fr * 0.72 && fl < -0.4) t -= 1;
      if (fd < fr * 0.45 && fl > 0.2) t += 1;
      p.set(x, y, tone(paint, t));
    }
    // a couple of chips in the paint back to the wood, at the lower right
    for (const [a, k] of [[0.7, 0], [2.4, 1]] as [number, number][]) {
      const cx = Math.round(m + Math.cos(a) * (fr - 1)), cy = Math.round(m + Math.sin(a) * (fr - 1));
      p.set(cx, cy, tone(W.oak, 6 + k)); p.set(cx - 1, cy, tone(W.oak, 5));
    }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (p.a(x, y) && !p.a(x + 1, y + 1)) p.drop(x + 1, y + 1);
    return p.done();
  });
}
/** a ring of twisted rope r px radius with four small oak pegs pointing out (the touch stick's ring) */
export function ropeRing(r: number): HTMLCanvasElement {
  return woodCached(`rring|${r}`, () => {
    const S = r * 2 + 2, p = new Pix(S, S), m = (S - 1) / 2;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x - m, dy = y - m, d = Math.hypot(dx, dy);
      if (d > r || d < r - 3.2) { if (d < r - 3.2) p.set(x, y, W.ink, 70); continue; }
      if (d > r - 0.8 || d < r - 2.6) { p.set(x, y, tone(W.rope, 0)); continue; }
      const a = Math.atan2(dy, dx), tw = Math.floor((a / (Math.PI * 2)) * r * 1.6 + d * 0.7) & 1;
      p.set(x, y, tone(W.rope, (tw ? 5 : 3) + ((-dx - dy) / d > 0.3 ? 1 : 0)));
    }
    for (const [ux, uy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      for (let k = 0; k < 4; k++) for (let s = -(3 - k); s <= 3 - k; s++) {
        const x = Math.round(m + ux * (r - 7 + k) - uy * s * 0.6 * 0 + (uy ? s : 0)), y = Math.round(m + uy * (r - 7 + k) + (ux ? s : 0));
        p.set(x, y, k === 3 || Math.abs(s) === 3 - k ? W.ink : tone(W.oak, 6 + (s < 0 ? 1 : 0)));
      }
    }
    return p.done();
  });
}
