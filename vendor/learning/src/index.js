import { Emitter } from "./core/emitter.js";
import { CourseManifest } from "./core/manifest.js";
import { ProfileManager } from "./core/profiles.js";
import { Repository } from "./core/repository.js";
import { Tracker } from "./core/tracker.js";
import { TabChannel } from "./core/channel.js";
import { LearnerSource } from "./core/source.js";
import { PracticeManager, RecommendationManager, SkillManager } from "./core/practice.js";
import { DeveloperMode } from "./core/developer.js";
import { Preferences } from "./storage/prefs.js";
import { openStorage, MemoryStorage } from "./storage/index.js";
import { INSTRUCTOR_DB_VERSION, INSTRUCTOR_SCHEMA, LEARNER_DB_VERSION, LEARNER_SCHEMA } from "./storage/schema.js";

export { EVENT_TYPES } from "./core/events.js";
export { CourseManifest, validateManifest, ManifestError } from "./core/manifest.js";
export { DEFAULT_PROFILE_FIELDS } from "./core/profiles.js";
export { STATUS } from "./core/progress.js";
export { LegacyLocalStorageAdapter } from "./adapters/legacy-localstorage.js";
export { SKILL_DEFAULTS } from "./analytics/skills.js";
export { SUSTAINMENT_DEFAULTS } from "./analytics/sustainment.js";
export const VERSION = "1.1.0";

const THEMES = ["dark", "olive", "light"];
const DEFAULTS = {
  mode: "full",                  // "analytics-only": the host owns progression; nothing is inferred.
  environment: "student",        // "developer": a separate database for the whole page.
  skills: {},                    // See SKILL_DEFAULTS.
  sustainment: {},               // See SUSTAINMENT_DEFAULTS.
  appearance: null,              // { colors, fonts, fontSize, spacing, radius }
  storage: "indexedDB",
  theme: "dark",
  analyticsEnabled: true,
  autoSession: true,             // Start a session on the first event if the host did not.
  strict: false,                 // true: invalid events throw instead of being reported.
  inactivityMs: 120000,          // Active time stops this long after the last input.
  resumeWindowMs: 600000,        // Reloading within this window continues the same session.
  timeSaveMs: 20000,             // While active, save learning time at most this often.
  attemptFlushMs: 40,            // Write delay for attempts and completions.
  flushMs: 1500,                 // Write delay for everything else.
  duplicateWindowMs: 60,         // Drops identical events without ids this close together.
  retention: { maxAgeDays: null, maxAttempts: null },
  snapshotLimit: 5,
  maxImportBytes: 50 * 1024 * 1024,
  recommendations: true,
  rules: {},
  callbacks: {},
  now: () => Date.now()
};

export class LearningFramework {
  /** Opens storage, restores the last profile (or starts a guest) and recovers unsaved work. */
  static async create(options) {
    if (!options?.applicationId) throw new Error("applicationId is required.");
    if (!options.courseManifest && options.mode !== "analytics-only") throw new Error("courseManifest is required.");
    const fw = new LearningFramework(options);
    await fw.#open();
    return fw;
  }

