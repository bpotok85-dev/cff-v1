import { firstMissionStage, isMissionLevel } from './stages.js';
import { appState } from './session.js';
import { AGENCIES, OBS_CS, PAN_LIMIT, SECTOR, TYPES, clamp, elOf, fmtAz, magOf, milToRad, polarToXY, posreps, xyToPolar } from './core.js';
import { TOWNS, ground, groundXY } from './terrain.js';
import { orientInfo, pickHeading } from './models.js';
import { $, canvas, level, mapView, ui, view } from './state.js';
import { buildTrench, pickRoadSpot } from '../levels/linear.js';
import { JUNCTION, buildArea } from '../levels/area.js';
import { rangeParts, showRangeStage } from '../components/range-ui.js';
import { showParts, LV_BANDS, STAGE_BANDS, stageOf } from './stages.js';
import { requestDraw } from '../components/canvas.js';
import { resize, syncViewButtons } from '../components/viewport.js';
import { setTool, updatePlotReadouts } from '../components/plotting.js';
import { syncOverlay } from '../components/reference.js';
import { clearFreeTimers } from './navigation.js';
import { nextSite } from './terrain-views.js';
import { FREE_WINDOW, saveProg } from './storage.js';
import { levelResult, renderLevelBar } from './progression.js';
import { fmtN } from './stats.js';
import { pad4 } from './parser.js';
import { startMission, stopMission, sys } from './mission.js';
import { startPresetMission } from '../levels/adjustment-ui.js';
import { evalEffects } from './effects.js';

