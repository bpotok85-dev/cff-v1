/**
 * Database upgrades. Each version adds stores or indexes; existing records are not
 * rewritten. Before the change, every record is copied to `<name>-backup-v<old>`.
 *
 * Version history
 *   1  V1.0
 *   2  V1.1: practiceAttempts, practiceSessions, recommendationStates
 */
const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const timeout = (p, ms, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what} timed out.`)), ms))]);

/** Opens a database only if it already exists. Never creates one. */
function openExisting(name) {
  return new Promise((ok, no) => {
    const r = globalThis.indexedDB.open(name);
    let fresh = false;
    r.onupgradeneeded = () => { fresh = true; r.transaction.abort(); };
    r.onsuccess = () => ok(r.result);
    r.onerror = (e) => { if (fresh) { e.preventDefault?.(); ok(null); } else no(r.error); };
  });
}
async function readAll(db) {
  const names = [...db.objectStoreNames], out = {};
  if (!names.length) return out;
  const t = db.transaction(names, "readonly");
  await Promise.all(names.map(async (n) => { out[n] = await req(t.objectStore(n).getAll()); }));
  return out;
}

/** @returns null when no upgrade is due, otherwise { from, to, backup, counts, backupError } */
export async function backupBeforeUpgrade(name, version, { openTimeoutMs = 4000 } = {}) {
  if (!globalThis.indexedDB) return null;
  const db = await timeout(openExisting(name), openTimeoutMs, "Checking the database version");
  if (!db) return null;
  try {
    if (db.version >= version) return null;
    const info = { from: db.version, to: version, backup: `${name}-backup-v${db.version}`, counts: {}, backupError: null };
    const data = await readAll(db);
    for (const [k, v] of Object.entries(data)) info.counts[k] = v.length;
    try { await writeBackup(info.backup, data, info); } catch (e) {
      // Upgrading stays safe without a copy because it is a single transaction that only adds stores.
      info.backupError = e?.message ?? String(e);
      info.backup = null;
    }
    return info;
  } finally { db.close(); }
}
async function writeBackup(name, data, info) {
  await req(globalThis.indexedDB.deleteDatabase(name));                 // A half-written copy from an interrupted try.
  const r = globalThis.indexedDB.open(name, 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("records", { autoIncrement: true }); r.result.createObjectStore("info", { keyPath: "key" }); };
  const db = await req(r);
  try {
    const t = db.transaction(["records", "info"], "readwrite"), done = new Promise((ok, no) => { t.oncomplete = ok; t.onabort = () => no(t.error ?? new Error("Backup aborted")); });
    for (const [store, list] of Object.entries(data)) for (let i = 0; i < list.length; i += 500) t.objectStore("records").put({ store, list: list.slice(i, i + 500) });
    t.objectStore("info").put({ key: "backup", from: info.from, at: Date.now(), counts: info.counts });
    await done;
  } finally { db.close(); }
}

/** Confirms that no store lost records, and notes the upgrade in the database. */
export async function verifyUpgrade(storage, info) {
  const stores = Object.keys(info.counts);
  info.verified = await storage.tx(stores, "readonly", async (t) => { for (const s of stores) if ((await t.count(s)) < info.counts[s]) return false; return true; });
  await storage.tx(["meta"], "readwrite", (t) => t.put("meta", { key: `migration:${info.to}`, value: { ...info, at: Date.now() } }));
}

/** Reads a backup. Returns { from, at, counts, data } or null. */
export async function readBackup(name) {
  const db = await openExisting(name);
  if (!db) return null;
  try {
    const t = db.transaction(["records", "info"], "readonly"), info = await req(t.objectStore("info").get("backup"));
    if (!info) return null;
    const data = {};
    for (const { store, list } of await req(t.objectStore("records").getAll())) (data[store] ??= []).push(...list);
    return { ...info, data };
  } finally { db.close(); }
}
export const deleteBackup = (name) => req(globalThis.indexedDB.deleteDatabase(name));
