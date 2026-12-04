// Per-item camera / pose for the icon forge (src/backpack/iconForge.ts), plus the hand fixes: every item starts from a
// default 3/4 view by its footprint and kind, then gets its own yaw / pitch / zoom / nudges where the default read
// poorly (a coin turned edge-on, a blade foreshortened, a clam too flat to read).
import type { ItemDef } from '../game/items';
import type { IconPose } from './iconForge';

/** the default: a 3/4 view from a little above and to the right, light from the top left */
export function defaultPose(d: ItemDef): IconPose {
  const cw = Math.max(...d.shape.map((c) => c[0])) + 1, ch = Math.max(...d.shape.map((c) => c[1])) + 1;
  // long things (blades, rods, staves) turn less, so their length stays readable
  if (cw >= 3 * ch || ch >= 3 * cw) return { yaw: -0.22, pitch: 0.2 };
  if (cw >= 2 * ch || ch >= 2 * cw) return { yaw: -0.3, pitch: 0.26 };
  return { yaw: -0.42, pitch: 0.32 };
}

/** hand-tuned poses (merged over the default) */
export const ICON_POSES: Record<string, IconPose> = {
  // the open clam reads from above: the ribbed lid, the pearl on its nacre tongue
  giantClam: { yaw: -0.35, pitch: 0.65 },
  // flat things face you, so their pattern reads
  sandDollar: { yaw: -0.18, pitch: 0.12 },
  doubloon: { yaw: -0.2, pitch: 0.12 },
  kelpWrap: { yaw: -0.5, pitch: 0.3 },
  // the unrolled sheet faces up so its lines and the wax seal read
  recipeScroll: { yaw: -0.4, pitch: 0.6 },
};

export function iconPose(d: ItemDef): IconPose {
  return { ...defaultPose(d), ...(ICON_POSES[d.id] ?? {}) };
}
