// v8f H10 REEF BOSS — THE SMASHER, Peacock Mantis King: a mantis shrimp the size of a rowing boat (the peacock mantis
// model, src/fish/mantis.ts). It punches faster than you can blink and boils the water doing it. The fight is about
// READING ITS STANCE: it rewards waiting and parrying and punishes swinging into it.
//
//   P1  JAB        (white) a straight punch along the seabed (reach ~3 m): parry it
//       ONE-TWO    (white, white, then a heavier white CRACK) learn the rhythm: parry the third for a long stagger
//       STANCE     it raises both clubs and glows blue (a low hum): light blows CLANG off and it COUNTERS at once with a
//                  red punch you can only dodge. Wait it out (it lunges, white) or smash the guard with a heavy / dash.
//       CAVITY     (red) a ring where you float: a cavitation bubble boils there and pops. Move.
//       RISE       (white) if you hang above it, an uppercut straight up
//   P2  coral rains from the reef roof; + DASH-PUNCH (white, aim line: it rockets across the arena) + BARRAGE (four
//       quick white jabs, the last one heavy)
//   P3  the water boils; + BURROW: it digs into the sand (out of reach), erupts under you twice (red rings), then sits
//       dazed half out of its hole: the big punish window. Faster wind-ups throughout.
import * as THREE from 'three';
import type { World, Entity, DamageKind } from '../game/types';
import type { Arena } from '../combat/types';
import type { MoveDef } from '../combat/core';
import { BossBase } from './base';
import { buildMantisModel } from '../fish/mantis';
import { AimLine, dangerZone } from '../combat/telegraph';
import { attackPlayer } from '../combat/resolve';
import { callout } from '../combat/feel';
import { Eruption, rubbleRain } from './hazards';
import { clamp, damp } from '../core/math';

const S = 3.4;
const M: Record<string, MoveDef> = {
  jab: { id: 'jab', windup: 0.55, active: 0.12, recover: 0.55, dmg: 1, kind: 'crush', knock: 6, tellAt: 0.26 },
  one: { id: 'one', windup: 0.5, active: 0.1, recover: 0.12, dmg: 1, kind: 'crush', knock: 4 },
  two: { id: 'two', windup: 0.28, active: 0.1, recover: 0.14, dmg: 1, kind: 'crush', knock: 4, tellAt: 0.2 },
  crack: { id: 'crack', windup: 0.52, active: 0.14, recover: 0.95, dmg: 2, kind: 'crush', knock: 10, guardDmg: 70, tellAt: 0.3 },
  stance: { id: 'stance', windup: 0.35, active: 1.7, recover: 0.05, dmg: 0, tell: 'none' },
  counter: { id: 'counter', windup: 0.2, active: 0.12, recover: 0.7, dmg: 1.5, unblockable: true, kind: 'crush', knock: 9, tellAt: 0.18, hyper: true },
  lunge: { id: 'lunge', windup: 0.32, active: 0.22, recover: 0.8, dmg: 1.5, kind: 'crush', knock: 8, tellAt: 0.22 },
  cavity: { id: 'cavity', windup: 0.7, active: 0.12, recover: 0.6, dmg: 1.5, unblockable: true, kind: 'crush', tell: 'none' },
  rise: { id: 'rise', windup: 0.5, active: 0.18, recover: 0.8, dmg: 1.5, kind: 'crush', knock: 9, tellAt: 0.25 },
  dashpunch: { id: 'dashpunch', windup: 0.8, active: 0.55, recover: 0.9, dmg: 1.5, kind: 'crush', knock: 10, tellAt: 0.3, hyper: true },
  barrage: { id: 'barrage', windup: 0.45, active: 0.08, recover: 0.08, dmg: 0.5, kind: 'crush', knock: 2 },
  bar2: { id: 'bar2', windup: 0.2, active: 0.08, recover: 0.08, dmg: 0.5, kind: 'crush', knock: 2, tellAt: 0.16 },
  bar3: { id: 'bar3', windup: 0.2, active: 0.08, recover: 0.08, dmg: 0.5, kind: 'crush', knock: 2, tellAt: 0.16 },
  bar4: { id: 'bar4', windup: 0.42, active: 0.12, recover: 1.0, dmg: 1.5, kind: 'crush', knock: 10, tellAt: 0.26 },
  burrow: { id: 'burrow', windup: 0.7, active: 3.2, recover: 1.9, dmg: 1.5, unblockable: true, kind: 'crush', tell: 'none', hyper: true },
};
const CHAIN: Record<string, string> = { one: 'two', two: 'crack', barrage: 'bar2', bar2: 'bar3', bar3: 'bar4' };

