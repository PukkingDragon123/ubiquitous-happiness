// v8f H10 GRAVEYARD BOSS — THE INK QUEEN, Widow of the Wrecks: a giant octopus that nests in the ship graveyard.
// Lofted from scratch (src/gfx/loft.ts): a wrinkled, warty mantle with pale blotches, two bulging gold eyes with bar
// pupils and heavy brows, a siphon, a web, and eight arms of nine tapering segments each with paired suckers down the
// underside (cream rings painted and modelled), all on hand-placed pixel pages. Every arm is a jointed chain that
// curls and waves; the striking arm is solved as a single bending arc to reach its target.
//
//   P1  SLAM   (white) an arm rears over you (a ring marks it) and comes down: parry it and the arm recoils, she
//              staggers; whiffed, it lies on the sand a moment
//       SWEEP  (red) an arm draws back low and sweeps the seabed: swim up over it
//       BEAK   (white) close in, she lunges with the beak
//       INK    the arena goes black for a few seconds; three ink pellets arc at you (parry them back), and she moves
//   P2  the wreck groans (timbers fall); + GRID (red): arms burst out of the seabed in a fixed pattern, every other
//       column, then the other columns: stand in a gap, then step into the next; + GRAB (red): an arm lunges along a
//       line; caught, you are dragged to the beak (hit her to break free)
//   P3  + CAMO: she fades into the dark (only the eyes glow), then strikes from wherever she ends up; double grids
import * as THREE from 'three';
import type { World, Entity, DamageKind } from '../game/types';
import type { Arena } from '../combat/types';
import type { MoveDef } from '../combat/core';
import { BossBase } from './base';
import { AimLine, dangerZone, glint } from '../combat/telegraph';
import { callout } from '../combat/feel';
import { kitMat } from '../humans/diveGear';
import { band } from '../humans/fabric';
import { Loft, ring, usFor, FULL, type V3, type Reg } from '../gfx/loft';
import { Dart, Eruption, Veil, rubbleRain } from './hazards';
import { clamp, damp, segDist } from '../core/math';

type RGB = [number, number, number];
// ------------------------------------------------------------------ the pixel pages (hand-placed, no noise)
const SK: RGB[] = [[52, 14, 30], [92, 26, 46], [138, 44, 58], [182, 72, 70], [222, 118, 96], [246, 176, 140]];
/** mantle page 64 x 64: x round the body (top at 0 / 63), y along it (head -> mantle tip) */
const skinMat = () => kitMat('iqSkin', 64, 64, (x, y) => {
  const top = Math.cos((x / 64) * Math.PI * 2);
  let k = top > 0.6 ? 3 : top > 0 ? 2 : top > -0.6 ? 2 : 1;
  if (top > 0.85) k = 4;
  // pale blotches (a staggered lattice) and warts (lit top-left pixel)
  const ox = (Math.floor(y / 9) % 2) * 5, bx = (x + ox) % 10, by = y % 9;
  if (bx >= 3 && bx <= 6 && by >= 3 && by <= 5 && top > -0.3) k = Math.min(5, k + 1);
  if ((x * 3 + y * 7) % 13 === 0) return SK[Math.min(5, k + 2)];
  if ((x * 3 + y * 7) % 13 === 1) return SK[Math.max(0, k - 1)];
  // wrinkle grooves round the mantle
  if (y % 11 === 0 && y > 10) k = Math.max(0, k - 1);
  return band(SK[k], 1, x, y);
}, { rough: 0.75 });
/** arm page 32 x 32: x round the arm (top at 0 / 31, underside at 16), y along it */
const armMat = () => kitMat('iqArm', 32, 32, (x, y) => {
  const under = Math.abs(x - 16) < 6;
  if (under) {
    // sucker rings: cream discs with a dark pit, two rows
    const sy = y % 6, sx = (x - 10) % 6;
    if (sy >= 1 && sy <= 4 && sx >= 1 && sx <= 4) return (sy === 2 || sy === 3) && (sx === 2 || sx === 3) ? [120, 60, 60] : [244, 214, 190];
    return [222, 170, 150];
  }
  const top = Math.cos((x / 32) * Math.PI * 2);
  let k = top > 0.5 ? 3 : 2;
  if ((x + y * 2) % 9 === 0) k = 4;
  if (Math.abs(x - 10) < 1 || Math.abs(x - 22) < 1) k = 1;
  return band(SK[k], 1, x, y);
}, { rough: 0.7 });
const eyeMat = () => kitMat('iqEye', 16, 16, (x, y) => {
  const dx = x - 7.5, dy = y - 7.5, d = Math.hypot(dx, dy);
  if (Math.abs(dy) < 1.5 && Math.abs(dx) < 5) return [10, 6, 10];          // the bar pupil
  if (d < 6) return d < 3 ? [255, 214, 80] : [232, 170, 40];
  return [150, 50, 60];
}, { rough: 0.25, emissive: 0.4 });

