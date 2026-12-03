// v8e home + bag screen accents ("luxury"): calm and restrained. The v5 sea life (kelp, bubbles, caustics, barnacles)
// is gone from the UI; those helpers stay as no-ops so old call sites keep compiling.
//
//   rope(ui, x, y, len, vertical)        a slim gold cord (a lashing / hanging line)
//   wobble(t)                            the entrance offset of a panel: a short ease-out rise (px; 0 once settled)
//   const fx = new SeaFx(); fx.burst(x, y); fx.draw(ui, dt)   a small glint of gold sparkles (press, drops)
import type { PixelUI } from '../ui/pixel/ui';
import { luxGem } from '../ui/pixel/lux';
import { uiDensity } from '../ui/pixel/hd';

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

/** a slim gold cord: a dark core line with a lit gold strand, 2 px across */
export function rope(ui: PixelUI, x: number, y: number, len: number, vertical = false) {
  if (vertical) { ui.fill(x + 1, y, 2, len, '#2a1606', 0.9); ui.fill(x + 1, y, 1, len, '#d8a848'); }
  else { ui.fill(x, y + 1, len, 2, '#2a1606', 0.9); ui.fill(x, y + 1, len, 1, '#d8a848'); }
}

/** a panel's entrance: a short, calm ease-out rise (px; 0 once settled). t = seconds since it opened */
export function wobble(t: number) { return t >= 0.3 ? 0 : Math.round(Math.pow(1 - t / 0.3, 3) * 8); }

/** a small glint of gold sparkles (press, drops): call burst(), then draw() every frame */
export class SeaFx {
  private p: { x: number; y: number; vx: number; vy: number; t: number; life: number; s: number }[] = [];
  burst(x: number, y: number, n = 7) {
    n = Math.min(n, 6);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.4;
      const s = 14 + ((i * 37) % 11);
      this.p.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: 0.4 + ((i * 13) % 5) * 0.04, s: i % 2 ? 3 : 4 });
    }
    if (this.p.length > 60) this.p.splice(0, this.p.length - 60);
  }
  draw(ui: PixelUI, dt: number) {
    for (const q of this.p) { q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= Math.exp(-dt * 6); q.vy *= Math.exp(-dt * 6); }
    this.p = this.p.filter((q) => q.t < q.life);
    if (!this.p.length) return;
    const d = Math.max(1, Math.min(6, Math.round(uiDensity())));
    for (const q of this.p) {
      const k = q.t / q.life, s = q.s * (1 - k * 0.5);
      const g = luxGem(q.s, d);
      ui.img(g, q.x - s / 2, q.y - s / 2, { alpha: 1 - k, w: s, h: s });
    }
  }
}
