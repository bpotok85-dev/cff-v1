const assert = require('node:assert/strict');
(async () => {
  const { ITEMS, ROADS, WADI, GULLY } = await import('../js/terrain.js');
  const paths = [...ROADS, {pts: WADI, w:16, cls:'wash'}, {pts:GULLY, w:9, cls:'gully'}];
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
