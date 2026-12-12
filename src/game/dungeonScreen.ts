// The v3 RUN: the Binding-of-Isaac loop (fight -> loot -> gear up -> boss, floors, keys / bombs / pearls, shop,
// treasure, post office, secrets, pack-everything) in a continuous 2D side-scrolling ocean. It replaces
// runScreen.ts's wave defense as the run.
//
//   Floors follow the areas from cfg.startArea down the progression (reef > kelp > graveyard > arctic > abyss);
//   3 floors at mastery 0 (floorsForMastery). Each floor is ONE long level (src/dungeon/level.ts, ~300-400 m):
//   open water with an upper lane over mid-water ledges, the seabed lane, a cave branch under a rock lid (with the
//   CHALLENGE arena) that rejoins, Mr. Crab's shop, the post office buoy, a treasure nook (locked chest / pedestal
//   on a ledge), a secret pit under a cracked lid, and the boss arena behind a skull gate at the far end.
//   Encounters are beat-'em-up arena locks: swim in, gates burst out of the sand on both sides, K's enemies spawn
//   (src/combat), the camera frames the fight; clear it and the gates sink with a reward burst. Roaming groups
//   patrol between arenas. Every item pickup goes into the backpack grid (src/dungeon/pack.ts); pearls, keys,
//   bombs and hearts are counters. Death loses the pack (mailed items are safe); the last boss brings it home.
//
//   CROSSROADS (v6, no map): the journey forks. Mid-floor detours split around a rock lid (the champion's den vs the
//   high road, open water vs a quiet grotto): swimming into a lane commits to it (a camera beat, its board stamps,
//   the current pulls you on) and bars rise across the other. Past each boss the seabed splits into two or three
//   exit pits, each signposted (the next biome, its route: deeper / safer / supplies, skulls, a giant, the reward)
//   and dressed in the look of where it leads: the pit you swim down picks the next floor (src/dungeon/routes.ts).
//   You find the way by the signposts (distance from home), the currents (bubble streams and chevrons pointing on),
//   dead ends that say turn back, the area card and the depth gauge; the HUD has no strip map any more.
//
//   DEPTH is the spine: every floor descends ~30-40 m in terraces and ends in an exit shaft past the boss; you swim
//   down it (a down-current, then a dark stretch) straight into the next biome's entry shaft, the counter ticking all
//   the way (real metres = plan.depth0 - y, continuous across floors; UW.uWaterY = depth0 so every shader's light
//   falloff reads real depth). The light is re-graded by the camera's depth (src/dungeon/depth.ts: sunlit ->
//   twilight -> midnight -> hadal), the blobfish's own lantern comes up in the dark, and enemy difficulty, elites,
//   loot luck, pearls and shop prices scale with metres. After the last planned floor's boss: a ROPE to the surface
//   (victory, the pack comes home) or the shaft on into the ENDLESS DEEP (the remaining areas, then the hadal
//   remixes: vents, trench, bone fields, crystal caves) with a rope every second floor. META.records.maxDepth.
//
//   const ds = new DungeonScreen(game); game.register(ds);
//   game.go('dungeon', { cfg })            a new run from a RunConfig (loadout uids come out of the stash)
//   game.go('dungeon', { resume: true })   continue the saved run (loadDungeonSave())
//   game.go('dungeon')                     dev, from the URL: ?preview=dungeon&floor=reef&at=boss|shop|treasure|post|
//                                          secret|challenge|arena|cross|fork|den|grotto&god=1&mastery=0&floorIdx=0
//                                          &seed=N&rich=1&keys=N&bombs=N&pearls=N&route=deep|safe|trade
//                                          &boss=whale (v8: the whale shark fight on any floor)
//   The run's end goes to (window).flow.runEnded(result) when flow has it, else hideout + the result card.
//
// World events (besides K's and the v2 ones): 'arenaLock' {kind}, 'roomCleared' {type}, 'floorCleared' {n},
// 'bossDefeated' {id} (if the boss didn't), 'extract' {items, counts} (mail), 'itemPicked' {id}, 'packFull' {id},
// 'secretFound' {x}, 'buy' {kind, id, price}.
import * as THREE from 'three';
import type { Game, Screen } from './game';
import { Run, type ItemInst } from './run';
import { makeSky } from '../gfx/sky';
import { WaterFX } from '../gfx/water/water';
import { Lighting } from '../gfx/lighting';
import { Particles } from '../gfx/particles';
import { POST } from '../gfx/post';
import { Text3DLayer, Float3D, T3D, type T3DStyle } from '../ui/text3d';
import type { Entity } from './types';
import { Rng } from '../core/rng';
import { clamp, damp } from '../core/math';
import { audio } from '../audio/audio';
import { Blobfish } from '../player/blobfish';
import { SkillBar } from '../skills/hud';
import { ITEMS, installItemSystem, skillLevels, abilityLevels, findSpot, fits, getItem, expandIds } from './items';
import { META, saveMeta, spendMaterials, takeFromStash, postMail, type RunConfig, type RunResult, type RunTally } from '../meta/meta';
import { AREAS as AREA_LIST, masteryScalars, MAX_MASTERY } from '../hideout/mastery';
import { stationsBuilt } from '../hideout/blueprints';
import { homeStations } from '../hideout/rebuild';
import { homeGoals, type HomeGoal } from '../dungeon/homeGoals';
import { spawnEnemy, ENEMIES_FOR, spawnBoss, setArena, ENEMY_INFO, codexId, type BossEntity, type EnemyKind, type PlayerCombatHud, type Arena } from '../combat';
import { roomBudget } from '../combat/index';
import { pickBoss, bossDef, BOSS_BY_ID, type BossBiome } from '../bosses';
import { noteAttempt, noteKill } from '../bosses/records';
import { fmtTime, type BossMode } from '../bosses/base';
import { PausePanel } from '../title/pages';
import { board } from '../waves/board';
import { Dialogue } from '../story/dialogue';
import { genLevel, normalizePlan, floorAreas, floorsForMastery, shelfAt, depthOf, depthSpan, AREA_ORDER, ENTRY_TOP, type LevelPlan, type ArenaPlan, type PoiPlan, type GroupPlan, type ForkPlan, type ChestPlan, type RouteKind } from '../dungeon/level';
import { crossroads, routeOf } from '../dungeon/routes';
import { biomeDef, baseOf, hadalFor, isHadal, isBeach, BEACH_KEYS } from '../dungeon/biomes';
import { BeachRun } from '../beach/run';
import { bedAt } from '../dungeon/level';
import { depthLook, zoneOf, ZONE_NAME, depthDifficulty, depthElite, depthLuck, depthPearls, playerLight, type Zone } from '../dungeon/depth';
import { UW } from '../gfx/shaders/underwater';
import { meadowLook } from '../world/meadow';
import type { LampHandle } from '../gfx/lighting';
import { LevelBuild } from '../dungeon/levelBuild';
import { DungeonWorld } from '../dungeon/world';
import { Pickup, type PickKind } from '../dungeon/pickups';
import { PufferBomb } from '../dungeon/bomb';
import { packAdd, packCells, packTotals, packLoose, packFits } from '../dungeon/pack';
import { RunSummaryCard, type RunSummary } from '../ui/runSummary';
import { DeathMoment } from '../ui/deathMoment';
import { CineDirector } from '../cine/director';
import type { Input } from '../core/input';
import { areaIntroPlan, bossIntroPlan, areaSeen, markAreaSeen, AREA_LINES, type AreaIntroInfo } from '../cine/intros';
import { codexSeen, codexBeaten, codexKnown, codexEntries } from '../ui/codex';
import { buildFish } from '../fish';
import { rollClearReward, rollGear, rollShop, rollMaterial, rollChest, rollKillDrops, rollBig, bigChance, type Reward } from '../dungeon/rewards';
import { DungeonHud, type DungeonHudState, type HudAnchor, type MailState, type Prompt, type DepthHud } from '../dungeon/hud';
import type { PixelUI } from '../ui/pixel/ui';
import type { HudSign } from '../ui/hud3';
import { runSpec, type TouchSpec } from '../ui/touch';
import { plate, PAL } from '../ui/obj/plates';
import { Pedestal, ShopStock, Chest, type ShopStand } from '../dungeon/contents';
import { Critters, registerCritterCodex, type CritterHost } from '../dungeon/critters';
import { healMasks } from '../combat/types';

// ------------------------------------------------------------------ save / resume
export interface DungeonTally extends RunTally { rooms: number; floors: number; pearls: number; chests?: number; far?: number; fish?: number; giants?: number }
interface FloorLoot { kind: PickKind; id?: string; x: number; y: number; n: number; level: number }
export interface DungeonSave {
  v: 4;
  cfg: RunConfig; seed: number;
  floors: string[]; floorIdx: number; plan: LevelPlan; checkX: number;
  hp: number; items: ItemInst[]; nextUid: number;
  pearls: number; keys: number; bombs: number;
  tally: DungeonTally; mailed: string[]; loot: FloorLoot[];
  /** v2 aliases (achievements and other META readers look at activeRun.areas[activeRun.areaIdx]) */
  areas: string[]; areaIdx: number;
  /** floors planned at the start (past them: the endless deep); the run's deepest metre */
  planned: number; maxDepth: number;
  /** v6: the route each floor was reached by (parallel to floors; older saves: all 'main') */
  routes?: RouteKind[];
  /** v6: where a QUIT left the blobfish (height too, so RESUME never puts it on the wrong side of a cave lid) */
  checkY?: number | null;
  /** (v4-v5 saves: the strip map's journey; no longer read) */
  journey?: unknown[];
}
/** the run in progress lives in META.activeRun (v 4) like the v2 run's did, so flow's RESUME finds it */
export function loadDungeonSave(): DungeonSave | null {
  const s = META.activeRun as unknown as DungeonSave | null;
  return s && s.v === 4 ? s : null;
}
export const hasDungeonSave = () => !!loadDungeonSave();
export function clearDungeonSave() { if (loadDungeonSave() || META.activeRun) { META.activeRun = null; saveMeta(); } }

/** the run's end, for flow / the result card: RunResult (the v2 card reads it) + the dungeon's own fields */
export interface DungeonResult extends RunResult {
  won: boolean;
  /** the deepest the run went (m) and whether that beat the record */
  maxDepth: number; record: boolean;
  /** the floor reached, 1-based, and the floors in the run ("FLOOR 2/3") */
  floor: number; floors: number;
  kills: number;
  /** ids lost with the pack (death) */
  packLost: string[];
  /** ids mailed home during the run (safe either way) */
  mailed: string[];
  /** ids brought home by a victory */
  broughtHome: string[];
  /** metres from home at the end (the journey's length) */
  far: number;
  /** what the run's materials (mailed + brought home) did for the house: counts before -> after per piece */
  home: HomeGoal[];
  /** the dungeon already showed agent L's RunSummaryCard for this ending (flow can skip its own result card) */
  summaryShown: boolean;
}

export interface DungeonEnter {
  cfg?: RunConfig; resume?: boolean | DungeonSave;
  /** v8f H10 the title's boss gallery: one boss (or the rush, i = which) with a bare blobfish, no run, no save */
  gallery?: GalleryRun;
  /** v8f H10 RETRY BOSS: the dev params (preview) or the gallery run to carry into the restart */
  retry?: { dev: string | null };
}
export interface GalleryRun { ids: string[]; mode: BossMode; rush: boolean; i: number; hp?: number; times?: number[] }

type Phase = 'play' | 'dead' | 'descend' | 'done';
interface Fight { arena: ArenaPlan; pending: { t: number; kind: EnemyKind; x: number; y: number; elite: boolean }[]; ents: Entity[]; clearT: number; boss: BossEntity | null; bossDone: boolean; bossDeadT: number; t: number }

/** a giant's hittable parts (agent K: team 'enemy' helper entities): never counted as enemies */
const isHelper = (e: Entity) => e.kind === 'hurtbox' || e.kind === 'weakpoint';
/** an enemy's codex page id (agent K's codexId over agent L's codex: 'puffer' -> 'pufferfish'; giants by kind) */
function codexIdOf(kind: string): string | null {
  if (!kind || kind === 'dummy' || kind === 'corpse' || kind === 'blind' || kind === 'hurtbox' || kind === 'weakpoint') return null;
  return codexId(kind.replace(/^human:/, ''));
}
/** a spawn budget filled with kinds (a giant costs 3-4 regular spawns; the last slots go to cheap ones) */
function pickByBudget(rng: Rng, kinds: EnemyKind[], budget: number): EnemyKind[] {
  const out: EnemyKind[] = [];
  const cost = (k: EnemyKind) => ENEMY_INFO[k]?.cost ?? 1;
  let left = budget;
  for (let guard = 0; left > 0.5 && guard < 40; guard++) {
    let k = rng.pick(kinds);
    if (cost(k) > left + 0.5) { const cheap = kinds.filter((q) => cost(q) <= left + 0.5); if (!cheap.length) break; k = rng.pick(cheap); }
    out.push(k); left -= cost(k);
  }
  return out;
}
const AREA_NAME = (id: string) => (isHadal(id) ? biomeDef(id).name : AREA_LIST.find((a) => a.id === id)?.name ?? biomeDef(id).name);
const FAR = 1e9;
/** v8g C10: the controls a cinematic hands the blobfish (nothing pressed) */
const MUTED = {
  down: new Set<string>(), pressed: new Set<string>(), released: new Set<string>(), mouse: { x: 0, y: 0, nx: 0, ny: 0, wheel: 0, moved: false, inside: true },
  touchMode: false, stick: null, aimStick: null, lastKeyboard: 0, lastMouse: 0, touch: null,
  held: () => false, hit: () => false, up: () => false, key: () => false, keyHit: () => false, anyHit: () => false, axis: () => ({ x: 0, y: 0 }),
};

export class DungeonScreen implements Screen {
  /** dev / tests: the level generator and the route graph (console: dungeon.constructor.dev.genLevel({...})) */
  static dev = { genLevel, crossroads };
  name = 'dungeon';
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(36, 1, 0.1, 1200);
  overlay = new THREE.Scene();
  hud = new DungeonHud();
  bar = new SkillBar();
  t3d = new Text3DLayer();
  overlays: { scene: THREE.Scene; camera: THREE.Camera }[] = [
    { scene: this.overlay, camera: this.camera },
    { scene: this.bar.scene, camera: this.bar.camera },
    this.hud.ui.layer,
  ];
  /** the run ended (META already updated); default: flow.runEnded, else hideout + result card */
  onEnd?: (r: DungeonResult) => void;
  /** paused -> quit (the run is saved) */
  onQuit?: () => void;

  run!: Run;
  cfg: RunConfig = { mastery: 0, startArea: 'reef', loadout: [] };
  seed = 1;
  floors: string[] = [];
  floorIdx = 0;
  plan!: LevelPlan;
  level: LevelBuild | null = null;
  keys = 1; bombs = 1;
  tally: DungeonTally = { kills: 0, time: 0, waves: 0, extracted: 0, repairs: 0, bosses: 0, rooms: 0, floors: 0, pearls: 0 };
  mailed: string[] = [];
  world!: DungeonWorld;
  player!: Blobfish;
  phase: Phase = 'play';
  fight: Fight | null = null;
  paused = false;
  light = new Lighting();
  /** where a resume / respawn puts the blobfish (the start, then past each cleared arena) */
  checkX = 9;
  private water = new WaterFX();
  private fx = new Particles();
  private text!: Float3D;
  private dlg!: Dialogue;
  private props: { update(dt: number): void; dispose(): void }[] = [];
  private pedestals = new Map<number, Pedestal>();
  /** the route's chests (plan id -> entity) and any champion drops still shut */
  private chests = new Map<number, Chest>();
  private shop: ShopStock | null = null;
  /** v8: the floor's hermit crabs and sea slugs (src/dungeon/critters.ts) */
  critters: Critters | null = null;
  /** v8f the beach floor's live systems (tide, the land hop, the gimmicks), while plan.beach is set */
  beach: BeachRun | null = null;
  private shopPoi: PoiPlan | null = null;
  /** floors planned by the table (the run is won by surfacing after the last of them, or any rope below) */
  planned = 3;
  /** depth: the run's deepest metre, this floor's, and the animated counter during a descent */
  maxDepth = 0; floorMax = 0;
  private vdepth: number | null = null;
  private lookT = 0;
  private lamp: LampHandle | null = null;
  private desc: { stage: 'sink' | 'dark' | 'arrive' | 'surface'; t: number; from: number; to: number } | null = null;
  private recordBefore = 0;
  /** the route each floor was reached by (parallel to floors) */
  routes: RouteKind[] = [];
  /** where a quit left the blobfish (null: stand it on the floor at checkX) */
  checkY: number | null = null;
  /** the exit pit being swum down, and the metres of the dark drop to the next floor (its route) */
  private exitK = 0;
  private descDrop = 22;
  /** the moment a fork is chosen: the camera leans in on the lane, the current pulls you along it */
  private beat: { t: number; x: number; y: number; fx: number; fy: number; pull: number } | null = null;
  private forkK = 0;
  /** metres from home right now (floor 1 starts at the front door) */
  farNow() { return this.plan ? this.plan.far0 + this.player.x : 0; }
  private vistaK = 0;
  private sky!: THREE.Object3D;
  private groups = new Map<number, Entity[]>();
  private camLook = new THREE.Vector3();
  private camDist = 16.5;
  private lookAhead = 0;
  private seq: { t: number; fn: () => void }[] = [];
  private deadT = -1;
  /** v8h R10: the soulslike death moment (real-time clock: the world runs slowed under it) */
  private death: { dm: DeathMoment; t0: number } | null = null;
  /** v8g C10: the area / boss intro cinematics (console: dungeon.cine) */
  cine = new CineDirector();
  private ended = false;
  private god = false;
  private dev: URLSearchParams | null = null;
  /** v8f H10: the gallery fight / rush in progress; the run as it was at the boss gate (RETRY BOSS); the panel */
  private gallery: GalleryRun | null = null;
  private bossSnap: DungeonSave | null = null;
  private retryPanel: PausePanel | null = null;
  private retryInfo = { name: '', attempt: 0, time: 0 };
  private attemptN = 0;
  /** v8g: the boss bar's note (mode / rush / attempt) */
  private bossNote = '';
  private scal = masteryScalars(0);
  private perks = new Set<string>();
  private mail: MailState | null = null;
  private heartbeat = 0;
  /** run.hp as last synced from the blobfish (item heals raise run.hp; the difference goes to the blobfish) */
  private hpSync: number | null = null;
  private wakeT = 0;
  private ambience: ReturnType<typeof audio.loop> | null = null;
  private v = new THREE.Vector3();
  private hpSeen = new WeakMap<Entity, number>();
  private dmgAcc = new Map<Entity, number>();
  private dmgT = 0;
  private critPending = false;
  private stuck = new WeakMap<Entity, number>();
  private killer: RunResult['killer'] = null;
  private fullPopT = 0;
  private musicKey = '';
  private hintT = 0;
  private hintText = '';
  private hintKey = '';
  /** v8 touch: the E-key prompt showing this frame (lights the USE button with its word) */
  private touchPrompt: string | null = null;
  touch(): TouchSpec | null {
    const p = this.player;
    if (this.summary || this.ended || !this.level || !p) return null;
    if (this.paused) return { buttons: { pause: true } };
    if (this.mail || this.retryPanel) return null;
    if (this.phase === 'dead') return { buttons: { pause: true } };
    const spec = runSpec(p, { prompt: this.touchPrompt, bombs: this.bombs });
    // a question on the floating words: they take the taps (no stick under them)
    if (this.dlg?.choosing) spec.stick = false;
    return spec;
  }
  /** a line of help at the bottom of the screen for a few seconds */
  hint(text: string, life = 4, key = '') { this.hintText = text; this.hintT = life; this.hintKey = key; }
  /** dev: teleport the blobfish (console: dungeon.tp(x, y?)) */
  tp(x: number, y?: number) { const p = this.player, yy = y ?? this.level!.terrain.floorUnder(x, this.plan.top) + 2.5; p.sb.place(x, yy); p.x = x; p.y = yy; this.camLook.copy(this.camTarget(1)); }

