// v8f THE BEACH: the beach's own models, built on the loot-model kit (src/backpack/models/kit.ts: chunky PS2 facets
// over hand-painted pixel pages, merged per material): palms, coconuts, a herring gull (rigged wings, head, legs), a
// giant clam (a hinged lid), hermit crab sand castles (towers that crumble), a kelp spring, sand puffs' ripples, and
// the Beachcomber's gear (a metal detector, a long net, a bucket).
import * as THREE from 'three';
import { B, mat, lathe, cyl, ball, ext, surf, tube, cbox, prism, cone, warp, rock, type V2, type V3 } from '../backpack/models/kit';
import { PAL, tx, type Pt } from '../backpack/models/paint';
import { fanShell } from '../backpack/models/parts';
import { Rng } from '../core/rng';
import { mergeByMaterial } from '../backpack/models';

const TAU = Math.PI * 2;

/** a material that cuts its painted page's transparent pixels (fronds, feathers) */
function cutout(key: string, t: ReturnType<typeof tx>, o: Parameters<typeof mat>[2] = {}) {
  const m = mat(key, t, { ...o, side: THREE.DoubleSide });
  m.alphaTest = 0.5; m.transparent = false;
  return m;
}

// ================================================================== palm
const barkPage = () => tx('b:palmBark', 32, 32, (p: Pt) => {
  p.all(PAL.oak, 3);
  for (let y = 0; y < 32; y += 4) { p.R(0, y, 32, 1, PAL.oak, 1.2); p.R(0, y + 1, 32, 1, PAL.oak, 4.2); p.R(0, y + 3, 32, 1, PAL.oak, 2.4); }
  for (let x = 0; x < 32; x += 5) for (let y = 0; y < 32; y += 4) p.t(x + ((y / 4) % 2) * 2, y + 2, PAL.oak, 1.8);
});
const frondPage = () => tx('b:frond', 64, 16, (p: Pt) => {
  // a midrib and two rows of leaflets angled back along it (transparent between them)
  for (let x = 0; x < 64; x++) {
    const L = Math.round(7 * Math.sin(Math.PI * Math.min(1, (x + 4) / 66)));
    if (x % 3 === 2) continue;
    for (let i = 1; i <= L; i++) {
      const tone = 2.6 + (i / L) * 1.8 + ((x >> 2) % 2) * 0.3;
      p.t(x - Math.floor(i * 0.4), 7 - i, PAL.green, tone); p.t(x - Math.floor(i * 0.4), 8 + i, PAL.green, tone - 0.6);
    }
  }
  p.R(0, 7, 64, 2, PAL.kelp, 3.5);
});
const nutPage = () => tx('b:coconut', 16, 16, (p: Pt) => {
  p.all(PAL.dark, 2.6);
  for (let i = 0; i < 26; i++) p.t((i * 7) % 16, (i * 5) % 16, PAL.dark, 1.4 + (i % 3) * 0.6);
  p.R(0, 0, 16, 3, PAL.green, 2.4);
  p.t(6, 13, PAL.black, 1); p.t(9, 13, PAL.black, 1); p.t(7, 15, PAL.black, 1);
});

