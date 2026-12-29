import { mean } from "./stats.js";
import { computeProgress } from "../core/progress.js";
import { analyzeSkills } from "./skills.js";
import { categoryBreakdown } from "./errors.js";

/** Compact record per student. Class views read only this, never full histories. */
export function summarize(manifest, data, rollup) {
  const p = computeProgress(manifest, rollup), stages = p.levels.flatMap((l) => l.stages);
  const failed = data.attempts.filter((a) => a.result === "failed" && a.graded !== false);
  return {
    name: data.profile.displayName, studentId: data.profile.studentId ?? "", group: data.profile.group ?? "", demo: !!data.profile.demo,
    percent: p.percent, completed: p.completed, started: p.totals.attempts > 0 || p.reqDone > 0, currentLevel: p.completed ? "Complete" : p.current?.level.label ?? "—", currentLevelNo: p.completed ? 999 : p.current?.level.number ?? 0,
    levelsDone: p.levelsDone, stagesDone: p.stagesDone, stagesTotal: p.stagesTotal, successRate: p.successRate, firstRate: p.firstRate, attempts: p.totals.attempts, passed: p.totals.passed,
    activeMs: p.time.activeMs, sessions: p.sessions, lastTs: p.lastTs,
    levels: p.levels.map((l) => ({ id: l.id, label: l.label, name: l.name, successRate: l.successRate, attempts: l.attempts, done: l.done, stagesDone: l.stagesDone, stagesTotal: l.stagesTotal })),
    stages: stages.map((s) => ({ id: s.id, done: s.done, started: s.started, attempts: s.attempts, tried: s.tried })),
    skills: analyzeSkills(manifest, rollup).filter((s) => s.opportunities).map((s) => ({ id: s.id, name: s.name, n: s.opportunities, lifetime: s.lifetime, recent: s.recent, category: s.category.label })),
    errors: (failed.length ? categoryBreakdown(failed, manifest) : data.errorCategories ?? []).map(({ id, label, count }) => ({ id, label, count }))
  };
}

export function classOverview(students, manifest) {
  const n = students.length, avg = (k) => mean(students.map((s) => s[k]));
  const errors = new Map();
  for (const s of students) for (const e of s.errors) { const x = errors.get(e.id) ?? { id: e.id, label: e.label, count: 0, students: 0 }; x.count += e.count; x.students++; errors.set(e.id, x); }
  const stages = manifest.stages.filter((s) => !s.retired).map((st) => {
    const rows = students.map((s) => s.stages.find((x) => x.id === st.id)).filter(Boolean);
    const reached = rows.filter((r) => r.started || r.done).length, done = rows.filter((r) => r.done).length;
    // Repeats: attempts beyond the first at each exercise.
    return { id: st.id, label: `${st.label} ${st.name}`, done, reached, completionRate: n ? done / n : null, repeats: rows.reduce((x, r) => x + Math.max(0, r.attempts - r.tried), 0) };
  });
  const skills = new Map();
  for (const s of students) for (const k of s.skills ?? []) if (k.category !== "Insufficient Data") { const x = skills.get(k.id) ?? { id: k.id, name: k.name, sum: 0, students: 0 }; x.sum += k.recent; x.students++; skills.set(k.id, x); }
  return {
    skills: [...skills.values()].map(({ sum, ...x }) => ({ ...x, average: sum / x.students })).sort((a, b) => a.average - b.average),
    count: n, averageCompletion: avg("percent"), averageSuccess: avg("successRate"), averageFirst: avg("firstRate"), withAttempts: students.filter((s) => s.successRate !== null).length,
    completed: students.filter((s) => s.completed).length, inProgress: students.filter((s) => s.started && !s.completed).length, notStarted: students.filter((s) => !s.started).length,
    totalMs: students.reduce((x, s) => x + s.activeMs, 0), totalAttempts: students.reduce((x, s) => x + s.attempts, 0),
    errors: [...errors.values()].sort((a, b) => b.count - a.count),
    repeated: [...stages].sort((a, b) => b.repeats - a.repeats).filter((s) => s.repeats > 0), lowest: [...stages].sort((a, b) => a.completionRate - b.completionRate || manifest.stages.findIndex((s) => s.id === a.id) - manifest.stages.findIndex((s) => s.id === b.id)), stages
  };
}

/** Counts of students in ten-point bands. 100% sits in the last band. */
export function distribution(students, key) {
  const bins = Array.from({ length: 10 }, (_, i) => ({ label: `${i * 10}–${i === 9 ? 100 : i * 10 + 9}%`, value: 0 }));
  for (const s of students) if (s[key] !== null) bins[Math.min(9, Math.floor(s[key] * 10 + 1e-9))].value++;
  return bins;
}

/** Stable stand-in names, ordered by record id so the order gives nothing away. */
export function anonymize(students) {
  const order = new Map([...students].sort((a, b) => (hash(a.id) - hash(b.id)) || (a.id < b.id ? -1 : 1)).map((s, i) => [s.id, i + 1]));
  return students.map((s) => ({ ...s, name: `Student ${String(order.get(s.id)).padStart(2, "0")}`, studentId: "", realName: undefined, anonymous: true }));
}
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
