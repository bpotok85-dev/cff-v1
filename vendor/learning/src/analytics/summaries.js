import { categoryBreakdown } from "./errors.js";
import { firstAttempts, isGraded } from "./performance.js";
import { skillConfig, skillsInAttempts } from "./skills.js";
import { rateTrend } from "./trends.js";

/**
 * Written reviews of one attempt, a stage or a level. Every sentence comes from a
 * fixed rule and a count. Where there is too little evidence, it says so.
 */
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const word = (n) => WORDS[n] ?? n.toLocaleString();
const pct = (v) => `${Math.round(v * 100)}%`;
const s = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const join = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);

/** Pure summary of any set of attempts, oldest first. */
export function summarizeSet(attempts, manifest, { rollup = null, config = {}, noun = "exercise" } = {}) {
  const c = skillConfig(config), min = c.minOpportunities, graded = attempts.filter(isGraded), passed = graded.filter((a) => a.result === "passed").length;
  const first = firstAttempts(graded, rollup), exercises = new Set(attempts.map((a) => a.exerciseId ?? a.stageId)).size;
  const skills = skillsInAttempts(attempts, manifest).map((x) => ({ id: x.id, name: x.name, n: x.n, passed: x.p, failed: x.failed, accuracy: x.accuracy, meanError: x.meanError, enough: x.n >= min, trend: rateTrend(x.outcomes) })).sort((a, b) => b.accuracy - a.accuracy || b.n - a.n);
  const judged = skills.filter((x) => x.enough), good = c.categories.find((x, i) => i === 1)?.min ?? 0.8, floor = c.categories.at(-2)?.min ?? 0.7;
  const strongest = judged.filter((x) => x.accuracy >= good).slice(0, 3), weakest = [...judged].reverse().filter((x) => x.accuracy < good).slice(0, 3);
  // Errors are failed skills when the host supplied skills, otherwise its error categories.
  const bySkill = skills.some((x) => x.failed);
  const errors = bySkill ? skills.filter((x) => x.failed).map((x) => ({ id: x.id, label: x.name, count: x.failed })).sort((a, b) => b.count - a.count) : skills.length ? [] : categoryBreakdown(graded.filter((a) => a.result === "failed"), manifest).map(({ id, label, count }) => ({ id, label, count }));
  const total = errors.reduce((n, e) => n + e.count, 0);
  errors.forEach((e) => { e.share = e.count / total; });
  const trend = rateTrend(graded.map((a) => a.result === "passed"));

  const text = [];
  if (!attempts.length) text.push("No attempts have been recorded yet.");
  else text.push(exercises === attempts.length ? `You completed ${s(exercises, noun)}.` : `You completed ${s(exercises, noun)} in ${s(attempts.length, "attempt")}.`);
  const top = strongest[0], low = weakest[0];
  if (top) text.push(`${top.name} was correct in ${pct(top.accuracy)} of attempts.`);
  if (low) text.push(`${low.name} was correct in ${pct(low.accuracy)}${top ? "" : " of attempts"}.`);
  else if (judged.length > 1) text.push(`Every skill with enough results was at ${pct(good)} or better.`);
  if (total >= 3 && errors[0].count / total >= 0.5) text.push(errors.length === 1 ? `All ${word(total)} recorded errors were in ${errors[0].label.toLowerCase()}.` : `${errors[0].label} accounted for ${word(errors[0].count)} of your ${word(total)} recorded errors.`);
  else if (total >= 3) text.push(`Your ${word(total)} recorded errors were spread across ${word(errors.length)} ${bySkill ? "skills" : "categories"}.`);
  if (trend.status === "improving" || trend.status === "declining") text.push(`Results ${trend.status === "improving" ? "improved" : "declined"} along the way: ${trend.text}`);
  const need = weakest.filter((x) => x.accuracy < floor);
  if (need.length) text.push(`Additional ${join(need.map((x) => x.name.toLowerCase()))} practice is recommended.`);
  const thin = skills.filter((x) => !x.enough);
  if (skills.length && !judged.length) text.push("No skill has enough results yet to judge.");
  else if (thin.length) text.push(`${join(thin.slice(0, 3).map((x) => x.name))}${thin.length > 3 ? ` and ${word(thin.length - 3)} more` : ""} ${thin.length === 1 ? "has" : "have"} too few results to judge.`);
  return { attempts: attempts.length, exercises, passed, failed: graded.length - passed, successRate: graded.length ? passed / graded.length : null, firstAttemptRate: first.length ? first.filter((a) => a.result === "passed").length / first.length : null, firstAttemptCount: first.length, skills, strongest, weakest, errors, errorTotal: total, trend, practiceSkills: need.map((x) => x.id), text };
}

