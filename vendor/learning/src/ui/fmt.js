/** Display formatting. A null value always shows as an em dash, never as zero. */
const none = "—";
export const pct = (v, d = 0) => (v === null || v === undefined ? none : `${(v * 100).toFixed(d)}%`);
export const num = (v, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? none : Number(v.toFixed(d)).toLocaleString());
export const int = (v) => (v === null || v === undefined ? none : Math.round(v).toLocaleString());
export function dur(ms) {
  if (ms === null || ms === undefined) return none;
  const s = Math.round(ms / 1000);
  if (s < 60) return ms > 0 && ms < 10000 ? `${(ms / 1000).toFixed(1)}s` : `${s}s`;
  const m = Math.floor(s / 60), h = Math.floor(m / 60);
  return h ? `${h}h ${String(m % 60).padStart(2, "0")}m` : `${m}m ${String(s % 60).padStart(2, "0")}s`;
}
const D = new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" });
const DS = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const DT = new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const ok = (t) => t !== null && t !== undefined && Number.isFinite(+t);
export const date = (t) => (ok(t) ? D.format(t) : none);
export const dateShort = (t) => (ok(t) ? DS.format(t) : none);
export const dateTime = (t) => (ok(t) ? DT.format(t) : none);
export function bytes(n) {
  if (!Number.isFinite(n)) return none;
  return n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1073741824).toFixed(1)} GB`;
}
export const answer = (v) => (v === undefined || v === null || v === "" ? none : typeof v === "object" ? JSON.stringify(v) : String(v));
export const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
