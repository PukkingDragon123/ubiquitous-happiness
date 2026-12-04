// v8f THE BEACH: the dressing of a beach floor, built with its Scenery (before finish(), so the rocks merge into the
// chunk meshes): palms leaning over the sand (their coconuts drop: src/beach/gimmicks.ts), driftwood logs, shells
// and starfish washed up along the tide line, rocks at the water's edge (urchins, anemones), sea stacks and far
// islands out to sea, the tide pools' water, and the foam lines where the sea laps the sand (they follow the tide).
//
//   const d = new BeachDress(scen, plan, world);  lvl.group.add(d.group);  d.update(dt, camX, t);  d.dispose()
import * as THREE from 'three';
import type { World } from '../game/types';
import type { Scenery } from '../area/scenery';
import type { LevelPlan } from '../dungeon/level';
import { bedAt } from '../dungeon/level';
import { Rng } from '../core/rng';
import { itemModel } from '../backpack/models';
import { palmModel } from './models';
import { FRONT_Z } from '../gfx/water/surface';

const TAU = Math.PI * 2;

/** a soft foam ribbon texture (white lace fading to the sides) */
let foamTex: THREE.Texture | null = null;
function foamTexture(): THREE.Texture {
  if (foamTex) return foamTex;
  const cv = document.createElement('canvas'); cv.width = 32; cv.height = 64;
  const x = cv.getContext('2d')!, img = x.createImageData(32, 64);
  for (let j = 0; j < 64; j++) for (let i = 0; i < 32; i++) {
    const e = Math.min(1, Math.min(i, 31 - i) / 10);
    const lace = (Math.sin(j * 0.9 + i * 0.4) + Math.sin(j * 0.37 - i * 0.8) * 0.8) > 0.2 ? 1 : 0.35;
    const a = e * lace;
    const k = (j * 32 + i) * 4; img.data[k] = 246; img.data[k + 1] = 255; img.data[k + 2] = 255; img.data[k + 3] = a > 0.5 ? 255 : a > 0.2 ? 120 : 0;
  }
  x.putImageData(img, 0, 0);
  foamTex = new THREE.CanvasTexture(cv);
  foamTex.wrapT = THREE.RepeatWrapping; foamTex.magFilter = THREE.NearestFilter;
  return foamTex;
}

export interface PalmInst { x: number; z: number; obj: THREE.Object3D; crown: THREE.Vector3; shake: number; nuts: number }