export async function attemptReview(fw, attempt, { source = fw.source() } = {}) {
  const m = source.manifest;
  let a = typeof attempt === "object" ? attempt : null;
  if (!a) { await source.ready(); a = (await source.repo.getAttempt(source.id, attempt)) ?? (await source.practiceAttempts({ filter: (x) => x.id === attempt }))[0] ?? null; }
  if (!a) return null;
  const n = m.names(a), judged = (a.skills ?? []).filter((x) => typeof x.passed === "boolean"), bad = judged.filter((x) => !x.passed), skipped = (a.skills ?? []).length - judged.length;
  const text = [a.result === "passed" ? "You passed this attempt." : a.result === "failed" ? "This attempt did not pass." : "This attempt was not graded."];
  if (judged.length) {
    const names = join(bad.map((x) => m.skillName(x.id)));
    if (bad.length && a.result === "passed") text[0] = `You passed this attempt, but ${names} ${bad.length === 1 ? "was" : "were"} not correct.`;
    text.push(bad.length ? `${word(judged.length - bad.length)[0].toUpperCase()}${word(judged.length - bad.length).slice(1)} of ${word(judged.length)} assessed skills ${judged.length - bad.length === 1 ? "was" : "were"} correct.` : judged.length === 1 ? "The assessed skill was correct." : `All ${word(judged.length)} assessed skills were correct.`);
    if (bad.length && a.result !== "passed") text.push(`${names} ${bad.length === 1 ? "was" : "were"} not correct.`);
  }
  if (skipped) text.push(`${s(skipped, "skill")} ${skipped === 1 ? "was" : "were"} not assessed.`);
  return {
    kind: "attempt", title: n.exercise, ts: a.ts, attemptId: a.id, levelId: a.levelId, stageId: a.stageId, exerciseId: a.exerciseId, result: a.result === "ungraded" ? undefined : a.result, highlights: text, durationMs: a.durationMs, score: a.score === undefined ? undefined : `${a.score}${a.maxScore ? ` / ${a.maxScore}` : ""}`,
    metrics: [["Retries", a.retryCount], ["Hints", a.hintsUsed], ["Difficulty", typeof a.difficulty === "string" ? a.difficulty[0].toUpperCase() + a.difficulty.slice(1) : a.difficulty], ["Type", a.purpose === "practice" ? "Practice" : a.purpose === "assessment" ? "Assessment" : undefined]].filter((x) => x[1] !== undefined),
    skills: (a.skills ?? []).map((x) => ({ ...x, name: m.skillName(x.id) })), feedback: a.feedback,
    responses: a.submittedValue !== undefined ? [{ label: "Overall", submitted: a.submittedValue, expected: a.expectedValue }] : []
  };
}

async function attemptsIn(source, stages) {
  const out = [], since = source.profile.courseResetAt ?? null;
  for (const st of stages) for (const id of [st.id, ...(st.previousIds ?? [])]) out.push(...await source.attempts({ stageId: id, ...(since ? { from: since + 1 } : {}) }));
  return out.sort((a, b) => a.ts - b.ts);
}
async function setReview(fw, source, stages, extra) {
  const list = await attemptsIn(source, stages), rollup = await source.rollup(), sum = summarizeSet(list, source.manifest, { rollup, config: fw.config.skills });
  const involved = new Set(sum.skills.map((x) => x.id)), recs = (await fw.recommendations.list({ source })).filter((r) => involved.has(r.skillId)).slice(0, 3);
  return {
    ts: fw.now(), highlights: sum.text, data: sum,
    metrics: [["Exercises", sum.exercises], ["Attempts", sum.attempts], ["Success Rate", sum.successRate === null ? "—" : pct(sum.successRate)], ["First-Attempt Success", sum.firstAttemptRate === null ? "—" : pct(sum.firstAttemptRate)], ["Trend", sum.trend.label]],
    skillAccuracy: sum.skills.map((x) => ({ name: x.name, accuracy: x.accuracy, n: x.n, enough: x.enough, trend: x.trend.status === "insufficient" ? null : x.trend.label })),
    strongest: sum.strongest.map((x) => x.name), weakest: sum.weakest.map((x) => x.name), topErrors: sum.errors.slice(0, 5), practice: recs.map((r) => ({ skillId: r.skillId, name: r.skillName, reason: r.reason, activity: r.activity?.name ?? null, minutes: r.estimatedMinutes })), ...extra
  };
}
export async function stageReview(fw, stageId, { source = fw.source() } = {}) {
  const st = source.manifest.stage(stageId);
  if (!st) return null;
  const p = (await source.progress()).levels.flatMap((l) => l.stages).find((x) => x.id === st.id);
  return setReview(fw, source, [st], { kind: "stage", title: `Stage ${st.label}: ${st.name}`, levelId: st.levelId, stageId: st.id, resultLabel: p?.done ? "Stage Complete" : "Stage In Progress", result: p?.done ? "passed" : undefined });
}
export async function levelReview(fw, levelId, { source = fw.source() } = {}) {
  const l = source.manifest.level(levelId);
  if (!l) return null;
  const p = (await source.progress()).levels.find((x) => x.id === l.id);
  return setReview(fw, source, l.stages, { kind: "level", title: `${l.label}: ${l.name}`, levelId: l.id, resultLabel: p?.done ? "Level Complete" : "Level In Progress", result: p?.done ? "passed" : undefined, stages: (p?.stages ?? []).map((x) => ({ name: `${x.label} ${x.name}`, status: x.status, attempts: x.attempts, successRate: x.successRate })) });
}
