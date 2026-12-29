import { button, empty, field, h, section, select, stats, table } from "../dom.js";
import { attemptStrip, barList } from "../charts.js";
import { date, dur, int, num, pct, plural } from "../fmt.js";
import { categoryTag } from "./skill-parts.js";
import { analyzeSkills } from "../../analytics/skills.js";

export async function render(ctx) {
  const { fw, source, dash } = ctx, cfg = fw.skills.config, st = (dash.skl ??= { cat: "", sort: "need", open: new Set() });
  const all = analyzeSkills(source.manifest, await source.rollup(), { config: fw.config.skills, now: fw.now() });
  if (!all.length) return empty("This course has not reported any individual skills yet.");
  const rank = (s) => (s.category === cfg.insufficient ? 2 : s.recent), SORT = { need: (a, b) => rank(a) - rank(b), name: (a, b) => a.name.localeCompare(b.name), stale: (a, b) => (b.daysSinceSuccess ?? 1e9) - (a.daysSinceSuccess ?? 1e9) };
  const list = all.filter((s) => !st.cat || s.category.id === st.cat).sort((a, b) => SORT[st.sort](a, b) || a.name.localeCompare(b.name));
  const set = (x) => { Object.assign(st, x); return dash.refresh(); }, canPractice = !source.readOnly && typeof fw.callbacks.onStartPractice === "function";
  const ago = (d) => (d === null ? "Never" : d === 0 ? "Today" : `${plural(d, "day")} ago`), holder = h("div");

  const detail = (s) => h("div", { class: "lf-detail" },
    s.description && h("p", null, s.description),
    h("p", { class: "lf-help" }, { insufficient: `${plural(s.needed, "more result")} needed before this skill can be judged.`, "never-assessed": "Not assessed yet.", inactive: `Not used for ${plural(s.daysSinceAssessed ?? 0, "day")}. The status shown is from the last time it was assessed.`, poor: "Recent results are below the practice level.", active: "Assessed recently, with enough results to judge." }[s.state]),
    s.outcomes.length > 0 && h("div", { class: "lf-row" }, attemptStrip(s.outcomes.map((o) => ({ ts: o.ts, result: o.passed ? "passed" : "failed" })), 40), h("span", { class: "lf-help" }, "Oldest to newest. Tall bars were correct.")),
    s.opportunities > 0 && stats([["Last 5", pct(s.last5), `${s.lastCounts[5]} results`], ["Last 10", pct(s.last10), `${s.lastCounts[10]} results`], ["Last 20", pct(s.last20), `${s.lastCounts[20]} results`], ["First Attempts", pct(s.firstAttempt), plural(s.firstAttemptCount, "exercise")],
      ["Average Error", s.meanError === null ? "—" : `${num(s.meanError)}%`, s.meanAbsoluteError !== null ? `${num(s.meanAbsoluteError, 2)} ${s.unit}`.trim() : null], ["Median Error", s.medianError === null ? "—" : `${num(s.medianError)}%`, s.medianError === null ? "No numerical answers" : "Latest 40 results"],
      ["Consistency", s.consistency.label ?? "—", s.consistency.text], ["Trend", h("span", { class: "lf-textval" }, s.trend.label), s.trend.text], ["Average Time", dur(s.averageMs)], ["Practice And Ungraded", int(s.practiceOpportunities), `of ${int(s.opportunities)}`]]),
    s.levels.length > 1 && barList({ title: "Across Levels", rows: s.levels.map((l) => ({ label: l.label, value: l.accuracy, text: pct(l.accuracy), note: `n=${l.n}`, weak: l.n < cfg.minOpportunities })) }).el,
    canPractice && h("div", null, button("Practice This Skill", () => fw.openPracticeSetup({ skillIds: [s.id] }), { kind: "small" })));
  const draw = () => {
    const rows = list.flatMap((s) => [{ s }, ...(st.open.has(s.id) ? [{ s, detail: true }] : [])]);
    holder.replaceChildren(table([
      { label: "Skill", cell: (r) => (r.detail ? detail(r.s) : h("button", { type: "button", class: "lf-expand", "aria-expanded": st.open.has(r.s.id), "data-toggle": r.s.id, onClick: () => { st.open.has(r.s.id) ? st.open.delete(r.s.id) : st.open.add(r.s.id); draw(); holder.querySelector(`[data-toggle="${CSS.escape(r.s.id)}"]`)?.focus(); } }, r.s.name)) },
      { label: "Status", cell: (r) => [categoryTag(r.s.category, cfg), r.s.inactive && [" ", h("span", { class: "lf-status" }, "Inactive")]] },
      { label: "Recent", num: true, cell: (r) => (r.s.recent === null ? "—" : `${pct(r.s.recent)} (${r.s.recentCount})`) }, { label: "Overall", num: true, cell: (r) => pct(r.s.lifetime) }, { label: "Results", num: true, cell: (r) => int(r.s.opportunities) },
      { label: "Trend", cell: (r) => r.s.trend.label }, { label: "Last Correct", num: true, cell: (r) => (r.s.opportunities ? ago(r.s.daysSinceSuccess) : "—") }
    ], rows, { caption: "Individual Skills" }));
    holder.querySelectorAll(".lf-detail").forEach((d) => { const cell = d.closest("th"), row = cell.parentElement; row.replaceChildren(h("td", { colspan: 7, class: "lf-full lf-detail-cell" }, d)); });
  };
  draw();
  const c = cfg.categories, t = (x) => `${Math.round(x * 100)}%`;
  return h("div", { class: "lf-stack" },
    h("div", { class: "lf-filters" }, field("Status", select([{ value: "", label: "All Skills" }, ...[...c, cfg.insufficient].map((x) => ({ value: x.id, label: x.label }))], st.cat, (v) => set({ cat: v }))), field("Sort By", select([{ value: "need", label: "Lowest Accuracy First" }, { value: "stale", label: "Longest Since Correct" }, { value: "name", label: "Name" }], st.sort, (v) => set({ sort: v })))),
    list.length ? section("Individual Skills", holder) : empty("No skills have this status."),
    h("details", { class: "lf-chart-data" }, h("summary", null, "How Skill Status Works"), h("p", { class: "lf-help" }, `${c.map((x, i) => (i === c.length - 1 ? `${x.label}: below ${t(c[i - 1]?.min ?? 1)}` : `${x.label}: ${t(x.min)} or more`)).join(". ")}. Status uses ${cfg.basis === "lifetime" ? "all results" : `the latest ${cfg.recentWindow} results`}. A skill with fewer than ${cfg.minOpportunities} results shows ${cfg.insufficient.label}. Results that were not assessed are left out.`)));
}
