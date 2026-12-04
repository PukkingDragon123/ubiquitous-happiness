// v8g home + bag screen accents (wood): the v5 sea life (kelp, bubbles, caustics, barnacles) is gone from the UI;
// those helpers stay as no-ops so old call sites keep compiling.
//
//   rope(ui, x, y, len, vertical)        a twisted rope (a lashing / hanging line)
//   const fx = new SeaFx(); fx.burst(x, y); fx.draw(ui, dt)   a knock of wood chips and dust (press, drops)
import type { PixelUI } from '../ui/pixel/ui';
import { moteArt, puffArt } from '../ui/pixel/wood';

/** (v8e: no UI bubbles) kept for API compatibility */
export function bubble(_ui: PixelUI, _x: number, _y: number, _r: number, _a = 1) { /* none */ }
/** (v8e: no UI bubbles) kept for API compatibility */
export function bubbles(_ui: PixelUI, _x: number, _y: number, _w: number, _t: number, _seed = 1, _n = 4, _rise = 26) { /* none */ }
/** (v8e: no kelp on the UI) kept for API compatibility */
export function kelp(_ui: PixelUI, _x: number, _y: number, _len: number, _t: number, _seed = 1, _dir: 1 | -1 = 1) { /* none */ }
/** (v8e: no caustic shimmer on the UI) kept for API compatibility */
export function caustics(_ui: PixelUI, _x: number, _y: number, _w: number, _h: number, _t: number, _a = 0.07, _col = '#bff0ff') { /* none */ }
/** (v8e: no barnacles on the UI) kept for API compatibility */
export function barnacles(_ui: PixelUI, _x: number, _y: number, _seed = 1) { /* none */ }

/** a twisted rope, 2 px across (a lashing / hanging line) */
export function rope(ui: PixelUI, x: number, y: number, len: number, vertical = false) {
  for (let i = 0; i < len; i++) {
    const tw = i & 3, a = tw < 2 ? '#d5a955' : '#906228', b = tw === 1 || tw === 2 ? '#b6853a' : '#674218';
    if (vertical) { ui.fill(x + 1, y + i, 1, 1, a); ui.fill(x + 2, y + i, 1, 1, b); }
    else { ui.fill(x + i, y + 1, 1, 1, a); ui.fill(x + i, y + 2, 1, 1, b); }
  }
  if (vertical) ui.fill(x + 3, y, 1, len, '#22130d', 0.6); else ui.fill(x, y + 3, len, 1, '#22130d', 0.6);
}

/** (v8g: the arrival is the kit's slam, ui.arrive) kept for API compatibility: always 0 */
export function wobble(_t: number) { return 0; }

/** a knock of wood chips and a puff of dust (press, drops): call burst(), then draw() every frame */
export class SeaFx {
  private p: { x: number; y: number; vx: number; vy: number; t: number; life: number; k: 0 | 1 }[] = [];
  burst(x: number, y: number, n = 7) {
    n = Math.min(n, 7);
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + ((i / Math.max(1, n - 1)) - 0.5) * 2.4;
      const s = 30 + ((i * 37) % 17);
      this.p.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: 0.45 + ((i * 13) % 5) * 0.05, k: i % 3 === 0 ? 0 : 1 });
    }
    if (this.p.length > 60) this.p.splice(0, this.p.length - 60);
  }
  draw(ui: PixelUI, dt: number) {
    for (const q of this.p) { q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= Math.exp(-dt * 3); q.vy += (q.k ? 160 : -10) * dt; }
    this.p = this.p.filter((q) => q.t < q.life);
    for (const q of this.p) {
      const k = q.t / q.life;
      if (q.k) ui.img(moteArt(1), q.x, q.y, { alpha: 1 - k * k });
      else { const art = puffArt(k < 0.3 ? 0 : k < 0.7 ? 1 : 2); ui.img(art, q.x - 2, q.y - 2, { alpha: 0.85 * (1 - k) }); }
    }
  }
}
