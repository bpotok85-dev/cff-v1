import { assess } from '../js/learning.js';
import { appState } from '../js/session.js';
import { saveProg } from '../js/storage.js';
import { recordIssue } from '../js/study.js';
import { levelProgress } from '../js/stages.js';
import { FORMAT } from '../levels/index.js';
import { sample, reply } from './chat-example.js';

// The chat runs a fixed game script, isolated from mission processing.
function exercise(stage) {
  const polar = stage === 0 || (stage === 2 && Math.random() < .5);
  const method = polar ? 'POLAR' : 'GRID';
  const opening = stage === 1 ? sample.replace(' POLAR','') : sample.replace('POLAR',method);
  const readback = stage === 1 ? reply.replace(', POLAR','') : reply.replace('POLAR',method);
  const target = stage === 0 ? 'TANK' : stage === 1 ? 'TRUCK' : 'APC';
  const where = polar ? (stage ? 'DIRECTION 1320, DISTANCE 1200' : 'DIRECTION 1540, DISTANCE 900')
    : (stage === 1 ? 'GRID 8170 9282' : 'GRID 8199 9288');
  const description = target + ' IN THE OPEN';
  const id = 'AJ'+(2200+stage);
  const body = 'SCORPION, 6 GUNS, HE/QUICK I/E, 2 ROUNDS, TGT# '+id;
  return {
    mto: 'APACHE FIST DE SCORPION, MESSAGE TO OBSERVER, '+body+', OVER',
    prompt: 'ADJUST FIRE · ' + method + ' · ' + description + ' · ' + where + (polar ? ' m (grid mils for direction)' : ''),
    lines: [
      [opening,readback,'Opening message'],
      [where+', OVER',where+', OUT','Location'],
      [description+', OVER',description+', OUT','Description'],
      [body+', OUT','TGT# '+id+', SHOT, OVER','MTO Readback']
    ]
  };
}

function typo(a,b) {
  if (!/^[A-Z]+$/.test(a) || !/^[A-Z]{4,}$/.test(b) || Math.abs(a.length-b.length)>1) return false;
  let i=0;
  while(i<a.length && a[i]===b[i]) i++;
  if (a.length!==b.length) return a.slice(i+Number(a.length>b.length))===b.slice(i+Number(b.length>a.length));
  return a.slice(i+1)===b.slice(i+1) ||
    (a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2)===b.slice(i+2));
}
export function compareMessage(text,expected) {
  const words = s => s.toUpperCase().split(/[\s,]+/).filter(Boolean);
  const actual=words(text), goal=words(expected);
  const errors=[], spelling=[];
  const wrong=new Set();
  for(let i=0;i<Math.max(actual.length,goal.length);i++){
    const a=actual[i], b=goal[i];
    if(a===b) continue;
    wrong.add(i);
    if(a && b && typo(a,b)) spelling.push(a+' → '+b);
    else {
      errors.push(!a ? 'Missing '+b : !b ? 'Unexpected '+a : 'Expected '+b+' instead of '+a);
      break;
    }
  }
  return {errors,spelling,wrong};
}

