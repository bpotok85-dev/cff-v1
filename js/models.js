/* ================= Target models (3D faces; x fwd, y up, z left) ================= */
function buildModel(fn) {
  const faces = [];
  const part = fs => {
    const all = fs.flatMap(f => f.pts), c = [0, 1, 2].map(i => all.reduce((s, p) => s + p[i], 0) / all.length);
    for (const f of fs) {
      let nx = 0, ny = 0, nz = 0; const p = f.pts;
      for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length];
        nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
      const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L;
      const fc = [0, 1, 2].map(i => p.reduce((s, q) => s + q[i], 0) / p.length);
      if (nx * (fc[0] - c[0]) + ny * (fc[1] - c[1]) + nz * (fc[2] - c[2]) < 0) { nx = -nx; ny = -ny; nz = -nz; }
      faces.push({ pts: p, col: f.col, n: [nx, ny, nz] });
    }
  };
  const extrude = (prof, z0, z1, col) => {
    const fs = [{ pts: prof.map(([x, y]) => [x, y, z1]), col }, { pts: prof.map(([x, y]) => [x, y, z0]), col }];
    for (let i = 0; i < prof.length; i++) { const [ax, ay] = prof[i], [bx, by] = prof[(i + 1) % prof.length];
      fs.push({ pts: [[ax, ay, z0], [bx, by, z0], [bx, by, z1], [ax, ay, z1]], col }); }
    part(fs);
  };
  const box = (x0, x1, y0, y1, z0, z1, col) => extrude([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1, col);
  const frustum = (cx, rb, rt, yb, yt, col) => {
    const N = 8, tf = [];
    const ring = (r, y) => Array.from({ length: N }, (_, i) => { const a = (i + 0.5) * 2 * Math.PI / N; return [cx + r * Math.cos(a) * 1.05, y, r * Math.sin(a)]; });
    const B = ring(rb, yb), T = ring(rt, yt);
    for (let i = 0; i < N; i++) tf.push({ pts: [B[i], B[(i + 1) % N], T[(i + 1) % N], T[i]], col });
    tf.push({ pts: T, col }); tf.push({ pts: B, col }); part(tf);
  };
  fn({ extrude, box, frustum });
  return faces;
}
const COL = { TRACK: [48, 46, 40], HULL: [128, 118, 82], HULL_D: [96, 89, 62], TURRET: [136, 126, 88], WHEEL: [40, 38, 34], OLIVE: [106, 110, 76], OLIVE_D: [80, 84, 58], CANVAS: [142, 134, 102] };
const MODELS = {
  t72: buildModel(({ extrude, box, frustum }) => {
    const tp = [[-3.3, 0.04], [3.3, 0.04], [3.45, 0.48], [3.35, 0.86], [-3.45, 0.86], [-3.45, 0.44]];
    extrude(tp, 1.15, 1.8, COL.TRACK); extrude(tp, -1.8, -1.15, COL.TRACK);
    box(-3.3, 3.2, 0.35, 0.86, -1.15, 1.15, COL.HULL_D);
    extrude([[-3.45, 0.86], [3.45, 0.86], [2.55, 1.4], [-3.4, 1.4]], -1.8, 1.8, COL.HULL);
    frustum(-0.35, 1.55, 1.0, 1.4, 2.2, COL.TURRET);
    box(0.9, 7.2, 1.74, 1.93, -0.1, 0.1, COL.HULL_D);
  }),
  bmp2: buildModel(({ extrude, box, frustum }) => {
    const tp = [[-3.2, 0.04], [3.2, 0.04], [3.35, 0.45], [3.25, 0.8], [-3.35, 0.8], [-3.35, 0.4]];
    extrude(tp, 1.05, 1.575, COL.TRACK); extrude(tp, -1.575, -1.05, COL.TRACK);
    box(-3.2, 3.0, 0.35, 0.8, -1.05, 1.05, COL.HULL_D);
    extrude([[-3.35, 0.8], [3.35, 0.8], [3.35, 1.0], [1.5, 1.85], [-3.35, 1.85]], -1.575, 1.575, COL.HULL);
    frustum(0.1, 0.95, 0.7, 1.85, 2.45, COL.TURRET);
    box(0.6, 3.7, 2.08, 2.18, -0.05, 0.05, COL.HULL_D);
  }),
  btr80: buildModel(({ extrude, box, frustum }) => {
    for (const x of [-2.6, -1.3, 0.9, 2.2]) { box(x - 0.55, x + 0.55, 0, 1.1, 1.0, 1.45, COL.WHEEL); box(x - 0.55, x + 0.55, 0, 1.1, -1.45, -1.0, COL.WHEEL); }
    extrude([[-3.825, 0.55], [3.3, 0.55], [3.825, 1.15], [2.9, 1.95], [-3.6, 1.95], [-3.825, 1.35]], -1.45, 1.45, COL.HULL);
    frustum(0.6, 0.62, 0.48, 1.95, 2.4, COL.TURRET);
    box(1.0, 3.2, 2.2, 2.28, -0.04, 0.04, COL.HULL_D);
  }),
  ural: buildModel(({ box }) => {
    for (const x of [2.75, -0.9, -2.35]) { box(x - 0.6, x + 0.6, 0, 1.2, 0.85, 1.25, COL.WHEEL); box(x - 0.6, x + 0.6, 0, 1.2, -1.25, -0.85, COL.WHEEL); }
    box(-3.7, 3.7, 0.65, 1.05, -1.0, 1.0, COL.OLIVE_D);
    box(2.85, 3.7, 1.05, 1.9, -0.95, 0.95, COL.OLIVE);
    box(1.55, 2.85, 1.05, 2.6, -1.2, 1.2, COL.OLIVE);
    box(-3.7, 1.4, 1.05, 2.9, -1.25, 1.25, COL.CANVAS);
  }),
};
const MODEL_BOUNDS = Object.fromEntries(Object.entries(MODELS).map(([k, fs]) => {
  let x0 = Infinity, x1 = -Infinity, y1 = 0;
  fs.forEach(f => f.pts.forEach(q => { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }));
  return [k, { x0, x1, y1 }];
}));
const LIGHT = (() => { const v = [-0.35, 0.75, -0.55], L = Math.hypot(...v); return v.map(c => c / L); })();
const LIGHT_W = (() => { const v = [-0.55, 0.25, 0.8], L = Math.hypot(...v); return v.map(c => c / L); })();

