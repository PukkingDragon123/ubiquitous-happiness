// v8f H10 BEACH BOSS — EMPEROR BLOAT, Tyrant of the Tide Pools: a pufferfish the size of a beach ball's nightmare,
// crowned with a bent gold bottle cap ring, beached in the dunes and furious about it (the pufferfish model,
// src/fish/species.ts: its spines erupt as it inflates). Out of the water you hop, so its moves are read off the sand.
// It has two states that the whole fight turns on:
//   DEFLATED  soft and slow: hit it. Every big move ends deflated and DIZZY (the punish window).
//   INFLATED  a spiked ball: blows CLANG off and its spines prick back (5 HP). A heavy / dash-strike still cracks it.
//
//   P1  HOP       (white) it bounces at you and belly-flops: small sand shocks run both ways (hop them)
//       SPIT      (white) a gob of seawater spat at you: parry it straight back into its face
//       INFLATE + SPINES (white) it puffs up and fires a ring of quills with gaps: parry them back (they hurt it), or
//                 stand in a gap
//   P2  spikes stay out longer; + ROLL (red) the spiked ball bounds across the dunes and back in big arcs: go under the
//       arc or dash through it
//   P3  + QUAKE (red) a huge leap: rings mark three sand geysers, the tide surges in; a pair of little puffers hatch
import * as THREE from 'three';
import type { World, Entity, DamageKind } from '../game/types';
import type { Arena } from '../combat/types';
import type { MoveDef } from '../combat/core';
import { BossBase } from './base';
import { buildFish, type FishModel } from '../fish';
import { AimLine, dangerZone } from '../combat/telegraph';
import { attackPlayer } from '../combat/resolve';
import { callout } from '../combat/feel';
import { buildEnemy } from '../combat/roster';
import { kitMat } from '../humans/diveGear';
import { band } from '../humans/fabric';
import { Loft, FULL, type V3 } from '../gfx/loft';
import { Dart, Eruption, GroundShock } from './hazards';
import { clamp, damp } from '../core/math';

const SC = 7.2;
const M: Record<string, MoveDef> = {
  hop: { id: 'hop', windup: 0.55, active: 1.0, recover: 0.7, dmg: 1.5, kind: 'crush', knock: 8, tellAt: 0.3 },
  spit: { id: 'spit', windup: 0.7, active: 0.15, recover: 0.6, dmg: 1, kind: 'bite', tellAt: 0.3, noParry: false },
  inflate: { id: 'inflate', windup: 0.6, active: 0.3, recover: 0.2, dmg: 0, tell: 'none' },
  spines: { id: 'spines', windup: 0.75, active: 0.5, recover: 1.5, dmg: 1, kind: 'spike', tellAt: 0.3 },
  roll: { id: 'roll', windup: 0.9, active: 3.4, recover: 1.7, dmg: 1.5, unblockable: true, kind: 'spike', tellAt: 0.4, hyper: true, knock: 9 },
  quake: { id: 'quake', windup: 0.8, active: 2.4, recover: 1.8, dmg: 1.5, unblockable: true, kind: 'crush', tellAt: 0.38, hyper: true },
};

// a battered gold crown (a bottle-cap ring, crimped into points), lofted
const goldMat = () => kitMat('ebGold', 16, 16, (x, y) => band([236, 184, 58], y < 4 ? 1.25 : 0.85 + (x % 4 === 0 ? 0.18 : 0), x, y, 0.08), { rough: 0.35, metal: 0.8 });
function crown(): THREE.Mesh {
  const L = new Loft(), N = 14;
  const ring: V3[] = [];
  for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2; ring.push([Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5]); }
  L.tube(ring, () => 0.07, 5, FULL, 0);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2, b: V3 = [Math.cos(a) * 0.5, 0.02, Math.sin(a) * 0.5], tip: V3 = [Math.cos(a) * 0.58, 0.42 + (i % 2) * 0.1, Math.sin(a) * 0.58];
    L.tube([b, [(b[0] + tip[0]) / 2, (b[1] + tip[1]) / 2, (b[2] + tip[2]) / 2], tip], (t) => 0.1 * (1 - t) + 0.01, 4, FULL, 0, { capEnd: true });
  }
  const m = new THREE.Mesh(L.build(), goldMat());
  m.castShadow = true;
  return m;
}
let quillGeo: THREE.BufferGeometry | null = null;
function quill(): THREE.Object3D {
  if (!quillGeo) { const L = new Loft(); L.tube([[-0.25, 0, 0], [0, 0, 0], [0.25, 0, 0]], (t) => 0.04 * (1 - t) + 0.004, 4, FULL, 0, { capStart: true, capEnd: true }); quillGeo = L.build(); }
  return new THREE.Mesh(quillGeo, kitMat('ebQuill', 8, 8, (x, y) => band(x < 4 ? [232, 214, 168] : [120, 92, 60], 1, x, y), { rough: 0.6 }));
}
let blobGeo: THREE.BufferGeometry | null = null;
function gob(): THREE.Object3D {
  blobGeo ??= new THREE.IcosahedronGeometry(0.28, 1);
  return new THREE.Mesh(blobGeo, new THREE.MeshStandardMaterial({ color: '#9ae8ff', emissive: '#2a7aa0', roughness: 0.2, flatShading: true, transparent: true, opacity: 0.85 }));
}

