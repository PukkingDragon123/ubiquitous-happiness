// v8e "LUXURY": the one material set of the whole UI. Every frame, card, slot, plaque, button and small widget is
// painted here with the canvas's vector tools at the UI canvas's own density (d canvas px per UI px: 2 at 720p, 3 at
// 1080p), so a 1 UI px gold rule is a crisp 2..3 px line and every curve is anti-aliased. Painted once per size and
// cached (LRU within a texel budget): nothing here runs per frame.
//
//   polished dark LACQUERED wood    mitred rails with a convex moulding (lit outer bead, shaded hollow), fine straight
//                                   grain under the varnish, a soft diagonal sheen and a crisp lit top edge
//   gold LEAF trim                  a fine double rule: a gold bead near the outer edge and a bevelled gold fillet
//                                   round the opening; the leaf shimmers along its length (a long diagonal gradient)
//   CORNER pieces                   cast gold brackets with a domed boss, a leaf and engraved scroll tendrils
//   VELVET / LEATHER insets         deep teal velvet (or bottle green, navy, oxblood leather), a soft pile glow, an
//                                   inner shadow where the frame overhangs it; IVORY parchment for dark-ink text
//   embossed PLAQUES                gold-leaf nameplates with an engraved inner line and notched corners
//   BUTTONS                         lacquered keys (mahogany, emerald, garnet, sapphire, ebony) in a gold rim, a gloss
//                                   band and a lip; gold buttons are solid leaf with an engraved border
//
// All painters take sizes in UI px and return a canvas tagged with its UI size (hd.ts tagUi), so PixelUI.img and
// PixelUI.frame draw it at that size.
import { tagUi } from './hd';

type Ctx = CanvasRenderingContext2D;

// ------------------------------------------------------------------ cache
const cache = new Map<string, HTMLCanvasElement>();
let texels = 0;
/** painted canvases, LRU within a texel budget (mobile friendly) */
export function luxCached(key: string, fn: () => HTMLCanvasElement): HTMLCanvasElement {
  let c = cache.get(key);
  if (c) { cache.delete(key); cache.set(key, c); return c; }
  c = fn(); cache.set(key, c); texels += c.width * c.height;
  while ((texels > 24e6 || cache.size > 1400) && cache.size > 1) {
    const k = cache.keys().next().value as string, old = cache.get(k)!;
    cache.delete(k); texels -= old.width * old.height;
  }
  return c;
}

const LW = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'lineWidth')!;
/**
 * v8f PIXEL: a canvas of uw x uh UI px at ONE texel per UI px (the `d` argument is kept for callers but ignored):
 * the UI canvas blows it up by whole numbers with nearest filtering, so every frame, rule and ornament sits on the
 * same pixel grid as the Alagard text. Strokes never go thinner than one pixel. Painters finish with luxPixel().
 */
export function luxCanvas(uw: number, uh: number, _d = 1): [HTMLCanvasElement, Ctx] {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(uw)); cv.height = Math.max(1, Math.round(uh));
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  c.setTransform(cv.width / uw, 0, 0, cv.height / uh, 0, 0);
  c.imageSmoothingEnabled = false;
  Object.defineProperty(c, 'lineWidth', { configurable: true, get() { return LW.get!.call(this); }, set(v: number) { LW.set!.call(this, Math.max(1, v)); } });
  tagUi(cv, uw, uh);
  return [cv, c];
}

/**
 * v8f: turn a painted canvas into clean pixel art in place: alpha becomes hard (solid, or a 50% drop-shadow pixel),
 * and stray anti-aliasing blends (colours that occur only a few times: the soft edge of a curve, a sub-pixel rule)
 * snap to the nearest colour the art really uses. Gradients survive as clean bands; nothing is dithered.
 */
export function luxPixel<T extends HTMLCanvasElement>(cv: T): T {
  const W = cv.width, H = cv.height;
  if (W * H > 1.2e6) return cv;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  const img = c.getImageData(0, 0, W, H), D = img.data, N = W * H;
  const count = new Map<number, number>(), rep = new Map<number, number>();
  for (let i = 0; i < N; i++) {
    const j = i * 4, a = D[j + 3];
    if (a === 0) continue;
    if (a < 255) {
      const L = D[j] * 0.3 + D[j + 1] * 0.55 + D[j + 2] * 0.15;
      if (a < 30) { D[j + 3] = 0; continue; }
      if (L < 46 && a < 200) { D[j + 3] = a < 70 ? 0 : 110; continue; } // a drop shadow: one flat 43% tone
      D[j + 3] = a >= 120 ? 255 : 0;
      if (!D[j + 3]) continue;
    }
    const k = ((D[j] >> 3) << 10) | ((D[j + 1] >> 3) << 5) | (D[j + 2] >> 3);
    count.set(k, (count.get(k) ?? 0) + 1);
    if (!rep.has(k)) rep.set(k, (D[j] << 16) | (D[j + 1] << 8) | D[j + 2]);
  }
  const thr = Math.max(3, Math.min(12, Math.round(N * 0.0012)));
  const pal: number[] = [];
  for (const [k, n] of count) if (n >= thr) pal.push(rep.get(k)!);
  if (pal.length < 2) { c.putImageData(img, 0, 0); return cv; }
  const near = new Map<number, number>();
  for (let i = 0; i < N; i++) {
    const j = i * 4;
    if (D[j + 3] !== 255) continue;
    const k = ((D[j] >> 3) << 10) | ((D[j + 1] >> 3) << 5) | (D[j + 2] >> 3);
    if ((count.get(k) ?? 0) >= thr) continue;
    let best = near.get(k);
    if (best === undefined) {
      let bd = 1e12; best = pal[0];
      for (const q of pal) {
        const dr = ((q >> 16) & 255) - D[j], dg = ((q >> 8) & 255) - D[j + 1], db = (q & 255) - D[j + 2];
        const e = dr * dr * 3 + dg * dg * 4 + db * db * 2;
        if (e < bd) { bd = e; best = q; }
      }
      near.set(k, best);
    }
    D[j] = (best >> 16) & 255; D[j + 1] = (best >> 8) & 255; D[j + 2] = best & 255;
  }
  c.putImageData(img, 0, 0);
  return cv;
}

// ------------------------------------------------------------------ palette
export const LUX = {
  ink: '#140806',
  /** lacquer moulding tones: shadow -> bead highlight */
  lacq: ['#0e0504', '#1a0a07', '#26110b', '#341710', '#442015', '#5a2c1b', '#7a4128', '#a3613c'],
  /** velvet / leather insets: [lit centre, body, edge] */
  velvet: {
    teal: ['#17414e', '#0d2935', '#061620'],
    green: ['#18402e', '#0e281d', '#061510'],
    navy: ['#1c2a58', '#111a3a', '#080d22'],
    leather: ['#3a2a22', '#261a15', '#140d0a'],
    oxblood: ['#4a1a1e', '#2e0f13', '#17070a'],
  },
  parch: ['#fcf5df', '#f2e5c3', '#dcc493'],
  goldText: '#f3d98e',
  ivory: '#fbf1d6',
};
export type VelvetTone = keyof typeof LUX.velvet;

const GOLD_LEAF: [number, string][] = [[0, '#7a4f15'], [0.1, '#d9ad55'], [0.17, '#fff0b8'], [0.26, '#e0b55a'], [0.4, '#8f6019'], [0.55, '#d6a94f'], [0.63, '#fde7a6'], [0.72, '#c9973a'], [0.86, '#8a5c18'], [1, '#e2bb62']];
const GOLD_BEVEL: [number, string][] = [[0, '#fff4c6'], [0.16, '#f6d47c'], [0.46, '#cf9c3a'], [0.5, '#a0701e'], [0.78, '#d6a547'], [1, '#7c5116']];

/** a shimmering gold-leaf gradient along a long diagonal (rules, brackets) */
export function goldLeaf(c: Ctx, x0: number, y0: number, x1: number, y1: number): CanvasGradient {
  const g = c.createLinearGradient(x0, y0, x1, y1);
  for (const [t, col] of GOLD_LEAF) g.addColorStop(t, col);
  return g;
}
/** a polished, cylindrical gold gradient top -> bottom (plaques, bezels) */
export function goldBevel(c: Ctx, y0: number, y1: number, k = 1): CanvasGradient {
  const g = c.createLinearGradient(0, y0, 0, y1);
  for (const [t, col] of GOLD_BEVEL) g.addColorStop(t, k === 1 ? col : mix(col, k > 1 ? '#fff8e0' : '#3a2a18', Math.abs(k - 1)));
  return g;
}

