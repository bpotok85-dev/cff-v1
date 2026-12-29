import { clone, deepFreeze, isObj } from "./util.js";

/**
 * Course manifest: wraps the host application's course description.
 * Every item carries a permanent `id`. Display numbers derive from order (or an
 * explicit `label`), so inserting a level never touches stored history.
 */
export class ManifestError extends Error {
  constructor(problems) {
    super(`Invalid course manifest:\n- ${problems.join("\n- ")}`);
    this.name = "ManifestError";
    this.problems = problems;
  }
}

const title = (id) => String(id).replace(/^(sk|skill)[-_]/i, "").replace(/[-_]+/g, " ").replace(/\b\w/g, (x) => x.toUpperCase());
const RULES = ["all-required", "any", "external"];

export function validateManifest(m) {
  const p = [];
  if (!isObj(m)) return ["Manifest must be an object."];
  if (!m.courseId || typeof m.courseId !== "string") p.push("courseId is required.");
  if (m.version === undefined || m.version === "") p.push("version is required.");
  if (!Array.isArray(m.levels)) return [...p, "levels must be an array."];
  const seen = new Map();
  const claim = (kind, item, where) => {
    if (!isObj(item)) { p.push(`${where} is not an object.`); return false; }
    if (typeof item.id !== "string" || !item.id) { p.push(`${where} is missing an id.`); return false; }
    for (const id of [item.id, ...(item.previousIds ?? [])]) {
      const key = `${kind}:${id}`;
      if (seen.has(key)) p.push(`Duplicate ${kind} id "${id}" (${where} and ${seen.get(key)}).`);
      seen.set(key, where);
    }
    const mode = item.completion?.mode;
    if (mode && !RULES.includes(mode)) p.push(`${where} has unknown completion mode "${mode}".`);
    return true;
  };
  m.levels.forEach((l, i) => {
    if (!claim("level", l, `levels[${i}]`)) return;
    if (!Array.isArray(l.stages)) { p.push(`Level "${l.id}" needs a stages array.`); return; }
    l.stages.forEach((s, j) => {
      if (!claim("stage", s, `${l.id}.stages[${j}]`)) return;
      (s.exercises ?? []).forEach((e, k) => claim("exercise", e, `${s.id}.exercises[${k}]`));
      (s.tutorials ?? []).forEach((t, k) => claim("tutorial", t, `${s.id}.tutorials[${k}]`));
    });
    (l.tutorials ?? []).forEach((t, k) => claim("tutorial", t, `${l.id}.tutorials[${k}]`));
  });
  for (const [kind, list] of [["skill", m.skills], ["activity", m.practiceActivities]]) {
    if (list !== undefined && !Array.isArray(list)) { p.push(`${kind === "skill" ? "skills" : "practiceActivities"} must be an array.`); continue; }
    (list ?? []).forEach((x, i) => claim(kind, x, `${kind}[${i}]`));
  }
  return p;
}

