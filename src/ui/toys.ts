// UI toys (v8c): little sea critters living ON the UI that you can play with. They never take input from a real
// widget (they only answer a press that no button / slot / menu word claimed this frame, checked in PixelUI.end()
// after every widget has run) and they are cheap: a handful of cached sprites, a few fillRects per kelp strand.
//
//   - a HERMIT CRAB climbs up and down the side of a panel frame; click / tap it and it is KICKED off: it squishes,
//     tumbles away in quarter turns with a splash, then later scuttles back in from the screen edge and climbs again
//   - a SNAIL crawls slowly along a frame's top edge; poke it and it pulls into its shell for a while
//   - a STARFISH creeps along a frame's bottom edge; poke it and it flips over (its orange underside, tube feet), hops,
//     then flips back
//   - BARNACLES on the wood pop open when clicked (a flick of feathery cirri and a bubble), then grow back
//   - a small FISH peeks out from behind a panel; when the cursor comes close it darts away, and later peeks again
//   - KELP strands at a panel's foot sway, and swing when the cursor brushes through them
//   - BUBBLES rise off panel tops: touch / click one and it pops
//
// Panels register PERCHES (PixelUI.panel() does it for big plank / dark frames; the HUD and the title add their own
// with ui.perch()); each frame the toys are laid out on the perches seen this frame. ui.toys.level: 1 = all, ~0.3 =
// sparse (combat: the crab and barnacles only, fewer bubbles), 0 = none.
import type { PixelUI } from './pixel/ui';
import { bubbleArt } from './pixel/skins';
import { audio } from '../audio/audio';

export type ToyKind = 'crab' | 'snail' | 'star' | 'barnacles' | 'fish' | 'kelp' | 'bubbles';
export interface Perch { key: string; x: number; y: number; w: number; h: number; toys?: ToyKind[]; seen: number; auto: boolean }

// ------------------------------------------------------------------ sprites (1 texel per UI px, auto ink outline)
type Pal = Record<string, string>;
const INK = '#1a0b16';
const sprCache = new Map<string, HTMLCanvasElement>();
/** paint letter rows (palette, '.' clear) with a 1 px ink outline round the shape (8-neighbour) and a soft 1 px
 *  shadow down-right: the inked, hand-drawn look of the kit's decals */
function paint(key: string, rows: string[], pal: Pal, o: { outline?: boolean } = {}): HTMLCanvasElement {
  const hit = sprCache.get(key); if (hit) return hit;
  const w = Math.max(...rows.map((r) => r.length)), h = rows.length, P = 1;
  const W = w + P * 2 + 1, H = h + P * 2 + 1;
  const on = (x: number, y: number) => { const ch = rows[y - P]?.[x - P]; return !!ch && ch !== '.' && !!pal[ch]; };
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!;
  const put = (x: number, y: number, col: string, a = 1) => { c.globalAlpha = a; c.fillStyle = col; c.fillRect(x, y, 1, 1); };
  const edge = (x: number, y: number) => !on(x, y) && [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]].some(([dx, dy]) => on(x + dx, y + dy));
  const solid = (x: number, y: number) => on(x, y) || (o.outline !== false && edge(x, y));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!solid(x, y) && solid(x - 1, y - 1)) put(x, y, '#000000', 0.28);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (on(x, y)) put(x, y, pal[rows[y - P][x - P]]);
    else if (o.outline !== false && edge(x, y)) put(x, y, INK);
  }
  c.globalAlpha = 1;
  sprCache.set(key, cv);
  return cv;
}
/** a canvas turned by quarter turns (pixel exact), cached */
function turn(key: string, cv: HTMLCanvasElement, q: number): HTMLCanvasElement {
  q = ((q % 4) + 4) % 4;
  if (!q) return cv;
  const k = key + '@' + q, hit = sprCache.get(k); if (hit) return hit;
  const o = document.createElement('canvas');
  o.width = q % 2 ? cv.height : cv.width; o.height = q % 2 ? cv.width : cv.height;
  const c = o.getContext('2d')!; c.imageSmoothingEnabled = false;
  c.translate(o.width / 2, o.height / 2); c.rotate((q * Math.PI) / 2); c.drawImage(cv, -cv.width / 2, -cv.height / 2);
  sprCache.set(k, o);
  return o;
}

