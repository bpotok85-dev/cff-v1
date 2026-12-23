import { appState } from './session.js';

/* ================= Constants & core math ================= */
const MIL = 6400, H_OBS = 45, SECTOR = 1600, PAN_LIMIT = 900, FOV_MILS = 124.4, MAG = 7;
const TYPES = {
  t72:   { name: 'T-72', role: 'Main battle tank', L: 6.9, W: 3.6, H: 2.2, kind: 'armor', vague: 'tracked armored vehicle', ids: / (TANK|TANKS|T ?72|MBT) / },
  bmp2:  { name: 'BMP-2', role: 'Tracked IFV', L: 6.7, W: 3.15, H: 2.45, kind: 'light', vague: 'tracked armored vehicle', ids: / (BMP|BMPS|IFV|IFVS|APC|APCS|PC) / },
  btr80: { name: 'BTR-80', role: 'Wheeled APC, 8×8', L: 7.65, W: 2.9, H: 2.4, kind: 'light', vague: 'wheeled armored vehicle', ids: / (BTR|BTRS|APC|APCS|PC|WHEELED) / },
  ural:  { name: 'Ural-4320', role: 'Cargo truck, 6×6', L: 7.4, W: 2.5, H: 2.9, kind: 'soft', vague: 'wheeled vehicle', ids: / (TRUCK|TRUCKS|URAL|CARGO) / },
  inf:   { name: 'Infantry Squad', role: '7–9 people · Standing height shown', L: null, W: null, H: 1.8, kind: 'inf', vague: 'dismounted personnel', ids: / (INFANTRY|SQUAD|TROOPS|PERSONNEL|DISMOUNTS|PAX|SOLDIERS|MEN) / },
};
const OBS_CS = 'APACHE FIST', OBS_NORM = 'APACHE FIST';
// Firing agencies. Positions are world meters from the OP (x east, y north).
const AGENCIES = {
  rc: { key: 'rc', cs: 'RED CLOUD', label: '81 mm', name: '81 MILLIMETER', unit: 'mortar section', gun: { x: -600, y: -1800 },
        highAngle: true, sys: { min: 83, max: 5600, tubes: 4, rounds: 3, sheaf: 'linear', spacing: 12, rof: 4.5, burst: 1, ecr: 35, supp: [34, 75],
               rangePE: R => 10 + R * 0.004, defPE: R => 3 + R * 0.0012, tof: R => Math.round(12 + R / 260) } },
  sc: { key: 'sc', cs: 'SCORPION', label: '155 mm', name: '155 MILLIMETER', unit: 'M777 battery', gun: { x: -2200, y: 300 },
        sys: { min: 500, max: 22000, tubes: 6, rounds: 2, sheaf: 'circular', spacing: 30, rof: 6, burst: 1.75, ecr: 50, supp: [72, 120],
               rangePE: R => 8 + R * 0.0028, defPE: R => 2 + R * 0.0006, tof: R => Math.round(8 + R / 350) } },
};
appState.agencyKey = 'rc'; appState.FDC_CS = AGENCIES.rc.cs; appState.GUN = AGENCIES.rc.gun; appState.M81 = AGENCIES.rc.sys;   // M81 = current firing system
const posreps = {}, posrepPend = {};
function setAgency(k) {
  const A = AGENCIES[k]; appState.agencyKey = k; appState.FDC_CS = A.cs; appState.GUN = A.gun; appState.M81 = A.sys;
  appState.posrep = posreps[k] || null; appState.posrepPending = !!posrepPend[k];
}
const agencyIn = s => { let best = null, bi = Infinity; for (const A of Object.values(AGENCIES)) { const i = s.indexOf(` ${A.cs} `); if (i >= 0 && i < bi) { bi = i; best = A.key; } } return best; };
const OP_E = 78230, OP_N = 91870, ALT_BASE = 600;       // OP inside 100 km square NU, GZD 11S (Twentynine Palms area; terrain fictional)
const GZD = '11S', SQ = 'NU';
const GM = 210;                                          // G-M angle, mils; magnetic north is east of grid north (≈12°)
const magOf = gridAz => ((gridAz - GM) % MIL + MIL) % MIL;
const GRID_RE = / GRID (?:11S )?(?:NU )?(\d+) /;

