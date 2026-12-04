// v6 "chunky + detailed": the shared 1x pixel buffer + ramps (v8g: the decal sprites are gone; the wood kit,
// src/ui/pixel/wood.ts, paints the UI). Every UI surface is painted at ONE texel per
// UI pixel (the kit scales it up 2x / 3x with nearest filtering, so it reads as true chunky pixel art) and gets its
// richness from hand-placed detail, never from noise or dither:
//
//   Px                       a 1x canvas you paint per pixel (set / get / shade / mix), then done()
//   R.*                      hue-shifted ramps (dark -> light): wood, salt-bleached wood, sea-worn paint, iron, rust,
//                            rope, barnacle, limpet, coralline, kelp, algae, holdfast, water, sand, seaweed paper ...
//   up(cv, d)                        a 1x canvas blown up d x d with nearest pixels (API callers that ask for density)
//
// Light comes from the top-left everywhere; every decal casts a 1 px shadow down-right.

export type C = [number, number, number];
export const hx = (s: string): C => { const v = parseInt(s.replace('#', ''), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
const ramp = (...s: string[]) => s.map(hx);
export const lerpC = (a: C, b: C, t: number): C => [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
/** a deterministic 0..1 from integers (where a knot / chip / barnacle goes: placed by rule, the same every time) */
export const hash = (a: number, b = 0) => { let n = (a * 374761393 + b * 668265263) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };

/** the kit's hue-shifted ramps, dark -> light */
/** v8c: BOLDER ramps: deeper hue-shifted shadows (plum / navy), punchier saturated mids, warm bright lights */
export const R = {
  ink: hx('#0b1622'),
  /** weathered ship planks: plum shadows -> honey lights (9) */
  wood: ramp('#1a0a18', '#34122a', '#561e2a', '#7c3226', '#a4482a', '#c66632', '#e08a40', '#f2b25c', '#ffdc8c'),
  /** salt-bleached driftwood: violet-grey shadows -> bone (7) */
  salt: ramp('#3a2c3c', '#5c4c58', '#80706e', '#a89884', '#cbbc9c', '#e6dab6', '#fff6dc'),
  /** sea-worn teal paint (7) */
  paint: ramp('#03161e', '#062e38', '#08484c', '#0c6862', '#14907a', '#2cb894', '#6ae0b8'),
  /** old white paint flakes (5) */
  chalk: ramp('#5e6866', '#8e9894', '#b8c0b8', '#dce0d4', '#f4f4e8'),
  iron: ramp('#0c0e14', '#1e2230', '#363c4a', '#56606a', '#848e96', '#bcc4c8'),
  rust: ramp('#3a0e08', '#661c10', '#962e16', '#c44a1e', '#e8702c', '#ff9c48'),
  rope: ramp('#200e06', '#44260e', '#704616', '#a06a22', '#cc9234', '#ecbc52', '#ffe48e'),
  barn: ramp('#1c1a22', '#38353c', '#5c5759', '#837c76', '#aaa196', '#cec6b6', '#efe9dc'),
  limpet: ramp('#2a1e1a', '#4c3a30', '#73594a', '#9a7c62', '#c0a080', '#e2c8a4', '#f8ead0'),
  snail: ramp('#2a1004', '#62280c', '#984814', '#cc741e', '#f0a030', '#ffd060', '#fff4c0'),
  shell: ramp('#4a1820', '#7e2e30', '#b2513e', '#d8795a', '#f0a27c', '#fccaa6', '#fff0dc'),
  /** coralline crust: deep magenta -> pale pink (7) */
  coral: ramp('#3e0a26', '#6c1040', '#a01e52', '#d03a68', '#f26484', '#ff9cae', '#ffd8dc'),
  /** kelp fronds (olive-green, warm lights) (7) */
  kelp: ramp('#06200c', '#0c3c12', '#16601a', '#228620', '#3eaa28', '#70cc3a', '#b2ec64'),
  /** algae film: green (6) and the golden-brown diatom fringe (5) */
  algae: ramp('#0a240a', '#143e10', '#206016', '#30821c', '#4ea426', '#78c432'),
  diatom: ramp('#2a1e0c', '#4a3614', '#6c501e', '#8e6c2c', '#b08e44'),
  holdfast: ramp('#160f08', '#2e2210', '#4a3818', '#685022', '#866c32', '#a88c4a'),
  bladder: ramp('#3e2c06', '#78580e', '#b08a18', '#dcb426', '#fce050'),
  /** dark water behind glass (10) */
  water: ramp('#020814', '#041426', '#061e34', '#082a44', '#0a3854', '#0e4864', '#165e74', '#24808a', '#46b4a6', '#9cf0d6'),
  sand: ramp('#4a3620', '#6a5232', '#8c7048', '#ae905e', '#caac76', '#e0c690', '#f2deb0'),
  /** pressed seaweed paper (nori / kelp paper), pale olive-cream (8) */
  paper: ramp('#4c4a2c', '#727044', '#99955e', '#b8b47c', '#d0cc98', '#e2deb4', '#eeebcc', '#f8f6e4'),
  /** the pressed leaves and veins in the paper (5) */
  leaf: ramp('#66703a', '#86924c', '#a2ac62', '#bcc47e', '#d2d89c'),
  brass: ramp('#240808', '#521c08', '#8a3a0c', '#bc6412', '#e4961c', '#fcc436', '#ffe474', '#fffad0'),
  verd: ramp('#0e3a34', '#1a6454', '#2c9a78', '#5cd0a4'),
  glass: ramp('#0a3e3a', '#106a5e', '#22a48a', '#5ad8b8', '#c8fff0'),
  grass: ramp('#06200c', '#0e3c12', '#185e1a', '#268222', '#40a42c', '#6ec840', '#aaea6a'),
};

/** a 1x canvas painted per pixel */
export class Px {
  readonly w: number; readonly h: number;
  readonly D: Uint8ClampedArray;
  readonly cv: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private img: ImageData;
  constructor(w: number, h: number) {
    this.w = Math.max(1, Math.round(w)); this.h = Math.max(1, Math.round(h));
    this.cv = document.createElement('canvas'); this.cv.width = this.w; this.cv.height = this.h;
    this.ctx = this.cv.getContext('2d')!;
    this.img = this.ctx.createImageData(this.w, this.h);
    this.D = this.img.data;
  }
  in(x: number, y: number) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  set(x: number, y: number, c: C, a = 255) {
    x = Math.round(x); y = Math.round(y);
    if (!this.in(x, y)) return;
    const i = (y * this.w + x) * 4; this.D[i] = c[0]; this.D[i + 1] = c[1]; this.D[i + 2] = c[2]; this.D[i + 3] = a;
  }
  a(x: number, y: number) { x = Math.round(x); y = Math.round(y); return this.in(x, y) ? this.D[(y * this.w + x) * 4 + 3] : 0; }
  get(x: number, y: number): C { const i = (Math.round(y) * this.w + Math.round(x)) * 4; return [this.D[i], this.D[i + 1], this.D[i + 2]]; }
  /** recolour an already painted pixel (keeps its alpha) */
  over(x: number, y: number, c: C) { const a = this.a(x, y); if (a) this.set(x, y, c, a); }
  /** darken (k < 1) / lighten an already painted pixel */
  shade(x: number, y: number, k: number) {
    const a = this.a(x, y); if (!a) return;
    const c = this.get(x, y);
    this.set(x, y, k <= 1 ? [c[0] * k, c[1] * k, c[2] * k * 1.04] as C : lerpC(c, [255, 255, 240], k - 1), a);
  }
  /** blend an already painted pixel toward c */
  mix(x: number, y: number, c: C, t: number) { const a = this.a(x, y); if (a) this.set(x, y, lerpC(this.get(x, y), c, t), a); }
  rect(x: number, y: number, w: number, h: number, c: C, a = 255) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c, a); }
  done() { this.ctx.putImageData(this.img, 0, 0); return this.cv; }
}

/** a 1x canvas blown up d x d (nearest): for API callers that still ask for a density */
export function up(cv: HTMLCanvasElement, d: number): HTMLCanvasElement {
  if (d <= 1) return cv;
  const o = document.createElement('canvas'); o.width = cv.width * d; o.height = cv.height * d;
  const x = o.getContext('2d')!; x.imageSmoothingEnabled = false; x.drawImage(cv, 0, 0, o.width, o.height);
  return o;
}
