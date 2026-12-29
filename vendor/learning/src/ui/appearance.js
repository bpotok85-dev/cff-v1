const COLORS = { background: "bg", panel: "panel", alternate: "alt", border: "line", borderStrong: "line-strong", accent: "gold", accentText: "gold-ink", text: "text", muted: "dim", success: "good", warning: "warn", failure: "bad", hover: "hover", chart1: "s1", chart2: "s2", grid: "grid" };
const safe = (v) => { const t = String(v); if (/[{};<>]/.test(t)) throw new Error(`Appearance value not allowed: ${t}`); return t; };

/** Writes one style element with the host's values. Call again to change them, or with null to clear. */
export function applyAppearance(fw, a) {
  if (!globalThis.document) return;
  const id = "lf-appearance", old = document.getElementById(id);
  if (!a) { old?.remove(); return; }
  const colors = (c) => Object.entries(c ?? {}).filter(([k]) => COLORS[k]).map(([k, v]) => `--lf-${COLORS[k]}:${safe(v)}`);
  const themed = ["dark", "olive", "light"].filter((t) => a.colors?.[t] && typeof a.colors[t] === "object");
  const base = [...(themed.length ? [] : colors(a.colors)), a.fonts?.heading && `--lf-head:${safe(a.fonts.heading)}`, a.fonts?.body && `--lf-body:${safe(a.fonts.body)}`, a.fonts?.mono && `--lf-mono:${safe(a.fonts.mono)}`,
    a.fontSize && `--lf-size:${safe(typeof a.fontSize === "number" ? `${a.fontSize}px` : a.fontSize)}`, a.radius !== undefined && `--lf-radius:${safe(typeof a.radius === "number" ? `${a.radius}px` : a.radius)}`,
    a.spacing !== undefined && `--lf-space:${safe({ compact: 0.75, normal: 1, roomy: 1.3 }[a.spacing] ?? a.spacing)}`].filter(Boolean);
  const css = [base.length && `.lf-root.lf-root{${base.join(";")}}`, ...themed.map((t) => `.lf-root.lf-root[data-theme="${t}"]{${colors(a.colors[t]).join(";")}}`)].filter(Boolean).join("\n");
  const el = old ?? document.head.appendChild(Object.assign(document.createElement("style"), { id }));
  el.textContent = css;
}
