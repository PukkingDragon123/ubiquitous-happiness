// v8f THE BEACH: the shore's own foes (spawnEnemy kinds 'gull' and 'comber', src/combat/roster.ts).
//
//   gull     a herring gull. Circles high over you, then HANGS in the wind (wings spread, a dashed line to where it
//            will strike: white = parry it, every third one red = get out of the line) and DIVE-BOMBS along it.
//            Parried or knocked out of the dive it tumbles to the sand, dazed: free hits. Out at sea it skims low.
//   comber   a beachcomber in a sun hat with a long landing net. Strolls the tide line; up close a white low
//            SWIPE along the sand (hop over it or parry it), at range a red THROW: a dashed ring where you stand,
//            then the net flies (dodge out of the ring). Netted: mash dash / attack to tear free.
import * as THREE from 'three';
import type { World, Entity, Team, DamageKind } from '../game/types';
import { EnemyCore, type MoveDef } from '../combat/core';
import { AimLine, dangerZone } from '../combat/telegraph';
import { callout } from '../combat/feel';
import { Net } from '../combat/projectiles';
import { arenaOf } from '../combat/arena';
import type { Arena } from '../combat/types';
import { gullModel, longNetModel, type GullRig } from './models';
import { makeDiver, type DiverRig } from '../humans/diver';
import type { Archetype } from '../humans/looks';
import { clamp, damp } from '../core/math';

const R = (a: number, b: number) => a + Math.random() * (b - a);
const _v = new THREE.Vector3();

interface BeachFoeOpts { elite?: boolean; difficulty?: number; arena?: Arena | null }

function killEvent(w: World, e: Entity, family: 'fish' | 'human', size: 'small' | 'medium', elite: boolean) {
  w.run.kills++;
  w.emit('kill', { kind: e.kind, x: e.x, y: e.y, elite, size: elite && size === 'small' ? 'medium' : size, family });
}

// ============================================================================================ gull
const G_DIVE: MoveDef = { id: 'dive', windup: 0.85, active: 0.55, recover: 0.5, dmg: 0.75, kind: 'bite', tellAt: 0.32, knock: 4 };
const G_DIVE_RED: MoveDef = { ...G_DIVE, id: 'diveRed', unblockable: true, dmg: 1.15, windup: 0.95, tellAt: 0.4 };

export class GullFoe implements Entity {
  kind = 'gull'; team: Team = 'enemy';
  x: number; y: number; vx = 0; vy = 0; r = 0.5; alive = true;
  hp: number; maxHp: number;
  obj = new THREE.Group();
  core: EnemyCore;
  callsign = 'a seagull';
  elite: boolean;
  private rig: GullRig;
  private line: AimLine | null = null;
  private flap = Math.random();
  private t = Math.random() * 9;
  private side = Math.random() < 0.5 ? -1 : 1;
  private cd = R(1.2, 2.2);
  private n = 0;
  private target = { x: 0, y: 0 };
  private dir = { x: 0, y: -1 };
  private facing = 1;
  private grounded = 0;
  private dying = -1;
  private aware = false;
  private squawkT = R(2, 6);
  private home: { x: number; y: number };
  constructor(x: number, y: number, o: BeachFoeOpts = {}) {
    this.x = x; this.y = y; this.home = { x, y };
    this.elite = !!o.elite;
    const d = o.difficulty ?? 0;
    this.hp = this.maxHp = Math.round(4 * (1 + d * 0.6) * (this.elite ? 1.6 : 1));
    this.core = new EnemyCore(this, { poise: 10, head: () => ({ x: this.x + this.facing * 0.3, y: this.y + 0.25 }) });
    this.core.speed = (this.elite ? 1.15 : 1) * (1 + d * 0.1);
    this.core.dmgMul = 1 + d * 0.3;
    this.core.onStagger = (w) => { this.knockDown(w, 1.8); };
    this.rig = gullModel();
    this.rig.root.scale.setScalar(this.elite ? 1.55 : 1.3);
    this.obj.add(this.rig.root);
  }
  onSpawn(w: World) { this.line = new AimLine(w.scene); }

  private ground(w: World, x = this.x) { return w.terrain.floorAt(x); }
  private seaTop(w: World, x = this.x) { return Math.max(this.ground(w, x), w.water.heightAt(x)); }

