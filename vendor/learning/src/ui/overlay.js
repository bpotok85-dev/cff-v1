import { button, focusables, h, nextId } from "./dom.js";

const stack = [];
/**
 * Modal layer used by dialogs and full-screen dashboards: traps focus, closes on
 * Escape, returns focus to where it was, and makes the host page inert to scrolling.
 */
export function openLayer(fw, content, { label, labelledby, className = "", onClose, dismissable = true, initialFocus } = {}) {
  const back = document.activeElement;
  const root = h("div", { class: `lf-root lf-layer ${className}`, "data-theme": fw.theme, role: "dialog", "aria-modal": "true", "aria-label": label, "aria-labelledby": labelledby, tabindex: "-1" }, content);
  const offTheme = fw.on("theme", (t) => root.setAttribute("data-theme", t));
  let open = true;
  const layer = {
    el: root,
    get isOpen() { return open; },
    close(result) {
      if (!open) return;
      open = false;
      stack.splice(stack.indexOf(layer), 1);
      root.removeEventListener("keydown", onKey);
      offTheme();
      root.remove();
      if (!stack.length) document.documentElement.classList.remove("lf-locked");
      if (back?.isConnected) back.focus({ preventScroll: true });
      onClose?.(result);
    }
  };
  const onKey = (e) => {
    if (e.key === "Escape" && dismissable && !e.defaultPrevented) { e.stopPropagation(); e.preventDefault(); layer.close(); }
    if (e.key !== "Tab") return;
    const f = focusables(root);
    if (!f.length) return e.preventDefault();
    const first = f[0], last = f[f.length - 1], cur = document.activeElement;
    if (e.shiftKey && (cur === first || cur === root)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
  };
  root.addEventListener("keydown", onKey);
  document.body.append(root);
  document.documentElement.classList.add("lf-locked");
  stack.push(layer);
  (initialFocus ?? root).focus({ preventScroll: true });
  return layer;
}

/** Small dialog. `actions` receive the layer so they can close it with a result. */
export function dialog(fw, { title, body, actions = [], wide = false, onClose }) {
  const id = nextId("lf-d");
  let layer;
  const bar = h("div", { class: "lf-dialog-actions" }, actions.map((a) => button(a.label, () => a.run(layer), { kind: a.kind, ...(a.props ?? {}) })));
  const box = h("div", { class: `lf-dialog ${wide ? "lf-dialog-wide" : ""}` }, h("h2", { id }, title), h("div", { class: "lf-dialog-body" }, body), bar);
  layer = openLayer(fw, box, { labelledby: id, className: "lf-modal", onClose, initialFocus: box.querySelector("input,select,textarea") ?? bar.querySelector("button") });
  layer.box = box;
  layer.actions = bar;
  return layer;
}
export function confirmDialog(fw, { title, text, confirmLabel = "Confirm", danger = false, requireText }) {
  return new Promise((resolve) => {
    const box = requireText ? h("input", { class: "lf-input", type: "text", autocomplete: "off", "aria-label": `Type ${requireText} to confirm` }) : null;
    dialog(fw, {
      title,
      body: [[].concat(text).map((t) => h("p", null, t)), box && h("p", null, "Type ", h("strong", null, requireText), " to confirm."), box],
      actions: [
        { label: "Cancel", run: (l) => l.close(false) },
        { label: confirmLabel, kind: danger ? "danger" : "primary", run: (l) => { if (box && box.value.trim() !== requireText) { box.setAttribute("aria-invalid", "true"); box.focus(); } else l.close(true); } }
      ],
      onClose: (r) => resolve(r === true)
    });
  });
}
export function promptDialog(fw, { title, label, value = "", confirmLabel = "Save", maxLength = 80 }) {
  return new Promise((resolve) => {
    const box = h("input", { class: "lf-input", type: "text", value, maxlength: maxLength, "aria-label": label });
    const go = (l) => { if (box.value.trim()) l.close(box.value.trim()); else { box.setAttribute("aria-invalid", "true"); box.focus(); } };
    const l = dialog(fw, { title, body: h("div", { class: "lf-field" }, h("span", { class: "lf-label" }, label), box), actions: [{ label: "Cancel", run: (x) => x.close(null) }, { label: confirmLabel, kind: "primary", run: go }], onClose: (r) => resolve(r ?? null) });
    box.addEventListener("keydown", (e) => { if (e.key === "Enter") go(l); });
    box.select();
  });
}
export function toast(fw, text, kind = "") {
  const t = h("div", { class: `lf-root lf-toast ${kind && `lf-toast-${kind}`}`, "data-theme": fw.theme, role: kind === "error" ? "alert" : "status" }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), kind === "error" ? 8000 : 3500);
}
