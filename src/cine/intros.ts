// v8g C10 the two intro cinematics as plans for the CineDirector (src/cine/director.ts): what the camera does when,
// which banner, which VFX, which sounds. The dungeon fills in the level's points (arrival, a landmark, the lair) and
// the boss's framing; everything here is in world units and seconds.
import * as THREE from 'three';
import type { CinePlan, CineShot } from './director';
import type { BannerStyleId } from './banner';
import type { VfxMode } from './vfx';
import { audio } from '../audio/audio';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type P2 = { x: number; y: number };

/** the banner, VFX and shaft tint of an area id ('reef', 'beach:dunes', 'hadal:vents', ...) */
export function areaLook(area: string, base: string): { style: BannerStyleId; vfx: VfxMode; tint: string } {
  if (area.startsWith('beach')) return { style: 'beach', vfx: 'beach', tint: '#fff0c0' };
  if (area.startsWith('hadal')) return { style: 'hadal', vfx: 'dark', tint: '#ffb080' };
  switch (base) {
    case 'kelp': return { style: 'kelp', vfx: 'water', tint: '#d8f0a0' };
    case 'graveyard': return { style: 'graveyard', vfx: 'water', tint: '#a8c4bc' };
    case 'arctic': return { style: 'arctic', vfx: 'ice', tint: '#d6f2ff' };
    case 'abyss': return { style: 'abyss', vfx: 'dark', tint: '#80f0ff' };
    default: return { style: 'reef', vfx: 'water', tint: '#c8f0e4' };
  }
}

// ------------------------------------------------------------------ seen areas (repeat visits get the short cut)
const KEY = 'bf.cine.seen';
function seenSet(): Set<string> { try { return new Set(JSON.parse(localStorage.getItem(KEY) || '[]') as string[]); } catch { return new Set(); } }
export function areaSeen(id: string) { return seenSet().has(id); }
export function markAreaSeen(id: string) { try { const s = seenSet(); s.add(id); localStorage.setItem(KEY, JSON.stringify([...s])); } catch { /* private window: always the full cut */ } }

/** a line for the caption where the area list has none (the beach's three, the hadal remixes) */
export const AREA_LINES: Record<string, string> = {
  'beach:shallows': 'Warm tide pools, crabs and nosy gulls', 'beach:shore': 'Driftwood, tangled nets and the long walk inland',
  'beach:dunes': 'Sandcastles, a man with a metal detector', 'hadal:vents': 'Black smokers. The water itself is boiling',
  'hadal:trench': 'Down past where the light gave up', 'hadal:bones': 'Whale falls, picked white', 'hadal:crystal': 'Glass caves that hum when you swim by',
};

export interface AreaIntroInfo {
  area: string; base: string; name: string; sub: string; caption: string; short: boolean;
  /** the arrival, the landmark ahead, the boss's lair (or the way on) */
  start: P2; landmark: P2 | null; lair: P2 | null; lairIsBoss: boolean;
  onCut?: (s: CineShot) => void;
}

