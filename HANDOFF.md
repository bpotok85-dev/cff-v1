# Development handoff

## Baseline

The original single-file release is preserved at backup-v1, commit 01154506e86f7016c13b49fffe40607e6f4ad4e6. Work on development. The existing GitHub Pages site uses main.

## Product state

Levels 1 and 2 each have four stages. Level 3 has three stages and a manual start. Levels 4–7 use consecutive successes. Free Play remains hidden. Progress is browser-local. A local test server has its own storage.

## Continuing work

Check git status and git log -1 before editing. Use the README file map to limit context. Update this file with completed work, test results, known gaps and outstanding decisions before handing off. Do not include private chat transcripts or credentials.

## Modularization checkpoint

The development branch now uses browser ES modules. Start with js/app.js and the file map in README.md. The level registry imports data-only definitions to avoid circular initialization. Shared behavior stays in common modules. Some controllers import one another, so run the startup tests after moving code. Keep tests/hooks.js and tests/self-checks.js available on the server.

The first version of the split failed during startup when the registry read a level before it was initialized. Separating the definitions fixed this. The final test run used Node 24 and headless Chrome.

- All 45 browser modules linked and all 120 HTML IDs were unique.
- All 58 built-in checks passed. All seven levels opened and reset at 1280 and 520 pixels. Map switching, stage persistence and developer unlock persistence passed.
- Eight deterministic screenshots matched the backup exactly across both widths, covering Home and Levels 1–3. External fonts were blocked in these tests.
- No full playthrough, physical mobile device, Safari or Firefox test was performed. The production site remains on main.

Next review the development branch locally before deciding whether to merge it. There is no automatic release or change to GitHub Pages in this refactor.
