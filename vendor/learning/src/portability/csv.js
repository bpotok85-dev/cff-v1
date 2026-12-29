/**
 * CSV per RFC 4180, with a byte-order mark so Excel reads accents correctly. Text that
 * a spreadsheet could run as a formula gets a leading apostrophe; numbers are left alone.
 */
export function csvCell(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  let s = typeof v === "object" ? JSON.stringify(v) : String(v);
  if (/^[\s]*[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}
/** columns: [[header, row => value]] */
export const toCSV = (columns, rows) =>
  `\uFEFF${[columns.map((c) => csvCell(c[0])), ...rows.map((r) => columns.map((c) => csvCell(c[1](r))))].map((l) => l.join(",")).join("\r\n")}\r\n`;

const iso = (t) => (t ? new Date(t).toISOString() : "");
export const attemptColumns = (manifest) => [
  ["Date", (a) => iso(a.ts)], ["Level", (a) => manifest.names(a).level], ["Stage", (a) => manifest.names(a).stage], ["Exercise", (a) => manifest.names(a).exercise],
  ["Attempt", (a) => a.attemptNumber], ["Result", (a) => a.result], ["Submitted", (a) => a.submittedValue], ["Expected", (a) => a.expectedValue], ["Unit", (a) => a.unit],
  ["Absolute Error", (a) => a.absoluteError], ["Percentage Error", (a) => (a.percentageError === undefined ? "" : +a.percentageError.toFixed(4))], ["Score", (a) => a.score],
  ["Duration Seconds", (a) => (a.durationMs === undefined ? "" : a.durationMs / 1000)], ["Hints", (a) => a.hintsUsed], ["Error Categories", (a) => a.errorCategories?.map((c) => manifest.errorCategoryLabel(c)).join("; ")],
  ["Feedback", (a) => a.feedback], ["Level Id", (a) => a.levelId], ["Stage Id", (a) => a.stageId], ["Exercise Id", (a) => a.exerciseId], ["Course Version", (a) => a.courseVersion], ["Attempt Id", (a) => a.id]
];
export const studentColumns = [
  ["Student", (s) => s.name], ["Student Identifier", (s) => s.studentId], ["Class", (s) => s.group], ["Course Completion", (s) => +s.percent.toFixed(4)], ["Current Level", (s) => s.currentLevel],
  ["Success Rate", (s) => (s.successRate === null ? "" : +s.successRate.toFixed(4))], ["First-Attempt Success", (s) => (s.firstRate === null ? "" : +s.firstRate.toFixed(4))],
  ["Attempts", (s) => s.attempts], ["Stages Completed", (s) => s.stagesDone], ["Learning Minutes", (s) => +(s.activeMs / 60000).toFixed(1)], ["Last Activity", (s) => iso(s.lastTs)]
];
