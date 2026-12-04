// Builds the static, layered environment of an area:
//   far   (z -40..-80)  silhouette spires and ridges fading into the water colour;
//   back  (z -16..-42)  rising seabed, outcrops, dense flora;
//   mid   (z -3..-16)   rocks, landmarks, the bulk of the flora;
//   play  (z -1..1)     the deformable sand strip, rocks with collision, rooted plants that ride the sand;
//   fg    (z 1.3..2.7)  framing plants and pebbles between the camera and the plane;
//   front (z = 3)       the cross-section wall: the sand layer over the strata.
// Static meshes are merged per 30 m chunk and per material (rock / ground / flora / props), so the whole area
// is a few dozen draw calls and frustum culling works per chunk.
import * as THREE from 'three';
import type { AreaDef, FloraRule } from './defs';
import type { Shape } from './shape';
import { SEAM_Z } from './shape';
import { Soup, mat4 } from '../world/lp';
import { Atlas } from '../world/atlas';
import { FloraKit, SPECIES, simRegions } from '../world/flora';
import { PlantSim, type SimRegions } from '../world/plantsim';
import { makeMeadowChunked, MC, type MeadowItem } from '../world/meadow';
import { boulder, spire, arch, crustPainter, pillows } from '../world/rockgen';
import { rockTile, groundTile, strataTile, sectionTile } from '../world/texlib';
import { floraMaterial, rockMaterial, groundMaterial, sectionMaterial, propMaterial, spriteMaterial } from '../world/mats';
import { SpriteKit, SPRITES } from '../world/sprites';
import type { SandField } from '../world/sand';
import type { AreaTerrain } from '../world/areaTerrain';
import { FRONT_Z } from '../gfx/water/surface';
import { Rng } from '../core/rng';
import { smooth, fbm, hash2 } from '../core/math';
import { hex } from '../gfx/px';
import { PropKit } from './props';

export const CHUNK = 30;
export const ZONES: Record<string, [number, number]> = { fg: [1.3, 2.7], play: [-0.95, 0.9], mid: [-2.6, -16], back: [-16, -42] };
const ZONE_K: Record<string, number> = { fg: 0.35, play: 0.55, mid: 1.6, back: 1.1 };

/** near soups cast shadows; far ones (z < -7) do not */
interface Chunk { rock: Soup; flora: Soup; prop: Soup; glow: Soup; rockFar: Soup; floraFar: Soup; sprite: Soup; spriteFar: Soup }

const rgb = (c: string, k = 1): [number, number, number] => { const h = hex(c); return [h[0] / 255 * k, h[1] / 255 * k, h[2] / 255 * k]; };

/** the beach's wet-sand darkening by height over the still sea (1 = dry) */
const wetK = (y: number) => (y > 0.9 ? 1 : y > -0.2 ? 0.7 + 0.3 * smoothW((y + 0.2) / 1.1) : 0.8);
const smoothW = (t: number) => t * t * (3 - 2 * t);

export class Scenery {
  group = new THREE.Group();
  floraAtlas: Atlas;
  spriteAtlas: Atlas;
  sprites: SpriteKit;
  simR: SimRegions;
  /** physically simulated seaweed near the gameplay plane */
  sim!: PlantSim;
  propAtlas: Atlas;
  flora: FloraKit;
  props: PropKit;
  mats: { rock: THREE.MeshStandardMaterial; ground: THREE.MeshStandardMaterial; sandStrip: THREE.MeshStandardMaterial; section: THREE.MeshStandardMaterial; strata: THREE.MeshStandardMaterial; flora: THREE.MeshStandardMaterial; prop: THREE.MeshStandardMaterial; propSway: THREE.MeshStandardMaterial; glass: THREE.MeshStandardMaterial; cloth: THREE.MeshStandardMaterial; sprite: THREE.MeshStandardMaterial };
  private chunks = new Map<number, Chunk>();
  rng: Rng;
  /** extra builders (landmarks) can add their own meshes / per-frame updates */
  updaters: ((dt: number, camX: number, t: number) => void)[] = [];
  disposables: { dispose(): void }[] = [];
  /** x spans that rocks and big flora keep clear of (wreck, buoy, spawn) */
  reserved: { x: number; r: number; z0: number; z1: number }[] = [];
  /** rock tops other things can sit on (onRock flora) */
  rockTops: { x: number; y: number; z: number; r: number }[] = [];
  /** bioluminescent sources near the play plane (the area hangs pooled point lights on the nearest) */
  glowPts: { x: number; y: number; z: number; col: string }[] = [];
  /** moving light sources (lantern-fish lures...): refreshed every frame by their owners, k = brightness */
  glowDyn: { x: number; y: number; z: number; col: string; k: number }[] = [];
  /** hydrothermal vents (abyss): chimney mouth position and height */
  vents: { x: number; y: number; z: number; h: number }[] = [];

