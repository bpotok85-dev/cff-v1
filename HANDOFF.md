# Development handoff

Local learning integration · Phases 1 and 2

- Local backup branch backup/pre-learning-v11 at b12fc7b. The trainer keeps grading and progression. js/learning.js connects the V1.1 modules in vendor/learning/src in analytics-only mode. Local Student keeps the old save keys. New profiles have separate progress, statistics and review history. Student records are browser-local. No historical attempts are inferred.
- Original framework unit suite passed 107 tests. Trainer checks passed for modules, home, range UI, scenery and the dedicated student test. Full browser suite encountered memory pressure. Browser, study, tutorial and reading-options checks passed with graphics requests suppressed. Set LIGHT_TESTS=1 in the test environment to reproduce the reduced-memory runs. Recheck the full graphics suite with more available memory before release.
- Next step is user review. Sustainment, transfer and instructor workflows are deferred.

Review percentages use only attempts with recorded skill checks. Earlier saves do not supply these fields. Level 2 comparison markers live on the checked target only.

Map update — Keep assets/map with the build. Symbol anchors use the cyan frame centers. Terrain changes affect both contours and landscape views. Checked all three 2.1 views in Chrome.

Renderer update based on dfb1eee. Local backup branch backup/pre-canvas-perf-dfb1eee. See ../perf-review/Review.md in the working environment for paired tests. tests/graphics/regression.cjs covers zoom, frozen effects, invalidation, resize and cache limits. The multi-profile run hit memory pressure, then passed when split across fresh Chrome processes. Effects reviews now display the course number while retaining stable save slots. The module, browser and home checks now reflect the six active levels. Interface-only tests used disposable Chrome profiles with image and model downloads blocked. Full graphics checks ran separately with local assets enabled. Physical devices and hardware acceleration remain unverified.

Session 2 was pushed and verified at 94cfa7e on development. Sessions 3–10 are local only. Recovery branch backup/pre-session-3. Review docs/SESSION-3-10.md and the checklist under ../Session3-10. The separate map tutorial, physical keyboard and cross-browser/accessibility checks, first-time observation and release approval remain open.

Chrome 159.0.8154.113. Module graph passed with 69 modules and 207 unique IDs. Broad regression passed at 1280 and 520 with 58/58 startup checks and all seven registered levels opened and reset. Used the low-memory harness with a blank navigation and garbage collection between reloads. After final layout polish, tests/study.cjs, tests/range-ui.cjs and tests/reading-options.cjs passed at 390 and 1280 with real reloads and disposable profiles. tests/home.cjs passed eight widths, all 18 selections and the demo. Local preview verified on 8061. No live deployment.

Session 2 follow-up is local on development. See docs/SESSION-2-HANDOFF.md for reading preferences, warning behavior and review steps. Recovery point eaed441. Session 3 is not implemented. The separate Claude brief and screenshots are in the sibling Session2-polish directory.

Reading options and Level 1 UI tests passed at 390 and 1280. The Level 2 handoff test now waits for the intro dialog before reading its title. Home passed eight widths, all 18 developer entries and all profile checks. The first broad browser run timed out under memory pressure. All seven levels and 58/58 startup checks passed at 1280 and 520 on a temporary low-memory rerun that navigated via about:blank and reclaimed browser memory between loads instead of calling reload. The focused tests exercised real reloads. Keep suites sequential. Local review pending. No GitHub publication.

Session 2 ready for local review on development. Session 1 reached origin/development at e69c634, also the local backup/pre-session-2 checkpoint. See docs/SESSION-2-HANDOFF.md. Added stage-specific introductions, separate progress counts, input guards, grouped feedback and the ability to reopen the final Level 1 review.

Passed module link checks (66 modules, 171 IDs), tests/browser.cjs at 1280 and 520 with 58/58 startup checks, tests/range-ui.cjs at 1280 and 390, and tests/home.cjs with eight viewport widths and all 18 stage entries. Desktop and phone screenshots in the sibling Session2 directory. Developer-mode progress labels and focus refinements were covered by focused checks. Final disabled-button color was adjusted after screenshots. Tests used disposable Chrome profiles and simulated screen sizes. Physical phones and other engines remain untested. Await local review before publication.

Session 1 ready for local review. See docs/SESSION-1-HANDOFF.md. Backup at 891a495 on local backup/pre-curriculum-refresh. Home and the normal picker use ACTIVE_LEVELS. Keep archival slots intact. Check the introduction via Help & Tutorials or demo/index.html. Local-only review, no pushes.

