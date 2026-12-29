import { assess } from '../js/learning.js';
import { numberOf, FORMAT } from '../levels/index.js';
import { firstMissionStage } from './stages.js';
import { appState } from './session.js';
import { $ } from './state.js';
import { LIN_COVER } from '../levels/linear.js';
import { meetsStage41Standard } from '../levels/level-4.js';
import { LEVELS } from '../levels/index.js';
import { levelResult, renderLevelBar } from './progression.js';
import { renderStats, saveStats } from './stats.js';
import { addError, fdc, setStatus } from './mission.js';
import { renderAAR } from '../components/review.js';

function endMission(s) {
  const m = appState.mission;
  const b = s.match(/ (DESTROYED|DAMAGED|SUPPRESSED|NEUTRALIZED|NEUTRALISED|NO EFFECT|MISSED|NEGATIVE EFFECT|CASUALTIES) /);
  m.bda = b ? b[1] : null;
  if (!b) addError('End of mission sent without surveillance (BDA)');
  if (!s.replace(/\s/g, '').includes(m.tgtNo)) addError(`Lead the end of mission with the target number (TGT# ${m.tgtNo})`);
  const extra = s.replace(/TGT#?|TARGET NUMBER|AJ ?\d+/g, ' ').replace(/ (END OF MISSION|OVER|OUT) /g, ' ').replace(/\s+/g, ' ').trim();
  fdc(`END OF MISSION${extra ? ', ' + extra : ''}, OUT`);
  finish(true);
}
// Errors that still fail a Level 6–7 mission when the intent is met: the size and shape of the target (the point of
// those levels) and danger close. Everything else (format, rounding, sequence, acknowledgements) is noted only.
const isCriticalError = e => /^(Danger close|A linear target needs|A rectangular target needs|Attitude is always|Attitude \d+ is more|Length [\d,]+ m is more|Width [\d,]+ m is more|Radius [\d,]+ m is more|Area target:|Linear target:|This area is|This is a linear target)/.test(e);
function intentShortfall() {
  const T = appState.target;
  if (T.linear) return `Intent not met: ${Math.round(100 * T.linear.cover)}% of the trench line was suppressed; ${Math.round(100 * LIN_COVER)}% is needed.`;
  if (T.area) return `Intent not met: ${T.group.filter(e => e.state !== 'INTACT').length} of ${T.group.length} vehicles were suppressed; at least half are needed.`;
  return 'No effect on the target.';
}
function finish(fired) {
  const m = appState.mission;
  m.phase = 'done'; m.tEnd = performance.now(); m.await = null;
  if (appState.mode === 'adj') {
    $('txSend').disabled = $('finishAdjustment').disabled = true;
    $('adjustmentInputs').querySelectorAll('button,input').forEach(control => { control.disabled = true; });
  }
  setStatus(`${appState.FDC_CS} · mission complete`, false);
  if (fired && !m.dev && !appState.prog.all) {
    appState.stats.missions++;
    if (appState.target.state !== 'INTACT') appState.stats.effects++;
    appState.stats.adjSum += m.rounds.filter(r => r.kind === 'adj').length;
    saveStats(); renderStats();
  }
  renderAAR(fired);
  if (appState.free && fired && m.tFirstShot) {
    const f = appState.free.score, st = appState.target.state;
    f.engaged++; f.rounds += m.rounds.length; f.errors += m.errors.length;
    if (st === 'SUPPRESSED') f.sup++; else if (st === 'NEUTRALIZED') f.neut++; else if (st === 'DESTROYED') f.des++;
    const t0 = appState.target.popAt || appState.targetStart; f.shotSum += (m.tFirstShot - t0) / 1000; f.shotN++;
    renderLevelBar();
  }
  if (appState.course && appState.course.n >= 3) {
    const eff = appState.target.state !== 'INTACT', ffeFired = m.rounds.some(r => r.kind === 'ffe');
    let ok, why;
    if (appState.course.n === 3) {
      ok = fired && m.clean && !!m.adjDone;
      why = m.firstFault || 'The mission ended before the adjustment was finished.';
    }
    else if (firstMissionStage()) {
      ok = fired && meetsStage41Standard(m);
      why = { reasons: ok ? [] : [`Stage ${numberOf(appState.course.n)}.1 requires at least 1 of 12 rounds within 50 m in the latest completed volley.`], noted: m.errors.slice() };
    }
    else {
      const want = LEVELS.find(l => l.n === appState.course.n).method || null;
      if (want && m.method && m.method !== want) addError(`Level ${numberOf(appState.course.n)} is a ${want.toLowerCase()} mission; you sent ${m.method.toLowerCase()}`);
      // Levels 6–7 judge the end state: the intent met, with the target's size and shape right and no danger-close
      // fault. Radio-format and rounding slips are listed but not held against the mission. Levels 4–5 count all.
      const lenient = appState.course.n >= 6, held = lenient ? m.errors.filter(isCriticalError) : m.errors.slice(), noted = lenient ? m.errors.filter(e => !isCriticalError(e)) : [];
      const reasons = [];
      if (!fired) reasons.push('The mission ended before rounds were fired.');
      else if (!eff) reasons.push(intentShortfall());
      held.forEach(e => reasons.push(e + '.'));
      ok = fired && eff && !held.length;
      why = { reasons, noted };
    }
    const slot=appState.course.n;
    if ([3,4,5].includes(slot)) {
      const key=slot===3?'adjustmentStage':slot===4?'polarStage':'gridStage';
      const notes=typeof why==='string' ? (ok?[]:[why]) : [...why.reasons,...(why.noted||[])];
      assess(slot,appState.prog[key]||0,ok,{[slot===3?'Adjustment':slot===4?'Polar mission':'Grid mission']:ok},
        notes,appState.targetStart,{
          adjustments:m.corrections.length,
          review:Array.from($('aar').querySelectorAll('tr,li'),row =>
            row.cells ? Array.from(row.cells,c=>c.textContent.trim()).join(' · ') : row.textContent.trim())
        });
    }
    levelResult(ok, why);
  }
}

export { endMission, finish, isCriticalError };
