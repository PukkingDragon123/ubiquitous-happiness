// The blobfish's souls-like moveset. Owned by the Blobfish (blob.combat); it reads input, runs moves as
// startup -> active -> recovery with buffering and cancel windows, animates the BlobModel (weapon angle +
// thrust, body lean / squash / spin / roll, expressions), sweeps the blade, and defends against enemy attacks.
//
//   LIGHT    J / left mouse           3-hit combo: toothpick lunge, rising lunge, spin slash
//   HEAVY    keep holding attack (or middle mouse / U) to charge, release: a guard-breaking thrust
//   PARRY    K / right mouse (tap)    0.15 s perfect window: deflect, stagger the attacker, riposte (x3 crit)
//            pressed a touch late it's a block
//   BLOCK    K / right mouse (hold)   drains ENERGY; at 0 the guard breaks
//   ENERGY   v8g U10                  ONE meter (the HUD's electric coil): every swing, dodge, dash and block spends
//                                     it, and bullet time burns it on real time. `focus` is a 0..1 view of it.
//   DART     SHIFT (tap)              a quick dart along the move keys (no direction: a backstep), ~0.26 s i-frames
//   AIM DASH SHIFT (hold)  v8f        BULLET TIME: the world drops to ~20% speed while ENERGY burns;
//                                     aim with the mouse / right stick / a drag off the touch DASH key (keys: the
//                                     move keys); a chevron line shows the path and its range, a gold lock the foe
//                                     it will strike. Let go (or run dry) to DASH-STRIKE along the line (i-frames,
//                                     cuts everything on the path). ENERGY refills over time and on every hit.
//   COMBOS   v8f                      - a dash-strike that lands RESETS the dash (free, a little ENERGY back): chain
//                                       foe to foe; resets diminish (damage and refill fall off each link) and the
//                                       chain caps at 5 links (3 on a boss), then the dash costs stamina again
//                                     - SHIFT cancels the recovery of any attack (dash-cancel)
//                                     - attack right after a dash: a LAUNCHER uppercut that throws a foe up; hits on
//                                       a launched foe JUGGLE it (they keep it aloft, a little less each time)
//                                     - a STREAK counter with a rank (NEAT .. ABYSSAL) counts every blow; a hit taken
//                                       or a long lull ends it. Hit-stop and a faint flash punctuate the big ones.
//   PARRY x DASH  v8f                 the old hold-to-charge dash is gone (the aim dash replaces it). Guard is shut
//                                     while aiming (no reading an attack in slow motion and parrying at leisure);
//                                     after a perfect parry the riposte window makes bullet time free and a dash-strike
//                                     through the parried foe is a riposte (x2.5, guard-breaking).
//   HEAL     R / H                    a HEALING CLAM (HEAL_ITEM): crack it open and slurp the heal-jelly; restores 2 masks
//                                     (40% of them); a hit before the slurp knocks it out of your fins
//   SKILLS   1-4                      unchanged (mana)
// Stamina regenerates after a short delay. hud() exposes everything the HUD needs.
import * as THREE from 'three';
import type { World, Entity, DamageKind } from '../game/types';
import type { Blobfish } from '../player/blobfish';
import type { AttackSpec, DefenseResult, PlayerCombatHud } from './types';
import type { Defender } from './resolve';
import { WEAPON_KIND } from '../player/gear';
import { clamp, damp, dampAngle, segDist, TAU } from '../core/math';
import { strike } from '../skills/combat';
import { manaBoltShot } from '../skills/projectiles';
import { withBlow, coreOf } from './core';
import { parryFlash, clang, impact, callout } from './feel';
import { HEAL_ITEM, hpDelta, clamHeal } from './types';
import { AimLine } from './aimLine';
import { audio } from '../audio/audio';

type MoveId = 'light1' | 'light2' | 'light3' | 'heavy' | 'charge' | 'riposte' | 'launcher' | 'dodge' | 'aim' | 'dash' | 'parry' | 'drink' | 'hitstun' | 'guardBroken' | 'whirl';
type AttackId = 'light1' | 'light2' | 'light3' | 'heavy' | 'riposte' | 'launcher';
type Act = 'light' | 'heavy' | 'dodge' | 'parry' | 'drink';

interface MoveSpec { startup: number; active: number; recovery: number; stamina: number; dmg: number; poise: number; reach: number; lunge: number; cancel: number }
/** base timings (s) at sword rate 2.6; recovery scales with the weapon's rate */
const MOVES: Record<AttackId, MoveSpec> = {
  light1: { startup: 0.1, active: 0.09, recovery: 0.24, stamina: 10, dmg: 1, poise: 12, reach: 1, lunge: 4.2, cancel: 0.24 },
  light2: { startup: 0.09, active: 0.09, recovery: 0.24, stamina: 10, dmg: 1, poise: 12, reach: 1, lunge: 4.6, cancel: 0.23 },
  light3: { startup: 0.13, active: 0.2, recovery: 0.34, stamina: 14, dmg: 1.6, poise: 26, reach: 1.25, lunge: 3, cancel: 0.42 },
  heavy: { startup: 0.07, active: 0.14, recovery: 0.46, stamina: 22, dmg: 2.4, poise: 55, reach: 1.35, lunge: 10, cancel: 0.5 },
  riposte: { startup: 0.12, active: 0.16, recovery: 0.3, stamina: 0, dmg: 3, poise: 99, reach: 1.3, lunge: 8, cancel: 0.4 },
  /** v8f: attack out of a dash: an uppercut that launches */
  launcher: { startup: 0.06, active: 0.13, recovery: 0.26, stamina: 8, dmg: 1.3, poise: 34, reach: 1.2, lunge: 3.2, cancel: 0.26 },
};
export const PARRY_WINDOW = 0.15;
const LATE_WINDOW = 0.12;
const PARRY_RECOVER = 0.22;
const DODGE = { dur: 0.34, iframes: 0.26, stamina: 18, cancel: 0.2 };
/** v8f aim dash: the dash-strike (fixed range; the aim line previews it) */
const DASH = { dur: 0.22, len: 7.2, stamina: 14, recover: 0.2 };
/**
 * v8f bullet time. tap: a hold shorter than this (real s) is a dart; scale: the world's speed while aiming; ramp: real
 * s to sink into it; drain: ENERGY burnt per real s while aiming (full = 1: a full coil gives ~2.6 s of slow motion);
 * regenDelay: s after aiming before ENERGY refills (v8g U10: stamina and focus are one ENERGY meter, refilled together);
 * min: below this no bullet time starts (a hold just darts); maxAim: real s cap even with ENERGY to spare
 */
export const AIM = { tap: 0.13, scale: 0.2, ramp: 0.07, drain: 1 / 2.6, regenDelay: 0.7, min: 0.18, maxAim: 3 };
/** v8f chains: a dash-strike hit resets the dash for `window` (game) s; links capped; ENERGY back per link (x decay^n) */
const CHAIN = { window: 0.9, cap: 5, bossCap: 3, refill: 0.22, decay: 0.72, dmgFall: 0.13, dmgMin: 0.45 };
/** v8f streak: game s without a blow before it drops; rank thresholds (style points) */
const STREAK_DROP = 2.6;
export const RANKS: [number, string][] = [[0, ''], [5, 'NEAT'], [11, 'SLICK'], [19, 'STYLISH'], [30, 'SAVAGE'], [44, 'SUBLIME'], [62, 'ABYSSAL']];
/** after a dash ends, an attack inside this (game) s is a launcher */
const LAUNCH_WINDOW = 0.38;
const DRINK = { dur: 1.2, gulp: 0.72 };
const HOLD_TO_CHARGE = 0.22;
const CHARGE_FULL = 0.75;
const BUFFER = 0.2;