Module links passed (65 modules and 168 unique IDs). Chrome tests/home.cjs passed eight widths, developer selection of all 18 stages, five resume profiles and four demos. tests/browser.cjs passed at 1280 and 520 with 58/58 startup checks and all seven registered levels opened and reset. Earlier runs timed out during reload or concurrent browser work. Wait for Home after DOMContentLoaded and run suites sequentially. Historical pixel comparisons, real phones, other browsers and a manual playthrough remain unverified. Next review locally and await publication approval.

Orchard graphics update. Run node tests/graphics/orchard.cjs for the 90-second smoke, volley transition, orchard burst and reset checks. These passed along with module checks. The full-app effects test had a sheet load error and stalled on retry. All 21 sheets and 1,032 frames passed separately in an isolated browser. Recheck the full app under normal memory load.

Stage 5.1 now has one Grid field. Focused Chrome checks at 1280 and 520 pixels verified the light-gray placeholder, incomplete input rejection, automatic spacing and submission. Stage 5.2 still uses the message box.

Level 5 now uses gridStage and gridReview. Existing passes stay saved and an unfinished positive streak credits 5.1. Checked module linking, developer selection and migration. Focused Level 4–5 browser checks with simulated outcomes passed at 1280 and 520 pixels. The narrow run needed a fresh browser after a reload timeout. Next verify a full manually played run before release.

Bridge update uses Tunisian Studio artwork/models/light/bridge-multi.glb with one cached view per site. The original bridge remains a fallback. Module checks and 36 Stage 2.1 scenery checks passed, including explicit model load verification. Review the local preview before publishing.

Graphics refresh on development. The new gravel files come from Tunisian Environment Studio v1 artwork/textures/512 (gravel_color and r_gravel_color). Run node tests/graphics/wadi.cjs with an optional screenshot prefix. All three Stage 2.1 sites passed in Eye, Full Field and True Scale at the opening, both pan limits and the bridge. The nearer bank obscures much of the bed from the lower sites. Module checks, scenery clearance and VFX passed. Graphics regression passed all five display profiles, then timed out on navigation. Resize, randomness and cache tests passed separately. Earlier Chrome resource errors did not recur in the final graphics runs. The broader tests/browser.cjs timed out reloading Level 1 even with a 90-second navigation timeout. Next check reload behavior on a less memory-constrained machine before release.

Level 4 chat omits coach messages and the opening POSREP note. Both stages hide the Input selector, keep FDC and Mute, and log the example once per target as a NOTE.

Smoke interpolation updated. Browser VFX checks passed for 21 sheets and 1,032 frames. Mean midpoint opacity error stayed below 0.4% for the tested smoke and sand variants including compact sheets. Module linking passed. Next review the local preview.

Broad cypress preview verified at the three-tree cluster near Sage Flat. Module and scenery clearance checks passed. Local review pending.

## Street layout and smoke

Local preview port 8061. Source layout in js/village-layout.js is adapted from Tunisian Environment Studio village.json with mapped rotation and 46/16 lots. Four added models bring the total to 23. No change to scoring. Updated visuals supersede the earlier facade and masking comparisons. The compact VFX export uses half the frame count of the regular sheets.
225 building projections and 68 building footprint checks passed. Desktop and mobile browser tests passed. Two-round Chrome software comparison against the pre-village preview measured Eye/Binocular/Full Field median pan times 16.8/11.2/16.7 ms versus 18.4/13.3/18.3 ms. Full Field p95 increased from 30.0 to 35.8 ms. First scene 272.6 vs 248.8 ms. Next review on local hardware before publishing.

## Building geometry update

The local preview at port 8061 now renders 19 light GLB assets in components/graphics/buildings.js. The previous facade approach has been removed. Canvas rasterization shares the existing mesh renderer with an optional texture path. Full cutouts are used during loading or on model failure. Map locations and placement footprints stay fixed.
The isolated base check (node tests/graphics/buildings.cjs) passed all 225 projections across three sites. The graphics regression and module checks passed. The comparison against pre-tunisia-1881497 reports 46/48 equally visible. Two views at Sage Flat show more of the object behind the new silhouettes. This comparison remains red and has not been rebaselined. Review the local preview before publishing.

## Local soil and animation preview

Backup branch backup/pre-vfx-0a9f67c includes the original Tunisian environment. Preview using a static server supporting image/webp (local port 8061). The older custom preview on 8060 cannot serve the new sheets. No push requested.
Desert VFX v1 medium WebP images and frame data are in assets/vfx. The existing renderer samples frames at its own clock and places them in depth order. Two takes per impact and one rightward loop per smoke type, with original canvas fallback. Standard scenes currently use strike or burst. Puff is available for smaller effects. No changes to simulation rules.
Run node tests/graphics/vfx.cjs with the browser test setup. All 21 sheets (1,032 frames), module linking, scenery clearance and desktop/mobile smoke tests passed. Review soil and animations locally before publishing.

