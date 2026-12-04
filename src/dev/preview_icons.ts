// Icon contact sheet (?preview=icons): every v3 icon at 1x and 3x for art review, drawn into a plain 2D canvas
// at exact device pixels (no 3D, no post).
//   &set=items|small|hud|ui|cos|medals|all (default all)   &from=0&n=999   &cols=8   &bg=slate|leather|light
//   v8g I10: &set=items (forged item icons, &cell=32&k=2) | glyphs (stat / currency glyphs) | codex (creature
//   portraits) | posegrid (&id=cutlass: one item over a yaw x pitch grid) | live (the bag's live icons, animated, 3x)
import * as THREE from 'three';
import type { Game, Screen } from '../game/game';
import { ITEM_LIST, RARITY_COLOR, getItem } from '../game/items';
import { iconAt } from '../backpack/icons';
import { drawText } from '../ui/pixel/font';
import { hudArt, HUD_ART_NAMES } from '../ui/hudArt';
import { icon, ICON_NAMES } from '../ui/pixel/art';
import { cosmeticIcon, COSMETIC_ICON_IDS } from '../cosmetics/icons';
import { medal, MEDAL_EMBLEMS } from '../achievements/medals';
import { PixelUI } from '../ui/pixel/ui';
import { UiStage } from '../ui/obj/stage';
import { itemModel, hudModel, HUD_MODEL_NAMES } from '../backpack/models';
import { forgeObject } from '../backpack/iconForge';
import { photo } from '../ui/obj/studio';
import { buildFish } from '../fish';
import { GLYPHS, glyph } from '../ui/obj/glyphs';
import { codexEntries, codexPortrait } from '../ui/codex';
import { drawLiveIcon, iconPop } from '../backpack/iconFx';

const BG: Record<string, [string, string]> = { wood: ['#4a2f1e', '#553624'], slate: ['#232836', '#2a3040'], leather: ['#5a3420', '#6a3e26'], light: ['#d8d0c0', '#e4dccc'] };

/** ?preview=icons&set=models: every item as its lit 3D model, turning, on the UI stage (&rot=0 freezes them) */
function modelsScreen(game: Game, q: URLSearchParams): Screen {
  const ui = new PixelUI();
  const st = new UiStage();
  const ids = q.get('ids')?.split(',');
  const list = ids ? ITEM_LIST.filter((d) => ids.includes(d.id)) : ITEM_LIST.slice(Number(q.get('from') || 0), Number(q.get('from') || 0) + Number(q.get('n') || 999));
  const models = list.map((d) => ({ d, m: itemModel(d.id) }));
  const extra = HUD_MODEL_NAMES.map((n) => ({ n, m: hudModel(n) }));
  const scene = new THREE.Scene(); scene.background = new THREE.Color(q.get('bg') === 'light' ? '#c8b89a' : '#1c2230');
  const rot = q.get('rot') !== '0';
  let t = 0;
  return {
    name: 'models', scene, camera: new THREE.PerspectiveCamera(), underwater: false, overlays: [ui.layer],
    enter() {}, exit() {},
    resize(w, h) { ui.resize(w, h, game.renderer.getPixelRatio()); },
    update(dt) {
      t += dt;
      ui.begin(game.input, dt);
      st.attach(ui);
      const cell = Number(q.get('cell') || 30);
      let x = 6, y = 6, rowH = 0;
      for (const { d, m } of models) {
        const cw = Math.max(...d.shape.map((c) => c[0])) + 1, ch = Math.max(...d.shape.map((c) => c[1])) + 1;
        const w = Math.max(cw * cell, 54), h = ch * cell + 10;
        if (x + w > ui.w - 4) { x = 6; y += rowH + 2; rowH = 0; }
        ui.fill(x, y, w - 2, h, '#000000', 0.18);
        m.scale.setScalar(cell);
        m.rotation.set(0.25, rot ? Math.sin(t * 0.8 + x * 0.05) * 0.6 - 0.25 : -0.3, 0);
        st.put(m, x + (w - 2) / 2, y + (ch * cell) / 2 + 1, 40);
        ui.text(d.id, x + 2, y + h - 9, { font: 'small', color: m.userData.bespoke ? '#e8e0d0' : '#ff8a6a' });
        x += w; rowH = Math.max(rowH, h);
      }
      y += rowH + 6; x = 6;
      for (const { n, m } of extra) { m.scale.setScalar(cell); m.rotation.set(0.2, rot ? t : 0, 0); st.put(m, x + 25, y + cell / 2 + 2, 40); ui.text(n, x + 2, y + cell + 4, { font: 'small', color: '#e8e0d0' }); x += 56; }
      ui.end();
    },
  };
}

