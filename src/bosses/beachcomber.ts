// v8f THE BEACH: BARNABY BRINE, the Beachcomber — the boss of the Sandcastle Dunes. A sunburnt giant of a man in a
// fishing hat with a metal detector (beep... beep... BEEPBEEP) and a long landing net, out to bag the blobfish. Out
// of the water you can only hop, so every move is read off the sand: what to jump, what to parry, where to stand.
//
//   P1  SWEEP    (red) the detector swept low across the sand in front of him: HOP over it (or dash-leap)
//       SCOOP    (white) the net brought down on you: parry it (he staggers) or get out from under
//       DIG      (red) he jams the detector into the dune: rings mark where sand GEYSERS erupt, one after another
//                under you; then he's stuck pulling it out — the punish window
//   P2  + THROW  (red) a ring where you stand, then the net flies: leave the ring (netted: mash to tear free)
//       + BUCKET a bucket of crabs tipped out on the sand
//   P3  + OVERLOAD (red) the detector howls and he slams it down: shock ripples run along the sand both ways —
//                hop each one. And he calls the tide in: WAVES roll over the arena more often (swim, refill).
// His head is the weak point: blows landed from above his shoulders (bounce up, leap at him) hit x1.6.
import * as THREE from 'three';
import type { World, Entity, DamageKind } from '../game/types';
import type { Arena } from '../combat/types';
import type { MoveDef } from '../combat/core';
import { BossBase } from './base';
import { makeDiver, type DiverRig } from '../humans/diver';
import type { Weapon } from '../humans/weapons';
import { AimLine, dangerZone, glint } from '../combat/telegraph';
import { callout } from '../combat/feel';
import { Net } from '../combat/projectiles';
import { buildEnemy } from '../combat/roster';
import { detectorModel, longNetModel, bucketModel } from '../beach/models';
import { clamp, damp } from '../core/math';

const _v = new THREE.Vector3();
const S = 2.35;

const BC: Record<string, MoveDef> = {
  sweep: { id: 'sweep', windup: 0.9, active: 0.42, recover: 0.6, dmg: 1.5, unblockable: true, kind: 'crush', tellAt: 0.45, knock: 6 },
  scoop: { id: 'scoop', windup: 0.72, active: 0.24, recover: 0.75, dmg: 1.5, kind: 'crush', tellAt: 0.32, knock: 5 },
  dig: { id: 'dig', windup: 0.7, active: 2.2, recover: 1.7, dmg: 1.5, unblockable: true, kind: 'crush', tell: 'none', hyper: true },
  throw: { id: 'throw', windup: 1.05, active: 0.2, recover: 0.9, dmg: 0.5, unblockable: true, kind: 'hook', tell: 'none' },
  bucket: { id: 'bucket', windup: 0.9, active: 0.3, recover: 0.9, dmg: 0, tell: 'none' },
  overload: { id: 'overload', windup: 1.3, active: 0.3, recover: 1.4, dmg: 1.5, unblockable: true, kind: 'zap', tellAt: 0.5, hyper: true },
};

interface Geyser { x: number; t: number; fired: boolean }
interface Ripple { x: number; dir: number; life: number; hit: boolean }

