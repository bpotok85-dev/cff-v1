import { add, h, nextId, s } from "./dom.js";
import { dateShort, date, int, plural } from "./fmt.js";
import { dayKey, startOfDay } from "../core/util.js";

/**
 * Charts: native SVG drawn at real pixel size, redrawn only on resize. Each returns
 * { el, destroy }. `chartStats.active` lets tests confirm charts are released.
 */
export const chartStats = { active: 0 };

/** Largest-Triangle-Three-Buckets: thins a line while keeping its visible shape. */
export function thin(points, max) {
  if (points.length <= max || max < 3) return points;
  const out = [points[0]], step = (points.length - 2) / (max - 2);
  let a = 0;
  for (let i = 0; i < max - 2; i++) {
    const from = Math.floor((i + 1) * step) + 1, to = Math.min(Math.floor((i + 2) * step) + 1, points.length);
    let ax = 0, ay = 0;
    for (let j = from; j < to; j++) { ax += points[j][0]; ay += points[j][1]; }
    ax /= to - from || 1; ay /= to - from || 1;
    let best = -1, pick = a + 1;
    for (let j = Math.floor(i * step) + 1; j < from; j++) {
      const area = Math.abs((points[a][0] - ax) * (points[j][1] - points[a][1]) - (points[a][0] - points[j][0]) * (ay - points[a][1]));
      if (area > best) { best = area; pick = j; }
    }
    out.push(points[pick]);
    a = pick;
  }
  out.push(points[points.length - 1]);
  return out;
}

/** Axis top and tick count with round steps. Counts never get fractional ticks. */
export function niceScale(v, whole = false) {
  if (!(v > 0)) return { max: 1, ticks: 1 };
  const raw = v / 4, p = 10 ** Math.floor(Math.log10(raw));
  let step = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= raw * (1 - 1e-9));
  if (whole) step = Math.max(1, step === 2.5 * p && p < 10 ? 5 * p : Math.ceil(step));
  const ticks = Math.ceil(v / step - 1e-9);
  return { max: step * ticks, ticks };
}
/** Time axes step in seconds and minutes rather than powers of ten. */
export function timeScale(ms) {
  const step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600].map((x) => x * 1000).find((x) => x * 5 >= ms) ?? 3600000 * Math.ceil(ms / 5 / 3600000);
  const ticks = Math.max(1, Math.ceil(ms / step));
  return { max: step * ticks, ticks };
}

function dataTable({ columns, rows, title }) {
  const box = h("details", { class: "lf-chart-data" }, h("summary", null, "View As Table"));
  box.addEventListener("toggle", () => {
    if (!box.open || box.children.length > 1) return;          // Built only when asked for.
    const shown = rows.slice(-500);
    box.append(h("div", { class: "lf-chart-table", tabindex: "0", role: "group", "aria-label": `${title} data` },
      rows.length > shown.length && h("p", { class: "lf-help" }, `Showing the latest ${shown.length} of ${int(rows.length)} rows. Export CSV for all.`),
      h("table", { class: "lf-table lf-plain" }, h("thead", null, h("tr", null, columns.map((c) => h("th", { scope: "col" }, c)))),
        h("tbody", null, shown.map((r) => h("tr", null, r.map((c, i) => h(i ? "td" : "th", i ? { class: "lf-num" } : { scope: "row" }, c))))))));
  });
  return box;
}

