import { loadModels } from './cache.js';
import { effects } from '../../assets/vfx/frames.js';
import { parcelAt } from '../../js/countryside.js';
import { BOULDERS } from '../../js/terrain.js';

// The game owns the animation clock, camera, clipping and depth order.
// Load the supplied medium sheets once, on entering a scene that uses effects.
const backup = {};
let loading;
export function loadEffects() {
  if(loading) return loading;
  const compactReady=import('../../assets/vfx/compact.js').then(({compact})=>
    loadModels(Object.entries(compact),async ([id,sheet])=>{
      const image=new Image();
      image.src=sheet.url;
      await image.decode();
      backup[id]={...sheet,image};
    })).catch(()=>console.warn('Compact animation pack unavailable'));
  const fullReady=loadModels(Object.values(effects).flatMap(effect=>effect.sheets),async sheet=>{
    const image = new Image();
    image.src = new URL('../../assets/vfx/'+sheet.name,import.meta.url).href;
    try { await image.decode(); sheet.image=image; }
    catch { console.warn('Using fallback effect for '+sheet.name); }
  });
  return loading=Promise.all([compactReady,fullReady]);
}

function drawLayer(c,image,layer,index,x,y,pm) {
  const i=index*7, f=layer.f, scale=pm/layer.scale;
  if(f[i+2] && f[i+3]) c.drawImage(image,f[i],f[i+1],f[i+2],f[i+3],
    x+f[i+4]*scale,y+f[i+5]*scale,f[i+2]*scale,f[i+3]*scale);
}

// Source-over between two half-opacity frames loses up to a quarter of the
// opacity where they overlap. Add weighted premultiplied pixels on transparent
// backing, then composite once over the scene. Reuse a bounded buffer.
let blend;
function crossfade(c,image,layer,i,j,f,x,y,pm) {
  const data=layer.f, a=i*7, b=j*7;
  const left=Math.floor(Math.min(data[a+4],data[b+4]))-1;
  const top=Math.floor(Math.min(data[a+5],data[b+5]))-1;
  const right=Math.ceil(Math.max(data[a+4]+data[a+2],data[b+4]+data[b+2]))+1;
  const bottom=Math.ceil(Math.max(data[a+5]+data[a+3],data[b+5]+data[b+3]))+1;
  const w=right-left,h=bottom-top;
  if(!blend) {
    const cv=document.createElement('canvas');
    cv.width=cv.height=512;
    blend=cv.getContext('2d');
    blend.globalCompositeOperation='lighter';
  }
  const k=Math.min(1,512/w,512/h), ratio=pm/layer.scale;
  blend.clearRect(0,0,Math.ceil(w*k),Math.ceil(h*k));
  blend.globalAlpha=1-f;
  drawLayer(blend,image,layer,i,-left*k,-top*k,layer.scale*k);
  blend.globalAlpha=f;
  drawLayer(blend,image,layer,j,-left*k,-top*k,layer.scale*k);
  c.drawImage(blend.canvas,0,0,w*k,h*k,x+left*ratio,y+top*ratio,w*ratio,h*ratio);
}

export function drawSheet(c,id,age,x,y,pm,opacity,take=0) {
  const effect=effects[id], original=effect.sheets[take];
  const fallback=id.startsWith('smoke')?id:id.split('-')[0]+'-sand';
  const sheet=original.image?original:backup[fallback];
  const {times,seconds,frames}=effect;
  if(times && age>=seconds) return true;
  if(!sheet?.image) return false;
  // Impact frames have irregular timing. Smoke sheets loop at a uniform rate.
  let frame;
  if(times) {
    let hi=times.findIndex(time=>time>age);
    if(hi<0) hi=frames;
    frame=Math.max(0,hi-1);
    if(hi>0 && hi<frames) frame+=(age-times[hi-1])/(times[hi]-times[hi-1]);
    if(hi===frames) opacity*=(seconds-age)/(seconds-times[frames-1]);
  } else frame=(age%seconds)*frames/seconds;
  // The compact exports contain every other frame of the same recording.
  const count=sheet.cloud.f.length/7;
  frame*=count/frames;
  if(times) frame=Math.min(count-1,frame);
  const i=Math.floor(frame), f=frame-i;
  c.save();
  const alpha=c.globalAlpha*opacity;
  for (const layer of [sheet.shadow,sheet.cloud,sheet.glow]) {
    if(!layer) continue;
    if(layer===sheet.glow) c.globalCompositeOperation='lighter';
    c.globalAlpha=alpha;
    crossfade(c,sheet.image,layer,i,(i+1)%count,f,x,y,pm);
  }
  c.restore();
  return true;
}

export function drawImpact(c,b,age,x,y,pm,haze) {
  const soil=parcelAt(b.x,b.y) ? 'farm' :
    BOULDERS.some(p=>Math.hypot(p.x-b.x,p.y-b.y)<=p.r) ? 'rock' : 'sand';
  const kind=b.sc>1.3?'burst':b.sc<0.8?'puff':'strike';
  const take=Math.floor(b.t0*7)&1;
  const id=kind+'-'+soil;
  // Preserve the initial expansion, then ease into a slower airborne dust tail.
  const duration=kind==='burst'?18:kind==='strike'?15:6;
  if(age>=duration) return;
  const seconds=effects[id].seconds;
  const time=age<0.65?age:0.65+(seconds-0.65)*(age-0.65)/(duration-0.65);
  drawSheet(c,id,time,x,y,pm,1-haze,take);
}
