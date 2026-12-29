import { studentKey } from './learning.js';
import { appState } from './session.js';
import { levelBySlot } from '../levels/index.js';
const validStage = (n, value) => Number.isInteger(value) && value >= 0 && value < levelBySlot(n).stages ? value : 0;

const NEED = 3, PSTORE = studentKey('cff-trainer-levels-v1'), FREE_WINDOW = 300;
let readBlocked = false;
let writeFailed = false;
function warn(message) {
  for (const box of document.querySelectorAll('.saveWarning:not(#prefWarning)')) {
    box.textContent = message;
    box.hidden = !message;
  }
}
function storeProgress(progress) {
  if (readBlocked) return;
  try {
    localStorage.setItem(PSTORE, JSON.stringify(progress));
    if (writeFailed) warn('');
    writeFailed = false;
  } catch {
    writeFailed = true;
    warn('Progress could not be saved. Keep this tab open. Reloading may lose recent work.');
  }
}
export function creditLocation() {
  return appState.practice || appState.prog.all || readBlocked || writeFailed ? 'this session' : 'this browser';
}
const readReview = rows => Array.isArray(rows) ? rows.filter(r => Number.isInteger(r?.stage) && typeof r.summary === 'string' && Array.isArray(r.notes) && r.notes.every(t => typeof t === 'string')) : [];
appState.prog = { locationVersion: 2, rangeVersion: 2, rangeStage: 0, passed: {}, best: {}, streak: {}, all: false };
// Saved progress is validated field by field: anything missing, mistyped or corrupted falls back to empty, so a
// bad save can never stop the app from loading (it just starts that part over).
{ const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  try {
    const raw = localStorage.getItem(PSTORE);
    const p = JSON.parse(raw);
    if (raw !== null && (!p || typeof p !== 'object' || Array.isArray(p))) throw new Error('Invalid save');
    if (p && typeof p === 'object' && !Array.isArray(p)) appState.prog = {
      rangeVersion: 2,
      formattingVersion: p.formattingVersion,
      formatStage: validStage(8,p.formatStage),
      messagePart: Number.isInteger(p.messagePart) && p.messagePart >= 0 && p.messagePart <= 4 ? p.messagePart : 0,
      messageIssues: Array.from({length:4}, (_,i) => {
        const value = p.messageIssues?.[i];
        return Number.isSafeInteger(value) && value > 0 ? value : 0;
      }),
      messageRetries: Number.isSafeInteger(p.messageRetries) && p.messageRetries > 0 ? p.messageRetries : 0,
      rangeStage: p.rangeVersion === 2 ? validStage(1, p.rangeStage)
        : ([1,2,3].includes(p.rangeStage) ? p.rangeStage + 2 : 0),
      rangeCorrect: [1,2].includes(p.rangeCorrect) && p.rangeVersion === 2 && p.rangeStage === 2 ? p.rangeCorrect : 0,
      practiceDone: Array.isArray(p.practiceDone) ? [...new Set(p.practiceDone.filter(x => typeof x === 'string'))] : [],
      locationsDone: Array.isArray(p.locationsDone) ? [...new Set(p.locationsDone.filter(id => [0,1,2].includes(id)))].slice(0,2) : [],
      currentSite: p.currentSite,
      locationVersion: 2,
      locationStage: p.locationVersion === 2 ? validStage(2, p.locationStage)
        : ([1,2,3].includes(p.locationStage) ? p.locationStage + 1 : 0),
      adjustmentStage: validStage(3, p.adjustmentStage),
      polarStage: validStage(4, p.polarStage) || ((p.polarStage == null && p.streak?.[4] > 0 && !p.passed?.[4]) ? 1 : 0),
      polarReview: readReview(p.polarReview),
      gridStage: validStage(5, p.gridStage) || ((p.gridStage == null && [1,2].includes(p.streak?.[5]) && !p.passed?.[5]) ? 1 : 0),
      gridReview: readReview(p.gridReview),
      adjustmentReview: readReview(p.adjustmentReview),
      review: readReview(p.review).map(r => p.rangeVersion === 2 ? r : {...r, stage:r.stage+2}), locationReview: readReview(p.locationReview).map(r => p.locationVersion === 2 ? r : {...r, stage:r.stage+1}),
      passed: obj(p.passed), best: obj(p.best), streak: obj(p.streak), all: p.all === true, v: p.v
    };
  } catch {
    readBlocked = true;
    warn('Saved progress could not be read. The original save is untouched. New progress lasts only in this tab.');
  }
}
// Old later-level credit does not carry over to the revised sequence.
if (appState.prog.formattingVersion !== 1) {
  const p = appState.prog;
  for (const k of ['passed','best','streak']) for (const n of [3,4,5,8]) delete p[k][n];
  for (const k of ['adjustment','polar','grid','format']) {
    p[k+'Stage'] = 0;
    delete p[k+'Review'];
  }
  p.formattingVersion = 1;
  if (p.v) storeProgress(p);
}
if (!appState.prog.v) {                                      // v2 (6 Nov): Full mission dropped as a level; Linear target moves from 7 to 6
  for (const k of ['passed', 'best', 'streak']) { delete appState.prog[k][6]; if (appState.prog[k][7] != null) { appState.prog[k][6] = appState.prog[k][7]; delete appState.prog[k][7]; } }
  appState.prog.v = 2; storeProgress(appState.prog);
}
// Only the developer preference belongs in the player's save. Each explicit
// stage selection gets a fresh in-memory run, including its own review history.
const player = appState.prog;
function resetDeveloperRun() {
  appState.prog = {all:true, passed:{}, best:{}, streak:{}, rangeStage:0, locationStage:0};
}
if (player.all) resetDeveloperRun();
const saveProg = () => {
  if (appState.prog !== player) return;
  storeProgress(player);
};
function setDeveloperMode(on) {
  appState.prog = player;
  player.all = on;
  saveProg();
  if (on) resetDeveloperRun();
}
function resetProgress() {
  if (player.all) return;
  for (const key of Object.keys(player)) delete player[key];
  Object.assign(player,{formattingVersion:1,v:2,locationVersion:2,rangeVersion:2,rangeStage:0,passed:{},best:{},streak:{},all:false});
  saveProg();
}

export { FREE_WINDOW, NEED, saveProg, resetDeveloperRun, setDeveloperMode, resetProgress };
