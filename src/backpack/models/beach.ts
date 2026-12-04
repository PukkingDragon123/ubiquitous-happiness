// v8g I10 the beach finds (src/beach): until now they had only painted icons (extruded into voxels for the world
// pickup); real models make their icons forge like everything else and give the pickups a proper body.
//   sunHat        a wide woven-straw sun hat, a red ribbon band with a tail
//   kelpWrap      a spa roll of kelp ribbon, a twine tie, a little orange float bulb
//   jellySprings  two jellyfish bells strapped on like boots, their tentacles coiled into springs
//   sandDollar    a bleached sand dollar: the five-petal flower, slots, a pale rim
import { mat, lathe, cyl, tube, torus, ball, ext, type V2, type V3 } from './kit';
import { tx, PAL, FULL } from './paint';
import { S } from './shared';
import type { Build } from './types';

export const BEACH_MODELS: Record<string, Build> = {
  sunHat(b) {
    // woven straw: rows of lit and shaded plaits, a darker band where it was sewn
    const St = tx('bchStraw', 32, 16, (p) => {
      p.all(PAL.sand, 3.5);
      for (let y = 0; y < 16; y += 4) { p.R(0, y, 32, 1, PAL.sand, 2); for (let x = (y / 4) % 2 ? 0 : 2; x < 32; x += 4) p.R(x, y + 1, 2, 2, PAL.sand, 4.5); }
      p.R(0, 15, 32, 1, PAL.sand, 2.5);
    });
    const straw = mat('bchStraw', St, { rough: 0.95 });
    // the brim: wide, thin, drooping a touch at the rim; the crown: a soft dome
    b.add(lathe([[0, -0.05], [0.7, -0.07], [1.12, -0.16], [1.16, -0.12], [0.72, -0.01], [0, 0.0]] as V2[], 18), straw, [0, -0.12, 0]);
    b.add(lathe([[0.52, -0.1], [0.54, 0.12], [0.48, 0.36], [0.32, 0.5], [0, 0.54]] as V2[], 14), straw, [0, -0.06, 0], [0, 0, 0], [1, 1, 0.95]);
    // the ribbon band and its tail
    const Rb = tx('bchRibbon', 16, 8, (p) => { p.all(PAL.red, 3.5); p.R(0, 0, 16, 2, PAL.red, 4.5); p.R(0, 6, 16, 2, PAL.red, 2.5); });
    const rib = mat('bchRibbon', Rb, { rough: 0.7 });
    b.add(cyl(0.56, 0.14, 14, { rTop: 0.53 }), rib, [0, 0.02, 0], [0, 0, 0], [1, 1, 0.95]);
    b.add(ext([[0, 0], [0.12, -0.02], [0.3, -0.34], [0.2, -0.36], [0.16, -0.24], [0.06, -0.3]] as V2[], 0.03, 0.008), rib, [0.42, 0.02, 0.36], [0, -0.6, 0.15]);
    b.add(ball(0.07, 6, 4), rib, [0.46, 0.02, 0.32]);
  },
  kelpWrap(b) {
    // a spa roll of kelp lying on its side, the spiral end toward you; a twine tie, the loose end, a float bulb
    const Kp = tx('bchKelp', 64, 32, (p) => {
      // left half: the ribbed side of the roll
      p.R(0, 0, 32, 32, PAL.kelp, 3.5);
      for (let x = 1; x < 32; x += 5) { p.R(x, 0, 1, 32, PAL.kelp, 2.5); p.R(x + 1, 0, 1, 32, PAL.kelp, 4.5); }
      p.R(0, 0, 32, 3, PAL.kelp, 4.5); p.R(0, 29, 32, 3, PAL.kelp, 2.5);
      // right half: the rolled end, a spiral of kelp layers
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        const dx = x + 0.5 - 16, dy = y + 0.5 - 16, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        const f = (((r / 3.6 - a / (Math.PI * 2)) % 1) + 1) % 1;
        p.t(32 + x, y, f < 0.22 ? PAL.kelp : PAL.green, f < 0.22 ? 1.5 : f > 0.7 ? 4.5 : 3.5);
      }
    });
    const kelp = mat('bchKelp', Kp, { rough: 0.6, emissive: '#1a2a08', ek: 0.12 });
    b.add(cyl(0.5, 1.0, 16, { ch: 0.05, side: Kp.r(0, 0, 32, 32), cap: Kp.r(32, 0, 32, 32) }), kelp, [0, 0, 0], [Math.PI / 2, 0, 0]);
    // the loose end, hanging off the front
    b.add(tube([[0.3, -0.38, 0.5], [0.36, -0.58, 0.48], [0.26, -0.74, 0.4], [0.06, -0.78, 0.36]] as V3[], 0.06, { radial: 5, segs: 10, sx: 2.6, uv: Kp.r(0, 0, 32, 32) }), kelp);
    for (const z of [-0.22, 0.22]) b.add(torus(0.51, 0.035, 4, 18), S.twine(), [0, 0, z]);
    const Fl = tx('bchFloat', 16, 16, (p) => { p.all(PAL.orange, 3.5); p.R(0, 0, 16, 5, PAL.orange, 4.5); p.R(0, 12, 16, 4, PAL.orange, 2.5); p.glint(4, 3, 1); });
    b.add(ball(0.16, 8, 6), mat('bchFloat', Fl, { rough: 0.4 }), [0.42, 0.44, 0.22]);
  },
  jellySprings(b) {
    // two bells side by side, a rim of frill, tentacles coiled into springs under each
    const pairs: [number, string, keyof typeof PAL][] = [[-0.42, 'bchJellyP', 'pink'], [0.42, 'bchJellyA', 'aqua']];
    for (const [x, key, pk] of pairs) {
      const Bl = tx(key, 16, 16, (p) => { p.all(PAL[pk], 4); p.R(0, 0, 16, 4, PAL[pk], 5); p.R(0, 12, 16, 4, PAL[pk], 3); for (let i = 1; i < 16; i += 4) p.R(i, 5, 1, 6, PAL[pk], 3); });
      const bell = mat(key, Bl, { rough: 0.25, emissive: pk === 'pink' ? '#6a1a3a' : '#0a4a4a', ek: 0.35 });
      b.add(lathe([[0.36, 0], [0.38, 0.1], [0.3, 0.3], [0.16, 0.4], [0, 0.42]] as V2[], 12), bell, [x, 0.12, 0]);
      b.add(torus(0.34, 0.05, 4, 14), bell, [x, 0.12, 0], [Math.PI / 2, 0, 0]);
      const pts: V3[] = [];
      for (let i = 0; i <= 28; i++) { const t = i / 28, a = t * Math.PI * 8; pts.push([x + Math.cos(a) * 0.13, 0.08 - t * 0.78, Math.sin(a) * 0.13]); }
      b.add(tube(pts, 0.035, { radial: 4, segs: 56 }), bell);
      // a little strap over the bell (they are boots after all)
      b.add(torus(0.22, 0.03, 4, 12, Math.PI), S.strap(), [x, 0.22, 0], [0, 0, 0]);
    }
  },
  sandDollar(b) {
    // the disc, bleached ivory; the petal flower embossed; five slots through it
    const Sd = tx('bchDollar', 32, 32, (p) => {
      p.all(PAL.bone, 4);
      const c = 16;
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const d = Math.hypot(x + 0.5 - c, y + 0.5 - c); if (d > 13.5) p.t(x, y, PAL.bone, 3); if (d > 15) p.t(x, y, PAL.bone, 2.5); }
      for (let k = 0; k < 5; k++) {
        const a = -Math.PI / 2 + (k * Math.PI * 2) / 5;
        // a bold petal: a dark rim, a pale raised middle
        for (let r = 2.5; r < 11; r += 0.5) { const px = c + Math.cos(a) * r, py = c + Math.sin(a) * r; const w = Math.sin(((r - 2.5) / 8.5) * Math.PI) * 2.8; for (let s = -w; s <= w; s += 0.5) p.t(px - Math.sin(a) * s, py + Math.cos(a) * s, PAL.sand, Math.abs(s) > w - 1 ? 1.5 : 4.5); }
        const sx = c + Math.cos(a + 0.63) * 11.5, sy = c + Math.sin(a + 0.63) * 11.5;
        p.R(sx - 1, sy - 1, 3, 2, PAL.sand, 1);
      }
      p.R(c - 1, c - 1, 2, 2, PAL.sand, 1.5);
      p.R(9, 7, 3, 1, PAL.bone, 5);
    });
    const dollar = mat('bchDollar', Sd, { rough: 0.85 });
    b.add(cyl(0.7, 0.1, 20, { ch: 0.035, cap: FULL, side: Sd.r(0, 0, 32, 2) }), dollar, [0, 0, 0], [Math.PI / 2, 0, 0]);
  },
};
