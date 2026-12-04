// The dungeon-run HUD (v8g, U10: "the wood-and-rope cluster"): one small permanent cluster top left, everything else
// only when it matters. Painted wooden pixel pieces (src/ui/pixel/wood.ts, src/ui/obj/vitalsArt.ts) drawn as planes
// BEHIND the 3D pieces (src/ui/obj/stage.ts PlanePool), lit low-poly miniatures on the HUD's stage, and the pixel
// canvas (numbers, arcs, masks, sparks) on top.
//
//   top left      THE CLUSTER (the only permanent HUD): our blobfish, a live 3D portrait wearing the run's hat, floats
//                 over an oak roundel bound in rope and REACTS (src/ui/obj/portrait.ts): flinches and cries on a hit,
//                 goes pale and bruised on the last mask, pants and sweats when out of energy, dries and cracks on
//                 land, wiggles on a heal or a pickup. Lashed to it, a plank of MASKS (health, Hollow-Knight style,
//                 src/combat/types.ts masksFor): a lost mask flashes, cracks ink-dark with a shake and a puff; a healed
//                 one pops back pink; the last one pulses. Under it the ENERGY coil (stamina and bullet time are one
//                 meter): a glass tube in a copper winding with a live arc up to the level, crackling hard and
//                 throwing sparks when full, fizzling when empty, gold in bullet time, red when the guard breaks.
//                 The HEALING CLAM sits under it, live, its pearls the charges: it snaps open and a pearl pops on use.
//                 On a beach, the DRY beads run round the roundel. The ability MEDALLIONS sit bottom left (oak and
//                 brass, a warm glow when ready, a cooldown wipe).
//   under it      the SATCHEL TAG slides out on a pickup (the counters that changed tick up with a pop) and tucks
//                 away after ~3 s; the full counts are on the pause card and in the bag
//   top right     a painted SIGN hangs on two ropes and sways: the area's name, a pip per encounter on this floor
//                 (lit when cleared), the boss's mark at the end, the rope home when this floor has one; a new area
//                 drops a new sign in. (No depth / distance readouts: they decide nothing. The one number that does,
//                 how far the next rope home is, hangs under the sign at the start of a floor and after its boss.)
//   bottom centre the BOSS: a 3D bar built from the boss's own motif (src/ui/obj/bossBars.ts): it assembles on the
//                 intro and the name is painted on, a pale chip trail, phase notches that break off, STAGGER, and it
//                 cracks and shatters on the kill
//   right         PICKUP cards and CODEX notes slide in; centre: TITLE toasts, BANNERS and the floor's AREA card
//
// Usage (unchanged): const hud = new Hud(); overlays: [hud.layer]; hud.resize(w, h, pr);
//   hud.draw(dt, data, input)   or hud.drawInto(myUi, dt, data) inside your own ui.begin()/ui.end()
//   hud.title(name, sub) / hud.banner(t, sub, style) / hud.areaCard(name, sub) / hud.pickup(itemId) / hud.codex(name, model)
//   hud.flash('pack' | 'pearls' | 'keys' | 'bombs' | 'hp')
import * as THREE from 'three';
import { PixelUI } from './pixel/ui';
import type { Input } from '../core/input';
import type { PlayerCombatHud, BossBar } from '../combat/types';
import { ITEMS, RARITY_COLOR, statLines } from '../game/items';
import type { SkillHudState } from '../skills/hud';
import { UiStage, PlanePool } from './obj/stage';
import { pixelShadeAll, pixelShade, ramp } from './obj/pixtex';
import { Portrait } from './obj/portrait';
import { ChibiMask, type ChibiKind } from './obj/chibiMask';
import { HealClam3D } from './obj/clam';
import { HEAL_ITEM, hpify } from '../combat/types';
import { AbilityMedallion } from './obj/medallion';
import { BossBar3D, type BossBarView } from './obj/bossBars';
import { maskArt, portraitDisc, maskPlank, coilBase, coilFront, pearlArt, dropArt, satchelTag, pipArt, bossMarkArt, ropeMarkArt, sparkDot, MASK_W, MASK_H, COIL_CAP, type MaskKind } from './obj/vitalsArt';
import { W, WOOD_TEXT, signBoard, woodPlaque, glintArt, puffArt } from './pixel/wood';
import { hudModel, itemModel } from '../backpack/models';
import { audio } from '../audio/audio';
import { skin } from './pixel/skins';
import { PAL, plate, bigText, bigMeasure, solid, GLYPH, type BigOpts } from './obj/plates';
import { softBackdrop } from './pixel/float';
import { itemTurntable, drawTurntable } from './obj/icon3d';

export type PoiType = 'treasure' | 'shop' | 'post' | 'challenge' | 'secret' | 'boss' | 'arena' | 'start';

export interface StripPoi {
  type: PoiType;
  /** position along the level (same unit as StripMap.length) */
  x: number;
  /** vertical position 0 (top of the level) .. 1 (bottom); default by type */
  y?: number;
  /** false: only hinted (drawn as a dim '?'); default true */
  known?: boolean;
  /** used up / cleared (drawn dimmed) */
  done?: boolean;
}

/** v5's strip map of the level. v6 draws NO map (the journey has crossroads with signposts instead): only `name`,
 *  `floor` and `floors` are still read, as a fallback for HudData.area / HudData.stage. */
export interface StripMap {
  /** level length (metres or any unit) */
  length: number;
  /** explored spans [x0, x1] in the same unit (fog elsewhere) */
  explored: [number, number][];
  /** the player's x (same unit) and optional y (0 top .. 1 bottom) */
  player: number; playerY?: number;
  /** vertical band hints: stretches with an upper water lane / with caves under the seabed */
  lanes?: { kind: 'upper' | 'cave'; x0: number; x1: number }[];
  /** seabed height profile (0 top .. 1 bottom), samples evenly spaced along the level; default flat 0.72 */
  seabed?: number[];
  pois: StripPoi[];
  /** 1-based floor number and floor count */
  floor: number; floors: number;
  /** area name shown above the strip */
  name?: string;
}

/** v8g: the hanging area sign's content (top right) */
export interface HudSign {
  /** the area's name */
  name: string;
  /** this floor's encounters in order (an arena-lock fight or a champion's challenge), cleared or not */
  pips: { kind: 'arena' | 'challenge'; done: boolean }[];
  /** this floor's boss (null: none) */
  boss: { done: boolean } | null;
  /** floors until a rope home hangs (0: past this floor's boss; null: none known) */
  ropeIn: number | null;
}

export interface HudData {
  /** health in MASKS (v8g: src/combat/types.ts masksFor); maxHp 0 = no health shown */
  hp: number; maxHp: number;
  /** v8f the beach: the DRY meter 0..1 (1 = wet), shown only while set; land = out of the water now, wave = a wave is coming */
  dry?: { v: number; land: boolean; wave: boolean } | null;
  /** extra blue shield units (unused by the mask row; kept for callers) */
  soul?: number;
  /** K's combat HUD: ENERGY (stamina; the bullet-time focus is a view of it), the healing clams, guard, parry flashes */
  combat?: PlayerCombatHud | null;
  /** (v8g: no mana bar; the medallions say when a skill is short of mana) */
  mana?: number; maxMana?: number;
  pearls: number; keys: number; bombs: number;
  /** the pack's fill in cells */
  pack?: { used: number; total: number; full?: boolean };
  /** deprecated (v6 has no map): only its name / floor / floors are read when `area` / `sign` are not given */
  strip?: StripMap | null;
  /** the area's name (a fallback for `sign`) */
  area?: string;
  /** the stage: 1-based floor and the floor count (unused by v8g's sign; kept for callers) */
  stage?: { floor: number; floors: number } | null;
  /** J6's journey place (v6 crossroads): read for the name when `sign` / `area` are not given */
  place?: { name: string; floor?: number; floors?: number; route?: string } | null;
  /** v8g: the hanging sign (top right) */
  sign?: HudSign | null;
  /** v8g: the hat the portrait wears (a BlobGear hat id) */
  hat?: string;
  /** K's boss bar (drawn while visible) */
  boss?: BossBar | null;
  /** v8g: a short note for the boss bar's title line ("HARD - ATTEMPT 3") */
  bossNote?: string;
  /** the skill slots (keys 1-4), bottom left: player.skillHud(); replaces the old SkillBar overlay */
  skills?: SkillHudState | null;
  /** (v8g: not shown; distance decides nothing) */
  far?: number;
  /** (v8g: not shown; depth decides nothing) */
  depth?: { m: number; record: number; floorMax?: number; floorTop?: number; floorBottom?: number; zone?: string; descending?: boolean } | null;
  /** hide everything but title cards (cutscenes) */
  hidden?: boolean;
  /** a menu / panel is up: hide everything, title cards too (they wait their turn) */
  menu?: boolean;
  /** v8c: a fight is on (the cluster keeps calm: less sway, fewer sparks) */
  fight?: boolean;
}

/**
 * The HUD is laid out in a 360-row DESIGN space (D) and drawn at the UI density: positions and sizes are multiplied
 * by k = ui.h / 360 (3D pieces scale with the stage, plates are painted at the exact UI px size, text is Jersey at
 * a cap height given in D), so the whole instrument set keeps its proportions at any resolution.
 */
