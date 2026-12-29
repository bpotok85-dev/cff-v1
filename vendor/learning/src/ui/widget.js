import { button, h, progressBar } from "./dom.js";
import { dur, pct } from "./fmt.js";

/**
 * Small homepage panel. Reads the summary record only, and redraws only after data changes.
 * @param o.show  any of "progress", "recommendation", "skills", "practice", "actions"
 * @returns { el, refresh, destroy }
 */
export async function mountWidget(fw, container, { show = ["progress", "practice", "recommendation", "skills", "actions"], title = "My Progress" } = {}) {
  const el = h("section", { class: "lf-root lf-widget", "data-theme": fw.theme, "aria-label": title });
  container.append(el);
  let dead = false, timer = null, ticket = 0;
  const refresh = async () => {
    const mine = ++ticket, p = await fw.progress(), recs = await fw.recommendations.list({ limit: 1 }), skills = await fw.skills.list();
    if (dead || mine !== ticket) return;
    const r = recs[0], s = fw.practice.current, canPractice = typeof fw.callbacks.onStartPractice === "function", has = (k) => show.includes(k);
    const judged = skills.filter((x) => x.opportunities), count = (k) => judged.filter(k).length, cfg = fw.skills.config;
    const focus = document.activeElement?.closest?.(".lf-widget") === el ? document.activeElement.textContent : null;
    el.replaceChildren(...[
      h("div", { class: "lf-widget-head" }, h("h2", null, title), h("span", { class: "lf-help" }, fw.profiles.current.displayName)),
      has("progress") && p.stagesTotal > 0 && h("div", null, h("div", { class: "lf-widget-line" }, h("strong", { class: "lf-num" }, pct(p.percent)), h("span", { class: "lf-help" }, `${p.stagesDone} of ${p.stagesTotal} stages, ${dur(p.time.activeMs)}`)), progressBar(p.percent, "Course Completion")),
      has("practice") && s && h("div", { class: "lf-widget-line" }, h("span", null, `Practice: ${s.done} of ${s.target} done`), s.status === "paused" && canPractice && button("Resume", () => fw.practice.resume(), { kind: "small" })),
      has("recommendation") && r && !s && h("div", { class: "lf-widget-rec" }, h("div", { class: "lf-widget-line" }, h("strong", null, r.title), h("span", { class: "lf-help" }, `About ${r.estimatedMinutes} min`)), h("p", { class: "lf-help" }, r.reason), canPractice && button("Start Practice", () => fw.openPracticeSetup({ skillIds: [r.skillId], activityId: r.activityId, source: "recommended", count: r.exercises }), { kind: "small" })),
      has("skills") && judged.length > 0 && h("p", { class: "lf-help" }, [...cfg.categories, cfg.insufficient].map((c) => [c.label, count((x) => x.category.id === c.id)]).filter((x) => x[1]).map(([l, n]) => `${l} ${n}`).join(" · ")),
      has("actions") && h("div", { class: "lf-row" }, p.current && typeof fw.callbacks.onContinue === "function" && button("Continue", () => fw.call("onContinue", { levelId: p.current.levelId, stageId: p.current.stageId }), { kind: "primary" }), button("Open Dashboard", () => fw.dashboard.open()))
    ].filter(Boolean));
    if (focus) [...el.querySelectorAll("button")].find((b) => b.textContent === focus)?.focus();
  };
  const soon = () => { clearTimeout(timer); timer = setTimeout(refresh, 250); };
  const off = [fw.on("changed", soon), fw.on("profile", soon), fw.on("theme", (t) => el.setAttribute("data-theme", t))];
  await refresh();
  return { el, refresh, destroy() { dead = true; clearTimeout(timer); off.forEach((f) => f()); el.remove(); } };
}
