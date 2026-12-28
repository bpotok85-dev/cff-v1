# Session 2 · Level 1 review guide

The starting point and local recovery branch backup/pre-session-2 both point to e69c634. No new storage keys or dependencies were added. All existing grade functions and pass conditions remain in place.

## What changed

| Before | Now |
|---|---|
|The general introduction described multiple stages, and automatic transitions bypassed it.|Each stage has its own introduction when entering, resuming or selecting it. Ordinary retries stay in the activity.|
|The card did not separate level and subpart progress.|Completed stage count appears above the activity counter. Developer mode labels a preview without crediting skipped stages.|
|The identification confirmation lasted 850 ms.|A 1.5 second confirmation advances once. Leaving the activity prevents the old timer from reopening it.|
|The reference exercise showed a count without the remaining names.|Length, width and height drop off the remaining list as they are completed.|
|A later submission could replace the displayed result after the first score was saved.|Invalid input keeps the form editable. A scored response locks until the next item. The stage verdict and the individual result appear separately.|
|A general review printed every recorded note in one list.|The review groups existing notes under the corresponding stages. Closing it leaves a View Level Review action until navigation. The primary action continues to Level 2.|

## Review locally

1. Open Home, then Settings. Developer mode can preview 1.1 through 1.6 without changing normal progress.
2. Check the introductions at desktop and narrow widths. Each should explain only the current stage.
3. Check the difference between a blank submission and a completed response. Open Review Answer Details by keyboard or touch.
4. In 1.3, check that a miss after one success leaves 1/3. The next correct answer should show 2/3.
5. Check the final review and its Close, reopen and Start Level 2 actions. Turn developer mode off to restore the regular profile.

## Files

- components/range-ui.js owns stage text, progress display and grouped review content.
- js/targets.js and js/navigation.js invoke introductions once per stage entry.
- levels/estimation.js guards submitted answers and renders feedback.
- components/popups.js and js/progression.js integrate the review and suppress duplicate Level 1 notifications.
- tests/browser.cjs checks natural early transitions. tests/range-ui.cjs checks later transitions and form behavior. tests/home.cjs covers the Home menu and developer shortcuts.

The final review uses current-run feedback only. Persistent mistake history and cross-level review redesign remain separate work. No player save or live deployment is needed for testing.
