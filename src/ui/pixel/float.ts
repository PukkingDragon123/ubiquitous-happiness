// FLOATING UI pieces (v8h R10, v8i P10 on the ONE pixel grid): words float free (Alagard at native 16 px with a 1 px
// ink outline and a 1 px drop shadow, src/ui/pixel/font.ts), controls are words that react (lift a pixel, a brass
// pennant points at them, a pixel underline draws in), glyph icons are hand-authored pixel sprites
// (src/ui/px/sprites.ts) and object icons are live 3D models (windows into the world).
//
//   lightOf('#2a6a1a')                     a dark ink colour (made for cream paper) lifted to read over dark scenes
//   swoosh(ctx, x0, x1, y, k, col, t)      a hand-drawn underline that grows from the middle (hover / selected)
//   hookPointer(ctx, x, y, s, t, a)        the little 3D fishing hook that swings in to point at a hovered control
//   kitIcon(ctx, 'left', x, y, s, col, t)  a UI icon: crisp vector strokes (arrows, tick, cross, plus...) or a tiny live
//                                          3D model (chest, gear, mail, star...); returns false when it has none
//   softBackdrop(ctx, x, y, w, h, a)       a feathered dark haze (no edge) that keeps floating text readable on busy art
import { itemTurntable, drawTurntable, glyphTurntable, propTurntable } from '../obj/icon3d';
import { spr } from '../px/kit';

const hexRGB = (c: string): [number, number, number] => {
  let s = c.replace('#', '');
  if (s.length === 3 || s.length === 4) s = s.split('').map((ch) => ch + ch).join('');
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
};
const toHex = (r: number, g: number, b: number) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

const lightCache = new Map<string, string>();
/** a colour lifted so it reads as light floating text (keeps its hue; light colours pass through) */
export function lightOf(c: string): string {
  const hit = lightCache.get(c);
  if (hit) return hit;
  const [r, g, b] = hexRGB(c);
  const l = r * 0.3 + g * 0.55 + b * 0.15;
  let out = c;
  if (l < 150) {
    // lift toward a light tint of the same hue
    const mx = Math.max(r, g, b, 1), sat = mx - Math.min(r, g, b);
    if (sat < 40) out = toHex(r + (232 - r) * 0.85, g + (218 - g) * 0.85, b + (190 - b) * 0.85); // greys / browns -> parchment
    else { const k = 225 / mx; out = toHex(r * k + (255 - r * k) * 0.28, g * k + (255 - g * k) * 0.28, b * k + (255 - b * k) * 0.28); }
  }
  lightCache.set(c, out);
  return out;
}

/** v8i: a pixel underline drawn in from the left (k 0..1): a 1 px line of `col` over a 1 px ink line, a bright pixel
 *  running along it now and then. Whole UI px only. */
export function swoosh(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, k: number, col: string, t: number, thick = 2) {
  void thick;
  if (k <= 0.01) return;
  const X0 = Math.round(x0), W = Math.max(1, Math.round((x1 - x0) * Math.min(1, k))), Y = Math.round(y);
  ctx.fillStyle = '#0e0b12'; ctx.fillRect(X0, Y, W + 1, 2); ctx.fillRect(X0 - 1, Y, 1, 1);
  ctx.fillStyle = col; ctx.fillRect(X0, Y, W, 1);
  const g = ((t * 40) % (W + 40)) | 0;
  if (g < W) { ctx.fillStyle = '#ffffff'; ctx.fillRect(X0 + g, Y, 1, 1); }
}

/** v8i: the hover pointer: a brass pennant left of x + s, bobbing a pixel (alpha a) */
export function hookPointer(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, t: number, a: number) {
  if (a <= 0.05) return;
  const p = spr('pointer');
  const a0 = ctx.globalAlpha;
  ctx.globalAlpha = a0 * Math.min(1, a * 1.5);
  const bob = Math.sin(t * 6) > 0 ? 1 : 0;
  ctx.drawImage(p, Math.round(x + s - p.width - 1 + bob - Math.round((1 - Math.min(1, a)) * 4)), Math.round(y + s / 2 - p.height / 2));
  ctx.globalAlpha = a0;
}

/** kit icon name -> a live 3D model */
const MODEL_ICON: Record<string, () => ReturnType<typeof itemTurntable>> = {
  chest: () => itemTurntable('sunkenChest'), gear: () => itemTurntable('reelGear'), cog: () => itemTurntable('reelGear'), mail: () => itemTurntable('bottleMessage'),
  star: () => itemTurntable('starfish'), heart: () => propTurntable('heart', 72), mana: () => glyphTurntable('mana'), sword: () => itemTurntable('cutlass'),
  wrench: () => itemTurntable('pipeWrench'), hammer: () => itemTurntable('pipeWrench'), lock: () => propTurntable('key', 72), crown: () => itemTurntable('tideCrown'),
  bubble: () => itemTurntable('pearl'), skull: () => itemTurntable('sharkTooth'), trash: () => itemTurntable('oldBoot'), door: () => itemTurntable('driftwood'),
  tv: () => itemTurntable('glassLens'), key: () => propTurntable('key', 72), coin: () => itemTurntable('doubloon'), pearl: () => propTurntable('pearlCoin', 72),
};

/**
 * a UI icon s x s at (x, y): vector strokes for the glyph-like ones, a tiny live 3D model for the object ones.
 * Returns false for names it does not know.
 */
export function kitIcon(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, s: number, col: string, t: number, alpha = 1): boolean {
  const m = MODEL_ICON[name];
  if (m) { drawTurntable(ctx, m(), x, y, s, s, { t, turn: 0.5, alpha, phase: (name.length * 0.31) % 1 }); return true; }
  // v8i: glyph icons are pixel sprites, centred in the s x s box, recoloured from brass when asked
  const name2 = PIX_ICON[name];
  if (!name2) return false;
  const cv = spr(name2);
  const a0 = ctx.globalAlpha;
  ctx.globalAlpha = a0 * alpha;
  ctx.drawImage(cv, Math.round(x + (s - cv.width) / 2), Math.round(y + (s - cv.height) / 2));
  ctx.globalAlpha = a0;
  void col; void t;
  return true;
}
const PIX_ICON: Record<string, string> = { left: 'arrowL', right: 'arrowR', up: 'arrowU', down: 'arrowD', check: 'check', close: 'cross', plus: 'glint', minus: 'chip', play: 'arrowR', rotate: 'ropeRing', move: 'glint' };

/** v8i: (no soft hazes on the pixel grid) floating text carries its own outline and shadow; kept as a no-op */
export function softBackdrop(_ctx: CanvasRenderingContext2D, _x: number, _y: number, _w: number, _h: number, _a: number) { /* none */ }