export class PlayerCombat implements Defender {
  stamina = 100; staminaMax = 100;
  /** seconds before stamina regenerates */
  staminaDelay = 0;
  flasks = 3; flasksMax = 3;
  /** heal per flask (fraction of max hp) */
  flaskHeal = 0.5;
  resolving = false;
  /** current move */
  move: MoveId | null = null;
  t = 0;
  private spec: MoveSpec | null = null;
  private combo = 0;
  private comboT = 0;
  private buffer: { act: Act; t: number } | null = null;
  // attack hold / heavy charge
  private holdT = -1;
  private fromHold = false;
  charge = 0;
  private chargeDing = false;
  // guard
  parryT = 0;
  private lateT = 0;
  blocking = false;
  private parryAt = -99;
  private parryDown = false;
  lastParry: 'perfect' | 'late' | null = null;
  private lastParryAt = -99;
  /** after a perfect parry: the next attack is a riposte */
  riposteT = 0;
  private riposteTarget: Entity | null = null;
  /** dodge i-frames left */
  iframes = 0;
  private dodgeDir = new THREE.Vector2();
  /** seconds Shift has been held since the last press (-1: not held) */
  private dashHold = -1;
  /** v8f: 0..1 aim focus for the body glow (1 = locked on a foe: gold) */
  dashCharge = 0;
  private dashDir = new THREE.Vector2(1, 0);
  private dashFrom = new THREE.Vector2();
  private dashHits = new Set<Entity>();
  private dashTick = 0;
  // ---- v8f aim dash + bullet time
  /** v8g U10: FOCUS is no longer its own meter: a 0..1 view of the one ENERGY meter (stamina) */
  get focus(): number { return this.staminaMax > 0 ? clamp(this.stamina / this.staminaMax, 0, 1) : 0; }
  set focus(v: number) { this.stamina = clamp(v, 0, 1) * this.staminaMax; }
  /** real seconds in the current aim; the bullet-time factor (1 = off) */
  private aimReal = 0; private btK = 1; private aimWhoosh = false;
  /** the foe the aim is locked on, the dash length (a wall can cut it short), the dash's lock */
  private aimLock: Entity | null = null;
  private aimLen = DASH.len;
  private dashLock: Entity | null = null;
  private dashLanded = false;
  /** the aim line (lazily parented under the blobfish's group) */
  private aimLine: AimLine | null = null;
  private noFocusDart = false;
  private aimShow = 0;
  /** chain: links so far, the reset window (game time), whether the last link was on a boss */
  chainN = 0;
  private chainUntil = -99;
  private chainBoss = false;
  /** when the last dash ended (game time): an attack right after is a launcher */
  private dashEndAt = -99;
  /** launched foes: juggle until (game time), pops so far */
  private juggle = new WeakMap<Entity, { until: number; n: number }>();
  /** the STREAK: blows, style points, game time of the last blow, best rank reached this streak */
  streak = 0; style = 0; private streakAt = -99; private rankIdx = 0; private rankPop = 0; private streakClock = 0;
  /** 0..1 body glow the controller adds to the blobfish (dash charge, perfect parry) */
  glow = 0;
  /** slow-motion requests (riposte, perfect parry): real-time end, restored here so nothing stays slow */
  private slowUntil = 0;
  private slowK = 1;
  private gulped = false;
  // whirlwind (warrior skill)
  private whirlT = 0; private whirlMul = 1; private whirlTick = 0;
  // pose layer read by the controller (Blobfish.place)
  lean = 0; squash = 0; spin = 0; roll = 0; thrust = 0;
  bladeAng = 0.4;
  private hitSet = new Set<Entity>();
  private lastTip = new THREE.Vector3();
  private tipValid = false;
  private aimAng = 0;
  private f = 1;
  /** a log of parry timings (ms between the press and the hit) for the training dummy */
  parryLog: { dt: number; result: string; t: number }[] = [];
  /** enemy attacks seen (for the dummy log): name, result, parry age */
  onDefend?: (a: AttackSpec, res: DefenseResult, parryAge: number) => void;

  constructor(public p: Blobfish) {}

  // ------------------------------------------------------------------ queries
  get busy() { return this.move !== null; }
  get attacking() { return this.move === 'light1' || this.move === 'light2' || this.move === 'light3' || this.move === 'heavy' || this.move === 'riposte' || this.move === 'launcher'; }
  /** v8f: in bullet time, aiming a dash */
  get aiming() { return this.move === 'aim'; }
  /** v8f: the dash reset is live (a dash-strike just landed) */
  chainReady(w: World) { return w.time < this.chainUntil; }
  get drinking() { return this.move === 'drink'; }
  /** swim speed multiplier for the controller */
  moveMul(): number {
    switch (this.move) {
      case 'light1': case 'light2': case 'light3': case 'riposte': return this.phase() === 'recovery' ? 0.55 : 0.25;
      case 'heavy': return this.phase() === 'recovery' ? 0.35 : 0.15;
      case 'charge': return 0.35;
      case 'parry': return 0.5;
      case 'drink': return 0.3;
      case 'hitstun': return 0.15;
      case 'guardBroken': return 0;
      case 'dodge': return 0.2;
      case 'aim': return 0.45;
      case 'launcher': return this.phase() === 'recovery' ? 0.55 : 0.3;
      case 'dash': return 0;
      default: return this.blocking ? 0.45 : this.whirlT > 0 ? 0.7 : 1;
    }
  }
  /** facing locked to the aim during moves */
  get faceAim() { return this.move !== null && this.move !== 'dodge' && this.move !== 'dash' && this.move !== 'hitstun' || this.blocking; }
  /** a slow-motion beat (real seconds); the moveset restores the time scale when it's over */
  slowmo(w: World, k: number, sec: number) { this.slowK = Math.min(this.slowK < 1 && performance.now() < this.slowUntil ? this.slowK : 1, k); this.slowUntil = Math.max(this.slowUntil, performance.now() + sec * 1000); w.game.timeScale = this.slowK; }
  phase(): 'startup' | 'active' | 'recovery' | null {
    const s = this.spec;
    if (!s) return null;
    if (this.t < s.startup) return 'startup';
    if (this.t < s.startup + s.active) return 'active';
    return 'recovery';
  }
  hud(): PlayerCombatHud {
    return {
      stamina: this.stamina, staminaMax: this.staminaMax, staminaDelay: Math.max(0, this.staminaDelay),
      flasks: this.flasks, flasksMax: this.flasksMax, drinking: this.move === 'drink' ? clamp(this.t / DRINK.dur, 0, 1) : 0,
      guard: this.move === 'guardBroken' ? 'guardBroken' : this.riposteT > 0 ? 'riposte' : this.parryT > 0 ? 'parry' : this.blocking || this.lateT > 0 ? 'block' : 'idle',
      parryWindow: Math.max(0, this.parryT), lastParry: this.lastParry, lastParryAge: this.p.alive ? performance.now() / 1000 - this.lastParryAt : 99,
      charge: this.move === 'charge' ? this.charge : 0, move: this.move, iframes: this.iframes > 0,
      focus: this.focus, focusOn: this.move === 'aim' && this.btK < 0.99, chain: this.chainN,
      streak: this.streak, streakRank: RANKS[this.rankIdx][1], streakRankIdx: this.rankIdx, streakLeft: this.streak > 0 ? clamp(1 - (this.p.alive ? this.streakClock - this.streakAt : 99) / STREAK_DROP, 0, 1) : 0, streakPop: this.rankPop,
    };
  }
  /** refill flasks (new floor) */
  refill() { this.flasks = this.flasksMax; }
  /** start a whirlwind (warrior skill) */
  whirl(dur: number, mul: number) { this.whirlT = dur; this.whirlMul = mul; this.hitSet.clear(); this.p.setExpr('attack', dur); }