export class CourseManifest {
  constructor(raw) {
    const problems = validateManifest(raw);
    if (problems.length) throw new ManifestError(problems);
    const data = clone(raw);
    this.courseId = data.courseId;
    this.version = String(data.version);
    this.title = data.title ?? data.courseId;
    this.errorCategories = data.errorCategories ?? [];
    this.categories = data.categories ?? [];
    this.skills = [];
    this.activities = [];
    this.levels = [];
    this.stages = [];
    this.exercises = [];
    this.tutorials = [];
    this._idx = { level: new Map(), stage: new Map(), exercise: new Map(), tutorial: new Map(), skill: new Map(), activity: new Map() };
    const add = (kind, item) => {
      this._idx[kind].set(item.id, item);
      (item.previousIds ?? []).forEach((id) => this._idx[kind].set(id, item));
    };
    data.levels.forEach((l, i) => {
      l.number = i + 1;
      l.label = l.label ?? `Level ${i + 1}`;
      l.name = l.name ?? l.label;
      add("level", l);
      this.levels.push(l);
      const tut = (t, stageId) => {
        Object.assign(t, { levelId: l.id, stageId, required: t.required === true, name: t.name ?? t.id });
        add("tutorial", t);
        this.tutorials.push(t);
      };
      l.tutorials = l.tutorials ?? [];
      l.tutorials.forEach((t) => tut(t, null));
      l.stages.forEach((s, j) => {
        Object.assign(s, {
          number: j + 1, levelId: l.id, name: s.name ?? s.id, optional: s.optional === true,
          exercises: s.exercises ?? [], tutorials: s.tutorials ?? [],
          completion: s.completion ?? { mode: "all-required" }
        });
        s.label = s.label ?? `${i + 1}.${j + 1}`;
        add("stage", s);
        this.stages.push(s);
        s.tutorials.forEach((t) => tut(t, s.id));
        s.exercises.forEach((e) => {
          Object.assign(e, {
            levelId: l.id, stageId: s.id, name: e.name ?? e.id,
            required: e.required !== false, graded: e.graded !== false,
            practice: e.practice ?? null, category: e.category ?? null
          });
          add("exercise", e);
          this.exercises.push(e);
        });
      });
    });
    deepFreeze(this.levels);
    this.defineSkills(data.skills ?? []);
    this.defineActivities(data.practiceActivities ?? []);
  }
  /** Adds or updates skills. { id, name, fundamental, levelId, previousIds, thresholds, maxError, inactiveDays } */
  defineSkills(list) { this.#define("skill", this.skills, list); }
  /** Adds or updates practice activities. { id, name, skills: [skillId], minutesPerExercise, estimatedMinutes, exercises } */
  defineActivities(list) { this.#define("activity", this.activities, list); }
  #define(kind, all, list) {
    for (const raw of list) {
      if (typeof raw?.id !== "string" || !raw.id) throw new ManifestError([`Each ${kind} needs an id.`]);
      const old = this._idx[kind].get(raw.id), item = Object.freeze({ ...(old ?? {}), ...clone(raw), name: raw.name ?? old?.name ?? title(raw.id) });
      if (old) all.splice(all.indexOf(old), 1, item); else all.push(item);
      for (const id of [item.id, ...(item.previousIds ?? [])]) this._idx[kind].set(id, item);
    }
  }
  skill(id) { return this._idx.skill.get(id) ?? null; }
  activity(id) { return this._idx.activity.get(id) ?? null; }
  /** Skills the host never defined still work; their name comes from the id. */
  skillName(id) { return this.skill(id)?.name ?? title(id); }
  activitiesFor(skillId) { const id = this.skill(skillId)?.id ?? skillId; return this.activities.filter((a) => (a.skills ?? []).some((s) => (this.skill(s)?.id ?? s) === id)); }
  level(id) { return this._idx.level.get(id) ?? null; }
  stage(id) { return this._idx.stage.get(id) ?? null; }
  exercise(id) { return this._idx.exercise.get(id) ?? null; }
  tutorial(id) { return this._idx.tutorial.get(id) ?? null; }

  /**
   * Maps recorded ids to the current course. Exercise wins over stage, stage over
   * level, so a stage that moved to another level is reported where it lives now.
   */
  resolve({ levelId, stageId, exerciseId } = {}) {
    const exercise = exerciseId ? this.exercise(exerciseId) : null;
    const stage = exercise ? this.stage(exercise.stageId) : stageId ? this.stage(stageId) : null;
    const level = stage ? this.level(stage.levelId) : levelId ? this.level(levelId) : null;
    return { level, stage, exercise, known: !!(level || stage || exercise) };
  }
  names(rec) {
    const r = this.resolve(rec);
    return {
      level: r.level ? `${r.level.label} — ${r.level.name}` : rec.levelId ? `${rec.levelId} (Removed)` : "—",
      levelShort: r.level?.label ?? rec.levelId ?? "—",
      stage: r.stage ? `${r.stage.label} ${r.stage.name}` : rec.stageId ? `${rec.stageId} (Removed)` : "—",
      exercise: r.exercise ? r.exercise.name : rec.exerciseId ? `${rec.exerciseId} (Removed)` : "—"
    };
  }
  errorCategoryLabel(id) {
    if (!id) return "Unclassified";
    const c = this.errorCategories.find((x) => x.id === id);
    return c ? c.label : String(id).replace(/[-_]+/g, " ").replace(/\b\w/g, (x) => x.toUpperCase());
  }
}
