// v8g C10 (2D direction) a 2D VERLET CLOTH in UI pixels: a grid of particles (x right, y down; a previous position, an
// inverse mass, 0 = held) tied by structural, shear and bend sticks, stepped at a fixed 120 Hz. Forces: gravity (light
// under water), drag, a wind / current that gusts, and a travelling ripple that grows toward the free hem, so the sheet
// leans, sways and waves at its bottom edge. The banner shades it from its deformation (src/cine/banner.ts).
//
//   const c = new Cloth2D(nx, ny, w, h); c.setPin(k, x, y); c.free(k); c.step(dt, forces)
export interface Cloth2DForces {
  gravity: number;
  /** horizontal push at (x, y, row 0..1, time) in UI px / s^2 */
  wind: (x: number, y: number, row: number, t: number) => number;
  /** vertical ripple at (x, row, time) */
  ripple: (x: number, row: number, t: number) => number;
  drag: number;
}

export class Cloth2D {
  readonly n: number;
  x: Float32Array; y: Float32Array; px: Float32Array; py: Float32Array; inv: Float32Array;
  hx: Float32Array; hy: Float32Array;
  /** rest position in the sheet (UI px, top-left origin) */
  rx: Float32Array; ry: Float32Array;
  private ca: Int32Array; private cb: Int32Array; private cl: Float32Array; private ck: Float32Array;
  private acc = 0;
  t = 0;
  constructor(public nx: number, public ny: number, public w: number, public h: number) {
    const n = this.n = nx * ny;
    this.x = new Float32Array(n); this.y = new Float32Array(n); this.px = new Float32Array(n); this.py = new Float32Array(n);
    this.inv = new Float32Array(n).fill(1); this.hx = new Float32Array(n); this.hy = new Float32Array(n);
    this.rx = new Float32Array(n); this.ry = new Float32Array(n);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; this.rx[k] = (i / (nx - 1)) * w; this.ry[k] = (j / (ny - 1)) * h; }
    const A: number[] = [], B: number[] = [], L: number[] = [], K: number[] = [];
    const add = (i0: number, j0: number, i1: number, j1: number, k: number) => {
      if (i1 < 0 || i1 >= nx || j1 >= ny) return;
      const a = j0 * nx + i0, b = j1 * nx + i1;
      A.push(a); B.push(b); K.push(k); L.push(Math.hypot(this.rx[a] - this.rx[b], this.ry[a] - this.ry[b]));
    };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      add(i, j, i + 1, j, 1); add(i, j, i, j + 1, 1);
      add(i, j, i + 1, j + 1, 0.5); add(i, j, i - 1, j + 1, 0.5);
      add(i, j, i + 2, j, 0.3); add(i, j, i, j + 2, 0.3);
    }
    this.ca = Int32Array.from(A); this.cb = Int32Array.from(B); this.cl = Float32Array.from(L); this.ck = Float32Array.from(K);
  }
  idx(i: number, j: number) { return j * this.nx + i; }
  setPin(k: number, x: number, y: number) { this.inv[k] = 0; this.hx[k] = x; this.hy[k] = y; }
  free(k: number) { this.inv[k] = 1; }
  pinned(k: number) { return this.inv[k] === 0; }
  place(ox: number, oy: number) { for (let k = 0; k < this.n; k++) { this.x[k] = this.px[k] = this.rx[k] + ox; this.y[k] = this.py[k] = this.ry[k] + oy; } }

  step(dt: number, f: Cloth2DForces) {
    this.acc = Math.min(this.acc + Math.min(dt, 0.1), 0.05);
    const h = 1 / 120;
    while (this.acc >= h) { this.acc -= h; this.t += h; this.sub(h, f); }
  }
  private sub(h: number, f: Cloth2DForces) {
    const { x, y, px, py, inv, nx, ny } = this;
    const damp = 1 - Math.min(0.5, f.drag * h);
    for (let k = 0; k < this.n; k++) {
      if (inv[k] === 0) { px[k] = x[k]; py[k] = y[k]; x[k] = this.hx[k]; y[k] = this.hy[k]; continue; }
      const row = Math.floor(k / nx) / (ny - 1);
      const ax = f.wind(x[k], y[k], row, this.t), ay = f.gravity + f.ripple(this.rx[k], row, this.t);
      const vx = (x[k] - px[k]) * damp, vy = (y[k] - py[k]) * damp;
      px[k] = x[k]; py[k] = y[k];
      x[k] += vx + ax * h * h; y[k] += vy + ay * h * h;
    }
    const { ca, cb, cl, ck } = this;
    for (let it = 0; it < 6; it++) {
      for (let c = 0; c < ca.length; c++) {
        const a = ca[c], b = cb[c], wa = inv[a], wb = inv[b], ws = wa + wb;
        if (ws === 0) continue;
        const dx = x[b] - x[a], dy = y[b] - y[a];
        const len = Math.sqrt(dx * dx + dy * dy) || 1e-6;
        const s = ((len - cl[c]) / len) * ck[c] / ws;
        x[a] += dx * s * wa; y[a] += dy * s * wa; x[b] -= dx * s * wb; y[b] -= dy * s * wb;
      }
    }
  }
}