## Local Tunisian scenery preview

The local backup branch backup/pre-tunisia-1881497 includes the squad grounding fix. No push yet. Keep the source studio outside the site. The 67 original PNG exports in assets/tunisia come from Tunisian Environment Studio v1 (front view when available, otherwise the default transparent export). Supplied dimensions are in js/tunisian-art.js. Existing village footprints and heights drive the mapped buildings. js/countryside.js shares seeded planting, parcels and crossing data between views. The bridge and low crossings use projected geometry, not static bridge pictures.

Checks passed for module links, scenery clearance, desktop/mobile browser flows, 48 visibility comparisons against the backup, five graphics configurations, 360 scene changes and 17 repeat captures. A single 1280×800 Chrome software-rendering run measured 221 ms first scene after load versus 191 ms before. Median pan times in ms were 19.1 versus 10.5 (eye), 14.3 versus 8.1 (binocular), and 23.1 versus 16.8 (full field). Measurements vary with host load. The 10% slowdown goal remains unmet. Next review the preview locally before publishing, particularly panning and occlusion around orchard rows. Physical mobile devices have not been tested.

Checked both open squad layouts in browser captures. Module and graphics regression passed on retry. Next preview on sloping ground.

Reduced ordinary stone and scrub sizes. Module, clearance and graphics checks passed. Equal-scale preview inspected. Check future tree artwork separately when available.

Squad layouts and Stage 4.1 feedback updated. Module and desktop/mobile browser checks passed. Sampled 1,000 squads and checked review counts and smoke timestamp boundary. Next visually review live volley transitions.

Shared scenery clearance now covers boulder clusters and dry channels. Module checks, tests/scenery-clearance.cjs, desktop/mobile browser and graphics regression passed. Next visually review the original crossing before publishing.

Moved the 2.1 butte site to the northeast rim. Verified the valley is visible with matching before/after captures. Module checks and desktop/mobile browser runs passed. Next review the local preview before publishing.

Stage 1.3 now stores rangeCorrect until three successes. Stages 1.1–1.3 and 2.1 have progress bars. Level 5 shows its streak count. Stage 2.1 accepts 250 m. Desktop/mobile browser runs passed, including a miss and reload after partial progress. Verified north and mast centering from all three locations in both views at 1920 px. Next review touch panning.

Level 1 uses seven individual poses, automatic correct-answer transitions in 1.1, half-mil reference spans in 1.2 and explicit FAIL feedback in 1.3. Desktop and mobile browser tests passed. Checked the 20-mil reference at 390 px wide (320 visible pixels at true scale). Next review the additional model downloads on a phone.

Local Field Collection v2 trial uses the supplied six light GLBs (18.4 MB) and a bounded pose cache in components/graphics/field.js. Use ?art=classic for the original rendering. Original prone and trench poses remain. Module checks, 1280 and 520 browser tests, five graphics viewport checks and a 360-scene run passed. Review initial download cost on a real phone before publishing.

Stage 2.1 uses site-specific horizontal sweeps with viewport margins and continuous bearings across north. Browser checks passed at 1280 and 520 for both optics and restored 2.2 limits. Reviewed six endpoints visually. Next review on a touch device.

Stage 2.1 uses three randomized sites in js/terrain-views.js. The two added sites use eye height 2 m above mapped terrain. Normal saves keep currentSite and locationsDone. Leaving the exercise restores the standard camera and map layout. Module checks and browser runs at 1280 and 520 passed, including building and pole coordinates, retries, no repeats, reload and transition to 2.2. Next review touch usability on a physical device.

Stage 2.1 uses a result dialog. Failure retains the map marker, and passing saves before dismissal. Module checks and both browser widths passed, including retry, Continue and Escape. Next check on a physical phone.

Home now waits for the level list before showing Start. Desktop and mobile browser checks passed. On port 8055 a blocked stages.js request recovered via Reload App Files, and a fresh early click opened 1.1 after startup. The original browser session was unavailable for diagnosis.

Developer mode uses a temporary run per explicit selection on Home or Levels. Only the developer preference persists alongside normal player progress. Module checks and browser tests at widths 1280 and 520 passed, including direct jumps, reload and normal progress restoration. Next review on a touch device.

Level 2 starts with terrain association using the fixed observer location. A mark within 100 m restores the exact position for stages 2.2–2.5. locationVersion distinguishes new saves. Module checks and desktop/mobile browser tests passed, including retry, reload and old progress migration. Next review on a touch device.

Rock piles now use grounded side views in vegetation.js. Checked all six variants visually, 17 repeat renders, module linkage and desktop/mobile browser tests. Next review on sloped terrain.