class DUi {
  k = 1;
  constructor(public ui: PixelUI) {}
  get w() { return this.ui.w / this.k; }
  get h() { return this.ui.h / this.k; }
  get mx() { return this.ui.mx / this.k; }
  get my() { return this.ui.my / this.k; }
  /** design units -> UI px */
  p(v: number) { return Math.round(v * this.k); }
  /** big Jersey text, cap in D; returns the width in D */
  big(str: string, x: number, y: number, cap: number, o: Omit<BigOpts, 'cap'> = {}) { return bigText(this.ui, str, x * this.k, y * this.k, { ...o, cap: cap * this.k }) / this.k; }
  bigW(str: string, cap: number, o: Omit<BigOpts, 'cap'> = {}) { return bigMeasure(this.ui, str, { ...o, cap: cap * this.k }) / this.k; }
  fill(x: number, y: number, w: number, h: number, col: string, a = 1) { const X = this.p(x), Y = this.p(y); this.ui.fill(X, Y, Math.max(1, this.p(x + w) - X), Math.max(1, this.p(y + h) - Y), col, a); }
  img(c: HTMLCanvasElement, x: number, y: number, o?: Parameters<PixelUI['img']>[3]) { this.ui.img(c, this.p(x), this.p(y), o); }
  hover(x: number, y: number, w: number, h: number) { return this.ui.hover(x * this.k, y * this.k, w * this.k, h * this.k); }
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOutBack = (t: number) => { const c = 1.9; t = clamp01(t) - 1; return 1 + (c + 1) * t * t * t + c * t * t; };
const easeOut = (t: number) => 1 - (1 - clamp01(t)) ** 3;
/** HUD strings are drawn in Jersey: drop glyphs it doesn't carry (a trailing check mark is drawn as a glyph) */
const clean = (s: string) => s.replace(/[✓✔]/g, '').replace(/[^\x20-\x7E·]/g, '').replace(/·/g, '-').trim();
type Counter = 'pearls' | 'keys' | 'bombs' | 'pack' | 'hp';

// ------------------------------------------------------------------ pickup cards / title toasts
interface PickCard { id: string; title: string; sub: string; kind: string; color: string; t: number; life: number; y: number; model: THREE.Object3D }
interface Toast { title: string; sub: string; color: string; t: number; life: number; area?: boolean; banner?: 'danger' | 'gold'; landed?: boolean }
interface CodexNote { name: string; model: THREE.Object3D | null; t: number; y: number }
interface Roll { v: number; old: number; t: number; flash: number; delta: { n: number; t: number }[] }

type SatchelKey = 'pearls' | 'keys' | 'bombs' | 'pack';
/** a 2D flourish on the HUD canvas (UI px): a dust puff, a falling chip, a glint, an energy spark */
interface Fx { kind: 'puff' | 'chip' | 'glint' | 'spark'; x: number; y: number; vx: number; vy: number; t: number; life: number; hot?: boolean }

// layout (D)
const M = 8;
/** the portrait's roundel: centre, radius */
const PCX = M + 46, PCY = M + 46, PRAD = 46;
/** v8h R10: the blobfish is BIG ("your blobfish floating there big"): its model scale (D) */
const PSCALE = 44;
/** the ability medallions: diameter, first centre x, spacing */
const MD = 46, HX = M + 25, HS = 51;
/** masks per row before the plank wraps */
const PER_ROW = 8;
/** v8g: HUD words float free (outlined, shadowed); the old plates behind toasts and cards stay off */
const BOXES = false as boolean;
/** the masks' spacing (D) */
const MSTEP = 22;
const PEARL_GEO = new THREE.SphereGeometry(1, 12, 8);

export class Hud {
  private pixT = 0;
  ui = new PixelUI();
  get layer(): { scene: THREE.Scene; camera: THREE.Camera } { return this.ui.layer; }
  stage = new UiStage();
  /** painted plates behind the 3D pieces (in UI px): DungeonHud draws its panels here too */
  planes = new PlanePool(this.stage);
  private t = 0;
  private prev: HudData | null = null;
  /** the live portrait and the healing clam */
  private portrait = new Portrait();
  private clam = new HealClam3D();
  /** (the coil, the sparks and the streak animate on real time: they live through bullet time) */
  private realLast = performance.now(); private realT = 0; private realDt = 0;
  private streakA = 0; private streakShown = 0; private streakRank = ''; private streakRankIdx = 0; private streakBump = 0; private streakLeft = 0;
  /** the masks: when each was lost / refilled (HUD clock; far past = no animation) */
  private lostAt: number[] = []; private healAt: number[] = [];
  /** the ENERGY coil: the shown level, its chip, the arcs (re-struck often), the fizzle clock, full / empty edges */
  private enShown = 1; private enChip = 1; private enChipHold = 0;
  private arcs: [number, number][][] = []; private arcT = 0; private fizzT = 0; private wasFull = true; private wasEmpty = false;
  /** 2D flourishes (UI px) */
  private fx: Fx[] = [];
  /** the clam's pearls: one popping (index, HUD clock) */
  private lastFlasks = -1; private pearlPopAt = -99; private pearlPopI = -1;
  /** the satchel: the models, the rolling numbers, when each counter last changed, its slide */
  private models: Record<SatchelKey, THREE.Object3D>;
  private rolls: Record<SatchelKey, Roll> = { pearls: this.roll(), keys: this.roll(), bombs: this.roll(), pack: this.roll() };
  private changedAt: Record<SatchelKey, number> = { pearls: -99, keys: -99, bombs: -99, pack: -99 };
  private satchelA = 0; private satchelKeys: SatchelKey[] = [];
  /** the hanging sign: its name, how long it has hung, the old one lifting away */
  private signName = ''; private signT = 0; private signOld: { name: string; w: number; h: number; t: number } | null = null; private signW = 80; private signH = 30;
  /** the boss's 3D bar, what it last showed, the STAGGER stamp */
  private bar: BossBar3D | null = null; private barView: BossBarView | null = null; private stagA = 0;
  private barCracks: [number, number][][] = [];
  private cards: AbilityMedallion[] = [];
  private cardIds: string[] = [];
  private parryFlash = 0;
  private picks: PickCard[] = [];
  private toasts: Toast[] = [];

  constructor() {
    const S = this.stage;
    S.ui.add(this.portrait.root, this.clam.root);
    // (the clam keeps its own hand-painted pages: the HUD's pixel pass turns its ribs to noise at this size)
    this.clam.root.userData.noPixel = true;
    this.models = { pearls: hudModel('pearlCoin'), keys: hudModel('key'), bombs: hudModel('bomb'), pack: itemModel('cutpursePouch') };
    for (const m of Object.values(this.models)) S.ui.add(m);
  }
  private roll(): Roll { return { v: -1, old: -1, t: 1, flash: 0, delta: [] }; }

  resize(w: number, h: number, pr: number) { this.ui.resize(w, h, pr); }

  /** a title toast at the top centre (area changes, secrets, "SENT HOME") */
  title(title: string, sub = '', color = PAL.cream, life = 3) {
    this.toasts = this.toasts.filter((c) => c.area);
    this.toasts.push({ title: clean(title), sub: clean(sub), t: 0, life, color });
  }
  /** the big card for a new floor: the area's name stamped across the upper screen, a sub line under it */
  /**
   * a big moment, stamped across the middle of the screen (boss intro, CHALLENGE, CLEARED, VICTORY, SURFACING): the
   * title slams down on an engraved plate ('danger': a brass name plate with red enamel gems; 'gold': a gold cloth
   * ribbon), the sub line on a dark strip under it. A newer banner replaces an older one.
   */
  banner(title: string, sub = '', style: 'danger' | 'gold' = 'gold', life = 2.8) {
    this.toasts = this.toasts.filter((c) => !c.banner);
    // a floor's area card still up bows out (fades now) so the two never stack
    for (const c of this.toasts) if (c.area) c.life = Math.min(c.life, c.t + 0.45);
    this.toasts.push({ title: clean(title).toUpperCase(), sub: clean(sub).toUpperCase(), t: 0, life, color: style === 'danger' ? '#ffd8c8' : PAL.cream, banner: style });
  }
  /** a creature met for the first time: a journal note slides into the right-hand lane, under the pickup cards,
   *  with the creature turning on a medallion (`model` is any 3D object; it is sized to fit). Notes queue. */
  codex(name: string, model: THREE.Object3D | null = null) {
    if (this.notes.length >= 4) { const old = this.notes.splice(1, 1)[0]; old?.model?.removeFromParent(); }
    if (model) {
      const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      const holder = new THREE.Group(); model.position.sub(c); holder.add(model);
      holder.userData.fit = 1 / Math.max(1e-3, size.x, size.y, size.z * 0.6);
      this.stage.ui.add(holder);
      model = holder;
    }
    this.notes.push({ name: clean(name), model, t: 0, y: -1 });
  }
  private notes: CodexNote[] = [];
  areaCard(name: string, sub = '', color = PAL.cream, life = 4.2) {
    this.toasts = this.toasts.filter((c) => !c.area);
    this.toasts.push({ title: clean(name).toUpperCase(), sub: clean(sub).toUpperCase(), t: 0, life, color, area: true });
    audio.play('thud_heavy1', { vol: 0.35, dry: true });
  }
  /**
   * an item pickup card: slides in on the right, fully on screen: the item's model turning in a display well, the
   * name in its rarity colour, the kind and the first stat line. Up to three stack; the oldest leaves first.
   */
  pickup(itemId: string, name?: string, sub?: string) {
    const d = ITEMS[itemId];
    if (this.picks.length >= 3) { const old = this.picks.shift()!; old.model.removeFromParent(); }
    const model = itemModel(itemId);
    this.stage.ui.add(model);
    const col = d ? RARITY_COLOR[d.rarity] : PAL.cream;
    const line = hpify(sub ?? (d ? (statLines(itemId, 1)[0]?.text ?? d.desc) : ''));
    const y0 = this.picks.length ? this.picks[this.picks.length - 1].y + 40 : 70;
    this.picks.push({ id: itemId, title: clean(name ?? d?.name ?? itemId), sub: clean(line), kind: d ? `${d.rarity} ${d.kind}`.toUpperCase() : '', t: 0, life: 3.8, color: col, y: y0, model });
  }
  /** bounce / flash a counter: the satchel tag slides out to show it ('hp': the portrait gives a happy wiggle) */
  flash(what: Counter) { if (what === 'hp') this.portrait.happy(); else { this.rolls[what].flash = 1; this.changedAt[what] = this.t; } }

  /** begin + draw + end on the HUD's own PixelUI */
  draw(dt: number, s: HudData, input: Input | null = null) {
    this.ui.begin(input, dt);
    this.drawInto(this.ui, dt, s);
    this.ui.end();
  }


  /** draw into any PixelUI between its begin() and end() (the plates pool restarts here: add panels after it) */
  private d: DUi | null = null;
  private deathT = 0;
  /** the free span of the top row (between the cluster and the sign), D */
  private topGap: [number, number] = [0, 9999];
  drawInto(pui: PixelUI, dt: number, s: HudData) {
    this.t += dt;
    const now = performance.now(); this.realDt = Math.min(0.05, Math.max(0, (now - this.realLast) / 1000)); this.realLast = now; this.realT += this.realDt;
    this.stage.attach(pui);
    this.planes.begin();
    if (!this.d || this.d.ui !== pui) this.d = new DUi(pui);
    const ui = this.d;
    ui.k = Math.max(0.75, pui.h / 360);
    this.stage.ui.scale.setScalar(ui.k);
    // the pixel treatment (painted pages + banded ramp light) on every HUD object, new children included
    if ((this.pixT -= dt) <= 0) { this.pixT = 0.5; pixelShadeAll(this.stage.ui); }
    this.animate(dt, s);
    const on = !s.hidden;
    for (const o of this.stage.ui.children) o.visible = on;
    // the death moment: the dark closes in from the edges, the roundel cracks
    this.deathT = on && s.hp <= 0 && s.maxHp > 0 ? this.deathT + dt : 0;
    if (this.deathT > 0) this.planes.draw(vignette(pui.w, pui.h), 0, 0, { w: pui.w, h: pui.h, alpha: Math.min(0.9, this.deathT * 0.45), back: true });
    if (on) {
      const vit = this.vitals(ui, dt, s);
      // (v8g: no roundel to crack: the blobfish itself goes grey and keels over)
      this.satchel(ui, dt, s, vit.bottom);
      const signL = this.sign(ui, dt, s);
      this.topGap = [vit.right, signL];
      // the boss bar keeps clear of the medallions (and, on a touch screen, of the buttons)
      const last = (s.skills?.slots ?? []).reduce((a, sl, i) => (sl ? i : a), -1);
      this.bossBar(ui, dt, s.boss && s.boss.visible !== false ? s.boss : null, last >= 0 ? HX + last * HS + MD / 2 + 4 : 10, s.bossNote ?? '');
      this.hand(ui, dt, s.skills ?? null);
      this.pickups(ui, dt);
      this.streakDraw(ui, this.realDt, s.combat ?? null, vit.bottom + (this.satchelA > 0.05 ? 24 : 0));
      this.fxDraw(ui, this.realDt);
    } else {
      for (const p of this.picks) p.t += dt;
    }
    // (behind a menu the title cards wait: their clocks stop until it closes)
    if (!s.menu) this.toastsDraw(ui, dt, !on);
    this.prev = { ...s, combat: s.combat ? { ...s.combat } : s.combat };
  }

