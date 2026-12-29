import { button, download, h, nextId, table } from "./dom.js";
import { openLayer } from "./overlay.js";
import { answer, dateTime, dur, int, num, pct } from "./fmt.js";
import { barList } from "./charts.js";
import { EVENT_TYPES as T } from "../core/events.js";
import { plainData, str, uuid } from "../core/util.js";

const BUTTONS = {
  continue: { label: "Continue", kind: "primary", closes: true }, retry: { label: "Retry", closes: true, callback: "onRetryExercise" },
  "review-mistakes": { label: "Review Mistakes", closes: true }, home: { label: "Return Home", closes: true, callback: "onReturnHome" }, export: { label: "Export Review" }
};
const SAFE_IMAGE = /^(https?:|blob:|data:image\/(png|jpe?g|gif|webp|avif);|(?![a-z][a-z0-9+.-]*:))/i;

/**
 * Renders one content block. Text is always text: HTML strings are never parsed.
 * A live DOM node (a diagram the host drew) may be passed as { type: "node", node }.
 */
function block(b, fw) {
  if (b === null || b === undefined) return null;
  if (typeof b !== "object") return h("p", { class: "lf-pre" }, b);
  if (b instanceof Node) return h("div", { class: "lf-media" }, b);
  const title = b.title && h("h4", null, b.title);
  if (b.type === "table") return h("div", { class: "lf-stack", style: { gap: "6px" } }, title, table(b.columns.map((c, i) => ({ label: str(c), cell: (r) => answer(r[i]) })), b.rows, { className: "lf-plain", caption: b.title }));
  if (b.type === "image" && SAFE_IMAGE.test(b.src ?? "")) return h("figure", { class: "lf-media" }, title, h("img", { src: b.src, alt: b.alt ?? "", loading: "lazy" }), b.caption && h("figcaption", { class: "lf-help" }, b.caption));
  if (b.type === "node" && b.node instanceof Node) return h("figure", { class: "lf-media" }, title, b.node, b.caption && h("figcaption", { class: "lf-help" }, b.caption));
  if (b.type === "list") return h("div", null, title, h("ul", { class: "lf-actions-list" }, (b.items ?? []).map((x) => h("li", null, answer(x)))));
  if (b.type === "node" || b.type === "image") return h("p", { class: "lf-help" }, `${b.title ?? "Picture"} is not available in this saved copy.`);
  return h("div", null, title, h("p", { class: "lf-pre" }, answer(b.text)));
}
const blocks = (v, fw) => (v === undefined || v === null ? [] : [].concat(v).map((b) => block(b, fw)));
const clock = (ms) => { const s = Math.floor(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };

/** Builds the review body on its own, for hosts that supply their own container. */
export function renderReview(fw, r, { readOnly = false, notes } = {}) {
  const part = (title, ...kids) => { const c = kids.flat().filter(Boolean); return c.length ? h("section", { class: "lf-section" }, h("h3", null, title), c) : null; };
  const label = r.result === "passed" ? "Passed" : r.result === "failed" ? "Did Not Pass" : r.resultLabel ?? "Completed";
  const facts = [["Time", r.durationMs !== undefined ? dur(r.durationMs) : null], [r.standard?.label ?? "Standard", r.standard?.value ?? (typeof r.standard !== "object" ? r.standard : null)], ["Actual Result", r.actual], ["Difference", r.difference], ["Score", r.score], ...(r.metrics ?? [])].filter(([, v]) => v !== null && v !== undefined && v !== "");
  return h("div", { class: "lf-aar" },
    h("div", { class: `lf-aar-result lf-${r.result ?? "none"}` }, h("strong", null, r.resultLabel ?? label), r.ts && h("span", { class: "lf-help" }, dateTime(r.ts))),
    r.highlights?.length && h("p", { class: "lf-aar-text" }, r.highlights.join(" ")),
    r.summary && h("div", null, blocks(r.summary, fw)),
    facts.length > 0 && h("dl", { class: "lf-stats" }, facts.map(([k, v]) => h("div", null, h("dt", null, k), h("dd", null, answer(v))))),
    part("Skills Assessed", r.skills?.length && table([
      { label: "Skill", cell: (x) => x.name ?? x.id }, { label: "Result", cell: (x) => h("span", { class: `lf-status ${x.passed === null || x.passed === undefined ? "lf-cat-none" : x.passed ? "lf-status-passed" : "lf-status-failed"}` }, x.passed === null || x.passed === undefined ? "Not Assessed" : x.passed ? "Correct" : "Not Correct") },
      { label: "Your Value", num: true, cell: (x) => answer(x.submittedValue) }, { label: "Expected", num: true, cell: (x) => answer(x.expectedValue) }, { label: "Error", num: true, cell: (x) => (x.percentageError !== undefined ? `${num(x.percentageError)}%` : x.absoluteError !== undefined ? num(x.absoluteError, 2) : "—") }
    ], r.skills, { className: "lf-plain", caption: "Skills Assessed" }), r.skills?.some((x) => x.feedback) && h("ul", null, r.skills.filter((x) => x.feedback).map((x) => h("li", null, h("strong", null, `${x.name ?? x.id}: `), x.feedback)))),
    part("Skill Accuracy", r.skillAccuracy?.length && barList({ title: "Correct Results", rows: r.skillAccuracy.map((x) => ({ label: x.name, value: x.accuracy, text: pct(x.accuracy), note: `n=${x.n}`, weak: !x.enough })), note: r.skillAccuracy.some((x) => !x.enough) ? "Striped bars have too few results to judge." : null }).el,
      r.strongest?.length && h("p", null, h("strong", null, "Strongest: "), r.strongest.join(", ")), r.weakest?.length && h("p", null, h("strong", null, "Weakest: "), r.weakest.join(", ")), r.skillAccuracy?.some((x) => x.trend && x.trend !== "No Clear Change") && h("p", null, h("strong", null, "Changes: "), r.skillAccuracy.filter((x) => x.trend && x.trend !== "No Clear Change").map((x) => `${x.name} ${x.trend.toLowerCase()}`).join(", "))),
    part("Most Frequent Errors", r.topErrors?.length && table([{ label: "Error", cell: (x) => x.label }, { label: "Count", num: true, cell: (x) => int(x.count) }, { label: "Share", num: true, cell: (x) => pct(x.share) }], r.topErrors, { className: "lf-plain", caption: "Most Frequent Errors" })),
    part("Stages", r.stages?.length && table([{ label: "Stage", cell: (x) => x.name }, { label: "Status", cell: (x) => x.status }, { label: "Attempts", num: true, cell: (x) => int(x.attempts) }, { label: "Success", num: true, cell: (x) => pct(x.successRate) }], r.stages, { className: "lf-plain", caption: "Stages" })),
    part("Recommended Practice", r.practice?.length && h("ul", { class: "lf-list" }, r.practice.map((x) => h("li", null, h("div", { class: "lf-row" }, h("div", { class: "lf-grow" }, h("strong", null, x.name), h("p", { class: "lf-help" }, `${x.reason}${x.minutes ? ` About ${x.minutes} minutes.` : ""}`)), !readOnly && typeof fw.callbacks.onStartPractice === "function" && button("Start Practice", (e) => { e.currentTarget.dispatchEvent(new CustomEvent("lf-practice", { bubbles: true, detail: x.skillId })); }, { kind: "small", "aria-label": `Start Practice For ${x.name}` })))))),
    part("What Went Well", r.successes?.length && h("ul", { class: "lf-actions-list" }, r.successes.map((x) => h("li", null, x)))),
    part("What To Improve", r.failures?.length && h("ul", { class: "lf-actions-list lf-bad" }, r.failures.map((x) => h("li", null, x)))),
    part("Feedback", ...blocks(r.feedback, fw)),
    part("Responses", r.responses?.length && table([{ label: "Item", cell: (x) => answer(x.label) }, { label: "Submitted", cell: (x) => answer(x.submitted) }, { label: "Expected", cell: (x) => answer(x.expected) }], r.responses, { className: "lf-plain", caption: "Responses" })),
    part("Corrected Example", ...blocks(r.corrected, fw)),
    part("More Detail", ...blocks(r.content, fw)),
    part("Timeline", r.timeline?.length && h("ol", { class: "lf-timeline" }, r.timeline.map((t) => h("li", null, h("time", null, clock(t.atMs ?? 0)), h("span", null, t.text))))),
    part("Next Steps", r.followUp?.length && h("ul", { class: "lf-actions-list" }, r.followUp.map((x) => h("li", null, x)))),
    readOnly ? part("Student Notes", r.studentNotes && h("p", { class: "lf-pre" }, r.studentNotes)) : part("Your Notes", notes));
}

/**
 * Opens a review supplied by the host.
 * @param o.mode     "popup" (default) or "page"
 * @param o.buttons  any of continue, retry, review-mistakes, home, export, in order
 * @param o.onAction { [button]: fn } — runs instead of the matching global callback
 * @param o.save     false to skip saving the review to the profile
 */
export async function openReview(fw, review, o = {}) {
  const r = { ...review, id: review.id ?? uuid(), ts: review.ts ?? fw.now() };
  const ids = { levelId: r.levelId, stageId: r.stageId, exerciseId: r.exerciseId };
  const owner = r.profileId ?? fw.profiles.current?.id, canSave = !o.readOnly && o.save !== false && owner && fw.config.analyticsEnabled;
  const repo = canSave ? fw.repoFor(owner) : null;
  // Saved copy holds plain data only: live nodes and oversized inline images are dropped.
  const saved = () => plainData({ ...r, corrected: strip(r.corrected), content: strip(r.content), summary: strip(r.summary), feedback: strip(r.feedback) }, { depth: 7, maxString: 20000 });
  const persist = async () => { if (repo) try { await repo.saveReview(owner, saved()); } catch (e) { fw.storageError(e, {}); } };
  const notes = h("textarea", { class: "lf-input", value: r.studentNotes ?? "", maxlength: 4000, "aria-label": "Your Notes", placeholder: "What will you do next time?" });
  notes.addEventListener("change", () => { r.studentNotes = notes.value.trim(); persist(); });
  await persist();
  if (canSave) fw.record({ type: T.REVIEW_OPENED, ...ids, metadata: { reviewId: r.id } });

  const id = nextId("lf-r"), page = o.mode === "page";
  let layer;
  const run = async (key) => {
    if (key === "export") { download(`review-${str(r.title, 40).replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase() || "exercise"}.json`, JSON.stringify({ format: "learning-review", formatVersion: "1.0", review: saved() }, null, 2)); return; }
    const own = o.onAction?.[key], b = BUTTONS[key] ?? {};
    if (b.closes !== false) layer.close(key);
    if (own) return own(r);
    if (key === "review-mistakes") return fw.dashboard.open({ tab: "review" });
    if (key === "continue") { const p = await fw.progress(); if (p.current) fw.call("onContinue", { levelId: p.current.levelId, stageId: p.current.stageId }); return; }
    if (b.callback) fw.call(b.callback, ids);
  };
  const bar = h("div", { class: "lf-dialog-actions" }, (o.buttons ?? ["continue", "retry", "export"]).map((k) => { const b = typeof k === "string" ? { id: k, ...BUTTONS[k] } : k; return button(b.label ?? k, () => (b.run ? b.run(r, layer) : run(b.id)), { kind: b.kind ?? "" }); }), button("Close", () => layer.close("close")));
  const body = h("div", { class: "lf-dialog-body", tabindex: "0", role: "group", "aria-labelledby": id }, renderReview(fw, r, { readOnly: o.readOnly, notes }));
  const box = h("div", { class: `lf-dialog ${page ? "lf-page" : "lf-dialog-wide"}` }, h("h2", { id }, r.title ?? "After-Action Review"), body, bar);
  box.addEventListener("lf-practice", (e) => { layer.close("practice"); fw.openPracticeSetup({ skillIds: [e.detail], source: "recommended" }); });
  layer = openLayer(fw, box, { labelledby: id, className: page ? "lf-page-layer" : "lf-modal", initialFocus: body, onClose: () => {
    const v = notes.value.trim();
    if (!o.readOnly && v !== (r.studentNotes ?? "")) { r.studentNotes = v; persist(); }
    if (canSave) fw.record({ type: T.REVIEW_COMPLETED, ...ids, metadata: { reviewId: r.id } });
    o.onClose?.(r);
  } });
  return layer;
}
function strip(v) {
  if (v === undefined || v === null) return undefined;
  const one = (b) => (typeof b !== "object" ? b : b instanceof Node || b.type === "node" ? { type: "node", title: b.title } : b.type === "image" && /^(data|blob):/i.test(b.src ?? "") ? { type: "image", title: b.title, caption: b.caption } : b);
  return Array.isArray(v) ? v.map(one) : one(v);
}
