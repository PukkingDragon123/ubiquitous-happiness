// v8d "REAL MATERIALS": the kit's panel / button skins painted at the UI canvas density (d texels per UI px) with the
// material models of hd.ts. Same layouts, same insets (PAD) and the same looks as the 1x skins in skins.ts -- planked
// ship timber round dark water or pressed seaweed paper, rope-trimmed cards, driftwood signs, engraved brass, painted
// planks -- but each material is built like the real thing: butt-jointed planks whose growth rings flow round the
// knots, worn lit end grain at the seams, pegs and rusting nails, splits, water-darkened lower boards under a tide
// line; a moulded teal-painted inner chamfer, chipped; laid hemp rope lashing the corners; encrusting barnacles, tube
// worms, sponge and a translucent kelp frond with its gas bladder; glass with thickness and a soft reflection.
import { Px, hx, lerpC, hash, type C } from './decor';
import { M, Grain, tone, tone2, rope, fray, metal, flatMetal, rivetHD, screwHD, nailHD, pegHD, barnacle, tubeWorm, sponge, bladder, kelpHD, waterHD, paperHD, hdPx, tagUi } from './hd';

const INK = M.ink;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** distance in from a rounded rect's outer edge (UI px; < 0 outside) */
function inRR(u: number, v: number, w: number, h: number, r: number): number {
  const dl = u, dt = v, dr = w - u, db = h - v;
  const cx = dl < r ? r - dl : dr < r ? r - dr : 0, cy = dt < r ? r - dt : db < r ? r - db : 0;
  if (cx > 0 && cy > 0) return r - Math.hypot(cx, cy);
  return Math.min(dl, dt, dr, db);
}

/** an algae film over painted texels in a lobed ellipse (UI px): the wood under it greened by its own luminance (so
 *  the grain shows through), a golden diatom fringe round the edge */
function algaeHD(px: Px, d: number, cx: number, cy: number, rx: number, ry: number, seed: number, ok: (X: number, Y: number) => boolean, brown = false) {
  const G = brown ? [hx('#1e160a'), hx('#34280e'), hx('#4e3c14'), hx('#6a521c'), hx('#8a6c28'), hx('#a88a3a'), hx('#c4a654')] : [hx('#0a1e0a'), hx('#123210'), hx('#1c4a16'), hx('#28641c'), hx('#3a8024'), hx('#589c2e'), hx('#80b83e')];
  const F = [hx('#3a2a0c'), hx('#5c4414'), hx('#7e601e'), hx('#a07e2c'), hx('#c09c40')];
  for (let Y = Math.floor((cy - ry - 2) * d); Y <= (cy + ry + 2) * d; Y++) for (let X = Math.floor((cx - rx - 2) * d); X <= (cx + rx + 2) * d; X++) {
    if (!px.a(X, Y) || !ok(X, Y)) continue;
    const dx = ((X + 0.5) / d - cx) / rx, dy = ((Y + 0.5) / d - cy) / ry, ang = Math.atan2(dy, dx);
    const rr = 1 + 0.22 * Math.sin(ang * 3 + seed) + 0.12 * Math.sin(ang * 7 + seed * 2.3) + 0.05 * Math.sin(ang * 17 + seed);
    const q = Math.hypot(dx, dy) / rr;
    if (q > 1) continue;
    const c = px.get(X, Y), L = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255;
    if (q > 0.84) { px.set(X, Y, tone(F, L * 9)); continue; }
    px.set(X, Y, tone(G, L * 11 + (q < 0.5 ? 0.5 : 0)));
  }
}
/** a lumpy pink coralline crust over painted texels: grain shows through as ridges, pale growing rim, conceptacles */
function corallineHD(px: Px, d: number, cx: number, cy: number, rx: number, ry: number, seed: number, ok: (X: number, Y: number) => boolean) {
  const K = M.coral;
  const inB = (u: number, v: number) => { const dx = (u - cx) / rx, dy = (v - cy) / ry, a = Math.atan2(dy, dx); return Math.hypot(dx, dy) / (1 + 0.24 * Math.sin(a * 4 + seed) + 0.12 * Math.sin(a * 9 + seed * 1.7)); };
  for (let Y = Math.floor((cy - ry * 1.5) * d); Y <= (cy + ry * 1.5 + 1) * d; Y++) for (let X = Math.floor((cx - rx * 1.5) * d); X <= (cx + rx * 1.5 + 1) * d; X++) {
    if (!px.a(X, Y) || !ok(X, Y)) continue;
    const u = (X + 0.5) / d, v = (Y + 0.5) / d, q = inB(u, v);
    if (q > 1) { if (inB(u - 0.5, v - 0.6) <= 1) px.shade(X, Y, 0.62); continue; }
    const c = px.get(X, Y), L = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255;
    let t = 1.8 + L * 6;
    if (q > 0.86) t = inB(u + 0.6, v + 0.6) > 1 ? 1 : 5.6;
    const cu = u * 1.3, cv = v * 1.3, fx = cu - Math.floor(cu), fy = cv - Math.floor(cv);
    if (Math.hypot(fx - 0.5, fy - 0.5) < 0.2 && (Math.floor(cu) + Math.floor(cv)) % 2 === 0) t = fx + fy < 1 ? 5.8 : 2;
    px.set(X, Y, tone(K, t));
  }
}

