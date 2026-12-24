const assert = require('node:assert/strict');
const {serve,launch,open}=require('./lib.cjs');
(async()=>{
  const browser=await launch(), server=await serve(process.cwd());
  try {
    const {page,errors}=await open(browser,server.url,{freeze:true});
    const stats=await page.evaluate(async()=>{
      const {effects}=await import('./assets/vfx/frames.js');
      const {drawSheet,drawImpact,loadEffects}=await import('./components/graphics/vfx.js');
      await loadEffects();
      const cv=document.createElement('canvas'), c=cv.getContext('2d',{willReadFrequently:true});
      cv.width=cv.height=192;
      let sheets=0, frames=0;
      for(const [id,e] of Object.entries(effects)) for(const [take,sheet] of e.sheets.entries()) {
        if(!sheet.image?.naturalWidth) throw Error(sheet.name);
        sheets++;
        for(const layer of [sheet.cloud,sheet.shadow,sheet.glow].filter(Boolean)){
          if(layer.f.length!==7*e.frames) throw Error('Frame count '+id);
          for(let i=0;i<layer.f.length;i+=7) {
            const [x,y,w,h]=layer.f.slice(i,i+4);
            if(x<0||y<0||x+w>sheet.image.width||y+h>sheet.image.height) throw Error('Bounds '+id);
          }
        }
        c.clearRect(0,0,192,192);
        for(let i=0;i<e.frames;i++){
          drawSheet(c,id,e.times?.[i]??i*e.seconds/e.frames,96,148,8,0.9,take);
          frames++;
        }
        if(!c.getImageData(0,0,192,192).data.some(v=>v)) throw Error('Blank '+id);
        c.clearRect(0,0,192,192);
        drawSheet(c,id,e.seconds+0.1,96,148,8,1,take);
        if(c.getImageData(0,0,192,192).data.some(v=>v)===!!e.times) throw Error('Loop '+id);
        if(c.globalAlpha!==1 || c.globalCompositeOperation!=='source-over') throw Error('Context '+id);
      }
      const hasPixels=()=>c.getImageData(0,0,192,192).data.some(v=>v);
      const dips={};
      for(const compact of [false,true]) {
        if(compact) for(const e of Object.values(effects)) for(const t of e.sheets) delete t.image;
        // Check mean opacity at half frames against the adjacent source frames.
        for(const id of ['strike-sand','burst-sand','smoke-heavy','smoke-column']) {
          const e=effects[id], step=compact?2:1;
          const time=i=>e.times?e.times[i]:i*e.seconds/e.frames;
          function density(age) {
            c.clearRect(0,0,192,192);
            drawSheet(c,id,age,96,148,8,0.9);
            const data=c.getImageData(0,0,192,192).data;
            let sum=0;
            for(let i=3;i<data.length;i+=4) sum+=data[i];
            return sum;
          }
          let deficit=0,total=0;
          for(let i=8;i<e.frames-step;i+=step){
            const a=time(i),b=time(i+step);
            const expected=(density(a)+density(b))/2;
            deficit+=expected-density((a+b)/2);
            total+=expected;
          }
          dips[id+(compact?' compact':'')]=+(100*deficit/total).toFixed(2);
        }
        for(const sc of [1,1.75]) {
          const impact={x:0,y:0,sc,t0:0};
          for(const age of [0.3,8,12,19]){
            c.clearRect(0,0,192,192);
            drawImpact(c,impact,age,96,148,8,0);
            if(hasPixels()!==(age<19)) throw Error('Impact lifetime '+[compact,sc,age]);
          }
        }
        for(const id of ['smoke-drift','smoke-column','smoke-heavy']) {
          c.clearRect(0,0,192,192);
          drawSheet(c,id,26,96,148,8,1);
          if(!hasPixels()) throw Error('Missing smoke '+id);
        }
      }
      return {sheets,frames,dips};
    });
    assert.equal(stats.sheets,21);
    assert.deepEqual(errors,[]);
    console.log(stats);
    for(const dip of Object.values(stats.dips)) assert.ok(Math.abs(dip)<2,'Opacity oscillation');
  } finally {await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
