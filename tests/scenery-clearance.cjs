const assert = require('node:assert/strict');
(async () => {
  const { sceneryItems: ITEMS, rural, parcels, spans } = await import('../js/countryside.js');
  const { ROADS, WADI, GULLY, BUILDINGS } = await import('../js/terrain.js');
  assert.equal(BUILDINGS.length,68);
  // Separating axes of both oriented building footprints.
  for(const [i,a] of BUILDINGS.entries()) for(const b of BUILDINGS.slice(i+1)) {
    const axes=[a.rot,b.rot,a.rot+Math.PI/2,b.rot+Math.PI/2];
    assert.ok(axes.some(t=>{
      const extent=p=>(Math.abs(Math.cos(p.rot-t))*p.w+Math.abs(Math.sin(p.rot-t))*p.d)/2;
      return Math.abs((a.x-b.x)*Math.cos(t)+(a.y-b.y)*Math.sin(t))>=extent(a)+extent(b);
    }),'Overlapping buildings '+i);
  }
  const paths = [...ROADS, {pts: WADI, w:120, cls:'wash'}, {pts:GULLY, w:9, cls:'gully'}];
  assert.equal(spans.filter(s=>s.bridge).length,1);
  assert.equal(spans.length,5);
  assert.ok(parcels.length && rural.length);
  assert.ok(rural.every(p=>Number.isFinite(p.el) && p.h>0 && p.w>0));
  assert.ok(ITEMS.some(item => item.rock));
  for (const {pts,w,cls} of paths) {
    const hits = ITEMS.filter(item => pts.slice(1).some(([x,y],i) => {
      const [a,b] = pts[i], dx=x-a, dy=y-b;
      const t = Math.max(0, Math.min(1, ((item.x-a)*dx+(item.y-b)*dy)/(dx*dx+dy*dy)));
      return Math.hypot(item.x-a-t*dx,item.y-b-t*dy) < (w+item.w)/2;
    }));
    console.log(cls, hits.length, 'overlaps,', hits.filter(item => item.rock).length, 'rocks');
    if (hits.length) process.exitCode = 1;
  }
})();