  constructor(options) {
    this.config = { ...DEFAULTS, ...options, retention: { ...DEFAULTS.retention, ...options.retention } };
    this.applicationId = options.applicationId;
    if (!["full", "analytics-only"].includes(this.config.mode)) throw new Error(`Unknown mode "${this.config.mode}".`);
    this.analyticsOnly = this.config.mode === "analytics-only";
    // Developer pages get their own database, preferences and tab channel.
    this.namespace = this.config.environment === "developer" ? `${options.applicationId}-developer` : options.applicationId;
    this.now = this.config.now;
    this.manifest = options.courseManifest instanceof CourseManifest ? options.courseManifest : new CourseManifest(options.courseManifest ?? { courseId: options.applicationId, version: "1", levels: [] });
    this.callbacks = this.config.callbacks;
    this.bus = new Emitter();
    this.prefs = new Preferences(`lf:${this.namespace}:`, options.localStorage);
    this.theme = this.prefs.get("theme") ?? this.config.theme;
    this.rollup = null;
    this.guestRepo = null;
    this.profiles = new ProfileManager(this);
    this.skills = new SkillManager(this);
    this.recommendations = new RecommendationManager(this);
    this.practice = new PracticeManager(this);
    this.developer = new DeveloperMode(this);
    this.tracker = new Tracker(this);
    this.session = {
      start: (o) => this.tracker.startSession(o),
      end: () => this.tracker.endSession(),
      setContext: (c) => this.tracker.clock.setContext(c)
    };
    Object.defineProperty(this.session, "current", { get: () => this.tracker.session });
    this.dashboard = this.#lazy(() => import("./ui/dashboard.js"), "StudentDashboard");
    this.instructor = this.#lazy(() => import("./ui/instructor.js"), "InstructorDashboard");
    this.reviews = {
      attempt: async (a, o) => (await import("./analytics/summaries.js")).attemptReview(this, a, o),
      stage: async (id, o) => (await import("./analytics/summaries.js")).stageReview(this, id, o),
      level: async (id, o) => (await import("./analytics/summaries.js")).levelReview(this, id, o)
    };
    this.widget = { mount: async (el, o) => (await import("./ui/widget.js")).mountWidget(this, el, o) };
    this._unlisten = [];
  }

  async #open() {
    if (this.config.appearance) this.setAppearance(this.config.appearance);
    const { storage, error, migration } = await openStorage(this.config.storage, `lf-${this.namespace}`, LEARNER_SCHEMA, {
      version: LEARNER_DB_VERSION,
      onClosed: () => this.storageError(new Error("The database connection was closed by the browser."), {})
    });
    this.storage = storage;
    this.repo = new Repository(storage);
    this.storageStatus = { kind: storage.kind, persistent: !!storage.persistent, preferencesPersistent: this.prefs.available, error: error?.message ?? null };
    this.migration = migration ?? null;
    if (migration?.backupError) this.storageError(new Error(`The copy made before upgrading could not be saved. ${migration.backupError}`), { code: "backup-failed" });
    if (error) this.storageError(error, { fallback: "memory" });
    this.channel = new TabChannel(`lf:${this.namespace}`, this.prefs, (m) => this.#onMessage(m));
    this.recovered = { events: await this.tracker.replayJournals() };
    this.#listen();
    const last = this.prefs.get("lastProfile");
    let ok = false;
    if (last) try { await this.profiles.select(last); ok = true; } catch { if (!error) this.prefs.remove("lastProfile"); }   // In fallback memory the student is only out of reach, not gone.
    if (!ok) await this.profiles.startGuest();
  }

  // ---- Recording ----
  /** Records any event. Returns the stored form, or null if ignored. Never throws unless `strict`. */
  record(event) { return this.tracker.record(event); }
  recordAttempt(attempt) { return this.tracker.record({ ...attempt, type: "attempt.submitted" }); }
  flush() { return this.tracker.flush(); }
  on(type, fn) { return this.bus.on(type, fn); }

  // ---- Reading ----
  source(profile = this.profiles.current) {
    return new LearnerSource({ repo: this.repoFor(profile.id), profile, manifest: this.manifest, fw: this, options: this.progressOptions });
  }
  get progressOptions() { return { getAccess: this.config.getAccess, getPosition: this.config.getPosition, getHostProgress: this.config.getHostProgress, hostOwned: this.analyticsOnly }; }
  progress() { return this.source().progress(); }
  async analytics() { return import("./analytics/index.js"); }

  // ---- Portability ----
  async exportProfile(options = {}) { return (await import("./portability/export.js")).exportProfile(this, options); }
  async exportAll(options = {}) { return (await import("./portability/export.js")).exportAll(this, options); }
  async exportCSV(options = {}) { return (await import("./portability/export.js")).exportAttemptsCSV(this, options); }
  async exportInstructorSummary(options = {}) { return (await import("./portability/export.js")).exportInstructorSummary(this, options); }
  async previewImport(input) { return (await import("./portability/import.js")).previewImport(this, input); }
  async applyImport(preview, decisions, options) { return (await import("./portability/import.js")).applyImport(this, preview, decisions, options); }
  async restoreSnapshot(id) { return (await import("./portability/import.js")).restoreSnapshot(this, id); }

