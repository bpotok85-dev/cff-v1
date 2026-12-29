import { DAY_MS } from "../core/util.js";
import { skillConfig } from "./skills.js";

/**
 * Sustainment recommendations. One recommendation per skill, however many rules match,
 * so the student never sees the same advice twice or two that disagree. Advice only:
 * nothing here changes a grade, a completion or an unlock.
 */
export const SUSTAINMENT_DEFAULTS = {
  enabled: true,
  weights: { fundamental: 90, deteriorated: 85, repeated: 80, declining: 70, lowAccuracy: 65, highError: 60, retries: 50, inactive: 40 },
  repeated: { window: 5, failures: 3 },
  fundamental: { window: 10, minAdvanced: 3, failRate: 0.5 },
  lowAccuracy: { minOpportunities: 10 },
  highError: { minResults: 5, percent: 15 },
  retries: { minResults: 5, average: 2 },
  recovered: { window: 5, accuracy: 0.8 },      // Recent success at this level silences past-failure rules.
  dismissDays: 14,
  remindLaterHours: 24,
  cooldownHours: 24,                            // Quiet time after a completed practice session.
  practiceCounts: [3, 5, 10],
  defaultCount: 5,
  minutesPerExercise: 1,                        // Used only when no better estimate exists.
  priorities: { high: 80, medium: 60 },
  dashboardLimit: 3
};
export const REASONS = {
  fundamental: "Weak Fundamental", deteriorated: "Slipped From Mastery", repeated: "Repeated Failures", declining: "Declining", lowAccuracy: "Low Accuracy", highError: "Large Errors", retries: "Many Retries", inactive: "Not Practiced Recently"
};
export function sustainmentConfig(c = {}) {
  const out = { ...SUSTAINMENT_DEFAULTS };
  for (const [k, v] of Object.entries(c)) out[k] = v && typeof v === "object" && !Array.isArray(v) ? { ...SUSTAINMENT_DEFAULTS[k], ...v } : v;
  return out;
}
const pct = (v) => `${Math.round(v * 100)}%`;
const s = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/**
 * @param o.skills  output of analyzeSkills
 * @param o.states  { [skillId]: { status, until, at } } saved choices
 * @returns every active recommendation, most important first
 */
