// The small pages shared by the title and the game (v7 polish):
//   SettingsPanel  SOUND (volume, music), PICTURE (motion blur, low quality), CONTROLS (the keys), RESET SAVE; a
//                  v8g wood board lowered on ropes: its painted name sign, section heads on lengths of rope, rows
//                  that warm under the pointer, values that count.
//   CreditsPanel   a slow scroll (warm heads, cream names) on a board lowered on ropes, fading at the window edges.
//   PausePanel     an in-game pause screen in the title's style: the scene dimmed, a big painted heading board
//                  coming down on ropes from the top of the screen and the choices as a chain of signboards hanging
//                  under it (TitleMenu); the caller gives the items.
// draw() returns true (Settings / Credits) when the page wants to close; they fill exactly SETTINGS_W x SETTINGS_H /
// CREDITS_W x CREDITS_H UI px from (x, y).
//
//   const p = new PausePanel();  p.open();
//   const id = p.draw(ui, dt, { title: 'PAUSED', sub: 'KELP CATHEDRAL · 40 M DEEP', items: [{ id: 'resume', label:
//     'RESUME' }, { id: 'quit', label: 'QUIT TO HOME', danger: true }] });   // id of the picked item, 'close' on Esc
import { PixelUI } from '../ui/pixel/ui';
import { KIT } from '../ui/pixel/skins';
import { META, saveMeta, resetMeta } from '../meta/meta';
import { audio } from '../audio/audio';
import { clamp01 } from '../core/math';
import { TitleMenu, MENU_ROW, signArt, hangSign, ropeSeg, type MenuItem } from './menu2d';
import { ropeDivider, WOOD_TEXT } from '../ui/pixel/wood';

export const SETTINGS_W = 268, SETTINGS_H = 276;
export const CREDITS_W = 260, CREDITS_H = 214;
const LABEL = WOOD_TEXT.label.color, W = KIT.text, D = KIT.textDim;
const BLUR = ['OFF', 'LOW', 'MID', 'HIGH', 'MAX'];

/** a section head: a little icon, the word in warm small caps, a length of rope running on to the right edge */
function sectionHead(ui: PixelUI, label: string, icon: string, x: number, y: number, w: number) {
  const iw = ui.icon(icon, x, y - 2);
  const tw = ui.text(label, x + iw + 4, y, { font: 'small', color: LABEL, shadow: '#0a0402' });
  const rx = Math.round(x + iw + 4 + tw + 6), ry = y + Math.round(ui.cap('small') / 2) - 3;
  ui.img(ropeDivider(x + w - rx), rx, ry);
}

/** a row that warms under the pointer: a soft band of lamplight and a fine gold tick at its left */
function rowGlow(ui: PixelUI, id: string, x: number, y: number, w: number, h: number): number {
  const over = ui.hover(x, y, w, h);
  const k = ui.ease('rowglow:' + id, over ? 1 : 0, 16);
  if (k > 0.02) {
    ui.fill(x, y, w, h, '#ffe0a0', 0.06 * k);
    ui.fill(x, y + 3, 1, h - 6, '#ecc25a', k);
    ui.fill(x + 1, y + 3, 1, h - 6, '#925a14', k);
  }
  return k;
}

