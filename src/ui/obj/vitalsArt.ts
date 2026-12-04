// Pixel art for the v8g HUD (U10, src/ui/hud3.ts): the top-left cluster (the portrait's roundel, the blobfish MASKS
// and the plank they hang on, the ENERGY coil, the clam's pearls, the DRY beads), the satchel tag and the hanging area
// sign's marks. Painted per pixel on the wooden kit's ramps (src/ui/pixel/wood.ts), one texel per UI px, cached.
import { Pix, W, tone, hx, hs, plank, nail, ropeLine, outline, woodCached, type C, type Ramp } from '../pixel/wood';

/** the blobfish's skin (masks): plum shadow -> pink -> a warm white */
const PINK: Ramp = ['#3a0f22', '#6a1c38', '#9a3050', '#c85068', '#e57a88', '#f6a6ae', '#ffd4d4', '#fff0ec'].map(hx);
/** a spent mask: ink-dark, a cool plum cast */
const DEAD: Ramp = ['#07050a', '#110b14', '#1b121e', '#261a2a', '#322436', '#3f3044', '#504058'].map(hx);
const INK = W.ink;

const dropShadow = (p: Pix) => {
  const pts: [number, number][] = [];
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (p.a(x, y) === 255 && !p.a(x + 1, y + 1)) pts.push([x + 1, y + 1]);
  for (const [x, y] of pts) p.drop(x, y);
};

// ------------------------------------------------------------------ the MASK
/** a mask's half-widths per row (13 x 14, centre column 6): a gumdrop with heavy jowls, the blobfish's own outline */
const MASK_HW = [2, 3.6, 4.6, 5.2, 5.6, 5.9, 6, 6.2, 6.2, 6.2, 6, 5.5, 4.6, 3.1];
export const MASK_W = 15, MASK_H = 16;
export type MaskKind = 'full' | 'empty' | 'hot' | 'white' | 'pale';
/**
 * one health MASK (15 x 16 with its ink line and drop shadow): a little blobfish face. full: pink, lit from the top
 * left, two eye holes, the droopy nose bulb over a frown, rosy jowls. empty: ink-dark with a crack down it. hot: the
 * last mask's pulse (a step brighter). white: the flash frame. pale: 1-mask health (washed out).
 */
export function maskArt(kind: MaskKind): HTMLCanvasElement {
  return woodCached(`mask|${kind}`, () => {
    const p = new Pix(MASK_W, MASK_H), ox = 1, oy = 1;
    const R = kind === 'empty' ? DEAD : PINK;
    const base = kind === 'empty' ? 2 : kind === 'hot' ? 5 : kind === 'pale' ? 5 : 4;
    const inside = (x: number, y: number) => y >= 0 && y < 14 && Math.abs(x - 6) <= MASK_HW[y];
    for (let y = 0; y < 14; y++) for (let x = 0; x < 13; x++) {
      if (!inside(x, y)) continue;
      const d = (x - 6) + (y - 6) * 0.9;
      let t = base + (d < -6 ? 2 : d < -2.5 ? 1 : d > 6 ? -2 : d > 2.5 ? -1 : 0);
      if (y === 1 && x >= 4 && x <= 6) t = base + 3;
      if (!inside(x, y + 1)) t -= 1;
      p.set(ox + x, oy + y, kind === 'white' ? hx('#fff4f0') : tone(R, t));
    }
    if (kind !== 'white') {
      const hole = kind === 'empty' ? hx('#030205') : hx('#2a0a18');
      // the eye holes, their upper rims in shadow
      for (const ex of [3, 8]) {
        for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) p.set(ox + ex + i, oy + 5 + j, hole);
        p.set(ox + ex, oy + 4, tone(R, base - 1)); p.set(ox + ex + 1, oy + 4, tone(R, base - 1));
        p.set(ox + ex + 1, oy + 7, tone(R, base + 1));
      }
      // the nose: a droopy bulb hanging over the mouth
      for (let y = 6; y <= 10; y++) for (let x = 4; x <= 8; x++) {
        const dd = Math.hypot(x - 6, (y - 8.6) * 1.15);
        if (dd > 1.95) continue;
        p.set(ox + x, oy + y, tone(R, y >= 10 ? base - 1 : x <= 5 && y <= 8 ? base + 2 : base + 1));
      }
      p.set(ox + 5, oy + 7, tone(R, base + 3));
      // the frown
      for (let x = 4; x <= 8; x++) p.set(ox + x, oy + 11, tone(R, Math.max(0, base - 3)));
      p.set(ox + 3, oy + 12, tone(R, Math.max(0, base - 3))); p.set(ox + 9, oy + 12, tone(R, Math.max(0, base - 3)));
      // rosy jowls
      if (kind !== 'empty' && kind !== 'pale') { p.set(ox + 1, oy + 9, hx('#ff8f9c')); p.set(ox + 11, oy + 9, hx('#e86a7c')); }
      // a spent mask: cracked through
      if (kind === 'empty') {
        const pts: [number, number][] = [[7, 0], [6, 3], [8, 5], [7, 7], [5, 9], [7, 11], [6, 13]];
        for (let k = 0; k < pts.length - 1; k++) {
          const [x0, y0] = pts[k], [x1, y1] = pts[k + 1], n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
          for (let s = 0; s <= n; s++) {
            const x = Math.round(x0 + ((x1 - x0) * s) / n), y = Math.round(y0 + ((y1 - y0) * s) / n);
            if (!inside(x, y)) continue;
            p.set(ox + x, oy + y, tone(DEAD, 6)); if (inside(x + 1, y)) p.set(ox + x + 1, oy + y, tone(DEAD, 0));
          }
        }
      }
    }
    outline(p, INK);
    dropShadow(p);
    return p.done();
  });
}

