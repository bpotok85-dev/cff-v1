import { button, empty, field, h, input, section, select, statusTag } from "../dom.js";
import { barList } from "../charts.js";
import { answer, date, dateTime, int, plural } from "../fmt.js";
import { levelOptions, periodFilter, stageOptions } from "./shared.js";
import { attemptsIn, resolvePeriod } from "../../analytics/periods.js";
import { categoryBreakdown, groupErrors } from "../../analytics/errors.js";

const PAGE = 20;

export async function render(ctx) {
  const { source, dash, fw, params } = ctx, m = source.manifest;
  const st = (dash.rev ??= { period: "all", level: "", stage: "", category: "", show: "open", group: true, limit: PAGE, open: new Set() });
  if (params.category !== undefined) { Object.assign(st, { category: params.category, level: "", stage: "", show: "open", limit: PAGE }); dash.params = {}; }
  const set = (x) => { Object.assign(st, { limit: PAGE }, x); return dash.refresh(); };
  const sessions = st.period.includes("session") ? await source.sessions() : [];
  const range = resolvePeriod(st.period, { ...st, now: fw.now(), sessions, currentSessionId: source.readOnly ? null : fw.session.current?.id });
  const [failed, states] = await Promise.all([attemptsIn(source, range, { result: "failed" }), source.errorStates()]);
  const reviewed = (a) => !!states.get(a.id)?.reviewed;
  const scoped = failed.filter((a) => { const r = m.resolve(a); return (!st.level || r.level?.id === st.level) && (!st.stage || r.stage?.id === st.stage); });
  const cats = categoryBreakdown(scoped, m);
  const list = scoped.filter((a) => (!st.category || (a.errorCategories ?? ["null"]).includes(st.category)) && (st.show === "all" || (st.show === "open") !== reviewed(a)));
  const groups = groupErrors(list, m);
  const openCount = scoped.filter((a) => !reviewed(a)).length;
  const canRetry = !source.readOnly && typeof fw.callbacks.onRetryExercise === "function";

  const act = async (ids, patch) => { await source.setErrorState([].concat(ids), patch); await dash.refresh(); };
  const mark = (list) => {
    if (source.readOnly) return null;
    const done = list.every(reviewed), ids = list.map((a) => a.id);
    return button(done ? "Reopen" : list.length > 1 ? "Mark All Reviewed" : "Mark Reviewed", () => act(ids, done ? { reviewed: false, reviewedAt: null } : { reviewed: true, reviewedAt: fw.now() }), { kind: "small" });
  };
  const retry = (a) => canRetry && m.exercise(a.exerciseId) && button("Retry Exercise", () => dash.launch("onRetryExercise", { levelId: a.levelId, stageId: a.stageId, exerciseId: a.exerciseId }), { kind: "small" });
  const note = (a) => {
    const text = states.get(a.id)?.note ?? "";
    if (source.readOnly) return text && h("p", { class: "lf-pre" }, `Student note: ${text}`);
    const box = h("textarea", { class: "lf-input", value: text, maxlength: 2000, "aria-label": `Personal Note For ${m.names(a).exercise}`, placeholder: "What would you do differently next time?" });
    const save = button("Save Note", async () => { await source.setErrorState(a.id, { note: box.value.trim() }); save.textContent = "Saved"; setTimeout(() => { save.textContent = "Save Note"; }, 1500); }, { kind: "small" });
    return h("details", { open: !!text }, h("summary", { class: "lf-help" }, text ? "Personal Note" : "Add A Personal Note"), h("div", { class: "lf-stack", style: { gap: "6px", "margin-top": "6px" } }, box, h("div", null, save)));
  };
  const one = (a) => {
    const n = m.names(a);
    return h("li", null,
      h("div", { class: "lf-row" }, h("strong", { class: "lf-grow" }, n.exercise), statusTag(reviewed(a) ? "Reviewed" : "Needs Review"), retry(a), mark([a])),
      h("div", { class: "lf-compare" }, h("div", null, h("span", null, "You Answered"), h("b", null, answer(a.submittedValue))), a.expectedValue !== undefined && h("div", null, h("span", null, "Expected"), h("b", null, answer(a.expectedValue)))),
      a.feedback && h("p", null, a.feedback),
      h("div", { class: "lf-meta" }, h("span", null, dateTime(a.ts)), h("span", null, `${n.levelShort}, stage ${n.stage}`), h("span", null, `Attempt ${int(a.attemptNumber)}`), h("span", null, a.errorCategories?.map((c) => m.errorCategoryLabel(c)).join(", ") ?? "Unclassified")),
      note(a));
  };
  const groupItem = (g) => {
    if (g.count === 1) return one(g.attempts[0]);
    const id = g.key, latest = g.attempts.at(-1);
    const box = h("details", { open: st.open.has(id) }, h("summary", { class: "lf-help" }, `Show ${g.count} Attempts`));
    const fill = () => { if (box.children.length === 1) box.append(h("ul", { class: "lf-list", style: { "padding-left": "14px" } }, g.attempts.slice(-20).reverse().map(one))); };
    if (box.open) fill();
    box.addEventListener("toggle", () => { box.open ? (st.open.add(id), fill()) : st.open.delete(id); });
    return h("li", null,
      h("div", { class: "lf-row" }, h("div", { class: "lf-grow" }, h("strong", null, `${m.errorCategoryLabel(g.category)}: ${g.patternLabel}`), " ", h("span", { class: "lf-num" }, `×${g.count}`)), retry(latest), mark(g.attempts)),
      h("div", { class: "lf-meta" }, h("span", null, m.names(latest).stage), h("span", null, g.exerciseIds.length > 1 ? plural(g.exerciseIds.length, "exercise") : m.names(latest).exercise), h("span", null, `Last on ${date(g.lastTs)}`)), box);
  };
  const items = st.group ? groups : list.slice().reverse();

  return h("div", { class: "lf-stack" },
    section("Mistakes",
      h("p", null, failed.length ? `${plural(openCount, "mistake")} to review out of ${int(scoped.length)}. Reviewing a mistake does not change your attempt history.` : "No unsuccessful attempts in this period."),
      h("div", { class: "lf-filters" }, periodFilter(st, set),
        field("Level", select(levelOptions(m), st.level, (v) => set({ level: v, stage: "" }))), field("Stage", select(stageOptions(m, st.level), st.stage, (v) => set({ stage: v }))),
        field("Error Category", select([{ value: "", label: "All Categories" }, ...cats.filter((c) => c.id).map((c) => ({ value: c.id, label: `${c.label} (${c.count})` })), ...(st.category && !cats.some((c) => c.id === st.category) ? [{ value: st.category, label: m.errorCategoryLabel(st.category) }] : [])], st.category, (v) => set({ category: v }))),
        field("Show", select([{ value: "open", label: "Needs Review" }, { value: "reviewed", label: "Reviewed" }, { value: "all", label: "All" }], st.show, (v) => set({ show: v }))),
        h("label", { class: "lf-check" }, h("input", { type: "checkbox", checked: st.group, onChange: (e) => set({ group: e.target.checked }) }), "Group Similar")),
      items.length ? h("ul", { class: "lf-list" }, items.slice(0, st.limit).map((x) => (st.group ? groupItem(x) : one(x)))) : empty(failed.length ? "Nothing matches these filters." : "Mistakes appear here so you can come back to them."),
      items.length > st.limit && button(`Show More (${items.length - st.limit} Left)`, () => { st.limit += PAGE; dash.refresh(); })),
    cats.length > 0 && ctx.chart(barList({ title: "Mistakes By Category", max: cats[0].count, rows: cats.map((c) => ({ label: c.label, value: c.count, text: int(c.count), note: date(c.lastTs).replace(/, \d+$/, "") })), note: "The date shows when each category last occurred." })));
}