/** Shared frame: title, summary, legend, plot, tooltip, keyboard reading, table. */
function frame({ title, summary, legend, height, count, draw, describe, table, emptyText = "No results in this period.", note, start }) {
  const id = nextId("lf-c");
  const fig = h("figure", { class: "lf-chart", "aria-labelledby": id }, h("figcaption", { id }, h("span", { class: "lf-chart-title" }, title), summary && h("span", { class: "lf-chart-summary" }, summary)));
  if (!count) { fig.append(h("p", { class: "lf-empty" }, emptyText)); return { el: fig, destroy() {} }; }
  chartStats.active++;
  if (legend) fig.append(h("ul", { class: "lf-legend" }, legend.map((l) => h("li", null, h("i", { class: `lf-key ${l.cls}` }), l.label))));
  const tip = h("div", { class: "lf-tip", hidden: true });
  const liveText = h("div", { class: "lf-sr", "aria-live": "polite" });
  const plot = h("div", { class: "lf-plot", style: { height: `${height}px` } }, tip);
  add(fig, [plot, liveText, note && h("p", { class: "lf-help" }, note), table && dataTable({ ...table, title })]);
  let svg = null, geo = null, idx = -1, width = 0;
  const show = (i, speak) => {
    if (!geo) return;
    if (i < 0 || i >= count) { tip.hidden = true; geo.cursor?.setAttribute("visibility", "hidden"); idx = -1; return; }
    if (i === idx && !tip.hidden) return;
    idx = i;
    const { x, y } = geo.at(i), lines = describe(i);
    tip.replaceChildren(...lines.map((t, k) => h(k ? "div" : "strong", null, t)));
    tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.left = `${Math.max(0, Math.min(width - w, x - w / 2))}px`;
    tip.style.top = `${y - tip.offsetHeight - 10 < 0 ? Math.min(height - tip.offsetHeight, y + 12) : y - tip.offsetHeight - 10}px`;
    if (geo.cursor) { geo.cursor.setAttribute("visibility", "visible"); geo.move?.(i); }
    if (speak) liveText.textContent = lines.join(". ");
  };
  const render = () => {
    const w = Math.floor(plot.clientWidth) || 480;
    if (w === width && svg) return;
    width = w;
    svg?.remove();
    svg = s("svg", { width, height, viewBox: `0 0 ${width} ${height}`, role: "img", tabindex: "0", "aria-label": `${title}. ${summary ?? ""} Use arrow keys to read values.` });
    geo = draw(svg, width, height);
    const point = (e) => { const r = svg.getBoundingClientRect(); show(geo.nearest(e.clientX - r.left, e.clientY - r.top)); };
    svg.addEventListener("pointermove", point);
    svg.addEventListener("pointerdown", point);
    svg.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") show(-1); });
    svg.addEventListener("blur", () => show(-1));
    svg.addEventListener("keydown", (e) => {
      const d = { ArrowRight: 1, ArrowLeft: -1, PageDown: 10, PageUp: -10 }[e.key];
      if (d) { e.preventDefault(); show(Math.max(0, Math.min(count - 1, idx < 0 ? (start ?? count - 1) : idx + d)), true); }
      else if (e.key === "Home" || e.key === "End") { e.preventDefault(); show(e.key === "Home" ? 0 : count - 1, true); }
      else if (e.key === "Escape" && idx >= 0) { e.preventDefault(); show(-1); }
    });
    plot.prepend(svg);
    show(-1);
  };
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(render) : null;
  ro?.observe(plot);
  queueMicrotask(() => { if (plot.isConnected) render(); });
  let dead = false;
  return { el: fig, render, destroy() { if (dead) return; dead = true; chartStats.active--; ro?.disconnect(); svg?.remove(); svg = geo = null; plot.replaceChildren(); } };
}

function yAxis(svg, { x0, x1, y0, y1, max, ticks, fmt }) {
  for (let i = 0; i <= ticks; i++) {
    const v = (max * i) / ticks, y = y0 - ((y0 - y1) * i) / ticks;
    svg.append(s("line", { x1: x0, x2: x1, y1: y, y2: y, class: i ? "lf-grid" : "lf-axis" }), s("text", { x: x0 - 6, y: y + 4, class: "lf-tick lf-tick-end" }, fmt(v)));
  }
}

/**
 * Line chart. series: [{ name, values, cls }] — null values leave gaps.
 * The y axis always starts at zero.
 */