  // ------------------------------------------------------------------ per frame (before the controller moves)
  update(dt: number, w: World) {
    const p = this.p, inp = w.game.input;
    // aim
    this.aimAng = Math.atan2(p.aim.y, p.aim.x);
    this.f = p.aim.x >= 0 ? 1 : -1;
    // timers
    this.t += dt;
    this.comboT -= dt;
    this.parryT -= dt; this.lateT -= dt;
    this.iframes = Math.max(0, this.iframes - dt);
    this.riposteT -= dt; if (this.riposteT <= 0) this.riposteTarget = null;
    this.staminaDelay -= dt;
    if (this.staminaDelay <= 0 && this.move !== 'guardBroken') this.stamina = Math.min(this.staminaMax, this.stamina + (this.blocking ? 18 : 52) * dt);
    if (this.blocking) this.drain(4 * dt, 0.3);
    if (this.buffer && w.time - this.buffer.t > BUFFER) this.buffer = null;
    // (v8f: on a beach the blobfish fights on land too: src/beach/land.ts)
    const free = !p.hooked && (!p.outOfWater || !!p.land?.active) && p.rock < 0.5 && !p.riding;
    // (hooked, grabbed, beached, riding: no aiming)
    if (this.move === 'aim' && (!free || !p.alive)) { this.btK = 1; this.end(); }
    // ---- v8f: the streak drops after a lull, a lapsed chain resets
    const real = w.game.realDt;
    this.streakClock = w.time;
    if (this.move !== 'aim') this.dashCharge = 0; // (ENERGY refills above, with the rest of the meter)
    if (this.streak > 0 && w.time - this.streakAt > STREAK_DROP) this.endStreak(w);
    if (this.chainN > 0 && w.time > this.chainUntil && this.move !== 'dash' && this.move !== 'aim') this.chainN = 0;
    this.rankPop = Math.max(0, this.rankPop - real * 2.5);
    // ---- input -> buffer
    if (free) {
      if (inp.hit('attack')) { this.buffer = { act: 'light', t: w.time }; this.holdT = 0; }
      if (inp.keyHit('Mouse1') || inp.keyHit('KeyU')) { this.buffer = { act: 'heavy', t: w.time }; this.holdT = HOLD_TO_CHARGE; }
      if (inp.hit('dash')) this.buffer = { act: 'dodge', t: w.time };
      if (inp.hit('ability')) { this.buffer = { act: 'parry', t: w.time }; this.parryDown = true; }
      if (inp.keyHit('KeyR') || inp.keyHit('KeyH')) this.buffer = { act: 'drink', t: w.time };
    }
    const attackHeld = inp.held('attack') || inp.key('Mouse1') || inp.key('KeyU');
    if (inp.hit('dash')) this.dashHold = 0; else if (this.dashHold >= 0) { if (inp.held('dash')) this.dashHold += real; else this.dashHold = -1; }
    // (guard is shut while aiming: the parry can't be read in slow motion; the buffer only keeps attacks)
    if (this.move === 'aim' && this.buffer && this.buffer.act !== 'light') this.buffer = null;
    // slow-motion watchdog: whatever asked for it, time comes back
    if (this.slowK < 1 && performance.now() > this.slowUntil) { this.slowK = 1; if (p.alive) w.game.timeScale = 1; }
    this.glow = Math.max(0, this.glow - dt * 3);
    if (this.holdT >= 0) { if (attackHeld) this.holdT += dt; else this.holdT = -1; }
    if (!inp.held('ability')) this.parryDown = false;
    // ---- move timeline
    this.step(dt, w, attackHeld);
    // ---- start buffered actions when allowed
    if (this.buffer && free && p.alive) this.tryStart(w);
    // ---- block: holding guard after the parry window
    this.blocking = free && this.parryDown && this.move === null && this.stamina > 0;
    if (this.whirlT > 0) this.whirlT -= dt;
    // ---- v8f bullet time: held only while aiming (the Game lets it lapse on its own the moment we stop asking)
    if (this.move === 'aim' && p.alive) { if (this.btK < 1) w.game.bullet(this.btK, this.aimWhoosh); } else this.btK = 1;
    // a dart taken with too little ENERGY while Shift stays held: say why there is no slow motion (once)
    if (this.noFocusDart && this.dashHold > 0.3) { this.noFocusDart = false; callout(w, 'NO ENERGY', p.x, p.y + 0.95, 'hint', 0.26); w.sfx('k_err1', p.x, 0.25); }
    if (this.dashHold < 0) this.noFocusDart = false;
    this.drawAim(w);
  }

  private canCancel(act: Act, w: World): boolean {
    const m = this.move;
    if (!m) return true;
    if (m === 'hitstun' || m === 'guardBroken') return false;
    if (m === 'drink') return false;
    if (m === 'dodge') return this.t >= (act === 'dodge' ? DODGE.dur - 0.06 : DODGE.cancel);
    if (m === 'aim') return false;
    // the dash: an attack right out of it (a launcher); a reset dash chains at once, a spent one waits out recovery
    if (m === 'dash') return this.t >= DASH.dur + (act === 'dodge' ? (this.chainReady(w) ? 0.03 : DASH.recover) : act === 'drink' ? DASH.recover : 0);
    if (m === 'parry') return act === 'dodge' || this.t > PARRY_WINDOW + 0.05;
    if (m === 'charge') return act === 'dodge';
    const s = this.spec!;
    // dodge (and the aim dash) cancels recovery; chaining attacks waits for the cancel point
    if (act === 'dodge' || act === 'parry') return this.t >= s.startup + s.active;
    return this.t >= s.cancel;
  }

  private tryStart(w: World) {
    const b = this.buffer!;
    if (!this.canCancel(b.act, w)) return;
    const p = this.p;
    switch (b.act) {
      case 'light': case 'heavy': {
        if (this.stamina <= 0 && this.riposteT <= 0) { this.noStamina(w); this.buffer = null; return; }
        if (this.riposteT > 0) { this.startAttack(w, 'riposte'); break; }
        // v8f: an attack right out of a dash is a launcher
        if (b.act === 'light' && (this.move === 'dash' || w.time - this.dashEndAt < LAUNCH_WINDOW) && this.weaponKind() !== 'caster') { this.startAttack(w, 'launcher'); break; }
        if (b.act === 'heavy') { this.begin('charge'); this.charge = 0; this.chargeDing = false; break; }
        const next = this.comboT > 0 && (this.move === 'light1' || this.move === 'light2' || this.combo > 0) ? this.combo % 3 + 1 : 1;
        this.startAttack(w, ('light' + next) as 'light1');
        this.fromHold = this.holdT >= 0;
        break;
      }
      case 'dodge': this.startAimOrDart(w); break;
      case 'parry': this.startParry(w); break;
      case 'drink': {
        if (this.flasks <= 0) { callout(w, HEAL_ITEM.empty, p.x, p.y + 0.9, 'hint', 0.3); w.sfx('k_err1', p.x, 0.4); break; }
        this.begin('drink'); this.gulped = false;
        // the clam cracks open: a shelly click and a little burst of bubbles from the lips
        w.sfx('cloth', p.x, 0.5, 1.2); w.sfx('bubble', p.x, 0.4, 0.8); w.sfx('k_click1', p.x, 0.35, 0.7);
        w.fx.emit('bubble', p.x + p.facing * 0.3, p.y + 0.1, { n: 4, spread: 0.12, speed: 0.6 });
        p.setExpr('focus', DRINK.dur);
        break;
      }
    }
    this.buffer = null;
  }

  private begin(m: MoveId, spec: MoveSpec | null = null) {
    this.move = m; this.t = 0; this.spec = spec; this.hitSet.clear(); this.tipValid = false;
  }
  private end() { this.move = null; this.spec = null; }

  private drain(n: number, delay = 0.6) {
    this.stamina = Math.max(0, this.stamina - n);
    this.staminaDelay = Math.max(this.staminaDelay, delay);
  }
  private noStamina(w: World) { callout(w, 'WINDED', this.p.x, this.p.y + 0.9, 'hint', 0.3); w.sfx('k_err2', this.p.x, 0.35); }

  private weaponKind() { return WEAPON_KIND[this.p.model.weaponId] ?? 'blade'; }
  private specFor(id: keyof typeof MOVES): MoveSpec {
    const base = MOVES[id], wk = this.weaponKind(), p = this.p;
    const rate = clamp((p.stats.swordRate ?? 2.6) / 2.6, 0.6, 1.6);
    const slow = wk === 'blunt' ? 1.25 : wk === 'polearm' ? 1.08 : 1;
    return {
      ...base,
      startup: base.startup * slow / Math.sqrt(rate), recovery: base.recovery * slow / rate, cancel: base.cancel * slow / rate,
      poise: base.poise * (wk === 'blunt' ? 1.6 : 1), dmg: base.dmg * (wk === 'blunt' ? 1.25 : 1), reach: base.reach * (wk === 'polearm' ? 1.3 : 1),
    };
  }

  private startAttack(w: World, id: AttackId, charge = 0) {
    const p = this.p;
    const s = this.specFor(id);
    if (id === 'heavy') { s.dmg *= 1 + charge * 0.55; s.poise *= 1 + charge * 0.6; s.lunge *= 0.75 + charge * 0.5; s.stamina += charge * 10; }
    this.begin(id, s);
    this.drain(s.stamina, 0.65);
    if (id.startsWith('light')) { this.combo = +id.slice(5); this.comboT = s.startup + s.active + s.recovery + 0.35; }
    else if (id === 'launcher') { this.combo = 1; this.comboT = s.startup + s.active + s.recovery + 0.45; }
    else this.combo = 0;
    if (id === 'launcher') {
      // a hop into the uppercut
      p.sb.accel(p.aim.x * 1.5 / 0.016 * 0.3, 3.2 / 0.016 * 0.3, 0.016);
      w.sfx('swish_b', p.x, 0.6, 0.85); w.sfx('sw_swish', p.x, 0.5, 0.75);
      p.setExpr('angry', s.startup + s.active + s.recovery);
    }
    if (id === 'riposte') {
      this.riposteT = 0;
      const tgt = this.riposteTarget && this.riposteTarget.alive ? this.riposteTarget : null;
      if (tgt && Math.hypot(tgt.x - p.x, tgt.y - p.y) < 4) { p.aim.set(tgt.x - p.x, tgt.y - p.y).normalize(); this.aimAng = Math.atan2(p.aim.y, p.aim.x); this.f = p.aim.x >= 0 ? 1 : -1; }
      p.invuln = Math.max(p.invuln, s.startup + s.active + 0.1);
      this.slowmo(w, 0.6, 0.5);
      w.sfx('magic_whoosh1', p.x, 0.6, 0.8);
      p.setExpr('angry', 0.8);
    } else p.setExpr('attack', s.startup + s.active + s.recovery);
    const wk = this.weaponKind();
    if (wk === 'caster') {
      // wands / staves: a bolt (3 for the spin, a fat charged volley for the heavy)
      const tip = p.tip(new THREE.Vector3());
      const n = id === 'light3' ? 3 : id === 'heavy' ? 5 : id === 'riposte' ? 3 : 1;
      const dmg = p.stats.swordDmg * (0.75 + 0.25 * (p.stats.spellPower ?? 1)) * s.dmg / Math.sqrt(n);
      for (let k = 0; k < n; k++) manaBoltShot(w, p, tip.x, tip.y, this.aimAng + (k - (n - 1) / 2) * (id === 'heavy' ? 0.14 : 0.25), dmg * (id === 'riposte' ? 3 : 1));
      w.sfx('magic_whoosh1', p.x, 0.4, 1.3 + this.combo * 0.1);
      p.lunge(-p.aim.x, -p.aim.y, 0.8);
    }
  }