const palmCache = new Map<number, THREE.Object3D>();
/** a coconut palm about H metres tall, leaning `lean` (radians of curve); crown at userData.crown (local) */
export function palmModel(variant: number, lean = 0.2): THREE.Object3D {
  const key = variant * 100 + Math.round(lean * 40);
  let t: THREE.Object3D | undefined = palmCache.get(key);
  if (!t) {
    const r = new Rng(9001 + variant * 31);
    const b = new B();
    const bark = mat('b:palmBark', barkPage(), { rough: 0.95 });
    const leaf = cutout('b:frond', frondPage(), { rough: 0.8 });
    const nut = mat('b:coconut', nutPage(), { rough: 0.7 });
    const H = 4.6 + variant * 0.5, n = 10;
    const at = (u: number): V3 => [Math.sin(lean) * H * u * u * 1.2, H * u, 0];
    for (let i = 0; i < n; i++) {
      const a = at(i / n), c = at((i + 1) / n);
      const dx = c[0] - a[0], dy = c[1] - a[1], h = Math.hypot(dx, dy);
      const r0 = 0.2 - (i / n) * 0.07, r1 = 0.2 - ((i + 1) / n) * 0.07;
      b.add(lathe([[r0 * 0.92, 0], [r0 * 1.08, h * 0.25], [r1 * 1.0, h * 0.85], [r1 * 0.9, h * 1.02]], 7, { phase: i * 0.4 }), bark, a, [0, i * 0.5, -Math.atan2(dx, dy)]);
    }
    // the root flare in the sand
    b.add(lathe([[0.34, -0.1], [0.3, 0.05], [0.22, 0.3]], 7), bark, [0, 0, 0]);
    const top = at(1);
    // fronds: 9 drooping leaves round the crown, a few young ones pointing up
    const nf = 9;
    for (let k = 0; k < nf; k++) {
      const yaw = (k / nf) * TAU + r.range(-0.2, 0.2);
      const L = r.range(2.3, 3.0), up = r.range(0.25, 0.55), droop = r.range(0.9, 1.3);
      const g = surf(10, 2, (u, v) => {
        const w = 0.42 * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.05 + 0.03)), 0.7);
        const y = L * (up * u - droop * 0.55 * u * u);
        const z = (v * 2 - 1) * w;
        // the leaf folds along the midrib (a shallow V)
        return [L * u * 0.95, y - Math.abs(z) * 0.25, z];
      }, { uv: [0, 0, 1, 1] });
      b.add(g, leaf, top, [0, yaw, r.range(-0.15, 0.1)]);
    }
    for (let k = 0; k < 3; k++) {
      const yaw = (k / 3) * TAU + 0.6;
      b.add(surf(6, 2, (u, v) => [0.9 * u * 0.4, 1.1 * u, (v * 2 - 1) * 0.16 * Math.sin(Math.PI * u)], { uv: [0, 0, 1, 1] }), leaf, top, [0, yaw, 0]);
    }
    // the coconut cluster under the crown
    for (let k = 0; k < 4; k++) { const a = k * 1.7; b.add(ball(0.17, 7, 5), nut, [top[0] + Math.cos(a) * 0.2, top[1] - 0.25 - (k % 2) * 0.12, Math.sin(a) * 0.2], [0, a, 0.3], [1, 1.12, 1]); }
    const m = mergeByMaterial(b.g);
    m.userData.crown = top;
    palmCache.set(key, m);
    t = m;
  }
  const c = t.clone(true);
  c.userData.crown = t.userData.crown;
  return c;
}

/** a coconut (about 0.36 m) */
export function coconutModel(): THREE.Object3D {
  const b = new B();
  b.add(ball(0.18, 8, 6), mat('b:coconut', nutPage(), { rough: 0.7 }), [0, 0, 0], [0, 0, 0], [1, 1.1, 1]);
  return b.g;
}

