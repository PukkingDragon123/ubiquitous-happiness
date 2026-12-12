// v8g C10 the cinematics' VFX as 2D pixel art on the UI's pixel grid (one canvas px = one UI px):
//   motes    painted dabs of silt / dust / sand (1 px, and 2x2 with a lit corner) drifting with the current or breeze
//   bubbles  little pixel rings with a glint, wobbling up (under water)
//   shafts   god rays: slanted, ordered-dithered sheets of light, added on top, swaying (not in the abyss)
//   gulls    pixel gulls (3-frame flap, inked) crossing the sky, crying now and then (the beach)
// One intensity k fades the lot in and out.
import type { PixelUI } from '../ui/pixel/ui';
import { audio } from '../audio/audio';

export type VfxMode = 'water' | 'beach' | 'dark' | 'ice';

interface Mote { x: number; y: number; vx: number; vy: number; big: boolean; ph: number; c: number }
interface Bub { x: number; y: number; v: number; r: number; ph: number }
interface Gull { x: number; y: number; v: number; ph: number; s: number }

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const shaftArt = new Map<string, HTMLCanvasElement>();
function shaft(col: string, w: number, h: number): HTMLCanvasElement {
  const key = `${col}${w}x${h}`;
  let cv = shaftArt.get(key);
  if (cv) return cv;
  cv = document.createElement('canvas'); cv.width = w + Math.ceil(h * 0.4); cv.height = h;
  const c = cv.getContext('2d')!; c.fillStyle = col;
  for (let y = 0; y < h; y++) {
    const off = Math.round(y * 0.4), fall = 1 - y / h;
    for (let x = 0; x < w; x++) {
      const edge = Math.min(x, w - 1 - x) / (w * 0.35);
      const a = Math.min(1, edge) * fall * (0.75 + 0.25 * Math.sin(x * 0.9 + y * 0.02));
      if (a * 16 > BAYER[(x & 3) + (y & 3) * 4] + 0.5) c.fillRect(x + off, y, 1, 1);
    }
  }
  shaftArt.set(key, cv);
  return cv;
}
// gull frames (11 x 5): w = white, g = grey wing, k = dark tip / ink, o = beak
const GULL = [
  ['k.........k', 'gk.......kg', '.ggwwwwwgg.', '...kwwwo...', '....kkk....'],
  ['...........', 'kgg.....ggk', '..ggwwwgg..', '...kwwwo...', '....kkk....'],
  ['...........', '...........', 'kggwwwwwggk', '.k.kwwwo.k.', '....kkk....'],
];
const GCOL: Record<string, string> = { w: '#f4f0e6', g: '#a8b0bc', k: '#1c1a26', o: '#f0a028' };

