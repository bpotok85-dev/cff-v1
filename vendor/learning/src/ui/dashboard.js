import { button, empty, h, nextId } from "./dom.js";
import { openLayer } from "./overlay.js";
import { dur } from "./fmt.js";

/** View modules load on first use. A view with parts shows a switch above them. */
const VIEWS = [
  { id: "overview", label: "Overview", load: () => import("./views/overview.js") },
  { id: "progress", label: "Course Progress", parts: [
    { id: "levels", label: "By Level", load: () => import("./views/progress.js") },
    { id: "performance", label: "Performance", load: () => import("./views/performance.js") }] },
  { id: "skills", label: "Individual Skills", load: () => import("./views/skills.js") },
  { id: "sustainment", label: "Sustainment Training", load: () => import("./views/sustainment.js") },
  { id: "history", label: "Attempt History", load: () => import("./views/attempts.js") },
  { id: "reviews", label: "Previous Reviews", parts: [
    { id: "mistakes", label: "Mistakes", load: () => import("./views/review.js") },
    { id: "saved", label: "Saved Reviews", load: () => import("./views/saved-reviews.js") }] },
  { id: "reports", label: "Reports", load: () => import("./views/reports.js") },
  { id: "settings", label: "Profile Settings", load: () => import("./views/settings.js") }
];
/** Tab names from V1.0 still work. */
const ALIASES = { performance: ["progress", "performance"], attempts: ["history"], review: ["reviews", "mistakes"] };

export class StudentDashboard {
  constructor(fw) { this.fw = fw; this.isOpen = false; }

