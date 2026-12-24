import { appState } from './session.js';
import { elOf, H_OBS, MIL, xyToPolar } from './core.js';
import { villages as BUILDINGS, sceneryItems as ITEMS, spans } from './countryside.js';
import { LANDMARKS, POLES, ROADSEGS, BUTTE, KNOLL, groundXY, roadSegments } from './terrain.js';

// Only the terrain exercise has a movable camera. The map always stays in world coordinates.
export const sites = [
  {x:0, y:0, az:1100, el:-35, sweep:[-500,3320]},
  {x:KNOLL.x+45, y:KNOLL.y-35, az:2110, el:-30, sweep:[-680,5700]},
  // Stand just inside the northeast rim so the summit does not obscure the valley.
  {x:BUTTE.x+181, y:BUTTE.y+136, az:925, el:-60, sweep:[-2350,3220]}
].map((p,id) => ({...p, id, dz:id ? H_OBS - (groundXY(p.x,p.y)+2) : 0}));

export const camera = () => appState.target?.terrainOnly ? sites[appState.target.site] : sites[0];

// Keep north continuous inside each sweep. Place the angular seam outside
// the view, and keep every road corner on the same turn as its midpoint.
export function nearestBearing(az, center) {
  return az + MIL * Math.round((center-az)/MIL);
}

export function nextSite(prog) {
  const remaining = sites.map(s=>s.id).filter(id=>!prog.locationsDone?.includes(id));
  if (!remaining.includes(prog.currentSite)) {
    prog.currentSite = remaining[Math.floor(Math.random()*remaining.length)];
  }
  return sites[prog.currentSite];
}

// Keep elOf's default eye height by translating every world elevation by the same offset.
const scenes = [{spans, BUILDINGS, ITEMS, LANDMARKS, POLES, ROADSEGS}];
export function scenery(site) {
  if (scenes[site.id]) return scenes[site.id];
  const center = (site.sweep[0]+site.sweep[1])/2;
  const roads = roadSegments(site.x,site.y,site.dz);
  for (const segment of roads) {
    segment.az = nearestBearing(segment.az,center);
    for (const corner of segment.c) corner[0] = nearestBearing(corner[0],segment.az);
  }
  function relative(p) {
    const x = p.x-site.x, y = p.y-site.y, q = xyToPolar(x,y);
    q.az = nearestBearing(q.az,center);
    const g = (p.g ?? groundXY(p.x,p.y)) + site.dz;
    return {...p, worldX:p.x, worldY:p.y, x,y,...q,g,el:elOf(g,q.R)};
  }
  return scenes[site.id] = {
    spans: spans.map(relative), BUILDINGS: BUILDINGS.map(relative), POLES: POLES.map(relative),
    ITEMS: ITEMS.map(relative).filter(it=>it.R>6), LANDMARKS: LANDMARKS.map(relative),
    ROADSEGS: roads
  };
}
