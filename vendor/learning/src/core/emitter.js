/** Minimal event bus. A throwing listener never affects the caller or other listeners. */
export class Emitter {
  #map = new Map();
  on(type, fn) {
    if (!this.#map.has(type)) this.#map.set(type, new Set());
    this.#map.get(type).add(fn);
    return () => this.off(type, fn);
  }
  off(type, fn) { this.#map.get(type)?.delete(fn); }
  emit(type, payload) {
    for (const key of [type, "*"]) {
      const set = this.#map.get(key);
      if (!set) continue;
      for (const fn of [...set]) {
        try { fn(payload, type); } catch (e) { console.error(`[LearningFramework] listener for "${type}" failed`, e); }
      }
    }
  }
  clear() { this.#map.clear(); }
}