  // ---- Components ----
  async openReview(review, options) { return (await import("./ui/aar.js")).openReview(this, review, options); }
  /** Opens a generated review: { attemptId }, { stageId } or { levelId }. */
  async openSummary(what, options) {
    const r = what.attemptId || what.attempt ? await this.reviews.attempt(what.attempt ?? what.attemptId) : what.stageId ? await this.reviews.stage(what.stageId) : await this.reviews.level(what.levelId);
    if (!r) throw new Error("There is nothing to review yet.");
    return this.openReview(r, { save: false, buttons: ["continue", "export"], ...options });
  }
  async openPracticeSummary(summary) { return (await import("./ui/practice-dialogs.js")).openPracticeSummary(this, summary); }
  async openPracticeSetup(options) { return (await import("./ui/practice-dialogs.js")).openPracticeSetup(this, options); }
  async openProfilePicker() { return (await import("./ui/profile-picker.js")).openProfilePicker(this); }
  setTheme(theme) {
    this.theme = THEMES.includes(theme) ? theme : "dark";
    this.prefs.set("theme", this.theme);
    this.bus.emit("theme", this.theme);
  }
  /** Overrides colors, fonts and spacing for every framework screen on the page. */
  async setAppearance(a) { (await import("./ui/appearance.js")).applyAppearance(this, a); }
  /** Calls a host callback by name. Returns false if the host did not supply it. */
  call(name, detail) {
    const fn = this.callbacks[name];
    if (typeof fn !== "function") return false;
    try { fn(detail); } catch (e) { console.error(`[LearningFramework] callback ${name} failed`, e); }
    return true;
  }