  private startDodge(w: World) {
    const p = this.p, inp = w.game.input;
    if (this.stamina <= 0) { this.noStamina(w); return; }
    const ax = inp.axis();
    const back = Math.hypot(ax.x, ax.y) < 0.1;
    if (back) this.dodgeDir.set(-p.aim.x, -p.aim.y * 0.5).normalize(); else this.dodgeDir.set(ax.x, ax.y).normalize();
    this.begin('dodge');
    this.drain(DODGE.stamina, 0.55);
    this.iframes = back ? DODGE.iframes * 0.8 : DODGE.iframes;
    // a dart: an instant velocity kick (the soft body squashes into it)
    const pw = (p.stats.dashPower ?? 9) * (back ? 0.6 : 0.78) * (1 - p.pressure * 0.45);
    p.sb.accel(this.dodgeDir.x * pw, this.dodgeDir.y * pw, 1);
    p.sb.stretch = 0.4; p.sb.stretchDir = Math.atan2(this.dodgeDir.y, this.dodgeDir.x);
    w.fx.emit('bubble', p.x - this.dodgeDir.x * 0.4, p.y - this.dodgeDir.y * 0.4, { n: 12, spread: 0.25, speed: 1.4 });
    w.fx.wake(p.x, p.y, { x: this.dodgeDir.x, y: this.dodgeDir.y }, 2);
    w.sfx('swish_a', p.x, 0.55, 1.35);
    w.emit('dash', {});
    p.dodged(w);
  }

  // ------------------------------------------------------------------ v8f: the aim dash
  /** Shift went down (and the move can be cancelled): straight into the aim (bullet time) when there is ENERGY (or a
   *  live chain reset); a quick release turns it back into a dart. With too little ENERGY it is a plain dart at once. */
  private startAimOrDart(w: World) {
    const p = this.p, chain = this.chainReady(w);
    const held = w.game.input.held('dash');
    if (!held && !chain) { this.startDodge(w); return; }
    if (!chain && this.stamina <= 0) { this.noStamina(w); return; }
    if (!chain && this.focus < AIM.min && this.riposteT <= 0) {
      // too little ENERGY: just the dart, at once (held on, it says why)
      this.startDodge(w);
      this.noFocusDart = true;
      return;
    }
    this.begin('aim');
    this.aimReal = 0; this.aimWhoosh = false; this.dashTick = 0; this.chargeDing = false;
    this.aimLock = null;
    this.dashDir.set(p.aim.x, p.aim.y);
    if (this.dashDir.lengthSq() < 1e-4) this.dashDir.set(p.facing, 0);
    this.dashDir.normalize();
    // a chained aim sinks into slow motion at once (no tap / dart ambiguity: a quick tap dashes along the aim)
    if (chain) this.aimIn(w);
  }

  /** bullet time takes hold: the whoosh in, a ring, a squeeze of the body */
  private aimIn(w: World) {
    if (this.aimWhoosh) return;
    this.aimWhoosh = true;
    const p = this.p;
    audio.play('magic_whoosh1', { vol: 0.42, rate: 0.62, dry: true });
    audio.play('air1', { vol: 0.25, rate: 0.7, dry: true });
    w.fx.emit('ring', p.x, p.y, { size: 1.6, size1: 0.5, life: 0.22, color: '#cfe6ff', add: true, spread: 0 });
    p.setExpr('focus', 0.6);
    w.emit('aim', { x: p.x, y: p.y });
  }

  /** where the aim points this frame: a stick (pad / touch drag) > the mouse > the move keys > the auto-aim */
  private aimDir(w: World) {
    const p = this.p, inp = w.game.input;
    const st = inp.aimStick;
    if (st) return this.dashDir.set(st.x, st.y).normalize();
    const mouse = !inp.touchMode && (performance.now() - inp.lastMouse < 2500 || inp.lastMouse > inp.lastKeyboard);
    const ax = inp.axis();
    if (!mouse && !inp.touchMode && Math.hypot(ax.x, ax.y) > 0.1) return this.dashDir.set(ax.x, ax.y).normalize();
    // the mouse, or on touch the auto-aimed foe (Blobfish.touchAim keeps p.aim on it)
    if (p.aim.lengthSq() > 1e-4) this.dashDir.set(p.aim.x, p.aim.y).normalize();
    return this.dashDir;
  }

  /** aim assist: the foe nearest the line inside the range (a cone that widens for sticks and keys) */
  private findLock(w: World, dx: number, dy: number, len: number, cone: number): Entity | null {
    const p = this.p;
    let best: Entity | null = null, bs = Infinity;
    for (const e of w.entities) {
      if (!e.alive || e.team !== 'enemy' || !e.hit) continue;
      const ex = e.x - p.x, ey = e.y - p.y, d = Math.hypot(ex, ey);
      if (d < 0.3 || d > len + e.r) continue;
      const along = (ex * dx + ey * dy) / d;
      if (along <= 0.5) continue;
      const off = Math.acos(clamp(along, -1, 1));
      const allow = Math.asin(clamp((e.r + 0.35) / d, 0, 1)) + cone;
      if (off > allow) continue;
      const sc = off / allow + d / len * 0.35;
      if (sc < bs) { bs = sc; best = e; }
    }
    return best;
  }

  /** the dash stops short at a wall: march the line through the terrain */
  private reach(w: World, dx: number, dy: number, len: number) {
    const p = this.p;
    for (let s = 0.5; s <= len; s += 0.2) {
      if (w.terrain.sdf(p.x + dx * s, p.y + dy * s) < p.r * 0.55) return Math.max(0.8, s - 0.2);
    }
    return len;
  }

  private stepAim(w: World) {
    const p = this.p, inp = w.game.input, real = w.game.realDt;
    this.aimReal += real;
    const chain = this.chainReady(w);
    const held = inp.held('dash');
    // a quick tap: a dart along the move keys (a chained tap dashes along the aim instead)
    if (!held && this.aimReal < AIM.tap && !chain && !this.aimWhoosh) { this.btK = 1; this.end(); this.startDodge(w); return; }
    if (this.aimReal >= AIM.tap) this.aimIn(w);
    // aim
    const d = this.aimDir(w);
    const cone = inp.aimStick || inp.touchMode || !(performance.now() - inp.lastMouse < 2500 || inp.lastMouse > inp.lastKeyboard) ? 0.2 : 0.07;
    this.aimLen = this.reach(w, d.x, d.y, DASH.len);
    this.aimLock = this.findLock(w, d.x, d.y, this.aimLen, cone);
    if (this.aimLock) { const e = this.aimLock; this.dashDir.set(e.x - p.x, e.y - p.y).normalize(); this.aimLen = this.reach(w, this.dashDir.x, this.dashDir.y, DASH.len); }
    p.aim.copy(this.dashDir);
    // bullet time sinks in fast; ENERGY burns on real time (free in a riposte window)
    const sink = clamp(this.aimReal / AIM.ramp, 0, 1);
    this.btK = 1 - (1 - AIM.scale) * sink;
    if (this.aimReal > AIM.tap && this.riposteT <= 0) this.focus = Math.max(0, this.focus - AIM.drain * real * (chain ? 0.6 : 1));
    this.staminaDelay = Math.max(this.staminaDelay, AIM.regenDelay);
    this.dashCharge = this.aimLock ? 1 : 0.6;
    this.glow = Math.max(this.glow, 0.3 + (this.aimLock ? 0.35 : 0));
    // a soft tick, faster as ENERGY runs low; sparkles drawn in
    this.dashTick -= real;
    if (this.dashTick <= 0 && this.aimWhoosh) { this.dashTick = 0.12 + this.focus * 0.22; audio.play('k_tick1', { vol: 0.12 + (1 - this.focus) * 0.12, rate: 0.9 + (1 - this.focus) * 0.7, dry: true }); }
    if (this.aimLock && !this.chargeDing) { this.chargeDing = true; audio.play('k_glass', { vol: 0.25, rate: 2.1, dry: true }); }
    if (!this.aimLock) this.chargeDing = false;
    if (Math.random() < real * 22) {
      const a = Math.random() * TAU, r = 1.1 + Math.random() * 0.5;
      w.fx.emit('sparkle', p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, { n: 1, vx: -Math.cos(a) * r * 2.2, vy: -Math.sin(a) * r * 2.2, drag: 0, life: 0.3, color: this.aimLock ? '#ffe070' : '#d8ecff', spread: 0 });
    }
    // release, run dry, or held too long: go
    if (!held || this.focus <= 0 || this.aimReal > AIM.maxAim) this.startDash(w);
  }

