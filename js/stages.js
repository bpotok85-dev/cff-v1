import { appState } from './session.js';

import { LEVELS } from '../levels/index.js';

// Range bands each level cycles through, so a streak can't come from one easy band.
const stageCounts = Object.fromEntries(LEVELS.filter(l => l.stages).map(l => [l.n, l.stages]));
const staged = n => !!stageCounts[n];
const stageKey = n => LEVELS[n - 1].progressKey;
const stageOf = n => appState.prog[stageKey(n)] || 0;
const STAGE_BANDS = [[500, 1000], [1000, 2000], [2000, 3000], [2000, 3000]];
const LV_BANDS = { 7: [[1500, 2300], [2300, 3100]], 6: [[1200, 2200], [2200, 3200]] };

export { LV_BANDS, STAGE_BANDS, stageCounts, stageKey, stageOf, staged };
