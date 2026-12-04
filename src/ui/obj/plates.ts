// v5 "diver's kit" pieces shared by the in-run UI (HUD, run summary, post office, pause card, prompts):
//
//   PAL                          the one palette (ink, lacquered teal, brass, cream, kelp, coral, sea blue)
//   plate(w, h, 'lacquer')       a plate canvas at exact UI px (cached). v8g: every kind is a piece of the WOOD kit
//                                (src/ui/pixel/wood.ts): 'lacquer' / 'board' a sea-stained or walnut board, 'brass'
//                                an ochre painted plaque, 'well' a sunk window, 'cream' parchment, 'ribbon' a painted
//                                ribbon (the kind names are kept from v5 for the callers). Clean flat tones: no noise.
//   bigText(ui, '-34 M', x, y, { cap: 18 })   big pixel numerals / titles in Jersey at any size: the Jersey cut and
//                                the integer blow-up that best match the asked cap height (UI px), 1 font px outline
//                                and drop shadow scaled with it, so a numeral is as crisp at 720p as at 4K
//   bar(ui, x, y, w, h, v, ...)  a clean banded fill bar (base / light top row / shadow bottom row, a chip, a flash)
import type { PixelUI } from '../pixel/ui';
import { glyphs, FONTS, capH, type FontName } from '../pixel/font';
import { drumHD } from './platesHd';
import { woodBoard, woodPlaque, woodWell, woodDisc, woodRibbon, woodPaper, W as WD, type Ramp } from '../pixel/wood';
import { ramp } from './pixtex';

export const PAL = {
  // v8c: bolder (deeper teal lacquer, hotter brass, juicier kelp and coral)
  ink: '#0b1222', ink2: '#060a14',
  teal0: '#061e26', teal: '#0a3038', teal1: '#105058', teal2: '#1c7474',
  brass0: '#4a2c0a', brass1: '#8a5a1c', brass: '#c99a44', brass2: '#f0d48a', glint: '#fff8de',
  cream: '#fbefcc', cream1: '#e4cc98', cream2: '#c4a070', paper: '#fffaf0',
  kelp: '#3eaa28', kelp1: '#1e7018', kelp2: '#9ae860',
  coral: '#f04a3a', coral1: '#a8202a', coral2: '#ff9a7a',
  sea: '#2e8ef0', sea1: '#1458a8', sea2: '#8cc8ff',
  text: '#fbefcc', dim: '#9cc4c0',
};

// ------------------------------------------------------------------ big text
const JERSEY: FontName[] = ['hd10', 'hd15', 'hd20'];
/** the Jersey cut and integer blow-up whose cap is closest to `cap` canvas px */
function pick(capCanvas: number): [FontName, number] {
  let best: [FontName, number] = ['hd20', 1], err = 1e9;
  for (const f of JERSEY) {
    if (!FONTS[f]) continue;
    const c = capH(f);
    for (let n = 1; n <= 8; n++) {
      // prefer the bigger cut at the same size (more detail per glyph), and slightly under over slightly over
      const d = c * n - capCanvas, e = Math.abs(d) / capCanvas + (d > 0 ? 0.02 : 0) - c * 0.002;
      if (e < err) { err = e; best = [f, n]; }
    }
  }
  return best;
}
export interface BigOpts { cap: number; color?: string; color2?: string; outline?: string | null; shadow?: string | null; align?: 'left' | 'center' | 'right'; alpha?: number }
function hdOf(ui: PixelUI) { return ui.hd || 1; }
/** width (UI px) bigText would draw */
export function bigMeasure(ui: PixelUI, str: string, o: BigOpts): number {
  if (!str) return 0;
  const hd = hdOf(ui), [f, n] = pick(o.cap * hd);
  const g = glyphs(str, { font: f, color: '#fff', outline: o.outline === undefined ? PAL.ink : o.outline, shadow: o.shadow === undefined ? PAL.ink2 : o.shadow });
  return ((g.w - (o.outline !== null ? 2 : 0) - (o.shadow !== null ? 1 : 0)) * n) / hd;
}
/** big crisp pixel text with its cap top at y (UI px); returns the drawn width in UI px */
export function bigText(ui: PixelUI, str: string, x: number, y: number, o: BigOpts): number {
  if (!str) return 0;
  const hd = hdOf(ui), [f, n] = pick(o.cap * hd);
  const outline = o.outline === undefined ? PAL.ink : o.outline, shadow = o.shadow === undefined ? PAL.ink2 : o.shadow;
  const g = glyphs(str, { font: f, color: o.color ?? PAL.text, color2: o.color2, outline, shadow });
  const tw = (g.w - (outline ? 2 : 0) - (shadow ? 1 : 0)) * n;
  const ctx = ui.ctx, m = ctx.getTransform();
  let dx = Math.round(m.a * x + m.e);
  if (o.align === 'center') dx = Math.round(dx - tw / 2);
  else if (o.align === 'right') dx = Math.round(dx - tw);
  const dy = Math.round(m.d * y + m.f);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false;
  if (o.alpha !== undefined) ctx.globalAlpha = Math.max(0, Math.min(1, o.alpha));
  ctx.drawImage(g.cv, 0, 0, g.w, g.h, dx + g.ox * n, dy + g.oy * n, g.w * n, g.h * n);
  ctx.restore();
  return tw / hd;
}

