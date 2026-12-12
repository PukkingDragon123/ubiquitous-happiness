// The dungeon-run HUD (v8i P10, "the pixel instrument set"): everything on the ONE pixel UI grid (src/ui/pixel/ui.ts
// at ~640 x 360 UI px, blown up by a whole number), hand-drawn sprites from src/ui/px/sprites.ts animated a pixel at
// a time; the only 3D left are windows into the world: our live blobfish and the item models on the pickup cards.
//
//   top left      THE CLUSTER: our big blobfish (src/ui/obj/portrait.ts) floats free and reacts (flinches on a
//                 hit, goes pale on the last mask, pants when out of energy, wiggles on a heal). Beside it:
//     JELLY      one gelatinous glass tube, a soft LOBE per mask (src/combat/types.ts masksFor). Its surface is a
//                spring sim (columns coupled to their neighbours) that sloshes on a hit, its right end a wobbling
//                meniscus that springs to the new level. A hit: a white flash, a 2 px shake, the jelly drops and a
//                pale damage TRAIL drains after it. A heal: the jelly flows in and the lobe squash-wobbles. On the
//                last mask the tube pulses coral.
//     ENERGY     a glass coil in a brass winding: the charge with sprite LIGHTNING crawling through it, a pale
//                chip of what was just spent, gold in bullet time / riposte, coral when the guard breaks, sparks
//                when full, a fizzle when empty
//     CLAM       the heal clam (snaps open while eating) and its pearls, one per charge; a spent pearl pops
//                The ability MEDALLIONS sit bottom left: brass portholes round the skill's art, a dark dithered
//                cooldown wipe with the seconds, a glint orbiting when ready, a sink when pressed.
//   under it      the SATCHEL: counters that just changed float in with a +N pop, then go
//   top right     the AREA's name floating in brass, letters dropping in; a rope under it; pips per encounter
//                 (lit when cleared), the boss's skull, the rope home and how many floors away
//   bottom centre the BOSS bar: pixel art themed per boss (src/ui/px/bossbar.ts)
//   right         PICKUP cards (the item's 3D model in a brass slot) and CODEX notes; centre: TITLE toasts,
//                 BANNERS and the floor's AREA card, all floating text with rope rules and knots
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
import { pixelShadeAll } from './obj/pixtex';
import { Portrait } from './obj/portrait';
import { HEAL_ITEM, hpify } from '../combat/types';
import { medalArt } from './obj/medallion';
import { PixelBossBar, type BossBarView } from './px/bossbar';
import { itemModel } from '../backpack/models';
import { audio } from '../audio/audio';
import { spr, nine, ropeRun, PixBuf, COL } from './px/kit';
import { JELLY_LOBE, JELLY_CAPL, JELLY_CAPR, COIL_TILE, COIL_CAPL, COIL_CAPR, BOLT, CLAM_SHUT, CLAM_OPEN, MEDAL } from './px/sprites';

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

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutBack = (t: number) => { const c = 1.9; t = clamp01(t) - 1; return 1 + (c + 1) * t * t * t + c * t * t; };
/** HUD strings: drop glyphs Alagard doesn't carry */
const clean = (s: string) => s.replace(/[✓✔]/g, '').replace(/[^\x20-\x7E·]/g, '').replace(/·/g, '-').trim();
type Counter = 'pearls' | 'keys' | 'bombs' | 'pack' | 'hp';
type SatchelKey = 'pearls' | 'keys' | 'bombs' | 'pack';

interface PickCard { id: string; title: string; sub: string; kind: string; color: string; t: number; life: number; y: number; model: THREE.Object3D }
interface Toast { title: string; sub: string; color: string; t: number; life: number; area?: boolean; banner?: 'danger' | 'gold'; landed?: boolean }
interface CodexNote { name: string; model: THREE.Object3D | null; t: number; y: number }
/** a pixel flourish (UI px): a dust puff, a chip, a glint, a spark, a bubble */
interface Fx { kind: 'puff' | 'chip' | 'glint' | 'spark' | 'bubble'; x: number; y: number; vx: number; vy: number; t: number; life: number; col?: string }

// ------------------------------------------------------------------ layout (UI px)
const M = 6;
/** the blobfish: centre and model scale */
const PCX = 46, PCY = 42, PSCALE = 44;
/** the jelly tube's top left; the coil and the clam stack under it */
const TX = 92, TY = 9;
/** medallion size and spacing */
const MD = 22, MS = 27;
/** the coil's sections */
const COILN = 12;
/** the satchel's glyphs */
const SAT_SPR: Record<SatchelKey, string> = { pearls: 'gPearl', keys: 'gKey', bombs: 'gBomb', pack: 'gBag' };

const tubeRows = (n: number) => JELLY_CAPL.rows.map((r, y) => r + JELLY_LOBE.rows[y].repeat(n) + JELLY_CAPR.rows[y]);
const coilRows = COIL_CAPL.rows.map((r, y) => r + COIL_TILE.rows[y].repeat(COILN) + COIL_CAPR.rows[y]);

export class Hud {
  private pixT = 0;
  ui = new PixelUI();
  get layer(): { scene: THREE.Scene; camera: THREE.Camera } { return this.ui.layer; }
  stage = new UiStage();
  /** canvases drawn behind the 3D pieces (UI px): DungeonHud draws its panels here too */
  planes = new PlanePool(this.stage);
  private t = 0;
  private prev: HudData | null = null;
  private portrait = new Portrait();
  /** real time (the coil, the jelly and the sparks live through bullet time) */
  private realLast = performance.now(); private realT = 0; private realDt = 0;
  // the jelly tube
  private jb = new PixBuf(64, 15);
  private jN = -1; private jTpl: string[] = [];
  private E = -1; private vE = 0; private T = -1; private tHold = 0;
  private wh: number[] = []; private wv: number[] = []; private wob = 0;
  private hitT = -9; private healAt: number[] = [];
  // the coil
  private cb = new PixBuf(coilRows[0].length, 8);
  private enChip = 1; private enChipHold = 0; private wasFull = true; private wasEmpty = false;
  private parryFlash = 0;
  // the clam
  private lastFlasks = -1; private pearlPopAt = -99; private pearlPopI = -1; private clamHop = 0; private pearlFx = true;
  // flourishes
  private fx: Fx[] = [];
  // the satchel
  private vals: Record<SatchelKey, number> = { pearls: -1, keys: -1, bombs: -1, pack: -1 };
  private pops: { k: SatchelKey; n: number; t: number }[] = [];
  private changedAt: Record<SatchelKey, number> = { pearls: -99, keys: -99, bombs: -99, pack: -99 };
  private satA = 0;
  // the sign
  private signName = ''; private signT = 0;
  // the boss
  private bar: PixelBossBar | null = null;
  // the medallions
  private cdPrev: number[] = [0, 0, 0, 0]; private readyT: number[] = [-9, -9, -9, -9];
  private md = new PixBuf(14, 14);
  // cards and toasts
  private picks: PickCard[] = [];
  private notes: CodexNote[] = [];
  private toasts: Toast[] = [];
  private streakA = 0; private deathT = 0;

