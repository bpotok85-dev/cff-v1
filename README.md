# Call For Fire Trainer

The development version is a static site built with native ES modules. No bundler, package installation or build step is needed to run it. Use a local web server so the browser can load module imports. Opening index.html directly from disk can block them.

## Run locally

From the repository root, run `python -m http.server 8000 --bind 127.0.0.1`. Open [the local trainer](http://127.0.0.1:8000/). Stop the server with Ctrl+C. Deploy the whole directory tree, including the browser modules under tests. All asset paths are relative for GitHub Pages.

## Find the right file

| Area | Start here |
| --- | --- |
| Page structure, dialogs and forms | index.html |
| Appearance and screen sizes | css/styles.css and css/responsive.css |
| Startup and module registration | js/app.js |
| Shared runtime values and DOM references | js/session.js and js/state.js |
| Home and level transitions | js/navigation.js |
| Level names, descriptions, modes | levels/level-1.js through levels/level-7.js, with stable IDs and counts in levels/index.js |
| Progress, stage selection and saved data | js/progression.js, js/stages.js, js/storage.js and js/stats.js |
| Level-specific behavior | levels/estimation.js, location.js, adjustment-ui.js, linear.js and area.js |
| Shared mission lifecycle for later levels | js/mission.js, js/calls.js and js/completion.js |
| Drawing and input | components/canvas.js, map.js, viewport.js and plotting.js |
| Prompts and feedback | components/popups.js, feedback.js and review.js |
| Radio and settings UI | components/transmission.js, tabs.js, reference.js, audio.js and settings.js |

Level definitions contain data only. Levels 4 and 5 share the same runtime. Change their definitions separately, and check both if shared behavior changes. Mutable runtime fields live on appState. Their owning modules initialize the fields. Keep cross-module reads inside functions when possible, because some controllers call each other.

## Home and introduction

The [profile demo](demo/index.html) runs independently of player storage when served over HTTP. The trainer loads the same Home components. See [UI integration](docs/UI-INTEGRATION.md), [curriculum](docs/CURRICULUM.md), [learning objectives](docs/LEARNING-OBJECTIVES.md) and the [review checklist](docs/TEST-CHECKLIST.md).

See the [Sessions 3–10 local review guide](docs/SESSION-3-10.md) for practice, history, message tutorials and release checks.

## Local student records

Keep the vendor/learning/src directory in every deployment. The home screen opens local profiles, individual performance and paged review history. The original student uses the unchanged trainer save keys. Additional students use separate keys. Analytics use IndexedDB on this browser and origin. Profile names are visible to other users of the same browser. Use aliases on shared devices. Practice and developer activity are excluded. Restart resets progression and retains the history.

## Checks

Use Node 24 from the repository root. The module check requires no packages.

```sh
node --experimental-vm-modules tests/check.cjs
```

The in-page self-checks run at startup. In a disposable browser profile, open Settings and enable the developer option to inspect them. This changes the saved unlock setting for that browser origin.

The optional browser suite uses Chrome and playwright-core. The following PowerShell commands install the test dependency outside the checkout.

```powershell
npm.cmd install --prefix ../cff-test-tools --ignore-scripts playwright-core@1
$env:NODE_PATH = (Resolve-Path ../cff-test-tools/node_modules).Path
node tests/browser.cjs
node tests/home.cjs
node tests/range-ui.cjs
node tests/reading-options.cjs
node tests/study.cjs
node tests/fundamentals.cjs
node tests/learning.cjs
```

Run browser.cjs for the seven-level smoke test, home.cjs for Home range-ui.cjs for [Level 1 interactions](docs/SESSION-2-HANDOFF.md) and reading-options.cjs for saved preferences and storage failures. For the historical baseline set `$env:COMPARE_BACKUP = '1'` and run it again for visual comparison mode. This second mode needs the original Git history and compares the first three level screens against the original release. Home intentionally differs from the backup, so the suite checks the level list, progress counter and replay behavior separately. Clear the flag with `Remove-Item Env:COMPARE_BACKUP` to return to smoke mode.

The suite uses disposable profiles, a loopback server under /cff-v1/ and blocked external fonts. It tests startup, navigation, saved state, map controls and target resets at two widths. It does not play every mission to completion.

## Branches

- **main** serves the live site.
- **development** holds the modular version for testing.
- **backup-v1** preserves the original standalone file.

See [HANDOFF.md](HANDOFF.md) for current status and [AGENTS.md](AGENTS.md) for contributor instructions.