// ------------------------------------------------------------------ the plank frame
/**
 * the ship-plank frame at density d: top and bottom boards run the full width over butt joints with the side boards,
 * each board a row of planks (rings round knots, seams with lit end grain, pegs and nails, splits), the outer edges
 * worn round, a teal-painted moulded chamfer round the opening (mitred, chipped back to wood), the lower boards soaked
 * dark below a tide line, rope lashings at every corner, and the sea's growth on the big ones
 */
/** frame options (the home panels): per-side board widths [l, t, r, b] (a side wider than ~14 UI px is built of two
 *  boards), another wood ramp, the opening's own lining painter, no rope lashing (iron-strapped chests) */
export interface FrameOpt {
  pad?: [number, number, number, number];
  wood?: C[];
  lining?: (px: Px, d: number, X0: number, Y0: number, TW: number, TH: number, inside: (X: number, Y: number) => boolean) => void;
  lash?: boolean;
  seed?: number;
}
export function frameHD(uw: number, uh: number, inset: 'water' | 'paper', d: number, o: FrameOpt = {}) {
  const px = hdPx(uw, uh, d), W = px.w, H = px.h, e = 1 / d;
  const big = uw >= 60 && uh >= 44, huge = uw >= 110 && uh >= 70;
  const F = big ? 7 : 5, rO = big ? 2.8 : 1.8;
  const gap = big ? 0.75 : 0.55, trim = big ? 1.15 : 0.8;
  const [pl, pt, pr, pb] = o.pad ?? [F, F, F, F];
  const PADS = [pt, pr, pb, pl];
  const WD = o.wood ?? M.wood;
  const WET = o.wood ? WD.map((c, i) => lerpC(c, WD[Math.max(0, i - 2)], 0.7)) : M.wet;
  const seed = o.seed ?? (uw * 7 + uh * 13) % 97;
  // each side's board(s): one board, or (wide sides) an outer and an inner board with their own grain
  const Bs = PADS.map((p) => p - gap - trim);
  const split = Bs.map((b) => (b > 13 ? b / 2 : 0));
  const G = Bs.map((b, i) => new Grain(i % 2 ? uh : uw, split[i] || b, seed + 11 + i * 13, { knots: big ? (i % 2 ? 0.8 : 1) : 0.5 }));
  const G2 = Bs.map((b, i) => (split[i] ? new Grain(i % 2 ? uh : uw, b - split[i], seed + 71 + i * 17, { knots: 0.7 }) : null));
  // the tide line: below it the boards are soaked dark
  const tideY = (u: number) => uh - pb * 0.55 - Math.min(uh * 0.22, 16) + Math.sin(u / 7.3 + seed) * 1.1 + Math.sin(u / 2.9) * 0.35;
  const O0x = pl, O0y = pt, O1x = uw - pr, O1y = uh - pb;
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    const u = (X + 0.5) / d, v = (Y + 0.5) / d;
    const r = inRR(u, v, uw, uh, rO);
    if (r < 0) continue;
    if (u > O0x && u < O1x && v > O0y && v < O1y) continue;      // the opening, painted below
    // the ink outline: one texel, heavier on the shaded bottom / right
    const heavy = (uh - v < 2 || uw - u < 2) ? 1.9 : 1;
    if (r < e * heavy) { px.set(X, Y, INK); continue; }
    // the moulded chamfer round the opening (mitred at the corners), then a dark gap into the glass
    const dOpen = Math.max(O0x - u, u - O1x, O0y - v, v - O1y);
    if (dOpen < gap) { px.set(X, Y, dOpen < gap * 0.5 ? INK : lerpC(INK, M.teal[0], 0.6)); continue; }
    if (dOpen < gap + trim) {
      const axis = Math.abs(O0x - u) <= dOpen + 1e-6 ? 3 : Math.abs(u - O1x) <= dOpen + 1e-6 ? 1 : Math.abs(O0y - v) <= dOpen + 1e-6 ? 0 : 2;
      const k = (dOpen - gap) / trim;    // 0 at the glass .. 1 at the board
      let t = [2.4, 3.6, 5.6, 4.6][axis] + (k > 0.7 ? 1 : 0) - (k < 0.25 ? 0.8 : 0);
      const along = axis % 2 === 0 ? u : v;
      // the paint is worn back to wood on the arrises and chipped here and there
      const ch = hash(Math.floor(along / 1.7), axis + seed);
      const chip = (ch > 0.86 && k > 0.2) || (k > 0.82 && ch > 0.6);
      if (chip) { px.set(X, Y, tone(WD, [4, 3.5, 6.5, 5][axis])); continue; }
      if (ch > 0.8 && k > 0.15) t -= 1.2;                     // the dark lip of paint round a chip
      const c = tone(M.teal, t);
      px.set(X, Y, v > tideY(u) ? lerpC(c, M.wet[2], 0.35) : c);
      continue;
    }
    // which board: top / bottom run the full width
    const side = v < pt ? 0 : v > uh - pb ? 2 : u < pl ? 3 : 1;
    let a = side === 0 ? v : side === 2 ? uh - v : side === 3 ? u : uw - u;
    const s = side % 2 === 0 ? u : v;
    let g = G[side], B = Bs[side], inner = false;
    if (split[side]) {
      // two boards: the seam between them an ink joint with occlusion on the inner board's outer edge
      const sp = split[side], ds = a - sp;
      if (Math.abs(ds) < e * 0.9) { px.set(X, Y, INK); continue; }
      if (ds > 0) { g = G2[side]!; a = ds; B = Bs[side] - sp; inner = true; } else B = sp;
    }
    const p = clamp(a / B, 0, 1);
    // the board's profile: the outer arris worn round, the face, the inner edge falling to the chamfer
    let prof = 0;
    const rnd = inner ? Math.max(0, 1 - a / 0.8) * 0.8 : Math.max(0, 1 - Math.min(a, r) / 1.05);   // the worn round outer edge (round at the corners too)
    if (side === 0) prof = rnd * 2.6 + (p < 0.35 ? 0.6 : 0) - (p > 0.85 ? 1 : 0);
    else if (side === 3) prof = rnd * 2 + (p < 0.35 ? 0.4 : 0) - (p > 0.85 ? 0.9 : 0);
    else if (side === 2) prof = -rnd * 2.6 - (p < 0.35 ? 0.6 : 0) + (p > 0.85 ? 1.1 : 0);
    else prof = -rnd * 2.2 - (p < 0.35 ? 0.4 : 0) + (p > 0.85 ? 0.8 : 0);
    let t = [5.6, 4.3, 4.6, 5.1][side] + prof + 0.7 * (1 - (u / uw + v / uh)) + g.at(s, a, e) * (side % 2 ? 0.95 : 1);
    // butt joints: the side boards end against the top / bottom boards (a dark joint, ambient occlusion under the top
    // board's overhang, the side board's end catching light at the bottom joint)
    if (side % 2 === 1) {
      const jt = v - pt, jb = uh - pb - v;
      if (jt < e * 1.05 || jb < e * 1.05) t = -1;
      else { if (jt < 1.4) t -= (1.4 - jt) * 1.3; if (jb < 0.7) t += 1; }
    }
    // soaked below the tide line (the line itself a darker dried edge)
    const ty = tideY(u), wk = v > ty ? (v - ty < 3 ? 0.55 : 1) : 0;
    if (Math.abs(v - ty) < e * 0.8 && v > pt * 0.5) t -= 1.1;
    px.set(X, Y, tone2(WD, WET, t, wk));
  }
  // ---- the opening
  const inside = (X: number, Y: number) => { const u = (X + 0.5) / d, v = (Y + 0.5) / d; return u > O0x && u < O1x && v > O0y && v < O1y; };
  const X0 = Math.ceil(O0x * d - 0.5), Y0 = Math.ceil(O0y * d - 0.5), TW = Math.round(O1x * d) - X0, TH = Math.round(O1y * d) - Y0;
  if (o.lining) o.lining(px, d, X0, Y0, TW, TH, inside);
  else if (inset === 'paper') paperHD(px, d, X0, Y0, TW, TH, { inside, curl: huge, back: M.wood[1], shadow: 2.4 });
  else waterHD(px, d, X0, Y0, TW, TH, { big, inside });
  // ---- fixings: pegs and nails from each board's plank layout
  const onBody = (X: number, Y: number) => { const u = (X + 0.5) / d, v = (Y + 0.5) / d; return inRR(u, v, uw, uh, rO) > e * 2 && Math.max(O0x - u, u - O1x, O0y - v, v - O1y) >= gap + trim; };
  if (big) {
    [...G.map((g, i) => [g, i, 0] as const), ...G2.map((g, i) => [g, i, split[i]] as const)].forEach(([g, side, off]) => {
      if (!g) return;
      for (const [s, a0, kind] of g.fix) {
        const a = a0 + off;
        const u = side === 0 || side === 2 ? s : side === 3 ? a : uw - a, v = side === 0 ? a : side === 2 ? uh - a : s;
        if (side % 2 === 1 && (v < pt + 3 || v > uh - pb - 3)) continue;
        if (u < pl + 6 && (v < pt + 6 || v > uh - pb - 6) || u > uw - pr - 6 && (v < pt + 6 || v > uh - pb - 6)) continue;
        if (!onBody(Math.round(u * d), Math.round(v * d))) continue;
        if (kind === 0) nailHD(px, d, u, v, 1.5, side === 2 ? 1.5 : 3); else pegHD(px, d, u, v, 0.8, kind === 2);
      }
    });
    // the side boards are pegged to the top / bottom boards at the joints
    for (const [u, v] of [[pl * 0.45, pt + 1.6], [uw - pr * 0.45, pt + 1.6], [pl * 0.45, uh - pb - 1.8], [uw - pr * 0.45, uh - pb - 1.8]]) pegHD(px, d, u, v, 0.7);
  }
  // ---- rope lashing round every corner: wraps across the top / bottom board and down the side board
  const okAll = (X: number, Y: number) => X >= 0 && Y >= 0 && X < W && Y < H;
  const rw = big ? 2.2 : 1.6, nW = big ? 3 : 2;
  for (const [cx, cy] of o.lash === false ? [] : [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
    const Fx = cx ? pr : pl, Fy = cy ? pb : pt;
    const dim = (cx + cy) * 0.7;
    for (let i = 0; i < nW; i++) {
      // across the horizontal board, near the corner
      const s = Fx + 1.4 + i * rw * 0.95, X = cx ? uw - s : s;
      const y0 = cy ? uh - 0.4 : 0.4, y1 = cy ? uh - Fy + gap + 0.2 : Fy - gap - 0.2;
      rope(px, d, X - (cx ? -0.5 : 0.5), y0, X + (cx ? -0.5 : 0.5), y1, rw, { dim, ok: okAll, phase: i * 0.33 });
      // down the vertical board
      const t = Fy + 1.4 + i * rw * 0.95, Yv = cy ? uh - t : t;
      const x0 = cx ? uw - 0.4 : 0.4, x1 = cx ? uw - Fx + gap + 0.2 : Fx - gap - 0.2;
      rope(px, d, x0, Yv - (cy ? -0.5 : 0.5), x1, Yv + (cy ? -0.5 : 0.5), rw, { dim: dim + (cx ? 0.5 : 0), ok: okAll, phase: i * 0.29 + 0.5 });
    }
  }
  // ---- the sea has moved in
  if (big) {
    const ringOk = (X: number, Y: number) => { const u = (X + 0.5) / d, v = (Y + 0.5) / d; return inRR(u, v, uw, uh, rO) > e * 1.5 && !(u > O0x && u < O1x && v > O0y && v < O1y); };
    algaeHD(px, d, uw * 0.42, uh - 3.5, 8, 2.8, 2.1, ringOk);
    algaeHD(px, d, uw * 0.52, uh - 4, 5, 2.6, 5.3, ringOk);
    barnacle(px, d, pl + 11, 2.3, 1.9, 1, { ok: ringOk });
    barnacle(px, d, pl + 14.6, 3.4, 1.4, 2, { ok: ringOk });
    barnacle(px, d, pl + 9.6, 4.6, 1.05, 3, { ok: ringOk });
    barnacle(px, d, 2.6, pt + 12, 1.5, 4, { ok: ringOk });
    barnacle(px, d, uw - pr - 14, uh - 3, 1.7, 5, { ok: ringOk });
    barnacle(px, d, uw - pr - 17.2, uh - 4.3, 1.1, 6, { ok: ringOk });
    if (huge) {
      algaeHD(px, d, uw * 0.85, uh - 3.4, 6, 2.6, 1.2, ringOk);
      algaeHD(px, d, uw - 3.4, uh * 0.72, 2.6, 7, 4.2, ringOk, true);
      algaeHD(px, d, 3.4, uh * 0.3, 2.6, 5, 0.7, ringOk, true);
      corallineHD(px, d, pl + 9, uh - 3.4, 4.6, 2.2, 3, ringOk);
      corallineHD(px, d, uw - 3.4, uh - pb - 12, 2.2, 4, 8, ringOk);
      tubeWorm(px, d, [[uw * 0.6, uh - 2.6], [uw * 0.6 + 2.5, uh - 3.4], [uw * 0.6 + 4.5, uh - 3], [uw * 0.6 + 5.6, uh - 4.6]], 0.55, { ok: ringOk });
      tubeWorm(px, d, [[uw * 0.27, uh - 2.4], [uw * 0.27 - 1.8, uh - 3.8], [uw * 0.27 - 1.2, uh - 5.2]], 0.5, { ok: ringOk });
      sponge(px, d, uw * 0.72, 3.2, 1.3, 2, { ok: ringOk });
      sponge(px, d, uw - 3.3, uh * 0.4, 1.1, 5, { ok: ringOk });
      // a kelp holdfast clamped to the left board low down, its frond climbing the side, a gas bladder at its foot
      const hy = uh - pb - 6;
      const pts: [number, number][] = [];
      const L = Math.min(32, uh * 0.42);
      for (let i = 0; i <= 14; i++) { const k = i / 14; pts.push([3.4 + Math.sin(k * 5.2 + 0.6) * 1.1 * k, hy - 1.4 - k * L]); }
      kelpHD(px, d, pts, 3.2, { ok: ringOk });
      bladder(px, d, 3.5, hy - 1.2, 1.15);
      for (const [dx, dy] of [[-1.6, 1.2], [1.5, 1.4], [0.2, 1.9], [-0.6, 0.6]]) rope(px, d, 3.4, hy, 3.4 + dx, hy + dy, 0.75, { R: [hx('#140e06'), hx('#2a1e0c'), hx('#423014'), hx('#5c441c'), hx('#7a5c28'), hx('#9a7838'), hx('#b8944c')], ok: ringOk, shadow: false });
    }
  }
  return tagUi(px.done(), uw, uh);
}

