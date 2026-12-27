import { bedShade, gravelReady, slopeGrain } from './wadi.js';
import { MAG, PAN_LIMIT, SECTOR, clamp, elOf, milToRad } from '../../js/core.js';
import { camera } from '../../js/terrain-views.js';
import { blendParcel } from '../../js/countryside.js';
import { WADI, polyDist, BANDS, HAZE, albedo, ground, groundXY, hazeT, vegAt } from '../../js/terrain.js';
import { PX_PER_MIL_BINO, view } from '../../js/state.js';
import { LOW, blendPacked, crests, edgeHaze, fillBackdrop } from './atmosphere.js';
import { floats, lru, prepare } from './cache.js';
import { MASK, SIZE, gritTable, hash, sample, softTable } from './textures.js';

/* ================= Terrain surface and backdrop ================= */
// The view projection is linear in azimuth and elevation, so panning only slides the picture. The scenery is
// therefore painted once into square tiles fixed in angle space and the tiles are reused while the view moves.
// Sample the shared terrain surface at the same ranges as BANDS.
const RNG = BANDS.slice().sort((a, b) => a - b), N = RNG.length;            // near to far
const INV = RNG.map(r => 1 / r), LOGR = RNG.map(r => Math.log2(r)), CLEAR = RNG.map(r => (1 - hazeT(r)) * (1 - edgeHaze(r)));
// A shared limestone and sandy loam palette across slopes, fields and banks.
const SAND_LIT = [215,191,154], SAND_SHADE = [181,153,119], GRAVEL = [170,146,117];
const VEG = [149,141,103], ROCK = [175,153,128];
const DITHER = Float32Array.from({ length: 1024 }, (_, i) => hash(i, 3, 5));
const NEAR = Math.log2(160);                                                // closest range used to size the grain
const TW = 256, TH = 128, COLS_MAX = 3200;

/* ---------- Terrain columns: height, horizon and base color down one azimuth ---------- */
const columns = lru(COLS_MAX);
// About 7 CSS px between columns, but never closer than 1 mil: the smallest landform is tens of meters wide, so
// closer columns would add work without moving a crest line by even a hundredth of a mil.
const stepFor = s => Math.max(1, Math.floor(7 / s));
function heights(step, i) {
  const site = camera(), key = site.id * 1e9 + step * 1e6 + i; let c = columns.get(key);
  if (c) return c;
  c = { g: floats(N), el: floats(N), hz: floats(N), far: crests(i * step), rgb: null, rock: null };
  const bearing = milToRad(i*step), dx = Math.sin(bearing), dy = Math.cos(bearing);
  let top = -Infinity;
  for (let b = 0; b < N; b++) {
    const r = RNG[b];
    const g = site.id ? groundXY(site.x+r*dx, site.y+r*dy)+site.dz : ground(i*step,r);
    const e = elOf(g,r);
    if (e > top) top = e;
    c.g[b] = g; c.el[b] = e; c.hz[b] = top;                                 // hz: highest ground from the OP out to this range
  }
  return columns.set(key, c);
}
// Refine only bands crossing the channel. Adjacent columns share the same
// subdivision count and cache their samples across tiles and view changes.
function channelLine(c, b, steps, site, angle) {
  const cache = c.channel ??= [];
  if (cache[b]) return cache[b];
  const line = new Float32Array(steps+1), rad=milToRad(angle);
  line[0]=c.el[b]; line[steps]=c.el[b+1];
  for(let j=1;j<steps;j++){
    const r=RNG[b]+(RNG[b+1]-RNG[b])*j/steps;
    line[j]=elOf(groundXY(site.x+r*Math.sin(rad),site.y+r*Math.cos(rad))+site.dz,r);
  }
  return cache[b]=line;
}