// ------------------------------------------------------------------ the portrait's roundel
/**
 * the round oak ROUNDEL behind the live portrait: a rope bound round its rim (a twisted strand, lit on the top-left
 * shoulder), an oak rim with its grain running round, an ink cut, a sea-teal painted face that glows lighter toward
 * the middle (the blobfish's backlight), four brass nails and the lashing where the mask plank is tied on.
 * (2r + 8) square; the face is r - 4 across from the centre.
 */
export function portraitDisc(r: number): HTMLCanvasElement {
  return woodCached(`pdisc|${r}`, () => {
    const RO = r + 3, S = RO * 2 + 2, p = new Pix(S, S), m = (S - 1) / 2;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x - m, dy = y - m, d = Math.hypot(dx, dy);
      if (d > RO) continue;
      const lit = (-dx - dy) / Math.max(1, d), a = Math.atan2(dy, dx);
      if (d > r) {
        // the rope: a twisted strand round the rim
        if (d > RO - 0.7 || d < r + 0.6) { p.set(x, y, tone(W.rope, 0)); continue; }
        const tw = Math.floor((a / (Math.PI * 2)) * r * 2.2 + d * 0.8) & 1;
        p.set(x, y, tone(W.rope, (tw ? 5 : 3) + (lit > 0.35 ? 1 : lit < -0.4 ? -1 : 0)));
        continue;
      }
      if (d > r - 4) {
        const g = Math.floor((d * 2.4 + a * 3) % 3) === 0 ? -1 : 0;
        p.set(x, y, tone(W.oak, 5 + Math.round(lit * 2) + g + (d > r - 1 ? -1 : 0)));
        continue;
      }
      if (d > r - 5) { p.set(x, y, INK); continue; }
      // the face: shaded under the rim's top-left lip, lighter toward the middle
      let t = 2;
      if (d < r * 0.42) t = 5; else if (d < r * 0.62) t = 4; else if (d < r * 0.8) t = 3;
      if (lit > 0.45 && d > r - 8) t -= 1;
      if (lit < -0.5 && d > r - 7) t += 1;
      p.set(x, y, tone(W.teal, t));
    }
    // four brass nails on the rim
    for (const a of [-2.35, -0.8, 0.8, 2.35]) nail(p, Math.round(m + Math.cos(a) * (r - 2.2)) - 1, Math.round(m + Math.sin(a) * (r - 2.2)) - 1, W.brass);
    // the lashing on the right shoulder: three wraps of rope over the rim
    for (let k = 0; k < 3; k++) {
      const a = -0.55 + k * 0.2, x0 = Math.round(m + Math.cos(a) * (r - 4)), y0 = Math.round(m + Math.sin(a) * (r - 4));
      ropeLine(p, x0, y0, Math.round(m + Math.cos(a) * (RO + 0.5)), Math.round(m + Math.sin(a) * (RO + 0.5)));
    }
    dropShadow(p);
    return p.done();
  });
}

