// Combat contracts (souls-like layer). Shared by the player moveset (moveset.ts), the enemy kit (core.ts), the
// enemy roster (src/combat/sealife.ts, src/waves/human.ts duel brain), the bosses (src/bosses) and the dungeon
// levels (agent J: continuous side-scrolling floors with arena-lock encounters and roaming groups).
import type { Entity, World, DamageKind } from '../game/types';

// ------------------------------------------------------------------ health as MASKS (v8g U10)
/**
 * Health is MASKS, Hollow-Knight style: a new blobfish has BASE_MASKS (5) little blobfish masks, items add whole
 * masks, and the player's hp / maxHp count masks. Every blow costs WHOLE masks, decided in ONE place (masksFor):
 * attackers still speak the old damage scale (the half-heart units: contact 0.5, a jab 1, a combo blow 1.5, a big
 * telegraphed hit 2..3), and the player's damage() maps that through masksFor:
 *   chip / contact / a normal hit (< 1.95)   -> 1 mask
 *   heavy or telegraphed big attacks (>= 1.95) -> 2 masks   (Hard mode's x1.35 turns every 1.5 blow into 2, like an
 *                                                           Ascended boss in Godhome)
 *   anything absurd (Radiant's x99)          -> every mask
 * Chip sources (beach drying, quicksand, stomach acid, spikes, a boss's body) go through the same damage() and cost
 * one mask per tick; their tick rates are set for masks (src/beach/land.ts, src/bosses/whaleShark.ts).
 * Heals restore masks: a Healing Clam gives clamHeal(maxHp) (2 of 5), sea grapes and small heals 1.
 */
export const BASE_MASKS = 5;
/** the most masks a build can stack (the HUD row wraps after 8) */
export const MAX_MASKS = 12;
/** THE conversion: an attack's damage (old units, after the attacker's multipliers) -> masks it costs */
export function masksFor(dmg: number): number {
  if (!(dmg > 0)) return 0;
  if (dmg >= 8) return 99;
  return dmg >= 1.95 ? 2 : 1;
}
/** an old-unit heal amount (bait bites, events, legacy pickups that still say "2") -> masks restored */
export function healMasks(units: number): number { return units > 0 ? Math.max(1, Math.round(units / 2)) : 0; }
/** what a Healing Clam restores */
export function clamHeal(maxMasks: number): number { return Math.max(2, Math.round(maxMasks * 0.4)); }
/** kept for callers: health is counted in masks now (1 per mask) */
export const HP_PER = 1;
/** health -> the number shown (masks) */
export function hpOf(masks: number): number { return Math.round(masks); }
/** '1 mask' / '3 masks' */
export function hpText(masks: number): string { const n = Math.round(masks); return `${n} mask${n === 1 ? '' : 's'}`; }
/** '+1 MASK' / '-2 MASKS' */
export function hpDelta(masks: number): string { const n = Math.round(masks); return `${n > 0 ? '+' : ''}${n} MASK${Math.abs(n) === 1 ? '' : 'S'}`; }
/** an old HP figure (60 per full blobfish, 20 per old heart) -> masks */
const hpToMasks = (hp: number) => Math.max(1, Math.round(hp / 20));

/**
 * rewrite old health wording in a stat / help line as masks: '+20 Max HP' -> '+1 Mask', 'heal 10 HP' -> 'heal 1 mask',
 * '+1 Heart' -> '+1 Mask'. For text built elsewhere that still says hearts or HP.
 */
export function hpify(s: string): string {
  const m = (n: number, cap = false) => `${n} ${cap ? 'Mask' : 'mask'}${n === 1 ? '' : 's'}`;
  return s
    .replace(/\bhalf an? heart\b/gi, m(1))
    .replace(/([+-]?)(\d+(?:\.\d+)?) half[- ]hearts?\b/gi, (_m, sg: string, n: string) => `${sg}${m(healMasks(Number(n)))}`)
    .replace(/([+-])(\d+(?:\.\d+)?) (?:max )?hearts?\b/gi, (_m, sg: string, n: string) => `${sg}${m(Math.max(1, Math.round(Number(n))), true)}`)
    .replace(/(\d+(?:\.\d+)?) hearts?\b/gi, (_m, n: string) => m(Math.max(1, Math.round(Number(n)))))
    .replace(/([+-]?)(\d+) Max HP\b/g, (_m, sg: string, n: string) => `${sg}${m(hpToMasks(Number(n)), true)}`)
    .replace(/([+-]?)(\d+) HP\b/g, (_m, sg: string, n: string) => `${sg}${m(hpToMasks(Number(n)))}`);
}

