// v8d "REAL MATERIALS": the in-run HUD plates (plates.ts) painted at the UI density with the material models of
// src/ui/pixel/hd.ts: driftwood boards built of real planks (rings round knots, lit end grain, splits, rusting nails,
// a chipped teal-painted rim, rope lashings, algae creeping up from the foot, barnacles), polished brass bars (lit
// rim, specular band, dark core, reflected light; brushed; engraved border; screws with verdigris in their slots),
// porthole discs (a bolted brass ring round thick glass: refraction tint, a soft window reflection, a bright rim
// where the glass edge catches light), recessed glass wells and odometer drums.
import { Px, hx, lerpC, hash, type C } from '../pixel/decor';
import { M, Grain, tone, tone2, rope, metal, flatMetal, rivetHD, screwHD, nailHD, barnacle, hdPx, tagUi } from '../pixel/hd';
import { ramp as ramp6 } from './pixtex';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const INK = M.ink;
const rgb = (s: string) => hx(s);
/** a 6-tone pixtex ramp as colours, stretched to n tones */
function rampC(base: string, n = 8): C[] { const r = ramp6(base).map(rgb); return Array.from({ length: n }, (_, i) => { const f = (i / (n - 1)) * 5, a = Math.floor(f), b = Math.min(5, a + 1); return lerpC(r[a], r[b], f - a); }); }
function inRR(u: number, v: number, w: number, h: number, r: number): number {
  const dl = u, dt = v, dr = w - u, db = h - v;
  const cx = dl < r ? r - dl : dr < r ? r - dr : 0, cy = dt < r ? r - dt : db < r ? r - db : 0;
  if (cx > 0 && cy > 0) return r - Math.hypot(cx, cy);
  return Math.min(dl, dt, dr, db);
}
export interface HdPlateOpts { rim?: string; face?: string; rope?: number[]; barnacles?: boolean; plank?: number; algae?: boolean; wood?: string; rimW?: number; alpha?: number }