// ================================================================== gull
const featherPage = () => tx('b:feather', 32, 32, (p: Pt) => {
  p.all(PAL.white, 4.6);
  for (let y = 0; y < 32; y += 3) for (let x = (y % 2) * 2; x < 32; x += 4) p.t(x, y, PAL.white, 3.8);
});
const mantlePage = () => tx('b:mantle', 32, 32, (p: Pt) => {
  p.all(PAL.lead, 3.6);
  for (let y = 0; y < 32; y += 3) for (let x = (y % 2) * 2; x < 32; x += 4) { p.t(x, y, PAL.lead, 3.0); p.t(x + 1, y, PAL.lead, 4.2); }
  // the trailing edge: white tips on the secondaries
  p.R(0, 28, 32, 4, PAL.white, 4.6);
});
const tipPage = () => tx('b:wingtip', 32, 16, (p: Pt) => {
  p.all(PAL.black, 2);
  for (let x = 2; x < 32; x += 5) { p.R(x, 12, 2, 3, PAL.white, 4.6); p.t(x, 11, PAL.black, 3); }
  p.R(0, 0, 32, 2, PAL.lead, 3.4);
});
const beakPage = () => tx('b:beak', 16, 8, (p: Pt) => { p.all(PAL.yellow, 3.6); p.R(10, 4, 4, 3, PAL.red, 3); p.R(0, 0, 16, 1, PAL.yellow, 4.6); });
const legPage = () => tx('b:gullLeg', 8, 8, (p: Pt) => { p.all(PAL.pink, 3.4); p.R(0, 6, 8, 2, PAL.pink, 2.2); });
const eyePage = () => tx('b:gullEye', 8, 8, (p: Pt) => { p.all(PAL.yellow, 4.4); p.R(2, 2, 4, 4, PAL.black, 0.5); p.t(2, 2, PAL.white, 5); p.R(0, 0, 8, 1, PAL.red, 3); });

