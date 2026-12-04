// v8f THE BEACH: the gimmicks along the shore, live (plan.beach lists them; src/beach/run.ts owns one per floor).
//
//   pads       a jellyfish lying on the sand (springy) or a kelp spring (a big launch): land on it, fly
//   clams      a giant clam: sit on it and a dotted arc shows the throw, then it SNAPS and flings you along it
//   burrows    a pair of sand holes: stand on one and press DOWN, tunnel under the sand, pop out of the other
//   castles    hermit crab sand castles: smash them (or belly-flop on them) for loot; the king scuttles off
//   palms      the palms by the path shake when you pass and drop coconuts that roll at you (hit one back!)
//   bottles    a message in a bottle washed up: a note and an X on the sand; a stomp on the X digs up treasure
//   quicksand  dark sucking hollows: hops get weaker the deeper you sink; stay too long and it hurts
//   gulls / combers   roosts and patrols spawn as you pass (src/beach/foes.ts)
import * as THREE from 'three';
import type { World, Entity, Team, DamageKind } from '../game/types';
import type { LevelPlan } from '../dungeon/level';
import type { LevelBuild } from '../dungeon/levelBuild';
import type { Blobfish } from '../player/blobfish';
import type { EnemyKind } from '../combat/types';
import type { Reward } from '../dungeon/rewards';
import type { Tide } from './tide';
import type { LandHop } from './land';
import type { BeachDress } from './dress';
import { attackPlayer } from '../combat/resolve';
import { callout } from '../combat/feel';
import { buildFish, type FishModel } from '../fish';
import { itemModel } from '../backpack/models';
import { clamModel, castleModel, kelpSpringModel, coconutModel } from './models';
import { Rng } from '../core/rng';
import { clamp, damp } from '../core/math';

export interface GimmickHost {
  /** spill rewards (pearls, items) at a point */
  rewards(r: Reward[], x: number, y: number): void;
  /** a treasure chest thuds down here */
  dropChest(x: number, y: number): void;
  /** show a note (the message in a bottle) */
  note(title: string, text: string): void;
  /** spawn a roaming enemy */
  spawn(kind: EnemyKind, x: number, y: number): Entity;
  /** an arena fight is on (no extra spawns) */
  fighting(): boolean;
  /** loot luck here */
  luck(): number;
  /** a short HUD hint */
  hint(text: string, life?: number, key?: string): void;
}

const G = 18;
const R = (a: number, b: number) => a + Math.random() * (b - a);
const NOTES = [
  'TO WHOEVER FINDS THIS: I BURIED MY LUNCH MONEY BY THE BIG ROCK. DIG WHERE THE X IS. - TIMMY, AGE 9',
  'THE TIDE TOOK MY SHIP BUT NOT MY GOLD. IT SLEEPS UNDER THE SAND, PAST THE PALMS. X MARKS IT.',
  'IF YOU ARE A FISH READING THIS: CONGRATULATIONS. THE TREASURE IS RIGHT THERE. STOMP ON IT.',
  'DEAR DIARY, A BLOB STOLE MY SANDWICH. I HID THE REST OF MY PICNIC UNDER THE X. HE WILL NEVER FIND IT.',
];

// ------------------------------------------------------------------------------------------ small shared bits
let dotGeo: THREE.SphereGeometry | null = null;
const dotMat = () => new THREE.MeshBasicMaterial({ color: '#fff6d8', depthTest: true });

/** a dotted throw arc (the clam's tell) */
class Arc {
  dots: THREE.Mesh[] = [];
  private mat = dotMat();
  constructor(parent: THREE.Object3D, n = 16) {
    dotGeo ??= new THREE.SphereGeometry(0.07, 6, 4);
    for (let i = 0; i < n; i++) { const d = new THREE.Mesh(dotGeo, this.mat); d.visible = false; d.renderOrder = 50; parent.add(d); this.dots.push(d); }
  }
  show(x: number, y: number, vx: number, vy: number, k: number, t: number, floor: (x: number) => number) {
    const n = this.dots.length;
    for (let i = 0; i < n; i++) {
      const tt = (i + 1) * 0.07 + ((t * 0.6) % 0.07);
      const px = x + vx * tt, py = y + vy * tt - 0.5 * G * tt * tt;
      const d = this.dots[i];
      d.visible = i / n < 0.35 + k * 0.65 && py > floor(px) - 0.2;
      d.position.set(px, py, 0.3);
      d.scale.setScalar(0.8 + k * 0.6);
    }
    const b = k > 0.8 ? (Math.floor(t * 18) % 2 ? 2 : 1.2) : 1;
    this.mat.color.setRGB(b, b * 0.95, b * 0.8);
  }
  hide() { for (const d of this.dots) d.visible = false; }
  dispose() { for (const d of this.dots) d.removeFromParent(); this.mat.dispose(); }
}

