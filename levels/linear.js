import { appState } from '../js/session.js';
import { MIL, SECTOR, TYPES, milToRad, xyToPolar } from '../js/core.js';
import { ROADS, TOWNS } from '../js/terrain.js';
import { placeEl, rot } from '../js/targets.js';

// Linear target (MCWP 3-16.6 3104a(3)): longer than 200 m, no wider than 200 m; the observer sends LENGTH and
// ATTITUDE (the grid azimuth of the long axis, nearest 100 mils, under 3200) in the target description.
const LIN_SEG = 20, LIN_COVER = 0.8, SUPP_NEED = 0.9;
// Chance that one burst at d metres suppresses troops (they take cover and stop firing). Fitted through the
// distances for 90% and 50% suppression in the Fort Sill Fire Suppression Symposium (USAFAS 1979, DTIC ADA081134,
// CDEC DAR / SUPEX data): 81 mm about 34 m / 75 m, 155 mm about 72 m / 120 m. FM 7-90 App B agrees for 81 mm:
// probably suppressed within 30 m, 50% within 75 m, little beyond 125 m. Curve: P = exp(-(d/λ)^k).
function suppP(d) {
  const [d90, d50] = appState.M81.supp, k = Math.log(Math.log(0.5) / Math.log(0.9)) / Math.log(d50 / d90), lam = d50 / Math.pow(Math.log(2), 1 / k);
  return Math.exp(-Math.pow(d / lam, k));
}
const attitudeOf = t => { const a = xyToPolar(t.trench.ln[0], t.trench.ln[1]).az; return a % (MIL / 2); };
function buildTrench(t, linear, opt = {}) {
  // Faces generally toward the OP (the friendly side), up to about 55° off. Trench line across that facing,
  // with traverses (a zigzag), spoil parapet in front, riflemen along it and an MG position near each end.
  // Along a road: the line parallels the road (opt.ln) and faces the OP side of it.
  const toObs = [-Math.sin(milToRad(t.az)), -Math.cos(milToRad(t.az))];
  let f, ln;
  if (opt.ln) { ln = opt.ln; f = [-ln[1], ln[0]]; if (f[0] * toObs[0] + f[1] * toObs[1] < 0) f = [-f[0], -f[1]]; }
  else { f = rot(toObs, (Math.random() - 0.5) * 1.9); ln = [-f[1], f[0]]; }
  const L = opt.L || (linear ? 220 + Math.random() * 180 : 36 + Math.random() * 8), nodes = linear ? Math.round(L / 12) + 1 : 6, pts = [];
  for (let i = 0; i < nodes; i++) { const u = (i / (nodes - 1) - 0.5) * L, fo = i % 2 ? 1.6 : 0; pts.push([t.x + ln[0] * u + f[0] * fo, t.y + ln[1] * u + f[1] * fo]); }
  const along = u => { const k = (u / L + 0.5) * (nodes - 1), i = Math.min(nodes - 2, Math.max(0, Math.floor(k))), w = k - i; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * w, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * w]; };
  const nMg = linear ? Math.max(3, Math.round(L / 90)) : 2;
  const nTot = linear ? Math.round(L / 9) + 2 * nMg : 7 + Math.floor(Math.random() * 3);
  const mgs = (linear ? Array.from({ length: nMg }, (_, i) => (i + 0.5) / nMg - 0.5) : [-0.4, 0.4]).map(k => { const b = along(k * L); return { x: b[0] + f[0] * 2.4, y: b[1] + f[1] * 2.4, u: k * L }; });
  const men = [];
  mgs.forEach((g, j) => { men.push({ x: g.x - f[0] * 0.5 + ln[0] * 0.45, y: g.y - f[1] * 0.5 + ln[1] * 0.45, mg: j, gun: true }); men.push({ x: g.x - f[0] * 0.6 - ln[0] * 0.55, y: g.y - f[1] * 0.6 - ln[1] * 0.55, mg: j }); });
  const nRf = nTot - 2 * mgs.length, spread = linear ? 0.94 : 0.62;
  for (let i = 0; i < nRf; i++) { const u = ((i + 0.5) / nRf - 0.5) * L * spread + (Math.random() - 0.5) * 3, b = along(u); men.push({ x: b[0], y: b[1], u }); }
  men.forEach(m => { if (m.mg != null) m.u = mgs[m.mg].u; });
  t.trench = { pts, f, ln, L, mgs, men };
  if (linear) {
    // A BMP-2 dug in on each flank, hull down behind a berm, facing the same way as the trench: marks exactly
    // where the line ends and gives a known-size object (Sizes card) to range each end with the mil relation.
    t.trench.anchors = [-1, 1].map(k => { const e = along(k * L / 2), x = e[0] + ln[0] * k * 9 - f[0] * 5, y = e[1] + ln[1] * k * 9 - f[1] * 5, T = TYPES.bmp2, hw = T.W / 2 + 1.6;
      const el = placeEl(x, y, f); el.type = 'bmp2'; el.berm = { c: [x + f[0] * (T.L / 2 + 1.7), y + f[1] * (T.L / 2 + 1.7)], f, pr: [-f[1], f[0]], hw, h: 0.85, d: 1.5 }; return el; });
    if (opt.road) t.trench.road = opt.road;
  }
  if (linear) {                                                   // 20 m segments, each judged on the rounds near it
    const n = Math.round(L / LIN_SEG);
    t.linear = { L, att: attitudeOf(t), segs: Array.from({ length: n }, (_, i) => { const u = ((i + 0.5) / n - 0.5) * L, b = along(u); return { x: b[0], y: b[1], u, state: 'INTACT' }; }) };
    men.forEach(m => { m.seg = Math.min(n - 1, Math.max(0, Math.floor((m.u / L + 0.5) * n))); });
  }
  t.men = men;                                                    // squad size for the report
  return t;
}
// A straight stretch of road or trail in the sector, 1,200–3,200 m out, running at least 30° off the line of sight
// (so the line reads as a line, not in depth). The trench is dug 20 m off it, on the OP side, parallel to it.
function pickRoadSpot(L) {
  const c = [];
  for (const rd of ROADS) if (rd.ref) for (let i = 0; i < rd.pts.length - 1; i++) {
    const [ax, ay] = rd.pts[i], [bx, by] = rd.pts[i + 1], sl = Math.hypot(bx - ax, by - ay), ln = [(bx - ax) / sl, (by - ay) / sl];
    for (let d = L / 2 + 20; d <= sl - L / 2 - 20; d += 20) {
      const x = ax + ln[0] * d, y = ay + ln[1] * d, q = xyToPolar(x, y), los = [Math.sin(milToRad(q.az)), Math.cos(milToRad(q.az))];
      const off = Math.abs(((q.az - SECTOR + MIL / 2) % MIL + MIL) % MIL - MIL / 2);
      if (q.R < 1200 || q.R > 3200 || off > 450 || Math.abs(ln[0] * los[1] - ln[1] * los[0]) < 0.5) continue;
      if (TOWNS.some(T => Math.hypot(x - T.x, y - T.y) < T.r + L / 2 + 60)) continue;
      c.push({ x, y, ln, road: rd.ref });
    }
  }
  return c.length ? c[Math.floor(Math.random() * c.length)] : null;
}

export { LIN_COVER, LIN_SEG, SUPP_NEED, buildTrench, pickRoadSpot, suppP };
