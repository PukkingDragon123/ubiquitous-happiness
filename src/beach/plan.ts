// v8f THE BEACH: the floor plan of a beach stage. Same LevelPlan as a dungeon floor (arenas, chests, signs, exit pits,
// the end-of-floor crossroads) so DungeonScreen runs it as-is, plus plan.beach: the shoreline PROFILE (land above the
// waterline you bounce over, channels and lagoons you swim) and the gimmicks on it.
//
//   shallows   low sandbars between warm channels: the tide washes over them; jelly pads, a clam or two, castles
//   shore      wide hot sand with lagoons and tide pools; palms (coconuts), burrows, beachcombers, bottles
//   dunes      high dunes, quicksand hollows, tide pools in the hollows; the BEACHCOMBER boss at the end
//
// World y = 0 is the sea's still level (depth0 = 0: real depth = -y). The tide (src/beach/tide.ts) lifts it in waves.
//
//   const plan = genBeachLevel({ n, area: 'beach:shore', seed, ... });   beachBed(plan, x)   the sand's height
import { Rng } from '../core/rng';
import { fbm, smooth } from '../core/math';
import { beachKey, type BeachKey } from '../dungeon/biomes';
import type { LevelPlan, LevelOpts, ForkLane, ChestPlan, PoiPlan, PoiKind } from '../dungeon/level';

export interface PoolPlan { x0: number; x1: number; level: number }
export interface BeachData {
  key: BeachKey;
  /** the shoreline profile: (x, y) keypoints, eased between */
  prof: [number, number][];
  /** tide pools: hollows above the sea holding their own water (swim in them, they wet you) */
  pools: PoolPlan[];
  /** bounce pads: a jellyfish (springy) or a kelp spring (a big launch) */
  pads: { x: number; kind: 'jelly' | 'kelp' }[];
  /** giant clams: step on one and it snaps shut, launching you on an arc toward dir */
  clams: { x: number; dir: -1 | 1; power: number }[];
  /** sand burrows: dive into one end, pop out the other */
  burrows: { a: number; b: number }[];
  /** hermit crab sand castles: smash for loot */
  castles: { id: number; x: number; done: boolean; big: boolean }[];
  /** messages in a bottle: a note and a treasure (dig: where its X marks the spot, a charged stomp digs it up) */
  bottles: { id: number; x: number; taken: boolean; dig: number; dug: boolean }[];
  /** quicksand hollows */
  quick: { x0: number; x1: number }[];
  /** palms (coconuts drop and roll when you pass) and driftwood logs */
  palms: { x: number; z: number; lean: number }[];
  logs: { x: number; z: number }[];
  /** gull roosts and beachcomber patrols (spawned as you pass) */
  gulls: number[];
  combers: number[];
  /** the waves: seconds between them, how high they wash up (m over the still sea) */
  wave: { period: number; h: number };
}

const LAND: Record<BeachKey, [number, number]> = { shallows: [0.9, 1.5], shore: [1.5, 2.6], dunes: [2.4, 4.2] };
export const ARENA_W_B = 24;