/** the oak PLANK the masks hang on: lashed to the roundel at its left end, nailed, the right end cut round */
export function maskPlank(w: number, h: number): HTMLCanvasElement {
  w = Math.max(20, Math.round(w)); h = Math.max(8, Math.round(h));
  return woodCached(`mplank|${w}|${h}`, () => {
    const p = new Pix(w + 1, h + 1);
    plank(p, 0, 0, w, h, { ramp: W.oak, base: 4, seed: 41, knots: 1.4, ends: true });
    // round the right end, notch the corners
    for (const [x, y] of [[w - 1, 0], [w - 1, h - 1], [w - 2, 0], [w - 1, 1], [w - 1, h - 2]]) p.clear(x, y);
    outline(p);
    // a dark board seam under the masks' strings, two nails at the right end
    nail(p, w - 6, 2, W.iron); nail(p, w - 6, h - 4, W.iron);
    // the rope lashing at the left (it ties round the roundel)
    for (let k = 0; k < 3; k++) ropeLine(p, 3 + k * 3, -1, 1 + k * 3, h);
    dropShadow(p);
    return p.done();
  });
}

// ------------------------------------------------------------------ the ENERGY coil
export const COIL_CAP = 8;
/**
 * the ENERGY coil's body (w x h): brass end caps (lit cylinders, two grooves, a terminal nub), a glass tube between
 * them (a dark interior, a shine along the top, a lit lower lip) and the back strands of a copper winding (they sit
 * behind the arc; the front strands are coilFront, drawn over it). A tiny lightning bolt is stamped on the left cap.
 */
export function coilBase(w: number, h: number): HTMLCanvasElement {
  w = Math.max(30, Math.round(w)); h = Math.max(9, Math.round(h));
  return woodCached(`coil|${w}|${h}`, () => {
    const p = new Pix(w + 1, h + 1), cap = COIL_CAP;
    const glassT = 2, glassB = h - 3;
    // the glass tube
    for (let y = glassT; y <= glassB; y++) for (let x = cap - 1; x <= w - cap; x++) {
      const v = (y - glassT) / Math.max(1, glassB - glassT);
      const col = y === glassT ? hx('#6f93a8') : y === glassT + 1 ? hx('#203448') : y === glassB ? hx('#3a5266') : v > 0.7 ? hx('#08101c') : hx('#0c1626');
      p.set(x, y, col);
    }
    // the copper winding's back strands (slanting the other way to the front ones)
    for (let x0 = cap + 2; x0 < w - cap; x0 += 6) for (let y = glassT + 1; y < glassB; y++) {
      const x = Math.round(x0 - (y - glassT) * 0.5);
      if (x > cap - 1 && x < w - cap) p.set(x, y, hx('#3a1e14'));
    }
    // the caps: brass cylinders lit from the top
    const capRow = (y: number) => (y <= 1 ? 6 : y <= 3 ? 5 : y <= h - 5 ? 4 : y <= h - 3 ? 3 : 2);
    for (const left of [true, false]) {
      const x0 = left ? 0 : w - cap;
      for (let y = 0; y < h; y++) for (let i = 0; i < cap; i++) {
        let t = capRow(y);
        if (i === 2 || i === cap - 3) t -= 2; // the grooves
        if ((left && i === 0) || (!left && i === cap - 1)) t -= 1;
        p.set(x0 + i, y, tone(W.brass, t));
      }
      // the terminal nub
      const nx = left ? -1 : w;
      for (let y = 3; y < h - 3; y++) p.set(nx, y, tone(W.brass, y < h / 2 ? 4 : 2));
    }
    // a lightning bolt engraved on the left cap
    for (const [x, y] of [[5, 2], [4, 3], [4, 4], [5, 4], [6, 4], [5, 5], [4, 6]] as [number, number][]) if (y < h - 2) p.set(x, y, tone(W.brass, 1));
    outline(p);
    dropShadow(p);
    return p.done();
  });
}
/** the copper winding's FRONT strands over the tube (transparent elsewhere): drawn over the lightning */
export function coilFront(w: number, h: number): HTMLCanvasElement {
  w = Math.max(30, Math.round(w)); h = Math.max(9, Math.round(h));
  return woodCached(`coilF|${w}|${h}`, () => {
    const p = new Pix(w + 1, h + 1), cap = COIL_CAP, glassT = 2, glassB = h - 3;
    for (let x0 = cap + 1; x0 < w - cap + 3; x0 += 9) for (let y = glassT; y <= glassB; y++) {
      const x = Math.round(x0 + (y - glassT) * 0.5) - 2;
      if (x <= cap - 1 || x >= w - cap) continue;
      p.set(x, y, y === glassT ? hx('#f0b070') : y === glassB ? hx('#6a3018') : hx('#c06a34'));
      if (y > glassT && y < glassB) p.set(x + 1, y, hx('#7a3a1c'), 200);
    }
    return p.done();
  });
}