/** a driftwood board: horizontal planks inside a chipped teal-painted rim */
export function boardHD(uw: number, uh: number, d: number, o: HdPlateOpts) {
  const px = hdPx(uw, uh, d), e = 1 / d;
  const WR = o.wood ? M.wood : M.drift, WET = o.wood ? M.wet : M.drift.map((c) => lerpC(c, hx('#1a2024'), 0.42));
  const T = o.face ? rampC(o.face, 8) : M.teal;
  const rimW = 2.1, inner = rimW + 0.7;
  const n = Math.max(1, Math.round((uh - 2 * inner) / (o.plank ?? 13)));
  const ph = (uh - 2 * inner) / n;
  const seed = (uw * 3 + uh * 7) % 83;
  const gs = Array.from({ length: n }, (_, i) => new Grain(uw, ph, seed + i * 17, { plank: [60, 120], knots: uw > 50 ? 0.9 : 0, ring: clamp(ph / 5.5, 0.9, 1.8) }));
  for (let Y = 0; Y < px.h; Y++) for (let X = 0; X < px.w; X++) {
    const u = (X + 0.5) / d, v = (Y + 0.5) / d, r = inRR(u, v, uw, uh, 2.2);
    if (r < 0) continue;
    if (r < e * (uh - v < 1.5 || uw - u < 1.5 ? 1.9 : 1.01)) { px.set(X, Y, INK); continue; }
    if (r < rimW) {
      // the painted rim: a rounded moulding (lit on the top / left, shaded bottom / right), chipped to wood
      const top = v <= uw - u && v <= uh - v && v < u + 0.01 ? true : u < rimW && u <= v && u <= uh - v;
      const k = r / rimW;
      let t = top ? 6 - k * 2.2 : 3.4 - (1 - k) * 1.6;
      const along = Math.min(v, uh - v) <= Math.min(u, uw - u) ? u : v;
      const ch = hash(Math.floor(along / 2.3), Math.floor(r * 3) + seed);
      if (ch > 0.9 || (k < 0.35 && hash(Math.floor(along / 1.4), seed + 4) > 0.75)) { px.set(X, Y, tone(WR, top ? 7 : 4)); continue; }
      if (ch > 0.85) t -= 1.4;
      px.set(X, Y, tone(T, t));
      continue;
    }
    if (r < inner) { px.set(X, Y, r < rimW + e * 1.5 ? INK : tone(WR, 1)); continue; }
    // the planks
    const fy = v - inner, i = clamp(Math.floor(fy / ph), 0, n - 1), py = fy - i * ph;
    if (i > 0 && py < e * 1.01) { px.set(X, Y, INK); continue; }          // the seam between planks
    const p = py / ph;
    let t = 5.4 + (p < 0.12 ? 2 : p < 0.24 ? 0.8 : p > 0.88 ? -2 : p > 0.76 ? -0.8 : 0) + (r - inner < 0.8 ? -1.2 : 0);
    t += gs[i].at(u, py, e) * 0.9 + 0.5 * (1 - u / uw - v / uh);
    // water-darkened toward the foot (a tide line on tall boards)
    const tide = uh - inner - Math.min(uh * 0.3, 10) + Math.sin(u / 6.1 + seed) * 0.9;
    const wk = uh > 24 && v > tide ? (v - tide < 2 ? 0.5 : 0.9) : 0;
    if (uh > 24 && Math.abs(v - tide) < e * 0.8) t -= 1;
    px.set(X, Y, tone2(WR, WET, t, wk));
  }
  // nails at each plank's ends
  if (uw >= 40) for (let i = 0; i < n; i++) { const ny = inner + i * ph + ph / 2; nailHD(px, d, inner + 3, ny, 1.4, Math.min(2.5, ph * 0.25)); nailHD(px, d, uw - inner - 3, ny, 1.4, Math.min(2.5, ph * 0.25)); }
  // rope lashings round the boards
  const ok = (X: number, Y: number) => X >= 0 && Y >= 0 && X < px.w && Y < px.h;
  for (const rx of o.rope ?? []) for (let yy = 0.6; yy < uh - 0.6; yy += 2.4 * 0.95) rope(px, d, rx - 0.4, yy, rx + 2.6, yy + 0.8, 2.3, { ok, phase: yy * 0.21, dim: yy > uh * 0.6 ? 0.6 : 0 });
  // algae creeping up from the foot, barnacles on the corners
  const body = (X: number, Y: number) => { const r = inRR((X + 0.5) / d, (Y + 0.5) / d, uw, uh, 2.2); return r > e * 1.5 && px.a(X, Y) > 0; };
  if ((o.algae ?? true) && uw >= 60 && uh >= 24) {
    const G = [hx('#0a1e0a'), hx('#123210'), hx('#1c4a16'), hx('#28641c'), hx('#3a8024'), hx('#589c2e'), hx('#80b83e')];
    for (let Y = Math.floor((uh - 7) * d); Y < px.h; Y++) for (let X = 0; X < px.w; X++) {
      if (!body(X, Y)) continue;
      const u = (X + 0.5) / d, v = (Y + 0.5) / d;
      const end = Math.max(0, 1 - Math.min(u, uw - u) / (uw * 0.18));
      const hh = 1.2 + end * 3.6 + Math.sin(u * 0.31) * 0.9 + Math.sin(u * 0.083 + 1.3) * 1.2;
      const dd = uh - v;
      if (dd > hh + 0.2) continue;
      const c = px.get(X, Y), L = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255;
      px.set(X, Y, dd > hh - e * 1.2 ? hx('#a08032') : tone(G, L * 10 + (dd > hh * 0.6 ? 1 : 0)));
    }
  }
  if ((o.barnacles ?? true) && uw >= 48 && uh >= 22) {
    barnacle(px, d, uw - 5.6, uh - 5, 2, 1, { ok: body }); barnacle(px, d, uw - 10, uh - 3.6, 1.3, 2, { ok: body }); barnacle(px, d, uw - 3.8, uh - 9.4, 1.2, 3, { ok: body });
    barnacle(px, d, 4.4, 4.2, 1.3, 4, { ok: body });
  }
  return tagUi(px.done(), uw, uh);
}