export class SettingsPanel {
  private arm = 0;
  private confirm = false;
  open() { this.arm = 0; this.confirm = false; }
  draw(ui: PixelUI, x: number, y: number, dt: number): boolean {
    const w = SETTINGS_W, h = SETTINGS_H;
    ui.fill(0, 0, ui.w, ui.h, '#000000', 0.25);
    ui.panel('wood', x, y, w, h, this.confirm ? 'ERASE?' : 'SETTINGS', { id: 'settings', enter: 'rope' });
    let close = ui.closeButton('set:x', x + w - 15, y - 6, { size: 18 });
    if (this.confirm) {
      this.arm = Math.max(0, this.arm - dt);
      const sk = ui.icon('skull', x + w / 2 - 5, y + 22);
      void sk;
      ui.text('ERASE EVERYTHING?', x + w / 2, y + 40, { font: 'title', color: KIT.coral[3], outline: KIT.ink, align: 'center' });
      ui.textBox('Your stash, materials, home, mastery, nemeses, cosmetics and achievements will be forgotten. This cannot be undone.', x + 22, y + 66, w - 44, { font: 'body', color: W, align: 'center' });
      if (ui.button('set:yes', this.arm > 0 ? 'REALLY?' : 'ERASE', x + 16, y + h - 36, 104, 24, { style: 'red' })) {
        if (this.arm > 0) { resetMeta(); audio.play('k_glitch1', { vol: 0.5, dry: true }); location.reload(); } else this.arm = 3;
      }
      if (ui.button('set:no', 'KEEP IT', x + w - 120, y + h - 36, 104, 24, { style: 'green', key: 'Escape', keyLabel: 'ESC' })) { this.confirm = false; close = false; }
      return close && !this.confirm;
    }
    const ix = x + 14, iw = w - 28;
    let yy = y + 20;
    let changed = false;
    // ---- SOUND
    sectionHead(ui, 'SOUND', 'bubble', ix, yy, iw);
    yy += 15;
    const slider = (id: string, label: string, v: number, o: { step?: number; words?: string[] } = {}) => {
      const k = rowGlow(ui, id, ix - 4, yy - 4, iw + 8, 20);
      ui.text(label, ix + 6 + Math.round(k), yy, { font: 'body', color: k > 0.5 ? '#ffffff' : W, shadow: '#06141a' });
      const nv = ui.slider(id, v, ix + 98, yy, 96, { step: o.step });
      const val = o.words ? o.words[Math.round(nv * (o.words.length - 1))] : `${ui.count(id + ':n', Math.round(nv * 100), { sfx: false })}%`;
      ui.text(val, x + w - 16, yy, { font: 'body', color: nv > 0 ? W : D, align: 'right', shadow: '#06141a' });
      yy += 21;
      if (nv !== v) changed = true;
      return nv;
    };
    const v = slider('set:vol', 'Volume', audio.volume.master);
    if (v !== audio.volume.master) { audio.volume.master = v; META.settings.volume = v; audio.setVolumes(); saveMeta(); }
    const mu = slider('set:mus', 'Music', audio.volume.music);
    if (mu !== audio.volume.music) { audio.volume.music = mu; META.settings.music = mu; audio.setVolumes(); saveMeta(); }
    yy += 2;
    // ---- PICTURE
    sectionHead(ui, 'PICTURE', 'tv', ix, yy, iw);
    yy += 15;
    const mb = slider('set:mb', 'Motion blur', META.settings.motionBlur, { step: 0.25, words: BLUR });
    if (mb !== META.settings.motionBlur) { META.settings.motionBlur = mb; saveMeta(); }
    rowGlow(ui, 'set:lqrow', ix - 4, yy - 4, iw + 8, 20);
    const lq = ui.toggle('set:lq', META.settings.lowQuality, 'Low quality', ix + 6, yy - 2);
    ui.text('reloads the game', x + w - 16, yy, { font: 'small', color: D, align: 'right', shadow: '#06141a' });
    if (lq !== META.settings.lowQuality) { changed = true; META.settings.lowQuality = lq; try { localStorage.setItem('blobfish.lq', lq ? '1' : '0'); } catch { /* ignore */ } saveMeta(); }
    yy += 22;
    // ---- CONTROLS: two tidy columns of keycaps
    sectionHead(ui, 'CONTROLS', 'move', ix, yy, iw);
    yy += 15;
    // (a touch screen: the on-screen keys, src/ui/touch.ts)
    // (v8f: SHIFT taps to dart, HOLDS for bullet time + aim, lets go to dash-strike)
    const keys: [string, string][] = PixelUI.touch
      ? [['STICK', 'swim'], ['ATTACK', 'hit'], ['GUARD', 'parry'], ['DASH', 'tap: dart'], ['DASH', 'hold: aim'], ['SKILL', 'cast'], ['USE', 'use'], ['HEAL', 'clam'], ['BAG', 'bag']]
      : [['WASD', 'swim'], ['LMB', 'attack'], ['RMB', 'parry'], ['SHIFT', 'tap: dart'], ['SHIFT', 'hold: aim'], ['1-4', 'skills'], ['E', 'use'], ['R', 'heal'], ['TAB', 'bag']];
    // columns as wide as their widest hint, spread across the row
    const cw = [0, 1, 2].map((c) => Math.max(ui.hintW(...keys[c]), ui.hintW(...keys[c + 3]), ui.hintW(...keys[c + 6])));
    const gap = Math.max(0, Math.floor((iw - 6 - cw[0] - cw[1] - cw[2]) / 2));
    const cols = [ix + 6, ix + 6 + cw[0] + gap, ix + 6 + cw[0] + cw[1] + gap * 2];
    keys.forEach(([k, l], i) => ui.hint(k, l, cols[i % 3], yy + Math.floor(i / 3) * 16));
    // the aim dash and its combos, in two short lines
    yy += 50;
    ui.textBox(PixelUI.touch
      ? 'Hold DASH: time slows. Drag off it to aim, let go to dash-strike. A hit gives the dash back: chain foe to foe. Attack right after a dash: a launcher.'
      : 'Hold SHIFT: time slows. Aim with the mouse, let go to dash-strike. A hit gives the dash back: chain foe to foe. Attack right after a dash: a launcher.', ix + 6, yy, iw - 12, { font: 'small', color: D });
    // ---- the buttons
    void changed;
    const by = y + h - 33;
    if (ui.button('set:reset', 'RESET SAVE', x + 13, by, 98, 22, { style: 'red' })) { this.confirm = true; this.arm = 0; }
    if (ui.button('set:back', 'BACK', x + w - 95, by, 82, 22, { style: 'green', key: 'Escape', keyLabel: 'ESC' })) close = true;
    return close;
  }
}

