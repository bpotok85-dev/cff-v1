# Changelog

## Development

- Renamed the shared 7×50 view button to Binocular.

- Limited Home to Levels 1–5. The replay button stops at Level 5. Levels 6 and 7 remain in the in-game list with their progress intact.

- Extracted styling, responsive rules and native JavaScript modules from the standalone page.
- Separated level definitions and shared progress, navigation, storage, UI and drawing code.
- Added handoff notes and automated module and browser checks.
- Kept the previous local storage keys and saved-data format. Browser storage is specific to the site's origin.

## Standalone baseline

The backup-v1 branch points to 01154506e86f7016c13b49fffe40607e6f4ad4e6.
