// The boss roster (v8f H10: two or more per biome). A run's boss floor picks one of its biome's pool by seed,
// preferring bosses this save hasn't beaten yet (pickBoss); the dungeon stores the choice in plan.bossId.
//   reef       KING KRAKKUS, Warlord of the Reef      giant crowned king crab: a big readable melee duel
//              THE SMASHER, Peacock Mantis King       a mantis shrimp: club combos, a stance, cavitation pops, burrow
//   kelp       THE KELP STRANGLER, Mother of Morays   a huge moray striking from dens in the kelp walls
//              SIR ESPADON, Duelist of the Kelp       a scarred swordfish fencer: feints, ripostes, crossing charges
//   graveyard  CAPTAIN GAFF, and his Anchor           the scuba captain swinging a ship's anchor on a chain
//              THE INK QUEEN, Widow of the Wrecks     a giant octopus: arm slams, sweeps, ink, tentacle grids, camo
//   arctic     THE BRASS TITAN, Iron Lung of the Floe  the giant brass-helmet diver: cannon, ice, hyper armour
//   abyss      THE LEVIATHAN, Lantern of the Abyss     a colossal anglerfish: blinding lure, darkness, jaws
//              THE LONG CHOIR, a Colony that Sings    a siphonophore chain: stinging pulses, curtains, blackout
//   whale      THE GENTLE GIANT (v8)                   a hooked whale shark that swallows you: survive its stomach
//              (not tied to a biome: the boss of a late floor reached by a DEEPER branch; see whaleShark.ts)
//   beach      BARNABY BRINE, the Beachcomber (v8f)    the Sandcastle Dunes: detector, net, geysers (beachcomber.ts)
//              EMPEROR BLOAT, Tyrant of the Tide Pools a crowned pufferfish: inflate, belly flops, quills, rolls
import type { World } from '../game/types';
import type { Arena, FloorId, BossEntity } from '../combat/types';
import { KingCrab } from './kingCrab';
import { MotherMoray, Leviathan } from './fishBosses';
import { CaptainGaff, BrassTitan } from './diverBosses';
import { WhaleShark } from './whaleShark';
import { Beachcomber } from './beachcomber';
import { Smasher } from './smasher';
import { EmperorBloat } from './bloat';
import { SirEspadon } from './swordfish';
import { InkQueen } from './inkQueen';
import { LongChoir } from './longChoir';
import { bossRecord } from './records';
import { registerCodex } from '../ui/codex';
import { buildFish } from '../fish';
import * as THREE from 'three';

export type BossBiome = FloorId | 'beach' | 'whale';
export interface BossDef {
  id: string; name: string; title: string; biome: BossBiome;
  /** codex / gallery blurb: what it does and how to read it */
  blurb: string;
  /** 1..5 skulls */
  danger: number;
  /** a model id for the codex portrait (fish pipeline species), when it has one */
  species?: string;
  build(a: Arena, w: World): BossEntity;
}

export const BOSSES: BossDef[] = [
  { id: 'kingCrab', name: 'KING KRAKKUS', title: 'Warlord of the Reef', biome: 'reef', danger: 2, build: (a) => new KingCrab(a),
    blurb: 'A crowned king crab. Claw jabs and double snaps you can parry; a red crush you cannot. He guards with a claw raised: hit him and he counters. Slams shake rocks loose later.' },
  { id: 'smasher', name: 'THE SMASHER', title: 'Peacock Mantis King', biome: 'reef', danger: 3, build: (a, w) => new Smasher(a, w),
    blurb: 'A giant mantis shrimp. One-two-crack club chains, a guarding stance that punishes hits, cavitation pops that burst late, and a burrow that erupts beneath you.' },
  { id: 'motherMoray', name: 'THE KELP STRANGLER', title: 'Mother of Morays', biome: 'kelp', danger: 2, build: (a, w) => new MotherMoray(a, w),
    blurb: 'A huge moray in the kelp walls. Bubbles mark the den she strikes from. Snaps come in threes; a red coil grabs. Later she leaves the walls and thrashes across the arena.' },
  { id: 'espadon', name: 'SIR ESPADON', title: 'Duelist of the Kelp', biome: 'kelp', danger: 4, species: 'swordfish', build: (a, w) => new SirEspadon(a, w),
    blurb: 'A scarred swordfish fencer. Thrusts, feints that turn into thrusts, four-cut chains, a garde that ripostes, and crossing charges that cut the arena in lines.' },
  { id: 'captainGaff', name: 'CAPTAIN GAFF', title: 'and his Anchor', biome: 'graveyard', danger: 3, build: (a, w) => new CaptainGaff(a, w),
    blurb: 'The scuba captain and his anchor on a chain. Wide swings, a red overhead, a chain pull. When the wreck groans, timbers fall.' },
  { id: 'inkQueen', name: 'THE INK QUEEN', title: 'Widow of the Wrecks', biome: 'graveyard', danger: 4, build: (a, w) => new InkQueen(a, w),
    blurb: 'A giant octopus. Arm slams (parry to pin), red sweeps along the seabed, a beak lunge, ink that blacks out the arena, tentacle grids, a grab, and camouflage.' },
  { id: 'brassTitan', name: 'THE BRASS TITAN', title: 'Iron Lung of the Floe', biome: 'arctic', danger: 4, build: (a, w) => new BrassTitan(a, w),
    blurb: 'A giant brass-helmet diver. Fists, a harpoon cannon, a red ground pound and ice. Hyper armour on his heavy blows: hit him in the recovery.' },
  { id: 'leviathan', name: 'THE LEVIATHAN', title: 'Lantern of the Abyss', biome: 'abyss', danger: 4, species: 'anglerfish', build: (a, w) => new Leviathan(a, w),
    blurb: 'A colossal anglerfish. Look away from the red lure flash or be blinded. The vacuum pulls you to a red gulp. In the dark only the glint warns you.' },
  { id: 'longChoir', name: 'THE LONG CHOIR', title: 'a Colony that Sings', biome: 'abyss', danger: 5, build: (a, w) => new LongChoir(a, w),
    blurb: 'A siphonophore, forty metres of hunting colony. Only the float can be hurt. The bells light from the tail and sting in order; curtains of tentacles fall from every other link.' },
  { id: 'whaleShark', name: 'THE GENTLE GIANT', title: 'Whale Shark, Hooked and Starving', biome: 'whale', danger: 5, species: 'whaleShark', build: (a, w) => new WhaleShark(a, w),
    blurb: 'A hooked whale shark. It swallows you: survive the stomach, cut the hook free, then the giant fights in earnest.' },
  { id: 'beachcomber', name: 'BARNABY BRINE', title: 'the Beachcomber', biome: 'beach', danger: 3, build: (a, w) => new Beachcomber(a, w),
    blurb: 'A giant beachcomber on the dunes. His detector sweeps, his net scoops, he digs up geysers and hurls what he finds.' },
  { id: 'emperorBloat', name: 'EMPEROR BLOAT', title: 'Tyrant of the Tide Pools', biome: 'beach', danger: 3, species: 'pufferfish', build: (a, w) => new EmperorBloat(a, w),
    blurb: 'A crowned pufferfish. Inflated, he is all spines: wait. Belly flops send shocks along the sand; quill rings can be parried back; he rolls and quakes the tide.' },
];
export const BOSS_BY_ID: Record<string, BossDef> = Object.fromEntries(BOSSES.map((b) => [b.id, b]));
export const bossDef = (id: string): BossDef | undefined => BOSS_BY_ID[id];
export const bossPool = (biome: BossBiome) => BOSSES.filter((b) => b.biome === biome);

