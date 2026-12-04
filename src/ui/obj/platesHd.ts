// v8f: the odometer DRUM for the HUD's depth counters (plates.ts kind 'drum'): an ivory wheel shaded as a cylinder
// between gold lips, painted at one texel per UI px so it sits on the wood kit's pixel grid.
import { hx, lerpC, type C } from '../pixel/decor';
import { M, tone, hdPx, tagUi } from '../pixel/hd';
import { ramp as ramp6 } from './pixtex';

const INK = M.ink;
/** a 6-tone pixtex ramp as colours, stretched to n tones */
function rampC(base: string, n = 8): C[] { const r = ramp6(base).map(hx); return Array.from({ length: n }, (_, i) => { const f = (i / (n - 1)) * 5, a = Math.floor(f), b = Math.min(5, a + 1); return lerpC(r[a], r[b], f - a); }); }
export interface HdPlateOpts { face?: string }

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
