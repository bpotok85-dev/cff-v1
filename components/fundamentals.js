import { sample, reply } from './chat-example.js';
import { appState } from '../js/session.js';
import { saveProg, creditLocation } from '../js/storage.js';

export function needsMessages() {
  const p = appState.prog;
  return !p.all && !p.passed[8] && p.messagePart !== 4;
}

const steps = ['Read The Chat', 'Explore The Template', 'Guided Practice', 'Independent Practice'];
const messages = [
  ['NOTE', 'Example', 'The example appears automatically. It has not been sent.'],
  ['APACHE FIST', 'Sent message', 'Your message appears here after you select Send.'],
  ['SCORPION', 'Readback', 'Compare the incoming reply with the sent message above it.']
];

export function openMessages(continueCourse, home) {
  const p = appState.prog;
  let replay = p.messagePart === 4 || p.all;
  let part = replay ? 0 : p.messagePart || 0;
  let retries = replay ? 0 : p.messageRetries || 0;
  let issues = replay ? [0,0,0,0] : [...(p.messageIssues || [0,0,0,0])];
  const dialog = document.createElement('dialog');
  dialog.className = 'studyDialog fundamentals';
  dialog.setAttribute('aria-labelledby','messageHeading');
  document.body.append(dialog);
  dialog.onkeydown = e => e.stopPropagation();
  dialog.onclose = () => {
    dialog.remove();
    if (dialog.returnValue === 'continue') continueCourse();
    else home();
  };
  function save() {
    if (replay || p.messagePart === 4) return;
    p.messagePart = part;
    p.messageRetries = retries;
    p.messageIssues = issues.slice();
    saveProg();
  }
  function advance() {
    part++;
    save();
    render();
  }
  function render() {
    const done = part === 4;
    dialog.innerHTML = `
      <div class="courseStep">Message Fundamentals · ${done ? '4/4 Complete' : 'Part '+(part+1)+' of 4'}</div>
      <h2 id="messageHeading" tabindex="-1">${steps[part] || 'Tutorial Complete'}</h2>
      <div class="mfGrid">
        <div class="log" role="log" aria-label="Level 3 practice chat"></div>
        <section></section>
      </div>
      <p role="status"></p>
      <div class="mfActions"></div>
      <small class="dim">${replay ? 'Practice only · Progress unchanged' : 'Progress saved after each part in '+creditLocation()+'.'} No mission statistics change.</small>`;
    const log = dialog.querySelector('.log'), panel = dialog.querySelector('section');
    const status = dialog.querySelector('[role=status]'), actions = dialog.querySelector('.mfActions');
    function button(where, label, fn, primary=false) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      if (primary) b.className = 'primary';
      b.onclick = fn;
      where.append(b);
    }
    function line(who,text,kind) {
      const row = document.createElement('div');
      row.className = 'entry '+kind;
      for (const [cls,value] of [['t','00:0'+log.childElementCount],['w',who],['x',text]]) {
        const cell = document.createElement('span');
        cell.className = cls;
        cell.textContent = value;
        row.append(cell);
      }
      log.append(row);
      log.scrollTop = log.scrollHeight;
    }
    line('NOTE','New target.','sys');
    if (part !== 3) line('NOTE','WARN-O Example Only — '+sample,'sys');
    if (part < 2 || done) {
      line('APACHE FIST',sample,'obs');
      line('SCORPION',reply,'fdc');
    }
    if (!part) {
      panel.innerHTML = '<p>Level 3 · Fictional opening exchange. Each row shows the time, sender and message.</p><h3>Who Sent The Readback?</h3>';
      button(panel,'APACHE FIST',()=>{status.textContent='That is your outgoing message. Check the sender on the final row.'; issues[0]++; retries++; save();});
      button(panel,'SCORPION',advance,true);
    } else if (part === 1) {
      panel.innerHTML = '<p>Open each chat label to compare the example, your message and the reply.</p>';
      const seen = new Set();
      for (const [name,value,help] of messages) {
        const detail = document.createElement('details');
        detail.innerHTML = `<summary>${name} · ${value}</summary><p>${help}</p>`;
        detail.ontoggle = () => {
          if (detail.open) seen.add(name);
          status.textContent = seen.size+' of 3 items reviewed';
          next.disabled = seen.size !== messages.length;
        };
        panel.append(detail);
      }
      button(panel,'Try Guided Practice',advance,true);
      const next = panel.querySelector('button');
      next.disabled = true;
    } else if (!done) {
      panel.innerHTML = `<p>Level 3 · Opening Exchange · Game Only</p>
        <p>${part === 2 ? 'Compare the draft with the example. Select Send to see the readback.' : 'Enter the same opening message from memory. Use Show Hint to see the example again.'}</p>
        <form><label><span></span><input autocomplete="off" aria-describedby="mfPreview"></label>
        <small id="mfPreview"></small><br><button class="primary">Send</button></form>`;
      const form = panel.querySelector('form'), input = form.querySelector('input');
      const hint = () => {status.textContent = 'WARN-O Example Only — '+sample;};
      button(panel,'Show Hint',hint);
      input.oninput = () => {
        input.removeAttribute('aria-invalid');
        form.querySelector('small').textContent = 'Draft · '+(input.value.trim() || 'Nothing sent');
      };
      form.querySelector('span').textContent = 'Transmission';
      input.value = part === 2 ? sample : '';
      input.oninput();
      const normalize = value => value.toUpperCase().replace(/[,\s]+/g,' ').trim();
      form.onsubmit = e => {
        e.preventDefault();
        if (normalize(input.value) !== normalize(sample)) {
          issues[part]++;
          retries++;
          save();
          status.textContent = 'The wording differs from the example. Your draft is still here. Select Show Hint to compare.';
          input.setAttribute('aria-invalid','true');
          input.focus();
          return;
        }
        line('APACHE FIST',sample,'obs');
        line('SCORPION',reply,'fdc');
        status.textContent = '';
        panel.textContent = 'SCORPION sent the readback. Compare the last two rows. ';
        button(panel,part === 2 ? 'Try Independent Practice' : 'Review Transcript',advance,true);
        panel.querySelector('button').focus();
      };
    } else {
      panel.innerHTML = `<p>All four parts complete. The transcript shows the accepted messages and replies.</p><p>Retries · ${retries}</p>`;
      const labels = ['Identifying the readback', 'Template', 'Guided entry', 'Independent entry'];
      issues.forEach((count,i) => {
        if (!count) return;
        const item = document.createElement('p');
        item.textContent = labels[i]+' · '+count+(count===1?' retry':' retries');
        panel.append(item);
      });
      if (p.passed[2] && !p.all) button(actions,'Continue To Level 3',()=>dialog.close('continue'),true);
      else if (!p.all) panel.append('Finish Level 2 to unlock Level 3.');
      button(actions,'Replay Tutorial',()=>{replay=true; part=0; retries=0; issues.fill(0); render();});
    }
    button(actions,done ? 'Return Home' : 'Exit To Home',()=>dialog.close());
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector('h2').focus();
  }
  render();
}
