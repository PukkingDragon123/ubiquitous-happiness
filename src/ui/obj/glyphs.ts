// v8g I10 GLYPHS: the small hand-authored pixel icons (stats, currencies, pickups), drawn in the same language as the
// forged item icons (src/backpack/iconForge.ts): every pixel placed by hand from the hue-shifted ramps in
// src/backpack/ramps.ts (warm lights, cool shadows), then a 1 px SELECTIVE outline computed around the silhouette:
// on the lit top/left it is the material's own core shadow toward plum ink, on the shadow bottom/right the material's
// darkest tone deeper still. Never pure black, no blur, no dither. 10-12 px of art, 12-14 px with the outline.
//
//   glyph('hp')                    the canvas (cached), 1 texel per UI px: draw at integer scales only
//   statGlyph('+0.4 Speed')        the glyph name for a stat line ('other' when nothing matches)
//
// Row legend: '.' empty; '1'-'5' ramp A tones (dark -> shine); 'k' ramp A outline tone; 'w' pure white glint;
// 'a'-'e' ramp B tones 1-5; 'p'-'t' ramp C tones 1-5.
import { R, type RampName } from '../../backpack/ramps';
import type { RGB } from '../../gfx/px';

interface GlyphDef { A: RampName; B?: RampName; C?: RampName; rows: string[] }

