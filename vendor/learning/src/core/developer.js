import { Repository } from "./repository.js";
import { MemoryStorage } from "../storage/memory.js";
import { openStorage } from "../storage/index.js";
import { LEARNER_DB_VERSION, LEARNER_SCHEMA } from "../storage/schema.js";

const ID = "developer-testing";
/**
 * Developer testing records. They live in a separate database, so they can never
 * reach a student's statistics, exports or class results.
 */
export class DeveloperMode {
  constructor(fw) {
    this.fw = fw;
    this.active = false;
    this.repo = null;
    this.profile = { id: ID, displayName: "Developer Testing", developer: true, createdAt: 0, updatedAt: 0, archivedAt: null, dismissed: {} };
  }
  owns(id) { return id === ID; }
  ready() {
    return (this.opening ??= (async () => {
      const { storage } = this.fw.config.storage === "indexedDB" ? await openStorage("indexedDB", `lf-${this.fw.namespace}-testing`, LEARNER_SCHEMA, { version: LEARNER_DB_VERSION }) : { storage: new MemoryStorage(LEARNER_SCHEMA) };
      this.repo = new Repository(storage);
      const have = await this.repo.getProfile(ID);
      if (have) this.profile = have; else await this.repo.putProfile({ ...this.profile, createdAt: this.fw.now(), updatedAt: this.fw.now() });
    })());
  }
  /** Switches the page to developer testing until stop(). */
  async start() {
    if (this.active) return this.profile;
    await this.ready();
    this.back = this.fw.profiles.current;
    await this.fw.leaveProfile();
    this.active = true;
    this.fw.profiles.current = this.profile;
    await this.fw.enterProfile(this.profile);
    return this.profile;
  }
  /** Returns to the student who was active before. */
  async stop({ restore = true } = {}) {
    if (!this.active) return;
    await this.fw.leaveProfile();
    this.active = false;
    const back = this.back;
    this.back = null;
    if (!restore) return;
    const p = back?.isGuest ? back : back && (await this.fw.repo.getProfile(back.id).catch(() => null));
    if (!p) { this.fw.profiles.current = null; await this.fw.profiles.startGuest(); return; }
    this.fw.profiles.current = p;
    await this.fw.enterProfile(p);
  }
  /** Deletes every testing record. Student data is not involved. */
  async clear({ confirm = false } = {}) {
    if (!confirm) throw new Error("Pass { confirm: true } to delete testing records.");
    await this.ready();
    if (this.active) await this.fw.leaveProfile(); else await this.fw.flush();
    await this.repo.resetProgress(ID);
    if (this.active) await this.fw.enterProfile(this.profile);
    this.fw.changed("data", ID);
  }
  close() { this.repo?.storage.close(); }
}