/**
 * The heal item (v6): HEALING CLAMS. A pink clam with a glowing heal-jelly inside: press the HEAL key to crack one
 * open and slurp it. Charges refill every floor. (Old names: "kelp tea" flasks / "elixir"; the fields on
 * PlayerCombatHud keep their `flasks` names for API compatibility.)
 */
export const HEAL_ITEM = { name: 'Healing Clam', plural: 'Healing Clams', short: 'CLAM', verb: 'HEAL', key: 'R', empty: 'NO CLAMS LEFT' } as const;

/** an arena-lock box (side view): walls at x0 / x1, the seabed at `floor`, the ceiling (or water top) at `top` */
export interface Arena { x0: number; x1: number; floor: number; top: number }

export type FloorId = 'reef' | 'kelp' | 'graveyard' | 'arctic' | 'abyss';

/** every regular enemy kind spawnEnemy() knows */
export type EnemyKind =
  | 'harpoon' | 'knife' | 'net' | 'heavy' | 'medic'                     // giant evil humans (src/waves/human.ts)
  | 'moray' | 'crab' | 'puffer' | 'jelly' | 'angler' | 'barracuda'       // hostile sea life
  | 'lionfish' | 'stonefish' | 'mantis'                                  // v4 sea life
  | 'gull' | 'comber'                                                    // v8f the beach (src/beach/foes.ts)
  | 'dummy';                                                             // training dummy (preview / hideout)

export const ENEMY_KINDS: EnemyKind[] = ['harpoon', 'knife', 'net', 'heavy', 'medic', 'moray', 'crab', 'puffer', 'jelly', 'angler', 'barracuda', 'lionfish', 'stonefish', 'mantis', 'gull', 'comber', 'dummy'];

export type EnemySize = 'small' | 'medium' | 'large' | 'giant' | 'boss';
export type EnemyFamily = 'fish' | 'human' | 'prop';
/**
 * per kind: what it is (fish drop materials: scales, pearls, shells; humans drop gear and scrap), how big
 * (drop amount), its display name, and `cost`: how many regular spawns it is worth in a room budget (giants
 * count for several).
 */
export const ENEMY_INFO: Record<EnemyKind, { name: string; family: EnemyFamily; size: EnemySize; cost: number }> = {
  crab: { name: 'Shell Crab', family: 'fish', size: 'medium', cost: 1 },
  puffer: { name: 'Pufferfish', family: 'fish', size: 'small', cost: 1 },
  moray: { name: 'Moray', family: 'fish', size: 'medium', cost: 1 },
  jelly: { name: 'Jellyfish', family: 'fish', size: 'small', cost: 1 },
  barracuda: { name: 'Barracuda', family: 'fish', size: 'medium', cost: 1 },
  angler: { name: 'Anglerfish', family: 'fish', size: 'medium', cost: 1.5 },
  lionfish: { name: 'Lionfish', family: 'fish', size: 'small', cost: 1 },
  stonefish: { name: 'Stonefish', family: 'fish', size: 'medium', cost: 1 },
  mantis: { name: 'Mantis Shrimp', family: 'fish', size: 'small', cost: 1 },
  gull: { name: 'Herring Gull', family: 'fish', size: 'small', cost: 1 },
  comber: { name: 'Beachcomber', family: 'human', size: 'medium', cost: 2 },
  harpoon: { name: 'The Harpooner', family: 'human', size: 'giant', cost: 3 },
  knife: { name: 'The Gutter', family: 'human', size: 'giant', cost: 3 },
  net: { name: 'The Netter', family: 'human', size: 'giant', cost: 3 },
  heavy: { name: 'The Brass Hulk', family: 'human', size: 'giant', cost: 4 },
  medic: { name: 'The Lamplighter', family: 'human', size: 'giant', cost: 3 },
  dummy: { name: 'Training Dummy', family: 'prop', size: 'medium', cost: 1 },
};

