// The title's menu (v8g W10, wood): a chain of hand-painted signboards hanging on two ropes from the top of the
// screen, each board a different paint (NEW GAME green, CONTINUE ochre, BOSSES red, SETTINGS teal, CREDITS cream),
// chipped, nailed and lit from the top-left. The boards come down on their ropes one after another when the menu
// appears (a knock as each lands), sway a little in the current while idle, and the chosen board SWINGS on its
// ropes (a damped pendulum), lifts a pixel and brightens. Activating an item knocks it and flashes it.
//
//   const m = new TitleMenu();                      (TitleMenu<string> for other lists: the in-game pause words)
//   const r = m.draw(ui, x, y, { items, t, appear, live, align? });   r.activate = the item picked this frame (or null)
//   m.sel / m.select(id) / m.rect(id) (UI px) ; m.flash(id) when the screen activates an item itself
//   hangSign / signArt / ropeSeg                     the same boards for other screens (the pause heading)
import type { PixelUI } from '../ui/pixel/ui';
import { setTextDensity, drawText, type TextOpts, type FontName } from '../ui/pixel/font';
import { clamp01, damp } from '../core/math';
import { audio } from '../audio/audio';
import { signBoard, woodCached, W, type Ramp } from '../ui/pixel/wood';

export type ItemId = 'new' | 'continue' | 'settings' | 'credits' | 'bosses';
export interface MenuItem<T extends string = ItemId> {
  id: T; label: string;
  /** one line for the caption bar */ desc: string;
  /** a warning state: the label is swapped, the board red, shaking (NEW GAME over a save: START OVER?) */ warn?: string;
  /** a red board (QUIT) */ danger?: boolean;
  /** it opens a page over the menu (SETTINGS, CREDITS): the cursor stays put instead of darting off */ stay?: boolean;
}

/** one board + the rope gap under it (UI px) */
export const MENU_ROW = 34;
const BOARD_H = 26;

type Paint = 'green' | 'ochre' | 'red' | 'teal' | 'cream';
const PAINT: Record<Paint, { ramp: Ramp; base: number; text: TextOpts }> = {
  green: { ramp: W.green, base: 4, text: { color: '#fbf6e4', shadow: '#0e1d1a' } },
  ochre: { ramp: W.ochre, base: 5, text: { color: '#2a160c', shadow: '#fbe39a' } },
  red: { ramp: W.red, base: 4, text: { color: '#fff2e4', shadow: '#220b17' } },
  teal: { ramp: W.teal, base: 4, text: { color: '#f4fbf6', shadow: '#0a1522' } },
  cream: { ramp: W.cream, base: 5, text: { color: '#2a160c', shadow: '#fdf7e6' } },
};
const BY_ID: Record<string, Paint> = { new: 'green', continue: 'ochre', bosses: 'red', settings: 'teal', credits: 'cream', resume: 'green', quit: 'red', home: 'ochre', title: 'ochre', retry: 'green', abandon: 'red', giveup: 'red' };
const CYCLE: Paint[] = ['cream', 'teal', 'ochre', 'green', 'cream'];

/**
 * a painted signboard with its words, w x h UI px, rendered once at the UI canvas density (so the Alagard text keeps
 * its real pixels) and cached; hangSign() draws it swinging
 */
export function signArt(ui: PixelUI, label: string, font: FontName, w: number, h: number, paint: Paint, hot: boolean, seed: number): HTMLCanvasElement {
  const hd = ui.hd, P = PAINT[paint];
  return woodCached(`msign|${label}|${font}|${w}|${h}|${paint}|${hot}|${seed}|${hd}`, () => {
    const cv = document.createElement('canvas'); cv.width = w * hd; cv.height = h * hd;
    const c = cv.getContext('2d')!; c.imageSmoothingEnabled = false;
    c.drawImage(signBoard(w, h, P.ramp, P.base + (hot ? 1 : 0), seed), 0, 0, w * hd, h * hd);
    c.setTransform(hd, 0, 0, hd, 0, 0); setTextDensity(c, hd);
    const cap = ui.cap(font);
    drawText(c, label, w / 2, Math.round((h - 3 - cap) / 2) - 1, { font, ...P.text, align: 'center' });
    return cv;
  });
}