  /** knocked out of the air: tumbles down and sits dazed on the sand */
  private knockDown(w: World, dur: number) {
    if (this.grounded > 0) return;
    this.grounded = dur;
    this.core.cancel();
    this.vy = Math.min(this.vy, -2); this.vx *= 0.3;
    this.line?.hide();
    w.sfx('gull', this.x, 0.6, 1.5);
    w.fx.emit('puff', this.x, this.y, { n: 6, spread: 0.3, speed: 1.4, color: '#f6f6f2', life: 0.8, size: 0.18 });
  }

  update(dt: number, w: World) {
    const p = w.player, c = this.core;
    this.t += dt;
    if (this.dying >= 0) { this.updateDying(dt, w); return; }
    const d = Math.hypot(p.x - this.x, p.y - this.y);
    // a gull won't follow you down the whole beach: it gives up and wheels back to its roost
    if (this.aware && (Math.abs(p.x - this.home.x) > 26 || !p.alive) && !c.attacking) this.aware = false;
    if (!this.aware && p.alive && d < 13 && Math.abs(p.x - this.home.x) < 20) { this.aware = true; w.sfx('gull', this.x, 0.6, 1); w.text.pop('!', this.x, this.y + 0.8, 'danger', { size: 0.45, life: 0.7 }); }
    c.facing = this.facing;
    c.update(dt, w, () => ({ x: this.x + this.facing * 0.35, y: this.y + 0.05 }));
    this.squawkT -= dt;
    if (this.squawkT <= 0) { this.squawkT = R(3, 7); w.sfx('gull', this.x, 0.35, R(0.9, 1.2)); }
    const floor = this.ground(w);
    // ---- dazed on the sand (parried / knocked out of the dive)
    if (this.grounded > 0) {
      this.grounded -= dt;
      this.vy -= 22 * dt; this.vx = damp(this.vx, 0, 3, dt);
      this.x += this.vx * dt; this.y += this.vy * dt;
      const sit = Math.max(floor, w.water.heightAt(this.x) - 0.1) + 0.25;
      if (this.y < sit) { if (this.vy < -3) { w.fx.emit('dust', this.x, sit - 0.2, { n: 6, spread: 0.3, speed: 1, color: '#f0d9a0', life: 0.5 }); w.sfx('thud_heavy1', this.x, 0.3, 1.4); } this.y = sit; this.vy = 0; }
      this.rig.pose(this.t * 3 % 1, 0.4 + Math.sin(this.t * 9) * 0.3, 0, this.t);
      this.rig.body.rotation.z = damp(this.rig.body.rotation.z, 0.5 * Math.sin(this.t * 7), 6, dt);
      if (this.grounded <= 0) { this.vy = 5; this.cd = R(1, 1.8); w.sfx('gull', this.x, 0.5, 1.3); }
      this.place();
      return;
    }
    const m = c.move;
    if (c.phase === 'windup' && m) {
      // hang in the wind over the target side, the line locking on (the last third holds still: read it)
      const k = c.k;
      if (k < 0.65) { this.target.x = p.x; this.target.y = p.y; }
      const hx = this.target.x - this.dir.x * 0, hy = this.target.y;
      const dx = hx - this.x, dy = hy - this.y, l = Math.hypot(dx, dy) || 1;
      this.dir.x = dx / l; this.dir.y = dy / l;
      this.vx = damp(this.vx, 0, 4, dt); this.vy = damp(this.vy, 0.4 - k * 0.8, 4, dt);
      this.facing = this.dir.x >= 0 ? 1 : -1;
      const ex = this.x + this.dir.x * (l + 2.5), ey = this.y + this.dir.y * (l + 2.5);
      this.line?.show(this.x, this.y, ex, ey, k, w.time);
      this.rig.pose((this.flap += dt * 3.2) % 1, 0, k * 0.3, this.t);
      this.rig.body.rotation.z = damp(this.rig.body.rotation.z, Math.atan2(this.dir.y, Math.abs(this.dir.x)) * k * 0.6, 8, dt);
    } else if (c.phase === 'active' && m) {
      // the dive: straight down the line, fast
      if (c.justEntered('active')) { w.sfx('swish_a', this.x, 0.7, 0.7); w.sfx('gull', this.x, 0.7, 1.4); this.line?.hide(); }
      const sp = 17 * this.core.speed;
      this.vx = this.dir.x * sp; this.vy = this.dir.y * sp;
      this.rig.pose(0, 0.2, 1, this.t);
      this.rig.body.rotation.z = Math.atan2(this.dir.y, Math.abs(this.dir.x));
      if (Math.hypot(p.x - this.x, p.y - this.y) < this.r + p.r + 0.1) {
        const res = c.strike(w, { x: this.x, y: this.y, kind: 'bite' });
        if (res === 'hit') { w.fx.emit('puff', this.x, this.y, { n: 4, color: '#f6f6f2', size: 0.14 }); }
      }
      // pull out of the dive before the sand / sea (or bonk into it when it overshot)
      if (this.y + this.vy * dt < this.seaTop(w, this.x + this.vx * dt) + 0.35) {
        this.y = this.seaTop(w) + 0.35;
        if (this.dir.y < -0.75 && Math.random() < 0.35) { this.knockDown(w, 1.2); callout(w, 'BONK', this.x, this.y + 0.7, 'hint', 0.32); }
        else this.dir.y = Math.abs(this.dir.y) * 0.4;
        w.fx.emit('dust', this.x, this.y - 0.3, { n: 6, spread: 0.3, speed: 1.6, color: '#f0d9a0', life: 0.5 });
      }
    } else {
      // circling: wheel over the player (or round home, unaware), out of reach, then pick a dive
      this.line?.hide();
      const ox = this.aware && p.alive ? p.x : this.home.x;
      const oy = Math.max(this.aware ? p.y : this.home.y, this.seaTop(w, ox));
      const tx = ox + this.side * (3.2 + Math.sin(this.t * 0.7) * 1.4);
      const ty = oy + 4.6 + Math.sin(this.t * 1.3) * 0.7;
      this.vx = damp(this.vx, clamp((tx - this.x) * 1.4, -7, 7), 2.2, dt);
      this.vy = damp(this.vy, clamp((ty - this.y) * 1.6, -5, 5), 2.2, dt);
      if (Math.abs(tx - this.x) < 1.2 && Math.random() < dt * 0.4) this.side = -this.side;
      this.facing = this.vx >= 0 ? 1 : -1;
      const glide = Math.sin(this.t * 0.9) > 0.2 ? 1 : 0;
      this.flap += dt * (glide ? 0.4 : 2.6);
      this.rig.pose(this.flap % 1, 0, 0, this.t);
      this.rig.body.rotation.z = damp(this.rig.body.rotation.z, clamp(this.vy * 0.08, -0.4, 0.4), 4, dt);
      if (this.aware && p.alive && !c.busy) {
        this.cd -= dt;
        if (this.cd <= 0 && d < 9 && this.y > p.y + 2) {
          this.n++;
          c.start(this.n % 3 === 0 || (this.elite && this.n % 2 === 0) ? G_DIVE_RED : G_DIVE);
          this.cd = R(2.4, 3.8) / this.core.speed;
          w.sfx('gull', this.x, 0.6, 0.85);
        }
      }
    }
    // a launcher (the player's) throws it upward: it flutters back
    this.x += this.vx * dt; this.y += this.vy * dt;
    const minY = this.seaTop(w) + 0.35;
    if (this.y < minY) { this.y = minY; this.vy = Math.max(0, this.vy); }
    const box = arenaOf(w);
    this.x = clamp(this.x, box.x0 + 0.5, box.x1 - 0.5);
    this.y = Math.min(this.y, floor + 14);
    this.place();
  }

