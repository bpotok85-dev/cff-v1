// Session 2 interaction checks. Use the same environment as tests/browser.cjs.
const assert = require('node:assert/strict');
const { launch, serve } = require('./graphics/lib.cjs');

async function check(browser, url, width) {
  const page = await browser.newPage({viewport:{width,height:width === 390 ? 844 : 800}});
  page.setDefaultTimeout(60000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://**/*',route=>route.abort());
  const click = selector => page.click(selector);
  const shot = async name => {
    if (process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/'+width+'-'+name+'.png',fullPage:true});
  };
  const save = () => page.evaluate(()=>JSON.parse(localStorage.getItem('cff-trainer-levels-v1')));
  const intro = async number => {
    await page.waitForSelector('#levelIntro[open]');
    assert.match(await page.innerText('#introStage'),new RegExp('Stage 1[.]'+number));
    assert(await page.isVisible('#rangePass'));
    await page.keyboard.press('Enter');
    await page.waitForSelector('#levelIntro',{state:'hidden'});
  };
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await click('#hContinue'); await intro(1);
  await click('#estGo');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'dtype');
  assert.equal((await save()).review?.length || 0,0);
  await page.selectOption('#dtype',await page.evaluate(()=>window.__cffTest().target.type));
  await click('#estGo');
  await page.waitForSelector('#modelCorrect:visible');
  await click('#mHome');
  // Wait past the success timer to verify it cannot restart an abandoned run.
  await page.waitForTimeout(1700);
  assert(await page.isVisible('#home'));
  assert.equal((await save()).practiceDone.length,1);
  await page.evaluate(()=>{
    const key='cff-trainer-levels-v1', data=JSON.parse(localStorage.getItem(key));
    Object.assign(data,{rangeStage:2,rangeCorrect:0,practiceDone:[]});
    localStorage.setItem(key,JSON.stringify(data));
  });
  await page.reload({waitUntil:'domcontentloaded'});
  await click('#hContinue'); await intro(3);
  const submit = async success => {
    const reviewCount = (await save()).review.length;
    const {type,R} = await page.evaluate(()=>window.__cffTest().target);
    await page.selectOption('#dtype',type);
    await page.selectOption('#dim','height');
    await page.fill('#mils','3');
    await click('#estGo');
    assert.equal(await page.inputValue('#mils'),'3');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'rng');
    assert.equal((await save()).review.length,reviewCount);
    await page.fill('#rng',String(Math.round(R*(success?1:0.6))));
    await page.press('#rng','Enter');
    assert(await page.isDisabled('#estGo'));
    await page.evaluate(()=>document.querySelector('#rng').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'})));
    if (!await page.isVisible('#debrief')) {
      assert.equal((await save()).review.length,reviewCount+1);
      assert.equal(await page.textContent('#result .chip'),success?'Correct':'Failed');
    }
  };
  for (const [i,ok] of [true,false,true,true].entries()) {
    await submit(ok);
    assert((await page.textContent('#rangeProgress')).includes([1,1,2,3][i]+'/3'));
    if (!ok) {
      await click('#result summary');
      assert(await page.isVisible('#result .checks'));
      await shot('retry');
    }
    await click('#nextBtn');
    if(i<3) assert(!await page.isVisible('#levelIntro'));
  }
  for (const number of [4,5,6]) {
    await intro(number);
    await submit(true);
    if(number<6) await click('#nextBtn');
  }
  await page.waitForSelector('#debrief[open]');
  assert.match(await page.textContent('#debriefBody'),/6\/6/);
  assert((await save()).passed[1]);
  await click('#debriefBody summary');
  await shot('review');
  assert(await page.isVisible('#debriefBody li'));
  await page.keyboard.press('Escape');
  await click('#nextBtn');
  await click('#debrief [value="next"]');
  await page.waitForSelector('#levelIntro[open]');
  assert.match(await page.innerText('#introStage'),/Stage 2[.]1/);
  assert.deepEqual(errors,[]);
  console.log(width,'entry validation, home, retained credit, duplicate guard, stages 1.3–1.6 and Level 2 handoff passed');
  await page.close();
}

(async()=>{
  const browser=await launch(), server=await serve(process.cwd());
  try { for (const width of [1280,390]) await check(browser,server.url,width); }
  finally { await browser.close();server.close(); }
})().catch(e=>{ console.error(e);process.exitCode=1; });
