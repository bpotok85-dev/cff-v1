// Compare rendering cost between two checkouts: node tests/graphics/perf.cjs <baselineRoot> [root]
// Times include rasterization: each frame ends with a one-pixel read, which forces the queued drawing to finish.
// The two checkouts are measured in alternating rounds, and medians are reported.
const path = require('node:path');
const { serve, launch, open, stage, SCENES } = require('./lib.cjs');
const opt = { width: +process.env.WIDTH || 1280, height: +process.env.HEIGHT || 800, dpr: +process.env.DPR || 1 };
const ROUNDS = +process.env.ROUNDS || 3, pick = n => SCENES.find(s => s.name === n);
const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
async function measure(browser, root) {
  const srv = await serve(path.resolve(root)), t = await open(browser, srv.url, opt), out = {};
  out['first scene after page load'] = t.firstScene;
  await t.page.waitForTimeout(1500);

  await t.page.evaluate(() => {
    const ctx = document.getElementById('scene').getContext('2d');
    // One rendered frame, start to finished pixels. act() must request a draw.
    window.__frame = act => new Promise(ok => { let t0; requestAnimationFrame(() => { t0 = performance.now(); }); act();
      requestAnimationFrame(() => { ctx.getImageData(0, 0, 1, 1); ok(performance.now() - t0); }); });
  });
  for (const [view, name] of [['eye', 'eye-center'], ['bino', 'bino-sage-flat'], ['full', 'full-road']]) {
    const sc = pick(name);
    // jumps to ground not drawn before, as when a new scene opens
    out[view + ' new scene'] = await t.page.evaluate(async sc => {
      const T = window.__cffTest(), S = window.__cffScene, el = sc.el != null ? sc.el : Math.atan((T.ground(sc.az, sc.R) - 45) / sc.R) * 6400 / (2 * Math.PI), a = [];
      const stops = sc.kind === 'eye' ? [760, 2240, 1500] : [820, 970, 1330, 1480, 1630, 1780, 1930, 2080, 2230];
      window.__v = [sc.az, el, sc.kind, sc.zoom]; S.clear();
      for (const az of stops) { await new Promise(ok => setTimeout(ok, 60)); a.push(await window.__frame(() => S.look(az, el, sc.kind, sc.zoom))); }
      return a.sort((x, y) => x - y)[a.length >> 1]; }, sc);
    Object.assign(out, await t.page.evaluate(async view => {
      const [az, el, k, z] = window.__v, S = window.__cffScene, m = a => a.sort((x, y) => x - y)[a.length >> 1], r = {}, p95 = a => a.sort((x, y) => x - y)[Math.floor(a.length * 0.95)];
      const px = k === 'eye' ? 7 / 16 : z === 'full' ? 0.25 : 1 / 16, pan = [];
      for (let i = 1; i <= 40; i++) pan.push(await window.__frame(() => S.look(az + i * 9 * px, el + Math.sin(i / 6) * 12 * px, k, z)));
      r[view + ' pan'] = m(pan); r[view + ' pan p95'] = p95(pan);
      const idle = []; for (let i = 0; i < 30; i++) idle.push(await window.__frame(() => S.clear()));
      r[view + ' steady'] = m(idle);
      return r;
    }, view));
  }
  // steady state with six live bursts
  await stage(t.page, { name: '', az: 1500, R: 1500, kind: 'bino', target: ['t72', 1500, 1500, 30], bursts: [0, 1, 2, 3, 4, 5].map(i => [i * 12 - 30, i * 7 - 20, 1.75, 1 + i]) });
  out['bursts steady'] = await t.page.evaluate(async () => { const a = []; for (let i = 0; i < 40; i++) a.push(await window.__frame(() => {})); return a.sort((x, y) => x - y)[20]; });
  if (t.errors.length) { console.error(t.errors); process.exitCode = 1; }
  await t.close(); srv.close(); return out;
}
(async () => {
  const [a, b = '.'] = process.argv.slice(2), browser = await launch(), A = [], B = [];
  try { for (let i = 0; i < ROUNDS; i++) { A.push(await measure(browser, a)); B.push(await measure(browser, b)); } } finally { await browser.close(); }
  console.log(`${opt.width}x${opt.height} @${opt.dpr}, median of ${ROUNDS} rounds, ms\n| Measure | Baseline | Current | Change |\n| --- | --- | --- | --- |`);
  for (const k of Object.keys(A[0])) { const x = med(A.map(o => o[k])), y = med(B.map(o => o[k])); console.log(`| ${k} | ${x.toFixed(1)} | ${y.toFixed(1)} | ${((y / x - 1) * 100).toFixed(0)}% |`); }
})().catch(e => { console.error(e); process.exit(1); });
