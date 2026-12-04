// The RUN SUMMARY (v6 scene, v8g wood board): the end of every journey as a SCENE, then an elegant board.
//
//   LOST AT SEA   the death moment: deep water in hue-shifted bands, light shafts that fade away as the blobfish SINKS
//                 into the dark, eyes shut, its straw hat drifting off; marine snow falls. The board rises out of the
//                 silt beside it: an oak frame round sea-stained boards, the title in cream paint.
//   SURFACED      celebratory: sunlit shallows and dancing shafts; the blobfish rises, the board (sea-stained boards,
//                 the title in ochre paint) drops in on two ropes, flecks fly
//   SENT HOME     celebratory, postal: twilight teal; the board on walnut
//   (BACK HOME    the quit variant: walnut too)
//
// Every variant: the stats count up in sunk wells, the loot that made it home sits on oak display shelves (two when
// there is room) in a dark window (real 3D models; an empty clam shell and one friendly line when nothing came home), then a big CONTINUE.
//
//   const card = new RunSummaryCard({ result: 'lost', depth: 182, distance: 940, time: 412, floors: 3,
//                                     kills: { fish: 31, giants: 2 }, loot: ['amethyst'], pearls: 37, record: true });
//   each frame inside ui.begin()/end():  if (card.draw(ui, dt) === 'continue') goHome();
//   (pass { stage, planes } of a Hud already on that PixelUI so the models share its lights)
//
// CONTINUE is the only exit: its button, Enter, Space, Esc or a click anywhere once the stats have landed.
import * as THREE from 'three';
import type { PixelUI } from './pixel/ui';
import { ITEMS, RARITY_COLOR, getItem } from '../game/items';
import { audio } from '../audio/audio';
import { UiStage, PlanePool } from './obj/stage';
import { itemModel } from '../backpack/models';
import { pixelize, ramp } from './obj/pixtex';
import { PAL, plate, bigText, bigMeasure, GLYPH, solid, caustics, Px, hash } from './obj/plates';
import { woodFrame, woodWell, woodCached, stud, type Inset } from './pixel/wood';
import { uiDensity } from './pixel/hd';
import { clamProp } from './obj/clam';
import { hudArt } from './hudArt';
import { BlobModel } from '../player/blobModel';
import { retro } from '../gfx/retro';

export interface RunSummary {
  result: 'extracted' | 'surfaced' | 'lost' | 'quit';
  /** deepest metre reached */
  depth: number;
  /** metres travelled away from home (the journey) */
  distance?: number;
  /** seconds */
  time?: number;
  floors?: number;
  kills?: { fish: number; giants: number };
  /** item ids that made it home (sent by post or carried up) */
  loot?: string[];
  pearls?: number;
  /** a new depth / distance record */
  record?: boolean;
  /** what ended it ("Taken by the Fisherman") */
  cause?: string;
}

type Variant = 'lost' | 'surfaced' | 'mail' | 'quit';
interface Look {
  word: string; line: string;
  /** the board's wood, the title's inlay (fill, cut / outline), the stat values' inlay */
  wood: string; title: string; titleCut: string; value: string; label: string;
  /** the scene: water bands top -> bottom, the shafts' light, the seabed */
  sea: string[]; shaft: string; bed: string; bedDark: string;
}
const LOOKS: Record<Variant, Look> = {
  lost: {
    word: 'LOST AT SEA', line: 'Your pack sank with you. What you mailed home is safe.',
    wood: '#7a6e5c', title: '#f0ebe0', titleCut: '#a8a294', value: '#efe8d8', label: '#c4bba4',
    sea: ['#1d4a5a', '#183e50', '#143446', '#102a3c', '#0c2232', '#091a28', '#06131e', '#040d16'], shaft: '#9fe0ff', bed: '#3a3a3a', bedDark: '#1a1a20',
  },
  surfaced: {
    word: 'SURFACED', line: 'You swam all the way back up. Everything came home.',
    wood: '#a8642a', title: '#fff3c8', titleCut: '#d8a245', value: '#fff0c8', label: '#e0bc6a',
    sea: ['#8ae0f0', '#5ac8e0', '#3ab0d0', '#2a98c0', '#2284b0', '#1a70a0', '#165e8e', '#124e7c'], shaft: '#ffffff', bed: '#e8d0a0', bedDark: '#b89a68',
  },
  mail: {
    word: 'SENT HOME', line: 'The manatee carried it all home.',
    wood: '#8a6a48', title: '#fff3c8', titleCut: '#d8a245', value: '#f8f0d8', label: '#e0bc6a',
    sea: ['#3a9aa0', '#2e8890', '#26787e', '#1f686e', '#1a5a60', '#164c52', '#123e44', '#0e3238'], shaft: '#d8fff0', bed: '#c8aa7a', bedDark: '#8a6a48',
  },
  quit: {
    word: 'BACK HOME', line: 'You headed home early.',
    wood: '#8a6a48', title: '#fff3c8', titleCut: '#d8a245', value: '#f8f0d8', label: '#e0bc6a',
    sea: ['#3a8aa8', '#2e7898', '#266888', '#1f5a78', '#1a4e6a', '#16425c', '#12384e', '#0e2e42'], shaft: '#d8f4ff', bed: '#c8aa7a', bedDark: '#8a6a48',
  },
};
const VAR_OF: Record<RunSummary['result'], Variant> = { lost: 'lost', surfaced: 'surfaced', extracted: 'mail', quit: 'quit' };

