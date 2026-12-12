# Blobfish v8: no 2D pixel blobfish, full mobile control, new sea gimmicks, whale shark boss, model polish

User feedback (2026-11-27), in their words, then what it means:
- "remove the blob fish 2d pixel art" → no hand-drawn 2D pixel blobfish sprite anywhere (src/title/critter.ts
  `blobSprite`, used by the title logo porthole, menu cursor, pages, signpost). Replace with something that is not a
  2D pixel blobfish (e.g. a small 3D render of the real BlobModel, or a non-blobfish cursor such as a bubble/pearl).
- "add full mobile control" → the whole game is playable on a phone/tablet by touch: virtual stick, attack / ability /
  ability2 / dash (hold-release) / interact / bag / pause buttons in the HUD, tap = click on menus and panels, drag
  works in the loadout/stash, pinch/scroll where needed, landscape layout, no hover-only actions, no keyboard needed
  anywhere (title, home, loadout, run, dialogue, fishing QTE, death screen). Buttons only show on touch devices.
- "more items and gimmicks, animals like hermit crabs that give treasure / recipes, or sea slugs" → new run
  creatures with gimmicks: hermit crabs (shell-swappers that trade/drop treasure and recipe scrolls), sea slugs
  (nudibranchs: colourful, some toxic, some give buffs when eaten/touched), plus more items that use them.
- "whale shark boss that swallows you and you need to survive inside it" → a whale shark boss; at some point it
  swallows the blobfish, and a survival phase plays INSIDE its stomach (acid rising, swallowed junk/fish, a weak
  spot to hit) before you burst out.
- "make all models beautiful, detailed and polish too" → every model gets a polish pass: more detail, better
  silhouettes, proportions, textures, animation; nothing primitive-looking.