export const GLYPHS = {
  // a pink heart (health)
  hp: { A: 'pink', B: 'white', rows: [
    '.454...343.',
    '45w54.44432',
    '45544444332',
    '44444443332',
    '.344443332.',
    '..3333322..',
    '...33222...',
    '....221....',
    '.....1.....',
  ] },
  // a blue fish darting (speed, dash)
  speed: { A: 'blue', B: 'white', rows: [
    '......3443..',
    '2...34455543',
    '32.344455k54',
    '333444455443',
    '232333444443',
    '2...2333333.',
    '......2222..',
  ] },
  // a toothpick sword (blade reach / swing)
  sword: { A: 'steel', B: 'brass', rows: [
    '..........45',
    '.........453',
    '........453.',
    '.......453..',
    '......453...',
    '.....453....',
    '..d.453.....',
    '...d53......',
    '...cd.......',
    '..cb.d......',
    '.cb.........',
    'bb..........',
  ] },
  // scissors (line cut)
  cut: { A: 'steel', B: 'red', rows: [
    '45.......54.',
    '.45.....43..',
    '..45...43...',
    '...45.43....',
    '....432.....',
    '....3.3.....',
    '..dc...cd...',
    '.d..c.c..d..',
    '.c..b.b..c..',
    '..bb...bb...',
  ] },
  // a fish hook (struggle / reel)
  hook: { A: 'steel', B: 'red', rows: [
    '....444.....',
    '....4.4.....',
    '.....43.....',
    '.....43.....',
    '.....43.....',
    '4....43.....',
    '54...43.....',
    '.43..43.....',
    '..433432....',
    '...3322.....',
  ] },
  // a pressure gauge, the needle up
  pressure: { A: 'brass', B: 'paper', C: 'red', rows: [
    '...3443...',
    '.34eded43.',
    '.3deeeer3.',
    '3eeeeeree2',
    '4deeereed2',
    '3eeekeeee2',
    '3eeeeeeee2',
    '.2deeeed2.',
    '..2dddd2..',
    '...2222...',
  ] },
  // a four-leaf sea clover (luck)
  luck: { A: 'lime', B: 'white', rows: [
    '..553.553..',
    '.544435443.',
    '.544354443.',
    '.343233332.',
    '..3533553..',
    '.554354443.',
    '.544354443.',
    '.344334442.',
    '..332.332..',
    '......2....',
    '......32...',
  ] },
  // a horseshoe magnet (pull)
  pull: { A: 'red', B: 'steel', rows: [
    '...345543...',
    '.3455555543.',
    '3455....4432',
    '3454....4332',
    '3443....3332',
    '3443....3322',
    'eddc....eddc',
    'dccb....dccb',
  ] },
  // a scallop shield (armour)
  armor: { A: 'shell', B: 'white', rows: [
    '...34543...',
    '.345454543.',
    '35454545432',
    '34545454532',
    '34545454322',
    '.344444332.',
    '..3434332..',
    '...33332...',
    '..2333222..',
    '....222....',
  ] },
  // a mana drop (spells)
  mana: { A: 'mana', B: 'white', rows: [
    '.....4.....',
    '....454....',
    '...45543...',
    '..455w443..',
    '.445554433.',
    '.445544433.',
    '.444444332.',
    '.344443322.',
    '..3333222..',
    '...22221...',
  ] },
  // a crab claw (summons)
  summon: { A: 'orange', B: 'white', rows: [
    '..344.....',
    '.35543....',
    '.3543..43.',
    '.344...443',
    '.3443.4432',
    '..34444432',
    '..3444432.',
    '...34332..',
    '...3322...',
    '..332.....',
    '.22.......',
  ] },
  // a brass gear (gadgets)
  gadget: { A: 'brass', B: 'darkwood', rows: [
    '....44.....',
    '.4.4554.4..',
    '..4455433..',
    '.4553bb44..',
    '4453b..b432',
    '.453b..b432',
    '.443.bb3432',
    '..3443332..',
    '.3.3332.3..',
    '....22.....',
  ] },
  // a gold star (crit)
  crit: { A: 'gold', B: 'white', rows: [
    '.....4.....',
    '.....5.....',
    '....454....',
    '44455w54443',
    '.345554443.',
    '..3554443..',
    '..3444433..',
    '.3443.3443.',
    '.432...332.',
    '.2.......2.',
  ] },
  // an hourglass (haste)
  haste: { A: 'brass', B: 'sand', rows: [
    '34444444443',
    '.2eeeeeed2.',
    '..2eeeed2..',
    '...2ed2....',
    '....2c2....',
    '...2.c.2...',
    '..2..d..2..',
    '.2.ddedd.2.',
    '34444444443',
    '.2222222222',
  ] },
  // a grinning venom drop (poison)
  poison: { A: 'venom', B: 'white', rows: [
    '.....4.....',
    '....454....',
    '...45543...',
    '..455w443..',
    '.445554433.',
    '.441541433.',
    '.444444332.',
    '.344113322.',
    '..3333222..',
    '...22221...',
  ] },
  // a cut aqua gem (anything else)
  other: { A: 'aqua', B: 'white', rows: [
    '.....4.....',
    '....454....',
    '...45w43...',
    '..4554443..',
    '.455444433.',
    '..3443332..',
    '...33322...',
    '....322....',
    '.....2.....',
  ] },
  // a pearl (currency)
  pearl: { A: 'pearl', B: 'pink', rows: [
    '...3443...',
    '..45w543..',
    '.45554433.',
    '.45544433.',
    '.44444332.',
    '.34443cb2.',
    '..33cbb2..',
    '...2222...',
  ] },
  // a gold key
  key: { A: 'gold', B: 'white', rows: [
    '..3443......',
    '.45.343.....',
    '.4...43.....',
    '.43.343.....',
    '..3443......',
    '...43.......',
    '...43.......',
    '...4332.....',
    '...43.......',
    '...4332.....',
    '...32.......',
  ] },
  // a bomb, fuse lit
  bomb: { A: 'black', B: 'orange', C: 'rope', rows: [
    '.......e.d.',
    '......r.e..',
    '.....r.....',
    '...3443....',
    '..354433...',
    '.35w44333..',
    '.35443332..',
    '.34433322..',
    '.33333222..',
    '..333222...',
    '...2221....',
  ] },
  // a potion flask
  flask: { A: 'lime', B: 'glass', C: 'cork', rows: [
    '...rssr...',
    '...qrrq...',
    '...deed...',
    '...deed...',
    '..d4554d..',
    '.d44w543d.',
    '.d455443d.',
    '.d444333d.',
    '.d333322d.',
    '..dddddd..',
  ] },
  // a gold doubloon
  coin: { A: 'gold', B: 'darkwood', rows: [
    '...34443...',
    '.345555443.',
    '.452222243.',
    '34525552433',
    '34524442432',
    '34524442332',
    '.342222232.',
    '.233333322.',
    '...22222...',
  ] },
  // a lightning bolt (energy)
  energy: { A: 'yellow', B: 'white', rows: [
    '......445.',
    '.....454..',
    '....454...',
    '...4544...',
    '..4555444.',
    '.3444443..',
    '....443...',
    '...443....',
    '..432.....',
    '.32.......',
  ] },
} satisfies Record<string, GlyphDef>;
export type GlyphName = keyof typeof GLYPHS;