  constructor() {
    this.stage.ui.add(this.portrait.root);
  }

  resize(w: number, h: number, pr: number) { this.ui.resize(w, h, pr); }

  /** a title toast at the top centre (area changes, secrets, "SENT HOME") */
  title(title: string, sub = '', color: string = COL.cream, life = 3) {
    this.toasts = this.toasts.filter((c) => c.area);
    this.toasts.push({ title: clean(title), sub: clean(sub), t: 0, life, color });
  }
  /** a big moment across the middle (boss intro, CHALLENGE, CLEARED, VICTORY): a newer banner replaces an older one */
  banner(title: string, sub = '', style: 'danger' | 'gold' = 'gold', life = 2.8) {
    this.toasts = this.toasts.filter((c) => !c.banner);
    for (const c of this.toasts) if (c.area) c.life = Math.min(c.life, c.t + 0.45);
    this.toasts.push({ title: clean(title).toUpperCase(), sub: clean(sub).toUpperCase(), t: 0, life, color: style === 'danger' ? COL.coral2 : COL.brass3, banner: style });
  }
  /** a creature met for the first time: a note slides into the right-hand lane with the creature turning beside it */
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
  areaCard(name: string, sub = '', color: string = COL.cream, life = 4.2) {
    this.toasts = this.toasts.filter((c) => !c.area);
    this.toasts.push({ title: clean(name).toUpperCase(), sub: clean(sub).toUpperCase(), t: 0, life, color, area: true });
    audio.play('thud_heavy1', { vol: 0.35, dry: true });
  }
  /** an item pickup card on the right: the item's model turning in a brass slot, the name in its rarity colour */
  pickup(itemId: string, name?: string, sub?: string) {
    const d = ITEMS[itemId];
    if (this.picks.length >= 3) { const old = this.picks.shift()!; old.model.removeFromParent(); }
    const model = itemModel(itemId);
    this.stage.ui.add(model);
    const col = d ? RARITY_COLOR[d.rarity] : COL.cream;
    const line = hpify(sub ?? (d ? (statLines(itemId, 1)[0]?.text ?? d.desc) : ''));
    const y0 = this.picks.length ? this.picks[this.picks.length - 1].y + 34 : 64;
    this.picks.push({ id: itemId, title: clean(name ?? d?.name ?? itemId), sub: clean(line), kind: d ? `${d.rarity} ${d.kind}`.toUpperCase() : '', t: 0, life: 3.8, color: col, y: y0, model });
  }
  /** bounce a counter: the satchel shows it ('hp': the blobfish gives a happy wiggle) */
  flash(what: Counter) { if (what === 'hp') this.portrait.happy(); else this.changedAt[what] = this.t; }

  /** begin + draw + end on the HUD's own PixelUI */
  draw(dt: number, s: HudData, input: Input | null = null) {
    this.ui.begin(input, dt);
    this.drawInto(this.ui, dt, s);
    this.ui.end();
  }

  /** draw into any PixelUI between its begin() and end() (the planes pool restarts here: add panels after it) */
  drawInto(P: PixelUI, dt: number, s: HudData) {
    this.t += dt;
    const now = performance.now(); this.realDt = Math.min(0.05, Math.max(0, (now - this.realLast) / 1000)); this.realLast = now; this.realT += this.realDt;
    this.stage.attach(P);
    this.planes.begin();
    this.stage.ui.scale.setScalar(1);
    if ((this.pixT -= dt) <= 0) { this.pixT = 0.5; pixelShadeAll(this.stage.ui); }
    this.animate(dt, s);
    const on = !s.hidden;
    for (const o of this.stage.ui.children) o.visible = on;
    // the death moment: the dark closes in
    this.deathT = on && s.hp <= 0 && s.maxHp > 0 ? this.deathT + dt : 0;
    if (this.deathT > 0) P.fill(0, 0, P.w, P.h, COL.ink, Math.min(0.85, this.deathT * 0.45));
    if (on) {
      const vit = this.vitals(P, dt, s);
      this.satchel(P, dt, vit.bottom);
      this.sign(P, dt, s);
      const handR = this.medallions(P, dt, s.skills ?? null);
      this.bossBar(P, dt, s.boss && s.boss.visible !== false ? s.boss : null, handR, s.bossNote ?? '');
      this.pickups(P, dt);
      this.streak(P, s.combat ?? null, vit.bottom + (this.satA > 0.05 ? 16 : 2));
      this.fxDraw(P, this.realDt);
    } else {
      for (const p of this.picks) p.t += dt;
    }
    if (!s.menu) this.toastsDraw(P, dt);
    this.prev = { ...s, combat: s.combat ? { ...s.combat } : s.combat };
  }