// ------------------------------------------------------------------ pearls (the clam's charges), the DRY beads
/** a pearl pip (7 x 7): 'on' a lit pink-white pearl, 'off' its empty dark socket */
export function pearlArt(on: boolean): HTMLCanvasElement {
  return woodCached(`pearl|${on}`, () => {
    const p = new Pix(7, 7);
    const rows = on ? ['.kkkk.', 'kHhLmk', 'khLLmk', 'kLLmdk', 'kmmddk', '.kkkk.'] : ['.kkkk.', 'kddddk', 'kdeedk', 'kdeedk', 'kddddk', '.kkkk.'];
    const pal: Record<string, C> = on
      ? { k: hx('#2a1018'), H: hx('#ffffff'), h: hx('#fff4f6'), L: hx('#f4dce4'), m: hx('#d4a8bc'), d: hx('#9a7088') }
      : { k: hx('#0d0810'), d: hx('#2a1d24'), e: hx('#160f14') };
    rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) { const c = pal[r[x]]; if (c) p.set(x, y, c); } });
    dropShadow(p);
    return p.done();
  });
}
/** a DRY bead round the portrait (5 x 5): 'wet' a water droplet, 'dry' cracked sand, 'warn' a coral one */
export function dropArt(kind: 'wet' | 'dry' | 'warn'): HTMLCanvasElement {
  return woodCached(`drop|${kind}`, () => {
    const p = new Pix(5, 6);
    const rows = ['..k..', '.kLk.', 'kHLmk', 'kLmdk', '.kdk.'];
    const pal: Record<string, C> = kind === 'wet'
      ? { k: hx('#0a1a2a'), H: hx('#e8fbff'), L: hx('#7ad0ff'), m: hx('#3a90d0'), d: hx('#1d5a96') }
      : kind === 'warn' ? { k: hx('#2a0a08'), H: hx('#ffe0c8'), L: hx('#ff8a5a'), m: hx('#d04a30'), d: hx('#8a2418') }
        : { k: hx('#2a1c10'), H: hx('#d8c090'), L: hx('#a88a5c'), m: hx('#7a6040'), d: hx('#4a3a24') };
    rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) { const c = pal[r[x]]; if (c) p.set(x, y, c); } });
    if (kind === 'dry') { p.set(2, 2, hx('#3a2a18')); p.set(3, 3, hx('#3a2a18')); }
    dropShadow(p);
    return p.done();
  });
}

// ------------------------------------------------------------------ the satchel tag
/** a leather-strapped oak TAG (w x h): a notched left end with a brass grommet, a stitched strap across the right */
export function satchelTag(w: number, h: number): HTMLCanvasElement {
  w = Math.max(24, Math.round(w)); h = Math.max(12, Math.round(h));
  return woodCached(`stag|${w}|${h}`, () => {
    const p = new Pix(w + 1, h + 1);
    const notch = Math.floor(h / 2);
    // a tag: the left end cut to a blunt point
    plank(p, 0, 0, w, h, { ramp: W.oak, base: 5, seed: 77, knots: 1, clip: (x, y) => x >= Math.max(0, Math.round((notch - 1 - Math.min(y, h - 1 - y)) * 0.7)) });
    // the leather strap across the right end
    const lx = w - 9;
    for (let y = 0; y < h; y++) for (let i = 0; i < 5; i++) p.set(lx + i, y, hx(i === 0 ? '#2a140c' : i === 4 ? '#3a1c10' : y % 3 === 0 && i === 2 ? '#c89060' : '#6a3a1e'));
    outline(p);
    // the grommet
    const gx = 4, gy = notch - 1;
    for (const [i, j, t] of [[0, 0, 6], [1, 0, 5], [2, 0, 4], [0, 1, 5], [2, 1, 2], [0, 2, 4], [1, 2, 2], [2, 2, 1]] as [number, number, number][]) p.set(gx + i, gy + j, tone(W.brass, t));
    p.set(gx + 1, gy + 1, INK);
    dropShadow(p);
    return p.done();
  });
}