  private startDash(w: World) {
    const p = this.p;
    const chain = this.chainReady(w);
    this.btK = 1;
    if (this.aimWhoosh) audio.play('swish_c', { vol: 0.32, rate: 0.6, dry: true }); // the whoosh out
    this.begin('dash');
    if (!chain) this.drain(DASH.stamina, 0.7);
    this.chainUntil = -99; // the reset is spent; a hit on this dash earns the next one
    this.dashFrom.set(p.x, p.y);
    this.dashHits.clear();
    this.dashLock = this.aimLock;
    this.dashLanded = false;
    this.aimLock = null;
    this.iframes = DASH.dur + 0.06;
    const len = this.aimLen;
    this.aimLen = Math.max(0.8, len);
    w.sfx('magic_whoosh1', p.x, 0.75, 0.85 + this.chainN * 0.06); w.sfx('swish_c', p.x, 0.65, 0.85);
    w.fx.emit('ring', p.x, p.y, { size: 0.3, size1: 1.5, life: 0.22, color: this.chainN > 0 ? '#ffe070' : '#bfefff', add: true, spread: 0 });
    w.fx.emit('bubbleBig', p.x - this.dashDir.x * 0.5, p.y - this.dashDir.y * 0.5, { n: 6, spread: 0.3, speed: 1.2 });
    w.game.addShake(0.1);
    p.setExpr('angry', DASH.dur + 0.3);
    w.emit('dash', { charged: true, aimed: true, chain: this.chainN });
    p.dodged(w);
  }

  /** the dash-strike cuts every foe it passes through (once each); the first hit resets the dash */
  private dashSweep(w: World) {
    const p = this.p, st = p.stats;
    for (const e of w.entities) {
      if (!e.alive || e.team !== 'enemy' || !e.hit || this.dashHits.has(e)) continue;
      const d = segDist(e.x, e.y, this.dashFrom.x, this.dashFrom.y, p.x, p.y).d;
      if (d > e.r + p.r + 0.25) continue;
      this.dashHits.add(e);
      const boss = !!e.isBoss;
      const rip = this.riposteT > 0 && e === this.riposteTarget;
      const fall = Math.max(CHAIN.dmgMin, 1 - CHAIN.dmgFall * this.chainN);
      const dmg = st.swordDmg * 1.7 * fall * (rip ? 2.5 : 1);
      const ang = Math.atan2(this.dashDir.y, this.dashDir.x);
      const ok = withBlow({ heavy: true, riposte: rip, poise: 38 * fall + (rip ? 60 : 0), guardBreak: rip, weight: rip ? 'riposte' : 'heavy' }, () => strike(w, p, e, dmg, this.dashDir.x, this.dashDir.y + 0.2, 'sword', { quiet: true, crit: rip ? false : undefined }));
      if (!ok) continue;
      if (rip) { this.riposteT = 0; this.riposteTarget = null; callout(w, 'RIPOSTE!', e.x, e.y + e.r + 0.9, 'gold', 0.55); w.emit('riposte', { kind: e.kind, dash: true }); }
      impact(w, e.x, e.y, ang, rip ? 'riposte' : 'heavy', { armour: (e as unknown as { armoured?: boolean }).armoured });
      w.fx.slash(e.x, e.y, ang, 1.5, this.chainN > 0 ? '#ffe070' : '#ffffff');
      if (!boss) { e.vx += this.dashDir.x * 3; e.vy += this.dashDir.y * 2; }
      this.juggleHit(w, e);
      // the first foe on this dash: a beat of hit-stop and a faint flash, then the reset
      if (!this.dashLanded) {
        this.dashLanded = true;
        w.game.freeze(0.055 + Math.min(0.04, this.chainN * 0.01));
        w.game.flash('#fff6e0', 0.07 + Math.min(0.06, this.chainN * 0.015));
        this.chainLink(w, e);
        this.addStreak(w, 2.2 + this.chainN * 0.4, 'dash');
      } else this.addStreak(w, 1.6, 'dash');
    }
    this.dashFrom.set(p.x, p.y);
  }

  /** a dash-strike landed: one more link; the dash comes back (until the cap) with a little ENERGY */
  private chainLink(w: World, e: Entity) {
    const p = this.p, boss = !!e.isBoss;
    this.chainN++;
    this.chainBoss = boss;
    const cap = boss ? CHAIN.bossCap : CHAIN.cap;
    const k = Math.pow(CHAIN.decay, this.chainN - 1) * (boss ? 0.5 : 1);
    this.focus = Math.min(1, this.focus + CHAIN.refill * k);
    if (this.chainN < cap) {
      this.chainUntil = w.time + DASH.dur + DASH.recover + CHAIN.window;
      this.stamina = Math.min(this.staminaMax, this.stamina + DASH.stamina * 0.5);
      if (this.chainN >= 2) callout(w, `CHAIN x${this.chainN}`, p.x, p.y + 1.05, 'gold', 0.34 + Math.min(0.12, this.chainN * 0.02));
      audio.play('k_glass', { vol: 0.28, rate: 1.5 + this.chainN * 0.12, dry: true });
    } else {
      this.chainUntil = -99;
      callout(w, 'CHAIN MAX', p.x, p.y + 1.05, 'gold', 0.42);
      w.sfx('bell', p.x, 0.4, 1.3);
    }
    w.emit('dashChain', { n: this.chainN, boss });
  }

  /** a blow on a launched foe keeps it aloft (a little less each time) and counts as AIR */
  private juggleHit(w: World, e: Entity) {
    const j = this.juggle.get(e);
    if (!j || w.time > j.until || e.isBoss) return false;
    j.n++;
    j.until = w.time + 0.65;
    e.vy = Math.max(e.vy, 4.8 * Math.pow(0.8, j.n));
    if (j.n === 2) callout(w, 'JUGGLE', e.x, e.y + e.r + 0.6, 'hint', 0.3);
    return true;
  }

  // ------------------------------------------------------------------ v8f: the streak (combo counter)
  private addStreak(w: World, pts: number, _kind: string) {
    if (w.time - this.streakAt > STREAK_DROP) { this.streak = 0; this.style = 0; this.rankIdx = 0; }
    this.streak++;
    this.style += pts;
    this.streakAt = w.time;
    let r = 0;
    for (let i = 0; i < RANKS.length; i++) if (this.style >= RANKS[i][0]) r = i;
    if (r > this.rankIdx && this.streak >= 3) {
      this.rankIdx = r; this.rankPop = 1;
      audio.play('k_glass', { vol: 0.3, rate: 1 + r * 0.12, dry: true });
      if (r >= 3) { w.game.flash('#ffe8b0', 0.06); audio.play('shimmer1', { vol: 0.22, rate: 1 + r * 0.05, dry: true }); }
      w.emit('combo', { hits: this.streak, rank: RANKS[r][1] });
    }
    // every blow puts a sliver of ENERGY back
    this.focus = Math.min(1, this.focus + 0.04);
  }
  private endStreak(w: World) {
    if (this.streak >= 5) w.emit('comboEnd', { hits: this.streak, rank: RANKS[this.rankIdx][1] });
    this.streak = 0; this.style = 0; this.rankIdx = 0;
  }

  /** draw / hide the aim line (real-time fade) */
  private drawAim(w: World) {
    const p = this.p, on = this.move === 'aim' && this.aimWhoosh;
    this.aimShow = clamp(this.aimShow + w.game.realDt * (on ? 9 : -12), 0, 1);
    if (!this.aimLine) { if (!on) return; this.aimLine = new AimLine(); }
    if (this.aimLine.root.parent !== p.obj) p.obj.add(this.aimLine.root);
    const e = this.aimLock;
    this.aimLine.update({
      on: this.aimShow, x: p.x, y: p.y, dx: this.dashDir.x, dy: this.dashDir.y, len: this.aimLen,
      lock: e && e.alive ? { x: e.x, y: e.y, r: e.r } : null, meter: this.focus, t: performance.now() / 1000, chain: this.chainReady(w),
    });
  }

