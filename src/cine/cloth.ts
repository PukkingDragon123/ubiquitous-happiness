// v8g C10 VERLET CLOTH: a grid of particles (position + previous position, an inverse mass, 0 = pinned) held by
// structural, shear and bend constraints, stepped at a fixed 120 Hz. Forces: gravity (or buoyancy), drag, and a
// per-triangle aerodynamic wind (the current under water, the sea breeze on the beach): each triangle is pushed along
// its normal by the part of the relative wind that hits it, so the sheet billows and ripples rather than just leaning.
//
//   const c = new Cloth(nx, ny, w, h);          particles row-major from the top-left (matches PlaneGeometry)
//   c.pinRow(0) / c.setPin(i, x, y, z) / c.free(i)
//   c.step(dt, { gravity, wind, gust })         then c.write(geometry) (positions + normals)
import * as THREE from 'three';

export interface ClothForces {
  /** acceleration on every free particle (m/s^2) */
  gravity: THREE.Vector3;
  /** the wind / current velocity at a point and time (m/s), written into out */
  wind: (x: number, y: number, z: number, t: number, out: THREE.Vector3) => THREE.Vector3;
  /** air drag on the particles' own velocity, 0..1 per second */
  drag?: number;
  /** aerodynamic strength */
  lift?: number;
}