export function genBeachLevel(o: LevelOpts & { arenaH: number; exitDepth: number }): LevelPlan {
  const key = beachKey(o.area);
  const r = new Rng((o.seed ^ 0xbeac4) >>> 0);
  const top = 14;
  const plan: LevelPlan = {
    n: o.n, area: o.area, seed: o.seed, W: 0, base: -4, amp: 0.5, top, depth0: 0,
    arenas: [], pois: [], solids: [], dips: [], groups: [], steps: [], flats: [], lanes: [], explored: [], startX: 7, bossX0: 0,
    exit: { x0: 0, x1: 0, top: 0, bottom: 0 }, ropeX: null, far0: o.far0 ?? 0, chests: [], signs: [], vistas: [],
    forks: [], exits: [], currents: [], dead: [], route: o.route ?? 'safe',
  };
  const B: BeachData = {
    key, prof: [], pools: [], pads: [], clams: [], burrows: [], castles: [], bottles: [], quick: [], palms: [], logs: [], gulls: [], combers: [],
    wave: key === 'shallows' ? { period: 15, h: 1.9 } : key === 'shore' ? { period: 17, h: 2.6 } : { period: 19, h: 2.4 },
  };
  plan.beach = B;
  const P = B.prof;
  const pt = (x: number, y: number) => P.push([x, y]);
  const [lo, hi] = LAND[key];
  const land = () => r.range(lo, hi);
  const chest = (kind: ChestPlan['kind'], cx: number, cy: number, extra: Partial<ChestPlan> = {}) => { plan.chests.push({ id: plan.chests.length, kind, x: cx, y: cy, opened: false, ...extra }); };
  const poi = (kind: PoiKind, px: number, py: number, extra: Partial<PoiPlan> = {}) => { const p: PoiPlan = { id: plan.pois.length, kind, x: px, y: py, known: true, done: false, ...extra }; plan.pois.push(p); return p; };
  const arena = (kind: 'arena' | 'challenge' | 'boss', x0: number, x1: number, floor: number) => { plan.arenas.push({ id: plan.arenas.length, kind, x0, x1, floor, top: floor + o.arenaH, seed: (o.seed ^ Math.imul(plan.arenas.length + 1, 0x85ebca6b)) >>> 0, cleared: false }); };
  const current = (cx: number, cy: number, dx: number, dy: number, len = 6, extra = {}) => { const l = Math.hypot(dx, dy) || 1; plan.currents.push({ x: cx, y: cy, dx: dx / l, dy: dy / l, len, ...extra }); };
  let x = 0, level = -4.5;
  // ---- the start: you surface in the sea (a channel up from the reef), the first sandbar ahead
  pt(-20, -6); pt(0, -5.5); pt(14, -4.5);
  poi('start', 7, -2, { done: true });
  plan.flats.push([0, 14]);
  current(10, -2.5, 1, 0.3, 6);
  x = 14;
  /** a rise up out of the water onto land at height h over L metres */
  const rise = (h: number, L: number) => { pt(x + L * 0.5, (level + h) / 2 + 0.2); x += L; pt(x, h); level = h; };
  const flat = (L: number) => { x += L; pt(x, level + r.range(-0.15, 0.15)); };
  // gimmicks on a stretch of land [a, b]
  const dress = (a: number, b: number, busy = false) => {
    const L = b - a;
    if (L < 6) return;
    const roll = r.next();
    const mid = (a + b) / 2;
    {
      if (key !== 'shallows' && r.chance(0.55)) B.palms.push({ x: a + r.range(1, L - 1), z: r.range(-3.2, -1.6), lean: r.sign() * r.range(0.12, 0.3) });
      if (r.chance(0.35)) B.logs.push({ x: a + r.range(1, L - 1), z: r.range(-1.6, 1.2) });
    }
    if (busy) return;
    void roll;
    // a shuffled bag of gimmicks so every floor gets a bit of everything (long stretches get two)
    const n = L > 15 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const a1 = a + (L / n) * k, b1 = a1 + L / n, m1 = (a1 + b1) / 2, L1 = b1 - a1;
      let g = take();
      if (g === 'burrow' && L1 < 10) g = take();
      switch (g) {
        case 'castle': B.castles.push({ id: B.castles.length, x: m1 + r.range(-1.5, 1.5), done: false, big: r.chance(0.35) }); break;
        case 'pad': B.pads.push({ x: m1 + r.range(-1.5, 1.5), kind: r.chance(0.6) ? 'jelly' : 'kelp' }); break;
        case 'clam': B.clams.push({ x: a1 + 1.8, dir: 1, power: r.range(0.9, 1.15) }); break;
        case 'gull': B.gulls.push(m1); break;
        case 'comber': B.combers.push(m1); break;
        case 'burrow': if (L1 >= 10) B.burrows.push({ a: a1 + 2, b: b1 - 2 }); break;
        case 'quick': B.quick.push({ x0: m1 - Math.min(2.8, L1 / 2 - 1), x1: m1 + Math.min(2.8, L1 / 2 - 1) }); break;
        default: chest('small', m1 + r.range(-1.5, 1.5), level);
      }
    }
  };
  const BAG: Record<BeachKey, string[]> = {
    shallows: ['castle', 'pad', 'clam', 'castle', 'pad', 'chest'],
    shore: ['castle', 'pad', 'clam', 'gull', 'burrow', 'comber', 'chest', 'pad'],
    dunes: ['quick', 'castle', 'clam', 'gull', 'burrow', 'comber', 'pad', 'quick', 'chest'],
  };
  let bag: string[] = [];
  const take = () => { if (!bag.length) bag = r.shuffle([...BAG[key]]); return bag.pop()!; };
  const seg = {
    /** a sandbar / a stretch of beach to bounce over */
    bar: () => {
      const h = land();
      const x0 = x;
      rise(h, r.range(5, 8));
      const L = r.range(12, 22);
      const a = x;
      // a dune ridge in the middle of the higher stretches (a hop up, a hop down)
      if (key === 'dunes' && L > 16 && r.chance(0.6)) { const rr = r.range(1.2, 2.2); flat(L * 0.35); pt(x + L * 0.15, level + rr); flat(L * 0.3); pt(x + L * 0.2, level); x += L * 0.2; }
      else flat(L);
      dress(a, x);
      void x0;
    },
    /** down into the sea: a channel (shallows), a lagoon (shore) or, up on the dunes, a tide pool */
    water: () => {
      if (key === 'dunes' || (key === 'shore' && r.chance(0.45))) {
        // a tide pool: a hollow above the sea holding its own water
        const L = r.range(7, 11), depth = r.range(1.4, 2.0);
        const x0 = x + 1;
        pt(x0 + 1.2, level - depth * 0.8); pt(x0 + L * 0.5, level - depth); pt(x0 + L - 1.2, level - depth * 0.8); pt(x0 + L, level);
        B.pools.push({ x0: x0 + 0.2, x1: x0 + L - 0.2, level: level - 0.3 });
        if (r.chance(0.5)) B.pads.push({ x: x0 + L + 2.5, kind: 'kelp' });
        x = x0 + L + 1; pt(x, level);
        return;
      }
      const deep = key === 'shallows' ? r.range(-3.5, -5.5) : r.range(-2.4, -3.6);
      const L = r.range(10, 15);
      const x0 = x;
      pt(x + 2.5, deep * 0.6); pt(x + L * 0.5, deep); pt(x + L - 2.5, deep * 0.6);
      x += L; level = deep;
      current(x0 + L * 0.5, deep + 1.4, 1, 0.5, 5);
      // swim schools in the channels; a bounce pad on the far bank helps you up
      if (r.chance(0.5)) plan.groups.push({ id: plan.groups.length, x: x0 + L * 0.5, n: r.int(1, 2), seed: (o.seed ^ Math.imul(plan.groups.length + 11, 0x27d4eb2f)) >>> 0, spawned: false, cleared: false });
      if (r.chance(0.35)) chest('small', x0 + L * 0.5, deep);
    },
    arena: (kind: 'arena' | 'challenge' = 'arena') => {
      const h = land();
      rise(h, r.range(5, 7));
      const x0 = x + 1, x1 = x0 + ARENA_W_B;
      arena(kind, x0, x1, h - 0.3);
      if (kind === 'arena') chest('big', (x0 + x1) / 2 + r.range(-2, 2), h, { arena: plan.arenas.length - 1 });
      else { chest('big', (x0 + x1) / 2, h, { arena: plan.arenas.length - 1 }); poi('challenge', (x0 + x1) / 2, h + 1); }
      x = x1 + 2; pt(x, h);
      plan.flats.push([x0 - 2, x1 + 2]);
      B.palms.push({ x: x0 + 3, z: -3.4, lean: -0.2 }, { x: x1 - 3, z: -3.6, lean: 0.25 });
    },
    shop: () => {
      rise(land(), 6);
      poi('shop', x + 9, level + 1); plan.flats.push([x + 1, x + 17]);
      x += 18; pt(x, level);
      B.palms.push({ x: x - 16, z: -4.2, lean: 0.2 });
    },
    treasure: () => {
      // a rock stack: the chest sits up top (a charged bounce or a launch gets you there)
      rise(land(), 6);
      const ly = level + r.range(3.6, 4.6), lx0 = x + 3, lx1 = x + 10;
      const style = r.chance(0.6) ? 'chest' : 'pedestal';
      const p = poi('treasure', (lx0 + lx1) / 2, ly + 1.3, { style });
      plan.solids.push({ id: plan.solids.length, kind: 'ledge', x0: lx0, x1: lx1, y0: ly - 1.2, y1: ly, poi: p.id });
      if (style === 'chest') chest('locked', (lx0 + lx1) / 2, ly, { poi: p.id });
      plan.lanes.push({ kind: 'upper', x0: lx0, x1: lx1 });
      B.pads.push({ x: lx0 - 2.4, kind: 'jelly' });
      plan.flats.push([x + 1, x + 13]);
      x += 14; pt(x, level);
    },
    bottle: () => {
      // a message in a bottle washed up on a bar; its X is further along
      rise(land(), 6);
      const bx = x + 2.5;
      x += r.range(14, 18); pt(x, level);
      B.bottles.push({ id: B.bottles.length, x: bx, taken: false, dig: x - r.range(2, 5), dug: false });
      dress(bx + 3, x - 6, true);
    },
  };
  type Seg = 'bar' | 'water' | 'arena' | 'shop' | 'treasure' | 'bottle';
  const nArenas = key === 'shallows' ? 2 : 3;
  const order: Seg[] = [];
  const extras: Seg[] = r.shuffle<Seg>(['shop', 'treasure', 'bottle', ...(key !== 'shallows' ? ['bottle' as Seg] : [])]);
  for (let k = 0; k < nArenas; k++) {
    order.push('bar', 'water', 'bar');
    if (extras.length) order.push(extras.pop()!);
    order.push('water', 'arena');
  }
  while (extras.length) order.push('water', extras.pop()!);
  order.push('water', 'bar');
  let arenasLeft = order.filter((s) => s === 'arena').length;
  for (const s of order) {
    if (s === 'arena') { arenasLeft--; seg.arena(arenasLeft === 0 && key !== 'dunes' ? 'challenge' : 'arena'); }
    else seg[s]();
  }
  // gull roosts and beachcomber patrols along the stretches with nothing else going on
  for (let k = 0; k < (key === 'shallows' ? 1 : 3); k++) B.gulls.push(r.range(40, x - 20));
  // ---- the end: the boss (dunes), then the crossroads pits (sea caves down through the sand)
  const h = land();
  rise(Math.max(h, key === 'dunes' ? 2.6 : h), 6);
  const L = level;
  plan.bossX0 = x;
  if (key === 'dunes') {
    const x0 = x + 3, x1 = x0 + 34;
    arena('boss', x0, x1, L - 0.3);
    chest('big', (x0 + x1) / 2 + 4, L, { arena: plan.arenas.length - 1 });
    poi('boss', (x0 + x1) / 2, L + 5);
    B.palms.push({ x: x0 + 2, z: -4, lean: -0.25 }, { x: x1 - 2, z: -4.4, lean: 0.2 });
    if (o.rope) plan.ropeX = x0 + 7;
    x = x1 + 1;
  } else x += 4;
  plan.flats.push([plan.bossX0 - 2, x + 2]);
  const br = o.branches ?? [];
  const fid = plan.forks.length, cx0 = x + 1, GAP = 14;
  const lanes: ForkLane[] = [];
  const n = Math.max(1, br.length);
  if (br.length > 1) plan.signs.push({ x: cx0 + 0.6, y: L, kind: 'fork', fork: fid });
  for (let k = 0; k < n; k++) {
    const b = br[k];
    const ex0 = cx0 + (br.length > 1 ? 11 : 4) + k * GAP, ex1 = ex0 + 5.2, bottom = L - o.exitDepth;
    plan.dips.push({ x0: ex0 - 0.6, x1: ex1 + 0.6, depth: L - bottom, ramp: 0.9 });
    plan.exits.push({ x0: ex0, x1: ex1, top: L, bottom });
    plan.solids.push({ id: plan.solids.length, kind: 'grate', x0: ex0 - 0.8, x1: ex1 + 0.8, y0: L - 0.7, y1: L + 0.25 });
    if (b) {
      plan.signs.push({ x: ex0 - 3.1, y: L, kind: 'lane', fork: fid, lane: k });
      lanes.push({ ...b, side: 'pit', exit: k, x0: ex0, x1: ex1, y0: bottom, y1: L - 1.6, seals: [] });
    }
    current((ex0 + ex1) / 2, L + 2.6, 0, -1, 5, { exit: k });
  }
  const last = plan.exits[plan.exits.length - 1];
  const W = last.x1 + 9;
  if (lanes.length) plan.forks.push({ id: fid, kind: 'end', x: cx0 + 0.6, y: L, view: { x0: plan.exits[0].x0 - 6.5, x1: last.x1 + 2.5, y0: L - 5.5, y1: L + 8.5 }, lanes, chosen: -1 });
  plan.signs.push({ x: W - 3.2, y: L, kind: 'dead' });
  plan.dead.push({ x0: last.x1 + 2.2, x1: W, y0: L - 1, y1: top + 5, dir: 1, say: 'DEAD END: DOWN A SEA CAVE, BACK THAT WAY' });
  pt(W, L); pt(W + 30, L + 6);
  plan.flats.push([cx0 - 2, W]);
  plan.exit = plan.exits[0];
  plan.W = W;
  plan.signs.push({ x: 20.5, y: P.find((q) => q[0] > 20)?.[1] ?? 1, kind: 'mile' });
  plan.explored = new Array(Math.ceil(plan.W / 4) + 1).fill(0);
  return plan;
}

