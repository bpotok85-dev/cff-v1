import { $ } from '../js/state.js';
import { enterFree, enterLevels } from '../js/navigation.js';

/* ---------- Battleboard tabs ---------- */
const tabBtns = [...document.querySelectorAll('#boardTabs [role=tab]')];
let tabSel = 'formatCard';
function syncTabs() {
  for (const b of tabBtns) { const h = $(b.dataset.panel).hidden; if (b.hidden !== h) b.hidden = h; }
  if ($(tabSel).hidden) { const first = tabBtns.find(b => !b.hidden); if (first) tabSel = first.dataset.panel; }
  for (const b of tabBtns) { const on = b.dataset.panel === tabSel; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; $(b.dataset.panel).classList.toggle('on', on); }
}
function selectTab(id) { tabSel = id; syncTabs(); }
tabBtns.forEach(b => b.addEventListener('click', () => selectTab(b.dataset.panel)));
// Watch only the panels (not the tab buttons), so updating a button can't re-trigger the observer.
const tabObs = new MutationObserver(syncTabs);
tabBtns.forEach(b => tabObs.observe($(b.dataset.panel), { attributes: true, attributeFilter: ['hidden'] }));
$('keysBtn').addEventListener('click', () => { const h = $('keysHelp'); h.hidden = !h.hidden; $('keysBtn').setAttribute('aria-expanded', String(!h.hidden)); });
$('mLevels').addEventListener('click', enterLevels);
$('mFree').addEventListener('click', enterFree);

export { selectTab };
