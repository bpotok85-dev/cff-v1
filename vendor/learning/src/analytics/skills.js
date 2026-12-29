import { DAY_MS } from "../core/util.js";
import { mean, median, quantile } from "./stats.js";
import { rateTrend } from "./trends.js";

/**
 * Skill performance engine. Reads only the per-skill summaries kept in the rollup,
 * so its cost does not grow with the length of the history.
 */
export const SKILL_DEFAULTS = {
  minOpportunities: 5,           // Fewer assessed results than this: Insufficient Data.
  basis: "recent",               // "recent" or "lifetime": which accuracy sets the category.
  recentWindow: 10,
  includePractice: true,         // Count results from practice sessions in skill figures.
  inactiveDays: 30,
  categories: [                  // Highest first. The last one is the fallback.
    { id: "mastered", label: "Mastered", min: 0.9 },
    { id: "proficient", label: "Proficient", min: 0.8 },
    { id: "developing", label: "Developing", min: 0.7 },
    { id: "needs-practice", label: "Needs Practice", min: 0 }
  ],
  insufficient: { id: "insufficient", label: "Insufficient Data" }
};

export function skillConfig(c = {}) {
  const out = { ...SKILL_DEFAULTS, ...c };
  const cats = [...out.categories].sort((a, b) => b.min - a.min);
  if (!cats.length || cats.some((x) => !x.id || !Number.isFinite(x.min))) throw new Error("Each skill category needs an id and a numeric min between 0 and 1.");
  out.categories = cats.map((x, i) => ({ label: x.id, ...x, ...(i === cats.length - 1 ? { min: 0 } : {}) }));
  return out;
}
const rate = (p, n) => (n > 0 ? p / n : null);
const share = (rows) => rate(rows.reduce((t, r) => t + r[1], 0), rows.length);

export function categorize(value, n, config, thresholds) {
  if (n < config.minOpportunities || value === null) return config.insufficient;
  // A skill can override single cut-offs: { mastered: 0.95 }.
  return config.categories.find((c, i) => i === config.categories.length - 1 || value >= (thresholds?.[c.id] ?? c.min) - 1e-9);
}

/** Merges summaries recorded under a skill's current and previous ids. */
function gather(rollup, manifest) {
  const out = new Map(manifest.skills.map((s) => [s.id, []]));
  for (const [id, s] of Object.entries(rollup.skills ?? {})) { const k = manifest.skill(id)?.id ?? id; (out.get(k) ?? out.set(k, []).get(k)).push(s); }
  return out;
}
function combine(list) {
  if (list.length === 1) return list[0];
  const sum = (k) => list.reduce((t, s) => t + s[k], 0), max = (k) => list.reduce((t, s) => (s[k] !== null && s[k] > (t ?? -1) ? s[k] : t), null);
  const abs = {}, by = {};
  for (const s of list) { for (const [u, v] of Object.entries(s.abs)) { const x = (abs[u] ??= { n: 0, sum: 0 }); x.n += v.n; x.sum += v.sum; } for (const [u, v] of Object.entries(s.by)) { const x = (by[u] ??= { n: 0, p: 0 }); x.n += v.n; x.p += v.p; } }
  return { n: sum("n"), p: sum("p"), pn: sum("pn"), pp: sum("pp"), fn: sum("fn"), fp: sum("fp"), ms: sum("ms"), msn: sum("msn"), pctN: sum("pctN"), pctSum: sum("pctSum"), firstTs: Math.min(...list.map((s) => s.firstTs)), lastTs: max("lastTs"), lastPassTs: max("lastPassTs"), best: max("best"), bestTs: max("bestTs"), abs, by, recent: list.flatMap((s) => s.recent).sort((a, b) => a[0] - b[0]).slice(-40) };
}