export function openFormatting(home,startLevel) {
  const p=appState.prog, stage=p.formatStage || 0, task=exercise(stage);
  const practice=!!appState.practice, final=stage===2;
  let index=0, retries=0, slips=0;
  const dialog=document.createElement('dialog');
  dialog.className='studyDialog formatChat';
  dialog.setAttribute('aria-labelledby','formatHeading');
  dialog.innerHTML=`
    <div class="courseStep">${levelProgress(FORMAT,stage)}</div>
    <div class="courseStep">Stage 3.${stage+1} · ${['Guided Polar','Grid','Independent'][stage]}</div>
    <h2 id="formatHeading">Message Formatting</h2>
    <p class="formatTask">You are the observer · Call sign <b>APACHE FIST</b><br>Firing agency · Call sign <b>SCORPION</b><br><strong></strong></p>
    <div class="log" role="log" aria-label="Conversation"></div>
    <form><label for="formatDraft"></label>
      <div class="sendrow"><input id="formatDraft" maxlength="200" autocomplete="off" spellcheck="false" aria-describedby="formatFeedback"><button class="primary">Send</button></div>
    </form>
    <p id="formatFeedback" role="status"></p>
    <footer><button type="button">Return Home</button></footer>`;
  const q=s=>dialog.querySelector(s), log=q('.log'), input=q('input'), feedback=q('[role=status]');
  q('strong').textContent=task.prompt;
  document.body.append(dialog);
  dialog.onkeydown=e=>e.stopPropagation();
  q('footer button').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    dialog.remove();
    if(dialog.returnValue==='next') startLevel(final ? 3 : FORMAT);
    else home();
  };
  const began=performance.now();
  let lastEntry=began;
  function line(who,text,cls,wrong) {
    const row=document.createElement('div');
    row.className='entry '+cls;
    row.innerHTML='<span class="t"></span><span class="w"></span><span class="x"></span>';
    const [time,name,body]=row.children;
    time.textContent=new Date(performance.now()-began).toISOString().slice(14,19);
    name.textContent=who;
    let pos=0;
    for(const token of text.split(/([,\s]+)/)) {
      if(token && !/^[,\s]/.test(token) && wrong?.has(pos++)) {
        const mark=document.createElement('mark');
        mark.textContent=token;
        body.append(mark);
      } else body.append(token);
    }
    log.append(row);
    log.scrollTop=log.scrollHeight;
  }
  function ask(){
    const [expected,,label]=task.lines[index];
    q('label').textContent='Transmission '+(index+1)+' of '+task.lines.length+(stage===2?'':' · '+label);
    if(stage===0) line('COACH','Type the example in full: '+expected,'coach');
    if(stage===1 && !index) line('COACH','Send the observer identification and warning order for the fire mission.','coach');
    input.focus();
  }
  function review(){
    q('form').remove();
    q('h2').textContent='Stage 3.'+(stage+1)+' Passed · After Action Review';
    feedback.textContent='4/4 messages accepted · Retries: '+retries+' · Spelling flags: '+slips+
      (practice?' · Practice only':final?' · Level 3 complete':'');
    log.scrollTop=log.scrollHeight;
    if(!practice){
      p.formatStage=final?0:stage+1;
      if(final) p.passed[FORMAT]={at:Date.now()};
      saveProg();
      const next=document.createElement('button');
      next.className='primary';
      next.textContent=final?'Continue To Level 4':'Continue To Stage 3.'+(stage+2);
      next.onclick=()=>dialog.close('next');
      q('footer').prepend(next);
    }
    q('footer button').focus();
  }
  q('form').onsubmit=e=>{
    e.preventDefault();
    const [expected,answer]=task.lines[index], text=input.value.trim();
    const {errors,spelling,wrong}=compareMessage(text,expected);
    assess(FORMAT,stage,!errors.length,{Formatting:!errors.length},
      ['Transmission '+(index+1),...errors,...spelling],lastEntry);
    lastEntry=performance.now();
    line('APACHE FIST',text||'(empty)',errors.length?'bad':'obs',wrong);
    if(errors.length){
      retries++;
      recordIssue('Message '+(index+1)+' formatting');
      feedback.textContent=errors[0]+'. Edit your draft and send again.';
      line('RETRY',feedback.textContent,'bad');
      line('EXAMPLE',expected,'coach');
      input.setAttribute('aria-invalid','true');
      input.focus();
      return;
    }
    slips+=spelling.length;
    if(spelling.length) line('SPELLING','Accepted · '+spelling.join(', ')+'. Example: '+expected,'coach');
    line('SCORPION',answer,'fdc');
    input.removeAttribute('aria-invalid');
    input.value='';
    feedback.textContent=spelling.length?'Accepted with a spelling flag.':'Accepted.';
    index++;
    if(index===task.lines.length) {
      review();
    } else {
      if(index===3) line('SCORPION',task.mto,'fdc');
      ask();
    }
  };
  dialog.showModal();
  line('NOTE','Send three transmissions and read back the MTO. The stage ends when SCORPION calls SHOT.','sys');
  ask();
}