export function lineChart({ title, summary, series, labels, yMax, yFmt = (v) => int(v), xFirst, xLast, note, emptyText, height = 190, columns, scale = niceScale }) {
  const n = labels.length;
  const has = series.some((x) => x.values.some((v) => v !== null));
  const { max, ticks } = yMax ? { max: yMax, ticks: 4 } : scale(Math.max(0, ...series.map((x) => x.values.reduce((m, v) => Math.max(m, v ?? 0), 0))));
  return frame({
    title, summary, height, note, emptyText, count: has ? n : 0,
    legend: series.length > 1 ? series.map((x) => ({ label: x.name, cls: x.cls ?? "lf-s1" })) : null,
    table: { columns: columns ?? ["Point", ...series.map((x) => x.name)], rows: has ? labels.map((l, i) => [l, ...series.map((x) => (x.values[i] === null ? "—" : yFmt(x.values[i])))]) : [] },
    describe: (i) => [labels[i], ...series.map((x) => `${series.length > 1 ? `${x.name}: ` : ""}${x.values[i] === null ? "No value" : yFmt(x.values[i])}`)],
    draw(svg, w, H) {
      const x0 = 46, x1 = w - 10, y0 = H - 24, y1 = 10;
      const X = (i) => (n === 1 ? (x0 + x1) / 2 : x0 + ((x1 - x0) * i) / (n - 1));
      const Y = (v) => y0 - ((y0 - y1) * Math.min(v, max)) / max;
      yAxis(svg, { x0, x1, y0, y1, max, ticks, fmt: yFmt });
      svg.append(s("text", { x: x0, y: H - 6, class: "lf-tick" }, xFirst ?? labels[0]));
      if (n > 1) svg.append(s("text", { x: x1, y: H - 6, class: "lf-tick lf-tick-end" }, xLast ?? labels[n - 1]));
      for (const se of series) {
        let run = [];
        const flushRun = () => {
          if (run.length === 1) svg.append(s("circle", { cx: run[0][0], cy: run[0][1], r: 4, class: `lf-dot ${se.cls ?? "lf-s1"}` }));
          else if (run.length) svg.append(s("path", { d: `M${thin(run, Math.max(60, w)).map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("L")}`, class: `lf-line ${se.cls ?? "lf-s1"}` }));
          run = [];
        };
        se.values.forEach((v, i) => (v === null ? flushRun() : run.push([X(i), Y(v)])));
        flushRun();
        if (se.markers && n <= 60) se.values.forEach((v, i) => v !== null && svg.append(s("circle", { cx: X(i), cy: Y(v), r: 4, class: `lf-dot ${se.cls ?? "lf-s1"}` })));
      }
      const cross = s("line", { y1, y2: y0, class: "lf-cross" }), dots = series.map((x) => s("circle", { r: 4, class: `lf-dot ${x.cls ?? "lf-s1"}` }));
      const cursor = s("g", { visibility: "hidden" }, cross, dots);
      svg.append(cursor);
      return {
        cursor,
        move(i) { cross.setAttribute("x1", X(i)); cross.setAttribute("x2", X(i)); series.forEach((x, k) => { const v = x.values[i]; dots[k].setAttribute("visibility", v === null ? "hidden" : "inherit"); if (v !== null) { dots[k].setAttribute("cx", X(i)); dots[k].setAttribute("cy", Y(v)); } }); },
        nearest: (px) => (n === 1 ? 0 : Math.max(0, Math.min(n - 1, Math.round(((px - x0) / (x1 - x0)) * (n - 1))))),
        at: (i) => ({ x: X(i), y: Y(Math.max(0, ...series.map((x) => x.values[i] ?? 0))) })
      };
    }
  });
}

/** Vertical columns. items: [{ label, value, cls, lines }] */
export function columnChart({ title, summary, items, yFmt = int, note, emptyText, height = 170, legend, columns, xFirst, xLast, xMid, yMax }) {
  const n = items.length, { max, ticks } = yMax ? { max: yMax, ticks: 4 } : niceScale(Math.max(0, ...items.map((i) => i.value)), yFmt === int);
  return frame({
    title, summary, note, height, legend, emptyText, count: items.some((i) => i.value > 0) ? n : 0,
    table: { columns: columns ?? ["Period", "Count"], rows: items.map((i) => [i.label, yFmt(i.value)]) },
    describe: (i) => [items[i].label, ...(items[i].lines ?? [yFmt(items[i].value)])],
    draw(svg, w, H) {
      const x0 = 40, x1 = w - 8, y0 = H - 24, y1 = 10, band = (x1 - x0) / n, bw = Math.max(1, Math.min(24, band - 2));
      yAxis(svg, { x0, x1, y0, y1, max, ticks, fmt: yFmt });
      items.forEach((it, i) => {
        const hgt = ((y0 - y1) * it.value) / max;
        if (hgt > 0) svg.append(s("path", { d: bar(x0 + band * i + (band - bw) / 2, y0, bw, hgt), class: `lf-bar ${it.cls ?? "lf-s1"}` }));
      });
      svg.append(s("text", { x: x0, y: H - 6, class: "lf-tick" }, xFirst ?? items[0].label));
      if (xMid) svg.append(s("text", { x: (x0 + x1) / 2, y: H - 6, class: "lf-tick lf-tick-mid" }, xMid));
      if (n > 1) svg.append(s("text", { x: x1, y: H - 6, class: "lf-tick lf-tick-end" }, xLast ?? items[n - 1].label));
      const hi = s("rect", { y: y1, width: band, height: y0 - y1, class: "lf-band" });
      const cursor = s("g", { visibility: "hidden" }, hi);
      svg.append(cursor);
      return { cursor, move: (i) => hi.setAttribute("x", x0 + band * i), nearest: (px) => Math.max(0, Math.min(n - 1, Math.floor((px - x0) / band))), at: (i) => ({ x: x0 + band * (i + 0.5), y: y0 - ((y0 - y1) * items[i].value) / max }) };
    }
  });
}
function bar(x, y0, w, hgt) {
  const r = Math.min(3, w / 2, hgt);
  return `M${x},${y0}V${y0 - hgt + r}Q${x},${y0 - hgt} ${x + r},${y0 - hgt}H${x + w - r}Q${x + w},${y0 - hgt} ${x + w},${y0 - hgt + r}V${y0}Z`;
}