// ------------------------------------------------------------------ the hanging sign's marks
/** a floor-progress pip (7 x 7): an arena ('todo' / 'done'), a challenge (a red diamond), 'here' (the one you're at) */
export function pipArt(kind: 'todo' | 'done' | 'chTodo' | 'chDone'): HTMLCanvasElement {
  return woodCached(`pip|${kind}`, () => {
    const p = new Pix(7, 7);
    const ch = kind === 'chTodo' || kind === 'chDone', done = kind === 'done' || kind === 'chDone';
    const R = ch ? W.red : done ? W.brass : W.iron;
    for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) {
      const dx = x - 2.5, dy = y - 2.5;
      const inside = ch ? Math.abs(dx) + Math.abs(dy) <= 3 : dx * dx + dy * dy <= 7.4;
      if (!inside) continue;
      const edge = ch ? Math.abs(dx) + Math.abs(dy) > 2.2 : dx * dx + dy * dy > 4.6;
      p.set(x, y, edge ? INK : tone(R, (done ? 5 : 3) + (dx + dy < -1 ? 1 : dx + dy > 1 ? -1 : 0)));
    }
    if (done) p.set(2, 2, tone(R, R.length - 1));
    dropShadow(p);
    return p.done();
  });
}
/** the boss mark at the end of the pips (11 x 10): a bone skull wearing a little gold crown; 'done': crossed out */
export function bossMarkArt(done: boolean): HTMLCanvasElement {
  return woodCached(`bossMark|${done}`, () => {
    const p = new Pix(11, 10);
    const rows = [
      '..y.y.y..',
      '..yyyyy..',
      '.kkkkkkk.',
      'kWWwwwwdk',
      'kWkkwkkdk',
      'kwkkwkkdk',
      'kwwwkwwdk',
      '.kwdwdwk.',
      '..kkkkk..',
    ];
    const pal: Record<string, C> = { k: INK, W: hx('#fff8e8'), w: hx('#e8d8b8'), d: hx('#a89070'), y: hx('#ecc25a') };
    rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) { const c = pal[r[x]]; if (c) p.set(x + 1, y, c); } });
    if (done) for (let i = 0; i < 9; i++) { p.set(1 + i, 1 + i, hx('#6aa84a')); p.set(2 + i, 1 + i, hx('#2b5c2f')); }
    dropShadow(p);
    return p.done();
  });
}
/** the rope-to-the-surface mark (9 x 10): a coil of rope with its end hanging */
export function ropeMarkArt(): HTMLCanvasElement {
  return woodCached('ropeMark', () => {
    const p = new Pix(10, 11);
    for (let y = 0; y < 6; y++) for (let x = 0; x < 9; x++) {
      const d = Math.hypot((x - 4) / 4.2, (y - 2.6) / 2.6);
      if (d > 1 || d < 0.42) continue;
      const tw = (x + y) % 3 === 0;
      p.set(x, y, tone(W.rope, d > 0.86 ? 1 : tw ? 2 : (x + y < 5 ? 5 : 4)));
    }
    ropeLine(p, 6, 5, 7, 9);
    outline(p);
    dropShadow(p);
    return p.done();
  });
}
/** a tiny round spark (3 x 3) for the energy coil's crackle */
export function sparkDot(hot: boolean): HTMLCanvasElement {
  return woodCached(`sparkDot|${hot}`, () => {
    const p = new Pix(3, 3);
    const c = hot ? hx('#ffffff') : hx('#aee8ff'), e = hot ? hx('#ffe88a') : hx('#4aa8e8');
    p.set(1, 0, e); p.set(0, 1, e); p.set(1, 1, c); p.set(2, 1, e); p.set(1, 2, e);
    return p.done();
  });
}
void hs;