export class Beachcomber extends BossBase {
  cycles = [
    ['sweep', 'scoop', 'dig|scoop', 'scoop', 'sweep|throw'],
    ['throw', 'sweep', 'scoop|sweep', 'bucket', 'dig', 'scoop', 'throw|overload'],
    ['overload', 'sweep', 'throw', 'scoop|sweep', 'dig', 'overload', 'bucket', 'scoop|throw'],
  ];
  moves = BC;
  rig: DiverRig;
  private det: { root: THREE.Group; coil: THREE.Object3D; lamp: THREE.Mesh };
  private net: { root: THREE.Group; mouth: THREE.Object3D };
  private bucket: THREE.Group;
  private wDet: Weapon; private wNet: Weapon;
  private holding: 'det' | 'net' = 'det';
  private aim = { x: 0, y: 0 };
  private lean = 0;
  private geysers: Geyser[] = [];
  private ripples: Ripple[] = [];
  private rippleMeshes: THREE.Mesh[] = [];
  private sweepLine: AimLine | null = null;
  private beepT = 0;
  private throwAt = { x: 0, y: 0 };
  private surgeT = 7;
  private headCallT = 0;
  private netOut = 0;
  private bucketFly: { t: number; x0: number; y0: number; x1: number } | null = null;
  constructor(arena: Arena, _w: World) {
    super('beachcomber', arena, { name: 'BARNABY BRINE', title: 'the Beachcomber', hp: 145, poise: 150, r: 1.75 });
    this.family = 'human';
    this.rig = makeDiver('oldSalt', 11, { weapon: 'none', scars: ['giant'] });
    this.rig.group.scale.setScalar(S);
    this.rig.mode = 'stand';
    this.obj.add(this.rig.group);
    // his kit: the detector (held) and the long net (on the swap)
    this.det = detectorModel();
    this.net = longNetModel(2.2, 0.55);
    this.wDet = { kind: 'polespear', obj: this.det.root, fore: new THREE.Vector3(0, 0, 0.42), muzzle: this.det.coil, ammo: null, len: 1.5, setLoaded: () => {} };
    this.wNet = { kind: 'polespear', obj: this.net.root, fore: new THREE.Vector3(0, 0, 0.6), muzzle: this.net.mouth, ammo: null, len: 2.7, setLoaded: () => {} };
    this.rig.weapon.obj.removeFromParent();
    this.rig.model.root.add(this.det.root, this.net.root);
    this.rig.weapon = this.wDet;
    this.net.root.visible = false;
    for (const o of [this.det.root, this.net.root]) o.traverse((q) => { q.frustumCulled = false; });
    this.bucket = bucketModel();
    this.bucket.scale.setScalar(1.3);
    this.bucket.visible = false;
    this.obj.add(this.bucket);
    this.x = arena.x0 + (arena.x1 - arena.x0) * 0.7;
    this.y = arena.floor + this.rig.pivotHeight * S;
    this.facing = -1;
    // shock ripples: low glowing crescents on the sand
    const rg = new THREE.TorusGeometry(0.55, 0.09, 4, 12, Math.PI);
    const rm = new THREE.MeshBasicMaterial({ color: '#ffe060' });
    for (let i = 0; i < 2; i++) { const m = new THREE.Mesh(rg, rm); m.visible = false; m.scale.set(1, 1.3, 1); this.obj.add(m); this.rippleMeshes.push(m); }
  }
  onSpawn(w: World) { this.sweepLine = new AimLine(w.scene); }

  private floorAt(w: World, x: number) { return Math.max(this.arena.floor, w.terrain.floorAt(x)); }
  head() { const h = this.rig.headWorld(_v); return { x: h.x, y: h.y + 0.5 }; }
  private hold(which: 'det' | 'net', w: World) {
    if (this.holding === which) return;
    this.holding = which;
    this.rig.weapon = which === 'det' ? this.wDet : this.wNet;
    (which === 'det' ? this.net.root : this.det.root).visible = false;
    const m = this.rig.muzzleWorld(_v);
    w.fx.emit('puff', m.x, m.y, { n: 6, spread: 0.4, color: '#f4ead8', life: 0.5, size: 0.3 });
    w.sfx('cloth', this.x, 0.5, 0.8);
  }

