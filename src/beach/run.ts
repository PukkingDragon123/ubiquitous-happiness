// v8f THE BEACH: one beach floor's live systems, owned by DungeonScreen while plan.beach is set: the tide (waves,
// tide pools), the blobfish's land controller (hops + the DRY meter) and the gimmicks along the shore.
//
//   const beach = new BeachRun(world, level, plan);   each frame beach.update(dt, camX);   beach.hud()   beach.dispose()
import type { World } from '../game/types';
import type { LevelPlan } from '../dungeon/level';
import type { LevelBuild } from '../dungeon/levelBuild';
import type { Blobfish } from '../player/blobfish';
import { Tide } from './tide';
import { LandHop } from './land';
import { Gimmicks, type GimmickHost } from './gimmicks';

export class BeachRun {
  tide: Tide;
  land: LandHop;
  gim: Gimmicks;
  private t = 0;
  private tipT = 4;   // after the floor title
  private tips = 0;
  private statT = 1;

  constructor(public w: World, public lvl: LevelBuild, public plan: LevelPlan, host: GimmickHost) {
    this.tide = new Tide(w, plan);
    const land = this.land = new LandHop();
    land.sandCol = lvl.a.pal.sand[3];
    land.wetAt = (x) => this.tide.wetAt(x);
    this.gim = new Gimmicks(w, lvl, plan, this.tide, land, host);
    land.quickAt = (x) => this.gim.quickAt(x);
    land.onStomp = (x, y, k) => this.gim.stomp(x, y, k);
    (w.player as Blobfish).land = land;
    this.applyStats();
    // the Beachcomber calls the tide in (src/bosses/beachcomber.ts)
    (w as World & { on?(ev: string, fn: (d: Record<string, unknown>) => void): void }).on?.('beachSurge', this.onSurge);
  }

  /** the run's stats (items): dry resistance, bounce */
  applyStats() {
    const s = this.w.run.stats() as unknown as { dryResist?: number; bounce?: number; wetRefill?: number };
    this.land.dryMul = Math.max(0.25, 1 - (s.dryResist ?? 0));
    this.land.bounceMul = 1 + (s.bounce ?? 0);
    this.land.refillMul = 1 + (s.wetRefill ?? 0);
  }

  private onSurge = (d: Record<string, unknown>) => { this.tide.surge((d.h as number) ?? this.plan.beach!.wave.h * 1.2); };

  update(dt: number, camX: number) {
    this.t += dt;
    // items picked up mid-floor
    this.statT -= dt;
    if (this.statT <= 0) { this.statT = 1; this.applyStats(); }
    this.tide.update(dt, camX);
    this.gim.update(dt, camX);
    // first steps onto the sand: how to move here (a couple of times)
    const p = this.w.player;
    this.tipT -= dt;
    if (this.land.active && this.tips < 2 && this.tipT <= 0 && this.land.grounded) {
      this.tips++; this.tipT = 9;
      const touch = this.w.game.input.touchMode;
      this.w.text.pop(this.tips === 1 ? (touch ? 'ON LAND YOU BOUNCE: STICK UP TO CHARGE' : 'ON LAND YOU BOUNCE: HOLD SPACE / W TO CHARGE') : 'DON\'T DRY OUT: WATER, POOLS, WET SAND', p.x, p.y + 1.6, 'hint', { size: 0.32, life: 3.2, vy: 0.15 });
    }
  }

  /** what the HUD shows */
  hud() { return { dry: this.land.dry, onLand: this.land.active, wave: this.tide.stage === 'warn' || this.tide.stage === 'rise' }; }

  dispose() {
    (this.w as World & { off?(ev: string, fn: (d: Record<string, unknown>) => void): void }).off?.('beachSurge', this.onSurge);
    this.gim.dispose();
    this.tide.dispose();
    const p = this.w.player as Blobfish;
    if (p.land === this.land) p.land = null;
  }
}
