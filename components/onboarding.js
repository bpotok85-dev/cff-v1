const steps = [
  ['Choose A Level', 'Open an available row. Completing a level unlocks the next one.', '01 · Shapes|Complete'],
  ['Read Your Progress', 'The fraction counts finished stages. Here, one of three is complete and two remain.', '02 · Patterns|Stage 1/3'],
  ['Resume Later', 'Continue opens your first unfinished level at its saved stage. Use the same browser and site to keep your progress.', 'Continue · Level 2'],
  ['Read The Review', 'Check the result first. If you see Try Again, review the feedback and retry. You keep completed stages.', 'Try Again|Review the highlighted item'],
  ['Find Help', 'On Home, open Help & Tutorials to revisit these steps. Settings contains developer controls for testing.', 'Help & Tutorials'],
  ['Return Home', 'Select Home to leave an activity. An unfinished attempt may restart. Check for storage warnings before closing this tab.', 'Home|Levels']
];
const topics = [
  ['Understanding Levels', 'Each row contains stages. Complete all stages in the current level to unlock the next row. You can revisit completed levels.'],
  ['Understanding Progress', 'The top count shows completed levels. Each row counts completed stages. A partial stage may have its own counter inside the activity.'],
  ['Understanding Feedback', 'Read the stage result and any details below it. Retry repeats the current stage. Continue moves forward when the stage has passed.'],
  ['Navigation And Controls', 'Select Home to leave the current attempt. Use Levels to access activities. Tab moves focus, Enter activates a focused button and Escape closes this guide.'],
  ['Frequently Asked Questions', 'Where is my progress? This site saves progress in this browser. Clearing site data may erase it. Why is a level locked? Complete the preceding level first.']
];
export function createGuide(host, onFinish) {
  const dialog = document.createElement('dialog');
  dialog.className = 'cff-ui-guide';
  dialog.setAttribute('aria-labelledby','cff-ui-title');
  host.append(dialog);
  let trigger, index, touring;
  function render() {
    dialog.innerHTML = touring ? `
      <small>Introduction · ${index+1} of ${steps.length}</small>
      <h2 id="cff-ui-title" tabindex="-1">${steps[index][0]}</h2>
      <div class="cff-ui-example"><small>Example</small><strong>${steps[index][2].split('|').map((label,i) => i === (index === 1 ? 1 : 0) ? `<mark>${label}</mark>` : `<span>${label}</span>`).join('')}</strong></div>
      <p>${steps[index][1]}</p>
      <div class="cff-ui-actions">
        <button data-action="close">Skip</button>
        <button data-action="back" ${index ? '' : 'disabled'}>Back</button>
        <button data-action="next" class="primary">${index === steps.length-1 ? 'Finish Introduction' : 'Next'}</button>
      </div>` : `
      <h2 id="cff-ui-title" tabindex="-1">Help &amp; Tutorials</h2>
      <button class="primary" data-action="tour">Replay Introduction</button>
      ${topics.map(([title,copy])=>`<details><summary>${title}</summary><p>${copy}</p></details>`).join('')}
      <button data-action="close">Close</button>`;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    const heading = dialog.querySelector('h2');
    if (touring) heading.setAttribute('aria-describedby','cff-ui-copy');
    dialog.querySelector('p').id = 'cff-ui-copy';
    heading.focus({preventScroll:true});
  }
  dialog.onclick = event => {
    switch (event.target.dataset.action) {
      case 'tour': touring = true; index = 0; render(); break;
      case 'back': if (index) { index--; render(); } break;
      case 'next': if (++index < steps.length) render(); else dialog.close(); break;
      case 'close': dialog.close(); break;
    }
  };
  dialog.onclose = () => {
    if (touring) onFinish();
    trigger?.focus();
  };
  return {
    open(button, tour = false, restore = button) {
      trigger = restore; touring = tour; index = 0; render();
    },
    destroy() { dialog.onclose = dialog.onclick = null; dialog.remove(); }
  };
}