  // ---------------------------------------------------------------- change detection
  private animate(dt: number, s: HudData) {
    const p = this.prev;
    const mNow = Math.max(0, Math.round(s.hp)), maxM = Math.max(0, Math.round(s.maxHp));
    while (this.healAt.length < Math.max(maxM, 16)) this.healAt.push(-99);
    if (p && s.maxHp > 0 && p.maxHp > 0) {
      const mWas = Math.max(0, Math.round(p.hp));
      if (mNow < mWas) {
        // a hit: flash, shake, slosh; the trail keeps what it took for a moment
        this.hitT = this.t;
        this.T = Math.max(this.T, this.E); this.tHold = 0.5;
        this.wob = 1.6;
        for (let x = 0; x < this.wv.length; x++) this.wv[x] += Math.sin(x * 0.45 + this.t * 3) * 9 + (Math.random() - 0.5) * 6;
        this.vE -= 40;
        this.portrait.hurt(mWas - mNow);
        audio.play('snap1', { vol: 0.3, rate: 1.3, dry: true });
        audio.play('squish1', { vol: 0.2, rate: 1.4, dry: true });
      } else if (mNow > mWas) {
        // a heal: the jelly flows in, each lobe it reaches squash-wobbles
        for (let i = mWas; i < mNow; i++) this.healAt[i] = this.t + (i - mWas) * 0.1;
        this.T = -1; this.tHold = 0;
        this.wob = Math.max(this.wob, 1);
        for (let x = 0; x < this.wv.length; x++) this.wv[x] += Math.sin(x * 0.3) * 4;
        this.portrait.heal();
        audio.play('squish1', { vol: 0.2, rate: 1.1, dry: true });
      }
      const pm = Math.round(p.maxHp);
      if (maxM > pm) for (let i = pm; i < maxM; i++) this.healAt[i] = this.t + (i - pm) * 0.1;
      if (s.combat?.lastParry && s.combat.lastParryAge < (p.combat?.lastParryAge ?? 99)) this.parryFlash = 1;
    }
    this.parryFlash = Math.max(0, this.parryFlash - dt * 3);
    // the clam: a spent charge pops its pearl; a refill makes it hop
    const fl = s.combat?.flasks ?? -1;
    if (this.lastFlasks >= 0 && fl >= 0 && fl < this.lastFlasks) { this.pearlPopAt = this.t; this.pearlPopI = fl; this.pearlFx = false; audio.play('pop_b', { vol: 0.35, dry: true }); }
    if (this.lastFlasks >= 0 && fl > this.lastFlasks) { this.clamHop = 1; audio.play('k_glass1', { vol: 0.2, rate: 1.4, dry: true }); }
    this.lastFlasks = fl;
    this.clamHop = Math.max(0, this.clamHop - dt * 3);
    // the satchel's counters
    const vals: Record<SatchelKey, number> = { pearls: s.pearls, keys: s.keys, bombs: s.bombs, pack: s.pack?.used ?? 0 };
    for (const k of Object.keys(vals) as SatchelKey[]) {
      const was = this.vals[k], v = vals[k];
      if (was >= 0 && v !== was) {
        this.pops.push({ k, n: v - was, t: 0 }); this.changedAt[k] = this.t;
        if (v > was) this.portrait.happy();
      }
      this.vals[k] = v;
    }
    for (const q of this.pops) q.t += dt;
    this.pops = this.pops.filter((q) => q.t < 1.2).slice(-6);
  }

  // ---------------------------------------------------------------- top left: the cluster
  private vitals(P: PixelUI, dt: number, s: HudData): { right: number; bottom: number } {
    const c = s.combat ?? null, hasHp = s.maxHp > 0;
    const masks = Math.max(0, Math.round(s.hp)), maxM = Math.max(0, Math.round(s.maxHp));
    const ht = this.t - this.hitT;
    const shake = ht < 0.25 ? (Math.floor(ht * 30) % 2 ? 1 : -1) : 0;
    const hasEn = !!c && c.staminaMax > 0;
    const en = hasEn ? clamp01(c!.stamina / c!.staminaMax) : undefined;
    this.portrait.update(dt, { masks: hasHp ? masks : 3, maxMasks: hasHp ? maxM : 3, energy: en, dry: s.dry ? s.dry.v : null, land: !!s.dry?.land, hat: s.hat });
    this.portrait.root.scale.setScalar(PSCALE);
    this.stage.put(this.portrait.root, PCX + shake, PCY + 4, 20);
    if (s.dry) this.dryBeads(P, s.dry);
    let right = PCX + 36, y = TY;
    if (hasHp) { right = Math.max(right, TX + this.jelly(P, TX, y, masks, maxM)); y += 16; }
    if (hasEn) { right = Math.max(right, TX + 4 + this.coil(P, TX + 4, y, c!, !!s.fight)); y += 10; }
    if (c && (c.flasksMax ?? 0) > 0) { right = Math.max(right, this.clam(P, TX + 2, y + 1, c)); y += 15; }
    return { right: right + 4, bottom: Math.max(PCY + 34, y) };
  }