export interface GullRig {
  root: THREE.Group; body: THREE.Group; head: THREE.Group;
  wing: { shoulder: THREE.Group; wrist: THREE.Group }[];
  legs: THREE.Group[];
  /** flap 0..1 phase, fold 0 (spread) .. 1 (tucked), dive 0..1 (wings swept back) */
  pose(flap: number, fold: number, dive: number, t: number): void;
}
/** a herring gull about 0.9 m long (wingspan ~1.6 m), facing +x */
export function gullModel(): GullRig {
  const fe = mat('b:feather', featherPage(), { rough: 0.85 });
  const mn = mat('b:mantle', mantlePage(), { rough: 0.85 });
  const tip = mat('b:wingtip', tipPage(), { rough: 0.8 });
  const bk = mat('b:beak', beakPage(), { rough: 0.5 });
  const lg = mat('b:gullLeg', legPage(), { rough: 0.7 });
  const ey = mat('b:gullEye', eyePage(), { rough: 0.3 });
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const B0 = new B(); body.add(B0.g);
  // body: a lathed spindle along +x, the grey mantle as a flattened shell over the back
  B0.add(lathe([[0.001, -0.36], [0.07, -0.3], [0.13, -0.16], [0.15, 0], [0.14, 0.12], [0.1, 0.2], [0.001, 0.24]], 9), fe, [0, 0, 0], [0, 0, -Math.PI / 2], [1, 1, 0.92], { smooth: 0.9 });
  B0.add(lathe([[0.001, -0.3], [0.1, -0.22], [0.145, -0.05], [0.14, 0.1], [0.001, 0.18]], 9, { arc: Math.PI }), mn, [0, 0.025, 0], [Math.PI / 2, 0, -Math.PI / 2], [1, 1, 0.75], { smooth: 0.9 });
  // tail: a white fan with a grey base
  B0.add(ext([[0, -0.07], [-0.2, -0.1], [-0.23, 0], [-0.2, 0.1], [0, 0.07]], 0.02, 0.006), fe, [-0.3, 0.03, -0.01], [Math.PI / 2, 0, 0.1]);
  // head + neck
  const head = new THREE.Group(); head.position.set(0.2, 0.08, 0); body.add(head);
  const H = new B(); head.add(H.g);
  H.add(ball(0.085, 9, 7), fe, [0.06, 0.03, 0], [0, 0, 0], [1.15, 1, 0.92], { smooth: 0.9 });
  H.add(lathe([[0.07, -0.08], [0.075, 0], [0.06, 0.06]], 8), fe, [0, -0.01, 0], [0, 0, -1.1]);
  // the beak: a hooked upper and a lower mandible with the red gonys spot
  H.add(prism(0.024, 0.13, 5, 0.25, { rTop: 0.012 }), bk, [0.14, 0.03, 0], [0, 0, -Math.PI / 2 - 0.05]);
  H.add(prism(0.018, 0.11, 5, 0.3, { rTop: 0.01 }), bk, [0.14, 0.008, 0], [0, 0, -Math.PI / 2 + 0.08]);
  H.add(cone(0.012, 0.03, 5), bk, [0.265, 0.025, 0], [0, 0, -Math.PI + 0.6]);
  for (const s of [-1, 1]) H.add(ball(0.017, 6, 5), ey, [0.1, 0.055, s * 0.062], [0, s * 0.9, 0]);
  // wings: shoulder (arm, grey with white trailing edge) -> wrist (hand, grey into black tips with white mirrors)
  const wing: GullRig['wing'] = [];
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Group(); shoulder.position.set(0.04, 0.08, s * 0.1); body.add(shoulder);
    const W1 = new B(); shoulder.add(W1.g);
    const arm: V2[] = [[0.06, 0], [0.1, 0.36], [0.04, 0.52], [-0.12, 0.52], [-0.14, 0.34], [-0.12, 0.12], [-0.08, 0]];
    W1.add(ext(arm, 0.025, 0.008), mn, [0, 0, 0], [s * Math.PI / 2, 0, 0], [1, 1, s]);
    const wrist = new THREE.Group(); wrist.position.set(0, 0, s * 0.5); shoulder.add(wrist);
    const W2 = new B(); wrist.add(W2.g);
    const hand: V2[] = [[0.1, 0], [0.08, 0.22], [0.0, 0.46], [-0.06, 0.48], [-0.1, 0.3], [-0.12, 0.08], [-0.12, 0]];
    W2.add(ext(hand.map(([x, y]) => [x, y * 0.55] as V2), 0.02, 0.006), mn, [0, 0, 0], [s * Math.PI / 2, 0, 0], [1, 1, s]);
    W2.add(ext(hand.map(([x, y]) => [x * 0.9, 0.22 + y * 0.48] as V2), 0.022, 0.006), tip, [0, 0, 0], [s * Math.PI / 2, 0, 0], [1, 1, s]);
    wing.push({ shoulder, wrist });
  }
  // legs and webbed feet (tucked in flight)
  const legs: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const g = new THREE.Group(); g.position.set(-0.02, -0.1, s * 0.05); body.add(g);
    const L = new B(); g.add(L.g);
    L.add(cyl(0.012, 0.16, 5), lg, [0, -0.08, 0]);
    L.add(ext([[0, 0], [0.09, 0.04], [0.1, 0], [0.09, -0.04]], 0.008, 0.002), lg, [0, -0.16, 0], [Math.PI / 2, 0, 0]);
    legs.push(g);
  }
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; } });
  return {
    root, body, head, wing, legs,
    pose(flap, fold, dive, t) {
      const a = Math.sin(flap * TAU);
      wing.forEach((w, i) => {
        const s = i === 0 ? -1 : 1;
        // spread: arm up/down with the beat, the hand lagging; folded: swept back along the body; dive: half back
        const beat = a * 0.75 * (1 - fold) * (1 - dive * 0.8);
        w.shoulder.rotation.set(s * (beat + fold * 0.3), (fold * 1.25 + dive * 0.85) * -1 * 0 + (fold * 0.2), 0);
        w.shoulder.rotation.y = -(fold * 1.35 + dive * 0.7);
        w.shoulder.rotation.x = s * (beat - fold * 0.15 + dive * 0.2);
        w.wrist.rotation.set(s * (Math.sin(flap * TAU - 0.9) * 0.5 * (1 - fold)), -(fold * 1.9 + dive * 0.6), 0);
      });
      for (const l of legs) { l.rotation.z = (1 - fold) * 1.2 + Math.sin(t * 3) * 0.02; l.visible = true; }
      head.rotation.z = Math.sin(t * 1.7) * 0.06 - dive * 0.3;
    },
  };
}

