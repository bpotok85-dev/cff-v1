import { startOfDay } from "../core/util.js";

export const PERIODS = [
  { id: "current-session", label: "Current Session" }, { id: "previous-session", label: "Previous Session" },
  { id: "7d", label: "Last 7 Days" }, { id: "30d", label: "Last 30 Days" }, { id: "90d", label: "Last 90 Days" },
  { id: "all", label: "All Time" }, { id: "custom", label: "Custom Range" }
];

/**
 * Resolves a period to an inclusive time range, plus a session filter where the
 * period is a session. "Last 7 Days" means today and the six days before it.
 */
export function resolvePeriod(period, { now = Date.now(), sessions = [], currentSessionId = null, from, to } = {}) {
  const label = PERIODS.find((p) => p.id === period)?.label ?? "All Time";
  const days = { "7d": 7, "30d": 30, "90d": 90 }[period];
  if (days) return { period, label, from: startOfDay(now, 1 - days), to: now };
  if (period === "custom") {
    const a = from ? startOfDay(from) : -8.64e15, b = to ? startOfDay(to, 1) - 1 : now;
    return a <= b ? { period, label, from: a, to: b } : { period, label, from: a, to: b, empty: true, invalid: "The start date is after the end date." };
  }
  if (period === "current-session" || period === "previous-session") {
    const sorted = [...sessions].sort((a, b) => a.startedAt - b.startedAt);
    let i = currentSessionId ? sorted.findIndex((s) => s.id === currentSessionId) : -1;
    const s = period === "current-session" ? sorted[i] : sorted[i < 0 ? sorted.length - 1 : i - 1];
    if (!s) return { period, label, from: 0, to: 0, empty: true };
    return { period, label, from: s.startedAt, to: Math.max(s.endedAt ?? 0, s.lastSeenAt ?? 0, period === "current-session" ? now : 0) , sessionId: s.id };
  }
  return { period: "all", label: "All Time", from: -8.64e15, to: 8.64e15 };
}

/** Loads attempts for a resolved period from any learner source. */
export async function attemptsIn(source, range, extra = {}) {
  if (range.empty) return [];
  const f = range.sessionId ? (a) => a.sessionId === range.sessionId : null;
  return source.attempts({ from: range.from, to: range.to, ...extra, ...(f ? { filter: f } : {}) });
}
