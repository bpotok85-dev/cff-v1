import { numberOf } from '../levels/index.js';
import { toastDelay } from '../js/preferences.js';
import { firstMissionStage, isMissionLevel } from '../js/stages.js';
import { meetsStage41Standard } from '../levels/level-4.js';
import { finish } from '../js/completion.js';
import { plotSVG } from './review.js';
import { appState } from '../js/session.js';
import { TYPES, otOffsets, xyToPolar } from '../js/core.js';
import { $ } from '../js/state.js';
import { LIN_COVER } from '../levels/linear.js';
import { AREA_NEED } from '../levels/area.js';
import { bracketSize, rSign } from '../js/adjustment.js';

/* ---------- Adjustment notifications ---------- */
let toastTimer = null;
// sticky: stays up until dismissed or the next target (used when a level attempt doesn't count)
function notify(head, text, kind, sticky) {
  const el = $('toast'); $('toastHead').textContent = head; $('toastText').textContent = text;
  el.className = 'toast' + (kind === 'warn' ? ' warn' : ''); el.hidden = false;
  el.dataset.sticky = sticky ? '1' : '';
  clearTimeout(toastTimer);
  const delay = toastDelay();
  if (!sticky && delay) toastTimer = setTimeout(() => { el.hidden = true; }, delay);
}
$('toastClose').addEventListener('click', () => { $('toast').hidden = true; $('toast').dataset.sticky = ''; });
const notifyOn = () => appState.mode === 'cff';   // Level 3: the learner decides when the adjustment is good, so no hints
function checkAdjustment(r) {
  const m = appState.mission;
  if (!notifyOn() || m.phase !== 'adjust') return;
  // Judge the burst along the observer's real line to the target, so the call is the same on polar and grid
  // missions and does not depend on whether an OT direction has been sent yet.
  const otl = xyToPolar(appState.target.x, appState.target.y).az;
  const q = otOffsets(r, appState.target, otl), lat = Math.abs(q.lat), rng = Math.abs(q.rng);
  const sp = m.corrections.filter(c => c.spot).map(c => c.spot.rng);
  const over = sp.some(v => v > 25) || q.rng > 25, short = sp.some(v => v < -25) || q.rng < -25;
  const lastC = m.corrections[m.corrections.length - 1];
  const split = !m.dangerClose && bracketSize(m, rSign(q.rng)) === 100;
  if (appState.target.state === 'DESTROYED') return notify('Target destroyed', `The adjusting round destroyed the target. Send END OF MISSION with surveillance: TGT# ${m.tgtNo}, END OF MISSION, DESTROYED, OVER.`);
  if (appState.target.anyEffect) return notify('Effect on target', `The adjusting round had effect${appState.target.group ? ' on one of the vehicles' : ` (${appState.target.state.toLowerCase()})`}. Send FIRE FOR EFFECT now.`);
  if (lat < 30 && rng < 50) {
    const rn = m.rounds.filter(x => x.kind === 'adj').length, d = v => Math.floor(v / 5) * 5;
    return notify('Fire for effect', `Round ${rn} landed ${d(lat) ? `about ${d(lat)} m ${q.lat >= 0 ? 'right' : 'left'}` : 'on line'} and ${d(rng) ? `${d(rng)} m ${q.rng >= 0 ? 'over' : 'short'}` : 'range correct'}, inside the HE minimum corrections (30 m deviation, 50 m range). No further adjustment needed: send FIRE FOR EFFECT.`);
  }
  if (split) return notify('100 m bracket', 'You have a 100 m bracket. Split it: ADD or DROP 50, FIRE FOR EFFECT, with any final deviation correction.');
}
// Where the last fire-for-effect volley actually centered, measured along the observer's line to the target.
function sheafReport(m) {
  const v = m.rounds.filter(r => r.kind === 'ffe' && r.volley === m.ffeVolleys);
  if (!v.length) return null;
  const otl = m.dir != null ? m.dir : xyToPolar(appState.target.x, appState.target.y).az;
  const c = { x: v.reduce((a, r) => a + r.x, 0) / v.length, y: v.reduce((a, r) => a + r.y, 0) / v.length };
  const q = otOffsets(c, appState.target, otl), d5 = x => Math.round(Math.abs(x) / 5) * 5;
  const inside = v.filter(r => Math.hypot(r.x - appState.target.x, r.y - appState.target.y) <= appState.M81.ecr).length;
  const where = `${d5(q.lat) ? `${d5(q.lat)} m ${q.lat >= 0 ? 'right' : 'left'}` : 'on line'}, ${d5(q.rng) ? `${d5(q.rng)} m ${q.rng >= 0 ? 'over' : 'short'}` : 'range correct'}`;
  const lat = Math.abs(q.lat) >= 10 ? -Math.round(q.lat / 10) * 10 : 0, rg = Math.abs(q.rng) >= 10 ? -Math.round(q.rng / 10) * 10 : 0;
  const fix = [lat ? `${lat > 0 ? 'RIGHT' : 'LEFT'} ${Math.abs(lat)}` : '', rg ? `${rg > 0 ? 'ADD' : 'DROP'} ${Math.abs(rg)}` : ''].filter(Boolean).join(', ');
  return { where, inside, n: v.length, fix, rngOff: Math.abs(q.rng) };
}
function showEffectsReview(m, target) {
  const outcomes = {
    INTACT: ['No Effect', target.group && target.anyEffect
      ? 'Some vehicles were affected, but the group as a whole remains intact.'
      : 'The simulation recorded no effect on the target.'],
    SUPPRESSED: ['Suppressed', 'The target’s activity was temporarily reduced. It may resume once the effects wear off.'],
    NEUTRALIZED: ['Neutralized', 'The target can no longer perform its role in this scenario. It was not classified as destroyed.'],
    DESTROYED: ['Destroyed', 'The simulation recorded the target as permanently out of action.']
  };
  const [title, summary] = outcomes[target.state];
  $('effectsContext').textContent = `Fire For Effect · Volley ${m.ffeVolleys} · ${TYPES[target.type].name}`;
  $('effectsOutcome').textContent = title;
  $('effectsSummary').textContent = summary;
  const standard = $('effectsStandard');
  const levelNo = numberOf(appState.course.n);
  standard.hidden = !firstMissionStage();
  const advance = !standard.hidden && meetsStage41Standard(m);
  if (!standard.hidden) {
    $('effectsOutcome').textContent = advance ? `Stage ${levelNo}.1 Passed` : `Stage ${levelNo}.1 Standard Not Met`;
    $('effectsSummary').textContent = target.state === 'INTACT'
      ? 'Target condition unchanged. This stage is scored on proximity.'
      : 'Target status: ' + title + '. ' + summary;
  }
  const dialog = $('effectsReview');
  dialog.querySelector('button').textContent = advance && appState.practice ? 'Finish Practice' : advance ? `Continue To Stage ${levelNo}.2` : 'Return To Mission';
  dialog.addEventListener('close', () => {
    if (advance && appState.mission === m && appState.course?.pending && m.phase === 'ffe') {
      m.effectsReviewed = true;
      finish(true);
    }
  }, { once: true });
  standard.textContent = advance
    ? (appState.practice ? 'Practice standard met.' : `At least 1 of 12 rounds landed within 50 m. Continue to Stage ${levelNo}.2.`)
    : 'At least 1 of 12 rounds must land within 50 m.';
  const {inside, n, where} = m.sheaf;
  $('effectsCount').textContent = `${inside} of ${n}`;
  $('effectsRadius').textContent = `Latest volley within ${appState.M81.ecr} m`;
  $('effectsCenter').textContent = where;
  $('effectsCall').textContent = 'Unavailable';
  $('effectsPlot').replaceChildren();
  if (m.called) {
    const {lat, rng} = otOffsets(m.called, target, m.dir ?? target.az);
    const lateral = Math.round(Math.abs(lat)), range = Math.round(Math.abs(rng));
    const position = [
      lateral && `${lateral} m ${lat > 0 ? 'right' : 'left'}`,
      range && `${range} m ${rng > 0 ? 'over' : 'short'}`
    ].filter(Boolean).join(', ');
    $('effectsCall').textContent = position
      ? `${Math.round(Math.hypot(lat, rng))} m off (${position})` : 'On target';
    $('effectsPlot').innerHTML = plotSVG(m);
  }
  $('effectsDetails').replaceChildren(...(target.group || []).map((vehicle, i) => {
    const item = document.createElement('li');
    item.textContent = `Vehicle ${i + 1} · ${vehicle.state === 'INTACT' ? 'Intact' : outcomes[vehicle.state][0]}`;
    return item;
  }));
  $('effectsReview').showModal();
}
function checkFFE() {
  const m = appState.mission;
  if (!m) return;
  const st = appState.target.state, S = sheafReport(m);
  if (S) m.sheaf = { ...S, volley: m.ffeVolleys };
  if (isMissionLevel()) {
    if (S && !m.inFlight && m.phase === 'ffe') showEffectsReview(m, appState.target);
    return;
  }
  if (!notifyOn()) return;
  if (st === 'INTACT') {
    const what = appState.target.area ? `the ${({ road: 'assembly area', rows: 'attack position', coil: 'laager', junction: 'resupply point' })[appState.target.area.scn]} (${Math.round(100 * appState.target.area.cover)}% of vehicles suppressed; ${Math.round(100 * AREA_NEED)}% needed)` : appState.target.linear ? `the trench line (${Math.round(100 * appState.target.linear.cover)}% suppressed; ${Math.round(100 * LIN_COVER)}% needed)` : appState.target.type === 'inf' ? 'the squad' : appState.target.group ? 'the convoy (at least 2 of the 3 vehicles)' : `a ${TYPES[appState.target.type].name}`;
    notify('No effect', `The sheaf centered ${S.where}: ${S.inside} of ${S.n} rounds inside the ${appState.M81.ecr} m ECR, not enough for effect on ${what}.${S.rngOff >= 25 ? ' From the OP, rounds this far over or short still look on top of the target; range error is hard to see down the OT line.' : ''} Refine to the nearest 10 m and fire again${S.fix ? `, e.g. TGT# ${m.tgtNo}, ${S.fix}, REPEAT, OVER` : ' with REPEAT'}, or end the mission.`, 'warn');
  } else notify('Effects achieved', `Target ${st.toLowerCase()}${appState.target.area ? ` (${appState.target.group.filter(e => e.state !== 'INTACT').length} of ${appState.target.group.length} vehicles)` : ''}${appState.target.linear ? ` (${Math.round(100 * appState.target.linear.cover)}% of the line)` : ''}${appState.target.group ? ` (vehicles: ${appState.target.group.map(e => e.state.toLowerCase()).join(', ')})` : ''}. The sheaf centered ${S.where} (${S.inside} of ${S.n} rounds inside the ${appState.M81.ecr} m ECR). Send END OF MISSION with surveillance, e.g. TGT# ${m.tgtNo}, END OF MISSION, ${st}, OVER.`);
}
// Effects on a group: each vehicle is judged on the rounds near it; the convoy's state is what at least two of
// the three have (the second-worst), which is what the observer would report. A trench squad is one element.

export { checkAdjustment, checkFFE, notify };