// the hermit crab, top-down, heading up (two leg frames): a coral-red crab under a cream whelk shell with a pink lip
const CRAB_PAL: Pal = {
  w: '#ffffff', e: '#140a10', c: '#ffc29a', C: '#ff6a3c', o: '#ff9c6a', r: '#e8402e', R: '#a8202a', l: '#c8302a',
  p: '#ff8eb0', S: '#fff4d0', s: '#f8c47a', d: '#d8843c', D: '#8a4422',
};
const CRAB_TOP = ['..w.......w..', '..e.......e..', '...e.....e...', '.cC.orrro.Cc.', 'cCCCrrrrrCCCc', '.CC.rRRRr.CC.'];
const CRAB_TAIL = ['...dsdssdD...', '....dddDD....', '.....DDD.....'];
const CRAB_A = [...CRAB_TOP, 'l...pSSSp...l', '.l.pSSsssp.l.', 'l..SSsDDsd..l', '.l.SsDssDd.l.', 'l..sdsDDsd..l', ...CRAB_TAIL];
const CRAB_B = [...CRAB_TOP, '.l..pSSSp..l.', 'l..pSSsssp..l', '.l.SSsDDsd.l.', 'l..SsDssDd..l', '.l.sdsDDsd.l.', ...CRAB_TAIL];
/** claws up (a wave / a fright) */
const CRAB_WAVE = ['C.w.......w.C', 'CCe.......eCC', '.Cce.....ecC.', '..c.orrro.c..', '....rrrrr....', '....rRRRr....', ...CRAB_A.slice(6)];
const crabArt = (f: 'a' | 'b' | 'wave') => paint('crab' + f, f === 'a' ? CRAB_A : f === 'b' ? CRAB_B : CRAB_WAVE, CRAB_PAL);

// the snail, side view, crawling right; in its shell (retracted)
const SNAIL_PAL: Pal = { S: '#fff2b8', s: '#f4b440', d: '#c86a1a', D: '#6e3210', b: '#c4d8a0', B: '#7e9064', t: '#a6ba84', e: '#140a10' };
const SNAIL = ['...DDDD.....', '..DsSSsD....', '.DsSddSsD..e', '.DSdDDdSD.te', '.DsdSSdsD.t.', '.DDsddsDDbt.', 'bbbbbbbbbbbb', '.BBBBBBBBBB.'];
const SNAIL_IN = SNAIL.map((r) => r.replace(/[bBte]/g, '.'));
// the starfish (top-down) and its underside
const STAR = ['.....O.....', '....oOo....', '....oOo....', 'OoooOOOoooO', '.oOOOyOOOo.', '..oOOOOOo..', '..oOOoOOo..', '.oOo...oOo.', '.oO.....Oo.', 'oO.......Oo', 'o.........o'];
const STAR_PAL: Pal = { O: '#ff6a2a', o: '#ffae5a', y: '#ffe27a' };
const STAR_UNDER: Pal = { O: '#ffcf9a', o: '#fff0d4', y: '#d8402a' };
// barnacles: closed, open (cirri out), popped (an empty crater)
const BARN_PAL: Pal = { W: '#f6f2e2', g: '#c8bca6', G: '#857868', k: '#1c1418', f: '#ffcf9a', F: '#ff8a5a' };
const BARN = ['..WW..', '.WggW.', 'WgkkgW', 'WGggGW', 'GGGGGG'];
const BARN_OPEN = ['F.ff.F', '.fFFf.', 'WffffW', 'WGggGW', 'GGGGGG'];
const BARN_POP = ['......', '......', 'W.kk.W', 'WGkkGW', 'GGGGGG'];
// a blue tang, side view facing left
const FISH_PAL: Pal = { y: '#3a8cff', Y: '#16246e', w: '#c6e4ff', k: '#0c0a14', t: '#ffc22e', T: '#ffd23a', F: '#2a64d8' };
const FISH = ['....FFF....', '..yyyyyyt.T', '.ywkyYyYyTT', 'yyyyyYyYyTT', '.yyyyyyyyTT', '..wwwwwwt.T', '....FF.....'];
const FISH_BLINK = FISH.map((r, i) => (i === 2 ? r.replace('wk', 'yY') : r));