export interface SpawnOpts {
  /** a stronger variant: more hp + poise, faster wind-ups, longer combos, a gold shimmer */
  elite?: boolean;
  /** a returning nemesis (META.nemeses id): divers only */
  nemesis?: string;
  /** an arena-lock box to fight in; omitted / null = a roamer (patrols round its spawn point, notices the
   *  player, chases within a leash, swims home). Lock / release later with bindArena(e, arena | null). */
  arena?: Arena | null;
  /** 0..1+: scales hp / damage / aggression (floor depth x mastery) */
  difficulty?: number;
  /** don't world.add() it (the caller adds it) */
  noAdd?: boolean;
}

/** what the HUD reads off a boss (agent L draws it) */
export interface BossBar {
  name: string; title: string; hp: number; max: number; phase: number; phases: number; poise: number; visible: boolean;
  /** v8g: the boss's id (its 3D bar's motif), the hp fractions where phases 2.. start (the bar's notches), staggered
   *  right now, and its state ('intro' | 'fight' | 'transition' | 'dying' | 'dead') */
  id?: string; phaseAt?: number[]; stagger?: boolean; state?: string;
}

export type BossEntity = Entity & {
  isBoss: true;
  bossId: string;
  /** set by the dungeon: called once when the death sequence finishes */
  onDefeated?: () => void;
  bar(): BossBar;
};

/** an attack aimed at the player. Resolved by attackPlayer() (resolve.ts) against dodge / parry / block */
export interface AttackSpec {
  /** who swings (staggered on a perfect parry: see Parryable) */
  src: Entity | null;
  dmg: number;
  /** where the blow comes from (knockback direction, parry facing check) */
  x: number; y: number;
  kind?: DamageKind;
  /** red-glint attacks: can't be blocked or parried, only dodged */
  unblockable?: boolean;
  /** false: blockable but not parryable (default: parryable unless unblockable) */
  parryable?: boolean;
  /** stamina drained when blocked (default 18 + dmg * 10) */
  guardDmg?: number;
  /** knockback impulse on a hit (default 7) */
  knock?: number;
  /** a projectile: a parry deflects it (its owner isn't staggered unless `src` is set) */
  projectile?: Entity & { deflect?(w: World, dirX: number, dirY: number): void };
  /** label for logs / kill credit */
  name?: string;
}

export type DefenseResult = 'hit' | 'parried' | 'blocked' | 'guardBreak' | 'dodged' | 'immune';

/** implemented by enemies that react to being parried / staggered / riposted */
export interface Parryable {
  /** the player parried this enemy's attack (perfect): stagger, open for a riposte */
  onParried?(w: World): void;
  /** the player blocked it: a recoil */
  onBlocked?(w: World): void;
}

/** the HUD view of the player's combat state (agent L reads blob.combat.hud()) */
export interface PlayerCombatHud {
  stamina: number; staminaMax: number;
  /** seconds until stamina regenerates (0 = regenerating) */
  staminaDelay: number;
  /** HEALING CLAM charges left / max (HEAL_ITEM; the field keeps its old "flask" name) */
  flasks: number; flasksMax: number;
  /** 0..1 progress of eating the current clam (0 = not healing) */
  drinking: number;
  /** 'idle' | 'parry' (window open) | 'block' | 'riposte' (next attack crits) | 'guardBroken' */
  guard: 'idle' | 'parry' | 'block' | 'riposte' | 'guardBroken';
  /** seconds of the perfect-parry window left (for a HUD flash) */
  parryWindow: number;
  /** last parry result and how long ago (s), for a flash: 'perfect' | 'late' | null */
  lastParry: 'perfect' | 'late' | null; lastParryAge: number;
  /** 0..1 heavy charge */
  charge: number;
  /** current move name ('light1', 'heavy', 'dodge', 'drink'...) or null */
  move: string | null;
  /** i-frames active */
  iframes: boolean;
  /** v8f: the FOCUS (bullet-time) meter 0..1, and whether bullet time is on right now */
  focus?: number; focusOn?: boolean;
  /** v8f: dash-chain links so far */
  chain?: number;
  /** v8f: the STREAK (combo counter): blows, rank word ('' below NEAT), rank index, 0..1 time left before it drops,
   *  0..1 pop on a rank-up */
  streak?: number; streakRank?: string; streakRankIdx?: number; streakLeft?: number; streakPop?: number;
}