/** a polished brass bar: rounded bevel, brushed face, engraved border, scratches, screws, barnacles */
export function brassBarHD(uw: number, uh: number, d: number, o: HdPlateOpts) {
  const px = hdPx(uw, uh, d), e = 1 / d;
  const B = o.rim && o.rim.toLowerCase() !== '#e4961c' ? rampC(o.rim, 10) : M.brass;
  const bev = Math.min(2, uh * 0.2), seed = (uw + uh * 3) % 61;
  for (let Y = 0; Y < px.h; Y++) for (let X = 0; X < px.w; X++) {
    const u = (X + 0.5) / d, v = (Y + 0.5) / d, r = inRR(u, v, uw, uh, 1.8);
    if (r < 0) continue;
    if (r < e * (uh - v < 1.5 || uw - u < 1.5 ? 1.9 : 1.01)) { px.set(X, Y, INK); continue; }
    let t: number;
    if (uh < 12) {
      // a narrow bar: the full curved-metal banding top to bottom
      t = metal(clamp((v - e) / (uh - 2 * e), 0, 1));
      if (u < 1) t += 1; else if (uw - u < 1) t -= 1.4;
    } else if (r < bev) {
      const facing = (v < bev && v <= uh - v) || (u < bev && u <= uw - u && v < uh - bev);
      t = facing ? metal((r / bev) * 0.45) : metal(0.55 + (r / bev) * 0.4) - 0.4;
    } else {
      t = flatMetal((v - bev) / (uh - 2 * bev));
      const row = Math.floor(v * d), run = Math.floor((u + hash(row, 3) * 20) / (3 + hash(row, 5) * 6));
      if (row % 2 === 0 && hash(run, row) > 0.55) t -= 0.6; else if (row % 3 === 1 && hash(run + 3, row) > 0.8) t += 0.5;
      const g = r - bev - 1.2;                                       // the engraved border
      if (uh >= 14 && g > 0 && g < 0.6) t = 2; else if (uh >= 14 && g >= 0.6 && g < 0.6 + e * 1.01) t = 8.4;
      const n = Math.floor(uw / 40);
      for (let i = 0; i < n; i++) {
        const sx = 8 + hash(uw, i) * (uw - 20), sy = 3 + hash(i, uw) * (uh - 6), sl = (u - sx) - (v - sy) * 2.2;
        if (u > sx && u < sx + 3.5 && Math.abs(sl) < e * 0.7) t = 8.8; else if (u > sx && u < sx + 3.5 && Math.abs(sl - e * 1.2) < e * 0.7) t = 3.2;
      }
    }
    px.set(X, Y, tone(B, t));
  }
  if (uh >= 12 && uw >= 24) { screwHD(px, d, 4.4, uh / 2, Math.min(1.7, uh * 0.15), 0.5, B); screwHD(px, d, uw - 4.4, uh / 2, Math.min(1.7, uh * 0.15), 2.2, B); }
  // verdigris creeping out of the bottom corners
  for (let Y = 0; Y < px.h; Y++) for (let X = 0; X < px.w; X++) {
    const u = (X + 0.5) / d, v = (Y + 0.5) / d, r = inRR(u, v, uw, uh, 1.8);
    if (r < e * 1.5 || r > 3) continue;
    const cd = Math.min(Math.hypot(u - 1.6, uh - 1.6 - v), Math.hypot(uw - 1.6 - u, uh - 1.6 - v));
    if (cd < 1.5 + Math.sin(Math.atan2(v, u) * 9 + seed) * 0.5) px.set(X, Y, tone(M.verd, 3 - cd));
  }
  const ok = (X: number, Y: number) => px.a(X, Y) > 0 && inRR((X + 0.5) / d, (Y + 0.5) / d, uw, uh, 1.8) > e * 1.5;
  if (uw >= 60 && uh >= 12) { barnacle(px, d, uw - 4.6, uh - 3.6, 1.3, 7, { ok }); barnacle(px, d, uw - 8.2, uh - 2.8, 0.95, 8, { ok }); }
  return tagUi(px.done(), uw, uh);
}

/**
 * a porthole disc: a bolted brass ring (a torus lit from the top-left: specular arc, dark core, reflected light;
 * an engraved line; bolts round it with verdigris) round thick tinted glass (refraction darkening at the edge, the
 * inner lip catching light, a soft window reflection)
 */
