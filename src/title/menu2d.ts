// The title's menu (v8e "luxury"): the words stand on their own over the scene, 2D, set in the kit's biggest face:
// ivory with a fine dark outline; the chosen word warms to gold, eases out a few pixels and is framed by two small gold
// diamonds, a gold filigree hairline drawing out under it and a soft glint passing once across it. No wobble, no
// bubbles, no critters: calm, symmetrical, readable. Activating an item flashes it.
//
//   const m = new TitleMenu();                      (TitleMenu<string> for other lists: the in-game pause words)
//   const r = m.draw(ui, x, y, { items, t, appear, live, align? });   r.activate = the item picked this frame (or null)
//   m.sel / m.select(id) / m.rect(id) (UI px) ; m.flash(id) when the screen activates an item itself
import type { PixelUI } from '../ui/pixel/ui';
import type { TextOpts } from '../ui/pixel/font';
import { clamp01, damp } from '../core/math';
import { audio } from '../audio/audio';
import { LUX_TEXT, luxGem } from '../ui/pixel/lux';

export type ItemId = 'new' | 'continue' | 'settings' | 'credits' | 'bosses';
export interface MenuItem<T extends string = ItemId> {
  id: T; label: string;
  /** one line for the caption bar */ desc: string;
  /** a warning state: the label is swapped, coral, shaking (NEW GAME over a save: START OVER?) */ warn?: string;
  /** a coral word (QUIT) */ danger?: boolean;
  /** it opens a page over the menu (SETTINGS, CREDITS): the cursor stays put instead of darting off */ stay?: boolean;
}

const ROW = 30;
const IDLE: TextOpts = LUX_TEXT.word;
const HOT: TextOpts = LUX_TEXT.wordHot;
const WARN: TextOpts = { font: 'big', color: '#ffe0d6', color2: '#ff7a5c', outline: '#2a0606', shadow: '#000000' };
const DANGER: TextOpts = { font: 'big', color: '#f6d6cc', color2: '#d0705a', outline: '#1a0606', shadow: '#000000' };
const GLINT: TextOpts = { font: 'big', color: '#ffffff', outline: null, shadow: null };

