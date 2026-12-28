// Graphics regression checks: node tests/graphics/regression.cjs [root]
const assert = require('node:assert/strict'), path = require('node:path');
const { serve, launch, open, stage, SCENES } = require('./lib.cjs');
const pick = n => SCENES.find(s => s.name === n), root = process.argv[2] || '.';
const wait = page => page.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))));
// Fraction of pixels that differ between two views held in the page, skipping the HUD, compass and reticle.
const setup = page => page.evaluate(() => {
  const cv = document.getElementById('scene'), x = cv.getContext('2d');
  window.__take = () => x.getImageData(0, 0, cv.width, cv.height);
  window.__diff = (a, b, dx, dy, tol) => {
    let n = 0, bad = 0; const w = a.width, h = a.height, k = w / cv.clientWidth;
    for (let r = 70 * k | 0; r < h - 60 * k; r++) for (let q = 20 * k | 0; q < w - 40 * k; q++) {
      if (Math.abs(q - w / 2) < 60 * k || Math.abs(r - h / 2) < 50 * k) continue;
      const i = (r * w + q) * 4, j = ((r + dy) * w + q + dx) * 4; n++;
      if (Math.abs(a.data[i] - b.data[j]) > tol || Math.abs(a.data[i + 1] - b.data[j + 1]) > tol || Math.abs(a.data[i + 2] - b.data[j + 2]) > tol) bad++;
    }
    return bad / n;
  };
});
(async () => {
  const browser = await launch(), srv = await serve(path.resolve(root)), pass = m => console.log('ok  ', m);
  try {
    for (const [width, height, dpr] of [[1920, 1080, 1], [1366, 768, 1], [1280, 800, 2], [1280, 800, 1.25], [390, 844, 3]]) {
      const t = await open(browser, srv.url, { width, height, dpr, freeze: true }), tag = `${width}x${height} @${dpr}`; await setup(t.page);
      if (width === 1920) {
        await t.page.waitForFunction(async () => {
          const {desertImage,regionalImage} = await import('./components/graphics/desert.js');
          const {dimensions} = await import('./js/tunisian-art.js');
          if (!Object.keys(dimensions).every(id=>regionalImage(id)?.width)) return false;
          return [['plant',6],['rock',6],['build',4]].every(([kind,count]) =>
            Array.from({length:count}, (_,i) => desertImage(kind,i)).every(image => image?.width && image?.height));
        }, null, {timeout:10000});
        pass('all Tunisian environment cutouts decoded');
        assert.equal(await t.page.evaluate(async()=> (await import('./components/graphics/buildings.js')).buildingsReady),23);
        pass('all 23 building meshes and materials decoded');
        assert.ok(await t.page.evaluate(async()=>{
          const {drawField,fieldReady}=await import('./components/graphics/field.js');
          await fieldReady;
          const cv=document.createElement('canvas'), c=cv.getContext('2d');
          return ['t72','bmp2','btr80','ural','inf','walker','driver','radio','scout','stores','rest'].every(type=>{
            c.clearRect(0,0,cv.width,cv.height);
            return drawField(c,type,150,110,21,0.6,0.04,0.08) &&
              c.getImageData(0,0,cv.width,cv.height).data.some((v,i)=>i%4===3 && v>128);
          });
        }));
        pass('all eleven Field Collection models render');
      }
      for (const n of ['eye-center', 'bino-sage-flat', 'full-road']) await stage(t.page, pick(n));
      // The cached image must include the correct foliage masks but no live effects.
      await t.page.evaluate(async () => {
        await Promise.all([
          (await import('./components/graphics/vfx.js')).loadEffects(),
          (await import('./components/graphics/field.js')).fieldReady,
          (await import('./components/graphics/buildings.js')).buildingsReady
        ]);
      });
      await stage(t.page,pick('target-t72'));
      const zoom = await t.page.evaluate(async () => {
        const {setZoom} = await import('./components/viewport.js');
        const {appState} = await import('./js/session.js');
        const wait = () => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        const equal = a => {const b=window.__take();return a.data.every((v,i)=>v===b.data[i]);};
        const original = window.__take();
        setZoom('full');await wait();
        const full = window.__take();
        window.__cffPerf.reset();
        setZoom('true');await wait();
        const exact = equal(original);
        setZoom('full');await wait();
        const again = equal(full), count = window.__cffPerf.read().stat;
        appState.staticKey = '';
        setZoom('true');await wait();
        return {exact,again,rebuilt:window.__cffPerf.read().stat>count,count,
          eligible:original.width*original.height<=2097152};
      });
      assert.ok(zoom.exact && zoom.again && zoom.rebuilt,tag+' zoom mismatch or stale image');
      assert.equal(zoom.count,zoom.eligible ? 0 : 2,tag+' unexpected zoom rebuild count');
      pass(tag+' zoom round trip, effects, invalidation and memory limit');
      if (dpr !== 1.25 && dpr !== 3) {                                       // panning by whole pixels must slide the picture and change nothing else
        for (const [n, mil, px] of [['bino-wash', 1, 16], ['eye-butte', 7, 16]]) {
          await stage(t.page, pick(n)); await t.page.evaluate(() => { window.__a = window.__take(); });
          const sc = pick(n); await stage(t.page, { ...sc, az: sc.az + mil });
          const f = await t.page.evaluate(d => window.__diff(window.__take(), window.__a, d, 0, 24), px * dpr);
          assert.ok(f < 0.004, `${tag} ${n}: ${(f * 100).toFixed(2)}% of pixels moved against the ground`);
        }
      }
      assert.deepEqual(t.errors, []); await t.close(); pass(`${tag}: draws without errors${dpr === 1.25 || dpr === 3 ? '' : ', texture stays fixed to the ground while panning'}`);
    }
    const t = await open(browser, srv.url, { freeze: true }); await setup(t.page);
    // Compare the same loaded artwork on both sides of the resize.
    await t.page.evaluate(async()=> {
      await (await import('./components/graphics/buildings.js')).buildingsReady;
      await (await import('./components/graphics/field.js')).fieldReady;
    });
    await t.page.waitForFunction(async()=>!!(await import('./components/graphics/desert.js')).desertImage('rock',0));
    // going away, resizing and coming back gives the same picture
    await stage(t.page, pick('bino-boulders')); await t.page.evaluate(() => { window.__a = window.__take(); });
    for (const n of ['eye-mast', 'full-butte', 'bino-ruins']) await stage(t.page, pick(n));
    for (const w of [900, 520, 1100, 1280]) { await t.page.setViewportSize({ width: w, height: 800 }); await wait(t.page); await wait(t.page); }
    await stage(t.page, pick('bino-boulders'));
    const f = await t.page.evaluate(() => window.__diff(window.__take(), window.__a, 0, 0, 6)); assert.ok(f < 0.0005, `redraw differs in ${(f * 100).toFixed(3)}% of pixels`);
    pass('same picture after scene changes and resizing');
    // drawing never draws from Math.random
    const used = await t.page.evaluate(async () => {
      const r = Math.random; let n = 0; Math.random = () => { n++; return r(); };
      for (let i = 0; i < 12; i++) { window.__cffScene.look(900 + i * 110, -30, i % 2 ? 'bino' : 'eye'); await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))); }
      Math.random = r; return n; });
    assert.equal(used, 0); pass('gameplay random sequence untouched');
    // caches stay inside their limits and memory settles
    const mem = [];
    for (let round = 0; round < 4; round++) {
      await t.page.evaluate(async round => { for (let i = 0; i < 90; i++) { window.__cffScene.look(720 + (i * 197 + round * 31) % 1760, -110 + (i * 53) % 160, ['eye', 'bino', 'bino'][i % 3], i % 3 === 2 ? 'full' : 'true'); await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))); } }, round);
      mem.push(await t.page.evaluate(() => { gc(); gc(); return performance.memory.usedJSHeapSize / 1e6; }));
    }
    const size = await t.page.evaluate(async () => ({ ...(await import('./components/graphics/ground.js')).groundCacheSize(), stamps: (await import('./components/graphics/vegetation.js')).stampCacheSize(), rural: (await import('./components/graphics/vegetation.js')).ruralCacheSize() }));
    assert.ok(size.tiles <= size.tilesMax && size.columns <= size.columnsMax && size.stamps <= 420 && size.rural <= 200, JSON.stringify(size));
    assert.ok(mem[3] - mem[1] < 3, 'heap grew: ' + mem.map(v => v.toFixed(1)).join(' '));
    pass(`caches bounded ${JSON.stringify(size)}, heap after each 90 scene changes: ${mem.map(v => v.toFixed(1)).join(', ')} MB`);
    assert.deepEqual(t.errors, []);
  } finally { await browser.close(); srv.close(); }
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
