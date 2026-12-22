import { appState } from '../js/session.js';
import { AGENCIES, elOf, otFactor, otOffsets, polarToXY, posreps, xyToGrid, xyToPolar } from '../js/core.js';
import { ground } from '../js/terrain.js';
import { view } from '../js/state.js';
import { buildGroup, makeSquad, makeTracks, visible } from '../js/targets.js';
import { PERF, requestDraw } from '../components/canvas.js';
import { buildMap } from '../components/map.js';
import { setView } from '../components/viewport.js';
import { timers } from '../js/mission.js';
import { EFF_ORDER, evalEffects } from '../js/effects.js';
import { idealCall, judgeCorrection } from '../js/adjustment.js';

// Read-only hook for the automated test harness.
window.__cffPerf = { read: () => ({ ...PERF }), reset: () => { for (const k in PERF) PERF[k] = 0; }, buildMap: () => { const t = performance.now(); buildMap(); return performance.now() - t; } };
window.__cffTest = () => ({ target: appState.target, mission: appState.mission, prog: appState.prog, course: appState.course, free: appState.free, mode: appState.mode, M81: appState.M81, otOffsets, otFactor, judgeCorrection, idealCall, visible, ground, xyToGrid, AGENCIES, agencyKey: appState.agencyKey, posreps, opPlot: appState.opPlot, tgtPlot: appState.tgtPlot, timers: timers.size });

// Scene staging for screenshot comparisons (test harness only): place a target, bursts and the view.
window.__cffScene = {
  target(type, az, R, psiDeg, grouped) { const p = polarToXY(az, R); appState.target = { type, R, az, g: ground(az, R), psi: psiDeg * Math.PI / 180, x: p.x, y: p.y, state: 'INTACT', impacts: [], men: type === 'inf' ? makeSquad() : null }; if (grouped) buildGroup(appState.target); appState.target.tracks = appState.target.route ? makeTracks({ type, ...appState.target.route, az }, 90) : makeTracks(appState.target); evalEffects(); appState.staticKey = ''; requestDraw(); },
  setStates(list) { if (appState.target.group) appState.target.group.forEach((e, i) => { e.state = list[i] || 'INTACT'; }); else appState.target.state = list[0]; if (appState.target.group) { const r = appState.target.group.map(e => EFF_ORDER.indexOf(e.state)).sort((a, b) => b - a); appState.target.state = EFF_ORDER[r[1]]; } appState.target.sig = (list || []).join(','); appState.staticKey = ''; requestDraw(); },
  burst(dx, dy, sc, age) { const x = appState.target.x + dx, y = appState.target.y + dy, q = xyToPolar(x, y); appState.bursts.push({ x, y, az: q.az, R: q.R, el: elOf(ground(q.az, q.R), q.R), t0: performance.now() - age * 1000, sc }); requestDraw(); },
  clear() { appState.bursts = []; requestDraw(); },
  nearHit(age, i) { const e = appState.target.group ? appState.target.group[i == null ? 1 : i] : appState.target; e.lastEcrHit = performance.now() - age * 1000; requestDraw(); },
  look(az, el, kind, zoom) { view.az = az; view.el = el; view.zoom = zoom || 'true'; setView(kind); },
};
