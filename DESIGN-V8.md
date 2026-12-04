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