  constructor(public game: Game) {
    (window as unknown as { dungeon: DungeonScreen }).dungeon = this;
  }

  // ================================================================ Screen
  resize(w: number, h: number) {
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.hud.resize(w, h, this.game.renderer.getPixelRatio());
    this.bar.resize(w, h);
    this.fx.setPixelScale(h * Math.min(devicePixelRatio || 1, 1.5), this.camera.fov);
  }

  enter(data?: unknown) {
    const d = (data ?? {}) as DungeonEnter;
    this.ended = false; this.paused = false; this.seq = []; this.deadT = -1; this.death?.dm.dispose(); this.death = null; this.killer = null; this.mail = null; this.phase = 'play'; this.summary = null;
    this.arrive = null; this.cine.stop();
    this.game.timeScale = 1;
    POST.uDesat.value = 0; POST.uPulse.value = 0; POST.uFade.value = 0;
    let q = new URLSearchParams(location.search);
    this.god = q.get('god') === '1';
    this.retryPanel = null; this.bossSnap = null;
    this.gallery = d.gallery ? { ...d.gallery, ids: [...d.gallery.ids], times: [...(d.gallery.times ?? [])] } : null;
    if (this.gallery) {
      // the gallery: the boss's own biome, straight at its gate (the dev path: no run counted, nothing saved)
      const def = bossDef(this.gallery.ids[this.gallery.i]) ?? bossDef('kingCrab')!;
      const floor = def.biome === 'beach' ? 'beach:dunes' : def.biome === 'whale' ? 'abyss' : def.biome;
      q = new URLSearchParams({ at: 'boss', floor, boss: def.id, seed: String(4100 + this.gallery.i * 17) });
    }
    this.dev = this.gallery ? q : d.retry ? (d.retry.dev !== null ? new URLSearchParams(d.retry.dev) : null) : !d.cfg && !d.resume ? q : null;
    // perks from home: the v3 stations and the v4 rebuilt pieces (the bed = +1 heart)
    this.perks = new Set([...stationsBuilt(), ...homeStations()]);
    this.setupWorld();
    const save = d.resume === true ? loadDungeonSave() : d.resume || null;
    if (save) this.restore(save);
    else this.fresh(d.cfg ?? this.devConfig(q));
    // the rush carries the blobfish's HP from boss to boss (+2 between)
    if (this.gallery?.hp !== undefined && this.player) { this.player.hp = Math.max(1, Math.min(this.player.maxHp, this.gallery.hp)); this.run.hp = this.hpSync = this.player.hp; }
    this.save();
  }

  exit() {
    this.cine.stop();
    this.ambience?.stop(); this.ambience = null;
    this.teardownLevel();
    this.world?.clear();
    this.player?.dispose();
    this.scene.clear(); this.overlay.clear(); this.t3d.clear();
    this.game.timeScale = 1;
    POST.uDesat.value = 0; POST.uPulse.value = 0; POST.uFade.value = 0; POST.uLetterbox.value = 0;
    this.game.cursor = 'normal';
  }

  // ================================================================ setup
  private devConfig(q: URLSearchParams): RunConfig {
    return { mastery: Number(q.get('mastery') || 0), startArea: q.get('floor') || q.get('area') || 'reef', loadout: [] };
  }

  private setupWorld() {
    this.scene.clear(); this.overlay.clear(); this.t3d.clear();
    this.light = new Lighting();
    this.water = new WaterFX(); this.fx = new Particles(); this.text = new Float3D(this.t3d);
    this.player?.dispose();
    this.player = new Blobfish(0, -6);
    this.run = new Run(1);
    const w = this.world = new DungeonWorld(this.game, this.run, this.scene, this.camera, this.water, this.fx, this.text, new Rng(1), this.player);
    w.god = this.god;
    w.collect = (p) => this.collect(p);
    this.sky = makeSky();
    this.scene.add(this.sky, this.water.group, this.light.group, this.fx.object, this.player.obj, this.t3d.group);
    this.overlay.add(this.text.group);
    this.fx.waterAt = (x) => this.water.heightAt(x);
    this.player.onDeath = () => this.die();
    this.dlg = new Dialogue(this.hud.ui, () => this.camera);
    this.dlg.speaker({ id: 'crab', name: 'MR. CRAB', color: '#e8603a', voice: 'crab_click', pitch: 0.9, anchor: () => this.shop?.head() ?? null });
    this.dlg.speaker({ id: 'manatee', name: 'MARGE', color: '#8ab8e8', voice: 'whale', pitch: 1.6, vol: 0.25, anchor: () => { const m = this.level?.manatee; return m ? new THREE.Vector3(m.x, m.y + 1.3, m.z) : null; }, onTalk: () => this.level?.manatee?.talk() });
    this.dlg.speaker({ id: 'hermit', name: 'HERMIT CRAB', color: '#f0a070', voice: 'crab_click', pitch: 1.5, anchor: () => { const t = this.critters?.talker; return t ? new THREE.Vector3(t.x, t.y + t.h + 0.35, 0) : null; } });
    registerCritterCodex();
    this.wire();
    this.resize(this.game.w, this.game.h);
  }

  private fresh(cfg: RunConfig) {
    // (v7) arriving from the home's swim-out cinematic (src/hideout/exitCine.ts): fade up from its pale water and ease
    // the camera out; 'title' = its title card already named the place, so the first stage skips its own area card
    const cine = (cfg as RunConfig & { cine?: string }).cine;
    this.arrive = cine ? { t: 0, title: cine === 'title' } : null;
    this.cfg = { ...cfg, loadout: [...cfg.loadout] };
    delete (this.cfg as RunConfig & { cine?: string }).cine;
    const dev = this.dev;
    this.seed = dev ? Number(dev.get('seed') || 12345) : (Math.random() * 1e9) | 0;
    this.run.seed = this.seed; this.run.rng = new Rng(this.seed);
    this.world.rng = new Rng(this.seed ^ 0xd00d);
    this.packFromConfig(cfg as RunConfig & { pack?: ItemInst[]; mats?: Record<string, number> }, !!dev);
    this.scal = masteryScalars(this.cfg.mastery);
    // the stages planned (the rope hangs after the last); which biomes they are is chosen at each crossroads
    const chain = floorAreas(this.cfg.startArea, floorsForMastery(this.cfg.mastery, this.scal as { floors?: number }));
    this.planned = chain.length;
    this.maxDepth = 0;
    this.recordBefore = (META as unknown as { records?: { maxDepth?: number } }).records?.maxDepth ?? 0;
    this.floorIdx = dev ? clamp(Number(dev.get('floorIdx') || 0), 0, chain.length - 1) : 0;
    this.floors = chain.slice(0, this.floorIdx + 1);
    this.routes = this.floors.map(() => 'main' as RouteKind);
    const devRoute = dev?.get('route');
    if (devRoute && ['deep', 'safe', 'trade'].includes(devRoute)) this.routes[this.floorIdx] = devRoute as RouteKind;
    this.checkY = null;
    this.keys = dev?.get('keys') ? Number(dev.get('keys')) : 1;
    this.bombs = dev?.get('bombs') ? Number(dev.get('bombs')) : 1;
    this.run.coins = dev?.get('pearls') ? Number(dev.get('pearls')) : 0;
    this.tally = { kills: 0, time: 0, waves: 0, extracted: 0, repairs: 0, bosses: 0, rooms: 0, floors: 0, pearls: 0 };
    this.mailed = [];
    this.installStats();
    this.run.hp = this.run.stats().maxHp;
    if (dev?.get('rich') === '1') for (const id of ['copperOre', 'driftwood', 'coralShard', 'kelp', 'scrap', 'seashell', 'ironOre', 'pearl']) for (let k = 0; k < 4; k++) packAdd(this.run, id);
    if (!dev) { META.runs++; saveMeta(); }
    this.startFloor(this.floorIdx, null, this.floorIdx === 0 ? 0 : 70 + this.floorIdx * 78, this.floorIdx * 360);
  }

  /**
   * the starting pack: the planning table's arranged grid (cfg.pack: stash gear keeps its uid, material stacks have
   * negative uids + n; cfg.mats leave META.materials), else the old loadout path (stash uids, auto-placed)
   */
  private packFromConfig(cfg: RunConfig & { pack?: ItemInst[]; mats?: Record<string, number> }, dev: boolean) {
    this.run.items = [];
    if (dev) { this.run.nextUid = 1; return; }
    if (cfg.pack && cfg.pack.length) {
      const gearUids = cfg.pack.filter((i) => i.uid > 0).map((i) => i.uid);
      const taken = new Map(takeFromStash(gearUids).map((i) => [i.uid, i]));
      const mats = cfg.mats ?? {};
      const haveMats = Object.keys(mats).length ? spendMaterials(mats) : true;
      let uid = 1;
      for (const it of taken.values()) uid = Math.max(uid, it.uid + 1);
      for (const it of cfg.pack) {
        if (!ITEMS[it.id]) continue;
        let inst: ItemInst;
        if (it.uid > 0) { const st = taken.get(it.uid); if (!st) continue; inst = { ...st, gx: it.gx, gy: it.gy, rot: it.rot ?? 0 }; }
        else { if (!haveMats) continue; inst = { uid: uid++, id: it.id, gx: it.gx, gy: it.gy, rot: it.rot ?? 0, level: 1, n: Math.max(1, it.n ?? 1) }; }
        this.run.items.push(inst);
      }
      // anything that no longer fits where it was arranged finds a spot (or rides on the board)
      const ok: ItemInst[] = [];
      for (const inst of this.run.items) {
        if (inst.gx < 0 || !fits(ok, inst, inst.gx, inst.gy, inst.rot)) {
          const sp = findSpot(ok, inst); if (sp) { inst.gx = sp.gx; inst.gy = sp.gy; inst.rot = sp.rot; } else { inst.gx = -1; inst.gy = -1; }
        }
        if (inst.gx >= 0) ok.push(inst);
      }
      this.run.nextUid = Math.max(uid, ...this.run.items.map((i) => i.uid + 1));
      return;
    }
    // the old path: the loadout leaves the stash and goes into the pack
    const items = takeFromStash(cfg.loadout);
    let uid = 1;
    for (const it of items) uid = Math.max(uid, it.uid + 1);
    this.run.nextUid = uid;
    for (const it of items) {
      const inst: ItemInst = { ...it, gx: -1, gy: -1, rot: it.rot ?? 0 };
      const spot = findSpot(this.run.items, inst);
      if (spot) { inst.gx = spot.gx; inst.gy = spot.gy; inst.rot = spot.rot; }
      this.run.items.push(inst);
    }
  }

  private restore(s: DungeonSave) {
    this.cfg = { ...s.cfg, loadout: [...s.cfg.loadout] };
    this.seed = s.seed;
    this.run.seed = s.seed; this.run.rng = new Rng(s.seed);
    this.world.rng = new Rng((s.seed ^ 0xd00d ^ Math.round(s.checkX) * 977) >>> 0);
    this.run.items = s.items.filter((i) => ITEMS[i.id]).map((i) => ({ ...i }));
    this.run.nextUid = s.nextUid;
    this.run.coins = s.pearls; this.keys = s.keys; this.bombs = s.bombs;
    this.floors = [...s.floors];
    this.planned = s.planned ?? s.floors.length; this.maxDepth = s.maxDepth ?? 0;
    this.recordBefore = (META as unknown as { records?: { maxDepth?: number } }).records?.maxDepth ?? 0;
    this.tally = { ...s.tally }; this.mailed = [...s.mailed];
    this.scal = masteryScalars(this.cfg.mastery);
    this.installStats();
    this.run.hp = s.hp;
    this.routes = s.floors.map((_, k) => (s.routes?.[k] ?? 'main'));
    this.checkY = typeof s.checkY === 'number' ? s.checkY : null;
    this.startFloor(s.floorIdx, s, s.plan.depth0, s.plan.far0 ?? 0);
    this.player.hp = Math.max(1, Math.min(this.player.maxHp, Math.round(s.hp)));
    this.hpSync = null;
  }

  /** the pack's item system + hideout station perks + the dungeon's rules (no surface weakness) */
  private installStats() {
    installItemSystem(this.run);
    const inner = this.run.statFn!;
    const P = this.perks;
    this.run.statFn = (base, r) => {
      const s = inner(base, r);
      if (P.has('bunk')) s.maxHp += 1;
      if (P.has('fridge')) s.biteHeal += 1;
      if (P.has('weaponRack')) s.swordDmg += 0.25;
      if (P.has('dummy')) s.swordDmg *= 1.05;
      s.pressureResist = 1;
      return s;
    };
  }
  private applyStats() {
    const p = this.player, st = this.run.stats();
    const hp = p.hp;
    p.setStats(st);
    p.skillLv = skillLevels(this.run);
    p.abilityLv = abilityLevels(this.run);
    p.hp = Math.min(hp, p.maxHp);
    this.hpSync = null;
    this.world.magnet = st.magnet;
  }

  // ================================================================ floors
  private teardownLevel() {
    this.beach?.dispose(); this.beach = null;
    for (const pr of this.props) pr.dispose();
    this.props = [];
    this.pedestals.clear(); this.chests.clear(); this.groups.clear();
    this.shop = null; this.shopPoi = null; this.fight = null;
    this.critters?.dispose(); this.critters = null;
    this.t3d.clear();
    this.dmgAcc.clear();
    this.world?.clearRoom();
    this.level?.dispose();
    this.level = null;
  }

