// v8d: the UI toys' critters, painted at the UI density (d texels per UI px) as small lit models: every part is an
// analytic shape (an ellipsoid, a tapered limb, a spiral shell, a five-armed star) shaded by its surface normal with
// light from the top-left, quantised onto a hand-built hue-shifted ramp, inked round by one texel or two and casting
// a soft shadow down-right. Animation comes from a handful of cached frames per critter (leg cycles, a rippling foot,
// curling arm tips, a beating tail), never from per-frame repaints.
//
//   crabArt(frame, d)    hermit crab in a whelk shell, top-down heading up; frames 0..3 walk, 'wave' claws up
//   snailArt(frame, d)   a garden-of-the-sea snail crawling right; frames 0..3 ripple; 'in' retracted
//   starArt(frame, d, under)   a knobbly sea star (or its pale underside with tube feet); frames 0..3 creep
//   barnArt(state, d)    a barnacle: 'shut' | 'open' (feathery cirri out) | 'pop' (an empty crater)
//   fishArt(frame, d, blink)   a regal blue tang, side view facing left; frames 0..3 swim
//   bubbleHD(r, d)       a bubble: refracting rim, darker lower edge, a window highlight
import { hx, lerpC, type C } from './pixel/decor';
import { tagUi } from './pixel/hd';

const ramp = (...s: string[]) => s.map(hx);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const tone = (r: C[], t: number): C => r[clamp(Math.round(t), 0, r.length - 1)];
const INK = hx('#160a12');
const L3 = (() => { const v = [-0.5, -0.66, 0.56]; const n = Math.hypot(v[0], v[1], v[2]); return v.map((x) => x / n); })();

const P = {
  crab: ramp('#2a0610', '#4e0c16', '#7a1618', '#a8261c', '#d03e22', '#ec6230', '#fa8c48', '#ffb878', '#ffe0b4'),
  shell: ramp('#2c1a14', '#4a2e20', '#6e4a30', '#946a44', '#b88c5c', '#d4ac7a', '#e8c89c', '#f6e2c0', '#fff6e4'),
  band: ramp('#24100c', '#3e1c12', '#5c2c18', '#7c3e20', '#9a522a'),
  lip: ramp('#5a1a2a', '#8e2e44', '#c44c64', '#e8768a', '#ffaab4', '#ffd8dc'),
  snail: ramp('#2a1404', '#4c260a', '#784010', '#a45e18', '#cc8226', '#e8a83e', '#f8cc66', '#fff0b0'),
  foot: ramp('#1e2018', '#343828', '#4e5438', '#6a7248', '#8a925c', '#aab27a', '#cad09e', '#e8eccc'),
  star: ramp('#3a0a06', '#64140a', '#96220e', '#c43614', '#e8541e', '#fa7c30', '#ffa452', '#ffcc88', '#fff0cc'),
  under: ramp('#6a3a2a', '#9a6248', '#c89070', '#e8b896', '#f8d8b8', '#fff2e0'),
  barn: ramp('#1a1620', '#302a32', '#4a4248', '#665c5c', '#857a72', '#a69a8c', '#c8bcaa', '#ece4d2'),
  cirri: ramp('#5a2a1a', '#a8563a', '#e08a5c', '#ffbc8c', '#ffe4c8'),
  tang: ramp('#060a2a', '#0c1650', '#122886', '#1a3cb8', '#2a5ce0', '#4a84f4', '#7cb0ff', '#b8d8ff'),
  black: ramp('#04040c', '#0c0c1a', '#181a2c', '#262a42'),
  yellow: ramp('#5a3a04', '#9a6a08', '#d8a010', '#f8c828', '#ffe466', '#fff6b0'),
};