export default function make(game: Game): Screen {
  const q = new URLSearchParams(location.search);
  const set = q.get('set') || 'all';
  if (set === 'models') return modelsScreen(game, q);
  if (set === 'live') return liveScreen(game, q);
  const cols = Number(q.get('cols') || 8);
  const bg = BG[q.get('bg') || 'wood'] ?? BG.wood;
  const from = Number(q.get('from') || 0), cnt = Number(q.get('n') || 999);
  const ids = q.get('ids')?.split(',');
  const items = ids ? ITEM_LIST.filter((d) => ids.includes(d.id)) : ITEM_LIST.slice(from, from + cnt);
  const W = Math.max(1280, innerWidth);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = 12000;
  const x = cv.getContext('2d')!;
  x.imageSmoothingEnabled = false;
  x.fillStyle = '#181c26'; x.fillRect(0, 0, cv.width, cv.height);
  let y = 8;
  const head = (t: string) => { drawText(x, t, 10, y, { font: 'title', color: '#ffe8b0' }); y += 22; };
  const big = (c: HTMLCanvasElement, k: number) => { const o = document.createElement('canvas'); o.width = c.width * k; o.height = c.height * k; const ox = o.getContext('2d')!; ox.imageSmoothingEnabled = false; ox.drawImage(c, 0, 0, o.width, o.height); return o; };

  if (set === 'posegrid') {
    // pose tuning: one item over a yaw x pitch grid (&id=giantClam&cell=32&k=2&roll=0&spin=0&zoom=1)
    const id = q.get('id') || 'cutlass', d = getItem(id), cell = Number(q.get('cell') || 32), k = Number(q.get('k') || 2);
    const cw = Math.max(...d.shape.map((c) => c[0])) + 1, chh = Math.max(...d.shape.map((c) => c[1])) + 1;
    head(`POSE GRID ${id}: yaw across (-1.2 .. 0.8), pitch down (-0.2 .. 1.0)`);
    let yy = y;
    for (let pi = 0; pi < 7; pi++) {
      let xx = 10, rowH = 0;
      for (let yi = 0; yi < 11; yi++) {
        const yaw = -1.2 + yi * 0.2, pitch = -0.2 + pi * 0.2;
        const c = forgeObject(itemModel(id), cw * cell, chh * cell, { pose: { yaw, pitch, roll: Number(q.get('roll') || 0), spin: Number(q.get('spin') || 0), zoom: Number(q.get('zoom') || 1) } });
        if (!c) continue;
        const ck = big(c, k);
        x.fillStyle = (pi + yi) % 2 ? bg[0] : bg[1]; x.fillRect(xx, yy, ck.width + 6, ck.height + 16);
        x.drawImage(ck, xx + 3, yy + 3);
        drawText(x, `${yaw.toFixed(1)} ${pitch.toFixed(1)}`, xx + 3, yy + ck.height + 4, { font: 'small', color: '#e8d8b0' });
        xx += ck.width + 8; rowH = Math.max(rowH, ck.height + 18);
      }
      yy += rowH;
    }
    y = yy + 10;
  }
  if (set === 'all' || set === 'items') {
    // v8g I10: the forged icons at their native size and at an integer zoom, on a painted-wood ground
    const cell = Number(q.get('cell') || 32), k = Number(q.get('k') || 2);
    head(`ITEMS  (${items.length})  forged at ${cell} px per cell, 1x and ${k}x`);
    let cx = 10, rowH = 0, n = 0;
    for (const d of items) {
      const ic = iconAt(getItem(d.id), 1, cell);
      const icK = big(ic, k);
      const tw = Math.max(118, ic.width + icK.width + 14), th = icK.height + 18;
      if (cx + tw > W - 6) { cx = 10; y += rowH + 2; rowH = 0; }
      x.fillStyle = n++ % 2 ? bg[0] : bg[1]; x.fillRect(cx, y, tw, th);
      x.drawImage(ic, cx + 4, y + 4);
      x.drawImage(icK, cx + 8 + ic.width, y + 4);
      drawText(x, d.id, cx + 4, y + th - 11, { font: 'small', color: RARITY_COLOR[d.rarity] });
      cx += tw + 2; rowH = Math.max(rowH, th);
    }
    y += rowH + 10;
  }
  if (set === 'all' || set === 'glyphs') {
    // v8g I10: the hand-authored glyphs (stats, currencies) at 1x, 2x and 4x
    head(`GLYPHS  (${Object.keys(GLYPHS).length})  hand-authored, auto selective outline; 1x, 2x, 4x`);
    let cx = 10, n = 0;
    for (const name of Object.keys(GLYPHS)) {
      const g = glyph(name), g2 = big(g, 2), g4 = big(g, 4);
      const tw = g.width + g2.width + g4.width + 22, th = 4 * 14 + 18;
      if (cx + tw > W - 6) { cx = 10; y += th + 2; }
      x.fillStyle = n++ % 2 ? bg[0] : bg[1]; x.fillRect(cx, y, tw, th);
      x.drawImage(g, cx + 4, y + 4); x.drawImage(g2, cx + 10 + g.width, y + 4); x.drawImage(g4, cx + 16 + g.width + g2.width, y + 4);
      drawText(x, name, cx + 4, y + th - 11, { font: 'small', color: '#e8d8b0' });
      cx += tw + 2;
    }
    y += 4 * 14 + 30;
  }
  if (set === 'all' || set === 'codex') {
    // v8g I10: codex portraits forged in beauty mode at the book's two sizes (grid 38 x 25, page 230 x 141), 1x
    // &ck=fish|giant|boss picks a tab, &cn= how many
    const ck = q.get('ck') as Parameters<typeof codexEntries>[0] | null;
    const list = codexEntries(ck ?? undefined).slice(0, Number(q.get('cn') || 12));
    head(`CODEX PORTRAITS  (${list.length})  forged at 38 x 25 (2x) and 230 x 141 (1x)`);
    let cx = 10, rowH = 0, n = 0;
    for (const e of list) {
      const a = codexPortrait(e.id, 38, 25), b = codexPortrait(e.id, 230, 141);
      if (!a || !b) continue;
      const ph = q.get('photo') && e.kind === 'fish' ? photo(buildFish(e.id, 3).group, 230, 141, { yaw: -0.55, pitch: 0.12, fill: 0.88, ss: 2 }) : null;
      const a2 = big(a, 2), tw = a2.width + b.width + 14 + (ph ? 236 : 0), th = b.height + 18;
      if (cx + tw > W - 6) { cx = 10; y += rowH + 2; rowH = 0; }
      x.fillStyle = n++ % 2 ? bg[0] : bg[1]; x.fillRect(cx, y, tw, th);
      x.drawImage(a2, cx + 4, y + 4); x.drawImage(b, cx + 10 + a2.width, y + 4);
      if (ph) x.drawImage(ph, cx + 16 + a2.width + b.width, y + 4);
      drawText(x, e.id, cx + 4, y + th - 11, { font: 'small', color: '#e8d8b0' });
      cx += tw + 2; rowH = Math.max(rowH, th);
    }
    y += rowH + 10;
  }
  if (set === 'all' || set === 'small') {
    head('SMALL SIZES  (the same designs re-rasterised: 16 px and 24 px per cell, 1x and 2x)');
    let cx = 10, rowH = 0;
    for (const d of items) {
      const a = iconAt(getItem(d.id), 1, 16), b = iconAt(getItem(d.id), 1, 24);
      if (!a || !b) continue;
      const w = a.width + b.width + a.width * 2 + 24;
      if (cx + w > W - 10) { cx = 10; y += rowH + 4; rowH = 0; }
      x.fillStyle = bg[0]; x.fillRect(cx - 2, y - 2, w, Math.max(b.height, a.height * 2) + 4);
      x.drawImage(a, cx, y); x.drawImage(b, cx + a.width + 6, y); x.drawImage(big(a, 2), cx + a.width + b.width + 12, y);
      cx += w + 6; rowH = Math.max(rowH, b.height, a.height * 2);
    }
    y += rowH + 16;
  }
  if (set === 'all' || set === 'hud') {
    head('HUD ART  (1x, 3x)');
    let cx = 10, rowH = 0;
    for (const n of HUD_ART_NAMES) {
      const c = hudArt(n), c3 = big(c, 3);
      const w = c.width + c3.width + 14;
      if (cx + w > W - 10) { cx = 10; y += rowH + 6; rowH = 0; }
      x.fillStyle = bg[0]; x.fillRect(cx - 2, y - 2, w, c3.height + 16);
      x.drawImage(c, cx, y); x.drawImage(c3, cx + c.width + 6, y);
      drawText(x, n, cx, y + c3.height + 3, { font: 'small', color: '#c8c0b0' });
      cx += Math.max(w, n.length * 6) + 8; rowH = Math.max(rowH, c3.height + 16);
    }
    y += rowH + 16;
  }
  if (set === 'all' || set === 'ui') {
    head('UI ICONS  (1x, 3x)');
    let cx = 10, rowH = 0;
    for (const n of ICON_NAMES) {
      const c = icon(n), c3 = big(c, 3);
      const w = c.width + c3.width + 14;
      if (cx + w > W - 10) { cx = 10; y += rowH + 6; rowH = 0; }
      x.fillStyle = bg[0]; x.fillRect(cx - 2, y - 2, w, c3.height + 16);
      x.drawImage(c, cx, y); x.drawImage(c3, cx + c.width + 6, y);
      drawText(x, n, cx, y + c3.height + 3, { font: 'small', color: '#c8c0b0' });
      cx += Math.max(w, n.length * 6) + 8; rowH = Math.max(rowH, c3.height + 16);
    }
    y += rowH + 16;
  }
  const strip = (title: string, list: { name: string; c: HTMLCanvasElement }[]) => {
    head(title);
    let cx = 10, rowH = 0;
    for (const { name, c } of list) {
      const c3 = big(c, 3);
      const w = Math.max(c.width + c3.width + 14, name.length * 6 + 4);
      if (cx + w > W - 10) { cx = 10; y += rowH + 6; rowH = 0; }
      x.fillStyle = bg[0]; x.fillRect(cx - 2, y - 2, w, c3.height + 16);
      x.drawImage(c, cx, y); x.drawImage(c3, cx + c.width + 6, y);
      drawText(x, name, cx, y + c3.height + 3, { font: 'small', color: '#c8c0b0' });
      cx += w + 6; rowH = Math.max(rowH, c3.height + 16);
    }
    y += rowH + 16;
  };
  if (set === 'all' || set === 'cos') strip('COSMETICS  (32 px design shown at 24 and 3x)', COSMETIC_ICON_IDS.map((id) => ({ name: id, c: cosmeticIcon(id, 24) })));
  if (set === 'all' || set === 'medals') strip('ACHIEVEMENT MEDALS  (gold / silver / bronze / locked)', MEDAL_EMBLEMS.flatMap((e, i) => [{ name: e, c: medal(e, (['gold', 'silver', 'bronze'] as const)[i % 3]) }, ...(i < 3 ? [{ name: 'locked', c: medal(e, 'gold', true) }] : [])]));
  extraSections.forEach((f) => { if (set === 'all' || set === f.set) { head(f.title); y = f.draw(x, 10, y, W - 20, bg, big) + 16; } });

  const out = document.createElement('canvas');
  out.width = W; out.height = y + 10;
  out.getContext('2d')!.drawImage(cv, 0, 0);
  out.style.cssText = `position:absolute;left:0;top:0;z-index:10;image-rendering:pixelated;width:${W / devicePixelRatio}px;height:${out.height / devicePixelRatio}px`;
  document.body.style.overflow = 'auto';
  document.body.appendChild(out);
  return { name: 'icons', scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), underwater: false, enter() {}, exit() {}, update() { void game; } };
}

