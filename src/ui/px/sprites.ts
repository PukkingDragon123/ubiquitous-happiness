// v8i P10: the hand-authored pixel sprites of the ONE UI grid. Every frame, ornament, widget and HUD piece is a
// palette-indexed string map here (one character per UI pixel, '.' = clear, '_' = a fillable interior that the
// painter leaves clear), lit from the top left with 1 px ink outlines, in ONE shared nautical palette of 32 colours
// drawn from the game's ramps: driftwood, brass, sea glass, rope, coral, jelly pink and volt blue.
//
// Pure data (no DOM): src/ui/px/kit.ts turns these into canvases and draws them on the grid.

/** the shared UI palette: key -> colour */
export const PAL: Record<string, string> = {
  '0': '#0e0b12', // ink (outlines)
  '1': '#152029', // night boards (panel fill)
  '2': '#1e2f38', // lit board
  a: '#3a302e', b: '#574a43', c: '#7a6758', d: '#9c8870', e: '#bfa98a', f: '#e0d0b0', // driftwood, dark -> light
  u: '#f8efd8', // cream (text, highlights)
  g: '#4b2d12', h: '#82561a', i: '#bb8a2a', j: '#e6b84a', k: '#fff0b0', // brass
  l: '#0f2a33', m: '#1b4a52', n: '#2c7570', o: '#58a893', p: '#a6dcc2', // sea glass
  q: '#6b4b2b', r: '#a27c45', s: '#d4b373', // rope
  v: '#6b2030', w: '#b8443c', x: '#f08c66', // coral
  J: '#e03a44', // heart red (between brick 'w' and warm 'x')
  y: '#7a2448', z: '#d4507a', A: '#ff94ae', B: '#ffd6de', // jelly
  C: '#2a4c9a', D: '#6ab8ff', E: '#ffffff', // volt, white
  F: '#2e1f4a', G: '#6a3f96', H: '#b47ee0', // ink violet (the Ink Queen, mana)
};
/** named colours for code that draws next to the sprites */
export const COL = {
  ink: PAL['0'], night: PAL['1'], board: PAL['2'],
  wood0: PAL.a, wood1: PAL.b, wood2: PAL.c, wood3: PAL.d, wood4: PAL.e, bone: PAL.f, cream: PAL.u,
  brass0: PAL.g, brass1: PAL.h, brass2: PAL.i, brass3: PAL.j, brass4: PAL.k,
  sea0: PAL.l, sea1: PAL.m, sea2: PAL.n, sea3: PAL.o, sea4: PAL.p,
  rope0: PAL.q, rope1: PAL.r, rope2: PAL.s,
  coral0: PAL.v, coral1: PAL.w, coral2: PAL.x,
  jelly0: PAL.y, jelly1: PAL.z, jelly2: PAL.A, jelly3: PAL.B,
  volt0: PAL.C, volt1: PAL.D, white: PAL.E,
  /** the 1 px text drop shadow */
  shadow: '#0000008c',
} as const;

export interface SpriteDef { rows: string[]; w: number; h: number }
export interface NineDef extends SpriteDef { /** border thickness (corner size) */ b: number; /** content insets [l, t, r, b] */ pad: [number, number, number, number]; /** optional fill tile (tiled from the inner origin instead of the map's middle) */ fill?: SpriteDef }

const S = (...rows: string[]): SpriteDef => ({ rows, w: rows[0].length, h: rows.length });
const N = (b: number, pad: [number, number, number, number], ...rows: string[]): NineDef => ({ rows, w: rows[0].length, h: rows.length, b, pad });