/** an ellipsoid at (cx, cy), radii rx / ry, rotated rot: null outside, else its diffuse light (-1..1) */
function ell(u: number, v: number, cx: number, cy: number, rx: number, ry: number, rot = 0) {
  const c = Math.cos(rot), s = Math.sin(rot), du = u - cx, dv = v - cy;
  const a = (du * c + dv * s) / rx, b = (-du * s + dv * c) / ry, q = a * a + b * b;
  if (q > 1) return null;
  const nz = Math.sqrt(1 - q);
  // the normal in screen space (un-rotated)
  const nxL = a / rx * Math.min(rx, ry), nyL = b / ry * Math.min(rx, ry);
  const nx = nxL * c - nyL * s, ny = nxL * s + nyL * c;
  const n = Math.hypot(nx, ny, nz) || 1;
  return { q, a, b, dif: (nx * L3[0] + ny * L3[1] + nz * L3[2]) / n };
}
/** a tapered limb from (ax, ay) r0 to (bx, by) r1: null outside, else its cylinder light and position */
function limb(u: number, v: number, ax: number, ay: number, bx: number, by: number, r0: number, r1: number) {
  const L = Math.hypot(bx - ax, by - ay) || 1e-3, dx = (bx - ax) / L, dy = (by - ay) / L;
  const s = (u - ax) * dx + (v - ay) * dy, k = clamp(s / L, 0, 1);
  const qx = ax + dx * k * L, qy = ay + dy * k * L, r = r0 + (r1 - r0) * k;
  const dd = Math.hypot(u - qx, v - qy);
  if (dd > r) return null;
  const t = ((u - qx) * -dy + (v - qy) * dx) / r;
  const along = ((u - qx) * dx + (v - qy) * dy) / r;     // the rounded end caps
  const nz = Math.sqrt(Math.max(0, 1 - t * t - along * along * 0.6));
  const nx = -dy * t + dx * along * 0.6, ny = dx * t + dy * along * 0.6;
  return { k, t, dif: nx * L3[0] + ny * L3[1] + nz * L3[2] };
}
type Layer = (u: number, v: number, e: number) => C | null;
const cache = new Map<string, HTMLCanvasElement>();
/** paint layers (front first) into a uw x uh UI px canvas at d texels per UI px, ink it round, cast a shadow */
function build(key: string, uw: number, uh: number, d: number, layers: Layer[], o: { ink?: number; shadow?: number } = {}): HTMLCanvasElement {
  const hit = cache.get(key); if (hit) return hit;
  const W = Math.round(uw * d), H = Math.round(uh * d), e = 1 / d;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d')!, img = ctx.createImageData(W, H), D = img.data;
  const solid = new Uint8Array(W * H);
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    const u = (X + 0.5) / d, v = (Y + 0.5) / d;
    for (const f of layers) {
      const c = f(u, v, e);
      if (!c) continue;
      const i = (Y * W + X) * 4; D[i] = c[0]; D[i + 1] = c[1]; D[i + 2] = c[2]; D[i + 3] = 255; solid[Y * W + X] = 1;
      break;
    }
  }
  // ink: every empty texel within `ink` texels of the shape
  const ik = o.ink ?? Math.max(1, Math.round(d * 0.55));
  const inkM = new Uint8Array(W * H);
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    if (solid[Y * W + X]) continue;
    let near = false;
    for (let j = -ik; j <= ik && !near; j++) for (let i = -ik; i <= ik; i++) {
      if (Math.abs(i) + Math.abs(j) > ik + (ik > 1 ? 0 : 1)) continue;
      const x2 = X + i, y2 = Y + j;
      if (x2 >= 0 && y2 >= 0 && x2 < W && y2 < H && solid[y2 * W + x2]) { near = true; break; }
    }
    if (near) { inkM[Y * W + X] = 1; const k = (Y * W + X) * 4; D[k] = INK[0]; D[k + 1] = INK[1]; D[k + 2] = INK[2]; D[k + 3] = 255; }
  }
  // a soft shadow down-right
  const sx = Math.round(d * 0.9), sy = Math.round(d * 1.1), sa = o.shadow ?? 80;
  if (sa > 0) for (let Y = H - 1; Y >= 0; Y--) for (let X = W - 1; X >= 0; X--) {
    const i = (Y * W + X) * 4; if (D[i + 3]) continue;
    const x2 = X - sx, y2 = Y - sy;
    if (x2 >= 0 && y2 >= 0 && (solid[y2 * W + x2] || inkM[y2 * W + x2])) { D[i + 3] = sa; }
  }
  ctx.putImageData(img, 0, 0);
  tagUi(cv, uw, uh);
  cache.set(key, cv);
  return cv;
}