  protected tellPoint() {
    if (this.core.move?.id === 'scoop' || this.core.move?.id === 'throw') { const m = this.rig.muzzleWorld(_v); return { x: m.x, y: m.y }; }
    const c = this.rig.muzzleWorld(_v); return { x: c.x, y: c.y + 0.3 };
  }
  protected want(id: string, w: World) {
    const p = w.player, d = Math.abs(p.x - this.x);
    if (this.netOut > 0 && id === 'throw') return false;
    switch (id) {
      case 'sweep': return d < 6.5;
      case 'scoop': return d < 4.6;
      case 'dig': return d < 11;
      case 'throw': return d > 3.5 && d < 13;
      case 'bucket': return true;
      case 'overload': return d < 12;
    }
    return true;
  }
  protected approach(dt: number, w: World, next: string) {
    const p = w.player, d = p.x - this.x;
    const range = next === 'throw' ? 7 : next === 'scoop' ? 3 : next === 'sweep' ? 3.6 : 5;
    const want = Math.abs(d) > range ? Math.sign(d) * (this.phase >= 2 ? 2.1 : 1.6) : Math.abs(d) < range * 0.5 ? -Math.sign(d) * 1.1 : 0;
    this.vx = damp(this.vx, want, 3, dt);
    this.x = clamp(this.x + this.vx * dt, this.arena.x0 + 1.5, this.arena.x1 - 1.5);
    this.aim.x = this.x + this.facing * 2.4; this.aim.y = this.floorAt(w, this.x) + 0.3;   // the detector skims the sand
    this.beep(dt, w, 0.7);
    this.hold('det', w);
  }
  /** the detector's beeper (faster = closer to something / a big move coming) */
  private beep(dt: number, w: World, period: number) {
    this.beepT -= dt;
    const lit = this.beepT > period * 0.6;
    (this.det.lamp.material as THREE.MeshBasicMaterial).color.set(lit ? '#ff3a1a' : '#5a1008');
    if (this.beepT <= 0) { this.beepT = period; w.sfx('k_tick', this.x, 0.35, 1.6); }
  }
  protected started(w: World, m: MoveDef) {
    const fl = this.floorAt(w, this.x);
    this.vx = 0;
    switch (m.id) {
      case 'sweep': this.hold('det', w); callout(w, 'JUMP!', this.x + this.facing * 3, fl + 3, 'danger', 0.5); break;
      case 'scoop': this.hold('net', w); break;
      case 'dig': {
        this.hold('det', w);
        // three geysers walk toward you: under you, then either side
        const p = w.player;
        const xs = [p.x, p.x + 2.4 * Math.sign(p.x - this.x || 1), p.x - 2.4 * Math.sign(p.x - this.x || 1)];
        if (this.phase >= 2) xs.push(p.x + (Math.random() < 0.5 ? -4.6 : 4.6));
        this.geysers = xs.map((x, i) => ({ x: clamp(x, this.arena.x0 + 1, this.arena.x1 - 1), t: -(0.75 + i * 0.42), fired: false }));
        for (const g of this.geysers) dangerZone(w, g.x, this.floorAt(w, g.x) + 0.25, 0.9, -g.t + 0.05, true);
        callout(w, 'DIGGING!', this.x, fl + 6.2, 'danger', 0.45);
        break;
      }
      case 'throw': {
        this.hold('net', w);
        const p = w.player;
        this.throwAt.x = p.x; this.throwAt.y = p.y;
        dangerZone(w, p.x, this.floorAt(w, p.x) + 0.5, 1.5, m.windup / this.core.speed, true, () => ({ x: this.throwAt.x, y: this.floorAt(w, this.throwAt.x) + 0.5 }));
        callout(w, 'NET!', this.x, fl + 6.2, 'danger', 0.45);
        break;
      }
      case 'bucket': this.bucket.visible = true; callout(w, 'CRABS!', this.x, fl + 6.2, 'hint', 0.42); break;
      case 'overload': this.hold('det', w); callout(w, 'OVERLOAD!', this.x, fl + 6.4, 'danger', 0.55); w.sfx('steam1', this.x, 0.6, 0.6); break;
    }
  }
  protected run(dt: number, w: World) {
    const c = this.core, m = c.move, p = w.player, f = this.facing;
    if (!m) return;
    const fl = this.floorAt(w, this.x);
    const k = c.k, ph = c.phase;
    switch (m.id) {
      case 'sweep': {
        if (ph === 'windup') {
          // wound back behind him, low; the red line along the sand shows the reach
          this.aim.x = this.x - f * 2.5; this.aim.y = fl + 0.6 + k;
          this.beep(dt, w, 0.12);
          this.sweepLine?.show(this.x - f * 0.5, fl + 0.35, this.x + f * 6.2, fl + 0.35, k, w.time);
          this.lean = damp(this.lean, -0.15 * f, 6, dt);
        } else if (ph === 'active') {
          if (c.justEntered('active')) { w.sfx('swish_c', this.x, 1, 0.6); this.sweepLine?.hide(); }
          this.aim.x = this.x + f * (-1 + k * 7.5); this.aim.y = fl + 0.3;
          const cx = this.x + f * (0.5 + k * 5.5);
          if (Math.random() < 0.8) w.fx.emit('dust', cx, fl + 0.1, { n: 2, spread: 0.3, speed: 1.6, vy: 1, color: '#f0d9a0', life: 0.6 });
          const rel = (p.x - this.x) * f;
          if (rel > -0.6 && rel < 6.3 && p.y < fl + 1.05) c.strike(w, { x: p.x, y: fl + 0.4, kind: 'crush' });
          this.lean = damp(this.lean, 0.2 * f, 8, dt);
        } else { this.aim.x = this.x + f * 5; this.aim.y = fl + 0.4; this.lean = damp(this.lean, 0, 3, dt); }
        break;
      }
      case 'scoop': {
        const tx = this.x + f * 3.2;
        if (ph === 'windup') { this.aim.x = this.x - f * 0.6; this.aim.y = fl + 9 * Math.min(1, k * 1.4); this.lean = damp(this.lean, -0.12 * f, 6, dt); }
        else if (ph === 'active') {
          if (c.justEntered('active')) { w.sfx('swish_c', this.x, 0.9, 0.75); w.sfx('net1', this.x, 0.5, 0.7); }
          this.aim.x = tx; this.aim.y = fl + 4 - k * 4.4;
          const mz = this.rig.muzzleWorld(_v);
          this.hitCircle(w, mz.x, Math.max(fl + 0.6, mz.y), 1.25, { kind: 'crush', knock: 5 });
          if (k > 0.8 && c.justEntered('active') === false && Math.random() < 0.5) { w.fx.emit('dust', tx, fl + 0.1, { n: 3, spread: 0.6, speed: 2, color: '#f0d9a0', life: 0.6 }); }
          this.lean = damp(this.lean, 0.18 * f, 8, dt);
        } else { this.aim.x = tx; this.aim.y = fl; this.lean = damp(this.lean, 0, 3, dt); if (c.justEntered('recover')) { w.game.addShake(0.15); w.fx.shockwave(tx, fl + 0.1, 1.4, '#fff2c8'); } }
        break;
      }
      case 'dig': {
        // jam the detector in, the geysers go off one by one, then he heaves it back out (stuck: hit him!)
        this.aim.x = this.x + f * 1.4; this.aim.y = fl - (ph === 'windup' ? -2 + k * 3 : 1);
        if (ph === 'windup' && k > 0.9 && !c.justEntered('windup')) this.lean = damp(this.lean, 0.3 * f, 10, dt);
        if (ph === 'active') {
          if (c.justEntered('active')) { w.game.addShake(0.25); w.sfx('thud_heavy1', this.x, 0.9, 0.7); w.fx.emit('dust', this.x + f * 1.4, fl, { n: 18, spread: 0.6, speed: 3, vy: 2, color: '#f0d9a0', life: 0.9 }); }
          this.beep(dt, w, 0.09);
          for (const g of this.geysers) {
            g.t += dt;
            const gf = this.floorAt(w, g.x);
            if (g.t >= 0 && !g.fired) {
              g.fired = true;
              w.sfx('flood_rush1', g.x, 0.6, 1.4); w.game.addShake(0.12);
              w.fx.emit('dust', g.x, gf + 0.2, { n: 30, spread: 0.35, speed: 2, vy: 9, color: '#f0d9a0', life: 1.1, grav: -14 });
              w.fx.emit('silt', g.x, gf + 1.5, { n: 6, spread: 0.4, speed: 1, life: 1.2, size: 0.5, size1: 1.4, color: '#e8cc90', alpha: 0.6, drag: 2 });
              if (Math.abs(p.x - g.x) < 1.05 && p.y < gf + 3.4) { c.landed = false; c.strike(w, { x: g.x, y: gf + 0.5, kind: 'crush', knock: 7 }); }
            }
          }
        }
        if (ph === 'recover') {
          // STUCK: tugging at it
          this.lean = 0.25 * f + Math.sin(c.t * 18) * 0.06;
          this.vuln = 1.3;
          if (c.justEntered('recover')) { callout(w, 'STUCK!', this.x, fl + 6, 'gold', 0.5); w.sfx('cloth', this.x, 0.6, 0.6); }
          if (c.t > m.recover * 0.85) { this.vuln = 1; if (Math.random() < 0.3) w.fx.emit('dust', this.x + f * 1.4, fl, { n: 6, spread: 0.4, speed: 2, vy: 2, color: '#f0d9a0', life: 0.6 }); }
        }
        break;
      }
      case 'throw': {
        if (ph === 'windup') {
          if (k < 0.55) { this.throwAt.x = p.x; this.throwAt.y = p.y; }
          this.aim.x = this.x - f * 1.2; this.aim.y = fl + 8;
          if (c.t > m.windup / c.speed - 0.45) this.rig.play('throw');
        } else if (ph === 'active' && c.justEntered('active')) {
          const mz = this.rig.muzzleWorld(_v);
          const tx = this.throwAt.x, ty = this.floorAt(w, tx) + 0.7;
          const dx = tx - mz.x, dy = ty - mz.y, L = Math.hypot(dx, dy) || 1;
          const sp = clamp(L / 0.45, 8, 22);
          w.add(new Net(mz.x, mz.y, (dx / L) * sp, (dy / L) * sp + 0.8, this as unknown as ConstructorParameters<typeof Net>[4], 3));
          this.net.mouth.visible = false; this.netOut = 2.2;
          w.sfx('net1', this.x, 0.9, 0.8); w.sfx('swish_c', this.x, 0.7, 0.8);
        } else { this.aim.x = this.throwAt.x; this.aim.y = this.throwAt.y; }
        break;
      }
      case 'bucket': {
        const hand = this.rig.boneWorld('handL', _v);
        if (ph === 'windup') { this.bucket.position.set(hand.x, hand.y - 0.4, 0.4); this.aim.x = this.x + f; this.aim.y = fl + 3; }
        else if (ph === 'active' && c.justEntered('active')) {
          this.bucketFly = { t: 0, x0: hand.x, y0: hand.y, x1: clamp(p.x, this.arena.x0 + 2, this.arena.x1 - 2) };
          w.sfx('swish_a', this.x, 0.7, 0.8);
        }
        break;
      }
      case 'overload': {
        if (ph === 'windup') {
          this.aim.x = this.x + f * 0.4; this.aim.y = fl + 10;
          this.beep(dt, w, 0.05);
          const mz = this.rig.muzzleWorld(_v);
          if (Math.random() < dt * 30) w.fx.emit('zap', mz.x + (Math.random() - 0.5), mz.y + (Math.random() - 0.5), { n: 1, color: '#ffe060', life: 0.2 });
          this.lean = damp(this.lean, -0.15 * f, 5, dt);
        } else if (ph === 'active') {
          this.aim.x = this.x + f * 2.6; this.aim.y = fl - 1;
          if (c.justEntered('active')) {
            w.game.addShake(0.5); w.game.flash('#fff6c0', 0.3);
            w.sfx('thud_heavy1', this.x, 1, 0.6); w.sfx('zap', this.x, 0.8, 0.8);
            const sx = this.x + f * 2.6;
            w.fx.shockwave(sx, fl + 0.1, 2.4, '#ffe060');
            this.ripples = [{ x: sx, dir: 1, life: 0, hit: false }, { x: sx, dir: -1, life: 0, hit: false }];
            // right under the slam
            if (Math.abs(p.x - sx) < 1.6 && p.y < fl + 2) c.strike(w, { x: sx, y: fl + 0.5, kind: 'zap', knock: 7 });
          }
          this.lean = damp(this.lean, 0.25 * f, 10, dt);
        } else this.lean = damp(this.lean, 0, 3, dt);
        break;
      }
    }
  }

