// v8f: the AIM DASH preview, drawn on the gameplay plane while Shift (or the touch DASH key) is held in bullet time.
//
//   a marching line of flat chevrons from the blobfish along the aim, out to where the dash will stop (a wall cuts it
//   short), a ring reticle at the end (the range), a gold diamond lock round the foe the dash will strike, and a thin
//   arc round the blobfish that is the FOCUS meter draining. Flat unlit shapes with a thin indigo ink backing (the
//   v8e/v8f ink look), drawn over the world (no depth test) so the line always reads.
//
//   const al = new AimLine(); parent.add(al.root); each frame: al.update({ ... }) (on = 0 hides it)
import * as THREE from 'three';

const INK = '#1c1442';
const CREAM = new THREE.Color('#fff4d8'), GOLD = new THREE.Color('#ffd860'), LOW = new THREE.Color('#ff8a7a');
const N = 16;

function flat(geo: THREE.BufferGeometry, col: string | THREE.Color, order: number) {
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
  m.renderOrder = order;
  m.frustumCulled = false;
  m.userData.ink = col === INK;
  return m;
}
/** a chevron pointing +x, ~0.24 m long */
function chevron(s: number) {
  const sh = new THREE.Shape();
  sh.moveTo(0.14 * s, 0); sh.lineTo(-0.04 * s, 0.15 * s); sh.lineTo(-0.14 * s, 0.15 * s); sh.lineTo(0.02 * s, 0);
  sh.lineTo(-0.14 * s, -0.15 * s); sh.lineTo(-0.04 * s, -0.15 * s); sh.closePath();
  return new THREE.ShapeGeometry(sh);
}
/** a little inward-pointing wedge (the lock diamond's corners) */
function wedge(s: number) {
  const sh = new THREE.Shape();
  sh.moveTo(0, 0); sh.lineTo(0.16 * s, 0.1 * s); sh.lineTo(0.16 * s, -0.1 * s); sh.closePath();
  return new THREE.ShapeGeometry(sh);
}

export interface AimView {
  /** 0..1 fade (0 hides) */
  on: number;
  /** from, unit direction, length (m) */
  x: number; y: number; dx: number; dy: number; len: number;
  /** the foe the dash is locked on (null: free aim) */
  lock: { x: number; y: number; r: number } | null;
  /** 0..1 focus left */
  meter: number;
  /** real seconds (animation) */
  t: number;
  /** the dash resets (a chain is live): the line glows gold */
  chain?: boolean;
}

export class AimLine {
  root = new THREE.Group();
  private dots: { m: THREE.Mesh; ink: THREE.Mesh }[] = [];
  private ring: THREE.Group;
  private ringFill: THREE.Mesh; private ringInk: THREE.Mesh;
  private lock: THREE.Group;
  private lockParts: THREE.Mesh[] = [];
  private arc: THREE.Mesh; private arcInk: THREE.Mesh; private arcBack: THREE.Mesh;
  private arcSegs = 40;

