const { launch,serve }=require('./graphics/lib.cjs'), assert=require('node:assert/strict');
async function test(b,url,width){
  const p=await b.newPage({viewport:{width,height:844}}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.setDefaultTimeout(45000);
  if (process.env.LIGHT_TESTS) await p.route('**/*.{png,webp,glb}',r=>r.abort());
  await p.route('https://**/*',r=>r.abort());
  const c=s=>p.click(s), btn=name=>p.getByRole('button',{name,exact:true}).click();
  const stored=()=>p.evaluate(()=>['cff-trainer-levels-v1','cff-trainer-stats-v2','cff-review-history-v1'].map(k=>localStorage.getItem(k)));
  const load=async()=>{await p.goto(url,{waitUntil:'domcontentloaded'});await p.waitForSelector('#hContinue')};
  const shot=async name=>{
    assert(await p.evaluate(()=>[document.documentElement,...document.querySelectorAll('dialog[open]')].every(e=>e.scrollWidth<=e.clientWidth+2)),name+' overflow');
    if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+width+'-'+name+'.png'});
  };
  await load();
  const first=await stored();
  await c('#practiceOpen');assert.equal(await p.locator('#studyBody > div').count(),1);await c('#studyClose');
  await c('#summaryOpen');assert.equal(await p.locator('#studyBody > div').count(),22);await shot('summary');await c('#studyClose');
  await c('#interfaceCheck');await c('#lessonBody summary');await btn('Pickup');await btn('Submit Sample');
  assert(await p.isVisible('#lessonDraft[aria-invalid=true]'));
  await p.fill('#lessonDraft','1234');await btn('Submit Sample');await btn('Review Reply');
  await btn('Still A Draft');await btn('Confirmed');assert.match(await p.innerText('#lessonTitle'),/Complete/);
  await c('#lessonExit');assert.deepEqual(await stored(),first);
  await c('#hContinue');await c('#levelIntro button');
  for(let i=0;i<2;i++){
    const type=await p.evaluate(()=>window.__cffTest().target.type);
    await p.selectOption('#dtype',type==='inf'?'ural':'inf');
    await c('#estGo');await c('#nextBtn');
  }
  await c('#mHome');await c('#historyOpen');await p.locator('#studyBody section button').first().click();
  await shot('history');await c('#studyClose');
  await p.evaluate(()=>{
    const k='cff-trainer-levels-v1',data=JSON.parse(localStorage.getItem(k));
    data.passed={1:true,2:true,3:true,4:true,8:true};localStorage.setItem(k,JSON.stringify(data));
  });
  await load();
  const saved=await stored();
  async function practice(id){
    await c('#practiceOpen');assert.equal(await p.locator('#studyBody > div').count(),21);
    await btn('Practice '+id);
    if(id==='5.1'){
      await c('#introLesson');
      const draft=p.locator('#lessonDraft');
      assert.equal(await draft.inputValue(),'SCORPION DE APACHE FIST, ADJUST FIRE POLAR, OVER');
      await p.click('#lessonBody button');
      await p.waitForSelector('#lessonBody .fdc');
      assert.equal(await p.textContent('#lessonBody .fdc .x'),'APACHE FIST DE SCORPION, ADJUST FIRE, POLAR, OUT');
      await btn('Replay Tutorial');await c('#lessonExit');assert(await p.isVisible('#levelIntro[open]'));
    }
    await c('#levelIntro button');
  }
  await practice('1.4');
  const t=await p.evaluate(()=>window.__cffTest().target);
  await p.selectOption('#dtype',t.type);await p.selectOption('#dim','height');
  await p.fill('#mils','3');await p.fill('#rng',String(Math.round(t.R)));await c('#estGo');
  assert.match(await p.innerText('#studyTitle'),/Practice Complete/);await shot('practice');
  await btn('Practice Again');await c('#levelIntro button');await c('#mHome');
  assert.deepEqual(await stored(),saved);
  await practice('2.1');
  assert(!await p.isVisible('#board'));
  await c('#terrainMap');await c('#vEye');await c('#mHome');
  await practice('2.2');
  assert(await p.isVisible('#board'));await p.fill('#locGrid','0123456');await c('#locGo');
  assert.equal(await p.inputValue('#locGrid'),'0123 456');assert(await p.isVisible('#locGrid[aria-invalid=true]'));
  await p.fill('#locGrid','00000000');await c('#locGo');assert(await p.isDisabled('#locGo'));await shot('location');await c('#mHome');
  await practice('4.1');assert(await p.isDisabled('#txSend'));
  await p.locator('#firstRound').scrollIntoViewIfNeeded();await shot('controls');
  await c('#firstRound');assert(await p.isDisabled('#txSend'));await c('#mHome');
  await practice('5.1');assert.match(await p.innerText('#workflowTitle'),/Polar Mission/);
  await c('#workflowHelp summary');await c('#messageReplay');await p.keyboard.press('Escape');await c('#mHome');
  await practice('6.1');await p.locator('#tx').scrollIntoViewIfNeeded();await shot('grid');await c('#mHome');
  await p.reload({waitUntil:'domcontentloaded'});await p.waitForSelector('#hContinue');
  assert.deepEqual(await stored(),saved);assert.match(await p.innerText('#hContinue'),/Level 6/);
  await c('#historyOpen');await btn('Clear History');await btn('Confirm Clear');
  assert.match(await p.innerText('#studyBody'),/No mistakes/);
  assert.deepEqual((await stored()).slice(0,2),saved.slice(0,2));assert.deepEqual(errors,[]);
  console.log('Study features passed',width);await p.close();
}
(async()=>{
  const b=await launch(),s=await serve(process.cwd());console.log('Chrome',b.version());
  try{for(const width of [390,1280])await test(b,s.url,width)}
  finally{await b.close();s.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