// ================================================================== giant clam (a hinged lid)
export function clamModel(): { root: THREE.Group; lid: THREE.Group } {
  const SP = PAL.shell;
  const O = tx('b:clamOut', 36, 32, (p: Pt) => {
    for (let y = 0; y < 32; y++) for (let x = 0; x < 36; x++) p.t(x, y, (Math.floor((31 - y) / 6) % 2) ? PAL.bone : SP, (x % 2 ? 4 : 2.8) - (y < 4 ? 1 : 0));
    for (let y = 5; y < 32; y += 6) p.R(0, y, 36, 1, SP, 1.6);
  });
  const I = tx('b:clamIn', 16, 16, (p: Pt) => { p.all(PAL.pearl, 4); p.R(0, 0, 16, 5, PAL.teal, 3.2); for (let x = 0; x < 16; x += 2) p.t(x, 4, PAL.aqua, 4.5); });
  const M = tx('b:clamMantle', 32, 8, (p: Pt) => { p.all(PAL.teal, 3); for (let x = 0; x < 32; x += 3) { p.t(x, 3, PAL.aqua, 4.6); p.t(x + 1, 5, PAL.blue, 3.4); } });
  const out = mat('b:clamOut', O, { rough: 0.55 }), inn = mat('b:clamIn', I, { rough: 0.35 }), mant = mat('b:clamMantle', M, { rough: 0.4, emissive: '#1a6a7a', ek: 0.25 });
  const root = new THREE.Group();
  const b = new B(); root.add(b.g);
  // the bottom valve, hinge at the back
  fanShell(b, out, inn, { R: 0.95, spread: 1.25, ribs: 6, dome: 0.32, rib: 0.07, scallop: 0.1, pos: [0, 0.05, 0.3], rot: [-Math.PI / 2, 0, 0], thick: 0.05 });
  // the wavy mantle lip showing between the valves
  const lip: V3[] = [];
  for (let i = 0; i <= 14; i++) { const a = (i / 14 - 0.5) * 2.2; lip.push([Math.sin(a) * 0.8, 0.14 + Math.sin(i * 1.9) * 0.03, 0.3 - Math.cos(a) * 0.75]); }
  b.add(tube(lip, 0.07, { radial: 5, segs: 28 }), mant);
  const lid = new THREE.Group(); lid.position.set(0, 0.12, -0.42); root.add(lid);
  const L = new B(); lid.add(L.g);
  fanShell(L, out, inn, { R: 0.95, spread: 1.25, ribs: 6, dome: 0.32, rib: 0.07, scallop: 0.1, pos: [0, 0.02, 0.72], rot: [Math.PI / 2, 0, Math.PI], thick: 0.05 });
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = true; });
  return { root, lid };
}

