// v8g W10 home panel art, WOOD: every frame and interior piece is hand-painted pixel art at one texel per UI px from
// the wood kit (src/ui/pixel/wood.ts), cached. Oak beams with grain and knots, iron straps, a lining per piece of
// furniture, cubbies sunk into the boards, painted chalk pictures for the empty states.
//
//   panelArt('chest', w, h)      the SEA CHEST: sea-stained boards behind oak beams, iron straps
//   panelArt('bench', w, h)      the WORKBENCH: walnut boards, nailed beams
//   panelArt('wardrobe', w, h)   the WARDROBE: walnut boards, lashed with rope at the top corners
//   panelArt('trophy', w, h)     the TROPHY CASE: walnut boards, brass-riveted straps
//   panelArt('post', w, h)       the SEA POST: sea-stained boards, rope lashings
//   PANEL_IN[kind]               the inner content rect insets [l, t, r, b]
//   wellArt(w, h, tone)          a recessed walnut well ('dark'), or a sea-stained one ('plank'); light text either way
//   rowArt / cellArt / drawerArt / cushionArt / plateArt / windowArt / trayArt   the interiors (see below)
//   emptyChestArt / emptyMailArt / pearlArt                                      small painted pictures
import { skin } from '../ui/pixel/skins';
import { woodCached, woodFrame, woodWell, toPix, cubbyTray, Pix, W, tone, hx, outline, plank, darkBoards, nail, type Ramp, type C, type Inset } from '../ui/pixel/wood';

export type PanelKind = 'chest' | 'bench' | 'wardrobe' | 'trophy' | 'post';
export const PANEL_IN: Record<PanelKind, [number, number, number, number]> = { chest: [12, 22, 12, 12], bench: [12, 22, 12, 12], wardrobe: [11, 22, 11, 11], trophy: [12, 22, 12, 12], post: [14, 24, 14, 14] };

const LINING: Record<PanelKind, Inset> = { chest: 'sea', bench: 'walnut', wardrobe: 'walnut', trophy: 'walnut', post: 'sea' };
const BEAMS: Record<PanelKind, [number, number, number, number]> = { chest: [9, 11, 9, 9], bench: [9, 11, 9, 9], wardrobe: [8, 11, 8, 8], trophy: [9, 11, 9, 9], post: [10, 12, 10, 10] };
const SEED: Record<PanelKind, number> = { chest: 11, bench: 23, wardrobe: 37, trophy: 41, post: 53 };

/** a home panel's frame, w x h UI px (see the header) */
export function panelArt(kind: PanelKind, w: number, h: number): HTMLCanvasElement {
  w = Math.round(w); h = Math.round(h);
  return woodCached(`hpanel|${kind}|${w}|${h}`, () => woodFrame(w, h, { inset: LINING[kind], pad: BEAMS[kind], seed: SEED[kind], lash: kind === 'post' || kind === 'wardrobe', nails: true }));
}

/** a recessed well: walnut boards ('dark'), or sea-stained boards ('plank'); light text on either */
export function wellArt(w: number, h: number, tone_: 'dark' | 'plank' = 'dark'): HTMLCanvasElement {
  w = Math.max(8, Math.round(w)); h = Math.max(8, Math.round(h));
  if (tone_ === 'dark') return skin('inset', w, h);
  return woodCached(`wellS|${w}|${h}`, () => woodWell(w, h, 'sea'));
}

// ------------------------------------------------------------------ interiors
//   rowArt(w, h, state, seed, cubby)   a list row: a walnut plank strip (light text on it) with a cubby cut into its
//                                      left end; hover: a warmer oak strip; sel: lit oak with a painted ochre rim
//   cellArt(s, state, gem?)            an item cubby sunk into the boards; on: a painted ochre rim; gem: a cut gem
//   drawerArt(w, h)                    a wardrobe drawer: a walnut bed with an oak front and a brass pull
//   cushionArt(w, h, state)            a medal peg-board: an oak rim, a walnut face, a brass hook; on: painted ochre
//   plateArt(w, h)                     the trophy case's detail card: a nailed oak rim round walnut
//   windowArt(s)                       the item display window: an oak bezel round sea-stained boards, a plinth
//   trayArt(cols, rows, s)             the sea chest's fitted tray: oak dividers, sunk cubbies

