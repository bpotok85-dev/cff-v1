import { studentKey } from './learning.js';
import { appState } from './session.js';
import { $, ui } from './state.js';

/* ================= Stats ================= */
const STORE = studentKey('cff-trainer-stats-v2');
appState.stats = { n: 0, go: 0, errSum: 0, missions: 0, effects: 0, adjSum: 0 };
try { const s = JSON.parse(localStorage.getItem(STORE)); if (s && typeof s === 'object') for (const k of Object.keys(appState.stats)) if (Number.isFinite(s[k]) && s[k] >= 0) appState.stats[k] = s[k]; } catch (_) {}   // numbers only
function saveStats() { if (appState.practice || appState.prog?.all) return; try { localStorage.setItem(STORE, JSON.stringify(appState.stats)); } catch (_) {} }
function renderStats() {
  ui.stats.innerHTML = `<div><span>Range drills</span><b>${appState.stats.n}</b></div>
    <div><span>GO rate</span><b>${appState.stats.n ? Math.round(100 * appState.stats.go / appState.stats.n) + '%' : '—'}</b></div>
    <div><span>Missions</span><b>${appState.stats.missions}</b></div>
    <div><span>Effects</span><b>${appState.stats.missions ? Math.round(100 * appState.stats.effects / appState.stats.missions) + '%' : '—'}</b></div>
    <div><span>Adj rds avg</span><b>${appState.stats.missions ? (appState.stats.adjSum / appState.stats.missions).toFixed(1) : '—'}</b></div>`;
}
$('resetStats').addEventListener('click', () => { if (appState.prog.all) return; appState.stats = { n: 0, go: 0, errSum: 0, missions: 0, effects: 0, adjSum: 0 }; saveStats(); renderStats(); });
const fmtN = (v, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

export { fmtN, renderStats, saveStats };