function orientInfo(t) {
  if (t.type === 'inf') return { key: 'inf', label: 'squad in the open', fits: ['height'] };
  const psi = t.psi, c = Math.abs(Math.cos(psi)), s = Math.abs(Math.sin(psi));
  if (c >= 0.985) return { key: 'broadside', label: 'broadside', fits: ['length', 'height'] };
  if (s >= 0.985) return Math.sin(psi) > 0 ? { key: 'tail', label: 'tail-on', fits: ['width', 'height'] } : { key: 'head', label: 'head-on', fits: ['width', 'height'] };
  const off = Math.round(Math.acos(c) * 180 / Math.PI);
  return { key: 'oblique', off, label: `oblique, about ${off}° off broadside`, fits: ['height'] };
}
// Target aspect. Most targets sit at an oblique angle to the observer, as they would in the field; some are
// broadside or end-on. Basic: 40% broadside/end-on, 60% oblique (20–70° off). Intermediate: 20% / 80% (15–75°).
// Advanced: any heading.
function pickHeading(level) {
  const card = [0, 90, 180, 270][Math.floor(Math.random() * 4)];
  const sg = Math.random() < 0.5 ? -1 : 1;
  if (level === 'basic') return (Math.random() < 0.4 ? card : card + sg * (20 + Math.random() * 50)) * Math.PI / 180;
  if (level === 'int') return (Math.random() < 0.2 ? card : card + sg * (15 + Math.random() * 60)) * Math.PI / 180;
  return Math.random() * 2 * Math.PI;
}

export { LIGHT, LIGHT_W, MODELS, MODEL_BOUNDS, orientInfo, pickHeading };
