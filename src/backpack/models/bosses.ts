// v8f H10 boss loot (the new bosses of src/bosses/*): each boss drops its own legendary trophy on the pedestal.
//   smasherClub   THE SMASHER's dactyl club: a peacock-banded hammer of chitin on a lashed handle
//   espadonBlade  SIR ESPADON's bill: the long scarred sword-bill set in a brass guard and a sharkskin grip
//   bloatCrown    EMPEROR BLOAT's crown: a squat gold crown, puffer quills between its points, a pearl at the front
//   inkQueenSac   THE INK QUEEN's ink sac: a dark violet bladder corked with brass, two arm tips curled round it
//   choirBell     THE LONG CHOIR's bell: a rose glass swimming bell with a gold lip and trailing ribbons
import { mat, tube, torus, cone, cyl, ext, cbox, ball, type V2, type V3 } from './kit';
import { tx, PAL, pal } from './paint';
import { S } from './shared';
import type { Build } from './types';

export const BOSS_MODELS: Record<string, Build> = {
  smasherClub(b) {
    // the club: a fat saddle of chitin, peacock bands (green, teal, orange), a pale strike face
    const Ch = tx('bsClub', 32, 32, (p) => {
      p.all(PAL.green, 3);
      for (let y = 0; y < 32; y += 8) { p.R(0, y, 32, 3, PAL.teal, 4); p.R(0, y + 3, 32, 2, PAL.orange, 4); }
      p.R(0, 26, 32, 6, PAL.bone, 4.5);
      for (let x = 3; x < 32; x += 7) p.t(x, 12, PAL.teal, 5);
      p.R(0, 0, 32, 1, PAL.green, 5);
    });
    const chit = mat('bsClub', Ch, { rough: 0.45, metal: 0.1, emissive: '#0a4a3a', ek: 0.2 });
    b.add(ball(0.42, 10, 8), chit, [0.05, 0.62, 0], [0, 0, 0.3], [1.15, 0.85, 0.9]);
    b.add(ball(0.2, 8, 6), S.bone(), [0.4, 0.42, 0], [0, 0, 0], [1, 0.8, 0.9]);
    // the merus (the arm it swings from) and the lashed handle
    b.add(tube([[0, 0.3, 0], [-0.04, -0.3, 0], [0, -0.95, 0]], (t) => 0.13 - t * 0.03, { radial: 6, segs: 8 }), chit);
    for (let k = 0; k < 6; k++) b.add(torus(0.12, 0.035, 4, 8), S.twine(), [-0.02, -0.25 - k * 0.11, 0], [Math.PI / 2, 0, 0.1]);
    b.add(ball(0.12, 6, 5), S.gold(), [0, -1.02, 0]);
    // a pair of spines at the knuckle
    b.add(cone(0.06, 0.24, 5), S.bone(), [-0.35, 0.75, 0], [0, 0, 1.2]);
    b.add(cone(0.05, 0.2, 5), S.bone(), [-0.28, 0.48, 0.1], [0, 0, 1.6]);
  },
  espadonBlade(b) {
    // the bill: long, flat, scarred; a brass cross-guard, a sharkskin grip, a gold pommel
    const Bl = tx('bsBill', 48, 16, (p) => {
      p.all(PAL.navy, 3); p.R(0, 0, 48, 4, PAL.navy, 4.5); p.R(0, 12, 48, 4, PAL.steel, 2.5);
      p.scratch(8, 5, 6, PAL.steel); p.scratch(22, 7, 5, PAL.steel); p.scratch(34, 4, 7, PAL.steel);
      p.R(44, 0, 4, 16, PAL.steel, 4);
    });
    const bill = mat('bsBill', Bl, { rough: 0.4, metal: 0.25 });
    b.add(ext([[-0.08, -0.2], [0.08, -0.2], [0.06, 1.2], [0.02, 1.75], [-0.02, 1.75], [-0.06, 1.2]] as V2[], 0.06, 0.02), bill, [0, 0.15, 0]);
    b.add(cbox(0.62, 0.1, 0.14, 0.03), S.brass(), [0, -0.08, 0]);
    for (const s of [1, -1]) b.add(ball(0.06, 6, 4), S.gold(), [s * 0.33, -0.08, 0]);
    const Gr = tx('bsGrip', 16, 16, (p) => { p.all(PAL.ink, 3); for (let y = 0; y < 16; y += 3) for (let x = (y % 6) ? 1 : 0; x < 16; x += 3) p.t(x, y, PAL.ink, 5); });
    b.add(cyl(0.07, 0.5, 6), mat('bsGrip', Gr, { rough: 0.85 }), [0, -0.4, 0]);
    b.add(ball(0.1, 6, 5), S.gold(), [0, -0.7, 0]);
    // a ribbon of torn sail tied at the guard (the duelist's colours)
    const Rb = tx('bsRibbon', 8, 16, (p) => { p.all(PAL.red, 3.5); p.R(0, 0, 8, 2, PAL.red, 5); p.R(3, 0, 2, 16, PAL.yellow, 4); });
    b.add(ext([[0, 0], [0.1, -0.05], [0.18, -0.45], [0.06, -0.38]] as V2[], 0.02, 0.005), mat('bsRibbon', Rb, { rough: 0.9 }), [0.2, -0.1, 0.08]);
  },
  bloatCrown(b) {
    // a squat band with five points, quills between them, a pearl at the front
    const band: V3[] = [];
    for (let i = 0; i <= 20; i++) { const a = (i / 20) * Math.PI * 2; band.push([Math.cos(a) * 0.62, 0, Math.sin(a) * 0.5]); }
    b.add(tube(band, 0.12, { radial: 5, segs: 30, closed: true }), S.gold(), [0, -0.35, 0]);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + Math.PI / 2, x = Math.cos(a) * 0.6, z = Math.sin(a) * 0.48;
      b.add(cone(0.14, 0.55, 5), S.gold(), [x, 0.0, z]);
      b.add(ball(0.06, 6, 4), S.pearl(), [x, 0.3, z]);
      const a2 = a + Math.PI / 5;
      b.add(cone(0.04, 0.4, 4), S.bone(), [Math.cos(a2) * 0.62, -0.05, Math.sin(a2) * 0.5], [0, 0, (Math.cos(a2) > 0 ? -1 : 1) * 0.3]);
    }
    b.add(ball(0.16, 8, 6), S.pearl(), [0, -0.33, 0.55]);
    b.add(ball(0.08, 6, 4), S.sapphire(), [0.36, -0.33, 0.42]);
    b.add(ball(0.08, 6, 4), S.sapphire(), [-0.36, -0.33, 0.42]);
  },
  inkQueenSac(b) {
    const Sc = tx('bsInk', 32, 32, (p) => {
      p.all(PAL.purple, 2); p.R(0, 0, 32, 10, PAL.purple, 3); p.R(0, 0, 32, 3, PAL.purple, 4);
      for (let y = 4; y < 32; y += 7) for (let x = (y % 2) * 3; x < 32; x += 6) p.t(x, y, PAL.pink, 3);
      p.R(0, 26, 32, 6, PAL.ink, 1);
    });
    const sac = mat('bsInk', Sc, { rough: 0.35, emissive: '#2a0a3a', ek: 0.3 });
    b.add(ball(0.52, 10, 8), sac, [0, -0.15, 0], [0, 0, 0], [1, 1.12, 0.9]);
    b.add(tube([[0, 0.38, 0], [0, 0.6, 0], [0.03, 0.72, 0]], (t) => 0.16 - t * 0.04, { radial: 6, segs: 6 }), sac);
    b.add(cyl(0.15, 0.14, 7), S.brass(), [0.03, 0.78, 0]);
    b.add(ball(0.09, 6, 4), S.gold(), [0.03, 0.9, 0]);
    // two arm tips curled round the sac, suckers on the inside
    const Ar = tx('bsArm', 16, 16, (p) => { p.all(PAL.red, 3); p.R(0, 10, 16, 6, PAL.pink, 4); for (let x = 1; x < 16; x += 4) p.t(x, 12, PAL.pink, 5); });
    const arm = mat('bsArm', Ar, { rough: 0.6 });
    for (const s of [1, -1]) {
      const pts: V3[] = [];
      for (let i = 0; i <= 10; i++) { const t = i / 10, a = -1.2 + t * 3.6; pts.push([s * Math.cos(a) * (0.62 - t * 0.12), Math.sin(a) * 0.5 - 0.15, 0.25 + t * 0.15]); }
      b.add(tube(pts, (t) => 0.09 * (1 - t) + 0.02, { radial: 5, segs: 16 }), arm);
    }
  },
  choirBell(b) {
    // a rose glass bell (a lathe of rings), a gold lip, a lantern bead inside, two trailing ribbons
    const Gl = tx('bsBell', 16, 16, (p) => { p.all(PAL.pink, 4); p.R(0, 0, 16, 3, PAL.pink, 5); for (let x = 0; x < 16; x += 4) p.R(x, 0, 1, 16, PAL.coral, 4); });
    const glass = mat('bsBell', Gl, { rough: 0.15, metal: 0.05, opacity: 0.75, emissive: '#c04a7a', ek: 0.45 });
    const prof: V3[] = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; prof.push([0, 0.75 - t * 1.1, 0]); }
    b.add(tube(prof, (t) => 0.12 + Math.pow(t, 0.7) * 0.5, { radial: 10, segs: 12, caps: true }), glass);
    b.add(torus(0.6, 0.06, 5, 14), S.gold(), [0, -0.36, 0], [Math.PI / 2, 0, 0]);
    b.add(ball(0.14, 8, 6), mat('bsBead', null, { color: '#fff2b0', emissive: '#ffd060', ek: 1.2, rough: 0.3 }), [0, -0.15, 0]);
    b.add(torus(0.1, 0.03, 4, 8), S.gold(), [0, 0.82, 0]);
    const Rb = tx('bsTent', 8, 16, (p) => { p.all(PAL.coral, 3.5); for (let y = 0; y < 16; y += 4) p.R(0, y, 8, 1, PAL.pink, 5); });
    const rib = mat('bsTent', Rb, { rough: 0.6, emissive: '#a02a4a', ek: 0.3 });
    for (const s of [1, -1]) b.add(tube([[s * 0.3, -0.4, 0.05], [s * 0.36, -0.7, 0.1], [s * 0.25, -0.95, 0.05], [s * 0.34, -1.15, 0]], 0.04, { radial: 4, segs: 10 }), rib);
    void pal;
  },
};