  /** the JELLY tube; returns its width */
  private jelly(P: PixelUI, x0: number, y0: number, masks: number, maxM: number): number {
    const n = Math.max(1, Math.min(14, maxM));
    if (n !== this.jN) {
      this.jN = n; this.jTpl = tubeRows(n);
      const W = this.jTpl[0].length;
      this.wh = new Array(W).fill(0); this.wv = new Array(W).fill(0);
    }
    const tpl = this.jTpl, W = tpl[0].length;
    const Et = masks <= 0 ? 5 : masks >= n ? W + 2 : 8 + 12 * masks;
    if (this.E < 0) { this.E = Et; this.T = Et; }
    // the meniscus springs to the level (a little overshoot), the trail holds then drains
    const h = 1 / 240;
    for (let acc = 0; acc < this.realDt; acc += h) {
      const a = (Et - this.E) * 160 - this.vE * 12;
      this.vE += a * h; this.E += this.vE * h;
      // the surface: each column springs home and pulls its neighbours
      const wh = this.wh, wv = this.wv;
      for (let x = 0; x < W; x++) {
        const l = wh[Math.max(0, x - 1)], r = wh[Math.min(W - 1, x + 1)];
        wv[x] += (-30 * wh[x] + 500 * (l + r - 2 * wh[x]) - 2.6 * wv[x]) * h;
      }
      for (let x = 0; x < W; x++) wh[x] += wv[x] * h;
    }
    if (this.tHold > 0) this.tHold -= this.realDt; else this.T = Math.max(this.E, this.T - this.realDt * 60);
    if (this.T < this.E) this.T = this.E;
    this.wob = Math.max(0, this.wob - this.realDt * 1.3);
    const ht = this.t - this.hitT, flash = ht >= 0 && ht < 0.09;
    const shk = ht >= 0 && ht < 0.22 ? (Math.floor(ht * 36) % 2 ? 2 : -2) : 0;
    const low = masks === 1 && maxM > 1, pulse = low && Math.sin(this.realT * 7) > 0.15;
    const wall: Record<string, string> | null = flash ? { p: 'E', m: 'B' } : pulse ? { p: 'x', m: 'w' } : null;
    const bulgeOf = (li: number) => { const tau = this.t - this.healAt[li]; return tau < 0 ? 0 : tau < 0.07 ? 1 : tau < 0.14 ? -1 : tau < 0.21 ? 1 : 0; };
    const E = this.E, T = this.T, wob = this.wob, rt = this.realT;
    const b = this.jb; b.resize(W, 15); b.clear();
    for (let X = 0; X < W; X++) {
      const li = X < 8 ? -1 : Math.min(n - 1, Math.floor((X - 8) / 12));
      const bu = li >= 0 && X > 8 + li * 12 ? bulgeOf(li) : 0;
      const lx = X < 8 ? -1 : (X - 8) % 12;
      const surf = 3 + Math.max(-1, Math.min(2, Math.round(this.wh[X] + 0.5 * Math.sin(rt * 2.1 + X * 0.33))));
      for (let Y = -1; Y <= 13; Y++) {
        const sy = bu === 0 ? Y : bu > 0 ? (Y < 6 ? Y + 1 : Y > 6 ? Y - 1 : 6) : (Y < 6 ? Y - 1 : Y > 6 ? Y + 1 : 6);
        if (sy < 0 || sy > 12) continue;
        const ch = tpl[sy][X];
        if (ch === '.') continue;
        if (ch !== '_') { b.set(X, Y + 1, wall?.[ch] ?? ch); continue; }
        // the interior
        const bul = Math.round(2 * (1 - ((sy - 6) / 5.5) ** 2) + wob * Math.sin(rt * 15 + sy * 0.9) * 1.4);
        let k: string;
        if (X < E + bul) {
          if (sy < surf) k = 'l';
          else if (flash) k = 'E';
          else if (sy === surf) k = 'B';
          else {
            // a soft lobe: lit high in its middle, darker towards its pinches and its floor
            const edge = lx === 0 || lx === 11 ? 1 : lx === 1 || lx === 10 ? (sy >= 8 ? 1 : 0) : 0;
            const lv = (sy <= 5 ? 2 : sy <= 8 ? 1 : 0) - edge;
            k = lv >= 2 ? 'A' : lv === 1 ? 'z' : 'y';
            if (pulse) k = k === 'A' ? 'B' : k === 'z' ? 'A' : 'z';
            if (lx >= 2 && lx <= 4 && sy === surf + 1) k = 'B';
            if (lx === 2 && sy === surf + 2) k = 'B';
            if (X >= E + bul - 1 && k !== 'B') k = 'A';
            // a bubble rising in each full lobe
            if (li >= 0 && lx === 3 + ((li * 5) % 6) && sy === 10 - (Math.floor(rt * 2.5 + li * 1.7) % 6)) k = 'B';
          }
        } else if (X < T + bul) k = (X + sy) % 2 ? 'B' : 'u';
        else {
          k = sy >= 9 ? 'm' : 'l';
          if ((lx === 3 || lx === 4) && sy === 3) k = 'n';
        }
        b.set(X, Y + 1, k);
      }
    }
    P.img(b.done(), x0 + shk, y0 - 1);
    return W;
  }

  /** the ENERGY coil; returns its width */
  private coil(P: PixelUI, x0: number, y0: number, c: PlayerCombatHud, fight: boolean): number {
    const W = coilRows[0].length, span = COILN * 8;
    const lv = clamp01(c.stamina / Math.max(1, c.staminaMax));
    if (lv < this.enChip - 0.01) { if (this.enChipHold <= 0) this.enChipHold = 0.45; this.enChipHold -= this.realDt; if (this.enChipHold <= 0) this.enChip = Math.max(lv, this.enChip - this.realDt * 0.8); }
    else { this.enChip = lv; this.enChipHold = 0; }
    const lx = 6 + Math.round(lv * span), cx = 6 + Math.round(this.enChip * span);
    const gold = !!c.focusOn || c.guard === 'riposte' || this.parryFlash > 0;
    const broken = c.guard === 'guardBroken';
    const map: Record<string, string> = gold ? { C: 'h', D: 'j', E: 'k' } : broken ? { C: 'v', D: 'w', E: 'x' } : {};
    const frame = BOLT[Math.floor(this.realT * (fight ? 10 : 12)) % 3], scroll = Math.floor(this.realT * 22);
    const empty = lv <= 0.01;
    const b = this.cb; b.clear();
    for (let Y = 0; Y < 8; Y++) for (let X = 0; X < W; X++) {
      const ch = coilRows[Y][X];
      if (ch === '.') continue;
      if (ch !== '_') { b.set(X, Y, empty && Math.sin(this.realT * 9) > 0 && (ch === 'k' || ch === 'j') && (X < 6 || X >= W - 6) ? 'x' : ch); continue; }
      let k: string;
      if (X < lx) {
        k = Y === 1 ? 'D' : 'C';
        const bo = frame.rows[Y - 1]?.[(X + scroll) % 16];
        if (bo && bo !== '.') k = bo;
        if (c.staminaDelay > 0 && k === 'E' && !gold) k = 'D';
        if (X === lx - 1) k = 'E';
        k = map[k] ?? k;
      } else if (X < cx) k = 'p';
      else k = Y === 6 ? 'l' : '1';
      b.set(X, Y, k);
    }
    P.img(b.done(), x0, y0);
    // full: sparks off the right cap; empty: a fizzle of puffs
    const full = lv >= 0.995;
    if (full && Math.random() < this.realDt * (fight ? 2 : 5)) this.fx.push({ kind: 'spark', x: x0 + W - 3, y: y0 + 2 + Math.floor(Math.random() * 4), vx: 20 + Math.random() * 30, vy: -20 - Math.random() * 30, t: 0, life: 0.35, col: gold ? COL.brass4 : COL.volt1 });
    if (full && !this.wasFull) for (let i = 0; i < 4; i++) this.fx.push({ kind: i ? 'spark' : 'glint', x: x0 + W - 4, y: y0 + 3, vx: (Math.random() - 0.3) * 60, vy: -30 - Math.random() * 30, t: 0, life: 0.4, col: COL.white });
    if (empty && !this.wasEmpty) { for (let i = 0; i < 3; i++) this.fx.push({ kind: 'puff', x: x0 + 6 + i * 3, y: y0, vx: (Math.random() - 0.5) * 16, vy: -12, t: 0, life: 0.5 }); audio.play('k_tick1', { vol: 0.15, rate: 0.7, dry: true }); }
    this.wasFull = full; this.wasEmpty = empty;
    return W;
  }

