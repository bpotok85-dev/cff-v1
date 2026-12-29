import { button, empty, field, h, input } from "./dom.js";
import { dialog, toast } from "./overlay.js";
import { dateTime, dur } from "./fmt.js";

export const LOCAL_NOTICE = "Profiles keep each student's records separate on this computer. They do not use passwords, so anyone who can use this browser can open any profile.";

/** Builds inputs from the configured profile fields. */
export function profileForm(fields, values = {}) {
  const inputs = Object.fromEntries(fields.map((f) => [f.key, f.multiline ? h("textarea", { class: "lf-input", maxlength: f.maxLength, value: values[f.key] ?? "" }) : input({ value: values[f.key] ?? "", maxlength: f.maxLength, required: f.required, autocomplete: "off" })]));
  return {
    el: h("div", { class: "lf-form" }, fields.map((f) => { const x = field(`${f.label}${f.required ? " (Required)" : ""}`, inputs[f.key], f.help); if (f.multiline) x.classList.add("lf-wide"); return x; })),
    values: () => Object.fromEntries(fields.map((f) => [f.key, inputs[f.key].value])),
    check() { const bad = fields.find((f) => f.required && !inputs[f.key].value.trim()); if (bad) { inputs[bad.key].setAttribute("aria-invalid", "true"); inputs[bad.key].focus(); } return !bad; }
  };
}
export function createProfileDialog(fw, { title = "Create Profile", save } = {}) {
  return new Promise((resolve) => {
    const form = profileForm(fw.profiles.fields);
    dialog(fw, {
      title, body: [form.el, h("p", { class: "lf-help" }, LOCAL_NOTICE)],
      actions: [{ label: "Cancel", run: (l) => l.close(null) }, { label: "Create Profile", kind: "primary", run: async (l) => {
        if (!form.check()) return;
        try { l.close(await (save ? save(form.values()) : fw.profiles.create(form.values()))); } catch (e) { toast(fw, e.message, "error"); }
      } }],
      onClose: (r) => resolve(r ?? null)
    });
  });
}
export async function openProfilePicker(fw) {
  const list = await fw.profiles.list({ includeArchived: true });
  const live = list.filter((p) => !p.archivedAt), old = list.filter((p) => p.archivedAt);
  let layer;
  const act = (fn) => async () => { try { await fn(); layer.close(); } catch (e) { toast(fw, e.message, "error"); } };
  const row = (p) => h("li", null, h("div", { class: "lf-row" },
    h("div", { class: "lf-grow" }, h("strong", null, p.displayName), " ", p.demo && h("span", { class: "lf-demo" }, "Demo"), h("div", { class: "lf-meta" }, p.group && h("span", null, p.group), h("span", null, p.lastActivityAt ? `Last active ${dateTime(p.lastActivityAt)}` : "No activity yet"), p.totalLearningMs > 0 && h("span", null, dur(p.totalLearningMs)))),
    p.archivedAt ? button("Restore", act(() => fw.profiles.restore(p.id))) : p.id === fw.profiles.current?.id ? h("span", { class: "lf-status" }, "Active") : button("Select", act(() => fw.profiles.select(p.id)), { "aria-label": `Select ${p.displayName}` })));
  layer = dialog(fw, {
    title: "Choose Student", wide: true,
    body: [live.length ? h("ul", { class: "lf-list" }, live.map(row)) : empty("No profiles yet. Create one to keep progress, or continue as a guest."),
      old.length > 0 && h("details", null, h("summary", null, `Archived (${old.length})`), h("ul", { class: "lf-list" }, old.map(row))), h("p", { class: "lf-help" }, LOCAL_NOTICE)],
    actions: [{ label: "Close", run: (l) => l.close() }, { label: "Create Anonymous", run: () => act(() => fw.profiles.createAnonymous())() }, { label: "Use As Guest", run: () => act(() => fw.profiles.startGuest())(), props: { disabled: !!fw.profiles.current?.isGuest } },
      { label: "Create Profile", kind: "primary", run: async (l) => { l.close(); await createProfileDialog(fw); } }]
  });
  return layer;
}