  private startParry(w: World) {
    const p = this.p;
    // mashing: a parry pressed right after another gets a shorter window
    const mash = w.time - this.parryAt < 0.45;
    this.begin('parry');
    this.parryT = mash ? PARRY_WINDOW * 0.5 : PARRY_WINDOW;
    this.lateT = this.parryT + LATE_WINDOW;
    this.parryAt = w.time;
    this.drain(5, 0.4);
    w.sfx('sw_swish', p.x, 0.35, 1.6);
    p.setExpr('focus', 0.4);
  }

  /** advance the current move; transitions + lunges + heavy charge */
  private step(dt: number, w: World, attackHeld: boolean) {
    const p = this.p, m = this.move, s = this.spec;
    if (!m) return;
    switch (m) {
      case 'light1': case 'light2': case 'light3': case 'heavy': case 'riposte': {
        const prevT = this.t - dt;
        // the lunge fires as the blade comes out
        if (prevT < s!.startup && this.t >= s!.startup) {
          const pw = s!.lunge;
          p.sb.accel(p.aim.x * pw * 0.3, p.aim.y * pw * 0.3, 1);
          p.sb.stretch = m === 'heavy' || m === 'riposte' ? 0.4 : 0.25; p.sb.stretchDir = this.aimAng;
          const wk = this.weaponKind();
          w.sfx('sw_swish', p.x, m === 'heavy' || m === 'riposte' ? 0.8 : 0.55, (m === 'light3' ? 0.85 : m === 'heavy' ? 0.7 : 1.1 + this.combo * 0.08) * (wk === 'blunt' ? 0.75 : 1));
          if (m === 'heavy' || m === 'riposte') w.fx.emit('bubble', p.x - p.aim.x * 0.4, p.y - p.aim.y * 0.4, { n: 10, spread: 0.2, speed: 1.6 });
        }

        // hold through a light: roll into a heavy charge (Zelda-style)
        if (m.startsWith('light') && this.fromHold && attackHeld && this.holdT >= HOLD_TO_CHARGE && this.t >= s!.startup + s!.active && this.weaponKind() !== 'caster') {
          this.begin('charge'); this.charge = 0; this.chargeDing = false; this.combo = 0;
          break;
        }
        if (this.t >= s!.startup + s!.active + s!.recovery) this.end();
        break;
      }
      case 'charge': {
        this.charge = clamp(this.t / CHARGE_FULL, 0, 1);
        if (this.charge >= 1 && !this.chargeDing) { this.chargeDing = true; w.sfx('k_glass', p.x, 0.6, 1.8); const tp = p.tip(new THREE.Vector3()); w.fx.emit('glint', tp.x, tp.y, { n: 1, size: 0.5, life: 0.4 }); w.fx.emit('ring', tp.x, tp.y, { size: 0.2, size1: 0.9, life: 0.25, color: '#fff0a0', add: true }); }
        if (Math.random() < dt * (6 + this.charge * 20)) { const tp = p.tip(new THREE.Vector3()); w.fx.emit('sparkle', tp.x, tp.y, { n: 1, spread: 0.1, color: this.charge >= 1 ? '#fff0a0' : '#d8f0ff', life: 0.3 }); }
        this.drain(dt * 6, 0.5);
        if (!attackHeld || this.t > 2.5) { this.startAttack(w, 'heavy', this.charge); this.holdT = -1; }
        break;
      }
      case 'dodge':
        if (Math.random() < dt * 30) w.fx.emit('bubbleS', p.x, p.y, { n: 1, spread: 0.2 });
        if (this.t >= DODGE.dur) this.end();
        break;
      case 'aim': this.stepAim(w); break;
      case 'dash': {
        if (this.t < DASH.dur) {
          const sp = this.aimLen / DASH.dur;
          // a locked foe that moved: the line bends a little toward it (never past 25 degrees from the aim)
          const e = this.dashLock;
          if (e && e.alive && !this.dashHits.has(e)) {
            const want = Math.atan2(e.y - p.y, e.x - p.x), cur = Math.atan2(this.dashDir.y, this.dashDir.x);
            let da = want - cur; while (da > Math.PI) da -= TAU; while (da < -Math.PI) da += TAU;
            if (Math.abs(da) < 0.45) { const na = cur + clamp(da, -dt * 6, dt * 6); this.dashDir.set(Math.cos(na), Math.sin(na)); }
          }
          // drive the soft body along the line (walls still stop it)
          p.sb.accel(this.dashDir.x * sp - p.sb.vx, this.dashDir.y * sp - p.sb.vy, 1);
          p.sb.stretch = 0.55; p.sb.stretchDir = Math.atan2(this.dashDir.y, this.dashDir.x);
          this.iframes = Math.max(this.iframes, 0.06);
          this.glow = Math.max(this.glow, 0.8);
          // a ribbon behind (gold on a chain), a wake of bubbles
          p.trailPush(new THREE.Vector3(p.x, p.y - 0.32, 0.6), new THREE.Vector3(p.x, p.y + 0.32, 0.6), this.chainN > 0);
          if (Math.random() < dt * 40) w.fx.emit('bubble', p.x - this.dashDir.x * 0.5, p.y - this.dashDir.y * 0.5, { n: 1, spread: 0.2, speed: 0.5 });
          this.dashSweep(w);
        } else if (this.t - dt < DASH.dur) {
          // brake hard at the end of the line; on land it's an aimed LEAP: it keeps its momentum and arcs on
          if (p.land && p.outOfWater) { p.sb.accel(-p.sb.vx * 0.4, -p.sb.vy * 0.45 + 2.5, 1); p.land.launched(); }
          else p.sb.accel(-p.sb.vx * 0.75, -p.sb.vy * 0.75, 1);
          this.dashEndAt = w.time;
          // a dash that found nobody ends the chain
          if (!this.dashLanded) this.chainN = 0;
        }
        if (this.t >= DASH.dur + DASH.recover) this.end();
        break;
      }
      case 'parry':
        // held: becomes a block once the windows close; released: a short recovery
        if (this.lateT <= 0 && this.parryDown) { this.end(); break; }
        if (this.t >= PARRY_WINDOW + PARRY_RECOVER && !this.parryDown) this.end();
        break;
      case 'drink':
        if (!this.gulped && this.t >= DRINK.gulp) {
          this.gulped = true;
          this.flasks--;
          const before = p.hp;
          p.heal(clamHeal(p.maxHp), w);
          // the slurp: pink heal-jelly sparkles swirl up round the blobfish, a soft ring, and the HP it gave
          w.fx.emit('sparkle', p.x, p.y + 0.3, { n: 10, spread: 0.45, vy: 1.1, color: '#ff9ac8' });
          w.fx.emit('ring', p.x, p.y, { size: 0.4, size1: 1.8, life: 0.4, color: '#ffb8e0', spread: 0, add: true, z: 0.5 });
          w.fx.emit('bubble', p.x, p.y + 0.3, { n: 10, spread: 0.2, speed: 0.8, color: '#ffc8e8' });
          if (p.hp > before) callout(w, hpDelta(p.hp - before), p.x, p.y + 1.1, 'gold', 0.4);
          w.sfx('gulp', p.x, 0.8); w.sfx('shimmer', p.x, 0.5, 1.2);
          p.setExpr('happy', 0.8);
          w.emit('flask', { left: this.flasks });
        }
        if (this.t >= DRINK.dur) this.end();
        break;
      case 'hitstun': if (this.t >= 0.3) this.end(); break;
      case 'guardBroken': if (this.t >= 1.0) this.end(); break;
      case 'whirl': this.end(); break;
    }
  }

  // ------------------------------------------------------------------ defense
  defend(w: World, a: AttackSpec): DefenseResult {
    const p = this.p;
    const parryAge = w.time - this.parryAt;
    let res: DefenseResult;
    if (!p.alive) res = 'immune';
    else if (this.iframes > 0) {
      res = 'dodged';
      if (DODGE.iframes - this.iframes < 0.12) { callout(w, 'DODGE!', p.x, p.y + 0.8, 'hint', 0.3); w.emit('dodge', { perfect: true }); }
    } else if (p.invuln > 0) res = 'immune';
    else {
      // facing check against the attacker's body (a claw tip can overshoot past us), projectiles by their path
      const ox = a.projectile ? a.x : a.src ? a.src.x : a.x;
      const front = (ox - p.x) * (this.faceAim ? this.f : p.facing) > -0.35;
      if (!a.unblockable && a.parryable !== false && this.parryT > 0 && front) res = 'parried';
      else if (!a.unblockable && front && (this.blocking || this.lateT > 0)) {
        this.drain(a.guardDmg ?? 18 + a.dmg * 10, 0.8);
        res = this.stamina <= 0 ? 'guardBreak' : 'blocked';
      } else res = 'hit';
    }
    this.react(w, a, res, parryAge);
    this.onDefend?.(a, res, parryAge);
    return res;
  }

