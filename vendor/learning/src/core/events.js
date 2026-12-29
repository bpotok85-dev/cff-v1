import { finite, isObj, plainData, str, toMs, uuid } from "./util.js";

export const EVENT_TYPES = Object.freeze({
  SESSION_STARTED: "session.started", SESSION_ENDED: "session.ended",
  TUTORIAL_STARTED: "tutorial.started", TUTORIAL_COMPLETED: "tutorial.completed",
  LEVEL_STARTED: "level.started", LEVEL_COMPLETED: "level.completed",
  STAGE_STARTED: "stage.started", STAGE_COMPLETED: "stage.completed",
  EXERCISE_STARTED: "exercise.started", EXERCISE_COMPLETED: "exercise.completed",
  EXERCISE_ABANDONED: "exercise.abandoned",
  ATTEMPT_SUBMITTED: "attempt.submitted", ATTEMPT_PASSED: "attempt.passed", ATTEMPT_FAILED: "attempt.failed",
  HINT_REQUESTED: "hint.requested", RETRY_INITIATED: "retry.initiated", FEEDBACK_DISPLAYED: "feedback.displayed",
  REVIEW_OPENED: "review.opened", REVIEW_COMPLETED: "review.completed",
  PRACTICE_STARTED: "practice.started", PRACTICE_COMPLETED: "practice.completed"
});
const KNOWN = new Set(Object.values(EVENT_TYPES));
export const isAttempt = (e) => e.type === "attempt.passed" || e.type === "attempt.failed" || e.type === "attempt.ungraded";

export class EventError extends Error {
  constructor(msg) { super(msg); this.name = "EventError"; }
}

const ID_FIELDS = ["levelId", "stageId", "exerciseId", "tutorialId", "sessionId", "courseVersion", "attemptId", "measurementType", "unit", "mode", "lessonId", "practiceSessionId"];

/** Submitted and expected values may be numbers, text, or small structures. */
const answer = (v) => (v === undefined ? undefined : plainData(v, { depth: 3, maxKeys: 100, maxString: 2000 }));

export const MAX_SKILLS = 30;

/**
 * Cleans the skill results of one attempt. Accepts a list of { id, passed, ... } or
 * a map such as { measurement: true, formatting: { passed: false } }. A skill with no
 * pass or fail is kept as unassessed (passed: null) and never enters a percentage.
 */
export function normalizeSkills(input) {
  if (!input || typeof input !== "object") return undefined;
  const list = Array.isArray(input) ? input : Object.entries(input).map(([id, v]) => (isObj(v) ? { id, ...v } : { id, passed: v }));
  const out = new Map();
  for (const s of list.slice(0, MAX_SKILLS * 2)) {
    const id = str(s?.id ?? s?.skillId, 120);
    if (!id || out.has(id) || out.size >= MAX_SKILLS) continue;
    const verdict = s.assessed === false ? null : typeof s.passed === "boolean" ? s.passed : s.result === "passed" ? true : s.result === "failed" ? false : null;
    const r = { id, passed: verdict };
    for (const k of ["score", "maxScore"]) if (finite(s[k])) r[k] = s[k];
    const actual = s.submittedValue ?? s.actualValue;
    if (s.expectedValue !== undefined) r.expectedValue = answer(s.expectedValue);
    if (actual !== undefined) r.submittedValue = answer(actual);
    numericError(r, s);
    if (finite(s.durationMs) && s.durationMs >= 0) r.durationMs = Math.round(s.durationMs);
    if (finite(s.hintsUsed) && s.hintsUsed >= 0) r.hintsUsed = Math.floor(s.hintsUsed);
    if (s.unit) r.unit = str(s.unit, 40);
    if (s.errorCategory) r.errorCategory = str(s.errorCategory, 60);
    if (s.feedback) r.feedback = str(s.feedback, 500);
    out.set(id, r);
  }
  return out.size ? [...out.values()] : undefined;
}
/** Uses the host's error figures as given; derives them only when both values are numbers. */
function numericError(e, input) {
  const both = finite(e.expectedValue) && finite(e.submittedValue);
  if (finite(input.absoluteError)) e.absoluteError = Math.abs(input.absoluteError);
  else if (both) e.absoluteError = Math.abs(e.submittedValue - e.expectedValue);
  if (finite(input.percentageError)) e.percentageError = Math.abs(input.percentageError);
  else if (both && e.expectedValue !== 0) e.percentageError = (Math.abs(e.submittedValue - e.expectedValue) / Math.abs(e.expectedValue)) * 100;
}

/**
 * Turns host input into a compact stored record. The host's result is copied as
 * given; numeric error is derived only when the host did not supply it.
 */
