/**
 * Element builder. Text always goes in through text nodes, so stored or imported
 * strings can never become markup.
 */
const SVG_NS = "http://www.w3.org/2000/svg";
function build(node, props, kids) {
  for (const [k, v] of Object.entries(props ?? {})) {
    if (k.startsWith("aria-") && typeof v === "boolean") { node.setAttribute(k, String(v)); continue; }
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.setAttribute("class", v);
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "value" || k === "checked" || k === "selected" || k === "indeterminate") node[k] = v;
    else if (k === "style" && typeof v === "object") for (const [p, x] of Object.entries(v)) node.style.setProperty(p, x);
    else node.setAttribute(k, v === true ? "" : v);
  }
  add(node, kids);
  return node;
}
export function add(node, kids) {
  for (const k of [kids].flat(Infinity)) if (k !== null && k !== undefined && k !== false && k !== "") node.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return node;
}
export const h = (tag, props, ...kids) => build(document.createElement(tag), props, kids);
export const s = (tag, props, ...kids) => build(document.createElementNS(SVG_NS, tag), props, kids);
let uid = 0;
export const nextId = (p = "lf") => `${p}-${++uid}`;

export const button = (label, onClick, { kind = "", ...props } = {}) => h("button", { type: "button", class: `lf-btn ${kind ? `lf-btn-${kind}` : ""}`, onClick, ...props }, label);

export function field(label, control, help) {
  control.id ||= nextId("lf-f");
  const hid = help ? nextId("lf-h") : null;
  if (hid) control.setAttribute("aria-describedby", hid);
  return h("div", { class: "lf-field" }, h("label", { for: control.id }, label), control, help && h("p", { class: "lf-help", id: hid }, help));
}
export function select(options, value, onChange, props = {}) {
  const el = h("select", { class: "lf-input", ...props }, options.map((o) => h("option", { value: o.value }, o.label)));
  el.value = value ?? "";
  if (onChange) el.addEventListener("change", () => onChange(el.value));
  return el;
}
export const input = (props = {}) => h("input", { class: "lf-input", type: "text", ...props });

/** Table that turns into labelled rows on narrow screens. Column: { label, num, cell(row) } */
export function table(columns, rows, { caption, rowProps, className = "" } = {}) {
  return h("div", { class: "lf-table-wrap" }, h("table", { class: `lf-table ${className}` },
    caption && h("caption", { class: "lf-sr" }, caption),
    h("thead", null, h("tr", null, columns.map((c) => h("th", { scope: "col", class: c.num ? "lf-num" : null, ...(c.th ?? {}) }, c.header ?? c.label)))),
    h("tbody", null, rows.map((r) => h("tr", rowProps?.(r) ?? null, columns.map((c, i) => h(i === 0 ? "th" : "td", { ...(i === 0 ? { scope: "row" } : {}), class: c.num ? "lf-num" : null, "data-label": c.label || null }, c.cell(r))))))));
}

export const empty = (text) => h("p", { class: "lf-empty" }, text);
export function section(title, ...kids) {
  const id = nextId("lf-s");
  return h("section", { class: "lf-section", "aria-labelledby": id }, h("h3", { id }, title), kids);
}
export const statusTag = (status) => h("span", { class: `lf-status lf-status-${status.toLowerCase().replace(/\s+/g, "-")}` }, status);
export function progressBar(value, label) {
  const p = Math.round(value * 100);
  return h("div", { class: "lf-progress", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": p, "aria-label": label }, h("span", { style: { width: `${p}%` } }));
}
export function stats(items, cls = "") {
  return h("dl", { class: `lf-stats ${cls}` }, items.map(([label, value, note]) => h("div", null, h("dt", null, label), h("dd", null, value, note && h("small", null, note)))));
}
export function download(filename, content, type = "application/json") {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const a = h("a", { href: url, download: filename, style: { display: "none" } });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
export const focusables = (el) => [...el.querySelectorAll(FOCUSABLE)].filter((x) => x.getClientRects().length > 0);
