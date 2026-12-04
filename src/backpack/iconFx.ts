// LIVE ICONS (v8h R10): an item shown as its real 3D model (src/ui/obj/icon3d.ts: a cached turntable rendered at full
// resolution with ink, cel bands and a rarity rim light) with life, for the bag, the loadout, the stash, the mail,
// the shop and any list that shows things you own:
//
//   idle     a slow turn and a gentle bob (each item its own phase)
//   rarity   a coloured rim light baked into the render; rare and up glow in their colour and twinkle with soft
//            4-point sparkles
//   hover    it grows a little, brightens and turns / tilts toward the cursor
//   pop      a spin-pop: a full turn with a scale punch and a ring of sparks (pickup, drop, merge): iconPop(key)
//
//   drawLiveIcon(ui, 'cutlass', { x, y, w, h, rot, level, key: uid, hover, t })
//       (x, y, w, h) = the footprint box in UI px; the model is fitted and centred in it
import type { PixelUI } from '../ui/pixel/ui';
import { ITEMS } from '../game/items';
import { itemTurntable, drawTurntable, SPARKLE, itemStill } from '../ui/obj/icon3d';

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

/** a still canvas of an item (its 3D hero frame), for callers that need a canvas; null until it has rendered */
export function liveIconCanvas(id: string, _cell = 32, rot = 0, _level = 1): HTMLCanvasElement | null {
  return ITEMS[id] ? itemStill(id, rot) : null;
}

/** draw an item as its live 3D model with idle life, rarity rim / glow / sparkles and hover tilt / spin-pop */
export function drawLiveIcon(ui: PixelUI, id: string, o: LiveIconOpts) {
  const d = ITEMS[id];
  if (!d) return;
  const rot = ((o.rot ?? 0) % 4 + 4) % 4;
  const t = o.t ?? ui.t;
  const key = String(o.key ?? id);
  const st = stateOf(key, hashStr(key));
  const alpha = (o.alpha ?? 1) * ui.fadeAlpha;
  // hover starts a spin-pop the moment it begins; it then leans toward the cursor
  const hov = !!o.hover;
  if (hov && !st.hov) st.popT = -1;
  st.hov = hov;
  if (st.popT === -1) st.popT = t;
  st.pop += ((hov ? 1 : 0) - st.pop) * Math.min(1, ui.dt * 12);
  const pad = Math.max(1, Math.min(o.w, o.h) * 0.03);
  const tt = itemTurntable(id, rot);
  const y = o.y + ui.liftOff;
  drawTurntable(ui.ctx, tt, o.x + pad, y + pad, o.w - pad * 2, o.h - pad * 2, {
    t, phase: st.seed, hover: st.pop, cursor: [ui.mx, ui.my], popAge: st.popT >= 0 ? t - st.popT : undefined,
    alpha, still: o.still || o.held, sparkle: SPARKLE[d.rarity], lift: (o.lift ?? 0) + (o.held ? 3 : 0), shadow: o.held,
  });
  if (o.level && o.level > 1) levelMarks(ui, o.x + 2, y + o.h - 1, o.level, alpha);
}

/** merge levels: small silver (2) / gold (3) gems along the bottom-left */
function levelMarks(ui: PixelUI, x: number, yb: number, level: number, alpha: number) {
  const gold = level >= 3, fill = gold ? '#ffd040' : '#dceeff', out = gold ? '#4a2400' : '#16244a';
  const c = ui.ctx, a0 = c.globalAlpha;
  for (let k = 0; k < Math.min(3, level); k++) {
    const cx = x + 3 + k * 6, cy = yb - 4;
    c.globalAlpha = alpha;
    c.fillStyle = out; c.beginPath(); c.moveTo(cx, cy - 3.4); c.lineTo(cx + 3.4, cy); c.lineTo(cx, cy + 3.4); c.lineTo(cx - 3.4, cy); c.fill();
    c.fillStyle = fill; c.beginPath(); c.moveTo(cx, cy - 2.2); c.lineTo(cx + 2.2, cy); c.lineTo(cx, cy + 2.2); c.lineTo(cx - 2.2, cy); c.fill();
    c.fillStyle = '#ffffff'; c.beginPath(); c.arc(cx - 0.6, cy - 0.8, 0.7, 0, Math.PI * 2); c.fill();
  }
  c.globalAlpha = a0;
}
