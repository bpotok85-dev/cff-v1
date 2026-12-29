import { button, empty, h, progressBar, section, stats, statusTag, table } from "../dom.js";
import { barList } from "../charts.js";
import { categoryTag } from "./skill-parts.js";
import { answer, dateShort, dateTime, dur, int, pct, plural } from "../fmt.js";
import { recommendationsFor, recommendationList } from "./recommendation-list.js";

export async function render(ctx) {
  const { source, dash, fw } = ctx;
  const { progress: p, recommendations, skills } = await recommendationsFor(fw, source);
  const recent = await source.attempts({ reverse: true, limit: 6 });
  const cur = p.current;
  const canLaunch = !source.readOnly && typeof fw.callbacks.onContinue === "function";
  const judged = skills.filter((s) => s.opportunities), cfg = fw.skills.config, limit = fw.recommendations.config.dashboardLimit;
  const counts = [...cfg.categories, cfg.insufficient].map((c) => ({ c, n: judged.filter((s) => s.category.id === c.id).length })).filter((x) => x.n);
  const lowest = judged.filter((s) => s.category !== cfg.insufficient).sort((a, b) => a.recent - b.recent).slice(0, 5);
  const next = p.completed ? "Course complete." : cur ? `${cur.level.label}: ${cur.level.name}. Stage ${cur.stage.label}, ${cur.stage.name}.` : "No open stage.";

  return h("div", { class: "lf-stack" },
    h("div", { class: "lf-panel lf-hero" },
      h("div", null,
        h("div", { class: "lf-row" }, h("span", { class: "lf-hero-pct" }, pct(p.percent)), h("span", null, "Course Completion", h("span", { class: "lf-help", style: { display: "block" } }, `${int(p.reqDone)} of ${int(p.reqTotal)} ${p.hostOwned ? "stages" : "required items"}`))),
        progressBar(p.percent, "Course Completion"),
        h("p", { class: "lf-help", style: { "margin-top": "8px" } }, next)),
      canLaunch && cur && button("Continue Learning", () => dash.launch("onContinue", { levelId: cur.levelId, stageId: cur.stageId }), { kind: "primary lf-btn-large" })),
    stats([
      ["Levels Completed", `${p.levelsDone} / ${p.levelsTotal}`], ["Stages Completed", `${p.stagesDone} / ${p.stagesTotal}`], ["Exercises Completed", `${p.exercisesDone} / ${p.exercisesTotal}`],
      ["Success Rate", pct(p.successRate), p.totals.attempts ? plural(p.totals.attempts, "attempt") : "No attempts yet"],
      ["First-Attempt Success", pct(p.firstRate), p.firstCount ? plural(p.firstCount, "exercise") : null],
      ["Active Learning Time", dur(p.time.activeMs), p.time.activeMs ? `${dur(p.time.exerciseMs)} exercises, ${dur(p.time.reviewMs)} review` : null],
      ["Sessions", int(p.sessions)], ["Most Recent Activity", h("span", { style: { "font-size": "14px" } }, p.lastTs ? dateTime(p.lastTs) : "None")]
    ], "lf-stats-4"),
    recommendations.length > 0 && section("Priority Recommendations", recommendationList(ctx, recommendations.slice(0, limit)),
      recommendations.length > limit && button(`Show All ${recommendations.length}`, () => dash.show("sustainment"), { kind: "small" })),
    h("div", { class: "lf-cols" },
      section("Recent Attempts", recent.length ? table([
        { label: "Exercise", cell: (a) => source.manifest.names(a).exercise },
        { label: "Result", cell: (a) => statusTag(a.result === "passed" ? "Passed" : a.result === "failed" ? "Failed" : "Ungraded") },
        { label: "Answer", cell: (a) => h("span", { class: "lf-clip" }, answer(a.submittedValue)) },
        { label: "Date", num: true, cell: (a) => dateShort(a.ts) }
      ], recent, { caption: "Recent Attempts" }) : empty("Attempts appear here after the first exercise.")),
      section("Skills", judged.length ? [h("div", { class: "lf-row" }, counts.map(({ c, n }) => h("span", null, categoryTag(c, cfg), " ", h("span", { class: "lf-num" }, n)))),
        lowest.length > 0 && ctx.chart(barList({ title: "Lowest Recent Accuracy", rows: lowest.map((s) => ({ label: s.name, value: s.recent, text: pct(s.recent), note: `n=${s.recentCount}` })) })), button("View All Skills", () => dash.show("skills"), { kind: "small" })] : empty("Skill results appear here once exercises assess them."))));
}
