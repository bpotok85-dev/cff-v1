/** Small statistics helpers. Every function returns null when the answer is undefined. */
const nums = (a) => a.filter((x) => typeof x === "number" && Number.isFinite(x));
export const mean = (a) => { const v = nums(a); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
export function quantile(a, q) {
  const v = nums(a).sort((x, y) => x - y);
  if (!v.length) return null;
  const i = (v.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return v[lo] + (v[hi] - v[lo]) * (i - lo);
}
export const median = (a) => quantile(a, 0.5);
/** Sample standard deviation (n − 1). Needs two values. */
export function stdev(a) {
  const v = nums(a);
  if (v.length < 2) return null;
  const m = mean(v);
  return Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1));
}
/** Trailing rolling mean. Points before a full window are null, not a partial average. */
export function rolling(a, window) {
  const out = [];
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += a[i];
    if (i >= window) sum -= a[i - window];
    out.push(i >= window - 1 ? sum / window : null);
  }
  return out;
}
export const ratio = (a, b) => (b > 0 ? a / b : null);