// ------------------------------------------------------------------ plates
// Every plate is painted per pixel at its exact size in a few flat tones. The DETAIL is structured and placed on
// purpose, never noise: engraved grooves (a dark line over a light one), milgrain beads, slotted screws, worn edges
// where hands would rub, verdigris only in recesses, a fixed set of scratches, glass streaks, stitched hems.
export type PlateKind = 'lacquer' | 'brass' | 'well' | 'cream' | 'ribbon' | 'glass' | 'disc' | 'nameplate' | 'logbook' | 'iron' | 'board' | 'sign' | 'drum' | 'alcove';
type RGB = [number, number, number];
const hx = (s: string): RGB => { const v = parseInt(s.replace('#', '').slice(0, 6), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
export class Px {
  d: Uint8ClampedArray; cv: HTMLCanvasElement; ctx: CanvasRenderingContext2D; img: ImageData;
  constructor(public w: number, public h: number) {
    this.cv = document.createElement('canvas'); this.cv.width = Math.max(1, w); this.cv.height = Math.max(1, h);
    this.ctx = this.cv.getContext('2d')!; this.img = this.ctx.createImageData(this.cv.width, this.cv.height); this.d = this.img.data;
  }
  set(x: number, y: number, c: string | RGB, a = 255) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const [r, g, b] = typeof c === 'string' ? hx(c) : c, i = (y * this.w + x) * 4;
    this.d[i] = r; this.d[i + 1] = g; this.d[i + 2] = b; this.d[i + 3] = a;
  }
  /** set only where something is already painted */
  over(x: number, y: number, c: string) { if (this.a(x, y) > 0) this.set(x, y, c, this.a(x, y)); }
  a(x: number, y: number) { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.d[(y * this.w + x) * 4 + 3]; }
  rect(x: number, y: number, w: number, h: number, c: string, a = 255) { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.set(xx, yy, c, a); }
  hline(x0: number, x1: number, y: number, c: string) { for (let x = x0; x <= x1; x++) this.set(x, y, c); }
  vline(x: number, y0: number, y1: number, c: string) { for (let y = y0; y <= y1; y++) this.set(x, y, c); }
  /** an engraved groove: a dark line with a lit line under / right of it */
  grooveH(x0: number, x1: number, y: number, dark: string, lit: string) { this.hline(x0, x1, y, dark); this.hline(x0 + 1, x1, y + 1, lit); }
  grooveV(x: number, y0: number, y1: number, dark: string, lit: string) { this.vline(x, y0, y1, dark); this.vline(x + 1, y0 + 1, y1, lit); }
  /** a slotted screw head (5x5): ink rim, domed brass lit top-left, a slot at an angle */
  screw(cx: number, cy: number, R: string[], slot = 0) {
    const m = ['.kkk.', 'kabbk', 'kbbck', 'kbccK', '.kKK.'];
    const pal: Record<string, string> = { k: PAL.ink2, K: PAL.ink2, a: R[5], b: R[4], c: R[2] };
    m.forEach((r, y) => { for (let x = 0; x < 5; x++) { const c = pal[r[x]]; if (c) this.set(cx - 2 + x, cy - 2 + y, c); } });
    const sl = [[[-1, 1], [0, 0], [1, -1]], [[-1, 0], [0, 0], [1, 0]], [[0, -1], [0, 0], [0, 1]]][slot % 3];
    for (const [dx, dy] of sl) this.set(cx + dx, cy + dy, R[0]);
  }
  /** a round rivet (3x3) */
  rivet(cx: number, cy: number, R: string[]) { this.set(cx - 1, cy - 1, R[5]); this.set(cx, cy - 1, R[4]); this.set(cx - 1, cy, R[4]); this.set(cx, cy, R[3]); this.set(cx + 1, cy, R[1]); this.set(cx, cy + 1, R[1]); this.set(cx + 1, cy + 1, R[0]); }
  done() { this.ctx.putImageData(this.img, 0, 0); return this.cv; }
}
/** deterministic 0..1 from integers (where a scratch / chip / stain goes: placed by rule, the same every time) */
export const hash = (a: number, b: number) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };

export interface PlateOpts {
  /** rim base colour (a 6-tone ramp is built from it); default brass */
  rim?: string;
  /** face tone (lacquer / glass): default deep teal */
  face?: string;
  /** brass corner pieces + screws (default on for lacquer when big enough) */
  corners?: boolean;
  /** rim width in px (default 3) */
  rimW?: number;
  /** face alpha 0..255 (glass) */
  alpha?: number;
  /** board: x positions (px) of rope lashings round the planks */
  rope?: number[];
  /** board: barnacle clusters on the corners (default on when big enough) */
  barnacles?: boolean;
  /** board: plank height in px (default 13) */
  plank?: number;
  /** board: algae and moss growing along the bottom edge and up the seams (default on when big enough) */
  algae?: boolean;
}
const plateCache = new Map<string, HTMLCanvasElement>();
/** v8g: sea-stained boards for a cool (blue / teal) face colour, walnut otherwise (callers pass the old flat faces) */
function cool(face?: string): boolean {
  if (!face) return true;
  const v = parseInt(face.slice(1, 7), 16), r = (v >> 16) & 255, b = v & 255;
  return b > r;
}
/** a paint for a ribbon from an old rim colour: the nearest of the kit's paints by hue */
function paintFor(rim?: string): Ramp {
  if (!rim) return WD.red;
  const v = parseInt(rim.slice(1, 7), 16), r = (v >> 16) & 255, g = (v >> 8) & 255, b = v & 255;
  if (r > g && r > b) return g > b * 1.4 && g > r * 0.6 ? WD.ochre : WD.red;
  if (g >= r && g >= b) return WD.green;
  return WD.teal;
}
/** v8g: every UI plate is a piece of the wood kit (src/ui/pixel/wood.ts) at one texel per UI px */
const HD_PLATE: Record<PlateKind, (w: number, h: number, d: number, o: PlateOpts & { wood?: string }) => HTMLCanvasElement> = {
  lacquer: (w, h, _d, o) => woodBoard(w, h, { face: cool(o.face) ? WD.sea : WD.walnut, straps: !!o.corners }),
  board: (w, h, _d, o) => woodBoard(w, h, { face: cool(o.face) ? WD.sea : WD.walnut, straps: !!o.corners }),
  iron: (w, h, _d, o) => woodBoard(w, h, { face: cool(o.face) ? WD.sea : WD.walnut, straps: !!o.corners }),
  sign: (w, h, _d, o) => woodBoard(w, h, { face: cool(o.face) ? WD.sea : WD.walnut, straps: true }),
  glass: (w, h, _d, o) => woodWell(w, h, cool(o.face) ? 'sea' : 'walnut'),
  alcove: (w, h) => woodWell(w, h, 'sea'),
  brass: (w, h) => woodPlaque(w, h, { paint: WD.ochre, base: 5, nails: h >= 13 }),
  well: (w, h, _d, o) => woodWell(w, h, cool(o.face) ? 'sea' : 'walnut'),
  cream: (w, h) => woodWell(w, h, 'parch'),
  logbook: (w, h) => woodPaper(w, h),
  disc: (w, h, _d, o) => woodDisc(w, h, { face: cool(o.face) ? WD.sea : WD.walnut }),
  ribbon: (w, h, _d, o) => woodRibbon(w, h, paintFor(o.rim)),
  nameplate: (w, h) => woodRibbon(w, h, WD.red),
  drum: drumHD,
};
/** a painted plate canvas of exactly w x h UI px (cached) */
export function plate(w: number, h: number, kind: PlateKind = 'lacquer', o: PlateOpts = {}, _dens = 1): HTMLCanvasElement {
  w = Math.max(4, Math.round(w)); h = Math.max(4, Math.round(h));
  const key = `${kind}|${w}|${h}|${o.rim ?? ''}|${o.face ?? ''}|${o.corners ?? ''}|${o.rimW ?? ''}|${o.alpha ?? ''}|${o.rope?.join(',') ?? ''}|${o.barnacles ?? ''}|${o.plank ?? ''}|${o.algae ?? ''}`;
  const hit = plateCache.get(key);
  if (hit) return hit;
  // v8g: every plate kind is a wood-kit piece at one texel per UI px
  const cv = HD_PLATE[kind](w, h, 1, o);
  plateCache.set(key, cv);
  if (plateCache.size > 600) plateCache.clear();
  return cv;
}

/**
 * a faceted gem pip on a PixelUI (centre x, y, radius r in UI px): an ink outline, four facets lit from the top
 * left (light / base / shadow / deep), a table highlight and a white glint. `on` false: a dark empty socket.
 */