/** the credits (the title's CREDITS page and the ending's roll) */
export const LINES: [string, string, 'head' | 'big' | 'body' | 'small' | 'gap'][] = [
  ['BLOBFISH', KIT.brass[3], 'big'], ['REEL REBELLION', KIT.cream[2], 'head'], ['', '', 'gap'],
  ['A story from 30 metres down', W, 'body'], ['Made with three.js', W, 'body'], ['', '', 'gap'],
  ['FONT', LABEL, 'head'], ['Alagard - Hewett Tsoi', W, 'body'], ['', '', 'gap'],
  ['SOUND & MUSIC', LABEL, 'head'], ['CC0 / public domain recordings', W, 'body'], ['Kenney, rubberduck, Memoraphile', W, 'body'], ['cynicmusic, joth, TAD, umplix', W, 'body'], ['OpenGameArt.org contributors', W, 'body'], ['US National Park Service', W, 'body'], ['', '', 'gap'],
  ['ALSO', LABEL, 'head'], ['Water from FISHTOP', W, 'body'], ['People from Limbophobia', W, 'body'], ['Every texture painted in code', W, 'body'], ['Every hat woven by hand', W, 'body'], ['', '', 'gap'],
  ['Full list in CREDITS.md', D, 'small'], ['', '', 'gap'], ['thanks for playing', KIT.brass[3], 'head'], ['', '', 'gap'], ['', '', 'gap'],
];
export const LH: Record<string, number> = { big: 30, head: 21, body: 15, small: 13, gap: 10 };

export class CreditsPanel {
  private t = 0;
  open() { this.t = 0; }
  draw(ui: PixelUI, x: number, y: number, dt: number): boolean {
    this.t += dt;
    const w = CREDITS_W, h = CREDITS_H;
    ui.panel('wood', x, y, w, h, 'CREDITS', { id: 'credits', enter: 'rope' });
    const close = ui.closeButton('cred:x', x + w - 15, y - 6, { size: 18, key: null });
    // the scroll window (inside the frame, above the button)
    const wy0 = y + 12, wy1 = y + h - 40, cx = x + w / 2;
    const total = LINES.reduce((a, l) => a + LH[l[2]], 0) + 24;
    const off = (Math.max(0, this.t - 1.0) * 13) % total;
    ui.clip(x + 9, wy0, w - 18, wy1 - wy0);
    for (const rep of [0, total]) {
      let yy = wy0 + 10 - off + rep;
      for (const [l, c, f] of LINES) {
        const lh = LH[f];
        if (l && yy > wy0 - 30 && yy < wy1 + 4) {
          // fade in from the bottom edge, out at the top
          const a = clamp01((yy - wy0) / 14) * clamp01((wy1 - (yy + lh)) / 14);
          if (f === 'big') ui.text(l, cx, yy, { ...WOOD_TEXT.heading, align: 'center', alpha: a });
          else ui.text(l, cx, yy, { font: f === 'head' ? 'title' : f === 'small' ? 'small' : 'body', color: c || W, align: 'center', outline: f === 'head' ? KIT.ink : undefined, shadow: f === 'head' ? undefined : '#06141a', alpha: a });
        }
        yy += lh;
      }
    }
    ui.unclip();
    // a length of knotted rope over the button
    ui.img(ropeDivider(w - 40), x + 20, wy1 + 1);
    return ui.button('cred:back', 'BACK', x + (w - 90) / 2, y + h - 32, 90, 22, { style: 'green', key: 'Escape', keyLabel: 'ESC' }) || close;
  }
}

export interface PauseItem { id: string; label: string; desc?: string; danger?: boolean }

/**
 * the in-game pause screen in the title's style (see the header): call open() when it opens, draw() every frame while
 * it is up (inside ui.begin / end); returns the picked item's id, 'close' for Esc, else null
 */
