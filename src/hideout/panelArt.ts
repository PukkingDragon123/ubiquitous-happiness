// v8i P10 home panel art on the pixel kit (src/ui/px/kit.ts): every frame and interior piece is a 9-slice sprite
// at one texel per UI px from the one palette: driftwood mouldings with brass corner caps, sunk wells and slots,
// a chalk picture for the empty chest.
//
//   panelArt('chest', w, h)      the SEA CHEST / SEA POST: the moulding round sea-glass boards
//   panelArt('bench' | 'wardrobe' | 'trophy', w, h)   the moulding round night boards
//   PANEL_IN[kind]               the inner content rect insets [l, t, r, b]
//   wellArt / cellArt / drawerArt / cushionArt / plateArt / trayArt   the interiors
//   emptyChestArt                                                      a chalk picture
import { nine, spr, cached, PixBuf } from '../ui/px/kit';

export type PanelKind = 'chest' | 'bench' | 'wardrobe' | 'trophy' | 'post';
export const PANEL_IN: Record<PanelKind, [number, number, number, number]> = { chest: [12, 22, 12, 12], bench: [12, 22, 12, 12], wardrobe: [11, 22, 11, 11], trophy: [12, 22, 12, 12], post: [14, 24, 14, 14] };

/** a home panel's frame, w x h UI px */
export function panelArt(kind: PanelKind, w: number, h: number): HTMLCanvasElement {
  return nine(kind === 'chest' || kind === 'post' ? 'driftSea' : 'drift', Math.round(w), Math.round(h));
}
/** a recessed well (light text on it) */
export function wellArt(w: number, h: number, _tone: 'dark' | 'plank' = 'dark'): HTMLCanvasElement {
  return nine('well', Math.max(8, Math.round(w)), Math.max(8, Math.round(h)));
}
/** an item cubby; on: a brass rim; gem: a sea-glass pip in its corner */
export function cellArt(s: number, state: 'off' | 'hover' | 'on' = 'off', gem?: string): HTMLCanvasElement {
  s = Math.max(8, Math.round(s));
  if (!gem) return nine(state === 'on' ? 'slotOn' : 'slot', s, s);
  return cached(`cell|${s}|${state}|gem`, () => {
    const c = document.createElement('canvas'); c.width = c.height = s;
    const x = c.getContext('2d')!;
    x.drawImage(nine(state === 'on' ? 'slotOn' : 'slot', s, s), 0, 0);
    x.drawImage(spr('pipGold'), s - 7, 2);
    return c;
  });
}
/** a wardrobe drawer: a sunk bed with a brass knob on its lip */
export function drawerArt(w: number, h: number): HTMLCanvasElement {
  w = Math.round(w); h = Math.round(h);
  return cached(`drawer|${w}|${h}`, () => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d')!;
    x.drawImage(nine('well', w, h), 0, 0);
    x.drawImage(spr('knob'), Math.round(w / 2) - 3, h - 9);
    return c;
  });
}
/** a medal peg: a slot with a brass rivet hook (on: a brass rim) */
export function cushionArt(w: number, h: number, state: 'off' | 'hover' | 'on'): HTMLCanvasElement {
  w = Math.round(w); h = Math.round(h);
  return cached(`cushion|${w}|${h}|${state}`, () => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d')!;
    x.drawImage(nine(state === 'on' ? 'slotOn' : 'slot', w, h), 0, 0);
    x.drawImage(spr('rivet'), Math.round(w / 2) - 1, 2);
    return c;
  });
}
/** the trophy case's detail card: a rope-bound sea-glass card */
export function plateArt(w: number, h: number): HTMLCanvasElement { return nine('card', Math.round(w), Math.round(h)); }
/** the sea chest's fitted tray: a well with a grid of slots */
export function trayArt(cols: number, rows: number, s: number): HTMLCanvasElement {
  return cached(`trayA|${cols}|${rows}|${s}`, () => {
    const c = document.createElement('canvas'); c.width = cols * s + 4; c.height = rows * s + 4;
    const x = c.getContext('2d')!;
    x.drawImage(nine('well', c.width, c.height), 0, 0);
    const cell = nine('slot', s, s);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) x.drawImage(cell, 2 + i * s, 2 + j * s);
    return c;
  });
}

// ------------------------------------------------------------------ chalk pictures
/** a chalk line picture: `paint` traces a path, the stroke becomes hard pixels in cream chalk with a dark cut shadow */
function chalk(Wd: number, H: number, paint: (c: CanvasRenderingContext2D) => void, lw = 1): PixBuf {
  const cv = document.createElement('canvas'); cv.width = Wd; cv.height = H;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = lw; c.strokeStyle = '#fff';
  c.beginPath(); paint(c); c.stroke();
  const D = c.getImageData(0, 0, Wd, H).data, p = new PixBuf(Wd + 1, H + 1);
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < Wd && y < H && D[(y * Wd + x) * 4 + 3] > 110;
  for (let y = 0; y < H; y++) for (let x = 0; x < Wd; x++) if (on(x, y) && !on(x + 1, y + 1)) p.set(x + 1, y + 1, '0');
  for (let y = 0; y < H; y++) for (let x = 0; x < Wd; x++) if (on(x, y)) p.set(x, y, on(x, y - 1) ? 'e' : 'u');
  return p;
}

/** the empty sea chest: an open chest painted in chalk (~132 x 70) */
export function emptyChestArt(): HTMLCanvasElement {
  return cached('emptyChest', () => {
    const p = chalk(132, 70, (c) => {
      c.moveTo(40.5, 36.5); c.lineTo(92.5, 36.5); c.lineTo(92.5, 60.5); c.lineTo(40.5, 60.5); c.closePath();
      c.moveTo(40.5, 43.5); c.lineTo(92.5, 43.5);
      c.moveTo(40.5, 36.5); c.lineTo(46.5, 12.5); c.quadraticCurveTo(66.5, 6.5, 86.5, 12.5); c.lineTo(92.5, 36.5);
      c.moveTo(48.5, 16.5); c.quadraticCurveTo(66.5, 11.5, 84.5, 16.5);
      c.moveTo(50.5, 43.5); c.lineTo(50.5, 60.5); c.moveTo(82.5, 43.5); c.lineTo(82.5, 60.5);
      c.moveTo(62.5, 43.5); c.lineTo(70.5, 43.5); c.lineTo(70.5, 51.5); c.quadraticCurveTo(66.5, 54.5, 62.5, 51.5); c.closePath();
      c.moveTo(24.5, 62.5); c.lineTo(108.5, 62.5);
    }, 1);
    // the keyhole, and a few chalk dust flecks on the floor line
    p.set(66, 47, '0'); p.set(66, 48, '0');
    for (const [x, y] of [[30, 64], [44, 65], [97, 64], [104, 65], [58, 65]]) p.set(x, y, 'd');
    return p.done();
  });
}

