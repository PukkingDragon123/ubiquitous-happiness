// v8g (U10) the HUD PORTRAIT: our blobfish (a live BlobModel wearing the run's current hat) floating over the
// top-left roundel, idly bobbing and breathing, lit and inked like the game (banded cel light via pixelShade, the
// stage's ink hull), and REACTING to everything the HUD reads:
//   a hit          a flinch (squash spring + soft-body jiggle), a wince, a red flash and tears flying off
//   1 mask left    pale (washed-out skin), bruised, a plaster on the head, scared, trembling
//   low ENERGY     panting (quick breaths, mouth open), sweat running off
//   full ENERGY    cool and steady (the HUD draws the sparks round the coil and the roundel)
//   on land        drying: the skin dulls toward sand, cracks spread over it, a frown, a little shrivel
//   a heal         a happy wiggle, a pink glow, a cheer       a pickup: a smaller wiggle and a grin
//   dead           flopped over, flat, eyes shut, greyed
//
//   const p = new Portrait();  stage.put(p.root, x, y, z); p.root.scale.setScalar(px per unit)
//   p.hurt(masks) / p.heal() / p.happy();  p.update(dt, { masks, maxMasks, energy, dry, land, hat })
import * as THREE from 'three';
import { BlobModel } from '../../player/blobModel';
import type { HatId } from '../../player/gear';
import { bodyPoint } from '../../player/blobShape';
import { retro } from '../../gfx/retro';
import { inkHull } from '../../gfx/ink';
import { pixelShade } from './pixtex';

export interface PortraitState {
  /** health in masks (0 = dead) */
  masks: number; maxMasks: number;
  /** 0..1 ENERGY (undefined: not shown) */
  energy?: number;
  /** the beach's wetness 1 (wet) .. 0 (dried out); null: not on a beach */
  dry?: number | null;
  /** out of the water now */
  land?: boolean;
  /** the hat to wear (BlobGear hat id) */
  hat?: string;
}

/** a soft-body stand-in: the radial jiggle the portrait drives (BlobModel bends its mesh by these displacements) */
class Jiggle {
  amp = 0; t = 0; squash = 0;
  disp(a: number, out: { x: number; y: number }) {
    const w = Math.sin(this.t * 22 + a * 3) * this.amp * 0.06 + Math.sin(this.t * 13 - a * 2) * this.amp * 0.04;
    out.x = Math.cos(a) * w + Math.cos(a) * this.squash * 0.05;
    out.y = Math.sin(a) * w - Math.abs(Math.sin(a)) * this.squash * 0.08;
    return out;
  }
}

/** a small decal texture from hand-placed rows */
function decal(rows: string[], pal: Record<string, string>): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = rows[0].length; cv.height = rows.length;
  const x = cv.getContext('2d')!;
  rows.forEach((r, yy) => { for (let i = 0; i < r.length; i++) { const c = pal[r[i]]; if (c) { x.fillStyle = c; x.fillRect(i, yy, 1, 1); } } });
  const t = new THREE.CanvasTexture(cv);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let bruiseTex: THREE.CanvasTexture | null = null, crackTex: THREE.CanvasTexture | null = null;
const decalMat = (map: THREE.Texture, opacity: number) => new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.5, opacity, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false, toneMapped: false });
function bruiseMat() {
  bruiseTex ??= decal(['...yyyy...', '..yvvvvyy.', '.yvppppvy.', 'yvpkkkpvvy', 'yvpkkppvy.', '.yvpppvvy.', '..yvvvvy..', '...yyy....'], { y: '#a8a058', v: '#8a5a8a', p: '#6a3a72', k: '#4a2456' });
  return decalMat(bruiseTex, 0.85);
}
/** dry skin: a web of cracks (dark lines with a pale lip) */
function crackMat() {
  crackTex ??= decal([
    '....d.......',
    '....dl...d..',
    '...d.dl.d...',
    'dd.d..dd....',
    '.ld....d..dd',
    '..d....dddl.',
    '..dl..d.....',
    '.d.dd.d.....',
    'd....dl.....',
    '.....d......',
  ], { d: '#6a4028', l: '#f0d8b0' });
  return decalMat(crackTex, 0.9);
}

