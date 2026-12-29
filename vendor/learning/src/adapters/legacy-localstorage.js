import { normalizeEvent } from "../core/events.js";

/**
 * Brings an existing localStorage progression record into a profile. The original
 * keys are only read. They can be removed later, by an explicit call, and only
 * after the migrated data has been read back and matched.
 *
 * @param o.keys  localStorage keys to read
 * @param o.map   (values) => ({ completedStages, completedLevels, completedExercises, completedTutorials, attempts })
 *                Entries are ids, or { id, completedAt }. Attempts use the recordAttempt fields plus timestamp.
 * @param o.id    name for this migration, so running it twice adds nothing
 */
export class LegacyLocalStorageAdapter {
  constructor(fw, { keys, map, id = "legacy-v1", store = globalThis.localStorage }) {
    if (!keys?.length || typeof map !== "function") throw new Error("Legacy adapter needs keys and a map function.");
    Object.assign(this, { fw, keys, map, id, store });
  }
  /** Raw stored strings, or null when nothing is there. */
  readRaw() {
    const raw = {};
    for (const k of this.keys) { const v = this.store.getItem(k); if (v !== null) raw[k] = v; }
    return Object.keys(raw).length ? raw : null;
  }
  /** Shows what would be migrated. Changes nothing. */
  preview() {
    const raw = this.readRaw();
    if (!raw) return { found: false, events: [], problems: [] };
    const parsed = Object.fromEntries(Object.entries(raw).map(([k, v]) => { try { return [k, JSON.parse(v)]; } catch { return [k, v]; } }));
    const out = this.map(parsed) ?? {}, events = [], problems = [], now = this.fw.now();
    const add = (key, e) => { try { events.push(normalizeEvent({ ...e, id: `${this.id}:${key}`, metadata: { ...e.metadata, migrated: true } }, { courseVersion: this.fw.manifest.version, now })); } catch (x) { problems.push(`${key}: ${x.message}`); } };
    for (const [list, type, field, find] of [["completedLevels", "level.completed", "levelId", "level"], ["completedStages", "stage.completed", "stageId", "stage"], ["completedExercises", "exercise.completed", "exerciseId", "exercise"], ["completedTutorials", "tutorial.completed", "tutorialId", "tutorial"]]) {
      for (const x of out[list] ?? []) {
        const v = typeof x === "object" ? x : { id: x }, item = this.fw.manifest[find](v.id);
        if (!item) problems.push(`Unknown ${find} "${v.id}" was kept but does not match the course.`);
        add(`${list}:${v.id}`, { type, [field]: v.id, levelId: field === "levelId" ? v.id : item?.levelId, stageId: field === "stageId" ? v.id : item?.stageId ?? undefined, timestamp: v.completedAt });
      }
    }
    (out.attempts ?? []).forEach((a, i) => add(`attempt:${i}`, { ...a, type: "attempt.submitted" }));
    return { found: true, events, problems, rawKeys: Object.keys(raw) };
  }
  /** Copies the data into the active profile, then reads it back to confirm. */
  async migrate() {
    const p = this.preview(), profile = this.fw.profiles.current;
    if (!p.found) return { migrated: false, reason: "No earlier progress was found." };
    if (!profile || profile.isGuest) throw new Error("Select or create a permanent profile before migrating.");
    const backup = { savedAt: this.fw.now(), raw: this.readRaw() };
    const repo = this.fw.repo;
    await repo.storage.tx(["meta"], "readwrite", (t) => t.put("meta", { key: `legacy-backup:${this.id}:${profile.id}`, value: backup }));
    const r = await repo.commit(profile.id, { events: p.events });
    const verified = await this.#verify(profile.id, p.events);
    await repo.storage.tx(["meta"], "readwrite", (t) => t.put("meta", { key: `legacy-state:${this.id}`, value: { profileId: profile.id, verified, at: this.fw.now() } }));
    this.fw.rollup = r.rollup;
    this.fw.changed("data", profile.id);
    return { migrated: true, verified, added: r.accepted, alreadyPresent: r.duplicates, problems: p.problems };
  }
  async #verify(id, events) {
    const all = await this.fw.repo.readAll(id), have = new Set([...all.attempts, ...all.events].map((e) => e.id));
    return this.fw.storage.persistent !== false && events.every((e) => have.has(e.id));
  }
  async status() { return (await this.fw.repo.storage.tx(["meta"], "readonly", (t) => t.get("meta", `legacy-state:${this.id}`)))?.value ?? null; }
  /** Deletes the original keys. Refused until the migration has been verified. */
  async removeOriginal({ confirm = false } = {}) {
    const s = await this.status();
    if (!s?.verified) throw new Error("The migration has not been verified, so the original data stays in place.");
    if (!confirm) throw new Error("Pass { confirm: true } to delete the original data.");
    this.keys.forEach((k) => this.store.removeItem(k));
  }
}
