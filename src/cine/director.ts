// v8g C10 THE CINE DIRECTOR: plays the run's short cinematics over the live world (the dungeon keeps simulating, the
// blobfish's controls are held and it can't be hurt):
//   AREA INTRO (entering a new biome / area, ~5.4 s; a repeat visit ~1.6 s)
//     letterbox in -> an establishing crane over the arrival -> a cut to a landmark (a low dolly) -> a cut to the boss's
//     lair, darkened, a rumble -> back to the blobfish, easing into the game camera. Over it, in 2D pixel art on the UI's
//     pixel grid, a CLOTH BANNER drops in on its ropes and unrolls the area's name (src/cine/banner.ts: a 2D verlet
//     sheet rasterised with a hand-picked palette), ripples, and flies off; pixel motes, bubbles, god rays (gulls on the
//     beach: src/cine/vfx.ts) drift through the frame; a music sting; a caption floats in the lower bar.
//   BOSS INTRO (~3.6 s; a retry / the rush ~1.5 s)
//     the camera swings onto the boss through its roar / signature pose (its own intro animation, held while the
//     cinematic runs), the boss's name banner (title and epithet, danger skulls) drops and unrolls, then is yanked down
//     out of frame as the boss's 3D bar builds in (the hand-off: barReady).
//   Any key, click or tap skips: the banner leaves at once and the camera eases home in ~0.45 s.
//
//   const cd = new CineDirector();
//   cd.play(plan); each frame: cd.update(dt, input); cd.pose(pos, look) after the game camera is worked out (blends it);
//   cd.drawUi(ui) on the HUD's PixelUI (the banner, the VFX, the caption, the skip hint).
import * as THREE from 'three';
import { PixelBanner, type BannerOpts, type LeaveKind } from './banner';
import { PixelVfx, type VfxMode } from './vfx';
import { POST } from '../gfx/post';
import type { Input } from '../core/input';
import { PixelUI } from '../ui/pixel/ui';

export interface CineShot {
  t0: number; t1: number;
  /** camera position and look-at, world space (or offsets from the game camera when rel) */
  p0: THREE.Vector3; p1: THREE.Vector3; l0: THREE.Vector3; l1: THREE.Vector3;
  rel?: boolean;
  /** a dark wash over this shot (the boss's lair) */
  dark?: number;
}
export interface CinePlan {
  kind: 'area' | 'boss';
  short: boolean;
  dur: number;
  /** the camera blends in from the game camera over this long (0: cut straight in) */
  inAt: number;
  /** from here the camera eases back to the game camera, done at dur */
  returnAt: number;
  shots: CineShot[];
  banner: BannerOpts & { at: number; leaveAt: number; leave: LeaveKind };
  vfx: VfxMode | null; tint?: string;
  /** letterbox strength 0..1 */
  letterbox: number;
  caption?: string;
  cues?: { t: number; fn: () => void }[];
  /** called on every cut (the screen resets its post history, puffs bubbles) */
  onCut?: (shot: CineShot) => void;
}

const ss = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const easeIO = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

export class CineDirector {
  plan: CinePlan | null = null;
  t = 0;
  private banner: PixelBanner | null = null;
  private vfx: PixelVfx | null = null;
  private dt = 1 / 60;
  private shotI = -1;
  private skipT = -1;
  private wSkip = 1; private lbSkip = 1;
  private cued = new Set<number>();
  private fired = false;
  private pos = new THREE.Vector3(); private look = new THREE.Vector3();

  get active() { return !!this.plan; }
  get kind() { return this.plan?.kind ?? null; }
  /** the HUD stays tucked away while it plays */
  get hudHidden() { return !!this.plan && (this.skipT < 0 ? this.t < this.plan.returnAt + 0.2 : this.skipT < 0.25); }
  /** the boss bar may build in (the banner is on its way out) */
  get barReady() { return !this.plan || this.plan.kind !== 'boss' || this.skipT >= 0 || this.t >= this.plan.banner.leaveAt; }
  /** the camera weight right now (0 = the game camera) */
  get weight() {
    const p = this.plan;
    if (!p) return 0;
    let w = (p.inAt > 0 ? easeIO(ss(0, p.inAt, this.t)) : 1) * (1 - easeIO(ss(p.returnAt, p.dur, this.t)));
    if (this.skipT >= 0) w = this.wSkip * (1 - easeIO(ss(0, 0.45, this.skipT)));
    return w;
  }
  /** where the cinematic camera is looking (the level streams / lights around it) */
  focusX(fallback: number) { return this.weight > 0.5 ? this.look.x : fallback; }
  focusY(fallback: number) { return this.weight > 0.5 ? this.look.y : fallback; }

  play(plan: CinePlan) {
    this.stop();
    this.plan = plan; this.t = 0; this.shotI = -1; this.skipT = -1; this.cued.clear(); this.fired = false;
    if (plan.vfx) { this.vfx = new PixelVfx(plan.vfx, plan.tint); this.vfx.show(true); }
  }
  /** cut it short (any key / click / tap) */
  skip() {
    if (!this.plan || this.skipT >= 0) return;
    this.wSkip = this.weight; this.lbSkip = POST.uLetterbox.value;
    this.skipT = 0;
    if (this.banner && !this.banner.leavingNow) this.banner.leave(this.plan.kind === 'boss' ? 'down' : 'up');
    this.vfx?.show(false);
  }
  stop() {
    if (this.plan) POST.uLetterbox.value = 0;
    if (this.plan?.shots.some((s) => s.dark)) { POST.uFade.value = 0; POST.uFadeCol.value.set('#000000'); }
    this.plan = null;
    this.banner = null;
    this.vfx = null;
  }