/* ================= Target ================= */
const TYPE_WEIGHTS = [['t72', 0.25], ['bmp2', 0.2], ['btr80', 0.2], ['ural', 0.15], ['inf', 0.2]];
const VEHICLE_WEIGHTS = TYPE_WEIGHTS.filter(([type]) => type !== 'inf');
const VEHICLE_TOTAL = VEHICLE_WEIGHTS.reduce((sum, [, weight]) => sum + weight, 0);
function pickType() {
  const vehiclesOnly = isMissionLevel();
  let r = Math.random() * (vehiclesOnly ? VEHICLE_TOTAL : 1);
  for (const [k, w] of vehiclesOnly ? VEHICLE_WEIGHTS : TYPE_WEIGHTS) if ((r -= w) <= 0) return k;
  return 't72';
}
function makeSquad() {
  const n = 7 + Math.floor(Math.random() * 3), circle = Math.random() < 0.5, out = [];
  // Offset the ring and stagger the rows so figures don't line up in projection.
  for (let i = 0; i < n; i++) {
    const angle = (i + 0.23) * 2 * Math.PI / n;
    const dx = circle ? 17 * Math.cos(angle) : 34 * i / (n - 1) - 17;
    const dz = circle ? 17 * Math.sin(angle) : (i % 2 ? 9 : -9);
    out.push({ dx: dx + Math.random() - 0.5, dz: dz + Math.random() - 0.5 });
  }
  return out.sort((a, b) => b.dz - a.dz);
}
// Enemy groups (missions and Level 2): a halted convoy of three vehicles in a herringbone, pulled off alternate
// sides of the route and turned toward the threat, each in a hasty fighting position with a spoil berm in front; or an infantry squad dug into a
// trench line with two machine-gun positions. Level 1 keeps a single target in the open, so its size can be read.
// Off for now (6 Nov): single targets until levels for linear, rectangular and circular targets are added, each
// with a stated intent for the mission. The group builders, drawing and scoring stay in place for those levels.
// Status (10 Nov review). Dormant behind this flag, kept on purpose for a future "convoy / squad trench" target:
//   buildGroup() (convoy), the convoy branch of evalEffects (2 of 3 vehicles), t.route track marks, the squad
//   (non-linear) buildTrench() path, their report lines, and the three "Groups:" self-checks.
// Shared with live levels, so NOT dormant: worldFwd/relPsi/rot, tgtEls, placeEl, drawElement per element,
//   drawBerm (Level 6 flank BMPs), drawTrench (Level 6), EFF_ORDER and the group impact loop (Level 7 areas),
//   Level 2's nearest-element grading (single target today, so it grades the target itself).
const GROUP_TARGETS = false;
const worldFwd = (az, psi) => { const ta = milToRad(az), o = [Math.sin(ta), Math.cos(ta)], rt = [Math.cos(ta), -Math.sin(ta)]; return [Math.cos(psi) * rt[0] + Math.sin(psi) * o[0], Math.cos(psi) * rt[1] + Math.sin(psi) * o[1]]; };
const relPsi = (az, f) => { const ta = milToRad(az), o = [Math.sin(ta), Math.cos(ta)], rt = [Math.cos(ta), -Math.sin(ta)]; return Math.atan2(f[0] * o[0] + f[1] * o[1], f[0] * rt[0] + f[1] * rt[1]); };
const rot = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];
const tgtEls = () => !appState.target ? [] : appState.target.group || [appState.target];
function placeEl(x, y, f) { const q = xyToPolar(x, y); return { x, y, az: q.az, R: q.R, g: groundXY(x, y), fwd: f, psi: relPsi(q.az, f), state: 'INTACT', impacts: [], lastEcrHit: 0 }; }
function buildGroup(t) {
  if (t.type === 'inf') return buildTrench(t);
  // The route runs across the observer's view (within about 40° of broadside), so the three vehicles stand apart
  // rather than one behind another down the line of sight.
  const T = TYPES[t.type], ax = worldFwd(t.az, (Math.random() - 0.5) * 1.4 + (Math.random() < 0.5 ? 0 : Math.PI)), side = [-ax[1], ax[0]];
  const gap = 28 + Math.random() * 8, first = Math.random() < 0.5 ? 1 : -1, lat0 = 4 + Math.random() * 2;
  const sg = [first, -first, first];                              // rear, center, front alternate sides of the route
  const r0 = { x: t.x - side[0] * sg[1] * lat0, y: t.y - side[1] * sg[1] * lat0 };   // route point beside the center vehicle
  t.group = [-1, 0, 1].map((k, i) => {
    const along = k * (gap + (k ? (Math.random() - 0.5) * 6 : 0)), lat = sg[i] * (k ? lat0 + (Math.random() - 0.5) * 2 : lat0);
    const x = k ? r0.x + ax[0] * along + side[0] * lat : t.x, y = k ? r0.y + ax[1] * along + side[1] * lat : t.y;
    // Pulled off the route and turned toward the threat (the OP side), alternately left and right of it, so each
    // vehicle covers its own sector with its front, and its berm, toward the observer.
    const toObs = [-x / Math.hypot(x, y), -y / Math.hypot(x, y)], f = rot(toObs, -sg[i] * (0.3 + Math.random() * 0.35));
    const el = placeEl(x, y, f), hw = T.W / 2 + 1.6, c = [x + f[0] * (T.L / 2 + 1.7), y + f[1] * (T.L / 2 + 1.7)], pr = [-f[1], f[0]];
    el.berm = { c, f, pr, hw, h: 0.85, d: 1.5 };                 // spoil berm across the front: hides the lower hull
    return el;
  });
  t.psi = t.group[1].psi;
  t.route = { x: r0.x + ax[0] * (gap + 12), y: r0.y + ax[1] * (gap + 12), psi: relPsi(t.az, ax) };
  return t;
}
function groupVisible(t) {
  if (t.trench) return [...t.trench.pts.filter((_, i) => i % 5 === 0), t.trench.pts[t.trench.pts.length - 1], [t.x, t.y]].every(([x, y]) => { const q = xyToPolar(x, y); return visible(q.az, q.R, groundXY(x, y), 0.9); })
    && (t.trench.anchors || []).every(e => visible(e.az, e.R, e.g, 1.6));
  return (t.group || [t]).every(e => visible(e.az, e.R, e.g, TYPES[t.type].H));
}
function visible(az, R, g, h) {
  const base = elOf(g, R), top = elOf(g + h, R), need = base + 0.55 * (top - base);
  for (let r = 60; r < R - 25; r *= 1.025) if (elOf(ground(az, r), r) > need) return false;
  return true;
}
const hasStageBands = () => [1, 2, 3].includes(appState.course?.n);
function newTarget() {
  $('modelCorrect').hidden = true;
  // A level target abandoned mid-attempt counts as a miss, so hard targets can't be skipped to protect a streak.
  if (appState.course && appState.course.pending) levelResult(false, 'Target skipped before it was finished.');
  clearFreeTimers();
  const on10 = appState.mode === 'adj';                       // adjustment: direction on a 10-mil line
  const usesStageBands = hasStageBands();
  const terrain = appState.course?.n === 2 && stageOf(2) === 0;
  const site = terrain ? nextSite(appState.prog) : null;
  if (terrain) {
    appState.course.previousMap ??= {...mapView};
    Object.assign(mapView,{layout:'fit', fitted:false});
    appState.opPlot = null;
    const count = appState.prog.locationsDone?.length || 0;
    showParts($('terrainProgress'),'Stage 2.1' + 'ABC'[count] + ' · Locations',count,3);
    saveProg();
  }
  if (!terrain && appState.course?.previousMap) {
    Object.assign(mapView,appState.course.previousMap);
    delete appState.course.previousMap;
  }
  $('terrainCard').hidden = !terrain;
  if (appState.course?.n === 2) $('board').hidden = terrain;
  $('terrainBar').hidden = true;
  $('terrainMap').hidden = false;
  $('checkPosition').disabled = true;
  $('positionFeedback').textContent = '';
  $('newTgt').hidden = terrain;
  $('locCard').hidden = appState.mode !== 'loc' || terrain;
  const rangeStep = appState.course?.n === 1 ? stageOf(1) : null;
  let lo, hi, band = null;
  if (usesStageBands) {
    band = appState.course.n === 2 ? Math.max(0, stageOf(2) - 1)
      : rangeStep == null ? stageOf(appState.course.n) : Math.max(0, rangeStep - 2);
    if (appState.course.n === 3 && band === 3) band = Math.floor(Math.random()*3);
    [lo, hi] = STAGE_BANDS[band];
  } else if (firstMissionStage()) {
    [lo, hi] = [750, 1500];
  } else if (appState.course && LV_BANDS[appState.course.n]) {
    const B = LV_BANDS[appState.course.n], opts = B.map((_, i) => i).filter(i => i !== appState.course.prev.band);
    band = opts[Math.floor(Math.random() * opts.length)]; [lo, hi] = B[band];
  } else if (appState.course) [lo, hi] = [500, 3500];
  else [lo, hi] = ui.band.value.split('-').map(Number);
  const linearLv = !!(appState.course && appState.course.n === 6), areaLv = !!(appState.course && appState.course.n === 7);
  const areaShape = areaLv ? (Math.random() < 0.5 ? 'rect' : 'circle') : null, onRoad = linearLv && Math.random() < 0.5;
  const broadside = usesStageBands && band === 0;
  let type = linearLv ? 'inf' : pickType();
  if (usesStageBands) for (let k = 0; k < 20 && type === appState.course.prev.type; k++) type = pickType();
  // Only the first stage allows infantry.
  if (usesStageBands && lo >= 1000 && type === 'inf') {
    const vehicles = Object.keys(TYPES).filter(k => k !== 'inf' && k !== appState.course.prev.type);
    type = vehicles[Math.floor(Math.random() * vehicles.length)];
  }
  let practice;
  if (rangeStep === 0 || rangeStep === 1) {
    const items = rangeStep === 0 ? Array.from(ui.dtype.options, o => o.value).filter(Boolean) : ['length','width','height'];
    const done = appState.prog.practiceDone = (appState.prog.practiceDone || []).filter(x => items.includes(x));
    if (done.length === items.length) done.length = 0;
    const remaining = items.filter(x => !done.includes(x));
    if (rangeStep === 0) {
      const pool = remaining.length > 1 ? remaining.filter(x => x !== appState.course.prev.type) : remaining;
      type = pool[Math.floor(Math.random()*pool.length)];
    }
    practice = {item: rangeStep === 0 ? type : remaining[0], total: items.length};
    if (rangeStep === 1) {
      const vertical = practice.item === 'height';
      practice.span = vertical ? 10 + Math.floor(Math.random()*21)/2 : 1 + Math.floor(Math.random()*19)/2;
    }
  }
  let t = null;
  const grouped = linearLv || areaLv || (GROUP_TARGETS && !usesStageBands);
  for (let i = 0; i < 140; i++) {
    const R = lo + Math.random() * (hi - lo);
    let az = SECTOR + (Math.random() * 2 - 1) * 450; if (on10) az = Math.round(az / 10) * 10;
    const p = polarToXY(az, R);
    if (i < 139 && TOWNS.some(T => Math.hypot(p.x - T.x, p.y - T.y) < T.r + 120)) continue;
    const g = ground(az, R);
    let psi = usesStageBands
      ? (broadside ? (Math.random() < 0.5 ? 0 : Math.PI) : Math.random() * 2 * Math.PI)
      : pickHeading(level());
    const cand = { type, R, az, g, psi, x: p.x, y: p.y, state: 'INTACT', impacts: [], men: type === 'inf' ? makeSquad() : null };
    if (areaLv) { buildArea(cand, areaShape); const ext = cand.area.r || cand.area.L / 2; if (i < 139 && (TOWNS.some(T => Math.hypot(cand.x - T.x, cand.y - T.y) < T.r + ext + 40) || cand.R < 1300 || cand.R > 3300)) continue; }
    else if (linearLv && onRoad) {
      const L = 220 + Math.random() * 180, sp = pickRoadSpot(L);
      if (!sp) { if (i < 139) continue; buildTrench(cand, true); }
      else { const toObs = [-sp.x, -sp.y], n = Math.hypot(...toObs), nf = [-sp.ln[1], sp.ln[0]], sg = nf[0] * toObs[0] + nf[1] * toObs[1] > 0 ? 1 : -1;
        cand.x = sp.x + nf[0] * sg * 20; cand.y = sp.y + nf[1] * sg * 20; const q = xyToPolar(cand.x, cand.y); cand.az = q.az; cand.R = q.R; cand.g = ground(q.az, q.R);
        buildTrench(cand, true, { ln: sp.ln, L, road: sp.road }); }
    }
    else if (linearLv) { buildTrench(cand, true); if (i < 139 && cand.trench.pts.some(([x, y]) => TOWNS.some(T => Math.hypot(x - T.x, y - T.y) < T.r + 40))) continue; }
    else if (grouped) buildGroup(cand);
    if ((grouped ? groupVisible(cand) : visible(az, R, g, TYPES[type].H)) || i === 139) { t = cand; break; }
  }
  if (appState.course) {
    appState.course.prev = { type, band, aspect: orientInfo(t).key };
    if (appState.course.n === 3) appState.course.agency = Math.random() < 0.5 ? 'rc' : 'sc';
  }
  if (appState.free) {                                                       // free play: the contact appears after a pause
    t.popAt = performance.now() + (4 + Math.random() * 14) * 1000;
    const session = appState.free;
    appState.free.timers.push(setTimeout(() => {
      if (appState.free !== session) return;                                 // free play was left; nothing to do
      appState.staticKey = ''; renderReport(); requestDraw();
      if (appState.mission) { sys('FROM 1ST PLT: new contact in your sector.'); appState.targetStart = performance.now(); }
      appState.free.timers.push(setTimeout(() => {                         // not engaged in time: the enemy displaces
        if (appState.free !== session) return;
        if (appState.mission && !appState.mission.tFirstShot && appState.mission.phase !== 'done') { appState.free.score.missed++; sys('The target displaced before it was engaged.'); renderLevelBar(); appState.mission.phase = 'done'; appState.free.timers.push(setTimeout(newTarget, 2500)); }
      }, FREE_WINDOW * 1000));
    }, t.popAt - performance.now()));
  }
  t.terrainOnly = terrain;
  if (terrain) t.site = site.id;
  t.practice = practice;
  const identify = rangeStep === 0, measure = rangeStep === 1;
  $('drillCard').querySelector('h2').textContent = identify ? '1.1 · Target Identification' : measure ? '1.2 · Binocular Measurement' : 'Range Estimate';
  for (const id of ['dtype','dim','mils','rng']) {
    $(id).closest('.field').hidden = identify ? id !== 'dtype' : measure ? id !== 'mils' : false;
  }
  for (const row of $('estForm').querySelectorAll('.row2')) {
    row.hidden = !row.querySelector('.field:not([hidden])');
    row.style.gridTemplateColumns = practice ? '1fr' : '';
  }
  $('estForm').querySelector('.formula').hidden = !!practice;
  $('rangeProgress').hidden = !practice && rangeStep !== 2;
  if (rangeStep === 2) rangeParts(2,appState.prog.rangeCorrect || 0,3);
  if (practice) rangeParts(rangeStep,appState.prog.practiceDone.length,practice.total);
  $('practiceHint').hidden = !practice;
  if (practice) $('practiceHint').textContent = (identify ? 'Select the model shown.' :
    'Read the gold ' + practice.item + ' in Binocular view. Within 0.25 mil counts.');
  for (const field of $('estForm').querySelectorAll('input,select')) field.disabled = false;
  $('estGo').disabled = false;
  $('estGo').textContent = identify ? 'Check Answer' : measure ? 'Check Reading' : 'Check Estimate';
  const wasHeight = appState.target?.practice?.item === 'height';
  appState.target = t; appState.bursts = [];
  if (wasHeight || practice?.item === 'height') resize();
  appState.target.tracks = t.area ? [] : t.route ? makeTracks({ type: t.type, ...t.route, az: t.az }, 90) : makeTracks(t);
  evalEffects();
  view.bino = measure; view.map = false; canvas.classList.remove('map');
  view.az = terrain ? site.az : clamp(t.az + (Math.random() * 2 - 1) * 120, SECTOR - PAN_LIMIT, SECTOR + PAN_LIMIT);
  view.el = terrain ? site.el : -50;
  appState.targetStart = performance.now();
  ['dtype', 'dim', 'mils', 'rng'].forEach(id => { $(id).value = ''; }); ui.result.hidden = true; ui.result.innerHTML = '';
  appState.tgtPlot = null; appState.ends = [null, null, null, null]; appState.endNext = 0; if (!$('toast').dataset.sticky) $('toast').hidden = true; $('opCheckMsg').textContent = ''; $('pbMsg').hidden = true; $('plotBar').hidden = true; setTool(appState.opPlot ? 'tgt' : 'op'); $('mapTools').hidden = true;
  $('locGrid').value = ''; $('locResult').hidden = true; $('locResult').innerHTML = ''; appState.target.locChecked = false;
  syncViewButtons(); syncOverlay(); renderReport(); updatePlotReadouts();
  if (appState.mode === 'cff') startMission(); else if (appState.mode === 'adj') startPresetMission(); else stopMission();
  if (appState.course) appState.course.pending = true;
  renderLevelBar();
  if (rangeStep !== null) showRangeStage(rangeStep);
  if (appState.course?.n === 3) {
    $('workflowTitle').textContent = 'Stage 4.' + (stageOf(3)+1) + (stageOf(3) === 3 ? ' · Random Range · Max 1 Adjustment Before FFE' : ' · Adjustment');
    $('workflowText').textContent = 'Use only the fields you need. Leave the others blank. Send submits the entries together. Review the result before moving on.';
  }
  if (appState.course?.n === 2) {
    $('locGrid').readOnly = $('locGo').disabled = false;
    $('locGrid').removeAttribute('aria-invalid');
    $('locationStage').textContent = 'Stage 2.' + (stageOf(2)+1) + ' · ' + (appState.course.prev.band === 3 ? 'Independent' : 'Grid Entry');
  }
  appState.staticKey = ''; requestDraw();
}
// Track marks: two parallel ruts running back from a vehicle target the way it came, true width and gauge.
function makeTracks(t, extra = 0) {
  if (!t || t.type === 'inf') return [];
  const ta = milToRad(t.az), o = [Math.sin(ta), Math.cos(ta)], rt = [Math.cos(ta), -Math.sin(ta)];
  const fwd = [Math.cos(t.psi) * rt[0] + Math.sin(t.psi) * o[0], Math.cos(t.psi) * rt[1] + Math.sin(t.psi) * o[1]];
  const side = [-fwd[1], fwd[0]], gauge = t.type === 't72' ? 2.8 : t.type === 'bmp2' ? 2.6 : 2.4, len = 160 + extra + Math.random() * 140, bend = (Math.random() - 0.5) * 0.004;
  const segs = [];
  for (const sgn of [-1, 1]) {
    let x = t.x - fwd[0] * 3.5 + side[0] * sgn * gauge / 2, y = t.y - fwd[1] * 3.5 + side[1] * sgn * gauge / 2, dx = -fwd[0], dy = -fwd[1];
    for (let d = 0; d < len; d += 12) {
      const nx = x + dx * 12, ny = y + dy * 12, w = 0.9, px = -dy * w / 2, py = dx * w / 2;
      const c = [[x + px, y + py], [nx + px, ny + py], [nx - px, ny - py], [x - px, y - py]].map(([X, Y]) => { const q = xyToPolar(X, Y); return [q.az, elOf(groundXY(X, Y) + 0.03, q.R)]; });
      const mid = xyToPolar((x + nx) / 2, (y + ny) / 2); segs.push({ R: mid.R, az: mid.az, cls: 'tracks', c, fade: d / len });
      const a = Math.atan2(dy, dx) + bend * 12; dx = Math.cos(a); dy = Math.sin(a); x = nx; y = ny;
    }
  }
  return segs;
}
const hiddenTgt = () => appState.target?.terrainOnly || !!(appState.target && appState.target.popAt && performance.now() < appState.target.popAt);
function renderReport() {
  if (appState.target.terrainOnly) { ui.report.textContent = $('terrainProgress').textContent + ' · Find your position on the map.'; return; }
  if (hiddenTgt()) { ui.report.innerHTML = `<span class="dim">FROM 1ST PLT:</span> No contact. Scan your sector and stand by.`; return; }
  const T = TYPES[appState.target.type], basic = level() === 'basic', inf = appState.target.type === 'inf';
  const comp = appState.target.area ? (() => { const c = {}; appState.target.group.forEach(e => { c[e.type] = (c[e.type] || 0) + 1; }); return Object.entries(c).map(([k, v]) => `${v} × ${TYPES[k].name}`).join(', '); })() : '';
  if (appState.target.practice?.span) { ui.report.textContent = 'Reference shape · Measure the gold edge from the crosshair.'; return; }
  const what = appState.target.practice ? 'Identify the model in view' : hasStageBands() && appState.course.prev.band === 3
    ? 'Vehicle in the open'
    : appState.target.area
    ? (appState.target.area.shape === 'rect'
      ? (basic ? (appState.target.area.scn === 'road' ? `Enemy motorized company in an assembly area strung along ${appState.target.area.road}: ${appState.target.group.length} vehicles (${comp}) parked both sides of the road` : `Enemy company formed up in an attack position: ${appState.target.group.length} vehicles (${comp}) in rows across the front, facing your sector`)
        : (appState.target.area.scn === 'road' ? `Enemy vehicles parked along ${appState.target.area.road}` : 'Enemy vehicles formed up in rows, facing your sector'))
      : (basic ? (appState.target.area.scn === 'junction' ? `Enemy resupply point at ${JUNCTION.ref}: ${appState.target.group.length} vehicles (${comp}) gathered round it` : `Enemy company laagered in a coil: ${appState.target.group.length} vehicles (${comp}) on a ring facing out, ${appState.target.group.length >= 8 ? 'command vehicles' : 'a command vehicle'} in the middle`)
        : (appState.target.area.scn === 'junction' ? `Enemy vehicles gathered at ${JUNCTION.ref}` : 'Enemy vehicles in a coil, facing out')))
    : appState.target.linear
    ? (basic ? `Enemy platoon (about ${appState.target.men.length} pax) dug in along a trench line${appState.target.trench.road ? ` paralleling ${appState.target.trench.road}` : ''}, about ${fmtN(Math.round(appState.target.linear.L / 50) * 50)} m long, with ${appState.target.trench.mgs.length} MG positions and a BMP-2 dug in on each flank` : `Enemy platoon dug in along a trench line${appState.target.trench.road ? ` covering ${appState.target.trench.road}` : ''}, BMPs on the flanks`)
    : appState.target.trench
    ? (basic ? `Enemy infantry squad (${appState.target.men.length} pax), dug in: trench line with 2 MG positions` : 'Enemy dismounts, squad size, dug in with machine guns')
    : appState.target.group
    ? (basic ? `Convoy of 3 × ${T.name} (${T.role}), halted in a herringbone, hasty fighting positions facing your sector` : `3 × ${T.vague}s, halted, in hasty defensive positions`)
    : basic
    ? (inf ? `Enemy infantry squad (${appState.target.men.length} pax), in the open` : `1 × ${T.name} (${T.role}), stationary, in the open`)
    : (inf ? 'Enemy dismounts, squad size, in the open' : `1 × ${T.vague}, stationary, in the open`);
  const hint = Math.round(magOf(appState.target.az) / 50) * 50;
  const dir = basic ? ` <span class="dim">· vicinity direction</span> ${fmtAz(hint)} <span class="dim">mag</span>` : ` <span class="dim">· direction not reported</span>`;
  const loc = Object.values(AGENCIES).map(A => `${A.cs} (${A.label}) <span class="dim">POSREP</span> ${posreps[A.key] ? 'sent' : '<span class="dim">not sent</span>'}`).join(' <span class="dim">·</span> ');
  const m = appState.mission;
  // Level 3: the mission data stays in view, so the OT factor can be worked out from the OT distance at any point.
  const adjLine = appState.mode === 'adj' && m && m.dist
    ? `<br><span class="dim">Mission:</span> ${appState.FDC_CS} ${AGENCIES[appState.agencyKey].label} <span class="dim">· OT direction</span> ${pad4(m.dir)} <span class="dim">grid · OT distance</span> <b>${fmtN(m.dist)} m</b>`
    : '';
  ui.report.innerHTML = appState.mode === 'cff'
    ? `<span class="dim">FROM 1ST PLT:</span> ${what}${dir}<br><span class="dim">You are</span> ${OBS_CS} <span class="dim">· supported by</span> ${loc}`
    : `${what}${appState.mode === 'adj' ? '' : dir}${adjLine}`;
}

export { buildGroup, hiddenTgt, makeSquad, makeTracks, newTarget, placeEl, renderReport, rot, tgtEls, visible };
