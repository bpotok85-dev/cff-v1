import { button, empty, field, h, section, select, statusTag, table } from "../dom.js";
import { attemptStrip } from "../charts.js";
import { answer, dateTime, dur, int, num } from "../fmt.js";
import { levelOptions, periodFilter, stageOptions } from "./shared.js";
import { resolvePeriod } from "../../analytics/periods.js";
import { dialog } from "../overlay.js";

const PAGE = 50;

export async function render(ctx) {
  const { source, dash, fw, params } = ctx, m = source.manifest;
  const st = (dash.hist ??= { period: "all", level: "", stage: "", exercise: "", result: "", kind: "course", page: 0 });
  if (params.exerciseId) { const r = m.resolve(params); Object.assign(st, { exercise: params.exerciseId, stage: r.stage?.id ?? "", level: r.level?.id ?? "", page: 0, result: "", period: "all", kind: "course" }); dash.params = {}; }
  const set = (x) => { Object.assign(st, { page: 0 }, x); return dash.refresh(); };
  const sessions = st.period.includes("session") ? await source.sessions() : [];
  const range = resolvePeriod(st.period, { ...st, now: fw.now(), sessions, currentSessionId: source.readOnly ? null : fw.session.current?.id });
  const stageIds = st.stage ? new Set([st.stage, ...(m.stage(st.stage)?.previousIds ?? [])]) : null;
  const filter = (st.level && !st.stage) || range.sessionId || stageIds?.size > 1
    ? (a) => (!range.sessionId || a.sessionId === range.sessionId) && (!st.level || m.resolve(a).level?.id === st.level) && (!stageIds || stageIds.has(a.stageId)) : undefined;
  // One extra row tells us whether another page exists without counting everything.
  const practice = st.kind === "practice";
  const rows = range.empty ? [] : await source[practice ? "practiceAttempts" : "attempts"]({ from: range.from, to: range.to, result: st.result || undefined, stageId: stageIds?.size === 1 ? st.stage : undefined, exerciseId: st.exercise || undefined, filter: practice ? (a) => !range.sessionId || a.sessionId === range.sessionId : filter, reverse: true, offset: st.page * PAGE, limit: PAGE + 1 });
  const more = rows.length > PAGE;
  const page = rows.slice(0, PAGE);
  const strip = st.exercise ? await source.attempts({ exerciseId: st.exercise }) : [];

  return h("div", { class: "lf-stack" },
    h("div", { class: "lf-filters" }, periodFilter(st, set),
      field("Type", select([{ value: "course", label: "Course" }, { value: "practice", label: "Practice" }], st.kind, (v) => set({ kind: v, level: "", stage: "", exercise: "" }))),
      !practice && field("Level", select(levelOptions(m), st.level, (v) => set({ level: v, stage: "", exercise: "" }))),
      !practice && field("Stage", select(stageOptions(m, st.level), st.stage, (v) => set({ stage: v, exercise: "" }))),
      st.stage && field("Exercise", select([{ value: "", label: "All Exercises" }, ...(m.stage(st.stage)?.exercises ?? []).map((e) => ({ value: e.id, label: e.name }))], st.exercise, (v) => set({ exercise: v }))),
      field("Result", select([{ value: "", label: "All Results" }, { value: "passed", label: "Passed" }, { value: "failed", label: "Failed" }, { value: "ungraded", label: "Ungraded" }], st.result, (v) => set({ result: v })))),
    strip.length > 0 && h("div", { class: "lf-row" }, h("strong", null, m.exercise(st.exercise)?.name), attemptStrip(strip), h("span", { class: "lf-help" }, "Oldest to newest. Tall bars passed.")),
    section("Attempt History", page.length ? table([
      { label: "Date", cell: (a) => dateTime(a.ts) },
      { label: "Stage", cell: (a) => m.names(a).stage }, { label: "Exercise", cell: (a) => m.names(a).exercise },
      { label: "Skills", num: true, cell: (a) => { const j = (a.skills ?? []).filter((x) => typeof x.passed === "boolean"); return j.length ? `${j.filter((x) => x.passed).length} / ${j.length}` : "—"; } },
      !practice && { label: "Try", num: true, cell: (a) => int(a.attemptNumber) },
      { label: "Result", cell: (a) => statusTag(a.result === "passed" ? "Passed" : a.result === "failed" ? "Failed" : "Ungraded") },
      { label: "Answer", cell: (a) => h("span", { class: "lf-clip" }, answer(a.submittedValue)) }, { label: "Time", num: true, cell: (a) => dur(a.durationMs) },
      { label: "", cell: (a) => button("Details", () => attemptDetails(ctx, a), { kind: "small", "aria-label": `Details For ${m.names(a).exercise}, ${dateTime(a.ts)}` }) }
    ].filter(Boolean), page, { caption: "Attempt History" }) : empty(range.invalid ?? "No attempts match these filters."),
    (st.page > 0 || more) && h("div", { class: "lf-row" }, button("Newer", () => set({ page: st.page - 1 }), { disabled: st.page === 0 }), h("span", { class: "lf-num" }, `Page ${st.page + 1}`), button("Older", () => set({ page: st.page + 1 }), { disabled: !more }))));
}