  constructor() {
    this.root.name = 'aimLine';
    this.root.visible = false;
    const cg = chevron(1), cgi = chevron(1.35);
    for (let i = 0; i < N; i++) {
      const ink = flat(cgi, INK, 60), m = flat(cg, CREAM, 61);
      this.root.add(ink, m);
      this.dots.push({ m, ink });
    }
    // the range reticle: an octagonal ring (PS2-blocky), four ticks
    this.ring = new THREE.Group();
    this.ringInk = flat(new THREE.RingGeometry(0.27, 0.47, 8, 1, Math.PI / 8), INK, 60);
    this.ringFill = flat(new THREE.RingGeometry(0.31, 0.42, 8, 1, Math.PI / 8), CREAM, 61);
    this.ring.add(this.ringInk, this.ringFill);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const t = flat(new THREE.PlaneGeometry(0.16, 0.05), CREAM, 62), ti = flat(new THREE.PlaneGeometry(0.22, 0.11), INK, 60);
      for (const q of [t, ti]) { q.position.set(Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0); q.rotation.z = a; this.ring.add(q); }
    }
    this.root.add(this.ring);
    // the lock: four gold wedges closing on the foe
    this.lock = new THREE.Group();
    const wg = wedge(1), wgi = wedge(1.5);
    for (let i = 0; i < 4; i++) {
      const piv = new THREE.Group();
      piv.rotation.z = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const ink = flat(wgi, INK, 63), m = flat(wg, GOLD, 64);
      ink.position.x = -0.04;
      piv.add(ink, m);
      this.lock.add(piv);
      this.lockParts.push(ink, m);
    }
    this.root.add(this.lock);
    // the focus arc round the blobfish (drains clockwise from the top)
    this.arcBack = flat(new THREE.RingGeometry(0.8, 0.9, this.arcSegs, 1), INK, 58);
    this.arcInk = flat(new THREE.RingGeometry(0.77, 0.93, this.arcSegs, 1, Math.PI / 2, Math.PI * 2), INK, 59);
    this.arc = flat(new THREE.RingGeometry(0.805, 0.895, this.arcSegs, 1, Math.PI / 2, Math.PI * 2), CREAM, 60);
    (this.arcBack.material as THREE.MeshBasicMaterial).opacity = 0.35;
    this.root.add(this.arcBack, this.arcInk, this.arc);
  }

  update(v: AimView) {
    const on = Math.max(0, Math.min(1, v.on));
    this.root.visible = on > 0.01;
    if (!this.root.visible) return;
    const Z = 0.9;
    const ang = Math.atan2(v.dy, v.dx);
    const col = v.meter < 0.22 ? LOW : v.chain || v.lock ? GOLD : CREAM;
    // the marching chevrons
    const start = 0.75, span = Math.max(0, v.len - start - 0.45);
    const gap = 0.46, phase = (v.t * 2.6) % 1;
    const n = Math.min(N, Math.floor(span / gap) + 1);
    for (let i = 0; i < N; i++) {
      const d = this.dots[i];
      const vis = i < n;
      d.m.visible = d.ink.visible = vis;
      if (!vis) continue;
      const s = start + (i + phase) * gap;
      if (s > v.len - 0.4) { d.m.visible = d.ink.visible = false; continue; }
      const px = v.x + v.dx * s, py = v.y + v.dy * s;
      // nearer chevrons a touch smaller: the line flows outward
      const k = 0.78 + 0.22 * Math.min(1, s / 3);
      // fade in from the body and out toward the reticle
      const a = on * Math.min(1, (s - start) / 0.5 + 0.2) * Math.min(1, (v.len - 0.4 - s) / 0.6 + 0.15);
      for (const q of [d.ink, d.m]) { q.position.set(px, py, Z); q.rotation.set(0, 0, ang); q.scale.setScalar(k); }
      (d.m.material as THREE.MeshBasicMaterial).color.copy(col);
      (d.m.material as THREE.MeshBasicMaterial).opacity = a;
      (d.ink.material as THREE.MeshBasicMaterial).opacity = a * 0.85;
    }
    // the reticle at the dash's end
    const ex = v.x + v.dx * v.len, ey = v.y + v.dy * v.len;
    const pulse = 1 + Math.sin(v.t * 9) * 0.05;
    this.ring.position.set(ex, ey, Z);
    this.ring.rotation.z = v.t * 0.8;
    this.ring.scale.setScalar(pulse * (0.85 + on * 0.15));
    for (const c of this.ring.children) {
      const m = (c as THREE.Mesh).material as THREE.MeshBasicMaterial, ink = !!c.userData.ink;
      if (!ink) m.color.copy(col);
      m.opacity = on * (ink ? 0.85 : 1);
    }
    // the lock diamond on the foe
    this.lock.visible = !!v.lock;
    if (v.lock) {
      const r = v.lock.r + 0.38 + Math.sin(v.t * 12) * 0.06;
      this.lock.position.set(v.lock.x, v.lock.y, Z);
      this.lock.rotation.z = -v.t * 1.6;
      this.lock.children.forEach((piv) => { (piv.children[0] as THREE.Mesh).position.x = r - 0.04; (piv.children[1] as THREE.Mesh).position.x = r; });
      for (const m of this.lockParts) (m.material as THREE.MeshBasicMaterial).opacity = on;
    }
    // the focus arc: a full ring that drains
    const segs = Math.max(0, Math.round(this.arcSegs * Math.max(0, Math.min(1, v.meter))));
    this.arc.geometry.setDrawRange(0, segs * 6);
    this.arcInk.geometry.setDrawRange(0, segs * 6);
    for (const m of [this.arc, this.arcInk, this.arcBack]) m.position.set(v.x, v.y, Z - 0.05);
    const am = this.arc.material as THREE.MeshBasicMaterial;
    am.color.copy(v.meter < 0.22 && Math.sin(v.t * 22) > 0 ? LOW : col);
    am.opacity = on * 0.95;
    (this.arcInk.material as THREE.MeshBasicMaterial).opacity = on * 0.8;
    (this.arcBack.material as THREE.MeshBasicMaterial).opacity = on * 0.3;
  }

  dispose() {
    this.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    this.root.removeFromParent();
  }
}