const work = new Float64Array(3);                                            // one running color, reused to avoid garbage
function blendTo(q, t) { work[0] += (q[0] - work[0]) * t; work[1] += (q[1] - work[1]) * t; work[2] += (q[2] - work[2]) * t; }
blendTo.start = q => { work[0] = q[0]; work[1] = q[1]; work[2] = q[2]; return work; };
function shaded(step, i) {
  const c = heights(step, i); if (c.rgb) return c;
  const site = camera();
  const L = heights(step, i - 1).g, Rt = heights(step, i + 1).g, az = i * step, t = milToRad(az), sn = Math.sin(t), cs = Math.cos(t);
  c.channelBands = new Uint8Array(N);
  const out = floats(N * 3), rock = floats(N);
  for (let b = 0; b < N; b++) {
    const R = RNG[b], n = Math.min(b + 1, N - 1), p = n - 1, x = site.x + R * sn, y = site.y + R * cs;
    const reach=90+(RNG[n]-R)+R*milToRad(step);
    if(x>1650-reach && x<2250+reach && polyDist(x,y,WADI)<reach)
      c.channelBands[b]=Math.ceil((RNG[n]-R)/8);
    const away = (c.g[n] - c.g[p]) / (RNG[n] - RNG[p]), across = (Rt[b] - L[b]) / (2 * milToRad(step) * R);
    // sun high behind the observer's left shoulder: slopes that face the OP or face left are brighter
    const lit = clamp(0.6 + away * 4 + across * 2, 0.15, 1);
    const col = blendTo.start(SAND_SHADE); blendTo(SAND_LIT, 0.38 + 0.55 * lit);
    blendTo(GRAVEL, clamp((albedo(az, R, site.x, site.y) - 0.35) * 0.65, 0, 1));
    rock[b] = clamp((Math.hypot(away, across * 0.8) - 0.16) * 5, 0, 1);      // steep faces show bare rock
    if (rock[b]) blendTo(ROCK.map(k => k * (0.62 + 0.42 * lit)), rock[b] * 0.75);
    blendParcel(x,y,blendTo);
    const v = vegAt(x, y); if (v) blendTo(VEG, v * 0.34);
    blendTo(HAZE, hazeT(R)); blendTo(LOW, edgeHaze(R));
    out[b * 3] = col[0]; out[b * 3 + 1] = col[1]; out[b * 3 + 2] = col[2];
  }
  c.rgb = out; c.rock = rock; return c;
}

/* ---------- What nearer ground hides ---------- */
function bandBefore(R) {                                                     // last sampled range nearer than R, or -1
  if (R <= RNG[0]) return -1;
  let b = Math.min(N - 1, Math.floor(Math.log(R / RNG[0]) / Math.log(RNG[1] / RNG[0])));
  while (b >= 0 && RNG[b] >= R) b--;
  while (b + 1 < N && RNG[b + 1] < R) b++;
  return b;
}
// How much of an object nearer ground leaves in view: 1 all of it, 2 part of it, 0 nothing. el0 and el1 bound the
// object's elevation, az0 and az1 its sides.
function inView(s, az0, az1, R, el0, el1) {
  const b = bandBefore(R); if (b < 0) return 1;
  const step = stepFor(s), i1 = Math.ceil(az1 / step); let hi = -Infinity, lo = Infinity;
  for (let i = Math.floor(az0 / step); i <= i1; i++) { const h = heights(step, i).hz[b]; if (h > hi) hi = h; if (h < lo) lo = h; }
  return hi <= el0 ? 1 : lo >= el1 ? 0 : 2;
}
// Runs draw() with everything below the crest of nearer ground clipped away.
function clipToGround(c, s, az0, az1, R, X, Y, draw) {
  const b = bandBefore(R), step = stepFor(s), i0 = Math.floor(az0 / step), i1 = Math.ceil(az1 / step);
  c.save(); c.beginPath(); c.moveTo(X(i0 * step), -1e4);
  for (let i = i0; i <= i1; i++) c.lineTo(X(i * step), Y(heights(step, i).hz[b]));
  c.lineTo(X(i1 * step), -1e4); c.closePath(); c.clip(); draw(); c.restore();
}
function behindGround(c, s, az0, az1, R, el0, el1, X, Y, draw) {
  const v = inView(s, az0, az1, R, el0, el1);
  if (v === 1) draw(); else if (v === 2) clipToGround(c, s, az0, az1, R, X, Y, draw);
}