  constructor(public a: AreaDef, public shape: Shape, public sand: SandField, public terrain: AreaTerrain, public seed: number) {
    this.rng = new Rng(seed ^ 0x5eed);
    this.floraAtlas = new Atlas(256, 256);
    this.propAtlas = new Atlas(512, 512);
    this.props = new PropKit(this.propAtlas, a);
    this.flora = new FloraKit(this.floraAtlas, a);
    this.spriteAtlas = new Atlas(1024, 1024, false);
    this.sprites = new SpriteKit(this.spriteAtlas, a, seed);
    this.simR = simRegions(this.floraAtlas, a);
    const rt = rockTile(a), gt = groundTile(a);
    this.mats = {
      rock: rockMaterial(rt),
      ground: groundMaterial(gt, rt),
      sandStrip: groundMaterial(gt, rt, { dynamic: true }),
      section: sectionMaterial(sectionTile(a), 0.5, true),
      strata: sectionMaterial(strataTile(a), 0.5),
      // atlases are painted while the area is built; finish() uploads them
      flora: floraMaterial(new THREE.Texture()),
      sprite: spriteMaterial(new THREE.Texture()),
      prop: propMaterial(new THREE.Texture()),
      propSway: propMaterial(new THREE.Texture(), { sway: true, side: THREE.DoubleSide }),
      glass: propMaterial(new THREE.Texture(), { rough: 0.15, metal: 0.1 }),
      cloth: propMaterial(new THREE.Texture(), { sway: true, side: THREE.DoubleSide, alphaTest: 0.5 }),
    };
    this.group.name = 'area-scenery';
    this.sim = new PlantSim(this.mats.flora, this.simR);
    this.group.add(this.sim.mesh);
    this.reserved.push({ x: shape.wreckX, r: 10, z0: -9, z1: 0.2 }, { x: shape.buoyX, r: 3, z0: -3, z1: 3 }, { x: shape.spawnX, r: 4, z0: -1.5, z1: 3 });
    // hero set pieces keep their ground clear (src/area/heroes.ts)
    if (a.id === 'kelp') this.reserved.push({ x: shape.hallX, r: 5.2, z0: -16, z1: -1.3 });
    if (a.id === 'graveyard') this.reserved.push({ x: shape.galleonX + 1, r: 14, z0: -15, z1: -3.2 });
  }

  chunk(x: number): Chunk {
    const i = Math.floor(x / CHUNK);
    let c = this.chunks.get(i);
    if (!c) { c = { rock: new Soup(), flora: new Soup(), prop: new Soup(), glow: new Soup(), rockFar: new Soup(), floraFar: new Soup(), sprite: new Soup(), spriteFar: new Soup() }; this.chunks.set(i, c); }
    return c;
  }

  /** seabed height anywhere (rest state), consistent with the meshes */
  heightAt(x: number, z: number): number {
    if (z >= -0.6) return this.sand.restAt(x);
    if (z > SEAM_Z) { const k = smooth(SEAM_Z, -0.6, z); return this.shape.back(x, SEAM_Z) * (1 - k) + this.sand.restAt(x) * k; }
    return this.shape.back(x, z);
  }

  isReserved(x: number, z: number, pad = 0) {
    for (const r of this.reserved) if (Math.abs(x - r.x) < r.r + pad && z > r.z0 - pad && z < r.z1 + pad) return true;
    return false;
  }

  build() {
    this.buildSandStrip();
    this.buildSection();
    this.buildGround();
    this.buildRocks();
    this.buildFar();
    for (const rule of this.a.flora) this.placeFlora(rule);
    this.buildMeadow();
  }

