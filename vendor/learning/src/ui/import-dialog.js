import { button, h, input } from "./dom.js";
import { confirmDialog, dialog, toast } from "./overlay.js";
import { date, dateTime, int, plural } from "./fmt.js";

/** Drop area with a file button. Accepts several files when `multiple` is set. */
export function dropZone({ onFiles, multiple = false, text }) {
  const pick = input({ type: "file", accept: ".json,application/json", multiple, class: "lf-sr", tabindex: "-1", "aria-hidden": "true" });
  pick.addEventListener("change", () => { if (pick.files.length) onFiles([...pick.files]); pick.value = ""; });
  const z = h("div", { class: "lf-drop" }, h("p", null, text), button(multiple ? "Choose Files" : "Choose File", () => pick.click()), pick);
  const over = (on) => (e) => { e.preventDefault(); z.classList.toggle("lf-drop-over", on); };
  z.addEventListener("dragover", over(true));
  z.addEventListener("dragleave", over(false));
  z.addEventListener("drop", (e) => { over(false)(e); const f = [...e.dataTransfer.files]; if (f.length) onFiles(multiple ? f : f.slice(0, 1)); });
  return z;
}

/** Import with preview. Nothing is written until the final button is pressed. */
export function openImportDialog(fw) {
  const body = h("div", { class: "lf-stack" });
  let preview = null;
  const layer = dialog(fw, { title: "Import Progress", wide: true, body, actions: [{ label: "Cancel", run: (l) => l.close() }] });
  const choices = [];
  const go = button("Import", apply, { kind: "primary", disabled: true });
  layer.actions.append(go);
  start();

  function start(error) {
    go.disabled = true;
    body.replaceChildren(...[error && h("div", { class: "lf-notice lf-notice-bad", role: "alert" }, error), dropZone({ text: "Drop a .learningprofile.json file here.", onFiles: ([f]) => load(f) }), h("p", { class: "lf-help" }, "You will see what the file contains before anything changes.")].filter(Boolean));
  }
  async function load(file) {
    body.replaceChildren(h("p", { role: "status" }, `Reading ${file.name}…`));
    try { preview = await fw.previewImport(file); show(file.name); } catch (e) { start(e.name === "ImportError" ? e.message : `The file could not be read. ${e.message}`); }
  }
  function show(name) {
    choices.length = 0;
    body.replaceChildren(
      h("div", { class: "lf-meta" }, h("span", null, name), h("span", null, `Exported ${dateTime(preview.exportedAt)}`), h("span", null, `Course version ${preview.course.version}`)),
      ...preview.warnings.map((w) => h("div", { class: "lf-notice lf-notice-warn" }, w)),
      h("ul", { class: "lf-list" }, preview.items.map(row)),
      ...(preview.preferences.theme && preview.preferences.theme !== fw.theme ? [h("label", { class: "lf-check" }, (body.pref = h("input", { type: "checkbox" })), `Also use the ${preview.preferences.theme} theme from this file`)] : []));
    update();
    go.focus();
  }
  function row(it) {
    const group = `lf-imp-${it.index}`, m = it.merge;
    const opts = [["new", it.conflict ? "Import As A Separate Profile" : "Import As New Profile", it.conflict ? `Creates “${it.name} (Imported)”.` : null]];
    if (it.target) {
      opts.unshift(["merge", `Merge With ${it.target.name}`, m.summaryIgnored ? "This file has totals without attempt details, so they cannot be merged safely. Import it as a separate profile instead." : `Adds ${plural(m.attemptsAdded, "new attempt")}. ${int(m.attemptsKnown)} already here.${m.conflicts ? ` ${plural(m.conflicts, "record")} differ, and the copy on this computer is kept.` : ""}${m.tooOld ? ` ${plural(m.tooOld, "older record")} already counted in saved totals.` : ""}`]);
      opts.push(["replace", `Replace ${it.target.name}`, "Removes the progress on this computer and uses the file. A recovery snapshot is saved first."]);
    }
    opts.push(["skip", "Do Not Import", null]);
    const c = { it, action: it.suggested };
    choices.push(c);
    return h("li", null,
      h("div", null, h("strong", null, it.name), " ", it.demo && h("span", { class: "lf-demo" }, "Demonstration Data")),
      h("div", { class: "lf-meta" }, it.studentId && h("span", null, it.studentId), h("span", null, plural(it.attempts, "attempt")), h("span", null, plural(it.sessions, "session")), it.from && h("span", null, `${date(it.from)} to ${date(it.to)}`)),
      it.warnings.map((w) => h("p", { class: "lf-help" }, w)),
      it.identical ? h("p", null, "This computer already has everything in this file.") : it.conflict === "same-profile" ? h("p", null, "This student already has a profile here.") : it.conflict && h("p", null, "A profile with the same name or identifier exists. It may be a different student, so choose what to do."),
      h("fieldset", { style: { border: 0, padding: 0, margin: 0 } }, h("legend", { class: "lf-sr" }, `Action For ${it.name}`), opts.map(([v, l, help]) => h("label", { class: "lf-check", style: { "align-items": "start" } },
        h("input", { type: "radio", name: group, value: v, checked: c.action === v, style: { "margin-top": "3px" }, onChange: () => { c.action = v; update(); } }), h("span", null, l, help && h("span", { class: "lf-help", style: { display: "block" } }, help))))));
  }
  function update() {
    const n = choices.filter((c) => c.action && c.action !== "skip").length;
    go.disabled = choices.some((c) => !c.action) || !n;
    go.textContent = n > 1 ? `Import ${n} Profiles` : "Import";
  }
  async function apply() {
    const rep = choices.filter((c) => c.action === "replace");
    if (rep.length && !(await confirmDialog(fw, { title: "Replace Progress", text: `This removes the current progress for ${rep.map((c) => c.it.target.name).join(", ")} on this computer. You can undo it from Recovery Snapshots in Profile Settings.`, confirmLabel: "Replace", danger: true }))) return;
    go.disabled = true;
    try {
      const res = await fw.applyImport(preview, choices.map((c) => ({ index: c.it.index, action: c.action, confirm: c.action === "replace" })), { applyPreferences: !!body.pref?.checked });
      const done = res.filter((r) => r.action !== "skip");
      layer.close();
      toast(fw, done.length === 1 ? `${done[0].name}: ${{ new: "imported", merge: "merged", replace: "replaced" }[done[0].action]}.` : `${done.length} profiles imported.`);
      const news = done.find((r) => r.action === "new");
      if (fw.profiles.current?.isGuest && done.length === 1 && news) await fw.profiles.select(news.profileId);
    } catch (e) {
      go.disabled = false;
      body.prepend(h("div", { class: "lf-notice lf-notice-bad", role: "alert" }, e.name === "QuotaExceededError" ? "There is not enough storage for this import. That profile was not changed. Free some space in Profile Settings and try again." : `The import stopped. ${e.message}`));
    }
  }
  return layer;
}