  private place() {
    this.rig.root.position.set(this.x, this.y, 0);
    this.rig.root.rotation.y = this.facing > 0 ? 0 : Math.PI;
  }

  hit(dmg: number, dirX: number, dirY: number, w: World, _src: Entity | null, kind?: DamageKind): boolean {
    if (!this.alive || this.dying >= 0) return false;
    this.aware = true;
    const d = this.core.receive(w, dmg, dirX, dirY, kind);
    if (d < 0) return false;
    this.hp -= d;
    this.vx += dirX * 4; this.vy += dirY * 3 + 1;
    w.fx.emit('puff', this.x, this.y, { n: 5, spread: 0.3, speed: 1.6, color: '#f6f6f2', life: 0.9, size: 0.16 });
    w.sfx('gull', this.x, 0.5, 1.6);
    // a blow during the dive knocks it out of the air
    if (this.core.is('dive') || this.core.is('diveRed')) this.knockDown(w, 1.6);
    if (this.hp <= 0) this.die(w, dirX);
    return true;
  }
  onParried(w: World) { this.core.parried(w); this.knockDown(w, 2.2); }

  private die(w: World, dirX: number) {
    this.dying = 0;
    this.team = 'neutral';
    this.line?.hide();
    this.vx = dirX * 3; this.vy = 3;
    killEvent(w, this, 'fish', 'small', this.elite);
    w.sfx('gull', this.x, 0.8, 0.7);
    w.fx.emit('puff', this.x, this.y, { n: 14, spread: 0.5, speed: 2.2, color: '#f6f6f2', life: 1.4, size: 0.2, grav: -2 });
  }
  private updateDying(dt: number, w: World) {
    this.dying += dt;
    this.vy -= 18 * dt;
    this.x += this.vx * dt; this.y += this.vy * dt;
    const g = Math.max(this.ground(w), w.water.heightAt(this.x) - 0.2) + 0.15;
    if (this.y < g) { this.y = g; this.vy = 0; this.vx *= 0.8; }
    this.rig.root.rotation.z += dt * 6 * (this.y > g + 0.01 ? 1 : 0);
    this.rig.pose(0, 0.7, 0, this.t);
    this.rig.root.position.set(this.x, this.y, 0);
    if (this.dying > 1.6) this.rig.root.scale.multiplyScalar(Math.max(0, 1 - dt * 4));
    if (this.dying > 2.2) this.alive = false;
  }
  dispose() { this.line?.dispose(); }
}

