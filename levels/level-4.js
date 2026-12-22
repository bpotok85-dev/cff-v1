export function meetsStage41Standard(m) {
  return m.inFlight === 0 && m.sheaf?.volley === m.ffeVolleys &&
    m.sheaf?.n === 12 && m.sheaf.inside >= 1;
}

export const level4 = {
  n: 4,
  name: "Polar mission",
  method: "POLAR",
  mode: "cff",
  stages: 2,
  progressKey: "polarStage",
  rule: "Pass one mission per stage. Completed stages stay saved."
};