interface ItemState { hov: number; selT: number; jump: number }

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
  flash(id: T) { this.flashT = 0; this.flashId = id; }
  /** forget the per-item motion (the screen re-entered) */
  reset() { this.st.clear(); this.flashT = -1; this.flashId = null; this.lastSel = null; this.lastM = [-999, -999]; }

  /**
   * draw the list with its top-left at (x, y). appear: seconds since the menu started showing (staggered slide-in);
   * live: takes mouse / keys. Returns the item activated this frame and the one the pointer is over.
   */
  draw(ui: PixelUI, x: number, y: number, o: { items: MenuItem<T>[]; t: number; appear: number; live: boolean; align?: 'left' | 'center'; idPrefix?: string }): { activate: T | null; over: T | null } {
    const { items, t } = o, dt = ui.dt, input = ui.input, center = o.align === 'center';
    if (!items.some((it) => it.id === this.sel)) this.sel = items[0]?.id ?? this.sel;
    let activate: T | null = null, over: T | null = null;
    // ---- mouse: hovering selects (only once the pointer moves, so a resting cursor doesn't steal the keys' choice)
    const moved = ui.mx !== this.lastM[0] || ui.my !== this.lastM[1];
    this.lastM = [ui.mx, ui.my];
    if (o.live) {
      items.forEach((it, i) => {
        const r = this.rects.get(it.id);
        if (!r) return;
        ui.mark((o.idPrefix ?? 'title:') + it.id, r[0], r[1], r[2], r[3]);
        if (!ui.hover(r[0], r[1], r[2], r[3])) return;
        over = it.id; ui.cursor = 'point';
        if (moved || ui.pressed) this.sel = it.id;
        if (ui.pressed) activate = it.id;
        void i;
      });
      // ---- keys
      const idx = items.findIndex((it) => it.id === this.sel);
      const step = (d: number) => { this.sel = items[(idx + d + items.length) % items.length].id; audio.play('k_tick1', { vol: 0.22, dry: true, rate: 1.1 + (d > 0 ? 0 : 0.1) }); };
      if (input?.keyHit('ArrowDown') || input?.keyHit('KeyS')) step(1);
      else if (input?.keyHit('ArrowUp') || input?.keyHit('KeyW')) step(-1);
      if (!activate && (input?.keyHit('Enter') || input?.keyHit('Space') || input?.keyHit('NumpadEnter'))) activate = this.sel;
    }
    if (this.sel !== this.lastSel) {
      const s = this.state(this.sel); s.selT = 0;
      if (this.lastSel) audio.play('k_tick1', { vol: 0.2, dry: true, rate: 0.9 + Math.random() * 0.1 });
      this.lastSel = this.sel;
    }
    if (activate) this.flash(activate);
    // ---- the words
    this.flashT = this.flashT >= 0 ? this.flashT + dt : -1;
    const gem = luxGem(6, ui.hd);
    items.forEach((it, i) => {
      const s = this.state(it.id), on = it.id === this.sel;
      s.hov = damp(s.hov, on ? 1 : 0, 12, dt);
      s.selT += dt;
      const k = clamp01((o.appear - i * 0.08) / 0.45);
      if (k <= 0) { this.rects.delete(it.id); return; }
      const ke = 1 - Math.pow(1 - k, 3);
      const flashing = this.flashId === it.id && this.flashT >= 0 && this.flashT < 0.6;
      const label = it.warn ?? it.label;
      const st = it.warn ? WARN : on ? HOT : it.danger ? DANGER : IDLE;
      if (it.warn) this.warnT += dt; else if (on) this.warnT = 0;
      const w = Math.ceil(ui.measure(label, 'big'));
      const x0 = center ? x - Math.round(w / 2) : x;
      const wx = x0 + (center ? 0 : Math.round((1 - ke) * -16 + s.hov * 6)) + (it.warn ? Math.round(Math.sin(t * 38) * 1.6 * Math.exp(-this.warnT * 3)) : 0);
      const wy = y + i * ROW + Math.round((1 - ke) * 6);
      this.rects.set(it.id, center ? [x0 - 34, y + i * ROW - 5, w + 68, ROW] : [x - 34, y + i * ROW - 5, Math.max(w + 54, 150), ROW]);
      const a = ke * (on || it.warn ? 1 : 0.82) * (flashing ? 0.7 + 0.3 * Math.cos(this.flashT * 30) : 1);
      ui.text(label, wx, wy, { ...st, alpha: a });
      // the glint: the word again in white inside a slanted band sweeping once across it when it is chosen
      const glint = on && s.selT < 0.6 ? s.selT / 0.6 : -1;
      if (glint >= 0 && glint < 1 && ui.deco) {
        const bx = wx - 12 + (w + 24) * glint, ctx = ui.ctx;
        ctx.save(); ctx.beginPath();
        ctx.moveTo(bx, wy - 3); ctx.lineTo(bx + 5, wy - 3); ctx.lineTo(bx + 5 - 12, wy + 24); ctx.lineTo(bx - 12, wy + 24); ctx.closePath(); ctx.clip();
        ui.text(label, wx, wy, { ...GLINT, alpha: 0.45 * a });
        ctx.restore();
      }
      // the selection: a gold diamond each side of the word, a fine gold hairline drawing out under it
      if (s.hov > 0.02 && !it.warn) {
        const ga = s.hov * ke, gy = wy + Math.round(ui.cap('big') / 2) - 4;
        ui.img(gem, wx - 15 - Math.round((1 - s.hov) * 4), gy, { alpha: ga });
        ui.img(gem, wx + w + 7 + Math.round((1 - s.hov) * 4), gy, { alpha: ga });
        const lw = Math.round(w * s.hov), ly = wy + Math.round(ui.cap('big')) + 5;
        ui.fill(wx + Math.round((w - lw) / 2), ly, lw, 1, '#e8c060', 0.85 * ga);
        ui.fill(wx + Math.round((w - lw) / 2), ly + 1, lw, 1, '#000000', 0.35 * ga);
      }
    });
    return { activate, over };
  }

  private state(id: T) { let s = this.st.get(id); if (!s) { s = { hov: 0, selT: 9, jump: 0 }; this.st.set(id, s); } return s; }
}
