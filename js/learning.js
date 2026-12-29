// The trainer owns progression. Analytics failure must never block a grade.
import { appState } from './session.js';
import { ACTIVE_LEVELS, FORMAT, numberOf } from '../levels/index.js';

const selectedKey = 'cff-active-student-v1';
function selected() {
  try { return localStorage.getItem(selectedKey) || ''; } catch { return ''; }
}
const active = selected();
export const studentKey = base => active ? base + ':' + active : base;
const skillNames = ['Identification','Measurement','Dimension','Math','Range','Terrain association','Direction','Distance','Formatting','Adjustment','Polar mission','Grid mission'];
const manifest = {
  courseId:'cff-v1', version:'1', title:'Call For Fire Trainer',
  levels:ACTIVE_LEVELS.map(l => ({id:l.id,name:l.name,stages:l.stageIds.map(id=>({id,name:id.split('/')[1].replaceAll('-',' ')}))})),
  skills:skillNames.map(name=>({id:name,name}))
};
function progress() {
  const p = appState.practice?.prog || appState.prog;
  const completedStages = [], completedLevels = [];
  for (const l of ACTIVE_LEVELS) {
    if (p.passed[l.n]) completedLevels.push(l.id);
    completedStages.push(...l.stageIds.slice(0,p.passed[l.n] ? l.stages : p[l.progressKey] || 0));
  }
  return {completedStages,completedLevels};
}
function warning() {
  document.getElementById('studentWarning').hidden = false;
}
let loading;
async function connect() {
  const {LearningFramework} = await import('../vendor/learning/src/index.js');
  const fw = await LearningFramework.create({
    applicationId:'cff-v1-learning',mode:'analytics-only',courseManifest:manifest,
    skills:{includePractice:false},getHostProgress:progress,callbacks:{onStorageError:warning}
  });
  if (!fw.storageStatus.persistent) warning();
  const select = async () => {
    const list = await fw.profiles.list();
    const profile = active ? list.find(p=>p.id===active) : list.find(p=>p.displayName==='Local Student');
    if (profile) await fw.profiles.select(profile.id);
    else if (!active) await fw.profiles.create({displayName:'Local Student'});
    else throw Error('Profile unavailable');
  };
  if (navigator.locks) await navigator.locks.request('cff-v1-profile',select);
  else await select();
  return fw;
}
const ready = () => loading ||= connect();
let pending = Promise.resolve();
let lastTimestamp = 0;
export function assess(slot,stage,passed,skills,notes=[],start=appState.targetStart,extra={}) {
  if (appState.practice || appState.prog.all || (!appState.course?.pending && slot !== FORMAT)) return;
  const level = ACTIVE_LEVELS.find(l=>l.n===slot);
  if (!level?.stageIds[stage]) return;
  const timestamp = lastTimestamp = Math.max(Date.now(),lastTimestamp+1);
  const entry = {stageId:level.stageIds[stage],levelId:level.id,passed,skills,
    timestamp,durationMs:Math.max(0,performance.now()-start),metadata:{notes:[...notes],...extra}};
  pending = pending.then(async()=>{
    const fw = await ready();
    // Count preceding misses, not every earlier successful part of a multi-part stage.
    entry.retryCount = fw.rollup.units['stage:'+entry.stageId]?.fs ?? 0;
    if (!fw.recordAttempt(entry)) warning();
    await fw.flush();
  }).catch(warning);
}

