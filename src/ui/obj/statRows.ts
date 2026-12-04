// v6 STAT ROWS: what packed gear adds up to, as lux slots instead of plain text lines. Each row is a velvet well in
// a gold rim (an emerald / garnet gem keel on the left, a gold stud), a hand-authored pixel GLYPH
// for the stat (src/ui/obj/glyphs.ts), the VALUE in big Jersey numerals and the label beside it. Rows pop in one by
// one and flash when their value changes. Plus the POCKET METER: one stitched pocket per bag cell, filled ones in
// worn brass leather (coral when the bag is full), the newest one popping.
//
//   const h = statRows(ui, lines, x, y, w, maxH, t)     lines: { text: '+0.38 Speed', good }[]; returns the height used
//   pocketMeter(ui, used, total, x, y, w, t)            returns the height used
import type { PixelUI } from '../pixel/ui';
import { bigText } from './plates';
import { hpify } from '../../combat/types';
import { ramp } from './pixtex';
import { luxWell } from '../pixel/lux';
import { glyph, statGlyph } from './glyphs';

// ------------------------------------------------------------------ the lux strip behind a row
// v8f: a velvet well in a fine gold rim (src/ui/pixel/lux.ts) with a cut-gem keel down its left edge (emerald for a
// gain, garnet for a loss) and a gold stud at the right end; the icon sits in a little gold-bezelled porthole
const stripCache = new Map<string, HTMLCanvasElement>();
function strip(w: number, h: number, good: boolean): HTMLCanvasElement {
  const key = `${w}|${h}|${good}`;
  let c = stripCache.get(key);
  if (c) return c;
  const well = luxWell(w, h, 1, 'velvet', good ? 'teal' : 'oxblood');
  c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d')!;
  x.drawImage(well, 0, 0);
  const f = (px: number, py: number, ww: number, hh: number, col: string) => { x.fillStyle = col; x.fillRect(px, py, ww, hh); };
  const K = ramp(good ? '#2f9c58' : '#c8343e');
  // the gem keel: an ink-cut faceted bar, lit on its left, a sparkle at the top
  f(1, 2, 4, h - 4, '#140806'); f(2, 3, 2, h - 6, K[3]); f(2, 3, 1, h - 6, K[5]); f(3, Math.ceil(h / 2), 1, Math.floor(h / 2) - 3, K[1]);
  f(2, 3, 1, 1, '#ffffff');
  // a gold stud at the right end
  f(w - 5, Math.floor(h / 2) - 1, 3, 3, '#5a3608'); f(w - 5, Math.floor(h / 2) - 1, 2, 2, '#f3d98e'); f(w - 5, Math.floor(h / 2) - 1, 1, 1, '#fff6d6');
  stripCache.set(key, c);
  return c;
}
const seen = new Map<string, { v: string; t: number }>();
/** carved stat rows in one or two columns; returns the height used */
export function statRows(ui: PixelUI, lines: { text: string; good: boolean }[], x: number, y: number, w: number, maxH: number, t: number): number {
  const rowH = 19, gap = 3;
  const items = lines.map((l) => {
    const txt = hpify(l.text).replace(/\s+/g, ' ').trim();
    const m = txt.match(/^([+\-−]?[\d.]+%?)\s*(.*)$/);
    const value = m ? m[1] : txt, label = m ? m[2] : '';
    const ic = statGlyph(label || txt);
    return { value, label, good: l.good, ic };
  });
  const two = items.length > 3 && w >= 300;
  const cols = two ? 2 : 1, cw = Math.floor((w - (cols - 1) * 6) / cols);
  const perCol = Math.ceil(items.length / cols);
  let used = 0;
  items.forEach((it, i) => {
    const col = two ? Math.floor(i / perCol) : 0, row = two ? i % perCol : i;
    const rx = x + col * (cw + 6), ry = y + row * (rowH + gap);
    if (ry + rowH - y > maxH) return;
    used = Math.max(used, ry + rowH - y);
    // the row pops in, and flashes when its value changes
    const key = `${it.label}`;
    const prev = seen.get(key);
    if (!prev || prev.v !== it.value) seen.set(key, { v: it.value, t });
    const age = t - (seen.get(key)?.t ?? t);
    const pop = Math.min(1, Math.max(0, age * 6 - row * 0.15)), dy = Math.round((1 - pop) * 4);
    ui.img(strip(cw, rowH, it.good), rx, ry + dy, { alpha: 0.2 + 0.8 * pop });
    const flash = age < 0.4 ? 1 - age / 0.4 : 0;
    // the stat glyph (src/ui/obj/glyphs.ts), centred in a 14 x 14 box, bobbing a pixel while the row is fresh
    const g = glyph(it.ic);
    ui.img(g, rx + 6 + ((14 - g.width) >> 1), ry + dy + 2 + ((14 - g.height) >> 1) - (flash > 0.5 ? 1 : 0));
    const vc = it.good ? '#a8f07a' : '#ff9a84';
    const vw = bigText(ui, it.value, rx + 23, ry + dy + 5, { cap: 9, color: flash > 0.5 ? '#ffffff' : vc, color2: it.good ? '#6ac04a' : '#e0564a', outline: '#04100a', shadow: '#000000' });
    ui.text(it.label, rx + 27 + vw, ry + dy + 6, { font: 'body', color: '#d9c59b', shadow: '#04100a' });
  });
  return used;
}