Level 1 now starts with five model identifications and three reference edges. Previous in-progress estimates resume two stage numbers later. The saved rangeVersion distinguishes these from new saves. Browser coverage includes retries, reload, pixel spans at both scales and legacy progress. A mobile compass label clipped 13 pixels before isolating the chart. Run the browser and module checks after changes. Next review the 0.25 mil tolerance on real phones. The chart checks the reticle independently of model geometry.

Local Desert Studio integration on development uses 16 PNGs in assets/desert. Serve the whole checkout over HTTP. Compare against 0c129e7. The Studio panorama engine is excluded because its projection differs from the trainer.

Stage 4.1 review dismissal now saves the pass and starts 4.2. Desktop and mobile checks cover button and Escape dismissal, reload, map expansion and panel visibility. Review tests simulate the completed volley.

Graphics integrated locally from the December 22 archive on top of 02defe0. The local backup branch is backup/pre-graphics-02defe0. See GRAPHICS_HANDOFF.md for checks and timings. Review the local preview before publishing.

Browser tests check Stage 4.1 distances of 750–1,500 m and Stage 4.2 distances of 500–3,500 m.

Stage 4.1 shows a static example outside the chat log during the opening only. Browser tests check its visibility and separation from live messages.

Sizes rows now follow the active level. Module checks and browser tests passed at 1280 and 520 px across seven levels, including row visibility and 58/58 self-checks. No known issues with this change. Pending local review before publication.

Stage 4.1 has two location inputs visible from the start and submitted together with Send. Stage 4.2 retains its original editor. Level 4 uses two standard missions. The guided workflow is unimplemented. Failures restart via review at mission end. Browser checks simulate outcomes at both widths to verify stage persistence, retry and completion. Full manual mission playthrough remains unverified.

Both Level 4 stages use Scorpion throughout. Check agency persistence on retry and the return to Red Cloud on Level 5 with tests/browser.cjs.

The Stage 4.1 altitude hint change affects chat only. Browser checks compare the same elevation difference across both stages and verify grading is retained.

Level 4 uses an effects dialog before the separate stage review. Browser tests simulate the completion callback and check dismissal in both stages. Live timing has not been tested.

Level 4 effects review reuses the mission plot and latest volley count. Browser fixtures cover the 50 m boundary and original call offset.

Stage 4.1 checks the latest volley independently of simulated effect and procedural feedback. Browser fixtures exercise mission completion at zero and one qualifying round.

## Baseline

The original single-file release is preserved at backup-v1, commit 01154506e86f7016c13b49fffe40607e6f4ad4e6. Work on development. The existing GitHub Pages site uses main.

## Product state

Home currently shows Levels 1–5 only. The homeLevels list in js/navigation.js controls the list, progress count and replay destination. The in-game list retains all seven levels. The full mission profile is deferred until requested. Keep graphics work separate.

Levels 1 and 2 each have four stages. Level 3 has three stages and a manual start. Levels 4–7 use consecutive successes. Free Play remains hidden. Progress is browser-local. A local test server has its own storage.

The homepage update passed module checks, all 58 built-in checks and browser checks at 1280 and 520 pixels. Both widths retained hidden-level saves, counted five visible levels and replayed Level 5. Six comparison images for Levels 1–3 matched the baseline.

## Continuing work

The shared view button now reads Binocular. The browser smoke test verified its accessible name and selected state in all seven levels at both widths. The earlier visual comparison predates this intentional label change.

Check git status and git log -1 before editing. Use the README file map to limit context. Update this file with completed work, test results, known gaps and outstanding decisions before handing off. Do not include private chat transcripts or credentials.

## Modularization checkpoint

The development branch now uses browser ES modules. Start with js/app.js and the file map in README.md. The level registry imports data-only definitions to avoid circular initialization. Shared behavior stays in common modules. Some controllers import one another, so run the startup tests after moving code. Keep tests/hooks.js and tests/self-checks.js available on the server.

The first version of the split failed during startup when the registry read a level before it was initialized. Separating the definitions fixed this. The final test run used Node 24 and headless Chrome.

- All 45 browser modules linked and all 120 HTML IDs were unique.
- All 58 built-in checks passed. All seven levels opened and reset at 1280 and 520 pixels. Map switching, stage persistence and developer unlock persistence passed.
- Eight deterministic screenshots matched the backup exactly across both widths, covering Home and Levels 1–3. External fonts were blocked in these tests.
- No full playthrough, physical mobile device, Safari or Firefox test was performed. The production site remains on main.

Next review the development branch locally before deciding whether to merge it. There is no automatic release or change to GitHub Pages in this refactor.
