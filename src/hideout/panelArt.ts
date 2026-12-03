// v8e home panel art ("luxury"): every frame and interior piece is painted with the kit's luxury materials
// (src/ui/pixel/lux.ts) at the UI canvas's density and cached: polished lacquered rails, a fine gold double rule, cast
// gold corner pieces, and a lining per piece of furniture. No sea growth, no critters.
//
//   panelArt('chest', w, h)      the SEA CHEST: deep teal velvet lining
//   panelArt('bench', w, h)      the WORKBENCH: a stitched oxblood-brown leather mat
//   panelArt('wardrobe', w, h)   the WARDROBE: bottle-green velvet
//   panelArt('trophy', w, h)     the TROPHY CASE: midnight-navy velvet
//   panelArt('post', w, h)       the SEA POST: teal velvet
//   PANEL_IN[kind]               the inner content rect insets [l, t, r, b]
//   wellArt(w, h, tone)          a recessed velvet well (the kit's inset), or a leather one (light text either way)
//   rowArt / cellArt / drawerArt / cushionArt / plateArt / windowArt / trayArt   the interiors (see below)
//   emptyChestArt / emptyMailArt / pearlArt                                      small engraved pictures
import { skin } from '../ui/pixel/skins';
import { uiDensity } from '../ui/pixel/hd';
import { luxFrame, luxWell, luxCanvas, luxCached, luxPixel, goldLeaf, goldBevel, rrPath, mix, LUX, type VelvetTone } from '../ui/pixel/lux';

export type PanelKind = 'chest' | 'bench' | 'wardrobe' | 'trophy' | 'post';
export const PANEL_IN: Record<PanelKind, [number, number, number, number]> = { chest: [12, 22, 12, 12], bench: [12, 22, 12, 12], wardrobe: [11, 22, 11, 11], trophy: [12, 22, 12, 12], post: [14, 24, 14, 14] };

const LINING: Record<PanelKind, VelvetTone> = { chest: 'teal', bench: 'leather', wardrobe: 'green', trophy: 'navy', post: 'teal' };
const D = () => Math.max(1, Math.min(6, Math.round(uiDensity())));
type Ctx = CanvasRenderingContext2D;
const rr = (c: Ctx, x: number, y: number, w: number, h: number, r: number) => { c.beginPath(); rrPath(c, x, y, w, h, r); };

/** a home panel's frame, w x h UI px (see the header) */
export function panelArt(kind: PanelKind, w: number, h: number): HTMLCanvasElement {
  w = Math.round(w); h = Math.round(h);
  const d = D();
  return luxCached(`panel|${kind}|${w}|${h}|${d}`, () => luxFrame(w, h, d, { inset: 'velvet', tone: LINING[kind], pad: PANEL_IN[kind] }));
}

/** a recessed well: the kit's velvet inset ('dark'), or a dark leather one ('plank'); light text on either */
export function wellArt(w: number, h: number, tone: 'dark' | 'plank' = 'dark'): HTMLCanvasElement {
  w = Math.max(8, Math.round(w)); h = Math.max(8, Math.round(h));
  const d = D();
  if (tone === 'dark') return skin('inset', w, h, d);
  return luxCached(`wellL|${w}|${h}|${d}`, () => luxWell(w, h, d, 'velvet', 'leather'));
}

// ------------------------------------------------------------------ interiors
//   rowArt(w, h, state, seed, cubby)   a list row: a lacquered strip (light text on it) with a velvet icon cubby at its
//                                      left; hover: a warmer strip; sel: gold-rimmed with a lit edge
//   cellArt(s, state, gem?)            an item cubby: velvet in a fine gold rim; on: a full gold rim; gem: a cut gem
//   drawerArt(w, h)                    a wardrobe drawer: a green velvet bed in a lacquer tray with a gold-edged front
//   cushionArt(w, h, state)            a tufted navy velvet medal cushion with a gold hook; on: framed in gold
//   plateArt(w, h)                     a gold-bezelled navy velvet card (the trophy case's detail card)
//   windowArt(s)                       the item display window: a gold bezel round velvet lit from above, a plinth
//   trayArt(cols, rows, s)             the sea chest's fitted tray: lacquer dividers, velvet compartments

