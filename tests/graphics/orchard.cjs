const {launch,serve,open,grab}=require('./lib.cjs');
const assert=require('node:assert/strict'), fs=require('node:fs');
(async()=>{
  const browser=await launch(),server=await serve(process.cwd());
  try{
    const {page,errors}=await open(browser,server.url,{freeze:true});
    const frame=async name=>{
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const image=await grab(page);
      if(process.argv[2]) fs.writeFileSync(process.argv[2]+'-'+name+'.png',image);
      // Compare the orchard only. The top HUD changes when a volley starts.
      return page.evaluate(()=>{
        const cv=document.querySelector('#scene'), copy=document.createElement('canvas');
        copy.width=160;copy.height=180;
        copy.getContext('2d').drawImage(cv,cv.width/2-80,145,160,180,0,0,160,180);
        return copy.toDataURL();
      });
    };
    await page.waitForFunction(async()=>!!(await import('./components/graphics/desert.js')).desertImage('plant',0));
    await page.evaluate(async()=>{
      const {fieldReady}=await import('./components/graphics/field.js');
      const {buildingsReady}=await import('./components/graphics/buildings.js');
      await Promise.all([fieldReady,buildingsReady,(await import('./components/graphics/vfx.js')).loadEffects()]);
      const {xyToPolar,elOf}=await import('./js/core.js');
      const {ground}=await import('./js/terrain.js');
      const {az,R}=xyToPolar(1160,185);
      const S=window.__cffScene;
      S.clear(); S.target('ural',az,R,30); S.look(az,elOf(ground(az,R),R)+4,'bino');
    });
    const base=await frame('base');
    await page.evaluate(()=>window.__cffScene.nearHit(90));
    const smoke=await frame('smoke');
    assert.ok(base!==smoke,'Smoke still visible at 90 seconds');
    await page.evaluate(async()=>{
      const {appState}=await import('./js/session.js');
      const {fireFFE}=await import('./js/effects.js');
      const {x,y,lastEcrHit}=appState.target;
      appState.mission.ap={x,y};
      fireFFE();
      (await import('./js/mission.js')).clearTimers();
      if(appState.target.lastEcrHit!==lastEcrHit) throw Error('Smoke reset');
    });
    const next=await frame('next');
    assert.ok(next===smoke,'Smoke remains unchanged at volley start');
    await page.evaluate(()=>window.__cffScene.burst(0,4,1.75,1.7));
    const impact=await frame('impact');
    assert.ok(impact!==next);
    await page.evaluate(()=>{
      const S=window.__cffScene, {az,R}=window.__cffTest().target;
      S.clear(); S.target('ural',az,R,30);
    });
    assert.ok(base===await frame('reset'),'New vehicle resets smoke');
    assert.deepEqual(errors,[]);
    console.log('Orchard burst, persistent smoke, volley transition and reset passed');
  }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
