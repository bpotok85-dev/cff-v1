import { appState } from '../js/session.js';
import { $ } from '../js/state.js';
import { newTarget } from '../js/targets.js';
import { stageCounts } from '../js/stages.js';
import { startLevel } from '../js/navigation.js';

function showDebrief(n, defer = false) {
  const body = $('debriefBody'), dialog = $('debrief');
  body.replaceChildren();
  const add = (tag, text, parent = body) => {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  };
  const key = { 1: 'review', 2: 'locationReview', 3: 'adjustmentReview', 4: 'polarReview' }[n];
  const attempts = appState.prog[key] || [];
  $('debriefTitle').textContent = `Level ${n} passed`;
  dialog.querySelector('[value="next"]').textContent = `Start Level ${n + 1}`;
  dialog.dataset.next = n + 1;
  add('p', `All ${stageCounts[n]} stages complete. Level ${n + 1} is unlocked.`);
  Array.from({length: stageCounts[n]}).forEach((_, stage) => {
    const rows = attempts.filter(r => r.stage === stage);
    add('h3', `Stage ${n}.${stage + 1}`);
    if (!rows.length) add('p', 'No saved feedback for this stage.');
    else if (rows.every(r => !r.notes.length)) add('p', 'All checks passed.');
    rows.forEach((row, i) => {
      if (!row.notes.length) return;
      add('p', 'Attempt ' + (i + 1) + ' · ' + row.summary);
      const list = add('ul', '');
      row.notes.forEach(text => add('li', text, list));
    });
  });
  appState.prog[key] = [];
  dialog.returnValue = '';
  if (!defer) dialog.showModal();
  body.scrollTop = 0;
}
$('debrief').addEventListener('close', () => {
  if ($('debrief').returnValue === 'next') startLevel(Number($('debrief').dataset.next));
});
function openStageReview(ok, finalStage) {
  const dialog = $('stageReview');
  const retry = !ok && !!appState.mission?.failedCorrection;
  dialog.dataset.retry = String(retry);
  $('stageReviewTitle').textContent = retry ? 'Correction Review' : 'After Action Review';
  $('reviewClose').hidden = retry;
  $('aarCard').hidden = true;
  dialog.querySelector('footer').before($('aar'));
  $('reviewContinue').textContent = retry ? 'New Target' : finalStage ? 'View Level Debrief' : ok ? 'Next Stage' : 'Retry Stage';
  if (appState.course.n === 4 && !finalStage) {
    $('reviewContinue').textContent = ok ? 'Continue To Stage 4.2' : 'Retry Stage';
    $('reviewClose').hidden = true;
  }
  dialog.dataset.final = String(finalStage);
  dialog.showModal();
  $('aar').scrollTop = 0;
}
function closeStageReview(advance) {
  const dialog = $('stageReview');
  dialog.close();
  $('aarCard').append($('aar'));
  if (dialog.dataset.final === 'true') $('debrief').showModal();
  else if (appState.course?.n === 4) startLevel(4);
  else if (advance || dialog.dataset.retry === 'true') newTarget();
}
$('reviewClose').addEventListener('click', () => closeStageReview(false));
$('reviewContinue').addEventListener('click', () => closeStageReview(true));
$('stageReview').addEventListener('cancel', e => { e.preventDefault(); closeStageReview(false); });

export { openStageReview, showDebrief };