  // ---------------------------------------------------------------- change detection
  private animate(dt: number, s: HudData) {
    const p = this.prev;
    const mNow = Math.max(0, Math.round(s.hp)), maxM = Math.max(0, Math.round(s.maxHp));
    while (this.lostAt.length < Math.max(maxM, 12)) { this.lostAt.push(-99); this.healAt.push(-99); }
    if (p && s.maxHp > 0 && p.maxHp > 0) {
      const mWas = Math.max(0, Math.round(p.hp));
      if (mNow < mWas) {
        // a hit: the masks it took crack one after another (from the right), the portrait flinches and cries
        for (let i = mNow; i < mWas; i++) this.lostAt[i] = this.t + (mWas - 1 - i) * 0.09;
        this.portrait.hurt(mWas - mNow);
        audio.play('snap1', { vol: 0.3, rate: 1.3, dry: true });
      } else if (mNow > mWas) {
        // a heal: the masks refill one by one with a pop, the portrait wiggles
        for (let i = mWas; i < mNow; i++) this.healAt[i] = this.t + (i - mWas) * 0.11;
        this.portrait.heal();
      }
      // a new mask slot (an item): it pops in
      const pm = Math.round(p.maxHp);
      if (maxM > pm) for (let i = pm; i < maxM; i++) this.healAt[i] = this.t + (i - pm) * 0.11;
      if (s.combat?.lastParry && s.combat.lastParryAge < (p.combat?.lastParryAge ?? 99)) this.parryFlash = 1;
    }
    this.parryFlash = Math.max(0, this.parryFlash - dt * 3);
    // the clam: a spent charge pops its pearl; a refill (a new floor) makes it hop
    const fl = s.combat?.flasks ?? -1;
    if (this.lastFlasks >= 0 && fl >= 0 && fl < this.lastFlasks) { this.pearlPopAt = this.t; this.pearlPopI = fl; this.pearlFx = false; audio.play('pop_b', { vol: 0.35, dry: true }); }
    if (this.lastFlasks >= 0 && fl > this.lastFlasks) { this.clam.pop(); audio.play('k_glass1', { vol: 0.2, rate: 1.4, dry: true }); }
    this.lastFlasks = fl;
    // the satchel's counters roll to their new value (and slide the tag out)
    const vals: Record<SatchelKey, number> = { pearls: s.pearls, keys: s.keys, bombs: s.bombs, pack: s.pack?.used ?? 0 };
    for (const k of Object.keys(this.rolls) as SatchelKey[]) {
      const r = this.rolls[k], v = vals[k];
      if (r.v < 0) { r.v = r.old = v; continue; }
      if (v !== r.v) {
        r.delta.push({ n: v - r.v, t: 0 }); r.old = r.v; r.v = v; r.t = 0; r.flash = 1; this.changedAt[k] = this.t;
        if (v > r.old) this.portrait.happy();
      }
      r.t = Math.min(1, r.t + dt * 5); r.flash = Math.max(0, r.flash - dt * 2);
      for (const d of r.delta) d.t += dt;
      r.delta = r.delta.filter((d) => d.t < 1.1).slice(-3);
    }
  }

  /** the roundel cracking when the last mask goes (k 0..1: the cracks running out from the middle) */
  private crack(ui: DUi, k: number) {
    const cx = PCX + 4, cy = PCY - 5;
    const arms: [number, number][][] = [
      [[0, 0], [5, -3], [9, -2], [14, -7], [18, -9]], [[0, 0], [-4, -6], [-6, -11], [-11, -15]], [[0, 0], [-7, 2], [-12, 1], [-17, 5]],
      [[0, 0], [3, 6], [2, 11], [6, 16]], [[0, 0], [8, 4], [12, 9]], [[5, -3], [7, -8]], [[-7, 2], [-9, 7]],
    ];
    for (const arm of arms) {
      const n = Math.max(1, Math.round((arm.length - 1) * k));
      for (let i = 0; i < n; i++) linePx(ui.ui, ui.p(cx + arm[i][0]), ui.p(cy + arm[i][1]), ui.p(cx + arm[i + 1][0]), ui.p(cy + arm[i + 1][1]), '#fff4e8', '#170d14');
    }
  }

  // ---------------------------------------------------------------- top left: the cluster
  private pearlFx = true;
  private vitals(ui: DUi, dt: number, s: HudData): { right: number; bottom: number } {
    const P = ui.ui, k = ui.k, gs = Math.max(1, Math.round(k)), c = s.combat ?? null;
    const hasHp = s.maxHp > 0;
    const masks = Math.max(0, Math.round(s.hp)), maxM = Math.max(0, Math.round(s.maxHp));
    const rows = Math.max(1, Math.ceil(maxM / PER_ROW));
    // (v8g: no frame, no plank: the blobfish swims free top left, the chibi masks float in a row beside it)
    const cx = ui.p(PCX + 5), cy = ui.p(PCY), rpx = Math.round(PRAD * k);
    const hitNow = this.lostAt.some((t0) => this.t - t0 >= 0 && this.t - t0 < 0.22);
    const shake = hitNow ? Math.sin(this.t * 70) * 0.8 : 0;
    // the DRY beads (a beach) arc round the blobfish
    if (s.dry) this.dryBeads(ui, s.dry, cx, cy, rpx, gs);
    // the blobfish itself
    const hasEn = !!c && c.staminaMax > 0;
    const en = hasEn ? clamp01(c!.stamina / c!.staminaMax) : undefined;
    this.portrait.update(dt, { masks: hasHp ? masks : 3, maxMasks: hasHp ? maxM : 3, energy: en, dry: s.dry ? s.dry.v : null, land: !!s.dry?.land, hat: s.hat });
    this.portrait.root.scale.setScalar(PSCALE);
    this.stage.put(this.portrait.root, PCX + 3 + shake, PCY + 4, 20);
    // the masks: a row of chibi blobfish
    const mx0 = PCX + PRAD + 10, my0 = M + 16;
    if (hasHp) this.maskRow(ui, masks, maxM, mx0, my0);
    for (let i = hasHp ? maxM : 0; i < this.chibis.length; i++) this.chibis[i].root.visible = false;
    let right = hasHp ? mx0 + (Math.min(PER_ROW, maxM) - 0.5) * MSTEP + (rows > 1 ? MSTEP / 2 : 0) : PCX + PRAD;
    // the ENERGY coil under the masks
    const coilX = ui.p(PCX + PRAD + 3), coilY = ui.p((hasHp ? my0 + 13 + (rows - 1) * 20 : M) + 2), coilW = Math.round(140 * k), coilH = Math.max(10, Math.round(12 * k));
    if (hasEn) {
      this.planes.draw(coilBase(coilW, coilH), coilX, coilY, { shadow: 1 });
      this.coil(P, coilX, coilY, coilW, coilH, c!, !!s.fight);
      if ((en ?? 0) >= 0.995 && Math.random() < this.realDt * (s.fight ? 1.5 : 4)) { const a = -Math.PI * (0.15 + Math.random() * 0.7); this.spark(cx + Math.cos(a) * (rpx + 2), cy + Math.sin(a) * (rpx + 2), true); }
      right = Math.max(right, (coilX + coilW) / k);
    }
    let bottom = Math.max(PCY + PRAD + 2, hasEn ? (coilY + coilH) / k : 0);
    // the HEALING CLAM under the coil: live 3D pearls beside it are the charges; the HEAL key
    const nF = c?.flasksMax ?? 0;
    this.clam.root.visible = nF > 0;
    for (const p of this.pearls) p.visible = false;
    if (nF > 0 && c) {
      const eating = c.drinking > 0 && c.drinking < 1 ? c.drinking : 0, has = c.flasks > 0;
      const clx = PCX + PRAD + 14, cly = (hasEn ? (coilY + coilH) / k : bottom) + 11;
      this.clam.update(dt, { has, eating });
      this.clam.root.scale.setScalar(24);
      this.clam.root.rotation.set(0.22, -0.2, 0);
      this.stage.put(this.clam.root, clx, cly, 18);
      let px = clx + 18;
      while (this.pearls.length < nF) { const m = new THREE.Mesh(PEARL_GEO, pixelShade(new THREE.MeshStandardMaterial({ color: '#fff0f4', roughness: 0.25, metalness: 0.1 }), { bands: 3, floor: 0.45 })); m.userData.noPixel = true; this.pearls.push(m); this.stage.ui.add(m); }
      for (let i = 0; i < nF; i++) {
        const m = this.pearls[i], full = i < c.flasks;
        (m.material as THREE.MeshStandardMaterial).color.set(full ? '#fff0f4' : '#3a2a36');
        let py = cly + Math.sin(this.realT * 2 + i) * (full ? 0.8 : 0), sc = full ? 4.2 : 3;
        // the pearl just spent: it jumps out and bursts
        const pk = this.t - this.pearlPopAt;
        if (i === this.pearlPopI && pk >= 0 && pk < 0.45) {
          const e = pk / 0.45; py -= Math.sin(e * Math.PI) * 9; sc = 4.2 * (1 + e * 0.6);
          (m.material as THREE.MeshStandardMaterial).color.set('#fff0f4');
          if (!this.pearlFx && pk > 0.2) { this.pearlFx = true; for (let q = 0; q < 4; q++) this.fx.push({ kind: q ? 'spark' : 'glint', x: ui.p(px), y: ui.p(py), vx: (Math.random() - 0.5) * 50, vy: -20 - Math.random() * 20, t: 0, life: 0.35, hot: true }); }
        }
        m.visible = true; m.scale.setScalar(sc);
        this.stage.put(m, px, py, 19);
        if (full && Math.sin(this.t * 1.3 + i * 2.1) > 0.995) this.fx.push({ kind: 'glint', x: ui.p(px - 1), y: ui.p(py - 1), vx: 0, vy: 0, t: 0, life: 0.3 });
        px += 10;
      }
      let kx = ui.p(px - 3);
      if (!PixelUI.touch) { P.keycap(HEAL_ITEM.key, kx, ui.p(cly) - 6 * gs, false, eating > 0); kx += P.keycapW(HEAL_ITEM.key) + 3 * gs; }
      if (!has && Math.sin(this.t * 3) > 0) ui.big('EMPTY', kx / k + 3, cly - 3, 5, { color: PAL.coral2 });
      right = Math.max(right, kx / k + 4);
      bottom = Math.max(bottom, cly + 9);
    }
    return { right: right + 4, bottom };
  }

