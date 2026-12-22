import { appState } from '../js/session.js';
import { $, level, mapView, scale, ui, view } from '../js/state.js';
import { newTarget } from '../js/targets.js';
import { requestDraw } from './canvas.js';
import { clampMap, zoomMap } from './map.js';
import { pan, setView, setZoom } from './viewport.js';
import { radioMode } from '../js/navigation.js';

ui.compass.addEventListener('change', requestDraw);
function syncInputMode() {
  const sh = ui.inputMode.querySelector('option[value="short"]');
  sh.disabled = level() !== 'basic';
  if (sh.disabled && ui.inputMode.value === 'short') ui.inputMode.value = 'full';
  $('keysCard').hidden = !radioMode() || ui.inputMode.value === 'full';
}
ui.level.addEventListener('change', () => { if (appState.free) { syncInputMode(); newTarget(); } });
ui.band.addEventListener('change', newTarget);
$('newTgt').addEventListener('click', newTarget);
window.addEventListener('keydown', e => {
  if ($('debrief').open || $('levelIntro').open || $('stageReview').open) return;
  if (e.target.closest && e.target.closest('input,select,textarea')) return;
  if (e.key === 'm' || e.key === 'M') { setView(view.map ? 'eye' : 'map'); return; }
  if (e.key === 'b' || e.key === 'B') { setView(view.bino ? 'eye' : 'bino'); return; }
  if ((e.key === 'z' || e.key === 'Z') && view.bino) { setZoom(view.zoom === 'full' ? 'true' : 'full'); return; }
  if (view.map) {
    const d = (e.shiftKey ? 200 : 40) * mapView.mpp;
    const mv = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] }[e.key];
    if (mv) { mapView.cx += mv[0]; mapView.cy += mv[1]; clampMap(); requestDraw(); e.preventDefault(); }
    else if (e.key === '+' || e.key === '=') zoomMap(1 / 1.25);
    else if (e.key === '-' || e.key === '_') zoomMap(1.25);
    return;
  }
  const s = scale(), k = (e.shiftKey ? 40 : 4) / s;
  if (e.key === 'ArrowLeft') { pan(-k, 0); e.preventDefault(); }
  else if (e.key === 'ArrowRight') { pan(k, 0); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { pan(0, k); e.preventDefault(); }
  else if (e.key === 'ArrowDown') { pan(0, -k); e.preventDefault(); }
});

export { syncInputMode };