const N_SEG = 9, SEG_L = 0.44;
const segR = (i: number, t: number) => 0.24 * Math.pow(1 - (i + t) / (N_SEG + 0.4), 0.85) + 0.025;
const geoCache: THREE.BufferGeometry[] = [];
/** one arm segment along +x (0..SEG_L), tapering; a pair of modelled suckers on its underside */
function segGeo(i: number): THREE.BufferGeometry {
  if (geoCache[i]) return geoCache[i];
  const L = new Loft();
  const ov = 0.06;
  L.tube([[-ov, 0, 0], [SEG_L * 0.5, 0, 0], [SEG_L + 0.01, 0, 0]], (t) => segR(i, t), 7, FULL, 0, { capStart: i === 0, capEnd: i === N_SEG - 1 });
  const r = segR(i, 0.5);
  for (const f of [0.28, 0.72]) {
    const c: V3 = [SEG_L * f, -r * 0.82, 0];
    L.tube([c, [c[0], c[1] - r * 0.22, 0]], () => r * 0.32, 6, { x: 0.4, y: 0.1, w: 0.2, h: 0.1 }, 0, { capEnd: true });
  }
  return (geoCache[i] = L.build());
}

interface Arm { root: THREE.Group; segs: THREE.Group[]; base: number; spread: number; ph: number; curl: number; wave: number; reach: number; target: { x: number; y: number } | null }

const M: Record<string, MoveDef> = {
  slam: { id: 'slam', windup: 0.85, active: 0.2, recover: 0.9, dmg: 1.5, kind: 'crush', knock: 8, tellAt: 0.3 },
  sweep: { id: 'sweep', windup: 0.85, active: 0.55, recover: 0.8, dmg: 1.5, unblockable: true, kind: 'crush', knock: 8, tellAt: 0.4 },
  beak: { id: 'beak', windup: 0.55, active: 0.16, recover: 0.75, dmg: 1.5, kind: 'bite', knock: 7, tellAt: 0.28 },
  ink: { id: 'ink', windup: 0.6, active: 2.6, recover: 0.5, dmg: 0.5, tell: 'none' },
  grid: { id: 'grid', windup: 0.6, active: 2.4, recover: 0.8, dmg: 1.5, unblockable: true, tell: 'none', hyper: true },
  grab: { id: 'grab', windup: 0.85, active: 0.35, recover: 1.0, dmg: 1, unblockable: true, kind: 'crush', tellAt: 0.38 },
  camo: { id: 'camo', windup: 0.5, active: 3.0, recover: 0.2, dmg: 0, tell: 'none' },
};

export class InkQueen extends BossBase {
  cycles = [
    ['slam', 'sweep', 'beak|slam', 'ink', 'slam', 'sweep|beak'],
    ['grid', 'slam', 'grab', 'sweep', 'ink', 'beak|grid'],
    ['camo', 'grid', 'grab', 'slam', 'sweep', 'grid', 'ink', 'beak|slam'],
  ];
  moves = M;
  loot = ['inkQueenSac'];
  private pivot = new THREE.Group();
  private bodyG = new THREE.Group();
  private mantle: THREE.Group;
  private arms: Arm[] = [];
  private floorArms: Arm[] = [];
  private mats: THREE.MeshStandardMaterial[] = [];
  private eyes: THREE.Mesh[] = [];
  private yaw = 0; private breathe = 0;
  private line: AimLine;
  private striker = 0;
  private tgt = { x: 0, y: 0 };
  private grids: Eruption[] = [];
  private hold = 0;
  private camo = 0; private camoT = 0; private dark = 0;
  private veil: Veil | null = null;
  private home = { x: 0, y: 0 };
  constructor(arena: Arena, w: World) {
    super('inkQueen', arena, { name: 'THE INK QUEEN', title: 'Widow of the Wrecks', hp: 145, poise: 120, r: 1.35, y: arena.floor + 3.6 });
    this.line = new AimLine(w.scene);
    this.mantle = new THREE.Group();
    this.build();
    this.obj.add(this.pivot);
    this.home.x = this.x; this.home.y = this.y;
    this.branchR = 4;
  }