export function gem(ui: PixelUI, x: number, y: number, r: number, col: string, on = true, alpha = 1) {
  const R = Math.max(2, Math.round(r)), cx = Math.round(x), cy = Math.round(y);
  const G = on ? ramp(col) : ['#05090c', '#0d1a20', '#13262e', '#1a3038', '#22404a', '#2c5058'];
  for (let i = -R - 1; i <= R + 1; i++) { const wd = R + 1 - Math.abs(i); ui.fill(cx - wd, cy + i, wd * 2 + 1, 1, PAL.ink2, alpha); }
  for (let i = -R; i <= R; i++) {
    const wd = R - Math.abs(i);
    for (let j = -wd; j <= wd; j++) {
      const c = i < 0 && j <= 0 ? G[4] : i < 0 ? G[3] : j <= 0 ? G[2] : G[1];
      ui.fill(cx + j, cy + i, 1, 1, c, alpha);
    }
  }
  if (R >= 3) { ui.fill(cx - 1, cy - 1, 2, 1, G[5], alpha); ui.fill(cx, cy, 1, 1, G[3], alpha); }
  if (on) ui.fill(cx - Math.max(1, R - 2), cy - 1, 1, 1, '#ffffff', alpha);
}

// ------------------------------------------------------------------ caustics (a tiled light web, animated by UV offset)
let causticCv: HTMLCanvasElement | null = null;
/**
 * a 64 px tileable caustic web: thin bright lines where two warped sine fields cross zero (integer frequencies so it
 * tiles; maths, not noise). Draw it with PlanePool.drawTiled at low alpha and slide its offset over time.
 */
export function caustics(): HTMLCanvasElement {
  if (causticCv) return causticCv;
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d')!, img = x.createImageData(S, S), D = img.data;
  const TAU = Math.PI * 2;
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
    const u = px / S, v = py / S;
    const a = Math.sin(TAU * 2 * u + 1.4 * Math.sin(TAU * v)) + Math.sin(TAU * 2 * v + 1.2 * Math.sin(TAU * u + 0.7));
    const b = Math.sin(TAU * 3 * (u + v) * 0.5 * 2 / 2 + 1.1 * Math.sin(TAU * 2 * u)) ;
    const m = Math.min(Math.abs(a), Math.abs(b) * 1.6);
    const al = m < 0.12 ? 150 : m < 0.24 ? 70 : 0;
    const i = (py * S + px) * 4; D[i] = 220; D[i + 1] = 250; D[i + 2] = 255; D[i + 3] = al;
  }
  x.putImageData(img, 0, 0);
  causticCv = c;
  return c;
}

/** a flat colour canvas (stretch it: backdrops drawn as planes UNDER a panel's 3D pieces) */
const solidCache = new Map<string, HTMLCanvasElement>();
export function solid(col: string): HTMLCanvasElement {
  let c = solidCache.get(col);
  if (!c) { c = document.createElement('canvas'); c.width = c.height = 2; const x = c.getContext('2d')!; x.fillStyle = col; x.fillRect(0, 0, 2, 2); solidCache.set(col, c); }
  return c;
}

// ------------------------------------------------------------------ bars
export interface BarOpts {
  /** fill colour (a ramp is built from it) */
  col: string;
  /** the pale "just lost" chip, 0..1 (>= v) */
  chip?: number;
  /** 0..1 whole-fill flash (white) */
  flash?: number;
  /** tick marks every `ticks` fraction (e.g. 0.25) */
  ticks?: number;
  /** a dark trough colour */
  back?: string;
  /** a pale "gain preview" segment up to this (>= v) */
  gain?: number;
  gainCol?: string;
}
/** a crisp banded bar: ink frame, trough, the fill in three tones, a chip, ticks (UI px) */
export function bar(ui: PixelUI, x: number, y: number, w: number, h: number, v: number, o: BarOpts) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  const R = ramp(o.col);
  ui.fill(x, y, w, h, PAL.ink2);
  ui.fill(x + 1, y + 1, w - 2, h - 2, o.back ?? '#0a1820');
  ui.fill(x + 1, y + h - 2, w - 2, 1, '#13262e');
  const iw = w - 2, ih = h - 2;
  const fv = Math.round(iw * Math.max(0, Math.min(1, v)));
  if (o.gain !== undefined && o.gain > v) { const gw = Math.round(iw * Math.min(1, o.gain)); ui.fill(x + 1 + fv, y + 1, gw - fv, ih, o.gainCol ?? PAL.brass2, 0.75); }
  if (o.chip !== undefined && o.chip > v) { const cw = Math.round(iw * Math.min(1, o.chip)); ui.fill(x + 1 + fv, y + 1, cw - fv, ih, PAL.cream, 0.9); }
  if (fv > 0) {
    ui.fill(x + 1, y + 1, fv, ih, R[3]);
    if (ih >= 3) { ui.fill(x + 1, y + 1, fv, 1, R[5]); ui.fill(x + 1, y + 1 + ih - 1, fv, 1, R[1]); }
    if (ih >= 6) ui.fill(x + 1, y + 2, fv, Math.max(1, Math.floor(ih * 0.3)) - 1, R[4]);
    // the leading edge
    if (fv < iw) ui.fill(x + fv, y + 1, 1, ih, R[5]);
  }
  if (o.ticks) for (let t = o.ticks; t < 0.999; t += o.ticks) ui.fill(x + 1 + Math.round(iw * t), y + 1, 1, ih, PAL.ink2, 0.55);
  if (o.flash && o.flash > 0) ui.fill(x + 1, y + 1, Math.max(fv, 1), ih, '#ffffff', Math.min(1, o.flash) * 0.8);
}