  /** the heal CLAM and its pearls; returns the right edge */
  private clam(P: PixelUI, x: number, y: number, c: PlayerCombatHud): number {
    const eating = c.drinking > 0 && c.drinking < 1, has = c.flasks > 0;
    const open = eating || (this.t - this.pearlPopAt >= 0 && this.t - this.pearlPopAt < 0.3);
    const bob = eating ? Math.floor(this.realT * 10) % 2 : 0;
    const hop = this.clamHop > 0 ? -Math.round(Math.sin(this.clamHop * Math.PI) * 3) : 0;
    P.img(spr(open ? CLAM_OPEN : CLAM_SHUT, { key: open ? 'clamO' : 'clamS' }), x, y - 1 + bob + hop);
    let px = x + 18;
    for (let i = 0; i < c.flasksMax; i++) {
      const full = i < c.flasks;
      let py = y + 4;
      const pk = this.t - this.pearlPopAt;
      if (i === this.pearlPopI && pk >= 0 && pk < 0.45) {
        py -= Math.round(Math.sin((pk / 0.45) * Math.PI) * 7);
        P.img(spr('pearl'), px, py, { alpha: 1 - pk / 0.45 });
        if (!this.pearlFx && pk > 0.2) { this.pearlFx = true; for (let q = 0; q < 4; q++) this.fx.push({ kind: q ? 'spark' : 'glint', x: px + 2, y: py, vx: (Math.random() - 0.5) * 50, vy: -20 - Math.random() * 20, t: 0, life: 0.35, col: COL.jelly3 }); }
        P.img(spr('pearlOff'), px, y + 4);
      } else P.img(spr(full ? 'pearl' : 'pearlOff'), px, py);
      if (full && Math.sin(this.t * 1.3 + i * 2.1) > 0.996) this.fx.push({ kind: 'glint', x: px + 1, y: py - 1, vx: 0, vy: 0, t: 0, life: 0.3 });
      px += 7;
    }
    let kx = px + 2;
    if (!PixelUI.touch) kx += P.keycap(HEAL_ITEM.key, kx, y - 2, false, eating) + 4;
    if (!has && Math.sin(this.t * 3) > 0) { P.text('EMPTY', kx, y - 2, { color: COL.coral2 }); kx += P.measure('EMPTY') + 2; }
    return kx;
  }

  /** the DRY beads on a beach: a row of drops under the blobfish, drying out from the right */
  private dryBeads(P: PixelUI, d: { v: number; land: boolean; wave: boolean }) {
    const n = 8, lit = Math.round(d.v * n), x0 = PCX - n * 3, y = PCY + 30;
    for (let i = 0; i < n; i++) {
      const on = i < lit, warn = !on || (lit <= 2 && Math.sin(this.t * 8) > 0);
      P.img(spr(on && !warn ? 'bubble1' : 'chip'), x0 + i * 6, y + (on && d.wave ? Math.round(Math.sin(this.t * 6 + i)) : 0));
    }
  }

  // ---------------------------------------------------------------- the satchel: counters that changed
  private satchel(P: PixelUI, dt: number, top: number) {
    const keys = (Object.keys(this.changedAt) as SatchelKey[]).filter((k) => this.t - this.changedAt[k] < 3.2);
    this.satA = keys.length ? Math.min(1, this.satA + dt * 6) : Math.max(0, this.satA - dt * 4);
    if (!keys.length) return;
    let x = M + 4;
    const y = top + 2;
    for (const k of keys) {
      const age = this.t - this.changedAt[k];
      const inK = clamp01(age * 6), outK = clamp01((age - 2.8) / 0.4);
      const dx = Math.round((1 - inK) * -12);
      const a = 1 - outK;
      const g = spr(SAT_SPR[k]);
      P.img(g, x + dx, y + 4 - (age < 0.15 ? 1 : 0), { alpha: a });
      const v = String(Math.max(0, this.vals[k]));
      P.text(v, x + dx + g.width + 3, y, { color: age < 0.3 ? COL.white : COL.cream, alpha: a });
      const w = g.width + 5 + P.measure(v);
      // the +N pop rises off it
      for (const q of this.pops) if (q.k === k) {
        const ry = Math.round(q.t * 14);
        P.text((q.n > 0 ? '+' : '') + q.n, x + dx + w - 2, y - 4 - ry, { color: q.n > 0 ? COL.brass4 : COL.coral2, alpha: clamp01(1.2 - q.t) });
      }
      x += w + 10;
    }
  }