// ------------------------------------------------------------------------------------------ castles (entities)
class Castle implements Entity {
  kind = 'castle'; team: Team = 'enemy';
  x: number; y: number; vx = 0; vy = 0; r: number; alive = true;
  hp: number; maxHp: number;
  obj: THREE.Group;
  private parts: THREE.Group[];
  private fall: { g: THREE.Group; vy: number; vr: number }[] = [];
  private wob = 0;
  private king: FishModel | null;
  private kingRun = -1;
  private kingX = 0;
  done = false;
  constructor(public plan: { id: number; x: number; done: boolean; big: boolean }, public floorY: number, private onBreak: (c: Castle) => void) {
    this.x = plan.x; this.y = floorY + 0.55;
    this.r = plan.big ? 1.0 : 0.8;
    this.hp = this.maxHp = plan.big ? 6 : 3;
    this.obj = castleModel(plan.big, plan.id * 97 + 13);
    this.obj.scale.setScalar(1.6);
    this.obj.position.set(this.x, floorY - 0.02, 0.2);
    this.parts = [...(this.obj.userData.parts as THREE.Group[])];
    // the hermit crab king up on the keep
    this.king = buildFish('hermit', plan.id + 3);
    this.king.group.scale.setScalar(0.35);
    this.king.group.position.set(0, (plan.big ? 1.02 : 0.76) + 0.02, 0.05);
    this.obj.add(this.king.group);
    this.kingX = this.x;
  }
  update(dt: number, w: World) {
    this.wob = damp(this.wob, 0, 6, dt);
    this.obj.rotation.z = Math.sin(w.time * 40) * this.wob * 0.05;
    for (const f of this.fall) {
      f.vy -= 9 * dt; f.g.position.y += f.vy * dt; f.g.rotation.z += f.vr * dt;
      if (f.g.position.y < -0.4) f.g.scale.multiplyScalar(Math.max(0, 1 - dt * 3));
    }
    if (this.king && this.kingRun < 0) this.king.update(dt, 0.1, 0);
    if (this.king && this.kingRun >= 0) {
      // the king flees across the sand
      this.kingRun += dt;
      const dir = this.kingX < w.player.x ? -1 : 1;
      this.kingX += dir * 2.6 * dt;
      const k = this.king.group;
      if (k.parent !== w.scene) { w.scene.add(k); k.scale.setScalar(0.55); }
      k.position.set(this.kingX, w.terrain.floorAt(this.kingX) + 0.12 + Math.abs(Math.sin(this.kingRun * 14)) * 0.05, 0.1);
      k.rotation.y = dir > 0 ? 0 : Math.PI;
      this.king.update(dt, 2, 0);
      if (this.kingRun > 3.5) { k.removeFromParent(); this.king.dispose(); this.king = null; }
    }
    if (this.done && this.fall.length && this.fall.every((f) => f.g.scale.x < 0.05) && !this.king) this.alive = false;
  }
  hit(dmg: number, dirX: number, _dy: number, w: World, _src: Entity | null, _k?: DamageKind): boolean {
    if (this.done) return false;
    this.hp -= Math.max(1, dmg);
    this.wob = 1;
    w.fx.emit('dust', this.x + dirX * 0.3, this.y + 0.3, { n: 12, spread: 0.6, speed: 2.4, vy: 1, color: '#e8c784', life: 0.8 });
    w.fx.debrisBurst(this.x, this.y + 0.3, 8, '#e3c07c', 3, 0.06);
    w.sfx('thud_heavy1', this.x, 0.5, 1.2 + Math.random() * 0.2);
    // a chunk crumbles off
    const keep = this.parts.length > 1 ? this.parts.pop()! : null;
    if (keep) this.fall.push({ g: keep, vy: 1.5, vr: dirX * R(2, 5) });
    if (this.hp <= 0) this.crumble(w, dirX);
    return true;
  }
  crumble(w: World, dirX = 1) {
    if (this.done) return;
    this.done = true; this.team = 'neutral'; this.plan.done = true;
    for (const g of this.parts) this.fall.push({ g, vy: R(1, 3), vr: dirX * R(-4, 4) });
    this.parts = [];
    w.fx.emit('dust', this.x, this.y + 0.2, { n: 26, spread: 1, speed: 3, vy: 1.4, color: '#e8c784', life: 1.1 });
    w.fx.shockwave(this.x, this.floorY + 0.1, 1.4, '#fff2c8');
    w.sfx('thud_heavy1', this.x, 0.6, 1.2); w.sfx('crab_click1', this.x, 0.5, 1.3);
    callout(w, 'SMASHED!', this.x, this.y + 1.6, 'gold', 0.42);
    if (this.king) this.kingRun = 0;
    this.onBreak(this);
  }
  dispose() { this.king?.group.removeFromParent(); this.king?.dispose(); }
}