// ------------------------------------------------------------------ rope cards
/** a rope-trimmed card at density d: a laid rope round the edge (seized at each corner), dark water or paper inside */
export function ropeCardHD(uw: number, uh: number, inset: 'water' | 'paper', d: number) {
  const px = hdPx(uw, uh, d), e = 1 / d;
  const rw = 3.1, c = rw / 2 + 0.25;
  // the inset first (the rope lies over its edge)
  const inside = (X: number, Y: number) => inRR((X + 0.5) / d, (Y + 0.5) / d, uw, uh, 2.5) >= 3.6;
  const X0 = Math.round(3.6 * d), Y0 = X0, TW = px.w - 2 * X0, TH = px.h - 2 * Y0;
  // a dark backing under the rope so its shadow has something to fall on
  for (let Y = 0; Y < px.h; Y++) for (let X = 0; X < px.w; X++) { const r = inRR((X + 0.5) / d, (Y + 0.5) / d, uw, uh, 2.5); if (r >= 0.4 && r < 3.6) px.set(X, Y, inset === 'paper' ? M.paper[2] : M.water[0]); }
  if (inset === 'paper') paperHD(px, d, X0, Y0, TW, TH, { inside, shadow: 1.6, base: 7.6, wet: 2, curl: uw > 140 && uh > 50 });
  else waterHD(px, d, X0, Y0, TW, TH, { big: uw > 70 && uh > 50, shadow: 1.8, alpha: 248, inside });
  const ok = (X: number, Y: number) => X >= 0 && Y >= 0 && X < px.w && Y < px.h;
  rope(px, d, c + 1.2, c, uw - c - 1.2, c, rw, { ok });
  rope(px, d, c, c + 1.2, c, uh - c - 1.2, rw, { ok, dim: 0.3 });
  rope(px, d, uw - c, c + 1.2, uw - c, uh - c - 1.2, rw, { ok, dim: 1 });
  rope(px, d, c + 1.2, uh - c, uw - c - 1.2, uh - c, rw, { ok, dim: 1.1 });
  // seizings at the corners: a few tight turns of thinner line crossing the joint
  if (uw > 30 && uh > 20) for (const [kx, ky, sx, sy] of [[c, c, 1, 1], [uw - c, c, -1, 1], [c, uh - c, 1, -1], [uw - c, uh - c, -1, -1]]) {
    for (let i = 0; i < 3; i++) {
      const o = (i - 1) * 0.95;
      rope(px, d, kx - sx * 2 + o * sx, ky + sy * 0.4 + o * sy * 0, kx + sx * 0.5 + o * sx, ky - sy * 2 + o * sy * 0, 1.2, { ok, dim: (sx < 0 ? 0.6 : 0) + (sy < 0 ? 0.8 : 0), phase: i * 0.4 });
    }
  }
  if (uw > 110 && uh > 56) {
    barnacle(px, d, uw - 13, uh - 1.8, 1.4, 3);
    barnacle(px, d, uw - 16.4, uh - 1.6, 1, 4);
  }
  void e;
  return tagUi(px.done(), uw, uh);
}