export function normalizeEvent(input, ctx = {}) {
  if (!isObj(input)) throw new EventError("Event must be an object.");
  let type = input.type;
  const result = input.result ?? (input.passed === true ? "passed" : input.passed === false ? "failed" : undefined);
  if (type === undefined || type === EVENT_TYPES.ATTEMPT_SUBMITTED) {
    if (result === "passed") type = EVENT_TYPES.ATTEMPT_PASSED;
    else if (result === "failed") type = EVENT_TYPES.ATTEMPT_FAILED;
    else if (input.graded === false) type = "attempt.ungraded";
    else if (type === undefined) throw new EventError("Event needs a type, or a passed/result value for an attempt.");
  }
  type = str(type, 60);
  if (!KNOWN.has(type) && type !== "attempt.ungraded" && !type.startsWith("custom.")) {
    throw new EventError(`Unknown event type "${type}". Use EVENT_TYPES, or prefix with "custom.".`);
  }
  const attempt = isAttempt({ type });
  if (attempt && !input.exerciseId && !input.stageId) throw new EventError("An attempt needs an exerciseId or stageId.");

  const e = { id: str(input.id, 100) || uuid(), profileId: ctx.profileId ?? str(input.profileId, 100), type };
  e.ts = toMs(input.timestamp ?? input.ts, ctx.now ?? Date.now());
  for (const k of ID_FIELDS) if (input[k] !== undefined && input[k] !== null && input[k] !== "") e[k] = str(input[k], 120);
  if (!e.sessionId && ctx.sessionId) e.sessionId = ctx.sessionId;
  if (!e.courseVersion && ctx.courseVersion) e.courseVersion = ctx.courseVersion;

  if (finite(input.attemptNumber) && input.attemptNumber >= 1) e.attemptNumber = Math.floor(input.attemptNumber);
  if (finite(input.durationMs) && input.durationMs >= 0) e.durationMs = Math.round(input.durationMs);
  if (attempt) e.result = type === EVENT_TYPES.ATTEMPT_PASSED ? "passed" : type === EVENT_TYPES.ATTEMPT_FAILED ? "failed" : "ungraded";
  else if (result !== undefined) e.result = str(result, 40);
  if (input.graded === false) e.graded = false;
  if (finite(input.score)) e.score = input.score;
  if (finite(input.maxScore)) e.maxScore = input.maxScore;
  if (input.expectedValue !== undefined) e.expectedValue = answer(input.expectedValue);
  const actual = input.submittedValue ?? input.actualValue;
  if (actual !== undefined) e.submittedValue = answer(actual);
  numericError(e, input);
  const skills = normalizeSkills(input.skills);
  if (skills) e.skills = skills;
  if (finite(input.retryCount) && input.retryCount >= 0) e.retryCount = Math.floor(input.retryCount);
  if (finite(input.difficulty)) e.difficulty = input.difficulty;
  else if (input.difficulty) e.difficulty = str(input.difficulty, 40);
  // Practice results are stored apart from course attempts and never complete anything.
  if (e.practiceSessionId || input.purpose === "practice") e.purpose = "practice";
  else if (input.purpose === "assessment") e.purpose = "assessment";

  const cats = input.errorCategories ?? (input.errorCategory ? [input.errorCategory] : null);
  if (Array.isArray(cats) && cats.length) e.errorCategories = [...new Set(cats.slice(0, 10).map((c) => str(c, 60)).filter(Boolean))];
  if (input.feedback) e.feedback = str(input.feedback, 2000);
  if (finite(input.hintsUsed) && input.hintsUsed >= 0) e.hintsUsed = Math.floor(input.hintsUsed);
  if (input.assistanceLevel !== undefined && input.assistanceLevel !== null) e.assistanceLevel = str(input.assistanceLevel, 40);
  if (isObj(input.metadata)) {
    const md = plainData(input.metadata, { depth: 4, maxKeys: 50, maxString: 1000 });
    if (JSON.stringify(md).length <= 8000) e.metadata = md;
    else e.metadata = { truncated: true };
  }
  return e;
}

/** Which store an event belongs to. */
export const storeFor = (e) => (!isAttempt(e) ? "events" : e.purpose === "practice" ? "practiceAttempts" : "attempts");

/** Fingerprint used to drop accidental double submissions that carry no id. */
export const fingerprint = (e) =>
  [e.profileId, e.type, e.exerciseId, e.stageId, e.levelId, e.tutorialId, e.attemptId, JSON.stringify(e.submittedValue), e.durationMs, e.practiceSessionId, e.skills && JSON.stringify(e.skills)].join("|");