// ------------------------------------------------------------------------------------------ coconuts
class Coconut implements Entity {
  kind = 'coconut'; team: Team = 'enemy';
  x: number; y: number; vx = 0; vy = 0; r = 0.28; alive = true;
  hp = 1;
  obj = new THREE.Group();
  private z: number;
  private z0: number;
  private life = 0;
  private rolling = false;
  private back = false;
  private spent = false;
  private spin = 0;
  private struck = new Set<Entity>();
  constructor(x: number, y: number, z: number) {
    this.x = x; this.y = y; this.z = this.z0 = z;
    const m = coconutModel(); m.scale.setScalar(1.5); this.obj.add(m);
    this.obj.position.set(x, y, z);
  }
  update(dt: number, w: World) {
    this.life += dt;
    const fl = w.terrain.floorAt(this.x), sea = w.water.heightAt(this.x);
    const inSea = this.y < sea - 0.1;
    this.vy -= (inSea ? 4 : G) * dt;
    if (inSea) { this.vy = damp(this.vy, (sea - 0.1 - this.y) * 3, 3, dt); this.vx = damp(this.vx, 0, 1, dt); }
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.z = damp(this.z, 0, 3, dt);
    if (this.y < fl + this.r) {
      this.y = fl + this.r;
      if (this.vy < -3) { w.sfx('thud_heavy1', this.x, 0.5, 1.4); w.fx.emit('dust', this.x, fl, { n: 6, spread: 0.3, speed: 1.2, color: '#e8c784', life: 0.5 }); this.vy = -this.vy * 0.35; }
      else this.vy = 0;
      if (!this.rolling) { this.rolling = true; this.vx = Math.sign(w.player.x - this.x || 1) * 3.2; }
      // downhill speeds it up a little
      const sl = w.terrain.floorAt(this.x + 0.3) - w.terrain.floorAt(this.x - 0.3);
      this.vx -= sl * 6 * dt;
      if (!this.back) this.vx = damp(this.vx, Math.sign(this.vx || 1) * 3.4, 1, dt);
    }
    // walls stop it
    if (w.terrain.sdf(this.x + Math.sign(this.vx) * this.r, this.y + 0.05) < 0) this.vx = -this.vx * 0.4;
    this.spin -= this.vx * dt / this.r;
    this.obj.position.set(this.x, this.y, this.z);
    this.obj.rotation.z = this.spin;
    const p = w.player;
    if (!this.back && !this.spent && this.rolling && p.alive && Math.abs(this.z) < 0.4 && Math.hypot(p.x - this.x, p.y - this.y) < this.r + p.r * 0.8) {
      const res = attackPlayer(w, { src: this, dmg: 0.75, x: this.x, y: this.y, kind: 'crush', knock: 4, name: 'coconut' });
      if (res === 'parried' || res === 'blocked') this.bat(w, Math.sign(this.x - p.x) || 1);
      else { this.spent = true; this.vx = -this.vx * 0.5; this.vy = 3; }
    }
    if (this.back) {
      for (const e of w.near(this.x, this.y, this.r + 0.3, 'enemy')) {
        if (e === this || this.struck.has(e) || !e.hit) continue;
        this.struck.add(e);
        e.hit(3, Math.sign(this.vx), 0.3, w, this, 'crush');
        w.fx.shockwave(this.x, this.y, 0.8, '#fff2c8');
        this.vx *= -0.3; this.vy = 3;
      }
    }
    if (this.life > (inSea ? 4 : 9) || Math.abs(this.vx) < 0.05 && this.rolling && this.life > 3) {
      this.obj.scale.multiplyScalar(Math.max(0, 1 - dt * 5));
      if (this.obj.scale.x < 0.05) this.alive = false;
    }
    void this.z0;
  }
  /** batted back: it rolls fast the other way and hits enemies */
  private bat(w: World, dir: number) {
    this.back = true; this.team = 'player';
    this.vx = dir * 11; this.vy = 3.5;
    w.sfx('wood_knock1', this.x, 0.7, 1.2);
    callout(w, 'BONK!', this.x, this.y + 0.8, 'gold', 0.34);
  }
  hit(_d: number, dirX: number, _dy: number, w: World): boolean {
    if (this.back) return false;
    this.bat(w, Math.sign(dirX) || 1);
    return true;
  }
}