export class PausePanel {
  private menu = new TitleMenu<string>();
  private t = 0;
  private landed = false;
  open(first?: string) { this.t = 0; this.landed = false; this.menu.reset(); if (first) this.menu.select(first); }
  draw(ui: PixelUI, dt: number, o: { title?: string; sub?: string; items: PauseItem[]; escClose?: boolean; keys?: Record<string, string>; note?: string }): string | null {
    this.t += dt;
    const a = clamp01(this.t * 5);
    // the scene sinks into the dark: stepped bands, darkest at the edges
    ui.fill(0, 0, ui.w, ui.h, '#02080e', 0.5 * a);
    for (let i = 0; i < 6; i++) { ui.fill(0, i * 6, ui.w, 6, '#02080e', 0.07 * (6 - i) * a); ui.fill(0, ui.h - (i + 1) * 6, ui.w, 6, '#02080e', 0.07 * (6 - i) * a); }
    ui.block(0, 0, ui.w, ui.h);
    const title = o.title ?? 'PAUSED';
    const n = o.items.length;
    // the heading: a big cream board coming down on ropes from the top of the screen, a paper tag of where you are
    // pinned under it, then the choices hanging below as a chain of signboards
    const tw = Math.ceil(ui.measure(title, 'big')), HH = Math.round(ui.cap('big')) + 18;
    const HW = Math.min(ui.w - 24, Math.max(tw + 64, 200));
    const subW = o.sub ? Math.ceil(ui.measure(o.sub, 'small')) + 16 : 0, subH = o.sub ? 15 : 0;
    const blockH = HH + (o.sub ? subH + 4 : 0) + 14 + n * MENU_ROW + (o.note ? 14 : 0);
    const y = Math.max(8, Math.round((ui.h - blockH) / 2) - 8);
    const k = clamp01(this.t / 0.26), ke = 1 - Math.pow(1 - k, 3);
    const bx = Math.round((ui.w - HW) / 2), by = y - Math.round((1 - ke) * (y + HH + 12));
    if (k >= 1 && !this.landed) { this.landed = true; audio.play('wood_knock1', { vol: 0.3, dry: true, rate: 0.9 }); ui.dust(bx + 6, by + HH, 3); ui.dust(bx + HW - 6, by + HH, 3); }
    const theta = Math.sin(this.t * 1.1) * 0.008 + (k >= 1 ? Math.exp(-(this.t - 0.26) * 5) * Math.sin((this.t - 0.26) * 16) * 0.035 : 0);
    const le = Math.round(HW * 0.16) + 1, re = Math.round(HW * 0.84) - 1;
    ropeSeg(ui, bx + le, -2, bx + le, by + 2); ropeSeg(ui, bx + re, -2, bx + re, by + 2);
    ui.fill(bx + 3, by + HH, HW - 3, 2, '#05030a', 0.35 * a);
    hangSign(ui, signArt(ui, title, 'big', HW, HH, 'cream', false, 5), bx, by, HW, HH, theta);
    const subY = by + HH + 2;
    const chainY = Math.max(subY + (o.sub ? subH + 4 : 0) + 12, y + HH + (o.sub ? subH + 4 : 0) + 14);
    const items: MenuItem<string>[] = o.items.map((it) => ({ id: it.id, label: it.label, desc: it.desc ?? '', danger: it.danger }));
    const r = this.menu.draw(ui, Math.round(ui.w / 2), chainY, { items, t: this.t, appear: Math.max(0, this.t - 0.16), live: this.t > 0.15, align: 'center', idPrefix: 'pause:', hangFrom: by + HH - 4 });
    // the paper tag of where you are, pinned over the ropes (drawn after the chain so they run behind it)
    if (o.sub) {
      const sx = Math.round((ui.w - subW) / 2);
      ui.frame('paper', sx, subY, subW, subH, a);
      ui.text(o.sub, ui.w / 2, subY + 3, { font: 'small', color: KIT.textInk, align: 'center', alpha: a });
    }
    if (o.note) ui.text(o.note, ui.w / 2, chainY + n * MENU_ROW + 2, { font: 'small', color: KIT.textDim, align: 'center', shadow: '#000000', alpha: a });
    // the chosen item's line, and the hints
    const it = o.items.find((q) => q.id === this.menu.sel);
    const hy = ui.h - 22;
    if (it?.desc) ui.text(it.desc, ui.w / 2, hy - 16, { font: 'body', color: KIT.textDim, align: 'center', shadow: '#000000', alpha: a });
    const hw = ui.hintW('ENTER', 'select') + ui.hintW('ESC', 'back');
    let hx = Math.round((ui.w - hw) / 2);
    hx += ui.hint('ENTER', 'select', hx, hy, { color: KIT.textDim });
    ui.hint('ESC', 'back', hx, hy, { color: KIT.textDim });
    if (r.activate) { audio.play('k_confirm1', { vol: 0.35, dry: true }); return r.activate; }
    if (this.t > 0.15 && o.keys) for (const [code, id] of Object.entries(o.keys)) if (ui.input?.keyHit(code)) return id;
    if ((o.escClose ?? true) && this.t > 0.15 && ui.input?.keyHit('Escape')) return 'close';
    return null;
  }
}
