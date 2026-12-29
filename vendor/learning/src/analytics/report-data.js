import { attemptsIn, resolvePeriod } from "./periods.js";
import { generalPerformance, isGraded, numericalPerformance, performanceBy } from "./performance.js";
import { rateTrend, valueTrend } from "./trends.js";
import { categoryBreakdown, groupErrors } from "./errors.js";
import { recommend } from "./recommendations.js";
import { analyzeSkills } from "./skills.js";
import { mergeRecommendations, sustainment } from "./sustainment.js";

const MIN = 8;

/** Everything an individual report shows, as plain data. Also the JSON export. */
export async function individualReportData(fw, source, { period = "all", from, to } = {}) {
  const m = source.manifest, now = fw.now(), rollup = await source.rollup(), sessions = await source.sessions();
  const range = resolvePeriod(period, { from, to, now, sessions, currentSessionId: source.readOnly ? null : fw.session.current?.id });
  const attempts = await attemptsIn(source, range), graded = attempts.filter(isGraded), failed = graded.filter((a) => a.result === "failed");
  const p = await source.progress();
  const abandoned = range.empty ? 0 : (await source.events({ type: "exercise.abandoned", from: range.from, to: range.to })).length;
  const byLevel = new Map(performanceBy(graded, "level", m, rollup).map((x) => [x.id, x]));
  const recent = (await source.attempts({ reverse: true, limit: 200 })).reverse();
  const recs = recommend({ manifest: m, progress: p, recent, now, rules: fw.config.rules }).list;
  const skills = analyzeSkills(m, rollup, { config: fw.config.skills, now }), own = sustainment({ manifest: m, skills, states: await source.recommendationStates(), now, config: fw.config.sustainment, skillConfig: fw.config.skills });
  const practice = (await source.practiceSessions()).filter((x) => x.status === "completed");
  const trend = rateTrend(graded.map((a) => a.result === "passed")), timed = graded.filter((a) => a.result === "passed" && a.durationMs > 0);

  const areas = [...performanceBy(graded, "category", m, rollup).map((x) => ({ ...x, what: x.label })), ...performanceBy(graded, "stage", m, rollup).map((x) => ({ ...x, what: `Stage ${x.label}` }))].filter((x) => x.totalAttempts >= MIN);
  const say = (x) => ({ what: x.what, successRate: x.successRate, attempts: x.totalAttempts });
  const strengths = areas.filter((x) => x.successRate >= 0.8).sort((a, b) => b.successRate - a.successRate).slice(0, 4).map(say);
  const improve = areas.filter((x) => x.successRate < 0.6).sort((a, b) => a.successRate - b.successRate).slice(0, 4).map(say);
  const num = numericalPerformance(graded);
  return {
    generatedAt: now, course: { id: m.courseId, title: m.title, version: m.version },
    student: Object.fromEntries(["displayName", "studentId", "group", "organization", "instructor"].map((k) => [k, source.profile[k] ?? ""])), demo: !!source.profile.demo,
    period: { id: range.period, label: range.label, from: range.from > -8e15 && !range.empty ? range.from : graded[0]?.ts ?? null, to: range.to < 8e15 && !range.empty ? range.to : graded.at(-1)?.ts ?? null },
    completion: { percent: p.percent, done: p.reqDone, total: p.reqTotal, levels: p.levelsDone, levelsTotal: p.levelsTotal, stages: p.stagesDone, stagesTotal: p.stagesTotal, exercises: p.exercisesDone, exercisesTotal: p.exercisesTotal, current: p.current ? `${p.current.level.label}, stage ${p.current.stage.label}` : p.completed ? "Course complete" : "—" },
    activeMs: rollup.time.activeMs, sessions: rollup.sessions, lastTs: rollup.lastTs,
    performance: generalPerformance(attempts, { rollup, abandoned }),
    levels: p.levels.map((l) => ({ label: l.label, name: l.name, status: l.status, stagesDone: l.stagesDone, stagesTotal: l.stagesTotal, successRate: byLevel.get(l.id)?.successRate ?? null, firstRate: byLevel.get(l.id)?.firstAttemptRate ?? null, attempts: byLevel.get(l.id)?.totalAttempts ?? 0 })),
    minimumSample: MIN, strengths, improve,
    errors: categoryBreakdown(failed, m).slice(0, 5).map((c) => ({ label: c.label, count: c.count, share: c.count / failed.length, lastTs: c.lastTs })),
    recurring: groupErrors(failed, m).filter((g) => g.recurring).slice(0, 4).map((g) => ({ category: m.errorCategoryLabel(g.category), pattern: g.patternLabel, stage: m.names(g.attempts[0]).stage, count: g.count, lastTs: g.lastTs })),
    trends: [{ name: "Success Rate", ...trend }, { name: "Completion Time", ...valueTrend(timed.map((a) => a.durationMs), { format: (x) => `${Math.round(x / 1000)}s` }) }].map(({ name, status, label, text, n }) => ({ name, status, label, text, n })),
    outcomes: graded.map((a) => ({ ts: a.ts, passed: a.result === "passed" })),
    numerical: num.count ? { count: num.count, meanPercentageError: num.meanAbsolutePercentageError, over: num.over, under: num.under } : null,
    skills: skills.filter((x) => x.opportunities).map((x) => ({ name: x.name, category: x.category.label, opportunities: x.opportunities, lifetime: x.lifetime, recent: x.recent, recentCount: x.recentCount, firstAttempt: x.firstAttempt, trend: x.trend.label, lastSuccessAt: x.lastSuccessAt })),
    practiceSessions: practice.length,
    recommendations: mergeRecommendations(own, recs.filter((r) => r.kind !== "info"), 5).map((r) => ({ title: r.title, why: r.why ?? r.reason }))
  };
}