Earlier rules still hold (see DESIGN-V7.md / V6): PS2 blocky low-poly, matte, flat-shaded, no noise/dither; chunky
1x pixel UI with hand-placed detail; 2D floating text, no boxes; HP not hearts; dash on Shift; crossroads, no map;
never primitive-made creatures (use src/fish/* pipeline or equally detailed models).

## Owners (v8), run ONE AT A TIME
| Step | Area | Owner |
| --- | --- | --- |
| 1 | Remove 2D pixel blobfish; full mobile/touch control | agent A8 |
| 2 | Hermit crabs, sea slugs, new items/gimmicks | agent C8 |
| 3 | Whale shark boss + survive-inside-the-stomach phase | agent W8 |
| 4 | Model polish pass | agent P8 |
| - | Integration, QA, publish | lead |

Testing: own build into scratchpad/<agent>/dist and own preview port, node_modules/.bin/tsc --noEmit green, test with
Playwright (chromium preinstalled; for touch use a context with hasTouch/isMobile), screenshots at 1280x720 (and a
phone landscape 844x390 for touch). Never commit; never kill processes you didn't start. Keep reports short.

## v8b (2026-11-28): UI remake, new art style, Alagard text
User: "the font is ugly, needs a big remake; the UI shouldn't feel like this saturated art style at all, a new art style;
text uses Alagard (from my other project); polish the UI, not this AI-slop over-detailed kinda-3D look, not lazy and weird."
CORRECTION (user, angry): they did NOT want minimal/flat. Read it as: "polish the UI; not this AI slop; DETAILED, kinda
3D, not lazy and weird". The flat minimal navy kit from step 5 is WRONG.
Meaning:
- ALL UI text uses Alagard (kept from step 5: pixel-exact at 16px, whole-number scales).
- A NEW art style that is NOT the old saturated look, but is rich, DETAILED and DIMENSIONAL (kinda 3D): layered frames
  with real depth (bevels, inner/outer shadows, inset panels, rims, rivets/inlays), materials that read as crafted
  (e.g. weathered dark metal + aged bone/ivory + deep-sea glass/enamel inlay, or carved driftwood stained dark), soft
  lighting from one direction, drop shadows that seat panels on the scene, animated touches (glints, sway, pulse).
  Harmonious, slightly desaturated palette with controlled accents; no garish saturation, no noise/dither, no random
  ornament clutter. Polished premium indie quality (Hades / Dead Cells / Dredge level), coherent everywhere.
- Consistent everywhere: title, settings, pause, HUD, run summary, death screen, home tags/panels, stash, mailbox,
  loadout, item cards, dialogue name lines, toasts, touch buttons, codex, shop, crossroads signs.
| Step | Area | Owner |
| 5 | Kit + font + HUD + title/menus/pause + touch buttons | agent U9 |
| 6 | Sweep every remaining screen/panel onto the new kit | agent V9 |

## v8c (2026-12-03): back to the OLD UI, bolder, more 3D/hand-drawn, playful
User: "Old UI better, use old UI, just make it more 3D and hand-drawn. Just use old UI but make the colour more bold and
like cool texture and things you can play with, like a crab climbing up the UI you can click to kick it."
- Restore the v7/v8 wood/kelp/brass UI (state at commit 60a693c). Keep Alagard as the only UI font (the font fix stays).
- Make it MORE: bolder, richer colour; more hand-drawn (hand-placed pixel detail, wobbly inked outlines, painted
  highlights); more 3D (depth, chunky bevels, shadows, the 3D HUD objects in src/ui/obj/* are back).
- Playful UI toys: critters living on the UI you can poke: a crab climbing up a panel (click/tap to kick it off, it
  tumbles and scuttles back), a snail/starfish on a frame, barnacles that pop, a fish peeking from behind the HUD,
  kelp that sways when the cursor brushes it, bubbles you can pop. Small, delightful, never blocking input.
| 7 | Restore old UI + Alagard + bolder/3D/hand-drawn + UI toys | agent X9 |

## v8e (2026-12-03)
User: "UI weird; better with no kelp and critters; menu with no title; make the UI feel more luxury; items feel 2D:
apply a 2D effect and black outline to the game; lastly make the game polished, a complete game."
- UI: remove kelp/algae growth and ALL UI critters/toys (src/ui/toys.ts, src/ui/critters.ts) from every screen.
  Title menu without the BLOBFISH/REEL REBELLION logo. Luxury feel: refined, rich, premium materials (polished dark
  lacquered wood, gold/brass leaf trim, velvet/leather insets, engraved filigree, elegant corner pieces, restrained
  ornament), calm symmetry, generous spacing, Alagard text. Not cluttered, not cartoon.
- Game look: a 2D effect with bold black outlines on the whole game (models, items, characters, props): inked
  silhouette + crease outlines, flatter cel-style shading so 3D reads like 2D illustration.
- Polish everything into a complete, finished game: flow from title to ending, no dead ends, bugs fixed, juice.
| 8 | UI: no kelp/critters, no menu title, luxury | agent L9 |
| 9 | 2D look + black outlines game-wide | agent K9 |
| 10 | Complete-game polish pass | agent Z9 |

## v8f (2026-12-04)
User: "add a beach map; make the dash aim-based, slow time down and can combo; a beach stage with land you need to
bounce on, and more gimmicks; harder bosses, a lot more bosses like Hollow Knight that need skill and attempts."
- Aim dash: hold dash → time slows (bullet time, short meter), aim with mouse / right stick / touch drag, release
  to dash along the aim. Dash can chain into combos (dash-strike, dash-cancel, juggle, multi-dash on hit/reset).
- Beach biome/stage: a shoreline area reachable via crossroads, with LAND where the blobfish is out of water and must
  BOUNCE to move (jump arcs, tide pools to recover, waves that wash in/out, crabs, gulls, sand castles, driftwood,
  bounce pads like jellyfish/kelp springs, sand burrows). Its own enemies, loot, and a beach boss.
- Bosses: Hollow-Knight-style. Clear telegraphs, learnable multi-phase patterns, punishing but fair, little
  RNG cheese, no big HP sponges, staggers on skilled play. Rework existing bosses to be harder and add MANY new ones
  (each with unique arena + moveset + phase transitions), plus a boss rush / boss gallery to retry.
| 11 | Aim dash + bullet time + combos | agent D10 |
| 12 | Beach stage: land bounce + gimmicks + beach boss | agent B10 |
| 13 | Harder Hollow-Knight-style bosses, many new | agent H10 |

## v8g (2026-12-04): UI remake, wooden hand-painted, alive; icon remake
User: "most 2D icons need a big remake first. The UI still looks ugly; remake it, more creative (like Limbophobia).
Health: show your blobfish floating there big, reacting to health and stamina; health = 5 blobfish at start, a hurt one
goes black. Stamina = an electric energy thingy. Why so much UI on screen? Inventory is just floating UI; the shell thing
is too big; the top-right (watch) looks useless. Make it more wooden and hand-painted pixel art. Boss bar: 3D, custom
per boss, fully animated. More effects and timing in UI, transition VFX, shows clearly what things do. Don't remove
everything, make it good. Make it feel cool, detailed, everything animated and alive. Think for yourself."
Lead decisions (defended, not just obeyed):
- Art direction: hand-painted pixel-art WOOD replaces lacquer/gold: warm painted planks with grain and knots, rope
  lashings, iron nails/brackets, small brass accents, painted paper/cloth labels, chipped paint, soft painted light.
  Rich and crafted, Alagard text. Everything has subtle life (sway, breathing, glints) and reacts on change;
  motion never fights readability during combat.
- HUD (top-left only, nothing else permanent):
  - A big floating live 3D BlobModel portrait (current hat), idle bobbing. It reacts: flinch + tears on hit, sweat
    and panting when energy is low, bruised/pale at 1 HP, sparks when energy is full, drying/cracking on land.
  - HP becomes real mask HP: 5 blobfish pips at start (items can add more). A hit costs whole pips (normal 1, heavy
    2); a lost pip turns black with a crack and puff, and a healed pip refills pink with a pop. This replaces the
    50/60 numbers and pairs with the Hollow-Knight-style bosses. Rebalance damage, heals and +HP items to pips.
  - ENERGY is an electric coil/arc meter by the portrait, crackling (stamina + bullet-time focus merged into one).
  - Mana bar is gone: abilities show readiness on their medallions.
  - The DRY meter is only shown on land, and lives on the portrait.
  - The heal clam is a small live clam by the portrait; pearls show charges and it opens and snaps on use.
- Inventory and pickup counters are not permanent: a wooden satchel tag slides in on a pickup, ticks up, then
  tucks away. Full view is in pause/bag.
- Top-right pocket watch, depth and distance readouts are cut (no decision depends on them). Replace them with a small
  hanging painted sign: area name + floor-progress pips + a boss mark, swaying, swapped with a VFX on area change.
  Keep any number that drives a real decision (e.g. extraction) on that sign, in context only.
- Boss bars: 3D, custom per boss (built from the boss's own motif/material), with:
  - an intro build-in animation
  - a chip-damage trail
  - phase notches that crack on transition
  - a stagger flash
  - a death shatter
- Transitions: every screen/panel open/close has VFX (wood slam with dust, ink/bubble wipe, page flip), with
  clear hover/press feedback and tooltips/labels that say what each thing does.
- Icons: big remake into consistent, crisp pixel art (about 32 to 48 px), not blurry renders:
  - a 3D-to-pixel pipeline (low-res render, hand-tuned palette ramps, 1 px selective dark outline, rim highlight,
    contact shadow, per-item camera/pose), with hand fixes where it reads poorly
  - a subtle idle animation in the bag
| 14 | Icon remake | agent I10 |
| 15 | Wooden hand-painted kit + every screen + transitions | agent W10 |
| 16 | HUD remake (blob portrait, mask HP, energy coil) + 3D boss bars + satchel + sign | agent U10 |
Addendum (user): "UI remake everything too, like introducing a new map: show a full cinematic, use a lot more
cinematics, with flag physics; looks beautiful, detailed, hand-painted."
- Area intros: entering a new biome or area plays a short, skippable cinematic:
  - letterbox bars, a camera flyover of the area's landmarks, and a glimpse of the boss lair
  - a hand-painted CLOTH BANNER with real cloth/flag physics (verlet) unfurls the area name and subtitle, ripples
    in the current/wind, then flies off
  - painted VFX (dust, bubbles, light shafts) and a music sting
  Short on repeat visits.
- Boss intros: a cinematic reveal (camera move, boss signature pose, cloth name banner), which hands off into the 3D
  boss bar build-in.
- Every UI surface is part of the remake (title, home, bag, loadout, codex, shop, summary, death, ending, settings,
  pause, dialogue, toasts, touch). No screen keeps the old kit.
| 17 | Area + boss intro cinematics, cloth banners | agent C10 |

## v8h (2026-12-04)
User: "UI looks kinda lazy; the 2D pixel art icons too: never use low-res icons, use cool 3D models instead; UI should
have floating text instead of weird ugly boxes; top-right UI looks ugly. Also no mobile UI (unless touching)."
- Icons: NO low-res pixel sprites anywhere (supersedes I10's iconForge pixel icons). Every item, critter, loot, boss
  and codex entry is shown as a live 3D model:
  - full resolution, ink and cel lighting like the game
  - a slow idle turn and bob in bag, loadout, stash, mail, shop and codex
  - a tilt toward the cursor on hover, and a spin-pop on pickup
  - rarity shown as a coloured rim light or glow
  Use shared offscreen render/atlas or a single overlay scene for performance.
- Text floats: labels, stats, names, tooltips, toasts, prompts, menu options and headers are free-floating, bold,
  outlined Alagard text with a soft drop shadow and small motion. No boxed plaques or label boxes around text.
  Wood panels stay only where they hold something (the bag grid, a board), never as a box around a word.
- Not lazy: richer detail and motion, but quality over clutter.
- Touch buttons appear only after a real touch and hide on mouse or keyboard input.
| 18 | 3D model icons everywhere + floating text, no boxes, UI richness pass | agent R10 |

## v8i (2026-12-12): 2D pixel UI done properly (researched), jelly health bar
User: "The UI looks bad. Have a 2D UI, make it creative and cool. Why do the blobfish hearts look like that? Make it a
health bar instead, jelly-like. The game UI looks weird and ugly. Research how pixel art games make their UI pro, unique
and detailed."
Diagnosis (lead): the UI looks "weird" mostly because it MIXES resolutions (mixels):
- screen-density painted panels
- extruded 3D text
- 3D HUD objects
- pixel sprites at different scales
...all on one screen, with no single pixel grid or palette. Pro pixel-art UIs follow a few rules (research):
- ONE virtual UI resolution: a 480x270 UI canvas (640x360 on tall screens), drawn at native pixels and scaled to the
  screen as one unit by a whole-number factor with nearest filtering. Every panel, glyph and line lives on that grid.
  No element is scaled on its own.
- Hand-designed small 9-slice frames (corners and edges authored as pixel sprites, about a 6 to 8 px border) instead of
  procedural rectangles; a small shared palette (about 24 to 32 colours from the game's ramps); 1 px dark outlines;
  light from one direction.
- Alagard only at its native 16 px on that grid. Text floats with a 1 px outline and a 1 px drop shadow; no boxes
  around words.
- Restraint: few HUD elements, strong hierarchy, the world stays visible.
- Juice on the grid: tweens snap to whole pixels, squash on press, flashes, a shake, and a delayed damage trail.
Rules for this pass:
- All UI chrome and text: 2D pixel art on the single UI canvas (replaces the 3D text, 3D pips, 3D boss bars, 3D
  chibi masks, and the screen-density panels).
- 3D content stays as a "window into the world": item models in bag/loadout/codex (the user said never low-res icons)
  and the live blobfish in the HUD, rendered crisp and framed by pixel-art chrome.
- Health: a JELLY health bar. It is one gelatinous tube with a wobbly meniscus that sloshes and jiggles on hit, a
  delayed pale damage trail, and a squash-wobble on heal. It is divided into soft lobes, one per HP chunk (mask HP
  gameplay stays: hits cost whole chunks, readable for the Hollow-Knight-style bosses). Low HP pulses.
- Energy: a pixel electric coil bar with animated sprite lightning. The heal clam is a small pixel sprite with pearls.
- Boss bars: 2D pixel art, custom-themed per boss (frame motif per boss), with intro, chip trail, phase-notch cracks,
  stagger flash and death shatter, all as sprite animation.
- Creative but coherent: a nautical/driftwood/brass/rope theme in pixel art, unique hand-placed details, animated sprite
  touches (rope sway, glints, bubbles) at a calm level.
| 19 | Unified 2D pixel UI canvas + jelly HP + every screen | agent P10 |
