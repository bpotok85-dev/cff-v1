import { dayKey } from "./util.js";

/**
 * Rollup: a small running summary per profile, updated as each event is stored.
 * The dashboard overview reads this one record rather than the full history.
 */
export const emptyRollup = (profileId) => ({
  profileId, v: 2, lastTs: null, last: null, courseResetAt: null,
  totals: { attempts: 0, passed: 0, failed: 0, ungraded: 0, abandoned: 0, hints: 0, hinted: 0, retries: 0 },
  time: { activeMs: 0, exerciseMs: 0, reviewMs: 0 },
  sessions: 0,
  units: {}, stages: {}, levels: {}, tutorials: {}, errors: {}, days: {},
  skills: {}, practice: { n: 0, p: 0 }
});

const unitKey = (e) => e.exerciseId ?? `stage:${e.stageId}`;

function unit(r, e) {
  const k = unitKey(e);
  return (r.units[k] ??= {
    levelId: e.levelId ?? null, stageId: e.stageId ?? null, exerciseId: e.exerciseId ?? null,
    n: 0, p: 0, f: 0, u: 0, hinted: 0, ab: 0, ms: 0,
    firstTs: null, firstId: null, firstResult: null, passedAt: null, untilPass: null, completedAt: null, lastTs: null, lastResult: null, fs: 0
  });
}
const mark = (map, id, field, ts) => {
  if (!id) return;
  const m = (map[id] ??= { startedAt: null, completedAt: null });
  if (m[field] === null || ts < m[field]) m[field] = ts;
};
const day = (r, ts) => (r.days[dayKey(ts)] ??= { n: 0, p: 0, g: 0, ms: 0 });

/** Outcomes kept per skill. Enough for the last-20 figures and the 40-result trend. */
export const RECENT = 40;
/**
 * Skill summaries live in the rollup, so the skill engine and recommendations never
 * read the attempt history. A recent entry is
 * [time, passed, percentage error, signed percentage error, absolute error, retries, hints, practice, stageId].
 */
function foldSkills(r, e, retries) {
  const practice = e.purpose === "practice" || e.graded === false;
  for (const s of e.skills) {
    if (typeof s.passed !== "boolean") continue;                      // Unassessed.
    const k = (r.skills[s.id] ??= { n: 0, p: 0, pn: 0, pp: 0, fn: 0, fp: 0, firstTs: e.ts, lastTs: e.ts, lastPassTs: null, best: null, bestTs: null, ms: 0, msn: 0, pctN: 0, pctSum: 0, abs: {}, ex: {}, by: {}, recent: [] });
    const ok = s.passed ? 1 : 0;
    k.n++; k.p += ok;
    k.firstTs = Math.min(k.firstTs, e.ts); k.lastTs = Math.max(k.lastTs, e.ts);
    if (ok) k.lastPassTs = Math.max(k.lastPassTs ?? 0, e.ts);
    if (practice) { k.pn++; k.pp += ok; }
    else {
      const x = e.exerciseId ?? `stage:${e.stageId}`;
      if (!k.ex[x]) { k.ex[x] = 1; k.fn++; k.fp += ok; }
      if (e.stageId) { const b = (k.by[e.stageId] ??= { n: 0, p: 0 }); b.n++; b.p += ok; }
    }
    const ms = s.durationMs ?? e.durationMs;
    if (ms > 0) { k.ms += ms; k.msn++; }
    const num = (v) => (Number.isFinite(v) ? +v.toPrecision(6) : null);
    let signed = null;
    if (Number.isFinite(s.expectedValue) && Number.isFinite(s.submittedValue) && s.expectedValue !== 0) signed = ((s.submittedValue - s.expectedValue) / Math.abs(s.expectedValue)) * 100;
    if (Number.isFinite(s.percentageError)) { k.pctN++; k.pctSum += s.percentageError; }
    if (Number.isFinite(s.absoluteError)) { const u = (k.abs[s.unit ?? e.unit ?? ""] ??= { n: 0, sum: 0 }); u.n++; u.sum += s.absoluteError; }
    const row = [e.ts, ok, num(s.percentageError), num(signed), num(s.absoluteError), retries, s.hintsUsed ?? e.hintsUsed ?? 0, practice ? 1 : 0, e.stageId ?? null];
    let i = k.recent.length;
    while (i > 0 && k.recent[i - 1][0] > e.ts) i--;
    k.recent.splice(i, 0, row);
    if (k.recent.length > RECENT) k.recent.shift();
    if (k.recent.length >= 10) {
      const rate = k.recent.slice(-10).reduce((t, x) => t + x[1], 0) / 10;
      if (k.best === null || rate > k.best) { k.best = rate; k.bestTs = e.ts; }
    }
  }
}