  /** the row of MASKS, chibi blobfish (D): a lost one flashes white, goes ink-dark with a crack, shakes and puffs; a
   *  healed one pops back pink; the last one beats */
  private lostFx: number[] = []; private healFx: number[] = [];
  private chibis: ChibiMask[] = [];
  private pearls: THREE.Mesh[] = [];
  private maskRow(ui: DUi, masks: number, maxM: number, x0: number, y0: number) {
    while (this.chibis.length < maxM) { const m = new ChibiMask(this.chibis.length); this.chibis.push(m); this.stage.ui.add(m.root); }
    for (let i = 0; i < maxM; i++) {
      const row = Math.floor(i / PER_ROW), col = i % PER_ROW;
      let x = x0 + col * MSTEP + (row ? MSTEP / 2 : 0), y = y0 + row * 20;
      const lost = this.t - this.lostAt[i], healed = this.t - this.healAt[i];
      let kind: ChibiKind = i < masks ? 'full' : 'empty';
      let sc = 9.2;
      if (i >= masks && lost > -1 && lost < 0.6) {
        if (lost < 0) kind = 'full'; // (a two-mask blow: the second waits its turn)
        else {
          if (lost < 0.07) { kind = 'white'; sc *= 1.25; }
          x += Math.sin(lost * 70) * (1 - lost / 0.6) * 2;
          if (this.lostFx[i] !== this.lostAt[i]) {
            this.lostFx[i] = this.lostAt[i];
            const mx = ui.p(x), my = ui.p(y);
            for (let q = 0; q < 4; q++) this.fx.push({ kind: 'puff', x: mx, y: my, vx: (q % 2 ? 1 : -1) * (14 + q * 6), vy: -8 - q * 5, t: 0, life: 0.5 });
            for (let q = 0; q < 3; q++) this.fx.push({ kind: 'chip', x: mx + (q - 1) * 3, y: my, vx: (q - 1) * 18, vy: -30 - q * 10, t: 0, life: 0.6 });
            audio.play('crunch1', { vol: 0.18, rate: 1.5 + i * 0.03, dry: true });
          }
        }
      }
      if (i < masks && healed > -1 && healed < 0.5) {
        if (healed < 0) kind = 'empty'; // (waiting its turn to refill)
        else {
          if (healed < 0.08) kind = 'white';
          sc *= 1 + Math.sin(Math.min(1, healed / 0.3) * Math.PI) * 0.45;
          if (this.healFx[i] !== this.healAt[i]) {
            this.healFx[i] = this.healAt[i];
            const mx = ui.p(x), my = ui.p(y);
            for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.fx.push({ kind: 'glint', x: mx + dx * 7, y: my + dy * 7, vx: dx * 10, vy: dy * 10, t: 0, life: 0.35 });
            audio.play('pop1', { vol: 0.25, rate: 1 + i * 0.06, dry: true });
          }
        }
      }
      // the last mask: a heartbeat
      if (masks === 1 && i === 0 && maxM > 1 && kind === 'full') { const beat = (this.t * 1.5) % 1 < 0.3; if (beat) { kind = 'hot'; sc *= 1.15; } }
      const m = this.chibis[i];
      m.root.visible = true;
      m.update(this.realDt, { kind, t: this.realT });
      m.root.scale.setScalar(sc);
      this.stage.put(m.root, x, y, 22);
    }
  }

  /** the ENERGY coil's live part (UI px): the charge in the glass, the chip, the arcs, the winding over them, the head
   *  spark; full: it crackles and throws sparks; empty: it fizzles */
  private coil(P: PixelUI, x: number, y: number, w: number, h: number, c: PlayerCombatHud, fight: boolean) {
    const dt = this.realDt;
    const en = clamp01(c.stamina / c.staminaMax);
    if (en < this.enShown - 0.002) { this.enChip = Math.max(this.enChip, this.enShown); this.enChipHold = 0.3; this.enShown = en; }
    else this.enShown = lerp(this.enShown, en, 1 - Math.exp(-dt * 14));
    if (this.enChipHold > 0) this.enChipHold -= dt; else this.enChip = Math.max(this.enShown, this.enChip - dt * 0.9);
    const ax0 = x + COIL_CAP, ax1 = x + w - COIL_CAP - 1, ty = y + 3, by = y + h - 4, mid = (ty + by) / 2, span = ax1 - ax0;
    const lx = ax0 + Math.round(span * this.enShown), chx = ax0 + Math.round(span * this.enChip);
    const broken = c.guard === 'guardBroken', gold = !!c.focusOn || c.guard === 'riposte';
    const waiting = c.staminaDelay > 0 && en < 0.995;
    const full = en >= 0.995, empty = en <= 0.015;
    if (full && !this.wasFull) { audio.play('zap1', { vol: 0.1, rate: 1.6, dry: true }); for (let i = 0; i < 6; i++) this.spark(ax1, mid, true); }
    if (empty && !this.wasEmpty) audio.play('static1', { vol: 0.12, rate: 1.4, dry: true });
    this.wasFull = full; this.wasEmpty = empty;
    // the charge glowing in the glass up to the level, the pale chip of what was just spent
    if (lx > ax0) P.fill(ax0, ty, lx - ax0, by - ty + 1, broken ? '#7a1818' : gold ? '#80601a' : '#14508e', waiting ? 0.55 : 0.8);
    if (chx > lx) P.fill(lx, ty, chx - lx, by - ty + 1, '#e8f4ff', 0.5);
    // the arcs, re-struck every few hundredths of a second (slower in bullet time: it hums)
    this.arcT -= dt;
    if (this.arcT <= 0) {
      this.arcT = gold ? 0.11 : 0.05;
      const n = empty ? 0 : full || en > 0.55 ? 2 : 1;
      this.arcs = [];
      for (let i = 0; i < n; i++) this.arcs.push(this.strike(ax0, lx, mid, (by - ty) / 2, i > 0));
    }
    const core = broken ? '#ffc0b0' : gold ? '#fff4c8' : '#f2fbff', glow = broken ? '#ff4a3a' : gold ? '#ffc040' : '#56c4ff';
    const a = waiting ? 0.62 : 1;
    this.arcs.forEach((pts, i) => this.bolt(P, pts, core, glow, i === 0 ? a : a * 0.55, ty, by));
    P.img(coilFront(w, h), x, y);
    // the head of the arc at the level
    if (!empty) P.img(sparkDot(full || gold), lx - 1, Math.round(mid) - 1);
    // full: it crackles harder, sparks jump off the far cap and the glass (calmer in a fight)
    if (full && Math.random() < dt * (fight ? 7 : 16)) this.spark(Math.random() < 0.5 ? ax1 + 2 : ax0 + Math.random() * span, Math.random() < 0.5 ? ty - 1 : by + 1, Math.random() < 0.4);
    // empty: it fizzles, a weak flicker at the terminal and a curl of smoke
    if (empty) {
      this.fizzT -= dt;
      if (this.fizzT <= 0) { this.fizzT = 0.35 + Math.random() * 0.3; this.fx.push({ kind: 'puff', x: ax0 + 2, y: ty - 2, vx: 3, vy: -14, t: 0, life: 0.7 }); }
      if (this.fizzT > 0.3) P.fill(ax0, Math.round(mid), 3, 1, '#9ab8d0', 0.8);
    }
  }
  /** a jagged arc from x0 to x1 about y = mid (a point every 2-4 px; a second arc strays further) */
  private strike(x0: number, x1: number, mid: number, amp: number, stray: boolean): [number, number][] {
    const pts: [number, number][] = [[x0, mid]];
    const a = amp * (stray ? 1 : 0.75);
    for (let x = x0 + 3; x < x1 - 1; x += 2 + Math.floor(Math.random() * 3)) pts.push([x, mid + (Math.random() * 2 - 1) * a]);
    pts.push([x1, mid]);
    return pts;
  }
  /** draw an arc: a bright core pixel per column (joined up and down), a coloured glow above and below, in the glass */
  private bolt(P: PixelUI, pts: [number, number][], core: string, glow: string, a: number, ty: number, by: number) {
    let py = Math.round(pts[0][1]);
    for (let i = 0; i < pts.length - 1; i++) {
      const [xa, ya] = pts[i], [xb, yb] = pts[i + 1];
      for (let x = xa; x < xb; x++) {
        const y = Math.max(ty, Math.min(by, Math.round(ya + (yb - ya) * ((x - xa) / Math.max(1, xb - xa)))));
        if (y - 1 >= ty) P.fill(x, y - 1, 1, 1, glow, 0.45 * a);
        if (y + 1 <= by) P.fill(x, y + 1, 1, 1, glow, 0.3 * a);
        if (Math.abs(y - py) > 1) P.fill(x, Math.min(y, py), 1, Math.abs(y - py), core, a * 0.8);
        P.fill(x, y, 1, 1, core, a);
        py = y;
      }
    }
  }
  private spark(x: number, y: number, hot: boolean) {
    const a = Math.random() * Math.PI * 2;
    this.fx.push({ kind: 'spark', x, y, vx: Math.cos(a) * 55, vy: Math.sin(a) * 40 - 30, t: 0, life: 0.16 + Math.random() * 0.16, hot });
  }

  /** the beach's DRY beads round the left of the roundel (UI px): water drops, drained from the bottom; on land the
   *  next to go trembles, and low ones blink coral */
  private dryBeads(ui: DUi, d: { v: number; land: boolean; wave: boolean }, cx: number, cy: number, rpx: number, gs: number) {
    const P = ui.ui, N = 13, R = rpx + 6 * gs;
    const wet = Math.ceil(clamp01(d.v) * N - 0.001);
    const low = d.land && d.v < 0.3;
    for (let i = 0; i < N; i++) {
      const ang = (-100 - i * (160 / (N - 1))) * Math.PI / 180;
      const x = cx + Math.cos(ang) * R;
      let y = cy + Math.sin(ang) * R;
      const on = i < wet;
      const kind = on ? (low && Math.sin(this.t * 8) > 0 ? 'warn' : 'wet') : 'dry';
      if (on && i === wet - 1 && d.land) y += Math.sin(this.t * 14) * gs;
      const art = dropArt(kind);
      P.img(art, Math.round(x) - 2 * gs, Math.round(y) - 3 * gs, { w: art.width * gs, h: art.height * gs });
    }
    if (d.wave && Math.sin(this.t * 6) > -0.2) ui.big('WAVE!', PCX - 20, PCY + PRAD + 5, 5, { color: '#8ae0ff' });
  }

