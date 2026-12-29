import { empty, field, h, section, select, stats } from "../dom.js";
import { activityCalendar, barList, columnChart, errorDistribution, lineChart, timeScale } from "../charts.js";
import { dateShort, dateTime, dur, int, num, pct, plural } from "../fmt.js";
import { periodFilter, trendTag } from "./shared.js";
import { attemptsIn, resolvePeriod } from "../../analytics/periods.js";
import { firstAttempts, generalPerformance, isGraded, measureKey, measures, numericalPerformance, performanceBy } from "../../analytics/performance.js";
import { bucketByTime, rateTrend, TREND_EXPLANATION, valueTrend } from "../../analytics/trends.js";
import { categoryBreakdown } from "../../analytics/errors.js";
import { rolling } from "../../analytics/stats.js";

const WEAK = 5;

export async function render(ctx) {
  const { source, dash, fw } = ctx, m = source.manifest;
  const st = (dash.perf ??= { period: "all", window: fw.config.rollingWindow ?? 10 });
  const set = (x) => { Object.assign(st, x); return dash.refresh(); };
  const [rollup, sessions] = [await source.rollup(), await source.sessions()];
  const range = resolvePeriod(st.period, { ...st, now: fw.now(), sessions, currentSessionId: source.readOnly ? null : fw.session.current?.id });
  const all = await attemptsIn(source, range);
  const graded = all.filter(isGraded);
  const abandoned = range.empty ? 0 : (await source.events({ type: "exercise.abandoned", from: range.from, to: range.to })).filter((e) => !range.sessionId || e.sessionId === range.sessionId).length;
  const g = generalPerformance(all, { rollup, abandoned });
  const filters = h("div", { class: "lf-filters" }, periodFilter(st, set),
    field("Rolling Average", select([5, 10, 20, 50].map((n) => ({ value: n, label: `${n} Attempts` })), st.window, (v) => set({ window: +v }))));
  if (!graded.length) return h("div", { class: "lf-stack" }, filters, empty(range.invalid ?? `No graded attempts in ${range.label.toLowerCase()}. Choose a longer period, or complete an exercise.`));

  const ok = graded.map((a) => (a.result === "passed" ? 1 : 0));
  const first = firstAttempts(graded, rollup), firstOk = first.map((a) => (a.result === "passed" ? 1 : 0));
  const timed = graded.filter((a) => a.result === "passed" && a.durationMs > 0);
  const cats = categoryBreakdown(graded.filter((a) => a.result === "failed"), m);
  const buckets = bucketByTime(all);
  const series = (list, values, title, trend, fmt, extra) => ctx.chart(lineChart({
    title, summary: trend.label, series: [{ name: title, values: rolling(values, st.window) }], labels: list.map((a) => dateTime(a.ts)), xFirst: dateShort(list[0]?.ts), xLast: dateShort(list.at(-1)?.ts),
    yFmt: fmt, emptyText: `Needs ${st.window} results for this rolling average. There are ${list.length}.`, note: list.length >= st.window ? `Each point averages the ${st.window} results up to that attempt.` : null, columns: ["Attempt", "Rolling Average"], ...extra }));
  const bars = (title, dim, key = "successRate", wide = false) => {
    const rows = performanceBy(graded, dim, m, rollup).map((r) => ({ ...r, value: r[key], text: pct(r[key]), note: `n=${int(key === "firstAttemptRate" ? r.firstAttempts : r.totalAttempts)}`, weak: r.totalAttempts < WEAK })).filter((r) => r.value !== null);
    return ctx.chart(barList({ title, rows, wide, note: rows.some((r) => r.weak) ? `Striped bars rest on fewer than ${WEAK} attempts.` : null }));
  };
  const tSuccess = rateTrend(ok), tFirst = rateTrend(firstOk), tTime = valueTrend(timed.map((a) => a.durationMs), { format: dur });

  return h("div", { class: "lf-stack" }, filters,
    stats([
      ["Success Rate", pct(g.successRate), plural(g.totalAttempts, "attempt")], ["First-Attempt Success", pct(g.firstAttemptRate), g.firstAttempts ? plural(g.firstAttempts, "exercise") : "None in this period"],
      ["Successful", int(g.successful)], ["Unsuccessful", int(g.unsuccessful)], ["Abandoned", int(g.abandoned)],
      ["Attempts Per Success", num(g.attemptsPerSuccess, 1)], ["Average Time", dur(g.meanTimeMs), "Successful attempts"], ["Median Time", dur(g.medianTimeMs)], ["Fastest Success", dur(g.fastestMs)],
      ["Attempts With Hints", pct(g.hintDependency)], ["Retries", pct(g.retryRate), "Share of attempts"]
    ]),
    section("Trends",
      h("ul", { class: "lf-list" }, [["Success Rate", tSuccess], ["First-Attempt Success", tFirst], ["Completion Time", tTime]].map(([n, t]) => h("li", null, h("div", { class: "lf-row" }, h("strong", null, n), trendTag(t))))),
      h("details", { class: "lf-chart-data" }, h("summary", null, "How Trends Are Calculated"), h("p", { class: "lf-help" }, TREND_EXPLANATION)),
      h("div", { class: "lf-cols" },
        series(graded, ok, "Success Rate Trend", tSuccess, pct, { yMax: 1 }), series(first, firstOk, "First-Attempt Success Trend", tFirst, pct, { yMax: 1 }),
        series(timed, timed.map((a) => a.durationMs), "Completion Time Trend", tTime, dur, { scale: timeScale }),
        ctx.chart(columnChart({ title: "Practice Frequency", summary: buckets.size === "week" ? "Attempts per week" : "Attempts per day", items: buckets.buckets.map((b) => ({ label: buckets.size === "week" ? `Week Of ${dateShort(b.ts)}` : dateShort(b.ts), value: b.attempts, lines: [plural(b.attempts, "attempt"), `${b.passed} passed`] })), columns: ["Period", "Attempts"] })))),
    ctx.chart(activityCalendar({ title: "Learning Activity", days: rollup.days, now: fw.now() })),
    section("Where Results Differ", h("div", { class: "lf-cols" }, bars("Success By Level", "level"), bars("First-Attempt Success By Level", "level", "firstAttemptRate"), bars("Success By Category", "category"),
      ctx.chart(barList({ title: "Error Categories", rows: cats.map((c) => ({ label: c.label, value: c.count, text: int(c.count), note: pct(c.count / g.unsuccessful) })), max: cats[0]?.count, emptyText: "No unsuccessful attempts in this period.", note: "Share of unsuccessful attempts. One attempt can carry more than one category." }))), bars("Success By Stage", "stage", "successRate", true)),
    numeric(ctx, graded, st, set));
}