export class BeachDress {
  group = new THREE.Group();
  palms: PalmInst[] = [];
  private foam: THREE.Mesh[] = [];
  private foamMat: THREE.MeshBasicMaterial;
  private pools: THREE.Mesh[] = [];
  private bed: Float32Array;
  private owned: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];

  constructor(public scen: Scenery, public plan: LevelPlan, public world: World) {
    const B = plan.beach!, r = new Rng(plan.seed ^ 0xbea0c);
    this.group.name = 'beach-dress';
    const n = Math.ceil(plan.W) + 2;
    this.bed = new Float32Array(n);
    for (let i = 0; i < n; i++) this.bed[i] = bedAt(plan, i);
    // ---- palms (plan) and a back row of them along the dunes
    const palm = (x: number, z: number, lean: number) => {
      const o = palmModel(r.int(0, 2), Math.abs(lean));
      const y = scen.heightAt(x, z) - 0.15;
      o.position.set(x, y, z);
      o.rotation.y = lean < 0 ? Math.PI : 0;
      o.rotation.y += r.range(-0.35, 0.35);
      o.scale.setScalar(r.range(0.9, 1.15));
      this.group.add(o);
      o.updateMatrixWorld(true);
      const c = new THREE.Vector3(...(o.userData.crown as [number, number, number])).applyMatrix4(o.matrixWorld);
      this.palms.push({ x, z, obj: o, crown: c, shake: 0, nuts: 2 + r.int(0, 2) });
    };
    for (const p of B.palms) if (scen.heightAt(p.x, p.z) > 0.3) palm(p.x, p.z, p.lean);
    const backN = B.key === 'shallows' ? 0.04 : 0.1;
    for (let x = 6; x < plan.W - 6; x += r.range(6, 14)) {
      if (!r.chance(backN * 8)) continue;
      const z = r.range(-14, -7);
      if (scen.heightAt(x, z) < 0.6) continue;
      palm(x, z, r.sign() * r.range(0.1, 0.35));
    }
    // ---- driftwood logs (the plan's, plus a scatter along the tide line)
    const drift = (x: number, z: number, L: number) => {
      const o = itemModel('driftwood');
      o.scale.setScalar(L);
      o.position.set(x, scen.heightAt(x, z) + 0.05 * L, z);
      o.rotation.set(r.range(-0.1, 0.1), r.range(-0.6, 0.6) + (r.chance(0.5) ? Math.PI : 0), r.range(-0.08, 0.08));
      this.group.add(o);
    };
    for (const l of B.logs) drift(l.x, l.z, r.range(1.3, 1.9));
    // ---- shells, starfish and the odd crab claw washed up where the waves reach
    const bits = ['seashell', 'starfish', 'spiralShell', 'seashell', 'crabClaw'];
    for (let x = 4; x < plan.W - 4; x += r.range(1.6, 4.2)) {
      const z = r.chance(0.6) ? r.range(0.8, 2.4) : r.range(-2.6, -0.8);
      const y = scen.heightAt(x, z);
      if (y < -0.6 || y > 2.8 || scen.isReserved(x, z, 0.2)) continue;
      const id = r.pick(bits);
      const o = itemModel(id);
      o.scale.setScalar(id === 'starfish' ? r.range(0.34, 0.46) : r.range(0.22, 0.34));
      o.position.set(x, y + 0.04, z);
      o.rotation.set(-Math.PI / 2 + r.range(-0.3, 0.3), 0, r.range(0, TAU));
      this.group.add(o);
    }
    // ---- rocks at the water's edge (and a few sea stacks / islands far out)
    const R = scen.shapes('bigboulder'), RB = scen.shapes('boulder'), SP = scen.shapes('spire');
    for (let x = 8; x < plan.W - 8; x += r.range(9, 18)) {
      const z = r.range(-6, -2.4), y = scen.heightAt(x, z);
      if (y > 1.2 || y < -3.5 || scen.isReserved(x, z, 1)) continue;
      const s = r.range(0.7, 1.6);
      scen.addRock(r.pick(R), x, y - s * 0.4, z, s * r.range(1, 1.4), s * r.range(0.8, 1.3), s, r.range(0, TAU), { tilt: 0.3 });
      for (let k = 0; k < r.int(1, 3); k++) scen.addRock(r.pick(RB), x + r.range(-1.6, 1.6), scen.heightAt(x, z + 0.8) - 0.15, z + r.range(-0.6, 1.2), r.range(0.2, 0.5), r.range(0.2, 0.4), r.range(0.2, 0.5), r.range(0, TAU), { tilt: 0.8 });
      if (r.chance(0.6)) scen.placePlant(r.pick(['urchins', 'anemone', 'seastarDeco']), x + r.range(-0.5, 0.5), y + s * 0.5, z + 0.3, r.range(0.6, 1));
    }
    for (let x = -60; x < plan.W + 60; x += r.range(24, 48)) {
      const z = r.range(-70, -32);
      const y = scen.heightAt(x, z);
      if (y > -0.5) continue;
      // sea stacks with a crown of grass and a palm, out where the land drops to the sea
      const h = r.range(5, 11), s = r.range(2.2, 4.2);
      scen.addRock(r.pick(SP), x, y - 1, z, s, h - y + 1, s * r.range(0.9, 1.3), r.range(0, TAU), { topK: 0.9 });
      if (r.chance(0.5)) { const o = palmModel(r.int(0, 2), 0.2); o.position.set(x, h - 0.3, z); o.scale.setScalar(0.9); this.group.add(o); }
    }
    // ---- tide pools: a body of clear water in each hollow
    const poolMat = new THREE.MeshStandardMaterial({ color: '#4ad8e0', transparent: true, opacity: 0.55, roughness: 0.15, metalness: 0, depthWrite: false });
    this.mats.push(poolMat);
    for (const p of B.pools) {
      const g = this.poolGeo(p.x0, p.x1, p.level, -2.4);
      const m = new THREE.Mesh(g, poolMat);
      m.renderOrder = 5;
      this.group.add(m);
      this.pools.push(m);
      this.owned.push(g);
      // a ring of pebbles and a few anemones in the pool
      for (let k = 0; k < 3; k++) scen.placePlant(r.pick(['anemone', 'seastarDeco', 'sealettuce']), r.range(p.x0 + 1, p.x1 - 1), bedAt(plan, (p.x0 + p.x1) / 2) + 0.05, r.range(-1.2, 1.2), r.range(0.6, 1));
    }
    // ---- foam ribbons at the shoreline (re-placed every frame where the sand meets the sea)
    this.foamMat = new THREE.MeshBasicMaterial({ map: foamTexture(), transparent: true, depthWrite: false, opacity: 0.9 });
    this.mats.push(this.foamMat);
    const fg = new THREE.PlaneGeometry(1, 1, 1, 6);
    fg.rotateX(-Math.PI / 2);
    this.owned.push(fg);
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(fg, this.foamMat);
      m.renderOrder = 12; m.visible = false; m.frustumCulled = false;
      this.group.add(m);
      this.foam.push(m);
    }
  }

  /** a pool's water: the surface (to the back) and the front cut face down to the hollow's floor */
  private poolGeo(x0: number, x1: number, level: number, zBack: number): THREE.BufferGeometry {
    const pos: number[] = [], idx: number[] = [];
    const N = Math.max(4, Math.round((x1 - x0) / 0.5));
    // top
    for (let i = 0; i <= N; i++) { const x = x0 + ((x1 - x0) * i) / N; pos.push(x, level, FRONT_Z - 0.6, x, level, zBack); }
    for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    // front face (to the bed)
    const o = pos.length / 3;
    for (let i = 0; i <= N; i++) { const x = x0 + ((x1 - x0) * i) / N; pos.push(x, level, FRONT_Z - 0.6, x, Math.min(level, bedAt(this.plan, x) - 0.05), FRONT_Z - 0.6); }
    for (let i = 0; i < N; i++) { const a = o + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  update(dt: number, camX: number, t: number) {
    const w = this.world, lvl = w.water.seaAt(camX);
    // the shoreline crossings near the camera: a foam ribbon on each, lapping back and forth
    let k = 0;
    for (let x = Math.floor(camX - 16); x < camX + 16 && k < this.foam.length; x++) {
      const i = Math.max(0, Math.min(this.bed.length - 2, x));
      const a = this.bed[i] - lvl, b = this.bed[i + 1] - lvl;
      if (a * b > 0) continue;
      const fx = x + a / (a - b);
      const m = this.foam[k++];
      m.visible = true;
      const lap = Math.sin(t * 1.6 + fx) * 0.35;
      // the ribbon runs along z (into the screen), on the water at the shore
      m.position.set(fx + lap * Math.sign(b - a), lvl + 0.04, -3.5);
      m.scale.set(0.9 + Math.sin(t * 2.3 + fx) * 0.2, 1, 13);
    }
    for (; k < this.foam.length; k++) this.foam[k].visible = false;
    (this.foamMat.map as THREE.Texture).offset.y = (t * 0.05) % 1;
    for (const p of this.palms) {
      if (p.shake <= 0) { p.obj.rotation.z = Math.sin(t * 0.7 + p.x) * 0.015; continue; }
      p.shake = Math.max(0, p.shake - dt);
      p.obj.rotation.z = Math.sin(t * 30) * 0.04 * Math.min(1, p.shake * 2);
    }
    void dt;
  }

  dispose() {
    for (const g of this.owned) g.dispose();
    for (const m of this.mats) m.dispose();
    this.group.removeFromParent();
  }
}