// ------------------------------------------------------------------ 9-slice frames
// Each frame is drawn as a small picture: b x b corners, the middle columns / rows TILE along the edges (never
// stretched), the middle block tiles the fill. Hand details (lashings, shells, rivets) are placed over them by kit.ts.
export const NINE: Record<string, NineDef> = {
  /** the big driftwood panel: grained beams lit from the top left (a warm lit outline on the light side, ink on the shade), domed brass corner caps with a rivet; plank fill tile below */
  drift: N(7, [9, 9, 9, 9],
    '.00000.aaaaaaaaaaaaaaaa.00000.',
    '0kkkkj0fffffeffffffffef0kkkkj0',
    '0kjjjh0eedddeeeeeeedeee0kjjjh0',
    '0jjkih0ddddddddecbcdddd0jjkih0',
    '0jiigh0dcccdddddcbbcddc0jiigh0',
    '0hhhhg0cccbcccccccccbcc0hhhhg0',
    '.00000.0000000000000000.00000.',
    'aedddc011111111111111110dcccb0',
    'aedcdc011111111111111110dcbcb0',
    'aedcdc011111111111111110dcbcb0',
    'aedddc011111111111111110dcccb0',
    'aedddc011111111111111110dcccb0',
    'aeddcc011111111111111110dccbb0',
    'aeedcc011111111111111110dccbb0',
    'aedddc011111111111111110dcccb0',
    '.00000.0000000000000000.00000.',
    '0kkkkj0dddddcdddddddddd0kkkkj0',
    '0kjjjh0ccccccccbbcccccc0kjjjh0',
    '0jjkih0cbbccccccccccbbc0jjkih0',
    '0jiigh0ccccbbcccccccccc0jiigh0',
    '0hhhhg0bbbbbbbbbabbbbbb0hhhhg0',
    '.00000.0000000000000000.00000.',
  ),
  /** the same moulding round sea-glass boards */
  driftSea: N(7, [9, 9, 9, 9],
    '.00000.aaaaaaaaaaaaaaaa.00000.',
    '0kkkkj0fffffeffffffffef0kkkkj0',
    '0kjjjh0eedddeeeeeeedeee0kjjjh0',
    '0jjkih0ddddddddecbcdddd0jjkih0',
    '0jiigh0dcccdddddcbbcddc0jiigh0',
    '0hhhhg0cccbcccccccccbcc0hhhhg0',
    '.00000.0000000000000000.00000.',
    'aedddc0llllllllllllllll0dcccb0',
    'aedcdc0llllllllllllllll0dcbcb0',
    'aedcdc0llllllllllllllll0dcbcb0',
    'aedddc0llllllllllllllll0dcccb0',
    'aedddc0llllllllllllllll0dcccb0',
    'aeddcc0llllllllllllllll0dccbb0',
    'aeedcc0llllllllllllllll0dccbb0',
    'aedddc0llllllllllllllll0dcccb0',
    '.00000.0000000000000000.00000.',
    '0kkkkj0dddddcdddddddddd0kkkkj0',
    '0kjjjh0ccccccccbbcccccc0kjjjh0',
    '0jjkih0cbbccccccccccbbc0jjkih0',
    '0jiigh0ccccbbcccccccccc0jiigh0',
    '0hhhhg0bbbbbbbbbabbbbbb0hhhhg0',
    '.00000.0000000000000000.00000.',
  ),
  /** a rope-bound sea-glass card with brass rings at the corners (tooltips, sub-panels, speech) */
  card: N(5, [7, 6, 7, 6],
    '.000.' + '0000' + '.000.',
    '0kjh0' + 'srq0' + '0kjh0',
    '0j0h0' + '0srq' + '0j0h0',
    '0hhg0' + 'q0sr' + '0hhg0',
    '.000.' + '0000' + '.000.',
    '0s0q0' + 'llll' + '0r0q0',
    '0rs00' + 'llll' + '0qr00',
    '0qrs0' + 'llll' + '0qqr0',
    '00qr0' + 'llll' + '00qq0',
    '.000.' + '0000' + '.000.',
    '0kjh0' + 'rqq0' + '0kjh0',
    '0j0h0' + '0rqq' + '0j0h0',
    '0hhg0' + 'q0rq' + '0hhg0',
    '.000.' + '0000' + '.000.',
  ),
  /** a slimmer driftwood card (night boards): sub-panels, tags */
  slim: N(4, [6, 6, 6, 6],
    '.000' + '0000' + '000.',
    '0kfe' + 'ffef' + 'ekj0',
    '0fed' + 'eded' + 'dcb0',
    '0ed0' + '0000' + '0ba0',
    '0fd0' + '1111' + '0ba0',
    '0ed0' + '1112' + '0ba0',
    '0fd0' + '1111' + '0ba0',
    '0ed0' + '2111' + '0ba0',
    '0ed0' + '0000' + '0ba0',
    '0dcc' + 'cccb' + 'bba0',
    '0jbb' + 'abab' + 'aah0',
    '.000' + '0000' + '000.',
  ),
  /** a recessed sea-glass well (shadowed top / left wall, lit bottom / right lip) */
  well: N(3, [3, 3, 3, 3],
    '.00' + '0000' + '00.',
    '011' + '1111' + '110',
    '01l' + 'llll' + 'ln0',
    '01l' + 'llll' + 'ln0',
    '01l' + 'llll' + 'ln0',
    '01l' + 'llll' + 'ln0',
    '01l' + 'llll' + 'ln0',
    '01l' + 'llll' + 'ln0',
    '01n' + 'nnnn' + 'nn0',
    '.00' + '0000' + '00.',
  ),
  /** an item cubby: a dark recess with tiny brass rivets in its corners */
  slot: N(3, [2, 2, 2, 2],
    '.00' + '000000' + '00.',
    '0j1' + '111111' + '1j0',
    '01l' + 'llllll' + 'lm0',
    '01l' + 'llllll' + 'lm0',
    '01l' + 'llllll' + 'lm0',
    '01l' + 'llllll' + 'lm0',
    '01l' + 'llllll' + 'lm0',
    '01l' + 'llllll' + 'lm0',
    '01l' + 'llllll' + 'lm0',
    '01l' + 'llllll' + 'lm0',
    '0jm' + 'mmmmmm' + 'mj0',
    '.00' + '000000' + '00.',
  ),
  /** the cubby lit: a polished brass rim round a brighter glass floor (selected / hovered / drop target) */
  slotOn: N(3, [2, 2, 2, 2],
    '.00' + '000000' + '00.',
    '0kk' + 'kkkkkk' + 'kj0',
    '0km' + 'mmmmmm' + 'mi0',
    '0jm' + 'mmmmmm' + 'mi0',
    '0jm' + 'mmmmmm' + 'mi0',
    '0jm' + 'mmmmmm' + 'mi0',
    '0jm' + 'mmmmmm' + 'mi0',
    '0jm' + 'mmmmmm' + 'mi0',
    '0jm' + 'mmmmmm' + 'mi0',
    '0jm' + 'mmmmmm' + 'mh0',
    '0ji' + 'iiiiii' + 'ih0',
    '.00' + '000000' + '00.',
  ),
  /** a small brass-rimmed plate (name plates, keys) */
  plaque: N(4, [5, 4, 5, 4],
    '.000' + '0000' + '000.',
    '0kkk' + 'kkkk' + 'kkj0',
    '0kE0' + '0000' + '0Ei0',
    '0k02' + '2222' + '20i0',
    '0j01' + '1111' + '10h0',
    '0j01' + '1111' + '10h0',
    '0j01' + '1111' + '10h0',
    '0j01' + '1111' + '10h0',
    '0j01' + '1111' + '10h0',
    '0ji0' + '0000' + '0ih0',
    '0ihh' + 'hhhh' + 'hhg0',
    '.000' + '0000' + '000.',
  ),
};

