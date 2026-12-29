import { numberOf, FORMAT } from '../levels/index.js';
import { openFormatting } from '../components/formatting.js';
import { needsMessages, openMessages } from '../components/fundamentals.js';
import { exitPractice } from './study.js';
import { initializeHome, playerRow } from '../components/home-enhancements.js';
import { appState } from './session.js';
import { posrepPend, posreps, xyToGrid } from './core.js';
import { $, TRUE_OP, mapView, ui, view } from './state.js';
import { newTarget } from './targets.js';
import { developerRow, stageKey, stageCounts, stageOf, staged } from './stages.js';
import { setZoom } from '../components/viewport.js';
import { corrCardHTML, syncOverlay } from '../components/reference.js';
import { syncInputMode } from '../components/settings.js';
import { ACTIVE_LEVELS as homeLevels, levelBySlot } from '../levels/index.js';
import { resetDeveloperRun, resetProgress, setDeveloperMode } from './storage.js';
import { renderLevelList, showList, unlocked } from './progression.js';
import { selectTab } from '../components/tabs.js';
import { stopMission } from './mission.js';

/* ================= Mode switch ================= */
// Internal modes: drill (Level 1), loc (Level 2), adj (Level 3), cff (Levels 4–6 and free play).
const radioMode = () => appState.mode === 'cff' || appState.mode === 'adj';
function setMode(m) {
  appState.mode = m;
  const showPointButtons = appState.course?.n === 6 || appState.course?.n === 7;
  for (const id of ['pbA', 'pbB', 'pbC', 'pbD']) $(id).hidden = !showPointButtons;
  $('main').classList.remove('pickerOnly');
  $('home').hidden = true; $('main').hidden = false; $('mHome').setAttribute('aria-pressed', 'false');
  $('mLevels').setAttribute('aria-pressed', String(appState.top === 'levels'));
  $('mFree').setAttribute('aria-pressed', String(appState.top === 'free'));
  $('bandCtl').hidden = !!appState.course;
  $('difficultyCtl').hidden = !appState.free;
  const adjustment = m === 'adj';
  $('radioHeading').textContent = adjustment ? 'Corrections' : 'Fire direction net';
  $('workflow').hidden = ![3,4,5].includes(appState.course?.n);
  $('workflowHelp').open = false;
  $('missionIntent').hidden = true;
  $('messageReplay').hidden = adjustment;
  $('introLesson').hidden = appState.course?.n !== 4;
  $('board').hidden = adjustment;
  $('radioCard').querySelector('.toolbar').hidden = adjustment;
  // Move the shared controls out before rebuilding the reference on a restart.
  $('adjustmentReference').after($('adjustmentInputs'), $('status'), $('adjustmentFeedback'));
  $('preview').before($('sendForm'));
  $('corrAside').innerHTML = corrCardHTML(adjustment);
  ui.tx.hidden = adjustment;
  $('preview').hidden = adjustment;
  $('adjustmentInputs').hidden = !adjustment;
  if (adjustment) {
    const instruction = document.createElement('p');
    instruction.className = 'adjustmentInstruction';
    instruction.textContent = 'Enter adjustments in the fields below.';
    $('corrAside').querySelector('table').after(instruction, $('adjustmentInputs'), $('sendForm'), $('status'), $('adjustmentFeedback'));
  }
  $('adjustmentReference').hidden = !adjustment;
  $(adjustment ? 'adjustmentReference' : 'corrCardAside').append($('corrAside'));
  ui.log.hidden = adjustment;
  $('adjustmentFeedback').hidden = true;
  $('radioCard').hidden = m === 'drill' || m === 'loc'; $('formatCard').hidden = !radioMode();
  $('testsCard').hidden = !appState.prog.all;
  syncOverlay();
  syncInputMode();
  $('drillCard').hidden = m !== 'drill'; $('locCard').hidden = m !== 'loc'; $('aarCard').hidden = true;
  $('stepLabel').textContent = appState.practice ? 'PRACTICE' : appState.prog.all ? 'DEVELOPER' : '';
  selectTab({ cff: 'formatCard', drill: 'sizeCardAside', loc: 'sizeCardAside', adj: 'sizeCardAside' }[m]);
  newTarget();
}

