// v8i P10: PIXEL BOSS BARS, one per boss (src/bosses/index.ts), drawn on the UI grid: the shared driftwood and
// brass casing, the boss's EMBLEM at the left end, its EDGE motif along the casing and its own fill (src/ui/px/
// bossArt.ts).
//   INTRO      the casing opens out from the middle, the emblem drops in with a bounce, the fill pours left to
//              right, the name is typed in (the boss intro cinematic hands off into it)
//   HIT        the fill drops at once, a pale CHIP trail keeps what the blow took for a moment, a white flash, a
//              1-2 px shake
//   NOTCHES    a brass pin at each phase threshold; when its phase begins it snaps off and leaves a CRACK
//   STAGGER    the fill strobes gold and white, a star spins by the emblem
//   DEATH      cracks run across, it shakes, then it SHATTERS into falling pieces
//
//   const b = new PixelBossBar('kingCrab', 220);  b.update(dt, view | null);  b.draw(ui, cx, y);  b.done -> drop it
import type { PixelUI } from '../pixel/ui';
import { PixBuf, spr, paint } from './kit';
import { CASE_L, CASE_M, NOTCH, STAR, EMBLEM, EDGE, SFX, fillKey } from './bossArt';
import { audio } from '../../audio/audio';

export interface BossBarView {
  id: string; name: string; title: string;
  hp: number; max: number; phase: number; phases: number;
  phaseAt: number[]; stagger: boolean; state: string; poise: number;
}

/** the fill window's rows */
const FH = 7;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const hs = (a: number, b = 0) => { let n = (a * 374761393 + b * 668265263) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };

/** the casing as a 3-slice of CASE_L / CASE_M / mirrored CASE_L (built once per length): L + 8 px wide, its fill
 *  window L px from x = 4 */
function casing(L: number): HTMLCanvasElement {
  const rows = CASE_L.rows.map((r, y) => {
    let mid = '';
    while (mid.length < L - 2) mid += CASE_M.rows[y];
    return r + mid.slice(0, L - 2) + [...r].reverse().join('');
  });
  return paint({ rows, w: rows[0].length, h: rows.length });
}

interface Shard { cv: HTMLCanvasElement; x: number; y: number; vx: number; vy: number; t: number }

export class PixelBossBar {
  /** the fill window's length (UI px); the casing adds 4 px each side */
  readonly L: number;
  t = 0; done = false;
  events: { kind: 'built' | 'notch' | 'shatter' | 'stagger' | 'hit'; x: number }[] = [];
  private fill = 1; private chip = 1; private chipHold = 0; private flash = 0; private shake = 0;
  private stagT = 0; private lastStag = false; private seen = false;
  dyingT = -1; private shatterT = -1;
  private broken: boolean[] = []; private scars: number[] = [];
  private cracks: [number, number][][] = [];
  private shards: Shard[] = [];
  private buf: PixBuf;
  private caseCv: HTMLCanvasElement;
  private view: BossBarView | null = null;
  private built = false; private ticked = -1;
  private sfx: { tick: string; crack: string; shatter: string };

  constructor(public id: string, L: number) {
    this.L = Math.max(60, Math.round(L / 4) * 4);
    this.buf = new PixBuf(this.L, FH);
    this.caseCv = casing(this.L);
    this.sfx = SFX[id] ?? SFX.kingCrab;
    // the death cracks: jagged runs across the fill window (bar-local px)
    for (let i = 0; i < 4; i++) {
      const pts: [number, number][] = [];
      let x = Math.round(this.L * (0.15 + i * 0.23 + hs(i, 3) * 0.08)), y = 0;
      pts.push([x, y]);
      while (y < 13) { y += 2 + Math.round(hs(i, y) * 2); x += Math.round((hs(y, i) - 0.5) * 6); pts.push([x, Math.min(13, y)]); }
      this.cracks.push(pts);
    }
  }

  get name() { return this.view?.name ?? ''; }
  /** the last health seen (a fight torn down with health left takes the bar away; a beaten boss's bar shatters) */
  get hpLeft() { return this.view ? this.view.hp : 1; }