// ------------------------------------------------------------------ ornaments (hand-placed details)
export const SPR: Record<string, SpriteDef> = {
  /** a rope lashing wrapped over a horizontal beam (placed over a panel's top edge) */
  lashH: S('.000.', '0ssr0', '0rqq0', '0ssr0', '0rqq0', '0ssr0', '0rqq0', '0ssr0', '0rqq0', '.000.'),
  /** a rope lashing over a vertical beam */
  lashV: S('.00000000.', '0srsrsrsr0', '0rqrqrqrq0', '0rqrqrqrq0', '.00000000.'),
  /** a brass rivet */
  rivet: S('.0.', '0k0', '.0.'),
  rivet2: S('.00.', '0kj0', '0jh0', '.00.'),
  /** a little scallop shell */
  shell: S('..000..', '.0ufu0.', '0ufufu0', '0fefef0', '0edede0', '.0dcd0.', '..000..'),
  /** a small starfish */
  star: S('...0...', '..0x0..', '000x000', '0xxwxx0', '.0www0.', '.0w0w0.', '.00.00.'),
  /** a sea-glass pebble */
  glass: S('.000.', '0pon0', '0onm0', '.000.'),
  /** a rope knot (the middle of a hanging rope, a divider's ends) */
  knot: S('.000.', '0srq0', '0rsr0', '0qrq0', '.000.'),
  /** sparkle glints, big and small */
  glint: S('..E..', '..k..', 'EkEkE', '..k..', '..E..'),
  glint1: S('.E.', 'EkE', '.E.'),
  /** bubbles */
  bubble: S('.ppp.', 'pE..p', 'p...p', 'p...o', '.ooo.'),
  bubble1: S('.p.', 'pEo', '.o.'),
  /** dust puffs (3 frames) */
  puff0: S('.ff.', 'feef', 'feed', '.dd.'),
  puff1: S('.e..e.', 'eddd.e', '.dccd.', 'e.cc..'),
  puff2: S('d....d', '..c...', '.c..c.', 'd...c.'),
  /** a splinter chip */
  chip: S('ec', 'cb'),
  /** the hover pointer: a brass pennant pointing right */
  pointer: S('00....', '0k0...', '0kj0..', '0kjj0.', '0kjjh0', '0jjh0.', '0jh0..', '0h0...', '00....'),
  /** arrows */
  arrowR: S('00...', '0j0..', '0kj0.', '0kjj0', '0jh0.', '0h0..', '00...'),
  arrowL: S('...00', '..0j0', '.0kj0', '0kjj0', '.0jh0', '..0h0', '...00'),
  arrowU: S('...0...', '..0k0..', '.0kjj0.', '0kjjjh0', '0000000'),
  arrowD: S('0000000', '0kjjjh0', '.0jjh0.', '..0h0..', '...0...'),
  /** a sea-glass tick and a coral cross */
  check: S('......00', '.....0p0', '00..0po0', '0p00po0.', '0oppo0..', '.0oo0...', '..00....'),
  cross: S('.00...00.', '0xx0.0xx0', '0xxx0xxw0', '.0xxxxw0.', '..0xxw0..', '.0xxwww0.', '0xxw0www0', '0ww0.0ww0', '.00...00.'),
  crossHot: S('.00...00.', '0BB0.0BB0', '0BBB0BBA0', '.0BBBBA0.', '..0BBA0..', '.0BBAAA0.', '0BBA0AAA0', '0AA0.0AA0', '.00...00.'),
  /** a brass toggle ring, off and on (a lit sea-glass gem in it) */
  ringOff: S('..00000..', '.00kkk00.', '00kj0ji00', '0kj0_0ih0', '0k0___0h0', '0kj0_0hh0', '00ii0hh00', '.00hhh00.', '..00000..'),
  ringOn: S('..00000..', '.00kkk00.', '00kj0ji00', '0kj0p0ih0', '0k0pEo0h0', '0kj0o0hh0', '00ii0hh00', '.00hhh00.', '..00000..'),
  /** the slider knob: a brass capstan */
  knob: S('.0000.', '0kkkj0', '0kjjh0', '0jjjh0', '0jjhh0', '0jhhh0', '0ihhg0', '.0000.'),
  knobHot: S('.0000.', '0kkkk0', '0kkkj0', '0kjjj0', '0kjjj0', '0jjjh0', '0jhhh0', '.0000.'),
  /** a rope track tile (sliders, dividers: 4 px period) */
  rope: S('0000', 'srq0', '0srq', 'q0sr', '0000'),
  /** encounter pips on the area sign */
  pipOff: S('..0..', '.0m0.', '0mlm0', '.0l0.', '..0..'),
  pipOn: S('..0..', '.0p0.', '0pEo0', '.0o0.', '..0..'),
  pipGold: S('..0..', '.0k0.', '0kEj0', '.0h0.', '..0..'),
  /** the boss's mark: a little skull; dimmed once beaten */
  skull: S('.00000.', '0uuuuf0', '0v0u0v0', '0uufuf0', '.0fff0.', '.0f0f0.', '..000..'),
  skullDim: S('.00000.', '0cccdb0', '0a0c0a0', '0ccbcb0', '.0bbb0.', '.0b0b0.', '..000..'),
  /** the rope home: a coil of rope */
  ropeRing: S('.00000.', '0srrrq0', '0r000q0', '0r0.0q0', '0r000q0', '0qqqqq0', '.00000.'),
  /** pearls (the clam's charges): full and an empty socket */
  pearl: S('.000.', '0Euf0', '0uuf0', '0ffd0', '.000.'),
  pearlOff: S('.000.', '01110', '01120', '01220', '.000.'),
  /** currency glyphs for the floating pickup counts */
  gPearl: S('.000.', '0Euf0', '0uuf0', '0ffd0', '.000.'),
  gKey: S('.000.....', '0kj0.....', '0j0h00000', '0jh0jjjh0', '.00000h00', '.....0.0.'),
  gBomb: S('....0s', '...0.0', '.0000.', '0nmm10', '0m1110', '0m1110', '.0000.'),
  gBag: S('..000..', '.0sr0..', '0rqqr0.', '0rsrq0.', '0rrqq0.', '.00000.'),
  /** the heal key's little frame corners */
  dot: S('0'),
};

