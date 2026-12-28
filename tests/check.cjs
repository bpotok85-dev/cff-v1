// Parse and link the full module graph without executing browser-only code.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SourceTextModule } = require('node:vm');
const modules = new Map();
function load(name) {
  assert.ok(!name.startsWith('../') && !path.isAbsolute(name));
  if (!modules.has(name)) modules.set(name, new SourceTextModule(fs.readFileSync(name,'utf8'),{identifier:name}));
  return modules.get(name);
}
async function check() {
  const html=fs.readFileSync('index.html','utf8');
  assert.match(html, /<script type="module" src="\.\/js\/app.js">/);
  const ids=Array.from(html.matchAll(/\bid="([^"]+)"/g),m=>m[1]);
  assert.equal(new Set(ids).size,ids.length,'Duplicate HTML ID');
  for(const css of ['styles','responsive']){
    assert.ok(html.includes('./css/'+css+'.css'));
    assert.ok(fs.statSync('css/'+css+'.css').size);
  }
  await load('js/app.js').link((spec,parent)=>{
    assert.match(spec,/^\.{1,2}\//);
    return load(path.posix.join(path.posix.dirname(parent.identifier),spec));
  });
  for(const dir of ['js','levels','components','tests']){
    for(const file of fs.readdirSync(dir).filter(n=>n.endsWith('.js'))){
      assert.ok(modules.has(dir+'/'+file),'Unreachable module '+file);
    }
  }
  const registry=modules.get('levels/index.js');
  await registry.evaluate();
  const levels=registry.namespace.LEVELS;
  assert.deepEqual(levels.map(l=>l.n),[1,2,8,3,4,5,6,7]);
  assert.deepEqual(levels.filter(l=>l.stages).map(l=>l.stages),[6,5,3,3,2,2]);
  const active = registry.namespace.ACTIVE_LEVELS;
  assert.deepEqual(active.map(l=>l.n),[1,2,8,3,4,5]);
  assert.equal(new Set(active.flatMap(l=>l.stageIds)).size,21);
  assert.equal(registry.namespace.nextActive(5),undefined);
  console.log(modules.size,'modules linked,',ids.length,'unique HTML IDs, eight slots registered');
}
check().catch(e=>{ console.error(e); process.exitCode=1; });