/** more sections registered by other icon sets (cosmetics, medals, blueprints) */
export const extraSections: { set: string; title: string; draw: (x: CanvasRenderingContext2D, x0: number, y: number, w: number, bg: [string, string], big: (c: HTMLCanvasElement, k: number) => HTMLCanvasElement) => number }[] = [];

/** ?preview=icons&set=live: the live icons of the bag (bob, glint, rarity halo, hover pop) animated at 3x on wood */
function liveScreen(game: Game, q: URLSearchParams): Screen {
  const k = Number(q.get('k') || 2);
  const ids = (q.get('ids') ?? 'cutlass,copperOre,pearl,giantClam,sandDollar,sunHat,jellySprings,kelpWrap').split(',').filter((id) => ITEM_LIST.some((d) => d.id === id));
  const extra = ITEM_LIST.filter((d) => d.rarity === 'epic' || d.rarity === 'legendary').slice(0, 6).map((d) => d.id);
  const list = [...ids, ...extra];
  const CELL = 34, UW = Math.floor(Math.min(innerWidth, 1280) / k);
  // a simple flow layout of footprints
  let fx = 6, fy = 20, rowH = 0;
  const boxes = list.map((id, i) => {
    const d = getItem(id), cw = Math.max(...d.shape.map((c) => c[0])) + 1, ch = Math.max(...d.shape.map((c) => c[1])) + 1;
    if (fx + cw * CELL > UW - 6) { fx = 6; fy += rowH + 8; rowH = 0; }
    const b = { id, i, cw, ch, X: fx, Y: fy };
    fx += cw * CELL + 8; rowH = Math.max(rowH, ch * CELL);
    return b;
  });
  const UH = fy + rowH + 10;
  const ui = new PixelUI({ fixed: [UW, UH] });
  const out = document.createElement('canvas');
  out.width = UW * k; out.height = UH * k;
  out.style.cssText = `position:absolute;left:0;top:0;z-index:10;image-rendering:pixelated;width:${out.width / devicePixelRatio}px;height:${out.height / devicePixelRatio}px`;
  document.body.appendChild(out);
  const ox = out.getContext('2d')!;
  ox.imageSmoothingEnabled = false;
  let t = 0;
  return {
    name: 'icons-live', scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), underwater: false, enter() {}, exit() { out.remove(); },
    update(dt: number) {
      void game;
      t += dt;
      ui.begin(null, dt);
      ui.fill(0, 0, UW, UH, '#4a2f1e');
      ui.text('LIVE ICONS: idle bob, glint, rarity halo; one hovered at a time; a pop every 3 s', 6, 6, { font: 'small', color: '#ffe8b0' });
      const hovI = Math.floor(t / 1.6) % boxes.length;
      if (Math.floor((t - dt) / 3) !== Math.floor(t / 3)) iconPop(`live${(Math.floor(t / 3) * 3) % boxes.length}`);
      for (const b of boxes) {
        const { X, Y } = b;
        for (let j = 0; j < b.ch; j++) for (let i2 = 0; i2 < b.cw; i2++) { ui.fill(X + i2 * CELL, Y + j * CELL, CELL - 1, CELL - 1, (i2 + j) % 2 ? '#553624' : '#5e3c28'); }
        drawLiveIcon(ui, b.id, { x: X, y: Y, w: b.cw * CELL, h: b.ch * CELL, cell: CELL - 2, key: `live${b.i}`, hover: b.i === hovI, t });
      }
      ui.end();
      ox.clearRect(0, 0, out.width, out.height);
      ox.drawImage(ui.cv, 0, 0, out.width, out.height);
    },
  };
}
