import { button, download, h, section } from "../dom.js";
import { toast } from "../overlay.js";
import { periodFilter } from "./shared.js";
import { attemptColumns, toCSV } from "../../portability/csv.js";
import { dayKey } from "../../core/util.js";

export async function render({ fw, source, dash }) {
  const st = (dash.rep ??= { period: "all" });
  const guard = (fn) => async () => { try { await fn(); } catch (e) { toast(fw, e.message, "error"); } };
  const csv = async () => download(`${source.profile.displayName.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase()}-attempts-${dayKey(fw.now())}.csv`, toCSV(attemptColumns(source.manifest), await source.attempts()), "text/csv");
  const rec = dash.instructorRecord;
  return h("div", { class: "lf-stack" },
    section("Student Report", h("p", { class: "lf-help" }, "Shows completion, results by level, strengths, common errors, trends and recommended practice. Choose US Letter or A4, then print it or save it as a PDF."),
      h("div", { class: "lf-filters" }, periodFilter(st, (x) => { Object.assign(st, x); dash.refresh(); }), button("Open Report", guard(async () => {
        const { openIndividualReport } = await import("../reports.js");
        const onNotes = rec ? async (v) => { rec.instructorNotes = v; await (await import("../../portability/instructor-store.js")).updateStudent(fw, rec.id, { instructorNotes: v }); } : undefined;
        await openIndividualReport(fw, source, { ...st, exportCSV: guard(csv), notes: rec?.instructorNotes, onNotes });
      }), { kind: "primary" }))),
    section("Export Data", h("p", { class: "lf-help" }, "The spreadsheet file lists every attempt. The learning profile file can be imported on another computer. The instructor summary leaves out answers and personal notes."),
      h("div", { class: "lf-row" }, button("Attempts As CSV", guard(csv)), !source.readOnly && [button("Learning Profile File", guard(() => fw.exportProfile())), button("Instructor Summary", guard(() => fw.exportInstructorSummary()))])));
}
