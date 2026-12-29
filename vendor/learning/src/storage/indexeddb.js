const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export class IndexedDBStorage {
  kind = "indexedDB";
  persistent = true;
  constructor(name, schema, { openTimeoutMs = 4000, onClosed, version = 1 } = {}) {
    this.name = name;
    this.version = version;
    this.schema = schema;
    this.openTimeoutMs = openTimeoutMs;
    this.onClosed = onClosed;
    this.db = null;
  }

  async open() {
    if (this.db) return this;
    const idb = globalThis.indexedDB;
    if (!idb) throw new Error("IndexedDB is not available.");
    this.db = await new Promise((ok, no) => {
      let done = false;
      // Some private modes never answer an open request, so do not wait forever.
      const timer = setTimeout(() => { done = true; no(new Error("Opening IndexedDB timed out.")); }, this.openTimeoutMs);
      const finish = (fn, v) => { if (!done) { done = true; clearTimeout(timer); fn(v); } };
      const r = idb.open(this.name, this.version);
      // The upgrade is one transaction: if anything fails or the page closes, the old version stays.
      r.onupgradeneeded = (ev) => {
        this.upgradedFrom = ev.oldVersion;
        const db = r.result;
        for (const [store, def] of Object.entries(this.schema)) {
          const s = db.objectStoreNames.contains(store) ? r.transaction.objectStore(store) : db.createObjectStore(store, { keyPath: def.key });
          for (const [ix, path] of Object.entries(def.indexes)) if (!s.indexNames.contains(ix)) s.createIndex(ix, path);
        }
      };
      r.onsuccess = () => { if (done) r.result.close(); else finish(ok, r.result); };
      r.onerror = () => finish(no, r.error);
    });
    // Let a newer version in another tab upgrade; reopen on next use.
    this.db.onversionchange = () => { this.db?.close(); this.db = null; };
    this.db.onclose = () => { this.db = null; this.onClosed?.(); };
    return this;
  }

  /** Runs `fn` in one atomic transaction. Any throw rolls everything back. */
  async tx(stores, mode, fn) {
    if (!this.db) await this.open();
    const t = this.db.transaction(stores, mode);
    const finished = new Promise((ok, no) => {
      t.oncomplete = () => ok();
      t.onabort = () => no(t.error ?? new DOMException("Transaction aborted", "AbortError"));
    });
    finished.catch(() => {});
    let out;
    try {
      out = await fn(new IdbTx(t));
    } catch (e) {
      try { t.abort(); } catch { /* already finished */ }
      throw t.error ?? e;
    }
    await finished;
    return out;
  }

  close() { this.db?.close(); this.db = null; }
  async destroy() {
    this.close();
    await req(globalThis.indexedDB.deleteDatabase(this.name));
  }
}

class IdbTx {
  constructor(t) { this.t = t; }
  get(store, key) { return req(this.t.objectStore(store).get(key)); }
  put(store, value) { return req(this.t.objectStore(store).put(value)); }
  delete(store, key) { return req(this.t.objectStore(store).delete(key)); }
  deletePrefix(store, profileId) {
    return req(this.t.objectStore(store).delete(IDBKeyRange.bound([profileId], [profileId, []])));
  }
  count(store, opts = {}) {
    const s = this.t.objectStore(store);
    return req((opts.index ? s.index(opts.index) : s).count(this.#range(opts)));
  }
  #range({ lower, upper }) {
    if (lower !== undefined && upper !== undefined) return IDBKeyRange.bound(lower, upper);
    if (lower !== undefined) return IDBKeyRange.lowerBound(lower);
    if (upper !== undefined) return IDBKeyRange.upperBound(upper);
    return undefined;
  }
  query(store, opts = {}) {
    const s = this.t.objectStore(store);
    const src = opts.index ? s.index(opts.index) : s;
    const { reverse, limit = Infinity, offset = 0, filter } = opts;
    if (!reverse && !filter && !offset) return req(src.getAll(this.#range(opts), Number.isFinite(limit) ? limit : undefined));
    return new Promise((ok, no) => {
      const out = [];
      let skip = offset;
      const r = src.openCursor(this.#range(opts), reverse ? "prev" : "next");
      r.onerror = () => no(r.error);
      r.onsuccess = () => {
        const c = r.result;
        if (!c || out.length >= limit) return ok(out);
        if (!filter || filter(c.value)) { if (skip > 0) skip--; else out.push(c.value); }
        if (out.length >= limit) return ok(out);
        c.continue();
      };
    });
  }
}
