import { button, empty, h, section, table } from "../dom.js";
import { dialog } from "../overlay.js";
import { dateTime, pct, plural } from "../fmt.js";
import { recommendationsFor, recommendationList } from "./recommendation-list.js";
import { practiceSummaryBody } from "../practice-dialogs.js";

export async function render(ctx) {
  const { fw, source, dash } = ctx, can = !source.readOnly && typeof fw.callbacks.onStartPractice === "function", open = source.readOnly ? null : fw.practice.current;
  const [{ recommendations: recs }, sessions, states] = [await recommendationsFor(fw, source), await source.practiceSessions({ limit: 50 }), await source.recommendationStates()];
  const now = fw.now(), held = Object.values(states).filter((s) => (s.status === "dismissed" || s.status === "snoozed") && s.until > now).length;
  const names = (s) => s.skillIds.map((id) => source.manifest.skillName(id)).join(", "), done = sessions.filter((s) => s.status === "completed" || s.status === "ended");
  return h("div", { class: "lf-stack" },
    open && h("div", { class: "lf-panel lf-row" }, h("div", { class: "lf-grow" }, h("strong", null, `Unfinished Practice: ${names(open)}`), h("p", { class: "lf-help" }, `${open.done} of ${open.target} exercises done. Started ${dateTime(open.createdAt)}.`)),
      can && button("Resume Practice", async () => { dash.close(); await fw.practice.resume(); }, { kind: "primary" }), button("End Practice", async () => { await fw.practice.end(); dash.refresh(); })),
    section("Recommended", recs.length ? recommendationList(ctx, recs) : empty("Nothing needs attention right now. Recommendations appear when there are enough results to support them."),
      held > 0 && !source.readOnly && button(`Show ${plural(held, "Hidden Recommendation")}`, async () => { await fw.recommendations.restoreAll(); dash.refresh(); }, { kind: "small" })),
    can && section("Choose Your Own", h("div", { class: "lf-row" }, h("p", { class: "lf-help lf-grow" }, "Pick any skills and a short set of exercises. Practice never changes course progress or grades."), button("Choose Practice", () => fw.openPracticeSetup()))),
    section("Practice History", done.length ? table([
      { label: "Date", cell: (s) => dateTime(s.endedAt ?? s.createdAt) }, { label: "Skills", cell: names }, { label: "Exercises", num: true, cell: (s) => `${s.done} / ${s.target}` },
      { label: "Before", num: true, cell: (s) => pct(fw.practice.summarize(s).before) }, { label: "During", num: true, cell: (s) => pct(fw.practice.summarize(s).during) }, { label: "Type", cell: (s) => (s.source === "recommended" ? "Recommended" : "Own Choice") },
      { label: "", cell: (s) => button("Summary", () => dialog(fw, { title: "Practice Summary", wide: true, body: practiceSummaryBody(fw.practice.summarize(s)), actions: [{ label: "Close", kind: "primary", run: (l) => l.close() }] }), { kind: "small", "aria-label": `Summary For ${dateTime(s.createdAt)}` }) }
    ], done, { caption: "Practice History" }) : empty("Finished practice sessions appear here.")));
}
