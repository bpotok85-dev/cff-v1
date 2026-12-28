import { numberOf, FORMAT } from '../levels/index.js';
import { needsMessages } from '../components/fundamentals.js';
import { rangeStageName } from './range-ui.js';
import { ACTIVE_LEVELS, levelBySlot, nextActive } from '../levels/index.js';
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
  const nextSlot = nextActive(n)?.n;
  dialog.querySelector('[value="close"]').textContent = n === 1 ? 'Return To Review' : 'Close';
  dialog.querySelector('[value="next"]').textContent = !nextSlot ? 'Return Home' : `Start Level ${numberOf(nextSlot)}`;
  if (nextSlot === FORMAT && needsMessages()) dialog.querySelector('[value="next"]').textContent = 'Start Message Fundamentals';
  dialog.dataset.next = nextSlot ?? 'home';
  const developer = appState.prog.all;
  const flagged = attempts.filter(row => row.notes.length).length;
  $('debriefTitle').textContent = 'Level ' + numberOf(n) + (developer ? ' Review' : ' Complete');
  add('p', (developer ? 'Developer Mode' : stageCounts[n] + '/' + stageCounts[n] + ' Stages Complete') +
    ' · ' + (flagged ? flagged + (flagged === 1 ? ' entry' : ' entries') + ' with feedback' : 'No recorded issues'));
  const skills = n === 2 ? ['Terrain association','Direction','Distance'] :
    n === 1 ? ['Identification','Dimension','Measurement','Math','Range'] : ['Stage attempts passed'];
  const rates = [];
  for (const skill of skills) {
    const values = attempts.map(row => row.checks?.[skill]).filter(v => typeof v === 'boolean');
    if (!values.length) continue;
    const hits = values.filter(Boolean).length;
    rates.push({skill,hits,total:values.length,misses:values.length-hits});
  }
  if (rates.length) {
    add('h3','Skill Trends');
    const list = add('ul','');
    for (const {skill,hits,total,misses} of rates) {
      add('li',skill+' · '+Math.round(100*hits/total)+'% correct ('+hits+'/'+total+') · '+misses+' missed',list);
    }
    const distance = rates.find(r => r.skill === 'Distance');
    if (rates.some(r => r.misses) && rates.length > 1) {
      const weakest = rates.slice().sort((a,b) => b.misses/b.total - a.misses/a.total)[0];
      if (weakest.misses >= 2) add('p','Most frequent issue by percentage: '+weakest.skill+'.');
    }
    if (distance?.misses >= 2 && distance.misses / distance.total >= .25)
      add('strong','Distance was outside the standard repeatedly. Recommended sustainment practice: Level 1 · Range Estimation.');
  }
  levelBySlot(n).stageIds.forEach((id, stage) => {
    const history = attempts.filter(row => row.stage === stage);
    if (developer && !history.length) return;
    if (n === 3) {
      const counts = history.filter(row => Number.isInteger(row.adjustments)).map(row => row.adjustments);
      if (counts.length) add('p','Stage 4.'+(stage+1)+' · Adjustments per attempt: '+counts.join(', '));
    }
    const rows = history.filter(row => row.notes.length);
    const name = n === 1 ? rangeStageName(id) : levelBySlot(n).name;
    const heading = numberOf(n) + '.' + (stage+1) + ' · ' + name + ' · Complete';
    if (!rows.length) { add('p',heading); return; }
    const section = add('details','');
    add('summary',heading+' · Review ('+rows.length+')',section);
    for (const row of rows) {
      add('strong',row.summary,section);
      const list = add('ul','',section);
      for (const text of new Set(row.notes)) add('li',text,list);
    }
  });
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
  $('stageReviewTitle').textContent = ok ? 'Stage Passed' : 'Stage Failed';
  $('reviewProgress').textContent = appState.prog.all ? 'Developer Mode' :
    (finalStage ? stageCounts[appState.course.n] : appState.prog[levelBySlot(appState.course.n).progressKey] || 0) +
    '/' + stageCounts[appState.course.n] + ' Stages Complete' + (ok ? '' : ' · Earlier credit retained');
  $('reviewClose').hidden = retry || appState.course.n === 3;
  $('aarCard').hidden = true;
  dialog.querySelector('footer').before($('aar'));
  $('reviewContinue').textContent = retry ? 'New Target' : finalStage ? 'View Level Debrief' : ok ? 'Next Stage' : 'Retry Stage';
  if ([4,5].includes(appState.course.n) && !finalStage) {
    $('reviewContinue').textContent = ok ? `Continue To Stage ${numberOf(appState.course.n)}.2` : 'Retry Stage';
    $('reviewClose').hidden = true;
  }
  dialog.dataset.final = String(finalStage);
  dialog.showModal();
  $('reviewContinue').focus({preventScroll:true});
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