export function attemptDetails({ source, fw, dash }, a) {
  const n = source.manifest.names(a);
  const rows = [
    ["Date", dateTime(a.ts)], ["Level", n.level], ["Stage", n.stage], ["Attempt", int(a.attemptNumber)], ["Result", a.result], ["Submitted", answer(a.submittedValue)], ["Expected", answer(a.expectedValue)],
    ["Absolute Error", a.absoluteError === undefined ? null : `${num(a.absoluteError, 3)} ${a.unit ?? ""}`], ["Percentage Error", a.percentageError === undefined ? null : `${num(a.percentageError, 1)}%`],
    ["Score", a.score === undefined ? null : `${num(a.score, 2)}${a.maxScore ? ` / ${num(a.maxScore, 2)}` : ""}`], ["Time", dur(a.durationMs)], ["Hints", a.hintsUsed ? int(a.hintsUsed) : null], ["Assistance", a.assistanceLevel],
    ["Error Categories", a.errorCategories?.map((c) => source.manifest.errorCategoryLabel(c)).join(", ")], ["Feedback", a.feedback], ["Course Version", a.courseVersion]
  ].filter((r) => r[1] !== null && r[1] !== undefined && r[1] !== "—" && r[1] !== "");
  const retry = !source.readOnly && typeof fw.callbacks.onRetryExercise === "function" && source.manifest.exercise(a.exerciseId);
  dialog(fw, {
    title: n.exercise,
    body: h("table", { class: "lf-table lf-plain" }, h("tbody", null, rows.map(([k, v]) => h("tr", null, h("th", { scope: "row" }, k), h("td", null, v))), (a.skills ?? []).map((x) => h("tr", null, h("th", { scope: "row" }, source.manifest.skillName(x.id)), h("td", null, x.passed === null ? "Not assessed" : x.passed ? "Correct" : "Not correct", x.submittedValue !== undefined && ` (${answer(x.submittedValue)}${x.expectedValue !== undefined ? `, expected ${answer(x.expectedValue)}` : ""})`))))),
    actions: [{ label: "Close", run: (l) => l.close() }, { label: "Open Review", run: (l) => { l.close(); fw.reviews.attempt(a, { source }).then((r) => fw.openReview(r, { save: false, readOnly: source.readOnly, buttons: ["export"] })); } }, ...(retry ? [{ label: "Retry Exercise", kind: "primary", run: (l) => { l.close(); dash.launch("onRetryExercise", { levelId: a.levelId, stageId: a.stageId, exerciseId: a.exerciseId }); } }] : [])]
  });
}