export function discHD(uw: number, uh: number, d: number, o: HdPlateOpts) {
  const px = hdPx(uw, uh, d), e = 1 / d;
  const B = o.rim && o.rim.toLowerCase() !== '#e4961c' ? rampC(o.rim, 10) : M.brass;
  const F = rampC(o.face ?? '#0a3038', 9);
  const cx = uw / 2, cy = uh / 2, R = Math.min(uw, uh) / 2 - 0.3, rw = o.rimW ?? Math.max(2.2, R * 0.27);
  const bolts = Math.max(4, Math.min(8, Math.round(R / 2.2)));
  for (let Y = 0; Y < px.h; Y++) for (let X = 0; X < px.w; X++) {
    const du = (X + 0.5) / d - cx, dv = (Y + 0.5) / d - cy, r = Math.hypot(du, dv);
    if (r > R) { if (Math.hypot(du - 0.8, dv - 1) < R && r < R + 1.2) px.set(X, Y, [0, 0, 0], 70); continue; }
    if (r > R - e * 1.3) { px.set(X, Y, INK); continue; }
    const nx = du / (r || 1), ny = dv / (r || 1);
    if (r > R - rw) {
      // the ring: across it (k 0 outer .. 1 inner) a torus; its light depends on which way that part faces
      const k = (R - r) / rw, across = (k - 0.5) * 2;               // -1 outer edge .. 1 inner edge
      const sx = nx * -across, sy = ny * -across, sz = Math.sqrt(Math.max(0, 1 - across * across));
      const dif = sx * -0.55 + sy * -0.7 + sz * 0.45;
      let t = 3.4 + dif * 4.6;
      if (dif > 0.78) t = 9;
      if (Math.abs(k - 0.5) < e / rw * 0.8) t -= 2.4;                 // an engraved line round the ring
      px.set(X, Y, tone(B, t));
      continue;
    }
    if (r > R - rw - e * 1.5) { px.set(X, Y, INK); continue; }
    // the glass: thick, so its edge refracts darker and its inner lip on the lower right catches light
    const gr = R - rw - e * 1.5, q = r / gr;
    let t = 4.2 - dv / gr * 1.4 - q * q * 1.6;
    if (q > 0.86 && nx + ny > 0.5) t += 2.6;                        // the lit lip of the glass edge
    else if (q > 0.86) t -= 1.4;
    let c = tone(F, t);
    // the window reflection: a soft-edged band and a smaller pane up the top-left
    const wx = du / gr + 0.3, wy = dv / gr + 0.38;
    if (Math.abs(wx + wy) < 0.18 && Math.hypot(wx, wy) < 0.5) c = lerpC(c, hx('#e8fcff'), 0.55);
    else if (Math.abs(wx + wy - 0.32) < 0.07 && Math.hypot(wx, wy) < 0.42) c = lerpC(c, hx('#e8fcff'), 0.3);
    px.set(X, Y, c, o.alpha ?? 255);
  }
  // bolts round the ring
  for (let i = 0; i < bolts; i++) {
    const a = (i / bolts) * Math.PI * 2 + Math.PI / bolts, rr = R - rw / 2;
    if (rw >= 2.2) rivetHD(px, d, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, Math.min(0.95, rw * 0.3), B, { verd: i % 3 === 1 });
  }
  return tagUi(px.done(), uw, uh);
}

/** a recessed glass window: deep inner shadow top / left, a lit lip bottom / right, tinted glass with a reflection */
export function wellHD(uw: number, uh: number, d: number, o: HdPlateOpts) {
  const px = hdPx(uw, uh, d), e = 1 / d;
  const F = rampC(o.face ?? '#0b1222', 8);
  for (let Y = 0; Y < px.h; Y++) for (let X = 0; X < px.w; X++) {
    const u = (X + 0.5) / d, v = (Y + 0.5) / d, r = inRR(u, v, uw, uh, 1.2);
    if (r < 0) continue;
    if (r < e * 1.01) { px.set(X, Y, uh - v < 1 || uw - u < 1 ? M.brass[6] : INK); continue; }
    const ao = Math.max(0, 1 - Math.min(u, v) / 2.2), lip = Math.min(uw - u, uh - v) < 1 && r < 1;
    let t = (v / uh < 0.42 ? 4 : 3.2) - ao * 3;
    if (lip) t = 5.4;
    let c = tone(F, t);
    const s = u + v;
    if (uw >= 14 && uh >= 8 && v < uh * 0.6 && ((s > 3 && s < 4.2) || (s > 5.2 && s < 5.8))) c = lerpC(c, hx('#bfe8ff'), 0.18);
    px.set(X, Y, c, o.alpha ?? 255);
  }
  return tagUi(px.done(), uw, uh);
}

/** an odometer drum seen through its slot: a cream wheel shaded as a cylinder, brass lips, ink jambs, a glass glint */
export function drumHD(uw: number, uh: number, d: number, o: HdPlateOpts) {
  const px = hdPx(uw, uh, d), e = 1 / d;
  const C = rampC(o.face ?? '#e8d8b0', 8), B = M.brass;
  for (let Y = 0; Y < px.h; Y++) for (let X = 0; X < px.w; X++) {
    const u = (X + 0.5) / d, v = (Y + 0.5) / d, k = v / uh;
    let c: C;
    if (v < 0.8) c = tone(B, 8 - v * 2); else if (uh - v < 0.8) c = tone(B, 2);
    else {
      const a = (k - 0.5) * 2.2, cz = Math.sqrt(Math.max(0, 1 - a * a));
      c = tone(C, 1 + cz * 5.2 - (a < 0 ? 0.5 : 0) + (Math.abs(a + 0.35) < 0.08 ? 1.2 : 0));
    }
    if (u < e * 1.01 || uw - u < e * 1.01) c = INK; else if (u < 0.7) c = lerpC(c, INK, 0.4); else if (uw - u < 0.7) c = lerpC(c, INK, 0.55);
    if (uw >= 6 && uh >= 8 && Math.abs(u + v - 3) < 0.4 && v < 3.2) c = lerpC(c, hx('#ffffff'), 0.6);
    px.set(X, Y, c);
  }
  return tagUi(px.done(), uw, uh);
}
void tone2; void Px; void clamp;
