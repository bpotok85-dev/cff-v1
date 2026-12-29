/** Lightweight preferences in localStorage, with an in-memory fallback. */
export class Preferences {
  #mem = new Map();
  constructor(prefix, store) {
    this.prefix = prefix;
    this.available = false;
    try {
      this.store = store === undefined ? globalThis.localStorage : store;
      const k = `${prefix}__probe`;
      this.store.setItem(k, "1");
      this.store.removeItem(k);
      this.available = true;
    } catch { this.store = null; }
  }
  get(key, fallback = null) {
    if (this.#mem.has(key)) return this.#mem.get(key);
    if (!this.available) return fallback;
    try {
      const raw = this.store.getItem(this.prefix + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch { return fallback; }
  }
  /** Returns false when the value could only be kept in memory. */
  set(key, value) {
    if (this.available) {
      try {
        this.store.setItem(this.prefix + key, JSON.stringify(value));
        this.#mem.delete(key);
        return true;
      } catch { /* Quota or access lost: keep it in memory instead. */ }
    }
    this.#mem.set(key, value);
    return false;
  }
  remove(key) {
    this.#mem.delete(key);
    try { this.store?.removeItem(this.prefix + key); } catch { /* ignore */ }
  }
  keys() {
    const out = new Set(this.#mem.keys());
    try {
      for (let i = 0; i < (this.store?.length ?? 0); i++) {
        const k = this.store.key(i);
        if (k.startsWith(this.prefix)) out.add(k.slice(this.prefix.length));
      }
    } catch { /* ignore */ }
    return [...out];
  }
}