const radToMil = r => r * MIL / (2 * Math.PI);
const milToRad = m => m * 2 * Math.PI / MIL;
const wormRange = (w, m) => w * 1000 / m;
const exactMils = (size, R) => radToMil(2 * Math.atan(size / (2 * R)));
const otMeters = (mils, km) => mils * km;
// Range estimate allowance: 7% of the true range, never tighter than 50 m (50 m out to about 700 m,
// 70 m at 1 km, 140 m at 2 km, 280 m at 4 km). Twice the allowance is MARGINAL.
const rangeTol = R => Math.max(50, 0.07 * R);
const gradeOf = (e, R) => { const t = rangeTol(R) / R; return e <= t ? 'GO' : e <= 2 * t ? 'MARGINAL' : 'NO-GO'; };
const elOf = (h, R) => radToMil(Math.atan((h - H_OBS) / R));
const fmtAz = m => String(Math.round(((m % MIL) + MIL) % MIL)).padStart(4, '0');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const polarToXY = (dir, dist) => ({ x: dist * Math.sin(milToRad(dir)), y: dist * Math.cos(milToRad(dir)) });
const xyToPolar = (x, y) => ({ az: ((radToMil(Math.atan2(x, y)) % MIL) + MIL) % MIL, R: Math.hypot(x, y) });
function otOffsets(p, ref, dir) {          // lateral (right +) and range (over +) of p from ref along OT line
  const t = milToRad(dir), dx = p.x - ref.x, dy = p.y - ref.y;
  return { lat: dx * Math.cos(t) - dy * Math.sin(t), rng: dx * Math.sin(t) + dy * Math.cos(t) };
}
// OT factor per artillery expression: OT distance to the nearest 100 m; under 1,000 m to the nearest tenth,
// otherwise to the nearest whole number, with an exact .5 going to the nearest even number (2,500 m → 2).
function otFactor(dist) {
  const d = Math.round(dist / 100) * 100;
  if (d < 1000) return Math.max(0.1, d / 1000);
  const k = d / 1000, f = Math.floor(k);
  return Math.abs(k - f - 0.5) < 1e-9 ? (f % 2 === 0 ? f : f + 1) : Math.round(k);
}
const tofSec = R => appState.M81.tof(R);
const apparentWidth = (type, psi) => { const t = TYPES[type]; return t.L ? t.L * Math.abs(Math.cos(psi)) + t.W * Math.abs(Math.sin(psi)) : null; };
function gridToXY(dg) {                                  // 6, 8 or 10 digits → world meters from the OP
  const n = dg.length / 2, unit = Math.pow(10, 5 - n);
  const E = +dg.slice(0, n) * unit + unit / 2, N = +dg.slice(n) * unit + unit / 2;
  return { x: E - OP_E, y: N - OP_N };
}
const xyToGrid = (x, y) => `${String(Math.floor((OP_E + x) / 10)).padStart(4, '0')} ${String(Math.floor((OP_N + y) / 10)).padStart(4, '0')}`;
const fmtGrid = dg => `${dg.slice(0, dg.length / 2)} ${dg.slice(dg.length / 2)}`;
function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

export { AGENCIES, ALT_BASE, FOV_MILS, GM, GRID_RE, GZD, H_OBS, MAG, MIL, OBS_CS, OBS_NORM, OP_E, OP_N, PAN_LIMIT, SECTOR, SQ, TYPES, agencyIn, apparentWidth, clamp, elOf, exactMils, fmtAz, fmtGrid, gauss, gradeOf, gridToXY, magOf, milToRad, otFactor, otMeters, otOffsets, polarToXY, posrepPend, posreps, radToMil, rangeTol, setAgency, tofSec, wormRange, xyToGrid, xyToPolar };
