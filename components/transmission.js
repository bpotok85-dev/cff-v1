import { firstMissionStage, isMissionLevel } from '../js/stages.js';
import { appState } from '../js/session.js';
import { GZD, OBS_CS, SQ, fmtGrid } from '../js/core.js';
import { $, level, ui } from '../js/state.js';
import { radioMode } from '../js/navigation.js';
import { normalize, pad4 } from '../js/parser.js';
import { log, sys } from '../js/mission.js';
import { sendAdjustment } from '../levels/adjustment-ui.js';
import { ensureAudio } from './audio.js';
import { handle } from '../js/calls.js';

/* ================= Input: shorthand, chips, preview ================= */
const WORDS = { af: 'ADJUST FIRE', ffe: 'FIRE FOR EFFECT', p: 'POLAR', pol: 'POLAR', dc: 'DANGER CLOSE', amc: 'AT MY COMMAND',
  rpt: 'REPEAT', eom: 'END OF MISSION', tio: 'TANK IN THE OPEN', sup: 'SUPPRESSED', supp: 'SUPPRESSED',
  des: 'DESTROYED', dest: 'DESTROYED', ne: 'NO EFFECT', o: 'OVER', vt: 'VT', fire: 'FIRE', io: 'IN THE OPEN', di: 'DUG IN', neut: 'NEUTRALIZED', pr: 'POSREP' };