// ------------------------------------------------------------------ hermit crab
export const CRAB_W = 26, CRAB_H = 28;
/** the hermit crab, top-down, heading up: frames 0..3 walk (legs stepping in pairs), 'wave' = claws thrown up */
export function crabArt(f: number | 'wave', d: number): HTMLCanvasElement {
  return build(`crab|${f}|${d}`, CRAB_W, CRAB_H, d, (() => {
    const ph = typeof f === 'number' ? (f / 4) * Math.PI * 2 : 0, wave = f === 'wave';
    const cx = 13;
    // legs: two walking pairs per side, each base -> knee -> tip, stepping in alternation
    const legs: [number, number, number, number, number, number][] = [];
    for (const sd of [-1, 1]) for (let i = 0; i < 2; i++) {
      const sw = Math.sin(ph + i * Math.PI + (sd > 0 ? Math.PI : 0)) * 1.3;
      const by = 11.2 + i * 1.7, bx = cx + sd * 3.6;
      legs.push([bx, by, cx + sd * (7.4 + i * 0.4), by - 1.4 + sw * 0.6 + i * 0.6, cx + sd * (10.2 + i * 0.6), by + 1.6 + sw + i * 1.4]);
    }
    const legL: Layer = (u, v) => {
      for (const [ax, ay, kx, ky, tx, ty] of legs) {
        const a = limb(u, v, ax, ay, kx, ky, 0.85, 0.7), b = a ? null : limb(u, v, kx, ky, tx, ty, 0.7, 0.32);
        const q = a ?? b; if (!q) continue;
        let t = 3.6 + q.dif * 3.2;
        if (b && b.k > 0.82) t -= 2.2;                                     // the dark dactyl tip
        if ((a && a.k > 0.9) || (b && b.k < 0.08)) t -= 1.2;              // the knee joint
        if (Math.abs(q.t) < 0.25 && q.dif > 0.45) t += 1;                 // a lit ridge
        return tone(P.crab, t);
      }
      return null;
    };
    // the claws: the big one on the left, the small one on the right
    const armY = wave ? 4.2 : 7;
    const claws = [
      { ax: cx - 2.8, ay: 9.6, kx: cx - 6, ky: armY + 1.6, chx: cx - 7.2, chy: armY - 1.6, rx: 2.7, ry: 2, rot: wave ? -1.2 : -0.9, r: 1.15 },
      { ax: cx + 2.8, ay: 9.8, kx: cx + 5, ky: armY + 2.2, chx: cx + 5.8, chy: armY + 0.2, rx: 1.8, ry: 1.3, rot: wave ? 1.3 : 1, r: 0.8 },
    ];
    const clawL: Layer = (u, v) => {
      for (const c of claws) {
        const ch = ell(u, v, c.chx, c.chy, c.rx, c.ry, c.rot);
        if (ch) {
          // the chela: a lit dome with granules; the moveable finger split off by a dark cut
          const cut = Math.abs(ch.b - 0.15 + ch.a * 0.1) < 0.09 && ch.a < -0.05;
          if (cut) return P.crab[0];
          let t = 4.4 + ch.dif * 3.4;
          if (ch.a < -0.7) t -= 2;                                          // the dark fingertips
          const g = Math.sin(u * 4.6) * Math.sin(v * 4.6);
          if (g > 0.82 && ch.q < 0.7) t += 1.6;
          return tone(P.crab, t);
        }
        const a = limb(u, v, c.ax, c.ay, c.kx, c.ky, c.r, c.r * 0.9) ?? limb(u, v, c.kx, c.ky, c.chx, c.chy, c.r * 0.9, c.r * 0.8);
        if (a) return tone(P.crab, 3.4 + a.dif * 3.2 + (Math.abs(a.t) < 0.3 && a.dif > 0.4 ? 1 : 0));
      }
      return null;
    };
    // eyes on stalks, antennae sweeping forward
    const eyeL: Layer = (u, v, e) => {
      for (const sd of [-1, 1]) {
        const ex = cx + sd * 1.7, ey = 4.6;
        const eb = ell(u, v, ex, ey, 0.95, 0.95);
        if (eb) return (u - ex + 0.35) ** 2 + (v - ey + 0.35) ** 2 < 0.12 ? hx('#ffffff') : tone(P.black, 1 + eb.dif * 2.4);
        const st = limb(u, v, cx + sd * 1.1, 8.2, ex, ey + 0.6, 0.55, 0.45);
        if (st) return tone(P.crab, 4.6 + st.dif * 2.6);
        // antennae: thin curved whips
        for (const k of [0, 1]) {
          const ax = cx + sd * (0.5 + k * 0.4), len = 7 - k * 1.5;
          const tt = (8 - v) / len;
          if (tt < 0 || tt > 1) continue;
          const xx = ax + sd * (tt * tt * (4.5 + k * 2) + tt * 0.6);
          if (Math.abs(u - xx) < e * 0.75 + (1 - tt) * 0.15) return tone(P.crab, k ? 6 : 5);
        }
      }
      return null;
    };
    // the carapace front poking out of the shell
    const bodyL: Layer = (u, v) => {
      const b = ell(u, v, cx, 9.6, 4, 3);
      if (!b) return null;
      let t = 4.4 + b.dif * 3.4;
      if (Math.abs(b.a) < 0.1 && b.b < 0) t -= 1.4;                       // the cervical groove
      if (Math.sin(u * 5.3 + 1) * Math.sin(v * 5.3) > 0.85) t += 1.4;     // granules
      return tone(P.crab, t);
    };
    // the shell: a whelk, spire toward the back, its aperture with a pink lip framing the crab
    const shellL: Layer = (u, v) => {
      const apx = cx + 0.6, apy = 24.6;
      const s = ell(u, v, cx, 17.6, 7, 8.6);
      const lip = ell(u, v, cx, 11.6, 5.4, 2.9);
      if (lip && !s) return tone(P.lip, 2.6 + lip.dif * 2.6);
      if (lip && lip.q > 0.55) return tone(P.lip, 2.4 + lip.dif * 2.6 + (lip.q > 0.85 ? -1 : 0));
      if (lip) return tone(P.shell, 0.6);                                // the dark interior of the aperture
      if (!s) return null;
      // spiral whorls round the apex: sutures, spiral colour bands, growth lines
      const du = u - apx, dv = v - apy, rr = Math.hypot(du, dv), ang = Math.atan2(dv, du);
      const w = ang / (Math.PI * 2) + Math.log(rr + 0.6) / 0.62;
      const fw = w - Math.floor(w);
      let t = 4.2 + s.dif * 3.6;
      if (fw < 0.07) return tone(P.shell, t - 3);                         // the suture
      if (fw < 0.2) t -= 0.9;                                             // the whorl rolls down into it
      if (fw > 0.42 && fw < 0.62) return tone(P.band, 1.2 + s.dif * 3);   // a spiral band
      if (Math.abs(Math.sin(ang * 14 + rr)) < 0.12) t -= 0.7;             // growth lines
      return tone(P.shell, t);
    };
    return [eyeL, clawL, bodyL, shellL, legL];
  })());
}

