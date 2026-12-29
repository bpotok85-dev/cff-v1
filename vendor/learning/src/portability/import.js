import { packageChecksum } from "./checksum.js";
import { FORMAT } from "./export.js";
import { normalizeEvent, storeFor } from "../core/events.js";
import { applySessionPatch } from "../core/repository.js";
import { emptyRollup, buildRollup } from "../core/rollup.js";
import { canonicalJSON, finite, isObj, plainData, str, toMs, uuid, yieldToMain } from "../core/util.js";

export class ImportError extends Error {
  /** code: too-large, not-json, wrong-format, unsupported-version, corrupt, empty */
  constructor(code, message) { super(message); this.name = "ImportError"; this.code = code; }
}
const MAX_PROFILES = 500, MAX_RECORDS = 500000;
const mb = (n) => `${Math.round(n / 1048576)} MB`;

/** Checks and cleans a file. Everything is rebuilt field by field; nothing is trusted or run. */
export async function parsePackage(input, { maxBytes = 50 * 1048576, now = Date.now(), fields = [] } = {}) {
  let text = input;
  if (typeof input === "object" && input !== null && typeof input.text === "function") {
    if (input.size > maxBytes) throw new ImportError("too-large", `This file is ${mb(input.size)}. The limit is ${mb(maxBytes)}.`);
    text = await input.text();
  }
  if (typeof text !== "string") throw new ImportError("wrong-format", "Choose a learning profile file.");
  if (text.length > maxBytes) throw new ImportError("too-large", `This file is larger than the ${mb(maxBytes)} limit.`);
  let raw;
  try { raw = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { throw new ImportError("not-json", "This file is damaged or is not a learning profile file. Export it again on the other computer."); }
  if (!isObj(raw) || raw.format !== FORMAT || !Array.isArray(raw.profiles)) throw new ImportError("wrong-format", "This is not a learning profile file.");
  const major = parseInt(raw.formatVersion, 10);
  if (major !== 1) throw new ImportError("unsupported-version", `This file uses format version ${str(raw.formatVersion, 12) || "unknown"}. This application reads version 1.`);
  if (raw.integrity?.algorithm !== "SHA-256" || typeof raw.integrity.checksum !== "string") throw new ImportError("corrupt", "This file has no checksum, so it cannot be checked for damage. Export it again on the other computer.");
  if ((await packageChecksum(raw)) !== raw.integrity.checksum) throw new ImportError("corrupt", "This file changed after it was exported, so it may be damaged. Nothing was imported. Export it again on the other computer.");
  if (!raw.profiles.length) throw new ImportError("empty", "This file contains no profiles.");
  const total = raw.profiles.reduce((n, p) => n + (p?.attempts?.length || 0) + (p?.events?.length || 0) + (p?.practiceAttempts?.length || 0), 0);
  if (raw.profiles.length > MAX_PROFILES || total > MAX_RECORDS) throw new ImportError("too-large", "This file holds more records than one import allows.");
  const students = [];
  for (const p of raw.profiles) { students.push(cleanProfile(p, now, fields)); await yieldToMain(); }
  return {
    kind: str(raw.kind, 40), exportedAt: toMs(raw.exportedAt), applicationId: str(raw.applicationId, 120), course: { id: str(raw.course?.id, 120), version: str(raw.course?.version, 40), title: str(raw.course?.title, 200) },
    preferences: { theme: ["light", "dark", "olive"].includes(raw.preferences?.theme) ? raw.preferences.theme : null }, students
  };
}

function cleanProfile(p, now, fields) {
  const src = isObj(p?.profile) ? p.profile : {}, warnings = [];
  let id = str(src.id, 100);
  if (!id || id.startsWith("guest-") || id.includes("#")) id = uuid();
  const profile = { id, displayName: str(src.displayName, 80).trim() || "Unnamed Student", createdAt: toMs(src.createdAt, now), updatedAt: toMs(src.updatedAt, now), archivedAt: null, dismissed: {} };
  for (const k of new Set(["studentId", "group", "organization", "instructor", "notes", ...fields.map((f) => f.key)])) if (k !== "displayName" && typeof src[k] === "string" && !["id", "dismissed", "archivedAt"].includes(k)) profile[k] = str(src[k], 4000);
  for (const [k, v] of Object.entries(isObj(src.dismissed) ? plainData(src.dismissed) : {})) if (finite(v)) profile.dismissed[str(k, 120)] = v;
  for (const k of ["demo", "anonymous", "developer"]) if (src[k] === true) profile[k] = true;
  if (toMs(src.courseResetAt) !== null) profile.courseResetAt = toMs(src.courseResetAt);

  let rejected = 0;
  const seen = new Set(), attempts = [], events = [], practiceAttempts = [];
  for (const [list, store, out] of [[p.attempts, "attempts", attempts], [p.events, "events", events], [p.practiceAttempts, "practiceAttempts", practiceAttempts]]) {
    for (const r of Array.isArray(list) ? list : []) {
      try {
        if (!r?.id || seen.has(r.id) || toMs(r.ts) === null || r.ts > now + 2 * 86400000) throw 0;
        const e = normalizeEvent({ ...r, timestamp: r.ts }, { profileId: id });
        if (storeFor(e) !== store) throw 0;
        seen.add(r.id);
        out.push(e);
      } catch { rejected++; }
    }
  }
  const sessions = [];
  for (const s of Array.isArray(p.sessions) ? p.sessions : []) {
    if (!isObj(s) || !s.id || toMs(s.startedAt) === null) { rejected++; continue; }
    const parts = {};
    for (const [k, v] of Object.entries(isObj(s.parts) ? s.parts : {}).slice(0, 200)) if (isObj(v) && !["__proto__", "constructor", "prototype"].includes(k)) parts[str(k, 40)] = { a: num(v.a), e: num(v.e), r: num(v.r) };
    sessions.push(applySessionPatch(null, { profileId: id, id: str(s.id, 100), startedAt: toMs(s.startedAt), lastSeenAt: toMs(s.lastSeenAt, toMs(s.startedAt)), endedAt: toMs(s.endedAt, undefined), courseVersion: str(s.courseVersion, 40), status: s.status === "ended" ? "ended" : "recovered", parts }));
  }
  const errorStates = (Array.isArray(p.errorStates) ? p.errorStates : []).filter((s) => isObj(s) && s.attemptId).map((s) => ({ profileId: id, attemptId: str(s.attemptId, 100), reviewed: s.reviewed === true, reviewedAt: toMs(s.reviewedAt), note: str(s.note, 2000), updatedAt: toMs(s.updatedAt, 0) }));
  const reviews = (Array.isArray(p.reviews) ? p.reviews : []).filter((r) => isObj(r) && r.id && toMs(r.ts) !== null).map((r) => ({ ...plainData(r, { depth: 8, maxString: 20000 }), id: str(r.id, 100), profileId: id, title: str(r.title, 200), updatedAt: toMs(r.updatedAt, r.ts) }));
  const practiceSessions = (Array.isArray(p.practiceSessions) ? p.practiceSessions : []).filter((s) => isObj(s) && s.id && toMs(s.createdAt) !== null && Array.isArray(s.skillIds)).map((s) => {
    const before = {};
    for (const [k, v] of Object.entries(isObj(s.before) ? s.before : {}).slice(0, 60)) if (isObj(v) && !["__proto__", "constructor", "prototype"].includes(k)) before[str(k, 120)] = { n: num(v.n), recent: nul(v.recent), recentCount: num(v.recentCount), lifetime: nul(v.lifetime) };
    const results = (Array.isArray(s.results) ? s.results : []).slice(0, 100).filter((r) => isObj(r) && r.id).map((r) => ({ id: str(r.id, 100), ts: num(r.ts), passed: r.passed === true, skills: (Array.isArray(r.skills) ? r.skills : []).slice(0, 30).filter(Array.isArray).map((x) => [str(x[0], 120), x[1] ? 1 : 0]) }));
    // A session that was open on another computer arrives paused.
    return { id: str(s.id, 100), profileId: id, createdAt: toMs(s.createdAt), updatedAt: toMs(s.updatedAt, toMs(s.createdAt)), endedAt: toMs(s.endedAt), status: ["completed", "ended"].includes(s.status) ? s.status : "paused", source: s.source === "recommended" ? "recommended" : "manual", skillIds: s.skillIds.slice(0, 30).map((x) => str(x, 120)), activityId: str(s.activityId, 120) || null, activityName: str(s.activityName, 120) || null, target: Math.min(100, Math.max(1, num(s.target))), done: results.length, results, before };
  });
  const recommendationStates = (Array.isArray(p.recommendationStates) ? p.recommendationStates : []).filter((s) => isObj(s) && s.skillId && ["dismissed", "snoozed", "started", "completed", "active"].includes(s.status)).map((s) => ({ profileId: id, skillId: str(s.skillId, 120), status: s.status, at: num(s.at), updatedAt: num(s.updatedAt), ...(finite(s.until) ? { until: s.until } : {}), ...(s.sessionId ? { sessionId: str(s.sessionId, 100) } : {}) }));
  if (rejected) warnings.push(`${rejected} damaged or repeated ${rejected === 1 ? "record was" : "records were"} left out.`);
  const errorCategories = (Array.isArray(p.errorCategories) ? p.errorCategories : []).filter(isObj).slice(0, 100).map((c) => ({ id: c.id ? str(c.id, 60) : null, label: str(c.label, 80), count: num(c.count) }));
  return { profile, attempts, events, practiceAttempts, practiceSessions, recommendationStates, sessions, errorStates, reviews, base: cleanBase(p.summaryBefore, id), errorCategories, warnings };
}
const num = (v) => (finite(v) && v >= 0 ? v : 0);
const nul = (v) => (finite(v) ? v : null);
function cleanBase(b, id) {
  if (!isObj(b)) return null;
  const r = emptyRollup(`${id}#base`), ok = (k) => !["__proto__", "constructor", "prototype"].includes(k);
  r.lastTs = nul(b.lastTs);
  if (isObj(b.last)) r.last = { levelId: str(b.last.levelId, 120) || null, stageId: str(b.last.stageId, 120) || null, exerciseId: str(b.last.exerciseId, 120) || null, ts: num(b.last.ts) };
  for (const k of Object.keys(r.totals)) r.totals[k] = num(b.totals?.[k]);
  for (const [k, u] of Object.entries(b.units ?? {})) if (ok(k) && isObj(u)) {
    r.units[str(k, 140)] = { levelId: str(u.levelId, 120) || null, stageId: str(u.stageId, 120) || null, exerciseId: str(u.exerciseId, 120) || null, n: num(u.n), p: num(u.p), f: num(u.f), u: num(u.u), hinted: num(u.hinted), ab: num(u.ab), ms: num(u.ms), firstTs: nul(u.firstTs), firstId: str(u.firstId, 100) || null, firstResult: ["passed", "failed"].includes(u.firstResult) ? u.firstResult : null, passedAt: nul(u.passedAt), untilPass: nul(u.untilPass), completedAt: nul(u.completedAt), lastTs: nul(u.lastTs), lastResult: str(u.lastResult, 20) || null, fs: num(u.fs) };
  }
  for (const g of ["stages", "levels", "tutorials"]) for (const [k, v] of Object.entries(b[g] ?? {})) if (ok(k) && isObj(v)) r[g][str(k, 120)] = { startedAt: nul(v.startedAt), completedAt: nul(v.completedAt) };
  for (const [k, v] of Object.entries(b.errors ?? {})) if (ok(k) && isObj(v)) r.errors[str(k, 60)] = { n: num(v.n), lastTs: num(v.lastTs) };
  for (const [k, v] of Object.entries(b.days ?? {})) if (/^\d{4}-\d\d-\d\d$/.test(k) && isObj(v)) r.days[k] = { n: num(v.n), p: num(v.p), g: num(v.g), ms: num(v.ms) };
  const row = (v) => Array.isArray(v) && finite(v[0]) ? [v[0], v[1] ? 1 : 0, nul(v[2]), nul(v[3]), nul(v[4]), num(v[5]), num(v[6]), v[7] ? 1 : 0, str(v[8], 120) || null] : null;
  for (const [k, s] of Object.entries(b.skills ?? {}).slice(0, 1000)) if (ok(k) && isObj(s)) {
    const x = { firstTs: num(s.firstTs), lastTs: num(s.lastTs), lastPassTs: nul(s.lastPassTs), best: nul(s.best), bestTs: nul(s.bestTs), abs: {}, ex: {}, by: {}, recent: (Array.isArray(s.recent) ? s.recent : []).map(row).filter(Boolean).slice(-40) };
    for (const f of ["n", "p", "pn", "pp", "fn", "fp", "ms", "msn", "pctN", "pctSum"]) x[f] = num(s[f]);
    for (const [u, v] of Object.entries(s.abs ?? {})) if (ok(u) && isObj(v)) x.abs[str(u, 120)] = { n: num(v.n), sum: num(v.sum) };
    for (const u of Object.keys(s.ex ?? {})) if (ok(u)) x.ex[str(u, 140)] = 1;
    for (const [u, v] of Object.entries(s.by ?? {})) if (ok(u) && isObj(v)) x.by[str(u, 120)] = { n: num(v.n), p: num(v.p) };
    r.skills[str(k, 120)] = x;
  }
  r.practice = { n: num(b.practice?.n), p: num(b.practice?.p) };
  r.prunedBefore = num(b.prunedBefore);
  return r;
}

const same = (a, b) => { const c = ({ profileId, ...x }) => canonicalJSON(x); return c(a) === c(b); };

/**
 * Combines two histories without losing or double counting records. Attempts are
 * immutable, so they join by id. Notes and review marks take the newest version.
 */
export function mergeData(local, inc) {
  const report = { attemptsAdded: 0, attemptsKnown: 0, eventsAdded: 0, practiceAttemptsAdded: 0, conflicts: 0, tooOld: 0, summaryIgnored: false };
  const id = local.profile.id, cut = local.base?.prunedBefore ?? null;
  const join = (mine, theirs, key) => {
    const map = new Map(mine.map((x) => [x.id, x]));
    for (const x of theirs) {
      const old = map.get(x.id);
      if (old) { if (key === "attempts") report.attemptsKnown++; if (!same(old, x)) report.conflicts++; continue; }   // The local copy wins.
      if (cut !== null && x.ts < cut) { report.tooOld++; continue; }                         // Already inside local totals.
      map.set(x.id, x);
      report[`${key}Added`]++;
    }
    return [...map.values()];
  };
  const out = { attempts: join(local.attempts, inc.attempts, "attempts"), events: join(local.events, inc.events, "events"), practiceAttempts: join(local.practiceAttempts ?? [], inc.practiceAttempts, "practiceAttempts") };
  out.base = local.base;
  if (inc.base) {
    const localDetail = [...local.attempts, ...local.events].some((x) => x.ts < inc.base.prunedBefore);
    if (!local.base && !localDetail) out.base = inc.base;
    else if (inc.base.prunedBefore !== local.base?.prunedBefore) report.summaryIgnored = inc.base.totals.attempts > 0;
  }
  const s = new Map(local.sessions.map((x) => [x.id, x]));
  for (const x of inc.sessions) s.set(x.id, s.has(x.id) ? applySessionPatch(structuredClone(s.get(x.id)), x) : x);
  const e = new Map(local.errorStates.map((x) => [x.attemptId, x]));
  for (const x of inc.errorStates) {
    const old = e.get(x.attemptId);
    if (!old) { e.set(x.attemptId, x); continue; }
    const [top, low] = x.updatedAt > old.updatedAt ? [x, old] : [old, x];
    const keepBoth = low.note && top.note && !top.note.includes(low.note);
    e.set(x.attemptId, { ...top, note: keepBoth ? `${top.note}\n\n[Earlier Note] ${low.note}` : top.note || low.note });
  }
  const r = new Map(local.reviews.map((x) => [x.id, x]));
  for (const x of inc.reviews) if (!r.has(x.id) || x.updatedAt > (r.get(x.id).updatedAt ?? 0)) r.set(x.id, x);
  const newest = (mine, theirs, key) => { const map = new Map((mine ?? []).map((x) => [x[key], x])); for (const x of theirs) if (!map.has(x[key]) || (x.updatedAt ?? 0) > (map.get(x[key]).updatedAt ?? 0)) map.set(x[key], x); return [...map.values()]; };
  const practiceSessions = newest(local.practiceSessions, inc.practiceSessions, "id"), recommendationStates = newest(local.recommendationStates, inc.recommendationStates, "skillId");
  const profile = { ...local.profile, ...(inc.profile.courseResetAt > (local.profile.courseResetAt ?? 0) ? { courseResetAt: inc.profile.courseResetAt } : {}), createdAt: Math.min(local.profile.createdAt, inc.profile.createdAt), dismissed: { ...inc.profile.dismissed, ...local.profile.dismissed } };
  for (const [k, v] of Object.entries(inc.profile)) if (typeof v === "string" && k !== "id" && !profile[k]) profile[k] = v;
  return { data: { profile: { ...profile, id }, ...out, practiceSessions, recommendationStates, sessions: [...s.values()], errorStates: [...e.values()], reviews: [...r.values()] }, report };
}

/** Reads a file and describes what each choice would do. Changes nothing. */
export async function previewImport(fw, input) {
  const pkg = await parsePackage(input, { maxBytes: fw.config.maxImportBytes, now: fw.now(), fields: fw.profiles.fields });
  const warnings = [];
  if (pkg.applicationId !== fw.applicationId) warnings.push(`This file came from a different application (${pkg.applicationId || "unknown"}).`);
  if (pkg.course.id !== fw.manifest.courseId) warnings.push(`This file is for a different course (${pkg.course.title || pkg.course.id || "unknown"}). Its records will not count toward completion here.`);
  else if (pkg.course.version !== fw.manifest.version) warnings.push(`This file was made with course version ${pkg.course.version}. This course is version ${fw.manifest.version}. Records are kept either way.`);
  await fw.flush();
  const locals = await fw.profiles.list({ includeArchived: true });
  const items = [];
  for (const [index, st] of pkg.students.entries()) {
    const low = (x) => String(x ?? "").trim().toLowerCase();
    const sameId = locals.find((p) => p.id === st.profile.id);
    const similar = locals.filter((p) => p !== sameId && ((st.profile.studentId && low(p.studentId) === low(st.profile.studentId)) || low(p.displayName) === low(st.profile.displayName)));
    const target = sameId ?? similar[0] ?? null;
    let merge = null, identical = false;
    if (target) {
      const local = await fw.repo.readAll(target.id);
      merge = mergeData(local, st).report;
      const newer = st.errorStates.some((s) => !local.errorStates.some((x) => x.attemptId === s.attemptId && x.updatedAt >= s.updatedAt)) || st.reviews.some((r) => !local.reviews.some((x) => x.id === r.id && (x.updatedAt ?? 0) >= r.updatedAt)) || st.sessions.some((s) => !local.sessions.some((x) => x.id === s.id && x.activeMs >= s.activeMs));
      identical = !!sameId && !newer && merge.attemptsAdded + merge.eventsAdded + merge.practiceAttemptsAdded === 0 && !merge.summaryIgnored && !merge.tooOld;
    }
    const times = st.attempts.map((a) => a.ts);
    const totals = buildRollup("preview", st, st.base).totals;
    items.push({
      index, name: st.profile.displayName, studentId: st.profile.studentId ?? "", demo: !!st.profile.demo, developer: !!st.profile.developer, attempts: totals.attempts + totals.ungraded, detailed: st.attempts.length, sessions: st.sessions.length,
      from: times.length ? times.reduce((a, b) => Math.min(a, b)) : null, to: times.length ? times.reduce((a, b) => Math.max(a, b)) : null,
      conflict: sameId ? "same-profile" : similar.length ? "similar-profile" : null, target: target && { id: target.id, name: target.displayName, archived: !!target.archivedAt },
      merge, identical, warnings: st.profile.developer ? [...st.warnings, "This file holds developer testing records, not a student's work."] : st.warnings, suggested: st.profile.developer || identical ? "skip" : sameId ? "merge" : similar.length ? null : "new"
    });
  }
  return { kind: pkg.kind, exportedAt: pkg.exportedAt, applicationId: pkg.applicationId, course: pkg.course, preferences: pkg.preferences, warnings, items, students: pkg.students };
}

/**
 * Applies choices made from a preview.
 * @param decisions [{ index, action: "new" | "merge" | "replace" | "skip", targetId, confirm }]
 * A recovery snapshot is stored before any merge or replacement; if it cannot be
 * stored, that profile is left untouched.
 */
export async function applyImport(fw, preview, decisions, { applyPreferences = false } = {}) {
  const results = [];
  for (const d of decisions) {
    const st = preview.students[d.index], item = preview.items[d.index];
    if (!st) throw new Error("Unknown item in import decisions.");
    if (st.profile.developer && d.action !== "skip") throw new Error("Developer testing records cannot be imported into student profiles.");
    if (d.action === "skip") { results.push({ index: d.index, action: "skip", name: item.name }); continue; }
    if (d.action === "new") {
      const taken = await fw.repo.getProfile(st.profile.id);
      const profile = { ...st.profile, id: taken ? uuid() : st.profile.id, displayName: taken || item.conflict ? `${st.profile.displayName} (Imported)`.slice(0, 80) : st.profile.displayName, importedAt: fw.now() };
      await fw.repo.writeAll(profile.id, { ...st, profile });
      results.push({ index: d.index, action: "new", profileId: profile.id, name: profile.displayName, attemptsAdded: st.attempts.length });
      continue;
    }
    if (d.action !== "merge" && d.action !== "replace") throw new Error(`Unknown import action "${d.action}".`);
    const targetId = d.targetId ?? item.target?.id;
    if (!targetId) throw new Error("Choose which profile to update.");
    if (d.action === "replace" && d.confirm !== true) throw new Error("Replacing a profile needs { confirm: true }.");
    results.push({ index: d.index, ...(await updateProfile(fw, targetId, d.action === "merge" ? "Before Import Merge" : "Before Import Replacement", (local) => (d.action === "merge" ? mergeData(local, st) : { data: { ...st, profile: { ...st.profile, id: targetId, archivedAt: local.profile.archivedAt } }, report: { attemptsAdded: st.attempts.length } }))), action: d.action });
  }
  if (applyPreferences && preview.preferences.theme) fw.setTheme(preview.preferences.theme);
  fw.changed("profiles");
  return results;
}

async function updateProfile(fw, id, reason, make) {
  const active = fw.profiles.current?.id === id;
  if (active) await fw.leaveProfile();
  try {
    const local = await fw.repo.readAll(id);
    if (!local.profile) throw new Error("Profile not found.");
    const snapshotId = await fw.repo.addSnapshot(id, reason, local, fw.config.snapshotLimit);
    const { data, report } = make(local);
    await fw.repo.writeAll(id, data);
    if (active) fw.profiles.current = data.profile;
    fw.changed("data", id);
    return { profileId: id, name: data.profile.displayName, snapshotId, ...report };
  } finally {
    if (active) await fw.enterProfile(fw.profiles.current);
  }
}
/** Puts a profile back to a snapshot. The current state is saved as a new snapshot first. */
export async function restoreSnapshot(fw, snapshotId) {
  const snap = await fw.repo.getSnapshot(snapshotId);
  if (!snap) throw new Error("That snapshot no longer exists.");
  return updateProfile(fw, snap.profileId, "Before Snapshot Restore", () => ({ data: { ...snap.payload, profile: { ...snap.payload.profile, id: snap.profileId } }, report: {} }));
}
