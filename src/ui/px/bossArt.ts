// v8i P10: the boss bars' pixel art (palette keys of src/ui/px/sprites.ts). Every boss gets a hand-drawn 13 x 13
// EMBLEM at the bar's left end, a fill RAMP and pattern in its own colours, and an EDGE motif running along the
// casing (crab spikes, puffer spines, cork floats, bells...). The casing itself is shared driftwood and brass.
import type { SpriteDef } from './sprites';

const S = (...rows: string[]): SpriteDef => ({ rows, w: rows[0].length, h: rows.length });

/** the shared casing: left end (mirrored for the right), the middle tile; '_' is the 7-row fill window */
export const CASE_L = S(
  '.0000',
  '0kkje',
  '0kjhd',
  '0jh00',
  '0jh0_',
  '0jh0_',
  '0jh0_',
  '0ih0_',
  '0ih0_',
  '0hh0_',
  '0hg0_',
  '0hg00',
  '0gggb',
  '.0000',
);
export const CASE_M = S(
  '0000',
  'efee',
  'dddc',
  '0000',
  '____',
  '____',
  '____',
  '____',
  '____',
  '____',
  '____',
  '0000',
  'bbab',
  '0000',
);
/** a phase notch: a brass pin set on the casing's top */
export const NOTCH = S('.0.', '0k0', '0j0', '0h0');
/** a stagger star stamped by the emblem */
export const STAR = S('...0...', '..0k0..', '00kEk00', '0kEEEk0', '00kEk00', '..0k0..', '...0...');

export const EMBLEM: Record<string, SpriteDef> = {
  kingCrab: S(
    '0x0.......0x0',
    '0xw0.....0xw0',
    '.0xw0...0wx0.',
    '..0w0...0w0..',
    '..0w00000w0..',
    '.0xxxxxxxxw0.',
    '0xxE0xxxE0xw0',
    '0xx00xxx00ww0',
    '0wxxxxxxxxww0',
    '.0wwwwwwwwv0.',
    '0w0v00000v0w0',
    '0.0.......0.0',
    '.............',
  ),
  smasher: S(
    '.000.....000.',
    '0pEp0...0pEp0',
    '0onn0...0onn0',
    '.0n0.....0n0.',
    '..0n0...0n0..',
    '..0nooooon0..',
    '.0nopppppon0.',
    '0kj0ooooo0kj0',
    '0jh0nonon0jh0',
    '.00.0nnn0.00.',
    '....0mnm0....',
    '...0mm0mm0...',
    '....00.00....',
  ),
  motherMoray: S(
    '....00000....',
    '...0srrrr0...',
    '..0ssrkgrr0..',
    '.0srrrrrrrq0.',
    '0srgrrrq0000.',
    '0rrrrq0uvuv0.',
    '0rqrrq0vvvv0.',
    '0rrrrrq0u0u0.',
    '.0qrgrrq0000.',
    '.0qqrrrrq0...',
    '..0qqgqqqq0..',
    '...00qqqq00..',
    '.....0000....',
  ),
  espadon: S(
    '...........0.',
    '..........0u0',
    '.........0uf0',
    '........0uf0.',
    '.......0uf0..',
    '......0uf0...',
    '.0...0uf0....',
    '0j0.0uf0.....',
    '.0j0uf0......',
    '..0kj0.......',
    '.0kj0j0......',
    '0hj0.0j0.....',
    '.00...0......',
  ),
  captainGaff: S(
    '.....000.....',
    '....0j.h0....',
    '.....000.....',
    '..000kh000...',
    '..0kjjjjh0...',
    '..000jh000...',
    '.....0jh0....',
    '.....0jh0....',
    '0....0jh0...0',
    '0j0.0jjh0.0h0',
    '.0jj0jjh0hh0.',
    '..0jjjjjjhh0.',
    '...00000000..',
  ),
  inkQueen: S(
    '...0..0..0...',
    '..0k00j00k0..',
    '..0kjjjjjh0..',
    '..000000000..',
    '.....0G0.....',
    '....0GHG0....',
    '...0GHGGF0...',
    '..0GHGGGGF0..',
    '..0GEGGGGF0..',
    '..0GGGGGFF0..',
    '...0GGFFF0...',
    '....00000....',
    '.............',
  ),
  brassTitan: S(
    '....00000....',
    '..00kkkkj00..',
    '.0kkuuuuujj0.',
    '.0k0uuuuufj0.',
    '0kuu0uuuuufh0',
    '0kuuu0uuuuuh0',
    '0juuuuwuuuuh0',
    '0jfuuuuuuufh0',
    '0jfu0uuu0ufh0',
    '.0jffuuuffh0.',
    '.0hhjjjjhhg0.',
    '..00hhhhh00..',
    '....00000....',
  ),
  leviathan: S(
    '..000........',
    '.0pEp0.......',
    '.0opp0.......',
    '..000z0......',
    '......0z0....',
    '.......0z0...',
    '...00000z000.',
    '..0yzzzzzzzy0',
    '.0yzE0zzzzzy0',
    '0yzz000000000',
    '0yz0u0u0u0u0.',
    '.0yyyyyyyy0..',
    '..00000000...',
  ),
  longChoir: S(
    '......0......',
    '.....0p0.....',
    '....00o00....',
    '...0pppon0...',
    '...0pEpon0...',
    '...0ppoon0...',
    '..0ppooonn0..',
    '..0poooonn0..',
    '.0ppooooonm0.',
    '0ooooooonnmm0',
    '0000000000000',
    '.....0E0.....',
    '......0......',
  ),
  whaleShark: S(
    '.............',
    '...00000000..',
    '..0nnnnnnnn0.',
    '.0npnnnpnnnm0',
    '0nnnnpnnnpnm0',
    '0npnnnnpnlnm0',
    '0nnE0nnnnlmm0',
    '0nnnnnnnmlmm0',
    '00000000mmmm0',
    '0ffffffmmmml0',
    '.0eeeeemmll0.',
    '..000000000..',
    '.............',
  ),
  beachcomber: S(
    '......0......',
    '.....0d0.....',
    '.....0c0.....',
    '....00000....',
    '...0xxxxw0...',
    '..0xExxxww0..',
    '..0xxxxxww0..',
    '..0srsrsrq0..',
    '..0uuuuuff0..',
    '..0uufffee0..',
    '...0ffeed0...',
    '....00000....',
    '......0......',
  ),
  emperorBloat: S(
    '....0.0.0....',
    '...0k0k0k0...',
    '...0kjjjh0...',
    '.0.0000000.0.',
    '..0kkjjjjjh0.',
    '00kkE0jjjjjh0',
    '.0kjjjjjjjhh0',
    '00jjjiiijjhh0',
    '.0jjiiiiijhh0',
    '..0jjjjjjhh00',
    '.0.0hhhhh0.0.',
    '....00000....',
    '.............',
  ),
};

