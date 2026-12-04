// v8g (U10) 3D BOSS BARS: every boss's health is an object built from its own motif, lit and inked on the HUD stage
// (src/ui/obj/stage.ts), bottom centre:
//   kingCrab      KING KRAKKUS        red chitin plates with a ridge and spikes, a claw and a spiked crown for ends
//   smasher       THE SMASHER         iridescent mantis-shrimp plates (green / blue / gold / red), a club, eye stalks
//   motherMoray   THE KELP STRANGLER  a mottled moray body with spots and a pale belly, the head and the tail fin
//   espadon       SIR ESPADON         a steel blade with a fuller, a gold hilt, the swordfish's bill for a point
//   captainGaff   CAPTAIN GAFF        a gaff pole with brass bands, the anchor and the hook
//   inkQueen      THE INK QUEEN       an ink vial: black-violet ink in a glass tube, a cork and a wax seal
//   brassTitan    THE BRASS TITAN     a frosted brass pipe with riveted collars, a pressure gauge and a valve wheel
//   leviathan     THE LEVIATHAN       a fleshy lure stalk with glowing dots, a toothy jaw, the lantern
//   longChoir     THE LONG CHOIR      a bioluminescent chain of bells, a float and a trailing tentacle
//   whaleShark    THE GENTLE GIANT    spotted whale-shark hide with gill slits, a rusty hook and the tail
//   beachcomber   BARNABY BRINE       a driftwood plank with net over it, a cork float and his metal detector
//   emperorBloat  EMPEROR BLOAT       spiny puffer balls, a crowned head and a tail fin
// One fill shader on all the motif's segment materials (bar-local x from a per-bar inverse matrix, patched in at the
// end of the fragment, so it composes with the HUD's banded light): alive in its own colours, a pale CHIP trail of
// what the last blows took, ink-dark where the health has gone. On top of that:
//   BUILD-IN   the ends slam in, the segments drop into place left to right (the HUD paints the name on)
//   NOTCHES    a pin at each phase threshold; at the transition it cracks and breaks off spinning
//   STAGGER    the whole bar pulses gold (the HUD stamps STAGGER over it)
//   DEATH      cracks run across it, it shakes, then it shatters into falling pieces
//
//   const b = new BossBar3D('kingCrab', 240);  stage.put(b.root, x, y, z)
//   b.update(dt, view | null)    (null: the boss is gone: a dying bar finishes shattering)   b.done -> remove it
//   b.events: what happened this frame (for the HUD's 2D puffs and sounds)
import * as THREE from 'three';
import { chainKey } from '../../gfx/retro';
import { audio } from '../../audio/audio';

export interface BossBarView {
  id: string; name: string; title: string;
  hp: number; max: number; phase: number; phases: number;
  /** hp fractions where phases 2, 3 start */
  phaseAt: number[];
  /** the boss is staggered right now */
  stagger: boolean;
  /** 'intro' | 'fight' | 'transition' | 'dying' | 'dead' */
  state: string;
  poise: number;
}

type Mats = Record<string, THREE.MeshStandardMaterial>;
interface MotifDef {
  /** design units per segment */
  segLen: number;
  /** the depleted ink and the chip's pale tint */
  dead: string; chip: string;
  mats(): Mats;
  /** materials that take the fill shader (the rest, like caps and glass, stay as they are) */
  fill: string[];
  seg(i: number, n: number, w: number, h: number, m: Mats): THREE.Object3D;
  capL(h: number, m: Mats): THREE.Object3D;
  capR(h: number, m: Mats): THREE.Object3D;
  pin(h: number, m: Mats): THREE.Object3D;
  /** sounds: a segment landing, a notch breaking, the shatter */
  tick: string; crack: string; shatter: string;
}

// ------------------------------------------------------------------ little builders
const hs = (a: number, b = 0) => { let n = (a * 374761393 + b * 668265263) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
const mat = (color: string, o: { r?: number; m?: number; e?: string; ei?: number; op?: number } = {}) => new THREE.MeshStandardMaterial({
  color, roughness: o.r ?? 0.7, metalness: o.m ?? 0, flatShading: true, emissive: o.e ?? '#000000', emissiveIntensity: o.ei ?? (o.e ? 0.6 : 0),
  transparent: o.op !== undefined, opacity: o.op ?? 1, depthWrite: o.op === undefined,
});
const box = (w: number, h: number, d: number, m: THREE.Material) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
const sph = (r: number, m: THREE.Material, det = 1) => new THREE.Mesh(new THREE.IcosahedronGeometry(r, det), m);
/** a cylinder lying along x */
const rod = (r: number, len: number, m: THREE.Material, seg = 8) => { const g = new THREE.CylinderGeometry(r, r, len, seg); g.rotateZ(Math.PI / 2); return new THREE.Mesh(g, m); };
/** a cone pointing along (dx, dy) in the bar's plane */
const spike = (r: number, len: number, m: THREE.Material, dx: number, dy: number, seg = 6) => { const g = new THREE.ConeGeometry(r, len, seg); g.rotateZ(Math.atan2(dy, dx) - Math.PI / 2); return new THREE.Mesh(g, m); };
/** a ring round the bar's axis */
const collar = (R: number, r: number, m: THREE.Material) => { const g = new THREE.TorusGeometry(R, r, 5, 12); g.rotateY(Math.PI / 2); return new THREE.Mesh(g, m); };
/** a ring facing the viewer (arc in radians) */
const ring = (R: number, r: number, m: THREE.Material, arc = Math.PI * 2) => new THREE.Mesh(new THREE.TorusGeometry(R, r, 5, 14, arc), m);
const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z = 0, rz = 0, s?: [number, number, number]) => { o.position.set(x, y, z); o.rotation.z += rz; if (s) o.scale.set(...s); return o; };
const grp = (...o: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...o); return g; };

