import { parsePackage } from "./import.js";
import { summarize } from "../analytics/class.js";
import { buildRollup } from "../core/rollup.js";
import { LearnerSource } from "../core/source.js";
import { Repository } from "../core/repository.js";
import { MemoryStorage } from "../storage/memory.js";
import { LEARNER_SCHEMA } from "../storage/schema.js";
import { yieldToMain } from "../core/util.js";

/**
 * Instructor records live in their own database. Nothing here reads or writes the
 * learner profiles on the same computer.
 */
const both = ["students", "studentData"];

export async function listStudents(fw) {
  const db = await fw.instructorStorage();
  const rows = await db.tx(["students"], "readonly", (t) => t.query("students"));
  // A changed course version means stored summaries describe the old structure.
  const stale = rows.filter((r) => r.courseKey !== courseKey(fw));
  for (const r of stale) {
    const d = await getData(fw, r.id);
    if (d) Object.assign(r, summarize(fw.manifest, d, buildRollup(r.id, d, d.base)), { courseKey: courseKey(fw) });
  }
  if (stale.length) await db.tx(["students"], "readwrite", async (t) => { for (const r of stale) await t.put("students", r); });
  return rows;
}
const courseKey = (fw) => `${fw.manifest.courseId}@${fw.manifest.version}:${fw.manifest.stages.length}`;
async function getData(fw, id) { const db = await fw.instructorStorage(); return db.tx(["studentData"], "readonly", (t) => t.get("studentData", id)); }

export async function addStudents(fw, list, sourceName = "", exportedAt = fw.now()) {
  const db = await fw.instructorStorage();
  for (const data of list) {
    const id = data.profile.id, rollup = buildRollup(id, data, data.base);
    await db.tx(both, "readwrite", async (t) => {
      const old = await t.get("students", id);
      await t.put("students", { id, ...summarize(fw.manifest, data, rollup), instructorNotes: old?.instructorNotes ?? "", importedAt: fw.now(), exportedAt, sourceName, detailed: data.attempts.length > 0, courseKey: courseKey(fw) });
      await t.put("studentData", { id, profile: data.profile, attempts: data.attempts, events: data.events, sessions: data.sessions, errorStates: data.errorStates, reviews: data.reviews, practiceAttempts: data.practiceAttempts ?? [], practiceSessions: data.practiceSessions ?? [], recommendationStates: data.recommendationStates ?? [], base: data.base ?? null, errorCategories: data.errorCategories ?? [] });
    });
    await yieldToMain();
  }
  return list.length;
}

/** Reads many files and reports what each would do. Writes nothing. */
export async function previewStudentFiles(fw, files, onProgress) {
  const have = new Map((await listStudents(fw)).map((s) => [s.id, s])), entries = [], errors = [];
  for (const [i, file] of files.entries()) {
    try {
      const pkg = await parsePackage(file, { maxBytes: fw.config.maxImportBytes, now: fw.now(), fields: fw.profiles.fields });
      for (const data of pkg.students) {
        if (data.profile.developer) { errors.push({ file: file.name ?? "File", message: "This file holds developer testing records, not a student's work." }); continue; }
        const old = have.get(data.profile.id), twin = entries.find((e) => e.data.profile.id === data.profile.id);
        const e = { file: file.name ?? "File", data, exportedAt: pkg.exportedAt, name: data.profile.displayName, otherCourse: pkg.course.id !== fw.manifest.courseId, attempts: data.attempts.length || data.base?.totals.attempts || 0,
          status: !old ? "new" : pkg.exportedAt > old.exportedAt ? "update" : pkg.exportedAt === old.exportedAt ? "identical" : "older" };
        if (twin) { if (e.exportedAt > twin.exportedAt) Object.assign(twin, e, { status: twin.status === "new" ? "new" : e.status }); continue; }   // Same student twice: newest file wins.
        entries.push(e);
      }
    } catch (e) { errors.push({ file: file.name ?? "File", message: e.message }); }
    onProgress?.(i + 1, files.length);
    await yieldToMain();
  }
  return { entries, errors };
}
export async function removeStudents(fw, ids) {
  const db = await fw.instructorStorage();
  await db.tx(both, "readwrite", async (t) => { for (const id of ids) { await t.delete("students", id); await t.delete("studentData", id); } });
}
export async function updateStudent(fw, id, patch) {
  const db = await fw.instructorStorage();
  await db.tx(["students"], "readwrite", async (t) => { const s = await t.get("students", id); if (s) await t.put("students", { ...s, ...patch }); });
}
export async function getClassNotes(fw) { const db = await fw.instructorStorage(); return (await db.tx(["meta"], "readonly", (t) => t.get("meta", "classNotes")))?.value ?? {}; }
export async function setClassNote(fw, group, text) {
  const db = await fw.instructorStorage();
  await db.tx(["meta"], "readwrite", async (t) => { const v = (await t.get("meta", "classNotes"))?.value ?? {}; await t.put("meta", { key: "classNotes", value: { ...v, [group]: text } }); });
}

/** Read-only learner source over one imported record, for the shared student dashboard. */
export async function studentSource(fw, id, { anonymousName } = {}) {
  const d = await getData(fw, id);
  if (!d) throw new Error("That student record is no longer here.");
  const repo = new Repository(new MemoryStorage(LEARNER_SCHEMA));
  const profile = anonymousName ? { id, displayName: anonymousName, createdAt: d.profile.createdAt, dismissed: {}, demo: d.profile.demo } : d.profile;
  await repo.writeAll(id, { ...d, profile });
  return new LearnerSource({ repo, profile, manifest: fw.manifest, readOnly: true });
}