/** Everything known about one skill. A null value means it cannot be calculated. */
export function skillPerformance(id, s, manifest, config, now) {
  const def = manifest.skill(id), base = { id, name: manifest.skillName(id), description: def?.description ?? "", fundamental: !!def?.fundamental };
  const inactiveAfter = def?.inactiveDays ?? config.inactiveDays;
  const n = s ? (config.includePractice ? s.n : s.n - s.pn) : 0;
  if (!n) return { ...base, opportunities: 0, correct: 0, assessmentOpportunities: 0, practiceOpportunities: s?.pn ?? 0, lifetime: null, recent: null, recentCount: 0, last5: null, last10: null, last20: null, lastCounts: { 5: 0, 10: 0, 20: 0 }, firstAttempt: null, firstAttemptCount: 0, meanError: null, medianError: null, meanAbsoluteError: null, unit: "", consistency: { label: null, text: "Not enough results." }, trend: rateTrend([]), lastSuccessAt: null, daysSinceSuccess: null, lastAssessedAt: null, daysSinceAssessed: null, category: config.insufficient, state: "never-assessed", inactive: false, inactiveAfter, best: null, bestAt: null, averageRetries: null, hintRate: null, averageMs: null, needed: config.minOpportunities, levels: [], outcomes: [] };
  const rows = config.includePractice ? s.recent : s.recent.filter((r) => !r[7]);
  const p = config.includePractice ? s.p : s.p - s.pp, w = rows.slice(-config.recentWindow), last = (k) => rows.slice(-k);
  const lifetime = rate(p, n), recent = share(w);
  const category = categorize(config.basis === "lifetime" ? lifetime : recent, n, config, def?.thresholds);
  const errs = rows.map((r) => r[2]).filter(Number.isFinite), units = Object.entries(s.abs);
  const lastPass = config.includePractice ? s.lastPassTs : rows.reduce((t, r) => (r[1] ? r[0] : t), null);
  const days = (t) => (t ? Math.max(0, Math.floor((now - t) / DAY_MS)) : null);
  const since = days(rows.at(-1)?.[0] ?? s.lastTs), inactive = since !== null && since >= inactiveAfter;
  const levels = new Map();
  for (const [stageId, b] of Object.entries(s.by)) { const st = manifest.stage(stageId), l = st ? manifest.level(st.levelId) : null, k = l?.id ?? "removed"; const x = levels.get(k) ?? { id: k, label: l?.label ?? "Earlier Course Content", number: l?.number ?? 1e6, n: 0, p: 0 }; x.n += b.n; x.p += b.p; levels.set(k, x); }
  return {
    ...base, opportunities: n, correct: p, assessmentOpportunities: s.n - s.pn, practiceOpportunities: s.pn,
    lifetime, recent, recentCount: w.length, last5: share(last(5)), last10: share(last(10)), last20: share(last(20)), lastCounts: { 5: Math.min(5, rows.length), 10: Math.min(10, rows.length), 20: Math.min(20, rows.length) },
    firstAttempt: rate(s.fp, s.fn), firstAttemptCount: s.fn,
    meanError: s.pctN ? s.pctSum / s.pctN : null, medianError: median(errs), recentMedianError: median(rows.slice(-10).map((r) => r[2])), errorCount: s.pctN,
    meanAbsoluteError: units.length === 1 ? units[0][1].sum / units[0][1].n : null, unit: units.length === 1 ? units[0][0] : "",
    consistency: consistency(rows), trend: rateTrend(rows.map((r) => r[1] === 1)),
    lastSuccessAt: lastPass, daysSinceSuccess: days(lastPass), lastAssessedAt: rows.at(-1)?.[0] ?? null, daysSinceAssessed: since,
    category, inactive, inactiveAfter, needed: Math.max(0, config.minOpportunities - n),
    // Three separate questions: is there enough data, is it going well, is it recent.
    state: category === config.insufficient ? "insufficient" : inactive ? "inactive" : category === config.categories.at(-1) ? "poor" : "active",
    best: s.best, bestAt: s.bestTs, averageRetries: mean(rows.slice(-10).map((r) => r[5])), hintRate: rate(rows.filter((r) => r[6] > 0).length, rows.length), averageMs: s.msn ? s.ms / s.msn : null,
    levels: [...levels.values()].sort((a, b) => a.number - b.number).map((l) => ({ ...l, accuracy: rate(l.p, l.n) })), outcomes: rows.map((r) => ({ ts: r[0], passed: r[1] === 1, practice: r[7] === 1, stageId: r[8], retries: r[5], error: r[2] }))
  };
}

/** Numeric skills: spread of the error. Others: how far accuracy moves between groups of five. */
function consistency(rows) {
  const signed = rows.map((r) => r[3]).filter(Number.isFinite);
  const grade = (x, a, b) => (x <= a ? "High" : x <= b ? "Moderate" : "Low");
  if (signed.length >= 5) { const v = quantile(signed, 0.75) - quantile(signed, 0.25); return { label: grade(v, 10, 25), value: v, basis: "error", text: `The middle half of errors spans ${v.toFixed(1)} percentage points.` }; }
  if (rows.length < 10) return { label: null, value: null, basis: null, text: `Needs 10 results, has ${rows.length}.` };
  const blocks = [];
  for (let i = rows.length; i >= 5; i -= 5) blocks.push(share(rows.slice(i - 5, i)));
  const v = (Math.max(...blocks) - Math.min(...blocks)) * 100;
  return { label: grade(v, 20, 40), value: v, basis: "accuracy", text: `Accuracy across groups of five results varies by ${Math.round(v)} points.` };
}

/** All defined skills plus any others found in the data. */
export function analyzeSkills(manifest, rollup, { config = {}, now = Date.now() } = {}) {
  const c = skillConfig(config);
  return [...gather(rollup, manifest)].map(([id, list]) => skillPerformance(id, list.length ? combine(list) : null, manifest, c, now));
}

/** Accuracy per skill within a list of attempts. Unassessed results are left out. */
export function skillsInAttempts(attempts, manifest) {
  const m = new Map();
  for (const a of attempts) for (const s of a.skills ?? []) {
    if (typeof s.passed !== "boolean") continue;
    const id = manifest.skill(s.id)?.id ?? s.id, x = m.get(id) ?? { id, name: manifest.skillName(id), n: 0, p: 0, outcomes: [], errors: [] };
    x.n++; if (s.passed) x.p++;
    x.outcomes.push(s.passed);
    if (Number.isFinite(s.percentageError)) x.errors.push(s.percentageError);
    m.set(id, x);
  }
  return [...m.values()].map((x) => ({ ...x, failed: x.n - x.p, accuracy: x.p / x.n, meanError: mean(x.errors) }));
}