/**
 * draw a sign canvas (w x h UI px) hanging with its top-left at (x, y), turned by `theta` (radians) about its top
 * centre: columns are sheared a whole UI px at a time (no rotated, blurred pixels), strips of equal offset drawn in
 * one go. Returns the two rope eyes [lx, ly, rx, ry] in UI px.
 */
export function hangSign(ui: PixelUI, cv: HTMLCanvasElement, x: number, y: number, w: number, h: number, theta: number, alpha = 1): [number, number, number, number] {
  const hd = cv.width / w, s = Math.sin(theta), cx = w / 2, c = ui.ctx;
  x = Math.round(x); y = Math.round(y);
  c.globalAlpha = alpha;
  let i0 = 0, off0 = Math.round((0 - cx) * s);
  for (let i = 1; i <= w; i++) {
    const off = i < w ? Math.round((i - cx) * s) : NaN;
    if (off !== off0) { c.drawImage(cv, i0 * hd, 0, (i - i0) * hd, cv.height, x + i0, y + off0, i - i0, h); i0 = i; off0 = off; }
  }
  c.globalAlpha = 1;
  const le = Math.round(w * 0.16) + 1, re = Math.round(w * 0.84) - 1;
  return [x + le, y + 2 + Math.round((le - cx) * s), x + re, y + 2 + Math.round((re - cx) * s)];
}

/** a stretch of twisted rope from (x0, y0) to (x1, y1), 2 px across with a dark side, stepped on the pixel grid */
export function ropeSeg(ui: PixelUI, x0: number, y0: number, x1: number, y1: number, alpha = 1) {
  const c = ui.ctx, n = Math.max(1, Math.round(Math.abs(y1 - y0)));
  c.globalAlpha = alpha;
  for (let j = 0; j <= n; j++) {
    const k = j / n, xx = Math.round(x0 + (x1 - x0) * k), yy = Math.round(y0 + (y1 - y0) * k), tw = (yy + 64) & 3;
    c.fillStyle = tw < 2 ? '#d5a955' : '#906228'; c.fillRect(xx - 1, yy, 1, 1);
    c.fillStyle = tw === 1 || tw === 2 ? '#b6853a' : '#674218'; c.fillRect(xx, yy, 1, 1);
    c.fillStyle = '#22130d'; c.fillRect(xx + 1, yy, 1, 1);
  }
  c.globalAlpha = 1;
}

interface ItemState { hov: number; selT: number; swing: number; vel: number; landed: boolean }

export class TitleMenu<T extends string = ItemId> {
  /** the selected item */
  sel: T = 'new' as T;
  private st = new Map<T, ItemState>();
  private rects = new Map<T, [number, number, number, number]>();
  private lastM: [number, number] = [-999, -999];
  private flashT = -1; private flashId: T | null = null;
  private lastSel: T | null = null;
  private warnT = 0;

  select(id: T) { this.sel = id; }
  /** the item's hit rect last frame (UI px) */
  rect(id: T) { return this.rects.get(id) ?? null; }
  /** the activation flourish (the screen calls it whatever triggered the activation) */
  flash(id: T) { this.flashT = 0; this.flashId = id; const s = this.st.get(id); if (s) s.vel += 1.6; }
  /** forget the per-item motion (the screen re-entered) */
  reset() { this.st.clear(); this.flashT = -1; this.flashId = null; this.lastSel = null; this.lastM = [-999, -999]; }

