// A self-contained sample. No imports from activity, scoring or persistence code.
const el = id => document.getElementById(id);
const dialog = el('lesson'), body = el('lessonBody'), title = el('lessonTitle');
let timer;
function start() {
  clearTimeout(timer);
  title.textContent = 'Message Tutorial';
  el('lessonExit').textContent = 'Skip Tutorial';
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
      replay.textContent = 'Replay Tutorial';
      replay.onclick = start;
      body.append(replay);
      el('lessonExit').focus();
    },1200);
  };
  if (!dialog.open) dialog.showModal();
  title.focus();
}
for (const id of ['messageLesson','introLesson','messageReplay']) el(id).onclick = start;
el('lessonExit').onclick = () => dialog.close();
dialog.onclose = () => { clearTimeout(timer); body.replaceChildren(); };
dialog.onkeydown = e => e.stopPropagation();