export class Portrait {
  root = new THREE.Group();
  private bob = new THREE.Group();
  private model: BlobModel | null = null;
  private jig = new Jiggle();
  private t = Math.random() * 10;
  private hurtT = 0; private healT = 0; private happyT = 0; private wiggle = 0;
  private sq = 0; private sqV = 0;
  private puff = 0;
  private hat = '';
  private plaster = new THREE.Group();
  private bruises: THREE.Mesh[] = [];
  private cracks: THREE.Mesh[] = [];
  private drops: { m: THREE.Mesh; t: number; vx: number; vy: number; life: number }[] = [];
  private sweatMat = new THREE.MeshStandardMaterial({ color: '#9ae8ff', roughness: 0.1, emissive: '#3a8ac8', emissiveIntensity: 0.45, transparent: true, opacity: 0.9 });
  private tearMat = new THREE.MeshStandardMaterial({ color: '#bff0ff', roughness: 0.05, emissive: '#5ab8f0', emissiveIntensity: 0.7, transparent: true, opacity: 0.95 });
  private dropGeo = new THREE.SphereGeometry(0.07, 6, 4);
  private vel = new THREE.Vector2();
  /** the knockback (a hit shoves it back, it swims back into place) */
  private kb = 0;
  private tmp = new THREE.Vector3();
  private exprNow = '';
  /** what the HUD reads for its own effects */
  mood: 'ok' | 'last' | 'dead' = 'ok';

