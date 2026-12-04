// UI canvas helpers shared by the kit's painters: canvases tagged with their size in UI px (PixelUI.img and
// PlanePool.draw draw them at that size), the UI art density (v8f: ONE texel per UI px everywhere, so every painted
// piece sits on the same pixel grid as the Alagard text) and the brass ramp of the HUD's odometer drums. (The v8d
// wood / rope / barnacle material painters lived here; the v8g wood kit, src/ui/pixel/wood.ts, replaced all of them.)
import { Px, hx, type C } from './decor';

const ramp = (...s: string[]) => s.map(hx);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** hand-built, hue-shifted ramps (dark -> light) */
export const M = {
  ink: hx('#120a14'),
  brass: ramp('#22100a', '#40200c', '#62340e', '#864c12', '#a86616', '#c8821e', '#e2a22e', '#f4c24c', '#ffde84', '#fff6d0'),
};

/** a ramp colour at a fractional tone (rounded, clamped) */
export const tone = (r: C[], t: number): C => r[clamp(Math.round(t), 0, r.length - 1)];
/** a canvas at d texels per UI px that remembers its UI size (PixelUI.img / PlanePool.draw draw it at that size) */
export function hdPx(uw: number, uh: number, d: number) { return new Px(Math.round(uw * d), Math.round(uh * d)); }
/** tag a painted canvas with its size in UI px */
export function tagUi<T extends HTMLCanvasElement>(cv: T, uw: number, uh: number): T { (cv as unknown as { uiW: number; uiH: number }).uiW = uw; (cv as unknown as { uiW: number; uiH: number }).uiH = uh; return cv; }
/** a canvas's size in UI px (its tag, else its texel size) */
export function uiSize(cv: { width: number; height: number }): [number, number] {
  const t = cv as unknown as { uiW?: number; uiH?: number };
  return [t.uiW ?? cv.width, t.uiH ?? cv.height];
}

// ------------------------------------------------------------------ the UI art density
/** v8f PIXEL: UI art is painted at ONE texel per UI px everywhere (the UI canvas scales it up by whole numbers with
 *  nearest filtering, on the same grid as the Alagard text) */
export function uiDensity() { return 1; }