// ------------------------------------------------------------------ snail
export const SNAIL_W = 22, SNAIL_H = 15;
/** a sea snail crawling right: frames 0..3 (the foot ripples, the tentacles sway); 'in' = withdrawn into its shell */
export function snailArt(f: number | 'in', d: number): HTMLCanvasElement {
  return build(`snail|${f}|${d}`, SNAIL_W, SNAIL_H, d, (() => {
    const inn = f === 'in', ph = typeof f === 'number' ? (f / 4) * Math.PI * 2 : 0;
    const stretch = inn ? 0 : Math.sin(ph) * 0.7;
    const sx = 9.2, sy = inn ? 8.4 : 7.2, sr = 5.6;
    const shellL: Layer = (u, v) => {
      const s = ell(u, v, sx, sy, sr, sr * 0.92);
      if (!s) return null;
      const ax = sx + 0.9, ay = sy - 0.2, du = u - ax, dv = v - ay, rr = Math.hypot(du, dv), ang = Math.atan2(dv, du);
      const w = -ang / (Math.PI * 2) + rr / 2.05;
      const fw = w - Math.floor(w);
      let t = 3.8 + s.dif * 3.8;
      if (fw < 0.09) return tone(P.snail, t - 3.2);
      if (fw > 0.84) t -= 1;
      if (fw > 0.36 && fw < 0.5) t -= 1.8;                                // the dark spiral band
      if (rr < 0.7) t -= 1.5;
      if (inn && s.a > 0.35 && s.b > 0.25) return tone(P.band, 2 + s.dif * 2);  // the operculum plugging the aperture
      return tone(P.snail, t);
    };
    const bodyL: Layer = (u, v, e) => {
      if (inn) return null;
      // tentacles: two upper (with eyes) and a short lower one
      for (const [bx, by, tx, ty, r] of [[17.6 + stretch, 8.2, 20.4 + stretch + Math.sin(ph) * 0.4, 3.2, 0.5], [16.8 + stretch, 8.4, 18.4 + stretch + Math.sin(ph + 1) * 0.4, 4.2, 0.45], [18.6 + stretch, 9.6, 21 + stretch, 9.2, 0.38]] as const) {
        const eye = ty < 6 ? ell(u, v, tx, ty, 0.6, 0.6) : null;
        if (eye) return tone(P.black, 1 + eye.dif * 2);
        const q = limb(u, v, bx, by, tx, ty, r, r * 0.7);
        if (q) return tone(P.foot, 3.6 + q.dif * 3);
      }
      // the foot: a long low body with a raised head, its edge translucent, rough skin
      const x0 = 1.2, x1 = 19.4 + stretch;
      if (u < x0 || u > x1 + 1) return null;
      const k = (u - x0) / (x1 - x0);
      const top = 10.6 - (k > 0.72 ? (k - 0.72) / 0.28 * 2.8 : 0) - Math.sin(k * Math.PI * 3 - ph) * 0.25;
      const bot = 13.4;
      const head = ell(u, v, x1 - 1.2, 9.6, 2.4, 2.2);
      if (!head && (v < top || v > bot)) return null;
      if (!head && k < 0.06 && v < top + (0.06 - k) * 30) return null;
      const p = head ? 0.4 : (v - top) / (bot - top);
      let t = head ? 3.6 + head.dif * 3.4 : 5 - p * 3.4;
      if (!head && p > 0.78) t = 6.4;                                     // the translucent sole edge
      if (Math.sin(u * 3.9 - ph) * Math.sin(v * 3.9) > 0.8) t += 1.2;     // rough skin bumps
      if (Math.abs(v - bot + e) < e * 0.8 && Math.sin(u * 2.1 - ph * 2) > 0.2) t = 2;   // the ripple waves along the sole
      return tone(P.foot, t);
    };
    return [shellL, bodyL];
  })());
}