function clearPosreps() { for (const k of Object.keys(posreps)) delete posreps[k]; for (const k of Object.keys(posrepPend)) delete posrepPend[k]; appState.posrep = null; appState.posrepPending = false; }
function presetPosrep(k) { posreps[k] = { x: 0, y: 0, grid: xyToGrid(0, 0).replace(' ', ''), err: 0, preset: true }; posrepPend[k] = false; }
// Leaving the current activity (home, another level, free play): switching is not a skip, free-play timers stop,
// and the mission and all its timers end. Every navigation goes through here before the next activity starts.
function endActivity() {
  if (appState.course?.previousMap) {
    Object.assign(mapView,appState.course.previousMap);
    appState.opPlot = TRUE_OP();
    appState.target = null;
  }
  if (appState.course?.n === 3 && appState.course.previousZoom) setZoom(appState.course.previousZoom);
  if (appState.course) appState.course.pending = false;
  clearFreeTimers(); stopMission();
}
export function selectLevel(e) {
  const b = e.target.closest('button[data-lv],button[data-jump]');
  if (!b || b.disabled) return;
  const n = Number(b.dataset.lv || b.dataset.jump);
  if (appState.prog.all) {
    resetDeveloperRun();
    if (staged(n)) appState.prog[stageKey(n)] = Number(b.dataset.stage || 0);
  }
  startLevel(n);
}
function startLevel(n) {
  if (!unlocked(n)) return;
  if (n === FORMAT && !appState.practice && needsMessages()) {
    launchMessages();
    return;
  }
  endActivity(); appState.top = 'levels'; appState.free = null;
  appState.course = { n, prev: {}, pending: false };
  if (n === FORMAT) {
    showList(false);
    openFormatting(showHome, startLevel);
    return;
  }
  if (n === 3) appState.course.previousZoom = view.zoom;
  appState.opPlot = TRUE_OP();
  showList(false); renderLevelList();
  setMode(levelBySlot(n).mode);
  if (staged(n) && n !== 1) {
    $('levelIntro').querySelector('button').textContent = 'Continue';
    $('terrainIntro').hidden = n !== 2 || stageOf(2) !== 0;
    $('introTitle').textContent = `Level ${numberOf(n)} · ${levelBySlot(n).name}`;
    $('introStage').textContent = appState.practice ? 'Stage ' + numberOf(n) + '.' + (stageOf(n)+1) + ' · Practice' : appState.prog.all ? 'Stage ' + numberOf(n) + '.' + (stageOf(n)+1) + ' · Developer Mode' : `Stage ${numberOf(n)}.${stageOf(n) + 1} · ${stageOf(n)} of ${stageCounts[n]} stages complete`;
    for (const section of $('levelIntro').querySelectorAll('div')) section.hidden = section.id !== 'intro' + n;
    if (n === 4 || n === 5) {
      const guided = stageOf(n) === 0;
      const instructions = 'Type each transmission in the message box and select Send.';
      const method = n === 4 ? 'Polar' : 'Grid';
      $('workflowTitle').textContent = `Stage ${numberOf(n)}.${guided ? 1 : 2} ${method} Mission`;
      $('intentMethod').textContent = method.toLowerCase();
      $('missionIntent').hidden = false;
      $('workflowText').textContent = instructions;
      $(n === 4 ? 'polarIntro' : 'gridIntro').textContent = instructions;
      $(n === 4 ? 'polarPass' : 'gridPass').textContent = guided
        ? 'At least 1 of 12 rounds in the latest volley must land within 50 m. Other feedback does not affect this stage.'
        : 'Achieve effect on the target with no procedural errors.';
    }
    $('levelIntro').showModal();
  }
}
function enterLevels() {
  if (appState.practice) return;
  if (appState.course) { showList(true); return; }
  if (appState.prog.all) { $('main').classList.add('pickerOnly'); appState.top = 'levels'; $('home').hidden = true; $('main').hidden = false; $('mHome').setAttribute('aria-pressed','false'); $('mLevels').setAttribute('aria-pressed','true'); showList(true); return; }
  if (nextLevel() === FORMAT && needsMessages()) return launchMessages();
  if (nextLevel() === FORMAT) return startLevel(FORMAT);
  startLevel(nextLevel()); showList(!$('levelIntro').open);
}
const newScore = () => ({ engaged: 0, sup: 0, neut: 0, des: 0, missed: 0, rounds: 0, shotSum: 0, shotN: 0, errors: 0 });
function enterFree() {
  endActivity(); appState.top = 'free'; appState.course = null; appState.free = { score: newScore(), timers: [] };
  clearPosreps();                                   // POSREPs are not a requirement: startMission presets them with every agency
  showList(false); setMode('cff');
}
function clearFreeTimers() { if (appState.free) { appState.free.timers.forEach(clearTimeout); appState.free.timers = []; } }
/* ---------- Home ---------- */
// Keep the full registry and saved progress intact while Home focuses on Levels 1–5.