export type RowState = 'off' | 'hover' | 'sel';
/** a list row (see above); `cubby` = the icon cubby's size (0: none), placed 2 px in from the left / top */
export function rowArt(w: number, h: number, state: RowState, seed = 0, cubbyS = 0): HTMLCanvasElement {
  w = Math.max(16, Math.round(w)); h = Math.max(8, Math.round(h));
  const sd = seed % 7;
  return woodCached(`row|${w}|${h}|${state}|${cubbyS}|${sd}`, () => {
    const p = new Pix(w, h);
    const R = state === 'off' ? W.walnut : W.oak, base = state === 'off' ? 5 : state === 'hover' ? 3 : 4;
    plank(p, 1, 1, w - 2, h - 2, { ramp: R, base, seed: 101 + sd * 17, knots: 0.6, grain: 1 });
    outline(p);
    for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) p.clear(x, y);
    if (state === 'sel') {
      for (let i = 2; i < w - 2; i++) { p.set(i, 1, tone(W.ochre, 7)); p.set(i, h - 2, tone(W.ochre, 4)); }
      for (let j = 1; j < h - 1; j++) { p.set(1, j, tone(W.ochre, 6)); p.set(w - 2, j, tone(W.ochre, 4)); }
      // a chip in the paint at the top right
      p.set(w - 5, 1, tone(W.oak, 8)); p.set(w - 6, 1, tone(W.oak, 7));
    }
    if (cubbyS > 0) {
      const s = Math.min(cubbyS, h - 4), cell = woodWellPix(s, s, state === 'sel' ? 'on' : state === 'hover' ? 'hover' : 'off');
      p.blit(cell, 2, Math.round((h - s) / 2));
    }
    return p.done();
  });
}

const woodWellPix = (w: number, h: number, state: 'off' | 'hover' | 'on'): Pix => toPix(woodWell(w, h, 'slot', state));

/** an item cubby, s px square: see above */
export function cellArt(s: number, state: 'off' | 'hover' | 'on' = 'off', gem?: string): HTMLCanvasElement {
  s = Math.max(6, Math.round(s));
  return woodCached(`cell|${s}|${state}|${gem ?? ''}`, () => {
    const p = woodWellPix(s, s, state);
    if (gem) {
      // a small cut gem set into the top-right corner of the cubby
      const g = hx(gem), lit: C = [Math.min(255, g[0] + 90), Math.min(255, g[1] + 90), Math.min(255, g[2] + 90)], dk: C = [g[0] >> 1, g[1] >> 1, (g[2] * 0.6) | 0];
      const gx = s - 7, gy = 2;
      const G = ['.a.', 'abc', '.c.'];
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const k = G[j][i]; if (k !== '.') p.set(gx + i + 1, gy + j + 1, k === 'a' ? lit : k === 'b' ? g : dk); }
      p.set(gx + 4, gy + 3, W.ink); p.set(gx + 3, gy + 4, W.ink);
    }
    return p.done();
  });
}

/** a wardrobe drawer: see above */
export function drawerArt(w: number, h: number): HTMLCanvasElement {
  w = Math.max(16, Math.round(w)); h = Math.max(10, Math.round(h));
  return woodCached(`drawer|${w}|${h}`, () => {
    const p = new Pix(w, h);
    // the bed: walnut boards sunk in the drawer
    darkBoards(p, 1, 1, w - 2, h - 5, { ramp: W.walnut, seed: w + h, boardH: 40, shade: 2, base: 3 });
    // the sides
    for (let j = 0; j < h - 4; j++) { p.set(0, j, W.ink); p.set(w - 1, j, W.ink); p.set(1, j, tone(W.oak, 5)); p.set(w - 2, j, tone(W.oak, 3)); }
    for (let i = 0; i < w; i++) p.set(i, 0, W.ink);
    // the oak front, a lit top edge, a brass pull in the middle
    plank(p, 0, h - 5, w, 5, { ramp: W.oak, base: 5, seed: w * 3, knots: 0.8 });
    outline(p);
    const cx = Math.floor(w / 2);
    for (let i = -4; i <= 4; i++) { p.set(cx + i, h - 4, tone(W.brass, Math.abs(i) === 4 ? 2 : 5)); p.set(cx + i, h - 3, tone(W.brass, Math.abs(i) === 4 ? 1 : 3)); }
    p.set(cx - 2, h - 4, tone(W.brass, 6)); p.set(cx - 1, h - 4, tone(W.brass, 6));
    for (let i = -4; i <= 4; i++) p.set(cx + i, h - 2, tone(W.oak, 2));
    return p.done();
  });
}

