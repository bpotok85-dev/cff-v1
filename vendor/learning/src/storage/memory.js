/** In-memory backend with the same transactional interface as IndexedDB. */
const rank = (v) => (typeof v === "number" ? 0 : typeof v === "string" ? 1 : 2);
export function compareKeys(a, b) {
  const ra = rank(a), rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (ra < 2) return a < b ? -1 : a > b ? 1 : 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const c = compareKeys(a[i], b[i]);
    if (c) return c;
  }
  return a.length - b.length;
}
const pick = (v, path) => (Array.isArray(path) ? path.map((k) => v[k]) : v[path]);
const hash = (k) => (Array.isArray(k) ? k.join("\u0000") : String(k));

export class MemoryStorage {
  kind = "memory";
  persistent = false;
  #lock = Promise.resolve();
  constructor(schema) {
    this.schema = schema;
    this.data = Object.fromEntries(Object.keys(schema).map((s) => [s, new Map()]));
  }
  async open() { return this; }
  close() {}
  async destroy() { Object.values(this.data).forEach((m) => m.clear()); }

  /** Transactions are serialized; a throw restores every changed record. */
  tx(stores, mode, fn) {
    const run = async () => {
      const undo = [];
      try {
        return await fn(new MemTx(this, undo));
      } catch (e) {
        for (const [store, h, old] of undo.reverse()) old === undefined ? this.data[store].delete(h) : this.data[store].set(h, old);
        throw e;
      }
    };
    if (mode === "readonly") return this.#lock.then(run);
    const p = this.#lock.then(run);
    this.#lock = p.catch(() => {});
    return p;
  }
}

class MemTx {
  constructor(s, undo) { this.s = s; this.undo = undo; }
  async get(store, key) { return structuredClone(this.s.data[store].get(hash(key))); }
  async put(store, value) {
    const h = hash(pick(value, this.s.schema[store].key));
    const m = this.s.data[store];
    this.undo.push([store, h, m.get(h)]);
    m.set(h, structuredClone(value));
  }
  async delete(store, key) {
    const h = hash(key), m = this.s.data[store];
    if (m.has(h)) { this.undo.push([store, h, m.get(h)]); m.delete(h); }
  }
  async deletePrefix(store, profileId) {
    const m = this.s.data[store];
    for (const [h, v] of [...m]) if (v.profileId === profileId) { this.undo.push([store, h, v]); m.delete(h); }
  }
  async count(store, opts = {}) {
    if (opts.lower === undefined && opts.upper === undefined && !opts.index) return this.s.data[store].size;
    return (await this.query(store, opts)).length;
  }
  async query(store, { index, lower, upper, reverse, limit = Infinity, offset = 0, filter } = {}) {
    const def = this.s.schema[store];
    const path = index ? def.indexes[index] : def.key;
    let rows = [];
    for (const v of this.s.data[store].values()) {
      const k = pick(v, path);
      if (Array.isArray(k) && k.includes(undefined)) continue;   // Matches IndexedDB: not indexed.
      if (lower !== undefined && compareKeys(k, lower) < 0) continue;
      if (upper !== undefined && compareKeys(k, upper) > 0) continue;
      rows.push([k, v]);
    }
    rows.sort((a, b) => compareKeys(a[0], b[0]));
    if (reverse) rows.reverse();
    rows = rows.map((r) => r[1]);
    if (filter) rows = rows.filter(filter);
    return structuredClone(rows.slice(offset, offset + limit));
  }
}
