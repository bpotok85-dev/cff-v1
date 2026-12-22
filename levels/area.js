import { appState } from '../js/session.js';
import { MIL, SECTOR, milToRad, xyToPolar } from '../js/core.js';
import { ground } from '../js/terrain.js';
import { placeEl, rot } from '../js/targets.js';
import { pickRoadSpot } from './linear.js';
import { stateOf } from '../js/effects.js';

// Area targets (3104a(1)-(2)): rectangular, longer and wider than 200 m, sent as LENGTH BY WIDTH and ATTITUDE;
// circular, radius over 100 m, sent as RADIUS. Here: an assembly area or supply point of 7–9 dispersed vehicles.
const AREA_NEED = 0.5, AREA_MIX = [['ural', 0.5], ['btr80', 0.25], ['bmp2', 0.25]];
// Area targets come from a scenario, and the scenario's layout is what tells the observer the shape:
//   rectangular — 'road': an assembly area strung along a straight stretch of road (both sides, attitude = road);
//                 'rows': an attack position, vehicles in three staggered rows across the front, facing the OP.
//   circular    — 'coil': a company laagered in a coil, vehicles on a ring facing out, one or two in the middle;
//                 'junction': a resupply point gathered round the RTE TIN / RUINS trail junction (a map point).
// Rectangles are longer and wider than 200 m (3104a(1)); circles have a radius over 100 m (3104a(2)).
const JUNCTION = { x: 2600, y: -380, ref: 'the junction of RTE TIN and the trail to the RUINS' };
function buildArea(t, shape) {
  const n = 7 + Math.floor(Math.random() * 3), pick = () => { let r = Math.random(); for (const [k, w] of AREA_MIX) if ((r -= w) <= 0) return k; return 'ural'; };
  const recenter = (x, y) => { t.x = x; t.y = y; const q = xyToPolar(x, y); t.az = q.az; t.R = q.R; t.g = ground(q.az, q.R); };
  const toObs = () => { const L = Math.hypot(t.x, t.y); return [-t.x / L, -t.y / L]; };
  const jit = v => (Math.random() - 0.5) * 2 * v, slots = [];
  let A, scn = shape === 'rect' ? (Math.random() < 0.5 ? 'road' : 'rows') : (Math.random() < 0.5 ? 'coil' : 'junction');
  if (scn === 'road') { const L = 300 + Math.random() * 140, sp = pickRoadSpot(L); if (sp) { recenter(sp.x, sp.y); A = { L, W: 210 + Math.random() * 60, att: xyToPolar(sp.ln[0], sp.ln[1]).az % (MIL / 2), road: sp.road }; } else scn = 'rows'; }
  if (scn === 'junction') { const q = xyToPolar(JUNCTION.x, JUNCTION.y); if (Math.abs(((q.az - SECTOR + MIL / 2) % MIL + MIL) % MIL - MIL / 2) <= 450) { recenter(JUNCTION.x, JUNCTION.y); A = { r: 130 + Math.random() * 60 }; } else scn = 'coil'; }
  if (scn === 'rows') { const f = rot(toObs(), jit(0.5)), ln = [-f[1], f[0]]; A = { L: 300 + Math.random() * 140, W: 210 + Math.random() * 60, att: xyToPolar(ln[0], ln[1]).az % (MIL / 2), face: f }; }
  if (scn === 'coil') A = { r: 130 + Math.random() * 80 };
  A.shape = shape; A.scn = scn;
  if (shape === 'rect') {
    const ax = [Math.sin(milToRad(A.att)), Math.cos(milToRad(A.att))], cr = [ax[1], -ax[0]], cols = Math.ceil(n / 3);
    for (let r = 0; r < 3; r++) for (let c = 0; c < cols && slots.length < n; c++) {
      const u = ((c + (r % 2 ? 0.75 : 0.25)) / cols - 0.5) * (A.L - 40) + jit(12), v = (r - 1) * (A.W - 40) / 2 + jit(12);
      const f = A.face || (scn === 'road' ? rot(cr, r === 1 ? 0 : (r ? 1 : -1) * 1.2) : rot(ax, jit(3)));
      slots.push([ax[0] * u + cr[0] * v, ax[1] * u + cr[1] * v, rot(f, jit(0.3))]);
    }
  } else if (scn === 'coil') {
    const inner = n >= 8 ? 2 : 1, ring = n - inner;
    for (let i = 0; i < ring; i++) { const a = 2 * Math.PI * i / ring + jit(0.12), rr = (A.r - 15) * (1 - Math.random() * 0.12);   /* inside the radius */ slots.push([Math.cos(a) * rr, Math.sin(a) * rr, [Math.cos(a), Math.sin(a)]]); }
    const a0 = Math.random() * 2 * Math.PI; for (let i = 0; i < inner; i++) { const a = a0 + Math.PI * i, d = inner > 1 ? 25 : 0; slots.push([Math.cos(a) * d, Math.sin(a) * d, [Math.cos(a), Math.sin(a)]]); }
  } else {
    for (let k = 0; k < 400 && slots.length < n; k++) {
      const rr = (A.r - 15) * Math.sqrt(0.08 + 0.92 * Math.random()), a = Math.random() * 2 * Math.PI, x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      if (slots.some(q => Math.hypot(q[0] - x, q[1] - y) < 40)) continue;
      const h = Math.random() * 2 * Math.PI; slots.push([x, y, [Math.cos(h), Math.sin(h)]]);
    }
  }
  const els = slots.map(([dx, dy, f]) => { const el = placeEl(t.x + dx, t.y + dy, f); el.type = pick(); return el; });
  const count = {}; els.forEach(e => { count[e.type] = (count[e.type] || 0) + 1; });
  t.type = Object.entries(count).sort((a, b) => b[1] - a[1])[0][0];
  t.group = els; t.area = A; t.psi = 0;
  return t;
}
const areaState = (type, I) => { const st = stateOf(type, I); return st === 'INTACT' && I.some(i => i.d <= appState.M81.ecr) ? 'SUPPRESSED' : st; };

export { AREA_NEED, JUNCTION, areaState, buildArea };