// ------------------------------------------------------------------ sea star
export const STAR_S = 19;
/** a knobbly sea star, top-down; frames 0..3 creep (the arm tips lift and curl in turn); under = its pale underside */
export function starArt(f: number, d: number, under = false): HTMLCanvasElement {
  return build(`star|${f}|${d}|${under}`, STAR_S, STAR_S, d, (() => {
    const c = STAR_S / 2, R = 8.6, th0 = -Math.PI / 2 + (f % 4) * 0.05;
    const armLen = (k: number) => 1 + 0.08 * Math.sin((f / 4) * Math.PI * 2 + k * 1.3);
    const rad = (ang: number) => {
      const k = Math.round(((ang - th0) / (Math.PI * 2 / 5)) + 5) % 5;
      const m = Math.abs(Math.cos(2.5 * (ang - th0)));
      return R * armLen(k) * (0.36 + 0.64 * Math.pow(m, 1.6));
    };
    const height = (u: number, v: number) => { const du = u - c, dv = v - c, r = Math.hypot(du, dv); return 1 - r / rad(Math.atan2(dv, du)); };
    const starL: Layer = (u, v, e) => {
      const h = height(u, v);
      if (h < 0) return null;
      const hx2 = height(u + e, v) - height(u - e, v), hy2 = height(u, v + e) - height(u, v - e);
      const nx = -hx2 * 3.2, ny = -hy2 * 3.2, nz = 0.5 + Math.min(0.5, h);
      const n = Math.hypot(nx, ny, nz), dif = (nx * L3[0] + ny * L3[1] + nz * L3[2]) / n;
      const du = u - c, dv = v - c, r = Math.hypot(du, dv), ang = Math.atan2(dv, du);
      const ak = Math.round((ang - th0) / (Math.PI * 2 / 5));
      const aa = th0 + ak * (Math.PI * 2 / 5), along = du * Math.cos(aa) + dv * Math.sin(aa), across = -du * Math.sin(aa) + dv * Math.cos(aa);
      if (under) {
        let t = 2.6 + dif * 2.6;
        if (Math.abs(across) < 0.45 && along > 1.2) t = 0.6;                       // the ambulacral groove
        else if (Math.abs(Math.abs(across) - 0.75) < 0.3 && along > 1.4 && Math.sin(along * 4.4) > 0) t = 5;   // tube feet
        if (r < 1.3) t = r < 0.7 ? 0 : 1.2;                                        // the mouth
        return tone(P.under, t);
      }
      let t = 3.6 + dif * 4;
      // tubercles: rows of lit knobs along each arm, a ring of them round the disc
      const kn = (a0: number, c0: number, rr: number) => { const q = Math.hypot(along - a0, across - c0); return q < rr ? (along - a0 + across - c0 < 0 ? 2 : 0.2) : q < rr + 0.35 && along - a0 + across - c0 > 0 ? -1.2 : 0; };
      for (const a0 of [1.8, 3.3, 4.7, 6]) { const kk = kn(a0, 0, 0.55 - a0 * 0.04); if (kk) { t += kk; break; } }
      for (const a0 of [2.4, 3.9]) for (const c0 of [-1, 1]) { const kk = kn(a0, c0 * (1.1 - a0 * 0.12), 0.38); if (kk) t += kk; }
      if (Math.hypot(du - 1.1, dv + 0.6) < 0.55) return tone(P.yellow, 3.4 + dif * 2);   // the madreporite
      if (h < 0.1) t -= 1;
      return tone(P.star, t);
    };
    return [starL];
  })());
}

// ------------------------------------------------------------------ barnacle
export const BARN_S = 9;
/** a barnacle (side-on, a little volcano): 'shut', 'open' (cirri combing the water), 'pop' (an empty crater) */
export function barnArt(st: 'shut' | 'open' | 'pop', d: number, frame = 0): HTMLCanvasElement {
  return build(`barn|${st}|${frame}|${d}`, BARN_S, BARN_S, d, (() => {
    const cx = 4.5, base = 8.2;
    const coneL: Layer = (u, v, e) => {
      // a truncated cone: wide base, narrower top with the opening
      const k = (base - v) / 5;
      if (k < 0 || k > 1) return null;
      const hw = 4 - k * 2.2;
      if (Math.abs(u - cx) > hw) return null;
      const t0 = (u - cx) / hw;
      // wall plates: vertical ridges, lit on their left flanks, dark sutures
      const pl = (t0 + 1) * 2.5, fp = pl - Math.floor(pl);
      let t = 4 - t0 * 2 + (1 - k) * 0.6;
      if (fp < 0.12) t -= 2.2; else if (fp < 0.45) t += 0.8;
      if (Math.floor(k * 4) !== Math.floor((k + e / 5) * 4)) t -= 0.8;     // growth bands
      if (k > 0.86) t = 6 - t0;                                         // the rim
      return tone(P.barn, t);
    };
    const topL: Layer = (u, v) => {
      // the opening on top (an ellipse seen at an angle)
      const o = ell(u, v, cx, 3.4, 1.9, 0.75);
      if (!o) return null;
      if (st === 'pop') return o.q > 0.6 ? P.barn[1] : P.barn[0];
      if (st === 'shut') return o.b < -0.1 ? tone(P.barn, 6) : Math.abs(o.a) < 0.16 ? INK : tone(P.barn, 3.6 - o.a * 1.5);
      return P.barn[0];
    };
    const cirriL: Layer = (u, v, e) => {
      if (st !== 'open') return null;
      // feathery cirri fanning up out of the opening, curling over at their tips
      for (let i = 0; i < 5; i++) {
        const a = -0.9 + i * 0.45 + Math.sin(frame + i) * 0.08;
        for (let s = 0; s < 1; s += 0.08) {
          const x = cx + Math.sin(a) * s * 3.6 + Math.sin(s * 3) * 0.3 * a, y = 3.2 - Math.cos(a) * s * 3.4 + s * s * 1.2;
          if (Math.hypot(u - x, v - y) < e * 0.8 + 0.12) return tone(P.cirri, 4 - s * 2.4);
          if (s > 0.3 && Math.abs(u - x - Math.cos(a) * 0.5) < e * 0.6 && Math.abs(v - y + 0.25) < e * 0.6) return tone(P.cirri, 2);
        }
      }
      return null;
    };
    return [cirriL, topL, coneL];
  })());
}

