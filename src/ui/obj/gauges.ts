// v6 SIGNATURE GAUGES: the HUD's bars as objects from the blobfish's sea, painted per frame at ONE texel per UI px
// (chunky, nearest-filtered) on hue-shifted 4-6 tone ramps, every change juicy:
//
//   HpTube         HP: a polished gold tube with a cut-ruby fill (lux kit). Gold ticks mark every 10 HP, a glint
//                  sweeps along the ruby; a hit flashes it and throws shards, leaves a pale chip that crumbles off;
//                  a heal pours in rose with sparkles; at low HP the rim throbs red with a heartbeat.
//   StaminaGems    STAMINA: ten cut gems set in gold bezels on a gold chain, 10% each. Spending pops them (a star
//                  burst); they grow back into their settings; topaz while regen waits, garnet when the guard breaks,
//                  white on a parry, gold for a riposte.
//   ManaRod        MANA: a slim gold-capped rod of cut sapphire, a light pulse running along it, gold studs at
//                  25 / 50 / 75% lighting up as it fills; spending throws off blue sparks and leaves an afterglow.
//   HarpoonGauge   BOSS: a carved harpoon: a barbed iron head, a wooden shaft with the health inlaid in red coral
//                  lacquer in a carved channel, notches every 10%, iron collars at the phase thresholds (cracked once
//                  passed), a rope-wrapped butt with a red streamer; damage flashes the inlay and chips off chunks of
//                  lacquer and wood that fly and fall; poise is a gold twine under the shaft.
//
//   each frame: gauge.draw(ui, x, y, w, state)            x / y: top-left in UI px (integers)
import type { PixelUI } from '../pixel/ui';

// ------------------------------------------------------------------ a per-pixel buffer
type U = number;
/** '#rrggbb' -> a little-endian RGBA uint32 (opaque) */
const pk = (hex: string): U => { const n = parseInt(hex.slice(1, 7), 16); return ((255 << 24) | ((n & 255) << 16) | (n & 0xff00) | ((n >> 16) & 255)) >>> 0; };
const P = (...hex: string[]) => hex.map(pk);

class Buf {
  w = 0; h = 0;
  cv = document.createElement('canvas');
  sh = document.createElement('canvas');
  private ctx = this.cv.getContext('2d')!;
  private img: ImageData | null = null;
  u: Uint32Array = new Uint32Array(0);
  /** resize; true when the size changed (static layers must be rebuilt) */
  size(w: number, h: number) {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    if (w === this.w && h === this.h) return false;
    this.w = w; this.h = h; this.cv.width = w; this.cv.height = h; this.sh.width = w; this.sh.height = h;
    this.img = this.ctx.createImageData(w, h); this.u = new Uint32Array(this.img.data.buffer);
    return true;
  }
  clear() { this.u.fill(0); }
  set(x: number, y: number, c: U) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.u[y * this.w + x] = c; }
  get(x: number, y: number) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.u[y * this.w + x] : 0; }
  put() { this.ctx.putImageData(this.img!, 0, 0); }
  /** a black silhouette of what is painted (the drop shadow that keeps the gauge readable over a busy sea) */
  shadow() {
    const x = this.sh.getContext('2d')!;
    x.clearRect(0, 0, this.w, this.h); x.drawImage(this.cv, 0, 0);
    x.globalCompositeOperation = 'source-in'; x.fillStyle = '#02060a'; x.fillRect(0, 0, this.w, this.h); x.globalCompositeOperation = 'source-over';
    return this.sh;
  }
}

interface Bit { x: number; y: number; vx: number; vy: number; t: number; life: number; c: string; w: number; h: number; g: number }
/** flying bits (chunks, droplets, motes) in UI px, drawn straight onto the PixelUI */
class Bits {
  list: Bit[] = [];
  add(b: Partial<Bit> & { x: number; y: number }) { if (this.list.length < 90) this.list.push({ vx: 0, vy: 0, t: 0, life: 0.7, c: '#ffffff', w: 1, h: 1, g: 260, ...b }); }
  draw(ui: PixelUI, dt: number, alpha = 1) {
    for (const b of this.list) {
      b.t += dt; b.vy += b.g * dt; b.vx *= 1 - dt * 1.2; b.x += b.vx * dt; b.y += b.vy * dt;
      const a = Math.max(0, 1 - Math.max(0, b.t - b.life * 0.6) / (b.life * 0.4));
      ui.fill(Math.round(b.x), Math.round(b.y), b.w, b.h, b.c, a * alpha);
    }
    this.list = this.list.filter((b) => b.t < b.life);
  }
}
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

// ------------------------------------------------------------------ HP: the ruby tube (v8f lux)
const RB = P('#2a0410', '#5e0a1e', '#9a1430', '#d02a44', '#ff5a6a', '#ffa8b0', '#fff0f0');   // ruby, dark -> light
const RBHEX = ['#2a0410', '#5e0a1e', '#9a1430', '#d02a44', '#ff5a6a', '#ffa8b0'];
const GD = P('#2a1606', '#5a3608', '#8f6019', '#c8922e', '#e8c060', '#f3d98e', '#fff6d6');   // gold leaf
const WELL = P('#08060e', '#120c1a', '#1c1428', '#2a1e3a');                                    // the dark lacquer channel
const INK = pk('#140806'), WHITE = pk('#ffffff');
const CHIP = P('#c88a90', '#f0c8cc', '#ffe8ea'), POUR = P('#c84a8a', '#ff8ac0', '#ffc8e8');
const isCav = (c: U) => c === WELL[0] || c === WELL[1] || c === WELL[2] || c === WELL[3];