  private react(w: World, a: AttackSpec, res: DefenseResult, parryAge: number) {
    const p = this.p;
    const ang = Math.atan2(a.y - p.y, a.x - p.x);
    const cx = p.x + Math.cos(ang) * 0.45, cy = p.y + Math.sin(ang) * 0.45;
    if (res === 'parried') {
      parryFlash(w, cx, cy, ang);
      this.slowmo(w, 0.35, 0.45);
      this.glow = 1;
      callout(w, 'PARRY!', p.x, p.y + 1.1, 'gold', 0.68);
      this.lastParry = 'perfect'; this.lastParryAt = performance.now() / 1000;
      this.parryT = 0; this.lateT = 0;
      this.riposteT = 1.6;
      this.riposteTarget = a.src;
      this.stamina = Math.min(this.staminaMax, this.stamina + 15);
      p.setExpr('cool', 0.8);
      // the blade flicks out to meet the blow
      this.bladeAng = ang + 0.4 * this.f;
      this.logParry(parryAge, 'perfect');
    } else if (res === 'blocked') {
      clang(w, cx, cy, ang);
      p.push(-Math.cos(ang) * 3, -Math.sin(ang) * 2);
      if (this.move === 'parry' && this.lateT > 0 && this.parryT <= 0) {
        this.lastParry = 'late'; this.lastParryAt = performance.now() / 1000;
        callout(w, 'LATE', p.x, p.y + 0.9, 'hint', 0.3);
        w.emit('parry', { perfect: false });
        this.logParry(parryAge, 'late');
      }
      p.setExpr('strain', 0.4);
    } else if (res === 'guardBreak') {
      clang(w, cx, cy, ang, true);
      callout(w, 'GUARD BREAK', p.x, p.y + 1, 'danger', 0.5);
      w.sfx('thud_heavy', p.x, 0.8, 0.8); w.sfx('squeak', p.x, 0.5, 0.7);
      p.push(-Math.cos(ang) * 7, -Math.sin(ang) * 3 + 1);
      this.begin('guardBroken');
      this.staminaDelay = 1.2;
      this.blocking = false; this.parryDown = false;
      p.setExpr('dizzy', 1);
      w.emit('guardBreak', { player: true });
    } else if (res === 'hit' && this.move === 'parry') this.logParry(parryAge, this.parryAt > 0 ? 'missed' : 'none');
  }

  private logParry(age: number, result: string) {
    const rec = { dt: Math.round(age * 1000), result, t: Math.round(performance.now()) };
    this.parryLog.push(rec);
    if (this.parryLog.length > 40) this.parryLog.shift();
    console.log(`[parry] ${result} ${rec.dt}ms after the press (window ${Math.round(PARRY_WINDOW * 1000)}ms)`);
  }

  /** a blow landed on the player (from Blobfish.damage): interrupt whatever was going on */
  onHurt(w: World) {
    if (this.move === 'drink' && !this.gulped) { callout(w, 'DROPPED THE CLAM!', this.p.x, this.p.y + 1, 'danger', 0.34); w.sfx('splash_s', this.p.x, 0.4); }
    if (this.move === 'riposte' && this.slowK < 1) { this.slowK = 1; w.game.timeScale = 1; }
    if (this.move === 'dash') return; // the dash ploughs on (it has i-frames; only unblockables reach here)
    // v8f: a hit snaps you out of the aim (time comes back at once), ends the chain and the streak
    if (this.move === 'aim') { this.btK = 1; if (this.aimWhoosh) audio.play('swish_c', { vol: 0.25, rate: 0.55, dry: true }); }
    this.chainN = 0; this.chainUntil = -99;
    if (this.streak > 0) this.endStreak(w);
    if (this.move !== 'guardBroken') this.begin('hitstun');
    this.dashCharge = 0;
    this.charge = 0; this.holdT = -1; this.buffer = null; this.combo = 0;
  }

  /**
   * a legacy hit (world.hurtPlayer from code that doesn't use attackPlayer): parry / block still work, there's
   * just no attacker to stagger. Returns true when the hit is stopped.
   */
  legacyDefend(w: World, dmg: number, fromX: number, fromY: number, kind?: DamageKind): boolean {
    if (this.resolving) return false;
    if (kind === 'explosion' || kind === 'crush') return this.iframes > 0;
    const res = this.defend(w, { src: null, dmg, x: fromX, y: fromY, kind });
    return res !== 'hit';
  }

