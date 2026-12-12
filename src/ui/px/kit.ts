// v8i P10: the pixel kit's painter. Turns the palette-indexed maps of src/ui/px/sprites.ts into canvases at ONE
// texel per UI px (PixelUI blows them up by its whole-number density with nearest pixels, so every frame, ornament
// and glyph shares the one UI grid), composes 9-slice frames by TILING their edges (never stretching), and places the
// hand details on them (rope lashings over the beams, a shell on big panels) deterministically per size.
//
//   spr('pointer')                 sprite canvas (cached)
//   nine('drift', 160, 90)         a framed panel canvas, 160 x 90 UI px (cached, LRU)
//   NINE.drift.pad                 its content insets
import { PAL, NINE, SPR, COL, type SpriteDef, type NineDef } from './sprites';

export { PAL, NINE, SPR, COL };
export type { SpriteDef, NineDef };

const rgb = new Map<string, [number, number, number]>();
function rgbOf(key: string): [number, number, number] {
  let c = rgb.get(key);
  if (!c) { const v = parseInt(PAL[key].slice(1), 16); c = [(v >> 16) & 255, (v >> 8) & 255, v & 255]; rgb.set(key, c); }
  return c;
}

/** paint a sprite map into a fresh canvas; `remap` swaps palette keys (recolours), '_' stays clear unless mapped */
export function paint(d: SpriteDef, remap?: Record<string, string>, flipX = false): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = d.w; cv.height = d.h;
  const x = cv.getContext('2d')!;
  const img = x.createImageData(d.w, d.h), D = img.data;
  for (let yy = 0; yy < d.h; yy++) {
    const row = d.rows[yy];
    for (let xx = 0; xx < d.w; xx++) {
      let ch = row[flipX ? d.w - 1 - xx : xx];
      if (remap && remap[ch] !== undefined) ch = remap[ch];
      if (ch === '.' || ch === '_' || !PAL[ch]) continue;
      const [r, g, b] = rgbOf(ch), i = (yy * d.w + xx) * 4;
      D[i] = r; D[i + 1] = g; D[i + 2] = b; D[i + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  return cv;
}

const sprCache = new Map<string, HTMLCanvasElement>();
/** a named sprite (SPR) or any sprite def, optionally recoloured / mirrored (cached by name + options) */
export function spr(name: string | SpriteDef, o: { remap?: Record<string, string>; flipX?: boolean; key?: string } = {}): HTMLCanvasElement {
  const d = typeof name === 'string' ? SPR[name] : name;
  const key = (typeof name === 'string' ? name : o.key ?? JSON.stringify(d.rows).slice(0, 80) + d.rows.length) + (o.remap ? JSON.stringify(o.remap) : '') + (o.flipX ? '|f' : '');
  let c = sprCache.get(key);
  if (!c) { c = paint(d ?? SPR.dot, o.remap, o.flipX); sprCache.set(key, c); }
  return c;
}

// ------------------------------------------------------------------ 9-slice
const nineCache = new Map<string, HTMLCanvasElement>();
let nineTexels = 0;
const hs = (a: number, b = 0) => { let n = (a * 374761393 + b * 668265263) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };

/** compose a 9-slice frame at w x h (UI px): corners as drawn, edges and fill tiled from the middle of the map */
export function nineRaw(d: NineDef, w: number, h: number): HTMLCanvasElement {
  const b = d.b, tw = d.w - 2 * b, th = d.h - 2 * b;
  w = Math.max(2 * b + 1, Math.round(w)); h = Math.max(2 * b + 1, Math.round(h));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const x = cv.getContext('2d')!;
  const img = x.createImageData(w, h), D = img.data;
  for (let y = 0; y < h; y++) {
    const sy = y < b ? y : y >= h - b ? d.h - (h - y) : b + ((y - b) % th);
    const row = d.rows[sy];
    for (let xx = 0; xx < w; xx++) {
      const sx = xx < b ? xx : xx >= w - b ? d.w - (w - xx) : b + ((xx - b) % tw);
      const inner = d.fill && y >= b && y < h - b && xx >= b && xx < w - b;
      const ch = inner ? d.fill!.rows[(y - b) % d.fill!.h][(xx - b) % d.fill!.w] : row[sx];
      if (ch === '.' || ch === '_' || !PAL[ch]) continue;
      const [r, g, bb] = rgbOf(ch), i = (y * w + xx) * 4;
      D[i] = r; D[i + 1] = g; D[i + 2] = bb; D[i + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  return cv;
}

/** the hand details a frame kind carries: rope lashings over the top beam, a shell or a starfish on big panels */
function ornament(kind: string, cv: HTMLCanvasElement) {
  const w = cv.width, h = cv.height, x = cv.getContext('2d')!;
  const seed = w * 131 + h * 7 + kind.length;
  if (kind === 'drift' || kind === 'driftSea') {
    // lashings over the top beam at about every 70 px (never too near a corner cap)
    const lash = spr('lashH'), lashV = spr('lashV');
    const n = Math.floor((w - 40) / 70);
    for (let i = 0; i < n; i++) {
      const lx = Math.round(20 + ((i + 0.5) * (w - 40)) / n + (hs(seed, i) - 0.5) * 10) - 2;
      x.drawImage(lash, lx, -1);
    }
    // the sides: one lashing low on the left beam of a tall panel
    if (h > 110) x.drawImage(lashV, -1, Math.round(h * 0.62 + (hs(seed, 9) - 0.5) * 12));
    if (h > 150) x.drawImage(lashV, w - 9, Math.round(h * 0.3 + (hs(seed, 11) - 0.5) * 12));
    // a shell or a starfish caught on the bottom beam of a big panel
    if (w > 150 && h > 70) {
      const sh = hs(seed, 3) > 0.45 ? spr('shell') : spr('star');
      x.drawImage(sh, Math.round(w * (0.18 + hs(seed, 4) * 0.12)), h - 8);
    }
  } else if (kind === 'slim' && w > 70) {
    x.drawImage(spr('rivet2'), 6, 1); x.drawImage(spr('rivet2'), w - 10, 1);
  }
}

/** a framed canvas of a NINE kind at w x h (cached, LRU within a texel budget) */
export function nine(kind: string, w: number, h: number): HTMLCanvasElement {
  const d = NINE[kind] ?? NINE.drift;
  w = Math.max(2 * d.b + 1, Math.round(w)); h = Math.max(2 * d.b + 1, Math.round(h));
  const key = `${kind}|${w}|${h}`;
  let c = nineCache.get(key);
  if (c) { nineCache.delete(key); nineCache.set(key, c); return c; }
  c = nineRaw(d, w, h);
  ornament(kind, c);
  nineCache.set(key, c); nineTexels += w * h;
  while ((nineTexels > 4e6 || nineCache.size > 600) && nineCache.size > 1) {
    const k0 = nineCache.keys().next().value as string, old = nineCache.get(k0)!;
    nineCache.delete(k0); nineTexels -= old.width * old.height;
  }
  return c;
}

/** a rope run of w px (tiles the 'rope' sprite), as a canvas (5 px tall) */
export function ropeRun(w: number): HTMLCanvasElement {
  const key = `rope|${w}`;
  let c = nineCache.get(key);
  if (c) return c;
  const t = spr('rope');
  c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = t.height;
  const x = c.getContext('2d')!;
  for (let i = 0; i < c.width; i += t.width) x.drawImage(t, i, 0);
  nineCache.set(key, c);
  return c;
}

/** blit a canvas at integer UI px on a ctx whose transform is UI px (nearest pixels) */
export function blit(ctx: CanvasRenderingContext2D, cv: CanvasImageSource & { width: number; height: number }, x: number, y: number, alpha = 1) {
  const a0 = ctx.globalAlpha;
  if (alpha !== 1) ctx.globalAlpha = a0 * alpha;
  ctx.drawImage(cv, Math.round(x), Math.round(y));
  if (alpha !== 1) ctx.globalAlpha = a0;
}

/** a 1 px pixel line (Bresenham) on a UI-px ctx */
export function pxLine(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, col: string) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, n = 0;
  ctx.fillStyle = col;
  for (;;) {
    ctx.fillRect(x0, y0, 1, 1);
    if ((x0 === x1 && y0 === y1) || n++ > 2000) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

/** colour of a palette key */
export const pc = (k: string) => PAL[k];

/** a small per-frame pixel buffer (palette keys in, one canvas out): the HUD's live sprites (jelly, coil, bars) */
export class PixBuf {
  cv = document.createElement('canvas');
  private x: CanvasRenderingContext2D;
  private img: ImageData;
  constructor(public w: number, public h: number) {
    this.cv.width = w; this.cv.height = h;
    this.x = this.cv.getContext('2d')!;
    this.img = this.x.createImageData(w, h);
  }
  resize(w: number, h: number) {
    if (w === this.w && h === this.h) return;
    this.w = this.cv.width = w; this.h = this.cv.height = h;
    this.img = this.x.createImageData(w, h);
  }
  clear() { this.img.data.fill(0); return this; }
  set(x: number, y: number, key: string, a = 255) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || !PAL[key]) return;
    const [r, g, b] = rgbOf(key), i = (y * this.w + x) * 4, D = this.img.data;
    D[i] = r; D[i + 1] = g; D[i + 2] = b; D[i + 3] = a;
  }
  /** stamp a sprite map ('.' and '_' left as they are) */
  stamp(d: SpriteDef, ox: number, oy: number, remap?: Record<string, string>, flipX = false) {
    for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) {
      let ch = d.rows[y][flipX ? d.w - 1 - x : x];
      if (remap && remap[ch] !== undefined) ch = remap[ch];
      if (ch !== '.' && ch !== '_') this.set(ox + x, oy + y, ch);
    }
  }
  done() { this.x.putImageData(this.img, 0, 0); return this.cv; }
}

// ------------------------------------------------------------------ screen pieces (what the old wood kit gave)
const big = new Map<string, HTMLCanvasElement>();
let bigTexels = 0;
/** any composed canvas, LRU within a texel budget */
export function cached(key: string, fn: () => HTMLCanvasElement): HTMLCanvasElement {
  let c = big.get(key);
  if (c) { big.delete(key); big.set(key, c); return c; }
  c = fn(); big.set(key, c); bigTexels += c.width * c.height;
  while ((bigTexels > 8e6 || big.size > 1200) && big.size > 1) {
    const k = big.keys().next().value as string, old = big.get(k)!;
    big.delete(k); bigTexels -= old.width * old.height;
  }
  return c;
}

/** the text colours that sit on the kit (all surfaces are dark: words are light and float) */
export const TEXT = {
  text: COL.cream, textDim: COL.wood4,
  heading: { font: 'big' as const, color: COL.brass4, color2: COL.brass3 },
  label: { font: 'small' as const, color: COL.brass3 },
  word: { font: 'big' as const, color: COL.cream },
};

export type Inset = 'walnut' | 'sea' | 'parch' | 'none';
const INSET: Record<Inset, string> = { walnut: 'drift', sea: 'driftSea', parch: 'card', none: 'drift' };
/** a panel frame at w x h (the inset picks the fill: night boards, sea glass, a rope card) */
export function frame(w: number, h: number, o: { inset?: Inset } = {}): HTMLCanvasElement { return nine(INSET[o.inset ?? 'walnut'], w, h); }
/** a sunk well / slot (hover and on light its rim) */
export function well(w: number, h: number, kind: 'walnut' | 'sea' | 'parch' | 'slot' = 'walnut', state: 'off' | 'hover' | 'on' = 'off'): HTMLCanvasElement {
  if (state === 'on') return nine('slotOn', w, h);
  return nine(kind === 'slot' || state === 'hover' ? 'slot' : 'well', w, h);
}
/** a panel frame with a grid of slots sunk into it (cols x rows cells of s px, the grid's top left at gx, gy) */
export function trayFrame(w: number, h: number, o: { inset?: Inset }, cols: number, rows: number, s: number, gx: number, gy: number): HTMLCanvasElement {
  return cached(`tray|${w}|${h}|${o.inset}|${cols}|${rows}|${s}|${gx}|${gy}`, () => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d')!;
    x.drawImage(frame(w, h, o), 0, 0);
    x.drawImage(nine('well', cols * s + 4, rows * s + 4), gx - 2, gy - 2);
    const cell = nine('slot', s, s);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) x.drawImage(cell, gx + i * s, gy + j * s);
    return c;
  });
}
/** a rope rule w px wide with a knot in the middle and at both ends (7 px tall) */
export function ropeDivider(w: number): HTMLCanvasElement {
  w = Math.max(16, Math.round(w));
  return cached(`rdiv|${w}`, () => {
    const c = document.createElement('canvas'); c.width = w; c.height = 7;
    const x = c.getContext('2d')!;
    x.drawImage(ropeRun(w - 8), 4, 1);
    const k = spr('knot');
    x.drawImage(k, 0, 1); x.drawImage(k, w - 5, 1); x.drawImage(k, Math.round(w / 2) - 2, 1);
    return c;
  });
}
/** a round button face r px in radius: an ink rim, a brass bezel lit from the top left, a sea-glass face (down:
 *  sunk and darker; tint: a palette key ramp for the face [shadow, base, light]) */
export function roundArt(r: number, down = false, face: [string, string, string] = ['l', 'm', 'n']): HTMLCanvasElement {
  r = Math.max(4, Math.round(r));
  return cached(`round|${r}|${down}|${face}`, () => {
    const d = r * 2 + 1, b = new PixBuf(d, d), c = r + 0.5;
    for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) {
      const dx = x + 0.5 - c, dy = y + 0.5 - c, q = Math.hypot(dx, dy);
      if (q > r + 0.4) continue;
      const lit = -(dx + dy) / (Math.SQRT2 * (q || 1));
      let k: string;
      if (q > r - 0.6) k = '0';
      else if (q > r - 2.6) k = (down ? -lit : lit) > 0.35 ? 'k' : (down ? -lit : lit) > -0.35 ? 'j' : 'h';
      else if (q > r - 3.6) k = '0';
      else { const f = (down ? lit : -lit); k = f > 0.5 && q > r * 0.4 ? face[0] : face[1]; if (!down && lit > 0.55 && q > r - 6 && q < r - 4.5) k = face[2]; }
      b.set(x, y, k);
    }
    return b.done();
  });
}
/** a rope ring r px in radius (the touch stick's base) */
export function ropeRingArt(r: number): HTMLCanvasElement {
  r = Math.max(6, Math.round(r));
  return cached(`rring|${r}`, () => {
    const d = r * 2 + 1, b = new PixBuf(d, d), c = r + 0.5;
    for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) {
      const dx = x + 0.5 - c, dy = y + 0.5 - c, q = Math.hypot(dx, dy);
      if (q > r + 0.4 || q < r - 4.4) continue;
      if (q > r - 0.6 || q < r - 3.6) { b.set(x, y, '0'); continue; }
      const a = Math.atan2(dy, dx), tw = Math.floor((a / (Math.PI * 2)) * r * 1.6 + q) % 3;
      b.set(x, y, tw === 0 ? 's' : tw === 1 ? 'r' : 'q');
    }
    return b.done();
  });
}
/** a mote (a bubble) and a dust puff for the scene flourishes */
export function moteArt(k: 0 | 1 | 2): HTMLCanvasElement { return spr(k === 2 ? 'bubble' : k === 1 ? 'bubble1' : 'dot'); }
export function puffArt(k: 0 | 1 | 2): HTMLCanvasElement { return spr(k === 0 ? 'puff0' : k === 1 ? 'puff1' : 'puff2'); }

/** the palette colour nearest a hex colour (for art that must sit on the one palette: the cine banners) */
const snapCache = new Map<string, string>();
export function snapPal(hex: string): string {
  let r = snapCache.get(hex);
  if (r) return r;
  const v = parseInt(hex.replace('#', '').slice(0, 6), 16), cr = (v >> 16) & 255, cg = (v >> 8) & 255, cb = v & 255;
  let bd = 1e9; r = hex;
  for (const k of Object.keys(PAL)) {
    const [pr, pg, pb] = rgbOf(k);
    // weighted (redmean) distance
    const rm = (cr + pr) / 2, d = (2 + rm / 256) * (cr - pr) ** 2 + 4 * (cg - pg) ** 2 + (2 + (255 - rm) / 256) * (cb - pb) ** 2;
    if (d < bd) { bd = d; r = PAL[k]; }
  }
  snapCache.set(hex, r);
  return r;
}
