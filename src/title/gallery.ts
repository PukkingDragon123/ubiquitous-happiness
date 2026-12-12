// v8f H10 BOSS GALLERY (the title's BOSSES page; v8g wood, lowered on ropes): every boss of the deep, your attempts and best times, a
// NORMAL / HARD / RADIANT toggle (HARD: faster, harder hitting, tougher; RADIANT: one hit kills you, and any contact),
// FIGHT (that boss alone, a bare blobfish in its arena) and BOSS RUSH (all of them back to back, your HP carried).
//   const g = new BossGalleryPanel(); g.open();
//   const r = g.draw(ui, dt);   // null | 'close' | { ids, mode, rush }
import { PixelUI } from '../ui/pixel/ui';
import { KIT } from '../ui/pixel/skins';
import { ropeDivider, TEXT as WOOD_TEXT, COL as PC } from '../ui/px/kit';
import { clamp01 } from '../core/math';
import { BOSSES } from '../bosses';
import { bossRecord } from '../bosses/records';
import { fmtTime, type BossMode } from '../bosses/base';

export interface GalleryPick { ids: string[]; mode: BossMode; rush: boolean }
const MODES: BossMode[] = ['normal', 'hard', 'radiant'];
const BIOME: Record<string, string> = { reef: 'REEF', kelp: 'KELP', graveyard: 'WRECKS', arctic: 'ICE', abyss: 'ABYSS', beach: 'BEACH', whale: 'THE DEEP' };
/** the order a rush runs in: the voyage's order, shallow to deep */
const RUSH = ['beachcomber', 'emperorBloat', 'kingCrab', 'smasher', 'motherMoray', 'espadon', 'captainGaff', 'inkQueen', 'brassTitan', 'leviathan', 'longChoir', 'whaleShark'];

