import { numberOf, FORMAT } from '../levels/index.js';
import { appState } from './session.js';

import { LEVELS, levelBySlot } from '../levels/index.js';

// Range bands each level cycles through, so a streak can't come from one easy band.
const stageCounts = Object.fromEntries(LEVELS.filter(l => l.stages).map(l => [l.n, l.stages]));
export function levelProgress(n, count = stageOf(n)) {
  const mode = appState.practice ? 'Practice' : appState.prog.all ? 'Developer Mode' : appState.prog.passed[n] ? 'Replay' : '';
  return 'Level ' + numberOf(n) + ' · ' + count + '/' + stageCounts[n] + ' Stages Complete' + (mode ? ' · '+mode : '');
}
export const isMissionLevel = (n=appState.course?.n) => n === 4 || n === 5;
export const firstMissionStage = () => isMissionLevel() && stageOf(appState.course.n) === 0;
const staged = n => !!stageCounts[n];
const stageKey = n => levelBySlot(n).progressKey;
const stageOf = n => appState.prog[stageKey(n)] || 0;
const STAGE_BANDS = [[500, 1000], [1000, 2000], [2000, 3000], [2000, 3000]];
const LV_BANDS = { 7: [[1500, 2300], [2300, 3100]], 6: [[1200, 2200], [2200, 3200]] };

export function showParts(el, label, count, total) {
  el.hidden = false;
  const bar = document.createElement('progress');
  bar.max = total;
  bar.value = count;
  bar.setAttribute('aria-label',label);
  el.replaceChildren(label + ' · ' + count + '/' + total + ' Complete',bar);
}

export function developerRow(level) {
  const {n,name,stages} = level;
  const buttons = Array.from({length:stages || 1}, (_,i) => {
    const label = stages ? numberOf(n) + '.' + (i+1) : 'Start';
    return '<button type="button" ' + (i ? 'data-jump' : 'data-lv') + '="' + n +
      '" data-stage="' + i + '" aria-label="' + name + (stages ? ' Stage ' + label : '') + '">' + label + '</button>';
  });
  return '<span class="num">' + numberOf(n) + '</span><span class="nm">' + name +
    '</span><span class="stageChoices">' + buttons.join('') + '</span>';
}

export { LV_BANDS, STAGE_BANDS, stageCounts, stageKey, stageOf, staged };
