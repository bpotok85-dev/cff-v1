import { button, download, empty, field, h, input, nextId, section, select, stats, table } from "./dom.js";
import { confirmDialog, dialog, openLayer, toast } from "./overlay.js";
import { barList, columnChart } from "./charts.js";
import { date, dateTime, dur, int, pct, plural } from "./fmt.js";
import { dropZone } from "./import-dialog.js";
import { anonymize, classOverview, distribution } from "../analytics/class.js";
import * as store from "../portability/instructor-store.js";
import { studentColumns, toCSV } from "../portability/csv.js";
import { dayKey } from "../core/util.js";

const COLUMNS = [
  { key: "name", label: "Student" }, { key: "studentId", label: "Identifier" }, { key: "group", label: "Class" }, { key: "percent", label: "Completion", num: true, fmt: pct }, { key: "currentLevelNo", label: "Current Level", cell: (s) => s.currentLevel },
  { key: "successRate", label: "Success", num: true, fmt: pct }, { key: "firstRate", label: "First Attempt", num: true, fmt: pct }, { key: "attempts", label: "Attempts", num: true, fmt: int }, { key: "activeMs", label: "Time", num: true, fmt: dur }, { key: "lastTs", label: "Last Activity", num: true, fmt: date }
];

export class InstructorDashboard {
  constructor(fw) { this.fw = fw; this.isOpen = false; }

