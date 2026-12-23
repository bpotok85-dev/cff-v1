import { clamp, elOf } from '../../js/core.js';
import { HAZE, RIDGES, mix, ridgeH } from '../../js/terrain.js';
import { sample, softTable } from './textures.js';

/* ================= Sky, distant ridgelines and haze ================= */
// Sky color by elevation angle: a dusty band at the horizon, clear blue higher up. It depends on the angle alone,
// so the same patch of sky looks the same through the binoculars and to the naked eye.
const SKY_MILS = 420, SKY = new Float32Array((SKY_MILS + 1) * 3);
{
  // Sampled from Desert Studio's Joshua Flats atmosphere at 16.6 h, heading 330.
  const stops = [[0,[207,206,194]], [0.05,[199,207,197]], [0.2,[169,194,199]],
    [0.5,[123,163,189]], [0.8,[97,140,176]], [1,[86,128,168]]];
  for (let e = 0, k = 0; e <= SKY_MILS; e++) {
    const t = e / SKY_MILS; while (t > stops[k + 1][0]) k++;
    SKY.set(mix(stops[k][1], stops[k + 1][1], (t - stops[k][0]) / (stops[k + 1][0] - stops[k][0])), e * 3);
  }
}
// The far ridges: each is paler and bluer than the one in front, and sinks into haze toward its foot.
const LAYERS = RIDGES.map(r => ({ r, foot: elOf(r.base * 0.35, r.R), haze: 1 - Math.exp(-r.R / 14000), grain: 26000 / r.R }));
const crests = az => Float32Array.from(LAYERS, L => elOf(ridgeH(L.r, az), L.r.R));
const FAR_HAZE = 0.5;                                       // brings the last ground to the haze of the nearest ridge's foot
const LOW = [205, 201, 193];                                // haze color near the ground, warmed by dust
// Extra haze on the last stretch of ground, so the valley floor runs into the foot of the ridges without a hard edge.
const edgeHaze = R => { const t = clamp((R - 5200) / 1800, 0, 1); return FAR_HAZE * t * t * (3 - 2 * t); };

const pack = (r, g, b) => (0xff000000 | b << 16 | g << 8 | r) >>> 0;
// Fills buf rows 0 to end - 1 with sky and ridges for one pixel column. Row r is at elevation -(v0 + r + 0.5) / sy.
// ca and cb are the crest angles at the columns either side, t the position between them.
function fillBackdrop(buf, end, az, ca, cb, t, v0, sy, dither, ux) {
  const soft = softTable();
  let from = 0;
  for (let n = 0; n <= LAYERS.length && from < end; n++) {
    // rows from here down to the next crest belong to layer n - 1 (or to the sky)
    let next = end;
    for (let k = n; k < LAYERS.length; k++) next = Math.min(next, -(ca[k] + (cb[k] - ca[k]) * t) * sy - v0);
    const stop = Math.min(end, Math.ceil(next - 0.5));
    if (n === 0) for (let r = from; r < stop; r++) {
      const el = clamp(-(v0 + r + 0.5) / sy, 0, SKY_MILS - 0.01), i = el | 0, f = el - i, j = i * 3, d = dither[((v0 + r) * 37 + ux) & 1023];
      const veil = clamp(sample(soft, az * 0.16 + el * 0.1, el * 0.62) - 0.35, 0, 1.4) * clamp((el - 25) / 120, 0, 1) * 9;       // thin high cloud
      buf[r] = pack(SKY[j] + (SKY[j + 3] - SKY[j]) * f + veil + d, SKY[j + 1] + (SKY[j + 4] - SKY[j + 1]) * f + veil * 0.8 + d, SKY[j + 2] + (SKY[j + 5] - SKY[j + 2]) * f + veil * 0.55 + d);
    } else {
      const L = LAYERS[n - 1], crest = ca[n - 1] + (cb[n - 1] - ca[n - 1]) * t, span = crest - L.foot, col = L.r.col;
      for (let r = from; r < stop; r++) {
        const deep = clamp((crest + (v0 + r + 0.5) / sy) / span, 0, 1), d = dither[((v0 + r) * 37 + ux) & 1023];
        // spurs and gullies: broad folds running down from the crest, lit from the left
        const u = az * 0.2 * L.grain + n * 60 + deep * 5, v = deep * 16, a = sample(soft, u, v), b = sample(soft, u + 3, v + 1);
        const lit = 1 + clamp((b - a) * 0.2 + a * 0.05, -0.34, 0.28) * (1 - deep * 0.5), h = L.haze + (1 - L.haze) * 0.62 * deep * deep;
        const q = (1 - h) * lit, w = deep * h, z = h - w;
        buf[r] = pack(HAZE[0] * z + LOW[0] * w + col[0] * 0.86 * q + d, HAZE[1] * z + LOW[1] * w + col[1] * 0.86 * q + d, HAZE[2] * z + LOW[2] * w + col[2] * 0.86 * q + d);
      }
      if (from > 0 && from < stop) {                        // soften the crest over the pixel it crosses
        const y = -crest * sy - v0, cov = clamp(from + 0.5 - y, 0, 1), far = buf[from - 1], near = buf[from];
        if (cov < 1) buf[from] = blendPacked(far, near, cov);
      }
    }
    from = Math.max(from, stop);
  }
}
function blendPacked(far, near, cov) {                      // packed ABGR colors
  const f = q => { const a = far >>> q & 255; return a + ((near >>> q & 255) - a) * cov & 255; };
  return pack(f(0), f(8), f(16));
}

export { LOW, blendPacked, crests, edgeHaze, fillBackdrop };