/** a seaweed-paper card at density d: ink outline, a lit top edge, fibres, a wet edge, a 2 px card thickness */
export function cardHD(uw: number, uh: number, d: number) {
  const px = hdPx(uw, uh, d), e = 1 / d;
  for (let Y = 0; Y < px.h; Y++) for (let X = 0; X < px.w; X++) {
    const u = (X + 0.5) / d, v = (Y + 0.5) / d, r = inRR(u, v, uw, uh, 1.6);
    if (r < 0) continue;
    if (r < e * 1.01) { px.set(X, Y, INK); continue; }
    const bv = uh - v;
    if (bv < 2.6) px.set(X, Y, tone(M.paperWet, bv < 1.6 ? 2.4 : 4.2 - (u < 1.6 ? 1 : 0)));
  }
  const inside = (X: number, Y: number) => { const u = (X + 0.5) / d, v = (Y + 0.5) / d; return inRR(u, v, uw, uh, 1.6) > e * 1.01 && v < uh - 2.6; };
  paperHD(px, d, 0, 0, px.w, Math.round((uh - 2.6) * d), { shadow: 0.01, base: 8, inside, wet: 1.6, curl: uw >= 90 && uh >= 40 });
  // a lit top / left edge, a shaded right edge (the sheet curls a touch)
  for (let X = Math.round(1.5 * d); X < px.w - 1.5 * d; X++) for (let k = 1; k <= Math.max(1, Math.round(d * 0.5)); k++) px.set(X, k, M.paper[9]);
  for (let Y = Math.round(1.5 * d); Y < (uh - 2.8) * d; Y++) { px.set(1, Y, M.paper[9]); px.set(px.w - 2, Y, M.paper[4]); }
  return tagUi(px.done(), uw, uh);
}