  update(dt: number, inp: Input | null) {
    const p = this.plan;
    if (!p) return;
    this.t += dt; this.dt = dt;
    if (this.skipT >= 0) this.skipT += dt;
    // any key, click or tap (a beat in, so the press that opened the area doesn't skip it)
    if (inp && this.skipT < 0 && this.t > 0.2 && inp.anyHit()) this.skip();
    // cues (sounds), never after a skip
    if (this.skipT < 0) (p.cues ?? []).forEach((c, i) => { if (this.t >= c.t && !this.cued.has(i)) { this.cued.add(i); c.fn(); } });
    // the banner
    const B = p.banner;
    if (!this.banner && !this.fired && this.t >= B.at && this.skipT < 0) {
      this.fired = true;
      this.banner = new PixelBanner(B);
    }
    if (this.banner) {
      if (this.t >= B.leaveAt && !this.banner.leavingNow) this.banner.leave(B.leave);
      if (this.banner.done) this.banner = null;
    }
    if (this.t > p.returnAt - 0.3) this.vfx?.show(false);
    // letterbox: eases in, out over the return
    const lb = p.letterbox * ss(0, p.short ? 0.25 : 0.45, this.t) * (1 - ss(p.returnAt, p.dur, this.t));
    POST.uLetterbox.value = this.skipT >= 0 ? this.lbSkip * (1 - ss(0, 0.4, this.skipT)) : lb;
    // the lair's dark wash
    const sh = this.shotAt(this.t);
    const dk = sh?.dark && this.skipT < 0 ? sh.dark * ss(sh.t0, sh.t0 + 0.25, this.t) * (1 - ss(sh.t1 - 0.15, sh.t1, this.t)) : 0;
    if (p.shots.some((s) => s.dark)) { POST.uFadeCol.value.set('#1a0614'); POST.uFade.value = dk; }
    // done
    const end = this.skipT >= 0 ? this.skipT > 0.5 && (!this.banner || this.skipT > 1.4) : this.t >= p.dur && !this.banner;
    if (end || this.t > p.dur + 2.5) this.stop();
  }

  private shotAt(t: number): CineShot | null {
    const p = this.plan!;
    for (let i = p.shots.length - 1; i >= 0; i--) if (t >= p.shots[i].t0) return p.shots[i];
    return p.shots[0] ?? null;
  }

  /** blend the game camera (pos, look) toward the cinematic one; returns true when it changed them */
  pose(pos: THREE.Vector3, look: THREE.Vector3): boolean {
    const p = this.plan;
    if (!p || !p.shots.length) return false;
    const i = Math.max(0, p.shots.findIndex((s, k) => this.t >= s.t0 && (k === p.shots.length - 1 || this.t < p.shots[k + 1].t0)));
    const s = p.shots[i];
    if (i !== this.shotI) { this.shotI = i; if (i > 0 || p.inAt === 0) p.onCut?.(s); }
    const k = easeIO(ss(s.t0, s.t1, this.t));
    const cp = this.pos.copy(s.p0).lerp(s.p1, k), cl = this.look.copy(s.l0).lerp(s.l1, k);
    if (s.rel) { cp.add(pos); cl.add(look); }
    const w = this.weight;
    if (w <= 0) return false;
    pos.lerp(cp, w); look.lerp(cl, w);
    return true;
  }

  /** the 2D layer: the VFX, the banner (its top centre just under the top bar), the caption in the lower bar and the
   *  skip hint (floating, outlined Alagard: no box) */
  drawUi(ui: PixelUI) {
    const p = this.plan;
    if (!p) return;
    const bar0 = Math.max(0, 1 - ui.w / ui.h / 2.39) * 0.5 * ui.h * POST.uLetterbox.value;
    this.vfx?.draw(ui, this.dt, bar0);
    if (this.banner) { this.banner.update(this.dt, Math.round(ui.w / 2), Math.round(Math.max(bar0, 4) + 14)); this.banner.draw(ui); }
    const a = (this.skipT >= 0 ? 1 - ss(0, 0.25, this.skipT) : 1) * ss(0.35, 0.8, this.t) * (1 - ss(p.returnAt - 0.3, p.returnAt + 0.1, this.t));
    if (a <= 0.01) return;
    const H = ui.h, W = ui.w;
    const bar = Math.max(0, 1 - W / H / 2.39) * 0.5 * H;
    if (p.caption && !p.short) {
      const cy = Math.round(H - Math.max(14, bar / 2 + 4));
      ui.text(p.caption, W / 2, cy, { font: 'body', color: '#f2e6c8', align: 'center', alpha: a * ss(0.9, 1.5, this.t) });
    }
    const touch = PixelUI.touch;
    ui.text(touch ? 'tap to skip' : 'any key to skip', W - 10, Math.round(H - Math.max(12, bar / 2 + 3)), { font: 'small', color: '#cbbf9f', align: 'right', alpha: a * 0.7 });
  }
}
