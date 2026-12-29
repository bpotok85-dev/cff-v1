import { isAttempt, storeFor } from "./events.js";
import { buildRollup, clearProgression, emptyRollup, foldEvent, foldTime, progressionOnly } from "./rollup.js";
import { MAX_KEY, PROFILE_STORES } from "../storage/schema.js";
import { DAY_MS, uuid } from "./util.js";

const TIME = [["activeMs", "a"], ["exerciseMs", "e"], ["reviewMs", "r"]];
/** Stores a rollup is computed from. */
const REBUILD = ["attempts", "events", "sessions", "practiceAttempts", "profiles"];
const baseId = (pid) => `${pid}#base`;

/** Applies a tab's absolute time counters. Replaying the same patch changes nothing. */
export function applySessionPatch(old, patch) {
  const s = old ?? { profileId: patch.profileId, id: patch.id, startedAt: patch.startedAt, endedAt: null, status: "open", parts: {}, activeMs: 0, exerciseMs: 0, reviewMs: 0 };
  if (patch.courseVersion) s.courseVersion = patch.courseVersion;
  s.startedAt = Math.min(s.startedAt, patch.startedAt ?? s.startedAt);
  s.lastSeenAt = Math.max(s.lastSeenAt ?? 0, patch.lastSeenAt ?? s.startedAt);
  for (const [tab, p] of Object.entries(patch.parts ?? {})) {
    const cur = (s.parts[tab] ??= { a: 0, e: 0, r: 0 });
    for (const k of ["a", "e", "r"]) cur[k] = Math.max(cur[k], Math.round(p[k] ?? 0));
  }
  for (const [field, k] of TIME) s[field] = Object.values(s.parts).reduce((n, p) => n + (p[k] ?? 0), 0);
  if (patch.status && patch.status !== "open") { s.status = patch.status; s.endedAt = Math.max(s.endedAt ?? 0, patch.endedAt ?? s.lastSeenAt); }
  return s;
}

/** Records one result on its practice session, in the same transaction as the attempt. */
function addPracticeResult(s, e) {
  const results = [...(s.results ?? []), { id: e.id, ts: e.ts, passed: e.result === "passed", skills: (e.skills ?? []).filter((x) => typeof x.passed === "boolean").map((x) => [x.id, x.passed ? 1 : 0]) }].sort((a, b) => a.ts - b.ts);
  return { ...s, results, done: results.length, updatedAt: Math.max(s.updatedAt ?? 0, e.ts) };
}

/** All reads and writes for learner records. Every method takes a profileId. */
export class Repository {
  constructor(storage) { this.storage = storage; }

  // ---- Profiles ----
  listProfiles() {
    return this.storage.tx(["profiles", "rollups"], "readonly", async (t) => {
      const list = await t.query("profiles");
      const out = [];
      for (const p of list) {
        const r = await t.get("rollups", p.id);
        out.push({ ...p, lastActivityAt: r?.lastTs ?? null, totalLearningMs: r?.time.activeMs ?? 0 });
      }
      return out.sort((a, b) => (b.lastActivityAt ?? b.createdAt) - (a.lastActivityAt ?? a.createdAt));
    });
  }
  getProfile(id) { return this.storage.tx(["profiles"], "readonly", (t) => t.get("profiles", id)); }
  putProfile(p) { return this.storage.tx(["profiles"], "readwrite", (t) => t.put("profiles", p)); }
  updateProfile(id, fn) {
    return this.storage.tx(["profiles"], "readwrite", async (t) => {
      const p = await t.get("profiles", id);
      if (!p) throw new Error("Profile not found.");
      const next = { ...p, ...fn(p), id, updatedAt: Date.now() };
      await t.put("profiles", next);
      return next;
    });
  }
  deleteProfile(id) {
    return this.storage.tx([...PROFILE_STORES, "profiles", "rollups", "snapshots"], "readwrite", async (t) => {
      await this.#clear(t, id);
      await t.delete("profiles", id);
      for (const s of await t.query("snapshots", { index: "byProfile", lower: [id], upper: [id, MAX_KEY] })) await t.delete("snapshots", s.id);
    });
  }
  resetProgress(id) {
    return this.storage.tx([...PROFILE_STORES, "rollups"], "readwrite", (t) => this.#clear(t, id));
  }
  async #clear(t, id) {
    for (const s of PROFILE_STORES) await t.deletePrefix(s, id);
    await t.delete("rollups", id);
    await t.delete("rollups", baseId(id));
  }