// the panels' plank fill: two 12 px boards with staggered butt joints, a knot and sparse grain (no stripes)
export const BOARDS: SpriteDef = { rows: [
  '22222222222222222222022222222222',
  '11111111111111111111021111111111',
  '11111111111111111111021111111111',
  '11111111111111111111021111111111',
  '11122221111111111111021111111111',
  '11111111111112111111021111111111',
  '11111111111111111111021111111111',
  '11111111122111111111021111111111',
  '11111111111111111111021111222111',
  '11111111111111111111021111111111',
  '11111111111111111111021111111111',
  '00000000000000000000000000000000',
  '22222202222222222222222222222222',
  '11111102111111111111111111111111',
  '11111102111111111111111111111111',
  '11111102111111111111111111111111',
  '11111102111122221111111111111111',
  '11111102111111111111111111111111',
  '11111102111111112011111111111221',
  '11111102111111120021111111111111',
  '11111102111111112211112222111111',
  '11221102111111111111111111111111',
  '11111102111111111111111111111111',
  '00000000000000000000000000000000',
], w: 32, h: 24 };
NINE.drift.fill = BOARDS;
/** a sign plank: the driftwood frame round warm wood boards (carved signs) */
NINE.plank = { ...NINE.drift, fill: { ...BOARDS, rows: BOARDS.rows.map((r) => r.replace(/0/g, 'b').replace(/1/g, 'd').replace(/2/g, 'c')) } };
NINE.driftSea.fill = { ...BOARDS, rows: BOARDS.rows.map((r) => r.replace(/1/g, 'l').replace(/2/g, 'm')) };

