// The ending (v8e): the first time a run surfaces past its last boss, the voyage is over. A modal over the live home
// (like the result card): the camera drifts slowly round the lamplit house, four short epilogue pages on oak
// frames with parchment insets (each turned over like a page), THE END over a rope divider with the voyage in numbers,
// then the credits roll over the darkened room, and RETURN TO TITLE. Click / tap / Space / Enter turns a page (they
// also turn by themselves); Esc skips to the end card. Nothing here can strand the player: every stage times out.
//
//   game.register(new EndingScreen(game, hideout)); game.go('hideout', {}); game.openModal('ending', result);
//   ending.onDone = () => game.go('title', {});           (flow wires it; META.endingSeen is set when it opens)
import * as THREE from 'three';
import type { Game, Screen } from '../game/game';
import type { HideoutScreen } from '../hideout/screen';
import type { TouchSpec } from '../ui/touch';
import { PixelUI } from '../ui/pixel/ui';
import { woodCached, woodFrame, ropeDivider, WOOD_TEXT } from '../ui/pixel/wood';
import { KIT } from '../ui/pixel/skins';
import { LINES, LH } from '../title/pages';
import { META, saveMeta } from '../meta/meta';
import { audio } from '../audio/audio';
import { clamp01 } from '../core/math';

interface Page { head: string; text: string }
const PAGES: Page[] = [
  { head: 'THE SURFACE', text: 'Bubble came up into the light with a pack full of the sea\'s lost things, and for a while just floated there, blinking at the sky.' },
  { head: 'HOME', text: 'Down below, a little stone house had its lamps lit again. Mr. Crab called it "adequate". From Mr. Crab, that is a parade.' },
  { head: 'THE LANTERN', text: 'Bubble hung a lantern in the window, turned up bright, for anyone out there still finding their way home.' },
  { head: 'THE DEEP', text: 'The trawlers still come. The deep still goes on further than anyone has swum. But the toothpick is sharp, and the hat fits.' },
];
const INK = '#3a2412', INK_HEAD = '#6a3a12';
type Stage = 'in' | 'pages' | 'end' | 'roll' | 'done';

export class EndingScreen implements Screen {
  name = 'ending';
  underwater = false;
  ui = new PixelUI({ targetH: 240 });
  /** where to go when it is over (flow: the title) */
  onDone?: () => void;
  private stage: Stage = 'in';
  private t = 0;
  private st = 0;
  private page = 0;
  private yaw = 0;
  private stats: [string, string][] = [];
  constructor(private game: Game, private hideout: HideoutScreen) {}
  get scene(): THREE.Scene { return this.hideout.scene; }
  get camera(): THREE.PerspectiveCamera { return this.hideout.camera; }
  get overlays() { return [this.ui.layer]; }
  touch(): TouchSpec | null { return null; }
  resize(w: number, h: number) { this.ui.resize(w, h, this.game.renderer.getPixelRatio()); this.hideout.resize(w, h); }

  enter(data?: unknown) {
    const r = (data ?? {}) as { maxDepth?: number; floor?: number; kills?: number; tally?: { time?: number } };
    this.t = 0; this.st = 0; this.page = 0; this.stage = 'in';
    this.yaw = this.hideout.rig.user.yaw;
    const time = r.tally?.time ?? 0;
    this.stats = [
      ['DEEPEST DIVE', `${Math.round(Math.max(r.maxDepth ?? 0, META.records?.maxDepth ?? 0))} M`],
      ['THIS VOYAGE', `${r.floor ?? 1} FLOORS · ${r.kills ?? 0} FOES · ${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`],
      ['RUNS', `${META.runs} DIVED · ${META.wins} SURFACED`],
    ];
    META.endingSeen = true; saveMeta();
    this.ui.drawCursor = true;
    this.hideout.ui.drawCursor = false;
    this.hideout.hush();
    audio.music('mu_aquarium', 3);
    audio.play('jin_legend', { vol: 0.55, dry: true });
  }
  exit() { this.hideout.ui.drawCursor = true; this.hideout.rig.shot = null; }

  private go(s: Stage) { this.stage = s; this.st = 0; if (s === 'end') audio.play('bell', { vol: 0.35, dry: true }); }