// ============================================================================================ beachcomber
const C_SWIPE: MoveDef = { id: 'swipe', windup: 0.62, active: 0.22, recover: 0.55, dmg: 1, kind: 'crush', knock: 5, tellAt: 0.3 };
const C_THROW: MoveDef = { id: 'throw', windup: 1.0, active: 0.2, recover: 1.0, dmg: 0.5, unblockable: true, kind: 'hook', tell: 'none' };
const COMBERS: Archetype[] = ['weekendDad', 'oldSalt', 'dockWorker', 'grandma', 'proAngler'];

export class CombFoe implements Entity {
  kind = 'comber'; team: Team = 'enemy';
  x: number; y: number; vx = 0; vy = 0; r = 1.0; alive = true;
  hp: number; maxHp: number;
  obj = new THREE.Group();
  core: EnemyCore;
  callsign = 'a beachcomber';
  elite: boolean;
  rig: DiverRig;
  private net: { root: THREE.Group; mouth: THREE.Object3D };
  private S = 1.55;
  private aim = { x: 0, y: 0 };
  private throwAt = { x: 0, y: 0 };
  private cd = R(1, 2);
  dead = false;
  private deadT = 0;
  private aware = false;
  private home: number;
  private wander = Math.random() * 9;
  private netOut = 0;
  private arena: Arena | null;
  constructor(x: number, y: number, o: BeachFoeOpts = {}) {
    this.x = x; this.y = y; this.home = x;
    this.arena = o.arena ?? null;
    this.elite = !!o.elite;
    const d = o.difficulty ?? 0;
    this.hp = this.maxHp = Math.round(12 * (1 + d * 0.5) * (this.elite ? 1.6 : 1));
    const seed = Math.floor(Math.random() * 1e6);
    this.rig = makeDiver(COMBERS[seed % COMBERS.length], seed, { weapon: 'none' });
    this.rig.mode = 'stand';
    if (this.elite) this.S = 1.8;
    this.rig.group.scale.setScalar(this.S);
    this.obj.add(this.rig.group);
    // the long landing net, two-handed like a pole spear
    this.net = longNetModel(2.0, 0.5);
    const W = this.rig.weapon;
    W.obj.removeFromParent();
    const fore = new THREE.Vector3(0, 0, 0.55);
    this.rig.weapon = { kind: 'polespear', obj: this.net.root, fore, muzzle: this.net.mouth, ammo: null, len: 2.5, setLoaded: () => {} };
    this.rig.model.root.add(this.net.root);
    this.net.root.traverse((ob) => { ob.frustumCulled = false; });
    this.core = new EnemyCore(this, { poise: 26, head: () => this.head() });
    this.core.speed = (this.elite ? 1.15 : 1) * (1 + d * 0.1);
    this.core.dmgMul = 1 + d * 0.3;
    this.core.big = true;
    this.core.onStagger = () => { this.rig.play('flinch', true); };
  }
  onSpawn(w: World) { this.settle(w); }
  bindArena(a: Arena | null) { this.arena = a; if (a) this.aware = true; else this.home = this.x; }