/**
 * Horizontal bars in HTML: labels, values and counts are real text, so the chart is
 * its own table. rows: [{ label, value (0..max), text, note, weak }]
 */
export function barList({ title, summary, rows, max = 1, note, emptyText = "No results in this period.", onSelect, wide = false, noteWidth }) {
  const id = nextId("lf-c");
  const items = rows.map((r) => h("li", { class: r.weak ? "lf-weak" : null },
    h("span", { class: "lf-bar-label" }, onSelect ? h("button", { type: "button", class: "lf-link", onClick: () => onSelect(r) }, r.label) : r.label),
    h("span", { class: "lf-bar-track", "aria-hidden": "true" }, h("i", { class: r.cls ?? "", style: { width: `${Math.max(0, Math.min(100, ((r.value ?? 0) / (max || 1)) * 100))}%` } })),
    h("span", { class: "lf-bar-value" }, r.text), h("span", { class: "lf-bar-note" }, r.note ?? "")));
  return {
    el: h("figure", { class: "lf-chart", "aria-labelledby": id }, h("figcaption", { id }, h("span", { class: "lf-chart-title" }, title), summary && h("span", { class: "lf-chart-summary" }, summary)),
      rows.length ? h("ul", { class: `lf-barlist ${wide ? "lf-barlist-2" : ""}`, style: noteWidth ? { "--lf-note": noteWidth } : null }, items) : h("p", { class: "lf-empty" }, emptyText), note && rows.length > 0 && h("p", { class: "lf-help" }, note)),
    destroy() {}
  };
}

/** Over and under estimation: signed percentage error in fixed-width bins around zero. */
export function errorDistribution({ title, signedPct, height = 170 }) {
  const n = signedPct.length;
  const spread = Math.max(10, ...signedPct.map((v) => Math.min(100, Math.abs(v))));
  const step = [2, 5, 10, 20].find((x) => spread / x <= 6) ?? 20;
  const k = Math.ceil(spread / step), edges = [];
  for (let i = -k; i < k; i++) edges.push([i * step, (i + 1) * step]);
  const items = edges.map(([a, b]) => ({ a, b, value: 0, cls: a < 0 ? "lf-s2" : "lf-s1" }));
  const mid = { a: 0, b: 0, value: 0, cls: "lf-s0" };
  for (const v of signedPct) {
    if (Math.abs(v) < 1e-7) { mid.value++; continue; }
    const i = v < 0 ? Math.max(0, k - Math.ceil(-v / step)) : Math.min(2 * k - 1, k + Math.ceil(v / step) - 1);
    items[i].value++;
  }
  items.splice(k, 0, mid);
  const lim = k * step, clipped = signedPct.some((v) => Math.abs(v) > lim);
  items.forEach((it, i) => {
    it.label = it === mid ? "Exact" : it.a < 0 ? `${-it.a}% To ${-it.b}% Under` : `${it.a}% To ${it.b}% Over`;
    if (clipped && (i === 0 || i === items.length - 1)) it.label += " Or More";
    it.lines = [plural(it.value, "answer")];
  });
  const under = signedPct.filter((v) => v < -1e-7).length, over = signedPct.filter((v) => v > 1e-7).length;
  return columnChart({ title, items, height, summary: n ? `${under} under, ${mid.value} exact, ${over} over.` : null, columns: ["Error Range", "Answers"], xFirst: `${lim}% Under`, xMid: "Exact", xLast: `${lim}% Over`, legend: [{ label: "Underestimated", cls: "lf-s2" }, { label: "Exact", cls: "lf-s0" }, { label: "Overestimated", cls: "lf-s1" }] });
}

