import { appState } from './session.js';
import { OBS_CS, otFactor, otOffsets } from './core.js';
import { fmtN } from './stats.js';
import { pad4 } from './parser.js';
import { addError, applyOTCorrection, clearTimers, coach, fdc, later, sayAgain, sys } from './mission.js';
import { fireAdjust, fireFFE } from './effects.js';
import { endMission, finish } from './completion.js';

/* ---------- Correction judge (MCWP 3-16.6 ch. 3, successive bracketing) ----------
   Deviation: the corrected point must land within the ECR of where spotting × OT factor would put it
   (no correction under 30 m). Range: ADD/DROP 100, 200, 400 or 800 large enough to bracket; once bracketed,
   split the bracket toward the target; at a 100 m bracket send 50 and FIRE FOR EFFECT.
   Fire for effect is due on effect, inside the HE minimums (30 m deviation, 50 m range) or at the 100 m split. */
const SPOT_RC = 50;                                   // within 50 m of the target in range = range correct
const rSign = rg => Math.abs(rg) < SPOT_RC ? 0 : Math.sign(rg);
function bracketSize(m, curSign) {
  const cs = m.corrections.filter(c => c.spot && !c.ffe && !c.rep);
  const signs = cs.map(c => rSign(c.spot.rng)); signs.push(curSign);
  let bk = null;
  for (let j = 1; j < signs.length; j++) {
    const r = Math.abs(cs[j - 1].rg);
    if (bk == null) { if (r && signs[j] && signs[j - 1] && signs[j] !== signs[j - 1]) bk = r; }
    else if (r) bk = r;                                // after each split the bracket is the size of that split
  }
  return bk;
}
// The doctrinal call for the last round (successive bracketing), used for coaching after the fact.
function idealCall(m) { const keep = m.judge; m.judge = false; const J = judgeCorrection(m, 0, 0, false, ' '); m.judge = keep; return J.ideal; }
function judgeCorrection(m, lat, rg, ffe, s) {
  const adj = m.rounds.filter(r => r.kind === 'adj'), last = adj[adj.length - 1];
  const out = { faults: [], rn: adj.length, ideal: '' }, f = out.faults;
  if (!last) return out;
  const ecr = appState.M81.ecr, q = otOffsets(last, appState.target, m.dir);
  const W = v => `${v > 0 ? 'ADD' : 'DROP'} ${Math.abs(v)}`;
  if (!m.judge) {                                       // Level 3 grades the adjustment only, not radio format
    if (!/ OVER /.test(s)) f.push('End the correction with OVER.');
    if (!s.replace(/\s/g, '').includes(m.tgtNo)) f.push(`Lead with the target number (TGT# ${m.tgtNo}).`);
  }
  // Deviation
  const idealLat = Math.abs(q.lat) < 30 ? 0 : -Math.round(q.lat / 10) * 10;
  const side = q.lat >= 0 ? 'right' : 'left', fix = q.lat >= 0 ? 'LEFT' : 'RIGHT';
  if (lat % 10) f.push('Deviation corrections go to the nearest 10 m.');
  else if (lat && Math.abs(lat) < 30) f.push('No deviation corrections under 30 m.');
  else if (Math.abs(q.lat) > ecr && Math.sign(lat) !== Math.sign(idealLat)) f.push(lat ? `Deviation went the wrong way: the burst was ${side} of the OT line, so the correction is ${fix}.` : `The burst was ${side} of the OT line, outside the ${ecr} m ECR: a ${fix} correction is needed.`);
  else if (Math.abs(lat - idealLat) > ecr) f.push(`Deviation is ${fmtN(Math.abs(lat - idealLat))} m off, more than the ${ecr} m ECR. Correction = spotting in mils × OT factor ${otFactor(m.dist)}.`);
  // Range
  const sp = rSign(q.rng), toward = q.rng > 0 ? -1 : 1, effect = !!appState.target.anyEffect;
  let bk = bracketSize(m, sp); if (bk && Math.abs(q.rng) > bk * 1.25) bk = null;   // round landed outside the bracket: re-bracket
  let ok = null, ffeNeed = false, ffeOK = false, why = '';
  const LADDER = [100, 200, 400, 800];
  const v0 = LADDER.find(v => v >= Math.abs(q.rng)) || 800, v1 = LADDER[Math.min(3, LADDER.indexOf(v0) + 1)];
  if (appState.target.state === 'DESTROYED') { f.push('The target is destroyed: send END OF MISSION with surveillance, not another correction.'); return out; }
  if (effect) { ffeNeed = true; why = appState.target.group ? 'the round had effect on one of the vehicles' : `the round had effect on the target (${appState.target.state.toLowerCase()})`; }
  else if (sp === 0) { ok = [0, 50 * toward]; ffeOK = true; if (Math.abs(q.lat) < 30) { ffeNeed = true; why = 'the round is inside the HE minimum corrections (30 m deviation, 50 m range)'; } }
  else if (bk) { const h = bk / 2; ok = [h * toward]; if (h === 50) { ffeNeed = true; why = 'you have a 100 m bracket: split it with 50 and fire for effect'; } }
  else ok = [v0 * toward, v1 * toward];
  if (m.judge && ok && sp === 0) {
    // Level 3, range correct: whether to move it is the learner's call (graded at the end); only the 100 m steps are checked.
    ok = null;
    if (Math.abs(rg) === 50 && !ffe) f.push('50 m range corrections are only used when entering fire for effect.');
    else if (rg % 100 && Math.abs(rg) !== 50) f.push('Range corrections are multiples of 100 m.');
  }
  if (m.judge && ok && sp !== 0) {
    // Level 3: the size of an ADD/DROP is the learner's decision. Only the direction and the 100 m steps are checked;
    // at a 100 m bracket, splitting with 50 and fire for effect is accepted but not required.
    if (bk === 100) { ffeNeed = false; ffeOK = true; }
    if (!(Math.abs(rg) === 50 && ffe)) ok = null;
    const spot = q.rng > 0 ? 'OVER' : 'SHORT';
    if (Math.abs(rg) === 50 && !ffe) f.push('50 m range corrections are only used when entering fire for effect.');
    else if (rg % 100 && Math.abs(rg) !== 50) f.push('Range corrections are multiples of 100 m.');
    else if (rg && Math.sign(rg) !== toward) f.push(`Range went the wrong way: the burst was ${spot}, so ${toward > 0 ? 'ADD' : 'DROP'}.`);
    else if (!rg && !ffe) f.push(`The burst was ${spot}: a range correction is needed.`);
  }
  if (!m.dangerClose && ok && !ok.includes(rg)) {
    const spot = q.rng > 0 ? 'OVER' : 'SHORT';
    if (Math.abs(rg) === 50 && !ffe) f.push('50 m range corrections are only used when entering fire for effect.');
    else if (rg % 100 && Math.abs(rg) !== 50) f.push('Range corrections are multiples of 100 m.');
    else if (sp === 0) f.push(`The burst was range correct (within ${SPOT_RC} m): no range correction needed${ok[1] ? ` beyond ${W(ok[1])} with fire for effect` : ''}.`);
    else if (rg && Math.sign(rg) !== toward) f.push(`Range went the wrong way: the burst was ${spot}, so ${toward > 0 ? 'ADD' : 'DROP'}.`);
    else if (!rg) f.push(`The burst was ${spot}: a range correction is needed.`);
    else if (bk) f.push(`You have a ${bk} m bracket. Split it toward the target: ${W(ok[0])}.`);
    else if (Math.abs(rg) < v0) f.push(`${W(rg)} won't put the next round on the other side of the target. Pick 100, 200, 400 or 800, large enough to bracket.`);
    else f.push(`${W(rg)} is more than you need to bracket this burst. Use the smallest of 100, 200, 400 or 800 that gets a bracket.`);
  }
  // Where the last round landed, for the end-of-mission evaluation
  const d5 = v => Math.round(Math.abs(v) / 5) * 5;
  out.where = `${d5(q.lat) ? `${d5(q.lat)} m ${q.lat >= 0 ? 'right' : 'left'}` : 'on line'}, ${d5(q.rng) ? `${d5(q.rng)} m ${q.rng >= 0 ? 'over' : 'short'}` : 'range correct'}`;
  out.ffeDue = ffeNeed; out.ffeGood = ffeNeed || ffeOK; out.why = why;
  if (m.judge) {
    // Level 3: deciding that the adjustment is good is the learner's call. It is graded at the end, never prompted,
    // so nothing here may block or explain in a way that gives the answer away.
    const FORMAT = /nearest 10 m|under 30 m|multiples of 100|only used when entering/;
    if (ffe) { out.ffeFaults = f.splice(0); }                                   // the call ends the mission; judged afterwards
    else if (ffeNeed) { const keepF = f.filter(x => FORMAT.test(x)); f.length = 0; f.push(...keepF); }   // over-adjusting: fire it, grade later
  } else if (ffeNeed && !ffe) f.push(`Fire for effect is due: ${why}.`);
  else if (ffe && !ffeNeed && !ffeOK) f.push(m.judge ? 'Too early for fire for effect: the round is not yet close enough to the target in range and deviation.' : bk ? `Too early for fire for effect: the bracket is ${bk} m. Keep splitting until it is 100 m.` : 'Too early for fire for effect: establish a bracket first.');
  const parts = [];
  if (idealLat) parts.push(`${idealLat > 0 ? 'RIGHT' : 'LEFT'} ${Math.abs(idealLat)}`);
  if (ok && ok[0]) parts.push(W(ok[0]));
  if (ffeNeed) parts.push('FIRE FOR EFFECT');
  out.ideal = parts.length ? parts.join(', ') : 'no correction';
  return out;
}

