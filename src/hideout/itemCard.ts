// v5 "diver's kit" item info, shared by the backpack screen, the stash / workbench panels and the packing scene, so
// an item reads the same everywhere: a brass-bezelled DISPLAY WINDOW (the caller puts a turning 3D model or the item's
// live pixel icon in it), the name in its rarity colour, kind + footprint + stack, the stat lines, the flavour line, its SET
// chips with progress, and what it fuses with. All text is light ink on a dark walnut card.
//
//   modelWindow(ui, x, y, size, rarity)                 the recessed window art (draw the model over it)
//   const h = itemHead(ui, id, x, y, w, { level, n })    name / kind / footprint; returns its height
//   const h2 = itemBody(ui, id, x, y, w, { level, counts, loose, draw }) stats, flavour, sets, fuses
//   buildLines(items)                                   what packed gear adds up to (+1 heart, +20% crit ...)
//   statePips(ui, ...) / setRow(ui, ...)                the set-bonus list rows
import type { PixelUI } from '../ui/pixel/ui';
import { getItem, ITEMS, RARITY_COLOR, statLines, stackCap, recipesWith, SETS, applyItems, STAT_LABEL, SKILL_NAMES, type SetState } from '../game/items';
import { BASE_STATS, type ItemInst, type Stats } from '../game/run';
import { drawLiveIcon } from '../backpack/iconFx';
import { lightOf, swoosh } from '../ui/pixel/float';

/** the v5 palette (DESIGN-UI.md) */
export const K = {
  ink: '#0b1622', ink2: '#071018', teal0: '#0d2529', teal1: '#12333a', teal2: '#1d4f55', teal3: '#2f6e72',
  brassD: '#4a2c0c', brass0: '#8a5a24', brass1: '#c8913a', brass2: '#f2c66d', brassW: '#fff4c8',
  cream: '#f3e7c9', cream2: '#d9c59b', dim: '#9fb6b4', dim2: '#6f8c8c',
  kelp: '#5fae3f', kelpL: '#9be07a', coral: '#e0564a', coralL: '#ff9a84', sea: '#3d8fd6', seaL: '#8fd0ff',
};

export const KIND_LABEL: Record<string, string> = { tool: 'TOOL', trinket: 'TRINKET', ability: 'CORE', material: 'MATERIAL', weapon: 'WEAPON', armor: 'ARMOUR' };

/** the item's bounding footprint in cells */
export function footprint(id: string) {
  const d = getItem(id);
  return { w: Math.max(...d.shape.map((c) => c[0])) + 1, h: Math.max(...d.shape.map((c) => c[1])) + 1 };
}

/**
 * the display window (v6, painted 1x: panelArt.windowArt): a riveted, engraved brass bezel round dark water with light
 * shafts and a sand mound the model stands on; the rarity gem sits on the top rail. The content box is s x s from
 * (x, y); the bezel's outline sits 1 px outside it.
 */
export function modelWindow(ui: PixelUI, x: number, y: number, s: number, rarity?: string, hot = 0) {
  // v8h R10: no window box: the model floats in a soft pool of its rarity's light, a shadow under it
  x = Math.round(x); y = Math.round(y + ui.liftOff);
  const col = rarity ? (RARITY_COLOR[rarity as keyof typeof RARITY_COLOR] ?? rarity) : '#9ad8e8';
  const c = ui.ctx, cx = x + s / 2, cy = y + s / 2, a = ui.fadeAlpha;
  c.save();
  const g = c.createRadialGradient(cx, cy, 1, cx, cy, s * 0.55);
  g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.globalAlpha = a * (0.22 + 0.1 * hot + 0.05 * Math.sin(ui.t * 2));
  c.fillStyle = g; c.fillRect(x - s * 0.1, y - s * 0.1, s * 1.2, s * 1.2);
  c.globalAlpha = a * 0.45; c.fillStyle = '#000';
  c.beginPath(); c.ellipse(cx, y + s * 0.86, s * 0.3, s * 0.06, 0, 0, Math.PI * 2); c.fill();
  c.restore();
}

/** the item's footprint as a tiny cell diagram (k px per cell): bevelled cells, lit top / left, shaded bottom / right */
export function shapeGlyph(ui: PixelUI, id: string, x: number, y: number, k = 4, col = K.dim) {
  const d = getItem(id);
  for (const [cx, cy] of d.shape) {
    const X = x + cx * (k + 1), Y = y + cy * (k + 1);
    ui.fill(X, Y, k, k, col);
    ui.fill(X, Y, k, 1, '#ffffff', 0.4); ui.fill(X, Y + 1, 1, k - 1, '#ffffff', 0.2);
    ui.fill(X, Y + k - 1, k, 1, '#000000', 0.35); ui.fill(X + k - 1, Y + 1, 1, k - 2, '#000000', 0.22);
  }
  const f = footprint(id);
  return { w: f.w * (k + 1) - 1, h: f.h * (k + 1) - 1 };
}

