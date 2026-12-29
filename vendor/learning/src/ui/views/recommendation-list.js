import { button, h } from "../dom.js";
import { recommend } from "../../analytics/recommendations.js";
import { analyzeSkills } from "../../analytics/skills.js";
import { mergeRecommendations, sustainment } from "../../analytics/sustainment.js";
import { pct } from "../fmt.js";

/** Progress plus recommendations; low-scoring stages gain the Practice Recommended label. */
export async function recommendationsFor(fw, source) {
  const base = await source.progress(), now = fw.now(), skills = analyzeSkills(source.manifest, await source.rollup(), { config: fw.config.skills, now });
  if (!fw.config.recommendations) return { progress: base, recommendations: [], skills };
  const own = sustainment({ manifest: source.manifest, skills, states: await source.recommendationStates(), now, config: fw.config.sustainment, skillConfig: fw.config.skills });
  if (!base.totals.attempts) return { progress: base, recommendations: own, skills };
  const recent = (await source.attempts({ reverse: true, limit: 200 })).reverse();
  const { list, practiceStages } = recommend({ manifest: source.manifest, progress: base, recent, now: fw.now(), rules: fw.config.rules, dismissed: source.profile.dismissed });
  return { progress: practiceStages.size ? await source.progress({ practice: practiceStages }) : base, recommendations: mergeRecommendations(own, fw.analyticsOnly ? list.filter((r) => r.kind !== "next") : list), skills };
}

const ACTIONS = {
  stage: ["onLaunchStage", "Open Stage"], exercise: ["onRetryExercise", "Retry Exercise"], tutorial: ["onReplayTutorial", "Replay Tutorial"], continue: ["onContinue", "Continue"]
};
export function recommendationList({ fw, source, dash }, list) {
  const run = (r) => {
    if (!r.action) return null;
    if (r.action.type === "review") return button("Review Mistakes", () => dash.show("review", { category: r.action.category ?? "" }), { kind: "small" });
    const [cb, label] = ACTIONS[r.action.type];
    if (source.readOnly || typeof fw.callbacks[cb] !== "function") return null;
    return button(label, async () => {
      const cur = r.action.type === "continue" ? (await source.progress()).current : null;
      dash.launch(cb, cur ? { levelId: cur.levelId, stageId: cur.stageId } : { ...r.action });
    }, { kind: "small" });
  };
  const canPractice = !source.readOnly && typeof fw.callbacks.onStartPractice === "function";
  const skillItem = (r) => {
    const s = r.stats, facts = [s.category, s.recent === null ? null : `${pct(s.recent)} of last ${s.recentCount}`, `${pct(s.lifetime)} overall`, s.daysSinceSuccess === null ? "No success yet" : s.daysSinceSuccess === 0 ? "Correct today" : `Last correct ${s.daysSinceSuccess} ${s.daysSinceSuccess === 1 ? "day" : "days"} ago`, `${r.activity?.name ?? `${r.exercises} exercises`}, about ${r.estimatedMinutes} min`].filter(Boolean);
    return h("li", null, h("div", { class: "lf-row" },
      h("div", { class: "lf-grow" }, h("strong", null, r.title), " ", h("span", { class: `lf-status lf-priority-${r.priority.toLowerCase()}` }, `${r.priority} Priority`), h("p", null, r.reason), h("div", { class: "lf-meta" }, facts.map((x) => h("span", null, x))),
        r.reasons.length > 1 && h("details", null, h("summary", { class: "lf-help" }, `${r.reasons.length - 1} More ${r.reasons.length === 2 ? "Reason" : "Reasons"}`), h("ul", null, r.reasons.slice(1).map((x) => h("li", { class: "lf-help" }, x.text))))),
      canPractice && button("Start Practice", () => fw.openPracticeSetup({ skillIds: [r.skillId], activityId: r.activityId, source: "recommended", count: r.exercises }), { kind: "small lf-btn-primary", "aria-label": `Start Practice For ${r.skillName}` }),
      !source.readOnly && button("Remind Me Later", () => fw.recommendations.remindLater(r.skillId).then(() => dash.refresh()), { kind: "small", "aria-label": `Remind Me Later About ${r.skillName}` }),
      !source.readOnly && button("Dismiss", () => fw.recommendations.dismiss(r.skillId).then(() => dash.refresh()), { kind: "small", "aria-label": `Dismiss ${r.title}` })));
  };
  return h("ul", { class: "lf-list" }, list.map((r) => r.kind === "sustainment" ? skillItem(r) : h("li", null, h("div", { class: "lf-row" },
    h("div", { class: "lf-grow" }, h("strong", null, r.title), h("p", { class: "lf-help" }, r.why)), run(r),
    !source.readOnly && button("Dismiss", async () => { await fw.profiles.setDismissed(source.id, { ...source.profile.dismissed, [r.id]: fw.now() }); dash.refresh(); }, { kind: "small", "aria-label": `Dismiss ${r.title}` })))));
}
