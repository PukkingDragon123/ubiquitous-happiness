// v8g C10 THE CLOTH BANNER, 2D pixel art (the v8h+ direction: the UI is 2D pixel art). A real 2D verlet cloth
// (src/cine/cloth2d.ts) in UI pixels, its top sleeve pinned along a gnarled driftwood pole that hangs on two ropes from
// the top of the frame, RASTERISED IN SOFTWARE onto the HUD's UI pixel grid (one canvas px = one UI px, blown up by the
// UI's integer scale with nearest pixels): every cell of the sheet is two triangles that map the banner's painted face
// (palette INDICES, painted pixel by pixel, Alagard at its native 16 px) and pick each pixel's colour from a small
// hand-picked ramp per palette slot by a light level (the cloth's ripple and how it is pinched or stretched), ordered-
// dithered between bands; a fold that turns over shows the back of the cloth; a 1 px ink line runs round everything.
//   drop in on the ropes (a bounce) -> UNROLL (the rolled part is a little pixel scroll that falls, the sheet showing
//   above it) -> ripple in the current / the breeze and swing -> leave: 'fly' (the pins let go left to right and a gust
//   carries the cloth away), 'up' (reeled up out of frame) or 'down' (yanked down: the boss bar's hand-off)
//
//   const b = new PixelBanner({ style: 'reef', name, sub });  each frame: b.update(dt); b.draw(ui, cx, topY)
import type { PixelUI } from '../ui/pixel/ui';
import { Cloth2D } from './cloth2d';
import { audio } from '../audio/audio';
import { snapPal } from '../ui/px/kit';

export type BannerStyleId = 'reef' | 'kelp' | 'graveyard' | 'arctic' | 'abyss' | 'beach' | 'boss' | 'hadal';
type Emblem = 'shell' | 'frond' | 'anchor' | 'flake' | 'lure' | 'sun' | 'skull' | 'vent';
type Edge = 'swallow' | 'points' | 'torn';
interface PixStyle {
  /** the dyed cloth: deep shadow, shadow, base, light (hand-picked, hue-shifted) */
  cloth: [string, string, string, string];
  /** the trim / emblems: shadow, base, light */
  trim: [string, string, string];
  ink: string; text: [string, string]; textInk: string; sub: string;
  /** the back of the cloth (the roll, a fold turned over): shadow, base, light */
  back: [string, string, string];
  emblem: Emblem; edge: Edge;
}
const STYLES: Record<BannerStyleId, PixStyle> = {
  reef: { cloth: ['#4a1626', '#7c2430', '#b23b34', '#dd6a48'], trim: ['#b0864e', '#f0d49a', '#fff4d0'], ink: '#1e0a12', text: ['#fff6dc', '#ffc75e'], textInk: '#2a0c10', sub: '#ffe6b8', back: ['#40141e', '#682030', '#8a3036'], emblem: 'shell', edge: 'swallow' },
  kelp: { cloth: ['#10241e', '#1c3c28', '#2f5d34', '#55883e'], trim: ['#8a6a2a', '#dcb458', '#fbe8a0'], ink: '#08120c', text: ['#f6f2cc', '#e2c25e'], textInk: '#0a1608', sub: '#e4e0ae', back: ['#0e1e18', '#183224', '#244a2e'], emblem: 'frond', edge: 'points' },
  graveyard: { cloth: ['#140c14', '#2a1a24', '#40282e', '#64403c'], trim: ['#7a6a52', '#cdb88c', '#f0e4c4'], ink: '#080408', text: ['#f0e4c2', '#cfa86a'], textInk: '#0a0406', sub: '#d8caa8', back: ['#120a10', '#22161c', '#322228'], emblem: 'anchor', edge: 'torn' },
  arctic: { cloth: ['#122440', '#203e62', '#2f5e88', '#5a92b8'], trim: ['#8ab0cc', '#e6f4ff', '#ffffff'], ink: '#081428', text: ['#ffffff', '#b8e4ff'], textInk: '#0a1a30', sub: '#dcf0ff', back: ['#10203a', '#1a3456', '#28486c'], emblem: 'flake', edge: 'points' },
  abyss: { cloth: ['#08061a', '#141030', '#221c48', '#3a3070'], trim: ['#2a8a98', '#5adfe6', '#c8ffff'], ink: '#020208', text: ['#eafcff', '#7ef0ff'], textInk: '#02020a', sub: '#a8eef4', back: ['#06051a', '#100c28', '#1a1438'], emblem: 'lure', edge: 'swallow' },
  hadal: { cloth: ['#12060e', '#2a0e1e', '#481a30', '#72304a'], trim: ['#a8502c', '#ff9a5a', '#ffd8a8'], ink: '#060204', text: ['#fff0e0', '#ffb070'], textInk: '#0a0306', sub: '#ffd8b8', back: ['#10060c', '#200a18', '#301222'], emblem: 'vent', edge: 'torn' },
  beach: { cloth: ['#7a3a12', '#b8661e', '#e09a30', '#f8c858'], trim: ['#1a5e6a', '#2e98a6', '#9ae8e8'], ink: '#2a1206', text: ['#fffaf0', '#fff0a8'], textInk: '#4a1e08', sub: '#fff2d0', back: ['#6a3210', '#94521a', '#b87028'], emblem: 'sun', edge: 'swallow' },
  boss: { cloth: ['#1a040a', '#3a0a14', '#62141e', '#902a2c'], trim: ['#9a6a24', '#e2b250', '#fff0b0'], ink: '#0a0204', text: ['#fff2cc', '#f2b440'], textInk: '#140306', sub: '#f4ddb0', back: ['#16040a', '#2e0810', '#46101a'], emblem: 'skull', edge: 'torn' },
};
// v8i P10: every banner colour sits on the UI's one palette (src/ui/px/sprites.ts)
for (const st of Object.values(STYLES)) for (const [k, v] of Object.entries(st)) {
  const o = st as unknown as Record<string, unknown>;
  if (typeof v === 'string' && v.startsWith('#')) o[k] = snapPal(v);
  else if (Array.isArray(v)) o[k] = v.map((c) => (typeof c === 'string' && c.startsWith('#') ? snapPal(c) : c));
}

