import { drawBridge } from './buildings.js';
import { elOf, radToMil } from '../../js/core.js';
import { HAZE, POWER, groundXY, hazeT, mix, rgb } from '../../js/terrain.js';
import { projW } from './geometry.js';
import { contactShadow } from './shadows.js';

/* ================= Roads, buildings, utility poles and landmarks ================= */
const fillPoly = (c, pts, style) => { c.beginPath(); for (const [x, y] of pts) c.lineTo(x, y); c.closePath(); c.fillStyle = style; c.fill(); };

/* ---------- Roads, washes and vehicle tracks ---------- */
// Each class is painted as strips across the true road width: [half-width from, to (1 = road edge), color, opacity].
// Strips beyond 1 are the loose shoulder. The road itself keeps its true width.
const ROAD_STYLE = {
  msr: [[-1.5, 1.5, [186, 160, 122], 0.45], [-1, 1, [98, 92, 83], 1], [-0.62, -0.28, [84, 79, 72], 0.7], [0.28, 0.62, [84, 79, 72], 0.7], [-0.06, 0.06, [150, 142, 124], 0.55]],
  road: [[-1.45, 1.45, [204, 180, 140], 0.4], [-1, 1, [216, 199, 163], 1], [-0.62, -0.3, [194, 173, 135], 0.6], [0.3, 0.62, [194, 173, 135], 0.6]],
  trail: [[-1.2, 1.2, [198, 176, 138], 0.3], [-0.95, -0.35, [206, 188, 152], 0.62], [0.35, 0.95, [206, 188, 152], 0.62], [-0.35, 0.35, [184, 162, 124], 0.35]],
  wash: [[-1.25, 1.25, [204, 186, 150], 0.2], [-1, 1, [216, 200, 166], 0.24], [-0.7, 0.7, [222, 207, 175], 0.26]],
};
const ORDER = ['wash', 'trail', 'road', 'msr'];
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

export { drawLandmark, drawPole, drawRoads, drawTracks };

// A projected deck follows the road direction from either bank. Smaller routes
// use a low paved ford instead of a raised span.
export function drawCrossing(c,p,X,Y) {
  const {x,y,ux,uy,span,bridge}=p, half=span/2, w=p.road.w/2+0.7;
  const wx=p.worldX??x, wy=p.worldY??y, dz=p.g-groundXY(wx,wy);
  const groundAt=t=>groundXY(wx+t*ux,wy+t*uy)+dz;
  const left=groundAt(-half), right=groundAt(half);
  if(bridge && drawBridge(c,p,X,Y,left,right,groundAt)) return;
  const point=(t,v,h)=>{
    const z=bridge?left+(right-left)*(t/span+0.5):groundAt(t);
    return projW(x+ux*t-uy*v,y+uy*t+ux*v,z+0.18+h,X,Y);
  };
  const color=col=>rgb(mix(col,HAZE,hazeT(p.R)));
  const steps=bridge?6:12;
  const edge=(x*uy-y*ux)>0?w:-w;
  // End-on, the road approach hides the piers. Paint every support before
  // the deck so it cannot cover a nearer section of roadway.
  if(bridge && Math.abs(x*uy-y*ux)*span>2*w*p.R) for(let i=1;i<steps;i++){
    const a=span*i/steps-half;
    const foot=Math.min(-1,groundAt(a)-(left+(right-left)*i/steps)-0.6);
    const side=edge*0.44;
    const pier=(u,v,z)=>point(a+u,v,z);
    fillPoly(c,[pier(-1,side,foot),pier(1,side,foot),pier(1,side,0),pier(-1,side,0)],color([94,80,67]));
    const end=(x*ux+y*uy)>0?-1:1;
    fillPoly(c,[pier(end,-side,foot),pier(end,side,foot),pier(end,side,0),pier(end,-side,0)],color([117,102,86]));
    fillPoly(c,[pier(-1.5,side,-1.6),pier(1.5,side,-1.6),pier(1.5,side,-0.5),pier(-1.5,side,-0.5)],color([82,68,55]));
  }
  for(let i=0;i<steps;i++) {
    const a=span*i/steps-half,b=span*(i+1)/steps-half;
    if(bridge) {
      fillPoly(c,[point(a,edge,-1),point(b,edge,-1),point(b,edge,0.65),point(a,edge,0.65)],color([151,134,111]));
    }
    fillPoly(c,[point(a,-w,0),point(b,-w,0),point(b,w,0),point(a,w,0)],color(bridge?[192,180,158]:[178,158,130]));
    if(bridge) {
      const side=edge;
      fillPoly(c,[point(a,side,-1),point(b,side,-1),point(b,side,-0.57),point(a,side,-0.57)],color([95,80,66]));
    }
    if(bridge) for (const edge of [-w,w]) {
      fillPoly(c,[point(a,edge,0),point(b,edge,0),point(b,edge,0.65),point(a,edge,0.65)],color([142,126,103]));
      fillPoly(c,[point(a,edge,0.65),point(b,edge,0.65),point(b,edge*0.91,0.65),point(a,edge*0.91,0.65)],color([218,201,172]));
    }
  }
}