function expandCore(raw) {
  const toks = raw.replace(/\s*\/\s*/g, '/').replace(/,/g, ' ').trim().split(/\s+/).filter(Boolean);
  const segs = []; let free = [];
  const flush = () => { if (free.length) { segs.push(free.join(' ').toUpperCase()); free = []; } };
  const push = t => { flush(); segs.push(t); };
  const isNum = t => /^\d+$/.test(t || '');
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i], lt = t.toLowerCase(); let mm;
    if (lt === 'rb') push(appState.mission && appState.mission.mtoBody ? appState.mission.mtoBody : 'READ BACK');
    else if (WORDS[lt]) push(WORDS[lt]);
    else if (lt === 'g' || lt === 'grid') {
      let dg = '', j = i + 1;
      while (j < toks.length && isNum(toks[j]) && (dg + toks[j]).length <= 10) dg += toks[j++];
      if (dg) { push(`GRID ${GZD} ${SQ} ` + (dg.length % 2 ? dg : fmtGrid(dg))); i = j - 1; } else push('GRID');
    }
    else if (/^\d{8}$|^\d{10}$/.test(t)) push(`GRID ${GZD} ${SQ} ` + fmtGrid(t));
    else if ((mm = t.match(/^(\d{1,4})\/(\d{2,5})$/))) push(`DIRECTION ${pad4(+mm[1])}, DISTANCE ${+mm[2]}`);
    else if ((lt === 'd' || lt === 'dir' || lt === 'direction') && isNum(toks[i + 1])) push(`DIRECTION ${pad4(+toks[++i])}`);
    else if ((lt === 'dist' || lt === 'distance') && isNum(toks[i + 1])) push(`DISTANCE ${+toks[++i]}`);
    else if ((mm = lt.match(/^(l|r|left|right)(\d+)?$/)) && (mm[2] || isNum(toks[i + 1]))) push(`${mm[1][0] === 'l' ? 'LEFT' : 'RIGHT'} ${+(mm[2] || toks[++i])}`);
    else if ((mm = t.match(/^([+-])(\d+)$/))) push(`${mm[1] === '+' ? 'ADD' : 'DROP'} ${+mm[2]}`);
    else if ((t === '+' || t === '-') && isNum(toks[i + 1])) push(`${t === '+' ? 'ADD' : 'DROP'} ${+toks[++i]}`);
    else if ((lt === 'add' || lt === 'drop') && isNum(toks[i + 1])) push(`${lt.toUpperCase()} ${+toks[++i]}`);
    else if ((lt === 'alt' || lt === 'altitude') && isNum(toks[i + 1])) push(`ALTITUDE ${+toks[++i]}`);
    else if ((lt === 'len' || lt === 'length') && isNum(toks[i + 1])) push(`LENGTH ${+toks[++i]}`);
    else if ((lt === 'att' || lt === 'attitude') && isNum(toks[i + 1])) push(`ATTITUDE ${pad4(+toks[++i])}`);
    else if ((lt === 'wid' || lt === 'width') && isNum(toks[i + 1])) push(`WIDTH ${+toks[++i]}`);
    else if ((lt === 'rad' || lt === 'radius') && isNum(toks[i + 1])) push(`RADIUS ${+toks[++i]}`);
    else if ((mm = lt.match(/^(\d{2,4})x(\d{2,4})$/))) push(`${+mm[1]} BY ${+mm[2]}`);
    else if ((mm = lt.match(/^(u|up|dn|down)(\d+)?$/)) && (mm[2] || isNum(toks[i + 1]))) push(`${mm[1][0] === 'u' ? 'UP' : 'DOWN'} ${+(mm[2] || toks[++i])}`);
    else free.push(t);
  }
  flush();
  return segs.join(', ');
}
function expandFull(raw) {
  const m = appState.mission;
  if (ui.inputMode.value === 'full') return raw.trim().toUpperCase();
  if (!raw.trim()) return m && m.await && m.phase !== 'done' ? `${m.await}, OUT` : '';
  let t = expandCore(raw);
  if (m && m.tgtNo && (m.phase === 'adjust' || m.phase === 'ffe') && !/^(SHOT|SPLASH|ROUNDS COMPLETE)$/.test(t) && !/TGT/.test(t)) t = `TGT# ${m.tgtNo}, ${t}`;
  if (m && m.phase === 'call' && m.stage === 0 && !appState.posrepPending && !new RegExp(`\\b${appState.FDC_CS}\\b`).test(t)) t = `${appState.FDC_CS} DE ${OBS_CS}, ${t}`;
  if (!/\b(OVER|OUT)$/.test(t)) {
    const ack = /^(SHOT|SPLASH|ROUNDS COMPLETE)$/.test(t);
    t += (ack || (m && m.phase === 'mto')) ? ', OUT' : ', OVER';
  }
  return t;
}
function updatePreview() {
  if (ui.inputMode.value === 'full') { ui.preview.textContent = ''; return; }
  const full = expandFull(ui.tx.value);
  if (!full) { ui.preview.textContent = ''; return; }
  ui.preview.innerHTML = '→ <b></b>' + (ui.tx.value.trim() ? '' : ' · press Enter');
  ui.preview.querySelector('b').textContent = full;
}
const CH = (label, key, ins) => ({ label, key, ins });
function chipList() {
  if (appState.mode === 'adj') return [];
  if (appState.mission?.phase === 'awaitStart') return [];
  const m = appState.mission;
  if (!m || m.phase === 'done' || ui.inputMode.value === 'full' || level() === 'adv') return [];
  const LR = [CH('LEFT', 'l', 'l '), CH('RIGHT', 'r', 'r '), CH('ADD', '+', '+'), CH('DROP', '−', '-')];
  if (level() === 'int') return [CH('ADJUST FIRE', 'af', 'af '), CH('POLAR', 'p', 'p '), CH('GRID', 'g', 'g '), CH('OT DIRECTION', 'd', 'd '),
    CH('IN THE OPEN', 'io', 'io '), CH('READ BACK MTO', 'rb', 'rb'), ...LR, CH('FIRE FOR EFFECT', 'ffe', 'ffe '), CH('REPEAT', 'rpt', 'rpt '), CH('END OF MISSION', 'eom', 'eom ')];
  if (m.await) return [{ label: `${m.await}, OUT`, key: 'Enter', send: true }];
  const otd = m.method === 'GRID' && m.dir == null ? [CH('OT DIRECTION', 'd', 'd ')] : [];
  switch (m.phase) {
    case 'call':
      if (m.stage === 0 && !appState.posrep) return appState.posrepPending ? [CH('GRID', 'g ####  ####', 'g ')] : [CH('POSREP', 'pr', 'pr ')];
      if (m.stage === 0) return [CH('ADJUST FIRE', 'af', 'af '), CH('FIRE FOR EFFECT', 'ffe', 'ffe '), CH('POLAR', 'p', 'p '), CH('GRID', 'g', 'g ')];
      if (m.stage === 1) return m.method === 'GRID' ? [CH('GRID', 'g ####  ####', 'g ')] : [CH('DIRECTION / DISTANCE', '####/####', ''), CH('DIRECTION', 'd', 'd '), CH('DISTANCE', 'dist', 'dist ')];
      return [CH('IN THE OPEN', 'io', 'io '), CH('DUG IN', 'di', 'di '), CH('DANGER CLOSE', 'dc', 'dc '), CH('AT MY COMMAND', 'amc', 'amc ')];
    case 'dc': return [CH('DANGER CLOSE', 'dc', 'dc'), CH('END OF MISSION', 'eom', 'eom')];
    case 'mto': return [CH('READ BACK MTO', 'rb', 'rb '), ...otd];
    case 'ready': return [CH('FIRE', 'fire', 'fire')];
    case 'adjust': return [...otd, ...LR, CH('FIRE FOR EFFECT', 'ffe', 'ffe '), CH('REPEAT', 'rpt', 'rpt '), CH('END OF MISSION', 'eom', 'eom ')];
    case 'ffe': return [...LR, CH('REPEAT', 'rpt', 'rpt '), CH('END OF MISSION', 'eom', 'eom '), CH('SUPPRESSED', 'sup', 'sup'), CH('DESTROYED', 'des', 'des'), CH('NEUTRALIZED', 'neut', 'neut'), CH('NO EFFECT', 'ne', 'ne')];
  }
  return [];
}
function placeholderFor() {
  const m = appState.mission;
  if (!m || m.phase === 'done') return 'Press New target to start a mission';
  if (m.judge) return 'LEFT 60, ADD 200   ·   FIRE FOR EFFECT';
  if (ui.inputMode.value === 'full') return m.phase === 'call' && m.stage === 0 && !appState.posrep ? (appState.posrepPending ? 'GRID 11S NU #### ####, OVER' : `Position report first: ${appState.FDC_CS} DE ${OBS_CS}, POSREP, OVER`) : 'Type the full transmission, ending OVER or OUT';
  if (m.await) return `Press Enter to send ${m.await}, OUT`;
  switch (m.phase) {
    case 'call': return m.stage === 0 ? (appState.posrep ? 'af p   or   af g' : appState.posrepPending ? 'g #### ####' : 'pr') : m.stage === 1 ? (m.method === 'GRID' ? 'g 5612 3150' : '1640/2300 dn45') : '(type) io';
    case 'dc': return 'dc'; case 'mto': return m.method === 'GRID' && m.dir == null ? 'rb d 1640' : 'rb'; case 'ready': return 'fire';
    case 'adjust': return m.method === 'GRID' && m.dir == null ? 'd 1640 l30 -200' : 'l30 -200   ·   +50 ffe   ·   eom';
    case 'ffe': return 'eom sup   ·   +50 rpt';
  }
  return '';
}
let chipKey = '';
function polarEntryReady(m) {
  return appState.course?.n === 4 && !appState.prog.polarStage &&
    m?.phase === 'call' && m.stage === 1 && m.method === 'POLAR' && !m.await;
}
function gridEntryReady(m) {
  return appState.course?.n === 5 && firstMissionStage() &&
    m?.phase === 'call' && m.stage === 1 && m.method === 'GRID' && !m.await;
}
function refreshChips(force) {
  const m = appState.mission;
  ui.inputMode.closest('label').hidden = isMissionLevel();
  const polar = polarEntryReady(m);
  const draft = appState.course?.n === 4 && !appState.prog.polarStage && m?.phase === 'call' && m.stage === 0;
  $('polarInputs').hidden = !draft && !polar;
  $('polarDraftHint').hidden = !draft;
  const grid = gridEntryReady(m);
  const gridDraft = appState.course?.n === 5 && firstMissionStage() && m?.phase === 'call' && m.stage === 0;
  $('gridInputs').hidden = !gridDraft && !grid;
  $('gridDraftHint').hidden = !gridDraft;
  if (isMissionLevel()) {
    const state = m?.phase === 'done' ? 'Attempt finished · Review your result.' :
      m?.inFlight || m?.await || m?.phase === 'process' ? 'Submitted · Waiting for a reply.' :
      polar || grid ? 'Fields active · Additional text is optional.' :
      draft || gridDraft ? 'Draft fields · Send uses the message box.' : 'Message box active';
    if ($('workflowState').textContent !== state) $('workflowState').textContent = state;
  }
  const list = polar || grid ? [] : chipList(), key = list.map(c => c.label).join('|') + '|' + placeholderFor();
  if (!force && key === chipKey) return;
  chipKey = key;
  ui.chips.innerHTML = '';
  for (const c of list) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip-btn' + (c.send ? ' ack' : '');
    b.innerHTML = '<span></span><em></em>'; b.firstChild.textContent = c.label; b.lastChild.textContent = c.key;
    b.addEventListener('click', () => {
      if (c.send) { ui.tx.value = ''; submitTx(); return; }
      if (c.ins) { const v = ui.tx.value; ui.tx.value = v + (v && !/\s$/.test(v) ? ' ' : '') + c.ins; }
      ui.tx.focus(); updatePreview();
    });
    ui.chips.appendChild(b);
  }
  ui.chips.hidden = !list.length;
  ui.tx.placeholder = polar || grid ? 'Additional text (optional)' : placeholderFor();
}
function submitTx(message) {
  if (appState.mission?.phase === 'awaitStart') return;
  if (message == null && gridEntryReady(appState.mission)) {
    const grid = $('missionGrid');
    if (!grid.validity.valid) {
      grid.setAttribute('aria-invalid','true');
      $('gridEntryError').textContent = grid.value ? 'Use two groups of four digits, for example 1234 5678.' : 'Enter a grid before sending.';
      $('gridEntryError').hidden = false;
      grid.focus();
      return;
    }
    const extra = ui.tx.value.trim();
    message = ['GRID ' + grid.value, extra && expandFull(extra) || 'OVER'].join(', ');
    if (!/\b(OVER|OUT)$/.test(message)) message += ', OVER';
  }
  if (message == null && polarEntryReady(appState.mission)) {
    const distance = $('polarDistance'), direction = $('polarDirection');
    if (!distance.reportValidity() || !direction.reportValidity()) return;
    const location = expandCore('d ' + direction.value + ' dist ' + distance.value);
    const extra = ui.tx.value.trim();
    message = [location, extra && expandFull(extra) || 'OVER'].join(', ');
    if (!/\b(OVER|OUT)$/.test(message)) message += ', OVER';
  }
  const full = message ?? expandFull(ui.tx.value);
  if (!full) return;
  if (appState.mode === 'cff' && / GRID (?:11S )?(?:NU )?\d{5,} /.test(normalize(full)) && !appState.posrepPending && !/ (MY LOCATION|LOCATION|POSREP|POSITION) /.test(normalize(full)) && (!appState.opPlot || !appState.tgtPlot)) {
    sys(`Grid missions need your own position and the target plotted on the map first. Open the Map (M) and ${!appState.opPlot ? 'plot your OP' : 'plot the target from your OP'}.`);
    return;
  }
  ui.tx.value = ''; updatePreview();
  ensureAudio();
  log(OBS_CS, full, 'obs');
  if (!appState.mission || appState.mission.phase === 'done') { sys('No active mission. Press New target to start another.'); return; }
  handle(normalize(full));
  refreshChips(true); updatePreview();
}
$('txSend').addEventListener('click', () => appState.mode === 'adj' ? sendAdjustment(false) : submitTx());
ui.tx.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submitTx(); } });
ui.tx.addEventListener('input', updatePreview);
// Numeric phone keyboards may not have a space key.
$('missionGrid').addEventListener('input', ({target}) => {
  target.removeAttribute('aria-invalid');
  $('gridEntryError').hidden = true;
  if (/^[0-9]{5,8}$/.test(target.value)) {
    const caret = target.selectionStart;
    target.value = target.value.slice(0,4) + ' ' + target.value.slice(4);
    const pos = caret > 4 ? caret + 1 : caret;
    target.setSelectionRange(pos,pos);
  }
});
for (const id of ['polarInputs','gridInputs']) $(id).addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    if (polarEntryReady(appState.mission) || gridEntryReady(appState.mission)) submitTx();
    else ui.tx.focus();
  }
});
ui.inputMode.addEventListener('change', () => {
  $('keysCard').hidden = !radioMode() || ui.inputMode.value === 'full';
  updatePreview(); refreshChips(true);
});

export { expandCore, refreshChips, submitTx, updatePreview };