interface Tile { key: string; label: string; value: number; fmt: (v: number) => string; glyph: HTMLCanvasElement; sub?: string; badge?: string }

/** the soft body the summary's blobfish is driven with: still, with a slow breath */
const STILL = { t: 0, disp(_a: number, out: { x: number; y: number }) { out.x = 0; out.y = 0; return out; } };

export class RunSummaryCard {
  t = 0;
  private v: Variant;
  private L: Look;
  private landed = 0;
  private ticked: Record<string, number> = {};
  private carvedN = 0;
  private ownStage: UiStage | null = null;
  private ownPlanes: PlanePool | null = null;
  private models: THREE.Object3D[] = [];
  private emptyProp: THREE.Object3D | null = null;
  private loot: string[];
  private blob: BlobModel | null = null;
  private hat: THREE.Object3D | null = null;
  private hatV = new THREE.Vector3(); private hatR = new THREE.Euler(); private hatS = 1;
  private chips: { x: number; y: number; vx: number; vy: number; t: number; c: string }[] = [];
  private puffs: { x: number; y: number; t: number; r: number }[] = [];
  private vel = new THREE.Vector2();
  constructor(public s: RunSummary) {
    this.loot = (s.loot ?? []).filter((id) => ITEMS[id]);
    this.v = VAR_OF[s.result];
    this.L = LOOKS[this.v];
  }

  /** draw the card; returns 'continue' on the frame the player dismisses it */
  draw(ui: PixelUI, dt: number, o: { stage?: UiStage; planes?: PlanePool } = {}): 'continue' | null {
    this.t += dt;
    const s = this.s, t = this.t, L = this.L, lost = this.v === 'lost';
    // the 3D pieces need a stage and plates under them: a Hud's (shares its lights), else our own on this canvas
    let stage = o.stage, planes = o.planes;
    if (!stage || !planes) {
      if (!this.ownStage) { this.ownStage = new UiStage(); this.ownPlanes = new PlanePool(this.ownStage); }
      stage = this.ownStage; planes = this.ownPlanes!;
      stage.attach(ui); planes.begin();
      stage.ui.scale.setScalar(1);
    }
    if (Math.floor(t * 2) !== Math.floor((t - dt) * 2)) pixelize(stage.ui);
    const kk = stage.ui.scale.x || 1;
    ui.block(0, 0, ui.w, ui.h);
    const fadeIn = Math.min(1, t * 2.5);

    // ------------------------------------------------ the scene behind
    planes.draw(seaBackdrop(ui.w, ui.h, this.v), 0, 0, { w: ui.w, h: ui.h, alpha: fadeIn });
    // light shafts from the surface: they sway, and on a death they fade away as the blobfish sinks into the dark
    const shaftA = lost ? Math.max(0, 1 - t / 2.8) * 0.55 : 0.45 + 0.12 * Math.sin(t * 0.9);
    if (shaftA > 0.01) for (let i = 0; i < 4; i++) {
      const sx = ui.w * (0.12 + i * 0.24) + Math.sin(t * 0.4 + i * 1.7) * 14;
      planes.draw(shaftCanvas(L.shaft, 46 + (i % 2) * 18, ui.h), Math.round(sx), 0, { alpha: shaftA * fadeIn * (0.6 + 0.4 * Math.sin(t * 1.3 + i * 2.1)) });
    }
    // the dark closing in (a death): an ink veil thickening over the water
    if (lost) planes.draw(solid('#02060a'), 0, 0, { w: ui.w, h: ui.h, alpha: Math.min(0.55, t * 0.2) });
    planes.drawTiled(caustics(), 0, 0, ui.w, ui.h * 0.7, { tile: 160, ox: t * 0.012, oy: t * 0.008, alpha: (lost ? Math.max(0, 0.07 - t * 0.025) : 0.08) * fadeIn });
    // marine snow drifting down (a death) / sparkling motes rising (a win)
    for (let i = 0; i < 26; i++) {
      const lane = (i * 97.31) % ui.w, sp = 8 + (i % 5) * 3;
      const yy = lost ? ((t * sp + i * 41) % (ui.h + 10)) - 5 : ui.h - ((t * sp * 1.4 + i * 41) % (ui.h + 10)) + 5;
      const xx = lane + Math.sin(t * 0.7 + i) * 4;
      planes.draw(solid(lost ? '#a8c0c8' : '#ffffff'), Math.round(xx), Math.round(yy), { w: 1 + (i % 3 === 0 ? 1 : 0), h: 1, alpha: (lost ? 0.5 : 0.7) * fadeIn });
    }

    // ------------------------------------------------ the board's place
    const W = Math.min(ui.w - 110, 500), H = Math.min(ui.h - 28, 300);
    const bx0 = Math.round((ui.w - W) / 2 + 26), byRest = Math.round((ui.h - H) / 2) + 2;
    // lost: it heaves up out of the silt; the others drop in on gold cords and swing to rest
    const appear = lost ? 1.5 : 0.7;
    const k = Math.max(0, Math.min(1, (t - appear) / (lost ? 0.85 : 0.4)));
    const settle = lost ? 1 - (1 - k) ** 3 + Math.sin(Math.min(1, k) * Math.PI) * 0.04 : 1 - (1 - k) ** 2;
    const swing = lost ? 0 : Math.sin(t * 1.3) * Math.max(0, 1 - (t - appear) * 0.4) * 2 + Math.sin(t * 0.9) * 0.5;
    const bx = Math.round(bx0 + swing);
    const by = lost ? Math.round(byRest + (1 - settle) * (H + 40)) : Math.round(byRest - (1 - settle) * (byRest + H + 10));
    if (k >= 1 && this.landed === 0) {
      this.landed = 1;
      audio.play('thud_heavy1', { vol: 0.55, dry: true });
      audio.play(lost ? 'k_bong' : this.v === 'surfaced' ? 'jin_record' : 'jin_good', { vol: 0.4, dry: true });
      if (lost) for (let i = 0; i < 14; i++) this.puffs.push({ x: bx + 10 + (i / 13) * (W - 20), y: byRest + H - 4, t: -i * 0.02, r: 6 + (i % 4) * 3 });
      // a win: a burst of gold-leaf flecks and sea sparkles off the board as it lands
      else for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; this.chips.push({ x: bx + W / 2 + Math.cos(a) * 60, y: byRest + 40 + Math.sin(a) * 14, vx: Math.cos(a) * (90 + (i % 5) * 30), vy: -120 - (i % 7) * 25, t: -0.0, c: i % 3 === 0 ? '#ffffff' : this.v === 'surfaced' ? '#f2c66d' : i % 3 === 1 ? '#e0564a' : '#8ac8ff' }); }
    }
    const ba = k > 0 ? 1 : 0;