/** Folds one new event into the rollup, in place. Callers guarantee it was not counted before. */
export function foldEvent(r, e) {
  const t = r.totals;
  r.skills ??= {}; r.practice ??= { n: 0, p: 0 };                     // Rollups written by V1.0.
  if (e.purpose === "practice" && e.type.startsWith("attempt.") && e.type !== "attempt.submitted") {
    // Practice informs skills and activity. It never touches units, stages or totals.
    if (r.lastTs === null || e.ts > r.lastTs) r.lastTs = e.ts;
    r.practice.n++; if (e.result === "passed") r.practice.p++;
    day(r, e.ts).n++;
    if (e.skills) foldSkills(r, e, e.retryCount ?? 0);
    return;
  }
  // After a course reset, older records still count in analytics but no longer complete anything.
  const counts = !(r.courseResetAt && e.ts <= r.courseResetAt);
  if (r.lastTs === null || e.ts > r.lastTs) r.lastTs = e.ts;
  if ((e.exerciseId || e.stageId || e.levelId) && counts && (!r.last || e.ts >= r.last.ts)) {
    r.last = { levelId: e.levelId ?? null, stageId: e.stageId ?? null, exerciseId: e.exerciseId ?? null, ts: e.ts };
  }
  switch (e.type) {
    case "attempt.passed": case "attempt.failed": case "attempt.ungraded": {
      const u = unit(r, e);
      const graded = e.graded !== false && e.result !== "ungraded";
      const passed = e.result === "passed";
      u.lastTs = Math.max(u.lastTs ?? 0, e.ts);
      u.lastResult = e.result;
      u.ms += e.durationMs ?? 0;
      const d = day(r, e.ts);
      d.n++;
      const retries = e.retryCount ?? u.fs ?? 0;
      u.fs = passed ? 0 : (u.fs ?? 0) + 1;
      if (e.skills) foldSkills(r, e, retries);
      if (passed && counts && u.passedAt === null) { u.passedAt = e.ts; u.untilPass = u.n + 1; }
      if (!graded) { u.u++; t.ungraded++; if (counts && u.completedAt === null) u.completedAt = e.ts; break; }
      if (u.firstTs === null || e.ts < u.firstTs) { u.firstTs = e.ts; u.firstId = e.id; u.firstResult = e.result; }
      if (u.n > 0) t.retries++;
      u.n++; t.attempts++; d.g++;
      if (passed) { u.p++; t.passed++; d.p++; } else { u.f++; t.failed++; }
      if ((e.hintsUsed ?? 0) > 0) { u.hinted++; t.hinted++; t.hints += e.hintsUsed; }
      if (!passed) for (const c of e.errorCategories ?? ["unclassified"]) {
        const x = (r.errors[c] ??= { n: 0, lastTs: 0 });
        x.n++; x.lastTs = Math.max(x.lastTs, e.ts);
      }
      break;
    }
    case "exercise.abandoned": unit(r, e).ab++; t.abandoned++; break;
    case "exercise.completed": case "practice.completed":
      if (e.exerciseId && counts) { const u = unit(r, e); if (u.completedAt === null || e.ts < u.completedAt) u.completedAt = e.ts; u.lastTs = Math.max(u.lastTs ?? 0, e.ts); }
      break;
    case "stage.started": if (counts) mark(r.stages, e.stageId, "startedAt", e.ts); break;
    case "stage.completed": if (counts) mark(r.stages, e.stageId, "completedAt", e.ts); break;
    case "level.started": if (counts) mark(r.levels, e.levelId, "startedAt", e.ts); break;
    case "level.completed": if (counts) mark(r.levels, e.levelId, "completedAt", e.ts); break;
    case "tutorial.started": if (counts) mark(r.tutorials, e.tutorialId ?? e.stageId, "startedAt", e.ts); break;
    case "tutorial.completed": if (counts) mark(r.tutorials, e.tutorialId ?? e.stageId, "completedAt", e.ts); break;
  }
}

/** Adds newly measured session time (already differenced against what was stored). */
export function foldTime(r, d, ts) {
  for (const k of ["activeMs", "exerciseMs", "reviewMs"]) r.time[k] += d[k] ?? 0;
  if (d.activeMs > 0 && ts) day(r, ts).ms += d.activeMs;
}

/** Forgets completion but keeps every statistic. Used when course progress alone is reset. */
export function clearProgression(r) {
  for (const u of Object.values(r.units)) Object.assign(u, { passedAt: null, completedAt: null, untilPass: null });
  Object.assign(r, { stages: {}, levels: {}, tutorials: {}, last: null });
  return r;
}
/** Keeps completion but forgets every statistic. Used when analytics history alone is reset. */
export function progressionOnly(r, at) {
  const out = emptyRollup(r.profileId);
  Object.assign(out, { stages: structuredClone(r.stages), levels: structuredClone(r.levels), tutorials: structuredClone(r.tutorials), last: r.last, courseResetAt: r.courseResetAt ?? null, prunedBefore: at });
  for (const [k, u] of Object.entries(r.units)) if (u.passedAt || u.completedAt) out.units[k] = { ...u, n: 0, p: 0, f: 0, u: 0, hinted: 0, ab: 0, ms: 0, firstTs: null, firstId: null, firstResult: null, untilPass: null, lastTs: null, lastResult: null, fs: 0 };
  return out;
}

export function buildRollup(profileId, { attempts = [], events = [], sessions = [], practiceAttempts = [] }, base = null, { courseResetAt = null } = {}) {
  const r = base ? { ...structuredClone(base), profileId } : emptyRollup(profileId);
  if (base) { r.time = { activeMs: 0, exerciseMs: 0, reviewMs: 0 }; r.sessions = 0; Object.values(r.days).forEach((d) => { d.ms = 0; }); }
  r.courseResetAt = courseResetAt; r.v = 2; r.skills ??= {}; r.practice ??= { n: 0, p: 0 };
  for (const e of [...attempts, ...practiceAttempts, ...events].sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1))) foldEvent(r, e);
  for (const s of sessions) { r.sessions++; foldTime(r, s, s.lastSeenAt ?? s.startedAt); }
  return r;
}