  // ---------------------------------------------------------------- the satchel tag (under the cluster)
  private satchel(ui: DUi, dt: number, s: HudData, top: number) {
    const keys: SatchelKey[] = ['pearls', 'keys', 'bombs', 'pack'];
    const live = keys.filter((q) => this.t - this.changedAt[q] < 3.2 && (q !== 'pack' || !!s.pack));
    if (live.length) this.satchelKeys = live;
    this.satchelA = clamp01(this.satchelA + dt * (live.length ? 4.5 : -3));
    for (const m of Object.values(this.models)) m.visible = false;
    if (this.satchelA <= 0.01 || !this.satchelKeys.length) return;
    const cap = 8, k = ui.k;
    const digitW = ui.bigW('0', cap);
    const val = (q: SatchelKey) => (q === 'pearls' ? s.pearls : q === 'keys' ? s.keys : q === 'bombs' ? s.bombs : s.pack?.used ?? 0);
    const cellW = (q: SatchelKey) => 17 + Math.max(2, String(Math.max(0, val(q))).length) * digitW + (q === 'pack' && s.pack ? ui.bigW(`/${s.pack.total}`, 5) + 1 : 0) + 6;
    const cells = this.satchelKeys;
    const Wd = 14 + cells.reduce((a, q) => a + cellW(q), 0) + 8, Hd = 19;
    const slide = (1 - easeOutBack(this.satchelA)) * -(Wd + 24);
    const x0 = M + 3 + slide, y0 = top + 7;
    // (v8g: no tag box: the 3D pickups and their counts float in a row)
    void k;
    let cx = x0 + 12;
    for (const q of cells) {
      const r = this.rolls[q], m = this.models[q], pop = r.flash;
      m.visible = true;
      m.scale.setScalar((q === 'pearls' ? 11 : 13) * (1 + Math.sin(Math.min(1, pop) * Math.PI) * 0.3));
      m.rotation.set(0.18, Math.sin(this.t * 1.2 + cx) * 0.5 + (1 - r.t) * Math.PI * 2, 0);
      this.stage.put(m, cx + 7, y0 + Hd / 2, 22);
      const full = q === 'pack' && !!s.pack && (!!s.pack.full || s.pack.used >= s.pack.total);
      const num = String(Math.max(0, val(q))), ny = y0 + (Hd - cap) / 2 - 0.5, nx = cx + 16;
      const col = full ? PAL.coral : '#fbf0d2';
      const capNow = cap * (1 + Math.sin(Math.min(1, pop) * Math.PI) * 0.2);
      if (r.t < 1 && r.old !== r.v) {
        // the number ticks over: the old one rolls out, the new one in
        const e = easeOut(r.t), dir = r.v > r.old ? 1 : -1;
        ui.ui.clip(ui.p(nx - 1), ui.p(y0 + 1), ui.p(cellW(q) - 15), ui.p(Hd - 2));
        ui.big(String(Math.max(0, r.old)), nx, ny - dir * e * Hd, cap, { color: col, alpha: 1 - e });
        ui.big(num, nx, ny + dir * (1 - e) * Hd, cap, { color: col, color2: '#e1b674' });
        ui.ui.unclip();
      } else ui.big(num, nx, ny - (capNow - cap) / 2, capNow, { color: col, color2: full ? undefined : '#e1b674' });
      if (q === 'pack' && s.pack) ui.big(`/${s.pack.total}`, nx + ui.bigW(num, cap) + 1, ny + cap - 5, 5, { color: full ? PAL.coral2 : '#d1b78f' });
      if (full && Math.sin(this.t * 6) > -0.3) ui.big('PACK FULL', cx, y0 + Hd + 2, 5, { color: PAL.coral });
      for (const d of r.delta) { const a = 1 - clamp01((d.t - 0.6) / 0.5); ui.big((d.n > 0 ? '+' : '') + d.n, nx + 4, y0 - 2 - d.t * 10, 6, { color: d.n > 0 ? PAL.kelp2 : PAL.coral2, alpha: a * this.satchelA }); }
      cx += cellW(q);
    }
  }

  // ---------------------------------------------------------------- top right: the hanging sign
  private sign(ui: DUi, dt: number, s: HudData): number {
    const fallback = s.area ?? s.place?.name ?? s.strip?.name ?? '';
    const sg: HudSign | null = s.sign ?? (fallback ? { name: fallback, pips: [], boss: null, ropeIn: null } : null);
    for (const m of this.pipMeshes) m.visible = false;
    if (!sg || !sg.name) return ui.w;
    const name = clean(sg.name).toUpperCase(), cap = 9;
    if (name !== this.signName) {
      if (this.signName) this.signOld = { name: this.signName, w: 0, h: 0, t: 0 };
      this.signName = name; this.signT = 0;
      audio.play('shimmer2', { vol: 0.18, dry: true });
    }
    this.signT += dt;
    const right = ui.w - M - 4;
    // v8h R10: minimal and alive: the area's name floats in light gold over a thin hand-inked line, the encounter
    // gems sitting ON the line. A new area: the old name lifts away letter by letter, the line re-draws from the right,
    // the new letters drop in one after another with a white flash, a glint runs down the line, the gems pop in turn.
    if (this.signOld) {
      const o = this.signOld; o.t += dt;
      const ow = ui.bigW(o.name, cap);
      [...o.name].forEach((ch, i) => {
        const e = clamp01((o.t - i * 0.025) / 0.4);
        if (ch !== ' ' && e < 1) ui.big(ch, right - ow + ui.bigW(o.name.slice(0, i), cap), 8 - easeOut(e) * 12, cap, { color: '#fff4dc', color2: '#ffd890', alpha: 1 - e });
      });
      if (o.t > 0.4 + o.name.length * 0.025) this.signOld = null;
    }
    const dl = this.signOld ? Math.max(0, this.signT - 0.25) : this.signT;
    const nw = ui.bigW(name, cap), x0 = right - nw;
    const wave = s.fight ? 0.35 : 0.9;
    let shown = 0;
    [...name].forEach((ch, i) => {
      const at = 0.18 + i * 0.045, e = clamp01((dl - at) / 0.32);
      if (ch === ' ' || e <= 0) return;
      shown++;
      const lx = x0 + ui.bigW(name.slice(0, i), cap);
      const dy = (1 - easeOutBack(e)) * -10 + Math.sin(this.realT * 2.2 - i * 0.45) * wave * clamp01(dl - at - 0.3);
      const flash = clamp01(1 - (dl - at) / 0.22);
      ui.big(ch, lx, 8 + dy, cap, { color: flash > 0.4 ? '#ffffff' : '#fff2d6', color2: flash > 0.4 ? '#fff4c8' : '#f2c46a', alpha: clamp01(e * 2) });
    });
    void shown;
    let left = x0;
    // the line: drawn right to left under the name, a glint running along it now and then
    const lineY = 8 + cap + 6, P = ui.ui, c = P.ctx;
    const lk = easeOut(clamp01(dl / 0.5));
    const lx1 = ui.p(right + 2), lx0 = ui.p(right + 2 - (nw + 8) * lk), ly = ui.p(lineY);
    if (lk > 0.01) {
      c.save(); c.lineCap = 'round';
      const seg = (w: number, col: string) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(lx0, ly); c.quadraticCurveTo((lx0 + lx1) / 2, ly + 1.2, lx1, ly); c.stroke(); };
      seg(3.2, 'rgba(10,6,14,0.55)'); seg(1.3, '#e8c27a');
      c.fillStyle = '#f6dca0'; c.beginPath(); c.arc(lx0, ly, 1.7, 0, Math.PI * 2); c.fill();
      const gp = ((this.realT + 0.6) % 5.5) / 1.1;
      const gx = dl < 1.2 ? lx1 - (lx1 - lx0) * clamp01(dl / 1.0) : gp < 1 ? lx1 - (lx1 - lx0) * gp : -99;
      if (gx > lx0 - 1) { c.globalAlpha = 0.9; c.fillStyle = '#ffffff'; c.shadowColor = '#ffe8a0'; c.shadowBlur = 8; c.beginPath(); c.arc(gx, ly, 1.6, 0, Math.PI * 2); c.fill(); }
      c.restore();
    }
    // 3D pips: a gem per encounter (lit when cleared), the boss's mark, the rope home's ring, sitting on the line
    const marks: { kind: 'arena' | 'challenge' | 'boss' | 'rope'; done: boolean }[] = [...sg.pips.map((p) => ({ kind: p.kind, done: p.done }))];
    if (sg.boss) marks.push({ kind: 'boss', done: sg.boss.done });
    if (sg.ropeIn === 0) marks.push({ kind: 'rope', done: false });
    const PS = 10, py = lineY;
    const px = right - (marks.length - 1) * PS - 3;
    marks.forEach((mk, i) => {
      const m = this.pipMesh(i, mk.kind);
      const mat = m.material as THREE.MeshStandardMaterial;
      const col = mk.kind === 'boss' ? (mk.done ? '#6a5a60' : '#ff4a3a') : mk.kind === 'rope' ? '#e8c070' : mk.done ? (mk.kind === 'challenge' ? '#ffcf4a' : '#6ef0b0') : '#5a5068';
      mat.color.set(col); mat.emissive.set(mk.done || mk.kind === 'boss' ? col : '#000000'); mat.emissiveIntensity = mk.done ? 0.45 : mk.kind === 'boss' ? 0.3 + 0.2 * Math.sin(this.realT * 3) : 0;
      const pop = clamp01((dl - 0.55 - i * 0.07) * 6);
      m.visible = pop > 0;
      m.scale.setScalar((mk.kind === 'boss' ? 4.6 : mk.kind === 'rope' ? 3.6 : 3) * easeOutBack(pop));
      m.rotation.set(0.4, this.realT * (mk.done ? 1.6 : 0.5) + i, mk.kind === 'rope' ? Math.PI / 2 : 0);
      this.stage.put(m, px + i * PS, py + Math.sin(this.realT * 2 + i * 0.8) * 0.8, 24);
    });
    if (marks.length) left = Math.min(left, px - 6);
    // the rope home, the one number that decides something: under the line at the start of a floor and after the boss
    if (sg.ropeIn !== null && (this.signT < 7 || !!sg.boss?.done)) {
      const txt = sg.ropeIn === 0 ? 'rope home past the boss' : `rope home in ${sg.ropeIn} floor${sg.ropeIn === 1 ? '' : 's'}`;
      const ta = clamp01(dl * 2 - 1.4) * (sg.boss?.done ? 1 : clamp01(7 - this.signT));
      if (ta > 0) P.text(txt, ui.p(right), ui.p(lineY + 7), { font: 'small', color: '#9cf0dc', align: 'right', alpha: ta });
    }
    return left - 4;
  }
  private pipMeshes: THREE.Mesh[] = [];
  private pipKinds: string[] = [];
  private pipMesh(i: number, kind: string): THREE.Mesh {
    if (this.pipKinds[i] !== kind) {
      this.pipMeshes[i]?.removeFromParent();
      const g = kind === 'boss' ? new THREE.IcosahedronGeometry(1, 0) : kind === 'rope' ? new THREE.TorusGeometry(0.8, 0.28, 6, 12) : kind === 'challenge' ? new THREE.OctahedronGeometry(1.15, 0) : new THREE.OctahedronGeometry(1, 0);
      const m = new THREE.Mesh(g, pixelShade(new THREE.MeshStandardMaterial({ color: '#3a3448', roughness: 0.35, metalness: 0.2, flatShading: true }), { bands: 3, floor: 0.35 }));
      m.userData.noPixel = true;
      this.pipMeshes[i] = m; this.pipKinds[i] = kind;
      this.stage.ui.add(m);
    }
    return this.pipMeshes[i];
  }
  /** v8g floating HUD text: bold outlined Alagard with a soft drop shadow, no box; `wave` lifts the letters in turn */
  private floatText(ui: DUi, str: string, x: number, y: number, cap: number, o: { color: string; color2?: string; align?: 'left' | 'center' | 'right'; alpha?: number; wave?: number }) {
    const a = o.alpha ?? 1;
    if (a <= 0 || !str) return;
    const w = ui.bigW(str, cap);
    let lx = o.align === 'center' ? x - w / 2 : o.align === 'right' ? x - w : x;
    if (!o.wave) {
      ui.big(str, lx + 0.8, y + 1.8, cap, { color: '#000000', outline: '#000000', shadow: null, alpha: a * 0.28 });
      ui.big(str, lx, y, cap, { color: o.color, color2: o.color2, alpha: a });
      return;
    }
    [...str].forEach((ch, i) => {
      const cw = ui.bigW(ch === ' ' ? 'I' : ch, cap) - 1 / ui.k;
      if (ch !== ' ') {
        const dy = Math.sin(this.realT * 2.4 - i * 0.45) * (o.wave ?? 0);
        ui.big(ch, lx + 0.8, y + dy + 1.8, cap, { color: '#000000', outline: '#000000', shadow: null, alpha: a * 0.28 });
        ui.big(ch, lx, y + dy, cap, { color: o.color, color2: o.color2, alpha: a });
      }
      lx += ch === ' ' ? cw * 0.7 : cw;
    });
  }

