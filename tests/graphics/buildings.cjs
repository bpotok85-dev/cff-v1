const assert=require('node:assert/strict');
const {launch,serve,open}=require('./lib.cjs');
(async()=>{
  const browser=await launch(), server=await serve(process.cwd());
  try {
    const {page,errors}=await open(browser,server.url,{freeze:true});
    const results=await page.evaluate(async()=>{
      const {sites,scenery}=await import('./js/terrain-views.js');
      const {elOf,radToMil}=await import('./js/core.js');
      const {drawBuilding,buildingsReady}=await import('./components/graphics/buildings.js');
      const cv=document.createElement('canvas');
      cv.width=320; cv.height=200;
      const c=cv.getContext('2d',{willReadFrequently:true});
      const count=await buildingsReady;
      let checked=0;
      const failures=[];
      for(const site of sites) {
        const scene=scenery(site);
        for(const b of [...scene.BUILDINGS,...scene.ITEMS.filter(p=>p.kind==='farm')]) {
          const scale=10/radToMil(1/b.R);
          c.clearRect(0,0,320,200);
          drawBuilding(c,b,()=>160,()=>150,scale);
          const pixels=c.getImageData(0,0,320,200).data;
          let base=-1, top=200;
          for(let i=3;i<pixels.length;i+=4) if(pixels[i]>210){
            const row=Math.floor(i/1280);
            top=Math.min(top,row);base=Math.max(base,row);
          }
          // Allow for projected depth and hillside grade. Ignore the translucent contact shadow.
          const tolerance=6+Math.ceil(10*b.w*Math.abs(Math.sin(elOf(b.g,b.R)*Math.PI/3200)));
          if(Math.abs(base-150)>tolerance || top>=base) failures.push([site.id,b.art,top,base,tolerance]);
          checked++;
        }
      }
      return {count,checked,failures};
    });
    console.log(results);
    assert.equal(results.count,23);
    assert.equal(results.checked,225);
    assert.deepEqual(results.failures,[]);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1});