function numeric(ctx, graded, st, set) {
  const list = measures(graded);
  if (!list.length) return section("Numerical Accuracy", empty("No numerical answers in this period."));
  const key = list.some((x) => x.key === st.measure) ? st.measure : "";
  const rows = graded.filter((a) => Number.isFinite(a.expectedValue) && Number.isFinite(a.submittedValue) && (!key || measureKey(a) === key));
  const n = numericalPerformance(rows), u = n.unit ? ` ${n.unit}` : "";
  const pcts = rows.filter((a) => Number.isFinite(a.percentageError));
  const trend = valueTrend(pcts.map((a) => a.percentageError), { format: (x) => `${x.toFixed(1)}%` });
  const cap = (s) => s.replace(/(^|\s)\w/g, (x) => x.toUpperCase());
  const signed = rows.filter((a) => a.expectedValue !== 0).map((a) => ((a.submittedValue - a.expectedValue) / Math.abs(a.expectedValue)) * 100);
  return section("Numerical Accuracy",
    h("div", { class: "lf-filters" }, field("Measurement", select([{ value: "", label: `All (${rows.length && !key ? n.count : list.reduce((x, y) => x + y.count, 0)})` }, ...list.map((x) => ({ value: x.key, label: `${cap(x.type)}${x.unit ? `, ${x.unit}` : ""} (${x.count})` }))], key, (v) => set({ measure: v })))),
    stats([
      ["Mean Percentage Error", n.meanAbsolutePercentageError === null ? "—" : `${num(n.meanAbsolutePercentageError)}%`, n.zeroExpected ? `Skips ${plural(n.zeroExpected, "answer")} with an expected value of zero` : plural(n.percentageCount, "answer")],
      ...(n.mixedUnits ? [] : [["Mean Absolute Error", `${num(n.meanAbsoluteError, 2)}${u}`], ["Median Absolute Error", `${num(n.medianAbsoluteError, 2)}${u}`], ["Mean Signed Error", `${n.meanSignedError > 0 ? "+" : ""}${num(n.meanSignedError, 2)}${u}`, "Above zero means too high"], ["Standard Deviation", n.standardDeviation === null ? "—" : `${num(n.standardDeviation, 2)}${u}`]]),
      ["Overestimated", pct(n.overRate), `${n.over} of ${n.count}`], ["Underestimated", pct(n.underRate), `${n.under} of ${n.count}`],
      ["Consistency", n.consistencyLabel ?? "—", n.consistencySpread === null ? "Needs 5 answers" : `Middle half spans ${num(n.consistencySpread)} points`],
      ["Change Per Retry", n.meanImprovement === null ? "—" : `${n.meanImprovement >= 0 ? "−" : "+"}${num(Math.abs(n.meanImprovement))} pts`, n.meanImprovement === null ? `Needs 3 repeat answers, has ${n.pairs}` : `Error moved closer in ${pct(n.improvedShare)} of retries`]
    ]),
    n.mixedUnits && h("p", { class: "lf-help" }, "Choose one measurement to see errors in its own unit. Different units are not averaged together."),
    h("div", { class: "lf-row" }, h("strong", null, "Accuracy"), trendTag(trend)),
    h("div", { class: "lf-cols" },
      ctx.chart(lineChart({ title: "Percentage Error Trend", summary: trend.label, series: [{ name: "Error", values: rolling(pcts.map((a) => a.percentageError), st.window) }], labels: pcts.map((a) => dateTime(a.ts)), xFirst: dateShort(pcts[0]?.ts), xLast: dateShort(pcts.at(-1)?.ts), yFmt: (v) => `${num(v)}%`, emptyText: `Needs ${st.window} answers for this rolling average. There are ${pcts.length}.`, note: "Lower is better.", columns: ["Attempt", "Rolling Average Error"] })),
      ctx.chart(errorDistribution({ title: "Over And Under Estimation", signedPct: signed }))));
}
