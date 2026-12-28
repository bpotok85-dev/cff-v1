import { villagePlan } from './village-layout.js';
import { ALT_BASE, H_OBS, PAN_LIMIT, SECTOR, clamp, elOf, milToRad, xyToPolar } from './core.js';

/* ================= Noise ================= */
function h2(x, y, seed) {
  let n = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed, 982451653)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}
function noise2(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = h2(xi, yi, seed), b = h2(xi + 1, yi, seed), c = h2(xi, yi + 1, seed), d = h2(xi + 1, yi + 1, seed);
  const top = a + (b - a) * u, bot = c + (d - c) * u;
  return top + (bot - top) * v;
}
function fbm2(x, y, seed, oct) {
  let s = 0, amp = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += amp * noise2(x * f, y * f, seed + i * 17); n += amp; amp *= 0.5; f *= 2; }
  return s / n;
}
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ================= Terrain ================= */
/* ---------- Terrain features (world meters: x east, y north, OP at 0,0) ---------- */
const smooth = t => t * t * (3 - 2 * t);
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
  let t = L2 ? ((px - ax) * dx + (py - ay) * dy) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
function polyDist(px, py, pts) { let d = Infinity; for (let i = 0; i < pts.length - 1; i++) { const v = segDist(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]); if (v < d) d = v; } return d; }
const BUTTE = { x: 2600, y: -2400, r: 230, h: 110 };
const HILL = { x: 2600, y: 2600, s: 430, h: 40 };
// Intermittent channel, variable width in metres along the valley.
export const wadiWidth = y => 90 + 19 * Math.sin(y / 330) + 11 * Math.sin(y / 114);
const WADI = [[1750, 4200], [1900, 2000], [1650, 700], [2050, -700], [1850, -2300], [2250, -4200]];
// Added terrain (Nov 2026): every feature below is drawn true size in the optic and shown on the map.
const GULLY = [[4100, 2700], [3650, 1450], [3750, 250], [3350, -1050], [3800, -2500]];   // second, smaller wash east of the knoll
const KNOLL = { x: 3150, y: 550, s: 175, h: 30 };                                          // spot-height knoll in the middle distance
const FINGER = { a: [2650, 2450], b: [3350, 1600], w: 130, h: 16 };                        // finger ridge running SE off the mast hill
const POWER = { pts: [[4900, -560], [4150, -120], [3450, 320], [2850, 760], [2470, 1240]], spacing: 70, h: 11 };   // Copper Wells to Sage Flat
const BOULDERS = [{ x: 2250, y: -1550, r: 80, n: 45 }, { x: 3750, y: 1750, r: 90, n: 50 }, { x: 1350, y: 650, r: 60, n: 35 }, { x: 2900, y: -650, r: 70, n: 40 }];
const ROADS = [
  { name: 'RTE GOLD', ref: 'RTE GOLD', cls: 'msr', w: 8, pts: [[900, -4200], [980, -1800], [960, -200], [860, 900], [1020, 2200], [1350, 4200]] },
  { name: 'RTE TIN', ref: 'RTE TIN', cls: 'road', w: 6, pts: [[960, -200], [1700, -260], [2600, -380], [3700, -520], [4600, -650], [5000, -700]] },
  { name: '', cls: 'road', w: 5, pts: [[1000, 1950], [1500, 1700], [2000, 1450], [2400, 1300]] },
  { name: '', cls: 'trail', w: 3, pts: [[2400, 1300], [2500, 1800], [2550, 2250], [2600, 2600]] },
  { name: '', ref: 'the trail from RTE TIN to the RUINS', cls: 'trail', w: 3, pts: [[2600, -380], [2800, -800], [3150, -1250], [3500, -1650], [3900, -2050]] },   // RTE TIN to the ruins and south-east
  { name: '', ref: 'the trail from SAGE FLAT over the knoll', cls: 'trail', w: 3, pts: [[2400, 1300], [2800, 1100], [3150, 800], [3600, 750], [4300, 950]] },         // Sage Flat over the knoll
];
const TOWNS = [
  { name: 'COPPER WELLS', x: 5000, y: -700, r: 340, n: 46, rot: 0.12, seed: 77 },
  { name: 'SAGE FLAT', x: 2400, y: 1300, r: 150, n: 16, rot: -0.3, seed: 91 },
  { name: 'RUINS', x: 3200, y: -1330, r: 55, n: 6, rot: 0.4, seed: 13, ruin: true },        // small ruined compound
];
const plans=TOWNS.filter(t=>!t.ruin).map(villagePlan);
for(const plan of plans) ROADS.push(...plan.paths);
const LANDMARKS = [
  { id: 'mast', x: 2600, y: 2600, h: 45 },
  { id: 'tower', x: 5060, y: -610, h: 28 },
  { id: 'butte', x: 2600, y: -2400, h: 0 },
  { id: 'knoll', x: KNOLL.x, y: KNOLL.y, h: 0 },
];
function featureH(x, y) {
  let g = 0;
  // A broken rim with a longer southwest shoulder. Keep the northeast lookout
  // on the crest, with the slope falling away immediately beyond it.
  const bx = x - BUTTE.x, by = y - BUTTE.y;
  if (Math.abs(bx) < 700 && Math.abs(by) < 700) {
    const along = 0.8 * bx + 0.6 * by, across = 0.8 * by - 0.6 * bx;
    const spine = 46 * Math.sin(along / 72) * smooth(clamp(-along / 200, 0, 1));
    const rough = (fbm2(bx / 155, by / 155, 83, 3) - 0.5) * 86;
    const d = Math.hypot(along * (along < 0 ? 0.78 : 1), (across - spine) * 1.21);
    const rim = BUTTE.r + (rough + 0.16 * across) * smooth(clamp(Math.abs(across) / 100, 0, 1));
    const apron = 185 - 48 * Math.tanh(along / 145);
    const edge = smooth(clamp((rim + apron - d) / apron, 0, 1));
    g += edge * (BUTTE.h - 11 * smooth(clamp(d / 235, 0, 1)) * smooth(clamp((210-along)/180,0,1)));
  }
  g += HILL.h * Math.exp(-((x - HILL.x) ** 2 + (y - HILL.y) ** 2) / (2 * HILL.s * HILL.s));
  const dw = polyDist(x, y, WADI); if (dw < 85) {
    const radius = wadiWidth(y) / 2;
    g -= 4.5 * smooth(clamp((radius + 19 - dw) / 29, 0, 1));
  }
  const kx = x - KNOLL.x, ky = y - KNOLL.y;
  if (Math.abs(kx) < 1350 && Math.abs(ky) < 1350) {
    const bend = 48 * Math.sin(ky / 115) + 65 * (noise2(kx/175, ky/175, 45) - 0.5);
    const cross = kx + 0.38 * ky - bend;
    const ridge = ky * (ky > 0 ? 0.72 : 0.94);
    g += KNOLL.h * Math.exp(-(cross * cross * 1.45 + ridge * ridge) / (2 * KNOLL.s * KNOLL.s));
  }
  { const dF = segDist(x, y, FINGER.a[0], FINGER.a[1], FINGER.b[0], FINGER.b[1]);             // ridge tapers toward its tip
    const L = Math.hypot(FINGER.b[0] - FINGER.a[0], FINGER.b[1] - FINGER.a[1]);
    const t = clamp(((x - FINGER.a[0]) * (FINGER.b[0] - FINGER.a[0]) + (y - FINGER.a[1]) * (FINGER.b[1] - FINGER.a[1])) / (L * L), 0, 1);
    g += FINGER.h * (1 - 0.6 * t) * Math.exp(-(dF * dF) / (2 * FINGER.w * FINGER.w)); }
  const dg = polyDist(x, y, GULLY); if (dg < 35) g -= 3 * smooth(1 - dg / 35);
  return g;
}
const vegAt = (x, y) => { const dw = polyDist(x, y, WADI), dg = polyDist(x, y, GULLY); return Math.max(dw < 90 ? smooth(1 - dw / 90) : 0, dg < 60 ? 0.7 * smooth(1 - dg / 60) : 0); };
function ground(az, R) {
  const t = milToRad(az), x = R * Math.sin(t), y = R * Math.cos(t);
  let g = (fbm2(x / 700, y / 700, 11, 3) - 0.5) * 12 + (fbm2(x / 170, y / 170, 23, 2) - 0.5) * 3;
  g += featureH(x, y);
  if (R < 650) {
    // A low, curving north-south ridge with a shorter eastern face.
    const bend = 42 * Math.sin(y / 92) - 0.22 * y;
    const dx = x - bend;
    const width = (dx > 0 ? 267 : 375) + 95 * (noise2(x/165,y/165,21)-0.5);
    const d = Math.hypot(dx / width, y / (y > 0 ? 485 : 370));
    const shoulder = smooth(clamp(1 - d, 0, 1));
    g += (H_OBS - 2) * shoulder;
  }
  if (R > 4200) { const k = (R - 4200) / 1000; g += k * k * 14; }
  return g;
}
function albedo(az, R, ox=0, oy=0) { const t = milToRad(az); return fbm2((ox+R * Math.sin(t)) / 420, (oy+R * Math.cos(t)) / 420, 31, 2); }
const groundXY = (x, y) => { const p = xyToPolar(x, y); return p.R < 1 ? H_OBS : ground(p.az, p.R); };
const altAt = (x, y) => Math.round((ALT_BASE + groundXY(x, y)) / 5) * 5;
const RIDGES = [
  { R: 22000, base: 650, amp: 1000, seed: 5, scale: 520, col: [152, 160, 176] },
  { R: 15000, base: 380, amp: 760,  seed: 7, scale: 330, col: [139, 134, 132] },
  { R: 9500,  base: 170, amp: 460,  seed: 9, scale: 210, col: [146, 126, 102] },
];
function ridgeH(r, az) {
  const n = fbm2(az / r.scale, 0.5, r.seed, 4);
  const ridged = 1 - Math.abs(2 * fbm2(az / (r.scale * 0.45), 3.7, r.seed + 3, 3) - 1);
  return r.base + r.amp * (0.7 * n + 0.3 * ridged * n * 1.6);
}
const BANDS = (() => { const a = [], N = 120; for (let i = N - 1; i >= 0; i--) a.push(40 * Math.pow(7000 / 40, i / (N - 1))); return a; })();
const SKY_TOP = [92, 136, 188], SKY_HZ = [214, 219, 224], HAZE = [208, 213, 220];
const SAND_LIT = [206, 179, 135], SAND_SHADE = [128, 104, 74], GRAVEL = [150, 129, 100];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgb = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const hazeT = R => 1 - Math.exp(-R / 11000);

