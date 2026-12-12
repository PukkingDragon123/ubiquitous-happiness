// v8g C10 THE CINE DIRECTOR: plays the run's short cinematics over the live world (the dungeon keeps simulating, the
// blobfish's controls are held and it can't be hurt):
//   AREA INTRO (entering a new biome / area, ~5.4 s; a repeat visit ~1.6 s)
//     letterbox in -> an establishing crane over the arrival -> a cut to a landmark (a low dolly) -> a cut to the boss's
//     lair, darkened, a rumble -> back to the blobfish, easing into the game camera. Over it a CLOTH BANNER drops in on
//     its ropes and unrolls the area's name (src/cine/banner.ts), ripples, and flies off; painted motes, bubbles, light
//     shafts (gulls on the beach) drift through the frame; a music sting; a caption floats in the lower bar.
//   BOSS INTRO (~3.6 s; a retry / the rush ~1.5 s)
//     the camera swings onto the boss through its roar / signature pose (its own intro animation, held while the
//     cinematic runs), the boss's name banner (title and epithet, danger skulls) drops and unrolls, then is yanked down
//     out of frame as the boss's 3D bar builds in (the hand-off: barReady).
//   Any key, click or tap skips: the banner leaves at once and the camera eases home in ~0.45 s.
//
//   const cd = new CineDirector(); overlay.add(cd.rig)
//   cd.play(plan); each frame: cd.update(dt, input); cd.pose(pos, look) after the game camera is worked out (blends it);
//   cd.sync(camera) once the camera is placed (the banner and the VFX ride with it); cd.drawUi(ui) on the HUD layer.
import * as THREE from 'three';
import { ClothBanner, type BannerOpts, type LeaveKind } from './banner';
import { CineVfx, type VfxMode } from './vfx';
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
  banner: BannerOpts & { at: number; leaveAt: number; leave: LeaveKind; scale?: number };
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
  /** camera space: copies the camera's transform every frame (add it to an overlay drawn with that camera) */
  rig = new THREE.Group();
  plan: CinePlan | null = null;
  t = 0;
  private banner: ClothBanner | null = null;
  private vfx: CineVfx | null = null;
  private shotI = -1;
  private skipT = -1;
  private wSkip = 1; private lbSkip = 1;
  private cued = new Set<number>();
  private fired = false;
  private pos = new THREE.Vector3(); private look = new THREE.Vector3();
  private bannerHolder = new THREE.Group();
  constructor() { this.rig.name = 'cineRig'; this.rig.add(this.bannerHolder); this.rig.visible = false; }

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
    this.rig.visible = true;
    if (plan.vfx) { this.vfx = new CineVfx(plan.vfx, plan.tint); this.rig.add(this.vfx.group); this.vfx.show(true); }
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
    this.banner?.dispose(); this.banner = null;
    this.vfx?.dispose(); this.vfx = null;
    this.rig.visible = false;
  }

  update(dt: number, inp: Input | null) {
    const p = this.plan;
    if (!p) return;
    this.t += dt;
    if (this.skipT >= 0) this.skipT += dt;
    // any key, click or tap (a beat in, so the press that opened the area doesn't skip it)
    if (inp && this.skipT < 0 && this.t > 0.2 && inp.anyHit()) this.skip();
    // cues (sounds), never after a skip
    if (this.skipT < 0) (p.cues ?? []).forEach((c, i) => { if (this.t >= c.t && !this.cued.has(i)) { this.cued.add(i); c.fn(); } });
    // the banner
    const B = p.banner;
    if (!this.banner && !this.fired && this.t >= B.at && this.skipT < 0) {
      this.fired = true;
      this.banner = new ClothBanner(B);
      this.bannerHolder.add(this.banner.group);
    }
    if (this.banner) {
      if (this.t >= B.leaveAt && !this.banner.leavingNow) this.banner.leave(B.leave);
      this.banner.update(dt);
      if (this.banner.done) { this.banner.dispose(); this.banner = null; }
    }
    if (this.t > p.returnAt - 0.3) this.vfx?.show(false);
    // letterbox: eases in, out over the return
    const lb = p.letterbox * ss(0, p.short ? 0.25 : 0.45, this.t) * (1 - ss(p.returnAt, p.dur, this.t));
    POST.uLetterbox.value = this.skipT >= 0 ? this.lbSkip * (1 - ss(0, 0.4, this.skipT)) : lb;
    // the lair's dark wash
    const sh = this.shotAt(this.t);
    const dk = sh?.dark && this.skipT < 0 ? sh.dark * ss(sh.t0, sh.t0 + 0.25, this.t) * (1 - ss(sh.t1 - 0.15, sh.t1, this.t)) : 0;
    if (p.shots.some((s) => s.dark)) { POST.uFadeCol.value.set('#0c0410'); POST.uFade.value = dk; }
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

  /** follow the camera; lay the banner out for this view (just under the top bar, a share of the width) */
  sync(cam: THREE.PerspectiveCamera, viewH: number) {
    if (!this.plan) return;
    this.rig.position.copy(cam.position); this.rig.quaternion.copy(cam.quaternion);
    const D = 9;
    const hv = 2 * D * Math.tan((cam.fov * Math.PI) / 360), wv = hv * cam.aspect;
    const bw = (this.plan.banner.width ?? 4.8) * (this.plan.banner.scale ?? 1);
    const s = Math.min(this.plan.banner.scale ?? 1, (wv * 0.86) / (this.plan.banner.width ?? 4.8));
    void bw;
    const bar = Math.max(0, 1 - cam.aspect / 2.39) * 0.5 * hv;
    this.bannerHolder.position.set(0, hv / 2 - bar - 0.32 * s, -D);
    this.bannerHolder.scale.setScalar(s);
    this.vfx?.update(1 / 60, viewH);
    this.rig.updateMatrixWorld(true);
  }
  /** the VFX step with the real frame time (sync() runs them at a nominal rate otherwise) */
  tick(dt: number, viewH: number) { this.vfx?.update(dt, viewH); }

  /** the caption in the lower bar and the skip hint (floating, outlined Alagard: no box) */
  drawUi(ui: PixelUI) {
    const p = this.plan;
    if (!p) return;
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
