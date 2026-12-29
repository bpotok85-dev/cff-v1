import { button, h, stats, table } from "./dom.js";
import { dialog, toast } from "./overlay.js";
import { pct, plural } from "./fmt.js";

/** Chooses skills and length, then starts. Resolves with the session, or null if cancelled. */
export async function openPracticeSetup(fw, { skillIds = [], source = "manual", activityId, count } = {}) {
  const skills = await fw.skills.list(), chosen = new Set(skillIds), counts = fw.practice.counts;
  let n = counts.includes(count) ? count : counts.includes(fw.recommendations.config.defaultCount) ? fw.recommendations.config.defaultCount : counts[0];
  const open = fw.practice.current;
  return new Promise((resolve) => {
    const check = (s) => h("label", { class: "lf-check" }, h("input", { type: "checkbox", checked: chosen.has(s.id), onChange: (e) => { e.target.checked ? chosen.add(s.id) : chosen.delete(s.id); sync(); } }), h("span", null, s.name, " ", h("span", { class: "lf-help" }, s.opportunities ? `${s.category.label}${s.recent === null ? "" : `, ${pct(s.recent)} recently`}` : "Not assessed yet")));
    const layer = dialog(fw, {
      title: skillIds.length === 1 ? `Practice ${fw.manifest.skillName(skillIds[0])}` : "Choose Practice",
      body: [open && h("div", { class: "lf-notice lf-notice-warn" }, `Starting ends the unfinished session (${open.done} of ${open.target} done). Its results are kept.`),
        skills.length > 0 ? h("fieldset", { class: "lf-plainset" }, h("legend", { class: "lf-label" }, "Skills"), h("div", { class: "lf-checks" }, skills.map(check))) : h("p", null, "This course has not named any skills yet."),
        h("fieldset", { class: "lf-plainset" }, h("legend", { class: "lf-label" }, "Number Of Exercises"), h("div", { class: "lf-row" }, counts.map((c) => h("label", { class: "lf-check" }, h("input", { type: "radio", name: "lf-count", value: c, checked: c === n, onChange: () => { n = c; } }), String(c))))),
        h("p", { class: "lf-help" }, "Practice does not change course progress or grades.")],
      actions: [{ label: "Cancel", run: (l) => l.close(null) }, { label: "Start Practice", kind: "primary", run: async (l) => {
        const same = skillIds.length === chosen.size && skillIds.every((x) => chosen.has(x));
        try {
          // Close every framework screen first: the host takes over from here.
          l.close("go"); fw.dashboard.close();
          resolve(await fw.practice.start({ skillIds: [...chosen], count: n, source: same ? source : "manual", activityId: same ? activityId : undefined, replace: true }));
        } catch (e) { toast(fw, e.message, "error"); resolve(null); }
      } }],
      onClose: (r) => { if (r !== "go") resolve(null); }
    });
    const go = layer.actions.lastElementChild, sync = () => { go.disabled = !chosen.size; };
    sync();
  });
}

export function practiceSummaryBody(sum) {
  const ch = (s) => (s.change === null ? "—" : `${s.change > 0 ? "+" : s.change < 0 ? "−" : ""}${Math.abs(Math.round(s.change * 100))} pts`);
  return [
    h("p", null, sum.text.join(" ")),
    stats([["Before Practice", pct(sum.before), plural(sum.beforeCount, "recent result")], ["During Practice", pct(sum.during), plural(sum.duringCount, "result")], ["Change", ch(sum), sum.comparable ? null : "Too few earlier results"], ["Exercises", `${sum.session.done} / ${sum.session.target}`]]),
    table([{ label: "Skill", cell: (s) => s.name }, { label: "Before", num: true, cell: (s) => (s.beforeCount ? pct(s.before) : "—") }, { label: "During", num: true, cell: (s) => (s.duringCount ? `${pct(s.during)} (${s.duringCount})` : "—") }, { label: "Change", num: true, cell: ch }], sum.skills, { caption: "Practice Results By Skill", className: "lf-plain" })
  ];
}
export function openPracticeSummary(fw, sum) {
  return new Promise((resolve) => dialog(fw, {
    title: "Practice Summary", wide: true, body: practiceSummaryBody(sum),
    actions: [sum.furtherPractice && typeof fw.callbacks.onStartPractice === "function" && { label: "Practice Again", run: (l) => { l.close("again"); openPracticeSetup(fw, { skillIds: sum.weaknesses.map((w) => w.id) }); } }, { label: "Done", kind: "primary", run: (l) => l.close("done") }].filter(Boolean), onClose: resolve
  }));
}
