import { appState } from './session.js';

const NEED = 3, PSTORE = 'cff-trainer-levels-v1', FREE_WINDOW = 300;
const readReview = rows => Array.isArray(rows) ? rows.filter(r => Number.isInteger(r?.stage) && typeof r.summary === 'string' && Array.isArray(r.notes) && r.notes.every(t => typeof t === 'string')) : [];
appState.prog = { rangeVersion: 2, rangeStage: 0, passed: {}, best: {}, streak: {}, all: false };
// Saved progress is validated field by field: anything missing, mistyped or corrupted falls back to empty, so a
// bad save can never stop the app from loading (it just starts that part over).
{ const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  try {
    const p = JSON.parse(localStorage.getItem(PSTORE));
    if (p && typeof p === 'object' && !Array.isArray(p)) appState.prog = {
      rangeVersion: 2,
      rangeStage: p.rangeVersion === 2 ? ([1,2,3,4,5].includes(p.rangeStage) ? p.rangeStage : 0)
        : ([1,2,3].includes(p.rangeStage) ? p.rangeStage + 2 : 0),
      practiceDone: Array.isArray(p.practiceDone) ? [...new Set(p.practiceDone.filter(x => typeof x === 'string'))] : [],
      locationStage: [1, 2, 3].includes(p.locationStage) ? p.locationStage : 0,
      adjustmentStage: [1, 2].includes(p.adjustmentStage) ? p.adjustmentStage : 0,
      polarStage: p.polarStage === 1 || (p.polarStage == null && p.streak?.[4] > 0 && !p.passed?.[4]) ? 1 : 0,
      polarReview: readReview(p.polarReview),
      adjustmentReview: readReview(p.adjustmentReview),
      review: readReview(p.review).map(r => p.rangeVersion === 2 ? r : {...r, stage:r.stage+2}), locationReview: readReview(p.locationReview),
      passed: obj(p.passed), best: obj(p.best), streak: obj(p.streak), all: p.all === true, v: p.v
    };
  } catch (_) {} }
if (!appState.prog.v) {                                      // v2 (6 Nov): Full mission dropped as a level; Linear target moves from 7 to 6
  for (const k of ['passed', 'best', 'streak']) { delete appState.prog[k][6]; if (appState.prog[k][7] != null) { appState.prog[k][6] = appState.prog[k][7]; delete appState.prog[k][7]; } }
  appState.prog.v = 2; try { localStorage.setItem(PSTORE, JSON.stringify(appState.prog)); } catch (_) {}
}
const saveProg = () => { try { localStorage.setItem(PSTORE, JSON.stringify(appState.prog)); } catch (_) {} };

export { FREE_WINDOW, NEED, saveProg };