/** stat label -> glyph */
const STAT_GLYPH: [RegExp, GlyphName][] = [
  [/HP|Heal/i, 'hp'], [/Speed|Accel|Dash/i, 'speed'], [/Sword|Reach|Swing/i, 'sword'], [/Line Cut/i, 'cut'], [/Struggle|Reel/i, 'hook'],
  [/Pressure/i, 'pressure'], [/Luck/i, 'luck'], [/Pull/i, 'pull'], [/Armor|Armour/i, 'armor'], [/Mana|Spell/i, 'mana'], [/Summon/i, 'summon'],
  [/Gadget/i, 'gadget'], [/Crit/i, 'crit'], [/Haste/i, 'haste'], [/Poison/i, 'poison'], [/Energy|Stamina/i, 'energy'],
];
export function statGlyph(label: string): GlyphName {
  return STAT_GLYPH.find(([re]) => re.test(label))?.[1] ?? 'other';
}

const INK: RGB = [0x25, 0x14, 0x1f];
const mix = (a: RGB, b: RGB, t: number): RGB => [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
const cache = new Map<string, HTMLCanvasElement>();

/** the glyph as a canvas (art + 1 px selective outline), cached */
export function glyph(name: GlyphName | string, o: { outline?: boolean } = {}): HTMLCanvasElement {
  const outline = o.outline ?? true;
  const key = `${name}|${outline}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const d: GlyphDef = (GLYPHS as Record<string, GlyphDef>)[name] ?? GLYPHS.other;
  const pad = outline ? 1 : 0;
  const w = d.rows[0].length, h = d.rows.length, W = w + pad * 2, H = h + pad * 2;
  const col: (RGB | null)[] = new Array(W * H).fill(null), mat: (RampName | null)[] = new Array(W * H).fill(null);
  d.rows.forEach((row, y) => {
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      let c: RGB | null = null, m: RampName = d.A;
      if (ch >= '1' && ch <= '5') c = R[d.A][+ch];
      else if (ch === 'k') c = R[d.A][0];
      else if (ch === 'w') c = [255, 255, 255];
      else if (ch >= 'a' && ch <= 'e') { m = d.B ?? d.A; c = R[m][ch.charCodeAt(0) - 96]; }
      else if (ch >= 'p' && ch <= 't') { m = d.C ?? d.A; c = R[m][ch.charCodeAt(0) - 111]; }
      if (c) { const i = (y + pad) * W + x + pad; col[i] = c; mat[i] = m; }
    }
  });
  const px = col.slice();
  if (outline) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (col[i]) continue;
      // the solid neighbour that casts this outline pixel; a neighbour up / left means this pixel is on the shadow side
      let src = -1, shade = false;
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H || !col[yy * W + xx]) continue;
        if (src < 0) src = yy * W + xx;
        if (dx < 0 || dy < 0) { shade = true; src = yy * W + xx; }
      }
      if (src < 0) continue;
      const r = R[mat[src] ?? d.A];
      px[i] = shade ? mix(r[0], INK, 0.55) : mix(r[1], INK, 0.42);
    }
  }
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d')!;
  const img = x.createImageData(W, H);
  px.forEach((p, i) => { if (p) { img.data[i * 4] = p[0]; img.data[i * 4 + 1] = p[1]; img.data[i * 4 + 2] = p[2]; img.data[i * 4 + 3] = 255; } });
  x.putImageData(img, 0, 0);
  cache.set(key, c);
  return c;
}
