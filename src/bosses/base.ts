// Boss base: one per floor. Dormant until the blobfish enters its arena, then an intro (roar + a 3D name /
// title card + 'bossIntro'), 2-3 phases split by hp (each with its own learnable move cycle; a phase change is
// an invulnerable roar + 'bossPhase'), parry windows on the white-glint moves, poise breaks for a riposte, and a
// death sequence (slow-mo, bursts, '<NAME> FELLED', 'kill' {boss: true} + 'bossDefeated', then onDefeated()).
//
// Subclasses build the body, map move ids to MoveDefs and run them:
//   moves: Record<string, MoveDef>; cycles: string[][] (one per phase)
//   approach(dt, w): free movement between moves;  run(dt, w): per-frame move logic (poses, hitboxes)
//   want(id, w): can this move start from here (range check) — else the boss approaches first
//
// v8f H10 — the HOLLOW-KNIGHT design language every boss now shares (src/bosses/hazards.ts has the arena hazards):
//   TELEGRAPHS  every attack has a wind-up pose (the subclass), a glint (white = parry, red = dodge: EnemyCore) and a
//               sound; moves that draw their own tell (tell 'none': rings, aim lines) get a low wind-up cue here
//   PATTERNS    cycles are fixed per phase (learnable); an entry 'a|b' is a BRANCH: choose() picks by range (near: a,
//               far: b) unless the boss overrides it; '?a' is skipped when want() says no (an optional move)
//   ANTI-MASH   blows landed outside an opening pile up; 5 quick ones and the boss shrugs it off with a RETORT (a short
//               red burst round its body: dodge it). Openings (recovery, stagger) reward patience: blows there hit
//               x1.2 and never count as mashing
//   STAGGER     a sustained hit chain (damage dealt without being hit, no long lull) past staggerAt x max HP knocks
//               the boss down for a long STAGGER (riposte damage x1.25 via EnemyCore); the chain resets when you
//               are hit
//   PHASES      2-3 per boss: an invulnerable roar, a slow-mo beat, onPhase() changes the arena / move set
//   CONTACT     touching the body hurts a little (0.5), through attackPlayer: dodge i-frames are honest; off while
//               the boss is staggered, dying or hidden; contactCircles() can shape it
//   MODES       'normal' | 'hard' (faster, x1.35 damage, +20% HP) | 'radiant' (any hit kills) for the Boss Gallery
//   TIMING      fightT runs from the intro to the kill (attempts and best times: src/bosses/records.ts)
import * as THREE from 'three';
import type { Entity, World, Team, DamageKind } from '../game/types';
import type { Arena, BossBar, BossEntity } from '../combat/types';
import { EnemyCore, type MoveDef } from '../combat/core';
import { callout } from '../combat/feel';
import { attackPlayer } from '../combat/resolve';
import { dangerZone } from '../combat/telegraph';
import { clamp } from '../core/math';