  /**
   * @param o.tab        first tab to show
   * @param o.container  mount inside this element instead of as a full-screen layer
   * @param o.source     a LearnerSource; defaults to the active learner
   */
  async open(o = {}) {
    if (this.isOpen) { if (o.tab) await this.show(o.tab, o.params); return; }
    this.isOpen = true;
    this.fixedSource = o.source ?? null;
    this.onClose = o.onClose;
    this.off = [];
    this.previousContext = this.fw.tracker.clock.context;
    if (!this.fixedSource) this.fw.session.setContext("review");
    this.views = VIEWS.filter((v) => !(this.source.readOnly && v.id === "settings"));
    this.titleEl = h("h2", { id: nextId("lf-t") });
    this.tabsEl = h("div", { class: "lf-tabs", role: "tablist", "aria-label": "Dashboard Sections", onKeydown: (e) => this.#tabKeys(e) });
    this.body = h("div", { class: "lf-view", role: "tabpanel", tabindex: "0", id: nextId("lf-p") });
    this.tabs = this.views.map((v) => h("button", { type: "button", class: "lf-tab", role: "tab", id: nextId("lf-tab"), "aria-controls": this.body.id, onClick: () => this.show(v.id) }, v.label));
    this.tabsEl.append(...this.tabs);
    this.notice = h("div", { hidden: true, role: "status" });
    const shell = h("div", { class: "lf-shell" },
      h("header", { class: "lf-top" }, this.titleEl,
        !this.fixedSource && button("Switch Student", async () => (await import("./profile-picker.js")).openProfilePicker(this.fw)),
        !this.fixedSource && button("Theme", () => this.fw.setTheme(this.fw.theme === "light" ? this.darkTheme ?? "dark" : ((this.darkTheme = this.fw.theme), "light")), { "aria-label": "Switch Between Light And Dark Theme" }),
        button("Close", () => this.close())),
      this.notice, this.tabsEl, this.body);
    if (o.container) {
      this.host = h("div", { class: "lf-root lf-embedded", "data-theme": this.fw.theme }, shell);
      this.off.push(this.fw.on("theme", (t) => this.host.setAttribute("data-theme", t)));
      o.container.append(this.host);
    } else {
      this.layer = openLayer(this.fw, shell, { labelledby: this.titleEl.id, onClose: () => this.#teardown() });
    }
    if (!this.fixedSource) {
      this.off.push(this.fw.on("profile", () => this.refresh()));
      this.off.push(this.fw.on("storage-error", () => this.#head()), this.fw.on("storage-recovered", () => this.#head()));
      this.off.push(this.fw.on("changed", ({ kind, id }) => { if (kind === "settings" || id === this.source.id || (kind === "profiles" && this.tab === "settings")) this.refreshSoon(); }));
    }
    await this.show(o.tab ?? "overview", o.params);
  }

  get source() { return this.fixedSource ?? this.fw.source(); }

  #head() {
    const p = this.source.profile, st = this.fw.storageStatus;
    this.titleEl.replaceChildren(p.displayName, h("small", null, p.isGuest ? "Temporary Session" : [p.studentId, p.group].filter(Boolean).join(" · ")), ...(p.developer ? [" ", h("span", { class: "lf-demo" }, "Not Student Data")] : p.demo ? [" ", h("span", { class: "lf-demo" }, "Demonstration Data")] : []));
    const pend = this.fw.tracker.queue.length && this.fw.tracker.failures;
    const text = this.fixedSource ? "Viewing an imported record. It cannot be changed here."
      : pend ? "Recent work could not be saved to this browser. It is still held in memory. Export the profile before closing this page."
      : p.developer ? "Developer testing. Nothing here affects student records."
      : p.isGuest ? "Guest progress is temporary. Save it to a profile in Profile Settings to keep it."
      : !st.persistent ? "This browser is not storing data, so progress will be lost when the page closes. Export the profile to keep it." : "";
    this.notice.hidden = !text;
    this.notice.className = `lf-notice ${pend || (!st.persistent && !p.isGuest) ? "lf-notice-warn" : ""}`;
    this.notice.textContent = text;
  }

  async show(tab, params = {}) {
    const [id, wanted] = ALIASES[tab] ?? String(tab).split("/");
    const i = Math.max(0, this.views.findIndex((v) => v.id === id));
    const view = this.views[i], ticket = (this.ticket = {});
    this.part ??= {};
    if (view.parts) this.part[view.id] = view.parts.find((x) => x.id === wanted)?.id ?? this.part[view.id] ?? view.parts[0].id;
    const shown = view.parts ? view.parts.find((x) => x.id === this.part[view.id]) : view;
    const same = this.tab === view.id && this.shownPart === shown.id, scroll = same ? this.body.scrollTop : 0;
    this.tab = view.id;
    this.shownPart = shown.id;
    this.params = params;
    this.tabs.forEach((t, k) => { t.setAttribute("aria-selected", k === i); t.tabIndex = k === i ? 0 : -1; });
    this.tabs[i].scrollIntoView?.({ block: "nearest", inline: "nearest" });
    this.body.setAttribute("aria-labelledby", this.tabs[i].id);
    this.#head();
    const cleanups = [];
    let el;
    try {
      const mod = await shown.load();
      // Views register charts with ctx.chart so they are released when the view goes away.
      el = await mod.render({ fw: this.fw, source: this.source, dash: this, params, chart: (c) => { cleanups.push(() => c.destroy()); return c.el; }, onCleanup: (f) => cleanups.push(f) });
      if (view.parts) el = h("div", { class: "lf-stack" }, h("div", { class: "lf-switch", role: "group", "aria-label": `${view.label} Sections` }, view.parts.map((x) => h("button", { type: "button", "aria-pressed": x.id === shown.id, onClick: async () => { await this.show(`${view.id}/${x.id}`); this.body.querySelector('.lf-switch [aria-pressed="true"]')?.focus(); } }, x.label))), el);
    } catch (e) {
      console.error("[LearningFramework] view failed", e);
      el = h("div", { class: "lf-notice lf-notice-bad" }, "This section could not be loaded. ", button("Try Again", () => this.refresh()));
    }
    if (ticket !== this.ticket || !this.isOpen) { cleanups.forEach((f) => f()); return; }
    this.#release();
    this.cleanups = cleanups;
    this.body.replaceChildren(el ?? empty("Nothing to show."));
    this.body.scrollTop = scroll;
  }
  refresh() { return this.show(this.tab, this.params); }
  /** Data changed elsewhere: redraw shortly, but never while someone is typing or in a dialog. */
  refreshSoon() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (!this.isOpen) return;
      const a = document.activeElement;
      if (this.body.contains(a) && a.matches("input,textarea,select")) return;
      this.refresh();
    }, 400);
  }
  #release() { this.cleanups?.forEach((f) => { try { f(); } catch (e) { console.error(e); } }); this.cleanups = []; }

  #tabKeys(e) {
    const i = this.tabs.indexOf(document.activeElement), n = this.tabs.length;
    const next = { ArrowRight: (i + 1) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (i < 0 || next === undefined) return;
    e.preventDefault();
    this.tabs[next].focus();
    this.show(this.views[next].id);
  }

  /** Closes the dashboard, then hands control to the host application. */
  launch(callback, detail) {
    const has = typeof this.fw.callbacks[callback] === "function";
    if (has) { this.close(); this.fw.call(callback, detail); }
    return has;
  }
  close() {
    if (!this.isOpen) return;
    if (this.layer) this.layer.close(); else { this.host.remove(); this.#teardown(); }
  }
  #teardown() {
    this.isOpen = false;
    this.ticket = null;
    clearTimeout(this.timer);
    this.#release();
    this.off.forEach((f) => f());
    this.off = [];
    this.body.replaceChildren();
    this.layer = this.host = null;
    if (!this.fixedSource) this.fw.session.setContext(this.previousContext === "review" ? "other" : this.previousContext);
    this.onClose?.();
  }
}