  // ------------------------------------------------------------------ crossed-quad pixel meadows (MOLEFORGE technique)
  private buildMeadow() {
    const M = MC;
    const mix: Record<string, [number, number][]> = {
      reef: [[M.eelShort, 3], [M.eelMid, 3], [M.eelTall, 1.5], [M.turtle, 3], [M.spike, 1.2], [M.greenAlgae, 1.5], [M.caulerpa, 1], [M.halimeda, 1], [M.anemone, 0.6], [M.duster, 0.6], [M.sponge, 0.6], [M.shells, 1], [M.coralNub, 1], [M.starLitter, 0.4], [M.pebbles, 0.6], [M.lettuce, 0.6], [M.redAlgae, 0.8]],
      kelp: [[M.kelpling, 2], [M.brownAlgae, 3], [M.redAlgae, 3], [M.lettuce, 2], [M.greenAlgae, 2], [M.anemone, 0.8], [M.starLitter, 0.8], [M.pebbles, 1.5], [M.shells, 0.8], [M.eelMid, 1]],
      graveyard: [[M.deadGrass, 3], [M.hydroid, 2], [M.lace, 1], [M.duster, 1], [M.seapen, 1.5], [M.pebbles, 1], [M.shells, 0.6], [M.whips, 0.6], [M.brownAlgae, 0.8]],
      arctic: [[M.brownAlgae, 2], [M.hydroid, 1.5], [M.pebbles, 3], [M.starLitter, 1], [M.lace, 1], [M.deadGrass, 1], [M.anemone, 0.6]],
      abyss: [[M.glow, 3], [M.worms, 2], [M.lace, 1], [M.pebbles, 1], [M.seapen, 0.6], [M.duster, 0.6]],
    };
    if (this.a.beach) {
      // dune grass, shells and pebbles, a little stranded sea lettuce
      mix.reef = [[M.eelShort, 4], [M.eelMid, 3], [M.eelTall, 1.2], [M.shells, 2.2], [M.pebbles, 1.4], [M.starLitter, 0.5], [M.lettuce, 0.5]];
    }
    const dens = (this.a.beach ? 0.45 : { reef: 1, kelp: 0.8, graveyard: 0.35, arctic: 0.55, abyss: 0.6 }[this.a.id]) ?? 0.7;
    const pale = this.a.id === 'graveyard' ? 0.78 : 1;
    const table = mix[this.a.id] ?? mix.reef;
    const r = this.rng.fork(9191);
    const items: MeadowItem[] = [];
    const sh = this.shape;
    const bands: [number, number, number, number, number][] = [
      // z0, z1, clumps per metre of x, size min, size max
      [1.4, 2.8, 1.2, 1.1, 1.8], [-0.9, 1.2, 4.5, 0.55, 1.1], [-4, -0.9, 5, 0.6, 1.2], [-12, -4, 4, 0.8, 1.5], [-26, -12, 1.6, 1.2, 2.0],
    ];
    for (const [z0, z1, perM, s0, s1] of bands) {
      const n = Math.round((sh.X1 - sh.X0 + 50) * perM * dens);
      // patches: meadows grow in drifts, not evenly
      for (let i = 0; i < n; i++) {
        const x = r.range(sh.X0 - 25, sh.X1 + 25), z = r.range(z0, z1);
        if (this.isReserved(x, z, -1)) continue;
        if (Math.sin(x * 0.19 + z * 0.3) + Math.sin(x * 0.07 - z * 0.11) * 1.2 < -0.9 && r.chance(0.8)) continue;
        const cell = r.weighted(table, (e) => e[1])[0];
        const fg = z > 1.4;
        const t = (fg ? 0.42 : 1) * pale * r.range(0.82, 1.12);
        items.push({ x, y: this.heightAt(x, z) - 0.03, z, rot: r.range(0, Math.PI), size: r.range(s0, s1), cell, tint: t });
      }
    }
    const g = makeMeadowChunked(items);
    for (const m of g.children) this.disposables.push((m as THREE.Mesh).geometry);
    this.group.add(g);
  }

