// Terrain must hide exactly as much of a target as it did in the baseline: node tests/graphics/masking.cjs <baselineRoot> [root]
// Each target is drawn, then moved away, in both checkouts. The changed pixels are the visible part of the target.
const path = require('node:path'), assert = require('node:assert/strict');
const { serve, launch, open } = require('./lib.cjs');
const SPOTS = [];
for (let i = 0; i < 48; i++) SPOTS.push([['t72', 'ural', 'bmp2', 'btr80'][i % 4], 760 + (i * 337) % 1680, 700 + (i * 613) % 3300, (i * 47) % 360]);
async function run(browser, root) {
  const srv = await serve(path.resolve(root)), t = await open(browser, srv.url, { freeze: true });
  const out = await t.page.evaluate(async SPOTS => {
    const S = window.__cffScene, T = window.__cffTest(), cv = document.getElementById('scene'), x = cv.getContext('2d'), wait = () => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
    S.clear(); const res = [];
    for (const [type, az, R, psi] of SPOTS) {
      const el = Math.atan((T.ground(az, R) - 45) / R) * 6400 / (2 * Math.PI), half = Math.ceil(5.5 * 1018.6 / R * 16);
      const w = 2 * half, h = Math.min(cv.height, half), X = cv.width / 2 - half | 0, Y = Math.max(0, cv.height / 2 - h + 4 | 0), grab = () => x.getImageData(X, Y, w, h).data;
      window.__reseed(5); S.target(type, az, R, psi); S.look(az, el, 'bino'); await wait(); const a = grab();
      S.target(type, az > 1600 ? 700 : 2500, 700, 0); await wait(); const b = grab();
      let n = 0, top = h, bot = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 40) { n++; const y = i / 4 / w | 0; top = Math.min(top, y); bot = Math.max(bot, y); }
      res.push({ n, top, bot });
    }
    return res;
  }, SPOTS);
  await t.close(); srv.close(); return out;
}
(async () => {
  const browser = await launch(), [a, b = '.'] = process.argv.slice(2);
  try {
    const A = await run(browser, a), B = await run(browser, b); let hidden = 0, bad = 0;
    SPOTS.forEach((s, i) => {
      const p = A[i], q = B[i]; if (p.n < 20) hidden++;
      const same = p.n < 20 ? q.n < 60 : q.n > 0.8 * p.n - 30 && q.n < 1.25 * p.n + 30 && Math.abs(p.top - q.top) <= 2;
      if (!same) { bad++; console.log('differs', s.join(' '), p, q); }
    });
    console.log(`${SPOTS.length - bad}/${SPOTS.length} targets equally visible, ${hidden} of them fully hidden in the baseline`);
    assert.equal(bad, 0);
  } finally { await browser.close(); }
})().catch(e => { console.error(e.message); process.exit(1); });
