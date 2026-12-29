import { str, uuid } from "./util.js";

export const DEFAULT_PROFILE_FIELDS = [
  { key: "displayName", label: "Display Name", required: true, maxLength: 80 },
  { key: "studentId", label: "Student Identifier", maxLength: 60 },
  { key: "group", label: "Class Or Group", maxLength: 80 },
  { key: "organization", label: "Organization", maxLength: 120 },
  { key: "instructor", label: "Instructor", maxLength: 80 },
  { key: "notes", label: "Notes", multiline: true, maxLength: 4000 }
];

export class ProfileManager {
  /** @param fw Internal framework context (see src/index.js). */
  constructor(fw) { this.fw = fw; this.fields = fw.config.profileFields ?? DEFAULT_PROFILE_FIELDS; this.current = null; }

  #clean(input) {
    const out = {};
    for (const f of this.fields) if (input[f.key] !== undefined) out[f.key] = str(input[f.key], f.maxLength ?? 200).trim();
    return out;
  }
  #check(p) {
    if (!p.displayName) throw new Error("Display name is required.");
    for (const f of this.fields) if (f.required && !p[f.key]) throw new Error(`${f.label} is required.`);
    return p;
  }

  async create(input, { select = true } = {}) {
    const now = this.fw.now();
    const profile = this.#check({ id: uuid(), ...this.#clean(input), createdAt: now, updatedAt: now, archivedAt: null, dismissed: {}, ...(input.demo ? { demo: true } : {}), ...(input.anonymous ? { anonymous: true } : {}) });
    await this.fw.repo.putProfile(profile);
    this.fw.changed("profiles");
    if (select) await this.select(profile.id);
    return profile;
  }
  /** A profile with a generated name and no personal details. */
  createAnonymous(o) {
    const code = uuid().replace(/-/g, "").slice(0, 5).toUpperCase();
    return this.create({ displayName: `Student ${code}`, anonymous: true }, o);
  }
  async list({ includeArchived = false } = {}) {
    return (await this.fw.repo.listProfiles()).filter((p) => includeArchived || !p.archivedAt);
  }
  async get(id) { return id === this.current?.id ? this.current : this.fw.repo.getProfile(id); }

  async select(id) {
    if (this.current?.id === id) return this.current;
    if (this.fw.developer.active) await this.fw.developer.stop({ restore: false });
    const p = await this.fw.repo.getProfile(id);
    if (!p) throw new Error("Profile not found.");
    if (p.archivedAt) throw new Error("Restore this profile before selecting it.");
    await this.fw.leaveProfile();
    this.current = p;
    if (!this.fw.storageStatus?.error) this.fw.prefs.set("lastProfile", id);
    await this.fw.enterProfile(p);
    return p;
  }

  /** Starts a temporary profile held only in memory. */
  async startGuest() {
    if (this.fw.developer.active) await this.fw.developer.stop({ restore: false });
    await this.fw.leaveProfile();
    const now = this.fw.now();
    this.current = { id: `guest-${uuid()}`, displayName: "Guest", isGuest: true, createdAt: now, updatedAt: now, archivedAt: null, dismissed: {} };
    await this.fw.newGuestRepo().putProfile(this.current);
    await this.fw.enterProfile(this.current);
    return this.current;
  }
  /** Copies guest work into a new permanent profile and switches to it. */
  async saveGuest(input) {
    const guest = this.current;
    if (!guest?.isGuest) throw new Error("There is no guest session to save.");
    await this.fw.flush();
    const data = await this.fw.repoFor(guest.id).readAll(guest.id);
    const profile = await this.create(input, { select: false });
    await this.fw.repo.writeAll(profile.id, { ...data, profile });
    await this.select(profile.id);
    return profile;
  }

  async update(id, patch) {
    const clean = this.#clean(patch);
    const p = await this.fw.repoFor(id).updateProfile(id, (old) => this.#check({ ...old, ...clean }));
    if (this.current?.id === id) this.current = p;
    this.fw.changed("profiles");
    return p;
  }
  rename(id, displayName) { return this.update(id, { displayName }); }

  async duplicate(id, displayName) {
    await this.fw.flush();
    const data = await this.fw.repo.readAll(id);
    if (!data.profile) throw new Error("Profile not found.");
    const now = this.fw.now();
    const profile = { ...data.profile, id: uuid(), displayName: str(displayName, 80) || `${data.profile.displayName} (Copy)`, duplicatedFrom: id, createdAt: now, updatedAt: now, archivedAt: null };
    await this.fw.repo.writeAll(profile.id, { ...data, profile });
    this.fw.changed("profiles");
    return profile;
  }
  async archive(id) {
    if (this.current?.id === id) await this.startGuest();
    await this.fw.repo.updateProfile(id, () => ({ archivedAt: this.fw.now() }));
    if (this.fw.prefs.get("lastProfile") === id) this.fw.prefs.remove("lastProfile");
    this.fw.changed("profiles");
  }
  async restore(id) {
    await this.fw.repo.updateProfile(id, () => ({ archivedAt: null }));
    this.fw.changed("profiles");
  }
  /** Permanent. `confirm: true` is required so a stray call cannot erase work. */
  async remove(id, { confirm = false } = {}) {
    if (!confirm) throw new Error("Pass { confirm: true } to delete a profile.");
    if (this.current?.id === id) await this.startGuest();
    await this.fw.repo.deleteProfile(id);
    if (this.fw.prefs.get("lastProfile") === id) this.fw.prefs.remove("lastProfile");
    this.fw.changed("profiles");
  }
  /** Clears progress but keeps the profile. A recovery snapshot is taken first. */
  async resetProgress(id, { confirm = false } = {}) {
    if (!confirm) throw new Error("Pass { confirm: true } to reset progress.");
    const active = this.current?.id === id;
    if (active) await this.fw.leaveProfile();
    const repo = this.fw.repoFor(id);
    await repo.addSnapshot(id, "Before Progress Reset", await repo.readAll(id));
    await repo.resetProgress(id);
    const p = await repo.updateProfile(id, () => ({ courseResetAt: null, dismissed: {} }));
    if (active) this.current = p;
    if (active) await this.fw.enterProfile(this.current);
    this.fw.changed("data", id);
  }
  async setDismissed(id, dismissed) {
    const p = await this.fw.repoFor(id).updateProfile(id, () => ({ dismissed }));
    if (this.current?.id === id) this.current = p;
  }
}
