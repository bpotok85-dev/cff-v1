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
  const mime = {'.png':'image/png', '.html':'text/html', '.css':'text/css', '.js':'text/javascript'}[path.extname(key)];
  if (!req.url.startsWith(base) || !/^[a-zA-Z0-9/-]+\.(html|css|js|png)$/.test(key) || !mime || !fs.existsSync(key)) {
    res.writeHead(404).end(); return;
  }
  res.writeHead(200, {'Content-Type':mime+'; charset=utf-8'});
  fs.createReadStream(key).pipe(res);
});
async function check(browser,width,route,expected) {
  const page = await browser.newPage({viewport:{width,height:900}});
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
  const homeIds = () => page.locator('#hLadder button').evaluateAll(items => items.map(b => Number(b.dataset.lv)));
  assert.deepEqual(await homeIds(),baselinePage?[1,2,3,4,5,6,7]:[1,2,3,4,5]);
  assert.equal(await page.locator('#mFree').isVisible(),false);
  if (!baselinePage) assert.equal(await page.locator('#homeProgress').textContent(),'0 of 5 levels completed');
  await page.evaluate(() => {
    const saved=JSON.parse(localStorage.getItem('cff-trainer-levels-v1'));
    saved.rangeStage=1;
    localStorage.setItem('cff-trainer-levels-v1',JSON.stringify(saved));
  });
  await page.reload();
  assert.equal(await page.evaluate(()=>window.__cffTest().prog.rangeStage),1);
  await page.locator('.home-settings summary').click();
  await page.locator('#devAll').check();
  await page.reload();
  assert.equal(await page.locator('#devAll').isChecked(),true);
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
    assert.equal(await page.locator('#levelIntro').isVisible(),n<=4);
    if(n<=4) await page.locator('#levelIntro button').click();
    if (!baselinePage) {
      for (const name of ['MG Position', 'Head And Shoulders']) {
        const row = page.locator('#sizeAside tr').filter({hasText:name});
        assert.equal(await row.evaluate(el => el.hidden), n <= 3);
      }
    }
    if(n<=4) await capture('Level '+n);
    assert.equal(await page.locator('#levelBar').isVisible(),n>4);
    assert.equal(await page.locator('#firstRound').isVisible(),n===3);
    assert.equal(await page.locator('#adjustmentInputs input:visible').count(),n===3?4:0);
    if (!compareOnly) {
      await page.locator('#vMap').click();
      assert.equal(await page.locator('#pbA').isVisible(),n>=6);
      assert.equal(await page.isVisible('#mapTools'),n>=6);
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
        const expected = n===4 ? 'SCORPION' : 'RED CLOUD';
        assert.equal(await page.evaluate(async ()=>(await import('./js/session.js')).appState.FDC_CS),expected);
        assert.deepEqual(await page.locator('[data-example-agency]').allTextContents(),[expected,expected]);
      }
    }
    await page.locator('#mHome').click();
    assert.deepEqual(errors,[]);
  }
  if (!baselinePage) {
    assert.deepEqual(await homeIds(),[1,2,3,4,5]);
    const polar = page.locator('#hLadder [data-lv="4"]');
    assert.match(await polar.textContent(), /Stage 0\/2/i);
    await polar.click();
    for (const [stage, pass] of [[1,false],[1,true],[2,false],[2,true]]) {
      assert.match(await page.locator('#introStage').textContent(), new RegExp('Stage 4[.]'+stage));
      await page.locator('#levelIntro button').click();
      assert.equal(await page.evaluate(async ()=>(await import('./js/session.js')).appState.agencyKey),'sc');
      const range = await page.evaluate(async () => (await import('./js/session.js')).appState.target.R);
      const [minRange, maxRange] = stage === 1 ? [750, 1500] : [500, 3500];
      assert.ok(range >= minRange && range <= maxRange, 'Unexpected range in Stage 4.'+stage+': '+range);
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
      assert.equal(await page.locator('#log .coach').filter({hasText:'Read its altitude'}).count(),stage===1 ? 0 : 1);
      assert.match(await page.textContent('#polarExample'),/SCORPION DE/);
      assert.equal(await page.locator('#polarExample .entry:visible').count(),stage===1 ? 1 : 0);
      assert.equal(await page.locator('#polarExample strong').textContent(),'WARN-O Example Only');
      assert.equal(await page.locator('#polarExample .fdc').count(),0);
      assert.equal(await page.locator('#log #polarExample').count(),0);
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
      assert.equal(await page.locator('#polarExample').isVisible(),false);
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
        assert.equal(await page.innerText('#effectsReview button'),'Continue To Stage 4.2');
        if (width===520) await page.keyboard.press('Escape');
        else await page.click('#effectsReview button');
        await page.waitForSelector('#levelIntro[open]',{timeout:4000});
        assert.match(await page.innerText('#introStage'),/Stage 4\.2/);
        await page.reload();
        assert.match(await polar.textContent(), /Stage 1\/2/i);
        await polar.click();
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
      assert.equal(await next.innerText(), !pass ? 'Retry Stage' : stage===1 ? 'Continue To Stage 4.2' : 'View Level Debrief');
      await next.click();

    }
    assert.equal(await page.locator('#debriefTitle').textContent(),'Level 4 passed');
    assert.ok(await page.evaluate(()=>window.__cffTest().prog.passed[4]));
    await page.evaluate(()=>{
      const key='cff-trainer-levels-v1', saved=JSON.parse(localStorage.getItem(key));
      saved.all=false;
      for(let i=1;i<=7;i++) saved.passed[i]={diff:'basic',at:1};
      localStorage.setItem(key,JSON.stringify(saved));
    });
    await page.reload();
    assert.equal(await page.locator('#homeProgress').textContent(),'5 of 5 levels completed');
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
