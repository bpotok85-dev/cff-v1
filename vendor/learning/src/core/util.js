/** Shared helpers. No DOM access, safe in Node and workers. */

export const DAY_MS = 86400000;

export function uuid() {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();           // Secure contexts only.
  const b = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.random() * 256;
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
export const finite = (v) => typeof v === "number" && Number.isFinite(v);
export const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** Accepts epoch ms, ISO string or Date. Returns epoch ms, or `fallback`. */
export function toMs(v, fallback = null) {
  if (finite(v)) return Math.abs(v) <= 8.64e15 ? v : fallback;
  if (v instanceof Date) return Number.isNaN(+v) ? fallback : +v;
  if (typeof v === "string" && v) {
    const n = Date.parse(v);
    return Number.isNaN(n) ? fallback : n;
  }
  return fallback;
}

/** Local calendar day, YYYY-MM-DD. Uses calendar parts so it is DST-safe. */
export function dayKey(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function startOfDay(ms, offsetDays = 0) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offsetDays).getTime();
}

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Copies plain data only: drops functions, prototypes, unsafe keys and
 * non-finite numbers, and caps depth, breadth and string length.
 */
export function plainData(v, { depth = 5, maxKeys = 200, maxString = 5000 } = {}) {
  if (v === null || typeof v === "boolean") return v;
  if (typeof v === "string") return v.length > maxString ? v.slice(0, maxString) : v;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (v instanceof Date) return Number.isNaN(+v) ? null : v.toISOString();
  if (typeof v !== "object" || depth <= 0) return undefined;
  const next = { depth: depth - 1, maxKeys, maxString };
  if (Array.isArray(v)) {
    return v.slice(0, maxKeys).map((x) => plainData(x, next)).filter((x) => x !== undefined);
  }
  const out = {};
  for (const k of Object.keys(v).slice(0, maxKeys)) {
    if (UNSAFE_KEYS.has(k)) continue;
    const c = plainData(v[k], next);
    if (c !== undefined) out[k] = c;
  }
  return out;
}

export const str = (v, max = 200) =>
  v === null || v === undefined ? "" : String(v).slice(0, max);

/** JSON with sorted keys so equal data always serializes identically. */
export function canonicalJSON(v) {
  if (Array.isArray(v)) return `[${v.map((x) => canonicalJSON(x === undefined ? null : x)).join(",")}]`;
  if (isObj(v)) {
    return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJSON(v[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/** Lets the browser paint between chunks of heavy work. */
export const yieldToMain = () =>
  globalThis.scheduler?.yield ? globalThis.scheduler.yield() : new Promise((r) => setTimeout(r, 0));

export function deepFreeze(o) {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    Object.values(o).forEach(deepFreeze);
  }
  return o;
}
