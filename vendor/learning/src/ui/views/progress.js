import { button, h, section, statusTag, table } from "../dom.js";
import { date, dur, int, pct, plural } from "../fmt.js";
import { recommendationsFor } from "./recommendation-list.js";

export async function render({ source, dash, fw }) {
  const { progress: p } = await recommendationsFor(fw, source);
  const open = (dash.expanded ??= new Set(p.current ? [p.current.levelId] : []));
  const canStage = !source.readOnly && typeof fw.callbacks.onLaunchStage === "function";
  const canLevel = !source.readOnly && typeof fw.callbacks.onLaunchLevel === "function";
  const holder = h("div");

  const toggle = (id, label) => h("button", { type: "button", class: "lf-expand", "aria-expanded": open.has(id), onClick: (e) => {
    open.has(id) ? open.delete(id) : open.add(id);
    draw();
    holder.querySelector(`[data-toggle="${CSS.escape(id)}"]`)?.focus();
  }, "data-toggle": id }, label);

  const review = (kind, id, label) => button("Review", async () => fw.openReview(await fw.reviews[kind](id, { source }), { save: false, readOnly: source.readOnly, buttons: ["export"] }), { kind: "small", "aria-label": `Review ${label}` });
  const rows = () => p.levels.flatMap((l) => [
    { kind: "level", id: l.id, d: l, name: toggle(l.id, `${l.label} — ${l.name}`), parts: `${l.stagesDone} / ${l.stagesTotal}`, review: l.attempts > 0 && review("level", l.id, l.label), launch: canLevel && l.status !== "Locked" && button("Open", () => dash.launch("onLaunchLevel", { levelId: l.id }), { kind: "small", "aria-label": `Open ${l.label}` }) },
    ...(open.has(l.id) ? l.stages.flatMap((s) => [
      { kind: "sub", id: s.id, d: s, name: toggle(s.id, `${s.label} ${s.name}${s.stage.optional ? " (Optional)" : ""}`), parts: `${s.itemsDone} / ${s.itemsTotal}`, review: s.attempts > 0 && review("stage", s.id, `Stage ${s.label}`), launch: canStage && s.status !== "Locked" && button("Open", () => dash.launch("onLaunchStage", { levelId: l.id, stageId: s.id }), { kind: "small", "aria-label": `Open Stage ${s.label}` }) },
      ...(open.has(s.id) ? s.exercises.map((e) => ({ kind: "sub2", d: { ...e, status: e.done ? "Complete" : e.attempts ? "In Progress" : "Available" }, name: e.name, parts: e.done ? "1 / 1" : "0 / 1", launch: e.attempts > 0 && button("History", () => dash.show("attempts", { exerciseId: e.id }), { kind: "small", "aria-label": `History For ${e.name}` }) })) : [])
    ]) : [])
  ]);
  const draw = () => holder.replaceChildren(table([
    { label: "Level", cell: (r) => r.name }, { label: "Status", cell: (r) => statusTag(r.d.status) },
    { label: "Completed", num: true, cell: (r) => r.parts }, { label: "Success", num: true, cell: (r) => pct(r.d.successRate) },
    { label: "First Attempt", num: true, cell: (r) => pct(r.d.firstRate) }, { label: "Attempts", num: true, cell: (r) => int(r.d.attempts) },
    { label: "Time", num: true, cell: (r) => (r.d.timeMs ? dur(r.d.timeMs) : "—") }, { label: "Last Attempt", num: true, cell: (r) => date(r.d.lastTs) },
    { label: "", cell: (r) => h("span", { class: "lf-nowrap" }, r.launch, " ", r.review) }
  ], rows(), { caption: "Progress By Level", rowProps: (r) => ({ class: r.kind === "level" ? null : `lf-${r.kind}` }) }));
  draw();
  return h("div", { class: "lf-stack" },
    section("Progress By Level", holder,
      h("p", { class: "lf-help" }, p.hostOwned ? "Completion comes from the course application. Time is the time spent on submitted attempts." : "Levels count completed stages. Stages count required exercises and tutorials. Time is the time spent on submitted attempts.")),
    p.orphans.length > 0 && section("Earlier Course Content", h("p", { class: "lf-help" }, `${plural(p.orphans.length, "exercise")} from an earlier version of this course, with ${plural(p.orphans.reduce((n, u) => n + u.n, 0), "attempt")}. These records are kept but do not count toward completion.`)));
}