  update(dt: number, v: BossBarView | null) {
    this.t += dt;
    this.events.length = 0;
    if (v) { this.seen = true; this.view = v; }
    // the build: ticks as the fill pours, a thud when it has
    const pour = clamp01((this.t - 0.5) / 0.7);
    const tick = Math.floor(pour * 8);
    if (tick > this.ticked && pour > 0 && pour < 1) { this.ticked = tick; if (tick % 2 === 0) audio.play(this.sfx.tick, { vol: 0.12, rate: 0.9 + tick * 0.04, dry: true }); }
    if (!this.built && this.t >= 1.25) { this.built = true; this.events.push({ kind: 'built', x: 0 }); audio.play('thud_heavy1', { vol: 0.3, rate: 1.2, dry: true }); }
    if (v) {
      const f = v.max > 0 ? clamp01(v.hp / v.max) : 0;
      if (f < this.fill - 0.0005) {
        const hit = this.fill - f;
        this.chip = Math.max(this.chip, this.fill); this.chipHold = 0.55;
        this.flash = Math.min(1, this.flash + 0.5 + hit * 10); this.shake = Math.min(1, this.shake + 0.4 + hit * 12);
        this.fill = f;
        this.events.push({ kind: 'hit', x: Math.round(f * this.L) });
      } else this.fill += (f - this.fill) * (1 - Math.exp(-dt * 6));
      v.phaseAt.forEach((p, i) => {
        if (this.broken[i] || v.phase < i + 2) return;
        this.broken[i] = true;
        const x = Math.round(p * this.L);
        this.scars.push(x);
        this.shake = 1; this.flash = Math.max(this.flash, 0.6);
        this.events.push({ kind: 'notch', x });
        audio.play(this.sfx.crack, { vol: 0.5, dry: true }); audio.play('crunch1', { vol: 0.3, rate: 1.2, dry: true });
      });
      if (v.stagger && !this.lastStag) { this.events.push({ kind: 'stagger', x: 0 }); audio.play('k_glass', { vol: 0.35, rate: 0.8, dry: true }); }
      this.lastStag = v.stagger;
      this.stagT = v.stagger ? this.stagT + dt : 0;
      if (v.hp <= 0 || v.state === 'dying' || v.state === 'dead') this.dyingT = Math.max(this.dyingT, 0);
    } else if (this.seen && this.dyingT < 0) this.dyingT = 0;
    if (this.chipHold > 0) this.chipHold -= dt; else this.chip = Math.max(this.fill, this.chip - dt * 0.35);
    this.flash = Math.max(0, this.flash - dt * 7);
    this.shake = Math.max(0, this.shake - dt * 4);
    if (this.dyingT >= 0) {
      this.dyingT += dt;
      this.shake = Math.max(this.shake, Math.min(1, this.dyingT / 0.85) * 0.8);
      if (this.shatterT < 0 && this.dyingT >= 0.9) {
        this.shatterT = 0;
        this.events.push({ kind: 'shatter', x: 0 });
        audio.play(this.sfx.shatter, { vol: 0.55, dry: true }); audio.play('rock_crumble2', { vol: 0.35, dry: true });
      }
      if (this.shatterT >= 0) {
        this.shatterT += dt;
        for (const s of this.shards) { s.t += dt; s.vy += 260 * dt; s.x += s.vx * dt; s.y += s.vy * dt; }
        if (this.shatterT > 1.6) this.done = true;
      }
    }
  }

  /** the whole bar, composed (casing, fill, edge, notches, scars) at bar-local px; (0, 0) = the casing's top left */
  private compose(): HTMLCanvasElement {
    const L = this.L, b = this.buf.clear(), id = this.id, t = this.t;
    const pour = clamp01((this.t - 0.5) / 0.7);
    const shown = Math.min(this.fill, pour), chip = Math.min(this.chip, pour);
    const fx = Math.round(shown * L), cx = Math.round(chip * L);
    const stag = this.stagT > 0 ? (Math.floor(this.stagT * 14) % 2 === 0 ? 'k' : 'E') : null;
    const fl = this.flash > 0.5;
    for (let x = 0; x < L; x++) for (let y = 0; y < FH; y++) {
      let k: string;
      if (x < fx) k = fl ? 'E' : stag && y > 0 && y < FH - 1 ? (x + y) % 3 === 0 ? 'E' : stag : fillKey(id, x, y, t, FH);
      else if (x < cx) k = y === FH - 1 ? 'd' : y === 0 ? 'u' : 'f';
      else k = y === 0 ? '0' : (x + y * 3) % 11 === 0 ? '2' : '1';
      // the fill's leading edge: a bright lip
      if (x === fx - 1 && x < L - 1 && !fl) k = y === FH - 1 ? 'f' : 'u';
      b.set(x, y, k);
    }
    const cv = document.createElement('canvas');
    cv.width = L + 8; cv.height = 14 + 8;
    const c = cv.getContext('2d')!;
    c.drawImage(this.caseCv, 0, 4);
    c.drawImage(b.done(), 4, 8);
    // the edge motif
    const e = EDGE[id];
    if (e) {
      const sc = spr(e.spr, { key: 'edge|' + id });
      for (let x = 8; x < L - 2; x += e.step) {
        if (e.side !== 'bottom') c.drawImage(sc, 4 + x - (sc.width >> 1), 4 - sc.height + 1);
        if (e.side !== 'top') c.drawImage(spr(e.spr, { key: 'edgeF|' + id }), 4 + x - (sc.width >> 1), 4 + 13);
      }
    }
    // the notches (pins still on) and the scars (where they broke off)
    const v = this.view;
    if (v) v.phaseAt.forEach((p, i) => {
      const x = 4 + Math.round(p * L);
      if (!this.broken[i]) c.drawImage(spr(NOTCH, { key: 'notch' }), x - 1, 1);
    });
    c.fillStyle = '#0e0b12';
    for (const sx of this.scars) {
      const x = 4 + sx;
      for (const [dx, dy] of [[0, 4], [0, 5], [1, 6], [1, 7], [0, 8], [-1, 9], [-1, 10], [0, 11], [0, 12], [1, 13], [1, 14], [0, 15], [0, 16]]) c.fillRect(x + dx, dy, 1, 1);
      c.fillStyle = '#f8efd8'; c.fillRect(x + 1, 8, 1, 1); c.fillRect(x - 1, 12, 1, 1); c.fillStyle = '#0e0b12';
    }
    // the death cracks running across
    if (this.dyingT >= 0) {
      const k = Math.min(1, this.dyingT / 0.85);
      for (const pts of this.cracks) {
        const n = Math.max(1, Math.round((pts.length - 1) * k));
        for (let i = 0; i < n; i++) {
          const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
          const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
          for (let s = 0; s <= steps; s++) {
            const X = 4 + Math.round(x0 + ((x1 - x0) * s) / steps), Y = 4 + Math.round(y0 + ((y1 - y0) * s) / steps);
            c.fillStyle = '#0e0b12'; c.fillRect(X, Y, 1, 1); c.fillStyle = '#f8efd8'; c.fillRect(X + 1, Y, 1, 1);
          }
        }
      }
    }
    return cv;
  }