// ------------------------------------------------------------------ blue tang
export const FISH_W = 24, FISH_H = 15;
/** a regal blue tang, side view facing left; frames 0..3 swim (the tail beats, the pectoral fin flutters) */
export function fishArt(f: number, d: number, blink = false): HTMLCanvasElement {
  return build(`fish|${f}|${d}|${blink}`, FISH_W, FISH_H, d, (() => {
    const ph = (f / 4) * Math.PI * 2, beat = Math.sin(ph) * 1.1;
    const cx = 10.6, cy = 7.6;
    const eyeL: Layer = (u, v) => {
      const e = ell(u, v, 5.2, 6.4, 1.15, 1.15);
      if (!e) return null;
      if (blink) return tone(P.tang, 3 + e.dif * 2);
      if ((u - 4.85) ** 2 + (v - 6.05) ** 2 < 0.12) return hx('#ffffff');
      return e.q > 0.55 ? tone(P.yellow, 2.4 + e.dif * 2) : tone(P.black, 0.6 + e.dif);
    };
    const finL: Layer = (u, v, e) => {
      // the pectoral fin, translucent yellow, its rays
      const pf = ell(u, v, 8.6 + Math.sin(ph * 2) * 0.2, 8.6, 1.9, 1, 0.5 + Math.sin(ph * 2) * 0.25);
      if (pf) return Math.sin((u - 8.6) * 7 + (v - 8.6) * 4) > 0.6 ? tone(P.yellow, 3) : tone(P.yellow, 4.2 + pf.dif);
      void e;
      return null;
    };
    const bodyL: Layer = (u, v, e) => {
      // a deep oval body tapering to the snout and to the tail stem
      const k = (u - 2.4) / 16.4;
      if (k < 0 || k > 1) return null;
      const hw = 5.6 * Math.pow(Math.sin(Math.PI * Math.pow(k, 0.85)), 0.8) + (k > 0.9 ? 0.6 : 0);
      const mid = cy - (k < 0.2 ? (0.2 - k) * 2 : 0);
      if (Math.abs(v - mid) > hw) return null;
      const t0 = (v - mid) / Math.max(0.5, hw);
      const nz = Math.sqrt(Math.max(0, 1 - t0 * t0)), dif = t0 * L3[1] + nz * L3[2] + (k < 0.3 ? (0.3 - k) * L3[0] * -2 : 0);
      // the black 'palette': a band from behind the eye arching back to the tail, with the blue window inside it
      const band = Math.abs(v - (mid - 1.4 + Math.sin(k * Math.PI) * -1.6 + k * 2.6)) < 1.25 + Math.sin(k * Math.PI) * 0.6 && k > 0.18 && k < 0.95;
      const window = ell(u, v, 11.4, 6.4, 3.4, 1.05, 0.08);
      if (band && !window) return tone(P.black, 1 + dif * 2);
      if (k > 0.86) return tone(P.yellow, 2.6 + dif * 2.6);              // the yellow tail stem
      let t = 3.6 + dif * 3.2;
      if (Math.abs(t0) > 0.9) t -= 1;
      if (Math.abs(u - 7.2 - Math.abs(t0) * 0.6) < e * 0.8 && Math.abs(t0) < 0.7) t -= 1.2;   // the gill cover
      if (u < 3.4 && Math.abs(v - mid - 0.6) < e * 0.7) return INK;        // the mouth line
      return tone(P.tang, t);
    };
    const finsL: Layer = (u, v, e) => {
      // dorsal and anal fins: blue with a black margin, rays; the forked yellow tail
      const k = (u - 4) / 13;
      if (k > 0 && k < 1) {
        const top = cy - 5.6 * Math.pow(Math.sin(Math.PI * Math.pow(clamp((u - 2.4) / 16.4, 0, 1), 0.85)), 0.8);
        const fd = top - v, fb = v - (2 * cy - top);
        const fh = 1.8 * Math.sin(Math.PI * k);
        if (fd > -0.2 && fd < fh) return fd > fh - e * 1.6 ? tone(P.black, 1) : Math.sin(u * 3) > 0.55 ? tone(P.tang, 2.6) : tone(P.tang, 3.6 + (fd < 0.5 ? 0 : 0.6));
        if (fb > -0.2 && fb < fh * 0.85) return fb > fh * 0.85 - e * 1.6 ? tone(P.black, 1) : Math.sin(u * 3) > 0.55 ? tone(P.tang, 2.4) : tone(P.tang, 3.2);
      }
      const tx = u - 18.4, ty = v - cy - beat * (tx / 5);
      if (tx > 0 && tx < 5.2) {
        const spread = 0.9 + tx * 0.95, fork = tx > 3.4 && Math.abs(ty) < (tx - 3.4) * 1.1;
        if (Math.abs(ty) < spread && !fork) return Math.abs(Math.abs(ty) - spread) < e * 1.4 ? tone(P.yellow, 1.6) : tone(P.yellow, 4.2 - tx * 0.35 + (Math.sin(ty * 5) > 0.7 ? -1 : 0));
      }
      return null;
    };
    return [eyeL, finL, bodyL, finsL];
  })());
}

