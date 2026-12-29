/** Groups unsuccessful attempts that look like the same mistake. */

const norm = (v) => String(typeof v === "object" ? JSON.stringify(v) : v).toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function similarity(a, b) {
  if (a === b) return 1;
  const grams = (s) => { const g = new Map(); const t = s.length < 2 ? ` ${s} ` : s; for (let i = 0; i < t.length - 1; i++) { const k = t.slice(i, i + 2); g.set(k, (g.get(k) ?? 0) + 1); } return g; };
  const x = grams(a), y = grams(b);
  let hit = 0, n = 0;
  for (const [k, c] of x) { hit += Math.min(c, y.get(k) ?? 0); n += c; }
  for (const c of y.values()) n += c;
  return n ? (2 * hit) / n : 0;
}

/** Names the pattern in one wrong answer. Numeric patterns apply across exercises. */
export function errorPattern(a) {
  const e = a.expectedValue, s = a.submittedValue;
  if (s === undefined || s === null || s === "") return { key: "blank", label: "No Answer Given" };
  if (Number.isFinite(e) && Number.isFinite(s)) {
    if (e !== 0 && s !== 0) {
      if (Math.abs(s + e) <= Math.abs(e) * 1e-6) return { key: "sign", label: "Sign Reversed" };
      const p = Math.log10(Math.abs(s / e));
      if (Math.abs(p) >= 0.99 && Math.abs(p - Math.round(p)) < 0.005) return { key: "scale", label: "Off By A Factor Of Ten Or More" };
    }
    return s > e ? { key: "over", label: "Answer Too High" } : { key: "under", label: "Answer Too Low" };
  }
  if (e !== undefined && norm(e).replace(/ /g, "") === norm(s).replace(/ /g, "")) return { key: "format", label: "Right Content, Wrong Format" };
  return { key: "text", label: null, text: norm(s) };
}

/**
 * @returns groups, most frequent first. Two failures share a group when category
 * and stage match and the answers show the same numeric pattern or similar text.
 */
export function groupErrors(failed, manifest, { minRecurring = 2, similar = 0.6 } = {}) {
  const buckets = new Map();
  for (const a of failed) {
    const cat = a.errorCategories?.[0] ?? null;
    const stage = manifest.resolve(a).stage?.id ?? a.stageId ?? "";
    const pat = errorPattern(a);
    const base = `${cat}|${stage}|${pat.key}`;
    if (!buckets.has(base)) buckets.set(base, []);
    const groups = buckets.get(base);
    let g = pat.key === "text" ? groups.find((x) => x.exerciseId === (a.exerciseId ?? null) && similarity(x.text, pat.text) >= similar) : groups[0];
    if (!g) {
      g = { key: `${base}|${groups.length}`, category: cat, stageId: stage, exerciseId: a.exerciseId ?? null, pattern: pat.key, patternLabel: pat.label, text: pat.text, attempts: [], count: 0, lastTs: 0 };
      groups.push(g);
    }
    g.attempts.push(a);
    g.count++;
    g.lastTs = Math.max(g.lastTs, a.ts);
  }
  return [...buckets.values()].flat().map((g) => ({
    ...g, recurring: g.count >= minRecurring,
    exerciseIds: [...new Set(g.attempts.map((a) => a.exerciseId).filter(Boolean))],
    patternLabel: g.patternLabel ?? `Answered “${String(typeof g.attempts.at(-1).submittedValue === "object" ? JSON.stringify(g.attempts.at(-1).submittedValue) : g.attempts.at(-1).submittedValue).slice(0, 60)}”`
  })).sort((a, b) => b.count - a.count || b.lastTs - a.lastTs);
}

export function categoryBreakdown(failed, manifest) {
  const m = new Map();
  for (const a of failed) for (const c of a.errorCategories ?? [null]) {
    const x = m.get(c) ?? { id: c, label: manifest.errorCategoryLabel(c), count: 0, lastTs: 0 };
    x.count++; x.lastTs = Math.max(x.lastTs, a.ts);
    m.set(c, x);
  }
  return [...m.values()].sort((a, b) => b.count - a.count);
}