  // ------------------------------------------------------------------ the gameplay sand strip
  private buildSandStrip() {
    const S = this.sand, rows = [FRONT_Z, 2.1, 1.2, 0.3, -0.6, -1.6, -2.7, SEAM_Z];
    const step = 0.8, cols = Math.floor((S.x1 - S.x0) / step) + 1;
    const pos: number[] = [], col: number[] = [], w: number[] = [], idx: number[] = [];
    const s = this.seed % 997;
    for (let r = 0; r < rows.length; r++) for (let c = 0; c < cols; c++) {
      const x = S.x0 + c * step, z = rows[r];
      let y = this.heightAt(x, z);
      // faceted irregularity (never on the front edge, which must meet the cross-section wall)
      if (r > 0) y += (hash2(c, r, s) - 0.5) * 0.16;
      pos.push(x, y, z);
      let k = 0.88 + fbm(x * 0.15, z * 0.3, 2, s) * 0.24;
      // the beach: a band of darker wet sand along the waterline (and the sea floor under it)
      if (this.a.beach) k *= wetK(y);
      col.push(k, k, k);
      w.push(1);
    }
    for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      if ((r + c) & 1) idx.push(a, b, d, b, e, d); else idx.push(a, e, d, a, b, e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aSandW', new THREE.Float32BufferAttribute(w, 1));
    g.setIndex(idx);
    g.computeBoundingSphere();
    // the sand moves on the GPU: give it generous bounds
    g.boundingSphere!.radius += 6;
    const m = new THREE.Mesh(g, this.mats.sandStrip);
    m.receiveShadow = true;
    m.name = 'sand-strip';
    this.group.add(m);
    this.disposables.push(g);
  }

  // ------------------------------------------------------------------ the cross-section wall at the front of the slab
  private buildSection() {
    const S = this.sand, step = 0.5, cols = Math.floor((S.x1 - S.x0) / step) + 1;
    const sp: number[] = [], sw: number[] = [], sc: number[] = [], si: number[] = [];
    const tp: number[] = [], tc: number[] = [], ti: number[] = [];
    const depth = 16;
    for (let c = 0; c < cols; c++) {
      const x = S.x0 + c * step, top = S.restAt(x), bed = S.bedAt(x);
      sp.push(x, top, FRONT_Z, x, bed - 0.05, FRONT_Z); sw.push(1, 0); sc.push(1, 1, 1, 0.8, 0.8, 0.8);
      tp.push(x, bed, FRONT_Z, x, bed - depth, FRONT_Z); tc.push(1, 1, 1, 0.55, 0.55, 0.6);
      if (c < cols - 1) { const a = c * 2; si.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); ti.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const mk = (p: number[], cl: number[], ix: number[], mat: THREE.Material, wts?: number[]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      // tilt the cut's normals up so it catches the sun like a lit diorama section instead of a black slab
      g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(p.length).fill(0).map((_, i) => (i % 3 === 0 ? 0 : i % 3 === 1 ? 0.55 : 0.835)), 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
      if (wts) g.setAttribute('aSandW', new THREE.Float32BufferAttribute(wts, 1));
      g.setIndex(ix);
      g.computeBoundingSphere();
      g.boundingSphere!.radius += 4;
      const m = new THREE.Mesh(g, mat);
      m.receiveShadow = true;
      this.group.add(m);
      this.disposables.push(g);
    };
    mk(sp, sc, si, this.mats.section, sw);
    mk(tp, tc, ti, this.mats.strata);
  }

  // ------------------------------------------------------------------ the 3D seabed behind the strip
  private buildGround() {
    const sh = this.shape;
    const rows = [SEAM_Z, -4.8, -6, -7.5, -9.5, -12, -15, -19, -24, -30, -37, -45, -54, -64, -76, -90];
    const x0 = sh.X0 - 70, x1 = sh.X1 + 70, step = 1.6;
    const s = this.seed % 991;
    for (let cx = x0; cx < x1; cx += CHUNK) {
      const cols = Math.ceil(CHUNK / step) + 1;
      const pos: number[] = [], col: number[] = [], idx: number[] = [];
      for (let r = 0; r < rows.length; r++) for (let c = 0; c < cols; c++) {
        const z = rows[r];
        // farther rows: coarser jitter so the dunes break into PS1 facets
        const x = cx + c * step + (r > 0 && c > 0 && c < cols - 1 ? (hash2(Math.round(cx + c * step), r, s) - 0.5) * step * 0.5 : 0);
        let y = sh.back(x, z);
        if (r > 0) y += (hash2(Math.round(x * 4), r, s + 1) - 0.5) * (0.12 + Math.min(1, -z / 40) * 0.6);
        pos.push(x, y, z);
        let k = 0.85 + fbm(x * 0.06, z * 0.08, 2, s) * 0.3;
        if (this.a.beach) k *= wetK(y);
        col.push(k, k, k);
      }
      for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
        if ((r + c) & 1) idx.push(a, b, d, b, e, d); else idx.push(a, e, d, a, b, e);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, this.mats.ground);
      m.receiveShadow = true;
      this.group.add(m);
      this.disposables.push(g);
    }
  }

  // ------------------------------------------------------------------ rocks
  /** append a sculpted rock: unit shape scaled to (sx, sy, sz) at a base point, tinted + crusted */
  addRock(shapeSoup: Soup, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry: number, o: { topK?: number; tilt?: number; tint?: number } = {}) {
    const ch = this.chunk(x);
    const soup = z < -7 ? ch.rockFar : ch.rock;
    const from = soup.count;
    const tilt = o.tilt ?? 0;
    soup.append(shapeSoup, mat4(x, y, z, sx, sy, sz, ry, (this.rng.next() - 0.5) * tilt, (this.rng.next() - 0.5) * tilt));
    const t = o.tint ?? this.rng.range(0.85, 1.12);
    crustPainter([t, t * this.rng.range(0.97, 1.03), t * this.rng.range(0.96, 1.04)], rgb(this.a.pal.rockTop, 1.25), o.topK ?? 0.7, from, soup);
    if (sy > 0.5) this.rockTops.push({ x, y: y + sy * 0.92, z, r: Math.min(sx, sz) * 0.6 });
  }

  private rockShapes = new Map<string, Soup[]>();
  shapes(kind: 'boulder' | 'slab' | 'spire' | 'arch' | 'pillow' | 'bigboulder', n = 6): Soup[] {
    let l = this.rockShapes.get(kind);
    if (!l) {
      l = [];
      const layered = this.a.rock === 'mudstone' || this.a.rock === 'limestone';
      for (let k = 0; k < n; k++) {
        const sd = this.seed * 13 + k * 101 + kind.length * 7;
        switch (kind) {
          case 'boulder': l.push(boulder(sd, { level: 1, rough: 0.4, cuts: 4, layers: layered ? 3 : 0 })); break;
          case 'bigboulder': l.push(boulder(sd, { level: 1, rough: 0.5, cuts: 7, cutLo: 0.5, layers: layered ? 4 : 0, recess: 0.12 })); break;
          case 'slab': l.push(boulder(sd, { level: 1, rough: 0.25, cuts: 3, box: 0.6, flat: 0.25, layers: layered ? 2 : 0 })); break;
          case 'spire': l.push(spire(sd, { sides: 7, rings: 8, waist: this.a.rock === 'limestone' ? 0.12 : 0.08, lean: (k % 3 - 1) * 0.25 })); break;
          case 'arch': l.push(arch(sd)); break;
          case 'pillow': l.push(pillows(sd)); break;
        }
      }
      this.rockShapes.set(kind, l);
    }
    return l;
  }

  private buildRocks() {
    const a = this.a, sh = this.shape, r = this.rng;
    // gameplay-plane rock clusters (with collision)
    for (let x = sh.X0 + 6; x < sh.X1 - 6; x += r.range(7, 13)) {
      if (this.isReserved(x, 0, 2)) continue;
      if (r.chance(a.id === 'graveyard' ? 0.45 : 0.25)) continue;
      const fl = this.sand.bedAt(x);
      const big = r.chance(0.35);
      const R = big ? r.range(1.3, 2.2) : r.range(0.6, 1.2);
      const kind = a.rock === 'pillow' ? 'pillow' : big ? 'bigboulder' : 'boulder';
      const shp = r.pick(this.shapes(kind));
      const H = R * r.range(0.9, 1.4);
      this.addRock(shp, x, fl - R * 0.25, r.range(-0.3, 0.2), R, H, R * r.range(1.0, 1.6), r.range(0, 6), { tilt: 0.3 });
      // collision: a couple of circles hugging the visible mass on the plane
      this.terrain.addRock({ x, y: fl - R * 0.25 + H * 0.45, r: Math.min(R, H) * 0.62 });
      if (big) this.terrain.addRock({ x: x + R * 0.45, y: fl + H * 0.2, r: R * 0.45 }), this.terrain.addRock({ x: x - R * 0.45, y: fl + H * 0.2, r: R * 0.45 });
      // scree around it
      for (let k = 0; k < r.int(2, 4); k++) {
        const xx = x + r.sign() * R * r.range(0.8, 1.6), zz = r.range(-1.6, 1.4);
        const s = r.range(0.15, 0.4);
        this.addRock(r.pick(this.shapes('boulder')), xx, this.heightAt(xx, zz) - s * 0.3, zz, s, s * r.range(0.6, 1), s, r.range(0, 6), { tilt: 0.8 });
      }
      // stacks / spires in the rockier areas
      if ((a.id === 'kelp' || a.id === 'arctic' || a.id === 'reef') && r.chance(0.25)) {
        const sx = x + r.sign() * R * 1.4, SH = r.range(3, 6), SR = r.range(0.8, 1.3);
        if (!this.isReserved(sx, 0, 1)) {
          const sb = this.sand.bedAt(sx);
          this.addRock(r.pick(this.shapes('spire')), sx, sb - 0.3, r.range(-0.6, -0.2), SR, SH, SR * 1.2, r.range(0, 6), { topK: 0.9 });
          for (let y = 0.6; y < SH - 0.3; y += 0.9) this.terrain.addRock({ x: sx, y: sb + y, r: SR * (1 - (y / SH) * 0.5) * 0.85 });
        }
      }
    }
    // mid + back rocks and outcrops (no collision)
    const nMid = Math.round((sh.X1 - sh.X0 + 60) / 5.5);
    for (let i = 0; i < nMid; i++) {
      const x = r.range(sh.X0 - 30, sh.X1 + 30), z = -r.range(2.8, 36) * (r.chance(0.5) ? 1 : 0.5) - 2.6;
      if (this.isReserved(x, z, 1)) continue;
      const far = -z / 36;
      const big = r.chance(0.18 + far * 0.3);
      const R = big ? r.range(2.2, 4.2) * (1 + far * 0.6) : r.range(0.7, 1.7);
      const kind = a.rock === 'pillow' && r.chance(0.6) ? 'pillow' : big ? 'bigboulder' : r.chance(0.3) ? 'slab' : 'boulder';
      const y = this.heightAt(x, z);
      this.addRock(r.pick(this.shapes(kind)), x, y - R * 0.3, z, R * r.range(0.8, 1.3), R * r.range(0.5, 1.1), R * r.range(0.8, 1.3), r.range(0, 6), { tilt: 0.4 });
    }
    // spires / sea stacks in the mid-background (rocky areas only)
    const nSp = a.id === 'kelp' ? Math.round((sh.X1 - sh.X0) / 22) : 0;
    for (let i = 0; i < nSp; i++) {
      const x = r.range(sh.X0 - 10, sh.X1 + 10), z = -r.range(8, 30);
      if (this.isReserved(x, z, 2)) continue;
      const y = this.heightAt(x, z), H = Math.min(r.range(5, 11), -y - 3.5);
      if (H < 2) continue;
      const R = r.range(1.2, 2.6);
      this.addRock(r.pick(this.shapes('spire')), x, y - 0.5, z, R, H, R * r.range(0.9, 1.3), r.range(0, 6), { topK: 1 });
    }
    // the cliffs that close the area at both ends
    for (const side of [-1, 1]) {
      const ex = side < 0 ? sh.X0 : sh.X1;
      for (let k = 0; k < 9; k++) {
        const x = ex + side * r.range(1, 14), z = r.range(-14, 1.5);
        const y = this.heightAt(x, Math.min(z, -0.7));
        const R = r.range(3, 6);
        this.addRock(r.pick(this.shapes('bigboulder')), x, y - R * 0.4, z, R, R * r.range(1.2, 2.2), R, r.range(0, 6), { tilt: 0.3 });
      }
    }
  }

  // ------------------------------------------------------------------ far silhouettes
  /** a continuous jagged ridge band at depth z: a faceted wall from the seabed up to a stepped skyline */
  private ridge(z: number, rise: number, amp: number, step: number, seed: number) {
    const sh = this.shape, s = new Soup();
    const x0 = sh.X0 - 90, x1 = sh.X1 + 90;
    const top = (x: number) => {
      const n = fbm(x * 0.012, z * 0.01, 3, seed) * 1.6 - 0.3;
      const q = Math.round(n * 5) / 5;           // stepped crests, like mesas and reef walls
      return Math.min(-3.5, this.shape.back(x, z) + rise + q * amp);
    };
    for (let x = x0; x < x1; x += step) {
      const xa = x, xb = x + step;
      const ya = top(xa), yb = top(xb), ba = this.shape.back(xa, z) - 3, bb = this.shape.back(xb, z) - 3;
      const za = z + (hash2(Math.round(xa), seed, 1) - 0.5) * 2.5, zb = z + (hash2(Math.round(xb), seed, 1) - 0.5) * 2.5;
      const mid = (ya + yb) / 2 + (hash2(Math.round(xa), seed, 2) - 0.5) * amp * 0.25;
      s.tri([xa, ba, za], [xb, bb, zb], [xb, yb, zb], [0, 0], [1, 0], [1, 1]);
      s.tri([xa, ba, za], [xb, yb, zb], [xa, ya, za], [0, 0], [1, 1], [0, 1]);
      // a sloping cap back into the haze
      s.tri([xa, ya, za], [xb, yb, zb], [(xa + xb) / 2, mid + 1.5, z - 7], [0, 0], [1, 0], [0.5, 1], 1.1, 1.1, 1.2);
    }
    const ch = this.chunk(0);
    ch.rockFar.append(s, new THREE.Matrix4());
  }

  private buildFar() {
    const sh = this.shape, r = this.rng;
    // the beach (src/beach): open sky and the far shore, no undersea ridges
    if (this.a.beach) return;
    const seed = this.seed % 997;
    // two bold bands behind the playfield: a mid ridge and a taller far one (the water fog lightens them)
    this.ridge(-34, this.a.id === 'abyss' ? 3 : 6, 5, 4.5, seed + 1);
    this.ridge(-60, this.a.id === 'abyss' ? 8 : 12, 8, 7, seed + 2);
    for (let x = sh.X0 - 80; x < sh.X1 + 80; x += r.range(16, 30)) {
      const z = -r.range(42, 78);
      const y = sh.back(x, z);
      const tall = r.chance(this.a.id === 'arctic' ? 0 : this.a.id === 'graveyard' ? 0.2 : 0.45);
      const H = tall ? r.range(8, 22) : r.range(4, 9);
      const top = Math.min(y + H, -3.5);
      if (top - y < 2) continue;
      const R = tall ? r.range(3, 7) : r.range(5, 12);
      this.addRock(r.pick(this.shapes(tall ? 'spire' : 'bigboulder')), x, y - 1, z, R, top - y + 1, R * r.range(0.8, 1.4), r.range(0, 6), { topK: 0.6 });
    }
  }

  // ------------------------------------------------------------------ flora
  /** one pixel-art sprite plant at (x, y, z); sc scales around its natural size; tall plants reach `reach` metres */
  placeSprite(id: string, x: number, y: number, z: number, sc = 1, r = this.rng, reach = 0, tint?: [number, number, number]) {
    const vs = this.sprites.get(id);
    const v = r.pick(vs);
    const tall = SPRITES[id].tall;
    let k = sc * r.range(0.88, 1.12);
    if (tall && reach > 0) k = reach / v.h;
    const W = v.w * k, H = v.h * k;
    const flip = r.chance(0.5);
    const uv = flip ? { u0: v.uv.u1, u1: v.uv.u0, v0: v.uv.v0, v1: v.uv.v1 } : v.uv;
    const card = this.sprites.cardSoup(tall ? 12 : H > 1.2 ? 4 : 2);
    const t = r.range(0.9, 1.08);
    const ch = this.chunk(x);
    (z < -7 ? ch.spriteFar : ch.sprite).append(card, mat4(x, y, z, W, H, 1, r.range(-0.3, 0.3)), { sway: true, flexAbs: v.flex * Math.max(1, H), uv, tint: tint ?? [t, t, t], glow: v.glow });
  }

  placeFlora(rule: FloraRule) {
    const S = SPECIES[rule.sp];
    if (!S) return;
    const variants = this.flora.get(rule.sp);
    const farVariants = this.flora.get(rule.sp, 2, 1);
    const r = this.rng.fork(rule.sp.length * 977 + rule.per10 * 31);
    const W = this.shape.X1 - this.shape.X0 + 40;
    for (const zone of rule.zones) {
      const [z0, z1] = ZONES[zone];
      // tiny things vanish in the haze: skip them in the back rows
      if (zone === 'back' && S.size[1] < 0.95 && !S.tall) continue;
      const total = Math.round(rule.per10 * (W / 10) * ZONE_K[zone]);
      const cl = Math.max(1, rule.cluster ?? 1);
      for (let c = 0; c < Math.ceil(total / cl); c++) {
        let cx = r.range(this.shape.X0 - 20, this.shape.X1 + 20), cz = r.range(Math.min(z0, z1), Math.max(z0, z1));
        let onRock: { x: number; y: number; z: number; r: number } | null = null;
        if (rule.onRock && this.rockTops.length && r.chance(0.6)) {
          const cand = this.rockTops.filter((t) => t.z <= Math.max(z0, z1) + 0.5 && t.z >= Math.min(z0, z1) - 0.5);
          if (cand.length) { onRock = r.pick(cand); cx = onRock.x; cz = onRock.z; }
        }
        for (let m = 0; m < cl; m++) {
          const x = cx + (r.next() + r.next() - 1) * (onRock ? onRock.r : 1.4);
          let z = cz + (r.next() + r.next() - 1) * (onRock ? onRock.r * 0.6 : 1.0);
          z = Math.max(Math.min(z0, z1), Math.min(Math.max(z0, z1), z));
          if (this.isReserved(x, z)) continue;
          // keep the gameplay band readable: nothing tall right on the plane
          if (zone === 'play' && S.tall && Math.abs(z) < 0.6) continue;
          let y = onRock ? onRock.y - 0.05 : this.heightAt(x, z) - 0.04;
          if (zone === 'fg' && !onRock) y = this.heightAt(x, z) - 0.04;
          if ((zone === 'play' || zone === 'fg') && !onRock && this.simulate(rule.sp, x, y, z, 1, zone === 'fg' && z > 1.6)) continue;
          const v = r.pick(z < -9 ? farVariants : variants);
          let sc = r.range(S.size[0], S.size[1]) * (rule.scale ? r.range(rule.scale[0], rule.scale[1]) : 1);
          if (zone === 'back') sc *= 1.25;
          let sy = sc;
          if (S.tall) {
            const col = -y;
            const reach = rule.sp === 'giantkelp' ? col - r.range(0.2, 1.6) : col * r.range(0.45, 0.75);
            if (reach < 2) continue;
            sy = reach / 10; sc = r.range(0.9, 1.25);
          }
          if (S.glow && z > -6 && r.chance(0.5)) this.glowPts.push({ x, y: y + 0.6, z: z + 0.6, col: rule.sp === 'tubeworms' ? '#ff6a50' : rule.sp === 'bacteriaMat' ? '#ffc060' : r.chance(0.5) ? '#5af0ff' : '#ff6ae8' });
          const tint = r.range(0.82, 1.12);
          const mtx = mat4(x, y, z, sc, sy, sc, r.range(0, Math.PI * 2), (r.next() - 0.5) * 0.15, (r.next() - 0.5) * 0.15);
          const ch = this.chunk(x);
          (z < -7 ? ch.floraFar : ch.flora).append(v, mtx, { sway: true, tint: [tint, tint * r.range(0.95, 1.05), tint * r.range(0.93, 1.05)] });
        }
      }
    }
  }

  private placeSpriteRule(rule: FloraRule) {
    const sp = SPRITES[rule.sp];
    const r = this.rng.fork(rule.sp.length * 977 + rule.per10 * 31 + 5);
    const W = this.shape.X1 - this.shape.X0 + 40;
    const natH = sp.h / sp.ppm;
    for (const zone of rule.zones) {
      const [z0, z1] = ZONES[zone];
      if (zone === 'back' && natH < 0.9 && !sp.tall) continue;
      const total = Math.round(rule.per10 * (W / 10) * ZONE_K[zone]);
      const cl = Math.max(1, rule.cluster ?? 1);
      for (let c = 0; c < Math.ceil(total / cl); c++) {
        let cx = r.range(this.shape.X0 - 20, this.shape.X1 + 20), cz = r.range(Math.min(z0, z1), Math.max(z0, z1));
        let onRock: { x: number; y: number; z: number; r: number } | null = null;
        if (rule.onRock && this.rockTops.length && r.chance(0.6)) {
          const cand = this.rockTops.filter((t) => t.z <= Math.max(z0, z1) + 0.5 && t.z >= Math.min(z0, z1) - 0.5);
          if (cand.length) { onRock = r.pick(cand); cx = onRock.x; cz = onRock.z; }
        }
        for (let m = 0; m < cl; m++) {
          const x = cx + (r.next() + r.next() - 1) * (onRock ? onRock.r : sp.tall ? 1.6 : 0.9);
          let z = cz + (r.next() + r.next() - 1) * (onRock ? onRock.r * 0.6 : 0.8);
          z = Math.max(Math.min(z0, z1), Math.min(Math.max(z0, z1), z));
          if (this.isReserved(x, z)) continue;
          if (zone === 'play' && sp.tall && Math.abs(z) < 0.6) continue;
          const y = (onRock ? onRock.y : this.heightAt(x, z)) - 0.06;
          let sc = rule.scale ? r.range(rule.scale[0], rule.scale[1]) : 1;
          if (zone === 'back') sc *= 1.3;
          if (zone === 'fg') sc *= 1.25;
          const reach = sp.tall ? (rule.sp === 'giantkelp' ? -y - r.range(0.2, 1.4) : -y * r.range(0.5, 0.75)) : 0;
          if (sp.tall && reach < 2.5) continue;
          // the foreground row reads as dark, cool silhouettes framing the play
          const fg: [number, number, number] | undefined = zone === 'fg' && z > 1.6 ? [0.34, 0.42, 0.52] : undefined;
          this.placeSprite(rule.sp, x, y, z, sc, r, reach, fg);
        }
      }
    }
  }

  /** hand a plant near the gameplay plane to the verlet simulation; false when the species is rigid */
  simulate(id: string, x: number, y: number, z: number, sc = 1, dark = false): boolean {
    if (z < -3) return false;
    const sim = this.sim, seed = (x * 1000 + z * 77) | 0, ground = () => this.sand.heightAt(x) + (z > -0.6 ? 0 : 0);
    sim.tintK = dark ? 0.42 : 1;
    let ok = true;
    switch (id) {
      case 'giantkelp': sim.addGiantKelp(x, y, z, Math.max(3, -y - this.rng.range(0.3, 1.4)), seed, ground); break;
      case 'bullkelp': sim.addBullKelp(x, y, z, Math.max(3, -y * this.rng.range(0.5, 0.75)), seed, ground); break;
      case 'seagrass': sim.addGrass(x, y, z, seed, ground, { h: [0.45 * sc, 0.95 * sc] }); break;
      case 'sealettuce': sim.addLettuce(x, y, z, seed, ground); break;
      case 'seawhip': sim.addWhips(x, y, z, seed, ground); break;
      case 'wrackStrap': sim.addGrass(x, y, z, seed, ground, { n: 5, h: [0.5, 0.9], w: 0.1, uv: this.simR.wrack, buoy: 0.6 }); break;
      default: ok = false;
    }
    sim.tintK = 1;
    return ok;
  }

  /** place any plant by id (3D flora; seaweed near the plane is simulated) */
  placePlant(id: string, x: number, y: number, z: number, sc = 1) {
    if (this.simulate(id, x, y, z, sc)) return;
    const v = this.flora.get(id), r = this.rng;
    const t = r.range(0.85, 1.1);
    const ch = this.chunk(x);
    (z < -7 ? ch.floraFar : ch.flora).append(r.pick(v), mat4(x, y, z, sc, sc, sc, r.range(0, Math.PI * 2)), { sway: true, tint: [t, t, t] });
  }

  // ------------------------------------------------------------------ finish: merge chunk soups into meshes
  finish() {
    this.mats.flora.map = this.floraAtlas.texture(); this.mats.flora.needsUpdate = true;
    this.mats.sprite.map = this.spriteAtlas.texture(); this.mats.sprite.needsUpdate = true;
    for (const m of [this.mats.prop, this.mats.propSway, this.mats.glass, this.mats.cloth]) { m.map = this.propAtlas.texture(); m.needsUpdate = true; }
    const addSprites = (s: Soup) => {
      if (!s.count) return;
      const g = s.geometry({ tilt: 0.55 });
      if (g.boundingSphere) g.boundingSphere.radius += 3;
      const m = new THREE.Mesh(g, this.mats.sprite);
      this.group.add(m);
      this.disposables.push(g);
    };
    for (const [, c] of this.chunks) {
      const add = (s: Soup, mat: THREE.Material, cast: boolean, recv: boolean) => {
        if (!s.count) return;
        const g = s.geometry();
        const m = new THREE.Mesh(g, mat);
        m.castShadow = cast; m.receiveShadow = recv;
        // swaying / sand-riding vertices move on the GPU: pad the culling bounds
        if (g.boundingSphere) g.boundingSphere.radius += 3;
        this.group.add(m);
        this.disposables.push(g);
      };
      add(c.rock, this.mats.rock, true, true);
      add(c.rockFar, this.mats.rock, false, true);
      add(c.flora, this.mats.flora, true, false);
      add(c.floraFar, this.mats.flora, false, false);
      addSprites(c.sprite); addSprites(c.spriteFar);
      add(c.prop, this.mats.prop, true, true);
    }
    this.chunks.clear();
  }

  update(dt: number, camX: number, t: number) { for (const u of this.updaters) u(dt, camX, t); }

  dispose() {
    for (const d of this.disposables) d.dispose();
    for (const m of Object.values(this.mats)) m.dispose();
    this.floraAtlas.texture().dispose();
    this.spriteAtlas.texture().dispose();
    this.propAtlas.texture().dispose();
    this.group.removeFromParent();
  }
}
