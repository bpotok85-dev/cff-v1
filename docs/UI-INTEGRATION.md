# Home interface

Serve the repository root. Open demo/index.html to switch among four sample profiles without reading or changing application saves. Use index.html for the actual Home.

1. Include css/home-enhancements.css and css/onboarding.css after the base and responsive stylesheets.
2. Build player rows with playerRow(level, open, passed, count) from components/home-enhancements.js. Supply only trusted local definitions. The host handles navigation.
3. Call initializeHome once with host, levels, progress, actions, features and onDismiss. Pass progress as {counts, started, developer}. Counts are keyed by legacy slot. The normal host is the existing level card.
4. After rebuilding the rows call update(progress). Call destroy() when disposing of the host.
5. Set features.welcome to offer the inline introduction. The host records dismissal under cff-home-introduction-v1. Replay works independently of this preference. Each optional action requires both an enabled flag and matching callback under practice, mistakes or summary. These are off in production.

The native guide uses highlighted samples inside the dialog. It never moves the player through a real exercise. Help and tour contents are built on demand. Escape closes the modal, Tab stays inside, and focus returns to Help. The standalone demo uses the same production components. No packages, global event listeners, animation loops or network assets were added.