  private build() {
    const S = (skinMat() as THREE.MeshStandardMaterial).clone(), A = (armMat() as THREE.MeshStandardMaterial).clone();
    S.emissive = new THREE.Color(0, 0, 0); A.emissive = new THREE.Color(0, 0, 0);
    this.mats.push(S, A);
    const mk = (g: THREE.BufferGeometry, m: THREE.Material) => { const me = new THREE.Mesh(g, m); me.castShadow = true; return me; };
    // ---- the mantle: a big wrinkled sack rising up and back from the head
    {
      const L = new Loft(), NA = 18, NR = 14;
      const rings = [];
      for (let i = 1; i < NR; i++) {
        const f = i / NR;
        // the axis curves from the head (0, 0) up and back to the tip (-1.4, 2.2)
        const ax: V3 = [-1.5 * f * f, 0.3 + 2.0 * f, 0];
        const rr = 1.05 * Math.pow(Math.sin(Math.PI * Math.min(1, f * 0.95 + 0.05)), 0.55) * (1 + 0.12 * Math.sin(f * 9));
        rings.push({ pts: ring(ax, [0, 0, 1], [1, 0.25 - f * 0.6, 0], rr, rr * 0.92, rr * 0.88, NA, 2.1, (th) => 0.035 * Math.sin(th * 7 + f * 11)), v: f });
      }
      L.loft(rings, usFor(NA), FULL, 0, { start: [0.05, 0.1, 0], end: [-1.55, 2.3, 0] });
      this.mantle.add(mk(L.build(), S));
    }
    // ---- the head: a broad dome under the mantle, eye turrets with brows, the siphon
    {
      const L = new Loft(), NA = 16;
      const rings = [];
      for (let i = 1; i < 9; i++) { const f = i / 9, w = 0.95 * Math.pow(Math.sin(Math.PI * f), 0.6); rings.push({ pts: ring([0.6 - f * 1.3, -0.2 + Math.sin(f * Math.PI) * 0.12, 0], [0, 0, 1], [0, 1, 0], w, w * 0.75, w * 0.6, NA, 2), v: f }); }
      L.loft(rings, usFor(NA), FULL, 0, { start: [0.65, -0.2, 0], end: [-0.72, -0.2, 0] });
      for (const side of [1, -1]) {
        // eye turret, brow ridge (two horns of skin)
        L.tube([[0.25, 0.2, side * 0.5], [0.3, 0.5, side * 0.62], [0.32, 0.62, side * 0.6]], (t) => 0.28 - t * 0.08, 8, FULL, 0, { capEnd: true });
        L.tube([[0.15, 0.62, side * 0.55], [0.35, 0.86, side * 0.6], [0.5, 0.96, side * 0.5]], (t) => 0.09 * (1 - t) + 0.015, 5, FULL, 0, { capEnd: true, capStart: true });
      }
      // the siphon on the near side
      L.tube([[-0.2, -0.3, 0.6], [-0.5, -0.4, 0.75], [-0.75, -0.42, 0.78]], (t) => 0.14 - t * 0.04, 7, FULL, 0, { capStart: true });
      this.bodyG.add(mk(L.build(), S));
      const E = eyeMat();
      for (const side of [1, -1]) { const e = mk(new THREE.IcosahedronGeometry(0.2, 1), E); e.position.set(0.42, 0.56, side * 0.72); e.rotation.y = side * 0.6; this.bodyG.add(e); this.eyes.push(e); }
    }
    // ---- the web between the arm roots (a skirt)
    {
      const L = new Loft(), NA = 16;
      const rings = [];
      for (let i = 0; i < 4; i++) { const f = i / 3, w = 0.9 + f * 0.25; rings.push({ pts: ring([0, -0.5 - f * 0.45, 0], [0, 0, 1], [1, 0, 0], w, w * 0.9, w * 0.9, NA, 2, (th) => -0.15 * f * Math.abs(Math.sin(th * 4))), v: f }); }
      L.loft(rings, usFor(NA), { x: 0, y: 0, w: 1, h: 1 }, 0, { start: [0, -0.45, 0] });
      this.bodyG.add(mk(L.build(), A));
    }
    this.bodyG.add(this.mantle);
    // ---- eight arms: four in front of the body, four behind, fanned round the base
    for (let k = 0; k < 8; k++) {
      const front = k < 4, j = k % 4;
      const arm = this.makeArm(A, (j - 1.5) * 0.5 + (front ? 0 : 0.25), front ? 0.5 + j * 0.15 : -0.5 - j * 0.15, k * 1.3);
      arm.root.position.set(0.1 - j * 0.15, -0.75, front ? 0.35 : -0.35);
      this.bodyG.add(arm.root);
      this.arms.push(arm);
    }
    // the arms that burst out of the seabed for the grid (world space, hidden until used)
    for (let k = 0; k < 6; k++) { const a = this.makeArm(A, 0, 0, k * 2.1); a.root.visible = false; this.floorArms.push(a); }
    this.pivot.add(this.bodyG);
  }
  private makeArm(mat: THREE.Material, base: number, spread: number, ph: number): Arm {
    const root = new THREE.Group();
    const segs: THREE.Group[] = [];
    let parent: THREE.Object3D = root;
    for (let i = 0; i < N_SEG; i++) {
      const g = new THREE.Group();
      if (i > 0) g.position.x = SEG_L;
      const m = new THREE.Mesh(segGeo(i), mat); m.castShadow = true;
      g.add(m); parent.add(g); segs.push(g); parent = g;
    }
    return { root, segs, base, spread, ph, curl: 0.15, wave: 0.12, reach: 0, target: null };
  }
  /** pose an arm: root angle, per-segment curl and travelling wave */
  private poseArm(a: Arm, t: number, rootAng: number, curl: number, wave: number, rate = 2.2) {
    a.root.rotation.set(0, a.spread, rootAng);
    for (let i = 0; i < a.segs.length; i++) a.segs[i].rotation.z = curl * (0.4 + i * 0.12) / N_SEG * 2 + Math.sin(t * rate + a.ph + i * 0.7) * wave * (0.3 + i * 0.1);
  }
  /** reach an arm's tip to a point in the body's local frame: one bending arc (total curl th) whose chord fits */
  private reachArm(a: Arm, lx: number, ly: number, bend = 1) {
    const d = Math.hypot(lx, ly), Lt = SEG_L * N_SEG;
    const want = clamp(d / Lt, 0.25, 0.999);
    // chord of a circular arc of total angle th: L * sin(th/2) / (th/2) = d  ->  solve th
    let th = 0.01;
    for (let it = 0; it < 18; it++) { const h = th / 2, f = Math.sin(h) / h - want, df = (h * Math.cos(h) - Math.sin(h)) / (h * h) / 2; th = clamp(th - f / (df || -1e-3), 0.01, 5.5); }
    th *= bend;
    const ang = Math.atan2(ly, lx) - th / 2;
    a.root.rotation.set(0, a.spread * 0.3, ang);
    for (let i = 0; i < a.segs.length; i++) a.segs[i].rotation.z = i === 0 ? th / N_SEG / 2 : th / N_SEG;
  }
  /** a world point -> the body group's local frame (the body is flipped with the facing) */
  private toLocal(x: number, y: number) { const s = this.bodyG.scale.x; return { x: ((x - this.x) * this.facing) / s, y: (y - this.y) / s }; }
  /** an arm's tip in the world */
  private tipOf(a: Arm) { const v = new THREE.Vector3(SEG_L, 0, 0); a.segs[a.segs.length - 1].localToWorld(v); return { x: v.x, y: v.y }; }