  // ---------------------------------------------------------------- top right: the area
  private rightM() { return M + (PixelUI.touch ? 30 : 0); }
  private sign(P: PixelUI, dt: number, s: HudData) {
    const sg = s.sign ?? null;
    const name = clean(sg?.name ?? s.area ?? s.place?.name ?? s.strip?.name ?? '').toUpperCase();
    if (!name) return;
    if (name !== this.signName) { this.signName = name; this.signT = 0; }
    this.signT += dt;
    const rx = P.w - this.rightM(), tw = Math.round(P.measure(name)), x0 = rx - tw, y = 5;
    const chars = [...name];
    let acc = '';
    chars.forEach((ch, i) => {
      const lx = x0 + Math.round(P.measure(acc));
      acc += ch;
      const k = clamp01((this.signT - i * 0.035) * 6);
      if (k <= 0 || ch === ' ') return;
      const dy = k < 1 ? Math.round((1 - easeOutBack(k)) * -10) : 0;
      P.text(ch, lx, y + dy, { color: COL.brass4, color2: COL.brass3, alpha: k });
    });
    // the rope under it, knotted at the ends
    const rk = clamp01((this.signT - 0.2) * 3);
    const rw = Math.round((tw + 8) * rk);
    if (rw > 2) {
      P.img(ropeRun(rw), rx + 2 - rw, y + 15);
      P.img(spr('knot'), rx + 2 - rw - 3, y + 15);
      P.img(spr('knot'), rx, y + 15);
    }
    // the floor's encounters, the boss, the rope home
    if (!sg || rk < 1) return;
    let px = rx - 1;
    const py = y + 22;
    if (sg.ropeIn !== null && sg.ropeIn !== undefined) {
      const lbl = sg.ropeIn === 0 ? 'HOME' : `${sg.ropeIn}`;
      const lw = Math.round(P.measure(lbl));
      P.text(lbl, px - lw, py - 3, { color: COL.rope2 });
      px -= lw + 9;
      P.img(spr('ropeRing'), px, py);
      px -= 6;
    }
    if (sg.boss) { px -= 8; P.img(spr(sg.boss.done ? 'skullDim' : 'skull'), px, py); px -= 3; }
    for (let i = sg.pips.length - 1; i >= 0; i--) {
      const pp = sg.pips[i];
      px -= 7;
      P.img(spr(pp.done ? (pp.kind === 'challenge' ? 'pipGold' : 'pipOn') : 'pipOff'), px, py + 1);
    }
  }

  // ---------------------------------------------------------------- bottom left: the medallions
  /** returns the right edge of the last medallion */
  private medallions(P: PixelUI, dt: number, sk: SkillHudState | null): number {
    void dt;
    if (!sk) return 10;
    let right = 10;
    sk.slots.forEach((sl, i) => {
      if (!sl) return;
      const x = M + 4 + i * MS, sel = i === sk.sel;
      const pressed = !!P.input?.down.has('Digit' + (i + 1));
      const y = P.h - MD - 7 - (sel ? 2 : 0) + (pressed ? 1 : 0);
      const cd = sl.cdMax > 0 ? clamp01(sl.cd / sl.cdMax) : 0;
      const noMana = sl.mana > sk.mana;
      const ready = cd <= 0 && !noMana;
      if (this.cdPrev[i] > 0 && cd <= 0) { this.readyT[i] = this.t; for (let q = 0; q < 3; q++) this.fx.push({ kind: 'bubble', x: x + 6 + q * 4, y: y + 2, vx: 0, vy: -14 - q * 4, t: 0, life: 0.8 }); audio.play('k_glass1', { vol: 0.12, rate: 1.6, dry: true }); }
      this.cdPrev[i] = cd;
      // the art, the cooldown's dark water (dithered) with its bright edge, the not-enough-mana hatch
      const art = medalArt(sl.id, 7, sl.color);
      const fl = this.t - this.readyT[i] < 0.12 || pressed;
      P.img(art, x + 4, y + 4);
      if (cd > 0 || noMana || fl) {
        const b = this.md.clear(), edge = (1 - cd) * Math.PI * 2;
        for (let yy = 0; yy < 14; yy++) for (let xx = 0; xx < 14; xx++) {
          const dx = xx + 0.5 - 7, dy = yy + 0.5 - 7, r = Math.hypot(dx, dy);
          if (r > 7) continue;
          if (fl) { if ((xx + yy) % 2 === 0) b.set(xx, yy, 'E'); continue; }
          if (noMana) { if ((xx + yy) % 3 === 0) b.set(xx, yy, 'C'); else if ((xx + yy) % 3 === 1) b.set(xx, yy, 'F'); continue; }
          let a = Math.atan2(dx, -dy); if (a < 0) a += Math.PI * 2;
          if (a < edge) continue;
          const de = (a - edge) * r;
          if (de < 1.2) b.set(xx, yy, 'p');
          else if ((xx + yy) % 2 === 0 || yy % 4 === 0) b.set(xx, yy, yy % 4 === 0 ? 'm' : '1');
        }
        P.img(b.done(), x + 4, y + 4);
      }
      P.img(spr(MEDAL, { key: sel ? 'medalSel' : 'medal', remap: sel ? { h: 'i', g: 'h' } : undefined }), x, y);
      // the selected one wears a gold pip on its crown; a ready one now and then catches a glint
      if (sel) P.img(spr('pipGold'), x + 9, y - 5);
      if (ready && ((this.realT * 0.4 + i * 0.27) % 3) < 0.25) {
        const a = -Math.PI * 0.75 + ((this.realT * 0.4 + i * 0.27) % 3) * 6;
        P.img(spr('glint1'), Math.round(x + 10 + Math.cos(a) * 10), Math.round(y + 10 + Math.sin(a) * 10));
      }
      if (cd > 0) P.text(String(Math.ceil(sl.cd)), x + 11, y + 4, { color: COL.white, color2: COL.sea4, align: 'center' });
      if (!PixelUI.touch) P.keycap(String(i + 1), x - 4, y - 6, false, pressed);
      if (P.hover(x, y, MD, MD)) P.tooltip(sl.name);
      right = x + MD;
    });
    return right;
  }