export type RowState = 'off' | 'hover' | 'sel';
/** a list row (see above); `cubby` = the icon cubby's size (0: none), placed 2 px in from the left / top */
export function rowArt(w: number, h: number, state: RowState, seed = 0, cubbyS = 0): HTMLCanvasElement {
  w = Math.max(16, Math.round(w)); h = Math.max(8, Math.round(h));
  const d = D();
  void seed;
  return luxCached(`row|${w}|${h}|${state}|${cubbyS}|${d}`, () => {
    const [cv, c] = luxCanvas(w, h, d);
    const R = 2;
    rr(c, 0, 0, w, h, R); c.fillStyle = '#0c0504'; c.fill();
    const [t0, b0] = state === 'sel' ? ['#5a2e1a', '#2e140c'] : state === 'hover' ? ['#432215', '#22100a'] : ['#2e1610', '#1a0b07'];
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, t0); g.addColorStop(0.5, mix(t0, b0, 0.6)); g.addColorStop(1, b0);
    rr(c, 0.6, 0.6, w - 1.2, h - 1.2, R - 0.3); c.fillStyle = g; c.fill();
    // a gloss on the upper half and a lit top line
    c.save(); rr(c, 0.6, 0.6, w - 1.2, h - 1.2, R - 0.3); c.clip();
    const gl = c.createLinearGradient(0, 0, 0, h * 0.5); gl.addColorStop(0, `rgba(255,236,210,${state === 'off' ? 0.07 : 0.12})`); gl.addColorStop(1, 'rgba(255,236,210,0)');
    c.fillStyle = gl; c.fillRect(0, 0, w, h * 0.5);
    c.restore();
    rr(c, 0.9, 0.9, w - 1.8, h - 1.8, R - 0.4);
    c.strokeStyle = state === 'sel' ? goldLeaf(c, 0, 0, w, h * 4) : state === 'hover' ? 'rgba(214,170,90,0.55)' : 'rgba(150,104,48,0.32)';
    c.lineWidth = state === 'sel' ? 0.9 : Math.max(1 / d, 0.45); c.stroke();
    if (cubbyS > 0) {
      const cub = luxWell(cubbyS, cubbyS, d, 'slot', 'teal', state === 'sel' ? 'on' : state === 'hover' ? 'hover' : 'off');
      c.drawImage(cub, 2, 2, cubbyS, cubbyS);
    }
    return luxPixel(cv);
  });
}

/** an item cubby, s px square; hover warms it, on rims it in gold; gem: a rarity gem in its lower-right corner */
export function cellArt(s: number, state: 'off' | 'hover' | 'on' = 'off', gem?: string): HTMLCanvasElement {
  s = Math.max(8, Math.round(s));
  const d = D();
  return luxCached(`cell|${s}|${state}|${gem ?? ''}|${d}`, () => {
    const [cv, c] = luxCanvas(s, s, d);
    c.drawImage(luxWell(s, s, d, 'slot', 'teal', state), 0, 0, s, s);
    if (gem) {
      const gx = s - 4.2, gy = s - 4.2, r = 1.9;
      c.beginPath(); c.moveTo(gx - r, gy); c.lineTo(gx, gy - r); c.lineTo(gx + r, gy); c.lineTo(gx, gy + r); c.closePath();
      const g = c.createLinearGradient(gx - r, gy - r, gx + r, gy + r); g.addColorStop(0, mix(gem, '#ffffff', 0.55)); g.addColorStop(0.5, gem); g.addColorStop(1, mix(gem, '#000000', 0.5));
      c.fillStyle = g; c.fill(); c.strokeStyle = 'rgba(30,16,4,0.9)'; c.lineWidth = 1 / d; c.stroke();
    }
    return luxPixel(cv);
  });
}

