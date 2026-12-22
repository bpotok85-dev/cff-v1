import { appState } from '../js/session.js';
import { AGENCIES, FOV_MILS, TYPES, apparentWidth, elOf, exactMils, gradeOf, gridToXY, magOf, milToRad, otFactor, otMeters, otOffsets, polarToXY, radToMil, setAgency, wormRange, xyToGrid, xyToPolar } from '../js/core.js';
import { BUTTE, GULLY, KNOLL, POLES, ground, groundXY } from '../js/terrain.js';
import { MODEL_BOUNDS, orientInfo, pickHeading } from '../js/models.js';
import { $, PX_PER_MIL_BINO, sFull } from '../js/state.js';
import { buildGroup } from '../js/targets.js';
import { LIN_SEG, buildTrench, pickRoadSpot, suppP } from '../levels/linear.js';
import { buildArea } from '../levels/area.js';
import { TRACK_WHEELS, burstOcclusion } from '../components/canvas.js';
import { endsInfo, rectInfo } from '../components/plotting.js';
import { normalize } from '../js/parser.js';
import { aimPoint, angleT, applyOTCorrection } from '../js/mission.js';
import { expandCore } from '../components/transmission.js';
import { magToGrid } from '../js/calls.js';
import { areaOffset, evalEffects, volley } from '../js/effects.js';
import { idealCall, judgeCorrection } from '../js/adjustment.js';
import { isCriticalError } from '../js/completion.js';

