import { button, download, field, h, nextId, select, table } from "./dom.js";
import { openLayer } from "./overlay.js";
import { barList, columnChart, lineChart } from "./charts.js";
import { date, dateShort, dateTime, dur, int, num, pct, plural } from "./fmt.js";
import { classOverview, distribution } from "../analytics/class.js";
import { individualReportData } from "../analytics/report-data.js";
import { rolling } from "../analytics/stats.js";
import { dayKey } from "../core/util.js";

const PAPER = { letter: { label: "US Letter", css: "letter" }, a4: { label: "A4", css: "A4" } };

/**
 * Report preview at true paper width, with print, CSV and JSON. The preview is what
 * prints: the page margins equal the preview's padding.
 */
export function openReport(fw, { title, build, exportCSV, exportJSON, notes, onNotes }) {
  const st = { paper: fw.prefs.get("paper", /^(en-US|en-CA|es-MX|fil|en-PH)/.test(globalThis.navigator?.language ?? "") ? "letter" : "a4"), signature: false, notes: notes ?? "" };
  const id = nextId("lf-t"), sheet = h("div", { class: "lf-paper" }), pageStyle = document.createElement("style");
  let charts = [], ticket = 0;
  const setPaper = () => {
    sheet.dataset.paper = st.paper;
    pageStyle.textContent = `@page { size: ${PAPER[st.paper].css} portrait; margin: 14mm 15mm 16mm; @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 9pt sans-serif; } }`;
  };
  const draw = async () => {
    const mine = ++ticket;
    const next = [];
    const el = await build({ ...st, chart: (c) => { next.push(c); return c.el; } });
    if (mine !== ticket) { next.forEach((c) => c.destroy()); return; }
    charts.forEach((c) => c.destroy());
    charts = next;
    sheet.replaceChildren(el);
  };
  const area = h("textarea", { class: "lf-input", value: st.notes, maxlength: 4000, onInput: (e) => { st.notes = e.target.value; clearTimeout(area.t); area.t = setTimeout(draw, 300); }, onChange: (e) => onNotes?.(e.target.value) });
  const bar = h("div", { class: "lf-report-bar" },
    h("div", { class: "lf-top" }, h("h2", { id }, title), button("Print Or Save As PDF", async () => { clearTimeout(area.t); await draw(); window.print(); }, { kind: "primary" }), exportCSV && button("Export CSV", exportCSV), exportJSON && button("Export JSON", exportJSON), button("Close", () => layer.close())),
    h("div", { class: "lf-filters lf-report-options" }, field("Paper", select(Object.entries(PAPER).map(([value, p]) => ({ value, label: p.label })), st.paper, (v) => { st.paper = v; fw.prefs.set("paper", v); setPaper(); draw(); })),
      h("label", { class: "lf-check" }, h("input", { type: "checkbox", onChange: (e) => { st.signature = e.target.checked; draw(); } }), "Signature Lines"),
      h("div", { class: "lf-field lf-report-notes" }, h("label", { for: (area.id = nextId("lf-n")) }, "Instructor Notes"), area)));
  document.head.append(pageStyle);
  document.documentElement.classList.add("lf-printing");
  setPaper();
  const layer = openLayer(fw, [bar, h("div", { class: "lf-paper-area", tabindex: "0", role: "group", "aria-label": "Report Preview" }, sheet)], { labelledby: id, className: "lf-report-layer", onClose: () => { ticket++; clearTimeout(area.t); charts.forEach((c) => c.destroy()); pageStyle.remove(); document.documentElement.classList.remove("lf-printing"); } });
  const ready = draw();
  return { layer, ready };
}

// ---- Shared pieces ----
const part = (title, ...kids) => h("section", { class: "lf-rep-part" }, h("h2", null, title), kids);
const facts = (rows) => h("dl", { class: "lf-rep-facts" }, rows.filter((r) => r[1] !== "" && r[1] !== null && r[1] !== undefined).map(([k, v]) => h("div", null, h("dt", null, k), h("dd", null, v))));
const plain = (cols, rows, caption) => table(cols, rows, { className: "lf-plain", caption });
const head = (title, sub, demo) => h("header", { class: "lf-rep-head" }, h("h1", null, title), h("p", null, sub), demo && h("p", { class: "lf-rep-demo" }, "Demonstration Data. These records are invented."));
const notesBlock = (text) => part("Instructor Notes", text ? h("p", { class: "lf-pre" }, text) : h("div", { class: "lf-rep-lines", "aria-label": "Blank Lines For Notes" }, h("i"), h("i"), h("i")));
const signatures = (names) => h("div", { class: "lf-rep-sign" }, names.map((n) => h("div", null, h("span", null, n))));

