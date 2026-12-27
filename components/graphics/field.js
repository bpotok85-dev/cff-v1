import { HAZE } from '../../js/terrain.js';
import { lru, loadModels } from './cache.js';

// Field Collection v2 light exports share four packed buffers across all materials.
// Keep the same ground origin, metres and orthographic projection as drawVehicle.
const people = {inf:'section-lead',walker:'courier',driver:'crew-driver',radio:'signaller',
  scout:'pathfinder',stores:'storekeeper-field',rest:'off-duty'};
export const squadModels = Object.keys(people);
const names = {t72:'basalt',bmp2:'shale',btr80:'dolomite',ural:'drumlin',...people};
const models = new Map(), pictures = lru(48);
const classic = new URLSearchParams(location.search).get('art') === 'classic';

async function readModel(name) {
  const res = await fetch(new URL('../../assets/field/'+name+'.glb',import.meta.url));
  if (!res.ok) throw Error(res.statusText);
  const bytes = await res.arrayBuffer(), data = new DataView(bytes);
  if (data.getUint32(0,true)!==0x46546c67) throw Error('Invalid GLB');
  const len = data.getUint32(12,true);
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,len)));
  const buffer = (i,Type) => {
    const v = doc.bufferViews[i];
    return new Type(bytes,28+len+v.byteOffset,v.byteLength/Type.BYTES_PER_ELEMENT);
  };
  return {p:buffer(0,Float32Array),n:buffer(1,Float32Array),colors:buffer(2,Uint8Array),indices:buffer(3,Uint32Array)};
}

async function loadField() {
  if (classic) return;
  await loadModels(Object.entries(names),async ([key,name])=>{
    try { models.set(key,await readModel(name)); }
    catch (err) { console.warn('Using original artwork for '+key,err); }
  });
}
export const fieldReady = loadField();

// Rasterize once per pose, then reuse the transparent canvas while panning.
export function render({p,n,colors,indices,uv,materialIds,maps},psi,del,haze,scale) {
  const cp=Math.cos(psi),sp=Math.sin(psi),cd=Math.cos(del),sd=Math.sin(del);
  const count=p.length/3, x=new Float32Array(count),y=new Float32Array(count);
  const z=new Float32Array(count),light=new Float32Array(count);
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(let i=0;i<count;i++){
    const k=i*3, d=p[k]*sp+p[k+2]*cp;
    x[i]=(p[k]*cp-p[k+2]*sp)*scale;
    y[i]=-(p[k+1]*cd+d*sd)*scale;
    z[i]=d*cd-p[k+1]*sd;
    left=Math.min(left,x[i]); right=Math.max(right,x[i]);
    top=Math.min(top,y[i]); bottom=Math.max(bottom,y[i]);
    const side=n[k]*cp-n[k+2]*sp, depth=n[k]*sp+n[k+2]*cp;
    light[i]=0.63+0.42*Math.max(0,0.82*n[k+1]-0.35*side-0.44*depth);
  }
  left=Math.floor(left)-1; top=Math.floor(top)-1;
  const cv=document.createElement('canvas'), w=cv.width=Math.ceil(right)-left+1;
  const h=cv.height=Math.ceil(bottom)-top+1, ctx=cv.getContext('2d');
  const image=ctx.createImageData(w,h), out=image.data;
  const depth=new Float32Array(w*h).fill(Infinity);
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    const bx=x[b]-x[a], by=y[b]-y[a], cx=x[c]-x[a], cy=y[c]-y[a];
    const det=bx*cy-by*cx;
    if(Math.abs(det)<1e-7) continue;
    const x0=Math.ceil(Math.min(x[a],x[b],x[c])), x1=Math.max(x[a],x[b],x[c]);
    const y0=Math.ceil(Math.min(y[a],y[b],y[c])), y1=Math.max(y[a],y[b],y[c]);
    for(let row=y0;row<=y1;row++) for(let col=x0;col<=x1;col++){
      const u=((col-x[a])*cy-(row-y[a])*cx)/det;
      const v=((row-y[a])*bx-(col-x[a])*by)/det, t=1-u-v;
      if(u<0||v<0||t<0) continue;
      const pos=(row-top)*w+col-left, d=t*z[a]+u*z[b]+v*z[c];
      if(d>=depth[pos]) continue;
      depth[pos]=d;
      const brightness=(t*light[a]+u*light[b]+v*light[c])*(1-haze);
      let texel=0;
      const map=maps && maps[materialIds[a]];
      if(map) {
        const tx=Math.floor(128*(t*uv[a*2]+u*uv[b*2]+v*uv[c*2]))&127;
        const ty=Math.floor(128*(t*uv[a*2+1]+u*uv[b*2+1]+v*uv[c*2+1]))&127;
        texel=(ty*128+tx)*4;
      }
      for(let k=0;k<3;k++){
        const linear=t*colors[a*4+k]+u*colors[b*4+k]+v*colors[c*4+k];
        out[pos*4+k]=Math.sqrt(linear*255*(map?map[texel+k]:1))*brightness+HAZE[k]*haze;
      }
      out[pos*4+3]=255;
    }
  }
  ctx.putImageData(image,0,0);
  return {cv,left:left-0.5,top:top-0.5};
}

export function drawField(ctx,type,x,y,pm,psi,del,haze) {
  const model=models.get(type);
  if (!model) return false;
  const key=[type,psi,del,haze].join('|'), scale=Object.hasOwn(people,type)?96:40;
  const pic=pictures.get(key) || pictures.set(key,render(model,psi,del,haze,scale));
  const ratio=pm/scale;
  ctx.save();
  ctx.imageSmoothingEnabled=true;
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(pic.cv,x+pic.left*ratio,y+pic.top*ratio,pic.cv.width*ratio,pic.cv.height*ratio);
  ctx.restore();
  return true;
}