/* ================= Tests ================= */
function runTests() {
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  const JT = (rds, cs, lat, rg, ffe = false) => {          // judge a correction against a scripted mission
    const keep = appState.target, keepA = appState.agencyKey; setAgency('rc');
    appState.target = { x: 2000, y: 0, state: 'INTACT' };
    const m = { dir: 1600, dist: 2000, tgtNo: 'AJ2200', dangerClose: false, rounds: rds.map(([l, r]) => ({ kind: 'adj', x: 2000 + r, y: -l })),
      corrections: cs.map(([l, r, g]) => ({ spot: { lat: l, rng: r }, rg: g, ffe: false })) };
    const n = judgeCorrection(m, lat, rg, ffe, ' TGT# AJ2200 OVER ').faults.length;
    appState.target = keep; setAgency(keepA); return n;
  };
  const p = polarToXY(1600, 1000), back = xyToPolar(p.x, p.y);
  const off = otOffsets({ x: 1000, y: -50 }, { x: 1000, y: 0 }, 1600);
  const cases = [
    ['WeRM: 2.2 m at 2.2 mils = 1,000 m', near(wormRange(2.2, 2.2), 1000, 1e-9)],
    ['WeRM: 6.9 m at 3.0 mils = 2,300 m', near(wormRange(6.9, 3.0), 2300, 1e-9)],
    ['Circle = 6,400 mils', near(radToMil(2 * Math.PI), 6400, 1e-9)],
    ['2.2 m at 1,000 m reads ≈ 2.24 mils', near(exactMils(2.2, 1000), 2.241, 0.002)],
    ['WeRM bias with 6400 mils under 2%', Math.abs(wormRange(6.9, exactMils(6.9, 2000)) - 2000) / 2000 < 0.02],
    ['OT factor: 10 mils at 2 km = 20 m', near(otMeters(10, 2), 20, 1e-12)],
    ['OT factor expression: 1,700→2 · 2,500→2 · 3,500→4 · 1,500→2 · 850→0.9', otFactor(1700) === 2 && otFactor(2500) === 2 && otFactor(3500) === 4 && otFactor(1500) === 2 && near(otFactor(850), 0.9, 1e-9)],
    ['Polar 1600 / 1000 m → 1000 m east, round-trips', near(p.x, 1000, 1e-9) && near(p.y, 0, 1e-9) && near(back.az, 1600, 1e-9)],
    ['Correction: DROP 200 on OT 1600 moves the aim 200 m toward the OP, 0 lateral', (() => { const a = applyOTCorrection({ x: 2000, y: 0 }, 1600, 0, -200), q = otOffsets(a, { x: 2000, y: 0 }, 1600); return near(q.rng, -200, 1e-9) && near(q.lat, 0, 1e-9) && near(a.x, 1800, 1e-9); })()],
    ['Correction: LEFT 50 on OT 0800 is perpendicular to the OT line', (() => { const a = applyOTCorrection({ x: 0, y: 0 }, 800, -50, 0), q = otOffsets(a, { x: 0, y: 0 }, 800); return near(q.lat, -50, 1e-9) && near(q.rng, 0, 1e-9); })()],
    ['OT frame: 50 m south of target, OT east → 50 m right', near(off.lat, 50, 1e-9) && near(off.rng, 0, 1e-9)],
    ['Apparent width: T-72 broadside 6.9, head-on 3.6', near(apparentWidth('t72', 0), 6.9, 1e-9) && near(apparentWidth('t72', Math.PI / 2), 3.6, 1e-9)],
    ['Road wheels sit inside the hull length and on the track face', Object.entries(TRACK_WHEELS).every(([k, W]) => W.xs.every(x => x - W.r > MODEL_BOUNDS[k].x0 && x + W.r < MODEL_BOUNDS[k].x1) && W.y + W.r < 0.9)],
    ['Models match the size card (L, W, H)', Object.entries(MODEL_BOUNDS).every(([k, b]) => near(b.y1, TYPES[k].H, 0.01))],
    ['Map: OP is on the high ground of its own hill', groundXY(0, 0) > groundXY(600, 0) + 20],
    ['Parser: spoken numbers and hundreds', normalize('direction one six four zero distance two thousand three hundred') === ' DIRECTION 1640 DISTANCE 2300 '],
    ['Grid: OP reads 11S NU 7823 9187', xyToGrid(0, 0) === '7823 9187'],
    ['G-M: grid 1640 reads 1430 on the compass; north wraps', magOf(1640) === 1430 && magOf(100) === 6290],
    ['Grid: 8-digit round trip', (() => { const q = gridToXY('56123150'); return xyToGrid(q.x, q.y) === '5612 3150'; })()],
    ['Shorthand: polar + description', expandCore('1640/2300 tio') === 'DIRECTION 1640, DISTANCE 2300, TANK IN THE OPEN'],
    ['Shorthand: corrections', expandCore('l30 -200 ffe') === 'LEFT 30, DROP 200, FIRE FOR EFFECT'],
    ['Shorthand: grid', expandCore('g 5612 3150') === 'GRID 11S NU 5612 3150'],
    ['Angle T folds across north: 100 vs 6300 = 200', near(angleT(100, 6300), 200, 1e-9)],
    ['Optic: 2.2 m at 2 km is ≥ 17 px tall in binoculars', exactMils(2.2, 2000) * PX_PER_MIL_BINO >= 17],
    ['Full field: whole 124-mil circle fits on screen', sFull() * FOV_MILS <= Math.min(appState.cssW, appState.cssH)],
    ['Range grading: 2 km → GO to 140 m, MARGINAL to 280 m; 500 m → GO to 50 m', gradeOf(0.069, 2000) === 'GO' && gradeOf(0.1, 2000) === 'MARGINAL' && gradeOf(0.15, 2000) === 'NO-GO' && gradeOf(0.1, 500) === 'GO' && gradeOf(0.11, 500) === 'MARGINAL'],
    // Correction judge, 81 mm (ECR 35 m), OT 1600, 2,000 m. Rounds given as [right +, over +] from the target.
    ['Judge: 60 R / 150 short → LEFT 60, ADD 200 is right; ADD 100 is too small; DROP is wrong', JT([[60, -150]], [], -60, 200) === 0 && JT([[60, -150]], [], -60, 100) === 1 && JT([[60, -150]], [], -60, -200) === 1],
    ['Judge: deviation within the ECR passes (LEFT 90 for 60 R), outside fails (LEFT 110)', JT([[60, -150]], [], -90, 200) === 0 && JT([[60, -150]], [], -110, 200) === 1],
    ['Judge: 200 m bracket → split with 100; 200 again fails', JT([[0, -150], [0, 70]], [[0, -150, 200]], 0, -100) === 0 && JT([[0, -150], [0, 70]], [[0, -150, 200]], 0, -200) === 1],
    ['Judge: 100 m bracket → ADD 50, FIRE FOR EFFECT; 50 without FFE fails', JT([[0, -150], [0, 70], [0, -60]], [[0, -150, 200], [0, 70, -100]], 0, 50, true) === 0 && JT([[0, -150], [0, 70], [0, -60]], [[0, -150, 200], [0, 70, -100]], 0, 50) >= 1],
    // MCWP 3-16.6 p. 3-53 worked example, OT factor 2: "over, 75 left" → RIGHT 150, DROP 200; "short, 15 right" → LEFT 30, ADD 100; "short, 5 right" → ADD 50, FIRE FOR EFFECT.
    ['Judge: MCWP 3-53 successive bracketing example passes step by step', JT([[-150, 130]], [], 150, -200) === 0 && JT([[-150, 130], [30, -70]], [[-150, 130, -200]], -30, 100) === 0 && JT([[-150, 130], [30, -70], [10, -60]], [[-150, 130, -200], [30, -70, 100]], 0, 50, true) === 0],
    ['Direction in mils magnetic converts to grid (1430 mag → 1640 grid); "mils" alone stays grid', magToGrid(' DIRECTION 1430 MILS MAGNETIC OVER ') === ' DIRECTION 1640 OVER ' && magToGrid(' DIRECTION 1640 MILS OVER ') === ' DIRECTION 1640 OVER '],
    ['Groups: convoy of 3 vehicles 20–45 m apart, the center one on the target point, each behind a berm', (() => { for (let i = 0; i < 50; i++) { const p = polarToXY(1600, 2000), t = buildGroup({ type: 'bmp2', az: 1600, R: 2000, g: 0, psi: pickHeading('int'), x: p.x, y: p.y }); const G = t.group, d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y); if (G.length !== 3 || G[1].x !== p.x || !G.every(e => e.berm) || d(G[0], G[1]) < 20 || d(G[0], G[1]) > 45 || d(G[2], G[1]) < 20 || d(G[2], G[1]) > 45) return false; } return true; })()],
    ['Groups: the three vehicles never stack along the line of sight (300 draws, at least 2.5 mils apart at 4 km)', (() => { for (let i = 0; i < 300; i++) { const p = polarToXY(1600, 4000), t = buildGroup({ type: 't72', az: 1600, R: 4000, g: 0, psi: pickHeading('basic'), x: p.x, y: p.y }); const a = t.group.map(e => e.az).sort((x, y) => x - y); if (a[1] - a[0] < 2.5 || a[2] - a[1] < 2.5) return false; } return true; })()],
    ['Linear target: trench line 220–400 m, attitude under 3200 mils, one segment per ~20 m', (() => { for (let i = 0; i < 40; i++) { const p = polarToXY(1600, 2000), t = buildTrench({ type: 'inf', az: 1600, R: 2000, x: p.x, y: p.y }, true); const L = t.linear; if (L.L < 220 || L.L > 400 || L.att < 0 || L.att >= 3200 || Math.abs(L.segs.length * LIN_SEG - L.L) > LIN_SEG / 2 + 1) return false; const e0 = t.trench.pts[0], e1 = t.trench.pts[t.trench.pts.length - 1], a = xyToPolar(e1[0] - e0[0], e1[1] - e0[1]).az % 3200, d = Math.abs(a - L.att); if (Math.min(d, 3200 - d) > 60) return false; } return true; })()],
    ['Linear target: the fire for effect spreads from end to end of the sent length (both agencies, no dispersion)', (() => { const keepM = appState.mission, keepA = appState.agencyKey, keepR = Math.random; let ok = true; Math.random = () => 0.5;
      for (const k of ['rc', 'sc']) { setAgency(k); const ap = { x: 1500, y: 1500 }; appState.mission = { ap, met: { x: 0, y: 0 }, dev: true, noDisp: true, lin: { len: 300, att: 1600 } };
        const n = appState.M81.tubes, pts = []; const gx = ap.x - appState.GUN.x, gy = ap.y - appState.GUN.y, gR = Math.hypot(gx, gy), u = [gx / gR, gy / gR], rt = [u[1], -u[0]];
        for (let i = 0; i < n; i++) for (let j = 0; j < appState.M81.rounds; j++) { const kk = appState.M81.sheaf === 'circular' ? i / (n - 1) : (i + (j + 0.5) / appState.M81.rounds) / n, off = (kk - 0.5) * 300; pts.push(aimPoint(ap, off * rt[0], off * u[0])); }
        const xs = pts.map(p => p.x - 1500).sort((a, b) => a - b); if (xs[0] > -150 + 300 / 24 + 1 || xs[xs.length - 1] < 150 - 300 / 24 - 1) ok = false; }
      appState.mission = keepM; setAgency(keepA); Math.random = keepR; return ok; })()],
    ['Linear target along a road: spots exist for every length, the trench parallels the road 20 m off it, BMP on each flank', (() => { for (const L of [220, 300, 400]) { const sp = pickRoadSpot(L); if (!sp) return false; const t = { type: 'inf', x: sp.x, y: sp.y }; Object.assign(t, xyToPolar(sp.x, sp.y)); buildTrench(t, true, { ln: sp.ln, L, road: sp.road }); const a = xyToPolar(sp.ln[0], sp.ln[1]).az % 3200, d = Math.abs(a - t.linear.att); if (Math.min(d, 3200 - d) > 1 || t.trench.anchors.length !== 2 || t.trench.road !== sp.road) return false; } return true; })()],
    ['Suppression curve matches the 1979 Fort Sill data (90% / 50% points) for both agencies', (() => { const keepA = appState.agencyKey; let ok = true; for (const [k, d90, d50] of [['rc', 34, 75], ['sc', 72, 120]]) { setAgency(k); if (Math.abs(suppP(d90) - 0.9) > 0.005 || Math.abs(suppP(d50) - 0.5) > 0.005 || suppP(1) < 0.99) ok = false; } setAgency('rc'); if (suppP(125) > 0.15) ok = false; setAgency(keepA); return ok; })()],
    ['Linear target: the line counts as suppressed only when 80% of its length is', (() => { const keep = appState.target, keepA = appState.agencyKey; setAgency('rc'); appState.target = { type: 'inf', impacts: [], linear: { segs: Array.from({ length: 10 }, (_, i) => ({ impacts: i < 8 ? [{ d: 20, ffe: true }] : [] })) } }; evalEffects(); const a = appState.target.state === 'SUPPRESSED'; appState.target.linear.segs[7].impacts = []; evalEffects(); const b = appState.target.state === 'INTACT'; appState.target = keep; setAgency(keepA); return a && b; })()],
    ['Shorthand: len 300 att 1300 expands to LENGTH 300, ATTITUDE 1300', expandCore('infantry platoon di len 300 att 1300') === 'INFANTRY PLATOON, DUG IN, LENGTH 300, ATTITUDE 1300'],
    ['Area target: 7–9 vehicles inside the rectangle or circle, at least 40 m apart', (() => { for (let i = 0; i < 40; i++) { const p = polarToXY(1600, 2500), sh = i % 2 ? 'rect' : 'circle', t = buildArea({ x: p.x, y: p.y, az: 1600, R: 2500 }, sh), A = t.area, G = t.group; p.x = t.x; p.y = t.y;
      if (G.length < 7 || G.length > 9) return false;
      for (const e of G) { const dx = e.x - p.x, dy = e.y - p.y; if (sh === 'circle') { if (Math.hypot(dx, dy) > A.r) return false; } else { const a = milToRad(A.att), u = dx * Math.sin(a) + dy * Math.cos(a), v = dx * Math.cos(a) - dy * Math.sin(a); if (Math.abs(u) > A.L / 2 || Math.abs(v) > A.W / 2) return false; } }
      for (let a = 0; a < G.length; a++) for (let b = a + 1; b < G.length; b++) if (Math.hypot(G[a].x - G[b].x, G[a].y - G[b].y) < 40) return false; } return true; })()],
    ['Area target: the sheaf aim points stay inside the size sent (both agencies, both shapes)', (() => { const keepA = appState.agencyKey; let ok = true;
      for (const k of ['rc', 'sc']) { setAgency(k); const n = appState.M81.tubes; for (const A of [{ shape: 'rect', len: 400, wid: 250, att: 900 }, { shape: 'circle', r: 200 }]) { const V = volley({ area: A }), N = n * V;
        for (let i = 0; i < n; i++) for (let j = 0; j < V; j++) { const [x, y] = areaOffset(A, i * V + j, N, i, n); if (A.shape === 'circle' ? Math.hypot(x, y) > A.r : (() => { const a = milToRad(A.att), u = x * Math.sin(a) + y * Math.cos(a), v = x * Math.cos(a) - y * Math.sin(a); return Math.abs(u) > 200 || Math.abs(v) > 125; })()) ok = false; } } }
      setAgency(keepA); return ok; })()],
    ['Map A–D: four corners give length, width, attitude of the long side and the center', (() => { const keep = appState.ends; appState.ends = [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: -250 }, { x: 0, y: -250 }]; const Q = rectInfo(); appState.ends = keep; return Math.abs(Q.len - 400) < 0.1 && Math.abs(Q.wid - 250) < 0.1 && Math.abs(Q.att - 1600) < 0.5 && Math.abs(Q.mid.x - 200) < 0.1 && Math.abs(Q.mid.y + 125) < 0.1; })()],
    ['Area scenarios: road and rows are rectangles over 200 × 200 m, coil and junction circles over 100 m radius', (() => { const seen = {}; for (let i = 0; i < 60; i++) { const p = polarToXY(1600, 2400), t = buildArea({ x: p.x, y: p.y, az: 1600, R: 2400 }, i % 2 ? 'rect' : 'circle'), A = t.area; seen[A.scn] = 1; if (A.shape === 'rect' ? !(A.L > 200 && A.W > 200 && A.L > A.W) : !(A.r > 100)) return false; } return ['road', 'rows', 'coil', 'junction'].every(k => seen[k]); })()],
    ['Level 6–7 leniency: size, shape and danger-close errors still fail; format slips do not', isCriticalError('Attitude 1300 is more than 150 mils off the area\'s long axis') && isCriticalError('This area is circular: send RADIUS (e.g. RADIUS 200)') && isCriticalError('Danger close not announced (target inside 600 m of observer)') && !isCriticalError('Transmissions that need a reply end with OVER') && !isCriticalError('Express OT distance to the nearest 100 m') && !isCriticalError('Did not acknowledge SHOT')],
    ['Map A–B: attitude is the long axis from grid north, under 3200', (() => { const keep = appState.ends; appState.ends = [{ x: 0, y: 0 }, { x: -300, y: -300 }, null, null]; const E = endsInfo(); appState.ends = keep; return Math.abs(E.att - 800) < 1 && Math.abs(E.len - 424.26) < 0.1; })()],
    ['Shorthand: 400x250 att 2800 and rad 200', expandCore('400x250 att 2800') === '400 BY 250, ATTITUDE 2800' && expandCore('rad 200') === 'RADIUS 200'],
    ['Groups: the convoy counts what at least 2 of the 3 vehicles have', (() => { const keep = appState.target, keepA = appState.agencyKey; setAgency('rc'); const e = imp => ({ impacts: imp, state: 'INTACT' }); appState.target = { type: 'bmp2', impacts: [], group: [e([{ d: 4, ffe: false }]), e([]), e([])] }; evalEffects(); const a = appState.target.state === 'INTACT' && appState.target.anyEffect; appState.target.group[1].impacts.push({ d: 5, ffe: true }); evalEffects(); const b = appState.target.state === 'NEUTRALIZED'; appState.target = keep; setAgency(keepA); return a && b; })()],
    ['Groups: trench squad of 7–9 with 2 MG positions of 2 men each', (() => { const p = polarToXY(1600, 1500), t = buildTrench({ type: 'inf', az: 1600, R: 1500, x: p.x, y: p.y }); return t.trench.mgs.length === 2 && t.men.filter(m => m.mg != null).length === 4 && t.men.length >= 7 && t.men.length <= 9; })()],
    ['Effects: a tank hit within 6 m is NEUTRALIZED (firepower or mobility kill), not "damaged"', (() => { const keep = appState.target, keepA = appState.agencyKey; setAgency('rc'); appState.target = { type: 't72', impacts: [{ d: 4, ffe: false }], state: 'INTACT' }; evalEffects(); const st = appState.target.state; appState.target = keep; setAgency(keepA); return st === 'NEUTRALIZED'; })()],
    ['Mortars fire high angle: RED CLOUD sends TOF and splash automatically; SCORPION does not', AGENCIES.rc.highAngle === true && !AGENCIES.sc.highAngle],
    ['Level 3 judge grades the adjustment, not the radio format (no TGT#, no OVER)', (() => { const keep = appState.target, keepA = appState.agencyKey; setAgency('rc'); appState.target = { x: 2000, y: 0, state: 'INTACT' };
      const m = { judge: true, dir: 1600, dist: 2000, tgtNo: 'AJ2200', rounds: [{ kind: 'adj', x: 1850, y: -60 }], corrections: [] };
      const ok = judgeCorrection(m, -60, 200, false, ' LEFT 60 ADD 200 ').faults.length === 0 && judgeCorrection({ ...m, judge: false }, -60, 200, false, ' LEFT 60 ADD 200 ').faults.length === 2;
      appState.target = keep; setAgency(keepA); return ok; })()],
    ['Level 3: any 100 m range step the right way is accepted; the wrong way is not', (() => { const keep = appState.target, keepA = appState.agencyKey; setAgency('rc'); appState.target = { x: 2000, y: 0, state: 'INTACT' };
      const m = { judge: true, dir: 1600, dist: 2000, tgtNo: 'AJ2200', rounds: [{ kind: 'adj', x: 1850, y: 0 }], corrections: [] };
      const ok = [100, 200, 300, 400].every(g => judgeCorrection(m, 0, g, false, ' ').faults.length === 0) && judgeCorrection(m, 0, -200, false, ' ').faults.length === 1 && idealCall(m) === 'ADD 200';
      appState.target = keep; setAgency(keepA); return ok; })()],
    ['Aspect: Basic and Intermediate targets are mostly oblique (500 draws each)', (() => { const ob = lv => { let n = 0; for (let i = 0; i < 500; i++) if (orientInfo({ type: 't72', psi: pickHeading(lv) }).key === 'oblique') n++; return n / 500; }; const b = ob('basic'), i = ob('int'); return b > 0.45 && b < 0.75 && i > 0.65; })()],
    ['Level 3: fire for effect is the learner\'s call: early FFE and over-adjusting are graded, not blocked', (() => { const keep = appState.target, keepA = appState.agencyKey; setAgency('rc'); appState.target = { x: 2000, y: 0, state: 'INTACT' };
      const far = { judge: true, dir: 1600, dist: 2000, tgtNo: 'AJ2200', rounds: [{ kind: 'adj', x: 1850, y: 0 }], corrections: [] };
      const near = { ...far, rounds: [{ kind: 'adj', x: 1980, y: -10 }] };
      const a = judgeCorrection(far, 0, 0, true, ' '), b = judgeCorrection(near, 0, 0, true, ' '), c = judgeCorrection(near, 0, 100, false, ' ');
      appState.target = keep; setAgency(keepA); return a.faults.length === 0 && !a.ffeGood && b.ffeGood && c.faults.length === 0 && c.ffeDue; })()],
    ['Depth: a round just behind the butte is hidden at its base; one on open ground is not', (() => {
      const mk = (x, y) => { const q = xyToPolar(x, y); return { az: q.az, R: q.R, el: elOf(ground(q.az, q.R), q.R) }; };
      const bq = xyToPolar(BUTTE.x, BUTTE.y), behind = polarToXY(bq.az, bq.R + 450), open = polarToXY(1600, 1500);
      const b1 = mk(behind.x, behind.y), b2 = mk(open.x, open.y), mid = o => o[(o.length - 1) / 2].el;
      return mid(burstOcclusion(b1)) > b1.el + 1 && mid(burstOcclusion(b2)) < b2.el; })()],
    ['Terrain: knoll summit is a local high; gully is lower than the ground beside it; poles about 70 m apart', (() => {
      const top = groundXY(KNOLL.x, KNOLL.y), off = groundXY(KNOLL.x + 500, KNOLL.y);
      const gp = GULLY[2], gIn = groundXY(gp[0], gp[1]), gOut = groundXY(gp[0] + 60, gp[1]);
      const gaps = POLES.slice(1).map((P, i) => Math.hypot(P.x - POLES[i].x, P.y - POLES[i].y));
      return top > off + 15 && gIn < gOut - 2 && gaps.every(g => g > 55 && g < 85); })()],
    ['Judge: inside HE minimums → FFE due; FFE before a bracket fails', JT([[20, -30]], [], 0, 0, true) === 0 && JT([[20, -30]], [], 0, 0) === 1 && JT([[0, -300]], [], 0, 400, true) === 1],
  ];
  const pass = cases.filter(c => c[1]).length;
  document.querySelector('#tests summary').innerHTML = `Math checks <span class="${pass === cases.length ? 'pass' : 'fail'}">${pass}/${cases.length} passed</span>`;
  $('testList').innerHTML = cases.map(([n, ok]) => `<li class="${ok ? 'pass' : 'fail'}">${ok ? 'PASS' : 'FAIL'} · ${n}</li>`).join('');
}

export { runTests };
