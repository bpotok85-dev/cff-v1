import { appState } from '../js/session.js';
import { ALT_BASE, FOV_MILS, GM, GZD, H_OBS, OBS_CS, SQ, apparentWidth, clamp, elOf, fmtAz, milToRad, radToMil, xyToGrid, xyToPolar } from '../js/core.js';
import { BANDS, BUILDINGS, GRAVEL, HAZE, ITEMS, LANDMARKS, POLES, POWER, RIDGES, ROADSEGS, SAND_LIT, SAND_SHADE, SKY_HZ, SKY_TOP, albedo, ground, groundXY, hazeT, mix, mulberry32, rgb, ridgeH, vegAt } from '../js/terrain.js';
import { LIGHT, LIGHT_W, MODELS } from '../js/models.js';
import { $, PX_PER_MIL_BINO, canvas, ctx, level, scale, sctx, staticCv, ui, view } from '../js/state.js';
import { hiddenTgt, tgtEls } from '../js/targets.js';
import { drawMap } from './map.js';
import { setCanvasScale } from './viewport.js';

/* ================= Drawing ================= */
function drawStatic(c, s, W, H) {
  const cx = W / 2, cy = H / 2, azL = view.az - cx / s, azR = view.az + cx / s, step = 7 / s;
  const azs = []; for (let a = azL - step; a <= azR + step; a += step) azs.push(a);
  const X = a => cx + (a - view.az) * s, Y = e => cy - (e - view.el) * s;
  const yH = Y(0), sky = c.createLinearGradient(0, yH - 900, 0, yH);
  sky.addColorStop(0, rgb(SKY_TOP)); sky.addColorStop(1, rgb(SKY_HZ));
  c.fillStyle = sky; c.fillRect(0, 0, W, H);
  for (const r of RIDGES) {
    const f = 1 - Math.exp(-r.R / 14000);
    c.beginPath(); c.moveTo(X(azs[0]), H);
    let minY = H;
    for (const a of azs) { const y = Y(elOf(ridgeH(r, a), r.R)); minY = Math.min(minY, y); c.lineTo(X(a), y); }
    c.lineTo(X(azs[azs.length - 1]), H); c.closePath();
    const gr = c.createLinearGradient(0, minY, 0, Y(elOf(r.base, r.R)));
    gr.addColorStop(0, rgb(mix(mix(r.col, [235, 225, 205], 0.25), HAZE, f)));
    gr.addColorStop(1, rgb(mix(mix(r.col, [70, 66, 60], 0.25), HAZE, f)));
    c.fillStyle = gr; c.fill();
  }
  const list = BANDS.map(R => ({ R, k: 0 }));
  for (const it of ITEMS) if (it.az > azL - 4 && it.az < azR + 4) list.push({ R: it.R, k: 1, it });
  if (appState.target) for (const el of tgtEls()) list.push({ R: el.R, k: 2, el });
  for (const sg of ROADSEGS) if (sg.az > azL - 30 && sg.az < azR + 30) list.push({ R: sg.R, k: 3, sg });
  if (appState.target && appState.target.tracks && !hiddenTgt()) for (const sg of appState.target.tracks) if (sg.az > azL - 10 && sg.az < azR + 10) list.push({ R: sg.R, k: 3, sg });
  for (let i = 0; i < POLES.length; i++) { const P = POLES[i]; if (P.az > azL - 15 && P.az < azR + 15) list.push({ R: P.R, k: 6, P, next: POLES[i + 1] }); }
  for (const b of BUILDINGS) if (b.az > azL - 10 && b.az < azR + 10) list.push({ R: b.R, k: 4, b });
  for (const L of LANDMARKS) if (L.h) { const q = xyToPolar(L.x, L.y); if (q.az > azL - 10 && q.az < azR + 10) list.push({ R: q.R, k: 5, L, q }); }
  list.sort((a, b) => b.R - a.R);
  const x0 = X(azs[0]), x1 = X(azs[azs.length - 1]);
  for (const d of list) {
    if (d.k === 0) {
      const R = d.R, pts = []; let minY = Infinity;
      for (const a of azs) { const y = Y(elOf(ground(a, R), R)); pts.push(y); if (y < minY) minY = y; }
      if (minY > H) continue;
      c.beginPath(); c.moveTo(x0, H);
      for (let i = 0; i < azs.length; i++) c.lineTo(X(azs[i]), pts[i]);
      c.lineTo(x1, H); c.closePath();
      const gr = c.createLinearGradient(x0, 0, x1, 0), ht = hazeT(R);
      for (let i = 0; i < azs.length; i++) {
        const a = azs[i], g1 = ground(a, R), g2 = ground(a, R * 1.035);
        const b = clamp(0.6 + (g2 - g1) / (0.035 * R) * 8, 0.2, 1);
        let col = mix(SAND_SHADE, SAND_LIT, 0.38 + 0.55 * b);
        col = mix(col, GRAVEL, Math.max(0, albedo(a, R) - 0.45) * 1.6);
        { const tt = milToRad(a), vg = vegAt(R * Math.sin(tt), R * Math.cos(tt)); if (vg) col = mix(col, [118, 116, 78], vg * 0.55); }
        gr.addColorStop((X(a) - x0) / (x1 - x0), rgb(mix(col, HAZE, ht)));
      }
      c.fillStyle = gr; c.fill();
    } else if (d.k === 1) {
      const it = d.it;
      if (appState.target && (Math.hypot(it.x - appState.target.x, it.y - appState.target.y) < (appState.target.trench ? 28 : 18) || (appState.target.linear && appState.target.trench.pts.some(([x, y]) => Math.hypot(it.x - x, it.y - y) < 12)) || (appState.target.group && appState.target.group.some(e => Math.hypot(it.x - e.x, it.y - e.y) < 14)))) continue;
      const pm = s * radToMil(1 / it.R), w = it.w * pm, h = it.h * pm;
      if (w < 0.45) continue;
      const base = it.rock ? mix([118, 106, 92], [150, 138, 120], it.tone) : mix([78, 84, 52], [104, 104, 66], it.tone);
      if (w >= 1.6) {                                                   // shadow at the base, sun to the left
        c.fillStyle = rgb(mix([70, 56, 40], HAZE, hazeT(it.R)), 0.35);
        c.beginPath(); c.ellipse(X(it.az) + w * 0.18, Y(it.el), w * 0.62, Math.max(h * 0.16, 0.5), 0, 0, Math.PI * 2); c.fill();
      }
      c.fillStyle = rgb(mix(base, HAZE, hazeT(it.R)), w < 1.2 ? 0.6 : 1);
      c.beginPath(); c.ellipse(X(it.az), Y(it.el) - h / 2, Math.max(w / 2, 0.4), Math.max(h / 2, 0.4), 0, 0, Math.PI * 2); c.fill();
    } else if (d.k === 2) {
      if (!hiddenTgt()) drawElement(c, s, X, Y, d.el, false);
    } else if (d.k === 3) {
      const sg = d.sg, col = sg.cls === 'msr' ? [86, 82, 76] : sg.cls === 'road' ? [220, 205, 172] : sg.cls === 'wash' ? [228, 214, 182] : sg.cls === 'tracks' ? [98, 80, 60] : [198, 178, 142];
      c.fillStyle = rgb(mix(col, HAZE, hazeT(sg.R)), sg.cls === 'trail' ? 0.7 : sg.cls === 'wash' ? 0.62 : sg.cls === 'tracks' ? 0.72 * (1 - 0.7 * sg.fade) : 1);
      c.beginPath(); sg.c.forEach(([a, e], i) => { const x = X(a), y = Y(e); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.fill();
    } else if (d.k === 4) {
      drawBuilding(c, d.b, X, Y);
    } else if (d.k === 5) {
      drawLandmark(c, d.L, d.q, X, Y, s);
    } else if (d.k === 6) {
      drawPole(c, d.P, d.next, X, Y, s);
    }
  }
}

// Road wheels (model metres: x forward, y up, z left). T-72 6 per side, BMP-2 6 per side.
const TRACK_WHEELS = {
  t72: { z: 1.81, y: 0.42, r: 0.38, xs: [-2.55, -1.55, -0.55, 0.45, 1.45, 2.45] },
  bmp2: { z: 1.585, y: 0.40, r: 0.35, xs: [-2.45, -1.5, -0.55, 0.4, 1.35, 2.3] },
};
function drawRoadWheels(c, type, px, py, pm, psi, del, ht) {
  const W = TRACK_WHEELS[type]; if (!W || W.r * pm < 0.9) return;
  const cp = Math.cos(psi), sp = Math.sin(psi), cd = Math.cos(del), sd = Math.sin(del);
  if (Math.abs(cp) < 0.3) return;                                    // side not presented
  const z = cp < 0 ? W.z : -W.z, rx = Math.max(W.r * pm * Math.abs(cp), 0.5), ry = W.r * pm;
  for (const x of W.xs) {
    const u = x * cp - z * sp, d = x * sp + z * cp, X = px + u * pm, Y = py - (W.y * cd + d * sd) * pm;
    c.fillStyle = rgb(mix([30, 29, 26], HAZE, ht)); c.beginPath(); c.ellipse(X, Y, rx, ry, 0, 0, Math.PI * 2); c.fill();
    if (ry > 2.2) { c.fillStyle = rgb(mix([92, 88, 70], HAZE, ht)); c.beginPath(); c.ellipse(X, Y, rx * 0.38, ry * 0.38, 0, 0, Math.PI * 2); c.fill(); }
  }
}
function drawElement(c, s, X, Y, el, bodyOnly) {
  const t = appState.target, px = X(el.az), py = Y(elOf(el.g, el.R)), pm = s * radToMil(1 / el.R), ht = hazeT(el.R);
  if ((el.type || t.type) === 'inf') {
    if (t.trench) return drawTrench(c, s, X, Y, t);
    const col = rgb(mix([82, 78, 58], HAZE, ht)), prone = t.state !== 'INTACT';
    t.men.forEach((m, i) => { if (t.state === 'NEUTRALIZED' && i % 2) return; drawMan(c, px + m.dx * pm, py - m.dz * pm * 0.08, pm, prone, col); });
    return;
  }
  const type = el.type || t.type, del = milToRad(-elOf(el.g, el.R)), hw = apparentWidth(type, el.psi) / 2;
  const B = el.berm, bermNear = B && xyToPolar(B.c[0], B.c[1]).R < el.R;
  if (B && !bermNear && !bodyOnly) drawBerm(c, X, Y, B, ht, pm);
  if (!bodyOnly) {
    c.fillStyle = rgb(mix([150, 128, 98], HAZE, ht), B ? 0.35 : 0.55);                 // churned dust at the base
    c.beginPath(); c.ellipse(px, py + 0.1 * pm, (hw + 1.4) * pm, Math.max(0.55 * pm, 0.6), 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = rgb(mix([40, 33, 24], HAZE, ht), 0.62);                             // cast shadow, sun to the left
    c.beginPath(); c.ellipse(px + 0.9 * pm, py, (hw + 0.7) * pm, Math.max(0.42 * pm, 0.5), 0, 0, Math.PI * 2); c.fill();
  }
  if (B) {                                                                            // hull down: sits about 0.4 m into a scraped pit
    c.save(); c.beginPath(); c.rect(px - 1e4, py - 1e4, 2e4, 1e4 + 0.12 * pm); c.clip();
    drawVehicle(c, MODELS[type], px, py + 0.4 * pm, pm, el.psi, del, ht, null);
    drawRoadWheels(c, type, px, py + 0.4 * pm, pm, el.psi, del, ht);
    c.restore();
  } else {
    drawVehicle(c, MODELS[type], px, py, pm, el.psi, del, ht, null);
    drawRoadWheels(c, type, px, py, pm, el.psi, del, ht);
  }
  if (B && bermNear) drawBerm(c, X, Y, B, ht, pm);
}
// Spoil berm: a ridge of fresh-dug soil across the front of a fighting position (world metres, ground following).
function drawBerm(c, X, Y, B, ht, pm) {
  const P = (u, v, z) => { const x = B.c[0] + B.pr[0] * u + B.f[0] * v, y = B.c[1] + B.pr[1] * u + B.f[1] * v; return projW(x, y, groundXY(x, y) + z, X, Y); };
  const n = 8, crest = [], back = [], front = [];
  for (let i = 0; i <= n; i++) {
    const u = (i / n - 0.5) * 2 * B.hw, e = 1 - Math.pow(Math.abs(i / n - 0.5) * 2, 3);    // tapers at the ends
    crest.push(P(u, 0, B.h * (0.35 + 0.65 * e))); back.push(P(u, -B.d, 0)); front.push(P(u, B.d, 0));
  }
  const cxy = B.c, toObs = -(cxy[0] * B.f[0] + cxy[1] * B.f[1]);   // > 0: the outer (front) face looks toward the OP
  const face = (base, lit) => { c.beginPath(); crest.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); for (let i = base.length - 1; i >= 0; i--) c.lineTo(base[i][0], base[i][1]); c.closePath(); c.fillStyle = rgb(mix(lit, HAZE, ht)); c.fill(); };
  if (toObs > 0) { face(back, [132, 106, 78]); face(front, [176, 146, 108]); } else { face(front, [150, 122, 90]); face(back, [168, 138, 102]); }
  if (pm > 5) { c.strokeStyle = rgb(mix([110, 88, 64], HAZE, ht), 0.6); c.lineWidth = 0.6; c.beginPath(); crest.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); }
}
// Trench line seen from the OP: the spoil parapet is the main cue; heads and shoulders show above it unless the
// squad has gone to ground; MG positions are sandbagged rings with the gun's barrel over the front.
function drawTrench(c, s, X, Y, t) {
  const T = t.trench, ht = hazeT(t.R), pm = s * radToMil(1 / t.R), f = T.f;
  const P = (x, y, z) => projW(x, y, groundXY(x, y) + z, X, Y), R = (x, y) => xyToPolar(x, y).R;
  const facing = -(t.x * f[0] + t.y * f[1]) > 0, parts = [];
  for (let i = 0; i < T.pts.length - 1; i++) {
    const [a, b] = [T.pts[i], T.pts[i + 1]], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    parts.push({ R: R(mx, my), draw: () => {                                       // the slot itself: only a dark line at this angle
      const q = [[a, -0.45], [b, -0.45], [b, 0.45], [a, 0.45]].map(([p, o]) => P(p[0] + f[0] * o, p[1] + f[1] * o, -0.02));
      c.beginPath(); q.forEach(([x, y], k) => k ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fillStyle = rgb(mix([46, 38, 30], HAZE, ht), 0.9); c.fill();
    } });
    const off = (p, o, z) => P(p[0] + f[0] * o, p[1] + f[1] * o, z);
    parts.push({ R: R(mx + f[0] * 1.6, my + f[1] * 1.6), draw: () => {             // parapet in front of the trench
      // fresh spoil is darker and redder than the sun-bleached desert floor, which is what makes a trench line readable
      const crest = [off(a, 1.6, 0.6), off(b, 1.6, 0.6)], fr = [off(b, 3.2, 0), off(a, 3.2, 0)], bk = [off(b, 0.6, 0), off(a, 0.6, 0)];
      const fill = (base, col) => { c.beginPath(); [...crest, ...base].forEach(([x, y], k) => k ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fillStyle = rgb(mix(col, HAZE, ht)); c.fill(); };
      if (facing) { fill(bk, [104, 80, 58]); fill(fr, [138, 106, 76]); } else { fill(fr, [112, 86, 62]); fill(bk, [132, 102, 74]); }
    } });
  }
  const stOf = m => t.linear ? t.linear.segs[m.seg].state : t.state;
  const shown = (m, i) => { const st = stOf(m); return st === 'INTACT' ? true : st === 'SUPPRESSED' ? i % 3 === 0 : i % 4 === 0 && !m.gun; };
  T.men.forEach((m, i) => { if (shown(m, i)) parts.push({ R: R(m.x, m.y), draw: () => drawHead(c, P, m, pm, ht, stOf(m) === 'INTACT' ? 0 : 0.18) }); });
  (T.anchors || []).forEach(e => parts.push({ R: e.R, draw: () => drawElement(c, s, X, Y, e, false) }));
  T.mgs.forEach((g, j) => {
    const live = true;
    parts.push({ R: R(g.x, g.y) + 1.4, draw: () => drawMgRing(c, P, g, f, pm, ht, 'back') });
    parts.push({ R: R(g.x, g.y) - 0.01, draw: () => { if (live || pm > 0) drawMgGun(c, P, g, f, pm, ht); } });
    parts.push({ R: R(g.x, g.y) - 1.4, draw: () => drawMgRing(c, P, g, f, pm, ht, 'front') });
  });
  parts.sort((a, b) => b.R - a.R).forEach(p => p.draw());
}
function drawHead(c, P, m, pm, ht, sink) {
  const col = rgb(mix([70, 70, 50], HAZE, ht)), [x0, y0] = P(m.x, m.y, 0.3 - sink), [x1, y1] = P(m.x, m.y, 0.62 - sink), [xh, yh] = P(m.x, m.y, 0.76 - sink);
  c.fillStyle = col;
  if (pm < 2) { c.fillRect(x0 - 0.5, y1, 1.2, Math.max(1, y0 - y1)); return; }
  c.fillRect(x0 - 0.24 * pm, y1, 0.48 * pm, Math.max(1, y0 - y1));                         // shoulders
  c.beginPath(); c.ellipse(xh, yh, Math.max(0.15 * pm, 0.6), Math.max(0.13 * pm, 0.6), 0, 0, Math.PI * 2); c.fill();   // helmet
}
function drawMgRing(c, P, g, f, pm, ht, half) {
  const n = 16, r0 = 1.4, h = 0.6, q = [];             // outer edge 1.75 m: 3.5 m across (on the Sizes card)
  for (let i = 0; i <= n; i++) { const a = i / n * 2 * Math.PI, dx = Math.cos(a), dy = Math.sin(a); q.push({ dx, dy, near: -(g.x * dx + g.y * dy) > 0 }); }
  for (let i = 0; i < n; i++) {
    const A = q[i], B = q[i + 1];
    if ((half === 'front') !== (A.near && B.near)) continue;
    const pa = (o, z) => P(g.x + A.dx * o, g.y + A.dy * o, z), pb = (o, z) => P(g.x + B.dx * o, g.y + B.dy * o, z);
    const lit = 0.75 + 0.25 * Math.max(0, A.dx * LIGHT_W[0] + A.dy * LIGHT_W[1]);
    const pts = [pa(r0 + 0.35, 0), pb(r0 + 0.35, 0), pb(r0, h), pa(r0, h)];
    c.beginPath(); pts.forEach(([x, y], k) => k ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath();
    c.fillStyle = rgb(mix([150, 136, 100].map(v => v * lit), HAZE, ht)); c.fill();
    const top = [pa(r0, h), pb(r0, h), pb(r0 - 0.45, h * 0.92), pa(r0 - 0.45, h * 0.92)];
    c.beginPath(); top.forEach(([x, y], k) => k ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath();
    c.fillStyle = rgb(mix([170, 156, 118], HAZE, ht)); c.fill();
    if (pm > 6 && half === 'front') {                                             // sandbag courses
      c.strokeStyle = rgb(mix([110, 98, 70], HAZE, ht), 0.7); c.lineWidth = 0.5;
      const m1 = pa(r0 + 0.17, h * 0.5), m2 = pb(r0 + 0.17, h * 0.5); c.beginPath(); c.moveTo(m1[0], m1[1]); c.lineTo(m2[0], m2[1]); c.stroke();
    }
  }
}
function drawMgGun(c, P, g, f, pm, ht) {
  const a = P(g.x - f[0] * 0.3, g.y - f[1] * 0.3, 0.6), b = P(g.x + f[0] * 1.9, g.y + f[1] * 1.9, 0.66);
  c.strokeStyle = rgb(mix([28, 28, 26], HAZE, ht)); c.lineWidth = Math.max(0.6, 0.1 * pm);
  c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
}
function drawTarget(c, s, px, py, bodyOnly) {     // single target at a given screen point (kept for callers that pass a point)
  const X = a => px + (a - appState.target.az) * s, Y = e => py - (e - elOf(appState.target.g, appState.target.R)) * s;
  drawElement(c, s, X, Y, appState.target, bodyOnly);
}
function drawMan(c, x, y, pm, prone, col) {
  c.fillStyle = col; c.strokeStyle = col;
  const px = v => Math.max(v * pm, 0.6);
  if (prone) {
    c.fillRect(x - 0.9 * pm, y - 0.32 * pm, px(1.6), px(0.32));
    c.beginPath(); c.arc(x + 0.85 * pm, y - 0.24 * pm, px(0.13), 0, Math.PI * 2); c.fill(); return;
  }
  if (pm < 2.2) {                                    // far away: a simple upright figure, still man-sized
    c.fillRect(x - 0.2 * pm, y - 1.56 * pm, px(0.4), px(1.56));
    c.beginPath(); c.arc(x, y - 1.68 * pm, px(0.13), 0, Math.PI * 2); c.fill(); return;
  }
  c.fillRect(x - 0.17 * pm, y - 0.86 * pm, px(0.13), px(0.86));                     // legs
  c.fillRect(x + 0.04 * pm, y - 0.86 * pm, px(0.13), px(0.86));
  c.fillRect(x - 0.21 * pm, y - 1.5 * pm, px(0.42), px(0.66));                      // torso and gear
  c.beginPath(); c.arc(x, y - 1.64 * pm, px(0.13), 0, Math.PI * 2); c.fill();      // head
  c.lineWidth = Math.max(0.08 * pm, 0.6);                                            // weapon at the ready
  c.beginPath(); c.moveTo(x - 0.25 * pm, y - 1.2 * pm); c.lineTo(x + 0.5 * pm, y - 1.36 * pm); c.stroke();
}
function drawVehicle(c, faces, px, py, pm, psi, del, ht, flat) {
  const cp = Math.cos(psi), sp = Math.sin(psi), cd = Math.cos(del), sd = Math.sin(del), drawn = [];
  for (const f of faces) {
    const [nx, ny, nz] = f.n, nu = nx * cp - nz * sp, nd = nx * sp + nz * cp;
    if (ny * sd - nd * cd <= 0.0005) continue;
    let dsum = 0;
    const pts = f.pts.map(([x, y, z]) => { const u = x * cp - z * sp, d = x * sp + z * cp; dsum += d * cd - y * sd; return [px + u * pm, py - (y * cd + d * sd) * pm]; });
    const lit = 0.5 + 0.5 * Math.max(0, nu * LIGHT[0] + ny * LIGHT[1] + nd * LIGHT[2]);
    const base = flat ? flat.map(v => v * (0.72 + 0.4 * lit)) : f.col.map(v => v * (0.46 + 0.62 * lit));
    drawn.push({ pts, depth: dsum / pts.length, col: mix(base, HAZE, ht) });
  }
  drawn.sort((a, b) => b.depth - a.depth);
  for (const f of drawn) {
    c.beginPath(); f.pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath();
    c.fillStyle = rgb(f.col); c.fill();
    if (pm > 4) { c.strokeStyle = rgb(f.col); c.lineWidth = 0.6; c.stroke(); }
  }
}
function projW(x, y, z, X, Y) { const q = xyToPolar(x, y); return [X(q.az), Y(elOf(z, q.R))]; }
function drawBuilding(c, b, X, Y) {
  const cr = Math.cos(b.rot), sr = Math.sin(b.rot), hw = b.w / 2, hd = b.d / 2, ht = hazeT(b.R);
  const loc = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [b.x + u * cr - v * sr, b.y + u * sr + v * cr]);
  const z0 = b.g - 0.5, z1 = b.g + b.h, base = mix([158, 140, 112], [204, 188, 158], b.tone);
  { const q = loc.map(([x, y]) => projW(x + 3, y - 2, b.g, X, Y));                  // shadow on the ground
    c.beginPath(); q.forEach(([x, y], k) => k ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath();
    c.fillStyle = rgb(mix([52, 44, 34], HAZE, ht), 0.55); c.fill(); }
  for (let i = 0; i < 4; i++) {
    const a = loc[i], e = loc[(i + 1) % 4], mx = (a[0] + e[0]) / 2, my = (a[1] + e[1]) / 2;
    let nx = e[1] - a[1], ny = -(e[0] - a[0]); const nl = Math.hypot(nx, ny); nx /= nl; ny /= nl;
    if ((mx - b.x) * nx + (my - b.y) * ny < 0) { nx = -nx; ny = -ny; }
    if (-mx * nx - my * ny <= 0) continue;
    const lit = 0.6 + 0.4 * Math.max(0, nx * LIGHT_W[0] + ny * LIGHT_W[1]);
    const P = [projW(a[0], a[1], z0, X, Y), projW(e[0], e[1], z0, X, Y), projW(e[0], e[1], z1, X, Y), projW(a[0], a[1], z1, X, Y)];
    c.beginPath(); P.forEach(([x, y], k) => k ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath();
    c.fillStyle = rgb(mix(base.map(v => v * lit), HAZE, ht)); c.fill();
  }
  const Rf = loc.map(([x, y]) => projW(x, y, z1, X, Y));
  c.beginPath(); Rf.forEach(([x, y], k) => k ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath();
  c.fillStyle = rgb(mix(base.map(v => Math.min(255, v * 1.04)), HAZE, ht)); c.fill();
}
function drawPole(c, P, next, X, Y, s) {
  const pm = s * radToMil(1 / P.R), ht = hazeT(P.R), x = X(P.az), y0 = Y(elOf(P.g, P.R)), yt = Y(elOf(P.g + POWER.h, P.R));
  const col = rgb(mix([74, 62, 48], HAZE, ht * 0.85));
  c.strokeStyle = col; c.lineWidth = Math.max(0.7, 0.3 * pm);
  c.beginPath(); c.moveTo(x, y0); c.lineTo(x, yt); c.stroke();
  if (pm > 1.2) { c.beginPath(); c.moveTo(x - 1.1 * pm, yt + 0.4 * pm); c.lineTo(x + 1.1 * pm, yt + 0.4 * pm); c.stroke(); }   // cross-arm
  if (next) {                                                        // wire to the next pole, with sag
    const xn = X(next.az), yn = Y(elOf(next.g + POWER.h, next.R)), sag = Math.max(1, 0.6 * pm);
    c.strokeStyle = rgb(mix([60, 56, 50], HAZE, ht * 0.85), 0.6); c.lineWidth = 0.6;
    c.beginPath(); c.moveTo(x, yt); c.quadraticCurveTo((x + xn) / 2, (yt + yn) / 2 + sag * 2, xn, yn); c.stroke();
  }
}
function drawLandmark(c, L, q, X, Y, s) {
  const g = groundXY(L.x, L.y), pm = s * radToMil(1 / q.R), x = X(q.az), y0 = Y(elOf(g, q.R)), ht = hazeT(q.R);
  if (L.id === 'mast') {
    const top = Y(elOf(g + L.h, q.R)), n = 9, w = Math.max(1, 0.8 * pm);
    for (let i = 0; i < n; i++) {
      c.strokeStyle = rgb(mix(i % 2 ? [236, 236, 230] : [196, 52, 40], HAZE, ht * 0.7)); c.lineWidth = w;
      c.beginPath(); c.moveTo(x, y0 + (top - y0) * i / n); c.lineTo(x, y0 + (top - y0) * (i + 1) / n); c.stroke();
    }
    c.strokeStyle = rgb(mix([110, 110, 105], HAZE, ht), 0.5); c.lineWidth = 0.6;
    c.beginPath(); c.moveTo(x - 14 * pm, y0); c.lineTo(x, top + (y0 - top) * 0.25); c.moveTo(x + 14 * pm, y0); c.lineTo(x, top + (y0 - top) * 0.25); c.stroke();
  } else if (L.id === 'tower') {
    const yTop = Y(elOf(g + 22, q.R)), yTank = Y(elOf(g + 25, q.R)), col = rgb(mix([170, 174, 174], HAZE, ht * 0.8));
    c.strokeStyle = col; c.lineWidth = Math.max(0.8, 0.5 * pm);
    c.beginPath(); c.moveTo(x - 3.5 * pm, y0); c.lineTo(x - 2 * pm, yTop); c.moveTo(x + 3.5 * pm, y0); c.lineTo(x + 2 * pm, yTop); c.moveTo(x, y0); c.lineTo(x, yTop); c.stroke();
    c.fillStyle = col; c.beginPath(); c.ellipse(x, yTank, Math.max(4.5 * pm, 1.5), Math.max(3.2 * pm, 1.2), 0, 0, Math.PI * 2); c.fill();
  }
}

function burstScreen(b, s, W, H) {
  const pm = s * radToMil(1 / b.R);
  return { x: W / 2 + (b.az - view.az) * s, y: H / 2 - (b.el - view.el) * s, pm };
}
// Wind: one direction for the whole scene, so smoke always drifts the same way (to the observer's right, ~2 m/s).
const WIND_MS = 2.0;
// Terrain in front of a burst: for each column across the burst, the highest elevation angle of any ground
// nearer to the observer than the burst. The burst is drawn only above that line, so a round behind a rise
// loses its base (or disappears) the way a real one would. Bursts don't move, so this is worked out once.
function burstOcclusion(b) {
  if (b.occ) return b.occ;
  const halfW = 60, cols = 13, out = [];
  for (let i = 0; i < cols; i++) {
    const az = b.az + radToMil((i / (cols - 1) - 0.5) * 2 * halfW / b.R);
    let top = -Infinity;
    for (let r = 60; r < b.R - 20; r *= 1.025) { const e = elOf(ground(az, r), r); if (e > top) top = e; }
    out.push({ az, el: top });
  }
  return (b.occ = out);
}
function clipToVisible(c, b, s, W, H) {
  const occ = burstOcclusion(b), X = a => W / 2 + (a - view.az) * s, Y = e => H / 2 - (e - view.el) * s;
  c.beginPath(); c.moveTo(X(occ[0].az), -10000);
  for (const p of occ) c.lineTo(X(p.az), p.el === -Infinity ? H + 10000 : Y(p.el));
  c.lineTo(X(occ[occ.length - 1].az), -10000); c.closePath(); c.clip();
}
// Bursts drawn in depth order with the target: those beyond the target first, then the target again on top of
// them (a vehicle hides the base of a round that lands behind it), then those in front of it.
function drawBurstsDepth(c, s, W, H, now) {
  const shared = { marked: new Set(), edge: [] };
  const live = appState.bursts.filter(b => { const a = (now - b.t0) / 1000; return a >= 0 && a <= 60; }).sort((a, b) => b.R - a.R);
  const X = a => W / 2 + (a - view.az) * s, Y = e => H / 2 - (e - view.el) * s;
  const items = live.map(b => ({ R: b.R, b }));
  if (appState.target && !hiddenTgt()) for (const el of tgtEls()) items.push({ R: el.R + 3, el });
  items.sort((a, b) => b.R - a.R);
  let farBurst = false;
  for (const it of items) {
    if (it.b) { drawBursts(c, s, W, H, now, [it.b], shared); farBurst = true; continue; }
    if (farBurst) drawElement(c, s, X, Y, it.el, true);       // a vehicle hides the base of a round that lands behind it
    drawDamageSmoke(c, s, X, Y, it.el, now);
  }
  drawEdgeMarkers(c, W, shared.edge);
}
function drawBursts(c, s, W, H, now, list = appState.bursts, shared = null) {
  const seen = c === ctx, marked = shared ? shared.marked : new Set(), edge = shared ? shared.edge : [];   // one edge marker per side
  for (const b of list) {
    const a = (now - b.t0) / 1000;
    if (a < 0 || a > 60) continue;
    const bs = burstScreen(b, s, W, H), x = bs.x, y = bs.y, k = b.sc || 1, pm = bs.pm, ht = hazeT(b.R);
    if (x < -300 || x > W + 300) continue;
    c.save(); clipToVisible(c, b, s, W, H);
    const r = mulberry32(Math.floor(b.t0 * 7) | 0), cal = k;                     // per-burst shape, stable from frame to frame
    const grow = 1 - Math.exp(-a / 1.1), fade = Math.exp(-a / 11) * Math.min(1, a / 0.06);
    const drift = a * WIND_MS * pm;                                             // metres drifted, in pixels
    // 1. scorch / dust stain marks the point of impact; lasts longest and is what you spot
    c.fillStyle = rgb(mix([62, 52, 40], HAZE, ht * 0.85), Math.min(0.55, 0.55 * Math.exp(-a / 40)) * Math.min(1, a / 0.1));
    c.beginPath(); c.ellipse(x, y, Math.max(3.2 * cal * pm, 1), Math.max(0.9 * cal * pm, 0.6), 0, 0, Math.PI * 2); c.fill();
    // 1b. dark root: the base of the burst stays put while the column drifts, so the impact point stays readable
    if (a < 8) {
      c.fillStyle = rgb(mix(cal > 1.3 ? [44, 34, 24] : [56, 48, 40], HAZE, ht * 0.8), 0.8 * Math.exp(-a / 3.2) * Math.min(1, a / 0.05));
      c.beginPath(); c.ellipse(x, y - 0.5 * cal * pm, Math.max(1.6 * cal * pm, 1.2), Math.max(1.1 * cal * pm, 0.9), 0, 0, Math.PI * 2); c.fill();
    }
    // 1c. ejecta: dark spray thrown up and out from the impact point in the first second
    if (a < 0.7) {                                    // a few metres of dark spray, gone within the first second
      const n = cal > 1.3 ? 9 : 6, fan = cal > 1.3 ? 1.9 : 1.5, L = (2 + 6 * Math.min(1, a / 0.25)) * cal * pm, ef = 1 - a / 0.7;
      c.strokeStyle = rgb(mix([52, 41, 30], HAZE, ht * 0.85), 0.7 * ef); c.lineWidth = Math.max(0.8, 0.35 * cal * pm); c.lineCap = 'round';
      c.beginPath();
      for (let i = 0; i < n; i++) {
        const ang = -Math.PI / 2 + (i / (n - 1) - 0.5) * fan + (r() - 0.5) * 0.18, len = L * (0.55 + 0.5 * r());
        c.moveTo(x, y - 0.3 * cal * pm); c.lineTo(x + Math.cos(ang) * len, y - 0.3 * cal * pm + Math.sin(ang) * len);
      }
      c.stroke(); c.lineCap = 'butt';
    }
    // 2. flash
    if (a < 0.18) {
      const f = 1 - a / 0.18;
      c.fillStyle = `rgba(255,232,170,${0.95 * f})`;
      c.beginPath(); c.ellipse(x, y - 1.2 * cal * pm, Math.max(4 * cal * pm, 2.5), Math.max(2.6 * cal * pm, 2), 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = `rgba(255,255,235,${f})`;
      c.beginPath(); c.arc(x, y - 0.8 * cal * pm, Math.max(1.3 * cal * pm, 1.2), 0, Math.PI * 2); c.fill();
    }
    // 3. low ground skirt of thrown dust, spreading sideways
    const sk = (4 + 14 * grow) * cal * pm;
    c.fillStyle = rgb(mix([150, 126, 96], HAZE, ht), 0.62 * fade);
    c.beginPath(); c.ellipse(x + drift * 0.25, y - 0.6 * cal * pm, Math.max(sk, 1.5), Math.max((1.2 + 1.8 * grow) * cal * pm, 0.8), 0, 0, Math.PI * 2); c.fill();
    // 4. dirt column: narrow, dark base rooted at the impact point, widening and lightening upward, leaning with the wind
    // drawn top-down so the dark base sits in front; soft-edged lobes overlap into one column
    const Hm = (5 + 17 * grow) * cal, lobes = 11, L = [];
    for (let i = 0; i < lobes; i++) {
      const t = (i + 0.5) / lobes;
      L.push({ t, rad: (1.7 + 3.4 * t * t + 2.4 * grow * t) * cal * (0.85 + 0.3 * r()), jit: (r() - 0.5) * 1.0 * cal * pm });
    }
    for (let i = lobes - 1; i >= 0; i--) {
      const { t, rad, jit } = L[i], hgt = Hm * t, lean = drift * t * t + jit;
      const base = cal > 1.3 ? [64, 50, 36] : [78, 68, 56], top = cal > 1.3 ? [168, 150, 124] : [182, 176, 164];   // 155 mm: more soil
      const col = mix(mix(base, top, Math.min(1, t * 1.15 + a / 30)), HAZE, ht);
      const cx = x + lean, cy = y - hgt * pm, R = Math.max(rad * pm, 1);
      const al = (0.9 - 0.4 * t) * fade;
      if (R < 3) { c.fillStyle = rgb(col, al); c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill(); continue; }
      const g = c.createRadialGradient(cx, cy, R * 0.15, cx, cy, R);
      g.addColorStop(0, rgb(col, al)); g.addColorStop(0.65, rgb(col, al * 0.8)); g.addColorStop(1, rgb(col, 0));
      c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fill();
    }
    c.restore();
    // 5. off-screen marker: the round is in the binocular field but outside what the screen shows (true scale)
    if (seen && a < 12 && level() !== 'adv' && view.bino && view.zoom !== 'full' && (x < 0 || x > W) && Math.abs(b.az - view.az) <= FOV_MILS / 2 && !marked.has(x < 0)) {
      marked.add(x < 0); edge.push({ left: x < 0, ey: clamp(y - 6 * cal * pm, 40, H - 40) });
    }
  }
  if (!shared) drawEdgeMarkers(c, W, edge);
}
function drawEdgeMarkers(c, W, edge) {
  for (const { left, ey } of edge) {
    { const ex = left ? 6 : W - 6;
      c.fillStyle = 'rgba(224,190,78,0.95)';
      c.beginPath(); c.moveTo(ex, ey); c.lineTo(ex + (left ? 12 : -12), ey - 8); c.lineTo(ex + (left ? 12 : -12), ey + 8); c.closePath(); c.fill();
      c.font = '600 11px "IBM Plex Sans Condensed", sans-serif'; c.textAlign = left ? 'left' : 'right'; c.textBaseline = 'middle';
      c.fillStyle = 'rgba(14,16,10,0.8)'; const tw = c.measureText('BURST · Z for full field').width + 8;
      c.fillRect(left ? ex + 16 : ex - 16 - tw, ey - 9, tw, 18);
      c.fillStyle = '#e0be4e'; c.fillText('BURST · Z for full field', left ? ex + 20 : ex - 20, ey);
    }
  }
}
// A round inside the ECR leaves a vehicle wreathed in light grey smoke and dust for about 25 s (longer while
// suppressed), so the observer can see the adjustment is on. Lighter and thinner than the black smoke of a kill.
const NEAR_HIT_S = 25;
const nearHitAge = (now, el = appState.target) => el && el.lastEcrHit ? (now - el.lastEcrHit) / 1000 : Infinity;
function drawNearHitSmoke(c, s, X, Y, el, now) {
  if (!appState.target || appState.target.type === 'inf' || /NEUTRALIZED|DESTROYED/.test(el.state)) return;
  const age = nearHitAge(now, el), sup = el.state === 'SUPPRESSED';
  if (age > NEAR_HIT_S && !sup) return;
  const fade = sup ? 1 : Math.min(1, age / 0.6) * (1 - Math.max(0, age - NEAR_HIT_S * 0.6) / (NEAR_HIT_S * 0.4));
  const pm = s * radToMil(1 / el.R), x = X(el.az), y = Y(elOf(el.g, el.R));
  const ht = hazeT(el.R), t = now / 1000 + el.x * 0.013, hw = (apparentWidth(el.type || appState.target.type, el.psi) || 4) / 2;
  for (let i = 0; i < 7; i++) {
    const ph = (t * 0.18 + i / 7) % 1, off = ((i * 37) % 7 / 6 - 0.5) * hw * 1.4;
    const h = (1.2 + ph * 7) * pm, r = (0.9 + ph * 2.6) * pm;
    c.fillStyle = rgb(mix([168, 162, 150], HAZE, ht * 0.7 + ph * 0.25), 0.5 * fade * (1 - ph));
    c.beginPath(); c.arc(x + off * pm + ph * WIND_MS * 1.5 * pm, y - h, Math.max(r, 0.8), 0, Math.PI * 2); c.fill();
  }
}
function drawDamageSmoke(c, s, X, Y, el, now) {
  drawNearHitSmoke(c, s, X, Y, el, now);
  if (!appState.target || appState.target.type === 'inf' || !/NEUTRALIZED|DESTROYED/.test(el.state)) return;
  const heavy = el.state === 'DESTROYED';
  const pm = s * radToMil(1 / el.R), x = X(el.az), y = Y(elOf(el.g, el.R));
  const ht = hazeT(el.R), t = now / 1000 + el.x * 0.013, n = heavy ? 9 : 6, k = heavy ? 1.5 : 1;
  if (heavy) { c.fillStyle = `rgba(255,${150 + (Math.sin(t * 13) * 40 | 0)},40,0.75)`; c.beginPath(); c.ellipse(x, y - 1.6 * pm, Math.max(1.4 * pm, 0.8), Math.max(0.9 * pm, 0.6), 0, 0, Math.PI * 2); c.fill(); }
  for (let i = 0; i < n; i++) {
    const ph = ((t * 0.25 + i / n) % 1), h = (2 + ph * 14 * k) * pm, r = (1 + ph * 3.5 * k) * pm;
    c.fillStyle = rgb(mix([36, 34, 32], HAZE, ht * 0.8 + ph * 0.3), 0.62 * (1 - ph));
    c.beginPath(); c.arc(x + ph * 4 * pm, y - h, Math.max(r, 0.8), 0, Math.PI * 2); c.fill();
  }
}

function drawReticle(c, s, cx, cy) {
  const fine = true;   // M22-style scale with 1-mil ticks across the center
  c.save();
  c.strokeStyle = 'rgba(14,11,7,0.92)'; c.fillStyle = 'rgba(14,11,7,0.92)'; c.lineWidth = 1;
  const line = (x1, y1, x2, y2) => { c.beginPath(); c.moveTo(Math.round(x1) + 0.5, Math.round(y1) + 0.5); c.lineTo(Math.round(x2) + 0.5, Math.round(y2) + 0.5); c.stroke(); };
  c.font = '600 11px "IBM Plex Mono", monospace'; c.textAlign = 'center'; c.textBaseline = 'bottom';
  line(cx - 50 * s, cy, cx + 50 * s, cy);
  for (let m = -50; m <= 50; m++) {
    const major = m % 10 === 0, mid = m % 5 === 0, fn = fine && Math.abs(m) <= 10;
    if (!(major || mid || fn)) continue;
    const len = major ? 2 : mid ? 1.2 : 0.6, x = cx + m * s;
    line(x, cy, x, cy - len * s);
    if (major && m !== 0) c.fillText(String(Math.abs(m)), x, cy - 2.2 * s - 1);
  }
  line(cx, cy - 20 * s, cx, cy + 20 * s);
  c.textAlign = 'right'; c.textBaseline = 'middle';
  for (let m = -20; m <= 20; m++) {
    if (m === 0) continue;
    const major = m % 10 === 0, mid = m % 5 === 0, fn = fine && Math.abs(m) <= 10;
    if (!(major || mid || fn)) continue;
    const len = major ? 1.8 : mid ? 1.1 : 0.5, y = cy - m * s;
    line(cx - len * s, y, cx, y);
    if (major) c.fillText(String(Math.abs(m)), cx - 2 * s - 3, y);
  }
  c.restore();
}

function drawCompass(c, s, W) {
  const cx = W / 2, h = 24;
  const stepM = [1, 5, 10, 20, 50, 100].find(v => v * s >= 12) || 100;
  const labelM = [5, 10, 20, 50, 100, 200, 500].find(v => v * s >= 70 && v % stepM === 0) || 500;
  c.save();
  c.fillStyle = 'rgba(12,14,9,0.68)'; c.fillRect(0, 0, W, h);
  c.strokeStyle = 'rgba(235,229,209,0.75)'; c.fillStyle = 'rgba(235,229,209,0.85)'; c.lineWidth = 1;
  c.font = '400 10px "IBM Plex Mono", monospace'; c.textAlign = 'center'; c.textBaseline = 'top';
  const azC = view.az - GM, azL = azC - cx / s, azR = azC + cx / s;     // compass reads magnetic
  for (let m = Math.floor(azL / stepM) * stepM; m <= azR; m += stepM) {
    const x = Math.round(cx + (m - azC) * s) + 0.5, lab = m % labelM === 0;
    c.beginPath(); c.moveTo(x, h); c.lineTo(x, h - (lab ? 8 : 4)); c.stroke();
    if (lab) c.fillText(fmtAz(m), x, 3);
  }
  c.fillStyle = '#e2a83c';
  c.beginPath(); c.moveTo(cx - 6, h + 7); c.lineTo(cx + 6, h + 7); c.lineTo(cx, h); c.closePath(); c.fill();
  const txt = `AZ ${fmtAz(azC)} MAG  EL ${view.el >= 0 ? '+' : '−'}${Math.abs(Math.round(view.el))}`;
  c.font = '600 11px "IBM Plex Mono", monospace';
  const tw = c.measureText(txt).width + 14;
  c.fillStyle = 'rgba(12,14,9,0.78)'; c.fillRect(cx - tw / 2, h + 9, tw, 18);
  c.fillStyle = '#ebe5d1'; c.textBaseline = 'middle'; c.fillText(txt, cx, h + 18);
  c.restore();
}

function draw() {
  if (!appState.target || $("main").hidden) return;              // nothing to draw while the home page is up
  const W = appState.cssW, H = appState.cssH, s = scale(), cx = W / 2, cy = H / 2, now = performance.now();
  if (view.map) { setCanvasScale(ctx); const t0 = performance.now(); drawMap(ctx, W, H); PERF.map++; PERF.mapMs += performance.now() - t0; return; }
  const key = [view.az.toFixed(3), view.el.toFixed(3), view.bino, view.zoom, W, H, appState.dpr, appState.target && appState.target.az, appState.target && appState.target.psi, appState.target && appState.target.sig, appState.target && appState.target.type, appState.target && appState.target.x].join('|');
  if (key !== appState.staticKey) {
    staticCv.width = canvas.width; staticCv.height = canvas.height;
    setCanvasScale(sctx);
    const t0 = performance.now(); drawStatic(sctx, s, W, H); PERF.stat++; PERF.statMs += performance.now() - t0;
    appState.staticKey = key;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (view.bino) {
    const r = FOV_MILS / 2 * s;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    setCanvasScale(ctx);
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(staticCv, 0, 0); setCanvasScale(ctx);
    drawBurstsDepth(ctx, s, W, H, now);
    drawReticle(ctx, s, cx, cy);
    const vg = ctx.createRadialGradient(cx, cy, r * 0.82, cx, cy, r);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.85)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    ctx.restore();
  } else {
    ctx.drawImage(staticCv, 0, 0); setCanvasScale(ctx);
    drawBurstsDepth(ctx, s, W, H, now);
    ctx.strokeStyle = 'rgba(20,16,10,0.55)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx - 8, cy + 0.5); ctx.lineTo(cx + 8, cy + 0.5); ctx.moveTo(cx + 0.5, cy - 8); ctx.lineTo(cx + 0.5, cy + 8); ctx.stroke();
    ctx.font = '500 11px "IBM Plex Sans Condensed", sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(12,14,9,0.7)'; const msg = 'Double-click or press B to raise binoculars';
    const mw = ctx.measureText(msg).width + 12; ctx.fillRect(8, H - 26, mw, 18);
    ctx.fillStyle = '#ebe5d1'; ctx.fillText(msg, 14, H - 12);
  }
  drawHud(ctx, W, H);
  if (ui.compass.checked) drawCompass(ctx, s, W);
}
function drawHud(c, W, H) {
  const txt = `${OBS_CS} OP · ${GZD} ${SQ} ${xyToGrid(0, 0)} · ALT ${ALT_BASE + H_OBS} m`;
  c.font = '600 11px "IBM Plex Mono", monospace';
  const tw = c.measureText(txt).width + 14, x = W - tw - 8, y = H - (W < 620 && !view.bino ? 48 : 26);
  c.fillStyle = 'rgba(12,14,9,0.8)'; c.fillRect(x, y, tw, 18);
  c.fillStyle = '#e2a83c'; c.fillRect(x, y, 2, 18);
  c.fillStyle = '#ebe5d1'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(txt, x + 8, y + 9);
  if (view.bino) {
    const z = view.zoom === 'full' ? '7×50 · FULL FIELD · 124 MILS' : `7×50 · TRUE SCALE · ${Math.round(W / PX_PER_MIL_BINO)} MILS SHOWN`;
    const zw = c.measureText(z).width + 14, zy = H - 26;
    c.fillStyle = 'rgba(12,14,9,0.8)'; c.fillRect(8, zy, zw, 18);
    c.fillStyle = view.zoom === 'full' ? '#7fc583' : '#e2a83c'; c.fillRect(8, zy, 2, 18);
    c.fillStyle = '#ebe5d1'; c.fillText(z, 16, zy + 9);
  }
}
const needsAnim = () => { const now = performance.now(); return appState.bursts.some(b => now - b.t0 < 61000) || (appState.target && appState.target.type !== 'inf' && tgtEls().some(e => /NEUTRALIZED|DESTROYED|SUPPRESSED/.test(e.state) || nearHitAge(now, e) <= NEAR_HIT_S)); };
// Render counters for profiling (tests read them through window.__cffPerf; they cost a few additions per frame).
const PERF = { draw: 0, drawMs: 0, stat: 0, statMs: 0, map: 0, mapMs: 0 };
function tick() { appState.frame = 0; const t = performance.now(); draw(); PERF.draw++; PERF.drawMs += performance.now() - t; if (needsAnim()) appState.frame = requestAnimationFrame(tick); }
const requestDraw = () => { if (!appState.frame) appState.frame = requestAnimationFrame(tick); };

export { PERF, TRACK_WHEELS, burstOcclusion, drawMan, drawVehicle, requestDraw };