  // ---------------------------------------------------------------- bottom centre: the boss
  private bossBar(P: PixelUI, dt: number, b: BossBar | null, handR: number, note: string) {
    const rightLim = P.w - (PixelUI.touch ? 120 : 10), leftLim = handR + 18;
    let L = Math.round(Math.max(120, Math.min(240, rightLim - leftLim - 30)) / 4) * 4;
    let cx = Math.round(P.w / 2);
    if (cx - L / 2 - 14 < leftLim) cx = Math.round(leftLim + 14 + L / 2);
    if (cx + L / 2 + 6 > rightLim) { L = Math.max(100, Math.round((rightLim - leftLim - 24) / 4) * 4); cx = Math.round(leftLim + 14 + L / 2); }
    const y = P.h - 27;
    let view: BossBarView | null = null;
    if (b) {
      view = { id: b.id ?? 'kingCrab', name: b.name, title: b.title, hp: b.hp, max: b.max, phase: b.phase, phases: b.phases, phaseAt: b.phaseAt ?? [], stagger: !!b.stagger, state: b.state ?? 'fight', poise: b.poise };
      if (!this.bar || this.bar.done || this.bar.id !== view.id || this.bar.L !== L || (this.bar.name && this.bar.name !== view.name)) this.bar = new PixelBossBar(view.id, L);
    } else if (this.bar && this.bar.dyingT < 0 && this.bar.hpLeft > 0) { this.bar = null; }
    const bar = this.bar;
    if (!bar) return;
    bar.update(dt, view);
    if (bar.done) { this.bar = null; return; }
    for (const e of bar.events) {
      const ex = cx - L / 2 + e.x;
      if (e.kind === 'notch') for (let i = 0; i < 6; i++) this.fx.push({ kind: i < 3 ? 'puff' : 'chip', x: ex, y: y + 2, vx: (Math.random() - 0.5) * 60, vy: -20 - Math.random() * 30, t: 0, life: 0.6 });
      else if (e.kind === 'hit') this.fx.push({ kind: 'chip', x: ex, y: y + 5, vx: 10 + Math.random() * 20, vy: -25, t: 0, life: 0.45 });
      else if (e.kind === 'shatter') for (let i = 0; i < 10; i++) this.fx.push({ kind: 'puff', x: cx + (Math.random() - 0.5) * L, y: y + 4, vx: (Math.random() - 0.5) * 40, vy: -20 - Math.random() * 30, t: 0, life: 0.7 });
    }
    bar.draw(P, cx, y, clean(note));
  }

  // ---------------------------------------------------------------- right: pickups and codex notes
  private pickups(P: PixelUI, dt: number) {
    for (const c of this.picks) c.t += dt;
    for (const c of this.picks) if (c.t >= c.life) c.model.removeFromParent();
    this.picks = this.picks.filter((c) => c.t < c.life);
    let ty = 62;
    for (const c of this.picks) {
      c.y = lerp(c.y, ty, 1 - Math.exp(-dt * 10));
      const maxW = Math.min(230, Math.round(P.w * 0.4));
      let sub = c.sub;
      while (sub.length > 4 && P.measure(sub) > maxW - 34) sub = sub.slice(0, -2).trimEnd();
      if (sub !== c.sub) sub = sub.replace(/[ .,]*$/, '') + '...';
      const cw = Math.round(Math.min(maxW, Math.max(P.measure(c.title), P.measure(c.kind), P.measure(sub)) + 34));
      const inK = easeOutBack(c.t * 3.2), outK = clamp01((c.t - c.life + 0.35) / 0.35) ** 2;
      const x = Math.round(P.w - this.rightM() - cw + (1 - inK) * (cw + 24) + outK * (cw + 24)), y = Math.round(c.y), a = 1 - outK;
      P.img(nine(c.t < 0.4 ? 'slotOn' : 'slot', 28, 28), x, y + 2, { alpha: a });
      const cells = (c.model.userData.cells as number[] | undefined) ?? [1];
      c.model.scale.setScalar((18 / Math.max(1, ...cells)) * (1 + Math.max(0, 0.3 - c.t) * 1.4));
      c.model.rotation.set(0.3, -0.6 + Math.sin(this.t * 1.6 + c.y) * 0.6, 0);
      c.model.visible = a > 0.05;
      this.stage.put(c.model, x + 14, y + 16, 40);
      const tx = x + 33;
      P.text(c.title, tx, y - 2, { color: c.color, alpha: a });
      if (c.kind) P.text(c.kind, tx, y + 10, { color: COL.wood4, alpha: a });
      if (sub) P.text(sub, tx, y + 22, { color: COL.sea4, alpha: a });
      if (c.t < 0.5 && Math.floor(c.t * 10) % 2 === 0) P.img(spr('glint'), x + 22, y);
      ty += 42;
    }
    this.codexNotes(P, dt, ty);
  }

  private codexNotes(P: PixelUI, dt: number, ty: number) {
    const n = this.notes[0];
    for (const q of this.notes) if (q !== n && q.model) q.model.visible = false;
    if (!n) return;
    n.t += dt;
    const life = this.notes.length > 1 ? 2.2 : 3;
    if (n.t >= life) { n.model?.removeFromParent(); this.notes.shift(); return; }
    if (n.y < 0) n.y = ty;
    n.y = lerp(n.y, ty, 1 - Math.exp(-dt * 10));
    const head = 'NEW IN THE CODEX';
    const cw = Math.round(Math.max(P.measure(n.name), P.measure(head)) + 34);
    const inK = easeOutBack(n.t * 3.2), outK = clamp01((n.t - life + 0.35) / 0.35) ** 2;
    const x = Math.round(P.w - this.rightM() - cw + (1 - inK) * (cw + 24) + outK * (cw + 24)), y = Math.round(n.y), a = 1 - outK;
    P.img(nine('slot', 28, 28), x, y + 2, { alpha: a });
    if (n.model) {
      n.model.visible = a > 0.05;
      n.model.scale.setScalar(20 * (n.model.userData.fit as number) * (1 + Math.max(0, 0.3 - n.t) * 1.2));
      n.model.rotation.set(0.15, -0.7 + Math.sin(this.t * 1.4) * 0.5, 0);
      this.stage.put(n.model, x + 14, y + 16, 40);
    }
    P.text(head, x + 33, y, { color: COL.brass3, alpha: a });
    P.text(n.name, x + 33, y + 13, { color: COL.cream, alpha: a });
  }