/** a wardrobe drawer, w x h: a green velvet bed in a lacquer tray, a gold-edged front lip */
export function drawerArt(w: number, h: number): HTMLCanvasElement {
  w = Math.max(20, Math.round(w)); h = Math.max(12, Math.round(h));
  const d = D();
  return luxCached(`drawer|${w}|${h}|${d}`, () => {
    const [cv, c] = luxCanvas(w, h, d);
    c.drawImage(luxWell(w, h - 3, d, 'velvet', 'green'), 0, 0, w, h - 3);
    // the drawer front: a lacquer lip along the bottom with a gold edge and a small gold pull
    const fy = h - 4;
    const g = c.createLinearGradient(0, fy, 0, h); g.addColorStop(0, LUX.lacq[6]); g.addColorStop(0.4, LUX.lacq[4]); g.addColorStop(1, LUX.lacq[1]);
    rr(c, 0, fy, w, 4, 1.2); c.fillStyle = g; c.fill();
    c.fillStyle = goldLeaf(c, 0, 0, w, h * 3); c.fillRect(1, fy, w - 2, 0.7);
    const px = w / 2;
    c.fillStyle = goldBevel(c, fy + 0.8, fy + 3.2); rr(c, px - 5, fy + 0.9, 10, 2.2, 1); c.fill();
    return luxPixel(cv);
  });
}

/** a tufted velvet medal cushion with a gold hook at its top; hover: lit; on: framed in gold */
export function cushionArt(w: number, h: number, state: 'off' | 'hover' | 'on'): HTMLCanvasElement {
  w = Math.max(12, Math.round(w)); h = Math.max(12, Math.round(h));
  const d = D();
  return luxCached(`cush|${w}|${h}|${state}|${d}`, () => {
    const [cv, c] = luxCanvas(w, h, d);
    const R = 2.5;
    rr(c, 0, 0, w, h, R); c.fillStyle = '#05070f'; c.fill();
    const V = LUX.velvet.navy, lit = state === 'off' ? 0 : 0.1;
    const g = c.createRadialGradient(w * 0.45, h * 0.4, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.7);
    g.addColorStop(0, mix(V[0], '#ffffff', lit)); g.addColorStop(0.6, V[1]); g.addColorStop(1, V[2]);
    rr(c, 0.7, 0.7, w - 1.4, h - 1.4, R - 0.4); c.fillStyle = g; c.fill();
    // the tufting: a soft diamond quilt with a button at each crossing
    c.save(); rr(c, 0.7, 0.7, w - 1.4, h - 1.4, R - 0.4); c.clip();
    const P = Math.max(8, Math.min(12, w / 3));
    c.strokeStyle = 'rgba(0,0,0,0.28)'; c.lineWidth = 0.6;
    for (let k = -h; k < w + h; k += P) { c.beginPath(); c.moveTo(k, 0); c.lineTo(k + h, h); c.stroke(); c.beginPath(); c.moveTo(k + h, 0); c.lineTo(k, h); c.stroke(); }
    c.strokeStyle = 'rgba(160,180,255,0.06)'; c.lineWidth = 0.5;
    for (let k = -h; k < w + h; k += P) { c.beginPath(); c.moveTo(k + 0.7, 0); c.lineTo(k + h + 0.7, h); c.stroke(); }
    c.fillStyle = 'rgba(214,180,110,0.55)';
    for (let k = -h; k < w + h; k += P) for (let j = 0; j < h; j += P) { const x = k + j + P / 2, y = j + P / 2; if (x > 2 && x < w - 2 && y > 2 && y < h - 2) { c.beginPath(); c.arc(x, y, 0.55, 0, Math.PI * 2); c.fill(); } }
    c.restore();
    // the frame: a fine gold hairline, a full gold bezel when earned
    rr(c, 0.5, 0.5, w - 1, h - 1, R);
    c.strokeStyle = state === 'on' ? goldLeaf(c, 0, 0, w * 2, h * 2) : state === 'hover' ? 'rgba(214,170,90,0.75)' : 'rgba(140,110,60,0.45)';
    c.lineWidth = state === 'on' ? 1.1 : Math.max(1 / d, 0.5); c.stroke();
    // the gold hook
    const cx = w / 2;
    c.beginPath(); c.arc(cx, 2.6, 1.3, Math.PI, 0); c.lineTo(cx + 1.3, 4); c.strokeStyle = goldBevel(c, 1, 4.5); c.lineWidth = 0.8; c.stroke();
    return luxPixel(cv);
  });
}

