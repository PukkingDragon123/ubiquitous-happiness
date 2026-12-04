// v8f H10 ABYSS BOSS — THE LONG CHOIR, a Colony that Sings: a giant siphonophore, forty metres of hunting colony in
// the dark. A glowing float (the pneumatophore: a lofted gas bladder with a crest and a lantern eye) leads a chain
// of swimming bells (the nectophores: built with the fish pipeline's mauve-stinger bells, scaled up), strung on a
// lofted stem with feeding polyps, every link trailing stinging tentacles. Only the float can be hurt; the bells
// and tentacles sting on contact. The chain follows the float's path, so where she has been is where she still is.
//
//   P1  LUNGE  (white) the float aims (a line) and darts along it; the chain whips after
//       PULSE  (red) the bells light one by one from the tail; each then rings out a sting: get clear of the chain
//       SWEEP  (red) she drops to a side and sweeps a wide arc across the arena at your height: dodge through it
//   P2  the colony sings (the music of the bells: a chime per light); + CURTAIN (red) she crosses the top of the
//       arena and lets down long tentacles from every other link: stand in a gap; + SPAWN: two bells bud off
//   P3  + BLACKOUT: the dark comes in; only the bells' lights show where the chain is, and the float strikes
import * as THREE from 'three';
import type { World, Entity } from '../game/types';
import type { Arena } from '../combat/types';
import type { MoveDef } from '../combat/core';
import { BossBase } from './base';
import { buildFish, type FishModel } from '../fish';
import { AimLine, glint } from '../combat/telegraph';
import { attackPlayer } from '../combat/resolve';
import { callout } from '../combat/feel';
import { buildEnemy } from '../combat/roster';
import { kitMat } from '../humans/diveGear';
import { band } from '../humans/fabric';
import { Loft, ring, usFor, FULL, type V3 } from '../gfx/loft';
import { Veil } from './hazards';
import { clamp, damp } from '../core/math';

type RGB = [number, number, number];
const N = 11, GAP = 1.15;

const stemMat = () => kitMat('lcStem', 32, 16, (x, y) => {
  // a translucent coral-pink stem with pale rings and orange polyps
  if (x % 8 === 0) return [252, 214, 196];
  const k = 0.82 + Math.cos((y / 16) * Math.PI * 2) * 0.12;
  return band([226, 118, 120], k, x, y, 0.08);
}, { rough: 0.5, emissive: 0.25 });
const floatMat = () => kitMat('lcFloat', 32, 32, (x, y) => {
  // the float: amber gas bladder, a deep rose crest (top rows), fine vertical veins
  const top = Math.cos((x / 32) * Math.PI * 2);
  if (top > 0.85 && y > 4 && y < 28) return y % 4 === 0 ? [255, 160, 150] : [204, 52, 92];
  if (x % 6 === 0) return [236, 140, 60];
  const k = 0.75 + top * 0.2 + (y < 6 ? 0.15 : 0);
  return band([250, 176, 84], k, x, y, 0.06);
}, { rough: 0.35, emissive: 0.5 });
const tentMat = () => kitMat('lcTent', 8, 32, (x, y) => (y % 5 === 0 ? [255, 236, 210] as RGB : band([232, 96, 120], 0.9, x, y, 0.05)), { rough: 0.5, emissive: 0.45 });