// palette slots of the painted face (0 = no cloth)
const S_CLOTH = 1, S_DYE = 2, S_TRIM = 3, S_INK = 4, S_TXT0 = 5, S_TXT1 = 6, S_TINK = 7, S_SUB = 8, S_SLEEVE = 9, S_EMB = 10, S_EMBHI = 11, S_DARK = 12;

// little pixel emblems: o = trim, + = trim light, x = ink; an ink ring is added round them
const EMBLEMS: Record<Emblem, string[]> = {
  shell: ['...ooooo...', '..o+o+o+o..', '.o+o+o+o+o.', 'o+o+o+o+o+o', 'o+o+o+o+o+o', '.oo+o+o+oo.', '..oo+o+oo..', '...ooooo...', '....o.o....'],
  frond: ['...o...', '..o+o..', '..o+o..', '.o+oo..', '.o+o...', '..o+o..', '..oo+o.', '...o+o.', '..o+o..', '.o+oo..', '.oo+...', '..o....'],
  anchor: ['....ooo....', '....oxo....', '....ooo....', '..ooooooo..', '.....o.....', '.....o.....', '.....o.....', 'o....o....o', 'oo...o...oo', '.oo..o..oo.', '..ooooooo..', '....ooo....'],
  flake: ['.....o.....', '..o..o..o..', '...o.o.o...', '....o+o....', '.o..o+o..o.', 'ooooo+ooooo', '.o..o+o..o.', '....o+o....', '...o.o.o...', '..o..o..o..', '.....o.....'],
  lure: ['......ooo', '.....o...', '....o....', '....o....', '...o.....', '..ooo....', '.o+++o...', 'o++++oo..', 'o+++++o..', '.o+++o...', '..ooo....'],
  sun: ['.o...o...o.', '..o..o..o..', '...ooooo...', 'oo.o+++o.oo', '...o+x+o...', '..oo+++oo..', '...ox+xo...', 'oo.oo+oo.oo', '...ooooo...', '..o..o..o..', '.o...o...o.'],
  skull: ['..ooooo..', '.o+++++o.', 'o+++++++o', 'o+xx+xx+o', 'o+xx+xx+o', '.o+++++o.', '..o+x+o..', '..o+o+o..', '...ooo...'],
  vent: ['...o.....', '..o+o....', '...o..o..', '.....o+o.', '..o...o..', '.ooooo...', '.o+++o...', 'o++++oo..', 'o+++++o..', 'ooooooo..'],
};

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);
function hex32(h: string): number {
  const n = parseInt(h.slice(1), 16);
  return (255 << 24) | ((n & 255) << 16) | (((n >> 8) & 255) << 8) | ((n >> 16) & 255);
}
function rnd(seed: number) { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

/** Alagard at its native 16 px, read back as a 1-bit mask (it lands on whole pixels at 16 px) */
let textCv: HTMLCanvasElement | null = null;
function textMask(s: string): { w: number; h: number; m: Uint8Array; cap: number } {
  textCv ??= document.createElement('canvas');
  const c = textCv.getContext('2d', { willReadFrequently: true })!;
  c.font = "16px 'Alagard'";
  const w = Math.max(1, Math.ceil(c.measureText(s).width)), h = 20;
  textCv.width = w + 2; textCv.height = h;
  c.font = "16px 'Alagard'"; c.textBaseline = 'alphabetic'; c.fillStyle = '#fff'; c.imageSmoothingEnabled = false;
  c.clearRect(0, 0, w + 2, h); c.fillText(s, 1, 15);
  const d = c.getImageData(0, 0, w + 2, h).data, m = new Uint8Array((w + 2) * h);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 110 ? 1 : 0;
  return { w: w + 2, h, m, cap: 4 };
}

export interface BannerOpts {
  style: BannerStyleId; name: string; sub: string;
  water?: boolean; quick?: boolean; skulls?: number; seed?: number;
}
export type LeaveKind = 'fly' | 'up' | 'down';

export class PixelBanner {
  readonly W: number; readonly H: number;
  done = false;
  private st: PixStyle;
  private face: Uint8Array;
  private ramps: number[][] = [];
  private cloth: Cloth2D;
  private t = 0;
  private unroll = 0;
  private leaving: { kind: LeaveKind; t: number } | null = null;
  private pole = { x: 0, y: -40, vx: 0, vy: 0, rot: 0, rv: 0 };
  private gust = 0;
  private cues = new Set<string>();
  private cv: HTMLCanvasElement | null = null;
  private img: ImageData | null = null;
  private buf: Uint32Array | null = null;
  private placed = false;
  private light: Float32Array;
  constructor(private o: BannerOpts) {
    const st = this.st = STYLES[o.style];
    // ---- size from the words (Alagard 16: ~8 px a letter)
    const name = textMask(o.name.toUpperCase()), sub = o.sub ? textMask(o.sub.toUpperCase()) : null;
    const W = this.W = Math.max(150, Math.min(340, Math.max(name.w + 64, (sub?.w ?? 0) + 44)));
    const H = this.H = (sub ? 64 : 50) + (o.skulls ? 12 : 0);
    // ---- the ramps: [deep, shadow, base, light] per slot
    const c = st.cloth, tr = st.trim;
    const R: Record<number, string[]> = {
      [S_CLOTH]: c, [S_DYE]: [c[1], c[2], c[3], c[3]], [S_SLEEVE]: [c[0], c[0], c[1], c[2]], [S_DARK]: [c[0], c[0], c[1], c[1]],
      [S_TRIM]: [tr[0], tr[0], tr[1], tr[2]], [S_EMB]: [tr[0], tr[0], tr[1], tr[1]], [S_EMBHI]: [tr[0], tr[1], tr[2], tr[2]],
      [S_INK]: [st.ink, st.ink, st.ink, st.ink], [S_TINK]: [st.textInk, st.textInk, st.textInk, st.textInk],
      [S_TXT0]: [st.text[1], st.text[0], st.text[0], st.text[0]], [S_TXT1]: [st.text[1], st.text[1], st.text[1], st.text[0]],
      [S_SUB]: [tr[1], st.sub, st.sub, st.sub],
    };
    for (let s = 0; s <= 12; s++) this.ramps[s] = (R[s] ?? c).map(hex32);
    // ---- paint the face (palette indices)
    const f = this.face = new Uint8Array(W * H);
    const r = rnd((o.seed ?? 1) * 7919 + W);
    const hem = new Float32Array(W);
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1);
      if (st.edge === 'swallow') hem[x] = H - 1 - 12 * (1 - Math.abs(2 * u - 1));
      else if (st.edge === 'points') { const q = (u * 5) % 1; hem[x] = H - 1 - 8 * Math.abs(q * 2 - 1); }
      else hem[x] = H - 2 - Math.floor(r() * 3) - (r() < 0.08 ? 4 + Math.floor(r() * 6) : 0);
    }
    if (st.edge === 'torn') for (let x = 1; x < W - 1; x++) hem[x] = Math.min(hem[x], (hem[x - 1] + hem[x + 1]) / 2 + 2);
    const set = (x: number, y: number, s: number) => { if (x >= 0 && y >= 0 && x < W && y < H && f[y * W + x]) f[y * W + x] = s; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (y <= hem[x]) f[y * W + x] = S_CLOTH;
    // uneven dye: soft blotches of the lighter dye, dithered at their edges
    const blobs = Array.from({ length: 9 }, () => ({ x: r() * W, y: r() * H, rr: 14 + r() * 30 }));
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let v = 0;
      for (const b of blobs) v = Math.max(v, 1 - Math.hypot((x - b.x) / b.rr, (y - b.y) / (b.rr * 0.6)));
      if (v + BAYER[(x & 3) + (y & 3) * 4] * 0.5 > 0.45) set(x, y, S_DYE);
    }
    if (o.style === 'beach') for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if ((x + 4) % 20 < 8) set(x, y, S_DYE);
    // the trim band, following the hem
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!f[y * W + x]) continue;
      const d = Math.min(x, W - 1 - x, Math.floor(hem[x] - y));
      if (y < 6) continue;
      if (d === 2 || d === 5) f[y * W + x] = S_DARK;
      else if (d === 3 || d === 4) f[y * W + x] = S_TRIM;
    }
    // the sleeve round the pole, its stitched hem
    for (let y = 0; y < 6; y++) for (let x = 0; x < W; x++) set(x, y, y === 5 ? ((x >> 1) & 1 ? S_TRIM : S_SLEEVE) : S_SLEEVE);
    // stains and wear
    for (let i = 0; i < 8; i++) { const sx = Math.floor(r() * W), sy = 8 + Math.floor(r() * (H - 16)); for (let k = 0; k < 5; k++) set(sx + Math.floor(r() * 3), sy + Math.floor(r() * 2), S_DARK); }
    // ---- the words: inked, a drop shadow, a two-tone fill (top / bottom of the caps)
    const stamp = (tm: ReturnType<typeof textMask>, x0: number, y0: number, top: number, bot: number, ink: number) => {
      const at = (x: number, y: number) => x >= 0 && y >= 0 && x < tm.w && y < tm.h && tm.m[y * tm.w + x] === 1;
      for (let y = -1; y <= tm.h; y++) for (let x = -1; x <= tm.w; x++) {
        if (at(x, y)) continue;
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (at(x + dx, y + dy)) { near = true; break; }
        if (near || at(x - 1, y - 1) || at(x - 1, y - 2) || at(x, y - 2)) set(x0 + x, y0 + y, ink);
      }
      for (let y = 0; y < tm.h; y++) for (let x = 0; x < tm.w; x++) if (at(x, y)) set(x0 + x, y0 + y, y < 9 ? top : bot);
    };
    const nameY = sub ? 9 : 12;
    stamp(name, Math.round(W / 2 - name.w / 2), nameY, S_TXT0, S_TXT1, S_TINK);
    // emblems either side of the name
    const em = EMBLEMS[st.emblem], eh = em.length, ew = em[0].length;
    const emb = (x0: number, y0: number, flip: boolean) => {
      const at = (x: number, y: number) => y >= 0 && y < eh && x >= 0 && x < ew && em[y][flip ? ew - 1 - x : x] !== '.';
      for (let y = -1; y <= eh; y++) for (let x = -1; x <= ew; x++) {
        if (at(x, y)) { const ch = em[y][flip ? ew - 1 - x : x]; set(x0 + x, y0 + y, ch === '+' ? S_EMBHI : ch === 'x' ? S_INK : S_EMB); continue; }
        if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) set(x0 + x, y0 + y, S_INK);
      }
    };
    const ey = nameY + 8 - Math.floor(eh / 2);
    const ex = Math.max(10, Math.round(W / 2 - name.w / 2 - ew - 8));
    emb(ex, ey, false); emb(W - ex - ew, ey, true);
    if (sub) {
      const sy = nameY + 20;
      stamp(sub, Math.round(W / 2 - sub.w / 2), sy, S_SUB, S_SUB, S_TINK);
      // flourishes: a line with a diamond end, either side, when there's room
      const fy = sy + 9;
      for (const side of [-1, 1]) {
        const x0 = Math.round(W / 2 + side * (sub.w / 2 + 4)), x1 = Math.round(W / 2 + side * Math.min(W / 2 - 12, sub.w / 2 + 26));
        if (side * (x1 - x0) < 6) continue;
        for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) { set(x, fy, S_TRIM); set(x, fy + 1, S_INK); }
        for (let k = -2; k <= 2; k++) { set(x1, fy + k, S_TRIM); set(x1 + k, fy, S_TRIM); }
      }
      const n = o.skulls ?? 0;
      const sk = EMBLEMS.skull;
      for (let i = 0; i < n; i++) {
        const x0 = Math.round(W / 2 + (i - (n - 1) / 2) * 13 - 4), y0 = sy + 18;
        for (let y = -1; y <= sk.length; y++) for (let x = -1; x <= sk[0].length; x++) {
          const at = (xx: number, yy: number) => yy >= 0 && yy < sk.length && xx >= 0 && xx < sk[0].length && sk[yy][xx] !== '.';
          if (at(x, y)) { const ch = sk[y][x]; set(x0 + x, y0 + y, ch === 'x' ? S_INK : ch === '+' ? S_EMBHI : S_EMB); }
          else if (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) set(x0 + x, y0 + y, S_INK);
        }
      }
    }
    // ---- the sheet
    const nx = Math.max(10, Math.round(W / 11) + 1), ny = Math.max(6, Math.round(H / 9) + 1);
    this.cloth = new Cloth2D(nx, ny, W, H);
    this.light = new Float32Array(nx * ny);
  }

  get leavingNow() { return !!this.leaving; }
  leave(kind: LeaveKind) {
    if (this.leaving) return;
    this.leaving = { kind, t: 0 };
    audio.play(kind === 'fly' ? 'magic_whoosh1' : 'swish_b', { vol: 0.35, rate: kind === 'down' ? 0.8 : 1, dry: true });
    audio.play(kind === 'fly' ? 'cloth1' : 'rope_twang1', { vol: kind === 'fly' ? 0.45 : 0.25, rate: 1.2, dry: true });
  }
  private cue(id: string, fn: () => void) { if (!this.cues.has(id)) { this.cues.add(id); fn(); } }

  /** advance (the pole's spring, the unroll, the cloth) with the banner's top centre at (cx, topY) in UI px */
  update(dt: number, cx: number, topY: number) {
    if (this.done) return;
    this.t += dt;
    const q = this.o.quick ? 1.7 : 1, t = this.t * q;
    const P = this.pole, L = this.leaving, c = this.cloth;
    if (!this.placed) { this.placed = true; P.x = cx; P.y = -16; c.place(cx - this.W / 2, P.y + 1); }
    // ---- the pole: a spring onto its place, then a slow swing; leaving, it's reeled or yanked away
    if (L) {
      L.t += dt;
      if (L.kind === 'up') P.vy -= dt * 900;
      else if (L.kind === 'down') P.vy += dt * 1900;
      else { P.vy -= dt * 260 * Math.min(1, L.t * 2); this.gust = Math.min(1, L.t * 2.4); }
      P.x += P.vx * dt; P.y += P.vy * dt;
      const H = this.H;
      const gone = L.kind === 'fly' ? L.t > 1.6 : L.kind === 'up' ? P.y < -H - 30 : P.y > topY + 420;
      if (gone || L.t > 2.4) { this.done = true; return; }
    } else {
      const tx = cx + Math.sin(this.t * 0.9) * 1.5, ty = topY + Math.sin(this.t * 1.3) * 1;
      P.vx += ((tx - P.x) * 60 - P.vx * 8) * dt; P.vy += ((ty - P.y) * 60 - P.vy * 8) * dt;
      P.x += P.vx * dt; P.y += P.vy * dt;
      this.gust = Math.max(0, this.gust - dt * 0.6);
    }
    const rotT = (L?.kind === 'fly' ? 0.2 : 0) + P.vx * 0.0012 + Math.sin(this.t * 1.1) * 0.012;
    P.rv += ((rotT - P.rot) * 40 - P.rv * 6) * dt; P.rot += P.rv * dt;
    // ---- unroll once it lands
    const u0 = 0.2;
    if (t > u0) {
      this.cue('unroll', () => { audio.play('cloth1', { vol: 0.5, dry: true }); audio.play('rope_creak1', { vol: 0.22, rate: 1.1, dry: true }); });
      const k = Math.min(1, (t - u0) / 0.6);
      this.unroll = 1 - (1 - k) ** 2.2;
    }
    if (t > u0 + 0.6) this.cue('snap', () => { this.gust = 0.5; audio.play('rope_twang2', { vol: 0.2, rate: 0.9, dry: true }); });
    // ---- pins: the sleeve on the pole (let go left to right on a 'fly'), the rolled rows on the falling roll
    const { nx, ny } = c, W = this.W, dy = this.H / (ny - 1);
    const cos = Math.cos(P.rot), sin = Math.sin(P.rot);
    const release = L?.kind === 'fly' ? L.t / 0.4 : -1;
    for (let i = 0; i < nx; i++) {
      const k = c.idx(i, 0), lx = c.rx[k] - W / 2;
      if (release >= 0 && i / (nx - 1) < release) { if (c.pinned(k)) c.free(k); continue; }
      c.setPin(k, P.x + lx * cos, P.y + 1 + lx * sin);
    }
    const rr = this.unroll * (ny - 1);
    this.rollRow = rr;
    if (rr < ny - 1) {
      const rollY = (P.y + 1) + rr * dy;
      for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = c.idx(i, j);
        if (j <= rr) { if (c.pinned(k)) c.free(k); continue; }
        const lx = c.rx[k] - W / 2;
        c.setPin(k, P.x + lx * cos, rollY + lx * sin);
      }
    } else for (let k = nx; k < c.n; k++) if (c.pinned(k)) c.free(k);
    // ---- step: buoyant in the slow current, livelier in the breeze; a ripple that grows toward the hem
    const water = this.o.water ?? true, gust = this.gust, fly = L?.kind === 'fly';
    c.step(dt, {
      gravity: fly ? -140 : water ? 150 : 380,
      drag: water ? 3 : 1.4,
      wind: (_x, y, row, tt) => (water ? 26 : 70) * (0.5 + 0.5 * Math.sin(tt * 1.3 + y * 0.05)) * row + gust * (fly ? 900 : 260) * (0.3 + row),
      ripple: (x, row, tt) => (water ? 420 : 820) * row * row * Math.sin(x * 0.06 - tt * (water ? 2.6 : 5.2)) + gust * 400 * row * Math.sin(x * 0.11 - tt * 9),
    });
    // ---- the light at each particle: a travelling ripple (its slope faces the light or turns away), plus how
    //      the sheet is pinched or stretched across (a pinched column is a fold turning away)
    const tt = c.t;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = c.idx(i, j), row = j / (ny - 1);
      const amp = (water ? 0.9 : 1.3) * (0.25 + 0.75 * row) + gust * 1.2;
      const slope = Math.cos(c.rx[k] * 0.07 - tt * (water ? 2.4 : 4.8) + j * 0.5) * amp;
      const a = c.idx(Math.max(0, i - 1), j), b = c.idx(Math.min(nx - 1, i + 1), j);
      const span = Math.hypot(c.x[b] - c.x[a], c.y[b] - c.y[a]) / Math.max(1e-3, c.rx[b] - c.rx[a]);
      this.light[k] = 2.0 + slope * 1.15 + (span - 1) * 4 * Math.sign(slope || 1) - row * 0.2;
    }
  }
  private rollRow = 0;

  /** rasterise onto the UI's pixel grid */
  draw(ui: PixelUI) {
    if (this.done || !this.placed) return;
    const UW = ui.w, UH = ui.h;
    if (!this.cv || this.cv.width !== UW || this.cv.height !== UH) {
      this.cv = document.createElement('canvas'); this.cv.width = UW; this.cv.height = UH;
      this.img = new ImageData(UW, UH); this.buf = new Uint32Array(this.img.data.buffer);
    }
    const buf = this.buf!, c = this.cloth, st = this.st, face = this.face, W = this.W, H = this.H;
    buf.fill(0);
    let bx0 = UW, by0 = UH, bx1 = 0, by1 = 0;
    const back = [hex32(st.back[0]), hex32(st.back[0]), hex32(st.back[1]), hex32(st.back[2])];
    const tri = (a: number, b: number, d: number) => {
      const ax = c.x[a], ay = c.y[a], bxx = c.x[b], byy = c.y[b], dx = c.x[d], dyy = c.y[d];
      const area = (bxx - ax) * (dyy - ay) - (byy - ay) * (dx - ax);
      if (Math.abs(area) < 0.05) return;
      const flipped = area < 0;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bxx, dx))), x1 = Math.min(UW - 1, Math.ceil(Math.max(ax, bxx, dx)));
      const y0 = Math.max(0, Math.floor(Math.min(ay, byy, dyy))), y1 = Math.min(UH - 1, Math.ceil(Math.max(ay, byy, dyy)));
      if (x1 < x0 || y1 < y0) return;
      const ua = c.rx[a], va = c.ry[a], ub = c.rx[b], vb = c.ry[b], ud = c.rx[d], vd = c.ry[d];
      const la = this.light[a], lb = this.light[b], ld = this.light[d];
      const inv = 1 / area;
      for (let y = y0; y <= y1; y++) {
        const py = y + 0.5;
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5;
          const w1 = ((px - ax) * (dyy - ay) - (py - ay) * (dx - ax)) * inv;
          const w2 = ((bxx - ax) * (py - ay) - (byy - ay) * (px - ax)) * inv;
          const w0 = 1 - w1 - w2;
          if (w0 < -0.001 || w1 < -0.001 || w2 < -0.001) continue;
          const u = Math.min(W - 1, Math.max(0, Math.floor(w0 * ua + w1 * ub + w2 * ud)));
          const v = Math.min(H - 1, Math.max(0, Math.floor(w0 * va + w1 * vb + w2 * vd)));
          const s = face[v * W + u];
          if (!s) continue;
          const l = w0 * la + w1 * lb + w2 * ld + BAYER[(x & 3) + (y & 3) * 4] * 0.55;
          const lv = l < 0.5 ? 0 : l < 1.5 ? 1 : l < 2.5 ? 2 : 3;
          buf[y * UW + x] = flipped ? back[Math.min(3, lv)] : this.ramps[s][lv];
          if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
        }
      }
    };
    const { nx, ny } = c;
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = c.idx(i, j), b = a + 1, d = a + nx, e = d + 1;
      tri(a, b, d); tri(b, e, d);
    }
    const put = (x: number, y: number, col: number) => {
      x = Math.round(x); y = Math.round(y);
      if (x < 0 || y < 0 || x >= UW || y >= UH) return;
      buf[y * UW + x] = col;
      if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
    };
    // ---- the roll (while it unrolls): a little scroll of the cloth's back, a spiral end
    if (this.rollRow < ny - 1) {
      const j = Math.min(ny - 1, Math.ceil(this.rollRow));
      const L0 = c.idx(0, j), R0 = c.idx(nx - 1, j);
      const lx = c.x[L0], ly = c.y[L0], rx = c.x[R0], ry = c.y[R0];
      const n = Math.ceil(Math.hypot(rx - lx, ry - ly));
      for (let s = 0; s <= n; s++) {
        const x = lx + ((rx - lx) * s) / n, y = ly + ((ry - ly) * s) / n;
        for (let o = -2; o <= 2; o++) put(x, y + o, back[o < -1 ? 3 : o < 1 ? 2 : 1]);
      }
      for (const ex of [lx, rx]) { const ey = ex === lx ? ly : ry; put(ex, ey, hex32(st.trim[1])); }
    }
    // ---- the driftwood pole: 5 px thick, grain, knots, a forked twig
    const P = this.pole, PL = W + 18, cos = Math.cos(P.rot), sin = Math.sin(P.rot);
    const wood = ['#d8bc90', '#b08a60', '#8a6a48', '#6a4c34', '#4a3424'].map(hex32);
    for (let s = -PL / 2; s <= PL / 2; s += 0.5) {
      const cx = P.x + s * cos, cy = P.y + s * sin;
      const knot = Math.abs(s - PL * 0.18) < 1.5 || Math.abs(s + PL * 0.3) < 1.2;
      const fat = Math.abs(s - PL * 0.18) < 2.5 ? 1 : 0;
      const end = PL / 2 - Math.abs(s) < 2 ? 1 : 0;
      for (let o = -2 - fat + end; o <= 2 + fat - end; o++) {
        const g = Math.floor((s * 0.7 + o * 3) % 5 + 5) % 5 === 0;
        const ci = o <= -2 ? 0 : o === -1 ? 1 : o === 0 ? (g ? 3 : 2) : o === 1 ? 3 : 4;
        put(cx - o * sin, cy + o * cos, wood[knot && o > -2 ? 4 : ci]);
      }
    }
    // the twig off the right end
    for (let k = 0; k < 7; k++) { const s = PL / 2 - 3 + k * 0.6; put(P.x + s * cos + k * 0.3, P.y + s * sin - 2 - k, wood[k < 2 ? 2 : 1]); }
    // rope lashings
    for (const side of [-1, 1]) {
      const s = side * (W / 2 - 6);
      for (let k = -1; k <= 1; k++) for (let o = -3; o <= 3; o++) put(P.x + (s + k * 2) * cos - o * sin, P.y + (s + k * 2) * sin + o * cos, hex32(o % 2 ? '#e2c48a' : '#a07c4a'));
    }
    // ---- a 1 px ink line round everything drawn
    if (bx1 >= bx0) {
      const ink = hex32(st.ink);
      bx0 = Math.max(1, bx0 - 1); by0 = Math.max(1, by0 - 1); bx1 = Math.min(UW - 2, bx1 + 1); by1 = Math.min(UH - 2, by1 + 1);
      const marks: number[] = [];
      for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
        const i = y * UW + x;
        if (buf[i]) continue;
        if (buf[i - 1] || buf[i + 1] || buf[i - UW] || buf[i + UW]) marks.push(i);
      }
      for (const i of marks) buf[i] = ink;
      const cx2 = this.cv.getContext('2d')!;
      cx2.clearRect(0, 0, UW, UH);
      cx2.putImageData(this.img!, 0, 0, bx0, by0, bx1 - bx0 + 1, by1 - by0 + 1);
    }
    // ---- the ropes up out of the frame: two strands, twisted, inked on one side
    const L = this.leaving;
    if (!(L?.kind === 'fly' && L.t > 0.45)) {
      for (const side of [-1, 1]) {
        const s = side * (W / 2 - 6);
        const ax = P.x + s * cos, ay = P.y + s * sin;
        const tx = ax - side * 3;
        for (let y = Math.floor(ay) - 3; y >= 0; y--) {
          const k = (ay - y) / Math.max(1, ay);
          const x = Math.round(ax + (tx - ax) * k);
          ui.fill(x, y, 1, 1, (y >> 1) & 1 ? '#e2c48a' : '#a07c4a');
          ui.fill(x - 1, y, 1, 1, this.st.ink);
        }
      }
    }
    ui.img(this.cv, 0, 0);
  }
}