/** a recessed well: dark water behind glass (light text) or wet rippled sand (dark text) */
export function insetHD(uw: number, uh: number, sand: boolean, d: number) {
  const px = hdPx(uw, uh, d), e = 1 / d;
  for (let Y = 0; Y < px.h; Y++) for (let X = 0; X < px.w; X++) {
    const u = (X + 0.5) / d, v = (Y + 0.5) / d, r = inRR(u, v, uw, uh, 1.2);
    if (r < 0) continue;
    if (r < e * 1.01) { px.set(X, Y, (u < 1 || v < 1) ? INK : tone(sand ? M.sand : M.water, sand ? 6 : 7)); continue; }
    if (r < e * 2.01 && (u > uw - 1 || v > uh - 1)) { px.set(X, Y, sand ? M.sand[5] : M.water[6]); continue; }
    if (!sand) continue;
    const w = Math.sin(u / 7) * 0.9 + Math.sin(u / 2.9 + 2) * 0.3;
    const p = ((v + w) % 2.6 + 2.6) % 2.6;
    let t = p < 0.5 ? 2 : p < 1 ? 5 : 4;
    const ao = Math.max(0, 1 - Math.min(u, v) / 2.2);
    t -= ao * 2.4;
    px.set(X, Y, tone(M.sand, t));
  }
  if (!sand) waterHD(px, d, Math.round(d), Math.round(d), px.w - 2 * Math.round(d), px.h - 2 * Math.round(d), { shadow: uh > 10 ? 2.2 : 1.2, alpha: 240, big: uw > 120 && uh > 60, inside: (X, Y) => inRR((X + 0.5) / d, (Y + 0.5) / d, uw, uh, 1.2) >= e * 1.01 });
  return tagUi(px.done(), uw, uh);
}