export interface JellyState {
  /** 0..1 shown, the pale chip of the last hit (>= v), a heal's ghost target (>= v) */
  v: number; chip: number; gain?: number;
  /** segments the gold ticks mark (HP / 10) */
  segs: number;
  crit?: boolean;
  /** 0..1 white hit flash */
  flash?: number;
  t: number; dt: number;
}
/** HP: a polished gold tube with a cut-ruby fill and a gold finial (the lux kit); API kept from the v6 jelly float */
export class HpTube {
  private b = new Buf();
  private bits = new Bits();
  private stat: Uint32Array = new Uint32Array(0);
  private over: number[] = [];
  private key = '';
  private lastV = -1; private slosh = 0; private lastChip = -1; private chipBreak = 0;
  /** where the fill's front is (UI px) this frame: heal sparkles aim here */
  front = { x: 0, y: 0 };

  draw(ui: PixelUI, x: number, y: number, w: number, s: JellyState) {
    const h = 12, b = this.b;
    const capW = w - 6; // the tube; a gold finial on the right
    const key = `${w}|${s.segs}`;
    if (b.size(w, h) || key !== this.key) { this.key = key; this.paintStatic(w, h, capW, s.segs); }
    const cw = capW - 4;
    const fill = Math.round(Math.max(0, Math.min(1, s.v)) * cw), chipPx = Math.round(Math.max(0, Math.min(1, s.chip)) * cw);
    const gainPx = s.gain !== undefined ? Math.round(Math.max(0, Math.min(1, s.gain)) * cw) : 0;
    // a hit throws ruby shards; the chip then crumbles off its right edge
    if (this.lastV >= 0) {
      const dv = this.lastV - s.v;
      if (dv > 0.004) {
        this.slosh = 1;
        const n = Math.max(3, Math.min(12, Math.round(dv * cw / 2.5)));
        for (let i = 0; i < n; i++) this.bits.add({ x: x + 2 + fill + rnd(0, dv * cw), y: y + rnd(3, h - 3), vx: rnd(-25, 30), vy: rnd(-70, -20), c: RBHEX[3 + (i % 3)] ?? '#ffa8b0', w: i % 3 ? 2 : 1, h: i % 2 ? 2 : 1, life: rnd(0.5, 0.85) });
        for (let i = 0; i < 4; i++) this.bits.add({ x: x + 2 + fill, y: y + 3 + i * 2, vx: rnd(-40, -10), vy: rnd(-50, -20), c: '#fff6d6', life: 0.35 });
      } else if (dv < -0.004) this.slosh = Math.max(this.slosh, 0.6);
    }
    this.lastV = s.v;
    if (this.lastChip >= 0 && chipPx > fill + 1 && s.chip < this.lastChip - 0.001) {
      this.chipBreak += (this.lastChip - s.chip) * cw;
      while (this.chipBreak > 2) { this.chipBreak -= 2; this.bits.add({ x: x + 2 + chipPx + rnd(-1, 1), y: y + rnd(3, h - 3), vx: rnd(-6, 10), vy: rnd(-10, 10), c: '#ffe0e4', w: 2, h: 1, g: 220, life: 0.6 }); }
    }
    this.lastChip = s.chip;
    // a heal: rose-gold sparkles fall into the tube at the fill's front
    if (gainPx > fill + 1 && Math.random() < s.dt * 22) {
      this.bits.add({ x: x + 2 + fill + rnd(-1, 2), y: y - rnd(4, 9), vx: rnd(-4, 4), vy: rnd(20, 50), c: Math.random() < 0.3 ? '#ffffff' : '#ff9ac8', w: 1, h: 2, g: 320, life: 0.16 });
      if (Math.random() < 0.5) this.bits.add({ x: x + 2 + fill, y: y + 3, vx: rnd(-30, 30), vy: rnd(-40, -15), c: '#fff0b8', g: 260, life: 0.3 });
    }
    this.slosh = Math.max(0, this.slosh - s.dt * 1.6);
    const t = s.t, beat = s.crit ? Math.max(0, Math.sin(t * 7.5)) ** 8 : 0, up = beat > 0.35 ? 1 : 0;
    const flash = s.flash ?? 0;
    b.u.set(this.stat);
    // a glint sweeping along the ruby every few seconds
    const sweep = ((t * 0.45) % 1.6) * cw - 10;
    for (let yy = 2; yy < h - 2; yy++) {
      const ry = (yy - 2) / (h - 5);
      const front = 2 + fill + (yy === 2 || yy === h - 3 ? -1 : 0) + (this.slosh > 0.2 && yy % 2 ? 1 : 0);
      for (let xx = 2; xx < capW - 2; xx++) {
        const i = yy * w + xx;
        if (!isCav(this.stat[i])) continue;
        if (fill > 0 && xx < front) {
          // cut ruby: a lit table band, a bright facet line, the body, a deep pavilion; facets every 6 px
          let k = ry < 0.15 ? 5 : ry < 0.32 ? 4 : ry < 0.62 ? 3 : ry < 0.85 ? 2 : 1;
          if ((xx - 2) % 6 === 0 && ry > 0.2 && ry < 0.85) k = Math.max(1, k - 1);
          if (Math.abs(xx - sweep - yy) < 1.5) k = 6;
          if (xx >= front - 1) k = 5;
          k = Math.min(6, k + up);
          b.u[i] = flash > 0.5 ? RB[6] : flash > 0.2 ? RB[5] : RB[k];
        } else if (gainPx > fill && xx < 2 + gainPx) {
          const sp = (xx + Math.floor(t * 30) + yy * 3) % 11 === 0;
          b.u[i] = sp ? WHITE : ry < 0.3 ? POUR[2] : ry > 0.8 ? POUR[0] : POUR[1];
        } else if (chipPx > fill && xx < 2 + chipPx) {
          b.u[i] = (xx + yy * 2) % 5 === 0 ? CHIP[0] : ry < 0.3 ? CHIP[2] : CHIP[1];
        }
      }
    }
    const ov = this.over;
    for (let i = 0; i < ov.length; i += 2) b.u[ov[i]] = ov[i + 1];
    // heartbeat at low HP: the gold rim throbs red
    if (beat > 0.5) for (let i = 0; i < b.u.length; i++) if (b.u[i] === INK) b.u[i] = pk('#9a1028');
    b.put();
    ui.img(b.shadow(), x + 1, y + 1, { alpha: 0.5 });
    ui.img(b.cv, x, y);
    this.front = { x: x + 2 + fill, y: y + h / 2 };
    this.bits.draw(ui, s.dt);
  }