/** the edge motifs (drawn along the casing's top or bottom, every `step` px) */
export const EDGE: Record<string, { spr: SpriteDef; step: number; side: 'top' | 'bottom' | 'both' } | null> = {
  kingCrab: { spr: S('..0..', '.0x0.', '0xwv0'), step: 10, side: 'top' },
  smasher: { spr: S('.000.', '0pon0'), step: 9, side: 'top' },
  motherMoray: { spr: S('...00', '..0rq', '.0rqq', '0rqqq'), step: 8, side: 'top' },
  espadon: { spr: S('.0.', '0u0'), step: 14, side: 'top' },
  captainGaff: { spr: S('.000.', '0srq0', '0rsr0', '.000.'), step: 26, side: 'top' },
  inkQueen: { spr: S('0G0', '0F0', '.0.'), step: 11, side: 'bottom' },
  brassTitan: { spr: S('.00.', '0kj0', '0jh0', '.00.'), step: 15, side: 'top' },
  leviathan: { spr: S('.0.', '0p0', '.z.', '.z.'), step: 18, side: 'top' },
  longChoir: { spr: S('.0.', '0o0', '0n0', '000'), step: 12, side: 'bottom' },
  whaleShark: null,
  beachcomber: { spr: S('.00.', '0xw0', '0uf0', '.00.'), step: 24, side: 'top' },
  emperorBloat: { spr: S('.0.', '0j0'), step: 6, side: 'both' },
};

/** fill ramps: [shadow, base, light, glint] palette keys; `dead` is the spent part */
export const RAMP: Record<string, [string, string, string, string]> = {
  kingCrab: ['v', 'w', 'x', 'B'],
  smasher: ['m', 'n', 'o', 'p'],
  motherMoray: ['q', 'r', 's', 'f'],
  espadon: ['c', 'e', 'f', 'u'],
  captainGaff: ['b', 'c', 'd', 'e'],
  inkQueen: ['F', 'G', 'H', 'B'],
  brassTitan: ['h', 'i', 'j', 'k'],
  leviathan: ['y', 'z', 'A', 'B'],
  longChoir: ['n', 'o', 'p', 'E'],
  whaleShark: ['l', 'm', 'n', 'p'],
  beachcomber: ['b', 'c', 'd', 'e'],
  emperorBloat: ['i', 'j', 'k', 'u'],
};

