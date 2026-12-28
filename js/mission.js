import { firstMissionStage, isMissionLevel } from './stages.js';
import { appState } from './session.js';
import { AGENCIES, ALT_BASE, H_OBS, MIL, OBS_CS, OBS_NORM, gauss, gridToXY, milToRad, polarToXY, setAgency, tofSec, xyToPolar } from './core.js';
import { $, level, ui } from './state.js';
import { renderReport } from './targets.js';
import { presetPosrep } from './navigation.js';
import { fmtN } from './stats.js';
import { pad4 } from './parser.js';
import { setFirstRoundPrompt } from '../levels/adjustment-ui.js';
import { refreshChips, updatePreview } from '../components/transmission.js';
import { fireAdjust, fireFFE, impact, volley } from './effects.js';
import { finish } from './completion.js';

/* ================= FDC engine ================= */
appState.posrep = null; appState.posrepPending = false;      // observer's reported location, once per session
const callOK = s => { const iF = s.indexOf(` ${appState.FDC_CS} `), sep = s.match(new RegExp(` (THIS IS|DE) ${OBS_NORM} `)); return iF >= 0 && !!sep && sep.index > iF; };
const angleT = (gtAz, otAz) => { let a = Math.abs(gtAz - otAz) % MIL; if (a > MIL / 2) a = MIL - a; return a; };
appState.mission = null; appState.tgtSeq = 2200; appState.actx = null; appState.statusTimer = null;
// Mission timers. Every delayed step of a mission goes through later() (FDC time, scaled by the FDC speed) or
// laterMs() (real time). A timer belongs to the mission that was current when it was set: it leaves the tracked set
// when it fires, clearTimers() cancels every pending one on any reset, and a callback that still fires after its
// mission has been replaced does nothing.
const timers = new Set();
const tempo = () => parseFloat(ui.tempo.value);
function laterMs(fn, ms) {
  const owner = appState.mission, id = setTimeout(() => { timers.delete(id); if (appState.mission === owner) fn(); }, Math.max(0, ms));
  timers.add(id); return id;
}
const later = (fn, sec) => laterMs(fn, Math.max(0, sec) * 1000 / tempo());
function clearTimers() { timers.forEach(clearTimeout); timers.clear(); }
function clock() { const s = Math.max(0, (performance.now() - appState.targetStart) / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`; }
function log(who, text, cls) {
  const el = document.createElement('div'); el.className = 'entry ' + cls;
  el.innerHTML = `<span class="t">${clock()}</span><span class="w"></span><span class="x"></span>`;
  el.children[1].textContent = who; el.children[2].textContent = text;
  ui.log.appendChild(el); ui.log.scrollTop = ui.log.scrollHeight;
  if (appState.mode === 'adj' && cls !== 'obs' && appState.mission?.phase !== 'awaitStart') {
    $('adjustmentFeedback').textContent = text;
    $('adjustmentFeedback').hidden = false;
  }
}
const fdc = text => log(appState.FDC_CS, text, 'fdc');
const sys = text => log('NOTE', text, 'sys');
const coach = text => { if (!isMissionLevel() && level() === 'basic') log('COACH', text, 'coach'); };
function addError(msg) { if (appState.mission && !appState.mission.errors.includes(msg)) appState.mission.errors.push(msg); }
function sayAgain(what, hint) { fdc(`${OBS_CS} DE ${appState.FDC_CS}, SAY AGAIN ${what}, OVER`); addError(`Unclear transmission: ${what.toLowerCase()}`); if (hint) coach(hint); }

function stopMission() { clearTimers(); setFirstRoundPrompt(false); appState.mission = null; ui.log.innerHTML = ''; setStatus('Standing by', false); refreshChips(true); }
function startMission() {
  $('missionGrid').value = $('polarDistance').value = $('polarDirection').value = '';
  setFirstRoundPrompt(false);
  clearTimers(); ui.log.innerHTML = '';
  const a = Math.random() * 2 * Math.PI, mag = 20 + Math.random() * 40;
  appState.mission = { stage: 0, phase: 'call', type: null, method: null, grid: null, mtoBody: null, dir: null, dist: null, vshift: 0, desc: '', dangerClose: false, control: 'WR',
    fuze: 'QUICK', ap: null, met: { x: mag * Math.cos(a), y: mag * Math.sin(a) }, rounds: [], corrections: [], errors: [],
    tgtNo: null, tFirstShot: null, tEnd: null, await: null, inFlight: 0, nextImpact: null, ffeVolleys: 0,
    readbacks: 0, bda: null, ended: false };
  $('aarCard').hidden = true;
  if (isMissionLevel()) appState.agencyKey = 'sc';
  presetPosrep('rc'); presetPosrep('sc');            // no POSREP requirement in any mission
  setAgency(appState.agencyKey);
  for (const label of document.querySelectorAll('[data-example-agency]')) {
    label.textContent = isMissionLevel() ? appState.FDC_CS : AGENCIES.rc.cs;
  }
  renderReport();                                   // the spot report shows the POSREPs as they now stand
  sys(appState.free ? 'Free play: scan for contacts, identify, locate, call for fire.' : 'New target.');
  if (isMissionLevel()) sys(`WARN-O Example Only — SCORPION DE APACHE FIST, ADJUST FIRE ${appState.course.n === 5 ? 'GRID' : 'POLAR'}, OVER`);
  if (appState.course && appState.course.n === 7) {
    const A = appState.target.area, INT = { road: `suppress the assembly area along ${A.road} before it moves out`, rows: 'suppress the attack position before it crosses the line of departure', coil: 'suppress the laagered company before it can disperse', junction: 'suppress the resupply point and stop the refuel' };
    sys(`Intent: ${INT[A.scn]} (at least half the vehicles suppressed).`);
    coach('Decide the shape first. Vehicles laid out along a road or in rows across a front fill a RECTANGLE: send LENGTH BY WIDTH and ATTITUDE (mark the 4 corners on the map as A, B, C, D, in order round the area). Vehicles gathered round a point or in a ring fill a CIRCLE: send RADIUS (mark across it as A and B and halve it). Locate the center either way.');
  }
  if (appState.course && appState.course.n === 6) { const rd = appState.target.trench && appState.target.trench.road; sys(rd ? `Intent: suppress the enemy dug in along ${rd} so the company can open the route.` : 'Intent: suppress the enemy trench line.');
    coach(rd ? `The trench parallels ${rd}. Its attitude is the road's: mark two points on the road on the map (A / B) and read the attitude. Then find the ends: the BMP dug in on each flank marks them.` : 'Find the ends: a BMP-2 is dug in on each flank (Sizes card for the mil relation). Range each end, plot them as A and B on the map, and read the length and attitude.'); coach('A target longer than 200 m is a linear target: locate its center, and add LENGTH and ATTITUDE (grid azimuth of the long axis, nearest 100 mils, under 3200) to the description. Example: INFANTRY PLATOON DUG IN, LENGTH 300, ATTITUDE 1300, OVER'); }
  coach('Identify, measure, estimate range, then call.');
  setStatus(`${appState.FDC_CS} · awaiting your call`, false);
  ui.tx.value = ''; refreshChips(true); updatePreview();
}
function setStatus(text, live) { ui.status.hidden = !text; ui.status.className = 'status' + (live ? ' live' : ''); ui.status.querySelector('span').textContent = text; }
function refreshStatus() {
  if (appState.course?.n === 3 && appState.mission) {
    const m = appState.mission;
    const waiting = m.inFlight > 0 || m.phase === 'process';
    const text = m.phase === 'awaitStart' ? 'Select Fire First Round to enable the fields.' :
      waiting ? 'Submitted · Waiting for the result.' :
      m.phase === 'done' ? 'Attempt finished · Review your result.' : 'Ready · Leave unused fields blank.';
    if ($('workflowState').textContent !== text) $('workflowState').textContent = text;
    $('txSend').disabled = m.phase !== 'adjust' || waiting;
    $('finishAdjustment').disabled = m.phase !== 'adjust' || waiting;
  }
  refreshChips(); if (!ui.tx.value) updatePreview();
  if (!appState.mission || appState.mission.phase === 'done') return;
  const m = appState.mission;
  if (m.phase === 'awaitStart') return setStatus(appState.course?.n === 3 ? '' : 'Ready · Select Fire first round to begin', false);
  if (m.inFlight > 0 && m.nextImpact) {
    if (appState.course?.n === 3) return setStatus('', false);
    const secs = Math.max(0, Math.ceil((m.nextImpact - performance.now()) / 1000));
    if (level() !== 'basic' && !m.splash && !m.reqTof) { setStatus(`${m.phase === 'ffe' ? 'Fire for effect' : 'Adjusting round'} in flight`, true); return; }
    setStatus(`${m.phase === 'ffe' ? 'Fire for effect' : 'Adjusting round'} in flight · impact in ${secs} s`, true);
  } else {
    const txt = { call: appState.posrep ? 'awaiting your call' : appState.posrepPending ? 'awaiting your POSREP grid' : 'awaiting your position report', dc: 'awaiting danger close confirmation', process: 'computing firing data',
      mto: 'awaiting MTO readback', ready: 'ready · awaiting FIRE', adjust: 'awaiting your correction', ffe: 'awaiting repeat or end of mission' }[m.phase] || '';
    setStatus(`${appState.FDC_CS} · ${txt}`, m.phase === 'process');
  }
}
appState.statusTimer = setInterval(refreshStatus, 250);

// Graded against the true height difference with 10 m of tolerance (contour interval is 5 m).
const OP_ALT = ALT_BASE + H_OBS;
const trueVShift = () => (ALT_BASE + appState.target.g) - OP_ALT;
function checkVShift(m, vs) {
  const dh = trueVShift(), need = Math.abs(dh) >= 35, sent = m.vshift, near5 = v => Math.round(v / 5) * 5;
  m.vshiftTrue = dh;
  if (vs && +vs[2] % 5) addError('Express the vertical shift to the nearest 5 m');
  if (need && !vs) {
    addError(`Vertical shift missing: the target is about ${near5(Math.abs(dh))} m ${dh < 0 ? 'below' : 'above'} you`);
    const hideHint = firstMissionStage() && dh < 0;
    if (!hideHint) coach(`The target is 35 m or more ${dh < 0 ? 'below' : 'above'} your ${OP_ALT} m OP. Read its altitude off the map and send ${dh < 0 ? 'DOWN' : 'UP'} the difference, to the nearest 5 m.`);
  }
  else if (vs && (Math.sign(sent) !== Math.sign(dh) || Math.abs(sent - dh) > 10)) addError(`Vertical shift ${vs[1]} ${vs[2]}: the target is about ${near5(Math.abs(dh))} m ${dh < 0 ? 'below' : 'above'} you`);
}
function readback(parts, over) {
  const m = appState.mission;
  if (!over) addError('Transmissions that need a reply end with OVER');
  fdc(`${m.readbacks === 0 ? `${OBS_CS} DE ${appState.FDC_CS}, ` : ''}${parts.join(', ')}, OUT`);
  m.readbacks++;
}

function processMission() {
  const m = appState.mission;
  const o = appState.posrep || { x: 0, y: 0 }, q = polarToXY(m.dir || 0, m.dist || 0);
  const C = m.method === 'GRID' ? gridToXY(m.grid) : { x: o.x + q.x, y: o.y + q.y };
  m.called = C; m.ap = { x: C.x, y: C.y };
  const gt = Math.hypot(C.x - appState.GUN.x, C.y - appState.GUN.y);
  if (gt > appState.M81.max || gt < appState.M81.min) {
    fdc(`${OBS_CS} DE ${appState.FDC_CS}, UNABLE, TARGET OUT OF RANGE FOR ${AGENCIES[appState.agencyKey].name}, OVER`);
    sys(`The called location is ${fmtN(gt)} m from the ${AGENCIES[appState.agencyKey].unit}. ${AGENCIES[appState.agencyKey].label} reaches ${fmtN(appState.M81.min)}–${fmtN(appState.M81.max)} m.`);
    return finish(false);
  }
  if (Math.hypot(C.x, C.y) < 599.5 && !m.dangerClose) {   // 599.5: a call of exactly 600 m is not danger close (avoids float rounding)
    m.phase = 'dc';
    addError('Danger close not announced (target inside 600 m of observer)');
    fdc(`${OBS_CS} DE ${appState.FDC_CS}, TARGET IS WITHIN 600 METERS OF YOUR POSITION, CONFIRM DANGER CLOSE, OVER`);
    coach('Mortars and artillery are danger close inside 600 m. Send DANGER CLOSE, OVER, then creep in with corrections of 100 m or less.');
    return;
  }
  later(sendMTO, 5);
}
function sendMTO() {
  const m = appState.mission;
  const gt = Math.hypot(m.ap.x - appState.GUN.x, m.ap.y - appState.GUN.y);
  m.tof = tofSec(gt);
    const body = `${appState.FDC_CS}, ${appState.M81.tubes} GUNS, HE/${m.fuze === 'VT' ? 'PROX' : m.fuze === 'DELAY' ? 'DELAY' : 'QUICK'} I/E, ${volley(m)} ROUNDS`;
  const o = appState.posrep || { x: 0, y: 0 }, gtAz = xyToPolar(m.ap.x - appState.GUN.x, m.ap.y - appState.GUN.y).az;
  const otAz = m.dir != null ? m.dir : xyToPolar(m.ap.x - o.x, m.ap.y - o.y).az;
  m.angleT = Math.round(angleT(gtAz, otAz) / 10) * 10;
  const atTxt = m.angleT >= 500 ? `, ANGLE T ${pad4(m.angleT)}` : '';
  if (!m.tgtNo) { m.tgtNo = 'AJ' + appState.tgtSeq; appState.tgtSeq = appState.tgtSeq >= 2999 ? 2200 : appState.tgtSeq + 1; }   // target block AJ 2200–2999, assigned in the MTO
  const tofTxt = m.reqTof || AGENCIES[appState.agencyKey].highAngle ? `, TIME OF FLIGHT ${m.tof}` : '';   // high-angle fire: TOF sent automatically (3-20)
  m.mtoBody = `${body}, TGT# ${m.tgtNo}${atTxt}${tofTxt}`;
  fdc(`${OBS_CS} DE ${appState.FDC_CS}, MESSAGE TO OBSERVER, ${m.mtoBody}, OVER`);
  if (m.angleT >= 500 && !m.dev && !m.pre) coach(`Angle T is ${m.angleT} mils. Read it back, and expect range dispersion to show up as deviation on your OT line.`);
  m.phase = 'mto';
  if (!m.dev && !m.pre) coach('Read back the message to observer, ending with OUT.');
}
function mtoReadback(s) {
  const m = appState.mission, flat = s.replace(/\s/g, '');
  const otd = m.method === 'GRID' ? s.match(/ DIRECTION (\d+) /) : null;
  if (otd) {
    if (+otd[1] > 6399) return sayAgain('DIRECTION', 'Direction runs 0000 to 6399 mils.');
    m.dir = +otd[1]; if (m.dir % 10) addError('Express OT direction to the nearest 10 mils');
    fdc(`DIRECTION ${pad4(m.dir)}, OUT`);
    if (!flat.includes(m.tgtNo)) return;                    // direction sent on its own; still waiting for the readback
  }
  if (!flat.includes(m.tgtNo)) addError('MTO readback missing the target number');
  if (!/ OUT /.test(s)) addError('End the MTO readback with OUT');
  if (m.angleT >= 500) { const at = s.match(/ ANGLE T (\d+) /); if (!at || Math.abs(+at[1] - m.angleT) > 10) addError(`MTO readback missing angle T (${m.angleT} mils)`); }
  if (m.control === 'AMC') { later(() => { fdc(`${OBS_CS} DE ${appState.FDC_CS}, READY, OVER`); m.phase = 'ready'; }, 3); m.phase = 'process'; return; }
  m.phase = 'process';
  later(m.type === 'FFE' ? fireFFE : fireAdjust, 3);
}

// Observer corrections are applied along the OBSERVER-TARGET line: RIGHT/LEFT perpendicular to it,
// ADD/DROP along it (away from / toward the observer). Dispersion, by contrast, falls along the GUN-TARGET line.
function applyOTCorrection(ap, dir, lat, rg) {
  const t = milToRad(dir);
  return { x: ap.x + lat * Math.cos(t) + rg * Math.sin(t), y: ap.y - lat * Math.sin(t) + rg * Math.cos(t) };
}
function aimPoint(ap, latGT = 0, rngGT = 0) {
  const m = appState.mission, gx = ap.x - appState.GUN.x, gy = ap.y - appState.GUN.y, R = Math.hypot(gx, gy);
  const ux = gx / R, uy = gy / R, rx = uy, ry = -ux;
  const disp = !(m.dev && m.noDisp);
  const dR = disp ? gauss() * appState.M81.rangePE(R) / 0.6745 : 0, dD = (disp ? gauss() * appState.M81.defPE(R) / 0.6745 : 0) + latGT;
  return { x: ap.x + m.met.x + ux * (dR + rngGT) + rx * dD, y: ap.y + m.met.y + uy * (dR + rngGT) + ry * dD };
}
function schedule(points, kind, onDone) {
  const m = appState.mission, gt = Math.hypot(m.ap.x - appState.GUN.x, m.ap.y - appState.GUN.y), tof = tofSec(gt);
  const flightSpeed = appState.course?.n === 3 ? 2 : 1;
  const travel = tof / flightSpeed;
  fdc(`TGT# ${m.tgtNo}, SHOT, OVER`); m.await = m.dev || m.pre ? null : 'SHOT';
  if (!m.tFirstShot) m.tFirstShot = performance.now();
  m.inFlight += points.length;
  m.nextImpact = performance.now() + travel * 1000 / tempo();
  if (m.splash) later(() => { if (m.await === 'SHOT') addError('Did not acknowledge SHOT'); fdc('SPLASH, OUT'); }, (tof - 5) / flightSpeed);   // the observer is not required to acknowledge splash (MCWP 3-23)
  let last = 0;
  points.forEach(p => {
    last = Math.max(last, travel + p.dt);
    later(() => impact(p, kind), travel + p.dt);
  });
  if (onDone) later(onDone, last + 2);
}

export { addError, aimPoint, angleT, applyOTCorrection, callOK, checkVShift, clearTimers, coach, fdc, later, laterMs, log, mtoReadback, processMission, readback, refreshStatus, sayAgain, schedule, sendMTO, setStatus, startMission, stopMission, sys, tempo, timers, trueVShift };