let stemGeo: THREE.BufferGeometry | null = null, tentGeo: THREE.BufferGeometry | null = null;
/** one link of stem along +x (0..1, scaled to the link length), two feeding polyps hanging off it */
function stemLink() {
  if (stemGeo) return stemGeo;
  const L = new Loft();
  L.tube([[-0.05, 0, 0], [0.5, 0.03, 0], [1.05, 0, 0]], (t) => 0.1 + Math.sin(t * Math.PI) * 0.03, 6, FULL, 0);
  for (const f of [0.3, 0.7]) L.tube([[f, -0.08, 0], [f + 0.04, -0.28, 0.04], [f - 0.02, -0.42, 0]], (t) => 0.07 * (1 - t * 0.6), 5, { x: 0.75, y: 0, w: 0.25, h: 1 }, 0, { capEnd: true });
  return (stemGeo = L.build());
}
/** a stinging tentacle hanging along -y (unit length: scaled to its reach), with a slight curl and a battery tip */
function tentacle() {
  if (tentGeo) return tentGeo;
  const L = new Loft();
  const path: V3[] = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; path.push([Math.sin(t * 5) * 0.04, -t, Math.cos(t * 4) * 0.03]); }
  L.tube(path, (t) => 0.035 * (1 - t * 0.5) + (t > 0.9 ? 0.02 : 0), 4, FULL, 0, { capEnd: true });
  return (tentGeo = L.build());
}

const M: Record<string, MoveDef> = {
  lunge: { id: 'lunge', windup: 0.8, active: 0.45, recover: 1.0, dmg: 1.5, kind: 'zap', knock: 7, tellAt: 0.32 },
  pulse: { id: 'pulse', windup: 1.1, active: 1.1, recover: 0.7, dmg: 1, unblockable: true, kind: 'zap', tell: 'none' },
  sweep: { id: 'sweep', windup: 0.9, active: 1.2, recover: 0.8, dmg: 1.5, unblockable: true, kind: 'zap', knock: 7, tellAt: 0.4 },
  curtain: { id: 'curtain', windup: 1.4, active: 2.6, recover: 0.6, dmg: 1.5, unblockable: true, kind: 'zap', tell: 'none', hyper: true },
  spawn: { id: 'spawn', windup: 0.7, active: 0.3, recover: 0.8, dmg: 0, tell: 'none' },
  blackout: { id: 'blackout', windup: 0.6, active: 0.4, recover: 0.1, dmg: 0, tell: 'none' },
};

interface Link { bell: FishModel; holder: THREE.Group; stem: THREE.Mesh; tents: THREE.Mesh[]; x: number; y: number; lit: number; sting: number }

