import { packageChecksum, CHECKSUM_NOTE } from "./checksum.js";
import { attemptColumns, toCSV } from "./csv.js";
import { computeProgress } from "../core/progress.js";
import { dayKey, plainData } from "../core/util.js";
import { categoryBreakdown } from "../analytics/errors.js";

export const FORMAT = "learning-profile";
export const FORMAT_VERSION = "1.1";
export const EXTENSION = ".learningprofile.json";
const slug = (s) => String(s || "student").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 50) || "student";
const strip = ({ profileId, ...x }) => x;

/** One profile as it appears in a file. */
export function packProfile(manifest, data, { history = true, notes = true } = {}) {
  const { id, displayName, createdAt, updatedAt, archivedAt, dismissed, demo, isGuest, courseResetAt, anonymous, developer, ...fields } = data.profile;
  if (!notes) delete fields.notes;
  const p = computeProgress(manifest, data.rollup);
  const stages = p.levels.flatMap((l) => l.stages);
  const out = {
    profile: { id, displayName, createdAt, updatedAt, ...fields, dismissed: dismissed ?? {}, ...(demo ? { demo: true } : {}), ...(anonymous ? { anonymous: true } : {}), ...(developer ? { developer: true } : {}), ...(courseResetAt ? { courseResetAt } : {}) },
    completion: {
      percent: +(p.percent * 100).toFixed(1), courseComplete: p.completed, levelsCompleted: p.levels.filter((l) => l.done).map((l) => l.id),
      stagesCompleted: stages.filter((s) => s.done).map((s) => s.id), exercisesCompleted: stages.flatMap((s) => s.exercises).filter((e) => e.done).map((e) => e.id),
      attempts: p.totals.attempts, passed: p.totals.passed, failed: p.totals.failed, activeLearningMs: p.time.activeMs, lastActivity: p.lastTs
    },
    sessions: data.sessions.map(strip),
    practiceSessions: (data.practiceSessions ?? []).map(strip),
    recommendationStates: (data.recommendationStates ?? []).map(strip)
  };
  if (history) {
    out.attempts = data.attempts.map(strip);
    out.events = data.events.map(strip);
    out.practiceAttempts = (data.practiceAttempts ?? []).map(strip);
    out.errorStates = data.errorStates.map(strip).map((s) => (notes ? s : { ...s, note: "" }));
    out.reviews = data.reviews.map(strip).map((r) => (notes ? r : { ...r, studentNotes: "" }));
    if (data.base) out.summaryBefore = strip(data.base);
  } else {
    // Without attempts the running totals carry the progress.
    out.summaryBefore = { ...strip(data.rollup), prunedBefore: (data.rollup.lastTs ?? 0) + 1 };
  }
  return out;
}

export async function finishPackage(fw, kind, profiles, extra = {}) {
  const m = fw.manifest;
  const pkg = plainData({
    format: FORMAT, formatVersion: FORMAT_VERSION, kind, exportedAt: new Date(fw.now()).toISOString(), applicationId: fw.applicationId, course: { id: m.courseId, version: m.version, title: m.title }, ...extra, profiles
  }, { depth: 12, maxKeys: Infinity, maxString: 20000 });
  pkg.integrity = { algorithm: "SHA-256", checksum: await packageChecksum(pkg), note: CHECKSUM_NOTE };
  return pkg;
}

/** Reads a profile and adds anything not yet written, so a full disk never blocks an export. */
export async function readForExport(fw, id) {
  await fw.flush();
  const data = await fw.repoFor(id).readAll(id);
  if (!data.profile) throw new Error("Profile not found.");
  const pend = fw.tracker.pending(id);
  if (pend.length) {
    const { foldEvent } = await import("../core/rollup.js");
    const { storeFor } = await import("../core/events.js");
    for (const { autoNumber, ...e } of pend) { data[storeFor(e)].push(e); foldEvent(data.rollup, e); }
  }
  return data;
}
async function deliver(fw, filename, content, type, download) {
  if (download && globalThis.document) (await import("../ui/dom.js")).download(filename, content, type);
  return { filename, content };
}

/** @param o { profileId, kind: "full" | "progress-only", notes, download } */
export async function exportProfile(fw, { profileId = fw.profiles.current?.id, kind = "full", notes = true, download = true } = {}) {
  const data = await readForExport(fw, profileId), full = kind !== "progress-only";
  const pkg = await finishPackage(fw, full ? "profile" : "progress-only", [packProfile(fw.manifest, data, { history: full, notes })], { preferences: { theme: fw.theme } });
  const out = await deliver(fw, `${slug(data.profile.displayName)}-${full ? "" : "progress-"}${dayKey(fw.now())}${EXTENSION}`, JSON.stringify(pkg), "application/json", download);
  return { ...out, package: pkg };
}
export async function exportAll(fw, { includeArchived = true, notes = true, download = true } = {}) {
  const list = await fw.profiles.list({ includeArchived });
  if (!list.length) throw new Error("There are no saved profiles to export.");
  const profiles = [];
  for (const p of list) profiles.push(packProfile(fw.manifest, await readForExport(fw, p.id), { notes }));
  const pkg = await finishPackage(fw, "all-profiles", profiles, { preferences: { theme: fw.theme } });
  return { ...(await deliver(fw, `all-students-${dayKey(fw.now())}${EXTENSION}`, JSON.stringify(pkg), "application/json", download)), package: pkg };
}
export async function exportAttemptsCSV(fw, { profileId = fw.profiles.current?.id, download = true } = {}) {
  const data = await readForExport(fw, profileId);
  return deliver(fw, `${slug(data.profile.displayName)}-attempts-${dayKey(fw.now())}.csv`, toCSV(attemptColumns(fw.manifest), data.attempts.sort((a, b) => a.ts - b.ts)), "text/csv", download);
}
/** Totals for an instructor: no answers, no attempt list, no personal notes. */
export async function exportInstructorSummary(fw, { profileId = fw.profiles.current?.id, download = true } = {}) {
  const data = await readForExport(fw, profileId);
  const cats = categoryBreakdown(data.attempts.filter((a) => a.result === "failed"), fw.manifest).map(({ id, label, count }) => ({ id, label, count }));
  const pkg = await finishPackage(fw, "instructor-summary", [{ ...packProfile(fw.manifest, data, { history: false, notes: false }), errorCategories: cats }]);
  return { ...(await deliver(fw, `${slug(data.profile.displayName)}-instructor-summary-${dayKey(fw.now())}${EXTENSION}`, JSON.stringify(pkg), "application/json", download)), package: pkg };
}
