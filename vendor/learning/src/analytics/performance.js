import { mean, median, quantile, ratio, stdev } from "./stats.js";

export const isGraded = (a) => a.graded !== false && a.result !== "ungraded";
const unitKey = (a) => a.exerciseId ?? `stage:${a.stageId}`;

/**
 * Marks the first graded attempt at each exercise. The rollup knows the true first
 * attempt even when the list covers only part of the history.
 */
export function firstAttempts(attempts, rollup) {
  const seen = new Set();
  return attempts.filter((a) => {
    const known = rollup?.units[unitKey(a)]?.firstId;
    if (known) return known === a.id;
    if (seen.has(unitKey(a))) return false;
    seen.add(unitKey(a));
    return true;
  });
}

/** @param attempts oldest first */
export function generalPerformance(attempts, { rollup = null, abandoned = null } = {}) {
  const graded = attempts.filter(isGraded);
  const passed = graded.filter((a) => a.result === "passed");
  const first = firstAttempts(graded, rollup);
  const durations = passed.map((a) => a.durationMs).filter((x) => x > 0);
  const groups = new Map();
  for (const a of graded) (groups.get(unitKey(a)) ?? groups.set(unitKey(a), []).get(unitKey(a))).push(a);
  const untilPass = [];
  for (const list of groups.values()) { const i = list.findIndex((a) => a.result === "passed"); if (i >= 0) untilPass.push(i + 1); }
  const hinted = graded.filter((a) => a.hintsUsed > 0).length;
  return {
    totalAttempts: graded.length, successful: passed.length, unsuccessful: graded.length - passed.length, ungraded: attempts.length - graded.length,
    abandoned, exercisesTried: groups.size,
    successRate: ratio(passed.length, graded.length),
    firstAttemptRate: ratio(first.filter((a) => a.result === "passed").length, first.length), firstAttempts: first.length,
    attemptsPerSuccess: mean(untilPass),
    meanTimeMs: mean(durations), medianTimeMs: median(durations), fastestMs: durations.length ? Math.min(...durations.slice(0, 1e5)) : null,
    hintDependency: ratio(hinted, graded.length),
    retryRate: ratio(graded.length - first.length, graded.length)
  };
}

/** Groups by where each exercise sits in the current course. */
export function performanceBy(attempts, dimension, manifest, rollup) {
  const map = new Map();
  for (const a of attempts) {
    const r = manifest.resolve(a);
    const [id, label, order] =
      dimension === "level" ? [r.level?.id ?? a.levelId ?? "removed", r.level ? r.level.label : "Removed Content", r.level?.number ?? 1e6]
      : dimension === "stage" ? [r.stage?.id ?? a.stageId ?? "removed", r.stage ? `${r.stage.label} ${r.stage.name}` : "Removed Content", r.stage ? manifest.stages.indexOf(r.stage) : 1e6]
      : [r.exercise?.category ?? "Uncategorized", r.exercise?.category ?? "Uncategorized", r.exercise?.category ? manifest.categories.indexOf(r.exercise.category) : 1e6];
    if (!map.has(id)) map.set(id, { id, label, order, name: dimension === "level" ? r.level?.name : undefined, list: [] });
    map.get(id).list.push(a);
  }
  return [...map.values()].sort((a, b) => a.order - b.order).map(({ list, ...g }) => ({ ...g, ...generalPerformance(list, { rollup }) }));
}

// ---- Numerical accuracy ----
const isNumeric = (a) => Number.isFinite(a.expectedValue) && Number.isFinite(a.submittedValue);
export const measureKey = (a) => `${a.measurementType ?? "value"}|${a.unit ?? ""}`;

/** Units present in the data. Errors in different units are never averaged together. */
export function measures(attempts) {
  const m = new Map();
  for (const a of attempts) if (isNumeric(a)) {
    const k = measureKey(a);
    if (!m.has(k)) m.set(k, { key: k, type: a.measurementType ?? "value", unit: a.unit ?? "", count: 0 });
    m.get(k).count++;
  }
  return [...m.values()].sort((a, b) => b.count - a.count);
}

export function numericalPerformance(attempts, { minConsistency = 5, minPairs = 3 } = {}) {
  const list = attempts.filter(isNumeric);
  const signed = list.map((a) => a.submittedValue - a.expectedValue);
  const abs = list.map((a) => a.absoluteError ?? Math.abs(a.submittedValue - a.expectedValue));
  const pct = list.map((a) => a.percentageError).filter(Number.isFinite);
  const eps = (a) => Math.abs(a.expectedValue) * 1e-9;
  const over = list.filter((a) => a.submittedValue - a.expectedValue > eps(a)).length;
  const under = list.filter((a) => a.expectedValue - a.submittedValue > eps(a)).length;
  const signedPct = list.filter((a) => a.expectedValue !== 0).map((a) => ((a.submittedValue - a.expectedValue) / Math.abs(a.expectedValue)) * 100);
  const iqr = signedPct.length >= minConsistency ? quantile(signedPct, 0.75) - quantile(signedPct, 0.25) : null;

  const last = new Map();
  const changes = [];
  for (const a of list) {
    if (!Number.isFinite(a.percentageError)) continue;
    const k = unitKey(a);
    if (last.has(k)) changes.push(last.get(k) - a.percentageError);
    last.set(k, a.percentageError);
  }
  const units = new Set(list.map(measureKey));
  const mixed = units.size > 1;
  return {
    count: list.length, mixedUnits: mixed, unit: mixed ? null : list[0]?.unit ?? "",
    // Absolute and signed errors only mean something within one unit.
    meanAbsoluteError: mixed ? null : mean(abs), meanSignedError: mixed ? null : mean(signed),
    medianAbsoluteError: mixed ? null : median(abs), standardDeviation: mixed ? null : stdev(signed),
    meanAbsolutePercentageError: mean(pct), percentageCount: pct.length, zeroExpected: list.filter((a) => a.expectedValue === 0).length,
    consistencySpread: iqr, consistencyLabel: iqr === null ? null : iqr <= 10 ? "High" : iqr <= 25 ? "Moderate" : "Low",
    over, under, exact: list.length - over - under,
    overRate: ratio(over, list.length), underRate: ratio(under, list.length),
    pairs: changes.length,
    meanImprovement: changes.length >= minPairs ? mean(changes) : null,
    improvedShare: changes.length >= minPairs ? changes.filter((c) => c > 0).length / changes.length : null
  };
}