/** a gold-bezelled navy velvet card (the trophy case's detail card) */
export function plateArt(w: number, h: number): HTMLCanvasElement {
  w = Math.max(16, Math.round(w)); h = Math.max(16, Math.round(h));
  const d = D();
  return luxCached(`plate|${w}|${h}|${d}`, () => {
    const [cv, c] = luxCanvas(w, h, d);
    rr(c, 0, 0, w, h, 3); c.fillStyle = '#1a0e04'; c.fill();
    rr(c, 0.6, 0.6, w - 1.2, h - 1.2, 2.6); c.fillStyle = goldLeaf(c, 0, 0, w, h); c.fill();
    rr(c, 0.6, 0.6, w - 1.2, h - 1.2, 2.6); c.strokeStyle = 'rgba(255,248,214,0.4)'; c.lineWidth = Math.max(1 / d, 0.4); c.stroke();
    c.drawImage(luxWell(w - 5, h - 5, d, 'velvet', 'navy'), 2.5, 2.5, w - 5, h - 5);
    return luxPixel(cv);
  });
}

/** the item display window, s px square (drawn 1 px outside the content box): see above */
export function windowArt(s: number): HTMLCanvasElement {
  s = Math.max(16, Math.round(s));
  const d = D();
  return luxCached(`win|${s}|${d}`, () => {
    const [cv, c] = luxCanvas(s, s, d);
    const B = 3.2;
    rr(c, 0, 0, s, s, 2.5); c.fillStyle = '#1a0e04'; c.fill();
    rr(c, 0.6, 0.6, s - 1.2, s - 1.2, 2.2); c.fillStyle = goldLeaf(c, 0, 0, s * 1.5, s * 1.5); c.fill();
    // the bezel's engraved line and its bevel
    rr(c, 1.7, 1.7, s - 3.4, s - 3.4, 1.6); c.strokeStyle = 'rgba(80,46,8,0.6)'; c.lineWidth = Math.max(1 / d, 0.35); c.stroke();
    // the back: velvet, lit from above (a soft spot), a plinth to stand the model on
    const ix = B, iw = s - 2 * B;
    c.save(); c.beginPath(); c.rect(ix, ix, iw, iw); c.clip();
    const g = c.createRadialGradient(s / 2, ix + iw * 0.3, 0, s / 2, ix + iw * 0.5, iw * 0.8);
    g.addColorStop(0, '#24566a'); g.addColorStop(0.5, '#0f2a36'); g.addColorStop(1, '#050f16');
    c.fillStyle = g; c.fillRect(ix, ix, iw, iw);
    const py = ix + iw * 0.82, pr = iw * 0.32;
    const pg = c.createLinearGradient(0, py - 2, 0, py + 3);
    pg.addColorStop(0, '#3a2418'); pg.addColorStop(1, '#140a06');
    c.beginPath(); c.ellipse(s / 2, py + 1.5, pr, Math.max(1.4, iw * 0.06), 0, 0, Math.PI * 2); c.fillStyle = pg; c.fill();
    c.beginPath(); c.ellipse(s / 2, py, pr, Math.max(1.4, iw * 0.06), 0, 0, Math.PI * 2); c.fillStyle = '#4a3020'; c.fill();
    c.strokeStyle = goldLeaf(c, s / 2 - pr, 0, s / 2 + pr, 4); c.lineWidth = 0.5; c.stroke();
    // the inner shadow under the bezel
    const sh = c.createLinearGradient(0, ix, 0, ix + 4); sh.addColorStop(0, 'rgba(0,0,0,0.6)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = sh; c.fillRect(ix, ix, iw, 4);
    c.restore();
    c.strokeStyle = '#120804'; c.lineWidth = 1 / d; c.strokeRect(ix, ix, iw, iw);
    return luxPixel(cv);
  });
}

/** the sea chest's fitted tray: cols x rows compartments of s px, lacquer dividers with a gold hairline, velvet floors */
export function trayArt(cols: number, rows: number, s: number): HTMLCanvasElement {
  const d = D();
  return luxCached(`tray|${cols}|${rows}|${s}|${d}`, () => {
    const W = cols * s + 4, H = rows * s + 4, [cv, c] = luxCanvas(W, H, d);
    // the lacquer body
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, LUX.lacq[4]); g.addColorStop(1, LUX.lacq[2]);
    rr(c, 0, 0, W, H, 2); c.fillStyle = g; c.fill();
    // the compartments: velvet floors sunk under the dividers
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = 2 + i * s + 1, y = 2 + j * s + 1, q = s - 2;
      const vg = c.createRadialGradient(x + q * 0.45, y + q * 0.4, 0, x + q / 2, y + q / 2, q * 0.75);
      vg.addColorStop(0, '#163c48'); vg.addColorStop(0.6, '#0c2531'); vg.addColorStop(1, '#06141b');
      c.fillStyle = vg; c.fillRect(x, y, q, q);
      const sh = c.createLinearGradient(0, y, 0, y + 3); sh.addColorStop(0, 'rgba(0,0,0,0.55)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = sh; c.fillRect(x, y, q, 3);
      const sl = c.createLinearGradient(x, 0, x + 2, 0); sl.addColorStop(0, 'rgba(0,0,0,0.4)'); sl.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = sl; c.fillRect(x, y, 2, q);
      c.strokeStyle = 'rgba(200,160,80,0.28)'; c.lineWidth = 1 / d; c.strokeRect(x + 0.5 / d, y + 0.5 / d, q - 1 / d, q - 1 / d);
    }
    // the divider tops: a lit edge and a gold inlay hairline down the middle of each
    c.fillStyle = 'rgba(255,220,180,0.12)';
    for (let i = 0; i <= cols; i++) c.fillRect(2 + i * s - 1, 1, 0.6, H - 2);
    for (let j = 0; j <= rows; j++) c.fillRect(1, 2 + j * s - 1, W - 2, 0.6);
    rr(c, 0.5, 0.5, W - 1, H - 1, 2); c.strokeStyle = goldLeaf(c, 0, 0, W, H); c.lineWidth = 1; c.stroke();
    rr(c, 0.5 / d, 0.5 / d, W - 1 / d, H - 1 / d, 2); c.strokeStyle = LUX.ink; c.lineWidth = 1 / d; c.stroke();
    return luxPixel(cv);
  });
}

