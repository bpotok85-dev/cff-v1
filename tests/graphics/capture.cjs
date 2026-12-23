// Save every staged scene as a PNG, or compare two checkouts exactly.
//   node tests/graphics/capture.cjs <outDir> [root]          save scenes from a checkout (default: this one)
//   node tests/graphics/capture.cjs --same <rootA> [rootB]   exit 1 unless every scene matches pixel for pixel
// WIDTH, HEIGHT, DPR and ONLY (comma-separated scene names) may be set in the environment.
const fs = require('node:fs'), path = require('node:path');
const { serve, launch, open, stage, grab, SCENES } = require('./lib.cjs');
const opt = { width: +process.env.WIDTH || 1280, height: +process.env.HEIGHT || 800, dpr: +process.env.DPR || 1, freeze: true };
const only = process.env.ONLY && process.env.ONLY.split(','), scenes = SCENES.filter(s => !only || only.includes(s.name));
async function shoot(browser, root) {
  const srv = await serve(path.resolve(root)), t = await open(browser, srv.url, opt), out = {};
  for (const sc of scenes) { await stage(t.page, sc); out[sc.name] = await grab(t.page); }
  if (t.errors.length) { console.error(t.errors); process.exitCode = 1; }
  await t.close(); srv.close(); return out;
}
(async () => {
  const browser = await launch(), [a, b, c] = process.argv.slice(2);
  try {
    if (a === '--same') {
      const A = await shoot(browser, b), B = await shoot(browser, c || '.');
      const bad = Object.keys(A).filter(k => !A[k].equals(B[k]));
      console.log(`${Object.keys(A).length - bad.length}/${Object.keys(A).length} scenes identical`, bad.join(' ')); if (bad.length) process.exitCode = 1;
    } else {
      fs.mkdirSync(a, { recursive: true });
      for (const [k, v] of Object.entries(await shoot(browser, b || '.'))) fs.writeFileSync(path.join(a, k + '.png'), v);
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
