import { numberOf, FORMAT } from '../levels/index.js';
import { createGuide } from './onboarding.js';

export function initializeHome({host, levels, progress, actions = {}, features = {}, onDismiss}) {
  const root = document.createElement('div');
  root.className = 'cff-ui-home';
  root.innerHTML = `<button type="button">Help &amp; Tutorials</button>
    <dialog class="cff-ui-welcome" aria-label="Welcome To The Trainer">
      <strong>Welcome To The Trainer</strong>
      <p>Choose Start or Continue to play. Replay the tour anytime in Help &amp; Tutorials.</p>
      <div class="cff-ui-actions"><button type="button" class="primary">Start Introduction</button><button type="button">Skip Introduction</button></div>
    </dialog>`;
  host.append(root);
  const [help, start, skip] = root.querySelectorAll('button');
  const welcome = root.querySelector('dialog');
  let dismissed = !features.welcome;
  const dismiss = () => {
    welcome.removeAttribute('open');
    if (!dismissed) { dismissed = true; onDismiss?.(); }
  };
  const guide = createGuide(root, dismiss);
  help.onclick = () => guide.open(help);
  skip.onclick = () => { dismiss(); help.focus(); };
  start.onclick = () => guide.open(start, true, help);
  welcome.onkeydown = e => { if (e.key === 'Escape') skip.click(); };
  for (const [id,title] of Object.entries({practice:'Practice Completed Stages', mistakes:'Review Previous Mistakes', summary:'Learning Summary'})) {
    if (!features[id] || typeof actions[id] !== 'function') continue;
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = title; button.onclick = actions[id];
    root.insertBefore(button,welcome);
  }
  function update(state) {
    welcome.toggleAttribute('open', !dismissed && !state.developer && !state.started);
    for (const level of levels) {
      const row = host.querySelector('[data-lv="'+level.n+'"] .st');
      if (!row) continue;
      const count = state.counts[level.n] || 0;
      row.style.setProperty('--cff-progress', 100*count/level.stages+'%');
    }
  }
  update(progress);
  return { update, destroy() { guide.destroy(); root.remove(); } };
}

// Only trusted local level definitions supply markup labels.
export function playerRow(level, open, passed, count) {
  const status = passed ? `Complete · ${level.stages}/${level.stages}`
    : open ? `In Progress · Stage ${count}/${level.stages} Complete` : `Locked · 0/${level.stages}`;
  return `<button type="button" data-lv="${level.n}" ${open ? '' : 'disabled'}>
    <span class="num">${numberOf(level.n)}</span><span class="nm">${level.name}</span>
    <span class="st${passed ? ' ok' : ''}">${status}</span></button>`;
}