let lastUsed = -1, popT = 0, popI = -1;
/** the pocket meter: one stitched pocket per cell of the bag; returns the height used */
export function pocketMeter(ui: PixelUI, used: number, total: number, x: number, y: number, w: number, t: number): number {
  total = Math.max(1, total);
  const step = Math.max(4, Math.min(8, Math.floor((w + 1) / total)));
  const perRow = Math.max(1, Math.floor((w + 1) / step)), rows = Math.ceil(total / perRow);
  const pw = step - 1, ph = 6;
  const full = used >= total;
  if (used > lastUsed && lastUsed >= 0) { popT = t; popI = used - 1; }
  lastUsed = used;
  const B = full ? ramp('#c8343e') : ramp('#d6a94f');
  for (let i = 0; i < total; i++) {
    const px = x + (i % perRow) * step, py = y + Math.floor(i / perRow) * (ph + 2);
    const on = i < used;
    const bump = on && i === popI && t - popT < 0.3 ? Math.round(Math.sin((t - popT) / 0.3 * Math.PI) * 2) : 0;
    const yy = py - bump;
    // ink rim, then a filled pocket (lit top, body, shaded bottom, a stitch) or an empty one (dark, stitched corners)
    ui.fill(px, yy, pw, ph, '#140806');
    if (on) {
      ui.fill(px + 1, yy + 1, pw - 2, ph - 2, B[3]); ui.fill(px + 1, yy + 1, pw - 2, 1, B[5]); ui.fill(px + 1, yy + ph - 2, pw - 2, 1, B[1]);
      if (pw >= 5) ui.fill(px + Math.floor(pw / 2), yy + 2, 1, 1, B[4]);
      if (bump) ui.fill(px + 1, yy + 1, pw - 2, ph - 2, '#ffffff', 0.5);
    } else {
      ui.fill(px + 1, yy + 1, pw - 2, ph - 2, '#0d2935'); ui.fill(px + 1, yy + ph - 2, pw - 2, 1, '#8f6019');
      ui.fill(px + 1, yy + 1, pw - 2, 1, '#061620');
    }
  }
  // a glint travelling along the filled pockets
  const gi = Math.floor((t * 18) % Math.max(8, used + 12));
  if (gi < used) ui.fill(x + (gi % perRow) * step + 1, y + Math.floor(gi / perRow) * (ph + 2) + 1, Math.max(1, pw - 3), 1, '#fff4c8', 0.9);
  return rows * (ph + 2) - 2;
}
