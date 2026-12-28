import { sample, reply } from './chat-example.js';
// A self-contained sample. No imports from activity, scoring or persistence code.
const el = id => document.getElementById(id);
const dialog = el('lesson'), body = el('lessonBody'), title = el('lessonTitle');
let timer, checking = false;
function messageTutorial() {
  title.textContent = 'Message Tutorial';
  el('lessonExit').textContent = 'Skip Tutorial';
  body.innerHTML = `
    <p class="courseStep">Stage 5.1 · Opening Exchange · Ungraded</p>
    <p>Send the sample message, then compare your entry with SCORPION’s reply.</p>
    <div class="log" role="log" aria-label="Practice chat"></div>
    <form class="sendrow">
      <input id="lessonDraft" aria-label="Transmission" autocomplete="off" spellcheck="false" aria-describedby="lessonState">
      <button class="primary">Send</button>
    </form>
    <p role="status" id="lessonState">Draft · Nothing sent</p>`;
  const log = body.querySelector('.log'), input = el('lessonDraft'), status = el('lessonState');
  function add(who, text, cls, time = '00:00') {
    const row = document.createElement('div');
    row.className = 'entry ' + cls;
    for (const [name, value] of [['t',time],['w',who],['x',text]]) {
      const span = document.createElement('span');
      span.className = name;
      span.textContent = value;
      row.append(span);
    }
    log.append(row);
    log.scrollTop = log.scrollHeight;
  }
  add('NOTE', 'New target.', 'sys');
  add('NOTE', 'WARN-O Example Only — ' + sample, 'sys');
  input.value = sample;
  input.oninput = () => {
    input.removeAttribute('aria-invalid');
    status.textContent = 'Draft · Nothing sent';
  };
  const normalize = text => text.toUpperCase().replace(/[,\s]+/g, ' ').trim();
  body.querySelector('form').onsubmit = event => {
    event.preventDefault();
    if (input.disabled) return;
    if (normalize(input.value) !== normalize(sample)) {
      status.textContent = 'This walkthrough uses the example above. Match the wording and try again.';
      input.setAttribute('aria-invalid','true');
      input.focus();
      return;
    }
    add('APACHE FIST', input.value.trim(), 'obs');
    input.value = '';
    input.disabled = body.querySelector('button').disabled = true;
    status.textContent = 'Waiting for SCORPION…';
    timer = setTimeout(() => {
      add('SCORPION', reply, 'fdc', '00:01');
      body.querySelector('form').remove();
      status.textContent = 'SCORPION read back the message. The example is complete.';
      el('lessonExit').textContent = 'Return';
      const replay = document.createElement('button');
      replay.textContent = 'Replay Tutorial';
      replay.onclick = start;
      body.append(replay);
      replay.focus({preventScroll:true});
    }, 1200);
  };
  if (!dialog.open) dialog.showModal();
  title.focus();
}
function start() {
  clearTimeout(timer);
  if (!checking) return messageTutorial();
  title.textContent = checking ? '2 of 3 · Enter A Sample' : 'Message Tutorial';
  el('lessonExit').textContent = checking ? 'Exit Check' : 'Skip Tutorial';
  body.innerHTML = `
    <p class="courseStep">Sample delivery desk · Ungraded</p>
    <p>Draft a pickup request. Try a blank submission first to see where input errors appear.</p>
    <form><label for="lessonDraft">Pickup code · Example 1234</label>
    <input id="lessonDraft" inputmode="numeric" autocomplete="off" aria-describedby="lessonState">
    <p role="status" id="lessonState">Draft · Nothing sent</p>
    <button class="primary">Submit Sample</button></form>`;
  const input = el('lessonDraft'), status = el('lessonState'), form = body.querySelector('form');
  input.oninput = () => {
    input.removeAttribute('aria-invalid');
    status.textContent = 'Draft · Nothing sent';
  };
  form.onsubmit = event => {
    event.preventDefault();
    if (input.disabled) return;
    if (!/^\d{4}$/.test(input.value.trim())) {
      input.setAttribute('aria-invalid','true');
      status.textContent = 'Enter four digits. Your draft is still here.';
      input.focus();
      return;
    }
    input.disabled = form.querySelector('button').disabled = true;
    status.textContent = 'Submitted · Waiting for the sample reply…';
    timer = setTimeout(() => {
      status.textContent = 'Delivery desk · Pickup confirmed. The sample is complete.';
      form.querySelector('button').hidden = true;
      el('lessonExit').textContent = 'Return';
      const replay = document.createElement('button');
      replay.type = 'button';
      replay.textContent = checking ? 'Review Reply' : 'Replay Tutorial';
      replay.onclick = checking ? reviewSample : start;
      body.append(replay);
      el('lessonExit').focus();
    },1200);
  };
  if (!dialog.open) dialog.showModal();
  title.focus();
}
function reviewSample() {
  title.textContent = '3 of 3 · Review The Reply';
  body.innerHTML = '<p>Delivery desk · Pickup confirmed.</p><p>What is the current status?</p><button>Still A Draft</button> <button>Confirmed</button><p role="status"></p>';
  const [draft,confirmed] = body.querySelectorAll('button');
  draft.onclick = () => { body.querySelector('[role=status]').textContent = 'Read the delivery desk reply again.'; };
  confirmed.onclick = () => {
    title.textContent = 'Interface Check Complete';
    body.innerHTML = '<p>You opened a task, submitted a form and reviewed a reply. This ungraded check does not change your progress.</p>';
    el('lessonExit').textContent = 'Return Home';
    el('lessonExit').focus();
  };
  title.focus();
}
el('interfaceCheck').onclick = () => {
  checking = true;
  title.textContent = '1 of 3 · Find The Task';
  body.innerHTML = '<p>Ungraded example · Open the task list and choose Pickup.</p><details><summary>Task List</summary><button>Pickup</button></details>';
  body.querySelector('button').onclick = start;
  el('lessonExit').textContent = 'Exit Check';
  dialog.showModal();
  title.focus();
};
for (const id of ['messageLesson','introLesson','messageReplay']) el(id).onclick = () => { checking = false; start(); };
el('lessonExit').onclick = () => dialog.close();
dialog.onclose = () => { clearTimeout(timer); body.replaceChildren(); };
dialog.onkeydown = e => e.stopPropagation();

// Load the isolated tutorial only while it is in use.
el('mapLesson').onclick = () => {
  const dialog = document.createElement('dialog');
  dialog.className = 'mapLessonDialog';
  dialog.setAttribute('aria-label', 'Map Controls Tutorial');
  dialog.innerHTML = '<button type="button">Exit Tutorial</button><iframe title="Map Controls Tutorial" src="./components/map-tutorial.html"></iframe>';
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.onkeydown = event => event.stopPropagation();
  dialog.onclose = () => {
    dialog.remove();
    el('mapLesson').focus();
  };
  document.body.append(dialog);
  dialog.showModal();
};