const $ = id=>document.getElementById(id);
function add(parent,tag,text) {
  const el=document.createElement(tag);
  el.textContent=text;
  parent.append(el);
  return el;
}
function profilePanel(fw,body,list) {
  add(body,'p','Each student has separate progress and reviews in this browser. Anyone using this browser can switch profiles.');
  const form=add(body,'form','');
  add(form,'label','New Student Name').htmlFor='newStudent';
  const input=add(form,'input','');
  input.id='newStudent'; input.required=true; input.maxLength=48;
  add(form,'button','Create And Switch').className='primary';
  const status=add(body,'p','');
  status.setAttribute('role','status');
  async function switchTo(profile) {
    try {
      await pending;
      localStorage.setItem(selectedKey,profile.displayName==='Local Student'?'':profile.id);
      location.reload();
    } catch { status.textContent='Unable to switch. Check browser storage permissions.'; }
  }
  form.onsubmit=async e=>{
    e.preventDefault();
    const name=input.value.trim();
    if (!name || list.some(p=>p.displayName.toLowerCase()===name.toLowerCase())) {
      status.textContent='Choose a new, non-empty name.'; return;
    }
    form.querySelector('button').disabled=true;
    try { await switchTo(await fw.profiles.create({displayName:name},{select:false})); }
    catch { status.textContent='Unable to save this student.'; }
    form.querySelector('button').disabled=false;
  };
  for (const p of list) {
    const row=add(body,'div','');
    add(row,'strong',p.displayName);
    if (p.id===fw.profiles.current.id) add(row,'span','Current');
    else add(row,'button','Switch').onclick=()=>switchTo(p);
  }
  if (!fw.storageStatus.persistent) form.hidden=true;
}
const percent=n=>n==null?'—':Math.round(n*100)+'%';
async function performancePanel(fw,body) {
  const rows=(await fw.skills.list()).filter(s=>s.opportunities);
  if (!rows.length) return add(body,'p','Complete a graded activity to see your first skill results.');
  const {totals}=await fw.source().rollup();
  add(body,'strong',totals.attempts+' graded entries · '+totals.passed+' passed · '+totals.failed+' missed');
  add(body,'p','Each skill counts only when assessed. Practice and Developer Mode are excluded.');
  const table=add(body,'table','');
  const head=add(table,'tr','');
  for (const title of ['Skill','Correct','Overall','Last 10']) add(head,'th',title);
  for (const s of rows) {
    const row=add(table,'tr','');
    for (const value of [s.name,s.correct+'/'+s.opportunities,percent(s.lifetime),percent(s.last10)]) add(row,'td',value);
  }
  add(body,'p','Last 10 uses up to ten recent checks per skill. Results start when tracking is enabled.');
  const stages=add(body,'details','');
  add(stages,'summary','Results By Stage');
  const rollup=await fw.source().rollup();
  for(const level of ACTIVE_LEVELS) level.stageIds.forEach((id,i)=>{
    const unit=rollup.units['stage:'+id];
    if (!unit?.n) return;
    add(stages,'p','Stage '+numberOf(level.n)+'.'+(i+1)+' · '+level.name+' · '+unit.p+'/'+unit.n+' passed · '+Math.round(unit.ms/unit.n/1000)+' s average');
  });
}
async function reviews(fw,body) {
  const source=fw.source();
  let offset=0;
  const more=add(body,'button','Show Older Reviews');
  async function page() {
    more.disabled=true;
    const attempts=await source.attempts({reverse:true,offset,limit:21});
    if (!offset && !attempts.length) {
      more.remove();
      return add(body,'p','No graded attempts recorded yet.');
    }
    for(const a of attempts.slice(0,20)){
      const l=ACTIVE_LEVELS.find(l=>l.stageIds.includes(a.stageId));
      const name=l?'Stage '+numberOf(l.n)+'.'+(l.stageIds.indexOf(a.stageId)+1)+' · '+l.name:a.stageId;
      const d=add(body,'details','');
      add(d,'summary',name+' · '+(a.result==='passed'?'Passed':'Missed'));
      add(d,'p',new Date(a.ts).toLocaleString()+' · '+Math.round(a.durationMs/1000)+' s');
      for(const s of a.skills||[]) add(d,'div',s.id+' · '+(s.passed?'Correct':'Missed'));
      for(const note of a.metadata?.notes||[]) add(d,'p',note);
      if (a.metadata?.review?.length) {
        const detail=add(d,'details','');
        add(detail,'summary','Review Details');
        for (const line of a.metadata.review) add(detail,'p',line);
      }
      if(a.metadata?.adjustments!=null) add(d,'p','Adjustments made · '+a.metadata.adjustments);
      if(a.retryCount!=null) add(d,'p','Prior misses · '+a.retryCount);
    }
    offset+=20;body.append(more);more.disabled=false;more.hidden=attempts.length<=20;
  }
  more.onclick=()=>page().catch(warning);await page();
}
for(const button of document.querySelectorAll('[data-student-view]')) button.onclick=async()=>{
  const dialog=$('studentDialog'),body=$('studentBody');
  $('studentTitle').textContent=button.textContent;
  body.textContent='Loading…';dialog.showModal();
  try {
    await pending;
    const fw=await ready();
    body.replaceChildren();
    add(body,'h3',fw.profiles.current.displayName);
    if(button.dataset.studentView==='profiles') profilePanel(fw,body,await fw.profiles.list());
    else if(button.dataset.studentView==='skills') await performancePanel(fw,body);
    else await reviews(fw,body);
  } catch (error) { console.error(error);body.textContent='Student records unavailable. Your course progress is separate.'; warning(); }
};
window.addEventListener('load',()=>setTimeout(()=>{
  ready().then(fw=>{ $('studentName').textContent=fw.profiles.current.displayName; }).catch(warning);
},0));
