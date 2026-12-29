import { IndexedDBStorage } from "./indexeddb.js";
import { MemoryStorage } from "./memory.js";
import { backupBeforeUpgrade, verifyUpgrade } from "./migrations.js";

/**
 * Opens the requested backend. If IndexedDB is missing, blocked or broken the
 * framework keeps working in memory and reports the reason.
 */
export async function openStorage(kind, name, schema, opts = {}) {
  if (typeof kind === "object" && kind) return { storage: await kind.open(), error: null };
  if (kind === "memory") return { storage: new MemoryStorage(schema), error: null };
  const storage = new IndexedDBStorage(name, schema, opts);
  let migration = null;
  try {
    // An older database is copied before its structure changes.
    if (opts.version > 1) migration = await backupBeforeUpgrade(name, opts.version, opts);
    await storage.open();
    if (migration) await verifyUpgrade(storage, migration);
    // Opening can succeed where writing is refused, so prove a write works.
    await storage.tx(["meta"], "readwrite", (t) => t.put("meta", { key: "lastOpened", value: Date.now() }));
    return { storage, error: null, migration };
  } catch (error) {
    storage.close();
    return { storage: new MemoryStorage(schema), error };
  }
}
export { IndexedDBStorage, MemoryStorage };
