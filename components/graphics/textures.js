/* ================= Procedural texture tables ================= */
// Seamless square tables of signed values around 0, built once from a fixed seed. They never touch Math.random.
const SIZE = 512, MASK = SIZE - 1;

function hash(x, y, seed) {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 982451653)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
}
// Adds one octave of tiling value noise with the given number of cells across the table.
function addOctave(out, cells, amp, seed) {
  const k = cells / SIZE, m = cells - 1;
  const row0 = new Float32Array(cells + 1), row1 = new Float32Array(cells + 1);
  let have = -1;
  for (let y = 0; y < SIZE; y++) {
    const fy = y * k, yi = fy | 0, ty = fy - yi, v = ty * ty * (3 - 2 * ty);
    if (yi !== have) { for (let i = 0; i <= cells; i++) { row0[i] = hash(i & m, yi, seed) - 0.5; row1[i] = hash(i & m, (yi + 1) & m, seed) - 0.5; } have = yi; }
    for (let x = 0; x < SIZE; x++) {
      const fx = x * k, xi = fx | 0, tx = fx - xi, u = tx * tx * (3 - 2 * tx);
      const a = row0[xi] + (row0[xi + 1] - row0[xi]) * u, b = row1[xi] + (row1[xi + 1] - row1[xi]) * u;
      out[y * SIZE + x] += amp * (a + (b - a) * v);
    }
  }
}
function normalize(t) {                      // zero mean, unit deviation, tails trimmed
  let s = 0, q = 0; for (const v of t) s += v; s /= t.length;
  for (const v of t) q += (v - s) * (v - s);
  const k = 1 / Math.sqrt(q / t.length); for (let i = 0; i < t.length; i++) t[i] = Math.max(-2.5, Math.min(2.5, (t[i] - s) * k));
  return t;
}
// Broad, soft patches: sand sheets and gravel pavement.
function makeSoft(seed) {
  const t = new Float32Array(SIZE * SIZE); let amp = 1;
  for (let c = 8; c <= 256; c *= 2) { addOctave(t, c, amp, seed + c); amp *= 0.58; }
  return normalize(t);
}
// Sand grain, gravel and scattered small stones, lit from the left and above so the grain shares the scene's sun.
function makeGrit(seed) {
  const h = new Float32Array(SIZE * SIZE), t = new Float32Array(SIZE * SIZE);
  addOctave(h, 64, 0.35, seed); addOctave(h, 128, 0.5, seed + 2); addOctave(h, 256, 0.6, seed + 3);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const i = y * SIZE + x, right = h[y * SIZE + ((x + 1) & MASK)], up = h[((y + 1) & MASK) * SIZE + x];
    t[i] = (right - h[i]) * 0.3 + (h[i] - up) * 0.8 + h[i] * 0.22;
  }
  normalize(t); for (let i = 0; i < t.length; i++) t[i] *= 0.62;
  for (let n = 0; n < 2600; n++) {                                // separate stones: a lit cap over a dark foot
    const x = hash(n, 1, seed) * SIZE | 0, y = hash(n, 2, seed) * SIZE | 0, w = 1 + (hash(n, 3, seed) * 2.4 | 0), k = 0.5 + hash(n, 4, seed);
    for (let q = -1; q <= w; q++) { const X = (x + q) & MASK; t[y * SIZE + X] = -1.9 * k; t[((y + 1) & MASK) * SIZE + X] = (q < w ? 1.1 : -0.6) * k; }
  }
  return t;
}
// Smoothly interpolated lookup; u and v are in table cells and wrap.
function sample(t, u, v) {
  u += 1048576; v += 1048576;                                              // keeps both positive, so | 0 rounds down
  const x = u | 0, y = v | 0, fx = u - x, fy = v - y, x0 = x & MASK, x1 = (x + 1) & MASK, r0 = (y & MASK) * SIZE, r1 = ((y + 1) & MASK) * SIZE;
  const a = t[r0 + x0] + (t[r0 + x1] - t[r0 + x0]) * fx, b = t[r1 + x0] + (t[r1 + x1] - t[r1 + x0]) * fx;
  return a + (b - a) * fy;
}
let soft = null, grit = null;
const softTable = () => soft || (soft = makeSoft(101));
const gritTable = () => grit || (grit = makeGrit(211));

export { MASK, SIZE, gritTable, hash, sample, softTable };