  // ------------------------------------------------------------------ the blade (after the controller moved)
  /** animate the weapon + body pose and sweep the blade for hits; hand = weapon hand (world) */
  updateBlade(dt: number, w: World, hand: THREE.Vector3) {
    const p = this.p, s = this.spec, m = this.move, f = this.f, a = this.aimAng;
    const stats = p.stats;
    const wk = this.weaponKind();
    let ang = this.bladeAng, thrust = 0, lean = 0, squash = 0, spin = 0, roll = 0, sweep = false, reach = stats.swordReach;
    const ease = (k: number) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);
    if (this.whirlT > 0) {
      ang = this.bladeAng + dt * 22 * f; sweep = true; reach *= 1.3;
      this.whirlTick -= dt;
      if (this.whirlTick <= 0) { this.whirlTick = 0.16; this.hitSet.clear(); w.sfx('sw_swish', p.x, 0.3, 1.3); }
    } else if (s && (m === 'light1' || m === 'light2' || m === 'light3' || m === 'heavy' || m === 'riposte' || m === 'launcher')) {
      const su = s.startup, ac = s.active, t = this.t;
      reach *= s.reach;
      if (m === 'launcher') {
        // the uppercut: blade dips low behind, then sweeps up past the aim to overhead, the body rising into it
        const lo = a - 1.25 * f, hi = a + 1.35 * f;
        if (t < su) { const k = t / su; ang = dampAngle(this.bladeAng, lo, 45, dt); squash = 0.12 * k; lean = -0.2 * k; }
        else if (t < su + ac) { const k = (t - su) / ac; ang = lo + (hi - lo) * ease(k); sweep = true; squash = -0.12; lean = 0.25; thrust = 0.2 * ease(k); }
        else { const k = (t - su - ac) / s.recovery; ang = hi; lean = 0.25 * (1 - k); thrust = 0.2 * (1 - ease(k)); }
      } else if (m === 'light3') {
        // spin slash: coil, then the blade (and the body) whip a full turn
        if (t < su) { const k = t / su; ang = a - 0.9 * f * ease(k); squash = 0.14 * k; lean = -0.25 * k; }
        else if (t < su + ac) { const k = (t - su) / ac; ang = a - 0.9 * f + (TAU + 0.9) * f * ease(k); spin = TAU * ease(k); sweep = wk !== 'caster'; squash = -0.08; }
        else { const k = (t - su - ac) / s.recovery; ang = a + TAU * f * (1 - k * 0) ; lean = 0.15 * (1 - k); }
      } else if (m === 'riposte') {
        // leap-roll, blade raised overhead, then a crushing stab along the aim
        if (t < su) { const k = t / su; ang = a + (1.8 * f) * ease(k); roll = -TAU * 0.5 * ease(k) * f; squash = 0.1 * (1 - k); thrust = -0.15 * k; }
        else if (t < su + ac) { const k = (t - su) / ac; ang = a + 1.8 * f * (1 - ease(k)); roll = -TAU * (0.5 + 0.5 * ease(k)) * f; thrust = 0.7 * ease(k); sweep = true; }
        else { const k = (t - su - ac) / s.recovery; ang = a; thrust = 0.7 * (1 - ease(k)); lean = 0.2 * (1 - k); }
      } else {
        // thrusts: draw back, then the toothpick shoots out along the aim
        const off = m === 'light2' ? -0.35 : m === 'heavy' ? 0 : 0.35;
        const back = m === 'heavy' ? -0.32 : -0.16, out = m === 'heavy' ? 0.85 : 0.45;
        if (t < su) { const k = t / su; ang = a + off * f * ease(k); thrust = back * ease(k); lean = -0.15 * k; squash = m === 'heavy' ? 0.1 : 0.05; }
        else if (t < su + ac) { const k = (t - su) / ac; ang = a + off * f * (1 - ease(k)) * 0.5; thrust = back + (out - back) * ease(k * 1.4); lean = 0.3 * f * 0; sweep = wk !== 'caster'; squash = -0.06; }
        else { const k = (t - su - ac) / s.recovery; ang = a; thrust = out * (1 - ease(k)); }
        lean += (t >= su && t < su + ac + s.recovery * 0.4 ? 0.2 : 0);
      }
    } else if (m === 'charge') {
      const k = this.charge;
      ang = a + (Math.PI * 0.85) * f * ease(Math.min(1, this.t / 0.15)) + Math.sin(w.time * 50) * 0.03 * k;
      thrust = -0.2 * k; squash = 0.06 + 0.12 * k; lean = -0.3 * k;
    } else if (m === 'parry' || this.blocking) {
      // the guard: the toothpick held across in front of the face, nearly upright, leaning toward the aim
      const k = m === 'parry' ? ease(this.t / 0.06) : 1;
      const up = (f > 0 ? 1.28 : Math.PI - 1.28) + clamp(p.aim.y, -0.5, 0.5) * 0.35 * f;
      ang = dampAngle(this.bladeAng, up, 40, dt) + (m === 'parry' && this.t < 0.1 ? Math.sin(this.t * 60) * 0.06 : 0);
      thrust = 0.3 * k; lean = -0.18 * k; squash = 0.05;
      // the perfect window glints on the blade
      if (m === 'parry' && this.parryT > 0 && Math.random() < dt * 30) { const tp = p.tip(new THREE.Vector3()); w.fx.emit('glint', tp.x, tp.y, { n: 1, size: 0.3, life: 0.15, spread: 0.1 }); }
    } else if (m === 'aim') {
      // coiled: the toothpick tucked back like a lance along the aim, the body squashed down, trembling
      const da = Math.atan2(this.dashDir.y, this.dashDir.x), k = clamp(this.aimReal / 0.2, 0, 1);
      ang = da + Math.sin(performance.now() / 1000 * 40) * 0.025 * k; thrust = -0.3 * k; squash = 0.1 + 0.12 * k; lean = -0.2 * k;
    } else if (m === 'dash') {
      ang = Math.atan2(this.dashDir.y, this.dashDir.x); thrust = this.t < DASH.dur ? 0.35 : 0.35 * (1 - (this.t - DASH.dur) / DASH.recover); squash = -0.08;
    } else if (m === 'dodge') {
      const k = this.t / DODGE.dur;
      ang = a + 1.4 * f; roll = -TAU * ease(k) * Math.sign(this.dodgeDir.x || f); squash = -0.1 * Math.sin(k * Math.PI);
    } else if (m === 'drink') {
      const k = clamp(this.t / 0.3, 0, 1), k2 = clamp((DRINK.dur - this.t) / 0.25, 0, 1);
      ang = (f > 0 ? -1.1 : Math.PI + 1.1); lean = -0.45 * Math.min(k, k2); squash = this.t > DRINK.gulp - 0.15 && this.t < DRINK.gulp + 0.1 ? 0.12 : 0;
      if (Math.random() < dt * 12) w.fx.emit('bubbleS', p.x + f * 0.25, p.y + 0.2, { n: 1, spread: 0.05, color: '#a8e890' });
    } else if (m === 'hitstun' || m === 'guardBroken') {
      ang = dampAngle(this.bladeAng, a - 1.2 * f, 8, dt);
      lean = m === 'guardBroken' ? -0.4 + Math.sin(this.t * 30) * 0.05 : -0.2;
    } else {
      // idle: held up and forward, bobbing, pointing roughly where you aim
      const idle = Math.atan2(p.aim.y * 0.6 + 0.35, p.aim.x * 0.6 + p.facing * 0.5);
      ang = dampAngle(this.bladeAng, idle + Math.sin(w.time * 2.2) * 0.08, 10, dt);
    }
    this.bladeAng = ang;
    this.thrust = damp(this.thrust, thrust, 30, dt);
    this.lean = damp(this.lean, lean, 18, dt);
    this.squash = damp(this.squash, squash, 20, dt);
    this.spin = spin; this.roll = roll;
    p.model.weaponAng = ang;
    // blade sweep (hits)
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const base = new THREE.Vector3(hand.x + dx * (0.12 + this.thrust), hand.y + dy * (0.12 + this.thrust), 0.6);
    const tip = new THREE.Vector3(hand.x + dx * (reach + this.thrust), hand.y + dy * (reach + this.thrust), 0.6);
    if (sweep) {
      if (!this.tipValid) { this.lastTip.copy(base); this.tipValid = true; }
      p.trailPush(base, tip, m === 'riposte' || m === 'launcher' || (m === 'heavy' && this.charge > 0.9));
      this.sweep(w, hand.x, hand.y, base, tip);
    } else this.tipValid = false;
    this.lastTip.copy(tip);
  }

  private sweep(w: World, hx: number, hy: number, base: THREE.Vector3, tip: THREE.Vector3) {
    const p = this.p, s = this.spec, m = this.move;
    const st = p.stats;
    for (const e of w.entities) {
      if (!e.alive || e === (p as unknown as Entity)) continue;
      if (e.slash) {
        if (e.slash(base.x, base.y, tip.x, tip.y, st.lineCut, w) || e.slash(this.lastTip.x, this.lastTip.y, tip.x, tip.y, st.lineCut, w)) w.fx.sparks(tip.x, tip.y, 6, undefined, 4);
        continue;
      }
      if (e.team === 'player' || e.team === 'friend' || e.team === 'neutral' || this.hitSet.has(e) || !e.hit) continue;
      const d = Math.min(segDist(e.x, e.y, base.x, base.y, tip.x, tip.y).d, segDist(e.x, e.y, this.lastTip.x, this.lastTip.y, tip.x, tip.y).d, segDist(e.x, e.y, hx, hy, base.x, base.y).d);
      if (d > e.r + 0.08) continue;
      this.hitSet.add(e);
      this.land(w, e, tip, m, s);
    }
  }

  private land(w: World, e: Entity, tip: THREE.Vector3, m: MoveId | null, s: MoveSpec | null) {
    const p = this.p, st = p.stats;
    const heavy = m === 'heavy', rip = m === 'riposte', whirl = this.whirlT > 0, launch = m === 'launcher';
    const mul = whirl ? this.whirlMul : s?.dmg ?? 1;
    let dmg = st.swordDmg * mul * (rip ? 3 : 1);
    const core = coreOf(e);
    const kind = e.kind;
    const dirX = e.x - p.x === 0 ? Math.cos(this.bladeAng) : Math.sign(e.x - p.x);
    const ang = Math.atan2(e.y - p.y, e.x - p.x);
    const hx = e.x - (e.x - tip.x) * 0.5, hy = e.y - (e.y - tip.y) * 0.5;
    const ok = withBlow({ heavy: heavy || launch, riposte: rip, poise: (s?.poise ?? 12) * (whirl ? 0.5 : 1), guardBreak: heavy || rip, weight: rip ? 'riposte' : heavy || launch ? 'heavy' : 'light' }, () =>
      strike(w, p, e, dmg, dirX, 0.3, 'sword', { quiet: true, crit: rip ? false : undefined }));
    if (!ok) {
      // a guard / shell stopped it: the blade bounces off
      if (core && w.time - core.lastBlocked < 0.05) { p.push(-dirX * 4, 0.5); if (this.move && this.move !== 'heavy') { this.t = Math.max(this.t, (s?.startup ?? 0) + (s?.active ?? 0)); } p.setExpr('strain', 0.4); }
      return;
    }
    impact(w, hx, hy, ang, rip ? 'riposte' : heavy ? 'heavy' : 'light', { armour: (e as unknown as { armoured?: boolean }).armoured });
    if (rip) { callout(w, 'RIPOSTE!', e.x, e.y + e.r + 0.9, 'gold', 0.55); w.emit('riposte', { kind }); this.slowmo(w, 0.4, 0.25); }
    if (heavy) { e.vx += Math.cos(ang) * 5; e.vy += Math.sin(ang) * 3; }
    // v8f: the launcher throws a foe up (bosses just take it); blows on a launched foe juggle it
    const air = this.juggleHit(w, e);
    if (launch) {
      w.game.freeze(0.06); w.game.flash('#fff6e0', 0.06);
      if (!e.isBoss) {
        e.vy = Math.max(e.vy, 9.5); e.vx *= 0.3;
        const c = coreOf(e);
        if (c && !(c.move?.hyper && (c.phase === 'windup' || c.phase === 'active')) && c.phase !== 'stagger') c.stagger(w, 0.85, 'flinch');
        this.juggle.set(e, { until: w.time + 1.3, n: 0 });
        callout(w, 'LAUNCH!', e.x, e.y + e.r + 0.7, 'gold', 0.4);
        w.sfx('boing', e.x, 0.4, 1.3);
      }
    }
    this.addStreak(w, rip ? 4 : launch ? 2.4 : heavy ? 2 : air ? 1.8 : 1, launch ? 'launch' : air ? 'air' : 'blade');
    // warrior 6-set: the spinning flourish releases a shockwave
    if (m === 'light3' && (st.sets?.warrior ?? 0) >= 6) { w.fx.shockwave(p.x, p.y, 1.2, '#ffe8a0'); for (const o of w.near(p.x, p.y, 2.4, 'enemy')) if (o !== e) strike(w, p, o, st.swordDmg, o.x - p.x, o.y - p.y, 'crush'); }
    void core;
  }
}