  head() { return { x: this.x, y: this.y + 1.4 }; }
  protected tellPoint() {
    const c = this.core;
    if (c.is('slam') || c.is('sweep') || c.is('grab')) { const a = this.arms[this.striker]; return this.tipOf(a); }
    return { x: this.x + this.facing * 0.6, y: this.y + 0.6 };
  }
  protected want(id: string, w: World) {
    const p = w.player, d = Math.hypot(p.x - this.x, p.y - this.y);
    if (id === 'beak') return d < 3.4;
    if (id === 'slam' || id === 'grab') return d < 7.5;
    if (id === 'sweep') return Math.abs(p.x - this.x) < 7.5;
    return true;
  }
  protected approach(dt: number, w: World, next: string) {
    const p = w.player, a = this.arena;
    const want = next === 'beak' ? 1.8 : next === 'grid' || next === 'ink' ? 6 : 4.2;
    const side = Math.sign(this.x - p.x) || 1;
    const tx = clamp(p.x + side * want, a.x0 + 2.4, a.x1 - 2.4), ty = clamp(p.y + 0.8, a.floor + 2.6, a.top - 2.6);
    this.vx = damp(this.vx, clamp((tx - this.x) * 1.4, -3.2, 3.2), 2, dt);
    this.vy = damp(this.vy, clamp((ty - this.y) * 1.4, -2.5, 2.5), 2, dt);
    this.x += this.vx * dt; this.y += this.vy * dt;
    this.keepIn();
  }
  private keepIn() { const a = this.arena; this.x = clamp(this.x, a.x0 + 2, a.x1 - 2); this.y = clamp(this.y, a.floor + 2.2, a.top - 2.2); }
  protected started(w: World, m: MoveDef) {
    const p = w.player;
    this.striker = p.y < this.y ? (Math.random() < 0.5 ? 0 : 1) : 2;
    this.tgt.x = p.x; this.tgt.y = p.y;
    if (m.id === 'ink') { w.sfx('gloop', this.x, 0.9, 0.5); callout(w, 'INK', this.x, this.y + 2.6, 'danger', 0.36); }
    if (m.id === 'grid') { w.sfx('uw_rumble', this.x, 0.9, 0.7); w.game.addShake(0.15); this.grids = []; }
    if (m.id === 'camo') { w.sfx('heartbeat', this.x, 0.8, 0.8); }
  }
  protected run(dt: number, w: World) {
    const c = this.core, m = c.move!, p = w.player, ph = c.phase, k = c.k, a = this.arena;
    this.line.hide();
    const arm = this.arms[this.striker];
    switch (m.id) {
      case 'slam': {
        if (ph === 'windup') {
          if (k < 0.7) { this.tgt.x = p.x; this.tgt.y = Math.max(p.y, a.floor + 0.6); }
          if (c.justEntered('windup') || (k > 0.68 && k - dt / (m.windup / c.speed) <= 0.68)) dangerZone(w, this.tgt.x, this.tgt.y, 1.1, 0.5, false);
          // the arm rears up over the target
          const l = this.toLocal(this.tgt.x, this.tgt.y + 3.2 - k * 0.4);
          this.reachArm(arm, l.x, l.y, 1.2);
        } else if (ph === 'active') {
          const l = this.toLocal(this.tgt.x, this.tgt.y);
          this.reachArm(arm, l.x, l.y, 1.0 + (1 - c.k) * 0.4);
          if (c.justEntered('active')) { w.sfx('rope_snap', this.x, 0.9, 0.7); }
          const t = this.tipOf(arm);
          if (!c.landed && Math.hypot(p.x - t.x, p.y - t.y) < 1.2 + p.r) { const r = c.strike(w, { x: t.x, y: t.y + 0.6 }); if (r === 'parried') callout(w, 'ARM PINNED', t.x, t.y + 1, 'gold', 0.4); }
          if (c.k > 0.9 && c.t - dt < m.active * 0.9) { w.fx.silt(t.x, a.floor, 10); w.game.addShake(0.2); w.sfx('thud_heavy', t.x, 0.7, 0.9); }
        } else { const l = this.toLocal(this.tgt.x, a.floor + 0.3); this.reachArm(arm, l.x, l.y, 0.9 + c.k * 0.3); }
        break;
      }
      case 'sweep': {
        const dir = Math.sign(p.x - this.x) || this.facing;
        if (ph === 'windup') {
          const l = this.toLocal(this.x - dir * 2.5, a.floor + 1.2);
          this.reachArm(arm, l.x, l.y, 1.4);
          if (Math.floor(c.t * 12) % 2) this.flashArm(0.6);
        } else if (ph === 'active') {
          // the arm's tip runs along the seabed from behind her to far in front
          const sx = this.x - dir * 2 + dir * c.k * 9;
          const l = this.toLocal(sx, a.floor + 0.5);
          this.reachArm(arm, l.x, l.y, 1.1);
          if (c.justEntered('active')) w.sfx('swish_c', this.x, 1, 0.5);
          if (Math.random() < dt * 30) w.fx.silt(sx, a.floor, 2);
          if (!c.landed && Math.abs(p.x - sx) < 1.3 + p.r && p.y < a.floor + 2.4) c.strike(w, { x: sx, y: a.floor });
        }
        break;
      }
      case 'beak': {
        if (ph === 'windup') { this.vx = damp(this.vx, -Math.sign(p.x - this.x) * 1.5, 4, dt); this.x += this.vx * dt; }
        else if (ph === 'active') {
          const dx = p.x - this.x, dy = p.y - this.y, l = Math.hypot(dx, dy) || 1;
          this.x += (dx / l) * 14 * dt; this.y += (dy / l) * 14 * dt; this.keepIn();
          if (c.justEntered('active')) w.sfx('chomp', this.x, 1, 0.6);
          if (!c.landed && l < 1.7 + p.r) c.strike(w, { x: this.x, y: this.y });
        }
        break;
      }
      case 'ink': {
        if (ph === 'windup') { this.breathe = k; }
        if (c.justEntered('active')) {
          this.veil = new Veil(m.active + 0.8, [0.02, 0.0, 0.04], 0.82, 0.25); w.add(this.veil);
          for (let i = 0; i < 26; i++) w.fx.emit('silt', this.x + (Math.random() - 0.5) * 3, this.y + (Math.random() - 0.5) * 2, { n: 1, speed: 3, life: 2.2, size: 1.2, size1: 3, color: new THREE.Color('#120818'), alpha: 0.85, drag: 1.5 });
          w.sfx('flood_rush', this.x, 0.6, 1.4);
        }
        if (ph === 'active') {
          // three pellets at 0.5 s intervals (each with a glint), then she slips to the other side of you
          for (const tt of [0.4, 0.9, 1.4]) if (c.t >= tt && c.t - dt < tt) {
            const sx = this.x + this.facing * 0.6, sy = this.y + 0.2, dx = p.x - sx, dy = p.y - sy, l = Math.hypot(dx, dy) || 1;
            glint(w, sx, sy, { size: 0.8 });
            w.add(new Dart(sx, sy, (dx / l) * 8, (dy / l) * 8 + 2, 1 * c.dmgMul, this, inkBall(), { gravity: 3, kind: 'bite', arena: a, trail: '#3a1a48' }));
          }
          if (c.t > 1.8) { const tx = clamp(p.x + (this.x < p.x ? 5 : -5), a.x0 + 2.5, a.x1 - 2.5); this.x = damp(this.x, tx, 3, dt); }
        }
        break;
      }
      case 'grid': this.runGrid(dt, w); break;
      case 'grab': {
        if (ph === 'windup') {
          if (k < 0.75) { this.tgt.x = p.x; this.tgt.y = p.y; }
          const t = this.tipOf(arm);
          this.line.show(t.x, t.y, this.tgt.x, this.tgt.y, k, w.time);
          const l = this.toLocal(this.x + this.facing * 1.5, this.y + 1.5);
          this.reachArm(arm, l.x, l.y, 1.6);
        } else if (ph === 'active') {
          const l = this.toLocal(this.tgt.x, this.tgt.y);
          this.reachArm(arm, l.x, l.y, 0.6);
          const t = this.tipOf(arm);
          if (!c.landed && segDist(p.x, p.y, this.x, this.y, t.x, t.y).d < 0.8 + p.r) {
            const r = c.strike(w, { x: t.x, y: t.y });
            if (r === 'hit') { this.hold = 1.6; p.hooked = true; (p as unknown as { grabbedBy: Entity | null }).grabbedBy = this; callout(w, 'GRABBED', p.x, p.y + 1, 'danger', 0.45); }
          }
        }
        break;
      }
      case 'camo': {
        if (ph === 'windup') this.camoT = 1;
        if (ph === 'active') {
          // she drifts to a new spot unseen, then the next move comes from there
          const tx = clamp(p.x + Math.cos(c.t * 1.3) * 5, a.x0 + 2.5, a.x1 - 2.5), ty = clamp(p.y + 1.5, a.floor + 2.4, a.top - 2.4);
          this.x = damp(this.x, tx, 1.5, dt); this.y = damp(this.y, ty, 1.5, dt);
          if (c.k > 0.98) { this.camoT = 0; this.queued = 'slam'; this.cd = 0; }
        }
        break;
      }
    }
    // the hold: dragged to the beak, crushed; enough damage (a stagger) breaks it
    if (this.hold > 0) {
      this.hold -= dt;
      const pl = p as unknown as { applyForce?(x: number, y: number): void };
      const bx = this.x + this.facing * 0.8, by = this.y - 0.2;
      pl.applyForce?.((bx - p.x) * 40 - p.vx * 6, (by - p.y) * 40 - p.vy * 6);
      if (Math.random() < dt * 3) w.hurtPlayer(0.5 * this.core.dmgMul, this.x, this.y, 'crush');
      if (this.hold <= 0 || this.core.phase === 'stagger' || this.state !== 'fight') { this.hold = 0; p.hooked = false; p.push(this.facing * 7, 4); }
    }
  }
  private runGrid(dt: number, w: World) {
    const c = this.core, ph = c.phase, a = this.arena;
    if (ph === 'windup') return;
    if (c.justEntered('active')) {
      // columns every 3 m: the even ones, then the odd ones (P3: then the even ones again)
      const xs: number[] = [];
      for (let x = a.x0 + 2; x < a.x1 - 1.5; x += 3) xs.push(x);
      const waves = this.phase >= 3 ? [0, 1, 0] : [0, 1];
      waves.forEach((par, wi) => xs.forEach((x, i) => { if (i % 2 !== par) return; const e = new Eruption(x, a.floor, this, { dmg: 1.5 * c.dmgMul, delay: 0.9 + wi * 0.85, dur: 0.55, h: 5, w: 1.5, bubbles: true, sound: i < 2 }, w); w.add(e); this.grids.push(e); }));
    }
    // the floor arms ride the live eruptions
    void dt;
  }
  private flashArm(k: number) { this.mats[1].emissive.setRGB(k, k * 0.12, k * 0.08); }
  protected staggerPose(dt: number) { this.vy = damp(this.vy, -0.8, 3, dt); this.y += this.vy * dt; this.keepIn(); this.line.hide(); this.camoT = 0; }
  protected idlePose(dt: number) { this.y += Math.sin(this.st * 1.1) * dt * 0.2; }
  protected introPose(dt: number, w: World, k: number) {
    // she unfurls from the wreck: arms spread wide, then curl in, the eyes flare
    this.camoT = 1 - clamp(k * 1.6, 0, 1);
    this.facing = w.player.x >= this.x ? 1 : -1;
    if (k > 0.5 && k < 0.52) { for (const e of this.eyes) { const v = new THREE.Vector3(); e.getWorldPosition(v); glint(w, v.x, v.y, { size: 0.7, sound: false }); } w.sfx('boss_growl', this.x, 0.6, 0.6); }
    void dt;
  }
  protected transitionPose(dt: number, w: World, k: number) { this.introPose(dt, w, Math.max(0.6, k)); this.line.hide(); if (this.hold > 0) { this.hold = 0; w.player.hooked = false; } }
  protected dyingPose(dt: number, _w: World, k: number) { this.y = damp(this.y, this.arena.floor + 1.2, 0.8, dt); this.camoT = 0; this.line.hide(); void k; }
  protected onPhase(w: World, n: number) {
    if (n === 2) { this.core.speed = 1.1; rubbleRain(w, this.arena, this, 7, { avoidX: w.player.x + 3, dmg: 1 }); w.sfx('creak', this.x, 0.8, 0.6); callout(w, 'THE WRECK GROANS', w.player.x, w.player.y + 1.5, 'danger', 0.4); }
    if (n === 3) { this.core.speed = 1.22; this.core.dmgMul = 1.2; this.dark = 0.35; }
  }
  protected contactCircles() { return this.camo > 0.6 ? [] : [{ x: this.x, y: this.y, r: 1.1 }, { x: this.x - this.facing * 0.9, y: this.y + 1.5, r: 0.9 }]; }
  hit(dmg: number, dx: number, dy: number, w: World, src: Entity | null, kind?: DamageKind): boolean {
    const ok = super.hit(dmg, dx, dy, w, src, kind);
    if (ok) { for (const m of this.mats) m.emissive.setRGB(1, 1, 1); if (this.camoT > 0) { this.camoT = 0; callout(w, 'FOUND HER', this.x, this.y + 2, 'gold', 0.36); } }
    return ok;
  }
  protected place(dt: number, w: World) {
    const p = w.player, t = this.st;
    if (!this.core.attacking || this.core.phase === 'windup' && this.core.k < 0.5) this.facing = p.x >= this.x ? 1 : -1;
    this.yaw = damp(this.yaw, this.facing > 0 ? 0 : Math.PI, 5, dt);
    this.breathe = damp(this.breathe, 0, 2, dt);
    this.camo = damp(this.camo, this.camoT, 3, dt);
    this.obj.position.set(this.x, this.y, -0.6);
    this.pivot.rotation.set(0, this.yaw, 0);
    this.bodyG.scale.setScalar(1);
    // the mantle breathes; the idle arms curl and wave (the striking arm is posed by run())
    const br = 1 + Math.sin(t * 1.6) * 0.04 + this.breathe * 0.15;
    this.mantle.scale.set(br, br, br);
    this.mantle.rotation.z = Math.sin(t * 0.8) * 0.06;
    const busy = this.core.attacking && (this.core.is('slam') || this.core.is('sweep') || this.core.is('grab'));
    for (const [i, a] of this.arms.entries()) {
      if (busy && i === this.striker) continue;
      const curl = this.state === 'dying' || this.state === 'dead' ? 2.5 : this.core.phase === 'stagger' ? 3 : 1.6 + Math.sin(t * 0.7 + i) * 0.4;
      this.poseArm(a, t, -Math.PI / 2 + a.base * 0.9 + (i < 4 ? 0.25 : -0.1), curl, 0.18);
    }
    // floor arms: one per live grid column
    const live = this.grids.filter((e) => e.alive);
    this.grids = live;
    for (const [i, a] of this.floorArms.entries()) {
      const e = live.filter((q) => q.k > 0.01)[i];
      if (!e) { a.root.visible = false; continue; }
      if (a.root.parent !== this.obj.parent && this.obj.parent) this.obj.parent.add(a.root);
      a.root.visible = true;
      a.root.position.set(e.x, this.arena.floor - 0.3, -0.2);
      a.root.scale.setScalar(0.3 + e.k * 0.95);
      this.poseArm(a, t * 2, Math.PI / 2, 0.6, 0.35, 5);
    }
    // the hidden queen: dark skin, only the eyes; P3's gloom
    const vis = 1 - this.camo * 0.82;
    for (const m of this.mats) m.color.setScalar(vis);
    for (const e of this.eyes) (e.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.4 + this.camo * 2;
    const f = Math.max(this.core.hitFlash * 0.8, this.flash * 0.6);
    const red = this.core.phase === 'windup' && !!this.core.move?.unblockable && Math.floor(this.core.t * 12) % 2 === 0;
    this.mats[0].emissive.setRGB(f, f, f);
    if (!red) this.mats[1].emissive.setRGB(f, f, f); else this.flashArm(0.6);
    if (this.dark > 0 && this.state === 'fight' && Math.random() < dt * 0.2) w.add(new Veil(2.5, [0.02, 0, 0.04], this.dark, 0.8));
    if (this.state === 'dead' || this.state === 'dying') { this.line.hide(); for (const a of this.floorArms) a.root.visible = false; }
  }
  dispose(w?: World) {
    super.dispose(w); this.line.dispose();
    for (const a of this.floorArms) a.root.removeFromParent();
    for (const m of this.mats) m.dispose();
    if (this.veil) this.veil.alive = false;
    if (this.hold > 0 && w) w.player.hooked = false;
  }
}

let inkGeo: THREE.BufferGeometry | null = null;
function inkBall(): THREE.Object3D {
  inkGeo ??= new THREE.IcosahedronGeometry(0.3, 1);
  return new THREE.Mesh(inkGeo, new THREE.MeshStandardMaterial({ color: '#1a0a22', emissive: '#2a0a3a', roughness: 0.3, flatShading: true }));
}
void (null as unknown as Reg);
