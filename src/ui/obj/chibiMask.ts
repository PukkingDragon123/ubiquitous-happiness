// v8g (U10) a HEALTH MASK as a tiny 3D CHIBI BLOBFISH: a round pink body, huge shiny eyes, the droopy nose, a little
// tail and side fins, cel-banded (pixelShade) and inked by the HUD stage. One per mask in the top-left row.
//
//   const m = new ChibiMask(i);  stage.put(m.root, x, y, z); m.root.scale.setScalar(px per unit)
//   m.update(dt, { kind: 'full' | 'empty' | 'white' | 'hot', t })   empty: ink-dark with a crack, eyes shut
import * as THREE from 'three';
import { pixelShade } from './pixtex';

export type ChibiKind = 'full' | 'empty' | 'white' | 'hot';

const geo = {
  body: new THREE.SphereGeometry(1, 16, 12),
  eye: new THREE.SphereGeometry(0.3, 12, 8),
  pupil: new THREE.SphereGeometry(0.19, 10, 8),
  glint: new THREE.SphereGeometry(0.07, 6, 4),
  nose: new THREE.SphereGeometry(0.24, 10, 8),
  fin: new THREE.ConeGeometry(0.32, 0.55, 6),
  crack: new THREE.BoxGeometry(0.07, 0.5, 0.05),
};
const COL = { full: '#f39ab0', hot: '#ff7a94', white: '#ffffff', empty: '#241826' };

export class ChibiMask {
  root = new THREE.Group();
  private inner = new THREE.Group();
  private skin = pixelShade(new THREE.MeshStandardMaterial({ color: COL.full, roughness: 0.75, flatShading: false }), { bands: 3, floor: 0.38 });
  private noseMat = pixelShade(new THREE.MeshStandardMaterial({ color: '#e87e98', roughness: 0.7 }), { bands: 3, floor: 0.38 });
  private eyeMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
  private pupilMat = new THREE.MeshStandardMaterial({ color: '#1a0f18', roughness: 0.3 });
  private crack: THREE.Group = new THREE.Group();
  private lids: THREE.Mesh[] = [];
  private phase: number;
  private shown: ChibiKind = 'full';

  constructor(i = 0) {
    this.phase = i * 0.9;
    this.root.userData.noPixel = true; // shaded here
    this.root.add(this.inner);
    const body = new THREE.Mesh(geo.body, this.skin); body.scale.set(1, 0.86, 0.82);
    this.inner.add(body);
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(geo.eye, this.eyeMat); e.position.set(sx * 0.36, 0.14, 0.62); this.inner.add(e);
      const p = new THREE.Mesh(geo.pupil, this.pupilMat); p.position.set(sx * 0.36 + sx * 0.02, 0.12, 0.8); this.inner.add(p);
      const g = new THREE.Mesh(geo.glint, this.eyeMat); g.position.set(sx * 0.36 - 0.07, 0.21, 0.95); this.inner.add(g);
      // a lid (shown when the mask is lost: eyes shut)
      const lid = new THREE.Mesh(geo.eye, this.skin); lid.position.copy(e.position).add(new THREE.Vector3(0, 0.02, 0.06)); lid.scale.set(1.05, 1.05, 0.9); lid.visible = false;
      this.inner.add(lid); this.lids.push(lid);
      // a side fin
      const f = new THREE.Mesh(geo.fin, this.skin); f.scale.set(0.7, 0.6, 0.35); f.position.set(sx * 0.95, -0.2, 0.1); f.rotation.z = sx * 2.1; this.inner.add(f);
    }
    const nose = new THREE.Mesh(geo.nose, this.noseMat); nose.scale.set(1, 1.35, 0.9); nose.position.set(0, -0.18, 0.78); this.inner.add(nose);
    const tail = new THREE.Mesh(geo.fin, this.skin); tail.scale.set(0.9, 0.8, 0.4); tail.position.set(0, 0.05, -0.92); tail.rotation.x = -Math.PI / 2; this.inner.add(tail);
    // the crack (pale, across the dark body)
    const cm = new THREE.MeshBasicMaterial({ color: '#f6e0d8' });
    for (const [x, y, r] of [[0.05, 0.3, 0.4], [0.12, -0.05, -0.5], [0.04, -0.38, 0.35]] as [number, number, number][]) {
      const c = new THREE.Mesh(geo.crack, cm); c.position.set(x, y, 0.86); c.rotation.z = r; c.userData.noInk = true; this.crack.add(c);
    }
    this.crack.visible = false;
    this.inner.add(this.crack);
    this.inner.rotation.set(0.12, -0.35, 0);
  }

  update(dt: number, s: { kind: ChibiKind; t: number }) {
    const k = s.kind;
    if (k !== this.shown) {
      this.shown = k;
      this.skin.color.set(COL[k]);
      this.noseMat.color.set(k === 'empty' ? '#140c16' : k === 'white' ? '#ffffff' : '#e87e98');
      this.eyeMat.color.set(k === 'empty' ? '#3a2e3c' : '#ffffff');
      this.crack.visible = k === 'empty';
      for (const l of this.lids) l.visible = k === 'empty';
    }
    // an idle bob, each on its own beat; a lost one hangs still and tilted
    const t = s.t + this.phase;
    if (k === 'empty') { this.inner.position.y = -0.08; this.inner.rotation.z = 0.25; }
    else { this.inner.position.y = Math.sin(t * 2.2) * 0.1; this.inner.rotation.z = Math.sin(t * 1.7) * 0.08; }
    this.inner.rotation.y = -0.35 + Math.sin(t * 0.9) * 0.18;
    void dt;
  }
}