export interface TubeOpts {
  /** the liquid's colour (a ramp is built from it) */
  col: string;
  /** the pale "just spent" chip, 0..1 (>= v) */
  chip?: number;
  /** 0..1 white flash over the liquid */
  flash?: number;
  /** engraved marks on the glass every `ticks` (e.g. 0.25) */
  ticks?: number;
  /** seconds (moves the bubbles and the meniscus) */
  t?: number;
  /** a faceted crystal vial (mana) instead of round glass with brass collars */
  crystal?: boolean;
  /** a heal pouring in: a glowing segment from v up to `gain` (0..1), in `gainCol` */
  gain?: number; gainCol?: string;
  /** a bright band travelling along the liquid (a heartbeat), 0..1 strength */
  pulse?: number;
}
/**
 * a GLASS TUBE gauge (UI px): brass collars with a screw at both ends (or cut-crystal caps), the glass with its
 * back wall, a long highlight streak and engraved marks, the liquid in three tones with a curved meniscus at its
 * front and bubbles rising through it, the chip of what was just spent. Every element is a placed shape.
 */
export function tube(ui: PixelUI, x: number, y: number, w: number, h: number, v: number, o: TubeOpts) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.max(5, Math.round(h));
  const L = ramp(o.col), B = ramp(PAL.brass), t = o.t ?? 0;
  const cap = o.crystal ? Math.max(4, Math.round(h * 0.7)) : Math.max(5, Math.round(h * 0.85));
  const gx = x + cap, gw = w - cap * 2;
  // the glass: ink outline, a pale rim, the dark back wall (two tones)
  ui.fill(gx - 1, y, gw + 2, h, PAL.ink2);
  ui.fill(gx, y + 1, gw, h - 2, '#0c1c24');
  ui.fill(gx, y + 1 + Math.ceil((h - 2) / 2), gw, Math.floor((h - 2) / 2), '#0a161c');
  const iy = y + 1, ih = h - 2;
  const fv = Math.round(gw * Math.max(0, Math.min(1, v)));
  if (o.chip !== undefined && o.chip > v) { const cw = Math.round(gw * Math.min(1, o.chip)); ui.fill(gx + fv, iy + 1, cw - fv, ih - 1, PAL.cream, 0.85); }
  if (o.gain !== undefined && o.gain > v) {
    // the heal pouring in: a glowing segment with sparkling pixels drifting along it
    const G = ramp(o.gainCol ?? '#ff8ac0'), gw2 = Math.round(gw * Math.min(1, o.gain));
    ui.fill(gx + fv, iy, gw2 - fv, ih, G[3], 0.9); ui.fill(gx + fv, iy, gw2 - fv, 1, G[5], 0.9); ui.fill(gx + fv, iy + ih - 1, gw2 - fv, 1, G[1], 0.9);
    for (let i = 0; i < 4; i++) { const sx = gx + fv + Math.round((((t * 1.7 + i * 0.27) % 1)) * Math.max(1, gw2 - fv - 1)); ui.fill(sx, iy + 1 + (i % Math.max(1, ih - 2)), 1, 1, '#ffffff', 0.9); }
  }
  if (fv > 0) {
    // the liquid: a bright surface row, a light band, the base, a shaded bottom
    ui.fill(gx, iy, fv, ih, L[3]);
    ui.fill(gx, iy, fv, 1, L[5]);
    if (ih >= 5) ui.fill(gx, iy + 1, fv, Math.max(1, Math.floor(ih * 0.3)), L[4]);
    ui.fill(gx, iy + ih - 1, fv, 1, L[1]);
    if (ih >= 6) ui.fill(gx, iy + ih - 2, fv, 1, L[2]);
    // the meniscus: the front of the liquid bulges (top and bottom rows lag a pixel), a bright lip and a glint
    if (fv < gw) {
      ui.fill(gx + fv - 1, iy, 1, 1, '#0c1c24'); ui.fill(gx + fv - 1, iy + ih - 1, 1, 1, '#0a161c');
      ui.fill(gx + fv - 1, iy + 1, 1, ih - 2, L[5]);
      ui.fill(gx + fv, iy + 1 + Math.floor((ih - 2) / 3), 1, Math.max(1, ih - 2 - Math.floor((ih - 2) / 3) * 2), L[4]);
      const wob = Math.round(Math.sin(t * 6) * 0.6);
      ui.fill(gx + fv - 2, iy + 1 + Math.max(0, wob), 1, 1, '#ffffff', 0.8);
    }
    // bubbles: a few rising through the liquid on fixed lanes, wrapping round
    if (ih >= 5 && fv > 8) for (let i = 0; i < Math.max(2, Math.floor(fv / 18)); i++) {
      const lane = ((i * 37) % 97) / 97, sp = 0.6 + ((i * 53) % 7) / 10;
      const bx = gx + 2 + Math.round(((lane + t * 0.04 * sp) % 1) * (fv - 5));
      const by = iy + ih - 2 - Math.round(((t * sp * 0.9 + lane * 3) % 1) * (ih - 2));
      ui.fill(bx, by, 1, 1, L[5]);
      if (i % 2 === 0 && ih >= 7) { ui.fill(bx + 1, by, 1, 1, L[4]); ui.fill(bx, by + 1, 1, 1, L[4]); }
    }
  }
  // a heartbeat: a bright band sweeping along the liquid
  if (o.pulse && o.pulse > 0.01 && fv > 4) { const px = gx + Math.round(((t * 0.9) % 1) * fv); for (let k = -2; k <= 2; k++) if (px + k >= gx && px + k < gx + fv) ui.fill(px + k, iy, 1, ih, k === 0 ? L[5] : L[4], o.pulse * (1 - Math.abs(k) * 0.3)); }
  // engraved marks on the glass, a long highlight streak (broken once) and a short one
  if (o.ticks) for (let k = o.ticks; k < 0.999; k += o.ticks) { const tx = gx + Math.round(gw * k); ui.fill(tx, iy + ih - 2, 1, 2, PAL.ink2, 0.7); ui.fill(tx, iy, 1, 1, '#ffffff', 0.25); }
  if (ih >= 4) { ui.fill(gx + 2, iy + 1, Math.round(gw * 0.55), 1, '#ffffff', 0.35); ui.fill(gx + Math.round(gw * 0.6), iy + 1, Math.round(gw * 0.12), 1, '#ffffff', 0.35); }
  if (o.flash && o.flash > 0) ui.fill(gx, iy, Math.max(fv, 1), ih, '#ffffff', Math.min(1, o.flash) * 0.75);
  // the end caps
  for (const side of [0, 1]) {
    const cx = side ? gx + gw : x;
    if (o.crystal) {
      // a cut-crystal point: a faceted wedge, lit facet top, shaded facet bottom
      const C = ramp('#9a8cff');
      for (let i = 0; i < cap; i++) {
        const k = side ? i : cap - 1 - i; // columns toward the tip
        const half = Math.max(1, Math.round(((h - 1) / 2) * (1 - k / (cap + 1))));
        const mid = y + Math.floor(h / 2);
        const xx = side ? cx + i : cx + i;
        ui.fill(xx, mid - half, 1, half * 2 + 1, PAL.ink2);
        if (half > 1) { ui.fill(xx, mid - half + 1, 1, half - 1, C[4]); ui.fill(xx, mid, 1, half - 1 + 1, C[2]); ui.fill(xx, mid, 1, 1, C[5]); }
      }
      continue;
    }
    // a brass collar: a cylinder (lit top band, base, shaded bottom), a raised ring and a screw dot
    ui.fill(cx, y - 1, cap, h + 2, PAL.ink2);
    ui.fill(cx + 1, y, cap - 2, h, B[3]);
    ui.fill(cx + 1, y, cap - 2, Math.max(1, Math.round(h * 0.3)), B[4]);
    ui.fill(cx + 1, y, cap - 2, 1, B[5]);
    ui.fill(cx + 1, y + h - 1, cap - 2, 1, B[1]);
    const rx = side ? cx + 1 : cx + cap - 3;
    ui.fill(rx, y, 1, h, B[5]); ui.fill(rx + 1, y, 1, h, B[1]);
    const sx = side ? cx + cap - 3 : cx + 2, sy = y + Math.floor(h / 2);
    if (cap >= 5) { ui.fill(sx - 1, sy - 1, 2, 2, B[1]); ui.fill(sx - 1, sy - 1, 1, 1, B[5]); }
  }
}