function failAdjustment(m, reason) {
  m.clean = false;
  m.firstFault = reason;
  m.failedCorrection = true;
  clearTimers();
  finish(true);
}
function parseCorrection(s) {
  const m = appState.mission;
  if (m.inFlight > 0) { fdc('WAIT, OUT'); coach('Rounds are still in the air. Watch the burst, then send your correction.'); return; }
  if (/ END OF MISSION /.test(s)) return endMission(s);
  const otd = s.match(/ DIRECTION (\d+) /);
  if (otd && +otd[1] > 6399) return sayAgain('DIRECTION', 'Direction runs 0000 to 6399 mils.');
  if (otd) m.dir = +otd[1];
  const dev = s.match(/ (LEFT|RIGHT) (\d+) /), rng = s.match(/ (ADD|DROP) (\d+) /), ht = s.match(/ (UP|DOWN) (\d+) /);
  const ffe = / FIRE FOR EFFECT /.test(s), rep = / REPEAT /.test(s);
  if (/ CANCEL AT MY COMMAND /.test(s)) { m.control = 'WR'; if (!dev && !rng && !ht && !ffe && !rep) { fdc('CANCEL AT MY COMMAND, OUT'); return; } }
  if (!dev && !rng && !ht && !ffe && !rep) {
    if (otd) { fdc(`DIRECTION ${pad4(m.dir)}, OUT`); return; }
    return sayAgain('CORRECTIONS', 'Example: LEFT 30, DROP 400, OVER · or ADD 50, FIRE FOR EFFECT, OVER · or END OF MISSION.');
  }
  if (m.dir == null) {
    fdc(`${OBS_CS} DE ${appState.FDC_CS}, SEND DIRECTION, OVER`);
    addError('OT direction not sent before the first correction');
    coach('On a grid mission the FDC needs your observer-target direction before it can apply corrections. Send DIRECTION ####, OVER, or put it in front: d 1640 l30 -200.');
    return;
  }
  // Graded corrections: Level 3 blocks a wrong call (it is not fired); Levels 4–6 log it against the attempt.
  if (m.phase === 'adjust' && (m.judge || (appState.course && appState.course.n >= 4))) {
    const latV = dev ? (dev[1] === 'RIGHT' ? 1 : -1) * +dev[2] : 0, rgV = rng ? (rng[1] === 'ADD' ? 1 : -1) * +rng[2] : 0;
    if (m.judge && !ffe && m.adjustmentLimit === 1 && m.corrections.length >= 1) {
      m.limitExceeded = true;
      return failAdjustment(m, 'Stage 4.4 allows one adjustment before FFE. The second adjustment was not fired.');
    }
    const J = judgeCorrection(m, latV, rgV, ffe, s);
    m.lastIdeal = idealCall(m);
    if (J.faults.length) {
      if (m.judge) {
        return failAdjustment(m, J.faults.join(' '));
      }
      J.faults.forEach(f => addError(`Correction after round ${J.rn}: ${f}`));
    } else if (m.judge && ffe) {
      fdc(`${[dev && `${dev[1]} ${dev[2]}`, rng && `${rng[1]} ${rng[2]}`, 'FIRE FOR EFFECT'].filter(Boolean).join(', ')}, OUT`);
      const extra = (J.ffeFaults || []).filter(x => !/^(End the correction|Lead with)/.test(x));
      if (J.ffeGood && !extra.length) {
        m.ffeVerdict = `${m.overMsg ? 'Fire for effect called' : 'Good call.'} Round ${J.rn} landed ${J.where}: ${J.why || 'one more step (ADD/DROP 50) splits the 100 m bracket'}.`;
        sys(`Adjustment complete. ${m.ffeVerdict}`);
      } else if (J.ffeGood) {
        m.ffeVerdict = `The timing was right (round ${J.rn} landed ${J.where}), but the correction sent with fire for effect was wrong: ${extra[0]}`;
        if (m.clean) m.firstFault = m.ffeVerdict;
        m.clean = false; sys(m.ffeVerdict);
      } else {
        m.ffeVerdict = `Fire for effect was called too early. Round ${J.rn} landed ${J.where}, outside the fire-for-effect criteria (inside 30 m deviation and 50 m range, effect on the target, or splitting a 100 m bracket).`;
        if (m.clean) m.firstFault = m.ffeVerdict;
        m.clean = false;
        sys(m.ffeVerdict);
      }
      if (!m.clean) return failAdjustment(m, m.firstFault);
      m.adjDone = true; return finish(true);
    } else if (m.judge && J.ffeDue && !m.overAdjusted) {
      m.overAdjusted = true;
      const msg = `Round ${J.rn} was already good enough for fire for effect (it landed ${J.where}: ${J.why}), but you kept adjusting.`;
      return failAdjustment(m, msg);
    }
  }
  const idx = [dev, rng, ht].filter(Boolean).map(x => x.index);
  if (idx.some((v, i) => i && v < idx[i - 1])) addError('Corrections out of sequence: deviation, then range, then height');
  if (dev && +dev[2] % 10) addError('Round deviation corrections to the nearest 10 m');
  if (appState.course?.n !== 3 && !s.replace(/\s/g, '').includes(m.tgtNo)) addError(`Lead subsequent corrections with the target number (TGT# ${m.tgtNo})`);
  if (m.phase === 'adjust' && dev && +dev[2] < 30) addError('Deviation corrections with HE are at least 30 m');
  // MCWP 3-16.6: range corrections are multiples of 100 m while adjusting; 50 m only when entering fire for effect.
  if (m.phase === 'adjust' && rng && !(ffe && +rng[2] === 50) && (+rng[2] < 100 || +rng[2] % 100)) addError('Range corrections are multiples of 100 m while adjusting; 50 m only when entering fire for effect');
  if (m.phase === 'ffe' && !rep && !ffe) {
    fdc(`${OBS_CS} DE ${appState.FDC_CS}, SAY AGAIN, REPEAT OR END OF MISSION, OVER`);
    coach('After fire for effect, add REPEAT to your corrections to fire again, or send END OF MISSION with BDA.');
    return;
  }
  const lat = dev ? (dev[1] === 'RIGHT' ? 1 : -1) * +dev[2] : 0, rg = rng ? (rng[1] === 'ADD' ? 1 : -1) * +rng[2] : 0;
  if (m.dangerClose && rng && rng[1] === 'DROP' && +rng[2] > 100) addError('Danger close: creep with range corrections of 100 m or less');
  const last = [...m.rounds].reverse().find(r => r.kind === 'adj');
  const spot = last ? otOffsets(last, appState.target, m.dir) : null;
  m.corrections.push({ after: last ? last.n : null, lat, rg, ffe, rep, spot, text: s.trim(), ideal: m.lastIdeal || null });
  m.ap = applyOTCorrection(m.ap, m.dir, lat, rg);
  const parts = otd ? [`DIRECTION ${pad4(m.dir)}`] : [];
  if (dev) parts.push(`${dev[1]} ${dev[2]}`); if (rng) parts.push(`${rng[1]} ${rng[2]}`); if (ht) parts.push(`${ht[1]} ${ht[2]}`);
  if (ffe) parts.push('FIRE FOR EFFECT'); if (rep) parts.push('REPEAT');
  fdc(`${parts.join(', ')}, OUT`);
  m.phase = 'process';
  const gt = Math.hypot(m.ap.x - appState.GUN.x, m.ap.y - appState.GUN.y);
  if (gt > appState.M81.max) { fdc(`${OBS_CS} DE ${appState.FDC_CS}, UNABLE, CORRECTION PUTS TARGET OUT OF RANGE, OVER`); m.phase = 'adjust'; return; }
  const fn = (ffe || (m.ffeVolleys && rep)) ? fireFFE : fireAdjust;
  // At my command stays in effect for every adjusting round and the first volley of fire for effect (MCWP 3-13, 3-14).
  if (m.control === 'AMC' && !(fn === fireFFE && m.ffeVolleys > 0)) {
    m.readyFire = fn;
    later(() => { if (appState.mission === m && m.phase === 'process') { fdc(`${OBS_CS} DE ${appState.FDC_CS}, READY, OVER`); m.phase = 'ready'; } }, 4);
    return;
  }
  later(fn, 4);
}

export { bracketSize, idealCall, judgeCorrection, parseCorrection, rSign };
