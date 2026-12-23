import { appState } from '../js/session.js';
import { GZD, MIL, SQ, fmtAz, polarToXY, xyToGrid, xyToPolar } from '../js/core.js';
import { BUTTE, HILL, KNOLL, LANDMARKS, altAt } from '../js/terrain.js';
import { $, TRUE_OP, level, mapView } from '../js/state.js';
import { requestDraw } from './canvas.js';
import { clampMap } from './map.js';
import { fmtN } from '../js/stats.js';
import { pad4 } from '../js/parser.js';

/* ---------- Map plotting tools ---------- */
function setTool(t) { appState.mapTool = t; $('toolOp').setAttribute('aria-pressed', String(t === 'op')); $('toolTgt').setAttribute('aria-pressed', String(t === 'tgt')); $('toolEnds').setAttribute('aria-pressed', String(t === 'ends')); requestDraw(); }
$('toolEnds').addEventListener('click', () => setTool('ends'));
// A–B measurement: length, attitude (grid azimuth of the A–B axis, 0–3199, as sent in a call) and the midpoint.
const PT = 'ABCD';
// Four corners, in order round the area: length and width are the means of the longer and shorter pairs of
// opposite sides, attitude is the grid azimuth of the longer pair (0–3199), center is the mean of the corners.
function rectInfo() {
  if (appState.ends.some(p => !p)) return null;
  const side = (a, b) => ({ x: appState.ends[b].x - appState.ends[a].x, y: appState.ends[b].y - appState.ends[a].y }), sAB = side(0, 1), sBC = side(1, 2), sDC = side(3, 2), sAD = side(0, 3), len = v => Math.hypot(v.x, v.y);
  const p1 = (len(sAB) + len(sDC)) / 2, p2 = (len(sBC) + len(sAD)) / 2, longAB = p1 >= p2, ax = longAB ? { x: sAB.x + sDC.x, y: sAB.y + sDC.y } : { x: sBC.x + sAD.x, y: sBC.y + sAD.y };
  return { len: Math.max(p1, p2), wid: Math.min(p1, p2), att: xyToPolar(ax.x, ax.y).az % (MIL / 2), mid: { x: appState.ends.reduce((a, p) => a + p.x, 0) / 4, y: appState.ends.reduce((a, p) => a + p.y, 0) / 4 } };
}
function endsInfo() {
  const [A, B] = appState.ends; if (!A || !B) return null;
  const q = xyToPolar(B.x - A.x, B.y - A.y), mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
  return { len: q.R, att: q.az % (MIL / 2), mid };
}
$('toolOp').addEventListener('click', () => setTool('op'));
$('toolTgt').addEventListener('click', () => setTool('tgt'));
LANDMARKS[0].label = `Radio mast · Hill ${altAt(HILL.x, HILL.y)}`;
LANDMARKS[1].label = 'Water tower · Copper Wells';
LANDMARKS[2].label = `Butte ${altAt(BUTTE.x, BUTTE.y)} · summit`;
LANDMARKS[3].label = `Knoll ${altAt(KNOLL.x, KNOLL.y)} · summit`;
for (const L of LANDMARKS) { const o = document.createElement('option'); o.value = L.id; o.textContent = L.label; $('lmSel').appendChild(o); }
function updatePlotReadouts() {
  const basic = level() === 'basic';
  $('opRead').textContent = !appState.opPlot ? 'My OP: not plotted'
    : basic ? `My OP: ${xyToGrid(appState.opPlot.x, appState.opPlot.y)} · alt ${altAt(appState.opPlot.x, appState.opPlot.y)} m` : 'My OP: plotted. Read its grid off the map.';
  if (!appState.tgtPlot) $('tgtRead').textContent = 'Target: not plotted';
  else {
    const q = appState.opPlot ? xyToPolar(appState.tgtPlot.x - appState.opPlot.x, appState.tgtPlot.y - appState.opPlot.y) : null;
    $('tgtRead').textContent = `Target: ${GZD} ${SQ} ${xyToGrid(appState.tgtPlot.x, appState.tgtPlot.y)}${q ? ` · grid az ${fmtAz(q.az)} / ${fmtN(Math.round(q.R))} m from my OP` : ''}`;
  }
  $('opCheck').hidden = !(basic && appState.opPlot && appState.mode === 'cff');
  const E = endsInfo(), Q = rectInfo(), marked = appState.ends.map((p, i) => p ? PT[i] : '').join('');
  $('endsRead').textContent = Q ? `Rectangle A–B–C–D: ${fmtN(Math.round(Q.len))} × ${fmtN(Math.round(Q.wid))} m · attitude ${pad4(Math.round(Q.att / 10) * 10)} grid · center ${GZD} ${SQ} ${xyToGrid(Q.mid.x, Q.mid.y)}`
    : E ? `A–B: ${fmtN(Math.round(E.len))} m (radius ${fmtN(Math.round(E.len / 2))}) · attitude ${pad4(Math.round(E.att / 10) * 10)} grid · midpoint ${GZD} ${SQ} ${xyToGrid(E.mid.x, E.mid.y)}${marked.length > 2 ? ` · marked ${marked}` : ''}`
    : marked ? `Marked ${marked}` : 'A–D: not marked';
  if (Q) { const sd = (a, b) => { const q = xyToPolar(appState.ends[b].x - appState.ends[a].x, appState.ends[b].y - appState.ends[a].y); return `${PT[a]}→${PT[b]} ${pad4(Math.round(q.az))} · ${fmtN(Math.round(q.R))} m`; }; $('endsRead').textContent += ` · sides (grid az): ${sd(0, 1)}; ${sd(1, 2)}; ${sd(2, 3)}; ${sd(3, 0)}`; }
  requestDraw();
}
$('opCheck').addEventListener('click', () => {
  if (!appState.opPlot) return;
  const d = Math.hypot(appState.opPlot.x, appState.opPlot.y);
  $('opCheckMsg').textContent = d <= 100 ? `Within ${Math.max(10, Math.round(d / 10) * 10)} m. Good terrain association.` : `About ${fmtN(Math.round(d / 50) * 50)} m off. Recheck which road bend and wash you are looking at.`;
});
$('lmDraw').addEventListener('click', () => {
  const az = parseFloat($('lmAz').value);
  if (!(az >= 0 && az < 6400)) { $('opCheckMsg').textContent = 'Enter the azimuth you read to the landmark (0–6399 mils).'; return; }
  appState.backAz = appState.backAz.filter(b => b.id !== $('lmSel').value); appState.backAz.push({ id: $('lmSel').value, az }); requestDraw();
});
const plotOrigin = () => appState.opPlot || (appState.mode === 'cff' ? null : { x: 0, y: 0 });
// Plain button + Enter key (no form submission, no browser number validation).
function plotPoint(which) {
  if (appState.target?.terrainOnly) return;
  const msg = $('pbMsg'), say = t => { msg.textContent = t; msg.hidden = !t; msg.classList.remove('ok'); };
  try {
    const num = v => { const t = String(v).replace(/[,\s]/g, '').replace(/[^\d.]/g, ''); return t ? parseFloat(t) : NaN; };
    const d = num($('pbDir').value), r = num($('pbDist').value), o = plotOrigin() || TRUE_OP();
    if (!(d >= 0 && d < 6400)) return say('Direction is grid mils, 0–6399.');
    if (!(r > 0 && r <= 20000)) return say('Enter a distance in meters.');
    const q = polarToXY(d, r), pt = { x: o.x + q.x, y: o.y + q.y };
    if (which >= 0 && which <= 3) { appState.ends[which] = pt; appState.endNext = (which + 1) % 4; updatePlotReadouts(); say(`Marked ${PT[which]} at ${pad4(Math.round(d))} / ${fmtN(Math.round(r))} m → ${GZD} ${SQ} ${xyToGrid(pt.x, pt.y)}`); msg.classList.add('ok'); return; }
    appState.tgtPlot = pt;
    // bring the plot into view if it is off the visible map
    const hw = appState.cssW / 2 * mapView.mpp, hh = appState.cssH / 2 * mapView.mpp;
    if (Math.abs(appState.tgtPlot.x - mapView.cx) > hw * 0.85 || Math.abs(appState.tgtPlot.y - mapView.cy) > hh * 0.85) {
      mapView.cx = (o.x + appState.tgtPlot.x) / 2; mapView.cy = (o.y + appState.tgtPlot.y) / 2;
      mapView.mpp = Math.max(mapView.mpp, Math.hypot(appState.tgtPlot.x - o.x, appState.tgtPlot.y - o.y) * 1.6 / Math.min(appState.cssW, appState.cssH)); clampMap();
    }
    updatePlotReadouts();
    say(`Plotted ${pad4(Math.round(d))} / ${fmtN(Math.round(r))} m → ${GZD} ${SQ} ${xyToGrid(appState.tgtPlot.x, appState.tgtPlot.y)}`); msg.classList.add('ok');
  } catch (err) { say(`Could not plot: ${err.message}`); msg.classList.remove('ok'); }
}
// Delegated on the document so the button works however the page was updated or embedded.
document.addEventListener('click', e => { if (e.target && e.target.closest && e.target.closest('#pbGo')) { e.preventDefault(); plotPoint(); } });
document.addEventListener('click', e => { const b = e.target && e.target.closest && e.target.closest('#pbA, #pbB, #pbC, #pbD'); if (b) { e.preventDefault(); plotPoint(PT.indexOf(b.id.slice(2))); } });
['pbDir', 'pbDist'].forEach(id => $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); plotPoint(); } }));
$('clearPlots').addEventListener('click', () => { appState.opPlot = TRUE_OP(); appState.tgtPlot = null; appState.backAz = []; appState.ends = [null, null, null, null]; appState.endNext = 0; $('opCheckMsg').textContent = ''; setTool('tgt'); updatePlotReadouts(); });

export { PT, endsInfo, plotOrigin, rectInfo, setTool, updatePlotReadouts };