  private paintStatic(w: number, h: number, capW: number, segs: number) {
    const b = this.b, r = h / 2, cw = capW - 4;
    b.clear();
    const dist = (x: number, y: number) => { const px = x + 0.5, py = y + 0.5, nx = Math.max(r, Math.min(capW - r, px)); return Math.hypot(px - nx, py - r); };
    for (let y = 0; y < h; y++) for (let x = 0; x < capW; x++) {
      const d = dist(x, y);
      if (d > r) continue;
      if (d > r - 1) { b.set(x, y, INK); continue; }
      // the gold rim: lit leaf on top, burnished below
      if (d > r - 2) { b.set(x, y, y < r - 2 ? GD[5] : y < r ? GD[4] : y < r + 2 ? GD[3] : GD[2]); continue; }
      // the empty channel: dark lacquer, a faint lit lower lip
      b.set(x, y, y < 3 ? WELL[0] : y >= h - 3 ? WELL[3] : y < r ? WELL[1] : WELL[2]);
    }
    // the finial: a gold collar and a faceted diamond knob on the right end
    const kx = capW - 1;
    for (let y = 2; y < h - 2; y++) { b.set(kx, y, y < r ? GD[5] : GD[3]); b.set(kx + 1, y, INK); }
    const fx = w - 3, fy = Math.floor(r) - 1;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -2; dx <= 2; dx++) {
      const q = Math.abs(dx) * 1.5 + Math.abs(dy);
      if (q > 3.6) continue;
      b.set(fx + dx, fy + dy, q > 2.6 ? INK : dx + dy < 0 ? GD[6] : dx + dy === 0 ? GD[4] : GD[2]);
    }
    this.stat = new Uint32Array(b.u);
    // the overlay: gold segment ticks top and bottom (every 10 HP) and a glass glint
    const ov: number[] = [];
    const put = (x: number, y: number, c: U) => { if (x >= 0 && y >= 0 && x < w && y < h) ov.push(y * w + x, c); };
    const n = Math.max(1, Math.min(40, segs));
    for (let k = 1; k < n; k++) {
      const bx = 2 + Math.round((k / n) * cw);
      put(bx, 1, GD[6]); put(bx, 2, GD[4]); put(bx, h - 3, GD[3]); put(bx, h - 2, GD[2]);
      put(bx, 3, INK); put(bx, h - 4, INK);
    }
    for (let x = Math.ceil(r) + 1; x < capW * 0.5; x++) if (x % 11 < 6) put(x, 2, pk('#ffffff'));
    this.over = ov;
  }
}

