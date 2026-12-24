import { LIGHT_W } from '../../js/models.js';
import { elOf, radToMil } from '../../js/core.js';
import { HAZE, POWER, groundXY, hazeT, mix, rgb } from '../../js/terrain.js';
import { projW } from './geometry.js';
import { contactShadow } from './shadows.js';
import { regionalImage } from './desert.js';
import { hash } from './textures.js';

/* ================= Roads, buildings, utility poles and landmarks ================= */
const fillPoly = (c, pts, style) => { c.beginPath(); for (const [x, y] of pts) c.lineTo(x, y); c.closePath(); c.fillStyle = style; c.fill(); };

/* ---------- Roads, washes and vehicle tracks ---------- */
// Each class is painted as strips across the true road width: [half-width from, to (1 = road edge), color, opacity].
// Strips beyond 1 are the loose shoulder. The road itself keeps its true width.
const ROAD_STYLE = {
  msr: [[-1.5, 1.5, [186, 160, 122], 0.45], [-1, 1, [98, 92, 83], 1], [-0.62, -0.28, [84, 79, 72], 0.7], [0.28, 0.62, [84, 79, 72], 0.7], [-0.06, 0.06, [150, 142, 124], 0.55]],
  road: [[-1.45, 1.45, [204, 180, 140], 0.4], [-1, 1, [216, 199, 163], 1], [-0.62, -0.3, [194, 173, 135], 0.6], [0.3, 0.62, [194, 173, 135], 0.6]],
  trail: [[-1.2, 1.2, [198, 176, 138], 0.3], [-0.95, -0.35, [206, 188, 152], 0.62], [0.35, 0.95, [206, 188, 152], 0.62], [-0.35, 0.35, [184, 162, 124], 0.35]],
  wadi: [[-1.12,1.12,[128,108,83],0.35],[-1,1,[227,205,169],0.85],[-0.8,0.68,[191,167,135],0.62],[-0.53,0.24,[229,213,184],0.78],[0.42,0.6,[152,134,109],0.48]],
  wash: [[-1.25, 1.25, [204, 186, 150], 0.2], [-1, 1, [216, 200, 166], 0.24], [-0.7, 0.7, [222, 207, 175], 0.26]],
};
const ORDER = ['wadi', 'wash', 'trail', 'road', 'msr'];
// Neighboring segments are joined into one shape per strip, so no hairlines show where they meet.
// sees(sg) returns 1 when a segment is wholly in view, 2 when nearer ground hides part of it, 0 when it is out of sight.
// clipped(sg, draw) runs draw() with the hidden part cut away.
function drawRoads(c, segs, X, Y, sees, clipped) {
  for (const cls of ORDER) for (const [from, to, col, a] of ROAD_STYLE[cls]) {
    let run = [], last = null;
    const flush = () => {
      if (!run.length) return;
      c.fillStyle = rgb(mix(col, HAZE, hazeT(run[run.length >> 1].R)), a); c.beginPath();
      const L = [], Rt = [];
      for (const s of run) { L.push(edge(s, 0, from)); Rt.push(edge(s, 0, to)); }
      const e = run[run.length - 1]; L.push(edge(e, 1, from)); Rt.push(edge(e, 1, to));
      for (const p of L) c.lineTo(X(p[0]), Y(p[1]));
      for (let i = Rt.length - 1; i >= 0; i--) c.lineTo(X(Rt[i][0]), Y(Rt[i][1]));
      c.closePath(); c.fill(); run = [];
    };
    for (const sg of segs) {
      if (sg.cls !== cls) continue;
      const v = sees(sg), joined = last && Math.abs(last.c[1][0] - sg.c[0][0]) < 1e-6 && Math.abs(last.c[1][1] - sg.c[0][1]) < 1e-6;
      if (v !== 1 || !joined || run.length >= 6) flush();
      if (v === 1) run.push(sg); else if (v === 2) clipped(sg, () => { run = [sg]; flush(); });
      last = sg;
    }
    flush();
  }
}
// Point across the road at one end of a segment: k runs from -1 (right edge) to 1 (left edge).
function edge(sg, end, k) {
  const a = sg.c[end ? 1 : 0], b = sg.c[end ? 2 : 3], t = (1 - k) / 2;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
function drawTracks(c, sg, X, Y) {                          // fresh marks left by a target vehicle
  fillPoly(c, sg.c.map(([a, e]) => [X(a), Y(e)]), rgb(mix([98, 80, 60], HAZE, hazeT(sg.R)), 0.72 * (1 - 0.7 * sg.fade)));
}

/* ---------- Buildings ---------- */
const WALLS = [[[172, 151, 119], [206, 188, 155]], [[196, 184, 160], [220, 210, 188]], [[176, 142, 104], [198, 166, 126]], [[154, 144, 126], [184, 174, 154]]];     // mud brick, whitewash, ochre, block
function drawBuilding(c, b, X, Y, s) {
  const cr = Math.cos(b.rot), sr = Math.sin(b.rot), hw = b.w / 2, hd = b.d / 2, ht = hazeT(b.R), pm = s * radToMil(1 / b.R) * c.getTransform().a;
  const loc = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [b.x + u * cr - v * sr, b.y + u * sr + v * cr]);
  const id = Math.round((b.worldX ?? b.x) * 10) * 31 + Math.round((b.worldY ?? b.y) * 10), pick = WALLS[Math.min(3, hash(id, 1, 9) * 5 | 0)], ruin = b.h < 2.85;
  const z0 = b.g - 0.5, z1 = b.g + b.h, base = mix(pick[0], pick[1], b.tone), tint = (k, d = 0) => rgb(mix(mix(base.map(v => v * k), [184, 158, 120], d), HAZE, ht));
  // shadow: a wide soft edge, then the core, on the side away from the sun
  for (const [k, a] of [[1.25, 0.2], [1, 0.42]]) fillPoly(c, loc.map(([x, y]) => projW(b.x + (x - b.x) * k + 3, b.y + (y - b.y) * k - 2, b.g, X, Y)), rgb(mix([62, 51, 38], HAZE, ht), a));
  const art = regionalImage(b.art);
  if (ruin) fillPoly(c, loc.map(([x, y]) => projW(x, y, z1, X, Y)), tint(0.5));                  // open top: the inside is in shade
  for (let i = 0; i < 4; i++) {
    const a = loc[i], e = loc[(i + 1) % 4], mx = (a[0] + e[0]) / 2, my = (a[1] + e[1]) / 2;
    let nx = e[1] - a[1], ny = -(e[0] - a[0]); const nl = Math.hypot(nx, ny); nx /= nl; ny /= nl;
    if ((mx - b.x) * nx + (my - b.y) * ny < 0) { nx = -nx; ny = -ny; }
    if (-mx * nx - my * ny <= 0) continue;
    const lit = 0.58 + 0.44 * Math.max(0, nx * LIGHT_W[0] + ny * LIGHT_W[1]);
    const A0 = projW(a[0], a[1], z0, X, Y), E0 = projW(e[0], e[1], z0, X, Y), A1 = projW(a[0], a[1], z1, X, Y), E1 = projW(e[0], e[1], z1, X, Y);
    const at = (u, z) => { const k = (z + 0.5) / (b.h + 0.5), x0 = A0[0] + (E0[0] - A0[0]) * u, y0 = A0[1] + (E0[1] - A0[1]) * u, x1 = A1[0] + (E1[0] - A1[0]) * u, y1 = A1[1] + (E1[1] - A1[1]) * u; return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k]; };
    const quad = (u0, u1, h0, h1, style) => fillPoly(c, [at(u0, h0), at(u1, h0), at(u1, h1), at(u0, h1)], style);
    // plaster picks up dust near the ground
    const g = c.createLinearGradient(0, Math.max(A0[1], E0[1]), 0, Math.min(A1[1], E1[1]));
    g.addColorStop(0, tint(lit * 0.93, 0.3)); g.addColorStop(0.35, tint(lit)); g.addColorStop(1, tint(lit * 1.03));
    quad(0, 1, -0.5, b.h, g);
    // Sample the facade inside the Studio cutout, leaving the projected roof intact.
    if (art && Math.abs(E0[0]-A0[0]) > 1) {
      const top = Math.min(A1[1], E1[1]), bottom = Math.max(A0[1], E0[1]);
      c.save();
      c.beginPath();
      for (const [x,y] of [A0,E0,E1,A1]) c.lineTo(x,y);
      c.closePath();
      c.clip();
      c.globalAlpha *= 0.85 * (1-ht);
      c.drawImage(art, 0, 0, art.width, art.height,
        Math.min(A0[0],E0[0]), top, Math.abs(E0[0]-A0[0]), bottom-top);
      c.restore();
      continue;
    }
    if (pm < 2.2) continue;
    if (ruin) {                                                                                // broken openings
      for (let k = 0; k < 2; k++) if (hash(id, i * 9 + k, 4) < 0.6) { const u = 0.15 + 0.6 * hash(id, i * 9 + k, 5); quad(u, u + 1 / nl, k ? 0.8 : 0, b.h - 0.35, tint(lit * 0.55)); }
      continue;
    }
    quad(0, 1, b.h - 0.45, b.h, tint(Math.min(1.12, lit * 1.12))); quad(0, 1, b.h - 0.6, b.h - 0.45, tint(lit * 0.84));      // parapet and its shadow line
    const floors = Math.max(1, Math.floor((b.h - 0.6) / 2.9)), n = Math.max(1, Math.floor(nl / 3.1)), dark = tint(lit * 0.42), door = i === (id & 3) || i === ((id >> 1) & 3) ? hash(id, 7, i) * n | 0 : -1;
    for (let f = 0; f < floors; f++) for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n;
      if (f === 0 && k === door) { quad(u - 0.5 / nl, u + 0.5 / nl, 0, 2.05, tint(lit * 0.5)); continue; }
      if (hash(id, i * 40 + f * 12 + k, 6) < 0.3) continue;
      quad(u - 0.5 / nl, u + 0.5 / nl, f * 2.9 + 1.05, f * 2.9 + 2.1, dark);
      if (pm > 6) quad(u - 0.6 / nl, u + 0.6 / nl, f * 2.9 + 0.93, f * 2.9 + 1.05, tint(Math.min(1.1, lit * 1.14)));           // sill
    }
  }
  if (!ruin) fillPoly(c, loc.map(([x, y]) => projW(x, y, z1, X, Y)), tint(1.05));

}

