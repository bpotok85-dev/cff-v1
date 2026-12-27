import { WADI, polyDist, wadiWidth, crossings } from '../../js/terrain.js';
import { clamp } from '../../js/core.js';

// Sample the Tunisian Studio river gravel in world space. Smaller versions
// integrate fine detail when the ground is seen at grazing angles.
const levels = [];
export const gravelReady = (async () => {
  const image = new Image();
  image.src = new URL('../../assets/tunisia/river-gravel.webp',import.meta.url).href;
  const base = new Image();
  base.src = new URL('../../assets/tunisia/gravel.webp',import.meta.url).href;
  await Promise.all([base.decode(),image.decode()]);
  const canvas=document.createElement('canvas');
  const size=canvas.width=canvas.height=image.naturalWidth;
  const ctx=canvas.getContext('2d');
  // The river strip has transparent margins. Composite over the soil first.
  ctx.fillStyle='#c6b08e';
  ctx.fillRect(0,0,size,size);
  ctx.drawImage(base,0,0,size,size);
  ctx.drawImage(image,0,0);
  const pixels=ctx.getImageData(0,0,size,size).data;
  const values=new Float32Array(size*size);
  let avg=0;
  for(let i=0;i<values.length;i++) avg+=pixels[4*i+1];
  avg/=values.length;
  for(let i=0;i<values.length;i++) values[i]=(pixels[4*i+1]-avg)/255;
  levels.push({values,size});
  // Explicit box filter keeps the edges of the repeating tile seamless.
  for(let n=size/2;n>=16;n/=2) {
    const prev=levels.at(-1).values, next=new Float32Array(n*n);
    for(let y=0;y<n;y++) for(let x=0;x<n;x++){
      const i=4*y*n+2*x;
      next[y*n+x]=(prev[i]+prev[i+1]+prev[i+2*n]+prev[i+2*n+1])/4;
    }
    levels.push({values:next,size:n});
  }
  return true;
})().catch(()=>{console.warn('River gravel unavailable');return false;});

function gravel(x,y,level) {
  const {values,size}=levels[level], mask=size-1;
  const u=x*size, v=y*size, i=Math.floor(u), j=Math.floor(v);
  const a=i&mask, b=(i+1)&mask, p=(j&mask)*size, q=((j+1)&mask)*size;
  return (values[p+a]*(1-u+i)+values[p+b]*(u-i))*(1-v+j)
       + (values[q+a]*(1-u+i)+values[q+b]*(u-i))*(v-j);
}

// Add surface detail to the bare foreground slopes at the elevated sites.
export function slopeGrain(x,y,wide) {
  if(!levels.length) return 0;
  const lod=clamp(Math.floor(Math.log2(wide*45)),0,4);
  return gravel((x+y*0.31)/13,(y-x*0.31)/15,lod);
}

const bridge=crossings.find(p=>p.bridge);
export function bedShade(x,y,wide) {
  const d=polyDist(x,y,WADI);
  if(d>85) return 0;
  const radius=wadiWidth(y)*0.5;
  const noise=levels.length ? gravel(x/82,y/105,3) : 0;
  const bank=d-radius+noise*26;
  const fade=clamp((20-bank)/16,0,1);
  if(!fade) return 0;
  const lod=clamp(Math.log2(wide*13),0,4), l=Math.floor(lod);
  const u=(x+y*0.21)/48, v=(y-x*0.16)/92;
  const detail=levels.length ? gravel(u,v,l)*(1-lod+l)+gravel(u,v,Math.min(4,l+1))*(lod-l) : 0;
  const bars=Math.sin(d*0.38+Math.sin(y*0.065)*2+noise*10);
  let shade=-0.07+noise*0.42+detail*0.81+bars*0.018;
  shade-=0.16*Math.exp(-((bank+4)**2)/58);
  shade+=0.055*Math.exp(-((bank-6)**2)/30);
  const dx=x-bridge.x, dy=y-bridge.y;
  if(Math.abs(dx*bridge.ux+dy*bridge.uy)<bridge.span/2) {
    const across=Math.abs(dx*bridge.uy-dy*bridge.ux-2);
    shade-=0.26*clamp((bridge.road.w/2+3-across)/3,0,1);
  }
  return fade*clamp(shade,-0.52,0.2);
}