// ------------------------------------------------------------------------------------------ the live set
interface Pad { x: number; kind: 'jelly' | 'kelp'; top: number; root: THREE.Object3D; spring: THREE.Object3D; jelly: FishModel | null; sq: number; sqV: number; cd: number }
interface Clam { x: number; dir: -1 | 1; power: number; floor: number; root: THREE.Group; lid: THREE.Group; on: number; snap: number; cd: number; arc: Arc }
interface Hole { x: number; floor: number; to: number; mesh: THREE.Group }
interface Bottle { plan: LevelPlan['beach'] extends infer B ? B extends { bottles: (infer T)[] } ? T : never : never; obj: THREE.Object3D | null; x: THREE.Group | null; floor: number; digFloor: number }

export class Gimmicks {
  group = new THREE.Group();
  private pads: Pad[] = [];
  private clams: Clam[] = [];
  private holes: Hole[] = [];
  private castles: Castle[] = [];
  private bottles: Bottle[] = [];
  private quick: { x0: number; x1: number; mesh: THREE.Mesh; floor: number }[] = [];
  private gulls: { x: number; done: boolean }[];
  private combers: { x: number; done: boolean }[];
  private burrow: { from: Hole; to: Hole; t: number; was: boolean } | null = null;
  private palmT = new Map<number, number>();
  private sinkT = 0;
  private holeHintT = 0;
  private rng: Rng;
  private mats: THREE.Material[] = [];
  private geos: THREE.BufferGeometry[] = [];
  private quickTex: THREE.CanvasTexture;

  constructor(public w: World, public lvl: LevelBuild, public plan: LevelPlan, public tide: Tide, public land: LandHop, public host: GimmickHost) {
    const B = plan.beach!, T = lvl.terrain;
    this.rng = new Rng((plan.seed ^ 0x6a11c) >>> 0);
    this.group.name = 'beach-gimmicks';
    w.scene.add(this.group);
    const floor = (x: number) => T.floorAt(x);
    // ---- bounce pads
    for (const p of B.pads) {
      const fl = floor(p.x);
      if (p.kind === 'jelly') {
        const j = buildFish('jellyfish', Math.floor(p.x));
        const root = new THREE.Group();
        j.group.scale.setScalar(1.35);
        j.group.rotation.z = Math.PI / 2;           // lying bell-up on the sand
        root.add(j.group);
        root.position.set(p.x, fl + 0.2, 0.1);
        this.group.add(root);
        this.pads.push({ x: p.x, kind: 'jelly', top: fl + 0.45, root, spring: j.group, jelly: j, sq: 0, sqV: 0, cd: 0 });
      } else {
        const k = kelpSpringModel();
        k.root.scale.setScalar(1.45);
        k.root.position.set(p.x, fl - 0.05, 0.1);
        this.group.add(k.root);
        this.pads.push({ x: p.x, kind: 'kelp', top: fl + 1.15, root: k.root, spring: k.top, jelly: null, sq: 0, sqV: 0, cd: 0 });
      }
    }
    // ---- clams
    for (const c of B.clams) {
      const m = clamModel();
      const fl = floor(c.x);
      m.root.scale.setScalar(1.6);
      m.root.position.set(c.x, fl - 0.05, 0.25);
      m.root.rotation.y = c.dir > 0 ? -0.3 : Math.PI + 0.3;
      this.group.add(m.root);
      this.clams.push({ ...c, floor: fl, root: m.root, lid: m.lid, on: 0, snap: 0, cd: 0, arc: new Arc(this.group) });
    }
    // ---- burrows: a sand mound with a dark hole at each end
    const holeMat = new THREE.MeshBasicMaterial({ color: '#2a1a10' });
    const moundMat = new THREE.MeshStandardMaterial({ color: lvl.a.pal.sand[3], roughness: 1, flatShading: true });
    this.mats.push(holeMat, moundMat);
    const torus = new THREE.TorusGeometry(0.5, 0.16, 5, 10), disc = new THREE.CircleGeometry(0.46, 10);
    this.geos.push(torus, disc);
    for (const b of B.burrows) {
      const ends: Hole[] = [];
      for (const x of [b.a, b.b]) {
        const g = new THREE.Group();
        const t = new THREE.Mesh(torus, moundMat); t.rotation.x = Math.PI / 2; t.scale.set(1, 1, 0.8);
        const d = new THREE.Mesh(disc, holeMat); d.rotation.x = -Math.PI / 2; d.position.y = 0.04;
        g.add(t, d);
        const fl = floor(x);
        g.position.set(x, fl + 0.03, 0.2);
        this.group.add(g);
        ends.push({ x, floor: fl, to: 0, mesh: g });
      }
      ends[0].to = b.b; ends[1].to = b.a;
      this.holes.push(...ends);
    }
    // ---- castles
    for (const c of B.castles) {
      if (c.done) continue;
      const e = new Castle(c, floor(c.x), (cc) => this.castleLoot(cc));
      w.add(e);
      this.castles.push(e);
    }
    // ---- bottles
    for (const b of B.bottles) this.bottles.push({ plan: b, obj: null, x: null, floor: floor(b.x), digFloor: floor(b.dig) });
    for (const b of this.bottles) {
      if (!b.plan.taken) {
        const o = itemModel('bottleMessage');
        o.scale.setScalar(0.55);
        o.rotation.set(0.2, 0.4, 1.3);
        o.position.set(b.plan.x, b.floor + 0.12, 0.3);
        this.group.add(o);
        b.obj = o;
      } else if (!b.plan.dug) this.markX(b);
    }
    // ---- quicksand: a dark churning disc over the hollow
    this.quickTex = quickTexture();
    for (const q of B.quick) {
      const m = new THREE.MeshStandardMaterial({ map: this.quickTex, color: '#b08850', roughness: 1 });
      this.mats.push(m);
      const geo = new THREE.CircleGeometry(1, 20); this.geos.push(geo);
      const mesh = new THREE.Mesh(geo, m);
      mesh.rotation.x = -Math.PI / 2;
      const cx = (q.x0 + q.x1) / 2, fl = floor(cx);
      mesh.scale.set((q.x1 - q.x0) / 2, 1.8, 1);
      mesh.position.set(cx, fl + 0.06, 0);
      this.group.add(mesh);
      this.quick.push({ ...q, mesh, floor: fl });
    }
    this.gulls = B.gulls.map((x) => ({ x, done: false }));
    this.combers = B.combers.filter((x) => x > 0).map((x) => ({ x, done: false }));
  }