/** a tiny painted glyph from rows ('k' ink, 'w' white, 'b' brass, ...), cached, for labels like the house mark */
const glyphCache = new Map<string, HTMLCanvasElement>();
export function pixGlyph(name: string, rows: string[], pal: Record<string, string>): HTMLCanvasElement {
  let c = glyphCache.get(name);
  if (c) return c;
  const p = new Px(Math.max(...rows.map((r) => r.length)), rows.length);
  rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) { const col = pal[r[x]]; if (col) p.set(x, y, col); } });
  c = p.done(); glyphCache.set(name, c);
  return c;
}
/**
 * SEA GRAPES (the shop's / the seabed's instant heal, v6): a sprig of glassy green bead-weed (Caulerpa) on a curling
 * runner, 18 x 18. Every bead is a little lit sphere: an ink rim, a shadowed lower-right, a light upper-left, a white
 * glint; a few beads at the back a step darker.
 */
let grapeCv: HTMLCanvasElement | null = null;
export function seaGrapeIcon(): HTMLCanvasElement {
  if (grapeCv) return grapeCv;
  const p = new Px(18, 18);
  const G = ['#0e2a12', '#1d4a1e', '#2f7a2c', '#4fa83a', '#86d05a', '#c8f09a'];
  // the runner: a curling stem from the bottom left, and two side sprigs
  const stem: [number, number][] = [[3, 17], [4, 16], [5, 15], [6, 14], [7, 13], [8, 12], [8, 11], [9, 10], [9, 9], [9, 8], [10, 7], [10, 6], [10, 5]];
  for (const [x, y] of stem) { p.set(x, y, G[1]); p.set(x + 1, y, G[0]); }
  for (const [x, y] of [[8, 12], [7, 11], [6, 10], [5, 10]] as [number, number][]) p.set(x - 1, y, G[1]);
  for (const [x, y] of [[10, 9], [11, 9], [12, 8], [13, 8]] as [number, number][]) p.set(x, y, G[1]);
  const bead = (cx: number, cy: number, back = false) => {
    const o = back ? 1 : 0;
    const rows = ['.kkk.', 'kLHmk', 'kLmdk', 'kmddk', '.kkk.'];
    const pal: Record<string, string> = { k: G[0], H: back ? G[4] : '#ffffff', L: G[4 - o], m: G[3 - o], d: G[2 - o] };
    rows.forEach((r, y) => { for (let x = 0; x < 5; x++) { const c = pal[r[x]]; if (c) p.set(cx - 2 + x, cy - 2 + y, c); } });
  };
  for (const [x, y] of [[12, 3], [7, 3], [14, 6], [5, 7], [15, 10]] as [number, number][]) bead(x, y, true);
  for (const [x, y] of [[10, 2], [8, 6], [12, 6], [3, 9], [7, 9], [13, 11], [10, 12], [16, 13]] as [number, number][]) bead(x, y);
  grapeCv = p.done();
  return grapeCv;
}