function nextLevel() {
  return (homeLevels.find(L => !appState.prog.passed[L.n]) || homeLevels.at(-1)).n;
}
let enhancements;
const welcomeKey = 'cff-home-introduction-v1';
function updateHomeTools() {
  const p = appState.prog;
  const counts = Object.fromEntries(homeLevels.map(l => [l.n, p.passed[l.n] ? l.stages : stageOf(l.n)]));
  const progress = {counts, developer:p.all, started:!!(Object.values(counts).some(Boolean) || p.practiceDone?.length)};
  if (enhancements) return enhancements.update(progress);
  let welcome = true;
  try { welcome = !localStorage.getItem(welcomeKey); } catch {}
  enhancements = initializeHome({
    host:$('hLadder').parentElement, levels:homeLevels, progress, features:{welcome},
    onDismiss() { try { localStorage.setItem(welcomeKey,'1'); } catch {} }
  });
}
function renderHome() {
  const ol = $('hLadder'); ol.innerHTML = '';
  for (const L of homeLevels) {
    const open = unlocked(L.n), P = appState.prog.passed[L.n], li = document.createElement('li');
    if (appState.prog.all) {
      li.className = 'devRow';
      li.innerHTML = developerRow(L);
      ol.appendChild(li);
      continue;
    }
    li.innerHTML = playerRow(L, open, P, stageOf(L.n));
    if (L.n === FORMAT && open && needsMessages()) li.querySelector('.st').textContent = 'Message Fundamentals Required';
    ol.appendChild(li);
  }
  updateHomeTools();
  const part = appState.prog.messagePart || 0;
  $('fundamentalsOpen').textContent = part === 4 ? 'Replay Message Fundamentals' :
    (part ? 'Resume ' : '') + 'Message Fundamentals · ' + part + '/4';
  for (const id of ['practiceOpen','summaryOpen','historyOpen']) $(id).hidden = appState.prog.all;
  $('hContinue').hidden = $('homeRules').hidden = appState.prog.all;
  if (appState.prog.all) {
    $('homeProgress').textContent = 'Developer Mode · Select A Stage';
    return;
  }
  const completed = homeLevels.filter(L => appState.prog.passed[L.n]).length;
  $('homeProgress').textContent = `${completed} of ${homeLevels.length} levels completed`;
  const n = nextLevel(), all = completed === homeLevels.length;
  if (n === FORMAT && needsMessages()) {
    $('hContinue').textContent = 'Before Level 3 · Message Fundamentals';
    return;
  }
  $('hContinue').textContent = all ? `Replay Level ${numberOf(n)} · ${levelBySlot(n).name}` : `${completed || stageOf(n) || appState.prog.practiceDone?.length || appState.prog.best[1] ? 'Continue' : 'Start'}: Level ${numberOf(n)} · ${levelBySlot(n).name}`;
}
function showHome() {
  endActivity();
  exitPractice();
  $('main').classList.remove('pickerOnly');
  appState.top = 'home'; appState.course = null; appState.free = null;
  $('main').hidden = true; $('home').hidden = false; $('levelsCard').hidden = true;
  ['mLevels', 'mFree'].forEach(id => $(id).setAttribute('aria-pressed', 'false')); $('mHome').setAttribute('aria-pressed', 'true');
  $('stepLabel').textContent = '';
  renderHome(); window.scrollTo(0, 0);
}
function launchMessages() {
  openMessages(() => startLevel(FORMAT), showHome);
}
$('fundamentalsOpen').onclick = launchMessages;
$('hLadder').addEventListener('click', selectLevel);
$('hContinue').addEventListener('click', () => startLevel(nextLevel()));
$('hRestart').addEventListener('click', () => {
  const dev = appState.prog.all;
  if (!window.confirm((dev ? 'This will turn off Developer Mode. ' : '') +
    'Reset this student’s level and stage progress and restart at Level 1? Performance history will be kept. This cannot be undone.')) return;
  if (dev) {
    setDeveloperMode(false);
    $('devAll').checked = false;
  }
  resetProgress();
  renderHome();
  renderLevelList();
  startLevel(1);
});
$('hFree').addEventListener('click', enterFree);
$('mHome').addEventListener('click', showHome);
// Developer toggle: every level open, and the self-checks tab shown in the battleboard. Progress is kept as it is.
$('devAll').checked = !!appState.prog.all;
$('devAll').addEventListener('change', () => { setDeveloperMode($('devAll').checked); renderHome(); renderLevelList(); });

export { clearFreeTimers, enterFree, enterLevels, newScore, presetPosrep, radioMode, showHome, startLevel };
