// Boss arena hazards (v8f H10), shared by the bosses: every one is telegraphed (a ring or glint and a sound before it
// lands), hits through attackPlayer (so dodge i-frames are honest) and stays inside the arena box.
//   Rubble      a rock shaken loose from the ceiling: a red ring on the seabed where it lands, then it drops
//   GroundShock a shock / sand ripple running along the seabed: jump or swim over it, or dodge through
//   Dart        an arcing spine / quill / ink pellet: parry it back (it then hurts the boss), block, or dodge
//   Eruption    a column bursting up out of the seabed after its ring (geysers, burrowing punches, tentacles)
//   Veil        a screen-wide tint (ink, darkness, a blinding flash) that fades in and out
import * as THREE from 'three';
import type { Entity, World, Team } from '../game/types';
import type { Arena } from '../combat/types';
import { attackPlayer } from '../combat/resolve';
import { dangerZone, glint } from '../combat/telegraph';
import { kitMat } from '../humans/diveGear';
import { band } from '../humans/fabric';
import { POST } from '../gfx/post';
import { clamp, segDist } from '../core/math';

const rockMat = () => kitMat('bhRock', 16, 16, (x, y) => band([112, 104, 92], 0.78 + (y < 4 ? 0.3 : 0) + ((x * 7 + y * 5) % 11 === 0 ? -0.2 : 0), x, y, 0.12), { rough: 0.95 });
let rockGeo: THREE.BufferGeometry | null = null;

/** a rock falling from the top of the arena onto the ring that marks it */
export class Rubble implements Entity {
  kind = 'rubble'; team: Team = 'neutral';
  x: number; y: number; vx = 0; vy = 0; r = 0.45; alive = true;
  obj: THREE.Mesh;
  private t = 0; private landed = false; private hitDone = false; private floorY: number;
  constructor(x: number, private arena: Arena, private src: Entity | null, private dmg = 1, private delay = 0.9, w?: World, size = 1) {
    this.x = x; this.y = arena.top + 1.5; this.floorY = arena.floor;
    this.r = 0.45 * size;
    rockGeo ??= new THREE.IcosahedronGeometry(0.5, 0);
    this.obj = new THREE.Mesh(rockGeo, rockMat());
    this.obj.scale.set(size, size * 0.8, size);
    this.obj.castShadow = true;
    this.obj.visible = false;
    if (w) { dangerZone(w, x, arena.floor + 0.2, 0.9 * size, delay + 0.2, true); w.sfx('creak', x, 0.35, 1.4 + Math.random() * 0.3); }
  }
  update(dt: number, w: World) {
    this.t += dt;
    if (this.t < this.delay) { if (Math.random() < dt * 6) w.fx.silt(this.x + (Math.random() - 0.5), this.arena.top - 0.3, 2); return; }
    this.obj.visible = true;
    if (!this.landed) {
      this.vy -= 30 * dt; this.y += this.vy * dt;
      this.obj.rotation.x += dt * 4; this.obj.rotation.z += dt * 3;
      const p = w.player;
      if (!this.hitDone && p.alive && Math.hypot(p.x - this.x, p.y - this.y) < this.r + p.r) {
        const res = attackPlayer(w, { src: this.src, dmg: this.dmg, x: this.x, y: this.y + 0.5, kind: 'crush', unblockable: true, knock: 5, name: 'rubble' });
        if (res !== 'dodged' && res !== 'immune') this.hitDone = true;
      }
      if (this.y <= this.floorY + this.r * 0.6) {
        this.landed = true; this.y = this.floorY + this.r * 0.6; this.t = 0;
        w.fx.silt(this.x, this.floorY, 10); w.sfx('rock_hit', this.x, 0.6, 0.8); w.game.addShake(0.08);
      }
    } else if (this.t > 1.6) { this.obj.scale.multiplyScalar(Math.max(0, 1 - dt * 4)); if (this.t > 2.2) this.alive = false; }
    this.obj.position.set(this.x, this.y, 0.1);
  }
  dispose() { this.obj.removeFromParent(); }
}