  async open({ container } = {}) {
    if (this.isOpen) return this.refresh();
    this.isOpen = true;
    // Listed by name by default, so the table never opens as a ranking.
    this.state = { q: "", group: "", sort: "name", dir: 1, anon: this.fw.prefs.get("instructorAnonymous", false), selected: new Set() };
    this.context = this.fw.tracker.clock.context;
    this.fw.session.setContext("other");
    const id = nextId("lf-t");
    this.body = h("div", { class: "lf-view" });
    const shell = h("div", { class: "lf-shell" }, h("header", { class: "lf-top" }, h("h2", { id }, "Instructor Dashboard", h("small", null, "Stored on this computer only")),
      button("Import Student Files", () => this.importFiles(), { kind: "primary" }), button("Theme", () => this.fw.setTheme(this.fw.theme === "light" ? "dark" : "light"), { "aria-label": "Switch Between Light And Dark Theme" }), button("Close", () => this.close())), this.body);
    if (container) { this.host = h("div", { class: "lf-root lf-embedded", "data-theme": this.fw.theme }, shell); container.append(this.host); this.off = this.fw.on("theme", (t) => this.host?.setAttribute("data-theme", t)); }
    else this.layer = openLayer(this.fw, shell, { labelledby: id, onClose: () => this.#teardown() });
    await this.refresh();
  }
  close() { if (!this.isOpen) return; this.child?.close(); if (this.layer) this.layer.close(); else { this.host.remove(); this.#teardown(); } }
  #teardown() { this.isOpen = false; this.#release(); this.off?.(); this.body.replaceChildren(); this.layer = this.host = null; this.fw.session.setContext(this.context); }
  #release() { this.charts?.forEach((c) => c.destroy()); this.charts = []; }

  async refresh() {
    try { this.all = await store.listStudents(this.fw); } catch (e) { this.all = []; this.fw.storageError(e, {}); }
    if (!this.isOpen) return;
    const ids = new Set(this.all.map((s) => s.id));
    this.state.selected.forEach((id) => ids.has(id) || this.state.selected.delete(id));
    this.notes = await store.getClassNotes(this.fw).catch(() => ({}));
    if (this.isOpen) this.draw();
  }
  get named() { return this.state.anon ? anonymize(this.all) : this.all; }
  /** Students in the chosen class, before the text search. */
  get inClass() { return this.named.filter((s) => !this.state.group || (s.group || "No Class") === this.state.group); }
  get visible() {
    const { q, sort, dir } = this.state, t = q.trim().toLowerCase();
    return this.inClass.filter((s) => !t || `${s.name} ${s.studentId} ${s.group}`.toLowerCase().includes(t)).sort((a, b) => {
      const x = a[sort], y = b[sort];
      if (x === null || y === null) return (x === null) - (y === null);      // Missing values stay last either way.
      return (typeof x === "string" ? x.localeCompare(y, undefined, { numeric: true }) : x - y) * dir || a.name.localeCompare(b.name);
    });
  }

  draw() {
    this.#release();
    const scroll = this.body.scrollTop;
    if (!this.all.length) {
      this.body.replaceChildren(h("div", { class: "lf-stack" }, dropZone({ multiple: true, text: "Drop student progress files here to see class results. You can add 50 or more at once.", onFiles: (f) => this.importFiles(f) }), h("p", { class: "lf-help" }, "Students create these files with Export This Student or Instructor Summary. Imported records are kept apart from the student profiles on this computer.")));
      return;
    }
    const chart = (c) => { this.charts.push(c); return c.el; };
    const list = this.inClass, o = classOverview(list, this.fw.manifest);
    const groups = [...new Set(this.all.map((s) => s.group || "No Class"))].sort();
    const search = input({ type: "search", value: this.state.q, placeholder: "Name, identifier or class", onInput: (e) => { this.state.q = e.target.value; this.#rows(); } });
    this.tableBox = h("div");
    const note = h("textarea", { class: "lf-input", value: this.notes[this.state.group] ?? "", maxlength: 4000, "aria-label": "Class Notes" });
    note.addEventListener("change", () => { this.notes[this.state.group] = note.value; store.setClassNote(this.fw, this.state.group, note.value).catch((e) => this.fw.storageError(e)); });

    this.body.replaceChildren(h("div", { class: "lf-stack" },
      h("div", { class: "lf-filters" }, field("Class", select([{ value: "", label: `All Classes (${this.all.length})` }, ...groups.map((g) => ({ value: g, label: g }))], this.state.group, (v) => { this.state.group = v; this.draw(); })),
        h("label", { class: "lf-check" }, h("input", { type: "checkbox", checked: this.state.anon, onChange: (e) => { this.state.anon = e.target.checked; this.fw.prefs.set("instructorAnonymous", this.state.anon); this.draw(); } }), "Hide Student Names"),
        this.all.some((s) => s.demo) && h("span", { class: "lf-demo" }, "Includes Demonstration Data")),
      stats([["Students", int(o.count)], ["Average Completion", pct(o.averageCompletion)], ["Average Success", pct(o.averageSuccess), o.withAttempts < o.count ? `${o.withAttempts} with attempts` : null], ["Average First-Attempt Success", pct(o.averageFirst)], ["Course Complete", int(o.completed)], ["In Progress", int(o.inProgress), o.notStarted ? `${o.notStarted} not started` : null], ["Total Learning Time", dur(o.totalMs)], ["Total Attempts", int(o.totalAttempts)]], "lf-stats-4"),
      section("Students", h("div", { class: "lf-filters" }, field("Search Students", search), h("div", { class: "lf-row" }, (this.compareBtn = button("Compare Selected", () => this.compare(), { disabled: true })), button("Class Report", () => this.classReport()), button("Export CSV", () => this.exportCSV()), button("Export JSON", () => this.exportJSON()), (this.removeBtn = button("Remove Selected", () => this.remove(), { kind: "danger", disabled: true })))), this.tableBox),
      section("Where The Class Needs Help", h("div", { class: "lf-cols" },
        chart(barList({ title: "Common Error Categories", max: o.errors[0]?.count, rows: o.errors.slice(0, 8).map((e) => ({ label: e.label, value: e.count, text: int(e.count), note: plural(e.students, "student") })), noteWidth: "12ch", note: "Counts of unsuccessful attempts, and how many students made each error." })),
        chart(barList({ title: "Most Repeated Stages", max: o.repeated[0]?.repeats, rows: o.repeated.slice(0, 8).map((s) => ({ label: s.label, value: s.repeats, text: int(s.repeats), note: "repeats" })), note: "Attempts after the first at each exercise, added across students." })),
        o.skills.length > 0 && chart(barList({ title: "Weakest Skills", rows: o.skills.slice(0, 8).map((x) => ({ label: x.name, value: x.average, text: pct(x.average), note: plural(x.students, "student") })), noteWidth: "12ch", note: "Average recent accuracy among students with enough results." })),
        chart(barList({ title: "Lowest Completion Rates", rows: o.lowest.slice(0, 8).map((s) => ({ label: s.label, value: s.completionRate, text: pct(s.completionRate), note: `${s.done}/${o.count}` })), note: "Share of students who completed each stage. Later stages are usually lower because fewer students have reached them." })),
        chart(columnChart({ title: "Completion Distribution", items: distribution(list, "percent").map((b) => ({ ...b, lines: [plural(b.value, "student")] })), columns: ["Completion", "Students"], xFirst: "0%", xLast: "100%" })))),
      section("Class Notes", h("p", { class: "lf-help" }, `Notes for ${this.state.group || "all classes"}. They appear in the class report.`), note)));
    this.#rows();
    this.body.scrollTop = scroll;
  }

  #rows() {
    const st = this.state, rows = this.visible;
    const boxes = [];
    const sync = () => { const n = st.selected.size; this.compareBtn.disabled = n < 2 || n > 6; this.compareBtn.title = n > 6 ? "Choose up to 6 students" : ""; this.removeBtn.disabled = !n; all.checked = rows.length > 0 && rows.every((s) => st.selected.has(s.id)); all.indeterminate = !all.checked && rows.some((s) => st.selected.has(s.id)); };
    const all = h("input", { type: "checkbox", "aria-label": "Select All Students Shown", onChange: () => { rows.forEach((s) => (all.checked ? st.selected.add(s.id) : st.selected.delete(s.id))); boxes.forEach((b) => { b.checked = all.checked; }); sync(); } });
    const cols = COLUMNS.filter((c) => !(st.anon && c.key === "studentId")).map((c, i) => ({
      label: c.label, num: c.num, th: st.sort === c.key ? { "aria-sort": st.dir > 0 ? "ascending" : "descending" } : {},
      header: h("button", { type: "button", class: "lf-sort", "data-sort": c.key, onClick: () => { st.dir = st.sort === c.key ? -st.dir : c.num ? -1 : 1; st.sort = c.key; this.#rows(); this.tableBox.querySelector(`[data-sort="${c.key}"]`)?.focus(); } }, `${c.label}${st.sort === c.key ? (st.dir > 0 ? " ↑" : " ↓") : ""}`),
      cell: (s) => (i === 0 ? h("button", { type: "button", class: "lf-link", onClick: () => this.openStudent(s) }, s.name) : c.cell ? c.cell(s) : c.fmt ? c.fmt(s[c.key]) : s[c.key] || "—")
    }));
    cols.splice(1, 0, { label: "Select", header: all, cell: (s) => { const b = h("input", { type: "checkbox", checked: st.selected.has(s.id), "aria-label": `Select ${s.name}`, onChange: () => { b.checked ? st.selected.add(s.id) : st.selected.delete(s.id); sync(); } }); boxes.push(b); return b; } });
    this.tableBox.replaceChildren(rows.length ? table(cols, rows, { caption: "Student Comparison" }) : empty("No students match this search."));
    sync();
  }

  async openStudent(s) {
    const source = await store.studentSource(this.fw, s.id, { anonymousName: s.anonymous ? s.name : null });
    const { StudentDashboard } = await import("./dashboard.js");
    this.child = new StudentDashboard(this.fw);
    this.child.instructorRecord = s;
    await this.child.open({ source });
  }
  compare() {
    const rows = this.named.filter((s) => this.state.selected.has(s.id));
    const M = [["Completion", (s) => pct(s.percent)], ["Current Level", (s) => s.currentLevel], ["Stages Completed", (s) => `${s.stagesDone} / ${s.stagesTotal}`], ["Success Rate", (s) => pct(s.successRate)], ["First-Attempt Success", (s) => pct(s.firstRate)], ["Attempts", (s) => int(s.attempts)], ["Learning Time", (s) => dur(s.activeMs)], ["Last Activity", (s) => date(s.lastTs)], ["Most Common Error", (s) => (s.errors[0] ? `${s.errors[0].label} (${s.errors[0].count})` : "—")],
      ...this.fw.manifest.levels.map((l) => [`${l.label} Success`, (s) => { const x = s.levels.find((y) => y.id === l.id); return x?.attempts ? `${pct(x.successRate)} (n=${x.attempts})` : "—"; }])];
    dialog(this.fw, { title: "Compare Students", wide: true, body: h("div", { class: "lf-table-wrap", tabindex: "0", role: "group", "aria-label": "Comparison" }, h("table", { class: "lf-table lf-plain" }, h("thead", null, h("tr", null, h("th", { scope: "col" }, "Measure"), rows.map((s) => h("th", { scope: "col", class: "lf-num" }, s.name)))), h("tbody", null, M.map(([l, f]) => h("tr", null, h("th", { scope: "row" }, l), rows.map((s) => h("td", { class: "lf-num" }, f(s)))))))), actions: [{ label: "Close", kind: "primary", run: (l) => l.close() }] });
  }
  async remove() {
    const ids = [...this.state.selected];
    if (!(await confirmDialog(this.fw, { title: "Remove Records", text: `This removes ${plural(ids.length, "imported record")} and any instructor notes on ${ids.length === 1 ? "it" : "them"}. Student profiles and the original files are not affected.`, confirmLabel: "Remove", danger: true }))) return;
    await store.removeStudents(this.fw, ids);
    this.state.selected.clear();
    await this.refresh();
    toast(this.fw, `${plural(ids.length, "record")} removed.`);
  }
  exportRows() { return this.visible; }
  exportCSV() { download(`class-summary-${dayKey(this.fw.now())}.csv`, toCSV(studentColumns, this.exportRows()), "text/csv"); }
  exportJSON() {
    const rows = this.exportRows(), { count, ...overview } = classOverview(rows, this.fw.manifest);
    download(`class-summary-${dayKey(this.fw.now())}.json`, JSON.stringify({ format: "learning-class-summary", formatVersion: "1.0", exportedAt: new Date(this.fw.now()).toISOString(), course: { id: this.fw.manifest.courseId, version: this.fw.manifest.version }, group: this.state.group || null, anonymous: this.state.anon, overview: { count, ...overview },
      students: rows.map(({ instructorNotes, sourceName, courseKey, realName, id, ...s }) => (this.state.anon ? s : { id, ...s })) }, null, 2));
  }
  async classReport() {
    const { openReport, classReport } = await import("./reports.js");
    return openReport(this.fw, { title: "Class Report", notes: this.notes[this.state.group] ?? "", onNotes: (v) => { this.notes[this.state.group] = v; store.setClassNote(this.fw, this.state.group, v); }, build: (o) => classReport(this.fw, { students: this.inClass, group: this.state.group, ...o }), exportCSV: () => this.exportCSV(), exportJSON: () => this.exportJSON() });
  }

  importFiles(files) {
    const box = h("div", { class: "lf-stack" });
    const layer = dialog(this.fw, { title: "Import Student Files", wide: true, body: box, actions: [{ label: "Cancel", run: (l) => l.close() }] });
    let entries = [];
    const go = button("Import", async () => {
      go.disabled = true;
      const use = entries.filter((e) => e.use);
      try {
        for (const e of use) await store.addStudents(this.fw, [e.data], e.file, e.exportedAt);
        layer.close();
        await this.refresh();
        toast(this.fw, `${plural(use.length, "student")} imported.`);
      } catch (e) { box.prepend(h("div", { class: "lf-notice lf-notice-bad", role: "alert" }, e.name === "QuotaExceededError" ? "Storage is full. Students before this point were imported." : e.message)); await this.refresh(); }
    }, { kind: "primary", disabled: true });
    layer.actions.append(go);
    const sync = () => { const n = entries.filter((e) => e.use).length; go.disabled = !n; go.textContent = n ? `Import ${plural(n, "Student")}` : "Import"; };
    const LABEL = { new: "New", update: "Replaces an older import", older: "Older than the record here", identical: "Already imported" };
    const load = async (list) => {
      const msg = h("p", { role: "status" }, `Reading ${plural(list.length, "file")}…`);
      box.replaceChildren(msg);
      const r = await store.previewStudentFiles(this.fw, list, (i, n) => { msg.textContent = `Reading file ${i} of ${n}…`; });
      entries = r.entries.map((e) => ({ ...e, use: e.status === "new" || e.status === "update" }));
      box.replaceChildren(...[
        r.errors.length > 0 && h("div", { class: "lf-notice lf-notice-bad" }, h("p", null, `${plural(r.errors.length, "file")} could not be read:`), h("ul", null, r.errors.map((e) => h("li", null, `${e.file}: ${e.message}`)))),
        entries.length > 0 ? table([{ label: "Student", cell: (e) => h("label", { class: "lf-check" }, h("input", { type: "checkbox", checked: e.use, onChange: (x) => { e.use = x.target.checked; sync(); } }), e.name) }, { label: "Status", cell: (e) => `${LABEL[e.status]}${e.otherCourse ? ", different course" : ""}` }, { label: "Attempts", num: true, cell: (e) => int(e.attempts) }, { label: "Exported", num: true, cell: (e) => dateTime(e.exportedAt) }], entries, { caption: "Files To Import" }) : dropZone({ multiple: true, text: "Drop student progress files here.", onFiles: load }),
        entries.some((e) => e.status === "update") && h("p", { class: "lf-help" }, "Each file holds the student's full history, so a newer file replaces the older import. Your instructor notes stay.")
      ].filter(Boolean));
      sync();
    };
    if (files) load(files); else box.append(dropZone({ multiple: true, text: "Drop student progress files here. You can choose many at once.", onFiles: load }));
  }
}
