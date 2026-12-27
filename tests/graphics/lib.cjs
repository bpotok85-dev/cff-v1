// Shared helpers for the graphics harness: static server, disposable browser page, staged scenes.
const { chromium } = require('playwright-core');
const fs = require('node:fs'), http = require('node:http'), path = require('node:path');

function serve(root) {
  const mime = {'.glb':'model/gltf-binary','.webp':'image/webp','.png':'image/png',  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
  const server = http.createServer((req, res) => {
    const key = req.url === '/cff-v1/' ? 'index.html' : req.url.slice('/cff-v1/'.length), file = path.join(root, key);
    if (!req.url.startsWith('/cff-v1/') || !/^[a-zA-Z0-9/-]+\.(html|css|js|png|webp|glb)$/.test(key) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': mime[path.extname(key)] + '; charset=utf-8' }); fs.createReadStream(file).pipe(res);
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${server.address().port}/cff-v1/`, close: () => server.close() })));
}
const launch = () => chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'chrome', headless: true, args: ['--disable-gpu', '--js-flags=--expose-gc'] });

// Opens Level 4 in a fresh context with seeded randomness.
// freeze: stop performance.now so bursts and smoke keep a fixed age between captures.
async function open(browser, url, { width = 1280, height = 800, dpr = 1, freeze = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errors.push(m.text()+' '+m.location().url); });
  await page.route('https://**/*', r => r.abort());
  await page.addInitScript(freeze => {
    let seed = 75; Math.random = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
    window.__reseed = n => { seed = n; };
    if (freeze) { const now = performance.now.bind(performance); let at = 0; performance.now = () => at || now(); window.__freeze = () => { at = 100000; }; }
  }, freeze);
  await page.goto(url);
  await page.locator('.home-settings summary').click();                      // unlock levels, in this disposable profile only
  await page.locator('#devAll').check(); await page.reload(); await page.waitForTimeout(1500);     // about the time a person takes to pick a level
  const firstScene = await page.evaluate(() => new Promise(ok => {            // from the click to finished pixels
    const t0 = performance.now(); document.querySelector('#hLadder [data-lv="4"]').click();
    requestAnimationFrame(() => requestAnimationFrame(() => { document.getElementById('scene').getContext('2d').getImageData(0, 0, 1, 1); ok(performance.now() - t0); }));
  }));
  if (await page.locator('#levelIntro').isVisible()) await page.locator('#levelIntro button').click();
  if (freeze) await page.evaluate(() => window.__freeze());
  await page.waitForTimeout(100);
  return { page, errors, firstScene, close: () => ctx.close() };
}

// Named scenes: az in mils; R picks the elevation that centers ground at that range (or el is given directly).
const SCENES = [
  { name: 'eye-center', az: 1600, el: -70, kind: 'eye' },
  { name: 'eye-butte', az: 2300, el: -40, kind: 'eye' },
  { name: 'eye-mast', az: 850, el: -40, kind: 'eye' },
  { name: 'eye-near-ground', az: 1500, el: -200, kind: 'eye' },
  { name: 'bino-wash', az: 1500, R: 1800, kind: 'bino' },
  { name: 'bino-sage-flat', az: 1094, R: 2729, kind: 'bino' },
  { name: 'bino-copper-wells', az: 1745, R: 5050, kind: 'bino' },
  { name: 'bino-boulders', az: 1143, R: 1498, kind: 'bino' },
  { name: 'bino-ruins', az: 2001, R: 3465, kind: 'bino' },
  { name: 'bino-mast', az: 800, el: 0, kind: 'bino' },
  { name: 'bino-near-scrub', az: 1650, R: 420, kind: 'bino' },
  { name: 'full-road', az: 1750, R: 1300, kind: 'bino', zoom: 'full' },
  { name: 'full-butte', az: 2358, el: 0, kind: 'bino', zoom: 'full' },
  { name: 'target-t72', az: 1500, R: 1500, kind: 'bino', target: ['t72', 1500, 1500, 30], bursts: [[-25, 10, 1, 1.5], [22, 30, 1.75, 4]] },
  { name: 'target-bmp', az: 1650, R: 2600, kind: 'bino', target: ['bmp2', 1650, 2600, 180] },
  { name: 'target-ural', az: 1380, R: 3200, kind: 'bino', target: ['ural', 1380, 3200, 20] },
  { name: 'target-squad', az: 1600, R: 900, kind: 'bino', target: ['inf', 1600, 900, 0] },
];
const FAR_TARGET = ['btr80', 700, 900, 0];       // parked out of the way so the scene stays deterministic
function stage(page, sc) {
  return page.evaluate(([sc, far]) => {
    const T = window.__cffTest(), S = window.__cffScene;
    window.__reseed(99); S.clear(); S.target(...(sc.target || far));
    for (const b of sc.bursts || []) S.burst(...b);
    const el = sc.el != null ? sc.el : Math.atan((T.ground(sc.az, sc.R) - 45) / sc.R) * 6400 / (2 * Math.PI);
    S.look(sc.az, el, sc.kind, sc.zoom);
    return new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)));
  }, [sc, FAR_TARGET]);
}
const grab = async page => Buffer.from((await page.evaluate(() => document.getElementById('scene').toDataURL('image/png'))).split(',')[1], 'base64');

module.exports = { serve, launch, open, stage, grab, SCENES };