// ------------------------------------------------------------------ helpers
export function rrPath(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y); c.arcTo(x + w, y, x + w, y + r, r);
  c.lineTo(x + w, y + h - r); c.arcTo(x + w, y + h, x + w - r, y + h, r);
  c.lineTo(x + r, y + h); c.arcTo(x, y + h, x, y + h - r, r);
  c.lineTo(x, y + r); c.arcTo(x, y, x + r, y, r);
  c.closePath();
}
function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number) { c.beginPath(); rrPath(c, x, y, w, h, r); }
const hs = (i: number, s = 0) => { let n = (i * 374761393 + s * 668265263) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
function hex(c: string): [number, number, number] { const v = parseInt(c.slice(1, 7), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; }
/** mix two #rrggbb colours */
export function mix(a: string, b: string, t: number): string {
  const A = hex(a), B = hex(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
function rgba(c: string, a: number) { const [r, g, b] = hex(c); return `rgba(${r},${g},${b},${a})`; }
function grey(c: string) { const [r, g, b] = hex(c); const l = Math.round(r * 0.3 + g * 0.55 + b * 0.15); return mix(c, '#' + [l, l, l].map((v) => v.toString(16).padStart(2, '0')).join(''), 0.8); }

/** a drop shadow in canvas px (shadows ignore the transform) */
function shadow(c: Ctx, d: number, blur = 1.2, ox = 0.4, oy = 0.7, a = 0.55) { c.shadowColor = `rgba(0,0,0,${a})`; c.shadowBlur = blur * d; c.shadowOffsetX = ox * d; c.shadowOffsetY = oy * d; }
function noShadow(c: Ctx) { c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetX = 0; c.shadowOffsetY = 0; }

// ------------------------------------------------------------------ lacquered wood
/**
 * the lacquered moulding between the outer rounded rect (x, y, w, h, r) and the inner opening (pads l, t, r, b):
 * four mitred rails, each with a convex profile (the light from the top-left: top / left rails catch it on their
 * outer bead, bottom / right rails in their inner half), fine grain under the varnish, a diagonal sheen
 */
function lacquerRing(c: Ctx, d: number, w: number, h: number, R: number, pad: [number, number, number, number], tint = 0) {
  const [pl, pt, pr, pb] = pad, L = LUX.lacq.map((q) => (tint ? mix(q, tint < 0 ? '#000000' : '#6a3a20', Math.abs(tint)) : q));
  c.save();
  c.beginPath(); rrPath(c, 0, 0, w, h, R); c.rect(pl, pt, w - pl - pr, h - pt - pb); c.clip('evenodd');
  // the rails: [clip polygon, gradient axis (from outer edge to inner edge), lit outer?]
  const rails: [number[], [number, number, number, number], boolean][] = [
    [[0, 0, w, 0, w - pr, pt, pl, pt], [0, 0, 0, pt], true],
    [[0, h, w, h, w - pr, h - pb, pl, h - pb], [0, h, 0, h - pb], false],
    [[0, 0, pl, pt, pl, h - pb, 0, h], [0, 0, pl, 0], true],
    [[w, 0, w - pr, pt, w - pr, h - pb, w, h], [w, 0, w - pr, 0], false],
  ];
  rails.forEach(([poly, ax, lit], ri) => {
    c.save();
    c.beginPath(); c.moveTo(poly[0], poly[1]); for (let i = 2; i < poly.length; i += 2) c.lineTo(poly[i], poly[i + 1]); c.closePath(); c.clip();
    const g = c.createLinearGradient(ax[0], ax[1], ax[2], ax[3]);
    if (lit) { g.addColorStop(0, L[1]); g.addColorStop(0.16, L[6]); g.addColorStop(0.34, L[4]); g.addColorStop(0.62, L[2]); g.addColorStop(0.86, L[3]); g.addColorStop(1, L[1]); }
    else { g.addColorStop(0, L[0]); g.addColorStop(0.2, L[2]); g.addColorStop(0.5, L[3]); g.addColorStop(0.78, L[5]); g.addColorStop(0.92, L[4]); g.addColorStop(1, L[1]); }
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    // fine grain along the rail: long, nearly straight hairlines, a few darker figure lines
    const horiz = ri < 2, len = horiz ? w : h, across = horiz ? (ri === 0 ? pt : pb) : ri === 2 ? pl : pr, a0 = ri === 1 ? h - pb : ri === 3 ? w - pr : 0;
    const n = Math.max(3, Math.round(across * 1.7));
    for (let k = 0; k < n; k++) {
      const off = a0 + ((k + 0.5) / n) * across + (hs(k, ri) - 0.5) * 0.5, ph = hs(k + 9, ri) * 6.28, dark = hs(k + 3, ri) > 0.35;
      c.beginPath();
      for (let s = -4; s <= len + 4; s += 4) {
        const o = off + Math.sin(s * 0.021 + ph) * 0.45 + Math.sin(s * 0.0071 + ph * 2) * 0.7;
        if (horiz) { if (s === -4) c.moveTo(s, o); else c.lineTo(s, o); } else if (s === -4) c.moveTo(o, s); else c.lineTo(o, s);
      }
      c.strokeStyle = dark ? `rgba(6,1,0,${0.16 + hs(k, ri + 7) * 0.2})` : `rgba(255,196,150,${0.04 + hs(k, ri + 5) * 0.05})`;
      c.lineWidth = dark ? 0.3 + hs(k, 11) * 0.35 : 0.5;
      c.stroke();
    }
    c.restore();
  });
  // the mitre joints: a hairline from each outer corner to the opening's corner
  c.strokeStyle = 'rgba(0,0,0,0.45)'; c.lineWidth = 1 / d;
  c.beginPath(); c.moveTo(0, 0); c.lineTo(pl, pt); c.moveTo(w, 0); c.lineTo(w - pr, pt); c.moveTo(0, h); c.lineTo(pl, h - pb); c.moveTo(w, h); c.lineTo(w - pr, h - pb); c.stroke();
  // the varnish sheen: a soft diagonal band of light across the upper-left, fading out
  const sg = c.createLinearGradient(0, 0, w * 0.6, h * 1.2);
  sg.addColorStop(0, 'rgba(255,236,214,0.0)'); sg.addColorStop(0.18, 'rgba(255,236,214,0.10)'); sg.addColorStop(0.3, 'rgba(255,236,214,0.02)'); sg.addColorStop(0.5, 'rgba(255,236,214,0.0)');
  c.fillStyle = sg; c.fillRect(0, 0, w, h);
  c.restore();
  // the crisp lit top edge and the outer ink line
  c.save();
  rr(c, 0.5 / d, 0.5 / d, w - 1 / d, h - 1 / d, R); c.strokeStyle = LUX.ink; c.lineWidth = 1 / d; c.stroke();
  c.beginPath(); c.moveTo(R, 1.5 / d); c.lineTo(w - R, 1.5 / d); c.strokeStyle = 'rgba(255,214,170,0.35)'; c.stroke();
  c.restore();
}

/** stroke a rounded rect as a gold rule, w px wide, with a hairline of shadow under it */
function goldRule(c: Ctx, d: number, W: number, H: number, x: number, y: number, w: number, h: number, r: number, lw: number) {
  c.save();
  rr(c, x + 0.35, y + 0.45, w, h, r); c.strokeStyle = 'rgba(0,0,0,0.55)'; c.lineWidth = lw; c.stroke();
  rr(c, x, y, w, h, r); c.strokeStyle = goldLeaf(c, 0, 0, W, H); c.lineWidth = lw; c.stroke();
  if (lw * d >= 2) { rr(c, x - lw * 0.25, y - lw * 0.25, w + lw * 0.5, h + lw * 0.5, r); c.strokeStyle = 'rgba(255,248,214,0.35)'; c.lineWidth = Math.max(1 / d, lw * 0.22); c.stroke(); }
  c.restore();
}

/**
 * the gold fillet round an opening: a bevelled frame lw wide (lit on the top / left, shaded on the bottom / right),
 * just outside the rect (x, y, w, h)
 */
function goldFillet(c: Ctx, d: number, W: number, H: number, x: number, y: number, w: number, h: number, lw: number) {
  c.save();
  c.beginPath(); c.rect(x - lw, y - lw, w + 2 * lw, h + 2 * lw); c.rect(x, y, w, h); c.clip('evenodd');
  c.fillStyle = goldLeaf(c, 0, 0, W, H); c.fillRect(x - lw, y - lw, w + 2 * lw, h + 2 * lw);
  // bevel: the outer half of the top / left lit, the bottom / right shaded
  c.fillStyle = 'rgba(255,246,206,0.4)'; c.fillRect(x - lw, y - lw, w + 2 * lw, lw * 0.45); c.fillRect(x - lw, y - lw, lw * 0.45, h + 2 * lw);
  c.fillStyle = 'rgba(60,30,4,0.4)'; c.fillRect(x - lw, y + h + lw * 0.5, w + 2 * lw, lw * 0.5); c.fillRect(x + w + lw * 0.5, y - lw, lw * 0.5, h + 2 * lw);
  c.restore();
  c.strokeStyle = 'rgba(20,8,2,0.85)'; c.lineWidth = 1 / d;
  c.strokeRect(x - lw - 0.5 / d, y - lw - 0.5 / d, w + 2 * lw + 1 / d, h + 2 * lw + 1 / d);
}

// ------------------------------------------------------------------ ornaments
/**
 * a cast gold corner piece at (x, y) facing into the panel (sx, sy = +1 / -1), for rails `band` UI px wide: a cushion
 * block over the mitre with a domed boss in an engraved ring, an acanthus leaf running along each rail and ending in
 * a scroll curl, and a small leaf pointing into the opening
 */
function cornerPiece(c: Ctx, d: number, x: number, y: number, sx: number, sy: number, S: number, band: number) {
  c.save();
  c.translate(x, y); c.scale(sx, sy);
  const b = band, o = Math.max(0.7, b * 0.08), blk = b * 0.98, L = Math.max(S, b * 1.9);
  const grad = goldLeaf(c, -2, -2, L * 1.4, L * 1.2);
  const shape = () => {
    c.beginPath();
    // the block, its inner corner cut in a concave quarter round
    const q = blk * 0.32;
    c.moveTo(o + 1, o); c.lineTo(blk, o);
    // the leaf along the top rail: out from the block, tapering to a point that curls back
    const cy = b * 0.46, th = b * 0.26;
    c.lineTo(blk, cy - th);
    c.quadraticCurveTo(blk + L * 0.45, cy - th * 1.05, blk + L * 0.8, cy - th * 0.15);
    c.quadraticCurveTo(blk + L * 0.92, cy + th * 0.1, blk + L * 0.86, cy + th * 0.45);
    c.quadraticCurveTo(blk + L * 0.5, cy + th * 0.4, blk, cy + th);
    c.lineTo(blk, blk - q);
    c.quadraticCurveTo(blk - q * 0.9, blk - q * 0.9, blk - q, blk);
    c.lineTo(cy + th, blk);
    // the leaf down the left rail (mirror of the top one)
    c.quadraticCurveTo(cy + th * 0.4, blk + L * 0.5, cy + th * 0.45, blk + L * 0.86);
    c.quadraticCurveTo(cy + th * 0.1, blk + L * 0.92, cy - th * 0.15, blk + L * 0.8);
    c.quadraticCurveTo(cy - th * 1.05, blk + L * 0.45, cy - th, blk);
    c.lineTo(o, blk); c.lineTo(o, o + 1); c.quadraticCurveTo(o, o, o + 1, o);
    c.closePath();
  };
  // cast shadow, the gold, then a fine dark edge for definition
  shadow(c, d, 1.6, 0.5, 0.85, 0.65);
  shape(); c.fillStyle = grad; c.fill();
  noShadow(c);
  shape(); c.strokeStyle = 'rgba(48,24,4,0.85)'; c.lineWidth = 1 / d; c.stroke();
  // a lit edge on the upper-left facets
  c.save(); shape(); c.clip();
  const lg = c.createLinearGradient(0, 0, blk, blk); lg.addColorStop(0, 'rgba(255,250,224,0.55)'); lg.addColorStop(0.35, 'rgba(255,250,224,0)'); lg.addColorStop(0.7, 'rgba(60,30,4,0)'); lg.addColorStop(1, 'rgba(60,30,4,0.35)');
  c.fillStyle = lg; c.fillRect(0, 0, L * 2, L * 2);
  // the leaves' midribs: engraved lines
  c.strokeStyle = 'rgba(80,44,6,0.6)'; c.lineWidth = Math.max(1 / d, 0.32);
  c.beginPath(); c.moveTo(blk + 0.6, b * 0.46); c.quadraticCurveTo(blk + L * 0.45, b * 0.44, blk + L * 0.78, b * 0.5);
  c.moveTo(b * 0.46, blk + 0.6); c.quadraticCurveTo(b * 0.44, blk + L * 0.45, b * 0.5, blk + L * 0.78); c.stroke();
  c.restore();
  // the scroll curls at the leaf tips
  for (const flip of [false, true]) {
    c.save(); if (flip) { c.rotate(Math.PI / 2); c.scale(1, -1); }
    const tx = blk + L * 0.86, ty = b * 0.46 + b * 0.26 * 0.45, r = b * 0.15;
    c.beginPath(); c.arc(tx - r * 0.3, ty + r * 0.75, r, -Math.PI / 2, Math.PI * 1.1);
    c.strokeStyle = grad; c.lineWidth = Math.max(1 / d, b * 0.08); c.stroke();
    c.restore();
  }
  // the boss in its engraved ring
  const bx = blk * 0.5 + o * 0.3, by = bx, br = blk * 0.24;
  c.beginPath(); c.arc(bx, by, br + Math.max(0.5, b * 0.07), 0, Math.PI * 2); c.strokeStyle = 'rgba(70,38,6,0.7)'; c.lineWidth = Math.max(1 / d, 0.3); c.stroke();
  const rg = c.createRadialGradient(bx - br * 0.4 * sx, by - br * 0.4 * sy, br * 0.08, bx, by, br);
  rg.addColorStop(0, '#fffbe4'); rg.addColorStop(0.3, '#f4d27a'); rg.addColorStop(0.75, '#a87420'); rg.addColorStop(1, '#5e3c0c');
  c.fillStyle = rg; c.beginPath(); c.arc(bx, by, br, 0, Math.PI * 2); c.fill();
  // the small leaf pointing into the opening
  if (S >= 9) {
    c.save(); c.translate(blk + 0.2, blk + 0.2); c.rotate(Math.PI / 4);
    shadow(c, d, 1, 0.3, 0.5, 0.55);
    c.beginPath(); c.moveTo(-0.5, 0); c.quadraticCurveTo(b * 0.26, -b * 0.16, b * 0.46, 0); c.quadraticCurveTo(b * 0.26, b * 0.16, -0.5, 0); c.fillStyle = grad; c.fill();
    c.restore();
  }
  c.restore();
}

/** a small gold cartouche centred at (x, y): a lozenge with two scroll tails (bottom rail ornament) */
function cartouche(c: Ctx, d: number, x: number, y: number, s: number, W: number, H: number) {
  c.save();
  shadow(c, d, 1.2, 0.35, 0.6, 0.55);
  const g = goldLeaf(c, 0, 0, W, H);
  c.strokeStyle = g; c.lineWidth = Math.max(1 / d, s * 0.12);
  for (const k of [-1, 1]) {
    c.beginPath(); c.moveTo(x + k * s * 0.7, y);
    c.bezierCurveTo(x + k * s * 1.4, y - s * 0.45, x + k * s * 2.1, y + s * 0.4, x + k * s * 2.6, y);
    c.stroke();
    c.beginPath(); c.arc(x + k * s * 2.6 + k * s * 0.18, y + 0.05, s * 0.18, 0, Math.PI * 2); c.fillStyle = g; c.fill();
  }
  c.beginPath(); c.moveTo(x - s * 0.8, y); c.lineTo(x, y - s * 0.5); c.lineTo(x + s * 0.8, y); c.lineTo(x, y + s * 0.5); c.closePath();
  c.fillStyle = g; c.fill();
  noShadow(c);
  c.beginPath(); c.arc(x, y, s * 0.16, 0, Math.PI * 2); c.fillStyle = '#fff6d0'; c.fill();
  c.restore();
}

// ------------------------------------------------------------------ insets
/** velvet (or leather) into a rect: a soft pile glow up-left of centre, darker to the edges, the frame's inner shadow */
function velvet(c: Ctx, d: number, x: number, y: number, w: number, h: number, tone: VelvetTone, r = 0) {
  const V = LUX.velvet[tone];
  c.save();
  rr(c, x, y, w, h, r); c.clip();
  const g = c.createRadialGradient(x + w * 0.42, y + h * 0.36, 0, x + w * 0.5, y + h * 0.5, Math.max(w, h) * 0.72);
  g.addColorStop(0, V[0]); g.addColorStop(0.55, V[1]); g.addColorStop(1, V[2]);
  c.fillStyle = g; c.fillRect(x, y, w, h);
  if (tone === 'leather') {
    // leather: a fine pebbled grain by rule (tiny lit / dark arcs on a lattice) and a stitched border
    c.strokeStyle = 'rgba(255,220,180,0.05)'; c.lineWidth = 0.4;
    for (let j = 0; j < h; j += 2.2) for (let i = (j / 2.2) % 2 ? 1.1 : 0; i < w; i += 2.2) { c.beginPath(); c.arc(x + i, y + j, 0.6, Math.PI, Math.PI * 1.5); c.stroke(); }
    c.setLineDash([1.6, 1.1]); c.strokeStyle = 'rgba(214,170,96,0.45)'; c.lineWidth = Math.max(1 / d, 0.45);
    c.strokeRect(x + 3, y + 3, w - 6, h - 6); c.setLineDash([]);
  } else {
    // velvet pile: faint long diagonal nap bands
    const n = c.createLinearGradient(x, y, x + w, y + h);
    for (let i = 0; i <= 8; i++) n.addColorStop(i / 8, i % 2 ? 'rgba(255,255,255,0.018)' : 'rgba(0,0,0,0.03)');
    c.fillStyle = n; c.fillRect(x, y, w, h);
  }
  innerShadow(c, x, y, w, h, 0.62);
  c.restore();
}
/** ivory parchment into a rect: warm, paler in the middle, a soft inner shadow */
function parchment(c: Ctx, x: number, y: number, w: number, h: number, r = 0) {
  const P = LUX.parch;
  c.save();
  rr(c, x, y, w, h, r); c.clip();
  const g = c.createRadialGradient(x + w * 0.45, y + h * 0.4, 0, x + w * 0.5, y + h * 0.5, Math.max(w, h) * 0.75);
  g.addColorStop(0, P[0]); g.addColorStop(0.6, P[1]); g.addColorStop(1, P[2]);
  c.fillStyle = g; c.fillRect(x, y, w, h);
  // laid lines: very faint horizontal chain lines of handmade paper
  c.strokeStyle = 'rgba(120,90,40,0.045)'; c.lineWidth = 0.5;
  for (let j = y + 2; j < y + h; j += 3) { c.beginPath(); c.moveTo(x, j); c.lineTo(x + w, j); c.stroke(); }
  innerShadow(c, x, y, w, h, 0.28, '#5a3a14');
  c.restore();
}
function innerShadow(c: Ctx, x: number, y: number, w: number, h: number, a: number, col = '#000000') {
  const edge = (x0: number, y0: number, x1: number, y1: number, rx: number, ry: number, rw: number, rh: number, k: number) => {
    const g = c.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, rgba(col, a * k)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.fillRect(rx, ry, rw, rh);
  };
  const T = Math.min(5, h * 0.25), Lw = Math.min(4, w * 0.2);
  edge(0, y, 0, y + T, x, y, w, T, 1);
  edge(x, 0, x + Lw, 0, x, y, Lw, h, 0.8);
  edge(x + w, 0, x + w - 2, 0, x + w - 2, y, 2, h, 0.45);
  edge(0, y + h, 0, y + h - 1.5, x, y + h - 1.5, w, 1.5, 0.35);
}

// ------------------------------------------------------------------ frames
export interface FrameSpec { inset: 'velvet' | 'parch' | 'lacquer'; tone?: VelvetTone; pad?: [number, number, number, number]; corners?: boolean; cartouche?: boolean; radius?: number }
/**
 * the big panel frame, w x h UI px: a lacquered moulding (pad = the rails' widths, default 8 all round), a gold bead
 * near its outer edge, a gold fillet round the opening, cast corner pieces, and a velvet / parchment opening
 */
function luxFrame_(w: number, h: number, d: number, o: FrameSpec): HTMLCanvasElement {
  d = 1;
  const [cv, c] = luxCanvas(w, h, d);
  const pad = o.pad ?? [8, 8, 8, 8];
  const fl = Math.min(1.1, Math.max(0.6, Math.min(...pad) * 0.13));
  const R = o.radius ?? Math.min(4, Math.min(...pad) * 0.5);
  const ix = pad[0], iy = pad[1], iw = w - pad[0] - pad[2], ih = h - pad[1] - pad[3];
  lacquerRing(c, d, w, h, R, pad);
  // the opening
  if (o.inset === 'velvet') velvet(c, d, ix, iy, iw, ih, o.tone ?? 'teal');
  else if (o.inset === 'parch') parchment(c, ix, iy, iw, ih);
  else { c.fillStyle = LUX.lacq[2]; c.fillRect(ix, iy, iw, ih); }
  // the fine double rule: a gold bead near the outer edge, the fillet round the opening
  const m = Math.min(...pad);
  const b0 = Math.max(1.6, m * 0.24);
  goldRule(c, d, w, h, b0, b0, w - 2 * b0, h - 2 * b0, Math.max(0.5, R - b0 * 0.6), Math.max(0.55, m * 0.085));
  goldFillet(c, d, w, h, ix, iy, iw, ih, fl);
  if (o.corners !== false && m >= 4) {
    const S = Math.max(7, Math.min(15, m * 1.6));
    cornerPiece(c, d, 0, 0, 1, 1, S, m); cornerPiece(c, d, w, 0, -1, 1, S, m);
    cornerPiece(c, d, 0, h, 1, -1, S, m); cornerPiece(c, d, w, h, -1, -1, S, m);
  }
  if (o.cartouche !== false && w >= 170 && pad[3] >= 6) cartouche(c, d, w / 2, h - pad[3] / 2, Math.min(3.2, pad[3] * 0.4), w, h);
  return cv;
}

/** a slimmer card frame (rails `B` wide) around velvet or parchment: sub-panels, settings cards, speech bubbles */
function luxCard_(w: number, h: number, d: number, inset: 'velvet' | 'parch', B = 4, tone: VelvetTone = 'teal'): HTMLCanvasElement {
  d = 1;
  const [cv, c] = luxCanvas(w, h, d);
  const R = 2.5;
  lacquerRing(c, d, w, h, R, [B, B, B, B]);
  if (inset === 'velvet') velvet(c, d, B, B, w - 2 * B, h - 2 * B, tone); else parchment(c, B, B, w - 2 * B, h - 2 * B);
  goldFillet(c, d, w, h, B, B, w - 2 * B, h - 2 * B, 0.6);
  // gold dots in the rail corners and a hairline bead
  if (w >= 40 && h >= 24) {
    goldRule(c, d, w, h, 1.4, 1.4, w - 2.8, h - 2.8, 1.6, 0.4);
    c.save(); shadow(c, d, 0.8, 0.25, 0.4, 0.6);
    for (const [x, y] of [[B / 2, B / 2], [w - B / 2, B / 2], [B / 2, h - B / 2], [w - B / 2, h - B / 2]]) {
      const rg = c.createRadialGradient(x - 0.4, y - 0.4, 0.1, x, y, 1.3);
      rg.addColorStop(0, '#fff6d0'); rg.addColorStop(0.5, '#e0b050'); rg.addColorStop(1, '#7a5014');
      c.fillStyle = rg; c.beginPath(); c.arc(x, y, 1.15, 0, Math.PI * 2); c.fill();
    }
    c.restore();
  }
  return cv;
}

/** an ivory card with a fine gold double rule and tiny gold corner diamonds (tooltips, tags, objectives) */
function luxPaper_(w: number, h: number, d: number): HTMLCanvasElement {
  d = 1;
  const [cv, c] = luxCanvas(w, h, d);
  const R = 2;
  c.save(); rr(c, 0.5, 0.5, w - 1, h - 1, R); c.clip();
  parchment(c, 0, 0, w, h);
  c.restore();
  rr(c, 0.5 / d, 0.5 / d, w - 1 / d, h - 1 / d, R); c.strokeStyle = '#3a2410'; c.lineWidth = 1 / d; c.stroke();
  if (w >= 16 && h >= 12) {
    goldRule(c, d, w, h, 1.6, 1.6, w - 3.2, h - 3.2, 1.2, 0.55);
    if (w >= 30 && h >= 20) {
      rr(c, 2.9, 2.9, w - 5.8, h - 5.8, 0.6); c.strokeStyle = rgba('#a87a2a', 0.55); c.lineWidth = Math.max(1 / d, 0.3); c.stroke();
      c.fillStyle = goldLeaf(c, 0, 0, w, h);
      for (const [x, y] of [[1.6, 1.6], [w - 1.6, 1.6], [1.6, h - 1.6], [w - 1.6, h - 1.6]]) { c.beginPath(); c.moveTo(x, y - 1.3); c.lineTo(x + 1.3, y); c.lineTo(x, y + 1.3); c.lineTo(x - 1.3, y); c.closePath(); c.fill(); }
    }
  }
  return cv;
}

/** a recessed well: velvet, parchment, or a slot (a velvet cubby in a fine gold rim) */
function luxWell_(w: number, h: number, d: number, kind: 'velvet' | 'parch' | 'slot', tone: VelvetTone = 'teal', state: 'off' | 'hover' | 'on' = 'off'): HTMLCanvasElement {
  d = 1;
  const [cv, c] = luxCanvas(w, h, d);
  const R = kind === 'slot' ? Math.min(2.5, w * 0.12) : 2;
  // the lit lower-right lip of the recess and the dark cut edge
  rr(c, 0, 0, w, h, R); c.fillStyle = 'rgba(0,0,0,0.6)'; c.fill();
  if (kind === 'parch') parchment(c, 0.75, 0.75, w - 1.5, h - 1.5, R);
  else velvet(c, d, 0.75, 0.75, w - 1.5, h - 1.5, tone, R);
  if (state === 'hover') { rr(c, 0.75, 0.75, w - 1.5, h - 1.5, R); c.fillStyle = 'rgba(255,230,170,0.07)'; c.fill(); }
  // the gold rim: lit on the far (bottom / right) edge where the light catches the recess lip
  c.save();
  rr(c, 0.4, 0.4, w - 0.8, h - 0.8, R);
  const g = c.createLinearGradient(0, 0, w, h);
  const on = state === 'on';
  g.addColorStop(0, on ? '#8a5c18' : 'rgba(80,50,14,0.9)'); g.addColorStop(0.5, on ? '#e8c060' : 'rgba(150,104,40,0.9)'); g.addColorStop(1, on ? '#fff0b0' : 'rgba(214,168,82,0.95)');
  c.strokeStyle = g; c.lineWidth = on ? 1 : Math.max(1 / d, 0.55); c.stroke();
  c.restore();
  if (on && w >= 14) { rr(c, 1.6, 1.6, w - 3.2, h - 3.2, Math.max(0.5, R - 1)); c.strokeStyle = 'rgba(255,226,140,0.35)'; c.lineWidth = Math.max(1 / d, 0.35); c.stroke(); }
  return cv;
}

/**
 * an embossed gold plaque (dark ink text on it): polished leaf with a cylindrical sheen, notched corners, an engraved
 * line inside its edge and a tiny rivet at each end. flat = a plainer plate (no notches, no rivets)
 */
function luxPlaque_(w: number, h: number, d: number, flat = false, k = 1): HTMLCanvasElement {
  d = 1;
  const [cv, c] = luxCanvas(w, h, d);
  const n = flat ? 0 : Math.min(3, h * 0.22);
  const path = (i: number) => {
    const x = i, y = i, W = w - 2 * i, H = h - 2 * i, q = Math.max(0, n - i * 0.4);
    c.beginPath();
    if (q > 0.2) {
      c.moveTo(x + q, y); c.lineTo(x + W - q, y); c.arc(x + W, y, q, Math.PI, Math.PI / 2, true); c.lineTo(x + W, y + H - q);
      c.arc(x + W, y + H, q, -Math.PI / 2, Math.PI, true); c.lineTo(x + q, y + H); c.arc(x, y + H, q, 0, -Math.PI / 2, true); c.lineTo(x, y + q); c.arc(x, y, q, Math.PI / 2, 0, true);
      c.closePath();
    } else rrPath(c, x, y, W, H, Math.min(2, H * 0.2));
  };
  path(0); c.fillStyle = '#2a1606'; c.fill();
  path(0.7); c.fillStyle = goldBevel(c, 0.7, h - 0.7, k); c.fill();
  // a faint brushed texture and a soft diagonal reflection
  c.save(); path(0.7); c.clip();
  const sg = c.createLinearGradient(0, 0, w, h * 0.6);
  sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.3, 'rgba(255,255,240,0.22)'); sg.addColorStop(0.42, 'rgba(255,255,255,0)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = sg; c.fillRect(0, 0, w, h);
  c.strokeStyle = 'rgba(120,80,20,0.12)'; c.lineWidth = 1 / d;
  for (let y = 1.5; y < h - 1; y += 1.1) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
  c.restore();
  // the engraved line inside the edge: a dark cut with a lit lower lip
  if (h >= 9 && w >= 20) {
    const e = Math.max(1.6, Math.min(2.4, h * 0.16));
    c.save(); path(e); c.strokeStyle = 'rgba(255,246,206,0.6)'; c.lineWidth = Math.max(1 / d, 0.4); c.translate(0.3, 0.35); c.stroke(); c.restore();
    path(e); c.strokeStyle = 'rgba(70,40,6,0.7)'; c.lineWidth = Math.max(1 / d, 0.4); c.stroke();
  }
  if (!flat && w >= 40 && h >= 11) for (const x of [Math.max(3.6, n + 1.4), w - Math.max(3.6, n + 1.4)]) {
    const y = h / 2, rg = c.createRadialGradient(x - 0.35, y - 0.4, 0.1, x, y, 1.1);
    rg.addColorStop(0, '#fffbe6'); rg.addColorStop(0.5, '#c8963a'); rg.addColorStop(1, '#5a3a0c');
    c.fillStyle = rg; c.beginPath(); c.arc(x, y, 1.0, 0, Math.PI * 2); c.fill();
  }
  // the top lit edge
  c.save(); path(0.7); c.clip(); c.fillStyle = 'rgba(255,252,230,0.55)'; c.fillRect(0, 0.7, w, 1 / d); c.restore();
  return cv;
}

/** a lacquered board (HUD instrument plates: light text on lacquer) with the gold bead and small corner pieces */
function luxBoard_(w: number, h: number, d: number, o: { face?: string; corners?: boolean; rim?: number } = {}): HTMLCanvasElement {
  d = 1;
  const [cv, c] = luxCanvas(w, h, d);
  const B = o.rim ?? Math.max(3, Math.min(6, Math.round(Math.min(w, h) * 0.12)));
  const R = Math.min(3, B * 0.7);
  lacquerRing(c, d, w, h, R, [B, B, B, B]);
  // the face: a slightly recessed lacquer panel (or a tinted one)
  const face = o.face ?? LUX.lacq[3];
  c.save(); c.beginPath(); c.rect(B, B, w - 2 * B, h - 2 * B); c.clip();
  const g = c.createLinearGradient(0, B, 0, h - B);
  g.addColorStop(0, mix(face, '#000000', 0.15)); g.addColorStop(0.4, face); g.addColorStop(1, mix(face, '#000000', 0.35));
  c.fillStyle = g; c.fillRect(B, B, w - 2 * B, h - 2 * B);
  const sg = c.createLinearGradient(B, B, w * 0.5, h);
  sg.addColorStop(0, 'rgba(255,236,214,0.08)'); sg.addColorStop(0.4, 'rgba(255,236,214,0)');
  c.fillStyle = sg; c.fillRect(B, B, w - 2 * B, h - 2 * B);
  innerShadow(c, B, B, w - 2 * B, h - 2 * B, 0.55);
  c.restore();
  goldFillet(c, d, w, h, B, B, w - 2 * B, h - 2 * B, 0.6);
  if (B >= 3 && w >= 30 && h >= 18) goldRule(c, d, w, h, B * 0.36, B * 0.36, w - B * 0.72, h - B * 0.72, Math.max(0.5, R - 0.6), 0.45);
  if (o.corners !== false && B >= 4 && w >= 40 && h >= 30) {
    const S = Math.min(10, B * 1.8);
    cornerPiece(c, d, 0, 0, 1, 1, S, B); cornerPiece(c, d, w, 0, -1, 1, S, B); cornerPiece(c, d, 0, h, 1, -1, S, B); cornerPiece(c, d, w, h, -1, -1, S, B);
  }
  return cv;
}

/** a round gold-bezelled disc (a porthole / gauge face), with a velvet or ivory face */
function luxDisc_(w: number, h: number, d: number, o: { face?: string; rimW?: number } = {}): HTMLCanvasElement {
  d = 1;
  const [cv, c] = luxCanvas(w, h, d);
  const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 0.5, rw = o.rimW ?? Math.max(2, R * 0.16);
  c.save(); shadow(c, d, 1.5, 0.4, 0.8, 0.6);
  c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fillStyle = '#2a1606'; c.fill();
  c.restore();
  c.beginPath(); c.arc(cx, cy, R - 0.5, 0, Math.PI * 2); c.fillStyle = goldLeaf(c, cx - R, cy - R, cx + R, cy + R); c.fill();
  // the bezel's convex profile: lit up-left on the outside, the inner edge in shadow
  const rg = c.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.2, cx, cy, R);
  rg.addColorStop(0.7, 'rgba(255,248,220,0)'); rg.addColorStop(0.86, 'rgba(255,248,220,0.28)'); rg.addColorStop(1, 'rgba(60,30,4,0.4)');
  c.fillStyle = rg; c.beginPath(); c.arc(cx, cy, R - 0.5, 0, Math.PI * 2); c.fill();
  // the engraved ring and the opening
  c.beginPath(); c.arc(cx, cy, R - rw * 0.5, 0, Math.PI * 2); c.strokeStyle = 'rgba(80,46,8,0.6)'; c.lineWidth = Math.max(1 / d, 0.35); c.stroke();
  const fr = R - rw;
  c.beginPath(); c.arc(cx, cy, fr, 0, Math.PI * 2); c.fillStyle = '#120806'; c.fill();
  const face = o.face ?? LUX.velvet.teal[1];
  const fg = c.createRadialGradient(cx - fr * 0.2, cy - fr * 0.25, 0, cx, cy, fr);
  fg.addColorStop(0, mix(face, '#ffffff', 0.12)); fg.addColorStop(0.7, face); fg.addColorStop(1, mix(face, '#000000', 0.55));
  c.beginPath(); c.arc(cx, cy, fr - 0.45, 0, Math.PI * 2); c.fillStyle = fg; c.fill();
  // a glass reflection arc
  c.beginPath(); c.arc(cx, cy, fr * 0.8, Math.PI * 1.08, Math.PI * 1.42); c.strokeStyle = 'rgba(255,255,255,0.16)'; c.lineWidth = fr * 0.1; c.lineCap = 'round'; c.stroke();
  return cv;
}

/** a title ribbon / banner: lacquer with gold edges and swallow-tailed ends (light text on it) */
function luxRibbon_(w: number, h: number, d: number, tint = '#5a1a1e'): HTMLCanvasElement {
  d = 1;
  const [cv, c] = luxCanvas(w, h, d);
  const n = Math.min(h * 0.45, 5);
  const path = (i: number) => { c.beginPath(); c.moveTo(i, i); c.lineTo(w - i, i); c.lineTo(w - n - i * 0.5, h / 2); c.lineTo(w - i, h - i); c.lineTo(i, h - i); c.lineTo(n + i * 0.5, h / 2); c.closePath(); };
  path(0); c.fillStyle = '#1a0806'; c.fill();
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, mix(tint, '#ffffff', 0.18)); g.addColorStop(0.3, tint); g.addColorStop(1, mix(tint, '#000000', 0.5));
  path(0.6); c.fillStyle = g; c.fill();
  c.save(); path(0.6); c.clip();
  c.fillStyle = goldLeaf(c, 0, 0, w, h * 2); c.fillRect(0, 1.1, w, 0.6); c.fillRect(0, h - 1.7, w, 0.6);
  c.fillStyle = 'rgba(255,240,220,0.12)'; c.fillRect(0, 0.6, w, h * 0.3);
  c.restore();
  return cv;
}

// ------------------------------------------------------------------ buttons
export type LuxBtnStyle = 'wood' | 'blue' | 'tv' | 'red' | 'green' | 'gold' | 'stone' | 'dark' | 'brass';
/** lacquer faces per style: [top, bottom] */
const FACE: Record<LuxBtnStyle, [string, string]> = {
  wood: ['#6e3720', '#2e130b'], dark: ['#2a4c4e', '#0c2023'], green: ['#2f8c4c', '#0f4a24'], red: ['#b0363c', '#5a1016'],
  blue: ['#3470c0', '#132f66'], stone: ['#626a74', '#2a2f36'], tv: ['#2a4ac0', '#0c1c6a'], gold: ['#fff0b8', '#a87420'], brass: ['#f6d68a', '#94621a'],
};
/**
 * a lacquered button, w x h UI px, its face at [ft, ft + fh) (PixelUI's btnFace), the rest below it the lip: the body
 * (lip colour) under a lacquer face in a gold rim, a gloss band over its upper half, a crisp lit top line. gold /
 * brass are solid leaf with an engraved border.
 */
function luxButton_(style: LuxBtnStyle, state: 'normal' | 'hover' | 'down' | 'disabled' | 'on', w: number, h: number, d: number, face: [number, number]): HTMLCanvasElement {
  d = 1;
  const [cv, c] = luxCanvas(w, h, d);
  const [ft, fh] = face;
  const dis = state === 'disabled';
  const leaf = style === 'gold' || style === 'brass';
  let [top, bot] = FACE[style];
  if (state === 'hover' || state === 'on') { top = mix(top, '#ffffff', 0.12); bot = mix(bot, '#ffffff', 0.08); }
  if (state === 'down') { top = mix(top, '#000000', 0.2); bot = mix(bot, '#000000', 0.15); }
  if (dis) { top = grey(mix(top, '#000000', 0.25)); bot = grey(mix(bot, '#000000', 0.2)); }
  const R = Math.min(3, fh * 0.28);
  // the body (lip) from the face top to the bottom
  rr(c, 0, ft - 1, w, h - ft + 1, R + 0.6); c.fillStyle = '#120604'; c.fill();
  rr(c, 0.6, ft - 0.4, w - 1.2, h - ft - 0.2, R); c.fillStyle = mix(bot, '#000000', 0.45); c.fill();
  // the face
  const fx = 0.6, fy = ft - 0.4, fw = w - 1.2, fhh = fh + 0.4;
  const g = c.createLinearGradient(0, fy, 0, fy + fhh);
  if (leaf && !dis) for (const [t, col] of GOLD_BEVEL) g.addColorStop(t, state === 'hover' || state === 'on' ? mix(col, '#fffbe8', 0.18) : state === 'down' ? mix(col, '#3a2008', 0.15) : col);
  else { g.addColorStop(0, top); g.addColorStop(0.55, mix(top, bot, 0.6)); g.addColorStop(1, bot); }
  rr(c, fx, fy, fw, fhh, R); c.fillStyle = g; c.fill();
  c.save(); rr(c, fx, fy, fw, fhh, R); c.clip();
  // the gloss band over the upper half and a soft diagonal reflection
  const gl = c.createLinearGradient(0, fy, 0, fy + fhh * 0.55);
  gl.addColorStop(0, `rgba(255,255,255,${leaf ? 0.3 : dis ? 0.06 : 0.2})`); gl.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = gl; c.fillRect(fx, fy, fw, fhh * 0.55);
  if (!leaf && !dis) {
    const sg = c.createLinearGradient(fx, fy, fx + fw * 0.5, fy + fhh * 2);
    sg.addColorStop(0, 'rgba(255,240,220,0)'); sg.addColorStop(0.35, 'rgba(255,240,220,0.08)'); sg.addColorStop(0.5, 'rgba(255,240,220,0)');
    c.fillStyle = sg; c.fillRect(fx, fy, fw, fhh);
  }
  if (leaf) { c.strokeStyle = 'rgba(110,70,16,0.13)'; c.lineWidth = 1 / d; for (let y = fy + 1.2; y < fy + fhh; y += 1.1) { c.beginPath(); c.moveTo(fx, y); c.lineTo(fx + fw, y); c.stroke(); } }
  c.restore();
  // the rim: gold round a lacquer key; an engraved border inside a gold key
  if (leaf) {
    if (fw >= 18 && fhh >= 9) {
      rr(c, fx + 1.9, fy + 1.6, fw - 3.8, fhh - 3.2, Math.max(0.5, R - 1.2)); c.strokeStyle = dis ? 'rgba(60,60,60,0.5)' : 'rgba(255,248,214,0.6)'; c.lineWidth = Math.max(1 / d, 0.4);
      c.save(); c.translate(0.3, 0.35); c.stroke(); c.restore();
      c.strokeStyle = dis ? 'rgba(40,40,40,0.6)' : 'rgba(90,52,8,0.7)'; c.stroke();
    }
    rr(c, fx + 0.35, fy + 0.35, fw - 0.7, fhh - 0.7, R); c.strokeStyle = dis ? '#4a4844' : '#5a3608'; c.lineWidth = Math.max(1 / d, 0.5); c.stroke();
  } else {
    const rim = dis ? '#6a6660' : undefined;
    rr(c, fx + 0.45, fy + 0.45, fw - 0.9, fhh - 0.9, Math.max(0.5, R - 0.3));
    c.strokeStyle = rim ?? goldLeaf(c, 0, 0, Math.max(w, 30) * 1.4, h * 2); c.lineWidth = state === 'hover' || state === 'on' ? 1 : 0.85; c.stroke();
    // an inner shadow line under the rim
    rr(c, fx + 1.25, fy + 1.25, fw - 2.5, fhh - 2.5, Math.max(0.5, R - 1)); c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = Math.max(1 / d, 0.35); c.stroke();
  }
  // the crisp lit top line
  if (!dis) { c.beginPath(); c.moveTo(fx + R + 0.5, fy + 0.5 / d + (leaf ? 0 : 0.95)); c.lineTo(fx + fw - R - 0.5, fy + 0.5 / d + (leaf ? 0 : 0.95)); c.strokeStyle = leaf ? 'rgba(255,255,240,0.8)' : 'rgba(255,240,214,0.3)'; c.lineWidth = 1 / d; c.stroke(); }
  if (state === 'on' && !dis) { rr(c, -0.2, ft - 1.2, w + 0.4, h - ft + 1.4, R + 0.8); c.strokeStyle = 'rgba(255,222,130,0.55)'; c.lineWidth = 0.6; c.stroke(); }
  return cv;
}

// ------------------------------------------------------------------ small widgets
/** a folder tab standing on a panel (open at its foot): lacquer in a gold rim; on = lit, a brighter gold */
function luxTab_(state: 'on' | 'hover' | 'off', w: number, h: number, d: number): HTMLCanvasElement {
  d = 1;
  const [cv, c] = luxCanvas(w, h, d);
  const R = Math.min(3, h * 0.25);
  const path = (i: number) => { c.beginPath(); c.moveTo(i, h + 1); c.lineTo(i, R + i); c.arcTo(i, i, R + i, i, R); c.lineTo(w - R - i, i); c.arcTo(w - i, i, w - i, R + i, R); c.lineTo(w - i, h + 1); };
  path(0); c.fillStyle = '#120604'; c.fill();
  const [t0, b0] = state === 'on' ? ['#7a3e24', '#3a180e'] : state === 'hover' ? ['#4e2616', '#26100a'] : ['#38190f', '#1c0b07'];
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, t0); g.addColorStop(1, b0);
  path(0.6); c.fillStyle = g; c.fill();
  c.save(); path(0.6); c.clip();
  const gl = c.createLinearGradient(0, 0, 0, h * 0.6); gl.addColorStop(0, `rgba(255,236,210,${state === 'on' ? 0.22 : 0.1})`); gl.addColorStop(1, 'rgba(255,236,210,0)');
  c.fillStyle = gl; c.fillRect(0, 0, w, h);
  c.restore();
  path(1.05); c.strokeStyle = state === 'on' ? goldLeaf(c, 0, 0, w * 1.4, h * 2) : state === 'hover' ? 'rgba(200,150,70,0.85)' : 'rgba(150,104,48,0.7)'; c.lineWidth = state === 'on' ? 0.9 : 0.6; c.stroke();
  return cv;
}

/** the close key: a garnet lacquer key in a gold bezel with an ivory X; size wide, size + 3 tall (lip below) */
function luxClose_(S: number, state: 'normal' | 'hover' | 'down' | 'disabled', d: number): HTMLCanvasElement {
  d = 1;
  const [cv, c] = luxCanvas(S, S + 3, d);
  const top = state === 'hover' ? 0 : state === 'down' ? 3 : 1;
  const dis = state === 'disabled';
  const R = S * 0.22;
  if (state !== 'down') { rr(c, 0, top + 1.5, S, S + 1.5 - (state === 'hover' ? 0 : 1) + (state === 'hover' ? 1 : 0), R); c.fillStyle = '#1a0806'; c.fill(); }
  rr(c, 0, top, S, S, R); c.fillStyle = '#140604'; c.fill();
  rr(c, 0.5, top + 0.5, S - 1, S - 1, R); c.fillStyle = dis ? '#7a7670' : goldBevel(c, top, top + S, state === 'hover' ? 1.15 : 1); c.fill();
  const b = Math.max(1.6, S * 0.13);
  rr(c, b, top + b, S - 2 * b, S - 2 * b, Math.max(0.5, R - b * 0.6)); c.fillStyle = '#1a0606'; c.fill();
  let [f0, f1] = state === 'hover' ? ['#d04a4a', '#701820'] : state === 'down' ? ['#8a2028', '#4a0c12'] : ['#b0343a', '#5a1016'];
  if (dis) { f0 = '#6a6662'; f1 = '#3a3836'; }
  const g = c.createLinearGradient(0, top + b, 0, top + S - b); g.addColorStop(0, f0); g.addColorStop(1, f1);
  rr(c, b + 0.4, top + b + 0.4, S - 2 * b - 0.8, S - 2 * b - 0.8, Math.max(0.5, R - b * 0.6)); c.fillStyle = g; c.fill();
  const gl = c.createLinearGradient(0, top + b, 0, top + S / 2); gl.addColorStop(0, 'rgba(255,255,255,0.28)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = gl; c.fill();
  // the X
  const m = S * 0.33, lw = Math.max(1.1, S * 0.09);
  c.lineCap = 'round'; c.lineWidth = lw;
  const x = () => { c.beginPath(); c.moveTo(m, top + m); c.lineTo(S - m, top + S - m); c.moveTo(S - m, top + m); c.lineTo(m, top + S - m); };
  c.save(); c.translate(0.3, 0.45); x(); c.strokeStyle = 'rgba(30,0,4,0.7)'; c.stroke(); c.restore();
  x(); c.strokeStyle = dis ? '#d8d4cc' : '#fff3da'; c.stroke();
  return cv;
}

/** a keycap: an ivory (or ebony) key with a soft dish, a dark side and a fine outline */
function luxKeycap_(w: number, h: number, dark: boolean, down: boolean, d: number): HTMLCanvasElement {
  d = 1;
  const [cv, c] = luxCanvas(w, h, d);
  const top = down ? 2 : 0, R = 2;
  rr(c, 0, top, w, h - top, R); c.fillStyle = dark ? '#060302' : '#3a2410'; c.fill();
  rr(c, 0.55, top + 0.55, w - 1.1, h - top - 1.1, R - 0.4); c.fillStyle = dark ? '#1c1512' : '#a88a5c'; c.fill();
  const fh = h - top - (down ? 1 : 3);
  const g = c.createLinearGradient(0, top, 0, top + fh);
  if (dark) { g.addColorStop(0, '#4a3a2c'); g.addColorStop(1, '#1e1612'); } else { g.addColorStop(0, '#fffaf0'); g.addColorStop(1, '#e4d4b0'); }
  rr(c, 0.55, top + 0.55, w - 1.1, fh - 0.55, R - 0.4); c.fillStyle = g; c.fill();
  rr(c, 0.55, top + 0.55, w - 1.1, fh - 0.55, R - 0.4); c.strokeStyle = dark ? 'rgba(214,168,82,0.6)' : 'rgba(184,140,60,0.55)'; c.lineWidth = Math.max(1 / d, 0.4); c.stroke();
  return cv;
}

/** the slider knob: a polished gold lozenge with grip lines (9 x 14 UI px) */
function luxKnob_(state: 'normal' | 'hover' | 'down', d: number): HTMLCanvasElement {
  d = 1;
  const [cv, c] = luxCanvas(9, 14, d);
  const top = state === 'down' ? 1 : 0;
  c.save(); if (state !== 'down') shadow(c, d, 1.2, 0.3, 0.8, 0.6);
  rr(c, 0.5, top + 0.5, 8, 12, 2.4); c.fillStyle = '#2a1606'; c.fill();
  c.restore();
  const g = c.createLinearGradient(1, 0, 8, 0);
  for (const [t, col] of GOLD_BEVEL) g.addColorStop(t, state === 'hover' ? mix(col, '#fffbe8', 0.2) : col);
  rr(c, 1.1, top + 1.1, 6.8, 10.8, 2); c.fillStyle = g; c.fill();
  c.strokeStyle = 'rgba(90,52,8,0.6)'; c.lineWidth = Math.max(1 / d, 0.4);
  for (const y of [4.6, 6.5, 8.4]) { c.beginPath(); c.moveTo(2.6, top + y); c.lineTo(6.4, top + y); c.stroke(); }
  return cv;
}

/** a checkbox: a recessed ivory box in a fine gold rim, a bold emerald tick */
function luxCheck_(on: boolean, hover: boolean, down: boolean, S: number, d: number): HTMLCanvasElement {
  d = 1;
  const [cv, c] = luxCanvas(S, S, d);
  rr(c, 0, 0, S, S, 2); c.fillStyle = '#2a1606'; c.fill();
  rr(c, 0.6, 0.6, S - 1.2, S - 1.2, 1.6); c.fillStyle = goldLeaf(c, 0, 0, S * 2, S * 2); c.fill();
  const g = c.createLinearGradient(0, 1.6, 0, S - 1.6);
  g.addColorStop(0, down ? '#d8c8a0' : '#e8dcbc'); g.addColorStop(1, hover ? '#fffbef' : '#fbf3de');
  rr(c, 1.6, 1.6, S - 3.2, S - 3.2, 1); c.fillStyle = g; c.fill();
  if (on) {
    c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = Math.max(1.4, S * 0.15);
    const tick = () => { c.beginPath(); c.moveTo(S * 0.24, S * 0.52); c.lineTo(S * 0.43, S * 0.71); c.lineTo(S * 0.78, S * 0.27); };
    c.save(); c.translate(0.3, 0.45); tick(); c.strokeStyle = 'rgba(0,30,10,0.5)'; c.stroke(); c.restore();
    tick(); c.strokeStyle = '#1e7a3e'; c.stroke();
  }
  return cv;
}

/** a soft round bubble / light mote (radius r UI px) for the few UI particle effects left */
function luxBubble_(r: number, d: number): HTMLCanvasElement {
  d = 1;
  const S = Math.ceil(r * 2 + 1);
  return luxCached(`bub|${r}|${d}`, () => {
    const [cv, c] = luxCanvas(S, S, d);
    const cx = S / 2, cy = S / 2;
    c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.strokeStyle = 'rgba(214,244,255,0.85)'; c.lineWidth = Math.max(1 / d, r * 0.22); c.stroke();
    c.beginPath(); c.arc(cx - r * 0.38, cy - r * 0.38, Math.max(0.3, r * 0.24), 0, Math.PI * 2); c.fillStyle = '#ffffff'; c.fill();
    return luxPixel(cv);
  });
}

// ------------------------------------------------------------------ ornament for screens
/**
 * a gold filigree divider w UI px wide, 9 tall: fine double hairlines tapering out from a centre lozenge, a small scroll
 * curl on each side of it, a dot at each end. Draw it with ui.img at (cx - w / 2, y).
 */
function luxDivider_(w: number, d: number): HTMLCanvasElement {
  d = 1;
  w = Math.max(24, Math.round(w));
  return luxCached(`div|${w}|${d}`, () => {
    const H = 9, [cv, c] = luxCanvas(w, H, d);
    const cx = w / 2, cy = H / 2;
    const g = goldLeaf(c, 0, 0, w, H * 6);
    c.save(); shadow(c, d, 1, 0.3, 0.5, 0.6);
    // the tapering rules: a long fine line and a shorter one under it, each side
    for (const k of [-1, 1]) {
      c.beginPath(); c.moveTo(cx + k * 9, cy - 0.25); c.lineTo(cx + k * (w / 2 - 2.5), cy - 0.25); c.lineWidth = 0.6; c.strokeStyle = g; c.stroke();
      c.beginPath(); c.moveTo(cx + k * 10, cy + 1.25); c.lineTo(cx + k * (w * 0.32), cy + 1.25); c.lineWidth = Math.max(1 / d, 0.3); c.stroke();
      // the scroll curl beside the lozenge
      c.beginPath(); c.moveTo(cx + k * 4.2, cy); c.bezierCurveTo(cx + k * 6, cy - 3.2, cx + k * 9.2, cy - 2.6, cx + k * 8.6, cy - 0.6);
      c.arc(cx + k * 7.7, cy - 0.9, 0.95, 0, Math.PI * 2 * 0.8, k < 0); c.lineWidth = 0.55; c.stroke();
      c.beginPath(); c.arc(cx + k * (w / 2 - 1.6), cy - 0.25, 0.9, 0, Math.PI * 2); c.fillStyle = g; c.fill();
    }
    c.beginPath(); c.moveTo(cx - 3.4, cy); c.lineTo(cx, cy - 3.2); c.lineTo(cx + 3.4, cy); c.lineTo(cx, cy + 3.2); c.closePath(); c.fillStyle = g; c.fill();
    c.restore();
    c.beginPath(); c.arc(cx, cy, 0.85, 0, Math.PI * 2); c.fillStyle = '#fff8dc'; c.fill();
    return luxPixel(cv);
  });
}

/** a small gold diamond (a list bullet / the menu's selection mark), s UI px across */
function luxGem_(s: number, d: number, lit = true): HTMLCanvasElement {
  d = 1;
  return luxCached(`gem|${s}|${d}|${lit}`, () => {
    const S = s + 2, [cv, c] = luxCanvas(S, S, d), m = S / 2, r = s / 2;
    c.save(); shadow(c, d, 1, 0.3, 0.5, 0.6);
    c.beginPath(); c.moveTo(m - r, m); c.lineTo(m, m - r); c.lineTo(m + r, m); c.lineTo(m, m + r); c.closePath();
    c.fillStyle = lit ? goldBevel(c, m - r, m + r, 1.1) : '#7a5a30'; c.fill();
    c.restore();
    c.beginPath(); c.moveTo(m - r, m); c.lineTo(m, m - r); c.lineTo(m, m); c.closePath(); c.fillStyle = 'rgba(255,252,230,0.5)'; c.fill();
    return luxPixel(cv);
  });
}

/** the shared heading / word styles of the luxury UI (PixelUI text options) */
export const LUX_TEXT = {
  /** a big gold heading (titles over the scene) */
  heading: { font: 'big' as const, color: '#fff3c8', color2: '#d8a245', outline: '#1c0c04', shadow: '#000000' },
  /** a gold small-caps label (section heads) */
  label: { font: 'small' as const, color: '#e8c468', shadow: '#0a0402' },
  /** ivory words over the scene */
  word: { font: 'big' as const, color: '#f3ead2', color2: '#cdbb94', outline: '#140a06', shadow: '#000000' },
  /** the chosen word: warm gold */
  wordHot: { font: 'big' as const, color: '#fff6d4', color2: '#e8b048', outline: '#1e0e04', shadow: '#000000' },
};

// v8f: every painter returns clean pixel art at one texel per UI px
export const luxFrame: typeof luxFrame_ = (...a: Parameters<typeof luxFrame_>) => luxPixel(luxFrame_(...a));
export const luxCard: typeof luxCard_ = (...a: Parameters<typeof luxCard_>) => luxPixel(luxCard_(...a));
export const luxPaper: typeof luxPaper_ = (...a: Parameters<typeof luxPaper_>) => luxPixel(luxPaper_(...a));
export const luxWell: typeof luxWell_ = (...a: Parameters<typeof luxWell_>) => luxPixel(luxWell_(...a));
export const luxPlaque: typeof luxPlaque_ = (...a: Parameters<typeof luxPlaque_>) => luxPixel(luxPlaque_(...a));
export const luxBoard: typeof luxBoard_ = (...a: Parameters<typeof luxBoard_>) => luxPixel(luxBoard_(...a));
export const luxDisc: typeof luxDisc_ = (...a: Parameters<typeof luxDisc_>) => luxPixel(luxDisc_(...a));
export const luxRibbon: typeof luxRibbon_ = (...a: Parameters<typeof luxRibbon_>) => luxPixel(luxRibbon_(...a));
export const luxButton: typeof luxButton_ = (...a: Parameters<typeof luxButton_>) => luxPixel(luxButton_(...a));
export const luxTab: typeof luxTab_ = (...a: Parameters<typeof luxTab_>) => luxPixel(luxTab_(...a));
export const luxClose: typeof luxClose_ = (...a: Parameters<typeof luxClose_>) => luxPixel(luxClose_(...a));
export const luxKeycap: typeof luxKeycap_ = (...a: Parameters<typeof luxKeycap_>) => luxPixel(luxKeycap_(...a));
export const luxKnob: typeof luxKnob_ = (...a: Parameters<typeof luxKnob_>) => luxPixel(luxKnob_(...a));
export const luxCheck: typeof luxCheck_ = (...a: Parameters<typeof luxCheck_>) => luxPixel(luxCheck_(...a));
export const luxBubble = luxBubble_;
export const luxDivider = luxDivider_;
export const luxGem = luxGem_;
