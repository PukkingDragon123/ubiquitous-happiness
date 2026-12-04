// v8f THE BEACH: the blobfish on land. Out of water it can't swim: it BOUNCES. Squashy hops steered left / right;
// hold UP (or Space, or the stick up) to squash down and charge a big bounce, let go to spring (toward the way you
// hold); DOWN in the air is a belly-flop stomp (digs up buried treasure, cracks castles, squashes crabs). The aim
// dash still works: on land it's an aimed LEAP that keeps its momentum and arcs.
//
// The DRY meter: on land the sun dries the blobfish out. Water (the sea, a tide pool, a wave washing over) refills
// it fast, wet sand slowly; empty = chip damage every couple of seconds ("DRYING OUT!") until you get wet.
//
// The Blobfish calls step() before its soft body step (it takes over the forces while on land) and after() after it
// (landings, the squash spring, the meter). src/beach/run.ts owns one per beach floor and sets the hooks.
import type { World } from '../game/types';
import type { Blobfish } from '../player/blobfish';
import { clamp, damp } from '../core/math';
import { callout } from '../combat/feel';

export const DRY_SECONDS = 24;

export class LandHop {
  /** out of water on a beach this frame (the hop controls own the blobfish) */
  active = false;
  grounded = false;
  charging = false;
  charge = 0;
  /** extra squash for the model (+ flattened, - stretched tall) */
  squash = 0;
  private sqV = 0;
  /** how far it has sunk in quicksand (0..1: the model sinks into the sand) */
  sink = 0;
  air = 0;
  private minVy = 0;
  private hopCd = 0;
  private bigHop = false;
  private wasGrounded = false;
  private fastFall = false;
  dry = 1;
  private chipT = 0;
  private sizzleT = 0;
  private warned = false;
  /** item tweaks: bounce height, dry drain (lower = slower), wet refill */
  bounceMul = 1; dryMul = 1; refillMul = 1;
  /** the floor's queries (src/beach/run.ts) */
  wetAt: (x: number) => number = () => 0;
  quickAt: (x: number) => number = () => 0;
  /** a hard landing (a charged hop, a stomp, a launch): what it does to the sand there */
  onStomp?: (x: number, y: number, k: number) => void;
  /** a hop left the ground */
  onHop?: (x: number, y: number, big: boolean) => void;
  expr: string | null = null;
  /** seconds since the last wet (for the HUD's warning flash) */
  sandCol = '#e8c07a';
  /** the launchers (clams, pads) set this: land with a stomp */
  launched() { this.bigHop = true; this.carry = true; this.air = 0.2; this.grounded = false; this.wasGrounded = false; }
  /** flying on a launch (pad, clam, leap): keep the momentum, steer only a little */
  private carry = false;

  /** take over the forces while on land; null = swim as usual (in water) */
  step(p: Blobfish, w: World, dt: number, ax: { x: number; y: number }): { fx: number; fy: number; drag: number } | null {
    const inp = w.game.input;
    this.active = p.outOfWater && p.alive && !p.hooked;
    this.hopCd -= dt;
    // grounded: solid right under the body, not flying up
    const below = w.terrain.sdf(p.x, p.y - p.r - 0.14);
    this.grounded = this.active && below < 0.08 && p.sb.vy < 1.2;
    if (!this.active) { this.charging = false; this.charge = 0; this.air = 0; return null; }
    const qs = p.y - p.r < w.terrain.floorAt(p.x) + 0.7 ? this.quickAt(p.x) : 0;   // not when standing on a rock over it
    const sunk = qs > 0 && this.grounded;
    if (sunk) this.sink = Math.min(1, this.sink + dt * 0.45 * qs); else this.sink = Math.max(0, this.sink - dt * 2.5);
    const weak = 1 - this.sink * 0.55;
    let fx = 0, fy = -18;
    const wantCharge = (inp.key('Space') || ax.y > 0.55) && !p.combat.attacking;
    const busy = p.combat.move === 'dash' || p.combat.move === 'aim';
    if (busy) return { fx: 0, fy: -18, drag: 0.08 };
    if (this.grounded) {
      if (this.wasGrounded === false && this.air > 0.08) this.land(p, w);
      this.air = 0; this.minVy = 0;
      if (wantCharge) {
        // squash down and wind up
        if (!this.charging) w.sfx('squish', p.x, 0.35, 1.3);
        this.charging = true;
        this.charge = Math.min(1, this.charge + dt / 0.6);
        fx = -p.sb.vx * 10;
        if (Math.random() < dt * 8 * this.charge) w.fx.emit('dust', p.x + (Math.random() - 0.5) * 0.6, p.y - p.r, { n: 1, vy: 0.4, speed: 0.4, color: this.sandCol, life: 0.5 });
      } else if (this.charging) {
        // let go: SPRING
        const k = this.charge;
        this.charging = false; this.charge = 0;
        this.hop(p, w, ax.x * (3.5 + k * 3) + p.facing * k * 0.6 * (Math.abs(ax.x) < 0.2 ? 0 : 1), (7.2 + k * 7.2) * this.bounceMul * weak, k > 0.55);
      } else if (Math.abs(ax.x) > 0.2 && this.hopCd <= 0) {
        // steering: a string of little squashy hops
        this.hop(p, w, ax.x * 5.4, 6.0 * this.bounceMul * weak, false);
      } else {
        fx = -p.sb.vx * 9;
      }
    } else {
      this.air += dt;
      this.charging = false;
      this.minVy = Math.min(this.minVy, p.sb.vy);
      // air control and the stomp (down in the air)
      fx = this.carry ? ax.x * 7 - p.sb.vx * 0.15 : (ax.x * 5.6 - p.sb.vx) * 3.2;
      if (ax.y < -0.6 && this.air > 0.12 && !this.fastFall) { this.fastFall = true; this.bigHop = true; p.sb.accel(0, Math.min(0, -8 - p.sb.vy), 1); w.sfx('swish_a', p.x, 0.5, 0.8); }
      if (this.fastFall) fy -= 16;
    }
    this.wasGrounded = this.grounded;
    return { fx, fy, drag: 0.08 };
  }