export class PixelVfx {
  k = 0;
  private target = 0;
  private motes: Mote[] = [];
  private bubs: Bub[] = [];
  private gulls: Gull[] = [];
  private t = 0;
  private cry = 0.8;
  private pal: string[];
  private seeded = false;
  constructor(public mode: VfxMode, private tint = '#c8f0e4') {
    this.pal = mode === 'beach' ? ['#f6e2b0', '#e8c890', '#fff4d8'] : mode === 'dark' ? ['#5ad8e8', '#2a8aa8', '#a8f8ff'] : mode === 'ice' ? ['#f0f8ff', '#b8d8f0', '#ffffff'] : ['#cfe8d8', '#8ab8b0', '#f0fff4'];
  }
  show(on: boolean) { this.target = on ? 1 : 0; }
  private seed(W: number, H: number) {
    this.seeded = true;
    const n = this.mode === 'beach' ? 46 : 90;
    for (let i = 0; i < n; i++) this.motes.push({ x: Math.random() * W, y: Math.random() * H, vx: (this.mode === 'beach' ? 22 : 8) + Math.random() * 10, vy: (Math.random() - 0.6) * 4, big: Math.random() < 0.3, ph: Math.random() * 6, c: Math.floor(Math.random() * 3) });
    if (this.mode !== 'beach') for (let i = 0; i < 30; i++) this.bubs.push({ x: Math.random() * W, y: Math.random() * H, v: 12 + Math.random() * 22, r: Math.random() < 0.5 ? 1 : Math.random() < 0.7 ? 2 : 3, ph: Math.random() * 6 });
    if (this.mode === 'beach') for (let i = 0; i < 4; i++) this.gulls.push({ x: -20 - i * 60, y: H * (0.2 + Math.random() * 0.2), v: 26 + Math.random() * 14, ph: Math.random() * 3, s: i });
  }
  /** bar: the letterbox's height (UI px): nothing drifts over the black bars */
  draw(ui: PixelUI, dt: number, bar = 0) {
    this.t += dt;
    this.k += (this.target - this.k) * (1 - Math.exp(-dt * 3));
    if (this.k < 0.01) return;
    const W = ui.w, H = ui.h, k = this.k, c = ui.ctx;
    if (!this.seeded) this.seed(W, H);
    c.save(); c.beginPath(); c.rect(0, Math.ceil(bar), W, H - Math.ceil(bar) * 2); c.clip();
    this.layers(ui, dt, W, H, k, c);
    c.restore();
  }
  private layers(ui: PixelUI, dt: number, W: number, H: number, k: number, c: CanvasRenderingContext2D) {
    // god rays first (added light)
    if (this.mode !== 'dark') {
      c.save(); c.globalCompositeOperation = 'lighter';
      const col = this.mode === 'beach' ? '#fff0c0' : this.tint;
      for (let i = 0; i < 4; i++) {
        const art = shaft(col, 18 + i * 6, Math.round(H * 0.9));
        const x = Math.round(W * (0.08 + i * 0.26) + Math.sin(this.t * 0.35 + i * 1.7) * 6);
        c.globalAlpha = k * (0.1 + 0.05 * Math.sin(this.t * 0.6 + i));
        c.drawImage(art, x, -4);
      }
      c.restore();
    }
    // motes
    for (const m of this.motes) {
      m.x += (m.vx + Math.sin(this.t * 0.7 + m.ph) * 3) * dt; m.y += (m.vy + Math.cos(this.t * 0.9 + m.ph) * 2) * dt;
      if (m.x > W + 2) m.x -= W + 4; if (m.y < -2) m.y += H + 4; if (m.y > H + 2) m.y -= H + 4;
      const a = k * (0.45 + 0.35 * Math.sin(this.t * 1.5 + m.ph));
      const x = Math.round(m.x), y = Math.round(m.y);
      if (m.big) { ui.fill(x, y, 2, 2, this.pal[1], a); ui.fill(x, y, 1, 1, this.pal[2], a); }
      else ui.fill(x, y, 1, 1, this.pal[m.c], a);
    }
    // bubbles: pixel rings with a glint
    for (const b of this.bubs) {
      b.y -= b.v * dt; b.x += Math.sin(this.t * 3 + b.ph) * 6 * dt;
      if (b.y < -6) { b.y = H + 6; b.x = Math.random() * W; }
      const x = Math.round(b.x), y = Math.round(b.y), a = k * 0.8, ring = this.mode === 'dark' ? '#8ff0ff' : '#dff8ff';
      if (b.r === 1) { ui.fill(x, y - 1, 1, 1, ring, a); ui.fill(x - 1, y, 1, 1, ring, a); ui.fill(x + 1, y, 1, 1, ring, a); ui.fill(x, y + 1, 1, 1, ring, a); }
      else {
        const r = b.r;
        for (let i = -r + 1; i <= r - 1; i++) { ui.fill(x + i, y - r, 1, 1, ring, a); ui.fill(x + i, y + r, 1, 1, ring, a); ui.fill(x - r, y + i, 1, 1, ring, a); ui.fill(x + r, y + i, 1, 1, ring, a); }
        ui.fill(x - r + 1, y - r + 1, 1, 1, '#ffffff', a);
      }
    }
    // gulls
    for (const g of this.gulls) {
      g.x += g.v * dt; g.ph += dt * 7;
      if (g.x > W + 20) { g.x = -20; g.y = H * (0.18 + Math.random() * 0.22); }
      const f = GULL[Math.floor(g.ph) % 3 === 2 ? 1 : Math.floor(g.ph) % 3];
      const x0 = Math.round(g.x), y0 = Math.round(g.y + Math.sin(g.ph * 0.3) * 3);
      for (let y = 0; y < f.length; y++) for (let x = 0; x < f[y].length; x++) { const ch = f[y][x]; if (ch !== '.') ui.fill(x0 + x, y0 + y, 1, 1, GCOL[ch], k); }
    }
    if (this.gulls.length && k > 0.5) { this.cry -= dt; if (this.cry <= 0) { this.cry = 1.4 + Math.random() * 1.8; audio.play(`gull${1 + Math.floor(Math.random() * 3)}`, { vol: 0.25, rate: 0.9 + Math.random() * 0.2, dry: true }); } }
  }
}