export function sustainment({ manifest, skills, states = {}, now = Date.now(), config = {}, skillConfig: sc = {} }) {
  const c = sustainmentConfig(config), k = skillConfig(sc);
  if (!c.enabled) return [];
  const mastered = k.categories[0].min, floor = k.categories.at(-2)?.min ?? 0;
  const out = [];
  for (const x of skills) {
    if (x.opportunities < k.minOpportunities) continue;                   // Too little evidence for any advice.
    const st = states[x.id];
    if (st && hidden(st, now, c)) continue;
    const o = x.outcomes, def = manifest.skill(x.id), hits = [];
    const add = (rule, text, bonus = 0) => hits.push({ rule, label: REASONS[rule], text, score: c.weights[rule] + bonus });
    const tail = o.slice(-c.recovered.window), recovered = tail.length === c.recovered.window && tail.filter((r) => r.passed).length / tail.length >= c.recovered.accuracy;

    if (!recovered) {
      const w = o.slice(-c.repeated.window), f = w.filter((r) => !r.passed).length;
      if (w.length === c.repeated.window && f >= c.repeated.failures) add("repeated", `${x.name} was incorrect in ${f} of the last ${w.length} results.`, f - c.repeated.failures);
      if (x.fundamental) {
        const home = manifest.level(def?.levelId)?.number ?? x.levels[0]?.number ?? 1;
        const adv = o.filter((r) => !r.practice).slice(-c.fundamental.window).filter((r) => { const l = manifest.level(manifest.stage(r.stageId)?.levelId); return l && l.number > home; });
        const af = adv.filter((r) => !r.passed).length;
        if (adv.length >= c.fundamental.minAdvanced && af / adv.length >= c.fundamental.failRate) add("fundamental", `${x.name} is a fundamental skill. It was incorrect in ${af} of the last ${s(adv.length, "result")} in later lessons.`);
      }
      if (x.best !== null && x.best >= mastered && x.recentCount >= 5 && x.recent < floor + (mastered - floor) / 2) add("deteriorated", `${x.name} reached ${pct(x.best)} over ten results. It is now at ${pct(x.recent)}.`);
      if (x.trend.status === "declining") add("declining", `Accuracy is falling: ${x.trend.text}`);
      if (x.opportunities >= c.lowAccuracy.minOpportunities && x.recent < floor && x.lifetime < floor) add("lowAccuracy", `${x.name} is correct ${pct(x.lifetime)} of the time overall and ${pct(x.recent)} recently.`, Math.round((floor - x.recent) * 10));
    }
    const limit = def?.maxError ?? c.highError.percent, errs = o.slice(-10).filter((r) => Number.isFinite(r.error)).length;
    if (errs >= c.highError.minResults && x.recentMedianError >= limit) add("highError", `A typical recent answer is off by ${x.recentMedianError.toFixed(0)}%. The goal is under ${limit}%.`);
    if (!recovered && o.length >= c.retries.minResults && x.averageRetries >= c.retries.average) add("retries", `Recent exercises with this skill took an average of ${x.averageRetries.toFixed(1)} retries.`);
    if (x.inactive) add("inactive", `${x.name} was last used ${s(x.daysSinceAssessed, "day")} ago.`, Math.min(10, Math.floor((x.daysSinceAssessed - x.inactiveAfter) / 15)));
    if (!hits.length) continue;

    hits.sort((a, b) => b.score - a.score);
    const score = Math.min(100, hits[0].score + Math.min(5, hits.length - 1));
    const activity = manifest.activitiesFor(x.id)[0] ?? null;
    const count = activity?.exercises ?? c.defaultCount, each = activity?.minutesPerExercise ?? (x.averageMs ? x.averageMs / 60000 : c.minutesPerExercise);
    out.push({
      id: `skill|${x.id}`, kind: "sustainment", skillId: x.id, skillName: x.name, title: `Practice ${x.name}`, reason: hits[0].text, rule: hits[0].rule, reasons: hits.map(({ rule, label, text }) => ({ rule, label, text })),
      score, priority: score >= c.priorities.high ? "High" : score >= c.priorities.medium ? "Medium" : "Low",
      stats: { category: x.category.label, lifetime: x.lifetime, recent: x.recent, recentCount: x.recentCount, opportunities: x.opportunities, daysSinceSuccess: x.daysSinceSuccess, daysSinceAssessed: x.daysSinceAssessed, medianError: x.recentMedianError, trend: x.trend.label },
      activity: activity && { id: activity.id, name: activity.name }, activityId: activity?.id ?? null, exercises: count,
      estimatedMinutes: Math.max(1, Math.round(activity?.estimatedMinutes ?? each * count)), status: st?.status === "started" ? "started" : "new"
    });
  }
  return out.sort((a, b) => b.score - a.score || a.stats.recent - b.stats.recent || a.skillName.localeCompare(b.skillName));
}

function hidden(st, now, c) {
  if (st.status === "dismissed" || st.status === "snoozed") return now < st.until;
  if (st.status === "completed") return now < st.at + c.cooldownHours * 3600000;
  return false;
}
export const untilFor = (status, now, c, hours) => (status === "dismissed" ? now + c.dismissDays * DAY_MS : now + (hours ?? c.remindLaterHours) * 3600000);

/**
 * Puts skill advice first and fills what is left with V1.0 course advice, dropping
 * course advice that would repeat the same weakness.
 */
export function mergeRecommendations(skillList, courseList, limit = Infinity) {
  const overlap = /^(errors|stage|tutorial|retries|declining|hints)/;
  const keep = skillList.length ? courseList.filter((r) => !overlap.test(r.id) && !(r.id.startsWith("stale") && skillList.some((x) => x.rule === "inactive"))) : courseList;
  return [...skillList, ...keep].slice(0, limit);
}