// ------------------------------------------------------------------ small engraved pictures
/** a gold line engraving: strokes in `paint` traced twice (a dark cut shadow, then gold leaf) */
function engrave(c: Ctx, d: number, W: number, H: number, paint: () => void, lw = 1) {
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  c.translate(0.35, 0.5); paint(); c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = lw; c.stroke();
  c.restore();
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  paint(); c.strokeStyle = goldLeaf(c, 0, 0, W, H * 1.5); c.lineWidth = lw; c.stroke();
  c.restore();
  void d;
}

/** the empty sea chest: an open chest drawn as a fine gold engraving (~132 x 70) */
export function emptyChestArt(): HTMLCanvasElement {
  const d = D();
  return luxCached(`emptyChest|${d}`, () => {
    const W = 132, H = 70, [cv, c] = luxCanvas(W, H, d);
    // a soft pool of light under it
    const g = c.createRadialGradient(W / 2, 60, 0, W / 2, 60, 52); g.addColorStop(0, 'rgba(255,214,140,0.16)'); g.addColorStop(1, 'rgba(255,214,140,0)');
    c.fillStyle = g; c.fillRect(0, 30, W, 40);
    engrave(c, d, W, H, () => {
      c.beginPath();
      // the body
      c.moveTo(40, 36); c.lineTo(92, 36); c.lineTo(92, 60); c.lineTo(40, 60); c.closePath();
      c.moveTo(40, 43); c.lineTo(92, 43);
      // the open lid tipped back
      c.moveTo(40, 36); c.lineTo(46, 12); c.quadraticCurveTo(66, 6, 86, 12); c.lineTo(92, 36);
      c.moveTo(48, 16); c.quadraticCurveTo(66, 11, 84, 16);
      // the straps
      c.moveTo(50, 43); c.lineTo(50, 60); c.moveTo(82, 43); c.lineTo(82, 60);
      // the lock plate
      c.moveTo(62, 43); c.lineTo(70, 43); c.lineTo(70, 51); c.quadraticCurveTo(66, 54, 62, 51); c.closePath();
      // the floor line
      c.moveTo(24, 61.5); c.lineTo(108, 61.5);
    }, 1);
    c.beginPath(); c.arc(66, 47, 0.9, 0, Math.PI * 2); c.fillStyle = '#2a1604'; c.fill();
    return luxPixel(cv);
  });
}

