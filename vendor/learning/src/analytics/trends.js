import { mean, stdev } from "./stats.js";
import { dayKey, startOfDay } from "../core/util.js";

export const TREND_DEFAULTS = { sample: 40, minSample: 12, minRateChange: 0.1, minRelativeChange: 0.1, zThreshold: 1.96 };

export const TREND_EXPLANATION =
  "The most recent results (up to 40) are split into an earlier and a later half. A trend is shown only when the later half differs by at least 10 points (10 percent for times and errors) and the difference is larger than chance would usually produce at this sample size (a two-sided 5 percent significance test). Otherwise it reads No Clear Change, or Not Enough Data below 12 results.";

const result = (status, extra) => ({ status, label: { improving: "Improving", declining: "Declining", steady: "No Clear Change", insufficient: "Not Enough Data" }[status], ...extra });

/** Trend in a pass/fail series, oldest first. */
export function rateTrend(outcomes, opts = {}) {
  const o = { ...TREND_DEFAULTS, ...opts };
  const v = outcomes.slice(-o.sample);
  if (v.length < o.minSample) return result("insufficient", { n: v.length, needed: o.minSample, text: `${v.length} of the ${o.minSample} results needed.` });
  const half = Math.floor(v.length / 2);
  const a = v.slice(0, half), b = v.slice(-half);
  const pa = a.filter(Boolean).length / half, pb = b.filter(Boolean).length / half;
  const pool = (pa + pb) / 2, se = Math.sqrt(pool * (1 - pool) * (2 / half));
  const z = se ? (pb - pa) / se : 0;
  const real = Math.abs(pb - pa) >= o.minRateChange && Math.abs(z) >= o.zThreshold;
  const text = `${Math.round(pa * 100)}% in the earlier ${half} results, ${Math.round(pb * 100)}% in the latest ${half}.`;
  return result(real ? (pb > pa ? "improving" : "declining") : "steady", { n: v.length, before: pa, after: pb, change: pb - pa, text });
}

/** Trend in a measured series (time, error). Lower is better unless told otherwise. */
export function valueTrend(values, opts = {}) {
  const o = { ...TREND_DEFAULTS, lowerIsBetter: true, format: (x) => x.toFixed(1), ...opts };
  const v = values.filter(Number.isFinite).slice(-o.sample);
  if (v.length < o.minSample) return result("insufficient", { n: v.length, needed: o.minSample, text: `${v.length} of the ${o.minSample} results needed.` });
  const half = Math.floor(v.length / 2);
  const a = v.slice(0, half), b = v.slice(-half);
  const ma = mean(a), mb = mean(b);
  const se = Math.sqrt((stdev(a) ** 2 + stdev(b) ** 2) / half);
  const rel = ma !== 0 ? Math.abs(mb - ma) / Math.abs(ma) : mb === 0 ? 0 : 1;
  const real = rel >= o.minRelativeChange && (se === 0 ? mb !== ma : Math.abs(mb - ma) / se >= o.zThreshold);
  const better = o.lowerIsBetter ? mb < ma : mb > ma;
  return result(real ? (better ? "improving" : "declining") : "steady", { n: v.length, before: ma, after: mb, change: mb - ma, text: `Average ${o.format(ma)} in the earlier ${half} results, ${o.format(mb)} in the latest ${half}.` });
}

/** Groups attempts by day or week, choosing the size from the span. Empty buckets keep zero counts. */
export function bucketByTime(attempts, { size = "auto", from, to } = {}) {
  if (!attempts.length) return { size: "day", buckets: [] };
  const first = startOfDay(Math.max(from ?? -Infinity, attempts[0].ts)), last = attempts[attempts.length - 1].ts;
  const days = Math.round((startOfDay(last) - first) / 86400000) + 1;
  const kind = size === "auto" ? (days > 45 ? "week" : "day") : size;
  const step = kind === "week" ? 7 : 1;
  const buckets = [];
  for (let t = first; t <= last; t = startOfDay(t, step)) buckets.push({ ts: t, key: dayKey(t), attempts: 0, passed: 0 });
  let i = 0;
  for (const a of attempts) {
    while (i + 1 < buckets.length && a.ts >= buckets[i + 1].ts) i++;
    buckets[i].attempts++;
    if (a.result === "passed") buckets[i].passed++;
  }
  return { size: kind, buckets };
}