// ================================================================== hermit crab sand castle
const sandPage = () => tx('b:castleSand', 32, 32, (p: Pt) => {
  p.all(PAL.sand, 4);
  for (let i = 0; i < 90; i++) p.t((i * 13) % 32, (i * 7) % 32, PAL.sand, 3 + (i % 3) * 0.6);
  for (let y = 6; y < 32; y += 7) p.R(0, y, 32, 1, PAL.sand, 3.1);
});
const flagPage = () => tx('b:flag', 16, 12, (p: Pt) => { p.all(PAL.red, 3.4); p.R(0, 4, 16, 4, PAL.white, 4.6); p.R(5, 0, 4, 12, PAL.yellow, 4); });
/** a sand castle (keep + towers + wall, a shell door, a flag); parts in userData.parts crumble when hit */
export function castleModel(big: boolean, seed: number): THREE.Group {
  const r = new Rng(seed);
  const sand = mat('b:castleSand', sandPage(), { rough: 1 });
  const flag = mat('b:flag', flagPage(), { rough: 0.8, side: THREE.DoubleSide });
  const shellM = mat('b:castleShell', tx('b:castleShell', 16, 16, (p: Pt) => { p.all(PAL.shell, 4); for (let x = 1; x < 16; x += 3) p.R(x, 0, 1, 16, PAL.shell, 2.6); }), { rough: 0.5 });
  const root = new THREE.Group();
  const parts: THREE.Group[] = [];
  const S = big ? 1.35 : 1;
  const tower = (x: number, z: number, h: number, rr: number) => {
    const g = new THREE.Group(); g.position.set(x * S, 0, z * S); root.add(g); parts.push(g);
    const b = new B(); g.add(b.g);
    // a bucket-cast tower: tapered, with a crenellated rim
    b.add(cyl(rr * S, h * S, 9, { rTop: rr * 0.86 * S }), sand, [0, h * S / 2, 0]);
    for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; b.add(cbox(0.12 * S, 0.14 * S, 0.12 * S, 0.02), sand, [Math.cos(a) * rr * 0.8 * S, h * S + 0.06 * S, Math.sin(a) * rr * 0.8 * S], [0, -a, 0]); }
    // drip ridges down the side
    for (let k = 0; k < 3; k++) { const a = r.range(0, TAU); b.add(ball(0.06 * S, 5, 4), sand, [Math.cos(a) * rr * 0.95 * S, r.range(0.2, h * 0.8) * S, Math.sin(a) * rr * 0.95 * S], [0, 0, 0], [1, 1.6, 1]); }
    return { g, b, top: h * S };
  };
  const keep = tower(0, 0, 0.75, 0.32);
  tower(-0.55, 0.15, 0.48, 0.2); tower(0.55, 0.15, 0.48, 0.2);
  if (big) tower(0, -0.45, 0.62, 0.22);
  // the wall between, and a cockle-shell door on the keep
  const wall = new THREE.Group(); root.add(wall); parts.push(wall);
  const wb = new B(); wall.add(wb.g);
  wb.add(cbox(1.1 * S, 0.3 * S, 0.24 * S, 0.04), sand, [0, 0.15 * S, 0.18 * S]);
  for (let k = -2; k <= 2; k++) wb.add(cbox(0.12 * S, 0.1 * S, 0.12 * S, 0.02), sand, [k * 0.22 * S, 0.34 * S, 0.18 * S]);
  fanShell(keep.b, shellM, shellM, { R: 0.16 * S, ribs: 7, dome: 0.05, pos: [0, 0.06 * S, 0.3 * S], s: 1 });
  // the flag on a driftwood stick
  keep.b.add(cyl(0.012, 0.45 * S, 5), mat('b:flagStick', tx('b:flagStick', 4, 8, (p: Pt) => p.all(PAL.drift, 3)), {}), [0, keep.top + 0.22 * S, 0]);
  keep.b.add(ext([[0, 0], [0.22, 0.06], [0, 0.13]], 0.004, 0.001), flag, [0.01, keep.top + 0.32 * S, 0]);
  // a moat ring of darker damp sand at the base
  const mb = new B(); root.add(mb.g);
  mb.add(lathe([[0.75 * S, 0], [0.9 * S, 0.03], [1.05 * S, 0]], 12), mat('b:castleDamp', tx('b:castleDamp', 8, 8, (p: Pt) => p.all(PAL.sand, 2.6)), { rough: 1 }), [0, -0.02, 0]);
  root.userData.parts = parts;
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return root;
}

