import { fullIntroduction, modelDelay } from '../js/preferences.js';
import { creditLocation } from '../js/storage.js';
import { appState } from '../js/session.js';
import { $ } from '../js/state.js';
import { showParts, stageCounts } from '../js/stages.js';
import { levelBySlot } from '../levels/index.js';

const stages = {
  'range/identify': ['Target Identification', 'Recognize each model in the set.',
    'Choose a target type and select Check Answer. Correct answers count once.',
    'Identify all five models. Missed models return later.'],
  'range/measure': ['Binocular Measurement', 'Complete three reference shapes.',
    'Enter the reading for the highlighted edge and select Check Reading.',
    'Complete length, width and height within 0.25 mil each.'],
  'range/repeat': ['Three Estimates', 'Complete three estimates in the first distance band.',
    'Select the type and dimension, enter both readings, then select Check Estimate.',
    'Get three estimates within the standard. A miss keeps your earlier credit.'],
  'range/intermediate': ['Intermediate Estimate', 'Complete one estimate in the next distance band.',
    'Complete the four fields and select Check Estimate.',
    'One estimate within the standard passes this stage.'],
  'range/advanced': ['Longer Estimate', 'Complete one estimate in the longest distance band.',
    'Use the same four fields and select Check Estimate.',
    'One estimate within the standard passes this stage.'],
  'range/independent': ['Independent Estimate', 'Complete the final estimate with fewer cues.',
    'Choose the model yourself and complete the remaining fields.',
    'One estimate within the standard completes Level 1.']
};

export function showRangeStage(index) {
  const {course,prog} = appState;
  const [title,goal,action,pass] = stages[levelBySlot(1).stageIds[index]];
  const label = 'Stage 1.' + (index+1);
  const progress = prog.all ? 'Developer Mode' : prog.passed[1] ? 'Level Complete · Replay' : index + '/' + stageCounts[1] + ' Stages Complete';
  $('drillCard').querySelector('h2').textContent = label + ' · ' + title;
  $('rangeLevel').textContent = 'Level 1 · ' + progress;
  if (course.rangeScreen === index) return;
  course.rangeScreen = index;
  $('introTitle').textContent = 'Level 1 · ' + title;
  $('introStage').textContent = label + ' · ' + progress;
  for (const section of $('levelIntro').querySelectorAll(':scope > div')) section.hidden = section.id !== 'intro1';
  $('rangeGoal').textContent = goal;
  const full = fullIntroduction(levelBySlot(1).stageIds[index],prog.all);
  $('rangeInstructions').open = full;
  $('rangeInstructions').querySelector('summary').textContent = full ? 'What To Do' : 'View Instructions';
  $('rangeIntro').textContent = action + (index === 0 && modelDelay() ? ' Correct answers advance automatically.' : '');
  const started = !prog.all && (prog.review?.some(row => row.stage === index) ||
    (index < 2 && prog.practiceDone?.length) || (index === 2 && prog.rangeCorrect));
  $('levelIntro').querySelector('button').textContent = (started ? 'Resume ' : 'Start ') + label;
  $('rangePass').textContent = pass + (index >= 2 ? ' The limit is 7% or 50 m, whichever is greater.' : '');
  $('levelIntro').showModal();
  $('levelIntro').scrollTop = 0;
}

export function rangeParts(index, count, total) {
  const label = ['Models','Measurements','Correct Estimates'][index];
  const box = $('rangeProgress');
  showParts(box,label,count,total);
  const remaining = total-count;
  if (index === 1) {
    const names = ['Length','Width','Height'].filter(x=>!appState.prog.practiceDone.includes(x.toLowerCase()));
    if (remaining) box.append('Remaining · ' + names.join(', '));
  } else if (remaining) box.append(remaining + ' remaining');
}

export function rangeVerdict(index, passed) {
  const count = index + Number(passed);
  if (!appState.prog.all && !appState.prog.passed[1]) $('rangeLevel').textContent = 'Level 1 · ' + count + '/' + stageCounts[1] + ' Stages Complete';
  const status = document.createElement('p');
  status.className = passed ? 'ok' : 'dim';
  status.textContent = 'Stage 1.' + (index+1) + (passed ? ' Passed' : ' In Progress');
  $('result').prepend(status);
}

export function showRetainedCredit(index) {
  const p = appState.prog;
  const parts = index < 2 ? p.practiceDone.length : index === 2 ? p.rangeCorrect || 0 : 0;
  const total = index === 2 ? 3 : appState.target.practice?.total;
  const retained = parts ? parts + '/' + total + ' complete. Credit kept in ' + creditLocation() + '.' : '';
  const note = document.createElement('p');
  const previous = !p.all && p.passed[1] ? 'Level 1 remains complete.' :
    index && !p.all ? 'Earlier stages remain complete.' : '';
  note.textContent = [previous,retained].filter(Boolean).join(' ') || 'No credit lost. Try again.';
  $('result').querySelector('#nextBtn').before(note);
}

export function rangeReview(body, attempts) {
  const summary = document.createElement('p');
  const flagged = attempts.filter(row=>row.notes.length).length;
  const developer = appState.prog.all;
  summary.textContent = (developer ? 'Developer Mode · ' : stageCounts[1] + '/' + stageCounts[1] + ' Stages Complete · ') +
    (flagged ? flagged + (flagged === 1 ? ' entry' : ' entries') + ' with feedback' : 'No recorded issues');
  body.append(summary);
  levelBySlot(1).stageIds.forEach((id, index) => {
    const history = attempts.filter(row => row.stage === index);
    if (developer && !history.length) return;
    const rows = history.filter(row => row.notes.length);
    const section = document.createElement(rows.length ? 'details' : 'p');
    const heading = document.createElement(rows.length ? 'summary' : 'span');
    heading.textContent = '1.' + (index+1) + ' · ' + stages[id][0] + ' · Complete' +
      (rows.length ? ' · Review (' + rows.length + ')' : '');
    section.append(heading);
    for (const row of rows) {
      const title = document.createElement('strong');
      title.textContent = row.summary;
      const list = document.createElement('ul');
      for (const text of row.notes) {
        const li = document.createElement('li');
        li.textContent = text;
        list.append(li);
      }
      section.append(title,list);
    }
    body.append(section);
  });
}
