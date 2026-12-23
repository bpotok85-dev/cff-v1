# Graphics handoff

Development integration from the supplied desert-landscape-studio.zip uses six plants, six rocks and four building textures. components/graphics/desert.js loads and trims them once. Only the facade interiors texture existing solid walls, since full transparent cutouts exposed gaps in two baseline scenes. The revised version matched visibility in 48/48 scenes against 0c129e7 and repeated 17/17 captures consistently.

Working branch: claude/graphics, started from development at 9e974fb. This file belongs to the graphics effort, so HANDOFF.md stays untouched.

## Current phase

Integrated the working files from the archive, including seven files with changes beyond e57110c. Updated the test harness for the Level 4 introduction and hidden Levels 6 and 7.

Local checks passed against 02defe0. Module linking, 58 self-checks and all seven levels at 1280 and 520 px, five viewport and pixel density combinations, bounded caches and heap over 360 scene changes, 48 visibility comparisons, and 17 repeatable scene captures. The levels script also captured two scenes each for Levels 5–7.

Three rounds of headless Chrome at 1280 × 800 with GPU disabled gave median first-scene times of 132.5 ms before and 197.6 ms after. Median pan times fell from 270.3 to 9.7 ms in eye view, 136.4 to 8.2 ms in binocular view and 196.6 to 10.4 ms in full view. First-scene latency remains a tradeoff. Review on real hardware before publication.

Phases 1 to 6 are complete.

## Rendering pipeline

1. `requestDraw` queues one `tick` per animation frame. `tick` calls `draw`, and repeats only while bursts or smoke are alive.
2. `draw` builds a key from the view, canvas size and target. When the key changes, `drawStatic` repaints the whole scene into the offscreen `staticCv`. When it has not changed, that canvas is reused.
3. `draw` copies `staticCv` to the screen, then adds bursts, damage smoke, the reticle, the compass and the HUD.

`drawStatic` works back to front: sky, three far ridgelines, then one depth-sorted list of 120 terrain bands, shrubs and rocks, roads and washes, buildings, landmarks, power poles and the target. A nearer band covers whatever stands behind it.

Panning is the expensive path. Each step repaints the static scene. The cost splits between about 60,000 terrain-noise evaluations and 120 overlapping gradient fills that each run to the bottom of the canvas.

## Test harness

Install playwright-core as README.md describes, then run from the repository root:

- `node tests/graphics/capture.cjs <outDir> [root]` saves 17 staged scenes. Set WIDTH, HEIGHT, DPR or ONLY to vary them.
- `node tests/graphics/capture.cjs --same <rootA> [rootB]` fails unless every scene matches exactly.
- `node tests/graphics/perf.cjs <baselineRoot> [root]` compares frame times, including rasterization.

A baseline checkout can be made with `git worktree add --detach ../cff-base 9e974fb`.