    // ------------------------------------------------ the blobfish
    this.drawBlob(ui, dt, stage, planes, kk, bx0, byRest, W, H);

    // ------------------------------------------------ the board
    if (ba > 0) {
      if (!lost) for (const rx of [bx + 44, bx + W - 50]) ropeDown(ui, rx, by + 3);
      planes.draw(nameboard(W, H, this.v), bx, by, { shadow: 5 });
    }
    // the silt the board heaves up (a death): sand puffs rolling out along its foot
    for (const p of this.puffs) {
      p.t += dt; if (p.t < 0) continue;
      const a = Math.max(0, 1 - p.t / 1.2), r = p.r * (0.6 + p.t * 0.9);
      silt(ui, p.x, p.y - p.t * 6, r, a * 0.8);
    }
    this.puffs = this.puffs.filter((p) => p.t < 1.2);
    if (ba <= 0) { this.hideModels(); return null; }
    const T0 = appear + (lost ? 0.85 : 0.4);

    // ------------------------------------------------ the title, carved letter by letter
    const word = L.word, cap = 24;
    const tw = bigMeasure(ui, word, { cap, outline: null, shadow: null });
    const tyy = by + 20;
    const letters = [...word];
    let lx = bx + W / 2 - tw / 2;
    letters.forEach((ch, i) => {
      const lt = t - T0 - 0.1 - i * 0.06;
      const w2 = bigMeasure(ui, ch === ' ' ? 'I' : ch, { cap, outline: null, shadow: null });
      if (lt > 0 && ch !== ' ') {
        if (i + 1 > this.carvedN) { this.carvedN = i + 1; this.chipBurst(lx + w2 / 2, tyy + cap / 2, '#e8c468'); if (i % 2 === 0) audio.play('k_tick1', { vol: 0.16, dry: true, rate: 0.6 + i * 0.03 }); }
        const pop = Math.max(0, 1 - lt * 8);
        carve(ui, ch, lx, tyy - pop * 3, cap, L, Math.min(1, lt * 10));
      }
      lx += ch === ' ' ? w2 * 0.7 : w2;
    });
    // the wood chips the carving throws off
    for (const c of this.chips) {
      c.t += dt; c.vy += dt * 160; c.vx *= 1 - dt * 1.5; c.x += c.vx * dt + Math.sin(c.t * 9 + c.vx) * 0.3; c.y += c.vy * dt;
      const life = lost ? 0.6 : 1.4, a = Math.max(0, 1 - c.t / life), tw = Math.floor(c.t * 12 + c.vx) % 2 === 0;
      ui.fill(Math.round(c.x), Math.round(c.y), tw ? 2 : 1, tw ? 1 : 2, c.c, a); ui.fill(Math.round(c.x) + (tw ? 0 : 1), Math.round(c.y) + 1, 1, 1, ramp(c.c)[1], a);
    }
    this.chips = this.chips.filter((c) => c.t < (lost ? 0.6 : 1.4));
    // sea-glass gems / gold studs either side of the title once it is cut
    const titleEnd = T0 + 0.1 + letters.length * 0.06, titleDone = t - titleEnd;
    if (titleDone > 0) for (const gx of [bx + W / 2 - tw / 2 - 18, lx + 10]) ui.img(stud(7, !lost), gx - 4, tyy + cap / 2 - 5, { alpha: Math.min(1, titleDone * 4) });
    // the cause / the line under it, carved small
    const la = Math.min(1, Math.max(0, (titleDone - 0.05) * 4));
    carvedLine(ui, s.cause ?? L.line, bx + W / 2, by + 52, la, L);

