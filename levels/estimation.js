import { appState } from '../js/session.js';
import { TYPES, apparentWidth, exactMils, gradeOf, rangeTol, wormRange } from '../js/core.js';
import { orientInfo } from '../js/models.js';
import { $, ui } from '../js/state.js';
import { showParts } from '../js/stages.js';
import { saveProg } from '../js/storage.js';
import { newTarget } from '../js/targets.js';
import { levelResult } from '../js/progression.js';
import { fmtN, renderStats, saveStats } from '../js/stats.js';

/* ================= Range drill grading ================= */
function checkPractice({item, span, total}) {
  if (!appState.course.pending) return;
  const input = span ? ui.mils : ui.dtype;
  if (!input.value || (span && !(input.valueAsNumber > 0))) {
    ui.result.hidden = false;
    ui.result.textContent = span ? 'Enter a positive mil reading.' : 'Choose a model first.';
    input.focus();
    return;
  }
  const ok = span ? Math.abs(input.valueAsNumber - span) <= 0.25 : input.value === item;
  const answer = span ? item + ' · ' + span + ' mils' : TYPES[item].name;
  const done = appState.prog.practiceDone;
  if (ok) done.push(item);
  const complete = done.length === total;
  const stage = appState.prog.rangeStage;
  (appState.prog.review ||= []).push({stage, summary: answer, notes: ok ? [] :
    ['Your answer was ' + (span ? input.value + ' mils' : TYPES[input.value].name) + '.']});
  showParts($('rangeProgress'),span ? 'Measurements' : 'Models',done.length,total);
  $('estGo').disabled = true;
  if (complete) {
    appState.prog.practiceDone = [];
    levelResult(true, '');
  } else {
    appState.course.pending = false;
    saveProg();
  }
  if (ok && !span) {
    const target = appState.target, course = appState.course;
    ui.result.hidden = true;
    $('modelCorrect').textContent = '✓ Correct · ' + answer;
    $('modelCorrect').hidden = false;
    setTimeout(() => {
      if (appState.course === course && appState.target === target) newTarget();
    }, 850);
    return;
  }
  ui.result.hidden = false;
  ui.result.innerHTML = '<div class="big"></div><button type="button" id="nextBtn" class="primary"></button>';
  ui.result.firstChild.textContent = (ok ? 'Correct. ' : 'Try again. Correct answer: ') + answer;
  $('nextBtn').textContent = complete ? 'Continue To Stage 1.' + (stage + 2) : span ? 'Next Reading' : 'Next Model';
  $('nextBtn').addEventListener('click', newTarget);
}