/** v6: every small glyph is a little hand-shaded sprite: an ink outline, 4-5 hue-shifted tones lit from the top left */
const GI = '#140a06';
export const GLYPH = {
  // a stilt hut on the reef: a thatched roof in three tones, plank walls, a lit window, a dark door
  house: () => pixGlyph('house6', [
    '.....kk.....',
    '....kTTk....',
    '...kTTRrk...',
    '..kTRRRrrk..',
    '.kTRRRRRrrk.',
    'kkkkkkkkkkkk',
    '.kWWwwWwdkk.',
    '.kWyywWodkk.',
    '.kWyhwWodkk.',
    '.kwwwwwodkk.',
    '.kkkkkkkkk..',
    '..k.....k...',
  ], { k: GI, T: '#f0c070', R: '#c07a34', r: '#7a4420', W: '#f0d49a', w: '#c8a070', d: '#8a6a40', y: '#ffe890', h: '#fff8d0', o: '#3a2010' }),
  // the depth arrow: a sea-glass chevron in four blues with a lit edge
  down: () => pixGlyph('down6', [
    'kkkkkkkkk',
    'kHHLLLLmk',
    '.kHLLLmdk',
    '..kLLmdk.',
    '...kmdk..',
    '....kk...',
  ], { k: GI, H: '#e8f8ff', L: '#8ac8ff', m: '#3d8fd6', d: '#1d5a96' }),
  skull: () => pixGlyph('skull6', ['.kkkkk.', 'kWwwwwk', 'kwkwkdk', 'kwwwwdk', '.kwkdk.', '..kkk..'], { k: GI, W: '#ffffff', w: PAL.cream, d: PAL.cream2 }),
  // a brass pocket watch: a domed rim in four tones, a cream face, the hands at ten past
  clock: () => pixGlyph('clock6', [
    '...kkk...',
    '..kBBbk..',
    '.kBccccdk',
    'kBcckccdk',
    'kBcckkcdk',
    'kbcccccdk',
    '.kbdcccdk',
    '..kkdddk.',
    '...kkkk..',
  ], { k: GI, B: '#f2c66d', b: '#c8913a', c: '#fff4dc', d: '#b8a074' }),
  // a little reef fish: a lit back, a striped flank, a pale belly, an eye with a glint, a forked tail
  fish: () => pixGlyph('fish6', [
    '....kkkk...kk',
    '..kkHHHLk.kLk',
    '.kHLsLLmmkLmk',
    'kwkLsLmmmmmdk',
    'kLLLsmmmddkmk',
    '.kbbbbbddk.kk',
    '..kkkkkkk....',
  ], { k: GI, H: '#d8f0ff', L: '#8ac8ff', m: '#3d8fd6', d: '#1d5a96', s: '#f2c66d', b: '#c8e8f0', w: '#ffffff' }),
  star: () => pixGlyph('star6', ['....k....', '...kHk...', 'kkkkHLkkk', 'kHHLLLmmk', '.kLLLLmk.', '.kLmkmmk.', 'kLmk.kmdk', 'kkk...kkk'], { k: GI, H: '#fff4c8', L: '#f2c66d', m: '#c8913a', d: '#8a5a24' }),
  check: () => pixGlyph('check6', ['.......kk', '......kHk', 'kk...kLmk', 'kHk.kLmk.', '.kLkLmk..', '..kLmk...', '...kk....'], { k: GI, H: '#d8f8a0', L: PAL.kelp2, m: PAL.kelp }),
  // a glassy bubble: a two-tone rim (lit top left, teal-shadowed bottom right), a highlight, a hint of reflection
  bubble: () => pixGlyph('bubble6', ['.kkk.', 'kw.lk', 'k...d', 'l..rd', '.ddd.'], { k: '#e6faff', l: '#b8e4ec', d: '#6ab0bc', w: '#ffffff', r: '#9ad4dc' }),
  bubbleS: () => pixGlyph('bubbleS6', ['.k.', 'kwd', '.d.'], { k: '#e6faff', w: '#ffffff', d: '#6ab0bc' }),
  book: () => pixGlyph('book6', ['.kkkk.kkkk.', 'kWwwwkwwwdk', 'kwbbwkwbbdk', 'kwwwwkwwwdk', 'kwbbwkwbbdk', 'kwwwddwwddk', 'kkkkkkkkkkk', '.rR.....rR.'], { k: '#3a2410', W: PAL.paper, w: PAL.cream, d: PAL.cream1, b: '#a08a64', r: PAL.coral, R: PAL.coral1 }),
  // a parcel in kraft paper: lit top face, shaded side, a red string tied over it, a stamp in the corner
  parcel: () => pixGlyph('parcel6', ['.kkkkkkkk.', 'kHHHrHHHLk', 'kLLLrLLsSk', 'krrrRrrrrk', 'kLLLrLLLdk', 'kddLrLddDk', '.kkkkkkkk.'], { k: GI, H: '#f0d0a0', L: '#c8a070', d: '#9a7448', D: '#6a4a2a', r: '#e0564a', R: '#9a2a24', s: '#3d8fd6', S: '#8ac8ff' }),
  parcelOff: () => pixGlyph('parcelOff6', ['.k.k.k.k.', 'k........', '........k', 'k........', '........k', 'k........', '.k.k.k.k.'], { k: '#6fb8b0' }),
  // a scallop shell pip for the heal clam's charges (full / spent)
  clamPip: () => pixGlyph('clamPip', ['..kkkkk..', '.kHLsLLk.', 'kHLsLsLmk', 'kLsLsLsmk', '.kmsmsmk.', '..kVVVk..', '...kkk...'], { k: GI, H: '#ffd8cc', L: '#f0a090', s: '#c0443e', m: '#b86a6a', V: '#9a5a86' }),
  clamPipOff: () => pixGlyph('clamPipOff', ['..kkkkk..', '.kddddek.', 'kdeedeedk', 'kdedededk', '.kededek.', '..keeek..', '...kkk...'], { k: '#0a141a', d: '#2a3a40', e: '#1a282e' }),
};
