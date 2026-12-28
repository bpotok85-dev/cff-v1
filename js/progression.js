import { numberOf, FORMAT } from '../levels/index.js';
import { finishPractice, recordIssue } from './study.js';
import { appState } from './session.js';
import { $, level } from './state.js';
import { levelProgress, developerRow, stageCounts, stageKey, stageOf, staged } from './stages.js';
import { selectLevel, newScore, startLevel } from './navigation.js';
import { nextActive, LEVELS, ACTIVE_LEVELS, levelBySlot } from '../levels/index.js';
import { resetProgress, NEED, saveProg, creditLocation } from './storage.js';
import { openStageReview, showDebrief } from '../components/popups.js';
import { notify } from '../components/feedback.js';

function unlocked(n) {
  if (appState.prog.all) return !!levelBySlot(n);
  const index = ACTIVE_LEVELS.findIndex(l => l.n === n);
  return index === 0 || (index > 0 && !!appState.prog.passed[ACTIVE_LEVELS[index - 1].n]);
}
appState.top = 'levels'; appState.course = null; appState.free = null;


function levelResult(ok, why) {
  if (!appState.course || !appState.course.pending) return;
  const reasons = typeof why === 'string' ? [why] : why.reasons, noted = typeof why === 'string' ? [] : why.noted || [];
  appState.course.pending = false;
  const n = appState.course.n;
  const stage = staged(n) ? stageOf(n) : null;
  const s = staged(n) ? stage + Number(ok) : ok ? (appState.prog.streak[n] || 0) + 1 : 0;
  if (!staged(n)) {
    appState.prog.streak[n] = s;
    appState.prog.best[n] = Math.max(appState.prog.best[n] || 0, s);
  }
  let passedNow = false;
  if ((n === 3 || n === 4 || n === 5) && !$('aarCard').hidden) {
    (appState.prog[n === 5 ? "gridReview" : n === 4 ? "polarReview" : "adjustmentReview"] ||= []).push({ stage: stage, summary: ok ? 'Passed' : 'Failed', adjustments:n===3 ? appState.mission.corrections.length : undefined, checks:{'Stage attempts passed':ok}, notes: ok ? noted : reasons });
  }
  if (!ok && why !== 'Target skipped before it was finished.') {
    recordIssue(n === 1 ? 'Estimate outside the standard' : n === 2 ? 'Grid response outside the standard' :
      appState.mission?.firstFault ? 'Entry needs review' : 'Stage completion standard missed');
  }
  if (ok && appState.practice) {
    if (n !== 2 || stage !== 0) finishPractice();
    return;
  }
  const stageDone = staged(n) && ok;
  const finalStage = stageDone && stage === stageCounts[n] - 1;
  if (stageDone) {
    appState.prog[stageKey(n)] = finalStage ? 0 : stage + 1;
    appState.prog.streak[n] = 0;
  }
  if ((staged(n) ? finalStage : s >= NEED) && !appState.prog.passed[n]) { appState.prog.passed[n] = { at: Date.now(), diff: level() }; passedNow = true; }
  if (finalStage) showDebrief(n, n >= 3 && !$('aarCard').hidden);
  saveProg(); renderLevelBar(); renderLevelList();
  if (n === 2) document.querySelectorAll('.locationCount').forEach(el => el.textContent = levelProgress(n,s));
  if ([3,4,5].includes(n)) $('missionProgress').textContent = levelProgress(n,s);
  if (stageDone && (n === 4 || n === 5) && stage === 0 && appState.mission?.effectsReviewed) return startLevel(n);
  if (n === 1 || n === 2) return;
  // Keep the verdict on screen in the after-action review, not only in the toast that times out.
  const aar = $('aar');
  if (aar && !$('aarCard').hidden && n >= 3) {
    const v = document.createElement('div');
    v.className = 'lvVerdict ' + (ok ? 'ok' : 'bad');
    const rule = n === 3 ? 'Level 4 counts a mission when every correction is right the first time and you call fire for effect when the adjustment is good.'
      : n >= 6 ? `Level ${numberOf(n)} counts a mission when the intent is met, the target's size and shape are within limits, and danger close is handled. Format and rounding slips are listed but don't fail it.`
      : `Level ${numberOf(n)} counts a mission only with effect on the target and no procedural errors.`;
    const list = a => `<ul>${a.map(r => `<li>${r}</li>`).join('')}</ul>`;
    v.innerHTML = staged(n)
      ? (ok ? `<b>Stage ${numberOf(n)}.${stage + 1} passed</b>` : `<b>Retry Stage ${numberOf(n)}.${stage + 1}</b> ${list(reasons)}`)
      : (ok
      ? `<b>Counts toward Level ${numberOf(n)}</b> · ${appState.prog.passed[n] && !passedNow ? `level already passed, current run ${s}` : `${Math.min(s, NEED)} of ${NEED} in a row`}`
      : `<b>Doesn't count toward Level ${numberOf(n)}</b> · streak reset to 0. ${reasons.length > 1 ? 'Reasons:' : 'Reason:'}${list(reasons)}`)
      + (noted.length ? `<div class="dim">Noted, not counted against you at this level:</div>${list(noted.map(x => x + '.'))}` : '')
      + `<span class="dim">${rule}</span>`;
    aar.prepend(v);
    if (staged(n)) { openStageReview(ok, finalStage); return; }
    v.scrollIntoView({ block: 'nearest' });
  }
  if (finalStage) return;
  if (passedNow) { notify(`Level ${numberOf(n)} passed`, nextActive(n) ? `Level ${numberOf(nextActive(n).n)}, ${nextActive(n).name}, is unlocked. Open the level list to start it.` : 'Every level passed.'); showList(true); }
  else if (stageDone) notify(`Stage ${numberOf(n)}.${stage + 1} passed`, `Select Next target to start Stage ${numberOf(n)}.${stageOf(n) + 1}.`);
  else if (staged(n)) notify(`Try Stage ${numberOf(n)}.${stageOf(n) + 1} again`, `Credit kept in ${creditLocation()}.`, 'warn');
  else if (ok) notify('Counts toward the streak', `${s} of ${NEED} in a row.${noted.length ? ` ${noted.length} minor slip${noted.length > 1 ? 's' : ''} noted in the review.` : ''}`);
  else notify(`Doesn't count · Level ${numberOf(n)} streak reset`, reasons.join(' ') + (n >= 3 && !$('aarCard').hidden ? ' Details in the after-action review.' : ''), 'warn', true);
}
function pips(s, unit = 'in a row', total = NEED) { let h = ''; for (let i = 0; i < total; i++) h += `<i class="${i < s ? 'on' : ''}"></i>`; return `<span class="pips" aria-label="${s} of ${total} ${unit}">${h}</span>`; }
function renderLevelBar() {
  const el = $('levelBar');
  const slot = appState.course?.n;
  if (slot === 2) document.querySelectorAll('.locationCount').forEach(node => node.textContent = levelProgress(slot));
  if ([3,4,5].includes(slot)) $('missionProgress').textContent = levelProgress(slot);
  if (staged(appState.course?.n)) { el.hidden = true; el.replaceChildren(); return; }
  if (appState.course) {
    const L = levelBySlot(appState.course.n), s = appState.prog.streak[appState.course.n] || 0;
    el.hidden = false;
    el.innerHTML = `<b>Level ${numberOf(L.n)} · ${L.name}</b>${pips(Math.min(s, NEED))}<span>${Math.min(s, NEED)}/${NEED} in a row</span>${appState.prog.passed[L.n] ? '<span class="ok">Passed</span>' : ''}<span class="rule">${L.rule}</span><button type="button" data-act="list">All Levels</button>`;
  } else if (appState.free) {
    const f = appState.free.score, avg = f.shotN ? Math.round(f.shotSum / f.shotN) : null;
    el.hidden = false;
    el.innerHTML = `<b>Free Play</b><span class="score"><span>Engaged</span>${f.engaged} <span>Suppressed</span>${f.sup} <span>Neutralized</span>${f.neut} <span>Destroyed</span>${f.des} <span>Displaced</span>${f.missed} <span>Rounds</span>${f.rounds} <span>Avg to SHOT</span>${avg == null ? '—' : avg + ' s'} <span>Errors</span>${f.errors}</span><button type="button" data-act="freeReset">Reset Score</button>`;
  } else { el.hidden = true; el.innerHTML = ''; }
}
$('levelBar').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.act === 'list') showList($('levelsCard').hidden);
  if (b.dataset.act === 'freeReset') { appState.free.score = newScore(); renderLevelBar(); }
});
function renderLevelList() {
  $('levelsCard').querySelector('.hint').hidden = appState.prog.all;
  $('lvReset').hidden = appState.prog.all;
  const ol = $('lvList'); ol.innerHTML = '';
  for (const L of appState.prog.all ? LEVELS : ACTIVE_LEVELS) {
    const li = document.createElement('li'), open = unlocked(L.n), P = appState.prog.passed[L.n];
    li.className = (open ? '' : 'locked') + (appState.course && appState.course.n === L.n ? ' cur' : '');
    if (appState.prog.all) {
      li.classList.add('devRow');
      li.innerHTML = developerRow(L);
      ol.appendChild(li);
      continue;
    }
    const st = P ? `<span class="st ok">Complete</span>` : open && staged(L.n) ? `<span class="st">${stageOf(L.n)} of ${stageCounts[L.n]} stages completed</span>` : open ? `<span class="st">Best streak ${appState.prog.best[L.n] || 0} of ${NEED}</span>` : `<span class="st">Locked · pass Level ${numberOf(L.n) - 1}</span>`;
    li.innerHTML = `<span class="num">${numberOf(L.n)}</span><span class="nm">${L.name}${staged(L.n) && !P ? ` · Stage ${numberOf(L.n)}.${stageOf(L.n) + 1}` : ''}${st}</span><button type="button" data-lv="${L.n}" ${open ? '' : 'disabled'}>${appState.course && appState.course.n === L.n ? 'Restart' : 'Start'}</button><span class="rl">${L.rule}</span>`;
    ol.appendChild(li);
  }
}
$('lvList').addEventListener('click', selectLevel);
$('lvReset').addEventListener('click', () => { resetProgress(); startLevel(1); });
function showList(on) { $('levelsCard').hidden = !on || appState.top !== 'levels'; if (on) renderLevelList(); }

export { levelResult, renderLevelBar, renderLevelList, showList, unlocked };