  private floor(w: World, x = this.x) { return Math.max(w.terrain.floorAt(x), this.arena ? this.arena.floor : -1e9); }
  private settle(w: World) { this.y = this.floor(w) + 1.35 * this.S * 0.62; }
  head() { const h = this.rig.headWorld(_v); return { x: h.x, y: h.y + 0.4 }; }
  /** the hand on the line (the net snare hauls toward it) */
  haulPoint(out: THREE.Vector3) { return this.rig.boneWorld('handR', out); }

  update(dt: number, w: World) {
    const p = w.player, c = this.core;
    if (this.dead) { this.updateDead(dt, w); return; }
    const d = Math.abs(p.x - this.x);
    if (this.aware && !this.arena && (Math.abs(p.x - this.home) > 24 || !p.alive) && !c.attacking) this.aware = false;
    if (!this.aware && p.alive && d < 11 && Math.abs(p.y - this.y) < 6 && (this.arena || Math.abs(p.x - this.home) < 18)) { this.aware = true; w.text.pop('!', this.x, this.y + 2.4, 'danger', { size: 0.5, life: 0.7 }); w.sfx('swish_a', this.x, 0.3, 0.6); }
    const f = this.rig.facing;
    c.facing = f;
    c.update(dt, w, () => { const m = this.rig.muzzleWorld(_v); return { x: m.x, y: m.y }; });
    const fl = this.floor(w);
    let want = 0;
    if (c.phase === 'windup' && c.move) {
      const k = c.k;
      if (c.move.id === 'swipe') {
        // the net goes up and back over the shoulder
        this.aim.x = this.x - f * 1.5; this.aim.y = fl + 4.2 * k + 1;
      } else {
        // the throw: wind back, the ring locks where you stand
        if (k < 0.55) { this.throwAt.x = p.x; this.throwAt.y = p.y; }
        if (c.justEntered('windup')) dangerZone(w, p.x, Math.max(fl, w.terrain.floorAt(p.x)) + 0.4, 1.4, c.move.windup / c.speed, true, () => ({ x: this.throwAt.x, y: Math.max(w.terrain.floorAt(this.throwAt.x), w.water.heightAt(this.throwAt.x) - 0.5) + 0.4 }));
        this.aim.x = this.x - f * 0.8; this.aim.y = fl + 5;
        if (c.t > c.move.windup / c.speed - 0.45) this.rig.play('throw');
      }
    } else if (c.phase === 'active' && c.move) {
      if (c.move.id === 'swipe') {
        // a low scoop along the sand in front
        const k = c.k;
        this.aim.x = this.x + f * (1 + k * 3); this.aim.y = fl + 1.6 - k * 1.5;
        if (c.justEntered('active')) { w.sfx('swish_a', this.x, 0.7, 0.75); this.rig.play('stab', true); }
        const reachX = (p.x - this.x) * f;
        if (reachX > -0.4 && reachX < 3.6 && p.y < fl + 1.9 && p.y > fl - 1.5) c.strike(w, { x: p.x, y: p.y, kind: 'crush' });
        if (Math.random() < 0.6) w.fx.emit('dust', this.x + f * (1.5 + k * 2.4), fl + 0.1, { n: 2, spread: 0.3, speed: 1.2, color: '#f0d9a0', life: 0.5 });
      } else if (c.justEntered('active')) {
        // let the net fly: a straight cast that opens over the ring
        const m = this.rig.muzzleWorld(_v);
        const tx = this.throwAt.x, ty = Math.max(w.terrain.floorAt(tx), w.water.heightAt(tx) - 0.5) + 0.6;
        const dx = tx - m.x, dy = ty - m.y, L = Math.hypot(dx, dy) || 1;
        const sp = clamp(L / 0.5, 6, 18);
        w.add(new Net(m.x, m.y, (dx / L) * sp, (dy / L) * sp + 0.6, this, this.elite ? 2 : 1));
        this.net.mouth.visible = false; this.netOut = 1.6;
        w.sfx('net1', this.x, 0.7, 1); w.sfx('swish_a', this.x, 0.6, 0.6);
      }
    } else if (c.phase === 'stagger') {
      this.aim.x = this.x + f; this.aim.y = fl;
    } else {
      // strolling: home +- a few metres, or toward the player at the right range
      this.aim.x = p.x; this.aim.y = p.y + 0.5;
      if (this.aware && p.alive) {
        const want0 = d > 6.5 ? 1.6 : d < 2.0 ? -0.9 : d > 2.8 && d < 4.2 ? 0 : 1.1;
        want = Math.sign(p.x - this.x) * want0;
        if (!c.busy) {
          this.cd -= dt;
          if (this.cd <= 0) {
            if (d < 3.2 && p.y < fl + 2.4) { c.start(C_SWIPE); this.cd = R(0.9, 1.6) / c.speed; }
            else if (d > 3.6 && d < 9 && this.netOut <= 0) { c.start(C_THROW); this.cd = R(2.4, 3.6) / c.speed; callout(w, 'NET!', this.x, this.y + 2.6, 'danger', 0.38); }
          }
        }
      } else {
        this.wander += dt * 0.3;
        const tx = this.home + Math.sin(this.wander) * 4;
        want = Math.abs(tx - this.x) > 0.3 ? Math.sign(tx - this.x) * 0.9 : 0;
        if (Math.random() < dt * 0.2) this.aim.y = fl;   // looking down at the sand for treasure
      }
    }
    this.netOut -= dt;
    if (this.netOut <= 0 && !this.net.mouth.visible) this.net.mouth.visible = true;
    this.vx = damp(this.vx, c.attacking ? 0 : want, 4, dt);
    let nx = this.x + this.vx * dt;
    const box = this.arena ?? arenaOf(w);
    nx = clamp(nx, box.x0 + 1, box.x1 - 1);
    if (!this.arena) nx = clamp(nx, this.home - 16, this.home + 16);
    // don't walk off into deep water or up a cliff
    const nf = this.floor(w, nx);
    if (Math.abs(nf - fl) < 0.6 && w.water.heightAt(nx) - nf < 1.2) this.x = nx; else this.vx = 0;
    this.vy = 0;
    this.settle(w);
    this.place(dt, w);
  }