// ================================================================== kelp spring (a coiled stalk with a float bulb)
export function kelpSpringModel(): { root: THREE.Group; top: THREE.Group } {
  const K = mat('b:kelpStalk', tx('b:kelpStalk', 16, 32, (p: Pt) => { p.all(PAL.kelp, 3); for (let y = 0; y < 32; y += 4) p.R(0, y, 16, 1, PAL.kelp, 2); p.R(6, 0, 2, 32, PAL.kelp, 4); }), { rough: 0.6 });
  const F = mat('b:kelpBulb', tx('b:kelpBulb', 16, 16, (p: Pt) => { p.all(PAL.orange, 3.2); p.R(0, 0, 16, 5, PAL.orange, 4.4); p.t(4, 3, PAL.white, 5); }), { rough: 0.35 });
  const L = mat('b:kelpBlade', tx('b:kelpBlade', 16, 32, (p: Pt) => { p.all(PAL.kelp, 3.6); for (let y = 0; y < 32; y += 3) p.R(0, y, 16, 1, PAL.kelp, 4.4); }), { rough: 0.6, side: THREE.DoubleSide });
  const root = new THREE.Group();
  const b = new B(); root.add(b.g);
  // the holdfast and a coil of stalk (the spring)
  b.add(rock(5, 0.28, [1, 0.45, 1], 12, 0.3), K, [0, 0.05, 0]);
  const coil: V3[] = [];
  for (let i = 0; i <= 28; i++) { const a = i * 0.65; coil.push([Math.cos(a) * 0.16, 0.08 + i * 0.022, Math.sin(a) * 0.16]); }
  b.add(tube(coil, 0.045, { radial: 5, segs: 56 }), K);
  const top = new THREE.Group(); top.position.set(0, 0.72, 0); root.add(top);
  const T = new B(); top.add(T.g);
  T.add(ball(0.2, 8, 6), F, [0, 0.12, 0], [0, 0, 0], [1, 0.8, 1]);
  // blades fanning off the float (the pad you land on)
  for (let k = 0; k < 5; k++) T.add(warp(surf(6, 1, (u, v) => [u * 0.7, 0.05 + Math.sin(u * 3) * 0.06, (v - 0.5) * 0.22 * (1 - u * 0.5)]), (p) => { p.y -= p.x * p.x * 0.25; }), L, [0, 0.12, 0], [0, (k / 5) * TAU, 0]);
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = true; });
  return { root, top };
}

// ================================================================== the Beachcomber's gear
/** a metal detector: arm cuff, grip, shaft, control box and the search coil (+z = along the shaft) */
export function detectorModel(): { root: THREE.Group; coil: THREE.Object3D; lamp: THREE.Mesh } {
  const st = mat('b:detSteel', tx('b:detSteel', 16, 16, (p: Pt) => { p.all(PAL.steel, 3.6); p.R(0, 0, 16, 3, PAL.steel, 4.8); p.R(0, 12, 16, 4, PAL.steel, 2.4); }), { rough: 0.35, metal: 0.7 });
  const bl = mat('b:detBlack', tx('b:detBlack', 16, 16, (p: Pt) => { p.all(PAL.black, 3); for (let x = 0; x < 16; x += 3) p.R(x, 0, 1, 16, PAL.black, 4.5); }), { rough: 0.6 });
  const box = mat('b:detBox', tx('b:detBox', 24, 16, (p: Pt) => {
    p.all(PAL.yellow, 3.4); p.panel(2, 2, 20, 12, PAL.black, 2);
    p.R(4, 4, 10, 6, PAL.teal, 3.6); for (let x = 5; x < 13; x += 2) p.R(x, 9 - (x % 4), 1, 1 + (x % 4), PAL.aqua, 5);
    p.R(16, 5, 3, 3, PAL.red, 3.8); p.R(16, 10, 3, 2, PAL.black, 4);
  }), { rough: 0.5 });
  const root = new THREE.Group();
  const b = new B(); root.add(b.g);
  b.add(cyl(0.03, 1.5, 6), st, [0, 0, 0.6], [Math.PI / 2, 0, 0]);
  b.add(cbox(0.1, 0.12, 0.18, 0.02), bl, [0, 0.07, -0.1]);
  b.add(cbox(0.16, 0.1, 0.22, 0.02, { pz: [0, 0, 1, 1] }), box, [0, 0.1, 0.12], [0.2, 0, 0]);
  b.add(cyl(0.06, 0.12, 6, { open: true }), bl, [0, 0.02, -0.28], [Math.PI / 2, 0, 0]);
  const coil = new B();
  coil.add(lathe([[0.26, -0.02], [0.3, 0], [0.26, 0.03], [0.22, 0]], 12), bl);
  coil.add(cyl(0.22, 0.015, 12), mat('b:detCoil', tx('b:detCoil', 8, 8, (p: Pt) => p.all(PAL.navy, 3.2)), { rough: 0.5 }), [0, 0, 0]);
  coil.g.position.set(0, -0.08, 1.42); coil.g.rotation.x = -0.35;
  root.add(coil.g);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 4), new THREE.MeshBasicMaterial({ color: '#ff4a2a' }));
  lamp.position.set(0.05, 0.17, 0.12); root.add(lamp);
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; } });
  return { root, coil: coil.g, lamp };
}

