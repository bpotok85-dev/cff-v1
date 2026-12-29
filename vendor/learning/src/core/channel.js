/** Same-origin messages between tabs. Uses localStorage events if BroadcastChannel is missing. */
export class TabChannel {
  constructor(name, prefs, onMessage) {
    this.key = `${prefs.prefix}msg`;
    this.prefs = prefs;
    if (typeof BroadcastChannel === "function") {
      this.bc = new BroadcastChannel(name);
      this.bc.onmessage = (e) => onMessage(e.data);
      this.bc.unref?.();
    } else if (prefs.available && globalThis.addEventListener) {
      this.listener = (e) => { if (e.key === this.key && e.newValue) { try { onMessage(JSON.parse(e.newValue)); } catch { /* ignore */ } } };
      globalThis.addEventListener("storage", this.listener);
    }
  }
  send(msg) {
    if (this.bc) { try { this.bc.postMessage(msg); } catch { /* closed */ } }
    else if (this.listener) this.prefs.set("msg", { ...msg, n: Math.random() });
  }
  close() { this.bc?.close(); if (this.listener) globalThis.removeEventListener("storage", this.listener); }
}