/** an item slot: a worn wooden rim (shadowed top / left: it is sunk), dark water, a glass glint, sand on the floor */
export function slotHD(uw: number, uh: number, d: number) {
  const px = hdPx(uw, uh, d), e = 1 / d;
  const rimW = uw > 14 ? 1.6 : 1.1;
  const g = new Grain(uw * 2 + uh * 2, rimW, uw + uh, { seams: false, knots: 0, fix: false, splits: false, ring: 0.7 });
  for (let Y = 0; Y < px.h; Y++) for (let X = 0; X < px.w; X++) {
    const u = (X + 0.5) / d, v = (Y + 0.5) / d, r = inRR(u, v, uw, uh, uw > 12 ? 1.8 : 1);
    if (r < 0) continue;
    if (r < e * 1.01) { px.set(X, Y, INK); continue; }
    if (r < rimW) {
      // the rim: a recessed frame, so its top / left faces are in shadow and its bottom / right faces catch light
      const tl = u + v < uw * 0.5 + uh * 0.5 ? (Math.min(u, v) <= Math.min(uw - u, uh - v)) : false;
      const bot = Math.min(uw - u, uh - v) < Math.min(u, v);
      const s = v < rimW ? u : uh - v < rimW ? uw + u : u < rimW ? uw * 2 + v : uw * 2 + uh + v;
      let t = (bot ? 6.4 : tl ? 3.2 : 4.6) + g.at(s, r, e) * 0.7;
      if (r < e * 2.01 && !bot) t -= 1;
      px.set(X, Y, tone(M.wood, t));
      continue;
    }
    const fv = (v - rimW) / (uh - 2 * rimW), fu = u - rimW, fvv = v - rimW;
    let c: C = tone(M.water, fv < 0.42 ? 5 : 4);
    // glass: a soft streak, and the frame's shadow on the water (deepest in the corner)
    if (uw >= 16 && Math.abs(fu + fvv - (uw - 2 * rimW) * 0.42) < 0.55 && fv < 0.55) c = M.water[7];
    if (uw >= 16 && Math.abs(fu + fvv - (uw - 2 * rimW) * 0.42 - 1.6) < 0.35 && fv < 0.48) c = M.water[6];
    const ao = Math.max(0, 1 - Math.min(fu, fvv) / 1.6);
    if (ao > 0) c = lerpC(c, M.water[0], Math.round(ao * 3) / 4);
    if (uh >= 20 && v > uh - rimW - 2.2) {
      const cr = uh - rimW - 2 + Math.sin(u * 0.9) * 0.45;
      if (v > cr) c = v - cr < 0.6 ? M.sand[4] : M.sand[2];
    }
    px.set(X, Y, c, 246);
  }
  return tagUi(px.done(), uw, uh);
}

/** a salt-bleached driftwood sign plank: rings round a knot, split ends, nails with rust runs, algae along the foot */
export function plaqueHD(uw: number, uh: number, d: number) {
  const px = hdPx(uw, uh, d), e = 1 / d;
  const seed = (uw * 3 + uh) % 89;
  const g = new Grain(uw, uh, seed, { seams: false, knots: uw > 40 ? 1 : 0, fix: false, ring: clamp(uh / 5.5, 1, 2.2) });
  for (let Y = 0; Y < px.h; Y++) for (let X = 0; X < px.w; X++) {
    const u = (X + 0.5) / d, v = (Y + 0.5) / d;
    // a driftwood plank: its ends worn round and a little ragged
    const rag = 0.35 * Math.sin(v * 2.1 + seed) + 0.25 * Math.sin(v * 5.3);
    const r = inRR(u - (u < uw / 2 ? rag : -rag) * 0.5, v, uw, uh, Math.min(uh * 0.3, 3));
    if (r < 0) continue;
    if (r < e * (uh - v < 1.5 || uw - u < 1.5 ? 1.9 : 1.01)) { px.set(X, Y, INK); continue; }
    const p = v / uh;
    // a rounded plank: lit top arris, a broad face, the lower arris turning away into shadow
    let t = 6.3 + (p < 0.16 ? 1.6 : p < 0.3 ? 0.6 : p > 0.86 ? -2.3 : p > 0.74 ? -0.9 : 0) + (u < 1.4 ? 0.8 : uw - u < 1.4 ? -1 : 0);
    t += g.at(u, v, e) * 0.62;
    // split ends: a check running in from each end along a ring
    if (Math.abs(v - uh * 0.46 - Math.sin(u * 0.8) * 0.3) < e * 0.7 && (u < 4.5 || uw - u < 3.8)) t = 1.4;
    px.set(X, Y, tone(M.drift, t));
  }
  // an algae fringe along the foot, a barnacle on long ones, iron nails at the ends
  const ok = (X: number, Y: number) => px.a(X, Y) > 0 && inRR((X + 0.5) / d, (Y + 0.5) / d, uw, uh, 2) > e * 1.5;
  if (uw > 30) algaeHD(px, d, uw * 0.32, uh - 1, uw * 0.16, 1.5, seed, ok);
  if (uw > 24 && uh >= 10) { nailHD(px, d, 3.4, uh * 0.42, 1.4, 2.2); nailHD(px, d, uw - 3.6, uh * 0.42, 1.4, 2.2); }
  if (uw > 70) barnacle(px, d, uw - 10, uh - 2.4, 1.3, seed, { ok });
  return tagUi(px.done(), uw, uh);
}

/** an engraved brass plate: a polished bevel, an engraved groove, a brushed face, verdigris in the recesses,
 *  a couple of scratches, slotted screws */
