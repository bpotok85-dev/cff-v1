import { DAY_MS } from "../core/util.js";
import { categoryBreakdown } from "./errors.js";
import { isGraded, performanceBy } from "./performance.js";
import { rateTrend } from "./trends.js";

export const RULE_DEFAULTS = {
  recentErrors: { enabled: true, window: 5, count: 3 },
  lowSuccess: { enabled: true, minSample: 8, window: 12, below: 0.6, tutorialBelow: 0.4 },
  highRetries: { enabled: true, minExercises: 5, attempts: 5, ratio: 2 },
  declining: { enabled: true },
  stale: { enabled: true, days: 30 },
  hints: { enabled: true, minSample: 10, window: 20, above: 0.4 },
  improving: { enabled: true },
  continue: { enabled: true },
  dismissDays: 14
};
const WORDS = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const word = (n) => WORDS[n] ?? String(n);
const pct = (v) => `${Math.round(v * 100)}%`;

/**
 * Deterministic rules: the same history always gives the same advice. Each result
 * says why it appears. Nothing here changes progression, difficulty or grades.
 * @param ctx { manifest, progress, recent (oldest first), now, rules, dismissed }
 */
export function recommend({ manifest, progress, recent, now = Date.now(), rules = {}, dismissed = {} }) {
  const R = Object.fromEntries(Object.entries(RULE_DEFAULTS).map(([k, v]) => [k, typeof v === "object" ? { ...v, ...(rules[k] ?? {}) } : rules[k] ?? v]));
  const out = [], graded = recent.filter(isGraded);
  const add = (id, title, why, action, extra = {}) => out.push({ id, title, why, action, kind: "practice", ...extra });
  const stages = progress.levels.flatMap((l) => l.stages);
  const stageName = (s) => `Stage ${s.label}, ${s.name}`;

  if (R.recentErrors.enabled && graded.length >= R.recentErrors.window) {
    const last = graded.slice(-R.recentErrors.window);
    const top = categoryBreakdown(last.filter((a) => a.result === "failed" && a.errorCategories?.length), manifest)[0];
    if (top && top.count >= R.recentErrors.count) add(`errors|${top.id}`, "Review Previous Mistakes", `${word(top.count)} of your last ${word(last.length).toLowerCase()} attempts contained the same ${top.label.toLowerCase()} error.`, { type: "review", category: top.id });
  }
  const low = [];
  if (R.lowSuccess.enabled) {
    const by = new Map();
    for (const a of graded) { const s = manifest.resolve(a).stage; if (s) (by.get(s.id) ?? by.set(s.id, []).get(s.id)).push(a); }
    for (const [id, list] of by) {
      const s = stages.find((x) => x.id === id), w = list.slice(-R.lowSuccess.window);
      if (!s || w.length < R.lowSuccess.minSample) continue;
      const rate = w.filter((a) => a.result === "passed").length / w.length;
      if (rate < R.lowSuccess.below) low.push({ s, rate, n: w.length });
    }
    low.sort((a, b) => a.rate - b.rate);
    for (const { s, rate, n } of low.slice(0, 2)) {
      const t = rate < R.lowSuccess.tutorialBelow ? s.stage.tutorials[0] : null;
      const why = `You passed ${pct(rate)} of your last ${n} attempts in ${stageName(s)}.`;
      if (t) add(`tutorial|${t.id}`, "Revisit A Tutorial", `${why} “${t.name}” covers this material.`, { type: "tutorial", levelId: s.stage.levelId, stageId: s.id, tutorialId: t.id });
      else add(`stage|${s.id}`, "Repeat A Stage", why, { type: "stage", levelId: s.stage.levelId, stageId: s.id });
    }
  }
  if (R.highRetries.enabled) {
    const ex = stages.flatMap((s) => s.exercises.filter((e) => e.attempts > 0 && e.exercise.graded).map((e) => ({ e, s, tries: e.untilPass ?? e.attempts })));
    if (ex.length >= R.highRetries.minExercises) {
      const avg = ex.reduce((n, x) => n + x.tries, 0) / ex.length;
      const top = ex.filter((x) => x.tries >= R.highRetries.attempts && x.tries >= avg * R.highRetries.ratio && !low.some((l) => l.s.id === x.s.id)).sort((a, b) => b.tries - a.tries)[0];
      if (top) add(`retries|${top.e.id}`, "Complete A Refresher Exercise", `“${top.e.name}” ${top.e.done ? "took" : "has had"} ${top.tries} attempts. Your average is ${avg.toFixed(1)}.`, { type: "exercise", levelId: top.s.stage.levelId, stageId: top.s.id, exerciseId: top.e.id });
    }
  }
  if (R.hints.enabled) {
    const w = graded.slice(-R.hints.window), used = w.filter((a) => a.hintsUsed > 0).length;
    if (w.length >= R.hints.minSample && used / w.length >= R.hints.above) add("hints", "Practice Without Hints", `You used hints on ${used} of your last ${w.length} attempts.`, { type: "continue" });
  }
  if (R.declining.enabled) {
    const t = rateTrend(graded.map((a) => a.result === "passed"));
    if (t.status === "declining" && !out.some((o) => o.id.startsWith("errors|"))) add("declining", "Review Previous Mistakes", `Your success rate has dropped: ${t.text}`, { type: "review" });
  }
  if (R.stale.enabled) {
    const s = stages.filter((x) => x.done && x.lastTs && now - x.lastTs > R.stale.days * DAY_MS && x.exercises.length).sort((a, b) => a.lastTs - b.lastTs)[0];
    if (s) add(`stale|${s.id}`, "Complete A Refresher Exercise", `You finished ${stageName(s)}, but last practiced it ${Math.floor((now - s.lastTs) / DAY_MS)} days ago.`, { type: "stage", levelId: s.stage.levelId, stageId: s.id });
  }
  if (R.improving.enabled && manifest.categories.length) {
    for (const c of performanceBy(graded, "category", manifest)) {
      const t = rateTrend(graded.filter((a) => (manifest.resolve(a).exercise?.category ?? "Uncategorized") === c.id).map((a) => a.result === "passed"));
      if (t.status === "improving") { add(`improving|${c.id}`, `Improving In ${c.label}`, `Recent practice is working: ${t.text}`, null, { kind: "info" }); break; }
    }
  }
  if (R.continue.enabled && progress.current && progress.started !== false) {
    const c = progress.current;
    add(`continue|${c.levelId}`, "Continue Current Level", `${c.level.label} is ${progress.levels.find((l) => l.id === c.levelId).stagesDone} of ${progress.levels.find((l) => l.id === c.levelId).stagesTotal} stages complete. Next is ${c.stage.label} ${c.stage.name}.`, { type: "continue" }, { kind: "next" });
  }
  const keep = (r) => !dismissed[r.id] || now - dismissed[r.id] > R.dismissDays * DAY_MS;
  return { list: out.filter(keep), practiceStages: new Set(low.map((l) => l.s.id)) };
}
