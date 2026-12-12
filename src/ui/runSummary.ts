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
import { pixelShadeAll, ramp } from './obj/pixtex';
import { PAL, plate, bigText, bigMeasure, GLYPH, solid, caustics, Px, hash } from './obj/plates';
import { woodFrame, woodWell, woodCached, stud, type Inset } from './pixel/wood';
import { uiDensity } from './pixel/hd';
import { clamProp } from './obj/clam';
import { itemTurntable, propTurntable, drawTurntable, type Turntable } from './obj/icon3d';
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
    word: 'WASHED BACK HOME', line: 'Your pack sank with you. What you mailed home is safe.',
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

interface Tile { key: string; label: string; value: number; fmt: (v: number) => string; glyph: Turntable; sub?: string; badge?: string }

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
    if (Math.floor(t * 2) !== Math.floor((t - dt) * 2)) pixelShadeAll(stage.ui);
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

    // ------------------------------------------------ v8h R10: SIMPLE. No board, no wells, no shelves: a few lines of
    // floating text fade in one by one beside the blobfish (the result, where you got to, how long, what you beat),
    // the loot that came home as live turning 3D models, then the options as floating words.
    const W = Math.min(ui.w - 110, 500), H = Math.min(ui.h - 28, 300);
    const bx0 = Math.round((ui.w - W) / 2 + 26), byRest = Math.round((ui.h - H) / 2) + 2;
    this.drawBlob(ui, dt, stage, planes, kk, bx0, byRest, W, H);
    for (const p of this.puffs) {
      p.t += dt; if (p.t < 0) continue;
      const a = Math.max(0, 1 - p.t / 1.2), r = p.r * (0.6 + p.t * 0.9);
      silt(ui, p.x, p.y - p.t * 6, r, a * 0.8);
    }
    this.puffs = this.puffs.filter((p) => p.t < 1.2);
    const T0 = lost ? 1.3 : 0.7, STEP = 0.42;
    const cx = Math.round(bx0 + W / 2 + 10);
    const head = lost ? '#e4d8cc' : this.v === 'surfaced' ? '#ffd77a' : '#9cf0e0';
    // one line's fade: alpha and the little rise it comes in on; a soft tick as it lands
    const lineK = (i: number) => {
      const k = Math.max(0, Math.min(1, (t - T0 - i * STEP) * 2.6));
      if (k > 0 && !this.ticked['l' + i]) { this.ticked['l' + i] = 1; audio.play(i === 0 ? (lost ? 'k_bong' : 'jin_good') : 'k_tick2', { vol: i === 0 ? 0.3 : 0.18, dry: true, rate: i === 0 ? (lost ? 0.7 : 1) : 0.8 + i * 0.06 }); }
      return k;
    };
    const ease = (k: number) => 1 - (1 - k) ** 3;
    let y = byRest + 16, li = 0;
    // the result, big and floating
    {
      const k = lineK(li++);
      if (k > 0) ui.wave(L.word, cx, y + (1 - ease(k)) * 8, { font: 'title', color: head, align: 'center', scale: 1.7, alpha: k, glow: lost ? undefined : head, glowA: 0.25 }, 1.2);
      y += Math.round(ui.lh('title') * 1.7) + 2;
      const k2 = lineK(li++);
      if (k2 > 0) ui.text(s.cause ?? L.line, cx, y + (1 - ease(k2)) * 6, { font: 'body', color: '#cfc4b0', align: 'center', alpha: k2 });
      y += ui.lh('body') + 12;
    }
    // the stat lines: a little live 3D glyph, the words, the number counting up as the line lands
    const clock = (v: number) => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`;
    const stat: { g: Turntable; text: (k: number) => string; extra?: string }[] = [];
    stat.push({ g: itemTurntable('leadSinker'), text: (k) => `${s.floors ? `Floor ${s.floors},  ` : ''}${Math.round(s.depth * k)} m down`, extra: s.record ? 'new record!' : undefined });
    if (s.time !== undefined) stat.push({ g: itemTurntable('clockworkHeart'), text: (k) => `${clock((s.time ?? 0) * k)} under the waves` });
    if (s.kills) stat.push({ g: itemTurntable('luckyLure'), text: (k) => `${Math.round(s.kills!.fish * k)} fish beaten${s.kills!.giants ? `,  ${s.kills!.giants} giant${s.kills!.giants > 1 ? 's' : ''}` : ''}` });
    if (s.pearls !== undefined) stat.push({ g: propTurntable('pearlCoin', 72), text: (k) => `${Math.round(s.pearls! * k)} pearls` });
    for (const st of stat) {
      const k = lineK(li++);
      if (k > 0) {
        const cnt = Math.min(1, Math.max(0, (t - T0 - (li - 1) * STEP) / 0.6)), str = st.text(1 - (1 - cnt) ** 3);
        const tw = ui.measure(st.text(1), 'body') + (st.extra ? ui.measure(st.extra, 'small') + 8 : 0), gs = 16;
        const x0 = Math.round(cx - (tw + gs + 6) / 2), yy = y + (1 - ease(k)) * 6;
        drawTurntable(ui.ctx, st.g, x0, yy - 3 + ui.liftOff, gs, gs, { t: t + li, turn: 0.5, alpha: k, popAge: t - T0 - (li - 1) * STEP });
        ui.text(str, x0 + gs + 6, yy, { font: 'body', color: '#f4ead2', alpha: k });
        if (st.extra && cnt >= 1) ui.text(st.extra, x0 + gs + 6 + ui.measure(st.text(1), 'body') + 8, yy + 2, { font: 'small', color: '#ffb48a', alpha: k, glow: '#ff6a4a', glowA: 0.3 + 0.2 * Math.sin(t * 4) });
      }
      y += ui.lh('body') + 5;
    }
    // what came home: the loot as live 3D models, popping in one by one (hover: its name)
    y += 8;
    const loot = this.loot;
    {
      const k = lineK(li++);
      const label = loot.length ? `${loot.length} thing${loot.length > 1 ? 's' : ''} made it home` : 'Nothing made it home this time.';
      if (k > 0) ui.text(label, cx, y + (1 - ease(k)) * 6, { font: 'body', color: loot.length ? '#ffd77a' : '#cfc4b0', align: 'center', alpha: k });
      y += ui.lh('body') + 4;
      if (!loot.length && k > 0) { ui.text('Mail loot with the manatee: it stays safe even if you sink.', cx, y, { font: 'small', color: '#a8b8b4', align: 'center', alpha: k }); y += ui.lh('small'); }
    }
    const TL = T0 + li * STEP;
    if (loot.length) {
      const sz = 34, gap = 6, per = Math.max(1, Math.floor((W - 20) / (sz + gap))), cap = per * 2;
      const shown = loot.slice(0, loot.length > cap ? cap - 1 : cap);
      const rowsN = Math.ceil((shown.length + (loot.length > shown.length ? 1 : 0)) / per);
      for (let r = 0; r < rowsN; r++) {
        const n = Math.min(per, shown.length - r * per + (r === rowsN - 1 && loot.length > shown.length ? 1 : 0));
        const x0 = cx - (n * (sz + gap) - gap) / 2;
        for (let c = 0; c < n; c++) {
          const i = r * per + c, xx = x0 + c * (sz + gap), yy = y + r * (sz + gap);
          const age = t - TL - i * 0.08;
          if (age <= 0) continue;
          if (!this.ticked['m' + i]) { this.ticked['m' + i] = 1; audio.play('k_drop2', { vol: 0.16, dry: true, rate: 0.9 + i * 0.03 }); }
          if (i >= shown.length) { ui.text(`+${loot.length - shown.length}`, xx + sz / 2, yy + sz / 2 - 5, { font: 'title', color: '#f0e4c8', align: 'center', alpha: Math.min(1, age * 4) }); continue; }
          const id = shown[i], hov = ui.hover(xx, yy, sz, sz);
          drawTurntable(ui.ctx, itemTurntable(id), xx, yy + ui.liftOff + Math.sin(t * 1.4 + i * 0.9) * 1.5, sz, sz, { t: t + i * 0.4, alpha: Math.min(1, age * 4), popAge: age, hover: hov ? 1 : 0 });
          if (hov) ui.tooltip([{ text: getItem(id).name, font: 'title', color: RARITY_COLOR[getItem(id).rarity] }], { kind: 'dark', maxW: 180 });
        }
      }
      y += rowsN * (sz + gap);
    }
    // ------------------------------------------------ the options: floating words
    const T3 = TL + Math.min(loot.length, 12) * 0.08 + 0.3;
    const ready = t > T3 + 0.1;
    const bw = 180, bh = 26, bxx = Math.round(cx - bw / 2), byy = Math.min(ui.h - bh - 10, Math.round(y + 10));
    let go = false;
    if (t > T3) go = ui.button('runsum:continue', 'CONTINUE', bxx, byy, bw, bh, { style: 'green', key: 'Enter', disabled: !ready, font: 'title' });
    // impatient? a press during the reveal jumps straight to the finished summary (the next press continues)
    if (!ready && t > 0.6 && (ui.input?.keyHit('Enter') || ui.input?.keyHit('Space') || ui.input?.keyHit('Escape') || ui.pressed)) this.t = Math.max(this.t, T3 + 0.12);
    if (ready && (go || ui.input?.keyHit('Space') || ui.input?.keyHit('Escape') || (ui.pressed && !ui.hover(bxx, byy, bw, bh)))) {
      this.blob?.root.removeFromParent(); this.hat?.removeFromParent();
      this.ownStage?.detach();
      return 'continue';
    }
    return null;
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
