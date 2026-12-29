import { EVENT_TYPES as T, EventError, fingerprint, isAttempt, normalizeEvent, storeFor } from "./events.js";
import { ActiveClock } from "./clock.js";
import { uuid } from "./util.js";

const CONTEXT = {
  [T.EXERCISE_STARTED]: "exercise", [T.PRACTICE_STARTED]: "exercise", [T.RETRY_INITIATED]: "exercise",
  [T.TUTORIAL_STARTED]: "other", [T.TUTORIAL_COMPLETED]: "other",
  [T.FEEDBACK_DISPLAYED]: "review", [T.REVIEW_OPENED]: "review", [T.REVIEW_COMPLETED]: "other",
  [T.EXERCISE_ABANDONED]: "other", [T.PRACTICE_COMPLETED]: "other"
};
const RETRY_DELAYS = [5000, 20000, 60000];

/** Receives events synchronously, queues them, and writes in batches. */
export class Tracker {
  constructor(fw) {
    this.fw = fw;
    this.tabId = uuid().slice(0, 8);
    this.session = null;
    this.resumable = null;
    this.queue = [];
    this.inflight = [];
    this.timer = null;
    this.dueAt = Infinity;
    this.failures = 0;
    this.recentIds = new Set();
    this.recentPrints = new Map();
    this.hints = new Map();
    this.stats = { recorded: 0, duplicates: 0, rejected: 0 };
    const doc = globalThis.document;
    this.clock = new ActiveClock({
      now: fw.now, inactivityMs: fw.config.inactivityMs,
      isVisible: () => !doc || doc.visibilityState !== "hidden",
      onClaim: (t) => fw.broadcast({ kind: "clock", t }),
      onActivity: (t) => { if (this.session && t - this.lastSaved > fw.config.timeSaveMs) this.#schedule(0); }
    });
    this.lastSaved = 0;
  }

  record(input) {
    if (!this.fw.config.analyticsEnabled) return null;
    // { developer: true } on one event files it under developer testing.
    const testing = input?.developer === true && !this.fw.developer.active;
    const profile = testing ? this.fw.developer.profile : this.fw.profiles.current;
    let e;
    try {
      if (!profile) throw new EventError("No active profile. Create, select or start a guest profile first.");
      if (!testing && !this.session && this.fw.config.autoSession && input?.type !== T.SESSION_ENDED) this.startSession();
      e = normalizeEvent(input, { profileId: profile.id, sessionId: testing ? undefined : this.session?.id, courseVersion: this.fw.manifest.version, now: this.fw.now() });
    } catch (err) {
      this.stats.rejected++;
      if (this.fw.config.strict) throw err;
      this.fw.bus.emit("event-rejected", { error: err, input });
      console.warn(`[LearningFramework] event ignored: ${err.message}`);
      return null;
    }
    if (this.#isDuplicate(e, !input.id)) { this.stats.duplicates++; return null; }

    if (isAttempt(e)) {
      const ex = e.exerciseId ? this.fw.manifest.exercise(e.exerciseId) : null;
      const given = Array.isArray(input.skills) ? input.skills.length : Object.keys(input.skills ?? {}).length;
      if (given > (e.skills?.length ?? 0)) console.warn(`[LearningFramework] ${given - (e.skills?.length ?? 0)} skill result(s) were ignored: each needs a unique id.`);
      if (ex) { e.levelId ??= ex.levelId; e.stageId ??= ex.stageId; if (!ex.graded && e.graded === undefined) e.graded = false; }
      const key = e.exerciseId ?? e.stageId;
      if (e.hintsUsed === undefined && this.hints.has(key)) e.hintsUsed = this.hints.get(key);
      this.hints.delete(key);
      if (!e.attemptNumber && storeFor(e) === "attempts") {
        // Provisional: the stored number is settled inside the write transaction.
        e.autoNumber = true;
        const u = this.fw.rollup?.units[e.exerciseId ?? `stage:${e.stageId}`];
        e.attemptNumber = (u ? u.n + u.u : 0) + 1 + this.pending(profile.id).filter((q) => storeFor(q) === "attempts" && q.exerciseId === e.exerciseId && q.stageId === e.stageId).length;
      }
      this.clock.setContext("review");
    } else if (e.type === T.HINT_REQUESTED) {
      const key = e.exerciseId ?? e.stageId;
      this.hints.set(key, (this.hints.get(key) ?? 0) + 1);
    }
    if (CONTEXT[e.type]) this.clock.setContext(CONTEXT[e.type]);
    if (!testing) this.clock.activity();

    this.queue.push(e);
    this.stats.recorded++;
    const important = isAttempt(e) || e.type.endsWith(".completed");
    this.#schedule(important ? this.fw.config.attemptFlushMs : this.fw.config.flushMs);
    this.fw.bus.emit("event", e);
    return e;
  }

  #isDuplicate(e, generatedId) {
    if (this.recentIds.has(e.id)) return true;
    this.recentIds.add(e.id);
    if (this.recentIds.size > 2000) this.recentIds.delete(this.recentIds.values().next().value);
    const win = this.fw.config.duplicateWindowMs;
    if (!generatedId || !win) return false;
    const fp = fingerprint(e), last = this.recentPrints.get(fp), now = this.fw.now();
    this.recentPrints.delete(fp);
    this.recentPrints.set(fp, now);
    if (this.recentPrints.size > 50) this.recentPrints.delete(this.recentPrints.keys().next().value);
    return last !== undefined && now - last < win;
  }
  pending(profileId) { return [...this.inflight, ...this.queue].filter((e) => e.profileId === profileId); }

  // ---- Sessions ----
  startSession({ resume = true } = {}) {
    if (this.session) return this.session;
    const p = this.fw.profiles.current;
    if (!p || !this.fw.config.analyticsEnabled) return null;
    const now = this.fw.now(), r = this.resumable;
    this.resumable = null;
    const reuse = resume && r && r.profileId === p.id && now - r.lastSeenAt <= this.fw.config.resumeWindowMs;
    this.session = { id: reuse ? r.id : uuid(), profileId: p.id, startedAt: reuse ? r.startedAt : now, resumed: !!reuse };
    this.clock.start();
    if (!reuse) { this.record({ type: T.SESSION_STARTED }); this.fw.broadcast({ kind: "session-started", ...this.session }); }
    this.fw.bus.emit("session", { state: reuse ? "resumed" : "started", session: this.session });
    return this.session;
  }
  /** Ends the session. The returned promise resolves once it is stored. */
  endSession() {
    if (!this.session) return Promise.resolve();
    this.record({ type: T.SESSION_ENDED });
    this.clock.stop();
    const s = this.session;
    this.ended = [...(this.ended ?? []), this.#patch("ended")];
    this.session = null;
    this.fw.broadcast({ kind: "session-ended", id: s.id });
    this.fw.bus.emit("session", { state: "ended", session: s });
    return this.flush();
  }
  /** Another tab ended the shared session; the next event here starts a new one. */
  dropSession(id) { if (this.session?.id === id) { this.clock.stop(); this.ended = [...(this.ended ?? []), this.#patch("ended")]; this.session = null; this.#schedule(0); } }

  #patch(status = "open") {
    const s = this.session;
    if (!s) return null;
    this.clock.settle();
    return { id: s.id, profileId: s.profileId, startedAt: s.startedAt, lastSeenAt: this.fw.now(), courseVersion: this.fw.manifest.version, status, ...(status !== "open" ? { endedAt: this.fw.now() } : {}), parts: { [this.tabId]: { ...this.clock.parts } } };
  }

  // ---- Batched writes ----
  #schedule(ms) {
    const due = Date.now() + ms;
    if (this.timer && due >= this.dueAt) return;
    clearTimeout(this.timer);
    this.dueAt = due;
    this.timer = setTimeout(() => { this.timer = null; this.dueAt = Infinity; this.flush(); }, ms);
  }
  flush() {
    // One write at a time; later callers wait for a pass that includes their events.
    this.chain = (this.chain ?? Promise.resolve()).then(() => this.#write());
    return this.chain;
  }
  async #write() {
    clearTimeout(this.timer);
    this.timer = null;
    this.dueAt = Infinity;
    const live = this.#patch();
    const patches = [...(this.ended ?? []), ...(live ? [live] : [])];
    if (!this.queue.length && !patches.length) return true;
    this.inflight = this.queue;
    this.queue = [];
    const endedBefore = this.ended;
    this.ended = null;
    const ids = new Set([...this.inflight, ...patches].map((x) => x.profileId));
    for (const id of ids) {
      const events = this.inflight.filter((e) => e.profileId === id);
      try {
        if (this.fw.developer.owns(id)) await this.fw.developer.ready();
        const res = await this.fw.repoFor(id).commit(id, { events, sessions: patches.filter((p) => p.profileId === id) });
        this.inflight = this.inflight.filter((e) => e.profileId !== id);
        if (id === this.fw.profiles.current?.id) this.fw.rollup = res.rollup;
        if (events.length) this.fw.changed("data", id);
      } catch (error) {
        this.queue = [...this.inflight, ...this.queue];
        this.inflight = [];
        this.ended = [...(endedBefore ?? []), ...(this.ended ?? [])];
        this.failures++;
        this.writeJournal();
        this.fw.storageError(error, { pendingEvents: this.queue.length });
        // A few spaced retries, then wait for the next event. No endless polling.
        if (this.failures <= RETRY_DELAYS.length) this.#schedule(RETRY_DELAYS[this.failures - 1]);
        return false;
      }
    }
    if (this.failures) { this.failures = 0; this.fw.bus.emit("storage-recovered", {}); }
    this.lastSaved = this.fw.now();
    if (this.journaled) { this.fw.prefs.remove(`journal:${this.tabId}`); this.journaled = false; }
    return true;
  }

  // ---- Crash safety ----
  /** Synchronous copy of unsaved work, used when the page may be closing. */
  writeJournal() {
    const events = [...this.inflight, ...this.queue].filter((e) => !/^(guest|developer)-/.test(e.profileId)).slice(-2000);
    const live = this.#patch();
    const sessions = [...(this.ended ?? []), ...(live ? [live] : [])].filter((s) => !/^(guest|developer)-/.test(s.profileId));
    if (!events.length && !sessions.length) return;
    this.journaled = this.fw.prefs.set(`journal:${this.tabId}`, { events, sessions });
  }
  /** Replays journals from closed pages. Safe to repeat: ids and time counters are idempotent. */
  async replayJournals() {
    let restored = 0;
    for (const key of this.fw.prefs.keys().filter((k) => k.startsWith("journal:"))) {
      const j = this.fw.prefs.get(key);
      try {
        const ids = new Set([...(j?.events ?? []), ...(j?.sessions ?? [])].map((x) => x.profileId));
        for (const id of ids) {
          if (!(await this.fw.repo.getProfile(id))) continue;
          const r = await this.fw.repo.commit(id, { events: j.events.filter((e) => e.profileId === id), sessions: j.sessions.filter((s) => s.profileId === id) });
          restored += r.accepted;
        }
        this.fw.prefs.remove(key);
      } catch (e) { this.fw.storageError(e, { journal: key }); }
    }
    return restored;
  }
  destroy() { clearTimeout(this.timer); this.clock.stop(); }
}
