// v8i P10: the in-run screens' small helpers (run summary, post office, shop and pause cards, prompts, the death
// moment), all on the pixel kit (src/ui/px/kit.ts) in place of the old painted plates:
//   PAL                    the in-run colour names, mapped onto the ONE palette of src/ui/px/sprites.ts
//   plate(w, h, kind)      a 9-slice frame (driftwood, rope card, brass plaque, sunk well) at exact UI px
//   bigText(ui, s, x, y)   floating Alagard at its native 16 px (the old cap sizes are ignored: one size on the grid)
//   bar(ui, ...)           a pixel bar in a sunk well, its fill on a palette ramp, a chip, a gain preview, ticks
//   GLYPH / seaGrapeIcon   small hand-made sprites
import type { PixelUI } from '../pixel/ui';
import { PAL as K, nine, spr } from './kit';

export const PAL = {
  ink: K['0'], ink2: K['0'],
  teal0: K.l, teal: K.m, teal1: K.n, teal2: K.o,
  brass0: K.g, brass1: K.h, brass: K.i, brass2: K.j, glint: K.k,
  cream: K.u, cream1: K.f, cream2: K.e, paper: K.u,
  kelp: K.n, kelp1: K.m, kelp2: K.p,
  coral: K.w, coral1: K.v, coral2: K.x,
  sea: K.D, sea1: K.C, sea2: K.p,
  text: K.u, dim: K.e,
};

const FRAME: Record<string, string> = {
  lacquer: 'drift', board: 'drift', brass: 'plaque', well: 'well', cream: 'card', ribbon: 'plaque', glass: 'well', disc: 'slot',
  nameplate: 'plaque', logbook: 'card', iron: 'slim', sign: 'plaque', drum: 'slot', alcove: 'well',
};
export type PlateKind = keyof typeof FRAME;
/** a framed canvas at w x h UI px (the extra options of the old painted plates are ignored) */
export function plate(w: number, h: number, kind: string = 'lacquer', _o: unknown = {}, _dens = 1): HTMLCanvasElement {
  return nine(FRAME[kind] ?? 'drift', w, h);
}

export interface BigOpts { cap?: number; color?: string; color2?: string; outline?: string | null; shadow?: string | null; align?: 'left' | 'center' | 'right'; alpha?: number }
export function bigMeasure(ui: PixelUI, str: string, _o: BigOpts = {}): number { return str ? ui.measure(str, 'body') : 0; }
/** floating text at its native size, its box top at y; returns its width */
export function bigText(ui: PixelUI, str: string, x: number, y: number, o: BigOpts = {}): number {
  if (!str) return 0;
  ui.text(str, x, y - 2, { font: 'body', color: o.color ?? PAL.text, color2: o.color2, align: o.align, alpha: o.alpha, outline: o.outline, shadow: o.shadow });
  return ui.measure(str, 'body');
}

/** a flat colour canvas (stretched as a backdrop) */
const solidCache = new Map<string, HTMLCanvasElement>();
export function solid(col: string): HTMLCanvasElement {
  let c = solidCache.get(col);
  if (!c) { c = document.createElement('canvas'); c.width = c.height = 2; const x = c.getContext('2d')!; x.fillStyle = col; x.fillRect(0, 0, 2, 2); solidCache.set(col, c); }
  return c;
}

/** a 64 px tileable caustic web in single pale pixels (drawn as a plane at low alpha, its offset sliding) */
let causticCv: HTMLCanvasElement | null = null;
export function caustics(): HTMLCanvasElement {
  if (causticCv) return causticCv;
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d')!, img = x.createImageData(S, S), D = img.data, TAU = Math.PI * 2;
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
    const u = px / S, v = py / S;
    const a = Math.sin(TAU * 2 * u + 1.4 * Math.sin(TAU * v)) + Math.sin(TAU * 2 * v + 1.2 * Math.sin(TAU * u + 0.7));
    const b = Math.sin(TAU * 3 * (u + v) + 1.1 * Math.sin(TAU * 2 * u));
    const m = Math.min(Math.abs(a), Math.abs(b) * 1.6);
    const i = (py * S + px) * 4; D[i] = 166; D[i + 1] = 220; D[i + 2] = 194; D[i + 3] = m < 0.14 ? 150 : 0;
  }
  x.putImageData(img, 0, 0);
  return (causticCv = c);
}

/** the palette ramp nearest a colour: [shadow, base, light] */
const RAMPS: [string, string, string][] = [['y', 'z', 'A'], ['v', 'w', 'x'], ['h', 'i', 'j'], ['m', 'n', 'o'], ['n', 'o', 'p'], ['C', 'D', 'E'], ['q', 'r', 's'], ['c', 'd', 'e'], ['F', 'G', 'H']];
const rampCache = new Map<string, string[]>();
function rampOf(col: string): string[] {
  let r = rampCache.get(col);
  if (r) return r;
  const v = parseInt(col.replace('#', '').slice(0, 6), 16), cr = (v >> 16) & 255, cg = (v >> 8) & 255, cb = v & 255;
  let best = RAMPS[0], bd = 1e9;
  for (const R of RAMPS) {
    const w = parseInt(K[R[1]].slice(1), 16), d = (((w >> 16) & 255) - cr) ** 2 + (((w >> 8) & 255) - cg) ** 2 + ((w & 255) - cb) ** 2;
    if (d < bd) { bd = d; best = R; }
  }
  r = best.map((k) => K[k]); rampCache.set(col, r);
  return r;
}

