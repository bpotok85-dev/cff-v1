import { button, empty, field, h, section, select, stats } from "../dom.js";
import { confirmDialog, promptDialog, toast } from "../overlay.js";
import { bytes, dateTime, dur, int, plural } from "../fmt.js";
import { createProfileDialog, LOCAL_NOTICE, openProfilePicker, profileForm } from "../profile-picker.js";
import { openImportDialog } from "../import-dialog.js";

export async function render({ fw, source, dash }) {
  const p = source.profile, repo = source.repo;
  const [rollup, usage, snaps, backup] = [await source.rollup(), await fw.storageUsage().catch(() => null), await repo.listSnapshots(p.id).catch(() => []), await fw.migrationBackup().catch(() => null)];
  const RESETS = [
    ["course", "Reset Course Progress", "Completed stages and levels start again. Attempts, skills and practice history stay."],
    ["analytics", "Reset Analytics History", "Attempts, mistakes, reviews and learning time are cleared. Course completion and practice history stay."],
    ["practice", "Reset Practice History", "Practice sessions, their results and your recommendation choices are cleared. Course progress and attempts stay."],
    ["profile", "Reset Everything", "Every record for this student is cleared. Only the profile details stay."]
  ];
  const guard = (fn, ok) => async () => { try { const r = await fn(); if (r !== false && ok) toast(fw, ok); } catch (e) { toast(fw, e.name === "QuotaExceededError" ? "There is not enough storage for this. Nothing was changed." : e.message, "error"); } };
  const form = profileForm(fw.profiles.fields, p);
  const retention = { ...fw.config.retention, ...fw.prefs.get("retention") };

  const guest = p.isGuest && section("Guest Session", h("p", null, "This progress will be lost when the page closes."),
    button("Save To A Profile", () => createProfileDialog(fw, { title: "Save Guest Progress", save: (v) => fw.profiles.saveGuest(v) }), { kind: "primary" }));

  const plain = p.isGuest || p.developer;
  const details = !plain && section("Student Details", form.el,
    h("div", { class: "lf-row" }, button("Save Details", guard(async () => { if (!form.check()) return false; await fw.profiles.update(p.id, form.values()); await dash.refresh(); }, "Details saved."), { kind: "primary" }),
      h("span", { class: "lf-meta" }, h("span", null, `Created ${dateTime(p.createdAt)}`), h("span", null, `Last activity ${dateTime(rollup.lastTs)}`), h("span", null, `Learning time ${dur(rollup.time.activeMs)}`))));

  const files = section("Move Or Back Up Progress",
    h("p", { class: "lf-help" }, "Export a file, copy it to another computer, and import it there. The file is not encrypted, so anyone who has it can read it."),
    h("div", { class: "lf-row" }, button("Export This Student", guard(() => fw.exportProfile({ profileId: p.id })), { kind: "primary" }), button("Export Progress Only", guard(() => fw.exportProfile({ profileId: p.id, kind: "progress-only" }))), button("Export All Students", guard(() => fw.exportAll())), button("Import", () => openImportDialog(fw))));

  const manage = !plain && section("Manage Profile", h("p", { class: "lf-help" }, LOCAL_NOTICE),
    h("div", { class: "lf-row" }, button("Switch Student", () => openProfilePicker(fw)),
      button("Duplicate", guard(async () => { const n = await promptDialog(fw, { title: "Duplicate Profile", label: "Name For The Copy", value: `${p.displayName} (Copy)` }); if (!n) return false; await fw.profiles.duplicate(p.id, n); }, "Copy created.")),
      button("Archive", guard(async () => { if (!(await confirmDialog(fw, { title: "Archive Profile", text: `${p.displayName} will be hidden from the student list. You can restore the profile at any time.`, confirmLabel: "Archive" }))) return false; await fw.profiles.archive(p.id); }, "Profile archived.")),
      button("Delete Profile", guard(async () => { if (!(await confirmDialog(fw, { title: "Delete Profile", text: ["This permanently deletes the profile, its history and its recovery snapshots from this computer.", "Export it first if you may need it again."], confirmLabel: "Delete Profile", danger: true, requireText: "DELETE" }))) return false; await fw.profiles.remove(p.id, { confirm: true }); }, "Profile deleted."), { kind: "danger" })));

  const resets = section("Reset Records", h("p", { class: "lf-help" }, "Each choice asks for confirmation and saves a recovery snapshot first."),
    h("ul", { class: "lf-list" }, RESETS.map(([scope, label, text]) => h("li", null, h("div", { class: "lf-row" }, h("div", { class: "lf-grow" }, h("strong", null, label), h("p", { class: "lf-help" }, text)),
      button("Reset", guard(async () => { if (!(await confirmDialog(fw, { title: label, text, confirmLabel: "Reset", danger: true, requireText: "RESET" }))) return false; await fw.reset({ scope, profileId: p.id, confirm: true }); }, "Records reset."), { kind: "small lf-btn-danger", "aria-label": label }))))));

  const recovery = !plain && section("Recovery Snapshots", h("p", { class: "lf-help" }, `Saved automatically before a merge, replacement or reset. The latest ${fw.config.snapshotLimit} are kept.`),
    backup && h("div", { class: "lf-notice lf-row" }, h("span", { class: "lf-grow" }, `A copy of all profiles from before the version ${backup.to} database upgrade is kept (${dateTime(backup.at)}).`), button("Delete Copy", guard(async () => { if (!(await confirmDialog(fw, { title: "Delete Upgrade Copy", text: "Your current records are not affected. You will no longer be able to go back to how they were before the upgrade.", confirmLabel: "Delete", danger: true }))) return false; await fw.deleteMigrationBackup({ confirm: true }); await dash.refresh(); }, "Copy deleted."), { kind: "small" })),
    snaps.length ? h("ul", { class: "lf-list" }, snaps.map((s) => h("li", null, h("div", { class: "lf-row" }, h("div", { class: "lf-grow" }, h("strong", null, s.reason), h("div", { class: "lf-meta" }, h("span", null, dateTime(s.ts)), h("span", null, plural(s.attempts, "attempt")))),
      button("Restore", guard(async () => { if (!(await confirmDialog(fw, { title: "Restore Snapshot", text: "This puts the profile back to how it was at that time. The current state is saved as a new snapshot first.", confirmLabel: "Restore" }))) return false; await fw.restoreSnapshot(s.id); }, "Snapshot restored."), { kind: "small" }), button("Delete", guard(async () => { await repo.deleteSnapshot(s.id); await dash.refresh(); }), { kind: "small" }))))) : empty("No snapshots yet."));

  const storage = section("Storage",
    usage && stats([["Saved In", usage.kind === "indexedDB" ? "This Browser" : "Memory Only"], ["Space Used", bytes(usage.usageBytes), usage.quotaBytes ? `of about ${bytes(usage.quotaBytes)} allowed, all data for this site` : "Not reported by this browser"], ["Profiles", int(usage.counts.profiles)], ["Attempts", int(usage.counts.attempts)], ["Other Events", int(usage.counts.events)], ["Waiting To Save", int(usage.pendingEvents)]]),
    h("div", { class: "lf-filters" }, field("Keep Attempt Details For", select([{ value: "", label: "Always" }, { value: 90, label: "90 Days" }, { value: 180, label: "180 Days" }, { value: 365, label: "1 Year" }], retention.maxAgeDays ?? "", async (v) => {
      if (v && !(await confirmDialog(fw, { title: "Limit Saved History", text: `Attempt details older than ${v} days will be deleted for each student when their profile opens, starting with this one now. Totals and completion stay correct. Period filters, answers and notes for those attempts will be gone.`, confirmLabel: "Delete Older Details", danger: true }))) return dash.refresh();
      fw.prefs.set("retention", { maxAgeDays: v ? +v : null });
      const r = await fw.applyRetention(p.id);
      toast(fw, r.removed ? `${plural(r.removed, "older record")} removed.` : "Setting saved.");
      dash.refresh();
    })), field("Theme", select([{ value: "dark", label: "Dark" }, { value: "olive", label: "Olive" }, { value: "light", label: "Light" }], fw.theme, (v) => fw.setTheme(v)))));

  return h("div", { class: "lf-stack" }, guest, details, files, manage, resets, recovery, storage);
}