  /**
   * draw the chain with its first board's top-left at (x, y) (align 'center': x is the chain's middle). appear:
   * seconds since the menu started showing (the boards drop in on their ropes, one after another); live: takes mouse
   * / keys; hangFrom: where the top ropes start (default: off the top of the screen). Returns the item activated
   * this frame and the one the pointer is over.
   */
  draw(ui: PixelUI, x: number, y: number, o: { items: MenuItem<T>[]; t: number; appear: number; live: boolean; align?: 'left' | 'center'; idPrefix?: string; hangFrom?: number }): { activate: T | null; over: T | null } {
    const { items, t } = o, dt = ui.dt, input = ui.input, center = o.align === 'center';
    if (!items.some((it) => it.id === this.sel)) this.sel = items[0]?.id ?? this.sel;
    let activate: T | null = null, over: T | null = null;
    // ---- mouse: hovering selects (only once the pointer moves, so a resting cursor doesn't steal the keys' choice)
    const moved = ui.mx !== this.lastM[0] || ui.my !== this.lastM[1];
    this.lastM = [ui.mx, ui.my];
    if (o.live) {
      for (const it of items) {
        const r = this.rects.get(it.id);
        if (!r) continue;
        ui.mark((o.idPrefix ?? 'title:') + it.id, r[0], r[1], r[2], r[3]);
        if (!ui.hover(r[0], r[1], r[2], r[3])) continue;
        over = it.id; ui.cursor = 'point';
        if (moved || ui.pressed) this.sel = it.id;
        if (ui.pressed) activate = it.id;
      }
      // ---- keys
      const idx = items.findIndex((it) => it.id === this.sel);
      const step = (d: number) => { this.sel = items[(idx + d + items.length) % items.length].id; };
      if (input?.keyHit('ArrowDown') || input?.keyHit('KeyS')) step(1);
      else if (input?.keyHit('ArrowUp') || input?.keyHit('KeyW')) step(-1);
      if (!activate && (input?.keyHit('Enter') || input?.keyHit('Space') || input?.keyHit('NumpadEnter'))) activate = this.sel;
    }
    if (this.sel !== this.lastSel) {
      const s = this.state(this.sel); s.selT = 0;
      // a shove: the chosen board swings on its ropes, the wood creaks
      s.vel += (this.lastSel && items.findIndex((q) => q.id === this.lastSel) > items.findIndex((q) => q.id === this.sel) ? -1 : 1) * 1.1;
      if (this.lastSel) { audio.play('creak3', { vol: 0.12, dry: true, rate: 1.1 + Math.random() * 0.3 }); audio.play('k_tick1', { vol: 0.12, dry: true, rate: 0.9 + Math.random() * 0.1 }); }
      this.lastSel = this.sel;
    }
    if (activate) { this.flash(activate); audio.play('wood_knock1', { vol: 0.3, dry: true, rate: 1.05 }); ui.dust((this.rects.get(activate)?.[0] ?? x) + 8, (this.rects.get(activate)?.[1] ?? y) + BOARD_H, 2); }
    this.flashT = this.flashT >= 0 ? this.flashT + dt : -1;

    // ---- the boards' geometry: one width for the chain (the widest word), each a few px narrower by rule
    const font: FontName = 'title';
    const maxW = Math.max(110, ...items.map((it) => Math.ceil(ui.measure(it.warn ?? it.label, font)))) + 40;
    const top = o.hangFrom ?? -2;
    const geo = items.map((it, i) => {
      const s = this.state(it.id), on = it.id === this.sel;
      s.hov = damp(s.hov, on ? 1 : 0, 14, dt);
      s.selT += dt;
      // the pendulum: a spring toward rest, damped; plus a slow sway in the current
      const acc = -s.swing * 90 - s.vel * 5.5;
      s.vel += acc * dt; s.swing += s.vel * dt;
      const sway = Math.sin(t * 1.3 + i * 1.7) * 0.012;
      const theta = Math.max(-0.22, Math.min(0.22, s.swing * 0.11 + sway));
      // the drop: each board comes down on its ropes in turn, decelerating, then bobs
      const k = clamp01((o.appear - i * 0.07) / 0.28);
      const ke = 1 - Math.pow(1 - k, 3);
      if (k >= 1 && !s.landed) { s.landed = true; if (o.appear < 2) audio.play('wood_knock1', { vol: 0.1, dry: true, rate: 1.2 + i * 0.06 }); }
      if (k < 1) s.landed = false;
      const w = maxW - [0, 6, 2, 8, 4, 10][i % 6];
      const bx = (center ? x - Math.round(w / 2) : x + Math.round((maxW - w) / 2)) + Math.round(theta * 34);
      const by = y + i * MENU_ROW - Math.round((1 - ke) * (y + i * MENU_ROW + BOARD_H + 6)) - (on ? 1 : 0);
      const paint: Paint = it.warn || it.danger ? 'red' : BY_ID[it.id] ?? CYCLE[i % CYCLE.length];
      return { it, i, s, on, w, bx, by, theta, k, paint };
    });
    // ---- the ropes behind the boards: from the top down through every board's eyes
    let prev: [number, number, number, number] | null = null;
    const eyes = geo.map((g) => {
      const le = Math.round(g.w * 0.16) + 1, re = Math.round(g.w * 0.84) - 1, s = Math.sin(g.theta), cx = g.w / 2;
      return [g.bx + le, g.by + 2 + Math.round((le - cx) * s), g.bx + re, g.by + 2 + Math.round((re - cx) * s)] as [number, number, number, number];
    });
    geo.forEach((g, i) => {
      if (g.k <= 0) return;
      const e = eyes[i];
      const from: [number, number, number, number] = prev ?? [e[0], top, e[2], top];
      ropeSeg(ui, from[0], from[1], e[0], e[1]); ropeSeg(ui, from[2], from[3], e[2], e[3]);
      prev = [e[0], e[1] + 4, e[2], e[3] + 4];
    });
    // ---- the boards, bottom first: a board still coming down passes BEHIND the ones already hanging above it
    for (const g of [...geo].reverse()) {
      const { it, s, on, w, bx, by, theta } = g;
      if (g.k <= 0) { this.rects.delete(it.id); continue; }
      const flashing = this.flashId === it.id && this.flashT >= 0 && this.flashT < 0.5;
      const label = it.warn ?? it.label;
      if (it.warn) this.warnT += dt; else if (on) this.warnT = 0;
      const shake = it.warn ? Math.round(Math.sin(t * 38) * 1.6 * Math.exp(-this.warnT * 3)) : 0;
      const hot = on || (flashing && Math.cos(this.flashT * 30) > 0);
      const cv = signArt(ui, label, font, w, BOARD_H, g.paint, hot, 7 + g.i * 13);
      // a hard shadow on the scene, down-right
      ui.fill(bx + 3 + shake, by + BOARD_H, w - 3, 2, '#05030a', 0.35 * g.k);
      hangSign(ui, cv, bx + shake, by, w, BOARD_H, theta, on || it.warn ? 1 : 0.94);
      // the chosen board: a chalk arrow beside it, drawing in
      if (s.hov > 0.05 && !it.warn) {
        const ax = bx - 9 - Math.round((1 - s.hov) * 5), ay = by + Math.round(BOARD_H / 2) - 4;
        ui.ctx.globalAlpha = s.hov;
        for (let j = 0; j < 7; j++) { const half = 3 - Math.abs(j - 3); ui.ctx.fillStyle = '#170d14'; ui.ctx.fillRect(ax, ay + j + 1, half + 2, 1); ui.ctx.fillStyle = j < 3 ? '#fbf0d2' : '#e1b674'; ui.ctx.fillRect(ax, ay + j, half + 1, 1); }
        ui.ctx.globalAlpha = 1;
      }
      this.rects.set(it.id, [bx - 12, by - 3, w + 24, MENU_ROW]);
    }
    return { activate, over };
  }

  private state(id: T) { let s = this.st.get(id); if (!s) { s = { hov: 0, selT: 9, swing: 0, vel: 0, landed: false }; this.st.set(id, s); } return s; }
}