/** Learning activity calendar. days: { "YYYY-MM-DD": { n, ms } } */
export function activityCalendar({ title, days, now, weeks = 16 }) {
  const today = startOfDay(now), dow = new Date(today).getDay();
  const first = startOfDay(today, -dow - 7 * (weeks - 1));
  const cells = [];
  for (let i = 0; i < weeks * 7; i++) { const t = startOfDay(first, i); if (t <= today) cells.push({ t, n: days[dayKey(t)]?.n ?? 0, ms: days[dayKey(t)]?.ms ?? 0, w: Math.floor(i / 7), d: i % 7 }); }
  const active = cells.filter((c) => c.n || c.ms), max = Math.max(1, ...cells.map((c) => c.n));
  const lvl = (c) => (c.n ? Math.min(4, Math.ceil((c.n / max) * 4)) : c.ms ? 1 : 0);
  const height = 7 * 15 + 18;
  return frame({
    title, height, count: active.length ? cells.length : 0, emptyText: "No activity recorded yet.",
    summary: `${plural(active.length, "active day")} in the last ${weeks} weeks.`,
    table: { columns: ["Date", "Attempts"], rows: active.map((c) => [date(c.t), int(c.n)]) },
    describe: (i) => [date(cells[i].t), plural(cells[i].n, "attempt")],
    draw(svg, w) {
      const g = 15, size = 12, x0 = 32, show = Math.min(weeks, Math.floor((w - x0) / g)), skip = weeks - show;
      ["Mon", "Wed", "Fri"].forEach((d, i) => svg.append(s("text", { x: 0, y: 18 + (i * 2 + 1) * g + 10, class: "lf-tick" }, d)));
      let month = -1, lastX = -99;
      for (const c of cells) {
        if (c.w < skip) continue;
        const x = x0 + (c.w - skip) * g, m = new Date(c.t).getMonth();
        if (c.d === 0 && m !== month) { month = m; if (x - lastX > 30) { svg.append(s("text", { x, y: 11, class: "lf-tick" }, new Intl.DateTimeFormat(undefined, { month: "short" }).format(c.t))); lastX = x; } }
        svg.append(s("rect", { x, y: 18 + c.d * g, width: size, height: size, rx: 1, class: `lf-cal lf-cal-${lvl(c)}` }));
      }
      const ring = s("rect", { width: size + 2, height: size + 2, class: "lf-cal-ring" }), cursor = s("g", { visibility: "hidden" }, ring);
      svg.append(cursor);
      const pos = (i) => ({ x: x0 + (cells[i].w - skip) * g, y: 18 + cells[i].d * g });
      return {
        cursor, move: (i) => { ring.setAttribute("x", pos(i).x - 1); ring.setAttribute("y", pos(i).y - 1); },
        nearest: (px, py) => { const cw = Math.floor((px - x0) / g), d = Math.floor((py - 18) / g); return cw < 0 || cw >= show || d < 0 || d > 6 ? -1 : (cw + skip) * 7 + d; },
        at: (i) => ({ x: pos(i).x + 6, y: pos(i).y })
      };
    }
  });
}

/** Compact strip of one exercise's attempts, oldest to newest. Shape and text both carry the result. */
export function attemptStrip(attempts, max = 30) {
  const list = attempts.slice(-max);
  const text = `${attempts.length > max ? `Latest ${max}: ` : ""}${list.map((a) => (a.result === "passed" ? "passed" : a.result === "failed" ? "failed" : "ungraded")).join(", ")}`;
  return h("span", { class: "lf-strip", role: "img", "aria-label": text, title: `${dateShort(list[0]?.ts)} to ${dateShort(list.at(-1)?.ts)}` }, list.map((a) => h("i", { class: `lf-mark-${a.result}` })));
}
