// The CODEX (v4): a field journal of every fish and every giant human you have met. Entries unlock the first time
// you meet the creature; the page shows a photograph of the real model, a line of field notes, how many you have
// met and beaten and how deep you first saw one.
//
//   codexSeen('barracuda', depthM)        call when a creature is first on screen (cheap; repeat calls just count)
//   codexBeaten('fisherman')              call when one is beaten / eaten / escaped
//   registerCodex({ id, kind: 'giant', name, desc, model: () => obj })   add or override an entry (K's giants)
//   const book = new CodexBook(); book.open();  each frame: if (book.isOpen) book.draw(ui, dt)   (inside begin/end)
//
// The book closes with Esc, its close button, or a click outside it. Progress is saved in localStorage
// ('blobfish.codex.v1'), separate from the meta save so any screen can record sightings.
import { woodCached, woodFrame, woodWell } from './pixel/wood';
import { audio } from '../audio/audio';
import * as THREE from 'three';
import type { PixelUI } from './pixel/ui';
import { objectTurntable, drawTurntable } from './obj/icon3d';
import { SPECS } from '../fish/species';
import { buildFish } from '../fish';

export type CodexKind = 'fish' | 'giant' | 'boss';
export interface CodexEntry {
  id: string; kind: CodexKind; name: string; desc: string;
  /** where it lives (shown under the name) */
  habitat?: string;
  /** 1..5 skulls */
  danger?: number;
  /** a 3D model to photograph (fish default to the species model) */
  model?: () => THREE.Object3D;
}

const FISH_NOTES: Record<string, [string, string, number]> = {
  piranha: ['Piranha', 'All teeth, no manners. Travels in gossiping gangs.', 3],
  cichlid: ['Cichlid', 'Guards a pebble like it is the crown jewels.', 1],
  cichlid_blue: ['Blue Cichlid', 'The same pebble, but blue. Very proud of it.', 1],
  peacock_bass: ['Peacock Bass', 'Wears its eye-spot like a medal it did not earn.', 2],
  napoleon: ['Napoleon Wrasse', 'Huge forehead, huge opinions. Mostly harmless.', 2],
  triggerfish: ['Triggerfish', 'Bites divers for fun. Respect the trigger.', 3],
  sardine: ['Sardine', 'Never alone. Never quiet. Mostly lunch.', 1],
  barracuda: ['Barracuda', 'A silver knife that learned to swim. Hits fast.', 3],
  cleaner_wrasse: ['Cleaner Wrasse', 'Runs a spa. Will floss you without asking.', 1],
  pufferfish: ['Pufferfish', 'Inflates when upset. Upset often.', 2],
  moray: ['Moray Eel', 'Lives in a hole and judges everyone swimming past.', 3],
  anglerfish: ['Anglerfish', 'The light is a lie. The teeth are not.', 4],
  ichthyosaur: ['Ichthyosaur', 'Should be extinct. Did not get the memo.', 5],
  pumpkinseed: ['Pumpkinseed', 'Small, round, freckled. A snack with ambition.', 1],
  unicornfish: ['Unicornfish', 'The horn is decorative. The attitude is not.', 2],
  grouper: ['Grouper', 'Swallows things whole and pretends it did not.', 3],
  pike: ['Pike', 'A torpedo with a grudge.', 3],
  snapper: ['Snapper', 'Named for what it does to fingers.', 2],
  orca: ['Orca', 'Smart, social, and very much in charge here.', 5],
  sperm_whale: ['Sperm Whale', 'A building that swims. Clicks loud enough to rattle your teeth.', 4],
  lionfish: ['Lionfish', 'Beautiful, venomous, and absolutely knows it.', 3],
  stonefish: ['Stonefish', 'Looks like a rock. Is not a rock. Do not step.', 4],
};
const GIANTS: CodexEntry[] = [
  { id: 'fisherman', kind: 'giant', name: 'The Fisherman', desc: 'A giant with a rod and no conscience. Takes one of us every morning.', habitat: 'the shallows', danger: 3 },
  { id: 'diver', kind: 'giant', name: 'The Diver', desc: 'Glass face, rubber feet, a net the size of a reef. Counts what he catches.', habitat: 'reef and kelp', danger: 4 },
  { id: 'trawler', kind: 'giant', name: 'The Trawlerman', desc: 'Drags a net across the whole sea floor. Sings badly while he does it.', habitat: 'the open sand', danger: 4 },
  { id: 'harpoonKing', kind: 'giant', name: 'The Harpoon King', desc: 'Terror of the Reef. Has a harpoon for every day of the week.', habitat: 'the sunlit reef', danger: 5 },
  { id: 'abyssCollector', kind: 'giant', name: 'The Collector', desc: 'Keeps blobfish in jars. Labels them. Neatly.', habitat: 'the deep', danger: 5 },
];