export interface InfoOpts {
  level?: number;
  n?: number;
  /** set counts of what is packed now (set chips show progress toward the next tier) */
  counts?: Record<string, number>;
  /** the item is not packed: its sets would gain one when it is */
  loose?: boolean;
  /** false: only measure */
  draw?: boolean;
  /** cap the number of stat lines / recipes (small cards) */
  maxStats?: number;
  maxFuse?: number;
  /** skip the flavour line */
  noDesc?: boolean;
}

/** name (rarity colour, wraps) / RARITY KIND / footprint + stack. Returns the height used */
export function itemHead(ui: PixelUI, id: string, x: number, y: number, w: number, o: InfoOpts = {}): number {
  const d = getItem(id), lv = o.level ?? 1, draw = o.draw !== false;
  const name = d.name + (lv > 1 ? ` +${lv - 1}` : '');
  const tb = (s: string, yy: number, font: 'title' | 'body' | 'small', color: string, outline?: string) => draw ? ui.textBox(s, x, yy, w, { font, color, outline: outline ?? K.ink2 }) : ui.textBox(s, -9999, -9999, w, { font, color });
  let yy = y;
  yy += tb(name, yy, 'title', RARITY_COLOR[d.rarity]) + 2;
  const kind = `${d.rarity} ${KIND_LABEL[d.kind] ?? d.kind}`.toUpperCase();
  if (draw) ui.text(kind, x, yy, { font: 'small', color: K.dim, shadow: K.ink2 });
  yy += ui.lh('small') + 3;
  // the footprint diagram + cells / stack
  const k = Math.max(3, Math.min(5, Math.round(ui.cap('small') * 0.6)));
  const g = draw ? shapeGlyph(ui, id, x, yy, k, RARITY_COLOR[d.rarity]) : (() => { const f = footprint(id); return { w: f.w * (k + 1) - 1, h: f.h * (k + 1) - 1 }; })();
  const cap = stackCap(id);
  const cells = d.shape.length;
  const lab = `${cells} CELL${cells > 1 ? 'S' : ''}` + (cap > 1 ? `  ·  STACK ${o.n ?? 1}/${cap}` : '');
  if (draw) ui.text(lab, x + g.w + 6, yy + Math.max(0, Math.round((g.h - ui.cap('small')) / 2)), { font: 'small', color: cap > 1 && (o.n ?? 1) >= cap ? K.brass2 : K.cream2, shadow: K.ink2 });
  yy += Math.max(g.h, ui.cap('small')) + 2;
  return yy - y;
}

/**
 * stats, flavour, set chips and fuse recipes. Returns the height used. o.flow: text that starts above flow.y goes in
 * the narrower flow.x / flow.w column (beside a model window), the rest uses the full x / w.
 */
