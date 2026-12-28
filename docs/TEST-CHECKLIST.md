# Session 1 verification

Run from cff-v1 with Node 24 and Chrome. Set NODE_PATH as described in README.md. Use disposable profiles.

| Check | Evidence |
|---|---|
|Backup|git archive of 891a495 extracted. ZIP integrity and 229 tracked files verified. Five text files differed only in line endings. Booted the extracted app on a separate local port.|
|Baseline|Desktop 1366×768 and phone 390×844. New, partial, returning, completed and developer states. Baseline showed seven in-activity rows and Start for saved 1.3.|
|Modules|node --experimental-vm-modules tests/check.cjs checks module links, unique HTML IDs, archive registration, active stage keys and the end of the sequence.|
|Home|node tests/home.cjs exercises six tour steps, Back, Skip, Escape, replay, help, focus restoration and horizontal fit. It checks saved profiles, developer isolation, all 18 selections and four demo states. Set SHOTS to a local output directory for screenshots.|
|Viewport sizes|1920×1080, 1366×768, 1280×720, 1024×768, 768×1024, 390×844, 360×800 and 320×600 using Chrome emulation.|
|Legacy regression|node tests/browser.cjs exercises both player and developer paths, resets, migration, dialogs and simulated results. See the session handoff for run status.|

## Reviewer walk-through

- [ ] Open demo/index.html. Compare all four profiles and check that the progress fractions and primary action agree.
- [ ] Select New. Start the tour, go back, skip, then replay from Help. Check it with keyboard and touch.
- [ ] Open the trainer in the usual browser. Confirm the expected saved progress. Resist clearing site data while testing.
- [ ] Check mobile wrapping, browser zoom, focus visibility and text contrast on the intended hardware.
- [ ] Confirm publication separately after review. No live deployment is part of Session 1.

Browser emulation does not cover real touch hardware, assistive technology, other engines or a manual end-to-end course run.

## Session 2 · Level 1

- Confirm each stage opens its own introduction. A retry within a stage should keep the activity visible.
- Check a blank submission and confirm that completed fields remain editable and credit does not change.
- Check the success confirmation and leave Home open beyond its timer. It must not reopen the exercise.
- For 1.3 submit correct, incorrect, correct and correct attempts. Expect 1/3, 1/3, 2/3 and 3/3 with one transition to 1.4.
- Open the final review, expand details, close with Escape and reopen from the result. Check the handoff to 2.1.
- Run tests/range-ui.cjs, tests/browser.cjs and tests/home.cjs sequentially with the optional browser dependency.

### Reading preferences and storage

Run tests/reading-options.cjs with the README browser test settings. It exercises manual and timed advancement, first and repeat introductions, the always-show override, preference persistence, retained-credit messages, simulated quota recovery, malformed saves and blocked storage at 390 and 1280 pixels. Fault injection is confined to disposable pages.

### Sessions 3–10

Run tests/study.cjs with the same temporary browser profile configuration as tests/home.cjs. Check the summary, tutorial validation and replay, isolated practice, restored progress after reload and history clearing at 390 and 1280 pixels. The broad suite additionally checks marker continuity, input preservation and all registered levels. Keep Chrome suites sequential. See SESSION-3-10.md for human review items.