  /** things that outlive their move: ripples, the bucket in flight, the tide calls */
  private side(dt: number, w: World) {
    const p = w.player;
    this.netOut -= dt;
    if (this.netOut <= 0) this.net.mouth.visible = true;
    // shock ripples run along the sand: hop each one
    this.ripples = this.ripples.filter((r) => r.life < 2.2);
    this.rippleMeshes.forEach((m, i) => {
      const r = this.ripples[i];
      m.visible = !!r;
      if (!r) return;
      r.life += dt;
      r.x += r.dir * 9 * dt;
      const fl = this.floorAt(w, r.x);
      if (r.x < this.arena.x0 || r.x > this.arena.x1) { r.life = 9; return; }
      m.position.set(r.x, fl + 0.02, 0.3);
      m.rotation.set(0, 0, 0);
      m.scale.set(1 + Math.sin(r.life * 30) * 0.1, 1.3, 1);
      if (Math.random() < 0.7) w.fx.emit('dust', r.x, fl + 0.1, { n: 1, vy: 2, speed: 0.6, color: '#ffe8a0', life: 0.4 });
      if (!r.hit && Math.abs(p.x - r.x) < 0.65 && p.y < fl + 0.85 && p.alive) {
        r.hit = true;
        w.hurtPlayer(1, r.x, fl, 'zap');
        w.fx.sparks(p.x, p.y, 10, undefined, 5, '#ffe060');
      }
    });
    // the bucket arcs over and tips out crabs
    const b = this.bucketFly;
    if (b) {
      b.t += dt;
      const k = Math.min(1, b.t / 0.8);
      const bx = b.x0 + (b.x1 - b.x0) * k, fl = this.floorAt(w, b.x1);
      const by = b.y0 + (fl + 0.3 - b.y0) * k + Math.sin(k * Math.PI) * 3.5;
      this.bucket.position.set(bx, by, 0.4);
      this.bucket.rotation.z = k * Math.PI * 2.4;
      if (k >= 1) {
        this.bucketFly = null;
        this.bucket.visible = false;
        w.sfx('crab_click1', bx, 0.8, 1); w.sfx('thud_heavy1', bx, 0.6, 1.3);
        w.fx.emit('dust', bx, fl + 0.1, { n: 14, spread: 0.5, speed: 2.4, color: '#f0d9a0', life: 0.7 });
        const n = this.phase >= 3 ? 3 : 2;
        for (let i = 0; i < n; i++) {
          const e = buildEnemy(w, 'crab', clamp(bx + (i - (n - 1) / 2) * 1.4, this.arena.x0 + 1, this.arena.x1 - 1), fl + 0.6, { arena: this.arena, difficulty: 0.2 });
          if (e.hp) { e.hp *= 0.6; if (e.maxHp) e.maxHp *= 0.6; }
          w.add(e);
        }
      }
    }
    // the tide comes up the dunes into the arena (the only water up here: swim in it, get wet); more often as he
    // gets desperate, and in phase 3 he calls it in himself
    if (this.state === 'fight') {
      this.surgeT -= dt;
      if (this.surgeT <= 0) { this.surgeT = this.phase >= 3 ? 10 : this.phase === 2 ? 15 : 19; this.surge(w, this.phase >= 3 ? 1.7 : 1.3); }
    }
  }