export type BossMode = 'normal' | 'hard' | 'radiant';
/** 'm:ss' */
export function fmtTime(s: number) { const t = Math.max(0, Math.round(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; }
const RETORT: MoveDef = { id: 'retort', windup: 0.42, active: 0.16, recover: 0.55, dmg: 1, unblockable: true, kind: 'crush', knock: 10, tellAt: 0.36, hyper: true };

export type BossState = 'dormant' | 'intro' | 'fight' | 'transition' | 'dying' | 'dead';

export abstract class BossBase implements BossEntity {
  kind: string;
  team: Team = 'enemy';
  isBoss = true as const;
  bossId: string;
  bossName: string;
  title: string;
  x: number; y: number; vx = 0; vy = 0; r = 1; alive = true;
  hp: number; maxHp: number;
  obj = new THREE.Group();
  core: EnemyCore;
  state: BossState = 'dormant';
  st = 0;
  phase = 1;
  /** hp fractions where phases 2, 3 start */
  phaseAt: number[] = [0.66, 0.33];
  onDefeated?: () => void;
  facing = -1;
  /** what it drops ('fish' materials or 'human' gear) */
  family: 'fish' | 'human' = 'fish';
  /** the move cycle per phase (learnable patterns) */
  abstract cycles: string[][];
  abstract moves: Record<string, MoveDef>;
  protected cycleI = 0;
  protected queued: string | null = null;
  protected cd = 1;
  protected flash = 0;
  /** extra damage taken multiplier (weak points, enrage) */
  protected vuln = 1;
  /** v8f H10: gallery difficulty */
  bossMode: BossMode = 'normal';
  /** seconds from the intro to now (the kill time) */
  fightT = 0;
  /** contact damage (internal units) and the body's share of r that hurts; 0 turns contact off */
  contact = 0.5;
  protected contactK = 0.7;
  private contactCd = 0;
  /** anti-mash: when the recent blows outside an opening landed, the retort's cooldown */
  private mash: number[] = [];
  private retortCd = 4;
  /** sustained hit chain: damage dealt since the player was last hit (decays after a lull) */
  private chainDmg = 0; private chainT = 0; private chainCd = 0;
  /** the share of max HP a hit chain must deal to stagger the boss */
  staggerAt = 0.1;
  private lastPHp = -1;
  /** range of the 'a|b' branch: near picks a */
  protected branchR = 5;

  constructor(kind: string, public arena: Arena, o: { name: string; title: string; hp: number; poise: number; r: number; x?: number; y?: number }) {
    this.kind = kind; this.bossId = kind;
    this.bossName = o.name; this.title = o.title;
    this.hp = this.maxHp = o.hp;
    this.r = o.r;
    this.x = o.x ?? arena.x0 + (arena.x1 - arena.x0) * 0.72;
    this.y = o.y ?? arena.floor + o.r;
    this.core = new EnemyCore(this, { poise: o.poise, regen: o.poise * 0.12, head: () => this.head() });
    this.core.onStagger = (w, k) => this.onStagger(w, k);
  }
  get phases() { return this.phaseAt.length + 1; }
  /** the Boss Gallery's HARD / RADIANT */
  applyMode(m: BossMode) {
    this.bossMode = m;
    if (m === 'hard') { this.hp = this.maxHp = this.maxHp * 1.2; this.core.speed *= 1.15; this.core.dmgMul *= 1.35; this.staggerAt *= 1.2; }
    if (m === 'radiant') { this.core.speed *= 1.2; this.core.dmgMul = 99; this.contact = Math.max(this.contact, 0.5) * 99; }
  }
  /** a branch in the cycle ('a|b'): near the player the first, else the second (subclasses read the fight) */
  protected choose(opts: string[], w: World): string {
    const p = w.player, d = Math.hypot(p.x - this.x, p.y - this.y);
    return d < this.branchR ? opts[0] : opts[opts.length - 1];
  }
  /** the next move from the cycle (branches resolved, optional moves skipped when they can't start) */
  private nextMove(w: World): string {
    const cyc = this.cycles[Math.min(this.phase, this.cycles.length) - 1];
    for (let guard = 0; guard < cyc.length; guard++) {
      let id = cyc[this.cycleI % cyc.length];
      if (id.startsWith('?')) { id = id.slice(1); if (!this.want(id, w)) { this.cycleI++; continue; } }
      if (id.includes('|')) id = this.choose(id.split('|'), w);
      return id;
    }
    return cyc[0].replace('?', '').split('|')[0];
  }
  head() { return { x: this.x, y: this.y + this.r + 0.4 }; }

  bar(): BossBar {
    return {
      name: this.bossName, title: this.title, hp: Math.max(0, this.hp), max: this.maxHp, phase: this.phase, phases: this.phases, poise: clamp(this.core.poise / this.core.poiseMax, 0, 1), visible: this.state !== 'dormant' && this.state !== 'dead',
      id: this.bossId, phaseAt: this.phaseAt, stagger: this.core.phase === 'stagger', state: this.state,
    };
  }

  // ---------------------------------------------------------------- per frame
  update(dt: number, w: World) {
    this.st += dt;
    this.flash = Math.max(0, this.flash - dt * 5);
    const p = w.player, a = this.arena;
    switch (this.state) {
      case 'dormant':
        this.idlePose(dt, w);
        if (p.alive && p.x > a.x0 + 0.5 && p.x < a.x1 - 0.5 && p.y > a.floor - 1 && p.y < a.top + 1) this.setState('intro', w);
        break;
      case 'intro': {
        this.introPose(dt, w, clamp(this.st / 2.6, 0, 1));
        if (this.st >= 2.6) this.setState('fight', w);
        break;
      }
      case 'fight': {
        this.fightT += dt;
        this.facing = p.x >= this.x ? 1 : -1;
        this.core.facing = this.facing;
        this.core.update(dt, w, () => this.tellPoint());
        this.design(dt, w);
        if (this.core.is('retort')) { this.runRetort(dt, w); break; }
        if (!this.core.busy && p.alive) {
          this.cd -= dt;
          const id = this.queued ?? this.nextMove(w);
          this.queued = id;
          if (!this.moves[id]) { this.queued = null; this.cycleI++; break; }
          if (this.cd <= 0 && this.want(id, w)) {
            this.queued = null; this.cycleI++;
            this.core.start(this.moves[id]);
            this.cue(w, this.moves[id]);
            this.started(w, this.moves[id]);
          } else this.approach(dt, w, id);
        }
        if (this.core.busy && this.core.move) this.run(dt, w);
        if (this.core.phase === 'stagger') this.staggerPose(dt, w);
        break;
      }
      case 'transition': {
        this.fightT += dt;
        this.transitionPose(dt, w, clamp(this.st / 1.8, 0, 1));
        if (this.st >= 1.8) this.setState('fight', w);
        break;
      }
      case 'dying': this.dying(dt, w); break;
      case 'dead': this.deadPose(dt, w); break;
    }
    this.place(dt, w);
  }

  /** float the name + title over the arena on the intro (off where the host screen shows its own title card) */
  introWords = true;

  protected setState(s: BossState, w: World) {
    const prev = this.state;
    this.state = s; this.st = 0;
    if (s === 'intro') {
      w.emit('bossIntro', { id: this.bossId, name: this.bossName, title: this.title });
      const cx = (this.arena.x0 + this.arena.x1) / 2;
      if (this.introWords) w.text.pop(this.bossName, cx, this.arena.floor + (this.arena.top - this.arena.floor) * 0.62, 'title', { size: 1.0, life: 3.4, vy: 0.04 });
      if (this.introWords) w.text.pop(this.title, cx, this.arena.floor + (this.arena.top - this.arena.floor) * 0.62 - 1.0, 'magic', { size: 0.5, life: 3.4, vy: 0.04 });
      w.sfx('boss_growl', this.x, 0.9, 0.8); w.sfx('roar', this.x, 0.6, 0.7);
      w.game.addShake(0.35);
    }
    if (s === 'fight' && prev === 'intro') { this.cd = 0.6; this.cycleI = 0; }
    if (s === 'transition') {
      this.core.cancel();
      this.core.poise = this.core.poiseMax;
      w.emit('bossPhase', { id: this.bossId, phase: this.phase });
      w.sfx('roar', this.x, 0.9, 0.8 - this.phase * 0.05); w.sfx('boss_growl', this.x, 0.7, 0.7);
      w.game.addShake(0.4); w.game.flash('#ffffff', 0.35); w.game.freeze(0.18);
      w.fx.shockwave(this.x, this.y, 2.4, '#ffd0a0');
      this.chainDmg = 0; this.mash = [];
      callout(w, this.phase === this.phases ? 'ENRAGED' : 'PHASE ' + this.phase, this.x, this.y + this.r + 1.4, 'danger', 0.7);
      this.onPhase(w, this.phase);
      this.cycleI = 0; this.queued = null; this.cd = 0.4;
    }
    if (s === 'dying') {
      this.core.cancel();
      // the kill: a hard freeze, then deep slow motion easing back (Hollow Knight's final blow)
      w.game.timeScale = 0.15;
      w.sfx('roar', this.x, 1, 0.55); w.sfx('boom_uw', this.x, 0.8, 0.5);
      w.game.flash('#ffffff', 0.8); w.game.freeze(0.45); w.game.addShake(0.7);
      w.fx.shockwave(this.x, this.y, 4, '#ffffff');
      this.team = 'neutral';
      w.emit('bossSlain', { id: this.bossId, time: this.fightT, mode: this.bossMode });
    }
  }

  // ---------------------------------------------------------------- damage
  hit(dmg: number, dirX: number, dirY: number, w: World, _src: Entity | null, kind?: DamageKind): boolean {
    if (this.state === 'dormant') this.setState('intro', w);
    if (this.state !== 'fight') { if (this.state === 'intro' || this.state === 'transition') { w.fx.sparks(this.x - dirX * this.r, this.y, 8, Math.atan2(dirY, dirX) + Math.PI, 5); w.sfx('sw_clang', this.x, 0.5, 0.8); } return false; }
    const opening = this.core.phase === 'recover' || this.core.phase === 'stagger';
    const d = this.core.receive(w, dmg * this.vuln * (this.core.phase === 'recover' ? 1.2 : 1), dirX, dirY, kind);
    if (d < 0) return false;
    this.hp -= d;
    this.chainDmg += d; this.chainT = 0;
    if (!opening && kind !== 'explosion' && kind !== 'zap') this.mash.push(w.time);
    this.flash = 1;
    this.onHurt(w, d, dirX, dirY, kind);
    const k = this.hp / this.maxHp;
    if (this.hp <= 0) { this.hp = 0; this.setState('dying', w); return true; }
    if (this.phase - 1 < this.phaseAt.length && k <= this.phaseAt[this.phase - 1]) { this.phase++; this.setState('transition', w); }
    return true;
  }
  onParried(w: World) { this.core.parried(w); this.mash = []; }
  /** removed mid-death (the level was torn down): never leave the game in slow motion */
  dispose(w?: World) { if (w && this.state === 'dying') w.game.timeScale = 1; }
  protected onStagger(_w: World, _k: EnemyCore['staggerKind']) {}
  protected onHurt(_w: World, _d: number, _dx: number, _dy: number, _k?: DamageKind) {}
  protected onPhase(_w: World, _n: number) {}
  /** a move just started (sounds, danger zones) */
  protected started(_w: World, _m: MoveDef) {}

  // ---------------------------------------------------------------- the design language (per fight frame)
  private design(dt: number, w: World) {
    const p = w.player;
    this.retortCd -= dt; this.chainCd -= dt; this.contactCd -= dt;
    // the hit chain: a lull drops it, a hit on the blobfish resets it
    this.chainT += dt;
    if (this.chainT > 2.4) this.chainDmg = Math.max(0, this.chainDmg - dt * this.maxHp * 0.03);
    const php = p.hp ?? 0;
    if (this.lastPHp >= 0 && php < this.lastPHp - 1e-4) { this.chainDmg = 0; this.mash = []; }
    this.lastPHp = php;
    const c = this.core;
    if (this.chainDmg >= this.maxHp * this.staggerAt && this.chainCd <= 0 && c.phase !== 'stagger' && !(c.move?.hyper && (c.phase === 'windup' || c.phase === 'active'))) {
      this.chainDmg = 0; this.chainCd = 6; this.mash = [];
      c.cancel(); c.poise = 0;
      c.stagger(w, 2.1, 'broken');
      const h = this.head();
      callout(w, 'STAGGERED!', h.x, h.y + 0.6, 'gold', 0.55);
      w.sfx('thud_heavy', this.x, 0.8, 0.8); w.game.addShake(0.3); w.game.freeze(0.08);
      w.fx.shockwave(this.x, this.y, 2, '#ffe8a0');
      w.emit('bossStagger', { id: this.bossId });
    }
    // anti-mash: five blows in 2.2 s outside an opening -> a retort (not mid-attack, not while staggered)
    const now = w.time;
    this.mash = this.mash.filter((t) => now - t < 2.2);
    if (this.mash.length >= 5 && this.retortCd <= 0 && (c.phase === 'idle' || (c.phase === 'windup' && c.k < 0.5)) && p.alive) {
      this.mash = []; this.retortCd = 7;
      c.cancel(); c.start(RETORT);
      this.queued = null;
      dangerZone(w, this.x, this.y, this.r + 1.8, 0.5, true, () => ({ x: this.x, y: this.y }));
      w.sfx('boss_growl', this.x, 0.7, 1.3);
    }
    // contact: the body hurts a little (through the dodge / i-frames)
    if (this.contact > 0 && this.contactCd <= 0 && p.alive && c.phase !== 'stagger') {
      for (const q of this.contactCircles()) {
        if (Math.hypot(p.x - q.x, p.y - q.y) < q.r + p.r * 0.7) {
          const res = attackPlayer(w, { src: null, dmg: this.contact * (this.bossMode === 'radiant' ? 1 : this.core.dmgMul), x: q.x, y: q.y, kind: 'crush', unblockable: true, knock: 7, name: 'contact' });
          if (res === 'hit') this.contactCd = 1.6; // (v8g: a bump costs a whole mask: rarer, and only the body's core)
          break;
        }
      }
    }
  }
  /** the circles of the body that hurt on touch (default: the body circle, a bit inside its edge) */
  protected contactCircles(): { x: number; y: number; r: number }[] { return this.r > 0.1 ? [{ x: this.x, y: this.y, r: this.r * this.contactK }] : []; }
  /** a sound for every wind-up: moves that draw their own tell (rings, lines) get a low rising cue */
  private cue(w: World, m: MoveDef) {
    if (m.tell === 'none' && (m.dmg > 0 || m.unblockable)) w.sfx('charge', this.x, 0.45, 0.6);
    else if (m.dmg > 0) w.sfx('swish_a', this.x, 0.25, 0.55);
  }
  /** the retort: the boss flares out (a red burst round its body); the subclass poses through staggerPose-like idle */
  private runRetort(dt: number, w: World) {
    const c = this.core;
    if (c.phase === 'windup') { this.idlePose(dt, w); if (Math.random() < dt * 30) w.fx.emit('spark', this.x + (Math.random() - 0.5) * this.r * 2, this.y + (Math.random() - 0.5) * this.r * 2, { n: 1, color: '#ff4020', life: 0.3 }); }
    if (c.justEntered('active')) {
      w.fx.shockwave(this.x, this.y, this.r + 2, '#ff6040'); w.sfx('boom_uw', this.x, 0.6, 1.3); w.game.addShake(0.2);
      callout(w, 'TOO GREEDY', this.x, this.y + this.r + 1, 'danger', 0.4);
    }
    if (c.phase === 'active') {
      const p = w.player;
      if (Math.hypot(p.x - this.x, p.y - this.y) < this.r + 1.9 + p.r) {
        c.strike(w, { x: this.x, y: this.y });
      }
    }
  }

  private deathT = 0;
  protected dying(dt: number, w: World) {
    this.deathT += dt;
    w.game.timeScale = Math.min(1, 0.15 + this.st * this.st * 0.3);
    this.dyingPose(dt, w, clamp(this.st / 3, 0, 1));
    if (Math.random() < dt * 8) {
      const ox = (Math.random() - 0.5) * this.r * 2, oy = (Math.random() - 0.5) * this.r * 1.6;
      w.fx.gore(this.x + ox, this.y + oy, 0.8, { x: ox, y: oy + 1 });
      w.fx.sparks(this.x + ox, this.y + oy, 8, undefined, 5, '#fff0c0');
      w.sfx('hit_squish1', this.x, 0.5, 0.6 + Math.random() * 0.3);
    }
    if (this.st >= 3) {
      w.game.timeScale = 1;
      w.fx.explosion(this.x, this.y, 1.6);
      w.fx.gore(this.x, this.y, 3, { x: 0, y: 1 });
      w.game.flash('#ffffff', 0.7); w.game.addShake(0.6);
      w.sfx('boom_uw', this.x, 1, 0.6); w.sfx('jin_epic', this.x, 0.7);
      const cx = (this.arena.x0 + this.arena.x1) / 2;
      w.text.pop(this.bossName + ' FELLED', cx, this.arena.floor + (this.arena.top - this.arena.floor) * 0.6, 'gold', { size: 0.9, life: 3.5, vy: 0.05 });
      w.run.kills++;
      w.emit('kill', { kind: this.bossId, x: this.x, y: this.y, boss: true, elite: true, size: 'boss', family: this.family });
      w.emit('bossDefeated', { id: this.bossId, name: this.bossName });
      this.state = 'dead'; this.st = 0;
      this.onDefeated?.();
    }
  }
  protected deadPose(dt: number, w: World) {
    // the carcass settles and fades out
    this.y = Math.max(this.arena.floor + this.r * 0.4, this.y - dt * 0.6);
    if (this.st > 4) { this.obj.scale.multiplyScalar(Math.max(0, 1 - dt * 2)); if (this.st > 5) this.alive = false; }
    void w;
  }

  // ---------------------------------------------------------------- hooks
  protected abstract tellPoint(): { x: number; y: number };
  protected abstract want(id: string, w: World): boolean;
  protected abstract approach(dt: number, w: World, next: string): void;
  protected abstract run(dt: number, w: World): void;
  protected abstract place(dt: number, w: World): void;
  protected idlePose(_dt: number, _w: World) {}
  protected introPose(_dt: number, _w: World, _k: number) {}
  protected transitionPose(_dt: number, _w: World, _k: number) {}
  protected staggerPose(_dt: number, _w: World) {}
  protected dyingPose(_dt: number, _w: World, _k: number) {}
  /** the player inside the arena box? */
  protected inArena(x: number, y: number, m = 0) { const a = this.arena; return x > a.x0 - m && x < a.x1 + m && y > a.floor - m && y < a.top + m; }
  /** strike the player if within (cx, cy, r) during the active phase (once per move) */
  protected hitCircle(w: World, cx: number, cy: number, r: number, o: { kind?: DamageKind; knock?: number; dmg?: number } = {}) {
    if (this.core.phase !== 'active' || this.core.landed) return null;
    const p = w.player;
    if (Math.hypot(p.x - cx, p.y - cy) > r + p.r) return null;
    return this.core.strike(w, { x: cx, y: cy, kind: o.kind, knock: o.knock, dmg: o.dmg });
  }
}
