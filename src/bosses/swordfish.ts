// v8f H10 KELP BOSS — SIR ESPADON, Duelist of the Kelp: an old swordfish fencer (the swordfish model, src/fish/
// swordfish.ts: the sword, the sickle fin, three healed scars). A true duel: everything it does is a fencing move,
// almost everything can be parried, and it is the boss that punishes GUESSING. Its rules:
//   THRUST   (white) the aim line from its sword locks, then it lunges along it: parry, or side-step the line
//   FEINT    (white glint, then nothing!) it draws back... and the real thrust follows with a second glint. A parry on
//            the first glint is wasted: wait for the second.
//   FLURRY   (white x3, then a heavier fourth) close-range cuts in a rhythm: parry the fourth for a long stagger
//   EN GARDE it holds the sword up (a ringing hum, a blue edge): light blows are parried BY IT and it ripostes (red,
//            fast). Wait, or break the guard with a heavy / dash-strike.
//   P2  the current: the kelp leans, the water pulls one way then the other (bubbles show which); + CROSSING (red):
//       it leaves the arena and makes three passes, each row shown by its line first
//   P3  + WHIRLPOOL (red): it spins on its sword like a drill and drags you in, then bursts: swim away hard
import * as THREE from 'three';
import type { World, Entity, DamageKind } from '../game/types';
import type { Arena } from '../combat/types';
import type { MoveDef } from '../combat/core';
import { BossBase } from './base';
import { buildFish, type FishModel } from '../fish';
import { AimLine, dangerZone, glint } from '../combat/telegraph';
import { callout } from '../combat/feel';
import { clamp, damp, segDist } from '../core/math';

const SC = 2.0;
const M: Record<string, MoveDef> = {
  thrust: { id: 'thrust', windup: 0.8, active: 0.42, recover: 0.75, dmg: 1.5, kind: 'spike', knock: 8, tellAt: 0.28 },
  feint: { id: 'feint', windup: 0.72, active: 0.1, recover: 0.05, dmg: 0, kind: 'spike', tellAt: 0.3 },
  thrust2: { id: 'thrust2', windup: 0.45, active: 0.4, recover: 0.85, dmg: 1.5, kind: 'spike', knock: 8, tellAt: 0.3 },
  cut1: { id: 'cut1', windup: 0.48, active: 0.12, recover: 0.1, dmg: 1, kind: 'spike', knock: 3, tellAt: 0.25 },
  cut2: { id: 'cut2', windup: 0.26, active: 0.12, recover: 0.1, dmg: 1, kind: 'spike', knock: 3, tellAt: 0.2 },
  cut3: { id: 'cut3', windup: 0.26, active: 0.12, recover: 0.12, dmg: 1, kind: 'spike', knock: 3, tellAt: 0.2 },
  cut4: { id: 'cut4', windup: 0.5, active: 0.16, recover: 1.0, dmg: 2, kind: 'spike', knock: 9, tellAt: 0.3, guardDmg: 70 },
  garde: { id: 'garde', windup: 0.3, active: 1.6, recover: 0.05, dmg: 0, tell: 'none' },
  riposte: { id: 'riposte', windup: 0.2, active: 0.14, recover: 0.7, dmg: 1.5, unblockable: true, kind: 'spike', knock: 9, tellAt: 0.18, hyper: true },
  crossing: { id: 'crossing', windup: 0.7, active: 4.2, recover: 0.9, dmg: 1.5, unblockable: true, kind: 'spike', tell: 'none', hyper: true, knock: 9 },
  whirl: { id: 'whirl', windup: 0.7, active: 2.2, recover: 1.5, dmg: 2, unblockable: true, kind: 'spike', tellAt: 0.35, hyper: true, knock: 12 },
};
const CHAIN: Record<string, string> = { cut1: 'cut2', cut2: 'cut3', cut3: 'cut4' };