  /**
   * build floor i and drop the blobfish in. depth0 = the real depth (m) of world y = 0 on this floor (0 on the first;
   * below, chosen so the entry shaft continues the descent from the floor above without a jump in the counter)
   */
  private startFloor(i: number, save: DungeonSave | null, depth0 = 0, far0 = 0) {
    this.teardownLevel();
    this.floorIdx = i;
    const area = this.floors[i];
    const seed = (this.seed ^ Math.imul(i + 1, 0x2c1b3c6d)) >>> 0;
    // a rope to the surface hangs past the boss on the last planned floor, then every second floor of the deep
    const rope = i === this.planned - 1 || (i >= this.planned && (i - this.planned) % 2 === 1);
    // the ways on from this floor's end (the crossroads): judged from the depth of its first shelf
    const shelf0 = depth0 + (i === 0 && depth0 <= 0 ? 11 : 14);
    const branches = crossroads(area, i, this.seed, shelf0, this.cfg.mastery, !this.routes.slice(2, i + 1).includes('deep'));
    this.plan = save ? save.plan : genLevel({ n: i, area, seed, mastery: this.cfg.mastery, depth0, rope, far0, route: this.routes[i] ?? 'main', branches });
    this.plan.far0 ??= far0;
    const plan = normalizePlan(this.plan);
    const lvl = this.level = new LevelBuild(this.world, plan, { light: this.game.lowQuality && this.dev?.get('full') !== '1' });
    console.info(`[dungeon] floor ${i + 1} (${area}) ${plan.W.toFixed(0)} m, ${depthSpan(plan).map((v) => v.toFixed(0)).join('-')} m deep, built in ${lvl.buildMs.toFixed(0)} ms`);
    lvl.bind(this.world);
    // the player's lantern first (a pooled point light), then the level's glow lamps
    this.lamp?.release(); this.lamp = this.light.lamp(0, -999, 0, '#ffd8a0', 0, 8);
    lvl.setLighting(this.light);
    // real depth everywhere: the shaders' light falloff, caustics and water colour read it from the water level
    UW.uWaterY.value = plan.depth0;
    const open = plan.top > -2.9;
    this.water.group.visible = open; this.sky.visible = open;
    this.fx.ambient(baseOf(area));
    this.water.sim.setSwell(lvl.a.swell);
    this.lookT = 0;
    this.setTravelArena();
    this.music(lvl.a.music);
    this.ambience?.stop(); this.ambience = audio.loop(lvl.a.ambience, 0.35);
    for (const a of plan.arenas) if (a.cleared) for (const g of lvl.gates.get(a.id) ?? []) g.drop(true);
    if (plan.arenas.find((q) => q.kind === 'boss')?.cleared) lvl.openExit();
    // v8f the beach: only the dunes have a boss; the shallows and the shore are open to the crossroads from the start
    if (plan.beach && !plan.arenas.some((q) => q.kind === 'boss')) lvl.openExit();
    if (plan.beach) this.beach = new BeachRun(this.world, lvl, plan, this.beachHost());
    // dev: ?at=cross starts at the end-of-floor crossroads with the boss already beaten
    if (!save && this.tally.floors === 0 && this.dev?.get('at') === 'cross') { const b = plan.arenas.find((q) => q.kind === 'boss'); if (b) b.cleared = true; lvl.openExit(); }
    this.buildPois();
    this.spawnChests();
    this.buildCritters();
    // the blobfish arrives: dives in from the surface / drops down the entry shaft (or back at the checkpoint)
    let x = save ? save.checkX : plan.startX;
    // (dev: ?at= places the first floor only)
    const at = this.tally.floors === 0 ? this.dev?.get('at') : null;
    if (at && !save) x = this.devJump(at);
    this.checkX = x;
    const p = this.player;
    let y = save || at ? lvl.terrain.floorUnder(x, plan.top) + 2.5 : plan.top - 1.2;
    // (the beach: you arrive swimming in the shallows, not dropping from the sky)
    if (plan.beach && !save && !at) y = Math.max(lvl.terrain.floorUnder(x, plan.top) + 0.8, -1.4);
    // RESUME after a quit: where it was (a cave under a lid stays the cave), if that's open water
    if (save && this.checkY !== null && this.checkY < plan.top - 0.6 && lvl.terrain.sdf(x, this.checkY) > 0.6) y = this.checkY;
    // never back into a lane that was sealed off (an older save, a checkpoint over a cave lid): the lane taken instead
    if (save) for (const f of plan.forks) {
      if (f.chosen < 0 || f.kind === 'end') continue;
      const took = f.lanes[f.chosen];
      if (f.lanes.some((l, j) => j !== f.chosen && x > l.x0 - 1.2 && x < l.x1 + 1.2 && y > l.y0 && y < l.y1)) y = took.side === 'lower' ? took.y1 - 2 : took.y0 + 2.5;
    }
    if (!save) this.checkY = null;
    p.sb.place(x, y); p.x = x; p.y = y;
    if (!save && !at && !plan.beach) { p.sb.accel(open ? 2 / 0.016 : 0, -6 / 0.016, 0.016); this.world.fx.emit('bubbleBig', x, y + 1, { n: 24, spread: 1, speed: 2.5 }); }
    if (!save && !at && plan.beach) { p.sb.accel(3 / 0.016, 4 / 0.016, 0.016); this.world.fx.splash(x, 1.2); this.world.sfx('splash_b', x, 0.6); }
    if (p.obj.parent !== this.scene) this.scene.add(p.obj);
    this.applyStats();
    if (save) for (const it of save.loot) {
      if (it.kind === 'item') { if (it.id && ITEMS[it.id]) this.world.spawnPickup('item', it.x, it.y, { id: it.id, level: it.level, n: it.n, vx: 0, vy: 0 }); }
      else this.world.spawnPickup(it.kind, it.x, it.y, { value: it.n, vx: 0, vy: 0 });
    }
    this.floorMax = depthOf(plan, y);
    this.camLook.copy(this.camTarget(1));
    // (v7) the first moment after the swim-out cinematic: start close on the blobfish diving in, then ease out
    if (this.arrive && i === 0 && !save) { this.camDist = 10.5; this.camLook.set(x + 1.2, y - 0.4, 0); POST.uFadeCol.value.set('#cdf3ff'); POST.uFade.value = 1; POST.uLetterbox.value = 1; }
    this.updateDepth(0, true);
    this.game.post.cut?.();
    if (!save) {
      (this.player as unknown as { combat?: { refill?: () => void } }).combat?.refill?.();
      if (i > 0) this.player.hp = Math.min(this.player.maxHp, this.player.hp + 1);
      // item heals on a new floor (the Lucky Starfish) land on run.hp: sync first so the frame loop carries them over
      this.run.hp = this.hpSync = this.player.hp;
      this.world.emit('enterNode', { type: 'floor', n: i });
    }
    // the area card (the HUD's big title, stamped in letter by letter): the place, then the stage of the voyage, how far
    // from home and the zone (the gauge keeps the live depth)
    const dTop = Math.round(depthOf(plan, plan.base));
    const deeper = i >= this.planned;
    const farM = Math.round(plan.far0 / 10) * 10;
    const stage = deeper ? 'THE DEEP' : `STAGE ${i + 1} OF ${this.planned}`;
    const R = routeOf(plan.route);
    const sub = i === 0 && farM === 0 ? `${stage} - OUTSIDE YOUR FRONT DOOR` : plan.route !== 'main' ? `${stage} - ${R.note} - ${farM} M FROM HOME` : `${stage} - ${farM} M FROM HOME - ${ZONE_NAME[zoneOf(dTop)]}`;
    // v8g C10: entering a new area plays its intro cinematic (src/cine): the full flyover the first time, a short
    // banner on a repeat visit. Not in the boss gallery, not on a resume, not after the swim-out's own title card,
    // not on a dev jump (?cine=full | short forces it; ?cine=0 turns it off)
    this.cine.stop();
    const force = this.dev?.get('cine') ?? new URLSearchParams(location.search).get('cine');
    const devAt = this.tally.floors === 0 && !!this.dev?.get('at');
    const want = force === '0' ? false : force === 'full' || force === 'short' ? true : !this.gallery && !save && !devAt && !(i === 0 && this.arrive);
    if (want) {
      const short = force === 'short' || (force !== 'full' && areaSeen(area));
      markAreaSeen(area);
      this.cine.play(areaIntroPlan(this.areaIntroInfo(area, short, stage, `${(AREA_LIST.find((a) => a.id === area)?.desc ?? AREA_LINES[area] ?? '').replace(/\.$/, '')}${farM ? `  -  ${farM} M FROM HOME` : ''}`)));
    } else {
      if (!(i === 0 && !save && this.arrive?.title) && !this.gallery && this.dev?.get('at') !== 'boss') this.after(0.6, () => {
        this.hud.l.areaCard(AREA_NAME(area).toUpperCase(), sub, deeper ? '#ff9a84' : '#f3e7c9');
        this.game.addShake(0.15);
      });
      audio.play('jin_biome', { vol: 0.5 });
    }
  }