  private get dress(): BeachDress | null { return (this.lvl as unknown as { beachDress: BeachDress | null }).beachDress; }
  private get p() { return this.w.player as Blobfish; }

  /** 0..1 how much quicksand there is under x */
  quickAt(x: number): number {
    for (const q of this.quick) if (x > q.x0 + 0.3 && x < q.x1 - 0.3) return 1;
    return 0;
  }

  /** a hard landing at (x, y): cracks castles, digs bottles' treasure */
  stomp(x: number, y: number, k: number) {
    const w = this.w;
    for (const c of this.castles) if (!c.done && Math.abs(c.x - x) < c.r + 0.7 && y < c.y + 1.4) c.hit(1 + k * 2, Math.sign(c.x - x) || 1, 0, w, null, 'crush');
    for (const b of this.bottles) {
      if (!b.plan.taken || b.plan.dug || Math.abs(b.plan.dig - x) > 1.1) continue;
      this.dig(b);
    }
    // stomps flatten crabs and stun gulls sitting on the sand around
    for (const e of w.near(x, y, 1.4, 'enemy')) if (e.kind === 'crab' && e.hit) e.hit(1 + k, Math.sign(e.x - x) || 1, 0.5, w, null, 'crush');
  }

  update(dt: number, camX: number) {
    const w = this.w, p = this.p, L = this.land, t = w.time;
    const ax = w.game.input.axis();
    // ---- pads
    for (const pad of this.pads) {
      pad.cd -= dt;
      pad.sqV += (-pad.sq * 160 - pad.sqV * 9) * dt;
      pad.sq += pad.sqV * dt;
      if (pad.jelly) {
        pad.jelly.update(dt, 0.2, 0);
        const s = 1.35;
        pad.spring.scale.set(s * (1 + pad.sq * 0.6), s * (1 - pad.sq * 0.4), s * (1 + pad.sq * 0.6));
      } else pad.spring.position.y = 0.72 - pad.sq * 0.35;
      const on = Math.abs(p.x - pad.x) < 0.85 && p.y < pad.top + 0.7 && p.y > pad.top - 0.7 && p.sb.vy < 0.5;
      if (on && pad.cd <= 0 && p.alive && !p.hooked) {
        pad.cd = 0.4;
        const up = (pad.kind === 'kelp' ? 17 : 13.5) * L.bounceMul;
        p.sb.accel(clamp(p.sb.vx, -4, 4) + ax.x * 2 - p.sb.vx, up - p.sb.vy, 1);
        L.launched();
        pad.sqV += 14;
        w.sfx('boing', pad.x, 0.8, pad.kind === 'kelp' ? 0.75 : 1);
        w.fx.emit('sparkle', pad.x, pad.top, { n: 6, spread: 0.4, vy: 2, color: pad.kind === 'kelp' ? '#b8ff8a' : '#ffb0e8' });
        w.fx.shockwave(pad.x, pad.top, 0.9, '#ffffff');
        pad.jelly?.flash(0.6, '#ffd0f0');
        p.setExpr('happy', 0.6);
      }
    }
    // ---- clams
    for (const c of this.clams) {
      c.cd -= dt;
      const top = c.floor + 0.55;
      const on = c.cd <= 0 && c.snap <= 0 && Math.abs(p.x - c.x) < 1.0 && p.y < c.floor + 1.6 && p.y > c.floor - 0.3 && L.grounded;
      const vx = c.dir * 7.5 * c.power, vy = 13 * c.power * L.bounceMul;
      if (on) {
        if (c.on === 0) { w.sfx('squish', c.x, 0.4, 0.7); callout(w, 'CLAM!', c.x, top + 1.4, 'hint', 0.3); }
        c.on += dt;
        c.lid.rotation.x = -0.25 * Math.min(1, c.on / 0.35) + Math.sin(t * 40) * 0.02;
        c.arc.show(p.x, p.y, vx, vy, Math.min(1, c.on / 0.6), t, (x) => w.terrain.floorAt(x));
        if (c.on > 0.6) {
          // SNAP: the clam flings you along the arc
          c.snap = 0.5; c.on = 0; c.cd = 1.2;
          p.sb.accel(vx - p.sb.vx, vy - p.sb.vy, 1);
          L.launched();
          c.arc.hide();
          w.sfx('crab_click1', c.x, 0.9, 0.6); w.sfx('boing', c.x, 0.7, 0.8);
          w.game.addShake(0.12);
          w.fx.emit('splash', c.x, top, { n: 8, spread: 0.5, speed: 3, color: '#e8fbff' });
          w.fx.shockwave(c.x, top, 1, '#ffffff');
        }
      } else {
        if (c.on > 0) { c.on = Math.max(0, c.on - dt * 3); if (c.on === 0) c.arc.hide(); }
        if (c.snap > 0) { c.snap -= dt; c.lid.rotation.x = 0.35 * Math.sin(Math.min(1, (0.5 - c.snap) / 0.12) * Math.PI / 2) * (c.snap > 0.2 ? 1 : c.snap / 0.2); }
        else c.lid.rotation.x = damp(c.lid.rotation.x, -0.08 - Math.max(0, Math.sin(t * 0.8 + c.x)) * 0.12, 3, dt);
        if (c.on === 0) c.arc.hide();
      }
    }
    // ---- burrows
    this.updateBurrows(dt, ax);
    // ---- quicksand: churn, and sinking too long hurts
    this.quickTex.offset.set((t * 0.05) % 1, (t * 0.03) % 1);
    for (const q of this.quick) {
      q.mesh.rotation.z = t * 0.15;
      if (Math.random() < dt * 3 && Math.abs(q.mesh.position.x - camX) < 16) w.fx.emit('dust', R(q.x0, q.x1), q.floor + 0.1, { n: 1, vy: 0.2, speed: 0.2, color: '#9a7444', life: 0.8 });
    }
    if (L.sink > 0.92 && L.active) {
      this.sinkT -= dt;
      if (this.sinkT <= 0) {
        this.sinkT = 3.2;
        callout(w, 'SINKING!', p.x, p.y + 1.4, 'danger', 0.46);
        this.host.hint(w.game.input.touchMode ? 'QUICKSAND: HOLD THE STICK UP, THEN LET GO TO SPRING OUT' : 'QUICKSAND: HOLD SPACE / W TO CHARGE, LET GO TO SPRING OUT', 3);
        if (!(w as World & { god?: boolean }).god) p.damage(0.5, p.x, p.y - 0.4, w);
      }
    } else this.sinkT = Math.min(this.sinkT, 0.8);
    // ---- palms: shake as you pass, a coconut drops and rolls
    const dress = this.dress;
    if (dress) dress.palms.forEach((pm, i) => {
      if (pm.nuts <= 0 || Math.abs(pm.z) > 4.6 || !p.alive) return;
      const near = Math.abs(p.x - pm.x) < 4.5;
      const cd = (this.palmT.get(i) ?? 0) - dt;
      this.palmT.set(i, cd);
      if (near && cd <= 0) {
        this.palmT.set(i, R(2.6, 4));
        pm.shake = 0.9;
        w.sfx('cloth', pm.x, 0.4);
        const crown = pm.crown.clone();
        setTimeout(() => {
          if (!this.alive) return;
          pm.nuts--;
          w.add(new Coconut(crown.x + R(-0.4, 0.4), crown.y - 0.3, crown.z));
          w.sfx('swish_a', crown.x, 0.25, 1.5);
        }, 650);
      }
    });
    // ---- bottles: pick up (touch), then the X
    for (const b of this.bottles) {
      if (b.obj) {
        const sea = w.water.heightAt(b.plan.x);
        const y = Math.max(b.floor + 0.12, sea - 0.05);
        b.obj.position.y = y + Math.sin(t * 2 + b.plan.x) * (sea > b.floor ? 0.06 : 0);
        b.obj.rotation.z = 1.3 + Math.sin(t * 1.6) * 0.1;
        if (Math.random() < dt * 1.5) w.fx.emit('sparkle', b.plan.x, y + 0.2, { n: 1, color: '#bff4ff', life: 0.6 });
        if (Math.hypot(p.x - b.plan.x, p.y - y) < p.r + 0.6 && p.alive) this.takeBottle(b);
      }
      if (b.x) {
        b.x.scale.setScalar(1 + Math.sin(t * 5) * 0.08);
        if (Math.abs(p.x - b.plan.dig) < 2.2 && L.grounded && Math.random() < dt) callout(w, 'STOMP!', b.plan.dig, b.digFloor + 1.4, 'hint', 0.28);
      }
    }
    // ---- roosts and patrols
    if (!this.host.fighting()) {
      for (const g of this.gulls) {
        if (g.done || Math.abs(p.x - g.x) > 16) continue;
        g.done = true;
        const n = 1 + (this.plan.beach!.key === 'dunes' ? 1 : 0);
        for (let k = 0; k < n; k++) this.host.spawn('gull', g.x + k * 2.5 + 6, w.terrain.floorAt(g.x) + 6 + k);
        w.sfx('gull', g.x, 0.7, 1);
      }
      for (const c of this.combers) {
        if (c.done || Math.abs(p.x - c.x) > 18) continue;
        c.done = true;
        this.host.spawn('comber', c.x, w.terrain.floorAt(c.x) + 1);
      }
    }
  }