export class Cloth {
  readonly n: number;
  pos: Float32Array; prev: Float32Array; inv: Float32Array;
  /** where each pinned particle is held (written by setPin) */
  pin: Float32Array;
  /** the particle's rest position in the sheet (x across, y down from the top edge, z 0) */
  rest: Float32Array;
  private ca: Int32Array; private cb: Int32Array; private cl: Float32Array; private ck: Float32Array;
  private acc = 0;
  private t = 0;
  private w = new THREE.Vector3();
  constructor(public nx: number, public ny: number, public width: number, public height: number) {
    const n = this.n = nx * ny;
    this.pos = new Float32Array(n * 3); this.prev = new Float32Array(n * 3); this.inv = new Float32Array(n).fill(1);
    this.pin = new Float32Array(n * 3); this.rest = new Float32Array(n * 3);
    const dx = width / (nx - 1), dy = height / (ny - 1);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = (j * nx + i) * 3;
      this.rest[k] = -width / 2 + i * dx; this.rest[k + 1] = -j * dy; this.rest[k + 2] = 0;
    }
    this.pos.set(this.rest); this.prev.set(this.rest); this.pin.set(this.rest);
    const A: number[] = [], B: number[] = [], L: number[] = [], K: number[] = [];
    const add = (i0: number, j0: number, i1: number, j1: number, k: number) => {
      if (i1 < 0 || i1 >= nx || j1 >= ny) return;
      const a = j0 * nx + i0, b = j1 * nx + i1;
      A.push(a); B.push(b); K.push(k);
      L.push(Math.hypot(this.rest[a * 3] - this.rest[b * 3], this.rest[a * 3 + 1] - this.rest[b * 3 + 1]));
    };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      add(i, j, i + 1, j, 1); add(i, j, i, j + 1, 1);
      add(i, j, i + 1, j + 1, 0.6); add(i, j, i - 1, j + 1, 0.6);
      add(i, j, i + 2, j, 0.25); add(i, j, i, j + 2, 0.25);
    }
    this.ca = Int32Array.from(A); this.cb = Int32Array.from(B); this.cl = Float32Array.from(L); this.ck = Float32Array.from(K);
  }

  idx(i: number, j: number) { return j * this.nx + i; }
  /** hold particle k at (x, y, z) (it stops being simulated) */
  setPin(k: number, x: number, y: number, z: number) {
    this.inv[k] = 0;
    const o = k * 3; this.pin[o] = x; this.pin[o + 1] = y; this.pin[o + 2] = z;
  }
  /** let particle k go (it keeps its current velocity) */
  free(k: number, mass = 1) { this.inv[k] = 1 / mass; }
  pinned(k: number) { return this.inv[k] === 0; }
  /** put every particle back at its rest place offset by (x, y, z), at rest */
  reset(x = 0, y = 0, z = 0) {
    for (let k = 0; k < this.n; k++) {
      const o = k * 3;
      this.pos[o] = this.prev[o] = this.rest[o] + x;
      this.pos[o + 1] = this.prev[o + 1] = this.rest[o + 1] + y;
      this.pos[o + 2] = this.prev[o + 2] = this.rest[o + 2] + z;
    }
  }
  /** shift everything (a teleport: velocities kept) */
  shift(x: number, y: number, z: number) {
    for (let k = 0; k < this.n; k++) { const o = k * 3; this.pos[o] += x; this.prev[o] += x; this.pos[o + 1] += y; this.prev[o + 1] += y; this.pos[o + 2] += z; this.prev[o + 2] += z; }
  }

  step(dt: number, f: ClothForces) {
    this.acc = Math.min(this.acc + Math.min(dt, 0.1), 0.05);
    const h = 1 / 120;
    while (this.acc >= h) { this.acc -= h; this.t += h; this.sub(h, f); }
  }

  private force = new Float32Array(0);
  private sub(h: number, f: ClothForces) {
    const { nx, ny, pos, prev, inv, pin } = this;
    const n = this.n;
    if (this.force.length !== n * 3) this.force = new Float32Array(n * 3);
    const F = this.force; F.fill(0);
    // aerodynamic wind, per triangle (two per cell)
    const lift = f.lift ?? 1;
    const tri = (a: number, b: number, c: number) => {
      const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
      const ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az;
      const vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az;
      let nxv = uy * vz - uz * vy, nyv = uz * vx - ux * vz, nzv = ux * vy - uy * vx;
      const area2 = Math.hypot(nxv, nyv, nzv) || 1e-6;
      nxv /= area2; nyv /= area2; nzv /= area2;
      const cx = (ax + pos[b * 3] + pos[c * 3]) / 3, cy = (ay + pos[b * 3 + 1] + pos[c * 3 + 1]) / 3, cz = (az + pos[b * 3 + 2] + pos[c * 3 + 2]) / 3;
      const w = f.wind(cx, cy, cz, this.t, this.w);
      // the triangle's own velocity
      const tvx = (pos[a * 3] - prev[a * 3] + pos[b * 3] - prev[b * 3] + pos[c * 3] - prev[c * 3]) / (3 * h);
      const tvy = (pos[a * 3 + 1] - prev[a * 3 + 1] + pos[b * 3 + 1] - prev[b * 3 + 1] + pos[c * 3 + 1] - prev[c * 3 + 1]) / (3 * h);
      const tvz = (pos[a * 3 + 2] - prev[a * 3 + 2] + pos[b * 3 + 2] - prev[b * 3 + 2] + pos[c * 3 + 2] - prev[c * 3 + 2]) / (3 * h);
      const rx = w.x - tvx, ry = w.y - tvy, rz = w.z - tvz;
      const d = (rx * nxv + ry * nyv + rz * nzv) * area2 * 0.5 * lift / 3;
      for (const q of [a, b, c]) { F[q * 3] += nxv * d; F[q * 3 + 1] += nyv * d; F[q * 3 + 2] += nzv * d; }
    };
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      tri(a, c, b); tri(b, c, d);
    }
    // per-particle area share (the forces above are totals: divide by the particle's mass share)
    const cellA = (this.width / (nx - 1)) * (this.height / (ny - 1));
    const g = f.gravity, damp = 1 - Math.min(0.5, (f.drag ?? 0.6) * h);
    for (let k = 0; k < n; k++) {
      const o = k * 3;
      if (inv[k] === 0) { prev[o] = pos[o]; prev[o + 1] = pos[o + 1]; prev[o + 2] = pos[o + 2]; pos[o] = pin[o]; pos[o + 1] = pin[o + 1]; pos[o + 2] = pin[o + 2]; continue; }
      const m = inv[k] / cellA;
      for (let c = 0; c < 3; c++) {
        const p = pos[o + c], v = (p - prev[o + c]) * damp;
        const a = (c === 0 ? g.x : c === 1 ? g.y : g.z) + F[o + c] * m;
        prev[o + c] = p;
        pos[o + c] = p + v + a * h * h;
      }
    }
    // constraints
    const { ca, cb, cl, ck } = this;
    for (let it = 0; it < 6; it++) {
      for (let c = 0; c < ca.length; c++) {
        const a = ca[c], b = cb[c], wa = inv[a], wb = inv[b], ws = wa + wb;
        if (ws === 0) continue;
        const ax = a * 3, bx = b * 3;
        const dx = pos[bx] - pos[ax], dy = pos[bx + 1] - pos[ax + 1], dz = pos[bx + 2] - pos[ax + 2];
        const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const s = ((len - cl[c]) / len) * ck[c] / ws;
        pos[ax] += dx * s * wa; pos[ax + 1] += dy * s * wa; pos[ax + 2] += dz * s * wa;
        pos[bx] -= dx * s * wb; pos[bx + 1] -= dy * s * wb; pos[bx + 2] -= dz * s * wb;
      }
    }
  }

  /** copy into a PlaneGeometry built with (nx - 1, ny - 1) segments, and recompute its normals */
  write(geo: THREE.BufferGeometry) {
    const at = geo.getAttribute('position') as THREE.BufferAttribute;
    (at.array as Float32Array).set(this.pos);
    at.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  }
}