/** a shock running along the seabed (hop / swim over it, or dodge through) */
export class GroundShock implements Entity {
  kind = 'groundShock'; team: Team = 'neutral';
  x: number; y: number; vx: number; vy = 0; r = 0.5; alive = true;
  private t = 0; private done = false;
  constructor(x: number, y: number, dir: number, private src: Entity | null, private dmg: number, private arena: Arena, o: { speed?: number; color?: string; h?: number } = {}) {
    this.x = x; this.y = y; this.vx = dir * (o.speed ?? 7.5); this.col = o.color ?? '#ff5030'; this.h = o.h ?? 1.1;
  }
  private col: string; private h: number;
  update(dt: number, w: World) {
    this.t += dt;
    this.x += this.vx * dt;
    if (Math.random() < dt * 40) w.fx.silt(this.x, this.y + 0.1, 2);
    if (Math.random() < dt * 25) w.fx.emit('dust', this.x, this.y + 0.2, { n: 1, size: 0.5, vy: 1.5, life: 0.5, color: '#d8b080' });
    if (Math.random() < dt * 14) w.fx.emit('spark', this.x, this.y + 0.35, { n: 1, color: this.col, life: 0.25 });
    const p = w.player;
    if (!this.done && Math.abs(p.x - this.x) < 0.6 + p.r && p.y - this.y < this.h && p.y > this.y - 0.8) {
      const r = attackPlayer(w, { src: this.src, dmg: this.dmg, x: this.x, y: this.y - 0.5, kind: 'crush', unblockable: true, knock: 6, name: 'shockwave' });
      if (r !== 'dodged' && r !== 'immune') this.done = true;
    }
    if (this.x < this.arena.x0 + 0.3 || this.x > this.arena.x1 - 0.3 || this.t > 5) this.alive = false;
  }
}

/** an arcing spine / quill / pellet. Parried, it flies back and hurts its owner */
export class Dart implements Entity {
  kind = 'dart'; team: Team = 'neutral';
  x: number; y: number; vx: number; vy: number; r = 0.12; alive = true;
  obj: THREE.Object3D;
  reflected = false;
  private life = 0; private px: number; private py: number;
  constructor(x: number, y: number, vx: number, vy: number, public dmg: number, public owner: Entity | null, mesh: THREE.Object3D, private o: { gravity?: number; trail?: string; unblockable?: boolean; kind?: 'spike' | 'bite' | 'zap' | 'crush'; arena?: Arena } = {}) {
    this.x = this.px = x; this.y = this.py = y; this.vx = vx; this.vy = vy;
    this.obj = mesh;
    this.obj.position.set(x, y, 0.15);
  }
  update(dt: number, w: World) {
    this.life += dt;
    this.px = this.x; this.py = this.y;
    this.vy -= (this.o.gravity ?? 0) * dt;
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.obj.position.set(this.x, this.y, 0.15);
    this.obj.rotation.z = Math.atan2(this.vy, this.vx);
    if (this.o.trail && Math.random() < dt * 30) w.fx.emit('glow', this.x, this.y, { n: 1, size: 0.35, life: 0.18, color: this.o.trail, alpha: 0.6 });
    const sp = Math.hypot(this.vx, this.vy) || 1;
    if (this.reflected) {
      for (const e of w.entities) {
        if (!e.alive || e.team !== 'enemy' || !e.hit) continue;
        if (segDist(e.x, e.y, this.px, this.py, this.x, this.y).d < e.r + this.r) {
          e.hit(this.dmg * 2.5, this.vx / sp, this.vy / sp, w, w.player, 'spike');
          w.fx.hit(this.x, this.y, 'crit', Math.atan2(this.vy, this.vx));
          this.alive = false; return;
        }
      }
    } else {
      const p = w.player;
      if (p.alive && segDist(p.x, p.y, this.px, this.py, this.x, this.y).d < p.r + this.r) {
        const res = attackPlayer(w, { src: this.owner, dmg: this.dmg, x: this.px, y: this.py, kind: this.o.kind ?? 'spike', unblockable: this.o.unblockable, projectile: this.o.unblockable ? undefined : this, knock: 3, name: 'dart' });
        if (res === 'hit' || res === 'blocked' || res === 'guardBreak') { this.alive = false; w.fx.sparks(this.x, this.y, 5); return; }
      }
    }
    const a = this.o.arena;
    if (a && (this.y < a.floor - 0.2 || this.x < a.x0 - 1 || this.x > a.x1 + 1 || this.y > a.top + 3)) { w.fx.silt(this.x, Math.max(this.y, a.floor), 3); this.alive = false; return; }
    if (this.life > 5) this.alive = false;
  }
  deflect(w: World, _dx: number, _dy: number) {
    const o = this.owner;
    if (o && o.alive) { const dx = o.x - this.x, dy = o.y - this.y, l = Math.hypot(dx, dy) || 1; const sp = Math.max(14, Math.hypot(this.vx, this.vy) * 1.3); this.vx = (dx / l) * sp; this.vy = (dy / l) * sp; }
    else { this.vx = -this.vx; this.vy = -this.vy; }
    this.reflected = true; this.life = 0; this.o.gravity = 0;
    w.sfx('sw_clang', this.x, 0.8, 1.6);
  }
  dispose() { this.obj.removeFromParent(); }
}