// ------------------------------------------------------------------ STAMINA: a string of cut gems on a gold chain
type BState = 'ok' | 'wait' | 'broken' | 'riposte' | 'flash';
/** gem tones per state: [deep, body, light, table, sparkle] */
const GEM: Record<BState, U[]> = {
  ok: P('#062a2a', '#0e6a62', '#22a894', '#6ae8c8', '#e8fff4'),        // emerald-teal
  wait: P('#4a2a04', '#9a5c0c', '#e09a1e', '#ffd060', '#fff6d0'),      // topaz
  broken: P('#3a0610', '#8a1424', '#d03040', '#ff8a90', '#fff0f0'),    // garnet
  riposte: P('#4a2c06', '#a8741c', '#e8c060', '#fff0b8', '#ffffff'),   // gold
  flash: P('#a8e8f0', '#d8f8ff', '#ffffff', '#ffffff', '#ffffff'),
};
export interface BubbleState { v: number; chip: number; state: BState; t: number; dt: number }
/** STAMINA: ten cut gems set in gold bezels along a gold chain (10% each); spent ones leave an empty bezel */
export class StaminaGems {
  private b = new Buf();
  private bits = new Bits();
  private prevF: number[] = [];
  private wob: number[] = [];
  private pops: { x: number; y: number; t: number }[] = [];
  readonly n = 10;
  draw(ui: PixelUI, x: number, y: number, w: number, s: BubbleState) {
    const h = 11, b = this.b, n = this.n, sp = w / n, cy = 5, t = s.t;
    b.size(w, h); b.clear();
    // the gold chain: alternating lit and burnished links on an ink line
    for (let xx = 0; xx < w; xx++) { b.set(xx, cy - 1, INK); b.set(xx, cy, (xx >> 1) % 2 ? GD[5] : GD[3]); b.set(xx, cy + 1, INK); }
    const pal = GEM[s.state];
    for (let i = 0; i < n; i++) {
      const f = Math.max(0, Math.min(1, s.v * n - i)), fc = Math.max(0, Math.min(1, s.chip * n - i));
      const cx = Math.round(sp * (i + 0.5)) - 1;
      const prev = this.prevF[i] ?? f;
      if (prev > 0.08 && f <= 0.08) { this.pops.push({ x: cx, y: cy, t: 0 }); for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2 + i; this.bits.add({ x: x + cx + Math.cos(a) * 3, y: y + cy + Math.sin(a) * 3, vx: Math.cos(a) * 45, vy: Math.sin(a) * 45 - 20, c: k % 2 ? '#fff6d6' : '#6ae8c8', g: 120, life: 0.35 }); } }
      if (prev <= 0.08 && f > 0.08) this.wob[i] = 1;
      this.prevF[i] = f;
      this.wob[i] = Math.max(0, (this.wob[i] ?? 0) - s.dt * 2.5);
      // the gold bezel: a little diamond setting (always there)
      const R = 4;
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const q = Math.abs(dx) + Math.abs(dy);
        if (q > R) continue;
        b.set(cx + dx, cy + dy, q === R ? INK : q === R - 1 ? (dx + dy < 0 ? GD[5] : GD[2]) : WELL[1]);
      }
      if (f <= 0.08) {
        // just spent: the setting flickers
        if (fc > 0.08 && Math.sin(t * 30) > 0) b.set(cx, cy, GD[4]);
        continue;
      }
      // the gem: grows into its setting as it refills, a wobble when it pops back in
      const rr = Math.max(1, Math.round((f >= 1 ? 2.6 : 0.8 + 1.8 * f) * (1 + Math.sin(t * 28) * 0.2 * this.wob[i])));
      for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) {
        const q = Math.abs(dx) + Math.abs(dy);
        if (q > rr) continue;
        b.set(cx + dx, cy + dy, dy < 0 && dx <= 0 ? pal[3] : dy < 0 ? pal[2] : dx <= 0 ? pal[1] : pal[0]);
      }
      b.set(cx, cy, pal[2]);
      if (rr >= 2) b.set(cx - 1, cy - 1, pal[4]);
      // a sparkle runs along the full gems now and then
      if (f >= 1 && Math.floor(t * 8) % 18 === i) { b.set(cx, cy - rr - 1, WHITE); b.set(cx - rr - 1, cy, WHITE); }
    }
    b.put();
    ui.img(b.shadow(), x + 1, y + 1, { alpha: 0.45 });
    ui.img(b.cv, x, y);
    // pops: a white star, then four rays spreading
    for (const p of this.pops) {
      p.t += s.dt;
      const px = x + p.x, py = y + p.y;
      if (p.t < 0.07) { ui.fill(px - 1, py, 3, 1, '#ffffff'); ui.fill(px, py - 1, 1, 3, '#ffffff'); ui.fill(px - 2, py, 1, 1, '#fff0b8'); ui.fill(px + 2, py, 1, 1, '#fff0b8'); ui.fill(px, py - 2, 1, 1, '#fff0b8'); ui.fill(px, py + 2, 1, 1, '#fff0b8'); }
      else { const k = (p.t - 0.07) / 0.15, rr = 3 + k * 3; for (let a = 0; a < 4; a++) ui.fill(Math.round(px + Math.cos(a * 1.571 + 0.785) * rr), Math.round(py + Math.sin(a * 1.571 + 0.785) * rr), 1, 1, '#fff6d6', 1 - k); }
    }
    this.pops = this.pops.filter((p) => p.t < 0.22);
    this.bits.draw(ui, s.dt);
  }
}

// ------------------------------------------------------------------ MANA: a sapphire rod in gold
const SP = P('#0a0a3a', '#18207a', '#2a3cc0', '#4a64f0', '#86a8ff', '#c8dcff', '#ffffff');   // sapphire
export interface KelpState { v: number; chip: number; t: number; dt: number }
/** MANA: a slim gold-capped rod filled with cut sapphire (a light pulse runs along it, gold studs at 25 / 50 / 75%
 *  light up as it fills, spending throws off blue sparks and leaves a dim afterglow) */
export class ManaRod {
  private b = new Buf();
  private bits = new Bits();
  private lastV = -1;
  draw(ui: PixelUI, x: number, y: number, w: number, s: KelpState) {
    const h = 9, b = this.b, t = s.t, r = h / 2;
    b.size(w, h); b.clear();
    const x0 = 4, x1 = w - 4, span = x1 - x0;
    const fill = x0 + Math.round(Math.max(0, Math.min(1, s.v)) * span), chip = x0 + Math.round(Math.max(0, Math.min(1, s.chip)) * span);
    if (this.lastV >= 0 && s.v < this.lastV - 0.003) for (let i = 0; i < 7; i++) this.bits.add({ x: x + fill + rnd(-2, 2), y: y + rnd(2, 7), vx: rnd(-10, 18), vy: rnd(-45, -15), c: i % 2 ? '#ffffff' : '#86a8ff', g: -10, life: rnd(0.4, 0.8) });
    this.lastV = s.v;
    const pulse = (t * 46) % Math.max(20, fill + 24) - 12;
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      // the rod: a pill between two gold end caps
      if (xx < x0 || xx >= x1) {
        const ex = xx < x0 ? x0 - 1 - xx : xx - x1, q = ex * 1.2 + Math.abs(yy + 0.5 - r);
        if (q > r) continue;
        b.set(xx, yy, q > r - 1 ? INK : yy < r - 1 ? GD[5] : yy < r + 1 ? GD[4] : GD[2]);
        continue;
      }
      if (yy === 0 || yy === h - 1) { b.set(xx, yy, INK); continue; }
      if (yy === 1) { b.set(xx, yy, GD[5]); continue; }
      if (yy === h - 2) { b.set(xx, yy, GD[2]); continue; }
      const ry = (yy - 2) / (h - 5), lit = xx < fill, after = !lit && xx < chip;
      let c: U;
      if (lit) {
        c = ry < 0.25 ? SP[5] : ry < 0.5 ? SP[4] : ry < 0.8 ? SP[3] : SP[2];
        if ((xx - x0) % 7 === 0 && ry > 0.2) c = SP[2];                     // the facet joints
        if (Math.abs(xx - pulse) <= 2) c = ry < 0.5 ? SP[6] : SP[5];         // the light pulse
        if (xx >= fill - 1) c = SP[6];                                       // the bright front
      } else if (after) c = ry < 0.5 ? SP[2] : SP[1];
      else c = ry < 0.5 ? WELL[1] : WELL[2];
      b.set(xx, yy, c);
    }
    // gold studs on the top rim at 25 / 50 / 75%, lit sapphire once the mana reaches them
    for (const k of [0.25, 0.5, 0.75]) {
      const bx = x0 + Math.round(k * span), on = bx < fill;
      b.set(bx, 1, on ? SP[6] : GD[6]); b.set(bx, 2, on ? SP[4] : GD[3]);
      b.set(bx, h - 2, on ? SP[3] : GD[3]);
    }
    b.put();
    ui.img(b.shadow(), x + 1, y + 1, { alpha: 0.45 });
    ui.img(b.cv, x, y);
    this.bits.draw(ui, s.dt);
  }
}