  private alive = true;

  private updateBurrows(dt: number, ax: { x: number; y: number }) {
    const w = this.w, p = this.p, L = this.land;
    const bw = this.burrow;
    if (bw) {
      // travelling under the sand
      bw.t += dt;
      const k = clamp(bw.t / 0.9, 0, 1);
      const x = bw.from.x + (bw.to.x - bw.from.x) * k;
      const fl = w.terrain.floorAt(x);
      p.sb.place(x, fl - 0.6); p.x = x; p.y = fl - 0.6;
      p.invuln = Math.max(p.invuln, 0.2);
      if (Math.random() < dt * 20) w.fx.emit('dust', x, fl + 0.05, { n: 1, vy: 1.2, speed: 0.8, color: this.land.sandCol, life: 0.5 });
      if (Math.random() < dt * 6) this.w.game.addShake(0.02);
      if (k >= 1) {
        // POP
        this.burrow = null;
        p.obj.visible = true;
        p.hooked = bw.was;
        const y = bw.to.floor + p.r + 0.2;
        p.sb.place(bw.to.x, y); p.x = bw.to.x; p.y = y;
        p.sb.accel(-p.sb.vx + Math.sign(bw.to.x - bw.from.x) * 1.5, 11 * L.bounceMul - p.sb.vy, 1);
        L.launched();
        w.sfx('boing', bw.to.x, 0.7, 1.1); w.sfx('gloop1', bw.to.x, 0.5);
        w.fx.emit('dust', bw.to.x, bw.to.floor + 0.1, { n: 18, spread: 0.4, speed: 3, vy: 2, color: this.land.sandCol, life: 0.8 });
      }
      return;
    }
    this.holeHintT -= dt;
    for (const h of this.holes) {
      if (Math.abs(p.x - h.x) > 0.7 || !L.grounded || p.hooked) continue;
      if (this.holeHintT <= 0) { this.holeHintT = 3; this.host.hint(w.game.input.touchMode ? 'A BURROW: STICK DOWN TO DIG IN' : 'A BURROW: PRESS S / DOWN TO DIG IN', 2.5); }
      if (ax.y < -0.6) {
        const to = this.holes.find((o) => o.x === h.to)!;
        this.burrow = { from: h, to, t: 0, was: p.hooked };
        p.obj.visible = false;
        p.hooked = true;
        w.sfx('gloop1', h.x, 0.6); w.sfx('squish', h.x, 0.4, 0.7);
        w.fx.emit('dust', h.x, h.floor + 0.1, { n: 14, spread: 0.4, speed: 2.4, vy: 1.5, color: this.land.sandCol, life: 0.7 });
        break;
      }
    }
  }