// ------------------------------------------------------------------ the toys
const R = (a: number, b: number) => a + Math.random() * (b - a);
const hashStr = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
interface Crab { st: 'climb' | 'rest' | 'kicked' | 'gone' | 'walk'; side: -1 | 1; u: number; to: number; t: number; x: number; y: number; vx: number; vy: number; spin: number; squish: number; wave: number; /** last drawn rect (UI px), for tests */ at?: [number, number, number, number] }
interface Snail { v: number; dir: 1 | -1; inT: number; wob: number }
interface Star { v: number; dir: 1 | -1; flipT: number; spin: number; hop: number }
interface Barn { pops: number[]; open: number[] }
interface Fish { st: 'peek' | 'dart' | 'away'; side: -1 | 0 | 1; v: number; e: number; t: number; dx: number; blink: number }
interface Kelp { ang: number[]; vel: number[]; side: -1 | 1 }
interface Bub { x: number; y: number; r: number; t: number; life: number; ph: number; pop: number }
interface ToySet { crab?: Crab; snail?: Snail; star?: Star; barn?: Barn; fish?: Fish; kelp?: Kelp[]; nextBub?: number }

export class UiToys {
  /** 1 = every toy, ~0.3 = sparse (combat), 0 = none */
  level = 1;
  private perches = new Map<string, Perch>();
  private sets = new Map<string, ToySet>();
  private bubs: Bub[] = [];
  private frame = 0;
  private pmx = -999; private pmy = -999;
  /** where each toy was drawn last frame (UI px), by '<perch>:<toy>' (tests / tutorials) */
  where = new Map<string, [number, number, number, number]>();

  /** a surface toys may live on this frame (UI px); `toys` lists which (default: chosen by size) */
  perch(key: string, x: number, y: number, w: number, h: number, toys?: ToyKind[]) {
    const p = this.perches.get(key);
    if (p) { p.x = x; p.y = y; p.w = w; p.h = h; p.toys = toys; p.seen = this.frame; p.auto = !toys; }
    else this.perches.set(key, { key, x, y, w, h, toys, seen: this.frame, auto: !toys });
  }

  /** the toys a perch gets: explicit, else by its rank among this frame's automatic perches (biggest first) */
  private kinds(p: Perch, rank: number): ToyKind[] {
    let k: ToyKind[] = p.toys ?? (rank === 0 ? ['crab', 'snail', 'barnacles', 'fish', 'kelp', 'bubbles'] : rank === 1 ? ['star', 'barnacles', 'bubbles'] : rank === 2 ? ['bubbles'] : []);
    if (this.level < 0.6) k = k.filter((q) => q === 'crab' || q === 'bubbles');
    if (p.toys) return k;
    // size gates: something to climb, a top edge to crawl along
    return k.filter((q) => (q === 'crab' ? p.h >= 60 : q === 'snail' || q === 'star' ? p.w >= 120 : q === 'kelp' ? p.h >= 50 : true));
  }

