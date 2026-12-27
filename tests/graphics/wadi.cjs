const {launch,serve,open,grab}=require('./lib.cjs');
const fs=require('node:fs'), assert=require('node:assert/strict');
(async()=>{
  const browser=await launch(), server=await serve(process.cwd());
  try {
    const {page,errors}=await open(browser,server.url,{width:1280,height:820});
    page.on('console',m=>{if(m.type()==='warning') console.log(m.text())});
    await page.waitForFunction(async()=>!!(await import('./components/graphics/desert.js')).desertImage('rock',0));
    assert.equal(await page.evaluate(async()=> (await import('./components/graphics/wadi.js')).gravelReady),true);
    assert.equal(await page.evaluate(async()=> (await import('./components/graphics/buildings.js')).buildingsReady),23);
    await page.evaluate(async()=>{
      const {appState}=await import('./js/session.js');
      appState.course={n:2};
    });
    assert.equal(await page.evaluate(async()=> (await import('./components/graphics/buildings.js')).bridgeReady),true);
    const seen=new Set();
    for(const id of [0,1,2]) for(const mode of ['true','full','eye']){
      const info=await page.evaluate(async ([id,mode])=>{
        const {appState}=await import('./js/session.js');
        const {sites,scenery}=await import('./js/terrain-views.js');
        const {elOf}=await import('./js/core.js');
        const {view}=await import('./js/state.js');
        appState.target={terrainOnly:true,site:id,impacts:[]};
        const p=scenery(sites[id]).spans.find(s=>s.bridge);
        // Check both ends of the terrain sweep and the opening view before
        // centering on the same world-space crossing at every magnification.
        const site=sites[id], canvas=document.querySelector('#scene');
        const ctx=canvas.getContext('2d');
        for(const az of [...site.sweep,site.az,p.az]){
          window.__cffScene.look(az,az===p.az?elOf(p.g,p.R):site.el,mode==='eye'?'eye':'bino',mode==='full'?'full':'true');
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
          const y=Math.floor(canvas.height*0.55);
          const row=ctx.getImageData(0,y,canvas.width,1).data;
          if(!row.some((v,i)=>i%4===0 && v>50)) throw Error('Blank scenery');
        }
        if(view.bino !== (mode!=='eye') || view.zoom !== (mode==='full'?'full':'true')) throw Error('Unexpected zoom');
        return [p.az,view.az,p.R,view.el].map(Math.round);
      },[id,mode]);
      const img=await grab(page);
      console.log(id,mode,info,img.length,errors.slice(0,2));
      if(process.argv[2]) fs.writeFileSync(process.argv[2]+id+'-'+mode+'.png',img);
      assert.equal(info[0],info[1]);
      assert.ok(img.length>10000);
      seen.add(require('node:crypto').createHash('sha256').update(img).digest('hex'));
      assert.deepEqual(errors,[]);
    }
    assert.equal(seen.size,9);
  } finally {await browser.close(); server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