const REG = new Map<string, CodexEntry>();
for (const id of Object.keys(SPECS)) {
  const n = FISH_NOTES[id];
  REG.set(id, { id, kind: 'fish', name: n?.[0] ?? id.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), desc: n?.[1] ?? 'Fishy.', danger: n?.[2] ?? 2 });
}
for (const g of GIANTS) REG.set(g.id, g);

/** add or override an entry (models, better notes, new giants) */
export function registerCodex(e: CodexEntry) { REG.set(e.id, { ...REG.get(e.id), ...e }); }
export function codexEntries(kind?: CodexKind) { return [...REG.values()].filter((e) => !kind || e.kind === kind); }

// ------------------------------------------------------------------ sightings (localStorage)
interface Seen { n: number; beaten: number; depth: number; at: number }
const KEY = 'blobfish.codex.v1';
let seen: Record<string, Seen> = {};
try { seen = JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, Seen>; } catch { seen = {}; }
let dirty = 0;
function save() { try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch { /* private mode */ } }
/** a creature was met (first sighting unlocks the page; later calls count) */
export function codexSeen(id: string, depth = 0) {
  const s = seen[id];
  if (s) { s.n++; s.depth = Math.min(s.depth, Math.round(depth)); } else { seen[id] = { n: 1, beaten: 0, depth: Math.round(depth), at: Date.now() }; newOnes.push(id); }
  if (++dirty > 10 || !s) { dirty = 0; save(); }
}
export function codexBeaten(id: string) { (seen[id] ??= { n: 1, beaten: 0, depth: 0, at: Date.now() }).beaten++; save(); }
export function codexKnown(id: string) { return !!seen[id]; }
export function codexCount(kind?: CodexKind) { const all = codexEntries(kind); return { known: all.filter((e) => seen[e.id]).length, total: all.length }; }
/** ids met for the first time since the last call (for "NEW CODEX ENTRY" toasts) */
const newOnes: string[] = [];
export function codexNews() { return newOnes.splice(0); }

// ------------------------------------------------------------------ portraits
// v8h R10: every creature is its LIVE 3D MODEL (src/ui/obj/icon3d.ts: a cached turntable photographed at full
// resolution with ink and cel light): it idles, turns slowly and leans toward the cursor; unknown entries are its dark
// silhouette.
function buildOf(e: CodexEntry): THREE.Object3D | null {
  try { return e.model ? e.model() : e.kind === 'fish' ? buildFish(e.id, 3).group : null; } catch { return null; }
}
function tableOf(e: CodexEntry, big: boolean) {
  return objectTurntable(`codex|${e.id}|${big ? 'big' : 'cell'}`, () => buildOf(e), [3, 2], { res: big ? 300 : 120, rim: e.kind === 'boss' ? '#ff8a5a' : e.kind === 'giant' ? '#ffd08a' : undefined });
}
/** draw a creature's live portrait into a box (false while it renders) */
export function drawCodexPortrait(ui: PixelUI, id: string, x: number, y: number, w: number, h: number, o: { dark?: boolean; hover?: number; big?: boolean; alpha?: number } = {}) {
  const e = REG.get(id);
  if (!e) return false;
  return drawTurntable(ui.ctx, tableOf(e, !!o.big), x, y + ui.liftOff, w, h, { t: ui.t, phase: (id.length * 0.173) % 1, dark: o.dark, hover: o.hover ?? 0, cursor: [ui.mx, ui.my], turn: o.big ? 1 : 0.6, alpha: (o.alpha ?? 1) * ui.fadeAlpha });
}
/** a still of a creature (the dev contact sheet) */
export function codexPortrait(id: string, w: number, h: number) { const e = REG.get(id); if (!e) return null; const tt = tableOf(e, Math.max(w, h) > 120); if (!tt.hero) tt.renderFrame(tt.nextMissing()); void h; return tt.hero; }