function checkEstimate() {
  if (appState.target.practice) return checkPractice(appState.target.practice);
  const typeKey = ui.dtype.value, dimKey = ui.dim.value, M = parseFloat(ui.mils.value), U = parseFloat(ui.rng.value);
  if (!typeKey || !dimKey || !(M > 0) || !(U > 0)) {
    ui.result.hidden = false;
    ui.result.innerHTML = `<div class="big">Enter all four: target type, the dimension you measured, your mil reading, and your computed range.</div>`;
    return;
  }
  const CT = TYPES[typeKey], W = CT[{ length: 'L', width: 'W', height: 'H' }[dimKey]];
  if (W == null) { ui.result.hidden = false; ui.result.innerHTML = `<div class="big">The size card has no ${dimKey} for an infantry squad. The listed height is for a standing person.</div>`; return; }
  const TT = TYPES[appState.target.type], T = appState.target.R, err = Math.abs(U - T) / T, rawGrade = gradeOf(err, T);
  const failed = appState.course?.n === 1 && appState.course.prev.band === 0 && rawGrade !== 'GO';
  const grade = failed ? 'FAIL' : rawGrade;
  const delta = Math.abs(U-T), allowed = rangeTol(T);
  const feedback = failed
    ? 'Standard: within 7% or 50 m, whichever is greater (±' + fmtN(allowed,1) + ' m).<br>' +
      'You were ' + fmtN(delta,1) + ' m ' + (U<T?'short':'long') + ' (' + (100*err).toFixed(1) +
      '%), ' + (delta-allowed<0.1?'less than 0.1':fmtN(delta-allowed,1)) + ' m outside the limit.'
    : 'Off by ' + fmtN(delta) + ' m (' + (100*err).toFixed(1) + '%) · allowed ' + fmtN(Math.round(allowed)) + ' m';
  const o = orientInfo(appState.target), A = apparentWidth(appState.target.type, appState.target.psi);
  const measured = dimKey === 'height' || A == null ? TT.H : A;
  const expected = wormRange(W, M), trueM = exactMils(measured, T), secs = (performance.now() - appState.targetStart) / 1000;
  const idOK = typeKey === appState.target.type, dimOK = o.fits.includes(dimKey), bias = Math.abs(W - measured) / measured;
  const arithOK = Math.abs(U - expected) / expected <= 0.03, readErr = Math.abs(M - trueM) / trueM;
  const cls = grade === 'GO' ? 'go' : grade === 'MARGINAL' ? 'marg' : 'nogo';
  const li = (st, txt) => `<li><span class="${st}">${st === 'ok' ? '✓' : st === 'warn' ? '!' : '✗'}</span><span>${txt}</span></li>`;
  const idTxt = idOK ? `Identified: ${TT.name}.` : `That was a ${TT.name}, not a ${CT.name}. ${bias < 0.10 ? 'Similar size, so the range still came out close.' : 'The wrong size threw off the range.'}`;
  let dimTxt, dimSt;
  if (dimOK) { dimSt = 'ok'; dimTxt = `Dimension fits: the target was ${o.label}.`; }
  else if (appState.target.type === 'inf') { dimSt = 'bad'; dimTxt = 'Against infantry, measure the height of a man (1.8 m).'; }
  else {
    dimSt = bias < 0.10 ? 'warn' : 'bad';
    dimTxt = o.key === 'oblique'
      ? `The vehicle was angled approximately ${o.off}° from broadside, making its apparent ${dimKey} unreliable. Use the vehicle’s height instead for a more accurate range estimate.`
      : `The vehicle was ${o.label}. The selected dimension (${dimKey}) did not match this view.`;
  }
  ui.result.hidden = false;
  ui.result.innerHTML = `
    <div class="verdict"><span class="chip ${cls}">${grade}</span>
      <div class="big">Called <b>${fmtN(failed ? U : Math.round(U / 10) * 10)} m</b> · actual <b>${fmtN(Math.round(T))} m</b><br>
      ${feedback} · ${fmtN(secs)} s</div></div>
    <ul class="checks">
      ${li(idOK ? 'ok' : bias < 0.10 ? 'warn' : 'bad', idTxt)}
      ${li(dimSt, dimTxt)}
      ${li(readErr <= 0.10 ? 'ok' : readErr <= 0.20 ? 'warn' : 'bad', `Mil read ${fmtN(M, 1)} vs true ${fmtN(trueM, 2)} mils for the ${dimKey === 'height' || appState.target.type === 'inf' ? 'height' : 'visible width'} (${(100 * readErr).toFixed(0)}% off).`)}
      ${li(arithOK ? 'ok' : 'bad', arithOK ? 'Math done correctly.' : `Arithmetic: your numbers give ${fmtN(expected)} m, not ${fmtN(U)} m.`)}
    </ul>
    <div class="solution">R = W ÷ m = ${W} ÷ ${fmtN(M, 1)} = ${fmtN(expected / 1000, 2)} km = ${fmtN(expected)} m · expressed ${fmtN(Math.round(expected / 100) * 100)} m</div>
    <button type="button" class="primary" id="nextBtn">Next Target</button>`;
  $('nextBtn').addEventListener('click', newTarget);
  if (!appState.target.scored) {
    appState.target.scored = true;
    appState.stats.n++; if (grade === 'GO') appState.stats.go++; appState.stats.errSum += err; saveStats(); renderStats();
    if (appState.course?.n === 1 && appState.course.pending) {
      const notes = Array.from(ui.result.querySelectorAll('.checks li'), item =>
        item.querySelector('.ok') ? '' : item.textContent.slice(1).trim()).filter(Boolean);
      if (grade !== 'GO') notes.unshift(`Estimated ${fmtN(U)} m. Actual ${fmtN(T)} m. Error ${(100 * err).toFixed(1)}%.`);
      (appState.prog.review ||= []).push({ stage: appState.prog.rangeStage, summary: TT.name + ' · ' + grade, notes });
      if (appState.prog.rangeStage === 2 && grade === 'GO') {
        const count = (appState.prog.rangeCorrect || 0) + 1;
        showParts($('rangeProgress'),'Stage 1.3 · Correct Estimates',count,3);
        if (count < 3) {
          appState.prog.rangeCorrect = count;
          appState.course.pending = false;
          saveProg();
          return;
        }
        appState.prog.rangeCorrect = 0;
      }
      levelResult(grade === 'GO', 'Range estimate outside the accuracy standard.');
    }
  }
}
$('estGo').addEventListener('click', checkEstimate);
['mils', 'rng'].forEach(id => $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); checkEstimate(); } }));