// ------------------------------------------------------------------ bubble
/** a bubble (radius r UI px): a thin refracting rim, bright top-left, darker bottom-right, a window highlight */
export function bubbleHD(r: number, d: number): HTMLCanvasElement {
  const S = Math.ceil(r * 2 + 1);
  return build(`bub|${r}|${d}`, S, S, d, [(u, v, e) => {
    const c = S / 2, du = u - c, dv = v - c, q = Math.hypot(du, dv) / r;
    if (q > 1) return null;
    if (q > 1 - Math.max(e * 1.2, 0.18) / r * 1.4) return lerpC(hx('#4a90a8'), hx('#e8fcff'), clamp((-du - dv) / (r * 1.4) + 0.5, 0, 1));
    if (Math.hypot(du + r * 0.38, dv + r * 0.38) < r * 0.24) return hx('#ffffff');
    if (q > 0.72 && du + dv > r * 0.6) return hx('#8fd0dc');
    return null;
  }], { ink: 0, shadow: 0 });
}
/** the alpha bubbles should be drawn with over the scene (their body is see-through: only the rim and glints paint) */
export const BUBBLE_ALPHA = 0.9;

// ------------------------------------------------------------------ per-frame strands (texel precise)
const KELP_CSS = ['#0c1a08', '#18300c', '#264812', '#386216', '#4e7c1c', '#6a9624', '#8cae30', '#b2c648', '#dce080'];
const ROPE_CSS = ['#1a0e08', '#30200e', '#4a3214', '#66461c', '#846026', '#a27a34', '#be9648', '#d6b266', '#eed294'];
/** sample a polyline every ~0.7 texel: points with their unit normal and fraction along */
function sample(pts: [number, number][], e: number) {
  const out: { x: number; y: number; nx: number; ny: number; k: number; s: number }[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], L = Math.hypot(x1 - x0, y1 - y0) || 1e-3;
    const nx = -(y1 - y0) / L, ny = (x1 - x0) / L;
    for (let q = 0; q < L; q += e * 0.7) out.push({ x: x0 + ((x1 - x0) * q) / L, y: y0 + ((y1 - y0) * q) / L, nx, ny, k: (acc + q) / (total || 1), s: acc + q });
    acc += L;
  }
  return out;
}
/**
 * a translucent kelp blade along pts (UI px) drawn straight into a 2D context whose transform is hd canvas px per UI px:
 * an ink rim, a back-lit margin on the lit side, the olive body, a dark midrib with a lit flank, ruffled folds. Every
 * texel is snapped, so it stays crisp while it sways.
 */