export function brassHD(uw: number, uh: number, d: number) {
  const px = hdPx(uw, uh, d), e = 1 / d;
  const bev = Math.min(2, uh * 0.16);
  for (let Y = 0; Y < px.h; Y++) for (let X = 0; X < px.w; X++) {
    const u = (X + 0.5) / d, v = (Y + 0.5) / d, r = inRR(u, v, uw, uh, 1.8);
    if (r < 0) continue;
    if (r < e * (uh - v < 1.5 || uw - u < 1.5 ? 1.9 : 1.01)) { px.set(X, Y, INK); continue; }
    let t: number;
    if (r < bev) {
      // the bevel: a curved edge, so it takes the full metal banding; the top / left bevel faces the light
      const facing = (v < bev && v <= uh - v) || (u < bev && u <= uw - u && v < uh - bev);
      const k = r / bev;
      t = facing ? metal(k * 0.45) : metal(0.55 + k * 0.4) - 0.5;
    } else {
      t = flatMetal((v - bev) / (uh - 2 * bev));
      // brushed: fine horizontal streaks in runs
      const row = Math.floor(v * d), run = Math.floor((u + hash(row, 3) * 20) / (3 + hash(row, 5) * 6));
      if (row % 2 === 0 && hash(run, row) > 0.55) t -= 0.7;
      else if (row % 3 === 1 && hash(run + 3, row) > 0.8) t += 0.6;
      // the engraved groove just inside the bevel: a dark cut with a lit far wall
      if (uh >= 14) { const g = r - bev; if (g < 0.6) t = 2; else if (g < 0.6 + e * 1.01) t = 8; }
      // a scratch or two
      const sc = u - v * 0.7 - uw * 0.62;
      if (Math.abs(sc) < e * 0.6 && v > uh * 0.3 && v < uh * 0.7) t = 8.6;
      if (Math.abs(sc - e) < e * 0.6 && v > uh * 0.3 && v < uh * 0.7) t = 3.4;
    }
    px.set(X, Y, tone(M.brass, t));
  }
  // verdigris creeping out of the groove corners and the bottom edge
  for (let Y = 0; Y < px.h; Y++) for (let X = 0; X < px.w; X++) {
    const u = (X + 0.5) / d, v = (Y + 0.5) / d, r = inRR(u, v, uw, uh, 1.8);
    if (r < bev * 0.6 || r > bev + 1.6) continue;
    const cd = Math.min(Math.hypot(u - bev, v - (uh - bev)), Math.hypot(uw - u - bev, v - (uh - bev)), Math.hypot(u - bev, v - bev));
    const lobe = 1.6 + Math.sin(Math.atan2(v, u) * 7) * 0.4;
    if (cd < lobe || (uh - v < bev + 0.9 && hash(Math.floor(u / 1.3), 9) > 0.7)) px.set(X, Y, tone(M.verd, 2.6 + (cd < lobe * 0.5 ? 1 : 0) - (r < bev ? 0.8 : 0)));
  }
  if (uw > 24 && uh >= 10) { screwHD(px, d, 3.2, uh / 2, Math.min(1.6, uh * 0.14), 0.6); screwHD(px, d, uw - 3.2, uh / 2, Math.min(1.6, uh * 0.14), 2.1); }
  return tagUi(px.done(), uw, uh);
}

// ------------------------------------------------------------------ buttons
export interface BtnSpec { ramp: C[]; mat: 'paint' | 'wood' | 'brass'; out: C; face: [number, number]; plate: [number, number, number, number] | null; dis: boolean; state: string }
/**
 * a button at density d: a plank face (painted plank with the grain showing through and the paint worn off its
 * arrises and chipped; a bare oiled plank; or a polished brass bar), a rounded profile, its lip below, nails or
 * rivets at its ends, a recessed label plate
 */
