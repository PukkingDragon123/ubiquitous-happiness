// LIVE ICONS (v8g I10): a forged item icon (./iconForge.ts) drawn with a little life, for the bag, the loadout and any
// list that shows things you own. Everything moves in whole pixels on the icon's own grid (no smooth scaling):
//
//   idle     a gentle 1 px bob on a slow sine (each item its own phase), and every few seconds a GLINT: a bright
//            diagonal band sweeps across the item's body (never its outline or shadow)
//   rarity   rare and up glow through a 1 px halo just outside the outline, breathing in the rarity colour (rare blue,
//            epic violet, legendary gold); epic and legendary twinkle with little 4-point sparkles round the edge.
//            The colours of the item itself never change.
//   hover    it lifts 2 px, the halo brightens (commons get a warm one), and it POPS: a white flash of its body, a 3 px
//            hop and four sparks flying off the corners
//   pop      the same pop on demand (pickup, drop, merge): iconPop(key)
//
//   drawLiveIcon(ui, 'cutlass', { x, y, w, h, cell, rot, level, key: uid, hover, t })
//       (x, y, w, h) = the footprint box in UI px; the icon is forged at `cell` px per cell (default: the box's cell
//       minus a 1 px margin) and centred in it
import type { PixelUI } from '../ui/pixel/ui';
import { ITEMS, RARITY_COLOR, type Rarity } from '../game/items';
import { forgeItemIcon, paintIconAt } from './icons';
import { ICON_BODY } from './iconForge';

export interface LiveIconOpts {
  /** footprint box (UI px): the icon is centred in it */
  x: number; y: number; w: number; h: number;
  /** px per cell to forge at (default: the box's cell size - 2) */
  cell?: number;
  rot?: number;
  level?: number;
  /** a stable key per instance (an item uid) for the hover / pop state */
  key?: string | number;
  hover?: boolean;
  /** held under the cursor: lifted with a cast shadow, no bob */
  held?: boolean;
  alpha?: number;
  /** extra lift in px (integer) */
  lift?: number;
  /** no idle motion (static lists) */
  still?: boolean;
  /** the time (seconds); default the UI's clock */
  t?: number;
}

interface St { hov: boolean; pop: number; popT: number; seed: number }
const states = new Map<string, St>();
function stateOf(key: string, seed: number): St {
  let s = states.get(key);
  if (!s) { s = { hov: false, pop: 0, popT: -9, seed }; states.set(key, s); if (states.size > 600) states.delete(states.keys().next().value as string); }
  return s;
}
/** pop an icon now (pickup / drop / merge) */
export function iconPop(key: string | number) { const s = states.get(String(key)); if (s) s.popT = -1; else states.set(String(key), { hov: false, pop: 0, popT: -1, seed: hashStr(String(key)) }); }

const hashStr = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296; };
const hash = (a: number, b: number) => { let n = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };

const HALO: Record<Rarity, string | null> = { common: null, uncommon: null, rare: RARITY_COLOR.rare, epic: RARITY_COLOR.epic, legendary: '#ffc84a' };

