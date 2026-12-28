// Run with the same NODE_PATH as tests/browser.cjs.
const {launch,serve}=require('./graphics/lib.cjs');
const assert=require('node:assert/strict');
const key='cff-trainer-levels-v1';
(async()=>{
  const browser=await launch(), server=await serve(process.cwd()), errors=[];
  try {
    const p=await browser.newPage({reducedMotion:'reduce'});
    p.setDefaultTimeout(60000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('https://**/*',r=>r.abort());
    const load=async()=>{await p.goto(server.url,{waitUntil:'domcontentloaded'});await p.waitForSelector('#hLadder button')};
    await load();
    const saved=()=>p.evaluate(k=>localStorage.getItem(k),key);
    const before=await saved();
    const click=s=>p.click(s), action=a=>click('[data-action="'+a+'"]');
    const checkWidth=async()=>assert(await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open]')].every(e=>e.scrollWidth<=e.clientWidth+1)));
    const snap=async name=>{if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+name+'.png',fullPage:true})};
    for(const [width,height] of [[1920,1080],[1366,768],[1280,720],[1024,768],[768,1024],[390,844],[360,800],[320,600]]){
      await p.setViewportSize({width,height});
      await checkWidth(); await snap(width+'-home');
      if(width===1920) await click('.cff-ui-welcome .primary');
      else {await click('.cff-ui-home>button'); await action('tour')}
      for(let i=0;i<6;i++){
        assert.match(await p.textContent('.cff-ui-guide small'),new RegExp((i+1)+' of 6'));
        await checkWidth();
        if(i===1){await snap(width+'-tour');await action('back');await action('next')}
        await action('next');
      }
      await p.waitForFunction(()=>document.activeElement===document.querySelector('.cff-ui-home>button'));
      await p.keyboard.press('Enter');await click('.cff-ui-guide summary');await checkWidth();
      await p.keyboard.press('Escape');await p.waitForSelector('.cff-ui-guide',{state:'hidden'});
      console.log('Tour OK',width);
    }
    assert.equal(await saved(),before);
    await p.setViewportSize({width:1280,height:800});
    await p.goto(server.url,{waitUntil:'domcontentloaded'});
    await p.waitForSelector('#hLadder button');
    await click('.cff-ui-home>button');await action('tour');await p.keyboard.press('Escape');
    await p.waitForSelector('.cff-ui-guide',{state:'hidden'});
    await load();assert(!await p.isVisible('.cff-ui-welcome'));
    await click('.cff-ui-home>button');await action('tour');await action('close');
    const profiles=[{}, {rangeStage:2,rangeCorrect:1},{passed:{1:true,2:true,8:true},adjustmentStage:1},
      {passed:{1:true,2:true,3:true,4:true,5:true,6:true,7:true,8:true}},{rangeStage:2,all:true}];
    for(const [i,profile] of profiles.entries()){
      await p.evaluate(([k,data])=>localStorage.setItem(k,JSON.stringify({v:2,rangeVersion:2,formattingVersion:1,locationVersion:2,...data})),[key,profile]);
      await load();
      const buttons=await p.locator('#hLadder button').count();
      assert.equal(buttons,i===4?21:6);
      if(i===4){
        await click('#hLadder [data-jump="2"][data-stage="3"]');
        assert.match(await p.textContent('#introStage'),/2\.4/);
        await click('#levelIntro button'); await click('#mHome');
        await click('.home-settings summary');await p.uncheck('#devAll');
        assert.equal(JSON.parse(await saved()).rangeStage,2);
        assert(!JSON.parse(await saved()).locationStage);
      }
      await click('#hContinue');
      assert((await p.textContent('#introStage')).includes(['1.1','1.3','4.2','6.1','1.3'][i]));
      await click('#levelIntro button'); await click('#mLevels');
      assert.equal(await p.locator('#lvList li').count(),6);
      console.log('Resume OK',i);
    }
    await click('#mHome');
    if (!await p.isVisible('#devAll')) await click('.home-settings summary');
    await p.check('#devAll');
    const developerSave=await saved();
    for(const [level,count] of [6,5,3,2,2].entries()){
      for(let j=0;j<count;j++){
        await click('#hLadder [data-stage="'+j+'"]['+(j?'data-jump':'data-lv')+'="'+(level+1)+'"]');
        assert((await p.textContent('#introStage')).includes((level+1+(level>=2?1:0))+'.'+(j+1)));
        await click('#levelIntro button');
        await click('#mHome');
      }
      console.log('Stage selections OK',level+1);
    }
    assert.equal(await saved(),developerSave);
    await p.goto(server.url+'demo/index.html');
    for(let i=0;i<4;i++){
      await p.selectOption('#profile',{index:i});
      assert.equal(await p.locator('#rows li').count(),6);
      await snap('demo-'+i);
    }
    assert.equal(await saved(),developerSave);
    assert.deepEqual(errors,[]);
    console.log('Demo OK');
  } finally {await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