export const corridors = [...ROADS, { name: 'DRY WASH', cls: 'wash', w: 120, pts: WADI }, { name: 'GULLY', cls: 'wash', w: 9, pts: GULLY }];
// Derive crossings from the same polylines as the map.
export const crossings = [];
for (const road of ROADS) for (const channel of [WADI,GULLY]) {
  for (let i=1;i<road.pts.length;i++) for (let j=1;j<channel.length;j++) {
    const [x,y]=road.pts[i-1], [a,b]=channel[j-1];
    const dx=road.pts[i][0]-x, dy=road.pts[i][1]-y;
    const u=channel[j][0]-a, v=channel[j][1]-b, det=dx*v-dy*u;
    if (!det) continue;
    const t=((a-x)*v-(b-y)*u)/det, f=((a-x)*dy-(b-y)*dx)/det;
    if (t<0 || t>=1 || f<0 || f>=1) continue;
    const cx=x+dx*t, cy=y+dy*t, len=Math.hypot(dx,dy);
    const bridge=channel===WADI && road===ROADS[1];
    crossings.push({x:cx,y:cy,road,bridge,ux:dx/len,uy:dy/len,
      span:channel===WADI ? wadiWidth(cy)+40 : 28});
  }
}
export { polyDist };
function roadSegments(ox = 0, oy = 0, dz = 0) {
  const out = [];
  for (const rd of corridors) for (let i = 0; i < rd.pts.length - 1; i++) {
    const [ax, ay] = rd.pts[i], [bx, by] = rd.pts[i + 1], L = Math.hypot(bx - ax, by - ay), n = Math.ceil(L / (rd === ROADS[1] ? 8 : 25));
    const ux = (bx - ax) / L, uy = (by - ay) / L;
    const bridge = crossings.find(p=>p.bridge && p.road===rd);
    const deckHeight = (x,y) => {
      if (bridge) {
        const {x:cx,y:cy,span,ux,uy}=bridge;
        const half=span/2, t=(x-cx)*ux+(y-cy)*uy;
        if (Math.abs(t)<=half) {
          const a=groundXY(cx-ux*half,cy-uy*half), b=groundXY(cx+ux*half,cy+uy*half);
          return a+(b-a)*(0.5+t/span);
        }
      }
      return groundXY(x,y);
    };
    const offset = (x,y,side) => {
      const r = side * (rd.pts === WADI ? wadiWidth(y) : rd.w) / 2;
      return [x-uy*r,y+ux*r];
    };
    for (let k = 0; k < n; k++) {
      const x0 = ax + (bx - ax) * k / n, y0 = ay + (by - ay) * k / n, x1 = ax + (bx - ax) * (k + 1) / n, y1 = ay + (by - ay) * (k + 1) / n;
      const c = [offset(x0,y0,1),offset(x1,y1,1),offset(x1,y1,-1),offset(x0,y0,-1)]
        .map(([x, y]) => { const q = xyToPolar(x-ox, y-oy); return [q.az, elOf(deckHeight(x, y) + 0.05 + dz, q.R)]; });
      const mid = xyToPolar((x0 + x1) / 2 - ox, (y0 + y1) / 2 - oy);
      out.push({ R: mid.R, az: mid.az, cls: rd.pts === WADI ? 'wadi' : rd.cls, c });
    }
  }
  return out;
}
const ROADSEGS = roadSegments();
const BUILDINGS = (() => {
  const out = [];
  for (const T of TOWNS) {
    if(!T.ruin) {
      const {lots}=plans[TOWNS.indexOf(T)];
      let placed=0;
      for(const lot of lots) {
        const {x,y,w,d,rot}=lot;
        const cr=Math.cos(rot),sr=Math.sin(rot);
        // Check the entire rotated footprint against street edges.
        const blocked=ROADS.some(r=>r.pts.slice(1).some(([u,v],i)=>{
          const [a,b]=r.pts[i],dx=u-a,dy=v-b,L=Math.hypot(dx,dy);
          const radius=(Math.abs(dx*sr-dy*cr)*w+Math.abs(dx*cr+dy*sr)*d)/(2*L);
          return segDist(x,y,a,b,u,v)<radius+r.w/2+0.5;
        }));
        if(blocked || LANDMARKS.some(p=>p.h && Math.hypot(p.x-x,p.y-y)<15)) continue;
        out.push({...lot,...xyToPolar(x,y),g:groundXY(x,y)});
        if(++placed===T.n) break;
      }
      continue;
    }
    const rnd = mulberry32(T.seed), cr = Math.cos(T.rot), sr = Math.sin(T.rot);
    let tries = 0, n = 0;
    while (n < T.n && tries++ < 3000) {
      const a = rnd() * 2 * Math.PI, d = Math.sqrt(rnd()) * T.r;
      const lx = Math.round(d * Math.cos(a) / 22) * 22, ly = Math.round(d * Math.sin(a) / 22) * 22;
      const x = T.x + lx * cr - ly * sr, y = T.y + lx * sr + ly * cr;
      if (out.some(b => Math.hypot(b.x - x, b.y - y) < 18)) continue;
      if (ROADS.some(r => polyDist(x, y, r.pts) < r.w / 2 + 8)) continue;
      if (LANDMARKS.some(L => L.h && Math.hypot(L.x - x, L.y - y) < 16)) continue;
      const w = T.ruin ? 5 + rnd() * 7 : 8 + rnd() * 9, dp = T.ruin ? 4 + rnd() * 6 : 7 + rnd() * 8, h = T.ruin ? 1.2 + rnd() * 1.6 : rnd() < 0.15 ? 7 + rnd() * 5 : 3 + rnd() * 3.5;
      const q = xyToPolar(x, y);
      out.push({ x, y, w, d: dp, h, rot: T.rot + Math.round(lx/22)*Math.PI/2 + ly*0.003, g: groundXY(x, y), tone: rnd(), R: q.R, az: q.az });
      n++;
    }
  }
  return out;
})();
const ITEMS = (() => {
  const rnd = mulberry32(42), out = [];
  const blocked = (x, y, width) => corridors.some(r =>
    polyDist(x, y, r.pts) < r.w / 2 + (r.cls === "wash" ? width / 2 + 1 : 4));
  const add = (R, az) => {
    const t = milToRad(az), x = R * Math.sin(t), y = R * Math.cos(t);
    const rock = rnd() < 0.25, size = rnd(), aspect = rnd(), tone = rnd();
    // Preserve the original clearance envelope and seeded positions along banks.
    if (blocked(x, y, rock ? 0.9 + size * 2.2 : 0.8 + size * 1.2)) return;
    // Favor small stones and low scrub. Large rocks belong in the boulder fields.
    const w = rock ? 0.35 + 1.25 * size ** 2 : 0.45 + 1.05 * size ** 1.5;
    const h = w * (rock ? 0.35 + aspect * 0.3 : 0.55 + aspect * 0.35);
    if (TOWNS.some(T => Math.hypot(x - T.x, y - T.y) < T.r + 20)) return;
    out.push({ R, az, w, h, rock, el: elOf(ground(az, R), R), x, y, tone });
  };
  for (let i = 0; i < 3200; i++) add(Math.sqrt(rnd() * (5200 ** 2 - 120 ** 2) + 120 ** 2), SECTOR - PAN_LIMIT - 60 + rnd() * (2 * PAN_LIMIT + 120));
  for (let i = 0; i < 900; i++) {                       // denser scrub along the dry wash
    const sg = Math.floor(rnd() * (WADI.length - 1)), t = rnd(), [ax, ay] = WADI[sg], [bx, by] = WADI[sg + 1];
    const x = ax + (bx - ax) * t + (rnd() - 0.5) * 70, y = ay + (by - ay) * t + (rnd() - 0.5) * 70, q = xyToPolar(x, y);
    if (q.R < 5200 && Math.abs(q.az - SECTOR) < PAN_LIMIT + 60) add(q.R, q.az);
  }
  for (const B of BOULDERS) for (let i = 0; i < B.n; i++) {               // boulder fields: clusters of true-size rocks
    const a = rnd() * 2 * Math.PI, d = Math.sqrt(rnd()) * B.r, x = B.x + d * Math.cos(a), y = B.y + d * Math.sin(a), q = xyToPolar(x, y);
    const w = 1.0 + rnd() * 1.8, h = w * (0.45 + rnd() * 0.3);
    const tone = rnd(); // Keep the seeded sequence stable when skipping a boulder.
    if (blocked(x, y, w)) continue;
    out.push({ R: q.R, az: q.az, w, h, rock: true, el: elOf(ground(q.az, q.R), q.R), x, y, tone });
  }
  return out.sort((a, b) => b.R - a.R);
})();
// Power line poles at a fixed spacing: same-size objects at known intervals, a ready range and depth reference.
const POLES = (() => {
  const out = [];
  for (let i = 0; i < POWER.pts.length - 1; i++) {
    const [ax, ay] = POWER.pts[i], [bx, by] = POWER.pts[i + 1], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / POWER.spacing));
    for (let k = 0; k < n; k++) { const x = ax + (bx - ax) * k / n, y = ay + (by - ay) * k / n, q = xyToPolar(x, y); out.push({ x, y, az: q.az, R: q.R, g: groundXY(x, y) }); }
  }
  const [lx, ly] = POWER.pts[POWER.pts.length - 1], q = xyToPolar(lx, ly); out.push({ x: lx, y: ly, az: q.az, R: q.R, g: groundXY(lx, ly) });
  return out;
})();

export { roadSegments, BANDS, BOULDERS, BUILDINGS, BUTTE, GRAVEL, GULLY, HAZE, HILL, ITEMS, KNOLL, LANDMARKS, POLES, POWER, RIDGES, ROADS, ROADSEGS, SAND_LIT, SAND_SHADE, SKY_HZ, SKY_TOP, TOWNS, WADI, albedo, altAt, ground, groundXY, hazeT, mix, mulberry32, rgb, ridgeH, vegAt };