/** a medal peg-board: see above */
export function cushionArt(w: number, h: number, state: 'off' | 'hover' | 'on'): HTMLCanvasElement {
  w = Math.max(12, Math.round(w)); h = Math.max(12, Math.round(h));
  return woodCached(`cush|${w}|${h}|${state}`, () => {
    const p = new Pix(w, h);
    // the oak rim (lit top-left) round a walnut face
    plank(p, 0, 0, w, h, { ramp: W.oak, base: state === 'off' ? 4 : 5, seed: 7, knots: 0, bevel: false });
    darkBoards(p, 2, 2, w - 4, h - 4, { ramp: W.walnut, seed: w * 5 + h, boardH: 200, shade: 2, base: state === 'off' ? 3 : 4 });
    for (let i = 0; i < w; i++) { p.set(i, 0, tone(W.oak, 7)); p.set(i, h - 1, tone(W.oak, 2)); }
    for (let j = 0; j < h; j++) { p.set(0, j, tone(W.oak, 6)); p.set(w - 1, j, tone(W.oak, 2)); }
    if (state === 'on') {
      for (let i = 1; i < w - 1; i++) { p.set(i, 1, tone(W.ochre, 7)); p.set(i, h - 2, tone(W.ochre, 4)); }
      for (let j = 1; j < h - 1; j++) { p.set(1, j, tone(W.ochre, 6)); p.set(w - 2, j, tone(W.ochre, 4)); }
    }
    outline(p);
    for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) p.clear(x, y);
    // the brass hook at the top centre
    const cx = Math.floor(w / 2);
    p.set(cx - 1, 3, tone(W.brass, 5)); p.set(cx, 3, tone(W.brass, 6)); p.set(cx + 1, 3, tone(W.brass, 4));
    p.set(cx + 1, 4, tone(W.brass, 3)); p.set(cx + 1, 5, tone(W.brass, 3)); p.set(cx, 5, tone(W.brass, 2));
    p.set(cx - 1, 4, tone(W.walnut, 0)); p.set(cx + 2, 4, tone(W.walnut, 0)); p.set(cx + 2, 6, tone(W.walnut, 0));
    return p.done();
  });
}

/** the trophy case's detail card: see above */
export function plateArt(w: number, h: number): HTMLCanvasElement {
  w = Math.max(16, Math.round(w)); h = Math.max(16, Math.round(h));
  return woodCached(`plate|${w}|${h}`, () => woodFrame(w, h, { inset: 'walnut', pad: [4, 4, 4, 4], straps: false, nails: w >= 90, seed: 77 }));
}

/** the item display window, s px square (drawn 1 px outside the content box): see above */
export function windowArt(s: number): HTMLCanvasElement {
  s = Math.max(16, Math.round(s));
  return woodCached(`win|${s}`, () => {
    const p = new Pix(s, s);
    const B = 3;
    // the oak bezel
    plank(p, 0, 0, s, s, { ramp: W.oak, base: 5, seed: s * 3, knots: 0, bevel: false });
    for (let i = 0; i < s; i++) { p.set(i, 0, tone(W.oak, 8)); p.set(i, 1, tone(W.oak, 7)); p.set(i, s - 1, tone(W.oak, 2)); p.set(i, s - 2, tone(W.oak, 3)); }
    for (let j = 1; j < s - 1; j++) { p.set(0, j, tone(W.oak, 7)); p.set(s - 1, j, tone(W.oak, 3)); }
    // the back: sea-stained boards with a soft pool of painted light (stepped bands) from above
    const iw = s - 2 * B, cx = s / 2;
    darkBoards(p, B, B, iw, iw, { ramp: W.sea, seed: s, boardH: Math.max(10, Math.round(iw / 3)), shade: 3, base: 3 });
    for (let j = 0; j < iw; j++) for (let i = 0; i < iw; i++) {
      const dx = (B + i - cx) / (iw * 0.45), dy = (j - iw * 0.32) / (iw * 0.5), d = dx * dx + dy * dy;
      if (d < 0.35 && j > 2) { const c = p.get(B + i, B + j); p.set(B + i, B + j, [Math.min(255, c[0] + 16), Math.min(255, c[1] + 22), Math.min(255, c[2] + 20)]); }
      if (d < 0.12 && j > 2) { const c = p.get(B + i, B + j); p.set(B + i, B + j, [Math.min(255, c[0] + 12), Math.min(255, c[1] + 16), Math.min(255, c[2] + 14)]); }
    }
    // the plinth: an oak disc to stand the thing on
    const py = B + Math.round(iw * 0.8), pr = Math.round(iw * 0.32), ph = Math.max(2, Math.round(iw * 0.07));
    for (let j = -ph; j <= ph + 2; j++) for (let i = -pr; i <= pr; i++) {
      const e = (i * i) / (pr * pr) + ((j > ph ? ph : j) * (j > ph ? ph : j)) / (ph * ph);
      if (e > 1) continue;
      const top = j <= 0 && (i * i) / (pr * pr) + (j * j) / (ph * ph) <= 1;
      p.set(Math.round(cx + i - 0.5), py + j, top ? tone(W.oak, j < -ph + 1 ? 7 : 6) : tone(W.oak, j > ph ? 2 : 3));
    }
    // the bezel's cut edge and the inner shadow
    for (let i = B - 1; i < s - B + 1; i++) { p.set(i, B - 1, W.ink); p.set(i, s - B, tone(W.oak, 6)); }
    for (let j = B - 1; j < s - B + 1; j++) { p.set(B - 1, j, W.ink); p.set(s - B, j, tone(W.oak, 5)); }
    outline(p);
    for (const [x, y] of [[0, 0], [s - 1, 0], [0, s - 1], [s - 1, s - 1]]) p.set(x, y, W.ink);
    if (s >= 40) for (const [x, y] of [[1, 1], [s - 3, 1], [1, s - 3], [s - 3, s - 3]]) nail(p, x, y, W.brass);
    return p.done();
  });
}

