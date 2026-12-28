import { rangeReview } from './range-ui.js';
import { ACTIVE_LEVELS, nextActive } from '../levels/index.js';
import { appState } from '../js/session.js';
import { $ } from '../js/state.js';
import { newTarget } from '../js/targets.js';
import { stageCounts } from '../js/stages.js';
import { showHome, startLevel } from '../js/navigation.js';

function showDebrief(n, defer = false) {
  const body = $('debriefBody'), dialog = $('debrief');
  body.replaceChildren();
  const add = (tag, text, parent = body) => {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  };
  const key = { 1: 'review', 2: 'locationReview', 3: 'adjustmentReview', 4: 'polarReview', 5: 'gridReview' }[n];
  const attempts = appState.prog[key] || [];
  $('debriefTitle').textContent = `Level ${n} passed`;
  const nextSlot = nextActive(n)?.n;
  dialog.querySelector('[value="close"]').textContent = n === 1 ? 'Return To Review' : 'Close';
  dialog.querySelector('[value="next"]').textContent = !nextSlot ? 'Return Home' : `Start Level ${nextSlot}`;
  dialog.dataset.next = nextSlot ?? 'home';
  if (n === 1) {
    $('debriefTitle').textContent = appState.prog.all ? 'Level 1 Review' : 'Level 1 Complete';
    rangeReview(body,attempts);
  } else {
    add('p', !nextSlot ? 'All stages complete.' : `All ${stageCounts[n]} stages complete. Level ${nextSlot} is unlocked.`);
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
  }
  if (!nextSlot && !appState.prog.all) {
    const total = ACTIVE_LEVELS.reduce((sum,l)=>sum+l.stages,0);
    const completed = ACTIVE_LEVELS.filter(l=>appState.prog.passed[l.n]).reduce((sum,l)=>sum+l.stages,0);
    add('h3','Course Summary');
    add('p',completed+' of '+total+' stages complete. Return Home for practice and review.');
  }
  appState.prog[key] = [];
  dialog.returnValue = '';
  if (!defer) dialog.showModal();
  body.scrollTop = 0;
}
$('debrief').addEventListener('close', () => {
  if ($('debrief').returnValue !== 'next') return;
  const next = $('debrief').dataset.next;
  if (next === 'home') showHome();
  else startLevel(Number(next));
});
function openStageReview(ok, finalStage) {
  const dialog = $('stageReview');
  const retry = !ok && !!appState.mission?.failedCorrection;
  dialog.dataset.retry = String(retry);
  $('stageReviewTitle').textContent = retry ? 'Correction Review' : 'After Action Review';
  $('reviewClose').hidden = retry || appState.course.n === 3;
  $('aarCard').hidden = true;
  dialog.querySelector('footer').before($('aar'));
  $('reviewContinue').textContent = retry ? 'New Target' : finalStage ? 'View Level Debrief' : ok ? 'Next Stage' : 'Retry Stage';
  if ([4,5].includes(appState.course.n) && !finalStage) {
    $('reviewContinue').textContent = ok ? `Continue To Stage ${appState.course.n}.2` : 'Retry Stage';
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
  else if ([4,5].includes(appState.course?.n)) startLevel(appState.course.n);
  else if (advance || dialog.dataset.retry === 'true' || appState.course?.n === 3) newTarget();
}
$('reviewClose').addEventListener('click', () => closeStageReview(false));
$('reviewContinue').addEventListener('click', () => closeStageReview(true));
$('stageReview').addEventListener('cancel', e => { e.preventDefault(); closeStageReview(false); });

export { openStageReview, showDebrief };