export async function openIndividualReport(fw, source, opts = {}) {
  const data = await individualReportData(fw, source, opts);
  const file = `${(data.student.displayName || "student").replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}-report-${dayKey(fw.now())}`;
  return openReport(fw, {
    title: `Report: ${data.student.displayName}`, notes: opts.notes, onNotes: opts.onNotes, build: (o) => individualReport(data, o), exportCSV: opts.exportCSV,
    exportJSON: () => download(`${file}.json`, JSON.stringify({ format: "learning-report", formatVersion: "1.0", ...data }, null, 2))
  });
}

export function individualReport(d, { chart, signature, notes }) {
  const g = d.performance, W = 10, vals = rolling(d.outcomes.map((o) => (o.passed ? 1 : 0)), W);
  const area = (list, none) => (list.length ? h("ul", null, list.map((x) => h("li", null, `${x.what}: ${pct(x.successRate)} success over ${plural(x.attempts, "attempt")}.`))) : h("p", null, none));
  return h("article", { class: "lf-report", lang: "en" },
    head("Student Progress Report", `${d.course.title}, course version ${d.course.version}`, d.demo),
    facts([["Student", d.student.displayName], ["Identifier", d.student.studentId], ["Class", d.student.group], ["Organization", d.student.organization], ["Instructor", d.student.instructor], ["Reporting Period", `${d.period.label}${d.period.from ? ` (${date(d.period.from)} to ${date(d.period.to)})` : ""}`], ["Report Date", date(d.generatedAt)], ["Last Activity", dateTime(d.lastTs)]]),
    part("Course Completion", h("p", { class: "lf-rep-big" }, pct(d.completion.percent), h("span", null, ` of required work complete. Currently at ${d.completion.current}.`)), h("div", { class: "lf-rep-bar", "aria-hidden": "true" }, h("i", { style: { width: `${d.completion.percent * 100}%` } })),
      facts([["Levels", `${d.completion.levels} of ${d.completion.levelsTotal}`], ["Stages", `${d.completion.stages} of ${d.completion.stagesTotal}`], ["Exercises", `${d.completion.exercises} of ${d.completion.exercisesTotal}`], ["Learning Time", dur(d.activeMs)], ["Sessions", int(d.sessions)]])),
    part("Performance In This Period", facts([["Success Rate", pct(g.successRate)], ["First-Attempt Success", pct(g.firstAttemptRate)], ["Attempts", int(g.totalAttempts)], ["Attempts Per Success", num(g.attemptsPerSuccess)], ["Median Time", dur(g.medianTimeMs)], ["Attempts With Hints", pct(g.hintDependency)], ["Abandoned", int(g.abandoned)], ...(d.numerical ? [["Mean Percentage Error", d.numerical.meanPercentageError === null ? "—" : `${num(d.numerical.meanPercentageError)}%`]] : [])])),
    part("Performance By Level", plain([{ label: "Level", cell: (l) => `${l.label} — ${l.name}` }, { label: "Status", cell: (l) => l.status }, { label: "Stages", num: true, cell: (l) => `${l.stagesDone} / ${l.stagesTotal}` }, { label: "Success", num: true, cell: (l) => pct(l.successRate) }, { label: "First Attempt", num: true, cell: (l) => pct(l.firstRate) }, { label: "Attempts", num: true, cell: (l) => int(l.attempts) }], d.levels, "Performance By Level")),
    d.skills?.length > 0 && part("Individual Skills", plain([{ label: "Skill", cell: (x) => x.name }, { label: "Status", cell: (x) => x.category }, { label: "Recent", num: true, cell: (x) => `${pct(x.recent)} (${x.recentCount})` }, { label: "Overall", num: true, cell: (x) => pct(x.lifetime) }, { label: "First Attempt", num: true, cell: (x) => pct(x.firstAttempt) }, { label: "Results", num: true, cell: (x) => int(x.opportunities) }, { label: "Trend", cell: (x) => x.trend }, { label: "Last Correct", num: true, cell: (x) => dateShort(x.lastSuccessAt) }], d.skills, "Individual Skills"), h("p", null, `All time, including practice. Practice sessions completed: ${int(d.practiceSessions)}.`)),
    h("div", { class: "lf-rep-two" }, part("Strengths", area(d.strengths, `No category or stage has both ${d.minimumSample} attempts and 80% success yet.`)), part("Areas To Improve", area(d.improve, `No category or stage with ${d.minimumSample} or more attempts is below 60%.`))),
    part("Common Errors", d.errors.length ? plain([{ label: "Category", cell: (e) => e.label }, { label: "Count", num: true, cell: (e) => int(e.count) }, { label: "Share Of Errors", num: true, cell: (e) => pct(e.share) }, { label: "Last Seen", num: true, cell: (e) => date(e.lastTs) }], d.errors, "Common Errors") : h("p", null, "No unsuccessful attempts in this period."),
      d.recurring.length > 0 && h("ul", null, d.recurring.map((r) => h("li", null, `${r.pattern} (${r.category.toLowerCase()}), ${r.count} times in ${r.stage}.`)))),
    part("Performance Trends", h("ul", null, d.trends.map((t) => h("li", null, h("strong", null, `${t.name}: ${t.label}. `), t.text))),
      d.outcomes.length >= W && chart(lineChart({ title: "Success Rate", summary: `Rolling average of ${W} attempts`, series: [{ name: "Success Rate", values: vals }], labels: d.outcomes.map((o) => dateTime(o.ts)), xFirst: dateShort(d.outcomes[0].ts), xLast: dateShort(d.outcomes.at(-1).ts), yMax: 1, yFmt: pct, height: 150 }))),
    part("Recommended Practice", d.recommendations.length ? h("ul", null, d.recommendations.map((r) => h("li", null, h("strong", null, `${r.title}. `), r.why))) : h("p", null, "No recommendations at this time.")),
    notesBlock(notes), signature && signatures(["Student Signature", "Instructor Signature", "Date"]));
}