/* ---------- Poles and landmarks ---------- */
const strokeLines = (c, pts, style, w) => { c.strokeStyle = style; c.lineWidth = w; c.beginPath(); for (const [x0, y0, x1, y1] of pts) { c.moveTo(x0, y0); c.lineTo(x1, y1); } c.stroke(); };
function drawPole(c, P, next, X, Y, s) {
  const pm = s * radToMil(1 / P.R), ht = hazeT(P.R), x = X(P.az), y0 = Y(elOf(P.g, P.R)), yt = Y(elOf(P.g + POWER.h, P.R));
  const w = Math.max(0.7, 0.3 * pm);
  contactShadow(c, x + 0.4 * 0.8 * pm, y0, 0.8 * pm, 0.16 * pm, ht, 0.5);
  strokeLines(c, [[x, y0, x, yt]], rgb(mix([82, 68, 52], HAZE, ht * 0.85)), w);
  if (w > 1.4) strokeLines(c, [[x - w * 0.28, y0, x - w * 0.28, yt]], rgb(mix([128, 110, 86], HAZE, ht * 0.85)), w * 0.35);     // sunlit side
  if (pm > 1.2) {
    strokeLines(c, [[x - 1.1 * pm, yt + 0.4 * pm, x + 1.1 * pm, yt + 0.4 * pm]], rgb(mix([74, 62, 48], HAZE, ht * 0.85)), Math.max(0.7, 0.2 * pm));
    if (pm > 3) strokeLines(c, [-1, -0.45, 0.45, 1].map(k => [x + k * pm, yt + 0.4 * pm, x + k * pm, yt + 0.12 * pm]), rgb(mix([150, 150, 142], HAZE, ht)), Math.max(0.6, 0.1 * pm));     // insulators
  }
  if (next) {                                                        // wire to the next pole, with sag
    const xn = X(next.az), yn = Y(elOf(next.g + POWER.h, next.R)), sag = Math.max(1, 0.6 * pm);
    c.strokeStyle = rgb(mix([60, 56, 50], HAZE, ht * 0.85), 0.6); c.lineWidth = 0.6;
    c.beginPath(); c.moveTo(x, yt); c.quadraticCurveTo((x + xn) / 2, (yt + yn) / 2 + sag * 2, xn, yn); c.stroke();
  }
}
function drawLandmark(c, L, q, X, Y, s) {
  const g = L.g ?? groundXY(L.x, L.y), pm = s * radToMil(1 / q.R), x = X(q.az), y0 = Y(elOf(g, q.R)), ht = hazeT(q.R);
  if (L.id === 'mast') {
    const top = Y(elOf(g + L.h, q.R)), n = 9, w = Math.max(1, 0.8 * pm), at = k => y0 + (top - y0) * k, lattice = w > 2.4;
    strokeLines(c, [[x - 14 * pm, y0, x, at(0.75)], [x + 14 * pm, y0, x, at(0.75)], [x - 9 * pm, y0, x, at(0.4)], [x + 9 * pm, y0, x, at(0.4)]], rgb(mix([110, 110, 105], HAZE, ht), 0.5), 0.6);   // guy wires
    contactShadow(c, x + 0.4 * 1.6 * pm, y0, 1.6 * pm, 0.3 * pm, ht, 0.5);
    for (let i = 0; i < n; i++) {
      const col = mix(i % 2 ? [232, 230, 222] : [186, 58, 44], HAZE, ht * 0.7), a = at(i / n), b = at((i + 1) / n);
      if (!lattice) { strokeLines(c, [[x, a, x, b]], rgb(col), w); continue; }
      const h = w / 2 - w * 0.09, lines = [], bays = 4;
      for (let k = 0; k < bays; k++) { const p = a + (b - a) * k / bays, r = a + (b - a) * (k + 1) / bays; lines.push(k % 2 ? [x - h, p, x + h, r] : [x + h, p, x - h, r]); }
      strokeLines(c, [[x, a, x, b]], rgb(col, 0.5), w);
      strokeLines(c, [[x - h, a, x - h, b], [x + h, a, x + h, b]], rgb(col), w * 0.24);
      strokeLines(c, lines, rgb(col), Math.max(0.5, w * 0.14));
    }
  } else if (L.id === 'tower') {
    const z = h => Y(elOf(g + h, q.R)), yTop = z(22), yTank = z(25), k = ht * 0.8, rx = Math.max(4.5 * pm, 1.5), ry = Math.max(3.2 * pm, 1.2), lw = Math.max(0.8, 0.5 * pm);
    contactShadow(c, x + 0.4 * 4.5 * pm, y0, 4.5 * pm, 0.7 * pm, ht, 0.5);
    strokeLines(c, [[x + 3.5 * pm, y0, x + 2 * pm, yTop], [x, y0, x, yTop]], rgb(mix([128, 132, 132], HAZE, k)), lw);
    strokeLines(c, [[x - 3.5 * pm, y0, x - 2 * pm, yTop]], rgb(mix([176, 180, 178], HAZE, k)), lw);
    if (pm > 1.2) { const y1 = z(7.5), y2 = z(15); strokeLines(c, [[x - 3 * pm, y1, x + 3 * pm, y1], [x - 2.5 * pm, y2, x + 2.5 * pm, y2], [x - 3 * pm, y1, x + 2.5 * pm, y2], [x + 3 * pm, y1, x - 2.5 * pm, y2]], rgb(mix([140, 144, 143], HAZE, k), 0.8), Math.max(0.5, 0.18 * pm)); }
    const gr = c.createLinearGradient(x - rx, yTank - ry, x + rx * 0.8, yTank + ry);
    gr.addColorStop(0, rgb(mix([206, 208, 203], HAZE, k))); gr.addColorStop(0.5, rgb(mix([172, 176, 174], HAZE, k))); gr.addColorStop(1, rgb(mix([112, 117, 118], HAZE, k)));
    c.fillStyle = gr; c.beginPath(); c.ellipse(x, yTank, rx, ry, 0, 0, Math.PI * 2); c.fill();
    if (pm > 1.2) strokeLines(c, [[x - rx, yTank + ry * 0.12, x + rx, yTank + ry * 0.12]], rgb(mix([104, 108, 108], HAZE, k), 0.7), Math.max(0.5, 0.16 * pm));       // seam of the walkway
  }
}