// ------------------------------------------------------------------ the twelve motifs
const MOTIFS: Record<string, MotifDef> = {
  kingCrab: {
    segLen: 15, dead: '#160a0c', chip: '#ffd8b0', tick: 'crab_click1', crack: 'crunch1', shatter: 'rock_crumble1',
    mats: () => ({ shell: mat('#c63e26', { r: 0.5 }), shell2: mat('#ea7444', { r: 0.45 }), ridge: mat('#741a12'), spike: mat('#f2d2a4', { r: 0.4 }), iron: mat('#3a3438', { m: 0.5, r: 0.4 }) }),
    fill: ['shell', 'shell2', 'ridge', 'spike'],
    seg: (i, _n, w, h, m) => {
      const g = grp(box(w * 0.94, h, h * 0.7, m.shell), at(box(w * 0.78, h * 0.58, h * 0.2, m.shell2), 0, -h * 0.06, h * 0.38), at(box(w * 0.94, h * 0.16, h * 0.76, m.ridge), 0, h * 0.46, 0));
      if (i % 2 === 0) g.add(at(spike(h * 0.15, h * 0.5, m.spike, 0, 1), 0, h * 0.72, 0));
      return g;
    },
    capL: (h, m) => grp(at(sph(h * 0.72, m.shell), -h * 0.55, 0, 0, 0, [1.25, 1, 0.8]), at(spike(h * 0.3, h * 1.5, m.shell2, -1, 0.35), -h * 1.6, h * 0.32), at(spike(h * 0.26, h * 1.2, m.shell2, -1, -0.3), -h * 1.45, -h * 0.36), at(spike(h * 0.1, h * 0.4, m.spike, -1, 0.35), -h * 2.35, h * 0.6)),
    capR: (h, m) => grp(at(box(h * 0.5, h * 1.25, h * 0.8, m.shell), h * 0.2, 0), ...[-0.4, 0, 0.4].map((y) => at(spike(h * 0.17, h * 0.75, m.spike, 1, y), h * 0.8, y * h))),
    pin: (h, m) => grp(box(h * 0.36, h * 1.45, h * 0.95, m.iron), at(sph(h * 0.12, m.spike, 0), 0, h * 0.4, h * 0.5)),
  },
  smasher: {
    segLen: 13, dead: '#0c0e14', chip: '#e0fff0', tick: 'k_tick1', crack: 'snap1', shatter: 'k_glass2',
    mats: () => ({ p0: mat('#2aa86a', { r: 0.35 }), p1: mat('#2a86b4', { r: 0.35 }), p2: mat('#d0a42a', { r: 0.35 }), p3: mat('#d4482a', { r: 0.35 }), seam: mat('#1a1020'), club: mat('#e8482c', { r: 0.4 }), eye: mat('#7af0a0', { e: '#2ad070', ei: 0.8 }) }),
    fill: ['p0', 'p1', 'p2', 'p3', 'seam'],
    seg: (i, _n, w, h, m) => {
      const P = [m.p0, m.p1, m.p2, m.p3];
      return grp(box(w * 0.9, h * 0.96, h * 0.75, P[i % 4]), at(box(w * 0.88, h * 0.2, h * 0.6, P[(i + 1) % 4]), 0, h * 0.46, 0), at(box(w * 0.1, h * 0.9, h * 0.62, m.seam), w * 0.46, 0));
    },
    capL: (h, m) => grp(at(sph(h * 0.85, m.club), -h * 0.75, 0), at(collar(h * 0.52, h * 0.12, m.p2), -h * 0.05, 0)),
    capR: (h, m) => grp(...[0.5, -0.1].map((y, k) => grp(at(spike(h * 0.08, h * 1.3, m.seam, 1, 0.6 + k * 0.4), h * 0.5, y * h), at(sph(h * 0.24, m.eye), h * 1.05, y * h + h * (0.5 + k * 0.35))))),
    pin: (h, m) => box(h * 0.3, h * 1.4, h * 0.9, m.seam),
  },
  motherMoray: {
    segLen: 14, dead: '#0a0e06', chip: '#f4ffc0', tick: 'squish1', crack: 'snap2', shatter: 'gloop1',
    mats: () => ({ skin: mat('#8a9a2a'), skin2: mat('#6a7a1e'), spot: mat('#2a3010'), belly: mat('#d0c868'), kelp: mat('#3a6a20'), eye: mat('#f4e848', { e: '#c8b020', ei: 0.7 }), tooth: mat('#f8f0e0', { r: 0.4 }) }),
    fill: ['skin', 'skin2', 'spot', 'belly'],
    seg: (i, _n, w, h, m) => {
      const g = grp(rod(h * 0.48, w * 1.03, i % 2 ? m.skin : m.skin2), at(box(w * 1.0, h * 0.2, h * 0.5, m.belly), 0, -h * 0.36, h * 0.12));
      for (let k = 0; k < 2; k++) g.add(at(sph(h * 0.1, m.spot, 0), (hs(i, k) - 0.5) * w * 0.8, (hs(i, k + 5) - 0.3) * h * 0.6, h * 0.42));
      return g;
    },
    capL: (h, m) => grp(at(spike(h * 0.62, h * 2.0, m.skin, -1, 0.08), -h * 0.95, h * 0.08), at(spike(h * 0.42, h * 1.5, m.skin2, -1, -0.12), -h * 0.75, -h * 0.28), at(sph(h * 0.15, m.eye), -h * 0.75, h * 0.24, h * 0.42), ...[0, 1, 2].map((k) => at(spike(h * 0.06, h * 0.22, m.tooth, 0, -1), -h * (1.1 + k * 0.28), -h * 0.06, h * 0.2))),
    capR: (h, m) => at(spike(h * 0.5, h * 1.6, m.skin2, 1, 0), h * 0.75, 0, 0, 0, [1, 1, 0.3]),
    pin: (h, m) => collar(h * 0.55, h * 0.15, m.kelp),
  },
  espadon: {
    segLen: 16, dead: '#0c0e12', chip: '#ffffff', tick: 'sw_clang1', crack: 'sw_parry1', shatter: 'k_glass3',
    mats: () => ({ steel: mat('#c8d0dc', { m: 0.7, r: 0.28 }), fuller: mat('#6a7280', { m: 0.6, r: 0.3 }), gold: mat('#e0b040', { m: 0.7, r: 0.3 }), grip: mat('#5a2a1a') }),
    fill: ['steel', 'fuller'],
    seg: (_i, _n, w, h, m) => grp(box(w * 1.01, h * 0.66, h * 0.22, m.steel), at(box(w * 1.01, h * 0.12, h * 0.06, m.fuller), 0, 0, h * 0.12)),
    capL: (h, m) => grp(at(box(h * 0.38, h * 2.3, h * 0.5, m.gold), -h * 0.2, 0), at(rod(h * 0.2, h * 1.4, m.grip), -h * 1.1, 0), at(sph(h * 0.34, m.gold), -h * 1.95, 0)),
    capR: (h, m) => at(spike(h * 0.33, h * 2.6, m.steel, 1, 0, 4), h * 1.3, 0, 0, 0, [1, 1, 0.5]),
    pin: (h, m) => box(h * 0.26, h * 1.0, h * 0.42, m.gold),
  },
  captainGaff: {
    segLen: 15, dead: '#0e0a08', chip: '#fff0c8', tick: 'wood_knock1', crack: 'snap2', shatter: 'creak3',
    mats: () => ({ wood: mat('#8a5a32'), wood2: mat('#6a4024'), brass: mat('#d0a040', { m: 0.65, r: 0.35 }), iron: mat('#3e3e48', { m: 0.55, r: 0.4 }), rope: mat('#c8a060') }),
    fill: ['wood', 'wood2', 'brass'],
    seg: (i, _n, w, h, m) => { const g = grp(rod(h * 0.38, w * 1.02, i % 2 ? m.wood : m.wood2)); if (i % 3 === 1) g.add(rod(h * 0.45, w * 0.2, m.brass)); return g; },
    capL: (h, m) => grp(at(box(h * 0.28, h * 1.9, h * 0.28, m.iron), -h * 0.6, h * 0.1), at(ring(h * 0.28, h * 0.08, m.iron), -h * 0.6, h * 1.15), at(ring(h * 0.75, h * 0.14, m.iron, Math.PI), -h * 0.6, -h * 0.2, 0, Math.PI), at(spike(h * 0.22, h * 0.5, m.iron, -0.6, 1), -h * 1.33, -h * 0.05), at(spike(h * 0.22, h * 0.5, m.iron, 0.6, 1), h * 0.13, -h * 0.05)),
    capR: (h, m) => grp(at(ring(h * 0.6, h * 0.12, m.iron, Math.PI * 1.2), h * 0.75, h * 0.25, 0, -Math.PI * 0.6), at(spike(h * 0.14, h * 0.45, m.iron, -1, 0.3), h * 0.38, h * 0.62)),
    pin: (h, m) => collar(h * 0.5, h * 0.14, m.rope),
  },
  inkQueen: {
    segLen: 14, dead: '#1a1e26', chip: '#e8d0ff', tick: 'k_glass1', crack: 'k_glass4', shatter: 'k_glass2',
    mats: () => ({ ink: mat('#4a1870', { e: '#3a0a6a', ei: 0.35, r: 0.2 }), ink2: mat('#2e0c48', { e: '#2a0850', ei: 0.3, r: 0.2 }), bub: mat('#9a6ad0', { e: '#6a3ab0', ei: 0.5 }), glass: mat('#cfe8ff', { op: 0.28, r: 0.1 }), cork: mat('#c89060'), wax: mat('#b02030', { r: 0.4 }), brass: mat('#d0a040', { m: 0.65, r: 0.35 }) }),
    fill: ['ink', 'ink2', 'bub'],
    seg: (i, _n, w, h, m) => { const g = grp(rod(h * 0.36, w * 1.02, i % 2 ? m.ink : m.ink2), rod(h * 0.5, w * 1.02, m.glass, 10)); if (hs(i, 3) > 0.55) g.add(at(sph(h * 0.09, m.bub, 0), (hs(i) - 0.5) * w * 0.6, h * 0.18, h * 0.3)); return g; },
    capL: (h, m) => grp(at(rod(h * 0.42, h * 0.9, m.cork), -h * 0.45, 0), at(rod(h * 0.52, h * 0.2, m.brass), -h * 0.02, 0), at(sph(h * 0.5, m.wax), -h * 1.05, 0, 0, 0, [0.55, 1, 1])),
    capR: (h, m) => at(sph(h * 0.5, m.glass), h * 0.05, 0, 0, 0, [0.8, 1, 1]),
    pin: (h, m) => rod(h * 0.58, h * 0.24, m.brass),
  },
  brassTitan: {
    segLen: 15, dead: '#0c0c10', chip: '#fff6d0', tick: 'clank1', crack: 'ice2', shatter: 'ice_big',
    mats: () => ({ brass: mat('#c8963a', { m: 0.6, r: 0.35 }), brass2: mat('#a87828', { m: 0.6, r: 0.38 }), rivet: mat('#f0d070', { m: 0.7, r: 0.3 }), frost: mat('#e8f8ff', { r: 0.3 }), iron: mat('#4a4a52', { m: 0.5, r: 0.4 }), face: mat('#e0ecd8', { r: 0.5 }), red: mat('#b02a1a') }),
    fill: ['brass', 'brass2', 'rivet', 'frost'],
    seg: (i, _n, w, h, m) => {
      const g = grp(rod(h * 0.4, w * 1.02, i % 2 ? m.brass : m.brass2), at(collar(h * 0.44, h * 0.1, m.rivet), w * 0.46, 0), at(sph(h * 0.07, m.rivet, 0), w * 0.46, 0, h * 0.5));
      if (hs(i, 9) > 0.5) g.add(at(sph(h * 0.14, m.frost, 0), (hs(i, 2) - 0.5) * w * 0.5, h * 0.38, h * 0.1));
      return g;
    },
    capL: (h, m) => { const d = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.92, h * 0.92, h * 0.35, 14), m.brass); d.rotation.x = Math.PI / 2; const f = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.7, h * 0.7, h * 0.1, 14), m.face); f.rotation.x = Math.PI / 2; return grp(at(d, -h * 0.85, 0), at(f, -h * 0.85, 0, h * 0.2), at(box(h * 0.08, h * 0.6, h * 0.05, m.red), -h * 0.75, h * 0.12, h * 0.28, -0.7)); },
    capR: (h, m) => grp(at(ring(h * 0.75, h * 0.13, m.red), h * 0.95, 0), at(box(h * 1.4, h * 0.12, h * 0.12, m.iron), h * 0.95, 0), at(box(h * 0.12, h * 1.4, h * 0.12, m.iron), h * 0.95, 0), at(rod(h * 0.15, h * 0.4, m.iron), h * 0.2, 0)),
    pin: (h, m) => rod(h * 0.56, h * 0.3, m.iron, 10),
  },
  leviathan: {
    segLen: 14, dead: '#06060a', chip: '#d0fff8', tick: 'bub', crack: 'snap1', shatter: 'gloop2',
    mats: () => ({ flesh: mat('#3e2c46'), flesh2: mat('#2c1e34'), glow: mat('#6af0ff', { e: '#4ad8ff', ei: 1.1 }), tooth: mat('#f0e8d8', { r: 0.4 }), lure: mat('#d8ff8a', { e: '#a8ff6a', ei: 1.4 }), jaw: mat('#1c1420') }),
    fill: ['flesh', 'flesh2', 'glow'],
    seg: (i, _n, w, h, m) => { const y = Math.sin(i * 0.9) * h * 0.12; return grp(at(rod(h * 0.34, w * 1.04, i % 2 ? m.flesh : m.flesh2), 0, y), at(sph(h * 0.11, m.glow, 0), 0, y + h * 0.05, h * 0.33)); },
    capL: (h, m) => grp(at(box(h * 1.2, h * 1.4, h * 0.8, m.jaw), -h * 0.65, 0), ...[0, 1, 2, 3].map((k) => at(spike(h * 0.09, h * 0.45, m.tooth, 0, -1), -h * (0.2 + k * 0.32), h * 0.55, h * 0.42)), ...[0, 1, 2].map((k) => at(spike(h * 0.09, h * 0.4, m.tooth, 0, 1), -h * (0.36 + k * 0.32), -h * 0.55, h * 0.42))),
    capR: (h, m) => grp(at(sph(h * 0.62, m.lure), h * 0.85, h * 0.15), at(spike(h * 0.18, h * 0.4, m.lure, 1, -0.5), h * 1.5, -h * 0.25)),
    pin: (h, m) => collar(h * 0.46, h * 0.13, m.jaw),
  },
  longChoir: {
    segLen: 13, dead: '#0a0a14', chip: '#ffffff', tick: 'k_glass1', crack: 'k_glass4', shatter: 'shimmer2',
    mats: () => ({ bellA: mat('#e070d0', { e: '#c040b0', ei: 0.75, r: 0.3 }), bellB: mat('#60d8f0', { e: '#30a8d0', ei: 0.75, r: 0.3 }), link: mat('#a8a8d0', { e: '#5a5aa0', ei: 0.35 }), float: mat('#f0c0f8', { e: '#b070c0', ei: 0.5, r: 0.3 }) }),
    fill: ['bellA', 'bellB', 'link'],
    seg: (i, _n, w, h, m) => grp(at(sph(h * 0.44, i % 2 ? m.bellA : m.bellB), 0, h * 0.06, 0, 0, [1, 0.92, 0.9]), rod(h * 0.08, w * 1.02, m.link, 5), at(spike(h * 0.06, h * 0.55, m.link, 0, -1, 4), 0, -h * 0.55, 0)),
    capL: (h, m) => at(sph(h * 0.6, m.float), -h * 0.8, h * 0.1, 0, 0, [1.6, 1, 1]),
    capR: (h, m) => at(spike(h * 0.14, h * 2.2, m.link, 1, -0.15, 4), h * 1.1, -h * 0.15),
    pin: (h, m) => collar(h * 0.56, h * 0.1, m.link),
  },
  whaleShark: {
    segLen: 15, dead: '#06090c', chip: '#e8f8ff', tick: 'uw_thud1', crack: 'rope_snap1', shatter: 'whale1',
    mats: () => ({ hide: mat('#3c5464', { r: 0.8 }), hide2: mat('#33485a', { r: 0.8 }), spot: mat('#eaf2f2', { r: 0.6 }), belly: mat('#c8d8d8', { r: 0.7 }), gill: mat('#1a242c'), rust: mat('#8a4a2a', { m: 0.45, r: 0.5 }), rope: mat('#c8a060') }),
    fill: ['hide', 'hide2', 'spot', 'belly', 'gill'],
    seg: (i, _n, w, h, m) => {
      const g = grp(box(w * 1.01, h, h * 0.72, i % 2 ? m.hide : m.hide2), at(box(w * 1.01, h * 0.22, h * 0.62, m.belly), 0, -h * 0.42, h * 0.08));
      for (let k = 0; k < 3; k++) g.add(at(sph(h * 0.1, m.spot, 0), (hs(i, k) - 0.5) * w * 0.8, (hs(i, k + 7) - 0.35) * h * 0.6, h * 0.36, 0, [1, 1, 0.4]));
      if (i < 3) g.add(at(box(h * 0.06, h * 0.55, h * 0.05, m.gill), 0, h * 0.05, h * 0.37));
      return g;
    },
    capL: (h, m) => grp(at(ring(h * 0.55, h * 0.12, m.rust, Math.PI * 1.25), -h * 0.75, -h * 0.1, 0, Math.PI * 0.85), at(spike(h * 0.15, h * 0.45, m.rust, 0.4, 1), -h * 1.2, h * 0.32), at(box(h * 0.06, h * 1.4, h * 0.06, m.rope), -h * 0.25, h * 0.9)),
    capR: (h, m) => grp(at(spike(h * 0.4, h * 1.6, m.hide2, 0.6, 1), h * 0.6, h * 0.6, 0, 0, [1, 1, 0.3]), at(spike(h * 0.34, h * 1.2, m.hide2, 0.6, -1), h * 0.5, -h * 0.5, 0, 0, [1, 1, 0.3])),
    pin: (h, m) => grp(box(h * 0.3, h * 1.25, h * 0.85, m.rope)),
  },
  beachcomber: {
    segLen: 16, dead: '#0c0a08', chip: '#fff4d8', tick: 'wood_knock1', crack: 'creak1', shatter: 'creak3',
    mats: () => ({ drift: mat('#b8a68a', { r: 0.9 }), drift2: mat('#a08c70', { r: 0.9 }), grain: mat('#6a5a44'), net: mat('#3a2e22'), cork: mat('#e08a3a'), metal: mat('#a8b0b8', { m: 0.7, r: 0.3 }), coil: mat('#2a2a30', { m: 0.3 }), rope: mat('#c8a060') }),
    fill: ['drift', 'drift2', 'grain', 'net'],
    seg: (i, _n, w, h, m) => {
      const g = grp(box(w * 1.01, h * 0.86, h * 0.45, i % 2 ? m.drift : m.drift2), at(box(w * 0.8, h * 0.07, h * 0.03, m.grain), (hs(i) - 0.5) * w * 0.2, (hs(i, 4) - 0.5) * h * 0.45, h * 0.23));
      for (const s of [1, -1]) { const n = rod(h * 0.035, w * 1.35, m.net, 4); n.rotation.z = s * 0.62; g.add(at(n, 0, 0, h * 0.27)); }
      return g;
    },
    capL: (h, m) => grp(at(sph(h * 0.58, m.cork), -h * 0.7, 0, 0, 0, [1.2, 1, 1]), at(box(h * 0.4, h * 0.1, h * 0.1, m.rope), -h * 0.15, 0)),
    capR: (h, m) => grp(at(box(h * 1.8, h * 0.1, h * 0.1, m.metal), h * 0.9, h * 0.35, 0, 0.35), at(ring(h * 0.42, h * 0.1, m.coil), h * 1.85, h * 0.68, 0), at(box(h * 0.3, h * 0.5, h * 0.18, m.coil), h * 0.25, h * 0.1)),
    pin: (h, m) => grp(box(h * 0.32, h * 1.15, h * 0.65, m.rope)),
  },
  emperorBloat: {
    segLen: 13, dead: '#0e0c06', chip: '#fffbe0', tick: 'inflate1', crack: 'deflate1', shatter: 'pop1',
    mats: () => ({ skin: mat('#e2c25e', { r: 0.55 }), skin2: mat('#c8a848', { r: 0.55 }), spine: mat('#7a5a20'), belly: mat('#f8f0d0'), crown: mat('#f0c030', { m: 0.7, r: 0.3 }), eye: mat('#1c1c20', { r: 0.2 }) }),
    fill: ['skin', 'skin2', 'spine'],
    seg: (i, _n, w, h, m) => grp(at(sph(h * 0.52, i % 2 ? m.skin : m.skin2), 0, 0, 0, 0, [w / (h * 1.04) * 1.05, 1, 0.85]), at(spike(h * 0.08, h * 0.38, m.spine, 0, 1, 4), 0, h * 0.62), at(spike(h * 0.08, h * 0.32, m.spine, 0, -1, 4), 0, -h * 0.6)),
    capL: (h, m) => grp(at(sph(h * 0.78, m.skin), -h * 0.7, 0), at(sph(h * 0.14, m.eye), -h * 0.95, h * 0.2, h * 0.62), at(collar(h * 0.38, h * 0.1, m.crown), -h * 0.7, h * 0.78, 0), ...[-0.3, 0, 0.3].map((x) => at(spike(h * 0.1, h * 0.4, m.crown, 0, 1, 4), -h * (0.7 - x), h * 1.0))),
    capR: (h, m) => at(spike(h * 0.45, h * 1.2, m.skin2, 1, 0), h * 0.6, 0, 0, 0, [1, 1, 0.3]),
    pin: (h, m) => collar(h * 0.6, h * 0.12, m.crown),
  },
};
/** bosses with no motif of their own get the king crab's (a new boss shows up as chitin until it gets one) */
export const BAR_MOTIFS = Object.keys(MOTIFS);

