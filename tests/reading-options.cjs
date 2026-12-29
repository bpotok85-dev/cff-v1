// Run with the same browser dependency as tests/browser.cjs.
const {launch,serve} = require('./graphics/lib.cjs');
const assert = require('node:assert/strict');
const key = 'cff-trainer-levels-v1';

async function test(browser,url,width) {
  const p = await browser.newPage({viewport:{width,height:844}});
  p.setDefaultTimeout(60000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  if (process.env.LIGHT_TESTS) await p.route('**/*.{png,webp,glb}',r=>r.abort());
  await p.route('https://**/*',r=>r.abort());
  const load = async () => {
    await p.goto(url,{waitUntil:'domcontentloaded'});
    await p.waitForSelector('#hLadder button');
  };
  const click = selector=>p.click(selector);
  const shot = async label=>{
    if (process.env.SHOTS) await p.screenshot({path:process.env.SHOTS+'/'+width+'-'+label+'.png',fullPage:true});
  };
  const enter = async (full,label) => {
    await click('#hContinue');
    assert.equal(await p.isVisible('#rangeIntro'),full);
    assert.equal(await p.textContent('#levelIntro button'),label);
  };
  const answer = async correct => {
    const type = await p.evaluate(()=>window.__cffTest().target.type);
    await p.selectOption('#dtype',correct ? type : type==='inf'?'ural':'inf');
    await click('#estGo');
  };
  await load();
  await click('.home-settings summary');
  assert(await p.isChecked('#autoModel'));
  await p.selectOption('#modelDelay','3000');
  await p.selectOption('#toastDelay','0');
  await p.check('#lessMotion');
  await p.uncheck('#autoModel');
  assert(await p.isDisabled('#modelDelay'));
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await shot('options');
  await enter(true,'Start Stage 1.1');
  await click('#levelIntro button');
  await answer(true);
  await p.waitForTimeout(1600);
  assert(await p.isVisible('#nextBtn'));
  await click('#nextBtn');
  await answer(false);
  assert.match(await p.innerText('#result'),/1\/5 complete. Credit kept in this browser/);
  await load();
  assert(await p.evaluate(()=>document.documentElement.classList.contains('lessMotion')));
  assert.equal(await p.inputValue('#toastDelay'),'0');
  await enter(false,'Resume Stage 1.1');
  await shot('resume');
  await click('#rangeInstructions summary');
  assert(await p.isVisible('#rangeIntro'));
  await click('#levelIntro button');
  await click('#mHome');
  await click('.home-settings summary');
  await p.check('#fullIntro');
  await p.check('#autoModel');
  assert.equal(await p.inputValue('#modelDelay'),'3000');
  await enter(true,'Resume Stage 1.1');
  await click('#levelIntro button');
  await answer(true);
  await p.waitForTimeout(1800);
  assert(await p.isVisible('#modelCorrect'));
  await p.waitForSelector('#modelCorrect',{state:'hidden',timeout:6000});
  await p.evaluate(k=>{
    const original=Storage.prototype.setItem;
    window.restore=()=>{Storage.prototype.setItem=original};
    Storage.prototype.setItem=function(name,value) {
      if(name===k) throw new DOMException('Test quota','QuotaExceededError');
      return original.call(this,name,value);
    };
  },key);
  await answer(false);
  assert(await p.isVisible('#saveWarning'));
  assert.match(await p.innerText('#result'),/Credit kept in this session/);
  await shot('quota');
  await p.evaluate(()=>window.restore());
  await click('#nextBtn');await answer(false);
  assert(!await p.isVisible('#saveWarning'));
  await p.evaluate(k=>localStorage.setItem(k,'broken-save'),key);
  await load();
  assert.match(await p.innerText('#saveWarning'),/could not be read/);
  await click('#hContinue');await click('#levelIntro button');await answer(false);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),'broken-save');
  await p.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new Error('Blocked')}}));
  await load();
  assert(await p.isVisible('#saveWarning'));
  await click('#hContinue');
  assert(await p.isVisible('#levelIntro .saveWarning'));
  assert.deepEqual(errors,[]);
  await p.close();
  console.log(width,'preferences, resume, disclosure, manual and timed advancement, quota recovery, malformed and blocked storage passed');
}
(async()=>{
  const browser=await launch(),server=await serve(process.cwd());
  try { for (const width of [390,1280]) await test(browser,server.url,width); }
  finally { await browser.close();server.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