// ------------------------------------------------------------------ FOCUS (v8f): a pearl hourglass rod
const MS = P('#2a1a22', '#6a4a58', '#a4848e', '#d4bcc2', '#f0e2e2', '#fff6f2', '#ffffff');   // pearl (a rose sheen), dark -> light
const MLOW = P('#3a0610', '#8a1424', '#d03040', '#ff8a90', '#fff0f0');
export interface FocusState { v: number; t: number; dt: number; on?: boolean }
/** FOCUS (bullet time): a slim gold rod of nacre (pearl) behind a tiny gold hourglass. In bullet time it glows and
 *  a light runs BACKWARD along it (time running out); low, it blinks garnet; a refill throws off pearly motes. */
export class FocusRod {
  private b = new Buf();
  private bits = new Bits();
  private lastV = -1;
  private glow = 0;
  draw(ui: PixelUI, x: number, y: number, w: number, s: FocusState) {
    const h = 9, b = this.b, t = s.t, r = h / 2;
    b.size(w, h); b.clear();
    this.glow += ((s.on ? 1 : 0) - this.glow) * Math.min(1, s.dt * 10);
    const hg = 7;                                   // the hourglass at the left end
    const x0 = hg + 2, x1 = w - 4, span = x1 - x0;
    const v = Math.max(0, Math.min(1, s.v));
    const fill = x0 + Math.round(v * span);
    if (this.lastV >= 0 && v > this.lastV + 0.02) for (let i = 0; i < 6; i++) this.bits.add({ x: x + fill + rnd(-3, 1), y: y + rnd(1, 7), vx: rnd(-14, 14), vy: rnd(-40, -16), c: i % 2 ? '#ffffff' : '#f0d8dc', g: -8, life: rnd(0.35, 0.7) });
    this.lastV = v;
    const low = v < 0.22, blink = low && Math.sin(t * 18) > 0;
    const pal = blink ? MLOW : MS;
    // the light runs right-to-left while time is slowed (it is being spent), left-to-right as it refills
    const sweep = s.on ? fill - ((t * 70) % Math.max(16, fill - x0 + 16)) : x0 + ((t * 30) % Math.max(24, span + 24)) - 12;
    for (let yy = 0; yy < h; yy++) for (let xx = hg; xx < w; xx++) {
      if (xx >= x1) {
        const ex = xx - x1, q = ex * 1.2 + Math.abs(yy + 0.5 - r);
        if (q > r) continue;
        b.set(xx, yy, q > r - 1 ? INK : yy < r - 1 ? GD[5] : yy < r + 1 ? GD[4] : GD[2]);
        continue;
      }
      if (xx < x0) { b.set(xx, yy, yy === 0 || yy === h - 1 ? INK : yy < r ? GD[4] : GD[2]); continue; }
      if (yy === 0 || yy === h - 1) { b.set(xx, yy, INK); continue; }
      if (yy === 1) { b.set(xx, yy, GD[5]); continue; }
      if (yy === h - 2) { b.set(xx, yy, GD[2]); continue; }
      const ry = (yy - 2) / (h - 5);
      let c: U;
      if (xx < fill) {
        const lift = this.glow > 0.5 ? 1 : 0;
        c = ry < 0.25 ? pal[Math.min(5, 4 + lift)] : ry < 0.5 ? pal[Math.min(5, 3 + lift)] : ry < 0.8 ? pal[2 + lift] : pal[1 + lift];
        if ((xx - x0) % 9 === 0 && ry > 0.2) c = pal[2];
        if (Math.abs(xx - sweep) <= 1 + this.glow * 2) c = ry < 0.5 ? pal[Math.min(pal.length - 1, 6)] ?? WHITE : pal[4];
        if (xx >= fill - 1) c = WHITE;
      } else c = ry < 0.5 ? WELL[1] : WELL[2];
      b.set(xx, yy, c);
    }
    // the hourglass: two gold bulbs pinched in the middle, sand in the lower one as FOCUS empties
    const hx = 0;
    for (let yy = 0; yy < h; yy++) {
      const d = Math.abs(yy - r + 0.5), half = Math.round(d * 0.75);
      for (let xx = 3 - half; xx <= 3 + half; xx++) {
        const edge = xx === 3 - half || xx === 3 + half || yy === 0 || yy === h - 1;
        const top = yy < r - 0.5;
        const sand = top ? (yy > (r - 1) * (1 - v)) : (yy >= h - 1 - Math.round((r - 1) * (1 - v)));
        b.set(hx + xx, yy, edge ? (yy === 0 || yy === h - 1 ? GD[4] : INK) : sand ? MS[4] : MS[1]);
      }
    }
    b.put();
    ui.img(b.shadow(), x + 1, y + 1, { alpha: 0.45 });
    ui.img(b.cv, x, y);
    if (this.glow > 0.05) ui.fill(x + x0, y - 1, Math.max(1, fill - x0), 1, '#fff0ec', 0.4 * this.glow);
    this.bits.draw(ui, s.dt);
  }
}