  hit(dmg: number, dirX: number, dirY: number, w: World, src: Entity | null, kind?: DamageKind): boolean {
    // the head: blows from above his shoulders land harder
    const p = w.player;
    const sh = this.rig.boneWorld('neck', _v).y - 0.3;
    const head = this.state === 'fight' && p.y > sh;
    const base = this.vuln;
    if (head) {
      this.vuln = base * 1.6;
      this.headCallT -= 1;
      if (this.headCallT <= 0) { this.headCallT = 3; callout(w, 'HEAD!', this.head().x, this.head().y + 0.6, 'gold', 0.42); }
    }
    const ok = super.hit(dmg, dirX, dirY, w, src, kind);
    this.vuln = base;
    if (ok && head) { w.sfx('wood_knock1', this.x, 0.6, 0.7); this.rig.play('flinch', true); }
    return ok;
  }
  protected onPhase(w: World, n: number) {
    this.hold('det', w);
    if (n === 2) this.core.speed = 1.1;
    if (n === 3) { this.core.speed = 1.2; this.core.dmgMul = 1.2; this.surgeT = 10; this.surge(w, 1.7); callout(w, 'HE CALLS THE TIDE!', this.x, this.y + 4.5, 'hint', 0.45); }
  }
  /** a wave washing over the arena floor (m of water over the sand) */
  private surge(w: World, over: number) { w.emit('beachSurge', { h: this.arena.floor + over + Math.max(0, w.terrain.floorAt((this.arena.x0 + this.arena.x1) / 2) - this.arena.floor) }); }
  /** the net's haul line runs back to his hand (NetSnare pulls the snared blobfish toward it) */
  haulPoint(out: THREE.Vector3) { return this.rig.boneWorld('handR', out); }
  protected onStagger(w: World) { this.rig.play('flinch', true); this.sweepLine?.hide(); void w; }

