// v8f H10: boss attempts and best times, kept in META.bosses (per boss id). An attempt is counted when the boss is
// summoned in its arena; a kill records the fight time (intro to the final blow) as the best per mode.
//   noteAttempt('kingCrab') -> 3 (this attempt's number)      noteKill('kingCrab', 131.2, 'hard') -> { best, newBest }
import { META, saveMeta } from '../meta/meta';
import type { BossMode } from './base';

export interface BossRecord { attempts: number; kills: number; best?: number; bestHard?: number; bestRadiant?: number }

export function bossRecord(id: string): BossRecord {
  const all = (META.bosses ??= {});
  return (all[id] ??= { attempts: 0, kills: 0 });
}
/** a new attempt at this boss; returns its number */
export function noteAttempt(id: string): number {
  const r = bossRecord(id);
  r.attempts++;
  saveMeta();
  return r.attempts;
}
const KEY: Record<BossMode, 'best' | 'bestHard' | 'bestRadiant'> = { normal: 'best', hard: 'bestHard', radiant: 'bestRadiant' };
/** the boss died: count it, keep the best time for the mode */
export function noteKill(id: string, time: number, mode: BossMode = 'normal'): { best: number; newBest: boolean; prev?: number } {
  const r = bossRecord(id);
  r.kills++;
  const k = KEY[mode], prev = r[k];
  const newBest = prev === undefined || time < prev;
  if (newBest) r[k] = Math.round(time * 10) / 10;
  saveMeta();
  return { best: r[k]!, newBest, prev };
}
/** ids of every boss beaten at least once */
export function bossesBeaten(): string[] { return Object.entries(META.bosses ?? {}).filter(([, r]) => r.kills > 0).map(([id]) => id); }