// ------------------------------------------------------------------ v8f DRY: the beach's wetness meter
// A sea-glass tube with a gold water-drop cap at the left end: full = wet (aqua), it drains to sun-bleached sand as
// the blobfish dries out on land; low blinks coral, empty steams. Droplets splash off it when it refills.
const DW = P('#06222c', '#0c4a5a', '#1a7a8a', '#3ab0b8', '#7ae0e0', '#c4fbf4', '#ffffff');   // water, dark -> light
const DLOW = P('#3a1206', '#8a3a10', '#d8742a', '#ffb060', '#fff0d0');
export interface DryState { v: number; t: number; dt: number; land?: boolean; wave?: boolean }
export class DryRod {
  private b = new Buf();
  private bits = new Bits();
  private lastV = -1;
  draw(ui: PixelUI, x: number, y: number, w: number, s: DryState) {
    const h = 9, b = this.b, t = s.t, r = h / 2;
    b.size(w, h); b.clear();
    const dropW = 8;
    const x0 = dropW + 2, x1 = w - 4, span = x1 - x0;
    const v = Math.max(0, Math.min(1, s.v));
    const fill = x0 + Math.round(v * span);
    if (this.lastV >= 0 && v > this.lastV + 0.01 && Math.random() < 0.5) for (let i = 0; i < 2; i++) this.bits.add({ x: x + fill + rnd(-3, 1), y: y + rnd(1, 5), vx: rnd(-16, 16), vy: rnd(-46, -20), c: i % 2 ? '#ffffff' : '#9ff4ff', g: 220, life: rnd(0.3, 0.55) });
    this.lastV = v;
    const low = v < 0.3, blink = low && Math.sin(t * (v <= 0 ? 24 : 14)) > 0;
    const pal = blink ? DLOW : DW;
    for (let yy = 0; yy < h; yy++) for (let xx = dropW; xx < w; xx++) {
      if (xx >= x1) {
        const ex = xx - x1, q = ex * 1.2 + Math.abs(yy + 0.5 - r);
        if (q > r) continue;
        b.set(xx, yy, q > r - 1 ? INK : yy < r - 1 ? GD[5] : yy < r + 1 ? GD[4] : GD[2]);
        continue;
      }
      if (xx < x0) { b.set(xx, yy, yy === 0 || yy === h - 1 ? INK : yy < r ? GD[4] : GD[2]); continue; }
      if (yy === 0 || yy === h - 1) { b.set(xx, yy, INK); continue; }
      if (yy === 1) { b.set(xx, yy, GD[5]); continue; }
      if (yy === h - 2) { b.set(xx, yy, GD[2]); continue; }
      const ry = (yy - 2) / (h - 5);
      let c: U;
      if (xx < fill) {
        // the water sloshes: a little wave on its top edge
        const wave = Math.sin(xx * 0.5 + t * 6) > 0.6 ? 1 : 0;
        c = ry < 0.25 ? pal[Math.min(pal.length - 1, 4 + wave)] : ry < 0.5 ? pal[3] : ry < 0.8 ? pal[2] : pal[1];
        if ((xx - x0) % 11 === 0 && ry > 0.2) c = pal[2];
        if (xx >= fill - 1) c = WHITE;
      } else c = ry < 0.5 ? pk('#5a4630') : pk('#3a2c1c');     // dry sand in the empty tube
      b.set(xx, yy, c);
    }
    // the drop cap: a gold-rimmed water drop, emptying as you dry
    for (let yy = 0; yy < h; yy++) {
      const half = yy < 3 ? Math.floor(yy * 0.9) : Math.round(Math.sqrt(Math.max(0, 12 - (yy - 5.2) * (yy - 5.2) * 1.4)));
      for (let xx = 4 - half; xx <= 3 + half; xx++) {
        const edge = xx === 4 - half || xx === 3 + half || yy === h - 1 || (yy === 0);
        const water = yy >= (h - 1) * (1 - v);
        b.set(xx, yy, edge ? INK : water ? (yy < 5 ? DW[5] : DW[3]) : pk('#c8a870'));
      }
    }
    b.put();
    ui.img(b.shadow(), x + 1, y + 1, { alpha: 0.45 });
    ui.img(b.cv, x, y);
    if (s.wave) ui.fill(x + x0, y - 1, span, 1, '#bff8ff', 0.35 + 0.3 * Math.sin(t * 10));
    if (v <= 0 && Math.random() < s.dt * 6) this.bits.add({ x: x + x0 + rnd(0, span), y: y, vx: rnd(-4, 4), vy: rnd(-18, -8), c: '#f4f0e8', g: -10, life: rnd(0.4, 0.8), w: 2, h: 2 });
    this.bits.draw(ui, s.dt);
  }
}