export function drawBlade(c: CanvasRenderingContext2D, hd: number, pts: [number, number][], w: number, o: { alpha?: number; seed?: number; shadow?: boolean } = {}) {
  const e = 1 / hd, snap = (v: number) => Math.round(v * hd) / hd, a0 = o.alpha ?? 1;
  const seg = sample(pts, e);
  for (const pass of [0, 1, 2]) for (const g of seg) {
    const hw = (w / 2) * Math.min(1, g.k * 4 + 0.35) * (g.k > 0.8 ? Math.max(0.25, (1 - g.k) / 0.2) : 1) * (1 + 0.12 * Math.sin(g.k * 40 + (o.seed ?? 0)));
    for (let j = -hw - e; j <= hw + e; j += e * 0.8) {
      const X = snap(g.x + g.nx * j), Y = snap(g.y + g.ny * j);
      if (pass === 0) { if (o.shadow !== false) { c.globalAlpha = 0.25 * a0; c.fillStyle = '#000'; c.fillRect(X + e * Math.round(hd * 0.8), Y + e * Math.round(hd), e, e); } continue; }
      if (pass === 1) { if (Math.abs(j) > hw) { c.globalAlpha = 0.9 * a0; c.fillStyle = '#120a10'; c.fillRect(X, Y, e, e); } continue; }
      if (Math.abs(j) > hw) continue;
      const t0 = j / hw, at = Math.abs(t0);
      let t = 4 + (at > 0.62 ? 1.6 : 0) + (t0 < -0.45 ? 1.4 : 0) - (t0 > 0.5 ? 1 : 0);
      if (at < 0.16) t = 2.4; else if (t0 < 0 && at < 0.3) t = 6.2;
      if (at > 0.7 && Math.sin(g.k * 60) > 0.6) t -= 2;
      c.globalAlpha = a0; c.fillStyle = KELP_CSS[Math.max(0, Math.min(8, Math.round(t)))];
      c.fillRect(X, Y, e, e);
    }
  }
  c.globalAlpha = 1;
}
/** a glossy amber gas bladder at (x, y), r UI px, drawn per frame */
export function drawBladder(c: CanvasRenderingContext2D, hd: number, x: number, y: number, r: number, alpha = 1) {
  const e = 1 / hd, snap = (v: number) => Math.round(v * hd) / hd;
  c.globalAlpha = alpha;
  for (let Y = -r - e; Y <= r + e; Y += e) for (let X = -r - e; X <= r + e; X += e) {
    const q = Math.hypot(X, Y) / r;
    if (q > 1 + e / r) continue;
    c.fillStyle = q > 1 - e / r * 0.9 ? '#120a10' : (X + r * 0.32) ** 2 + (Y + r * 0.32) ** 2 < r * r * 0.07 ? '#fff6c0' : X + Y > r * 0.45 ? '#bc8a22' : X + Y > -r * 0.15 ? '#e2b43c' : '#fde27a';
    c.fillRect(snap(x + X), snap(y + Y), e, e);
  }
  c.globalAlpha = 1;
}
/** a laid 3-strand rope along pts (UI px), wd thick, per frame at texel precision; frayed fibres past its end */
export function drawRope(c: CanvasRenderingContext2D, hd: number, pts: [number, number][], wd: number, o: { alpha?: number; fray?: number } = {}) {
  const e = 1 / hd, snap = (v: number) => Math.round(v * hd) / hd, a0 = o.alpha ?? 1, hw = wd / 2, pitch = wd * 1.15;
  const seg = sample(pts, e);
  for (const pass of [0, 1, 2]) for (const g of seg) for (let j = -hw - e; j <= hw + e; j += e * 0.8) {
    const X = snap(g.x + g.nx * j), Y = snap(g.y + g.ny * j);
    if (pass === 0) { c.globalAlpha = 0.28 * a0; c.fillStyle = '#000'; c.fillRect(X + e * Math.round(hd * 0.8), Y + e * Math.round(hd), e, e); continue; }
    if (pass === 1) { if (Math.abs(j) > hw - e * 0.5) { c.globalAlpha = a0; c.fillStyle = '#120a10'; c.fillRect(X, Y, e, e); } continue; }
    if (Math.abs(j) > hw - e * 0.5) continue;
    const t = j / hw, p = (g.s / pitch + t * 0.42) * 3, u = p - Math.floor(p);
    const cz = Math.sqrt(Math.max(0, 1 - t * t)), dif = t * (g.nx * -0.55 + g.ny * -0.7) + cz * 0.45;
    let tn = 3.2 + dif * 3.6 + Math.cos((u - 0.38) * Math.PI) * 1.5 - 0.3;
    if (u < 0.08 || u > 0.92) tn -= 2.6;
    c.globalAlpha = a0; c.fillStyle = ROPE_CSS[Math.max(0, Math.min(8, Math.round(tn)))];
    c.fillRect(X, Y, e, e);
  }
  // frayed fibres splaying out past the end
  const fl = o.fray ?? 0;
  if (fl > 0 && seg.length) {
    const g = seg[seg.length - 1], dx = g.ny, dy = -g.nx;
    for (let i = 0; i < 7; i++) {
      const off = (i / 6 - 0.5) * wd * 0.9, spread = (i / 6 - 0.5) * 0.8, L = fl * (0.6 + ((i * 37) % 10) / 22);
      for (let f = 0; f < L; f += e * 0.8) {
        c.globalAlpha = a0 * (1 - f / L * 0.5);
        c.fillStyle = ROPE_CSS[Math.max(2, 7 - Math.round(f / L * 3) - (i % 3 === 1 ? 2 : 0))];
        c.fillRect(snap(g.x + dx * f + g.nx * (off + spread * f)), snap(g.y + dy * f + g.ny * (off + spread * f)), e, e);
      }
    }
  }
  c.globalAlpha = 1;
}
