import { button, empty, h, section, statusTag } from "../dom.js";
import { dateTime } from "../fmt.js";

export async function render({ fw, source }) {
  const list = await source.reviews({ limit: 100 });
  return section("Saved After-Action Reviews", list.length ? h("ul", { class: "lf-list" }, list.map((r) => h("li", null, h("div", { class: "lf-row" }, h("div", { class: "lf-grow" }, h("strong", null, r.title), h("div", { class: "lf-meta" }, h("span", null, dateTime(r.ts)), r.studentNotes && h("span", null, "Has notes"))), statusTag(r.resultLabel ?? (r.result === "passed" ? "Passed" : r.result === "failed" ? "Failed" : "Ungraded")),
    button("Open", async () => { if (typeof fw.callbacks.onOpenReview === "function" && !source.readOnly) fw.call("onOpenReview", { review: r, reviewId: r.id }); else (await import("../aar.js")).openReview(fw, r, { readOnly: source.readOnly, buttons: ["export"] }); }, { kind: "small", "aria-label": `Open ${r.title}` }))))) : empty("After-action reviews are saved here. Stage and level reviews are under Course Progress."));
}
