// UI preferences are independent of the course save and developer runs.
const key = 'cff-reading-options-v1';
const byId = id => document.getElementById(id);
const options = byId('readingOptions');
const controls = [...options.querySelectorAll('input,select')];
let seen = new Set();
let readable = true;
try {
  const saved = JSON.parse(localStorage.getItem(key)) || {};
  if (Array.isArray(saved.seen)) seen = new Set(saved.seen.filter(x => typeof x === 'string'));
  for (const el of controls) {
    const value = saved[el.id];
    if (el.type === 'checkbox' && typeof value === 'boolean') el.checked = value;
    if (el.options && [...el.options].some(o => o.value === value)) el.value = value;
  }
} catch {
  readable = false;
  byId('prefWarning').hidden = false;
}

function save() {
  if (!readable) return;
  const data = {seen:[...seen]};
  for (const el of controls) data[el.id] = el.type === 'checkbox' ? el.checked : el.value;
  try {
    localStorage.setItem(key,JSON.stringify(data));
    byId('prefWarning').hidden = true;
  } catch { byId('prefWarning').hidden = false; }
}
function apply() {
  byId('modelDelay').disabled = !byId('autoModel').checked;
  document.documentElement.classList.toggle('lessMotion',byId('lessMotion').checked);
}
options.addEventListener('change', () => { apply(); save(); });
apply();

export const modelDelay = () => byId('autoModel').checked ? Number(byId('modelDelay').value) : 0;
export const toastDelay = () => Number(byId('toastDelay').value);
export function fullIntroduction(id, developer) {
  if (developer || !byId('practiceNotice').hidden) return true;
  const first = !seen.has(id);
  if (first) { seen.add(id); save(); }
  return first || byId('fullIntro').checked;
}