  // ---- Maintenance ----
  async storageUsage() {
    const counts = await this.repo.usage();
    let estimate = null;
    try { estimate = await globalThis.navigator?.storage?.estimate?.() ?? null; } catch { /* unsupported */ }
    return { ...this.storageStatus, counts, usageBytes: estimate?.usage ?? null, quotaBytes: estimate?.quota ?? null, pendingEvents: this.tracker.queue.length };
  }
  async applyRetention(id = this.profiles.current?.id) {
    const { maxAgeDays, maxAttempts } = { ...this.config.retention, ...this.prefs.get("retention") };
    if (!id || (!maxAgeDays && !maxAttempts)) return { removed: 0 };
    const r = await this.repoFor(id).prune(id, { maxAgeDays, maxAttempts, now: this.now() });
    if (r.removed) { if (id === this.profiles.current?.id) this.rollup = await this.repoFor(id).getRollup(id); this.changed("data", id); }
    return r;
  }
  /** Compares the active student's summary with the stored records. */
  async verifyIntegrity({ repair = true, profileId = this.profiles.current?.id } = {}) {
    await this.flush();
    const r = await this.repoFor(profileId).verify(profileId, { repair });
    if (r.repaired && profileId === this.profiles.current?.id) { this.rollup = await this.repoFor(profileId).getRollup(profileId); this.changed("data", profileId); }
    return r;
  }
  /**
   * Clears one kind of record. A recovery snapshot is saved first.
   * scope: "course" (completion only), "analytics" (attempts, mistakes, reviews, time),
   *        "practice" (practice sessions, results, recommendation choices), "profile" (all of these)
   */
  async reset({ scope, profileId = this.profiles.current?.id, confirm = false } = {}) {
    if (!["course", "analytics", "practice", "profile"].includes(scope)) throw new Error("reset needs a scope: course, analytics, practice or profile.");
    if (!confirm) throw new Error("Pass { confirm: true } to reset records.");
    if (scope === "profile") return this.profiles.resetProgress(profileId, { confirm: true });
    const active = this.profiles.current?.id === profileId, repo = this.repoFor(profileId);
    if (active) await this.leaveProfile(); else await this.flush();
    try {
      await repo.addSnapshot(profileId, { course: "Before Course Reset", analytics: "Before Analytics Reset", practice: "Before Practice Reset" }[scope], await repo.readAll(profileId), this.config.snapshotLimit);
      if (scope === "course") await repo.resetCourse(profileId, this.now());
      else if (scope === "analytics") await repo.resetAnalytics(profileId, this.now());
      else await repo.resetPractice(profileId);
      if (active) this.profiles.current = await repo.getProfile(profileId);
    } finally { if (active) await this.enterProfile(this.profiles.current); }
    this.changed("data", profileId);
  }
  /** The copy saved before a database upgrade, if one is still kept. */
  async migrationBackup() {
    const m = (await this.repo.storage.tx(["meta"], "readonly", (t) => t.get("meta", `migration:${LEARNER_DB_VERSION}`)))?.value;
    return m?.backup ? m : null;
  }
  /** Puts back every student profile as it was before the upgrade. Newer profiles are kept. */
  async restoreMigrationBackup({ confirm = false } = {}) {
    if (!confirm) throw new Error("Pass { confirm: true } to restore the backup.");
    const info = await this.migrationBackup(), b = info && (await (await import("./storage/migrations.js")).readBackup(info.backup));
    if (!b) throw new Error("There is no upgrade backup.");
    const active = this.profiles.current;
    if (!active.isGuest) await this.profiles.startGuest();
    for (const profile of b.data.profiles ?? []) {
      const own = (s) => (b.data[s] ?? []).filter((x) => x.profileId === profile.id);
      if (await this.repo.getProfile(profile.id)) await this.repo.addSnapshot(profile.id, "Before Backup Restore", await this.repo.readAll(profile.id), this.config.snapshotLimit);
      await this.repo.writeAll(profile.id, { profile, attempts: own("attempts"), events: own("events"), sessions: own("sessions"), errorStates: own("errorStates"), reviews: own("reviews"), base: (b.data.rollups ?? []).find((r) => r.profileId === `${profile.id}#base`) ?? null });
    }
    this.changed("profiles");
    if (!active.isGuest && (await this.repo.getProfile(active.id))) await this.profiles.select(active.id);
    return { profiles: b.data.profiles?.length ?? 0 };
  }
  async deleteMigrationBackup({ confirm = false } = {}) {
    if (!confirm) throw new Error("Pass { confirm: true } to delete the backup.");
    const info = await this.migrationBackup();
    if (!info) return;
    await (await import("./storage/migrations.js")).deleteBackup(info.backup);
    await this.repo.storage.tx(["meta"], "readwrite", (t) => t.put("meta", { key: `migration:${LEARNER_DB_VERSION}`, value: { ...info, backup: null } }));
  }
  async instructorStorage() {
    this._instructor ??= await openStorage(this.config.storage === "memory" ? "memory" : "indexedDB", `lf-${this.namespace}-instructor`, INSTRUCTOR_SCHEMA, { version: INSTRUCTOR_DB_VERSION });
    return this._instructor.storage;
  }
  async destroy() {
    this.dashboard.close();
    this.instructor.close();
    await this.flush();
    this.tracker.destroy();
    this._unlisten.forEach((f) => f());
    this.channel.close();
    this.bus.clear();
    this.storage.close();
    this.developer.close();
    this._instructor?.storage.close();
  }