export function btnHD(uw: number, uh: number, d: number, b: BtnSpec) {
  const px = hdPx(uw, uh, d), e = 1 / d;
  const Q = b.ramp, [ft, fh] = b.face;
  const T0 = ft - 1, faceB = ft + fh;
  const seed = (uw * 5 + uh) % 71;
  const g = new Grain(uw, fh, seed, { seams: false, knots: b.mat === 'wood' && uw > 50 ? 1 : 0, fix: false, splits: b.mat === 'wood', ring: clamp(fh / 5, 0.9, 1.8) });
  const W7 = b.dis ? M.wood.map((c) => lerpC(c, [c[0] * 0.5 + 40, c[1] * 0.5 + 40, c[2] * 0.5 + 44], 0.8)) : M.wood;
  const tq = (t: number) => tone(Q, t * 0.7);    // the 7-tone style ramp addressed on a 10-tone scale
  for (let Y = Math.floor(T0 * d); Y < px.h; Y++) for (let X = 0; X < px.w; X++) {
    const u = (X + 0.5) / d, v = (Y + 0.5) / d;
    const r = inRR(u, v - T0, uw, uh - T0, 1.8);
    if (r < 0) continue;
    if (r < e * (v > faceB || uw - u < 1.2 ? 1.9 : 1.01)) { px.set(X, Y, b.out); continue; }
    if (v >= faceB) {
      // the lip: the plank's edge with a grain line along it, then the dark underside
      const ly = v - faceB;
      px.set(X, Y, ly < 0.7 ? tq(2.4 + (u < 1.4 ? 1 : 0) + (Math.floor(u / 4.7 + seed) % 3 === 0 ? -0.9 : 0)) : tq(0.6));
      continue;
    }
    const fy = v - ft, fx = u, p = fy / fh;
    let t: number, wood = false, wt = 0;
    if (b.mat === 'brass') {
      // a polished bar: the full metal banding top to bottom, brushed streaks along it
      t = metal(clamp(p, 0, 1)) * 1.0;
      if (fx < 1.1) t = Math.min(9, t + 1.2); else if (uw - fx < 1.1) t -= 1.6;
      const row = Math.floor(v * d), run = Math.floor((u + hash(row, 7) * 30) / (4 + hash(row, 2) * 7));
      if (p > 0.32 && row % 2 === 0 && hash(run, row) > 0.6) t -= 0.6;
      px.set(X, Y, tone(b.dis ? Q : M.brass, b.dis ? t * 0.7 : t));
      continue;
    }
    // a plank face: rounded edges (lit top arris and left end, shaded bottom arris and right end)
    t = 6 + (p < 0.12 ? 2.4 : p < 0.26 ? 1 : p > 0.88 ? -2.6 : p > 0.74 ? -1.1 : 0) + (fx < 1.2 ? 1.2 : uw - fx < 1.4 ? -1.6 : 0);
    const gr = g.at(u, fy, e);
    if (b.mat === 'wood') t += gr * 0.8;
    else {
      t += gr * 0.32;           // the grain ghosts through the paint
      // the paint worn back to bare wood on the arrises and the corners where hands rub, and a few chips
      const edge = Math.min(p, 1 - p) * fh, endD = Math.min(fx, uw - fx);
      const wseg = Math.floor(u / 5.5), wlen = 1.5 + hash(wseg, seed + 3) * 3, wpos = u - wseg * 5.5;
      const wear = (edge < 0.55 && p < 0.5 && hash(wseg, seed) > 0.72 && wpos < wlen) || (endD < 1.8 && edge < 1.8 - endD);
      const cu = Math.floor(u / 13), chipC = hash(cu, seed + 5) > 0.6 && uw > 40 ? { x: cu * 9 + 2 + hash(cu, 6) * 5, y: fh * (0.25 + hash(cu, 7) * 0.5), r: 0.9 + hash(cu, 8) * 0.8 } : null;
      const inChip = chipC ? Math.hypot((u - chipC.x) * 0.8, fy - chipC.y) / chipC.r : 9;
      if (wear || inChip < 1) { wood = true; wt = 5.6 + gr * 0.9 + (p < 0.2 ? 1.6 : p > 0.8 ? -1.8 : 0); }
      else if (inChip < 1.35) t -= 1.6;                        // the raised lip of paint round a chip
    }
    // worn-shiny scuffs along the top where hands rub
    if (b.mat === 'paint' && !b.dis && p > 0.1 && p < 0.24 && hash(Math.floor(u / 6), seed + 9) > 0.7 && (u % 6) < 3.5) t += 0.8;
    if (b.state === 'on' && p < 0.14) t += 0.8;
    px.set(X, Y, wood ? tone(W7, wt) : tq(t));
  }
  // the label plate: a recess (shadowed top / left, catching light bottom / right)
  if (b.plate) {
    const [pl, pt, pw, ph] = b.plate;
    for (let Y = Math.floor(pt * d); Y < (pt + ph) * d; Y++) for (let X = Math.floor(pl * d); X < (pl + pw) * d; X++) {
      const u = (X + 0.5) / d - pl, v = (Y + 0.5) / d - pt;
      const r = inRR(u, v, pw, ph, 0.9);
      if (r < 0) continue;
      let t: number;
      if (b.mat === 'brass') {
        t = r < 0.6 ? (u < pw - 0.6 && v < ph - 0.6 && (u < 0.6 || v < 0.6) ? 2 : 8) : flatMetal(v / ph) - 1.4;
        if (r >= 0.6 && Math.floor(v * d) % 2 === 0 && hash(Math.floor(u / 3), Math.floor(v * d)) > 0.6) t -= 0.6;
        px.set(X, Y, tone(b.dis ? Q : M.brass, b.dis ? t * 0.7 : t));
      } else {
        t = r < 0.6 ? (u < pw - 0.6 && v < ph - 0.6 && (u < 0.6 || v < 0.6) ? 1.6 : 6.6) : 4.4 + g.at(u + pl + 3, v + 1, e) * 0.6;
        if (r >= 0.6 && r < 1.4 && (u < 1.4 || v < 1.4)) t -= 1;   // the recess's own shadow
        px.set(X, Y, tq(t));
      }
    }
    if (b.mat === 'brass' && !b.dis) for (const [vx, vy] of [[pl + 0.9, pt + ph - 1.1], [pl + pw - 1.2, pt + ph - 1.1]]) for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) px.set(Math.round(vx * d) + i, Math.round(vy * d) - j, M.verd[3 - j]);
  }
  // fixings at the ends
  const ny = ft + fh / 2;
  if ((b.mat === 'wood' && uw >= 60) || (b.mat === 'paint' && uw >= 70)) { nailHD(px, d, 3, ny, 1.4, 1.6); nailHD(px, d, uw - 3.2, ny, 1.4, 1.6); }
  if (b.mat === 'brass' && uw >= 60) { rivetHD(px, d, 3.2, ny, 1.15); rivetHD(px, d, uw - 3.4, ny, 1.15); }
  // a specular glint in the lit corner
  if (!b.dis && uw > 10) for (let i = 0; i < Math.round(d * 1.5); i++) { px.set(Math.round(1.6 * d) + i, Math.round((ft + 0.6) * d), lerpC(Q[6], [255, 255, 255], 0.55)); }
  void bladder; void fray; void sponge;
  return tagUi(px.done(), uw, uh);
}