  // ---------------------------------------------------------------- bottom centre: the boss's 3D bar
  private bossBar(ui: DUi, dt: number, b: BossBar | null, handR: number, note: string) {
    const touch = PixelUI.touch;
    const rightLim = ui.w - (touch ? 272 / ui.k : 12), leftLim = handR + 4;
    const L = Math.round(Math.max(110, Math.min(260, rightLim - leftLim - 64)));
    let cx = ui.w / 2;
    if (cx - L / 2 - 32 < leftLim) cx = leftLim + 32 + L / 2;
    if (cx + L / 2 + 32 > rightLim) cx = Math.max(leftLim + 32 + L / 2, rightLim - 32 - L / 2);
    const cy = ui.h - 25;
    let view: BossBarView | null = null;
    if (b) {
      view = { id: b.id ?? 'kingCrab', name: b.name, title: b.title, hp: b.hp, max: b.max, phase: b.phase, phases: b.phases, phaseAt: b.phaseAt ?? [], stagger: !!b.stagger, state: b.state ?? 'fight', poise: b.poise };
      if (!this.bar || this.bar.done || this.bar.id !== view.id || this.bar.L !== L || (this.barView !== null && this.barView.name !== view.name)) {
        this.bar?.dispose();
        this.bar = new BossBar3D(view.id, L); this.barCracks = []; this.stagA = 0; this.barView = null;
      }
    } else if (this.bar && (!this.barView || (this.barView.hp > 0 && this.barView.state !== 'dying'))) {
      // a fight torn down (a death, a retry) takes the bar away; only a beaten boss's bar shatters
      this.bar.dispose(); this.bar = null; this.barView = null;
    }
    const bar = this.bar;
    if (!bar) return;
    this.stage.put(bar.root, cx, cy, 30);
    bar.update(dt, view);
    if (view) this.barView = view;
    if (bar.done || !this.barView) { bar.dispose(); this.bar = null; this.barView = null; return; }
    const v = this.barView, P = ui.ui, gs = Math.max(1, Math.round(ui.k));
    const H = bar.H, top = cy - H / 2;
    // what happened: dust and chips where a notch broke, a burst on the shatter
    for (const e of bar.events) {
      const ex = ui.p(cx + e.x), ey = ui.p(cy);
      if (e.kind === 'notch') {
        for (let i = 0; i < 6; i++) this.fx.push({ kind: i < 3 ? 'puff' : 'chip', x: ex, y: ey - 4 * gs, vx: (Math.random() - 0.5) * 60, vy: -20 - Math.random() * 30, t: 0, life: 0.6 });
        this.fx.push({ kind: 'glint', x: ex, y: ey - 9 * gs, vx: 0, vy: 0, t: 0, life: 0.3 });
      } else if (e.kind === 'shatter') {
        for (let i = 0; i < 16; i++) this.fx.push({ kind: i % 2 ? 'puff' : 'chip', x: ui.p(cx + (Math.random() - 0.5) * bar.L), y: ey, vx: (Math.random() - 0.5) * 80, vy: -30 - Math.random() * 50, t: 0, life: 0.8 });
      }
    }
    // a crack left where each notch broke off
    for (const sx of bar.scars) crackMark(P, ui.p(cx + sx), ui.p(cy), gs, Math.round(5 * ui.k));
    // the kill: cracks run across the bar before it shatters
    if (bar.crackK > 0 && bar.shatterT < 0) {
      if (!this.barCracks.length) this.barCracks = makeCracks(bar.L, H);
      for (const c of this.barCracks) {
        const n = Math.max(1, Math.round((c.length - 1) * bar.crackK));
        for (let i = 0; i < n; i++) linePx(P, ui.p(cx + c[i][0]), ui.p(cy + c[i][1]), ui.p(cx + c[i + 1][0]), ui.p(cy + c[i + 1][1]), '#fff4dc', '#170d14');
      }
    }
    // the name, painted onto a small dark plank over the bar as it builds (a brush runs along it)
    const name = clean(v.name).toUpperCase(), ncap = 9;
    const nw = ui.bigW(name, ncap), pw = nw + 18, ph = 14;
    const nk = clamp01((bar.t - 0.55) / 0.9);
    const gone = bar.shatterT >= 0 ? clamp01(bar.shatterT / 0.7) : 0;
    const px = cx - pw / 2, py = top - ph - 4 + gone * gone * 30;
    const pa = clamp01((bar.t - 0.35) * 5) * (1 - gone);
    if (pa > 0) {
      void pw;
      const reveal = ui.p(nw * nk), nx0 = ui.p(cx - nw / 2);
      P.clip(nx0 - 1, ui.p(py), reveal + 1, ui.p(ph));
      ui.big(name, cx + 0.8, py + (ph - ncap) / 2 + 1.3, ncap, { color: '#000000', outline: '#000000', shadow: null, align: 'center', alpha: pa * 0.28 });
      ui.big(name, cx, py + (ph - ncap) / 2 - 0.5 + Math.sin(this.realT * 1.8) * 0.6, ncap, { color: '#f6ead0', color2: '#e8c070', align: 'center', alpha: pa });
      P.unclip();
      if (nk > 0 && nk < 1) P.fill(nx0 + reveal, ui.p(py + 3), 2 * gs, ui.p(ph - 6), '#f6ead0', 0.9);
      const sub = [clean(v.title), note].filter(Boolean).join('  -  ').toUpperCase();
      if (sub) ui.big(sub, cx, cy + H / 2 + 5, 4.5, { color: '#e8d8c0', align: 'center', alpha: clamp01((bar.t - 1.2) * 3) * (1 - gone) });
    }
    // STAGGER: stamped over the bar's right end while the boss reels
    this.stagA = v.stagger && bar.shatterT < 0 ? Math.min(1, this.stagA + dt * 7) : Math.max(0, this.stagA - dt * 3);
    if (this.stagA > 0.01) {
      const pop = 1 + (1 - easeOutBack(Math.min(1, this.stagA))) * 0.6;
      const sc = 9 * pop, sx = cx + L / 2 - 24 + Math.sin(this.t * 60) * (v.stagger ? 0.5 : 0), sy = top - 14 - (sc - 9) / 2;
      ui.big('STAGGER', sx + 0.8, sy + 1.8, sc, { color: '#000000', outline: '#000000', shadow: null, align: 'center', alpha: this.stagA * 0.28 });
      ui.big('STAGGER', sx, sy, sc, { color: '#ffd860', color2: '#fff8d8', align: 'center', alpha: this.stagA });
    }
  }

  /** (v8e: the lacquer plates carry their own sheen; no caustic shimmer over them) */
  private shimmer(_ui: DUi, _x: number, _y: number, _w: number, _h: number, _seed: number, _alpha = 1) { /* none */ }

