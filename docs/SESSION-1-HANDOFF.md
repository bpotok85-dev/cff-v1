# Session 1 · Local review

Starting point 891a4953668071ed1de6070572194631bfb7d9a2. GitHub development and main matched this baseline at the start. Local recovery branch backup/pre-curriculum-refresh. Complete source ZIP and extracted baseline in the sibling Session1 directory. To recover, extract backup-891a495.zip into a separate clean folder and serve its root over HTTP. Keep the current working tree intact.

## Review order

1. Open the local site on port 8061. Try Help & Tutorials and Replay Introduction. First-use users see an optional inline welcome. Existing progress suppresses it.
2. Open /demo/index.html to compare sample profiles independently. Home-Preview.html in the review ZIP can also be opened directly.
3. Compare the before and validated screenshots. The baseline sample profiles use synthetic progress. The 390 and 1366 captures include the level picker and stage introductions.
4. Confirm that the archived levels are absent in the player menu. Use a separate browser profile for developer testing.
5. Review the test checklist before deciding whether to publish. No application or backup branch was pushed.

## Boundaries

Session 1 covers Home and navigation only. No assessment, graphics, simulation, saved completion standards or legacy archive content changed. No future level was created. Practice, mistake history and learning summary actions remain hidden until their own features are ready. Session 8 feedback work is separate.

The two UI scripts and two stylesheets total 9,967 bytes before compression. Home owns its welcome preference. The sample tour highlights examples inside a native dialog rather than navigating into a real exercise. The application remains a static site using relative imports.

See CURRICULUM.md for compatibility constraints, UI-INTEGRATION.md for the host contract and TEST-CHECKLIST.md for reviewer steps.

## Results

The archive SHA-256 is D898D13106A04C29A9D28400E1AA1304AD1635570BCBE4682EE5019CA8EF8544. The 229 extracted files matched after normalizing line endings. Desktop and phone baseline samples captured at 1366 and 390. Sample debrief destinations matched for each of five levels before and after.

All 65 modules linked. Home tests passed all eight viewports, five saved states, 18 developer stage launches, unchanged player data and four isolated demo profiles. Earlier attempts timed out during browser reloads and concurrent work. With app-ready reload waits and sequential execution, tests/browser.cjs passed at 1280 and 520 including 58/58 startup checks. The offline demo showed five rows. The independent checklist copy opened with seven Session 1 actions checked. The original checklist was left intact.
