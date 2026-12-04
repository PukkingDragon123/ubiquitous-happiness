// v8h R10 FLOATING UI: the shared pieces of the no-box kit. Words float free (bold outlined Alagard with a soft drop
// shadow, src/ui/pixel/font.ts), controls are words that react (grow, glow, a little swinging 3D hook pointing at
// them), and icons are vector strokes or live 3D models, never low-res pixel sprites.
//
//   lightOf('#2a6a1a')                     a dark ink colour (made for cream paper) lifted to read over dark scenes
//   swoosh(ctx, x0, x1, y, k, col, t)      a hand-drawn underline that grows from the middle (hover / selected)
//   hookPointer(ctx, x, y, s, t, a)        the little 3D fishing hook that swings in to point at a hovered control
//   kitIcon(ctx, 'left', x, y, s, col, t)  a UI icon: crisp vector strokes (arrows, tick, cross, plus...) or a tiny live
//                                          3D model (chest, gear, mail, star...); returns false when it has none
//   softBackdrop(ctx, x, y, w, h, a)       a feathered dark haze (no edge) that keeps floating text readable on busy art
import { itemTurntable, drawTurntable, glyphTurntable, propTurntable } from '../obj/icon3d';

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

/** a hand-drawn underline swoosh from the middle out (k 0..1), tapering at both ends, with a highlight */
export function swoosh(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number, k: number, col: string, t: number, thick = 2) {
  if (k <= 0.01) return;
  const cx = (x0 + x1) / 2, hw = ((x1 - x0) / 2) * k;
  const a0 = ctx.globalAlpha;
  ctx.save();
  ctx.lineCap = 'round';
  const path = () => {
    ctx.beginPath();
    const n = 14;
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = cx - hw + u * hw * 2;
      const yy = y + Math.sin(u * Math.PI * 2 + t * 3) * 0.8 - Math.sin(u * Math.PI) * 1.2;
      if (i === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
    }
  };
  ctx.strokeStyle = 'rgba(8,4,10,0.7)'; ctx.lineWidth = thick + 2; path(); ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = thick; path(); ctx.stroke();
  ctx.globalAlpha = a0 * 0.7; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(0.6, thick * 0.35);
  ctx.beginPath(); ctx.moveTo(cx - hw * 0.5, y - 1.2 - thick * 0.2); ctx.lineTo(cx + hw * 0.2, y - 1.4 - thick * 0.2); ctx.stroke();
  ctx.restore();
  ctx.globalAlpha = a0;
}

/** the swinging 3D hook pointer (its eye at the right, pointing at whatever is right of x) */
export function hookPointer(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, t: number, a: number) {
  if (a <= 0.02) return;
  const tt = itemTurntable('rustyHook');
  const a0 = ctx.globalAlpha;
  ctx.save();
  const sw = Math.sin(t * 5) * 0.12;
  ctx.translate(x + s / 2, y + s / 2);
  ctx.rotate(-1.25 + sw);
  ctx.globalAlpha = a0 * a;
  drawTurntable(ctx, tt, -s / 2, -s / 2, s, s, { t, still: true, alpha: 1 });
  ctx.restore();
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
  const cx = x + s / 2, cy = y + s / 2, r = s * 0.36;
  const shapes: Record<string, () => void> = {
    left: () => { ctx.moveTo(cx + r * 0.45, cy - r); ctx.lineTo(cx - r * 0.55, cy); ctx.lineTo(cx + r * 0.45, cy + r); },
    right: () => { ctx.moveTo(cx - r * 0.45, cy - r); ctx.lineTo(cx + r * 0.55, cy); ctx.lineTo(cx - r * 0.45, cy + r); },
    up: () => { ctx.moveTo(cx - r, cy + r * 0.45); ctx.lineTo(cx, cy - r * 0.55); ctx.lineTo(cx + r, cy + r * 0.45); },
    down: () => { ctx.moveTo(cx - r, cy - r * 0.45); ctx.lineTo(cx, cy + r * 0.55); ctx.lineTo(cx + r, cy - r * 0.45); },
    check: () => { ctx.moveTo(cx - r, cy); ctx.lineTo(cx - r * 0.25, cy + r * 0.7); ctx.lineTo(cx + r, cy - r * 0.75); },
    close: () => { ctx.moveTo(cx - r * 0.8, cy - r * 0.8); ctx.lineTo(cx + r * 0.8, cy + r * 0.8); ctx.moveTo(cx + r * 0.8, cy - r * 0.8); ctx.lineTo(cx - r * 0.8, cy + r * 0.8); },
    plus: () => { ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r); },
    minus: () => { ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); },
    play: () => { ctx.moveTo(cx - r * 0.6, cy - r); ctx.lineTo(cx + r * 0.8, cy); ctx.lineTo(cx - r * 0.6, cy + r); ctx.closePath(); },
    rotate: () => { ctx.arc(cx, cy, r * 0.85, -2.6, 1.6); ctx.moveTo(cx + r * 0.05, cy + r * 1.15); ctx.lineTo(cx - r * 0.05 - r * 0.45, cy + r * 0.85); ctx.lineTo(cx + r * 0.05, cy + r * 0.45); },
    move: () => { ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r); },
  };
  const f = shapes[name];
  if (!f) return false;
  const a0 = ctx.globalAlpha;
  ctx.save();
  ctx.globalAlpha = a0 * alpha;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const w = Math.max(1.6, s * 0.16);
  // soft shadow, ink outline, colour, a highlight
  ctx.strokeStyle = 'rgba(4,2,8,0.45)'; ctx.lineWidth = w + 3; ctx.translate(0.8, 1.4); ctx.beginPath(); f(); ctx.stroke(); ctx.translate(-0.8, -1.4);
  ctx.strokeStyle = '#140a12'; ctx.lineWidth = w + 2.2; ctx.beginPath(); f(); ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); f(); ctx.stroke();
  if (name === 'play') { ctx.fillStyle = col; ctx.beginPath(); f(); ctx.fill(); }
  ctx.restore();
  ctx.globalAlpha = a0;
  return true;
}

/** a feathered dark haze behind a block of floating text (soft, edgeless: never a box) */
export function softBackdrop(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, a: number) {
  const a0 = ctx.globalAlpha;
  ctx.save();
  ctx.globalAlpha = a0 * a;
  const r = Math.min(w, h) * 0.5, m = ctx.getTransform().a || 1;
  // (shadow offset / blur are in device px, untouched by the transform)
  ctx.shadowColor = 'rgba(6,4,12,0.92)'; ctx.shadowBlur = Math.max(10, r * 0.9) * m; ctx.shadowOffsetX = 5000 * m;
  ctx.fillStyle = '#000';
  ctx.beginPath();
  const X = x - 5000 + 6, Y = y + 6, W = w - 12, H = h - 12, rr = Math.min(10, W / 2, H / 2);
  ctx.moveTo(X + rr, Y); ctx.arcTo(X + W, Y, X + W, Y + H, rr); ctx.arcTo(X + W, Y + H, X, Y + H, rr); ctx.arcTo(X, Y + H, X, Y, rr); ctx.arcTo(X, Y, X + W, Y, rr);
  ctx.fill();
  ctx.restore();
  ctx.globalAlpha = a0;
}