  // ---- Recording ----
  /**
   * Stores a batch atomically with its rollup. The rollup is read inside the same
   * transaction, so several tabs can write to one profile without losing counts.
   */
  commit(profileId, { events = [], sessions = [] }) {
    // Practice stores join the transaction only when needed, so ordinary writes stay small.
    const practice = events.some((e) => storeFor(e) === "practiceAttempts") ? ["practiceAttempts", "practiceSessions"] : [];
    return this.storage.tx(["attempts", "events", "sessions", "rollups", ...practice], "readwrite", async (t) => {
      const r = (await t.get("rollups", profileId)) ?? emptyRollup(profileId);
      let accepted = 0, duplicates = 0;
      for (const item of events) {
        const e = { ...item, profileId };
        const auto = e.autoNumber;
        delete e.autoNumber;
        const store = storeFor(e);
        if (await t.get(store, [profileId, e.id])) { duplicates++; continue; }
        if (store !== "events" && (auto || !e.attemptNumber)) {
          e.attemptNumber = store === "practiceAttempts" ? 1 : ((u) => (u ? u.n + u.u : 0))(r.units[e.exerciseId ?? `stage:${e.stageId}`]) + 1;
        }
        foldEvent(r, e);
        await t.put(store, e);
        if (store === "practiceAttempts" && e.practiceSessionId) {
          const s = await t.get("practiceSessions", [profileId, e.practiceSessionId]);
          if (s) await t.put("practiceSessions", addPracticeResult(s, e));
        }
        accepted++;
      }
      for (const patch of sessions) {
        const old = await t.get("sessions", [profileId, patch.id]);
        const before = old ? { activeMs: old.activeMs, exerciseMs: old.exerciseMs, reviewMs: old.reviewMs } : { activeMs: 0, exerciseMs: 0, reviewMs: 0 };
        const s = applySessionPatch(old, { ...patch, profileId });
        if (!old) r.sessions++;
        foldTime(r, { activeMs: s.activeMs - before.activeMs, exerciseMs: s.exerciseMs - before.exerciseMs, reviewMs: s.reviewMs - before.reviewMs }, s.lastSeenAt);
        await t.put("sessions", s);
      }
      await t.put("rollups", r);
      return { accepted, duplicates, rollup: r };
    });
  }
  /** Compares the running summary with one rebuilt from the records, and can repair it. */
  verify(id, { repair = false } = {}) {
    return this.storage.tx([...REBUILD, "rollups"], "readwrite", async (t) => {
      const have = await t.get("rollups", id), want = await this.#compute(t, id);
      const pick = (r) => JSON.stringify(r ? [r.totals, r.practice ?? { n: 0, p: 0 }, r.time, Object.entries(r.units).map(([k, u]) => [k, u.n, u.p, u.passedAt]).sort(), Object.entries(r.skills ?? {}).map(([k, s]) => [k, s.n, s.p]).sort()] : null);
      const ok = pick(have) === pick(want) || (!have && want.totals.attempts === 0 && !want.practice.n);
      if (!ok && repair) await t.put("rollups", want);
      return { ok, repaired: !ok && repair };
    });
  }
  async getRollup(id) {
    return (await this.storage.tx(["rollups"], "readonly", (t) => t.get("rollups", id))) ?? emptyRollup(id);
  }
  rebuildRollup(id) {
    return this.storage.tx([...REBUILD, "rollups"], "readwrite", (t) => this.#rebuild(t, id));
  }
  async #compute(t, id) {
    const range = { lower: [id], upper: [id, MAX_KEY] }, base = await t.get("rollups", baseId(id)), raw = {};
    for (const s of ["attempts", "events", "sessions", "practiceAttempts"]) raw[s] = await t.query(s, range);
    const r = buildRollup(id, raw, base, { courseResetAt: (await t.get("profiles", id))?.courseResetAt ?? null });
    if (base?.prunedBefore) r.prunedBefore = base.prunedBefore;
    return r;
  }
  async #rebuild(t, id) {
    const r = await this.#compute(t, id);
    await t.put("rollups", r);
    return r;
  }

  // ---- Resets: each clears one kind of record and leaves the others ----
  /** Completion starts again. Attempts, skills and practice stay in the statistics. */
  resetCourse(id, now) {
    return this.storage.tx([...REBUILD, "rollups"], "readwrite", async (t) => {
      const p = await t.get("profiles", id), base = await t.get("rollups", baseId(id));
      await t.put("profiles", { ...p, courseResetAt: now, updatedAt: now });
      if (base) await t.put("rollups", clearProgression(base));
      return this.#rebuild(t, id);
    });
  }
  /** Attempts, events, mistakes, reviews and time go. Completion and practice stay. */
  resetAnalytics(id, now) {
    return this.storage.tx([...REBUILD, "errorStates", "reviews", "rollups"], "readwrite", async (t) => {
      const base = { ...progressionOnly(await this.#compute(t, id), now + 1), profileId: baseId(id) };
      for (const s of ["attempts", "events", "sessions", "errorStates", "reviews"]) await t.deletePrefix(s, id);
      await t.put("rollups", base);
      return this.#rebuild(t, id);
    });
  }
  /** Practice results, sessions and recommendation choices go. Everything else stays. */
  resetPractice(id) {
    return this.storage.tx([...REBUILD, "practiceSessions", "recommendationStates", "rollups"], "readwrite", async (t) => {
      for (const s of ["practiceAttempts", "practiceSessions", "recommendationStates"]) await t.deletePrefix(s, id);
      return this.#rebuild(t, id);
    });
  }

  // ---- Practice sessions and recommendation state ----
  putPracticeSession(id, s) { return this.storage.tx(["practiceSessions"], "readwrite", (t) => t.put("practiceSessions", { ...s, profileId: id })); }
  updatePracticeSession(id, sid, fn) {
    return this.storage.tx(["practiceSessions"], "readwrite", async (t) => {
      const s = await t.get("practiceSessions", [id, sid]);
      if (!s) throw new Error("Practice session not found.");
      const next = { ...s, ...fn(s) };
      await t.put("practiceSessions", next);
      return next;
    });
  }
  getPracticeSession(id, sid) { return this.storage.tx(["practiceSessions"], "readonly", (t) => t.get("practiceSessions", [id, sid])); }
  listPracticeSessions(id, { limit } = {}) { return this.storage.tx(["practiceSessions"], "readonly", (t) => t.query("practiceSessions", { index: "byTime", lower: [id], upper: [id, MAX_KEY], reverse: true, limit })); }
  queryPracticeAttempts(id, { sessionId, from = -8.64e15, to = 8.64e15, result, filter, limit, offset, reverse = false } = {}) {
    const pre = sessionId ? [id, sessionId] : [id], f = result ? (a) => a.result === result && (!filter || filter(a)) : filter;
    return this.storage.tx(["practiceAttempts"], "readonly", (t) => t.query("practiceAttempts", { index: sessionId ? "bySession" : "byTime", lower: [...pre, from], upper: [...pre, to], filter: f, limit, offset, reverse }));
  }
  async getRecommendationStates(id) { return Object.fromEntries((await this.storage.tx(["recommendationStates"], "readonly", (t) => t.query("recommendationStates", { lower: [id], upper: [id, MAX_KEY] }))).map((s) => [s.skillId, s])); }
  setRecommendationState(id, skillId, state) { return this.storage.tx(["recommendationStates"], "readwrite", (t) => t.put("recommendationStates", { ...state, profileId: id, skillId, updatedAt: state.at })); }

  // ---- Queries ----
  /** Uses the narrowest index available. `from` and `to` are inclusive epoch ms. */
  queryAttempts(id, { from = -8.64e15, to = 8.64e15, result, stageId, exerciseId, filter, limit, offset, reverse = false } = {}) {
    const [index, key] = exerciseId ? ["byExercise", exerciseId] : stageId ? ["byStage", stageId] : result ? ["byResult", result] : ["byTime", null];
    const pre = key === null ? [id] : [id, key];
    const f = result && (exerciseId || stageId) ? (a) => a.result === result && (!filter || filter(a)) : filter;
    return this.storage.tx(["attempts"], "readonly", (t) => t.query("attempts", { index, lower: [...pre, from], upper: [...pre, to], limit, offset, reverse, filter: f }));
  }
  getAttempt(id, attemptId) { return this.storage.tx(["attempts"], "readonly", (t) => t.get("attempts", [id, attemptId])); }
  countAttempts(id) { return this.storage.tx(["attempts"], "readonly", (t) => t.count("attempts", { lower: [id], upper: [id, MAX_KEY] })); }
  queryEvents(id, { type, from = -8.64e15, to = 8.64e15, limit, reverse = false } = {}) {
    const pre = type ? [id, type] : [id];
    return this.storage.tx(["events"], "readonly", (t) => t.query("events", { index: type ? "byType" : "byTime", lower: [...pre, from], upper: [...pre, to], limit, reverse }));
  }
  getSessions(id) { return this.storage.tx(["sessions"], "readonly", (t) => t.query("sessions", { index: "byTime", lower: [id], upper: [id, MAX_KEY] })); }

  /** Closes sessions left open by a crash, using the last time they were seen. */
  recoverSessions(id, { now, resumeWindowMs }) {
    return this.storage.tx(["sessions"], "readwrite", async (t) => {
      let resumable = null, recovered = 0;
      for (const s of await t.query("sessions", { lower: [id], upper: [id, MAX_KEY], filter: (x) => x.status === "open" })) {
        if (now - s.lastSeenAt <= resumeWindowMs) { if (!resumable || s.lastSeenAt > resumable.lastSeenAt) resumable = s; continue; }
        s.status = "recovered";
        s.endedAt = s.lastSeenAt;
        await t.put("sessions", s);
        recovered++;
      }
      return { resumable, recovered };
    });
  }

  // ---- Error review state: kept apart so attempt history is never edited ----
  async getErrorStates(id) {
    const list = await this.storage.tx(["errorStates"], "readonly", (t) => t.query("errorStates", { lower: [id], upper: [id, MAX_KEY] }));
    return new Map(list.map((s) => [s.attemptId, s]));
  }
  setErrorState(id, attemptIds, patch) {
    return this.storage.tx(["errorStates"], "readwrite", async (t) => {
      for (const attemptId of [].concat(attemptIds)) {
        const s = (await t.get("errorStates", [id, attemptId])) ?? { profileId: id, attemptId, reviewed: false, reviewedAt: null, note: "" };
        await t.put("errorStates", { ...s, ...patch, updatedAt: Date.now() });
      }
    });
  }

  // ---- After-action reviews ----
  saveReview(id, review) {
    const rec = { ...review, profileId: id, id: review.id ?? uuid(), ts: review.ts ?? Date.now(), updatedAt: Date.now() };
    return this.storage.tx(["reviews"], "readwrite", async (t) => { await t.put("reviews", rec); return rec; });
  }
  getReviews(id, { limit } = {}) { return this.storage.tx(["reviews"], "readonly", (t) => t.query("reviews", { index: "byTime", lower: [id], upper: [id, MAX_KEY], reverse: true, limit })); }
  getReview(id, reviewId) { return this.storage.tx(["reviews"], "readonly", (t) => t.get("reviews", [id, reviewId])); }

  // ---- Whole-profile transfer ----
  readAll(id) {
    return this.storage.tx([...PROFILE_STORES, "profiles", "rollups"], "readonly", async (t) => {
      const range = { lower: [id], upper: [id, MAX_KEY] };
      const out = { profile: await t.get("profiles", id), rollup: (await t.get("rollups", id)) ?? emptyRollup(id), base: (await t.get("rollups", baseId(id))) ?? null };
      for (const s of PROFILE_STORES) out[s] = await t.query(s, range);
      return out;
    });
  }
  /** Replaces everything held for a profile in one transaction. */
  writeAll(id, data) {
    const own = (list) => (list ?? []).map((x) => ({ ...x, profileId: id }));
    return this.storage.tx([...PROFILE_STORES, "profiles", "rollups"], "readwrite", async (t) => {
      await this.#clear(t, id);
      if (data.profile) await t.put("profiles", { ...data.profile, id });
      const raw = {};
      for (const s of PROFILE_STORES) {
        raw[s] = own(data[s]);
        // Issue puts together; awaiting each one individually is far slower.
        let last;
        for (const rec of raw[s]) last = t.put(s, rec);
        await last;
      }
      const base = data.base ? { ...data.base, profileId: baseId(id) } : null;
      if (base) await t.put("rollups", base);
      const r = buildRollup(id, raw, data.base, { courseResetAt: data.profile?.courseResetAt ?? null });
      if (data.base?.prunedBefore) r.prunedBefore = data.base.prunedBefore;
      await t.put("rollups", r);
      return r;
    });
  }

  /** Folds old detail into a base summary, then deletes it. Totals do not change. */
  prune(id, { maxAgeDays = null, maxAttempts = null, now = Date.now() }) {
    return this.storage.tx([...REBUILD, "errorStates", "rollups"], "readwrite", async (t) => {
      const range = { lower: [id], upper: [id, MAX_KEY], index: "byTime" }, courseResetAt = (await t.get("profiles", id))?.courseResetAt ?? null;
      const attempts = await t.query("attempts", range);
      let cutoff = maxAgeDays ? now - maxAgeDays * DAY_MS : -Infinity;
      if (maxAttempts && attempts.length > maxAttempts) cutoff = Math.max(cutoff, attempts[attempts.length - maxAttempts].ts);
      const oldA = attempts.filter((a) => a.ts < cutoff);
      const oldE = (await t.query("events", range)).filter((e) => e.ts < cutoff), oldP = (await t.query("practiceAttempts", range)).filter((e) => e.ts < cutoff);
      if (!oldA.length && !oldE.length && !oldP.length) return { removed: 0 };
      const prev = await t.get("rollups", baseId(id));
      const base = { ...buildRollup(id, { attempts: oldA, events: oldE, practiceAttempts: oldP }, prev, { courseResetAt }), profileId: baseId(id), prunedBefore: cutoff };
      await t.put("rollups", base);
      for (const a of oldA) { await t.delete("attempts", [id, a.id]); await t.delete("errorStates", [id, a.id]); }
      for (const e of oldE) await t.delete("events", [id, e.id]);
      for (const e of oldP) await t.delete("practiceAttempts", [id, e.id]);
      await this.#rebuild(t, id);
      return { removed: oldA.length + oldE.length + oldP.length, attempts: oldA.length };
    });
  }

  // ---- Recovery snapshots ----
  async addSnapshot(id, reason, payload, keep = 5) {
    const rec = { id: uuid(), profileId: id, ts: Date.now(), reason, payload };
    await this.storage.tx(["snapshots"], "readwrite", async (t) => {
      await t.put("snapshots", rec);
      const all = await t.query("snapshots", { index: "byProfile", lower: [id], upper: [id, MAX_KEY] });
      for (const s of all.slice(0, Math.max(0, all.length - keep))) await t.delete("snapshots", s.id);
    });
    return rec.id;
  }
  async listSnapshots(id) {
    const all = await this.storage.tx(["snapshots"], "readonly", (t) => t.query("snapshots", id ? { index: "byProfile", lower: [id], upper: [id, MAX_KEY] } : {}));
    return all.map(({ payload, ...s }) => ({ ...s, attempts: payload.attempts?.length ?? 0, name: payload.profile?.displayName ?? "" })).reverse();
  }
  getSnapshot(sid) { return this.storage.tx(["snapshots"], "readonly", (t) => t.get("snapshots", sid)); }
  deleteSnapshot(sid) { return this.storage.tx(["snapshots"], "readwrite", (t) => t.delete("snapshots", sid)); }

  usage() {
    const stores = ["profiles", ...PROFILE_STORES, "snapshots"];
    return this.storage.tx(stores, "readonly", async (t) => {
      const out = {};
      for (const s of stores) out[s] = await t.count(s);
      return out;
    });
  }
}
