// A self-contained sample. No imports from activity, scoring or persistence code.
const el = id => document.getElementById(id);
const dialog = el('lesson'), body = el('lessonBody'), title = el('lessonTitle');
let timer, checking = false;
function start() {
  clearTimeout(timer);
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
