import { analyzeSkills, skillConfig, skillsInAttempts } from "../analytics/skills.js";
import { sustainment, sustainmentConfig, untilFor } from "../analytics/sustainment.js";
import { uuid } from "./util.js";

/** Read access to skill performance. */
export class SkillManager {
  constructor(fw) { this.fw = fw; }
  get config() { return skillConfig(this.fw.config.skills); }
  /** Replaces thresholds and categories while running. */
  configure(patch) { const next = { ...this.fw.config.skills, ...patch }; skillConfig(next); this.fw.config.skills = next; this.fw.changed("settings"); }
  define(list) { this.fw.manifest.defineSkills(list); this.fw.changed("settings"); }
  async list({ source = this.fw.source() } = {}) { return analyzeSkills(source.manifest, await source.rollup(), { config: this.fw.config.skills, now: this.fw.now() }); }
  async get(id, o) { const k = this.fw.manifest.skill(id)?.id ?? id; return (await this.list(o)).find((s) => s.id === k) ?? null; }
}

export class RecommendationManager {
  constructor(fw) { this.fw = fw; this.last = null; }
  get config() { return sustainmentConfig(this.fw.config.sustainment); }
  /** Active recommendations, most important first. */
  async list({ limit, source = this.fw.source() } = {}) {
    const skills = await this.fw.skills.list({ source });
    const list = sustainment({ manifest: source.manifest, skills, states: await source.recommendationStates(), now: this.fw.now(), config: this.fw.config.sustainment, skillConfig: this.fw.config.skills });
    return limit ? list.slice(0, limit) : list;
  }
  dismiss(skillId) { return this.#set(skillId, "dismissed"); }
  remindLater(skillId, { hours } = {}) { return this.#set(skillId, "snoozed", hours); }
  /** Brings back everything dismissed or postponed. */
  async restoreAll() {
    const p = this.fw.profiles.current, repo = this.fw.repoFor(p.id);
    for (const [id, st] of Object.entries(await repo.getRecommendationStates(p.id))) if (st.status !== "completed") await repo.setRecommendationState(p.id, id, { status: "active", at: this.fw.now() });
    this.fw.changed("recommendations", p.id);
  }
  async #set(skillId, status, hours) {
    const p = this.fw.profiles.current, now = this.fw.now();
    await this.fw.repoFor(p.id).setRecommendationState(p.id, skillId, { status, at: now, until: untilFor(status, now, this.config, hours) });
    this.fw.changed("recommendations", p.id);
  }
  /** Starts the practice a recommendation suggests. */
  async start(skillId, { count } = {}) {
    const r = (await this.list()).find((x) => x.skillId === skillId);
    return this.fw.practice.start({ skillIds: [skillId], activityId: r?.activityId, count: count ?? r?.exercises, source: "recommended" });
  }
  /** Tells the host when the list changes. Runs when the browser is idle, never on a timer loop. */
  notifySoon() {
    if (this.waiting || typeof this.fw.callbacks.onRecommendations !== "function") return;
    this.waiting = true;
    const run = async () => {
      this.waiting = false;
      try {
        const list = await this.list(), key = JSON.stringify(list.map((r) => [r.id, r.score, r.reason]));
        if (key !== this.last) { this.last = key; this.fw.call("onRecommendations", list); }
      } catch (e) { console.error("[LearningFramework] recommendations failed", e); }
    };
    if (globalThis.requestIdleCallback) requestIdleCallback(run, { timeout: 2000 }); else setTimeout(run, 50);
  }
}

export class PracticeError extends Error { constructor(code, m) { super(m); this.name = "PracticeError"; this.code = code; } }

/**
 * Runs short practice sessions. The host supplies and marks each exercise; this
 * keeps count, survives interruptions, and compares before with after. Results go to
 * their own store, so practice cannot complete a stage or change a course result.
 */
export class PracticeManager {
  constructor(fw) { this.fw = fw; this.current = null; }
  get counts() { return this.fw.recommendations.config.practiceCounts; }
  defineActivities(list) { this.fw.manifest.defineActivities(list); this.fw.changed("settings"); }
  get #pid() { return this.fw.profiles.current.id; }
  get #repo() { return this.fw.repoFor(this.#pid); }