  private castleLoot(c: Castle) {
    const r: Reward[] = [{ kind: 'pearl', value: c.plan.big ? 3 : 1 }, { kind: 'pearl', value: 1 }];
    if (this.rng.chance(c.plan.big ? 0.8 : 0.35)) r.push({ kind: 'item', id: this.rng.pick(['seashell', 'seashell', 'seaGlass', 'sunHat', 'kelpWrap', 'jellySprings', 'sandDollar']) });
    if (this.rng.chance(0.25)) r.push({ kind: 'heart', value: 1 });
    this.host.rewards(r, c.x, c.y + 0.8);
    // sometimes the garrison comes out swinging
    if (this.rng.chance(c.plan.big ? 0.7 : 0.3) && !this.host.fighting()) setTimeout(() => { if (this.alive) this.host.spawn('crab', c.x + 0.8, c.floorY + 0.5); }, 500);
  }

  private takeBottle(b: Bottle) {
    const w = this.w;
    b.plan.taken = true;
    b.obj?.removeFromParent(); b.obj = null;
    w.sfx('pickup_sparkle1', b.plan.x, 0.6); w.sfx('k_glass', b.plan.x, 0.5);
    callout(w, 'A MESSAGE!', b.plan.x, b.floor + 1.5, 'gold', 0.42);
    this.host.note('MESSAGE IN A BOTTLE', NOTES[b.plan.id % NOTES.length]);
    this.markX(b);
  }
  private markX(b: Bottle) {
    const g = new THREE.Group();
    const m = new THREE.MeshStandardMaterial({ color: '#e02a1a', roughness: 0.7, emissive: '#5a0800', emissiveIntensity: 0.5 });
    this.mats.push(m);
    const bar = new THREE.BoxGeometry(0.8, 0.14, 0.06); this.geos.push(bar);
    for (const s of [-1, 1]) { const q = new THREE.Mesh(bar, m); q.rotation.z = s * Math.PI / 4; g.add(q); }
    const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 5), new THREE.MeshStandardMaterial({ color: '#8a6040', roughness: 0.9 }));
    stake.position.y = -0.35; g.add(stake);
    this.geos.push(stake.geometry); this.mats.push(stake.material as THREE.Material);
    g.position.set(b.plan.dig, b.digFloor + 0.6, 0.6);
    this.group.add(g);
    b.x = g;
  }
  private dig(b: Bottle) {
    const w = this.w;
    b.plan.dug = true;
    b.x?.removeFromParent(); b.x = null;
    w.sfx('gloop1', b.plan.dig, 0.8); w.sfx('treasure1', b.plan.dig, 0.6);
    w.game.addShake(0.25);
    w.fx.emit('dust', b.plan.dig, b.digFloor + 0.2, { n: 30, spread: 0.6, speed: 4, vy: 3, color: this.land.sandCol, life: 1.1 });
    callout(w, 'TREASURE!', b.plan.dig, b.digFloor + 2, 'gold', 0.55);
    this.host.dropChest(b.plan.dig, b.digFloor + 0.5);
  }

  dispose() {
    this.alive = false;
    const p = this.p;
    if (this.burrow) { p.obj.visible = true; p.hooked = this.burrow.was; this.burrow = null; }
    for (const pad of this.pads) pad.jelly?.dispose();
    for (const c of this.clams) c.arc.dispose();
    this.group.removeFromParent();
    for (const m of this.mats) m.dispose();
    for (const g of this.geos) g.dispose();
    this.quickTex.dispose();
  }
}

/** a churning quicksand swirl (a little canvas page, nearest-filtered) */
function quickTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c49a5c'; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 260; i++) {
    const a = i * 0.21, r = (i / 260) * 30;
    g.fillStyle = i % 3 ? '#8a6436' : '#a87e48';
    g.fillRect(32 + Math.cos(a) * r, 32 + Math.sin(a) * r, 3, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
