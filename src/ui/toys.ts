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
import { audio } from '../audio/audio';
import { uiSize } from './pixel/hd';
import { drawBlade, drawBladder, crabArt, snailArt, starArt, barnArt, fishArt, bubbleHD, CRAB_W, CRAB_H, SNAIL_W, SNAIL_H, STAR_S, BARN_S, FISH_W, FISH_H } from './critters';

export type ToyKind = 'crab' | 'snail' | 'star' | 'barnacles' | 'fish' | 'kelp' | 'bubbles';
export interface Perch { key: string; x: number; y: number; w: number; h: number; toys?: ToyKind[]; seen: number; auto: boolean }

const sprCache = new Map<string, HTMLCanvasElement>();
const INK = '#160a12';
/** a canvas turned by quarter turns (pixel exact), cached */
function turn(key: string, cv: HTMLCanvasElement, q: number): HTMLCanvasElement {
  q = ((q % 4) + 4) % 4;
  if (!q) return cv;
  const k = key + '@' + q, hit = sprCache.get(k); if (hit) return hit;
  const o = document.createElement('canvas');
  o.width = q % 2 ? cv.height : cv.width; o.height = q % 2 ? cv.width : cv.height;
  const c = o.getContext('2d')!; c.imageSmoothingEnabled = false;
  c.translate(o.width / 2, o.height / 2); c.rotate((q * Math.PI) / 2); c.drawImage(cv, -cv.width / 2, -cv.height / 2);
  const [uw, uh] = uiSize(cv);
  (o as unknown as { uiW: number; uiH: number }).uiW = q % 2 ? uh : uw; (o as unknown as { uiW: number; uiH: number }).uiH = q % 2 ? uw : uh;
  sprCache.set(k, o);
  return o;
}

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
        const b = s.barn, bx = p.x + Math.min(30, Math.round(p.w * 0.18)) + (H % 9), by = p.y + p.h - 11;
        for (let i = 0; i < 3; i++) {
          const x = bx + i * 8 - (i === 2 ? 2 : 0), y = by - (i === 1 ? 2 : 0);
          b.pops[i] = Math.max(0, b.pops[i] - dt); b.open[i] = Math.max(0, b.open[i] - dt);
          const st = b.open[i] > 0 ? 'open' : b.pops[i] > 0 ? 'pop' : 'shut';
          const grow = b.pops[i] > 0 && b.pops[i] < 0.6 ? 1 - b.pops[i] / 0.6 : 1;
          const art = barnArt(st, ui.hd, st === 'open' ? Math.floor(ui.t * 10) % 3 : 0);
          // popped: it grows back from a crater, scaled up from its base
          const gh = st === 'pop' ? Math.max(3, Math.round(BARN_S * (0.4 + grow * 0.6))) : BARN_S;
          ui.img(art, x - 1, y - 1 + BARN_S - gh, { h: gh, w: BARN_S, alpha: st === 'pop' && grow < 1 ? 0.6 + grow * 0.4 : 1 });
          this.where.set(`${p.key}:barn${i}:${st}`, [x, y, BARN_S - 2, BARN_S - 2]);
          if (st === 'shut' && hitR(x, y, BARN_S - 2, BARN_S - 2)) {
            ui.cursor = 'point';
            if (press && !took) {
              took = true; b.open[i] = 0.35; b.pops[i] = R(9, 15);
              audio.play('pop', { vol: 0.35, dry: true, rate: R(0.9, 1.3) });
              ui.bubble(x + 4, y + 1, { r: 2, vy: -26 }); ui.bubble(x + 2, y + 2, { r: 1, vy: -18, delay: 0.1 });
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
        const x = Math.round(p.x + lo + n.v * (hi - lo)), y = p.y - 12;
        // a crawl cycle in four frames (the foot ripples forward, the tentacles feel about); withdrawn when poked
        const art = snailArt(n.inT > 0 ? 'in' : Math.floor(ui.t * 3.2) % 4, ui.hd);
        const jig = n.wob > 0 ? Math.round(Math.sin(n.wob * 30) * 1) : 0;
        ui.img(art, x + jig, y, { flipX: n.dir < 0 });
        this.where.set(`${p.key}:snail`, [x, y, SNAIL_W, SNAIL_H]);
        if (hitR(x, y + 2, SNAIL_W, SNAIL_H - 2)) {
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
        const art = starArt(st.flipT > 0 ? 0 : Math.floor(ui.t * 2.2) % 4, ui.hd, under);
        const x = Math.round(p.x + lo + st.v * (hi - lo)), y = p.y + p.h - STAR_S + 2 - Math.round(Math.sin(st.hop * Math.PI) * 9);
        // the flip: squeezed thin through the turn (a paper-thin edge, then the other face)
        const sq = st.spin > 0 ? Math.max(0.12, Math.abs(Math.cos(st.spin * Math.PI))) : 1;
        const aw = Math.max(2, Math.round(STAR_S * sq));
        ui.img(art, x + Math.round((STAR_S - aw) / 2), y, { w: aw, h: STAR_S });
        this.where.set(`${p.key}:star`, [x, y, STAR_S, STAR_S]);
        if (hitR(x + 2, y + 2, STAR_S - 4, STAR_S - 4)) {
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
      const art = bubbleHD(b.r, ui.hd);
      ui.img(art, Math.round(b.x - b.r - 0.5), Math.round(b.y - b.r - 0.5), { alpha: a });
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
    const SW = CRAB_W, SH = CRAB_H;
    const lo = 8, hi = Math.max(lo + 4, p.h - (c.side > 0 ? 30 : 16));
    // it clings to the frame's outer edge, half over the rail
    const edgeX = c.side < 0 ? p.x - 9 : p.x + p.w - SW + 9;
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
    // a four-frame walk cycle while it moves; claws thrown up when it waves or tumbles
    const leg = moving ? Math.floor(c.t * 11) % 4 : c.st === 'rest' ? Math.floor(c.t * 1.5) % 2 : 0;
    const f: number | 'wave' = c.st === 'kicked' || (c.st === 'rest' && c.wave && Math.floor(c.t * 4) % 2) ? 'wave' : leg;
    let art = crabArt(f, ui.hd);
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
    const [aw, ah] = uiSize(art);
    c.at = [x, y, aw, ah];
    // the squish right after the kick: flattened wide for a moment
    if (c.squish > 0) {
      const k = c.squish / 0.14, w = Math.round(aw * (1 + 0.45 * k)), h = Math.round(ah * (1 - 0.4 * k));
      ui.img(art, x - Math.round((w - aw) / 2), y + (ah - h), { w, h });
    } else ui.img(art, x, y);
    if (c.st !== 'kicked' && hitR(x + 3, y + 2, aw - 6, ah - 4)) {
      ui.cursor = 'point';
      if (press) {
        took = true;
        c.st = 'kicked'; c.t = 0; c.squish = 0.14; c.spin = 0;
        c.x = x; c.y = y;
        c.vx = (c.side < 0 ? -1 : 1) * R(60, 95); c.vy = -R(120, 160);
        audio.play('squish1', { vol: 0.45, dry: true, rate: R(1.1, 1.35) });
        audio.play('crab_click1', { vol: 0.35, dry: true });
        audio.play('swish_a', { vol: 0.2, dry: true, rate: 1.4, delay: 0.05 });
        ui.splash(x + 13, y + 14, 6);
        for (let i = 0; i < 4; i++) ui.bubble(x + 6 + i * 5, y + 10, { r: 1 + (i % 2), vy: -20 - i * 6, delay: i * 0.04 });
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
    const FW = FISH_W, FH = FISH_H;
    const ex = f.side > 0 ? p.x + p.w : p.x;
    const y = Math.round(p.y + 14 + f.v * Math.max(0, p.h - 34));
    f.blink = Math.max(0, f.blink - dt);
    if (f.st === 'away') {
      f.t -= dt;
      if (f.t <= 0) { f.st = 'peek'; f.e = 0; f.v = Math.random(); f.dx = 0; }
      return;
    }
    if (f.st === 'peek') {
      f.e = Math.min(12, f.e + dt * 7);
      if (Math.random() < dt * 0.4) f.blink = 0.15;
      // the cursor comes close: dart!
      const hx = ex + f.side * f.e, near = Math.hypot(ui.mx - hx, ui.my - (y + 7)) < 36;
      if (near && f.e > 2) { f.st = 'dart'; f.dx = f.e; audio.play('swish_b', { vol: 0.2, dry: true, rate: 1.6 }); ui.bubble(hx, y + 3, { r: 1, vy: -16 }); }
    } else if (f.st === 'dart') {
      f.dx += dt * 220;
      if (f.dx > 80) { f.st = 'away'; f.t = R(4, 7); return; }
      if (Math.random() < dt * 20) ui.bubble(ex + f.side * (f.dx - 8), y + 4 + R(-2, 2), { r: 1, vy: -10, life: 0.6 });
    }
    const out = f.st === 'dart' ? f.dx : f.e;
    const art = fishArt(Math.floor(ui.t * (f.st === 'dart' ? 16 : 5)) % 4, ui.hd, f.blink > 0);
    const bob = Math.round(Math.sin(ui.t * 2.4 + f.v * 6) * 1);
    // the fish is BEHIND the panel: only what sticks out past its edge is drawn
    const fx = f.side > 0 ? ex - FW + out : ex - out;
    const c = ui.ctx;
    c.save();
    c.beginPath();
    if (f.side > 0) c.rect(ex, 0, ui.w - ex, ui.h); else c.rect(0, 0, ex, ui.h);
    c.clip();
    ui.img(art, Math.round(fx), y + bob, { flipX: f.side > 0 });
    this.where.set(`${p.key}:fish`, [Math.round(f.side > 0 ? ex + out - 10 : ex - out), y + bob, 10, FH]);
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
    // v8d: a translucent blade drawn at texel precision, a glossy gas bladder at its tip
    drawBlade(ui.ctx, ui.hd, pts, 3.8, { seed: H % 5 });
    const [tx, ty] = pts[pts.length - 1];
    drawBladder(ui.ctx, ui.hd, tx, ty - 1, 1.4);
  }
}