  /** v8g C10: the level's points for the area intro: the arrival, a landmark ahead, the boss's lair (or the way on) */
  private areaIntroInfo(area: string, short: boolean, sub: string, caption: string): AreaIntroInfo {
    const plan = this.plan, T = this.level!.terrain;
    const sx = this.player.x;
    const floorY = (x: number) => T.floorUnder(clamp(x, 1, plan.W - 1), plan.top);
    const start = { x: sx, y: Math.max(floorY(sx) + 3, Math.min(this.player.y, plan.top - 2)) };
    const bossA = plan.arenas.find((q) => q.kind === 'boss');
    const order = ['shop', 'post', 'treasure', 'secret', 'challenge'];
    const pois = plan.pois.filter((q) => q.x > sx + 14 && (!bossA || q.x < bossA.x0 - 8) && order.includes(q.kind)).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.x - b.x);
    let lm: { x: number; y: number } | null = pois[0] ? { x: pois[0].x, y: floorY(pois[0].x) + 2.5 } : null;
    if (!lm && plan.vistas.length) { const vx = plan.vistas.find((v) => v > sx + 12) ?? plan.vistas[0]; lm = { x: vx, y: floorY(vx) + 3 }; }
    if (!lm && plan.forks.length) { const f = plan.forks.find((q) => q.x > sx + 12); if (f) lm = { x: f.x, y: floorY(f.x) + 3 }; }
    const ex = plan.exits[0];
    const lair = bossA ? { x: (bossA.x0 + bossA.x1) / 2, y: bossA.floor + 3 } : ex ? { x: (ex.x0 + ex.x1) / 2, y: ex.top + 3 } : null;
    return {
      area, base: baseOf(area), name: AREA_NAME(area), sub, caption, short, start, landmark: lm, lair, lairIsBoss: !!bossA,
      onCut: () => { this.game.post.cut?.(); },
    };
  }

  /**
   * v8: THE GENTLE GIANT (the whale shark, src/bosses/whaleShark.ts) is the boss of a late floor (stage 3 on) reached by
   * a DEEPER crossroads branch, once a run (its sign reads A GIANT SHADOW: src/dungeon/routes.ts). Dev: &boss=whale.
   */
  whaleFloor(i = this.floorIdx): boolean {
    const db = this.dev?.get('boss');
    if (db === 'whale' || db === 'whaleShark') return true;
    if (db && BOSS_BY_ID[db]) return false;
    // once a run: the first deeper branch from stage 3 on
    return i >= 2 && this.routes[i] === 'deep' && !this.routes.slice(2, i).includes('deep');
  }

  /** dev: start next to a POI / arena (?at=boss|shop|treasure|post|secret|challenge|arena) */
  private devJump(at: string): number {
    const plan = this.plan;
    if (at === 'arena') { const a = plan.arenas.find((q) => q.kind === 'arena'); return a ? a.x0 - 6 : plan.startX; }
    if (at === 'boss') return plan.bossX0 - 6;
    // the crossroads: the end of the floor (?at=cross) and the mid-floor forks (?at=fork | den | grotto)
    if (at === 'cross') { const f = plan.forks.find((q) => q.kind === 'end'); return f ? f.x - 4 : plan.exit.x0 - 6; }
    if (at === 'fork' || at === 'den' || at === 'grotto') { const f = plan.forks.find((q) => q.kind !== 'end' && (at === 'fork' || q.kind === at)); return f ? f.x - 5 : plan.startX; }
    const p = plan.pois.find((q) => q.kind === at);
    if (!p) return plan.startX;
    if (at === 'challenge') { const a = plan.arenas.find((q) => q.kind === 'challenge'); return a ? a.x0 - 9 : p.x; }
    return p.x - 6;
  }

  /** outside an arena, enemies roam in a box round the player's stretch of the level */
  private setTravelArena(cx?: number) {
    const plan = this.plan, x = cx ?? this.player?.x ?? plan.startX;
    setArena(this.world, { x0: Math.max(0.5, x - 18), x1: Math.min(plan.W - 0.5, x + 18), floor: shelfAt(plan, x) - 9, top: plan.top });
  }

  private music(id: string) { if (this.musicKey === id) return; this.musicKey = id; audio.music(id); }

  private buildPois() {
    const plan = this.plan, lvl = this.level!, w = this.world;
    const luck = this.run.stats().luck + depthLuck(depthOf(plan, plan.base));
    for (const p of plan.pois) {
      const rng = new Rng((plan.seed ^ Math.imul(p.id + 3, 0x9e3779b1)) >>> 0);
      switch (p.kind) {
        case 'shop': {
          p.shop ??= rollShop(rng, luck, this.floorIdx).map((sl) => ({ ...sl, price: sl.price + Math.floor(depthOf(plan, plan.base) / 45) }));
          const shop = this.shop = new ShopStock(w, this.t3d, p.shop, (x) => lvl.terrain.floorAt(x), lvl.a.id, p.x);
          this.shopPoi = p;
          lvl.group.add(shop.group);
          shop.setLighting(this.light);
          this.props.push({ update: (dt) => shop.update(dt), dispose: () => shop.dispose() });
          break;
        }
        case 'treasure': {
          // a pedestal nook (the chest nooks are route chests: plan.chests)
          if (p.style === 'pedestal') {
            p.items ??= [rollGear(rng, luck + 1, 'treasure')];
            this.addPedestal(p, p.x, lvl.terrain.floorUnder(p.x, p.y + 1), p.taken ? null : p.items[0]);
          }
          break;
        }
        case 'boss': {
          const a = plan.arenas.find((q) => q.kind === 'boss');
          if (a?.cleared) this.bossRewards(a, p, false);
          void 0;
          break;
        }
        default: break;
      }
    }
  }

  private addPedestal(p: PoiPlan, x: number, floorY: number, id: string | null) {
    const ped = new Pedestal(this.level!.a.id, x, floorY, id);
    this.level!.group.add(ped.group);
    this.pedestals.set(p.id, ped);
    this.props.push({ update: (dt) => ped.update(dt, this.world), dispose: () => ped.dispose() });
  }
  /** the route's chests: every unopened one in the plan (a 'big' one only once its arena is cleared) */
  private spawnChests() {
    const plan = this.plan, T = this.level!.terrain;
    for (const c of plan.chests) {
      if (c.opened) continue;
      if (c.kind === 'big' && c.arena !== undefined && !plan.arenas[c.arena]?.cleared) continue;
      if (c.cache && !c.items) c.items = this.cacheItems(c);
      this.addChest(c, T.floorUnder(c.x, c.y + 0.6));
    }
  }
  /** v8: the floor's hermit crabs and sea slugs: planned once per floor (saved in the plan), spawned as you swim near */
  private buildCritters() {
    const host: CritterHost = {
      world: this.world, plan: this.plan, run: this.run, player: this.player,
      floorUnder: (x, y) => this.level!.terrain.floorUnder(x, y),
      anchor: (x, y, z) => this.anchor(x, y, z),
      rewards: (r, x, y, st) => this.spawnRewards(r, x, y, st),
      dropChest: (x, y) => { this.dropChest('small', x, y); },
      say: (who, text, life) => { if (this.critters) this.critters.talker = who; this.dlg.bark('hermit', text, life); },
      pearls: (y) => depthPearls(depthOf(this.plan, y)),
      fighting: () => !!this.fight,
      title: (n, sub, col) => this.hud.l.title(n, sub, col ?? '#f3e7c9', 2.6),
      hint: (t, l, k) => this.hint(t, l, k),
      refresh: () => { this.installStats(); this.applyStats(); },
      save: () => this.save(),
    };
    this.critters = new Critters(host);
    this.critters.build(this.scene);
  }
  /** a supply cache: what the house still needs (the current goal's missing materials first), else this water's own */
  private cacheItems(c: ChestPlan): string[] {
    const rng = new Rng((this.plan.seed ^ Math.imul(c.id + 5, 0x2545f491)) >>> 0);
    const need: string[] = [];
    for (const g of homeGoals({}, 4)) for (const l of g.lines) if (l.have < l.need && ITEMS[l.id]) need.push(l.id);
    const out: string[] = [];
    const n = rng.int(4, 6);
    for (let k = 0; k < n; k++) out.push(need.length && rng.chance(0.8) ? need[Math.min(need.length - 1, Math.floor(rng.next() * Math.min(need.length, 3)))] : rollMaterial(rng, baseOf(this.plan.area)));
    return out;
  }
  private addChest(c: { id: number; kind: Chest['ck'] } & Partial<import('../dungeon/level').ChestPlan>, y: number, fallFrom?: number): Chest {
    const ent = new Chest(c.kind, c.x ?? this.player.x, y, { plan: c.x !== undefined && c.opened !== undefined ? (c as import('../dungeon/level').ChestPlan) : undefined, fallFrom });
    this.world.add(ent);
    if (ent.plan) this.chests.set(ent.plan.id, ent);
    return ent;
  }
  /** a chest drops in from above and thuds onto the floor (arena clears, champions) */
  private dropChest(kind: Chest['ck'], x: number, y: number, plan?: import('../dungeon/level').ChestPlan): Chest {
    const T = this.level!.terrain, fl = T.floorUnder(x, y + 0.6);
    const ent = new Chest(kind, x, fl, { plan, fallFrom: Math.min(this.plan.top - 1, Math.max(y, fl) + 5) });
    this.world.add(ent);
    if (plan) this.chests.set(plan.id, ent);
    this.world.fx.emit('glow', x, Math.max(y, fl) + 4, { n: 2, size: 2.6, life: 0.6, color: '#ffe0a0' });
    this.world.sfx('magic_whoosh1', x, 0.5);
    return ent;
  }

  /** chests open when the blobfish touches them (a locked one spends a key, automatically); E works too */
  private updateChests(): Prompt | null {
    const p = this.player, w = this.world, E = this.game.input.hit('interact');
    if (!p.alive || this.phase !== 'play') return null;
    let prompt: Prompt | null = null;
    for (const e of w.entities) {
      if (!(e instanceof Chest) || e.open || !e.alive || e.falling) continue;
      const d = Math.hypot(p.x - e.x, p.y - (e.y + 0.5));
      if (d > e.r + 1.4) continue;
      const touch = d < e.r + 0.55 || E;
      if (e.locked) {
        if (this.keys <= 0) {
          if (touch) e.refused = 0.5;
          prompt = { key: '', label: 'LOCKED: NEEDS A KEY', at: this.anchor(e.x, e.y + 1.6), bad: true };
          continue;
        }
        if (!touch) { prompt = { key: 'E', label: 'UNLOCK (1 KEY)', at: this.anchor(e.x, e.y + 1.6) }; continue; }
        this.keys--; e.unlockFx(w);
      }
      if (!touch) { prompt = { key: 'E', label: 'OPEN', at: this.anchor(e.x, e.y + 1.6) }; continue; }
      this.openChest(e);
    }
    return prompt;
  }

  private openChest(c: Chest) {
    c.openNow(this.world);
    const plan = this.plan;
    const pk = depthPearls(depthOf(plan, c.y));
    const luck = this.luck(c.y);
    const kind = c.ck === 'big' || c.ck === 'locked' || c.ck === 'sunken' || c.ck === 'elite' ? c.ck : 'small';
    const rewards: Reward[] = c.plan?.items ? c.plan.items.map((id) => ({ kind: 'item' as const, id })) : rollChest(this.world.rng, kind, baseOf(plan.area), luck, pk);
    // the boss's chest: a better shot at one of the big pieces
    const bossChest = c.plan?.arena !== undefined && plan.arenas[c.plan.arena]?.kind === 'boss';
    if (bossChest && this.world.rng.chance(bigChance('boss', luck))) { const b = rollBig(this.world.rng); if (b) rewards.unshift({ kind: 'item', id: b }); }
    if (c.plan?.poi !== undefined) { const poi = plan.pois[c.plan.poi]; if (poi) { poi.done = true; poi.taken = true; } }
    // the loot bursts out a beat after the lid swings
    this.after(0.35, () => this.spawnRewards(rewards, c.x, c.y + 0.9, true));
    this.world.emit('chestOpened', { kind: c.ck, x: c.x, y: c.y });
    this.tally.chests = (this.tally.chests ?? 0) + 1;
    this.save();
  }

  // ================================================================ arenas
  /** the real depth (m) of the blobfish / of a world y on this floor */
  depthNow() { return this.vdepth ?? (this.plan.beach ? Math.max(0, depthOf(this.plan, this.player.y)) : depthOf(this.plan, this.player.y)); }
  /** v8f the beach has no depth: its danger and loot count as reef-to-kelp metres, rising along its three floors */
  private beachM() { return 45 + 35 * BEACH_KEYS.indexOf(this.plan.beach!.key); }
  /** danger scales with depth (metres), not the floor index */
  private difficulty(y = this.player.y) { return depthDifficulty(this.plan.beach ? this.beachM() : depthOf(this.plan, y), this.cfg.mastery); }
  /** loot luck: the run's stats plus the depth bonus */
  private luck(y = this.player.y) { return this.run.stats().luck + depthLuck(this.plan.beach ? this.beachM() : depthOf(this.plan, y)); }
  /** which enemy table: the floor's biome; on the beach, land foes on the sand and warm-water fish in the channels */
  private enemyTable(x: number) {
    if (!this.plan.beach) return baseOf(this.floors[this.floorIdx]);
    return bedAt(this.plan, x) > 0.1 ? 'beach' : 'beachSea';
  }
  /** what the beach's gimmicks need from the run */
  private beachHost(): import('../beach/gimmicks').GimmickHost {
    return {
      rewards: (r, x, y) => this.spawnRewards(r, x, y, true),
      dropChest: (x, y) => { this.dropChest('small', x, y); },
      note: (title, text) => { this.hud.l.title(title, '', '#f3e7c9', 2.2); this.dlg.bark('hermit', text, 6); },
      spawn: (kind, x, y) => this.spawnOne({ kind, x, y, elite: false }, null),
      fighting: () => !!this.fight,
      luck: () => this.luck(),
      hint: (t, l, k) => this.hint(t, l ?? 3, k ?? ''),
    };
  }
  private arenaBox(a: ArenaPlan): Arena { return { x0: a.x0, x1: a.x1, floor: a.floor, top: a.top }; }

  /** the player is inside an uncleared arena: lock it */
  private checkArenas() {
    if (this.fight || this.phase !== 'play') return;
    const p = this.player;
    for (const a of this.plan.arenas) {
      if (a.cleared) continue;
      if (p.x < a.x0 + 1.5 || p.x > a.x1 - 1.5 || p.y > a.top + 0.5 || p.y < a.floor - 1) continue;
      this.lockArena(a);
      return;
    }
  }

  private lockArena(a: ArenaPlan) {
    const lvl = this.level!, rng = new Rng((a.seed ^ 0xe7e7) >>> 0);
    const f: Fight = this.fight = { arena: a, pending: [], ents: [], clearT: 0, boss: null, bossDone: false, bossDeadT: -1, t: 0 };
    for (const g of lvl.gates.get(a.id) ?? []) g.raise();
    setArena(this.world, this.arenaBox(a));
    this.world.emit('arenaLock', { kind: a.kind, id: a.id });
    audio.play('k_bong', { vol: 0.5 });
    if (a.kind === 'boss') {
      this.music(this.plan.beach ? 'mu_aquarium' : 'mu_volcano');
      this.after(1.4, () => {
        if (this.fight !== f) return;
        const id = this.bossIdFor();
        // RETRY BOSS: the run as it is right now, at the gate (not in the gallery: that restarts on its own)
        if (!this.gallery) this.bossSnap = this.snapshot(a);
        const b = f.boss = spawnBoss(this.world, id, this.arenaBox(a));
        // deeper bosses hit the same, but take longer to bring down (the endless deep keeps climbing)
        const hpK = this.gallery ? 1 : this.scal.enemyHp * (1 + Math.max(0, depthOf(this.plan, a.floor) - 60) / 400);
        if (b.hp !== undefined) { b.hp *= hpK; if (b.maxHp) b.maxHp *= hpK; }
        (b as BossEntity & { applyMode?(m: BossMode): void }).applyMode?.(this.gallery?.mode ?? 'normal');
        this.attemptN = this.dev && !this.gallery ? 1 : noteAttempt(b.bossId);
        if (!codexKnown(b.bossId)) codexSeen(b.bossId, depthOf(this.plan, a.floor));
        b.onDefeated = () => this.bossDown();
        // the dungeon's own boss card below names it: no second set of floating words
        if ('introWords' in b) (b as { introWords: boolean }).introWords = false;
        f.ents.push(b);
        const info = b.bar?.();
        const g = this.gallery, tag = g ? `${g.mode !== 'normal' ? g.mode.toUpperCase() + ' - ' : ''}${g.rush ? `RUSH ${g.i + 1} OF ${g.ids.length} - ` : ''}` : '';
        // v8g: no title card; the boss's own 3D bar builds in at the bottom with the name painted on, and its title line
        // carries the mode / rush / attempt note
        void info;
        this.bossNote = `${tag}${this.attemptN > 1 ? `ATTEMPT ${this.attemptN}` : ''}`.replace(/ - $/, '');
        audio.play('boss_growl', { vol: 0.7 }); audio.play('roar1', { vol: 0.4 });
        this.game.addShake(0.4);
        // v8g C10: the boss intro cinematic (the camera onto the boss through its roar, its name banner, then the bar)
        this.bossIntro(b);
      });
      return;
    }
    const dif = this.difficulty(a.floor) + (a.kind === 'challenge' ? 0.35 : 0);
    const kinds = ENEMIES_FOR(this.enemyTable((a.x0 + a.x1) / 2), dif);
    const [lo, hi] = roomBudget(dif);
    let n = rng.int(lo, hi) + this.scal.extraPerWave;
    const list: { kind: EnemyKind; elite: boolean }[] = [];
    if (a.kind === 'challenge') {
      const big: EnemyKind = kinds.includes('comber') ? 'comber' : kinds.includes('heavy') ? 'heavy' : kinds.includes('moray') ? 'moray' : kinds[0];
      list.push({ kind: big, elite: true });
      n = 2 + this.scal.extraPerWave;
      this.title3d('CHALLENGE', 'A CHAMPION BLOCKS THE WAY', T3D.danger, 2.6, { x: (a.x0 + a.x1) / 2, y: a.floor + 5 });
    }
    // n is a spawn budget: a giant human costs 3-4 of it (agent K's ENEMY_INFO cost)
    for (const kind of pickByBudget(rng, kinds, n)) list.push({ kind, elite: rng.chance(depthElite(depthOf(this.plan, a.floor))) });
    const p = this.player;
    list.forEach((e, i) => {
      const pos = this.spawnPoint(rng, e.kind, a, p.x);
      f.pending.push({ t: 0.8 + i * 0.15, kind: e.kind, x: pos.x, y: pos.y, elite: e.elite });
      this.after(0.3 + i * 0.15, () => { if (this.fight === f) this.world.fx.emit('silt', pos.x, pos.y, { n: 10, spread: 0.6, speed: 0.6, life: 1.4, size: 0.5, size1: 1.3, color: new THREE.Color(lvl.a.pal.silt), alpha: 0.55, drag: 2 }); });
    });
  }

  /** v8g C10: the camera swings onto the boss (its own intro pose plays, held while the cinematic runs), its cloth
   *  name banner drops and unrolls, then is yanked down as the 3D boss bar builds in. Short on a retry and in the rush. */
  private bossIntro(b: BossEntity) {
    const force = new URLSearchParams(location.search).get('cine');
    if (force === '0') return;
    const def = bossDef(b.bossId);
    const obj = (b as BossEntity & { obj?: THREE.Object3D }).obj;
    let cx = b.x, cy = b.y, rad = Math.max(1.2, b.r ?? 1.5);
    if (obj) {
      // the body's own meshes near it (helpers, lines and far-flung parts don't count; a forty-metre siphonophore
      // is framed by its float end)
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3(), mb = new THREE.Box3(), mc = new THREE.Vector3();
      obj.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.visible || !m.geometry) return;
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        mb.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld);
        mb.getCenter(mc);
        if (Math.abs(mc.x - b.x) < 9 && Math.abs(mc.y - b.y) < 9) box.union(mb);
      });
      if (!box.isEmpty()) {
        const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
        cx = c.x; cy = c.y; rad = Math.max(rad, Math.min(6, Math.max(sz.x, sz.y) * 0.5));
      }
    }
    const a = this.fight?.arena;
    if (a) { cx = clamp(cx, a.x0 + 2, a.x1 - 2); cy = clamp(cy, a.floor + 1, a.top - 1); }
    const short = force === 'short' || (force !== 'full' && (this.attemptN > 1 || (!!this.gallery?.rush && this.gallery.i > 0)));
    this.cine.play(bossIntroPlan({
      name: def?.name ?? b.bar().name, title: def?.title ?? b.bar().title, danger: def?.danger ?? 3, short, water: !this.plan.beach,
      center: { x: cx, y: cy }, radius: rad, side: this.player.x < cx ? -1 : 1,
      onCut: () => this.game.post.cut?.(),
    }));
  }

  private spawnPoint(rng: Rng, kind: EnemyKind, a: { x0: number; x1: number; floor: number; top: number }, px: number): { x: number; y: number } {
    const T = this.level!.terrain;
    const floorKind = kind === 'crab' || kind === 'moray' || kind === 'heavy' || kind === 'comber';
    const yTop = Math.min(a.top - 1.5, a.floor + 10);
    for (let k = 0; k < 40; k++) {
      const x = rng.range(a.x0 + 2, a.x1 - 2);
      if (Math.abs(x - px) < 5) continue;
      const fl = T.floorUnder(x, yTop);
      const y = floorKind ? fl + 0.7 : rng.range(Math.max(a.floor, fl) + 1.8, yTop);
      if (T.sdf(x, y) < 1.0) continue;
      return { x, y };
    }
    return { x: (a.x0 + a.x1) / 2 + (px < (a.x0 + a.x1) / 2 ? 5 : -5), y: a.floor + 4 };
  }

  private spawnOne(s: { kind: EnemyKind; x: number; y: number; elite: boolean }, arena: Arena | null): Entity {
    const e = spawnEnemy(this.world, s.kind, s.x, s.y, { elite: s.elite, difficulty: this.difficulty(s.y), ...(arena ? { arena } : {}) });
    if (e.hp !== undefined) { e.hp *= this.scal.enemyHp; if (e.maxHp) e.maxHp *= this.scal.enemyHp; }
    this.world.fx.emit('bubbleBig', s.x, s.y, { n: 8, spread: 0.5, speed: 1.6 });
    this.world.sfx('gloop1', s.x, 0.4);
    return e;
  }

  private updateFight(dt: number) {
    const f = this.fight!;
    f.t += dt;
    for (const s of f.pending) s.t -= dt;
    const due = f.pending.filter((s) => s.t <= 0);
    f.pending = f.pending.filter((s) => s.t > 0);
    for (const s of due) f.ents.push(this.spawnOne(s, this.arenaBox(f.arena)));
    if (f.arena.kind === 'boss') {
      const b = f.boss;
      if (b && !f.bossDone) {
        if ((b.hp ?? 1) <= 0) { if (f.bossDeadT < 0) f.bossDeadT = 0; f.bossDeadT += dt; if (f.bossDeadT > 2.5) this.bossDown(); }
        else if (!b.alive) this.bossDown();
      }
      // safety: a boss that never turned up (spawn failed) doesn't lock the floor forever
      if (!b && f.t > 8) this.bossDown();
      return;
    }
    if (!f.ents.length && f.pending.length) return;
    const alive = this.alive(f.ents, f.arena.top, dt, f.arena);
    // safety: a long fight down to its last stragglers (hiding in rock, wandering off) ends with them fleeing
    if (alive > 0 && alive <= 2 && f.t > 100 && !f.pending.length) {
      for (const e of f.ents) if (e.alive && e.team === 'enemy' && !isHelper(e)) { e.alive = false; this.world.fx.burst('bubble', e.x, e.y, 14, 2); this.world.emit('escaped', { kind: e.kind, x: e.x, y: e.y }); }
      this.hud.l.title('THEY FLED', '', '#9fe8ff', 1.6);
    }
    if (alive === 0 && !f.pending.length) { f.clearT += dt; if (f.clearT > 0.7) this.arenaCleared(); } else f.clearT = 0;
  }
  private away = new WeakMap<Entity, number>();

  /** living enemies of a list (a diver pinned under the ceiling trying to surface counts as gone after a while) */
  private alive(ents: Entity[], top: number, dt: number, a?: ArenaPlan): number {
    let n = 0;
    for (const e of ents) {
      if (!e.alive || e.team !== 'enemy' || isHelper(e)) continue;
      // dying (hp gone, death anim playing) counts as dead
      if (e.hp !== undefined && e.hp <= 0) continue;
      // outside the arena's box (pushed through a gate, wedged in rock) for a while: back in the middle
      if (a) {
        const out = e.x < a.x0 - 0.5 || e.x > a.x1 + 0.5 || e.y < a.floor - 4 || e.y > top + 1 || this.world.terrain.sdf(e.x, e.y) < -0.3;
        const t = out ? (this.away.get(e) ?? 0) + dt : 0;
        this.away.set(e, t);
        if (t > 2.5) {
          const pos = this.spawnPoint(this.world.rng, e.kind as EnemyKind, a, this.player.x);
          e.x = pos.x; e.y = pos.y; e.vx = 0; e.vy = 0; this.away.set(e, 0);
          this.world.fx.emit('bubbleBig', e.x, e.y, { n: 8, spread: 0.5, speed: 1.6 });
        }
      }
      const st = (e as unknown as { state?: string }).state;
      if (st === 'retreat' || st === 'breathe') {
        const t = (this.stuck.get(e) ?? 0) + (e.y > top - 2.5 ? dt : 0);
        this.stuck.set(e, t);
        if (t > 3) { e.alive = false; this.world.fx.burst('bubble', e.x, e.y, 14, 2); this.world.emit('escaped', { kind: e.kind, x: e.x, y: e.y }); continue; }
      }
      n++;
    }
    return n;
  }

  private arenaCleared() {
    const f = this.fight;
    if (!f) return;
    const a = f.arena, lvl = this.level!;
    a.cleared = true;
    this.fight = null;
    this.tally.rooms++; this.tally.waves++;
    for (const g of lvl.gates.get(a.id) ?? []) g.drop();
    this.setTravelArena();
    audio.play('jin_good', { vol: 0.45 });
    this.title3d(a.kind === 'challenge' ? 'CHAMPION DOWN' : 'CLEARED', '', T3D.gold, 1.8, { x: this.player.x, y: this.player.y + 2.4 });
    this.world.emit('roomCleared', { type: a.kind === 'challenge' ? 'challenge' : a.kind === 'boss' ? 'boss' : 'combat', id: a.id });
    const cx = clamp(this.player.x, a.x0 + 3, a.x1 - 3), cy = Math.min(a.top - 2, this.player.y + 1.5);
    // the big chest drops in where the fight was
    const big = this.plan.chests.find((c) => c.arena === a.id && c.kind === 'big' && !c.opened);
    // (a few metres from the blobfish, so you see it land and swim over to open it)
    if (big) {
      const px = this.player.x, side = px + 3.4 < a.x1 - 2 ? 1 : -1;
      const bx = Math.abs(big.x - px) > 2.6 && big.x > a.x0 + 1.5 && big.x < a.x1 - 1.5 ? big.x : clamp(px + side * 3.4, a.x0 + 2, a.x1 - 2);
      big.x = bx;
      this.after(0.9, () => { if (this.level === lvl) this.dropChest('big', bx, lvl.terrain.floorUnder(bx, a.top) + 0.5, big); });
    }
    if (a.kind === 'challenge') {
      const p = this.plan.pois.find((q) => q.kind === 'challenge');
      if (p) p.done = true;
      if (big) big.items = [rollGear(this.world.rng, this.luck(a.floor) + 1, 'treasure'), rollGear(this.world.rng, this.luck(a.floor), 'room')];
    } else if (a.kind === 'arena') {
      // the reward burst: an Isaac-style clear drop, plus a guaranteed handful of pearls on the later arenas
      const pv = depthPearls(depthOf(this.plan, a.floor));
      const rewards = rollClearReward(this.world.rng, baseOf(lvl.plan.area), this.luck(a.floor), this.scal.lootBonus).map((rw) => (rw.kind === 'pearl' ? { ...rw, value: rw.value * pv } : rw));
      if (this.world.rng.chance(0.4 + depthOf(this.plan, a.floor) / 500)) rewards.push({ kind: 'pearl', value: pv });
      this.spawnRewards(rewards, cx, cy);
    }
    this.checkX = a.x1 + 2; this.checkY = null;
    this.save();
  }

  /** a loot burst: the pickups pop out in a fan, arc over and drift down (staggered when it's a lot) */
  private spawnRewards(rewards: Reward[], x: number, y: number, stagger = false) {
    const n = rewards.length;
    rewards.forEach((rw, i) => {
      const go = () => {
        const f = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
        const vx = f * (1.6 + n * 0.15) + (Math.random() - 0.5) * 0.6, vy = 3.6 + Math.random() * 1.6 - Math.abs(f) * 0.6;
        if (rw.kind === 'item') this.world.spawnPickup('item', x, y, { id: rw.id, vy, vx });
        else if (rw.kind === 'pearl' || rw.kind === 'heart') this.world.spawnPickup(rw.kind, x, y, { value: rw.value, vy, vx });
        else this.world.spawnPickup(rw.kind, x, y, { vy, vx });
        if (stagger) this.world.sfx('pop_b', x, 0.35, 1 + i * 0.06);
      };
      if (stagger && i > 0) this.after(i * 0.07, go); else go();
    });
    if (rewards.length) {
      this.world.fx.emit('glow', x, y, { n: 2, size: 2.4, life: 0.5, color: '#ffe8a0' });
      this.world.fx.burst('star', x, y, 12, 2.5, { color: '#fff2b0' });
      this.world.sfx('pickup_sparkle1', x, 0.5); this.world.sfx('treasure1', x, 0.3);
    }
  }

  private bossDown() {
    const f = this.fight;
    if (!f || f.bossDone) return;
    f.bossDone = true;
    const a = f.arena, b = f.boss;
    this.tally.bosses++;
    if (b) this.world.emit('bossDefeated', { id: b.bossId, floor: this.floorIdx, byDungeon: true });
    a.cleared = true;
    this.fight = null;
    this.tally.rooms++;
    this.setTravelArena();
    this.world.emit('roomCleared', { type: 'boss', id: a.id });
    this.bossSnap = null;
    if (this.gallery) { this.galleryNext(); return; }
    const rope = this.plan.ropeX !== null;
    this.hint(rope ? 'VICTORY! CLIMB THE ROPE HOME, OR DIVE DEEPER' : 'VICTORY! THE WAY DOWN IS OPEN', 6);
    this.level!.openExit();
    audio.play('creak3', { vol: 0.6 }); audio.play('flood_rush1', { vol: 0.4 });
    this.music(this.level!.a.music);
    audio.play('jin_legend', { vol: 0.6 });
    const p = this.plan.pois.find((q) => q.kind === 'boss')!;
    // a boss with its own loot (v8 whale shark: the hook from its lip on the pedestal, its trophy in the burst)
    const loot = (b as unknown as { loot?: string[] } | null)?.loot?.filter((id) => ITEMS[id]) ?? [];
    if (loot.length) p.items ??= [loot[0]];
    this.bossRewards(a, p, true);
    if (loot.length > 1) this.spawnRewards(loot.slice(1).map((id) => ({ kind: 'item', id }) as Reward), (a.x0 + a.x1) / 2 + 2.5, a.floor + 4.5, true);
    const bigB = this.plan.chests.find((c) => c.arena === a.id && c.kind === 'big' && !c.opened);
    const lvlB = this.level!;
    if (bigB) this.after(1.4, () => { if (this.level === lvlB) this.dropChest('big', bigB.x, lvlB.terrain.floorUnder(bigB.x, a.top) + 0.5, bigB); });
    this.checkX = (a.x0 + a.x1) / 2; this.checkY = null;
    this.save();
  }

  private bossRewards(a: ArenaPlan, p: PoiPlan, fresh: boolean) {
    const lvl = this.level!, cx = (a.x0 + a.x1) / 2;
    p.items ??= [rollGear(this.world.rng, this.luck(a.floor), 'boss')];
    this.addPedestal(p, cx - 5, lvl.terrain.floorAt(cx - 5), p.taken ? null : p.items[0]);
    if (fresh) this.spawnRewards([{ kind: 'heart', value: 2 }, { kind: 'pearl', value: 5 * depthPearls(depthOf(this.plan, a.floor)) }, { kind: 'key' }], cx, a.floor + 4);
  }


  // ================================================================ roaming groups
  private updateGroups(dt: number) {
    const p = this.player;
    for (const g of this.plan.groups) {
      if (g.cleared) continue;
      // a patrol in a lane not taken swims off
      const fk = g.fork !== undefined ? this.plan.forks[g.fork] : null;
      if (fk && fk.chosen >= 0 && fk.chosen !== g.lane) {
        for (const e of this.groups.get(g.id) ?? []) if (e.alive) { e.alive = false; this.world.fx.burst('bubble', e.x, e.y, 10, 1.6); }
        g.cleared = true;
        continue;
      }
      if (!g.spawned) {
        if (Math.abs(p.x - g.x) > 17 || this.fight) continue;
        this.spawnGroup(g);
        continue;
      }
      const ents = this.groups.get(g.id) ?? [];
      if (this.alive(ents, this.plan.top, dt) === 0) { g.cleared = true; this.world.emit('roomCleared', { type: 'roam', id: g.id }); }
    }
  }
  private spawnGroup(g: GroupPlan) {
    g.spawned = true;
    const rng = new Rng(g.seed), lvl = this.level!;
    const gy = shelfAt(this.plan, g.x);
    const kinds = ENEMIES_FOR(this.enemyTable(g.x), this.difficulty(gy));
    const box: Arena = { x0: Math.max(1, g.x - 14), x1: Math.min(this.plan.W - 1, g.x + 14), floor: gy - 9, top: this.plan.top };
    const ents: Entity[] = [];
    // roamers: no arena (K: they patrol round their spawn and leash home); the group's size is a spawn budget
    for (const kind of pickByBudget(rng, kinds, g.n)) {
      const pos = this.spawnPoint(rng, kind, { x0: g.x - 5, x1: g.x + 8, floor: gy, top: Math.min(this.plan.top, gy + 12) }, this.player.x);
      ents.push(this.spawnOne({ kind, x: pos.x, y: pos.y, elite: rng.chance(depthElite(depthOf(this.plan, gy)) * 0.5) }, null));
    }
    void box;
    this.groups.set(g.id, ents);
    void lvl;
  }

  // ================================================================ pickups -> counters / the pack
  private collect(p: Pickup): boolean {
    const w = this.world, pl = this.player;
    switch (p.pk) {
      case 'pearl':
        this.run.coins += p.value; this.tally.pearls += p.value;
        w.sfx(p.value > 1 ? 'coins_pile1' : 'coin_a', p.x, 0.5, 1.1 + Math.random() * 0.2);
        this.text.pop(`+${p.value}`, p.x, p.y + 0.5, 'gold', { size: 0.3, life: 0.9 });
        return true;
      case 'heart':
        if (pl.hp >= pl.maxHp) return false;
        pl.heal(healMasks(p.value), w);
        return true;
      case 'key': this.keys++; w.sfx('hook_clink1', p.x, 0.6, 1.3); w.sfx('k_confirm2', p.x, 0.3); return true;
      case 'bomb': this.bombs++; w.sfx('inflate1', p.x, 0.4, 1.4); return true;
      default: {
        const res = packAdd(this.run, p.id!, p.level, p.n);
        if (!res) { this.packFull(p.id!, p.x, p.y); return false; }
        if (res.left > 0) { p.n = res.left; this.packFull(p.id!, p.x, p.y); }
        this.hud.l.pickup(p.id!);
        w.sfx('pickup_sparkle1', p.x, 0.5); w.sfx('jin_catch', p.x, 0.3);
        w.emit('itemPicked', { id: p.id });
        this.installStats(); this.applyStats();
        return res.left <= 0;
      }
    }
  }
  private packFull(id: string, x: number, y: number) {
    this.hud.l.flash('pack');
    if (this.fullPopT > 0) return;
    this.fullPopT = 1.6;
    this.text.pop('PACK FULL', x, y + 0.7, 'danger', { size: 0.3, life: 1.2 });
    this.world.sfx('k_err1', x, 0.4);
    // the way out: the pack board takes the refused item along so you can swap something out (or mail it home)
    this.hint('PACK FULL: MAKE ROOM', 3.5, 'TAB');
    this.world.emit('packFull', { id });
  }

  // ================================================================ interactions
  private interact(): Prompt | null {
    const p = this.player, inp = this.game.input, w = this.world, lvl = this.level!;
    if (!p.alive || this.phase !== 'play') return null;
    const E = inp.hit('interact');
    // pedestals: swim into the floating item
    for (const [pid, ped] of this.pedestals) {
      if (!ped.id || Math.abs(p.x - ped.x) > 1.1 || Math.abs(p.y - ped.itemY) > 1.3) continue;
      if (!packFits(this.run, ped.id)) { this.packFull(ped.id, ped.x, ped.itemY); return { key: 'TAB', label: 'PACK FULL: MAKE ROOM', at: this.anchor(ped.x, ped.itemY + 0.6), bad: true }; }
      const id = ped.id;
      packAdd(this.run, id);
      ped.setItem(null);
      const poi = this.plan.pois[pid]; poi.taken = true; poi.done = true;
      this.hud.l.pickup(id);
      w.fx.burst('star', ped.x, ped.itemY, 18, 2.6, { color: '#fff2b0' });
      audio.play('treasure1', { vol: 0.6 }); audio.play('jin_rare1', { vol: 0.4 });
      w.emit('itemPicked', { id, pedestal: true });
      this.installStats(); this.applyStats();
      this.save();
    }
    // the shop
    if (this.shop) {
      let best: ShopStand | null = null;
      for (const st of this.shop.stands) if (!st.slot.sold && Math.abs(p.x - st.x) < 1.2 && p.y < st.y + 2.8 && p.y > st.y - 1) best = st;
      if (best) {
        const price = best.slot.price, can = this.run.coins >= price;
        const label = `${this.shop.label(best).toUpperCase()} · ${price} PEARLS`;
        if (E) this.buy(best);
        // the HUD shows a shop card for a stand: the goods, what they do, the price and BUY
        const goods = best.slot.kind === 'item' ? best.slot.id! : best.slot.kind;
        return { key: 'E', label: can ? `BUY ${label}` : label, at: this.anchor(best.x, best.y - 0.2), bad: !can, shop: { id: goods, name: this.shop.label(best), price } };
      }
      if (this.shopPoi && Math.abs(p.x - this.shopPoi.x) < 12 && !this.shopPoi.known) { /* noop */ }
    }
    // the post office: the manatee waits by her pillar box
    const mt = lvl.manatee;
    if (mt && Math.hypot(p.x - mt.x, p.y - mt.y) < 3.8) {
      if (E) this.openMail();
      return { key: 'E', label: 'MAIL ITEMS HOME', at: this.anchor(mt.x, mt.y + 1.4) };
    }
    // past the boss: the rope up to the surface (a victory that keeps the pack) or the pit down
    const plan = this.plan;
    if (lvl.exitOpen && plan.ropeX !== null && Math.abs(p.x - plan.ropeX) < 1.6) {
      if (E) this.surface();
      return { key: 'E', label: 'CLIMB THE ROPE: SURFACE WITH YOUR PACK', at: this.anchor(plan.ropeX, p.y + 1.2) };
    }
    const end = plan.forks.find((f) => f.kind === 'end');
    for (const [k, ex] of plan.exits.entries()) {
      const ecx = (ex.x0 + ex.x1) / 2;
      if (!lvl.exitOpen || Math.abs(p.x - ecx) > (plan.exits.length > 1 ? 4 : 4.5) || p.y > ex.top + 4 || p.y < ex.bottom) continue;
      // (a crossroads pit: its nameplate's HUD tag says where it leads; see signTag)
      if (end?.lanes.some((l) => l.exit === k && l.area)) continue;
      const last = this.floorIdx >= this.planned - 1;
      return { key: '', label: last && plan.ropeX !== null ? 'DIVE DEEPER: INTO THE ENDLESS DEEP' : 'SWIM DOWN THE SHAFT', at: this.anchor(ecx, ex.top + 2.4) };
    }
    // a refused pickup nearby
    for (const e of w.entities) if (e instanceof Pickup && e.refused > 0 && Math.hypot(e.x - p.x, e.y - p.y) < 2) {
      if (e.pk === 'item') return { key: 'TAB', label: 'PACK FULL: MAKE ROOM', at: this.anchor(e.x, e.y + 0.6), bad: true };
      if (e.pk === 'heart') return { key: '', label: 'HEALTH FULL', at: this.anchor(e.x, e.y + 0.6) };
    }
    return null;
  }

  private shopGreeted = false;
  private updateShopTalk() {
    const sp = this.shopPoi;
    if (!sp || this.shopGreeted || Math.abs(this.player.x - sp.x) > 9) return;
    this.shopGreeted = true;
    this.dlg.bark('crab', this.world.rng.pick(["Pearls on the counter, kid. Let's see 'em.", 'Mind the merchandise. Breaks? Buys.', "Back again? Swim slow, I'm old."]), 3.2);
  }

  private buy(st: ShopStand) {
    const s = st.slot, w = this.world;
    if (this.run.coins < s.price) { this.dlg.bark('crab', "Pearls first, kid. I don't do tabs.", 2.4); w.sfx('k_err1', st.x, 0.4); return; }
    if (s.kind === 'item' && !packFits(this.run, s.id!)) { this.dlg.bark('crab', "Your bag's stuffed. Make room, then we talk.", 2.6); this.packFull(s.id!, st.x, st.y + 1.5); return; }
    this.run.coins -= s.price;
    if (s.kind === 'item') { packAdd(this.run, s.id!); this.installStats(); this.applyStats(); this.hud.l.pickup(s.id!); w.emit('itemPicked', { id: s.id, bought: true }); }
    else if (s.kind === 'heart') this.player.heal(1, w);
    else if (s.kind === 'key') this.keys++;
    else this.bombs++;
    this.shop!.sell(st);
    if (this.shopPoi && this.shopPoi.shop?.every((q) => q.sold)) this.shopPoi.done = true;
    audio.play('buy1', { vol: 0.6 }); audio.play('coins_many1', { vol: 0.4 });
    this.dlg.bark('crab', w.rng.pick(['Pleasure doing business.', 'Good eye. Better than mine.', "Don't spend it all in one reef.", 'No refunds. Ever.']), 2.4);
    w.emit('buy', { kind: s.kind, id: s.id, price: s.price });
    this.save();
  }

  // ---- the codex (agent L's field journal): a creature's first time on screen, and its kills
  private codexT = 0;
  private codexMet = new WeakSet<Entity>();
  private updateCodex(dt: number) {
    if ((this.codexT -= dt) > 0) return;
    this.codexT = 0.4;
    const cam = this.camera, dist = Math.max(4, cam.position.z);
    const hh = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * dist, hw = hh * cam.aspect;
    for (const e of this.world.entities) {
      // (v8: critters carry their own codex page)
      const page = (e as { codexPage?: string }).codexPage;
      if (!e.alive || (!page && (e.team !== 'enemy' || isHelper(e))) || this.codexMet.has(e)) continue;
      if (Math.abs(e.x - cam.position.x) > hw * 0.9 || Math.abs(e.y - cam.position.y) > hh * 0.9) continue;
      this.codexMet.add(e);
      const id = page ?? codexIdOf(e.kind);
      if (!id) continue;
      const known = codexKnown(id);
      codexSeen(id, depthOf(this.plan, e.y));
      if (!known && codexEntries().some((q) => q.id === id)) {
        // a journal note in the HUD's right-hand lane (never over the instruments), with the creature turning on it
        const entry = codexEntries().find((q) => q.id === id)!;
        let model: THREE.Object3D | null = null;
        try { model = entry.model ? entry.model() : entry.kind === 'fish' ? buildFish(entry.id, 3).group : null; } catch { model = null; }
        this.hud.l.codex(entry.name, model);
        audio.play('page1', { vol: 0.35, dry: true });
      }
    }
  }

  // ---- post office
  private mailUsed = 0;
  /** parcels per post office: a picked stack or item is one parcel, whatever its size (v4's big items fit too) */
  static MAIL_CAPACITY = 6;
  private openMail() {
    const items = this.run.items.filter((i) => ITEMS[i.id]);
    this.mail = { items, picked: new Set(), capacity: DungeonScreen.MAIL_CAPACITY - this.mailUsed, used: 0, goals: homeGoals({}) };
    audio.play('page1', { vol: 0.5, dry: true });
    // (no bark here: her speech bubble would sit over the bag's title)
  }
  private mailAction(a: string) {
    const m = this.mail;
    if (!m) return;
    if (a === 'mail:close') { this.mail = null; audio.play('k_close1', { vol: 0.4, dry: true }); return; }
    if (a === 'mail:send') { this.sendMail(); return; }
    if (a === 'mail:mats') {
      // every material stack (the house's needs first), up to what her bag takes
      const mats = m.items.filter((i) => ITEMS[i.id]?.kind === 'material' && !m.picked.has(i.uid));
      // what any unbuilt piece of the house still needs goes in first
      const all = homeGoals(packTotals(m.items).materials, 99);
      const goalIds = new Set(all.flatMap((g) => g.lines.filter((l) => l.have < l.need).map((l) => l.id)));
      mats.sort((a2, b2) => Number(goalIds.has(b2.id)) - Number(goalIds.has(a2.id)));
      for (const i of mats) if (m.picked.size < m.capacity) m.picked.add(i.uid);
    } else {
      const uid = Number(a.slice(5));
      if (m.picked.has(uid)) m.picked.delete(uid);
      else if (m.picked.size >= m.capacity) { audio.play('k_err1', { vol: 0.4, dry: true }); this.dlg.bark('manatee', `My bag only takes ${m.capacity} more, dear.`, 2); }
      else m.picked.add(uid);
    }
    m.used = m.picked.size;
    m.goals = homeGoals(packTotals(m.items.filter((i) => m.picked.has(i.uid))).materials);
  }
  private sendMail() {
    const m = this.mail, mt = this.level?.manatee;
    if (!m || !mt || !m.picked.size || m.used > m.capacity) return;
    const sent = this.run.items.filter((i) => m.picked.has(i.uid));
    this.run.items = this.run.items.filter((i) => !m.picked.has(i.uid));
    const { materials, gear } = packTotals(sent);
    // v7: Marge delivers to the home's MAILBOX (received or disposed for pearls there), not straight to the stash
    postMail(materials, gear, 'mail');
    META.extractions++; saveMeta();
    this.mailUsed += m.used;
    const goals = m.goals;
    const ids = expandIds(sent);
    this.mailed.push(...ids);
    this.tally.extracted += ids.length;
    // her delivery roll and a burst of hearts, as at the buoy
    mt.celebrate();
    this.world.fx.burst('heart', mt.x + 0.8, mt.y + 0.6, 6 + Math.min(10, ids.length), 1.5, { vy: 1.2, life: 1.6 });
    this.world.sfx('cute1', mt.x, 0.8); this.world.sfx('jin_catch1', mt.x, 0.6);
    this.world.emit('extract', { items: ids, counts: materials, x: mt.x, y: mt.y });
    const post = this.plan.pois.find((q) => q.kind === 'post');
    if (post && this.mailUsed >= DungeonScreen.MAIL_CAPACITY) post.done = true;
    audio.play('bag_zip1', { vol: 0.5 });
    // what it unlocks at home: a piece of the house that's now buildable, else the goal's progress
    const ready = goals.find((g) => g.ready && !g.readyBefore);
    const goal = goals.find((g) => !g.readyBefore && g.lines.some((l) => l.after > l.have));
    const n = ids.length;
    if (ready) {
      this.hud.l.title('SENT HOME', `${ready.name.toUpperCase()} READY TO BUILD ✓`);
      this.dlg.bark('manatee', `That's enough for the ${ready.name.toLowerCase()}! ${ready.unlock}`, 3.4);
      audio.play('jin_good', { vol: 0.5, dry: true });
    } else {
      const g = goal && goal.lines.find((l) => l.after > l.have);
      this.hud.l.title('SENT HOME', g ? `${goal!.name.toUpperCase()}: ${g.name.toUpperCase()} ${Math.min(g.after, g.need)}/${g.need}` : `${n} THING${n > 1 ? 'S' : ''} SAFE AT HOME`);
      this.dlg.bark('manatee', 'Off they go! Safe and sound at home, dear.', 2.6);
    }
    this.installStats(); this.applyStats();
    this.mail = null;
    this.save();
  }

  // ---- bombs
  private dropBomb() {
    if (this.bombs <= 0) { this.world.sfx('k_err1', this.player.x, 0.3); return; }
    this.bombs--;
    const p = this.player;
    this.world.add(new PufferBomb(p.x, p.y - 0.1, p.vx * 0.3, p.vy * 0.3 - 0.5));
    this.world.sfx('inflate1', p.x, 0.5); this.world.sfx('k_tick1', p.x, 0.4);
  }

  // ---- the backpack (Tab): nearby refused items come along to the board; whatever is left there drops out
  private openBag() {
    if (!this.game.get('backpack')) return;
    const p = this.player, w = this.world;
    for (const e of [...w.entities]) {
      if (!(e instanceof Pickup) || e.pk !== 'item' || !e.alive || Math.hypot(e.x - p.x, e.y - p.y) > 3.2) continue;
      if (e.refused <= 0 && packFits(this.run, e.id!)) continue;
      const it = this.run.addItem(e.id!); it.level = e.level; it.n = e.n;
      e.alive = false; e.obj.removeFromParent();
    }
    this.game.openModal('backpack', {
      run: this.run,
      onClose: () => {
        this.game.closeModal();
        let k = 0;
        for (const it of packLoose(this.run)) {
          this.world.spawnPickup('item', p.x + p.facing * (0.9 + k * 0.4), p.y + 0.3, { id: it.id, level: it.level, n: it.n ?? 1, dropped: true, hold: 1, vx: p.facing * 2, vy: 1 });
          k++;
        }
        this.run.items = this.run.items.filter((i) => i.gx >= 0);
        this.installStats(); this.applyStats(); this.save();
      },
    });
  }

  // ================================================================ the way down
  /**
   * the boss is down and the blobfish swims into open pit k: the physical descent to the next floor. At a crossroads
   * that's the choice: the pit's branch decides the next floor's biome and route (its sign stamps, the camera leans in)
   */
  private beginDescent(k = 0) {
    if (this.phase !== 'play' || this.desc) return;
    this.phase = 'descend';
    this.world.god = true;
    this.mail = null;
    this.exitK = k;
    const n = this.floorIdx, plan = this.plan;
    this.world.emit('floorCleared', { n, area: this.floors[n], depth: Math.round(this.depthNow()) });
    this.tally.floors++;
    const end = plan.forks.find((f) => f.kind === 'end');
    const li = end ? end.lanes.findIndex((l) => l.exit === k) : -1;
    const lane = end && li >= 0 ? end.lanes[li] : null;
    if (end && lane?.area) {
      end.chosen = li;
      this.floors.length = n + 1; this.routes.length = n + 1;
      this.floors.push(lane.area); this.routes.push(lane.route ?? 'main');
      // v8f: up the beach from the sea is a detour of its three floors (the rope hangs past the Beachcomber)
      if (isBeach(lane.area) && !isBeach(this.floors[n])) this.planned = Math.max(this.planned, n + 1 + BEACH_KEYS.length);
      this.commitBeat(end, li);
      this.world.emit('routeChosen', { n, area: lane.area, route: lane.route ?? 'main' });
    } else if (this.floors[n + 1] === undefined) {
      // no crossroads on this floor (an older save's plan): on down the progression, then the endless deep
      const last = this.floors[n];
      const i = AREA_ORDER.indexOf(baseOf(last));
      const next = !isHadal(last) && i >= 0 && i < AREA_ORDER.length - 1 ? AREA_ORDER[i + 1] : hadalFor(this.floors.filter(isHadal).length, this.seed);
      this.floors.push(next); this.routes.length = n + 1; this.routes.push('main');
    }
    if (n === this.planned - 1) this.world.emit('endlessDeep', { depth: Math.round(this.depthNow()) });
    this.descDrop = 22 + routeOf(this.routes[n + 1]).drop;
    const from = this.depthNow();
    this.desc = { stage: 'sink', t: 0, from, to: from };
    audio.play('flood_rush1', { vol: 0.7 }); audio.play('uw_rumble1', { vol: 0.5 });
  }

  private updateDescent(dt: number) {
    const d = this.desc!, p = this.player, plan = this.plan;
    d.t += dt;
    if (d.stage === 'sink') {
      // the down-current: pulled into the middle of the shaft and down, bubbles streaming up past
      const ex = plan.exits[this.exitK] ?? plan.exit, cx = (ex.x0 + ex.x1) / 2;
      p.applyForce((cx - p.x) * 18 - p.vx * 4, -26 - p.vy * 2);
      if (Math.random() < dt * 40) this.world.fx.emit('bubble', p.x + (Math.random() - 0.5) * 3, p.y - 2 - Math.random() * 3, { n: 1, vy: 3.5, life: 1.4, size: 0.06 });
      if (p.y < ex.bottom + 4 || d.t > 4) {
        d.stage = 'dark'; d.t = 0;
        d.from = this.depthNow();
        d.to = d.from + this.descDrop;                        // the rest of the way down is in the dark (deeper routes: longer)
        this.vdepth = d.from;
        this.game.post.fadeTo?.(1, 0.7, '#000000');
      }
    } else if (d.stage === 'dark') {
      this.vdepth = d.from + (d.to - d.from) * Math.min(1, d.t / 1.6);
      if (d.t > 0.8 && !this.levelSwapped) {
        this.levelSwapped = true;
        this.mailUsed = 0; this.shopGreeted = false;
        // the next floor's entry shaft (world y = ENTRY_TOP - 1) sits at the depth we reach in the dark
        const entryY = ENTRY_TOP - 1;
        this.startFloor(this.floorIdx + 1, null, d.to + entryY, this.plan.far0 + this.plan.W);
        this.vdepth = d.from + (d.to - d.from) * Math.min(1, d.t / 1.6);
      }
      if (d.t > 1.6) {
        d.stage = 'arrive'; d.t = 0;
        this.vdepth = null;
        this.levelSwapped = false;
        this.game.post.fadeTo?.(0, 1.0);
        this.world.god = this.god;
        this.phase = 'play';
        this.save();
      }
    } else if (d.stage === 'arrive') {
      if (d.t > 1.2) this.desc = null;
    } else if (d.stage === 'surface') {
      // up the rope: hand over fin, then the light
      p.applyForce((this.plan.ropeX! - p.x) * 16 - p.vx * 4, 30 - p.vy * 2);
      if (Math.random() < dt * 20) this.world.fx.emit('bubble', p.x, p.y - 0.4, { n: 1, vy: 2, life: 1.2, size: 0.05 });
      if (d.t > 0.6 && !this.levelSwapped) { this.levelSwapped = true; this.game.post.fadeTo?.(1, 1.4, '#d8f0ff'); }
      if (d.t > 2.2) { this.desc = null; this.levelSwapped = false; this.victory(); }
    }
  }
  private levelSwapped = false;

  // ================================================================ crossroads
  /** swimming into a lane of an undecided mid-floor fork commits to it */
  private checkForks() {
    const p = this.player;
    for (const f of this.plan.forks) {
      if (f.chosen >= 0 || f.kind === 'end') continue;
      const i = f.lanes.findIndex((l) => p.x > l.x0 && p.x < l.x1 && p.y > l.y0 && p.y < l.y1);
      if (i < 0) continue;
      f.chosen = i;
      this.commitBeat(f, i);
      const l = f.lanes[i], other = f.lanes.find((_, j) => j !== i);
      this.hud.l.title(l.name, other ? `${other.name} IS SEALED BEHIND YOU` : l.note, l.danger >= 2 ? '#ffb09a' : '#bfefff', 2.6);
      this.world.emit('forkChosen', { fork: f.id, kind: f.kind, lane: l.side, x: p.x });
      this.save();
      return;
    }
  }

  /** the moment of choosing: the board stamps, bars rise across the other ways, the camera leans in, the current pulls */
  private commitBeat(f: ForkPlan, i: number) {
    const l = f.lanes[i], p = this.player;
    this.level?.choose(f.id, i);
    const dir = l.side === 'upper' ? { x: 1, y: 0.25 } : l.side === 'lower' ? { x: 0.55, y: -0.8 } : { x: 0, y: -1 };
    this.beat = { t: 0, x: p.x + dir.x * 3, y: p.y + dir.y * 3, fx: dir.x, fy: dir.y, pull: l.side === 'pit' ? 0 : 1 };
    this.game.timeScale = 0.55;
    this.after(0.3, () => { this.game.timeScale = 1; });
    this.game.addShake(0.2);
    audio.play('k_bong', { vol: 0.45 }); audio.play('thud_heavy1', { vol: 0.35 }); audio.play('flood_rush1', { vol: 0.3 });
    this.world.fx.burst('bubble', p.x, p.y, 14, 2.2);
    if (l.side === 'pit') this.hud.l.title(l.name, l.note, '#bfefff', 2.4);
  }
  private updateBeat(dt: number) {
    const b = this.beat;
    if (!b) return;
    b.t += dt;
    // the current takes you a little way into the lane you chose
    if (b.pull && b.t < 0.9 && this.phase === 'play') this.player.applyForce(b.fx * 16 * (1 - b.t / 0.9), b.fy * 16 * (1 - b.t / 0.9));
    if (b.t > 1.3) this.beat = null;
  }

  // ---- the route words for a lane's board, in a crisp HUD tag when you swim up to it (the boards stay big + simple)
  private signTag: { key: string; t: number; a: number; name: string; note: string; danger: number; bx: number; by: number; bh: number; bw: number } | null = null;
  private updateSignTag(dt: number, prompt: Prompt | null) {
    const p = this.player, lvl = this.level;
    let best: { f: ForkPlan; i: number; b: { x: number; y: number; w: number; h: number }; d: number } | null = null;
    if (lvl && p.alive && this.phase === 'play' && !this.fight && !this.mail && !this.paused) {
      for (const b of lvl.laneBoards) {
        const f = this.plan.forks[b.fork];
        if (!f || f.chosen >= 0) continue;
        const dx = Math.max(0, Math.abs(p.x - b.x) - b.w / 2), dy = Math.max(0, Math.abs(p.y - b.y) - b.h / 2);
        if (dx > 2.6 || dy > 3.2) continue;
        const d = Math.hypot(dx, dy * 1.3);
        if (!best || d < best.d) best = { f, i: b.lane, b, d };
      }
    }
    // (a world prompt wins: one tag at a time)
    if (best && !(prompt && prompt.label && !prompt.at)) {
      const l = best.f.lanes[best.i], key = `${best.f.id}:${best.i}`;
      const note = `${l.note}${l.giant && !/GIANT/.test(l.note) ? ' - GIANTS' : ''}`;
      if (!this.signTag || this.signTag.key !== key) this.signTag = { key, t: 0, a: this.signTag?.a ?? 0, name: l.name, note, danger: l.danger, bx: best.b.x, by: best.b.y, bh: best.b.h, bw: best.b.w };
      this.signTag.t += dt; this.signTag.a = Math.min(1, this.signTag.a + dt * 5);
    } else if (this.signTag) {
      this.signTag.a -= dt * 4;
      if (this.signTag.a <= 0) this.signTag = null;
    }
  }
  /** the tag: a driftwood plate with the place (big) and its route words, over the board it reads, never under the HUD */
  private drawSignTag(ui: PixelUI) {
    const s = this.signTag;
    if (!s || s.a <= 0.01) return;
    const at = this.anchor(s.bx, s.by + s.bh / 2 + 0.2), under = this.anchor(s.bx, s.by - s.bh / 2 - 0.2);
    const tw = Math.max(ui.measure(s.name, 'title'), ui.measure(s.note, 'body'));
    const w = Math.round(tw + 22), h = Math.round(ui.lh('title') + ui.lh('body') + 12);
    const pop = 1 - (1 - Math.min(1, s.t * 6)) ** 3, a = s.a;
    // v8g: the tag never covers the board it reads, the HUD (the cluster top left, the hanging sign top right) or
    // the blobfish: over the board, else beside it on the side away from the blobfish, else under it
    const p = this.player, pa = this.anchor(p.x - 1.0, p.y + 1.1), pb = this.anchor(p.x + 1.0, p.y - 1.0);
    const fish = { x0: Math.min(pa.x, pb.x), x1: Math.max(pa.x, pb.x), y0: Math.min(pa.y, pb.y), y1: Math.max(pa.y, pb.y) };
    const bad = (xx: number, yy: number) => (xx < ui.w * 0.36 && yy < ui.h * 0.31) || (xx + w > ui.w * 0.7 && yy < ui.h * 0.22) 
      || (xx < fish.x1 + 4 && xx + w > fish.x0 - 4 && yy < fish.y1 + 4 && yy + h > fish.y0 - 4)
      || (this.game.input.touchMode && xx + w > ui.w - 270 && yy + h > ui.h - 175)
      || (at.on && xx < bR + 2 && xx + w > bL - 2 && yy < under.y + 2 && yy + h > at.y - 2);
    const bx = at.on ? at.x : ui.w / 2, by = at.on ? at.y : ui.h * 0.45;
    const side = fish.x0 + fish.x1 < 2 * bx ? 1 : -1, mid = (at.y + under.y) / 2 - h / 2;
    const bL = this.anchor(s.bx - s.bw / 2, s.by).x, bR = this.anchor(s.bx + s.bw / 2, s.by).x;
    const bl = bL - 8 - w, br = bR + 8;
    const cands: [number, number, number][] = [
      [bx - w / 2, by - h - 8, 0], [bx - w / 2, under.y + 10, 1],
      [side > 0 ? br : bl, mid, 0], [side > 0 ? bl : br, mid, 0],
    ];
    // (each spot is judged where it would really sit: pushed back on screen)
    const cx = (v: number) => Math.max(6, Math.min(ui.w - w - 6, Math.round(v))), cy = (v: number) => Math.max(6, Math.min(ui.h - h - 46, Math.round(v)));
    const pick = cands.find(([px, py]) => !bad(cx(px), cy(py))) ?? cands[0];
    const flip = pick[2] === 1;
    const x = cx(pick[0]);
    const y = cy(pick[1]) + Math.round((1 - pop) * (flip ? -6 : 6));
    const rim = s.danger >= 2 ? PAL.coral : PAL.brass;
    // v8g: floating words, no box: a soft dark drop under bold outlined text
    void rim;
    const nx = x + Math.round((w - ui.measure(s.name, 'title')) / 2), tx = x + Math.round((w - ui.measure(s.note, 'body')) / 2), bob = Math.round(Math.sin(s.t * 2.4) * 1);
    ui.text(s.name, nx + 1, y + 8 + bob, { font: 'title', color: '#000000', alpha: a * 0.35 });
    ui.text(s.note, tx + 1, y + 8 + ui.lh('title'), { font: 'body', color: '#000000', alpha: a * 0.35 });
    ui.text(s.name, nx, y + 6 + bob, { font: 'title', color: PAL.cream, alpha: a });
    ui.text(s.note, tx, y + 6 + ui.lh('title'), { font: 'body', color: s.danger >= 2 ? PAL.coral2 : PAL.kelp2, alpha: a });
    // a little pointer to the board (down from over it, up from under it, sideways from beside it)
    if (x > bx || x + w < bx) {
      const right = x > bx, py = Math.round(y + h / 2);
      for (let i = 0; i < 4; i++) ui.fill(right ? x - i : x + w - 1 + i, py - 3 + i, 1, 7 - i * 2, PAL.ink2, a);
    } else {
      const px = Math.round(Math.max(x + 8, Math.min(x + w - 9, at.x)));
      for (let i = 0; i < 4; i++) ui.fill(px - 3 + i, flip ? y - i : y + h - 1 + i, 7 - i * 2, 1, PAL.ink2, a);
    }
  }

  /** an undecided fork whose choice the player is at: the camera frames its lanes */
  private forkView(): ForkPlan['view'] | null {
    const p = this.player;
    for (const f of this.plan.forks) {
      if (f.chosen >= 0 || (f.kind === 'end' && !this.level?.exitOpen && p.x < f.x - 2)) continue;
      // (it starts framing a little before the frame's own left edge: you see the choice coming)
      const v = f.view;
      if (p.x > v.x0 - 8 && p.x < v.x1 + 2 && p.y > v.y0 - 4 && p.y < v.y1 + 6) return v;
    }
    return null;
  }

  /**
   * no map, so the water tells you: a dead end (the far end past the pits), a lane sealed behind you, the grates
   * still shut before the boss, a way that only goes home
   */
  private wayPrompt(): Prompt | null {
    const p = this.player, plan = this.plan, lvl = this.level!;
    if (!p.alive || this.phase !== 'play' || this.fight) return null;
    const toward = (dir: number) => p.vx * dir > 0.4 || (Math.abs(p.vx) < 0.4 && p.facing === dir);
    for (const d of plan.dead) if (p.x > d.x0 && p.x < d.x1 && p.y > d.y0 && p.y < d.y1 && toward(d.dir)) return { key: '', label: d.say, at: this.anchor(Math.min(d.x1 - 3.2, p.x + d.dir * 2), p.y + 1.4), bad: true };
    for (const f of plan.forks) {
      if (f.chosen < 0) continue;
      for (const [i, l] of f.lanes.entries()) {
        if (i === f.chosen) continue;
        for (const sl of l.seals) {
          const dir = Math.sign(sl.x - p.x) || 1;
          if (Math.abs(p.x - sl.x) < 2.6 && p.y > sl.floor - 1 && p.y < Math.min(sl.bodyTop, sl.top + 2) && toward(dir)) return { key: '', label: `SEALED: YOU TOOK ${f.lanes[f.chosen].name}`, at: this.anchor(sl.x, Math.min(p.y + 1.6, sl.top - 0.5)), bad: true };
        }
      }
    }
    if (!lvl.exitOpen) for (const ex of plan.exits) if (Math.abs(p.x - (ex.x0 + ex.x1) / 2) < 3.4 && p.y < ex.top + 3) return { key: '', label: 'GRATE SHUT: BEAT THE BOSS FIRST', at: this.anchor((ex.x0 + ex.x1) / 2, ex.top + 1.6), bad: true };
    if (this.floorIdx === 0 && p.x < 4.5 && toward(-1)) return { key: '', label: 'HOME IS BEHIND YOU: THE DEEP IS THAT WAY', at: this.anchor(6, p.y + 1.4) };
    return null;
  }

  /** climb the rope: surface with the pack (a victory) */
  private surface() {
    if (this.phase !== 'play' || this.desc) return;
    this.phase = 'descend';
    this.world.god = true;
    this.desc = { stage: 'surface', t: 0, from: this.depthNow(), to: 0 };
    audio.play('rope_creak1', { vol: 0.7 }); audio.play('jin_legend', { vol: 0.5 });
    this.title3d('SURFACING', `FROM -${Math.round(this.depthNow())} M`, T3D.gold, 2.5, { x: this.player.x, y: this.player.y + 2 });
  }


  // ================================================================ endings
  private die() {
    if (this.phase === 'dead' || this.ended) return;
    this.phase = 'dead';
    this.deadT = 0;
    this.paused = false; this.mail = null;
    audio.music(null, 1.2);
    const b = board(this.world), by = b.lastHurt.by;
    const boss = this.fight?.boss;
    if (by && b.time - b.lastHurt.t < 6) this.killer = { name: by.callsign, title: by.nemesisId ? META.nemeses.find((n) => n.id === by.nemesisId)?.title : undefined, nemesis: !!by.nemesisId };
    else if (boss) this.killer = { name: boss.bar?.().name ?? 'The boss', title: boss.bar?.().title };
    else this.killer = { name: 'The deep', title: AREA_NAME(this.floors[this.floorIdx]) };
    // v8h R10: everything slows and drains; LOST AT SEA rises out of a dark band (src/ui/deathMoment.ts)
    this.death = { dm: new DeathMoment(this.killer ? `taken by ${this.killer.name}` : undefined), t0: performance.now() };
    this.game.timeScale = 0.3;
  }

  private result(won: boolean, items: string[]): DungeonResult {
    const area = this.floors[this.floorIdx] ?? 'reef';
    return {
      outcome: won ? 'victory' : 'dead', areaName: AREA_NAME(area), areaIdx: this.floorIdx, wave: this.tally.rooms, mastery: this.cfg.mastery,
      items, killer: won ? null : this.killer, tally: { ...this.tally },
      won, floor: this.floorIdx + 1, floors: Math.max(this.planned, this.floorIdx + 1), kills: this.tally.kills,
      maxDepth: Math.round(this.maxDepth), record: Math.round(this.maxDepth) > this.recordBefore,
      packLost: won ? [] : items, mailed: [...this.mailed], broughtHome: won ? items : [],
      far: Math.round(this.farNow()), home: [], summaryShown: false,
    };
  }

  private endLost() {
    if (this.ended) return;
    this.ended = true;
    const lost = expandIds(this.run.items.filter((i) => ITEMS[i.id]));
    this.run.items = [];
    if (!this.dev) { META.deaths++; saveMeta(); }
    clearDungeonSave();
    this.finish(this.result(false, lost));
  }

  private victory() {
    if (this.ended) return;
    this.ended = true;
    const items = this.run.items.filter((i) => ITEMS[i.id]);
    const home = expandIds(items);
    const r = this.result(true, home);
    const { materials: carried } = packTotals(items);
    r.home = homeGoals(carried);
    if (!this.dev) {
      const { materials, gear } = packTotals(items);
      // v7: what you carry home waits in the mailbox too
      postMail(materials, gear, 'home');
      META.wins++;
      const before = META.masteryUnlocked;
      META.masteryUnlocked = Math.max(META.masteryUnlocked, Math.min(MAX_MASTERY, this.cfg.mastery + 1));
      saveMeta();
      if (META.masteryUnlocked > before) r.unlocked = META.masteryUnlocked;
    }
    clearDungeonSave();
    this.finish(r);
  }

  private finish(r: DungeonResult) {
    this.phase = 'done';
    this.game.timeScale = 1;
    (window as unknown as { lastDungeonResult: DungeonResult }).lastDungeonResult = r;
    if (this.onEnd) { this.onEnd(r); return; }
    // the run summary (agent L's card) first; CONTINUE goes home
    r.summaryShown = true;
    this.summary = { card: new RunSummaryCard(this.summaryOf(r)), r };
    this.game.post.fadeTo?.(r.won ? 0.55 : 0.25, 1.2, r.won ? '#d8f0ff' : '#000000');
  }
  private summary: { card: RunSummaryCard; r: DungeonResult; go?: boolean } | null = null;
  private summaryOf(r: DungeonResult): RunSummary {
    const t = this.tally;
    return {
      result: r.won ? 'surfaced' : 'lost', depth: r.maxDepth, distance: r.far, time: t.time, floors: r.floor,
      kills: { fish: t.fish ?? 0, giants: t.giants ?? 0 }, loot: [...r.mailed, ...r.broughtHome], pearls: t.pearls, record: r.record,
      cause: r.won ? undefined : r.killer ? `Taken by ${r.killer.name}` : undefined,
    };
  }
  /** the summary card over the frozen sea (the only thing running once the run has ended) */
  private updateSummary(dt: number) {
    const sm = this.summary!;
    this.water?.update(this.game.renderer, dt, this.camLook.x);
    this.fx?.update(dt);
    this.game.cursor = 'none';
    this.hud.draw(dt, { ...this.hudState(null), menu: true }, this.game.input, (ui) => { if (sm.card.draw(ui, dt, { stage: this.hud.l.stage, planes: this.hud.l.planes }) === 'continue') sm.go = true; });
    if (sm.go) { this.summary = null; this.leave(sm.r); }
  }
  private leave(r: DungeonResult) {
    const flow = (window as unknown as { flow?: { runEnded?: (r: DungeonResult) => void } }).flow;
    if (flow?.runEnded) { flow.runEnded(r); return; }
    if (this.game.get('hideout')) { this.game.go('hideout', {}); if (this.game.get('result')) this.game.openModal('result', r); }
  }

  private quit() {
    if (this.gallery) { this.paused = false; this.ended = true; this.game.go('title', { quick: true }); return; }
    // RESUME puts you back where you left (not at the last checkpoint) when you quit out of a fight
    const p = this.player;
    if (!this.fight && this.phase === 'play' && p.alive && !this.plan.exits.some((ex) => p.x > ex.x0 - 2 && p.x < ex.x1 + 2)) { this.checkX = clamp(p.x, 2, this.plan.W - 2); this.checkY = p.y; }
    this.save();
    this.paused = false;
    this.ended = true;
    if (this.onQuit) { this.onQuit(); return; }
    const flow = (window as unknown as { flow?: { dungeonQuit?: () => void } }).flow;
    if (flow?.dungeonQuit) { flow.dungeonQuit(); return; }
    if (this.game.get('hideout')) this.game.go('hideout', { arrive: true });
  }

  /** the run so far (RESUME): written at floor starts, arena clears, purchases, mail and quit */
  save() {
    if (this.ended || this.phase === 'dead' || !this.plan || this.dev) return;
    META.activeRun = this.snapshot() as unknown as typeof META.activeRun;
    saveMeta();
  }
  /** the run right now as a save (save() writes it; at a boss gate it is kept for RETRY BOSS, set back to the gate) */
  private snapshot(gate?: ArenaPlan): DungeonSave {
    const loot: FloorLoot[] = [];
    for (const e of this.world.entities) if (e instanceof Pickup && e.alive) loot.push({ kind: e.pk, id: e.id, x: e.x, y: e.y, n: e.pk === 'item' ? e.n : e.value, level: e.level });
    const s: DungeonSave = {
      v: 4, cfg: this.cfg, seed: this.seed, floors: [...this.floors], floorIdx: this.floorIdx, plan: this.plan, checkX: this.checkX,
      hp: this.player?.hp ?? this.run.hp, items: this.run.items.map((i) => ({ ...i })), nextUid: this.run.nextUid,
      pearls: this.run.coins, keys: this.keys, bombs: this.bombs, tally: { ...this.tally }, mailed: [...this.mailed], loot,
      areas: [...this.floors], areaIdx: this.floorIdx, planned: this.planned, maxDepth: Math.round(this.maxDepth),
      routes: [...this.routes], checkY: this.checkY,
    };
    if (!gate) return s;
    const c = JSON.parse(JSON.stringify(s)) as DungeonSave;
    c.checkX = gate.x0 - 4; c.checkY = null;
    return c;
  }

  // ================================================================ events
  private wire() {
    const w = this.world;
    w.on('kill', (d) => {
      const cid = codexIdOf(String(d.kind ?? ''));
      if (cid) { if (!codexKnown(cid) && this.plan) codexSeen(cid, depthOf(this.plan, Number(d.y) || this.player.y)); codexBeaten(cid); }
      if (d.boss || !this.level) return;
      this.tally.kills++; this.run.kills++;
      if (d.family === 'human' || /^human:/.test(String(d.kind))) this.tally.giants = (this.tally.giants ?? 0) + 1;
      else this.tally.fish = (this.tally.fish ?? 0) + 1;
      // the dungeon drops the loot (K's enemies only report the kill): fish -> materials, humans -> gear and scrap
      const x = Number(d.x) || this.player.x, y = Number(d.y) || this.player.y;
      // size: K sends 'small' | 'medium' | 'large' (or a number)
      const SIZE: Record<string, number> = { tiny: 0.8, small: 1, medium: 1.6, large: 2.6, giant: 2.6, huge: 3, boss: 3 };
      const kind = String(d.kind ?? ''), sz = d.size, size = typeof sz === 'number' ? sz : SIZE[String(sz)] ?? (d.elite ? 1.6 : 1);
      const pk = depthPearls(depthOf(this.plan, y));
      const drops = rollKillDrops(this.world.rng, kind, size, baseOf(this.plan.area), this.luck(y), pk, typeof d.family === 'string' ? d.family : undefined);
      if (drops.length) this.spawnRewards(drops, x, y + 0.3);
      // a champion drops a chest
      if (d.elite) this.after(0.4, () => { if (this.level) this.dropChest('elite', x, y); });
    });
    w.on('hit', (d) => { if (d.crit) this.critPending = true; });
    w.on('explosion', (d) => {
      if (typeof d.x !== 'number' || typeof d.y !== 'number' || !this.level) return;
      for (const [pid, lid] of this.level.lids) {
        if (!lid.blast(d.x, d.y as number, (d.r as number) ?? 2)) continue;
        const p = this.plan.pois[pid];
        p.opened = true; p.known = true;
        this.hud.l.title('A SECRET!', 'SOMETHING GLITTERS BELOW', '#e0c0ff', 2.4);
        audio.play('jin_rare2', { vol: 0.5 });
        this.world.emit('secretFound', { x: p.x });
        this.save();
      }
    });
    w.on('bossSlain', (d) => this.bossSlain(String(d.id ?? ''), Number(d.time) || 0, (d.mode as BossMode) ?? 'normal'));
    w.on('bossDefeated', (d) => { const b = this.fight?.boss; if (!d.byDungeon && b && d.id === b.bossId) this.after(1.5, () => this.bossDown()); });
  }

  private after(t: number, fn: () => void) { this.seq.push({ t, fn }); }

  // ================================================================ v8f H10: boss attempts, retry, the gallery
  /** this floor's boss: dev / gallery &boss=<id>, the whale floor, else one of the biome's pool (kept in the plan) */
  private bossIdFor(): string {
    const dv = this.dev?.get('boss');
    if (dv && BOSS_BY_ID[dv]) return dv;
    if (this.whaleFloor()) return 'whaleShark';
    const biome = (this.plan.beach ? 'beach' : baseOf(this.floors[this.floorIdx])) as BossBiome;
    return (this.plan.bossId ??= pickBoss(biome, (this.seed ^ Math.imul(this.floorIdx + 1, 7919)) >>> 0));
  }
  /** the killing blow (the boss's slow-motion death starts): the time, the record, the banner */
  private bossSlain(id: string, time: number, mode: BossMode) {
    const b = this.fight?.boss;
    const name = b?.bar?.().name ?? bossDef(id)?.name ?? 'THE BOSS';
    const rec = this.dev && !this.gallery ? null : noteKill(id, time, mode);
    const best = rec ? (rec.newBest ? (rec.prev !== undefined ? 'NEW BEST!' : 'FIRST KILL!') : `BEST ${fmtTime(rec.best)}`) : '';
    const tag = mode !== 'normal' ? mode.toUpperCase() + ' - ' : '';
    this.title3d('BOSS FELLED', `${tag}${name} - ${fmtTime(time)}${best ? ' - ' + best : ''}${this.attemptN > 1 ? ` - ATTEMPT ${this.attemptN}` : ''}`, T3D.gold, 5);
    audio.play('jin_rare2', { vol: 0.5 });
    if (this.gallery) this.gallery.times = [...(this.gallery.times ?? []), time];
  }
  /** a gallery boss down: the next in the rush (HP carried, +2), or back to the title */
  private galleryNext() {
    const g = this.gallery!;
    const more = g.rush && g.i + 1 < g.ids.length;
    if (!more && g.rush) {
      const total = (g.times ?? []).reduce((a, t) => a + t, 0);
      this.after(2.5, () => this.title3d('RUSH COMPLETE', `${g.mode !== 'normal' ? g.mode.toUpperCase() + ' - ' : ''}${g.ids.length} BOSSES - ${fmtTime(total)}`, T3D.gold, 4));
    }
    this.after(more ? 4 : 7, () => {
      if (this.ended || this.gallery !== g) return;
      this.ended = true;
      if (more) this.game.go('dungeon', { gallery: { ...g, i: g.i + 1, hp: Math.min(this.player.maxHp, this.player.hp + 1) } } as DungeonEnter);
      else this.game.go('title', { quick: true });
    });
  }
  /** dead in a boss fight: RETRY BOSS (back at the gate as you were) or GIVE UP (the usual run's end) */
  private openRetry() {
    const b = this.fight?.boss;
    this.retryInfo = { name: b?.bar?.().name ?? 'THE BOSS', attempt: this.attemptN, time: (b as unknown as { fightT?: number } | undefined)?.fightT ?? 0 };
    this.retryPanel = new PausePanel();
    this.retryPanel.open('retry');
    audio.play('k_open1', { vol: 0.4, dry: true });
  }
  private updateRetry(dt: number) {
    const panel = this.retryPanel!, inf = this.retryInfo, g = this.gallery;
    this.game.cursor = 'none';
    this.water?.update(this.game.renderer, dt, this.camLook.x);
    this.fx?.update(dt);
    let pick: string | null = null;
    this.hud.draw(dt, { ...this.hudState(null), menu: true }, this.game.input, (ui) => {
      pick = panel.draw(ui, dt, {
        title: 'YOU SANK', sub: `${inf.name} - ATTEMPT ${inf.attempt} - ${fmtTime(inf.time)}`, escClose: false,
        items: [
          { id: 'retry', label: 'RETRY BOSS', desc: g ? 'Again, from the gate.' : 'Back to the arena gate, just as you were when you reached it.' },
          { id: 'giveup', label: g ? 'QUIT' : 'GIVE UP', desc: g ? 'Back to the title.' : 'The run ends here: the deep keeps your pack.', danger: true },
        ],
        keys: { KeyR: 'retry' },
      });
    });
    if (pick === 'retry') {
      this.ended = true;
      audio.play('k_confirm3', { vol: 0.4, dry: true });
      if (g) this.game.go('dungeon', { gallery: { ...g, times: (g.times ?? []).slice(0, g.i) } } as DungeonEnter);
      else this.game.go('dungeon', { resume: this.bossSnap!, retry: { dev: this.dev ? this.dev.toString() : null } } as DungeonEnter);
    } else if (pick === 'giveup') {
      this.retryPanel = null;
      if (g) { this.ended = true; this.game.go('title', { quick: true }); }
      else this.endLost();
    }
  }

  /** the run's big moments (boss intro, CHALLENGE, CLEARED, VICTORY, SURFACING): a HUD banner stamped across the
   *  middle of the screen (v5; it used to be 3D text in the world, which menus and the HUD could cover) */
  private title3d(title: string, sub: string, st: T3DStyle, life = 3, _at?: { x: number; y: number }) {
    this.hud.l.banner(title, sub, st === T3D.danger ? 'danger' : 'gold', life);
  }

  private damageNumbers(dt: number) {
    const w = this.world;
    for (const e of w.entities) {
      if (e.team !== 'enemy' || e.hp === undefined) continue;
      const last = this.hpSeen.get(e);
      if (last !== undefined && e.hp < last - 0.05) this.dmgAcc.set(e, (this.dmgAcc.get(e) ?? 0) + (last - e.hp));
      this.hpSeen.set(e, e.hp);
    }
    this.dmgT -= dt;
    if (this.dmgT > 0 || !this.dmgAcc.size) return;
    this.dmgT = 0.12;
    const crit = this.critPending; this.critPending = false;
    for (const [e, d] of this.dmgAcc) this.t3d.damage(d, e.x, e.y + e.r + 0.45, crit);
    this.dmgAcc.clear();
  }

  // ================================================================ frame
  update(dt: number) {
    const w = this.world, p = this.player, inp = this.game.input, lvl = this.level;
    if (this.summary) { this.updateSummary(dt); return; }
    if (this.retryPanel && !this.ended) { this.updateRetry(dt); return; }
    if (!w || !lvl || this.ended) return;
    // ---- pause
    if (inp.hit('pause') && !this.mail && this.phase !== 'dead' && this.phase !== 'descend' && !this.cine.active) { this.paused = !this.paused; audio.play(this.paused ? 'k_open1' : 'k_close1', { vol: 0.5, dry: true }); }
    this.game.cursor = this.paused || this.mail ? 'none' : 'aim';
    if (this.paused) {
      const c = this.hud.draw(dt, this.hudState(null), inp);
      if (c === 'resume') this.paused = false;
      else if (c === 'bag') { this.paused = false; this.openBag(); }
      else if (c === 'quit') this.quit();
      return;
    }
    w.time += dt; this.run.time += dt; this.tally.time += dt;
    this.frameDt = dt;
    this.fullPopT -= dt;
    for (const s of this.seq) s.t -= dt;
    const due = this.seq.filter((s) => s.t <= 0);
    this.seq = this.seq.filter((s) => s.t > 0);
    for (const s of due) s.fn();
    // (a callback may have restarted the screen: a gallery rush's next boss)
    if (this.ended || !this.level || this.world !== w || this.level !== lvl) return;
    const L = this.level;
    // ---- the blobfish (frozen while the mail picker is up)
    if (this.god) p.hp = p.maxHp;
    // v8g C10: a cinematic holds the controls (any press skips it) and nothing can hurt the blobfish meanwhile
    this.cine.update(dt, inp);
    const held = this.cine.active && this.cine.weight > 0.05;
    w.god = this.god || this.cine.active;
    if (held) this.holdBoss();
    if (!this.mail) {
      if (held) { const g = this.game as unknown as { input: Input }; g.input = MUTED as unknown as Input; try { p.update(dt, w); } finally { g.input = inp; } }
      else p.update(dt, w);
    }
    const spd = Math.hypot(p.vx, p.vy);
    this.wakeT -= dt;
    if (p.alive && spd > 1.4 && this.wakeT <= 0) { this.wakeT = 0.07; w.fx.wake(p.x - (p.vx / spd) * p.r, p.y - (p.vy / spd) * p.r, { x: p.vx, y: p.vy }, spd / 5); }
    // ---- entities
    for (let i = 0; i < w.entities.length; i++) { const e = w.entities[i]; if (e.alive) e.update(dt, w); }
    this.damageNumbers(dt);
    for (let i = w.entities.length - 1; i >= 0; i--) {
      const e = w.entities[i];
      if (!e.alive) { e.dispose?.(w); e.obj?.removeFromParent(); w.entities.splice(i, 1); }
    }
    // ---- the level
    L.update(dt, this.cine.focusX(this.camLook.x));
    this.beach?.update(dt, this.camLook.x);
    // a boss that relights the level after it updated its lamps (v8: the whale shark's stomach)
    (this.fight?.boss as (BossEntity & { afterLevel?(): void }) | null | undefined)?.afterLevel?.();
    for (const pr of this.props) pr.update(dt);
    w.emit('tick', { dt });
    if (this.phase === 'play') {
      this.checkArenas();
      this.checkForks();
      if (!this.fight) this.setTravelArenaThrottled(dt);
      // the open exit pits pull: a down-current sucks the blobfish in when it swims over one (at a crossroads only
      // right over the mouth, so you can swim across one pit to reach the next)
      const multi = this.plan.exits.length > 1;
      for (const [k, ex] of this.plan.exits.entries()) {
        if (!L.exitOpen) break;
        const ecx = (ex.x0 + ex.x1) / 2;
        if (Math.abs(p.x - ecx) < (multi ? (ex.x1 - ex.x0) / 2 + 0.5 : 3.6) && p.y < ex.top + (multi ? 1.4 : 3.5)) p.applyForce((ecx - p.x) * 10, -12);
        if (p.x > ex.x0 - 0.3 && p.x < ex.x1 + 0.3 && p.y < ex.top - 1.6) { this.beginDescent(k); break; }
        if (Math.random() < dt * 14) this.world.fx.emit('bubble', ex.x0 + Math.random() * (ex.x1 - ex.x0), ex.top + Math.random() * 3, { n: 1, vy: -2.4, life: 1.1, size: 0.05 });
      }
    }
    this.updateBeat(dt);
    if (this.desc) this.updateDescent(dt);
    this.updateDepth(dt);
    if (this.fight) this.updateFight(dt);
    this.updateGroups(dt);
    this.updateShopTalk();
    this.updateCodex(dt);
    // ---- input: bombs, the bag
    if (this.phase === 'play' && p.alive && !this.mail) {
      if (inp.keyHit('KeyG')) this.dropBomb();
      if (inp.hit('bag')) this.openBag();
    }
    const chestPrompt = this.mail ? null : this.updateChests();
    const critPrompt = this.mail || !this.critters ? null : this.critters.update(dt, this.phase === 'play' && !this.dlg?.busy && inp.hit('interact'));
    let prompt = this.mail ? null : this.interact() ?? critPrompt ?? chestPrompt ?? this.wayPrompt();
    this.hintT -= dt;
    this.touchPrompt = prompt && prompt.key === 'E' && !prompt.bad ? prompt.label : this.dlg?.busy ? 'NEXT' : null;
    if (!prompt && this.hintT > 0) prompt = { key: this.hintKey, label: this.hintText };
    // ---- camera, water, fx
    this.updateArrival(dt);
    this.updateCamera(dt);
    w.water.update(this.game.renderer, dt, this.cine.focusX(this.camLook.x));
    w.fx.update(dt);
    w.text.update(dt);
    this.t3d.update(dt, this.camera);
    audio.listenerX = this.camLook.x;
    audio.setUnderwater(this.camera.position.y < 0.2 ? 0.55 : 0.15);
    const low = p.alive && p.hp <= 1;
    this.heartbeat -= dt;
    if (low && this.heartbeat <= 0) { this.heartbeat = 1.0; audio.play('heartbeat1', { vol: 0.5 }); POST.uPulse.value = 1; }
    POST.uPulse.value *= Math.exp(-dt * 3);
    if (this.phase !== 'dead') POST.uDesat.value = damp(POST.uDesat.value, 0, 3, dt);
    // item hooks (src/game/items.ts heal()) raise run.hp mid-frame: carry that onto the blobfish before syncing back,
    // or the next line would overwrite every item heal
    if (this.hpSync !== null && this.run.hp > this.hpSync + 1e-6 && p.alive) p.heal(this.run.hp - this.hpSync, w);
    this.run.hp = p.hp; this.hpSync = p.hp;
    // ---- HUD (+ the dialogue bubbles on the same layer)
    this.dlg.update(dt, this.mail ? null : inp);
    this.updateSignTag(dt, prompt);
    const act = this.hud.draw(dt, this.hudState(this.cine.hudHidden ? null : prompt), inp, (ui) => { this.dlg.draw(); this.drawSignTag(ui); this.cine.drawUi(ui); if (this.death) this.death.dm.draw(ui, (performance.now() - this.death.t0) / 1000, this.player ? this.anchor(this.player.x, this.player.y) : null); });
    if (act?.startsWith('mail:')) this.mailAction(act);
    this.bar.visible = false; // replaced by the HUD's hand of skill cards (HudData.skills)
    this.bar.update(dt, p.skillHud());
    // ---- death
    if (this.deadT >= 0) {
      this.deadT += dt;
      // v8h R10: the death moment: the world slowed (timeScale) and drained, the body sinking, the words held; a
      // press once they are up cuts it short. Then the run summary (its own sinking scene) or the boss retry.
      const rt = this.death ? (performance.now() - this.death.t0) / 1000 : this.deadT;
      POST.uDesat.value = Math.min(1, rt / 1.6);
      this.game.timeScale = Math.max(0.12, 0.3 - rt * 0.05);
      if (p && this.world.terrain.sdf(p.x, p.y - 0.7) > 0.2) { p.y -= dt * 1.6; p.vx *= 0.9; }
      const skip = !!this.death?.dm.skippable(rt) && (inp.keyHit('Enter') || inp.keyHit('Space') || inp.keyHit('Escape') || inp.keyHit('Mouse0'));
      if (!this.death || this.death.dm.done(rt) || skip) {
        this.deadT = -1; this.death?.dm.dispose(); this.death = null; this.game.timeScale = 1;
        if (this.fight?.boss && (this.bossSnap || this.gallery)) this.openRetry(); else this.endLost();
      }
    }
  }

  private travelT = 0;
  private setTravelArenaThrottled(dt: number) { this.travelT -= dt; if (this.travelT <= 0) { this.travelT = 0.5; this.setTravelArena(); } }

  /** the camera target: side-scrolling follow with look-ahead, clamped to the level; framed on an arena fight */
  /** depth drives the look: re-grade the area's light by the camera's real depth, dim the god rays, light the lantern */
  private updateDepth(dt: number, force = false) {
    const lvl = this.level, p = this.player;
    if (!lvl) return;
    const camD = this.vdepth ?? depthOf(this.plan, this.camLook.y);
    const m = this.depthNow();
    this.lookT -= dt;
    if (force || this.lookT <= 0) {
      this.lookT = 0.15;
      let L = depthLook(lvl.look, camD);
      // a boss can re-light the scene (v8: inside the whale shark's stomach)
      const bl = this.fight?.boss as (BossEntity & { look?(l: typeof L): typeof L }) | null | undefined;
      if (bl?.look && !this.fight?.bossDone) L = bl.look(L);
      this.light.applyLook(L);
      meadowLook(L.sun, L.sunI, L.hemiSky, L.hemiGround, L.hemi);
      POST.uExposure.value = L.exposure * (1 - this.scal.darkness);
      const k = Math.max(0, 1 - Math.max(0, camD - 20) / 110);
      for (const sh of lvl.shafts) { const mt = sh.material as THREE.MeshBasicMaterial; if (mt.color) mt.color.setScalar(k); }
    }
    // the blobfish's own lantern (kasa hat light): off in the sunlit zone, the main light down in the dark
    if (this.lamp) {
      // (v8: a glow dorid's touch lights the lantern right up)
      const gk = this.critters?.glowK ?? 0;
      const I = playerLight(m) + gk * 2.4;
      this.lamp.light.intensity = I * (0.92 + Math.sin(this.world.time * 7) * 0.04 + Math.sin(this.world.time * 13) * 0.03);
      // a lantern pool round the blobfish (quadratic falloff), not a floodlight over the whole seabed
      this.lamp.light.distance = 5 + I * 1.4; this.lamp.light.decay = 2;
      this.lamp.set(p.x + p.facing * 0.25, p.y + 0.7, 1.4);
      p.ambientGlow = Math.max(clamp((m - 60) / 200, 0, 1), gk * 0.8);
    }
    // records
    if (this.phase === 'play' && !this.vdepth) {
      this.floorMax = Math.max(this.floorMax, m);
      if (m > this.maxDepth + 0.5) {
        const prevZone = zoneOf(this.maxDepth);
        this.maxDepth = m;
        if (zoneOf(m) !== prevZone && this.maxDepth > 1) { this.world.emit('depthZone', { zone: zoneOf(m), depth: Math.round(m) }); this.hud.l.title(ZONE_NAME[zoneOf(m)], `-${Math.round(m)} M`, '#9fe8ff', 2.6); }
        const rec = META as unknown as { records?: { maxDepth: number; deepestFloor: number; hadal: number } };
        rec.records ??= { maxDepth: 0, deepestFloor: 0, hadal: 0 };
        if (m > rec.records.maxDepth && !this.dev) {
          rec.records.maxDepth = Math.round(m);
          rec.records.deepestFloor = Math.max(rec.records.deepestFloor, this.floorIdx + 1);
          rec.records.hadal = Math.max(rec.records.hadal, this.floors.slice(0, this.floorIdx + 1).filter(isHadal).length);
          this.recordDirty = true;
        }
      }
    }
    if (this.recordDirty && this.lookT === 0.15) { this.recordDirty = false; saveMeta(); }
  }
  private recordDirty = false;

  /** depth data for the HUD (agent L's brass depth gauge): the counter, this floor's span, the run's and the record */
  depthHud(): DepthHud {
    const m = this.depthNow();
    const [top, bottom] = depthSpan(this.plan);
    const rec = (META as unknown as { records?: { maxDepth: number } }).records?.maxDepth ?? 0;
    return { m, floorTop: top, floorBottom: bottom, floorMax: this.floorMax, runMax: this.maxDepth, record: Math.max(rec, this.recordBefore), zone: zoneOf(m), deeper: this.floorIdx >= this.planned, descending: !!this.desc && this.desc.stage !== 'arrive' };
  }

  private lastFit = 16.5;
  private frameDt = 1 / 60;
  private lastView: ForkPlan['view'] | null = null;
  /** a boss that directs the camera (the whale shark's swallow, its stomach): look at (x, y) from dist */
  private bossCam(): { x: number; y: number; dist: number; k?: number; cut?: number } | null {
    const b = this.fight?.boss as (BossEntity & { cam?(): { x: number; y: number; dist: number; k?: number; cut?: number } | null }) | null | undefined;
    return b && !this.fight?.bossDone && b.cam ? b.cam() : null;
  }
  private hintK = 0;
  private hintCut = 0;
  private camTarget(snap = 0): THREE.Vector3 {
    const hint = this.bossCam();
    this.hintK = hint ? hint.k ?? 3 : 0;
    if (hint) {
      if (hint.cut !== undefined && hint.cut !== this.hintCut) { this.hintCut = hint.cut; this.camDist = hint.dist; this.camLook.set(hint.x, hint.y, 0); }
      this.camDist = snap ? hint.dist : damp(this.camDist, hint.dist, hint.k ?? 2, this.frameDt);
      return new THREE.Vector3(hint.x, hint.y, 0);
    }
    const p = this.player, plan = this.plan, f = this.fight;
    const fov = (this.camera.fov * Math.PI) / 360;
    // at a vista (a big drop-off) the camera eases back and looks down over the edge
    const nearVista = !f && plan.vistas.some((vx) => Math.abs(p.x - vx) < 7 && p.y > shelfAt(plan, vx + 6) + 1);
    this.vistaK = damp(this.vistaK, nearVista ? 1 : 0, 1.2, 1 / 60);
    // at an undecided fork the camera eases back to show every lane (the choice is something you can SEE)
    const fv = !f && !this.desc ? this.forkView() : null;
    this.forkK = snap ? (fv ? 1 : 0) : damp(this.forkK, fv ? 1 : 0, 1.4, this.frameDt);
    let fit = 0;
    if (fv) fit = clamp(Math.max((fv.x1 - fv.x0) / 2 / (Math.tan(fov) * this.camera.aspect), (fv.y1 - fv.y0) / 2 / Math.tan(fov)), 16.5, 26);
    // the moment of choosing: a quick lean in toward the lane
    const bt = this.beat ? Math.sin(Math.PI * Math.min(1, this.beat.t / 1.1)) : 0;
    let dist = f ? (f.arena.kind === 'boss' ? 20 : 18.5) : 16.5 + this.vistaK * 4.5;
    if (fv || this.forkK > 0.01) dist = Math.max(dist, 16.5 + (Math.max(fit, this.lastFit) - 16.5) * this.forkK);
    if (fv) this.lastFit = fit;
    dist -= bt * 2.6;
    this.camDist = snap ? dist : damp(this.camDist, dist, 2, 1 / 60);
    const halfV = this.camDist * Math.tan(fov), halfW = halfV * this.camera.aspect;
    let tx = p.x + this.lookAhead + this.vistaK * 3, ty = p.y + clamp(p.vy * 0.2, -1.2, 1.2) - this.vistaK * 2.5;
    if (plan.beach) ty = Math.max(ty, plan.beach.key === 'dunes' ? 0.6 : 0.2) + 0.8;
    if (fv) { this.lastView = fv; }
    if (this.forkK > 0.01 && this.lastView) {
      const v = this.lastView, k = this.forkK * 0.85;
      tx = tx + ((v.x0 + v.x1) / 2 - tx) * k; ty = ty + ((v.y0 + v.y1) / 2 - ty) * k;
      // ...but the blobfish never leaves the frame
      tx = clamp(tx, p.x - halfW + 3, p.x + halfW - 3); ty = clamp(ty, p.y - halfV + 2, p.y + halfV - 2);
    }
    if (this.beat) { tx += (this.beat.x - tx) * bt * 0.3; ty += (this.beat.y - ty) * bt * 0.3; }
    // deeper floors keep the camera under the dark ceiling; descending, it follows the blobfish down the shaft
    let x0 = 0, x1 = plan.W, y0 = Math.min(...plan.exits.map((e) => e.bottom)) - 4, y1 = plan.top > -2.9 ? plan.top + 1.8 : plan.top - 0.3;
    if (f) { x0 = f.arena.x0 - 1.5; x1 = f.arena.x1 + 1.5; y0 = f.arena.floor - 1.5; y1 = f.arena.top + 1.8; }
    tx = x1 - x0 > halfW * 2 ? clamp(tx, x0 + halfW, x1 - halfW) : (x0 + x1) / 2;
    // keep the seabed under the frame and don't show much sky
    const floorHere = this.level!.terrain.floorAt(clamp(tx, 0, plan.W));
    let lo = Math.max(y0, Math.min(floorHere, p.y - 2)) + halfV - 2.8;
    const hi = y1 - halfV + 0.6;
    // framing a fork: let the frame drop to show the lower lane too (a cave under a lid, the pits' mouths)
    if (this.forkK > 0.01 && this.lastView) lo += (Math.max(y0, this.lastView.y0) + halfV - 0.6 - lo) * this.forkK;
    if (this.desc && this.desc.stage !== 'surface') return new THREE.Vector3(clamp(tx, x0 + halfW, x1 - halfW), p.y - 1.5, 0);
    ty = lo < hi ? clamp(ty, lo, hi) : (lo + hi) / 2;
    return new THREE.Vector3(tx, ty, 0);
  }

  /** (v7) the swim-out cinematic's handover: the pale water clears and the letterbox slides away (input is live) */
  private arrive: { t: number; title: boolean } | null = null;
  private updateArrival(dt: number) {
    const a = this.arrive;
    if (!a) return;
    a.t += dt;
    POST.uFade.value = Math.max(0, 1 - a.t / 0.6);
    POST.uLetterbox.value = Math.max(0, 1 - a.t / 1.2);
    if (a.t > 1.3) { this.arrive = null; POST.uFade.value = 0; POST.uLetterbox.value = 0; POST.uFadeCol.value.set('#000000'); }
  }

  private updateCamera(dt: number) {
    const p = this.player;
    const want = clamp(p.vx * 0.55, -3.5, 3.5) + p.facing * 1.2;
    this.lookAhead = damp(this.lookAhead, want, 1.6, dt);
    const t = this.camTarget();
    const k = this.hintK || (this.fight ? 3 : 4.5);
    this.camLook.x = damp(this.camLook.x, t.x, k, dt);
    this.camLook.y = damp(this.camLook.y, t.y, this.hintK || 3.5, dt);
    const sh = this.game.shakeOffset();
    // (the beach: up over the sand looking down on it, so the land reads as a top you bounce along)
    const up = this.plan.beach && !this.fight?.boss ? 3.4 : this.plan.beach ? 4.4 : 0.8;
    const cp = this.v.set(this.camLook.x + sh.x, this.camLook.y + up + sh.y, this.camDist), cl = this.camL.set(this.camLook.x + sh.x * 0.5, this.camLook.y + sh.y * 0.5, 0);
    // v8g C10: a cinematic's camera, blended over the game camera
    this.cine.pose(cp, cl);
    this.camera.position.copy(cp);
    this.camera.lookAt(cl);
    this.camera.updateMatrixWorld();
    this.light.follow(this.cine.focusX(this.camLook.x), this.cine.focusY(this.camLook.y));
  }

  private camL = new THREE.Vector3();
  /** while an intro plays the boss holds its intro pose (it doesn't start fighting under the banner) */
  private holdBoss() {
    const b = this.fight?.boss as (BossEntity & { state?: string; st?: number }) | null | undefined;
    if (b && b.state === 'intro' && typeof b.st === 'number') b.st = Math.min(b.st, 2.45);
  }

  private anchor(x: number, y: number, z = 0): HudAnchor {
    const v = this.v.set(x, y, z).project(this.camera);
    const ui = this.hud.ui;
    const sx = (v.x * 0.5 + 0.5) * ui.w, sy = (1 - (v.y * 0.5 + 0.5)) * ui.h;
    return { x: sx, y: sy, on: v.z < 1 && sx >= 0 && sx <= ui.w && sy >= 0 && sy <= ui.h };
  }

  /** v8g: the hanging sign's content: the area, a pip per encounter on this floor, the boss's mark, the rope home */
  private hudSign(): HudSign | null {
    const area = this.floors[this.floorIdx];
    if (!area || !this.plan) return null;
    const arenas = this.plan.arenas ?? [];
    const pips = arenas.filter((a) => a.kind !== 'boss').map((a) => ({ kind: a.kind === 'challenge' ? 'challenge' as const : 'arena' as const, done: !!a.cleared }));
    const b = arenas.find((a) => a.kind === 'boss');
    // the rope home: past the boss on the last planned floor, then every second floor of the deep (startFloor's rule)
    const ropeAt = (i: number) => i === this.planned - 1 || (i >= this.planned && (i - this.planned) % 2 === 1);
    let ropeIn: number | null = null;
    if (!this.beach && this.planned > 0) for (let n = 0; n < 8; n++) if (ropeAt(this.floorIdx + n)) { ropeIn = n; break; }
    if (this.gallery) ropeIn = null;
    return { name: AREA_NAME(area), pips, boss: b ? { done: !!b.cleared } : null, ropeIn };
  }

  /** everything the HUD shows (L's HudData + prompts / menus); agent L can also read dungeon.hudState() */
  hudState(prompt: Prompt | null = null): DungeonHudState {
    const p = this.player;
    const combat = (p as unknown as { combat?: { hud?: () => PlayerCombatHud } }).combat?.hud?.() ?? null;
    const cells = packCells(this.run);
    const boss = this.fight?.boss && !this.fight.bossDone && this.cine.barReady ? this.fight.boss.bar() : null;
    // metres from home: shown next to the depth gauge (data.far). v6: no strip map; the nav plate gets the place
    // (data.place: the area, the stage and the route; set loosely so it works whether HudData declares it or not)
    const journey = { far: Math.round(this.farNow()) };
    this.tally.far = Math.max(this.tally.far ?? 0, journey.far);
    const data: DungeonHudState['data'] = {
        ...journey,
        hp: p.hp, maxHp: p.maxHp, combat, mana: p.mana, maxMana: p.maxMana,
        pearls: this.run.coins, keys: this.keys, bombs: this.bombs,
        pack: { used: cells.used, total: cells.total, full: cells.free <= 0 },
        boss, hidden: this.phase === 'done' || this.desc?.stage === 'surface' || this.cine.hudHidden || !!this.death,
        // the skills are a hand of 3D cards in L's HUD (the old 2D SkillBar overlay stays hidden)
        skills: p.skillHud(),
        fight: !!this.fight,
        dry: this.beach ? (() => { const b = this.beach!.hud(); return { v: b.dry, land: b.onLand, wave: b.wave }; })() : null,
        hat: p.model.gear.hat, sign: this.hudSign(), bossNote: this.bossNote,
    };
    Object.assign(data, { place: { name: AREA_NAME(this.floors[this.floorIdx]), floor: this.floorIdx + 1, floors: this.planned, route: this.plan.route !== 'main' ? routeOf(this.plan.route).note : '' } });
    return {
      data,
      prompt, paused: this.paused, mail: this.mail, depth: this.depthHud(),
      where: `${AREA_NAME(this.floors[this.floorIdx]).toUpperCase()}${this.plan.route !== 'main' ? ` (${routeOf(this.plan.route).note})` : ''} · ${Math.round(this.farNow())} M FROM HOME · -${Math.round(this.depthNow())} M`,
    };
  }
}

void FAR;