/* ---------- Tiles ---------- */
const anchors = lru(6), spare = [], tiles = lru(48, t => spare.push(t));
let img = null, px32 = null, buf = null, line = null, slow = null;
// Paints one tile. sx and sy are device pixels per mil; (u0, vTop) is the tile's corner in angle space, in device pixels.
function paintTile(s, sx, sy, u0, vTop) {
  if (!img) { img = new ImageData(TW, TH); px32 = new Uint32Array(img.data.buffer); buf = new Uint32Array(TH + 2); line = new Float32Array(N); slow = new Float32Array((TH + 2) * 2); }
  const site = camera();
  const vk = milToRad(1) / sy, soft = softTable(), grit = gritTable(), step = stepFor(s), v0 = vTop - 1, rows = TH + 2;
  const edges = [];
  slow.fill(0);
  for (let x = 0; x < TW; x++) {
    const ux = u0 + x, az = (ux + 0.5) / sx, f = az / step, i = Math.floor(f), t = f - i;
    const A = shaded(step, i), B = shaded(step, i + 1), ea = A.el, eb = B.el, ca = A.rgb, cb = B.rgb;
    const rad = milToRad(az), sn = Math.sin(rad), cs = Math.cos(rad);
    for (let b = 0; b < N; b++) line[b] = -(ea[b] + (eb[b] - ea[b]) * t) * sy - v0;       // y of each range in the buffer
    buf.fill(0); edges.length = 0;
    let top = rows, open = true;                                            // everything at or below top is painted
    for (let b = -1; b < N - 1; b++) {
      let y0, y1, q0, q1, l0, l1;                                           // strip from range b (near) out to range b + 1
      if (b < 0) {                                                          // the ground at the observer's feet
        y1 = line[0]; if (y1 >= rows) continue;
        y0 = rows; q1 = INV[0]; q0 = Math.min(1 / 25, q1 + (y0 - y1) / sy * 0.00006); l1 = LOGR[0]; l0 = -Math.log2(q0);
      } else { y0 = line[b]; y1 = line[b + 1]; q0 = INV[b]; q1 = INV[b + 1]; l0 = LOGR[b]; l1 = LOGR[b + 1]; }
      const steps=b>=0 ? A.channelBands[b] || B.channelBands[b] : 0;
      if(steps && Math.min(y0,y1)-sy*8000/RNG[b]>=top) continue;
      const left=steps ? channelLine(A,b,steps,site,i*step) : null;
      const right=steps ? channelLine(B,b,steps,site,(i+1)*step) : null;
      for(let j=1;j<=(steps||1);j++){
        if(steps){
          if(j>1){ y0=y1; q0=q1; l0=l1; }
          const distance=RNG[b]+(RNG[b+1]-RNG[b])*j/steps;
          y1=-(left[j]+(right[j]-left[j])*t)*sy-v0;
          q1=1/distance; l1=Math.log2(distance);
        }
        if (y1 >= top) { open = false; continue; }                            // behind nearer ground
        if (!open && top > 0 && top < rows) edges.push(top);                  // a crest with farther ground beyond it
        open = true;
        const from = Math.min(top, y0, rows); top = y1;
        let r = Math.ceil(from - 0.5) - 1; const end = Math.max(0, Math.ceil(y1 - 0.5));
        if (r < end) continue;
        const n0 = Math.max(b, 0) * 3, n1 = (b + 1) * 3, inv = 1 / (y0 - y1), clear0 = CLEAR[Math.max(b, 0)], clear1 = CLEAR[b + 1];
        const r0 = ca[n0] + (cb[n0] - ca[n0]) * t, r1 = ca[n1] + (cb[n1] - ca[n1]) * t, g0 = ca[n0 + 1] + (cb[n0 + 1] - ca[n0 + 1]) * t, g1 = ca[n1 + 1] + (cb[n1 + 1] - ca[n1 + 1]) * t, b0 = ca[n0 + 2] + (cb[n0 + 2] - ca[n0 + 2]) * t, b1 = ca[n1 + 2] + (cb[n1 + 2] - ca[n1 + 2]) * t;
        const k0 = A.rock[Math.max(b, 0)] * (1 - t) + B.rock[Math.max(b, 0)] * t, k1 = A.rock[b + 1] * (1 - t) + B.rock[b + 1] * t, stony = k0 + k1 > 0.04;
        for (; r >= end; r--) {
          const fraction=(y0-r-0.5)*inv, k=steps ? (j-1+fraction)/steps : fraction;
          const R=1/(q0+(q1-q0)*fraction), lg=l0+(l1-l0)*fraction;
          // True-size grain, laid out across the line of sight. Each doubling of range has its own layer, and the
          // layers cross-fade over the last third of the doubling, so grain shrinks with distance as real gravel does.
          // Broad detail varies slowly across the picture, so it is worked out on every other column.
          const Rg = R > 160 ? R : 160, l = lg > NEAR ? lg : NEAR, wide = Rg * 0.000982 / sx, o = Math.floor(l), Q = 1 << o, v = (v0 + r) * vk * Q;
          const w = l - o > 2 / 3 ? (l - o) * 3 - 2 : 0;
          if (x === 0 || !(ux & 1)) {
            const patch = sample(soft, (site.x+R*sn)*0.45, (site.y+R*cs)*0.45), amp = 0.036 / (1 + wide * wide * 6);
            let g = 0;
            if (amp > 0.0016) { g = sample(grit, rad * Q * 3.1, v * 9.1); if (w > 0) g += (sample(grit, rad * Q * 6.2 + 37, v * 18.2 + 11) - g) * w; }
            const rough = 1 + 0.4 * (patch > 1.5 ? 1.5 : patch < -1.5 ? -1.5 : patch);
            // Studio's two-harmonic wind ripple, attenuated before it aliases.
            let ripple = 0;
            if (wide < 0.07 && patch > 0) {
              const phase = R * (sn * 0.42 + cs * 0.91) * 46 + patch * 9;
              ripple = (Math.cos(phase) + 0.3 * Math.cos(2 * phase + 0.7))
                * 0.04 * Math.min(patch, 1) * (1 - wide / 0.07);
            }
            slow[r * 2] = patch * 0.019 + g * amp * rough + ripple; slow[r * 2 + 1] = rough;
          }
          let m = slow[r * 2];
          const fine = 0.041 / (1 + wide * wide * 90);                         // wide: meters across one pixel
          if (fine > 0.002) {
            const U = rad * Q * 13;                                            // smooth lookup only where a grain spans several pixels
            let h = wide < 0.045 ? sample(grit, U, v * 31) : grit[((v * 31) & MASK) * SIZE + (U & MASK)];
            if (w > 0) h += ((wide < 0.045 ? sample(grit, U * 2 + 5, v * 62 + 19) : grit[((v * 62 + 19) & MASK) * SIZE + ((U * 2 + 5) & MASK)]) - h) * w;
            m += h * fine * slow[r * 2 + 1];
          }
          if (stony) {                                                         // level rock beds, broken by gullies running downhill
            const up = -(v0 + r) * vk * R, face = rad * 3500;
            m = m * 0.6 + (k0 + (k1 - k0) * k) * (0.07 * sample(soft, face * 0.03 + 11, up * 1.1) + 0.085 * sample(soft, face * 0.42 + up * 0.1 + 70, up * 0.16));
          }
          if(R<240 && site.id) m+=slopeGrain(site.x+R*sn,site.y+R*cs,wide)*0.46*Math.min(1,(240-R)/110);
          if(steps) m+=bedShade(site.x+R*sn,site.y+R*cs,wide);
          const mul = 1 + m * (clear0 + (clear1 - clear0) * k), d = DITHER[((v0 + r) * 37 + ux) & 1023];
          buf[r] = 0xff000000 | ((b0 + (b1 - b0) * k) * mul + d) << 16 | ((g0 + (g1 - g0) * k) * mul + d) << 8 | ((r0 + (r1 - r0) * k) * mul + d);
        }
      }
    }
    const sky = clamp(Math.ceil(top - 0.5), 0, rows);
    if (sky > 0) fillBackdrop(buf, sky, az, A.far, B.far, t, v0, sy, DITHER, ux);
    if (top > 0 && top < rows) edges.push(top);
    for (const y of edges) {                                                // smooth each crest over the pixel it crosses
      const e = Math.floor(y); if (e > 0 && e <= TH) buf[e] = blendPacked(buf[e - 1], buf[e + 1], 1 - (y - e));
    }
    for (let y = 0, o = x; y < TH; y++, o += TW) px32[o] = buf[y + 1];
  }
  const cv = spare.pop() || newTile();
  cv.getContext('2d', { alpha: false }).putImageData(img, 0, 0);
  return cv;
}
const newTile = () => { const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH; cv.getContext('2d', { alpha: false }); return cv; };
let gravelLoaded=false;
gravelReady.then(ok=>{gravelLoaded=ok;});
const tileKey = (scaleKey, u, v) => scaleKey + '|' + u + '|' + v;
// Draws sky, ridges and ground for the current view. Tiles land on whole device pixels, so they stay sharp.
function drawGround(c, s, W, H) {
  // rounding the density keeps one set of tiles across layout widths; the error is a small fraction of a pixel
  const cw = c.canvas.width, ch = c.canvas.height, den = v => Math.round(v * 500) / 500, sx = s * den(cw / W), sy = s * den(ch / H);
  const ox = Math.round(view.az * sx - cw / 2), oy = Math.round(-view.el * sy - ch / 2);
  const scaleKey = Number(gravelLoaded) + '|' + camera().id + '|' + sx + '|' + sy;
  // Tiles are counted from an anchor. A jump to ground that shares no tile with the last view moves the anchor to
  // the new view's corner, which saves painting tiles that would be mostly off screen.
  let at = anchors.get(scaleKey);
  const near = at && Math.abs(ox - at.ox) < cw && Math.abs(oy - at.oy) < ch;
  if (!near) at = anchors.set(scaleKey, { x: ox, y: oy, ox, oy });
  at.ox = ox; at.oy = oy;
  const x0 = Math.floor((ox - at.x) / TW), x1 = Math.floor((ox + cw - 1 - at.x) / TW), y0 = Math.floor((oy - at.y) / TH), y1 = Math.floor((oy + ch - 1 - at.y) / TH);
  tiles.max = Math.max(24, Math.ceil(cw / TW + 2) * Math.ceil(ch / TH + 2) * 2); spare.length = Math.min(spare.length, 30);
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const u = at.x + x * TW, v = at.y + y * TH, key = tileKey(scaleKey, u, v);
    c.drawImage(tiles.get(key) || tiles.set(key, paintTile(s, sx, sy, u, v)), u - ox, v - oy);
  }
  c.restore();
}
// Everything here depends only on the terrain, so it is prepared once while the home page is showing: the noise
// tables, the terrain columns for the whole sector and blank tiles.
prepare((function* () {
  softTable(); yield; gritTable(); yield;
  const lo = SECTOR - PAN_LIMIT, hi = SECTOR + PAN_LIMIT, s = PX_PER_MIL_BINO / MAG, ratio = window.devicePixelRatio || 1, sx = s * ratio;
  for (let i = Math.floor((lo - 280) / 3); i <= (hi + 280) / 3; i++) { shaded(3, i); yield; }
  for (let k = 0; k < 10; k++) { spare.push(paintTile(s, sx, sx, 3300 + k * TW, k * 40 - 100)); yield; }      // lets the browser compile the painter
  while (spare.length < 30) { spare.push(newTile()); yield; }
  for (let i = lo - 60; i <= hi + 60; i++) { shaded(1, i); yield; }
})());
const groundCacheSize = () => ({ tiles: tiles.size, tilesMax: tiles.max, columns: columns.size, columnsMax: COLS_MAX });

export { behindGround, clipToGround, drawGround, groundCacheSize, inView };
