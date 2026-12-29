import { studentKey } from './learning.js';
import { numberOf, FORMAT } from '../levels/index.js';
import { needsMessages } from '../components/fundamentals.js';
import { appState } from './session.js';
import { ACTIVE_LEVELS, levelBySlot } from '../levels/index.js';
import { renderStats } from './stats.js';
import { startLevel, showHome } from './navigation.js';

const $ = id => document.getElementById(id);
const panel = $('studyPanel'), body = $('studyBody');
const store = studentKey('cff-review-history-v1');
const maxGroups = 50;
let history = [], volatile = false;
try {
  const saved = JSON.parse(localStorage.getItem(store) || '[]');
  history = saved.filter(row => row && typeof row.issue === 'string' &&
    ACTIVE_LEVELS.some(l=>l.stageIds.includes(row.id)) && Number.isFinite(row.date) &&
    Number.isSafeInteger(row.count) && row.count>0).slice(0,maxGroups);
} catch { volatile = true; }
function persist() {
  try { localStorage.setItem(store,JSON.stringify(history)); volatile = false; }
  catch { volatile = true; }
}

export function recordIssue(issue) {
  if (appState.practice || appState.prog.all || !appState.course) return;
  const level = levelBySlot(appState.course.n);
  if (!level?.stages) return;
  const id = level.stageIds[appState.prog[level.progressKey] || 0];
  if (!id) return;
  const previous = history.find(item => item.id===id && item.issue===issue);
  if (previous) history.splice(history.indexOf(previous),1);
  history.unshift({id,issue,date:Date.now(),count:(previous?.count||0)+1,reviewed:false});
  history.length = Math.min(maxGroups,history.length);
  persist();
}
function node(tag,text,host=body) {
  const el = document.createElement(tag);
  el.textContent = text;
  host.append(el);
  return el;
}
function action(label,handler,host=body) {
  const button = node('button',label,host);
  button.type = 'button';
  button.onclick = handler;
  return button;
}
let onClose;
export function openPanel(title,exit) {
  body.replaceChildren();
  $('studyTitle').textContent = title;
  onClose = exit;
  $('studyClose').textContent = exit ? 'Return Home' : 'Close';
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
  $('studyTitle').focus({preventScroll:true});
  return body;
}
$('studyClose').onclick = () => panel.close();
panel.onclose = () => { const finish = onClose; onClose = null; finish?.(); };
panel.onkeydown = event => event.stopPropagation();

function available(level,index) {
  if (level.n === FORMAT && needsMessages()) return false;
  const p = appState.prog;
  const pos = ACTIVE_LEVELS.indexOf(level);
  return !p.all && (p.passed[level.n] || ((pos===0 || p.passed[ACTIVE_LEVELS[pos-1].n]) &&
    index <= (p[level.progressKey] || 0)));
}
function practice(level,index) {
  if (!available(level,index) || appState.practice) return;
  panel.close();
  appState.practice = {prog:appState.prog,stats:appState.stats,level,index};
  appState.stats = {...appState.stats};
  appState.prog = {passed:structuredClone(appState.prog.passed),best:{},streak:{},all:false,
    rangeStage:0,locationStage:0,practiceDone:[],locationsDone:[],[level.progressKey]:index};
  delete appState.prog.passed[level.n];
  $('mLevels').hidden = true;
  $('practiceNotice').hidden = false;
  startLevel(level.n);
}
export function exitPractice() {
  if (!appState.practice) return;
  const {prog,stats} = appState.practice;
  appState.prog = prog;
  appState.stats = stats;
  appState.practice = null;
  $('practiceNotice').hidden = true;
  $('mLevels').hidden = false;
  renderStats();
}
export function finishPractice() {
  const {level,index} = appState.practice;
  for (const id of ['nextBtn','locNext']) if ($(id)) $(id).hidden = true;
  openPanel('Practice Complete',showHome);
  node('p','Stage '+numberOf(level.n)+'.'+(index+1)+' passed in practice. Your normal progress and scores are unchanged.');
  action('Practice Again',()=>{
    onClose = null;
    panel.close();
    showHome();
    practice(level,index);
  }).className = 'primary';
}
function stages(summary) {
  openPanel(summary?'Learning Summary':'Practice Stages');
  const p = appState.prog;
  const done = l => p.passed[l.n] ? l.stages : p[l.progressKey] || 0;
  node('p',ACTIVE_LEVELS.reduce((a,l)=>a+done(l),0)+' of '+ACTIVE_LEVELS.reduce((a,l)=>a+l.stages,0)+' stages complete');
  node('p','Practice uses a temporary run. Home returns to your saved progress.');
  for (const l of ACTIVE_LEVELS) {
    if (!summary && !available(l,0)) continue;
    node('h3',numberOf(l.n)+' · '+l.name+' · '+done(l)+'/'+l.stages);
    l.stageIds.forEach((id,i)=>{
      const ready = available(l,i);
      if (!summary && !ready) return;
      const row = node('div','');
      const status = i<done(l)?'Complete':ready?'Current':'Locked';
      node('span',numberOf(l.n)+'.'+(i+1)+' · '+status+(history.some(x=>x.id===id&&!x.reviewed)?' · Review':'') ,row);
      if (ready) action('Practice '+numberOf(l.n)+'.'+(i+1),()=>practice(l,i),row);
    });
  }
  action('Review Previous Mistakes',review);
}
function review() {
  openPanel('Review Previous Mistakes');
  if (volatile) node('p','History storage is unavailable. Changes may only last for this tab.');
  if (!history.length) node('p','No mistakes recorded yet. New graded attempts appear here.');
  else {
    node('p','Recent issues grouped by stage. Marking one reviewed does not affect scores.');
    for (const item of history) {
      const l = ACTIVE_LEVELS.find(l=>l.stageIds.includes(item.id));
      const i = l.stageIds.indexOf(item.id);
      const section = node('section','');
      node('strong',numberOf(l.n)+'.'+(i+1)+' · '+l.name,section);
      node('p',item.issue+' · '+item.count+'× · '+new Date(item.date).toLocaleDateString(),section);
      const toggle = action('',()=>{
        item.reviewed = !item.reviewed;
        persist();
        label();
        if (volatile) review();
      },section);
      function label() {
        toggle.textContent = item.reviewed?'Reviewed · Undo':'Mark Reviewed';
        toggle.setAttribute('aria-pressed',String(!!item.reviewed));
      }
      label();
      if (available(l,i)) action('Practice '+numberOf(l.n)+'.'+(i+1),()=>practice(l,i),section);
    }
    action('Clear History',()=>{
      openPanel('Clear History?');
      node('p','Only this mistake history will be cleared. Level progress and scores stay unchanged.');
      action('Keep History',review);
      action('Confirm Clear',()=>{history=[];persist();review();});
    });
  }
}
$('practiceOpen').onclick = ()=>stages(false);
$('summaryOpen').onclick = ()=>stages(true);
$('historyOpen').onclick = review;