// ------------------------------------------------------------------ the HUD: hearts
/**
 * one HEART per mask (13 x 12), lit from the top left: a hue-shifted red ramp (wine 'v' -> brick 'w' -> heart red
 * 'J' -> warm 'x' -> blush 'B') with a white glint, a 1 px ink outline. HEART_BIG (15 x 13) is the beat frame.
 */
export const HEART = S(
  '..000...000..',
  '.0xxJ0.0xJJ0.',
  '0xEBJJ0xJJJw0',
  '0xBJJJJJJJJw0',
  '0xJJJJJJJJJw0',
  '0JJJJJJJJJww0',
  '.0JJJJJJJwv0.',
  '..0JJJJJwv0..',
  '...0JJJwv0...',
  '....0Jwv0....',
  '.....0v0.....',
  '......0......',
);
export const HEART_BIG = S(
  '..0000...0000..',
  '.0xxxJ0.0xxJJ0.',
  '0xEBJJJ0xJJJJw0',
  '0xBJJJJJJJJJJw0',
  '0xJJJJJJJJJJJw0',
  '0JJJJJJJJJJJww0',
  '.0JJJJJJJJJww0.',
  '..0JJJJJJJwv0..',
  '...0JJJJJwv0...',
  '....0JJJwv0....',
  '.....0Jwv0.....',
  '......0v0......',
  '.......0.......',
);
/** the crack across a breaking heart (ink over the HEART frame; the two halves split along it) */
export const HEART_CRACK: [number, number][] = [[6, 2], [5, 3], [6, 4], [7, 5], [6, 6], [6, 7], [5, 8], [6, 9]];
/** remaps: an empty heart container (dark violet glass), the white hit flash, the low-HP blush */
export const HEART_EMPTY: Record<string, string> = { x: 'G', E: 'G', B: 'F', J: 'F', w: 'F', v: 'F' };
export const HEART_WHITE: Record<string, string> = { x: 'E', E: 'E', B: 'E', J: 'E', w: 'B', v: 'B' };

// ------------------------------------------------------------------ the HUD: energy coil
/** the coil tube's repeating section (6 px): '_' is the glass interior where the charge and lightning show; the
 *  brass winding runs over it diagonally */
