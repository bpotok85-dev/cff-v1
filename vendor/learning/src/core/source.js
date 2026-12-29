import { storeFor } from "./events.js";
import { computeProgress } from "./progress.js";
import { emptyRollup, foldEvent } from "./rollup.js";

/**
 * Read model for one learner. The student dashboard and reports use only this
 * interface, so they work the same for the active learner, a guest, or a record
 * opened from the instructor dashboard.
 */
export class LearnerSource {
  constructor({ repo, profile, manifest, fw = null, readOnly = false, options = {} }) {
    Object.assign(this, { repo, profile, manifest, fw, readOnly, options });
  }
  get id() { return this.profile.id; }
  #pending() { return this.fw ? this.fw.tracker.pending(this.id) : []; }
  async ready() { if (this.fw) await this.fw.flush(); }

  /** Practice results, kept apart from course attempts. */
  async practiceAttempts(q = {}) {
    await this.ready();
    const list = await this.repo.queryPracticeAttempts(this.id, q).catch(() => []);
    const extra = this.#pending().filter((e) => storeFor(e) === "practiceAttempts" && (!q.sessionId || e.practiceSessionId === q.sessionId) && (!q.result || e.result === q.result));
    return extra.length ? (q.reverse ? [...extra.reverse(), ...list] : [...list, ...extra]) : list;
  }
  practiceSessions(o) { return this.repo.listPracticeSessions(this.id, o).catch(() => []); }
  recommendationStates() { return this.repo.getRecommendationStates(this.id).catch(() => ({})); }

  /** Falls back to the last known summary plus unsaved events if storage fails. */
  async rollup() {
    await this.ready();
    let r;
    try { r = await this.repo.getRollup(this.id); } catch { r = structuredClone(this.fw?.rollup ?? emptyRollup(this.id)); }
    this.#pending().forEach((e) => foldEvent(r, e));
    return r;
  }
  async attempts(q = {}) {
    await this.ready();
    let list;
    try { list = await this.repo.queryAttempts(this.id, q); } catch { list = []; }
    const extra = this.#pending().filter((e) => storeFor(e) === "attempts" && e.ts >= (q.from ?? -Infinity) && e.ts <= (q.to ?? Infinity) && (!q.result || e.result === q.result) && (!q.stageId || e.stageId === q.stageId) && (!q.exerciseId || e.exerciseId === q.exerciseId) && (!q.filter || q.filter(e)));
    return extra.length ? (q.reverse ? [...extra.reverse(), ...list] : [...list, ...extra]) : list;
  }
  async progress(extra = {}) {
    return computeProgress(this.manifest, await this.rollup(), { ...this.options, ...extra });
  }
  sessions() { return this.ready().then(() => this.repo.getSessions(this.id)).catch(() => []); }
  events(q) { return this.repo.queryEvents(this.id, q).catch(() => []); }
  errorStates() { return this.repo.getErrorStates(this.id).catch(() => new Map()); }
  setErrorState(ids, patch) {
    if (this.readOnly) throw new Error("This record is read-only.");
    return this.repo.setErrorState(this.id, ids, patch);
  }
  reviews(o) { return this.repo.getReviews(this.id, o).catch(() => []); }
}
