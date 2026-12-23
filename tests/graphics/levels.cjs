// Save the target of each level through the binoculars: node tests/graphics/levels.cjs <outDir> [root]
const fs = require('node:fs'), path = require('node:path');
const { serve, launch, open, grab } = require('./lib.cjs');
(async () => {
  const [out, root = '.'] = process.argv.slice(2), browser = await launch(); fs.mkdirSync(out, { recursive: true });
  try {
    const srv = await serve(path.resolve(root)), t = await open(browser, srv.url, { freeze: true, dpr: +process.env.DPR || 1 });
    for (const n of [5, 6, 7]) for (let k = 0; k < 2; k++) {
      await t.page.locator('#mHome').click(); await t.page.evaluate(s => window.__reseed(s), n * 100 + k * 7);
      if (n > 5) {
        await t.page.locator('#mLevels').click();
        if (await t.page.locator('#levelIntro').isVisible()) await t.page.locator('#levelIntro button').click();
        if (!await t.page.locator('#levelsCard').isVisible()) await t.page.locator('#mLevels').click();
        await t.page.locator(`#lvList [data-lv="${n}"]`).click();
      } else await t.page.locator(`#hLadder [data-lv="${n}"]`).click();
      await t.page.waitForTimeout(100);
      await t.page.evaluate(() => { const g = window.__cffTest().target; g.popAt = 0; window.__cffScene.look(g.az, Math.atan((g.g - 45) / g.R) * 6400 / (2 * Math.PI), 'bino'); return new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))); });
      fs.writeFileSync(path.join(out, `level-${n}-${k}.png`), await grab(t.page));
    }
    if (t.errors.length) { console.error(t.errors); process.exitCode = 1; }
    srv.close();
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