/** a pearl (the home's currency), s px (5..11): a lustrous cream bead, lit top-left, a lilac shadow side, a glint */
export function pearlArt(s = 7): HTMLCanvasElement {
  s = Math.max(5, Math.min(11, Math.round(s)));
  const d = D();
  return luxCached(`pearl|${s}|${d}`, () => {
    const [cv, c] = luxCanvas(s + 1, s + 1, d);
    const r = s / 2, cx = s / 2, cy = s / 2;
    c.beginPath(); c.arc(cx + 0.5, cy + 0.6, r * 0.95, 0, Math.PI * 2); c.fillStyle = 'rgba(0,0,0,0.35)'; c.fill();
    const g = c.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.05, cx, cy, r);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, '#f6eee4'); g.addColorStop(0.75, '#c8b4c8'); g.addColorStop(1, '#6e5878');
    c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fillStyle = g; c.fill();
    return luxPixel(cv);
  });
}

/** the mail panel's empty state: a sealed letter drawn as a fine gold engraving (80 x 64) */
export function emptyMailArt(): HTMLCanvasElement {
  const d = D();
  return luxCached(`emptyMail|${d}`, () => {
    const W = 80, H = 64, [cv, c] = luxCanvas(W, H, d);
    const g = c.createRadialGradient(W / 2, 40, 0, W / 2, 40, 36); g.addColorStop(0, 'rgba(255,214,140,0.14)'); g.addColorStop(1, 'rgba(255,214,140,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    engrave(c, d, W, H, () => {
      c.beginPath();
      c.moveTo(16, 18); c.lineTo(64, 18); c.lineTo(64, 50); c.lineTo(16, 50); c.closePath();
      c.moveTo(16, 18); c.lineTo(40, 36); c.lineTo(64, 18);
      c.moveTo(16, 50); c.lineTo(33, 31); c.moveTo(64, 50); c.lineTo(47, 31);
    }, 1);
    // the wax seal
    const sg = c.createRadialGradient(39, 35, 0.5, 40, 36, 5); sg.addColorStop(0, '#d0444a'); sg.addColorStop(1, '#5a1016');
    c.beginPath(); c.arc(40, 36, 4.2, 0, Math.PI * 2); c.fillStyle = sg; c.fill();
    c.beginPath(); c.arc(40, 36, 2.4, 0, Math.PI * 2); c.strokeStyle = 'rgba(255,200,180,0.35)'; c.lineWidth = 0.4; c.stroke();
    return luxPixel(cv);
  });
}