export function classReport(fw, { students, group, notes, chart, signature }) {
  const o = classOverview(students, fw.manifest), list = [...students].sort((a, b) => a.name.localeCompare(b.name));
  const bins = (key, title) => chart(columnChart({ title, items: distribution(students, key), columns: ["Range", "Students"], xFirst: "0%", xLast: "100%", height: 140 }));
  return h("article", { class: "lf-report", lang: "en" },
    head("Class Progress Report", `${fw.manifest.title}, course version ${fw.manifest.version}`, students.some((x) => x.demo)),
    facts([["Class", group || "All Classes"], ["Students", int(o.count)], ["Report Date", date(fw.now())], ["Total Learning Time", dur(o.totalMs)]]),
    part("Completion", facts([["Average Completion", pct(o.averageCompletion)], ["Course Complete", int(o.completed)], ["In Progress", int(o.inProgress)], ["Not Started", int(o.notStarted)]])),
    part("Average Performance", facts([["Success Rate", pct(o.averageSuccess)], ["First-Attempt Success", pct(o.averageFirst)], ["Attempts Per Student", num(o.count ? o.totalAttempts / o.count : null, 0)]])),
    part("Performance Distribution", h("p", null, "Number of students in each ten-point range."), h("div", { class: "lf-rep-two" }, bins("percent", "Course Completion"), bins("successRate", "Success Rate"))),
    part("Common Difficulties", h("div", { class: "lf-rep-two" },
      chart(barList({ title: "Error Categories", max: o.errors[0]?.count, rows: o.errors.slice(0, 6).map((e) => ({ label: e.label, value: e.count, text: int(e.count), note: plural(e.students, "student") })), noteWidth: "11ch" })),
      chart(barList({ title: "Most Repeated Stages", max: o.repeated[0]?.repeats, rows: o.repeated.slice(0, 6).map((x) => ({ label: x.label, value: x.repeats, text: int(x.repeats), note: "" })), noteWidth: "0" }))), o.skills.length > 0 && h("p", null, `Weakest skills: ${o.skills.slice(0, 3).map((x) => `${x.name} (${pct(x.average)} average recent accuracy, ${plural(x.students, "student")})`).join("; ")}.`)),
    part("Student Roster And Results", plain([{ label: "Student", cell: (x) => x.name }, { label: "Identifier", cell: (x) => h("span", { class: "lf-nowrap" }, x.studentId || "—") }, { label: "Class", cell: (x) => x.group || "—" }, { label: "Complete", num: true, cell: (x) => pct(x.percent) }, { label: "Level", cell: (x) => x.currentLevel }, { label: "Success", num: true, cell: (x) => pct(x.successRate) }, { label: "First", num: true, cell: (x) => pct(x.firstRate) }, { label: "Attempts", num: true, cell: (x) => int(x.attempts) }, { label: "Time", num: true, cell: (x) => dur(x.activeMs) }, { label: "Last Active", num: true, cell: (x) => dateShort(x.lastTs) }], list, "Student Roster And Results")),
    notesBlock(notes), signature && signatures(["Instructor Signature", "Date"]));
}