export function itemBody(ui: PixelUI, id: string, x: number, y: number, w: number, o: InfoOpts & { flow?: { y: number; x: number; w: number } } = {}): number {
  const d = getItem(id), lv = o.level ?? 1, draw = o.draw !== false;
  const col = (yy: number): [number, number] => (o.flow && yy < o.flow.y ? [o.flow.x, o.flow.w] : [x, w]);
  const tb = (s: string, yy: number, font: 'body' | 'small', color: string) => { const [bx, bw] = col(yy); return draw ? ui.textBox(s, bx, yy, bw, { font, color, shadow: K.ink2 }) : ui.textBox(s, -9999, -9999, bw, { font, color }); };
  let yy = y;
  const lines = statLines(id, lv).slice(0, o.maxStats ?? 8);
  for (const l of lines) yy += tb(l.text, yy, 'body', l.key === 'note' ? K.seaL : l.good ? K.kelpL : K.coralL) + 1;
  if (!o.noDesc && d.desc) { yy += 3; yy += tb(d.desc, yy, 'small', K.cream2); }
  // set chips: the set's colour pip, its name, packed / next tier
  const tags = (d.tags ?? []).filter((t) => SETS[t]);
  if (tags.length) {
    yy += 5;
    let [bx, bw] = col(yy), cx = bx;
    const ch = ui.lh('small') + 3;
    for (const t of tags) {
      const s = SETS[t], have = o.counts?.[t] ?? 0, next = s.tiers.find((q) => q.n > have)?.n ?? s.tiers[s.tiers.length - 1].n;
      const lab = s.name.toUpperCase(), cnt = `${have}/${next}` + (o.loose ? ' +1' : '');
      const cw = 9 + ui.measure(lab, 'small') + 5 + ui.measure(cnt, 'small') + 6;
      if (cx + cw > bx + bw && cx > bx) { yy += ch + 3; [bx, bw] = col(yy); cx = bx; }
      if (draw) {
        // v8h R10: no chip box: a little glowing gem in the set's colour and the floating name / count
        gem(ui, cx + 4, yy + ch / 2, 3.2, s.color);
        const tx = cx + 10 + ui.text(lab, cx + 10, yy + 2, { font: 'small', color: lightOf(s.color) }) + 4;
        ui.text(cnt, tx, yy + 2, { font: 'small', color: o.loose ? '#ffd77a' : '#f0e4c8' });
      }
      cx += cw + 4;
    }
    yy += ch + 2;
  }
  const recipes = recipesWith(id).filter((r) => ITEMS[r.a] && ITEMS[r.b] && ITEMS[r.out]).slice(0, o.maxFuse ?? 3);
  if (recipes.length) {
    yy += 5;
    const [lx] = col(yy);
    if (draw) ui.text('FUSES WITH', lx, yy, { font: 'small', color: K.brass2, shadow: K.ink2 });
    yy += ui.lh('small') + 1;
    const ic = Math.max(14, Math.round(ui.lh('body') * 1.15));
    for (const r of recipes) {
      const other = r.a === id ? r.b : r.a;
      const [fx, fw] = col(yy);
      if (draw) {
        ui.item(other, fx + 1, yy + 1, ic - 2, ic - 2);
        ui.text('+', fx + ic + 3, yy + Math.round((ic - ui.cap('small')) / 2), { font: 'small', color: K.dim, shadow: null });
        const ox = fx + ic + 10;
        ui.item(r.out, ox + 1, yy + 1, ic - 2, ic - 2);
        let name = '= ' + getItem(r.out).name;
        while (name.length > 4 && ui.measure(name, 'small') > fw - (ox + ic + 4 - fx)) name = name.slice(0, -2) + '…';
        ui.text(name, ox + ic + 4, yy + Math.round((ic - ui.cap('small')) / 2), { font: 'small', color: RARITY_COLOR[getItem(r.out).rarity], shadow: K.ink2 });
      }
      yy += ic + 2;
    }
  }
  return yy - y;
}

const PCT = new Set<keyof Stats>(['reelResist', 'pressureResist', 'armor', 'spellPower', 'summonPower', 'gadgetPower', 'crit', 'cdr']);
/** what the packed gear adds up to, as short lines (+1 heart, +20% crit), and the skills it deals */
export function buildLines(items: ItemInst[]): { stats: { text: string; good: boolean }[]; skills: string[] } {
  const placed = items.filter((i) => i.gx >= 0 && ITEMS[i.id]);
  const s = applyItems({ ...BASE_STATS, abilities: [], skills: [], sets: {}, gear: {} }, placed);
  const stats: { text: string; good: boolean }[] = [];
  for (const k of Object.keys(STAT_LABEL) as (keyof Stats)[]) {
    const diff = (s[k] as number) - (BASE_STATS[k] as number);
    if (Math.abs(diff) < 1e-6) continue;
    const [label, dec] = STAT_LABEL[k]!;
    let v: string;
    if (PCT.has(k)) v = `${Math.round(diff * 100)}%`;
    else if (k === 'maxHp' || k === 'biteHeal') { const h = diff / 2; v = `${Number.isInteger(h) ? h : h.toFixed(1)} ${Math.abs(h) === 1 ? 'heart' : 'hearts'}`; }
    else v = diff.toFixed(dec).replace(/\.?0+$/, '') || '0';
    stats.push({ text: `${diff > 0 ? '+' : ''}${v}${k === 'maxHp' || k === 'biteHeal' ? '' : ' ' + label}`, good: diff > 0 });
  }
  const skills = [...new Set(s.skills ?? [])].map((id) => SKILL_NAMES[id] ?? id);
  return { stats, skills };
}

/**
 * a set-bonus row: colour pip, NAME, tier pips (one per item up to the top tier, a gap at each threshold), and the
 * active tier's bonus (bright) or the next one (dim). hot: the hovered item carries this set. Returns its height.
 */