  /**
   * lay out, animate, hit-test and draw every toy. Called by PixelUI.end() after every widget ran: `free` is true when
   * no widget claimed this frame's press (a toy only takes an unclaimed press). Returns true if a toy took the press.
   */
  step(ui: PixelUI, dt: number, free: boolean, touch = false): boolean {
    const f = this.frame++;
    if (this.level <= 0 || !ui.deco) { this.prune(f); return false; }
    dt = Math.min(dt, 0.1);
    const live = [...this.perches.values()].filter((p) => p.seen === f);
    const autos = live.filter((p) => p.auto).sort((a, b) => b.w * b.h - a.w * a.h);
    let took = false;
    const press = free && ui.pressed && ui.inside;
    const pad = touch ? 6 : 3;
    const hitR = (x: number, y: number, w: number, h: number) => ui.mx >= x - pad && ui.my >= y - pad && ui.mx < x + w + pad && ui.my < y + h + pad;
    const mdx = this.pmx > -900 ? ui.mx - this.pmx : 0, mdy = this.pmy > -900 ? ui.my - this.pmy : 0;
    this.pmx = ui.mx; this.pmy = ui.my;
    let crabs = 0;
    for (const p of live) {
      const rank = p.auto ? autos.indexOf(p) : -1;
      const ks = this.kinds(p, rank);
      let s = this.sets.get(p.key);
      if (!s) { s = {}; this.sets.set(p.key, s); }
      const H = hashStr(p.key);
      // ---- kelp (drawn first: it grows behind the critters)
      if (ks.includes('kelp') && this.level >= 0.6) {
        if (!s.kelp) s.kelp = [0, 1].map((i) => ({ ang: Array(8).fill(0), vel: Array(8).fill(0), side: (i ? 1 : -1) as -1 | 1 }));
        for (const k of s.kelp) this.kelp(ui, p, k, dt, mdx, mdy, H);
      }
      // ---- barnacles on the bottom rail
      if (ks.includes('barnacles')) {
        s.barn ??= { pops: [0, 0, 0], open: [0, 0, 0] };
        const b = s.barn, bx = p.x + Math.min(30, Math.round(p.w * 0.18)) + (H % 9), by = p.y + p.h - 8;
        for (let i = 0; i < 3; i++) {
          const x = bx + i * 7 - (i === 2 ? 2 : 0), y = by - (i === 1 ? 2 : 0);
          b.pops[i] = Math.max(0, b.pops[i] - dt); b.open[i] = Math.max(0, b.open[i] - dt);
          const st = b.open[i] > 0 ? 'open' : b.pops[i] > 0 ? 'pop' : 'shut';
          const grow = b.pops[i] > 0 && b.pops[i] < 0.6 ? 1 - b.pops[i] / 0.6 : 1;
          const art = paint('barn' + st, st === 'open' ? BARN_OPEN : st === 'pop' ? BARN_POP : BARN, BARN_PAL);
          ui.img(art, x - 1, y - 1, { alpha: st === 'pop' && grow < 1 ? 0.6 + grow * 0.4 : 1 });
          this.where.set(`${p.key}:barn${i}:${st}`, [x, y, 6, 5]);
          if (st === 'shut' && hitR(x, y, 6, 5)) {
            ui.cursor = 'point';
            if (press && !took) {
              took = true; b.open[i] = 0.35; b.pops[i] = R(9, 15);
              audio.play('pop', { vol: 0.35, dry: true, rate: R(0.9, 1.3) });
              ui.bubble(x + 3, y - 1, { r: 2, vy: -26 }); ui.bubble(x + 1, y, { r: 1, vy: -18, delay: 0.1 });
            }
          }
        }
      }
      // ---- the snail on the top rail
      if (ks.includes('snail') && p.w >= 90) {
        s.snail ??= { v: 0.15 + (H % 50) / 100, dir: H % 2 ? 1 : -1, inT: 0, wob: 0 };
        const n = s.snail, lo = 14, hi = p.w - 42;
        if (n.inT > 0) n.inT -= dt;
        else { n.v += (n.dir * 2.6 * dt) / Math.max(1, hi - lo); if (n.v > 1) { n.v = 1; n.dir = -1; } if (n.v < 0) { n.v = 0; n.dir = 1; } }
        n.wob = Math.max(0, n.wob - dt * 3);
        const x = Math.round(p.x + lo + n.v * (hi - lo)), y = p.y - 5 + (n.inT > 0 ? 2 : 0);
        const art = paint(n.inT > 0 ? 'snailIn' : 'snail', n.inT > 0 ? SNAIL_IN : SNAIL, SNAIL_PAL);
        const jig = n.wob > 0 ? Math.round(Math.sin(n.wob * 30) * 1) : 0;
        ui.img(art, x - 1 + jig, y - 1, { flipX: n.dir < 0 });
        this.where.set(`${p.key}:snail`, [x, y, 12, 8]);
        if (hitR(x, y, 12, 8)) {
          ui.cursor = 'point';
          if (press && !took && n.inT <= 0) { took = true; n.inT = R(3, 5); n.wob = 1; audio.play('k_pluck1', { vol: 0.3, dry: true, rate: 0.7 }); audio.play('plop', { vol: 0.25, dry: true }); }
        }
      }
      // ---- the starfish on the bottom rail
      if (ks.includes('star') && p.w >= 90) {
        s.star ??= { v: 0.6 + (H % 30) / 100, dir: H % 3 ? -1 : 1, flipT: 0, spin: 0, hop: 0 };
        const st = s.star, lo = 50, hi = p.w - 24;
        if (st.flipT <= 0) { st.v += (st.dir * 0.8 * dt) / Math.max(1, hi - lo); if (st.v > 1) { st.v = 1; st.dir = -1; } if (st.v < 0) { st.v = 0; st.dir = 1; } }
        st.flipT = Math.max(0, st.flipT - dt); st.spin = Math.max(0, st.spin - dt * 4); st.hop = Math.max(0, st.hop - dt * 3);
        const under = st.flipT > 0.3 && st.flipT < 3.1;
        const art = paint(under ? 'starU' : 'star', STAR, under ? STAR_UNDER : STAR_PAL);
        const x = Math.round(p.x + lo + st.v * (hi - lo)), y = p.y + p.h - 12 - Math.round(Math.sin(st.hop * Math.PI) * 8);
        // the flip: squeezed thin through the turn (a paper-thin edge, then the other face)
        const sq = st.spin > 0 ? Math.max(0.15, Math.abs(Math.cos(st.spin * Math.PI))) : 1;
        const aw = Math.max(2, Math.round(art.width * sq));
        ui.img(art, x - 1 + Math.round((art.width - aw) / 2), y - 1, { w: aw, h: art.height });
        this.where.set(`${p.key}:star`, [x, y, 11, 11]);
        if (hitR(x, y, 11, 11)) {
          ui.cursor = 'point';
          if (press && !took && st.flipT <= 0) { took = true; st.flipT = 3.4; st.spin = 1; st.hop = 1; audio.play('squeak', { vol: 0.3, dry: true, rate: R(1, 1.3) }); }
        }
        if (st.flipT > 0 && st.flipT < 0.35 && st.spin <= 0) st.spin = 1;
      }
      // ---- the hermit crab up a side
      if (ks.includes('crab') && crabs < 2) { crabs++; s.crab ??= this.newCrab(p, H, ui.w); if (this.crab(ui, p, s.crab, dt, press && !took, hitR)) took = true; }
      // ---- the fish peeking from behind
      if (ks.includes('fish') && this.level >= 0.6) { s.fish ??= this.newFish(p, H); this.fish(ui, p, s.fish, dt); }
      // ---- bubbles off the top
      if (ks.includes('bubbles') && p.w >= 60) {
        s.nextBub ??= ui.t + R(0.5, 2.5);
        if (ui.t >= s.nextBub && this.bubs.length < 6) {
          s.nextBub = ui.t + R(2.2, 4.5) / Math.max(0.3, this.level);
          this.bubs.push({ x: p.x + R(16, p.w - 16), y: p.y + 2, r: Math.random() < 0.4 ? 3 : 2, t: 0, life: R(2.6, 4), ph: R(0, 6), pop: 0 });
        }
      }
    }
    // the free bubbles: rise, wobble, pop on a touch / click / brush of the cursor
    for (const b of this.bubs) {
      if (b.pop > 0) { b.pop += dt; continue; }
      b.t += dt; b.y -= (10 + b.r * 2) * dt; b.x += Math.sin(b.t * 3 + b.ph) * 5 * dt;
      const near = Math.hypot(ui.mx - b.x, ui.my - b.y) <= b.r + 2 + (pad > 3 ? 4 : 0);
      if (near && (Math.hypot(mdx, mdy) > 0.5 || (press && !took))) {
        if (press) took = true;
        b.pop = 0.001; audio.play(b.r > 2 ? 'bubble2' : 'bubble', { vol: 0.22, dry: true, rate: R(1.1, 1.5) });
      }
    }
    this.bubs = this.bubs.filter((b) => (b.pop > 0 ? b.pop < 0.22 : b.t < b.life && b.y > -8));
    for (const b of this.bubs) {
      if (b.pop > 0) {
        // the burst: a ring of droplets flying out
        const k = b.pop / 0.22, rr = b.r + 1 + k * 5;
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + b.ph; ui.fill(Math.round(b.x + Math.cos(a) * rr), Math.round(b.y + Math.sin(a) * rr), 1, 1, i % 2 ? '#ffffff' : '#bff0ff', 1 - k); }
        continue;
      }
      const a = Math.min(1, b.t * 3, (b.life - b.t) * 2);
      const art = bubbleArt(b.r);
      ui.img(art, Math.round(b.x - b.r), Math.round(b.y - b.r), { alpha: a });
    }
    this.prune(f);
    return took;
  }

  private prune(f: number) {
    if (f % 60) return;
    for (const [k, p] of this.perches) if (f - p.seen > 90) { this.perches.delete(k); this.sets.delete(k); }
  }

  // ---------------------------------------------------------------- crab
  private newCrab(p: Perch, h: number, uw: number): Crab {
    // it climbs the side that faces the middle of the screen (where it has room to be kicked across)
    const side: -1 | 1 = p.x + p.w / 2 < uw / 2 ? 1 : -1;
    return { st: 'climb', side, u: 10 + (h % 20), to: p.h * 0.5, t: 0, x: 0, y: 0, vx: 0, vy: 0, spin: 0, squish: 0, wave: 0 };
  }
  /** returns true when it took the press */
  private crab(ui: PixelUI, p: Perch, c: Crab, dt: number, press: boolean, hitR: (x: number, y: number, w: number, h: number) => boolean): boolean {
    c.t += dt; c.squish = Math.max(0, c.squish - dt);
    const SW = 15, SH = 16; // sprite canvas (13 x 14 + outline)
    const lo = 8, hi = Math.max(lo + 4, p.h - (c.side > 0 ? 30 : 16));
    const edgeX = c.side < 0 ? p.x + 1 : p.x + p.w - SW + 1;
    let took = false;
    if (c.st === 'climb') {
      const d = c.to - c.u, sp = 10;
      c.u += Math.sign(d) * Math.min(Math.abs(d), sp * dt);
      if (Math.abs(d) < 0.5) { c.st = 'rest'; c.t = 0; c.wave = Math.random() < 0.35 ? 1 : 0; }
    } else if (c.st === 'rest') {
      if (c.t > (c.wave ? 1.6 : 2.6)) { c.st = 'climb'; c.to = R(lo, hi); c.t = 0; c.wave = 0; }
    } else if (c.st === 'kicked') {
      c.vy += 420 * dt; c.x += c.vx * dt; c.y += c.vy * dt;
      c.spin += dt * 14;
      if (c.y > ui.h + 24 || c.x < -30 || c.x > ui.w + 30) { c.st = 'gone'; c.t = 0; c.to = R(4.5, 6.5); }
    } else if (c.st === 'gone') {
      if (c.t > c.to) {
        // back it comes, scuttling sideways in from the nearer screen edge along the panel's foot
        c.st = 'walk'; c.t = 0;
        c.side = p.x + p.w / 2 < ui.w / 2 ? 1 : -1;
        const fromR = p.x + p.w / 2 > ui.w / 2;
        c.x = fromR ? ui.w + 4 : -SW - 4;
        c.y = Math.min(ui.h - SH - 2, p.y + p.h - SH + 2);
      }
    } else if (c.st === 'walk') {
      const dx = edgeX - c.x, sp = 34;
      c.x += Math.sign(dx) * Math.min(Math.abs(dx), sp * dt);
      if (Math.abs(dx) < 0.5) { c.st = 'climb'; c.u = lo; c.to = R(lo + 10, hi); c.t = 0; audio.play('crab_click1', { vol: 0.2, dry: true, rate: 1.3 }); }
    }
    if (c.st === 'gone') return false;
    const moving = c.st === 'climb' || c.st === 'walk';
    const leg = moving && Math.floor(c.t * 9) % 2 ? 'b' : 'a';
    const f = c.st === 'kicked' || (c.st === 'rest' && c.wave && Math.floor(c.t * 4) % 2) ? 'wave' : leg;
    let art = crabArt(f as 'a' | 'b' | 'wave');
    let x: number, y: number;
    if (c.st === 'kicked') { art = turn('crab' + f, art, Math.floor(c.spin)); x = c.x; y = c.y; }
    else if (c.st === 'walk') { art = turn('crab' + f, art, c.x < edgeX ? 1 : 3); x = c.x; y = c.y; }
    else {
      // on the frame face, heading up or down the side (turned round to go down)
      const down = c.st === 'climb' && c.to > c.u + 0.5;
      art = turn('crab' + f, art, down ? 2 : 0);
      x = edgeX; y = p.y + p.h - SH - c.u + 4;
      // a little sideways shuffle as it climbs
      if (moving) x += Math.floor(c.t * 4.5) % 2;
    }
    x = Math.round(x); y = Math.round(y);
    c.at = [x, y, art.width, art.height];
    // the squish right after the kick: flattened wide for a moment
    if (c.squish > 0) {
      const k = c.squish / 0.14, w = Math.round(art.width * (1 + 0.45 * k)), h = Math.round(art.height * (1 - 0.4 * k));
      ui.img(art, x - Math.round((w - art.width) / 2), y + (art.height - h), { w, h });
    } else ui.img(art, x, y);
    if (c.st !== 'kicked' && hitR(x + 1, y + 1, art.width - 2, art.height - 2)) {
      ui.cursor = 'point';
      if (press) {
        took = true;
        c.st = 'kicked'; c.t = 0; c.squish = 0.14; c.spin = 0;
        c.x = x; c.y = y;
        c.vx = (c.side < 0 ? -1 : 1) * R(60, 95); c.vy = -R(120, 160);
        audio.play('squish1', { vol: 0.45, dry: true, rate: R(1.1, 1.35) });
        audio.play('crab_click1', { vol: 0.35, dry: true });
        audio.play('swish_a', { vol: 0.2, dry: true, rate: 1.4, delay: 0.05 });
        ui.splash(x + 7, y + 8, 5);
        for (let i = 0; i < 3; i++) ui.bubble(x + 3 + i * 4, y + 6, { r: 1 + (i % 2), vy: -20 - i * 6, delay: i * 0.04 });
      }
    }
    return took;
  }

  // ---------------------------------------------------------------- fish
  private newFish(p: Perch, h: number): Fish {
    return { st: 'away', side: h % 3 ? 1 : -1, v: 0.5, e: 0, t: R(0.5, 2), dx: 0, blink: 0 };
  }
  private fish(ui: PixelUI, p: Perch, f: Fish, dt: number) {
    // peek out of whichever side has room
    const roomR = ui.w - (p.x + p.w), roomL = p.x;
    if (f.st === 'away' && f.t <= 0) f.side = roomR > 26 && (roomL < 26 || f.side > 0) ? 1 : roomL > 26 ? -1 : 0;
    if (!f.side) return;
    const FW = 13, FH = 9;
    const ex = f.side > 0 ? p.x + p.w : p.x;
    const y = Math.round(p.y + 14 + f.v * Math.max(0, p.h - 34));
    f.blink = Math.max(0, f.blink - dt);
    if (f.st === 'away') {
      f.t -= dt;
      if (f.t <= 0) { f.st = 'peek'; f.e = 0; f.v = Math.random(); f.dx = 0; }
      return;
    }
    if (f.st === 'peek') {
      f.e = Math.min(7, f.e + dt * 5);
      if (Math.random() < dt * 0.4) f.blink = 0.15;
      // the cursor comes close: dart!
      const hx = ex + f.side * f.e, near = Math.hypot(ui.mx - hx, ui.my - (y + 4)) < 34;
      if (near && f.e > 2) { f.st = 'dart'; f.dx = f.e; audio.play('swish_b', { vol: 0.2, dry: true, rate: 1.6 }); ui.bubble(hx, y + 3, { r: 1, vy: -16 }); }
    } else if (f.st === 'dart') {
      f.dx += dt * 220;
      if (f.dx > 80) { f.st = 'away'; f.t = R(4, 7); return; }
      if (Math.random() < dt * 20) ui.bubble(ex + f.side * (f.dx - 8), y + 4 + R(-2, 2), { r: 1, vy: -10, life: 0.6 });
    }
    const out = f.st === 'dart' ? f.dx : f.e;
    const art = paint(f.blink > 0 ? 'fishB' : 'fish', f.blink > 0 ? FISH_BLINK : FISH, FISH_PAL);
    const bob = Math.round(Math.sin(ui.t * 2.4 + f.v * 6) * 1);
    // the fish is BEHIND the panel: only what sticks out past its edge is drawn
    const fx = f.side > 0 ? ex - FW + out : ex - out;
    const c = ui.ctx;
    c.save();
    c.beginPath();
    if (f.side > 0) c.rect(ex, 0, ui.w - ex, ui.h); else c.rect(0, 0, ex, ui.h);
    c.clip();
    ui.img(art, Math.round(fx), y + bob, { flipX: f.side > 0 });
    this.where.set(`${p.key}:fish`, [Math.round(f.side > 0 ? ex + out - 6 : ex - out), y + bob, 6, 9]);
    c.restore();
    void FH;
  }

  // ---------------------------------------------------------------- kelp
  private kelp(ui: PixelUI, p: Perch, k: Kelp, dt: number, mdx: number, mdy: number, H: number) {
    const n = Math.max(5, Math.min(8, Math.round(p.h / 16)));
    const L = 4;
    // rooted just outside the frame's foot, leaning out a little, growing up beside the panel's side
    const rx = k.side < 0 ? p.x - 3 : p.x + p.w + 2, ry = p.y + p.h - 2;
    if (rx < 2 || rx > ui.w - 3) return;
    const lean = -k.side * 0.12;
    // the spring: each joint swings back to its rest; the cursor moving through a joint pushes it
    let x = rx, y = ry;
    const pts: [number, number][] = [[x, y]];
    for (let i = 0; i < n; i++) {
      const sway = Math.sin(ui.t * 1.3 + i * 0.5 + (H % 7)) * 0.05;
      k.vel[i] += (-(k.ang[i]) * 30 - k.vel[i] * 3.2) * dt;
      k.ang[i] += k.vel[i] * dt;
      const a = lean + sway + k.ang.slice(0, i + 1).reduce((s, v) => s + v, 0);
      x += Math.sin(a) * L; y -= Math.cos(a) * L;
      pts.push([x, y]);
      if (Math.abs(ui.mx - x) < 4 && Math.abs(ui.my - y) < 5 && Math.abs(mdx) + Math.abs(mdy) > 0.3) {
        k.vel[i] += Math.max(-3, Math.min(3, mdx * 0.35)) * (0.6 + i / n);
      }
    }
    // the ink rim first, then the blade (lit left, shaded right), a midrib, little side blades every other joint
    const K = ['#0a2a10', '#1c5a18', '#2e8a22', '#56b830', '#9ae05a'];
    for (const pass of [0, 1]) for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      const steps = 4, w = i < pts.length - 1 ? 3 : 2;
      for (let s = 0; s < steps; s++) {
        const px = Math.round(x0 + ((x1 - x0) * s) / steps), py = Math.round(y0 + ((y1 - y0) * s) / steps);
        if (!pass) ui.fill(px - 2, py - 1, w + 2, 3, INK, 0.85);
        else { ui.fill(px - 1, py, 1, 1, K[3]); ui.fill(px, py, 1, 1, K[2]); if (w > 2) ui.fill(px + 1, py, 1, 1, K[1]); if (s === 0) ui.fill(px - 1, py, 1, 1, K[4]); }
      }
      if (pass && i % 2 === 0 && i < pts.length - 1) {
        const sd = i % 4 ? 1 : -1;
        ui.fill(Math.round(x1) + sd * 2, Math.round(y1) - 1, 2, 1, K[3]); ui.fill(Math.round(x1) + sd * 3, Math.round(y1) - 2, 1, 1, K[4]);
      }
    }
    // a gas bladder at the tip
    const [tx, ty] = pts[pts.length - 1];
    ui.fill(Math.round(tx) - 2, Math.round(ty) - 3, 4, 4, INK); ui.fill(Math.round(tx) - 1, Math.round(ty) - 2, 2, 2, '#e8c850'); ui.fill(Math.round(tx) - 1, Math.round(ty) - 2, 1, 1, '#fff2a0');
  }
}