  private hop(p: Blobfish, w: World, vx: number, vy: number, big: boolean) {
    p.sb.accel(vx - p.sb.vx, vy - p.sb.vy, 1);
    this.grounded = false; this.wasGrounded = false; this.air = 0.001;
    this.bigHop = big; this.fastFall = false; this.carry = big;
    this.sqV -= big ? 9 : 5;
    this.hopCd = 0.06;
    w.sfx(big ? 'boing' : 'jump', p.x, big ? 0.6 : 0.22, big ? 0.9 : 1.2 + Math.random() * 0.2);
    w.fx.emit('dust', p.x, p.y - p.r, { n: big ? 10 : 4, spread: 0.3, speed: big ? 2 : 1, vy: 0.6, color: this.sandCol, life: 0.6 });
    if (big) w.fx.emit('silt', p.x, p.y - p.r + 0.1, { n: 6, spread: 0.4, speed: 1, life: 0.9, size: 0.3, size1: 0.8, alpha: 0.5, color: this.sandCol, drag: 2 });
    this.onHop?.(p.x, p.y, big);
  }

  /** touchdown: the thud, the puff, the squash, a stomp if it came down hard */
  private land(p: Blobfish, w: World) {
    const v = -this.minVy, k = clamp(v / 16, 0, 1);
    this.sqV += 5 + k * 14;
    const fy = p.y - p.r;
    w.fx.emit('dust', p.x, fy, { n: Math.round(3 + k * 12), spread: 0.35 + k * 0.4, speed: 1 + k * 2.5, vy: 0.5, color: this.sandCol, life: 0.7 });
    w.sfx(k > 0.55 ? 'thud_heavy1' : 'squish', p.x, 0.25 + k * 0.5, k > 0.55 ? 1.1 : 1.3 - k * 0.3);
    if (this.bigHop || k > 0.7) {
      w.game.addShake(0.08 + k * 0.12);
      w.fx.shockwave(p.x, fy + 0.1, 0.8 + k * 0.8, '#fff2c8');
      this.onStomp?.(p.x, fy, Math.max(k, this.fastFall ? 0.9 : 0.6));
      p.setExpr('happy', 0.4);
    }
    this.bigHop = false; this.fastFall = false; this.carry = false;
    this.hopCd = 0.05;
  }

  /** after the soft body step: the squash spring, the dry meter */
  after(p: Blobfish, w: World, dt: number) {
    // the squash spring (charging squashes down, flying stretches tall)
    const target = this.charging ? 0.1 + this.charge * 0.32 : this.active && !this.grounded ? -clamp(Math.abs(p.sb.vy) / 40, 0, 0.16) : 0;
    this.sqV += ((target - this.squash) * 220 - this.sqV * 13) * dt;
    this.squash = clamp(this.squash + this.sqV * dt, -0.35, 0.5);
    // the DRY meter
    const inWater = !p.outOfWater;
    const wet = this.wetAt(p.x);
    const before = this.dry;
    if (inWater) this.dry = Math.min(1, this.dry + dt * 0.7 * this.refillMul);
    else if (wet > 0.3 && this.grounded) this.dry = Math.min(1, this.dry + dt * 0.1 * wet * this.refillMul);
    else if (this.active) this.dry = Math.max(0, this.dry - (dt / DRY_SECONDS) * this.dryMul);
    if (before < 0.6 && this.dry >= 0.999 && inWater) { this.warned = false; w.fx.emit('sparkle', p.x, p.y + 0.3, { n: 6, spread: 0.4, vy: 1, color: '#9fe8ff' }); }
    if (this.active && this.dry < 0.3) {
      this.sizzleT -= dt;
      if (this.sizzleT <= 0) { this.sizzleT = 0.25 + this.dry; w.fx.emit('smoke', p.x + (Math.random() - 0.5) * 0.4, p.y + 0.3, { n: 1, vy: 0.8, life: 0.8, size: 0.25, color: '#f4f0e8' }); }
      if (!this.warned) { this.warned = true; callout(w, 'GET WET!', p.x, p.y + 1.3, 'hint', 0.45); w.sfx('steam1', p.x, 0.4, 1.3); }
    }
    if (this.dry <= 0 && this.active) {
      this.chipT -= dt;
      if (this.chipT <= 0) {
        // (v8g masks: one mask per tick, so the ticks are slower than the old half-heart chip)
        this.chipT = 4;
        callout(w, 'DRYING OUT!', p.x, p.y + 1.4, 'danger', 0.5);
        w.sfx('steam1', p.x, 0.7, 0.9);
        if (!(w as World & { god?: boolean }).god) p.damage(0.5, p.x, p.y - 0.2, w);
      }
    } else this.chipT = Math.min(this.chipT, 0.6);
    this.expr = !this.active ? null : this.charging ? 'focus' : this.dry < 0.3 ? 'scared' : this.grounded ? 'brave' : 'happy';
    void damp;
  }
}