  update(dt: number) {
    this.t += dt; this.st += dt;
    const inp = this.game.input, ui = this.ui;
    // a slow drift round the lamplit room
    this.yaw += dt * 0.035;
    const u = this.hideout.rig.user;
    this.hideout.rig.shot = { target: this.hideout.hero.root.position.clone().lerp(u.target, 0.5).setY(0.8), yaw: this.yaw, pitch: 0.5, dist: 17, fov: 22 };
    ui.begin(inp, dt);
    const adv = this.st > 0.9 && (ui.pressed || inp.keyHit('Space') || inp.keyHit('Enter'));
    if (inp.keyHit('Escape') && this.stage !== 'done') this.go('done');
    switch (this.stage) {
      case 'in': this.drawIn(); if (this.st > 1.6) this.go('pages'); break;
      case 'pages': this.drawPage(adv); break;
      case 'end': this.drawEnd(); if (this.st > 6 || adv) this.go('roll'); break;
      case 'roll': this.drawRoll(adv); break;
      case 'done': if (this.drawDone()) { ui.end(); this.finish(); return; } break;
    }
    ui.end();
    // the home keeps living underneath, but it gets no clicks or keys while the ending is up
    inp.pressed.clear(); inp.released.clear();
    for (const k of [...inp.down]) inp.down.delete(k);
    this.hideout.update(dt);
  }

  private finish() {
    audio.play('k_confirm1', { vol: 0.4, dry: true });
    this.game.closeModal();
    if (this.onDone) this.onDone(); else this.game.go('title', {});
  }

  /** the room fading up out of black, the scene's edges kept dim like an old print */
  private veil(a: number) {
    const ui = this.ui;
    ui.fill(0, 0, ui.w, ui.h, '#05070a', a);
    for (let i = 0; i < 6; i++) { ui.fill(0, i * 5, ui.w, 5, '#05070a', 0.06 * (6 - i)); ui.fill(0, ui.h - (i + 1) * 5, ui.w, 5, '#05070a', 0.06 * (6 - i)); }
  }
  private drawIn() { this.veil(1 - clamp01(this.st / 1.6) * 0.75); }

  private drawPage(adv: boolean) {
    const ui = this.ui, p = PAGES[this.page];
    const fadeIn = clamp01(this.st / 0.7), auto = this.st > 9;
    this.veil(0.25);
    const w = Math.min(ui.w - 24, 300), x = Math.round((ui.w - w) / 2);
    const lines = ui.wrap(p.text, 'body', w - 44);
    const h = 68 + lines.length * ui.lh('body');
    // a little above the middle: the achievement toasts rise from the bottom edge
    const y = Math.round(ui.h * 0.46 - h / 2 + (1 - fadeIn) * 8);
    ui.seat(x, y, w, h, fadeIn);
    ui.img(woodCached(`ending:frame:${w}x${h}`, () => woodFrame(w, h, { inset: 'parch', pad: [9, 9, 9, 9], seed: 61 })), x, y, { alpha: fadeIn });
    // the page turns over to the next (a sheet swinging off to the left)
    if (this.st < 0.32 && this.page > 0) ui.pageTurn(x + 9, y + 9, w - 18, h - 18, this.st / 0.32);
    ui.text(p.head, ui.w / 2, y + 18, { font: 'title', color: INK_HEAD, align: 'center', alpha: fadeIn });
    const dw = Math.min(w - 60, 150);
    ui.img(ropeDivider(dw), Math.round((ui.w - dw) / 2), y + 18 + ui.lh('title') - 4, { alpha: fadeIn });
    // the words come up one line after another
    lines.forEach((l, i) => ui.text(l, ui.w / 2, y + 48 + i * ui.lh('body'), { font: 'body', color: INK, align: 'center', alpha: clamp01((this.st - 0.35 - i * 0.35) / 0.5) }));
    // the page count, the way on
    const dots = PAGES.length, dx = Math.round(ui.w / 2 - (dots - 1) * 4);
    for (let i = 0; i < dots; i++) ui.fill(dx + i * 8 - 1, y + h - 15, 3, 3, i === this.page ? '#c8922e' : '#8a6a44', fadeIn);
    if (this.st > 1.5) ui.text(PixelUI.touch ? 'tap to turn the page' : 'click or SPACE to turn the page', ui.w / 2, y + h + 8, { font: 'small', color: KIT.textDim, align: 'center', shadow: '#000000', alpha: clamp01(this.st - 1.5) * 0.8 });
    if (adv || auto) {
      audio.play(this.page % 2 ? 'page1' : 'page2', { vol: 0.35, dry: true });
      if (this.page < PAGES.length - 1) { this.page++; this.st = 0; } else this.go('end');
    }
  }

