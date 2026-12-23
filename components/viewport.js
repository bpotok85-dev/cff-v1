import { appState } from '../js/session.js';
import { camera } from '../js/terrain-views.js';
import { PAN_LIMIT, SECTOR, clamp } from '../js/core.js';
import { $, canvas, mapView, scale, ui, view } from '../js/state.js';
import { requestDraw } from './canvas.js';
import { clampMap, fitMap, screenToWorld, zoomMap } from './map.js';
import { setTool, updatePlotReadouts } from './plotting.js';
import { syncOverlay } from './reference.js';

/* ================= Sizing & interaction ================= */
const vp = $('viewport');
function setCanvasScale(c) {
  c.setTransform(c.canvas.width / appState.cssW, 0, 0, c.canvas.height / appState.cssH, 0, 0);
}
function resize() {
  const width = canvas.getBoundingClientRect().width;
  if (!width) return; // hidden on the home page
  const minHeight = appState.target?.practice?.item === 'height' ? 360 : 300;
  const height = vp.classList.contains('mapExpanded') ? vp.clientHeight : Math.round(Math.max(minHeight, Math.min(width * 0.6, window.innerHeight * 0.72)));
  const ratio = window.devicePixelRatio || 1;
  if (width === appState.cssW && height === appState.cssH && ratio === appState.dpr && canvas.style.height) return;
  appState.cssW = width; appState.cssH = height; appState.dpr = ratio;
  if (appState.target?.terrainOnly) view.az = limitAzimuth(view.az);
  canvas.style.height = appState.cssH + 'px';
  canvas.width = Math.round(appState.cssW * appState.dpr);
  canvas.height = Math.round(appState.cssH * appState.dpr);
  if (mapView.layout !== 'manual') mapView.fitted = false;
  if (view.map && !mapView.fitted) fitMap(mapView.layout !== 'fit');
  appState.staticKey = ''; requestDraw();
}
// Resize on the next frame using the latest layout, including height and density changes.
let roQueued = false;
function queueResize() {
  if (roQueued) return;
  roQueued = true;
  requestAnimationFrame(() => { roQueued = false; resize(); });
}
new ResizeObserver(queueResize).observe(vp);
window.addEventListener('resize', queueResize);
function watchDensity() {
  const query = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
  query.addEventListener('change', () => { watchDensity(); queueResize(); }, { once: true });
}
watchDensity();
function limitAzimuth(az) {
  if (!appState.target?.terrainOnly) return clamp(az, SECTOR-PAN_LIMIT, SECTOR+PAN_LIMIT);
  const [left,right] = camera().sweep;
  const half = Math.min((right-left)/2, appState.cssW/(2*scale()));
  return clamp(az,left+half,right-half);
}
function pan(dAz, dEl) {
  view.az = limitAzimuth(view.az + dAz);
  view.el = clamp(view.el + dEl, -420, 220);
  requestDraw();
}
let drag = null;
canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false }; canvas.setPointerCapture(e.pointerId); canvas.classList.add('dragging'); });
canvas.addEventListener('pointermove', e => {
  if (view.map && e.pointerType === 'mouse') { appState.mapHover = screenToWorld(e); requestDraw(); }
  if (!drag) return;
  if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 4) drag.moved = true;
  if (view.map) { if (drag.moved) { mapView.layout = 'manual'; mapView.cx -= (e.clientX - drag.x) * mapView.mpp; mapView.cy += (e.clientY - drag.y) * mapView.mpp; clampMap(); requestDraw(); } }
  else { const s = scale(); pan(-(e.clientX - drag.x) / s, (e.clientY - drag.y) / s); }
  drag.x = e.clientX; drag.y = e.clientY;
});
const endDrag = () => { drag = null; canvas.classList.remove('dragging'); };
canvas.addEventListener('pointerup', e => {
  if (view.map && drag && !drag.moved) {
    const p = screenToWorld(e);
    if (appState.target?.terrainOnly) {
      appState.opPlot = p;
      $('checkPosition').disabled = false;
      $('positionFeedback').textContent = '';
    } else if (appState.mapTool === 'op') { appState.opPlot = p; setTool('tgt'); $('opCheckMsg').textContent = ''; }
    else if (appState.mapTool === 'ends') { appState.ends[appState.endNext] = p; appState.endNext = (appState.endNext + 1) % 4; }
    else appState.tgtPlot = p;
    updatePlotReadouts();
  }
  endDrag();
});
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('pointerleave', () => { if (appState.mapHover) { appState.mapHover = null; requestDraw(); } });
canvas.addEventListener('wheel', e => {
  if (view.bino) { e.preventDefault(); if (Math.abs(e.deltaY) > 2) setZoom(e.deltaY > 0 ? 'full' : 'true'); return; }
  if (!view.map) return; e.preventDefault(); zoomMap(Math.exp(e.deltaY * 0.0015), screenToWorld(e));
}, { passive: false });
function setZoom(z) { if (view.zoom === z) return; view.zoom = z; syncViewButtons(); requestDraw(); }
$('zTrue').addEventListener('click', () => setZoom('true'));
$('zFull').addEventListener('click', () => setZoom('full'));
canvas.addEventListener('dblclick', e => {
  if (view.map) return;
  if (view.bino) { setView('eye'); return; }
  const r = canvas.getBoundingClientRect(), s = scale();
  pan((e.clientX - r.left - appState.cssW / 2) / s, -(e.clientY - r.top - appState.cssH / 2) / s);
  setView('bino');
});
function setView(kind) {
  view.bino = kind === 'bino'; view.map = kind === 'map';
  if (view.map && !mapView.fitted) fitMap(mapView.layout !== 'fit');
  if (!view.map) appState.mapHover = null;
  canvas.classList.toggle('map', view.map);
  const simple = appState.course?.n <= 5;
  $('clearPoint').hidden = !simple;
  $('mapTools').hidden = !view.map || simple; $('plotBar').hidden = !view.map || !!appState.target?.terrainOnly;
  $('terrainBar').hidden = !view.map || !appState.target?.terrainOnly;
  $('terrainMap').hidden = view.map; syncOverlay();
  syncViewButtons(); requestDraw();
}
const setBino = on => setView(on ? 'bino' : 'eye');
function expandMap(on) {
  vp.classList.toggle('mapExpanded', on);
  $('mapExpand').setAttribute('aria-pressed', String(on));
  $('mapExpand').textContent = on ? 'Exit Full Window' : 'Full Window';
  resize();
}
$('mapExpand').addEventListener('click', () => expandMap(!vp.classList.contains('mapExpanded')));
$('mapFit').addEventListener('click', () => { fitMap(false); requestDraw(); });
$('mapFill').addEventListener('click', () => { fitMap(true); requestDraw(); });
$('mapIn').addEventListener('click', () => zoomMap(0.8));
$('mapOut').addEventListener('click', () => zoomMap(1.25));
$('clearPoint').addEventListener('click', () => {
  appState.tgtPlot = null;
  $('pbMsg').hidden = true;
  updatePlotReadouts();
  requestDraw();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && vp.classList.contains('mapExpanded') && !document.querySelector('dialog[open]')) expandMap(false);
});
function syncViewButtons() {
  if (appState.target?.terrainOnly && !view.map) view.az = limitAzimuth(view.az);
  $('mapDisplay').hidden = !view.map;
  if (!view.map && vp.classList.contains('mapExpanded')) expandMap(false);
  ui.vEye.setAttribute('aria-pressed', String(!view.bino && !view.map));
  ui.vBino.setAttribute('aria-pressed', String(view.bino));
  ui.vMap.setAttribute('aria-pressed', String(view.map));
  $('zoomSeg').hidden = !view.bino;
  $('zTrue').setAttribute('aria-pressed', String(view.zoom === 'true'));
  $('zFull').setAttribute('aria-pressed', String(view.zoom === 'full'));
}
ui.vEye.addEventListener('click', () => setView('eye'));
ui.vBino.addEventListener('click', () => setView('bino'));
ui.vMap.addEventListener('click', () => setView('map'));

export { pan, resize, setCanvasScale, setView, setZoom, syncViewButtons };