export class BossGalleryPanel {
  private t = 0;
  private sel = 0;
  private mode = 0;
  open() { this.t = 0; }
  draw(ui: PixelUI, dt: number): GalleryPick | 'close' | null {
    this.t += dt;
    const a = clamp01(this.t * 5);
    ui.fill(0, 0, ui.w, ui.h, '#02080e', 0.45 * a);
    ui.block(0, 0, ui.w, ui.h);
    const W = Math.min(ui.w - 12, 360), H = Math.min(ui.h - 14, 262);
    const x = Math.round((ui.w - W) / 2), y = Math.round((ui.h - H) / 2) + 4;
    ui.panel('wood', x, y, W, H, 'BOSSES', { id: 'gallery', enter: 'rope' });
    const close = ui.closeButton('gal:x', x + W - 15, y - 6, { size: 18, key: null });
    // the mode tabs
    const tabW = Math.min(84, Math.floor((W - 30) / 3));
    this.mode = ui.tabs('gal:mode', ['NORMAL', 'HARD', 'RADIANT'], this.mode, x + Math.round((W - tabW * 3 - 4) / 2), y + 12, { w: tabW, h: 18 });
    const mode = MODES[this.mode];
    // the roster: two columns, a row each
    const compact = H < 230;
    const rowH = 18, lx = x + 10, ly = y + 34, lw = W - 20;
    const listH = Math.min(rowH * Math.ceil(BOSSES.length / 2), H - 112);
    const clicked = ui.list('gal:list', lx, ly, lw, listH, BOSSES.length, rowH, (i, rx, ry, rw, hov) => {
      const b = BOSSES[i], rec = bossRecord(b.id), on = i === this.sel;
      if (on) { ui.fill(rx + 1, ry + 1, rw - 2, rowH - 2, '#b87a1e', 0.35); ui.fill(rx + 1, ry + 1, 2, rowH - 2, '#ecc25a'); }
      else if (hov) ui.fill(rx + 1, ry + 1, rw - 2, rowH - 2, '#ffffff', 0.08);
      const best = mode === 'hard' ? rec.bestHard : mode === 'radiant' ? rec.bestRadiant : rec.best;
      const nm = on ? '#fff2c8' : rec.kills ? PC.cream : PC.sea4;
      ui.text(b.name, rx + 6, ry + 1, { color: nm, alpha: a });
      const st = best !== undefined ? fmtTime(best) : rec.kills ? '*' : '';
      if (st && ui.measure(b.name) + ui.measure(st) + 18 < rw) ui.text(st, rx + rw - 6, ry + 1, { color: best !== undefined ? PC.sea3 : PC.brass4, align: 'right', alpha: a });
    }, { style: 'dark', cols: 2 });
    if (clicked >= 0) this.sel = clicked;
    // the chosen boss: name, title, record, blurb
    const b = BOSSES[this.sel], rec = bossRecord(b.id);
    let yy = ly + listH + 6;
    ui.img(ropeDivider(W - 40), x + 20, yy - 4);
    ui.text(`${b.name}, ${b.title}`, x + W / 2, yy + 2, { ...WOOD_TEXT.heading, font: 'body', align: 'center', alpha: a });
    yy += 18;
    const best = mode === 'hard' ? rec.bestHard : mode === 'radiant' ? rec.bestRadiant : rec.best;
    ui.text(`DANGER ${b.danger}/5  ATTEMPTS ${rec.attempts}  KILLS ${rec.kills}  BEST ${best !== undefined ? fmtTime(best) : '--:--'}`, x + W / 2, yy, { font: 'small', color: '#e8c468', shadow: '#06141a', align: 'center' });
    yy += 17;
    { const lh = ui.lh('small'), room = Math.floor((y + H - 30 - (this.mode === 2 ? 14 : 2) - yy) / lh);
      const ls = ui.wrap(b.blurb, 'small', W - 32);
      if (room > 0) ls.slice(0, room).forEach((l, i) => ui.text(i === room - 1 && ls.length > room ? l.replace(/\W*\S*$/, '...') : l, x + W / 2, yy + i * lh, { font: 'small', color: KIT.textDim, align: 'center', alpha: a })); }
    // the buttons
    const by = y + H - 30, bw = Math.min(96, Math.floor((W - 40) / 3));
    const gap = Math.round((W - bw * 3) / 4);
    let out: GalleryPick | 'close' | null = null;
    if (ui.button('gal:fight', 'FIGHT', x + gap, by, bw, 22, { style: 'green', key: 'Enter', keyLabel: 'ENTER' })) out = { ids: [b.id], mode, rush: false };
    if (ui.button('gal:rush', 'BOSS RUSH', x + gap * 2 + bw, by, bw, 22, { style: 'red', tip: ['All twelve, shallow to deep. Your masks carry over (+1 between bosses).'] })) out = { ids: [...RUSH], mode, rush: true };
    if (ui.button('gal:back', 'BACK', x + gap * 3 + bw * 2, by, bw, 22, { style: 'wood', key: 'Escape', keyLabel: 'ESC' }) || close) out = 'close';
    // keys: arrows move the selection
    const inp = ui.input;
    if (inp && this.t > 0.15) {
      if (inp.keyHit('ArrowDown')) this.sel = Math.min(BOSSES.length - 1, this.sel + 2);
      if (inp.keyHit('ArrowUp')) this.sel = Math.max(0, this.sel - 2);
      if (inp.keyHit('ArrowRight')) this.sel = Math.min(BOSSES.length - 1, this.sel + 1);
      if (inp.keyHit('ArrowLeft')) this.sel = Math.max(0, this.sel - 1);
      if (inp.keyHit('Tab')) this.mode = (this.mode + 1) % 3;
    }
    if (this.mode === 2) ui.text('RADIANT: ONE HIT AND YOU SINK', x + W / 2, by - 11, { font: 'small', color: '#ff8a7a', shadow: '#06141a', align: 'center' });
    return out;
  }
}
