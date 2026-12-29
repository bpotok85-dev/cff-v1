const {launch,serve}=require('./graphics/lib.cjs'), assert=require('node:assert/strict');
async function run(browser,url,width,passed4=false,dev=false){
  const p=await browser.newPage({viewport:{width,height:844}});
  const errors=[];
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  p.setDefaultTimeout(45000);
  await p.route('https://**/*',r=>r.abort());
  await p.route('**/*.{png,webp,glb}', r=>r.abort());
  await p.addInitScript(({passed4,dev})=>{
    const key='cff-trainer-levels-v1';
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({v:2,passed:{1:true,2:true,3:true,4:passed4},all:dev}));
  },{passed4,dev});
  const load=async()=>{await p.goto(url,{waitUntil:'domcontentloaded'});await p.waitForSelector('#hLadder button')};
  await load();
  assert.deepEqual(await p.locator('#hLadder .num').allTextContents(),['1','2','3','4','5','6']);
  if(dev){
    for(const i of [0,1,2]){
      await p.click('#hLadder [data-stage="'+i+'"][data-lv="8"],#hLadder [data-stage="'+i+'"][data-jump="8"]');
      await p.waitForSelector('.formatChat');
      assert.match(await p.innerText('.formatChat .courseStep:nth-child(2)'),new RegExp('3[.]'+(i+1)));
      await p.click('.formatChat footer button');
    }
  }else{
    const d=p.locator('.fundamentals'),btn=name=>d.getByRole('button',{name,exact:true}).click();
    const stored=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('cff-trainer-levels-v1')));
    const send=async text=>{await d.locator('input').fill(text);await btn('Send')};
    await p.click('#hContinue');
    await btn('SCORPION');
    await btn('Exit To Home');
    await p.waitForSelector('.fundamentals',{state:'detached'});
    assert.equal((await stored()).messagePart,1);
    await load();
    await p.click('#fundamentalsOpen');
    for(const s of await d.locator('summary').all())await s.click();
    await btn('Try Guided Practice');
    assert.equal(await d.locator('input').inputValue(),'');
    const sample=await p.evaluate(async()=>(await import('./components/chat-example.js')).sample);
    assert.match(sample,/SCORPION DE APACHE FIST/);
    await send('wrong');
    assert.equal(await d.locator('input').inputValue(),'wrong');
    await send(sample);
    assert.match(await d.locator('.fdc .x').innerText(),/APACHE FIST DE SCORPION/);
    await btn('Try Independent Practice');
    await send(sample);
    assert.match(await d.locator('.fdc .x').innerText(),/APACHE FIST DE SCORPION/);
    await btn('Review Transcript');
    assert(await d.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    assert.equal((await stored()).messagePart,4);
    assert.equal((await stored()).messageRetries,1);
    assert.match(await d.innerText(),/Guided entry \u00b7 1 retry/);
    await btn('Replay Tutorial');await btn('Exit To Home');
    await p.waitForSelector('.fundamentals',{state:'detached'});
    assert.equal((await stored()).messagePart,4);
    await p.click('#hContinue');
    const chat=p.locator('.formatChat');
    for(let i=0;i<3;i++){
      await chat.waitFor();
      const task=await chat.locator('strong').innerText();
      const method=task.includes('POLAR')?'POLAR':'GRID';
      const type=task.split(' \u00b7 ')[2], location=task.split(' \u00b7 ')[3].split(' m (')[0];
      const say=async t=>{await chat.locator('input').fill(t);await chat.locator('form button').click()};
      if(i===1){
        await say('SCORPION DE APACHE FIST, ADJUST FIRE GRID, OVER');
        assert.equal(await chat.locator('.fdc').count(),0);
      }
      await say('SCORPION DE APACHE FIST, ADJUST FIER'+(i===1?'':' '+method)+', OVER');
      if(i===1){
        assert.doesNotMatch(await chat.locator('.fdc').innerText(),/GRID/);
        await say(location.slice(5)+', OVER');
        assert.equal(await chat.locator('.fdc').count(),1);
      }
      assert.equal(await chat.locator('.obs mark').first().innerText(),'FIER');
      await say('GRID 0000 0000, OVER');
      assert.equal(await chat.locator('input').inputValue(),'GRID 0000 0000, OVER');
      await say(location+', OVER');
      await say(type+', OVER');
      const responses=chat.locator('.fdc .x');
      assert.equal(await responses.count(),4);
      const mto=(await responses.last().innerText()).split('MESSAGE TO OBSERVER, ')[1];
      const readback=mto.replace(/, OVER$/,', OUT');
      await say(readback.replace(/AJ[0-9]+/,'AJ9999'));
      assert.equal(await responses.count(),4);
      assert.equal(await chat.locator('footer .primary').count(),0);
      assert.equal((await stored()).formatStage,i);
      await say(readback);
      assert.equal(await responses.count(),5);
      assert.equal(await responses.last().innerText(),'TGT# '+readback.match(/AJ[0-9]+/)[0]+', SHOT, OVER');
      assert.match(await chat.locator('h2').innerText(),/Passed/);
      assert(await chat.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && [...el.querySelectorAll('.entry')].every(row=>{
        const w=row.querySelector('.w'),x=row.querySelector('.x');
        return w.scrollWidth<=w.clientWidth+1 && x.scrollWidth<=x.clientWidth+1;
      })));
      await chat.locator('footer .primary').click();
      if(i<2)await p.waitForSelector('.formatChat input');
    }
    await p.waitForSelector('#levelIntro[open]');
    assert.match(await p.innerText('#introTitle'),/Level 4/);
    assert((await stored()).passed[8]);
    await load();
    assert.match(await p.innerText('#hContinue'),/Level 4/);
  }
  assert.deepEqual(errors,[]);
  console.log('passed',width,{passed4,dev});await p.close();
}
(async()=>{const b=await launch(),s=await serve(process.cwd());try{
  await run(b,s.url,390);await run(b,s.url,1280);await run(b,s.url,1280,true);await run(b,s.url,1280,false,true);
}finally{await b.close();s.close()}})().catch(e=>{console.error(e);process.exitCode=1});