export interface BarOpts { col: string; chip?: number; flash?: number; ticks?: number; back?: string; gain?: number; gainCol?: string }
/** a pixel bar: a sunk well, the fill in three palette tones with a lit lip, a chip, a gain preview, ticks (UI px) */
export function bar(ui: PixelUI, x: number, y: number, w: number, h: number, v: number, o: BarOpts) {
  x = Math.round(x); y = Math.round(y); w = Math.max(4, Math.round(w)); h = Math.max(3, Math.round(h));
  const R = rampOf(o.col);
  ui.fill(x, y, w, h, K['0']);
  ui.fill(x + 1, y + 1, w - 2, h - 2, K['1']);
  const iw = w - 2, ih = h - 2, fv = Math.round(iw * Math.max(0, Math.min(1, v)));
  if (o.gain !== undefined && o.gain > v) { const gw = Math.round(iw * Math.min(1, o.gain)); for (let i = fv; i < gw; i++) if (i % 2 === 0) ui.fill(x + 1 + i, y + 1, 1, ih, o.gainCol ?? K.j); }
  if (o.chip !== undefined && o.chip > v) { const cw = Math.round(iw * Math.min(1, o.chip)); ui.fill(x + 1 + fv, y + 1, cw - fv, ih, K.f); }
  if (fv > 0) {
    ui.fill(x + 1, y + 1, fv, ih, R[1]);
    if (ih >= 3) { ui.fill(x + 1, y + 1, fv, 1, R[2]); ui.fill(x + 1, y + ih, fv, 1, R[0]); }
    if (fv < iw) ui.fill(x + fv, y + 1, 1, ih, K.u);
  }
  if (o.ticks) for (let t = o.ticks; t < 0.999; t += o.ticks) ui.fill(x + 1 + Math.round(iw * t), y + 1, 1, ih, K['0']);
  if (o.flash && o.flash > 0.5) ui.fill(x + 1, y + 1, Math.max(fv, 1), ih, K.E);
}

// ------------------------------------------------------------------ glyphs
const S = (...rows: string[]) => ({ rows, w: rows[0].length, h: rows.length });
const HOUSE = S(
  '.....00.....',
  '....0ss0....',
  '...0ssrq0...',
  '..0srrrqq0..',
  '.0srrrrrqq0.',
  '000000000000',
  '.0ffeefed00.',
  '.0fkkefe100.',
  '.0fkjefe100.',
  '.0eeeeee100.',
  '.000000000..',
  '..0.....0...',
);
export const GLYPH = {
  house: () => spr(HOUSE, { key: 'gHouse' }),
  bubble: () => spr('bubble'),
  bubbleS: () => spr('bubble1'),
};
const GRAPES = S(
  '.........000......',
  '.......00pp00.....',
  '......0po0po0.....',
  '.....0on00on00....',
  '.....00000000o0...',
  '....0po0.0op0n0...',
  '...0on0n00on000...',
  '...00000n00000po0.',
  '..0po0..n0..0on0..',
  '..0on0..n0...000..',
  '...00..0n0........',
  '......0n0.........',
  '.....0n0..........',
  '....0n0...........',
  '...0m0............',
  '..0m0.............',
  '..00..............',
  '..................',
);
/** SEA GRAPES (the shop's instant heal): a sprig of glassy bead-weed */
export function seaGrapeIcon(): HTMLCanvasElement { return spr(GRAPES, { key: 'gGrapes' }); }

/** a tiny per-pixel painter (hex colours) for the run summary's backdrops */
export class Px {
  private cv: HTMLCanvasElement; private ctx: CanvasRenderingContext2D; private img: ImageData; private d: Uint8ClampedArray;
  constructor(public w: number, public h: number) {
    this.cv = document.createElement('canvas'); this.cv.width = Math.max(1, w); this.cv.height = Math.max(1, h);
    this.ctx = this.cv.getContext('2d')!; this.img = this.ctx.createImageData(this.cv.width, this.cv.height); this.d = this.img.data;
  }
  set(x: number, y: number, c: string, a = 255) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const v = parseInt(c.replace('#', '').slice(0, 6), 16), i = (y * this.w + x) * 4;
    this.d[i] = (v >> 16) & 255; this.d[i + 1] = (v >> 8) & 255; this.d[i + 2] = v & 255; this.d[i + 3] = a;
  }
  done() { this.ctx.putImageData(this.img, 0, 0); return this.cv; }
}