  // ---- Internal wiring shared with the managers ----
  repoFor(id) { return this.developer.owns(id) ? this.developer.repo : this.guestRepo?.guestId === id || (this.guestRepo && String(id).startsWith("guest-")) ? this.guestRepo : this.repo; }
  newGuestRepo() { this.guestRepo = new Repository(new MemoryStorage(LEARNER_SCHEMA)); return this.guestRepo; }
  async leaveProfile() { if (this.profiles.current) { await this.tracker.endSession(); await this.flush(); } }
  async enterProfile(p) {
    const repo = this.repoFor(p.id);
    const { resumable } = await repo.recoverSessions(p.id, { now: this.now(), resumeWindowMs: this.config.resumeWindowMs });
    this.tracker.resumable = resumable;
    this.tracker.hints.clear();
    this.rollup = await repo.getRollup(p.id);
    await this.applyRetention(p.id).catch((e) => this.storageError(e, {}));
    await this.practice.load().catch((e) => this.storageError(e, {}));
    this.recommendations.last = null;
    this.recommendations.notifySoon();
    this.bus.emit("profile", p);
    this.call("onProfileChange", p);
  }
  changed(kind, id = null) {
    this.bus.emit("changed", { kind, id });
    if (id === this.profiles.current?.id || kind === "settings") this.recommendations.notifySoon(); this.broadcast({ kind: "changed", what: kind, id });
  }
  broadcast(msg) { this.channel?.send({ from: this.tracker.tabId, ...msg }); }
  storageError(error, info = {}) {
    const quota = error?.name === "QuotaExceededError" || /quota/i.test(error?.message ?? "");
    const detail = { code: info.code ?? (quota ? "quota" : info.fallback ? "unavailable" : "write-failed"), message: error?.message ?? String(error), error, ...info };
    this.lastStorageError = detail;
    this.bus.emit("storage-error", detail);
    this.call("onStorageError", detail);
  }
  async #onMessage(m) {
    if (!m || m.from === this.tracker.tabId) return;
    if (m.kind === "clock") this.tracker.clock.yieldTo(this.now());
    else if (m.kind === "session-ended") this.tracker.dropSession(m.id);
    else if (m.kind === "session-started") { if (!this.tracker.session && m.profileId === this.profiles.current?.id) this.tracker.resumable = { id: m.id, profileId: m.profileId, startedAt: m.startedAt, lastSeenAt: this.now() }; }
    else if (m.kind === "changed") {
      const cur = this.profiles.current;
      if (cur && !cur.isGuest && (m.id === cur.id || m.what === "profiles")) {
        const p = await this.repo.getProfile(cur.id).catch(() => cur);
        if (!p) { this.tracker.queue = this.tracker.queue.filter((e) => e.profileId !== cur.id); this.tracker.dropSession(this.tracker.session?.id); this.tracker.ended = null; await this.profiles.startGuest(); }
        else if (this.profiles.current?.id === cur.id) { this.profiles.current = p; if (m.what === "practice") await this.practice.reload(); this.rollup = await this.repo.getRollup(p.id).catch(() => this.rollup); }
      }
      this.bus.emit("changed", { kind: m.what, id: m.id, remote: true });
    }
  }
  #listen() {
    const doc = globalThis.document, win = globalThis.window;
    if (!doc || !win) return;
    const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); this._unlisten.push(() => t.removeEventListener(ev, fn, o)); };
    const touch = () => this.tracker.clock.activity();
    for (const ev of ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"]) on(win, ev, touch, { passive: true, capture: true });
    on(doc, "visibilitychange", () => {
      if (doc.visibilityState === "hidden") { this.tracker.clock.hidden(); this.tracker.writeJournal(); this.flush(); }
      else if (this.tracker.session) this.tracker.clock.visible();
    });
    on(win, "pagehide", () => { this.tracker.clock.hidden(); this.tracker.writeJournal(); this.flush(); });
    on(win, "pageshow", (e) => { if (e.persisted && this.tracker.session) this.tracker.clock.visible(); });
  }
  /** Loads a UI module the first time it is opened. */
  #lazy(load, name) {
    let inst = null, wanted = false;
    return {
      open: async (o) => {
        wanted = true;
        const m = await load();
        if (!wanted) return null;
        inst ??= new m[name](this);
        await inst.open(o);
        return inst;
      },
      close: () => { wanted = false; inst?.close(); inst = null; },
      get isOpen() { return !!inst?.isOpen; }
    };
  }
}
export default LearningFramework;
