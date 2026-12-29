/**
 * Derives display progress from a rollup and the current manifest. Read-only:
 * nothing here unlocks content, changes a grade, or writes a record.
 */
export const STATUS = Object.freeze({
  LOCKED: "Locked", AVAILABLE: "Available", IN_PROGRESS: "In Progress", COMPLETE: "Complete", PRACTICE: "Practice Recommended"
});
const rate = (a, b) => (b > 0 ? a / b : null);
const live = (list) => list.filter((x) => !x.retired);

function earliest(map, item, field) {
  let v = null;
  for (const id of [item.id, ...(item.previousIds ?? [])]) {
    const t = map[id]?.[field];
    if (t && (v === null || t < v)) v = t;
  }
  return v;
}
const blank = () => ({ attempts: 0, passed: 0, failed: 0, tried: 0, firstPassed: 0, timeMs: 0, lastTs: null, hinted: 0, abandoned: 0 });
function addUnit(s, u) {
  s.attempts += u.n; s.passed += u.p; s.failed += u.f; s.timeMs += u.ms; s.hinted += u.hinted; s.abandoned += u.ab;
  if (u.firstResult) { s.tried++; if (u.firstResult === "passed") s.firstPassed++; }
  if (u.lastTs && u.lastTs > (s.lastTs ?? 0)) s.lastTs = u.lastTs;
}
const finish = (s) => Object.assign(s, { successRate: rate(s.passed, s.passed + s.failed), firstRate: rate(s.firstPassed, s.tried) });