  // ---------------------------------------------------------------- 2D flourishes (UI px, real time)
  private fxDraw(ui: DUi, dt: number) {
    const P = ui.ui, gs = Math.max(1, Math.round(ui.k));
    for (const f of this.fx) {
      f.t += dt; f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.kind === 'chip') f.vy += 260 * dt; else if (f.kind === 'spark') f.vy += 90 * dt; else { f.vx *= 1 - dt * 3; f.vy *= 1 - dt * 2; }
      const q = clamp01(f.t / f.life), a = 1 - q;
      if (f.kind === 'puff') { const art = puffArt(Math.min(2, Math.floor(q * 3)) as 0 | 1 | 2); P.img(art, Math.round(f.x - (art.width * gs) / 2), Math.round(f.y - (art.height * gs) / 2), { w: art.width * gs, h: art.height * gs, alpha: a }); }
      else if (f.kind === 'chip') P.fill(Math.round(f.x), Math.round(f.y), gs, gs, '#3a1a24', a);
      else if (f.kind === 'glint') { const art = glintArt(q < 0.5 ? 1 : 0); P.img(art, Math.round(f.x - (art.width * gs) / 2), Math.round(f.y - (art.height * gs) / 2), { w: art.width * gs, h: art.height * gs, alpha: a }); }
      else { P.fill(Math.round(f.x), Math.round(f.y), gs, gs, f.hot ? '#ffffff' : '#9ae0ff', a); P.fill(Math.round(f.x - f.vx * 0.015), Math.round(f.y - f.vy * 0.015), gs, gs, f.hot ? '#ffe88a' : '#4aa8e8', a * 0.6); }
    }
    this.fx = this.fx.filter((f) => f.t < f.life);
    if (this.fx.length > 140) this.fx.splice(0, this.fx.length - 140);
  }

  // ---------------------------------------------------------------- v8f: the STREAK (combo counter), left middle
  /**
   * the blow count in big gold numerals, a small HITS, the rank word in gold leaf under a fine gold rule that drains
   * as the streak runs out of time. Shows from 3 blows; a new blow bumps the number, a rank-up stamps the word in
   * with a white glint. Fades out when the streak drops (keeping its last numbers while it fades).
   */
  private streakDraw(ui: DUi, dt: number, c: PlayerCombatHud | null, top: number) {
    const n = c?.streak ?? 0;
    const live = n >= 3;
    if (live) {
      if (n > this.streakShown) this.streakBump = 1;
      this.streakShown = n; this.streakLeft = c?.streakLeft ?? 0;
      if ((c?.streakRankIdx ?? 0) > this.streakRankIdx && c?.streakRank) this.streakBump = 1.4;
      this.streakRank = c?.streakRank ?? ''; this.streakRankIdx = c?.streakRankIdx ?? 0;
    } else if (n === 0 && this.streakA < 0.05) { this.streakShown = 0; this.streakRankIdx = 0; this.streakRank = ''; }
    this.streakA = clamp01(this.streakA + dt * (live ? 8 : -2.2));
    this.streakBump = Math.max(0, this.streakBump - dt * 4.5);
    if (this.streakA <= 0.01 || this.streakShown < 3) return;
    const a = this.streakA, x = M + 6, y = Math.max(top + 34, 128);
    const slide = (1 - easeOut(a)) * -14;
    const bump = this.streakBump > 1 ? 1 : this.streakBump;
    const cap = 19 * (1 + Math.sin(Math.min(1, bump) * Math.PI) * 0.16);
    const num = String(this.streakShown);
    const nw0 = ui.bigW(num, 19), rw = Math.max(nw0 + 34, this.streakRank ? ui.bigW(this.streakRank, 10) + 6 : 0, 60);
    // a dark lacquer band that fades out to the right, hairlines of gold leaf above and below
    const bx = x - 6 + slide, bw = rw + 40, by = y - 4, bh = 44;
    for (let i = 0; i < bw; i += 2) {
      const f = 1 - i / bw;
      ui.fill(bx + i, by, 2, bh, '#120810', 0.5 * f * f * a);
      ui.fill(bx + i, by, 2, 0.6, '#e8c060', 0.85 * f * a);
      ui.fill(bx + i, by + bh, 2, 0.6, '#8f6019', 0.7 * f * a);
    }
    const nw = ui.big(num, x + slide, y - (cap - 19) / 2, cap, { color: '#f3d98e', color2: '#fff6d6', alpha: a });
    ui.big('HITS', x + slide + nw + 3, y + 11, 6, { color: '#c8a060', alpha: a });
    // the rank word under a fine gold rule (the rule drains with the time left)
    const left = clamp01(this.streakLeft);
    ui.fill(x + slide, y + 22, rw, 1, '#2a1606', 0.6 * a);
    ui.fill(x + slide, y + 21.5, rw * left, 1, '#e8c060', a);
    ui.fill(x + slide + rw * left - 1, y + 21, 2, 2, '#fff6d6', a);
    if (this.streakRank) {
      const k = this.streakRankIdx, stamp = this.streakBump > 1 ? (this.streakBump - 1) / 0.4 : 0;
      const rc = 10 * (1 + stamp * 0.25);
      const col = k >= 5 ? '#ffb8a0' : k >= 3 ? '#ffe08a' : '#e8d4a8';
      ui.big(this.streakRank, x + slide, y + 25 - (rc - 10) / 2, rc, { color: col, color2: '#fff6d6', alpha: a });
      if (stamp > 0) ui.fill(x + slide - 2, y + 24, ui.bigW(this.streakRank, 10) + 4, 12, '#ffffff', 0.3 * stamp * a);
    }
    if ((c?.chain ?? 0) >= 2 && live) ui.big(`CHAIN x${c!.chain}`, x + slide + rw - ui.bigW(`CHAIN x${c!.chain}`, 5.5), y + 13, 5.5, { color: '#f0d8dc', alpha: a * 0.9 });
  }

  // ---------------------------------------------------------------- bottom left: the ability medallions
  /**
   * the skills (keys 1-4) as round brass porthole MEDALLIONS (src/ui/obj/medallion.ts): per-skill art behind glass, a
   * clockwise wipe of dark water while cooling down with the seconds over it, a glint + ring pulse + bubble burst when
   * ready again, a keycap on the rim, a sink when its key is pressed, a brass halo on the selected one
   */
  private hand(ui: DUi, dt: number, sk: SkillHudState | null) {
    const ids = (sk?.slots ?? []).map((x) => x?.id ?? '');
    if (ids.join('|') !== this.cardIds.join('|')) {
      for (const c of this.cards) c.root.removeFromParent();
      this.cards = (sk?.slots ?? []).map((sl) => (sl ? new AbilityMedallion(sl.id, { d: MD, color: sl.color }) : null)).filter((c): c is AbilityMedallion => !!c);
      for (const c of this.cards) this.stage.ui.add(c.root);
      this.cardIds = ids;
    }
    if (!sk) return;
    let k = 0;
    sk.slots.forEach((sl, i) => {
      if (!sl) return;
      const c = this.cards[k++]; if (!c) return;
      const x = HX + i * HS, y = ui.h - MD / 2 - 9;
      const hov = ui.hover(x - MD / 2, y - MD / 2, MD, MD) ? 1 : 0;
      const cd = sl.cdMax > 0 ? clamp01(sl.cd / sl.cdMax) : 0;
      const noMana = sl.mana > sk.mana;
      const ready = cd <= 0 && !noMana;
      const pressed = !!ui.ui.input?.down.has('Digit' + (i + 1));
      c.update(dt, { hover: hov, cd, ready, selected: i === sk.sel, pressed, noMana });
      this.stage.put(c.root, x, y, 30);
      // the key on a keycap set into the rim (top left), the cooldown seconds big over the water, MANA when short
      const kw = ui.ui.keycapW(String(i + 1));
      const lift = i === sk.sel ? 4 : 0;
      ui.ui.keycap(String(i + 1), ui.p(x - MD * 0.36) - Math.round(kw / 2), ui.p(y - MD * 0.36 - lift) - 7, false, pressed);
      if (cd > 0) ui.big(String(Math.ceil(sl.cd)), x, y - 6, 12, { color: '#ffffff', color2: '#cfe8f0', align: 'center' });
      else if (noMana) ui.big('MANA', x, y - 2.5, 5, { color: PAL.sea2, align: 'center' });
      // the ready burst: kit bubbles rise off the rim the moment it comes back
      if (this.cdPrev[i] > 0 && cd <= 0) for (let b = 0; b < 3; b++) ui.ui.bubble(ui.p(x - 4 + b * 4), ui.p(y - MD / 2), { r: 1, vy: -10 - b * 3 });
      this.cdPrev[i] = cd;
    });
  }
  private cdPrev: number[] = [0, 0, 0, 0];

  // ---------------------------------------------------------------- right: pickup cards
  /** the right margin of the toast column: on a touch screen it clears the PAUSE / BAG keys down the right edge */
  private rightM(ui: DUi) { return M + (PixelUI.touch ? 46 / ui.k : 0); }
  private pickups(ui: DUi, dt: number) {
    for (const c of this.picks) c.t += dt;
    for (const c of this.picks) if (c.t >= c.life) c.model.removeFromParent();
    this.picks = this.picks.filter((c) => c.t < c.life);
    let ty = 70;
    for (const c of this.picks) {
      c.y = lerp(c.y, ty, 1 - Math.exp(-dt * 10));
      const nw = ui.bigW(c.title, 7), kw = ui.bigW(c.kind, 4.5);
      const maxW = Math.min(220, ui.w * 0.36);
      let sub = c.sub;
      const subMax = maxW - 44;
      while (sub.length > 4 && ui.bigW(sub, 4.5) > subMax) sub = sub.slice(0, -2).trimEnd() + '…'.replace('…', '');
      if (sub !== c.sub && !sub.endsWith('.')) sub = sub.replace(/[ .,]*$/, '') + '...';
      const cw = Math.round(Math.max(136, Math.min(maxW, Math.max(nw, kw, ui.bigW(sub, 4.5)) + 48))), ch = 37;
      const inK = easeOutBack(c.t * 3.2), outK = clamp01((c.t - c.life + 0.35) / 0.35) ** 2;
      const x = ui.w - this.rightM(ui) - cw + (1 - inK) * (cw + 24) + outK * (cw + 24);
      const y = c.y;
      const a = 1 - outK;
      const R = ramp(c.color);
      if (BOXES) this.planes.draw(plate(ui.p(cw), ui.p(ch), 'lacquer', { rim: c.color }), ui.p(x), ui.p(y), { alpha: a });
      if (BOXES) this.planes.draw(plate(ui.p(29), ui.p(29), 'disc', { face: '#2a5a60' }), ui.p(x + 4), ui.p(y + 4), { alpha: a });
      // a fresh card glows with its rarity for a moment
      if (c.t < 0.5) ui.fill(x + 1, y + 1, cw - 2, ch - 2, R[5], (0.5 - c.t) * 0.6);
      const cells = (c.model.userData.cells as number[] | undefined) ?? [1];
      c.model.scale.setScalar((22 / Math.max(1, ...cells)) * (1 + Math.max(0, 0.3 - c.t) * 1.4));
      c.model.rotation.set(0.3, -0.6 + Math.sin(this.t * 1.6 + c.y) * 0.6, 0);
      c.model.visible = a > 0.05;
      this.stage.put(c.model, x + 18.5, y + 18.5, 40);
      const tx = x + 37;
      ui.big(c.title, tx, y + 6, 7, { color: R[4], alpha: a });
      if (c.kind) ui.big(c.kind, tx, y + 16.5, 4.5, { color: R[3], alpha: a });
      if (sub) ui.big(sub, tx, y + 25, 4.5, { color: PAL.kelp2, alpha: a });
      ty += ch + 5;
    }
    this.codexNotes(ui, dt, ty);
  }

  /** the codex notes, one at a time, under the pickup cards: a cream journal slip, the creature on a medallion */
  private codexNotes(ui: DUi, dt: number, ty: number) {
    const n = this.notes[0];
    for (const q of this.notes) if (q !== n && q.model) q.model.visible = false;
    if (!n) return;
    n.t += dt;
    const life = this.notes.length > 1 ? 2.2 : 3;
    if (n.t >= life) { n.model?.removeFromParent(); this.notes.shift(); return; }
    if (n.y < 0) n.y = ty;
    n.y = lerp(n.y, ty, 1 - Math.exp(-dt * 10));
    const head = 'NEW IN THE CODEX';
    const cw = Math.round(Math.max(134, Math.max(ui.bigW(n.name, 7), ui.bigW(head, 4.5) + 12) + 50)), ch = 33;
    const inK = easeOutBack(n.t * 3.2), outK = clamp01((n.t - life + 0.35) / 0.35) ** 2;
    const x = ui.w - this.rightM(ui) - cw + (1 - inK) * (cw + 24) + outK * (cw + 24), y = n.y, a = 1 - outK;
    // v8h R10: no journal slip: the note floats over a soft haze beside its live 3D creature
    softBackdrop(ui.ui.ctx, ui.p(x), ui.p(y - 2), ui.p(cw + 6), ui.p(ch + 4), 0.7 * a);
    if (BOXES) this.planes.draw(plate(ui.p(27), ui.p(27), 'disc', { face: '#b8d4cc', rim: PAL.brass }), ui.p(x + 4), ui.p(y + 3), { alpha: a });
    if (n.model) {
      n.model.visible = a > 0.05;
      n.model.scale.setScalar(22 * (n.model.userData.fit as number) * (1 + Math.max(0, 0.3 - n.t) * 1.2));
      n.model.rotation.set(0.15, -0.7 + Math.sin(this.t * 1.4) * 0.5, 0);
      this.stage.put(n.model, x + 17.5, y + 16.5, 40);
    }
    drawTurntable(ui.ui.ctx, itemTurntable('recipeScroll'), ui.p(x + 35), ui.p(y + 3), ui.p(10), ui.p(10), { t: this.t, turn: 0.5, alpha: a });
    ui.big(head, x + 47, y + 5, 4.5, { color: '#ffd77a', alpha: a });
    ui.big(n.name, x + 36, y + 16, 7.5, { color: '#f6ecd2', alpha: a });
  }

  // ---------------------------------------------------------------- title toasts and the floor's area card
  private toastsDraw(ui: DUi, dt: number, hidden: boolean) {
    for (const c of this.toasts) c.t += dt;
    this.toasts = this.toasts.filter((c) => c.t < c.life);
    for (const c of this.toasts) {
      const outK = clamp01((c.t - c.life + 0.45) / 0.45);
      if (c.area) {
        // a lacquered board eases down across the upper screen, the name stamped into it letter by letter, the sub
        // line on a velvet strip under it
        // (below the top row of instruments and the resource strip)
        const cy = Math.max(ui.h * 0.3, 122), cap = 20;
        const tw = ui.bigW(c.title, cap);
        const pw = Math.min(ui.w - 24, tw + 96), phh = cap + 22;
        const drop = easeOutBack(c.t * 2.6), sw = Math.sin(c.t * 3.1) * Math.max(0, 1 - c.t) * 2.5;
        const px = ui.w / 2 - pw / 2 + sw, py = cy - 11 - (1 - drop) * 40 - outK * 8;
        const pa = clamp01(c.t * 5) * (1 - outK);
        // (planes drawn BEHIND the HUD's plates and cards, so the plank never covers an instrument)
        if (BOXES) this.planes.draw(plate(ui.p(pw), ui.p(phh), 'board', { rope: [ui.p(18), ui.p(pw) - ui.p(31)], plank: Math.round(ui.p(phh) / 2) }), ui.p(px), ui.p(py), { alpha: pa, back: true });
        if (BOXES) this.planes.draw(solid('#000000'), ui.p(px + 3), ui.p(py + phh), { w: ui.p(pw - 6), h: ui.p(3), alpha: pa * 0.3, back: true });
        const chars = [...c.title];
        let lx = ui.w / 2 - tw / 2 + sw;
        chars.forEach((ch, i) => {
          const lt = c.t - 0.25 - i * 0.045;
          const k = clamp01(lt * 6);
          const w = ui.bigW(ch === ' ' ? 'I' : ch, cap) - 1 / ui.k;
          if (k > 0 && ch !== ' ') ui.big(ch, lx, py + (phh - cap) / 2 - 1 - (1 - easeOutBack(k)) * 14, cap, { color: c.color, color2: PAL.brass2, alpha: k * (1 - outK) });
          lx += ch === ' ' ? w * 0.7 : w;
        });
        const sa = clamp01((c.t - 0.7) * 3) * (1 - outK);
        if (c.sub && sa > 0) {
          const sw2 = ui.bigW(c.sub, 6.5) + 20, sy = py + phh + 4;
          if (BOXES) this.planes.draw(plate(ui.p(sw2), ui.p(14), 'well', { face: PAL.ink }), ui.p(ui.w / 2 - sw2 / 2), ui.p(sy), { alpha: sa * 0.95, back: true });
          ui.big(c.sub, ui.w / 2, sy + 3.5, 6.5, { color: PAL.cream, align: 'center', alpha: sa });
        }
        continue;
      }
      if (c.banner) {
        // the slam: the title starts big and lands on its plate, a shake as it hits, then it lifts away
        // (lower when the floor's area card is still up, so they never stack)
        const cy = ui.h * (this.toasts.some((q) => q.area) ? 0.5 : 0.36), cap = 20;
        const st = clamp01(c.t / 0.16), capNow = cap * (1 + (1 - st) * 0.8);
        if (st >= 1 && !c.landed) { c.landed = true; audio.play('thud_heavy1', { vol: c.banner === 'danger' ? 0.45 : 0.25, dry: true }); }
        const a = clamp01(c.t * 7) * (1 - outK);
        const shake = c.t > 0.16 && c.t < 0.4 ? Math.sin(c.t * 90) * (0.4 - c.t) * 6 : 0;
        const tw = ui.bigW(c.title, cap);
        const y = cy - outK * 10;
        if (c.banner === 'danger') {
          const rw = tw + 70, rh = 38;
          if (BOXES) this.planes.draw(plate(ui.p(rw), ui.p(rh), 'nameplate'), ui.p(ui.w / 2 - rw / 2 + shake), ui.p(y - rh / 2), { alpha: a * st, shadow: 3 });
        } else {
          // a lacquered board with a gold rule
          const rw = tw + 70, rh = 36;
          if (BOXES) this.planes.draw(plate(ui.p(rw), ui.p(rh), 'board', { rope: [9, ui.p(rw) - 15], plank: 17 }), ui.p(ui.w / 2 - rw / 2 + shake), ui.p(y - rh / 2), { alpha: a * st, shadow: 3 });
          this.shimmer(ui, ui.w / 2 - rw / 2 + shake, y - rh / 2, rw, rh, 2.2, a * st);
        }
        ui.big(c.title, ui.w / 2 + shake, y - capNow / 2 - 1, capNow, { color: c.banner === 'danger' ? c.color : PAL.brass2, color2: c.banner === 'danger' ? '#ff9a84' : '#f8e0a0', align: 'center', alpha: a });
        const sa = clamp01((c.t - 0.35) * 4) * (1 - outK);
        if (c.sub && sa > 0) {
          const sw = ui.bigW(c.sub, 6) + 18, sy = y + 22;
          if (BOXES) this.planes.draw(plate(ui.p(sw), ui.p(14), 'well', { face: PAL.ink }), ui.p(ui.w / 2 - sw / 2), ui.p(sy), { alpha: sa * 0.95 });
          ui.big(c.sub, ui.w / 2, sy + 4, 6, { color: PAL.cream, align: 'center', alpha: sa });
        }
        continue;
      }
      // the toast: a ribbon drops in at the top centre
      const inK = easeOutBack(c.t * 3.5);
      const cap = 9, tw = ui.bigW(c.title, cap), sw = c.sub ? ui.bigW(c.sub, 5.5) : 0;
      const rw = Math.max(tw + 50, sw + 30), rh = 21;
      // between the vitals and the navigation instrument; below them when the top row has no room
      const [gl, gr] = this.topGap, fits = hidden || ui.w / 2 - rw / 2 > gl + 4 && ui.w / 2 + rw / 2 < gr - 4;
      const x = ui.w / 2 - rw / 2, y = (hidden ? 14 : fits ? 12 : 96) - (1 - inK) * 30 - outK * 20;
      const a = clamp01(c.t * 5) * (1 - outK);
      if (BOXES) this.planes.draw(plate(ui.p(rw), ui.p(rh), 'ribbon', { rim: '#2c6b70' }), ui.p(x), ui.p(y), { alpha: a });
      ui.big(c.title, ui.w / 2, y + 5, cap, { color: c.color, align: 'center', alpha: a });
      if (c.sub) {
        const sy = y + rh + 3;
        const pw = sw + 14;
        if (BOXES) this.planes.draw(plate(ui.p(pw), ui.p(11), 'well', { face: PAL.ink }), ui.p(ui.w / 2 - pw / 2), ui.p(sy), { alpha: a * 0.92 });
        ui.big(c.sub, ui.w / 2, sy + 2.5, 5.5, { color: PAL.cream, align: 'center', alpha: a });
      }
    }
  }
}