// ------------------------------------------------------------------ cached derived art
const haloCache = new WeakMap<HTMLCanvasElement, Map<string, { cv: HTMLCanvasElement; edge: [number, number][] }>>();
/** a 1 px halo just outside the icon's solid pixels, in a colour; plus the list of halo pixels (sparkle spots) */
function haloOf(icon: HTMLCanvasElement, col: string) {
  let m = haloCache.get(icon);
  if (!m) { m = new Map(); haloCache.set(icon, m); }
  let h = m.get(col);
  if (h) return h;
  const W = icon.width, H = icon.height;
  const src = icon.getContext('2d')!.getImageData(0, 0, W, H).data;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && src[(y * W + x) * 4 + 3] === 255;
  const cv = document.createElement('canvas'); cv.width = W + 2; cv.height = H + 2;
  const x = cv.getContext('2d')!;
  x.fillStyle = col;
  const edge: [number, number][] = [];
  for (let yy = -1; yy <= H; yy++) for (let xx = -1; xx <= W; xx++) {
    if (solid(xx, yy)) continue;
    let near = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (solid(xx + dx, yy + dy)) { near = true; break; }
    if (!near) continue;
    x.fillRect(xx + 1, yy + 1, 1, 1);
    edge.push([xx, yy]);
  }
  h = { cv, edge };
  m.set(col, h);
  return h;
}
/** the body mask tinted (white flash, glint band) into a scratch canvas */
const scratch = document.createElement('canvas');
function tinted(body: HTMLCanvasElement, col: string, band?: { u: number; w: number }): HTMLCanvasElement {
  scratch.width = body.width; scratch.height = body.height;
  const x = scratch.getContext('2d')!;
  x.clearRect(0, 0, scratch.width, scratch.height);
  x.globalCompositeOperation = 'source-over';
  x.drawImage(body, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = col;
  if (band) {
    // a diagonal band (top-right to bottom-left), u = 0..1 across the icon
    const W = body.width, H = body.height, c = -H + band.u * (W + H * 2);
    x.beginPath(); x.moveTo(c, 0); x.lineTo(c + band.w, 0); x.lineTo(c + band.w - H, H); x.lineTo(c - H, H); x.closePath(); x.fill();
  } else x.fillRect(0, 0, scratch.width, scratch.height);
  x.globalCompositeOperation = 'source-over';
  return scratch;
}

/** the icon canvas for an item at a cell size and turn (the painted design when nothing can be forged) */
export function liveIconCanvas(id: string, cell: number, rot = 0, level = 1): HTMLCanvasElement | null {
  const d = ITEMS[id];
  if (!d) return null;
  return forgeItemIcon(d, cell, rot) ?? paintIconAt(d, level, cell);
}

/** draw an item's icon with its idle life, rarity glow and hover / pop into a PixelUI */
export function drawLiveIcon(ui: PixelUI, id: string, o: LiveIconOpts) {
  const d = ITEMS[id];
  if (!d) return;
  const rot = ((o.rot ?? 0) % 4 + 4) % 4;
  const cw = Math.max(...d.shape.map((c) => c[0])) + 1, ch = Math.max(...d.shape.map((c) => c[1])) + 1;
  const [fw, fh] = rot % 2 ? [ch, cw] : [cw, ch];
  const cell = Math.max(8, Math.floor(o.cell ?? Math.min(o.w / fw, o.h / fh) - 2));
  const icon = liveIconCanvas(id, cell, rot, o.level ?? 1);
  if (!icon) return;
  const t = o.t ?? ui.t;
  const key = String(o.key ?? id);
  const st = stateOf(key, hashStr(key));
  const alpha = o.alpha ?? 1;
  // hover starts a pop
  const hov = !!o.hover;
  if (hov && !st.hov) st.popT = -1;
  st.hov = hov;
  if (st.popT === -1) st.popT = t;
  const pu = (t - st.popT) / 0.32, popping = pu >= 0 && pu < 1;
  // whole-pixel motion: the idle bob, the hover lift, the pop hop
  const bob = o.still || o.held ? 0 : Math.sin(t * 1.7 + st.seed * 6.28) > 0.55 ? -1 : 0;
  const hop = popping ? -Math.round(Math.sin(pu * Math.PI) * 3) : 0;
  const lift = -(o.lift ?? 0) - (hov ? 2 : 0) - (o.held ? 3 : 0);
  const x = Math.round(o.x + (o.w - icon.width) / 2), y = Math.round(o.y + (o.h - icon.height) / 2) + bob + hop + lift;
  const body = ICON_BODY.get(icon) ?? null;
  // held: its shadow on the cloth, offset down-right
  if (o.held && body) ui.img(tinted(body, '#12081a'), x + 3, y + 6 - lift, { alpha: 0.32 * alpha });
  // the rarity halo (or a warm hover halo on commons), breathing
  const hc = HALO[d.rarity] ?? (hov ? '#ffe9a8' : null);
  let halo: ReturnType<typeof haloOf> | null = null;
  if (hc) {
    halo = haloOf(icon, hc);
    const breathe = 0.5 + 0.5 * Math.sin(t * 2.2 + st.seed * 9);
    const base = d.rarity === 'legendary' ? 0.5 : d.rarity === 'epic' ? 0.42 : d.rarity === 'rare' ? 0.32 : 0;
    const a = Math.min(1, base + breathe * 0.25 + (hov ? 0.35 : 0));
    ui.img(halo.cv, x - 1, y - 1, { alpha: a * alpha });
  }
  ui.img(icon, x, y, { alpha });
  if (o.level && o.level > 1) levelMarks(ui, x, y + icon.height, o.level, alpha);
  if (!body) return;
  // the glint: a bright band sweeping across the body every few seconds (sooner and brighter for rarer things)
  const every = d.rarity === 'legendary' ? 3.2 : d.rarity === 'epic' ? 4 : 5.2;
  const gt = ((t + st.seed * every) % every) / 0.55;
  if (gt < 1 && !o.still) ui.img(tinted(body, '#fff6dc', { u: gt, w: Math.max(2, Math.round(icon.width / 12)) }), x, y, { alpha: 0.62 * alpha });
  // sparkles round the edge for epic / legendary
  if (halo && (d.rarity === 'legendary' || d.rarity === 'epic') && halo.edge.length) {
    const n = d.rarity === 'legendary' ? 3 : 1;
    for (let k = 0; k < n; k++) {
      const ph = t * 0.9 + k / n + st.seed;
      const slot = Math.floor(ph), f = ph - slot;
      const e = halo.edge[Math.floor(hash(slot * 7 + k, Math.floor(st.seed * 1e6)) * halo.edge.length)];
      const a = Math.sin(f * Math.PI);
      if (a < 0.2) continue;
      const sx = x + e[0], sy = y + e[1], col = d.rarity === 'legendary' ? '#fff4b8' : '#f0d8ff';
      ui.fill(sx, sy, 1, 1, '#ffffff', a * alpha);
      if (a > 0.6) { ui.fill(sx - 1, sy, 1, 1, col, a * 0.8 * alpha); ui.fill(sx + 1, sy, 1, 1, col, a * 0.8 * alpha); ui.fill(sx, sy - 1, 1, 1, col, a * 0.8 * alpha); ui.fill(sx, sy + 1, 1, 1, col, a * 0.8 * alpha); }
    }
  }
  // the pop: a white flash of the body, four sparks off the corners
  if (popping) {
    ui.img(tinted(body, '#ffffff'), x, y, { alpha: (1 - pu) * 0.7 * alpha });
    const r = Math.round(2 + pu * 6), cx = x + icon.width / 2, cy = y + icon.height / 2, hx = icon.width / 2, hy = icon.height / 2;
    const col = HALO[d.rarity] ?? '#fff2c8';
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) ui.fill(Math.round(cx + sx * (hx * 0.7 + r)), Math.round(cy + sy * (hy * 0.7 + r)), pu < 0.5 ? 2 : 1, pu < 0.5 ? 2 : 1, col, (1 - pu) * alpha);
  }
}

/** merge levels: small silver (2) / gold (3) diamonds along the bottom-left */
function levelMarks(ui: PixelUI, x: number, yb: number, level: number, alpha: number) {
  const gold = level >= 3, fill = gold ? '#ffd040' : '#dceeff', out = gold ? '#4a2400' : '#16244a';
  for (let k = 0; k < Math.min(3, level); k++) {
    const cx = x + 3 + k * 5, cy = yb - 4;
    ui.fill(cx - 1, cy, 3, 1, out, alpha); ui.fill(cx, cy - 1, 1, 3, out, alpha);
    ui.fill(cx - 2, cy, 1, 1, out, alpha); ui.fill(cx + 2, cy, 1, 1, out, alpha); ui.fill(cx, cy - 2, 1, 1, out, alpha); ui.fill(cx, cy + 2, 1, 1, out, alpha);
    ui.fill(cx - 1, cy, 3, 1, fill, alpha); ui.fill(cx, cy - 1, 1, 3, fill, alpha); ui.fill(cx, cy - 1, 1, 1, '#ffffff', alpha);
  }
}