/** a biome's boss for this run: by seed, but bosses this save hasn't beaten come first */
export function pickBoss(biome: BossBiome, seed: number): string {
  const pool = bossPool(biome);
  if (!pool.length) return 'kingCrab';
  const fresh = pool.filter((b) => !bossRecord(b.id).kills);
  const from = fresh.length && fresh.length < pool.length ? fresh : pool;
  const h = Math.abs(Math.imul(seed | 0, 2654435761) >>> 7);
  return from[h % from.length].id;
}

/** the default boss of each biome (the original roster) */
export const BOSS_INFO: Record<FloorId | 'beach', { id: string; name: string; title: string }> = {
  reef: BOSS_BY_ID.kingCrab, kelp: BOSS_BY_ID.motherMoray, graveyard: BOSS_BY_ID.captainGaff,
  arctic: BOSS_BY_ID.brassTitan, abyss: BOSS_BY_ID.leviathan, beach: BOSS_BY_ID.beachcomber,
};

/** the whale shark's info (it has no floor of its own) */
export const WHALE_INFO = { id: 'whaleShark', name: 'THE GENTLE GIANT', title: 'Whale Shark, Hooked and Starving' };

/** build a boss by its id, or the default boss of a biome ('reef', 'whale', 'beach', ...) */
export function buildBoss(w: World, idOrBiome: string, a: Arena): BossEntity {
  const d = BOSS_BY_ID[idOrBiome] ?? BOSS_BY_ID[(BOSS_INFO as Record<string, { id: string }>)[idOrBiome]?.id ?? (idOrBiome === 'whale' ? 'whaleShark' : 'kingCrab')];
  return d.build(a, w);
}

export { BossBase } from './base';
export { WhaleShark } from './whaleShark';

/** the codex's BOSSES tab (one page per boss; the dungeon marks it seen when it spawns and beaten when it falls) */
const BIOME_NAME: Record<BossBiome, string> = { reef: 'the reef', kelp: 'the kelp forest', graveyard: 'the ship graveyard', arctic: 'under the ice', abyss: 'the abyss', beach: 'the sandcastle dunes', whale: 'the deep, past a giant shadow' };
function bossPhoto(d: BossDef): () => THREE.Object3D {
  return () => {
    if (d.species) { const m = buildFish(d.species, 3); return m.group; }
    // the boss itself, built off-stage (constructors only parent helpers to w.scene)
    const stub = { scene: new THREE.Scene() } as unknown as World;
    const b = d.build({ x0: -12, x1: 12, floor: -4, top: 8 }, stub) as BossEntity & { obj: THREE.Object3D; links?: unknown };
    const g = b.obj;
    g.position.set(0, 0, 0);
    return g;
  };
}
export function registerBossCodex() {
  for (const d of BOSSES) registerCodex({ id: d.id, kind: 'boss', name: d.name, desc: `${d.title}. ${d.blurb}`, danger: d.danger, habitat: BIOME_NAME[d.biome], model: bossPhoto(d) });
}
registerBossCodex();
