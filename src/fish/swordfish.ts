// v8f H10: the SWORDFISH (boss: SIR ESPADON, Duelist of the Kelp, src/bosses/swordfish.ts) on the lofted fish builder.
// Xiphias gladius: the long flat sword (a third of its length, lofted with the body so the paint runs onto it), a
// big dark eye, no scales on the adult, a tall rigid sickle dorsal that does not fold, long sickle pectorals set low,
// a deep lunate tail on a narrow keeled stock. Dark bronze-purple above, a coppery sheen down the flank, a pale silver
// belly; the sword darker, scarred near the tip. This one is an old duellist: three healed slash scars on the flank and
// a notch bitten out of the dorsal.
import type { FishSpec, PaintCtx } from './builder';
import { C, mix, smoothstep } from './builder';
import { grad, dmix } from './page';
import type { RGB } from '../gfx/px';

const BACK = grad(['#1a1428', '#251c38', '#33284a', '#4a3a5a', '#6a5a6a', '#a08a80', '#d0c8c0', '#eeeae4'], 14);
const SWORD = grad(['#1c1a24', '#2a2832', '#3a3842', '#58565e', '#7a7880'], 8);
const SCAR = C('#e8d8d0'), SCARD = C('#5a3a4a');

/** the bill ends at t = 0.3; the head starts there */
const BILL = 0.3;

function paint(c: PaintCtx): RGB {
  const { t, yn } = c;
  if (t < BILL) {
    // the sword: dark, a pale edge along its flat sides, nicks near the tip
    let col = SWORD(0.55 + yn * 0.35, c.px, c.py);
    if (Math.abs(yn) > 0.75) col = mix(col, C('#9a98a0'), 0.4);
    if (t < 0.12 && ((Math.floor(t * 180) % 7) === 0) && yn > 0.4) col = C('#0e0c12');
    return col;
  }
  let col = BACK(0.34 - yn * 0.62, c.px, c.py);
  // a coppery band down the mid-flank (the iridescent sheen), fading toward the tail
  const band = Math.exp(-(((yn - 0.05) / 0.22) ** 2)) * (1 - smoothstep(0.75, 1, t));
  col = dmix(col, C('#b4785a'), band * 0.35, c.px, c.py);
  // the eye patch: a dark smudge behind the eye
  if (c.eyeD < c.L * 0.035 && yn > -0.2) col = mix(col, C('#140e1c'), 0.5);
  // three old slash scars across the flank (pale lines with a dark lip)
  for (const [t0, y0, k] of [[0.48, 0.3, 1.6], [0.55, 0.15, 1.4], [0.62, 0.4, 1.8]] as [number, number, number][]) {
    const d = (t - t0) * k * 6 - (yn - y0);
    if (Math.abs(t - t0) < 0.035 && Math.abs(d) < 0.03) return SCAR;
    if (Math.abs(t - t0) < 0.035 && d > 0.03 && d < 0.06) col = mix(col, SCARD, 0.6);
  }
  return col;
}

export const swordfish: FishSpec = {
  name: 'swordfish', L: 2.4, body: 0.86, rings: 90, seg: 32, page: [1024, 256], bodyH: 128,
  // t 0..0.3: the sword (flat: wid > height), then the head and the deep shoulder, tapering to the keeled stock
  top: [[0, 0.0], [0.02, 0.004], [0.15, 0.007], [0.28, 0.011], [0.31, 0.02], [0.36, 0.05], [0.45, 0.078], [0.56, 0.082], [0.7, 0.064], [0.85, 0.034], [0.95, 0.018], [1, 0.015]],
  bot: [[0, 0.0], [0.02, 0.003], [0.15, 0.006], [0.28, 0.009], [0.31, 0.02], [0.37, 0.045], [0.46, 0.068], [0.58, 0.07], [0.72, 0.05], [0.86, 0.026], [0.95, 0.016], [1, 0.014]],
  wid: [[0, 0.0], [0.02, 0.008], [0.15, 0.014], [0.28, 0.018], [0.32, 0.024], [0.4, 0.046], [0.52, 0.058], [0.7, 0.044], [0.86, 0.024], [1, 0.018]],
  cy: [[0, 0.0], [0.28, 0.004], [0.4, 0], [1, 0.003]],
  eye: { t: 0.335, y: 0.22, r: 0.016, fwd: 0.2, up: 0.06, lid: 'angry', lidCol: '#33284a', lidLine: '#0a0610', lidTilt: 0.45, lidLevel: 0.32, bulge: 0.62,
    paint: { iris: ['#0a0810', '#1a1a3a', '#3a4a8a', '#8ab0e0'], pupil: 0.62, ring: '#c0d8ff', sclera: '#2a2a3a', irisR: 0.92 } },
  gill: { t: 0.4, col: '#1a1428', curve: 0.03, hi: '#c8b0a0', k: 0.5 },
  lateral: { y: 0.02, col: '#c8a890', t0: 0.42, t1: 0.96, arch: 0.01 },
  sheen: 0.5, rough: 0.35,
  paint,
  fins: [
    // the tall rigid sickle, with a notch bitten out of its trailing edge
    { type: 'dorsal', t0: 0.39, t1: 0.47, h: [[0, 0.17], [0.35, 0.14], [1, 0.03]], sweep: 1.1, col: ['#2a2038', '#1a1428'], rays: 10, rayCol: '#0e0a16', alpha: [0.98, 0.9], px: [48, 64],
      cut: (u: number) => (u > 0.55 && u < 0.68 ? 0.72 : 1) },
    { type: 'dorsal', t0: 0.9, t1: 0.93, h: [[0, 0.03], [1, 0.012]], sweep: 0.6, col: ['#2a2038', '#1a1428'], rays: 4, alpha: [0.95, 0.8], px: [16, 16] },
    { type: 'anal', t0: 0.62, t1: 0.7, h: [[0, 0.06], [1, 0.015]], sweep: 0.9, col: ['#8a7a80', '#5a4a5a'], rays: 7, alpha: [0.95, 0.8], px: [32, 24] },
    { type: 'caudal', shape: 'lunate', len: 0.15, span: 0.25, col: ['#1a1428', '#2a2038', '#3a2e48'], rays: 18, rayCol: '#0a0610', edge: '#5a4a6a', edgeW: 0.05, alpha: [0.98, 0.9], px: [96, 96] },
    { type: 'pectoral', t: 0.43, y: -0.55, len: 0.14, angle: 55, shape: 'pointed', col: ['#3a2e48', '#251c38'], rays: 10, alpha: [0.95, 0.85], flutter: 0.03 },
  ],
  swim: { k: 0.8, a0: 0.012, pow: 2.8, amp: 0.06, freq: 0.9, freqK: 1.1, flutter: [5, 0.012] },
};
export const BOSS_SPECS: Record<string, FishSpec> = { swordfish };