/** a long-handled landing net (the mouth at +z) */
export function longNetModel(len = 2.2, mouth = 0.55): { root: THREE.Group; mouth: THREE.Object3D } {
  const pole = mat('b:netPole', tx('b:netPole', 8, 32, (p: Pt) => { p.wood(0, 0, 8, 32, PAL.oak, { vertical: true, lines: 2 }); p.R(0, 26, 8, 3, PAL.black, 3); }), { rough: 0.8 });
  const rim = mat('b:netRim', tx('b:netRim', 8, 8, (p: Pt) => p.all(PAL.steel, 3.2)), { rough: 0.4, metal: 0.6 });
  const mesh = mat('b:netMesh', tx('b:netMesh', 16, 16, (p: Pt) => { for (let i = 0; i < 16; i += 4) { p.R(i, 0, 1, 16, PAL.white, 4.4); p.R(0, i, 16, 1, PAL.white, 4.4); } }), { rough: 0.9 });
  mesh.side = THREE.DoubleSide; mesh.alphaTest = 0.5;
  const root = new THREE.Group();
  const b = new B(); root.add(b.g);
  b.add(cyl(0.025, len, 6), pole, [0, 0, len / 2], [Math.PI / 2, 0, 0]);
  const m = new THREE.Group(); m.position.set(0, 0, len + mouth); root.add(m);
  const M = new B(); m.add(M.g);
  const ring: V3[] = []; for (let i = 0; i <= 16; i++) { const a = (i / 16) * TAU; ring.push([Math.cos(a) * mouth, Math.sin(a) * mouth, 0]); }
  M.add(tube(ring, 0.02, { radial: 4, segs: 32 }), rim);
  M.add(lathe([[mouth, 0], [mouth * 0.8, -0.3], [mouth * 0.45, -0.6], [0.05, -0.72]], 10), mesh, [0, 0, 0], [-Math.PI / 2, 0, 0]);
  root.traverse((o) => { const mm = o as THREE.Mesh; if (mm.isMesh) { mm.castShadow = true; mm.frustumCulled = false; } });
  return { root, mouth: m };
}

/** a tin bucket (full of crabs, for the boss) */
export function bucketModel(): THREE.Group {
  const tin = mat('b:bucket', tx('b:bucket', 24, 16, (p: Pt) => { p.all(PAL.teal, 3.4); p.R(0, 0, 24, 2, PAL.steel, 4.6); p.R(0, 14, 24, 2, PAL.steel, 2.6); for (let x = 3; x < 24; x += 6) p.R(x, 5, 3, 3, PAL.yellow, 4); }), { rough: 0.45, metal: 0.4 });
  const b = new B();
  b.add(cyl(0.3, 0.42, 10, { rTop: 0.36, open: true }), tin, [0, 0.21, 0]);
  b.add(cyl(0.3, 0.02, 10), tin, [0, 0.01, 0]);
  const handle: V3[] = []; for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI; handle.push([Math.cos(a) * 0.36, 0.42 + Math.sin(a) * 0.3, 0]); }
  b.add(tube(handle, 0.012, { radial: 4, segs: 14 }), mat('b:detSteel', null));
  b.g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = true; });
  return b.g;
}