/** a column bursting up out of the seabed at x after its ring (delay): hurts while it stands */
export class Eruption implements Entity {
  kind = 'eruption'; team: Team = 'neutral';
  x: number; y: number; vx = 0; vy = 0; r = 0.5; alive = true;
  private t = 0; private done = false;
  /** 0..1 how far up the column is (for an owner drawing its own column, e.g. a tentacle) */
  k = 0;
  constructor(x: number, y: number, private src: Entity | null, private o: { dmg?: number; delay?: number; dur?: number; h?: number; w?: number; color?: string; bubbles?: boolean; sound?: boolean } = {}, w?: World) {
    this.x = x; this.y = y; this.r = (o.w ?? 1) * 0.5;
    if (w) { dangerZone(w, x, y + 0.2, (o.w ?? 1) * 0.6, (o.delay ?? 0.9) + 0.1, true); if (o.sound !== false) w.sfx('uw_rumble', x, 0.5, 1.5); }
  }
  get firing() { return this.t >= (this.o.delay ?? 0.9) && this.t < (this.o.delay ?? 0.9) + (this.o.dur ?? 0.6); }
  update(dt: number, w: World) {
    this.t += dt;
    const d = this.o.delay ?? 0.9, dur = this.o.dur ?? 0.6, H = this.o.h ?? 4;
    if (this.t < d) { if (Math.random() < dt * 12) w.fx.silt(this.x + (Math.random() - 0.5) * 0.6, this.y, 1); this.k = 0; return; }
    if (this.t - dt < d) { w.sfx('steam', this.x, 0.6, 0.9); w.game.addShake(0.06); w.fx.silt(this.x, this.y, 8); }
    this.k = clamp((this.t - d) / 0.12, 0, 1) * clamp((d + dur + 0.25 - this.t) / 0.25, 0, 1);
    if (this.o.bubbles !== false && Math.random() < dt * 50) w.fx.emit('bubble', this.x + (Math.random() - 0.5) * (this.o.w ?? 1) * 0.6, this.y + Math.random() * H * this.k, { n: 1, vy: 6, life: 0.5, color: this.o.color });
    const p = w.player;
    if (this.firing && !this.done && Math.abs(p.x - this.x) < this.r + p.r && p.y > this.y - 0.5 && p.y < this.y + H) {
      const res = attackPlayer(w, { src: this.src, dmg: this.o.dmg ?? 1, x: this.x, y: this.y - 0.6, kind: 'crush', unblockable: true, knock: 9, name: 'eruption' });
      if (res !== 'dodged' && res !== 'immune') this.done = true;
    }
    if (this.t > d + dur + 0.3) this.alive = false;
  }
}

/** a screen tint that rises and falls (ink, the dark, a flash) */
export class Veil implements Entity {
  kind = 'veil'; team = 'neutral' as const; x = 0; y = 0; vx = 0; vy = 0; r = 0; alive = true; t = 0;
  constructor(public dur: number, public col: [number, number, number], public peak: number, public rise = 0.3) {}
  update(dt: number) {
    this.t += dt;
    if (this.t >= this.dur) { this.alive = false; return; }
    const k = this.t < this.rise ? this.t / this.rise : 1 - (this.t - this.rise) / Math.max(0.01, this.dur - this.rise);
    POST.uFlash.value.set(this.col[0], this.col[1], this.col[2], Math.max(POST.uFlash.value.w, clamp(k, 0, 1) * this.peak));
  }
}

/** rubble shaken loose across the arena (a phase change): n rocks, staggered, never right under the boss */
export function rubbleRain(w: World, a: Arena, src: Entity | null, n: number, o: { avoidX?: number; dmg?: number; delay?: number; spread?: number } = {}) {
  for (let i = 0; i < n; i++) {
    let x = a.x0 + 1.5 + Math.random() * (a.x1 - a.x0 - 3);
    if (o.avoidX !== undefined && Math.abs(x - o.avoidX) < 2) x += x < o.avoidX ? -2.5 : 2.5;
    x = clamp(x, a.x0 + 1, a.x1 - 1);
    w.add(new Rubble(x, a, src, o.dmg ?? 1, (o.delay ?? 0.8) + i * (o.spread ?? 0.22), w, 0.8 + Math.random() * 0.5));
  }
}

/** a glint without its sound (a second tell on a different part) */
export const quietGlint = (w: World, x: number, y: number, red = false, size = 1) => glint(w, x, y, { red, size, sound: false });