// ------------------------------------------------------------------ BOSS: the carved harpoon
const WD = P('#1a0e14', '#2e1a1c', '#48291f', '#653b27', '#845230', '#a26b3e', '#bd8751', '#d6a76c', '#ecca95');
const IR = P('#0c0e14', '#1e2230', '#363c4a', '#56606a', '#848e96', '#bcc4c8');
const RU = P('#5a2414', '#84391c', '#aa5626');
const LAC = P('#2a040c', '#6a0c1c', '#a8182a', '#d83440', '#ff6a5a', '#ffb8a0', '#fff0e8');
const RAW = P('#3a2210', '#5a3a1a', '#7a5228', '#e8c898', '#c8a070');
/** the harpoon's butt wrap: gold cord (v8f lux) */
const ROPE = P('#2a1606', '#5a3608', '#8f6019', '#c8922e', '#e8c060', '#f3d98e', '#fff6d6');
const TWINE = P('#5a3a14', '#c8913a', '#f2c66d', '#fff0b0');
export interface HarpoonState { v: number; chip: number; flash?: number; phase?: number; phases?: number; poise?: number; t: number; dt: number; alpha?: number }
export class HarpoonGauge {
  private b = new Buf();
  private bits = new Bits();
  private stat: Uint32Array = new Uint32Array(0);
  private key = '';
  private lastV = -1;
  /** the inlay channel's span (buffer px) */
  private ch = { l: 0, r: 0 };
  draw(ui: PixelUI, x: number, y: number, w: number, s: HarpoonState) {
    const h = 20, b = this.b, t = s.t, a = s.alpha ?? 1;
    const n = Math.max(1, s.phases ?? 1);
    const key = `${w}|${n}`;
    if (b.size(w, h) || key !== this.key) { this.key = key; this.paintStatic(w, h, n); }
    const { l, r } = this.ch, cw = r - l;
    const fill = l + Math.round(Math.max(0, Math.min(1, s.v)) * cw), chip = l + Math.round(Math.max(0, Math.min(1, s.chip)) * cw);
    if (this.lastV >= 0) {
      const dv = this.lastV - s.v;
      if (dv > 0.0005) {
        const k = Math.max(3, Math.min(16, Math.round(dv * cw / 2)));
        for (let i = 0; i < k; i++) {
          const wood = i % 3 === 0;
          this.bits.add({ x: x + fill + rnd(0, Math.max(2, dv * cw)), y: y + rnd(7, 12), vx: rnd(-40, 45), vy: rnd(-95, -35), c: wood ? '#d6a76c' : ['#a8182a', '#d83440', '#ff6a5a'][i % 3], w: wood ? 1 : 2, h: wood ? 3 : 2, g: 300, life: rnd(0.6, 1.0) });
        }
        for (let i = 0; i < 3; i++) this.bits.add({ x: x + fill, y: y + 9, vx: rnd(-70, 70), vy: rnd(-60, 10), c: '#fff0c0', g: 0, life: 0.18 });
      }
    }
    this.lastV = s.v;
    b.u.set(this.stat);
    const flash = s.flash ?? 0;
    const sheen = (t * 70) % Math.max(40, fill - l + 60) + l - 30;
    for (let yy = 7; yy <= 11; yy++) for (let xx = l; xx < r; xx++) {
      const i = yy * w + xx;
      if (xx < fill) {
        let k = yy === 7 ? 4 : yy === 8 ? ((xx + 3) % 17 < 11 ? 5 : 4) : yy === 11 ? 2 : 3;
        if (Math.abs(xx - sheen) < 3 && yy < 10) k = Math.min(6, k + 1);
        if (xx === fill - 1) k = 5;
        b.u[i] = flash > 0.5 ? LAC[6] : LAC[k];
      } else if (xx < chip) {
        // freshly broken: pale raw wood, splintered
        b.u[i] = flash > 0.3 ? WHITE : (xx * 3 + yy) % 7 === 0 ? RAW[1] : yy < 9 ? RAW[3] : RAW[4];
      }
    }
    // the collars sit over the inlay
    for (let k = 1; k < n; k++) { const cx = l + Math.round((k / n) * cw); for (let yy = 7; yy <= 11; yy++) for (let xx = cx - 1; xx <= cx + 2; xx++) b.u[yy * w + xx] = this.stat[yy * w + xx]; }
    // the notches every 10% stay readable over the inlay: a darker seam
    for (let k = 1; k < 10; k++) { const nx = l + Math.round((k / 10) * cw); if (nx < fill - 1) for (let yy = 8; yy <= 10; yy++) b.u[yy * w + nx] = LAC[2]; }
    // the phase collars: cracked and dulled once the health has fallen past them
    for (let k = 1; k < n; k++) {
      const cx = l + Math.round((k / n) * cw);
      if (cx >= fill) for (let d = 0; d < 7; d++) { const yy = 4 + d * 2 - (d > 3 ? 1 : 0); b.set(cx + (d % 2), Math.min(15, yy), IR[0]); }
    }
    // poise: a gold twine wound under the shaft
    const po = Math.max(0, Math.min(1, s.poise ?? 1));
    if (po < 0.999) for (let xx = l; xx < l + Math.round(po * cw); xx++) { b.set(xx, 17, (xx >> 1) % 2 ? TWINE[2] : TWINE[1]); b.set(xx, 18, TWINE[0]); if (xx % 4 === 0) b.set(xx, 17, TWINE[3]); }
    b.put();
    ui.img(b.shadow(), x + 2, y + 2, { alpha: 0.5 * a });
    ui.img(b.cv, x, y, { alpha: a });
    // the red cloth streamer off the butt, flowing in the current
    const sx = x + w - 3, sy = y + 13;
    for (let k = 0; k < 9; k++) {
      const yy = sy + k * 0.6 + Math.sin(t * 4 - k * 0.6) * (k / 9) * 2.5, xx = sx + k;
      ui.fill(Math.round(xx), Math.round(yy), 1, 2, k % 3 === 0 ? '#ff6a5a' : '#b8202e', a); ui.fill(Math.round(xx), Math.round(yy) + 2, 1, 1, '#5a0814', a);
    }
    this.bits.draw(ui, s.dt, a);
  }