  constructor(hat = 'kasa') {
    this.root.add(this.bob);
    this.root.userData.noPixel = true; // shaded here (cel bands on its own skin maps), not by the HUD's pixelize
    try {
      const m = new BlobModel({ weapon: 'toothpick', armor: 'none', hat: hat as HatId, back: 'none' });
      this.hat = hat;
      m.weaponVisible = false;
      m.play('swim');
      // a 3/4 view, turned toward the masks
      m.root.scale.set(0.94, 1.0, 1.0);
      m.root.rotation.y = -0.62;
      this.bob.add(m.root);
      this.model = m;
      this.finish();
      for (const [t, u, s, r] of [[0.7, 0.3, 0.17, 0.4], [0.86, 0.43, 0.13, -0.6], [0.5, 0.27, 0.12, 1.2]] as [number, number, number, number][]) this.bruises.push(this.stick(bruiseMat(), t, u, s * 1.25, s, r));
      for (const [t, u, s, r] of [[0.6, 0.62, 0.3, 0.2], [0.82, 0.35, 0.24, -0.9], [0.4, 0.4, 0.26, 2.1]] as [number, number, number, number][]) this.cracks.push(this.stick(crackMat(), t, u, s * 1.2, s, r));
    } catch (e) {
      console.warn('[hud] portrait failed', e);
    }
    // the plaster: two crossed tan strips with a gauze pad
    const tan = new THREE.MeshStandardMaterial({ color: '#f0c8a0', roughness: 0.8, flatShading: true });
    const pad = new THREE.MeshStandardMaterial({ color: '#fff4e8', roughness: 0.9, flatShading: true });
    for (const r of [0.6, -0.6]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.04), tan); s.rotation.z = r; this.plaster.add(s); }
    const gp = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.05), pad); gp.rotation.z = Math.PI / 4; this.plaster.add(gp);
    this.plaster.position.set(0.2, 0.5, 0.3);
    this.plaster.rotation.set(-0.5, -0.4, 0);
    this.plaster.visible = false;
    this.bob.add(this.plaster);
  }

  /** a decal on the skin (body space, so it turns and bends with it) */
  private stick(mat: THREE.Material, t: number, u: number, w: number, h: number, rot: number) {
    const m = this.model!;
    const p = new THREE.Vector3(...bodyPoint(t, u, 0.012)), n = new THREE.Vector3(...bodyPoint(t, u, 0.2)).sub(p).normalize();
    const d = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    d.position.copy(p); d.lookAt(p.clone().add(n)); d.rotateZ(rot);
    d.visible = false; d.userData.noInk = true;
    m.body.add(d);
    return d;
  }

  /** the HUD's look on every material: no PS1 vertex snap, banded cel light; and the ink line on new parts */
  private finish() {
    const m = this.model; if (!m) return;
    m.root.traverse((o) => {
      const me = o as THREE.Mesh; if (!me.isMesh || me.userData.inkHull) return;
      for (const mt of Array.isArray(me.material) ? me.material : [me.material]) {
        retro(mt, { snap: 0 });
        if (mt instanceof THREE.MeshStandardMaterial && !mt.transparent) pixelShade(mt, { bands: 4, floor: 0.32 });
      }
    });
    if (this.root.parent) inkHull(this.root);
  }

  /** a hit costing `masks`: a flinch (harder for two), a wince, tears */
  hurt(masks = 1) {
    const k = Math.min(2, masks);
    this.hurtT = 0.75; this.kb = 0.5 + k * 0.25; this.sqV -= 3.2 + 1.4 * k; this.jig.amp = Math.min(1.4, 0.8 + k * 0.3);
    for (let i = 0; i < 2 + k * 2; i++) this.tear(i);
  }
  /** a heal: a happy wiggle, a pink glow, a cheer */
  heal() { this.healT = 1.2; this.sqV += 6; this.puff = 1; this.wiggle = 1; this.jig.amp = Math.max(this.jig.amp, 0.5); }
  /** a pickup: a little wiggle and a grin */
  happy() { this.happyT = Math.max(this.happyT, 0.8); this.wiggle = Math.max(this.wiggle, 0.6); this.sqV += 3; }

  private tear(i: number) {
    const m = this.model; if (!m) return;
    const e = m.eyes[i % m.eyes.length];
    this.bob.updateMatrixWorld(true);
    const at = this.bob.worldToLocal(e.g.getWorldPosition(this.tmp));
    const d = new THREE.Mesh(this.dropGeo, this.tearMat);
    d.scale.set(0.8, 1.25, 0.8);
    d.position.copy(at).add(new THREE.Vector3(0, -0.04, 0.12));
    this.bob.add(d);
    const side = i % 2 === 0 ? -1 : 1;
    this.drops.push({ m: d, t: 0, vx: side * (0.9 + Math.random() * 0.8), vy: -(1.2 + Math.random() * 0.8), life: 0.75 });
  }
  private sweat(run: boolean) {
    const d = new THREE.Mesh(this.dropGeo, this.sweatMat);
    d.scale.set(0.75, 1.15, 0.75);
    d.position.set(0.22 + Math.random() * 0.2, 0.45 - Math.random() * 0.12, 0.32);
    this.bob.add(d);
    this.drops.push({ m: d, t: 0, vx: 0.35 + Math.random() * 0.3, vy: run ? 0.4 : 0.15, life: 0.9 });
  }

  update(dt: number, s: PortraitState) {
    this.t += dt;
    const m = this.model;
    if (m && s.hat && s.hat !== this.hat) { this.hat = s.hat; m.setGear({ hat: s.hat as HatId }); this.finish(); this.happy(); }
    this.hurtT = Math.max(0, this.hurtT - dt); this.healT = Math.max(0, this.healT - dt); this.happyT = Math.max(0, this.happyT - dt);
    this.puff = Math.max(0, this.puff - dt * 1.2); this.wiggle = Math.max(0, this.wiggle - dt * 1.3);
    // the squash spring and the jiggle
    this.sqV += (-this.sq * 160 - this.sqV * 11) * dt;
    this.sq += this.sqV * dt;
    this.jig.t = this.t; this.jig.amp = Math.max(0, this.jig.amp - dt * 1.6); this.jig.squash = Math.max(0, -this.sq) * 0.6;
    const dead = s.masks <= 0;
    const last = !dead && s.masks <= 1 && s.maxMasks > 1;
    const en = s.energy ?? 0.6;
    const winded = !dead && s.energy !== undefined && en < 0.22;
    const charged = !dead && s.energy !== undefined && en >= 0.995;
    const dryK = s.dry == null ? 0 : 1 - Math.max(0, Math.min(1, s.dry));
    const drying = !dead && s.dry != null && (!!s.land || dryK > 0.25);
    this.mood = dead ? 'dead' : last ? 'last' : 'ok';
    // the body: floating (a slow bob), breathing; panting fast when winded; trembling on the last mask
    let y = Math.sin(this.t * 1.6) * 0.06, rz = Math.sin(this.t * 0.9) * 0.03;
    const br = winded ? Math.sin(this.t * 11) : Math.sin(this.t * 2.4);
    let sx = 1 - br * (winded ? 0.03 : 0.015), sy = 1 + br * (winded ? 0.05 : 0.03);
    if (dead) { y = -0.25; rz = 1.25; sx = 1.12; sy = 0.78; }
    else if (last) { y += Math.sin(this.t * 38) * 0.012; rz += Math.sin(this.t * 29) * 0.03 + 0.06; sx *= 1.04; sy *= 0.93; }
    if (drying) { const k = 1 - dryK * 0.07; sx *= k; sy *= k; }
    // a heal / pickup: the happy wiggle
    rz += Math.sin(this.t * 19) * 0.26 * this.wiggle * this.wiggle;
    sx *= 1 + this.puff * 0.08; sy *= 1 + this.puff * 0.1;
    // v8g: no frame; it swims in place: drifting, turning a little, shoved back by a hit, hopping on a heal
    this.kb = Math.max(0, this.kb - dt * 2.2);
    const hop = this.healT > 0 ? Math.sin((1 - this.healT / 1.2) * Math.PI) * 0.35 : 0;
    this.bob.position.set(-this.kb * this.kb * 0.6 + Math.sin(this.t * 0.7) * 0.05, y + hop, 0);
    this.bob.rotation.z = rz + this.kb * 0.5;
    this.bob.rotation.y = dead ? 0 : Math.sin(this.t * 0.45) * 0.22 + (this.healT > 0 ? (1 - (Math.min(1, this.healT / 1.2)) ** 2) * Math.PI * 2 : 0);
    const q = Math.max(-0.26, Math.min(0.22, this.sq));
    this.bob.scale.set(sx * (1 - q * 0.6), sy * (1 + q), sx * (1 - q * 0.4));
    if (m) {
      // the face
      const expr = dead ? 'dead' : this.hurtT > 0 ? 'hurt' : this.healT > 0 ? 'cheer' : this.happyT > 0 ? 'happy'
        : last ? (Math.sin(this.t * 0.7) > 0.3 ? 'scared' : 'sad')
          : winded ? (Math.sin(this.t * 5.5) > 0 ? 'chomp' : 'strain')
            : drying ? (dryK > 0.6 ? 'strain' : 'sad')
              : charged ? 'cool' : 'brave';
      if (expr !== this.exprNow) { this.exprNow = expr; m.setExpression(expr); }
      m.bloat = dead ? 1.1 : last ? 0.25 : 0;
      m.update(dt, { sb: this.jig, swim: dead ? 0 : winded ? 0.25 : drying ? 0.1 : 0.6, time: this.t, vel: this.vel });
      // the skin's light: red on a hit, pink on a heal, pale on the last mask, sandy and dull when drying, grey dead
      const U = m.U;
      if (this.hurtT > 0.45) { U.uFlash.value = (this.hurtT - 0.45) * 2.2; U.uFlashCol.value.set('#ff2a3a'); }
      else if (this.healT > 0) { U.uFlash.value = Math.min(1, this.healT * 1.4) * 0.55; U.uFlashCol.value.set('#ff9ac8'); }
      else if (dead) { U.uFlash.value = 0.3; U.uFlashCol.value.set('#3a4a5a'); }
      else if (last) { const beat = Math.max(0, Math.sin(this.t * 6)) ** 6; U.uFlash.value = 0.3 + beat * 0.25; U.uFlashCol.value.set(beat > 0.3 ? '#ff7a8a' : '#e8e4f0'); }
      else if (drying) { U.uFlash.value = dryK * 0.42; U.uFlashCol.value.set('#c9a070'); }
      else U.uFlash.value = 0;
    }
    this.plaster.visible = last;
    this.bruises.forEach((b, i) => { b.visible = last || (!dead && i === 0 && s.masks <= 2 && s.maxMasks >= 4); });
    this.cracks.forEach((c, i) => { c.visible = drying && dryK > [0.3, 0.55, 0.78][i]; });
    // sweat: panting when winded, the odd bead when drying out or hanging on by a mask
    if (!dead && Math.random() < dt * (winded ? 3.4 : drying && dryK > 0.5 ? 1.6 : last ? 0.8 : 0)) this.sweat(winded);
    for (const d of this.drops) { d.t += dt; d.vy += dt * 3.2; d.m.position.x += dt * d.vx; d.m.position.y -= dt * d.vy; d.m.scale.multiplyScalar(1 - dt * 0.6); }
    for (const d of this.drops) if (d.t > d.life) d.m.removeFromParent();
    this.drops = this.drops.filter((q2) => q2.t <= q2.life);
  }
}
