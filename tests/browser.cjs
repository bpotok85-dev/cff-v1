// Optional developer dependency. Run from the repository root, see README.md.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const base = '/cff-v1/';
const errors = [];
const original = process.env.COMPARE_BACKUP ? require('node:child_process').execFileSync(
  'git',['show','01154506e86f7016c13b49fffe40607e6f4ad4e6:index.html']) : null;
const server = http.createServer((req,res) => {
  if (original && req.url === '/baseline/') {
    res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'}).end(original); return;
  }
  const key = req.url === base ? 'index.html' : req.url.slice(base.length);
  const mime = {'.glb':'model/gltf-binary','.webp':'image/webp','.png':'image/png', '.html':'text/html', '.css':'text/css', '.js':'text/javascript'}[path.extname(key)];
  if (!req.url.startsWith(base) || !/^[a-zA-Z0-9/-]+\.(html|css|js|png|webp|glb)$/.test(key) || !mime || !fs.existsSync(key)) {
    res.writeHead(404).end(); return;
  }
  res.writeHead(200, {'Content-Type':mime+'; charset=utf-8'});
  fs.createReadStream(key).pipe(res);
});
async function check(browser,width,route,expected) {
  const page = await browser.newPage({viewport:{width,height:900}});
  // Module boot completes before DOMContentLoaded. Wait for the actual home rows
  // instead of waiting for every unrelated image and font to finish loading.
  async function reloadApp() {
    await page.reload({waitUntil:'domcontentloaded',timeout:60000});
    await page.waitForSelector('#hLadder button',{timeout:60000});
  }
  const snapshots = [];
  async function capture(name) {
    if (!original) return;
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
    const image=await page.screenshot({animations:'disabled'});
    if (expected && !image.equals(expected[snapshots.length])) {
      const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'cff-compare-'));
      fs.writeFileSync(path.join(dir,'baseline.png'),expected[snapshots.length]);
      fs.writeFileSync(path.join(dir,'development.png'),image);
      console.error('Diagnostics:',dir);
    }
    if (expected) assert.ok(image.equals(expected[snapshots.length]),'Visual mismatch: '+name+' at '+width);
    snapshots.push(image);
  }
  await page.addInitScript(() => {
    let seed=75;
    Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  });
  page.on('pageerror', e => {errors.push(e.message);console.error(e.stack)});
  page.on('response', r => {if (r.status() >= 400) errors.push(r.url())});
  await page.route('https://**/*', r => r.abort());
  await page.goto('http://127.0.0.1:'+server.address().port+route);
  assert.deepEqual(errors,[]);
  const summary=await page.locator('#tests summary').innerText({timeout:15000});
  assert.match(summary,/58\/58 passed/);
  const baselinePage = route === '/baseline/';
  const homeIds = () => page.locator('#hLadder button[data-lv]').evaluateAll(items => items.map(b => Number(b.dataset.lv)));
  assert.deepEqual(await homeIds(),baselinePage?[1,2,3,4,5,6,7]:[1,2,8,3,4,5]);
  assert.equal(await page.locator('#mFree').isVisible(),false);
  if (!baselinePage) assert.equal(await page.locator('#homeProgress').textContent(),'0 of 6 levels completed');
  if (!original) {
    const enter = async () => {
      await page.click('#hLadder [data-lv="1"]');
      await page.click('#levelIntro button');
    };
    await enter();
    assert.equal(await page.locator('#estForm :is(input,select):visible').count(),1);
    const model = () => page.evaluate(()=>window.__cffTest().target.type);
    const first = await model();
    await page.selectOption('#dtype',first==='inf'?'ural':'inf');
    await page.click('#estGo');
    await page.click('#nextBtn');
    const seen = new Set();
    for(let i=0;i<5;i++){
      const key = await model();
      assert.ok(!seen.has(key));
      seen.add(key);
      await page.selectOption('#dtype',key);
      await page.click('#estGo');
      if(i===0){await reloadApp();await enter();}
      else {
        await page.waitForSelector('#modelCorrect:visible',{timeout:2000});
        await page.waitForSelector('#modelCorrect',{state:'hidden',timeout:4000});
      }
    }
    const nextIntro = async stage => {
      assert.match(await page.innerText('#introStage'),new RegExp('Stage 1[.]'+stage));
      await page.click('#levelIntro button');
    };
    await nextIntro(2);
    for(const item of ['length','length','width','height']){
      const p = await page.evaluate(()=>window.__cffTest().target.practice);
      assert.equal(p.item,item);
      assert.ok(item==='height' ? p.span>=10 && p.span<=20 : p.span>=1 && p.span<=10);
      assert.equal(await page.locator('#estForm :is(input,select):visible').count(),1);
      for (const zoom of ['zFull','zTrue']) {
        await page.click('#'+zoom);
        const {pixels,scale,tick} = await page.evaluate(async ({vertical,zoom})=>{
          await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
          const c=document.querySelector('#scene'), w=c.width,h=c.height;
          const data=c.getContext('2d').getImageData(0,0,w,h).data;
          const gold=[];
          for(let i=0;i<data.length;i+=4) if(data[i]===255 && data[i+1]===212 && data[i+2]===90)
            gold.push(vertical?Math.floor(i/4/w):i/4%w);
          const scale = zoom==='zTrue'?16:Math.min(c.clientWidth,c.clientHeight)*0.94/124.4;
          // The five-mil mark extends farther than its neighbors.
          const x = Math.round(w/2+(vertical?-14:80)), y=Math.round(vertical?Math.max(h/2,334)-80:h/2-14);
          return {pixels:(Math.max(...gold)-Math.min(...gold)+1)/(vertical?h/c.clientHeight:w/c.clientWidth),
            scale,tick:data[(y*w+x)*4]};
        },{vertical:item==='height',zoom});
        if (zoom==='zTrue') assert.ok(tick<80,'five-mil tick at 80px');
        assert.ok(Math.abs(pixels-p.span*scale)<=2, 'reference edge '+pixels+' vs '+p.span*scale);
      }
      const miss = item==='length' && !seen.has('miss');
      seen.add('miss');
      await page.fill('#mils',String(miss?99:p.span));
      await page.click('#estGo');
      await page.click('#nextBtn');
    }
    await nextIntro(3);
    assert.equal(await page.evaluate(()=>window.__cffTest().prog.rangeStage),2);
    assert.equal(await page.locator('#estForm :is(input,select):visible').count(),4);
    assert.match(await page.innerText('#rangeProgress'),/0\/3/);
    const passEstimate = async count => {
      await page.selectOption('#dtype',await model());
      await page.selectOption('#dim','height');
      await page.fill('#mils','3');
      await page.fill('#rng',String(await page.evaluate(()=>Math.round(window.__cffTest().target.R))));
      await page.click('#estGo');
      assert.ok((await page.innerText('#rangeProgress')).includes(count+'/3'));
      await page.click('#nextBtn');
    };
    await passEstimate(1);
    await page.selectOption('#dtype',await model());
    await page.selectOption('#dim','height');
    await page.fill('#mils','3');
    await page.fill('#rng',String(await page.evaluate(()=>Math.round(window.__cffTest().target.R*0.88))));
    await page.click('#estGo');
    assert.match(await page.innerText('#result'),/Failed[\s\S]*within 7%[\s\S]*short[\s\S]*outside the limit/);
    await reloadApp();
    await enter();
    assert.match(await page.innerText('#rangeProgress'),/1\/3/);
    await passEstimate(2);
    await passEstimate(3);
    await nextIntro(4);
    assert.equal(await page.evaluate(()=>window.__cffTest().prog.rangeStage),3);
    assert.equal(await page.isVisible('#rangeProgress'),false);
    await page.click('#mHome');
    console.log('Level 1 identification, persistence, reference pixels and progression passed',width);
  }
  await page.evaluate(() => {
    const saved=JSON.parse(localStorage.getItem('cff-trainer-levels-v1'));
    saved.rangeStage=1; delete saved.rangeVersion;
    localStorage.setItem('cff-trainer-levels-v1',JSON.stringify(saved));
  });
  await reloadApp();
  assert.equal(await page.evaluate(()=>window.__cffTest().prog.rangeStage),baselinePage?1:3);
  await page.locator('.home-settings summary').click();
  await page.locator('#devAll').check();
  await reloadApp();
  assert.equal(await page.locator('#devAll').isChecked(),true);
  if (!original) {
    assert.equal(await page.locator('#hLadder [data-stage]').count(),21);
    await page.click('#hLadder [data-jump="1"][data-stage="5"]');
    assert.match(await page.innerText('#introStage'),/Stage 1[.]6/);
    await page.click('#levelIntro button');
    await page.click('#mLevels');
    await page.click('#lvList [data-jump="3"][data-stage="2"]');
    assert.match(await page.innerText('#introStage'),/Stage 4[.]3/);
    await page.click('#levelIntro button');
    await page.click('#mHome');
  }
  const compareOnly=!!original;
  for(let n=1;n<=(compareOnly?3:7);n++){
    if(compareOnly) await page.evaluate(n=>{
      let seed=75+n;
      Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
    },n);
    if(n>5){
      await page.locator('#mLevels').click();
      if(await page.locator('#levelIntro').isVisible()) await page.locator('#levelIntro button').click();
      if(!await page.locator('#levelsCard').isVisible()) await page.locator('#mLevels').click();
      await page.locator('#lvList [data-lv="'+n+'"]').click({timeout:15000});
    } else await page.locator('#hLadder [data-lv="'+n+'"]').click({timeout:15000});
    assert.equal(await page.locator('#levelIntro').isVisible(),n<=5);
    if(n<=5) await page.locator('#levelIntro button').click();
    if (!baselinePage) {
      for (const name of ['MG Position', 'Head And Shoulders']) {
        const row = page.locator('#sizeAside tr').filter({hasText:name});
        assert.equal(await row.evaluate(el => el.hidden), n <= 3);
      }
    }
    if(n<=4) await capture('Level '+n);
    assert.equal(await page.locator('#levelBar').isVisible(),n>5);
    assert.equal(await page.locator('#firstRound').isVisible(),n===3);
    assert.equal(await page.locator('#adjustmentInputs input:visible').count(),n===3?4:0);
    if (!compareOnly) {
      await page.locator('#vMap').click();
      assert.equal(await page.locator('#pbA').isVisible(),n>=6);
      assert.equal(await page.isVisible('#mapTools'),n>=6);
      if (n===2) {
        assert.equal(await page.isVisible('#plotBar'),false);
        assert.equal(await page.isVisible('#locCard'),false);
        assert.equal(await page.isVisible('#newTgt'),false);
        assert.equal(await page.isDisabled('#checkPosition'),true);
        assert.equal(await page.evaluate(()=>window.__cffTest().opPlot),null);
        const mark = async offset => {
          const point = await page.evaluate(async offset=>{
            const {mapView:m}=await import('./js/state.js');
            const r=document.querySelector('#scene').getBoundingClientRect();
            const site=(await import('./js/terrain-views.js')).camera();
            return {x:r.width/2+(site.x+offset-m.cx)/m.mpp,y:r.height/2+(m.cy-site.y)/m.mpp};
          },offset);
          await page.locator('#scene').click({position:point});
          await page.click('#checkPosition',{timeout:3500});
        };
        await mark(700);
        assert.match(await page.innerText('#positionDetail'),/250 m/);
        assert.equal(await page.innerText('#positionTitle'),'Location 2.1A Failed');
        await page.click('#positionNext');
        assert.equal(await page.isVisible('#terrainBar'),true);
        assert.match(await page.innerText('#positionFeedback'),/Outside/);
        const marker = await page.evaluate(()=>window.__cffTest().opPlot);
        await page.click('#vEye');
        await page.click('#vMap');
        assert.deepEqual(await page.evaluate(()=>window.__cffTest().opPlot),marker);
        const visited = new Set();
        for(let i=0;i<3;i++){
          const id=await page.evaluate(()=>window.__cffTest().target.site);
          assert.ok(!visited.has(id));
          visited.add(id);
          const aligned = await page.evaluate(async()=>{
            const {camera,scenery}=await import('./js/terrain-views.js');
            const world=await import('./js/terrain.js');
            const {H_OBS,milToRad}=await import('./js/core.js');
            const site=camera(), scene=scenery(site);
            const eye=site.id ? world.groundXY(site.x,site.y)+2 : H_OBS;
            return ['BUILDINGS','POLES'].every(group=>scene[group].every((p,k)=>{
              const ref=world[group][k], az=milToRad(p.az);
              return Math.abs(site.x+p.R*Math.sin(az)-ref.x)<1e-6 &&
                Math.abs(site.y+p.R*Math.cos(az)-ref.y)<1e-6 &&
                Math.abs(p.g-H_OBS-(world.groundXY(ref.x,ref.y)-eye))<1e-6;
            }));
          });
          assert.ok(aligned,'Projected buildings and poles match the map');
          const sweep = await page.evaluate(async()=>{
            const {pan,setView}=await import('./components/viewport.js');
            const {view,scale}=await import('./js/state.js');
            const {camera,scenery}=await import('./js/terrain-views.js');
            const site=camera(), scene=scenery(site);
            const edges=[];
            for(const kind of ['eye','bino']){
              setView(kind);
              for(const sign of [-1,1]){
                pan(sign*10000,0);
                await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
                const half=document.querySelector('#scene').getBoundingClientRect().width/scale()/2;
                edges.push([view.az,view.az+sign*half]);
              }
            }
            setView('map');
            return {edges,limits:site.sweep,connected:scene.ROADSEGS.every(s=>s.c.every(p=>Math.abs(p[0]-s.az)<3200))};
          });
          assert.ok(sweep.connected);
          sweep.edges.forEach(([center,edge],index)=>{
            assert.ok(index%2 ? center>2500 : center<=210);
            assert.ok(Math.abs(edge-sweep.limits[index%2])<1);
          });
          await mark(200);
          if(i===2) break;
          assert.match(await page.innerText('#positionTitle'),/Passed/);
          await page.click('#positionNext');
          await page.waitForFunction(i=>window.__cffTest().target.site!==i,id);
          await page.click('#vMap');
        }
        assert.equal(await page.innerText('#positionTitle'),'Stage 2.1 Passed');
        assert.equal(await page.isVisible('#locCard'),false);
        if (width===520) await page.keyboard.press('Escape');
        else await page.click('#positionNext');
        await page.waitForSelector('#locCard:visible',{timeout:4000});
        assert.equal(await page.evaluate(()=>window.__cffTest().prog.locationStage),1);
        assert.equal(await page.isVisible('#locCard'),true);
        await page.fill('#locGrid','0123456');
        await page.click('#locGo');
        assert.equal(await page.inputValue('#locGrid'),'0123 456');
        assert.equal(await page.getAttribute('#locGrid','aria-invalid'),'true');
        assert.equal(await page.evaluate(()=>window.__cffTest().target.locChecked),false);
        await page.fill('#locGrid','01234567');
        assert.equal(await page.inputValue('#locGrid'),'0123 4567');
        await page.click('#vMap');
        assert.equal(await page.isVisible('#pbGo'),true);
        assert.equal(await page.evaluate(async()=>(await import('./js/terrain-views.js')).camera().id),0);
        assert.deepEqual(await page.evaluate(async()=>{
          const {pan}=await import('./components/viewport.js');
          const {view}=await import('./js/state.js');
          pan(-10000,0); const left=view.az;
          pan(10000,0); return [left,view.az];
        }),[700,2500]);
        assert.deepEqual(await page.evaluate(()=>window.__cffTest().opPlot),{x:0,y:0});
      }
      if (n===4) {
        await page.click('#mapExpand');
        const box = await page.locator('#scene').boundingBox();
        assert.equal(box.width,width);
        assert.equal(box.height,900);
        const scale = () => page.evaluate(async () => (await import('./js/state.js')).mapView.mpp);
        const filled = await scale();
        await page.click('#mapFit');
        assert.ok(await scale() > filled);
        await page.click('#mapFill');
        assert.equal(await scale(),filled);
        await page.click('#mapIn');
        assert.ok(await scale() < filled);
        await page.click('#mapFill');
        await page.keyboard.press('Escape');
        assert.ok((await page.locator('#scene').boundingBox()).height < 900);
        assert.equal(await page.getAttribute('#mapExpand','aria-pressed'),'false');
      }
      const binocular = page.getByRole('button',{name:'Binocular',exact:true});
      await binocular.click();
      assert.equal(await binocular.getAttribute('aria-pressed'),'true');
      await page.locator('#newTgt').click();
      if (n===4 || n===5) {
        const expected = 'SCORPION';
        assert.equal(await page.evaluate(async ()=>(await import('./js/session.js')).appState.FDC_CS),expected);
        assert.deepEqual(await page.locator('[data-example-agency]').allTextContents(),[expected,expected]);
      }
    }
    await page.locator('#mHome').click();
    assert.deepEqual(errors,[]);
  }
  if (!baselinePage) {
    assert.deepEqual(await homeIds(),[1,2,8,3,4,5]);
    if (!original) {
      await reloadApp();
      assert.equal(await page.evaluate(()=>window.__cffTest().prog.locationStage),0);
      await page.click('.home-settings summary');
      await page.uncheck('#devAll');
      assert.equal(await page.evaluate(()=>window.__cffTest().prog.rangeStage),3);
      assert.equal(await page.locator('#hLadder [data-stage]').count(),0);
      assert.equal(await page.isDisabled('#hLadder [data-lv="2"]'),true);
      await page.evaluate(()=>{
        const key='cff-trainer-levels-v1',save=JSON.parse(localStorage.getItem(key));
        save.passed[8]=true;
        for(let n=1;n<=3;n++) save.passed[n]={at:1,diff:'basic'};
        localStorage.setItem(key,JSON.stringify(save));
      });
      await reloadApp();
      await page.click('#hLadder [data-lv="2"]');
      await page.click('#levelIntro button');
      for(let i=0;i<3;i++){
  await page.click('#terrainMap');
  await page.evaluate(async()=>{
  const {appState}=await import('./js/session.js');
  const {x,y}=(await import('./js/terrain-views.js')).camera();
  appState.opPlot={x,y};
  document.querySelector('#checkPosition').disabled=false;
  });
  await page.click('#checkPosition');
  if(i<2){
  await reloadApp();
  assert.equal(await page.evaluate(()=>window.__cffTest().prog.locationsDone.length),i+1);
  await page.click('#hLadder [data-lv="2"]');
  await page.click('#levelIntro button');
  }
      }
      await reloadApp();
      assert.equal(await page.evaluate(()=>window.__cffTest().prog.locationStage),1);
      await page.click('#hLadder [data-lv="2"]');
      assert.match(await page.innerText('#introStage'),/Stage 2[.]2/);
      await page.click('#levelIntro button');
      assert.ok(await page.isVisible('#locCard'));
      assert.equal(await page.evaluate(()=>window.__cffTest().course.prev.band),0);
      await page.evaluate(()=>{
        const key='cff-trainer-levels-v1', save=JSON.parse(localStorage.getItem(key));
        delete save.locationVersion;
        save.locationStage=3;
        save.locationReview=[{stage:2,summary:'Saved',notes:[]}];
        localStorage.setItem(key,JSON.stringify(save));
      });
      await reloadApp();
      assert.deepEqual(await page.evaluate(()=>{
        const {prog}=window.__cffTest();
        return [prog.locationStage,prog.locationReview[0].stage];
      }),[4,3]);
    }
    for(const levelNo of [4,5]) {
      const missionRow = page.locator('#hLadder [data-lv="'+levelNo+'"]');
      assert.match(await missionRow.textContent(), /Stage 0\/2/i);
      await missionRow.click();
      for (const [stage, pass] of [[1,false],[1,true],[2,false],[2,true]]) {
        assert.match(await page.locator('#introStage').textContent(), new RegExp('Stage '+(levelNo+1)+'[.]'+stage));
        await page.locator('#levelIntro button').click();
        assert.equal(await page.evaluate(async ()=>(await import('./js/session.js')).appState.agencyKey),'sc');
        const range = await page.evaluate(async () => (await import('./js/session.js')).appState.target.R);
        const [minRange, maxRange] = stage === 1 ? [750, 1500] : [500, 3500];
        assert.ok(range >= minRange && range <= maxRange, 'Unexpected range in Stage '+(levelNo+1)+'.'+stage+': '+range);
        const hintCheck = await page.evaluate(async () => {
          const {appState} = await import('./js/session.js');
          const {checkVShift, trueVShift} = await import('./js/mission.js');
          const original = appState.target.g;
          appState.target.g -= trueVShift() + 40;
          checkVShift(appState.mission, null);
          appState.target.g = original;
          return appState.mission.errors.some(msg => msg.startsWith('Vertical shift missing'));
        });
        assert.equal(hintCheck,true);
        assert.equal(await page.locator('#log .coach').count(),0);
        assert.doesNotMatch(await page.textContent('#log'),/POSREP/);
        const example = page.locator('#log .sys').filter({hasText:'WARN-O Example Only'});
        assert.equal(await example.count(),1);
        assert.equal(await page.locator('#inputMode').isVisible(),false);
        assert.equal(await page.locator('#tempo').isVisible(),true);
        assert.equal(await page.locator('#mute').isVisible(),true);
        if(levelNo===5) {
          assert.match(await example.textContent(),/SCORPION.*GRID/);
          assert.equal(await page.locator('#gridInputs input:visible').count(),stage===1 ? 1 : 0);
          assert.equal(await page.isVisible('#polarInputs'),false);
          if(stage===1){
            assert.equal(await page.getAttribute('#missionGrid','placeholder'),'1234 5678');
            await page.fill('#missionGrid','8130 917');
            assert.equal(await page.locator('#missionGrid').evaluate(e=>e.validity.valid),false);
            await page.fill('#missionGrid',width===520?'81309170':'8130 9170');
            assert.equal(await page.inputValue('#missionGrid'),'8130 9170');
            await page.evaluate(async()=>{
              const {appState}=await import('./js/session.js');
              Object.assign(appState.mission,{phase:'call',stage:1,method:'GRID'});
              appState.tgtPlot={x:3000,y:0};
              (await import('./components/transmission.js')).refreshChips(true);
            });
            await page.fill('#missionGrid','123');
            await page.click('#txSend');
            assert(await page.isVisible('#gridEntryError'));
            assert.equal(await page.inputValue('#missionGrid'),'123');
            await page.fill('#missionGrid','81309170');
            await page.click('#txSend');
            assert.match(await page.innerText('#log'),/GRID 8130 9170, OVER/);
            assert.equal(await page.isVisible('#gridInputs'),false);
          }
        } else {
          assert.match(await example.textContent(),/NOTE.*SCORPION DE APACHE FIST, ADJUST FIRE POLAR, OVER/);
          assert.equal(await page.locator('#polarInputs input:visible').count(), stage===1 ? 2 : 0);
          if (stage===1) {
            await page.fill('#polarDistance','600');
            await page.press('#polarDistance','Enter');
            assert.equal(await page.locator('#polarDraftHint').isVisible(),true);
          }
          await page.evaluate(async () => {
            const {appState} = await import('./js/session.js');
            const {refreshChips} = await import('./components/transmission.js');
            Object.assign(appState.mission,{phase:'call',stage:1,method:'POLAR'});
            refreshChips(true);
          });
          assert.equal(await example.count(),1);
          assert.equal(await page.locator('#polarInputs input:visible').count(), stage===1 ? 2 : 0);
          if (stage===1) {
            assert.equal(await page.inputValue('#polarDistance'),'600');
            await page.click('#txSend');
            assert.equal(await page.inputValue('#polarDistance'),'600');
            await page.fill('#polarDirection','0010');
            await page.click('#txSend');
            assert.match(await page.innerText('#log'),/DIRECTION 0010, DISTANCE 600, OVER/);
            assert.equal(await page.locator('#polarInputs').isVisible(),false);
          }
        }
        // Simulate a completed volley without running the live timer.
        await page.evaluate(async pass => {
          const {appState} = await import('./js/session.js');
          const {checkFFE} = await import('./components/feedback.js');
          const m = appState.mission;
          Object.assign(m,{phase:'ffe',ffeVolleys:1,inFlight:0});
          const {x,y} = appState.target;
          m.dir = 0;
          m.called = {x:x+30,y:y-40};
          m.rounds = [pass ? 50 : 51, ...Array(11).fill(51)].map((offset,i)=>({kind:'ffe',volley:1,x,y:Math.round(y)+offset,n:i+1}));
          appState.target = {...appState.target,y:Math.round(y)};
          m.called.y = appState.target.y-40;
          m.rounds.push({kind:'adj',x,y,n:13});
          checkFFE();
        },pass);
        assert.ok(await page.locator('#effectsReview').isVisible());
        assert.ok(await page.innerText('#effectsSummary'));
        assert.match(await page.innerText('#effectsRadius'),/50 m/);
        assert.equal(await page.innerText('#effectsCount'),pass ? '1 of 12' : '0 of 12');
        assert.equal(await page.isVisible('#effectsStandard'),stage===1);
        assert.equal(await page.innerText('#effectsCall'),'50 m off (30 m right, 40 m short)');
        assert.ok(await page.locator('#effectsPlot svg').isVisible());
        if (stage===1 && pass) {
          assert.equal(await page.innerText('#effectsOutcome'),'Stage '+(levelNo+1)+'.1 Passed');
          assert.equal(await page.innerText('#effectsReview button'),'Continue To Stage '+(levelNo+1)+'.2');
          if (width===520) await page.keyboard.press('Escape');
          else await page.click('#effectsReview button');
          await page.waitForSelector('#levelIntro[open]',{timeout:4000});
          assert.match(await page.innerText('#introStage'),new RegExp('Stage '+(levelNo+1)+'[.]2'));
          await reloadApp();
          assert.match(await missionRow.textContent(), /Stage 1\/2/i);
          await missionRow.click();
          continue;
        }
        await page.click('#effectsReview button');
        assert.equal(await page.locator('#effectsReview').isVisible(),false);
        assert.equal(await page.evaluate(async ()=>(await import('./js/session.js')).appState.mission.phase),'ffe');
        if (stage===1) await page.evaluate(async () => (await import('./js/completion.js')).finish(true));
        else
        await page.evaluate(async ok => {
          const {levelResult} = await import('./js/progression.js');
          document.getElementById('aarCard').hidden = false;
          levelResult(ok, ok ? '' : 'Test retry');
        },pass);
        const next = page.locator('#reviewContinue');
        assert.equal(await next.innerText(), !pass ? 'Retry Stage' : stage===1 ? 'Continue To Stage '+(levelNo+1)+'.2' : 'View Level Debrief');
        await next.click();

      }
      assert.equal(await page.locator('#debriefTitle').textContent(),'Level '+(levelNo+1)+' Complete');
      assert.ok(await page.evaluate(n=>window.__cffTest().prog.passed[n],levelNo));
      if(levelNo===5) {
        assert.equal(await page.innerText('#debrief [value="next"]'),'Return Home');
        assert.doesNotMatch(await page.innerText('#debriefBody'),/Level 7/);
      }
      await page.click('#debrief [value="next"]');
      if(levelNo===4) {
        await page.click('#levelIntro button');
        await page.click('#mHome');
      }
    }
    await page.evaluate(()=>{
      const key='cff-trainer-levels-v1', saved=JSON.parse(localStorage.getItem(key));
      saved.all=false;
      for(let i=1;i<=8;i++) saved.passed[i]={diff:'basic',at:1};
      localStorage.setItem(key,JSON.stringify(saved));
    });
    await reloadApp();
    assert.equal(await page.locator('#homeProgress').textContent(),'6 of 6 levels completed');
    assert.equal(await page.evaluate(()=>window.__cffTest().prog.passed[7].at),1);
    await page.locator('#hContinue').click();
    assert.equal(await page.evaluate(()=>window.__cffTest().course.n),5);
  }
  console.log(route,width,summary,compareOnly?(expected?'three images matched':'three images captured'):'all seven levels opened and reset');
  await page.close();
  return snapshots;
}
server.listen(0,'127.0.0.1',async()=>{
  let browser;
  try {
    browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true,args:['--disable-gpu']});
    for(const width of [1280,520]){
      const baseline=original ? await check(browser,width,'/baseline/') : null;
      await check(browser,width,base,baseline);
    }
  } catch(e){console.error(e);process.exitCode=1}
  finally{if(browser)await browser.close();server.close()}
});