export function areaIntroPlan(o: AreaIntroInfo): CinePlan {
  const look = areaLook(o.area, o.base);
  const water = look.vfx !== 'beach';
  const S = o.start;
  if (o.short) {
    return {
      kind: 'area', short: true, dur: 1.75, inAt: 0.35, returnAt: 1.2,
      shots: [{ t0: 0, t1: 1.75, rel: true, p0: V(0, 0.8, -2.2), p1: V(0, 0.4, -3), l0: V(0, 0.4, 0), l1: V(0, 0.3, 0) }],
      banner: { style: look.style, name: o.name, sub: o.sub, water, quick: true, at: 0, leaveAt: 1.0, leave: 'up', seed: o.name.length },
      vfx: look.vfx, tint: look.tint, letterbox: 0.6, onCut: o.onCut,
      cues: [{ t: 0, fn: () => audio.play('jin_biome', { vol: 0.4 }) }],
    };
  }
  const shots: CineShot[] = [];
  const hasL = !!o.landmark;
  const aEnd = hasL ? 2.1 : 2.7;
  // establishing: a high crane over the arrival, drifting on along the way ahead
  shots.push({ t0: 0, t1: aEnd, p0: V(S.x - 5, S.y + 7.5, 31), p1: V(S.x + 3, S.y + 5.2, 26.5), l0: V(S.x + 3, S.y - 1, 0), l1: V(S.x + 9, S.y - 1.6, 0) });
  // a landmark: a low dolly past it
  if (o.landmark) {
    const L = o.landmark;
    shots.push({ t0: aEnd, t1: 3.45, p0: V(L.x - 7.5, L.y + 2.2, 14.5), p1: V(L.x + 0.5, L.y + 3.2, 12.5), l0: V(L.x - 2.5, L.y + 0.6, 0), l1: V(L.x + 3.5, L.y + 1, 0) });
  }
  // the lair: far, dark, a slow push in
  const B = o.lair ?? { x: S.x + 30, y: S.y };
  shots.push({ t0: 3.45, t1: 4.55, p0: V(B.x - 6, B.y + 3.4, 33), p1: V(B.x - 3.5, B.y + 2.4, 25.5), l0: V(B.x, B.y + 1.6, 0), l1: V(B.x + 0.5, B.y + 1.2, 0), dark: o.lairIsBoss ? 0.42 : 0.15 });
  // back to the blobfish: a cut in from up and back, settling into the game camera
  shots.push({ t0: 4.55, t1: 5.6, rel: true, p0: V(-1.8, 2.6, 8), p1: V(0, 0.4, 1.2), l0: V(1.2, 0.4, 0), l1: V(0, 0, 0) });
  return {
    kind: 'area', short: false, dur: 5.6, inAt: 0, returnAt: 4.55, shots,
    banner: { style: look.style, name: o.name, sub: o.sub, water, at: 0.35, leaveAt: 4.25, leave: 'fly', seed: o.name.length },
    vfx: look.vfx, tint: look.tint, letterbox: 1, caption: o.caption, onCut: o.onCut,
    cues: [
      { t: 0, fn: () => audio.play('jin_biome', { vol: 0.55 }) },
      { t: 0.05, fn: () => audio.play(water ? 'uw_rumble1' : 'lp_wind', { vol: 0.18, rate: 1.2, dry: true }) },
      { t: 3.47, fn: () => { audio.play('uw_rumble1', { vol: 0.5, rate: 0.7, dry: true }); if (o.lairIsBoss) audio.play('boss_growl1', { vol: 0.16, rate: 0.6, dry: true }); } },
    ],
  };
}

export interface BossIntroInfo {
  name: string; title: string; danger: number; short: boolean; water: boolean;
  /** the boss's middle and size (from its model's bounds), the side the camera swings from */
  center: P2; radius: number; side: number;
  onCut?: (s: CineShot) => void;
}

export function bossIntroPlan(o: BossIntroInfo): CinePlan {
  const C = o.center, r = Math.max(0.8, o.radius);
  const dist = Math.max(11, Math.min(28, r * 5.3));
  // frame the boss in the lower half (the banner hangs in the upper)
  const ly = C.y + dist * 0.1;
  const s = o.side;
  const banner = { style: 'boss' as const, name: o.name, sub: o.title, water: o.water, skulls: o.danger, seed: o.name.length * 3 };
  if (o.short) {
    return {
      kind: 'boss', short: true, dur: 1.6, inAt: 0.3, returnAt: 1.15,
      shots: [{ t0: 0, t1: 1.6, p0: V(C.x + s * 1.2, ly + 1.2, dist * 1.08), p1: V(C.x + s * 0.6, ly + 0.9, dist), l0: V(C.x, ly, 0), l1: V(C.x, ly - 0.1, 0) }],
      banner: { ...banner, quick: true, at: 0, leaveAt: 0.95, leave: 'down' },
      vfx: null, letterbox: 0.6, onCut: o.onCut,
      cues: [{ t: 0.05, fn: () => audio.play('k_bong', { vol: 0.3, rate: 0.8, dry: true }) }],
    };
  }
  return {
    kind: 'boss', short: false, dur: 3.7, inAt: 0.6, returnAt: 3.0,
    shots: [{ t0: 0, t1: 3.7, p0: V(C.x + s * 2.6, ly + 2.2, dist * 1.12), p1: V(C.x + s * 0.7, ly + 1.0, dist * 0.9), l0: V(C.x, ly + 0.2, 0), l1: V(C.x, ly - 0.1, 0) }],
    banner: { ...banner, at: 0.45, leaveAt: 2.8, leave: 'down' },
    vfx: o.water ? 'water' : 'beach', tint: '#ffd0a0', letterbox: 1, onCut: o.onCut,
    cues: [
      { t: 0.45, fn: () => { audio.play('k_bong', { vol: 0.4, rate: 0.7, dry: true }); audio.play('rope_creak1', { vol: 0.25, dry: true }); } },
      { t: 1.1, fn: () => audio.play('boss_growl2', { vol: 0.3, rate: 0.9, dry: true }) },
    ],
  };
}