/** sounds per boss: the build ticks, a notch breaking, the shatter (ids from src/audio) */
export const SFX: Record<string, { tick: string; crack: string; shatter: string }> = {
  kingCrab: { tick: 'crab_click1', crack: 'crunch1', shatter: 'rock_crumble1' },
  smasher: { tick: 'k_tick1', crack: 'snap1', shatter: 'k_glass2' },
  motherMoray: { tick: 'squish1', crack: 'snap2', shatter: 'gloop1' },
  espadon: { tick: 'sw_clang1', crack: 'sw_parry1', shatter: 'k_glass3' },
  captainGaff: { tick: 'wood_knock1', crack: 'snap2', shatter: 'creak3' },
  inkQueen: { tick: 'k_glass1', crack: 'k_glass4', shatter: 'k_glass2' },
  brassTitan: { tick: 'clank1', crack: 'ice2', shatter: 'ice_big' },
  leviathan: { tick: 'bub', crack: 'snap1', shatter: 'gloop2' },
  longChoir: { tick: 'k_glass1', crack: 'k_glass4', shatter: 'shimmer2' },
  whaleShark: { tick: 'uw_thud1', crack: 'rope_snap1', shatter: 'whale1' },
  beachcomber: { tick: 'wood_knock1', crack: 'creak1', shatter: 'creak3' },
  emperorBloat: { tick: 'inflate1', crack: 'deflate1', shatter: 'pop1' },
};

const hs = (a: number, b = 0) => { let n = (a * 374761393 + b * 668265263) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };

/**
 * the live fill's pixel at (x, y) of the 5-row window (y 0 top), alive: the boss's own pattern over its ramp
 * (plates, spots, a fuller, brass bands, a net...)
 */
export function fillKey(id: string, x: number, y: number, t: number, H = 7): string {
  const R = RAMP[id] ?? RAMP.kingCrab;
  const B = H - 1, mid = H >> 1;
  let k = y === 0 ? R[2] : y === B ? R[0] : y === 1 ? R[2] : R[1];
  if (y === 1 && (x + Math.floor(t * 6)) % 23 < 3) k = R[3];
  if (y === 0 && x % 7 === 3) k = R[3]; // a glint travelling along the top
  switch (id) {
    case 'kingCrab': if (x % 12 === 0) k = R[0]; else if (x % 12 === 1 && y < B) k = R[2]; else if (y === mid && x % 12 === 6) k = R[0]; break;
    case 'smasher': { const plate = Math.floor(x / 10) % 3; if (plate === 1) k = y <= 1 ? 'k' : y === B ? 'h' : 'j'; else if (plate === 2) k = y <= 1 ? 'x' : y === B ? 'v' : 'w'; if (x % 10 === 0) k = '0'; break; }
    case 'motherMoray': if (y > 0 && y < B - 1 && hs(Math.floor(x / 2), Math.floor(y / 2)) > 0.8) k = 'g'; if (y >= B - 1) k = y === B ? 'e' : 'f'; break;
    case 'espadon': if (y === mid) k = 'u'; else if (y === mid + 1) k = 'c'; break;
    case 'captainGaff': if (x % 28 < 4) k = y <= 1 ? 'k' : y === B ? 'h' : x % 28 === 0 ? 'k' : 'j'; else if (hs(x, y) > 0.9) k = R[0]; break;
    case 'inkQueen': if (hs(x, Math.floor(y + t * 3)) > 0.93) k = 'H'; break;
    case 'brassTitan': if (x % 30 === 0) k = '0'; else if (x % 30 === 2 && y === mid) k = 'u'; else if (x % 30 === 1) k = R[0]; break;
    case 'leviathan': if (y === mid && x % 9 === 4) k = Math.sin(t * 4 + x) > 0 ? 'E' : 'p'; break;
    case 'longChoir': if (y === mid && x % 12 === 6) k = 'E'; else if (Math.abs(y - mid) === 1 && x % 12 === 6) k = 'p'; else if (y === mid && (x % 12 === 5 || x % 12 === 7)) k = 'p'; break;
    case 'whaleShark': if (y < B - 1 && hs(Math.floor(x / 2), Math.floor(y / 2) + 7) > 0.8) k = 'p'; if (y >= B - 1) k = y === B ? 'e' : 'f'; break;
    case 'beachcomber': if ((x + y) % 6 === 0 || (x - y + 600) % 6 === 0) k = 'q'; break;
    case 'emperorBloat': if (hs(Math.floor(x / 3), y) > 0.85 && y > 0) k = 'h'; break;
  }
  return k;
}