  private drawEnd() {
    const ui = this.ui, a = clamp01(this.st / 1.2);
    this.veil(0.45 * a + 0.25);
    const cy = Math.round(ui.h / 2 - 34);
    ui.text('THE END', ui.w / 2, cy, { ...WOOD_TEXT.heading, align: 'center', alpha: a });
    const dw = 170;
    ui.img(ropeDivider(dw), Math.round((ui.w - dw) / 2), cy + Math.round(ui.cap('big')) + 5, { alpha: a });
    ui.text('of this voyage, at least', ui.w / 2, cy + Math.round(ui.cap('big')) + 16, { font: 'body', color: '#e1b674', align: 'center', shadow: '#000000', alpha: clamp01(this.st - 0.8) });
    let y = cy + Math.round(ui.cap('big')) + 40;
    for (const [i, [k, v]] of this.stats.entries()) {
      const la = clamp01(this.st - 1.4 - i * 0.4);
      ui.text(k, ui.w / 2 - 6, y, { ...WOOD_TEXT.label, align: 'right', alpha: la });
      ui.text(v, ui.w / 2 + 6, y, { font: 'small', color: WOOD_TEXT.text, shadow: '#000000', alpha: la });
      y += 13;
    }
  }

  private drawRoll(adv: boolean) {
    const ui = this.ui;
    this.veil(0.7);
    const lines: [string, string, string][] = [...LINES, ['', '', 'gap'], ['THANK YOU FOR PLAYING', '#e1b674', 'head'], ['', '', 'gap'], ['The sea is never quite finished.', KIT.textDim, 'body'], ['Bubble will be home when you are ready.', KIT.textDim, 'body']];
    const total = lines.reduce((s, l) => s + LH[l[2]], 0);
    const off = this.st * 16;
    let yy = ui.h + 6 - off;
    const cx = ui.w / 2;
    for (const [l, c, f] of lines) {
      const lh = LH[f];
      if (l && yy > -30 && yy < ui.h + 4) {
        const a = clamp01((yy - 10) / 24) * clamp01((ui.h - 8 - yy) / 24);
        if (f === 'big') ui.text(l, cx, yy, { ...WOOD_TEXT.heading, align: 'center', alpha: a });
        else ui.text(l, cx, yy, { font: f === 'head' ? 'title' : f === 'small' ? 'small' : 'body', color: c || KIT.text, align: 'center', outline: f === 'head' ? KIT.ink : undefined, shadow: f === 'head' ? undefined : '#06141a', alpha: a });
      }
      yy += lh;
    }
    // a click hurries it along; it ends by itself once the last line has risen to the middle
    if (adv) this.st += 3;
    if (off > total + ui.h / 2) this.go('done');
    if (this.st > 1) ui.text(PixelUI.touch ? 'tap to hurry along' : 'click to hurry · ESC to skip', ui.w - 8, ui.h - 13, { font: 'small', color: KIT.textDim, align: 'right', shadow: '#000000', alpha: 0.6 });
  }

  private drawDone(): boolean {
    const ui = this.ui, a = clamp01(this.st / 0.8);
    this.veil(0.55);
    const cy = Math.round(ui.h / 2 - 40);
    ui.text('BLOBFISH', ui.w / 2, cy, { ...WOOD_TEXT.heading, align: 'center', alpha: a });
    ui.text('REEL REBELLION', ui.w / 2, cy + Math.round(ui.cap('big')) + 8, { font: 'title', color: KIT.cream[2], outline: KIT.ink, align: 'center', alpha: a });
    const dw = 150;
    ui.img(ropeDivider(dw), Math.round((ui.w - dw) / 2), cy + Math.round(ui.cap('big')) + 25, { alpha: a });
    const bw = 196, bx = Math.round((ui.w - bw) / 2), by = cy + Math.round(ui.cap('big')) + 42;
    return this.st > 0.6 && ui.button('end:title', 'RETURN TO TITLE', bx, by, bw, 24, { style: 'gold', key: 'Enter' });
  }
}