  private paintStatic(w: number, h: number, n: number) {
    const b = this.b;
    b.clear();
    const headL = 28, tailL = 22, l = headL + 5, r = w - tailL - 2;
    this.ch = { l, r };
    // the shaft: wood with grain, lit top, shaded bottom, ink outline
    for (let x = headL - 2; x < w - 6; x++) for (let y = 3; y <= 15; y++) {
      let c: U;
      if (y === 3 || y === 15) c = INK;
      else if (y === 4) c = WD[7];
      else if (y === 14) c = WD[2];
      else if (y === 13) c = WD[3];
      else if (y === 5) c = (x + 7) % 23 < 15 ? WD[6] : WD[5];
      else if (y === 12) c = (x * 3) % 19 < 11 ? WD[4] : WD[3];
      else c = WD[5];
      b.set(x, y, c);
    }
    // the carved channel: a shadowed top wall, raw dark wood inside, a lit lower lip
    for (let x = l; x < r; x++) {
      b.set(x, 6, WD[0]);
      for (let y = 7; y <= 11; y++) b.set(x, y, (x + y * 5) % 13 === 0 ? RAW[1] : y === 9 && x % 7 < 4 ? RAW[1] : RAW[0]);
      b.set(x, 12, WD[7]);
    }
    b.set(l - 1, 6, WD[0]); for (let y = 7; y <= 11; y++) b.set(l - 1, y, WD[1]); b.set(r, 7, WD[6]);
    // notches every 10% on the shaft's top and bottom faces
    const cw = r - l;
    for (let k = 1; k < 10; k++) { const nx = l + Math.round((k / 10) * cw); b.set(nx, 4, WD[2]); b.set(nx + 1, 4, WD[8]); b.set(nx, 5, WD[3]); b.set(nx, 13, WD[1]); b.set(nx, 14, WD[1]); }
    // the head: a long barbed iron point with a bright cutting edge, a ridged socket lashed to the shaft, rust
    for (let x = 0; x <= 17; x++) {
      const hw = (x / 17) * 5.2;
      for (let y = 0; y < h; y++) {
        const dy = y + 0.5 - 9.5, ad = Math.abs(dy);
        if (ad > hw + 0.5) continue;
        b.set(x, y, ad > hw - 0.5 ? INK : Math.abs(dy) < 0.6 ? IR[5] : dy < 0 ? (ad > hw - 1.5 ? IR[5] : IR[4]) : ad > hw - 1.5 ? IR[1] : IR[2]);
      }
    }
    // the barbs, swept back from the blade's shoulders
    for (const sgn of [-1, 1]) for (let k = 0; k <= 9; k++) {
      const bx = 11 + k, edge = 9.5 + sgn * (4.2 + k * 0.62);
      for (let q = 0; q < 3 - Math.floor(k / 4); q++) { const yy = Math.round(edge - sgn * q); b.set(bx, yy, q === 0 ? INK : sgn < 0 ? (q === 1 ? IR[5] : IR[4]) : (q === 1 ? IR[2] : IR[3])); }
      b.set(bx, Math.round(edge + sgn), INK);
    }
    for (let x = 17; x <= headL + 2; x++) for (let y = 5; y <= 14; y++) {
      const e = y === 5 || y === 14, ridge = (x - 17) % 4 === 0;
      b.set(x, y, e ? INK : ridge ? IR[1] : y < 9 ? IR[4] : y === 9 ? IR[5] : IR[3]);
    }
    b.set(20, 7, IR[5]); b.set(21, 8, IR[1]); b.set(24, 11, IR[5]); b.set(25, 12, IR[1]);
    for (const [rx, ry] of [[7, 11], [12, 12], [19, 12], [22, 12], [14, 7]]) { b.set(rx, ry, RU[1]); b.set(rx + 1, ry, RU[0]); b.set(rx, ry - 1, RU[2]); }
    // twine lashing where the socket meets the shaft
    for (let x = headL - 1; x <= headL + 2; x++) for (let y = 3; y <= 15; y++) b.set(x, y, y === 3 || y === 15 ? ROPE[0] : (x + y) % 3 === 0 ? ROPE[2] : (x + y) % 3 === 1 ? ROPE[5] : ROPE[4]);
    // the butt: a rope binding (twisted, diagonal), then the end grain
    for (let x = w - tailL; x < w - 8; x++) for (let y = 2; y <= 16; y++) {
      const ph = (x + y) % 4;
      b.set(x, y, y === 2 || y === 16 ? ROPE[0] : ph === 0 ? ROPE[1] : ph === 1 ? ROPE[5] : ph === 2 ? ROPE[4] : ROPE[3]);
    }
    for (let x = w - 8; x < w - 3; x++) for (let y = 4; y <= 14; y++) b.set(x, y, x === w - 4 || y === 4 || y === 14 ? INK : (Math.abs(y - 9) + (x - (w - 8))) % 3 === 0 ? WD[3] : WD[6]);
    // the phase collars: iron bands round the shaft with rivets
    for (let k = 1; k < n; k++) {
      const cx = l + Math.round((k / n) * cw);
      for (let x = cx - 1; x <= cx + 2; x++) for (let y = 2; y <= 16; y++) b.set(x, y, y === 2 || y === 16 || x === cx + 2 ? INK : x === cx - 1 ? IR[4] : x === cx ? IR[3] : IR[2]);
      b.set(cx, 4, IR[5]); b.set(cx, 14, IR[5]); b.set(cx + 1, 4, IR[1]); b.set(cx + 1, 14, IR[1]);
    }
    this.stat = new Uint32Array(b.u);
  }
}