export class Smasher extends BossBase {
  cycles = [
    ['jab', 'one', 'stance', 'cavity|jab', 'one', 'stance'],
    ['dashpunch', 'one', 'cavity', 'stance', 'barrage', 'jab|dashpunch'],
    ['burrow', 'barrage', 'stance', 'dashpunch', 'cavity', 'one', 'burrow'],
  ];
  moves = M;
  loot = ['smasherClub'];
  private body: THREE.Group;
  private clubs: THREE.Group[];
  private mats: THREE.MeshStandardMaterial[];
  private pivot = new THREE.Group();
  private arm = 0; private armT = 0; private armUp = 0;
  private yaw = 0; private hop = 0; private onGround = true;
  private dashDir = 1; private line: AimLine;
  private pops: { x: number; y: number; t: number }[] = [];
  private sink = 0; private sinkT = 0;
  private erupt: Eruption[] = [];
  private highT = 0; private boil = false;
  private glow = 0; private stanceHit = false;
  private floorY: number;
  constructor(arena: Arena, w: World) {
    super('smasher', arena, { name: 'THE SMASHER', title: 'Peacock Mantis King', hp: 140, poise: 110, r: 1.25 });
    const m = buildMantisModel();
    this.body = m.body; this.clubs = m.clubs; this.mats = m.mats;
    // the king's colours: deeper greens, a hotter club (a per-instance tint over the shared page)
    for (const mt of this.mats) mt.color.setRGB(0.92, 1.0, 0.95);
    this.body.scale.multiplyScalar(S / 1.25 * 1.25);
    this.pivot.add(this.body);
    this.obj.add(this.pivot);
    this.floorY = arena.floor + 0.22 * S;
    this.y = this.floorY;
    this.line = new AimLine(w.scene);
    this.branchR = 4.5;
    this.staggerAt = 0.09;
  }
  head() { return { x: this.x + this.facing * 0.9, y: this.y + 1.2 }; }
  protected tellPoint() { return { x: this.x + this.facing * 1.6, y: this.y + 0.5 }; }
  protected want(id: string, w: World) {
    const p = w.player, dx = Math.abs(p.x - this.x), dy = p.y - this.y;
    if (id === 'jab' || id === 'one' || id === 'barrage') return dx < 4.2 && dy < 2.4;
    if (id === 'rise') return dx < 2.8;
    return true;
  }
  protected approach(dt: number, w: World, next: string) {
    const p = w.player, dx = p.x - this.x;
    // hanging above it: it answers with an uppercut
    this.highT = p.y - this.y > 2.6 && Math.abs(dx) < 3 ? this.highT + dt : 0;
    if (this.highT > 1.1 && next !== 'rise') { this.queued = 'rise'; this.highT = 0; }
    const want = next === 'cavity' || next === 'stance' || next === 'dashpunch' || next === 'burrow' ? Math.abs(dx) > 7 ? 4.5 : 0 : 2.6;
    if (want > 0) this.scuttle(dt, w, p.x - Math.sign(dx || 1) * want, 1);
    else this.scuttle(dt, w, this.x, 0);
    this.armT = -0.2; this.armUp = 0;
  }
  private scuttle(dt: number, w: World, tx: number, k: number) {
    const dx = tx - this.x;
    if (this.onGround && Math.abs(dx) > 0.6 && this.hop <= 0 && k > 0) {
      this.vx = Math.sign(dx) * (3.2 + Math.random() * 0.8) * k; this.vy = 2.2;
      this.onGround = false; this.hop = 0.42;
      w.sfx('click', this.x, 0.35, 0.7);
    }
    this.hop -= dt;
    this.physics(dt, w);
  }
  private physics(dt: number, w: World) {
    const a = this.arena;
    this.vy -= 9 * dt;
    this.vx *= Math.exp(-(this.onGround ? 6 : 0.9) * dt);
    this.x = clamp(this.x + this.vx * dt, a.x0 + 1.4, a.x1 - 1.4); this.y += this.vy * dt;
    if (this.y <= this.floorY) { if (!this.onGround) { w.fx.silt(this.x, a.floor + 0.05, 5); w.game.addShake(0.04); } this.y = this.floorY; this.vy = 0; this.onGround = true; }
  }
  protected started(w: World, m: MoveDef) {
    const p = w.player;
    this.stanceHit = false;
    if (m.id === 'stance') { w.sfx('sonar', this.x, 0.7, 1.6); w.sfx('charge', this.x, 0.5, 1.4); callout(w, 'STANCE', this.x, this.y + 2.6, 'hint', 0.36); }
    if (m.id === 'cavity') { this.pops.push({ x: p.x, y: p.y, t: 1.15 / this.core.speed }); dangerZone(w, p.x, p.y, 1.4, 1.15 / this.core.speed, true); w.sfx('steam', p.x, 0.5, 1.6); }
    if (m.id === 'dashpunch') { this.dashDir = Math.sign(p.x - this.x) || 1; w.sfx('k_glass', this.x, 0.5, 0.7); }
    if (m.id === 'burrow') { w.sfx('uw_rumble', this.x, 0.8, 0.9); callout(w, 'IT DIGS', this.x, this.y + 2.4, 'danger', 0.4); }
  }
  protected run(dt: number, w: World) {
    const c = this.core, m = c.move!, p = w.player, ph = c.phase, k = c.k;
    const dx = p.x - this.x;
    if (ph === 'windup' && k < 0.7 && m.id !== 'dashpunch') this.facing = dx >= 0 ? 1 : -1;
    this.line.hide();
    switch (m.id) {
      case 'jab': case 'one': case 'two': case 'crack': case 'lunge': case 'counter':
      case 'barrage': case 'bar2': case 'bar3': case 'bar4': {
        if (ph === 'windup') { this.armT = -0.7 - (m.id === 'crack' || m.id === 'bar4' ? 0.3 : 0); this.armUp = 0; if (m.unblockable && Math.floor(c.t * 14) % 2) this.flashRed(0.6); }
        if (c.justEntered('active')) {
          const reach = m.id === 'lunge' || m.id === 'counter' ? 2.2 : 0;
          this.vx = this.facing * (reach ? 9 : m.id === 'crack' || m.id === 'bar4' ? 5 : 3);
          this.pop(w, this.x + this.facing * 2.6, this.y + 0.3, m.id === 'crack' || m.id === 'bar4' || m.id === 'counter');
        }
        if (ph === 'active') {
          this.armT = 1;
          const tipX = this.x + this.facing * 3.0;
          if (!c.landed && Math.abs(p.y - (this.y + 0.3)) < 1.3 && (p.x - this.x) * this.facing > -0.3 && Math.abs(p.x - this.x) < 3.2 + p.r) c.strike(w, { x: this.x + this.facing * 1.2, y: this.y + 0.3 });
          void tipX;
        }
        if (ph === 'recover') {
          this.armT = 0.2;
          const nx = CHAIN[m.id];
          if (nx && c.k > 0.15) c.start(M[nx]);
        }
        this.physics(dt, w);
        break;
      }
      case 'rise': {
        if (ph === 'windup') { this.armT = -0.9; this.armUp = 1; this.y = this.floorY - k * 0.3; }
        if (c.justEntered('active')) { this.vy = 7; this.onGround = false; this.pop(w, this.x + this.facing * 0.8, this.y + 3, true); }
        if (ph === 'active') {
          this.armT = 1; this.armUp = 1;
          if (!c.landed && Math.abs(p.x - this.x) < 1.6 + p.r && p.y > this.y - 0.5 && p.y < this.y + 6) c.strike(w, { x: this.x, y: this.y });
        }
        this.physics(dt, w);
        break;
      }
      case 'stance': {
        this.armT = -1.1; this.armUp = 0.35;
        c.guard = ph === 'active' ? 'all' : 'none';
        this.glow = ph === 'active' ? 0.55 + 0.25 * Math.sin(c.t * 18) : this.glow;
        if (ph === 'active' && Math.random() < dt * 14) w.fx.emit('glow', this.x + this.facing * 1.4, this.y + 0.8, { n: 1, size: 0.8, life: 0.2, color: '#7fd8ff', alpha: 0.6 });
        if (ph === 'recover' || (ph === 'active' && c.k >= 0.99)) { c.guard = 'none'; this.glow = 0; c.start(M.lunge); }
        this.physics(dt, w);
        break;
      }
      case 'cavity': {
        this.armT = ph === 'windup' ? -0.8 : 1;
        if (c.justEntered('active')) this.pop(w, this.x + this.facing * 2.4, this.y + 0.3, true);
        this.physics(dt, w);
        break;
      }
      case 'dashpunch': {
        const a = this.arena;
        if (ph === 'windup') {
          this.armT = -1; this.facing = this.dashDir;
          const ex = this.dashDir > 0 ? a.x1 - 1.4 : a.x0 + 1.4;
          this.line.show(this.x, this.y + 0.3, ex, this.y + 0.3, k, w.time);
          this.vx = damp(this.vx, -this.dashDir * 1.5, 4, dt);
          this.x += this.vx * dt;
        } else if (ph === 'active') {
          this.armT = 1;
          this.vx = this.dashDir * 19;
          this.x = clamp(this.x + this.vx * dt, a.x0 + 1.4, a.x1 - 1.4);
          if (Math.random() < dt * 40) w.fx.emit('bubble', this.x - this.dashDir, this.y + 0.3, { n: 1, spread: 0.3 });
          if (!c.landed && Math.abs(p.x - this.x) < 1.8 + p.r && Math.abs(p.y - this.y - 0.3) < 1.4) c.strike(w, { x: this.x, y: this.y });
          if ((this.dashDir > 0 && this.x >= a.x1 - 1.5) || (this.dashDir < 0 && this.x <= a.x0 + 1.5)) { if (c.t > 0.08) { w.game.addShake(0.3); w.sfx('rock_hit', this.x, 0.8, 0.6); w.fx.silt(this.x, this.y, 10); c.t = m.active; } }
        } else { this.vx = damp(this.vx, 0, 5, dt); this.armT = 0.1; }
        break;
      }
      case 'burrow': this.runBurrow(dt, w); break;
    }
  }
  private runBurrow(dt: number, w: World) {
    const c = this.core, ph = c.phase, p = w.player, a = this.arena;
    if (ph === 'windup') { this.sinkT = c.k; this.armT = -0.5; if (Math.random() < dt * 30) w.fx.silt(this.x + (Math.random() - 0.5) * 2, a.floor, 2); }
    else if (ph === 'active') {
      this.sinkT = 1;
      // under the sand it moves to the blobfish; two eruptions, each with its ring
      const t = c.t;
      if (this.erupt.length === 0 && t > 0.4) this.erupt.push(this.burst(w, p.x));
      if (this.erupt.length === 1 && t > 1.7) this.erupt.push(this.burst(w, p.x));
      const last = this.erupt[this.erupt.length - 1];
      if (last) { this.x = damp(this.x, last.x, 6, dt); this.sinkT = last.firing ? 0.1 : 1; if (last.firing && !c.landed && Math.abs(p.x - last.x) < 1.6 + p.r && p.y < a.floor + 4.5) { c.strike(w, { x: last.x, y: a.floor }); c.landed = false; } }
    } else {
      // dazed, half out of its hole: the punish window
      this.erupt = [];
      this.sinkT = 0.35; this.armT = -0.1;
      if (c.justEntered('recover')) { callout(w, 'DAZED', this.x, this.y + 1.8, 'gold', 0.4); w.sfx('boing', this.x, 0.4, 0.6); }
    }
    this.vx = 0;
  }
  private burst(w: World, x: number) {
    const a = this.arena;
    const e = new Eruption(clamp(x, a.x0 + 1.5, a.x1 - 1.5), a.floor, this, { dmg: 1.5, delay: 0.85 / this.core.speed, dur: 0.5, h: 4.5, w: 2 }, w);
    w.add(e);
    return e;
  }
  /** a cavitation flash at a club's tip */
  private pop(w: World, x: number, y: number, big: boolean) {
    w.sfx('snap', x, 1, big ? 0.6 : 0.85); w.game.addShake(big ? 0.18 : 0.1);
    w.fx.emit('ring', x, y, { size: 0.3, size1: big ? 2.6 : 1.4, life: 0.24, color: big ? '#ffb0a0' : '#e0faff', add: true, spread: 0 });
    w.fx.emit('bubble', x, y, { n: big ? 18 : 10, spread: 0.3, speed: 2.4 });
    w.fx.light(x, y, '#e0f8ff', 6, 0.1);
  }
  private flashRed(k: number) { for (const m of this.mats) m.emissive.setRGB(k, k * 0.12, k * 0.08); }
  protected staggerPose(dt: number, w: World) { this.armT = -0.2; this.armUp = 0; this.sinkT = 0; this.core.guard = 'none'; this.glow = 0; this.physics(dt, w); this.line.hide(); }
  protected idlePose(dt: number, w: World) { this.armT = -0.2; this.armUp = 0; this.physics(dt, w); }
  protected introPose(dt: number, w: World, k: number) {
    // it bursts up out of the sand and drums its clubs together
    this.sinkT = 1 - clamp(k * 2, 0, 1);
    this.armT = k > 0.5 ? (Math.sin(k * 40) > 0 ? 1 : -1) : -0.5;
    this.armUp = k > 0.5 ? 0.6 : 0;
    if (k > 0.5 && Math.random() < 0.2) this.pop(w, this.x + this.facing * 1.6, this.y + 1.2, false);
    this.facing = w.player.x >= this.x ? 1 : -1;
    void dt;
  }
  protected transitionPose(dt: number, w: World, k: number) { this.introPose(dt, w, Math.max(0.55, k)); this.core.guard = 'none'; this.glow = 0; this.erupt = []; this.line.hide(); }
  protected dyingPose(dt: number, _w: World, k: number) { this.armT = -1.2 * k; this.armUp = 0; this.pivot.rotation.x = k * 1.4; this.line.hide(); void dt; }
  protected onPhase(w: World, n: number) {
    if (n === 2) { this.core.speed = 1.12; rubbleRain(w, this.arena, this, 6, { avoidX: this.x, dmg: 1 }); w.sfx('creak', this.x, 0.7, 0.7); }
    if (n === 3) { this.core.speed = 1.25; this.core.dmgMul = 1.2; this.boil = true; rubbleRain(w, this.arena, this, 8, { avoidX: this.x, dmg: 1 }); callout(w, 'THE WATER BOILS', w.player.x, w.player.y + 1.6, 'danger', 0.4); }
  }
  hit(dmg: number, dx: number, dy: number, w: World, src: Entity | null, kind?: DamageKind): boolean {
    // under the sand: out of reach
    if (this.sink > 0.7 && this.state === 'fight') { w.sfx('rock_hit', this.x, 0.4, 1.4); return false; }
    const stance = this.core.is('stance') && this.core.phase === 'active';
    const ok = super.hit(dmg, dx, dy, w, src, kind);
    // a blow clanged off the stance: the counter, at once
    if (!ok && stance && this.state === 'fight' && !this.stanceHit) {
      this.stanceHit = true;
      this.core.guard = 'none'; this.glow = 0;
      this.core.start(M.counter);
      callout(w, 'COUNTER!', this.x, this.y + 2.4, 'danger', 0.45);
      w.sfx('k_glass', this.x, 0.8, 0.5);
    }
    if (ok) for (const m of this.mats) m.emissive.setRGB(1, 1, 1);
    return ok;
  }
  protected place(dt: number, w: World) {
    // the pending cavitation pops
    for (const q of this.pops) {
      q.t -= dt;
      if (q.t <= 0) {
        const p = w.player;
        this.pop(w, q.x, q.y, true);
        w.fx.explosion(q.x, q.y, 0.6);
        if (Math.hypot(p.x - q.x, p.y - q.y) < 1.4 + p.r) attackPlayer(w, { src: this, dmg: 1.5 * this.core.dmgMul, x: q.x, y: q.y, kind: 'explosion', unblockable: true, knock: 8, name: 'cavitation' });
      }
    }
    this.pops = this.pops.filter((q) => q.t > 0);
    // P3: the boiling water: a stray bubble pops near the blobfish every few seconds (a small ring first)
    if (this.boil && this.state === 'fight' && Math.random() < dt * 0.35) {
      const p = w.player, x = clamp(p.x + (Math.random() - 0.5) * 6, this.arena.x0 + 1, this.arena.x1 - 1), y = clamp(p.y + (Math.random() - 0.5) * 3, this.arena.floor + 0.8, this.arena.top - 1);
      this.pops.push({ x, y, t: 1.3 }); dangerZone(w, x, y, 1.2, 1.3, true);
    }
    this.sink = damp(this.sink, this.sinkT, 6, dt);
    if (this.core.phase !== 'active' || !this.core.is('burrow')) { if (!(this.state === 'intro' || this.state === 'transition')) this.sinkT = this.core.is('burrow') ? this.sinkT : 0; }
    this.arm = damp(this.arm, this.armT, this.core.phase === 'active' ? 60 : 10, dt);
    for (const [i, g] of this.clubs.entries()) {
      const a = this.arm;
      g.rotation.set(0, 0, (a > 0 ? -0.2 + a * 0.2 - i * 0.05 : -1.9 - a * 0.8) + this.armUp * 1.2);
      (g.children[1] as THREE.Object3D).rotation.set(0, 0, a > 0 ? 0 : 2.6);
    }
    this.yaw = damp(this.yaw, this.facing > 0 ? 0 : -Math.PI, 10, dt);
    this.pivot.rotation.set(this.pivot.rotation.x, this.yaw - 0.35 * this.facing, this.onGround ? 0 : clamp(this.vy * 0.05, -0.3, 0.3));
    this.obj.position.set(this.x, this.y - this.sink * S * 0.55, 0);
    this.r = this.sink > 0.7 ? 0.01 : 1.25;
    // tells and hits on the shell: red flicker on unblockable wind-ups, the stance's blue glow, the hit flash
    const red = this.core.phase === 'windup' && !!this.core.move?.unblockable && Math.floor(this.core.t * 14) % 2 === 0;
    const f = Math.max(this.core.hitFlash * 0.8, this.flash * 0.6);
    for (const m of this.mats) {
      if (red) m.emissive.setRGB(0.7, 0.08, 0.05);
      else if (this.glow > 0) m.emissive.setRGB(f + this.glow * 0.15, f + this.glow * 0.55, f + this.glow);
      else m.emissive.setRGB(f, f, f);
    }
    if (this.state === 'dead' || this.state === 'dying') this.line.hide();
    void w;
  }
  dispose(w?: World) { super.dispose(w); this.line.dispose(); for (const m of this.mats) m.dispose(); }
}