  private place(dt: number, w: World) {
    const p = w.player, c = this.core, rig = this.rig;
    if (!c.attacking || (c.phase === 'windup' && c.k < 0.5)) rig.facing = (this.aware ? p.x : this.x + this.vx) >= this.x ? 1 : -1;
    rig.mode = Math.abs(this.vx) > 0.15 ? 'walk' : 'stand';
    rig.speed = clamp(Math.abs(this.vx) / 1.6, 0, 1);
    rig.aimAt(this.aim.x, this.aim.y);
    rig.lookAt(this.aware ? p.x : this.aim.x, this.aware ? p.y : this.aim.y);
    rig.expr = c.phase === 'stagger' ? 'scared' : c.phase === 'windup' ? 'angry' : 'focus';
    rig.update(dt);
    rig.group.position.set(this.x, this.floor(w) + rig.pivotHeight * this.S, 0);
    if (Math.abs(this.vx) > 0.4 && Math.random() < dt * 3) w.fx.emit('dust', this.x, this.floor(w) + 0.05, { n: 2, spread: 0.3, speed: 0.6, color: '#f0d9a0', life: 0.5 });
  }

  hit(dmg: number, dirX: number, dirY: number, w: World, _src: Entity | null, kind?: DamageKind): boolean {
    if (!this.alive || this.dead) return false;
    this.aware = true;
    const d = this.core.receive(w, dmg, dirX, dirY, kind);
    if (d < 0) return false;
    this.hp -= d;
    if (!this.core.attacking) this.rig.play('flinch', true);
    w.sfx('hit_squish1', this.x, 0.4, 1.3);
    if (this.hp <= 0) this.die(w, dirX);
    return true;
  }
  onParried(w: World) { this.core.parried(w); this.rig.play('flinch', true); }

  private die(w: World, dirX: number) {
    this.dead = true; this.team = 'neutral';
    killEvent(w, this, 'human', 'medium', this.elite);
    w.sfx('thud_heavy1', this.x, 0.7, 0.9);
    callout(w, 'GONE FISHING', this.x, this.y + 2.2, 'gold', 0.4);
    const fl = this.floor(w);
    this.rig.die(dirX * 3, 2, dirX * 2, 1);
    this.dropFloor = fl;
  }
  private dropFloor = 0;
  private updateDead(dt: number, w: World) {
    this.deadT += dt;
    this.rig.update(dt, { ground: () => this.dropFloor });
    if (this.deadT > 4) this.rig.group.position.y -= dt * 0.6;
    if (this.deadT > 5.5) this.alive = false;
    void w;
  }
  dispose() { this.rig.dispose(); }
}