  /**
   * draw at (cx: the bar's centre, y: the casing's top) on a PixelUI (UI px); the name floats above, the title and
   * `note` below
   */
  draw(ui: PixelUI, cx: number, y: number, note = '') {
    const L = this.L, W = L + 8, x0 = Math.round(cx - W / 2);
    const sh = this.shake > 0.05 ? Math.round(Math.sin(this.t * 70) * (this.shake > 0.5 ? 2 : 1)) : 0;
    if (this.shatterT >= 0) {
      if (!this.shards.length) {
        const whole = this.compose();
        for (let sx = 0; sx < whole.width; sx += 6 + Math.floor(hs(sx, 1) * 6)) {
          const w = Math.min(whole.width - sx, 6 + Math.floor(hs(sx, 2) * 6));
          for (let sy = 0; sy < whole.height; sy += 10) {
            const p = document.createElement('canvas'); p.width = w; p.height = 10;
            p.getContext('2d')!.drawImage(whole, -sx, -sy);
            this.shards.push({ cv: p, x: x0 + sx, y: y - 4 + sy, vx: (hs(sx, sy) - 0.5) * 70, vy: -40 - hs(sy, sx) * 50, t: 0 });
          }
        }
      }
      const a = clamp01(1.4 - this.shatterT);
      for (const s of this.shards) ui.img(s.cv, Math.round(s.x), Math.round(s.y), { alpha: a });
      return;
    }
    // the intro: the casing opens from the middle (in 4 px steps), the emblem drops in
    const open = clamp01(this.t / 0.45), half = Math.round(((1 - (1 - open) ** 3) * W) / 2 / 4) * 4;
    const bar = this.compose();
    ui.clip(Math.round(cx - half), y - 6, half * 2, 30);
    ui.img(bar, x0 + sh, y - 4);
    ui.unclip();
    const em = EMBLEM[this.id] ?? EMBLEM.kingCrab;
    const ek = clamp01((this.t - 0.35) / 0.35);
    if (ek > 0) {
      const drop = ek < 1 ? Math.round((1 - ek) ** 2 * -22 + Math.sin(ek * Math.PI) * -2) : 0;
      ui.img(spr(em, { key: 'emb|' + this.id }), x0 - 9 + sh, y + drop);
      if (this.stagT > 0) {
        const st = spr(STAR, { key: 'bstar' });
        const a = this.stagT * 9;
        ui.img(st, Math.round(x0 - 3 + Math.cos(a) * 12), Math.round(y + 2 + Math.sin(a) * 8));
      }
    }
    // the name, typed in letter by letter; the title and the note under the bar
    const v = this.view;
    if (!v) return;
    const nk = clamp01((this.t - 0.6) / 0.8);
    const name = v.name.toUpperCase();
    const n = Math.round(name.length * nk);
    if (n > 0) {
      const full = ui.measure(name, 'body');
      ui.text(name.slice(0, n), Math.round(cx - full / 2), y - 17, { font: 'body', color: '#f8efd8', color2: '#e6b84a' });
    }
    const sub = [v.title, note].filter(Boolean).join('  -  ').toUpperCase();
    if (sub && this.t > 1.2) ui.text(sub, Math.round(cx), y + 14, { font: 'small', color: '#bfa98a', align: 'center', alpha: clamp01((this.t - 1.2) * 3) });
    if (this.stagT > 0 && Math.floor(this.stagT * 6) % 2 === 0) ui.text('STAGGER', x0 + W - 2, y - 17, { font: 'body', color: '#fff0b0', color2: '#e6b84a', align: 'right' });
  }
}