export class LongChoir extends BossBase {
  cycles = [
    ['lunge', 'pulse', 'lunge|sweep', 'sweep', 'lunge'],
    ['curtain', 'lunge', 'spawn', 'pulse', 'sweep|lunge', 'curtain'],
    ['blackout', 'lunge', 'curtain', 'pulse', 'sweep', 'lunge|curtain', 'spawn'],
  ];
  moves = M;
  loot = ['choirBell'];
  private floatG = new THREE.Group();
  private eye: THREE.Mesh;
  private links: Link[] = [];
  private trail: { x: number; y: number }[] = [];
  private mats: THREE.MeshStandardMaterial[] = [];
  private line: AimLine;
  private aim = { x: 1, y: 0 };
  private sweepDir = 1; private sweepC = { x: 0, y: 0 }; private sweepR = 5;
  private curtainOdd = 0;
  private lightK = 0;
  private veil: Veil | null = null;
  private heading = 0;
  constructor(arena: Arena, w: World) {
    super('longChoir', arena, { name: 'THE LONG CHOIR', title: 'a Colony that Sings', hp: 140, poise: 110, r: 0.9, x: arena.x1 - 3, y: arena.floor + (arena.top - arena.floor) * 0.6 });
    this.line = new AimLine(w.scene);
    this.contactK = 1;
    const F = (floatMat() as THREE.MeshStandardMaterial).clone(), S = (stemMat() as THREE.MeshStandardMaterial).clone(), T = (tentMat() as THREE.MeshStandardMaterial).clone();
    for (const m of [F, S, T]) { m.emissive = new THREE.Color(0, 0, 0); this.mats.push(m); }
    // ---- the float: a lofted bladder along +x with a wavy rose crest, a lantern eye at the front, frilled skirt
    {
      const L = new Loft(), NA = 14, rings = [];
      for (let i = 1; i < 10; i++) {
        const f = i / 10, rr = 0.62 * Math.pow(Math.sin(Math.PI * f), 0.7) * (1 + (f > 0.6 ? (f - 0.6) * 0.5 : 0));
        rings.push({ pts: ring([0.9 - f * 1.9, 0, 0], [0, 0, 1], [0, 1, 0], rr * 0.9, rr, rr * 0.8, NA, 2.2), v: f });
      }
      L.loft(rings, usFor(NA), FULL, 0, { start: [0.95, 0, 0], end: [-1.05, 0, 0] });
      // the crest: a row of fins along the top
      for (let i = 0; i < 6; i++) { const x = 0.55 - i * 0.28, h = 0.32 + Math.sin(i * 1.3) * 0.08; L.tube([[x, 0.45, 0], [x - 0.08, 0.45 + h, 0], [x - 0.18, 0.4 + h * 1.15, 0]], (t) => 0.07 * (1 - t) + 0.01, 4, FULL, 0, { capEnd: true }); }
      // the skirt of bracts round the stem root (rear)
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; L.tube([[-0.9, Math.cos(a) * 0.2, Math.sin(a) * 0.2], [-1.2, Math.cos(a) * 0.42, Math.sin(a) * 0.42]], (t) => 0.1 * (1 - t) + 0.02, 4, FULL, 0, { capEnd: true }); }
      const me = new THREE.Mesh(L.build(), F); me.castShadow = true;
      this.floatG.add(me);
      this.eye = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), new THREE.MeshStandardMaterial({ color: '#fff2b0', emissive: '#ffd060', emissiveIntensity: 1.4, flatShading: true }));
      this.eye.position.set(0.88, 0.05, 0);
      this.floatG.add(this.eye);
    }
    this.obj.add(this.floatG);
    // ---- the links: a bell (the fish pipeline's stinger), a stem piece to the next link, two tentacles
    for (let i = 0; i < N; i++) {
      const bell = buildFish('jellyfish', 300 + i);
      const holder = new THREE.Group();
      const s = 3.2 - i * 0.12;
      bell.group.scale.setScalar(s);
      holder.add(bell.group);
      const stem = new THREE.Mesh(stemLink(), S); stem.castShadow = true;
      const tents: THREE.Mesh[] = [];
      for (let k = 0; k < 2; k++) { const t = new THREE.Mesh(tentacle(), T); t.position.set(0, -0.25, k ? 0.25 : -0.25); t.scale.set(1.3, 1.4, 1.3); tents.push(t); }
      this.links.push({ bell, holder, stem, tents, x: this.x + GAP * (i + 1), y: this.y, lit: 0, sting: 0 });
    }
    for (let i = 0; i <= N * GAP * 10 + 20; i++) this.trail.push({ x: this.x + i * 0.1, y: this.y });
  }
  /** add the links to the scene next to the boss (they are placed in world space) */
  private mounted = false;
  private mount() {
    const par = this.obj.parent;
    if (this.mounted || !par) return;
    this.mounted = true;
    for (const l of this.links) { par.add(l.holder); par.add(l.stem); for (const t of l.tents) par.add(t); }
  }

  head() { return { x: this.x, y: this.y }; }
  protected tellPoint() { return { x: this.x + Math.cos(this.heading) * 0.9, y: this.y + Math.sin(this.heading) * 0.9 }; }
  protected want(id: string, w: World) {
    const p = w.player, d = Math.hypot(p.x - this.x, p.y - this.y);
    if (id === 'lunge') return d < 10 && d > 2.5;
    return true;
  }
  protected approach(dt: number, w: World, next: string) {
    const p = w.player, a = this.arena;
    // she circles you at a distance, never still: the chain draws lazy loops through the arena
    const orbit = next === 'lunge' ? 6 : 7.5;
    const ang = Math.atan2(this.y - p.y, this.x - p.x) + dt * 0.5;
    const tx = clamp(p.x + Math.cos(ang) * orbit, a.x0 + 1.5, a.x1 - 1.5), ty = clamp(p.y + Math.sin(ang) * orbit * 0.6, a.floor + 1.5, a.top - 1.5);
    this.steer(tx, ty, 3.4 * this.core.speed, dt);
  }
  private steer(tx: number, ty: number, sp: number, dt: number, k = 2) {
    const dx = tx - this.x, dy = ty - this.y, l = Math.hypot(dx, dy) || 1;
    const s = Math.min(sp, l * 2);
    this.vx = damp(this.vx, (dx / l) * s, k, dt); this.vy = damp(this.vy, (dy / l) * s, k, dt);
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.keepIn();
  }
  private keepIn() { const a = this.arena; this.x = clamp(this.x, a.x0 + 1, a.x1 - 1); this.y = clamp(this.y, a.floor + 0.9, a.top - 0.9); }
  protected started(w: World, m: MoveDef) {
    const p = w.player, a = this.arena;
    if (m.id === 'sweep') {
      // the arc's centre is above you; she starts on the side she is on and sweeps through to the other
      this.sweepDir = this.x < p.x ? 1 : -1;
      this.sweepR = 5.2;
      this.sweepC.x = clamp(p.x, a.x0 + 5, a.x1 - 5); this.sweepC.y = Math.min(a.top - 0.5, p.y + this.sweepR - 0.2);
    }
    if (m.id === 'curtain') { this.curtainOdd = (this.curtainOdd + 1) % 2; callout(w, 'THE CHOIR DESCENDS', p.x, p.y + 1.4, 'danger', 0.4); }
    if (m.id === 'pulse') for (const l of this.links) l.lit = 0;
  }
  protected run(dt: number, w: World) {
    const c = this.core, m = c.move!, p = w.player, ph = c.phase, k = c.k, a = this.arena;
    this.line.hide();
    switch (m.id) {
      case 'lunge': {
        if (ph === 'windup') {
          if (k < 0.75) { const dx = p.x - this.x, dy = p.y - this.y, l = Math.hypot(dx, dy) || 1; this.aim.x = dx / l; this.aim.y = dy / l; }
          this.vx = damp(this.vx, -this.aim.x * 1.5, 4, dt); this.vy = damp(this.vy, -this.aim.y * 1.5, 4, dt);
          this.x += this.vx * dt; this.y += this.vy * dt; this.keepIn();
          this.line.show(this.x, this.y, this.x + this.aim.x * 9, this.y + this.aim.y * 9, k, w.time);
        } else if (ph === 'active') {
          if (c.justEntered('active')) w.sfx('magic_whoosh', this.x, 0.9, 0.7);
          this.vx = this.aim.x * 20; this.vy = this.aim.y * 20;
          this.x += this.vx * dt; this.y += this.vy * dt; this.keepIn();
          this.hitCircle(w, this.x, this.y, 0.95);
        } else { this.vx = damp(this.vx, 0, 4, dt); this.vy = damp(this.vy, 0, 4, dt); this.x += this.vx * dt; this.y += this.vy * dt; this.keepIn(); }
        break;
      }
      case 'pulse': {
        // the lights run up the chain (one chime each), then each bell stings in the same order
        if (ph === 'windup') {
          const n = Math.floor(k * N);
          for (let i = 0; i < N; i++) { const l = this.links[N - 1 - i]; if (i <= n && l.lit < 1) { if (l.lit === 0) w.sfx('k_glass', l.x, 0.4, 0.8 + i * 0.06); l.lit = 1; } }
          this.steer(this.x, this.y, 0.5, dt);
        } else if (ph === 'active') {
          for (let i = 0; i < N; i++) {
            const l = this.links[N - 1 - i], t0 = (i / N) * 0.8;
            if (c.t >= t0 && c.t - dt < t0) {
              l.sting = 1; l.lit = 0;
              w.fx.emit('ring', l.x, l.y, { n: 1, size: 0.4, size1: 3.6, life: 0.35, color: new THREE.Color('#ff7aa8'), alpha: 0.8 });
              w.sfx('zap', l.x, 0.35, 1.2);
              if (p.alive && Math.hypot(p.x - l.x, p.y - l.y) < 1.7 + p.r) attackPlayer(w, { src: this, dmg: m.dmg * c.dmgMul, x: l.x, y: l.y, kind: 'zap', unblockable: true, knock: 6, name: 'sting' });
            }
          }
        }
        break;
      }
      case 'sweep': {
        const r = this.sweepR, C = this.sweepC;
        // start angle: low on her side (dir -1 -> right side), swing through the bottom to the other side
        const a0 = this.sweepDir > 0 ? Math.PI * 1.05 : -0.05 * Math.PI, a1 = this.sweepDir > 0 ? Math.PI * 1.95 : -0.95 * Math.PI;
        if (ph === 'windup') {
          const tx = C.x + Math.cos(a0) * r, ty = C.y + Math.sin(a0) * r;
          this.steer(tx, ty, 9, dt, 4);
          if (Math.floor(c.t * 10) % 2) for (const l of this.links) l.lit = Math.max(l.lit, 0.6);
        } else if (ph === 'active') {
          if (c.justEntered('active')) w.sfx('swish_c', this.x, 1, 0.6);
          const ang = a0 + (a1 - a0) * (1 - Math.pow(1 - c.k, 1.6));
          this.x = C.x + Math.cos(ang) * r; this.y = C.y + Math.sin(ang) * r; this.keepIn();
          this.hitCircle(w, this.x, this.y, 1.0);
        } else this.steer(this.x + this.vx, this.y + 1, 2, dt);
        break;
      }
      case 'curtain': {
        // cross the top of the arena; while she crosses, every other link drops its tentacles (faint, then lit)
        const yTop = a.top - 1.0;
        if (ph === 'windup') {
          const sx = this.x < (a.x0 + a.x1) / 2 ? a.x0 + 1.2 : a.x1 - 1.2;
          this.steer(sx, yTop, 10, dt, 3);
        } else if (ph === 'active') {
          const dir = this.x < (a.x0 + a.x1) / 2 ? 1 : -1;
          if (c.justEntered('active')) { this.vx = dir * 1; }
          this.vx = damp(this.vx, Math.sign(this.vx || dir) * 7.5, 3, dt); this.vy = damp(this.vy, (yTop - this.y) * 3, 4, dt);
          this.x += this.vx * dt; this.y += this.vy * dt; this.keepIn();
          for (let i = 0; i < N; i++) {
            const l = this.links[i];
            if (i % 2 !== this.curtainOdd) continue;
            l.lit = Math.min(1, l.lit + dt * 2);
            // the tentacles reach the seabed (they grow in during the first half second: a fair start)
            if (c.t > 0.55 && l.lit >= 1 && p.alive && Math.abs(p.x - l.x) < 0.55 + p.r * 0.6 && p.y < l.y && p.y > a.floor - 1) {
              attackPlayer(w, { src: this, dmg: m.dmg * c.dmgMul, x: l.x, y: p.y + 0.5, kind: 'zap', unblockable: true, knock: 4, name: 'curtain' });
            }
          }
        }
        break;
      }
      case 'spawn': {
        if (c.justEntered('active')) {
          for (const i of [N - 1, N - 3]) {
            const l = this.links[i];
            glint(w, l.x, l.y, { size: 0.8 });
            w.add(buildEnemy(w, 'jelly', clamp(l.x, a.x0 + 1, a.x1 - 1), clamp(l.y, a.floor + 1, a.top - 1), { arena: a }));
          }
          w.sfx('gloop', this.x, 0.7, 1.2);
        }
        break;
      }
      case 'blackout': {
        if (c.justEntered('active')) {
          this.veil?.alive && (this.veil.alive = false);
          this.veil = new Veil(5.5, [0, 0, 0.02], 0.86, 0.4); w.add(this.veil);
          callout(w, 'THE DARK SINGS', p.x, p.y + 1.2, 'danger', 0.42);
          this.lightK = 1;
          this.queued = 'lunge'; this.cd = 0.2;
        }
        break;
      }
    }
  }
  protected staggerPose(dt: number) { this.vy = damp(this.vy, -1.2, 3, dt); this.y += this.vy * dt; this.x += this.vx * dt * 0.3; this.keepIn(); this.line.hide(); }
  protected idlePose(dt: number) { this.y += Math.sin(this.st * 0.9) * dt * 0.3; this.x -= dt * 0.4 * Math.sin(this.st * 0.3); this.keepIn(); }
  protected introPose(dt: number, w: World, k: number) {
    // she swims a slow loop through the arena so the chain unrolls, every bell lighting in turn
    const a = this.arena, cx = (a.x0 + a.x1) / 2, cy = (a.floor + a.top) / 2;
    const ang = k * Math.PI * 1.6;
    this.steer(cx + Math.cos(ang) * 5, cy + Math.sin(ang) * 2.5, 7, dt);
    const n = Math.floor(k * N);
    for (let i = 0; i <= Math.min(N - 1, n); i++) if (this.links[i].lit < 0.5) { this.links[i].lit = 1; w.sfx('k_glass', this.links[i].x, 0.3, 0.7 + i * 0.05); }
  }
  protected transitionPose(dt: number, w: World, k: number) { this.introPose(dt, w, k); this.line.hide(); }
  protected dyingPose(dt: number, _w: World, k: number) { this.vy = damp(this.vy, -1.5, 1, dt); this.y = Math.max(this.arena.floor + 0.6, this.y + this.vy * dt); for (const l of this.links) l.lit = Math.max(0, 1 - k * 1.5); }
  protected onPhase(w: World, n: number) {
    if (n === 2) { this.core.speed = 1.12; w.sfx('k_glass', this.x, 0.9, 0.5); callout(w, 'THE COLONY SINGS', w.player.x, w.player.y + 1.4, 'gold', 0.4); }
    if (n === 3) { this.core.speed = 1.25; this.core.dmgMul = 1.2; }
  }
  protected contactCircles() {
    const out = [{ x: this.x, y: this.y, r: 0.8 }];
    for (const l of this.links) out.push({ x: l.x, y: l.y, r: 0.55 });
    return out;
  }
  protected place(dt: number, w: World) {
    this.mount();
    // the trail: push the float's position, links sit at fixed arc lengths along it
    const last = this.trail[0];
    const d = Math.hypot(this.x - last.x, this.y - last.y);
    if (d > 0.08) { this.trail.unshift({ x: this.x, y: this.y }); if (this.trail.length > 400) this.trail.length = 400; }
    let acc = 0, j = 0;
    let px = this.x, py = this.y;
    for (let i = 0; i < N; i++) {
      const want = GAP * (i + 1) + 0.4;
      while (j < this.trail.length - 1) {
        const q = this.trail[j], seg = Math.hypot(q.x - px, q.y - py);
        if (acc + seg >= want) { const f = (want - acc) / (seg || 1); px = px + (q.x - px) * f; py = py + (q.y - py) * f; acc = want; break; }
        acc += seg; px = q.x; py = q.y; j++;
      }
      const l = this.links[i];
      l.x = px; l.y = py;
    }
    // facing along travel
    const sp = Math.hypot(this.vx, this.vy);
    if (sp > 0.3) this.heading = Math.atan2(this.vy, this.vx);
    else if (this.links.length) this.heading = Math.atan2(this.y - this.links[0].y, this.x - this.links[0].x);
    this.facing = Math.cos(this.heading) >= 0 ? 1 : -1;
    this.obj.position.set(this.x, this.y, -0.3);
    this.floatG.rotation.set(0, 0, this.heading);
    this.floatG.scale.set(1 + Math.sin(this.st * 3) * 0.04, 1 - Math.sin(this.st * 3) * 0.04, 1);
    const dark = this.lightK > 0;
    this.lightK = Math.max(0, this.lightK - dt / 5.5);
    let prevX = this.x - Math.cos(this.heading) * 1.0, prevY = this.y - Math.sin(this.heading) * 1.0;
    for (const [i, l] of this.links.entries()) {
      const dx = prevX - l.x, dy = prevY - l.y, ll = Math.hypot(dx, dy) || 1;
      // bell: apex (+y) along the stem toward the float
      l.holder.position.set(l.x, l.y, -0.3 + (i % 2 ? 0.25 : -0.25));
      l.holder.quaternion.setFromUnitVectors(UP, V.set(dx / ll, dy / ll, 0));
      l.bell.update(dt, 1 + l.lit * 2);
      const glow = Math.max(l.lit, l.sting, dark ? 0.35 + 0.35 * Math.sin(this.st * 4 + i) : 0);
      if (glow > 0.05) l.bell.flash(glow * 0.85, l.sting > 0.1 ? '#ff4a7a' : '#ff9ac8');
      l.lit = Math.max(0, l.lit - dt * (this.core.is('pulse') && this.core.phase === 'windup' ? 0 : 0.7));
      l.sting = Math.max(0, l.sting - dt * 3);
      // stem piece from this link to the previous one
      l.stem.position.set(l.x, l.y, -0.3);
      l.stem.rotation.set(0, 0, Math.atan2(dy, dx));
      l.stem.scale.set(ll, 1, 1);
      // tentacles: long and lit in the curtain, else trailing short behind
      const cur = this.core.is('curtain') && this.core.phase === 'active' && i % 2 === this.curtainOdd;
      for (const [k, t] of l.tents.entries()) {
        t.position.set(l.x + (k ? 0.15 : -0.15), l.y - 0.2, -0.3 + (k ? 0.2 : -0.2));
        const reach = cur ? clamp((this.core.t - 0.05) / 0.5, 0.15, 1) * (l.y - this.arena.floor + 0.3) : 1.6 + Math.sin(this.st * 2 + i + k) * 0.2;
        t.scale.set(cur ? 2.2 : 1.3, reach, cur ? 2.2 : 1.3);
        t.rotation.set(0, 0, cur ? 0 : clamp(-this.vx * 0.06, -0.6, 0.6) + Math.sin(this.st * 1.7 + i * 0.6 + k) * 0.18);
      }
      prevX = l.x; prevY = l.y;
    }
    // the curtain tentacles glow (the tent material is shared by the colony: lit while the curtain is down)
    const curK = this.core.is('curtain') ? (this.core.phase === 'active' ? 1 : this.core.k * 0.4) : 0;
    const f = Math.max(this.core.hitFlash * 0.8, this.flash * 0.6);
    this.mats[2].emissive.setRGB(curK * 0.9, curK * 0.15, curK * 0.3);
    this.mats[0].emissive.setRGB(f + 0.1, f + 0.05, f);
    this.mats[1].emissive.setRGB(f * 0.5, f * 0.5, f * 0.5);
    (this.eye.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.4 + (this.core.phase === 'windup' ? 1.5 : 0) + (dark ? 1 : 0);
    if (this.state === 'dead') for (const l of this.links) { l.holder.visible = false; l.stem.visible = false; for (const t of l.tents) t.visible = false; }
    void w;
  }
  hit(dmg: number, dx: number, dy: number, w: World, src: Entity | null, kind?: Parameters<BossBase['hit']>[5]) {
    const ok = super.hit(dmg, dx, dy, w, src, kind);
    if (ok) { this.vx += dx * 3; this.vy += dy * 3; }
    return ok;
  }
  dispose(w?: World) {
    super.dispose(w); this.line.dispose();
    for (const l of this.links) { l.holder.removeFromParent(); l.stem.removeFromParent(); for (const t of l.tents) t.removeFromParent(); l.bell.dispose(); }
    for (const m of this.mats) m.dispose();
    if (this.veil) this.veil.alive = false;
  }
}
const UP = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3();
