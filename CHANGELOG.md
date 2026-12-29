# Changelog

## Unreleased

- Added local profiles, individual skill and stage summaries, and paged assessment reviews with the V1.1 learning framework. Existing unlocks remain under trainer control.

- Levels 5 and 6 now select vehicles only in both stages.

- Levels 5 and 6 use standard chat throughout. Stage 5.1 displays the commander’s intent.

- Level 4 reviews count adjustments. Stage 4.4 samples the three existing bands and permits one adjustment before FFE.

- Guided practice now starts blank. Level 3 shows both call signs and uses transmission wording.

- Added home restart confirmation, concise objectives, stage counters, terrain marker bearings, grid comparison and review trends. Scoring is unchanged.

- Added supplied Scorpion and Red Cloud symbols, removed directional map shading and reshaped the three OP hills without moving the viewpoints.

## Development

- Correct the Polar and Grid review headings, summaries and continuation buttons to use displayed Levels 5 and 6.

- Reuse the previous binocular zoom image and matching tree masks within an 8 MiB pixel budget. Skip offscreen binocular edges without reducing scene detail.

- Sessions 3–7 improve input validation, visible progress, draft and waiting states, mobile actions, and the optional delivery desk tutorial.
- Sessions 8–10 consolidate stage feedback, add isolated practice, grouped local mistake history and an 18-stage summary, and provide a separate ungraded interface check.

- Shorten repeat Level 1 introductions, keep instructions expandable and distinguish Start, Resume and replay states.
- Add reading settings for automatic advancement, confirmation duration, notification duration, full introductions and reduced interface motion.
- Indicate retained credit after misses. Warn when browser progress cannot be saved and protect unreadable progress from automatic replacement.

- Give each Level 1 stage a dedicated introduction and distinguish stage progress from credited items.
- Keep submitted feedback consistent with saved credit, preserve invalid entries for editing and group Level 1 review notes by stage. Keep automatic model advancement with a 1.5 second confirmation.

- Keep five Home rows and five normal Levels entries. Retain developer access to both archives and all 18 active stages.
- Add a skippable first-use introduction, Help & Tutorials, progress bars, responsive layout and an isolated four-profile preview. Continue recognizes partial Level 1 progress.
- Register stable curriculum IDs, derive counts from stage definitions and validate saved indices while retaining existing storage keys.
- Add curriculum and review documentation and Home tests. Browser reload checks now wait for rendered rows after module startup.

- Layer smoke and bursts behind nearer orchard trees. Keep vehicle smoke across volleys until the target changes.

- Split Grid Mission into two saved SCORPION stages with one formatted Grid field in 5.1, full text in 5.2, and a final debrief that returns Home.

- Replace the basic bridge with a textured multi-span model, shaded piers and railings.
- Render the wadi with sampled banks, two Tunisian Studio gravel textures and bridge shading. Add foreground slope detail and limit simultaneous model loads.
- Show the WARN-O note in both Level 4 stages, hide the Input selector and remove coach and POSREP messages.
- Blend smoke and dust frames on a transparent buffer to remove regular opacity pulses.

- Replace the narrow village cypress with the broad variety at its front-view aspect ratio.

- Adapt the uploaded Tunisian village plan to both settlements with street-facing homes, walled courtyards, shops and connecting lanes.
- Replace circular smoke fallbacks with compact supplied animation sheets, extend impact dust and blend vehicle smoke layers. Cache per-view scenery sectors and road visibility.

- Use the supplied 3D village, ruin and farm meshes, with embedded materials, slope-aware foundations and cached projections for each camera.

- Blend field boundaries into a warmer soil palette and reduce coarse color noise while keeping fine grain.
- Add medium Desert VFX sheets for regional dust, impacts and smoke, with feathered ground marks and a canvas fallback.

- Add Tunisian olive and almond groves, fields, rural buildings, regional scrub, stone walls, village facades and dry-channel planting.
- Widen the intermittent wash, show fields and crossings on the map and add one raised bridge and four low crossings.
- Cache distant artwork and terrain visibility while panning.

- Ground each squad figure and shadow individually to prevent front-row clipping.

- Reduce common rocks and scrub while retaining large boulder fields and existing scenery positions.

- Randomize open squads between circles and staggered rows. Show Stage 4.1 results separately from target condition and reset vehicle smoke cues each volley.

- Keep rocks and shrubs clear of roads, trails, the dry wash and gully.

- Moved the Stage 2.1 butte viewpoint forward to clear the summit from the opening view.

- Added in-stage counters, three cumulative successes for 1.3, a 250 m tolerance for 2.1 and wider left panning.

- Updated Infantry Squad artwork and labels. Correct identifications advance automatically. Expanded the reference ranges and clarified Stage 1.3 misses.

- Added Field Collection v2 vehicle and upright infantry artwork, including reference thumbnails and fallback graphics.

- Expanded Stage 2.1 horizontal panning according to viewpoint and visible field width.

- Stage 2.1 now visits three positions once each in random order, saves successful placements and restores the original position for 2.2.

- Stage 2.1 displays a pass or fail dialog after Check My Location.

- Added homepage loading feedback and a retry button for failed scripts. Start appears once the levels are ready.

- Developer mode now offers direct stage selection on Home and Levels. Practice leaves normal level progress intact.

- Added Terrain Association before the four Level 2 target exercises. Earlier progress and reviews move to the corresponding stage.

- Fixed floating stones in both desert rock piles and added individual contact shadows.

- Added identification and binocular reference checks before the four existing range stages. Progress and previous unlocks carry forward.

Added Desert Studio vegetation, rock and building textures, Joshua Flats sky colors and Mojave ground shading. Original scenery remains available when images fail to load.

- Advance from a passed Stage 4.1 effects review on dismissal. Add full-window map, fit, fill and zoom controls. Keep the extended plotting panel for Levels 6 and 7 and free play.

- Integrate the recovered terrain, sky, vegetation, buildings, shadows and rendering caches. Add reproducible scene, visibility, performance and regression checks.

- Stage 4.1 passes at mission completion with at least one of twelve rounds within 50 m in the latest volley.

- Include the latest volley count, original call, volley center and mission plot in the Level 4 effects review.

- Limit Stage 4.1 target locations to 750–1,500 m from the OP.

- Show a centered effects review after each completed Level 4 volley.

- Hide the below-observer altitude coach message in Stage 4.1 only.

- Use Scorpion for every Level 4 mission and its examples.

- Show only the observer message under “WARN-O Example Only” at the start of Stage 4.1.

- Add separate fields visible from the start of Stage 4.1 that submit together with Send at the location step.

- Split Level 4 into two saved stages with introductions and centered reviews. Carry an active legacy streak forward as one stage.

- Hide MG Position and Head And Shoulders in the Sizes table for Levels 1–3.

- Renamed the shared 7×50 view button to Binocular.

- Limited Home to Levels 1–5. The replay button stops at Level 5. Levels 6 and 7 remain in the in-game list with their progress intact.

- Extracted styling, responsive rules and native JavaScript modules from the standalone page.
- Separated level definitions and shared progress, navigation, storage, UI and drawing code.
- Added handoff notes and automated module and browser checks.
- Kept the previous local storage keys and saved-data format. Browser storage is specific to the site's origin.

## Standalone baseline

The backup-v1 branch points to 01154506e86f7016c13b49fffe40607e6f4ad4e6.