// ------------------------------------------------------------------ the fill shader
interface BarU {
  uFill: { value: number }; uChip: { value: number }; uFlash: { value: number }; uStag: { value: number };
  uDeadCol: { value: THREE.Color }; uChipCol: { value: THREE.Color }; uBarInv: { value: THREE.Matrix4 }; uBarL: { value: number };
}
function fillPatch(m: THREE.MeshStandardMaterial, U: BarU) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uBarInv; uniform float uBarL; varying float vBarU;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvBarU = ((uBarInv * modelMatrix * vec4(transformed, 1.0)).x + uBarL) / (2.0 * uBarL);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFill; uniform float uChip; uniform float uFlash; uniform float uStag; uniform vec3 uDeadCol; uniform vec3 uChipCol; varying float vBarU;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
      {
        vec3 bc = gl_FragColor.rgb;
        float bl = dot(bc, vec3(0.299, 0.587, 0.114));
        if (vBarU > uFill) {
          // the CHIP (what the last blows took): pale; past it, ink-dark with a ghost of the shading
          if (vBarU <= uChip) bc = mix(bc, uChipCol, 0.66);
          else bc = uDeadCol * (0.7 + 2.2 * bl);
        } else {
          // the living edge: a bright rim at the fill line
          bc += smoothstep(0.014, 0.0, uFill - vBarU) * 0.3;
        }
        bc = mix(bc, vec3(1.0, 0.97, 0.88), uFlash * 0.7);
        bc = mix(bc, vec3(1.0, 0.82, 0.36), uStag);
        gl_FragColor.rgb = bc;
      }`);
  };
  m.customProgramCacheKey = chainKey(m, prev, '|bossBarFill');
  m.needsUpdate = true;
}

// ------------------------------------------------------------------ the bar
type Debris = { o: THREE.Object3D; vx: number; vy: number; vz: number; spin: THREE.Vector3; t: number; life: number };
export class BossBar3D {
  root = new THREE.Group();
  private body = new THREE.Group();
  private segs: THREE.Object3D[] = [];
  private capL: THREE.Object3D; private capR: THREE.Object3D;
  private pins: { o: THREE.Object3D; at: number; broken: boolean }[] = [];
  private debris: Debris[] = [];
  private U: BarU;
  private def: MotifDef;
  readonly id: string; readonly L: number; readonly H: number;
  private n: number;
  t = 0;
  /** 0..1 the build-in; the death's cracks 0..1; seconds since the shatter (-1: not yet); everything gone */
  buildK = 0; crackK = 0; shatterT = -1; done = false;
  /** shown fill and the chip trail (0..1) */
  fill = 1; chip = 1;
  private chipHold = 0; private flash = 0; private shake = 0; private stag = 0; private dyingT = -1;
  private ticked = -1;
  private seen = false;
  /** what happened this frame (bar-local x in design units from the centre), for the HUD's 2D puffs */
  events: { kind: 'land' | 'notch' | 'shatter' | 'built' | 'stagger'; x: number }[] = [];
  /** the notches broken so far (bar-local x) */
  scars: number[] = [];
  private lastStag = false;

  constructor(id: string, L: number, H = 11) {
    this.id = id; this.L = L; this.H = H;
    this.def = MOTIFS[id] ?? MOTIFS.kingCrab;
    const D = this.def, m = D.mats();
    this.U = {
      uFill: { value: 1 }, uChip: { value: 1 }, uFlash: { value: 0 }, uStag: { value: 0 },
      uDeadCol: { value: new THREE.Color(D.dead) }, uChipCol: { value: new THREE.Color(D.chip) }, uBarInv: { value: new THREE.Matrix4() }, uBarL: { value: L / 2 },
    };
    for (const k of D.fill) if (m[k]) fillPatch(m[k], this.U);
    this.n = Math.max(6, Math.round(L / D.segLen));
    const w = L / this.n;
    for (let i = 0; i < this.n; i++) {
      const s = D.seg(i, this.n, w, H, m);
      s.position.x = -L / 2 + w * (i + 0.5);
      s.userData.x = s.position.x;
      s.visible = false;
      this.segs.push(s); this.body.add(s);
    }
    this.capL = D.capL(H, m); this.capL.position.x = -L / 2; this.capL.userData.x = -L / 2;
    this.capR = D.capR(H, m); this.capR.position.x = L / 2; this.capR.userData.x = L / 2;
    this.capL.visible = this.capR.visible = false;
    this.body.add(this.capL, this.capR);
    // seen a touch from above and the left: the motif reads as an object, the top faces catch the key light
    this.body.rotation.set(0.32, -0.16, 0, 'YXZ'); // (yaw last: the bar's long axis stays level on screen)
    this.root.add(this.body);
  }

  /** the notch pins (built once the phase thresholds are known) */
  private ensurePins(phaseAt: number[]) {
    if (this.pins.length || !phaseAt.length) return;
    const m = this.def.mats();
    for (const f of phaseAt) {
      const o = this.def.pin(this.H, m);
      o.position.set(-this.L / 2 + f * this.L, 0, this.H * 0.05);
      o.userData.x = o.position.x;
      o.visible = this.buildK >= 1;
      this.body.add(o);
      this.pins.push({ o, at: f, broken: false });
    }
  }
  notchX(i: number) { const p = this.pins[i]; return p ? -this.L / 2 + p.at * this.L : 0; }

  private toDebris(o: THREE.Object3D, kick: number) {
    const life = 0.9 + Math.random() * 0.6;
    this.debris.push({ o, vx: (Math.random() - 0.5) * 90 * kick, vy: (40 + Math.random() * 70) * kick, vz: 20 + Math.random() * 30, spin: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 16), t: 0, life });
  }

  update(dt: number, v: BossBarView | null) {
    this.t += dt;
    this.events.length = 0;
    const L = this.L;
    if (v) this.seen = true;
    // ---- the build-in: the left end slams in, the segments drop into place left to right, the right end lands
    if (this.buildK < 1) {
      this.buildK = Math.min(1, this.t / 1.25);
      const sp = 0.85 / this.n;
      this.segs.forEach((s, i) => {
        const k = Math.max(0, Math.min(1, (this.t - 0.18 - i * sp) / 0.22));
        s.visible = k > 0;
        const e = k <= 0 ? 0 : 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2;
        s.scale.setScalar(Math.max(0.01, e));
        s.position.y = (1 - k) * 16;
        if (k >= 1 && i > this.ticked) { this.ticked = i; if (i % 3 === 0) audio.play(this.def.tick, { vol: 0.12, rate: 0.9 + i * 0.03, dry: true }); }
      });
      const kl = Math.min(1, this.t / 0.18), kr = Math.max(0, Math.min(1, (this.t - 1.0) / 0.2));
      this.capL.visible = kl > 0; this.capL.scale.setScalar(Math.max(0.01, 1 + (1 - kl) * 0.8)); this.capL.position.y = (1 - kl) * 10;
      this.capR.visible = kr > 0; this.capR.scale.setScalar(Math.max(0.01, 1 + (1 - kr) * 0.8)); this.capR.position.y = (1 - kr) * 10;
      if (this.buildK >= 1) {
        for (const p of this.pins) p.o.visible = true;
        for (const s of this.segs) { s.scale.setScalar(1); s.position.y = 0; }
        this.events.push({ kind: 'built', x: 0 });
        audio.play('thud_heavy1', { vol: 0.3, rate: 1.2, dry: true });
      }
    }
    if (v) {
      this.ensurePins(v.phaseAt);
      const f = v.max > 0 ? Math.max(0, Math.min(1, v.hp / v.max)) : 0;
      // a blow: the fill drops at once, the chip keeps what it took for a moment, a flash and a shake
      if (f < this.fill - 0.0005) {
        const hit = this.fill - f;
        this.chip = Math.max(this.chip, this.fill); this.chipHold = 0.55;
        this.flash = Math.min(1, this.flash + hit * 14); this.shake = Math.min(1, this.shake + hit * 18);
        this.fill = f;
      } else this.fill += (f - this.fill) * (1 - Math.exp(-dt * 6));
      // the notches: a pin breaks off as its phase begins
      this.pins.forEach((p, i) => {
        if (p.broken || v.phase < i + 2) return;
        p.broken = true;
        this.scars.push(p.o.position.x);
        this.toDebris(p.o, 1.2);
        this.shake = 1; this.flash = Math.max(this.flash, 0.6);
        this.events.push({ kind: 'notch', x: p.o.position.x });
        audio.play(this.def.crack, { vol: 0.5, dry: true }); audio.play('crunch1', { vol: 0.3, rate: 1.2, dry: true });
      });
      // the stagger
      if (v.stagger && !this.lastStag) { this.events.push({ kind: 'stagger', x: 0 }); audio.play('k_glass', { vol: 0.35, rate: 0.8, dry: true }); }
      this.lastStag = v.stagger;
      this.stag = v.stagger ? 0.3 + 0.22 * Math.sin(this.t * 16) : Math.max(0, this.stag - dt * 3);
      if (v.hp <= 0 || v.state === 'dying' || v.state === 'dead') this.dyingT = Math.max(this.dyingT, 0);
    } else if (this.seen && this.dyingT < 0) this.dyingT = 0;
    if (this.chipHold > 0) this.chipHold -= dt; else this.chip = Math.max(this.fill, this.chip - dt * 0.35);
    this.flash = Math.max(0, this.flash - dt * 6);
    this.shake = Math.max(0, this.shake - dt * 4);
    // ---- the death: cracks run, it shakes harder, then it shatters
    if (this.dyingT >= 0) {
      this.dyingT += dt;
      this.crackK = Math.min(1, this.dyingT / 0.85);
      this.shake = Math.max(this.shake, this.crackK * 0.7);
      if (this.shatterT < 0 && this.dyingT >= 0.9) {
        this.shatterT = 0;
        for (const s of this.segs) this.toDebris(s, 1);
        this.toDebris(this.capL, 0.8); this.toDebris(this.capR, 0.8);
        for (const p of this.pins) if (!p.broken) { p.broken = true; this.toDebris(p.o, 1); }
        this.events.push({ kind: 'shatter', x: 0 });
        audio.play(this.def.shatter, { vol: 0.55, dry: true }); audio.play('rock_crumble2', { vol: 0.35, dry: true });
      }
      if (this.shatterT >= 0) { this.shatterT += dt; if (this.shatterT > 1.6) this.done = true; }
    }
    // the debris falls, tumbles and shrinks away
    for (const d of this.debris) {
      d.t += dt; d.vy -= 320 * dt;
      d.o.position.x += d.vx * dt; d.o.position.y += d.vy * dt; d.o.position.z += d.vz * dt;
      d.o.rotation.x += d.spin.x * dt; d.o.rotation.y += d.spin.y * dt; d.o.rotation.z += d.spin.z * dt;
      d.o.scale.setScalar(Math.max(0.01, 1 - Math.max(0, d.t - d.life * 0.5) / (d.life * 0.5)));
      if (d.t > d.life) d.o.visible = false;
    }
    // the body: a shake on blows, a little breathing sway
    this.body.position.set(Math.sin(this.t * 71) * this.shake * 2.2, Math.sin(this.t * 53) * this.shake * 1.1, 0);
    this.body.rotation.z = Math.sin(this.t * 0.9) * 0.008 + Math.sin(this.t * 60) * this.shake * 0.02;
    // the shader's view of it all (fill left -> right; the bar's own frame for the x)
    const U = this.U;
    U.uFill.value = this.dyingT >= 0 ? 0 : this.fill;
    U.uChip.value = this.dyingT >= 0 ? Math.max(0, this.chip * (1 - this.crackK)) : this.chip;
    U.uFlash.value = Math.max(this.flash, this.dyingT >= 0 && this.shatterT < 0 ? this.crackK * 0.35 : 0);
    U.uStag.value = this.stag;
    U.uBarL.value = L / 2;
    this.body.updateWorldMatrix(true, false);
    U.uBarInv.value.copy(this.body.matrixWorld).invert();
  }

  dispose() { this.root.removeFromParent(); }
}
