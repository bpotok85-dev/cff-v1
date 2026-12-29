/**
 * Database schema shared by the IndexedDB and memory backends.
 * Record keys are [profileId, id], so two profiles may hold the same event
 * (a duplicated or re-imported profile) without collisions, and merges dedupe by id.
 */
export const LEARNER_DB_VERSION = 2;      // 2: practice stores and recommendation state (V1.1)
export const INSTRUCTOR_DB_VERSION = 1;
const byTime = ["profileId", "ts"];

export const LEARNER_SCHEMA = {
  profiles: { key: "id", indexes: {} },
  attempts: {
    key: ["profileId", "id"],
    indexes: {
      byTime,
      byResult: ["profileId", "result", "ts"],
      byStage: ["profileId", "stageId", "ts"],
      byExercise: ["profileId", "exerciseId", "ts"]
    }
  },
  events: { key: ["profileId", "id"], indexes: { byTime, byType: ["profileId", "type", "ts"] } },
  sessions: { key: ["profileId", "id"], indexes: { byTime: ["profileId", "startedAt"] } },
  errorStates: { key: ["profileId", "attemptId"], indexes: {} },
  reviews: { key: ["profileId", "id"], indexes: { byTime } },
  practiceAttempts: { key: ["profileId", "id"], indexes: { byTime, bySession: ["profileId", "practiceSessionId", "ts"] } },
  practiceSessions: { key: ["profileId", "id"], indexes: { byTime: ["profileId", "createdAt"] } },
  recommendationStates: { key: ["profileId", "skillId"], indexes: {} },
  rollups: { key: "profileId", indexes: {} },
  snapshots: { key: "id", indexes: { byProfile: byTime } },
  meta: { key: "key", indexes: {} }
};

export const INSTRUCTOR_SCHEMA = {
  students: { key: "id", indexes: {} },
  studentData: { key: "id", indexes: {} },
  meta: { key: "key", indexes: {} }
};

/** Stores holding one profile's records, all keyed with profileId first. */
export const PROFILE_STORES = ["attempts", "events", "sessions", "errorStates", "reviews", "practiceAttempts", "practiceSessions", "recommendationStates"];
/** Sorts after any string or number inside a compound key. */
export const MAX_KEY = [];