  /** Called when a profile becomes active. An unfinished session is waiting, not running. */
  async load() {
    const open = (await this.#repo.listPracticeSessions(this.#pid, { limit: 20 })).find((s) => s.status === "active" || s.status === "paused");
    this.current = open ?? null;
    if (open?.status === "active") this.current = await this.#update({ status: "paused" });
  }
  /** Another tab changed practice: show its state without taking the session over. */
  async reload() { this.current = (await this.#repo.listPracticeSessions(this.#pid, { limit: 20 }).catch(() => [])).find((s) => s.status === "active" || s.status === "paused") ?? null; }
  /**
   * @param o.skillIds   skills to practice
   * @param o.count      number of exercises, default 5
   * @param o.source     "manual" or "recommended"
   * @param o.replace    end an unfinished session instead of refusing
   */
  async start({ skillIds = [], activityId, count, source = "manual", replace = false } = {}) {
    if (!this.fw.config.analyticsEnabled) throw new PracticeError("disabled", "Tracking is turned off.");
    const activity = activityId ? this.fw.manifest.activity(activityId) : null;
    const ids = [...new Set((skillIds.length ? skillIds : activity?.skills ?? []).map((id) => this.fw.manifest.skill(id)?.id ?? id))];
    if (!ids.length) throw new PracticeError("no-skills", "Choose at least one skill to practice.");
    const target = Math.round(count ?? activity?.exercises ?? this.fw.recommendations.config.defaultCount);
    if (!(target >= 1 && target <= 100)) throw new PracticeError("bad-count", "Choose between 1 and 100 exercises.");
    if (this.current && !replace) throw new PracticeError("session-open", "A practice session is already open. Resume it or end it first.");
    if (this.current) await this.end();
    const now = this.fw.now(), before = {};
    for (const s of await this.fw.skills.list()) if (ids.includes(s.id)) before[s.id] = { n: s.opportunities, recent: s.recent, recentCount: s.recentCount, lifetime: s.lifetime };
    const act = activity ?? this.fw.manifest.activitiesFor(ids[0])[0] ?? null;
    const session = { id: uuid(), profileId: this.#pid, createdAt: now, updatedAt: now, endedAt: null, status: "active", source, skillIds: ids, activityId: act?.id ?? null, activityName: act?.name ?? null, target, done: 0, results: [], before };
    await this.#repo.putPracticeSession(this.#pid, session);
    this.current = session;
    if (source === "recommended") for (const id of ids) await this.#repo.setRecommendationState(this.#pid, id, { status: "started", at: now, sessionId: session.id });
    this.fw.changed("practice", this.#pid);
    this.fw.call("onStartPractice", this.#detail(session));
    return session;
  }
  #detail(s) { return { sessionId: s.id, skillIds: s.skillIds, activityId: s.activityId, count: s.target, completed: s.done, remaining: s.target - s.done, source: s.source }; }

  /** Records one practice result, using the same fields as recordAttempt. Ends the session at the last one. */
  async recordResult(fields) {
    const s = this.current;
    if (!s || s.status !== "active") throw new PracticeError("no-session", "Start or resume a practice session first.");
    if (s.done >= s.target) throw new PracticeError("finished", "This practice session already has all its results.");
    const e = this.fw.record({ ...fields, type: "attempt.submitted", practiceSessionId: s.id, purpose: "practice" });
    if (!e) return { session: this.current, completed: false, recorded: false };
    await this.fw.flush();
    const saved = await this.#repo.getPracticeSession(this.#pid, s.id).catch(() => null);
    // If the write is still waiting (storage full), count it here so the student can carry on.
    this.current = saved?.results.some((r) => r.id === e.id) ? saved : { ...s, results: [...s.results, { id: e.id, ts: e.ts, passed: e.result === "passed", skills: (e.skills ?? []).filter((x) => typeof x.passed === "boolean").map((x) => [x.id, x.passed ? 1 : 0]) }], done: s.done + 1 };
    if (this.current.done < s.target) { this.fw.changed("practice", this.#pid); return { session: this.current, completed: false, recorded: true }; }
    const summary = await this.complete();
    return { session: summary.session, completed: true, recorded: true, summary };
  }
  async pause() { if (this.current?.status === "active") { this.current = await this.#update({ status: "paused" }); this.fw.changed("practice", this.#pid); } return this.current; }
  async resume() {
    if (!this.current) throw new PracticeError("no-session", "There is no practice session to resume.");
    this.current = await this.#update({ status: "active" });
    this.fw.changed("practice", this.#pid);
    this.fw.call("onStartPractice", { ...this.#detail(this.current), resumed: true });
    return this.current;
  }
  /** Ends early. Results already recorded are kept. */
  async end() {
    if (!this.current) return null;
    const s = await this.#update({ status: "ended", endedAt: this.fw.now() });
    this.current = null;
    // An unfinished session does not count as having followed the advice.
    if (s.source === "recommended") for (const id of s.skillIds) await this.#repo.setRecommendationState(this.#pid, id, { status: "active", at: this.fw.now() });
    this.fw.changed("practice", this.#pid);
    return s;
  }
  async complete() {
    if (!this.current) throw new PracticeError("no-session", "There is no practice session to complete.");
    const now = this.fw.now(), s = await this.#update({ status: "completed", endedAt: now, results: this.current.results, done: this.current.done });
    this.current = null;
    for (const id of s.skillIds) await this.#repo.setRecommendationState(this.#pid, id, { status: "completed", at: now, sessionId: s.id });
    const summary = this.summarize(s);
    this.fw.changed("practice", this.#pid);
    this.fw.call("onPracticeComplete", summary);
    return summary;
  }
  #update(patch) { return this.#repo.updatePracticeSession(this.#pid, this.current.id, () => ({ ...patch, updatedAt: this.fw.now() })); }

  history({ source = this.fw.source(), limit } = {}) { return source.practiceSessions({ limit }); }
  async summary(id) { const s = await this.#repo.getPracticeSession(this.#pid, id); return s ? this.summarize(s) : null; }
  summarize(session) { return summarizePractice(session, this.fw.manifest, this.fw.config.skills); }
}

/** Compares practice with the results before it. Says so when there is too little to compare. */
export function summarizePractice(session, manifest, config = {}) {
  const c = skillConfig(config), target = c.categories.find((x, i) => i === 1)?.min ?? 0.8;
  const all = skillsInAttempts(session.results.map((r) => ({ skills: r.skills.map(([id, p]) => ({ id, passed: !!p })) })), manifest);
  const rate = (p, n) => (n ? p / n : null), pct = (v) => `${Math.round(v * 100)}%`;
  const skills = session.skillIds.map((id) => {
    const b = session.before[id], d = all.find((x) => x.id === id), before = b?.recentCount ? b.recent : null, during = d?.accuracy ?? null;
    const comparable = (b?.recentCount ?? 0) >= c.minOpportunities && !!d;
    return { id, name: manifest.skillName(id), before, beforeCount: b?.recentCount ?? 0, during, duringCount: d?.n ?? 0, change: comparable ? during - before : null, comparable, weak: during !== null && during < target };
  });
  const bN = skills.reduce((n, s) => n + s.beforeCount, 0), dN = skills.reduce((n, s) => n + s.duringCount, 0);
  const before = rate(skills.reduce((t, s) => t + (s.before ?? 0) * s.beforeCount, 0), bN), during = rate(skills.reduce((t, s) => t + (s.during ?? 0) * s.duringCount, 0), dN);
  const comparable = bN >= c.minOpportunities && dN > 0, change = comparable ? during - before : null;
  // Skills outside the session that failed more than once also deserve a mention.
  const weaknesses = [...skills.filter((s) => s.weak).map((s) => ({ id: s.id, name: s.name, accuracy: s.during, n: s.duringCount })), ...all.filter((x) => !session.skillIds.includes(x.id) && x.failed >= 2 && x.accuracy < target).map((x) => ({ id: x.id, name: x.name, accuracy: x.accuracy, n: x.n }))];
  const more = dN === 0 ? null : weaknesses.length > 0;
  const direction = change === null ? null : Math.abs(change) < 0.05 ? "same" : change > 0 ? "higher" : "lower";
  const text = [
    dN === 0 ? "No assessed results were recorded." : `You were correct in ${pct(during)} of ${dN} practice results.`,
    dN === 0 ? null : !comparable ? `There were only ${bN} earlier results, too few to compare.` : direction === "same" ? `That is about the same as before (${pct(before)}).` : `That is ${direction} than before (${pct(before)}).`,
    comparable && dN < 10 ? "This is a small sample, so treat the change as a hint." : null,
    weaknesses.length ? `Still to work on: ${weaknesses.map((w) => w.name).join(", ")}.` : null,
    more === null ? null : more ? "More practice is recommended." : "No further practice is needed right now."
  ].filter(Boolean);
  return { session, skills, before, beforeCount: bN, during, duringCount: dN, change, direction, comparable, weaknesses, furtherPractice: more, passed: session.results.filter((r) => r.passed).length, text };
}
