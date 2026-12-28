# Sessions 3–10 · Local review

Baseline and recovery branch — 94cfa7e on backup/pre-session-3. This is also the Session 2 version pushed to development. Later commits are local. No change to main, the live site, artwork, simulation formulas or grading thresholds.

## Quick review

1. Open Home with Developer Mode off. Use Learning Summary to compare completed, current and locked stages. The five vertical level rows remain the main route.
2. Select Practice Stages. Only earned stages and the current stage should be selectable. Leave via Home or complete a practice run. Confirm the normal Continue button resumes the same stage.
3. Open Review Previous Mistakes. This list starts empty on first use and records new graded misses only. Mark an item reviewed or reopen it. Clearing the list takes confirmation and is independent of the progress reset.
4. Run Message Tutorial. Try an empty draft, then enter the sample value. Skip or replay at any point. The same example is available from Level 4's introductory dialog and Control Help in Levels 4 and 5.
5. Open Interface Check. Find Pickup in the sample task list, submit a sample and review its reply. This checks interface familiarity only. It provides no score or qualification.

## Application changes

| Session | Implemented locally | Remaining review |
|---|---|---|
|3|Retry counts and retained part credit, map continuity checks, hidden reference panel in 2.1, single editable field with inline validation, locked submitted result and expandable feedback|Claude's optional map tutorial remains separate. Review and test that package before integration.|
|4|Stage indicator and accessible state messages, disabled controls while waiting, larger fields, sticky mobile action row and consistent review exit|Real phone keyboard and reachability check|
|5|Isolated, skippable, replayable delivery example with draft, validation, submitted, waiting and reply states|Observe a first-time user|
|6–7|Guided and independent labels, consistent help and draft status, one-field validation, review actions and course summary|Full manual runs on representative devices|
|8|Shared level debrief, stage progress, collapsible notes, retry labels and focus on the main review action|Check with assistive technology and color-independent use|
|9|Temporary practice, grouped review history, explicit clear confirmation and 18-stage summary|Local data only. No account sync or import of earlier mistakes.|
|10|Ungraded interface check, regression checks, documentation and local review package|User observation, cross-browser QA and separate release authorization|

## Storage and integration

- js/study.js owns Home study actions. Practice swaps in temporary progress and statistics. Returning Home restores both originals. Existing player storage and unlock rules remain in force. Practice does not write progress, statistics, seen-introduction IDs or mistake history.
- cff-review-history-v1 stores up to 50 recent groups by stable stage ID and issue, with occurrence count, last date and reviewed state. A recurrence reopens the group. It stores short issue labels, not message transcripts. Storage failures are shown in the history panel.
- components/lesson.js contains the delivery example and interface check. Inputs are local to the dialog and cleared on exit. Neither example shares live messages or session storage.
- The map tutorial is not linked until received. Keep it optional, isolated and ungraded. Check focus restoration, pan versus tap, marker retention, Escape and no changes to player data before enabling its link.
- The archived levels and future full mission profile are outside this release.

## First-time user observation sheet

Use a disposable browser profile. Let the participant try each task before offering help. Mark Independent, Prompted or Blocked. Capture the exact wording they found unclear and the control they looked for first.

| Task | Result | First hesitation | Proposed change |
|---|---|---|---|
|Start an activity and explain the two progress counts| | | |
|Recover from a blank sample submission| | | |
|Exit and replay the message tutorial| | | |
|Practice a stage and resume the regular course| | | |
|Find the history and explain the effect of clearing it| | | |

Test keyboard navigation, 200% browser zoom and a physical phone with its keyboard shown. Record browser, viewport, OS and any clipped controls. No first-time participant results have been collected.

## Verification record

Chrome 159.0.8154.113 with disposable profiles. All 69 browser modules linked. The broad 1280/520 checks passed with the low-memory modification described in HANDOFF.md. Focused suites used real reloads. Home tests covered eight viewport widths and 18 stage selections. The 390/1280 study suite verified sample tasks, blank validation, guided draft handling, practice entry for each active level, storage isolation, restored resume point, history clearing and desktop/mobile layout. The Level 1 and preferences suites also passed at both widths. Automated runs include seeded profiles and simulated outcomes and do not establish real-user performance.
