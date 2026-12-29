/**
 * Active-time clock. It has no timer: time is settled when something happens
 * (input, visibility change, context change, save). Time stops counting
 * `inactivityMs` after the last input, while the tab is hidden, or while another
 * tab of the same application is the one being used.
 */
export class ActiveClock {
  constructor({ now = Date.now, inactivityMs = 120000, onClaim, onActivity, isVisible = () => true } = {}) {
    Object.assign(this, { now, inactivityMs, onClaim, onActivity, isVisible });
    this.context = "other";
    this.running = false;
    this.owner = false;
    this.mark = null;
    this.lastInput = 0;
    this.parts = { a: 0, e: 0, r: 0 };
  }
  start() {
    this.running = true;
    this.parts = { a: 0, e: 0, r: 0 };
    if (this.isVisible()) { this.lastInput = this.mark = this.now(); this.#claim(); }
  }
  stop() { this.settle(); this.running = false; this.mark = null; }

  settle(t = this.now()) {
    if (this.mark === null) return;
    const end = Math.min(t, this.lastInput + this.inactivityMs);
    const d = end - this.mark;
    if (d > 0) {
      this.parts.a += d;
      if (this.context === "exercise") this.parts.e += d;
      else if (this.context === "review") this.parts.r += d;
    }
    this.mark = t;
  }
  /** Call on any user input. Cheap enough for pointer events. */
  activity() {
    if (!this.running) return;
    const t = this.now();
    if (this.mark !== null && this.owner && t - this.lastInput < 1000 && t >= this.lastInput) return;
    if (this.owner) this.settle(t);
    this.lastInput = t;
    this.mark = t;
    if (!this.owner) this.#claim();
    this.onActivity?.(t);
  }
  setContext(c) { if (c !== this.context) { this.settle(); this.context = c; } }
  hidden() { this.settle(); this.mark = null; }
  visible() { if (this.running) { this.lastInput = this.mark = this.now(); this.#claim(); } }
  /** Another tab became active at time t. */
  yieldTo(t) { this.settle(Math.min(t, this.now())); this.mark = null; this.owner = false; }
  #claim() { this.owner = true; this.onClaim?.(this.now()); }
}