export function computeProgress(manifest, rollup, { getAccess, getPosition, getHostProgress, hostOwned = false, practice = new Set() } = {}) {
  // The host may state completion directly. In analytics-only mode that, and recorded
  // completion events, are the only sources: rules in the manifest are ignored.
  const host = getHostProgress?.() ?? {}, hostStages = new Set(host.completedStages ?? []), hostLevels = new Set(host.completedLevels ?? []);
  const stated = (set, item) => [item.id, ...(item.previousIds ?? [])].some((id) => set.has(id));
  const byStage = new Map(), byExercise = new Map(), byLevel = new Map(), orphans = [];
  const push = (m, k, v) => (m.get(k) ?? m.set(k, []).get(k)).push(v);
  for (const u of Object.values(rollup.units)) {
    const r = manifest.resolve(u);
    if (r.exercise) push(byExercise, r.exercise.id, u);
    if (r.stage) push(byStage, r.stage.id, u);
    else if (r.level) push(byLevel, r.level.id, u);
    else orphans.push(u);
  }
  const tutorialDone = (t) => earliest(rollup.tutorials, t, "completedAt") !== null;
  const doneIds = new Set();
  let reqTotal = 0, reqDone = 0, exDone = 0, exTotal = 0, stagesDone = 0, stagesTotal = 0, levelsDone = 0;
  const access = (item, kind) => {
    const host = getAccess?.(kind === "stage" ? { levelId: item.levelId, stageId: item.id } : { levelId: item.id });
    if (host === "locked" || host === false) return false;
    if (host === "available" || host === true) return true;
    if (hostOwned) return true;
    return (item.requires ?? []).every((id) => doneIds.has(id));
  };

  const levels = live(manifest.levels).map((level) => {
    const agg = blank();
    const levelOpen = access(level, "level");
    const stages = live(level.stages).map((stage) => {
      const units = byStage.get(stage.id) ?? [];
      const s = blank();
      units.forEach((u) => { addUnit(s, u); addUnit(agg, u); });
      const exercises = live(stage.exercises).map((ex) => {
        const e = blank();
        let passedAt = null, completedAt = null, untilPass = null;
        for (const u of byExercise.get(ex.id) ?? []) {
          addUnit(e, u);
          if (u.passedAt && (!passedAt || u.passedAt < passedAt)) { passedAt = u.passedAt; untilPass = u.untilPass; }
          completedAt ??= u.completedAt;
        }
        const done = !!(passedAt || (!ex.graded && completedAt));
        exTotal++; if (done) exDone++;
        return { exercise: ex, id: ex.id, name: ex.name, done, passedAt, untilPass, ...finish(e) };
      });
      const explicit = earliest(rollup.stages, stage, "completedAt");
      const reqEx = exercises.filter((e) => e.exercise.required);
      const reqTut = live(stage.tutorials).filter((t) => t.required);
      const rule = hostOwned ? { mode: "external" } : stage.completion, told = stated(hostStages, stage);
      let total = reqEx.length + reqTut.length, have = reqEx.filter((e) => e.done).length + reqTut.filter(tutorialDone).length;
      if (rule.mode === "any") {
        const need = Math.min(rule.count ?? 1, exercises.length || 1);
        total = need + reqTut.length;
        have = Math.min(need, exercises.filter((e) => e.done).length) + reqTut.filter(tutorialDone).length;
      }
      let done = explicit !== null || told || (rule.mode !== "external" && total > 0 && have >= total);
      if (total === 0) total = 1;
      if (done) have = total;
      else if (rule.mode === "external") have = Math.min(have, total - (have >= total ? 1 : 0));
      if (!stage.optional) { reqTotal += total; reqDone += have; stagesTotal++; if (done) stagesDone++; }
      if (done) doneIds.add(stage.id);
      const started = s.attempts > 0 || s.abandoned > 0 || have > 0 || units.length > 0 || earliest(rollup.stages, stage, "startedAt") !== null;
      const status = practice.has(stage.id) && started ? STATUS.PRACTICE : done ? STATUS.COMPLETE : !(levelOpen && access(stage, "stage")) ? STATUS.LOCKED : started ? STATUS.IN_PROGRESS : STATUS.AVAILABLE;
      return { stage, id: stage.id, label: stage.label, name: stage.name, done, started, completedAt: explicit, status, itemsDone: have, itemsTotal: total, exercises, ...finish(s) };
    });
    (byLevel.get(level.id) ?? []).forEach((u) => addUnit(agg, u));
    const req = stages.filter((s) => !s.stage.optional);
    const levelTut = live(level.tutorials).filter((t) => t.required);
    levelTut.forEach((t) => { reqTotal++; if (tutorialDone(t)) reqDone++; });
    const explicit = earliest(rollup.levels, level, "completedAt");
    const done = explicit !== null || stated(hostLevels, level) || (!hostOwned && level.completion?.mode !== "external" && req.length > 0 && req.every((s) => s.done) && levelTut.every(tutorialDone));
    if (done) { levelsDone++; doneIds.add(level.id); }
    const started = stages.some((s) => s.started) || earliest(rollup.levels, level, "startedAt") !== null;
    const status = practice.has(level.id) && started ? STATUS.PRACTICE : done ? STATUS.COMPLETE : !levelOpen ? STATUS.LOCKED : started ? STATUS.IN_PROGRESS : STATUS.AVAILABLE;
    return { level, id: level.id, number: level.number, label: level.label, name: level.name, done, started, status, stagesDone: req.filter((s) => s.done).length, stagesTotal: req.length, stages, ...finish(agg) };
  });

  const units = Object.values(rollup.units);
  const tried = units.filter((u) => u.firstResult);
  const flat = levels.flatMap((l) => l.stages);
  return {
    percent: Number.isFinite(host.percent) ? Math.max(0, Math.min(1, host.percent)) : hostOwned ? rate(stagesDone, stagesTotal) ?? 0 : reqTotal ? reqDone / reqTotal : 0,
    reqDone: hostOwned ? stagesDone : reqDone, reqTotal: hostOwned ? stagesTotal : reqTotal, hostOwned,
    levels, levelsDone, levelsTotal: levels.length, stagesDone, stagesTotal, exercisesDone: exDone, exercisesTotal: exTotal,
    completed: hostOwned ? stagesTotal > 0 && stagesDone >= stagesTotal : reqTotal > 0 && reqDone >= reqTotal,
    successRate: rate(rollup.totals.passed, rollup.totals.attempts),
    firstRate: rate(tried.filter((u) => u.firstResult === "passed").length, tried.length), firstCount: tried.length,
    totals: rollup.totals, time: rollup.time, sessions: rollup.sessions, lastTs: rollup.lastTs,
    current: position(manifest, rollup, flat, getPosition ?? (host.currentStageId ? () => ({ stageId: host.currentStageId }) : null)), orphans
  };
}

function position(manifest, rollup, stages, getPosition) {
  const host = getPosition?.();
  const pack = (s) => (s ? { levelId: s.stage.levelId, stageId: s.id, level: manifest.level(s.stage.levelId), stage: s.stage } : null);
  if (host?.stageId) return pack(stages.find((s) => s.id === manifest.stage(host.stageId)?.id));
  const last = rollup.last ? manifest.resolve(rollup.last).stage : null;
  const i = last ? stages.findIndex((s) => s.id === last.id) : -1;
  if (i >= 0 && !stages[i].done) return pack(stages[i]);
  const open = (s) => !s.done && s.status !== STATUS.LOCKED;
  return pack(stages.slice(i + 1).find(open) ?? stages.find(open) ?? null);
}