    // ------------------------------------------------ the stats, inlaid in carved recesses, counting up in turn
    const tiles: Tile[] = [{ key: 'depth', label: 'DEEPEST', value: Math.round(s.depth), fmt: (v) => `-${v} M`, glyph: GLYPH.down(), sub: s.floors ? `${s.floors} STAGE${s.floors > 1 ? 'S' : ''}` : undefined, badge: s.record ? 'NEW RECORD' : undefined }];
    if (s.distance !== undefined) tiles.push({ key: 'far', label: 'FROM HOME', value: Math.round(s.distance), fmt: (v) => `${v} M`, glyph: GLYPH.house() });
    if (s.time !== undefined) tiles.push({ key: 'time', label: 'TIME', value: Math.round(s.time), fmt: (v) => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`, glyph: GLYPH.clock() });
    if (s.kills) tiles.push({ key: 'kills', label: 'FISH BEATEN', value: s.kills.fish, fmt: (v) => String(v), glyph: GLYPH.fish(), sub: s.kills.giants ? `+ ${s.kills.giants} GIANT${s.kills.giants > 1 ? 'S' : ''}` : undefined });
    if (s.pearls !== undefined) tiles.push({ key: 'pearls', label: 'PEARLS', value: s.pearls, fmt: (v) => String(v), glyph: hudArt('pearl') });
    const lx0 = bx + 30, rx0 = bx + W - 30, ty = by + 68, th = 60, gap = 5;
    const colW = Math.floor((rx0 - lx0 + gap) / tiles.length);
    tiles.forEach((tl, i) => {
      const t0 = titleEnd + 0.25 + i * 0.2, kk2 = Math.min(1, Math.max(0, (t - t0) / 0.7));
      const ta = Math.min(1, Math.max(0, (t - t0) * 6));
      const cx = lx0 + i * colW, cw = colW - gap;
      // the recess is cut first (it pops in), then the value counts up
      if (t > t0 - 0.12) planes.draw(recess(cw, th, this.v), cx, ty, { alpha: Math.min(1, (t - t0 + 0.12) * 8) });
      if (ta <= 0) return;
      const v = Math.round(tl.value * (1 - (1 - kk2) ** 3));
      if (v !== this.ticked[tl.key] && kk2 < 1 && Math.floor(t * 30) !== Math.floor((t - dt) * 30)) audio.play('k_tick1', { vol: 0.12, dry: true, rate: 0.8 + kk2 * 0.7 });
      if (kk2 >= 1 && this.ticked[tl.key] !== tl.value) audio.play('k_tick2', { vol: 0.3, dry: true });
      this.ticked[tl.key] = v;
      // the label with its glyph (the glyph steps back to 1x, then out, when the recess is narrow)
      const g = tl.glyph, tw0 = ui.measure(tl.label, 'small'), lyy = ty + 7;
      const gs = g.width * 2 + 4 + tw0 <= cw - 10 ? 2 : g.width + 3 + tw0 <= cw - 8 ? 1 : 0;
      const lw = (gs ? g.width * gs + 4 : 0) + tw0;
      const gx0 = Math.round(cx + cw / 2 - lw / 2);
      if (gs) ui.img(g, gx0, lyy + Math.round(ui.cap('small') / 2 - g.height * gs / 2), { w: g.width * gs, h: g.height * gs, alpha: ta });
      ui.text(tl.label, gx0 + (gs ? g.width * gs + 4 : 0), lyy, { font: 'small', color: L.label, shadow: '#0a0604', alpha: ta });
      const land = kk2 >= 1 ? Math.max(0, 1 - (t - t0 - 0.7) * 5) : 0;
      const vs = tl.fmt(v), vcap = bigMeasure(ui, tl.fmt(tl.value), { cap: 18 }) > cw - 8 ? 14 : 18;
      bigText(ui, vs, cx + cw / 2, ty + 23 + (18 - vcap) / 2 - Math.round(land * 2), { cap: vcap, color: land > 0 ? '#ffffff' : L.value, color2: lost ? '#c8bca0' : undefined, outline: '#140a04', shadow: '#000000', align: 'center', alpha: ta });
      if (tl.badge && kk2 >= 1) {
        // the record: a red wax seal under the number, pressed in with a bounce
        const bw = Math.min(cw - 2, ui.measure(tl.badge, 'small') + 18), bxx = Math.round(cx + cw / 2 - bw / 2), byy = ty + 44;
        const pulse = Math.max(0, 1 - (t - t0 - 0.7) * 2);
        planes.draw(plate(bw, 13, 'ribbon', { rim: '#b8342c' }), bxx, byy - Math.round(pulse * 2));
        ui.img(GLYPH.star(), bxx + 4, byy + 3 - Math.round(pulse * 2));
        ui.text(tl.badge, bxx + 14, byy + 3 - Math.round(pulse * 2), { font: 'small', color: '#fff0e0', shadow: '#3a0a08' });
      } else if (tl.sub) ui.text(tl.sub, cx + cw / 2, ty + 45, { font: 'small', color: L.label, shadow: '#0a0604', align: 'center', alpha: ta });
    });

    // ------------------------------------------------ MADE IT HOME: a window of dark water set into the board
    const T2 = titleEnd + 0.35 + tiles.length * 0.2 + 0.3;
    const wy = ty + th + 17, wh = Math.max(50, by + H - 50 - wy);
    const sa = Math.min(1, Math.max(0, (t - T2) * 4));
    planes.draw(plate(rx0 - lx0 + 8, wh + 8, 'brass'), lx0 - 4, wy - 4, { alpha: sa });
    planes.draw(plate(rx0 - lx0, wh, 'well', { face: '#123a44' }), lx0, wy, { alpha: sa });
    // oak display shelves across the window (two when it is tall enough: a little cabinet), each lit along its
    // front edge, with a dark gap under it where the next shelf's shadow falls
    const loot = this.loot;
    const shelves = loot.length > 1 && wh >= 100 ? 2 : 1, rowH = Math.floor(wh / shelves);
    const shelfY = (r: number) => (r === shelves - 1 ? wy + wh : wy + (r + 1) * rowH) - 9;
    for (let r = 0; r < shelves; r++) {
      const sy = shelfY(r);
      planes.draw(solid('#7f4a36'), lx0 + 2, sy, { w: rx0 - lx0 - 4, h: 7, alpha: sa });
      planes.draw(solid('#e1b674'), lx0 + 2, sy, { w: rx0 - lx0 - 4, h: 1, alpha: sa });
      planes.draw(solid('#4a2729'), lx0 + 2, sy + 5, { w: rx0 - lx0 - 4, h: 1, alpha: sa });
      if (r < shelves - 1) planes.draw(solid('#0b1a22'), lx0 + 2, sy + 7, { w: rx0 - lx0 - 4, h: 2, alpha: sa * 0.6 });
      // iron brackets under each end
      for (const bxk of [lx0 + 10, rx0 - 14]) { planes.draw(solid('#2b1d22'), bxk, sy + 7, { w: 4, h: 2, alpha: sa }); planes.draw(solid('#2b1d22'), bxk + 1, sy + 9, { w: 2, h: 1, alpha: sa }); }
    }
    const lbl = loot.length ? `MADE IT HOME - ${loot.length} THING${loot.length > 1 ? 'S' : ''}` : 'MADE IT HOME';
    const pw = ui.measure(lbl, 'small') + 28;
    planes.draw(plate(pw, 18, 'brass'), lx0 + 10, wy - 13, { alpha: sa });
    ui.text(lbl, lx0 + 24, wy - 13 + Math.round((18 - ui.cap('small')) / 2), { font: 'small', color: '#2a1608', shadow: null, alpha: sa });
    const floorY = wy + wh - 8;
    if (loot.length) {
      const slot = 56, per = Math.max(1, Math.floor((rx0 - lx0 - 10) / slot)), cap = per * shelves;
      const shown = loot.slice(0, loot.length > cap ? cap - 1 : cap);
      while (this.models.length < shown.length) { const m = itemModel(shown[this.models.length]); stage.ui.add(m); this.models.push(m); }
      // fill the shelves evenly, top first
      const perRow = Math.ceil((shown.length + (loot.length > shown.length ? 1 : 0)) / shelves);
      const size = Math.min(slot - 12, rowH - 18);
      shown.forEach((id, i) => {
        const m = this.models[i];
        const r = Math.floor(i / perRow), c = i % perRow, nRow = Math.min(perRow, shown.length - r * perRow + (loot.length > shown.length && r === shelves - 1 ? 1 : 0));
        const fy = shelfY(r) + 1;
        const x0 = (lx0 + rx0) / 2 - (nRow * slot) / 2 + slot / 2;
        const k3 = Math.min(1, Math.max(0, (t - T2 - 0.15 - i * 0.07) * 4));
        m.visible = k3 > 0;
        if (!m.visible) return;
        const d = getItem(id);
        const cw = Math.max(...d.shape.map((cc) => cc[0])) + 1, ch = Math.max(...d.shape.map((cc) => cc[1])) + 1;
        const sink = (1 - k3) ** 2 * (rowH * 0.6), bob = Math.sin(t * 1.4 + i * 0.9) * 2;
        m.scale.setScalar((size / Math.max(cw, ch) / kk) * (0.75 + 0.25 * k3));
        m.rotation.set(0.15, -0.5 + Math.sin(t * 0.7 + i) * 0.5, Math.sin(t * 1.1 + i) * 0.08);
        stage.put(m, (x0 + c * slot) / kk, (fy - size / 2 - 3 - sink + bob) / kk, 60);
        if (k3 > 0.9) seaGlass(ui, x0 + c * slot - 3, fy - 1, RARITY_COLOR[d.rarity], true);
        if (k3 > 0 && k3 < 0.25 && !this.ticked['m' + i]) { this.ticked['m' + i] = 1; audio.play('k_drop2', { vol: 0.2, dry: true, rate: 0.9 + i * 0.03 }); }
      });
      for (let i = shown.length; i < this.models.length; i++) this.models[i].visible = false;
      if (loot.length > shown.length) {
        const r = shelves - 1, nRow = shown.length - r * perRow + 1;
        const x0 = (lx0 + rx0) / 2 - (nRow * slot) / 2 + slot / 2;
        bigText(ui, `+${loot.length - shown.length}`, x0 + (nRow - 1) * slot, shelfY(r) - 25, { cap: 12, color: PAL.cream, alpha: sa, align: 'center' });
      }
    } else {
      // the empty state: an empty clam shell on the sand and one friendly line
      if (!this.emptyProp) { this.emptyProp = clampEmpty(); stage.ui.add(this.emptyProp); }
      this.emptyProp.visible = sa > 0;
      this.emptyProp.scale.setScalar(40 / kk);
      this.emptyProp.rotation.set(0.1, 0.4 + Math.sin(t * 0.8) * 0.15, 0);
      stage.put(this.emptyProp, (lx0 + 40) / kk, (floorY - 12 + Math.sin(t * 1.2)) / kk, 60);
      ui.text('Nothing made it home this time.', lx0 + 74, floorY - 32, { font: 'body', color: PAL.cream, alpha: sa });
      ui.text('Mail loot with the manatee: it stays safe even if you sink.', lx0 + 74, floorY - 32 + ui.lh('body'), { font: 'small', color: PAL.dim, alpha: sa });
    }
    // ------------------------------------------------ CONTINUE
    const T3 = T2 + 0.35;
    const ready = t > T3 + 0.1;
    const bw = 200, bh = 28, bxx = Math.round(bx + W / 2 - bw / 2), byy = by + H - bh - 14;
    const bba = Math.min(1, Math.max(0, (t - T3) * 5));
    let go = false;
    if (bba > 0) {
      go = ui.button('runsum:continue', 'CONTINUE', bxx, byy, bw, bh, { style: 'green', key: 'Enter', disabled: !ready, font: 'title' });
    }
    // impatient? a press during the reveal jumps straight to the finished card (the next press continues)
    if (!ready && t > 0.6 && (ui.input?.keyHit('Enter') || ui.input?.keyHit('Space') || ui.input?.keyHit('Escape') || ui.pressed)) this.t = Math.max(this.t, T3 + 0.12);
    if (ready && (go || ui.input?.keyHit('Space') || ui.input?.keyHit('Escape') || (ui.pressed && !ui.hover(bxx, byy, bw, bh)))) {
      for (const m of this.models) m.removeFromParent();
      this.emptyProp?.removeFromParent();
      this.blob?.root.removeFromParent(); this.hat?.removeFromParent();
      this.ownStage?.detach();
      return 'continue';
    }
    return null;
  }

  private hideModels() { for (const m of this.models) m.visible = false; if (this.emptyProp) this.emptyProp.visible = false; }

  private chipBurst(x: number, y: number, wood: string) {
    const W = ramp(wood);
    for (let i = 0; i < 6; i++) this.chips.push({ x: x + (i - 2.5) * 2, y, vx: (i - 2.5) * 22, vy: -40 - (i % 3) * 18, t: 0, c: W[4 + (i % 2)] });
  }

  /** the blobfish of the scene: sinking dead (its hat drifting off) or rising / bobbing happily */
  private drawBlob(ui: PixelUI, dt: number, stage: UiStage, planes: PlanePool, kk: number, bx0: number, byRest: number, W: number, H: number) {
    const t = this.t, lost = this.v === 'lost';
    if (!this.blob) {
      try {
        const m = new BlobModel({ weapon: 'toothpick', armor: 'none', hat: 'kasa', back: 'none' });
        m.weaponVisible = false;
        m.play(lost ? 'idle' : 'cheer');
        m.root.traverse((ob) => { const me = ob as THREE.Mesh; if (!me.isMesh) return; for (const mt of Array.isArray(me.material) ? me.material : [me.material]) retro(mt, { snap: 0 }); });
        m.root.userData.noPixel = true;
        this.blob = m;
      } catch (e) { console.warn('[summary] blob failed', e); }
    }
    const m = this.blob;
    if (!m) return;
    // the path (UI px): a death sinks from the top into the dark beside the board and settles on the seabed; a win
    // rises from below to bob beside the board near the light
    const restX = Math.max(26, bx0 - 30), restY = lost ? ui.h - 36 : byRest + 46;
    const startX = ui.w * 0.42, startY = lost ? -30 : ui.h + 40;
    const k = Math.min(1, t / (lost ? 2.9 : 1.6));
    const e = lost ? 1 - (1 - k) ** 2 : 1 - (1 - k) ** 3;
    const sway = lost ? Math.sin(t * 1.3) * 18 * (1 - k) : Math.sin(t * 2.2) * 3;
    const x = startX + (restX - startX) * e + sway;
    const y = startY + (restY - startY) * e + (lost ? 0 : Math.sin(t * 2.6) * 3);
    const size = lost ? 34 + 6 * k : 36;
    m.root.scale.setScalar(size / kk);
    // tumbling as it sinks, lying on its side at rest; a win faces out, cheering
    if (lost) { m.root.rotation.set(0, -0.62 + Math.sin(t * 0.6) * 0.35 * (1 - k), (1 - k) * Math.sin(t * 0.9) * 0.7 + k * 0.55); m.setExpression('dead'); m.bloat = 0.4 + k * 0.6; }
    else { m.root.rotation.set(0, -0.62, Math.sin(t * 2.2) * 0.08); m.setExpression('cheer'); }
    if (lost && k >= 1 && !this.ticked.rest) { this.ticked.rest = 1; audio.play('k_drop2', { vol: 0.25, dry: true, rate: 0.6 }); for (let i = 0; i < 6; i++) this.puffs.push({ x: x - 16 + i * 6, y: y + 14, t: -i * 0.03, r: 5 }); }
    STILL.t = t;
    m.update(dt, { sb: STILL, swim: lost ? 0 : 0.6, time: t, vel: this.vel });
    stage.put(m.root, x / kk, y / kk, 120);
    m.root.visible = true;
    // the hat drifts off (a death): it lifts away from the head, tumbling slowly up and aside
    if (lost && t > 0.7 && !this.hat && m.parts.hat) {
      const h = m.parts.hat.root;
      m.root.updateMatrixWorld(true);
      stage.ui.attach(h);
      // (the model no longer drives it: its gear pop-in would reset the scale every frame)
      delete m.parts.hat;
      h.userData.noPixel = true;
      this.hat = h; this.hatV.set(-16, 30, 0); this.hatR.copy(h.rotation); this.hatS = h.scale.x;
    }
    if (this.hat) {
      const h = this.hat;
      this.hatV.y = Math.max(5, this.hatV.y - dt * 4); this.hatV.x *= 1 - dt * 0.4;
      h.position.x += (this.hatV.x + Math.sin(t * 1.6) * 10) * dt / kk;
      h.position.y += this.hatV.y * dt / kk;
      // a lazy rocking tumble (never flipping over), shrinking a little as it drifts off into the distance
      h.rotation.z = this.hatR.z + Math.sin(t * 0.9) * 0.5; h.rotation.x = this.hatR.x + Math.sin(t * 0.6) * 0.35;
      h.scale.setScalar(this.hatS * Math.max(0.6, 1 - (t - 0.7) * 0.08));
      h.visible = -h.position.y * kk > -30;
    }
    // bubbles leaving it: a stream while it sinks (thinning out), a happy trail when it rises
    const n = lost ? Math.round(10 * Math.max(0, 1 - t / 3.5)) + 1 : 6;
    for (let i = 0; i < n; i++) {
      const ph = (t * (0.5 + (i % 3) * 0.12) + i * 0.37) % 1;
      const bxx = x + 6 + Math.sin(t * 3 + i * 1.3) * 3 + (i % 2) * 4, byy = y - 8 - ph * (lost ? 70 : 50);
      const g = i % 3 === 0 ? GLYPH.bubble() : GLYPH.bubbleS();
      planes.draw(g, Math.round(bxx), Math.round(byy), { alpha: (1 - ph) * 0.85, z: -200 });
    }
  }
}

// ------------------------------------------------------------------ painted pieces
/** the sea behind: hue-shifted bands with wavy stepped edges, a seabed silhouette (rocks, a wreck's ribs) */
const seaCache = new Map<string, HTMLCanvasElement>();
function seaBackdrop(w: number, h: number, v: Variant): HTMLCanvasElement {
  const key = `${w}|${h}|${v}`;
  let c = seaCache.get(key);
  if (c) return c;
  const L = LOOKS[v], p = new Px(w, h), S = L.sea;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const f = (y + Math.round(Math.sin(x * 0.045 + y * 0.01) * 3 + Math.sin(x * 0.013) * 4)) / h;
    const i = Math.max(0, Math.min(S.length - 1, Math.floor(f * S.length)));
    p.set(x, y, S[i]);
  }
  // the surface (a win): a glittering wavy line of light along the top
  if (v !== 'lost') for (let x = 0; x < w; x++) { const yy = 4 + Math.round(Math.sin(x * 0.09) * 2 + Math.sin(x * 0.031) * 2); p.set(x, yy, '#ffffff'); p.set(x, yy + 1, ramp(S[0])[4]); if (x % 7 < 3) p.set(x, yy - 1, '#e8fcff'); }
  // the seabed: a sand profile, rocks with lit tops and a sunken wreck's ribs on a death
  const B = ramp(L.bed), D = ramp(L.bedDark);
  const bedY = (x: number) => Math.round(h - 18 - Math.sin(x * 0.02) * 5 - Math.sin(x * 0.057 + 1) * 3);
  for (let x = 0; x < w; x++) { const by = bedY(x); for (let y = by; y < h; y++) p.set(x, y, y === by ? B[4] : y < by + 3 ? B[3] : (x + y) % 9 === 0 ? B[1] : B[2]); }
  for (const [rx, rw, rh] of [[0.08, 34, 18], [0.3, 22, 12], [0.7, 40, 22], [0.92, 26, 14]] as [number, number, number][]) {
    const cx = Math.round(rx * w);
    for (let dx = -rw; dx <= rw; dx++) { const top = Math.round(rh * Math.sqrt(Math.max(0, 1 - (dx / rw) ** 2))); const base = bedY(cx + dx) + 3; for (let k = 0; k < top; k++) p.set(cx + dx, base - k, k === top - 1 ? D[4] : k > top - 4 ? D[3] : dx > rw * 0.3 ? D[1] : D[2]); }
  }
  if (v === 'lost') {
    // the wreck: a broken hull's ribs curving out of the sand, dark against the deep
    for (let r = 0; r < 5; r++) {
      const rx = Math.round(w * 0.55 + r * 16);
      for (let k = 0; k < 40 - r * 4; k++) { const xx = rx + Math.round(Math.sin(k * 0.05) * 10), yy = bedY(rx) + 2 - k; p.set(xx, yy, D[1]); p.set(xx + 1, yy, D[0]); p.set(xx + 2, yy, D[0]); }
    }
  }
  c = p.done();
  seaCache.set(key, c);
  return c;
}
/** a light shaft: a slanted beam in three translucent bands, fading toward the bottom (stepped, not smooth) */
const shaftCache = new Map<string, HTMLCanvasElement>();
function shaftCanvas(col: string, w: number, h: number): HTMLCanvasElement {
  const key = `${col}|${w}|${h}`;
  let c = shaftCache.get(key);
  if (c) return c;
  const p = new Px(w + Math.round(h * 0.35), h);
  for (let y = 0; y < h; y++) {
    const off = Math.round(y * 0.35), fade = 1 - y / h, a = Math.round(fade * 4) / 4;
    for (let x = 0; x < w; x++) {
      const e = Math.min(x, w - 1 - x) / (w / 2);
      const al = e < 0.25 ? 18 : e < 0.6 ? 34 : 52;
      p.set(x + off, y, col, Math.round(al * a));
    }
  }
  c = p.done();
  shaftCache.set(key, c);
  return c;
}
/** a little sand puff (silt) on the UI canvas */
function silt(ui: PixelUI, x: number, y: number, r: number, a: number) {
  const R = Math.max(2, Math.round(r));
  for (let dy = -R; dy <= R; dy++) { const wd = Math.round(Math.sqrt(R * R - dy * dy)); ui.fill(Math.round(x - wd), Math.round(y + dy), wd * 2, 1, dy < -R / 3 ? '#d8c8a0' : '#b8a47a', a * (dy < 0 ? 0.6 : 0.8)); }
}
/** a slim gold cord from the top of the screen down to y */
function ropeDown(ui: PixelUI, rx: number, y: number) {
  ui.fill(rx + 1, -2, 2, y + 2, '#1e0e04', 0.85); ui.fill(rx + 1, -2, 1, y + 2, '#d8b060');
  ui.fill(rx, y - 2, 4, 3, '#1e0e04'); ui.fill(rx + 1, y - 2, 2, 2, '#f0d48a');
}

/** a title letter in gold leaf (ivory-silver for a loss) */
function carve(ui: PixelUI, ch: string, x: number, y: number, cap: number, L: Look, a: number) {
  bigText(ui, ch, x, y, { cap, color: L.title, color2: L.titleCut, outline: '#140804', shadow: '#000000', align: 'left', alpha: a });
}
/** a line of small text under the title, centred */
function carvedLine(ui: PixelUI, str: string, x: number, y: number, alpha: number, L: Look) {
  void L;
  ui.text(str, x, y, { font: 'body', color: '#e8dcc0', shadow: '#0a0402', align: 'center', alpha });
}
/** a rounded piece of sea glass (a pebble of the colour, frosted rim, a glint) */
function seaGlass(ui: PixelUI, x: number, y: number, col: string, small = false) {
  const R = ramp(col);
  x = Math.round(x); y = Math.round(y);
  if (small) { ui.fill(x + 1, y, 4, 4, PAL.ink2); ui.fill(x, y + 1, 6, 2, PAL.ink2); ui.fill(x + 1, y + 1, 4, 2, R[3]); ui.fill(x + 1, y + 1, 2, 1, R[5]); return; }
  const rows = ['...kkkkk...', '.kkfffffkk.', 'kffllllllfk', 'kfllwlllllk', 'kflllllllmk', 'kfmmmmmmmmk', '.kmmddddmk.', '..kkkkkkk..'];
  const pal: Record<string, string> = { k: PAL.ink2, f: R[4], l: R[3], m: R[2], d: R[1], w: '#ffffff' };
  rows.forEach((r, yy) => { for (let i = 0; i < r.length; i++) { const c = pal[r[i]]; if (c) ui.fill(x + i, y + yy + 1, 1, 1, c); } });
}
function clampEmpty() { const g = clamProp('empty'); return g; }

/** a stat's recess: a cubby cut into the board, in the board's boards */
function recess(w: number, h: number, v: Variant): HTMLCanvasElement {
  return woodCached(`rsRecess|${w}|${h}|${v}`, () => woodWell(w, h, LINING[v] === 'sea' ? 'sea' : 'walnut'));
}

const LINING: Record<Variant, Inset> = { lost: 'sea', surfaced: 'sea', mail: 'walnut', quit: 'walnut' };
/** the summary's board: oak beams with iron straps round stained boards (sea-stained for a voyage at sea) */
function nameboard(w: number, h: number, v: Variant): HTMLCanvasElement {
  return woodCached(`rsBoard|${w}|${h}|${v}`, () => woodFrame(w, h, { inset: LINING[v], pad: [10, 10, 10, 10], seed: v.length * 17 + 3, lash: v === 'surfaced' }));
}