  // ---------------------------------------------------------------- the streak
  private streak(P: PixelUI, c: PlayerCombatHud | null, top: number) {
    const n = c?.streak ?? 0;
    this.streakA = n >= 3 ? Math.min(1, this.streakA + this.realDt * 8) : Math.max(0, this.streakA - this.realDt * 3);
    if (this.streakA <= 0.01 || !c) return;
    const pop = (c.streakPop ?? 0) > 0.5 ? -1 : 0;
    const x = M + 6, y = top;
    P.text(`x${Math.max(n, 3)}`, x, y + pop, { color: COL.white, color2: COL.sea4, alpha: this.streakA });
    if (c.streakRank) P.text(clean(c.streakRank).toUpperCase(), x + P.measure(`x${Math.max(n, 3)}`) + 5, y + pop, { color: COL.brass4, color2: COL.brass3, alpha: this.streakA });
    // the time left: a 1 px line draining under it
    const w = Math.round(40 * clamp01(c.streakLeft ?? 0));
    if (w > 0) { P.fill(x, y + 15, 40, 1, COL.ink, this.streakA); P.fill(x, y + 15, w, 1, COL.brass3, this.streakA); }
  }

  // ---------------------------------------------------------------- pixel flourishes
  private fxDraw(P: PixelUI, dt: number) {
    for (const f of this.fx) { f.t += dt; f.vy += 90 * dt; f.x += f.vx * dt; f.y += f.vy * dt; }
    this.fx = this.fx.filter((f) => f.t < f.life);
    for (const f of this.fx) {
      const k = f.t / f.life, x = Math.round(f.x), y = Math.round(f.y);
      if (f.kind === 'spark') P.fill(x, y, 1, 1, f.col ?? COL.white, 1 - k * 0.5);
      else if (f.kind === 'glint') P.img(spr(k < 0.5 ? 'glint' : 'glint1'), x - 2, y - 2);
      else if (f.kind === 'chip') P.img(spr('chip'), x, y, { alpha: 1 - k });
      else if (f.kind === 'bubble') { f.vy -= 120 * dt; P.img(spr('bubble1'), x - 1, y - 1, { alpha: 1 - k }); }
      else P.img(spr(k < 0.33 ? 'puff0' : k < 0.66 ? 'puff1' : 'puff2'), x - 2, y - 2);
    }
  }

  // ---------------------------------------------------------------- centre: toasts, banners, the area card
  /** a knotted rope rule of width w centred at cx */
  private rule(P: PixelUI, cx: number, y: number, w: number, k = 1) {
    const rw = Math.round(w * k);
    if (rw < 4) return;
    const x0 = Math.round(cx - rw / 2);
    P.img(ropeRun(rw), x0, y);
    P.img(spr('knot'), x0 - 4, y);
    P.img(spr('knot'), x0 + rw - 1, y);
  }
  private toastsDraw(P: PixelUI, dt: number) {
    for (const c of this.toasts) c.t += dt;
    this.toasts = this.toasts.filter((c) => c.t < c.life);
    for (const c of this.toasts) {
      const outK = clamp01((c.t - c.life + 0.45) / 0.45), a = clamp01(c.t * 5) * (1 - outK);
      if (c.area) {
        // the area's name, letter by letter, between two knotted ropes
        const cy = Math.max(Math.round(P.h * 0.3), 96), tw = Math.round(P.measure(c.title));
        const x0 = Math.round(P.w / 2 - tw / 2);
        let acc = '';
        [...c.title].forEach((ch, i) => {
          const lx = x0 + Math.round(P.measure(acc)); acc += ch;
          const k = clamp01((c.t - 0.25 - i * 0.045) * 6);
          if (k > 0 && ch !== ' ') P.text(ch, lx, cy - Math.round((1 - easeOutBack(k)) * 12) - Math.round(outK * 6), { color: c.color, color2: COL.brass3, alpha: k * (1 - outK) });
        });
        this.rule(P, P.w / 2, cy - 8, tw + 40, clamp01(c.t * 3) * (1 - outK));
        this.rule(P, P.w / 2, cy + 17, tw + 40, clamp01(c.t * 3 - 0.3) * (1 - outK));
        if (c.sub) P.text(c.sub, Math.round(P.w / 2), cy + 25, { color: COL.wood4, align: 'center', alpha: clamp01((c.t - 0.8) * 3) * (1 - outK) });
      } else if (c.banner) {
        // a big moment: the words slam down with a 2 px bounce, a star each side, ropes over and under
        const cy = Math.round(P.h * (this.toasts.some((q) => q.area) ? 0.5 : 0.36));
        const st = clamp01(c.t * 5);
        if (st >= 1 && !c.landed) { c.landed = true; audio.play('thud_heavy1', { vol: c.banner === 'danger' ? 0.45 : 0.25, dry: true }); }
        const dy = st < 1 ? Math.round((1 - st) * -16) : c.t < 0.3 ? (Math.floor(c.t * 30) % 2 ? 1 : 0) : 0;
        const tw = Math.round(P.measure(c.title));
        const danger = c.banner === 'danger';
        P.text(c.title, Math.round(P.w / 2), cy + dy, { color: danger ? COL.coral2 : COL.brass4, color2: danger ? COL.coral1 : COL.brass3, align: 'center', alpha: a });
        const sx = Math.round(P.w / 2 - tw / 2) - 14;
        P.img(spr(danger ? 'skull' : 'star'), sx, cy + 3 + dy, { alpha: a });
        P.img(spr(danger ? 'skull' : 'star'), Math.round(P.w / 2 + tw / 2) + 7, cy + 3 + dy, { alpha: a });
        this.rule(P, P.w / 2, cy - 8, tw + 56, clamp01(c.t * 4) * (1 - outK));
        this.rule(P, P.w / 2, cy + 17, tw + 56, clamp01(c.t * 4 - 0.2) * (1 - outK));
        if (c.sub) P.text(c.sub, Math.round(P.w / 2), cy + 25, { color: COL.bone, align: 'center', alpha: clamp01((c.t - 0.35) * 4) * (1 - outK) });
      } else {
        // a title toast at the top centre
        const y = 34 + Math.round((1 - clamp01(c.t * 5)) * -8);
        const tw = Math.round(P.measure(c.title));
        P.text(c.title, Math.round(P.w / 2), y, { color: c.color, color2: COL.brass3, align: 'center', alpha: a });
        this.rule(P, P.w / 2, y + 15, tw + 24, clamp01(c.t * 4) * (1 - outK));
        if (c.sub) P.text(c.sub, Math.round(P.w / 2), y + 22, { color: COL.wood4, align: 'center', alpha: a });
      }
    }
  }
}