export class SirEspadon extends BossBase {
  cycles = [
    ['thrust', 'cut1', 'garde', 'feint', 'thrust|cut1'],
    ['crossing', 'feint', 'cut1', 'garde', 'thrust', 'feint|crossing'],
    ['whirl', 'feint', 'crossing', 'cut1', 'garde', 'thrust', 'feint|whirl'],
  ];
  moves = M;
  loot = ['espadonBlade'];
  private m: FishModel;
  private pivot = new THREE.Group();
  private yaw = 0; private pitch = 0; private roll = 0;
  private dir = { x: 1, y: 0 };
  private line: AimLine;
  private glow = 0; private parriedHit = false;
  private pass = -1; private passY = 0; private passDir = 1; private passT = 0;
  private current = 0; private currentT = 0; private currentDir = 1;
  constructor(arena: Arena, w: World) {
    super('espadon', arena, { name: 'SIR ESPADON', title: 'Duelist of the Kelp', hp: 135, poise: 95, r: 0.95, y: arena.floor + (arena.top - arena.floor) * 0.5 });
    this.m = buildFish('swordfish', 9);
    this.m.group.scale.setScalar(SC);
    this.pivot.add(this.m.group);
    this.obj.add(this.pivot);
    this.line = new AimLine(w.scene);
    this.branchR = 5.5;
    this.staggerAt = 0.085;
  }
  /** the sword's tip in the world */
  private tip() { const L = this.m.length * SC * 0.5; return { x: this.x + this.dir.x * L, y: this.y + this.dir.y * L }; }
  head() { return { x: this.x + this.dir.x * 0.6, y: this.y + 0.9 }; }
  protected tellPoint() { return this.tip(); }
  protected want(id: string, w: World) {
    const p = w.player, d = Math.hypot(p.x - this.x, p.y - this.y);
    if (id === 'cut1') return d < 4.6;
    if (id === 'thrust' || id === 'feint') return d < 10;
    return true;
  }
  private aimAt(w: World, dt: number, rate = 8) {
    const p = w.player, dx = p.x - this.x, dy = p.y - this.y, l = Math.hypot(dx, dy) || 1;
    this.dir.x = damp(this.dir.x, dx / l, rate, dt); this.dir.y = damp(this.dir.y, dy / l, rate, dt);
    const n = Math.hypot(this.dir.x, this.dir.y) || 1; this.dir.x /= n; this.dir.y /= n;
  }
  private keepIn() { const a = this.arena; this.x = clamp(this.x, a.x0 + 1.2, a.x1 - 1.2); this.y = clamp(this.y, a.floor + 1.1, a.top - 1.0); }
  protected approach(dt: number, w: World, next: string) {
    // circles at a fencing distance, level with the blobfish, always facing it
    const p = w.player, a = this.arena;
    const want = next === 'cut1' ? 3.2 : 6;
    const side = Math.sign(this.x - p.x) || 1;
    const tx = clamp(p.x + side * want, a.x0 + 2, a.x1 - 2), ty = clamp(p.y + Math.sin(this.st * 1.3) * 0.8, a.floor + 1.4, a.top - 1.4);
    this.vx = damp(this.vx, clamp((tx - this.x) * 2, -5, 5), 3, dt);
    this.vy = damp(this.vy, clamp((ty - this.y) * 2, -4, 4), 3, dt);
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.keepIn();
    this.aimAt(w, dt, 6);
  }
  protected started(w: World, m: MoveDef) {
    this.parriedHit = false;
    if (m.id === 'garde') { w.sfx('sw_clang', this.x, 0.6, 1.8); w.sfx('sonar', this.x, 0.5, 1.9); callout(w, 'EN GARDE', this.x, this.y + 2, 'hint', 0.36); }
    if (m.id === 'crossing') { this.pass = -1; this.passT = 0; w.sfx('swish_c', this.x, 0.8, 0.5); }
    if (m.id === 'whirl') { w.sfx('flood_rush', this.x, 0.7, 0.9); callout(w, 'WHIRLPOOL', this.x, this.y + 2.2, 'danger', 0.42); }
  }
  protected run(dt: number, w: World) {
    const c = this.core, m = c.move!, p = w.player, ph = c.phase, k = c.k, a = this.arena;
    this.line.hide();
    switch (m.id) {
      case 'thrust': case 'thrust2': case 'feint': {
        if (ph === 'windup') {
          if (k < 0.75) this.aimAt(w, dt, 10);
          // draw back, the line from the tip
          this.vx = damp(this.vx, -this.dir.x * 1.8, 5, dt); this.vy = damp(this.vy, -this.dir.y * 1.8, 5, dt);
          this.x += this.vx * dt; this.y += this.vy * dt; this.keepIn();
          const t = this.tip();
          if (m.id !== 'feint' || k < 0.85) this.line.show(t.x, t.y, t.x + this.dir.x * 8, t.y + this.dir.y * 8, k, w.time);
        } else if (ph === 'active') {
          if (m.id === 'feint') {
            // the fake: it flinches back and the real thrust follows
            if (c.justEntered('active')) { this.vx = -this.dir.x * 4; this.vy = -this.dir.y * 4; w.sfx('swish_a', this.x, 0.5, 1.4); }
            this.x += this.vx * dt; this.y += this.vy * dt; this.keepIn();
            if (c.k >= 0.95) c.start(M.thrust2);
            break;
          }
          if (c.justEntered('active')) { w.sfx('swish_c', this.x, 1, 0.55); w.sfx('magic_whoosh', this.x, 0.6, 0.7); }
          this.vx = this.dir.x * 20; this.vy = this.dir.y * 20;
          this.x += this.vx * dt; this.y += this.vy * dt; this.keepIn();
          if (Math.random() < dt * 40) w.fx.emit('bubble', this.x - this.dir.x, this.y - this.dir.y, { n: 1, spread: 0.2 });
          this.bladeHit(w);
        } else { this.vx = damp(this.vx, 0, 4, dt); this.vy = damp(this.vy, 0, 4, dt); this.x += this.vx * dt; this.y += this.vy * dt; this.keepIn(); }
        break;
      }
      case 'cut1': case 'cut2': case 'cut3': case 'cut4': {
        if (ph === 'windup') { this.aimAt(w, dt, 12); this.roll = damp(this.roll, (m.id === 'cut2' || m.id === 'cut4' ? -1 : 1) * 0.6, 10, dt); }
        if (ph === 'active') {
          if (c.justEntered('active')) { w.sfx('swish_b', this.x, 0.9, m.id === 'cut4' ? 0.6 : 0.9); w.fx.slash(this.tip().x, this.tip().y, Math.atan2(this.dir.y, this.dir.x) + (m.id === 'cut2' ? -1 : 1) * 0.8, 1.6, '#e0f0ff'); }
          // a cut swings the sword across: a short lunge and a wide arc
          this.roll = damp(this.roll, (m.id === 'cut2' || m.id === 'cut4' ? 1 : -1) * 0.6, 30, dt);
          this.x += this.dir.x * (m.id === 'cut4' ? 10 : 6) * dt; this.y += this.dir.y * 6 * dt; this.keepIn();
          this.bladeHit(w, 0.9);
        }
        if (ph === 'recover') { const nx = CHAIN[m.id]; if (nx && c.k > 0.1) c.start(M[nx]); this.roll = damp(this.roll, 0, 5, dt); }
        break;
      }
      case 'riposte': {
        if (ph === 'windup') { this.aimAt(w, dt, 20); this.glow = 0; }
        if (ph === 'active') { if (c.justEntered('active')) w.sfx('swish_c', this.x, 1, 0.7); this.x += this.dir.x * 12 * dt; this.y += this.dir.y * 12 * dt; this.keepIn(); this.bladeHit(w, 1.0); }
        break;
      }
      case 'garde': {
        this.aimAt(w, dt, 4);
        this.core.guard = ph === 'active' ? 'all' : 'none';
        this.glow = ph === 'active' ? 0.6 + 0.3 * Math.sin(c.t * 16) : 0;
        this.vx = damp(this.vx, 0, 4, dt); this.vy = damp(this.vy, 0, 4, dt);
        if (ph === 'active' && c.k >= 0.99) { this.core.guard = 'none'; this.glow = 0; c.start(M.thrust2); }
        break;
      }
      case 'crossing': this.runCrossing(dt, w); break;
      case 'whirl': {
        if (ph === 'windup') { this.dir.x = 0; this.dir.y = 1; this.roll += dt * 10 * k; }
        else if (ph === 'active') {
          this.roll += dt * 30; this.dir.x = 0; this.dir.y = 1;
          const dx = this.x - p.x, dy = this.y - p.y, d = Math.hypot(dx, dy) || 1;
          const pull = clamp(10 - d, 1, 8) * 2.6;
          (p as unknown as { applyForce?(x: number, y: number): void }).applyForce?.((dx / d) * pull, (dy / d) * pull);
          if (Math.random() < dt * 50) { const an = Math.random() * Math.PI * 2, rr = 2 + Math.random() * 5; w.fx.emit('bubbleS', this.x + Math.cos(an) * rr, this.y + Math.sin(an) * rr, { n: 1, vx: -Math.sin(an) * 6 - Math.cos(an) * 3, vy: Math.cos(an) * 6 - Math.sin(an) * 3, life: 0.5, drag: 0 }); }
          if (c.t > m.active - 0.45 && c.t - dt <= m.active - 0.45) dangerZone(w, this.x, this.y, 3, 0.45, true, () => ({ x: this.x, y: this.y }));
          if (c.k > 0.97 && !c.landed) {
            w.fx.shockwave(this.x, this.y, 3.4, '#c0f0ff'); w.sfx('boom_uw', this.x, 0.8, 0.9); w.game.addShake(0.35);
            if (d < 3 + p.r) c.strike(w, { x: this.x, y: this.y });
            c.landed = true;
          }
        } else this.roll = damp(this.roll % (Math.PI * 2), 0, 3, dt);
        break;
      }
    }
    void a;
  }
  private runCrossing(dt: number, w: World) {
    const c = this.core, ph = c.phase, p = w.player, a = this.arena;
    if (ph === 'windup') { this.vx = damp(this.vx, -Math.sign(p.x - this.x) * 6, 3, dt); this.x += this.vx * dt; return; }
    if (ph !== 'active') { this.keepIn(); return; }
    // three passes: each row is shown (line) for 0.65 s, then it shoots across along it
    this.passT -= dt;
    if (this.pass < 0 || (this.passT <= 0 && this.pass < 3 && this.passT > -9)) {
      if (this.pass >= 2) { this.pass = 3; c.t = Math.max(c.t, M.crossing.active - 0.01); return; }
      this.pass++;
      this.passDir = this.pass % 2 === 0 ? (p.x > (a.x0 + a.x1) / 2 ? 1 : -1) : -this.passDir;
      this.passY = clamp(p.y, a.floor + 1, a.top - 1);
      this.passT = 1.35 / this.core.speed;
      this.x = this.passDir > 0 ? a.x0 - 3 : a.x1 + 3; this.y = this.passY;
      this.dir.x = this.passDir; this.dir.y = 0;
      glint(w, this.passDir > 0 ? a.x0 + 0.6 : a.x1 - 0.6, this.passY, { red: true, size: 1.2 });
      c.landed = false;
    }
    const showing = this.passT > 0.7 / this.core.speed;
    if (showing) {
      const x0 = this.passDir > 0 ? a.x0 : a.x1, x1 = this.passDir > 0 ? a.x1 : a.x0;
      this.line.show(x0, this.passY, x1, this.passY, 1 - (this.passT - 0.7) / 0.65, w.time);
    } else {
      this.x += this.passDir * 26 * dt;
      if (Math.random() < dt * 40) w.fx.emit('bubble', this.x - this.passDir, this.y, { n: 1, spread: 0.3 });
      if (Math.abs(this.x - (a.x0 + a.x1) / 2) < 1) w.sfx('swish_c', this.x, 0.7, 0.6);
      this.bladeHit(w, 1.1, true);
    }
  }
  /** the sword (body to tip) against the blobfish */
  private bladeHit(w: World, extra = 0.6, repeat = false) {
    const c = this.core, p = w.player, t = this.tip();
    if (!repeat && c.landed) return;
    if (segDist(p.x, p.y, this.x - this.dir.x * 0.8, this.y - this.dir.y * 0.8, t.x, t.y).d < extra + p.r) {
      const r = c.strike(w, { x: this.x, y: this.y });
      if (repeat && r !== 'hit') c.landed = false;
      if (r === 'parried') { this.vx = -this.dir.x * 6; this.vy = -this.dir.y * 6; }
    }
  }
  protected staggerPose(dt: number) { this.vx = damp(this.vx, 0, 3, dt); this.vy = damp(this.vy, -0.6, 3, dt); this.x += this.vx * dt; this.y += this.vy * dt; this.keepIn(); this.roll = damp(this.roll, 0.9, 4, dt); this.core.guard = 'none'; this.glow = 0; this.line.hide(); }
  protected idlePose(dt: number, w: World) { this.aimAt(w, dt, 3); this.y += Math.sin(this.st * 1.4) * dt * 0.3; }
  protected introPose(dt: number, w: World, k: number) {
    // a salute: the sword raised, then levelled at the blobfish
    this.aimAt(w, dt, 3);
    if (k < 0.6) { this.dir.x = Math.sign(w.player.x - this.x) * 0.3; this.dir.y = 0.95; }
    if (k > 0.6 && k < 0.63) { w.sfx('sw_clang', this.x, 0.8, 1.3); glint(w, this.tip().x, this.tip().y, { size: 1.1, sound: false }); }
    this.roll = Math.sin(k * 8) * 0.2;
  }
  protected transitionPose(dt: number, w: World, k: number) { this.introPose(dt, w, k); this.core.guard = 'none'; this.glow = 0; this.line.hide(); this.keepIn(); }
  protected dyingPose(dt: number, _w: World, k: number) { this.dir.y = damp(this.dir.y, -0.8, 1, dt); this.roll += dt * 2 * (1 - k); this.y = damp(this.y, this.arena.floor + 1, 0.6, dt); this.line.hide(); }
  protected onPhase(w: World, n: number) {
    if (n === 2) { this.core.speed = 1.1; this.current = 1; this.currentT = 0; callout(w, 'THE CURRENT TURNS', w.player.x, w.player.y + 1.4, 'danger', 0.4); }
    if (n === 3) { this.core.speed = 1.25; this.core.dmgMul = 1.2; this.current = 1.4; }
  }
  hit(dmg: number, dx: number, dy: number, w: World, src: Entity | null, kind?: DamageKind): boolean {
    const garde = this.core.is('garde') && this.core.phase === 'active';
    // crossing outside the arena: out of reach
    if (this.core.is('crossing') && (this.x < this.arena.x0 || this.x > this.arena.x1)) return false;
    const ok = super.hit(dmg, dx, dy, w, src, kind);
    if (!ok && garde && !this.parriedHit && this.state === 'fight') {
      this.parriedHit = true;
      this.core.guard = 'none'; this.glow = 0;
      this.core.start(M.riposte);
      callout(w, 'RIPOSTE!', this.x, this.y + 2, 'danger', 0.45);
      w.sfx('sw_clang', this.x, 1, 1.2);
    }
    if (ok) this.m.flash(1, '#ffffff');
    return ok;
  }
  protected place(dt: number, w: World) {
    // P2+: the current pulls one way, then the other, every few seconds (bubble streaks show it)
    if (this.current > 0 && this.state === 'fight') {
      this.currentT -= dt;
      if (this.currentT <= 0) { this.currentT = 5; this.currentDir = -this.currentDir; w.sfx('flood_rush', w.player.x, 0.35, 1.2); }
      const p = w.player as unknown as { applyForce?(x: number, y: number): void; x: number; y: number };
      const ramp = clamp((5 - this.currentT) / 0.8, 0, 1) * clamp(this.currentT / 0.6, 0, 1);
      p.applyForce?.(this.currentDir * 7 * this.current * ramp, 0);
      if (Math.random() < dt * 25 * ramp) w.fx.emit('bubbleS', p.x - this.currentDir * 6 + (Math.random() - 0.5) * 3, p.y + (Math.random() - 0.5) * 5, { n: 1, vx: this.currentDir * 7, vy: 0.2, life: 0.9, drag: 0 });
    }
    const f = this.dir.x >= 0 ? 1 : -1;
    this.facing = f;
    this.yaw = damp(this.yaw, f > 0 ? 0 : -Math.PI, 8, dt);
    this.pitch = damp(this.pitch, Math.atan2(this.dir.y, Math.abs(this.dir.x)), 10, dt);
    this.obj.position.set(this.x, this.y, -0.3);
    this.pivot.rotation.set(this.roll, this.yaw, this.pitch);
    this.m.lookAt((w.player.x - this.x) * f, w.player.y - this.y);
    this.m.update(dt, Math.hypot(this.vx, this.vy) + 0.4, 0);
    const red = this.core.phase === 'windup' && !!this.core.move?.unblockable && Math.floor(this.core.t * 12) % 2 === 0;
    if (red) this.m.flash(0.5, '#ff3020');
    else if (this.glow > 0) this.m.flash(this.glow * 0.5, '#7fd8ff');
    this.m.flash(this.flash * 0.8);
    if (this.glow > 0 && Math.random() < dt * 12) { const t = this.tip(); w.fx.emit('glow', t.x, t.y, { n: 1, size: 0.6, life: 0.2, color: '#9fe0ff', alpha: 0.7 }); }
    if (this.state === 'dead' || this.state === 'dying') this.line.hide();
  }
  dispose(w?: World) { super.dispose(w); this.m.dispose(); this.line.dispose(); }
}