export function setRow(ui: PixelUI, s: SetState, x: number, y: number, w: number, o: { hot?: boolean; plus?: boolean; draw?: boolean } = {}): number {
  const draw = o.draw !== false;
  const top = s.tiers[s.tiers.length - 1]?.n ?? 6;
  const pip = 6, gap = 1;
  const pipsW = top * (pip + gap) + (s.tiers.length - 1) * 3;
  const act = [...s.tiers].reverse().find((t) => t.active), nxt = s.tiers.find((t) => !t.active);
  const line = act ? act.text : nxt ? `${nxt.n}: ${nxt.text}` : '';
  const lw = w - 10;
  const textH = ui.textBox(line, -9999, -9999, lw, { font: 'small' });
  const h = ui.lh('body') + textH + 1;
  if (!draw) return h;
  // v8h R10: no row box / square pips: a glowing gem, the floating name (a swoosh under it when hot), round pips
  if (o.hot) swoosh(ui.ctx, x + 8, x + 12 + ui.measure(s.name.toUpperCase(), 'body'), y + ui.cap('body') + 3 + ui.liftOff, 1, lightOf(s.color), ui.t, 1.5);
  gem(ui, x + 3, y + 5, 3.6, s.color);
  ui.text(s.name.toUpperCase(), x + 10, y, { font: 'body', color: s.tier ? lightOf(s.color) : '#f0e4c8', glow: s.tier ? s.color : undefined, glowA: 0.25 });
  // pips: filled up to the count, a gap after each tier threshold
  let px = x + w - pipsW;
  const blink = o.plus && Math.sin(ui.t * 8) > 0;
  for (let i = 1; i <= top; i++) {
    const on = i <= s.count, next = o.plus && i === s.count + 1;
    dot(ui, px + pip / 2, y + 5, pip / 2, on || (next && blink) ? s.color : null);
    px += pip + gap;
    if (s.tiers.some((t) => t.n === i) && i < top) px += 3;
  }
  ui.textBox(line, x + 10, y + ui.lh('body') + 1, lw, { font: 'small', color: act ? '#f0e4c8' : '#a8b4b0' });
  return h;
}

/** a brass name plate (the kit's engraved, riveted brass), sized to its text, text centred; returns its width */
export function brassPlate(ui: PixelUI, text: string, cx: number, y: number, o: { font?: 'title' | 'body' | 'small'; minW?: number; h?: number } = {}) {
  const font = o.font ?? 'title';
  const tw = ui.measure(text, font), w = Math.max(o.minW ?? 0, tw + 26), h = o.h ?? ui.cap(font) + 12;
  const x = Math.round(cx - w / 2);
  // v8h R10: no plate: the words FLOAT (bold gold, a gentle wave, a soft glow) where the plate used to sit
  ui.wave(text, x + w / 2, y + Math.round((h - ui.cap(font)) / 2), { font, color: '#ffd77a', align: 'center', glow: '#ffb84a', glowA: 0.18 }, font === 'title' ? 1 : 0.6);
  return w;
}

/** a model window with the item's live pixel icon in it (src/backpack/iconFx.ts), for screens without a 3D stage */
export function photoWindow(ui: PixelUI, id: string, level: number, x: number, y: number, s: number) {
  modelWindow(ui, x, y, s, getItem(id).rarity);
  const inner = s - 10;
  drawLiveIcon(ui, id, { x: x + 5, y: y + 4, w: inner, h: inner, level, key: `win${id}` });
}

/** v8h R10: a faceted gem (a diamond with a highlight and a soft glow), centred at (x, y) */
export function gem(ui: PixelUI, x: number, y: number, r: number, col: string) {
  const c = ui.ctx, a = ui.fadeAlpha;
  y += ui.liftOff;
  c.save();
  c.globalAlpha = a * 0.35; c.fillStyle = col; c.beginPath(); c.arc(x, y, r * 1.9, 0, Math.PI * 2); c.fill();
  c.globalAlpha = a;
  c.fillStyle = '#120a10'; c.beginPath(); c.moveTo(x, y - r - 1); c.lineTo(x + r + 1, y); c.lineTo(x, y + r + 1); c.lineTo(x - r - 1, y); c.closePath(); c.fill();
  c.fillStyle = col; c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.65)'; c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r * 0.5, y - r * 0.5); c.lineTo(x, y); c.lineTo(x - r * 0.5, y - r * 0.5); c.closePath(); c.fill();
  c.restore();
}
/** v8h R10: a round pip (filled in col with a highlight, or an empty ring), centred at (x, y) */
export function dot(ui: PixelUI, x: number, y: number, r: number, col: string | null) {
  const c = ui.ctx, a = ui.fadeAlpha;
  y += ui.liftOff;
  c.save(); c.globalAlpha = a;
  c.fillStyle = '#120a10'; c.beginPath(); c.arc(x, y, r + 0.8, 0, Math.PI * 2); c.fill();
  if (col) {
    c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.55)'; c.beginPath(); c.arc(x - r * 0.3, y - r * 0.3, r * 0.4, 0, Math.PI * 2); c.fill();
  } else { c.strokeStyle = 'rgba(200,220,215,0.45)'; c.lineWidth = 0.8; c.beginPath(); c.arc(x, y, r - 0.6, 0, Math.PI * 2); c.stroke(); }
  c.restore();
}
