import { appState } from '../js/session.js';
import { AGENCIES, MIL, OBS_CS, TYPES, elOf, milToRad, polarToXY } from '../js/core.js';
import { $, ui, view } from '../js/state.js';
import { newTarget, renderReport } from '../js/targets.js';
import { setView, setZoom } from '../components/viewport.js';
import { pad4 } from '../js/parser.js';
import { later, log, refreshStatus, sendMTO, startMission, sys, trueVShift } from '../js/mission.js';
import { refreshChips, submitTx, updatePreview } from '../components/transmission.js';
import { fireAdjust } from '../js/effects.js';

const adjustmentFields = ['Left', 'Right', 'Add', 'Drop'].map(name => {
  const cell = document.createElement('div'), button = document.createElement('button'), field = document.createElement('input');
  button.type = 'button';
  button.textContent = name;
  field.name = name;
  field.inputMode = 'numeric';
  field.placeholder = 'm';
  field.autocomplete = 'off';
  field.setAttribute('aria-label', name + ' (meters)');
  button.addEventListener('click', () => field.select());
  field.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); sendAdjustment(false); }
  });
  cell.append(button, field);
  $('adjustmentInputs').append(cell);
  return field;
});
function sendAdjustment(finish) {
  if (appState.mode !== 'adj' || appState.mission?.phase !== 'adjust') return;
  const warn = text => {
    $('adjustmentFeedback').textContent = text;
    $('adjustmentFeedback').hidden = false;
  };
  if (appState.mission.inFlight) return warn('Wait for the current round to finish.');
  const values = adjustmentFields.map(field => field.value.trim());
  const invalid = values.findIndex(v => v && (!/^\d+$/.test(v) || !Number.isSafeInteger(+v) || +v < 1));
  if (invalid >= 0) {
    adjustmentFields[invalid].select();
    return warn('Enter positive whole numbers. Leave unused boxes blank.');
  }
  if ((values[0] && values[1]) || (values[2] && values[3])) return warn('Choose only one direction in each pair.');
  const parts = adjustmentFields.flatMap((field, i) => values[i] ? [field.name.toUpperCase() + ' ' + Number(values[i])] : []);
  if (finish) parts.push('FIRE FOR EFFECT');
  if (!parts.length) return warn('Enter a correction before selecting Send.');
  const previousCount = appState.mission.corrections.length;
  submitTx(parts.join(', ') + ', OVER');
  if (appState.mission.corrections.length > previousCount || appState.mission.phase === 'done' || appState.mission.inFlight) {
    adjustmentFields.forEach(field => field.value = '');
  }
}
$('finishAdjustment').addEventListener('click', () => sendAdjustment(true));
function setFirstRoundPrompt(waiting) {
  $('finishAdjustment').disabled = false;
  $('finishAdjustment').hidden = waiting || appState.mode !== 'adj';
  $('adjustmentInputs').querySelectorAll('button,input').forEach(control => { control.disabled = waiting; });
  $('firstRound').hidden = !waiting;
  $('txSend').disabled = waiting;
  ui.tx.disabled = waiting;
}
/* ================= Pre-set mission (Level 3) ================= */
// Level 3 uses the same standard difficulty profile across all stages.
function startPresetMission() {
  setZoom('full');
  adjustmentFields.forEach(field => field.value = '');
  $('adjustmentFeedback').hidden = true;
  const pre = true;
  appState.agencyKey = appState.course.agency;
  startMission(); ui.log.innerHTML = '';
  const m = appState.mission;
  Object.assign(m, { dev: false, pre, judge: pre, clean: true, noDisp: false, stage: 3, type: 'ADJUST', method: 'POLAR', idOK: true, desc: TYPES[appState.target.type].name, splash: true, control: 'WR',
    dir: Math.round(appState.target.az / 10) * 10 % MIL, dist: Math.max(100, Math.round(appState.target.R / 100) * 100) });
  // Built-in miss, applied to where the rounds land (the called data stays correct):
  // Keep the existing profile across all four stages.
  m.adjustmentLimit = appState.prog.adjustmentStage === 3 ? 1 : null;
  const bracket = appState.target.R <= 1000 ? 100 : appState.target.R <= 2000 ? 200 : 400, otf = Math.max(0.5, appState.target.R / 1000);
  const sg = () => (Math.random() < 0.5 ? -1 : 1);
  let rng = sg() * bracket * (0.75 + Math.random() * 0.5);
  const lat = sg() * Math.max(30, (15 + Math.random() * 25) * otf);
  // Near the weapon's maximum range a short first round would need an ADD the firing unit can't fire:
  // make the built-in miss land over instead, so the bracket closes toward the guns.
  { const o0 = polarToXY(m.dir, m.dist); if (rng < 0 && Math.hypot(o0.x - appState.GUN.x, o0.y - appState.GUN.y) + 1000 > appState.M81.max) rng = -rng; }
  const t = milToRad(m.dir);
  m.met = { x: lat * Math.cos(t) + rng * Math.sin(t), y: -lat * Math.sin(t) + rng * Math.cos(t) };
  m.devMiss = { lat, rng, bracket };
  const o = polarToXY(m.dir, m.dist);
  m.called = { x: o.x, y: o.y }; m.ap = { x: o.x, y: o.y }; m.dangerClose = m.dist < 600;
  renderReport();
  const gt = Math.hypot(o.x - appState.GUN.x, o.y - appState.GUN.y);
  if (gt > appState.M81.max || gt < appState.M81.min) { if (appState.course) appState.course.pending = false; sys(`Target out of range for ${AGENCIES[appState.agencyKey].label}. Drawing another.`); return later(newTarget, 0.2); }
  view.az = appState.target.az; view.el = elOf(appState.target.g, appState.target.R) + 2; setView('bino');     // binoculars on the target
  { const dh = trueVShift(); m.vshiftTrue = dh; m.vshift = Math.abs(dh) >= 35 ? Math.round(dh / 5) * 5 : 0; }
  const vsTxt = m.vshift ? `, ${m.vshift < 0 ? 'down' : 'up'} ${Math.abs(m.vshift)}` : '';
  sys(`Mission set: ${appState.FDC_CS} (${AGENCIES[appState.agencyKey].label}), adjust fire polar, direction ${pad4(m.dir)} grid, distance ${m.dist} m${vsTxt}. Spot each round and send your correction, e.g. LEFT 60, ADD 200. When you judge the adjustment is good, call FIRE FOR EFFECT; that ends the mission and your call is graded.`);
  sendMTO();
  log(OBS_CS, `${m.mtoBody}, OUT`, 'obs');
  m.phase = 'awaitStart';
  $('adjustmentFeedback').hidden = true;
  setFirstRoundPrompt(true);
  refreshStatus();
  ui.tx.value = ''; updatePreview(); refreshChips(true);
}
$('firstRound').addEventListener('click', () => {
  if (appState.mode !== 'adj' || appState.mission?.phase !== 'awaitStart') return;
  appState.mission.phase = 'process';
  setFirstRoundPrompt(false);
  fireAdjust();
  refreshStatus();
  adjustmentFields[0].focus({preventScroll:true});
});

export { sendAdjustment, setFirstRoundPrompt, startPresetMission };