export { drawBuilding, drawLandmark, drawPole, drawRoads, drawTracks };

// A projected deck follows the road direction from either bank. Smaller routes
// use a low paved ford instead of a raised span.
export function drawCrossing(c,p,X,Y) {
  const {x,y,ux,uy,span,bridge}=p, half=span/2, w=p.road.w/2+0.7;
  const wx=p.worldX??x, wy=p.worldY??y, dz=p.g-groundXY(wx,wy);
  const groundAt=t=>groundXY(wx+t*ux,wy+t*uy)+dz;
  const left=groundAt(-half), right=groundAt(half);
  const point=(t,v,h)=>{
    const z=bridge?left+(right-left)*(t/span+0.5):groundAt(t);
    return projW(x+ux*t-uy*v,y+uy*t+ux*v,z+0.18+h,X,Y);
  };
  const color=col=>rgb(mix(col,HAZE,hazeT(p.R)));
  const steps=bridge?6:12;
  for(let i=0;i<steps;i++) {
    const a=span*i/steps-half,b=span*(i+1)/steps-half;
    if(bridge) {
      const edge=(x*uy-y*ux)>0?w:-w;
      if(i>0) {
        const foot=Math.min(-1,groundAt(a)-(left+(right-left)*i/steps)-0.6);
        fillPoly(c,[point(a-1,0,foot),point(a+1,0,foot),point(a+1,0,0),point(a-1,0,0)],color([106,93,79]));
      }
      fillPoly(c,[point(a,edge,-1),point(b,edge,-1),point(b,edge,0.65),point(a,edge,0.65)],color([151,134,111]));
    }
    fillPoly(c,[point(a,-w,0),point(b,-w,0),point(b,w,0),point(a,w,0)],color(bridge?[192,180,158]:[178,158,130]));
    if(bridge) for (const edge of [-w,w]) {
      fillPoly(c,[point(a,edge,0),point(b,edge,0),point(b,edge,0.65),point(a,edge,0.65)],color([142,126,103]));
      fillPoly(c,[point(a,edge,0.65),point(b,edge,0.65),point(b,edge*0.91,0.65),point(a,edge*0.91,0.65)],color([218,201,172]));
    }
  }
}
