// v8f THE BEACH: the tide. Every so often a WAVE washes in: a rumble and a "WAVE!" call a couple of seconds ahead,
// then the whole sea level rises over the low sand (the land you were bouncing over becomes shallow water you can
// swim), holds, and drains back out, leaving the sand it covered wet for a while (wet sand keeps the blobfish from
// drying out). Tide pools are local water above the sea (src/gfx/water/water.ts `pools`): swim in them, they refill
// you. Everything that asks water.heightAt(x) (the blobfish, sea life, splashes) follows the tide for free; the
// surface sheet rides SURF.uLevel and the shaders' light falloff UW.uWaterY.
//
//   const tide = new Tide(world, plan);  each frame tide.update(dt, camX);  tide.wetAt(x)  tide.surge(h)  tide.dispose()
import type { World } from '../game/types';
import type { LevelPlan } from '../dungeon/level';
import { bedAt } from '../dungeon/level';
import { UW } from '../gfx/shaders/underwater';
import { callout } from '../combat/feel';
import { smooth } from '../core/math';

type Stage = 'calm' | 'warn' | 'rise' | 'hold' | 'fall';
const BIN = 1;

export class Tide {
  level = 0;
  stage: Stage = 'calm';
  private t = 0;
  private next: number;
  private H: number;
  private wet: Float32Array;
  /** 0..1 how far the current wave is up (for the HUD / music) */
  get k() { return this.peak > 0 ? this.level / this.peak : 0; }
  private peak = 0;
  /** waves come quicker (the boss's last phase) */
  rush = 1;
  private bed: Float32Array;
  private foamT = 0;

  constructor(public w: World, public plan: LevelPlan) {
    const B = plan.beach!;
    this.H = B.wave.h;
    this.next = B.wave.period * 0.7;
    const n = Math.ceil(plan.W / BIN) + 2;
    this.wet = new Float32Array(n);
    this.bed = new Float32Array(n);
    for (let i = 0; i < n; i++) this.bed[i] = bedAt(plan, i * BIN);
    // tide pools hold their own water
    const pools = B.pools;
    w.water.pools = (x) => { for (const p of pools) if (x > p.x0 && x < p.x1) return p.level + Math.sin(w.time * 1.4 + p.x0) * 0.02; return -1e9; };
    w.water.level = 0;
  }

  private bedAt(x: number) { const i = Math.max(0, Math.min(this.bed.length - 1, Math.round(x / BIN))); return this.bed[i]; }

  /** the sand at x is wet (a wave washed over it lately, or it's right at the sea's edge) */
  wetAt(x: number): number {
    const i = Math.max(0, Math.min(this.wet.length - 1, Math.round(x / BIN)));
    const edge = 1 - smooth(0.35, 0.9, this.bedAt(x) - this.level);
    return Math.max(this.wet[i], edge);
  }
  /** in a tide pool's span */
  inPool(x: number) { return this.plan.beach!.pools.some((p) => x > p.x0 && x < p.x1); }

  /** start a wave now (the boss calls a big one) */
  surge(h = this.H, warn = 1.6) {
    if (this.stage !== 'calm') return;
    this.H = h; this.stage = 'warn'; this.t = 2.2 - warn;
  }

  update(dt: number, camX: number) {
    const w = this.w, B = this.plan.beach!;
    this.t += dt;
    switch (this.stage) {
      case 'calm':
        this.level = Math.max(0, this.level - dt * 0.3);
        this.next -= dt * this.rush;
        if (this.next <= 0) { this.stage = 'warn'; this.t = 0; this.H = B.wave.h * (0.85 + Math.random() * 0.3); }
        break;
      case 'warn':
        if (this.t < dt * 1.5 || (this.t > 0.2 && this.t - dt <= 0.2)) {
          w.sfx('wave', camX - 8, 0.8, 0.8); w.sfx('uw_rumble1', camX, 0.35, 1.3);
          callout(w, 'WAVE!', w.player.x, w.player.y + 1.6, 'hint', 0.55);
        }
        // the sea draws back first (the tell): the waterline sinks a touch
        this.level = -0.25 * smooth(0, 1.2, this.t);
        if (this.t >= 2.2) { this.stage = 'rise'; this.t = 0; this.peak = this.H; w.sfx('flood_rush1', camX, 0.7, 1.1); w.sfx('wave', camX + 4, 0.9, 1); w.game.addShake(0.12); }
        break;
      case 'rise': {
        const k = smooth(0, 1.5, this.t);
        this.level = -0.25 + (this.H + 0.25) * k;
        // the wave front's spray along the shore
        this.foamT -= dt;
        if (this.foamT <= 0) { this.foamT = 0.06; this.spray(camX); }
        if (this.t >= 1.5) { this.stage = 'hold'; this.t = 0; }
        break;
      }
      case 'hold':
        this.level = this.H + Math.sin(this.t * 2.2) * 0.08;
        if (this.t >= 3.6) { this.stage = 'fall'; this.t = 0; w.sfx('wave', camX, 0.5, 0.7); }
        break;
      case 'fall':
        this.level = this.H * (1 - smooth(0, 3.2, this.t));
        if (this.t >= 3.2) { this.stage = 'calm'; this.t = 0; this.next = B.wave.period * (0.8 + Math.random() * 0.4); this.peak = 0; }
        break;
    }
    // what the water covers gets wet; the rest slowly dries in the sun
    for (let i = 0; i < this.wet.length; i++) {
      if (this.bed[i] < this.level - 0.05) this.wet[i] = 1;
      else if (this.wet[i] > 0) this.wet[i] = Math.max(0, this.wet[i] - dt / 11);
    }
    w.water.level = this.level;
    UW.uWaterY.value = this.level;
  }

  private spray(camX: number) {
    const w = this.w;
    // the shoreline points near the camera: where the sand meets the rising water
    for (let x = Math.floor(camX - 14); x < camX + 14; x++) {
      const a = this.bedAt(x), b = this.bedAt(x + 1);
      if ((a - this.level) * (b - this.level) > 0) continue;
      const sx = x + 0.5;
      w.fx.emit('droplet', sx, this.level + 0.1, { n: 3, spread: 0.4, vy: 2.6, speed: 1.6, life: 0.7, grav: -9.8, color: '#f6ffff' });
      if (Math.random() < 0.3) w.fx.splash(sx, 0.8);
    }
  }

  dispose() {
    this.w.water.level = 0;
    this.w.water.pools = null;
    UW.uWaterY.value = this.plan.depth0;
  }
}