export const COIL_TILE = S(
  '00000000',
  '____0kh_',
  '___0kh__',
  '__0kh___',
  '_0kh____',
  '0kh_____',
  'kh_____0',
  '00000000',
);
export const COIL_CAPL = S(
  '.0000.',
  '0kkkj0',
  '0kjjh0',
  '0kE0h0',
  '0j00g0',
  '0jjhh0',
  '0jhhg0',
  '.0000.',
);
export const COIL_CAPR = S(
  '.0000.',
  '0kkkj0',
  '0kjjh0',
  '0k0Eh0',
  '0j00g0',
  '0jjhh0',
  '0jhhg0',
  '.0000.',
);
/** sprite lightning inside the coil (3 frames, 12 px tileable, 6 tall: rows map onto the tube's interior) */
export const BOLT = [
  S('..D.............', '.DEED.....D....D', 'EEDDE....EE..DEE', '.D..DEDDE..EDE..', '.....DEE...DED..', '.......D....D...'),
  S('........D.......', '..D....DEED.....', 'DEED...E.DE.D..D', 'EDDED.E...DEEDDE', '....EED....DDEED', '....DD.......DD.'),
  S('...........DD..D', 'ED..DD....DEEDDE', '.E.DEED..DED.EED', '.DEEDDE..ED..DD.', '...D..DEED......', '........D.......'),
];

// ------------------------------------------------------------------ the HUD: heal clam
export const CLAM_SHUT = S(
  '...............',
  '...............',
  '.....00000.....',
  '...00ffffe00...',
  '..0ffdfeecdd0..',
  '.0ffdfedeecdd0.',
  '0feedeededcdcc0',
  '0eeddcdcdcdccb0',
  '000000000000000',
  '0ddddcddddcdcb0',
  '.0bcccbcccbcb0.',
  '..00000000000..',
);
export const CLAM_OPEN = S(
  '.....00000.....',
  '...00ffffe00...',
  '..0ffdfeecdd0..',
  '.0ffdfedeecdd0.',
  '0eeddcdcdcdccb0',
  '000000000000000',
  '0yzAAzuEfzAAzy0',
  '0yyzzzfuezzzyy0',
  '0ddddcddddcdcb0',
  '.0bcccbcccbcb0.',
  '..00000000000..',
  '...............',
);

// ------------------------------------------------------------------ the HUD: ability medallion (brass porthole)
export const MEDAL = S(
  '........000000........',
  '.....000kkkkkk000.....',
  '....00kkkkEkkkjj00....',
  '...0kkkj000000jjjj0...',
  '..0kkj00______00jii0..',
  '.00kj00________00ii00.',
  '.0kk00__________00ii0.',
  '.0kj0____________0hh0.',
  '0kk0______________0hh0',
  '0kk0______________0hh0',
  '0kE0______________0hg0',
  '0kj0______________0hh0',
  '0kk0______________0hh0',
  '0kk0______________0hh0',
  '.0jj0____________0hh0.',
  '.0jj00__________00hh0.',
  '.00jj00________00hh00.',
  '..0jii00______00hhh0..',
  '...0iiih000000hhhh0...',
  '....00ihhhhghhhh00....',
  '.....000hhhhhh000.....',
  '........000000........',
);

/** decode a sprite's rows into palette keys (null = clear, '_' = interior) */
export function cellAt(d: SpriteDef, x: number, y: number): string | null {
  const ch = d.rows[y]?.[x];
  return !ch || ch === '.' ? null : ch;
}

/** check every sprite is rectangular and uses palette keys (dev aid) */
export function validate(): string[] {
  const bad: string[] = [];
  const all: [string, SpriteDef][] = [...Object.entries(NINE), ...Object.entries(SPR), ['HEART', HEART], ['HEART_BIG', HEART_BIG], ['COIL_TILE', COIL_TILE], ['COIL_CAPL', COIL_CAPL], ['COIL_CAPR', COIL_CAPR], ['CLAM_SHUT', CLAM_SHUT], ['CLAM_OPEN', CLAM_OPEN], ['MEDAL', MEDAL], ...BOLT.map((b, i) => ['BOLT' + i, b] as [string, SpriteDef])];
  for (const [n, d] of all) {
    d.rows.forEach((r, i) => { if (r.length !== d.w) bad.push(`${n} row ${i}: ${r.length} != ${d.w}`); for (const ch of r) if (ch !== '.' && ch !== '_' && !(ch in PAL)) bad.push(`${n} row ${i}: bad key ${ch}`); });
    const nd = d as NineDef;
    if (nd.b && (d.w - 2 * nd.b <= 0 || d.h - 2 * nd.b <= 0)) bad.push(`${n}: no middle`);
  }
  return bad;
}
