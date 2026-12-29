import { h, statusTag, select, field, input } from "../dom.js";
import { PERIODS } from "../../analytics/periods.js";

export const trendTag = (t) => h("span", null, statusTag(t.label), " ", h("span", { class: "lf-help" }, t.text));

/** Period picker with custom dates. Calls onChange({ period, from, to }). */
export function periodFilter(state, onChange) {
  const day = (v) => (v ? new Date(`${v}T00:00:00`).getTime() : null);
  const from = input({ type: "date", value: state.fromText ?? "" }), to = input({ type: "date", value: state.toText ?? "" });
  const emit = (period) => onChange({ period, from: day(from.value), to: day(to.value), fromText: from.value, toText: to.value });
  from.addEventListener("change", () => emit("custom"));
  to.addEventListener("change", () => emit("custom"));
  return [
    field("Period", select(PERIODS.map((p) => ({ value: p.id, label: p.label })), state.period, emit)),
    state.period === "custom" && field("From", from), state.period === "custom" && field("To", to)
  ];
}
export const levelOptions = (manifest, all = "All Levels") => [{ value: "", label: all }, ...manifest.levels.map((l) => ({ value: l.id, label: `${l.label} — ${l.name}` }))];
export const stageOptions = (manifest, levelId) => [{ value: "", label: "All Stages" }, ...manifest.stages.filter((s) => !levelId || s.levelId === levelId).map((s) => ({ value: s.id, label: `${s.label} ${s.name}` }))];