/** the sand's height on a beach floor (the profile eased between its keypoints, a little relief, pools and pits cut in) */
export function beachBed(plan: LevelPlan, x: number): number {
  const P = plan.beach!.prof;
  let y = P[0][1];
  if (x >= P[P.length - 1][0]) y = P[P.length - 1][1];
  else if (x > P[0][0]) {
    // binary search the segment
    let a = 0, b = P.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (P[m][0] <= x) a = m; else b = m; }
    const [x0, y0] = P[a], [x1, y1] = P[b];
    const t = (x - x0) / Math.max(0.01, x1 - x0);
    y = y0 + (y1 - y0) * (t * t * (3 - 2 * t));
  }
  let flat = 0;
  for (const [a, b] of plan.flats) if (x > a - 5 && x < b + 5) flat = Math.max(flat, smooth(a - 5, a, x) * smooth(b + 5, b, x));
  y += (fbm(x * 0.09, 1.7, 2, plan.seed % 977) - 0.5) * 0.5 * (1 - flat * 0.9);
  for (const d of plan.dips) {
    if (x < d.x0 || x > d.x1) continue;
    const k = Math.min(smooth(d.x0, d.x0 + d.ramp, x), smooth(d.x1, d.x1 - d.ramp, x));
    y -= d.depth * k;
  }
  // cliffs close the level at both ends
  y += smooth(plan.W - 2, plan.W + 12, x) * 10;
  return y;
}