  protected place(dt: number, w: World) {
    const p = w.player, c = this.core, rig = this.rig;
    this.side(dt, w);
    const fl = this.floorAt(w, this.x);
    this.y = fl + rig.pivotHeight * S;
    if (this.state !== 'dead' && this.state !== 'dying') {
      if (!c.attacking || (c.phase === 'windup' && c.k < 0.5)) rig.facing = (this.state === 'dormant' ? -1 : p.x >= this.x ? 1 : -1);
      this.facing = rig.facing;
      if (c.phase !== 'windup' && c.phase !== 'active' && c.phase !== 'recover' && this.state !== 'fight') { this.aim.x = this.x + this.facing * 2.4; this.aim.y = fl + 0.3; }
      if (c.phase !== 'windup' && c.phase !== 'active' && c.move?.id !== 'sweep') this.sweepLine?.hide();
    }
    rig.mode = Math.abs(this.vx) > 0.2 ? 'walk' : 'stand';
    rig.speed = clamp(Math.abs(this.vx) / 2, 0, 1);
    rig.aimAt(this.aim.x, this.aim.y);
    rig.lookAt(this.state === 'dormant' ? this.aim.x : p.x, this.state === 'dormant' ? this.aim.y : p.y);
    rig.expr = c.phase === 'stagger' ? 'scared' : c.phase === 'windup' ? 'angry' : 'focus';
    rig.hurt = this.state === 'dying' ? 0.8 : 0;
    if (this.state !== 'dead') rig.update(dt);
    rig.group.rotation.z = this.lean;
    rig.group.position.set(this.x, this.y, 0);
    this.obj.position.set(0, 0, 0);
    if (Math.abs(this.vx) > 0.4 && Math.random() < dt * 5) w.fx.emit('dust', this.x, fl + 0.05, { n: 3, spread: 0.4, speed: 0.8, color: '#f0d9a0', life: 0.6 });
    if (this.flash > 0.5) rig.model.mat.emissive?.setRGB(this.flash * 0.6, this.flash * 0.4, this.flash * 0.3); else rig.model.mat.emissive?.setRGB(0, 0, 0);
  }
  protected idlePose(dt: number, w: World) {
    // combing the sand: the detector swings slowly side to side, beeping
    const fl = this.floorAt(w, this.x);
    this.aim.x = this.x - 2.2 + Math.sin(this.st * 1.1) * 1.4; this.aim.y = fl + 0.2;
    this.beep(dt, w, 0.9);
  }
  protected introPose(dt: number, w: World, k: number) {
    const fl = this.floorAt(w, this.x);
    this.beep(dt, w, k < 0.5 ? 0.3 : 0.08);
    // he finds you: BEEPBEEP, looks up, shoulders the detector, swaps to the net with a grin
    this.aim.x = this.x + this.facing * 2; this.aim.y = fl + (k < 0.45 ? 0.3 : 5 * Math.min(1, (k - 0.45) * 3));
    if (k > 0.45 && k < 0.5) { this.rig.play('taunt', true); glint(w, this.det.lamp.getWorldPosition(_v).x, _v.y, { red: true, size: 1.2 }); }
    this.lean = damp(this.lean, k > 0.5 && k < 0.9 ? -0.12 * this.facing : 0, 5, dt);
  }
  protected transitionPose(dt: number, w: World, k: number) { this.introPose(dt, w, k); }
  protected staggerPose(dt: number) { this.lean = damp(this.lean, 0.25 * this.facing + Math.sin(this.core.t * 16) * 0.05, 8, dt); this.vx = damp(this.vx, 0, 4, dt); this.aim.x = this.x + this.facing; this.aim.y = this.y - 2; }
  protected dyingPose(dt: number, w: World, k: number) { this.lean = damp(this.lean, 0.5 * this.facing * k, 2, dt); this.aim.x = this.x + this.facing; this.aim.y = this.floorAt(w, this.x); }
  protected deadPose(dt: number, w: World) {
    if (!this.rig.dead) { this.rig.die(0, 0, this.facing * 2, 1); w.sfx('thud_heavy1', this.x, 1, 0.5); w.game.addShake(0.4); }
    const fl = this.floorAt(w, this.x);
    this.rig.update(dt, { ground: () => fl });
    if (this.st > 6) this.alive = false;
  }
  dispose(w?: World) { super.dispose(w); this.sweepLine?.dispose(); this.rig.dispose(); }
}