// ------------------------------------------------------------------ the book
export class CodexBook {
  private on = false;
  private t = 0;
  private tab: CodexKind = 'fish';
  private sel = '';
  private scroll = 0;
  get isOpen() { return this.on; }
  /** page turns: the left page (a new tab) and the right page (a new entry), seconds since they started */
  private flipR = 9;
  open(tab: CodexKind = this.tab) { this.on = true; this.t = 0; this.tab = tab; this.flipR = 9; }
  close() { this.on = false; }

  /** draw inside ui.begin()/end(); returns false once closed */
  draw(ui: PixelUI, dt: number): boolean {
    if (!this.on) return false;
    this.t += dt;
    const W = Math.min(ui.w - 24, 520), H = Math.min(ui.h - 30, 300);
    const x = Math.round((ui.w - W) / 2), y0 = Math.round((ui.h - H) / 2);
    // the book slams down onto the table (ui.arrive: a thunk, dust, a nudge); everything rides with it
    const y = y0 + ui.arrive('codex:book', x - 8, y0 - 8, W + 16, H + 16, 'slam');
    this.flipR += dt;
    ui.fill(0, 0, ui.w, ui.h, '#02060c', 0.55 * Math.min(1, this.t * 6));
    // close: Esc, the button, a click outside the book
    if (ui.input?.keyHit('Escape') || (ui.pressed && !ui.hover(x - 8, y - 16, W + 20, H + 24))) { this.close(); return false; }
    ui.block(0, 0, ui.w, ui.h);
    // the book: oak boards for covers, iron-strapped, two parchment pages and a rope-stitched spine
    ui.seat(x - 8, y - 8, W + 16, H + 16);
    ui.img(woodCached(`codexCover|${W}|${H}`, () => woodFrame(W + 16, H + 16, { inset: 'walnut', pad: [8, 8, 8, 8], seed: 71 })), x - 8, y - 8);
    const half = Math.floor(W / 2);
    ui.frame('paper', x, y, half - 2, H); ui.frame('paper', x + half + 2, y, W - half - 2, H);
    ui.fill(x + half - 2, y, 4, H, '#321b22'); ui.fill(x + half - 1, y, 1, H, '#7f4a36');
    for (let sy = y + 6; sy < y + H - 6; sy += 10) { ui.fill(x + half - 3, sy, 6, 2, '#b6853a'); ui.fill(x + half - 3, sy + 1, 6, 1, '#674218'); }
    // header + tabs
    const cnt = codexCount();
    ui.text('CODEX', x + 12, y + 10, { font: 'title', color: '#3a2008', shadow: null });
    ui.text(`${cnt.known}/${cnt.total} met`, x + half - 12, y + 12, { font: 'small', color: '#7a5a3a', shadow: null, align: 'right' });
    const tabs: [CodexKind, string][] = [['fish', 'FISH'], ['giant', 'GIANTS'], ['boss', 'BOSSES']];
    let tx = x + 12;
    // (v8f H10: three tabs share the left page)
    const tw = Math.min(92, Math.floor((half - 24) / tabs.length) - 3);
    for (const [k, label] of tabs) {
      const c = codexCount(k);
      if (ui.button('codex:tab:' + k, tw >= 80 ? `${label} ${c.known}/${c.total}` : label, tx, y + 26, tw, 16, { style: this.tab === k ? 'gold' : 'wood', font: 'small', on: this.tab === k })) { this.tab = k; this.scroll = 0; this.sel = ''; this.flipR = 0; audio.play('page2', { vol: 0.4, dry: true }); }
      tx += tw + 3;
    }
    if (ui.closeButton('codex:close', x + W - 12, y - 14, { size: 20, key: null })) { this.close(); return false; }
    // the entry grid (left page)
    const list = codexEntries(this.tab);
    const cell = 46, cols = Math.max(1, Math.floor((half - 24) / cell));
    const gx = x + 12, gy = y + 48, rows = Math.ceil(list.length / cols), viewH = H - 58;
    this.scroll = Math.max(0, Math.min(Math.max(0, rows * cell - viewH), this.scroll - (ui.hover(gx, gy, cols * cell, viewH) ? ui.wheel * 0.3 : 0)));
    ui.clip(gx - 2, gy - 2, cols * cell + 4, viewH + 2);
    list.forEach((e, i) => {
      const cx = gx + (i % cols) * cell, cy = gy + Math.floor(i / cols) * cell - this.scroll;
      if (cy < gy - cell || cy > gy + viewH) return;
      const known = !!seen[e.id];
      const hov = ui.hover(cx, cy, cell - 4, cell - 4) && ui.hover(gx, gy, cols * cell, viewH);
      const selNow = this.sel === e.id;
      // v8g: each entry a cubby cut into the page's board: sea-stained when met, bare parchment when not, a painted
      // ochre rim round the one you're reading
      const st = selNow ? 'on' : hov ? 'hover' : 'off';
      ui.img(woodCached(`codex:cell:${cell}:${known}:${st}`, () => woodWell(cell - 4, cell - 4, known ? 'sea' : 'parch', st)), cx, cy);
      const pw0 = cell - 8, ph0 = Math.round((cell - 8) * 0.66);
      const hk = ui.ease('codex:h:' + e.id, hov ? 1 : 0, 14);
      if (!drawCodexPortrait(ui, e.id, cx + 1, cy + 4, pw0 + 2, ph0 + 4, { dark: !known, hover: hk, alpha: known ? 1 : 0.8 })) ui.text('?', cx + (cell - 4) / 2, cy + 12, { font: 'title', color: '#6a5a4a', shadow: null, align: 'center' });
      if (!known) ui.text('?', cx + cell - 12, cy + cell - 16, { font: 'small', color: '#8a7a6a', shadow: null });
      if (hov) { ui.cursor = 'point'; if (ui.pressed && this.sel !== e.id) { this.sel = e.id; this.flipR = 0; audio.play('page1', { vol: 0.3, dry: true, rate: 1.1 }); } }
    });
    ui.unclip();
    if (!this.sel && list.length) this.sel = (list.find((e) => seen[e.id]) ?? list[0]).id;
    // the selected page (right)
    const e = REG.get(this.sel);
    const px = x + half + 12, pw = W - half - 26;
    if (e) {
      const known = !!seen[e.id], s = seen[e.id];
      const ph = Math.round(pw * 0.62);
      ui.img(woodCached(`codex:pic:${pw}x${ph}:${known}`, () => woodWell(pw, ph, known ? 'sea' : 'parch')), px, y + 12);
      drawCodexPortrait(ui, e.id, px + 2, y + 14, pw - 4, ph - 4, { dark: !known, big: true, hover: ui.ease('codex:hbig', ui.hover(px, y + 12, pw, ph) ? 1 : 0, 10) });
      let yy = y + 20 + ph;
      ui.text(known ? e.name : '???', px, yy, { font: 'title', color: '#2a1408', shadow: null }); yy += 20;
      if (e.habitat || known) { ui.text(known ? (e.habitat ?? (e.kind === 'fish' ? 'open water' : '')) : 'not yet met', px, yy, { font: 'small', color: '#7a5a3a', shadow: null }); yy += 12; }
      const dg = e.danger ?? 1;
      for (let i = 0; i < 5; i++) { const on = i < dg; ui.fill(px + i * 10, yy + 1, 7, 6, on ? '#7a1a10' : '#c8b088'); ui.fill(px + i * 10 + 1, yy + 2, 2, 2, on ? '#f0e0c0' : '#d8c49a'); ui.fill(px + i * 10 + 4, yy + 2, 2, 2, on ? '#f0e0c0' : '#d8c49a'); }
      ui.text('danger', px + 54, yy, { font: 'small', color: '#7a5a3a', shadow: null }); yy += 14;
      yy += ui.textBox(known ? e.desc : 'Meet it out there and the page fills itself in.', px, yy, pw, { font: 'small', color: '#3a2810', shadow: null }) + 6;
      if (known && s) ui.text(`met ${s.n}  ·  beaten ${s.beaten}  ·  first at -${s.depth} m`, px, Math.min(yy, y + H - 16), { font: 'small', color: '#5a3a1c', shadow: null });
    }
    // a new tab or entry: the right page turns over onto the left (hinged at the spine)
    if (this.flipR < 0.3) ui.pageTurn(x + half + 2, y, W - half - 2, H, this.flipR / 0.3);
    return true;
  }
}