/** a dark vignette (UI px): the deep closing in from the edges in five stepped bands, clear in the middle */
const vigCache = new Map<string, HTMLCanvasElement>();
function vignette(w: number, h: number): HTMLCanvasElement {
  const key = `${w}|${h}`;
  let c = vigCache.get(key);
  if (c) return c;
  c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d')!, img = x.createImageData(w, h), D = img.data;
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    const dx = (px - w / 2) / (w * 0.62), dy = (py - h / 2) / (h * 0.66), d = Math.hypot(dx, dy) + Math.sin(px * 0.05 + py * 0.03) * 0.015;
    const band = Math.max(0, Math.min(5, Math.floor((d - 0.38) * 14)));
    const i = (py * w + px) * 4; D[i] = 2; D[i + 1] = 6; D[i + 2] = 12; D[i + 3] = [0, 60, 110, 160, 205, 240][band];
  }
  x.putImageData(img, 0, 0);
  vigCache.set(key, c);
  if (vigCache.size > 6) vigCache.clear();
  return c;
}
function lerpHex(a: string, b: string, t: number) {
  const A = new THREE.Color(a), B = new THREE.Color(b);
  return '#' + A.lerp(B, clamp01(t)).getHexString();
}

// ------------------------------------------------------------------ pixel line helpers (UI px)
/** a rope from (x0, y0) to (x1, y1), w px thick: twisted strands (two tones alternating along it), a dark edge */
function ropePx(P: PixelUI, x0: number, y0: number, x1: number, y1: number, w: number) {
  const lo = '#5a3a1c', mid = '#a8834e', hi = '#d8b878';
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
  for (let i = 0; i <= n; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / n), y = Math.round(y0 + ((y1 - y0) * i) / n);
    const tw = Math.floor(i / Math.max(1, w * 2)) % 2 === 0;
    if (steep) { P.fill(x - 1, y, 1, 1, lo); P.fill(x, y, w, 1, tw ? hi : mid); P.fill(x + w, y, 1, 1, lo); }
    else { P.fill(x, y - 1, 1, 1, lo); P.fill(x, y, 1, w, tw ? hi : mid); P.fill(x, y + w, 1, 1, lo); }
  }
}
/** a hairline crack from (x0, y0) to (x1, y1): an ink line with a pale lip under it */
function linePx(P: PixelUI, x0: number, y0: number, x1: number, y1: number, hi: string, ink: string) {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / n), y = Math.round(y0 + ((y1 - y0) * i) / n);
    P.fill(x, y + 1, 1, 1, hi, 0.55);
    P.fill(x, y, 1, 1, ink);
  }
}
/** the scar left where a phase notch broke off the boss bar: a short zigzag crack down through the bar at x */
function crackMark(P: PixelUI, x: number, cy: number, gs: number, half: number) {
  let px = x, py = cy - half;
  const pts: [number, number][] = [[px, py]];
  for (let i = 0; py < cy + half; i++) { py += 2 * gs; px = x + ((i % 2) ? gs : -gs); pts.push([px, Math.min(py, cy + half)]); }
  for (let i = 0; i < pts.length - 1; i++) linePx(P, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], '#fff4dc', '#170d14');
}
/** the kill's cracks across a boss bar (D, about its centre): a long jagged split along it and a few branching down */
function makeCracks(L: number, H: number): [number, number][][] {
  const out: [number, number][][] = [];
  const main: [number, number][] = [];
  for (let x = -L / 2 + 2; x <= L / 2 - 2; x += 5 + Math.random() * 5) main.push([x, (Math.random() - 0.5) * H * 0.5]);
  out.push(main);
  for (let i = 0; i < 6; i++) {
    const s = main[Math.floor(Math.random() * main.length)], dir = Math.random() < 0.5 ? -1 : 1;
    out.push([[s[0], s[1]], [s[0] + (Math.random() - 0.5) * 6, s[1] + dir * H * 0.3], [s[0] + (Math.random() - 0.5) * 8, dir * H * 0.48]]);
  }
  return out;
}