export class EmperorBloat extends BossBase {
  cycles = [
    ['hop', 'spit', 'hop', 'inflate', 'spines', 'spit|hop'],
    ['inflate', 'roll', 'spines', 'hop', 'spit', 'inflate', 'roll'],
    ['quake', 'inflate', 'roll', 'spines', 'hop', 'spit|quake', 'inflate', 'roll'],
  ];
  moves = M;
  loot = ['bloatCrown'];
  private m: FishModel;
  private pivot = new THREE.Group();
  private crownM: THREE.Mesh;
  private puff = 0; private puffT = 0; private puffHold = 0;
  private yaw = 0; private onGround = true; private spin = 0;
  private rollDir = 1; private rollBounces = 0;
  private line: AimLine;
  private geysers: Eruption[] = [];
  private hatched = false;
  private sq = 0;
  constructor(arena: Arena, w: World) {
    super('emperorBloat', arena, { name: 'EMPEROR BLOAT', title: 'Tyrant of the Tide Pools', hp: 135, poise: 100, r: 1.1 });
    this.m = buildFish('pufferfish', 41);
    this.m.group.scale.setScalar(SC);
    this.pivot.add(this.m.group);
    this.crownM = crown();
    this.crownM.scale.setScalar(0.9);
    this.pivot.add(this.crownM);
    this.obj.add(this.pivot);
    this.y = arena.floor + 1.1;
    this.line = new AimLine(w.scene);
    this.branchR = 6;
    this.contact = 0.5;
  }
  private get R() { return 0.95 + this.puff * 0.95; }
  head() { return { x: this.x, y: this.y + this.R + 0.4 }; }
  protected tellPoint() { return this.core.is('spit') ? { x: this.x + this.facing * this.R, y: this.y + 0.1 } : { x: this.x, y: this.y + this.R * 0.6 }; }
  protected want(id: string, w: World) {
    const d = Math.abs(w.player.x - this.x);
    if (id === 'spit') return d > 2.5;
    return true;
  }
  protected approach(dt: number, w: World, _next: string) {
    // waddle-bounces toward a middle distance
    const p = w.player, dx = p.x - this.x;
    if (this.onGround && Math.abs(dx) > 5 && Math.random() < dt * 2) { this.vx = Math.sign(dx) * 2.5; this.vy = 3; this.onGround = false; }
    this.puffT = this.puffHold > 0 ? 1 : 0;
    this.physics(dt, w, 12);
  }
  private physics(dt: number, w: World, g: number, bounce = 0) {
    const a = this.arena;
    this.vy -= g * dt;
    this.vx *= Math.exp(-(this.onGround ? 5 : 0.3) * dt);
    this.x += this.vx * dt; this.y += this.vy * dt;
    if (this.x < a.x0 + this.R) { this.x = a.x0 + this.R; this.vx = Math.abs(this.vx) * (bounce ? 1 : 0.3); }
    if (this.x > a.x1 - this.R) { this.x = a.x1 - this.R; this.vx = -Math.abs(this.vx) * (bounce ? 1 : 0.3); }
    const fl = a.floor + this.R * 0.95;
    if (this.y <= fl) {
      if (!this.onGround || this.vy < -3) { w.fx.silt(this.x, a.floor + 0.05, 6); w.fx.emit('dust', this.x, a.floor + 0.2, { n: 6, spread: 0.6, speed: 1.4, color: '#e8d0a0' }); this.sq = 0.3; }
      this.y = fl;
      if (bounce && this.vy < -2) { this.vy = Math.abs(this.vy) * bounce; this.onGround = false; return true; }
      this.vy = 0; this.onGround = true;
    } else if (this.y > a.top - this.R) { this.y = a.top - this.R; this.vy = Math.min(0, this.vy); }
    return false;
  }
  protected started(w: World, m: MoveDef) {
    const p = w.player;
    if (m.id === 'inflate') { w.sfx('inflate', this.x, 0.9, 0.6); callout(w, 'IT PUFFS UP', this.x, this.y + 2.6, 'hint', 0.36); }
    if (m.id === 'roll') { this.rollDir = Math.sign(p.x - this.x) || 1; this.rollBounces = 0; this.puffT = 1; w.sfx('roar', this.x, 0.6, 1.4); }
    if (m.id === 'quake') { w.sfx('roar', this.x, 0.8, 1.1); this.geysers = []; }
    if (m.id === 'hop') this.rollDir = Math.sign(p.x - this.x) || 1;
  }
  protected run(dt: number, w: World) {
    const c = this.core, m = c.move!, p = w.player, ph = c.phase, k = c.k, a = this.arena;
    this.line.hide();
    switch (m.id) {
      case 'hop': {
        if (ph === 'windup') { this.sq = -0.25 * k; this.facing = Math.sign(p.x - this.x) || 1; this.rollDir = this.facing; this.physics(dt, w, 12); }
        else if (ph === 'active') {
          if (c.justEntered('active')) { const dist = clamp(p.x - this.x, -9, 9); this.vx = dist / 0.9; this.vy = 8.5; this.onGround = false; w.sfx('boing', this.x, 0.6, 0.6); }
          const landed = this.physics(dt, w, 19);
          if (this.onGround && c.t > 0.2 && !c.landed) {
            // the belly flop: it lands on you, or the shocks run out both ways
            c.landed = true;
            w.game.addShake(0.3); w.sfx('thud_heavy', this.x, 0.9, 0.7);
            if (Math.abs(p.x - this.x) < this.R + p.r + 0.3 && p.y < this.y + this.R + 0.5) { c.landed = false; c.strike(w, { x: this.x, y: this.y + 1 }); }
            for (const dir of [-1, 1]) w.add(new GroundShock(this.x + dir * this.R, a.floor, dir, this, 1 * this.core.dmgMul, a, { speed: 6.5, color: '#ffe0a0', h: 0.9 }));
            c.t = m.active;
          }
          void landed;
        } else this.physics(dt, w, 12);
        break;
      }
      case 'spit': {
        if (ph === 'windup') { this.m.setJaw(k); this.sq = 0.15 * k; this.facing = Math.sign(p.x - this.x) || 1; }
        if (c.justEntered('active')) {
          const mx = this.x + this.facing * this.R, my = this.y + 0.1;
          const dx = p.x - mx, dy = p.y - my, l = Math.hypot(dx, dy) || 1, sp = 11;
          const d = new Dart(mx, my, (dx / l) * sp, (dy / l) * sp + 1.5, 1 * this.core.dmgMul, this, gob(), { gravity: 3, trail: '#9ae8ff', kind: 'bite', arena: a });
          w.add(d); w.sfx('gloop', this.x, 0.8, 0.8);
        }
        if (ph === 'recover') this.m.setJaw(0.1);
        this.physics(dt, w, 12);
        break;
      }
      case 'inflate': {
        this.puffT = ph === 'windup' ? k : 1;
        if (c.justEntered('active')) { this.puffHold = this.phase >= 2 ? 6 : 3.5; w.fx.emit('bubble', this.x, this.y, { n: 20, spread: 1.2, speed: 2 }); }
        this.physics(dt, w, 12);
        break;
      }
      case 'spines': {
        this.puffT = 1;
        if (ph === 'windup') { this.spin += dt * 2 * k; this.sq = Math.sin(c.t * 30) * 0.05; }
        if (c.justEntered('active')) {
          // a ring of quills with gaps (the gaps rotate a notch each phase: learnable)
          const n = this.phase >= 3 ? 14 : 12, off = this.phase * 0.35;
          for (let i = 0; i < n; i++) {
            if (i % 4 === 3) continue;
            const ang = off + (i / n) * Math.PI * 2;
            if (Math.sin(ang) < -0.35) continue; // not into the sand
            const sp = 9;
            w.add(new Dart(this.x + Math.cos(ang) * this.R, this.y + Math.sin(ang) * this.R, Math.cos(ang) * sp, Math.sin(ang) * sp, 1 * this.core.dmgMul, this, quill(), { gravity: 2, kind: 'spike', arena: a }));
          }
          w.sfx('swish_c', this.x, 0.9, 0.6); w.game.addShake(0.15);
        }
        if (ph === 'recover') { this.puffHold = 0; this.puffT = 0; this.dizzy(w, c.justEntered('recover')); }
        this.physics(dt, w, 12);
        break;
      }
      case 'roll': {
        this.puffT = 1;
        if (ph === 'windup') {
          this.sq = Math.sin(c.t * 24) * 0.06;
          const ex = this.rollDir > 0 ? a.x1 - 2 : a.x0 + 2;
          this.line.show(this.x, a.floor + 0.4, ex, a.floor + 0.4, k, w.time);
          this.physics(dt, w, 12);
        } else if (ph === 'active') {
          if (c.justEntered('active')) { this.vx = this.rollDir * 9.5; this.vy = 7; this.onGround = false; }
          this.vx = Math.sign(this.vx || this.rollDir) * 9.5;
          if (this.physics(dt, w, 16, 1)) { this.rollBounces++; w.game.addShake(0.15); w.sfx('thud_heavy', this.x, 0.6, 0.8); if (this.vy < 5) this.vy = 7.5; }
          this.spin -= Math.sign(this.vx) * dt * 8;
          const pl = w.player;
          if (Math.hypot(pl.x - this.x, pl.y - this.y) < this.R + pl.r) { c.strike(w, { x: this.x, y: this.y }); c.landed = false; }
        } else { this.puffT = 0; this.puffHold = 0; this.physics(dt, w, 14); this.dizzy(w, c.justEntered('recover')); }
        break;
      }
      case 'quake': {
        if (ph === 'windup') { this.sq = -0.3 * k; this.physics(dt, w, 12); }
        else if (ph === 'active') {
          if (c.justEntered('active')) {
            this.vy = 13; this.vx = 0; this.onGround = false;
            // three geysers: under the blobfish and either side of it, a beat apart
            const xs = [p.x, p.x - 4.5, p.x + 4.5].map((x) => clamp(x, a.x0 + 1.5, a.x1 - 1.5));
            xs.forEach((x, i) => { const e = new Eruption(x, a.floor, this, { dmg: 1.5 * this.core.dmgMul, delay: 1.0 + i * 0.35, dur: 0.6, h: 6, w: 1.6, color: '#bfefff' }, w); w.add(e); this.geysers.push(e); });
            w.emit('beachSurge', { h: 1.6 });
          }
          if (this.physics(dt, w, 16)) void 0;
          if (this.onGround && c.t > 0.4 && !c.landed) { c.landed = true; w.game.addShake(0.5); w.sfx('boom_uw', this.x, 0.8, 0.7); for (const dir of [-1, 1]) w.add(new GroundShock(this.x, a.floor, dir, this, 1.5 * this.core.dmgMul, a, { speed: 8, color: '#ffe0a0' })); }
          if (!this.hatched && c.t > 1.2) { this.hatched = true; for (const s of [-1, 1]) w.add(buildEnemy(w, 'puffer', clamp(this.x + s * 3, a.x0 + 1, a.x1 - 1), a.floor + 2, { arena: a })); }
        } else { this.physics(dt, w, 14); this.dizzy(w, c.justEntered('recover')); }
        break;
      }
    }
  }
  private dizzy(w: World, first: boolean) {
    if (!first) return;
    callout(w, 'DIZZY', this.x, this.y + this.R + 1, 'gold', 0.4);
    w.sfx('deflate', this.x, 0.8, 0.7);
    w.fx.emit('bubble', this.x + this.facing * this.R, this.y, { n: 16, spread: 0.4, speed: 3 });
  }
  protected staggerPose(dt: number, w: World) { this.puffT = 0; this.puffHold = 0; this.physics(dt, w, 14); this.line.hide(); }
  protected idlePose(dt: number, w: World) { this.physics(dt, w, 12); }
  protected introPose(dt: number, w: World, k: number) {
    // it puffs up in rage twice, then deflates with a raspberry
    this.puffT = k < 0.3 ? 1 : k < 0.45 ? 0 : k < 0.75 ? 1 : 0;
    if (k > 0.3 && k < 0.32) w.sfx('inflate', this.x, 0.7, 0.8);
    this.facing = w.player.x >= this.x ? 1 : -1;
    this.physics(dt, w, 12);
  }
  protected transitionPose(dt: number, w: World, k: number) { this.introPose(dt, w, k); this.line.hide(); }
  protected dyingPose(dt: number, w: World, k: number) { this.puffT = 1 - k; this.spin += dt * 6 * (1 - k); this.physics(dt, w, 10); }
  protected onPhase(w: World, n: number) {
    if (n === 2) { this.core.speed = 1.1; this.contact = 0.75; w.emit('beachSurge', { h: 1.2 }); }
    if (n === 3) { this.core.speed = 1.22; this.core.dmgMul = 1.2; this.hatched = false; }
  }
  hit(dmg: number, dx: number, dy: number, w: World, src: Entity | null, kind?: DamageKind): boolean {
    // inflated: spikes out, blows clang off (a heavy cracks the guard) and the spines prick back
    const spiky = this.puff > 0.6 && this.state === 'fight';
    this.core.guard = spiky ? 'all' : 'none';
    const ok = super.hit(dmg, dx, dy, w, src, kind);
    if (!ok && spiky && kind === 'sword') {
      const p = w.player;
      attackPlayer(w, { src: null, dmg: 0.5 * (this.bossMode === 'radiant' ? 99 : 1), x: this.x, y: this.y, kind: 'spike', unblockable: true, knock: 6, name: 'spines' });
      if (Math.random() < 0.5) callout(w, 'SPIKY!', p.x, p.y + 0.9, 'danger', 0.32);
    }
    if (ok) this.m.flash(1, '#ffffff');
    if (ok && this.core.phase === 'stagger') { this.puffHold = 0; this.puffT = 0; }
    return ok;
  }
  protected place(dt: number, w: World) {
    const p = w.player;
    if (this.puffHold > 0 && this.state === 'fight') { this.puffHold -= dt; if (this.puffHold <= 0 && !this.core.busy) { this.puffT = 0; w.sfx('deflate', this.x, 0.6, 0.9); } }
    this.puff = damp(this.puff, this.puffT, 6, dt);
    this.m.setMorph(this.puff);
    this.r = this.R;
    this.contactK = 0.75 + this.puff * 0.2;
    if (!this.core.attacking || this.core.phase === 'windup') this.facing = p.x >= this.x ? 1 : -1;
    this.yaw = damp(this.yaw, this.facing > 0 ? 0 : -Math.PI, 6, dt);
    this.sq = damp(this.sq, 0, 6, dt);
    this.obj.position.set(this.x, this.y, -0.2);
    this.pivot.rotation.set(0, this.yaw, this.spin);
    this.pivot.scale.set(1 + this.sq * 0.6, 1 - this.sq, 1 + this.sq * 0.6);
    // the crown rides the top of the head (it bobs off when it inflates)
    this.crownM.position.set(0.15, this.R * 0.92 + 0.05, 0);
    this.crownM.rotation.set(0.2, 0, -0.15 - this.puff * 0.25);
    this.m.lookAt((p.x - this.x) * this.facing, p.y - this.y);
    this.m.update(dt, Math.abs(this.vx) * 0.3 + 0.4, 0);
    this.m.flash(this.flash * 0.8);
    if (this.core.phase === 'windup' && this.core.move?.unblockable && Math.floor(this.core.t * 12) % 2) this.m.flash(0.5, '#ff3020');
    if (this.state === 'dead' || this.state === 'dying') this.line.hide();
  }
  dispose(w?: World) { super.dispose(w); this.m.dispose(); this.line.dispose(); for (const g of this.geysers) g.alive = false; }
}
void dangerZone;
