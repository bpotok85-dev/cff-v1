import { appState } from '../js/session.js';
import { AGENCIES, ALT_BASE, GM, GZD, OBS_CS, OP_E, OP_N, SQ, clamp, fmtAz, milToRad, polarToXY, xyToGrid, xyToPolar } from '../js/core.js';
import { parcels, rural } from '../js/countryside.js';
import { crossings, wadiWidth, BOULDERS, BUILDINGS, BUTTE, GULLY, HILL, KNOLL, LANDMARKS, POLES, POWER, ROADS, TOWNS, WADI, altAt, groundXY, mix, mulberry32, vegAt } from '../js/terrain.js';
import { canvas, level, mapView } from '../js/state.js';
import { requestDraw } from './canvas.js';
import { PT, endsInfo, plotOrigin, rectInfo } from './plotting.js';
import { fmtN } from '../js/stats.js';
import { pad4 } from '../js/parser.js';

/* ================= Map ================= */
const MAP = { X0: -2400, X1: 6800, Y0: -4000, Y1: 4000 };
// Anchor the centre of each cyan frame, excluding side labels and echelon marks.
function unitSymbol(file, x, y) {
  const image = new Image();
  image.onload = () => requestDraw();
  image.src = new URL('../assets/map/' + file, import.meta.url).href;
  return { image, x, y };
}
const unitSymbols = {
  sc: unitSymbol('scorpion.png', 259, 188),
  rc: unitSymbol('red-cloud.png', 345, 163)
};
function buildMap() {
  const st = 20, nx = (MAP.X1 - MAP.X0) / st + 1, ny = (MAP.Y1 - MAP.Y0) / st + 1, h = new Float32Array(nx * ny);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const v = groundXY(MAP.X0 + i * st, MAP.Y1 - j * st); h[j * nx + i] = v; if (v < lo) lo = v; if (v > hi) hi = v;
  }
  const small = document.createElement('canvas'); small.width = nx; small.height = ny;
  const sc = small.getContext('2d'), img = sc.createImageData(nx, ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const v = h[j * nx + i];
    let col = mix([238, 229, 204], [208, 188, 150], clamp((v - lo) / (hi - lo), 0, 1));
    const vg = vegAt(MAP.X0 + i * st, MAP.Y1 - j * st); if (vg) col = mix(col, [178, 188, 134], vg * 0.6);
    const o = (j * nx + i) * 4;
    img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255;
  }
  sc.putImageData(img, 0, 0);
  const px = 2, cv = document.createElement('canvas'); cv.width = (nx - 1) * px; cv.height = (ny - 1) * px;
  const c = cv.getContext('2d'); c.imageSmoothingEnabled = true; c.drawImage(small, 0, 0, cv.width, cv.height);
  const CI = 5, placed = [];
  for (let L = Math.ceil(lo / CI) * CI; L <= hi; L += CI) {
    const index = ((Math.round(L) % 25) + 25) % 25 === 0, cand = [];
    c.strokeStyle = index ? 'rgba(124,80,38,0.85)' : 'rgba(150,102,56,0.5)'; c.lineWidth = index ? 1.3 : 0.7;
    c.beginPath();
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = h[j * nx + i], b = h[j * nx + i + 1], d = h[(j + 1) * nx + i], e = h[(j + 1) * nx + i + 1];
      const code = (a > L ? 8 : 0) | (b > L ? 4 : 0) | (e > L ? 2 : 0) | (d > L ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const T = [(i + (L - a) / (b - a)) * px, j * px], R = [(i + 1) * px, (j + (L - b) / (e - b)) * px];
      const B = [(i + (L - d) / (e - d)) * px, (j + 1) * px], F = [i * px, (j + (L - a) / (d - a)) * px];
      const seg = (p, q) => { c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); if (index && (i + j) % 23 === 0) cand.push([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, Math.atan2(q[1] - p[1], q[0] - p[0])]); };
      switch (code) {
        case 1: case 14: seg(F, B); break; case 2: case 13: seg(B, R); break; case 3: case 12: seg(F, R); break;
        case 4: case 11: seg(T, R); break; case 6: case 9: seg(T, B); break; case 7: case 8: seg(F, T); break;
        case 5: seg(F, T); seg(B, R); break; case 10: seg(T, R); seg(F, B); break;
      }
    }
    c.stroke();
    // label index contours with their elevation, spaced out, kept upright
    if (index) for (const [x, y, ang] of cand) {
      if (x < 30 || y < 30 || x > cv.width - 30 || y > cv.height - 30) continue;
      if (placed.some(([px2, py2]) => Math.hypot(px2 - x, py2 - y) < 170)) continue;
      placed.push([x, y]);
      let a = ang; if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI;
      const txt = String(Math.round(ALT_BASE + L));
      c.save(); c.translate(x, y); c.rotate(a);
      c.font = '600 9px "IBM Plex Sans Condensed", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      const tw = c.measureText(txt).width + 4;
      c.fillStyle = 'rgba(234,224,198,0.92)'; c.fillRect(-tw / 2, -5, tw, 10);
      c.fillStyle = '#7c5026'; c.fillText(txt, 0, 0.5); c.restore();
    }
  }
  return cv;
}
function fitMap(fill = true) {
  const widthScale = (MAP.X1 - MAP.X0) / appState.cssW;
  const heightScale = (MAP.Y1 - MAP.Y0) / Math.max(1, appState.cssH - MARGIN_H);
  mapView.mpp = fill ? Math.min(widthScale, heightScale) : Math.max(widthScale, heightScale);
  const center = (MAP.X0 + MAP.X1) / 2;
  // Leave the origin visible when a portrait window crops the sides.
  mapView.cx = fill ? Math.min(center, appState.cssW * mapView.mpp * 0.35) : center;
  mapView.cy = -MARGIN_H * mapView.mpp / 2;
  mapView.fitted = true;
  mapView.layout = fill ? 'fill' : 'fit';
}
function clampMap() { mapView.cx = clamp(mapView.cx, MAP.X0, MAP.X1); mapView.cy = clamp(mapView.cy, MAP.Y0, MAP.Y1); }
function screenToWorld(e) {
  const r = canvas.getBoundingClientRect();
  return { x: mapView.cx + (e.clientX - r.left - appState.cssW / 2) * mapView.mpp, y: mapView.cy - (e.clientY - r.top - appState.cssH / 2) * mapView.mpp };
}
function zoomMap(f, about) {
  mapView.layout = 'manual';
  const a = about || { x: mapView.cx, y: mapView.cy }, nm = clamp(mapView.mpp * f, 1.2, Math.max(25, (MAP.X1 - MAP.X0) / appState.cssW, (MAP.Y1 - MAP.Y0) / Math.max(1, appState.cssH - MARGIN_H))), r = nm / mapView.mpp;
  mapView.cx = a.x + (mapView.cx - a.x) * r; mapView.cy = a.y + (mapView.cy - a.y) * r; mapView.mpp = nm;
  clampMap(); requestDraw();
}
const MARGIN_H = 46;   // map margin strip along the bottom (readout, legend, declination, scale)
function drawMap(c, W, H) {
  if (!appState.mapRaster) appState.mapRaster = buildMap();
  const k = 1 / mapView.mpp, SX = x => W / 2 + (x - mapView.cx) * k, SY = y => H / 2 - (y - mapView.cy) * k;
  const xL = mapView.cx - W / 2 * mapView.mpp, xR = mapView.cx + W / 2 * mapView.mpp, yB = mapView.cy - H / 2 * mapView.mpp, yT = mapView.cy + H / 2 * mapView.mpp;
  const basic = level() === 'basic', m = appState.mission, done = !!(m && m.phase === 'done' && m.called);
  c.fillStyle = '#cfc4a8'; c.fillRect(0, 0, W, H);
  c.imageSmoothingEnabled = true;
  c.drawImage(appState.mapRaster, SX(MAP.X0), SY(MAP.Y1), (MAP.X1 - MAP.X0) * k, (MAP.Y1 - MAP.Y0) * k);
  const path = pts => { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(SX(x), SY(y)) : c.moveTo(SX(x), SY(y))); };
  c.lineJoin = 'round'; c.lineCap = 'round';
  c.save();
  for(const p of parcels) {
    const orchard=p.kind==='olive'||p.kind==='almond';
    c.fillStyle=orchard?'rgba(102,130,66,0.30)':'rgba(198,155,70,0.22)';
    c.strokeStyle='rgba(114,106,65,0.55)'; c.lineWidth=0.65;
    c.fillRect(SX(p.left),SY(p.top),p.w*k,p.h*k);
    c.strokeRect(SX(p.left),SY(p.top),p.w*k,p.h*k);
    if(orchard) {
      c.fillStyle='rgba(65,103,47,0.75)';
      const step=Math.max(24,Math.ceil(4/k/24)*24);
      for(let x=p.left+12;x<p.right;x+=step) for(let y=p.bottom+12;y<p.top;y+=step)
        c.fillRect(SX(x),SY(y),Math.max(1.2,k*4),Math.max(1.2,k*4));
    }
  }
  c.fillStyle='#574e3c';
  for(const p of rural) if(p.kind==='farm') c.fillRect(SX(p.x)-1,SY(p.y)-1,Math.max(2,p.w*k),Math.max(2,p.w*k));
  c.strokeStyle='rgba(183,152,102,0.42)';
  for(let i=1;i<WADI.length;i++){
    const [x,y]=WADI[i-1],[u,v]=WADI[i];
    const count=Math.ceil((y-v)/40);
    for(let j=0;j<count;j++){
      const at=t=>[x+(u-x)*t,y+(v-y)*t];
      const a=at(j/count);
      c.lineWidth=Math.max(2,wadiWidth(a[1])*k);
      path([a,at((j+1)/count)]);c.stroke();
    }
  }
  c.restore();
  // dry wash and gully (intermittent drainage)
  c.save(); c.setLineDash([7, 4]); c.strokeStyle = 'rgba(38,92,158,0.85)'; c.lineWidth = 1.6; path(WADI); c.stroke();
  c.lineWidth = 1.1; c.setLineDash([5, 4]); path(GULLY); c.stroke(); c.restore();
  // boulder fields: stipple
  c.fillStyle = 'rgba(70,58,44,0.75)';
  for (const B of BOULDERS) { const rr = mulberry32(B.n * 7 + B.r); for (let i = 0; i < 22; i++) { const a = rr() * 2 * Math.PI, d = Math.sqrt(rr()) * B.r; c.beginPath(); c.arc(SX(B.x + d * Math.cos(a)), SY(B.y + d * Math.sin(a)), Math.max(0.9, 1.4 * k), 0, Math.PI * 2); c.fill(); } }
  // power line: line with pole dots
  c.strokeStyle = '#2b2a24'; c.lineWidth = 1; path(POWER.pts); c.stroke();
  c.fillStyle = '#2b2a24'; POLES.forEach((P, i) => { if (i % 2 === 0 || 70 * k > 12) { c.beginPath(); c.arc(SX(P.x), SY(P.y), 1.8, 0, Math.PI * 2); c.fill(); } });
  // roads
  for (const r of ROADS) {
    if (r.cls === 'msr') { c.strokeStyle = '#3b2f25'; c.lineWidth = Math.max(4.5, r.w * k + 2.5); path(r.pts); c.stroke(); c.strokeStyle = '#d2473a'; c.lineWidth = Math.max(2.5, r.w * k); path(r.pts); c.stroke(); }
    else if (r.cls === 'road') { c.strokeStyle = '#4a3a2c'; c.lineWidth = Math.max(3.5, r.w * k + 2); path(r.pts); c.stroke(); c.strokeStyle = '#f2e6c4'; c.lineWidth = Math.max(1.8, r.w * k); path(r.pts); c.stroke(); }
    else { c.save(); c.setLineDash([5, 3]); c.strokeStyle = '#4a3a2c'; c.lineWidth = 1.2; path(r.pts); c.stroke(); c.restore(); }
  }
  for(const p of crossings) {
    const half=Math.max(3/k,p.span/2);
    const ends=[-half,half].map(t=>[p.x+t*p.ux,p.y+t*p.uy]);
    c.strokeStyle=p.bridge?'#392f25':'#7c6850'; c.lineWidth=p.bridge?5:3; path(ends);c.stroke();
    c.strokeStyle='#f8e8c4';c.lineWidth=p.bridge?2.5:1;path(ends);c.stroke();
  }
  // buildings
  c.fillStyle = '#3e3a33';
  for (const b of BUILDINGS) {
    const cr = Math.cos(b.rot), sr = Math.sin(b.rot), hw = Math.max(b.w / 2, 1.2 / k), hd = Math.max(b.d / 2, 1.2 / k);
    c.beginPath();
    [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].forEach(([u, v], i) => { const X = SX(b.x + u * cr - v * sr), Y = SY(b.y + u * sr + v * cr); i ? c.lineTo(X, Y) : c.moveTo(X, Y); });
    c.closePath(); c.fill();
  }
  // grid
  const gridLines = (step, style) => {
    c.strokeStyle = style; c.lineWidth = 1; c.beginPath();
    for (let E = Math.ceil((OP_E + xL) / step) * step; E <= OP_E + xR; E += step) { const X = Math.round(SX(E - OP_E)) + 0.5; c.moveTo(X, 0); c.lineTo(X, H); }
    for (let N = Math.ceil((OP_N + yB) / step) * step; N <= OP_N + yT; N += step) { const Y = Math.round(SY(N - OP_N)) + 0.5; c.moveTo(0, Y); c.lineTo(W, Y); }
    c.stroke();
  };
  if (100 * k >= 10) gridLines(100, 'rgba(34,66,112,0.17)');
  gridLines(1000, 'rgba(34,66,112,0.75)');
  c.font = '600 11px "IBM Plex Mono", monospace'; c.fillStyle = 'rgba(28,54,96,0.95)';
  c.textAlign = 'left'; c.textBaseline = 'top';
  for (let E = Math.ceil((OP_E + xL) / 1000) * 1000; E <= OP_E + xR; E += 1000) c.fillText(String(Math.floor(E / 1000) % 100).padStart(2, '0'), SX(E - OP_E) + 3, 4);
  c.textBaseline = 'bottom';
  for (let N = Math.ceil((OP_N + yB) / 1000) * 1000; N <= OP_N + yT; N += 1000) c.fillText(String(Math.floor(N / 1000) % 100).padStart(2, '0'), 4, SY(N - OP_N) - 2);
  c.textAlign = 'right';
  for (let N = Math.ceil((OP_N + yB) / 1000) * 1000; N <= OP_N + yT; N += 1000) c.fillText(String(Math.floor(N / 1000) % 100).padStart(2, '0'), W - 4, SY(N - OP_N) - 2);
  c.textAlign = 'left'; c.textBaseline = 'bottom';
  for (let E = Math.ceil((OP_E + xL) / 1000) * 1000; E <= OP_E + xR; E += 1000) c.fillText(String(Math.floor(E / 1000) % 100).padStart(2, '0'), SX(E - OP_E) + 3, H - MARGIN_H - 2);
  // labels and landmark symbols
  const label = (txt, x, y, font, color, align = 'center') => {
    c.font = font; c.textAlign = align; c.textBaseline = 'middle'; c.lineWidth = 3; c.strokeStyle = 'rgba(240,234,214,0.9)';
    c.strokeText(txt, x, y); c.fillStyle = color; c.fillText(txt, x, y);
  };
  for (const T of TOWNS) label(T.name, SX(T.x), SY(T.y + T.r + (T.ruin ? 35 : 60)), T.ruin ? 'italic 600 10px "IBM Plex Sans Condensed", sans-serif' : '700 12px "IBM Plex Sans Condensed", sans-serif', '#2b2a24');
  label('RTE GOLD', SX(953) + 9, SY(-2600), '700 10px "IBM Plex Sans Condensed", sans-serif', '#8a2a20', 'left');
  label('RTE TIN', SX(3150), SY(-450) - 11, '700 10px "IBM Plex Sans Condensed", sans-serif', '#5a4128');
  label('DRY WASH', SX(1980), SY(1250), 'italic 600 10px "IBM Plex Sans Condensed", sans-serif', '#2a5f9e', 'left');
  label('GULLY', SX(3700), SY(900), 'italic 600 10px "IBM Plex Sans Condensed", sans-serif', '#2a5f9e', 'left');
  label('PWR LINE', SX(3800), SY(80), '600 9.5px "IBM Plex Sans Condensed", sans-serif', '#2b2a24', 'left');
  label(`▲ ${altAt(KNOLL.x, KNOLL.y)}`, SX(KNOLL.x), SY(KNOLL.y), '700 10px "IBM Plex Sans Condensed", sans-serif', '#5a3a1e');
  label('BOULDERS', SX(BOULDERS[0].x), SY(BOULDERS[0].y - BOULDERS[0].r - 40), 'italic 500 9px "IBM Plex Sans Condensed", sans-serif', '#5a4128');
  const mX = SX(HILL.x), mY = SY(HILL.y), tw = LANDMARKS[1], tX = SX(tw.x), tY = SY(tw.y), bX = SX(BUTTE.x), bY = SY(BUTTE.y);
  c.strokeStyle = '#2b2a24'; c.lineWidth = 1.4;
  c.beginPath(); c.moveTo(mX, mY - 8); c.lineTo(mX - 4, mY + 3); c.moveTo(mX, mY - 8); c.lineTo(mX + 4, mY + 3); c.moveTo(mX - 3, mY); c.lineTo(mX + 3, mY); c.stroke();
  label(`MAST · ${altAt(HILL.x, HILL.y)}`, mX + 8, mY - 2, '600 10px "IBM Plex Sans Condensed", sans-serif', '#2b2a24', 'left');
  c.beginPath(); c.arc(tX, tY, 4, 0, Math.PI * 2); c.fillStyle = '#f2e6c4'; c.fill(); c.stroke(); c.fillStyle = '#2b2a24'; c.beginPath(); c.arc(tX, tY, 1.3, 0, Math.PI * 2); c.fill();
  label('W TWR', tX + 7, tY - 8, '600 10px "IBM Plex Sans Condensed", sans-serif', '#2b2a24', 'left');
  label(`▲ ${altAt(BUTTE.x, BUTTE.y)}`, bX, bY, '700 10px "IBM Plex Sans Condensed", sans-serif', '#5a3a1e');
  // friendly positions
  for (const A of Object.values(AGENCIES)) {
    const gX = SX(A.gun.x), gY = SY(A.gun.y);
    const symbol = unitSymbols[A.key];
    const scale = 32 / 292;
    if (symbol?.image.naturalWidth) {
      const { image, x, y } = symbol;
      c.save();
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = 'high';
      c.drawImage(image, gX - x * scale, gY - y * scale, image.naturalWidth * scale, image.naturalHeight * scale);
      c.restore();
    } else {
      c.fillStyle = '#1d3f73';
      c.beginPath(); c.arc(gX, gY, 4, 0, Math.PI * 2); c.fill();
    }
  }
  const opSym = (x, y, col, txt) => {
    c.strokeStyle = col; c.lineWidth = 2; c.fillStyle = 'rgba(255,255,255,0.25)';
    c.beginPath(); c.moveTo(x, y - 10); c.lineTo(x + 9, y + 6); c.lineTo(x - 9, y + 6); c.closePath(); c.fill(); c.stroke();
    if (txt === 'MY MARK') {
      c.beginPath(); c.moveTo(x-9,y+6); c.lineTo(x+4.5,y-2); c.stroke();
    } else {
    c.fillStyle = col; c.beginPath(); c.arc(x, y + 1, 2, 0, Math.PI * 2); c.fill();
    }
    label(txt, x, y + 17, '600 11px "IBM Plex Sans Condensed", sans-serif', col, 'center');
  };
  if (!appState.target?.terrainOnly && (appState.mode === 'drill' || appState.mode === 'loc' || done) && (!appState.opPlot || Math.hypot(appState.opPlot.x, appState.opPlot.y) > 20)) opSym(SX(0), SY(0), '#1d3f73', done ? `${OBS_CS} OP (true)` : `${OBS_CS} OP`);
  if (done && appState.posrep) opSym(SX(appState.posrep.x), SY(appState.posrep.y), '#5a5850', 'REPORTED');
  // ground truth after the mission
  if (done) {
    let n = 0;
    for (const r of m.rounds) {
      const X = SX(r.x), Y = SY(r.y);
      if (r.kind === 'adj') { n++; c.fillStyle = 'rgba(244,238,222,0.95)'; c.strokeStyle = '#2b2a24'; c.lineWidth = 1.2; c.beginPath(); c.arc(X, Y, 7, 0, Math.PI * 2); c.fill(); c.stroke();
        c.fillStyle = '#2b2a24'; c.font = '600 9px "IBM Plex Mono", monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(n), X, Y + 0.5); }
      else { c.fillStyle = '#b8352a'; c.beginPath(); c.arc(X, Y, 2.5, 0, Math.PI * 2); c.fill(); }
    }
    const cX = SX(m.called.x), cY = SY(m.called.y);
    c.strokeStyle = '#5a5850'; c.lineWidth = 2; c.beginPath(); c.moveTo(cX - 6, cY - 6); c.lineTo(cX + 6, cY + 6); c.moveTo(cX - 6, cY + 6); c.lineTo(cX + 6, cY - 6); c.stroke();
    const qX = SX(appState.target.x), qY = SY(appState.target.y);
    c.fillStyle = '#b8352a'; c.beginPath(); c.moveTo(qX, qY - 8); c.lineTo(qX + 8, qY); c.lineTo(qX, qY + 8); c.lineTo(qX - 8, qY); c.closePath(); c.fill();
    label('TARGET (true)', qX + 11, qY, '600 11px "IBM Plex Sans Condensed", sans-serif', '#b8352a', 'left');
  }
  // student work: back azimuths, plots, coordinate scale
  for (const b of appState.backAz) {
    const L = LANDMARKS.find(l => l.id === b.id), q = polarToXY((b.az + 3200) % 6400, 9000);
    c.save(); c.setLineDash([8, 5]); c.strokeStyle = 'rgba(120,40,150,0.85)'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(SX(L.x), SY(L.y)); c.lineTo(SX(L.x + q.x), SY(L.y + q.y)); c.stroke(); c.restore();
    label(`${fmtAz((b.az + 3200) % 6400)} back az`, SX(L.x + q.x * 0.12), SY(L.y + q.y * 0.12) - 9, '600 10px "IBM Plex Mono", monospace', '#78288f');
  }
  const roamer = p => {
    if (100 * k < 40) return;
    const e0 = Math.floor((OP_E + p.x) / 100) * 100 - OP_E, n0 = Math.floor((OP_N + p.y) / 100) * 100 - OP_N;
    c.strokeStyle = 'rgba(20,20,20,0.85)'; c.lineWidth = 1; c.strokeRect(SX(e0) + 0.5, SY(n0 + 100) + 0.5, 100 * k, 100 * k);
    c.beginPath();
    for (let i = 1; i < 10; i++) { const L = i === 5 ? 9 : 5, x = SX(e0 + i * 10), y = SY(n0 + i * 10); c.moveTo(x, SY(n0)); c.lineTo(x, SY(n0) - L); c.moveTo(SX(e0), y); c.lineTo(SX(e0) + L, y); }
    c.stroke();
  };
  if (appState.opPlot) { roamer(appState.opPlot); opSym(SX(appState.opPlot.x), SY(appState.opPlot.y), appState.target?.terrainOnly ? '#0051b5' : '#6a2a86', appState.target?.terrainOnly ? 'MY MARK' : Math.hypot(appState.opPlot.x, appState.opPlot.y) <= 20 ? `MY OP · ${OBS_CS}` : 'MY OP'); }
  if (appState.tgtPlot) {
    roamer(appState.tgtPlot);
    const X = SX(appState.tgtPlot.x), Y = SY(appState.tgtPlot.y);
    if (appState.opPlot) { c.save(); c.setLineDash([5, 4]); c.strokeStyle = 'rgba(90,61,30,0.8)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(SX(appState.opPlot.x), SY(appState.opPlot.y)); c.lineTo(X, Y); c.stroke(); c.restore(); }
    // Point target (ADP 1-02 / MIL-STD-2525): an upright cross, target number at the upper right
    const arm = 10;
    c.strokeStyle = '#a3261c'; c.lineWidth = 2; c.lineCap = 'butt';
    c.beginPath(); c.moveTo(X - arm, Y); c.lineTo(X + arm, Y); c.moveTo(X, Y - arm); c.lineTo(X, Y + arm); c.stroke();
    const tn = appState.mission && appState.mission.tgtNo ? appState.mission.tgtNo : 'TGT';
    label(tn, X + 6, Y - arm - 2, '700 11px "IBM Plex Mono", monospace', '#a3261c', 'left');
  }
  if (appState.ends.some(Boolean)) {
    const pts = appState.ends.map(p => p && [SX(p.x), SY(p.y)]), Q = rectInfo();
    if (Q) { c.save(); c.setLineDash([6, 3]); c.strokeStyle = '#a3261c'; c.lineWidth = 2; c.beginPath(); pts.forEach((q, i) => i ? c.lineTo(...q) : c.moveTo(...q)); c.closePath(); c.stroke(); c.restore();
      const mx = SX(Q.mid.x), my = SY(Q.mid.y); c.strokeStyle = '#a3261c'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(mx - 5, my); c.lineTo(mx + 5, my); c.moveTo(mx, my - 5); c.lineTo(mx, my + 5); c.stroke();
      label(`${fmtN(Math.round(Q.len))} × ${fmtN(Math.round(Q.wid))} m · att ${pad4(Math.round(Q.att / 10) * 10)} grid`, mx + 8, my + 14, '700 11px "IBM Plex Mono", monospace', '#a3261c', 'left'); }
    else if (pts[0] && pts[1]) { c.save(); c.setLineDash([6, 3]); c.strokeStyle = '#a3261c'; c.lineWidth = 2; c.beginPath(); c.moveTo(...pts[0]); c.lineTo(...pts[1]); c.stroke(); c.restore();
      const E = endsInfo(), mx = SX(E.mid.x), my = SY(E.mid.y); c.strokeStyle = '#a3261c'; c.lineWidth = 1.5; c.beginPath(); c.arc(mx, my, 4, 0, Math.PI * 2); c.stroke();
      label(`${fmtN(Math.round(E.len))} m · att ${pad4(Math.round(E.att / 10) * 10)} grid`, mx + 8, my + 14, '700 11px "IBM Plex Mono", monospace', '#a3261c', 'left'); }
    appState.ends.forEach((p, i) => { const n = appState.ends[(i + 1) % 4]; if (!p || !n || !Q) return; const q = xyToPolar(n.x - p.x, n.y - p.y); label(pad4(Math.round(q.az)), SX((p.x + n.x) / 2) + 4, SY((p.y + n.y) / 2) + 12, '600 10px "IBM Plex Mono", monospace', '#a3261c', 'left'); });
    pts.forEach((q, i) => { if (!q) return; c.fillStyle = '#a3261c'; c.beginPath(); c.arc(q[0], q[1], 3.5, 0, Math.PI * 2); c.fill(); label(PT[i], q[0] + 6, q[1] - 6, '700 12px "IBM Plex Mono", monospace', '#a3261c', 'left'); });
  }
  const comparison = appState.course?.n === 2 && appState.target?.locChecked && appState.target.gridReview;
  if (comparison) {
    const {actual, entered} = comparison;
    c.save();
    for (const [point, text, color, radius, offset] of [
      [entered, 'YOUR GRID', '#004da3', 6, entered.y > actual.y ? -38 : 38],
      [actual, 'ACTUAL', '#971b14', 11, entered.y > actual.y ? 38 : -38]
    ]) {
      const x = SX(point.x), y = SY(point.y);
      c.beginPath(); c.arc(x,y,radius,0,Math.PI*2);
      c.strokeStyle = '#fff'; c.lineWidth = 5; c.stroke();
      c.strokeStyle = color; c.lineWidth = 2.5; c.stroke();
      label(text,x,y+offset,'bold 11px monospace',color,'center');
    }
    c.restore();
  }
  const from = appState.opPlot || (appState.mode === 'drill' ? { x: 0, y: 0 } : null);
  if (appState.mapHover && from) { c.strokeStyle = 'rgba(30,30,30,0.5)'; c.lineWidth = 1; c.beginPath(); c.moveTo(SX(from.x), SY(from.y)); c.lineTo(SX(appState.mapHover.x), SY(appState.mapHover.y)); c.stroke(); }
  // plotted points panel, top right (stays up; no need to hover)
  const po = plotOrigin(), rows = [];
  if (appState.opPlot) rows.push([appState.target?.terrainOnly ? 'MY MARK' : 'MY OP', `${GZD} ${SQ} ${xyToGrid(appState.opPlot.x, appState.opPlot.y)}`]);
  if (appState.tgtPlot) {
    rows.push(['TGT', `${GZD} ${SQ} ${xyToGrid(appState.tgtPlot.x, appState.tgtPlot.y)}`]);
    if (po) { const q = xyToPolar(appState.tgtPlot.x - po.x, appState.tgtPlot.y - po.y); rows.push(['FROM OP', `${fmtAz(q.az)} grid · ${fmtN(Math.round(q.R))} m`]); }
    rows.push(['ALT', `${altAt(appState.tgtPlot.x, appState.tgtPlot.y)} m`]);
  }
  if (rows.length) {
    const narrow = W < 640, bw2 = 200, ph = 22 + rows.length * 16, bx2 = narrow ? 8 : W - bw2 - 22, py = narrow ? H - MARGIN_H - ph - 8 : 20;
    c.fillStyle = 'rgba(246,240,224,0.95)'; c.fillRect(bx2, py, bw2, ph);
    c.strokeStyle = '#2b2a24'; c.lineWidth = 1; c.strokeRect(bx2 + 0.5, py + 0.5, bw2, ph);
    c.fillStyle = '#2b2a24'; c.font = '700 11px "IBM Plex Sans Condensed", sans-serif'; c.textAlign = 'left'; c.textBaseline = 'top';
    c.fillText('PLOTTED', bx2 + 8, py + 5);
    rows.forEach(([k2, v], i2) => {
      c.fillStyle = k2 === 'TGT' ? '#a3261c' : '#5a5850'; c.font = '600 9.5px "IBM Plex Mono", monospace'; c.fillText(k2, bx2 + 8, py + 22 + i2 * 16);
      c.fillStyle = '#2b2a24'; c.font = '600 11px "IBM Plex Mono", monospace'; c.fillText(v, bx2 + 62, py + 21 + i2 * 16);
    });
  }
  // margin strip
  const my0 = H - MARGIN_H;
  c.fillStyle = '#efe7d2'; c.fillRect(0, my0, W, MARGIN_H);
  c.strokeStyle = '#2b2a24'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, my0 + 0.5); c.lineTo(W, my0 + 0.5); c.stroke();
  c.textBaseline = 'middle'; c.textAlign = 'left';
  // left: cursor readout
  const lines = [];
  if (appState.mapHover) {
    if (from) { const q = xyToPolar(appState.mapHover.x - from.x, appState.mapHover.y - from.y); const origin = appState.target?.terrainOnly ? 'MY MARK' : appState.opPlot ? 'FROM MY OP' : 'FROM OP';
      lines.push(`${origin}  ${fmtAz(q.az)} GRID · BACK ${fmtAz((q.az+3200)%6400)} GRID · ${fmtN(Math.round(q.R))} m`); }
    if (basic) lines.push(`CURSOR  ${GZD} ${SQ} ${xyToGrid(appState.mapHover.x, appState.mapHover.y)} · ${altAt(appState.mapHover.x, appState.mapHover.y)} m`);
  }
  if (!lines.length) lines.push(appState.target?.terrainOnly ? (from ? 'Point to a landmark for grid and back azimuths' : 'Click to place your mark') : appState.mapTool === 'op' ? 'Click to move my OP' : appState.mapTool === 'ends' ? `Click to mark ${PT[appState.endNext]}` : 'Click to place the target');
  c.fillStyle = '#2b2a24'; c.font = '500 11px "IBM Plex Mono", monospace';
  if (W < 640) {                                                   // phone: readout on top, map data underneath
    c.font = '500 10.5px "IBM Plex Mono", monospace'; c.fillText(lines[0], 8, my0 + 13, W-16);
    c.font = '600 10.5px "IBM Plex Mono", monospace'; c.fillText(`${GZD} ${SQ} · GM −${GM} MILS · CI 5 m`, 8, my0 + 32);
    return;
  }
  lines.forEach((l, i2) => c.fillText(l, 10, my0 + (lines.length === 1 ? MARGIN_H / 2 : 14 + i2 * 17)));
  const leftW = Math.max(...lines.map(l => c.measureText(l).width)) + 24;
  // right: declination diagram, grid zone, scale bar
  let rx = W - 34;
  const sbm = 1000 * k <= 160 ? 1000 : 500 * k <= 160 ? 500 : 100, sbw = sbm * k;
  if (W - leftW > sbw + 220) {
    const bx = rx - sbw, by = my0 + 20;
    c.fillStyle = '#2b2a24'; c.fillRect(bx, by, sbw / 2, 4); c.strokeStyle = '#2b2a24'; c.strokeRect(bx + 0.5, by + 0.5, sbw, 4);
    c.font = '500 9.5px "IBM Plex Mono", monospace'; c.textAlign = 'center'; c.textBaseline = 'bottom';
    c.fillText('0', bx, by - 2); c.fillText(`${sbm} m`, bx + sbw, by - 2);
    c.textBaseline = 'top'; c.fillText('CI 5 m · 1 km grid', bx + sbw / 2, by + 7);
    rx = bx - 26;
  }
  const dX = rx - 6, dY = my0 + MARGIN_H - 7, aM = milToRad(GM), Lm = 30;
  c.strokeStyle = '#2b2a24'; c.fillStyle = '#2b2a24'; c.lineWidth = 1.3;
  c.beginPath(); c.moveTo(dX, dY); c.lineTo(dX, dY - Lm); c.stroke();
  c.beginPath(); c.moveTo(dX, dY - Lm - 3); c.lineTo(dX - 3, dY - Lm + 3); c.lineTo(dX + 3, dY - Lm + 3); c.closePath(); c.fill();
  const mx2 = dX + Math.sin(aM) * Lm, my2 = dY - Math.cos(aM) * Lm;
  c.beginPath(); c.moveTo(dX, dY); c.lineTo(mx2, my2); c.stroke();
  c.font = '700 8.5px "IBM Plex Sans Condensed", sans-serif'; c.textAlign = 'right'; c.textBaseline = 'middle';
  c.fillText('GN', dX - 4, dY - Lm + 2); c.textAlign = 'left'; c.fillText('MN', mx2 + 3, my2 + 3);
  c.textAlign = 'right'; c.textBaseline = 'middle';
  c.font = '700 11.5px "IBM Plex Sans Condensed", sans-serif'; c.fillText(`GZD ${GZD} · 100 km SQ ${SQ}`, dX - 22, my0 + 14);
  c.font = '600 11px "IBM Plex Mono", monospace'; c.fillText(`GM ANGLE −${GM} MILS (−12°)`, dX - 22, my0 + 31);
  const midR = dX - 22 - Math.max(c.measureText(`GM ANGLE −${GM} MILS (−12°)`).width, 150) - 24;
  // middle: legend, if there is room
  if (midR - leftW > 330) {   // legend: core items, then trail and power line where they fit
    let lx = leftW + 4; const ly = my0 + MARGIN_H / 2;
    const item = (draw, txt) => { draw(lx, ly); c.fillStyle = '#2b2a24'; c.font = '500 10.5px "IBM Plex Sans Condensed", sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(txt, lx + 22, ly); lx += 22 + c.measureText(txt).width + 14; };
    item((x, y) => { c.strokeStyle = '#3b2f25'; c.lineWidth = 5; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 16, y); c.stroke(); c.strokeStyle = '#d2473a'; c.lineWidth = 3; c.stroke(); }, 'MSR');
    item((x, y) => { c.strokeStyle = '#4a3a2c'; c.lineWidth = 4; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 16, y); c.stroke(); c.strokeStyle = '#f2e6c4'; c.lineWidth = 2; c.stroke(); }, 'Road');
    item((x, y) => { c.save(); c.setLineDash([4, 3]); c.strokeStyle = '#265c9e'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 16, y); c.stroke(); c.restore(); }, 'Dry wash');
    item((x, y) => { c.strokeStyle = '#a3261c'; c.lineWidth = 2; c.beginPath(); c.moveTo(x + 2, y); c.lineTo(x + 14, y); c.moveTo(x + 8, y - 6); c.lineTo(x + 8, y + 6); c.stroke(); }, 'Point target');
    const fits = txt => { c.font = '500 10.5px "IBM Plex Sans Condensed", sans-serif'; return lx + 22 + c.measureText(txt).width < midR; };
    if (fits('Trail')) item((x, y) => { c.save(); c.setLineDash([5, 3]); c.strokeStyle = '#4a3a2c'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 16, y); c.stroke(); c.restore(); }, 'Trail');
    if (fits('Orchard')) item((x,y)=>{
      c.fillStyle='rgba(102,130,66,0.30)'; c.fillRect(x,y-5,16,10);
      c.fillStyle='#426337';
      for(const a of [2,7,12]) for(const b of [-3,1]) c.fillRect(x+a,y+b,2,2);
    },'Orchard');
    if (fits('Power line')) item((x, y) => { c.strokeStyle = '#2b2a24'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 16, y); c.stroke(); c.fillStyle = '#2b2a24'; for (const d of [2, 8, 14]) { c.beginPath(); c.arc(x + d, y, 1.6, 0, Math.PI * 2); c.fill(); } }, 'Power line');
  }

}

export { buildMap, clampMap, drawMap, fitMap, screenToWorld, zoomMap };