/** the sea chest's fitted tray: cols x rows cubbies of s px, oak dividers, a lit rim */
export function trayArt(cols: number, rows: number, s: number): HTMLCanvasElement { return cubbyTray(cols, rows, s); }

// ------------------------------------------------------------------ small painted pictures
/**
 * a chalk-on-wood line picture: `paint` traces a path on a scratch canvas, the stroke becomes hard pixels in cream
 * chalk, lit on its upper edge, with a dark cut shadow one pixel down-right
 */
function chalk(Wd: number, H: number, paint: (c: CanvasRenderingContext2D) => void, lw = 1, ink: Ramp = W.parch): Pix {
  const cv = document.createElement('canvas'); cv.width = Wd; cv.height = H;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = lw; c.strokeStyle = '#fff';
  c.beginPath(); paint(c); c.stroke();
  const D = c.getImageData(0, 0, Wd, H).data, p = new Pix(Wd + 1, H + 1);
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < Wd && y < H && D[(y * Wd + x) * 4 + 3] > 110;
  for (let y = 0; y < H; y++) for (let x = 0; x < Wd; x++) if (on(x, y) && !on(x + 1, y + 1)) p.set(x + 1, y + 1, W.walnut[0], 200);
  for (let y = 0; y < H; y++) for (let x = 0; x < Wd; x++) if (on(x, y)) p.set(x, y, tone(ink, on(x, y - 1) ? 5 : 7));
  return p;
}

/** the empty sea chest: an open chest painted in chalk (~132 x 70) */
export function emptyChestArt(): HTMLCanvasElement {
  return woodCached('emptyChest', () => {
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
    p.set(66, 47, W.walnut[0]); p.set(66, 48, W.walnut[0]);
    for (const [x, y] of [[30, 64], [44, 65], [97, 64], [104, 65], [58, 65]]) p.set(x, y, tone(W.parch, 4));
    return p.done();
  });
}

/** a pearl (the home's currency), s px (5..11): a lustrous cream bead lit top-left, a lilac shadow side, a glint */
export function pearlArt(s = 7): HTMLCanvasElement {
  s = Math.max(5, Math.min(11, Math.round(s)));
  return woodCached(`pearl|${s}`, () => {
    const p = new Pix(s + 1, s + 1), r = s / 2, c0 = (s - 1) / 2;
    const P: C[] = [hx('#4a3550'), hx('#7a6684'), hx('#b4a2b8'), hx('#dcd0d6'), hx('#f6eee6'), hx('#ffffff')];
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const dx = x - c0, dy = y - c0, d = Math.hypot(dx, dy);
      if (d > r - 0.15) continue;
      const lk = (-dx - dy) / (r * 1.4);
      let t = 3 + Math.round(lk * 1.6);
      if (d > r - 1.1) t -= 1;
      p.set(x, y, P[Math.max(0, Math.min(5, t))]);
    }
    p.set(Math.round(c0 - r * 0.4), Math.round(c0 - r * 0.4), P[5]);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) if (p.a(x, y) && !p.a(x + 1, y + 1)) p.drop(x + 1, y + 1);
    return p.done();
  });
}

/** the mail panel's empty state: a sealed letter painted in chalk (80 x 64), a red wax seal */
export function emptyMailArt(): HTMLCanvasElement {
  return woodCached('emptyMail', () => {
    const p = chalk(80, 64, (c) => {
      c.moveTo(16.5, 18.5); c.lineTo(64.5, 18.5); c.lineTo(64.5, 50.5); c.lineTo(16.5, 50.5); c.closePath();
      c.moveTo(16.5, 18.5); c.lineTo(40.5, 36.5); c.lineTo(64.5, 18.5);
      c.moveTo(16.5, 50.5); c.lineTo(33.5, 31.5); c.moveTo(64.5, 50.5); c.lineTo(47.5, 31.5);
    }, 1);
    // the wax seal: a painted red blob with a lit edge
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
      const d = Math.hypot(x, y); if (d > 4.3) continue;
      p.set(40 + x, 36 + y, d > 3.4 ? W.red[1] : tone(W.red, x + y < -3 ? 6 : x + y > 2 ? 3 : 4));
    }
    p.set(39, 35, W.red[7]); p.set(41, 37, W.red[2]); p.set(40, 36, W.red[2]);
    return p.done();
  });
}

